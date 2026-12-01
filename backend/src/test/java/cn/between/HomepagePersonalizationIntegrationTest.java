package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.domain.Post;
import cn.between.homepage.HomepageContracts;
import cn.between.homepage.HomepagePreferenceService;
import cn.between.homepage.HomepageRecentService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.HomepageRecentVisitMapper;
import cn.between.persistence.PostMapper;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class HomepagePersonalizationIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;
  @Autowired HomepagePreferenceService preferences;
  @Autowired HomepageRecentService recent;
  @Autowired HomepageRecentVisitMapper visits;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate jdbc;
  AppUser owner, friend, outsider;
  Long circleId;

  @BeforeEach
  void setup() {
    owner = account("首页圈主"); friend = account("首页朋友"); outsider = account("首页非成员");
    circleId = circles.create(owner.id, "首页测试圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void defaultsExplicitlyIncludeNullCircleAndEachAccountHasIndependentPreferences() throws Exception {
    var result = mvc.perform(get("/api/homepage/preferences").with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.favoriteCircleIds").isEmpty())
      .andExpect(jsonPath("$.kind").value("ALL")).andExpect(jsonPath("$.density").value("COMPACT"))
      .andReturn();
    var response = json.readTree(result.getResponse().getContentAsByteArray());
    assertThat(response.has("circleId")).isTrue();
    assertThat(response.get("circleId").isNull()).isTrue();
    preferences.update(friend.id, input(List.of(circleId), circleId, "MEMORY", "LARGE"));
    assertThat(preferences.get(friend.id).favoriteCircleIds()).containsExactly(circleId);
    assertThat(preferences.get(owner.id).favoriteCircleIds()).isEmpty();
    assertThat(preferences.get(owner.id).density()).isEqualTo("COMPACT");
  }

  @Test
  void savingAllCirclesReallyClearsTheStoredCircleAndFavorites() throws Exception {
    preferences.update(friend.id, input(List.of(circleId), circleId, "PHOTOS", "LARGE"));
    mvc.perform(put("/api/homepage/preferences").with(user(principal(friend))).with(csrf())
      .contentType("application/json").content(json.writeValueAsString(input(List.of(), null, "ALL", "COMPACT"))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.kind").value("ALL"));
    assertThat(preferences.get(friend.id)).isEqualTo(new HomepageContracts.Preferences(List.of(), null, "ALL", "COMPACT"));
    assertThat(jdbc.queryForObject("SELECT circle_id FROM homepage_preference WHERE user_id = ?", Long.class, friend.id)).isNull();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM homepage_preference WHERE user_id = ?", Integer.class, friend.id)).isEqualTo(1);
  }

  @Test
  void preferencesRejectForeignCirclesDuplicatesInvalidEnumsAndNullElements() throws Exception {
    for (var value : List.of(
      input(List.of(circleId), null, "ALL", "COMPACT"), input(List.of(), circleId, "ALL", "COMPACT")
    )) {
      mvc.perform(put("/api/homepage/preferences").with(user(principal(outsider))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(value))).andExpect(status().isNotFound());
    }
    for (var value : List.of(
      input(List.of(circleId, circleId), null, "ALL", "COMPACT"),
      input(List.of(), null, "unknown", "COMPACT"), input(List.of(), null, "ALL", "unknown"),
      input(List.of(), null, null, "COMPACT"), input(List.of(), null, "ALL", null),
      input(java.util.Collections.singletonList(null), null, "ALL", "COMPACT"),
      input(java.util.Collections.nCopies(101, circleId), null, "ALL", "COMPACT")
    )) {
      mvc.perform(put("/api/homepage/preferences").with(user(principal(friend))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(value))).andExpect(status().isBadRequest());
    }
    assertThat(preferences.get(friend.id).favoriteCircleIds()).isEmpty();
  }

  @Test
  void clientCannotChooseAnotherAccountForPreferencesOrRecentHistory() throws Exception {
    var payload = new HashMap<String, Object>(Map.of("favoriteCircleIds", List.of(circleId), "circleId", circleId, "kind", "NOTE", "density", "LARGE"));
    payload.put("userId", owner.id);
    mvc.perform(put("/api/homepage/preferences").with(user(principal(friend))).with(csrf())
      .contentType("application/json").content(json.writeValueAsString(payload))).andExpect(status().isOk());
    assertThat(preferences.get(owner.id).favoriteCircleIds()).isEmpty();
    assertThat(preferences.get(friend.id).kind()).isEqualTo("NOTE");
    Long postId = story(owner, "CIRCLE", "账号隔离");
    recent.record(owner.id, postId);
    mvc.perform(get("/api/homepage/recent").param("userId", owner.id.toString()).with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(content().json("[]"));
  }

  @Test
  void endpointsRequireLoginAndWritesRequireCsrf() throws Exception {
    for (String path : List.of("/api/homepage/preferences", "/api/homepage/recent")) {
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
    }
    mvc.perform(put("/api/homepage/preferences").with(user(principal(friend)))
      .contentType("application/json").content(json.writeValueAsString(input(List.of(), null, "ALL", "COMPACT"))))
      .andExpect(status().isForbidden());
    mvc.perform(put("/api/homepage/recent/1").with(user(principal(friend)))).andExpect(status().isForbidden());
  }

  @Test
  void removedMembershipClearsCirclePreferencesAndPreventsRecentReadsAndWrites() throws Exception {
    var postId = story(owner, "CIRCLE", "退圈后的记录");
    preferences.update(friend.id, input(List.of(circleId), circleId, "ALL", "COMPACT"));
    recent.record(friend.id, postId);
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    assertThat(preferences.get(friend.id).circleId()).isNull();
    assertThat(preferences.get(friend.id).favoriteCircleIds()).isEmpty();
    mvc.perform(get("/api/homepage/recent").with(user(principal(friend)))).andExpect(status().isOk()).andExpect(content().json("[]"));
    mvc.perform(put("/api/homepage/recent/" + postId).with(user(principal(friend))).with(csrf())).andExpect(status().isNotFound());
    assertThat(visits.recent(friend.id, 40)).isEmpty();
  }

  @Test
  void unauthorizedAndPrivateRecordsAreNeverWrittenToHistory() throws Exception {
    for (Long postId : List.of(story(owner, "CIRCLE", "圈内记录"), story(owner, "SELF", "私密记录"), Long.MAX_VALUE)) {
      mvc.perform(put("/api/homepage/recent/" + postId).with(user(principal(outsider))).with(csrf())).andExpect(status().isNotFound());
    }
    assertThat(visits.recent(outsider.id, 40)).isEmpty();
    var ownPrivate = story(friend, "SELF", "自己的私密记录");
    recent.record(friend.id, ownPrivate);
    assertThat(recent.list(friend.id)).extracting(HomepageContracts.RecentPost::postId).containsExactly(ownPrivate);
  }

  @Test
  void repeatedVisitsAreUniqueRefreshTheirOrderAndUseCurrentBody() {
    var first = story(owner, "CIRCLE", "早先的记录");
    var second = story(owner, "CIRCLE", "稍后的记录");
    var at = LocalDateTime.parse("2020-01-01T00:00:00");
    visits.touch(friend.id, first, at); visits.touch(friend.id, second, at.plusDays(1));
    recent.record(friend.id, first);
    postRows.update(null, new UpdateWrapper<Post>().eq("id", first).set("body", "新".repeat(120)));
    var result = recent.list(friend.id);
    assertThat(result).extracting(HomepageContracts.RecentPost::postId).containsExactly(first, second);
    assertThat(result.getFirst().snippet()).isEqualTo("新".repeat(90));
    assertThat(visits.recent(friend.id, 40)).hasSize(2);
  }

  @Test
  void hiddenDeletedAndBlockedPostsDisappearWithoutLeakingTheirSummary() throws Exception {
    for (String state : List.of("hidden", "deleted", "blocked")) {
      var postId = story(owner, "CIRCLE", "不能泄露的" + state);
      recent.record(friend.id, postId);
      if (state.equals("hidden")) postRows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("moderation_hidden", true));
      if (state.equals("deleted")) posts.delete(postId, owner.id);
      if (state.equals("blocked")) blocks.add(owner.id, friend.id);
      mvc.perform(get("/api/homepage/recent").with(user(principal(friend)))).andExpect(status().isOk()).andExpect(content().json("[]"));
      mvc.perform(put("/api/homepage/recent/" + postId).with(user(principal(friend))).with(csrf())).andExpect(status().isNotFound());
      assertThat(visits.recent(friend.id, 40)).isEmpty();
    }
  }

  @Test
  void unreadableNewestEntriesAreSkippedSoTenOlderReadableEntriesStillAppear() {
    var expected = new ArrayList<Long>();
    var at = LocalDateTime.parse("2020-01-01T00:00:00");
    for (int i = 0; i < 10; i++) {
      var postId = story(friend, "SELF", "可读" + i); expected.addFirst(postId);
      visits.touch(friend.id, postId, at.plusSeconds(i));
    }
    for (int i = 10; i < 20; i++) {
      var postId = story(owner, "CIRCLE", "已隐藏" + i);
      visits.touch(friend.id, postId, at.plusSeconds(i));
      postRows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("moderation_hidden", true));
    }
    assertThat(recent.list(friend.id)).extracting(HomepageContracts.RecentPost::postId).containsExactlyElementsOf(expected);
    assertThat(visits.recent(friend.id, 40)).containsExactlyElementsOf(expected);
  }

  @Test
  void historyRetainsFortyMarkersAndReturnsOnlyTenItems() {
    var at = LocalDateTime.parse("2020-01-01T00:00:00");
    var ids = new ArrayList<Long>();
    for (int i = 0; i < 42; i++) {
      var postId = story(friend, "SELF", "回看" + i); ids.add(postId);
      visits.touch(friend.id, postId, at.plusSeconds(i));
    }
    recent.record(friend.id, ids.getLast());
    assertThat(visits.recent(friend.id, 100)).hasSize(40).doesNotContain(ids.get(0), ids.get(1));
    assertThat(recent.list(friend.id)).hasSize(10);
  }

  private HomepageContracts.UpdatePreferences input(List<Long> favorites, Long selected, String kind, String density) {
    return new HomepageContracts.UpdatePreferences(favorites, selected, kind, density);
  }
  private Long story(AppUser author, String visibility, String title) {
    return posts.create(author.id, new PostInput("NOTE", visibility, visibility.equals("CIRCLE") ? circleId : null, title, "记录正文", null, "", "", "", List.of())).id();
  }
  private AppUser account(String name) {
    var user = new AppUser(); user.username = "home_" + UUID.randomUUID().toString().substring(0, 8);
    user.passwordHash = "unused-test-hash"; user.displayName = name; user.bio = ""; user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
}
