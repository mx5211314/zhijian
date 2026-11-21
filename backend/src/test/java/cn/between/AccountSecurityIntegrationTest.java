package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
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
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AccountSecurityIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  ObjectMapper json;

  @Autowired
  AccountSecurityService service;

  @Autowired
  AccountRecoveryCodeMapper codes;

  @Autowired
  CircleService circles;

  @Autowired
  PostService posts;

  private AppUser account;

  @BeforeEach
  void setup() {
    account = new AppUser();
    account.username = "safe_" + UUID.randomUUID().toString().substring(0, 8);
    account.passwordHash = passwords.encode("Original2026!");
    account.displayName = "安全测试";
    account.bio = "";
    account.avatarColor = "sage";
    account.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(account);
    account = users.selectById(account.id);
  }

  private MemberPrincipal principal() {
    return new MemberPrincipal(
      account.id,
      account.username,
      "",
      account.authVersion
    );
  }

  private MockHttpSession login(String password) throws Exception {
    var result = mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("username", account.username, "password", password)
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn();
    return (MockHttpSession) result.getRequest().getSession(false);
  }

  @Test
  void passwordChangeRejectsWrongCurrentPasswordAndKeepsOldLogin()
    throws Exception {
    var session = login("Original2026!");
    mvc
      .perform(
        post("/api/auth/password")
          .session(session)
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
    mvc
      .perform(get("/api/auth/me").session(session))
      .andExpect(status().isOk());
  }

  @Test
  void passwordChangeInvalidatesAllOldSessions() throws Exception {
    var first = login("Original2026!");
    var second = login("Original2026!");
    mvc
      .perform(
        post("/api/auth/password")
          .session(first)
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "currentPassword",
                "Original2026!",
                "newPassword",
                "Updated2026!",
                "confirmPassword",
                "Updated2026!"
              )
            )
          )
      )
      .andExpect(status().isNoContent());
    mvc
      .perform(get("/api/auth/me").session(second))
      .andExpect(status().isUnauthorized());
    assertThat(second.isInvalid()).isTrue();
    login("Updated2026!");
    assertThat(
      passwords.matches(
        "Original2026!",
        users.selectById(account.id).passwordHash
      )
    ).isFalse();
  }

  @Test
  void recoveryCodesAreHashedSingleUseAndCanBeRotated() {
    var plain = service.generateRecoveryCodes(account.id, "Original2026!");
    assertThat(plain).hasSize(8);
    var stored = codes.selectList(
      new QueryWrapper<AccountRecoveryCode>().eq("user_id", account.id)
    );
    assertThat(stored).allSatisfy(c ->
      assertThat(plain).doesNotContain(c.codeHash)
    );
    service.recover(
      account.username,
      plain.getFirst(),
      "Recovered2026!",
      "Recovered2026!"
    );
    assertThatThrownBy(() ->
      service.recover(
        account.username,
        plain.getFirst(),
        "Another2026!",
        "Another2026!"
      )
    ).hasMessageContaining("恢复码");
    assertThat(service.security(account.id).recoveryCodesRemaining()).isEqualTo(
      7
    );
    var next = service.generateRecoveryCodes(account.id, "Recovered2026!");
    assertThat(next).doesNotContainAnyElementsOf(plain);
    assertThatThrownBy(() ->
      service.recover(
        account.username,
        plain.get(1),
        "Another2026!",
        "Another2026!"
      )
    ).hasMessageContaining("恢复码");
  }

  @Test
  void recoveryInvalidatesPreviousLoginAndDoesNotExposeCodes()
    throws Exception {
    var session = login("Original2026!");
    var plain = service.generateRecoveryCodes(account.id, "Original2026!");
    mvc
      .perform(
        post("/api/auth/recover")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "username",
                account.username,
                "recoveryCode",
                plain.getFirst(),
                "newPassword",
                "Recovered2026!",
                "confirmPassword",
                "Recovered2026!"
              )
            )
          )
      )
      .andExpect(status().isNoContent());
    mvc
      .perform(get("/api/auth/me").session(session))
      .andExpect(status().isUnauthorized());
    login("Recovered2026!");
  }

  @Test
  void logoutAllKeepsPasswordButRevokesSessions() throws Exception {
    var first = login("Original2026!");
    var second = login("Original2026!");
    mvc
      .perform(
        post("/api/auth/logout-all")
          .session(first)
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(Map.of("currentPassword", "Original2026!"))
          )
      )
      .andExpect(status().isNoContent());
    mvc
      .perform(get("/api/auth/me").session(second))
      .andExpect(status().isUnauthorized());
    login("Original2026!");
  }

  @Test
  void registerRequiresConfirmationAndRejectsInvalidInvitation()
    throws Exception {
    var circle = circles.create(account.id, "邀请验证", "", "forest");
    var invite = circles.invite(circle.id(), account.id);
    var body = new HashMap<String, Object>(
      Map.of(
        "username",
        "new_" + UUID.randomUUID().toString().substring(0, 8),
        "password",
        "NewFriend2026!",
        "confirmPassword",
        "Mismatch2026!",
        "displayName",
        "新朋友",
        "invitation",
        invite.token()
      )
    );
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(body))
      )
      .andExpect(status().isBadRequest());
    body.put("confirmPassword", "NewFriend2026!");
    body.put("invitation", "bad");
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(body))
      )
      .andExpect(status().isBadRequest());
  }

  private Map<String, Object> signup(String username) {
    return new HashMap<>(
      Map.of(
        "username",
        username,
        "password",
        "NewAccount2026!",
        "confirmPassword",
        "NewAccount2026!",
        "displayName",
        "新注册的我"
      )
    );
  }

  @Test
  void openRegistrationCreatesPersonalAccountAndAuthenticatedSessionWithoutJoiningOtherCircles()
    throws Exception {
    var circle = circles.create(account.id, "已有的私人圈子", "", "forest");
    var post = posts.create(
      account.id,
      new PostInput(
        "NOTE",
        "CIRCLE",
        circle.id(),
        "原圈内容",
        "新账号不应看见",
        null,
        "",
        "",
        "",
        List.of()
      )
    );
    var name = "open_" + UUID.randomUUID().toString().substring(0, 8);
    var result = mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(signup(name)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.user.username").value(name))
      .andExpect(jsonPath("$.circleId").doesNotExist())
      .andExpect(jsonPath("$.user.passwordHash").doesNotExist())
      .andReturn();
    var session = (MockHttpSession) result.getRequest().getSession(false);
    assertThat(session).isNotNull();
    var created = users.selectOne(
      new QueryWrapper<AppUser>().eq("username", name)
    );
    assertThat(
      passwords.matches("NewAccount2026!", created.passwordHash)
    ).isTrue();
    mvc
      .perform(get("/api/auth/me").session(session))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.id").value(created.id));
    mvc
      .perform(get("/api/circles").session(session))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$").isEmpty());
    mvc
      .perform(get("/api/posts").session(session))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items").isEmpty());
    mvc
      .perform(get("/api/circles/" + circle.id()).session(session))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/posts/" + post.id()).session(session))
      .andExpect(status().isNotFound());
  }

  @Test
  void openRegistrationRejectsCaseInsensitiveDuplicateUsername()
    throws Exception {
    long count = users.selectCount(null);
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              signup(account.username.toUpperCase(Locale.ROOT))
            )
          )
      )
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.message").value("这个账号已经被使用了"));
    assertThat(users.selectCount(null)).isEqualTo(count);
  }

  @Test
  void directRegistrationStillRejectsInvalidPasswordConfirmationAndUsername()
    throws Exception {
    long count = users.selectCount(null);
    var input = signup("wrong_" + UUID.randomUUID().toString().substring(0, 8));
    input.put("confirmPassword", "Different2026!");
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(input))
      )
      .andExpect(status().isBadRequest());
    input.put("confirmPassword", "NewAccount2026!");
    input.put("username", "不合法的账号");
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(input))
      )
      .andExpect(status().isBadRequest());
    assertThat(users.selectCount(null)).isEqualTo(count);
  }

  @Test
  void directRegistrationRequiresCsrf() throws Exception {
    long count = users.selectCount(null);
    mvc
      .perform(
        post("/api/auth/register")
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              signup("csrf_" + UUID.randomUUID().toString().substring(0, 8))
            )
          )
      )
      .andExpect(status().isForbidden());
    assertThat(users.selectCount(null)).isEqualTo(count);
    mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
  }

  @Test
  void newlyRegisteredAccountCanLogoutAndLoginWithItsOwnPassword()
    throws Exception {
    var name = "login_" + UUID.randomUUID().toString().substring(0, 8);
    var result = mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(signup(name)))
      )
      .andExpect(status().isOk())
      .andReturn();
    var session = (MockHttpSession) result.getRequest().getSession(false);
    mvc
      .perform(post("/api/auth/logout").session(session).with(csrf()))
      .andExpect(status().isNoContent());
    mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("username", name, "password", "WrongPassword2026!")
            )
          )
      )
      .andExpect(status().isUnauthorized());
    var login = mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "username",
                name.toUpperCase(Locale.ROOT),
                "password",
                "NewAccount2026!"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.username").value(name))
      .andReturn();
    mvc
      .perform(
        get("/api/auth/me").session(
          (MockHttpSession) login.getRequest().getSession(false)
        )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.username").value(name));
  }

  @Test
  void suppliedRevokedInvitationIsNotSilentlyIgnoredInOpenMode()
    throws Exception {
    var circle = circles.create(account.id, "撤销邀请", "", "forest");
    var invite = circles.invite(circle.id(), account.id);
    circles.revoke(circle.id(), invite.id(), account.id);
    var name = "revoked_" + UUID.randomUUID().toString().substring(0, 8);
    var input = signup(name);
    input.put("invitation", invite.token());
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(input))
      )
      .andExpect(status().isGone());
    assertThat(
      users.selectCount(new QueryWrapper<AppUser>().eq("username", name))
    ).isZero();
  }

  @Test
  void normalAuthConfigurationAdvertisesOpenRegistrationWithoutDemoPasswords()
    throws Exception {
    mvc
      .perform(get("/api/auth/config"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.demo").value(false))
      .andExpect(jsonPath("$.registrationMode").value("OPEN"))
      .andExpect(jsonPath("$.password").doesNotExist())
      .andExpect(jsonPath("$.username").doesNotExist());
  }

  @Test
  void oversizedUnicodePasswordIsRejectedBeforeHashing() {
    assertThatThrownBy(() ->
      PasswordRules.validate("密".repeat(25), "密".repeat(25))
    ).hasMessageContaining("72");
    assertThatThrownBy(() ->
      PasswordRules.validate("12345678", "87654321")
    ).hasMessageContaining("不一致");
  }

  @Test
  void anonymousUserCannotReadOrGenerateRecoveryCodes() throws Exception {
    mvc.perform(get("/api/auth/security")).andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/auth/recovery-codes")
          .with(csrf())
          .contentType("application/json")
          .content("{\"currentPassword\":\"Original2026!\"}")
      )
      .andExpect(status().isUnauthorized());
  }
}
