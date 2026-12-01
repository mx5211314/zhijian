package cn.between;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

class HelpCenterMigrationTest {
  @Test void upgradePreservesOldFeedbackMessagesAndAnnouncements() throws Exception {
    String url = "jdbc:h2:mem:help_upgrade_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
    verifyUpgrade(url, "sa", "", "migration");
  }
  @Test
  @EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
  void mysqlUpgradePreservesOldFeedbackMessagesAndAnnouncements() throws Exception {
    String url = System.getenv("MYSQL_TEST_URL"), user = System.getenv("MYSQL_TEST_USERNAME");
    assertThat(url).matches("jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/zhijian_test_db\\?.+");
    assertThat(user).isEqualTo("zhijian_test");
    verifyUpgrade(url, user, System.getenv("MYSQL_TEST_PASSWORD"), "mysql");
  }
  private void verifyUpgrade(String url, String user, String password, String dialect) throws Exception {
    var previous = Flyway.configure().dataSource(url, user, password).locations("classpath:db/" + dialect).target("84").cleanDisabled(true).load();
    assertThat(previous.info().current()).as("只允许全新隔离测试库，禁止清空或回退已有环境").isNull();
    previous.migrate();
    try (var c = DriverManager.getConnection(url, user, password); var s = c.createStatement()) {
      s.executeUpdate("INSERT INTO app_user(id,username,password_hash,display_name,bio,avatar_color,created_at) VALUES(980088001,'help_upgrade','test','升级用户','','sage',CURRENT_TIMESTAMP)");
      s.executeUpdate("INSERT INTO site_feedback(id,user_id,category,description,page_path,status,created_at,updated_at) VALUES(980088001,980088001,'OPERATION_FAILURE','保留已有问题','/profile','PROCESSING',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
      s.executeUpdate("INSERT INTO site_feedback_message(feedback_id,user_id,author_role,body,created_at) VALUES(980088001,980088001,'USER','保留跟进内容',CURRENT_TIMESTAMP)");
      s.executeUpdate("INSERT INTO site_announcement(id,creator_id,updated_by,title,summary,body,kind,status,occurred_on,revision,historical,request_key,request_hash,created_at,updated_at) VALUES(980088001,980088001,980088001,'旧公告','保留摘要','保留原说明','UPDATE','DRAFT','2026-11-26',0,FALSE,'00000000-0000-0000-0000-000098008800','test',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)");
      byte[] screenshot = new byte[] { 1, 2, 3, 4 };
      try (var insert = c.prepareStatement("UPDATE site_feedback SET screenshot_bytes=? WHERE id=980088001")) { insert.setBytes(1, screenshot); insert.executeUpdate(); }
      var latest = Flyway.configure().dataSource(url, user, password).locations("classpath:db/" + dialect).target("88").cleanDisabled(true).load();
      assertThat(latest.migrate().migrations).extracting(migration -> migration.version)
        .as("V84 到 V88 必须依次保留数据迁移和帮助中心升级")
        .containsExactly("86", "88");
      latest.validate();
      try (var r = s.executeQuery("SELECT category,description,status,browser_info,error_code,request_id FROM site_feedback WHERE id=980088001")) {
        assertThat(r.next()).isTrue(); assertThat(r.getString(1)).isEqualTo("OPERATION_FAILURE");
        assertThat(r.getString(2)).isEqualTo("保留已有问题"); assertThat(r.getString(3)).isEqualTo("PROCESSING");
        for (int column = 4; column <= 6; column++) assertThat(r.getString(column)).isEmpty();
      }
      try (var r = s.executeQuery("SELECT body FROM site_feedback_message WHERE feedback_id=980088001")) {
        assertThat(r.next()).isTrue(); assertThat(r.getString(1)).isEqualTo("保留跟进内容");
      }
      try (var r = s.executeQuery("SELECT screenshot_bytes FROM site_feedback WHERE id=980088001")) {
        assertThat(r.next()).isTrue(); assertThat(r.getBytes(1)).isEqualTo(screenshot);
      }
      try (var r = s.executeQuery("SELECT body,help_article_id FROM site_announcement WHERE id=980088001")) {
        assertThat(r.next()).isTrue(); assertThat(r.getString(1)).isEqualTo("保留原说明"); assertThat(r.getObject(2)).isNull();
      }
      try (var r = s.executeQuery("SELECT COUNT(*) FROM help_article WHERE status='PUBLISHED'")) {
        assertThat(r.next()).isTrue(); assertThat(r.getInt(1)).isEqualTo(8);
      }
      assertThat(latest.migrate().migrationsExecuted).isZero();
    }
  }
}
