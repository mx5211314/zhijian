# 照片人物标记

## 设计

- 在圈内已发布的主记录照片、朋友补充照片上手动选点，位置以原图的万分比整数保存（x / y 为 0..10000），缩放和手机横竖屏不改变位置。仅自己可见、草稿、头像、封面、未打开的胶囊和未整理投稿不开放人物标记。
- 当前圈友可以关联同圈且未被双向屏蔽的成员，或填写最多 60 字的称呼。关联他人为 PENDING，只有本人可确认为 CONFIRMED；标记自己直接确认。自填称呼为 NAMED，不冒充账号认证。每张照片最多 50 个标记，同一成员或同一自填称呼不可重复。
- 本人、标记者、照片上传者可以移除标记；圈子归档后仍允许本人移除自己的标记，其他写入暂停。退圈时关联该成员身份的标记级联删除，重新入圈不会恢复旧标记。
- 合照说明独立于原照片 caption，最多 2000 字，由照片上传者或主记录作者编辑；revision 防止多窗口相互覆盖。
- 人物与说明同时绑定照片当时所属的记录 / 补充，解除后改绑其他故事时不带出旧人物和关系。
- 大图提供人物显示开关、点选位置、待确认状态和本人操作。关闭显示不删除标记；人物清单也随开关隐藏。
- 相册增加人物筛选（圈友或自填称呼）与“待我确认”，支持原有月份、标题条件和游标分页；在数据库过滤权限与人物后分页，不只筛已加载照片。

## 接口

- `GET /api/photos/{mediaId}/people`：返回 tags、members（仅 id / name）、story、revision、canAdd、canEditStory。读取逐次校验当前成员、主记录、图片上传者、朋友补充和双向屏蔽。
- `POST /api/photos/{mediaId}/people`：`{ x, y, userId?, name? }`，userId 与非空 name 二选一，返回更新后的详情。
- `POST /api/photos/{mediaId}/people/{tagId}/confirm`：仅关联本人可调用，重复确认幂等，返回详情。
- `DELETE /api/photos/{mediaId}/people/{tagId}`：按上述身份移除，返回详情。
- `PUT /api/photos/{mediaId}/group-story`：`{ story, revision }`，冲突返回 409，返回详情。
- `GET /api/circles/{circleId}/photo-people`：当前有权查看的照片人物选项，只包含 id / name，不返回圈外资料。
- `GET /api/circles/{circleId}/people-photos?userId=&name=&pendingMine=&month=&search=&cursor=`：人物二选一；pendingMine=true 查询当前账号待确认标记，可以叠加人物条件。返回兼容 CirclePhotoPage。游标绑定账号、圈子及全部筛选，条件改变后旧游标无效。

## 数据与验证

追加 H2 / MySQL 的 `V56__photo_people.sql`，新增 photo_person_tag / photo_group_story，不修改旧迁移。人物数据不加入公开分享投影，不新增匿名媒体入口。关联本人始终可以看见自己的标记以便移除；其他标记按标记者及关联成员的双向屏蔽过滤。所有新接口继续使用 Session / CSRF。

验证覆盖：跨圈、非成员、退圈、屏蔽、隐藏主记录 / 补充、附件替换、草稿、归档、本人确认和移除、并发版本、超限坐标 / 文字、分页与筛选游标；前端验证定位换算、迟到响应、失败重试、桌面及 320 / 390px 交互，并运行前端构建和后端测试。使用独立测试数据和端口，不替换并行任务的运行产物。
