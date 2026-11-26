# 投产与旧配置迁移契约

主数据库是账户钱包、有限额度令牌与订阅额度的唯一可信账本（资金模式 `sync_db_v1`）。试运行期的宿主机 `/run/mowan-pilot/writer.lock`、单实例 PG 会话锁、`MOWAN_FUNDING_*` 环境变量及压测/对账回执 JSON 启动门禁已退役：主节点启动自动幂等初始化 `mowan_routing_funding_mode`（`sync_db_v1`），所有节点启动自动核验该模式并永久禁止余额内存异步攒批（即使 `BATCH_UPDATE_ENABLED=true`，`UserQuota` 与 `TokenQuota` 攒批仍强制关闭，仅非余额统计沿用批写）。

## 数据库与旧写入者隔离边界

若从曾启用余额内存攒批的历史旧版本首次切换，开放新写入前仍须在部署层隔离旧网关、后台任务、定时服务等写入者：旧 DB 登录设为 `NOLOGIN`，终止并确认全部旧会话消失，核实历史未决余额已核账并完成数据库备份。禁止新旧余额模式实例混部。

生产 PostgreSQL / MySQL 须直连主库并启用持久提交（如 PG `fsync=on`、`synchronous_commit=on`）；网关使用最小权限专用数据库账号，仅授予应用迁移与业务读写权限。

## iDataRiver 旧配置迁移契约

旧库只有 `IdataRiverApiKey`、`IdataRiverEnabled`、`IdataRiverProducts` 不足以启用旧单续付。新代码不恢复旧生产默认身份。管理员从已核实的旧部署配置及平台后台确认下列持久化 options：

| 键 | 验收条件 |
| --- | --- |
| `IdataRiverApiKey` | 原商户有效密钥通过受控配置渠道保留/填写；不出现在聊天、命令参数或报告中。空值更新保留原密钥。 |
| `IdataRiverMerchantId` | 平台确认的商户 ID，24 位小写十六进制，与既有订单归属一致。 |
| `IdataRiverProjectId` | 平台确认的项目 ID，24 位小写十六进制，与既有订单归属一致。 |
| `IdataRiverCallbackOrigin` | 实际网关 HTTPS 域名 origin；无路径、端口、query、fragment、userinfo，不用 IP/localhost。 |
| `IdataRiverProducts` | 非空有效 USD 套餐数组；每项 `sku_id/name/price/quota/currency` 合法，与平台现售配置一致，禁止测试 SKU；不改写旧订单保存的价格和额度快照。 |
| `IdataRiverEnabled` | 补齐并核对后显式设为 `true`；修改过程中保持 `false`。 |

通过已有管理员设置入口持久化，先禁用，再补齐身份/回调 origin/套餐，最后启用；可用现有批量更新事务一起提交完整配置。不在数据库里补造合规确认。根管理员使用真实控制台登录会话阅读并确认当前合规条款（现为 `v1`）；现有 `POST /api/option/payment_compliance` 记录本人、时间和 IP，PAT 不允许，配置迁移不代签。旧合规记录只有真实有效且版本符合时才能复用。

验收：重启重载 options 后仍完整；未填身份、禁用、未确认或条款过期时不开放续付；完整配置和有效确认时旧订单可查、平台仍 NEW 且支持支付时才可续付。旧通知 `POST /api/user/idatariver/notify` 和新通知均保持 HTTPS 到达，返回 `/wallet?trade_no=...`；平台服务端详情仍是金额/状态依据，历史订单按原归属和快照结算。保存脱敏配置存在性、真实回调连通与一次受控支付/退款正确性证据后才开放业务流量。
