# MySQL 实库接入设计

## 隔离范围
- 主库固定为 zhijian_db，测试库固定为 zhijian_test_db。
- 复用本机现有 MySQL 服务，不重启、不重建容器、不修改服务器配置。
- review_db 不参与迁移、查询、测试或清理，不读取其中的业务数据。
- 应用账号 zhijian_app 只有主库的读写权限；迁移账号 zhijian_migrate 只管理主库结构；测试账号 zhijian_test 只操作独立测试库。
- 创建前检查目标库 / 账号是否已存在，发生冲突时停止，不覆盖已有数据库或重设他人账号。
- 启动执行 Flyway 前核对数据库产品、当前库名和登录账号，连错库时拒绝迁移。

## 配置与启动
- mysql profile 用于本机实库，监听 127.0.0.1，关闭示例数据自动创建和示例自动登录。
- 凭据写入被 Git 忽略的 .env.mysql.local，不回显、不进源码。
- start-dev.ps1 检测该配置后默认使用 MySQL；仍可通过 -Database h2 回到旧的本地演示库。
- MySQL 版 API 使用 18082、运行副本使用 runtime/zhijian-api-dev.jar，避免与其他工具启动的 18080 旧进程 / target/between-api-0.1.0.jar 冲突。前端代理已同步，网站入口仍为 5173。
- prod 保留 HTTPS Cookie 设置，mysql 本机 profile 不强行启用 Secure Cookie。

## 数据迁移
- 切换前停止本项目的 H2 后端，备份 H2 文件和上传目录。
- 以只读方式打开原 H2，使用 JDBC 参数化 INSERT，按外键依赖顺序复制全部业务表。
- 仅允许向空的 zhijian_db 写入；整个导入为事务，失败回滚。
- 保留主键、密码散列、成员关系、记录、照片标识、互动与时间；不重新生成示例数据。
- 导入前后逐表核对行数和规范化内容摘要；原 H2 文件与媒体路径保留用于回退。
- MySQL / H2 的 Flyway 基线各自独立，历史 H2 迁移文件不修改。

## 实库验证
- H2 集成测试继续运行；MySQL 集成测试复用同一套接口 / 权限用例，独立测试库、事务回滚。
- 测试账号授权范围检查，确认没有主库或其他业务库的权限。
- 登录、列表、发布、读取照片、接口拒绝越权、后端重启后持久化验证。
- 新建主库和测试库验证，不使用 Flyway clean、DROP DATABASE 或跨库修改。

## 本机使用命令
- 首次准备空库与专用账号：node scripts/setup-local-mysql.mjs。遇到库名 / 账号冲突会停止；初始化中断且未创建账号时可检查后使用 --resume。
- 建表和版本迁移：./scripts/mysql-tool.ps1 -Action prepare。
- 核对授权与 TLS：./scripts/mysql-tool.ps1 -Action permissions。
- 运行实库接口测试：./scripts/test-mysql.ps1。
- 启动网站：./scripts/start-dev.ps1；显式切换 ./scripts/start-dev.ps1 -Database mysql。
- 停止网站：./scripts/stop-dev.ps1，只停止有本项目进程标记的服务。

## 迁移与回退
1. 停止使用 H2 的本项目后端，在 runtime/mysql-migration 下备份 H2 文件与上传目录；不处理其他项目数据库。
2. inspect-source 只读统计源数据；prepare 完成 MySQL 版本迁移。
3. ./scripts/mysql-tool.ps1 -Action migrate -SourcePath <备份目录中的 H2 文件前缀，不含 .mv.db>。
4. ./scripts/mysql-tool.ps1 -Action verify -SourcePath <同一来源>，逐表核对数据摘要。
5. migrate 只接受空主库，不能重复导入或覆盖线上已有内容；本地密码文件不输出、不提交。
6. 如需回退，先停止网站，再运行 start-dev.ps1 -Database h2。原 H2 保留迁移前的内容；切换后新增的 MySQL 内容不会自动回到 H2，需要另行迁移。

数据库凭据保存在 .env.mysql.local，应用使用 DB_USERNAME；结构迁移使用 DB_MIGRATION_USERNAME；测试使用 MYSQL_TEST_USERNAME。连接 MySQL 使用 TLS。Flyway 升级为已通过本项目 MySQL 8.4 测试的 11.20.3。

## 2026-11-23 增量结构与实测

- V14：单次邀请及消费人；历史已使用链接作废，成员与使用记录保留。
- V15：nullable 已验证邮箱、验证时间和一次性挑战表；旧账号不会自动绑定邮箱。
- V16：私有个人封面与焦点字段、独占媒体引用，不复用头像 / 帖子 / 草稿 / 圈封面。
- V17：新增 circle_activity 与 activity_rsvp，幂等创建、编辑版本和当前成员报名关系；不改原有表数据或通知互动语义。活动时间用 UTC DATETIME(6)，前端按北京时间输入 / 展示。
- 当前本机 zhijian_db 已从 V14 迁移到 V16。更新前备份库与图片并验证归档 SHA-256，更新后逐表比对原 18 张业务表原字段指纹和 7 个私有图片文件，均保持一致；只新增结构，不覆盖用户原数据。
- 测试固定使用 zhijian_test_db，133 项真实 MySQL 测试通过（含邮箱验证码、封面权限、时间轴与单次邀请）；真实 SMTP 始终关闭。失败过的空 SMTP_PORT 环境绑定已通过安全默认端口与可空属性修复并补回归，不使用 Flyway repair 或 clean 绕过。
- 随后圈内活动版本 V17 已于 2026-11-23 14:57（北京时间）更新到本机 zhijian_db；冻结备份实际为 V16，旧 19 张业务表全部字段摘要、7 个图片和 5 个配置未变。新增两表无演示数据，活动 19 项 MySQL 权限 / 日期 / 分页及 5 项并发测试全过，独立 MySQL 全套更新为 157 项全部通过。证据与快照说明见 docs/CIRCLE-ACTIVITIES.md。

MySQL 基线的圈子外键采用 RESTRICT。主库与隔离测试库现已执行 V1–V12。V11 增加日上传累计，V12 新增私密圈自定义封面、显示位置及主题；旧迁移保持不变。迁移前完整备份业务库和私有图片，快照位于本地忽略目录，不进入源码版本库。

## 2026-11-20 本机迁移结果
- 已从原 H2 离线快照导入 11 张业务表，逐表行数和内容摘要完全匹配。
- 快照备份目录为 runtime/mysql-migration/20261120-104434，保留原 H2 文件和上传内容。
- 原账号密码未重置，登录、照片、评论和补充数据保留。当前 mysql 模式需要登录，不再自动使用示例账号。
- 验证新增记录在后端重启后仍保留，验证结束后已清理该临时记录。
- 测试和主库严格分离；没有对 review_db 进行业务查询、结构变更、迁移或测试。
