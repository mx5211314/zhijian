package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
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
class ProfileNotificationIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleService circles;

  @Autowired
  PostService posts;

  @Autowired
  NotificationEntryMapper notifications;

  private AppUser owner, friend, stranger;
  private Long circleId;

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    stranger = account("stranger");
    circleId = circles.create(owner.id, "通知边界", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  private AppUser account(String name) {
    var row = new AppUser();
    row.username = "profile_notice_" + System.nanoTime();
    row.displayName = name;
    row.passwordHash = "test";
    row.bio = "";
    row.avatarColor = "sage";
    row.authVersion = 0L;
    row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row);
    return row;
  }

  private MemberPrincipal principal(AppUser row) {
    return new MemberPrincipal(row.id, row.username, "", 0L);
  }

  private long post(AppUser row, Long circle, String kind) {
    return posts
      .create(
        row.id,
        new PostInput(
          kind,
          circle == null ? "SELF" : "CIRCLE",
          circle,
          "一条记录",
          "正文",
          null,
          "",
          "",
          "",
          List.of()
        )
      )
      .id();
  }

  @Test
  void personalCountsOnlyIncludeOwnReadableRecordsAndDropAfterLeavingCircle()
    throws Exception {
    post(owner, null, "NOTE");
    post(owner, circleId, "MEMORY");
    post(friend, circleId, "MEMORY");
    post(stranger, null, "NOTE");
    mvc
      .perform(get("/api/profile/summary").with(user(principal(owner))))
      .andExpect(jsonPath("$.total").value(2))
      .andExpect(jsonPath("$.memories").value(1))
      .andExpect(jsonPath("$.privateCount").value(1));
    mvc
      .perform(get("/api/profile/summary").with(user(principal(friend))))
      .andExpect(jsonPath("$.total").value(1));
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc
      .perform(get("/api/profile/summary").with(user(principal(friend))))
      .andExpect(jsonPath("$.total").value(0));
    mvc
      .perform(get("/api/profile/summary"))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void readOneOnlyMarksOwnCurrentVisibleInteraction() throws Exception {
    long id = post(owner, circleId, "MEMORY");
    posts.comment(id, friend.id, "第一条评论");
    posts.comment(id, friend.id, "第二条评论");
    var list = notifications.visibleForUser(owner.id);
    assertThat(list).hasSize(2);
    long first = list.getFirst().id;
    mvc
      .perform(
        put("/api/notifications/" + first + "/read")
          .with(user(principal(stranger)))
          .with(csrf())
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        put("/api/notifications/" + first + "/read")
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    assertThat(notifications.selectById(first).readAt).isNotNull();
    assertThat(notifications.selectById(list.getLast().id).readAt).isNull();
  }

  @Test
  void readBatchOnlyMarksLoadedIdsAndHiddenScopeCannotBeRead()
    throws Exception {
    long id = post(friend, circleId, "MEMORY");
    posts.comment(id, owner.id, "看到了");
    var row = notifications.visibleForUser(friend.id).getFirst();
    mvc
      .perform(
        put("/api/notifications/read")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"ids\":[]}")
      )
      .andExpect(status().isOk());
    assertThat(notifications.selectById(row.id).readAt).isNull();
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc
      .perform(
        put("/api/notifications/" + row.id + "/read")
          .with(user(principal(friend)))
          .with(csrf())
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        put("/api/notifications/read")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"ids\":[" + row.id + "]}")
      )
      .andExpect(status().isOk());
    assertThat(notifications.selectById(row.id).readAt).isNull();
  }
}
