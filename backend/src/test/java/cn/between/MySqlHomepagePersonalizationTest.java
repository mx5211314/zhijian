package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles(profiles = { "test", "mysqltest" }, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlHomepagePersonalizationTest extends HomepagePersonalizationIntegrationTest {}
