package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;

/** 登录设备与会话撤销。所有写操作遵循用户行在前、设备行在后的锁顺序。 */
@Service
public class DeviceSessionService {
  static final String DEVICE_COOKIE = "BETWEEN_DEVICE";
  private final AppUserMapper users;
  private final AccountLoginDeviceMapper devices;
  private final SecurityEventService events;
  private final SecurityContextRepository contexts;
  private final AccountTrustedDeviceMapper trusted;

  public DeviceSessionService(AppUserMapper users, AccountLoginDeviceMapper devices, SecurityEventService events, SecurityContextRepository contexts, AccountTrustedDeviceMapper trusted) {
    this.users = users;
    this.devices = devices;
    this.events = events;
    this.contexts = contexts;
    this.trusted = trusted;
  }

  public record DeviceView(String id, String name, String addressHint, boolean current, OffsetDateTime signedInAt, OffsetDateTime lastActiveAt, OffsetDateTime expiresAt) {}
  public record SignedOut(boolean current) {}
  public record OthersSignedOut(int revokedCount) {}

  public String currentBrowserHash(MemberPrincipal principal, String sessionHash) {
    var row = devices.selectOne(active(principal).eq("session_hash", sessionHash));
    return row == null ? null : row.browserHash;
  }

  @Transactional
  public void register(MemberPrincipal principal, HttpServletRequest request, HttpServletResponse response, String previousSessionId) {
    var account = users.lockById(principal.id());
    requireVersion(account, principal);
    var session = request.getSession();
    var now = LocalDateTime.now(Clock.systemUTC());
    String browser = browserToken(request);
    if (browser == null) browser = UUID.randomUUID().toString();
    String browserHash = hash(browser);
    boolean known = devices.selectCount(new QueryWrapper<AccountLoginDevice>()
      .eq("user_id", principal.id()).eq("browser_hash", browserHash).ge("last_active_at", now.minusDays(90))) > 0;
    if (previousSessionId != null) {
      devices.update(null, new UpdateWrapper<AccountLoginDevice>().eq("session_hash", hash(previousSessionId))
        .isNull("revoked_at").set("revoked_at", now));
    }
    devices.delete(new QueryWrapper<AccountLoginDevice>().eq("user_id", principal.id()).lt("last_active_at", now.minusDays(90))
      .and(q -> q.isNotNull("revoked_at").or().le("expires_at", now)));
    insert(principal, session, request, browserHash, now);
    events.record(principal.id(), known ? "LOGIN" : "NEW_DEVICE_LOGIN",
      known ? "已在熟悉的浏览器登录。" : "账号在新的浏览器或设备登录。如果不是你本人操作，请退出该设备并修改密码。", !known,
      DeviceRequestInfo.name(request), DeviceRequestInfo.address(request));
    response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(DEVICE_COOKIE, browser)
      .httpOnly(true).secure(request.isSecure()).sameSite("Lax").path("/").maxAge(Duration.ofDays(90)).build().toString());
  }

  /** 兼容升级前的有效会话；缺失记录只能在再次核对认证版本后创建。 */
  @Transactional
  public boolean checkAndTouch(MemberPrincipal principal, HttpServletRequest request) {
    var session = request.getSession(false);
    if (session == null) return false;
    var now = LocalDateTime.now(Clock.systemUTC());
    String sessionHash = hash(session.getId());
    var device = devices.selectOne(new QueryWrapper<AccountLoginDevice>().eq("session_hash", sessionHash));
    if (device == null) {
      var user = users.lockById(principal.id());
      if (user == null || !Objects.equals(user.authVersion, principal.authVersion())) return false;
      device = devices.selectOne(new QueryWrapper<AccountLoginDevice>().eq("session_hash", sessionHash));
      if (device == null) {
        String browser = browserToken(request);
        insert(principal, session, request, hash(browser == null ? UUID.randomUUID().toString() : browser), now);
        events.record(principal.id(), "SESSION_IMPORTED", "已将升级前的有效登录纳入设备管理。", false);
        return true;
      }
    }
    if (!principal.id().equals(device.userId) || !Objects.equals(principal.authVersion(), device.authVersion)
      || device.revokedAt != null || !device.expiresAt.isAfter(now)) return false;
    if (device.lastActiveAt.isBefore(now.minusSeconds(30))) {
      int changed = devices.update(null, new UpdateWrapper<AccountLoginDevice>()
        .eq("id", device.id).eq("auth_version", principal.authVersion()).isNull("revoked_at")
        .set("last_active_at", now).set("expires_at", expiry(session, now)));
      if (changed != 1) return false;
    }
    return true;
  }

  public List<DeviceView> list(MemberPrincipal principal, HttpServletRequest request) {
    String currentHash = sessionHash(request);
    return devices.selectList(active(principal).orderByDesc("last_active_at").orderByDesc("id")).stream()
      .map(d -> new DeviceView(d.id, d.deviceName, d.addressHint, Objects.equals(d.sessionHash, currentHash),
        utc(d.signedInAt), utc(d.lastActiveAt), utc(d.expiresAt)))
      .sorted(Comparator.comparing(DeviceView::current).reversed()).toList();
  }

  @Transactional
  public SignedOut revoke(MemberPrincipal principal, String id, HttpServletRequest request) {
    var account = users.lockById(principal.id());
    requireVersion(account, principal);
    var target = devices.selectOne(new QueryWrapper<AccountLoginDevice>().eq("id", id).eq("user_id", principal.id()));
    if (target == null) throw ApiException.notFound();
    boolean current = Objects.equals(target.sessionHash, sessionHash(request));
    trusted.delete(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id()).eq("browser_hash", target.browserHash));
    if (target.revokedAt == null) {
      devices.update(null, new UpdateWrapper<AccountLoginDevice>().eq("id", id).eq("user_id", principal.id())
        .isNull("revoked_at").set("revoked_at", LocalDateTime.now(Clock.systemUTC())));
      events.record(principal.id(), "DEVICE_SIGNED_OUT", "已退出设备：" + target.deviceName + "。", false);
    }
    return new SignedOut(current);
  }

  @Transactional
  public OthersSignedOut revokeOthers(MemberPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
    var user = users.lockById(principal.id());
    requireVersion(user, principal);
    String currentHash = sessionHash(request);
    var current = devices.selectOne(active(principal).eq("session_hash", currentHash));
    if (current == null) throw revoked();
    var now = LocalDateTime.now(Clock.systemUTC());
    int count = devices.update(null, new UpdateWrapper<AccountLoginDevice>()
      .eq("user_id", principal.id()).eq("auth_version", principal.authVersion())
      .ne("id", current.id).isNull("revoked_at").gt("expires_at", now).set("revoked_at", now));
    long version = user.authVersion + 1;
    trusted.delete(new QueryWrapper<AccountTrustedDevice>().eq("user_id", principal.id()));
    users.update(null, new UpdateWrapper<AppUser>().eq("id", user.id).set("auth_version", version));
    devices.update(null, new UpdateWrapper<AccountLoginDevice>().eq("id", current.id)
      .set("auth_version", version).set("last_active_at", now).set("expires_at", expiry(request.getSession(), now)));
    events.record(principal.id(), "OTHER_DEVICES_SIGNED_OUT", "已退出其他登录，保留当前设备。", false);
    // 数据库提交成功后再替换会话身份，回滚时保留原来有效的认证版本。
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCommit() {
        var updated = new MemberPrincipal(principal.id(), principal.username(), "", version);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(updated, null, updated.getAuthorities()));
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
      }
    });
    return new OthersSignedOut(count);
  }

  @Transactional
  public void logout(HttpServletRequest request) {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !(authentication.getPrincipal() instanceof MemberPrincipal principal)) return;
    users.lockById(principal.id());
    String sessionHash = sessionHash(request);
    if (sessionHash == null) return;
    int changed = devices.update(null, new UpdateWrapper<AccountLoginDevice>()
      .eq("user_id", principal.id()).eq("session_hash", sessionHash).isNull("revoked_at")
      .set("revoked_at", LocalDateTime.now(Clock.systemUTC())));
    if (changed > 0) events.record(principal.id(), "DEVICE_SIGNED_OUT", "已主动退出当前设备。", false);
  }

  private void insert(MemberPrincipal principal, HttpSession session, HttpServletRequest request, String browserHash, LocalDateTime now) {
    var device = new AccountLoginDevice();
    device.id = UUID.randomUUID().toString();
    device.userId = principal.id();
    device.sessionHash = hash(session.getId());
    device.browserHash = browserHash;
    device.authVersion = principal.authVersion();
    device.deviceName = DeviceRequestInfo.name(request);
    device.addressHint = DeviceRequestInfo.address(request);
    device.signedInAt = now;
    device.lastActiveAt = now;
    device.expiresAt = expiry(session, now);
    devices.insert(device);
  }

  private QueryWrapper<AccountLoginDevice> active(MemberPrincipal principal) {
    return new QueryWrapper<AccountLoginDevice>().eq("user_id", principal.id()).eq("auth_version", principal.authVersion())
      .isNull("revoked_at").gt("expires_at", LocalDateTime.now(Clock.systemUTC()));
  }

  private static LocalDateTime expiry(HttpSession session, LocalDateTime now) {
    int seconds = session.getMaxInactiveInterval();
    return now.plusSeconds(seconds > 0 ? seconds : 43_200);
  }

  private void requireVersion(AppUser user, MemberPrincipal principal) {
    if (user == null || !Objects.equals(user.authVersion, principal.authVersion())) throw revoked();
  }

  private ApiException revoked() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "SESSION_REVOKED", "登录已失效，请重新登录");
  }

  private String sessionHash(HttpServletRequest request) {
    var session = request.getSession(false);
    return session == null ? null : hash(session.getId());
  }

  private String browserToken(HttpServletRequest request) {
    if (request.getCookies() != null) for (var cookie : request.getCookies()) {
      if (DEVICE_COOKIE.equals(cookie.getName()) && cookie.getValue().matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")) return cookie.getValue();
    }
    return null;
  }

  private static String hash(String raw) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException error) {
      throw new IllegalStateException(error);
    }
  }

  private static OffsetDateTime utc(LocalDateTime value) {
    return value.atOffset(ZoneOffset.UTC);
  }
}
