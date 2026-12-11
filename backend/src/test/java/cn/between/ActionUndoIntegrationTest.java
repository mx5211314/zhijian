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
class ActionUndoIntegrationTest {
  @Autowired PostService posts;
  @Autowired RecordTrashService trash;
  @Autowired CircleService circles;
  @Autowired BookmarkFolderService folders;
  @Autowired AppUserMapper users;
  @Autowired PostMapper postRows;
  @Autowired CircleMapper circleRows;
  @Autowired CircleMemberMapper members;
  @Autowired RecordDeletionMapper deletions;
  @Autowired ContributionMapper contributions;
  @Autowired UserBlockMapper blocks;
  @Autowired MockMvc mvc;
  @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
  AppUser owner, friend, stranger;
  Long circleId, postId;

  @BeforeEach void setup() {
    owner = account(); friend = account(); stranger = account();
    circleId = circles.create(owner.id, "撤销测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    postId = posts.create(friend.id, new PostInput("MEMORY", "CIRCLE", circleId,
        "可撤销的记录", "原始正文", null, "", "", "", List.of())).id();
  }
  private AppUser account() {
    var user = new AppUser();
    user.username = "undo" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    user.displayName = "测试用户"; user.passwordHash = "test"; user.bio = ""; user.avatarColor = "sage";
    user.authVersion = 0L; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  private void expire(Long id) {
    deletions.update(null, new UpdateWrapper<RecordDeletion>().eq("id", id)
        .set("deleted_at", LocalDateTime.now(Clock.systemUTC()).minusSeconds(RecordTrashService.UNDO_SECONDS + 1)));
  }
  private void fails(org.assertj.core.api.ThrowableAssert.ThrowingCallable action, int status) {
    assertThat(catchThrowableOfType(action, ApiException.class).status.value()).isEqualTo(status);
  }

  @Test void receiptAndUndoEndpointsKeepOtherUsersOut() throws Exception {
    var response = mvc.perform(delete("/api/posts/" + postId).with(user(principal(friend))).with(csrf()))
        .andExpect(status().isOk()).andExpect(jsonPath("$.targetType").value("POST"))
        .andExpect(jsonPath("$.targetId").value(postId)).andExpect(jsonPath("$.undoUntil").exists()).andReturn();
    var deletion = deletions.selectOne(new QueryWrapper<RecordDeletion>().eq("post_id", postId));
    assertThat(response.getResponse().getContentAsString()).contains("deletionId");
    mvc.perform(post("/api/record-protection/deletions/" + deletion.id + "/undo")
        .with(user(principal(owner))).with(csrf())).andExpect(status().isNotFound());
    mvc.perform(post("/api/record-protection/deletions/" + deletion.id + "/undo")
        .with(user(principal(friend))).with(csrf())).andExpect(status().isOk());
    assertThat(posts.detail(postId, friend.id).post().body()).isEqualTo("原始正文");
    fails(() -> trash.undo(deletion.id, friend.id), 404);
  }

  @Test void managerCanUndoOwnRemovalButAuthorCannotRestoreManagementDeletion() {
    var receipt = posts.delete(postId, owner.id);
    fails(() -> trash.restore("POST", postId, friend.id), 400);
    fails(() -> trash.undo(receipt.deletionId(), friend.id), 404);
    trash.undo(receipt.deletionId(), owner.id);
    assertThat(posts.detail(postId, friend.id).post().author().id()).isEqualTo(friend.id);
  }

  @Test void expiredUndoAndOldReceiptCannotUndoLaterDeletion() {
    var first = posts.delete(postId, friend.id);
    trash.undo(first.deletionId(), friend.id);
    var second = posts.delete(postId, friend.id);
    fails(() -> trash.undo(first.deletionId(), friend.id), 404);
    expire(second.deletionId());
    fails(() -> trash.undo(second.deletionId(), friend.id), 400);
    trash.restore("POST", postId, friend.id);
    assertThat(postRows.selectById(postId)).isNotNull();
  }

  @Test void undoRechecksMembershipArchiveAndModeration() {
    var receipt = posts.delete(postId, friend.id);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    fails(() -> trash.undo(receipt.deletionId(), friend.id), 400);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ACTIVE"));
    jdbc.update("UPDATE post SET moderation_hidden = TRUE WHERE id = ?", postId);
    fails(() -> trash.undo(receipt.deletionId(), friend.id), 400);
    jdbc.update("UPDATE post SET moderation_hidden = FALSE WHERE id = ?", postId);
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    fails(() -> trash.undo(receipt.deletionId(), friend.id), 404);
  }

  @Test void undoHonorsBlocksAndHiddenContributions() {
    var addition = posts.contribute(postId, friend.id, "待撤销补充", List.of()).contributions().getFirst();
    var receipt = posts.deleteContribution(postId, addition.id(), owner.id);
    jdbc.update("UPDATE contribution SET moderation_hidden = TRUE WHERE id = ?", addition.id());
    fails(() -> trash.undo(receipt.deletionId(), owner.id), 400);
    jdbc.update("UPDATE contribution SET moderation_hidden = FALSE WHERE id = ?", addition.id());
    var block = new UserBlock();
    block.userId = friend.id; block.blockedUserId = owner.id; block.createdAt = LocalDateTime.now(Clock.systemUTC());
    blocks.insert(block);
    fails(() -> trash.undo(receipt.deletionId(), owner.id), 404);
  }

  @Test void managerLosingOwnershipCannotUndoAndExpiredManagerDeletionStaysProtected() {
    var receipt = posts.delete(postId, owner.id);
    circles.transferOwner(circleId, friend.id, owner.id, "管理交接");
    fails(() -> trash.undo(receipt.deletionId(), owner.id), 403);
    expire(receipt.deletionId());
    fails(() -> trash.undo(receipt.deletionId(), owner.id), 400);
    fails(() -> trash.restore("POST", postId, friend.id), 400);
  }

  @Test void contributionUndoRequiresParentAndPreservesOtherContributions() {
    var first = posts.contribute(postId, friend.id, "我的补充", List.of()).contributions().getFirst();
    posts.contribute(postId, owner.id, "其他人的补充", List.of());
    var receipt = posts.deleteContribution(postId, first.id(), friend.id);
    var parent = posts.delete(postId, friend.id);
    fails(() -> trash.undo(receipt.deletionId(), friend.id), 400);
    trash.undo(parent.deletionId(), friend.id);
    trash.undo(receipt.deletionId(), friend.id);
    assertThat(posts.detail(postId, friend.id).contributions()).hasSize(2);
    assertThat(contributions.selectById(first.id()).body).isEqualTo("我的补充");
  }

  @Test void bookmarkRestoreIsAtomicAndKeepsLatestFolder() {
    var first = folders.create(friend.id, "原收藏夹");
    var second = folders.create(friend.id, "新的收藏夹");
    posts.bookmark(postId, friend.id, true);
    posts.moveBookmark(postId, friend.id, first.id());
    posts.bookmark(postId, friend.id, false);
    assertThat(posts.restoreBookmark(postId, friend.id, first.id()).bookmarkFolderId()).isEqualTo(first.id());
    posts.moveBookmark(postId, friend.id, second.id());
    assertThat(posts.restoreBookmark(postId, friend.id, first.id()).bookmarkFolderId()).isEqualTo(second.id());
  }

  @Test void missingOrForeignBookmarkFolderFallsBackWithoutLeakingAndLostMembershipFails() throws Exception {
    var folder = folders.create(owner.id, "别人的收藏夹");
    mvc.perform(post("/api/posts/" + postId + "/bookmark/restore").with(user(principal(friend)))
        .with(csrf()).contentType("application/json").content("{\"folderId\":" + folder.id() + "}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.bookmarked").value(true))
        .andExpect(jsonPath("$.bookmarkFolderId").doesNotExist());
    posts.bookmark(postId, friend.id, false);
    var deletedFolder = folders.create(friend.id, "即将删除");
    folders.delete(deletedFolder.id(), friend.id);
    assertThat(posts.restoreBookmark(postId, friend.id, deletedFolder.id()).bookmarkFolderId()).isNull();
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    fails(() -> posts.restoreBookmark(postId, friend.id, null), 404);
    fails(() -> posts.restoreBookmark(postId, stranger.id, null), 404);
  }
}
