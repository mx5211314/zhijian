package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.circle.*;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class JoinApprovalIntegrationTest {
  @Autowired CircleService circles;
  @Autowired JoinRequestService requests;
  @Autowired AccessPolicy access;
  @Autowired AppUserMapper users;
  @Autowired CircleInviteMapper invites;
  @Autowired CircleMemberMapper members;
  @Autowired CircleJoinRequestMapper rows;
  @Autowired PasswordEncoder passwords;
  @Autowired RegistrationService registration;
  @Autowired PostService posts;
  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;
  AppUser owner, admin, applicant, stranger;
  Long circleId, postId;

  @BeforeEach void setup() {
    owner = account("圈主"); admin = account("管理员"); applicant = account("申请人"); stranger = account("圈外人");
    circleId = circles.create(owner.id, "熟人的小圈子", "私密介绍", "forest").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    postId = posts.create(owner.id, new PostInput("NOTE", "CIRCLE", circleId, "私密故事", "只有通过才可读", null, "", "", "", List.of())).id();
  }
  private AppUser account(String name) {
    var user = new AppUser(); user.username = "join_" + UUID.randomUUID().toString().substring(0, 15).replace("-", "");
    user.displayName = name; user.bio = "不应该暴露的简介"; user.avatarColor = "sage";
    user.passwordHash = passwords.encode("JoinApproval2026!"); user.authVersion = 0L; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", user.authVersion); }
  private JoinRequestService.RequestView apply() {
    var invite = circles.invite(circleId, owner.id);
    return circles.request(invite.token(), applicant.id, "我是一起露营的 Xin");
  }
  private void denied(Runnable action, int status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.status.value()).isEqualTo(status));
  }

  @Test void pendingRequestDoesNotGrantAnyCircleReadAndApprovalCreatesOnlyMember() throws Exception {
    var row = apply();
    assertThat(row.status()).isEqualTo("PENDING");
    assertThat(access.isMember(circleId, applicant.id)).isFalse();
    for (String path : List.of("/api/circles/" + circleId, "/api/circles/" + circleId + "/members", "/api/circles/" + circleId + "/photos", "/api/circles/" + circleId + "/activities", "/api/posts/" + postId)) {
      mvc.perform(get(path).with(user(principal(applicant)))).andExpect(status().isNotFound());
    }
    assertThat(requests.summary(owner.id).pendingCount()).isEqualTo(1);
    assertThat(circles.detail(circleId, owner.id).pendingJoinCount()).isEqualTo(1);
    var approved = requests.decision(circleId, row.id(), admin.id, "APPROVE", "认出你啦");
    assertThat(approved.currentMember()).isTrue();
    assertThat(approved.status()).isEqualTo("APPROVED");
    assertThat(members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", applicant.id)).role).isEqualTo("MEMBER");
    mvc.perform(get("/api/posts/" + postId).with(user(principal(applicant)))).andExpect(status().isOk());
    assertThat(requests.summary(applicant.id).resultCount()).isEqualTo(1);
    requests.read(row.id(), applicant.id);
    assertThat(requests.summary(applicant.id).resultCount()).isZero();
    assertThat(requests.summary(owner.id).pendingCount()).isZero();
  }
  @Test void onlyApplicantAndCurrentManagersCanReadOrDecide() throws Exception {
    var row = apply();
    mvc.perform(get("/api/join-requests/" + row.id()).with(user(principal(stranger)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/join-requests/" + row.id())).andExpect(status().isUnauthorized());
    denied(() -> requests.managed(circleId, stranger.id, "PENDING", null), 404);
    denied(() -> requests.decision(circleId, row.id(), applicant.id, "APPROVE", ""), 404);
    circles.setMemberRole(circleId, admin.id, "MEMBER", owner.id, "撤销管理员");
    denied(() -> requests.managed(circleId, admin.id, "PENDING", null), 403);
    denied(() -> requests.decision(circleId, row.id(), admin.id, "APPROVE", ""), 403);
    denied(() -> requests.withdraw(row.id(), owner.id), 404);
    mvc.perform(get("/api/circles/" + circleId + "/join-requests").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].applicant.username").value(applicant.username))
      .andExpect(jsonPath("$.items[0].applicant.bio").doesNotExist())
      .andExpect(jsonPath("$.items[0].applicant.avatarUrl").doesNotExist())
      .andExpect(jsonPath("$.items[0].applicant.profileCoverUrl").doesNotExist())
      .andExpect(jsonPath("$.items[0].applicant.email").doesNotExist());
  }
  @Test void oldAcceptAndRegistrationAlsoRequireApproval() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    mvc.perform(post("/api/invitations/" + invite.token() + "/accept").with(user(principal(applicant))).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING")).andExpect(jsonPath("$.currentMember").value(false));
    assertThat(access.isMember(circleId, applicant.id)).isFalse();
    var next = circles.invite(circleId, owner.id);
    String username = "new_" + UUID.randomUUID().toString().substring(0, 8);
    var result = registration.register(new AuthController.Register(username, "JoinApproval2026!", "JoinApproval2026!", "新朋友", next.token(), "我是老同学"));
    assertThat(result.circleId()).isNull(); assertThat(result.joinRequestId()).isNotNull();
    assertThat(access.circleIds(result.account().id)).isEmpty();
    assertThat(requests.ownDetail(result.joinRequestId(), result.account().id).message()).isEqualTo("我是老同学");
  }
  @Test void managedDetailRequiresCurrentManagerAndMatchingCircleAndRespectsBlocks() throws Exception {
    var row = apply();
    String path = "/api/circles/" + circleId + "/join-requests/" + row.id();
    mvc.perform(get(path).with(user(principal(owner)))).andExpect(status().isOk())
      .andExpect(jsonPath("$.id").value(row.id()))
      .andExpect(jsonPath("$.applicant.bio").doesNotExist())
      .andExpect(jsonPath("$.applicant.avatarUrl").doesNotExist());
    mvc.perform(get(path).with(user(principal(admin)))).andExpect(status().isOk());
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    for (var actor : List.of(applicant, stranger))
      mvc.perform(get(path).with(user(principal(actor)))).andExpect(status().isNotFound());
    var other = circles.create(owner.id, "另一个圈子", "", "forest");
    mvc.perform(get("/api/circles/" + other.id() + "/join-requests/" + row.id())
      .with(user(principal(owner)))).andExpect(status().isNotFound());
    circles.setMemberRole(circleId, admin.id, "MEMBER", owner.id, "撤销管理员");
    mvc.perform(get(path).with(user(principal(admin)))).andExpect(status().isForbidden());
    jdbc.update("INSERT INTO user_block(user_id, blocked_user_id, created_at) VALUES (?, ?, ?)", admin.id, applicant.id, LocalDateTime.now(Clock.systemUTC()));
    circles.setMemberRole(circleId, admin.id, "ADMIN", owner.id, "恢复管理员");
    mvc.perform(get(path).with(user(principal(admin)))).andExpect(status().isNotFound());
    jdbc.update("INSERT INTO user_block(user_id, blocked_user_id, created_at) VALUES (?, ?, ?)", applicant.id, owner.id, LocalDateTime.now(Clock.systemUTC()));
    mvc.perform(get(path).with(user(principal(owner)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/posts/" + postId).with(user(principal(applicant))))
      .andExpect(status().isNotFound());
    assertThat(access.isMember(circleId, applicant.id)).isFalse();
  }
  @Test void oneAccountOnePendingRequestAndSingleLinkCannotBeReusedByOthers() {
    var invite = circles.invite(circleId, owner.id);
    var row = circles.request(invite.token(), applicant.id, "我是谁");
    assertThat(circles.request(invite.token(), applicant.id, "重试").id()).isEqualTo(row.id());
    denied(() -> circles.request(invite.token(), stranger.id, "陌生人"), 410);
    var next = circles.invite(circleId, owner.id);
    assertThat(circles.request(next.token(), applicant.id, "重复").id()).isEqualTo(row.id());
    assertThat(invites.selectById(next.id()).useCount).isZero();
    assertThat(requests.managed(circleId, owner.id, "PENDING", null).items()).hasSize(1);
  }
  @Test void rejectedOrWithdrawnInvitesNeverRecoverAndNewLinkCanApplyAgain() {
    var row = apply();
    var rejected = requests.decision(circleId, row.id(), owner.id, "REJECT", "暂时没认出来");
    assertThat(rejected.reviewNote()).isEqualTo("暂时没认出来");
    assertThat(requests.decision(circleId, row.id(), admin.id, "REJECT", "另一个说明").reviewNote()).isEqualTo("暂时没认出来");
    denied(() -> requests.decision(circleId, row.id(), owner.id, "APPROVE", ""), 409);
    assertThat(access.isMember(circleId, applicant.id)).isFalse();
    var next = circles.invite(circleId, owner.id);
    var nextRow = circles.request(next.token(), applicant.id, "重新申请");
    assertThat(nextRow.id()).isNotEqualTo(row.id());
    requests.withdraw(nextRow.id(), applicant.id);
    assertThat(circles.request(next.token(), applicant.id, "重试").status()).isEqualTo("WITHDRAWN");
    denied(() -> circles.request(next.token(), stranger.id, "抢占"), 410);
    denied(() -> requests.decision(circleId, nextRow.id(), owner.id, "APPROVE", ""), 409);
  }
  @Test void revocationArchiveAndExpirationPreventApprovalAndRestorationDoesNotRevive() {
    var row = apply();
    circles.revoke(circleId, rows.selectById(row.id()).inviteId, owner.id);
    assertThat(requests.ownDetail(row.id(), applicant.id).status()).isEqualTo("CANCELLED");
    denied(() -> requests.decision(circleId, row.id(), owner.id, "APPROVE", ""), 409);
    var expired = apply();
    invites.update(null, new com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper<CircleInvite>()
      .eq("id", rows.selectById(expired.id()).inviteId).set("expires_at", LocalDateTime.now(Clock.systemUTC()).minusMinutes(1)));
    assertThat(requests.ownDetail(expired.id(), applicant.id).status()).isEqualTo("EXPIRED");
    assertThat(requests.summary(owner.id).pendingCount()).isZero();
    denied(() -> requests.decision(circleId, expired.id(), owner.id, "APPROVE", ""), 409);
    var archived = apply();
    circles.archive(circleId, owner.id);
    circles.restore(circleId, owner.id);
    assertThat(requests.ownDetail(archived.id(), applicant.id).status()).isEqualTo("CANCELLED");
    denied(() -> requests.decision(circleId, archived.id(), owner.id, "APPROVE", ""), 409);
  }
  @Test void approvalRetryCannotRejoinAfterRemoval() {
    var invite = circles.invite(circleId, owner.id);
    var row = circles.request(invite.token(), applicant.id, "老朋友");
    requests.decision(circleId, row.id(), owner.id, "APPROVE", "");
    circles.removeMember(circleId, applicant.id, owner.id, "安全测试移除");
    assertThat(requests.decision(circleId, row.id(), owner.id, "APPROVE", "").currentMember()).isFalse();
    assertThat(circles.request(invite.token(), applicant.id, "重试").currentMember()).isFalse();
    assertThat(access.isMember(circleId, applicant.id)).isFalse();
  }
  @Test void blocksFilterPendingListSummaryAndDecision() {
    var row = apply();
    jdbc.update("INSERT INTO user_block(user_id, blocked_user_id, created_at) VALUES (?, ?, ?)", owner.id, applicant.id, LocalDateTime.now(Clock.systemUTC()));
    assertThat(requests.managed(circleId, owner.id, "PENDING", null).items()).isEmpty();
    assertThat(requests.managed(circleId, admin.id, "PENDING", null).items()).isEmpty();
    assertThat(requests.summary(admin.id).pendingCount()).isZero();
    denied(() -> requests.decision(circleId, row.id(), admin.id, "APPROVE", ""), 404);
    var next = circles.invite(circleId, owner.id);
    denied(() -> circles.request(next.token(), applicant.id, "重试"), 410);
  }
  @Test void previewOnlyApplicantCanRecoverOwnRequestAndNoCsrfBypass() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    var row = circles.request(invite.token(), applicant.id, "这是我");
    mvc.perform(get("/api/invitations/" + invite.token())).andExpect(status().isGone());
    mvc.perform(get("/api/invitations/" + invite.token()).with(user(principal(stranger)))).andExpect(status().isGone());
    mvc.perform(get("/api/invitations/" + invite.token()).with(user(principal(applicant))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.requestId").value(row.id()))
      .andExpect(jsonPath("$.members").doesNotExist()).andExpect(jsonPath("$.message").doesNotExist());
    mvc.perform(post("/api/circles/" + circleId + "/join-requests/" + row.id() + "/decision").with(user(principal(owner))).contentType("application/json").content("{\"decision\":\"APPROVE\"}"))
      .andExpect(status().isForbidden());
  }
  @Test void paginationValidationAndPendingReadDoesNotConsumeFutureResult() {
    var row = apply();
    requests.read(row.id(), applicant.id);
    assertThat(rows.selectById(row.id()).resultReadAt).isNull();
    requests.decision(circleId, row.id(), owner.id, "APPROVE", "");
    assertThat(requests.summary(applicant.id).resultCount()).isEqualTo(1);
    denied(() -> requests.mine(applicant.id, -1L), 400);
    denied(() -> requests.managed(circleId, owner.id, "INVALID", null), 400);
    assertThat(requests.managed(circleId, owner.id, "HISTORY", null).items()).hasSize(1);
  }
}
