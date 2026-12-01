package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import cn.between.admin.*;
import cn.between.auth.*;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.persistence.*;
import java.io.IOException;
import org.junit.jupiter.api.*;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;

class AdminMailServiceTest {

  private AdminPolicy admin;
  private AppUserMapper users;
  private VerificationMailer mailer;
  private LocalMailSettingsStore store;
  private PasswordEncoder passwords;
  private AdminMailService service;
  private EmailProperties previous;

  @BeforeEach
  void setup() {
    admin = mock(AdminPolicy.class);
    users = mock(AppUserMapper.class);
    mailer = mock(VerificationMailer.class);
    store = mock(LocalMailSettingsStore.class);
    passwords = mock(PasswordEncoder.class);
    previous = new EmailProperties(false, "", 587, "", "", "", "STARTTLS");
    when(mailer.currentSettings()).thenAnswer(call -> previous);
    when(store.writable()).thenReturn(true);
    var user = new AppUser();
    user.id = 1L;
    user.passwordHash = "encoded";
    when(users.selectById(1L)).thenReturn(user);
    when(passwords.matches("Current2026!", "encoded")).thenReturn(true);
    service = new AdminMailService(
      admin,
      users,
      passwords,
      mailer,
      store,
      mock(AdminAuditMapper.class)
    );
  }

  private MockHttpServletRequest local() {
    var request = new MockHttpServletRequest();
    request.setRemoteAddr("127.0.0.1");
    request.setServerName("127.0.0.1");
    request.addHeader("Origin", "http://127.0.0.1:5173");
    return request;
  }

  private AdminMailService.Update input(
    boolean enabled,
    String host,
    String secret
  ) {
    return new AdminMailService.Update(
      enabled,
      host,
      465,
      "sender@example.test",
      secret,
      "sender@example.test",
      "TLS",
      "Current2026!"
    );
  }

  @Test
  void settingViewAndToStringNeverExposePasswords() {
    previous = new EmailProperties(
      true,
      "smtp.example.test",
      465,
      "sender@example.test",
      "very-private-authorization-code",
      "sender@example.test",
      "TLS"
    );
    var state = service.settings(1L, local());
    assertThat(state.enabled()).isTrue();
    assertThat(state.configured()).isTrue();
    assertThat(state.toString()).doesNotContain("very-private");
    assertThat(previous.toString()).doesNotContain("very-private");
    assertThat(
      input(true, "smtp.example.test", "very-private").toString()
    ).doesNotContain("very-private");
  }

  @Test
  void publicTunnelAndNonlocalHostsCannotSubmitMailCredentials()
    throws Exception {
    var tunnel = local();
    tunnel.addHeader("X-Between-Proxy", "tunnel");
    assertThatThrownBy(() ->
      service.update(1L, input(true, "smtp.example.test", "secret"), tunnel)
    ).isInstanceOfSatisfying(ApiException.class, e ->
      assertThat(e.status).isEqualTo(HttpStatus.FORBIDDEN)
    );
    var host = local();
    host.setServerName("xin521.zh.kg");
    assertThatThrownBy(() ->
      service.update(1L, input(true, "smtp.example.test", "secret"), host)
    ).isInstanceOf(ApiException.class);
    var origin = local();
    origin.removeHeader("Origin");
    origin.addHeader("Origin", "http://evil.example");
    assertThatThrownBy(() ->
      service.update(1L, input(true, "smtp.example.test", "secret"), origin)
    ).isInstanceOf(ApiException.class);
    verify(store, never()).save(any());
    verifyNoInteractions(mailer);
  }

  @Test
  void ordinaryAccountCannotViewOrChangeConfiguration() {
    doThrow(ApiException.forbidden()).when(admin).require(2L);
    assertThatThrownBy(() -> service.settings(2L, local())).isInstanceOf(
      ApiException.class
    );
    assertThatThrownBy(() ->
      service.update(2L, input(true, "smtp.example.test", "secret"), local())
    ).isInstanceOf(ApiException.class);
    verifyNoInteractions(mailer, store);
  }

  @Test
  void smtpConnectionFailureRetainsOldFileAndEnabledState() throws Exception {
    doThrow(new jakarta.mail.MessagingException("private SMTP detail"))
      .when(mailer)
      .checkConnection(any());
    assertThatThrownBy(() ->
      service.update(1L, input(true, "smtp.example.test", "secret"), local())
    )
      .isInstanceOf(ApiException.class)
      .hasMessageNotContaining("private SMTP detail");
    verify(store, never()).save(any());
    verify(mailer, never()).configure(any());
    assertThat(previous.enabled()).isFalse();
  }

  @Test
  void persistenceFailureDoesNotEnableMailer() throws Exception {
    doThrow(new IOException("private file path")).when(store).save(any());
    assertThatThrownBy(() ->
      service.update(1L, input(true, "smtp.example.test", "secret"), local())
    )
      .isInstanceOf(ApiException.class)
      .hasMessageNotContaining("private file path");
    verify(mailer, never()).configure(any());
  }

  @Test
  void successfulLocalValidationSavesThenEnablesWithoutEchoingAuthorizationCode()
    throws Exception {
    doAnswer(call -> {
      previous = call.getArgument(0);
      return null;
    })
      .when(mailer)
      .configure(any());
    var result = service.update(
      1L,
      input(true, "smtp.example.test", "secret"),
      local()
    );
    var order = inOrder(mailer, store);
    order.verify(mailer).currentSettings();
    order.verify(mailer).checkConnection(any());
    order.verify(store).save(any());
    order.verify(mailer).configure(any());
    assertThat(result.enabled()).isTrue();
    assertThat(result.toString()).doesNotContain("secret");
  }

  @Test
  void changingSenderNeedsNewAuthorizationCodeAndTestInboxCannotEnableRealMail() {
    previous = new EmailProperties(
      false,
      "old.example.test",
      465,
      "old@example.test",
      "previous-secret",
      "old@example.test",
      "TLS"
    );
    assertThatThrownBy(() ->
      service.update(1L, input(true, "new.example.test", ""), local())
    ).isInstanceOf(ApiException.class);
    service = new AdminMailService(
      admin,
      users,
      passwords,
      mailer,
      store,
      mock(AdminAuditMapper.class)
    );
    assertThatThrownBy(() ->
      service.update(1L, input(true, "127.0.0.1", "secret"), local())
    )
      .isInstanceOf(ApiException.class)
      .hasMessageContaining("真实发信服务");
  }
}
