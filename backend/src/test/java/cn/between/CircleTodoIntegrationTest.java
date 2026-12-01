package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.activity.*;
import cn.between.admin.AdminProperties;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.feedback.*;
import cn.between.memorycall.*;
import cn.between.memorygame.*;
import cn.between.persistence.*;
import cn.between.safety.*;
import cn.between.todo.CircleTodoService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CircleTodoIntegrationTest {
  @Autowired CircleTodoService todos;
  @Autowired CircleService circles;
  @Autowired JoinRequestService joins;
  @Autowired ActivityService activities;
  @Autowired MemoryCallService calls;
  @Autowired MemoryGameService games;
  @Autowired DraftService drafts;
  @Autowired DraftCollaborationService collaborations;
  @Autowired PostService posts;
  @Autowired ReportService reports;
  @Autowired FeedbackService feedback;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleInviteMapper invites;
  @Autowired CircleMapper circleRows;
  @Autowired UserBlockMapper blocks;
  @Autowired AdminProperties admins;
  @Autowired ModerationProperties moderators;
  @Autowired JdbcTemplate jdbc;
  @Autowired org.mybatis.spring.SqlSessionTemplate sqlSession;
  @Autowired MockMvc mvc;
  AppUser owner, admin, member, outsider, applicant;
  Long circleId;

  @BeforeEach void setUp() {
    owner = account(); admin = account(); member = account(); outsider = account(); applicant = account();
    circleId = circles.create(owner.id, "待办权限测试", "", "forest").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    circles.addMember(circleId, member.id, "MEMBER");
    admins.setIds(""); moderators.setReviewerIds("");
  }

  @AfterEach void resetRoles() { admins.setIds(""); moderators.setReviewerIds(""); }

  AppUser account() {
    var row = new AppUser();
    row.username = "todo_" + UUID.randomUUID().toString().replace("-", "").substring(0, 18);
    row.displayName = "待办测试成员"; row.passwordHash = "test-only"; row.bio = "";
    row.avatarColor = "sage"; row.authVersion = 0L; row.createdAt = now(); users.insert(row);
    return row;
  }
  LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  void update(String sql, Object... values) { jdbc.update(sql, values); sqlSession.clearCache(); }
  List<CircleTodoService.Todo> type(AppUser who, String type) {
    return todos.list(who.id, null).stream().filter(t -> t.type().equals(type)).toList();
  }
  void block(AppUser from, AppUser to) {
    var row = new UserBlock(); row.userId = from.id; row.blockedUserId = to.id; row.createdAt = now(); blocks.insert(row);
  }
  ActivityContracts.ActivityView activity() {
    return activities.create(circleId, owner.id, new ActivityContracts.Create("周末见面", "一起走走",
      now().plusDays(1).withSecond(0).withNano(0).atOffset(ZoneOffset.UTC),
      now().plusDays(1).plusHours(2).withSecond(0).withNano(0).atOffset(ZoneOffset.UTC),
      "公园", UUID.randomUUID().toString()));
  }
  CircleInvite expiringInvite() {
    var created = circles.invite(circleId, owner.id);
    var row = invites.selectById(created.id()); row.expiresAt = now().plusHours(24); invites.updateById(row); return row;
  }
  DraftCollaborationService.CollaborationView collaboration() {
    var draft = drafts.create(member.id, new DraftController.Input(0L, "MEMORY", "CIRCLE", circleId,
      "保密协作原稿", "绝不进入待办的原稿正文", null, "", "", "", List.of(), List.of()));
    var collab = collaborations.create(draft.id(), member.id, new DraftCollaborationService.CreateInput(List.of(admin.id)));
    return collaborations.addSection(collab.id(), member.id, new DraftCollaborationService.SectionInput("一起补充"));
  }

  @Test void authenticationScopeAndUtcContract() throws Exception {
    mvc.perform(get("/api/circle-todos")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/circle-todos").with(user(new MemberPrincipal(outsider.id, outsider.username, outsider.passwordHash))))
      .andExpect(status().isOk()).andExpect(content().json("[]"));
    mvc.perform(get("/api/circle-todos").param("circleId", circleId.toString())
      .with(user(new MemberPrincipal(outsider.id, outsider.username, outsider.passwordHash)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/circle-todos").param("circleId", "0")
      .with(user(new MemberPrincipal(member.id, member.username, member.passwordHash)))).andExpect(status().isBadRequest());
    activity();
    mvc.perform(get("/api/circle-todos").with(user(new MemberPrincipal(member.id, member.username, member.passwordHash))))
      .andExpect(status().isOk()).andExpect(jsonPath("$[0].dueAt").value(org.hamcrest.Matchers.endsWith("Z")));
  }

  @Test void joinApprovalIsOnlyForCurrentManagersAndDisappearsAfterDecision() {
    var invite = expiringInvite();
    var request = joins.apply(circleRows.selectById(circleId), invite, applicant.id, "申请正文不进摘要");
    assertThat(type(owner, "JOIN_REQUEST")).hasSize(1);
    assertThat(type(admin, "JOIN_REQUEST")).hasSize(1);
    assertThat(type(member, "JOIN_REQUEST")).isEmpty();
    assertThat(type(outsider, "JOIN_REQUEST")).isEmpty();
    assertThat(type(owner, "EXPIRING_INVITE")).isEmpty();
    assertThat(type(owner, "JOIN_REQUEST").getFirst().dueAt()).isNull();
    assertThat(todos.list(owner.id, null).toString()).doesNotContain("申请正文不进摘要");
    joins.decision(circleId, request.id(), admin.id, "APPROVE", "");
    assertThat(type(owner, "JOIN_REQUEST")).isEmpty();
    assertThat(type(applicant, "JOIN_REQUEST")).isEmpty();
  }

  @Test void expiredRevokedAndBlockedRequestsAreNotProjected() {
    var invite = expiringInvite();
    joins.apply(circleRows.selectById(circleId), invite, applicant.id, "我来申请");
    block(owner, applicant);
    assertThat(type(admin, "JOIN_REQUEST")).isEmpty();
    blocks.delete(new QueryWrapper<UserBlock>().eq("user_id", owner.id));
    invite.expiresAt = now().minusMinutes(1); invites.updateById(invite);
    assertThat(type(admin, "JOIN_REQUEST")).isEmpty();
    invite.expiresAt = now().plusHours(2); invite.revoked = true; invites.updateById(invite);
    assertThat(type(admin, "JOIN_REQUEST")).isEmpty();
  }

  @Test void unusedInviteWindowAndRoleChangesAreImmediate() {
    var invite = expiringInvite();
    assertThat(type(owner, "EXPIRING_INVITE")).hasSize(1);
    assertThat(type(admin, "EXPIRING_INVITE")).hasSize(1);
    assertThat(type(member, "EXPIRING_INVITE")).isEmpty();
    update("UPDATE circle_member SET role='MEMBER' WHERE circle_id=? AND user_id=?", circleId, admin.id);
    assertThat(type(admin, "EXPIRING_INVITE")).isEmpty();
    invite.expiresAt = now().plusHours(73); invites.updateById(invite);
    assertThat(type(owner, "EXPIRING_INVITE")).isEmpty();
    invite.expiresAt = now().minusSeconds(1); invites.updateById(invite);
    assertThat(type(owner, "EXPIRING_INVITE")).isEmpty();
    invite.expiresAt = now().plusHours(2); invites.updateById(invite);
    circles.revoke(circleId, invite.id, owner.id);
    assertThat(type(owner, "EXPIRING_INVITE")).isEmpty();
  }

  @Test void activityResponseDeadlineBlocksAndCompletionFollowOriginalBusiness() {
    var activity = activity();
    assertThat(type(member, "ACTIVITY_RESPONSE")).hasSize(1);
    activities.respond(circleId, activity.id(), member.id, "DECLINED");
    assertThat(type(member, "ACTIVITY_RESPONSE")).isEmpty();
    activities.withdraw(circleId, activity.id(), member.id);
    assertThat(type(member, "ACTIVITY_RESPONSE")).hasSize(1);
    block(member, owner);
    assertThat(type(member, "ACTIVITY_RESPONSE")).isEmpty();
    blocks.delete(new QueryWrapper<UserBlock>().eq("user_id", member.id));
    update("UPDATE circle_activity SET registration_deadline=? WHERE id=?", now().minusMinutes(1), activity.id());
    assertThat(type(member, "ACTIVITY_RESPONSE")).isEmpty();
    update("UPDATE circle_activity SET registration_deadline=NULL,status='CANCELLED' WHERE id=?", activity.id());
    assertThat(type(member, "ACTIVITY_RESPONSE")).isEmpty();
  }

  @Test void completedRowsCannotHideLaterPendingActivitiesOrMemoryCalls() {
    for (int i=0; i<31; i++) {
      var item = activity(); activities.respond(circleId, item.id(), member.id, "GOING");
    }
    var pending = activity();
    assertThat(type(member, "ACTIVITY_RESPONSE")).extracting(CircleTodoService.Todo::href)
      .containsExactly("/circles/" + circleId + "?tab=activities&activity=" + pending.id());
    for (int i=0; i<31; i++) {
      var item = calls.create(circleId, owner.id, new MemoryCallInputs.Create("旧征集", "旧问题", Instant.now().plusSeconds(3600), "SEALED"));
      update("UPDATE memory_call SET revealed_at=? WHERE id=?", now(), item.call().id());
    }
    var pendingCall = calls.create(circleId, owner.id, new MemoryCallInputs.Create("新征集", "新问题", Instant.now().plusSeconds(7200), "SEALED"));
    assertThat(type(member, "MEMORY_CALL")).extracting(CircleTodoService.Todo::href)
      .containsExactly("/circles/" + circleId + "/memory-calls/" + pendingCall.call().id());
  }

  @Test void sealedSubmissionAndRevealRemoveTheCorrectPersonalTasks() {
    var item = calls.create(circleId, owner.id, new MemoryCallInputs.Create("留住这一天", "你记得什么", Instant.now().plusSeconds(3600), "SEALED"));
    var id = item.call().id();
    assertThat(type(member, "MEMORY_CALL")).hasSize(1);
    var submitted = calls.submit(circleId, id, member.id, new MemoryCallInputs.Submission(0L, "密封投稿正文", List.of()));
    assertThat(type(member, "MEMORY_CALL")).isEmpty();
    assertThat(todos.list(owner.id, null).toString()).doesNotContain("密封投稿正文");
    calls.close(circleId, id, owner.id, 0L);
    assertThat(type(owner, "MEMORY_CALL")).hasSize(1);
    calls.reveal(circleId, id, owner.id, new MemoryCallInputs.Reveal(1L, List.of(submitted.mySubmission().id()), true));
    assertThat(type(owner, "MEMORY_CALL")).isEmpty();
    assertThat(type(admin, "MEMORY_CALL")).isEmpty();
  }

  @Test void gameSubmissionAndCreatorRevealAreSeparateActions() {
    var source = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "游戏来源", "共同回忆", null, "", "", "", List.of()));
    var game = games.create(circleId, owner.id, new MemoryGameInputs.Create("STORY_MATCH", "猜猜是哪天", "配对故事", Instant.now().plusSeconds(3600),
      List.of(new MemoryGameInputs.Item(source.id(), null, "线索", "目标", "保密答案", "保密故事", 100))));
    var id = game.game().id();
    assertThat(type(member, "MEMORY_GAME")).hasSize(1);
    assertThat(todos.list(member.id, null).toString()).doesNotContain("保密答案", "保密故事");
    games.submit(circleId, id, member.id, new MemoryGameInputs.Submission(0L, List.of("猜测")));
    assertThat(type(member, "MEMORY_GAME")).isEmpty();
    update("UPDATE memory_game SET reveal_at=? WHERE id=?", now().minusSeconds(1), id);
    assertThat(type(admin, "MEMORY_GAME")).isEmpty();
    assertThat(type(owner, "MEMORY_GAME")).hasSize(1);
    games.reveal(circleId, id, owner.id, new MemoryGameInputs.Reveal(0L, true));
    assertThat(type(owner, "MEMORY_GAME")).isEmpty();
  }

  @Test void collaborationScopeKeysAndCompletionAreCorrect() {
    var collab = collaboration(); var section = collab.sections().getFirst();
    assertThat(type(owner, "MEMORY_COLLABORATION")).isEmpty();
    assertThat(type(admin, "MEMORY_COLLABORATION")).hasSize(1);
    var proposed = collaborations.suggest(collab.id(), section.id(), admin.id, new DraftCollaborationService.SuggestionInput("不能进入摘要的建议", ""));
    assertThat(type(member, "MEMORY_COLLABORATION")).hasSize(1);
    assertThat(todos.list(member.id, null).toString()).doesNotContain("保密协作原稿", "绝不进入待办的原稿正文", "不能进入摘要的建议");
    var suggestion = proposed.suggestions().getFirst();
    collaborations.decide(collab.id(), suggestion.id(), member.id, new DraftCollaborationService.DecisionInput(suggestion.revision(), "REJECT"));
    collaborations.saveSection(collab.id(), section.id(), member.id, new DraftCollaborationService.SectionBodyInput(section.revision(), "已经完成"));
    assertThat(type(member, "MEMORY_COLLABORATION")).isEmpty();
    assertThat(type(admin, "MEMORY_COLLABORATION")).isEmpty();
  }

  @Test void privateDraftAuthorExitAndRevokedInvitationRevokeTodoAccess() {
    var collab = collaboration();
    update("UPDATE post_draft SET visibility='SELF',circle_id=NULL WHERE id=?", collab.draftId());
    assertThat(type(admin, "MEMORY_COLLABORATION")).isEmpty();
    update("UPDATE post_draft SET visibility='CIRCLE',circle_id=? WHERE id=?", circleId, collab.draftId());
    assertThat(type(admin, "MEMORY_COLLABORATION")).hasSize(1);
    update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?", circleId, member.id);
    assertThat(type(admin, "MEMORY_COLLABORATION")).isEmpty();
    circles.addMember(circleId, member.id, "MEMBER");
    block(member, admin);
    assertThat(type(admin, "MEMORY_COLLABORATION")).isEmpty();
    blocks.delete(new QueryWrapper<UserBlock>().eq("user_id", member.id));
    update("DELETE FROM draft_collaborator WHERE collaboration_id=? AND user_id=?", collab.id(), admin.id);
    assertThat(type(admin, "MEMORY_COLLABORATION")).isEmpty();
  }

  @Test void archiveAndMemberExitImmediatelyRemoveWritableTodos() {
    activity();
    var other = circles.create(owner.id, "另外的圈子", "", "forest").id();
    assertThat(todos.list(member.id, circleId)).hasSize(1);
    assertThat(todos.list(owner.id, other)).isEmpty();
    update("UPDATE circle SET status='ARCHIVED' WHERE id=?", circleId);
    assertThat(todos.list(member.id, circleId)).isEmpty();
    update("UPDATE circle SET status='ACTIVE' WHERE id=?", circleId);
    update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?", circleId, member.id);
    assertThat(todos.list(member.id, null)).isEmpty();
    assertThatThrownBy(() -> todos.list(member.id, circleId)).isInstanceOfSatisfying(ApiException.class,
      error -> assertThat(error.status).isEqualTo(HttpStatus.NOT_FOUND));
  }

  @Test void siteQueuesUseSiteRolesAndPrivateReportMembership() {
    var source = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "举报来源", "私密正文", null, "", "", "", List.of()));
    var report = reports.create(member.id, "POST", source.id(), "OTHER", "举报详情不会进入待办");
    var entry = feedback.create(member.id, new FeedbackContracts.Create("DISPLAY_ISSUE", "反馈诊断不会进入待办", "/profile", null));
    assertThat(type(owner, "CONTENT_REPORT")).isEmpty();
    assertThat(type(owner, "SITE_FEEDBACK")).isEmpty();
    assertThat(type(admin, "SITE_FEEDBACK")).isEmpty();
    moderators.setReviewerIds(admin.id + "," + outsider.id);
    admins.setIds(outsider.id.toString());
    assertThat(type(admin, "CONTENT_REPORT")).hasSize(1);
    assertThat(type(outsider, "CONTENT_REPORT")).isEmpty();
    assertThat(type(outsider, "SITE_FEEDBACK")).hasSize(1);
    assertThat(todos.list(admin.id, circleId)).isEmpty();
    assertThat(todos.list(admin.id, null).toString()).doesNotContain("私密正文", "举报详情不会进入待办");
    assertThat(todos.list(outsider.id, null).toString()).doesNotContain("反馈诊断不会进入待办");
    reports.decide(report.id(), admin.id, "DISMISS", "", null);
    feedback.updateStatus(outsider.id, entry.id(), new FeedbackContracts.StatusInput("RESOLVED"));
    assertThat(type(admin, "CONTENT_REPORT")).isEmpty();
    assertThat(type(outsider, "SITE_FEEDBACK")).isEmpty();
  }
}
