package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import cn.between.welcome.WelcomeService;
import cn.between.welcome.WelcomeContracts.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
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
class WelcomeIntegrationTest {
  @Autowired WelcomeService welcome;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMapper circleRows;
  @Autowired CircleWelcomeMapper pageRows;
  @Autowired CircleIntroductionMapper introRows;
  @Autowired PostMapper posts;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, admin, friend, outsider;
  Long circleId;

  @BeforeEach void setup() {
    owner = account("圈主"); admin = account("管理员"); friend = account("新朋友"); outsider = account("圈外人");
    circleId = circles.create(owner.id, "周末的小圈子", "一起留下生活片段", "forest").id();
    circles.addMember(circleId, admin.id, "ADMIN"); circles.addMember(circleId, friend.id, "MEMBER");
  }
  AppUser account(String name) {
    var row = new AppUser(); row.username = "wel_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    row.displayName = name; row.passwordHash = "test"; row.avatarColor = "sage"; row.bio = "";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(row); return row;
  }
  MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  void expect(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status));
  }
  UpdateWelcome input(long revision, Long... ids) {
    return new UpdateWelcome("  欢迎来坐坐  ", "  从一次旅行开始  ", "一起长大的朋友", "照片转发先征求本人同意",
      Arrays.stream(ids).map(id -> new FeatureInput(id, "先看看这一段")).toList(), revision);
  }
  UpdateIntroduction introduction(long revision, boolean consent) {
    return new UpdateIntroduction("  小新  ", "朋友的朋友", "最近在学摄影", "散步、骑车", consent, revision);
  }
  Post post(Long targetCircle, AppUser author, String visibility, String title) {
    var row = new Post(); row.circleId = targetCircle; row.authorId = author.id; row.kind = "NOTE";
    row.visibility = visibility; row.title = title; row.body = title + "正文"; row.timeLabel = row.location = row.linkUrl = "";
    row.revision = 0L; row.deleted = false; row.moderationHidden = false;
    row.createdAt = row.updatedAt = LocalDateTime.now(Clock.systemUTC()); posts.insert(row); return row;
  }

  @Test void defaultWelcomeDoesNotWriteAndDoesNotPublishAnIntroduction() {
    var view = welcome.get(circleId, friend.id);
    assertThat(view.circleName()).isEqualTo("周末的小圈子"); assertThat(view.introduction()).isEqualTo("一起留下生活片段");
    assertThat(view.canManage()).isFalse(); assertThat(view.revision()).isZero();
    assertThat(view.myIntroduction()).isNull(); assertThat(view.introductionRevision()).isZero();
    assertThat(pageRows.selectById(circleId)).isNull(); assertThat(welcome.introductions(circleId, friend.id, null).items()).isEmpty();
  }
  @Test void managersUpdateVersionedWelcomeAndOrderAndMembersCannotEdit() {
    var first = post(circleId, owner, "CIRCLE", "旅行"); var second = post(circleId, friend, "CIRCLE", "聚餐");
    var saved = welcome.update(circleId, admin.id, input(0, second.id, first.id));
    assertThat(saved.title()).isEqualTo("欢迎来坐坐"); assertThat(saved.introduction()).isEqualTo("从一次旅行开始");
    assertThat(saved.revision()).isEqualTo(1); assertThat(saved.featured()).extracting(FeatureView::postId).containsExactly(second.id, first.id);
    expect(() -> welcome.update(circleId, owner.id, input(0)), HttpStatus.CONFLICT);
    expect(() -> welcome.update(circleId, friend.id, input(1)), HttpStatus.FORBIDDEN);
    assertThat(welcome.update(circleId, owner.id, input(1, first.id)).revision()).isEqualTo(2);
  }
  @Test void outsidersCannotReadWriteOrListAnything() {
    expect(() -> welcome.get(circleId, outsider.id), HttpStatus.NOT_FOUND);
    expect(() -> welcome.update(circleId, outsider.id, input(0)), HttpStatus.NOT_FOUND);
    expect(() -> welcome.candidates(circleId, outsider.id, "", null), HttpStatus.NOT_FOUND);
    expect(() -> welcome.introductions(circleId, outsider.id, null), HttpStatus.NOT_FOUND);
    expect(() -> welcome.introduce(circleId, outsider.id, introduction(0, true)), HttpStatus.NOT_FOUND);
    expect(() -> welcome.withdraw(circleId, outsider.id, 0L), HttpStatus.NOT_FOUND);
    expect(() -> welcome.candidates(circleId, friend.id, "", null), HttpStatus.FORBIDDEN);
  }
  @Test void crossCirclePrivateDuplicateAndUnknownFeaturesAreRejected() {
    var elsewhere = circles.create(owner.id, "另一个圈子", "", "forest").id();
    var cross = post(elsewhere, owner, "CIRCLE", "别圈记录"); var own = post(null, owner, "SELF", "私事");
    var regular = post(circleId, owner, "CIRCLE", "正常");
    expect(() -> welcome.update(circleId, owner.id, input(0, cross.id)), HttpStatus.NOT_FOUND);
    expect(() -> welcome.update(circleId, owner.id, input(0, own.id)), HttpStatus.NOT_FOUND);
    expect(() -> welcome.update(circleId, owner.id, input(0, 9999999L)), HttpStatus.NOT_FOUND);
    expect(() -> welcome.update(circleId, owner.id, input(0, regular.id, regular.id)), HttpStatus.BAD_REQUEST);
    assertThat(pageRows.selectById(circleId)).isNull();
  }
  @Test void deletedHiddenPrivateAndBlockedFeaturesNeverLeakContent() {
    var deleted = post(circleId, owner, "CIRCLE", "删除机密"); var hidden = post(circleId, owner, "CIRCLE", "隐藏机密");
    var blocked = post(circleId, admin, "CIRCLE", "屏蔽机密"); var privatePost = post(circleId, owner, "CIRCLE", "私密机密");
    welcome.update(circleId, owner.id, input(0, deleted.id, hidden.id, blocked.id, privatePost.id));
    posts.deleteById(deleted.id); posts.update(null, new UpdateWrapper<Post>().eq("id", hidden.id).set("moderation_hidden", true));
    posts.update(null, new UpdateWrapper<Post>().eq("id", privatePost.id).set("visibility", "SELF").set("circle_id", null));
    blocks.add(friend.id, admin.id);
    assertThat(welcome.get(circleId, friend.id).featured()).isEmpty();
    var manager = welcome.get(circleId, owner.id);
    assertThat(manager.featured().stream().filter(row -> !row.available())).allSatisfy(row -> {
      assertThat(row.title()).isEqualTo("记录暂不可查看"); assertThat(row.excerpt()).isEmpty();
    });
    assertThat(welcome.update(circleId, owner.id, input(1, deleted.id, hidden.id)).revision()).isEqualTo(2);
  }
  @Test void candidateSearchPaginationAndVisibilityAreScoped() {
    for (int i = 0; i < 24; i++) post(circleId, owner, "CIRCLE", "周末记录" + i);
    var hidden = post(circleId, owner, "CIRCLE", "周末隐藏");
    posts.update(null, new UpdateWrapper<Post>().eq("id", hidden.id).set("moderation_hidden", true));
    post(null, owner, "SELF", "周末私密"); post(circleId, admin, "CIRCLE", "周末屏蔽"); blocks.add(owner.id, admin.id);
    var first = welcome.candidates(circleId, owner.id, "周末", null);
    var second = welcome.candidates(circleId, owner.id, "周末", first.nextCursor());
    assertThat(first.items()).hasSize(20); assertThat(second.items()).hasSize(4); assertThat(second.nextCursor()).isNull();
    assertThat(first.items()).extracting(FeatureView::postId).doesNotContainAnyElementsOf(second.items().stream().map(FeatureView::postId).toList());
    assertThat(welcome.candidates(circleId, owner.id, "没有这句话", null).items()).isEmpty();
    expect(() -> welcome.candidates(circleId, owner.id, "", -1L), HttpStatus.BAD_REQUEST);
  }
  @Test void introductionsRequireConsentAndOnlyUpdateCurrentUsersCard() {
    expect(() -> welcome.introduce(circleId, friend.id, introduction(0, false)), HttpStatus.BAD_REQUEST);
    assertThat(welcome.introductions(circleId, owner.id, null).items()).isEmpty();
    var result = welcome.introduce(circleId, friend.id, introduction(0, true));
    assertThat(result.card().name()).isEqualTo("小新"); assertThat(result.card().user().id()).isEqualTo(friend.id);
    assertThat(welcome.get(circleId, friend.id).myIntroduction().id()).isEqualTo(result.card().id());
    assertThat(welcome.get(circleId, owner.id).myIntroduction()).isNull();
    welcome.introduce(circleId, owner.id, introduction(0, true));
    assertThat(welcome.introductions(circleId, owner.id, null).items()).hasSize(2);
    expect(() -> welcome.introduce(circleId, friend.id, introduction(0, true)), HttpStatus.CONFLICT);
  }
  @Test void withdrawalClearsContentAndOldEditorCannotRepublish() {
    var first = welcome.introduce(circleId, friend.id, introduction(0, true));
    var withdrawn = welcome.withdraw(circleId, friend.id, first.revision());
    assertThat(withdrawn.card()).isNull(); assertThat(withdrawn.revision()).isEqualTo(2);
    assertThat(welcome.get(circleId, friend.id).myIntroduction()).isNull();
    assertThat(welcome.introductions(circleId, owner.id, null).items()).isEmpty();
    assertThat(introRows.selectById(first.card().id()).about).isEmpty();
    expect(() -> welcome.introduce(circleId, friend.id, introduction(1, true)), HttpStatus.CONFLICT);
    expect(() -> welcome.withdraw(circleId, friend.id, 1L), HttpStatus.CONFLICT);
    assertThat(welcome.introduce(circleId, friend.id, introduction(2, true)).revision()).isEqualTo(3);
  }
  @Test void leavingRemovesIntroductionAndRejoiningStartsFresh() {
    var card = welcome.introduce(circleId, friend.id, introduction(0, true));
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    assertThat(introRows.selectById(card.card().id())).isNull();
    expect(() -> welcome.get(circleId, friend.id), HttpStatus.NOT_FOUND);
    assertThat(welcome.introductions(circleId, owner.id, null).items()).isEmpty();
    circles.addMember(circleId, friend.id, "MEMBER");
    assertThat(welcome.get(circleId, friend.id).myIntroduction()).isNull();
    assertThat(welcome.get(circleId, friend.id).introductionRevision()).isZero();
  }
  @Test void introductionsRespectBlockingAndStablePagination() {
    welcome.introduce(circleId, friend.id, introduction(0, true));
    for (int index = 0; index < 22; index++) {
      var user = account("朋友" + index); circles.addMember(circleId, user.id, "MEMBER");
      welcome.introduce(circleId, user.id, introduction(0, true));
    }
    blocks.add(owner.id, friend.id);
    var first = welcome.introductions(circleId, owner.id, null); var next = welcome.introductions(circleId, owner.id, first.nextCursor());
    assertThat(first.items()).hasSize(20); assertThat(next.items()).hasSize(2); assertThat(next.nextCursor()).isNull();
    assertThat(first.items()).extracting(row -> row.user().id()).doesNotContain(friend.id);
    expect(() -> welcome.introductions(circleId, owner.id, 0L), HttpStatus.BAD_REQUEST);
  }
  @Test void archivedCircleIsReadableAndAllWritesAreDisabled() {
    var card = welcome.introduce(circleId, friend.id, introduction(0, true));
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    assertThat(welcome.get(circleId, friend.id).status()).isEqualTo("ARCHIVED");
    assertThat(welcome.introductions(circleId, owner.id, null).items()).hasSize(1);
    expect(() -> welcome.update(circleId, owner.id, input(0)), HttpStatus.BAD_REQUEST);
    expect(() -> welcome.introduce(circleId, friend.id, introduction(1, true)), HttpStatus.BAD_REQUEST);
    expect(() -> welcome.withdraw(circleId, friend.id, card.revision()), HttpStatus.BAD_REQUEST);
  }
  @Test void validationRejectsBlankOversizedAndTooManyFeatures() {
    expect(() -> welcome.update(circleId, owner.id, new UpdateWelcome(" ", "", "", "", List.of(), 0L)), HttpStatus.BAD_REQUEST);
    expect(() -> welcome.update(circleId, owner.id, new UpdateWelcome("欢迎", "a".repeat(3001), "", "", List.of(), 0L)), HttpStatus.BAD_REQUEST);
    expect(() -> welcome.update(circleId, owner.id, input(0, 1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L, 9L)), HttpStatus.BAD_REQUEST);
    expect(() -> welcome.introduce(circleId, friend.id, new UpdateIntroduction(" ", "", "", "", true, 0L)), HttpStatus.BAD_REQUEST);
  }
  @Test void httpContractsEnforceLoginCsrfMembershipConsentAndValidation() throws Exception {
    String path = "/api/circles/" + circleId + "/welcome";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    mvc.perform(get(path).with(user(principal(outsider)))).andExpect(status().isNotFound());
    mvc.perform(get(path).with(user(principal(friend)))).andExpect(status().isOk()).andExpect(jsonPath("circleId").value(circleId));
    mvc.perform(put(path).with(user(principal(owner))).contentType("application/json").content(json.writeValueAsBytes(input(0)))).andExpect(status().isForbidden());
    mvc.perform(put(path).with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsBytes(input(0)))).andExpect(status().isOk()).andExpect(jsonPath("revision").value(1));
    mvc.perform(put(path + "/introductions/mine").with(user(principal(friend))).with(csrf()).contentType("application/json").content(json.writeValueAsBytes(introduction(0, false)))).andExpect(status().isBadRequest());
    mvc.perform(put(path + "/introductions/mine").with(user(principal(friend))).with(csrf()).contentType("application/json").content(json.writeValueAsBytes(introduction(0, true)))).andExpect(status().isOk()).andExpect(jsonPath("card.name").value("小新"));
    mvc.perform(delete(path + "/introductions/mine?revision=1").with(user(principal(friend))).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("revision").value(2));
  }
}
