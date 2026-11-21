# 之间 · Between Us

一个从熟人圈子开始的共同记录与分享网站。圈子完全自定义，不按小学 / 高中 / 工作等阶段写死。

当前交付为朋友内测候选版 RC2：生产镜像、真实 HTTP 流程、账号权限与备份恢复已在独立容器演练；圈子已支持私密自定义封面、位置和主题，HTTP 复制邀请、分享和恢复码均有兼容回退。部署步骤见 docs/RELEASE-RUNBOOK.md；验收与仍需配置的域名 / TLS / 审核安排见 docs/RELEASE-CANDIDATE.md。

更新：圈子可以上传私密自定义封面、选择照片焦点和色彩主题；HTTP 下复制邀请、分享链接和恢复码也有弹窗内兼容方案。V12 添加外观字段，见 docs/CIRCLE-PERSONALITY.md。

## 技术栈
- Vue 3 + TypeScript + Tailwind CSS + Vite + Pinia + Vue Router + Axios。
- Java 21 + Spring Boot 3.5 + Spring Security + MyBatis-Plus。
- MySQL 8.4 + Flyway；本机已接入独立数据库 zhijian_db，H2 文件库保留用于回退和快速测试。
- JUnit / MockMvc、Vitest、Playwright。

## 已实现的开发版
- 直接注册个人账号、Session 登录、CSRF 防护；朋友邀请可选，用于加入指定圈子。
- 首页内容流、关键词搜索、自定义圈子、圈主邀请与撤销、成员移除 / 退出。
- 圈子公告、管理员、圈主转让、邀请记录、归档与恢复。
- 图文日常、共同回忆、发生日期、地点、外链、JPG / PNG 图片上传。
- 多人补充文字和照片，评论、喜欢、收藏、通知、个人资料修改。
- 共同记录分层阅读、主图和补充照片大图浏览、上传者标识；圈子相册独立分页，支持从照片回到故事。
- 作者编辑主记录 / 评论 / 补充，并发编辑冲突保护；个人服务端草稿自动保存、照片续传、恢复和发布。
- 账号改密、退出所有会话、一次性恢复码找回；首次注册后可从个人空间开始记录或创建圈子。
- 社区安全底座：双向屏蔽、举报记录、账号限流及需显式配置的圈内审核；被隐藏内容和附件不能通过搜索、通知或直链绕过读取。
- 圈子 / 私密记录 / 附件的服务端权限，移动端适配。
- 主动分享：本人独立日常可先预览并确认，再生成匿名阅读链接；发生时间、地点和外链单独选择，支持撤回、版本失效及公开举报。
- 运行维护：最小健康探针、请求编号、日志路由脱敏、图片并发与账号配额、隐私 / 使用说明、备份恢复和默认只检查的图片清理工具。
- 圈子个性化：创建和编辑时可上传 JPG / PNG 自定义封面，调整画面焦点，选择 4 种主题；照片仍只允许当前成员读取，邀请页不公开圈子照片。
- 跨 HTTP / 弹窗兼容复制：邀请、主动分享和恢复码在现代剪贴板不可用时于当前弹窗内降级复制，失败会明确选中文本且不显示成功。

## 本地启动

Windows 在根目录执行：

```powershell
./scripts/start-dev.ps1
```

脚本会寻找 Java 21、安装前端依赖、构建后端并后台启动，不弹出多个终端窗口。
本机存在 .env.mysql.local 时默认连接 zhijian_db；MySQL 模式关闭示例自动登录。没有账号时打开 http://127.0.0.1:5173/register 自行注册，设置自己的账号密码，无需邀请码；已有账号正常登录。
打开 http://127.0.0.1:5173 。显式使用 H2：./scripts/start-dev.ps1 -Database h2。
根目录的 `启动网站.bat` 是兼容快捷入口，访问地址同样为 `http://127.0.0.1:5173`，不会启动公网隧道。

停止本项目启动的服务：

```powershell
./scripts/stop-dev.ps1
```

手动启动：

```powershell
# 终端一：JAVA_HOME 指向 Java 21
. ./scripts/Import-MySqlEnv.ps1
cd backend
./mvnw.cmd spring-boot:run '-Dspring-boot.run.profiles=mysql'

# 终端二
cd frontend
npm ci
npm run dev
```

Linux / macOS 对应使用 ./mvnw；如果没有可执行权限先 chmod +x mvnw。

示例账号 demo、小林账号 xiaolin、阿宇账号 ayu、小夏账号 xiaoxia、橙子账号 chengzi，开发密码均为 Between2026!。这些仅用于本地测试，生产模式不生成。

## 验证

```powershell
cd backend
./mvnw.cmd verify
cd ../frontend
npm run typecheck
npm test
npm run build
npm run test:e2e
npm audit
```

E2E 使用独立的 5174 / 18081 端口和内存数据库，不修改预览中的数据。需先打包 backend。已安装 Chrome 会被自动发现，否则先 npx playwright install chromium，或设置 PLAYWRIGHT_CHROMIUM_EXECUTABLE。

真实 MySQL 接口 / 权限测试在根目录运行 ./scripts/test-mysql.ps1，固定连接 zhijian_test_db，事务回滚，不使用主库。数据库连接说明、迁移和回退步骤见 docs/MYSQL.md。

## 目录
- frontend：用户端应用、前端测试和 Nginx 镜像。
- backend：业务 API、安全配置、数据库迁移、后端测试。
- docs/PRODUCT.md：整体产品设计、权限和分期。
- docs/ARCHITECTURE.md：技术架构与 API。
- docs/OPERATIONS.md：数据、部署和上线前检查。
- docs/IMAGE-SOURCES.md：开发示例图片来源。
- scripts：开发启动、停止和 E2E 辅助脚本。

## 当前边界
这是能运行、能真实保存数据的第一版开发工程，不是已经部署或完成安全加固的公网社区。
发现与关注、私信、完整审核运营工具、邮件找回和云对象存储仍留到后续阶段。首版使用持久化私有卷，恢复码提供离线找回。公开分享仅限作者明确确认的独立日常，不开放整个私密圈或公开发现流；审核员默认未配置。链接目前使用本机地址，远程服务尚未部署。Compose 镜像与备份恢复已实际演练，正式域名、TLS、运营联系渠道及审核人员仍需在实际上线时配置。分享边界见 docs/PUBLIC-SHARING-DESIGN.md。
