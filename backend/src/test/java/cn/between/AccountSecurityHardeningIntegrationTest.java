package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.SecurityEventService;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountSecurityHardeningIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  ObjectMapper json;

  @Autowired
  SecurityEventService events;

  AppUser owner;
  String network;

  @BeforeEach
  void setup() {
    network = "198.19." + new Random().nextInt(250) + ".";
    owner = new AppUser();
    owner.username = "hard_" + UUID.randomUUID().toString().substring(0, 8);
    owner.displayName = "安全补强测试";
    owner.bio = "";
    owner.avatarColor = "sage";
    owner.authVersion = 0L;
    owner.passwordHash = passwords.encode("Original2026!");
    owner.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(owner);
  }

  @AfterEach
  void cleanup() {
    users.deleteById(owner.id);
  }

  MockHttpServletRequestBuilder source(
    MockHttpServletRequestBuilder request,
    int host
  ) {
    return request.with(r -> {
      r.setRemoteAddr(network + host);
      return r;
    });
  }

  ResultActions login(String username, String password, int host)
    throws Exception {
    return mvc.perform(
      source(post("/api/auth/login"), host)
        .with(csrf())
        .contentType("application/json")
        .content(
          json.writeValueAsString(
            Map.of("username", username, "password", password)
          )
        )
    );
  }

  MockHttpSession session() throws Exception {
    return (MockHttpSession) login(owner.username, "Original2026!", 250)
      .andExpect(status().isOk())
      .andReturn()
      .getRequest()
      .getSession(false);
  }

  @Test
  void rotatedAddressesCannotBypassAccountLimitOrCreateSuccessAudit()
    throws Exception {
    for (int i = 1; i <= 8; i++) login(
      " " + owner.username.toUpperCase(Locale.ROOT) + " ",
      "wrong",
      i
    )
      .andExpect(status().isUnauthorized())
      .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    login(owner.username, "Original2026!", 9)
      .andExpect(status().isTooManyRequests())
      .andExpect(header().string("Retry-After", "900"))
      .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    assertThat(events.list(owner.id, null).items()).isEmpty();
  }

  @Test
  void unknownAccountsHaveSameLimitAndSpoofedHeadersDoNotRotateSource()
    throws Exception {
    String absent = "absent_" + UUID.randomUUID().toString().substring(0, 8);
    for (int i = 0; i < 60; i++) {
      mvc
        .perform(
          source(post("/api/auth/login"), 200)
            .with(csrf())
            .header("X-Forwarded-For", "203.0.113." + i)
            .header("X-Real-IP", "203.0.113." + i)
            .header("Forwarded", "for=203.0.113." + i)
            .contentType("application/json")
            .content(
              json.writeValueAsString(
                Map.of("username", absent + i, "password", "wrong")
              )
            )
        )
        .andExpect(status().isUnauthorized());
    }
    login(owner.username, "Original2026!", 200)
      .andExpect(status().isTooManyRequests())
      .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    login(owner.username, "Original2026!", 201).andExpect(status().isOk());
    assertThat(events.list(owner.id, null).items()).hasSize(1);
  }

  @Test
  void sensitiveEndpointsSharePasswordBudgetAcrossSessionsAndAddresses()
    throws Exception {
    var first = session();
    var second = session();
    for (int i = 0; i < 8; i++) {
      String path = switch (i % 4) {
        case 0 -> "/api/auth/password";
        case 1 -> "/api/auth/recovery-codes";
        case 2 -> "/api/auth/logout-all";
        default -> "/api/auth/email";
      };
      var request = i % 4 == 3 ? delete(path) : post(path);
      mvc
        .perform(
          source(request, i + 1)
            .session(i % 2 == 0 ? first : second)
            .with(csrf())
            .contentType("application/json")
            .content(
              json.writeValueAsString(
                Map.of(
                  "currentPassword",
                  "wrong",
                  "newPassword",
                  "Updated2026!",
                  "confirmPassword",
                  "Updated2026!"
                )
              )
            )
        )
        .andExpect(status().isBadRequest());
    }
    mvc
      .perform(
        source(post("/api/auth/recovery-codes"), 20)
          .session(second)
          .with(csrf())
          .contentType("application/json")
          .content("{\"currentPassword\":\"Original2026!\"}")
      )
      .andExpect(status().isTooManyRequests())
      .andExpect(header().string("Retry-After", "900"));
    assertThat(users.selectById(owner.id).authVersion).isZero();
    assertThat(events.list(owner.id, null).items()).allSatisfy(event ->
      assertThat(event.kind()).isEqualTo("NEW_DEVICE_LOGIN")
    );
    mvc
      .perform(source(get("/api/auth/me"), 20).session(first))
      .andExpect(status().isOk());
    mvc
      .perform(source(get("/api/auth/devices"), 20).session(second))
      .andExpect(status().isOk());
  }

  @Test
  void forgedWriteWithoutCsrfCannotConsumePasswordBudget() throws Exception {
    var session = session();
    for (int i = 0; i < 10; i++) {
      mvc
        .perform(
          source(post("/api/auth/recovery-codes"), 40)
            .session(session)
            .contentType("application/json")
            .content("{\"currentPassword\":\"wrong\"}")
        )
        .andExpect(status().isForbidden());
    }
    var response = mvc
      .perform(
        source(post("/api/auth/recovery-codes"), 40)
          .session(session)
          .with(csrf())
          .contentType("application/json")
          .content("{\"currentPassword\":\"Original2026!\"}")
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.codes.length()").value(8))
      .andReturn();
    String audit = json.writeValueAsString(events.list(owner.id, null));
    assertThat(audit)
      .contains("RECOVERY_CODES_RENEWED")
      .doesNotContain("Original2026!", network + "40");
    for (var code : json
      .readTree(response.getResponse().getContentAsString())
      .get("codes"))
      assertThat(audit).doesNotContain(code.asText());
  }
}
