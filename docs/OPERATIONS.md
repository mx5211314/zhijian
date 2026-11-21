# 运行与上线边界

最新朋友内测版的部署、随机配置生成、健康检查、备份、空环境恢复与孤立文件维护以 docs/RELEASE-RUNBOOK.md 为准。下文 MySQL 初始接入描述保留历史背景；当前生产已分离应用和迁移账号，首版使用持久化私有图片卷，不以接入云对象存储作为内测阻塞项。

## 开发模式
- Windows 双击“启动网站.bat”按用户已有域名配置启动：当前 MySQL API 18082、构建后的前端入口 3000、既有 LoliaFRP 隧道，然后检查并打开 http://xin521.zh.kg/。失败保留错误窗口。-NoBrowser 仅跳过打开浏览器；-LocalOnly 明确只启动本地预览；保留 -Database / -SkipBuild 参数。
- Java 21；Node.js 22.12+ 或 24 LTS。
- 前端 5173，后端 18082，避免干扰其他工具启动的旧 H2 进程和常用的 8080 端口。
- 默认启动会优先读取本地 MySQL 配置并连接 zhijian_db，图片仍使用本地私有上传目录；显式 -Database h2 才使用旧 demo 模式。
- demo 首次进入非公开页面会自动登录示例账号；访问邀请 / 登录页不自动代入账号。
- demo 账号统一密码 Between2026!，严禁用于公网或放真实私密数据。
- demo 仅监听 127.0.0.1，不能把 localhost 邀请链接发给朋友当作上线链接。
- 根目录的 start-website.ps1 调用 scripts/start-dev.ps1 后，再调用 scripts/start-tunnel.ps1 恢复用户既有域名入口。3000 只提供 frontend/dist 与 API 代理，后端固定使用当前 18082，不再启动旧 18080 demo。隧道复用 tunnel-client/frpc.toml，不更改域名、远端隧道或凭据；启动前拒绝把 demo 自动登录环境暴露到域名。
- 停止网站入口先停止归属于本项目的前端域名入口与 frpc，再停止本地服务；不会停止其他项目或共享 MySQL。隧道配置和凭据文件保留本机，不进入源码包。
- 审核员名单默认留空。启用审核时，在启动环境将 `BETWEEN_MODERATOR_IDS` 设为逗号分隔的现有用户 ID 后重启应用。审核员只处理自己仍有权访问的圈子中的举报。

## MySQL 路径
1. 安装 Docker 和 Docker Compose。
2. node scripts/create-release-env.mjs 生成本地 .env，自动填写不同随机密码，不回显凭据。
3. docker compose --env-file .env -p between-prod up --build -d --wait。
4. 正式运行通过外层 HTTPS 入口访问；本机 HTTP 演练需明确设置 SESSION_COOKIE_SECURE=false。使用 BOOTSTRAP_USERNAME 和 BOOTSTRAP_PASSWORD 登录。
5. 这个模式使用 prod 配置，不生成示例内容；首次建立圈主账号后，其他人凭邀请注册。
6. 首次初始化完成后移除 BOOTSTRAP_PASSWORD 环境配置；现有用户不会被覆盖。

2026-11-20 本地开发复用 Docker 中的 MySQL 8.4，新建 zhijian_db 和 zhijian_test_db。2026-11-21 又在两个独立 Compose 实例完成生产镜像、实际 HTTP 流程与备份恢复演练；共享数据库不参与演练，review_db 未操作。

## 数据和备份
- 本地开发数据库位于 backend/data/between-dev.mv.db，媒体位于 backend/data/uploads。
- 当前主数据保存在 MySQL 的 zhijian_db；上述 H2 文件作为切换前的只读来源和回退依据保留，之后两者不会自动同步。
- H2 文件备份要先停止后端，再同时备份数据库文件和上传目录；不要直接复制运行中的数据库文件。
- MySQL 部署使用 mysql-data 和 media-data 卷。备份两者，定期恢复到独立环境验证。
- Flyway 迁移一旦执行，只能追加新版本，不能编辑旧迁移。
- 已删除内容的图片元数据会级联删除，本地文件待离线清理；未发布上传也需定期清理。上线前实现对象存储生命周期策略。

## 公网上线前必须补齐
- TLS 证书、可信反向代理、Secure Cookie、实际域名和适用备案。
- 确定账号支持流程；当前已实现登录防爆破、恢复码找回、请求编号和上传配额，未接入邮件 / 短信验证码。
- 安排备份频率和保管位置；单实例私有卷、备份恢复工具和孤立文件清理已经演练，规模变化时再接入 COS / OSS / S3。
- 审核人员安排、举报处理流程和隐私政策。
- 隐私影响评估：转公开不改变历史私密内容，涉及朋友照片必须有合法授权。

当前选择 Session 单实例。重启后会要求重新登录；业务内容不会丢失。多实例时接入 Spring Session + Redis，不能依赖负载均衡碰运气。
