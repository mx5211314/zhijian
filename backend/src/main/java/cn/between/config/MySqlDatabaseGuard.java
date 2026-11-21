package cn.between.config;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Arrays;
import javax.sql.DataSource;
import org.flywaydb.core.api.FlywayException;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

@Configuration
@Profile({ "mysql", "prod", "mysqltest" })
public class MySqlDatabaseGuard {

  @Bean
  FlywayMigrationStrategy guardedMigration(
    DataSource runtime,
    Environment environment
  ) {
    if (
      Arrays.asList(environment.getActiveProfiles()).contains("prod")
    ) ProductionSettings.validate(environment);
    String expected = Arrays.asList(environment.getActiveProfiles()).contains(
      "mysqltest"
    )
      ? "zhijian_test_db"
      : "zhijian_db";
    return flyway -> {
      // 在 Flyway 创建历史表或执行 SQL 之前核对两个连接，连错库时直接停止。
      requireDatabase(runtime, expected);
      requireDatabase(flyway.getConfiguration().getDataSource(), expected);
      flyway.migrate();
    };
  }

  public static void requireDatabase(DataSource source, String expected) {
    if (
      !"zhijian_db".equals(expected) && !"zhijian_test_db".equals(expected)
    ) throw new FlywayException("数据库不在项目白名单内");
    try (Connection connection = source.getConnection()) {
      if (
        !"MySQL".equals(connection.getMetaData().getDatabaseProductName())
      ) throw new FlywayException("当前配置要求真实 MySQL");
      try (
        var statement = connection.createStatement();
        var result = statement.executeQuery("SELECT DATABASE(), CURRENT_USER()")
      ) {
        if (
          !result.next() || !expected.equals(result.getString(1))
        ) throw new FlywayException("数据库名称与运行模式不符，已拒绝执行迁移");
        String user = result.getString(2).split("@", 2)[0];
        boolean allowed = "zhijian_test_db".equals(expected)
          ? "zhijian_test".equals(user)
          : "zhijian_app".equals(user) || "zhijian_migrate".equals(user);
        if (!allowed) throw new FlywayException(
          "请使用项目专用受限账号，禁止使用 root 或其他项目账号"
        );
      }
    } catch (SQLException e) {
      throw new FlywayException(
        "独立数据库连接检查失败，请检查本地凭据和授权",
        e
      );
    }
  }
}
