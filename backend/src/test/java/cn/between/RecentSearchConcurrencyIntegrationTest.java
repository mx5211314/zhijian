package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.content.RecentSearchService;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class RecentSearchConcurrencyIntegrationTest {
  @Autowired RecentSearchService searches;
  @Autowired AppUserMapper users;
  @Autowired JdbcTemplate jdbc;
  private AppUser actor;

  @BeforeEach void setup() {
    actor = new AppUser(); actor.username = "searchrace_" + UUID.randomUUID().toString().substring(0, 8);
    actor.passwordHash = "unused-test-hash"; actor.displayName = "并发搜索"; actor.bio = "";
    actor.avatarColor = "sage"; actor.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(actor);
  }
  @AfterEach void cleanup() { if (actor != null) users.deleteById(actor.id); }

  @Test void concurrentSearchesRespectLimitAndSameTermDeduplicates() throws Exception {
    parallel(16, index -> searches.remember(actor.id, "并发词" + index));
    assertThat(searches.list(actor.id)).hasSize(10).doesNotHaveDuplicates();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM personal_recent_search WHERE user_id = ?", Long.class, actor.id)).isEqualTo(10);
    parallel(6, index -> searches.remember(actor.id, "同一个词"));
    assertThat(searches.list(actor.id)).hasSize(10).startsWith("同一个词").doesNotHaveDuplicates();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM personal_recent_search WHERE user_id = ? AND keyword = ?", Long.class, actor.id, "同一个词")).isEqualTo(1);
  }

  private void parallel(int count, java.util.function.IntConsumer action) throws Exception {
    var ready = new CountDownLatch(count); var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(count)) {
      var futures = new ArrayList<Future<?>>();
      for (int i = 0; i < count; i++) {
        int index = i;
        futures.add(pool.submit(() -> {
          ready.countDown();
          try { assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); }
          catch (InterruptedException failure) { Thread.currentThread().interrupt(); throw new AssertionError(failure); }
          action.accept(index);
        }));
      }
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue(); start.countDown();
      for (var future : futures) future.get(20, TimeUnit.SECONDS);
    }
  }
}
