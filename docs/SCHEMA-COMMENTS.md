# 数据库中文注释补全

## 设计与范围

- 2026-11-27 只读核对本机 `zhijian_db`：Flyway 当前版本为 V79，历史 52 条迁移校验通过；共有 106 张业务表、926 个字段，其中 70 张表和 697 个字段缺少注释。
- 新增 MySQL / H2 的 V80 迁移，按实际业务用途补充缺失的表、字段中文注释。H2 V79 有 71 张表和 764 个字段缺少注释，按各自元数据补全；两种方言已有的说明保持原样。`flyway_schema_history` 由 Flyway 维护，不改其结构或历史记录。
- MySQL 修改字段注释时完整保留 V79 的字段类型、精度、字符集、排序规则、可空性、默认值和自增属性；每张表合并为一条 ALTER TABLE，避免逐字段重复执行 DDL。H2 使用 COMMENT ON。
- 不调整字段顺序、数据、索引、主键、外键、CHECK 约束；不重写旧迁移，不使用 repair / clean。
- 补齐 `docs/schema-dictionary.json`，保留已有说明；`node scripts/generate-schema-comments.mjs` 仅生成 Markdown 数据字典，不回写历史 SQL。
- 仅更新本机本项目开发库；自动化 MySQL 测试使用 127.0.0.1:13380 的一次性容器内 `zhijian_test_db`。不操作其他项目数据库，不部署远程环境。

## 接口影响

仅补充数据库元数据说明；HTTP API、请求 / 响应、权限、业务行为均无变化。

高级账号安全注释的增量回归从实际存在的 V99 升到 V101，只允许新增 V101 迁移历史和注释变化；逐项保留字段结构、索引、约束和业务行数。版本号可以不连续，不补造 V100 迁移来迁就测试。

## 验证方案

- 以 V79 为起点验证增量升级，并在全新 H2 数据库验证完整迁移链。
- 校验全部业务表和字段注释与数据字典一致，避免漏表、漏字段和英文标识占位。
- MySQL 升级前后核对业务表行数、字段元数据、索引、约束、历史迁移校验和；仅允许注释变化和新增 V80 历史记录。
- 运行数据库注释专项测试、现有迁移历史检查、后端测试与前端构建。

## 2026-11-27 验证结果

- 本机 `zhijian_db` 已通过 `scripts/mysql-tool.ps1 -Action prepare` 从 V79 升级到 V80；原 52 条历史迁移保持一致，升级后全部 53 条迁移校验通过。
- 70 张表、697 个字段新增中文注释；106 张业务表、926 个字段的注释缺失数均为零，与数据字典逐项一致。MySQL 同表注释修改合并为 85 条 ALTER TABLE。
- 升级前后字段类型、精度、字符集、排序规则、默认值、可空性、自增属性、索引和约束一致，106 张业务表行数均未变。105 张表的全字段 SHA-256 摘要相同；运行中的 `account_login_device` 摘要发生变化，V80 未涉及该表，设备会话服务会定期更新活动及到期时间，因此不将其声称为静态数据一致性通过。
- `node scripts/test-schema-comments-mysql.mjs`：H2 与真实 MySQL 的 V79 → V80 升级测试 2 项通过、无跳过。验证已有中文内容和微秒时间保留、字段与约束不变、原注释保留、注释完整及重复启动无重复迁移。临时容器和凭据文件已清理。
- `./mvnw.cmd -B test`：共发现 1354 项，实际运行 710 项全部通过，644 项按环境条件跳过；真实 MySQL 注释迁移由上述独立专项覆盖，不将跳过项计为通过。
- `node --test scripts/tests/migration-history.test.mjs`：1 项通过。`node scripts/build-frontend.mjs --stage-only`：类型检查和生产构建通过，仅暂存，不替换运行中前端文件。
- 原本机 MySQL 测试库存在 V35 缺失及 V44 校验和不一致，初次校验即停止；未使用 repair / clean，也未更改该库历史，后续专项全部改用一次性容器。
- 只读审计及数据摘要保存在被 Git 忽略的 `runtime/schema-comments-*.json`；运行日志和本地配置不提交。MySQL 对保留的 BOOLEAN 表示 `tinyint(1)` 发出已有整数显示宽度弃用警告，未为消除警告改变字段类型。

## 变更文件

- `backend/src/main/resources/db/mysql/V80__complete_schema_comments.sql`：MySQL 增量注释迁移。
- `backend/src/main/resources/db/migration/V80__complete_schema_comments.sql`：H2 增量注释迁移。
- `docs/schema-dictionary.json`、`docs/DATA-DICTIONARY.md`：完整的 106 张业务表数据字典。
- `backend/src/test/java/cn/between/SchemaCommentsMigrationTest.java`：注释及结构保留回归测试。
- `scripts/test-schema-comments-mysql.mjs`：独立 MySQL 容器验证入口。
