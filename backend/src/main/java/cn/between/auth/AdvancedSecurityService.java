package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import jakarta.servlet.http.*;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdvancedSecurityService {
  static final String PENDING = AdvancedSecurityService.class.getName() + ".login";
  static final String SETUP = AdvancedSecurityService.class.getName() + ".setup";
  static final String TRUST_COOKIE = "BETWEEN_TRUST";
  private final AppUserMapper users;
  private final AccountAuthFactorMapper factors;
  private final AccountTrustedDeviceMapper trusted;
  private final PasswordEncoder passwords;
  private final FactorCrypto crypto;
  private final SecurityEventService events;
  private final DeviceSessionService devices;
  public AdvancedSecurityService(AppUserMapper users, AccountAuthFactorMapper factors, AccountTrustedDeviceMapper trusted,
      PasswordEncoder passwords, FactorCrypto crypto, SecurityEventService events, DeviceSessionService devices) {
    this.users = users; this.factors = factors; this.trusted = trusted; this.passwords = passwords;
    this.crypto = crypto; this.events = events; this.devices = devices;
  }
  record Pending(Long userId, String username, long version, Instant expiresAt, int failures) {}
  record Setup(Long userId, long version, String secret, Instant expiresAt) {}
  public record SetupView(String secret, String uri, Instant expiresAt) {}
  public record TrustedView(String id, String name, boolean current, OffsetDateTime createdAt, OffsetDateTime expiresAt) {}
  public boolean available() { return crypto.available(); }
  public boolean enabled(Long userId) { var factor = factors.selectById(userId); return factor != null && factor.totpEnabledAt != null; }

  @Transactional
  public AccountAuthFactor factor(AppUser account) {
    users.lockById(account.id);
    var factor = factors.selectById(account.id);
    if (factor == null) {
      factor = new AccountAuthFactor(); factor.userId = account.id; factor.userHandle = FactorCrypto.token();
      factor.totpLastStep = -1L; factors.insert(factor);
    }
    return factor;
  }
  public AppUser confirm(MemberPrincipal principal, String password, String code) {
    var account = requireCurrent(principal);
    if (password == null || password.getBytes(StandardCharsets.UTF_8).length > 72 || !passwords.matches(password, account.passwordHash))
      throw ApiException.bad("当前密码不正确");
    if (enabled(account.id)) consumeCode(account.id, code);
    return account;
  }
  private AppUser requireCurrent(MemberPrincipal principal) {
    var account = users.lockById(principal.id());
    if (account == null || !Objects.equals(account.authVersion, principal.authVersion()))
      throw new ApiException(HttpStatus.UNAUTHORIZED, "SESSION_REVOKED", "登录已失效，请重新登录");
    return account;
  }
  @Transactional
  public SetupView setup(MemberPrincipal principal, String password, HttpServletRequest request) {
    var account = confirm(principal, password, null);
    if (!crypto.available()) throw ApiException.bad("验证器暂未开放，请由站点管理员配置安全加密密钥");
    if (enabled(account.id)) throw ApiException.bad("已启用双因素验证，请先关闭原验证器");
    String secret = Totp.secret(); Instant expiry = Instant.now().plusSeconds(300);
    request.getSession().setAttribute(SETUP, new Setup(account.id, account.authVersion, secret, expiry));
    return new SetupView(secret, "otpauth://totp/" + URLEncoder.encode("之间:" + account.username, StandardCharsets.UTF_8)
      + "?secret=" + secret + "&issuer=" + URLEncoder.encode("之间", StandardCharsets.UTF_8) + "&algorithm=SHA1&digits=6&period=30", expiry);
  }
  @Transactional
  public void enable(MemberPrincipal principal, String code, HttpServletRequest request, HttpServletResponse response) {
    var account = requireCurrent(principal);
    Object value = request.getSession().getAttribute(SETUP);
    if (!(value instanceof Setup setup) || !setup.userId.equals(account.id) || setup.version != account.authVersion || !setup.expiresAt.isAfter(Instant.now()))
      throw ApiException.bad("绑定请求已过期，请重新生成验证器密钥");
    if (enabled(account.id)) throw ApiException.bad("已启用双因素验证");
    long step = Totp.match(setup.secret, code, -1, Instant.now().getEpochSecond());
    if (step < 0) throw ApiException.bad("验证码不正确或已过期，请检查验证器时间");
    factor(account);
    factors.update(null, new UpdateWrapper<AccountAuthFactor>().eq("user_id", account.id)
      .set("totp_secret", crypto.encrypt(account.id, setup.secret)).set("totp_last_step", step)
      .set("totp_enabled_at", LocalDateTime.now(Clock.systemUTC())));
    devices.revokeOthers(principal, request, response);
    events.record(account.id, "TWO_FACTOR_ENABLED", "已开启验证器双因素验证，其他登录和信任设备已撤销。", true);
    request.getSession().removeAttribute(SETUP);
  }
  @Transactional
  public void disable(MemberPrincipal principal, String password, String code, HttpServletRequest request, HttpServletResponse response) {
    var account = confirm(principal, password, code);
    if (!enabled(account.id)) throw ApiException.bad("尚未开启双因素验证");
    factors.update(null, new UpdateWrapper<AccountAuthFactor>().eq("user_id", account.id)
      .set("totp_secret", null).set("totp_enabled_at", null).set("totp_last_step", -1));
    devices.revokeOthers(principal, request, response);
    events.record(account.id, "TWO_FACTOR_DISABLED", "已关闭验证器双因素验证，其他登录和信任设备已撤销。", true);
  }
  /** 密码验证成功后仍不授予登录身份；普通设备识别 Cookie 不能替代第二步。 */
  public boolean beginSecondStep(MemberPrincipal principal, HttpServletRequest request) {
    if (!enabled(principal.id()) || isTrusted(principal, request)) return false;
    devices.logout(request);
    var old = request.getSession(false); if (old != null) old.invalidate();
    SecurityContextHolder.clearContext();
    request.getSession(true).setAttribute(PENDING, new Pending(principal.id(), principal.username(), principal.authVersion(), Instant.now().plusSeconds(300), 0));
    return true;
  }
  public Pending pending(HttpServletRequest request) {
    var session = request.getSession(false); Object value = session == null ? null : session.getAttribute(PENDING);
    if (!(value instanceof Pending pending) || !pending.expiresAt.isAfter(Instant.now()) || pending.failures >= 5)
      throw ApiException.bad("登录验证已过期，请重新输入账号和密码");
    return pending;
  }
  public void countAttempt(HttpServletRequest request, Pending pending) {
    request.getSession().setAttribute(PENDING, new Pending(pending.userId, pending.username, pending.version, pending.expiresAt, pending.failures + 1));
  }
  @Transactional
  public MemberPrincipal verifyLogin(Pending pending, String code) {
    var principal = new MemberPrincipal(pending.userId, pending.username, "", pending.version);
    requireCurrent(principal);
    if (!enabled(principal.id())) throw ApiException.bad("登录状态已变化，请重新登录");
    consumeCode(principal.id(), code);
    return principal;
  }
  private void consumeCode(Long userId, String code) {
    var factor = factors.selectById(userId);
    if (factor == null || factor.totpEnabledAt == null) throw ApiException.bad("尚未开启双因素验证");
    long step = Totp.match(crypto.decrypt(userId, factor.totpSecret), code, factor.totpLastStep, Instant.now().getEpochSecond());
    if (step < 0) throw ApiException.bad("验证码不正确、已使用或已过期，请等待验证器更新后重试");
    factors.update(null, new UpdateWrapper<AccountAuthFactor>().eq("user_id", userId).set("totp_last_step", step));
  }
  private boolean isTrusted(MemberPrincipal principal, HttpServletRequest request) {
    String token = cookie(request, TRUST_COOKIE), browser = cookie(request, DeviceSessionService.DEVICE_COOKIE);
    return token != null && browser != null && trusted.selectCount(new QueryWrapper<AccountTrustedDevice>()
      .eq("user_id", principal.id()).eq("auth_version", principal.authVersion()).eq("token_hash", FactorCrypto.hash(token))
      .eq("browser_hash", FactorCrypto.hash(browser)).gt("expires_at", LocalDateTime.now(Clock.systemUTC()))) > 0;
  }
  @Transactional
  public void trust(MemberPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
    requireCurrent(principal);
    // 首次登录的设备 Cookie 已写在响应上，在本次请求内从新登记的设备行取得其散列。
    var session = request.getSession();
    String sessionHash = FactorCrypto.hash(session.getId());
    String browserHash = devices.currentBrowserHash(principal, sessionHash);
    if (browserHash == null) throw ApiException.bad("当前设备登记失败，请重新登录");
    trusted.delete(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id()).and(q -> q.eq("browser_hash", browserHash).or().le("expires_at", LocalDateTime.now(Clock.systemUTC()))));
    if (trusted.selectCount(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id())) >= 30) {
      var oldest = trusted.selectOne(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id()).orderByAsc("created_at").last("LIMIT 1"));
      trusted.deleteById(oldest.id);
    }
    String token = FactorCrypto.token(); var now = LocalDateTime.now(Clock.systemUTC());
    var row = new AccountTrustedDevice(); row.id = UUID.randomUUID().toString(); row.userId = principal.id();
    row.tokenHash = FactorCrypto.hash(token); row.browserHash = browserHash; row.authVersion = principal.authVersion();
    row.deviceName = DeviceRequestInfo.name(request); row.createdAt = now; row.expiresAt = now.plusDays(30); trusted.insert(row);
    response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(TRUST_COOKIE, token).httpOnly(true).secure(request.isSecure()).sameSite("Lax").path("/").maxAge(Duration.ofDays(30)).build().toString());
    events.record(principal.id(), "DEVICE_TRUSTED", "已信任当前设备 30 天。密码登录仍需密码，期间可免输验证器验证码。", false);
  }
  public List<TrustedView> trusted(MemberPrincipal principal, HttpServletRequest request) {
    String token = cookie(request, TRUST_COOKIE); String tokenHash = token == null ? "" : FactorCrypto.hash(token);
    return trusted.selectList(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id()).eq("auth_version", principal.authVersion())
      .gt("expires_at", LocalDateTime.now(Clock.systemUTC())).orderByDesc("created_at")).stream()
      .map(t -> new TrustedView(t.id, t.deviceName, t.tokenHash.equals(tokenHash), t.createdAt.atOffset(ZoneOffset.UTC), t.expiresAt.atOffset(ZoneOffset.UTC))).toList();
  }
  @Transactional
  public void revokeTrust(MemberPrincipal principal, String id) {
    requireCurrent(principal);
    var target = trusted.selectOne(new QueryWrapper<AccountTrustedDevice>().eq("id", id).eq("user_id", principal.id()));
    if (target == null) throw ApiException.notFound();
    trusted.deleteById(id); events.record(principal.id(), "DEVICE_UNTRUSTED", "已撤销信任设备：" + target.deviceName + "。下次密码登录需要验证器验证码。", false);
  }
  static String cookie(HttpServletRequest request, String name) {
    if (request.getCookies() != null) for (var cookie : request.getCookies())
      if (cookie.getName().equals(name) && cookie.getValue().length() <= 100) return cookie.getValue();
    return null;
  }
}
