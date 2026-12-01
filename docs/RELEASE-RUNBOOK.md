# 朋友内测版 · 部署与恢复手册

## 版本范围

单实例 Vue / Spring Boot / MySQL，账号、圈子、记录、草稿、相册、主动分享和举报已在同一版本内验收。生产默认邀请注册；发现、关注和私信不属于本次内测范围。图片使用持久化私有卷，不映射为静态公开目录。重启会让旧会话失效，但业务内容保留。

## 首次部署

在完整项目根目录、已安装 Docker Compose 与 Node.js 的机器上执行：

    node scripts/create-release-env.mjs
    docker compose --env-file .env -p between-prod build
    docker compose --env-file .env -p between-prod up -d --wait --wait-timeout 180

环境文件只在本地保存随机密码及 32 字节随机的账号安全加密密钥，已存在时拒绝覆盖。首次登录账号 owner，初始密码从本机 .env 的 BOOTSTRAP_PASSWORD 读取，不要将文件发送到聊天或上传。首次登录后生成恢复码；已有用户不会被初始化脚本覆盖。数据库应用账号仅 DML，Flyway 单独使用迁移账号。

生产 Cookie 默认 Secure，需要外层 HTTPS 代理。Compose 只在 127.0.0.1:8088 发布前端端口，不向宿主发布数据库与 API。仅做本机 HTTP 演练时，明确将 SESSION_COOKIE_SECURE 改为 false；正式使用 HTTPS 时恢复 true。域名、TLS 与实际访问入口不由本脚本自动配置。

若默认镜像地址无法下载，可在环境文件中显式配置 MAVEN_IMAGE、JAVA_IMAGE、NODE_IMAGE、NGINX_IMAGE、MYSQL_IMAGE 和 ARCHIVE_IMAGE。不要修改共享 Docker 服务的镜像源或重启其他项目。此次演练使用 public.ecr.aws/docker/library/ 下同名基础镜像；实际构建版本记录在镜像摘要与本地构建日志中。

## 上线前人工配置

- 确定实际域名、HTTPS 终止位置和网络访问范围；外层代理必须覆盖客户端自报的转发头。当前内层 Nginx 会覆盖 X-Forwarded-For。需要准确客户 IP 时，由维护者按实际代理地址配置可信 real_ip 来源，不能信任任意外部地址。
- 将 BETWEEN_MODERATOR_IDS 设置为实际审核账号 ID，并安排举报处理；默认空名单，不自动给普通账号提权。
- 在隐私说明和使用约定中补齐实际运营主体、联系渠道与数据保留安排。当前文字是朋友内测说明，不代表已完成公开运营的制度准备。
- 保留重要内容原件，安排备份频率与异地保管方式；备份包含账号散列、私密记录和照片，应当按私密数据处理。

## 检查运行

    docker compose --env-file .env -p between-prod ps

GET /api/health/live 只判断进程；GET /api/health/ready 检查数据库连接和私有目录是否可用。匿名探针只返回 status，不回传路径、账号或异常。故障响应有 X-Request-ID 和 requestId，按编号关联后端日志。不要在排查时回传完整数据库配置、Cookie 或恢复码。

每个容器日志最多保留 3 份、每份 10 MiB。后端以普通用户运行、根文件系统只读、临时目录和上传卷单独可写。默认单图 8 MiB / 2500 万像素，每次最多 6 张；同时解码 1 张，每账号总量 512 MiB、每日 100 张、未发布 100 张。日用量按 UTC 累计，删图不重置。需要调整配额时使用 between.upload 配置，不改数据库限额数据来绕开限制。

## 备份

    node scripts/release-backup.mjs --project between-prod --env-file .env

默认在 runtime/backups 下新建目录，也可用 --output 指定新目录。工具先核对 Compose 项目标签，然后停止本栈后端，使数据库和图片处于同一写入边界；导出完成或失败后恢复原本运行的后端。短暂维护期间前端 API 会不可用。

备份包括 database.sql.gz、media.tar.gz 和 manifest.json；清单记录迁移版本、大小与 SHA-256，不保存明文环境密码，也不包含 `.env`。请使用不与备份目录放在一起的安全存储，单独备份 `.env`，特别是 `BETWEEN_SECURITY_ENCRYPTION_KEY`。恢复账号安全数据需要原加密密钥；若密钥遗失，已保存的验证器密钥将无法解密。不要手动修改备份文件。导出用迁移账号只操作 zhijian_db，不读取其他实例或其他库。

## 恢复到新环境

恢复项目名称必须以 between-restore- 开头，数据库与图片卷必须为空。工具不会覆盖原部署，也不会自动删除任何已有库。

    node scripts/create-release-env.mjs runtime/restore.env
    docker compose --env-file runtime/restore.env -p between-restore-new build
    docker compose --env-file runtime/restore.env -p between-restore-new up -d --wait database
    node scripts/release-restore.mjs --project between-restore-new --env-file runtime/restore.env --backup runtime/backups/备份目录
    docker compose --env-file runtime/restore.env -p between-restore-new up -d --wait

先为恢复环境设置不同的 HTTP_PORT，避免端口冲突；构建时使用与备份相同或兼容的版本。恢复先检查清单校验值，再拒绝路径穿越、链接和非图片归档条目，最后导入数据库及图片并校对迁移版本。恢复后沿用备份中原账号密码，新的 BOOTSTRAP_PASSWORD 不会改写已恢复账号。确认旧记录、图片和新上传均正常后，再安排实际入口切换。

若恢复失败，保留失败环境用于排查，使用另一空环境重试。不要直接清空原部署重试。

## 孤立图片清理

    node scripts/release-media-clean.mjs --project between-prod --env-file .env

默认只报告候选数量。只有加 --apply 才删除。与备份一样会短暂停止后端；先清理超过 7 天且不属于任何记录或草稿的暂存元数据，再处理超过 7 天、文件名合法、无有效元数据引用的普通文件。属于草稿或已发布记录的照片均保留，日用量累计不会因清理重置。先保留备份再执行维护。

## 本机演练

    node scripts/release-smoke.mjs

使用 between-rc-check 与 between-restore-check-时间戳 两个独立项目、18088 / 18089 端口和各自的数据卷。演练生产邀请制、账号权限、真实上传 / 分享、重启持久化、孤立图片检查与删除、备份恢复、图片哈希以及恢复后再次上传；拒绝覆盖非空数据库。归档工具挂卷设置 nocopy，避免工具镜像自带目录污染新图片卷。结束后停止两个测试项目，卷与备份保留。不会停止现有 mysql / redis，也不会使用 review_db。

本地交付的预览仍使用 5173 / 18082，主库 zhijian_db 与隔离测试库 zhijian_test_db 独立于演练容器。

## 源码交付包

    node scripts/package-release.mjs

在 runtime/rc/package 生成源码归档与 SHA256SUMS。采用明确的文件白名单，检查不含实际环境文件、上传文件、数据库、运行日志、node_modules、target 或 dist。交付包可以在新机器上按本文重新构建；实际业务备份应单独保管，不混进源码归档。
