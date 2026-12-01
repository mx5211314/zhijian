package cn.between;

import static cn.between.filelibrary.FileLibraryContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.filelibrary.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class FileLibraryIntegrationTest {

  @Autowired
  FileLibraryService library;

  @Autowired
  LibraryFileValidator validator;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  PostMapper posts;

  @Autowired
  CircleActivityMapper activities;

  @Autowired
  BlockService blocks;

  @Autowired
  JdbcTemplate db;

  @Autowired
  org.mybatis.spring.SqlSessionTemplate sessions;

  @Autowired
  MockMvc mvc;

  AppUser owner, friend, admin, outsider;
  Long circleId, otherId;

  @BeforeEach
  void setup() {
    owner = account("圈主");
    friend = account("圈友");
    admin = account("管理员");
    outsider = account("圈外人");
    circleId = circles.create(owner.id, "圈内资料验收", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    circles.addMember(circleId, admin.id, "ADMIN");
    otherId = circles.create(owner.id, "另一个圈", "", "forest").id();
  }

  AppUser account(String name) {
    var u = new AppUser();
    u.username =
      "file_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    u.displayName = name;
    u.passwordHash = "test";
    u.avatarColor = "sage";
    u.bio = "";
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(u);
    return u;
  }

  String key() {
    return UUID.randomUUID().toString();
  }

  MockMultipartFile text(String value) {
    return new MockMultipartFile(
      "file",
      "周末安排.txt",
      "application/octet-stream",
      value.getBytes(StandardCharsets.UTF_8)
    );
  }

  FileView create(
    AppUser user,
    String title,
    String category,
    Long postId,
    Long activityId
  ) throws IOException {
    return library.create(
      circleId,
      user.id,
      text("集合时间 09:00"),
      title,
      category,
      "方便圈友查找",
      "最初安排",
      postId,
      activityId,
      key()
    );
  }

  FileView create() throws IOException {
    return create(owner, "周末安排", "ITINERARY", null, null);
  }

  Metadata metadata(
    FileView file,
    Long postId,
    Long activityId,
    long revision
  ) {
    return new Metadata(
      file.title(),
      file.category(),
      file.description(),
      postId,
      activityId,
      revision
    );
  }

  @FunctionalInterface
  interface CheckedCall {
    void run() throws Exception;
  }

  void code(CheckedCall action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.status).isEqualTo(status)
    );
  }

  void change(String sql, Object... values) {
    db.update(sql, values);
    sessions.clearCache();
  }

  Long post(AppUser author, Long circle, String visibility) {
    var p = new Post();
    p.authorId = author.id;
    p.circleId = circle;
    p.visibility = visibility;
    p.kind = "MEMORY";
    p.title = "一起去杭州";
    p.body = "当天的记录";
    p.timeLabel = "";
    p.location = "";
    p.linkUrl = "";
    p.revision = 0L;
    p.deleted = false;
    p.moderationHidden = false;
    p.createdAt = LocalDateTime.now(Clock.systemUTC());
    p.updatedAt = p.createdAt;
    posts.insert(p);
    return p.id;
  }

  Long activity(AppUser author, Long circle) {
    var a = new CircleActivity();
    a.circleId = circle;
    a.creatorId = author.id;
    a.title = "周末见面";
    a.description = "";
    a.location = "";
    a.startsAt = LocalDateTime.now(Clock.systemUTC()).plusDays(1);
    a.endsAt = a.startsAt.plusHours(2);
    a.status = "PLANNED";
    a.cancelReason = "";
    a.revision = 0L;
    a.requestKey = key();
    a.requestHash = "a".repeat(64);
    a.createdAt = a.startsAt.minusDays(1);
    a.updatedAt = a.createdAt;
    activities.insert(a);
    return a.id;
  }

  MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, "", 0L);
  }

  @Test
  void uploadPersistsNormalizedMetadataAndProtectedContent() throws Exception {
    var file = create();
    assertThat(file.currentVersion()).isEqualTo(1);
    assertThat(file.revision()).isZero();
    assertThat(file.canManage()).isTrue();
    assertThat(file.contentType()).isEqualTo("text/plain");
    var detail = library.detail(circleId, file.id(), friend.id);
    assertThat(detail.file().canManage()).isFalse();
    assertThat(detail.versions()).hasSize(1);
    assertThat(detail.versions().getFirst().sha256()).hasSize(64);
    try (
      var in = library
        .download(circleId, file.id(), friend.id, null)
        .resource()
        .getInputStream()
    ) {
      assertThat(
        new String(in.readAllBytes(), StandardCharsets.UTF_8)
      ).isEqualTo("集合时间 09:00");
    }
  }

  @Test
  void categoriesSearchAndPaginationAreConsistent() throws Exception {
    for (int i = 0; i < 23; i++) create(
      owner,
      i == 0 ? "预算_100%" : "文件 " + i,
      i % 2 == 0 ? "GUIDE" : "REFERENCE",
      null,
      null
    );
    var first = library.list(circleId, friend.id, "all", "", null, null, null);
    assertThat(first.items()).hasSize(20);
    assertThat(first.nextCursor()).isNotNull();
    var second = library.list(
      circleId,
      friend.id,
      "all",
      "",
      first.nextCursor(),
      null,
      null
    );
    assertThat(second.items()).hasSize(3);
    assertThat(second.nextCursor()).isNull();
    assertThat(first.items())
      .extracting(FileView::id)
      .doesNotContainAnyElementsOf(
        second.items().stream().map(FileView::id).toList()
      );
    assertThat(
      library.list(circleId, friend.id, "GUIDE", "", null, null, null).items()
    ).hasSize(12);
    assertThat(
      library
        .list(circleId, friend.id, "all", "_100%", null, null, null)
        .items()
    ).hasSize(1);
    code(
      () -> library.list(circleId, friend.id, "bad", "", null, null, null),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> library.list(circleId, friend.id, null, null, 0L, null, null),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void newVersionsPreserveOldBytesAndRequireUpdateNotes() throws Exception {
    var file = create();
    String requestKey = key();
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          owner.id,
          text("第二版"),
          "  ",
          0L,
          key()
        ),
      HttpStatus.BAD_REQUEST
    );
    var newer = library.addVersion(
      circleId,
      file.id(),
      admin.id,
      text("集合时间 10:00"),
      "集合时间改为十点",
      0L,
      requestKey
    );
    assertThat(newer.currentVersion()).isEqualTo(2);
    assertThat(newer.revision()).isEqualTo(1);
    assertThat(library.detail(circleId, file.id(), friend.id).versions())
      .extracting(VersionView::note)
      .containsExactly("集合时间改为十点", "最初安排");
    try (
      var old = library
        .download(circleId, file.id(), owner.id, 1)
        .resource()
        .getInputStream();
      var latest = library
        .download(circleId, file.id(), owner.id, null)
        .resource()
        .getInputStream()
    ) {
      assertThat(
        new String(old.readAllBytes(), StandardCharsets.UTF_8)
      ).contains("09:00");
      assertThat(
        new String(latest.readAllBytes(), StandardCharsets.UTF_8)
      ).contains("10:00");
    }
    assertThat(
      library
        .addVersion(
          circleId,
          file.id(),
          admin.id,
          text("集合时间 10:00"),
          "集合时间改为十点",
          0L,
          requestKey
        )
        .currentVersion()
    ).isEqualTo(2);
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          admin.id,
          text("不同内容"),
          "集合时间改为十点",
          0L,
          requestKey
        ),
      HttpStatus.CONFLICT
    );
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          owner.id,
          text("第三版"),
          "补充返程",
          0L,
          key()
        ),
      HttpStatus.CONFLICT
    );
    code(
      () -> library.download(circleId, file.id(), owner.id, 3),
      HttpStatus.NOT_FOUND
    );
  }

  @Test
  void originalUploadIsIdempotentAndKeysCannotBeReusedWithDifferentBytes()
    throws Exception {
    String k = key();
    var first = library.create(
      circleId,
      owner.id,
      text("初版"),
      "初版资料",
      "REFERENCE",
      "",
      "",
      null,
      null,
      k
    );
    assertThat(
      library
        .create(
          circleId,
          owner.id,
          text("初版"),
          "初版资料",
          "REFERENCE",
          "",
          "",
          null,
          null,
          k
        )
        .id()
    ).isEqualTo(first.id());
    code(
      () ->
        library.create(
          circleId,
          owner.id,
          text("变化"),
          "初版资料",
          "REFERENCE",
          "",
          "",
          null,
          null,
          k
        ),
      HttpStatus.CONFLICT
    );
    library.delete(circleId, first.id(), owner.id, 0L);
    code(
      () ->
        library.create(
          circleId,
          owner.id,
          text("初版"),
          "初版资料",
          "REFERENCE",
          "",
          "",
          null,
          null,
          k
        ),
      HttpStatus.NOT_FOUND
    );
  }

  @Test
  void onlyUploaderOrManagersCanEditVersionAndRemove() throws Exception {
    var file = create();
    code(
      () ->
        library.edit(
          circleId,
          file.id(),
          friend.id,
          metadata(file, null, null, 0)
        ),
      HttpStatus.FORBIDDEN
    );
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          friend.id,
          text("新版"),
          "说明",
          0L,
          key()
        ),
      HttpStatus.FORBIDDEN
    );
    code(
      () -> library.delete(circleId, file.id(), friend.id, 0L),
      HttpStatus.FORBIDDEN
    );
    var edited = library.edit(
      circleId,
      file.id(),
      admin.id,
      new Metadata("新的名称", "RECEIPT", "新的说明", null, null, 0L)
    );
    assertThat(edited.revision()).isEqualTo(1);
    code(
      () ->
        library.edit(
          circleId,
          file.id(),
          owner.id,
          metadata(file, null, null, 0)
        ),
      HttpStatus.CONFLICT
    );
    code(
      () -> library.delete(circleId, file.id(), owner.id, 0L),
      HttpStatus.CONFLICT
    );
    library.delete(circleId, file.id(), admin.id, 1L);
    code(
      () -> library.detail(circleId, file.id(), owner.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> library.download(circleId, file.id(), admin.id, 1),
      HttpStatus.NOT_FOUND
    );
  }

  @Test
  void membershipAndPathOwnershipApplyToAllEndpoints() throws Exception {
    var file = create();
    for (var user : List.of(outsider)) {
      code(
        () -> library.list(circleId, user.id, null, null, null, null, null),
        HttpStatus.NOT_FOUND
      );
      code(
        () -> library.detail(circleId, file.id(), user.id),
        HttpStatus.NOT_FOUND
      );
      code(
        () -> library.download(circleId, file.id(), user.id, null),
        HttpStatus.NOT_FOUND
      );
      code(
        () -> library.references(circleId, user.id, "post", "", null),
        HttpStatus.NOT_FOUND
      );
      code(
        () -> create(user, "禁止上传", "GUIDE", null, null),
        HttpStatus.NOT_FOUND
      );
    }
    code(
      () -> library.detail(otherId, file.id(), owner.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> library.download(otherId, file.id(), owner.id, 1),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        library.edit(
          otherId,
          file.id(),
          owner.id,
          metadata(file, null, null, 0)
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () ->
        library.addVersion(
          otherId,
          file.id(),
          owner.id,
          text("新"),
          "说明",
          0L,
          key()
        ),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> library.delete(otherId, file.id(), owner.id, 0L),
      HttpStatus.NOT_FOUND
    );
    change(
      "DELETE FROM circle_member WHERE circle_id=? AND user_id=?",
      circleId,
      friend.id
    );
    code(
      () -> library.detail(circleId, file.id(), friend.id),
      HttpStatus.NOT_FOUND
    );
    code(
      () -> library.download(circleId, file.id(), friend.id, 1),
      HttpStatus.NOT_FOUND
    );
  }

  @Test
  void archivedCircleRemainsReadableButRejectsEveryWrite() throws Exception {
    var file = create();
    change("UPDATE circle SET status='ARCHIVED' WHERE id=?", circleId);
    assertThat(
      library.detail(circleId, file.id(), owner.id).file().canManage()
    ).isFalse();
    assertThat(
      library.download(circleId, file.id(), friend.id, null).size()
    ).isPositive();
    code(() -> create(), HttpStatus.BAD_REQUEST);
    code(
      () ->
        library.edit(
          circleId,
          file.id(),
          owner.id,
          metadata(file, null, null, 0)
        ),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          owner.id,
          text("新"),
          "说明",
          0L,
          key()
        ),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> library.delete(circleId, file.id(), owner.id, 0L),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void relatedContentMustBelongToSameCircleAndBeReadable() throws Exception {
    var p = post(owner, circleId, "CIRCLE");
    var a = activity(owner, circleId);
    var file = create(friend, "活动行程", "ITINERARY", p, a);
    assertThat(
      library.detail(circleId, file.id(), owner.id).file().post().id()
    ).isEqualTo(p);
    assertThat(
      library.list(circleId, owner.id, null, null, null, p, a).items()
    ).hasSize(1);
    var cleared = library.edit(
      circleId,
      file.id(),
      friend.id,
      metadata(file, null, null, 0)
    );
    assertThat(cleared.post()).isNull();
    assertThat(cleared.activity()).isNull();
    assertThat(
      db
        .queryForMap(
          "SELECT post_id,activity_id FROM circle_file WHERE id=?",
          file.id()
        )
        .values()
    ).allMatch(Objects::isNull);
    for (var invalid : List.of(
      post(owner, otherId, "CIRCLE"),
      post(owner, null, "SELF")
    ))
      code(
        () -> create(owner, "不该关联", "GUIDE", invalid, null),
        HttpStatus.NOT_FOUND
      );
    code(
      () -> create(owner, "不该关联", "GUIDE", null, activity(owner, otherId)),
      HttpStatus.NOT_FOUND
    );
    assertThat(library.references(circleId, owner.id, "post", "", null).items())
      .extracting(Reference::id)
      .containsExactly(p);
  }

  @Test
  void hiddenDeletedPrivateOrMovedRecordHidesEveryFileReadAndCannotBeUnlinkedToBypass()
    throws Exception {
    var p = post(owner, circleId, "CIRCLE");
    var file = create(friend, "记录资料", "REFERENCE", p, null);
    for (String sql : List.of(
      "moderation_hidden=TRUE",
      "deleted=TRUE",
      "visibility='SELF',circle_id=NULL",
      "circle_id=" + otherId
    )) {
      change("UPDATE post SET " + sql + " WHERE id=?", p);
      assertThat(
        library.list(circleId, friend.id, null, null, null, null, null).items()
      ).isEmpty();
      code(
        () -> library.detail(circleId, file.id(), friend.id),
        HttpStatus.NOT_FOUND
      );
      code(
        () -> library.download(circleId, file.id(), owner.id, 1),
        HttpStatus.NOT_FOUND
      );
      code(
        () ->
          library.edit(
            circleId,
            file.id(),
            friend.id,
            metadata(file, null, null, 0)
          ),
        HttpStatus.NOT_FOUND
      );
      change(
        "UPDATE post SET moderation_hidden=FALSE,deleted=FALSE,visibility='CIRCLE',circle_id=? WHERE id=?",
        circleId,
        p
      );
    }
  }

  @Test
  void bidirectionalBlocksHideCreatorsRelatedActivitiesAndVersionUploaders()
    throws Exception {
    var file = create(friend, "朋友资料", "GUIDE", null, null);
    library.addVersion(
      circleId,
      file.id(),
      admin.id,
      text("管理员更新"),
      "修正时间",
      0L,
      key()
    );
    blocks.add(owner.id, admin.id);
    assertThat(
      library.list(circleId, owner.id, null, null, null, null, null).items()
    ).isEmpty();
    code(
      () -> library.download(circleId, file.id(), owner.id, 1),
      HttpStatus.NOT_FOUND
    );
    blocks.remove(owner.id, admin.id);
    blocks.add(owner.id, friend.id);
    code(
      () -> library.detail(circleId, file.id(), owner.id),
      HttpStatus.NOT_FOUND
    );
    var a = activity(friend, circleId);
    code(
      () -> create(owner, "活动资料", "GUIDE", null, a),
      HttpStatus.NOT_FOUND
    );
    assertThat(
      library.references(circleId, owner.id, "activity", "", null).items()
    ).isEmpty();
  }

  @Test
  void blockedOldVersionIsOmittedEvenWhenLatestRemainsVisible()
    throws Exception {
    var file = create();
    library.addVersion(
      circleId,
      file.id(),
      admin.id,
      text("管理员版本"),
      "第二版",
      0L,
      key()
    );
    library.addVersion(
      circleId,
      file.id(),
      owner.id,
      text("圈主版本"),
      "第三版",
      1L,
      key()
    );
    blocks.add(friend.id, admin.id);
    assertThat(library.detail(circleId, file.id(), friend.id).versions())
      .extracting(VersionView::number)
      .containsExactly(3, 1);
    code(
      () -> library.download(circleId, file.id(), friend.id, 2),
      HttpStatus.NOT_FOUND
    );
  }

  @Test
  void acceptsActualPdfOfficeAndUtf8ButRejectsDisguisesMacrosAndOversizedFiles()
    throws Exception {
    assertThat(
      validator
        .check(
          new MockMultipartFile(
            "file",
            "车票.PDF",
            "bad/type",
            "%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF".getBytes(
              StandardCharsets.UTF_8
            )
          )
        )
        .contentType()
    ).isEqualTo("application/pdf");
    for (var entry : Map.of(
      "docx",
      "word/document.xml",
      "xlsx",
      "xl/workbook.xml",
      "pptx",
      "ppt/presentation.xml"
    ).entrySet()) {
      assertThat(
        validator
          .check(
            new MockMultipartFile(
              "file",
              "资料." + entry.getKey(),
              "application/zip",
              zip(
                Map.of(
                  "[Content_Types].xml",
                  "<Types/>",
                  entry.getValue(),
                  "<root/>"
                )
              )
            )
          )
          .bytes()
      ).isNotEmpty();
    }
    assertThat(
      validator
        .check(
          new MockMultipartFile(
            "file",
            "资料.odt",
            "application/zip",
            zip(
              Map.of(
                "mimetype",
                "application/vnd.oasis.opendocument.text",
                "content.xml",
                "<document/>"
              )
            )
          )
        )
        .contentType()
    ).contains("opendocument");
    for (var upload : List.of(
      new MockMultipartFile(
        "file",
        "fake.pdf",
        "application/pdf",
        "不是 PDF".getBytes(StandardCharsets.UTF_8)
      ),
      new MockMultipartFile(
        "file",
        "fake.docx",
        "application/zip",
        zip(Map.of("x", "x"))
      ),
      new MockMultipartFile(
        "file",
        "macro.docx",
        "application/zip",
        zip(
          Map.of(
            "[Content_Types].xml",
            "x",
            "word/document.xml",
            "x",
            "word/vbaProject.bin",
            "x"
          )
        )
      ),
      new MockMultipartFile("file", "run.exe", "text/plain", new byte[] { 1 }),
      new MockMultipartFile("file", "bad.txt", "text/plain", new byte[] { 0 }),
      new MockMultipartFile("file", "bad.txt", "text/plain", new byte[] {
        (byte) 0xff,
      }),
      new MockMultipartFile("file", "empty.txt", "text/plain", new byte[0]),
      new MockMultipartFile(
        "file",
        "large.txt",
        "text/plain",
        new byte[LibraryFileValidator.MAX_BYTES + 1]
      )
    ))
      code(() -> validator.check(upload), HttpStatus.BAD_REQUEST);
  }

  byte[] zip(Map<String, String> entries) throws IOException {
    var bytes = new ByteArrayOutputStream();
    try (var out = new ZipOutputStream(bytes)) {
      for (var entry : entries.entrySet()) {
        out.putNextEntry(new ZipEntry(entry.getKey()));
        out.write(entry.getValue().getBytes(StandardCharsets.UTF_8));
        out.closeEntry();
      }
    }
    return bytes.toByteArray();
  }

  @Test
  void failedValidationDoesNotCreateFilesOrVersions() throws Exception {
    long before = db.queryForObject(
      "SELECT COUNT(*) FROM circle_file",
      Long.class
    );
    code(
      () ->
        library.create(
          circleId,
          owner.id,
          new MockMultipartFile(
            "file",
            "fake.pdf",
            "application/pdf",
            new byte[] { 1 }
          ),
          "坏文件",
          "GUIDE",
          "",
          "",
          null,
          null,
          key()
        ),
      HttpStatus.BAD_REQUEST
    );
    assertThat(
      db.queryForObject("SELECT COUNT(*) FROM circle_file", Long.class)
    ).isEqualTo(before);
  }

  @Test
  void quotaAndVersionBoundsAreEnforced() throws Exception {
    var file = create();
    change("UPDATE circle_file SET current_version=50 WHERE id=?", file.id());
    change(
      "UPDATE circle_file_version SET version_number=50 WHERE file_id=?",
      file.id()
    );
    code(
      () ->
        library.addVersion(
          circleId,
          file.id(),
          owner.id,
          text("下一版"),
          "说明",
          0L,
          key()
        ),
      HttpStatus.BAD_REQUEST
    );
    code(
      () ->
        library.create(
          circleId,
          owner.id,
          text("文件"),
          "标题",
          "GUIDE",
          "",
          "",
          null,
          null,
          "bad-key"
        ),
      HttpStatus.BAD_REQUEST
    );
    code(
      () -> library.download(circleId, file.id(), owner.id, 0),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void httpRoutesRequireLoginCsrfAndReturnPrivateAttachmentHeaders()
    throws Exception {
    var file = create();
    String base = "/api/circles/" + circleId + "/files";
    mvc.perform(get(base)).andExpect(status().isUnauthorized());
    mvc
      .perform(
        multipart(base)
          .file(text("真实上传"))
          .param("title", "新文件")
          .param("category", "REFERENCE")
          .param("requestKey", key())
          .with(user(principal(owner)))
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        multipart(base)
          .file(text("真实上传"))
          .param("title", "新文件")
          .param("category", "REFERENCE")
          .param("requestKey", key())
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.currentVersion").value(1))
      .andExpect(header().string("Cache-Control", "private, no-store"));
    mvc
      .perform(
        get(base + "/" + file.id() + "/download").with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(header().string("Content-Type", "text/plain"))
      .andExpect(header().string("X-Content-Type-Options", "nosniff"))
      .andExpect(
        header().string(
          "Content-Disposition",
          org.hamcrest.Matchers.startsWith("attachment;")
        )
      )
      .andExpect(
        header().string(
          "Cache-Control",
          org.hamcrest.Matchers.containsString("no-store")
        )
      );
    mvc
      .perform(get(base + "/" + file.id()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get(base + "/" + file.id()).with(user(principal(friend))))
      .andExpect(jsonPath("$.versions[0].storageKey").doesNotExist());
  }
}
