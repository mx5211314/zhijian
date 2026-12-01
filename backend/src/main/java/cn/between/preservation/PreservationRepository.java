package cn.between.preservation;

import cn.between.common.ApiException;
import cn.between.persistence.AppUserMapper;
import java.sql.*;
import java.time.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class PreservationRepository {
  private final JdbcTemplate db;
  private final AppUserMapper users;
  public PreservationRepository(JdbcTemplate db, AppUserMapper users) { this.db=db;this.users=users; }
  public void touchActivity(Long user,LocalDateTime at) { db.update("UPDATE account_preservation SET last_active_at=?,last_reminded_at=NULL WHERE user_id=? AND state='ACTIVE'",at,user); }
  public record Account(long userId,String state,LocalDateTime lastActiveAt,boolean remindersEnabled,int reminderDays,
      boolean emailReminders,boolean notifyContacts,int retentionDays,LocalDateTime retentionEnabledAt,
      LocalDateTime lastRemindedAt,LocalDateTime deleteAfter,long revision) {}
  static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  static OffsetDateTime utc(LocalDateTime value) { return value==null?null:value.atOffset(ZoneOffset.UTC); }
  private static LocalDateTime time(ResultSet row,String name) throws SQLException { return row.getObject(name,LocalDateTime.class); }
  private Account map(ResultSet r,int index) throws SQLException {
    return new Account(r.getLong("user_id"),r.getString("state"),time(r,"last_active_at"),r.getBoolean("reminders_enabled"),
      r.getInt("reminder_days"),r.getBoolean("email_reminders"),r.getBoolean("notify_contacts"),r.getInt("retention_days"),
      time(r,"retention_enabled_at"),time(r,"last_reminded_at"),time(r,"delete_after"),r.getLong("revision"));
  }
  public Account find(Long user) { var rows=db.query("SELECT * FROM account_preservation WHERE user_id=?",this::map,user);return rows.isEmpty()?null:rows.getFirst(); }
  @Transactional
  public Account ensure(Long user) {
    var existing=find(user);if(existing!=null)return existing;
    var account=users.lockById(user);if(account==null)throw ApiException.notFound();
    existing=find(user);if(existing!=null)return existing;
    db.update("INSERT INTO account_preservation(user_id,last_active_at) VALUES(?,?)",user,now());return find(user);
  }
  public Account lock(Long user) {
    if(users.lockById(user)==null)throw ApiException.notFound();
    var account=find(user);if(account==null){db.update("INSERT INTO account_preservation(user_id,last_active_at) VALUES(?,?)",user,now());}
    return db.queryForObject("SELECT * FROM account_preservation WHERE user_id=? FOR UPDATE",this::map,user);
  }
  public boolean deleted(Long user) { var row=find(user);return row!=null&&row.state().equals("DELETED"); }
  public void notice(Long user,String key,String kind,String body,LocalDateTime now) {
    if(db.queryForObject("SELECT COUNT(*) FROM preservation_notice WHERE user_id=? AND event_key=?",Long.class,user,key)>0)return;
    db.update("INSERT INTO preservation_notice(user_id,event_key,kind,body,created_at) VALUES(?,?,?,?,?)",user,key,kind,body,now);
  }
}
