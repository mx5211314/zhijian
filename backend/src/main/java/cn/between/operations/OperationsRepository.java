package cn.between.operations;

import static cn.between.operations.OperationsContracts.*;

import cn.between.admin.AdminPolicy;
import cn.between.common.ApiException;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class OperationsRepository {

  private final JdbcTemplate jdbc;
  private final AdminPolicy admin;

  public OperationsRepository(JdbcTemplate jdbc, AdminPolicy admin) {
    this.jdbc = jdbc;
    this.admin = admin;
  }

  public JdbcTemplate jdbc() {
    return jdbc;
  }

  static Instant instant(ResultSet r, String name) throws SQLException {
    var value = r.getTimestamp(name);
    return value == null
      ? null
      : value.toLocalDateTime().toInstant(ZoneOffset.UTC);
  }

  static Timestamp time(Instant value) {
    return Timestamp.valueOf(LocalDateTime.ofInstant(value, ZoneOffset.UTC));
  }

  public Maintenance maintenance() {
    return jdbc.queryForObject(
      "SELECT * FROM site_operations_settings WHERE id=1",
      (r, n) ->
        new Maintenance(
          r.getBoolean("enabled"),
          Mode.valueOf(r.getString("mode")),
          r.getString("message"),
          r.getInt("retention_days"),
          r.getLong("revision"),
          instant(r, "updated_at")
        )
    );
  }

  @Transactional
  public Maintenance update(Long actor, MaintenanceInput input) {
    admin.requireLocked(actor);
    int changed = jdbc.update(
      "UPDATE site_operations_settings SET enabled=?,mode=?,message=?,retention_days=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?",
      input.enabled(),
      input.mode().name(),
      input.message().strip(),
      input.retentionDays(),
      time(Instant.now()),
      input.revision()
    );
    if (changed != 1) throw new ApiException(
      HttpStatus.CONFLICT,
      "OPERATIONS_STALE",
      "维护配置已被更新，请刷新后再修改"
    );
    audit(actor, "OPERATIONS_MAINTENANCE");
    return maintenance();
  }

  public void audit(Long actor, String action) {
    audit(actor, action, null);
  }

  public void audit(Long actor, String action, String target) {
    jdbc.update(
      "INSERT INTO admin_audit(actor_id,action,operations_target,created_at) VALUES(?,?,?,?)",
      actor,
      action,
      target,
      time(Instant.now())
    );
  }

  public List<Backup> backups() {
    return jdbc.query(
      "SELECT * FROM site_operations_backup ORDER BY created_at DESC,id DESC LIMIT 50",
      OperationsRepository::backup
    );
  }

  static Backup backup(ResultSet r, int n) throws SQLException {
    return new Backup(
      r.getString("id"),
      r.getString("status"),
      r.getString("verification"),
      r.getLong("bytes"),
      r.getInt("table_count"),
      r.getLong("row_count"),
      r.getLong("file_count"),
      instant(r, "created_at"),
      instant(r, "completed_at"),
      instant(r, "expires_at"),
      instant(r, "verified_at"),
      r.getString("result")
    );
  }

  public Backup backup(String id) {
    var rows = jdbc.query(
      "SELECT * FROM site_operations_backup WHERE id=?",
      OperationsRepository::backup,
      id
    );
    if (rows.isEmpty()) throw ApiException.notFound();
    return rows.getFirst();
  }

  public List<Drill> drills() {
    return jdbc.query(
      "SELECT * FROM site_operations_drill ORDER BY created_at DESC,id DESC LIMIT 30",
      (r, n) ->
        new Drill(
          r.getString("id"),
          r.getString("backup_id"),
          r.getString("status"),
          r.getInt("table_count"),
          r.getLong("row_count"),
          r.getLong("file_count"),
          instant(r, "created_at"),
          instant(r, "completed_at"),
          instant(r, "expires_at"),
          r.getString("result")
        )
    );
  }

  public FaultSummary faultSummary() {
    var since = Instant.now().minus(Duration.ofDays(7));
    var counts = new HashMap<String, Long>();
    jdbc.query(
      "SELECT category,COUNT(*) AS total FROM site_operations_fault WHERE created_at>=? GROUP BY category",
      r -> {
        counts.put(r.getString("category"), r.getLong("total"));
      },
      time(since)
    );
    return new FaultSummary(
      counts.getOrDefault("API", 0L),
      counts.getOrDefault("UPLOAD", 0L),
      counts.getOrDefault("MAIL", 0L),
      since
    );
  }

  public Page<Fault> faults(Long cursor, String category) {
    if (
      !category.isEmpty() && !Set.of("API", "UPLOAD", "MAIL").contains(category)
    ) throw ApiException.bad("故障分类不正确");
    var rows = jdbc.query(
      "SELECT * FROM site_operations_fault WHERE id<?" +
        (category.isEmpty() ? "" : " AND category=?") +
        " ORDER BY id DESC LIMIT 31",
      (r, n) ->
        new Fault(
          r.getLong("id"),
          r.getString("category"),
          r.getString("code"),
          r.getString("route"),
          r.getString("request_id"),
          instant(r, "created_at")
        ),
      category.isEmpty()
        ? new Object[] { cursor == null ? Long.MAX_VALUE : cursor }
        : new Object[] { cursor == null ? Long.MAX_VALUE : cursor, category }
    );
    return new Page<>(
      rows.stream().limit(30).toList(),
      rows.size() > 30 ? rows.get(29).id() : null
    );
  }

  public Page<Audit> audits(Long cursor, String action) {
    if (
      !action.isEmpty() && !action.matches("[A-Z_]{1,40}")
    ) throw ApiException.bad("操作类型不正确");
    var rows = jdbc.query(
      "SELECT * FROM admin_audit WHERE id<?" +
        (action.isEmpty() ? "" : " AND action=?") +
        " ORDER BY id DESC LIMIT 31",
      (r, n) -> {
        long id = r.getLong("announcement_id");
        Long target = r.wasNull() ? null : id;
        return new Audit(
          r.getLong("id"),
          r.getLong("actor_id"),
          target,
          r.getString("operations_target"),
          r.getString("action"),
          instant(r, "created_at")
        );
      },
      action.isEmpty()
        ? new Object[] { cursor == null ? Long.MAX_VALUE : cursor }
        : new Object[] { cursor == null ? Long.MAX_VALUE : cursor, action }
    );
    return new Page<>(
      rows.stream().limit(30).toList(),
      rows.size() > 30 ? rows.get(29).id() : null
    );
  }
}
