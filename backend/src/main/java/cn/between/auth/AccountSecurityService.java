package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountSecurityService {

  private final AppUserMapper users;
  private final AccountRecoveryCodeMapper codes;
  private final PasswordEncoder passwords;
  private final SecureRandom random = new SecureRandom();

  public AccountSecurityService(
    AppUserMapper users,
    AccountRecoveryCodeMapper codes,
    PasswordEncoder passwords
  ) {
    this.users = users;
    this.codes = codes;
    this.passwords = passwords;
  }

  public record SecurityView(
    String username,
    LocalDateTime passwordChangedAt,
    long recoveryCodesRemaining
  ) {}

  public SecurityView security(Long userId) {
    var user = users.selectById(userId);
    return new SecurityView(
      user.username,
      user.passwordChangedAt,
      codes.selectCount(
        new QueryWrapper<AccountRecoveryCode>()
          .eq("user_id", userId)
          .isNull("used_at")
      )
    );
  }

  private AppUser confirm(Long userId, String password) {
    var user = users.selectById(userId);
    if (
      user == null ||
      password == null ||
      password.getBytes(StandardCharsets.UTF_8).length > 72 ||
      !passwords.matches(password, user.passwordHash)
    ) throw ApiException.bad("当前密码不正确");
    return user;
  }

  /** 仅在校验当前密码后轮换恢复码；旧的一组立刻失效。 */
  @Transactional
  public List<String> generateRecoveryCodes(
    Long userId,
    String currentPassword
  ) {
    confirm(userId, currentPassword);
    codes.delete(new QueryWrapper<AccountRecoveryCode>().eq("user_id", userId));
    List<String> plain = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      byte[] entropy = new byte[16];
      random.nextBytes(entropy);
      String raw = HexFormat.of().formatHex(entropy).toUpperCase(Locale.ROOT);
      var code = new AccountRecoveryCode();
      code.userId = userId;
      code.codeHash = hash(userId, raw);
      code.createdAt = LocalDateTime.now(Clock.systemUTC());
      codes.insert(code);
      plain.add(
        String.join(
          "-",
          raw.substring(0, 8),
          raw.substring(8, 16),
          raw.substring(16, 24),
          raw.substring(24, 32)
        )
      );
    }
    return plain;
  }

  @Transactional
  public void changePassword(
    Long userId,
    String currentPassword,
    String next,
    String confirmation
  ) {
    PasswordRules.validate(next, confirmation);
    var user = confirm(userId, currentPassword);
    if (passwords.matches(next, user.passwordHash)) throw ApiException.bad(
      "新密码不能与当前密码相同"
    );
    updatePassword(user, next);
  }

  @Transactional
  public void logoutAll(Long userId, String currentPassword) {
    var user = confirm(userId, currentPassword);
    users.update(
      null,
      new UpdateWrapper<AppUser>()
        .eq("id", userId)
        .setSql("auth_version = auth_version + 1")
    );
  }

  /** 恢复码按行加锁并一次消费，重设后其他浏览器的登录也会失效。 */
  @Transactional
  public void recover(
    String username,
    String recoveryCode,
    String next,
    String confirmation
  ) {
    PasswordRules.validate(next, confirmation);
    var user = users.selectOne(
      new QueryWrapper<AppUser>().eq(
        "username",
        username.strip().toLowerCase(Locale.ROOT)
      )
    );
    String normalized =
      recoveryCode == null
        ? ""
        : recoveryCode
            .replace("-", "")
            .replace(" ", "")
            .toUpperCase(Locale.ROOT);
    if (
      user == null || !normalized.matches("[A-F0-9]{32}")
    ) throw ApiException.bad("账号或恢复码不正确");
    var code = codes.lockUnused(user.id, hash(user.id, normalized));
    if (code == null) throw ApiException.bad("账号或恢复码不正确");
    updatePassword(user, next);
    code.usedAt = LocalDateTime.now(Clock.systemUTC());
    codes.updateById(code);
  }

  private void updatePassword(AppUser user, String password) {
    int changed = users.update(
      null,
      new UpdateWrapper<AppUser>()
        .eq("id", user.id)
        .eq("auth_version", user.authVersion)
        .set("password_hash", passwords.encode(password))
        .set("auth_version", user.authVersion + 1)
        .set("password_changed_at", LocalDateTime.now(Clock.systemUTC()))
    );
    if (changed != 1) throw ApiException.bad(
      "账号状态已变化，请重新登录后再试"
    );
  }

  private static String hash(Long userId, String code) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          (userId + ":" + code).getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
