package cn.between.social;

import java.sql.PreparedStatement;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

/** 社交模块的参数化查询；不接收客户端 SQL 片段。 */
@Repository
public class SocialRepository {
  private final JdbcTemplate jdbc;
  public SocialRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }
  public <T> List<T> list(Class<T> type, String sql, Object... args) {
    return jdbc.query(sql, new DataClassRowMapper<>(type), args);
  }
  public <T> T one(Class<T> type, String sql, Object... args) {
    var rows = list(type, sql, args);
    return rows.isEmpty() ? null : rows.getFirst();
  }
  public long count(String sql, Object... args) { return Objects.requireNonNull(jdbc.queryForObject(sql, Long.class, args)); }
  public int update(String sql, Object... args) { return jdbc.update(sql, args); }
  public long insert(String sql, Object... args) {
    var key = new GeneratedKeyHolder();
    jdbc.update(connection -> {
      PreparedStatement statement = connection.prepareStatement(sql, new String[]{"id"});
      for (int i = 0; i < args.length; i++) statement.setObject(i + 1, args[i]);
      return statement;
    }, key);
    return Objects.requireNonNull(key.getKey()).longValue();
  }
}
