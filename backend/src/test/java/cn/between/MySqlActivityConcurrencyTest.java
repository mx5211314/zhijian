package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.activity.ActivityContracts.*;
import cn.between.activity.ActivityService;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles({ "test", "mysqltest" })
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlActivityConcurrencyTest {

  @Autowired
  ActivityService activities;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleMapper circleRows;

  @Autowired
  CircleActivityMapper rows;

  @Autowired
  ActivityRsvpMapper rsvps;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  PlatformTransactionManager transactions;

  private AppUser owner, friend;
  private Long circleId;
  private Create input;

  @BeforeEach
  void setup() {
    assertThat(
      jdbc.queryForObject("SELECT DATABASE()", String.class)
    ).isEqualTo("zhijian_test_db");
    owner = account("owner");
    friend = account("friend");
    circleId = circles.create(owner.id, "活动并发验收", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    var start = OffsetDateTime.now(ZoneOffset.UTC)
      .truncatedTo(ChronoUnit.MINUTES)
      .plusDays(3);
    input = new Create(
      "并发约定",
      "",
      start,
      start.plusHours(2),
      "",
      UUID.randomUUID().toString()
    );
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = "ac_" + name + System.nanoTime();
    user.displayName = name;
    user.passwordHash = "test-hash";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  @AfterEach
  void cleanup() {
    // 只删除本用例刚创建的圈子与用户，绝不清空测试库的其他数据。
    if (circleId != null) {
      rows.delete(new QueryWrapper<CircleActivity>().eq("circle_id", circleId));
      circleRows.deleteById(circleId);
    }
    if (owner != null) users.deleteById(owner.id);
    if (friend != null) users.deleteById(friend.id);
  }

  private <T> List<T> together(Callable<T> first, Callable<T> second)
    throws Exception {
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var a = pool.submit(() -> {
        ready.countDown();
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return first.call();
      });
      var b = pool.submit(() -> {
        ready.countDown();
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return second.call();
      });
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      start.countDown();
      return List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS));
    }
  }

  @Test
  void identicalConcurrentCreatesReturnOneActivity() throws Exception {
    var results = together(
      () -> activities.create(circleId, owner.id, input).id(),
      () -> activities.create(circleId, owner.id, input).id()
    );
    assertThat(results.getFirst()).isEqualTo(results.getLast());
    assertThat(
      rows.selectCount(
        new QueryWrapper<CircleActivity>().eq("circle_id", circleId)
      )
    ).isEqualTo(1);
  }

  @Test
  void parallelResponsesForSameMemberNeverDuplicateOrChangeActivityRevision()
    throws Exception {
    var activity = activities.create(circleId, owner.id, input);
    together(
      () -> activities.respond(circleId, activity.id(), friend.id, "GOING"),
      () -> activities.respond(circleId, activity.id(), friend.id, "TENTATIVE")
    );
    assertThat(
      rsvps.selectCount(
        new QueryWrapper<ActivityRsvp>().eq("activity_id", activity.id())
      )
    ).isEqualTo(1);
    var view = activities.detail(circleId, activity.id(), friend.id);
    assertThat(view.goingCount() + view.tentativeCount()).isEqualTo(1);
    assertThat(view.myResponse()).isIn("GOING", "TENTATIVE");
    assertThat(view.revision()).isZero();
  }

  @Test
  void competingEditsHaveExactlyOneWinner() throws Exception {
    var activity = activities.create(circleId, owner.id, input);
    var results = together(
      () -> editAttempt(activity, "一号浏览器"),
      () -> editAttempt(activity, "二号浏览器")
    );
    assertThat(results).containsExactlyInAnyOrder("saved", "ACTIVITY_CHANGED");
    assertThat(
      activities.detail(circleId, activity.id(), owner.id).revision()
    ).isEqualTo(1);
  }

  private String editAttempt(ActivityView activity, String title) {
    try {
      activities.edit(
        circleId,
        activity.id(),
        owner.id,
        new Edit(title, "", activity.startsAt(), activity.endsAt(), "", 0L)
      );
      return "saved";
    } catch (ApiException conflict) {
      return conflict.code;
    }
  }

  @Test
  void waitingResponseRechecksArchiveAfterCircleLock() throws Exception {
    var activity = activities.create(circleId, owner.id, input);
    assertThat(responseAfterLockedChange(activity, true)).isEqualTo(
      "INVALID_INPUT"
    );
    assertThat(
      rsvps.selectCount(
        new QueryWrapper<ActivityRsvp>().eq("activity_id", activity.id())
      )
    ).isZero();
  }

  @Test
  void waitingResponseRechecksMembershipAfterRemoval() throws Exception {
    var activity = activities.create(circleId, owner.id, input);
    activities.respond(circleId, activity.id(), friend.id, "GOING");
    assertThat(responseAfterLockedChange(activity, false)).isEqualTo(
      "NOT_FOUND"
    );
    assertThat(
      rsvps.selectCount(
        new QueryWrapper<ActivityRsvp>().eq("activity_id", activity.id())
      )
    ).isZero();
  }

  private String responseAfterLockedChange(
    ActivityView activity,
    boolean archive
  ) throws Exception {
    var locked = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var started = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var blocker = pool.submit(() ->
        new TransactionTemplate(transactions).execute(status -> {
          circleRows.lockById(circleId);
          locked.countDown();
          try {
            if (
              !release.await(8, TimeUnit.SECONDS)
            ) throw new IllegalStateException("锁测试未释放");
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
          }
          if (archive) circles.archive(circleId, owner.id);
          else circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
          return true;
        })
      );
      assertThat(locked.await(5, TimeUnit.SECONDS)).isTrue();
      var responder = pool.submit(() -> {
        started.countDown();
        try {
          activities.respond(circleId, activity.id(), friend.id, "TENTATIVE");
          return "saved";
        } catch (ApiException denied) {
          return denied.code;
        }
      });
      assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
      try {
        assertThatThrownBy(() ->
          responder.get(200, TimeUnit.MILLISECONDS)
        ).isInstanceOf(TimeoutException.class);
      } finally {
        release.countDown();
      }
      assertThat(blocker.get(15, TimeUnit.SECONDS)).isTrue();
      return responder.get(15, TimeUnit.SECONDS);
    }
  }
}
