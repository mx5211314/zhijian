package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.common.ApiException;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.homepage.HomepageContracts;
import cn.between.homepage.HomepagePreferenceService;
import cn.between.homepage.HomepageRecentService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.HomepageRecentVisitMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
class MySqlHomepageConcurrencyTest {
  @Autowired HomepagePreferenceService preferences;
  @Autowired HomepageRecentService recent;
  @Autowired HomepageRecentVisitMapper visits;
  @Autowired AppUserMapper users;
  @Autowired PostService posts;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactions;
  AppUser actor;
  final List<Long> createdPosts = new ArrayList<>();

  @BeforeEach
  void setup() {
    assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("zhijian_test_db");
    actor = new AppUser(); actor.username = "hc_" + UUID.randomUUID().toString().substring(0, 12);
    actor.passwordHash = "test-hash"; actor.displayName = "首页并发验收"; actor.bio = ""; actor.avatarColor = "sage";
    actor.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(actor);
  }

  @AfterEach
  void cleanup() {
    for (var id : createdPosts) jdbc.update("DELETE FROM post WHERE id = ?", id);
    if (actor != null) users.deleteById(actor.id);
  }

  @Test
  void simultaneousFirstSavesProduceOneWholePreferenceSnapshot() throws Exception {
    var first = new HomepageContracts.UpdatePreferences(List.of(), null, "NOTE", "LARGE");
    var second = new HomepageContracts.UpdatePreferences(List.of(), null, "MEMORY", "COMPACT");
    var tasks = new ArrayList<Callable<HomepageContracts.Preferences>>();
    for (int i = 0; i < 6; i++) {
      var input = i % 2 == 0 ? first : second;
      tasks.add(() -> preferences.update(actor.id, input));
    }
    var a = new HomepageContracts.Preferences(List.of(), null, "NOTE", "LARGE");
    var b = new HomepageContracts.Preferences(List.of(), null, "MEMORY", "COMPACT");
    assertThat(together(tasks)).allMatch(value -> value.equals(a) || value.equals(b));
    assertThat(preferences.get(actor.id)).isIn(a, b);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM homepage_preference WHERE user_id = ?", Integer.class, actor.id)).isEqualTo(1);
  }

  @Test
  void simultaneousVisitsToOnePostHaveOneMarker() throws Exception {
    var postId = story();
    var tasks = new ArrayList<Callable<Long>>();
    for (int i = 0; i < 6; i++) tasks.add(() -> { recent.record(actor.id, postId); return postId; });
    assertThat(together(tasks)).hasSize(6);
    assertThat(visits.recent(actor.id, 100)).containsExactly(postId);
    assertThat(recent.list(actor.id)).extracting(HomepageContracts.RecentPost::postId).containsExactly(postId);
  }

  @Test
  void concurrentNewVisitsKeepExactlyFortyNewestUniqueMarkers() throws Exception {
    var at = LocalDateTime.parse("2020-01-01T00:00:00");
    for (int i = 0; i < 46; i++) {
      var postId = story();
      if (i < 40) visits.touch(actor.id, postId, at.plusSeconds(i));
    }
    var tasks = new ArrayList<Callable<Long>>();
    for (var postId : createdPosts.subList(40, 46)) tasks.add(() -> { recent.record(actor.id, postId); return postId; });
    together(tasks);
    assertThat(visits.recent(actor.id, 100)).hasSize(40).doesNotHaveDuplicates()
      .containsAll(createdPosts.subList(6, 46)).doesNotContainAnyElementsOf(createdPosts.subList(0, 6));
    assertThat(recent.list(actor.id)).hasSize(10);
  }

  @Test
  void waitingVisitRechecksVisibilityAfterTheUserLockIsReleased() throws Exception {
    var postId = story();
    var started = new CountDownLatch(1);
    try (var pool = Executors.newSingleThreadExecutor()) {
      Future<String> pending = new TransactionTemplate(transactions).execute(status -> {
        users.lockById(actor.id);
        var future = pool.submit(() -> {
          started.countDown();
          try { recent.record(actor.id, postId); return "saved"; }
          catch (ApiException denied) { return denied.code; }
        });
        try {
          assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
          assertThatThrownBy(() -> future.get(200, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
        } catch (InterruptedException failure) {
          Thread.currentThread().interrupt(); throw new IllegalStateException(failure);
        }
        jdbc.update("UPDATE post SET moderation_hidden = TRUE WHERE id = ?", postId);
        return future;
      });
      assertThat(pending).isNotNull();
      assertThat(pending.get(10, TimeUnit.SECONDS)).isEqualTo("NOT_FOUND");
    }
    assertThat(visits.recent(actor.id, 100)).isEmpty();
  }

  private Long story() {
    var id = posts.create(actor.id, new PostInput("NOTE", "SELF", null, "并发回看", "正文", null, "", "", "", List.of())).id();
    createdPosts.add(id); return id;
  }

  private <T> List<T> together(List<Callable<T>> tasks) throws Exception {
    var ready = new CountDownLatch(tasks.size()); var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(tasks.size())) {
      var pending = new ArrayList<Future<T>>();
      for (var task : tasks) pending.add(pool.submit(() -> {
        ready.countDown(); assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); return task.call();
      }));
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue(); start.countDown();
      var results = new ArrayList<T>();
      for (var future : pending) results.add(future.get(20, TimeUnit.SECONDS));
      return results;
    }
  }
}
