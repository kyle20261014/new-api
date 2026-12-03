# 目标

围绕魔丸 AI 大模型工作台（`/workspace`）与工作台运营后台（`/console/mowan/workspace/admin`），完整落地「提示词专家 + 技能广场 + 运营后台」16 项体验与能力升级：

1. **提示词专家（Prompt Experts，第 1–6 项）**：
   - 扩充 `mowan_prompt_experts` 的 `cover_url`、`avatar_url`、`tags_json`、`ref_note`、`max_ref_images` 字段；抓取并本地化参考站（`ai.lk888.ai`）全部 **65 个官方提示词专家**（34 生图 + 31 生视频）的封面图与头像至 `web/public/images/mowan/workspace/experts/`，配齐擅长标签与通俗中文素材说明，并对存量官方记录执行非破坏性回填。
   - 重构工作台 `PromptExpertStudioDialog` 中栏选择区：补齐关键词搜索框、`通用 / 行业 / 任务型` 分组筛选与数量统计、2 列 `16:9` 封面图 + 渐变遮罩 + 悬浮圆形头像 + 标签 + 选中角标卡片网格；将缺失命名槽位提示全部映射为本地化文案（不再暴露 `firstFrame` 等原始英文 key）。
   - 支持「仅上传参考素材、不填文字想法」直接触发 AI 帮写，禁用态清晰展示禁用原因提示。
   - 将用户自建/编辑提示词专家升级为独立二级弹窗 `PromptExpertFormDialog`：支持本地直传头像与封面、标签编辑、折叠式素材要求（最少/最多参考图、命名槽位/首尾帧/参考视频开关、通俗素材说明）、实时字数统计、系统提示词上限放宽至 `20,000` 字，以及新增「AI 帮我优化系统提示词」（支持切换对话模型、走网关真实 Token 结算、支持一键撤销恢复原稿）。
   - 打磨专家台控件与操作流：视频目标时长改为 pill 单选组、写作模型选择器展示厂商图标与多模态能力徽标、顶部独立「历史生成记录」抽屉、`Ctrl+Enter` / `Cmd+Enter` 快捷键触发生成，以及参考图卡片槽位标记切换。
2. **技能广场（Skills Plaza，第 7–12 项）**：
   - 抓取并本地化参考站全部 **51 个官方技能**的高清图标资源至 `web/public/images/mowan/workspace/skills/`，并对存量仍为默认 Emoji 的官方技能平滑回填新图标路径。
   - 为 `mowan_skills` 新增「推荐常驻」（`recommend_resident`）与社区作者头像（`author_avatar`）字段，对高频陪伴/通用官方技能预标 `recommend_resident = true` 并在卡片标签行展示「推荐常驻」徽标。
   - 51 个官方技能默认开启 `check_only = true` 源码保护（普通用户仅可勾选/常驻使用，不暴露原始提示词正文且禁止克隆安装，管理员可在后台单条或批量调整）；精简技能卡片信息密度并区分官方精选卡与带 `author_avatar` 的社区分享卡。
   - 技能创建/编辑弹窗「AI 润色」新增对话模型选择器（支持自由切换润色模型、真实结算与一键撤销）；技能详情弹窗新增「一键复制」与「导出 `.md` 文件」（遵循 `check_only` 保护规则）。
3. **运营后台（Workspace Admin，第 13–16 项）**：
   - 新增安全受控的工作台公开资源图片上传与读取能力（校验 PNG/JPG/WebP/GIF 魔数、`<= 10MB`、`nosniff`、拒绝 SVG/HTML/脚本），使后台编辑提示词专家（封面/头像）、官方技能（图标）、模型目录（图标）以及用户自定义专家/技能均支持本地图片直传且跨用户正常渲染。
   - 后台提示词专家与官方技能卡片升级为所见即所得（WYSIWYG）视觉预览（专家 16:9 封面/头像/标签/素材说明，技能高清图标/推荐常驻徽标/仅可勾选状态）。
   - 后台补齐提示词专家分类筛选胶囊（`全部 / 通用 / 行业 / 任务型`）与官方技能 9 大分类筛选胶囊。
   - 后台新增运营提效能力：支持「复制新建」专家与技能、多选批量启用/停用专家与官方技能、多选批量切换官方技能 `仅可勾选（check_only）` 状态。

# 已确认决策

- **D1（官方视觉资源来源）**：采用**抓取并本地化参考站对应资源**方案，统一转存压缩至 `web/public/images/mowan/workspace/experts/` 与 `web/public/images/mowan/workspace/skills/` 静态目录，保证零外链依赖与实拍/精绘视觉质感一致。
- **D2（官方技能源码保护与推荐常驻默认策略）**：51 个官方技能默认开启 **`check_only = true`**（仅可勾选/常驻使用，非作者不可查看提示词源码与克隆安装），后台支持单条或批量放开/收紧；对高频陪伴与通用效率类官方技能预标 `recommend_resident = true`。
- **D3（提示词专家字数上限与 AI 优化策略）**：`MaxExpertPromptRunes` 从 `6,000` 放宽至 **`20,000` 字**；新增「AI 帮我优化系统提示词」支持用户自由切换可用对话模型，复用网关内部真实 Token 结算链路，并支持一键撤销恢复优化前原稿。
- **D4（Comet 推进组织方式）**：采用**单一 Native Change 内聚推进**，在当前独立 worktree（`.worktrees/workspace-experts-skills-upgrade`）内统一完成后端数据契约、静态资源、工作台双弹窗、运营后台与 7 语种国际化同步，避免多子分支并发修改共享语言包 JSON 与 `api.ts` 产生合并冲突。

# 范围

## 目录结构

### 新建
- `web/public/images/mowan/workspace/experts/`：65 个官方提示词专家本地化封面图与头像静态资源。
- `web/public/images/mowan/workspace/skills/`：51 个官方技能本地化高清图标静态资源。
- `web/src/features/mowan/workspace/studios/PromptExpertFormDialog.tsx`：工作台用户新建/编辑自定义提示词专家二级弹窗（含头像/封面直传、标签、折叠式素材要求、字数计数、AI 优化系统提示词与撤销）。
- `web/src/features/mowan/workspace/studios/PromptExpertHistorySheet.tsx`：提示词专家台顶部独立「历史生成记录」抽屉组件。
- `web/src/features/mowan/workspace-admin/components/AdminImageUploadField.tsx`：运营后台通用本地图片直传 + URL 输入 + 实时预览组件。

### 修改
- `internal/mowan/workspace/uploads.go`、`internal/mowan/workspace/handlers_user.go`、`router/mowan-router.go`、`internal/mowan/workspace/workspace_test.go`：
  - 扩充 `StoreValidatedUpload` 支持公开目录图片用途（`catalog_asset`），校验 PNG/JPG/WebP/GIF 魔数（`<= 10MB`，严禁 SVG/HTML/脚本），在 `ServeUpload` 中允许已登录工作台媒体鉴权安全读取 `catalog_asset` 图片（保持 `evidence` 与 `background` 原有私有归属隔离不变），并提供用户态/管理态上传入口。
- `internal/mowan/studios/schema.go`、`internal/mowan/studios/seed_experts.go`、`internal/mowan/studios/experts.go`、`internal/mowan/studios/routes.go`、`router/mowan-router.go`、`internal/mowan/studios/studios_test.go`：
  - `PromptExpert` 新增 `cover_url`、`avatar_url`、`tags_json`、`ref_note`、`max_ref_images` 字段与三库幂等迁移；
  - 补齐 65 个官方专家的封面、头像、标签、素材说明与参考图上限种子，并对存量官方记录执行非破坏性回填；
  - `MaxExpertPromptRunes` 提升至 `20000`；`HandleGenerateExpertPrompt` 支持 `idea == ""` 且 `len(reference_assets) > 0` 直接生成，同时校验 `max_ref_images`；
  - 新增 `POST /api/mowan/workspace/studios/prompt-experts/optimize`（自选模型真实计费优化系统提示词）与 `POST /api/mowan/admin/workspace/prompt-experts/batch`（批量启用/停用）。
- `internal/mowan/agentkit/schema.go`、`internal/mowan/agentkit/seed_skills.go`、`internal/mowan/agentkit/skills.go`、`internal/mowan/agentkit/routes.go`、`internal/mowan/agentkit/agentkit_test.go`：
  - `WorkspaceSkill` 新增 `recommend_resident`、`author_avatar` 字段与三库幂等迁移；
  - 更新 51 个官方技能本地高清图标路径、预标 `recommend_resident`、默认 `check_only = true`，并在迁移中对存量默认 Emoji 官方技能平滑升级元数据；
  - 社区公开技能自动携带或保存 `author_avatar`；后台官方技能新增 `recommend_resident` 编辑及 `POST /api/mowan/admin/workspace/skills/batch`（批量启用/停用、批量切换 `check_only`）。
- `web/src/features/mowan/workspace/api.ts`、`web/src/features/mowan/workspace/studios/PromptExpertStudioDialog.tsx`、`web/src/features/mowan/workspace/agent/SkillsDialog.tsx`、`web/src/features/mowan/workspace/agent/types.ts`：
  - 落地工作台提示词专家弹窗（第 1–6 项）与技能广场弹窗（第 7–12 项）全部界面、交互与快捷键升级。
- `web/src/features/mowan/workspace-admin/components/AdminPromptExpertsSection.tsx`、`AdminSkillsSection.tsx`、`AdminModelsSection.tsx`、`constants.ts` 及 `web/src/features/mowan/workspace-admin/__tests__/workspace-admin.test.tsx`：
  - 落地运营后台本地图片直传、所见即所得预览卡片、分类筛选胶囊、复制新建与批量操作（第 13–16 项）并补充单测。
- `web/src/i18n/static-keys.ts`、`web/src/i18n/locales/*.json`：
  - 通过脚本与 `bun run i18n:sync` 完整同步 7 语种文案。

# 非目标

- 不改动生图、生视频、音频生成任务本身的计费单价公式与上游渠道调度策略。
- 不修改网关上游核心 `users` 表结构（作者头像与资源记录全部位于 `mowan_` 扩展表）。
- 不放开 SVG、HTML 或内联脚本上传。

# 约束

- 严格遵守 `.agents/rules/billing.md`：专家系统提示词「AI 优化」与技能「AI 润色」均走工作台网关真实模型计费链路，并对输入字符数执行硬上界校验。
- 数据库迁移兼容 SQLite、MySQL `>=5.7.8`、PostgreSQL `>=9.6`，遵循 `common.IsMasterNode` 与重复启动幂等；GORM JSON 列 `Value()` 统一返回 `string`。
- 禁止手改 `web/src/i18n/locales/*.json`，必须通过脚本写入并执行 `bun run i18n:sync` 验证 7 语种 `missingCount: 0, extrasCount: 0`。
- 保持既有回归测试（`verifier-regressions.test.tsx`、`workspace-admin.test.tsx`）选择器兼容。

# Open questions

无（全部澄清项已确认并归入「已确认决策」）。
