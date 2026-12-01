package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.admin.AdminProperties;
import cn.between.auth.MemberPrincipal;
import cn.between.operations.*;
import cn.between.operations.OperationsContracts.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
  properties = {
    "spring.datasource.url=jdbc:h2:mem:operations-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "between.capsules.scheduling-enabled=false",
  }
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class OperationsIntegrationTest {

  static final Path ROOT = Path.of(
    "target",
    "operations-tests-" + UUID.randomUUID()
  ).toAbsolutePath();

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("between.operations.directory", () ->
      ROOT.resolve("private-operations").toString()
    );
    registry.add("between.media-directory", () ->
      ROOT.resolve("uploads").toString()
    );
  }

  @Autowired
  MockMvc mvc;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  ObjectMapper json;

  @Autowired
  AdminProperties admins;

  @Autowired
  OperationsService service;

  @Autowired
  OperationsRepository rows;

  @Autowired
  OperationsFaultRecorder faults;

  @Autowired
  OperationsArchive archive;

  @Autowired
  OperationsGate gate;

  long adminId, memberId;
  static String backupId;

  MemberPrincipal principal(long id) {
    return new MemberPrincipal(id, "operations", "", 0L);
  }

  @BeforeEach
  void accounts() {
    jdbc.update(
      "INSERT INTO app_user(username,display_name,password_hash,bio,avatar_color,auth_version,created_at) VALUES(?,?,'hash','','sage',0,CURRENT_TIMESTAMP)",
      "ops_" + UUID.randomUUID().toString().substring(0, 20),
      "站长"
    );
    adminId = jdbc.queryForObject("SELECT MAX(id) FROM app_user", Long.class);
    jdbc.update(
      "INSERT INTO app_user(username,display_name,password_hash,bio,avatar_color,auth_version,created_at) VALUES(?,?,'hash','','sage',0,CURRENT_TIMESTAMP)",
      "ops_" + UUID.randomUUID().toString().substring(0, 20),
      "普通成员"
    );
    memberId = jdbc.queryForObject("SELECT MAX(id) FROM app_user", Long.class);
    admins.setIds(Long.toString(adminId));
  }

  @AfterEach
  void reset() throws Exception {
    waitIdle();
    var m = rows.maintenance();
    service.update(
      adminId,
      new MaintenanceInput(
        false,
        Mode.READ_ONLY,
        "网站维护提示",
        30,
        m.revision()
      )
    );
    admins.setIds("");
  }

  void waitIdle() throws InterruptedException {
    long end =
      System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(60);
    while (service.busy() && System.nanoTime() < end) Thread.sleep(40);
    assertThat(service.busy()).isFalse();
  }

  void maintenance(Mode mode) {
    var m = rows.maintenance();
    service.update(
      adminId,
      new MaintenanceInput(true, mode, "今晚维护，稍后恢复", 30, m.revision())
    );
  }

  @Test
  @Order(1)
  void permissionsCsrfValidationAndPublicRedaction() throws Exception {
    mvc
      .perform(get("/api/operations/status"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.revision").doesNotExist())
      .andExpect(jsonPath("$.retentionDays").doesNotExist());
    for (String path : List.of(
      "/api/admin/operations",
      "/api/admin/operations/audits",
      "/api/admin/operations/faults"
    )) {
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
      mvc
        .perform(get(path).with(user(principal(memberId))))
        .andExpect(status().isForbidden());
    }
    mvc
      .perform(
        post("/api/admin/operations/backups")
          .with(user(principal(adminId)))
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"confirmed\":true}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/admin/operations/backups")
          .with(user(principal(memberId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"confirmed\":true}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/admin/operations/backups")
          .with(user(principal(adminId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"confirmed\":false}")
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(get("/api/admin/operations").with(user(principal(adminId))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.storage.imageBytes").isNumber());
    var m = rows.maintenance();
    var invalid = new MaintenanceInput(
      true,
      Mode.READ_ONLY,
      "提示",
      366,
      m.revision()
    );
    mvc
      .perform(
        put("/api/admin/operations/maintenance")
          .with(user(principal(adminId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsString(invalid))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        get("/api/admin/operations/faults?category=secret").with(
          user(principal(adminId))
        )
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  @Order(2)
  void maintenanceModesEnforcedAndAdminEscapeRetained() throws Exception {
    maintenance(Mode.READ_ONLY);
    mvc
      .perform(get("/api/circles").with(user(principal(memberId))))
      .andExpect(status().isOk());
    mvc
      .perform(
        post("/api/circles")
          .with(user(principal(memberId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{}")
      )
      .andExpect(status().isServiceUnavailable())
      .andExpect(jsonPath("$.code").value("SITE_MAINTENANCE"));
    mvc
      .perform(get("/api/admin/operations").with(user(principal(adminId))))
      .andExpect(status().isOk());
    maintenance(Mode.PAUSE_UPLOADS);
    mvc
      .perform(
        multipart("/api/media")
          .file("file", new byte[] { 1 })
          .with(user(principal(memberId)))
          .with(csrf())
      )
      .andExpect(status().isServiceUnavailable());
    mvc
      .perform(get("/api/circles").with(user(principal(memberId))))
      .andExpect(status().isOk());
    maintenance(Mode.UNAVAILABLE);
    mvc
      .perform(get("/api/circles").with(user(principal(memberId))))
      .andExpect(status().isServiceUnavailable());
    mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk());
    mvc
      .perform(get("/api/operations/status"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.message").value("今晚维护，稍后恢复"));
  }

  @Test
  @Order(3)
  void configRevisionPreventsOverwritingAnotherAdmin() throws Exception {
    var m = rows.maintenance();
    service.update(
      adminId,
      new MaintenanceInput(false, Mode.READ_ONLY, "新配置", 7, m.revision())
    );
    mvc
      .perform(
        put("/api/admin/operations/maintenance")
          .with(user(principal(adminId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(
            json.writeValueAsString(
              new MaintenanceInput(
                true,
                Mode.UNAVAILABLE,
                "旧配置",
                30,
                m.revision()
              )
            )
          )
      )
      .andExpect(status().isConflict());
    assertThat(rows.maintenance().message()).isEqualTo("新配置");
  }

  @Test
  @Order(4)
  void realBackupIncludesImagesAttachmentsAndBinaryDatabaseValues()
    throws Exception {
    assertThatThrownBy(() -> service.backup(adminId)).hasMessageContaining(
      "维护"
    );
    Files.createDirectories(ROOT.resolve("uploads/library"));
    Files.write(
      ROOT.resolve("uploads/" + UUID.randomUUID() + ".png"),
      new byte[] { 1, 2, 3 }
    );
    Files.write(
      ROOT.resolve("uploads/library/" + UUID.randomUUID() + ".bin"),
      new byte[] { 4, 5, 6, 7 }
    );
    jdbc.update(
      "INSERT INTO site_feedback(user_id,category,description,page_path,screenshot_bytes,status,created_at,updated_at) VALUES(?,'DISPLAY_ISSUE','二进制恢复验证','/',?,'PENDING',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
      memberId,
      new byte[] { 0, 1, -1, 8 }
    );
    var s = service.overview(adminId).storage();
    assertThat(s.imageBytes()).isEqualTo(3);
    assertThat(s.attachmentBytes()).isEqualTo(4);
    maintenance(Mode.READ_ONLY);
    backupId = service.backup(adminId);
    waitIdle();
    var b = rows.backup(backupId);
    assertThat(b.status()).as(b.result()).isEqualTo("SUCCEEDED");
    assertThat(b.verification()).isEqualTo("PASSED");
    assertThat(b.fileCount()).isEqualTo(2);
    assertThat(b.rowCount()).isGreaterThan(0);
    assertThat(b.tableCount()).isGreaterThan(30);
    assertThat(archive.verify(backupId).entries()).anyMatch(e ->
      e.name().startsWith("files/library/")
    );
    assertThat(rows.maintenance().enabled()).isTrue();
  }

  @Test
  @Order(5)
  void isolatedRestoreValidatesRowsForeignKeysAndAllFilesWithoutSourceMutation()
    throws Exception {
    long before = jdbc.queryForObject(
      "SELECT COUNT(*) FROM app_user",
      Long.class
    );
    String id = service.drill(adminId, backupId);
    waitIdle();
    var drill = rows
      .drills()
      .stream()
      .filter(d -> d.id().equals(id))
      .findFirst()
      .orElseThrow();
    assertThat(drill.status()).as(drill.result()).isEqualTo("SUCCEEDED");
    assertThat(drill.fileCount()).isEqualTo(2);
    assertThat(
      jdbc.queryForObject("SELECT COUNT(*) FROM app_user", Long.class)
    ).isEqualTo(before);
    assertThat(
      Files.exists(
        ROOT.resolve("private-operations/drills/" + id + "/database.mv.db")
      )
    ).isTrue();
    assertThat(
      Files.readString(
        ROOT.resolve("private-operations/drills/" + id + "/validation.json")
      )
    ).contains("ROWS_HASHES_FOREIGN_KEYS_FILES");
    mvc
      .perform(
        post("/api/admin/operations/backups/{id}/drills", backupId)
          .with(user(principal(memberId)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"confirmed\":true}")
      )
      .andExpect(status().isForbidden());
  }

  @Test
  @Order(6)
  void damagedArchiveRejectedAndNoClientPathAccepted() throws Exception {
    Files.write(archive.backupPath(backupId), new byte[] { 0, 1, 2 });
    service.verify(adminId, backupId);
    waitIdle();
    assertThat(rows.backup(backupId).verification()).isEqualTo("FAILED");
    assertThatThrownBy(() ->
      service.drill(adminId, backupId)
    ).hasMessageContaining("校验");
    assertThatThrownBy(() -> archive.verify("../../anything")).isInstanceOf(
      cn.between.common.ApiException.class
    );
    mvc
      .perform(
        post("/api/admin/operations/backups/not-found/verify")
          .with(user(principal(adminId)))
          .with(csrf())
      )
      .andExpect(status().isNotFound());
  }

  @Test
  @Order(7)
  void faultsAndAuditPaginationRemainPrivateAndPersistent() throws Exception {
    for (int i = 0; i < 35; i++) faults.mail("VERIFICATION_SEND_FAILED");
    var page = rows.faults(null, "MAIL");
    assertThat(page.items()).hasSize(30);
    assertThat(page.nextCursor()).isNotNull();
    assertThat(
      rows.faults(page.nextCursor(), "MAIL").items()
    ).hasSizeGreaterThanOrEqualTo(5);
    assertThat(rows.faultSummary().mail()).isGreaterThanOrEqualTo(35);
    mvc
      .perform(
        get("/api/admin/operations/audits?action=OPERATIONS_BACKUP").with(
          user(principal(adminId))
        )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].action").value("OPERATIONS_BACKUP"))
      .andExpect(jsonPath("$.items[0].targetId").value(backupId));
    String body = mvc
      .perform(
        get("/api/admin/operations/faults?category=MAIL").with(
          user(principal(adminId))
        )
      )
      .andReturn()
      .getResponse()
      .getContentAsString();
    assertThat(body).doesNotContain("password", "@", "screenshot");
  }

  @Test
  @Order(8)
  void expiredBackupsCleanedWithoutDeletingMedia() throws Exception {
    jdbc.update(
      "UPDATE site_operations_backup SET expires_at=? WHERE id=?",
      java.sql.Timestamp.valueOf(
        LocalDateTime.now(Clock.systemUTC()).minusDays(1)
      ),
      backupId
    );
    service.cleanup();
    assertThat(rows.backup(backupId).status()).isEqualTo("EXPIRED");
    assertThat(Files.exists(archive.backupPath(backupId))).isFalse();
    try (var paths = Files.list(ROOT.resolve("uploads/library"))) {
      assertThat(paths.count()).isEqualTo(1);
    }
  }

  @Test
  @Order(9)
  void freezeWaitsForRunningWritesAndBlocksNewWork() throws Exception {
    maintenance(Mode.READ_ONLY);
    var started = new java.util.concurrent.CountDownLatch(1);
    var release = new java.util.concurrent.CountDownLatch(1);
    var froze = new java.util.concurrent.CountDownLatch(1);
    var attempted = new java.util.concurrent.CountDownLatch(1);
    var worker = java.util.concurrent.CompletableFuture.runAsync(() ->
      gate.background(() -> {
        started.countDown();
        try {
          release.await();
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
        }
      })
    );
    java.util.concurrent.CompletableFuture<Void> freezing = null;
    try {
      assertThat(
        started.await(5, java.util.concurrent.TimeUnit.SECONDS)
      ).isTrue();
      freezing = java.util.concurrent.CompletableFuture.runAsync(() -> {
        attempted.countDown();
        gate.freeze();
        froze.countDown();
      });
      assertThat(
        attempted.await(5, java.util.concurrent.TimeUnit.SECONDS)
      ).isTrue();
      assertThat(
        froze.await(150, java.util.concurrent.TimeUnit.MILLISECONDS)
      ).isFalse();
      release.countDown();
      worker.get(5, java.util.concurrent.TimeUnit.SECONDS);
      freezing.get(5, java.util.concurrent.TimeUnit.SECONDS);
      var ran = new java.util.concurrent.atomic.AtomicBoolean();
      gate.background(() -> ran.set(true));
      assertThat(ran).isFalse();
      mvc
        .perform(
          post("/api/circles")
            .with(user(principal(adminId)))
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{}")
        )
        .andExpect(status().isServiceUnavailable());
      mvc
        .perform(get("/api/admin/operations").with(user(principal(adminId))))
        .andExpect(status().isOk());
    } finally {
      release.countDown();
      try {
        if (freezing != null) freezing.get(
          5,
          java.util.concurrent.TimeUnit.SECONDS
        );
      } finally {
        gate.unfreeze();
      }
    }
    var ran = new java.util.concurrent.atomic.AtomicBoolean();
    gate.background(() -> ran.set(true));
    assertThat(ran).isTrue();
  }

  @Test
  @Order(10)
  void missingReferencedFileFailsBackupAndRemovesPartialArchive()
    throws Exception {
    String asset = UUID.randomUUID().toString();
    String missing = UUID.randomUUID() + ".png";
    jdbc.update(
      "INSERT INTO media_asset(id,owner_id,storage_key,content_type,file_size,width,height,created_at) VALUES(?,?,?,'image/png',3,1,1,CURRENT_TIMESTAMP)",
      asset,
      memberId,
      missing
    );
    try {
      maintenance(Mode.READ_ONLY);
      String id = service.backup(adminId);
      waitIdle();
      assertThat(rows.backup(id).status()).isEqualTo("FAILED");
      assertThat(Files.exists(archive.backupPath(id))).isFalse();
      assertThat(
        Files.exists(archive.backupPath(id).resolveSibling(id + ".part"))
      ).isFalse();
    } finally {
      jdbc.update("DELETE FROM media_asset WHERE id=?", asset);
    }
  }

  @Test
  @Order(11)
  void uploadFailureAndApiFailureAreCapturedWithoutRecordingSensitiveInput()
    throws Exception {
    long before = rows.faultSummary().upload();
    mvc
      .perform(
        multipart("/api/media")
          .file("file", new byte[] { 1, 2, 3 })
          .with(user(principal(memberId)))
          .with(csrf())
      )
      .andExpect(status().isBadRequest());
    assertThat(rows.faultSummary().upload()).isEqualTo(before + 1);
    var req = new org.springframework.mock.web.MockHttpServletRequest(
      "GET",
      "/api/private/token-should-not-be-saved"
    );
    var res = new org.springframework.mock.web.MockHttpServletResponse();
    req.setAttribute(
      org.springframework.web.servlet.HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE,
      "/api/private/{token}"
    );
    new OperationsFaultFilter(faults).doFilter(req, res, (request, response) ->
      ((jakarta.servlet.http.HttpServletResponse) response).setStatus(500)
    );
    assertThat(rows.faults(null, "API").items().getFirst().route()).isEqualTo(
      "/api/private/{token}"
    );
  }
}
