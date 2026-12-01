package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.DraftCollaborationService;
import cn.between.content.DraftController;
import cn.between.content.DraftService;
import cn.between.domain.AppUser;
import cn.between.domain.CircleMember;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.CircleMemberMapper;
import cn.between.auth.MemberPrincipal;
import cn.between.domain.UserBlock;
import cn.between.persistence.UserBlockMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class DraftCollaborationIntegrationTest {

  @Autowired DraftService drafts;
  @Autowired DraftCollaborationService collaborations;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired UserBlockMapper blocks;
  @Autowired MockMvc mvc;

  private AppUser author;
  private AppUser invited;
  private AppUser uninvited;
  private Long circleId;

  @BeforeEach
  void setUp() {
    author = account("协作作者");
    invited = account("受邀圈友");
    uninvited = account("未受邀圈友");
    circleId = circles.create(author.id, "共同回忆权限测试", "", "forest").id();
    circles.addMember(circleId, invited.id, "MEMBER");
    circles.addMember(circleId, uninvited.id, "MEMBER");
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = "collab_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
    user.displayName = name;
    user.passwordHash = "test-only";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private DraftService.DraftView createDraft() {
    return drafts.create(author.id, new DraftController.Input(
      0L, "MEMORY", "CIRCLE", circleId, "一起去海边", "出发时天空刚好放晴。",
      null, "", "", "", List.of(), List.of()
    ));
  }

  private void expectStatus(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run)
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status).isEqualTo(status));
  }

  @Test
  void invitedMemberCanContributeButOnlyAuthorCanReviewAndPublish() {
    var draft = createDraft();
    var collaboration = collaborations.create(draft.id(), author.id,
      new DraftCollaborationService.CreateInput(List.of(invited.id)));

    assertThat(collaborations.list(invited.id)).extracting(DraftCollaborationService.CollaborationView::id)
      .containsExactly(collaboration.id());
    expectStatus(() -> collaborations.detail(collaboration.id(), uninvited.id), HttpStatus.NOT_FOUND);
    expectStatus(() -> collaborations.addSection(collaboration.id(), invited.id,
      new DraftCollaborationService.SectionInput("擅自加段")), HttpStatus.FORBIDDEN);

    var withSection = collaborations.addSection(collaboration.id(), author.id,
      new DraftCollaborationService.SectionInput("抵达海边"));
    var section = withSection.sections().getFirst();
    var claimed = collaborations.claim(collaboration.id(), section.id(), invited.id);
    var assigned = claimed.sections().getFirst();
    assertThat(assigned.claimantId()).isEqualTo(invited.id);
    expectStatus(() -> collaborations.claim(collaboration.id(), section.id(), uninvited.id), HttpStatus.NOT_FOUND);

    var saved = collaborations.saveSection(collaboration.id(), section.id(), invited.id,
      new DraftCollaborationService.SectionBodyInput(assigned.revision(), "海风里传来大家的笑声。"));
    var completed = saved.sections().getFirst();
    assertThat(completed.status()).isEqualTo("COMPLETED");
    expectStatus(() -> collaborations.saveSection(collaboration.id(), section.id(), invited.id,
      new DraftCollaborationService.SectionBodyInput(assigned.revision(), "过期版本覆盖")), HttpStatus.CONFLICT);

    var suggestion = collaborations.suggest(collaboration.id(), section.id(), invited.id,
      new DraftCollaborationService.SuggestionInput("海风裹着笑声，大家沿着沙滩慢慢走。", "补一点画面"));
    var pending = suggestion.suggestions().getFirst();
    expectStatus(() -> collaborations.decide(collaboration.id(), pending.id(), invited.id,
      new DraftCollaborationService.DecisionInput(pending.revision(), true)), HttpStatus.FORBIDDEN);
    expectStatus(() -> collaborations.publish(collaboration.id(), invited.id,
      suggestion.draftRevision(), suggestion.previewRevision(), "collab-publish-unauthorized"), HttpStatus.FORBIDDEN);

    var reviewed = collaborations.decide(collaboration.id(), pending.id(), author.id,
      new DraftCollaborationService.DecisionInput(pending.revision(), true));
    assertThat(reviewed.canPublish()).isTrue();
    assertThat(reviewed.previewBody()).contains("出发时天空刚好放晴。", "海风裹着笑声");

    var post = collaborations.publish(collaboration.id(), author.id,
      reviewed.draftRevision(), reviewed.previewRevision(), "collab-publish-authorized");
    assertThat(post.visibility()).isEqualTo("CIRCLE");
    assertThat(post.circleId()).isEqualTo(circleId);
    assertThat(post.body()).contains("出发时天空刚好放晴。", "海风裹着笑声");
    assertThat(collaborations.publish(collaboration.id(), author.id, reviewed.draftRevision(),
      reviewed.previewRevision(), "collab-publish-authorized").id()).isEqualTo(post.id());
    expectStatus(() -> drafts.detail(draft.id(), author.id), HttpStatus.NOT_FOUND);
  }

  @Test
  void leavingCircleImmediatelyRevokesPreviouslyGrantedCollaborationAccess() {
    var draft = createDraft();
    var collaboration = collaborations.create(draft.id(), author.id,
      new DraftCollaborationService.CreateInput(List.of(invited.id)));
    assertThat(collaborations.detail(collaboration.id(), invited.id).draftTitle()).isEqualTo("一起去海边");

    members.delete(new QueryWrapper<CircleMember>()
      .eq("circle_id", circleId).eq("user_id", invited.id));

    expectStatus(() -> collaborations.detail(collaboration.id(), invited.id), HttpStatus.NOT_FOUND);
    assertThat(collaborations.detail(collaboration.id(), author.id).author().id()).isEqualTo(author.id);
  }

  @Test
  void rejectsOutsidersSelfInvitesDuplicatesAndPrivateDrafts() {
    var draft = createDraft();
    var outsider = account("圈外人");
    for (var ids : List.of(List.<Long>of(), List.of(author.id), List.of(invited.id, invited.id), List.of(outsider.id)))
      expectStatus(() -> collaborations.create(draft.id(), author.id,
        new DraftCollaborationService.CreateInput(ids)), HttpStatus.BAD_REQUEST);
    var privateDraft = drafts.create(author.id, new DraftController.Input(0L, "MEMORY", "SELF", null,
      "私密草稿", "不可分享", null, "", "", "", List.of()));
    expectStatus(() -> collaborations.create(privateDraft.id(), author.id,
      new DraftCollaborationService.CreateInput(List.of(invited.id))), HttpStatus.BAD_REQUEST);
    var collaboration = collaborations.create(draft.id(), author.id, new DraftCollaborationService.CreateInput(List.of(invited.id)));
    expectStatus(() -> collaborations.detail(collaboration.id(), outsider.id), HttpStatus.NOT_FOUND);
    expectStatus(() -> drafts.detail(draft.id(), invited.id), HttpStatus.NOT_FOUND);
  }

  @Test
  void secondInvitedMemberCannotStealOrOverwriteClaimedSectionOrUseAnotherSession() {
    var collaboration = collaborations.create(createDraft().id(), author.id,
      new DraftCollaborationService.CreateInput(List.of(invited.id, uninvited.id)));
    var section = collaborations.addSection(collaboration.id(), author.id,
      new DraftCollaborationService.SectionInput("路上")).sections().getFirst();
    var claim = collaborations.claim(collaboration.id(), section.id(), invited.id).sections().getFirst();
    assertThat(collaborations.claim(collaboration.id(), section.id(), invited.id).sections().getFirst().revision())
      .isEqualTo(claim.revision());
    expectStatus(() -> collaborations.claim(collaboration.id(), section.id(), uninvited.id), HttpStatus.CONFLICT);
    expectStatus(() -> collaborations.saveSection(collaboration.id(), section.id(), uninvited.id,
      new DraftCollaborationService.SectionBodyInput(claim.revision(), "不能覆盖")), HttpStatus.FORBIDDEN);
    var other = collaborations.create(createDraft().id(), author.id, new DraftCollaborationService.CreateInput(List.of(invited.id)));
    expectStatus(() -> collaborations.saveSection(other.id(), section.id(), author.id,
      new DraftCollaborationService.SectionBodyInput(claim.revision(), "不能串用分段")), HttpStatus.NOT_FOUND);
  }

  private DraftCollaborationService.CollaborationView completed() {
    var collaboration = collaborations.create(createDraft().id(), author.id, new DraftCollaborationService.CreateInput(List.of(invited.id)));
    var section = collaborations.addSection(collaboration.id(), author.id,
      new DraftCollaborationService.SectionInput("海边")).sections().getFirst();
    return collaborations.saveSection(collaboration.id(), section.id(), author.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "海风中的笑声。"));
  }

  @Test
  void stalePreviewCannotPublishAndNormalDraftEndpointCannotBypassReview() {
    var old = completed();
    var section = old.sections().getFirst();
    var current = collaborations.saveSection(old.id(), section.id(), author.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "已更新的海边故事"));
    expectStatus(() -> collaborations.publish(old.id(), author.id, old.draftRevision(),
      old.previewRevision(), "collab-old-preview"), HttpStatus.CONFLICT);
    expectStatus(() -> drafts.publish(old.draftId(), author.id, old.draftRevision()), HttpStatus.CONFLICT);
    assertThat(drafts.detail(old.draftId(), author.id).body()).isEqualTo("出发时天空刚好放晴。");
    assertThat(collaborations.publish(current.id(), author.id, current.draftRevision(),
      current.previewRevision(), "collab-current-preview").body()).contains("已更新的海边故事");
  }

  @Test
  void pendingAndOutdatedSuggestionsNeverOverwriteOrPublish() {
    var ready = completed();
    var section = ready.sections().getFirst();
    var withSuggestion = collaborations.suggest(ready.id(), section.id(), invited.id,
      new DraftCollaborationService.SuggestionInput("旧版本建议", ""));
    var suggestion = withSuggestion.suggestions().getFirst();
    expectStatus(() -> collaborations.publish(ready.id(), author.id, withSuggestion.draftRevision(),
      withSuggestion.previewRevision(), "collab-pending-suggestion"), HttpStatus.BAD_REQUEST);
    collaborations.saveSection(ready.id(), section.id(), author.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "较新的正文"));
    expectStatus(() -> collaborations.decide(ready.id(), suggestion.id(), author.id,
      new DraftCollaborationService.DecisionInput(suggestion.revision(), true)), HttpStatus.CONFLICT);
    var rejected = collaborations.decide(ready.id(), suggestion.id(), author.id,
      new DraftCollaborationService.DecisionInput(suggestion.revision(), false));
    assertThat(rejected.previewBody()).contains("较新的正文").doesNotContain("旧版本建议");
    assertThat(rejected.canPublish()).isTrue();
  }

  @Test
  void blockingOrAuthorLeavingImmediatelyRevokesListReadAndWrite() {
    var ready = completed();
    var block = new UserBlock();
    block.userId = invited.id; block.blockedUserId = author.id; block.createdAt = LocalDateTime.now();
    blocks.insert(block);
    assertThat(collaborations.list(invited.id)).isEmpty();
    expectStatus(() -> collaborations.detail(ready.id(), invited.id), HttpStatus.NOT_FOUND);
    expectStatus(() -> collaborations.suggest(ready.id(), ready.sections().getFirst().id(), invited.id,
      new DraftCollaborationService.SuggestionInput("不可提交", "")), HttpStatus.NOT_FOUND);
    blocks.deleteById(block.id);
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", author.id));
    expectStatus(() -> collaborations.detail(ready.id(), invited.id), HttpStatus.NOT_FOUND);
    assertThat(collaborations.list(invited.id)).isEmpty();
  }

  @Test
  void archivedCircleRevokesCollaborationAccess() {
    var ready = completed();
    circles.archive(circleId, author.id);
    expectStatus(() -> collaborations.detail(ready.id(), invited.id), HttpStatus.BAD_REQUEST);
    assertThat(collaborations.list(invited.id)).isEmpty();
  }

  @Test
  void savingAnEmptyUnclaimedSectionKeepsItAvailableForClaiming() {
    var collaboration = collaborations.create(createDraft().id(), author.id, new DraftCollaborationService.CreateInput(List.of(invited.id)));
    var section = collaborations.addSection(collaboration.id(), author.id, new DraftCollaborationService.SectionInput("空白段")).sections().getFirst();
    var empty = collaborations.saveSection(collaboration.id(), section.id(), author.id, new DraftCollaborationService.SectionBodyInput(0L, " "));
    assertThat(empty.sections().getFirst().status()).isEqualTo("OPEN");
    assertThat(collaborations.claim(collaboration.id(), section.id(), invited.id).sections().getFirst().claimantId()).isEqualTo(invited.id);
  }

  @Test
  void combinedBodyLimitIsEnforcedBeforeChangingTheDraft() {
    var ready = completed();
    var section = ready.sections().getFirst();
    var oversized = collaborations.saveSection(ready.id(), section.id(), author.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "海".repeat(10000)));
    assertThat(oversized.canPublish()).isFalse();
    expectStatus(() -> collaborations.publish(ready.id(), author.id, oversized.draftRevision(),
      oversized.previewRevision(), "collab-oversized-body"), HttpStatus.BAD_REQUEST);
    assertThat(drafts.detail(ready.draftId(), author.id).body()).isEqualTo("出发时天空刚好放晴。");
  }

  @Test
  void controllerPreservesPrivateDraftBoundaryAndValidatesPublishPreview() throws Exception {
    var ready = completed();
    var viewer = new MemberPrincipal(invited.id, invited.username, "", 0L);
    var owner = new MemberPrincipal(author.id, author.username, "", 0L);
    mvc.perform(get("/api/drafts/" + ready.draftId()).with(user(viewer))).andExpect(status().isNotFound());
    mvc.perform(get("/api/drafts/collaboration/" + ready.id()).with(user(viewer)))
      .andExpect(status().isOk()).andExpect(jsonPath("$.previewRevision").isString());
    mvc.perform(post("/api/drafts/collaboration/" + ready.id() + "/publish").with(user(owner)).with(csrf())
      .contentType("application/json").content("{\"draftRevision\":0}"))
      .andExpect(status().isBadRequest());
  }
}
