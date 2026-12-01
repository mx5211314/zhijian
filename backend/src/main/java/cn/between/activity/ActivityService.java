package cn.between.activity;

import cn.between.activity.ActivityContracts.*;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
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
public class ActivityService {

  private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  private static final Set<String> RESPONSES = Set.of(
    "GOING",
    "TENTATIVE",
    "DECLINED"
  );
  private final CircleActivityMapper activities;
  private final ActivityRsvpMapper responses;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final cn.between.occasion.OccasionService occasions;

  public ActivityService(
    CircleActivityMapper activities,
    ActivityRsvpMapper responses,
    CircleMemberMapper members,
    AppUserMapper users,
    AccessPolicy access,
    BlockPolicy blocks,
    cn.between.occasion.OccasionService occasions
  ) {
    this.activities = activities;
    this.responses = responses;
    this.members = members;
    this.users = users;
    this.access = access;
    this.blocks = blocks;
    this.occasions = occasions;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ActivityPage list(
    Long circleId,
    Long userId,
    String filter,
    String cursor
  ) {
    var circle = access.requireCircle(circleId, userId);
    if (
      !Set.of("upcoming", "past", "cancelled").contains(filter)
    ) throw ApiException.bad("请选择有效的活动视图");
    var now = now();
    var query = new QueryWrapper<CircleActivity>()
      .eq("circle_id", circleId)
      .notInSql("creator_id", blocks.excludedSql(userId));
    switch (filter) {
      case "upcoming" -> query.eq("status", "PLANNED").gt("ends_at", now);
      case "past" -> query.and(q ->
        q
          .eq("status", "COMPLETED")
          .or(w -> w.eq("status", "PLANNED").le("ends_at", now))
      );
      case "cancelled" -> query.eq("status", "CANCELLED");
      default -> throw ApiException.bad("请选择有效的活动视图");
    }
    if (cursor != null && !cursor.isBlank()) {
      var before = decode(cursor, circleId, filter);
      if (filter.equals("upcoming")) query.and(q ->
        q
          .gt("starts_at", before.start())
          .or(w -> w.eq("starts_at", before.start()).gt("id", before.id()))
      );
      else query.and(q ->
        q
          .lt("starts_at", before.start())
          .or(w -> w.eq("starts_at", before.start()).lt("id", before.id()))
      );
    }
    if (filter.equals("upcoming")) query.orderByAsc("starts_at", "id");
    else query.orderByDesc("starts_at", "id");
    var rows = activities.selectList(query.last("LIMIT 13"));
    var visible = rows.subList(0, Math.min(12, rows.size()));
    return new ActivityPage(
      visible
        .stream()
        .map(a -> view(a, circle, userId, now))
        .toList(),
      rows.size() > 12 ? encode(visible.getLast(), filter) : null,
      utc(now)
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ActivityView detail(Long circleId, Long id, Long userId) {
    var circle = access.requireCircle(circleId, userId);
    return view(requireReadable(circleId, id, userId), circle, userId, now());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView create(Long circleId, Long userId, Create input) {
    var circle = access.requireActive(circleId, userId);
    validate(
      input.title(),
      input.description(),
      input.startsAt(),
      input.endsAt(),
      input.location()
    );
    if (
      input.requestKey() == null ||
      !input
        .requestKey()
        .matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    ) throw ApiException.bad("创建请求编号无效，请重新打开表单");
    validateDeadline(input.registrationDeadline(), input.startsAt());
    var hash = fingerprint(input);
    var existing = activities.selectOne(
      new QueryWrapper<CircleActivity>()
        .eq("circle_id", circleId)
        .eq("creator_id", userId)
        .eq("request_key", input.requestKey())
    );
    if (existing != null) {
      if (!existing.requestHash.equals(hash)) throw conflict(
        "这个请求已用于另一份活动，请重新打开表单",
        "ACTIVITY_REQUEST_REUSED"
      );
      return view(existing, circle, userId, now());
    }
    var activity = new CircleActivity();
    activity.circleId = circleId;
    activity.creatorId = userId;
    apply(
      activity,
      input.title(),
      input.description(),
      input.startsAt(),
      input.endsAt(),
      input.location()
    );
    activity.status = "PLANNED";
    activity.registrationDeadline = input.registrationDeadline()==null?null:toUtc(input.registrationDeadline());
    activity.cancelReason = "";
    activity.revision = 0L;
    activity.requestKey = input.requestKey();
    activity.requestHash = hash;
    activity.createdAt = now();
    activity.updatedAt = activity.createdAt;
    activities.insert(activity);
    return view(activity, circle, userId, activity.createdAt);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView edit(Long circleId, Long id, Long userId, Edit input) {
    var circle = access.requireActive(circleId, userId);
    var activity = requireLocked(circleId, id, userId);
    requireManager(activity, userId);
    revision(activity, input.revision());
    var now = now();
    if (!phase(activity, now).equals("UPCOMING")) throw ApiException.bad(
      "活动已经开始或结束，不能再修改约定"
    );
    validate(
      input.title(),
      input.description(),
      input.startsAt(),
      input.endsAt(),
      input.location()
    );
    if (!toUtc(input.startsAt()).isAfter(now)) throw ApiException.bad(
      "修改后的开始时间应在现在之后"
    );
    validateDeadline(input.registrationDeadline(),input.startsAt());
    boolean changed = !activity.startsAt.equals(toUtc(input.startsAt())) || !activity.endsAt.equals(toUtc(input.endsAt())) || !activity.location.equals(input.location().strip());
    apply(activity,input.title(),input.description(),input.startsAt(),input.endsAt(),input.location());
    activity.registrationDeadline=input.registrationDeadline()==null?null:toUtc(input.registrationDeadline());
    save(activity, now);
    if(changed) occasions.changed(activity,userId,false);
    return view(activity, circle, userId, now);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView cancel(
    Long circleId,
    Long id,
    Long userId,
    Cancel input
  ) {
    var circle = access.requireActive(circleId, userId);
    var activity = requireLocked(circleId, id, userId);
    requireManager(activity, userId);
    revision(activity, input.revision());
    if (
      input.reason() == null || input.reason().length() > 300
    ) throw ApiException.bad("取消说明最多 300 个字符");
    var now = now();
    var phase = phase(activity, now);
    if (!Set.of("UPCOMING", "ONGOING").contains(phase)) throw ApiException.bad(
      "活动已经结束或取消"
    );
    activity.status = "CANCELLED";
    activity.cancelReason = input.reason().strip();
    save(activity, now);
    occasions.changed(activity,userId,true);
    return view(activity, circle, userId, now);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView complete(
    Long circleId,
    Long id,
    Long userId,
    Long revision
  ) {
    var circle = access.requireActive(circleId, userId);
    var activity = requireLocked(circleId, id, userId);
    requireManager(activity, userId);
    revision(activity, revision);
    var now = now();
    if (!phase(activity, now).equals("ONGOING")) throw ApiException.bad(
      "只能将正在进行的活动提前标记结束"
    );
    activity.status = "COMPLETED";
    save(activity, now);
    return view(activity, circle, userId, now);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView respond(
    Long circleId,
    Long id,
    Long userId,
    String response
  ) {
    var circle = access.requireActive(circleId, userId);
    var activity = requireLocked(circleId, id, userId);
    validResponse(response);
    var now = now();
    requireRespondable(activity, now);
    if(activity.registrationDeadline!=null && !now.isBefore(activity.registrationDeadline)) throw ApiException.bad("报名已截止，仍可撤回已有回复");
    var member = membership(circleId, userId);
    if (member == null) throw ApiException.notFound();
    var row = responses.selectOne(
      new QueryWrapper<ActivityRsvp>()
        .eq("activity_id", id)
        .eq("member_id", member.id)
    );
    boolean changed = row == null || !row.response.equals(response);
    if (row == null) {
      row = new ActivityRsvp();
      row.activityId = id;
      row.memberId = member.id;
      row.response = response;
      row.createdAt = now;
      row.updatedAt = now;
      responses.insert(row);
    } else if (!row.response.equals(response)) {
      row.response = response;
      row.updatedAt = now;
      responses.updateById(row);
    }
    if(Set.of("GOING","TENTATIVE").contains(response)) occasions.defaultActivity(member.id,id);
    if (changed) occasions.registration(activity, userId, response);
    return view(activity, circle, userId, now);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ActivityView withdraw(Long circleId, Long id, Long userId) {
    var circle = access.requireActive(circleId, userId);
    var activity = requireLocked(circleId, id, userId);
    var now = now();
    requireRespondable(activity, now);
    var member = membership(circleId, userId);
    if (member == null) throw ApiException.notFound();
    int removed = responses.delete(
      new QueryWrapper<ActivityRsvp>()
        .eq("activity_id", id)
        .eq("member_id", member.id)
    );
    if (removed > 0) occasions.registration(activity, userId, "WITHDRAWN");
    return view(activity, circle, userId, now);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ParticipantPage participants(
    Long circleId,
    Long id,
    Long userId,
    String response,
    Long cursor
  ) {
    access.requireCircle(circleId, userId);
    requireReadable(circleId, id, userId);
    validResponse(response);
    if (cursor != null && cursor < 1) throw ApiException.bad(
      "报名分页位置无效，请重新加载"
    );
    var query = visibleResponses(circleId, id, userId).eq("response", response);
    if (cursor != null) query.gt("member_id", cursor);
    var rows = responses.selectList(
      query.orderByAsc("member_id").last("LIMIT 25")
    );
    var page = rows.subList(0, Math.min(24, rows.size()));
    var items = page
      .stream()
      .map(row -> {
        var member = members.selectById(row.memberId);
        return new Participant(
          access.userView(users.selectById(member.userId), userId),
          row.response
        );
      })
      .toList();
    return new ParticipantPage(
      items,
      rows.size() > 24 ? page.getLast().memberId : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MemoryTemplate memory(Long circleId, Long id, Long userId) {
    var circle = access.requireCircle(circleId, userId);
    var activity = requireReadable(circleId, id, userId);
    if (!circle.status.equals("ACTIVE")) throw ApiException.bad(
      "圈子已归档，恢复后才能写共同回忆"
    );
    if (!phase(activity, now()).equals("FINISHED")) throw ApiException.bad(
      "活动结束后再把这次见面记下来吧"
    );
    return new MemoryTemplate(
      circleId,
      activity.title,
      activity.startsAt
        .atOffset(ZoneOffset.UTC)
        .atZoneSameInstant(ZONE)
        .toLocalDate(),
      activity.location
    );
  }

  private ActivityView view(
    CircleActivity activity,
    Circle circle,
    Long userId,
    LocalDateTime now
  ) {
    var member = membership(circle.id, userId);
    if (member == null) throw ApiException.notFound();
    var mine = responses.selectOne(
      new QueryWrapper<ActivityRsvp>()
        .eq("activity_id", activity.id)
        .eq("member_id", member.id)
    );
    var phase = phase(activity, now);
    boolean active = circle.status.equals("ACTIVE");
    boolean manage =
      active &&
      (activity.creatorId.equals(userId) ||
        Set.of("OWNER", "ADMIN").contains(member.role));
    return new ActivityView(
      activity.id,
      activity.circleId,
      access.userView(users.selectById(activity.creatorId), userId),
      activity.title,
      activity.description,
      utc(activity.startsAt),
      utc(activity.endsAt),
      activity.location,
      activity.status,
      phase,
      activity.revision,
      activity.cancelReason,
      mine == null ? null : mine.response,
      count(circle.id, activity.id, userId, "GOING"),
      count(circle.id, activity.id, userId, "TENTATIVE"),
      count(circle.id, activity.id, userId, "DECLINED"),
      manage && phase.equals("UPCOMING"),
      manage && Set.of("UPCOMING", "ONGOING").contains(phase),
      manage && phase.equals("ONGOING"),
      active && Set.of("UPCOMING", "ONGOING").contains(phase) && (activity.registrationDeadline==null || now.isBefore(activity.registrationDeadline)),
      active && phase.equals("FINISHED"),
      activity.registrationDeadline==null?null:utc(activity.registrationDeadline),
      activity.registrationDeadline!=null && !now.isBefore(activity.registrationDeadline),
      active && mine!=null && Set.of("UPCOMING","ONGOING").contains(phase),
      occasions.preference(member.id,activity.id,true)
    );
  }

  private long count(Long circleId, Long id, Long userId, String response) {
    return responses.selectCount(
      visibleResponses(circleId, id, userId).eq("response", response)
    );
  }

  /** 子查询只插入服务端已认证的数字主键；统计与名单使用完全相同的成员和屏蔽范围。 */
  private QueryWrapper<ActivityRsvp> visibleResponses(
    Long circleId,
    Long id,
    Long userId
  ) {
    return new QueryWrapper<ActivityRsvp>()
      .eq("activity_id", id)
      .inSql(
        "member_id",
        "SELECT id FROM circle_member WHERE circle_id=" +
          circleId.longValue() +
          " AND user_id NOT IN (" +
          blocks.excludedSql(userId) +
          ")"
      );
  }

  private CircleActivity requireReadable(Long circleId, Long id, Long userId) {
    var row = activities.selectById(id);
    requireScope(row, circleId, userId);
    return row;
  }

  private CircleActivity requireLocked(Long circleId, Long id, Long userId) {
    var row = activities.lockById(id);
    requireScope(row, circleId, userId);
    return row;
  }

  private void requireScope(
    CircleActivity activity,
    Long circleId,
    Long userId
  ) {
    if (
      activity == null ||
      !activity.circleId.equals(circleId) ||
      !blocks.visible(userId, activity.creatorId)
    ) throw ApiException.notFound();
  }

  private CircleMember membership(Long circleId, Long userId) {
    return members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", userId)
    );
  }

  private void requireManager(CircleActivity activity, Long userId) {
    var member = membership(activity.circleId, userId);
    if (member == null) throw ApiException.notFound();
    if (
      !activity.creatorId.equals(userId) &&
      !Set.of("OWNER", "ADMIN").contains(member.role)
    ) throw ApiException.forbidden();
  }

  private static void revision(CircleActivity activity, Long expected) {
    if (expected == null || expected < 0) throw ApiException.bad(
      "请提供有效的活动版本"
    );
    if (!activity.revision.equals(expected)) throw conflict(
      "活动已被更新，请重新查看最新约定再操作",
      "ACTIVITY_CHANGED"
    );
  }

  private static ApiException conflict(String message, String code) {
    return new ApiException(HttpStatus.CONFLICT, code, message);
  }

  private void save(CircleActivity activity, LocalDateTime now) {
    activity.revision++;
    activity.updatedAt = now;
    activities.updateById(activity);
  }

  private static void validResponse(String response) {
    if (
      response == null || !RESPONSES.contains(response)
    ) throw ApiException.bad("请选择参加、待定或不参加");
  }

  private static void requireRespondable(
    CircleActivity activity,
    LocalDateTime now
  ) {
    if (
      !Set.of("UPCOMING", "ONGOING").contains(phase(activity, now))
    ) throw ApiException.bad("活动已结束或取消，不能再修改报名");
  }

  private static String phase(CircleActivity activity, LocalDateTime now) {
    if (activity.status.equals("CANCELLED")) return "CANCELLED";
    if (
      activity.status.equals("COMPLETED") || !activity.endsAt.isAfter(now)
    ) return "FINISHED";
    return activity.startsAt.isAfter(now) ? "UPCOMING" : "ONGOING";
  }

  private static void validateDeadline(OffsetDateTime deadline, OffsetDateTime start) {
    if(deadline==null) return;
    if(deadline.getSecond()!=0 || deadline.getNano()!=0 || deadline.getOffset().getTotalSeconds()%60!=0 || deadline.getYear()<2000 || deadline.getYear()>2100 || deadline.toInstant().isAfter(start.toInstant()))
      throw ApiException.bad("报名截止应精确到分钟且不晚于活动开始，年份为 2000 到 2100");
  }

  private static void validate(
    String title,
    String description,
    OffsetDateTime start,
    OffsetDateTime end,
    String location
  ) {
    if (
      title == null ||
      title.isBlank() ||
      title.length() > 80 ||
      description == null ||
      description.length() > 2000 ||
      location == null ||
      location.length() > 80
    ) throw ApiException.bad("请填写活动名称，说明和地点不要超过长度限制");
    if (start == null || end == null) throw ApiException.bad(
      "请选择开始和结束时间"
    );
    if (
      start.getSecond() != 0 ||
      start.getOffset().getTotalSeconds() % 60 != 0 ||
      start.getNano() != 0 ||
      end.getSecond() != 0 ||
      end.getOffset().getTotalSeconds() % 60 != 0 ||
      end.getNano() != 0
    ) throw ApiException.bad("活动时间请精确到分钟");
    var duration = Duration.between(start.toInstant(), end.toInstant());
    int year = start.atZoneSameInstant(ZONE).getYear();
    int endYear = end.atZoneSameInstant(ZONE).getYear();
    if (
      year < 2000 || year > 2100 || endYear < 2000 || endYear > 2100
    ) throw ApiException.bad("活动日期应在 2000 到 2100 年之间");
    if (duration.isNegative() || duration.isZero()) throw ApiException.bad(
      "结束时间应晚于开始时间"
    );
    if (duration.compareTo(Duration.ofDays(7)) > 0) throw ApiException.bad(
      "一次活动最多安排 7 天"
    );
  }

  private static void apply(
    CircleActivity row,
    String title,
    String description,
    OffsetDateTime start,
    OffsetDateTime end,
    String location
  ) {
    row.title = title.strip();
    row.description = description.strip();
    row.startsAt = toUtc(start);
    row.endsAt = toUtc(end);
    row.location = location.strip();
  }

  private static String fingerprint(Create input) {
    var fields = List.of(
      input.title().strip(),
      input.description().strip(),
      toUtc(input.startsAt()).toString(),
      toUtc(input.endsAt()).toString(),
      input.location().strip()
    );
    var value = new StringBuilder();
    fields.forEach(field ->
      value.append(field.length()).append(':').append(field)
    );
    if(input.registrationDeadline()!=null) { var field=toUtc(input.registrationDeadline()).toString(); value.append(field.length()).append(':').append(field); }
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          value.toString().getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static LocalDateTime toUtc(OffsetDateTime value) {
    return value.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
  }

  private static OffsetDateTime utc(LocalDateTime value) {
    return value.atOffset(ZoneOffset.UTC);
  }

  private static LocalDateTime now() {
    return LocalDateTime.now(Clock.systemUTC());
  }

  private record Cursor(LocalDateTime start, long id) {}

  private static String encode(CircleActivity activity, String filter) {
    String value =
      "v1|" +
      activity.circleId +
      "|" +
      filter +
      "|" +
      activity.startsAt +
      "|" +
      activity.id;
    return Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(value.getBytes(StandardCharsets.UTF_8));
  }

  private static Cursor decode(String cursor, Long circleId, String filter) {
    try {
      if (
        cursor.length() > 180 || !cursor.matches("[A-Za-z0-9_-]+")
      ) throw new IllegalArgumentException();
      var parts = new String(
        Base64.getUrlDecoder().decode(cursor),
        StandardCharsets.UTF_8
      ).split("\\|", -1);
      if (
        parts.length != 5 ||
        !parts[0].equals("v1") ||
        !parts[1].equals(circleId.toString()) ||
        !parts[2].equals(filter)
      ) throw new IllegalArgumentException();
      long id = Long.parseLong(parts[4]);
      var start = LocalDateTime.parse(parts[3]);
      if (
        id < 1 ||
        start.getYear() < 1999 ||
        start.getYear() > 2101 ||
        start.getSecond() != 0 ||
        start.getNano() != 0
      ) throw new IllegalArgumentException();
      return new Cursor(start, id);
    } catch (RuntimeException invalid) {
      throw ApiException.bad("活动分页位置无效，请重新加载");
    }
  }
}
