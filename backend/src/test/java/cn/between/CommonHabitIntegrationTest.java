package cn.between;

import static cn.between.habit.HabitContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.habit.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {"between.habits.scheduling-enabled=false", "between.email.enabled=false"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CommonHabitIntegrationTest {
  @Autowired HabitService service;
  @Autowired CommonHabitMapper habits;
  @Autowired HabitEntryMapper entries;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @MockitoBean HabitClock clock;
  AppUser owner, friend, stranger;
  Long circleId, otherCircle;
  LocalDate today = LocalDate.of(2026, 11, 27);

  @BeforeEach void setup() {
    when(clock.today()).thenReturn(today);
    when(clock.now()).thenReturn(LocalDateTime.of(2026, 11, 27, 4, 0));
    owner = account("owner"); friend = account("friend"); stranger = account("stranger");
    circleId = circles.create(owner.id, "共同习惯验收", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    otherCircle = circles.create(owner.id, "另一个圈子", "", "forest").id();
  }
  private AppUser account(String name) {
    var u = new AppUser(); u.username = "habit_" + name + System.nanoTime(); u.displayName = name;
    u.passwordHash = "test-hash"; u.avatarColor = "sage"; u.bio = ""; u.authVersion = 0L;
    u.createdAt = LocalDateTime.of(2026, 11, 27, 4, 0); users.insert(u); return u;
  }
  private MemberPrincipal p(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  private HabitView kind(String kind) { return service.current(circleId, owner.id).items().stream().filter(h -> kind.equals(h.kind())).findFirst().orElseThrow(); }
  private EntryInput input(long revision, String content, String visibility) { return new EntryInput(revision, content, visibility, false); }
  private Detail travel(String visibility) { return service.create(circleId, owner.id, new TravelInput("沿海慢慢走", "今天留住什么？", today.minusDays(2), today.plusDays(2), visibility)); }
  private void bad(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status));
  }

  @Test void currentIsIdempotentAndWeeklyUsesMondayInShanghai() {
    var first = service.current(circleId, owner.id);
    assertThat(first.items()).hasSize(2);
    assertThat(service.current(circleId, friend.id).items()).extracting(HabitView::id).containsExactlyElementsOf(first.items().stream().map(HabitView::id).toList());
    var weekly = kind("WEEKLY");
    assertThat(weekly.startDate()).isEqualTo(LocalDate.of(2026, 11, 23));
    assertThat(weekly.endDate()).isEqualTo(LocalDate.of(2026, 11, 29));
    assertThat(HabitClock.ZONE.getRules().getOffset(Instant.parse("2026-11-26T16:00:00Z"))).isEqualTo(ZoneOffset.ofHours(8));
    when(clock.today()).thenReturn(today.plusDays(3));
    service.maintain(circleId); service.maintain(circleId);
    var next = service.list(circleId, owner.id, null);
    assertThat(next.items()).hasSize(4);
    var newWeekly = next.items().stream().filter(h -> h.kind().equals("WEEKLY") && h.status().equals("ACTIVE")).findFirst().orElseThrow();
    assertThat(newWeekly.startDate()).isEqualTo(LocalDate.of(2026, 11, 30));
    assertThat(newWeekly.prompt()).isNotEqualTo(weekly.prompt());
    assertThat(habits.selectById(weekly.id()).finishedAt).isNotNull();
  }

  @Test void weeklyQuestionFindsThisWeekBeyondFirstPageWithoutLeakingPrivateAnswers() {
    var weekly = service.weekly(circleId, owner.id).question();
    assertThat(weekly.habit().kind()).isEqualTo("WEEKLY");
    for (int i = 0; i < 24; i++)
      service.create(circleId, owner.id, new TravelInput("新行程" + i, "问题", today, today, "CIRCLE"));
    assertThat(service.current(circleId, owner.id).items()).extracting(HabitView::id).doesNotContain(weekly.habit().id());
    service.save(circleId, weekly.habit().id(), owner.id, weekly.habit().startDate(), input(0, "只有我知道的回答", "SELF"));
    var peer = service.weekly(circleId, friend.id).question();
    assertThat(peer.habit().id()).isEqualTo(weekly.habit().id());
    assertThat(peer.myEntries()).isEmpty();
    assertThat(peer.entries()).isEmpty();
    service.save(circleId, weekly.habit().id(), owner.id, weekly.habit().startDate(), input(1, "分享给朋友的一句话", "CIRCLE"));
    assertThat(service.weekly(circleId, friend.id).question().entries()).extracting(EntryView::content).containsExactly("分享给朋友的一句话");
    blocks.add(friend.id, owner.id);
    assertThat(service.weekly(circleId, friend.id).question().entries()).isEmpty();
  }

  @Test void weeklyEndpointUsesMemberAndCsrfChecksAndArchivedCirclesNeverCreateQuestions() throws Exception {
    var base = "/api/circles/" + circleId + "/habits/weekly";
    mvc.perform(post(base).with(user(p(owner)))).andExpect(status().isForbidden());
    mvc.perform(post(base).with(user(p(stranger))).with(csrf())).andExpect(status().isNotFound());
    assertThat(habits.selectCount(new QueryWrapper<CommonHabit>().eq("circle_id", circleId))).isZero();
    mvc.perform(post(base).with(user(p(friend))).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.question.habit.kind").value("WEEKLY"))
      .andExpect(jsonPath("$.question.myEntries").isEmpty());
    circles.archive(circleId, owner.id);
    assertThat(service.weekly(circleId, friend.id).question().habit().canWrite()).isFalse();
    when(clock.today()).thenReturn(today.plusWeeks(1));
    assertThat(service.weekly(circleId, owner.id).question()).isNull();
    assertThat(habits.selectCount(new QueryWrapper<CommonHabit>().eq("circle_id", circleId))).isEqualTo(2);
  }

  @Test void privateEntrySkipAndVersionsNeverLeakIntoCircleProjection() {
    var h = kind("DAILY");
    var saved = service.save(circleId, h.id(), owner.id, today, input(0, "只给自己的想法", "SELF"));
    assertThat(saved.myEntries()).hasSize(1);
    assertThat(saved.myEntries().getFirst().revision()).isEqualTo(1);
    assertThat(service.detail(circleId, h.id(), friend.id, null).entries()).isEmpty();
    assertThat(service.detail(circleId, h.id(), friend.id, null).myEntries()).isEmpty();
    bad(() -> service.save(circleId, h.id(), owner.id, today, input(0, "过期覆盖", "CIRCLE")), HttpStatus.CONFLICT);
    var share = service.save(circleId, h.id(), owner.id, today, input(1, "公园里的风", "CIRCLE"));
    assertThat(share.myEntries().getFirst().revision()).isEqualTo(2);
    var peer = service.detail(circleId, h.id(), friend.id, null);
    assertThat(peer.entries()).extracting(EntryView::content).containsExactly("公园里的风");
    assertThat(peer.entries().getFirst().revision()).isNull();
    service.save(circleId, h.id(), owner.id, today, new EntryInput(2L, "不得残留", "CIRCLE", true));
    var mine = service.detail(circleId, h.id(), owner.id, null).myEntries().getFirst();
    assertThat(mine.content()).isEmpty(); assertThat(mine.visibility()).isEqualTo("SELF"); assertThat(mine.skipped()).isTrue();
    assertThat(service.detail(circleId, h.id(), friend.id, null).entries()).isEmpty();
    assertThat(entries.selectCount(new QueryWrapper<HabitEntry>().eq("habit_id", h.id()))).isEqualTo(1);
    service.save(circleId, h.id(), owner.id, today, input(3, "又想留一句了", "CIRCLE"));
    assertThat(service.detail(circleId, h.id(), friend.id, null).entries()).hasSize(1);
  }

  @Test void privateTravelExistenceAndRecapAreHiddenEvenFromCircleOwner() throws Exception {
    var privateTravel = service.create(circleId, friend.id, new TravelInput("私密旅程名称", "私密的问题", today, today, "SELF"));
    var id = privateTravel.habit().id();
    service.save(circleId, id, friend.id, today, input(0, "不可泄露的原句", "CIRCLE"));
    var own = service.finish(circleId, id, friend.id, new RevisionInput(0L));
    assertThat(own.personalRecap()).contains("不可泄露的原句");
    assertThat(own.sharedRecap()).isNull(); assertThat(own.entries()).isEmpty();
    assertThat(own.myEntries().getFirst().visibility()).isEqualTo("SELF");
    assertThat(service.list(circleId, owner.id, null).items()).isEmpty();
    mvc.perform(get("/api/circles/" + circleId + "/habits/" + id).with(user(p(owner))))
      .andExpect(status().isNotFound());
    mvc.perform(post("/api/circles/" + circleId + "/habits/" + id + "/finish").with(user(p(owner))).with(csrf())
      .contentType("application/json").content("{\"revision\":0}"))
      .andExpect(status().isNotFound());
  }

  @Test void recapsUseOnlyCurrentlySharedTextAndWithdrawImmediatelyAfterEnding() {
    var h = travel("CIRCLE").habit();
    service.save(circleId, h.id(), owner.id, today.minusDays(1), input(0, "昨日看海", "CIRCLE"));
    service.save(circleId, h.id(), owner.id, today, input(0, "今天的秘密", "SELF"));
    service.save(circleId, h.id(), friend.id, today, new EntryInput(0L, "", "SELF", true));
    var finished = service.finish(circleId, h.id(), owner.id, new RevisionInput(0L));
    assertThat(finished.sharedRecap()).contains("昨日看海").doesNotContain("今天的秘密", "跳过", "friend");
    assertThat(finished.personalRecap()).contains("昨日看海", "今天的秘密");
    bad(() -> service.save(circleId, h.id(), owner.id, today, input(1, "结束后改写", "CIRCLE")), HttpStatus.BAD_REQUEST);
    var withdrawn = service.save(circleId, h.id(), owner.id, today.minusDays(1), input(1, "昨日看海", "SELF"));
    assertThat(withdrawn.sharedRecap()).doesNotContain("昨日看海");
    assertThat(withdrawn.personalRecap()).contains("昨日看海");
    var removed = service.delete(circleId, h.id(), owner.id, today.minusDays(1), 2L);
    assertThat(removed.personalRecap()).doesNotContain("昨日看海");
  }

  @Test void naturalExpiryCreatesRecapWithoutSchedulerAndMaintenancePersistsOnce() {
    var h = kind("DAILY");
    service.save(circleId, h.id(), owner.id, today, input(0, "晚风刚刚好", "CIRCLE"));
    when(clock.today()).thenReturn(today.plusDays(1));
    var detail = service.detail(circleId, h.id(), friend.id, null);
    assertThat(detail.habit().status()).isEqualTo("ENDED");
    assertThat(detail.sharedRecap()).contains("晚风刚刚好");
    assertThat(detail.habit().finishedAt()).isNotNull();
    service.maintain(circleId); var revision = habits.selectById(h.id()).revision;
    service.maintain(circleId); assertThat(habits.selectById(h.id()).revision).isEqualTo(revision);
    bad(() -> service.save(circleId, h.id(), friend.id, today, input(0, "迟到补写", "SELF")), HttpStatus.BAD_REQUEST);
  }

  @Test void permissionsMembershipBlocksAndCrossCircleIdsApplyToEveryRead() throws Exception {
    var h = kind("DAILY");
    service.save(circleId, h.id(), friend.id, today, input(0, "朋友的公开一句", "CIRCLE"));
    bad(() -> service.detail(circleId, h.id(), stranger.id, null), HttpStatus.NOT_FOUND);
    bad(() -> service.detail(otherCircle, h.id(), owner.id, null), HttpStatus.NOT_FOUND);
    bad(() -> service.current(circleId, stranger.id), HttpStatus.NOT_FOUND);
    mvc.perform(get("/api/circles/" + circleId + "/habits").with(user(p(stranger)))).andExpect(status().isNotFound());
    blocks.add(owner.id, friend.id);
    assertThat(service.detail(circleId, h.id(), owner.id, null).entries()).isEmpty();
    blocks.remove(owner.id, friend.id);
    assertThat(service.detail(circleId, h.id(), owner.id, null).entries()).hasSize(1);
    service.finish(circleId, h.id(), owner.id, new RevisionInput(0L));
    circles.removeMember(circleId, friend.id, owner.id, "验收成员权限");
    assertThat(service.detail(circleId, h.id(), owner.id, null).sharedRecap()).doesNotContain("朋友的公开一句");
    bad(() -> service.detail(circleId, h.id(), friend.id, null), HttpStatus.NOT_FOUND);
    bad(() -> service.delete(circleId, h.id(), friend.id, today, 1L), HttpStatus.NOT_FOUND);
  }

  @Test void weeklyAndTravelDateBoundariesAndManagementAreEnforced() {
    var weekly = kind("WEEKLY");
    service.save(circleId, weekly.id(), friend.id, weekly.startDate(), input(0, "这一周很好", "CIRCLE"));
    bad(() -> service.save(circleId, weekly.id(), friend.id, today, input(0, "第二个回答", "CIRCLE")), HttpStatus.BAD_REQUEST);
    bad(() -> service.edit(circleId, weekly.id(), friend.id, new EditInput(0L, "乱改", "乱改问题")), HttpStatus.FORBIDDEN);
    var edited = service.edit(circleId, weekly.id(), owner.id, new EditInput(0L, "这周聊聊", "最近想起什么？"));
    assertThat(edited.habit().prompt()).isEqualTo("最近想起什么？");
    bad(() -> service.finish(circleId, weekly.id(), owner.id, new RevisionInput(0L)), HttpStatus.CONFLICT);
    var h = travel("CIRCLE").habit();
    bad(() -> service.finish(circleId, h.id(), friend.id, new RevisionInput(0L)), HttpStatus.FORBIDDEN);
    bad(() -> service.save(circleId, h.id(), owner.id, today.plusDays(1), input(0, "未来", "SELF")), HttpStatus.BAD_REQUEST);
    bad(() -> service.save(circleId, h.id(), owner.id, today.minusDays(3), input(0, "越界", "SELF")), HttpStatus.BAD_REQUEST);
    service.save(circleId, h.id(), owner.id, today.minusDays(2), input(0, "出发日", "SELF"));
    when(clock.today()).thenReturn(today.plusDays(2));
    service.save(circleId, h.id(), owner.id, today.plusDays(2), input(0, "归程日", "CIRCLE"));
    assertThat(service.detail(circleId, h.id(), owner.id, null).myEntries()).hasSize(2);
    bad(() -> service.create(circleId, owner.id, new TravelInput("过长", "问题", today, today.plusDays(367), "CIRCLE")), HttpStatus.BAD_REQUEST);
  }

  @Test void archivedCirclesAreReadableButOnlyWithdrawalsRemainAllowed() {
    var h = kind("DAILY");
    service.save(circleId, h.id(), owner.id, today, input(0, "归档前的日常", "CIRCLE"));
    circles.archive(circleId, owner.id);
    assertThat(service.current(circleId, owner.id).items()).hasSize(2);
    assertThat(service.detail(circleId, h.id(), friend.id, null).habit().canWrite()).isFalse();
    bad(() -> service.create(circleId, owner.id, new TravelInput("新旅程", "问题", today, today, "SELF")), HttpStatus.BAD_REQUEST);
    bad(() -> service.save(circleId, h.id(), friend.id, today, input(0, "归档后新增", "SELF")), HttpStatus.BAD_REQUEST);
    service.save(circleId, h.id(), owner.id, today, input(1, "归档前的日常", "SELF"));
    assertThat(service.detail(circleId, h.id(), friend.id, null).entries()).isEmpty();
    service.delete(circleId, h.id(), owner.id, today, 2L);
    assertThat(service.detail(circleId, h.id(), owner.id, null).myEntries()).isEmpty();
  }

  @Test void httpValidationCsrfAndOwnershipNeverTrustClientAuthorFields() throws Exception {
    var h = kind("DAILY"); var base = "/api/circles/" + circleId + "/habits/" + h.id() + "/entries/" + today;
    mvc.perform(put(base).with(user(p(owner))).contentType("application/json").content(json.writeValueAsString(input(0, "无 CSRF", "CIRCLE"))))
      .andExpect(status().isForbidden());
    for (var invalid : List.of(input(0, " ", "SELF"), input(0, "字".repeat(501), "CIRCLE"), input(0, "公开", "PUBLIC"), input(-1, "负版本", "SELF")))
      mvc.perform(put(base).with(user(p(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(invalid)))
        .andExpect(status().isBadRequest());
    mvc.perform(put(base).with(user(p(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input(0, "本人原句", "SELF"))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.myEntries[0].authorId").value(owner.id));
    mvc.perform(delete(base).param("revision", "1").with(user(p(friend))).with(csrf())).andExpect(status().isNotFound());
    assertThat(service.detail(circleId, h.id(), owner.id, null).myEntries()).hasSize(1);
  }

  @Test void listsAndEntriesArePaginatedAndPrivateRowsDoNotAffectPeerCursors() {
    var h = travel("CIRCLE").habit();
    for (int i = 0; i < 23; i++) service.create(circleId, owner.id, new TravelInput("行程" + i, "问题", today, today, i % 2 == 0 ? "SELF" : "CIRCLE"));
    var own = service.list(circleId, owner.id, null);
    assertThat(own.items()).hasSize(20); assertThat(own.nextCursor()).isNotNull();
    assertThat(service.list(circleId, owner.id, own.nextCursor()).items()).hasSize(4);
    var peer = service.list(circleId, friend.id, null);
    assertThat(peer.items()).hasSize(12); assertThat(peer.nextCursor()).isNull();
    for (int i = 0; i < 52; i++) {
      var u = account("page" + i); circles.addMember(circleId, u.id, "MEMBER");
      service.save(circleId, h.id(), u.id, today, input(0, "共享" + i, "CIRCLE"));
    }
    var page = service.detail(circleId, h.id(), owner.id, null);
    assertThat(page.entries()).hasSize(50); assertThat(page.nextCursor()).isNotNull();
    var rest = service.detail(circleId, h.id(), owner.id, page.nextCursor());
    assertThat(rest.entries()).hasSize(2); assertThat(rest.nextCursor()).isNull();
    var done = service.finish(circleId, h.id(), owner.id, new RevisionInput(0L));
    assertThat(done.sharedRecap()).contains("共享0", "共享51");
  }
}
