package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.mood.MoodJournalContracts.JournalInput;
import cn.between.mood.MoodJournalContracts.ShareInput;
import cn.between.mood.MoodJournalService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.MoodJournalMapper;
import cn.between.persistence.MoodJournalShareMapper;
import cn.between.persistence.PostMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MoodJournalIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired MoodJournalMapper journals;
  @Autowired CircleService circles;
  @Autowired MoodJournalService mood;
  @Autowired BlockService blocks;
  @Autowired MoodJournalShareMapper shares;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;

  private AppUser owner, friend, stranger;
  private Long circleId;

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    stranger = account("stranger");
    circleId = circles.create(owner.id, "手记验收圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = "mood_" + name + System.nanoTime();
    user.displayName = name;
    user.passwordHash = "test-hash";
    user.avatarColor = "sage";
    user.bio = "";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, "", 0L);
  }

  private JournalInput input(long revision) {
    return new JournalInput(
      LocalDate.of(2026, 11, 26), "GRATEFUL", "今天很感恩", "和朋友散步", "晚风", "小王子", null, revision
    );
  }

  @Test
  void journalsArePrivateUntilExplicitFieldByFieldCircleShareAndCanBeRevoked() throws Exception {
    var own = mood.create(owner.id, input(0));
    assertThat(own.shares()).isEmpty();
    mvc.perform(get("/api/mood-journals").param("month", "2026-11").with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());

    mvc.perform(get("/api/mood-journals").param("month", "2026-11").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$[0].reason").value("今天很感恩"));

    var share = new cn.between.mood.MoodJournalContracts.ShareInput(true, false, true, false);
    mood.setShare(owner.id, own.id(), circleId, share);
    mvc.perform(get("/api/circles/" + circleId + "/mood-journals").param("month", "2026-11").with(user(principal(friend))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$[0].reason").value("今天很感恩"))
      .andExpect(jsonPath("$[0].song").value("晚风"))
      .andExpect(jsonPath("$[0].activity").value(""))
      .andExpect(jsonPath("$[0].book").value(""))
      .andExpect(jsonPath("$[0].id").doesNotExist())
      .andExpect(jsonPath("$[0].storyPostId").doesNotExist());

    mvc.perform(get("/api/circles/" + circleId + "/mood-journals").param("month", "2026-11").with(user(principal(stranger))))
      .andExpect(status().isNotFound());
    mvc.perform(put("/api/mood-journals/" + own.id()).with(user(principal(stranger))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(input(0))))
      .andExpect(status().isNotFound());

    mood.revokeShare(owner.id, own.id(), circleId);
    mvc.perform(get("/api/circles/" + circleId + "/mood-journals").param("month", "2026-11").with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
  }

  @Test
  void eitherSideBlockingRemovesCircleJournalVisibility() {
    var own = mood.create(owner.id, input(0));
    mood.setShare(owner.id, own.id(), circleId, new cn.between.mood.MoodJournalContracts.ShareInput(false, false, false, false));
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).hasSize(1);
    blocks.add(friend.id, owner.id);
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).isEmpty();
  }

  @Test
  void staleRevisionAndNonOwnerWritesAreRejected() {
    var own = mood.create(owner.id, input(0));
    var changed = new JournalInput(input(0).entryDate(), input(0).mood(), "改过了", input(0).activity(), input(0).song(), input(0).book(), null, 0L);
    mood.edit(owner.id, own.id(), changed);
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.edit(owner.id, own.id(), input(0)))
      .isInstanceOf(ApiException.class)
      .satisfies(error -> assertThat(((ApiException) error).status).isEqualTo(HttpStatus.BAD_REQUEST));
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.edit(friend.id, own.id(), input(1)))
      .isInstanceOf(ApiException.class)
      .satisfies(error -> assertThat(((ApiException) error).status).isEqualTo(HttpStatus.NOT_FOUND));
  }

  @Test
  void httpCreateAndEditPreservePrivateDefaultsAndEnforceUniqueDate() throws Exception {
    var response = mvc.perform(post("/api/mood-journals").with(user(principal(owner))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(input(0))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.revision").value(0))
      .andExpect(jsonPath("$.shares").isEmpty()).andReturn();
    var id = json.readTree(response.getResponse().getContentAsString()).get("id").asLong();
    mvc.perform(put("/api/mood-journals/" + id).with(user(principal(owner))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(input(0))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));
    mvc.perform(post("/api/mood-journals").with(user(principal(owner))).with(csrf())
        .contentType("application/json").content(json.writeValueAsString(input(0))))
      .andExpect(status().isConflict());
  }

  @Test
  void nonOwnersCannotDeleteShareOrRevokeAnotherAuthorsJournal() throws Exception {
    var own = mood.create(owner.id, input(0));
    var sharePath = "/api/mood-journals/" + own.id() + "/shares/" + circleId;
    mvc.perform(put(sharePath).with(user(principal(friend))).with(csrf())
        .contentType("application/json").content("{}"))
      .andExpect(status().isNotFound());
    mvc.perform(delete(sharePath).with(user(principal(friend))).with(csrf()))
      .andExpect(status().isNotFound());
    mvc.perform(delete("/api/mood-journals/" + own.id()).with(user(principal(friend))).with(csrf()))
      .andExpect(status().isNotFound());
    assertThat(journals.selectById(own.id())).isNotNull();
  }

  @Test
  void defaultCircleShareDoesNotExposeAnyOptionalFieldsAndDeletionCascades() throws Exception {
    var own = mood.create(owner.id, input(0));
    mvc.perform(put("/api/mood-journals/" + own.id() + "/shares/" + circleId)
        .with(user(principal(owner))).with(csrf()).contentType("application/json").content("{}"))
      .andExpect(status().isOk()).andExpect(jsonPath("$.includeReason").value(false));
    var visible = mood.circleMonth(circleId, friend.id, "2026-11").getFirst();
    assertThat(List.of(visible.reason(), visible.activity(), visible.song(), visible.book()))
      .containsOnly("");
    mvc.perform(delete("/api/mood-journals/" + own.id()).with(user(principal(owner))).with(csrf()))
      .andExpect(status().isOk());
    assertThat(shares.selectCount(new QueryWrapper<cn.between.domain.MoodJournalShare>()
      .eq("journal_id", own.id()))).isZero();
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).isEmpty();
  }

  @Test
  void revokedViewerOrAuthorMembershipStopsReads() throws Exception {
    var own = mood.create(owner.id, input(0));
    var friendJournal = mood.create(friend.id, input(0));
    var defaults = new ShareInput(false, false, false, false);
    mood.setShare(owner.id, own.id(), circleId, defaults);
    mood.setShare(friend.id, friendJournal.id(), circleId, defaults);
    assertThat(mood.circleMonth(circleId, owner.id, "2026-11")).hasSize(2);
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc.perform(get("/api/circles/" + circleId + "/mood-journals").param("month", "2026-11")
        .with(user(principal(friend))))
      .andExpect(status().isNotFound());
    assertThat(mood.circleMonth(circleId, owner.id, "2026-11"))
      .extracting(item -> item.authorName()).containsExactly("owner");
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.setShare(friend.id, friendJournal.id(), circleId, defaults))
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status).isEqualTo(HttpStatus.NOT_FOUND));
  }

  @Test
  void authorBlockingAlsoHidesShareAndUnblockingRestoresVisibility() {
    var own = mood.create(owner.id, input(0));
    mood.setShare(owner.id, own.id(), circleId, new ShareInput(true, true, true, true));
    blocks.add(owner.id, friend.id);
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).isEmpty();
    blocks.remove(owner.id, friend.id);
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).hasSize(1);
  }

  @Test
  void archivedCirclesRemainReadableAndRevocableButRejectSharingChanges() {
    var own = mood.create(owner.id, input(0));
    var defaults = new ShareInput(false, false, false, false);
    mood.setShare(owner.id, own.id(), circleId, defaults);
    circles.archive(circleId, owner.id);
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).hasSize(1);
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.setShare(owner.id, own.id(), circleId, defaults))
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status).isEqualTo(HttpStatus.BAD_REQUEST));
    mood.revokeShare(owner.id, own.id(), circleId);
    assertThat(mood.circleMonth(circleId, friend.id, "2026-11")).isEmpty();
  }

  @Test
  void malformedMonthsInvalidMoodsAndExcessiveContentAreRejected() throws Exception {
    for (var month : List.of("2026-13", "2026-1", "nonsense", "9999-12")) {
      mvc.perform(get("/api/mood-journals").param("month", month).with(user(principal(owner))))
        .andExpect(status().isBadRequest());
    }
    for (var invalid : List.of(
        new JournalInput(input(0).entryDate(), "UNKNOWN", "", "", "", "", null, 0L),
        new JournalInput(input(0).entryDate(), "CALM", "字".repeat(2001), "", "", "", null, 0L))) {
      mvc.perform(post("/api/mood-journals").with(user(principal(owner))).with(csrf())
          .contentType("application/json").content(json.writeValueAsString(invalid)))
        .andExpect(status().isBadRequest());
    }
    mvc.perform(get("/api/mood-journals").param("month", "2026-11"))
      .andExpect(status().isUnauthorized());
    mvc.perform(post("/api/mood-journals").with(user(principal(owner)))
        .contentType("application/json").content(json.writeValueAsString(input(0))))
      .andExpect(status().isForbidden());
  }

  @Test
  void storyAssociationRequiresAuthorshipAndCurrentReadAccessAndNeverLeaksIntoShare() throws Exception {
    var story = posts.create(owner.id, new PostInput("NOTE", "SELF", null,
      "私密关联故事", "仅供本人阅读", null, "", "", "", List.of()));
    var linked = new JournalInput(input(0).entryDate(), "CALM", "", "", "", "", story.id(), 0L);
    var own = mood.create(owner.id, linked);
    assertThat(own.storyTitle()).isEqualTo("私密关联故事");
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.create(friend.id, linked))
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status).isEqualTo(HttpStatus.NOT_FOUND));
    mood.setShare(owner.id, own.id(), circleId, new ShareInput(true, true, true, true));
    mvc.perform(get("/api/circles/" + circleId + "/mood-journals").param("month", "2026-11")
        .with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$[0].storyPostId").doesNotExist())
      .andExpect(jsonPath("$[0].storyTitle").doesNotExist());
    postRows.deleteById(story.id());
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> mood.edit(owner.id, own.id(), linked))
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status).isEqualTo(HttpStatus.NOT_FOUND));
  }
}
