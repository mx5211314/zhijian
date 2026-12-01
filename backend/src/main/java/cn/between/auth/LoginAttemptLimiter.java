package cn.between.auth;

import cn.between.common.ApiException;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;

/** 单实例登录防爆破：同时约束账号与来源地址，不信任客户端自报的 IP 头。 */
@Service
public class LoginAttemptLimiter {

  private record Window(int attempts, Instant until) {}

  private record Key(String kind, String purpose, String subject) {}

  private final Map<Key, Window> windows = new HashMap<>();
  private final Map<Key, Integer> inFlight = new HashMap<>();
  private final Clock clock;

  public LoginAttemptLimiter() {
    this(Clock.systemUTC());
  }

  public LoginAttemptLimiter(Clock clock) {
    this.clock = clock;
  }

  private Key key(String purpose, String username, String ip) {
    return new Key(
      "account",
      purpose,
      username.strip().toLowerCase(Locale.ROOT)
    );
  }

  private Key source(String ip) {
    return new Key("credential-ip", "", ip);
  }

  public synchronized void check(String purpose, String username, String ip) {
    prune();
    checkKey(key(purpose, username, ip), 8);
    checkKey(source(ip), 60);
  }

  private void checkKey(Key key, int limit) {
    var window = windows.get(key);
    int failures =
      window != null && window.until.isAfter(clock.instant())
        ? window.attempts
        : 0;
    if (
      failures + inFlight.getOrDefault(key, 0) >= limit
    ) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "RATE_LIMITED",
      "尝试次数较多，请 15 分钟后重试"
    );
  }

  public synchronized void failure(String purpose, String username, String ip) {
    prune();
    add(key(purpose, username, ip));
    add(source(ip));
  }

  public synchronized void success(String purpose, String username, String ip) {
    windows.remove(key(purpose, username, ip));
  }

  /** 校验前原子占位，防止并发请求同时越过失败阈值。 */
  public <T> T verify(
    String purpose,
    String username,
    String ip,
    Supplier<T> action
  ) {
    Key account = key(purpose, username, ip),
      address = source(ip);
    synchronized (this) {
      check(purpose, username, ip);
      inFlight.merge(account, 1, Integer::sum);
      inFlight.merge(address, 1, Integer::sum);
    }
    boolean succeeded = false,
      failed = false;
    try {
      T result = action.get();
      succeeded = true;
      return result;
    } catch (RuntimeException error) {
      // 网络、数据库及邮件服务故障不应消耗用户的密码失败额度。
      failed =
        error instanceof BadCredentialsException ||
        error instanceof AccountStatusException ||
        (error instanceof ApiException api &&
          (api.status == HttpStatus.BAD_REQUEST ||
            api.status == HttpStatus.UNAUTHORIZED));
      throw error;
    } finally {
      synchronized (this) {
        release(account);
        release(address);
        if (succeeded) windows.remove(account);
        if (failed) {
          add(account);
          add(address);
        }
      }
    }
  }

  private void release(Key key) {
    inFlight.computeIfPresent(key, (ignored, count) ->
      count == 1 ? null : count - 1
    );
  }

  public synchronized void registration(String ip) {
    prune();
    var key = new Key("register", "", ip);
    checkKey(key, 20);
    add(key);
  }

  public synchronized void emailRequest(
    String purpose,
    String account,
    String email,
    String ip
  ) {
    prune();
    var recipient = new Key(
      "mail-recipient",
      "",
      email.toLowerCase(Locale.ROOT)
    );
    var identity = new Key(
      "mail-account",
      "",
      account.strip().toLowerCase(Locale.ROOT)
    );
    var source = new Key("mail-ip", "", ip);
    var cooldown = new Key(
      "mail-cooldown",
      purpose,
      email.toLowerCase(Locale.ROOT)
    );
    var last = windows.get(cooldown);
    if (
      last != null && last.until.isAfter(clock.instant())
    ) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "EMAIL_COOLDOWN",
      "验证码刚刚申请过，请一分钟后再试"
    );
    checkKey(recipient, 5);
    checkKey(identity, 5);
    checkKey(source, 30);
    windows.put(cooldown, new Window(1, clock.instant().plusSeconds(60)));
    add(recipient);
    add(identity);
    add(source);
  }

  private void add(Key key) {
    var old = windows.get(key);
    var now = clock.instant();
    if (old == null || !old.until.isAfter(now)) windows.put(
      key,
      new Window(1, now.plus(Duration.ofMinutes(15)))
    );
    else windows.put(key, new Window(old.attempts + 1, old.until));
  }

  private void prune() {
    if (windows.size() + inFlight.size() >= 9990) {
      windows
        .entrySet()
        .removeIf(entry -> !entry.getValue().until.isAfter(clock.instant()));
      if (windows.size() + inFlight.size() >= 9990) throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        "RATE_LIMITED",
        "请求较多，请稍后重试"
      );
    }
  }
}
