package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.*;
import cn.between.common.Views.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.net.URI;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PostService {

  private final PostMapper posts;
  private final AppUserMapper users;
  private final CircleMapper circles;
  private final ContributionMapper contributions;
  private final CommentEntryMapper comments;
  private final PostReactionMapper reactions;
  private final BookmarkMapper bookmarks;
  private final NotificationEntryMapper notifications;
  private final AccessPolicy access;
  private final MediaService media;
  private final BlockPolicy blocks;
  private final PostPublicationMapper publications;

  public PostService(
    PostMapper posts,
    AppUserMapper users,
    CircleMapper circles,
    ContributionMapper contributions,
    CommentEntryMapper comments,
    PostReactionMapper reactions,
    BookmarkMapper bookmarks,
    NotificationEntryMapper notifications,
    AccessPolicy access,
    MediaService media,
    BlockPolicy blocks,
    PostPublicationMapper publications
  ) {
    this.posts = posts;
    this.users = users;
    this.circles = circles;
    this.contributions = contributions;
    this.comments = comments;
    this.reactions = reactions;
    this.bookmarks = bookmarks;
    this.notifications = notifications;
    this.access = access;
    this.media = media;
    this.blocks = blocks;
    this.publications = publications;
  }

  public FeedPage feed(
    Long userId,
    Long circleId,
    String kind,
    String search,
    String scope,
    Long cursor,
    boolean photosOnly
  ) {
    var circleIds = access.circleIds(userId);
    var q = new QueryWrapper<Post>();
    // 权限过滤在数据库查询中完成，不能先读取全部内容再让前端隐藏。
    q.and(w -> {
      w.nested(n -> n.eq("visibility", "SELF").eq("author_id", userId));
      if (!circleIds.isEmpty()) w.or(n ->
        n.eq("visibility", "CIRCLE").in("circle_id", circleIds)
      );
    });
    q.eq("moderation_hidden", false).and(w ->
      w
        .eq("author_id", userId)
        .or()
        .notInSql("author_id", blocks.excludedSql(userId))
    );
    if (circleId != null) {
      access.requireCircle(circleId, userId);
      q.eq("circle_id", circleId);
    }
    if (kind != null && !kind.isBlank()) {
      if (!Set.of("NOTE", "MEMORY").contains(kind)) throw ApiException.bad(
        "记录类型无效"
      );
      q.eq("kind", kind);
    }
    if (search != null && !search.isBlank()) {
      if (search.length() > 100) throw ApiException.bad("搜索词过长");
      q.and(w ->
        w.like("title", search.strip()).or().like("body", search.strip())
      );
    }
    if ("mine".equals(scope)) q.eq("author_id", userId);
    if ("saved".equals(scope)) {
      q.inSql(
        "id",
        "SELECT post_id FROM bookmark WHERE user_id = " + userId.longValue()
      );
    }
    if (photosOnly) q.inSql(
      "id",
      "SELECT post_id FROM media_asset WHERE contribution_id IS NULL AND post_id IS NOT NULL"
    );
    if (cursor != null) q.lt("id", cursor);
    var items = posts.selectList(q.orderByDesc("id").last("LIMIT 13"));
    boolean more = items.size() > 12;
    var page = items.subList(0, Math.min(items.size(), 12));
    return new FeedPage(
      page
        .stream()
        .map(p -> view(p, userId))
        .toList(),
      more ? page.getLast().id : null
    );
  }

  public PostView view(Post p, Long userId) {
    var circle = p.circleId == null ? null : circles.selectById(p.circleId);
    boolean editable = circle == null || "ACTIVE".equals(circle.status);
    var reactionVisibility = new QueryWrapper<PostReaction>()
      .eq("post_id", p.id)
      .and(w ->
        w
          .eq("user_id", userId)
          .or()
          .notInSql("user_id", blocks.excludedSql(userId))
      );
    long reactionCount = reactions.selectCount(reactionVisibility);
    return new PostView(
      p.id,
      access.userView(users.selectById(p.authorId), userId),
      p.circleId,
      circle == null ? "仅自己" : circle.name,
      p.kind,
      p.visibility,
      p.title,
      p.body,
      p.occurredOn,
      p.timeLabel,
      p.location,
      p.linkUrl,
      p.createdAt,
      p.updatedAt,
      p.revision,
      media.images(p.id, null, userId),
      reactionCount,
      comments.selectCount(
        new QueryWrapper<CommentEntry>()
          .eq("post_id", p.id)
          .eq("moderation_hidden", false)
          .and(w ->
            w
              .eq("author_id", userId)
              .or()
              .notInSql("author_id", blocks.excludedSql(userId))
          )
      ),
      contributions.selectCount(
        new QueryWrapper<Contribution>()
          .eq("post_id", p.id)
          .eq("moderation_hidden", false)
          .and(w ->
            w
              .eq("author_id", userId)
              .or()
              .notInSql("author_id", blocks.excludedSql(userId))
          )
      ),
      reactions.selectCount(
        new QueryWrapper<PostReaction>()
          .eq("post_id", p.id)
          .eq("user_id", userId)
      ) > 0,
      bookmarks.selectCount(
        new QueryWrapper<Bookmark>().eq("post_id", p.id).eq("user_id", userId)
      ) > 0,
      access.canDelete(p, userId),
      p.authorId.equals(userId) && editable,
      editable
    );
  }

  public PostDetail detail(Long postId, Long userId) {
    var p = access.requirePost(postId, userId);
    var postView = view(p, userId);
    var cs = comments
      .selectList(
        new QueryWrapper<CommentEntry>()
          .eq("post_id", postId)
          .eq("moderation_hidden", false)
          .and(w ->
            w
              .eq("author_id", userId)
              .or()
              .notInSql("author_id", blocks.excludedSql(userId))
          )
          .orderByAsc("id")
      )
      .stream()
      .map(c ->
        new CommentView(
          c.id,
          access.userView(users.selectById(c.authorId), userId),
          c.body,
          c.createdAt,
          c.authorId.equals(userId) || postView.canDelete(),
          c.authorId.equals(userId) && postView.canInteract(),
          c.revision,
          c.updatedAt
        )
      )
      .toList();
    var additions = contributions
      .selectList(
        new QueryWrapper<Contribution>()
          .eq("post_id", postId)
          .eq("moderation_hidden", false)
          .and(w ->
            w
              .eq("author_id", userId)
              .or()
              .notInSql("author_id", blocks.excludedSql(userId))
          )
          .orderByAsc("id")
      )
      .stream()
      .map(c ->
        new ContributionView(
          c.id,
          access.userView(users.selectById(c.authorId), userId),
          c.body,
          c.createdAt,
          media.images(p.id, c.id, userId),
          c.authorId.equals(userId) || postView.canDelete(),
          c.authorId.equals(userId) && postView.canInteract(),
          c.revision,
          c.updatedAt
        )
      )
      .toList();
    return new PostDetail(postView, cs, additions);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView create(Long userId, PostInput input) {
    if (
      !Set.of("NOTE", "MEMORY").contains(input.kind())
    ) throw ApiException.bad("请选择有效的记录类型");
    if (
      !Set.of("SELF", "CIRCLE").contains(input.visibility())
    ) throw ApiException.bad("第一版仅支持私密或圈内分享");
    if ("CIRCLE".equals(input.visibility())) {
      if (input.circleId() == null) throw ApiException.bad("请选择圈子");
      access.requireActive(input.circleId(), userId);
    }
    if (
      "MEMORY".equals(input.kind()) && input.title().isBlank()
    ) throw ApiException.bad("给这段共同回忆起个名字吧");
    if (!input.linkUrl().isBlank()) validateUrl(input.linkUrl());
    var p = new Post();
    p.authorId = userId;
    p.circleId = "CIRCLE".equals(input.visibility()) ? input.circleId() : null;
    p.kind = input.kind();
    p.visibility = input.visibility();
    p.title = input.title().strip();
    p.body = input.body().strip();
    p.occurredOn = input.occurredOn();
    p.timeLabel = input.timeLabel().strip();
    p.location = input.location().strip();
    p.linkUrl = input.linkUrl().strip();
    p.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    p.updatedAt = p.createdAt;
    p.revision = 0L;
    posts.insert(p);
    media.attach(userId, p.id, null, input.mediaIds());
    return view(p, userId);
  }

  private static void validateUrl(String value) {
    try {
      var uri = URI.create(value.strip());
      if (
        uri.getScheme() == null ||
        !Set.of("http", "https").contains(
          uri.getScheme().toLowerCase(Locale.ROOT)
        ) ||
        uri.getHost() == null ||
        uri.getUserInfo() != null
      ) throw ApiException.bad("链接必须是有效的 HTTP 或 HTTPS 地址");
    } catch (IllegalArgumentException e) {
      throw ApiException.bad("链接地址格式不正确");
    }
  }

  private static ApiException conflict() {
    return new ApiException(
      org.springframework.http.HttpStatus.CONFLICT,
      "REVISION_CONFLICT",
      "内容已被更新，请重新打开后再编辑，避免覆盖新版本"
    );
  }

  /** 原作者编辑不会改变隐私范围、发布时间、类型及朋友的共同补充。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView edit(Long postId, Long userId, EditPostInput input) {
    var post = access.requireWritablePost(postId, userId);
    if (!post.authorId.equals(userId)) throw ApiException.forbidden();
    if (
      "MEMORY".equals(post.kind) && input.title().isBlank()
    ) throw ApiException.bad("共同回忆需要标题");
    if (!input.linkUrl().isBlank()) validateUrl(input.linkUrl());
    int changed = posts.update(
      null,
      new UpdateWrapper<Post>()
        .eq("id", postId)
        .eq("revision", input.revision())
        .eq("moderation_hidden", false)
        .set("title", input.title().strip())
        .set("body", input.body().strip())
        .set("occurred_on", input.occurredOn())
        .set("time_label", input.timeLabel().strip())
        .set("location", input.location().strip())
        .set("link_url", input.linkUrl().strip())
        .set("updated_at", LocalDateTime.now(java.time.Clock.systemUTC()))
        .set("revision", input.revision() + 1)
    );
    if (changed != 1) throw conflict();
    media.replace(userId, postId, null, input.mediaIds());
    // 新正文和照片必须重新预览确认，不能沿用旧公开同意。
    publications.deleteById(postId);
    return view(posts.selectById(postId), userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail editComment(
    Long postId,
    Long id,
    Long userId,
    String text,
    Long revision
  ) {
    access.requireWritablePost(postId, userId);
    var comment = comments.selectById(id);
    if (
      comment == null ||
      !postId.equals(comment.postId) ||
      Boolean.TRUE.equals(comment.moderationHidden) ||
      !blocks.visible(userId, comment.authorId)
    ) throw ApiException.notFound();
    if (!userId.equals(comment.authorId)) throw ApiException.forbidden();
    if (text.isBlank()) throw ApiException.bad("评论内容不能为空");
    int changed = comments.update(
      null,
      new UpdateWrapper<CommentEntry>()
        .eq("id", id)
        .eq("revision", revision)
        .eq("moderation_hidden", false)
        .set("body", text.strip())
        .set("revision", revision + 1)
        .set("updated_at", LocalDateTime.now(java.time.Clock.systemUTC()))
    );
    if (changed != 1) throw conflict();
    return detail(postId, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail editContribution(
    Long postId,
    Long id,
    Long userId,
    String text,
    Long revision,
    List<String> images
  ) {
    access.requireWritablePost(postId, userId);
    var contribution = contributions.selectById(id);
    if (
      contribution == null ||
      !postId.equals(contribution.postId) ||
      Boolean.TRUE.equals(contribution.moderationHidden) ||
      !blocks.visible(userId, contribution.authorId)
    ) throw ApiException.notFound();
    if (!userId.equals(contribution.authorId)) throw ApiException.forbidden();
    if (text.isBlank()) throw ApiException.bad("补充内容不能为空");
    int changed = contributions.update(
      null,
      new UpdateWrapper<Contribution>()
        .eq("id", id)
        .eq("revision", revision)
        .eq("moderation_hidden", false)
        .set("body", text.strip())
        .set("revision", revision + 1)
        .set("updated_at", LocalDateTime.now(java.time.Clock.systemUTC()))
    );
    if (changed != 1) throw conflict();
    media.replace(userId, postId, id, images);
    return detail(postId, userId);
  }

  @Transactional
  public void delete(Long postId, Long userId) {
    var p = access.requirePostForRemoval(postId, userId);
    if (!access.canDelete(p, userId)) throw ApiException.forbidden();
    // 数据库级联移除关联元数据，残留文件由离线清理任务处理，不再可访问。
    posts.deleteById(postId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail comment(Long postId, Long userId, String body) {
    var p = access.requireWritablePost(postId, userId);
    if (body.isBlank()) throw ApiException.bad("先写一点想说的话吧");
    var c = new CommentEntry();
    c.postId = postId;
    c.authorId = userId;
    c.body = body.strip();
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    c.revision = 0L;
    comments.insert(c);
    if (!p.authorId.equals(userId)) publications.deleteById(postId);
    notifyAuthor(p, userId, "COMMENT", body, c.id);
    return detail(postId, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail contribute(
    Long postId,
    Long userId,
    String body,
    List<String> images
  ) {
    var p = access.requireWritablePost(postId, userId);
    if (!"MEMORY".equals(p.kind)) throw ApiException.bad(
      "只有共同记录可以补充视角，日常可以留言"
    );
    if (body.isBlank()) throw ApiException.bad("写一点你记得的事吧");
    var c = new Contribution();
    c.postId = postId;
    c.authorId = userId;
    c.body = body.strip();
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    c.revision = 0L;
    contributions.insert(c);
    media.attach(userId, postId, c.id, images);
    notifyAuthor(p, userId, "CONTRIBUTION", body, c.id);
    return detail(postId, userId);
  }

  @Transactional
  public void deleteComment(Long postId, Long id, Long userId) {
    var p = access.requirePostForRemoval(postId, userId);
    var c = comments.selectById(id);
    if (c == null || !c.postId.equals(postId)) throw ApiException.notFound();
    if (
      !c.authorId.equals(userId) && !access.canDelete(p, userId)
    ) throw ApiException.forbidden();
    comments.deleteById(id);
    notifications.deleteForHiddenActivity(postId, "COMMENT", c.authorId, id);
  }

  @Transactional
  public void deleteContribution(Long postId, Long id, Long userId) {
    var p = access.requirePostForRemoval(postId, userId);
    var c = contributions.selectById(id);
    if (c == null || !c.postId.equals(postId)) throw ApiException.notFound();
    if (
      !c.authorId.equals(userId) && !access.canDelete(p, userId)
    ) throw ApiException.forbidden();
    contributions.deleteById(id);
    notifications.deleteForHiddenActivity(
      postId,
      "CONTRIBUTION",
      c.authorId,
      id
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView reaction(Long postId, Long userId, boolean active) {
    var p = active
      ? access.requireWritablePost(postId, userId)
      : access.requirePost(postId, userId);
    var q = new QueryWrapper<PostReaction>()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (!active) reactions.delete(q);
    else if (reactions.selectCount(q) == 0) {
      var r = new PostReaction();
      r.postId = postId;
      r.userId = userId;
      r.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
      reactions.insert(r);
    }
    return view(p, userId);
  }

  @Transactional
  public PostView bookmark(Long postId, Long userId, boolean active) {
    var p = access.requirePost(postId, userId);
    var q = new QueryWrapper<Bookmark>()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (!active) bookmarks.delete(q);
    else if (bookmarks.selectCount(q) == 0) {
      var b = new Bookmark();
      b.postId = postId;
      b.userId = userId;
      b.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
      bookmarks.insert(b);
    }
    return view(p, userId);
  }

  private void notifyAuthor(
    Post p,
    Long actorId,
    String kind,
    String body,
    Long activityId
  ) {
    if (p.authorId.equals(actorId)) return;
    var n = new NotificationEntry();
    n.userId = p.authorId;
    n.actorId = actorId;
    n.postId = p.id;
    n.kind = kind;
    n.activityId = activityId;
    n.body = body.strip().substring(0, Math.min(body.strip().length(), 180));
    n.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    notifications.insert(n);
  }
}
