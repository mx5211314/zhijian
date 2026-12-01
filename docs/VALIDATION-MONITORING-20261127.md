# 运行监控验收记录

日期：2026-11-27。设计和接口见 [MONITORING.md](MONITORING.md)。六项监控已完成代码接入和隔离验证；本记录不代表当前运行网站已经更新。

## 六项指标

| 指标 | 实现 |
| --- | --- |
| API 响应时间 | 最近 15 分钟滚动聚合请求数、5xx 数、平均 / 最大耗时和直方图 P95 上界；仅按服务器路由模板分类 |
| 图片上传失败率 | 成功与失败均计入分母；普通图片包括安全链拒绝；物品登记、编辑和交接按是否实际携带照片计数 |
| 邮件发送失败率 | 验证码及通知邮件统计 SMTP 结果；验证码队列拒绝计失败，禁用、无收件人和过期任务不计入 |
| 登录失败率 | 登录完成请求作分母，错误密码、参数、CSRF、鉴权和限流拒绝均可观测 |
| 前端资源加载失败率 | 独立脚本先于 Vue 入口安装监听，成功 / 失败批量上报，只传类别和次数 |
| 数据库连接池 | 当前 Hikari 活跃、空闲、总连接、上限、等待线程及使用率 |

页面位于「站点管理 → 运维面板 → 运行监控」，每 15 秒读取；无样本显示“暂无样本”。临时读取失败保留并标记上次采样，401 / 403 清空数据并停止轮询。

## 改动文件

- `backend/src/main/java/cn/between/monitoring/MonitoringMetrics.java`：有界内存窗口、失败率分母、直方图、路由数量上限及线程安全聚合。
- `backend/src/main/java/cn/between/monitoring/MonitoringFilter.java`：在安全链外计时，包含鉴权 / CSRF 拒绝和未处理异常。
- `backend/src/main/java/cn/between/monitoring/MonitoringUploadObserver.java`：解包 multipart 请求，识别物品照片，避免把纯资料修改计成上传。
- `backend/src/main/java/cn/between/monitoring/MonitoringController.java`：站长读取、禁止缓存、匿名资源上报的参数校验和批次限流。
- `backend/src/main/java/cn/between/config/SecurityConfig.java`、`backend/src/main/java/cn/between/operations/OperationsGate.java`：资源上报允许匿名，保留 CSRF，维护时也可接收采样。
- `backend/src/main/java/cn/between/auth/VerificationMailer.java`、`backend/src/main/java/cn/between/notification/NotificationMailSender.java`：在现有投递逻辑记录结果。
- `frontend/src/components/MonitoringPanel.vue`、`frontend/src/lib/monitoring.ts`、`frontend/src/views/AdminOperationsView.vue`：六项监控及读取状态。
- `frontend/public/monitoring.js`、`frontend/index.html`、`frontend/pwa-plugin.ts`：入口前安装资源监听，并纳入应用外壳缓存。
- `frontend/src/components/AccountDevices.test.ts`：现有测试手动调用组件 setup 时显式传入可选 preview 参数，修复并行组件变更造成的类型检查问题。
- 新增监控后端测试、前端格式化 / 资源监听单测、`frontend/tests/monitoring.spec.ts` 及独立 Playwright 配置 / 启动脚本；默认 E2E 排除需要独立服务的监控用例。

## 验证结果

| 验证 | 结果与范围 |
| --- | --- |
| 隔离后端完整 verify | 成功退出；1364 项中 720 项执行通过，644 项因环境条件跳过，0 失败 / 错误。完整运行先于最后的物品照片和禁止缓存补丁 |
| 最后补丁定向 verify | 44 项全部通过，覆盖 MonitoringIntegrationTest、MonitoringMetricsTest、MonitoringMailTest、MonitoringFilterTest、OperationsIntegrationTest、ApiIntegrationTest |
| 格式化后的邮件与窗口测试 | 6 项全部通过；确保工作区最终测试文件与验证副本一致 |
| 前端全量单测 | 100 个文件、628 项全部通过 |
| 前端构建 | vue-tsc 与 Vite 均通过；执行 stage-only，未替换 frontend/dist |
| 最终 Chrome 浏览器验收 | 4 组全部通过；真实 H2 服务、真实接口和 Hikari 读数；耗时约 1 分钟 |

浏览器覆盖：

1. 六项卡片及登录 / 上传失败样本；前端资源自动上报；320、390、430、1440px 无横向溢出，刷新按钮高度至少 44px，面板 WCAG 2 A / AA 自动检查无违规。
2. 接口返回 500 保留旧采样并标记；返回 403 清空读数、禁用刷新、停止轮询。
3. 主动阻断 `/src/main.ts`，Vue 无法启动时仍上报脚本失败；请求正文不含原始 URL。
4. 匿名读取监控为 401，匿名上报无 CSRF 为 403，有效 CSRF 为 204。

后端另核对：非站长 403、权限撤销后拒绝、未知路径与查询参数不进入指标、无样本与窗口过期、并发计数、路由数量上限、SMTP 成功 / 失败 / 队列拒绝、物品无照片不计数与携图拒绝计数。邮件测试使用替身，没有发送真实邮件。

## 可复现命令

前端工作目录为 `frontend`：

```powershell
npm test
npm run typecheck
node ../scripts/build-frontend.mjs --stage-only
node node_modules/@playwright/test/cli.js test --config playwright.monitoring.config.ts
```

浏览器独立启动器从 `MONITORING_E2E_BACKEND_DIR` 读取已完成构建的隔离后端目录；未设置时使用 `runtime/monitoring-backend-path.txt`。需要该目录中的 `target/zhijian-api.jar`，使用 Java 21。服务端口为 18197，前端为 5297；测试结束后由 Playwright 关闭独立服务。

后端在隔离副本运行：

```powershell
./mvnw.cmd -q verify
./mvnw.cmd -q '-Dtest=MonitoringIntegrationTest,MonitoringMetricsTest,MonitoringMailTest,MonitoringFilterTest,OperationsIntegrationTest,ApiIntegrationTest' verify
```

完整后端测试中的 SchemaCommentsMigrationTest 还依赖隔离副本相邻目录的 `docs/schema-dictionary.json`。本次首次完整运行仅因该文件未复制而报错，补齐文件后完整 verify 通过。前端构建期间另一个并行管理面板测试的类型问题已由其所属任务修复，未覆盖该任务的修改。

验证日志和构建产物保留于 Git 忽略的 `runtime/monitoring-validation-20261127/` 与 `runtime/frontend-builds/`，不纳入提交。

## 统计边界

- 指标保存在当前进程内，重启后重新采样，多实例之间不汇总；窗口按 15 秒粒度滚动。
- P95 是直方图上界，API 耗时为后端处理耗时。
- 物品 multipart 在解析或鉴权前被拒绝时无法识别照片，未纳入图片上传分母；普通 `/api/media` 拒绝仍计数。一批物品照片计一次上传操作。
- 前端资源为浏览器自报，排除 API、第三方及 data / blob 资源；HTML 或监控脚本本身无法加载时不能上报。该数据用于趋势排查，不作可信审计。
- SMTP 接受不保证最终到达收件箱；真实邮件供应商交付未在本次验收。
- 本任务未新增数据库迁移，未操作开发 / 生产数据库，未执行 MySQL 专项；上述 644 项跳过不算通过。
- 并行任务继续修改工作区，本次结果只对应已核对的监控实现和验证副本；未远程部署、未重启既有网站服务、未发布本次暂存前端产物。
