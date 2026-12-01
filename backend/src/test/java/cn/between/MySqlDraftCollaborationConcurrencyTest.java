package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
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
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles({"test", "mysqltest"})
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlDraftCollaborationConcurrencyTest {
  @Autowired DraftService drafts;
  @Autowired DraftCollaborationService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired PostMapper posts;
  @Autowired MediaAssetMapper media;
  @Autowired JdbcTemplate jdbc;
  AppUser owner, first, second;
  Long circleId;

  @AfterEach
  void removeSyntheticMedia() {
    // 并发测试不在测试事务内；虚构媒体元数据不得泄漏到后续备份用例。
    if (owner != null) jdbc.update("DELETE FROM media_asset WHERE owner_id = ?", owner.id);
  }

  @BeforeEach
  void setup() {
    assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("zhijian_test_db");
    owner = account("协作作者"); first = account("第一位圈友"); second = account("第二位圈友");
    circleId = circles.create(owner.id, "并发协作测试", "", "forest").id();
    circles.addMember(circleId, first.id, "MEMBER");
    circles.addMember(circleId, second.id, "MEMBER");
  }

  AppUser account(String name) {
    var user = new AppUser();
    user.username = "cc_" + UUID.randomUUID().toString().substring(0, 20);
    user.displayName = name; user.passwordHash = "test"; user.bio = "";
    user.avatarColor = "sage"; user.authVersion = 0L; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  DraftCollaborationService.CollaborationView fixture(String link, List<String> mediaIds) {
    var draft = drafts.create(owner.id, new DraftController.Input(0L, "MEMORY", "CIRCLE", circleId,
      "并发验证 " + UUID.randomUUID(), "保留的原稿正文", null, "", "", link, mediaIds, List.of(first.id)));
    return service.addSection(service.create(draft.id(), owner.id,
      new DraftCollaborationService.CreateInput(List.of(first.id, second.id))).id(), owner.id,
      new DraftCollaborationService.SectionInput("同行的故事"));
  }

  <T> List<T> together(Callable<T> firstAction, Callable<T> secondAction) throws Exception {
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var a = executor.submit(() -> { ready.countDown(); if (!start.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("并发同步超时"); return firstAction.call(); });
      var b = executor.submit(() -> { ready.countDown(); if (!start.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("并发同步超时"); return secondAction.call(); });
      assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue(); start.countDown();
      return List.of(a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS));
    }
  }

  String claim(Long id, Long sectionId, Long userId) {
    try { service.claim(id, sectionId, userId); return "saved"; }
    catch (ApiException cause) { return cause.code; }
  }

  @Test
  void onlyOneSimultaneousClaimWins() throws Exception {
    var item = fixture("", List.of()); var sectionId = item.sections().getFirst().id();
    assertThat(together(() -> claim(item.id(), sectionId, first.id), () -> claim(item.id(), sectionId, second.id)))
      .containsExactlyInAnyOrder("saved", "SECTION_CLAIMED");
    assertThat(service.detail(item.id(), owner.id).sections().getFirst().claimantId()).isIn(first.id, second.id);
  }

  @Test
  void concurrentPublishRetriesCreateExactlyOnePostAndKeepMediaAndMentions() throws Exception {
    var photo = new MediaAsset();
    photo.id = UUID.randomUUID().toString(); photo.ownerId = owner.id;
    photo.storageKey = photo.id + ".png"; photo.contentType = "image/png";
    photo.fileSize = 100L; photo.width = 800; photo.height = 600;
    photo.caption = "原稿照片说明"; photo.sortIndex = 0; photo.createdAt = LocalDateTime.now(Clock.systemUTC());
    media.insert(photo);
    var item = fixture("", List.of(photo.id)); var section = item.sections().getFirst();
    var ready = service.saveSection(item.id(), section.id(), owner.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "采纳后的同行故事"));
    var result = together(
      () -> service.publish(ready.id(), owner.id, ready.draftRevision(), ready.previewRevision(), "concurrent-" + ready.id()).id(),
      () -> service.publish(ready.id(), owner.id, ready.draftRevision(), ready.previewRevision(), "concurrent-" + ready.id()).id());
    assertThat(result.getFirst()).isEqualTo(result.getLast());
    assertThat(posts.selectCount(new QueryWrapper<Post>().eq("author_id", owner.id))).isEqualTo(1);
    var row = posts.selectById(result.getFirst());
    assertThat(row.body).contains("保留的原稿正文", "采纳后的同行故事");
    assertThat(row.visibility).isEqualTo("CIRCLE"); assertThat(row.circleId).isEqualTo(circleId);
    var retry = service.publish(ready.id(), owner.id, ready.draftRevision(), ready.previewRevision(), "concurrent-" + ready.id());
    assertThat(retry.images()).singleElement().satisfies(image -> {
      assertThat(image.id()).isEqualTo(photo.id); assertThat(image.caption()).isEqualTo("原稿照片说明");
    });
    assertThat(retry.mentions()).extracting(cn.between.common.Views.MentionView::id).containsExactly(first.id);
    assertThat(media.selectById(photo.id).postId).isEqualTo(row.id);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM draft_collaboration WHERE id = ?", Integer.class, ready.id())).isZero();
  }

  @Test
  void publicationFailureRollsBackDraftMergeAndSessionDeletion() {
    var item = fixture("javascript:invalid", List.of()); var section = item.sections().getFirst();
    var ready = service.saveSection(item.id(), section.id(), owner.id,
      new DraftCollaborationService.SectionBodyInput(section.revision(), "分段仍然保留"));
    assertThatThrownBy(() -> service.publish(ready.id(), owner.id, ready.draftRevision(), ready.previewRevision(), "rollback-" + ready.id()))
      .isInstanceOfSatisfying(ApiException.class, cause -> assertThat(cause.status).isEqualTo(HttpStatus.BAD_REQUEST));
    var draft = drafts.detail(ready.draftId(), owner.id);
    assertThat(draft.body()).isEqualTo("保留的原稿正文"); assertThat(draft.revision()).isEqualTo(ready.draftRevision());
    assertThat(service.detail(ready.id(), owner.id).previewRevision()).isEqualTo(ready.previewRevision());
    assertThat(posts.selectCount(new QueryWrapper<Post>().eq("author_id", owner.id))).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM content_write_operation WHERE author_id = ?", Integer.class, owner.id)).isZero();
  }
}
