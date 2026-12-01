package cn.between.todo;

import cn.between.admin.AdminPolicy;
import cn.between.circle.JoinRequestService;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import cn.between.safety.ReportService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/** 只读待办投影；具体操作继续由各功能的既有服务和权限规则处理。 */
@Service
public class CircleTodoService {
  public record Todo(String key, String type, Long circleId, String circleName, String title,
      String description, String href, OffsetDateTime dueAt) {}

  private final CircleMemberMapper members;
  private final CircleMapper circles;
  private final CircleInviteMapper invites;
  private final JoinRequestService joinRequests;
  private final CircleActivityMapper activities;
  private final ActivityRsvpMapper rsvps;
  private final MemoryCallMapper calls;
  private final MemoryCallSubmissionMapper callSubmissions;
  private final MemoryGameMapper games;
  private final MemoryGameSubmissionMapper gameSubmissions;
  private final DraftCollaborationMapper collaborations;
  private final PostDraftMapper drafts;
  private final DraftCollaboratorMapper collaborators;
  private final DraftCollaborationSectionMapper sections;
  private final DraftCollaborationSuggestionMapper suggestions;
  private final SiteFeedbackMapper feedback;
  private final BlockPolicy blocks;
  private final ReportService reportService;
  private final AdminPolicy admins;
  private final Clock clock = Clock.systemUTC();

  public CircleTodoService(CircleMemberMapper members, CircleMapper circles, CircleInviteMapper invites,
      JoinRequestService joinRequests, CircleActivityMapper activities, ActivityRsvpMapper rsvps,
      MemoryCallMapper calls, MemoryCallSubmissionMapper callSubmissions, MemoryGameMapper games,
      MemoryGameSubmissionMapper gameSubmissions, DraftCollaborationMapper collaborations, PostDraftMapper drafts,
      DraftCollaboratorMapper collaborators, DraftCollaborationSectionMapper sections,
      DraftCollaborationSuggestionMapper suggestions, SiteFeedbackMapper feedback, BlockPolicy blocks,
      ReportService reportService, AdminPolicy admins) {
    this.members = members; this.circles = circles; this.invites = invites; this.joinRequests = joinRequests;
    this.activities = activities; this.rsvps = rsvps; this.calls = calls;
    this.callSubmissions = callSubmissions; this.games = games; this.gameSubmissions = gameSubmissions;
    this.collaborations = collaborations; this.drafts = drafts; this.collaborators = collaborators; this.sections = sections;
    this.suggestions = suggestions; this.feedback = feedback;
    this.blocks = blocks; this.reportService = reportService; this.admins = admins;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<Todo> list(Long userId, Long requestedCircleId) {
    if (requestedCircleId != null && requestedCircleId <= 0)
      throw cn.between.common.ApiException.bad("圈子编号无效");
    var now = LocalDateTime.now(clock);
    var result = new ArrayList<Todo>();
    var roles = members.selectList(new QueryWrapper<CircleMember>().eq("user_id", userId));
    if (requestedCircleId != null && roles.stream().noneMatch(m -> requestedCircleId.equals(m.circleId)))
      throw cn.between.common.ApiException.notFound();

    for (var member : roles) {
      if (requestedCircleId != null && !requestedCircleId.equals(member.circleId)) continue;
      var circle = circles.selectById(member.circleId);
      if (circle == null || !"ACTIVE".equals(circle.status)) continue;
      boolean manager = "OWNER".equals(member.role) || "ADMIN".equals(member.role);
      String base = "/circles/" + circle.id;

      if (manager) {
        // 复用申请服务的有效期、成员身份和双向屏蔽校验；摘要只给数量，不投影申请人信息。
        long pendingRequests = joinRequests.pendingCount(circle.id, userId);
        if (pendingRequests > 0)
          result.add(todo("JOIN_REQUEST", circle, circle.id, "待审核的入圈申请",
              "有 " + pendingRequests + " 项申请等待你确认", base + "/requests", null));
        for (var invite : invites.selectList(new QueryWrapper<CircleInvite>()
            .eq("circle_id", circle.id).eq("revoked", false).eq("use_count", 0)
            .gt("expires_at", now).le("expires_at", now.plusHours(72))
            .orderByAsc("expires_at").last("LIMIT 20"))) {
          result.add(todo("EXPIRING_INVITE", circle, invite.id, "即将过期的邀请",
              "邀请链接即将在三天内到期", base, invite.expiresAt));
        }
      }

      for (var activity : activities.selectList(new QueryWrapper<CircleActivity>()
          .eq("circle_id", circle.id).eq("status", "PLANNED").gt("ends_at", now)
          .notInSql("creator_id", blocks.excludedSql(userId))
          .and(q -> q.isNull("registration_deadline").or().gt("registration_deadline", now))
          .notInSql("id", "SELECT activity_id FROM activity_rsvp WHERE member_id=" + member.id.longValue())
          .orderByAsc("starts_at").last("LIMIT 30"))) {
        if (!blocks.visible(userId, activity.creatorId)) continue;
        var response = rsvps.selectOne(new QueryWrapper<ActivityRsvp>()
            .eq("activity_id", activity.id).eq("member_id", member.id));
        if (response == null && (activity.registrationDeadline == null || activity.registrationDeadline.isAfter(now)))
          result.add(todo("ACTIVITY_RESPONSE", circle, activity.id, activity.title,
              "活动报名还没有回复", base + "?tab=activities&activity=" + activity.id,
              activity.registrationDeadline == null ? activity.endsAt : activity.registrationDeadline));
      }

      for (var call : calls.selectList(new QueryWrapper<MemoryCall>()
          .eq("circle_id", circle.id).notInSql("organizer_id", blocks.excludedSql(userId))
          .isNull("revealed_at")
          .and(q -> q.and(open -> open.isNull("closed_at").gt("deadline", now)
              .notInSql("id", "SELECT call_id FROM memory_call_submission WHERE author_id=" + userId.longValue()))
            .or(owner -> owner.eq("organizer_id", userId)
              .and(closed -> closed.isNotNull("closed_at").or().le("deadline", now))))
          .orderByAsc("deadline").last("LIMIT 30"))) {
        boolean closed = call.closedAt != null || !call.deadline.isAfter(now);
        if (call.revealedAt == null && call.organizerId.equals(userId) && closed)
          result.add(todo("MEMORY_CALL", circle, call.id, call.title,
              "回忆征集已截止，可以整理并揭晓", base + "/memory-calls/" + call.id, call.deadline));
        else if (call.revealedAt == null && !closed
            && callSubmissions.selectCount(new QueryWrapper<MemoryCallSubmission>()
                .eq("call_id", call.id).eq("author_id", userId)) == 0)
          result.add(todo("MEMORY_CALL", circle, call.id, call.title,
              "还可以补充一段共同回忆", base + "/memory-calls/" + call.id, call.deadline));
      }

      for (var game : games.selectList(new QueryWrapper<MemoryGame>()
          .eq("circle_id", circle.id).notInSql("creator_id", blocks.excludedSql(userId))
          .isNull("revealed_at")
          .and(q -> q.and(open -> open.gt("reveal_at", now)
              .notInSql("id", "SELECT game_id FROM memory_game_submission WHERE user_id=" + userId.longValue()))
            .or(owner -> owner.eq("creator_id", userId).le("reveal_at", now)))
          .orderByAsc("reveal_at").last("LIMIT 30"))) {
        if (game.revealedAt != null) continue;
        boolean due = !game.revealAt.isAfter(now);
        if (game.creatorId.equals(userId) && due)
          result.add(todo("MEMORY_GAME", circle, game.id, game.title,
              "回忆小游戏已到揭晓时间", base + "/memory-games/" + game.id, game.revealAt));
        else if (!due && gameSubmissions.selectCount(new QueryWrapper<MemoryGameSubmission>()
            .eq("game_id", game.id).eq("user_id", userId)) == 0)
          result.add(todo("MEMORY_GAME", circle, game.id, game.title,
              "还没有提交这局小游戏的答案", base + "/memory-games/" + game.id, game.revealAt));
      }

      // 只汇总本人可访问的协作草稿，绝不因圈主/管理员身份扩大草稿权限。
      var visibleCollabs = collaborations.selectList(new QueryWrapper<DraftCollaboration>()
          .eq("circle_id", circle.id)
          .and(q -> q.eq("author_id", userId).or().inSql("id",
              "SELECT collaboration_id FROM draft_collaborator WHERE user_id=" + userId.longValue()))
          .inSql("author_id", "SELECT user_id FROM circle_member WHERE circle_id=" + circle.id.longValue())
          .notInSql("author_id", blocks.excludedSql(userId))
          .apply("EXISTS (SELECT 1 FROM post_draft d WHERE d.id = draft_collaboration.draft_id "
              + "AND d.author_id = draft_collaboration.author_id AND d.circle_id = draft_collaboration.circle_id "
              + "AND d.kind = 'MEMORY' AND d.visibility = 'CIRCLE')")
          .orderByDesc("id").last("LIMIT 100"));
      for (var collab : visibleCollabs) {
        var draft = drafts.selectById(collab.draftId);
        if (draft == null || !collab.authorId.equals(draft.authorId)
            || !circle.id.equals(draft.circleId) || !"MEMORY".equals(draft.kind)
            || !"CIRCLE".equals(draft.visibility)) continue;
        boolean author = collab.authorId.equals(userId);
        boolean invited = collaborators.selectCount(new QueryWrapper<DraftCollaborator>()
            .eq("collaboration_id", collab.id).eq("user_id", userId)) > 0;
        if ((!author && !invited) || !blocks.visible(userId, collab.authorId)
            || (!author && !blocks.visible(collab.authorId, userId))) continue;
        long pending = author ? suggestions.selectCount(new QueryWrapper<DraftCollaborationSuggestion>()
            .eq("collaboration_id", collab.id).in("status", "PENDING", "STAGED")) : 0;
        var sectionQuery = new QueryWrapper<DraftCollaborationSection>().eq("collaboration_id", collab.id)
            .in("status", "OPEN", "CLAIMED");
        if (!author) sectionQuery.and(q -> q.isNull("claimant_id").or().eq("claimant_id", userId));
        long unfinished = sections.selectCount(sectionQuery);
        if (pending > 0 || unfinished > 0) {
          String description = pending > 0 ? "有 " + pending + " 条修改建议等待作者处理" : "";
          if (unfinished > 0) description += (description.isEmpty() ? "" : "；") + "还有 " + unfinished + " 段你可以继续的内容";
          result.add(todo("MEMORY_COLLABORATION", circle, collab.id,
              pending > 0 ? "共同回忆有待处理建议" : "共同回忆尚未完成", description,
              "/draft-collaborations/" + collab.id, null));
        }
      }
    }

    if (requestedCircleId == null && reportService.canReview(userId)) {
      for (var item : reportService.queue(userId, null).items())
        result.add(new Todo("report-" + item.report().id(), "CONTENT_REPORT", null, null,
            "有举报等待审核", "需要站点审核员处理的举报", "/community-safety", null));
    }
    if (requestedCircleId == null && admins.canManage(userId)) {
      for (var item : feedback.selectList(new QueryWrapper<SiteFeedback>()
          .in("status", "PENDING", "PROCESSING").orderByAsc("created_at").last("LIMIT 12")))
        result.add(new Todo("feedback-" + item.id, "SITE_FEEDBACK", null, null,
            "有意见反馈等待处理", "站点管理后台有尚未解决的反馈", "/admin/feedback", null));
    }
    result.sort(Comparator.comparing(Todo::dueAt, Comparator.nullsLast(Comparator.naturalOrder()))
        .thenComparing(Todo::key));
    return result.stream().limit(100).toList();
  }

  private Todo todo(String type, Circle circle, Long id, String title, String description,
      String href, LocalDateTime dueAt) {
    return new Todo(type.toLowerCase(Locale.ROOT) + "-" + circle.id + "-" + id,
        type, circle.id, circle.name, title, description, href, utc(dueAt));
  }

  private OffsetDateTime utc(LocalDateTime value) {
    return value == null ? null : value.atOffset(ZoneOffset.UTC);
  }
}
