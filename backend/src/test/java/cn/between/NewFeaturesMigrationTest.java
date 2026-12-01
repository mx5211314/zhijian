package cn.between;

import static org.assertj.core.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/** 从带已有成员、申请和内容的 V67 验证新增迁移，不修改任何已存在环境。 */
class NewFeaturesMigrationTest {
  @Test
  void h2UpgradePreservesExistingDataAndAddsConstrainedNewTables() throws Exception {
    verifyUpgrade("jdbc:h2:mem:new_feature_upgrade_" + UUID.randomUUID()
      + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "", "migration");
  }

  @Test
  @EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
  void mysqlUpgradePreservesExistingDataAndAddsConstrainedNewTables() throws Exception {
    String url = System.getenv("MYSQL_TEST_URL");
    assertThat(url).startsWith("jdbc:mysql://127.0.0.1:13366/zhijian_test_db?");
    assertThat(System.getenv("MYSQL_TEST_USERNAME")).isEqualTo("zhijian_test");
    verifyUpgrade(url, "zhijian_test", System.getenv("MYSQL_TEST_PASSWORD"), "mysql");
  }

  private void verifyUpgrade(String url, String user, String password, String dialect) throws Exception {
    var before = Flyway.configure().dataSource(url, user, password)
      .locations("classpath:db/" + dialect).target("67").load();
    assertThat(before.info().current()).as("只允许全新隔离数据库").isNull();
    before.migrate();
    try (Connection connection = DriverManager.getConnection(url, user, password)) {
      Map<String, Integer> history = checksums(connection);
      try (var sql = connection.createStatement()) {
        sql.executeUpdate("INSERT INTO app_user(id,username,password_hash,display_name,bio,avatar_color,created_at) VALUES(700001,'upgrade_owner','test','迁移圈主','','sage',CURRENT_TIMESTAMP),(700002,'upgrade_applicant','test','迁移申请人','','sage',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO circle(id,owner_id,name,description,cover_key,created_at) VALUES(700001,700001,'迁移保留圈子','','forest',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO circle_member(id,circle_id,user_id,role,joined_at) VALUES(700001,700001,700001,'OWNER',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO circle_invite(id,circle_id,created_by,token_hash,expires_at,max_uses,use_count,revoked) VALUES(700001,700001,700001,'" + "d".repeat(64) + "',TIMESTAMP '2030-01-01 00:00:00',1,0,FALSE)");
        sql.executeUpdate("INSERT INTO circle_join_request(id,circle_id,invite_id,applicant_id,message,status,created_at) VALUES(700001,700001,700001,700002,'保留待审批申请','PENDING',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO post(id,author_id,circle_id,kind,visibility,title,body,created_at,updated_at) VALUES(700001,700001,700001,'MEMORY','CIRCLE','保留标题','保留正文',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
      }
      var after = Flyway.configure().dataSource(url, user, password)
        .locations("classpath:db/" + dialect).load();
      after.migrate();
      after.validate();
      assertThat(Integer.parseInt(after.info().current().getVersion().getVersion())).isGreaterThanOrEqualTo(79);
      assertThat(checksums(connection)).containsAllEntriesOf(history).containsKeys("73", "74", "78", "79");
      assertThat(number(connection, "SELECT COUNT(*) FROM flyway_schema_history WHERE success=FALSE")).isZero();
      assertThat(number(connection, "SELECT COUNT(*) FROM post WHERE id=700001 AND title='保留标题' AND body='保留正文'")).isEqualTo(1);
      assertThat(number(connection, "SELECT COUNT(*) FROM circle_member WHERE id=700001 AND role='OWNER' AND sort_order=0 AND pinned=FALSE AND inactivity_snoozed_until IS NULL")).isEqualTo(1);
      assertThat(number(connection, "SELECT COUNT(*) FROM circle_join_request WHERE id=700001 AND status='PENDING' AND message='保留待审批申请'")).isEqualTo(1);
      for (String table : new String[]{"personal_recent_search", "join_request_read", "circle_member_action"})
        assertThat(number(connection, "SELECT COUNT(*) FROM " + table)).isZero();
      try (var sql = connection.createStatement()) {
        sql.executeUpdate("INSERT INTO personal_recent_search(user_id,keyword) VALUES(700001,'圈主私有搜索')");
        sql.executeUpdate("INSERT INTO join_request_read(member_id,request_id,read_at) VALUES(700001,700001,CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO circle_member_action(circle_id,actor_id,member_id,action,reason,created_at) VALUES(700001,700001,700002,'MEMBER_REMOVED','测试审计约束',CURRENT_TIMESTAMP)");
        assertThatThrownBy(() -> sql.executeUpdate("INSERT INTO circle_member_action(circle_id,actor_id,member_id,action,reason,created_at) VALUES(700001,700001,700002,'INVALID','非法动作',CURRENT_TIMESTAMP)")).isInstanceOf(SQLException.class);
        assertThatThrownBy(() -> sql.executeUpdate("INSERT INTO personal_recent_search(user_id,keyword) VALUES(799999,'不存在的用户')")).isInstanceOf(SQLException.class);
        assertThatThrownBy(() -> sql.executeUpdate("INSERT INTO join_request_read(member_id,request_id,read_at) VALUES(799999,700001,CURRENT_TIMESTAMP)")).isInstanceOf(SQLException.class);
        sql.executeUpdate("DELETE FROM circle_join_request WHERE id=700001");
        assertThat(number(connection, "SELECT COUNT(*) FROM join_request_read")).isZero();
        sql.executeUpdate("DELETE FROM circle_member_action WHERE circle_id=700001");
        sql.executeUpdate("DELETE FROM personal_recent_search WHERE user_id=700001");
        sql.executeUpdate("DELETE FROM circle_invite WHERE id=700001");
        sql.executeUpdate("DELETE FROM post WHERE id=700001");
        sql.executeUpdate("DELETE FROM circle_member WHERE id=700001");
        sql.executeUpdate("DELETE FROM circle WHERE id=700001");
        sql.executeUpdate("DELETE FROM app_user WHERE id IN (700001,700002)");
      }
    }
  }

  private Map<String, Integer> checksums(Connection connection) throws SQLException {
    Map<String, Integer> result = new LinkedHashMap<>();
    try (var sql = connection.createStatement(); var rows = sql.executeQuery("SELECT version,checksum FROM flyway_schema_history WHERE success=TRUE")) {
      while (rows.next()) result.put(rows.getString(1), rows.getInt(2));
    }
    return result;
  }

  private long number(Connection connection, String query) throws SQLException {
    try (var sql = connection.createStatement(); var rows = sql.executeQuery(query)) {
      assertThat(rows.next()).isTrue();
      return rows.getLong(1);
    }
  }
}
