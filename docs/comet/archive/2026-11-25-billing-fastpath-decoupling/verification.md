---
generated_from_state_version: 11
---

# 验证

## 当前结果

- 结果: **已归档**
- 验证情况: **已完成检查，验证结果已确认**
- 目标周期: 1
- 迭代: 2
- 验证器尝试次数: 1
- 完成时间: 2026-11-25T18:58:46.763Z
- 摘要: 候选 billing-fastpath-decoupling:5 独立只读验收全部通过（A1–A8 全部 passed）。上轮指出的两处边界问题（旧模式无 RoutingSubmission 异步任务及历史导入 MJ 任务在 UnlimitedQuota=true 下的终态统计双计/漏退、以及订阅零预扣直结时 relayInfo 订阅字段双算）均已精确修复并补齐定向回归测试；GOWORK=off 静态检查、编译与各模块测试全部通过，主工作区保持零改动。

## 验收

| 编号 | 结果 | 来源 | 验收项 | 原因 |
| --- | --- | --- | --- | --- |
| A1 | passed | brief.md | 阶段 1.1 启动开箱即用与技术不变量：移除 MOWAN_FUNDING_* 系列环境变量、压测/对账回执 JSON 校验、SELECT version() / MaxOpenConnections / Git Commit 精确匹配、Linux /run/mowan-pilot/writer.lock 及单机 PG 锁门禁（同步清理 Dockerfile 与 PILOT-RELEASE.md）；主节点启动自动幂等初始化 mowan_routing_funding_mode 为 sync_db_v1（兼容升级 sync_db_pilot_v1、拒绝 redis 等不兼容模式），且 BATCH_UPDATE_ENABLED=true 时打印告警并强制永久禁用 UserQuota/TokenQuota 内存攒批而不阻塞启动。 | 已删除 mowan_pilot_startup*.go、mowan_pilot_host_*.go、model/mowan_routing_pilot*.go，同步清理 Dockerfile（移除 ARG MOWAN_FUNDING_BUILD_COMMIT 与 -X main.fundingPilotBuildCommit）与 PILOT-RELEASE.md；main.go InitResources() 已完全剥离 MOWAN_FUNDING_*、回执 JSON、SELECT version()、MaxOpenConnections、Git Commit、writer.lock 及单机 PG advisory lock 门禁，主节点自动幂等初始化 mowan_routing_funding_mode 为 sync_db_v1（兼容升级 sync_db_pilot_v1，拒绝 redis 等不兼容模式及未决余额攒批），从节点自动核验 sync_db_v1；BATCH_UPDATE_ENABLED=true 时打印告警并永久禁用 UserQuota/TokenQuota 内存攒批而不阻塞启动。TestStartupOutOfTheBoxWithoutFundingEnvGates 与 TestRoutingFundingModeAutoInitializeAndGuard 实测通过。 |
| A2 | passed | brief.md | 阶段 1.2 MarkRoutingSubmissionSending 乐观 CAS 去重锁：MarkRoutingSubmissionSending 仅基于 submission_id + version 及 state='prepared'、send_owner_id、send_lease_until > now 对 mowan_routing_submissions 执行乐观 CAS 更新并只读校验资金会话与兄弟未决记录，不再对 users 与 tokens 表执行 SELECT ... FOR UPDATE。 | model/mowan_routing_funding.go:653-707 MarkRoutingSubmissionSending 仅只读查询 users/tokens 状态、mowan_routing_funding_sessions 与兄弟 mowan_routing_submissions 未决数，并基于 submission_id + version + state='prepared' + send_owner_id + send_lease_until > now 对 mowan_routing_submissions 执行乐观 CAS 更新，完全移除对 users 与 tokens 表的 SELECT ... FOR UPDATE。TestMarkRoutingSubmissionSendingSkipsUserAndTokenForUpdateLocks 实测通过。 |
| A3 | passed | brief.md | 阶段 1.2 无限额度令牌（UnlimitedQuota = true）去热点锁：快慢路径预扣与退款均跳过 tokens 表行锁与写操作，结算后将 used_quota 与 accessed_time 累加至内存并按周期批量落库及优雅停机刷盘，共享同一无限额度 Key 并发扣费不因 tokens 单行锁串行阻塞。 | 快慢路径预扣与退款均跳过 tokens 表行锁与同步写操作，结算后通过 RecordUnlimitedTokenUsage 内存聚合及 StartUnlimitedTokenStatsFlusher / StopUnlimitedTokenStatsFlusher 周期批量落库与优雅停机刷盘；本轮新增 recordTerminalUnlimitedTokenUsage（model/mowan_routing_funding.go:1132-1145）准确区分已导入提交结算额度的旧式异步/历史 MJ 任务（按 op.Delta 增减，失败退款精确回减）与智能提交凭据任务（终态 settle 按 op.Quota 单次记入、refund 为 0、Replay 幂等跳过）。TestUnlimitedTokenStatsBatchFlushAndNonBalanceBatchingOnly、TestUnlimitedTokenSkipsRowLocksOnSlowAndDeltaPaths 与 TestUnlimitedTokenLegacyAndSmartAsyncTaskTerminalAccounting 实测通过。 |
| A4 | passed | brief.md | 阶段 1.2 TrustQuotaUSD 与零预扣免空事务：普通同步请求命中 TrustQuotaUSD（quota = 0, trusted = true 且无异步 RoutingSubmission 凭据）或初始零额度预扣时跳过 reserve(0) 数据库写事务，仅在中途 ReserveBeforeSubmit 提价补扣或最终 Settle 时落库。 | service/billing_session.go:176-205 在普通同步快路径命中 TrustQuotaUSD（!IsSmartRouting(c) && !ForcePreConsume && submission == nil && Source == wallet）或初始零额度预扣（quota == 0）时直接跳过 reserve(0) 空写库事务，仅在中途 ReserveBeforeSubmit 提价补扣或最终 Settle 时落库。TestPreConsumePolicyDatabaseMatrix 通过 GORM callback 实测 preConsumeWrites == 0。 |
| A5 | passed | brief.md | 阶段 2.1 普通同步请求快路径解耦与资金原子安全：普通同步 HTTP/SSE、Responses WebSocket 与 Realtime WebSocket 请求不再写入 mowan_routing_funding_sessions 与 mowan_routing_funding_operations；通过内存 BillingSession 与主库条件原子 SQL 保障钱包、有上限 Token、订阅并发预扣不超扣，支持免费→付费与低价→高价跨分组 ReserveBeforeSubmit 差额补扣、正负差额准确结算及失败 Refund 幂等单次退款（含已软删有限 Key 退款归账）。 | 普通同步 HTTP/SSE、Responses WebSocket 与 Realtime WebSocket 请求不再写入 mowan_routing_funding_sessions 与 mowan_routing_funding_operations；通过内存 BillingSession 与 FastReserveFunding / FastSettleFunding / FastRefundFunding 主库条件原子 SQL 保障钱包、有上限 Token、订阅并发预扣不超扣，支持免费→付费及低价→高价 ReserveBeforeSubmit 差额补扣、正负差额准确结算、失败幂等单次 Refund 及已软删有限 Key 退款归账；本轮新增 syncSubscriptionMetadataAtSettle（service/billing_session.go:270-286）消除订阅零预扣直结时 relayInfo/日志/告警的用量双算。TestFastFundingConcurrencyRepricingSettleAndDeletedKeyRefund、TestBillingSessionFastPathIdempotentRefundAndSubscriptionLifecycle、TestRoutingRetryStreamCompletionAccounting 与 TestWssHelperSmartActualRealtimeEntry 实测通过。 |
| A6 | passed | brief.md | 阶段 2.1 异步长任务慢路径与特殊耐久链路保持：Task 与 Midjourney 异步请求继续通过 mowan_routing_submissions（智能异步任务与 Midjourney）及 mowan_routing_funding_sessions / mowan_routing_funding_operations 保护 prepared/sending/accepted/unknown 状态机、恢复对账与终态唯一次结算/退款；模型诊断（IsDiagnosticRelay）与带显式 OperationID 的扣费事件（ViolationFee、带 eventID 的 PreWssConsumeQuotaEvent）保持费用可查询性与操作幂等。 | Task 与 Midjourney 异步请求继续通过 mowan_routing_submissions（智能异步任务与 Midjourney）及 mowan_routing_funding_sessions / mowan_routing_funding_operations 保护 prepared/sending/accepted/unknown 状态机、恢复对账与终态唯一次结算/退款；旧式异步任务与历史导入 MJ 任务在有限/无限 Key 下终态结算与退款均精确一致；模型诊断（IsDiagnosticRelay）与带显式 OperationID 的扣费事件（ViolationFee、带 eventID 的 PreWssConsumeQuotaEvent）保持耐久可查询性与操作幂等。 |
| A7 | passed | brief.md | 计费安全与仓库工程契约合规：严格遵守 .agents/rules/billing.md 与 AGENTS.md（使用 common.Quota*Checked 饱和算术、根模块 common.* JSON 封装、SQLite / MySQL / PostgreSQL 兼容语法，relaykit 与 tokenkit 独立模块零根模块依赖）。 | 全部变更严格遵守 .agents/rules/billing.md 与 AGENTS.md：配额转换沿用 common.Quota*Checked 饱和算术且无裸浮点/decimal 强转，JSON 编解码统一使用 common.*，SQL/GORM 兼容 SQLite / MySQL / PostgreSQL，gofmt -l 零差异，relaykit 与 tokenkit 独立模块零根模块依赖。 |
| A8 | passed | brief.md | 编译静态检查与回归测试闭环：移除废弃试点门禁测试，更新迁移及同步计费测试并新增阶段 1.1 / 1.2 / 2.1 定向测试，GOWORK=off 下 go vet ./...、go build ./... 及 model、service、controller、relay、relaykit、tokenkit 相关测试全部通过，主工作区未提交文件零改动。 | 废弃试点门禁测试已移除，迁移与同步计费测试已更新，并完整补齐阶段 1.1 / 1.2 / 2.1（含无限 Key 旧式/智能异步任务终态与快路径订阅零预扣直结）定向测试；GOWORK=off 下 go vet ./...、go build ./... 及根包、model、service、controller、relay、relaykit、tokenkit 相关测试全部通过，主工作区未提交文件零改动。 |

## 检查

| Agent 报告的检查 | 结果 | 执行与证据 | 验收项 | 执行原因 |
| --- | --- | --- | --- | --- |
| root-go-vet-and-build | passed | cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go vet ./... && go build ./... 退出码 0（task-500, task-98 复核） | A7, A8 | — |
| submodules-relaykit-tokenkit | passed | cwd=.worktrees/billing-fastpath-decoupling/relaykit & tokenkit; GOWORK=off go vet ./... && go build ./... && go test ./... 全部通过（task-384，子模块无后续修改） | A7, A8 | — |
| root-startup-and-model-tests | passed | cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go test -count=1 . ./model/... 全部通过（含新增 TestUnlimitedTokenLegacyAndSmartAsyncTaskTerminalAccounting 及阶段 1.1/1.2/2.1 全部单测与 SQLite 集成测试，task-500, task-98 复核） | A1, A2, A3, A5, A6, A8 | — |
| service-controller-relay-middleware-tests | passed | cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go test -count=1 ./service/... ./controller/... ./relay/... 全部通过（含订阅零预扣直结回归断言 TestBillingSessionFastPathIdempotentRefundAndSubscriptionLifecycle，task-483, task-98 复核；其余包 ./middleware/... 等无变更沿用 task-394 通过结果） | A4, A5, A6, A8 | — |
| workspace-isolation-check | passed | git -C D:/Caiqy/Projects/mowan-ai/mowan-ai-gateway status -s 核实主工作区未提交文件零改动；所有代码与测试修改均隔离在 .worktrees/billing-fastpath-decoupling（task-500） | A8 | — |
| independent-verifier-r2-audit-and-tests | passed | cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off gofmt -l 零差异，go vet ./... 退出码 0，go test -count=1 . ./model ./service ./controller 定向套件全部通过（task-98） | A1, A2, A3, A4, A5, A6, A7, A8 | 第 2 轮独立只读验收复核 gofmt -l、go vet ./...、全量 diff 代码走查及上轮 2 处边界修复的定向回归单测 |

### Builder 报告的证据

以下为 Builder 报告，不等同于 Runtime 检查凭据或独立验收结果。

- root-go-vet-and-build: passed — cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go vet ./... && go build ./... 退出码 0（task-500）
- submodules-relaykit-tokenkit: passed — cwd=.worktrees/billing-fastpath-decoupling/relaykit & tokenkit; GOWORK=off go vet ./... && go build ./... && go test ./... 全部通过（task-384，子模块无后续修改）
- root-startup-and-model-tests: passed — cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go test -count=1 . ./model/... 全部通过（含新增 TestUnlimitedTokenLegacyAndSmartAsyncTaskTerminalAccounting 及阶段 1.1/1.2/2.1 全部单测与 SQLite 集成测试，task-483, task-500）
- service-controller-relay-middleware-tests: passed — cwd=.worktrees/billing-fastpath-decoupling; GOWORK=off go test -count=1 ./service/... ./controller/... ./relay/... 全部通过（含订阅零预扣直结双算回归断言 TestBillingSessionFastPathIdempotentRefundAndSubscriptionLifecycle，task-483；其余包 ./middleware/... 等无变更沿用 task-394 通过结果）
- workspace-isolation-check: passed — git -C D:/Caiqy/Projects/mowan-ai/mowan-ai-gateway status -s 核实主工作区未提交文件零改动；所有代码与测试修改均隔离在 .worktrees/billing-fastpath-decoupling（task-500）
- 已知限制: 本机开发环境仅连接真实 SQLite 验证三库矩阵中的 SQLite 分支；MySQL/PostgreSQL 外部真实实例未在当前本机配置 TEST_MYSQL_DSN / TEST_POSTGRES_DSN，SQL 均使用 GORM 标准跨方言条件更新与既有 lockForUpdate 接点。

## 阻塞项

_无。_

## 风险与跳过的工作

_未报告风险。_

## 之前的迭代

| 目标周期 | 迭代 | 尝试 | 结果 | 未解决项 | 摘要 | 完成时间 |
| ---: | ---: | ---: | --- | --- | --- | --- |
| 1 | 1 | 1 | fail | A3, A5, A6, A8 | 独立只读验收未通过（5 项通过：A1、A2、A4、A7；4 项未通过：A3、A5、A6、A8）。阶段 1.1 启动门禁剥离、阶段 1.2 MarkRoutingSubmissionSending 乐观 CAS 与 TrustQuotaUSD 免空事务、以及快路径主库条件原子防透支主体架构均实现到位且主工作区零改动，但代码走查发现两处边界记账回归：① 旧模式无 RoutingSubmission 异步任务（及历史导入 MJ 任务）搭配 UnlimitedQuota=true 令牌时，提交期 SettleBilling 与终态 FinalizeTaskFunding 重复累加 tokens.used_quota 且失败退款未回减；② 快路径订阅在 preConsumed=0 直接 Settle(actualQuota>0) 时 relayInfo.SubscriptionAmountUsedAfterPreConsume 与 SubscriptionPostDelta 重复叠加本次消耗。需回 Build 修复这两处边界并补齐对应定向测试。 | 2026-11-25T18:36:37.000Z |
| 1 | 2 | 1 | pass | — | 候选 billing-fastpath-decoupling:5 独立只读验收全部通过（A1–A8 全部 passed）。上轮指出的两处边界问题（旧模式无 RoutingSubmission 异步任务及历史导入 MJ 任务在 UnlimitedQuota=true 下的终态统计双计/漏退、以及订阅零预扣直结时 relayInfo 订阅字段双算）均已精确修复并补齐定向回归测试；GOWORK=off 静态检查、编译与各模块测试全部通过，主工作区保持零改动。 | 2026-11-25T18:58:46.763Z |



## 结论

候选 billing-fastpath-decoupling:5 独立只读验收全部通过（A1–A8 全部 passed）。上轮指出的两处边界问题（旧模式无 RoutingSubmission 异步任务及历史导入 MJ 任务在 UnlimitedQuota=true 下的终态统计双计/漏退、以及订阅零预扣直结时 relayInfo 订阅字段双算）均已精确修复并补齐定向回归测试；GOWORK=off 静态检查、编译与各模块测试全部通过，主工作区保持零改动。
