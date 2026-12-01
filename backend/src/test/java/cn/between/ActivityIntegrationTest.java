package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.activity.*;
import cn.between.activity.ActivityContracts.*;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.time.temporal.ChronoUnit;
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
class ActivityIntegrationTest {

  @Autowired
  ActivityService activities;

  @Autowired
  CircleActivityMapper rows;

  @Autowired
  ActivityRsvpMapper rsvps;

  @Autowired
  CircleMemberMapper members;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleService circles;
  @Autowired
  cn.between.circle.JoinRequestService joinRequests;

  @Autowired
  BlockService blocks;

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  private AppUser owner, friend, admin, stranger;
  private Long circleId, outsideCircle;

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    admin = account("admin");
    stranger = account("outside");
    circleId = circles.create(owner.id, "活动验收圈子", "私密", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    circles.addMember(circleId, admin.id, "ADMIN");
    outsideCircle = circles.create(stranger.id, "无关圈子", "", "forest").id();
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = "act_" + name + System.nanoTime();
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

  private OffsetDateTime future() {
    return OffsetDateTime.now(ZoneOffset.UTC)
      .truncatedTo(ChronoUnit.MINUTES)
      .plusDays(2);
  }

  private Create input(String title, OffsetDateTime start) {
    return new Create(
      title,
      "一起见面",
      start,
      start.plusHours(2),
      "河边",
      UUID.randomUUID().toString()
    );
  }

  private ActivityView make(AppUser user) {
    return activities.create(circleId, user.id, input("周末小聚", future()));
  }

  private Edit edit(ActivityView item, String title) {
    return new Edit(
      title,
      item.description(),
      item.startsAt(),
      item.endsAt(),
      item.location(),
      item.revision()
    );
  }

  private String path(long id) {
    return "/api/circles/" + circleId + "/activities/" + id;
  }

  @Test
  void futureAfter2038AndMaximumDurationAreStoredWithoutTimestampOverflow() {
    var start = OffsetDateTime.parse("2040-06-01T18:00:00+08:00");
    var created = activities.create(
      circleId,
      owner.id,
      new Create(
        "几年后的重聚",
        "",
        start,
        start.plusDays(7),
        "",
        UUID.randomUUID().toString()
      )
    );
    var read = activities.detail(circleId, created.id(), friend.id);
    assertThat(read.startsAt().toInstant()).isEqualTo(start.toInstant());
    assertThat(read.endsAt().toInstant()).isEqualTo(
      start.plusDays(7).toInstant()
    );
    assertThat(read.phase()).isEqualTo("UPCOMING");
  }

  private void code(Runnable call, HttpStatus status) {
    assertThatThrownBy(call::run).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.status).isEqualTo(status)
    );
  }

  @Test
  void membersCreatePrivateActivitiesWithoutAutomaticallyEnrolling()
    throws Exception {
    var created = activities.create(
      circleId,
      friend.id,
      input("  周末再见  ", future())
    );
    assertThat(created.creator().id()).isEqualTo(friend.id);
    assertThat(created.title()).isEqualTo("周末再见");
    assertThat(created.myResponse()).isNull();
    assertThat(created.goingCount()).isZero();
    assertThat(created.startsAt().getOffset()).isEqualTo(ZoneOffset.UTC);
    assertThat(created.canEdit()).isTrue();
    assertThat(
      activities.detail(circleId, created.id(), owner.id).canEdit()
    ).isTrue();
    assertThat(
      activities.detail(circleId, created.id(), admin.id).canEdit()
    ).isTrue();
    var serialized = json.writeValueAsString(created);
    assertThat(serialized).doesNotContain(
      "requestKey",
      "requestHash",
      "passwordHash",
      "email"
    );
    assertThat(activities.list(circleId, owner.id, "upcoming", null).items())
      .extracting(ActivityView::id)
      .containsExactly(created.id());
  }

  @Test
  void editingIsCreatorOrManagerOnlyAndKeepsAllResponses() {
    var created = make(owner);
    activities.respond(circleId, created.id(), friend.id, "GOING");
    code(
      () ->
        activities.edit(
          circleId,
          created.id(),
          friend.id,
          edit(created, "越权")
        ),
      HttpStatus.FORBIDDEN
    );
    var updated = activities.edit(
      circleId,
      created.id(),
      admin.id,
      edit(created, "一起去看海")
    );
    assertThat(updated.title()).isEqualTo("一起去看海");
    assertThat(updated.revision()).isEqualTo(1);
    assertThat(updated.goingCount()).isEqualTo(1);
    assertThat(
      activities.detail(circleId, updated.id(), friend.id).myResponse()
    ).isEqualTo("GOING");
    var byFriend = make(friend);
    assertThat(
      activities
        .edit(circleId, byFriend.id(), friend.id, edit(byFriend, "自己修改"))
        .title()
    ).isEqualTo("自己修改");
  }

  @Test
  void everyReadAndWriteRejectsOutsidersAndWrongCircle() throws Exception {
    var created = make(owner);
    code(
      () -> activities.list(circleId, stranger.id, "upcoming", null),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.detail(circleId, created.id(), stranger.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.participants(
          circleId,
          created.id(),
          stranger.id,
          "GOING",
          null
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.memory(circleId, created.id(), stranger.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.respond(circleId, created.id(), stranger.id, "GOING"),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.withdraw(circleId, created.id(), stranger.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.create(circleId, stranger.id, input("外人", future())),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.edit(
          circleId,
          created.id(),
          stranger.id,
          edit(created, "外人")
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.cancel(
          circleId,
          created.id(),
          stranger.id,
          new Cancel(0L, "")
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.complete(circleId, created.id(), stranger.id, 0L),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.detail(outsideCircle, created.id(), stranger.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.respond(outsideCircle, created.id(), stranger.id, "GOING"),
      HttpStatus.NOT_FOUND
    );
    mvc
      .perform(get(path(created.id())).with(user(principal(stranger))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get(path(created.id()) + "/responses").with(user(principal(stranger)))
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get(path(created.id()) + "/memory-template").with(
          user(principal(stranger))
        )
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void authenticationCsrfAndHttpValidationAreEnforced() throws Exception {
    var created = make(owner);
    mvc.perform(get(path(created.id()))).andExpect(status().isUnauthorized());
    mvc
      .perform(
        put(path(created.id()) + "/response")
          .with(user(principal(owner)))
          .contentType("application/json")
          .content("{\"response\":\"GOING\"}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        put(path(created.id()) + "/response")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"response\":\"EVERYONE\"}")
      )
      .andExpect(status().isBadRequest());
    var valid = json.writeValueAsString(input("有效请求", future()));
    mvc
      .perform(
        post("/api/circles/" + circleId + "/activities")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content(valid)
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.phase").value("UPCOMING"));
    var withoutOffset =
      (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(valid);
    withoutOffset.put("startsAt", future().toLocalDateTime().toString());
    mvc
      .perform(
        post("/api/circles/" + circleId + "/activities")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(withoutOffset))
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void rejectsBadRangesSecondsLengthsKeysAndEnums() {
    var start = future();
    for (var invalid : List.of(
      new Create(
        " ",
        "",
        start,
        start.plusHours(1),
        "",
        UUID.randomUUID().toString()
      ),
      new Create(
        "x".repeat(81),
        "",
        start,
        start.plusHours(1),
        "",
        UUID.randomUUID().toString()
      ),
      new Create(
        "x",
        "d".repeat(2001),
        start,
        start.plusHours(1),
        "",
        UUID.randomUUID().toString()
      ),
      new Create("x", "", start, start, "", UUID.randomUUID().toString()),
      new Create(
        "x",
        "",
        start,
        start.minusHours(1),
        "",
        UUID.randomUUID().toString()
      ),
      new Create(
        "x",
        "",
        start,
        start.plusDays(8),
        "",
        UUID.randomUUID().toString()
      ),
      input("x", start.withSecond(1)),
      input("x", start.withYear(1999)),
      input("x", start.withYear(2101)),
      new Create("x", "", start, start.plusHours(1), "", "not-a-key")
    )) {
      code(
        () -> activities.create(circleId, owner.id, invalid),
        HttpStatus.BAD_REQUEST
      );
    }
    var created = make(owner);
    code(
      () -> activities.respond(circleId, created.id(), friend.id, "yes"),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.participants(circleId, created.id(), owner.id, "none", null),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.participants(circleId, created.id(), owner.id, "GOING", 0L),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.list(circleId, owner.id, "all", null),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void normalizedIdempotentCreateCannotDuplicateOrReuseKeyForOtherContent() {
    var original = input("  小聚  ", future());
    var first = activities.create(circleId, owner.id, original);
    var offset = new Create(
      "小聚",
      original.description(),
      original.startsAt().withOffsetSameInstant(ZoneOffset.ofHours(8)),
      original.endsAt().withOffsetSameInstant(ZoneOffset.ofHours(8)),
      original.location(),
      original.requestKey()
    );
    assertThat(activities.create(circleId, owner.id, offset).id()).isEqualTo(
      first.id()
    );
    assertThat(
      rows.selectCount(
        new QueryWrapper<CircleActivity>().eq("circle_id", circleId)
      )
    ).isEqualTo(1);
    code(
      () ->
        activities.create(
          circleId,
          owner.id,
          new Create(
            "另一件事",
            original.description(),
            original.startsAt(),
            original.endsAt(),
            original.location(),
            original.requestKey()
          )
        ),
      HttpStatus.CONFLICT
    );
    activities.edit(circleId, first.id(), owner.id, edit(first, "新版约定"));
    assertThat(
      activities.create(circleId, owner.id, original).title()
    ).isEqualTo("新版约定");
  }

  @Test
  void staleRevisionCannotOverwriteEditCancelOrComplete() {
    var first = make(owner);
    var updated = activities.edit(
      circleId,
      first.id(),
      owner.id,
      edit(first, "最新约定")
    );
    code(
      () ->
        activities.edit(
          circleId,
          first.id(),
          admin.id,
          edit(first, "旧浏览器覆盖")
        ),
      HttpStatus.CONFLICT
    );
    code(
      () ->
        activities.cancel(
          circleId,
          first.id(),
          admin.id,
          new Cancel(first.revision(), "旧版本")
        ),
      HttpStatus.CONFLICT
    );
    code(
      () ->
        activities.complete(circleId, first.id(), owner.id, first.revision()),
      HttpStatus.CONFLICT
    );
    assertThat(
      activities.detail(circleId, first.id(), friend.id).title()
    ).isEqualTo(updated.title());
  }

  @Test
  void responseIsIdempotentThreeStateAndIndependentFromActivityRevision() {
    var created = make(owner);
    for (int index = 0; index < 4; index++) activities.respond(
      circleId,
      created.id(),
      friend.id,
      "GOING"
    );
    var going = activities.detail(circleId, created.id(), friend.id);
    assertThat(going.goingCount()).isEqualTo(1);
    assertThat(going.revision()).isZero();
    assertThat(
      rsvps.selectCount(
        new QueryWrapper<ActivityRsvp>().eq("activity_id", created.id())
      )
    ).isEqualTo(1);
    var tentative = activities.respond(
      circleId,
      created.id(),
      friend.id,
      "TENTATIVE"
    );
    assertThat(tentative.goingCount()).isZero();
    assertThat(tentative.tentativeCount()).isEqualTo(1);
    var declined = activities.respond(
      circleId,
      created.id(),
      friend.id,
      "DECLINED"
    );
    assertThat(declined.tentativeCount()).isZero();
    assertThat(declined.declinedCount()).isEqualTo(1);
    assertThat(declined.myResponse()).isEqualTo("DECLINED");
    activities.withdraw(circleId, created.id(), friend.id);
    var withdrawn = activities.withdraw(circleId, created.id(), friend.id);
    assertThat(withdrawn.myResponse()).isNull();
    assertThat(withdrawn.declinedCount()).isZero();
    assertThat(
      activities
        .edit(
          circleId,
          created.id(),
          owner.id,
          edit(created, "报名不会顶掉版本")
        )
        .revision()
    ).isEqualTo(1);
  }

  @Test
  void cancelledActivitiesKeepHistoryButNeverAllowRsvpMemoryOrReopen() {
    var created = make(owner);
    activities.respond(circleId, created.id(), friend.id, "GOING");
    var cancelled = activities.cancel(
      circleId,
      created.id(),
      admin.id,
      new Cancel(0L, "  临时有事  ")
    );
    assertThat(cancelled.phase()).isEqualTo("CANCELLED");
    assertThat(cancelled.cancelReason()).isEqualTo("临时有事");
    assertThat(cancelled.goingCount()).isEqualTo(1);
    assertThat(cancelled.canRespond()).isFalse();
    assertThat(cancelled.canWriteMemory()).isFalse();
    assertThat(cancelled.canEdit()).isFalse();
    assertThat(
      activities.list(circleId, friend.id, "upcoming", null).items()
    ).isEmpty();
    assertThat(activities.list(circleId, friend.id, "cancelled", null).items())
      .extracting(ActivityView::id)
      .containsExactly(created.id());
    code(
      () -> activities.respond(circleId, created.id(), friend.id, "DECLINED"),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.withdraw(circleId, created.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.memory(circleId, created.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.edit(
          circleId,
          created.id(),
          owner.id,
          edit(cancelled, "重开")
        ),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void ongoingAndFinishedPhasesHaveCorrectActionsAndMemoryDate() {
    var ongoing = activities.create(
      circleId,
      owner.id,
      input(
        "今晚碰面",
        OffsetDateTime.now(ZoneOffset.UTC)
          .truncatedTo(ChronoUnit.MINUTES)
          .minusMinutes(10)
      )
    );
    assertThat(ongoing.phase()).isEqualTo("ONGOING");
    assertThat(ongoing.canComplete()).isTrue();
    assertThat(ongoing.canEdit()).isFalse();
    activities.respond(circleId, ongoing.id(), friend.id, "GOING");
    code(
      () -> activities.complete(circleId, ongoing.id(), friend.id, 0L),
      HttpStatus.FORBIDDEN
    );
    code(
      () -> activities.memory(circleId, ongoing.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    var completed = activities.complete(circleId, ongoing.id(), admin.id, 0L);
    assertThat(completed.phase()).isEqualTo("FINISHED");
    assertThat(completed.status()).isEqualTo("COMPLETED");
    assertThat(completed.canWriteMemory()).isTrue();
    assertThat(completed.canRespond()).isFalse();
    var template = activities.memory(circleId, ongoing.id(), friend.id);
    assertThat(template.title()).isEqualTo("今晚碰面");
    assertThat(template.location()).isEqualTo("河边");
    assertThat(template.occurredOn()).isEqualTo(
      ongoing
        .startsAt()
        .atZoneSameInstant(ZoneId.of("Asia/Shanghai"))
        .toLocalDate()
    );
    code(
      () -> activities.respond(circleId, ongoing.id(), friend.id, "TENTATIVE"),
      HttpStatus.BAD_REQUEST
    );
    var upcoming = make(owner);
    code(
      () -> activities.complete(circleId, upcoming.id(), owner.id, 0L),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void pastActivitiesAutomaticallyFinishAndUseShanghaiStartDayWithoutMutatingHistory() {
    var start = OffsetDateTime.parse("2024-05-01T23:30:00+08:00");
    var past = activities.create(
      circleId,
      owner.id,
      input("那天的夜游", start)
    );
    assertThat(past.phase()).isEqualTo("FINISHED");
    assertThat(past.status()).isEqualTo("PLANNED");
    assertThat(past.canWriteMemory()).isTrue();
    assertThat(past.canCancel()).isFalse();
    assertThat(
      activities.memory(circleId, past.id(), friend.id).occurredOn()
    ).isEqualTo(LocalDate.of(2024, 5, 1));
    assertThat(activities.list(circleId, owner.id, "past", null).items())
      .extracting(ActivityView::id)
      .containsExactly(past.id());
    code(
      () -> activities.withdraw(circleId, past.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.cancel(circleId, past.id(), owner.id, new Cancel(0L, "")),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void editingCannotMoveActivityIntoPastAndStartBoundaryClosesEditor() {
    var created = make(owner);
    var past = OffsetDateTime.now(ZoneOffset.UTC)
      .truncatedTo(ChronoUnit.MINUTES)
      .minusHours(1);
    code(
      () ->
        activities.edit(
          circleId,
          created.id(),
          owner.id,
          new Edit("倒退时间", "", past, past.plusHours(2), "", 0L)
        ),
      HttpStatus.BAD_REQUEST
    );
    rows.update(
      null,
      new UpdateWrapper<CircleActivity>()
        .eq("id", created.id())
        .set("starts_at", LocalDateTime.now(Clock.systemUTC()).minusMinutes(1))
    );
    assertThat(
      activities.detail(circleId, created.id(), owner.id).canEdit()
    ).isFalse();
    code(
      () ->
        activities.edit(
          circleId,
          created.id(),
          owner.id,
          edit(created, "开始后覆盖")
        ),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void archiveIsReadOnlyForActivitiesResponsesAndMemoryTemplate() {
    var future = make(owner);
    var past = activities.create(
      circleId,
      owner.id,
      input("旧活动", OffsetDateTime.parse("2024-01-01T12:00:00+08:00"))
    );
    activities.respond(circleId, future.id(), friend.id, "GOING");
    circles.archive(circleId, owner.id);
    var visible = activities.detail(circleId, future.id(), friend.id);
    assertThat(visible.canEdit()).isFalse();
    assertThat(visible.canCancel()).isFalse();
    assertThat(visible.canRespond()).isFalse();
    assertThat(
      activities.list(circleId, owner.id, "upcoming", null).items()
    ).hasSize(1);
    assertThat(
      activities
        .participants(circleId, future.id(), friend.id, "GOING", null)
        .items()
    ).hasSize(1);
    assertThat(
      activities.detail(circleId, past.id(), friend.id).canWriteMemory()
    ).isFalse();
    code(
      () -> activities.create(circleId, owner.id, input("归档后", future())),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.edit(
          circleId,
          future.id(),
          owner.id,
          edit(future, "归档后")
        ),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.cancel(circleId, future.id(), owner.id, new Cancel(0L, "")),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.complete(circleId, future.id(), owner.id, 0L),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.respond(circleId, future.id(), friend.id, "DECLINED"),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.withdraw(circleId, future.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> activities.memory(circleId, past.id(), friend.id),
      HttpStatus.BAD_REQUEST
    );
    circles.restore(circleId, owner.id);
    assertThat(
      activities.detail(circleId, future.id(), friend.id).canRespond()
    ).isTrue();
  }

  @Test
  void removedMembersLoseAllAccessAndTheirResponsesNeverReturnOnRejoin() {
    var owned = make(owner);
    var authored = make(friend);
    activities.respond(circleId, owned.id(), friend.id, "GOING");
    var before = members
      .selectOne(
        new QueryWrapper<CircleMember>()
          .eq("circle_id", circleId)
          .eq("user_id", friend.id)
      )
      .id;
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    assertThat(
      activities.detail(circleId, owned.id(), owner.id).goingCount()
    ).isZero();
    assertThat(
      rsvps.selectCount(
        new QueryWrapper<ActivityRsvp>().eq("member_id", before)
      )
    ).isZero();
    code(
      () -> activities.detail(circleId, owned.id(), friend.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.edit(
          circleId,
          authored.id(),
          friend.id,
          edit(authored, "退圈后")
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.participants(circleId, owned.id(), friend.id, "GOING", null),
      HttpStatus.NOT_FOUND
    );
    var invite = circles.invite(circleId, owner.id);
    var request = circles.request(invite.token(), friend.id, "重新入圈");
    joinRequests.decision(circleId, request.id(), owner.id, "APPROVE", "");
    assertThat(
      activities.detail(circleId, owned.id(), friend.id).myResponse()
    ).isNull();
    assertThat(
      activities
        .respond(circleId, owned.id(), friend.id, "TENTATIVE")
        .tentativeCount()
    ).isEqualTo(1);
  }

  @Test
  void blockFilteringAppliesToActivitiesParticipantsAndCountsInBothDirections() {
    var created = make(owner);
    var blocked = make(friend);
    activities.respond(circleId, created.id(), owner.id, "GOING");
    activities.respond(circleId, created.id(), friend.id, "GOING");
    activities.respond(circleId, created.id(), admin.id, "TENTATIVE");
    blocks.add(owner.id, friend.id);
    assertThat(
      activities.detail(circleId, created.id(), owner.id).goingCount()
    ).isEqualTo(1);
    assertThat(
      activities
        .participants(circleId, created.id(), owner.id, "GOING", null)
        .items()
    )
      .extracting(p -> p.user().id())
      .containsExactly(owner.id);
    assertThat(activities.list(circleId, owner.id, "upcoming", null).items())
      .extracting(ActivityView::id)
      .containsExactly(created.id());
    code(
      () -> activities.detail(circleId, blocked.id(), owner.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        activities.participants(
          circleId,
          created.id(),
          friend.id,
          "GOING",
          null
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> activities.respond(circleId, created.id(), friend.id, "GOING"),
      HttpStatus.NOT_FOUND
    );
    blocks.remove(owner.id, friend.id);
    assertThat(
      activities.detail(circleId, created.id(), owner.id).goingCount()
    ).isEqualTo(2);
  }

  @Test
  void listPaginationIsStableForEqualTimesAndCursorCannotCrossScope() {
    var start = future();
    var expected = new ArrayList<Long>();
    for (int index = 0; index < 14; index++) expected.add(
      activities
        .create(circleId, owner.id, input("第" + index + "次见面", start))
        .id()
    );
    var first = activities.list(circleId, friend.id, "upcoming", null);
    assertThat(first.items()).hasSize(12);
    assertThat(first.nextCursor()).isNotBlank();
    var next = activities.list(
      circleId,
      friend.id,
      "upcoming",
      first.nextCursor()
    );
    var ids = new ArrayList<>(
      first.items().stream().map(ActivityView::id).toList()
    );
    ids.addAll(next.items().stream().map(ActivityView::id).toList());
    assertThat(ids).containsExactlyElementsOf(expected);
    assertThat(next.nextCursor()).isNull();
    code(
      () -> activities.list(circleId, friend.id, "past", first.nextCursor()),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        activities.list(
          outsideCircle,
          stranger.id,
          "upcoming",
          first.nextCursor()
        ),
      HttpStatus.BAD_REQUEST
    );
    for (var invalid : List.of(
      "?",
      "a".repeat(181),
      Base64.getUrlEncoder().encodeToString("v1|1|upcoming|bad|-1".getBytes())
    ))
      code(
        () -> activities.list(circleId, friend.id, "upcoming", invalid),
        HttpStatus.BAD_REQUEST
      );
  }

  @Test
  void pastPaginationIsReverseChronologicalAndPreservesEqualTimeIds() {
    var ids = new ArrayList<Long>();
    var old = OffsetDateTime.parse("2024-06-01T12:00:00+08:00");
    for (int index = 0; index < 14; index++) ids.add(
      activities.create(circleId, owner.id, input("旧聚会" + index, old)).id()
    );
    Collections.reverse(ids);
    var first = activities.list(circleId, owner.id, "past", null);
    var next = activities.list(circleId, owner.id, "past", first.nextCursor());
    var all = new ArrayList<>(
      first.items().stream().map(ActivityView::id).toList()
    );
    all.addAll(next.items().stream().map(ActivityView::id).toList());
    assertThat(all).containsExactlyElementsOf(ids);
  }

  @Test
  void participantPaginationUsesCurrentMemberIdsAndNeverDuplicates() {
    var created = make(owner);
    var expected = new ArrayList<Long>();
    for (int index = 0; index < 26; index++) {
      var person = account("p" + index);
      circles.addMember(circleId, person.id, "MEMBER");
      activities.respond(circleId, created.id(), person.id, "GOING");
      expected.add(person.id);
    }
    var first = activities.participants(
      circleId,
      created.id(),
      owner.id,
      "GOING",
      null
    );
    assertThat(first.items()).hasSize(24);
    assertThat(first.nextCursor()).isNotNull();
    var next = activities.participants(
      circleId,
      created.id(),
      owner.id,
      "GOING",
      first.nextCursor()
    );
    var all = new ArrayList<>(
      first
        .items()
        .stream()
        .map(p -> p.user().id())
        .toList()
    );
    all.addAll(
      next
        .items()
        .stream()
        .map(p -> p.user().id())
        .toList()
    );
    assertThat(all).containsExactlyElementsOf(expected);
    assertThat(next.nextCursor()).isNull();
    assertThat(
      activities.detail(circleId, created.id(), owner.id).goingCount()
    ).isEqualTo(26);
  }
}
