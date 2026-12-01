package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EmailSecurityIntegrationTest {

  @Autowired
  EmailSecurityService service;

  @Autowired
  AccountSecurityService accounts;

  @Autowired
  cn.between.auth.SecurityEventService securityEvents;

  @Autowired
  EmailChallengeMapper challenges;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  JdbcTemplate jdbc;

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @MockitoBean
  VerificationMailer mailer;

  record Mail(String address, String code, String purpose) {}

  private final List<Mail> delivered = new CopyOnWriteArrayList<>();
  private AppUser owner, other;
  private String prefix;

  @BeforeEach
  void setup() {
    reset(mailer);
    delivered.clear();
    when(mailer.enabled()).thenReturn(true);
    doAnswer(call -> {
      delivered.add(
        new Mail(call.getArgument(0), call.getArgument(1), call.getArgument(2))
      );
      return null;
    })
      .when(mailer)
      .queue(
        nullable(String.class),
        anyString(),
        anyString(),
        any(LocalDateTime.class)
      );
    prefix = "email_" + UUID.randomUUID().toString().substring(0, 8);
    owner = account("_a");
    other = account("_b");
  }

  @AfterEach
  void cleanup() {
    var ids = List.of(owner.id, other.id);
    challenges.delete(new QueryWrapper<EmailChallenge>().in("user_id", ids));
    jdbc.update(
      "DELETE FROM account_recovery_code WHERE user_id IN (?,?)",
      owner.id,
      other.id
    );
    users.deleteByIds(ids);
  }

  private AppUser account(String suffix) {
    var u = new AppUser();
    u.username = prefix + suffix;
    u.displayName = "邮箱测试";
    u.bio = "";
    u.avatarColor = "sage";
    u.passwordHash = passwords.encode("Original2026!");
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(u);
    return u;
  }

  private String email(AppUser u) {
    return u.username + "@example.test";
  }

  private Mail last() {
    return delivered.getLast();
  }

  private void bind(AppUser u) {
    var request = service.requestBinding(u.id, email(u), "Original2026!");
    service.verifyBinding(
      u.id,
      request.challengeId(),
      last().code(),
      "Original2026!"
    );
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, "", u.authVersion);
  }

  private MockHttpSession login(AppUser u) throws Exception {
    return (MockHttpSession) mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("username", u.username, "password", "Original2026!")
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn()
      .getRequest()
      .getSession(false);
  }

  @Test
  void bindingRequiresPasswordAndVerifiedMailboxRemainsPrivate()
    throws Exception {
    assertThatThrownBy(() ->
      service.requestBinding(owner.id, email(owner), "wrong")
    ).isInstanceOf(ApiException.class);
    assertThat(delivered).isEmpty();
    bind(owner);
    assertThat(service.settings(owner.id).bound()).isTrue();
    assertThat(service.settings(owner.id).emailHint()).doesNotContain(
      owner.username
    );
    assertThat(users.selectById(owner.id).emailAddress).isEqualTo(email(owner));
    mvc
      .perform(get("/api/auth/me").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.emailAddress").doesNotExist())
      .andExpect(jsonPath("$.email").doesNotExist());
    assertThat(
      json.writeValueAsString(service.settings(owner.id))
    ).doesNotContain(email(owner));
  }

  @Test
  void codeHashesAreNotPlainAndWrongAttemptsCommitUntilLocked() {
    var request = service.requestBinding(
      owner.id,
      email(owner),
      "Original2026!"
    );
    String code = last().code();
    var stored = challenges.selectById(request.challengeId());
    assertThat(stored.codeHash).startsWith("$2").isNotEqualTo(code);
    assertThat(passwords.matches(code, stored.codeHash)).isTrue();
    String wrong = code.equals("000000") ? "111111" : "000000";
    for (int i = 1; i <= 5; i++) {
      assertThatThrownBy(() ->
        service.verifyBinding(
          owner.id,
          request.challengeId(),
          wrong,
          "Original2026!"
        )
      ).isInstanceOf(EmailCodeRejected.class);
      assertThat(
        challenges.selectById(request.challengeId()).failures
      ).isEqualTo(i);
    }
    assertThatThrownBy(() ->
      service.verifyBinding(
        owner.id,
        request.challengeId(),
        code,
        "Original2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    assertThat(service.settings(owner.id).bound()).isFalse();
  }

  @Test
  void bindingCannotBeUsedForResetOrAnotherAccountAndResendingInvalidatesOld() {
    var first = service.requestBinding(owner.id, email(owner), "Original2026!");
    String code = last().code();
    assertThatThrownBy(() ->
      service.resetPassword(
        first.challengeId(),
        code,
        "NewPassword2026!",
        "NewPassword2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    assertThatThrownBy(() ->
      service.verifyBinding(
        other.id,
        first.challengeId(),
        code,
        "Original2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    var next = service.requestBinding(owner.id, email(owner), "Original2026!");
    String nextCode = last().code();
    assertThatThrownBy(() ->
      service.verifyBinding(
        owner.id,
        first.challengeId(),
        code,
        "Original2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    service.verifyBinding(
      owner.id,
      next.challengeId(),
      nextCode,
      "Original2026!"
    );
    assertThat(service.settings(owner.id).bound()).isTrue();
  }

  @Test
  void expiredChallengeAndPasswordChangedChallengeCannotBind() {
    var request = service.requestBinding(
      owner.id,
      email(owner),
      "Original2026!"
    );
    String code = last().code();
    challenges.update(
      null,
      new UpdateWrapper<EmailChallenge>()
        .eq("id", request.challengeId())
        .set("expires_at", LocalDateTime.now(Clock.systemUTC()).minusSeconds(1))
    );
    assertThatThrownBy(() ->
      service.verifyBinding(
        owner.id,
        request.challengeId(),
        code,
        "Original2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    var newRequest = service.requestBinding(
      owner.id,
      email(owner),
      "Original2026!"
    );
    String newCode = last().code();
    accounts.changePassword(
      owner.id,
      "Original2026!",
      "Changed2026!",
      "Changed2026!"
    );
    assertThatThrownBy(() ->
      service.verifyBinding(
        owner.id,
        newRequest.challengeId(),
        newCode,
        "Changed2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
  }

  @Test
  void unverifiedOrUnknownAccountsHaveSameResponseWithoutEmailDelivery() {
    var unbound = service.requestRecovery(owner.username, email(owner));
    assertThat(last().address()).isNull();
    var unknown = service.requestRecovery("unknown_" + prefix, email(owner));
    assertThat(last().address()).isNull();
    assertThat(unbound.message()).isEqualTo(unknown.message());
    assertThat(unbound.retryAfterSeconds()).isEqualTo(
      unknown.retryAfterSeconds()
    );
    assertThat(challenges.selectById(unknown.challengeId())).isNull();
    bind(owner);
    var valid = service.requestRecovery(owner.username, email(owner));
    assertThat(last().address()).isEqualTo(email(owner));
    assertThat(valid.message()).isEqualTo(unknown.message());
    service.requestRecovery(owner.username, email(other));
    assertThat(last().address()).isNull();
  }

  @Test
  void resetInvalidatesAllSessionsOldRecoveryCodesAndCannotReplay()
    throws Exception {
    bind(owner);
    var session = login(owner);
    accounts.generateRecoveryCodes(owner.id, "Original2026!");
    var request = service.requestRecovery(owner.username, email(owner));
    String code = last().code();
    service.resetPassword(
      request.challengeId(),
      code,
      "MailReset2026!",
      "MailReset2026!"
    );
    assertThat(
      passwords.matches(
        "MailReset2026!",
        users.selectById(owner.id).passwordHash
      )
    ).isTrue();
    assertThat(users.selectById(owner.id).authVersion).isEqualTo(1L);
    assertThat(accounts.security(owner.id).recoveryCodesRemaining()).isZero();
    mvc
      .perform(get("/api/auth/me").session(session))
      .andExpect(status().isUnauthorized());
    assertThatThrownBy(() ->
      service.resetPassword(
        request.challengeId(),
        code,
        "Second2026!",
        "Second2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
  }

  @Test
  void resetWrongAttemptsPersistAndUnbindingInvalidatesRecovery() {
    bind(owner);
    var request = service.requestRecovery(owner.username, email(owner));
    String code = last().code();
    assertThatThrownBy(() ->
      service.resetPassword(
        request.challengeId(),
        "x",
        "NewPassword2026!",
        "NewPassword2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    assertThat(challenges.selectById(request.challengeId()).failures).isEqualTo(
      1
    );
    service.unbind(owner.id, "Original2026!");
    assertThatThrownBy(() ->
      service.resetPassword(
        request.challengeId(),
        code,
        "NewPassword2026!",
        "NewPassword2026!"
      )
    ).isInstanceOf(EmailCodeRejected.class);
    assertThat(service.settings(owner.id).bound()).isFalse();
  }

  @Test
  void sameMailboxCannotBindToTwoAccounts() {
    bind(owner);
    var request = service.requestBinding(
      other.id,
      email(owner),
      "Original2026!"
    );
    String code = last().code();
    assertThatThrownBy(() ->
      service.verifyBinding(
        other.id,
        request.challengeId(),
        code,
        "Original2026!"
      )
    ).isInstanceOf(ApiException.class);
    assertThat(users.selectById(other.id).emailAddress).isNull();
    assertThat(users.selectById(owner.id).emailAddress).isEqualTo(email(owner));
  }

  @Test
  void mailboxChangesGeneratePrivateAlertsOnlyAfterSuccessfulVerification() throws Exception {
    bind(owner);
    assertThat(securityEvents.summary(owner.id).alerts()).singleElement()
      .satisfies(event -> assertThat(event.kind()).isEqualTo("EMAIL_BOUND"));
    String replacement = "changed_" + email(owner);
    var requested = service.requestBinding(owner.id, replacement, "Original2026!");
    assertThat(securityEvents.summary(owner.id).unreadCount()).isEqualTo(1);
    var originalVerifiedAt = users.selectById(owner.id).emailVerifiedAt;
    assertThat(users.selectById(owner.id).emailAddress).isEqualTo(email(owner));
    String correctCode = last().code();
    String wrongCode = correctCode.equals("000000") ? "111111" : "000000";
    assertThatThrownBy(() -> service.verifyBinding(owner.id, requested.challengeId(), wrongCode, "Original2026!"))
      .isInstanceOf(EmailCodeRejected.class);
    assertThat(users.selectById(owner.id).emailAddress).isEqualTo(email(owner));
    assertThat(users.selectById(owner.id).emailVerifiedAt).isEqualTo(originalVerifiedAt);
    assertThat(securityEvents.summary(owner.id).unreadCount()).isEqualTo(1);
    service.verifyBinding(owner.id, requested.challengeId(), correctCode, "Original2026!");
    assertThat(users.selectById(owner.id).emailAddress).isEqualTo(replacement);
    assertThatThrownBy(() -> service.verifyBinding(owner.id, requested.challengeId(), correctCode, "Original2026!"))
      .isInstanceOf(EmailCodeRejected.class);
    service.unbind(owner.id, "Original2026!");
    service.unbind(owner.id, "Original2026!");
    assertThat(securityEvents.list(owner.id, null).items()).extracting(event -> event.kind())
      .containsExactly("EMAIL_UNBOUND", "EMAIL_CHANGED", "EMAIL_BOUND");
    assertThat(securityEvents.summary(other.id).unreadCount()).isZero();
    assertThat(json.writeValueAsString(securityEvents.list(owner.id, null)))
      .doesNotContain(email(owner), replacement, correctCode, "Original2026!");
  }

  @Test
  void endpointsEnforceCsrfLoginAndDisabledMailNeverPretendsToSend()
    throws Exception {
    mvc.perform(get("/api/auth/email")).andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/auth/email-recovery/code")
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("username", owner.username, "email", email(owner))
            )
          )
      )
      .andExpect(status().isForbidden());
    when(mailer.enabled()).thenReturn(false);
    mvc
      .perform(
        post("/api/auth/email-recovery/code")
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("username", owner.username, "email", email(owner))
            )
          )
      )
      .andExpect(status().isServiceUnavailable())
      .andExpect(jsonPath("$.code").value("EMAIL_DISABLED"));
    verify(mailer, never()).queue(
      nullable(String.class),
      anyString(),
      anyString(),
      any(LocalDateTime.class)
    );
  }

  @Test
  void twoConcurrentResetsOnlyOneCommits() throws Exception {
    bind(owner);
    var request = service.requestRecovery(owner.username, email(owner));
    String code = last().code();
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var results = List.of("FirstMail2026!", "OtherMail2026!")
        .stream()
        .map(password ->
          executor.submit(() -> {
            start.await(5, TimeUnit.SECONDS);
            try {
              service.resetPassword(
                request.challengeId(),
                code,
                password,
                password
              );
              return true;
            } catch (EmailCodeRejected rejected) {
              return false;
            }
          })
        )
        .toList();
      start.countDown();
      int success = 0;
      for (var result : results)
        if (result.get(15, TimeUnit.SECONDS)) success++;
      assertThat(success).isEqualTo(1);
      assertThat(users.selectById(owner.id).authVersion).isEqualTo(1L);
    }
  }
}
