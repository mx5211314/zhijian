package cn.between.circle;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class JoinRequestService {
  private final CircleJoinRequestMapper requests;
  private final CircleInviteMapper invites;
  private final CircleMapper circles;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public JoinRequestService(CircleJoinRequestMapper requests, CircleInviteMapper invites,
      CircleMapper circles, CircleMemberMapper members, AppUserMapper users,
      AccessPolicy access, BlockPolicy blocks) {
    this.requests = requests;
    this.invites = invites;
    this.circles = circles;
    this.members = members;
    this.users = users;
    this.access = access;
    this.blocks = blocks;
  }

  public record Applicant(Long id, String username, String displayName, String avatarColor) {}
  public record RequestView(Long id, Long circleId, String circleName, Applicant applicant,
      String message, String status, String reviewNote, OffsetDateTime createdAt,
      OffsetDateTime resolvedAt, OffsetDateTime expiresAt, boolean currentMember, boolean read) {}
  public record Page(List<RequestView> items, Long nextCursor) {}
  public record Summary(long pendingCount, long resultCount, List<RequestView> pending,
      List<RequestView> results) {}
  public record UnreadRequest(Long id, Long memberId) {}

  public long unreadCount(Long userId) {
    long count = requests.selectCount(new QueryWrapper<CircleJoinRequest>().eq("applicant_id",userId)
      .isNull("result_read_at").ne("status","WITHDRAWN").apply("NOT ("+effectivePending()+")",now()));
    for (var member : members.selectList(new QueryWrapper<CircleMember>().eq("user_id",userId).in("role","OWNER","ADMIN")))
      count += requests.selectCount(managerQuery(member.circleId,userId,"PENDING").notInSql("id",
        "SELECT request_id FROM join_request_read WHERE member_id="+member.id.longValue()));
    return count;
  }

  public List<UnreadRequest> unreadRequests(Long userId) {
    var result = new ArrayList<UnreadRequest>();
    for (var member : members.selectList(new QueryWrapper<CircleMember>().eq("user_id",userId).in("role","OWNER","ADMIN"))) {
      var q = managerQuery(member.circleId,userId,"PENDING").notInSql("id",
        "SELECT request_id FROM join_request_read WHERE member_id="+member.id.longValue());
      for (var row : requests.selectList(q.orderByAsc("id"))) result.add(new UnreadRequest(row.id,member.id));
    }
    var q = new QueryWrapper<CircleJoinRequest>().eq("applicant_id",userId).isNull("result_read_at")
      .ne("status","WITHDRAWN").apply("NOT ("+effectivePending()+")",now());
    for (var row : requests.selectList(q.orderByAsc("id"))) result.add(new UnreadRequest(row.id,null));
    return result;
  }

  public void readRequests(Long userId, List<UnreadRequest> snapshot) {
    // 外层已锁定当前用户；重新校验身份，已读不执行任何审批。
    var visible = new HashSet<>(unreadRequests(userId));
    for (var target : snapshot) {
      if (!visible.contains(target)) continue;
      if (target.memberId()==null) read(target.id(),userId);
      else requests.markRead(target.memberId(),target.id(),now());
    }
  }

  private static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private ApiException unavailable() {
    return new ApiException(HttpStatus.GONE, "INVITE_EXPIRED", "邀请已失效，请让圈主重新邀请你");
  }
  private ApiException conflict() {
    return new ApiException(HttpStatus.CONFLICT, "JOIN_REQUEST_CHANGED", "申请状态已变化，请刷新后查看处理结果");
  }
  private Circle lockCircle(Long id) {
    var circle = circles.lockById(id);
    if (circle == null) throw ApiException.notFound();
    return circle;
  }

  /** 调用方已按圈子、邀请的顺序加锁；这里只接受已锁定的真实邀请行。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public RequestView apply(Circle circle, CircleInvite invite, Long applicantId, String message) {
    var existing = requests.selectOne(new QueryWrapper<CircleJoinRequest>().eq("invite_id", invite.id));
    if (existing != null && existing.applicantId.equals(applicantId)) return view(existing);
    if (!"ACTIVE".equals(circle.status) || Boolean.TRUE.equals(invite.revoked)
        || !invite.expiresAt.isAfter(now())) throw unavailable();
    if (invite.useCount >= 1) throw new ApiException(HttpStatus.GONE, "INVITE_USED", "这条邀请已被使用，请让圈主为你生成新的邀请");
    var applicant = users.selectById(applicantId);
    if (applicant == null) throw ApiException.notFound();
    if (access.isMember(circle.id, applicantId)) {
      return new RequestView(null, circle.id, circle.name, applicant(applicant), "", "MEMBER", "",
          null, null, invite.expiresAt.atOffset(ZoneOffset.UTC), true, true);
    }
    if (!blocks.visible(circle.ownerId, applicantId)) throw unavailable();
    var previous = requests.selectList(new QueryWrapper<CircleJoinRequest>()
        .eq("circle_id", circle.id).eq("applicant_id", applicantId).eq("status", "PENDING")
        .orderByDesc("id"));
    for (var row : previous) if ("PENDING".equals(state(row))) return view(row);
    if (access.circleIds(applicantId).size() >= 50) throw ApiException.bad("目前每人最多加入 50 个圈子");
    String description = message == null ? applicant.displayName : message.strip();
    if (description.isBlank() || description.length() > 200) throw ApiException.bad("请用 1—200 个字符说明你是谁");
    var row = new CircleJoinRequest();
    row.circleId = circle.id;
    row.inviteId = invite.id;
    row.applicantId = applicantId;
    row.message = description;
    row.status = "PENDING";
    row.reviewNote = "";
    row.createdAt = now();
    requests.insert(row);
    invite.useCount = 1;
    invite.usedBy = applicantId;
    invites.updateById(invite);
    return view(row);
  }

  private Applicant applicant(AppUser user) {
    return new Applicant(user.id, user.username, user.displayName, user.avatarColor);
  }
  private String state(CircleJoinRequest row) {
    if (!"PENDING".equals(row.status)) return row.status;
    var invite = invites.selectById(row.inviteId);
    var circle = circles.selectById(row.circleId);
    if (invite == null || circle == null || Boolean.TRUE.equals(invite.revoked)
        || !"ACTIVE".equals(circle.status)) return "CANCELLED";
    return invite.expiresAt.isAfter(now()) ? "PENDING" : "EXPIRED";
  }
  private RequestView view(CircleJoinRequest row) {
    var invite = invites.selectById(row.inviteId);
    var circle = circles.selectById(row.circleId);
    var status = state(row);
    return new RequestView(row.id, row.circleId, circle.name, applicant(users.selectById(row.applicantId)),
        row.message, status, row.reviewNote, row.createdAt.atOffset(ZoneOffset.UTC), row.resolvedAt == null ? null : row.resolvedAt.atOffset(ZoneOffset.UTC),
        invite.expiresAt.atOffset(ZoneOffset.UTC), access.isMember(row.circleId, row.applicantId),
        row.resultReadAt != null || "PENDING".equals(status) || "WITHDRAWN".equals(status));
  }
  private CircleJoinRequest own(Long id, Long userId) {
    var row = requests.selectById(id);
    if (row == null || !row.applicantId.equals(userId)) throw ApiException.notFound();
    return row;
  }
  public RequestView ownDetail(Long id, Long userId) { return view(own(id, userId)); }

  public RequestView forInvite(Long inviteId, Long applicantId) {
    var row = requests.selectOne(new QueryWrapper<CircleJoinRequest>().eq("invite_id", inviteId)
        .eq("applicant_id", applicantId));
    return row == null ? null : view(row);
  }

  public RequestView inviteStatus(Long inviteId) {
    var row = requests.selectOne(new QueryWrapper<CircleJoinRequest>().eq("invite_id", inviteId));
    return row == null ? null : view(row);
  }

  private String effectivePending() {
    return "status = 'PENDING' AND invite_id IN (SELECT id FROM circle_invite WHERE revoked = FALSE AND expires_at > {0}) "
        + "AND circle_id IN (SELECT id FROM circle WHERE status = 'ACTIVE')";
  }
  private QueryWrapper<CircleJoinRequest> managerQuery(Long circleId, Long userId, String status) {
    var circle = access.requireManager(circleId, userId);
    var q = new QueryWrapper<CircleJoinRequest>().eq("circle_id", circleId)
        .notInSql("applicant_id", blocks.excludedSql(userId))
        .notInSql("applicant_id", blocks.excludedSql(circle.ownerId));
    if ("PENDING".equals(status)) q.apply(effectivePending(), now());
    else if ("HISTORY".equals(status)) q.apply("NOT (" + effectivePending() + ")", now());
    else throw ApiException.bad("申请分类无效");
    return q;
  }
  private Page page(QueryWrapper<CircleJoinRequest> q, Long cursor) {
    if (cursor != null) {
      if (cursor <= 0) throw ApiException.bad("分页位置无效");
      q.lt("id", cursor);
    }
    var rows = requests.selectList(q.orderByDesc("id").last("LIMIT 21"));
    var items = rows.stream().limit(20).map(this::view).toList();
    return new Page(items, rows.size() > 20 ? items.getLast().id() : null);
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page mine(Long userId, Long cursor) {
    return page(new QueryWrapper<CircleJoinRequest>().eq("applicant_id", userId), cursor);
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page managed(Long circleId, Long userId, String status, Long cursor) {
    return page(managerQuery(circleId, userId, status), cursor);
  }
  @Transactional(readOnly = true)
  public long pendingCount(Long circleId, Long userId) {
    return requests.selectCount(managerQuery(circleId, userId, "PENDING"));
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public RequestView managedDetail(Long circleId, Long id, Long userId) {
    var circle = access.requireManager(circleId, userId);
    // 详情也可定位已经处理的申请，保留管理身份、圈子归属与屏蔽条件。
    var q = new QueryWrapper<CircleJoinRequest>().eq("circle_id", circleId).eq("id", id)
        .notInSql("applicant_id", blocks.excludedSql(userId))
        .notInSql("applicant_id", blocks.excludedSql(circle.ownerId));
    var row = requests.selectOne(q);
    if (row == null) throw ApiException.notFound();
    return view(row);
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Summary summary(Long userId) {
    long count = 0;
    var pending = new ArrayList<RequestView>();
    var myRoles = members.selectList(new QueryWrapper<CircleMember>().eq("user_id", userId)
        .in("role", "OWNER", "ADMIN"));
    for (var role : myRoles) {
      var q = managerQuery(role.circleId, userId, "PENDING");
      count += requests.selectCount(q);
      pending.addAll(requests.selectList(q.orderByDesc("id").last("LIMIT 3")).stream().map(this::view).toList());
    }
    var resultQuery = new QueryWrapper<CircleJoinRequest>().eq("applicant_id", userId)
        .isNull("result_read_at").ne("status", "WITHDRAWN")
        .apply("NOT (" + effectivePending() + ")", now());
    long resultCount = requests.selectCount(resultQuery);
    var results = requests.selectList(resultQuery.orderByDesc("id").last("LIMIT 3")).stream().map(this::view).toList();
    return new Summary(count, resultCount, pending.stream().sorted(Comparator.comparing(RequestView::id).reversed())
        .limit(3).toList(), results);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public RequestView decision(Long circleId, Long id, Long userId, String decision, String note) {
    lockCircle(circleId);
    access.requireActive(circleId, userId);
    var circle = access.requireManager(circleId, userId);
    var snapshot = requests.selectById(id);
    if (snapshot == null || !snapshot.circleId.equals(circleId)) throw ApiException.notFound();
    var invite = invites.lockById(snapshot.inviteId);
    var row = requests.lockById(id);
    // 屏蔽操作也按用户主键顺序加锁，等待后重新检查，避免审核与屏蔽交错放行。
    for (var accountId : new TreeSet<>(List.of(userId, circle.ownerId, row.applicantId))) users.lockById(accountId);
    if (!blocks.visible(userId, row.applicantId) || !blocks.visible(circle.ownerId, row.applicantId)) throw ApiException.notFound();
    if (!Set.of("APPROVE", "REJECT").contains(decision)) throw ApiException.bad("审批操作无效");
    String status = decision.equals("APPROVE") ? "APPROVED" : "REJECTED";
    if (status.equals(row.status)) return view(row);
    if (!"PENDING".equals(state(row))) throw conflict();
    if (note != null && note.strip().length() > 200) throw ApiException.bad("处理说明最多 200 个字符");
    if ("APPROVED".equals(status)) {
      if (invite == null || !row.applicantId.equals(invite.usedBy) || invite.useCount != 1) throw unavailable();
      if (!access.isMember(circleId, row.applicantId)) {
        if (access.circleIds(row.applicantId).size() >= 50) throw ApiException.bad("申请人加入的圈子已达上限，暂时无法通过");
        var member = new CircleMember();
        member.circleId = circleId;
        member.userId = row.applicantId;
        member.role = "MEMBER";
        member.joinedAt = now();
        members.insert(member);
      }
    }
    row.status = status;
    row.reviewerId = userId;
    row.reviewNote = note == null ? "" : note.strip();
    row.resolvedAt = now();
    requests.updateById(row);
    return view(row);
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public RequestView withdraw(Long id, Long userId) {
    var snapshot = own(id, userId);
    lockCircle(snapshot.circleId);
    invites.lockById(snapshot.inviteId);
    var row = requests.lockById(id);
    if ("WITHDRAWN".equals(row.status)) return view(row);
    if (!"PENDING".equals(state(row))) throw conflict();
    row.status = "WITHDRAWN";
    row.resolvedAt = now();
    row.resultReadAt = row.resolvedAt;
    requests.updateById(row);
    return view(row);
  }
  @Transactional
  public void read(Long id, Long userId) {
    var row = own(id, userId);
    if ("PENDING".equals(state(row))) return;
    // 条件更新避免待审读取与并发审批竞态把尚未看过的结果标为已读。
    requests.update(null, new UpdateWrapper<CircleJoinRequest>().eq("id", id)
        .eq("status", row.status).isNull("result_read_at").set("result_read_at", now()));
  }
  /** 撤销邀请和归档时调用，外层事务已经持有圈子行锁。 */
  public void cancelPending(Long circleId, Long inviteId) {
    var update = new UpdateWrapper<CircleJoinRequest>().eq("circle_id", circleId).eq("status", "PENDING");
    if (inviteId != null) update.eq("invite_id", inviteId);
    requests.update(null, update.set("status", "CANCELLED").set("resolved_at", now()));
  }
}
