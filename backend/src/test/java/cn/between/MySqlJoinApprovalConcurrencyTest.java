package cn.between;

import static org.assertj.core.api.Assertions.*;
import cn.between.circle.*;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles({"test", "mysqltest"})
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlJoinApprovalConcurrencyTest {
  @Autowired CircleService circles;
  @Autowired JoinRequestService requests;
  @Autowired AppUserMapper users;
  @Autowired CircleMapper circleRows;
  @Autowired CircleInviteMapper invites;
  @Autowired CircleJoinRequestMapper rows;
  @Autowired JdbcTemplate jdbc;
  Long circleId;
  AppUser owner, admin, applicant;
  Long requestId;
  @BeforeEach void setup() {
    assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("zhijian_test_db");
    owner = account(); admin = account(); applicant = account();
    circleId = circles.create(owner.id, "审批并发测试", "", "forest").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    var invite = circles.invite(circleId, owner.id);
    requestId = circles.request(invite.token(), applicant.id, "熟人申请").id();
  }
  private AppUser account() {
    var user = new AppUser(); user.username = "jc_" + UUID.randomUUID().toString().substring(0, 14).replace("-", "");
    user.displayName = "测试"; user.passwordHash = "test"; user.bio = ""; user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(Clock.systemUTC()); user.authVersion = 0L; users.insert(user); return user;
  }
  @AfterEach void cleanup() {
    if (circleId != null) {
      rows.delete(new QueryWrapper<CircleJoinRequest>().eq("circle_id", circleId));
      invites.delete(new QueryWrapper<CircleInvite>().eq("circle_id", circleId));
      circleRows.deleteById(circleId);
    }
    for (var account : Arrays.asList(owner, admin, applicant)) if (account != null) users.deleteById(account.id);
  }
  private List<String> together(Callable<String> first, Callable<String> second) throws Exception {
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var a = pool.submit(() -> {assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); return first.call();});
      var b = pool.submit(() -> {assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); return second.call();});
      start.countDown(); return List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS));
    }
  }
  private String decide(Long actor, String action) {
    try {return requests.decision(circleId, requestId, actor, action, "").status();}
    catch (ApiException conflict) { assertThat(conflict.status.value()).isEqualTo(409); return "CONFLICT"; }
  }
  @Test void simultaneousApprovalsCreateOneMember() throws Exception {
    assertThat(together(() -> decide(owner.id, "APPROVE"), () -> decide(admin.id, "APPROVE"))).containsOnly("APPROVED");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_member WHERE circle_id=? AND user_id=?", Long.class, circleId, applicant.id)).isEqualTo(1);
  }
  @Test void approveAndRejectHaveOneFinalDecision() throws Exception {
    var results = together(() -> decide(owner.id, "APPROVE"), () -> decide(admin.id, "REJECT"));
    assertThat(results).contains("CONFLICT");
    var state = rows.selectById(requestId).status;
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_member WHERE circle_id=? AND user_id=?", Long.class, circleId, applicant.id)).isEqualTo("APPROVED".equals(state) ? 1L : 0L);
  }
  @Test void withdrawalAndApprovalCannotBothCommit() throws Exception {
    var results = together(() -> decide(owner.id, "APPROVE"), () -> {
      try {return requests.withdraw(requestId, applicant.id).status();}
      catch (ApiException conflict) {assertThat(conflict.status.value()).isEqualTo(409); return "CONFLICT";}
    });
    assertThat(results).contains("CONFLICT");
    String state = rows.selectById(requestId).status;
    assertThat(state).isIn("APPROVED", "WITHDRAWN");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_member WHERE circle_id=? AND user_id=?", Long.class, circleId, applicant.id)).isEqualTo("APPROVED".equals(state) ? 1L : 0L);
  }
  @Test void differentInvitationsForSameApplicantStillCreateOnePendingRequest() throws Exception {
    requests.withdraw(requestId, applicant.id);
    var one = circles.invite(circleId, owner.id);
    var two = circles.invite(circleId, owner.id);
    var result = together(() -> String.valueOf(circles.request(one.token(), applicant.id, "同一人").id()), () -> String.valueOf(circles.request(two.token(), applicant.id, "同一人").id()));
    assertThat(result.getFirst()).isEqualTo(result.getLast());
    assertThat(invites.selectById(one.id()).useCount + invites.selectById(two.id()).useCount).isEqualTo(1);
  }
}
