package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import cn.between.circle.CircleService;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.MediaStorage;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.io.IOException;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:record-cleanup;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class RecordCleanupIntegrationTest {
  @Autowired RecordCleanupService cleanup;
  @Autowired RecordTrashService trash;
  @Autowired PostService posts;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired CircleMapper circleRows;
  @Autowired RecordDeletionMapper deletions;
  @Autowired RecordRevisionMapper revisions;
  @Autowired RecordFileCleanupMapper files;
  @Autowired MediaAssetMapper assets;
  @Autowired ContributionMapper additions;
  @Autowired CommentEntryMapper comments;
  @Autowired ContentMentionMapper mentions;
  @Autowired MemoryGameMapper games;
  @Autowired MemoryGameItemMapper gameItems;
  @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
  @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
  @MockitoBean MediaStorage storage;
  Long userId, circleId, postId;
  @BeforeEach void setup() {
    var user = new AppUser(); user.username = "cleanup" + System.nanoTime(); user.displayName = "清理测试";
    user.passwordHash = "test"; user.bio = ""; user.avatarColor = "sage"; user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(user); userId = user.id;
    circleId = circles.create(userId, "清理隔离圈", "", "forest").id();
    postId = posts.create(userId, new PostInput("MEMORY", "CIRCLE", circleId, "测试记录", "正文", null, "", "", "", List.of())).id();
  }
  @AfterEach void teardown() {
    games.delete(new QueryWrapper<MemoryGame>().eq("circle_id", circleId));
    // MySQL 的圈子外键不级联记录；测试收尾先物理移除本用例记录。
    jdbc.update("DELETE FROM post WHERE circle_id=?", circleId);
    circleRows.deleteById(circleId);
    assets.delete(new QueryWrapper<MediaAsset>().eq("owner_id", userId));
    users.deleteById(userId);
    files.delete(new QueryWrapper<RecordFileCleanup>());
  }
  private MediaAsset image(String storageKey, boolean pending) {
    var asset = new MediaAsset(); asset.id = UUID.randomUUID().toString(); asset.storageKey = storageKey;
    asset.ownerId = userId; asset.postId = pending ? null : postId; asset.contentType = "image/jpeg";
    asset.width = 1; asset.height = 1; asset.fileSize = 5L; asset.createdAt = LocalDateTime.now(Clock.systemUTC());
    assets.insert(asset); return asset;
  }
  private void expire() { deletions.update(null, new UpdateWrapper<RecordDeletion>().eq("post_id", postId)
      .set("purge_after", LocalDateTime.now(Clock.systemUTC()).minusSeconds(1))); }

  @Test void expiredPostCascadesAndOnlyDeletesUnreferencedFiles() throws Exception {
    var unique = image("unique-cleanup.jpg", false); image("shared-cleanup.jpg", false);
    var shared = image("shared-cleanup.jpg", true);
    posts.contribute(postId, userId, "补充", List.of()); posts.comment(postId, userId, "评论");
    posts.delete(postId, userId); expire();
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
    assertThat(revisions.selectCount(new QueryWrapper<RecordRevision>().eq("post_id", postId))).isZero();
    assertThat(additions.selectCount(new QueryWrapper<Contribution>().eq("post_id", postId))).isZero();
    assertThat(comments.selectCount(new QueryWrapper<CommentEntry>().eq("post_id", postId))).isZero();
    assertThat(assets.selectById(unique.id)).isNull(); assertThat(assets.selectById(shared.id)).isNotNull();
    verify(storage).delete("unique-cleanup.jpg"); verify(storage, never()).delete("shared-cleanup.jpg");
    assertThat(files.selectCount(null)).isZero();
    assertThat(cleanup.cleanupExpired()).isZero();
  }
  @Test void storageFailureIsPersistedAndRetriedAfterDatabaseCommit() throws Exception {
    image("retry-cleanup.jpg", false);
    doThrow(new IOException("模拟存储不可用")).doNothing().when(storage).delete("retry-cleanup.jpg");
    posts.delete(postId, userId); expire();
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
    assertThat(files.selectById("retry-cleanup.jpg").attempts).isEqualTo(1);
    cleanup.retryFiles(); assertThat(files.selectById("retry-cleanup.jpg")).isNull();
    verify(storage, times(2)).delete("retry-cleanup.jpg");
  }
  @Test void unexpiredDeletionAndLiveParentArePreserved() throws Exception {
    image("unexpired-cleanup.jpg", false); posts.delete(postId, userId);
    assertThat(cleanup.cleanupExpired()).isZero();
    assertThat(deletions.postIncludingDeleted(postId)).isNotNull();
    verify(storage, never()).delete(anyString());
    trash.restore("POST", postId, userId);
    var id = posts.contribute(postId, userId, "独立到期的补充", List.of()).contributions().getFirst().id();
    posts.deleteContribution(postId, id, userId); expire();
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    assertThat(deletions.contributionIncludingDeleted(id)).isNull();
    assertThat(posts.detail(postId, userId).post().id()).isEqualTo(postId);
    verify(storage, never()).delete("unexpired-cleanup.jpg");
  }
  @Test void expiredContributionRemovesOnlyItsOwnMentions() {
    var expiredId = posts.contribute(postId, userId, "到期补充", List.of()).contributions().getFirst().id();
    posts.contribute(postId, userId, "仍在的补充", List.of());
    var liveId = posts.detail(postId, userId).contributions().stream()
        .filter(c -> !c.id().equals(expiredId)).findFirst().orElseThrow().id();
    var rows = new ArrayList<ContentMention>();
    for (var id : List.of(expiredId, liveId)) {
      var mention = new ContentMention();
      mention.postId = postId; mention.targetType = "CONTRIBUTION";
      mention.activityId = id; mention.userId = userId;
      mentions.insert(mention); rows.add(mention);
    }
    posts.deleteContribution(postId, expiredId, userId); expire();
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    assertThat(mentions.selectById(rows.getFirst().id)).isNull();
    assertThat(mentions.selectById(rows.getLast().id)).isNotNull();
    assertThat(posts.detail(postId, userId).contributions()).extracting(c -> c.id()).containsExactly(liveId);
  }

  @Test void confirmedPurgeCommitsBeforeDeletingFilesAndPreservesOtherReferences() throws Exception {
    image("manual-unique.jpg", false);
    image("manual-shared.jpg", false);
    var shared = image("manual-shared.jpg", true);
    doAnswer(invocation -> {
      assertThat(deletions.postIncludingDeleted(postId)).isNull();
      assertThat(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
      return null;
    }).when(storage).delete("manual-unique.jpg");
    posts.delete(postId, userId);
    var deletion = trash.list(userId, null).items().getFirst();
    trash.purge("POST", postId, deletion.id(), userId);
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
    verify(storage).delete("manual-unique.jpg");
    verify(storage, never()).delete("manual-shared.jpg");
    assertThat(assets.selectById(shared.id)).isNotNull();
    assertThat(files.selectCount(null)).isZero();
  }

  @Test void confirmedPurgeKeepsFailedFilesInDurableRetryQueue() throws Exception {
    image("manual-retry.jpg", false);
    doThrow(new IOException("模拟文件删除失败")).doNothing().when(storage).delete("manual-retry.jpg");
    posts.delete(postId, userId);
    var deletion = trash.list(userId, null).items().getFirst();
    trash.purge("POST", postId, deletion.id(), userId);
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
    assertThat(files.selectById("manual-retry.jpg").attempts).isEqualTo(1);
    cleanup.retryFiles();
    assertThat(files.selectById("manual-retry.jpg")).isNull();
  }

  @Test void referencedPostRollsBackPurgeWithoutBlockingOtherExpiredRecords() throws Exception {
    image("blocked-cleanup.jpg", false);
    var game = new MemoryGame(); game.circleId = circleId; game.creatorId = userId;
    game.kind = "STORY_MATCH"; game.title = "引用测试"; game.prompt = "保留引用";
    game.revealAt = LocalDateTime.now(Clock.systemUTC()).plusDays(1); game.revision = 0L;
    game.createdAt = LocalDateTime.now(Clock.systemUTC()); game.updatedAt = game.createdAt; games.insert(game);
    var item = new MemoryGameItem(); item.gameId = game.id; item.position = 0; item.sourcePostId = postId;
    item.clue = "线索"; item.target = "对象"; item.answer = "答案"; item.story = "故事"; item.previewPercent = 100; gameItems.insert(item);
    posts.delete(postId, userId);
    var deletion = trash.list(userId, null).items().getFirst();
    var error = catchThrowableOfType(() -> trash.purge("POST", postId, deletion.id(), userId), cn.between.common.ApiException.class);
    assertThat(error.status.value()).isEqualTo(409);
    assertThat(deletions.selectById(deletion.id())).isNotNull();
    assertThat(files.selectCount(null)).isZero();
    var other = posts.create(userId, new PostInput("NOTE", "CIRCLE", circleId, "继续清理", "正文", null, "", "", "", List.of())).id();
    posts.delete(other, userId);
    deletions.update(null, new UpdateWrapper<RecordDeletion>().eq("author_id", userId)
        .set("purge_after", LocalDateTime.now(Clock.systemUTC()).minusSeconds(1)));
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    assertThat(deletions.postIncludingDeleted(postId)).isNotNull();
    assertThat(deletions.postIncludingDeleted(other)).isNull();
    verify(storage, never()).delete("blocked-cleanup.jpg");
    gameItems.deleteById(item.id);
    assertThat(cleanup.cleanupExpired()).isEqualTo(1);
    verify(storage).delete("blocked-cleanup.jpg");
  }

  @Test void editingPhotosCannotDeleteAFileStillReferencedByAnotherAsset() throws Exception {
    image("edit-shared.jpg", false);
    var shared = image("edit-shared.jpg", true);
    image("edit-unique.jpg", false);
    new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status ->
        posts.edit(postId, userId, new EditPostInput(0L, "测试记录", "移除照片", null, "", "", "", List.of())));
    verify(storage, never()).delete("edit-shared.jpg");
    verify(storage).delete("edit-unique.jpg");
    assertThat(assets.selectById(shared.id)).isNotNull();
  }
}
