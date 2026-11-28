# 目标

为魔丸 AI 大模型工作台落地「方案 B：四协议原生栈 + 粘性会话 + Prompt Cache 优化 + 可配置故障转移」，替代当前全模型统一经 `/pg/chat/completions` 转发的单协议路径：

1. **四协议家族原生分流**：按模型家族直连网关原生协议入口——Anthropic Claude 走 `/v1/messages`、OpenAI 现代对话/推理模型走 `/v1/responses`、Google Gemini 走 `/v1beta/models/{model}:streamGenerateContent?alt=sse`、DeepSeek/Qwen/Kimi/GLM 等其余对话模型走 `/v1/chat/completions`，消除跨协议二次转换损耗，并在 ReAct 工具循环内无损回传各协议原生思考状态与签名。
2. **工作台粘性会话（`prefer` 模式）与可配置故障转移**：复用网关既有 `service/channel_affinity.go` 与智能路由亲和缓存（`mowan:smart_affinity:v1`，不另建第二套会话框架），按会话+模型优先复用健康渠道且不误触发 CLI `strict` 规则；故障自动切换重试次数由管理员在后台配置默认值（默认 `2`，范围 `0–5`），并支持用户在工作台「高级设置」中自定义（默认跟随管理员设置，手动锁单渠道仍严格 0 切换）。
3. **Prompt Cache 命中最大化与透明观测**：Claude 自动注入最多 3 处 5m `ephemeral` `cache_control` 断点，OpenAI Responses 透传稳定 `prompt_cache_key`，全协议稳定静态/动态提示前缀顺序；全链路只读透传已结算缓存读取/写入 Token 并在气泡底部「用量详情」展开卡展示（补齐 7 语种国际化）。

# 已确认决策

- **D1（协议覆盖范围）**：采用 **4 协议全量方案**：
  - Claude (`claude-*`) → `/v1/messages` (`RelayFormatClaude`)
  - OpenAI 现代对话/推理 (`gpt-4o*`、`gpt-4.1*`、`gpt-5*`、`gpt-6*`、`o1*`、`o3*`、`o4*`、`codex*`，排除 `gpt-oss-*` 与非 chat 模型) → `/v1/responses` (`RelayFormatOpenAIResponses`)
  - Gemini (`gemini-*`) → `/v1beta/models/{model}:streamGenerateContent?alt=sse` (`RelayFormatGemini`)
  - DeepSeek / Qwen / Kimi / GLM / MiniMax / 其余模型 → `/v1/chat/completions` (`RelayFormatOpenAI`)
- **D2（故障转移重试策略）**：由管理员在工作台运营后台配置默认值（`default_failover_retries`，范围 `0–5`，初始默认 `2`），同时在工作台「高级设置 → 消耗控制」提供用户自定义项（`-1` 表示跟随管理员默认，`0–5` 自定义次数；手动锁单渠道严格 0 切换；流式已输出正文后不跨渠道拼接；外部 `/v1/*` API 仍严格遵循全局 `common.RetryTimes`）。
- **D3（Claude 缓存 TTL 与前端展示）**：Claude 自动断点默认采用 **5 分钟 `ephemeral`**；后端只读透传已结算 `cache_read_tokens` / `cache_creation_tokens`，并在前端对话气泡底部「用量详情」展开卡展示缓存命中（含命中率）与缓存写入 Token，同步补齐 7 语种翻译。
- **D4（执行组织方式）**：本需求核心改动紧耦合在工作台内部 Relay 协议契约、Eino `GatewayChatModel` 状态流转与亲和/路由接点上，作为单一内聚 Native Change 执行（不拆分 Supervisor 子任务），以减少跨 worktree 合并摩擦并保证编译与测试原子验证。

# 范围

## 目录结构

### 新建
- `internal/mowan/agentkit/protocol_router.go`：四协议模型家族分流规则（`ResolveChatProtocol`）、会话亲和键与 `prompt_cache_key`/`metadata.user_id` 生成、统一请求构造与 SSE/JSON 响应解析接口，以及前缀静态/动态分离辅助函数。
- `internal/mowan/agentkit/protocol_claude.go`：Anthropic `/v1/messages` 原生请求构造（`system` 分块、工具与消息 5m `ephemeral` 断点注入、多模态 `image`/`document` 块、`thinking`+`signature`+`redacted_thinking` 回传）与 SSE/JSON 解析器。
- `internal/mowan/agentkit/protocol_responses.go`：OpenAI `/v1/responses` 原生请求构造（`instructions`、`input` 项、`tools`、`store: false`、`include: ["reasoning.encrypted_content"]`、`prompt_cache_key`、加密 `reasoning` 项回传）与 SSE/JSON 解析器。
- `internal/mowan/agentkit/protocol_gemini.go`：Google Gemini `/v1beta/models/{model}:streamGenerateContent?alt=sse` 原生请求构造（`systemInstruction`、`contents`、`inlineData`、`functionDeclarations`、`thought`/`thoughtSignature` 回传）与 SSE/JSON 解析器。
- `internal/mowan/agentkit/protocol_test.go`：四协议分流、请求编解码、断点注入、思考签名无损回传、流式事件与同步响应回退单元测试。

### 修改
- `service/mowan_routing_plan.go`：
  - `isAllowedPlaygroundRoutingPath` 在 `mowan_workspace_internal_relay == true` 门禁下放行 `/v1/messages`、`/v1/responses`、`/v1beta/models/*`；
  - `RoutingPlanFor` 对工作台内部请求支持读取受控的 `mowan_workspace_retry_limit` 上下文覆写（计算 `Budget = max(1, 1+retryLimit)`），不影响外部 API。
- `service/channel_affinity.go`：在 `GetPreferredChannelByAffinity` 中支持工作台内部会话上下文键（`mowan_workspace_session_key`），强制以 `SessionMode = "prefer"` 复用既有智能路由亲和缓存（`mowan:smart_affinity:v1`）与普通亲和缓存（`new-api:channel_affinity:v1`），不误匹配外部 CLI 的 `strict` 规则或其 CLI Header 透传模板。
- `service/text_quota.go`：在 `PostTextConsumeQuota` 结算后只读透传 `mowan_settled_cache_read_tokens` 与 `mowan_settled_cache_creation_tokens` 到 Gin Context（严守 `.agents/rules/billing.md`，不改动任何计费/预扣/舍入/退款公式）。
- `controller/relay.go`：在 `Relay` 中仅当 `c.GetBool("mowan_workspace_internal_relay")` 且存在受控 `mowan_workspace_retry_limit` 时采用工作台重试上限（手动锁渠道仍受 `constraints.SuppressesRetry()` 约束为 0 重试），外部 `/v1/*` 请求保持 `common.RetryTimes` 不变。
- `controller/workspace_relay.go`、`controller/workspace_agentkit_relay.go`：扩展 `executeWorkspaceChatRelay` 支持按 `Protocol` 分派至 `/v1/messages` (`RelayFormatClaude`)、`/v1/responses` (`RelayFormatOpenAIResponses`)、`/v1beta/models/{model}:streamGenerateContent?alt=sse` (`RelayFormatGemini`)、`/v1/chat/completions` (`RelayFormatOpenAI`)，设置 `mowan_workspace_internal_relay: true`、`mowan_workspace_session_key`、`mowan_workspace_retry_limit` 与协议必需 Header（如 `anthropic-version`），回收并回传 `CacheReadTokens` / `CacheCreationTokens`；保留对 `workspace_studios_relay` / OCR 旧调用的向后兼容。
- `internal/mowan/workspace/schema.go`、`internal/mowan/workspace/handlers_admin.go`、`router/mowan-router.go`、`router/access_token_scope_test.go`：在 `mowan_workspace_settings` 中增加 `chat_relay_defaults`（`ChatRelayDefaults{DefaultFailoverRetries int}`，默认 `2`，校验 `0..5`）及受 Casbin + PAT Scope 保护的 `GET/PUT /api/mowan/admin/workspace/relay-defaults`。
- `internal/mowan/workspace/chat_stream.go`：扩展 `InternalChatRelayRequest` / `InternalChatRelayResult` / `ChatHookResult` 字段（协议、会话键、故障切换重试次数、缓存读写 Token），在 `usage` SSE 事件与 `WorkspaceMessage.Meta` 中记录 `cache_read_tokens`、`cache_creation_tokens`、`relay_protocol`；同步为非 Hook 路径补齐会话粘性标识与重试参数透传。
- `internal/mowan/agentkit/schema.go`、`internal/mowan/agentkit/settings.go`、`internal/mowan/agentkit/routes.go`：在 `UserAdvancedSettings` 新增 `FailoverRetries int`（默认 `-1` 跟随管理员默认，允许 `0..5`），在 `EffectiveSettings` 输出 `EffectiveFailoverRetries` 与 `AdminDefaultFailoverRetries`，在 `/api/mowan/workspace/agent/settings` 响应返回范围限制与管理员默认值；`HandleResetSettings` 恢复为 `-1`。
- `internal/mowan/agentkit/gateway_model.go`、`internal/mowan/agentkit/eino_engine.go`：接入四协议请求构造与流式/非流式解析，在 `schema.Message.Extra` 中保存并回传 Claude `thinking/signature/redacted_thinking`、OpenAI Responses `reasoning` 项、Gemini `thought/thoughtSignature`；优化 `beforePromptBuildHook` 将静态系统指令/常驻技能/能力规则与动态自动回忆记忆分区，保障静态前缀缓存稳定；累计多轮 ReAct 的 `CacheReadTokens` / `CacheCreationTokens` 与 `RelayProtocol`。
- `web/src/features/mowan/workspace/api.ts`、`web/src/features/mowan/workspace/agent/types.ts`、`web/src/features/mowan/workspace/agent/AdvancedSettingsDialog.tsx`、`web/src/features/mowan/workspace/chat/ChatMessageCard.tsx`、`web/src/features/mowan/workspace/chat/CloudChatStage.tsx`、`web/src/features/mowan/workspace/chat/CompareDialog.tsx`、`web/src/features/mowan/workspace-admin/WorkspaceAdminPage.tsx` 及 `web/src/i18n/locales/{zh,zh-TW,en,fr,ja,ru,vi}/`：
  - 高级设置「消耗控制」新增「故障自动切换重试次数」控件与 `?` `HelpPopover`；
  - 气泡底部「用量详情」展开卡新增缓存命中（含按协议口径计算的命中率）与缓存写入展示；
  - 管理端 `WorkspaceAdminPage` 新增工作台对话默认故障切换重试配置；
  - 补齐全部 7 语种翻译与前端单测。

### 明确不建
- 不另建第二套渠道粘性存储或独立会话框架，不新增独立后台权限资源（复用 `authz.WorkspaceAdminRead` / `authz.WorkspaceAdminWrite`）。
- 不新增独立工作台数据库表（默认配置复用 `mowan_workspace_settings`，缓存遥测复用 `mowan_messages.meta_json`，用户自定义仅向 `mowan_user_advanced_settings` 增量加列）。

# 非目标

- 不修改任何现有计费公式、费率表、预扣/结算/退款数学规则或外部 `/v1/*` 公开 API 的重试与 CLI 亲和规则。
- 不改变手动锁定单渠道时「失败直接返回、严格 0 切换」及「流式正文已开始输出后不跨渠道拼接」的既有契约。
- 不在本次改造图片/视频/音频 Studio、音视频 Sidecar 或非对话工具接口。
- 不实现 Claude 1h TTL 自定义开关或 Gemini 显式 `cachedContents` 服务端缓存对象管理（Gemini 走 Google 自动隐式上下文缓存 + 稳定前缀 + 粘性渠道复用）。

# 约束

- 根模块 JSON 编解码统一使用 `common.Marshal` / `common.Unmarshal` / `common.UnmarshalJsonStr` / `common.DecodeJson`。
- 涉及 `service/text_quota.go` 严格遵守 `.agents/rules/billing.md`（仅只读透传已结算值，不修改计费与饱和保护逻辑）。
- `mowan_user_advanced_settings` 新增 `failover_retries` 列须兼容 SQLite、MySQL >=5.7.8、PostgreSQL >=9.6 新库建表、存量升级与重复启动（GORM 默认值 `-1`）。
- 前端全部新增 UI 文案通过 `t()` 补齐 7 种语言，数字格式化使用现有 `formatNumber` 与 `toIntlLocale` 工具。

# 验收示例

详见目标规格 [`specs/workspace-native-protocols/spec.md`](specs/workspace-native-protocols/spec.md)：

1. **四协议家族分流与智能路由放行**：Claude、OpenAI 现代模型、Gemini、DeepSeek/Qwen 等其余模型自动分流至各自原生协议入口并通过智能路由、参与集与网关真实计费；旧单轮调用与跨模型转移保持兼容。
2. **Claude `/v1/messages` 原生协议、5m 缓存断点与无损思考回传**：正确生成最多 3 处 `ephemeral` 断点与 `metadata.user_id`，在多轮工具循环中无损回传 `thinking`/`signature`/`redacted_thinking`。
3. **OpenAI `/v1/responses` 原生协议、`prompt_cache_key` 与加密推理回传**：直连 `/v1/responses` 并传递 `prompt_cache_key`、`store: false`、`include: ["reasoning.encrypted_content"]`，多轮工具调用无损回传 `reasoning` 项。
4. **Gemini `/v1beta/models/*` 原生协议与 `thoughtSignature` 回传**：直连 Gemini 原生 SSE 流式接口，分离思考与正文，多轮工具调用无损回传 `thoughtSignature` 并正确回收 `cachedContentTokenCount`。
5. **前缀稳定化与工作台 `prefer` 粘性会话**：静态系统指令/技能/工具前置、动态记忆后置；同一会话 ReAct 多轮与续聊经 `service/channel_affinity.go` 以 `prefer` 模式复用健康渠道，绝不误触 CLI `strict` 规则。
6. **管理员默认 + 用户自定义故障自动切换重试**：管理后台可配置默认故障切换重试次数（0–5，默认 2），用户高级设置支持跟随默认或自定义 0–5 并附 `?` 说明；智能调度命中 5xx/故障渠道时按配置自动切换健康渠道并更新粘性绑定，手动锁单渠道与外部 `/v1/*` 请求语义不受影响。
7. **全协议缓存 Token 透传与用量详情 7 语种展示**：后端结算后透传缓存读取/写入 Token，前端气泡「用量详情」展开卡实时及刷新后准确显示缓存命中/写入与命中率，7 语种完整覆盖。
8. **全栈构建、单测、迁移与真实对话端到端验证**：Go 三模块与前端检查/测试/构建全绿，真实本地工作台验证多轮工具对话故障切换、粘性复用与原生协议 Prompt Cache 命中展示。
