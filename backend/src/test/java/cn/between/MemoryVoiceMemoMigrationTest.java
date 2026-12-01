package cn.between;

import static org.assertj.core.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/** 仅对新建的内存库或语音测试脚本创建的一次性 MySQL 验证升级。 */
class MemoryVoiceMemoMigrationTest {
  @Test void h2UpgradePreservesVoiceQuotaAndMigrationHistory() throws Exception {
    verifyUpgrade("jdbc:h2:mem:voice_upgrade_" + UUID.randomUUID()
      + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "", "migration", 91702544);
  }

  @Test
  @EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST", matches="true")
  void mysqlUpgradePreservesVoiceQuotaAndMigrationHistory() throws Exception {
    String url = System.getenv("MYSQL_TEST_URL"), user = System.getenv("MYSQL_TEST_USERNAME");
    assertThat(url).startsWith("jdbc:mysql://127.0.0.1:13366/zhijian_test_db?");
    assertThat(user).isEqualTo("zhijian_test");
    verifyUpgrade(url, user, System.getenv("MYSQL_TEST_PASSWORD"), "mysql", -883742250);
  }

  void verifyUpgrade(String url, String user, String password, String dialect, int checksum) throws Exception {
    var old = Flyway.configure().dataSource(url, user, password).locations("classpath:db/" + dialect).target("66").load();
    // 不回退、清空或修复任何已存在数据库；脚本必须提供空测试库。
    assertThat(old.info().current()).isNull();
    old.migrate();
    try (Connection connection = DriverManager.getConnection(url, user, password)) {
      try (var sql = connection.createStatement()) {
        sql.executeUpdate("INSERT INTO app_user(id,username,password_hash,display_name,bio,avatar_color,created_at) VALUES(900001,'voice_upgrade','test','升级验证','','sage',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO circle(id,owner_id,name,description,cover_key,created_at) VALUES(900001,900001,'升级验证','','forest',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO post(id,author_id,circle_id,kind,visibility,title,body,created_at,updated_at) VALUES(900001,900001,900001,'MEMORY','CIRCLE','保留录音','已有内容',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO contribution(id,post_id,author_id,body,created_at) VALUES(900001,900001,900001,'已有补充',CURRENT_TIMESTAMP)");
        sql.executeUpdate("INSERT INTO memory_voice_daily_quota(author_id,quota_date,uploads) VALUES(900001,'2026-11-26',7)");
      }
      byte[] audio = VoiceTestAudio.wave();
      try (var insert = connection.prepareStatement("INSERT INTO memory_voice_memo(id,post_id,contribution_id,author_id,target_key,content_type,file_size,audio_data,created_at) VALUES(900001,900001,900001,900001,'CONTRIBUTION:900001','audio/wav',?,?,CURRENT_TIMESTAMP)")) {
        insert.setInt(1, audio.length); insert.setBytes(2, audio); insert.executeUpdate();
      }
      long historyCount = number(connection, "SELECT COUNT(*) FROM flyway_schema_history");
      assertThat(number(connection, "SELECT checksum FROM flyway_schema_history WHERE version='66'")).isEqualTo(checksum);
      // 本例只验证 V66 → V67，后续业务迁移由各自的升级测试覆盖。
      var current = Flyway.configure().dataSource(url, user, password).locations("classpath:db/" + dialect).target("67").load();
      current.migrate(); current.validate();
      assertThat(current.info().current().getVersion().getVersion()).isEqualTo("67");
      assertThat(number(connection, "SELECT COUNT(*) FROM flyway_schema_history")).isEqualTo(historyCount + 1);
      assertThat(number(connection, "SELECT checksum FROM flyway_schema_history WHERE version='66'")).isEqualTo(checksum);
      assertThat(number(connection, "SELECT COUNT(*) FROM flyway_schema_history WHERE success=FALSE")).isZero();
      assertThat(number(connection, "SELECT uploads FROM memory_voice_daily_quota WHERE author_id=900001")).isEqualTo(7);
      try (var sql = connection.createStatement(); var rows = sql.executeQuery("SELECT audio_data FROM memory_voice_memo WHERE id=900001")) {
        assertThat(rows.next()).isTrue(); assertThat(rows.getBytes(1)).isEqualTo(audio);
      }
      try (var sql = connection.createStatement()) { sql.executeUpdate("DELETE FROM contribution WHERE id=900001"); }
      assertThat(number(connection, "SELECT COUNT(*) FROM memory_voice_memo WHERE id=900001")).isZero();
      assertThat(number(connection, "SELECT uploads FROM memory_voice_daily_quota WHERE author_id=900001")).isEqualTo(7);
      try (var sql = connection.createStatement()) {
        sql.executeUpdate("DELETE FROM post WHERE id=900001");
        sql.executeUpdate("DELETE FROM circle WHERE id=900001");
        sql.executeUpdate("DELETE FROM app_user WHERE id=900001");
      }
    }
  }

  long number(Connection connection, String query) throws Exception {
    try (var sql = connection.createStatement(); var rows = sql.executeQuery(query)) {
      assertThat(rows.next()).isTrue(); return rows.getLong(1);
    }
  }
}
