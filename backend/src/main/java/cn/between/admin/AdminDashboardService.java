package cn.between.admin;

import static cn.between.admin.AdminDashboardContracts.*;

import cn.between.common.ApiException;
import cn.between.operations.OperationsContracts;
import cn.between.operations.OperationsRepository;
import cn.between.operations.OperationsService;
import java.io.IOException;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 站点统计仅返回聚合和管理事件，不读取圈子正文或申请详情。 */
@Service
public class AdminDashboardService {

  private static final Set<String> PUBLICATION_ACTIONS = Set.of(
    "ANNOUNCEMENT_PUBLISH",
    "ANNOUNCEMENT_WITHDRAW",
    "ANNOUNCEMENT_HISTORY_IMPORT"
  );
  private final AdminPolicy admin;
  private final JdbcTemplate jdbc;
  private final OperationsService operations;
  private final OperationsRepository rows;

  public AdminDashboardService(
    AdminPolicy admin,
    JdbcTemplate jdbc,
    OperationsService operations,
    OperationsRepository rows
  ) {
    this.admin = admin;
    this.jdbc = jdbc;
    this.operations = operations;
    this.rows = rows;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Overview overview(Long actor) {
    admin.require(actor);
    Instant now = Instant.now();
    return new Overview(
      count("SELECT COUNT(*) FROM app_user"),
      count("SELECT COUNT(*) FROM circle"),
      count("SELECT COUNT(*) FROM circle WHERE status='ACTIVE'"),
      count("SELECT COUNT(*) FROM circle WHERE status='ARCHIVED'"),
      count(
        "SELECT COUNT(*) FROM circle_join_request r " +
          "JOIN circle c ON c.id=r.circle_id " +
          "JOIN circle_invite i ON i.id=r.invite_id AND i.circle_id=c.id " +
          "WHERE r.status='PENDING' AND c.status='ACTIVE' " +
          "AND i.revoked=FALSE AND i.expires_at>?",
        Timestamp.valueOf(LocalDateTime.ofInstant(now, ZoneOffset.UTC))
      ),
      count("SELECT COUNT(*) FROM site_announcement WHERE status='PUBLISHED'"),
      count("SELECT COUNT(*) FROM site_announcement WHERE status='DRAFT'"),
      count("SELECT COUNT(*) FROM site_announcement WHERE status='WITHDRAWN'"),
      now
    );
  }

  public OperationsContracts.Storage storage(Long actor) throws IOException {
    admin.require(actor);
    return operations.storage();
  }

  public OperationsContracts.Page<OperationsContracts.Fault> errors(
    Long actor,
    Long cursor,
    String category
  ) {
    admin.require(actor);
    validateCursor(cursor);
    return rows.faults(cursor, category);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page<Publication> publications(
    Long actor,
    Long cursor,
    String action
  ) {
    admin.require(actor);
    validateCursor(cursor);
    if (!action.isEmpty() && !PUBLICATION_ACTIONS.contains(action)) {
      throw ApiException.bad("公告事件筛选无效");
    }
    var parameters = new ArrayList<Object>();
    parameters.add(cursor == null ? Long.MAX_VALUE : cursor);
    if (!action.isEmpty()) parameters.add(action);
    var items = jdbc.query(
      "SELECT a.id,a.actor_id,u.display_name,a.announcement_id,a.action,a.created_at," +
        "s.title,s.status,s.occurred_on,s.historical FROM admin_audit a " +
        "LEFT JOIN app_user u ON u.id=a.actor_id " +
        "LEFT JOIN site_announcement s ON s.id=a.announcement_id " +
        "WHERE a.id<? AND a.action IN ('ANNOUNCEMENT_PUBLISH'," +
        "'ANNOUNCEMENT_WITHDRAW','ANNOUNCEMENT_HISTORY_IMPORT')" +
        (action.isEmpty() ? "" : " AND a.action=?") +
        " ORDER BY a.id DESC LIMIT 21",
      (r, n) -> {
        var day = r.getDate("occurred_on");
        return new Publication(
          r.getLong("id"),
          r.getLong("actor_id"),
          r.getString("display_name"),
          nullableId(r, "announcement_id"),
          r.getString("title"),
          r.getString("status"),
          day == null ? null : day.toLocalDate(),
          r.getBoolean("historical"),
          r.getString("action"),
          instant(r)
        );
      },
      parameters.toArray()
    );
    return new Page<>(
      items.stream().limit(20).toList(),
      items.size() > 20 ? items.get(19).id() : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page<Audit> audits(Long actor, Long cursor, String action) {
    admin.require(actor);
    validateCursor(cursor);
    if (!action.isEmpty() && !action.matches("[A-Z_]{1,40}")) {
      throw ApiException.bad("操作类型不正确");
    }
    var parameters = new ArrayList<Object>();
    parameters.add(cursor == null ? Long.MAX_VALUE : cursor);
    if (!action.isEmpty()) parameters.add(action);
    var items = jdbc.query(
      "SELECT a.id,a.actor_id,u.display_name,a.announcement_id,a.operations_target," +
        "a.action,a.created_at FROM admin_audit a " +
        "LEFT JOIN app_user u ON u.id=a.actor_id WHERE a.id<?" +
        (action.isEmpty() ? "" : " AND a.action=?") +
        " ORDER BY a.id DESC LIMIT 21",
      (r, n) ->
        new Audit(
          r.getLong("id"),
          r.getLong("actor_id"),
          r.getString("display_name"),
          nullableId(r, "announcement_id"),
          r.getString("operations_target"),
          r.getString("action"),
          instant(r)
        ),
      parameters.toArray()
    );
    return new Page<>(
      items.stream().limit(20).toList(),
      items.size() > 20 ? items.get(19).id() : null
    );
  }

  private long count(String sql, Object... parameters) {
    return Objects.requireNonNull(
      jdbc.queryForObject(sql, Long.class, parameters)
    );
  }

  private static void validateCursor(Long cursor) {
    if (cursor != null && cursor < 1) throw ApiException.bad("分页位置无效");
  }

  private static Long nullableId(ResultSet r, String column)
    throws SQLException {
    long value = r.getLong(column);
    return r.wasNull() ? null : value;
  }

  private static Instant instant(ResultSet r) throws SQLException {
    return r
      .getTimestamp("created_at")
      .toLocalDateTime()
      .toInstant(ZoneOffset.UTC);
  }
}
