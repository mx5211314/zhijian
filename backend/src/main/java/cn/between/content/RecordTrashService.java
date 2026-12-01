package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class RecordTrashService {
  public static final int RETENTION_DAYS = 30;
  public static final int UNDO_SECONDS = 10;
  private final RecordDeletionMapper deletions;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final CircleMapper circles;
  private final PostPublicationMapper publications;
  private final NotificationEntryMapper notifications;
  private final AccessPolicy access;
  private final RecordHistoryService history;
  private final BlockPolicy blocks;
  private final RecordCleanupService cleanup;

  public RecordTrashService(RecordDeletionMapper deletions, PostMapper posts, ContributionMapper contributions,
      CircleMapper circles, PostPublicationMapper publications, NotificationEntryMapper notifications,
      AccessPolicy access, RecordHistoryService history, BlockPolicy blocks, RecordCleanupService cleanup) {
    this.deletions = deletions;
    this.posts = posts;
    this.contributions = contributions;
    this.circles = circles;
    this.publications = publications;
    this.notifications = notifications;
    this.access = access;
    this.history = history;
    this.blocks = blocks;
    this.cleanup = cleanup;
  }

  public record TrashItem(Long id, Long postId, String targetType, Long targetId, String title,
      String preview, String circleName, String reason, LocalDateTime deletedAt, LocalDateTime purgeAfter,
      long remainingSeconds, boolean canRestore, String restoreBlockedReason, boolean canPurge) {}
  public record TrashPage(List<TrashItem> items, Long nextCursor, LocalDateTime serverTime, int retentionDays) {}
  public record DeletionReceipt(Long deletionId, String targetType, Long targetId, Instant undoUntil) {}

  private DeletionReceipt receipt(RecordDeletion deletion) {
    return new DeletionReceipt(deletion.id, deletion.targetType, deletion.targetId,
        deletion.deletedAt.plusSeconds(UNDO_SECONDS).toInstant(ZoneOffset.UTC));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public DeletionReceipt deletePost(Long postId, Long userId) {
    var snapshot = access.requirePostForRemoval(postId, userId);
    if (snapshot.circleId != null) access.requireCircle(snapshot.circleId, userId);
    // 与成员变更同锁圈子；归档圈子仍允许移除自己的内容。
    if (snapshot.circleId != null) circles.lockById(snapshot.circleId);
    var post = deletions.lockPost(postId);
    if (post == null || Boolean.TRUE.equals(post.deleted) || !access.inOriginalScope(post, userId)) throw ApiException.notFound();
    if (!access.canDelete(post, userId)) throw ApiException.forbidden();
    history.capture(post, "BASELINE", null);
    var deletion = remember(postId, null, post.authorId, userId);
    // 恢复回收站内容时不重新占用已被其他记录使用的置顶名额。
    posts.update(null, new com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper<Post>()
      .eq("id", postId).set("pin_position", null));
    posts.deleteById(postId);
    publications.deleteById(postId);
    notifications.deleteForHiddenPost(postId);
    return receipt(deletion);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public DeletionReceipt deleteContribution(Long postId, Long contributionId, Long userId) {
    var snapshot = access.requirePostForRemoval(postId, userId);
    if (snapshot.circleId != null) circles.lockById(snapshot.circleId);
    var post = deletions.lockPost(postId);
    if (post == null || Boolean.TRUE.equals(post.deleted) || !access.inOriginalScope(post, userId)) throw ApiException.notFound();
    var addition = contributions.lockById(contributionId);
    if (addition == null || Boolean.TRUE.equals(addition.deleted) || !postId.equals(addition.postId)) throw ApiException.notFound();
    if (!userId.equals(addition.authorId) && !access.canDelete(post, userId)) throw ApiException.forbidden();
    history.capture(addition, "BASELINE", null);
    var deletion = remember(postId, addition.id, addition.authorId, userId);
    contributions.deleteById(addition.id);
    notifications.deleteForHiddenActivity(postId, "CONTRIBUTION", addition.authorId, addition.id);
    return receipt(deletion);
  }

  private RecordDeletion remember(Long postId, Long contributionId, Long authorId, Long userId) {
    var deletion = new RecordDeletion();
    deletion.postId = postId;
    deletion.contributionId = contributionId;
    deletion.targetType = contributionId == null ? "POST" : "CONTRIBUTION";
    deletion.targetId = contributionId == null ? postId : contributionId;
    deletion.authorId = authorId;
    deletion.deletedBy = userId;
    deletion.reason = userId.equals(authorId) ? "AUTHOR" : "MANAGER";
    deletion.deletedAt = LocalDateTime.now(Clock.systemUTC());
    deletion.purgeAfter = deletion.deletedAt.plusDays(RETENTION_DAYS);
    deletions.insert(deletion);
    return deletion;
  }

  /** 短时撤销绑定本次删除与操作者，不放宽原回收站的长期恢复权限。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void undo(Long deletionId, Long userId) {
    var snapshot = deletions.selectById(deletionId);
    if (snapshot == null || !userId.equals(snapshot.deletedBy)) throw ApiException.notFound();
    var parent = deletions.postIncludingDeleted(snapshot.postId);
    if (parent == null || !access.inOriginalScope(parent, userId) || !blocks.visible(userId, parent.authorId))
      throw ApiException.notFound();
    if (parent.circleId != null) access.requireActive(parent.circleId, userId);
    var post = deletions.lockPost(snapshot.postId);
    var addition = snapshot.contributionId == null ? null : deletions.lockContribution(snapshot.contributionId);
    var deletion = deletions.lockById(deletionId);
    if (deletion == null || !userId.equals(deletion.deletedBy) || !access.inOriginalScope(post, userId)
        || !blocks.visible(userId, post.authorId)) throw ApiException.notFound();
    if (!LocalDateTime.now(Clock.systemUTC()).isBefore(deletion.deletedAt.plusSeconds(UNDO_SECONDS)))
      throw ApiException.bad("已超过撤销时间，本人删除的内容仍可到回收站恢复");
    if (Boolean.TRUE.equals(post.moderationHidden) || (addition != null && Boolean.TRUE.equals(addition.moderationHidden)))
      throw ApiException.bad("内容已被审核隐藏，不能撤销删除");
    if (deletion.contributionId != null && (addition == null || !blocks.visible(userId, addition.authorId)))
      throw ApiException.notFound();
    if (!userId.equals(deletion.authorId) && !access.canDelete(post, userId)) throw ApiException.forbidden();
    if (deletion.contributionId != null && Boolean.TRUE.equals(post.deleted))
      throw ApiException.bad("请先恢复所属记录");
    if (deletion.contributionId == null) {
      if (deletions.restorePost(post.id) != 1) throw ApiException.notFound();
      history.capture(posts.selectById(post.id), "RECOVER", null);
    } else {
      if (deletions.restoreContribution(addition.id) != 1) throw ApiException.notFound();
      history.capture(contributions.selectById(addition.id), "RECOVER", null);
    }
    deletions.deleteById(deletion.id);
    publications.deleteById(post.id);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public TrashPage list(Long userId, Long cursor) {
    var now = LocalDateTime.now(Clock.systemUTC());
    var q = new QueryWrapper<RecordDeletion>().eq("author_id", userId).gt("purge_after", now)
        .inSql("post_id", "SELECT p.id FROM post p WHERE p.moderation_hidden = FALSE AND " +
            "p.author_id NOT IN (" + blocks.excludedSql(userId) + ") AND " +
            "((p.visibility = 'SELF' AND p.author_id = " + userId.longValue() + ") OR " +
            "(p.visibility = 'CIRCLE' AND EXISTS (SELECT 1 FROM circle_member m WHERE m.circle_id = p.circle_id AND m.user_id = " + userId.longValue() + ")))")
        .and(w -> w.isNull("contribution_id").or().inSql("contribution_id",
            "SELECT id FROM contribution WHERE moderation_hidden = FALSE"));
    if (cursor != null) q.lt("id", cursor);
    var rows = deletions.selectList(q.orderByDesc("id").last("LIMIT 21"));
    var page = rows.stream().limit(20).toList();
    var items = page.stream().map(d -> {
      var post = deletions.postIncludingDeleted(d.postId);
      var addition = d.contributionId == null ? null : deletions.contributionIncludingDeleted(d.contributionId);
      var circle = post.circleId == null ? null : circles.selectById(post.circleId);
      var body = addition == null ? post.body : addition.body;
      var blocked = blockedReason(d, post, addition, userId, now);
      return new TrashItem(d.id, d.postId, d.targetType, d.targetId, post.title,
          body.substring(0, Math.min(body.length(), 180)), circle == null ? "仅自己" : circle.name,
          d.reason, d.deletedAt, d.purgeAfter, Math.max(0, Duration.between(now, d.purgeAfter).getSeconds()),
          blocked.isEmpty(), blocked, "AUTHOR".equals(d.reason));
    }).toList();
    return new TrashPage(items, rows.size() > 20 ? page.getLast().id : null, now, RETENTION_DAYS);
  }

  private String blockedReason(RecordDeletion d, Post post, Contribution addition, Long userId, LocalDateTime now) {
    if (!"AUTHOR".equals(d.reason)) return "圈主管理删除，不能自行恢复";
    if (!now.isBefore(d.purgeAfter)) return "已超过可恢复期限";
    if (post == null || !access.inOriginalScope(post, userId)) return "已没有原圈子的成员权限";
    if (Boolean.TRUE.equals(post.moderationHidden) || (addition != null && Boolean.TRUE.equals(addition.moderationHidden)))
      return "内容已被审核隐藏，不能通过回收站恢复";
    if (d.contributionId != null && addition == null) return "这段补充已不可用";
    if (d.contributionId != null && Boolean.TRUE.equals(post.deleted)) return "请先恢复所属记录";
    if (post.circleId != null) {
      var circle = circles.selectById(post.circleId);
      if (circle == null || !"ACTIVE".equals(circle.status)) return "圈子已归档，启用后才能恢复";
    }
    return "";
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void purge(String type, Long id, Long deletionId, Long userId) {
    if (!Set.of("POST", "CONTRIBUTION").contains(type)) throw ApiException.notFound();
    var snapshot = deletions.selectOne(new QueryWrapper<RecordDeletion>().eq("target_type", type)
        .eq("target_id", id).eq("author_id", userId));
    if (snapshot == null) throw ApiException.notFound();
    var parent = deletions.postIncludingDeleted(snapshot.postId);
    if (parent == null || !access.inOriginalScope(parent, userId) || !blocks.visible(userId, parent.authorId))
      throw ApiException.notFound();
    if (parent.circleId != null) circles.lockById(parent.circleId);
    var post = deletions.lockPost(snapshot.postId);
    var addition = snapshot.contributionId == null ? null : deletions.lockContribution(snapshot.contributionId);
    var deletion = deletions.lockById(snapshot.id);
    if (deletion == null || !userId.equals(deletion.authorId) || !access.inOriginalScope(post, userId)
        || !blocks.visible(userId, post.authorId)) throw ApiException.notFound();
    if (!deletion.id.equals(deletionId)) throw new ApiException(org.springframework.http.HttpStatus.CONFLICT,
        "DELETION_CHANGED", "这条内容的删除状态已经变化，请刷新回收站后重试");
    if (!"AUTHOR".equals(deletion.reason)) throw ApiException.bad("圈主管理删除的内容不能自行永久删除");
    if (Boolean.TRUE.equals(post.moderationHidden) || (addition != null && Boolean.TRUE.equals(addition.moderationHidden)))
      throw ApiException.bad("内容已被审核隐藏，不能通过回收站永久删除");
    if ((deletion.contributionId == null && !Boolean.TRUE.equals(post.deleted))
        || (deletion.contributionId != null && (addition == null || !Boolean.TRUE.equals(addition.deleted))))
      throw ApiException.notFound();
    try {
      if (!cleanup.purgeLocked(deletion)) throw ApiException.notFound();
    } catch (org.springframework.dao.DataIntegrityViolationException error) {
      throw new ApiException(org.springframework.http.HttpStatus.CONFLICT, "RECORD_IN_USE",
          "这条内容仍被其他功能引用，请先移除相关引用后再永久删除");
    }
    cleanup.retryFilesAfterCommit();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void restore(String type, Long id, Long userId) {
    if (!Set.of("POST", "CONTRIBUTION").contains(type)) throw ApiException.notFound();
    var snapshot = deletions.selectOne(new QueryWrapper<RecordDeletion>().eq("target_type", type)
        .eq("target_id", id).eq("author_id", userId));
    if (snapshot == null) throw ApiException.notFound();
    var parent = deletions.postIncludingDeleted(snapshot.postId);
    if (parent == null || !access.inOriginalScope(parent, userId) || !blocks.visible(userId, parent.authorId)) throw ApiException.notFound();
    if (parent.circleId != null) access.requireActive(parent.circleId, userId);
    var post = deletions.lockPost(snapshot.postId);
    var addition = snapshot.contributionId == null ? null : deletions.lockContribution(snapshot.contributionId);
    var d = deletions.lockById(snapshot.id);
    if (d == null || !d.authorId.equals(userId) || !access.inOriginalScope(post, userId) || !blocks.visible(userId, post.authorId)) throw ApiException.notFound();
    var blocked = blockedReason(d, post, addition, userId, LocalDateTime.now(Clock.systemUTC()));
    if (!blocked.isEmpty()) throw ApiException.bad(blocked);
    if (d.contributionId == null) {
      if (deletions.restorePost(post.id) != 1) throw ApiException.notFound();
      history.capture(posts.selectById(post.id), "RECOVER", null);
    } else {
      if (deletions.restoreContribution(addition.id) != 1) throw ApiException.notFound();
      history.capture(contributions.selectById(addition.id), "RECOVER", null);
    }
    deletions.deleteById(d.id);
    publications.deleteById(post.id);
  }
}
