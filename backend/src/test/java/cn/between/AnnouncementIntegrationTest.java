package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.admin.*;
import cn.between.announcement.*;
import cn.between.announcement.AnnouncementContracts.*;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AnnouncementIntegrationTest {

  @Autowired
  AnnouncementService service;

  @Autowired
  AdminProperties properties;

  @Autowired
  AppUserMapper users;

  @Autowired
  SiteAnnouncementMapper announcements;

  @Autowired
  AnnouncementReadMapper reads;

  @Autowired
  AdminAuditMapper audits;

  @Autowired
  CircleService circles;

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  private AppUser admin, reader, stranger;

  @Autowired
  cn.between.notification.NotificationUnreadService unread;

  @BeforeEach
  void setup() {
    admin = account("administrator");
    reader = account("reader");
    stranger = account("other");
    properties.setIds(admin.id.toString());
  }

  @AfterEach
  void resetRoles() {
    properties.setIds("");
  }

  private AppUser account(String name) {
    var row = new AppUser();
    row.username = "announcement_" + System.nanoTime();
    row.displayName = name;
    row.passwordHash = "test-hash";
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

  private Content content(String name, LocalDate date) {
    return new Content(
      name,
      "这次变更摘要",
      "新增了一个入口，可以回看我们的故事。",
      "UPDATE",
      date,
      false
    );
  }

  private AdminView draft() {
    return service.create(
      admin.id,
      new Create(
        content("新增功能", LocalDate.of(2026, 11, 21)),
        UUID.randomUUID().toString()
      )
    );
  }

  private AdminView published() {
    var draft = draft();
    return service.publish(admin.id, draft.id(), draft.revision());
  }

  private void rejected(Runnable call, HttpStatus status) {
    assertThatThrownBy(call::run).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.status).isEqualTo(status)
    );
  }

  @Test
  void historicalAndPreRegistrationUpdatesRemainReadableWithoutUnreadDebt() {
    var old = published();
    reader.createdAt = LocalDateTime.now(Clock.systemUTC()).plusSeconds(1);
    users.updateById(reader);
    var historical = service.importHistory(admin.id, List.of(new HistoricalEntry(
      "quiet-history", new Content("历史功能", "回看", "旧功能说明", "UPDATE", LocalDate.of(2026, 11, 20), true)
    ))).ids().getFirst();
    assertThat(service.summary(reader.id).unreadCount()).isZero();
    assertThat(service.unreadItems(reader.id)).isEmpty();
    assertThat(unread.summary(reader.id).categories().get("announcements")).isZero();
    for (var id : List.of(old.id(), historical)) {
      var detail = service.detail(reader.id, id);
      assertThat(detail.read()).isFalse();
      assertThat(detail.requiresAttention()).isFalse();
    }
    assertThat(reads.selectCount(new QueryWrapper<AnnouncementRead>().eq("user_id", reader.id))).isZero();
    var notice = service.create(admin.id, new Create(new Content(
      "需要阅读的通知", "通知", "请留意", "NOTICE", LocalDate.of(2026, 11, 20), false
    ), UUID.randomUUID().toString()));
    var liveNotice = service.publish(admin.id, notice.id(), notice.revision());
    assertThat(service.detail(reader.id, liveNotice.id()).requiresAttention()).isTrue();
    assertThat(service.summary(reader.id).unreadCount()).isEqualTo(1);
    assertThat(service.unreadItems(reader.id)).extracting(ReadItem::id).containsExactly(liveNotice.id());
    assertThat(unread.summary(reader.id).categories().get("announcements")).isEqualTo(1);
    unread.readCategory(reader.id, "announcements");
    assertThat(service.summary(reader.id).unreadCount()).isZero();
    assertThat(service.detail(reader.id, old.id()).read()).isFalse();
    assertThat(service.detail(reader.id, historical).read()).isFalse();
  }

  @Test
  void adminIsExplicitAndCircleOwnerDoesNotInheritIt() throws Exception {
    circles.create(reader.id, "普通圈主", "", "forest");
    mvc
      .perform(get("/api/admin/capabilities").with(user(principal(reader))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.canManage").value(false));
    mvc
      .perform(get("/api/admin/capabilities").with(user(principal(admin))))
      .andExpect(jsonPath("$.canManage").value(true));
    mvc
      .perform(get("/api/admin/announcements").with(user(principal(reader))))
      .andExpect(status().isForbidden());
    rejected(
      () ->
        service.create(
          reader.id,
          new Create(
            content("越权", LocalDate.now()),
            UUID.randomUUID().toString()
          )
        ),
      HttpStatus.FORBIDDEN
    );
    var row = draft();
    rejected(
      () ->
        service.edit(
          reader.id,
          row.id(),
          new Edit(content("越权", LocalDate.now()), 0L)
        ),
      HttpStatus.FORBIDDEN
    );
    rejected(
      () -> service.publish(reader.id, row.id(), 0L),
      HttpStatus.FORBIDDEN
    );
    rejected(
      () -> service.withdraw(reader.id, row.id(), 0L),
      HttpStatus.FORBIDDEN
    );
    rejected(
      () -> service.deleteDraft(reader.id, row.id(), 0L),
      HttpStatus.FORBIDDEN
    );
    properties.setIds("");
    rejected(
      () -> service.managed(admin.id, "all", null),
      HttpStatus.FORBIDDEN
    );
    rejected(
      () -> service.publish(admin.id, row.id(), 0L),
      HttpStatus.FORBIDDEN
    );
  }

  @Test
  void announcementsNeedLoginAndWritesNeedCsrf() throws Exception {
    var row = published();
    for (String path : List.of(
      "/api/announcements",
      "/api/announcements/summary",
      "/api/announcements/" + row.id(),
      "/api/admin/announcements",
      "/api/admin/mail"
    ))
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/admin/announcements/" + row.id() + "/withdraw")
          .with(user(principal(admin)))
          .contentType("application/json")
          .content("{\"revision\":1}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        put("/api/announcements/" + row.id() + "/read")
          .with(user(principal(reader)))
          .contentType("application/json")
          .content("{\"revision\":1}")
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void draftAndWithdrawnBodiesAreNeverExposedToReaders() {
    var draft = draft();
    assertThat(
      service.list(reader.id, "all", "newest", null).items()
    ).isEmpty();
    assertThat(service.summary(reader.id).unreadCount()).isZero();
    rejected(() -> service.detail(reader.id, draft.id()), HttpStatus.NOT_FOUND);
    rejected(
      () -> service.read(reader.id, draft.id(), 0L),
      HttpStatus.NOT_FOUND
    );
    var live = service.publish(admin.id, draft.id(), 0L);
    assertThat(service.detail(reader.id, live.id()).body()).isEqualTo(
      draft.body()
    );
    service.withdraw(admin.id, live.id(), live.revision());
    rejected(() -> service.detail(reader.id, live.id()), HttpStatus.NOT_FOUND);
    assertThat(service.summary(reader.id).items()).isEmpty();
    assertThat(service.summary(reader.id).unreadCount()).isZero();
    assertThat(service.managed(admin.id, "WITHDRAWN", null).items()).hasSize(1);
  }

  @Test
  void readIsPerUserPerRevisionAndRepeatedReadIsIdempotent() {
    var live = published();
    assertThat(service.summary(reader.id).unreadCount()).isEqualTo(1);
    service.read(reader.id, live.id(), live.revision());
    service.read(reader.id, live.id(), live.revision());
    assertThat(
      reads.selectCount(
        new QueryWrapper<AnnouncementRead>().eq("announcement_id", live.id())
      )
    ).isEqualTo(1);
    assertThat(service.detail(reader.id, live.id()).read()).isTrue();
    assertThat(service.detail(stranger.id, live.id()).read()).isFalse();
    assertThat(service.summary(reader.id).unreadCount()).isZero();
    var edited = service.edit(
      admin.id,
      live.id(),
      new Edit(content("最新公告", live.occurredOn()), live.revision())
    );
    assertThat(service.detail(reader.id, live.id()).read()).isFalse();
    assertThat(service.summary(reader.id).unreadCount()).isEqualTo(1);
    rejected(
      () -> service.read(reader.id, live.id(), live.revision()),
      HttpStatus.CONFLICT
    );
    service.read(reader.id, live.id(), edited.revision());
    assertThat(service.summary(reader.id).unreadCount()).isZero();
  }

  @Test
  void editPublishWithdrawCheckRevisionsAndRetainActualPublishTime() {
    var first = draft();
    var edited = service.edit(
      admin.id,
      first.id(),
      new Edit(content("修改标题", first.occurredOn()), 0L)
    );
    rejected(
      () -> service.publish(admin.id, first.id(), 0L),
      HttpStatus.CONFLICT
    );
    var live = service.publish(admin.id, first.id(), edited.revision());
    var updated = service.edit(
      admin.id,
      live.id(),
      new Edit(content("更新正文", LocalDate.of(2026, 11, 20)), live.revision())
    );
    assertThat(updated.publishedAt()).isEqualTo(live.publishedAt());
    rejected(
      () -> service.withdraw(admin.id, live.id(), live.revision()),
      HttpStatus.CONFLICT
    );
    var gone = service.withdraw(admin.id, live.id(), updated.revision());
    var republished = service.publish(admin.id, gone.id(), gone.revision());
    assertThat(republished.publishedAt()).isEqualTo(live.publishedAt());
    rejected(
      () ->
        service.deleteDraft(admin.id, republished.id(), republished.revision()),
      HttpStatus.BAD_REQUEST
    );
    assertThat(
      audits.selectCount(
        new QueryWrapper<AdminAudit>().eq("actor_id", admin.id)
      )
    ).isEqualTo(6);
  }

  @Test
  void deletingDraftDoesNotDeleteOtherAnnouncementAndKeepsAudit() {
    var first = draft();
    var live = published();
    service.deleteDraft(admin.id, first.id(), first.revision());
    assertThat(announcements.selectById(first.id())).isNull();
    assertThat(announcements.selectById(live.id())).isNotNull();
    assertThat(
      audits.selectList(
        new QueryWrapper<AdminAudit>()
          .eq("action", "ANNOUNCEMENT_DELETE_DRAFT")
          .eq("actor_id", admin.id)
      )
    ).hasSize(1);
  }

  @Test
  void batchReadNeverMarksNewerVersionOrUnseenAnnouncement() {
    var first = published();
    var second = published();
    var updated = service.edit(
      admin.id,
      first.id(),
      new Edit(content("新版", first.occurredOn()), first.revision())
    );
    var result = service.readBatch(
      reader.id,
      List.of(
        new ReadItem(first.id(), first.revision()),
        new ReadItem(second.id(), second.revision()),
        new ReadItem(999999999L, 1L)
      )
    );
    assertThat(result.markedIds()).containsExactly(second.id());
    assertThat(service.detail(reader.id, updated.id()).read()).isFalse();
    assertThat(service.detail(reader.id, second.id()).read()).isTrue();
    assertThat(service.readBatch(reader.id, List.of()).markedIds()).isEmpty();
  }

  @Test
  void createIsIdempotentButKeyCannotBeReusedForDifferentContent() {
    var data = new Create(
      content("唯一草稿", LocalDate.of(2026, 11, 20)),
      UUID.randomUUID().toString()
    );
    var one = service.create(admin.id, data);
    assertThat(service.create(admin.id, data).id()).isEqualTo(one.id());
    rejected(
      () ->
        service.create(
          admin.id,
          new Create(
            content("第二份", data.content().occurredOn()),
            data.requestKey()
          )
        ),
      HttpStatus.CONFLICT
    );
    assertThat(
      announcements.selectCount(
        new QueryWrapper<SiteAnnouncement>().eq("creator_id", admin.id)
      )
    ).isEqualTo(1);
  }

  @Test
  void oldestAndNewestTimelinePaginationKeepSameDateIdsStable() {
    var ids = new ArrayList<Long>();
    for (int i = 0; i < 14; i++) {
      var draft = service.create(
        admin.id,
        new Create(
          content("更新 " + i, LocalDate.of(2026, 11, 21)),
          UUID.randomUUID().toString()
        )
      );
      ids.add(service.publish(admin.id, draft.id(), 0L).id());
    }
    var old = service.list(reader.id, "all", "oldest", null);
    var tail = service.list(reader.id, "all", "oldest", old.nextCursor());
    var all = new ArrayList<>(
      old.items().stream().map(PublicView::id).toList()
    );
    all.addAll(tail.items().stream().map(PublicView::id).toList());
    assertThat(all).containsExactlyElementsOf(ids);
    Collections.reverse(ids);
    var newest = service.list(reader.id, "all", "newest", null);
    var more = service.list(reader.id, "all", "newest", newest.nextCursor());
    all = new ArrayList<>(newest.items().stream().map(PublicView::id).toList());
    all.addAll(more.items().stream().map(PublicView::id).toList());
    assertThat(all).containsExactlyElementsOf(ids);
    rejected(
      () -> service.list(reader.id, "all", "oldest", newest.nextCursor()),
      HttpStatus.BAD_REQUEST
    );
    rejected(
      () -> service.list(reader.id, "NOTICE", "newest", newest.nextCursor()),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void summaryAndKindFilterOnlyUsePublishedAnnouncements() {
    var live = published();
    var draft = draft();
    var note = service.create(
      admin.id,
      new Create(
        new Content(
          "重要通知",
          "",
          "站点维护说明",
          "NOTICE",
          LocalDate.of(2026, 11, 22),
          false
        ),
        UUID.randomUUID().toString()
      )
    );
    service.publish(admin.id, note.id(), 0L);
    assertThat(service.list(reader.id, "UPDATE", "newest", null).items())
      .extracting(PublicView::id)
      .containsExactly(live.id());
    assertThat(
      service.list(reader.id, "NOTICE", "oldest", null).items()
    ).hasSize(1);
    assertThat(service.summary(reader.id).unreadCount()).isEqualTo(2);
    assertThat(service.summary(reader.id).items())
      .extracting(PublicView::id)
      .doesNotContain(draft.id());
  }

  @Test
  void historicalDateIsSeparateFromActualPublicationAndDtoDoesNotLeakAccountData()
    throws Exception {
    var date = LocalDate.of(2026, 11, 20);
    var content = new Content(
      "历史更新",
      "已补录",
      "此前完成的功能，今天补发说明。",
      "UPDATE",
      date,
      true
    );
    var draft = service.create(
      admin.id,
      new Create(content, UUID.randomUUID().toString())
    );
    var live = service.publish(admin.id, draft.id(), 0L);
    var dto = service.detail(reader.id, live.id());
    assertThat(dto.occurredOn()).isEqualTo(date);
    assertThat(dto.historical()).isTrue();
    assertThat(dto.publishedAt().toLocalDate()).isEqualTo(
      LocalDate.now(Clock.systemUTC())
    );
    assertThat(json.writeValueAsString(dto)).doesNotContain(
      "creatorId",
      "username",
      "passwordHash",
      "email",
      "sourceKey",
      "requestHash",
      "requestKey"
    );
  }

  @Test
  void validatesContentDatesFiltersAndCursors() throws Exception {
    var valid = content("ok", LocalDate.of(2026, 11, 20));
    for (var bad : List.of(
      new Content("", "", "text", "UPDATE", valid.occurredOn(), false),
      new Content("x", "", "", "UPDATE", valid.occurredOn(), false),
      new Content("x", "", "text", "SYSTEM", valid.occurredOn(), false),
      content("x", LocalDate.of(1999, 1, 1)),
      content("future", LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1))
    ))
      rejected(
        () ->
          service.create(
            admin.id,
            new Create(bad, UUID.randomUUID().toString())
          ),
        HttpStatus.BAD_REQUEST
      );
    for (String cursor : List.of("?", "x".repeat(151), "YQ"))
      rejected(
        () -> service.list(reader.id, "all", "newest", cursor),
        HttpStatus.BAD_REQUEST
      );
    rejected(
      () -> service.list(reader.id, "BAD", "newest", null),
      HttpStatus.BAD_REQUEST
    );
    mvc
      .perform(
        post("/api/admin/announcements")
          .with(user(principal(admin)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"content\":null,\"requestKey\":\"bad\"}")
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void administratorStillCannotReadOtherPrivateCircleContent()
    throws Exception {
    var circle = circles.create(stranger.id, "没有授权的圈子", "", "forest");
    mvc
      .perform(get("/api/circles/" + circle.id()).with(user(principal(admin))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/circles/" + circle.id() + "/photos").with(
          user(principal(admin))
        )
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void historyImportIsExplicitIdempotentAndDoesNotOverwriteEditedAnnouncements() {
    var input = new HistoricalEntry(
      "history-test-feature",
      new Content(
        "历史功能",
        "摘要",
        "今天补录旧功能。",
        "UPDATE",
        LocalDate.of(2026, 11, 20),
        true
      )
    );
    rejected(
      () -> service.importHistory(reader.id, List.of(input)),
      HttpStatus.FORBIDDEN
    );
    var first = service.importHistory(admin.id, List.of(input));
    assertThat(first.imported()).isEqualTo(1);
    assertThat(first.skipped()).isZero();
    var live = service.managed(admin.id, "PUBLISHED", null).items().getFirst();
    service.edit(
      admin.id,
      live.id(),
      new Edit(
        new Content(
          "管理员已经修订",
          "",
          "保留修订内容。",
          "UPDATE",
          live.occurredOn(),
          true
        ),
        live.revision()
      )
    );
    var second = service.importHistory(admin.id, List.of(input));
    assertThat(second.imported()).isZero();
    assertThat(second.skipped()).isEqualTo(1);
    assertThat(service.detail(reader.id, live.id()).title()).isEqualTo(
      "管理员已经修订"
    );
    assertThat(service.detail(reader.id, live.id()).publishedAt()).isEqualTo(
      live.publishedAt()
    );
  }
}
