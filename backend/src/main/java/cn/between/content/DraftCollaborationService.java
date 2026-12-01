package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 协作草稿独立于个人草稿读取接口；每次访问均重新校验邀请和圈子成员资格。 */
@Service
public class DraftCollaborationService {
  private static final int MAX_COLLABORATORS = 20;
  private static final int MAX_SECTIONS = 50;

  private final DraftCollaborationMapper collaborations;
  private final DraftCollaboratorMapper collaborators;
  private final DraftCollaborationSectionMapper sections;
  private final DraftCollaborationSuggestionMapper suggestions;
  private final PostDraftMapper drafts;
  private final AppUserMapper users;
  private final DraftMediaMapper draftMedia;
  private final CircleMapper circles;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final DraftService draftService;
  private final ContentWriteService writes;
  private final org.springframework.jdbc.core.JdbcTemplate reviewStore;

  public DraftCollaborationService(DraftCollaborationMapper collaborations,
      DraftCollaboratorMapper collaborators, DraftCollaborationSectionMapper sections,
      DraftCollaborationSuggestionMapper suggestions, PostDraftMapper drafts,
      AppUserMapper users, DraftMediaMapper draftMedia, CircleMapper circles, AccessPolicy access,
      BlockPolicy blocks, DraftService draftService, ContentWriteService writes,
      org.springframework.jdbc.core.JdbcTemplate reviewStore) {
    this.collaborations = collaborations;
    this.collaborators = collaborators;
    this.sections = sections;
    this.suggestions = suggestions;
    this.drafts = drafts;
    this.users = users;
    this.draftMedia = draftMedia;
    this.circles = circles;
    this.access = access;
    this.blocks = blocks;
    this.draftService = draftService;
    this.writes = writes;
    this.reviewStore = reviewStore;
  }

  public record CreateInput(List<Long> collaboratorIds) {}
  public record SectionInput(String title) {}
  public record SectionBodyInput(Long revision, String body) {}
  public record SuggestionInput(String proposedBody, String note) {}
  public record DecisionInput(Long revision, String action) {
    public DecisionInput(Long revision, Boolean accept) { this(revision, accept == null ? null : accept ? "ACCEPT" : "REJECT"); }
  }
  public record PublishInput(Long draftRevision, String previewRevision) {}
  public record SectionView(Long id, String title, String body, Long claimantId,
      String claimantName, Long sourceAuthorId, String sourceAuthorName, String status, Long revision) {}
  public record SuggestionView(Long id, Long sectionId, Views.UserView author,
      String proposedBody, String note, String status, Long revision, LocalDateTime createdAt, LocalDateTime stagedAt) {}
  public record CollaborationView(Long id, Long draftId, Long draftRevision, String draftTitle,
      Long circleId, String circleName, Views.UserView author, List<Views.UserView> collaborators,
      String originalBody, List<SectionView> sections, List<SuggestionView> suggestions, String previewBody,
      int imageCount, long pendingSuggestionCount, boolean canPublish, LocalDateTime updatedAt,
      String previewRevision) {}

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView create(Long draftId, Long userId, CreateInput input) {
    var draft = draftService.detail(draftId, userId);
    if (!"MEMORY".equals(draft.kind()) || !"CIRCLE".equals(draft.visibility()) || draft.circleId() == null)
      throw ApiException.bad("只有圈内共同回忆草稿可以开启协作");
    var circle = access.requireActive(draft.circleId(), userId);
    var lockedDraft = drafts.lockOwned(draftId, userId);
    if (lockedDraft == null || !"MEMORY".equals(lockedDraft.kind)
        || !"CIRCLE".equals(lockedDraft.visibility) || !Objects.equals(circle.id, lockedDraft.circleId))
      throw ApiException.notFound();
    if (collaborations.selectCount(new QueryWrapper<DraftCollaboration>().eq("draft_id", draftId)) > 0)
      throw new ApiException(HttpStatus.CONFLICT, "COLLABORATION_EXISTS", "这份草稿已经开启协作");
    var requested = input == null || input.collaboratorIds() == null ? List.<Long>of() : input.collaboratorIds();
    var unique = new LinkedHashSet<>(requested);
    if (unique.isEmpty() || unique.contains(null) || unique.size() != requested.size()
        || unique.size() > MAX_COLLABORATORS || unique.contains(userId))
      throw ApiException.bad("协作者名单无效，最多邀请 20 位圈友");
    for (Long collaboratorId : unique) {
      if (!access.isMember(circle.id, collaboratorId)) throw ApiException.bad("只能邀请当前圈子成员");
      if (!blocks.visible(userId, collaboratorId) || !blocks.visible(collaboratorId, userId))
        throw ApiException.bad("当前隐私关系不允许邀请其中一位成员");
    }
    var collaboration = new DraftCollaboration();
    collaboration.draftId = draftId;
    collaboration.authorId = userId;
    collaboration.circleId = circle.id;
    collaboration.createdAt = now();
    collaborations.insert(collaboration);
    for (Long collaboratorId : unique) {
      var invite = new DraftCollaborator();
      invite.collaborationId = collaboration.id;
      invite.userId = collaboratorId;
      invite.invitedAt = now();
      collaborators.insert(invite);
    }
    return view(collaboration, userId);
  }

  public List<CollaborationView> list(Long userId) {
    var invitedIds = collaborators.selectList(new QueryWrapper<DraftCollaborator>().eq("user_id", userId))
      .stream().map(item -> item.collaborationId).toList();
    var query = new QueryWrapper<DraftCollaboration>().and(w -> {
      w.eq("author_id", userId);
      if (!invitedIds.isEmpty()) w.or().in("id", invitedIds);
    }).orderByDesc("id").last("LIMIT 100");
    return collaborations.selectList(query).stream().filter(item -> canAccess(item, userId)
        && isActive(item.circleId))
      .map(item -> view(item, userId)).toList();
  }

  public CollaborationView detail(Long id, Long userId) {
    return view(requireAccess(id, userId), userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView addSection(Long id, Long userId, SectionInput input) {
    var collaboration = lockAccess(id, userId);
    requireAuthor(collaboration, userId);
    if (input == null || input.title() == null || input.title().isBlank() || input.title().length() > 100)
      throw ApiException.bad("分段标题须为 1 至 100 个字符");
    if (sections.selectCount(new QueryWrapper<DraftCollaborationSection>().eq("collaboration_id", id)) >= MAX_SECTIONS)
      throw ApiException.bad("每份协作草稿最多创建 50 个分段");
    var section = new DraftCollaborationSection();
    section.collaborationId = id;
    section.title = input.title().strip();
    section.body = "";
    section.status = "OPEN";
    section.revision = 0L;
    section.createdAt = now();
    section.updatedAt = section.createdAt;
    sections.insert(section);
    return view(collaboration, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView claim(Long id, Long sectionId, Long userId) {
    var collaboration = lockAccess(id, userId);
    requireCollaborator(collaboration, userId);
    var section = sectionForUpdate(id, sectionId);
    if (userId.equals(section.claimantId)) return view(collaboration, userId);
    if (section.claimantId != null || !"OPEN".equals(section.status))
      throw new ApiException(HttpStatus.CONFLICT, "SECTION_CLAIMED", "这段已经由其他圈友认领");
    sections.update(null, new UpdateWrapper<DraftCollaborationSection>().eq("id", sectionId)
      .eq("collaboration_id", id).isNull("claimant_id").set("claimant_id", userId)
      .set("status", "CLAIMED").set("revision", section.revision + 1).set("updated_at", now()));
    return view(collaboration, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView saveSection(Long id, Long sectionId, Long userId, SectionBodyInput input) {
    var collaboration = lockAccess(id, userId);
    var section = sectionForUpdate(id, sectionId);
    if (!collaboration.authorId.equals(userId) && !userId.equals(section.claimantId)) throw ApiException.forbidden();
    if (input == null || input.revision() == null || !Objects.equals(input.revision(), section.revision))
      throw revisionConflict();
    if (input.body() == null || input.body().length() > 10000) throw ApiException.bad("分段正文最多 10000 个字符");
    String body = input.body().strip();
    int changed = sections.update(null, new UpdateWrapper<DraftCollaborationSection>().eq("id", sectionId)
      .eq("collaboration_id", id).eq("revision", input.revision())
      .set("body", body).set("source_author_id", body.isBlank() ? null : userId).set("status", body.isBlank()
        ? (section.claimantId == null ? "OPEN" : "CLAIMED") : "COMPLETED")
      .set("revision", input.revision() + 1).set("updated_at", now()));
    if (changed != 1) throw revisionConflict();
    return view(collaboration, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView suggest(Long id, Long sectionId, Long userId, SuggestionInput input) {
    var collaboration = lockAccess(id, userId);
    requireParticipant(collaboration, userId);
    var section = sectionForUpdate(id, sectionId);
    if (input == null || input.proposedBody() == null || input.proposedBody().isBlank() || input.proposedBody().length() > 10000)
      throw ApiException.bad("修改建议须为 1 至 10000 个字符");
    if (input.note() != null && input.note().length() > 500) throw ApiException.bad("建议说明最多 500 个字符");
    var suggestion = new DraftCollaborationSuggestion();
    suggestion.collaborationId = id;
    suggestion.sectionId = sectionId;
    suggestion.authorId = userId;
    suggestion.proposedBody = input.proposedBody().strip();
    suggestion.note = input.note() == null ? "" : input.note().strip();
    suggestion.baseSectionRevision = section.revision;
    suggestion.status = "PENDING";
    suggestion.revision = 0L;
    suggestion.createdAt = now();
    suggestions.insert(suggestion);
    return view(collaboration, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CollaborationView decide(Long id, Long suggestionId, Long userId, DecisionInput input) {
    var collaboration = lockAccess(id, userId);
    requireAuthor(collaboration, userId);
    var suggestion = suggestions.lockSuggestion(suggestionId, id);
    if (suggestion == null) throw ApiException.notFound();
    if (input == null || input.revision() == null || !Objects.equals(input.revision(), suggestion.revision)
        || !isUnresolved(suggestion.status)) throw revisionConflict();
    var section = sectionForUpdate(id, suggestion.sectionId);
    if (input.action() == null || !List.of("ACCEPT", "REJECT", "STAGE").contains(input.action()))
      throw ApiException.bad("请选择采纳、拒绝或暂存");
    boolean accept = "ACCEPT".equals(input.action());
    boolean stage = "STAGE".equals(input.action());
    if (accept && !Objects.equals(section.revision, suggestion.baseSectionRevision))
      throw new ApiException(HttpStatus.CONFLICT, "SECTION_REVISION_CONFLICT", "分段已更新；请重新提交基于最新版的建议");
    if (accept) {
      int sectionChanged = sections.update(null, new UpdateWrapper<DraftCollaborationSection>().eq("id", section.id)
        .eq("revision", section.revision).set("body", suggestion.proposedBody)
        .set("source_author_id", suggestion.authorId)
        .set("status", "COMPLETED").set("revision", section.revision + 1).set("updated_at", now()));
      if (sectionChanged != 1) throw revisionConflict();
    }
    int changed = suggestions.update(null, new UpdateWrapper<DraftCollaborationSuggestion>().eq("id", suggestionId)
      .eq("collaboration_id", id).eq("revision", suggestion.revision).in("status", List.of("PENDING", "STAGED"))
      .set("status", stage ? "STAGED" : accept ? "ACCEPTED" : "REJECTED").set("revision", suggestion.revision + 1)
      .set("staged_at", stage ? now() : null).set("decided_at", stage ? null : now()));
    if (changed != 1) throw revisionConflict();
    return view(collaboration, userId);
  }

  public cn.between.common.Views.PostView publish(Long id, Long userId, Long draftRevision,
      String previewRevision, String requestKey) {
    return writes.publishCollaborativeDraft(id, userId, new PublishInput(draftRevision, previewRevision), requestKey,
      () -> publishOnce(id, userId, draftRevision, previewRevision));
  }

  // 由 ContentWriteService 的事务同时提交发布记录与幂等回执。
  private cn.between.common.Views.PostView publishOnce(Long id, Long userId, Long draftRevision, String previewRevision) {
    var collaboration = lockAccess(id, userId);
    requireAuthor(collaboration, userId);
    var draft = drafts.lockOwned(collaboration.draftId, userId);
    if (draft == null || !canAccess(collaboration, userId)) throw ApiException.notFound();
    if (!Objects.equals(draftRevision, draft.revision)) throw revisionConflict();
    var parts = sections.selectList(new QueryWrapper<DraftCollaborationSection>()
      .eq("collaboration_id", id).orderByAsc("id"));
    var currentSuggestions = suggestions.selectList(new QueryWrapper<DraftCollaborationSuggestion>()
      .eq("collaboration_id", id).orderByAsc("id"));
    if (!Objects.equals(previewRevision, previewRevision(draft.revision, parts, currentSuggestions)))
      throw revisionConflict();
    long pending = currentSuggestions.stream().filter(item -> isUnresolved(item.status)).count();
    if (parts.isEmpty() || parts.stream().anyMatch(part -> !"COMPLETED".equals(part.status) || part.body.isBlank()) || pending > 0)
      throw ApiException.bad("请先完成所有分段，并处理完待确认建议");
    var draftView = draftService.detail(draft.id, userId);
    if (draftView.images().size() != draftMedia.imageIds(draft.id).size())
      throw ApiException.bad("原稿照片已不可用，请先返回原稿检查附件");
    String body = previewBody(draftView.body(), parts);
    if (body.isBlank()) throw ApiException.bad("发布前请完成记录正文");
    if (body.length() > 10000) throw ApiException.bad("合成正文最多 10000 个字符，请先精简原稿或分段");
    if (draft.title.isBlank()) throw ApiException.bad("请先在原稿填写共同回忆标题");
    var mediaIds = draftView.images().stream().map(Views.MediaView::id).toList();
    var mentionIds = draftView.mentions() == null ? List.<Long>of()
      : draftView.mentions().stream().map(Views.MentionView::id).toList();
    var update = new DraftController.Input(draft.revision, draft.kind, draft.visibility,
      draft.circleId, draft.title, body, draft.occurredOn, draft.timeLabel, draft.location,
      draft.linkUrl, mediaIds, mentionIds);
    var saved = draftService.save(draft.id, userId, update);
    var published = draftService.publishCollaboration(draft.id, userId, saved.revision());
    recordReviewConfirmation(published.id(), userId, body, draftView.body(), parts);
    return published;
  }

  private CollaborationView view(DraftCollaboration collaboration, Long userId) {
    assertCurrentAccess(collaboration, userId);
    var circle = access.requireActive(collaboration.circleId, userId);
    var draft = draftService.detail(collaboration.draftId, collaboration.authorId);
    var sectionsList = sections.selectList(new QueryWrapper<DraftCollaborationSection>()
      .eq("collaboration_id", collaboration.id).orderByAsc("id"));
    var sectionViews = sectionsList.stream().map(section -> new SectionView(section.id, section.title,
      section.body, section.claimantId, section.claimantId == null ? null
        : activeParticipant(collaboration, section.claimantId) && blocks.visible(userId, section.claimantId)
          ? displayName(section.claimantId) : "原认领者",
      section.sourceAuthorId, section.sourceAuthorId == null ? null
        : activeParticipant(collaboration, section.sourceAuthorId) && blocks.visible(userId, section.sourceAuthorId)
          ? displayName(section.sourceAuthorId) : "原内容提交者",
      section.status, section.revision)).toList();
    var invited = collaborators.selectList(new QueryWrapper<DraftCollaborator>()
      .eq("collaboration_id", collaboration.id).orderByAsc("id"));
    var people = new ArrayList<Views.UserView>();
    people.add(access.userView(users.selectById(collaboration.authorId), userId));
    for (var invite : invited) {
      if (activeParticipant(collaboration, invite.userId) && blocks.visible(userId, invite.userId))
        people.add(access.userView(users.selectById(invite.userId), userId));
    }
    var currentSuggestions = suggestions.selectList(new QueryWrapper<DraftCollaborationSuggestion>()
      .eq("collaboration_id", collaboration.id).orderByAsc("id"));
    var suggestionViews = currentSuggestions.stream()
      .map(item -> new SuggestionView(item.id, item.sectionId,
        activeParticipant(collaboration, item.authorId) && blocks.visible(userId, item.authorId)
          ? access.userView(users.selectById(item.authorId), userId) : null,
        item.proposedBody, item.note, item.status, item.revision, item.createdAt, item.stagedAt)).toList();
    long pending = suggestionViews.stream().filter(item -> isUnresolved(item.status())).count();
    String preview = previewBody(draft.body(), sectionsList);
    boolean canPublish = collaboration.authorId.equals(userId) && !draft.title().isBlank()
      && preview.length() <= 10000 && draft.images().size() == draftMedia.imageIds(draft.id()).size()
      && !sectionsList.isEmpty() && pending == 0
      && sectionsList.stream().allMatch(part -> "COMPLETED".equals(part.status) && !part.body.isBlank());
    return new CollaborationView(collaboration.id, collaboration.draftId, draft.revision(), draft.title(),
      circle.id, circle.name, access.userView(users.selectById(collaboration.authorId), userId),
      List.copyOf(people), draft.body(), sectionViews, suggestionViews, preview, draft.images().size(), pending,
      canPublish, sectionsList.stream().map(part -> part.updatedAt).filter(Objects::nonNull)
        .max(LocalDateTime::compareTo).orElse(collaboration.createdAt),
      previewRevision(draft.revision(), sectionsList, currentSuggestions));
  }

  private boolean isUnresolved(String status) {
    return "PENDING".equals(status) || "STAGED".equals(status);
  }

  private void recordReviewConfirmation(Long postId, Long confirmerId, String finalBody,
      String originalBody, List<DraftCollaborationSection> parts) {
    reviewStore.update("INSERT INTO post_collaboration_review(post_id,confirmer_id,confirmed_at,body_sha256) VALUES(?,?,?,?)",
      postId, confirmerId, now(), sha256(finalBody));
    int position = 0;
    if (originalBody != null && !originalBody.isBlank()) {
      insertAttribution(postId, position++, "原稿", confirmerId);
    }
    for (var part : parts) {
      insertAttribution(postId, position++, part.title,
        part.sourceAuthorId == null ? confirmerId : part.sourceAuthorId);
    }
  }

  private void insertAttribution(Long postId, int position, String title, Long sourceAuthorId) {
    reviewStore.update("INSERT INTO post_collaboration_attribution(post_id,position,section_title,source_author_id) VALUES(?,?,?,?)",
      postId, position, title, sourceAuthorId);
  }

  private String sha256(String text) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
        .digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException error) {
      throw new IllegalStateException("无法校验共同回忆来源", error);
    }
  }

  private String previewRevision(Long draftRevision, List<DraftCollaborationSection> parts,
      List<DraftCollaborationSuggestion> decisions) {
    var version = new StringBuilder("draft:").append(draftRevision);
    for (var part : parts) version.append(";section:").append(part.id).append(':').append(part.revision);
    for (var decision : decisions) version.append(";suggestion:").append(decision.id).append(':').append(decision.revision);
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
        .digest(version.toString().getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException error) {
      throw new IllegalStateException("无法生成协作预览版本", error);
    }
  }

  private String previewBody(String original, List<DraftCollaborationSection> parts) {
    var body = new StringBuilder(original == null ? "" : original.strip());
    for (var part : parts) {
      if (!"COMPLETED".equals(part.status) || part.body == null || part.body.isBlank()) continue;
      if (!body.isEmpty()) body.append("\n\n");
      body.append("【").append(part.title).append("】\n").append(part.body.strip());
    }
    return body.toString();
  }

  private String displayName(Long userId) {
    var user = users.selectById(userId);
    return user == null ? "圈友" : user.displayName;
  }

  private boolean canAccess(DraftCollaboration collaboration, Long userId) {
    if (!collaboration.authorId.equals(userId) && collaborators.selectCount(new QueryWrapper<DraftCollaborator>()
        .eq("collaboration_id", collaboration.id).eq("user_id", userId)) == 0) return false;
    var draft = drafts.selectById(collaboration.draftId);
    return draft != null && collaboration.authorId.equals(draft.authorId)
      && "MEMORY".equals(draft.kind) && "CIRCLE".equals(draft.visibility)
      && Objects.equals(collaboration.circleId, draft.circleId)
      && access.isMember(collaboration.circleId, collaboration.authorId)
      && access.isMember(collaboration.circleId, userId)
      && blocks.visible(collaboration.authorId, userId)
      && blocks.visible(userId, collaboration.authorId);
  }

  private boolean activeParticipant(DraftCollaboration collaboration, Long userId) {
    return collaboration.authorId.equals(userId)
      || (collaborators.selectCount(new QueryWrapper<DraftCollaborator>()
          .eq("collaboration_id", collaboration.id).eq("user_id", userId)) > 0
        && access.isMember(collaboration.circleId, userId)
        && blocks.visible(collaboration.authorId, userId)
        && blocks.visible(userId, collaboration.authorId));
  }

  private boolean isActive(Long circleId) {
    var circle = circles.selectById(circleId);
    return circle != null && "ACTIVE".equals(circle.status);
  }

  private DraftCollaboration requireAccess(Long id, Long userId) {
    var item = collaborations.selectById(id);
    if (item == null || !canAccess(item, userId)) throw ApiException.notFound();
    access.requireActive(item.circleId, userId);
    return item;
  }

  private DraftCollaboration lockAccess(Long id, Long userId) {
    var snapshot = requireAccess(id, userId);
    var circle = access.requireActive(snapshot.circleId, userId);
    var locked = collaborations.lockById(id);
    if (locked == null || !canAccess(locked, userId)) throw ApiException.notFound();
    if (!"ACTIVE".equals(circle.status)) throw ApiException.notFound();
    return locked;
  }

  private void assertCurrentAccess(DraftCollaboration collaboration, Long userId) {
    if (!canAccess(collaboration, userId)) throw ApiException.notFound();
  }

  private void requireAuthor(DraftCollaboration collaboration, Long userId) {
    if (!collaboration.authorId.equals(userId)) throw ApiException.forbidden();
  }

  private void requireCollaborator(DraftCollaboration collaboration, Long userId) {
    if (collaborators.selectCount(new QueryWrapper<DraftCollaborator>().eq("collaboration_id", collaboration.id)
        .eq("user_id", userId)) == 0) throw ApiException.forbidden();
  }

  private void requireParticipant(DraftCollaboration collaboration, Long userId) {
    if (!collaboration.authorId.equals(userId)) requireCollaborator(collaboration, userId);
  }

  private DraftCollaborationSection sectionForUpdate(Long collaborationId, Long sectionId) {
    var section = sections.lockSection(sectionId, collaborationId);
    if (section == null) throw ApiException.notFound();
    return section;
  }

  private ApiException revisionConflict() {
    return new ApiException(HttpStatus.CONFLICT, "REVISION_CONFLICT", "协作内容已更新，请重新打开后再操作");
  }

  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
}
