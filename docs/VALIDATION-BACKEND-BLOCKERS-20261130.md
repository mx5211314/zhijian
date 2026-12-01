# 后端验收阻塞修复记录

日期：2026-11-30（Asia/Shanghai）。

结论：先前报告的三个后端阻塞均已修复。完整后端测试构建成功，已执行的 832 项全部通过；另在一次性 MySQL 容器执行 53 项相关测试，全部通过。测试使用隔离源码与数据库；随后已将验证过的 JAR 应用到本地后端并重启，原开发数据库历史保持有效。

## 根因与改动

| 问题 | 根因与修复 | 保留的验收约束 |
| --- | --- | --- |
| 帮助中心迁移数量断言失败 | 从 V84 到 V88 实际需要执行 V86、V88；测试改为精确断言这两个迁移版本，而非错误地要求只执行一次 | 旧反馈、跟进消息、截图、公告原文及八篇初始帮助文档全部逐项校验，重复启动不得再执行迁移 |
| V100 迁移目标不存在 | 高级安全注释测试的旧版本目标写成不存在的 V100；改从实际存在的 V99 升至 V101，并精确断言只执行 V101 | 字段结构、索引、约束、行数和注释与数据字典一致；未新增虚假的 V100、未改写历史 SQL |
| 未开启胶囊正文出现在导出结果 | 胶囊开启时间按 UTC 无时区值保存，原查询直接比较数据库会话 CURRENT_TIMESTAMP，UTC+8 会提前开放、UTC-7 会延迟开放；改为显式绑定应用 UTC 当前时间 | 未到期正文排除，到期后本人正文可导出，原参与资格、当前圈子成员、屏蔽及附件权限检查保留 |

实现文件为 `backend/src/main/java/cn/between/preservation/AccountArchiveService.java`；测试文件为 `backend/src/test/java/cn/between/HelpCenterMigrationTest.java`、`backend/src/test/java/cn/between/SchemaCommentsMigrationTest.java`、`backend/src/test/java/cn/between/PreservationIntegrationTest.java`。设计及接口文档先更新于 `docs/LONG-TERM-PRESERVATION.md`、`docs/HELP-CENTER.md`、`docs/SCHEMA-COMMENTS.md`。HTTP 路径、请求与响应格式不变。

新增的参数化回归在同一事务连接分别设置数据库会话为 UTC+8、UTC、UTC-7，并在 finally 中恢复原时区，避免污染连接池。每个时区均核对：UTC 当前时间之后一小时的胶囊正文不能导出，UTC 当前时间之前一分钟的正文允许本人导出；胶囊详情与导出结果一致。在旧实现上先运行此测试，UTC+8 未到期泄露和 UTC-7 到期缺失均出现失败，UTC 正常；修复后同样断言在 H2 与 MySQL 全部通过。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| 原问题复现 | 新隔离目录的原实现，19 项中失败 2、错误 1、按环境跳过 2，与旧报告一致 |
| 先补测试的红灯验证 | 修正迁移测试并加入时区测试、尚未改导出实现时，8 项中失败 2、错误 0、跳过 2；准确复现时区两侧错误 |
| 相关六个测试类 | 40 项，37 项执行通过、3 项 MySQL 环境条件跳过；失败 0、错误 0 |
| 后端完整套件 | 168 个测试类、1559 项，执行通过 832、跳过 727，失败 0、错误 0，BUILD SUCCESS |
| MySQL 帮助中心升级 | 1 项通过，V84 → V86 → V88，原数据保留 |
| MySQL 长期保存升级 | 1 项通过，旧账号与原文保留 |
| MySQL 导出、并发、帮助、反馈、公告及数据库防护 | 51 项通过，无跳过，包含三种数据库会话时区的导出回归 |
| 后端 JAR 打包 | 成功，使用已完成测试的同一份隔离源码 |
| 前端构建 | TypeScript 与生产构建成功，仅生成暂存构建 |
| 源码一致性 | 隔离后端 src 与当前工作区逐文件 SHA-256 无差异 |
| 本地修复应用 | 19:20 重启 18082，运行 JAR 与已验收 JAR 的 SHA-256 一致；18082 与 3000 API 代理就绪均为 200 |

完整套件的 727 项跳过原因均为未启用 BETWEEN_MYSQL_TEST，不能把它们算作通过。本次额外用专用账号和临时容器执行相关的 53 项 MySQL 验证，不代表全部 MySQL 测试都已执行。容器与临时凭据已自动清理。没有使用 clean 或 repair，更未操作原有 V35/V44 历史异常测试库。

## 证据与复验

本轮隔离目录：`runtime/backend-blockers-20261130-1796036493731/`；产物及日志处于 Git 忽略目录，不能提交。

- `baseline.log`：原三项失败复现。
- `timezone-red.log`：新时区测试对旧实现的失败。
- `targeted.log`、`targeted-reports/`：40 项相关测试结果。
- `full-backend.log`、`backend/target/surefire-reports/`：1559 项完整后端结果。
- `mysql.log`、`mysql/backend/target/surefire-reports/`：临时 MySQL 的 53 项相关验证。
- `package.log`、`backend/target/zhijian-api.jar`：后端打包产物。
- `frontend-build.log`：前端暂存构建。
- `local-restart.json`、`before-restart.jar`：本地修复应用的进程、时间、JAR 校验及回退备份。

复验需使用 Java 21，并将 `backend/src`、`backend/pom.xml` 和 `docs/schema-dictionary.json` 复制到保持同样相对关系的新隔离目录，清除 DB_、MYSQL_、SPRING_、SMTP_、EMAIL_、BETWEEN_ 外部环境覆盖后运行 Maven；邮件和周期作业保持测试配置。

```powershell
mvn -B -f <snapshot>/backend/pom.xml test
mvn -B -f <snapshot>/backend/pom.xml -DskipTests package
$env:PRESERVATION_MYSQL_BACKEND = (Resolve-Path '<separate-mysql-snapshot>/backend').Path
node scripts/test-preservation-mysql.mjs
```

完整套件与 MySQL 并行复验时使用不同源码输出目录，避免 target/surefire-reports 和编译产物相互覆盖。MySQL 脚本只为本轮新建的隔离容器提供随机凭据，不复用现有开发库。

已更新 `docs/VALIDATION-UI-COMPREHENSIVE-20261130.md` 与设计文档中的阻塞状态，旧失败结果作为历史复现证据保留。

2026-11-30 19:20（Asia/Shanghai）已核对原运行 JAR 与新产物的应用内容，仅 `AccountArchiveService` 及其编译生成的内部类有差异，配置和迁移资源一致。备份原 JAR 后，重启归属本项目的 18082 后端，保持原 MySQL、邮件与管理员配置，5173 与 3000 前端进程继续运行。运行副本 SHA-256 为 `8F1EE21FE38695228937502F925A725E24A487E7D54A203832376E493F538E55`，与已验证产物一致；18082 和 3000 API 代理就绪均为 200。启动日志显示 63 项迁移校验成功、数据库版本仍为 101，没有执行新增迁移。后端内存会话重启后需重新登录，没有部署远程服务。

