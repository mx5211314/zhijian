# 2026-11-26 四项核心缺陷修复与验证

## 修复内容

- `frontend/src/style.css`：记录列表移除 `100svh` 最小高度，姓名、圈子、时间和可见范围在同一信息容器内排列，空间不足时按信息组换行；详情操作区允许换行，分享与举报等按钮不挤占作者资料。铃铛五类入口按三加二排列，返回空间入口高度至少 44px。
- `frontend/src/styles/announcement-reader.css`：公告列表移除整屏占位。
- `frontend/src/components/PostDetailModal.vue`：作者资料与操作按钮使用独立容器，正文、评论和底部表单按实际内容占高。
- `frontend/src/components/BookmarkFolders.vue`、`frontend/src/styles/content-organization.css`：新建／重命名只刷新收藏夹信息，保持查看范围，不再自动跳到新建空夹；选择、管理和编辑表单分层。删除收藏夹仍将收藏移回默认分类。
- `frontend/src/views/JoinRequestsView.vue`、`frontend/src/lib/api.ts`：通知目标不在首批时，读取对应详情并滚动定位；失去管理权限后清除申请、圈子及审核弹窗资料。
- `backend/src/main/java/cn/between/circle/JoinRequestController.java`、`JoinRequestService.java`：新增圈子管理申请详情接口，校验当前管理身份、圈子归属和双方屏蔽条件。申请人仍只能经本人接口查看自己的申请，待审核不授予成员身份。
- `frontend/src/views/SecurityView.vue`、`CommunitySafetyView.vue`、`FeedbackView.vue`、`RecordTrashView.vue`、`DraftsView.vue`、`AdminView.vue`：已有返回空间链接使用统一可触摸样式。

设计与接口在功能修改前补入 `docs/design/界面层级与移动端适配.md`。

## 已执行验证

| 检查 | 结果 |
| --- | --- |
| `npm test` | 63 个文件、387 项通过 |
| Java 21 `./mvnw.cmd package` | 共 1050 项，执行 536 项，跳过 514 项；失败和错误均为 0，打包成功 |
| 申请与收藏后端专项 | 21 项通过，包含新增的管理详情权限与屏蔽检查 |
| `npm run build` | TypeScript 与 Vite 构建通过；此脚本默认更新本地构建入口，见下方边界 |
| 最终 `npm run build -- --stage-only` | TypeScript 与 Vite 构建通过，仅暂存最终产物 |
| Playwright 初次完整专项 | 5 项通过：内容整理 2 项、核心缺陷 3 项 |
| 最后样式收尾后核心 Playwright 复跑 | 3 项通过，0 跳过、0 失败 |

浏览器覆盖 320／390／430／1440 CSS px，检查记录信息排列、列表额外占高、详情横向溢出与作者／操作按钮重叠、底部表单间距、新建收藏夹后记录及查看范围保留、刷新持久化、返回入口尺寸、桌面铃铛布局，以及待审用户不能读取圈内记录和照片。通知目标不在首批通过拦截列表模拟，详情与权限校验使用真实隔离后端。

后端新增用例覆盖圈主／管理员可读、未登录拒绝、非成员／申请人不可读管理详情、跨圈目标拒绝、降为普通成员后拒绝，以及管理者或圈主与申请人之间的屏蔽限制。既有收藏权限、移动／删除保留收藏关系等回归通过。

视觉自检共两次：桌面与手机收藏／详情拼图，以及最终新建表单／铃铛／详情拼图；未继续截图查看。

## 证据与边界

- 前端测试：`runtime/core-fixes-frontend-tests.log`。
- 后端全量：`runtime/core-fixes-backend-all.log`；专项：`runtime/core-fixes-backend-targeted.log`。
- 首轮浏览器：`runtime/core-fixes-browser.log`；最终核心复跑：`runtime/core-fixes-browser-final.log`。
- 最终浏览器结构化结果及截图：`runtime/core-fixes-20261126/`；该目录的 JSON 为最后 3 项核心复跑结果。
- 最终暂存构建：`runtime/frontend-builds/2026-11-26T10-54-45.908Z-00a1ee93-cd2c-467f-bf6b-bcee008852fd/dist`。
- 初次验证端口被已有进程占用后，改用独立 5182／18089；未停止原进程。测试使用 H2 内存库、独立上传目录，未对主库进行测试写入。
- 最终复跑三项断言通过后，Windows 测试服务退出清理阻塞；核对启动时间、命令和端口后，仅停止本轮 5182／18089 服务。测试进程随后正常退出，退出码 0，最终 JSON 为 3 项通过、0 跳过、0 失败；8.2 分钟总耗时包含退出清理等待。
- 普通构建脚本曾更新本地 `frontend/dist` 的入口与资源；没有擅自回滚。最后一版使用 `--stage-only`，尚未替换本地入口。未部署远程服务。
- 本轮没有独立执行 MySQL 专项；514 项跳过不能记为通过。全量结果包含共享工作区当时的代码，不代表其他并行模块均已完成独立验收。
- 工作区已有大量未提交改动，未执行提交、清理或回滚。
