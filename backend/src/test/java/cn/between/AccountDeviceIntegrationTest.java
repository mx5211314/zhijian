package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountDeviceIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired AppUserMapper users;
  @Autowired AccountLoginDeviceMapper devices;
  @Autowired AccountSecurityEventMapper eventRows;
  @Autowired SecurityEventService events;
  @Autowired AccountSecurityService accounts;
  @Autowired AccountDeviceController deviceController;
  @Autowired DeviceSessionService sessionDevices;
  @Autowired PasswordEncoder passwords;
  @Autowired ObjectMapper json;
  private AppUser owner, other;
  private static final String CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36";
  private static final String MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1 Safari/604.1";

  @BeforeEach
  void setup() { owner = account(); other = account(); }

  @AfterEach
  void cleanup() { users.deleteByIds(List.of(owner.id, other.id)); }

  private AppUser account() {
    var user = new AppUser();
    user.username = "device_" + UUID.randomUUID().toString().substring(0, 8);
    user.displayName = "设备测试";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.passwordHash = passwords.encode("Original2026!");
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private MvcResult login(AppUser account, String agent, Cookie... cookies) throws Exception {
    var request = post("/api/auth/login").with(csrf()).header("User-Agent", agent)
      .with(r -> { r.setRemoteAddr("203.0.113.72"); return r; })
      .contentType("application/json").content(json.writeValueAsString(Map.of("username", account.username, "password", "Original2026!")));
    if (cookies.length > 0) request.cookie(cookies);
    return mvc.perform(request).andExpect(status().isOk()).andReturn();
  }

  private MockHttpSession session(MvcResult result) { return (MockHttpSession) result.getRequest().getSession(false); }
  private AccountLoginDevice device(AppUser user, String name) {
    return devices.selectOne(new QueryWrapper<AccountLoginDevice>().eq("user_id", user.id).eq("device_name", name).isNull("revoked_at"));
  }

  @Test
  void deviceListIsPrivateHasCurrentAndNeverReturnsCredentials() throws Exception {
    var first = login(owner, CHROME);
    login(owner, MOBILE);
    login(other, CHROME);
    var result = mvc.perform(get("/api/auth/devices").session(session(first)))
      .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
      .andExpect(jsonPath("$[0].current").value(true)).andExpect(jsonPath("$[0].name").value("Windows · Chrome"))
      .andExpect(jsonPath("$[0].addressHint").value("203.0.*.*")).andReturn();
    var body = result.getResponse().getContentAsString();
    assertThat(body).doesNotContain("sessionHash", "browserHash", "203.0.113.72", "passwordHash", "userId");
    assertThat(json.readTree(body).get(0).get("id").asText()).isNotEqualTo(session(first).getId());
    assertThat(device(owner, "Windows · Chrome").sessionHash).hasSize(64).isNotEqualTo(session(first).getId());
    assertThat(json.readTree(body).get(0).get("lastActiveAt").asText()).endsWith("Z");
    String header = first.getResponse().getHeader("Set-Cookie");
    assertThat(header).contains("HttpOnly", "SameSite=Lax", "Path=/");
    mvc.perform(get("/api/auth/devices")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/security/events")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/security/summary")).andExpect(status().isUnauthorized());
  }

  @Test
  void individualRevocationDoesNotAffectCurrentOrOtherAccountAndCannotCrossAccounts() throws Exception {
    var first = session(login(owner, CHROME));
    var second = session(login(owner, MOBILE));
    var stranger = session(login(other, CHROME));
    var target = device(owner, "iPhone · Safari");
    var foreignDevice = device(other, "Windows · Chrome");
    mvc.perform(delete("/api/auth/devices/" + foreignDevice.id).session(first).with(csrf())).andExpect(status().isNotFound());
    mvc.perform(delete("/api/auth/devices/" + target.id).session(first)).andExpect(status().isForbidden());
    mvc.perform(delete("/api/auth/devices/" + target.id).session(first).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.current").value(false));
    mvc.perform(delete("/api/auth/devices/" + target.id).session(first).with(csrf())).andExpect(status().isOk());
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("SESSION_REVOKED"));
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    mvc.perform(get("/api/auth/me").session(stranger)).andExpect(status().isOk());
    assertThat(events.list(owner.id, null).items().stream().filter(e -> e.kind().equals("DEVICE_SIGNED_OUT"))).hasSize(1);
  }

  @Test
  void logoutOthersKeepsCurrentSessionAndRevokesUnregisteredLegacySessions() throws Exception {
    var first = session(login(owner, CHROME));
    var second = session(login(owner, MOBILE));
    var legacy = legacy(owner);
    mvc.perform(post("/api/auth/devices/logout-others").session(first)).andExpect(status().isForbidden());
    mvc.perform(post("/api/auth/devices/logout-others").session(first).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.revokedCount").value(1));
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    mvc.perform(get("/api/auth/devices").session(first)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/me").session(legacy)).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/auth/devices/logout-others").session(first).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.revokedCount").value(0));
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    assertThat(passwords.matches("Original2026!", users.selectById(owner.id).passwordHash)).isTrue();
  }

  private MockHttpSession legacy(AppUser account) {
    var session = new MockHttpSession();
    var principal = new MemberPrincipal(account.id, account.username, "", account.authVersion);
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities()));
    session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
    return session;
  }

  @Test
  void importsLegacySessionAndUpdatesActivityButExcludesExpiredDevices() throws Exception {
    var first = legacy(owner);
    mvc.perform(get("/api/auth/devices").session(first)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    var row = devices.selectOne(new QueryWrapper<AccountLoginDevice>().eq("user_id", owner.id));
    var old = LocalDateTime.now(Clock.systemUTC()).minusMinutes(3);
    devices.update(null, new UpdateWrapper<AccountLoginDevice>().eq("id", row.id).set("last_active_at", old));
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    assertThat(devices.selectById(row.id).lastActiveAt).isAfter(old.plusMinutes(2));
    var second = session(login(owner, MOBILE));
    var expired = device(owner, "iPhone · Safari");
    devices.update(null, new UpdateWrapper<AccountLoginDevice>().eq("id", expired.id).set("expires_at", old));
    mvc.perform(get("/api/auth/devices").session(first)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized());
    assertThat(events.list(owner.id, null).items().stream().filter(e -> e.kind().equals("SESSION_IMPORTED"))).hasSize(1);
  }

  @Test
  void currentDeviceAndRegularLogoutRemoveDeviceImmediately() throws Exception {
    var first = session(login(owner, CHROME));
    var current = device(owner, "Windows · Chrome");
    mvc.perform(delete("/api/auth/devices/" + current.id).session(first).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.current").value(true));
    assertThat(first.isInvalid()).isTrue();
    var next = session(login(owner, MOBILE));
    var row = device(owner, "iPhone · Safari");
    mvc.perform(post("/api/auth/logout").session(next).with(csrf())).andExpect(status().isNoContent());
    assertThat(next.isInvalid()).isTrue();
    assertThat(devices.selectById(row.id).revokedAt).isNotNull();
  }

  @Test
  void recognizesSameBrowserCookieWithoutSuppressingDifferentBrowserAlert() throws Exception {
    String token = UUID.randomUUID().toString();
    var cookie = new Cookie("BETWEEN_DEVICE", token);
    var first = session(login(owner, CHROME, cookie));
    mvc.perform(post("/api/auth/logout").session(first).with(csrf())).andExpect(status().isNoContent());
    login(owner, CHROME, cookie);
    login(owner, MOBILE);
    var items = events.list(owner.id, null).items();
    assertThat(items.stream().filter(e -> e.kind().equals("NEW_DEVICE_LOGIN"))).hasSize(2);
    assertThat(items.stream().filter(e -> e.kind().equals("LOGIN"))).hasSize(1);
    assertThat(json.writeValueAsString(items)).doesNotContain(token, "Original2026!", "203.0.113.72");
  }

  @Test
  void failedLoginOrPasswordChangeDoesNotGenerateSuccessEvent() throws Exception {
    mvc.perform(post("/api/auth/login").with(csrf()).contentType("application/json")
      .content(json.writeValueAsString(Map.of("username", owner.username, "password", "wrong"))))
      .andExpect(status().isUnauthorized());
    assertThat(events.list(owner.id, null).items()).isEmpty();
    assertThatThrownBy(() -> accounts.changePassword(owner.id, "wrong", "Changed2026!", "Changed2026!")).isInstanceOf(RuntimeException.class);
    assertThat(events.list(owner.id, null).items()).isEmpty();
    accounts.changePassword(owner.id, "Original2026!", "Changed2026!", "Changed2026!");
    assertThat(events.summary(owner.id).alerts()).singleElement().satisfies(e -> assertThat(e.kind()).isEqualTo("PASSWORD_CHANGED"));
  }

  @Test
  void eventPaginationAndReadBoundaryAreScopedToOwnerAndPreserveNewAlerts() throws Exception {
    var first = session(login(owner, CHROME));
    for (int i = 0; i < 24; i++) events.record(owner.id, "PASSWORD_CHANGED", "安全提醒", true);
    var page = events.list(owner.id, null);
    assertThat(page.items()).hasSize(20);
    assertThat(events.list(owner.id, page.nextCursor()).items()).hasSize(5);
    long boundary = page.items().getFirst().id();
    events.record(owner.id, "EMAIL_BOUND", "新的提醒", true);
    events.record(other.id, "EMAIL_BOUND", "另一个账号", true);
    long foreignId = events.list(other.id, null).items().getFirst().id();
    mvc.perform(put("/api/auth/security/events/read").session(first).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("throughId", foreignId))))
      .andExpect(status().isNotFound());
    mvc.perform(put("/api/auth/security/events/read").session(first).contentType("application/json").content(json.writeValueAsString(Map.of("throughId", boundary))))
      .andExpect(status().isForbidden());
    mvc.perform(put("/api/auth/security/events/read").session(first).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("throughId", boundary))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.unreadCount").value(1));
    assertThat(events.summary(other.id).unreadCount()).isEqualTo(1);
    eventRows.update(null, new UpdateWrapper<AccountSecurityEvent>().eq("user_id", owner.id).set("created_at", LocalDateTime.now(Clock.systemUTC()).minusDays(91)));
    assertThat(events.list(owner.id, null).items()).isEmpty();
    assertThat(events.summary(owner.id).unreadCount()).isZero();
  }

  @Test
  void staleRequestContextKeepsCurrentLoginAfterOtherDevicesWereRevoked() throws Exception {
    var first = session(login(owner, CHROME));
    var second = session(login(owner, MOBILE));
    var previous = (org.springframework.security.core.context.SecurityContext) first.getAttribute(
      HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    var previousPrincipal = (MemberPrincipal) previous.getAuthentication().getPrincipal();
    mvc.perform(post("/api/auth/devices/logout-others").session(first).with(csrf())).andExpect(status().isOk());
    var request = new MockHttpServletRequest("GET", "/api/auth/me");
    request.setSession(first);
    var response = new MockHttpServletResponse();
    try {
      // 模拟同浏览器请求在撤销前加载身份，撤销提交后才进入认证校验。
      SecurityContextHolder.setContext(previous);
      var called = new java.util.concurrent.atomic.AtomicBoolean();
      new SessionVersionFilter(users, json, sessionDevices).doFilter(request, response, (req, res) -> {
        called.set(true);
        var current = (MemberPrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        assertThat(current.authVersion()).isEqualTo(previousPrincipal.authVersion() + 1);
      });
      assertThat(called).isTrue();
      assertThat(response.getStatus()).isEqualTo(200);
      assertThat(first.isInvalid()).isFalse();
      // 已通过过滤器的第二个撤销请求也可能持有旧身份，控制器重新读取后应可幂等完成。
      assertThat(deviceController.others(previousPrincipal, request, response).revokedCount()).isZero();
    } finally {
      SecurityContextHolder.clearContext();
    }
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized());
  }

  @Test
  void staleAuthenticationWithoutSessionOrSavedIdentityCannotPassTheFilter() throws Exception {
    var first = session(login(owner, CHROME));
    var previous = (org.springframework.security.core.context.SecurityContext) first.getAttribute(
      HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    var withoutIdentity = legacy(owner);
    withoutIdentity.removeAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    var withoutSession = new MockHttpServletRequest("GET", "/api/auth/me");
    var removedIdentity = new MockHttpServletRequest("GET", "/api/auth/me");
    removedIdentity.setSession(withoutIdentity);
    try {
      for (var request : List.of(withoutSession, removedIdentity)) {
        SecurityContextHolder.setContext(previous);
        var response = new MockHttpServletResponse();
        new SessionVersionFilter(users, json, sessionDevices).doFilter(request, response,
          (req, res) -> fail("缺失会话或已移除身份的旧请求不能通过认证"));
        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(response.getContentAsString()).contains("SESSION_REVOKED");
      }
    } finally {
      SecurityContextHolder.clearContext();
    }
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
  }

  @Test
  void concurrentInvalidationWhileGettingSessionMutexReturns401() throws Exception {
    var first = session(login(owner, CHROME));
    var previous = (org.springframework.security.core.context.SecurityContext) first.getAttribute(
      HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    var request = new MockHttpServletRequest("GET", "/api/auth/me") {
      @Override
      public jakarta.servlet.http.HttpSession getSession(boolean create) { return first; }
    };
    first.invalidate();
    var response = new MockHttpServletResponse();
    try {
      SecurityContextHolder.setContext(previous);
      new SessionVersionFilter(users, json, sessionDevices).doFilter(request, response,
        (req, res) -> fail("已经失效的 Session 不能继续业务请求"));
      assertThat(response.getStatus()).isEqualTo(401);
      assertThat(response.getContentAsString()).contains("SESSION_REVOKED");
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  @Test
  void logoutOthersDoesNotCreateSessionForAlreadySignedOutRequest() throws Exception {
    var first = session(login(owner, CHROME));
    var previous = (org.springframework.security.core.context.SecurityContext) first.getAttribute(
      HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    var principal = (MemberPrincipal) previous.getAuthentication().getPrincipal();
    var request = new MockHttpServletRequest("POST", "/api/auth/devices/logout-others");
    assertThatThrownBy(() -> deviceController.others(principal, request, new MockHttpServletResponse()))
      .isInstanceOf(cn.between.common.ApiException.class)
      .satisfies(error -> assertThat(((cn.between.common.ApiException) error).code).isEqualTo("SESSION_REVOKED"));
    assertThat(request.getSession(false)).isNull();
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
  }

  @Test
  void staleRequestCannotInheritAnotherAccountsSession() throws Exception {
    var first = session(login(owner, CHROME));
    var stranger = session(login(other, MOBILE));
    var previous = (org.springframework.security.core.context.SecurityContext) first.getAttribute(
      HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    first.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
      stranger.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY));
    var request = new MockHttpServletRequest("GET", "/api/auth/me");
    request.setSession(first);
    var response = new MockHttpServletResponse();
    try {
      SecurityContextHolder.setContext(previous);
      new SessionVersionFilter(users, json, sessionDevices).doFilter(request, response,
        (req, res) -> fail("旧账号请求不能继承另一个账号的身份"));
      assertThat(response.getStatus()).isEqualTo(401);
      assertThat(first.isInvalid()).isFalse();
    } finally {
      SecurityContextHolder.clearContext();
    }
    mvc.perform(get("/api/auth/me").session(stranger)).andExpect(status().isOk());
  }

  @Test
  void concurrentLoginAndLogoutOthersLeaveOnlySessionsAtCurrentVersionValid() throws Exception {
    var first = session(login(owner, CHROME));
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var loggingIn = executor.submit(() -> {
        start.await();
        return mvc.perform(post("/api/auth/login").with(csrf()).header("User-Agent", MOBILE)
          .contentType("application/json").content(json.writeValueAsString(Map.of("username", owner.username, "password", "Original2026!")))).andReturn();
      });
      var loggingOut = executor.submit(() -> { start.await(); return mvc.perform(post("/api/auth/devices/logout-others").session(first).with(csrf())).andReturn(); });
      start.countDown();
      var signIn = loggingIn.get(20, TimeUnit.SECONDS);
      assertThat(loggingOut.get(20, TimeUnit.SECONDS).getResponse().getStatus()).isEqualTo(200);
      mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
      assertThat(signIn.getResponse().getStatus()).isIn(200, 401);
      if (signIn.getResponse().getStatus() == 401) return;
      var second = session(signIn);
      var result = mvc.perform(get("/api/auth/me").session(second)).andReturn();
      assertThat(result.getResponse().getStatus()).isIn(200, 401);
      var active = devices.selectList(new QueryWrapper<AccountLoginDevice>().eq("user_id", owner.id).isNull("revoked_at")
        .eq("auth_version", users.selectById(owner.id).authVersion));
      assertThat(active).hasSize(result.getResponse().getStatus() == 200 ? 2 : 1);
    }
  }
}
