# 圈内文件资料库

## 设计

圈子增加「文件资料」页签，入口位于「圈子工具」。支持 PDF、Word、Excel、PowerPoint、OpenDocument、TXT、CSV 和 Markdown；单个文件最多 8 MiB。文件独立存放在现有上传目录的 `library/` 子目录，使用服务端随机标识，不接受客户端存储路径，不走照片或公开分享接口。下载统一使用附件响应、正确的 MIME、`nosniff` 和 `private, no-store`。圈子页签与地址中的 `tab` 参数同步，从菜单进入文件库后刷新仍保留当前页签。

分类为行程 ITINERARY、攻略 GUIDE、票据 RECEIPT、资料 REFERENCE。成员可上传；上传者及圈主、管理员可修改、更新版本或移除文件。归档圈子只读。文件名、标题和说明作为纯文本展示。只允许常用文档扩展名，并检查 PDF、Office 容器、OpenDocument 或 UTF-8 文本的基本格式；拒绝宏文档、加密 ZIP、可执行文件及伪装格式。此格式检查不宣称具备病毒扫描能力。

文件有稳定编号，初始版本为 v1；上传新版后生成递增版本，必须填写本次更新说明。历史版本的文件名、大小、摘要、上传者和说明不可覆盖；默认下载最新版本，也可明确下载旧版。修改元数据、上传新版、移除文件均携带 revision，冲突返回 409 FILE_CHANGED。初始上传和版本更新携带 UUID requestKey，同键同内容重试返回已存在结果，同键不同内容返回冲突。文件落盘失败整体回滚，数据库回滚时清理本次新文件。移除后所有版本立即不可读，物理文件保留在受保护目录以避免数据库提交后清理失败造成不一致。

文件可同时关联同圈活动和圈内记录。文件库、文件详情、历史版本、各版本下载、关联选择及活动/记录内附件列表均重新检查圈子成员身份。圈外、退圈、跨圈路径、屏蔽或关联记录已删除/隐藏/改为私有时返回 404 或从集合中过滤；管理身份不扩大读取范围。历史版本上传者被屏蔽时不返回该版本，最新上传者被屏蔽时整个文件不可见。关联保留原编号，原内容不可见时不自动解除关联。

写事务统一先锁圈子再锁文件，拿锁后重新鉴权；上传内容有字节和解压上限，圈子最多 500 份文件、总计 512 MiB（含历史版本）、单文件最多 50 个版本。列表按创建编号倒序游标分页，每页 20 个，可分类、按标题搜索、按关联记录或活动筛选。前端切圈/筛选/详情时隔离迟到请求，权限丢失清空内容；一般翻页失败保留已读数据以便重试。

## 接口

所有接口前缀 `/api/circles/{circleId}/files`；需要登录，写入需要 CSRF。JSON 响应不返回存储路径。

| 方法 / 路径 | 输入 | 返回 |
| --- | --- | --- |
| GET 前缀 | category?, search?, cursor?, postId?, activityId? | {items,nextCursor} |
| POST 前缀 | multipart: file, title, category, description, note?, postId?, activityId?, requestKey | FileView |
| GET /{id} | — | {file,versions} |
| PATCH /{id} | title,category,description,postId?,activityId?,revision | FileView |
| POST /{id}/versions | multipart: file,note,revision,requestKey | FileView |
| DELETE /{id} | revision | 204 |
| GET /{id}/download | version?（缺省为最新版） | 附件文件流 |
| GET /references | kind=post/activity,search?,cursor? | {items,nextCursor} |

FileView：id,circleId,creatorId,title,category,description,currentVersion,revision,filename,size,contentType,updatedAt,note,post?,activity?,canManage。版本：number,filename,size,contentType,note,createdAt,uploaderId,sha256。关联：id,title,kind。

## 迁移和验证

文件库独立新增 H2 / MySQL `V46__circle_file_library.sql`，不修改既有迁移。验证包含文件格式与大小、初始上传、分类搜索分页、版本留存/说明/冲突/幂等、关联与跨圈、退圈/归档/屏蔽/私有/回收站权限，以及前端交互、类型检查、构建和后端测试。所有验收使用隔离数据库、文件目录和端口，不发布远程服务。

2026-11-26 最终验收沿用主工作区的迁移编号：V44 足迹、V45 账本查询索引、V46 文件库、V47 首页个性化、V49 新人欢迎页、V50 意见反馈。H2 与 MySQL 目录均无重复版本；空白 MySQL 成功执行 39 条迁移至 V50。早期副本曾临时调整编号，其结果已由本次不改号的验收替代。

| 验证项目 | 最终结果 | 本地证据（相对工作区根目录） |
| --- | --- | --- |
| 后端完整 `verify` | 实际执行 430 项，0 失败、0 错误；另有 415 项条件测试跳过 | `runtime/file-library-validation-20261126/backend-verify-final.log` |
| 文件库 H2 集成测试 | 15 项通过，包含在上述 430 项中 | `runtime/file-library-validation-20261126/backend-final/target/surefire-reports/cn.between.FileLibraryIntegrationTest.txt` |
| 文件库真实 MySQL | 15 项通过，独立容器、`zhijian_test` 专用账号 | `runtime/file-library-validation-20261126/mysql-final.log` |
| 前端全量单元测试 | 52 个测试文件、325 项通过 | `runtime/file-library-validation-20261126/frontend-unit-final.log` |
| 前端类型检查与隔离构建 | 均通过 | `runtime/file-library-validation-20261126/frontend-typecheck-final.log`、`runtime/file-library-validation-20261126/frontend-build-final.log` |
| Chromium 浏览器验收 | 4 项通过，使用最终前后端产物 | `runtime/file-library-validation-20261126/browser-integration-final.log` |

浏览器覆盖实际菜单入口、刷新保留页签、上传与分类、新版更新说明、旧版下载、活动及记录关联、取消关联、移除后最新及历史版本均不可下载，以及 320/390 像素布局和文件库区域的 WCAG A/AA 自动检查。自动检查结果不替代人工可用性验收。

本次临时 MySQL 容器及凭据已清理；网站运行数据库、上传数据和远程服务未变更。验证产物、报告和运行日志保存在 Git 忽略的 `runtime/` 内。

文件库专项实库回归在工作区根目录执行 `node scripts/test-file-library-mysql.mjs`：脚本复制当前后端到隔离目录，复用本机已有 MySQL 镜像，在 `127.0.0.1:13346` 创建临时内存盘数据库，并在结束时清理容器和临时凭据。常规 `scripts/test-mysql.ps1` 也包含 `MySqlFileLibraryTest`。

复跑本次浏览器验收时，在 `frontend/` 目录设置 `FILES_E2E_FRONTEND_DIR=runtime/file-library-validation-20261126/dist-final` 和 `FILES_E2E_BACKEND_DIR=runtime/file-library-validation-20261126/backend-final`，再执行 `node node_modules/@playwright/test/cli.js test --config playwright.file-library.config.ts`；需先生成相应隔离构建产物。
