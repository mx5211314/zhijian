package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.*;
import com.yubico.webauthn.*;
import com.yubico.webauthn.data.*;
import jakarta.servlet.http.*;
import java.time.*;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 通过成熟的 WebAuthn 校验库验证来源、挑战、用户验证标志和签名。 */
@Service
public class PasskeyService implements CredentialRepository {
  private static final String REGISTER = PasskeyService.class.getName() + ".register";
  private static final String LOGIN = PasskeyService.class.getName() + ".login";
  private final AccountPasskeyMapper keys;
  private final AccountAuthFactorMapper factors;
  private final AppUserMapper users;
  private final AdvancedSecurityService advanced;
  private final SecurityEventService events;
  private final ObjectMapper json;
  private final RelyingParty rp;
  private final String rpId;
  record Registration(Long userId, long version, String options, String name, Instant expiresAt) {}
  record Assertion(String options, Instant expiresAt) {}
  public record KeyView(String id, String name, OffsetDateTime createdAt, OffsetDateTime lastUsedAt) {}
  public record Status(boolean totpEnabled, boolean totpAvailable, String rpId, List<KeyView> passkeys) {}
  public PasskeyService(AccountPasskeyMapper keys, AccountAuthFactorMapper factors, AppUserMapper users,
      AdvancedSecurityService advanced, SecurityEventService events, ObjectMapper json, Environment env) {
    this.keys = keys; this.factors = factors; this.users = users; this.advanced = advanced; this.events = events; this.json = json;
    rpId = env.getProperty("BETWEEN_WEBAUTHN_RP_ID", "localhost").strip();
    var origins = new HashSet<>(Arrays.asList(env.getProperty("BETWEEN_WEBAUTHN_ORIGINS", "http://localhost:5173,http://localhost:5179,http://localhost:18083").split(",")));
    if (origins.isEmpty() || origins.stream().anyMatch(o -> o.isBlank() || !(o.startsWith("https://") || o.matches("http://(localhost|127[.]0[.]0[.]1)(:[0-9]+)?"))))
      throw new IllegalStateException("BETWEEN_WEBAUTHN_ORIGINS 必须配置明确的 HTTPS 来源（本机允许 HTTP）");
    rp = RelyingParty.builder().identity(RelyingPartyIdentity.builder().id(rpId).name("之间").build())
      .credentialRepository(this).origins(origins).allowOriginPort(false).allowOriginSubdomain(false).build();
  }
  public Status status(Long userId) {
    return new Status(advanced.enabled(userId), advanced.available(), rpId,
      keys.selectList(new QueryWrapper<AccountPasskey>().eq("user_id", userId).orderByDesc("created_at")).stream()
        .map(k -> new KeyView(k.id, k.name, k.createdAt.atOffset(ZoneOffset.UTC), k.lastUsedAt == null ? null : k.lastUsedAt.atOffset(ZoneOffset.UTC))).toList());
  }
  @Transactional
  public JsonNode startRegistration(MemberPrincipal principal, String password, String code, String name, HttpServletRequest request) {
    var account = advanced.confirm(principal, password, code);
    if (keys.selectCount(new QueryWrapper<AccountPasskey>().eq("user_id", account.id)) >= 10) throw ApiException.bad("最多保存 10 个 Passkey，请先移除不再使用的凭据");
    var factor = advanced.factor(account);
    try {
      var options = rp.startRegistration(StartRegistrationOptions.builder()
        .user(UserIdentity.builder().name(account.username).displayName(account.displayName).id(bytes(factor.userHandle)).build())
        .authenticatorSelection(AuthenticatorSelectionCriteria.builder().residentKey(ResidentKeyRequirement.REQUIRED)
          .userVerification(UserVerificationRequirement.REQUIRED).build()).timeout(120_000).build());
      request.getSession().setAttribute(REGISTER, new Registration(account.id, account.authVersion, options.toJson(), name.strip(), Instant.now().plusSeconds(300)));
      return json.readTree(options.toCredentialsCreateJson());
    } catch (java.io.IOException error) { throw new IllegalStateException(error); }
  }
  @Transactional
  public void finishRegistration(MemberPrincipal principal, JsonNode credential, HttpServletRequest request) {
    var account = users.lockById(principal.id());
    Object saved = request.getSession().getAttribute(REGISTER); request.getSession().removeAttribute(REGISTER);
    if (account == null || !Objects.equals(account.authVersion, principal.authVersion()) || !(saved instanceof Registration registration)
        || !registration.userId.equals(account.id) || registration.version != account.authVersion || !registration.expiresAt.isAfter(Instant.now()))
      throw ApiException.bad("Passkey 注册请求已过期，请重新开始");
    if (keys.selectCount(new QueryWrapper<AccountPasskey>().eq("user_id", account.id)) >= 10) throw ApiException.bad("Passkey 数量已达上限");
    try {
      var result = rp.finishRegistration(FinishRegistrationOptions.builder()
        .request(PublicKeyCredentialCreationOptions.fromJson(registration.options))
        .response(PublicKeyCredential.parseRegistrationResponseJson(credential.toString())).build());
      if (!result.isUserVerified()) throw ApiException.bad("请使用设备锁屏、指纹或面容确认身份");
      var key = new AccountPasskey(); key.id = UUID.randomUUID().toString(); key.userId = account.id;
      key.credentialId = result.getKeyId().getId().getBase64Url(); key.credentialHash = FactorCrypto.hash(key.credentialId);
      key.publicKeyCose = result.getPublicKeyCose().getBase64Url(); key.signatureCount = result.getSignatureCount();
      key.name = registration.name; key.createdAt = LocalDateTime.now(Clock.systemUTC()); keys.insert(key);
      events.record(account.id, "PASSKEY_ADDED", "已添加 Passkey：" + key.name + "。", true);
    } catch (com.yubico.webauthn.exception.RegistrationFailedException | java.io.IOException | IllegalArgumentException error) {
      throw ApiException.bad("Passkey 校验未通过，请确认网站地址并重新添加");
    }
  }
  public JsonNode startLogin(HttpServletRequest request) {
    try {
      var options = rp.startAssertion(StartAssertionOptions.builder().userVerification(UserVerificationRequirement.REQUIRED).timeout(120_000).build());
      request.getSession().setAttribute(LOGIN, new Assertion(options.toJson(), Instant.now().plusSeconds(300)));
      return json.readTree(options.toCredentialsGetJson());
    } catch (java.io.IOException error) { throw new IllegalStateException(error); }
  }
  @Transactional
  public MemberPrincipal finishLogin(JsonNode credential, HttpServletRequest request) {
    var session = request.getSession(false); Object saved = session == null ? null : session.getAttribute(LOGIN);
    if (session != null) session.removeAttribute(LOGIN);
    if (!(saved instanceof Assertion assertion) || !assertion.expiresAt.isAfter(Instant.now())) throw ApiException.bad("Passkey 登录请求已过期，请重试");
    try {
      var response = PublicKeyCredential.parseAssertionResponseJson(credential.toString());
      var key = find(response.getId());
      if (key == null) throw ApiException.bad("Passkey 无效或已移除");
      var account = users.lockById(key.userId);
      // 先锁账号再重新读凭据，避免删除与认证并发时使用已失效公钥。
      key = find(response.getId());
      if (account == null || key == null) throw ApiException.bad("Passkey 无效或已移除");
      var result = rp.finishAssertion(FinishAssertionOptions.builder().request(AssertionRequest.fromJson(assertion.options)).response(response).build());
      if (!result.isSuccess() || !result.isUserVerified() || !result.isSignatureCounterValid()) throw ApiException.bad("Passkey 身份验证未通过");
      keys.update(null, new UpdateWrapper<AccountPasskey>().eq("id", key.id).set("signature_count", result.getSignatureCount())
        .set("last_used_at", LocalDateTime.now(Clock.systemUTC())));
      events.record(account.id, "PASSKEY_LOGIN", "已通过 Passkey 和设备身份验证登录。", false);
      return new MemberPrincipal(account.id, account.username, "", account.authVersion);
    } catch (com.yubico.webauthn.exception.AssertionFailedException | java.io.IOException | IllegalArgumentException error) {
      throw ApiException.bad("Passkey 校验未通过，请确认网站地址并重试");
    }
  }
  @Transactional
  public void delete(MemberPrincipal principal, String id, String password, String code) {
    advanced.confirm(principal, password, code);
    var key = keys.selectOne(new QueryWrapper<AccountPasskey>().eq("id", id).eq("user_id", principal.id()));
    if (key == null) throw ApiException.notFound();
    keys.deleteById(id); events.record(principal.id(), "PASSKEY_REMOVED", "已移除 Passkey：" + key.name + "。", true);
  }
  private AccountPasskey find(ByteArray id) { return keys.selectOne(new QueryWrapper<AccountPasskey>().eq("credential_hash", FactorCrypto.hash(id.getBase64Url()))); }
  private static ByteArray bytes(String value) {
    try { return ByteArray.fromBase64Url(value); } catch (Exception error) { throw new IllegalArgumentException("认证凭据格式不正确", error); }
  }
  private RegisteredCredential registered(AccountPasskey key) {
    var factor = factors.selectById(key.userId);
    return RegisteredCredential.builder().credentialId(bytes(key.credentialId)).userHandle(bytes(factor.userHandle))
      .publicKeyCose(bytes(key.publicKeyCose)).signatureCount(key.signatureCount).build();
  }
  @Override public Set<PublicKeyCredentialDescriptor> getCredentialIdsForUsername(String username) {
    var account = users.selectOne(new QueryWrapper<AppUser>().eq("username", username)); if (account == null) return Set.of();
    var result = new HashSet<PublicKeyCredentialDescriptor>();
    keys.selectList(new QueryWrapper<AccountPasskey>().eq("user_id", account.id)).forEach(k -> result.add(PublicKeyCredentialDescriptor.builder().id(bytes(k.credentialId)).build()));
    return result;
  }
  @Override public Optional<ByteArray> getUserHandleForUsername(String username) {
    var account = users.selectOne(new QueryWrapper<AppUser>().eq("username", username));
    if (account == null) return Optional.empty(); var factor = factors.selectById(account.id);
    return factor == null ? Optional.empty() : Optional.of(bytes(factor.userHandle));
  }
  @Override public Optional<String> getUsernameForUserHandle(ByteArray handle) {
    var factor = factors.selectOne(new QueryWrapper<AccountAuthFactor>().eq("user_handle", handle.getBase64Url()));
    return factor == null ? Optional.empty() : Optional.ofNullable(users.selectById(factor.userId)).map(u -> u.username);
  }
  @Override public Optional<RegisteredCredential> lookup(ByteArray credentialId, ByteArray userHandle) {
    var key = find(credentialId); if (key == null) return Optional.empty(); var factor = factors.selectById(key.userId);
    return factor != null && factor.userHandle.equals(userHandle.getBase64Url()) ? Optional.of(registered(key)) : Optional.empty();
  }
  @Override public Set<RegisteredCredential> lookupAll(ByteArray id) { var key = find(id); return key == null ? Set.of() : Set.of(registered(key)); }
}
