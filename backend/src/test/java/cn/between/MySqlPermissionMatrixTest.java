package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;

/** 使用相同矩阵验证真实 MySQL 的权限 SQL，默认不连接外部数据库。 */
@ActiveProfiles(profiles = { "test", "mysqltest" }, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlPermissionMatrixTest extends PermissionMatrixIntegrationTest {}
