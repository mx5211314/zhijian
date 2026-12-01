# 圈子新人欢迎页

## 页面与使用流程

- 圈子详情提供「新人欢迎页」固定入口，地址为 `/circles/:id/welcome`。已有成员也可随时查看。
- 页首介绍圈子的来历、朋友之间的关系；管理员可维护标题、欢迎介绍、关系说明和圈内约定。首次未配置时使用圈子名称与简介，并明确说明约定尚待补充。
- 「从这里看起」最多展示 8 条管理员挑选的本圈记录，可添加推荐理由、调整顺序、移除选择；点击沿用站内记录详情。管理员通过本圈记录搜索选择，不能关联其他圈子或仅自己可见的记录。
- 「认识新朋友」展示自愿公开的介绍卡，包括圈内称呼、与大家的关系、关于自己、兴趣。填写和发布完全自愿，不要求电话号码、生日或地址；只有本人可以修改或撤下。
- 桌面双栏、手机单栏，纯文本展示，保留换行。提供浏览圈内记录、相册及发布第一条日常的入口。
- 归档圈子仍可阅读，但停用欢迎资料和介绍卡写入。

## 接口

统一前缀 `/api/circles/{circleId}/welcome`，要求已登录且属于目标圈子。

| 方法与路径 | 请求 | 返回 / 权限 |
| --- | --- | --- |
| `GET /` | 无 | 欢迎页、可读精选、本人介绍状态；成员 |
| `PUT /` | `title` ≤ 80、`introduction` ≤ 3000、`relationships` ≤ 1500、`conventions` ≤ 3000、`featured: [{postId,note}]` ≤ 8（理由 ≤ 200）、`revision` | 更新后的欢迎页；圈主 / 管理员，活动圈子 |
| `GET /candidates` | `search` ≤ 100、可选 `cursor` | 本圈可读记录候选，20 条 / 页；圈主 / 管理员 |
| `GET /introductions` | 可选 `cursor` | `items`、`nextCursor`，20 张 / 页；成员 |
| `PUT /introductions/mine` | `name` 1–40、`relationship` ≤ 150、`about` ≤ 600、`interests` ≤ 200、`consent: true`、`revision` | `{card,revision}`；本人，活动圈子 |
| `DELETE /introductions/mine` | 查询参数 `revision` | `{card: null,revision}`；本人，活动圈子 |

欢迎页返回 `circleId,circleName,circleDescription,status,canManage,title,introduction,relationships,conventions,revision,featured,myIntroduction,introductionRevision`。

`featured` 每项包含 `postId,title,excerpt,note,available`；管理员可见失效选择占位，以便移除，失效项不返回原记录标题 / 摘要。普通成员只收到当前有权阅读的记录。候选结果为 `{items,nextCursor}`。介绍卡含 `id,user,name,relationship,about,interests,revision,updatedAt`，个人编辑版本另以 `introductionRevision` 返回。

## 权限、持久化与并发

- 欢迎页和介绍卡列表均先校验目标圈子成员身份；未加入、待审批、退出或被移出的用户统一返回 `404`，不暴露圈子资料。普通成员编辑欢迎页返回 `403`。
- 精选在每次读取时重新执行原记录可读校验，删除、审核隐藏、跨圈、仅自己可见及双向屏蔽均不得通过精选绕过；不存在记录内容快照。已选失效项允许原位保留以免无关资料保存失败，新选择必须可读。
- 介绍卡绑定 `circle_member.id`，外键级联删除。退出后重新加入不会恢复此前的自我介绍。列表排除双向屏蔽的成员，并再次核对当前成员关系。
- 欢迎页和个人介绍写入先取得圈子行锁，与现有归档、退圈及成员变动保持相同锁序，然后校验 `revision`，冲突返回 `409`。撤下介绍清空内容并保留递增版本，防止旧标签页重新发布旧卡片。
- 默认欢迎页读取不落库；首次由管理员保存才建立配置。无默认发布、自填资料自动上传或自动发通知。
- 新表使用独立追加的 H2 / MySQL V49 迁移；V48 已由并行任务占用，不修改已有迁移校验和。前端 API 与组件独立成文件，公共路由和圈子页仅添加入口，兼容共享工作区的其他任务。

## 验证

- 后端覆盖管理员 / 普通成员 / 圈外人权限、跨圈与私有精选、隐藏删除屏蔽过滤、归档只读、版本冲突、自愿确认、退出重入及介绍卡分页。
- 前端覆盖切圈旧响应丢弃、权限丢失清理、保存冲突保留输入与自愿发布；运行类型检查、构建和浏览器端实际流程（包含手机宽度）。
- 验证服务使用独立端口、内存数据库及构建输出，不重启正在使用的服务，不部署远程。
