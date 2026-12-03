# 提示词专家、技能广场与工作台运营后台体验升级规格（workspace-experts-skills）

## 1. 概述与架构边界

本规格定义魔丸 AI 大模型工作台（`/workspace`）中「AI 提示词专家工作台」、「技能广场（Skills Plaza）」及控制台「工作台运营后台（`/console/mowan/workspace/admin`）」的数据契约、视觉资源本地化、交互体验与批量运营能力升级。

核心边界：
- 所有新增持久化字段均落在既有 `mowan_` 扩展表（`mowan_prompt_experts`、`mowan_skills`、`mowan_workspace_uploads`），不修改网关核心 `users` 表；
- 官方提示词专家封面/头像（65 套）与官方技能图标（51 套）全部本地化存储于 `web/public/images/mowan/workspace/` 静态目录，零第三方外链依赖；
- 所有 AI 辅助文本生成能力（专家帮写、专家系统提示词 AI 优化、技能 AI 润色）统一复用工作台网关真实计费链路，遵循 `.agents/rules/billing.md`。

---

## 2. 提示词专家模型扩充、官方视觉本地化与三栏工作台升级

### Requirement: 提示词专家元数据扩充、65 套官方封面/头像本地化与非破坏性幂等迁移

`internal/mowan/studios` 中的 `PromptExpert`（`mowan_prompt_experts`）必须支持并持久化以下扩展属性：
- `cover_url`（封面背景图 URL，上限 `512` 字符）
- `avatar_url`（圆形头像 URL 或 Emoji，上限 `512` 字符）
- `tags`（`tags_json`，`JSONStringSlice`，最多 `8` 个标签，单标签不超过 `20` 字符）
- `ref_note`（面向终端用户的通俗中文/多语言素材准备说明，上限 `300` 字符）
- `max_ref_images`（参考素材上限张数，`0–16`，`0` 表示沿用默认上限 `16`；当 `max_ref_images > 0` 且 `< min_ref_images` 时拒绝并返回 `400`）

官方种子与存量升级规则：
- 65 个官方提示词专家（34 生图 + 31 生视频，分属 `通用 / 行业 / 任务型`）全部配齐本地静态 `cover_url`、`avatar_url`（位于 `/images/mowan/workspace/experts/`）、精准 `tags`、`ref_note` 及合理的 `max_ref_images`；
- 启动迁移对已存在的 `scope = 'official'` 官方记录执行非破坏性回填：仅当存量行的 `cover_url`、`avatar_url`、`tags`、`ref_note` 或 `max_ref_images` 为空/零值时补齐官方默认元数据，绝不覆盖管理员已手工修改过的 `name`、`description` 或 `system_prompt`，且重复启动完全幂等。

#### Scenario: 65 个官方提示词专家新库创建与存量库非破坏性元数据回填
验收：A1
WHEN 在新库或已含 65 条旧版官方提示词专家记录的存量数据库上执行 `studios.Migrate`（并重复执行二次迁移），THEN 全部 65 个官方专家均具备非空本地 `/images/mowan/workspace/experts/*` 封面图与头像、标签及通俗素材说明，管理员此前自定义修改过的官方专家 `system_prompt` 原样保留，且所有本地静态图片文件真实存在可加载。

---

### Requirement: 工作台提示词专家弹窗图文卡片网格、搜索分类筛选、本地化槽位提示与纯参考图帮写

工作台 `PromptExpertStudioDialog` 与后端 `HandleGenerateExpertPrompt` 必须满足：
- **中栏检索与分组展示**：提供关键词搜索框（匹配名称、简介、标签）、`全部 / 通用 / 行业 / 任务型` 分组筛选及各组数量角标；专家列表采用 **2 列图文卡片网格**，每张卡片渲染 `16:9` 封面背景图、底部深色渐变遮罩、悬浮圆形头像、专家名称、简介、擅长标签、通俗素材说明（`ref_note`）及选中态高亮角标（无封面图时平滑降级为主题渐变背景）。
- **缺失槽位本地化提示**：前端 `evaluateExpertRefReadiness` 与卡片标签展示将 `firstFrame`、`lastFrame`、`referenceImage`、`referenceVideo`、`referenceAudio`、`personImage`、`lipReference`、`referenceDoc` 等全部命名槽位映射为当前界面语言的本地化名称，不再直接拼接暴露英文槽位 key。
- **支持纯参考图触发帮写**：当用户未输入文字 `idea`（空白），但已上传至少 1 份满足专家素材要求的参考图/视频时，前后端均允许直接触发「AI 帮写提示词」（后端自动构造基于参考素材推导提示词的用户指令，同时强校验 `len(reference_assets) <= effectiveMaxRefImages`）；当生成按钮处于禁用态时，界面清晰展示具体禁用原因（如尚未填写想法或上传参考图、缺少指定槽位素材、超出参考图上限）。

#### Scenario: 专家中栏搜索分组、16:9 封面头像卡片、本地化槽位校验与仅凭参考图生成提示词
验收：A2
WHEN 用户打开生图或生视频提示词专家台，使用关键词与 `通用 / 行业 / 任务型` 筛选 2 列封面卡片，选择要求 `firstFrame + lastFrame` 的专家查看缺素材提示，随后选择任一专家仅上传参考图（不填文字想法）触发生成，THEN 卡片正确展示 16:9 封面、头像、标签与 `ref_note`，缺失槽位提示显示本地化中文名称而非原始英文 key，纯参考图请求成功返回生成提示词，且不满足条件时明确显示禁用原因。

---

### Requirement: 自建提示词专家二级弹窗、`20,000` 字上限、自选模型 AI 优化与专家台效率流打磨

用户自建/编辑提示词专家与三栏工作台控件必须支持：
- **独立二级弹窗 `PromptExpertFormDialog`**：替代原内嵌窄表单，提供头像本地上传/预设选择、16:9 封面本地上传、专家名称、分类（`通用 / 行业 / 任务型` 或自定义）、最多 8 个擅长标签、折叠式「素材要求设置」（是否必传参考图、最少/最多参考图数量、首尾帧/参考视频等命名槽位开关、通俗素材说明 `ref_note`）、视频推荐运镜开关、系统提示词实时字符计数与 **`20,000` 字上限**（后端 `MaxExpertPromptRunes = 20000` 同步校验）。
- **AI 帮我优化系统提示词**：在二级弹窗内提供对话模型选择器与「AI 帮我优化」按钮，调用 `POST /api/mowan/workspace/studios/prompt-experts/optimize`（输入上限校验 `<= 20,000` 字，复用工作台网关对话执行器按真实用量计费并返回 `quota_cost`），优化替换后支持 **「一键撤销」** 恢复优化前原稿。
- **专家台控件与操作流打磨**：
  1. 视频专家台目标时长由原生下拉改为直观 pill 单选组（含不限与常用秒数档位）；
  2. 写作模型选择器展示模型厂商图标与多模态参考图支持徽标；
  3. 顶部工具栏提供独立「历史生成记录」按钮与抽屉（`PromptExpertHistorySheet`），支持查看历史版本、一键回填提示词与推荐运镜；
  4. 想法输入框支持 `Ctrl+Enter` / `Cmd+Enter` 快捷键直接触发帮写；
  5. 已上传的参考素材缩略图支持直接点击切换命名槽位标记（如设为首帧、尾帧、人物图、参考图）。

#### Scenario: 二级弹窗创建带封面标签的自建专家、切换模型执行 AI 优化与撤销、使用快捷键和槽位标记
验收：A3
WHEN 用户打开二级弹窗上传头像与封面、录入超 `6,000` 字（`<= 20,000` 字）系统提示词、切换对话模型执行「AI 帮我优化」再测试「撤销」，并在专家台切换参考图槽位、点选视频时长 pill、按 `Ctrl+Enter` 生成及从顶部历史抽屉回填，THEN 各项校验、网关真实扣费、一键撤销、快捷键生成与历史抽屉回填均准确生效。

---

## 3. 技能广场高清图标、推荐常驻、源码保护与交互升级

### Requirement: 51 个官方技能高清图标本地化、`recommend_resident` 徽标、`check_only` 默认保护与官方/社区卡片分层

`internal/mowan/agentkit`（`mowan_skills`）与前端 `SkillsDialog` 必须实现：
- **官方高清图标本地化**：51 个官方技能图标全部采用位于 `/images/mowan/workspace/skills/` 的本地高清静态图标资源；启动迁移将存量 `source = 'official'` 且 `avatar` 仍为旧版非路径字符（Emoji）的官方技能自动平滑升级为对应本地图标路径。
- **推荐常驻（`recommend_resident`）与默认源码保护（`check_only`）**：
  - `mowan_skills` 新增 `recommend_resident`（`bool`，默认 `false`）与 `author_avatar`（`varchar(512)`，默认 `''`）；
  - 对高频陪伴与通用助手类官方技能预标 `recommend_resident = true`，并在技能卡片标签行渲染醒目的「推荐常驻」徽标；
  - 51 个官方技能默认 `check_only = true`（迁移同步对尚未配置保护策略的默认官方种子生效，同时保留后台后续开关能力）：非作者访问 `check_only = true` 的技能时，列表与详情接口不返回原始 `content`，前端允许勾选按需加载或设为常驻，但隐藏正文源码与克隆/安装入口，`InstallUserSkill` 拒绝克隆。
- **官方精选卡与社区分享卡视觉分层**：精简单卡冗余元素，官方卡突出高清圆角方形图标、技能名、推荐常驻/分类标签、精炼两行简介与工具依赖角标；社区公开卡展示作者圆形头像（`author_avatar`，未上传时优雅回退为作者首字徽标）、作者昵称与安装次数。

#### Scenario: 51 个官方技能高清图标渲染、推荐常驻徽标展示、默认仅可勾选源码保护与社区作者头像展示
验收：A4
WHEN 普通用户打开技能广场浏览官方与社区标签页，检视官方技能图标、「推荐常驻」徽标与社区卡作者头像，并尝试查看或克隆默认 `check_only = true` 的官方技能，THEN 51 个官方技能均渲染本地高清图标，预标技能展示「推荐常驻」徽标，普通用户可正常勾选/设常驻该官方技能但无法读取其原始 Markdown 源码或克隆副本。

---

### Requirement: 技能 AI 润色模型切换与技能详情一键复制/导出 `.md`

`SkillsDialog` 必须支持：
- **AI 润色自由切换模型**：在新建/编辑技能弹窗的「AI 润色」工具栏提供可用对话模型选择器（默认选中当前会话模型，支持切换任意已启用工作台对话模型传入 `POST /api/mowan/workspace/agent/skills/polish` 的 `model_name`），保持真实计费与「撤销润色」能力。
- **详情弹窗复制与导出**：在技能详情查看弹窗中，当当前用户有权读取技能正文（本人创建的技能，或 `check_only == false` 的公开/官方技能）时，提供 **「一键复制正文」** 与 **「导出 `.md` 文件」**（下载带标题/元信息或标准 Markdown 正文的 `<skill-name>.md` 文件）；当 `check_only == true` 且非作者时严格不展示复制与导出按钮。

#### Scenario: 切换润色模型执行技能 AI 润色，并在技能详情弹窗执行一键复制与导出 `.md`
验收：A5
WHEN 用户在技能编辑弹窗切换对话模型执行 AI 润色并测试撤销，随后分别打开自己的技能（或 `check_only = false` 技能）与 `check_only = true` 的他人/官方技能详情弹窗，THEN AI 润色按所选模型发起请求并支持撤销，可读正文技能支持一键复制与下载 `.md` 文件，而 `check_only` 技能不暴露源码及复制/导出入口。

---

## 4. 工作台公开目录资源直传与运营后台提效升级

### Requirement: 安全受控的工作台图片直传与运营后台所见即所得（WYSIWYG）卡片预览

`internal/mowan/workspace` 与 `web/src/features/mowan/workspace-admin` 必须提供：
- **受控目录图片上传与访问**：
  - 支持 `purpose = "catalog_asset"` 的图片上传（`POST /api/mowan/workspace/uploads/catalog-asset` 供登录用户上传自定义专家封面/头像或技能/作者图标，`POST /api/mowan/admin/workspace/uploads/asset` 或复用鉴权端点供管理员上传后台资源）；
  - 统一复用 `ValidateImagePayload` 强制校验文件 `<= 10MB`、魔数为真实 `PNG / JPG / WebP / GIF`（严禁 SVG、HTML、XML 或脚本伪装），响应头固定携带 `X-Content-Type-Options: nosniff`；
  - `GET /api/mowan/workspace/uploads/:id` 对 `purpose == "catalog_asset"` 的记录允许通过 `WorkspaceMediaAuth` 的任意工作台登录用户读取（使官方及公开社区封面/头像/图标跨账号正常显示），而对 `purpose == "evidence"` 与 `"background"` 严格保持原有仅本人或管理员可读的隔离策略。
- **后台直传与 WYSIWYG 预览**：
  - 运营后台编辑提示词专家（封面图、头像）、官方技能（图标）、模型目录（图标）均内置本地图片直传按钮（保留原有 URL 输入框与测试选择器兼容）；
  - 后台提示词专家列表卡片实时渲染 16:9 封面缩略预览、圆形头像、分类、擅长标签与 `ref_note`；后台官方技能卡片实时渲染高清图片图标（兼容旧 Emoji）、推荐常驻徽标与 `仅可勾选` 徽标，并在编辑弹窗提供实时预览卡。

#### Scenario: 运营后台本地上传封面/头像/图标、跨账号安全读取校验与后台 WYSIWYG 卡片渲染
验收：A6
WHEN 管理员在运营后台上传 PNG/WebP 图片配置专家封面/头像、技能图标与模型图标（同时测试上传伪装 SVG 被 400 拦截，且另一普通用户无法读取他人 `evidence` 私有附件但能正常加载 `catalog_asset` 图片），并查看后台专家与技能列表，THEN 合法图片上传回填 URL 且跨用户工作台正常渲染，SVG 与私有附件越权访问均被拦截，后台列表与编辑弹窗准确呈现所见即所得预览。

---

### Requirement: 运营后台分类筛选胶囊、复制新建与多选批量管理

`AdminPromptExpertsSection`、`AdminSkillsSection` 及对应管理端 API 必须支持：
- **分类筛选胶囊**：
  - 提示词专家管理页在 `生图 / 生视频` 切换旁提供 `全部 / 通用 / 行业 / 任务型` 分类筛选胶囊及各分类计数；
  - 官方技能管理页提供 `全部` + 9 大标准技能分类（`writing`、`marketing`、`office`、`coding`、`analysis`、`education`、`life`、`roleplay`、`art_video`）筛选胶囊及计数。
- **复制新建**：提示词专家行与官方技能行均提供「复制新建」操作，点击后预填原条目的全部配置（名称附带副本标识）打开新建弹窗，保存后生成全新记录而不覆盖原条目。
- **多选批量操作**：
  - 提示词专家列表支持多选勾选、全选当前筛选结果，以及**批量启用 / 批量停用**（`POST /api/mowan/admin/workspace/prompt-experts/batch`，权限 `authz.WorkspaceAdminWrite`）；
  - 官方技能列表支持多选勾选、全选当前筛选结果，以及**批量启用 / 批量停用**与**批量开启 / 批量关闭 `仅可勾选（check_only）`**（`POST /api/mowan/admin/workspace/skills/batch`，权限 `authz.WorkspaceAdminWrite`）。

#### Scenario: 运营后台分类筛选、复制新建专家/技能及多选批量启停与批量切换仅可勾选
验收：A7
WHEN 管理员在运营后台按 `任务型` 筛选提示词专家、按分类筛选官方技能，对某专家和某技能执行「复制新建」，并勾选多条专家与多条官方技能执行批量停用/启用及批量切换 `仅可勾选`，THEN 筛选结果与计数准确，复制新建生成独立新记录，批量接口一次性更新目标记录状态并实时刷新列表。

---

## 5. 计费合规、多语言与工程质量门禁

### Requirement: 计费门禁、7 语种完整同步与前后端构建测试全绿

- 提示词专家系统提示词「AI 优化」与技能「AI 润色」均对输入文本执行硬上限校验，通过网关内部执行器完成真实模型额度扣费，无免费绕过路径。
- 所有新增前端文案均通过脚本写入并通过 `bun run i18n:sync` 同步至全部 7 个语种（`en`、`zh`、`zh-TW`、`fr`、`ja`、`ru`、`vi`），同步报告 `missingCount: 0`、`extrasCount: 0`，动态 key 完整登记于 `web/src/i18n/static-keys.ts`。
- 在 `GOWORK=off` 下后端相关模块 `go vet`、`go build`、`go test` 全部通过；前端 `tsgo` 类型检查、`oxlint`、`oxfmt --check`、Vitest 单元/回归测试（含既有 `verifier-regressions.test.tsx` 与扩展后的 `workspace-admin.test.tsx`）以及 `rsbuild build` 生产构建全部零错误通过。

#### Scenario: 7 语种国际化零缺失与前后端静态检查、单测、生产构建验证
验收：A8
WHEN 运行 `bun run i18n:sync`、前端 `tsgo / oxlint / oxfmt / vitest / rsbuild build` 以及 `GOWORK=off` 下后端 `go vet / go build / go test`，THEN 7 语种无缺失或多余 key，所有测试与生产构建全部零报错通过。
