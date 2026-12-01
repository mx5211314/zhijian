package cn.between.circle;

import cn.between.common.*;
import cn.between.common.Views.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CircleService {

  private final CircleMapper circles;
  private final CircleMemberMapper members;
  private final CircleInviteMapper invites;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final PostPublicationMapper publications;
  private final cn.between.media.MediaService media;
  private final JoinRequestService joinRequests;
  private final CircleOrganizationMapper organization;
  private final CircleMemberActionMapper memberActions;

  public CircleService(
    CircleMapper circles,
    CircleMemberMapper members,
    CircleInviteMapper invites,
    AppUserMapper users,
    PostMapper posts,
    AccessPolicy access,
    BlockPolicy blocks,
    PostPublicationMapper publications,
    cn.between.media.MediaService media,
    JoinRequestService joinRequests,
    CircleOrganizationMapper organization,
    CircleMemberActionMapper memberActions
  ) {
    this.circles = circles;
    this.members = members;
    this.invites = invites;
    this.users = users;
    this.posts = posts;
    this.access = access;
    this.blocks = blocks;
    this.publications = publications;
    this.media = media;
    this.joinRequests = joinRequests;
    this.organization = organization;
    this.memberActions = memberActions;
  }

  public List<CircleView> list(Long userId) {
    return orderedCircles(userId, false).stream().map(c -> view(c, userId)).toList();
  }

  private List<Circle> orderedCircles(Long userId, boolean archived) {
    var mine = members.selectList(new QueryWrapper<CircleMember>().eq("user_id", userId));
    if (mine.isEmpty()) return List.of();
    var preferences = new HashMap<Long, CircleMember>();
    mine.forEach(m -> preferences.put(m.circleId, m));
    var rows = circles.selectList(new QueryWrapper<Circle>().in("id", preferences.keySet())
      .eq("status", archived ? "ARCHIVED" : "ACTIVE"));
    if (archived) rows.sort(Comparator.comparing((Circle c) -> c.id).reversed());
    else rows.sort(Comparator.comparing((Circle c) -> !Boolean.TRUE.equals(preferences.get(c.id).pinned))
      .thenComparingInt(c -> {
        var order = preferences.get(c.id).sortOrder;
        return order == null || order <= 0 ? Integer.MAX_VALUE : order;
      }).thenComparing(c -> c.id));
    return rows;
  }

  public CircleView detail(Long id, Long userId) {
    return view(access.requireCircle(id, userId), userId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CursorPage<CircleView> page(Long userId, String cursor, boolean archived) {
    var rows = orderedCircles(userId, archived);
    var current = new HashMap<Long, Circle>();
    rows.forEach(circle -> current.put(circle.id, circle));
    var boundary = circleBoundary(cursor, userId, archived, rows);
    var snapshot = boundary == null ? rows.stream().map(circle -> circle.id).toList() : boundary.ids();
    int after = boundary == null ? -1 : boundary.index();
    var remaining = new ArrayList<CircleAt>();
    for (int index = after + 1; index < snapshot.size() && remaining.size() < 13; index++) {
      var circle = current.get(snapshot.get(index));
      // 游标保存首屏的顺序快照；后续请求只返回当前仍有权访问的圈子。
      if (circle != null) remaining.add(new CircleAt(index, circle));
    }
    var page = remaining.stream().limit(12).toList();
    var items = page.stream().map(item -> view(item.circle(), userId)).toList();
    String next = null;
    if (remaining.size() > 12) {
      next = encodeCircleCursor(userId, archived, snapshot, page.getLast().index());
    }
    return new CursorPage<>(items, next);
  }

  private record CircleAt(int index, Circle circle) {}
  private record CircleBoundary(List<Long> ids, int index) {}

  private String encodeCircleCursor(Long userId, boolean archived, List<Long> ids, int index) {
    String value = userId + ":" + archived + ":" + index + ":" +
      String.join(",", ids.stream().map(String::valueOf).toList());
    return "c1." + Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
  }

  private CircleBoundary circleBoundary(String cursor, Long userId, boolean archived, List<Circle> rows) {
    if (cursor == null) return null;
    try {
      var currentIds = rows.stream().map(circle -> circle.id).toList();
      if (cursor.matches("[1-9][0-9]{0,18}")) {
        long id = Long.parseLong(cursor);
        int index = currentIds.indexOf(id);
        if (index < 0) throw new IllegalArgumentException();
        return new CircleBoundary(currentIds, index);
      }
      if (cursor.length() > 65536 || !cursor.startsWith("c1.")) throw new IllegalArgumentException();
      var parts = new String(Base64.getUrlDecoder().decode(cursor.substring(3)), StandardCharsets.UTF_8).split(":");
      if (parts.length != 4 || !parts[0].equals(userId.toString()) || !parts[1].equals(Boolean.toString(archived)))
        throw new IllegalArgumentException();
      int index = Integer.parseInt(parts[2]);
      var ids = Arrays.stream(parts[3].split(",")).map(Long::parseLong).toList();
      if (index < 0 || index >= ids.size() || ids.size() > 5000 || ids.stream().anyMatch(id -> id <= 0) ||
          new HashSet<>(ids).size() != ids.size()) throw new IllegalArgumentException();
      return new CircleBoundary(ids, index);
    } catch (IllegalArgumentException invalid) {
      throw ApiException.bad("分页位置无效，请重新加载圈子");
    }
  }

  /** 保留旧方法名兼容调用方，归档浏览范围为所有当前成员。 */
  public List<CircleView> archivedByOwner(Long userId) {
    return orderedCircles(userId, true).stream().map(c -> view(c, userId)).toList();
  }

  public CircleView view(Circle c, Long userId) {
    var membership = members.selectList(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", c.id)
        .orderByAsc("joined_at")
    );
    var personal = membership.stream().filter(member -> member.userId.equals(userId)).findFirst().orElse(null);
    var lastContentAt = organization.lastContentAt(c.id, userId);
    var since = lastContentAt == null ? c.createdAt : lastContentAt;
    var now = LocalDateTime.now(java.time.Clock.systemUTC());
    var mine = membership
      .stream()
      .filter(member -> member.userId.equals(userId))
      .findFirst()
      .map(member -> member.role)
      .orElse(null);
    return new CircleView(
      c.id,
      c.name,
      c.description,
      c.coverKey,
      c.ownerId,
      c.visibility,
      c.status,
      c.archivedAt,
      mine,
      c.announcement == null ? "" : c.announcement,
      membership.size(),
      posts.selectCount(
        new QueryWrapper<Post>()
          .eq("circle_id", c.id)
          .eq("visibility", "CIRCLE")
          .eq("moderation_hidden", false)
          .notInSql("author_id", blocks.excludedSql(userId))
      ),
      membership
        .stream()
        .limit(6)
        .map(m -> access.userView(users.selectById(m.userId), userId))
        .toList(),
      c.coverMediaId,
      c.coverPosition == null ? 50 : c.coverPosition,
      c.theme == null ? "forest" : c.theme,
      "OWNER".equals(mine) || "ADMIN".equals(mine) ? joinRequests.pendingCount(c.id, userId) : 0,
      personal != null && Boolean.TRUE.equals(personal.pinned),
      personal == null || personal.sortOrder == null ? 0 : personal.sortOrder,
      lastContentAt,
      "ACTIVE".equals(c.status) && since != null && !since.isAfter(now.minusDays(90))
        && personal != null && (personal.inactivitySnoozedUntil == null || !personal.inactivitySnoozedUntil.isAfter(now))
    );
  }

  @Transactional
  public CircleView create(
    Long userId,
    String name,
    String description,
    String coverKey
  ) {
    return create(userId, name, description, coverKey, null);
  }

  @Transactional
  public CircleView create(
    Long userId,
    String name,
    String description,
    String coverKey,
    CircleController.Appearance appearance
  ) {
    if (access.circleIds(userId).size() >= 50) throw ApiException.bad(
      "目前每人最多加入 50 个圈子"
    );
    if (
      !Set.of("mountain", "coast", "city", "forest", "table", "night").contains(
        coverKey
      )
    ) throw ApiException.bad("请选择有效的圈子封面");
    var c = new Circle();
    c.name = name.strip();
    c.description = description.strip();
    c.coverKey = coverKey;
    c.ownerId = userId;
    c.visibility = "PRIVATE";
    c.status = "ACTIVE";
    c.announcement = "";
    c.coverPosition = 50;
    c.theme = "forest";
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    circles.insert(c);
    addMember(c.id, userId, "OWNER");
    if (appearance != null) {
      applyAppearance(c, userId, appearance);
      circles.updateById(c);
    }
    return view(c, userId);
  }

  public record UpdateCircle(
    String name,
    String description,
    String coverKey
  ) {}

  @Transactional
  public CircleView update(Long circleId, Long userId, UpdateCircle input) {
    return update(circleId, userId, input, null);
  }

  @Transactional
  public CircleView update(
    Long circleId,
    Long userId,
    UpdateCircle input,
    CircleController.Appearance appearance
  ) {
    lockCircle(circleId);
    // 圈子资料由圈主或管理员维护，后端不依赖前端按钮隐藏来保护权限。
    var circle = access.requireManager(circleId, userId);
    access.requireActive(circleId, userId);
    if (
      input.name() == null ||
      input.name().isBlank() ||
      input.name().strip().length() > 40
    ) throw ApiException.bad("圈子名称需为 1—40 个字符");
    if (
      input.description() == null || input.description().length() > 300
    ) throw ApiException.bad("圈子介绍最多 300 个字符");
    if (
      !Set.of("mountain", "coast", "city", "forest", "table", "night").contains(
        input.coverKey()
      )
    ) throw ApiException.bad("请选择有效的圈子封面");
    circle.name = input.name().strip();
    circle.description = input.description().strip();
    circle.coverKey = input.coverKey();
    if (appearance != null) applyAppearance(circle, userId, appearance);
    circles.updateById(circle);
    return view(circle, userId);
  }

  private void applyAppearance(
    Circle circle,
    Long userId,
    CircleController.Appearance appearance
  ) {
    if (
      appearance.position() == null ||
      appearance.position() < 0 ||
      appearance.position() > 100 ||
      !Set.of("forest", "sea", "sunset", "dusk").contains(appearance.theme())
    ) throw ApiException.bad("圈子外观设置不正确");
    media.setCircleCover(
      circle.id,
      userId,
      circle.coverMediaId,
      appearance.mediaId()
    );
    // MyBatis 默认忽略 null；显式更新，保证切回默认图会清空旧引用。
    circles.update(
      null,
      new UpdateWrapper<Circle>()
        .eq("id", circle.id)
        .set("cover_media_id", appearance.mediaId())
    );
    circle.coverMediaId = appearance.mediaId();
    circle.coverPosition = appearance.position();
    circle.theme = appearance.theme();
  }

  public void addMember(Long circleId, Long userId, String role) {
    var m = new CircleMember();
    m.circleId = circleId;
    m.userId = userId;
    m.role = role;
    m.joinedAt = LocalDateTime.now(java.time.Clock.systemUTC());
    members.insert(m);
  }

  public List<MemberView> members(Long id, Long userId) {
    access.requireCircle(id, userId);
    return members
      .selectList(
        new QueryWrapper<CircleMember>().eq("circle_id", id).orderByAsc("id")
      )
      .stream()
      .map(m ->
        new MemberView(
          access.userView(users.selectById(m.userId), userId),
          m.role,
          m.joinedAt.atOffset(java.time.ZoneOffset.UTC)
        )
      )
      .toList();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CircleMembersView memberManagement(Long id, Long userId) {
    access.requireManager(id, userId);
    var pending = joinRequests.managed(id, userId, "PENDING", null);
    return new CircleMembersView(
      members(id, userId),
      pending.items(),
      joinRequests.pendingCount(id, userId),
      pending.nextCursor()
    );
  }

  private String requireReason(String reason) {
    var normalized = reason == null ? "" : reason.strip();
    if (normalized.isEmpty() || normalized.length() > 200) {
      throw ApiException.bad("操作原因必填，且不能超过 200 个字符");
    }
    return normalized;
  }

  private void recordMemberAction(Long circleId, Long actorId, Long memberId, String action, String reason) {
    var entry = new CircleMemberAction();
    entry.circleId = circleId;
    entry.actorId = actorId;
    entry.memberId = memberId;
    entry.action = action;
    entry.reason = requireReason(reason);
    entry.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    memberActions.insert(entry);
  }

  @Transactional
  public void setMemberRole(
    Long circleId, Long memberId, String role, Long actorId, String reason
  ) {
    requireReason(reason);
    lockCircle(circleId);
    // 只有圈主能任命或撤销管理员，避免管理员自行扩大权限。
    access.requireOwner(circleId, actorId);
    access.requireActive(circleId, actorId);
    if (!Set.of("ADMIN", "MEMBER").contains(role)) throw ApiException.bad(
      "成员角色无效"
    );
    var member = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", memberId)
    );
    if (member == null) throw ApiException.notFound();
    if ("OWNER".equals(member.role)) throw ApiException.bad(
      "请使用转让圈主操作"
    );
    if (role.equals(member.role)) throw ApiException.bad("成员已经拥有该角色");
    recordMemberAction(circleId, actorId, memberId, "ROLE_CHANGED", reason);
    member.role = role;
    members.updateById(member);
  }

  @Transactional
  public void transferOwner(Long circleId, Long targetUserId, Long actorId, String reason) {
    requireReason(reason);
    lockCircle(circleId);
    // 转让在同一事务内完成，确保圈主字段和两个成员角色不会分裂。
    var circle = access.requireOwner(circleId, actorId);
    access.requireActive(circleId, actorId);
    if (targetUserId.equals(actorId)) throw ApiException.bad("你已经是圈主");
    var target = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", targetUserId)
    );
    if (target == null) throw ApiException.bad("只能把圈主转让给当前成员");
    recordMemberAction(circleId, actorId, targetUserId, "OWNER_TRANSFERRED", reason);
    var current = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", actorId)
    );
    current.role = "ADMIN";
    target.role = "OWNER";
    members.updateById(current);
    members.updateById(target);
    circle.ownerId = targetUserId;
    circles.updateById(circle);
  }

  @Transactional
  public void archive(Long circleId, Long userId) {
    lockCircle(circleId);
    // 归档保留内容和成员关系，只关闭写入入口，便于以后恢复。
    var circle = access.requireOwner(circleId, userId);
    if ("ARCHIVED".equals(circle.status)) throw ApiException.bad(
      "圈子已经归档"
    );
    circle.status = "ARCHIVED";
    circle.archivedAt = LocalDateTime.now(java.time.Clock.systemUTC());
    circles.updateById(circle);
    // 恢复圈子也不重新启用旧邀请，避免旧链接意外恢复入圈能力。
    publications.revokeCircle(circleId);
    invites.update(
      null,
      new UpdateWrapper<CircleInvite>()
        .eq("circle_id", circleId)
        .set("revoked", true)
    );
    joinRequests.cancelPending(circleId, null);
  }

  @Transactional
  public void restore(Long circleId, Long userId) {
    lockCircle(circleId);
    // 恢复不改变历史记录和成员关系。
    var circle = access.requireOwner(circleId, userId);
    if ("ACTIVE".equals(circle.status)) throw ApiException.bad(
      "圈子当前处于正常状态"
    );
    circles.update(
      null,
      new UpdateWrapper<Circle>()
        .eq("id", circleId)
        .set("status", "ACTIVE")
        .set("archived_at", null)
    );
  }

  @Transactional
  public void removeMember(Long circleId, Long memberId, Long actorId, String reason) {
    requireReason(reason);
    lockCircle(circleId);
    var c = access.requireCircle(circleId, actorId);
    var target = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", memberId)
    );
    if (target == null) throw ApiException.notFound();
    if (!actorId.equals(memberId)) {
      access.requireManager(circleId, actorId);
      access.requireActive(circleId, actorId);
      if (
        c.ownerId.equals(memberId) ||
        (!c.ownerId.equals(actorId) && "ADMIN".equals(target.role))
      ) throw ApiException.forbidden();
    }
    if (c.ownerId.equals(memberId)) throw ApiException.bad(
      "请先转让圈主，再退出圈子"
    );
    recordMemberAction(
      circleId, actorId, memberId,
      actorId.equals(memberId) ? "MEMBER_LEFT" : "MEMBER_REMOVED", reason
    );
    publications.revokeMember(circleId, memberId);
    members.delete(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", memberId)
    );
  }

  public record InviteView(
    Long id,
    String token,
    LocalDateTime expiresAt,
    String circleName,
    int maxUses
  ) {}

  @Transactional
  public InviteView invite(Long circleId, Long userId) {
    lockCircle(circleId);
    var c = access.requireActive(circleId, userId);
    access.requireManager(circleId, userId);
    byte[] bytes = new byte[24];
    new SecureRandom().nextBytes(bytes);
    var token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    var i = new CircleInvite();
    i.circleId = circleId;
    i.createdBy = userId;
    i.tokenHash = hash(token);
    i.expiresAt = LocalDateTime.now(java.time.Clock.systemUTC()).plusDays(7);
    i.maxUses = 1;
    i.useCount = 0;
    i.revoked = false;
    invites.insert(i);
    return new InviteView(i.id, token, i.expiresAt, c.name, 1);
  }

  @Transactional
  public void revoke(Long circleId, Long inviteId, Long userId) {
    lockCircle(circleId);
    access.requireManager(circleId, userId);
    access.requireActive(circleId, userId);
    var i = invites.selectById(inviteId);
    if (
      i == null || !i.circleId.equals(circleId)
    ) throw ApiException.notFound();
    i.revoked = true;
    invites.updateById(i);
    joinRequests.cancelPending(circleId, inviteId);
  }

  public Map<String, Object> preview(String token) {
    return preview(token, null);
  }

  public Map<String, Object> preview(String token, Long userId) {
    var i = invites.selectOne(
      new QueryWrapper<CircleInvite>().eq("token_hash", hash(token))
    );
    if (i != null && userId != null) {
      var request = joinRequests.forInvite(i.id, userId);
      if (request != null) {
        var circle = circles.selectById(i.circleId);
        return Map.of("circleName", circle.name, "description", circle.description,
          "coverKey", circle.coverKey, "expiresAt", i.expiresAt,
          "requestId", request.id(), "requestStatus", request.status());
      }
    }
    valid(i);
    var c = circles.selectById(i.circleId);
    requireJoinable(c);
    return Map.of(
      "circleName",
      c.name,
      "description",
      c.description,
      "coverKey",
      c.coverKey,
      "expiresAt",
      i.expiresAt
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Long accept(String token, Long userId) {
    return request(token, userId, null).circleId();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public JoinRequestService.RequestView request(String token, Long userId, String message) {
    // 先查询邀请所属圈子，再始终按“圈子 → 邀请”加锁，与归档流程保持一致。
    var tokenHash = hash(token);
    var preview = invites.selectOne(
      new QueryWrapper<CircleInvite>().eq("token_hash", tokenHash)
    );
    if (preview == null) throw new ApiException(
      org.springframework.http.HttpStatus.GONE,
      "INVITE_EXPIRED",
      "邀请已失效，请让圈主重新邀请你"
    );
    var circle = lockCircle(preview.circleId);
    var i = invites.lockByHash(tokenHash);
    if (i == null) throw ApiException.notFound();
    return joinRequests.apply(circle, i, userId, message);
  }

  private static void valid(CircleInvite i) {
    if (
      i == null ||
      Boolean.TRUE.equals(i.revoked) ||
      !i.expiresAt.isAfter(LocalDateTime.now(java.time.Clock.systemUTC()))
    ) throw new ApiException(
      org.springframework.http.HttpStatus.GONE,
      "INVITE_EXPIRED",
      "邀请已失效，请让圈主重新邀请你"
    );
    // 不信任历史多次额度：任何成功消费都会耗尽此链接。
    if (i.useCount >= 1) throw new ApiException(
      org.springframework.http.HttpStatus.GONE,
      "INVITE_USED",
      "这条邀请已被使用，请让圈主为你生成新的邀请"
    );
  }

  private Circle lockCircle(Long id) {
    var circle = circles.lockById(id);
    if (circle == null) throw ApiException.notFound();
    return circle;
  }

  private static void requireJoinable(Circle circle) {
    if (
      circle == null || !"ACTIVE".equals(circle.status)
    ) throw new ApiException(
      org.springframework.http.HttpStatus.GONE,
      "CIRCLE_ARCHIVED",
      "圈子已归档，暂时不能通过邀请加入"
    );
  }

  @Transactional
  public CircleView announcement(Long circleId, Long userId, String text) {
    lockCircle(circleId);
    var circle = access.requireManager(circleId, userId);
    access.requireActive(circleId, userId);
    circle.announcement = text.strip();
    circles.updateById(circle);
    return view(circle, userId);
  }

  /** 邀请列表只返回使用状态，不返回令牌散列或重建明文链接。 */
  public record InviteSummary(
    Long id,
    Long createdBy,
    String creatorName,
    LocalDateTime expiresAt,
    int maxUses,
    int useCount,
    boolean revoked,
    Long usedBy,
    String usedByName,
    Long requestId,
    String requestStatus
  ) {}

  public List<InviteSummary> invitations(Long circleId, Long userId) {
    access.requireManager(circleId, userId);
    return invites
      .selectList(
        new QueryWrapper<CircleInvite>()
          .eq("circle_id", circleId)
          .orderByDesc("id")
          .last("LIMIT 100")
      )
      .stream()
      .map(invite -> {
        var request = joinRequests.inviteStatus(invite.id);
        return
        new InviteSummary(
          invite.id,
          invite.createdBy,
          users.selectById(invite.createdBy).displayName,
          invite.expiresAt,
          invite.maxUses,
          invite.useCount,
          invite.revoked,
          invite.usedBy,
          invite.usedBy == null
            ? null
            : users.selectById(invite.usedBy).displayName,
          request == null ? null : request.id(),
          request == null ? null : request.status()
        );
      })
      .toList();
  }

  private static String hash(String token) {
    if (
      token == null || token.length() < 20 || token.length() > 100
    ) throw ApiException.bad("邀请链接格式不正确");
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          token.getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
