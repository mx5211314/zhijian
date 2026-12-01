package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.*;
import cn.between.memorycall.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MemoryCallIntegrationTest {

  @Autowired
  MemoryCallService service;

  @Autowired
  MemoryCallMapper calls;

  @Autowired
  MemoryCallSubmissionMapper submissions;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  MediaService media;

  @Autowired
  cn.between.capsule.CapsuleService capsules;

  @Autowired
  org.springframework.jdbc.core.JdbcTemplate db;

  @Autowired
  PostService posts;

  @Autowired
  ContributionMapper contributions;

  @Autowired
  PostMapper postMapper;

  @Autowired
  NotificationEntryMapper notifications;

  @Autowired
  UserBlockMapper blocks;

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @MockitoBean(name = "memoryCallClock")
  Clock clock;

  private final Instant now = Instant.parse("2026-11-26T08:00:00Z");
  private AppUser owner, friend, reader, outsider;
  private Long circleId;

  @BeforeEach
  void setup() {
    when(clock.instant()).thenReturn(now);
    owner = account("征集发起人");
    friend = account("密封投稿者");
    reader = account("普通圈友");
    outsider = account("圈外人");
    circleId = circles.create(owner.id, "一起记住的圈子", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    circles.addMember(circleId, reader.id, "MEMBER");
  }

  private AppUser account(String name) {
    var u = new AppUser();
    u.username =
      "mc" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
    u.displayName = name;
    u.passwordHash = "unused-test-password-hash";
    u.bio = "";
    u.avatarColor = "sage";
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.ofInstant(now, ZoneOffset.UTC);
    users.insert(u);
    return u;
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, "", 0L);
  }

  private String path(Long id) {
    return (
      "/api/circles/" +
      circleId +
      "/memory-calls" +
      (id == null ? "" : "/" + id)
    );
  }

  private MemoryCallService.Detail create(String mode) {
    return service.create(
      circleId,
      owner.id,
      new MemoryCallInputs.Create(
        "那年夏天",
        "你还记得哪一刻？",
        now.plusSeconds(3600),
        mode
      )
    );
  }

  private MemoryCallService.Detail submit(
    Long id,
    AppUser author,
    String text,
    String... photos
  ) {
    return service.submit(
      circleId,
      id,
      author.id,
      new MemoryCallInputs.Submission(0L, text, List.of(photos))
    );
  }

  private String upload(AppUser u) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(3, 3, BufferedImage.TYPE_INT_RGB),
      "png",
      bytes
    );
    return media
      .upload(
        u.id,
        new MockMultipartFile(
          "file",
          "memory.png",
          "image/png",
          bytes.toByteArray()
        )
      )
      .id();
  }

  private void fails(Runnable action, int status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.status.value()).isEqualTo(status)
    );
  }

  @Test
  void sealedAnswersAndPhotosStayPrivateEvenFromOrganizerUntilClosed()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    long before = notifications.selectCount(null);
    submit(call.id(), friend, "只有我知道的回答", image);
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).submissions()
    ).isEmpty();
    assertThat(
      service.detail(circleId, call.id(), reader.id, null).submissions()
    ).isEmpty();
    assertThat(
      service
        .detail(circleId, call.id(), friend.id, null)
        .mySubmission()
        .images()
    ).hasSize(1);
    for (var viewer : List.of(owner, reader, outsider)) {
      fails(() -> media.readable(image, viewer.id), 404);
      mvc
        .perform(get("/api/media/" + image).with(user(principal(viewer))))
        .andExpect(status().isNotFound());
    }
    mvc
      .perform(get("/api/media/" + image).with(user(principal(friend))))
      .andExpect(status().isOk());
    var listJson = mvc
      .perform(get(path(null)).with(user(principal(reader))))
      .andExpect(status().isOk())
      .andReturn()
      .getResponse()
      .getContentAsString();
    assertThat(listJson).doesNotContain(
      "只有我知道",
      image,
      "密封投稿者",
      "submissionCount"
    );
    assertThat(
      service.list(circleId, owner.id, null).items().getFirst().canEdit()
    ).isFalse();
    assertThat(
      posts
        .feed(owner.id, circleId, null, "只有我知道", null, null, false)
        .items()
    ).isEmpty();
    assertThat(notifications.selectCount(null)).isEqualTo(before);
  }

  @Test
  void onlyManagersCreateAndOnlyMembersReadWithCorrectCircleScope()
    throws Exception {
    fails(
      () ->
        service.create(
          circleId,
          friend.id,
          new MemoryCallInputs.Create(
            "标题",
            "问题",
            now.plusSeconds(60),
            "SEALED"
          )
        ),
      403
    );
    var call = create("SEALED").call();
    fails(() -> service.detail(circleId, call.id(), outsider.id, null), 404);
    fails(() -> service.list(circleId, outsider.id, null), 404);
    var otherCircle = circles.create(owner.id, "另一个圈", "", "forest").id();
    fails(() -> service.detail(otherCircle, call.id(), owner.id, null), 404);
    mvc
      .perform(get(path(call.id())).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post(path(null))
          .with(user(principal(owner)))
          .contentType("application/json")
          .content("{}")
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void immediateModeSharesAnswersAndOrganizerCanEditOnlyBeforeFirstAnswer()
    throws Exception {
    var call = create("IMMEDIATE").call();
    var edited = service
      .edit(
        circleId,
        call.id(),
        owner.id,
        new MemoryCallInputs.Edit(
          0L,
          "新标题",
          "新问题",
          now.plusSeconds(7200),
          "IMMEDIATE"
        )
      )
      .call();
    assertThat(edited.revision()).isEqualTo(1L);
    var image = upload(friend);
    submit(call.id(), friend, "即时可见的回答", image);
    assertThat(
      service.detail(circleId, call.id(), reader.id, null).submissions()
    ).hasSize(1);
    assertThat(media.readable(image, reader.id).ownerId).isEqualTo(friend.id);
    fails(
      () ->
        service.edit(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Edit(
            1L,
            "偷改",
            "偷改",
            now.plusSeconds(8000),
            "SEALED"
          )
        ),
      400
    );
    assertThat(
      service.detail(circleId, call.id(), reader.id, null).call().title()
    ).isEqualTo("新标题");
  }

  @Test
  void sealedRulesCannotBeEditedToRevealAnswersOrProbeForTheirExistence() {
    var call = create("SEALED").call();
    fails(
      () ->
        service.edit(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Edit(
            0L,
            "偷改",
            "偷改",
            now.plusSeconds(7200),
            "IMMEDIATE"
          )
        ),
      400
    );
    submit(call.id(), friend, "保密");
    fails(
      () ->
        service.edit(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Edit(
            0L,
            "偷改",
            "偷改",
            now.plusSeconds(7200),
            "IMMEDIATE"
          )
        ),
      400
    );
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).submissions()
    ).isEmpty();
  }

  @Test
  void answerRevisionsRejectDuplicateFirstSaveAndStaleEdits() {
    var call = create("SEALED").call();
    var first = submit(call.id(), friend, "第一版").mySubmission();
    assertThat(first.revision()).isEqualTo(1L);
    fails(() -> submit(call.id(), friend, "重复提交"), 409);
    var second = service
      .submit(
        circleId,
        call.id(),
        friend.id,
        new MemoryCallInputs.Submission(1L, "第二版", List.of())
      )
      .mySubmission();
    assertThat(second.id()).isEqualTo(first.id());
    assertThat(second.revision()).isEqualTo(2L);
    fails(
      () ->
        service.submit(
          circleId,
          call.id(),
          friend.id,
          new MemoryCallInputs.Submission(1L, "过期版", List.of())
        ),
      409
    );
    assertThat(
      submissions.selectCount(
        new QueryWrapper<MemoryCallSubmission>().eq("call_id", call.id())
      )
    ).isEqualTo(1);
  }

  @Test
  void naturalDeadlineUsesServerClockAndStopsWritesAtExactBoundary()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    var submission = submit(
      call.id(),
      friend,
      "截止前保存",
      image
    ).mySubmission();
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(0L, List.of(submission.id()), true)
        ),
      400
    );
    when(clock.instant()).thenReturn(now.plusSeconds(3600));
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).call().status()
    ).isEqualTo("CLOSED");
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).submissions()
    ).hasSize(1);
    assertThat(media.readable(image, owner.id)).isNotNull();
    fails(
      () ->
        service.submit(
          circleId,
          call.id(),
          friend.id,
          new MemoryCallInputs.Submission(1L, "晚到", List.of(image))
        ),
      400
    );
    assertThat(
      service.detail(circleId, call.id(), reader.id, null).submissions()
    ).isEmpty();
    fails(() -> media.readable(image, reader.id), 404);
  }

  @Test
  void earlyCloseIsOrganizerOnlyAndMakesSealedAnswersReviewable() {
    var call = create("SEALED").call();
    submit(call.id(), friend, "提前结束的投稿");
    fails(() -> service.close(circleId, call.id(), friend.id, 0L), 403);
    var closed = service.close(circleId, call.id(), owner.id, 0L);
    assertThat(closed.call().status()).isEqualTo("CLOSED");
    assertThat(closed.submissions()).hasSize(1);
    fails(() -> service.close(circleId, call.id(), owner.id, 0L), 409);
    fails(() -> submit(call.id(), reader, "迟到"), 400);
  }

  @Test
  void pendingImagesCannotBeStolenByPostsDraftsCoversOrAvatars()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    var submission = submit(
      call.id(),
      friend,
      "保密照片",
      image
    ).mySubmission();
    assertThat(assets.ownerUsage(friend.id).pending()).isZero();
    fails(() -> media.attach(friend.id, 999L, null, List.of(image)), 400);
    fails(() -> media.replaceDraft(999L, friend.id, List.of(image)), 400);
    fails(() -> media.setCircleCover(circleId, friend.id, null, image), 400);
    fails(() -> media.setAvatar(friend.id, null, image), 400);
    fails(() -> media.setProfileCover(friend.id, null, image), 400);
    assertThat(assets.selectById(image).memoryCallSubmissionId).isEqualTo(
      submission.id()
    );
  }

  @Test
  void capsuleAndProfileCoverImagesCannotMoveIntoOrOutOfSealedSubmissions()
    throws Exception {
    var call = create("SEALED").call();
    var first = upload(friend);
    submit(call.id(), friend, "保密照片", first);
    var opensOn = LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1);
    fails(() -> capsules.create(friend.id, new cn.between.capsule.CapsuleContracts.Create(
      "SELF", null, List.of(), "未来的信", opensOn, "胶囊正文", List.of(first), UUID.randomUUID().toString()
    )), 400);
    var second = upload(reader);
    var capsule = capsules.create(reader.id, new cn.between.capsule.CapsuleContracts.Create(
      "SELF", null, List.of(), "自己的信", opensOn, "胶囊正文", List.of(second), UUID.randomUUID().toString()
    ));
    fails(() -> submit(call.id(), reader, "抢用胶囊", second), 400);
    assertThat(assets.selectById(second).capsuleEntryId).isNotNull();
    assertThat(capsules.detail(capsule.id(), reader.id).mySealed()).isTrue();
    var cover = upload(owner);
    media.setProfileCover(owner.id, null, cover);
    fails(() -> submit(call.id(), owner, "抢用个人封面", cover), 400);
    assertThat(assets.selectById(cover).profileCoverUserId).isEqualTo(owner.id);
  }

  @Test
  void submissionPhotoOrderSurvivesReloadAndReveal() throws Exception {
    var call = create("SEALED").call();
    var first = upload(friend);
    var second = upload(friend);
    var saved = submit(call.id(), friend, "照片顺序", second, first).mySubmission();
    assertThat(saved.images()).extracting(m -> m.id()).containsExactly(second, first);
    service.close(circleId, call.id(), owner.id, 0L);
    var revealed = service.reveal(circleId, call.id(), owner.id,
      new MemoryCallInputs.Reveal(1L, List.of(saved.id()), true));
    assertThat(posts.detail(revealed.call().resultPostId(), reader.id)
      .contributions().getFirst().images()).extracting(m -> m.id()).containsExactly(second, first);
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void failedPhotoBindingRollsBackTextAndRevision() throws Exception {
    var call = create("SEALED").call();
    var first = upload(friend);
    var saved = submit(call.id(), friend, "原始正文", first).mySubmission();
    var foreign = upload(owner);
    fails(() -> service.submit(circleId, call.id(), friend.id,
      new MemoryCallInputs.Submission(1L, "不能保存的正文", List.of(foreign))), 400);
    var current = service.detail(circleId, call.id(), friend.id, null).mySubmission();
    assertThat(current.body()).isEqualTo("原始正文");
    assertThat(current.revision()).isEqualTo(1L);
    assertThat(current.images()).extracting(m -> m.id()).containsExactly(first);
    assertThat(assets.selectById(first).memoryCallSubmissionId).isEqualTo(saved.id());
    assertThat(assets.selectById(foreign).memoryCallSubmissionId).isNull();
  }

  @Test
  void databaseRejectsCapsuleAndSubmissionSharingOneMediaRow() throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    submit(call.id(), friend, "数据库独占", image);
    var capsule = capsules.create(friend.id, new cn.between.capsule.CapsuleContracts.Create(
      "SELF", null, List.of(), "自己的信", LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1),
      "胶囊正文", List.of(), UUID.randomUUID().toString()));
    var entry = db.queryForObject("SELECT id FROM capsule_entry WHERE capsule_id=?", Long.class, capsule.id());
    assertThatThrownBy(() -> db.update("UPDATE media_asset SET capsule_entry_id=? WHERE id=?", entry, image))
      .isInstanceOf(org.springframework.dao.DataAccessException.class)
      .hasMessageContaining("ck_media_memory_exclusive");
    assertThat(assets.selectById(image).capsuleEntryId).isNull();
  }

  @Test
  void foreignImagesAndImagesFromOtherSubmissionsAreRejected()
    throws Exception {
    var call = create("SEALED").call();
    var foreign = upload(owner);
    fails(() -> submit(call.id(), friend, "盗用", foreign), 400);
    var other = create("SEALED").call();
    var own = upload(reader);
    submit(other.id(), reader, "另一个征集的照片", own);
    fails(() -> submit(call.id(), reader, "重复占用", own), 400);
    assertThat(assets.selectById(own).memoryCallSubmissionId).isNotNull();
  }

  @Test
  void replacingAnswerPhotosRemovesOldReferenceAndKeepsAuthorOwnership()
    throws Exception {
    var call = create("SEALED").call();
    var old = upload(friend);
    var next = upload(friend);
    var first = submit(call.id(), friend, "旧照片", old).mySubmission();
    var edited = service
      .submit(
        circleId,
        call.id(),
        friend.id,
        new MemoryCallInputs.Submission(1L, "新照片", List.of(next))
      )
      .mySubmission();
    assertThat(edited.id()).isEqualTo(first.id());
    assertThat(edited.images())
      .extracting(m -> m.id())
      .containsExactly(next);
    assertThat(assets.selectById(old)).isNull();
    assertThat(assets.selectById(next).ownerId).isEqualTo(friend.id);
  }

  @Test
  void removedMembersAndBlockedAuthorsCannotBeReadOrSelected()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    var submission = submit(
      call.id(),
      friend,
      "退圈稿件",
      image
    ).mySubmission();
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    fails(() -> media.readable(image, friend.id), 404);
    service.close(circleId, call.id(), owner.id, 0L);
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).submissions()
    ).isEmpty();
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(1L, List.of(submission.id()), true)
        ),
      400
    );
    fails(() -> media.readable(image, owner.id), 404);
    var block = new UserBlock();
    block.userId = reader.id;
    block.blockedUserId = owner.id;
    block.createdAt = LocalDateTime.ofInstant(now, ZoneOffset.UTC);
    blocks.insert(block);
    assertThat(service.list(circleId, reader.id, null).items()).isEmpty();
    fails(() -> service.detail(circleId, call.id(), reader.id, null), 404);
  }

  @Test
  void revealCreatesOneMemoryWithRealAuthorsAndMovesOnlyChosenPhotos()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    var hidden = upload(reader);
    var chosen = submit(call.id(), friend, "入选回答", image).mySubmission();
    submit(call.id(), reader, "未入选仍密封", hidden);
    service.close(circleId, call.id(), owner.id, 0L);
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          friend.id,
          new MemoryCallInputs.Reveal(1L, List.of(chosen.id()), true)
        ),
      403
    );
    var revealed = service.reveal(
      circleId,
      call.id(),
      owner.id,
      new MemoryCallInputs.Reveal(1L, List.of(chosen.id()), true)
    );
    var result = posts.detail(revealed.call().resultPostId(), reader.id);
    assertThat(result.post().kind()).isEqualTo("MEMORY");
    assertThat(result.post().body()).isEqualTo("你还记得哪一刻？");
    assertThat(result.contributions())
      .singleElement()
      .satisfies(c -> {
        assertThat(c.author().id()).isEqualTo(friend.id);
        assertThat(c.body()).isEqualTo("入选回答");
        assertThat(c.images()).hasSize(1);
      });
    var asset = assets.selectById(image);
    assertThat(asset.postId).isEqualTo(result.post().id());
    assertThat(asset.memoryCallSubmissionId).isNull();
    assertThat(media.readable(image, reader.id)).isNotNull();
    fails(() -> media.readable(hidden, friend.id), 404);
    assertThat(
      service.detail(circleId, call.id(), friend.id, null).submissions()
    ).isEmpty();
    assertThat(
      service.detail(circleId, call.id(), friend.id, null).mySubmission()
    ).isNull();
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(2L, List.of(chosen.id()), true)
        ),
      409
    );
  }

  @Test
  void selectedAnswerSnapshotsDoNotBypassEditsModerationOrDeletion()
    throws Exception {
    var call = create("SEALED").call();
    var image = upload(friend);
    var chosen = submit(
      call.id(),
      friend,
      "不能复活的旧正文",
      image
    ).mySubmission();
    service.close(circleId, call.id(), owner.id, 0L);
    var revealed = service.reveal(
      circleId,
      call.id(),
      owner.id,
      new MemoryCallInputs.Reveal(1L, List.of(chosen.id()), true)
    );
    Long resultId = revealed.call().resultPostId(),
      contributionId = assets.selectById(image).contributionId;
    posts.editContribution(
      resultId,
      contributionId,
      friend.id,
      "新正文",
      0L,
      List.of(image)
    );
    contributions.update(
      null,
      new UpdateWrapper<Contribution>()
        .eq("id", contributionId)
        .set("moderation_hidden", true)
    );
    fails(() -> media.readable(image, owner.id), 404);
    assertThat(submissions.selectById(chosen.id()).body).isEmpty();
    assertThat(
      service.detail(circleId, call.id(), friend.id, null).submissions()
    ).isEmpty();
    posts.delete(resultId, owner.id);
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).call().resultPostId()
    ).isNull();
    assertThat(
      service.detail(circleId, call.id(), owner.id, null).call().status()
    ).isEqualTo("REVEALED");
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(2L, List.of(chosen.id()), true)
        ),
      409
    );
  }

  @Test
  void invalidSelectionsAreRejectedBeforeCreatingAnyResult() {
    var call = create("SEALED").call();
    var other = create("SEALED").call();
    var chosen = submit(other.id(), friend, "属于另一场征集").mySubmission();
    service.close(circleId, call.id(), owner.id, 0L);
    long before = postMapper.selectCount(null);
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(1L, List.of(chosen.id()), true)
        ),
      400
    );
    assertThat(postMapper.selectCount(null)).isEqualTo(before);
    assertThat(calls.selectById(call.id()).revealedAt).isNull();
  }

  @Test
  void archivedCircleKeepsReadingButRejectsCreationSubmissionCloseAndReveal() {
    var call = create("SEALED").call();
    var chosen = submit(call.id(), friend, "归档前保存").mySubmission();
    circles.archive(circleId, owner.id);
    assertThat(
      service.detail(circleId, call.id(), friend.id, null).mySubmission()
    ).isNotNull();
    fails(() -> create("SEALED"), 400);
    fails(() -> submit(call.id(), reader, "归档后"), 400);
    fails(() -> service.close(circleId, call.id(), owner.id, 0L), 400);
    fails(
      () ->
        service.reveal(
          circleId,
          call.id(),
          owner.id,
          new MemoryCallInputs.Reveal(0L, List.of(chosen.id()), true)
        ),
      400
    );
  }

  @Test
  void apiValidatesFutureDeadlineModeConfirmationAndPhotoLimit()
    throws Exception {
    mvc
      .perform(
        post(path(null))
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "title",
                "标题",
                "prompt",
                "问题",
                "deadline",
                now.minusSeconds(1).toString(),
                "revealMode",
                "SEALED"
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
    var call = create("SEALED").call();
    mvc
      .perform(
        put(path(call.id()) + "/submission")
          .with(user(principal(friend)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "body",
                "正文",
                "mediaIds",
                List.of("a", "b", "c", "d")
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post(path(call.id()) + "/reveal")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "submissionIds",
                List.of(1),
                "confirmed",
                false
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentFirstSavesAndRevealsCreateExactlyOneAnswerAndOneMemory()
    throws Exception {
    var call = create("SEALED").call();
    try (var pool = Executors.newFixedThreadPool(2)) {
      var start = new CountDownLatch(1);
      Callable<Integer> save = () -> {
        start.await();
        try {
          submit(call.id(), friend, "并发投稿");
          return 200;
        } catch (ApiException e) {
          return e.status.value();
        }
      };
      var first = pool.submit(save);
      var second = pool.submit(save);
      start.countDown();
      assertThat(
        List.of(
          first.get(20, TimeUnit.SECONDS),
          second.get(20, TimeUnit.SECONDS)
        )
      ).containsExactlyInAnyOrder(200, 409);
      var submission = service
        .detail(circleId, call.id(), friend.id, null)
        .mySubmission();
      service.close(circleId, call.id(), owner.id, 0L);
      var revealStart = new CountDownLatch(1);
      Callable<Integer> reveal = () -> {
        revealStart.await();
        try {
          service.reveal(
            circleId,
            call.id(),
            owner.id,
            new MemoryCallInputs.Reveal(1L, List.of(submission.id()), true)
          );
          return 200;
        } catch (ApiException e) {
          return e.status.value();
        }
      };
      var a = pool.submit(reveal);
      var b = pool.submit(reveal);
      revealStart.countDown();
      assertThat(
        List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS))
      ).containsExactlyInAnyOrder(200, 409);
      assertThat(
        postMapper.selectCount(
          new QueryWrapper<Post>().eq("circle_id", circleId)
        )
      ).isEqualTo(1);
      assertThat(
        submissions.selectCount(
          new QueryWrapper<MemoryCallSubmission>().eq("call_id", call.id())
        )
      ).isEqualTo(1);
    }
  }
}
