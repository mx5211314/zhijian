package cn.between.capsule;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class CapsuleStore {
  private final JdbcTemplate db;
  public CapsuleStore(JdbcTemplate db) { this.db=db; }
  public JdbcTemplate jdbc() { return db; }
  record Row(Long id,Long creatorId,Long circleId,String mode,String title,LocalDate opensOn,LocalDateTime opensAt,LocalDateTime createdAt,String requestKey,String requestHash) {}
  record Person(Long userId,Long memberId,boolean canWrite,boolean sealed) {}
  record Content(Long id,Long capsuleId,Long authorId,String body,LocalDateTime sealedAt,String requestKey,String requestHash) {}
  // DATETIME 存放 UTC 墙上时间，直接映射 java.time，避免 JDBC Timestamp 再按系统时区偏移。
  static final RowMapper<Row> ROW=(rs,n)->new Row(rs.getLong("id"),rs.getLong("creator_id"),rs.getObject("circle_id",Long.class),rs.getString("mode"),rs.getString("title"),rs.getObject("opens_on",LocalDate.class),rs.getObject("opens_at",LocalDateTime.class),rs.getObject("created_at",LocalDateTime.class),rs.getString("request_key"),rs.getString("request_hash"));
  static final RowMapper<Content> CONTENT=(rs,n)->new Content(rs.getLong("id"),rs.getLong("capsule_id"),rs.getLong("author_id"),rs.getString("body"),rs.getObject("sealed_at",LocalDateTime.class),rs.getString("request_key"),rs.getString("request_hash"));
  Row find(Long id,boolean lock) { return db.query("SELECT * FROM time_capsule WHERE id=?"+(lock?" FOR UPDATE":""),ROW,id).stream().findFirst().orElse(null); }
  Row previous(Long user,String key) { return db.query("SELECT * FROM time_capsule WHERE creator_id=? AND request_key=?",ROW,user,key).stream().findFirst().orElse(null); }
  List<Person> people(Long id) { return db.query("SELECT p.*,e.id AS entry_id FROM capsule_participant p LEFT JOIN capsule_entry e ON e.capsule_id=p.capsule_id AND e.author_id=p.user_id WHERE p.capsule_id=? ORDER BY p.user_id",(rs,n)->new Person(rs.getLong("user_id"),rs.getObject("member_id",Long.class),rs.getBoolean("can_write"),rs.getObject("entry_id")!=null),id); }
  Content content(Long id,Long user) { return db.query("SELECT * FROM capsule_entry WHERE capsule_id=? AND author_id=?",CONTENT,id,user).stream().findFirst().orElse(null); }
  long insert(String sql,Object... values) {
    var keys=new GeneratedKeyHolder();
    db.update(connection->{var statement=connection.prepareStatement(sql,Statement.RETURN_GENERATED_KEYS);for(int i=0;i<values.length;i++) statement.setObject(i+1,values[i]);return statement;},keys);
    return Objects.requireNonNull(keys.getKey()).longValue();
  }
}
