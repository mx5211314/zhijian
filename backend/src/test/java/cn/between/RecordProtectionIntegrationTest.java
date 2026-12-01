package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class RecordProtectionIntegrationTest {
  @Autowired PostService posts;
  @Autowired RecordTrashService trash;
  @Autowired RecordHistoryService history;
  @Autowired RecordDeletionMapper deletions;
  @Autowired RecordRevisionMapper revisions;
  @Autowired PostMapper postRows;
  @Autowired ContributionMapper additions;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired CircleMapper circleRows;
  @Autowired CircleMemberMapper members;
  @Autowired MediaAssetMapper assets;
  @Autowired MediaService media;
  @Autowired CirclePhotoService photos;
  @Autowired BookmarkMapper bookmarks;
  @Autowired UserBlockMapper blocks;
  @Autowired NotificationEntryMapper notifications;
  @Autowired cn.between.publication.PublicationService publications;
  @Autowired PinService pins;
  @Autowired MockMvc mvc;
  AppUser owner, friend, outsider;
  Long circleId, postId;

  @BeforeEach void setup() {
    owner = account("发起人"); friend = account("参与者"); outsider = account("圈外人");
    circleId = circles.create(owner.id, "保护测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    postId = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId,
        "旧标题", "第一段文字", LocalDate.of(2026, 1, 2), "冬天", "海边", "", List.of())).id();
  }
  private AppUser account(String name) {
    var row = new AppUser();
    row.username = "protection" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    row.displayName = name; row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row); return row;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  private void edit(long revision, String body) {
    posts.edit(postId, owner.id, new EditPostInput(revision, "新标题", body, null, "", "", "", List.of()));
  }
  private MediaAsset image(Long ownerId, Long additionId) {
    var row = new MediaAsset();
    row.id = UUID.randomUUID().toString(); row.ownerId = ownerId; row.postId = postId;
    row.contributionId = additionId; row.storageKey = row.id + ".jpg"; row.contentType = "image/jpeg";
    row.width = 1; row.height = 1; row.fileSize = 10L; row.createdAt = LocalDateTime.now(Clock.systemUTC());
    assets.insert(row); return row;
  }
  private ApiException failure(org.assertj.core.api.ThrowableAssert.ThrowingCallable action) {
    return catchThrowableOfType(action, ApiException.class);
  }

  @Test void deleteHidesEveryReadAndRestoreKeepsScopeAndInteractions() throws Exception {
    var addition = posts.contribute(postId, friend.id, "朋友的那一段", List.of()).contributions().getFirst();
    var photo = image(owner.id, null);
    posts.comment(postId, friend.id, "留言");
    posts.bookmark(postId, owner.id, true);
    posts.delete(postId, owner.id);
    assertThat(postRows.selectById(postId)).isNull();
    assertThat(deletions.postIncludingDeleted(postId).deleted).isTrue();
    assertThat(posts.feed(friend.id, circleId, null, null, null, null, false).items()).isEmpty();
    assertThat(photos.list(circleId, friend.id, null).items()).isEmpty();
    assertThat(notifications.visibleForUser(owner.id)).isEmpty();
    assertThat(failure(() -> media.readable(photo.id, friend.id)).status.value()).isEqualTo(404);
    assertThat(failure(() -> history.list(postId, friend.id, null)).status.value()).isEqualTo(404);
    mvc.perform(get("/api/posts/" + postId).with(user(principal(owner)))).andExpect(status().isNotFound());
    var item = trash.list(owner.id, null).items().getFirst();
    assertThat(item.canRestore()).isTrue();
    assertThat(item.canPurge()).isTrue();
    assertThat(item.purgeAfter()).isEqualTo(item.deletedAt().plusDays(30));
    assertThat(item.reason()).isEqualTo("AUTHOR");
    assertThat(item.remainingSeconds()).isBetween(2591900L, 2592000L);
    assertThat(trash.list(friend.id, null).items()).isEmpty();
    assertThat(failure(() -> trash.restore("POST", postId, friend.id)).status.value()).isEqualTo(404);
    trash.restore("POST", postId, owner.id);
    var restored = posts.detail(postId, owner.id);
    assertThat(restored.post().visibility()).isEqualTo("CIRCLE");
    assertThat(restored.post().images()).hasSize(1);
    assertThat(restored.comments()).hasSize(1);
    assertThat(restored.contributions()).extracting(c -> c.id()).contains(addition.id());
    assertThat(restored.post().bookmarked()).isTrue();
    assertThat(trash.list(owner.id, null).items()).isEmpty();
  }

  @Test void managementDeletionCannotBeRestoredByAuthorOrManager() {
    var id = posts.create(friend.id, new PostInput("NOTE", "CIRCLE", circleId, "", "朋友的内容", null, "", "", "", List.of())).id();
    posts.delete(id, owner.id);
    var item = trash.list(friend.id, null).items().getFirst();
    assertThat(item.reason()).isEqualTo("MANAGER");
    assertThat(item.canRestore()).isFalse();
    assertThat(item.canPurge()).isFalse();
    assertThat(failure(() -> trash.restore("POST", id, friend.id)).getMessage()).contains("管理删除");
    assertThat(failure(() -> trash.restore("POST", id, owner.id)).status.value()).isEqualTo(404);
  }

  @Test void restoringChecksMembershipAndArchiveAgain() {
    posts.delete(postId, owner.id);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    assertThat(trash.list(owner.id, null).items().getFirst().canRestore()).isFalse();
    assertThat(failure(() -> trash.restore("POST", postId, owner.id)).getMessage()).contains("归档");
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ACTIVE"));
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", owner.id));
    assertThat(trash.list(owner.id, null).items()).isEmpty();
    assertThat(failure(() -> trash.restore("POST", postId, owner.id)).status.value()).isEqualTo(404);
  }

  @Test void moderationCannotBeClearedThroughTrashOrHistory() {
    edit(0, "更新后的文字");
    var old = history.list(postId, owner.id, null).items().stream().filter(r -> r.revision() == 0).findFirst().orElseThrow();
    postRows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("moderation_hidden", true));
    assertThat(failure(() -> history.restore(postId, old.id(), owner.id, 1)).status.value()).isEqualTo(404);
    posts.delete(postId, owner.id);
    assertThat(trash.list(owner.id, null).items()).isEmpty();
    assertThat(failure(() -> trash.restore("POST", postId, owner.id)).getMessage()).contains("审核隐藏");
  }

  @Test void duplicateDeleteDoesNotExtendDeadlineAndExpiredCannotRestore() {
    posts.delete(postId, owner.id);
    var d = deletions.selectOne(new QueryWrapper<RecordDeletion>().eq("post_id", postId));
    assertThat(failure(() -> posts.delete(postId, owner.id)).status.value()).isEqualTo(404);
    assertThat(deletions.selectById(d.id).purgeAfter).isEqualTo(d.purgeAfter);
    deletions.update(null, new UpdateWrapper<RecordDeletion>().eq("id", d.id).set("purge_after", LocalDateTime.now(Clock.systemUTC()).minusSeconds(1)));
    assertThat(trash.list(owner.id, null).items()).isEmpty();
    assertThat(failure(() -> trash.restore("POST", postId, owner.id)).getMessage()).contains("期限");
  }

  @Test void contributionRestoresOnlyAfterParentAndCannotRestoreHiddenAddition() {
    var addition = posts.contribute(postId, friend.id, "我的补充", List.of()).contributions().getFirst();
    var photo = image(friend.id, addition.id());
    posts.deleteContribution(postId, addition.id(), friend.id);
    assertThat(posts.detail(postId, friend.id).contributions()).isEmpty();
    assertThat(failure(() -> media.readable(photo.id, friend.id)).status.value()).isEqualTo(404);
    posts.delete(postId, owner.id);
    assertThat(trash.list(friend.id, null).items().getFirst().restoreBlockedReason()).contains("先恢复所属记录");
    assertThat(failure(() -> trash.restore("CONTRIBUTION", addition.id(), friend.id)).getMessage()).contains("先恢复");
    trash.restore("POST", postId, owner.id);
    trash.restore("CONTRIBUTION", addition.id(), friend.id);
    assertThat(posts.detail(postId, friend.id).contributions()).hasSize(1);
    assertThat(media.readable(photo.id, friend.id)).isNotNull();
  }

  @Test void historyShowsEachAuthorAndRestoresTextWithoutReplacingImagesOrOtherAuthor() {
    var addition = posts.contribute(postId, friend.id, "朋友旧文字", List.of()).contributions().getFirst();
    posts.editContribution(postId, addition.id(), friend.id, "朋友新文字", 0L, List.of());
    edit(0, "我的新文字");
    var photo = image(owner.id, null);
    var page = history.list(postId, owner.id, null);
    assertThat(page.items()).hasSize(4);
    assertThat(page.items()).extracting(r -> r.author().displayName()).contains("发起人", "参与者");
    var edited = page.items().stream().filter(r -> r.targetType().equals("POST") && r.revision() == 1).findFirst().orElseThrow();
    assertThat(edited.before().body()).isEqualTo("第一段文字");
    assertThat(edited.after().body()).isEqualTo("我的新文字");
    var old = page.items().stream().filter(r -> r.targetType().equals("POST") && r.revision() == 0).findFirst().orElseThrow();
    assertThat(failure(() -> history.restore(postId, old.id(), friend.id, 1)).status.value()).isEqualTo(403);
    assertThat(failure(() -> history.restore(postId, old.id(), owner.id, 0)).status.value()).isEqualTo(409);
    history.restore(postId, old.id(), owner.id, 1);
    var result = posts.detail(postId, owner.id);
    assertThat(result.post().body()).isEqualTo("第一段文字");
    assertThat(result.post().title()).isEqualTo("旧标题");
    assertThat(result.post().revision()).isEqualTo(2L);
    assertThat(result.post().occurredOn()).isEqualTo(LocalDate.of(2026, 1, 2));
    assertThat(result.post().images()).extracting(i -> i.id()).contains(photo.id);
    assertThat(result.contributions().getFirst().body()).isEqualTo("朋友新文字");
    assertThat(history.list(postId, owner.id, null).items().getFirst().changeKind()).isEqualTo("RESTORE");
  }

  @Test void participantRestoresOwnVersionAndHiddenBlockedDeletedViewsStayPrivate() {
    var addition = posts.contribute(postId, friend.id, "朋友旧文字", List.of()).contributions().getFirst();
    posts.editContribution(postId, addition.id(), friend.id, "朋友新文字", 0L, List.of());
    var old = history.list(postId, friend.id, null).items().stream().filter(r -> r.targetType().equals("CONTRIBUTION") && r.revision() == 0).findFirst().orElseThrow();
    history.restore(postId, old.id(), friend.id, 1);
    assertThat(additions.selectById(addition.id()).body).isEqualTo("朋友旧文字");
    var block = new UserBlock(); block.userId = owner.id; block.blockedUserId = friend.id; block.createdAt = LocalDateTime.now(Clock.systemUTC()); blocks.insert(block);
    assertThat(history.list(postId, owner.id, null).items()).noneMatch(r -> r.author().id().equals(friend.id));
    assertThat(failure(() -> history.list(postId, friend.id, null)).status.value()).isEqualTo(404);
    blocks.deleteById(block.id);
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("moderation_hidden", true));
    assertThat(history.list(postId, owner.id, null).items()).noneMatch(r -> r.targetType().equals("CONTRIBUTION"));
    assertThat(failure(() -> history.restore(postId, old.id(), friend.id, 2)).status.value()).isEqualTo(404);
  }

  @Test void cursorPageFiltersBeforeLimitAndApiRejectsInvalidRestore() throws Exception {
    for (int i = 0; i < 23; i++) edit(i, "版本" + i);
    var first = history.list(postId, owner.id, null);
    var next = history.list(postId, owner.id, first.nextCursor());
    assertThat(first.items()).hasSize(20); assertThat(next.items()).hasSize(4);
    assertThat(first.items()).extracting(r -> r.id()).doesNotContainAnyElementsOf(next.items().stream().map(r -> r.id()).toList());
    assertThat(failure(() -> history.list(postId, outsider.id, null)).status.value()).isEqualTo(404);
    mvc.perform(post("/api/posts/" + postId + "/history/1/restore").with(user(principal(owner))).with(csrf())
        .contentType("application/json").content("{\"revision\":-1}")).andExpect(status().isBadRequest());
    mvc.perform(get("/api/record-protection/trash")).andExpect(status().isUnauthorized());
  }

  @Test void recoveringDeletedPostNeverReactivatesItsOldPublicLink() {
    var note = posts.create(owner.id, new PostInput("NOTE", "SELF", null,
        "独立日常", "分享后删除再找回", null, "", "", "", List.of()));
    var published = publications.publish(note.id(), owner.id, note.revision(), true,
        new cn.between.publication.PublicationService.Options(false, false, false));
    var token = published.path().substring("/share/".length());
    assertThat(publications.findPublic(token, null)).isNotNull();
    posts.delete(note.id(), owner.id);
    assertThat(publications.findPublic(token, null)).isNull();
    trash.restore("POST", note.id(), owner.id);
    assertThat(publications.findPublic(token, null)).isNull();
    assertThat(publications.status(note.id(), owner.id).active()).isFalse();
    assertThat(posts.detail(note.id(), owner.id).post().visibility()).isEqualTo("SELF");
  }

  @Test void restoringDeletedPinnedRecordKeepsTheCurrentPinLimit() {
    pins.toggle(postId, owner.id, true);
    posts.delete(postId, owner.id);
    for (int i = 0; i < 10; i++) {
      var note = posts.create(owner.id, new PostInput("NOTE", "CIRCLE", circleId,
          "新的置顶" + i, "保留当前圈子的置顶列表", null, "", "", "", List.of()));
      pins.toggle(note.id(), owner.id, true);
    }
    trash.restore("POST", postId, owner.id);
    assertThat(pins.list(circleId, owner.id)).hasSize(10)
        .noneMatch(p -> p.id().equals(postId));
    assertThat(posts.detail(postId, owner.id).post().id()).isEqualTo(postId);
  }

  @Test void legacyNotificationWithoutActivityNeverExposesStoredDeletedText() {
    var removed = posts.contribute(postId, friend.id, "已经删除的补充正文", List.of())
        .contributions().getFirst();
    posts.contribute(postId, friend.id, "仍可见的另一段补充", List.of());
    posts.deleteContribution(postId, removed.id(), friend.id);
    // 旧版通知没有具体补充编号，同一作者仍有其他可见补充时也不能回显缓存正文。
    var legacy = new NotificationEntry();
    legacy.userId = owner.id; legacy.actorId = friend.id; legacy.postId = postId;
    legacy.kind = "CONTRIBUTION"; legacy.targetType = "CONTRIBUTION";
    legacy.body = "已经删除的补充正文";
    legacy.createdAt = LocalDateTime.now(Clock.systemUTC()); notifications.insert(legacy);
    assertThat(notifications.visibleForUser(owner.id)).filteredOn(n -> n.id.equals(legacy.id))
        .singleElement().satisfies(n -> assertThat(n.body).isEmpty());
    assertThat(notifications.visibleForUser(owner.id))
        .noneMatch(n -> "已经删除的补充正文".equals(n.body));
  }

  @Test void permanentDeletionRequiresExplicitConfirmationAuthenticationAndCsrf() throws Exception {
    posts.delete(postId, owner.id);
    var deletion = trash.list(owner.id, null).items().getFirst();
    var path = "/api/record-protection/trash/POST/" + postId + "/purge";
    var accepted = "{\"deletionId\":" + deletion.id() + ",\"confirm\":true}";
    mvc.perform(post(path).with(csrf()).contentType("application/json").content(accepted))
        .andExpect(status().isUnauthorized());
    mvc.perform(post(path).with(user(principal(owner))).contentType("application/json").content(accepted))
        .andExpect(status().isForbidden());
    for (var invalid : List.of("{}", "{\"confirm\":true}", "{\"deletionId\":" + deletion.id() + "}",
        "{\"deletionId\":" + deletion.id() + ",\"confirm\":false}", "{\"deletionId\":0,\"confirm\":true}")) {
      mvc.perform(post(path).with(user(principal(owner))).with(csrf())
          .contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
    }
    assertThat(deletions.postIncludingDeleted(postId)).isNotNull();
    mvc.perform(post(path).with(user(principal(owner))).with(csrf()).contentType("application/json").content(accepted))
        .andExpect(status().isOk());
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
    assertThat(deletions.selectById(deletion.id())).isNull();
    assertThat(failure(() -> trash.restore("POST", postId, owner.id)).status.value()).isEqualTo(404);
  }

  @Test void permanentDeletionCannotTargetAnotherAuthorManagerDeletionOrHiddenContent() {
    var otherId = posts.create(friend.id, new PostInput("NOTE", "CIRCLE", circleId, "", "朋友内容", null, "", "", "", List.of())).id();
    posts.delete(otherId, friend.id);
    var other = trash.list(friend.id, null).items().getFirst();
    assertThat(failure(() -> trash.purge("POST", otherId, other.id(), owner.id)).status.value()).isEqualTo(404);
    assertThat(failure(() -> trash.purge("POST", otherId, other.id(), outsider.id)).status.value()).isEqualTo(404);
    postRows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("moderation_hidden", true));
    posts.delete(postId, owner.id);
    var deletion = deletions.selectOne(new QueryWrapper<RecordDeletion>().eq("post_id", postId));
    assertThat(failure(() -> trash.purge("POST", postId, deletion.id, owner.id)).getMessage()).contains("审核隐藏");
    trash.restore("POST", otherId, friend.id);
    posts.delete(otherId, owner.id);
    var managed = trash.list(friend.id, null).items().getFirst();
    assertThat(failure(() -> trash.purge("POST", otherId, managed.id(), friend.id)).getMessage()).contains("管理删除");
    assertThat(deletions.postIncludingDeleted(otherId)).isNotNull();
  }

  @Test void permanentDeletionRejectsStaleDeletionIdAndLostMembershipButAllowsArchive() {
    posts.delete(postId, owner.id);
    var old = trash.list(owner.id, null).items().getFirst();
    trash.restore("POST", postId, owner.id);
    posts.delete(postId, owner.id);
    var current = trash.list(owner.id, null).items().getFirst();
    assertThat(failure(() -> trash.purge("POST", postId, old.id(), owner.id)).status.value()).isEqualTo(409);
    assertThat(deletions.selectById(current.id())).isNotNull();
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", owner.id));
    assertThat(failure(() -> trash.purge("POST", postId, current.id(), owner.id)).status.value()).isEqualTo(404);
    circles.addMember(circleId, owner.id, "OWNER");
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    var archived = trash.list(owner.id, null).items().getFirst();
    assertThat(archived.canRestore()).isFalse();
    assertThat(archived.canPurge()).isTrue();
    trash.purge("POST", postId, current.id(), owner.id);
    assertThat(deletions.postIncludingDeleted(postId)).isNull();
  }

  @Test void permanentContributionDeletionKeepsParentAndOtherContributions() {
    var first = posts.contribute(postId, friend.id, "删除这段", List.of()).contributions().getFirst();
    posts.contribute(postId, friend.id, "保留这段", List.of());
    posts.deleteContribution(postId, first.id(), friend.id);
    var deletion = trash.list(friend.id, null).items().getFirst();
    assertThat(failure(() -> trash.purge("INVALID", first.id(), deletion.id(), friend.id)).status.value()).isEqualTo(404);
    trash.purge("CONTRIBUTION", first.id(), deletion.id(), friend.id);
    assertThat(deletions.contributionIncludingDeleted(first.id())).isNull();
    assertThat(posts.detail(postId, friend.id).contributions()).singleElement()
        .satisfies(c -> assertThat(c.body()).isEqualTo("保留这段"));
  }
}
