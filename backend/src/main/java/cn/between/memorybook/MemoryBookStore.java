package cn.between.memorybook;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Component;
import org.mybatis.spring.SqlSessionTemplate;

@Component
public class MemoryBookStore {
  final JdbcTemplate db;
  private final SqlSessionTemplate sessions;
  public MemoryBookStore(JdbcTemplate db, SqlSessionTemplate sessions) { this.db = db; this.sessions=sessions; }
  // 本模块使用 JDBC 保存编排，来源使用既有 Mapper；跨两者重读前清掉会话内旧快照。
  void refreshSources() { sessions.clearCache(); }
  record Book(Long id, Long ownerId, Long circleId, String kind, String title, String description,
    LocalDate from, LocalDate to, String coverMediaId, String status, long revision, LocalDateTime updatedAt) {}
  record Entry(Long id, Long bookId, Long postId, long sourceRevision, String title, String body,
    String chapter, String mediaIds, int sortOrder) {}
  record Submission(Long id, Long bookId, Long postId, Long authorId, long sourceRevision, String status, Long entryId) {}
  static Book book(ResultSet r, int n) throws SQLException {
    return new Book(r.getLong("id"),r.getLong("owner_id"),r.getObject("circle_id",Long.class),
      r.getString("kind"),r.getString("title"),r.getString("description"),r.getObject("from_date",LocalDate.class),
      r.getObject("to_date",LocalDate.class),r.getString("cover_media_id"),r.getString("status"),r.getLong("revision"),r.getObject("updated_at",LocalDateTime.class));
  }
  Book find(Long id) { return db.query("SELECT * FROM memory_book WHERE id=?",MemoryBookStore::book,id).stream().findFirst().orElse(null); }
  Book lock(Long id) { return db.query("SELECT * FROM memory_book WHERE id=? FOR UPDATE",MemoryBookStore::book,id).stream().findFirst().orElse(null); }
  List<Entry> entries(Long id) {
    return db.query("SELECT * FROM memory_book_entry WHERE book_id=? ORDER BY sort_order,id",(r,n)->
      new Entry(r.getLong("id"),r.getLong("book_id"),r.getLong("post_id"),r.getLong("source_revision"),r.getString("title"),
        r.getString("body"),r.getString("chapter"),r.getString("media_ids"),r.getInt("sort_order")),id);
  }
  List<Submission> submissions(Long id) {
    return db.query("SELECT * FROM memory_book_submission WHERE book_id=? ORDER BY id DESC",(r,n)->
      new Submission(r.getLong("id"),r.getLong("book_id"),r.getLong("post_id"),r.getLong("author_id"),
        r.getLong("source_revision"),r.getString("status"),r.getObject("entry_id",Long.class)),id);
  }
  boolean invited(Long book,Long user) { return db.queryForObject("SELECT COUNT(*) FROM memory_book_invitation WHERE book_id=? AND user_id=?",Long.class,book,user)>0; }
  long insert(String sql,Object... values) {
    var key=new GeneratedKeyHolder();
    db.update(c->{ var s=c.prepareStatement(sql,Statement.RETURN_GENERATED_KEYS); for(int i=0;i<values.length;i++) s.setObject(i+1,values[i]); return s;},key);
    return Objects.requireNonNull(key.getKey()).longValue();
  }
  void touch(Long id) { db.update("UPDATE memory_book SET revision=revision+1,status='DRAFT',updated_at=? WHERE id=?",now(),id); }
  static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
}
