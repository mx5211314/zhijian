package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.domain.EmailChallenge;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.EmailChallengeMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;

@Service
public class EmailSecurityService {

  private final AppUserMapper users;
  private final EmailChallengeMapper challenges;
  private final PasswordEncoder passwords;
  private final AccountSecurityService accounts;
  private final VerificationMailer mailer;
  private final SecurityEventService events;
  private final SecureRandom random = new SecureRandom();

  public EmailSecurityService(
    AppUserMapper users,
    EmailChallengeMapper challenges,
    PasswordEncoder passwords,
    AccountSecurityService accounts,
    VerificationMailer mailer,
    SecurityEventService events
  ) {
    this.users = users;
    this.challenges = challenges;
    this.passwords = passwords;
    this.accounts = accounts;
    this.mailer = mailer;
    this.events = events;
  }

  public record Settings(
    boolean enabled,
    boolean bound,
    String emailHint,
    LocalDateTime verifiedAt
  ) {}

  public record Requested(
    String challengeId,
    int retryAfterSeconds,
    int expiresInSeconds,
    String message
  ) {}

  public boolean enabled() {
    return mailer.enabled();
  }

  public Settings settings(Long id) {
    var user = users.selectById(id);
    if (user == null) throw ApiException.notFound();
    boolean bound = user.emailAddress != null && user.emailVerifiedAt != null;
    return new Settings(
      enabled(),
      bound,
      bound ? mask(user.emailAddress) : null,
      user.emailVerifiedAt
    );
  }

  @Transactional
  public Requested requestBinding(
    Long id,
    String email,
    String currentPassword
  ) {
    requireEnabled();
    var user = confirm(id, currentPassword);
    return issue(user, normalize(email), "BIND");
  }

  @Transactional
  public Requested requestRecovery(String username, String email) {
    requireEnabled();
    String address = normalize(email);
    var candidate = users.selectOne(
      new QueryWrapper<AppUser>().eq(
        "username",
        username.strip().toLowerCase(Locale.ROOT)
      )
    );
    AppUser user = candidate == null ? null : users.lockById(candidate.id);
    if (
      user == null ||
      user.emailVerifiedAt == null ||
      !address.equals(user.emailAddress)
    ) user = null;
    return issue(user, address, "RESET");
  }

  private Requested issue(AppUser user, String email, String purpose) {
    String id = UUID.randomUUID().toString();
    String code = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
    String hash = passwords.encode(code);
    var now = LocalDateTime.now(Clock.systemUTC());
    if (user != null) {
      invalidate(user.id, purpose);
      var challenge = new EmailChallenge();
      challenge.id = id;
      challenge.userId = user.id;
      challenge.purpose = purpose;
      challenge.emailAddress = email;
      challenge.codeHash = hash;
      challenge.authVersion = user.authVersion;
      challenge.failures = 0;
      challenge.createdAt = now;
      challenge.expiresAt = now.plusMinutes(10);
      challenges.insert(challenge);
    }
    String recipient = user == null ? null : email;
    TransactionSynchronizationManager.registerSynchronization(
      new TransactionSynchronization() {
        @Override
        public void afterCommit() {
          mailer.queue(recipient, code, purpose, now.plusMinutes(10));
        }
      }
    );
    return new Requested(
      id,
      60,
      600,
      purpose.equals("BIND")
        ? "验证邮件已申请，请查看该邮箱并输入最新验证码。"
        : "如果账号与已验证邮箱匹配，稍后会收到验证码，请查看收件箱。"
    );
  }

  @Transactional(noRollbackFor = EmailCodeRejected.class)
  public Settings verifyBinding(
    Long id,
    String challengeId,
    String code,
    String currentPassword
  ) {
    var user = confirm(id, currentPassword);
    var challenge = verify(user, challengeId, code, "BIND");
    if (
      users.selectCount(
        new QueryWrapper<AppUser>()
          .eq("email_address", challenge.emailAddress)
          .ne("id", id)
      ) > 0
    ) throw ApiException.bad("该邮箱无法绑定，请使用其他邮箱");
    try {
      users.update(
        null,
        new UpdateWrapper<AppUser>()
          .eq("id", id)
          .set("email_address", challenge.emailAddress)
          .set("email_verified_at", LocalDateTime.now(Clock.systemUTC()))
      );
    } catch (DuplicateKeyException ignored) {
      throw ApiException.bad("该邮箱无法绑定，请使用其他邮箱");
    }
    consume(challenge);
    invalidate(id, "RESET");
    if (!Objects.equals(user.emailAddress, challenge.emailAddress)) {
      events.record(id, user.emailAddress == null ? "EMAIL_BOUND" : "EMAIL_CHANGED",
        user.emailAddress == null ? "已绑定并验证找回邮箱。" : "已更换并验证找回邮箱。如果不是你本人操作，请检查账号安全。", true);
    }
    return settings(id);
  }

  @Transactional
  public Settings unbind(Long id, String currentPassword) {
    var user = confirm(id, currentPassword);
    users.update(
      null,
      new UpdateWrapper<AppUser>()
        .eq("id", id)
        .set("email_address", null)
        .set("email_verified_at", null)
    );
    invalidate(id, "BIND");
    invalidate(id, "RESET");
    if (user.emailAddress != null) events.record(id, "EMAIL_UNBOUND", "找回邮箱已解除绑定，暂时无法通过该邮箱找回密码。", true);
    return settings(id);
  }

  @Transactional(noRollbackFor = EmailCodeRejected.class)
  public void resetPassword(
    String challengeId,
    String code,
    String next,
    String confirmation
  ) {
    PasswordRules.validate(next, confirmation);
    var snapshot = challenges.selectById(challengeId);
    if (snapshot == null) throw new EmailCodeRejected();
    var user = users.lockById(snapshot.userId);
    var challenge = verify(user, challengeId, code, "RESET");
    if (
      user.emailVerifiedAt == null ||
      !challenge.emailAddress.equals(user.emailAddress)
    ) throw new EmailCodeRejected();
    accounts.resetVerifiedPassword(user, next);
    consume(challenge);
    invalidate(user.id, "BIND");
    invalidate(user.id, "RESET");
  }

  private EmailChallenge verify(
    AppUser user,
    String id,
    String code,
    String purpose
  ) {
    var challenge = challenges.lockById(id);
    if (
      user == null ||
      challenge == null ||
      !user.id.equals(challenge.userId) ||
      !purpose.equals(challenge.purpose) ||
      challenge.usedAt != null ||
      !challenge.expiresAt.isAfter(LocalDateTime.now(Clock.systemUTC())) ||
      challenge.failures >= 5 ||
      !Objects.equals(challenge.authVersion, user.authVersion)
    ) throw new EmailCodeRejected();
    if (code == null || !passwords.matches(code, challenge.codeHash)) {
      challenge.failures++;
      if (challenge.failures >= 5) challenge.usedAt = LocalDateTime.now(
        Clock.systemUTC()
      );
      challenges.updateById(challenge);
      throw new EmailCodeRejected();
    }
    return challenge;
  }

  private void consume(EmailChallenge challenge) {
    challenge.usedAt = LocalDateTime.now(Clock.systemUTC());
    challenges.updateById(challenge);
  }

  private void invalidate(Long userId, String purpose) {
    challenges.update(
      null,
      new UpdateWrapper<EmailChallenge>()
        .eq("user_id", userId)
        .eq("purpose", purpose)
        .isNull("used_at")
        .set("used_at", LocalDateTime.now(Clock.systemUTC()))
    );
  }

  private AppUser confirm(Long id, String password) {
    var user = users.lockById(id);
    if (
      user == null ||
      password == null ||
      password.getBytes(StandardCharsets.UTF_8).length > 72 ||
      !passwords.matches(password, user.passwordHash)
    ) throw ApiException.bad("当前密码不正确");
    return user;
  }

  private void requireEnabled() {
    if (!enabled()) throw new ApiException(
      HttpStatus.SERVICE_UNAVAILABLE,
      "EMAIL_DISABLED",
      "邮件验证服务暂未启用，请使用恢复码或稍后再试"
    );
  }

  public static String normalize(String email) {
    String value = email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
    if (
      value.length() > 254 ||
      !value.matches(
        "[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\\.[a-z]{2,63}"
      )
    ) throw ApiException.bad("请输入有效邮箱地址");
    return value;
  }

  private static String mask(String address) {
    int at = address.indexOf('@');
    return (
      address.substring(0, Math.min(2, at)) + "***" + address.substring(at)
    );
  }
}
