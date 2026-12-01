package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.*;
import cn.between.domain.PostDraft;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DraftService {

  private final PostDraftMapper drafts;
  private final CircleMapper circles;
  private final AccessPolicy access;
  private final MediaService media;
  private final PostService posts;
  private final DraftMediaMapper draftMedia;
  private final MentionService mentions;
  private final DraftCollaborationMapper collaborations;

  public DraftService(
    PostDraftMapper drafts,
    CircleMapper circles,
    AccessPolicy access,
    MediaService media,
    PostService posts,
    DraftMediaMapper draftMedia,
    MentionService mentions,
    DraftCollaborationMapper collaborations
  ) {
    this.drafts = drafts;
    this.circles = circles;
    this.access = access;
    this.media = media;
    this.posts = posts;
    this.draftMedia = draftMedia;
    this.mentions = mentions;
    this.collaborations = collaborations;
  }

  public record DraftView(
    Long id,
    Long revision,
    Long circleId,
    String circleName,
    String kind,
    String visibility,
    String title,
    String body,
    LocalDate occurredOn,
    String timeLabel,
    String location,
    String linkUrl,
    List<MediaView> images,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,
    boolean canPublish,
    List<MentionView> mentions
  ) {}

  private PostDraft owned(Long id, Long userId) {
    var draft = drafts.selectOne(
      new QueryWrapper<PostDraft>().eq("id", id).eq("author_id", userId)
    );
    if (draft == null) throw ApiException.notFound();
    return draft;
  }

  private ApiException conflict() {
    return new ApiException(
      org.springframework.http.HttpStatus.CONFLICT,
      "REVISION_CONFLICT",
      "草稿已在另一个页面更新，请重新打开后继续"
    );
  }

  public List<DraftView> list(Long userId) {
    return drafts
      .selectList(
        new QueryWrapper<PostDraft>()
          .eq("author_id", userId)
          .orderByDesc("updated_at", "id")
          .last("LIMIT 50")
      )
      .stream()
      .map(draft -> view(draft, userId))
      .toList();
  }

  public DraftView detail(Long id, Long userId) {
    return view(owned(id, userId), userId);
  }

  private List<String> images(PostDraft draft) {
    return draftMedia.imageIds(draft.id);
  }

  private DraftView view(PostDraft draft, Long userId) {
    var circle =
      draft.circleId == null || !access.isMember(draft.circleId, userId)
        ? null
        : circles.selectById(draft.circleId);
    // 退圈后保留本人未发布文字，但不继续透露圈子资料，也不能直接发布回该圈。
    var pictures = media.draftImages(userId, draft.id);
    boolean canPublish =
      !draft.body.isBlank() &&
      (!"MEMORY".equals(draft.kind) || !draft.title.isBlank()) &&
      ("SELF".equals(draft.visibility) ||
        (circle != null && "ACTIVE".equals(circle.status))) &&
      pictures.size() == images(draft).size();
    return new DraftView(
      draft.id,
      draft.revision,
      draft.circleId,
      "SELF".equals(draft.visibility)
        ? "仅自己"
        : circle == null
          ? "原圈子已不可用"
          : circle.name,
      draft.kind,
      draft.visibility,
      draft.title,
      draft.body,
      draft.occurredOn,
      draft.timeLabel,
      draft.location,
      draft.linkUrl,
      pictures,
      draft.createdAt,
      draft.updatedAt,
      canPublish,
      mentions.selected(draft.circleId, mentionIds(draft), userId)
    );
  }

  private void validate(Long userId, DraftController.Input input) {
    if (
      !Set.of("NOTE", "MEMORY").contains(input.kind()) ||
      !Set.of("SELF", "CIRCLE").contains(input.visibility())
    ) throw ApiException.bad("草稿类型或范围无效");
    if ("CIRCLE".equals(input.visibility())) {
      if (input.circleId() == null) throw ApiException.bad("请选择圈子");
      access.requireCircle(input.circleId(), userId);
    }
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public DraftView create(Long userId, DraftController.Input input) {
    validate(userId, input);
    if (
      drafts.selectCount(
        new QueryWrapper<PostDraft>().eq("author_id", userId)
      ) >= 50
    ) throw ApiException.bad("最多保存 50 份草稿，请先整理已有草稿");
    var draft = new PostDraft();
    draft.authorId = userId;
    draft.revision = 0L;
    draft.createdAt = LocalDateTime.now(Clock.systemUTC());
    draft.updatedAt = draft.createdAt;
    fill(draft, input);
    drafts.insert(draft);
    media.replaceDraft(draft.id, userId, input.mediaIds());
    media.organize(userId, input.mediaIds(), input.mediaCaptions());
    // 创建与后续保存都返回数据库实际持久化的时间精度。
    return detail(draft.id, userId);
  }

  private void fill(PostDraft draft, DraftController.Input input) {
    draft.kind = input.kind();
    draft.visibility = input.visibility();
    draft.circleId = "SELF".equals(input.visibility())
      ? null
      : input.circleId();
    draft.title = input.title();
    draft.body = input.body();
    draft.occurredOn = input.occurredOn();
    draft.timeLabel = input.timeLabel();
    draft.location = input.location();
    draft.linkUrl = input.linkUrl();
    var requested = input.mentionUserIds() == null ? mentionIds(draft) : input.mentionUserIds();
    draft.mentionUserIds = mentions.validate(draft.circleId, draft.authorId, requested).toString();
  }

  private List<Long> mentionIds(PostDraft draft) {
    if (draft.mentionUserIds == null || draft.mentionUserIds.equals("[]")) return List.of();
    return Arrays.stream(draft.mentionUserIds.replace("[", "").replace("]", "").split(","))
      .map(String::strip).filter(s -> !s.isEmpty()).map(Long::valueOf).toList();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public DraftView save(Long id, Long userId, DraftController.Input input) {
    var draft = lockAtRevision(id, userId, input.revision());
    validate(userId, input);
    fill(draft, input);
    int changed = drafts.update(
      null,
      new UpdateWrapper<PostDraft>()
        .eq("id", id)
        .eq("author_id", userId)
        .eq("revision", input.revision())
        .set("kind", draft.kind)
        .set("visibility", draft.visibility)
        .set("circle_id", draft.circleId)
        .set("title", draft.title)
        .set("body", draft.body)
        .set("occurred_on", draft.occurredOn)
        .set("time_label", draft.timeLabel)
        .set("location", draft.location)
        .set("link_url", draft.linkUrl)
        .set("mention_user_ids", draft.mentionUserIds)
        .set("revision", input.revision() + 1)
        .set("updated_at", LocalDateTime.now(Clock.systemUTC()))
    );
    if (changed != 1) throw conflict();
    media.replaceDraft(id, userId, input.mediaIds());
    media.organize(userId, input.mediaIds(), input.mediaCaptions());
    return detail(id, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void delete(Long id, Long userId, Long revision) {
    lockAtRevision(id, userId, revision);
    media.replaceDraft(id, userId, List.of());
    if (
      drafts.delete(
        new QueryWrapper<PostDraft>()
          .eq("id", id)
          .eq("author_id", userId)
          .eq("revision", revision)
      ) != 1
    ) throw conflict();
  }

  /** 先锁定当前草稿；发布、绑定附件与删除草稿处于同一个事务。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView publish(Long id, Long userId, Long revision) {
    return publishLocked(id, userId, revision, false);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView publishCollaboration(Long id, Long userId, Long revision) {
    return publishLocked(id, userId, revision, true);
  }

  private PostView publishLocked(Long id, Long userId, Long revision, boolean reviewedCollaboration) {
    var draft = lockAtRevision(id, userId, revision);
    if (!reviewedCollaboration && collaborations.selectCount(
        new QueryWrapper<cn.between.domain.DraftCollaboration>().eq("draft_id", id)) > 0)
      throw new ApiException(org.springframework.http.HttpStatus.CONFLICT, "COLLABORATION_REVIEW_REQUIRED",
        "请在共同回忆协作中审阅并发布");
    if (draft.body.isBlank()) throw ApiException.bad("发布前请写一点正文");
    // 圈内发布先锁圈子再锁照片，和直接发布的顺序一致。
    if (draft.circleId != null) access.requireActive(draft.circleId, userId);
    var input = new PostInput(
      draft.kind,
      draft.visibility,
      draft.circleId,
      draft.title,
      draft.body,
      draft.occurredOn,
      draft.timeLabel,
      draft.location,
      draft.linkUrl,
      media.takeDraftImages(id, userId),
      mentionIds(draft)
    );
    var post = posts.create(userId, input);
    drafts.deleteById(id);
    return post;
  }

  private PostDraft lockAtRevision(Long id, Long userId, Long revision) {
    // 协作操作先锁圈子再锁原稿；个人编辑和删除遵循相同顺序，避免反向等待。
    var collaboration = collaborations.selectOne(
      new QueryWrapper<cn.between.domain.DraftCollaboration>().eq("draft_id", id).eq("author_id", userId));
    if (collaboration != null) circles.lockById(collaboration.circleId);
    var draft = drafts.lockOwned(id, userId);
    if (draft == null) throw ApiException.notFound();
    if (!Objects.equals(revision, draft.revision)) throw conflict();
    return draft;
  }
}
