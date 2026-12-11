package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.memorygame.MemoryGameInputs.*;
import cn.between.memorygame.MemoryGameService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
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

/** 回忆小游戏的功能、权限和版本回归；不依赖真实账号与外部服务。 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MemoryGameIntegrationTest {
  @Autowired MemoryGameService service;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMapper circleRows;
  @Autowired MemoryGameMapper games;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, friend, outsider;
  Long circleId, sourceId;

  @BeforeEach void setup() {
    owner = account(); friend = account(); outsider = account();
    circleId = circles.create(owner.id, "小游戏回归", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    sourceId = source(owner, circleId, "CIRCLE");
  }
  AppUser account() {
    var u = new AppUser();
    u.username = "game_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    u.displayName = "小游戏测试"; u.passwordHash = "test"; u.bio = ""; u.avatarColor = "sage";
    u.authVersion = 0L; u.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  Long source(AppUser author, Long circle, String visibility) {
    return posts.create(author.id, new PostInput("MEMORY", visibility, circle, "来源故事",
      "原始正文不能提前当作答案返回", null, "", "", "", List.of())).id();
  }
  Item item(Long source) { return new Item(source, null, "是哪一个地方？", "地点", "海边", "答案背后的故事", 28); }
  Create input() { return new Create("STORY_MATCH", "一起猜故事", "请填写地点", Instant.now().plusSeconds(3600), List.of(item(sourceId))); }
  MemoryGameService.Detail create() { return service.create(circleId, owner.id, input()); }
  void expect(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status));
  }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  void expire(Long id) { games.update(null, new UpdateWrapper<MemoryGame>().eq("id", id).set("reveal_at", LocalDateTime.now(Clock.systemUTC()).minusSeconds(5))); }

  @Test void createListAndDetailHideAnswersAndOtherSubmissionsBeforeReveal() {
    var d = create();
    assertThat(d.game().status()).isEqualTo("WAITING");
    assertThat(d.items()).hasSize(1);
    assertThat(d.items().getFirst().answer()).isNull();
    assertThat(d.items().getFirst().story()).isNull();
    service.submit(circleId, d.game().id(), friend.id, new Submission(0L, List.of("海边")));
    var read = service.detail(circleId, d.game().id(), owner.id, null);
    assertThat(read.submissions()).isEmpty();
    assertThat(read.mySubmission()).isNull();
    assertThat(service.list(circleId, friend.id, null).items()).extracting(MemoryGameService.GameView::id).contains(d.game().id());
  }

  @Test void outsiderCrossCircleAndRemovedMemberCannotReadOrSubmit() {
    var id = create().game().id();
    expect(() -> service.list(circleId, outsider.id, null), HttpStatus.NOT_FOUND);
    expect(() -> service.detail(circleId, id, outsider.id, null), HttpStatus.NOT_FOUND);
    expect(() -> service.submit(circleId, id, outsider.id, new Submission(0L, List.of("海边"))), HttpStatus.NOT_FOUND);
    var another = circles.create(owner.id, "另一圈", "", "forest").id();
    expect(() -> service.detail(another, id, owner.id, null), HttpStatus.NOT_FOUND);
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    expect(() -> service.detail(circleId, id, friend.id, null), HttpStatus.NOT_FOUND);
  }

  @Test void blockedMembersCannotReadGameOrSubmit() {
    var id = create().game().id(); blocks.add(owner.id, friend.id);
    assertThat(service.list(circleId, friend.id, null).items()).isEmpty();
    expect(() -> service.detail(circleId, id, friend.id, null), HttpStatus.NOT_FOUND);
    expect(() -> service.submit(circleId, id, friend.id, new Submission(0L, List.of("海边"))), HttpStatus.NOT_FOUND);
  }

  @Test void rejectsPrivateForeignAndMissingSources() {
    var privateId = source(owner, null, "SELF");
    var another = circles.create(owner.id, "外圈来源", "", "forest").id();
    var foreignId = source(owner, another, "CIRCLE");
    for (var id : List.of(privateId, foreignId)) {
      var bad = new Create("STORY_MATCH", "非法来源", "提示", Instant.now().plusSeconds(3600), List.of(item(id)));
      expect(() -> service.create(circleId, owner.id, bad), HttpStatus.BAD_REQUEST);
    }
    var missing = new Create("STORY_MATCH", "不存在的来源", "提示", Instant.now().plusSeconds(3600), List.of(item(Long.MAX_VALUE)));
    expect(() -> service.create(circleId, owner.id, missing), HttpStatus.NOT_FOUND);
  }

  @Test void updateRequiresCreatorAndCurrentRevisionAndStopsAfterSubmission() {
    var id = create().game().id(); var original = input();
    var update = new Update(0L, original.kind(), "改过的标题", original.prompt(), original.revealAt(), original.items());
    expect(() -> service.update(circleId, id, friend.id, update), HttpStatus.FORBIDDEN);
    var changed = service.update(circleId, id, owner.id, update);
    assertThat(changed.game().revision()).isEqualTo(1);
    assertThat(changed.game().title()).isEqualTo("改过的标题");
    expect(() -> service.update(circleId, id, owner.id, update), HttpStatus.CONFLICT);
    service.submit(circleId, id, friend.id, new Submission(0L, List.of("海边")));
    expect(() -> service.update(circleId, id, owner.id, new Update(1L, original.kind(), "再次修改", original.prompt(), original.revealAt(), original.items())), HttpStatus.BAD_REQUEST);
  }

  @Test void submissionIsPrivateRevisionedAndRejectsWrongAnswerCount() {
    var id = create().game().id();
    expect(() -> service.submit(circleId, id, friend.id, new Submission(0L, List.of())), HttpStatus.BAD_REQUEST);
    var first = service.submit(circleId, id, friend.id, new Submission(0L, List.of("山上")));
    assertThat(first.mySubmission().revision()).isEqualTo(1);
    assertThat(first.mySubmission().score()).isNull();
    expect(() -> service.submit(circleId, id, friend.id, new Submission(0L, List.of("海边"))), HttpStatus.CONFLICT);
    var next = service.submit(circleId, id, friend.id, new Submission(1L, List.of("海边")));
    assertThat(next.mySubmission().revision()).isEqualTo(2);
    assertThat(next.mySubmission().answers()).containsExactly("海边");
  }

  @Test void editingAnswersAreOnlyAvailableToCurrentCreatorWhileEditable() throws Exception {
    var id = create().game().id();
    var editing = service.editing(circleId, id, owner.id);
    assertThat(editing.items().getFirst().answer()).isEqualTo("海边");
    assertThat(editing.items().getFirst().story()).isEqualTo("答案背后的故事");
    assertThat(service.detail(circleId, id, owner.id, null).items().getFirst().answer()).isNull();
    assertThat(service.detail(circleId, id, friend.id, null).items().getFirst().answer()).isNull();
    expect(() -> service.editing(circleId, id, friend.id), HttpStatus.FORBIDDEN);
    expect(() -> service.editing(circleId, id, outsider.id), HttpStatus.NOT_FOUND);
    String path = "/api/circles/" + circleId + "/memory-games/" + id + "/editing";
    mvc.perform(get(path).with(user(principal(owner)))).andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].answer").value("海边"));
    mvc.perform(get(path).with(user(principal(friend)))).andExpect(status().isForbidden());
    service.submit(circleId, id, friend.id, new Submission(0L, List.of("山上")));
    assertThat(service.detail(circleId, id, owner.id, null).game().canEdit()).isFalse();
    expect(() -> service.editing(circleId, id, owner.id), HttpStatus.BAD_REQUEST);
  }

  @Test void editingAnswersRequireMembershipAndActiveCircle() {
    var id = create().game().id();
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    expect(() -> service.editing(circleId, id, owner.id), HttpStatus.BAD_REQUEST);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ACTIVE"));
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", owner.id));
    expect(() -> service.editing(circleId, id, owner.id), HttpStatus.NOT_FOUND);
  }

  @Test void revealRequiresDeadlineCreatorConfirmationAndScoresPersistently() {
    var id = create().game().id();
    service.submit(circleId, id, friend.id, new Submission(0L, List.of(" 海边 ")));
    expect(() -> service.reveal(circleId, id, owner.id, new Reveal(0L, true)), HttpStatus.BAD_REQUEST);
    expire(id);
    expect(() -> service.reveal(circleId, id, friend.id, new Reveal(0L, true)), HttpStatus.FORBIDDEN);
    expect(() -> service.reveal(circleId, id, owner.id, new Reveal(0L, false)), HttpStatus.BAD_REQUEST);
    var revealed = service.reveal(circleId, id, owner.id, new Reveal(0L, true));
    assertThat(revealed.game().status()).isEqualTo("REVEALED");
    assertThat(revealed.items().getFirst().answer()).isEqualTo("海边");
    assertThat(revealed.items().getFirst().story()).isEqualTo("答案背后的故事");
    var mine = service.detail(circleId, id, friend.id, null).mySubmission();
    assertThat(mine.score()).isEqualTo(1);
    expect(() -> service.submit(circleId, id, friend.id, new Submission(mine.revision(), List.of("山上"))), HttpStatus.BAD_REQUEST);
    expect(() -> service.reveal(circleId, id, owner.id, new Reveal(1L, true)), HttpStatus.CONFLICT);
  }

  @Test void deadlineClosesSubmissionsAndArchivePreservesReadOnlyAccess() {
    var id = create().game().id(); expire(id);
    assertThat(service.detail(circleId, id, friend.id, null).game().status()).isEqualTo("READY");
    expect(() -> service.submit(circleId, id, friend.id, new Submission(0L, List.of("海边"))), HttpStatus.BAD_REQUEST);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    assertThat(service.detail(circleId, id, friend.id, null).game().status()).isEqualTo("ARCHIVED");
    expect(() -> service.create(circleId, owner.id, input()), HttpStatus.BAD_REQUEST);
    expect(() -> service.reveal(circleId, id, owner.id, new Reveal(0L, true)), HttpStatus.BAD_REQUEST);
  }

  @Test void invalidKindDatesAndPhotoRulesAreRejected() {
    for (var date : List.of(Instant.now().minusSeconds(1), Instant.now().plus(Duration.ofDays(367)))) {
      expect(() -> service.create(circleId, owner.id, new Create("STORY_MATCH", "标题", "提示", date, List.of(item(sourceId)))), HttpStatus.BAD_REQUEST);
    }
    expect(() -> service.create(circleId, owner.id, new Create("UNKNOWN", "标题", "提示", input().revealAt(), input().items())), HttpStatus.BAD_REQUEST);
    expect(() -> service.create(circleId, owner.id, new Create("PHOTO_GUESS", "标题", "提示", input().revealAt(), input().items())), HttpStatus.BAD_REQUEST);
  }

  @Test void httpAuthenticationCsrfAndPayloadValidationAreEnforced() throws Exception {
    String base = "/api/circles/" + circleId + "/memory-games";
    mvc.perform(get(base)).andExpect(status().isUnauthorized());
    mvc.perform(post(base).with(user(principal(owner))).contentType("application/json").content(json.writeValueAsString(input()))).andExpect(status().isForbidden());
    mvc.perform(post(base).with(user(principal(owner))).with(csrf()).contentType("application/json").content("{}" )).andExpect(status().isBadRequest());
    mvc.perform(post(base).with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input()))).andExpect(status().isOk()).andExpect(jsonPath("$.items[0].answer").doesNotExist());
  }
}
