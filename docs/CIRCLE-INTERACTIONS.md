# 圈子互动设计与接口

日期：2026-11-26。所有圈内读取沿用成员、屏蔽和审核可见性；圈子归档后只可浏览。

## @圈友

记录、评论和补充回忆支持选择最多 20 位当前圈友。请求使用 `mentionUserIds`，显示使用服务端返回的 `mentions: [{id, displayName}]`，正文始终按纯文本渲染。私密记录不能提及他人；跨圈、退圈和已屏蔽账号不能被选择。编辑只提醒新增加的人，移除提及时撤回该提及通知。草稿保存选择但不发通知，发布时重新校验。

## 评论回复

`POST /api/posts/{id}/comments` 新增可选 `replyToCommentId`、`mentionUserIds`。回复对象必须是同一记录下当前可见的评论；返回 `replyToCommentId`、`threadRootId`、`replyToAuthor`。所有回复归到最初评论的讨论下，仍保留直接回复对象。原评论删除后保留其余讨论，显示“原评论已删除或不可见”，不会透出隐藏或屏蔽对象。

评论和补充编辑接口也接收 `mentionUserIds`；未传时保留已有选择。通知按接收者去重，回复提醒优先，其次提及提醒，再次记录作者的普通互动提醒。

## 通知定位

编辑时把已收到普通互动或回复提醒的人加入提及，复用同一内容、同一接收人的原通知；只按“回复、提及、普通互动”的优先级提升类型，不重复新增，也不重置已读状态或原提醒时间。

通知新增 `targetType: POST | COMMENT | CONTRIBUTION` 与 `activityId`，类型新增 `MENTION`、`REPLY`。点击后重新获取受保护详情，展开所属讨论并滚动、高亮具体目标。删除、审核隐藏、屏蔽、退圈后通知不可读；通知摘要使用当前可见正文，避免泄漏旧文本。

## 圈内投票

圈子页面增加投票页签。当前成员可发起，2–10 个不同选项，题目最多 100 字、选项最多 100 字。单选选 1 项，多选可选 1–全部选项；必须设置未来截止时间。发布后题目、选项和规则固定。选票绑定当前成员关系，退圈后删除，重新入圈不恢复旧票。

- `GET /api/circles/{circleId}/polls?cursor={id}`：按创建倒序分页。
- `POST /api/circles/{circleId}/polls`：`question, options: string[], multiple, closesAt`（含时区的 ISO 时间）, `allowChange, resultsVisibility: ALWAYS | AFTER_VOTE | AFTER_CLOSE, requestKey`。创建幂等键避免重复发起。
- `GET /api/circles/{circleId}/polls/{id}`：详情与最新状态。
- `PUT /api/circles/{circleId}/polls/{id}/vote`：`optionIds, revision`。使用当前选票版本，首次为 0；并发旧版本返回 409。截止后、归档后、禁止改票时拒绝写入。
- 结果包含 `resultsVisible`、`myOptionIds`、`ballotRevision`、`canVote`；结果不可见时不返回总票数、参与人数、选项票数或百分比。没有公开参与者名单。
- 统一以服务端 UTC 时间判断截止，界面显示北京时间。写入锁定圈子和投票后重新鉴权与判断截止。

## 重要记录置顶

- `GET /api/circles/{circleId}/pins`：当前可见置顶列表，按 `pinPosition` 升序。
- `PUT /api/posts/{id}/pin`：`active: boolean`，仅当前圈主、管理员可操作，最多 10 条；新增放到末尾。私密内容不能置顶。
- `PUT /api/circles/{circleId}/pins/order`：`postIds`（当前可见全部置顶记录，顺序即展示顺序）。集合已变化返回 409 并要求刷新；在圈子行锁内写入，隐藏或屏蔽的置顶不返回给操作者。
- 圈子动态和共同记录页上方独立显示置顶区，普通动态仍保持原分页顺序；卡片和详情清楚标记置顶。管理员使用上移、下移按钮排序，兼顾触屏和键盘。

## 验证要求

补充后端成员权限、跨圈、归档、屏蔽、审核、回复归属、通知去重与定位、投票规则及置顶排序测试；前端组件和端到端验证主要流程，并通过前端生产构建、完整后端测试。数据库使用独立测试库；本轮只修改与本地验证。

本地验收结果、构建产物和固定副本范围见 `docs/CIRCLE-INTERACTIONS-ACCEPTANCE.md`。
