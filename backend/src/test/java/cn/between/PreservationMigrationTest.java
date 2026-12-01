package cn.between;

import static org.assertj.core.api.Assertions.*;
import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

class PreservationMigrationTest {
  @Test void existingAccountAndRecordsSurviveIncrementalUpgrade()throws Exception{
    verify("jdbc:h2:mem:pres_upgrade_"+UUID.randomUUID()+";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","","migration");
  }
  @Test @EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST",matches="true")
  void mysqlExistingAccountAndRecordsSurviveIncrementalUpgrade()throws Exception{
    var url=System.getenv("MYSQL_TEST_URL");assertThat(url).startsWith("jdbc:mysql://127.0.0.1:").contains("/zhijian_test_db?");
    verify(url,System.getenv("MYSQL_TEST_USERNAME"),System.getenv("MYSQL_TEST_PASSWORD"),"mysql");
  }
  void verify(String url,String user,String password,String dialect)throws Exception{
    var before=Flyway.configure().dataSource(url,user,password).locations("classpath:db/"+dialect).target("95").cleanDisabled(true).load();
    var current=before.info().current();
    assertThat(current==null||"88".equals(current.getVersion().toString())).as("只允许新建隔离库或刚完成帮助中心升级的隔离库").isTrue();
    before.migrate();
    try(var c=DriverManager.getConnection(url,user,password);var s=c.createStatement()){
      s.executeUpdate("INSERT INTO app_user(id,username,password_hash,display_name,bio,avatar_color,created_at) VALUES(980096001,'pres_upgrade','test','升级用户','','sage','2026-01-01 00:00:00')");
      s.executeUpdate("INSERT INTO post(id,author_id,kind,visibility,title,body,time_label,location,link_url,created_at,updated_at) VALUES(980096001,980096001,'NOTE','SELF','保留旧标题','保留旧正文','','','','2026-01-01 00:00:00','2026-01-01 00:00:00')");
      var after=Flyway.configure().dataSource(url,user,password).locations("classpath:db/"+dialect).cleanDisabled(true).load();
      assertThat(after.migrate().migrationsExecuted).isPositive();after.validate();
      try(var r=s.executeQuery("SELECT state,reminders_enabled,reminder_days,email_reminders,notify_contacts,retention_days,last_active_at FROM account_preservation WHERE user_id=980096001")){
        assertThat(r.next()).isTrue();assertThat(r.getString(1)).isEqualTo("ACTIVE");assertThat(r.getBoolean(2)).isTrue();assertThat(r.getInt(3)).isEqualTo(180);
        assertThat(r.getBoolean(4)).isFalse();assertThat(r.getBoolean(5)).isFalse();assertThat(r.getInt(6)).isZero();assertThat(r.getObject(7,java.time.LocalDateTime.class)).isEqualTo(java.time.LocalDateTime.of(2026,1,1,0,0));
      }
      try(var r=s.executeQuery("SELECT body FROM post WHERE id=980096001")){assertThat(r.next()).isTrue();assertThat(r.getString(1)).isEqualTo("保留旧正文");}
      assertThat(after.migrate().migrationsExecuted).isZero();
      // 后续接口测试复用此隔离库，旧账号仅验证升级，不参与全局提醒批次。
      s.executeUpdate("UPDATE account_preservation SET reminders_enabled=FALSE WHERE user_id=980096001");
    }
  }
}
