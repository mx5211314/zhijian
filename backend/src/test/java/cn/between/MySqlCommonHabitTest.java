package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;

/** 在一次性 MySQL 库重复验证共同习惯的权限与日期契约。 */
@ActiveProfiles(profiles = {"test", "mysqltest"}, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlCommonHabitTest extends CommonHabitIntegrationTest {}
