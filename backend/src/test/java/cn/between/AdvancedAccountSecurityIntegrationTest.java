package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.Cookie;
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
class AdvancedAccountSecurityIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired AppUserMapper users;
  @Autowired AccountAuthFactorMapper factors;
  @Autowired AccountTrustedDeviceMapper trusted;
  @Autowired AccountPasskeyMapper passkeys;
  @Autowired PasswordEncoder passwords;
  @Autowired ObjectMapper json;
  @Autowired FactorCrypto crypto;
  @Autowired SecurityEventService events;
  AppUser owner, other;
  String address;
  static final String PASSWORD = "AdvancedSafe2026!";
  @BeforeEach void prepare() { owner = account(); other = account(); address = "198.18." + new Random().nextInt(250) + ".1"; }
  @AfterEach void cleanup() { users.deleteByIds(List.of(owner.id, other.id)); }
  private AppUser account() {
    var user = new AppUser(); user.username = "advanced_" + UUID.randomUUID().toString().substring(0, 8);
    user.displayName = "高级安全测试"; user.bio = ""; user.avatarColor = "sage"; user.authVersion = 0L;
    user.passwordHash = passwords.encode(PASSWORD); user.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(user); return user;
  }
  private MvcResult write(MockHttpServletRequestBuilder builder, MockHttpSession session, Object body, int expected) throws Exception {
    if (session != null) builder.session(session);
    return mvc.perform(builder.with(csrf()).with(r -> { r.setRemoteAddr(address); return r; })
      .contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().is(expected)).andReturn();
  }
  private MvcResult login(AppUser user, Cookie... cookies) throws Exception {
    var request = post("/api/auth/login");
    if (cookies != null && cookies.length > 0) request.cookie(cookies);
    return write(request, null, Map.of("username", user.username, "password", PASSWORD), 200);
  }
  private MockHttpSession session(MvcResult result) { return (MockHttpSession) result.getRequest().getSession(false); }
  private String setup(MockHttpSession session) throws Exception {
    var result = write(post("/api/auth/mfa/setup"), session, Map.of("currentPassword", PASSWORD), 200);
    return json.readTree(result.getResponse().getContentAsString()).get("secret").asText();
  }
  private long step() { return Instant.now().getEpochSecond() / 30; }
  private void enable(MockHttpSession session, String secret) throws Exception {
    write(post("/api/auth/mfa/enable"), session, Map.of("code", Totp.code(secret, step())), 200);
    // 在测试数据库释放已消费的时间步，后续步骤无需真实等待；重放另有专项用例。
    factors.update(null, new UpdateWrapper<AccountAuthFactor>().eq("user_id", owner.id).set("totp_last_step", step() - 2));
  }
  private MockHttpSession pending() throws Exception {
    var result = write(post("/api/auth/login"), null, Map.of("username", owner.username, "password", PASSWORD), 401);
    assertThat(json.readTree(result.getResponse().getContentAsString()).get("code").asText()).isEqualTo("TWO_FACTOR_REQUIRED");
    return session(result);
  }
  private Cookie cookie(MvcResult response, String name) {
    return response.getResponse().getHeaders("Set-Cookie").stream().filter(v -> v.startsWith(name + "="))
      .map(v -> new Cookie(name, v.substring(name.length() + 1, v.indexOf(';')))).findFirst().orElseThrow();
  }
  @Test void setupIsPrivateAndEncryptedOnlyAfterConfirmation() throws Exception {
    var session = session(login(owner));
    mvc.perform(post("/api/auth/mfa/setup").session(session).contentType("application/json").content("{}")).andExpect(status().isForbidden());
    write(post("/api/auth/mfa/setup"), session, Map.of("currentPassword", "wrong"), 400);
    String secret = setup(session);
    assertThat(factors.selectById(owner.id)).isNull();
    write(post("/api/auth/mfa/enable"), session, Map.of("code", "abcdef"), 400);
    enable(session, secret);
    var factor = factors.selectById(owner.id);
    assertThat(factor.totpSecret).doesNotContain(secret);
    assertThat(crypto.decrypt(owner.id, factor.totpSecret)).isEqualTo(secret);
    mvc.perform(get("/api/auth/advanced-security").session(session)).andExpect(status().isOk()).andExpect(jsonPath("$.totpEnabled").value(true));
    assertThat(mvc.perform(get("/api/auth/advanced-security").session(session)).andReturn().getResponse().getContentAsString()).doesNotContain(secret, factor.totpSecret, factor.userHandle);
  }
  @Test void secondStepNeverCreatesAuthenticatedIdentityAndCannotReplayCode() throws Exception {
    var current = session(login(owner)); String secret = setup(current); enable(current, secret);
    var pending = pending();
    mvc.perform(get("/api/auth/me").session(pending)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/devices").session(pending)).andExpect(status().isUnauthorized());
    write(post("/api/auth/mfa/verify"), new MockHttpSession(), Map.of("code", Totp.code(secret, step())), 400);
    write(post("/api/auth/mfa/verify"), pending, Map.of("code", Totp.code(secret, step())), 200);
    mvc.perform(get("/api/auth/me").session(pending)).andExpect(status().isOk());
    var second = pending();
    write(post("/api/auth/mfa/verify"), second, Map.of("code", Totp.code(secret, step())), 400);
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized());
    assertThat(events.list(owner.id, null).items()).anyMatch(e -> e.kind().equals("TWO_FACTOR_ENABLED"));
  }
  @Test void challengeExpiresAfterFiveFailuresAndCannotCrossPasswordVersion() throws Exception {
    var current = session(login(owner)); String secret = setup(current); enable(current, secret);
    var pending = pending(); String wrong = Totp.code(secret, step() - 10);
    for (int i = 0; i < 5; i++) write(post("/api/auth/mfa/verify"), pending, Map.of("code", wrong), 400);
    write(post("/api/auth/mfa/verify"), pending, Map.of("code", Totp.code(secret, step())), 400);
    var old = pending();
    write(post("/api/auth/password"), current, Map.of("currentPassword", PASSWORD, "newPassword", "NextAdvanced2026!", "confirmPassword", "NextAdvanced2026!"), 204);
    write(post("/api/auth/mfa/verify"), old, Map.of("code", Totp.code(secret, step())), 401);
  }
  @Test void trustRequiresSecondFactorAndRevocationIsOwnerScoped() throws Exception {
    var current = session(login(owner)); String secret = setup(current); enable(current, secret);
    String browser = UUID.randomUUID().toString();
    var start = write(post("/api/auth/login").cookie(new Cookie("BETWEEN_DEVICE", browser)), null, Map.of("username", owner.username, "password", PASSWORD), 401);
    var pending = session(start);
    var verified = write(post("/api/auth/mfa/verify").cookie(new Cookie("BETWEEN_DEVICE", browser)), pending, Map.of("code", Totp.code(secret, step()), "trustDevice", true), 200);
    Cookie token = cookie(verified, "BETWEEN_TRUST");
    assertThat(verified.getResponse().getHeaders("Set-Cookie").stream().filter(v -> v.startsWith("BETWEEN_TRUST="))).allMatch(v -> v.contains("HttpOnly") && v.contains("SameSite=Lax"));
    var row = trusted.selectOne(new QueryWrapper<AccountTrustedDevice>().eq("user_id", owner.id));
    assertThat(row.tokenHash).doesNotContain(token.getValue());
    login(owner, token, new Cookie("BETWEEN_DEVICE", browser));
    write(post("/api/auth/login").cookie(token, new Cookie("BETWEEN_DEVICE", UUID.randomUUID().toString())), null, Map.of("username", owner.username, "password", PASSWORD), 401);
    var stranger = session(login(other));
    write(delete("/api/auth/trusted-devices/" + row.id), stranger, Map.of(), 404);
    write(delete("/api/auth/trusted-devices/" + row.id), pending, Map.of(), 200);
    assertThat(trusted.selectById(row.id)).isNull();
    write(post("/api/auth/login").cookie(token, new Cookie("BETWEEN_DEVICE", browser)), null, Map.of("username", owner.username, "password", PASSWORD), 401);
  }
  @Test void enablingAndDisablingRevokeOtherSessionsAndTrust() throws Exception {
    var first = session(login(owner)); var second = session(login(owner)); String secret = setup(first); enable(first, secret);
    mvc.perform(get("/api/auth/me").session(second)).andExpect(status().isUnauthorized());
    var pending = pending();
    write(post("/api/auth/mfa/verify"), pending, Map.of("code", Totp.code(secret, step()), "trustDevice", true), 200);
    assertThat(trusted.selectCount(new QueryWrapper<AccountTrustedDevice>().eq("user_id", owner.id))).isEqualTo(1);
    write(post("/api/auth/mfa/disable"), first, Map.of("currentPassword", PASSWORD, "code", Totp.code(secret, step())), 400);
    factors.update(null, new UpdateWrapper<AccountAuthFactor>().eq("user_id", owner.id).set("totp_last_step", step() - 2));
    write(post("/api/auth/mfa/disable"), first, Map.of("currentPassword", PASSWORD, "code", Totp.code(secret, step())), 200);
    mvc.perform(get("/api/auth/me").session(first)).andExpect(status().isOk());
    mvc.perform(get("/api/auth/me").session(pending)).andExpect(status().isUnauthorized());
    assertThat(trusted.selectCount(new QueryWrapper<AccountTrustedDevice>().eq("user_id", owner.id))).isZero();
    login(owner);
  }
  @Test void recoveryClearsLostFactorsAndPasskeys() throws Exception {
    var current = session(login(owner));
    var recovery = write(post("/api/auth/recovery-codes"), current, Map.of("currentPassword", PASSWORD), 200);
    String recoveryCode = json.readTree(recovery.getResponse().getContentAsString()).get("codes").get(0).asText();
    String secret = setup(current); enable(current, secret);
    var key = new AccountPasskey(); key.id = UUID.randomUUID().toString(); key.userId = owner.id; key.credentialHash = UUID.randomUUID().toString();
    key.credentialId = "test"; key.publicKeyCose = "test"; key.signatureCount = 0L; key.name = "遗失设备"; key.createdAt = LocalDateTime.now(Clock.systemUTC()); passkeys.insert(key);
    write(post("/api/auth/recover"), null, Map.of("username", owner.username, "recoveryCode", recoveryCode, "newPassword", "RecoveredSafe2026!", "confirmPassword", "RecoveredSafe2026!"), 204);
    assertThat(factors.selectById(owner.id).totpSecret).isNull();
    assertThat(passkeys.selectById(key.id)).isNull();
    mvc.perform(get("/api/auth/me").session(current)).andExpect(status().isUnauthorized());
    write(post("/api/auth/login"), null, Map.of("username", owner.username, "password", "RecoveredSafe2026!"), 200);
  }
  @Test void passkeyOptionsRequirePasswordAndProtectRegistrationAndDeletion() throws Exception {
    var current = session(login(owner));
    write(post("/api/auth/passkeys/register/options"), current, Map.of("currentPassword", "wrong", "name", "手机"), 400);
    var options = write(post("/api/auth/passkeys/register/options"), current, Map.of("currentPassword", PASSWORD, "name", "手机"), 200);
    var body = json.readTree(options.getResponse().getContentAsString());
    assertThat(body.at("/publicKey/authenticatorSelection/userVerification").asText()).isEqualTo("required");
    assertThat(body.at("/publicKey/authenticatorSelection/residentKey").asText()).isEqualTo("required");
    write(post("/api/auth/passkeys/register/finish"), current, Map.of("credential", Map.of()), 400);
    write(post("/api/auth/passkeys/register/finish"), current, Map.of("credential", Map.of()), 400);
    var stranger = session(login(other));
    write(delete("/api/auth/passkeys/" + UUID.randomUUID()), stranger, Map.of("currentPassword", PASSWORD), 404);
    mvc.perform(get("/api/auth/advanced-security")).andExpect(status().isUnauthorized());
    write(post("/api/auth/passkeys/login/finish"), null, Map.of("credential", Map.of()), 400);
  }
}
