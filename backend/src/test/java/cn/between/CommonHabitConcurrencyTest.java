package cn.between;

import static cn.between.habit.HabitContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.when;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.habit.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(properties = {"between.habits.scheduling-enabled=false", "between.email.enabled=false"})
@ActiveProfiles("test")
class CommonHabitConcurrencyTest {
  @Autowired HabitService service;
  @Autowired HabitEntryMapper entries;
  @Autowired CommonHabitMapper habits;
  @Autowired AppUserMapper users;
  @Autowired CircleMapper circleRows;
  @Autowired CircleService circles;
  @MockitoBean HabitClock clock;
  AppUser owner; Long circleId;
  LocalDate date = LocalDate.of(2026, 11, 27);

  @BeforeEach void setup() {
    when(clock.today()).thenReturn(date); when(clock.now()).thenReturn(date.atTime(4, 0));
    owner = new AppUser(); owner.username = "habitrace_" + UUID.randomUUID().toString().substring(0, 15);
    owner.displayName = "并发验收"; owner.passwordHash = "hash"; owner.avatarColor = "sage";
    owner.bio = ""; owner.authVersion = 0L; owner.createdAt = date.atStartOfDay(); users.insert(owner);
    circleId = circles.create(owner.id, "共同习惯并发验收", "", "forest").id();
  }
  @AfterEach void cleanup() { if (circleId != null) circleRows.deleteById(circleId); if (owner != null) users.deleteById(owner.id); }
  @FunctionalInterface interface Action { Object run(); }
  List<Object> race(Action a, Action b) throws Exception {
    var barrier = new CyclicBarrier(2); var pool = Executors.newFixedThreadPool(2);
    try {
      var tasks = List.of(a, b).stream().map(call -> pool.submit(() -> {
        barrier.await(10, TimeUnit.SECONDS);
        try { return call.run(); } catch (ApiException e) { return e.status.value(); }
      })).toList();
      return List.of(tasks.get(0).get(30, TimeUnit.SECONDS), tasks.get(1).get(30, TimeUnit.SECONDS));
    } finally { pool.shutdownNow(); }
  }
  HabitView daily() { return service.current(circleId, owner.id).items().stream().filter(h -> h.kind().equals("DAILY")).findFirst().orElseThrow(); }

  @Test void concurrentPreparationCreatesExactlyOnePeriodOfEachKind() throws Exception {
    var result = race(() -> service.current(circleId, owner.id), () -> service.current(circleId, owner.id));
    assertThat(result).allMatch(HabitPage.class::isInstance);
    assertThat(habits.selectCount(new QueryWrapper<CommonHabit>().eq("circle_id", circleId))).isEqualTo(2);
    assertThat(((HabitPage) result.getFirst()).items()).extracting(HabitView::id)
      .containsExactlyElementsOf(((HabitPage) result.getLast()).items().stream().map(HabitView::id).toList());
  }
  @Test void simultaneousFirstSavesAndEditsHaveOneWinnerWithoutOverwriting() throws Exception {
    var h = daily();
    var result = race(() -> service.save(circleId, h.id(), owner.id, date, new EntryInput(0L, "第一次", "SELF", false)),
      () -> service.save(circleId, h.id(), owner.id, date, new EntryInput(0L, "另一次", "CIRCLE", false)));
    assertThat(result.stream().filter(Detail.class::isInstance)).hasSize(1); assertThat(result).contains(409);
    assertThat(entries.selectCount(new QueryWrapper<HabitEntry>().eq("habit_id", h.id()))).isEqualTo(1);
    var edited = race(() -> service.save(circleId, h.id(), owner.id, date, new EntryInput(1L, "修改甲", "SELF", false)),
      () -> service.save(circleId, h.id(), owner.id, date, new EntryInput(1L, "修改乙", "SELF", false)));
    assertThat(edited.stream().filter(Detail.class::isInstance)).hasSize(1); assertThat(edited).contains(409);
    assertThat(service.detail(circleId, h.id(), owner.id, null).myEntries().getFirst().revision()).isEqualTo(2);
  }
  @Test void finishingAndWritingSerializeAndRecapMatchesCommittedRecord() throws Exception {
    var h = daily();
    var result = race(() -> service.finish(circleId, h.id(), owner.id, new RevisionInput(0L)),
      () -> service.save(circleId, h.id(), owner.id, date, new EntryInput(0L, "结束前的句子", "CIRCLE", false)));
    var finalState = service.detail(circleId, h.id(), owner.id, null);
    assertThat(finalState.habit().status()).isEqualTo("ENDED");
    if (finalState.myEntries().isEmpty()) { assertThat(result).contains(400); assertThat(finalState.sharedRecap()).doesNotContain("结束前的句子"); }
    else { assertThat(result).allMatch(Detail.class::isInstance); assertThat(finalState.sharedRecap()).contains("结束前的句子"); }
    assertThatThrownBy(() -> service.save(circleId, h.id(), owner.id, date, new EntryInput(0L, "结束后写入", "CIRCLE", false)))
      .isInstanceOf(ApiException.class);
  }
}
