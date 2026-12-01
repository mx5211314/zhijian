package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(
  properties = {
    "spring.datasource.url=${MYSQL_TEST_URL}",
    "between.capsules.scheduling-enabled=false",
  }
)
@ActiveProfiles(profiles = { "test", "mysqltest" }, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlOperationsTest extends OperationsIntegrationTest {}
