package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.persistence.*;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
class NotificationNavigationIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;
  @Autowired CommentEntryMapper comments;
  @Autowired NotificationEntryMapper notifications;
  @Autowired UserBlockMapper blocks;
  private AppUser owner, friend, stranger;
  private Long circleId, postId;
  private NotificationEntry notification;

  @BeforeEach
  void setup() {
    owner = account("记录作者"); friend = account("评论者"); stranger = account("圈外人");
    circleId = circles.create(owner.id, "通知定位验收", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    postId = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "目标记录", "正文", null, "", "", "", List.of())).id();
    posts.comment(postId, friend.id, "需要定位的评论");
    notification = notifications.visibleForUser(owner.id).getFirst();
  }

  private AppUser account(String name) {
    var row = new AppUser();
    row.username = "notice_nav_" + System.nanoTime();
    row.displayName = name; row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row); return row;
  }

  private MemberPrincipal principal(AppUser row) { return new MemberPrincipal(row.id, row.username, "", 0L); }
  private String url() { return "/api/notifications/" + notification.id; }

  @Test
  void resolvingAndReadingContentDoesNotMarkNotificationRead() throws Exception {
    mvc.perform(get(url()).with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(notification.id))
      .andExpect(jsonPath("$.postId").value(postId)).andExpect(jsonPath("$.targetType").value("COMMENT"))
      .andExpect(jsonPath("$.activityId").value(notification.activityId)).andExpect(jsonPath("$.read").value(false));
    mvc.perform(get("/api/posts/" + postId).with(user(principal(owner)))).andExpect(status().isOk());
    assertThat(notifications.selectById(notification.id).readAt).isNull();
    mvc.perform(put(url() + "/read").with(user(principal(owner))).with(csrf())).andExpect(status().isOk());
    var readAt = notifications.selectById(notification.id).readAt;
    assertThat(readAt).isNotNull();
    mvc.perform(put(url() + "/read").with(user(principal(owner))).with(csrf())).andExpect(status().isOk());
    assertThat(notifications.selectById(notification.id).readAt).isEqualTo(readAt);
  }

  @Test
  void notificationResolutionRequiresAuthenticatedRecipient() throws Exception {
    mvc.perform(get(url())).andExpect(status().isUnauthorized());
    mvc.perform(get(url()).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(get(url()).with(user(principal(stranger)))).andExpect(status().isNotFound());
    assertThat(notifications.selectById(notification.id).readAt).isNull();
  }

  @Test
  void leavingCircleInvalidatesExistingLinkAndReadConfirmation() throws Exception {
    posts.comment(postId, owner.id, "收到评论者的回复通知", notification.activityId, List.of());
    var replyNotice = notifications.visibleForUser(friend.id).getFirst();
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    var path = "/api/notifications/" + replyNotice.id;
    mvc.perform(get(path).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(put(path + "/read").with(user(principal(friend))).with(csrf())).andExpect(status().isNotFound());
  }

  @Test
  void hiddenCommentCannotBeResolvedOrMarkedRead() throws Exception {
    var comment = comments.selectById(notification.activityId); comment.moderationHidden = true; comments.updateById(comment);
    assertInaccessible();
  }

  @Test
  void deletedCommentCannotBeResolvedOrMarkedRead() throws Exception {
    comments.deleteById(notification.activityId);
    assertInaccessible();
  }

  @Test
  void hiddenAndDeletedPostCannotBeResolvedOrMarkedRead() throws Exception {
    var post = postRows.selectById(postId); post.moderationHidden = true; postRows.updateById(post);
    assertInaccessible();
    post.moderationHidden = false; postRows.updateById(post);
    postRows.deleteById(postId);
    assertInaccessible();
  }

  @Test
  void blockedActorCannotBeResolvedOrMarkedRead() throws Exception {
    var block = new UserBlock(); block.userId = owner.id; block.blockedUserId = friend.id;
    block.createdAt = LocalDateTime.now(Clock.systemUTC()); blocks.insert(block);
    assertInaccessible();
  }

  private void assertInaccessible() throws Exception {
    mvc.perform(get(url()).with(user(principal(owner)))).andExpect(status().isNotFound());
    mvc.perform(put(url() + "/read").with(user(principal(owner))).with(csrf())).andExpect(status().isNotFound());
    assertThat(notifications.selectById(notification.id).readAt).isNull();
  }
}
