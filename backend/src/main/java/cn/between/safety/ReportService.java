package cn.between.safety;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.MediaView;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.publication.PublicationService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReportService {

  private final ContentReportMapper reports;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final CommentEntryMapper comments;
  private final ContributionMapper contributions;
  private final CircleMapper circles;
  private final NotificationEntryMapper notifications;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final ModerationProperties moderators;
  private final MediaService media;
  private final PublicationService publications;
  private final PostPublicationMapper publicationRows;

  public ReportService(
    ContentReportMapper reports,
    AppUserMapper users,
    PostMapper posts,
    CommentEntryMapper comments,
    ContributionMapper contributions,
    CircleMapper circles,
    NotificationEntryMapper notifications,
    AccessPolicy access,
    BlockPolicy blocks,
    ModerationProperties moderators,
    MediaService media,
    PublicationService publications,
    PostPublicationMapper publicationRows
  ) {
    this.reports = reports;
    this.users = users;
    this.posts = posts;
    this.comments = comments;
    this.contributions = contributions;
    this.circles = circles;
    this.notifications = notifications;
    this.access = access;
    this.blocks = blocks;
    this.moderators = moderators;
    this.media = media;
    this.publications = publications;
    this.publicationRows = publicationRows;
  }

  public record ReportView(
    Long id,
    String targetType,
    Long targetId,
    String reason,
    String details,
    String status,
    LocalDateTime createdAt,
    LocalDateTime reviewedAt,
    String reviewNote
  ) {}

  public record Page<T>(List<T> items, Long nextCursor) {}

  public record QueueView(
    ReportView report,
    String circleName,
    String title,
    String body,
    List<MediaView> images,
    Long targetRevision,
    boolean sourceAvailable
  ) {}

  private record Target(
    Post post,
    Long authorId,
    String body,
    Long revision,
    boolean hidden
  ) {}

  public boolean canReview(Long userId) {
    return moderators.permits(userId);
  }

  private void requireReviewer(Long userId) {
    if (!canReview(userId)) throw ApiException.forbidden();
  }

  private ReportView view(ContentReport report) {
    return new ReportView(
      report.id,
      report.targetType,
      report.targetId,
      report.reason,
      report.details,
      report.status,
      report.createdAt,
      report.reviewedAt,
      report.reviewNote
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReportView create(
    Long userId,
    String targetType,
    Long targetId,
    String reason,
    String details
  ) {
    var type = targetType.strip().toUpperCase(java.util.Locale.ROOT);
    var cause = reason.strip().toUpperCase(java.util.Locale.ROOT);
    if (
      !Set.of("POST", "COMMENT", "CONTRIBUTION").contains(type) ||
      !Set.of("SPAM", "HARASSMENT", "PRIVACY", "OTHER").contains(cause)
    ) throw ApiException.bad("请选择有效的举报对象与原因");
    if (users.lockById(userId) == null) throw ApiException.notFound();
    var target = resolve(type, targetId, false);
    if (
      target == null ||
      target.hidden ||
      target.post.circleId == null ||
      !access.canRead(target.post, userId) ||
      !blocks.visible(userId, target.authorId)
    ) throw ApiException.notFound();
    if (target.authorId.equals(userId)) throw ApiException.bad(
      "不能举报自己的内容"
    );
    return saveReport(userId, type, targetId, cause, details, target, null);
  }

  /** 非成员举报公开投影，不因此获得原圈子或私密正文的访问权。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReportView createPublic(
    Long userId,
    String token,
    String reason,
    String details
  ) {
    var cause = reason.strip().toUpperCase(java.util.Locale.ROOT);
    if (
      !Set.of("SPAM", "HARASSMENT", "PRIVACY", "OTHER").contains(cause)
    ) throw ApiException.bad("请选择有效的举报原因");
    if (users.lockById(userId) == null) throw ApiException.notFound();
    var post = publications.requirePublic(token, userId);
    if (post.authorId.equals(userId)) throw ApiException.bad(
      "不能举报自己的内容"
    );
    return saveReport(
      userId,
      "POST",
      post.id,
      cause,
      details,
      new Target(post, post.authorId, post.body, post.revision, false),
      token
    );
  }

  private ReportView saveReport(
    Long userId,
    String type,
    Long targetId,
    String cause,
    String details,
    Target target,
    String publicToken
  ) {
    var duplicate = reports.selectOne(
      new QueryWrapper<ContentReport>()
        .eq("reporter_id", userId)
        .eq("target_type", type)
        .eq("target_id", targetId)
    );
    if (duplicate != null) return view(duplicate);
    var now = LocalDateTime.now(Clock.systemUTC());
    if (
      reports.selectCount(
        new QueryWrapper<ContentReport>()
          .eq("reporter_id", userId)
          .ge("created_at", now.minusHours(1))
      ) >= 10
    ) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "RATE_LIMITED",
      "每小时最多提交 10 条新举报，请稍后再试"
    );
    var report = new ContentReport();
    report.reporterId = userId;
    report.targetType = type;
    report.targetId = targetId;
    report.postId = target.post.id;
    report.circleId = publicToken == null ? target.post.circleId : null;
    report.publicToken = publicToken;
    report.targetAuthorId = target.authorId;
    report.reason = cause;
    report.details = details == null ? "" : details.strip();
    report.status = "PENDING";
    report.reviewNote = "";
    report.createdAt = now;
    reports.insert(report);
    return view(report);
  }

  public Page<ReportView> mine(Long userId, Long cursor) {
    var rows = reports.selectList(
      new QueryWrapper<ContentReport>()
        .eq("reporter_id", userId)
        .lt(cursor != null, "id", cursor)
        .orderByDesc("id")
        .last("LIMIT 21")
    );
    return page(rows, rows.stream().limit(20).map(this::view).toList());
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page<QueueView> queue(Long userId, Long cursor) {
    requireReviewer(userId);
    var rows = reports.queue(userId, cursor);
    var items = rows
      .stream()
      .limit(20)
      .map(report -> {
        if (report.publicToken != null) {
          var post = publications.findPublic(report.publicToken, userId);
          boolean available =
            post != null &&
            report.postId.equals(post.id) &&
            report.targetAuthorId.equals(post.authorId);
          var projection = available
            ? publications.read(report.publicToken, userId)
            : null;
          return new QueueView(
            view(report),
            "公开分享",
            available ? projection.title() : "",
            available ? projection.body() : "原分享已撤回、隐藏或不可读取",
            available ? projection.images() : List.of(),
            available ? post.revision : null,
            available
          );
        }
        var target = resolve(report.targetType, report.targetId, false);
        boolean sourceAvailable = sourceReadable(target, report, userId);
        var circle = circles.selectById(report.circleId);
        return new QueueView(
          view(report),
          circle == null ? "已删除圈子" : circle.name,
          sourceAvailable ? target.post.title : "",
          sourceAvailable ? target.body : "原内容已删除、隐藏或不可读取",
          sourceAvailable && !"COMMENT".equals(report.targetType)
            ? media.images(
                report.postId,
                "CONTRIBUTION".equals(report.targetType)
                  ? report.targetId
                  : null,
                userId
              )
            : List.of(),
          sourceAvailable ? target.revision : null,
          sourceAvailable
        );
      })
      .toList();
    return page(rows, items);
  }

  private <T> Page<T> page(List<ContentReport> rows, List<T> items) {
    return new Page<>(items, rows.size() > 20 ? rows.get(19).id : null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReportView decide(
    Long reportId,
    Long userId,
    String action,
    String note,
    Long expectedRevision
  ) {
    requireReviewer(userId);
    var decision = action.strip().toUpperCase(java.util.Locale.ROOT);
    if (!Set.of("HIDE", "DISMISS").contains(decision)) {
      throw ApiException.bad("请选择隐藏或驳回");
    }
    // 圈内写操作先锁圈子，再锁内容；审核沿用相同锁顺序以免与编辑互相死锁。
    var snapshot = reports.selectById(reportId);
    if (
      snapshot == null ||
      snapshot.reporterId.equals(userId) ||
      snapshot.targetAuthorId.equals(userId) ||
      !blocks.visible(userId, snapshot.targetAuthorId)
    ) throw ApiException.notFound();
    var source = posts.selectById(snapshot.postId);
    if (snapshot.publicToken == null) {
      circles.lockById(snapshot.circleId);
      access.requireCircle(snapshot.circleId, userId);
    } else if (source != null && source.circleId != null) {
      // 公开审核只借用行锁序列，不授予审核员私密圈权限。
      circles.lockById(source.circleId);
    }
    var report = reports.lockById(reportId);
    if (
      report == null ||
      !Objects.equals(snapshot.circleId, report.circleId) ||
      !Objects.equals(snapshot.publicToken, report.publicToken) ||
      report.reporterId.equals(userId) ||
      report.targetAuthorId.equals(userId) ||
      !blocks.visible(userId, report.targetAuthorId)
    ) throw ApiException.notFound();
    var parent = posts.selectById(report.postId);
    if (
      report.publicToken == null &&
      parent != null &&
      (!report.circleId.equals(parent.circleId) ||
        !access.inOriginalScope(parent, userId) ||
        !blocks.visible(userId, parent.authorId))
    ) throw ApiException.notFound();
    if (!"PENDING".equals(report.status)) {
      throw conflict("举报已经处理，请刷新审核队列");
    }
    if ("HIDE".equals(decision)) {
      if (expectedRevision == null) throw ApiException.bad(
        "隐藏前需要确认内容版本"
      );
      var target = resolve(report.targetType, report.targetId, true);
      if (!sourceReadable(target, report, userId)) {
        throw conflict("原内容已经删除或隐藏，请刷新后驳回此举报");
      }
      if (!Objects.equals(target.revision, expectedRevision)) {
        throw conflict("原内容已更新，请重新查看后处理");
      }
      int changed = switch (report.targetType) {
        case "POST" -> posts.update(
          null,
          new UpdateWrapper<Post>()
            .eq("id", report.targetId)
            .eq("revision", expectedRevision)
            .eq("moderation_hidden", false)
            .set("moderation_hidden", true)
        );
        case "COMMENT" -> comments.update(
          null,
          new UpdateWrapper<CommentEntry>()
            .eq("id", report.targetId)
            .eq("revision", expectedRevision)
            .eq("moderation_hidden", false)
            .set("moderation_hidden", true)
        );
        default -> contributions.update(
          null,
          new UpdateWrapper<Contribution>()
            .eq("id", report.targetId)
            .eq("revision", expectedRevision)
            .eq("moderation_hidden", false)
            .set("moderation_hidden", true)
        );
      };
      if (changed != 1) throw conflict("原内容已更新或删除，请刷新后处理");
      if ("POST".equals(report.targetType)) {
        publicationRows.deleteById(report.postId);
        notifications.deleteForHiddenPost(report.postId);
      } else {
        notifications.deleteForHiddenActivity(
          report.postId,
          "COMMENT".equals(report.targetType) ? "COMMENT" : "CONTRIBUTION",
          report.targetAuthorId,
          report.targetId
        );
      }
    }
    report.status = "HIDE".equals(decision) ? "ACTIONED" : "DISMISSED";
    report.reviewerId = userId;
    report.reviewedAt = LocalDateTime.now(Clock.systemUTC());
    report.reviewNote = note.strip();
    int decided = reports.update(
      null,
      new UpdateWrapper<ContentReport>()
        .eq("id", report.id)
        .eq("status", "PENDING")
        .set("status", report.status)
        .set("reviewer_id", userId)
        .set("reviewed_at", report.reviewedAt)
        .set("review_note", report.reviewNote)
    );
    if (decided != 1) throw conflict("举报已经处理，请刷新审核队列");
    return view(report);
  }

  private boolean sourceReadable(
    Target target,
    ContentReport report,
    Long userId
  ) {
    if (report.publicToken != null) {
      var published = publications.findPublic(report.publicToken, userId);
      return (
        target != null &&
        !target.hidden &&
        published != null &&
        "POST".equals(report.targetType) &&
        report.postId.equals(published.id) &&
        report.postId.equals(target.post.id) &&
        report.targetAuthorId.equals(target.authorId)
      );
    }
    return (
      target != null &&
      !target.hidden &&
      report.postId.equals(target.post.id) &&
      report.circleId.equals(target.post.circleId) &&
      report.targetAuthorId.equals(target.authorId) &&
      access.canRead(target.post, userId) &&
      blocks.visible(userId, target.authorId)
    );
  }

  private ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "REVIEW_CONFLICT", message);
  }

  private Target resolve(String type, Long id, boolean lock) {
    if ("POST".equals(type)) {
      var post = lock ? posts.lockById(id) : posts.selectById(id);
      return post == null
        ? null
        : new Target(
            post,
            post.authorId,
            post.body,
            post.revision,
            Boolean.TRUE.equals(post.moderationHidden)
          );
    }
    if ("COMMENT".equals(type)) {
      var comment = lock ? comments.lockById(id) : comments.selectById(id);
      if (comment == null) return null;
      var post = posts.selectById(comment.postId);
      return post == null
        ? null
        : new Target(
            post,
            comment.authorId,
            comment.body,
            comment.revision,
            Boolean.TRUE.equals(comment.moderationHidden)
          );
    }
    if ("CONTRIBUTION".equals(type)) {
      var contribution = lock
        ? contributions.lockById(id)
        : contributions.selectById(id);
      if (contribution == null) return null;
      var post = posts.selectById(contribution.postId);
      return post == null
        ? null
        : new Target(
            post,
            contribution.authorId,
            contribution.body,
            contribution.revision,
            Boolean.TRUE.equals(contribution.moderationHidden)
          );
    }
    return null;
  }
}
