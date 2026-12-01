# 圈内小活动 · 2026-11-23

## 本轮范围与交互

- 在圈子增加明显的「小活动」入口与页签：约一次聚会、出游、线上见面，不预设圈子分类。
- 当前成员均可发起；标题 1–80 字，说明至多 2000 字，地点至多 80 字，开始与结束精确到分钟。允许补录过去的见面；一次活动最长 7 天，日期限于 2000–2100 年。
- 时间输入及展示统一为 `Asia/Shanghai`（北京时间，UTC+8）；接口必须携带时区偏移，数据库保存 UTC，不能把浏览器所在时区当成活动时区。
- 「接下来」「已结束」「已取消」三种列表，每页 12 条。卡片明确展示日期、时间、地点、报名状态和人数，不以提示弹窗代替状态。
- 详情可选择「参加 / 待定 / 不参加」，再次选择同一状态不重复报名，可以撤回。参与者分状态翻页，每页 24 人。
- 发起人、圈主和管理员可编辑尚未开始的活动、取消尚未结束的活动；活动开始后不能重排时间。进行中可提前标记结束，正常到结束时间自动显示已结束。取消和提前结束用站内确认框，不使用 `window.confirm`；取消保留历史，不提供恢复或物理删除。
- 活动结束后，当前成员可以「写共同回忆」：服务端重新鉴权后预填标题、事情发生日期（活动开始日）和地点，打开新的 MEMORY 发布框。正文由本人写、图片由本人选择；不自动发布、不覆写旧记录或草稿。第一版不把回忆与活动绑定成唯一记录，朋友可以分别记下自己的视角。
- 首次失败显示重试；翻页失败保留旧结果和原游标；切圈、筛选、详情时隔离迟到请求。表单提交期间禁用重复操作，创建请求另带 UUID 幂等键。

## 权限与并发

- 列表、详情、报名人数、参与者列表、回忆预填逐次检查当前圈子成员资格，圈外 / 退圈 / 活动不属于路径圈子均返回 404。没有新的匿名或公开入口。
- 双向屏蔽隐藏对方发起的活动以及对方的报名；人数和参与者应用同一过滤，不通过统计泄露被屏蔽成员。管理身份不绕过屏蔽过滤。
- 归档圈子仍可读取，不得创建、编辑、取消、提前结束、报名、撤回报名或生成回忆预填。
- 报名绑定 `circle_member.id`，退圈 / 移除成员时外键级联删除。重新入圈得到新成员关系，不恢复旧报名；活动本身保留，退出的发起人不再有操作权限。
- 写操作使用只读之外的 `READ_COMMITTED` 事务并按「圈子行 → 活动行 → 报名行」顺序加锁；等锁后重新检查成员、状态、时间和版本，避免归档 / 移除成员后仍写入。读取用同一只读可重复读事务保持投影一致。
- 活动的 `revision` 只由编辑、取消、提前结束递增。旧版本返回 409 `ACTIVITY_CHANGED`，不会覆盖新版；报名独立、同成员最后一次提交生效，不导致活动编辑冲突。
- 同圈子、同发起人、同 `requestKey` 的相同创建内容返回原活动；不同内容复用键返回 409。不会因为连接超时产生重复活动。

## 接口

统一前缀 `/api/circles/{circleId}/activities`，全部需要登录、CSRF 写入保护。

| 方法 / 路径 | 输入 | 返回 |
| --- | --- | --- |
| GET 前缀 | `filter=upcoming\|past\|cancelled`、可选 `cursor` | `{items,nextCursor,now}` |
| POST 前缀 | `title,description,startsAt,endsAt,location,requestKey` | ActivityView |
| GET `/{id}` | 无 | ActivityView |
| PATCH `/{id}` | `title,description,startsAt,endsAt,location,revision` | ActivityView |
| POST `/{id}/cancel` | `revision,reason`，reason 可为空串 | ActivityView |
| POST `/{id}/complete` | `revision` | ActivityView |
| PUT `/{id}/response` | `response=GOING\|TENTATIVE\|DECLINED` | ActivityView |
| DELETE `/{id}/response` | 无 | ActivityView |
| GET `/{id}/responses` | `response` 默认 GOING、可选正整数成员游标 `cursor` | `{items,nextCursor}` |
| GET `/{id}/memory-template` | 无 | `{circleId,title,occurredOn,location}` |

`ActivityView` 含 id、circleId、creator（沿用不含邮箱的 UserView）、文本与 UTC ISO 时间、status（PLANNED / COMPLETED / CANCELLED）、phase（UPCOMING / ONGOING / FINISHED / CANCELLED）、revision、cancelReason、myResponse、goingCount / tentativeCount / declinedCount，以及 canEdit / canCancel / canComplete / canRespond / canWriteMemory。

- 接下来按 starts_at ASC、id ASC；过去及取消按 starts_at DESC、id DESC。活动游标含版本、圈子、筛选、UTC 开始时间、id，校验格式与长度；不能跨圈 / 筛选复用，查询不拼接客户端字符串。
- 开始 / 结束必须包含偏移、秒与纳秒为零、开始早于结束。结束后的活动自动归入 past；取消优先于时间阶段。
- `notification_entry.activity_id` 原本是评论 / 补充互动编号，**不是本功能外键**；第一版不改现有通知语义，不发送邮件、邀请或站外提醒。

## V17 新结构

- 仅增加 `circle_activity` 和 `activity_rsvp` 两张表，H2 与 MySQL 分别新增 V17，不改任何已应用迁移。
- `circle_activity`：圈子、发起人、标题、说明、UTC 开始 / 结束、地点、状态、取消原因、版本、幂等键与内容散列、创建 / 更新时间。索引覆盖圈子 / 状态 / 开始时间 / id，创建键唯一。
- `activity_rsvp`：活动、成员关系、三态回复、创建 / 更新时间；活动 + 成员唯一；外键约束成员存在并在退圈时级联删除。服务层验证成员关系属于活动圈子。
- 更新当前网站前备份现有 V16 数据库和私有图片；只升级本机项目，保留其他项目容器、隧道和配置，不提交 / 推送。

## 验收

H2 和隔离 MySQL 覆盖成员 / 管理员 / 圈外、屏蔽统计、归档与退圈重入、版本冲突、幂等创建、非法日期、三态报名、自动结束与手动结束、两种分页与游标、回忆预填；MySQL 另测并发报名 / 编辑和成员移除的行锁边界。前端验证日期偏移、状态、翻页重试、迟到请求、表单与回忆新建。真实浏览器完整走创建、编辑、报名、参与者、取消、结束、回忆、手机排版与无障碍；最后通过前端类型 / 单元 / 构建及后端 verify、真实 MySQL 回归。

## 本轮完成与验证结果

- 2026-11-23 14:57（北京时间）本机网站更新到 V17；旧 19 张业务表**全部字段**的逐表 SHA-256、7 个私有图片和 5 个 DB / 隧道 / 启停配置与冻结前一致，没有向主库写入演示活动、邀请或报名。两个新表为空，由用户自行发起。
- 更新前冻结备份：`runtime/local-snapshots/2026-11-23T06-57-02.878Z-v12`；目录末尾沿用旧脚本命名，`manifest.json` 确认实际备份为 **V16**，不是 V12。数据库 / 图片压缩包可完整解压且 SHA-256 校验通过；没有对其他项目 Docker 或数据库做操作。
- 前端类型与生产构建通过；23 个测试文件、**141 项 Vitest** 全过（保留原 store 回归，活动预填测试单独新增）。本轮编辑文件格式检查通过；全仓格式检查的 13 个非本轮文件有既有格式提示，未为了全绿而改动无关源码。
- Java 21 `verify` 通过：317 项总计，**163 项实际执行通过、154 项环境条件跳过**；独立真实 MySQL 总计 **157 项全部通过、0 跳过**。活动专项为 19 项 H2、19 项 MySQL 和 5 项 MySQL 并发测试，额外涵盖 2040 年 / 七天时长、未知提交重试和同刻编辑竞争。
- **53 项全站 Playwright** 全部通过；活动 6 条完整流程包含手机 390 / 320px 无横向溢出、44px 报名按钮、WCAG 2A / 2AA 自动检查、真实两账号退圈、站内确认、发布新回忆和 HTTP 缺少 randomUUID 的安全回退。
- 原 E2E 共用内存库导致新回忆影响旧首页固定数量断言，已仅清理活动用例新圈子中的记录；Windows 测试 JAR 与 Maven 打包冲突已改为每轮 UUID 独立运行副本，不让测试锁住 target 构建包。早期失败日志保留，但最终证据为 `runtime/activity-e2e-accepted.log`，不是此前被打包干扰的运行。
- 7 项运行 / 隧道工具测试通过；测试邮件环境隔离与无痕启动规则检查通过，没有打开真实窗口或启用真实 SMTP。
- 域名 `http://xin521.zh.kg` 的 4 个 SPA 入口和 18 个入口 / 圈子 / 账号 / 回忆相关资产与当前 `frontend/dist` 字节摘要一致；6 个 API 探针确认服务健康、活动列表 / 详情 / 名单 / 回忆预填匿名均 401，邮件仍未启用。
- 当前运行包与 `backend/target/zhijian-api.jar` SHA-256 一致；主服务 5173 / 18082 和现有隧道 3000 保留，独立测试 5174 / 18081 / 假邮箱 18084 均已释放。不提交 / 推送、不远程部署、不向真实朋友发送邀请。

完整本机证据：`runtime/activity-update-20261123-1451/update-result.json`、`main-before.json` / `main-after.json`、`public-check.json`；测试证据：`runtime/activity-verify-accepted.log`、`activity-mysql-final.log`、`activity-unit-final.log`、`activity-e2e-accepted.log`；两次视觉验收结果：`runtime/activity-visual-final.png`。
