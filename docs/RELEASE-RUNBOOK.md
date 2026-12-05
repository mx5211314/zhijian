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

### Maven 依赖下载慢

后端 Docker 构建通过 `backend/maven-settings.xml` 使用阿里云 Maven 公共仓库，并通过 BuildKit 缓存挂载复用 `/root/.m2/repository`；预下载与打包共用缓存。中断后重新构建可以复用已写入该缓存的依赖，实际速度仍取决于构建服务器到仓库的网络。此配置只作用于后端构建，不修改 Docker 服务或运行中的应用。

更新已有服务器时，将 `backend/Dockerfile` 和 `backend/maven-settings.xml` 上传到服务器项目的 `backend/` 目录，保留已固定 Jackson 版本的 `backend/pom.xml`。在服务器项目根目录执行 `sudo docker compose --progress=plain build backend`。若之前使用过 `--env-file`、`-p` 或 `-f`，沿用原参数。不要添加 `--no-cache`，也不要清理构建缓存。此命令只构建镜像，不启动或重启服务。

关闭本机代理通常不会改变服务器的 Maven 下载路径；如需临时清除服务器当前终端的代理变量，可执行 `unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy`。这不会修改 Docker 守护进程的代理配置。

### 前端构建报 JavaScript heap out of memory

2026-12-05 的 2GB 服务器更新在前端构建时触及 Node 约 960MB 的默认堆上限，日志包含 `FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory` 和退出码 134。后端镜像已构建成功，更新脚本恢复了旧镜像标签，尚未切换网站。

前端 Docker 构建为类型检查和 Vite 打包分别设置 1536MiB 的 Node 老生代堆上限；可通过构建参数 `NODE_BUILD_HEAP_MB` 调整。该参数仅用于构建阶段，不给运行中的 Nginx 设置 Node 参数。两步分开执行，以便从日志区分失败阶段，并复用已通过的类型检查缓存。2GB 主机仍需给系统和运行中的服务预留内存，已有交换空间可以协助构建，不应直接把堆设为全部物理内存。

`scripts/update-website.py` 按后端、前端顺序分别构建，避免两项构建同时占用资源。任一步失败都在暂停后端和备份业务数据前恢复旧镜像标签；只有两项构建通过才继续备份、切换及健康检查。服务器重试必须同时使用修复后的 `frontend/Dockerfile` 和更新脚本，重新生成源码更新包；不要直接重跑旧更新包。

本次验证：更新脚本 8 项回归通过，覆盖后端构建失败、前端构建失败、备份失败、切换失败及成功路径。与服务器同一摘要的 Node 24 Alpine 镜像完成 Docker 构建；随后在 2GiB 内存、3GiB 内存与交换空间合计上限、2 CPU 的独立容器内，以 1536MiB 堆上限强制重跑完整类型检查和 Vite 打包，均通过，cgroup 记录峰值 1316605952 字节（约 1.23GiB）。1422 文件更新包已校验包含新 Dockerfile 及更新脚本；证据保留在本机 `runtime/frontend-heap-fix-*.log`。实际服务器仍需执行更新并通过健康检查。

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

## 将本机快照迁移到初始云端

`scripts/restore-local-snapshot.py` 用于将 `backup-local-mysql.mjs` 生成的本机快照迁移到已经部署、尚无圈子和记录的 Linux Compose 环境。它不合并两边业务数据。执行前需要把快照与脚本分别通过 SSH 传到服务器。在 Windows 项目根目录执行下面的命令，先将 SSH 目标替换为实际用户和地址：

    $target = '用户名@服务器地址'
    scp scripts/restore-local-snapshot.py "$($target):~/"
    scp -r runtime/local-snapshots/2026-12-03T10-13-13.338Z-v12 "$($target):~/"

然后在 Ubuntu 执行：

    sudo python3 ~/restore-local-snapshot.py --app-dir ~/between/app --backup ~/2026-12-03T10-13-13.338Z-v12

项目路径和 Compose 项目名必须与现有站点一致；项目名默认为 `app`，其他名称用 `--project 实际名称` 指定。首次初始化新 MySQL 可能需要数分钟，每次容器健康等待上限为 10 分钟。工具只在私有工作目录内复制并设置初始化脚本权限，不修改现有初始化文件。

工具检查快照 SHA-256、归档路径、实际容器项目标签、Compose 配置和数据库版本，拒绝有圈子或记录的云端，以及含待迁移高级认证凭据的快照。短暂停止后端后，先保存云端数据库及完整上传卷，再将快照导入全新的数据库卷与上传卷；逐表校对数量，并核对每个文件的哈希及数据库中的媒体引用。原卷保留，不执行原库清空或卷删除。

恢复成功后，工具通过附加 Compose 文件切换原站点的数据卷，核对健康状态，并在服务器 `.env` 中更新 `COMPOSE_FILE`，让后续默认 Compose 命令沿用新卷。原有配置文件、镜像、端口及 HTTPS 隧道继续使用；切换失败时尝试自动恢复原配置和原卷。云端备份、原 `.env` 私有副本及状态清单位于服务器项目 `runtime/cloud-imports/`，权限仅供维护者访问，禁止提交或发送到聊天。

可加 `--prepare-only` 只完成备份、恢复及校验，保持原站点使用原卷。`--verify-only` 只校验本机快照，不连接 Docker。迁移完成后使用本机原来的账号密码重新登录；本机 `totp.key` 不在此类快照中，检测到高级认证数据时必须先另行安排密钥与域名迁移。

本地独立 Compose 演练已验证上述 V101 快照的 127 张表、35 个账号、23 个圈子、25 条记录和 30 个上传文件；逐表行数、迁移历史、文件哈希与媒体引用均一致。演练在数据库已切换、后端容器被删除时注入故障，确认原 `.env`、原数据卷、原业务数据和站点健康状态恢复；随后完整切换成功，默认 Compose 配置使用新卷，原卷在切换后保留。结果见本机 `runtime/cloud-restore-integration-result.json`，其中 `passed` 和 `cleanupComplete` 均为 `true`；演练结束后已清理测试站点及其数据库、上传卷和网络。此结果仅证明本地流程，服务器上仍需按实际目录、项目名和版本执行并验收。

脚本回归检查使用 `python3 -B -m unittest discover -s scripts/tests -p test_restore_local_snapshot.py -v`，覆盖 SQL 元组计数、原子配置替换失败，以及配置写入前后失败时先恢复原 `.env` 再回退容器；Windows 与 Linux 均通过。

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

前端构建需要同时交付 `frontend/deploy/`（Nginx 配置与静态资源保留脚本）及 `frontend/prepare-ocr-assets.mjs`（安装依赖时准备本站 OCR 资源）。若构建报 `COPY deploy/20-retain-assets.sh ... not found`，先将缺失文件补传到服务器项目的 `frontend/deploy/`，确认文件存在后重新构建前端；不要删除 Dockerfile 中对应的复制与执行步骤。

`frontend/vite.config.ts` 还依赖 `frontend/pwa-plugin.ts`，后者在构建时读取 `frontend/pwa-worker.js`；交付包必须同时包含这两个文件。`tsconfig.json` 明确列出的 Playwright 配置及 `start-tunnel-server.mjs` 引用的 `tunnel-proxy.mjs` 也需保留。遇到连续缺文件时，先核对完整交付清单，并在独立目录解压原包、补齐文件后运行前端类型检查和 Vite 构建，不以本机源码目录构建通过代替交付包验证。

管理页面还在构建时导入 `docs/announcement-history.json`。前端 Docker 构建因此使用项目根目录作为 context，并通过 `frontend/Dockerfile.dockerignore` 的白名单只发送前端构建文件和这份公告清单，排除实际环境文件、数据库、上传和运行日志。已有服务器可使用附加文件 `compose.frontend-build.yml`，执行 `sudo docker compose -f compose.yml -f compose.frontend-build.yml --progress=plain build frontend`，无需覆盖服务器原有 `compose.yml`。该附加文件只修改前端构建范围，不启动或重启服务。
