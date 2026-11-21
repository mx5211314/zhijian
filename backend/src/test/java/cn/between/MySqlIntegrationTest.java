package cn.between;

import static org.assertj.core.api.Assertions.*;

import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles(profiles = { "test", "mysqltest" }, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlIntegrationTest extends ApiIntegrationTest {

  @Autowired
  DataSource source;

  @Test
  void isRealDedicatedMySqlWithoutOtherSchemaPrivileges() throws Exception {
    try (
      var connection = source.getConnection();
      var statement = connection.createStatement()
    ) {
      assertThat(connection.getMetaData().getDatabaseProductName()).isEqualTo(
        "MySQL"
      );
      try (
        var result = statement.executeQuery("SELECT DATABASE(), CURRENT_USER()")
      ) {
        assertThat(result.next()).isTrue();
        assertThat(result.getString(1)).isEqualTo("zhijian_test_db");
        assertThat(result.getString(2)).startsWith("zhijian_test@");
      }
      // 只核对授权和可见库名，不读取或连接其他项目的业务库。
      try (var grants = statement.executeQuery("SHOW GRANTS")) {
        while (grants.next()) {
          String grant = grants.getString(1);
          assertThat(grant).doesNotContain("WITH GRANT OPTION");
          assertThat(grant).satisfiesAnyOf(
            g -> assertThat(g).startsWith("GRANT USAGE ON *.*"),
            g -> assertThat(g).contains("zhijian").contains("test")
          );
        }
      }
      try (var schemas = statement.executeQuery("SHOW DATABASES")) {
        while (schemas.next())
          assertThat(schemas.getString(1)).isIn(
            "zhijian_test_db",
            "information_schema",
            "performance_schema"
          );
      }
    }
  }
}
