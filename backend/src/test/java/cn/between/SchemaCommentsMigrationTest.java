package cn.between;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/** 注释升级只允许改变说明文字，使用内存库或专用测试库核对真实元数据。 */
class SchemaCommentsMigrationTest {
  @Test
  void h2UpgradeAddsAdvancedSecurityCommentsWithoutChangingSchemaOrRows() throws Exception {
    String url = "jdbc:h2:mem:security_comments_" + UUID.randomUUID()
      + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
    var previous = flyway(url, "sa", "", "migration", "99");
    previous.migrate();
    assertThat(previous.info().current().getVersion().getVersion()).isEqualTo("99");
    try (Connection c = DriverManager.getConnection(url, "sa", "")) {
      var structure = structure(c, "migration");
      var rows = rows(c, "migration");
      var upgrade = flyway(url, "sa", "", "migration", "101");
      assertThat(upgrade.migrate().migrations).extracting(migration -> migration.version)
        .containsExactly("101");
      upgrade.validate();
      assertThat(structure(c, "migration")).isEqualTo(structure);
      assertThat(rows(c, "migration")).isEqualTo(rows);
      JsonNode dictionary = new ObjectMapper().readTree(Path.of("../docs/schema-dictionary.json").toFile());
      Map<String, String> upgradedComments = comments(c, "migration");
      for (String table : List.of("account_auth_factor", "account_passkey", "account_trusted_device")) {
        assertThat(upgradedComments.get(table)).isEqualTo(dictionary.path(table).path("name").asText());
        dictionary.path(table).path("fields").fields().forEachRemaining(field ->
          assertThat(upgradedComments.get(table + "." + field.getKey())).isEqualTo(field.getValue().asText()));
      }
      assertThat(upgrade.migrate().migrationsExecuted).isZero();
    }
  }

  @Test
  void h2UpgradeDocumentsEveryBusinessTableAndColumnWithoutChangingStructure() throws Exception {
    verifyUpgrade("jdbc:h2:mem:comments_" + UUID.randomUUID()
      + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "", "migration");
  }

  @Test
  @EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
  void mysqlUpgradeDocumentsEveryBusinessTableAndColumnWithoutChangingStructure() throws Exception {
    String url = System.getenv("MYSQL_TEST_URL");
    assertThat(url).startsWith("jdbc:mysql://127.0.0.1:13380/zhijian_test_db?");
    assertThat(System.getenv("MYSQL_TEST_USERNAME")).isEqualTo("zhijian_test");
    verifyUpgrade(url, "zhijian_test", System.getenv("MYSQL_TEST_PASSWORD"), "mysql");
  }

  private void verifyUpgrade(String url, String user, String password, String dialect) throws Exception {
    var old = flyway(url, user, password, dialect, "79");
    var current = old.info().current();
    assertThat(current == null || Integer.parseInt(current.getVersion().getVersion()) <= 79)
      .as("升级测试必须在未执行 V80 的专用测试库运行；禁止清空或降级已有数据库").isTrue();
    old.migrate();
    try (Connection c = DriverManager.getConnection(url, user, password)) {
      if ("mysql".equals(dialect)) {
        try (var s = c.createStatement(); var r = s.executeQuery("SELECT DATABASE(), CURRENT_USER()")) {
          assertThat(r.next()).isTrue();
          assertThat(r.getString(1)).isEqualTo("zhijian_test_db");
          assertThat(r.getString(2)).startsWith("zhijian_test@");
        }
      }
      // 为增量升级准备已有业务内容，不能仅用空表证明数据保留。
      try (var s = c.createStatement()) {
        s.executeUpdate("INSERT INTO app_user(id,username,password_hash,display_name,bio,avatar_color,created_at) VALUES(980080001,'schema_comments_upgrade','test-hash','注释升级验证','保留原资料','sage','2026-11-27 01:02:03.123456')");
        s.executeUpdate("INSERT INTO post(id,author_id,kind,visibility,title,body,created_at,updated_at) VALUES(980080001,980080001,'NOTE','SELF','保留原记录','中文正文与特殊字符：空格 A&B','2026-11-27 01:02:03.123456','2026-11-27 01:02:03.123456')");
      }
      var existingData = query(c, "SELECT u.username,u.password_hash,u.display_name,u.bio,u.created_at,p.title,p.body,p.created_at,p.updated_at FROM app_user u JOIN post p ON p.author_id=u.id WHERE p.id=980080001");
      var structure = structure(c, dialect);
      var rows = rows(c, dialect);
      var existingComments = comments(c, dialect);
      var history = query(c, "SELECT version,checksum,success FROM flyway_schema_history ORDER BY installed_rank");
      var upgrade = flyway(url, user, password, dialect, "80");
      assertThat(upgrade.migrate().migrationsExecuted).isEqualTo(1);
      upgrade.validate();
      assertThat(structure(c, dialect)).as("字段定义、索引、外键与约束必须不变").isEqualTo(structure);
      assertThat(rows(c, dialect)).as("已有业务行数必须不变").isEqualTo(rows);
      assertThat(query(c, "SELECT u.username,u.password_hash,u.display_name,u.bio,u.created_at,p.title,p.body,p.created_at,p.updated_at FROM app_user u JOIN post p ON p.author_id=u.id WHERE p.id=980080001"))
        .as("已有中文资料、散列及微秒时间必须逐字段保留").isEqualTo(existingData);
      var upgradedHistory = query(c, "SELECT version,checksum,success FROM flyway_schema_history ORDER BY installed_rank");
      assertThat(upgradedHistory).hasSize(history.size() + 1);
      assertThat(upgradedHistory.subList(0, history.size())).isEqualTo(history);
      verifyComments(c, dialect, existingComments);
      assertThat(upgrade.migrate().migrationsExecuted).as("重复启动不得重复改表").isZero();
    }
  }

  private Flyway flyway(String url, String user, String password, String dialect, String target) {
    return Flyway.configure().dataSource(url, user, password).locations("classpath:db/" + dialect)
      .target(target).cleanDisabled(true).createSchemas(false).load();
  }

  private Map<String, List<List<String>>> structure(Connection c, String dialect) throws Exception {
    String schema = "mysql".equals(dialect) ? "TABLE_SCHEMA=DATABASE()" : "TABLE_SCHEMA='public'";
    String columnSql = "mysql".equals(dialect)
      ? "SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,CHARACTER_SET_NAME,COLLATION_NAME,GENERATION_EXPRESSION FROM INFORMATION_SCHEMA.COLUMNS WHERE " + schema
      : "SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,DATA_TYPE,CHARACTER_MAXIMUM_LENGTH,NUMERIC_PRECISION,NUMERIC_SCALE,DATETIME_PRECISION,IS_NULLABLE,COLUMN_DEFAULT,IS_IDENTITY,GENERATION_EXPRESSION FROM INFORMATION_SCHEMA.COLUMNS WHERE " + schema;
    Map<String, List<List<String>>> result = new LinkedHashMap<>();
    result.put("columns", query(c, columnSql + " ORDER BY TABLE_NAME,ORDINAL_POSITION"));
    result.put("constraints", query(c, "SELECT TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE " + schema + " ORDER BY TABLE_NAME,CONSTRAINT_NAME"));
    result.put("keys", query(c, "SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE " + schema + " ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION"));
    result.put("references", query(c, "SELECT CONSTRAINT_NAME,UNIQUE_CONSTRAINT_NAME,MATCH_OPTION,UPDATE_RULE,DELETE_RULE FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=" + ("mysql".equals(dialect) ? "DATABASE()" : "'public'") + " ORDER BY CONSTRAINT_NAME"));
    if ("mysql".equals(dialect)) {
      result.put("indexes", query(c, "SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,COLLATION,SUB_PART,INDEX_TYPE,IS_VISIBLE,EXPRESSION FROM INFORMATION_SCHEMA.STATISTICS WHERE " + schema + " ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX"));
      result.put("checks", query(c, "SELECT CONSTRAINT_NAME,CHECK_CLAUSE FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() ORDER BY CONSTRAINT_NAME"));
    } else {
      result.put("indexes", query(c, "SELECT TABLE_NAME,INDEX_NAME,COLUMN_NAME,ORDINAL_POSITION,ORDERING_SPECIFICATION FROM INFORMATION_SCHEMA.INDEX_COLUMNS WHERE " + schema + " ORDER BY TABLE_NAME,INDEX_NAME,ORDINAL_POSITION"));
      result.put("checks", query(c, "SELECT CONSTRAINT_NAME,CHECK_CLAUSE FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='public' ORDER BY CONSTRAINT_NAME"));
    }
    return result;
  }

  private Map<String, Long> rows(Connection c, String dialect) throws Exception {
    Map<String, Long> result = new LinkedHashMap<>();
    for (var table : query(c, "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE='BASE TABLE' AND "
      + ("mysql".equals(dialect) ? "TABLE_SCHEMA=DATABASE()" : "TABLE_SCHEMA='public'")
      + " AND TABLE_NAME <> 'flyway_schema_history' ORDER BY TABLE_NAME")) {
      String name = table.getFirst();
      assertThat(name).matches("[a-z_]+");
      result.put(name, Long.parseLong(query(c, "SELECT COUNT(*) FROM " + name).getFirst().getFirst()));
    }
    return result;
  }

  private Map<String, String> comments(Connection c, String dialect) throws Exception {
    String schema = "mysql".equals(dialect) ? "TABLE_SCHEMA=DATABASE()" : "TABLE_SCHEMA='public'";
    String tableComment = "mysql".equals(dialect) ? "TABLE_COMMENT" : "REMARKS";
    String columnComment = "mysql".equals(dialect) ? "COLUMN_COMMENT" : "REMARKS";
    Map<String, String> result = new LinkedHashMap<>();
    for (var row : query(c, "SELECT TABLE_NAME," + tableComment + " FROM INFORMATION_SCHEMA.TABLES WHERE " + schema))
      result.put(row.get(0), row.get(1));
    for (var row : query(c, "SELECT TABLE_NAME,COLUMN_NAME," + columnComment + " FROM INFORMATION_SCHEMA.COLUMNS WHERE " + schema))
      result.put(row.get(0) + "." + row.get(1), row.get(2));
    return result;
  }

  private void verifyComments(Connection c, String dialect, Map<String, String> existingComments) throws Exception {
    JsonNode dictionary = new ObjectMapper().readTree(Path.of("../docs/schema-dictionary.json").toFile());
    String schema = "mysql".equals(dialect) ? "TABLE_SCHEMA=DATABASE()" : "TABLE_SCHEMA='public'";
    String comment = "mysql".equals(dialect) ? "TABLE_COMMENT" : "REMARKS";
    var tables = query(c, "SELECT TABLE_NAME," + comment + " FROM INFORMATION_SCHEMA.TABLES WHERE " + schema
      + " AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME <> 'flyway_schema_history' ORDER BY TABLE_NAME");
    assertThat(tables).isNotEmpty();
    for (var table : tables) {
      String previous = existingComments.get(table.getFirst());
      String expected = previous == null || previous.isBlank() ? dictionary.path(table.getFirst()).path("name").asText() : previous;
      assertThat(table.get(1)).as("表注释：" + table.getFirst()).isNotBlank().isEqualTo(expected);
    }
    comment = "mysql".equals(dialect) ? "COLUMN_COMMENT" : "REMARKS";
    var columns = query(c, "SELECT TABLE_NAME,COLUMN_NAME," + comment + " FROM INFORMATION_SCHEMA.COLUMNS WHERE " + schema
      + " AND TABLE_NAME <> 'flyway_schema_history' ORDER BY TABLE_NAME,ORDINAL_POSITION");
    int count = 0;
    for (var table : tables) count += dictionary.path(table.getFirst()).path("fields").size();
    assertThat(columns).hasSize(count);
    for (var column : columns) {
      String previous = existingComments.get(column.get(0) + "." + column.get(1));
      String expected = previous == null || previous.isBlank()
        ? dictionary.path(column.get(0)).path("fields").path(column.get(1)).asText() : previous;
      assertThat(column.get(2)).as("字段注释：" + column.get(0) + "." + column.get(1))
        .isNotBlank().isEqualTo(expected);
    }
  }

  private List<List<String>> query(Connection c, String sql) throws Exception {
    List<List<String>> rows = new ArrayList<>();
    try (var s = c.createStatement(); ResultSet r = s.executeQuery(sql)) {
      while (r.next()) {
        List<String> values = new ArrayList<>();
        for (int i = 1; i <= r.getMetaData().getColumnCount(); i++) values.add(r.getString(i));
        rows.add(values);
      }
    }
    return rows;
  }
}
