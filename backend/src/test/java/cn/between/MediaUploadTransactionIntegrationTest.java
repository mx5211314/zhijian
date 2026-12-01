package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.media.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = "between.upload.max-daily-images=1")
@ActiveProfiles("test")
class MediaUploadTransactionIntegrationTest {

  @Autowired
  MediaService media;

  @Autowired
  AppUserMapper users;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  UploadDayUsageMapper usage;

  @Autowired
  PlatformTransactionManager transactions;

  @Autowired
  org.springframework.jdbc.core.JdbcTemplate jdbc;

  AppUser owner;
  final List<String> keys = new CopyOnWriteArrayList<>();

  @BeforeEach
  void setup() {
    owner = new AppUser();
    owner.username = "mt_" + UUID.randomUUID().toString().substring(0, 12);
    owner.displayName = "上传事务";
    owner.passwordHash = "unused";
    owner.bio = "";
    owner.avatarColor = "sage";
    owner.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(owner);
  }

  @AfterEach
  void cleanup() throws Exception {
    new TransactionTemplate(transactions).executeWithoutResult(status -> {
      assets.delete(new QueryWrapper<MediaAsset>().eq("owner_id", owner.id));
      jdbc.update("DELETE FROM upload_day_usage WHERE user_id = ?", owner.id);
      users.deleteById(owner.id);
    });
    for (String key : keys) media.storage().delete(key);
  }

  @Test
  void rolledBackUploadRemovesFileAndDoesNotConsumeQuota() throws Exception {
    var id = new AtomicReference<String>();
    var key = new AtomicReference<String>();
    new TransactionTemplate(transactions).executeWithoutResult(status -> {
      try {
        id.set(
          media.upload(owner.id, MediaProtectionFixtures.file("png")).id()
        );
        key.set(assets.selectById(id.get()).storageKey);
        keys.add(key.get());
        assertThat(usage.count(owner.id, today())).isEqualTo(1);
        assertThat(media.storage().read(key.get()).exists()).isTrue();
        status.setRollbackOnly();
      } catch (Exception e) {
        throw new IllegalStateException(e);
      }
    });
    assertThat(assets.selectById(id.get())).isNull();
    assertThat(usage.count(owner.id, today())).isZero();
    assertThat(media.storage().read(key.get()).exists()).isFalse();
    String saved = media
      .upload(owner.id, MediaProtectionFixtures.file("png"))
      .id();
    keys.add(assets.selectById(saved).storageKey);
    assertThat(usage.count(owner.id, today())).isEqualTo(1);
  }

  @Test
  void competingUploadWaitsForAccountCommitThenSeesDailyQuota()
    throws Exception {
    var firstStaged = new CountDownLatch(1);
    var commitFirst = new CountDownLatch(1);
    var secondStarted = new CountDownLatch(1);
    var executor = Executors.newFixedThreadPool(2);
    try {
      var first = executor.submit(() ->
        new TransactionTemplate(transactions).execute(status -> {
          try {
            var view = media.upload(
              owner.id,
              MediaProtectionFixtures.file("png")
            );
            keys.add(assets.selectById(view.id()).storageKey);
            firstStaged.countDown();
            if (
              !commitFirst.await(15, TimeUnit.SECONDS)
            ) throw new IllegalStateException("等待提交超时");
            return view.id();
          } catch (Exception e) {
            throw new IllegalStateException(e);
          }
        })
      );
      assertThat(firstStaged.await(15, TimeUnit.SECONDS)).isTrue();
      var second = executor.submit(() -> {
        secondStarted.countDown();
        try {
          var view = media.upload(
            owner.id,
            MediaProtectionFixtures.file("png")
          );
          keys.add(assets.selectById(view.id()).storageKey);
          return "UNEXPECTED_SUCCESS";
        } catch (ApiException e) {
          return e.code;
        }
      });
      assertThat(secondStarted.await(5, TimeUnit.SECONDS)).isTrue();
      commitFirst.countDown();
      assertThat(first.get(20, TimeUnit.SECONDS)).isNotBlank();
      assertThat(second.get(20, TimeUnit.SECONDS)).isEqualTo("UPLOAD_QUOTA");
      assertThat(usage.count(owner.id, today())).isEqualTo(1);
      assertThat(
        assets.selectCount(
          new QueryWrapper<MediaAsset>().eq("owner_id", owner.id)
        )
      ).isEqualTo(1);
    } finally {
      commitFirst.countDown();
      executor.shutdownNow();
      executor.awaitTermination(25, TimeUnit.SECONDS);
    }
  }

  private LocalDate today() {
    return LocalDate.now(Clock.systemUTC());
  }
}
