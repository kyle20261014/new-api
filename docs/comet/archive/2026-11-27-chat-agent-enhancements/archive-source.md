# 归档材料来源

- Parent Run: llm-workspace
- Archive Action: llm-workspace:37
- Contract: llm-workspace:1
- Candidate: caf96e458713c686d54858d281b6678420432b6a
- Verifier: d9bb5ae6-e925-4fc9-9d22-d472e38b4d45
- Integration Action: llm-workspace:36

- brief.md
- specs/llm-workspace/spec.md

## Parent 原始简报

# 目标

在现有 `new-api` 网关仓库内落地魔丸 AI 正式生产工作台第一版（**大模型板块全功能 + 必需公共底座**，双入口 `/workspace` 与 `/console/mowan/workspace`），取代纯前端离线原型的数据模拟链路，全面打通网关真实认证、智能路由、流式推理、异步任务插件、私有资产存储与计费结算，并完整对齐参考站点（`https://ai.lk888.ai/home?menu=all`）各模块 `?` 悬浮说明、`ⓘ` 计费规则弹窗与二次确认交互中的全部产品逻辑细则。

同时，在第一版架构设计与三方库选型阶段**一次性统筹落地后续智能体板块（46 个正式可见智能体 + 1 个条件隐藏智能体，横跨证据研读、一键生 PPT、文本 S2、生图 S2、无限画布 S2、AI 漫剧/MV/数字人/多帧视频、图像/视频精修工坊、CLI 助手引导 6 大技术家族）所需的底层技术与三方依赖**，并在第一版 `/workspace` 中内嵌已校对的「智能体」与「灵感广场」交互原型作为状态隔离的演示效果。

---

# 技术路线与三方库选型定案（统筹第一版大模型 + 后续智能体全功能）

| 技术域 | 仓库已有直接复用 | 本次确认新增组件 / 三方库（协议） | 第一版（大模型板块）核心职责 | 后续（智能体板块 6 大家族）无缝复用路径 |
| --- | --- | --- | --- | --- |
| **① 前端外壳、状态与虚拟化** | `react` 19.2、`@tanstack/react-router` 1.170、`@tanstack/react-query` 5.101、`zustand` 5.0、`@tanstack/react-virtual` 3.14、`@base-ui/react` 1.6、`tailwindcss` 4.3、`i18next` 26、`@lobehub/icons` 5.22 | *无需新增* | 独立全屏路由 `/workspace`、模型/会话/任务缓存与轮询（GET 候选带 `disableDuplicate: true`）、统一 `?` 富文本说明浮层（`HelpPopover`）与 `ⓘ` 计费说明、长会话虚拟滚动、7 语言与 5 套主题 | 智能体统一侧栏目录、46 个智能体工作区子路由懒加载、项目历史虚拟化 |
| **② 流式通信、导图、12 类图表与沙箱** | `sse.js` 2.8、`ai` 7.0、`stream-markdown-parser` 1.2、`marked` 18、`shiki` 4.3、`katex` 0.18、`dompurify` 3.4、`@visactor/react-vchart` 2.1.7、`qrcode.react` 4.2、`components/ai-elements/*` | **前端新增（v1）**：<br>1. `markmap-lib` + `markmap-view`（MIT，动态分包）<br>2. `fflate`（MIT，~8KB，`.zip` 解压与打包） | POST SSE 正文/推理/工具事件分流；`@visactor/react-vchart` 原生渲染全部 **12 类图表（含 K 线图）** 并导出 PNG；`markmap` 渲染交互导图；`fflate` 导入 `.zip` 技能包与多图打包；`<iframe sandbox="allow-scripts">` 隔离网页运行与随时停止预览 | `gushis2` 股市研报与 `baogaoyandu` 财报图表直接复用 `vchart`；`beikes2`/`shipincehuas2` 复用 `markmap`；生图 S2 套图打包与画布导出复用 `fflate` |
| **③ 画布、精修蒙版与 3D 交互（智能体预留）** | `@xyflow/react` 12.11.1（已在 `devDependencies`）、`three` 0.185.0（已安装） | **后续 v2 智能体阶段按需引入**：<br>1. `@xyflow/react` 移至 `dependencies` + `@dagrejs/dagre`（MIT）<br>2. `konva` + `react-konva`（MIT，2D 分层蒙版）<br>3. `wavesurfer.js` 7.x（BSD-3，音轨波形） | v1 统一 `ArtifactRef` 与 `AssetRecord` 引用契约，供后续画布与精修节点直接消费 | `wuxianhuabu` 无限画布 S2 用 `@xyflow/react`；`imageedit`/`shangpintugongfang`/`videoerase` 涂抹蒙版与视频框选用 `react-konva`；`baogaoyandu` 3D 场景用 `three` |
| **④ Agent 编排与工作流状态机** | `golang.org/x/sync`、`bytedance/gopkg/util/gopool`、网关 `Relay`、`/v1/tools/{search,fetch}`、`tokenkit` | **后端新增（v1）**：<br>`github.com/cloudwego/eino`（Apache-2.0，仅用强类型 `compose` 有向图与 Interrupt/Checkpoint 内核）+ 自研网关内部 `Relay` 适配层 | 驱动 29 项高级设置：可控 ReAct 工具循环、深度研究 4 项强制接管与恢复、对话内共享配额生图/视频/音频/文档/双向媒体处理、三层 Token 预算（`70%` 切块夹取 + `30%` 窗口余量 + 累计熔断收尾） | 直接支撑 4–5 阶段分步人工确认/全自动双模式（报告研读、PPT、S2 集群）、多模型并发汇聚（`duomoxing`）及无限画布 DAG 拓扑执行 |
| **⑤ 私有对象存储与安全网关** | `github.com/aws/aws-sdk-go-v2` 1.41.5、`gabriel-vasile/mimetype`、`service.RegisterSystemTaskHandler` | **后端补齐官方子包（v1）**：<br>`github.com/aws/aws-sdk-go-v2/service/s3` + `feature/s3/manager`（Apache-2.0） | `LocalFS` 本地私有存储 + S3/OSS/COS/TOS/MinIO/R2 兼容对象存储；魔数校验、Range 流式播放、附件 30 天定时清理（文本永久保留） | 智能体素材、漫剧角色/场景/道具一致性资产卡、研报与 PPT 成品统一归档 |
| **⑥ 文档高精解析与母版级生成（双引擎）** | 标准库 `archive/zip`、`encoding/xml`、网关视觉/OCR 模型通道 | **可插拔 Python Sidecar（v1，`uv` 管理）**：<br>`FastAPI` + `PyMuPDF` + `pdfplumber` + `python-pptx` + `python-docx`/`docxtpl`<br>**Go 纯原生保底（v1）**：<br>`github.com/xuri/excelize/v2`（BSD-3）+ 纯 Go OOXML/基础 PDF 保底 | Sidecar 在线时提供高精跨页表格/坐标 `bbox` PDF 解析、文档结构大纲提取、母版级 `.pptx` 与标准版式 `.docx` 生成（扫描页走网关视觉/OCR 模型）；`excelize/v2` 负责 `.xlsx` 流式读写，Sidecar 未启动时自动平滑降级纯 Go 保底 | **一次拉满后续核心智能体质量**：`baogaoyandu` 年报跨页财务表与原文框选溯源、`ppt` 商业母版幻灯片填充、`gongwens2`/`shangwus2` 国标公文与标书导出直接复用同一 Sidecar |
| **⑦ 混合语义检索与长上下文切块** | `tokenkit/`、网关 `RelayFormatEmbedding`、GORM SQLite/MySQL/PG 驱动 | *无需外部向量数据库*（`BLOB/BYTEA` `float32` 向量 + Go 内存余弦相似度 + BM25 关键词 RRF 混合重排） | 支撑超大附件/粘贴长文/长对话历史/大工具输出 4 类切块按需取段、历史对话召回、跨对话召回、长期记忆自动回忆（`<=2500 tokens`）；未配 Embedding 时自动降级关键词检索 | `baogaoyandu` 跨数百页研报证据召回、`xiaoshuos2`/`jubens2` 长篇设定与伏笔一致性召回 |
| **⑧ 音视频处理与异步任务桥接** | `plugins/tasks/*`（11 个内置任务插件）、`model/task.go`、`golang.org/x/image`、MP4/WAV/MP3/OGG/FLAC 解析库 | **宿主机运行时**：`ffmpeg` + `ffprobe`（受控数组参数工作池）<br>**任务插件扩展**：海螺音乐 2.5/2.5+、智能时长多退少补与海螺/MiniMax 双槽位语音克隆适配 | 用户态安全任务桥接；Canvas/WebCodecs + `ffmpeg` 队列完成全部 18 项音视频与图片处理；三栏专家帮写提示词、结构化 AI 写词、双槽位语音克隆与 7 天首次合成永久激活生命周期 | `manju*` 漫剧多轨音画字幕合成、`yinyuemv` 鼓点对齐合成、`zhineng-duozhen` 多关键帧视频无缝拼接直接复用 |
| **⑨ 计费、权限与三库迁移** | `common/quota_math.go`（`QuotaFrom*Checked`）、`pkg/billingexpr`、`service/authz`、`smartrouting`、`modeldiagnostics` | *无需新增* | 严格执行 `.agents/rules/billing.md` 边界校验与饱和审计；Casbin + PAT Scope 保护管理接口；三数据库幂等迁移 | 智能体按 `agent_run_id` 分步消耗归集与单步退费 |

---

# 已确认关键决策（Decisions）

1. **交付边界与 Supervisor 拆分（Q1 = A）**：本次 Change 采用 **Supervisor Change** 完整交付大模型板块（`L-01`~`L-61`）与必需公共底座（`C-01`~`C-44`），按模块与职责边界拆分为 5 个有序子任务 + 父级全量集成验收：
   - `workspace-foundation`（覆盖 `A1`~`A4`）：全屏双入口外壳、四宫格与原型演示桥接、5 主题与 7 语言偏好、统一 `?` 富文本说明浮层与 `ⓘ` 计费弹窗基础组件、真实模型目录（置顶/我的模型/指南）与智能路由渠道管理（含「什么是智能调度」四策略详解与实际响应渠道结算说明）、右上角 9 项授权菜单、开放 API 面板与控制台运营管理端。
   - `cloud-chat-and-assets`（依赖 `workspace-foundation`，覆盖 `A5`~`A8`）：私有对象存储与统一资产库（含角色/场景/道具标签与 30 天清理）、云端多会话流式执行与中断恢复（含 `按 token 计费 ⓘ` 完整原理说明）、模型附件规格悬停提示与长按语音转写/全屏编辑输入器、历史会话转移/去重合并/导出、右侧轮次导航与多模型对比。
   - `docmedia-sidecar-and-processing`（依赖 `workspace-foundation`，与 `cloud-chat-and-assets` 并行，覆盖 `A9`~`A11`）：`uv` 管理的 Python 文档/媒体 Sidecar（含文档结构大纲提取）+ Go `excelize/v2` 与基础解析降级保底、受控 `ffmpeg` 队列与前端联动完成 18 项音视频处理工具箱（支持聊天内双向处理用户附件与 AI 刚生成的图/视/音结果）。
   - `multimodal-studios`（依赖 `cloud-chat-and-assets` 与 `docmedia-sidecar-and-processing`，覆盖 `A12`~`A15`）：用户态统一异步任务中心（动态筛选/重新编辑回填/失败退款透出 + 个人中心作品流联动）、图片生成（自适应双向级联/透明锁 PNG + 三栏「AI 帮写提示词」专家工作台 + 前后对比）、视频生成（12 工作流 + 命名槽位 + 视频版专家帮写 + 1:1 运镜广场 + 智能时长 `-1` 预扣多退少补）、音频生成（结构化「AI 生成歌词」弹窗 + 音乐 + TTS + 38+ 音色库 + 双槽位语音克隆、参考音频复读风险警示与 7 天激活）。
   - `chat-agent-enhancements`（依赖 `cloud-chat-and-assets` 与 `docmedia-sidecar-and-processing`，与 `multimodal-studios` 并行，覆盖 `A16`~`A19`）：`cloudwego/eino` 编排内核与 29 项高级设置（含全量 `?` 详述气泡、三层 Token `70%/30%` 精确夹取、自动携带轮数双分支、跨对话依赖守卫、深度研究 4 项接管与二次确认、关闭上下文优化风险确认、共享生成上限与未选模型拦截、未保存拦截与加载失败锁）、三库兼容混合检索 RRF 与 4 类切块外部记忆（含关闭摘要降级带大纲）、长期记忆（引导式对话采访建档/手改保护/40% 缩减上限/增量撤销）、技能广场（1 常驻 + 30 按需即时生效/免费一键开与付费跳设置分流/润色撤销/`.zip` 覆盖追加导入/举报）及 `markmap`/`vchart` 12 类图表/可随时停止的隔离网页沙箱富产物渲染。
   - 父级集成（覆盖全部 `A1`~`A20`，重点把关 `A20`）：跨子任务联调、计费饱和审计、SQLite/MySQL/PostgreSQL 迁移幂等测试及全仓库构建测试门禁。
2. **Agent 编排内核（Q2 = A）**：引入 `github.com/cloudwego/eino`（Apache-2.0）图编排与断点恢复内核 + 自研网关内部 `Relay` 适配层。
3. **文档与媒体双引擎策略（Q3 = C）**：一步到位采用「Go 主服务 + 可插拔轻量 Python 文档/媒体 Sidecar（`uv` 管理：`PyMuPDF` + `pdfplumber` + `python-pptx` + `python-docx`/`docxtpl` + `ffmpeg`）」，同时内置 Go `excelize/v2` 与基础解析降级保底。
4. **混合语义检索方案（Q4 = A）**：调用网关内部 Embedding + 数据库 `BLOB/BYTEA` 存 `float32` 向量 + Go 内存余弦相似度与 BM25 关键词 RRF 混合重排，未配置 Embedding 渠道时自动降级为关键词检索。
5. **未开发板块入口演示（Q5 = 嵌入原型作演示效果）**：保留侧栏顶部完整四宫格，点击「智能体」与「灵感广场」时内嵌展示状态隔离的交互原型演示效果（剔除 4 个已确认淘汰/合并旧版智能体，演示视频资源按需外部静态映射或轻量化，不膨胀 Go 内嵌二进制）。
6. **参考站点全量 `?`/`ⓘ` 说明与规则对齐（修订确认 = 全部纳入）**：将参考站点高级设置、路由、记忆、技能、生图/视频专家帮写、AI 写词、智能时长与音色克隆说明中的全部 12 项功能与边界细则纳入正式规格与验收标准（文案按魔丸真实计费口径本地化为 7 语种）。

---

# 范围

完整覆盖 `specs/llm-workspace/spec.md` 定义的 `A1` ~ `A20` 全部需求与场景。

## 目录结构

### 新建
- `internal/mowan/workspace/`：工作台核心业务模块（目录元数据聚合、用户偏好、云端会话与消息、资产库与 `BlobStore`、长期记忆与增量回滚、技能广场、提示词专家模板、任务中心桥接、站内信/投诉/反馈/手册、后台管理接口与 `mowan_*` 表迁移）。
- `internal/mowan/docproc/`：`DocMediaEngine` 统一接口、Python Sidecar HTTP 客户端及 Go `excelize/v2` / OOXML / 基础 PDF 与结构大纲保底实现。
- `internal/mowan/mediaworker/`：受控 `ffmpeg`/`ffprobe` 异步媒体处理队列与时长饱和校验服务。
- `internal/mowan/agentkit/`：基于 `cloudwego/eino` 的工具循环、深度研究 4 项接管、混合检索 RRF、三层 `tokenkit` 预算守卫与后续智能体可复用图编排适配层。
- `workers/docmedia/`：`uv` 管理的无状态 Python 文档与媒体计算 Sidecar（`pyproject.toml`、`FastAPI` 路由、`PyMuPDF`/`pdfplumber` 解析器、`python-pptx` 与 `python-docx`/`docxtpl` 生成器及测试）。
- `plugins/tasks/`（按需新增自有 `mowan-*` 插件或扩展）：海螺音乐 2.5/2.5+、智能时长多退少补与双槽位语音克隆任务适配。
- `web/src/features/mowan/workspace/`：正式生产工作台前端实现（布局壳、统一 `?` 说明气泡与 `ⓘ` 计费弹窗、模型目录、云端对话、富产物、生图/视频/三栏专家帮写/运镜广场/音频/AI 写词弹窗/音色克隆/媒体处理、资产库、任务中心、29 项高级设置与二次确认框/记忆/技能、右上角 9 项菜单与个人中心，以及隔离挂载的智能体/灵感广场演示桥接）。
- `web/src/features/mowan/workspace-admin/`：管理控制台工作台运营配置界面。
- `web/src/routes/workspace/`：终端用户全屏根级工作台路由。
- `web/src/routes/_authenticated/console/mowan/workspace/`：控制台兼容跳转与管理页薄路由。
- `web/public/images/mowan/workspace/`：正式功能性 UI 静态资源（46 张运镜广场静/动态 WebP 预览图、音色标准试听音频等）。

### 修改
- `main.go`：挂载 `mowan_*` 自有表迁移（遵循 `common.IsMasterNode`），注册 30 天过期资产清理、7 天未激活克隆音色清理与记忆后台整理系统定时任务。
- `router/mowan-router.go`、`service/authz/`：注册 `/api/mowan/workspace/*`、`/api/mowan/admin/workspace/*` 路由及 Casbin 权限资源与 PAT Scope。
- `controller/playground.go` 或 Relay 最小受控接点：复用流式执行与计费结算链并支持工作台云端会话状态落库，保持原 Playground 兼容性。
- `go.mod`、`web/package.json`、`web/src/i18n/`：引入确认的宽松开源依赖并同步 7 语种文案。

### 明确不建
- 不破坏只读原型 `web/src/features/mowan/llm-demo/` 的独立 `demo:build` 能力。
- 不向 `relaykit/`、`tokenkit/` 引入根模块依赖。
- 不建设充值按钮/流程、桌宠、邀请/商务/下载入口、未授权顶菜单项及 4 个已淘汰/合并旧版智能体。

## 来源覆盖

| 来源条目与位置 | 读取状态 | 需要保留的内容 | Spec 位置 | 验收 ID | 覆盖状态 | 理由或替代关系 |
| --- | --- | --- | --- | --- | --- | --- |
| S1：用户上传截图 `media_1795675033988_0f7c6bd5.jpg` 左侧栏全局区 | complete | 魔丸 AI 品牌标识与收起侧栏按钮；顶部 `大模型 / 智能体 / 灵感广场 / 开放 API` 四宫格导航（智能体与灵感广场嵌入原型作演示效果）；底部头像、昵称与额度条（无充值按钮） | `specs/llm-workspace/spec.md` §2「全屏双入口外壳、响应式导航与原型演示桥接」 | A1 | covered | 当前有效需求（含 Q5 确认结论） |
| S2：用户上传截图 `media_1795675033988_0f7c6bd5.jpg` 左侧模型目录区 | complete | `全部 / 聊天 / 图片 / 视频 / 音频 / 我的` 六分类胶囊滑块；厂商筛选与搜索框；模型卡图标、NEW 徽标、名称、简介与成功率百分比；仅展示已配置可用模型 | `specs/llm-workspace/spec.md` §2「真实模型目录、置顶与我的模型、智能路由渠道管理」 | A3 | covered | 当前有效需求 |
| S3：用户上传截图 `media_1795675033988_0f7c6bd5.jpg` 顶栏与主舞台区 | complete | 左上 `+ 新建对话` 与玩法说明按钮、居中当前模型标识、右上四色彩块「更多操作」按钮（无邀请/商务/下载、无调试角标）、左侧 `对话历史` 拉手、空态模型介绍卡 | `specs/llm-workspace/spec.md` §2「右上角授权 9 项菜单」与 §3「云端多会话流式执行」「历史会话全生命周期」 | A1, A3, A4, A6, A8 | covered | 当前有效需求 |
| S4：用户上传截图 `media_1795675033988_0f7c6bd5.jpg` 底部输入编排区 | complete | 参考资产按钮、`+ 附件 0/10`、长按语音输入提示、文本资产导入、`综合最优` 渠道选择 / `高级设置` / `长期记忆` / 技能激活胶囊、`按 token 计费 ⓘ`、回车/全屏/清空动作丸、发送与右下帮助按钮（无桌宠） | `specs/llm-workspace/spec.md` §2、§3 与 §6 | A3, A5, A6, A7, A16, A18, A19 | covered | 当前有效需求 |
| S5：`planning/llm-platform-replica/WORKSPACE-FEATURE-INVENTORY.md` §一「公共功能 `C-01`~`C-44`」 | complete | 双入口路由、认证权限、5 主题与背景、7 语言与切换器、统一 `?`/`ⓘ` 详述气泡、统一资产库（30 天清理与语义标签）、统一任务中心、智能路由与「什么是智能调度」详解、右上角 9 项菜单与个人中心、开放 API 入口、静态资源迁移与后台运营端 | `specs/llm-workspace/spec.md` §2、§3、§5 与 §7 | A1, A2, A3, A4, A5, A12, A20 | covered | 当前有效需求 |
| S6：`planning/llm-platform-replica/WORKSPACE-FEATURE-INVENTORY.md` §二「大模型功能 `L-01`~`L-61`」 | complete | 模型置顶与我的模型、云端流式对话与会话转移/合并/导出、29 项高级设置及联动确认、长期记忆（对话采访/40% 熔断/增量撤销）、技能广场（分流引导/润色撤销/导入）、多模型对比、富产物（导图/12 类图表/可停止沙箱网页/文档）、生图与视频（三栏专家帮写/12 流/运镜广场/智能时长多退少补）、音频（结构化 AI 写词/TTS/38+ 音色/双槽位克隆与复读警示/7 天激活）、18 项双向媒体处理 | `specs/llm-workspace/spec.md` §2、§3、§4、§5、§6、§7 | A3, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15, A16, A17, A18, A19, A20 | covered | 当前有效需求 |
| S7：`planning/llm-platform-replica/WORKSPACE-FEATURE-INVENTORY.md` §三「智能体功能 `A-01`~`A-50`」 | complete | 46 个正式可见智能体 + 1 个条件隐藏 `claude`：第一版在 `/workspace` 嵌入状态隔离的交互原型作演示体验，同时在 `eino` 编排、Python Sidecar、混合检索与 `ffmpeg` 底座完成技术就位；真实后端业务归后续 Change | `specs/llm-workspace/spec.md` §2 及 §4、§6 底座章节 | A1, A9, A10, A16, A17 | covered | 用户 Q1/Q5 确认范围 |
| S8：`planning/llm-platform-replica/WORKSPACE-FEATURE-INVENTORY.md` §四「灵感广场功能 `I-01`~`I-13`」 | complete | 14 类目、4 视图、瀑布流与详情：第一版在 `/workspace` 嵌入状态隔离的交互原型作演示体验，真实投稿审核与做同款后端归后续 Change | `specs/llm-workspace/spec.md` §2 | A1 | covered | 用户 Q1/Q5 确认范围 |
| S9：`planning/llm-platform-replica/WORKSPACE-FEATURE-INVENTORY.md` §0.3 与 §六「排除范围与锁定决策」 | complete | 排除充值入口、邀请/商务/下载、桌宠、未授权顶菜单项、大模型视图调试控件及 4 个淘汰/合并旧版智能体；锁定双入口方案 B 与仅展示已配置模型 | `specs/llm-workspace/spec.md` §1 与 §2 | A1, A3, A4 | covered | 当前有效约束 |
| S10：用户上传截图 `media_1795677937078_7c1ceef7.jpg` 及参考站 `https://ai.lk888.ai/home?menu=all` 大模型板块全量 `?` 提示与弹窗说明 | complete | 高级设置全部 29 个 `?` 详述气泡、三层 Token `70%/30%` 精确夹取、自动携带轮数双分支、4 项二次确认与拦截锁、4 类切块与关闭摘要降级大纲、对话内双向媒体处理、网页停止预览、长期记忆对话采访与增量撤销、技能免费/付费工具依赖分流、三栏「AI 帮写提示词」专家台、结构化「AI 生成歌词」弹窗、视频智能时长多退少补、克隆音色参考音频复读警示与 `什么是智能调度` / `按 token 计费 ⓘ` 说明 | `specs/llm-workspace/spec.md` §2、§3、§4、§5、§6 | A2, A3, A6, A7, A11, A13, A14, A15, A16, A17, A18, A19 | covered | 用户确认将全部 12 项细则纳入正式规格 |

---

# 非目标

1. **不在第一版开发智能体板块（`A-01` ~ `A-50`）与灵感广场板块（`I-01` ~ `I-13`）的真实后端持久化、审核及扣费链路**（第一版在 `/workspace` 内嵌状态隔离的交互原型作演示效果，并在 `eino`、Python Sidecar、混合检索与 `ffmpeg` 层完成技术底座建设）。
2. **不建设明确排除项**：左下角充值按钮及充值流程、右上角「邀请有礼 / 商务合作 / 下载客户端」、右下角桌宠娃娃、右上角菜单未授权项（隐藏桌宠/每日签到/价格查询/API 文档/全局资产库/系统公告），以及正式大模型视图上的演示调试条。
3. **不绕过网关重建独立计费、鉴权或模型转发体系**，不在正式大模型工作区写死参考站模型名单、虚假渠道延迟、成功率或演示价格（所有 `?`/`ⓘ` 说明均按魔丸真实网关定价与计费口径呈现）。

---

# 验收示例

- 详见 `specs/llm-workspace/spec.md` 中与 `A1` ~ `A20` 一一对应的 20 个完整可验证场景。
