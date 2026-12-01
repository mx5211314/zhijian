package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.UserView;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class RecordHistoryService {
  private final RecordRevisionMapper revisions;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final AppUserMapper users;
  private final PostPublicationMapper publications;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final PostSearchIndex searchIndex;

  public RecordHistoryService(RecordRevisionMapper revisions, PostMapper posts,
      ContributionMapper contributions, AppUserMapper users, PostPublicationMapper publications,
      AccessPolicy access, BlockPolicy blocks, PostSearchIndex searchIndex) {
    this.revisions = revisions;
    this.posts = posts;
    this.contributions = contributions;
    this.users = users;
    this.publications = publications;
    this.access = access;
    this.blocks = blocks;
    this.searchIndex = searchIndex;
  }

  public record TextVersion(String title, String body, LocalDate occurredOn, String timeLabel,
      String location, String linkUrl) {}
  public record HistoryEntry(Long id, String targetType, Long targetId, UserView author,
      long revision, long currentRevision, LocalDateTime changedAt, String changeKind,
      TextVersion before, TextVersion after, boolean canRestore) {}
  public record HistoryPage(List<HistoryEntry> items, Long nextCursor) {}

  /** 首次编辑旧数据时补一个真实基线，不能虚构未留存的旧版本。调用方已经锁定主记录。 */
  public void capture(Post post, String kind, Long restoredFrom) {
    searchIndex.refresh(post);
    if (exists("POST", post.id, post.revision)) return;
    var row = base(post.id, null, "POST", post.id, post.authorId, post.revision, kind, restoredFrom);
    row.title = post.title;
    row.body = post.body;
    row.occurredOn = post.occurredOn;
    row.timeLabel = post.timeLabel;
    row.location = post.location;
    row.linkUrl = post.linkUrl;
    row.changedAt = "RECOVER".equals(kind) ? LocalDateTime.now(Clock.systemUTC()) : post.updatedAt;
    revisions.insert(row);
  }

  public void capture(Contribution contribution, String kind, Long restoredFrom) {
    if (exists("CONTRIBUTION", contribution.id, contribution.revision)) return;
    var row = base(contribution.postId, contribution.id, "CONTRIBUTION", contribution.id,
        contribution.authorId, contribution.revision, kind, restoredFrom);
    row.body = contribution.body;
    row.changedAt = "RECOVER".equals(kind) ? LocalDateTime.now(Clock.systemUTC()) :
        contribution.updatedAt == null ? contribution.createdAt : contribution.updatedAt;
    revisions.insert(row);
  }

  private boolean exists(String type, Long id, Long revision) {
    return revisions.selectCount(new QueryWrapper<RecordRevision>().eq("target_type", type)
        .eq("target_id", id).eq("revision", revision)) > 0;
  }

  private RecordRevision base(Long postId, Long contributionId, String type, Long id,
      Long authorId, Long revision, String kind, Long restoredFrom) {
    var row = new RecordRevision();
    row.postId = postId;
    row.contributionId = contributionId;
    row.targetType = type;
    row.targetId = id;
    row.authorId = authorId;
    row.revision = revision;
    row.changeKind = kind;
    row.restoredFromId = restoredFrom;
    row.title = row.timeLabel = row.location = row.linkUrl = "";
    return row;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public HistoryPage list(Long postId, Long userId, Long cursor) {
    var post = access.requirePost(postId, userId);
    var q = new QueryWrapper<RecordRevision>().eq("post_id", postId)
        .and(w -> w.eq("author_id", userId).or().notInSql("author_id", blocks.excludedSql(userId)))
        .and(w -> w.eq("target_type", "POST").or().inSql("contribution_id",
            "SELECT id FROM contribution WHERE deleted = FALSE AND moderation_hidden = FALSE AND post_id = " + postId.longValue()));
    if (cursor != null) q.lt("id", cursor);
    var rows = revisions.selectList(q.orderByDesc("id").last("LIMIT 21"));
    var page = rows.stream().limit(20).toList();
    boolean active = post.circleId == null || "ACTIVE".equals(access.requireCircle(post.circleId, userId).status);
    var items = page.stream().map(row -> {
      var previous = revisions.selectOne(new QueryWrapper<RecordRevision>()
          .eq("target_type", row.targetType).eq("target_id", row.targetId)
          .lt("revision", row.revision).orderByDesc("revision").last("LIMIT 1"));
      var addition = row.contributionId == null ? null : contributions.selectById(row.contributionId);
      long current = addition == null ? post.revision : addition.revision;
      return new HistoryEntry(row.id, row.targetType, row.targetId,
          access.userView(users.selectById(row.authorId), userId), row.revision, current,
          row.changedAt, row.changeKind, previous == null ? null : text(previous), text(row),
          row.authorId.equals(userId) && active && row.revision < current);
    }).toList();
    return new HistoryPage(items, rows.size() > 20 ? page.getLast().id : null);
  }

  private TextVersion text(RecordRevision row) {
    return new TextVersion(row.title, row.body, row.occurredOn, row.timeLabel, row.location, row.linkUrl);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void restore(Long postId, Long versionId, Long userId, long expectedRevision) {
    var post = access.requireWritablePost(postId, userId);
    var row = revisions.selectById(versionId);
    if (row == null || !postId.equals(row.postId)) throw ApiException.notFound();
    if (!row.authorId.equals(userId)) throw ApiException.forbidden();
    var now = LocalDateTime.now(Clock.systemUTC());
    if ("POST".equals(row.targetType)) {
      if (!post.authorId.equals(userId)) throw ApiException.forbidden();
      checkRevision(post.revision, expectedRevision);
      if (row.revision >= post.revision) throw ApiException.bad("请选择更早的历史版本");
      capture(post, "BASELINE", null);
      int changed = posts.update(null, new UpdateWrapper<Post>().eq("id", postId)
          .eq("revision", expectedRevision).eq("moderation_hidden", false)
          .set("title", row.title).set("body", row.body).set("occurred_on", row.occurredOn)
          .set("time_label", row.timeLabel).set("location", row.location).set("link_url", row.linkUrl)
          .set("updated_at", now).set("revision", expectedRevision + 1));
      if (changed != 1) throw conflict();
      capture(posts.selectById(postId), "RESTORE", row.id);
    } else {
      var addition = contributions.lockById(row.contributionId);
      if (addition == null || Boolean.TRUE.equals(addition.deleted) ||
          Boolean.TRUE.equals(addition.moderationHidden) || !postId.equals(addition.postId) ||
          !blocks.visible(userId, addition.authorId)) throw ApiException.notFound();
      if (!addition.authorId.equals(userId)) throw ApiException.forbidden();
      checkRevision(addition.revision, expectedRevision);
      if (row.revision >= addition.revision) throw ApiException.bad("请选择更早的历史版本");
      capture(addition, "BASELINE", null);
      int changed = contributions.update(null, new UpdateWrapper<Contribution>()
          .eq("id", addition.id).eq("revision", expectedRevision).eq("moderation_hidden", false)
          .set("body", row.body).set("updated_at", now).set("revision", expectedRevision + 1));
      if (changed != 1) throw conflict();
      capture(contributions.selectById(addition.id), "RESTORE", row.id);
    }
    publications.deleteById(postId);
  }

  private void checkRevision(long current, long expected) {
    if (current != expected) throw conflict();
  }
  private ApiException conflict() {
    return new ApiException(HttpStatus.CONFLICT, "REVISION_CONFLICT", "内容已被更新，请刷新历史后重试");
  }
}
