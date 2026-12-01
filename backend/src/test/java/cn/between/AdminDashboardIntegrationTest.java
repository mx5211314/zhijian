package cn.between;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.admin.AdminProperties;
import cn.between.auth.MemberPrincipal;
import java.sql.Timestamp;
import java.time.*;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@SpringBootTest(
  properties = {
    "spring.datasource.url=jdbc:h2:mem:admin-dashboard-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "between.capsules.scheduling-enabled=false",
  }
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class AdminDashboardIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  AdminProperties admins;

  long adminId;
  long memberId;
  long requestId;
  long announcementId;
  long circleId;
  long inviteId;

  private long user(String displayName) {
    jdbc.update(
      "INSERT INTO app_user(username,display_name,password_hash,bio,avatar_color,auth_version,created_at) VALUES(?,?,'hash','','sage',0,CURRENT_TIMESTAMP)",
      "dashboard_" +
        UUID.randomUUID().toString().replace("-", "").substring(0, 20),
      displayName
    );
    return jdbc.queryForObject("SELECT MAX(id) FROM app_user", Long.class);
  }

  @BeforeEach
  void seed() {
    adminId = user("运行管理员");
    memberId = user("普通成员");
    admins.setIds(Long.toString(adminId));
    jdbc.update(
      "INSERT INTO circle(name,description,cover_key,owner_id,visibility,status,created_at) VALUES('仅管理员可见','不可对外公开介绍','forest',?,'PRIVATE','ACTIVE',CURRENT_TIMESTAMP)",
      memberId
    );
    circleId = jdbc.queryForObject("SELECT MAX(id) FROM circle", Long.class);
    jdbc.update(
      "INSERT INTO circle_invite(circle_id,created_by,token_hash,expires_at,max_uses,use_count,revoked) VALUES(?,?,'dashboard-invite',?,1,0,FALSE)",
      circleId,
      memberId,
      Timestamp.valueOf(LocalDateTime.now(ZoneOffset.UTC).plusDays(2))
    );
    inviteId = jdbc.queryForObject(
      "SELECT MAX(id) FROM circle_invite",
      Long.class
    );
    jdbc.update(
      "INSERT INTO circle_join_request(circle_id,invite_id,applicant_id,message,status,created_at) VALUES(?,?,?,'申请详情不应对站点管理员公开','PENDING',CURRENT_TIMESTAMP)",
      circleId,
      inviteId,
      adminId
    );
    requestId = jdbc.queryForObject(
      "SELECT MAX(id) FROM circle_join_request",
      Long.class
    );
    jdbc.update(
      "INSERT INTO site_announcement(creator_id,updated_by,title,summary,body,kind,status,occurred_on,published_at,revision,historical,request_key,request_hash,created_at,updated_at) VALUES(?,?,?,'','不能通过事件接口读取的公告正文','UPDATE','PUBLISHED',?,CURRENT_TIMESTAMP,1,FALSE,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
      adminId,
      adminId,
      "后台验收公告 " + UUID.randomUUID(),
      LocalDate.now(ZoneOffset.UTC),
      UUID.randomUUID().toString(),
      "a".repeat(64)
    );
    announcementId = jdbc.queryForObject(
      "SELECT MAX(id) FROM site_announcement",
      Long.class
    );
    jdbc.update(
      "INSERT INTO admin_audit(actor_id,announcement_id,action,created_at) VALUES(?,?,'ANNOUNCEMENT_PUBLISH',?)",
      adminId,
      announcementId,
      Timestamp.valueOf(
        LocalDateTime.ofInstant(
          Instant.parse("2026-11-27T01:02:03Z"),
          ZoneOffset.UTC
        )
      )
    );
  }

  @AfterEach
  void cleanup() {
    jdbc.update("DELETE FROM admin_audit WHERE actor_id=?", adminId);
    jdbc.update("DELETE FROM site_announcement WHERE id=?", announcementId);
    jdbc.update("DELETE FROM circle_join_request WHERE id=?", requestId);
    jdbc.update("DELETE FROM circle_invite WHERE id=?", inviteId);
    jdbc.update("DELETE FROM circle WHERE id=?", circleId);
    jdbc.update("DELETE FROM app_user WHERE id IN (?,?)", adminId, memberId);
    admins.setIds("");
  }

  private MemberPrincipal principal(long id) {
    return new MemberPrincipal(id, "dashboard", "", 0L);
  }

  private RequestPostProcessor authenticated(long id) {
    var principal = principal(id);
    return authentication(
      new UsernamePasswordAuthenticationToken(
        principal,
        principal.getPassword(),
        principal.getAuthorities()
      )
    );
  }

  @Test
  void onlyCurrentSiteAdminsCanReadAggregatesAndPrivateCircleRequestDetailsNeverLeaveTheDatabase()
    throws Exception {
    mvc
      .perform(get("/api/admin/dashboard"))
      .andExpect(status().isUnauthorized());
    mvc
      .perform(get("/api/admin/dashboard").with(authenticated(memberId)))
      .andExpect(status().isForbidden());
    mvc
      .perform(get("/api/admin/dashboard").with(authenticated(adminId)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.accounts").value(2))
      .andExpect(jsonPath("$.circles").value(1))
      .andExpect(jsonPath("$.activeCircles").value(1))
      .andExpect(jsonPath("$.archivedCircles").value(0))
      .andExpect(jsonPath("$.pendingRequests").value(1))
      .andExpect(jsonPath("$.publishedAnnouncements").value(1))
      .andExpect(jsonPath("$.measuredAt").isNotEmpty())
      .andExpect(jsonPath("$.requests").doesNotExist())
      .andExpect(jsonPath("$.circles[0]").doesNotExist());
    jdbc.update("UPDATE circle_invite SET revoked=TRUE");
    mvc
      .perform(get("/api/admin/dashboard").with(authenticated(adminId)))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.pendingRequests").value(0));
  }

  @Test
  void listsAreCursorPagedFilteredRedactedAndDoNotTurnFeatureDatesIntoPublicationTimes()
    throws Exception {
    mvc
      .perform(
        get("/api/admin/dashboard/publications").with(authenticated(adminId))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].actorName").value("运行管理员"))
      .andExpect(jsonPath("$.items[0].announcementId").value(announcementId))
      .andExpect(jsonPath("$.items[0].title").isNotEmpty())
      .andExpect(jsonPath("$.items[0].createdAt").value("2026-11-27T01:02:03Z"))
      .andExpect(jsonPath("$.items[0].body").doesNotExist())
      .andExpect(jsonPath("$.items[0].message").doesNotExist());
    mvc
      .perform(
        get("/api/admin/dashboard/audits?action=ANNOUNCEMENT_EDIT").with(
          authenticated(adminId)
        )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items").isEmpty());
    mvc
      .perform(
        get("/api/admin/dashboard/audits?cursor=0").with(authenticated(adminId))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        get("/api/admin/dashboard/publications?action=FEEDBACK_REPLY").with(
          authenticated(adminId)
        )
      )
      .andExpect(status().isBadRequest());
    admins.setIds("");
    mvc
      .perform(get("/api/admin/dashboard/audits").with(authenticated(adminId)))
      .andExpect(status().isForbidden());
  }
}
