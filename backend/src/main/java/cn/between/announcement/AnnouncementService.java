package cn.between.announcement;

import cn.between.admin.AdminPolicy;
import cn.between.announcement.AnnouncementContracts.*;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AnnouncementService {

  private final SiteAnnouncementMapper announcements;
  private final AnnouncementReadMapper reads;
  private final AdminAuditMapper audits;
  private final AppUserMapper users;
  private final AdminPolicy admin;
  private final cn.between.help.HelpService help;

  public AnnouncementService(
    SiteAnnouncementMapper announcements,
    AnnouncementReadMapper reads,
    AdminAuditMapper audits,
    AppUserMapper users,
    AdminPolicy admin,
    cn.between.help.HelpService help
  ) {
    this.announcements = announcements;
    this.reads = reads;
    this.audits = audits;
    this.users = users;
    this.admin = admin;
    this.help = help;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public PublicPage list(
    Long userId,
    String kind,
    String order,
    String cursor
  ) {
    requireUser(userId);
    validateFilter(kind, order);
    var q = published(kind);
    if (cursor != null && !cursor.isBlank()) {
      var edge = decode(cursor, kind, order);
      if (order.equals("oldest")) q.and(w ->
        w
          .gt("occurred_on", edge.date())
          .or(n -> n.eq("occurred_on", edge.date()).gt("id", edge.id()))
      );
      else q.and(w ->
        w
          .lt("occurred_on", edge.date())
          .or(n -> n.eq("occurred_on", edge.date()).lt("id", edge.id()))
      );
    }
    if (order.equals("oldest")) q.orderByAsc("occurred_on", "id");
    else q.orderByDesc("occurred_on", "id");
    var rows = announcements.selectList(q.last("LIMIT 13"));
    var page = rows.subList(0, Math.min(rows.size(), 12));
    return new PublicPage(
      page
        .stream()
        .map(row -> view(row, userId))
        .toList(),
      rows.size() > 12 ? encode(page.getLast(), kind, order) : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public PublicView detail(Long userId, Long id) {
    requireUser(userId);
    return view(requirePublished(id), userId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Summary summary(Long userId) {
    requireUser(userId);
    long unread = announcements.selectCount(
      actionable(userId).notInSql(
        "id",
        "SELECT r.announcement_id FROM announcement_read r JOIN site_announcement a ON a.id=r.announcement_id WHERE r.user_id=" +
          userId.longValue() +
          " AND r.read_revision>=a.revision"
      )
    );
    var rows = announcements.selectList(
      published("all").orderByDesc("occurred_on", "id").last("LIMIT 3")
    );
    return new Summary(
      unread,
      rows
        .stream()
        .map(row -> view(row, userId))
        .toList()
    );
  }

  public List<ReadItem> unreadItems(Long userId) {
    requireUser(userId);
    return announcements.selectList(actionable(userId).notInSql("id",
      "SELECT r.announcement_id FROM announcement_read r JOIN site_announcement a ON a.id=r.announcement_id WHERE r.user_id="
      + userId.longValue() + " AND r.read_revision>=a.revision").orderByAsc("id"))
      .stream().map(a -> new ReadItem(a.id,a.revision)).toList();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public AdminPage managed(Long userId, String status, Long cursor) {
    admin.require(userId);
    if (
      !Set.of("all", "DRAFT", "PUBLISHED", "WITHDRAWN").contains(status) ||
      (cursor != null && cursor < 1)
    ) throw ApiException.bad("公告筛选或分页位置无效");
    var q = new QueryWrapper<SiteAnnouncement>();
    if (!status.equals("all")) q.eq("status", status);
    if (cursor != null) q.lt("id", cursor);
    var rows = announcements.selectList(q.orderByDesc("id").last("LIMIT 13"));
    var page = rows.subList(0, Math.min(rows.size(), 12));
    return new AdminPage(
      page.stream().map(AnnouncementService::adminView).toList(),
      rows.size() > 12 ? page.getLast().id : null
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public AdminView create(Long userId, Create input) {
    admin.requireLocked(userId);
    validate(input.content());
    if (
      input.requestKey() == null ||
      !input
        .requestKey()
        .matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    ) throw ApiException.bad("公告请求编号无效");
    var hash = fingerprint(input.content());
    var old = announcements.selectOne(
      new QueryWrapper<SiteAnnouncement>()
        .eq("creator_id", userId)
        .eq("request_key", input.requestKey())
    );
    if (old != null) {
      if (!old.requestHash.equals(hash)) throw changed(
        "请求已用于另一份公告，请重新打开编辑器"
      );
      return adminView(old);
    }
    var row = new SiteAnnouncement();
    apply(row, input.content());
    row.creatorId = row.updatedBy = userId;
    row.status = "DRAFT";
    row.revision = 0L;
    row.requestKey = input.requestKey();
    row.requestHash = hash;
    row.createdAt = row.updatedAt = now();
    announcements.insert(row);
    audit(userId, row.id, "ANNOUNCEMENT_CREATE");
    return adminView(row);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public AdminView edit(Long userId, Long id, Edit input) {
    admin.requireLocked(userId);
    var row = locked(id);
    revision(row, input.revision());
    validate(input.content());
    apply(row, input.content());
    save(row, userId);
    audit(userId, id, "ANNOUNCEMENT_EDIT");
    return adminView(row);
  }

  /** 只在管理员明确提交后补录，不随部署或启动自动发布历史。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ImportResult importHistory(Long userId, List<HistoricalEntry> items) {
    admin.requireLocked(userId);
    if (items == null || items.size() > 30) throw ApiException.bad(
      "一次最多补录 30 条历史更新"
    );
    for (var entry : items) {
      if (
        entry == null ||
        entry.sourceKey() == null ||
        !entry.sourceKey().matches("[a-z0-9-]{3,100}")
      ) throw ApiException.bad("历史来源编号无效");
      validate(entry.content());
      if (!entry.content().historical()) throw ApiException.bad(
        "历史补录必须明确标记为历史更新"
      );
    }
    int imported = 0,
      skipped = 0;
    var ids = new ArrayList<Long>();
    for (var entry : items) {
      var existing = announcements.selectOne(
        new QueryWrapper<SiteAnnouncement>().eq("source_key", entry.sourceKey())
      );
      if (existing != null) {
        ids.add(existing.id);
        skipped++;
        continue;
      }
      var row = new SiteAnnouncement();
      apply(row, entry.content());
      row.creatorId = row.updatedBy = userId;
      row.status = "PUBLISHED";
      row.revision = 1L;
      row.historical = true;
      row.sourceKey = entry.sourceKey();
      row.requestKey = UUID.randomUUID().toString();
      row.requestHash = fingerprint(entry.content());
      row.createdAt = row.updatedAt = row.publishedAt = now();
      announcements.insert(row);
      audit(userId, row.id, "ANNOUNCEMENT_HISTORY_IMPORT");
      ids.add(row.id);
      imported++;
    }
    return new ImportResult(imported, skipped, ids);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public AdminView publish(Long userId, Long id, Long expected) {
    admin.requireLocked(userId);
    var row = locked(id);
    revision(row, expected);
    if (row.status.equals("PUBLISHED")) throw ApiException.bad(
      "这条公告已经发布"
    );
    help.requirePublished(row.helpArticleId);
    row.status = "PUBLISHED";
    if (row.publishedAt == null) row.publishedAt = now();
    save(row, userId);
    audit(userId, id, "ANNOUNCEMENT_PUBLISH");
    return adminView(row);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public AdminView withdraw(Long userId, Long id, Long expected) {
    admin.requireLocked(userId);
    var row = locked(id);
    revision(row, expected);
    if (!row.status.equals("PUBLISHED")) throw ApiException.bad(
      "只能撤回已发布的公告"
    );
    row.status = "WITHDRAWN";
    save(row, userId);
    audit(userId, id, "ANNOUNCEMENT_WITHDRAW");
    return adminView(row);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void deleteDraft(Long userId, Long id, Long expected) {
    admin.requireLocked(userId);
    var row = locked(id);
    revision(row, expected);
    if (!row.status.equals("DRAFT")) throw ApiException.bad(
      "已发布过的公告只能撤回，不能永久删除"
    );
    audit(userId, id, "ANNOUNCEMENT_DELETE_DRAFT");
    announcements.deleteById(id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReadResult read(Long userId, Long id, Long expected) {
    requireLockedUser(userId);
    var row = locked(id);
    if (!row.status.equals("PUBLISHED")) throw ApiException.notFound();
    revision(row, expected);
    mark(row, userId);
    return new ReadResult(List.of(id));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReadResult readBatch(Long userId, List<ReadItem> items) {
    requireLockedUser(userId);
    if (items == null || items.size() > 80) throw ApiException.bad(
      "一次最多标记 80 条公告"
    );
    var seen = new TreeMap<Long, Long>();
    for (var item : items) {
      if (
        item == null ||
        item.id() == null ||
        item.id() < 1 ||
        item.revision() == null ||
        item.revision() < 0
      ) throw ApiException.bad("公告已读版本无效");
      seen.put(item.id(), item.revision());
    }
    var marked = new ArrayList<Long>();
    for (var entry : seen.entrySet()) {
      var row = announcements.lockById(entry.getKey());
      if (
        row == null ||
        !row.status.equals("PUBLISHED") ||
        !row.revision.equals(entry.getValue())
      ) continue;
      mark(row, userId);
      marked.add(row.id);
    }
    return new ReadResult(marked);
  }

  private void mark(SiteAnnouncement row, Long userId) {
    var old = reads.selectOne(
      new QueryWrapper<AnnouncementRead>()
        .eq("user_id", userId)
        .eq("announcement_id", row.id)
    );
    if (old == null) {
      old = new AnnouncementRead();
      old.userId = userId;
      old.announcementId = row.id;
      old.readRevision = row.revision;
      old.readAt = now();
      reads.insert(old);
    } else if (old.readRevision < row.revision) {
      old.readRevision = row.revision;
      old.readAt = now();
      reads.updateById(old);
    }
  }

  private void requireUser(Long userId) {
    if (
      userId == null || users.selectById(userId) == null
    ) throw ApiException.notFound();
  }

  private void requireLockedUser(Long userId) {
    if (
      userId == null || users.lockById(userId) == null
    ) throw ApiException.notFound();
  }

  private SiteAnnouncement requirePublished(Long id) {
    var row = announcements.selectById(id);
    if (
      row == null || !row.status.equals("PUBLISHED")
    ) throw ApiException.notFound();
    return row;
  }

  private SiteAnnouncement locked(Long id) {
    var row = announcements.lockById(id);
    if (row == null) throw ApiException.notFound();
    return row;
  }

  private static void revision(SiteAnnouncement row, Long expected) {
    if (expected == null || expected < 0) throw ApiException.bad(
      "公告版本无效"
    );
    if (!row.revision.equals(expected)) throw changed(
      "公告已被更新，请读取最新内容再操作"
    );
  }

  private static ApiException changed(String message) {
    return new ApiException(
      HttpStatus.CONFLICT,
      "ANNOUNCEMENT_CHANGED",
      message
    );
  }

  private void save(SiteAnnouncement row, Long userId) {
    row.updatedBy = userId;
    row.revision++;
    row.updatedAt = now();
    announcements.updateById(row);
  }

  private void audit(Long userId, Long id, String action) {
    var row = new AdminAudit();
    row.actorId = userId;
    row.announcementId = id;
    row.action = action;
    row.createdAt = now();
    audits.insert(row);
  }

  private static QueryWrapper<SiteAnnouncement> published(String kind) {
    var q = new QueryWrapper<SiteAnnouncement>().eq("status", "PUBLISHED");
    if (!kind.equals("all")) q.eq("kind", kind);
    return q;
  }

  /** 历史功能更新只供回看；正式通知继续提醒，不伪造用户已读。 */
  private QueryWrapper<SiteAnnouncement> actionable(Long userId) {
    var user = users.selectById(userId);
    if (user == null) throw ApiException.notFound();
    return published("all").and(q -> q.eq("kind", "NOTICE").or(update ->
      update.eq("kind", "UPDATE").eq("historical", false).ge("published_at", user.createdAt)
    ));
  }

  private PublicView view(SiteAnnouncement row, Long userId) {
    var read = reads.selectOne(
      new QueryWrapper<AnnouncementRead>()
        .eq("user_id", userId)
        .eq("announcement_id", row.id)
    );
    return new PublicView(
      row.id,
      row.title,
      row.summary,
      row.body,
      row.kind,
      row.occurredOn,
      utc(row.publishedAt),
      utc(row.updatedAt),
      row.revision,
      Boolean.TRUE.equals(row.historical),
      read != null && read.readRevision >= row.revision,
      row.kind.equals("NOTICE") || (!Boolean.TRUE.equals(row.historical) &&
        row.publishedAt != null && !row.publishedAt.isBefore(users.selectById(userId).createdAt)),
      help.publicLink(row.helpArticleId)
    );
  }

  private static AdminView adminView(SiteAnnouncement row) {
    return new AdminView(
      row.id,
      row.title,
      row.summary,
      row.body,
      row.kind,
      row.status,
      row.occurredOn,
      utc(row.publishedAt),
      utc(row.updatedAt),
      row.revision,
      Boolean.TRUE.equals(row.historical),
      row.sourceKey,
      row.helpArticleId
    );
  }

  private void validate(Content input) {
    if (
      input == null ||
      input.title() == null ||
      input.title().isBlank() ||
      input.title().length() > 100 ||
      input.summary() == null ||
      input.summary().length() > 240 ||
      input.body() == null ||
      input.body().isBlank() ||
      input.body().length() > 10000 ||
      !Set.of("UPDATE", "NOTICE").contains(Objects.toString(input.kind(), ""))
    ) throw ApiException.bad("请填写完整的公告标题、类型和正文");
    if (
      input.occurredOn() == null ||
      input.occurredOn().getYear() < 2000 ||
      input.occurredOn().isAfter(LocalDate.now(ZoneId.of("Asia/Shanghai")))
    ) throw ApiException.bad(
      "公告日期应为已发生的日期，不能提前宣称功能已完成"
    );
    help.requirePublished(input.helpArticleId());
  }

  private static void apply(SiteAnnouncement row, Content input) {
    row.title = input.title().strip();
    row.summary = input.summary().strip();
    row.body = input.body().strip();
    row.helpArticleId = input.helpArticleId();
    row.kind = input.kind();
    row.occurredOn = input.occurredOn();
    row.historical = input.historical();
  }

  private static String fingerprint(Content input) {
    var text = new StringBuilder();
    for (var value : List.of(
      input.title().strip(),
      input.summary().strip(),
      input.body().strip(),
      input.kind(),
      input.occurredOn().toString(),
      String.valueOf(input.historical())
    ))
      text.append(value.length()).append(':').append(value);
    if (input.helpArticleId() != null) text.append("|help:").append(input.helpArticleId());
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          text.toString().getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static LocalDateTime now() {
    return LocalDateTime.now(Clock.systemUTC()).truncatedTo(
      java.time.temporal.ChronoUnit.MICROS
    );
  }

  private static OffsetDateTime utc(LocalDateTime date) {
    return date == null ? null : date.atOffset(ZoneOffset.UTC);
  }

  private record Cursor(LocalDate date, long id) {}

  private static void validateFilter(String kind, String order) {
    if (
      !Set.of("all", "UPDATE", "NOTICE").contains(kind) ||
      !Set.of("newest", "oldest").contains(order)
    ) throw ApiException.bad("公告筛选或排序无效");
  }

  private static String encode(
    SiteAnnouncement row,
    String kind,
    String order
  ) {
    return Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(
        (
          "v1|" +
          kind +
          "|" +
          order +
          "|" +
          row.occurredOn +
          "|" +
          row.id
        ).getBytes(StandardCharsets.UTF_8)
      );
  }

  private static Cursor decode(String cursor, String kind, String order) {
    try {
      if (
        cursor.length() > 150 || !cursor.matches("[A-Za-z0-9_-]+")
      ) throw new IllegalArgumentException();
      var parts = new String(
        Base64.getUrlDecoder().decode(cursor),
        StandardCharsets.UTF_8
      ).split("\\|", -1);
      if (
        parts.length != 5 ||
        !parts[0].equals("v1") ||
        !parts[1].equals(kind) ||
        !parts[2].equals(order)
      ) throw new IllegalArgumentException();
      var date = LocalDate.parse(parts[3]);
      long id = Long.parseLong(parts[4]);
      if (
        id < 1 || date.getYear() < 2000 || date.getYear() > 9999
      ) throw new IllegalArgumentException();
      return new Cursor(date, id);
    } catch (RuntimeException invalid) {
      throw ApiException.bad("公告分页位置无效，请重新加载");
    }
  }
}
