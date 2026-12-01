package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.admin.AdminProperties;
import cn.between.auth.MemberPrincipal;
import cn.between.monitoring.MonitoringMetrics;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockPart;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
  properties = {
    "spring.datasource.url=jdbc:h2:mem:monitoring-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "between.capsules.scheduling-enabled=false",
    "between.operations.directory=./target/monitoring-operations",
  }
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class MonitoringIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  AdminProperties admins;

  @Autowired
  MonitoringMetrics metrics;

  long adminId, memberId;

  MemberPrincipal principal(long id) {
    return new MemberPrincipal(id, "monitoring", "", 0L);
  }

  @BeforeEach
  void accounts() {
    adminId = account();
    memberId = account();
    admins.setIds(Long.toString(adminId));
  }

  long account() {
    jdbc.update(
      "INSERT INTO app_user(username,display_name,password_hash,bio,avatar_color,auth_version,created_at) VALUES(?,?,'hash','','sage',0,CURRENT_TIMESTAMP)",
      "mon_" + UUID.randomUUID().toString().substring(0, 20),
      "监控测试"
    );
    return jdbc.queryForObject("SELECT MAX(id) FROM app_user", Long.class);
  }

  @AfterEach
  void reset() {
    admins.setIds("");
  }

  @Test
  void adminOnlyPoolAndRevocation() throws Exception {
    mvc
      .perform(get("/api/admin/operations/monitoring"))
      .andExpect(status().isUnauthorized());
    mvc
      .perform(
        get("/api/admin/operations/monitoring").with(user(principal(memberId)))
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        get("/api/admin/operations/monitoring").with(user(principal(adminId)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.windowSeconds").value(900))
      .andExpect(jsonPath("$.pool.available").value(true))
      .andExpect(jsonPath("$.pool.max").isNumber())
      .andExpect(jsonPath("$.pool.pending").isNumber());
    admins.setIds("");
    mvc
      .perform(
        get("/api/admin/operations/monitoring").with(user(principal(adminId)))
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void loginAndUploadIncludeSecurityRejections() throws Exception {
    long logins = metrics.snapshot().logins().total(),
      uploads = metrics.snapshot().imageUploads().total();
    mvc
      .perform(
        post("/api/auth/login")
          .contentType(MediaType.APPLICATION_JSON)
          .content("{}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{}")
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(post("/api/media").with(csrf()))
      .andExpect(status().isUnauthorized());
    mvc
      .perform(
        multipart("/api/media")
          .file(
            new MockMultipartFile("file", "bad.png", "image/png", new byte[] {
              1,
              2,
              3,
            })
          )
          .with(csrf())
          .with(user(principal(memberId)))
      )
      .andExpect(status().isBadRequest());
    assertThat(metrics.snapshot().logins().total() - logins).isEqualTo(2);
    assertThat(metrics.snapshot().imageUploads().total() - uploads).isEqualTo(
      2
    );
  }

  @Test
  void sharedItemPhotosAreCountedWithoutTreatingMetadataAsUpload()
    throws Exception {
    long before = metrics.snapshot().imageUploads().total();
    var data = new MockPart(
      "data",
      "{\"name\":\"\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8)
    );
    data.getHeaders().setContentType(MediaType.APPLICATION_JSON);
    mvc.perform(
      multipart("/api/circles/987654321/shared-items")
        .part(data)
        .with(csrf())
        .with(user(principal(memberId)))
    );
    assertThat(metrics.snapshot().imageUploads().total()).isEqualTo(before);
    mvc
      .perform(
        multipart("/api/circles/987654321/shared-items")
          .part(data)
          .file(
            new MockMultipartFile("photos", "bad.png", "image/png", new byte[] {
              1,
              2,
              3,
            })
          )
          .with(csrf())
          .with(user(principal(memberId)))
      )
      .andExpect(status().isBadRequest());
    assertThat(metrics.snapshot().imageUploads().total()).isEqualTo(before + 1);
  }

  @Test
  void anonymousResourcesRequireCsrfValidateBoundsAndExcludeSelfTraffic()
    throws Exception {
    String input =
      "{\"samples\":[{\"kind\":\"SCRIPT\",\"loaded\":3,\"failed\":1}]}";
    long before = metrics.snapshot().resources().total(),
      api = metrics.snapshot().api().total();
    mvc
      .perform(
        post("/api/monitoring/resources")
          .contentType(MediaType.APPLICATION_JSON)
          .content(input)
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/monitoring/resources")
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(input)
      )
      .andExpect(status().isNoContent());
    for (String bad : List.of(
      "{\"samples\":[null]}",
      "{\"samples\":[]}",
      input.replace("SCRIPT", "/private/path?token=secret"),
      input.replace("\"loaded\":3", "\"loaded\":-1"),
      input.replace("\"loaded\":3", "\"loaded\":200")
    )) {
      mvc
        .perform(
          post("/api/monitoring/resources")
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(bad)
        )
        .andExpect(status().isBadRequest());
    }
    assertThat(metrics.snapshot().resources().total() - before).isEqualTo(4);
    assertThat(metrics.snapshot().api().total()).isEqualTo(api);
  }

  @Test
  void routeAggregationDoesNotExposeIdentifiersOrQueries() throws Exception {
    mvc.perform(
      get("/api/circles/987654321?token=secret@example.com").with(
        user(principal(memberId))
      )
    );
    mvc.perform(
      get("/api/does-not-exist-unique-secret").with(user(principal(memberId)))
    );
    var routes = metrics.snapshot().routes().toString();
    assertThat(routes).doesNotContain(
      "987654321",
      "secret@example.com",
      "does-not-exist-unique-secret"
    );
    assertThat(routes).contains("/api/circles/{id}");
  }
}
