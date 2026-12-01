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
import cn.between.safety.BlockService;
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
class MemoryTimelineIntegrationTest {

  @Autowired
  MemoryTimelineService timeline;

  @Autowired
  PostService posts;

  @Autowired
  PostMapper rows;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleService circles;

  @Autowired
  BlockService blocks;

  @Autowired
  MockMvc mvc;

  private AppUser owner, friend, stranger;
  private Long circleId, outsideCircle;

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    stranger = account("other");
    circleId = circles
      .create(owner.id, "时间轴圈子", "只属于圈友", "forest")
      .id();
    circles.addMember(circleId, friend.id, "MEMBER");
    outsideCircle = circles.create(stranger.id, "陌生圈子", "", "forest").id();
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = name + System.nanoTime();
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

  private Long memory(AppUser user, Long circle, LocalDate date, String title) {
    return posts
      .create(
        user.id,
        new PostInput(
          "MEMORY",
          circle == null ? "SELF" : "CIRCLE",
          circle,
          title,
          "回忆正文",
          date,
          date == null ? "那个夏天" : "",
          "",
          "",
          List.of()
        )
      )
      .id();
  }

  @Test
  void usesOccurrenceDateNotNewRecordIdAndDoesNotInventDates() {
    var newerEvent = memory(
      owner,
      circleId,
      LocalDate.of(2025, 5, 1),
      "去年春天"
    );
    var laterWritten = memory(
      owner,
      circleId,
      LocalDate.of(2019, 1, 2),
      "今天补录旧事"
    );
    var undated = memory(owner, circleId, null, "只有模糊时间");
    var page = timeline.page(owner.id, null, "timeline", null, null, null);
    assertThat(page.items())
      .extracting(item -> item.id())
      .containsExactly(newerEvent, laterWritten);
    assertThat(page.years()).containsExactly(2025, 2019);
    assertThat(page.undatedCount()).isEqualTo(1);
    var pending = timeline.page(owner.id, null, "undated", null, null, null);
    assertThat(pending.items())
      .extracting(item -> item.id())
      .containsExactly(undated);
    assertThat(pending.items().getFirst().occurredOn()).isNull();
  }

  @Test
  void listYearsAndCountsNeverLeakOtherCirclePrivateOrHiddenRecords()
    throws Exception {
    var visible = memory(
      friend,
      circleId,
      LocalDate.of(2024, 5, 5),
      "圈友记录"
    );
    var own = memory(owner, null, LocalDate.of(2023, 1, 1), "自己私密");
    memory(friend, null, LocalDate.of(2011, 1, 1), "朋友私密不可读");
    memory(stranger, outsideCircle, LocalDate.of(1999, 1, 1), "圈外不可读");
    memory(stranger, outsideCircle, null, "圈外未注明日期");
    var hidden = memory(owner, circleId, LocalDate.of(2008, 1, 1), "隐藏记录");
    rows.update(
      null,
      new UpdateWrapper<Post>().eq("id", hidden).set("moderation_hidden", true)
    );
    var page = timeline.page(owner.id, null, "timeline", null, null, null);
    assertThat(page.items())
      .extracting(item -> item.id())
      .containsExactly(visible, own);
    assertThat(page.years()).containsExactly(2024, 2023);
    assertThat(page.undatedCount()).isZero();
    mvc
      .perform(
        get("/api/memories")
          .param("circleId", outsideCircle.toString())
          .with(user(principal(owner)))
      )
      .andExpect(status().isNotFound());
    mvc.perform(get("/api/memories")).andExpect(status().isUnauthorized());
  }

  @Test
  void blockAndLeavingImmediatelyRemoveRecordsAndYearMetadata() {
    memory(friend, circleId, LocalDate.of(2024, 1, 1), "朋友回忆");
    memory(friend, circleId, null, "待补回忆");
    blocks.add(owner.id, friend.id);
    assertThat(
      timeline.page(owner.id, null, "timeline", null, null, null).years()
    ).isEmpty();
    assertThat(
      timeline.page(owner.id, null, "undated", null, null, null).items()
    ).isEmpty();
    blocks.remove(owner.id, friend.id);
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    assertThat(
      timeline.page(friend.id, null, "timeline", null, null, null).items()
    ).isEmpty();
    assertThat(
      timeline.page(friend.id, null, "timeline", null, null, null).years()
    ).isEmpty();
  }

  @Test
  void sameOccurrenceDatePaginatesWithoutDuplicatesAndCursorCannotChangeMode() {
    var ids = new ArrayList<Long>();
    for (int index = 0; index < 15; index++) ids.add(
      memory(owner, circleId, LocalDate.of(2020, 3, 4), "分页 " + index)
    );
    var first = timeline.page(owner.id, null, "timeline", null, null, null);
    var second = timeline.page(
      owner.id,
      null,
      "timeline",
      null,
      null,
      first.nextCursor()
    );
    assertThat(first.items()).hasSize(12);
    assertThat(second.items()).hasSize(3);
    var received = new HashSet<Long>();
    first.items().forEach(item -> received.add(item.id()));
    second.items().forEach(item -> received.add(item.id()));
    assertThat(received).containsExactlyInAnyOrderElementsOf(ids);
    assertThat(second.nextCursor()).isNull();
    assertThatThrownBy(() ->
      timeline.page(owner.id, null, "undated", null, null, first.nextCursor())
    ).isInstanceOf(ApiException.class);
  }

  @Test
  void onThisDayOnlyIncludesMatchingPreviousYears() {
    var today = LocalDate.now(ZoneId.of("Asia/Shanghai"));
    var previous = memory(owner, circleId, today.minusYears(1), "去年今天");
    memory(owner, circleId, today, "今年今天");
    memory(owner, circleId, today.minusYears(1).minusDays(1), "另一日");
    memory(owner, circleId, null, "时间不清楚");
    var page = timeline.page(owner.id, null, "on-this-day", null, null, null);
    assertThat(page.today()).isEqualTo(today);
    assertThat(page.items())
      .extracting(item -> item.id())
      .containsExactly(previous);
  }

  @Test
  void yearAndSearchFilteringRespectSharedQueriesAndExcludeNotes() {
    var match = memory(owner, circleId, LocalDate.of(2021, 7, 1), "一起看海");
    memory(owner, circleId, LocalDate.of(2023, 7, 1), "一起爬山");
    posts.create(
      owner.id,
      new PostInput(
        "NOTE",
        "CIRCLE",
        circleId,
        "看海日常",
        "不应被当共同回忆",
        LocalDate.of(2021, 8, 1),
        "",
        "",
        "",
        List.of()
      )
    );
    var page = timeline.page(
      owner.id,
      circleId,
      "timeline",
      2021,
      "看海",
      null
    );
    assertThat(page.items())
      .extracting(item -> item.id())
      .containsExactly(match);
    assertThat(page.years()).containsExactly(2021);
  }

  @Test
  void undatedPaginationAndInvalidRequestsDoNotReturnFalseEmptyResults()
    throws Exception {
    for (int index = 0; index < 13; index++) memory(
      owner,
      circleId,
      null,
      "旧故事 " + index
    );
    var first = timeline.page(owner.id, null, "undated", null, null, null);
    assertThat(first.items()).hasSize(12);
    assertThat(first.undatedCount()).isEqualTo(13);
    assertThat(
      timeline
        .page(owner.id, null, "undated", null, null, first.nextCursor())
        .items()
    ).hasSize(1);
    for (String cursor : List.of("bad", "' OR 1=1", "a".repeat(121))) {
      mvc
        .perform(
          get("/api/memories")
            .param("cursor", cursor)
            .with(user(principal(owner)))
        )
        .andExpect(status().isBadRequest());
    }
    mvc
      .perform(
        get("/api/memories")
          .param("mode", "wrong")
          .with(user(principal(owner)))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        get("/api/memories")
          .param("year", "100")
          .with(user(principal(owner)))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        get("/api/memories")
          .param("mode", "undated")
          .param("year", "2020")
          .with(user(principal(owner)))
      )
      .andExpect(status().isBadRequest());
  }
}
