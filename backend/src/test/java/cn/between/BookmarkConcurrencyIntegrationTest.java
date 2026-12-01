package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import cn.between.content.*;
import cn.between.common.Views.PostView;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.media.MediaService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles("test")
class BookmarkConcurrencyIntegrationTest {
  @Autowired PostService posts;
  @Autowired BookmarkFolderService folders;
  @Autowired AppUserMapper users;
  @Autowired BookmarkMapper bookmarks;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactions;
  @MockitoSpyBean MediaService media;
  AppUser actor;
  Long postId;
  List<Long> createdPosts;

  @BeforeEach
  void setup() {
    createdPosts = new ArrayList<>();
    actor = new AppUser();
    actor.username = "bookmark_" + UUID.randomUUID().toString().substring(0, 8);
    actor.displayName = "收藏并发测试";
    actor.passwordHash = "test-hash";
    actor.bio = "";
    actor.avatarColor = "sage";
    actor.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(actor);
    postId = posts.create(actor.id, new PostInput("NOTE", "SELF", null, "并发收藏", "正文",
      null, "", "", "", List.of())).id();
    createdPosts.add(postId);
  }

  @AfterEach
  void cleanup() {
    // 仅清理当前用例创建的记录及用户，不清空其他测试数据。
    for (var id : createdPosts) jdbc.update("DELETE FROM post WHERE id = ?", id);
    if (actor != null) {
      for (var folder : folders.list(actor.id)) folders.delete(folder.id(), actor.id);
      users.deleteById(actor.id);
    }
  }

  @Test
  void simultaneousBookmarksReturnOneStableRelationship() throws Exception {
    int count = 6;
    var ready = new CountDownLatch(count);
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(count)) {
      var results = new ArrayList<Future<PostView>>();
      for (int index = 0; index < count; index++) results.add(pool.submit(() -> {
        ready.countDown();
        assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
        return posts.bookmark(postId, actor.id, true);
      }));
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
      start.countDown();
      for (var result : results) assertThat(result.get(15, TimeUnit.SECONDS).bookmarked()).isTrue();
    }
    assertThat(bookmarks.selectCount(new QueryWrapper<Bookmark>().eq("user_id", actor.id))).isEqualTo(1);
  }

  @Test
  void savedPageKeepsItsCursorWhenBookmarksAreCancelledDuringRead() throws Exception {
    for (int index = 0; index < 12; index++) createdPosts.add(posts.create(actor.id,
      new PostInput("NOTE", "SELF", null, "分页" + index, "正文", null, "", "", "", List.of())).id());
    for (var id : createdPosts) posts.bookmark(id, actor.id, true);
    var reading = new CountDownLatch(1);
    var cancelled = new CountDownLatch(1);
    doAnswer(call -> {
      reading.countDown();
      assertThat(cancelled.await(8, TimeUnit.SECONDS)).isTrue();
      return call.callRealMethod();
    }).when(media).images(anyLong(), isNull(), eq(actor.id));
    try (var pool = Executors.newSingleThreadExecutor()) {
      var pending = pool.submit(() -> posts.feed(actor.id, null, null, null, "saved", null, false,
        new PostService.SearchFilters(null, null, null, null, "savedNewest")));
      try {
        assertThat(reading.await(5, TimeUnit.SECONDS)).isTrue();
        // 实际提交取消收藏，不能靠伪造返回值模拟数据库状态。
        bookmarks.delete(new QueryWrapper<Bookmark>().eq("user_id", actor.id));
      } finally { cancelled.countDown(); }
      var page = pending.get(12, TimeUnit.SECONDS);
      assertThat(page.items()).hasSize(12).allMatch(PostView::bookmarked);
      assertThat(page.nextCursor()).isNotNull();
    }
    assertThat(bookmarks.selectCount(new QueryWrapper<Bookmark>().eq("user_id", actor.id))).isZero();
  }

  @Test
  void waitingBookmarkKeepsTheCommittedFolderAndOriginalRelationship() throws Exception {
    var folder = folders.create(actor.id, "保留归属");
    var started = new CountDownLatch(1);
    try (var pool = Executors.newSingleThreadExecutor()) {
      var pending = new TransactionTemplate(transactions).execute(status -> {
        users.lockById(actor.id);
        var future = pool.submit(() -> {
          started.countDown();
          return posts.bookmark(postId, actor.id, true);
        });
        try {
          assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
          // 给另一请求机会执行：正确实现必须等本事务提交后再读取最新收藏状态。
          try { future.get(400, TimeUnit.MILLISECONDS); } catch (TimeoutException expected) { }
        } catch (Exception failure) { throw new AssertionError(failure); }
        posts.bookmark(postId, actor.id, true);
        posts.moveBookmark(postId, actor.id, folder.id());
        return future;
      });
      assertThat(pending).isNotNull();
      assertThat(pending.get(10, TimeUnit.SECONDS).bookmarkFolderId()).isEqualTo(folder.id());
    }
    var before = bookmarks.selectOne(new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", actor.id));
    posts.bookmark(postId, actor.id, true);
    var after = bookmarks.selectOne(new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", actor.id));
    assertThat(after.id).isEqualTo(before.id);
    assertThat(after.createdAt).isEqualTo(before.createdAt);
    assertThat(after.folderId).isEqualTo(folder.id());
  }
}
