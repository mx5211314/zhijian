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
import java.time.*;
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
  private final BookmarkFolderService folders;
  private final RecordHistoryService history;
  private final RecordTrashService trash;
  private final MentionService mentions;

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
    PostPublicationMapper publications,
    BookmarkFolderService folders,
    RecordHistoryService history,
    RecordTrashService trash,
    MentionService mentions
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
    this.folders = folders;
    this.history = history;
    this.trash = trash;
    this.mentions = mentions;
  }

  public record SearchFilters(Long authorId, LocalDate fromDate, LocalDate toDate, Long folderId, String sort) {}
  public record AuthorOption(Long id, String displayName) {}

  public List<AuthorOption> authors(Long userId, Long circleId) {
    return posts.selectList(readableQuery(userId, circleId).select("DISTINCT author_id")).stream()
      .map(p -> users.selectById(p.authorId)).filter(Objects::nonNull)
      .map(u -> new AuthorOption(u.id, u.displayName))
      .sorted(Comparator.comparing(AuthorOption::displayName).thenComparing(AuthorOption::id)).toList();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public FeedPage feed(
    Long userId,
    Long circleId,
    String kind,
    String search,
    String scope,
    Long cursor,
    boolean photosOnly
  ) {
    return feed(userId, circleId, kind, search, scope, cursor, photosOnly, new SearchFilters(null, null, null, null, null));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public FeedPage feed(
    Long userId, Long circleId, String kind, String search, String scope, Long cursor,
    boolean photosOnly, SearchFilters filters
  ) {
    return feed(userId, circleId, kind, search, scope, cursor, photosOnly, filters, null);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public FeedPage feed(
    Long userId, Long circleId, String kind, String search, String scope, Long cursor,
    boolean photosOnly, SearchFilters filters, String sortCursor
  ) {
    var q = readableQuery(userId, circleId);
    if (scope != null && !Set.of("mine", "saved").contains(scope)) throw ApiException.bad("记录范围无效");
    if (filters.authorId() != null) q.eq("author_id", filters.authorId());
    if (filters.fromDate() != null && filters.toDate() != null && filters.fromDate().isAfter(filters.toDate()))
      throw ApiException.bad("开始日期不能晚于结束日期");
    for (var date : Arrays.asList(filters.fromDate(), filters.toDate()))
      if (date != null && (date.getYear() < 1 || date.getYear() > 9998)) throw ApiException.bad("日期超出支持范围");
    var zone = ZoneId.of("Asia/Shanghai");
    if (filters.fromDate() != null) q.ge("created_at", filters.fromDate().atStartOfDay(zone).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime());
    if (filters.toDate() != null) q.lt("created_at", filters.toDate().plusDays(1).atStartOfDay(zone).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime());
    if (kind != null && !kind.isBlank()) {
      if (!Set.of("NOTE", "MEMORY").contains(kind)) throw ApiException.bad(
        "记录类型无效"
      );
      q.eq("kind", kind);
    }
    if (search != null && !search.isBlank()) {
      if (search.length() > 100) throw ApiException.bad("搜索词过长");
      PostSearchIndex.search(q, search);
    }
    if ("mine".equals(scope)) q.eq("author_id", userId);
    if ("saved".equals(scope)) {
      if (filters.folderId() != null && filters.folderId() < 0) throw ApiException.bad("收藏夹无效");
      if (filters.folderId() != null && filters.folderId() > 0) folders.owned(filters.folderId(), userId);
      var folderSql = filters.folderId() == null ? "" : filters.folderId() == 0 ? " AND folder_id IS NULL" : " AND folder_id = " + filters.folderId().longValue();
      q.inSql(
        "id",
        "SELECT post_id FROM bookmark WHERE user_id = " + userId.longValue() + folderSql
      );
    } else if (filters.folderId() != null) throw ApiException.bad("收藏夹筛选只能用于收藏列表");
    if (photosOnly) q.apply(PostOrdering.visiblePhotos(userId, blocks));
    var sort = filters.sort() == null ? "newest" : filters.sort();
    if (!Set.of("newest", "oldest", "occurred", "recentInteraction", "photosFirst", "participated", "savedNewest", "savedOldest").contains(sort)) throw ApiException.bad("排序方式无效");
    boolean savedOrder = sort.startsWith("saved");
    if (savedOrder && !"saved".equals(scope)) throw ApiException.bad("收藏时间排序只能用于收藏列表");
    if ("participated".equals(sort)) PostOrdering.participated(q, userId);
    boolean ascending = Set.of("oldest", "savedOldest").contains(sort);
    String order = savedOrder ? "(SELECT b.id FROM bookmark b WHERE b.post_id = post.id AND b.user_id = " + userId.longValue() + ")" : "id";
    PostOrdering.Paging paging = null;
    if (savedOrder) {
      if (sortCursor != null) throw ApiException.bad("记录分页位置无效，请重新加载");
      if (cursor != null) {
        if (cursor <= 0) throw ApiException.bad("分页位置无效");
        q.apply(order + (ascending ? " > {0}" : " < {0}"), cursor);
      }
      q.last("ORDER BY " + order + (ascending ? " ASC" : " DESC") + " LIMIT 13");
    } else {
      paging = PostOrdering.apply(q, posts, blocks, userId, sort, cursor, sortCursor,
        circleId, kind, search, scope, photosOnly, filters.authorId(), filters.fromDate(), filters.toDate(), filters.folderId());
    }
    var items = posts.selectList(q);
    boolean more = items.size() > 12;
    var page = items.subList(0, Math.min(items.size(), 12));
    return new FeedPage(
      page
        .stream()
        .map(p -> view(p, userId))
        .toList(),
      more ? savedOrder ? bookmarks.selectOne(new QueryWrapper<Bookmark>().eq("post_id", page.getLast().id).eq("user_id", userId)).id : page.getLast().id : null,
      more && paging != null ? paging.encode(page.getLast().id) : null
    );
  }

  public PostView view(Post p, Long userId) {
    var bookmark = bookmarks.selectOne(new QueryWrapper<Bookmark>().eq("post_id", p.id).eq("user_id", userId));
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
      bookmark != null,
      bookmark == null ? null : bookmark.folderId,
      access.canDelete(p, userId),
      p.authorId.equals(userId) && editable,
      editable,
      mentions.view(p, "POST", p.id, userId),
      p.pinPosition,
      editable && access.isManager(p.circleId, userId)
    );
  }

  /** 动态与时间轴共用同一读权限前置条件，不用统计或分页绕开成员校验。 */
  public QueryWrapper<Post> readableQuery(Long userId, Long circleId) {
    var circleIds = access.circleIds(userId);
    var q = new QueryWrapper<Post>();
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
    return q;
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
          c.updatedAt,
          mentions.view(p, "COMMENT", c.id, userId),
          c.replyToCommentId,
          c.threadRootId,
          replyAuthor(c, userId)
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
          c.updatedAt,
          mentions.view(p, "CONTRIBUTION", c.id, userId)
        )
      )
      .toList();
    return new PostDetail(postView, cs, additions);
  }

  private MentionView replyAuthor(CommentEntry comment, Long userId) {
    if (comment.replyToCommentId == null) return null;
    var original = comments.selectById(comment.replyToCommentId);
    if (original == null || !comment.postId.equals(original.postId) || Boolean.TRUE.equals(original.moderationHidden)
        || !blocks.visible(userId, original.authorId)) return null;
    var author = users.selectById(original.authorId);
    return author == null ? null : new MentionView(author.id, author.displayName);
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
    media.organize(userId, input.mediaIds(), input.mediaCaptions());
    var added = mentions.replace(p, "POST", p.id, userId, input.mentionUserIds());
    mentions.notify(p, "POST", p.id, userId, p.body, added, null, true);
    history.capture(p, "CREATE", null);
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
    history.capture(post, "BASELINE", null);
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
    media.organize(userId, input.mediaIds(), input.mediaCaptions());
    // 新正文和照片必须重新预览确认，不能沿用旧公开同意。
    publications.deleteById(postId);
    history.capture(posts.selectById(postId), "EDIT", null);
    var added = mentions.replace(post, "POST", postId, userId, input.mentionUserIds());
    mentions.notify(post, "POST", postId, userId, input.body(), added, null, false);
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
    return editComment(postId, id, userId, text, revision, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail editComment(Long postId, Long id, Long userId, String text, Long revision, List<Long> mentionUserIds) {
    var post = access.requireWritablePost(postId, userId);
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
    var added = mentions.replace(post, "COMMENT", id, userId, mentionUserIds);
    mentions.notify(post, "COMMENT", id, userId, text, added, null, false);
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
    return editContribution(postId, id, userId, text, revision, images, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail editContribution(Long postId, Long id, Long userId, String text, Long revision, List<String> images, List<Long> mentionUserIds) {
    return editContribution(postId, id, userId, text, revision, images, mentionUserIds, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail editContribution(Long postId, Long id, Long userId, String text, Long revision, List<String> images, List<Long> mentionUserIds, Map<String, String> mediaCaptions) {
    var post = access.requireWritablePost(postId, userId);
    var contribution = contributions.selectById(id);
    if (
      contribution == null ||
      !postId.equals(contribution.postId) ||
      Boolean.TRUE.equals(contribution.moderationHidden) ||
      !blocks.visible(userId, contribution.authorId)
    ) throw ApiException.notFound();
    if (!userId.equals(contribution.authorId)) throw ApiException.forbidden();
    if (text.isBlank()) throw ApiException.bad("补充内容不能为空");
    history.capture(contribution, "BASELINE", null);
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
    media.organize(userId, images, mediaCaptions);
    history.capture(contributions.selectById(id), "EDIT", null);
    var added = mentions.replace(post, "CONTRIBUTION", id, userId, mentionUserIds);
    mentions.notify(post, "CONTRIBUTION", id, userId, text, added, null, false);
    return detail(postId, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public RecordTrashService.DeletionReceipt delete(Long postId, Long userId) {
    return trash.deletePost(postId, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail comment(Long postId, Long userId, String body) {
    return comment(postId, userId, body, null, List.of());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail comment(Long postId, Long userId, String body, Long replyToCommentId, List<Long> mentionUserIds) {
    var p = access.requireWritablePost(postId, userId);
    if (body.isBlank()) throw ApiException.bad("先写一点想说的话吧");
    var c = new CommentEntry();
    c.postId = postId;
    c.authorId = userId;
    c.body = body.strip();
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    c.revision = 0L;
    CommentEntry original = null;
    if (replyToCommentId != null) {
      original = comments.selectById(replyToCommentId);
      if (original == null || !postId.equals(original.postId) || Boolean.TRUE.equals(original.moderationHidden)
          || !blocks.visible(userId, original.authorId)) throw ApiException.notFound();
      c.replyToCommentId = original.id;
      c.threadRootId = original.threadRootId == null ? original.id : original.threadRootId;
    }
    comments.insert(c);
    if (!p.authorId.equals(userId)) publications.deleteById(postId);
    var added = mentions.replace(p, "COMMENT", c.id, userId, mentionUserIds);
    mentions.notify(p, "COMMENT", c.id, userId, body, added, original == null ? null : original.authorId, true);
    return detail(postId, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail contribute(
    Long postId,
    Long userId,
    String body,
    List<String> images
  ) {
    return contribute(postId, userId, body, images, List.of());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail contribute(Long postId, Long userId, String body, List<String> images, List<Long> mentionUserIds) {
    return contribute(postId, userId, body, images, mentionUserIds, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostDetail contribute(Long postId, Long userId, String body, List<String> images, List<Long> mentionUserIds, Map<String, String> mediaCaptions) {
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
    media.organize(userId, images, mediaCaptions);
    history.capture(c, "CREATE", null);
    var added = mentions.replace(p, "CONTRIBUTION", c.id, userId, mentionUserIds);
    mentions.notify(p, "CONTRIBUTION", c.id, userId, body, added, null, true);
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
    mentions.remove(postId, "COMMENT", id);
    notifications.deleteForHiddenActivity(postId, "COMMENT", c.authorId, id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public RecordTrashService.DeletionReceipt deleteContribution(Long postId, Long id, Long userId) {
    return trash.deleteContribution(postId, id, userId);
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

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView bookmark(Long postId, Long userId, boolean active) {
    // 收藏、取消和移动共用账号锁，重复请求不重建关系，也不会丢失收藏夹归属。
    users.lockById(userId);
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

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView moveBookmark(Long postId, Long userId, Long folderId) {
    // 收藏夹操作和移动按同一账号锁串行，避免删除收藏夹与移动竞争。
    users.lockById(userId);
    var post = access.requirePost(postId, userId);
    if (folderId != null) folders.owned(folderId, userId);
    var q = new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", userId);
    if (bookmarks.selectCount(q) == 0) throw ApiException.bad("请先收藏这条记录");
    bookmarks.update(null, new UpdateWrapper<Bookmark>().eq("post_id", postId).eq("user_id", userId).set("folder_id", folderId));
    return view(post, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView restoreBookmark(Long postId, Long userId, Long folderId) {
    users.lockById(userId);
    var post = access.requirePost(postId, userId);
    var query = new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", userId);
    // 用户已重新收藏或移动时保留最新归属，避免旧撤销覆盖后续操作。
    if (bookmarks.selectCount(query) == 0) {
      var bookmark = new Bookmark();
      bookmark.userId = userId;
      bookmark.postId = postId;
      bookmark.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
      bookmark.folderId = folderId != null && folders.list(userId).stream().anyMatch(folder -> folderId.equals(folder.id()))
          ? folderId : null;
      bookmarks.insert(bookmark);
    }
    return view(post, userId);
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
