package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.AuthController;
import cn.between.auth.RegistrationService;
import cn.between.circle.AccessPolicy;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.domain.CircleInvite;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.CircleInviteMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.transaction.TestTransaction;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SingleUseInviteIntegrationTest {

  @Autowired
  CircleService circles;
  @Autowired
  cn.between.circle.JoinRequestService joinRequests;

  @Autowired
  CircleInviteMapper invites;

  @Autowired
  AppUserMapper users;

  @Autowired
  AccessPolicy access;

  @Autowired
  RegistrationService registration;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  MockMvc mvc;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  PlatformTransactionManager transactions;

  private String prefix;
  private AppUser owner, first, second;
  private Long circleId;

  @BeforeEach
  void setup() {
    prefix = "single_" + UUID.randomUUID().toString().substring(0, 8) + "_";
    owner = account("owner");
    first = account("first");
    second = account("second");
    circleId = circles
      .create(owner.id, "单人邀请测试", "只邀请一位朋友", "mountain")
      .id();
  }

  @AfterEach
  void cleanupCommittedConcurrencyFixture() {
    if (TestTransaction.isActive()) return;
    // 并发测试需要已提交夹具，结束后仅清理本次唯一前缀的测试记录。
    new TransactionTemplate(transactions).executeWithoutResult(status -> {
      jdbc.update("DELETE FROM circle_invite WHERE circle_id = ?", circleId);
      jdbc.update("DELETE FROM circle_member WHERE circle_id = ?", circleId);
      jdbc.update("DELETE FROM circle WHERE id = ?", circleId);
      jdbc.update("DELETE FROM app_user WHERE username LIKE ?", prefix + "%");
    });
  }

  private AppUser account(String suffix) {
    var user = new AppUser();
    user.username = prefix + suffix;
    user.displayName = suffix;
    user.passwordHash = passwords.encode("SingleUse2026!");
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private void rejected(Runnable action) {
    assertThatThrownBy(action::run)
      .isInstanceOf(ApiException.class)
      .hasMessageContaining("邀请");
  }

  @Test
  void oneNewMemberConsumesLinkAndSameMemberCanRetry() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    assertThat(invite.maxUses()).isEqualTo(1);
    circles.accept(invite.token(), first.id);
    assertThat(circles.accept(invite.token(), first.id)).isEqualTo(circleId);
    rejected(() -> circles.accept(invite.token(), second.id));
    var stored = invites.selectById(invite.id());
    assertThat(stored.useCount).isEqualTo(1);
    assertThat(stored.usedBy).isEqualTo(first.id);
    assertThat(access.isMember(circleId, second.id)).isFalse();
    mvc
      .perform(get("/api/invitations/" + invite.token()))
      .andExpect(status().isGone())
      .andExpect(jsonPath("$.code").value("INVITE_USED"));
    var summary = circles.invitations(circleId, owner.id).getFirst();
    assertThat(summary.usedBy()).isEqualTo(first.id);
    assertThat(summary.usedByName()).isEqualTo(first.displayName);
  }

  @Test
  void historicalTwentyUseSettingCannotBypassSingleUse() {
    var invite = circles.invite(circleId, owner.id);
    invites.update(
      null,
      new UpdateWrapper<CircleInvite>()
        .eq("id", invite.id())
        .set("max_uses", 20)
    );
    circles.accept(invite.token(), first.id);
    rejected(() -> circles.accept(invite.token(), second.id));
    assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
  }

  @Test
  void existingMemberDoesNotBurnUnusedInvitation() {
    var invite = circles.invite(circleId, owner.id);
    circles.accept(invite.token(), owner.id);
    assertThat(invites.selectById(invite.id()).useCount).isZero();
    circles.accept(invite.token(), first.id);
    rejected(() -> circles.accept(invite.token(), owner.id));
  }

  @Test
  void usedInvitationCannotRejoinAfterRemovalOrBeRevivedByRevocation() {
    var invite = circles.invite(circleId, owner.id);
    circles.accept(invite.token(), first.id);
    joinRequests.decision(circleId, joinRequests.mine(first.id, null).items().getFirst().id(), owner.id, "APPROVE", "");
    circles.removeMember(circleId, first.id, owner.id, "测试操作原因");
    circles.accept(invite.token(), first.id);
    assertThat(access.isMember(circleId, first.id)).isFalse();
    circles.revoke(circleId, invite.id(), owner.id);
    rejected(() -> circles.accept(invite.token(), second.id));
  }

  @Test
  void nextFriendRequiresNewTokenAndAnonymousPreviewNeverExposesConsumer()
    throws Exception {
    var old = circles.invite(circleId, owner.id);
    circles.accept(old.token(), first.id);
    var next = circles.invite(circleId, owner.id);
    assertThat(next.token()).isNotEqualTo(old.token());
    mvc
      .perform(get("/api/invitations/" + next.token()))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.members").doesNotExist())
      .andExpect(jsonPath("$.usedBy").doesNotExist())
      .andExpect(jsonPath("$.usedByName").doesNotExist());
    circles.accept(next.token(), second.id);
    assertThat(access.isMember(circleId, second.id)).isFalse();
    var request = joinRequests.mine(second.id, null).items().getFirst();
    joinRequests.decision(circleId, request.id(), owner.id, "APPROVE", "");
    assertThat(access.isMember(circleId, second.id)).isTrue();
  }

  @Test
  void usedInviteRegistrationLeavesNoNewAccount() {
    var invite = circles.invite(circleId, owner.id);
    circles.accept(invite.token(), first.id);
    var username = prefix + "rejected";
    rejected(() ->
      registration.register(
        new AuthController.Register(
          username,
          "SingleUse2026!",
          "SingleUse2026!",
          "不可加入",
          invite.token()
        )
      )
    );
    assertThat(
      users.selectCount(new QueryWrapper<AppUser>().eq("username", username))
    ).isZero();
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentDifferentAccountsOnlyOneCanJoin() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var results = List.of(first, second)
        .stream()
        .map(user ->
          executor.submit(() -> {
            ready.countDown();
            if (
              !start.await(5, TimeUnit.SECONDS)
            ) throw new IllegalStateException("并发测试未开始");
            try {
              circles.accept(invite.token(), user.id);
              return true;
            } catch (ApiException used) {
              return false;
            }
          })
        )
        .toList();
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      start.countDown();
      int successes = 0;
      for (var result : results)
        if (result.get(15, TimeUnit.SECONDS)) successes++;
      assertThat(successes).isEqualTo(1);
      assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
      assertThat(access.isMember(circleId, first.id)).isFalse();
      assertThat(access.isMember(circleId, second.id)).isFalse();
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_join_request WHERE circle_id = ?", Long.class, circleId)).isEqualTo(1);
    }
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentRegistrationCommitsExactlyOneAccountAndMembership()
    throws Exception {
    var invite = circles.invite(circleId, owner.id);
    var start = new CountDownLatch(1);
    var names = List.of(prefix + "register1", prefix + "register2");
    try (var executor = Executors.newFixedThreadPool(2)) {
      var results = names
        .stream()
        .map(username ->
          executor.submit(() -> {
            if (
              !start.await(5, TimeUnit.SECONDS)
            ) throw new IllegalStateException("并发注册未开始");
            try {
              registration.register(
                new AuthController.Register(
                  username,
                  "SingleUse2026!",
                  "SingleUse2026!",
                  "朋友",
                  invite.token()
                )
              );
              return true;
            } catch (ApiException used) {
              return false;
            }
          })
        )
        .toList();
      start.countDown();
      int successes = 0;
      for (var result : results)
        if (result.get(15, TimeUnit.SECONDS)) successes++;
      assertThat(successes).isEqualTo(1);
      assertThat(
        users.selectCount(new QueryWrapper<AppUser>().in("username", names))
      ).isEqualTo(1);
      assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
      assertThat(
        jdbc.queryForObject(
          "SELECT COUNT(*) FROM circle_member WHERE circle_id = ?",
          Long.class,
          circleId
        )
      ).isEqualTo(1);
    }
  }
}
