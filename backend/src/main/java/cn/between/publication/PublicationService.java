package cn.between.publication;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.MediaView;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PublicationService {

  private final PostMapper posts;
  private final PostPublicationMapper publications;
  private final AppUserMapper users;
  private final CommentEntryMapper comments;
  private final ContributionMapper contributions;
  private final MediaAssetMapper assets;
  private final CircleMapper circles;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public PublicationService(
    PostMapper posts,
    PostPublicationMapper publications,
    AppUserMapper users,
    CommentEntryMapper comments,
    ContributionMapper contributions,
    MediaAssetMapper assets,
    CircleMapper circles,
    AccessPolicy access,
    BlockPolicy blocks
  ) {
    this.posts = posts;
    this.publications = publications;
    this.users = users;
    this.comments = comments;
    this.contributions = contributions;
    this.assets = assets;
    this.circles = circles;
    this.access = access;
    this.blocks = blocks;
  }

  /** 公开作者不复用含登录账号、简介和用户编号的 UserView。 */
  public record Author(String displayName, String avatarColor) {}

  public record PublicPost(
    Author author,
    String title,
    String body,
    LocalDate occurredOn,
    String timeLabel,
    String location,
    String linkUrl,
    LocalDateTime createdAt,
    List<MediaView> images,
    boolean canReport
  ) {}

  public record Options(
    boolean includeTime,
    boolean includeLocation,
    boolean includeLink
  ) {}

  public record Status(
    boolean eligible,
    String reason,
    Long revision,
    boolean active,
    String path,
    Options options,
    PublicPost preview
  ) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Status status(Long postId, Long userId) {
    return status(owned(postId, userId), userId);
  }

  private Status status(Post post, Long userId) {
    var reason = ineligibleReason(post);
    var publication = publications.selectById(post.id);
    boolean active =
      reason.isEmpty() &&
      publication != null &&
      Objects.equals(publication.revision, post.revision);
    var options = active
      ? options(publication)
      : new Options(false, false, false);
    return new Status(
      reason.isEmpty(),
      reason,
      post.revision,
      active,
      active ? "/share/" + publication.token : null,
      options,
      reason.isEmpty()
        ? projection(post, new Options(true, true, true), null, userId)
        : null
    );
  }

  /** 与编辑、评论和圈子成员变化共用圈子→主记录的锁顺序。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Status publish(
    Long postId,
    Long userId,
    Long revision,
    boolean confirmed,
    Options options
  ) {
    if (!confirmed) throw ApiException.bad("请先检查预览并确认公开");
    var snapshot = owned(postId, userId);
    if (snapshot.circleId != null) access.requireActive(
      snapshot.circleId,
      userId
    );
    var post = posts.lockById(postId);
    if (
      !access.canRead(post, userId) || !post.authorId.equals(userId)
    ) throw ApiException.notFound();
    if (!Objects.equals(post.revision, revision)) throw new ApiException(
      HttpStatus.CONFLICT,
      "REVISION_CONFLICT",
      "记录已更新，请重新打开分享预览再确认"
    );
    var reason = ineligibleReason(post);
    if (!reason.isEmpty()) throw ApiException.bad(reason);
    var current = publications.selectById(postId);
    if (
      current != null &&
      current.revision.equals(revision) &&
      options(current).equals(options)
    ) {
      return status(post, userId);
    }
    publications.deleteById(postId);
    var publication = new PostPublication();
    publication.postId = postId;
    publication.token = UUID.randomUUID().toString();
    publication.revision = revision;
    publication.includeTime = options.includeTime;
    publication.includeLocation = options.includeLocation;
    publication.includeLink = options.includeLink;
    publication.publishedAt = LocalDateTime.now(Clock.systemUTC());
    publications.insert(publication);
    return status(post, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void revoke(Long postId, Long userId) {
    // 即使已归档、退圈或审核隐藏，原作者仍可撤回自己曾经公开的链接。
    var snapshot = posts.selectById(postId);
    if (
      snapshot == null || !userId.equals(snapshot.authorId)
    ) throw ApiException.notFound();
    if (snapshot.circleId != null) circles.lockById(snapshot.circleId);
    var post = posts.lockById(postId);
    if (
      post == null || !userId.equals(post.authorId)
    ) throw ApiException.notFound();
    publications.deleteById(postId);
  }

  private Post owned(Long postId, Long userId) {
    var post = access.requirePost(postId, userId);
    if (!post.authorId.equals(userId)) throw ApiException.notFound();
    return post;
  }

  /** 每次读取重新鉴权；公开资格不会成为私密接口的通行证。 */
  public Post findPublic(String token, Long viewerId) {
    if (
      token == null ||
      !token.matches(
        "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
      )
    ) return null;
    var publication = publications.byToken(token);
    if (publication == null) return null;
    var post = posts.selectById(publication.postId);
    if (
      post == null ||
      !Objects.equals(publication.revision, post.revision) ||
      !ineligibleReason(post).isEmpty() ||
      (viewerId != null && !blocks.visible(viewerId, post.authorId))
    ) return null;
    return post;
  }

  public Post requirePublic(String token, Long viewerId) {
    var post = findPublic(token, viewerId);
    if (post == null) throw ApiException.notFound();
    return post;
  }

  // 正文、分享选项和图片必须属于同一数据库快照，避免混入并发编辑的新图片。
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public PublicPost read(String token, Long viewerId) {
    var post = requirePublic(token, viewerId);
    var publication = publications.byToken(token);
    if (publication == null) throw ApiException.notFound();
    return projection(post, options(publication), token, viewerId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MediaAsset readableMedia(String token, String mediaId, Long viewerId) {
    var post = requirePublic(token, viewerId);
    var asset = assets.selectById(mediaId);
    if (
      asset == null ||
      !post.id.equals(asset.postId) ||
      asset.contributionId != null ||
      !post.authorId.equals(asset.ownerId)
    ) throw ApiException.notFound();
    return asset;
  }

  private Options options(PostPublication publication) {
    return new Options(
      publication.includeTime,
      publication.includeLocation,
      publication.includeLink
    );
  }

  private String ineligibleReason(Post post) {
    if (
      Boolean.TRUE.equals(post.moderationHidden)
    ) return "内容已被审核隐藏，不能公开";
    if (
      !"NOTE".equals(post.kind)
    ) return "共同回忆包含朋友的经历，本期只开放独立日常的分享";
    if (
      !access.inOriginalScope(post, post.authorId)
    ) return "作者已没有原记录的读取权限";
    if (post.circleId != null) {
      var circle = circles.selectById(post.circleId);
      if (
        circle == null || !"ACTIVE".equals(circle.status)
      ) return "圈子已归档，不能公开分享";
    }
    if (
      comments.selectCount(
        new QueryWrapper<CommentEntry>()
          .eq("post_id", post.id)
          .ne("author_id", post.authorId)
      ) > 0 ||
      contributions.selectCount(
        new QueryWrapper<Contribution>()
          .eq("post_id", post.id)
          .ne("author_id", post.authorId)
      ) > 0
    ) {
      return "已有朋友参与评论或补充，请另写一条独立日常再分享";
    }
    if (
      assets.selectCount(
        new QueryWrapper<MediaAsset>()
          .eq("post_id", post.id)
          .ne("owner_id", post.authorId)
      ) > 0
    ) {
      return "记录含他人上传的照片，不能代为公开";
    }
    return "";
  }

  private PublicPost projection(
    Post post,
    Options options,
    String token,
    Long viewerId
  ) {
    var author = users.selectById(post.authorId);
    var images = assets
      .selectList(
        new QueryWrapper<MediaAsset>()
          .eq("post_id", post.id)
          .eq("owner_id", post.authorId)
          .isNull("contribution_id")
          .orderByAsc("created_at", "id")
      )
      .stream()
      .map(asset ->
        new MediaView(
          asset.id,
          token == null
            ? "/api/media/" + asset.id
            : "/api/public/posts/" + token + "/media/" + asset.id,
          asset.width,
          asset.height
        )
      )
      .toList();
    return new PublicPost(
      new Author(author.displayName, author.avatarColor),
      post.title,
      post.body,
      options.includeTime ? post.occurredOn : null,
      options.includeTime ? post.timeLabel : "",
      options.includeLocation ? post.location : "",
      options.includeLink ? post.linkUrl : "",
      post.createdAt,
      images,
      viewerId != null && !viewerId.equals(post.authorId)
    );
  }
}
