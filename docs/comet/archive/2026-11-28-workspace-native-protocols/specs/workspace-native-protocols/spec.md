# 工作台原生协议栈、粘性会话与 Prompt Cache 规格（workspace-native-protocols）

## 1. 概述与架构边界

本规格定义魔丸 AI 大模型工作台（`/workspace`）对话执行链路的原生多协议架构，替代此前所有对话模型统一经 `/pg/chat/completions`（OpenAI Chat Completions）转发的单协议实现。

核心目标：
- 按模型家族自动选择网关原生协议入口（Claude `/v1/messages`、OpenAI `/v1/responses`、Gemini `/v1beta/models/*`、其余对话模型 `/v1/chat/completions`），保留各模型原生推理块、工具调用语义、多模态能力与 Prompt Caching 协议能力；
- 复用网关既有 `service/channel_affinity.go`、`service/mowan_routing_plan.go` 与 `service/request_policy.go`（不建立第二套会话框架），在同会话的多轮对话与 ReAct 工具循环内实现 `prefer` 粘性渠道复用；
- 提供「管理员配置默认值 + 工作台高级设置用户自定义」的故障自动切换重试机制，解决全局 `RetryTimes=0` 下单次渠道异常导致多轮工具调用直接中断的问题，同时严守手动锁单渠道 0 切换与外部 API 零影响边界；
- 在不改变任何计费公式的前提下，透传全协议缓存命中/写入 Token 并在前端「用量详情」展开卡直观展示。

---

## 2. 模型家族四协议分流与网关内部路由接点

### Requirement: 按模型家族自动选择网关原生协议并兼容智能路由与旧调用方

工作台对话执行器（`internal/mowan/agentkit` 与 `internal/mowan/workspace`）在发起上游模型调用前，必须按规范化（去首尾空白、大小写不敏感）模型名确定目标网关原生协议：

| 协议标识（`relay_protocol`） | 匹配规则 | 网关内部路径 | `RelayFormat` |
| --- | --- | --- | --- |
| `claude_messages` | 以 `claude-` 开头（或含 `/claude-` 前缀形式如厂商前缀） | `/v1/messages` | `types.RelayFormatClaude` |
| `openai_responses` | `gpt-4o*`、`gpt-4.1*`、`gpt-5*`、`gpt-6*`、`o1` / `o1-*`、`o3` / `o3-*`、`o4` / `o4-*`、`codex*`（明确排除 `gpt-oss-*`、`gpt-image-*`、`gpt-audio-*` 等非对话/开源权重模型） | `/v1/responses` | `types.RelayFormatOpenAIResponses` |
| `gemini_native` | 以 `gemini-` 开头（或含 `/gemini-` 前缀形式，排除 `embedding`/`imagen`/`veo`） | `/v1beta/models/{model}:streamGenerateContent?alt=sse` | `types.RelayFormatGemini` |
| `openai_chat` | 其余所有对话模型（DeepSeek、Qwen、Kimi、GLM、MiniMax、Hunyuan、旧版 `gpt-3.5`/`gpt-4`、`gpt-oss-*` 等） | `/v1/chat/completions` | `types.RelayFormatOpenAI` |

网关接点要求：
- `controller/workspace_relay.go` 的 `executeWorkspaceChatRelay` 为所有工作台对话内部调用显式设置 `c.Set("mowan_workspace_internal_relay", true)`，按 `req.Protocol` 构造对应路径、请求头与 `Relay(c, relayFormat)` 调用；当 `req.Protocol` 为空时默认回退到 `openai_chat`（确保 `workspace_studios_relay`、OCR 等现有单轮调用方与既有测试零破坏）。
- `service/mowan_routing_plan.go` 的 `isAllowedPlaygroundRoutingPath(c)` 在 `c.GetBool("mowan_workspace_internal_relay") == true` 门禁下放行 `/v1/messages`、`/v1/responses` 以及 `/v1beta/models/` 前缀路径；未带该内部标记的请求不放宽原有白名单。
- 四协议路径均复用完整网关链路（`BodyStorageCleanup` → 身份与虚拟 Token 注入 → `SystemPerformanceCheck` → `RoutingModelRequestRateLimit` → `Distribute` → `Relay`），完整支持智能路由 4 策略、用户参与渠道集过滤、手动锁单渠道及 `PostTextConsumeQuota` 真实结算。
- 跨模型转移历史会话时，由于数据库仅持久化规范化消息内容，新对话轮次自动按目标模型所属家族构造原生请求，不因历史记录由其他协议产生而失败。

#### Scenario: 四协议模型家族自动分流、智能路由放行与旧调用兼容
WHEN 工作台分别使用 Claude（如 `claude-sonnet-4-6`）、OpenAI 现代模型（如 `gpt-5.6-sol` / `o3`）、Gemini（如 `gemini-2.5-pro`）及 DeepSeek/Qwen（如 `DeepSeek-V4.1-Flash`）发起流式对话与跨模型转移对话，且 OCR/提示词专家沿用缺省协议调用 `executeWorkspaceChatRelay`，THEN 各对话请求准确路由至对应的原生网关端点与 `RelayFormat`，通过 `mowan_workspace_internal_relay` 门禁执行智能路由与参与集过滤并完成网关结算，缺省协议调用方与外部非工作台请求保持原有行为不变。

---

## 3. Anthropic Claude `/v1/messages` 原生协议与 Prompt Caching

### Requirement: Claude 原生请求构造、5m 缓存断点自动注入与无损思考签名回传

当协议为 `claude_messages` 时，`internal/mowan/agentkit/protocol_claude.go` 必须实现完整的原生请求编码与 SSE/JSON 解码：

- **请求头与元数据**：自动附带 `anthropic-version: 2023-06-01`；`metadata.user_id` 填充由 `user_id` 与 `conversation_id` 派生的稳定非 PII 标识（如 `ws_u<uid>_<conv_hash>`）；设置合理 `max_tokens`（用户/调用方未显式指定时采用安全默认上限且不超过 `maxTokensLimit`）。
- **静态/动态分离与 5m `ephemeral` 断点（最多 3 处）**：
  1. `tools` 非空时，将所有工具转为 Anthropic `{name, description, input_schema}` 格式，并在最后一项工具上标注 `cache_control: {"type": "ephemeral"}`；
  2. `system` 以内容块数组传递：静态系统提示（用户系统提示 + 能力协议规则 + 常驻技能 + 按需技能目录）组成静态块并标注 `cache_control: {"type": "ephemeral"}`；若存在每轮动态召回的长期记忆文本，放入后续独立文本块（不加断点），确保静态前缀跨轮稳定命中缓存；
  3. 对历史对话与 ReAct 工具循环，在当前最新 `user` 轮次（或本轮最新 `tool_result` 块）的最后一个有效内容块上标注 `cache_control: {"type": "ephemeral"}`，确保长对话与多轮 ReAct（Round 1 → Round 2 → Round N）持续命中前缀缓存。
- **消息规范化与多模态**：严格合并相邻同角色消息以符合 Anthropic `user`/`assistant` 交替要求；图片 `data:` URI 映射为原生 `{"type":"image","source":{"type":"base64","media_type":...,"data":...}}` 块；工具调用与结果分别编码为 `assistant` 的 `tool_use` 块与 `user` 的 `tool_result` 块（保留 `tool_use_id`）。
- **无损思考签名回传**：SSE 流式解析器完整处理 `message_start`、`content_block_start`、`content_block_delta`（`text_delta`、`thinking_delta`、`signature_delta`、`input_json_delta`）、`content_block_stop`、`message_delta`、`message_stop`、`ping`、`error` 以及非流式 JSON 响应；将本轮产出的 `thinking`（含 `thinking` 文本与完整 `signature`）和 `redacted_thinking`（含 `data`）按原始块序存入 `schema.Message.Extra["claude_thinking_blocks"]`，在 ReAct 下一轮构造 `assistant` 消息时原序置于 `tool_use` 块之前无损回传。

#### Scenario: Claude 多轮 ReAct 缓存断点注入与思考签名无损回传
WHEN 用户使用 `claude-*` 模型开启思考与工具（如两阶段 `generate_document`）发起多轮工具调用对话，THEN 请求直达 `/v1/messages` 并按「工具尾 / 静态 system / 最近上下文」注入不超过 3 处 5m `ephemeral` `cache_control` 断点，SSE 流实时分流思考与正文及工具参数增量，且第 2 轮请求在 `assistant` 消息中无损回传第 1 轮的 `thinking`（含 `signature`）与 `redacted_thinking` 块于 `tool_use` 之前。

---

## 4. OpenAI `/v1/responses` 原生协议与加密推理状态回传

### Requirement: OpenAI Responses 原生请求构造、`prompt_cache_key` 与加密 `reasoning` 项回传

当协议为 `openai_responses` 时，`internal/mowan/agentkit/protocol_responses.go` 必须实现无状态原生 Responses 请求编码与 SSE/JSON 解码：

- **请求结构与缓存键**：
  - `model`、`stream: true`、`store: false`、`include: ["reasoning.encrypted_content"]`；
  - `instructions` 承载静态系统提示（动态自动回忆记忆附加于前缀之后或当前轮次前的稳定位置，不破坏静态指令前缀）；
  - `prompt_cache_key` 填充由 `user_id`、`conversation_id`、`model_name` 派生的稳定短键（如 `mowan_ws_<sha256_prefix>`），驱动 OpenAI 原生 Prompt Cache 路由与命中；
  - `service_tier` 按 `SpeedTier` 映射（`turbo/fast/priority` → `"priority"`，`flex` → `"flex"`）；
  - `tools` 使用 Responses 原生平铺函数声明 `{"type":"function","name":...,"description":...,"parameters":...}`；
  - `input` 按结构化项数组编码：普通对话消息使用 `message`（`input_text` / `input_image` / `output_text`），工具调用编码为 `function_call`（`call_id`、`name`、`arguments`），工具结果编码为 `function_call_output`（`call_id`、`output`）。
- **无损加密推理回传与 SSE 解析**：
  - 完整解析 Responses SSE 事件流：`response.output_text.delta`、`response.reasoning_summary_text.delta`、`response.reasoning_text.delta`、`response.output_item.added`、`response.function_call_arguments.delta`、`response.function_call_arguments.done`、`response.output_item.done`、`response.completed`、`response.failed`、`error`，以及同步 JSON 响应回退；
  - 从 `response.output_item.done`（或同步响应 `output[]`）捕获完整 `reasoning` 项（含 `id`、`summary`、`encrypted_content` 等原始字段）存入 `schema.Message.Extra["responses_reasoning_items"]`，并在 ReAct 下一轮 `input` 中按原序置于对应 `function_call` 项之前回传；
  - 从 `response.completed.response.usage` 提取 `input_tokens`、`output_tokens`、`total_tokens`、`input_tokens_details.cached_tokens`、`output_tokens_details.reasoning_tokens`。

#### Scenario: OpenAI Responses 多轮工具调用缓存键透传与加密推理状态无损回传
WHEN 用户使用 `gpt-5*` / `gpt-6*` / `o3` 等模型发起带图片与多轮工具调用的流式对话，THEN 请求直达 `/v1/responses` 且携带稳定 `prompt_cache_key`、`store: false` 与 `include: ["reasoning.encrypted_content"]`，SSE 实时流式输出推理摘要、正文与工具参数进度，第 2 轮 `input` 无损回传第 1 轮 `reasoning` 项与 `function_call` / `function_call_output` 并准确统计用量与缓存命中。

---

## 5. Google Gemini `/v1beta/models/*` 原生协议与 `thoughtSignature` 回传

### Requirement: Gemini 原生流式协议编解码与 `thoughtSignature` 无损回传

当协议为 `gemini_native` 时，`internal/mowan/agentkit/protocol_gemini.go` 必须实现 Gemini `v1beta` 原生请求编码与 SSE/JSON 解码：

- **端点与请求结构**：
  - 路由至 `/v1beta/models/{model}:streamGenerateContent?alt=sse`（`RelayFormatGemini`），使 `middleware.Distribute()` 准确提取模型名并经 `GeminiHelper` 转发至 Gemini / Vertex AI / New API / 兼容渠道；
  - `systemInstruction` 承载系统提示词（静态段前置、动态段后置）；
  - `contents` 严格映射角色（`user` / `model`），工具调用在 `model` 轮次使用 `functionCall` 块，工具返回在 `user` 轮次使用 `functionResponse`（`name` + 结构化 `response` 对象），图片/内联二进制使用 `inlineData`（`mimeType` + base64 `data`）；
  - `tools` 转换为 `[{"functionDeclarations": [...]}]`，使用兼容 Gemini Schema 的参数定义；
  - 当模型支持思考且未禁用时在 `generationConfig.thinkingConfig` 请求 `includeThoughts: true`。
- **流式解析与 `thoughtSignature` 无损回传**：
  - 逐帧解析 Gemini SSE JSON（`candidates[].content.parts[]`）：`part.thought == true` 的 `text` 分流至 `ReasoningContent`，普通 `text` 分流至 `Content`，`functionCall` 转为 Eino `ToolCall`（自动分配唯一 `ID` 并在回传 `functionResponse` 时关联工具名）；
  - 完整保留 `model` 轮次输出的原始 `thought` 块及各 `part` 上的 `thoughtSignature` 至 `schema.Message.Extra["gemini_model_parts"]`，在 ReAct 下一轮构造 `contents` 的 `model` 消息时原样回传（防止 Gemini 2.5/3 在工具调用续轮因缺少 `thoughtSignature` 报 400）；
  - 从 `usageMetadata` 提取 `promptTokenCount`、`candidatesTokenCount`、`thoughtsTokenCount`、`cachedContentTokenCount`、`totalTokenCount`；支持非流式 JSON 数组/单对象响应回退。

#### Scenario: Gemini 原生流式调用、思考分流与 `thoughtSignature` 无损回传
WHEN 用户使用 `gemini-*` 模型执行带工具调用的多轮流式对话，THEN 请求直达 `/v1beta/models/{model}:streamGenerateContent?alt=sse`，SSE 帧正确分离 `thought: true` 思考文本与正式回答文本并解析 `functionCall`，下一轮请求在 `model` 历史块中原样回传 `thoughtSignature` 且准确汇总 `cachedContentTokenCount` 与 `thoughtsTokenCount`。

---

## 6. 前缀稳定化与工作台粘性会话（`prefer` 模式）

### Requirement: 静态/动态提示词前缀分离与工作台 `prefer` 通道亲和复用

为最大化四协议（Anthropic、OpenAI、Gemini、DeepSeek/Qwen/Kimi/GLM）的 Prompt Cache 命中率并避免同轮或同会话中途随机跳渠道：

- **前缀稳定化**：
  - `beforePromptBuildHook` 将每轮变化的动态自动回忆长期记忆（`recalledText`）与静态系统提示（用户设定、能力规则、常驻技能、按需技能目录）拆分为独立片段存储于 `ChatHookContext` / `schema.Message.Extra`；各协议编码器确保静态系统提示与确定性顺序的工具定义位于最前部稳定前缀，动态自动回忆记忆置于静态前缀之后，避免每轮动态记忆变化导致整段静态系统提示与工具定义缓存失效。
- **工作台粘性会话（复用 `service/channel_affinity.go`，零第二套框架）**：
  - 工作台每次对话与 ReAct 工具循环调用均传递稳定内部会话粘性键 `SessionKey`（基于 `conversation_id` 派生；在 `service/channel_affinity.go` 中结合 `user_id`、`model_name` 隔离，因此跨模型转移对话后自动开启新模型的独立粘性绑定，互不污染）。
  - 在 `service/channel_affinity.go` 的 `GetPreferredChannelByAffinity` 中，当检测到 `c.GetBool("mowan_workspace_internal_relay")` 且存在非空 `mowan_workspace_session_key` 时，优先按内置工作台亲和逻辑处理（仍受全局 `channel_affinity_setting.Enabled` 开关控制，TTL 沿用 `DefaultTTLSeconds`，默认 3600s）：
    - 强制采用 **`SessionMode = "prefer"`**（`SkipRetry = false`），绝不误命中外部 CLI 规则（如 `codex cli trace`、`claude cli trace`）的 `strict` 模式或 CLI Header 透传模板；
    - 智能路由下读写既有 `mowan:smart_affinity:v1`（`routingBinding{Group, ChannelID}`），普通模式下读写 `new-api:channel_affinity:v1`；
    - 命中健康且仍满足当前参与集/组权限/策略过滤的绑定渠道时优先复用（通过 `MarkChannelAffinityUsed` 写入既有日志元信息与缓存命中率观测）；若绑定渠道已禁用、被用户排除出参与集、不健康或发生可重试失败，按 `prefer` 语义自动回退智能路由选择下一个健康渠道，并在成功后经 `RecordChannelAffinity` 更新绑定（`SwitchOnSuccess`）。
  - 单次多模型对比（`CompareDialog`）按各自模型会话独立隔离绑定，互不干扰。

#### Scenario: 同会话 ReAct 多轮粘性复用与不误触 CLI strict 规则
WHEN 用户在工作台发起一次需要多轮工具调用（如先取 PPT 格式规范再生成 PPT）的对话并随后继续追问，且分别测试绑定渠道健康与绑定渠道突发不可用两种情形，THEN 请求经由 `service/channel_affinity.go` 以 `prefer` 模式绑定并复用同一健康渠道（不触发 `codex cli trace`/`claude cli trace` 的 `strict` 拒切），当绑定渠道被排除或失效时平滑回退到另一健康候选渠道并在成功后刷新绑定。

---

## 7. 管理员默认 + 用户自定义故障自动切换重试

### Requirement: 管理端默认配置、用户高级设置覆盖与严格边界控制

解决系统全局 `common.RetryTimes == 0` 时工作台智能调度遇到单渠道 5xx/不可用即中断的问题，同时把控制权交给管理员与用户：

- **管理员默认配置**：
  - 在 `mowan_workspace_settings` 中持久化键 `chat_relay_defaults`（`ChatRelayDefaults{DefaultFailoverRetries int}`），合法范围 `0–5`，未配置时初始默认值为 `2`。
  - 挂载管理端接口 `GET /api/mowan/admin/workspace/relay-defaults`（`authz.WorkspaceAdminRead`）与 `PUT /api/mowan/admin/workspace/relay-defaults`（`authz.WorkspaceAdminWrite`），按仓库规范经 `handlePermissionRoute` 同时登记 Casbin 与 PAT Scope 并在 `router/access_token_scope_test.go` 登记断言；越界输入返回 400。
  - 在控制台 `WorkspaceAdminPage` 提供直观配置项，允许管理员查看与保存默认故障自动切换重试次数（`0–5`）。
- **用户高级设置自定义**：
  - `mowan_user_advanced_settings`（`UserAdvancedSettings`）新增列 `failover_retries`（`gorm:"not null;default:-1"`，兼容 SQLite / MySQL / PostgreSQL 存量库升级与重复启动）：
    - `-1`：跟随管理员默认（所有存量用户与新用户默认值，点击「恢复默认」也回到 `-1`）；
    - `0`：关闭自动切换重试（首跳失败直接报错）；
    - `1–5`：用户自定义最多故障切换次数。
  - `GET/PUT/POST /api/mowan/workspace/agent/settings*` 返回 `settings.failover_retries`、`effective.effective_failover_retries`、`effective.admin_default_failover_retries` 及 `limits.max_failover_retries = 5`。
  - 前端 `AdvancedSettingsDialog` 的「消耗控制」区新增「故障自动切换重试次数」配置行与完整 `?` `HelpPopover`（展示当前管理员默认值，说明「跟随系统默认 / 自定义 0–5 次」，明确提示仅对智能调度生效、手动指定单渠道始终 0 切换且流式已输出正文后不跨渠道拼接）。
- **运行时严格边界**：
  - 工作台发起对话请求时解析 `effectiveFailoverRetries`（用户值 `>= 0` 用用户值，否则用管理员默认值，严格夹取在 `0..5`）传入 `InternalChatRelayRequest.FailoverRetries`。
  - `controller/workspace_relay.go` 仅在非手动锁渠道（`req.ManualChannelID == nil || *req.ManualChannelID <= 0`）时将 `mowan_workspace_retry_limit` 写入 Gin Context；`controller/relay.go` 与 `service/mowan_routing_plan.go` 仅对 `mowan_workspace_internal_relay == true` 的请求应用该上限（计算 `retryLimit` 与 `RoutingPlan.Budget`）。
  - **零副作用约束**：手动锁定单一渠道严格保持 `PinRetrySingleAttempt`（0 切换）；外部 `/v1/*` API 令牌请求完全不受工作台设置影响，仍严格遵循全局 `common.RetryTimes`；一旦上游已开始输出流式响应正文，遵循 `smart-routing` 既有流屏障契约不再跨渠道重试拼接。

#### Scenario: 管理员配置默认重试、用户在高级设置覆盖及故障自动切换边界验证
WHEN 管理员将默认故障切换重试次数设为 `2`、用户保持「跟随默认」在智能调度下命中返回 503 的异常渠道，以及随后用户在高级设置中改为 `0` 或切换为手动锁定单渠道再次发起请求，THEN 跟随默认且智能调度时自动故障转移到同策略健康渠道完成生成并刷新粘性绑定；用户改为 `0` 或手动锁单渠道时严格不触发切换直接返回原错；外部 `/v1/*` 令牌调用仍严格遵守全局 `common.RetryTimes`。

---

## 8. 全协议缓存 Token 精准回收与前端用量详情展示

### Requirement: 结算层只读透传缓存统计与气泡用量详情 7 语种展示

- **只读透传（严守 `.agents/rules/billing.md`）**：
  - `service/text_quota.go` 在 `PostTextConsumeQuota` 完成结算后，将已计算好的 `summary.CacheTokens` 写入 `mowan_settled_cache_read_tokens`，将 `cacheWriteTokensTotal(summary)` 写入 `mowan_settled_cache_creation_tokens`；严禁修改任何费率、Token 归一化、舍入、预扣或退款逻辑。
  - `controller/workspace_relay.go` 读取上述两个 Context 键回传至 `InternalChatRelayResult`；`GatewayChatModel` 优先使用网关结算值，若流式未经过结算钩子（如单测替身）则回退使用协议解析器提取的缓存 Token；Eino ReAct 多轮工具循环按轮次累加 `CacheReadTokens` 与 `CacheCreationTokens`，并记录本轮最终使用的 `RelayProtocol`。
  - `workspace/chat_stream.go` 将 `cache_read_tokens`、`cache_creation_tokens`、`relay_protocol` 持久化至 `WorkspaceMessage.Meta`（复用既有 `meta_json` 列，零破坏性结构变更）并在 SSE `usage` 事件（含幂等重放路径）同步下发。
- **前端展示与 7 语种国际化**：
  - `CloudChatStage.tsx` 与 `CompareDialog.tsx` 在处理 `usage` SSE 事件时同步合并 `cache_read_tokens`、`cache_creation_tokens`、`relay_protocol` 到消息 `meta`。
  - `ChatMessageCard.tsx` 在底部可展开的「用量详情」卡片（`usage-details-${msg.id}`）中：
    - 当 `cache_read_tokens > 0` 时展示「缓存命中」项，格式为 `<数值> (<命中率>%)`；命中率口径按协议精确区分：`claude_messages` 分母为 `prompt_tokens + cache_read_tokens + cache_creation_tokens`（Anthropic `input_tokens` 不含缓存），其他协议（`openai_responses`、`gemini_native`、`openai_chat`）分母为 `prompt_tokens`（已含缓存读取，且防御 `prompt_tokens < cache_read_tokens` 时取较大值保证命中率不超过 100%）；
    - 当 `cache_creation_tokens > 0` 时展示「缓存写入」项。
  - 所有新增前端文案（高级设置行与 `?` 气泡、用量详情缓存字段、管理后台默认故障切换配置）通过 `t()` 补齐 `zh`、`zh-TW`、`en`、`fr`、`ja`、`ru`、`vi` 全部 7 种语言。

#### Scenario: 全协议缓存 Token 透传与前端用量详情实时及刷新展示
WHEN Claude、OpenAI Responses、Gemini 或 DeepSeek 对话在网关结算时产生缓存读取或缓存写入 Token，THEN 后端在不改动任何计费金额的前提下将 `cache_read_tokens`、`cache_creation_tokens` 与 `relay_protocol` 落库并经 `usage` SSE 推送给前端，气泡底部展开「用量详情」立即展示准确的缓存命中数、按协议口径计算的命中率与缓存写入数，刷新页面后展示结果保持一致且 7 种语言无缺失翻译键。
