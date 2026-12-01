# 关系档案设计与接口

日期：2026-11-27。

关系档案是账号本人的记忆索引。可填写未注册朋友的姓名，也可关联当前有共同圈子且未互相屏蔽的圈友。记录初识日期、地点、共同经历及食物、音乐、旅行等偏好；日期允许留空，不编造不确定的信息。

档案与每个条目默认 PRIVATE。初识信息、偏好、共同经历分别设置 PRIVATE / FRIEND；只有明确选为 FRIEND 的内容才会出现在关联朋友的“朋友分享”里。对方看不到私密条目、条目数量、私人称呼及未授权初识信息。关联账号更换时自动将所有授权改回 PRIVATE，避免把以前的分享交给新关联的人。解除共同圈子关系、屏蔽或删除档案后，共享读取立即失效。

共同记录只统计双方确实参与的主记录、共同补充或评论；双方都必须仍有权限，补充和评论须未隐藏，删除及审核隐藏的主记录不返回。单纯同圈不算共同参与。支持手动把有权读取的记录关联到共同经历；每次读取重新鉴权，失去权限后不返回其编号、标题或摘要。照片和附件仍通过原内容接口鉴权。

接口均要求登录和原有 CSRF。本人接口按 owner_id 鉴权，其他账号和不存在编号统一 404。所有写入使用档案行锁；档案及条目编辑带 revision，过期更新返回 409。分页为倒序主键游标，默认每页 30，最大 50。

| 方法 | 路径（前缀 /api/relationship-archives） | 请求 / 返回 |
| --- | --- | --- |
| GET | / | search、cursor、limit；本人档案分页 |
| POST | / | friendName、friendUserId?、firstMetOn?、firstMetPlace、meetingVisibility、revision；完整档案 |
| GET / PUT / DELETE | /{id} | 本人读取、更新、永久删除（级联条目） |
| GET | /people | 当前可关联圈友，仅编号、显示名 |
| POST | /{id}/entries | kind=EXPERIENCE / PREFERENCE、category、title、body、occurredOn?、location、postId?、visibility、revision；条目 |
| PUT / DELETE | /{id}/entries/{entryId} | 修改或删除本人条目；修改带 revision |
| GET | /{id}/records | cursor、limit；当前可读且双方参与的记录分页，仅必要摘要 |
| GET | /{id}/memory-list | 未来回忆列表入口：已授权可读的初识、经历、共同记录，类型化返回，最多每类 50 条并说明分页来源 |
| GET | /received | 当前朋友明确分享给本人的档案摘要 |
| GET | /received/{id} | 仅授权字段与条目，失效返回 404 |

`ArchiveInput` 文本上限：friendName 80、firstMetPlace 200。`EntryInput`：category 40、title 120、body 3000、location 200。日期不晚于上海当前日期，支持公元 1 至 9998 年。EXPERIENCE 可关联可读记录；PREFERENCE 不携带记录或经历日期。

新增独立 relationship 模块、前端 /relationships 与 /relationships/:id 页面，从“我的空间”常用入口进入。窄屏单列、宽屏列表加详情；表单支持未保存保护、错误重试和明确保存状态。数据库新增 V93，H2 与 MySQL 分别维护，不改历史迁移。

验证覆盖：本人隔离、匿名及越权写入、逐项授权、换人自动撤回、退圈与双向屏蔽、关联记录权限、共同参与匹配、游标分页、并发修订、删除级联；前端构建和后端测试；浏览器 320 / 390 / 430 / 1440px 的编辑、分享、共同记录、未保存保护及溢出检查。
