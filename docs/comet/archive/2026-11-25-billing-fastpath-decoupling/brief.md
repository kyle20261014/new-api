# 目标

在严格保留「主数据库作为单一可信资金账本（禁止余额内存异步攒批丢账、防止双账本并发透支）」核心账务原则的前提下，执行余额计费同步直写主库的「阶段 1 + 阶段 2.1」架构优化：

1. **阶段 1.1（剥离启动期文书式运维门禁）**：移除 `MOWAN_FUNDING_*` 系列环境变量、压测与对账回执 JSON 文件强校验、`SELECT version()` 数据库版本字符串逐字匹配、`MaxOpenConnections` 精确匹配、Git Commit 精确匹配，以及 `/run/mowan-pilot/writer.lock`（Linux root `0444` inode `flock`）与单机 PG advisory lock 启动阻塞逻辑；启动仅保留真正的技术不变量（强制禁止余额内存攒批 + 主节点自动幂等初始化资金模式元数据 `sync_db_v1`），实现 Windows / VS Code / SQLite 本地开发、CI、容器扩缩容及数据库小版本升级开箱直启。
2. **阶段 1.2（消除三处热点无谓锁与空事务）**：
   - `MarkRoutingSubmissionSending` 去重锁：仅基于 `submission_id + version`（及 `state` / `send_owner_id` / `send_lease_until`）对 `mowan_routing_submissions` 做乐观 CAS 更新，移除对 `users` 和 `tokens` 表的无谓 `SELECT ... FOR UPDATE`；
   - `UnlimitedQuota = true` 无限额度令牌去热点锁：将无限额度 Key 的纯统计字段（`used_quota` / `accessed_time`）移出扣费主事务强一致排他锁关键路径，采用内存聚合定时批量落库 + 优雅停机刷盘；
   - `TrustQuotaUSD` 免预扣跳过空事务：普通请求命中 `TrustQuotaUSD`（`quota = 0, trusted = true` 且无异步 `RoutingSubmission` 凭据）时跳过 `reserve(0)` 空写库事务，仅在最终 `Settle`（或中途 `ReserveBeforeSubmit` 提价补扣）时落库。
3. **阶段 2.1（快慢路径解耦——普通同步请求轻量化）**：
   - **普通同步请求（快路径）**：涵盖普通 HTTP/SSE、Responses WebSocket 与 Realtime WebSocket 请求；不再每笔请求写入 `mowan_routing_funding_sessions` 与 `mowan_routing_funding_operations` 两张流水表，由进程内存 `BillingSession` 维护当次连接生命周期内的预扣额度状态，底层通过主库条件原子 SQL（钱包 `UPDATE users SET quota = quota - ? WHERE id = ? AND status = ? AND quota >= ?`、有上限 Token 条件原子预扣、订阅 `UserSubscription` / `SubscriptionPreConsumeRecord` 原子预扣、中途跨分组提价 `ReserveBeforeSubmit` 差额补扣、结算退补与失败幂等 `Refund`）保障资金不超扣、不丢账、不重扣。
   - **异步长任务及耐久凭据链路（慢路径）**：异步长任务（Task / Midjourney）保留 `mowan_routing_submissions`（智能异步任务与 Midjourney）与持久化资金会话/幂等操作凭据（`mowan_routing_funding_sessions` / `mowan_routing_funding_operations`），继续保护异步提交未知态（`unknown`）、任务恢复与终态唯一次结算/退款；模型诊断（`IsDiagnosticRelay`）与显式携带幂等 `OperationID` 的增量扣费（`ViolationFee`、带 `eventID` 的 `PreWssConsumeQuotaEvent`）继续保留耐久记录与操作幂等。

# 已确认关键决定

- **D1（`BATCH_UPDATE_ENABLED=true` 启动策略，用户已确认）**：强制关闭余额攒批并打印启动告警后继续启动。彻底移除/禁用 `UserQuota` 与 `TokenQuota` 内存攒批，仅保留 `used_quota`、`request_count`、`channel.used_quota` 等非余额统计攒批，确保默认 `docker-compose.yml`（含 `BATCH_UPDATE_ENABLED=true`）等环境开箱直启且余额零丢失。
- **D2（`UnlimitedQuota = true` 无限额度令牌统计更新策略，用户已确认）**：采用进程内存聚合定时批量落库（按周期如 `BatchUpdateInterval` / 默认 5s 独立刷盘，即使 `BATCH_UPDATE_ENABLED=false` 也正常运行定时刷盘）+ 进程优雅退出 `FlushUnlimitedTokenStats()` 刷盘。预扣与退款完全跳过 `tokens` 表排他锁与写操作，仅在结算后累加内存统计，彻底消除共享无限 Key 单行锁瓶颈（接受控制台统计最多延迟数秒及 `SIGKILL` 极端强杀丢失最近数秒纯统计，不影响账户真实资金余额）。
- **D3（任务拆分评估）**：阶段 1.1、1.2 与 2.1 高度共享 `model/mowan_routing_funding.go`、`model/quota_reserve.go`、`service/billing_session.go` 及同一组资金测试文件，采用单一 Native Change 串行落地，不拆分为并行 Supervisor 子任务，避免跨 worktree 合并冲突。

# 范围

## 已查明事实与隔离基线

- **Worktree 与基线**：独立 worktree 位于 `.worktrees/billing-fastpath-decoupling`，分支 `feat/billing-fastpath-decoupling`，基于最新 `origin/dev`（`108fc274d4a821cd6f54be5ff900040c79e08072`，通过本地基准分支 `dev-origin` 关联），不触碰主工作区未提交文件。
- **启动门禁现状**：
  - `main.go` 的 `InitResources` 强制要求 `MOWAN_FUNDING_NODE_COUNT`、`MOWAN_FUNDING_DEPLOYMENT_ID`、`MOWAN_FUNDING_CANDIDATE_COMMIT`、`MOWAN_FUNDING_RECONCILIATION_RECEIPT`，并在 `MOWAN_FUNDING_MODE=sync_db_pilot_v1` 时调用 `mowan_pilot_startup.go`、`mowan_pilot_host_linux.go`（`/run/mowan-pilot/writer.lock` 只读 0444 宿主机 bind mount + `flock`）、`model/mowan_routing_pilot.go`（PG 单机 advisory lock、`SELECT version()`、`MaxOpenConns`、writer/retired role、Git commit 校验）。
  - `Dockerfile` 携带 `ARG MOWAN_FUNDING_BUILD_COMMIT` 并通过 `-ldflags -X main.fundingPilotBuildCommit=...` 注入。
  - `docker-compose.yml` 默认包含 `BATCH_UPDATE_ENABLED=true`。
- **三处热点与空事务现状**：
  - `model/mowan_routing_funding.go` 的 `MarkRoutingSubmissionSending` 在事务内对 `users` 与 `tokens` 执行 `lockForUpdate`（`SELECT ... FOR UPDATE`），随后才对 `mowan_routing_submissions` 做 CAS 更新。
  - `model/mowan_routing_funding.go`（`prepareRoutingFundingTx`、`ApplyRoutingFundingDeltaContext`）与 `model/quota_reserve.go`（`TryReserveTokenQuota`）在 `UnlimitedQuota = true` 时仍锁行或同步更新 `tokens.used_quota` / `accessed_time`。
  - `service/billing_session.go` 的 `preConsume` 在命中 `TrustQuotaUSD`（`quota = 0, trusted = true` 且无 `submission`）时仍调用 `applyFunding("reserve", 0, ...)` 写入 `mowan_routing_funding_sessions` 与 `mowan_routing_funding_operations` 并锁定 `users`/`tokens`。
- **快慢路径边界核实**：
  - `relayInfo.ForcePreConsume` 仅表示禁用 `TrustQuotaUSD` 免预扣旁路（同步图片与阶梯计费也会设置），不能单独作为异步慢路径判定依据。
  - 慢路径（耐久 `mowan_routing_funding_sessions` + `mowan_routing_funding_operations`）精确覆盖：携带 `*model.RoutingSubmission` 的请求（智能 `RelayTask` 与全部 `Midjourney` 提交）、旧模式异步 `RelayTask` 提交（在 `relay/relay_task.go` 显式标记耐久资金会话供后台 `FinalizeTaskFunding` 终态结算/退款），以及低频模型诊断请求（`service.IsDiagnosticRelay(c)`，供 `controller/mowan_model_diagnostics.go` 按 `FundingID` 展示诊断步骤费用）。显式携带非空 `OperationID` 的 `ApplyRoutingFundingDeltaContext`（`ViolationFee` 与带 `eventID` 的 `PreWssConsumeQuotaEvent`）继续保留 `RoutingFundingOperation` 幂等去重。
  - 其余普通同步 HTTP/SSE、Responses WebSocket、Realtime WebSocket 请求全部走内存 `BillingSession` + 主库条件原子 SQL 快路径。

## 受影响的 Spec 条款（`specs/smart-routing/spec.md`）

- **§7 发送前资金协议**：明确快慢路径解耦（普通同步请求采用内存 `BillingSession` + 主库条件原子 SQL，不再写入两张资金流水表；异步任务及诊断/幂等事件保留耐久流水）、`MarkRoutingSubmissionSending` 仅做 `mowan_routing_submissions` 乐观 CAS（移除 `users`/`tokens` 行锁）、`UnlimitedQuota = true` 统计移出主事务采用内存定时批写+停机刷盘、`TrustQuotaUSD` 免预扣跳过空事务，以及 `BATCH_UPDATE_ENABLED=true` 告警并强制禁用余额攒批。
- **§7.1 启用迁移与启动期资金模式不变量 & §7.2 同步 DB 容量边界 & §10 实施依赖与验证**：退役 `MOWAN_FUNDING_*` 环境变量、回执 JSON、数据库版本/连接池/Commit 精确匹配、宿主机 `writer.lock` 与单实例 PG 锁门禁；主节点启动自动幂等初始化 `mowan_routing_funding_mode` 为 `sync_db_v1`（兼容升级历史 `sync_db_pilot_v1`，拒绝 `redis` 等不兼容模式或未决内存余额增量），并同步更新 `PILOT-RELEASE.md`。

## 受影响的现有测试与新增验证范围

- **删除废弃试点门禁测试**：`mowan_pilot_startup_test.go`、`mowan_pilot_host_linux_test.go`、`model/mowan_routing_pilot_test.go`。
- **更新迁移门禁测试**：`model/mowan_routing_funding_test.go`（`TestRoutingMigration*`）、`model/mowan_routing_integration_test.go`（`TestRoutingIntegrationDatabaseMatrix` 迁移与模式校验片段），验证无环境变量/回执下自动幂等初始化 `sync_db_v1`、兼容升级 `sync_db_pilot_v1`，且继续拦截不兼容模式与未决内存余额增量。
- **更新同步计费测试为快路径契约**：
  - `controller/billing_option_test.go`（`TrustQuotaUSD` 跳过 `reserve(0)` 与 `RoutingFundingSession`，仅在 `ReserveBeforeSubmit` / `Settle` 落库）；
  - `controller/mowan_routing_capacity_driver_test.go`（普通同步 HTTP/SSE 不再断言写入 `RoutingFundingSession` / `RoutingFundingOperation`，异步场景继续核验耐久会话）；
  - `controller/relay_smart_protocol_entries_test.go`（`TestWssHelperSmartActualRealtimeEntry` 与普通 `/v1/responses` 分支适配快路径，异步任务分支保留耐久流水核验）；
  - `service/tiered_settle_test.go`（同步 `BillingSession` 单元测试适配内存会话 + 条件原子 SQL）。
- **保留慢路径回归并补充新特性测试**：保留异步任务、恢复、对账及模型诊断测试；新增快路径并发防透支（钱包 / 有限 Key / 订阅）、跨分组免费→付费与低价→高价 `ReserveBeforeSubmit` 差额补扣、正负差额结算与重复 `Refund` 幂等、无限额度令牌无锁聚合刷盘、`MarkRoutingSubmissionSending` 乐观 CAS 不锁 `users`/`tokens`、`BATCH_UPDATE_ENABLED=true` 强制禁用余额攒批等定向测试。

## 目录结构

### 修改

- `main.go`、`Dockerfile`、`PILOT-RELEASE.md`：移除 `MOWAN_FUNDING_*` / `fundingPilotBuildCommit` / `writer.lock` 等启动运维门禁，保留禁止余额攒批（`BATCH_UPDATE_ENABLED=true` 告警并禁余额攒批）、主节点自动幂等初始化资金模式与停机无限 Key 统计刷盘。
- `model/main.go`、`model/utils.go`、`model/token.go`、`model/quota_reserve.go`、`model/mowan_routing_funding.go`、`model/subscription.go`：清理收据/试点校验，实现 `MarkRoutingSubmissionSending` 纯乐观 CAS、无限额度令牌内存聚合定时批写与停机刷盘、快路径钱包/有限 Token/订阅条件原子 SQL 预扣/补扣/结算/退款接点。
- `service/billing.go`、`service/billing_session.go`、`relay/relay_task.go`：实现快慢路径分流、快路径内存 `BillingSession` 状态机、`TrustQuotaUSD` 及零预扣免空事务跳过、`ReserveBeforeSubmit` 补扣、结算退补与幂等 `Refund`。
- 受影响测试文件与 `specs/smart-routing/spec.md`。

### 删除

- `mowan_pilot_startup.go`、`mowan_pilot_host_linux.go`、`mowan_pilot_host_other.go`、`mowan_pilot_startup_test.go`、`mowan_pilot_host_linux_test.go`、`model/mowan_routing_pilot.go`、`model/mowan_routing_pilot_test.go`。

### 明确不建

- 不新建通用账务框架、独立微服务或第二套资金账本；不删除 `mowan_routing_funding_sessions` / `mowan_routing_funding_operations` 表结构（继续服务慢路径、诊断及历史数据兼容）。

# 非目标

- 不引入 Redis 余额预扣或恢复 `BATCH_UPDATE_ENABLED` 余额内存攒批。
- 不修改计费表达式引擎（`pkg/billingexpr`）、模型定价策略、前端页面或执行生产压测/生产发布操作。
- 不在慢路径（Task / Midjourney）中弱化 `mowan_routing_submissions` 状态机或 `unknown` 资金保留约束。

# Open questions

无（`Q1`、`Q2` 均已由用户确认收敛）。

# 验收示例

- 阶段 1.1 启动开箱即用与技术不变量：移除 `MOWAN_FUNDING_*` 系列环境变量、压测/对账回执 JSON 校验、`SELECT version()` / `MaxOpenConnections` / Git Commit 精确匹配、Linux `/run/mowan-pilot/writer.lock` 及单机 PG 锁门禁（同步清理 `Dockerfile` 与 `PILOT-RELEASE.md`）；主节点启动自动幂等初始化 `mowan_routing_funding_mode` 为 `sync_db_v1`（兼容升级 `sync_db_pilot_v1`、拒绝 `redis` 等不兼容模式），且 `BATCH_UPDATE_ENABLED=true` 时打印告警并强制永久禁用 `UserQuota`/`TokenQuota` 内存攒批而不阻塞启动。
- 阶段 1.2 `MarkRoutingSubmissionSending` 乐观 CAS 去重锁：`MarkRoutingSubmissionSending` 仅基于 `submission_id + version` 及 `state='prepared'`、`send_owner_id`、`send_lease_until > now` 对 `mowan_routing_submissions` 执行乐观 CAS 更新并只读校验资金会话与兄弟未决记录，不再对 `users` 与 `tokens` 表执行 `SELECT ... FOR UPDATE`。
- 阶段 1.2 无限额度令牌（`UnlimitedQuota = true`）去热点锁：快慢路径预扣与退款均跳过 `tokens` 表行锁与写操作，结算后将 `used_quota` 与 `accessed_time` 累加至内存并按周期批量落库及优雅停机刷盘，共享同一无限额度 Key 并发扣费不因 `tokens` 单行锁串行阻塞。
- 阶段 1.2 `TrustQuotaUSD` 与零预扣免空事务：普通同步请求命中 `TrustQuotaUSD`（`quota = 0, trusted = true` 且无异步 `RoutingSubmission` 凭据）或初始零额度预扣时跳过 `reserve(0)` 数据库写事务，仅在中途 `ReserveBeforeSubmit` 提价补扣或最终 `Settle` 时落库。
- 阶段 2.1 普通同步请求快路径解耦与资金原子安全：普通同步 HTTP/SSE、Responses WebSocket 与 Realtime WebSocket 请求不再写入 `mowan_routing_funding_sessions` 与 `mowan_routing_funding_operations`；通过内存 `BillingSession` 与主库条件原子 SQL 保障钱包、有上限 Token、订阅并发预扣不超扣，支持免费→付费与低价→高价跨分组 `ReserveBeforeSubmit` 差额补扣、正负差额准确结算及失败 `Refund` 幂等单次退款（含已软删有限 Key 退款归账）。
- 阶段 2.1 异步长任务慢路径与特殊耐久链路保持：Task 与 Midjourney 异步请求继续通过 `mowan_routing_submissions`（智能异步任务与 Midjourney）及 `mowan_routing_funding_sessions` / `mowan_routing_funding_operations` 保护 `prepared`/`sending`/`accepted`/`unknown` 状态机、恢复对账与终态唯一次结算/退款；模型诊断（`IsDiagnosticRelay`）与带显式 `OperationID` 的扣费事件（`ViolationFee`、带 `eventID` 的 `PreWssConsumeQuotaEvent`）保持费用可查询性与操作幂等。
- 计费安全与仓库工程契约合规：严格遵守 `.agents/rules/billing.md` 与 `AGENTS.md`（使用 `common.Quota*Checked` 饱和算术、根模块 `common.*` JSON 封装、SQLite / MySQL / PostgreSQL 兼容语法，`relaykit` 与 `tokenkit` 独立模块零根模块依赖）。
- 编译静态检查与回归测试闭环：移除废弃试点门禁测试，更新迁移及同步计费测试并新增阶段 1.1 / 1.2 / 2.1 定向测试，`GOWORK=off` 下 `go vet ./...`、`go build ./...` 及 `model`、`service`、`controller`、`relay`、`relaykit`、`tokenkit` 相关测试全部通过，主工作区未提交文件零改动。
