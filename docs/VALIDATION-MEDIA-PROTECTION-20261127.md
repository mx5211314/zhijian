# 媒体访问保护验收记录 · 2026-11-27

## 结论

媒体访问保护已在本地实现，并完成隔离副本验证。后端完整 `verify` 成功退出，媒体专项、独立临时 MySQL、前端全量单测及暂存构建通过。当前网站产物和既有服务未替换，本记录不代表部署或线上验收。

## 五项保护

| 保护项 | 实现及验证 |
| --- | --- |
| 图片经权限接口读取 | 原图、缩略图每次读取先核对现有权限；缓存命中不绕过成员、记录、补充及屏蔽规则；没有新增用户附件静态直链 |
| 删除、撤权后旧链接失效 | 验证删除记录、删除媒体元数据、移除照片、退圈 / 移除成员及公开分享撤回后的请求；原文件缺失时不返回缓存缩略图；封面还须是当前引用的照片 |
| 隐藏上传文件名 | 继续使用随机 UUID；JSON 不返回原文件名或内部存储键；私有、公开分享和物品照片读取统一返回 `image.jpg` / `image.png` |
| 服务端清除照片元数据 | 普通照片与物品 / 交接照片共用 `ImageSanitizer`，重新绘制像素并编码 JPEG / PNG；验证 EXIF / GPS、XMP、注释及 PNG 文本清除、透明度保留和损坏图片返回 400 |
| 账号每日上传配额 | 默认每账号每日成功上传 100 张，沿用 UTC 自然日，即北京时间每天 08:00 重置；跨入口共享计数，删除不退还，失败及回滚不计入；验证账号隔离、日期隔离、批量拒绝及同账号竞争 |

## 涉及文件

- `backend/src/main/java/cn/between/media/ImageSanitizer.java`：新增服务端图片清理器，按实际编码识别格式，不信任文件名、MIME 或浏览器预处理。
- `backend/src/main/java/cn/between/media/MediaService.java`：复用清理器，保留账号锁与数据库配额，细分每日 / 待发布数量提示，为上传 I/O 异常设置回滚，并核对当前圈子封面引用；保留文件内其他任务的既有改动。
- `backend/src/main/java/cn/between/media/MediaController.java`、`backend/src/main/java/cn/between/publication/PublicPostController.java`：增加通用响应文件名，保留既有鉴权和缓存限制。
- `backend/src/main/java/cn/between/shareditem/SharedItemPhotos.java`：物品及交接照片复用同一清理器。
- `backend/src/main/java/cn/between/shareditem/SharedItemController.java`：缺失文件明确返回 404，并使用通用响应文件名。
- `backend/src/main/java/cn/between/media/UploadLimits.java`：修正配额机制的说明注释，默认上限不变。
- `backend/src/test/java/cn/between/MediaProtectionFixtures.java`、`ImageSanitizerTest.java`、`MediaAccessProtectionIntegrationTest.java`、`MediaUploadTransactionIntegrationTest.java`：图片元数据样本及保护 / 事务测试。
- `backend/src/test/java/cn/between/MySqlMediaAccessProtectionTest.java`、`MySqlMediaUploadTransactionTest.java`：在真实 MySQL 上复用相同断言。
- `scripts/test-media-protection-mysql.mjs`：复制源码到独立目录，动态分配本机端口，启动一次性 MySQL 并在结束后停止、自动移除。
- `docs/MEDIA-ACCESS-PROTECTION.md`：设计、兼容接口、配额口径及适用边界。

上表按本次改动点说明，不将并行任务已存在的共享物品、缩略图等整套功能归为本次新增。

## 验证结果

| 验证 | 结果 |
| --- | --- |
| 后端完整 `verify` | 135 个测试套件，共 1338 项；707 项通过、631 项按条件跳过，0 失败、0 错误；进程退出码 0，生成隔离副本 JAR |
| `ImageSanitizerTest` | 3 项通过 |
| `MediaAccessProtectionIntegrationTest` | 16 项通过 |
| `MediaUploadTransactionIntegrationTest` | 2 项通过 |
| `ImageDeliveryIntegrationTest` | 7 项通过，含缩略图权限和原文件缺失校验 |
| 独立临时 MySQL | 44 项通过、0 跳过；媒体保护 16 项、上传事务 2 项、运行准备 8 项、共享物品 18 项 |
| 前端媒体相关单测 | 3 个文件、17 项通过 |
| 前端全量单测 | 96 个文件、615 项通过 |
| 前端暂存构建 | 类型检查、Vite 构建及产物校验通过，使用 `--stage-only`，未替换网站 |

后端完整回归中的跳过项不计为通过；本次 MySQL 仅运行表内列出的 44 项，不能据此声称所有 MySQL 专项通过。

### 隔离副本与并行修改

完整回归在 `runtime/media-protection-validation-20261127/backend-1795748921393` 执行，MySQL 使用另一份独立源码副本。开发数据库和历史 Flyway 迁移没有被测试脚本清空或修复。

首轮完整回归遇到两份旧测试：迁移测试升级到了最新版本却固定预期为 67；权限矩阵的合法对照使用了无效封面 `sea`。工作区的并行任务已更新这两份测试，经检查后仅同步 `MemoryVoiceMemoMigrationTest.java` 与 `PermissionMatrixIntegrationTest.java` 到隔离副本，再运行完整 `verify`。复跑两份测试均通过，权限矩阵为 20 项。前端首次全量测试的 DOM 替身问题同样在工作区更新后复跑通过。

未把运行中的其他并行改动反复同步到副本。验收时确认本次 7 个媒体生产文件与已验证副本逐字节一致，校验信息保存在忽略目录下的 `runtime/media-protection-validation-20261127/media-source-manifest.json`。独立副本的全量成功不等同于此后并行变化后的整个工作区或线上版本已验证。

### 复验入口与本地证据

```powershell
# 对确定的隔离后端副本运行完整回归，使用 Java 21，并清除外部数据库及邮件环境配置。
backend/mvnw.cmd -B -q -f <snapshot>/pom.xml verify

# 使用现有本地 MySQL 镜像启动一次性数据库；不写入开发库。
node scripts/test-media-protection-mysql.mjs

# 在 frontend 目录运行全量单测和暂存构建。
node node_modules/vitest/vitest.mjs run --maxWorkers=2
npm run build -- --stage-only
```

证据保存在已忽略的 `runtime/media-protection-validation-20261127/`，包括 `backend-verify-rerun.log`、`mysql-tests.log`、`frontend-tests-rerun.log`、`frontend-media-tests.log`、`frontend-build.log` 和副本中的 Surefire XML。日志、数据库、上传文件及临时凭据不加入提交。临时 MySQL 已停止并自动移除。

### 独立服务真实 HTTP 复验（2026-11-27）

为补足服务层 / MockMvc 之外的请求链路验证，另以现有隔离验证 JAR 启动独立服务，使用独立 H2 内存库、专用临时账号和独立上传目录；清除了启动进程继承的数据库、邮件及应用配置环境变量。未访问或修改开发 MySQL，也未触碰既有服务或网站。

| HTTP 流程 | 结果 |
| --- | --- |
| 上传含唯一标记 PNG tEXt 的图片后读取 | 标记及 Comment 元数据已从重新编码结果消失；上传响应不含输入文件名、标记或存储键；下载文件名为 image.png，带 no-store |
| 管理员移除临时成员后读取其圈内图片旧链接 | 成员期间 200，移除后 404；本流程是管理员移除成员，不代表成员主动退圈 |
| 删除临时记录后读取图片旧链接 | 删除前 200，删除后 404 |
| 匿名读取公开图片并撤回分享 | 撤回前 200，撤回后 404 |
| 新临时账号实际上传默认配额边界 | 前 100 次均成功，第 101 次返回 429 / UPLOAD_QUOTA |

独立服务已停止，专用上传目录中的 104 个临时文件（8,736 字节）已清理；H2 数据随进程结束销毁。结果摘要保存在忽略目录下的 runtime/media-protection-validation-20261127/http-recheck/media-http-recheck-results.json。本轮 PNG HTTP 样本只直接证明了注入文本块清除；EXIF / GPS、XMP、JPEG、缩略图以及失败回滚等范围仍以本记录前述专项和 MySQL 测试为证，不把本轮样本扩大解释。该真实 HTTP 复验属于本机隔离验证，不代表开发现用服务、线上或物理设备验收。

## 适用边界

- 本次没有部署、重启既有服务或替换当前网站；现有运行实例仍使用其启动时的代码。
- 本次没有批量重编码或审计历史图片，不能将新上传样本的结果当作历史目录全部安全的证明。
- 删除 / 撤权使后续请求失效；已被用户下载或已显示在设备上的副本无法远程收回。
- 站点公开装饰图、用户主动命名的文件库文档不在本次照片文件名保护范围内。
- 本次使用服务层和真实 HTTP 集成断言验证媒体链路，未另行开展物理设备或线上浏览器验收。
