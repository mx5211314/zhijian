package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.photopeople.PhotoPeopleContracts.*;
import cn.between.photopeople.PhotoPeopleService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles({ "test", "mysqltest" })
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlPhotoPeopleConcurrencyTest {

  @Autowired
  PhotoPeopleService service;

  @Autowired
  CircleService circles;

  @Autowired
  CircleMapper circleRows;

  @Autowired
  AppUserMapper users;

  @Autowired
  PostMapper posts;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  PhotoPersonTagMapper tags;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  PlatformTransactionManager transactions;

  AppUser owner, friend;
  Long circleId;
  Post post;
  MediaAsset photo;

  @BeforeEach
  void setup() {
    assertThat(
      jdbc.queryForObject("SELECT DATABASE()", String.class)
    ).isEqualTo("zhijian_test_db");
    owner = account("拍照的人");
    friend = account("照片里的朋友");
    circleId = circles.create(owner.id, "人物并发验证", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    post = new Post();
    post.authorId = owner.id;
    post.circleId = circleId;
    post.visibility = "CIRCLE";
    post.kind = "MEMORY";
    post.title = "合照";
    post.body = "独立验证";
    post.timeLabel = post.location = post.linkUrl = "";
    post.revision = 0L;
    post.deleted = post.moderationHidden = false;
    post.createdAt = post.updatedAt = LocalDateTime.now(Clock.systemUTC());
    posts.insert(post);
    photo = new MediaAsset();
    photo.id = UUID.randomUUID().toString();
    photo.ownerId = owner.id;
    photo.postId = post.id;
    photo.storageKey = photo.id + ".png";
    photo.contentType = "image/png";
    photo.fileSize = 10L;
    photo.width = photo.height = 100;
    photo.caption = "";
    photo.sortIndex = 0;
    photo.createdAt = LocalDateTime.now(Clock.systemUTC());
    assets.insert(photo);
  }

  AppUser account(String name) {
    var row = new AppUser();
    row.username = "pc_" + UUID.randomUUID().toString().substring(0, 15);
    row.passwordHash = "test";
    row.displayName = name;
    row.avatarColor = "sage";
    row.bio = "";
    row.authVersion = 0L;
    row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row);
    return row;
  }

  @AfterEach
  void cleanup() {
    if (photo != null) jdbc.update(
      "DELETE FROM media_asset WHERE id = ?",
      photo.id
    );
    if (post != null) jdbc.update("DELETE FROM post WHERE id = ?", post.id);
    if (circleId != null) {
      jdbc.update("DELETE FROM circle_member WHERE circle_id = ?", circleId);
      jdbc.update("DELETE FROM circle WHERE id = ?", circleId);
    }
    if (owner != null && friend != null) jdbc.update(
      "DELETE FROM app_user WHERE id IN (?, ?)",
      owner.id,
      friend.id
    );
  }

  String attempt(Runnable action) {
    try {
      action.run();
      return "saved";
    } catch (ApiException cause) {
      return cause.code;
    }
  }

  List<String> together(
    Callable<String> firstAction,
    Callable<String> secondAction
  ) throws Exception {
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var first = pool.submit(() -> {
        ready.countDown();
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return firstAction.call();
      });
      var second = pool.submit(() -> {
        ready.countDown();
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return secondAction.call();
      });
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      start.countDown();
      return List.of(
        first.get(20, TimeUnit.SECONDS),
        second.get(20, TimeUnit.SECONDS)
      );
    }
  }

  AddTag input() {
    return new AddTag(2500, 5000, friend.id, null);
  }

  @Test
  void concurrentDuplicateTagsAndStoryEditsHaveOneWinner() throws Exception {
    assertThat(
      together(
        () -> attempt(() -> service.add(photo.id, owner.id, input())),
        () -> attempt(() -> service.add(photo.id, owner.id, input()))
      )
    ).containsExactlyInAnyOrder("saved", "INVALID_INPUT");
    assertThat(
      tags.selectCount(
        new QueryWrapper<PhotoPersonTag>().eq("media_id", photo.id)
      )
    ).isEqualTo(1);
    assertThat(
      together(
        () ->
          attempt(() ->
            service.story(photo.id, owner.id, new UpdateStory("窗口一", 0L))
          ),
        () ->
          attempt(() ->
            service.story(photo.id, owner.id, new UpdateStory("窗口二", 0L))
          )
      )
    ).containsExactlyInAnyOrder("saved", "PHOTO_STORY_CONFLICT");
    assertThat(service.get(photo.id, owner.id).revision()).isEqualTo(1);
  }

  @Test
  void simultaneousConfirmationAndRemovalNeverResurrectsTag() throws Exception {
    long id = service.add(photo.id, owner.id, input()).tags().getFirst().id();
    var outcomes = together(
      () -> attempt(() -> service.confirm(photo.id, id, friend.id)),
      () -> attempt(() -> service.remove(photo.id, id, friend.id))
    );
    assertThat(outcomes).contains("saved");
    assertThat(outcomes).allMatch(
      value -> value.equals("saved") || value.equals("NOT_FOUND")
    );
    assertThat(tags.selectById(id)).isNull();
  }

  String waitingWrite(Runnable change) throws Exception {
    var tx = new TransactionTemplate(transactions);
    tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    try (var pool = Executors.newSingleThreadExecutor()) {
      var pending = tx.execute(status -> {
        circleRows.lockById(circleId);
        var started = new CountDownLatch(1);
        var future = pool.submit(() -> {
          started.countDown();
          return attempt(() ->
            service.add(photo.id, friend.id, new AddTag(10, 10, null, "新人物"))
          );
        });
        try {
          assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
        } catch (InterruptedException cause) {
          throw new IllegalStateException(cause);
        }
        change.run();
        return future;
      });
      return pending.get(10, TimeUnit.SECONDS);
    }
  }

  @Test
  void waitingWriterRechecksArchiveAfterCircleLock() throws Exception {
    assertThat(
      waitingWrite(() -> circles.archive(circleId, owner.id))
    ).isEqualTo("INVALID_INPUT");
    assertThat(
      tags.selectCount(
        new QueryWrapper<PhotoPersonTag>().eq("media_id", photo.id)
      )
    ).isZero();
  }

  @Test
  void waitingWriterRechecksMembershipAfterCircleLock() throws Exception {
    assertThat(
      waitingWrite(() -> circles.removeMember(circleId, friend.id, owner.id, "测试操作原因"))
    ).isEqualTo("NOT_FOUND");
    assertThat(
      tags.selectCount(
        new QueryWrapper<PhotoPersonTag>().eq("media_id", photo.id)
      )
    ).isZero();
  }
}
