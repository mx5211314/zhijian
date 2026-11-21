package cn.between.auth;

import cn.between.common.ApiException;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** 单实例登录防爆破：同时约束账号与来源地址，不信任客户端自报的 IP 头。 */
@Service
public class LoginAttemptLimiter {

  private record Window(int attempts, Instant until) {}

  private final Map<String, Window> windows = new HashMap<>();
  private final Clock clock;

  public LoginAttemptLimiter() {
    this(Clock.systemUTC());
  }

  public LoginAttemptLimiter(Clock clock) {
    this.clock = clock;
  }

  private String key(String purpose, String username, String ip) {
    return purpose + ':' + ip + ':' + username.toLowerCase(Locale.ROOT);
  }

  public synchronized void check(String purpose, String username, String ip) {
    prune();
    checkKey(key(purpose, username, ip), 8);
    checkKey(purpose + ":ip:" + ip, 60);
  }

  private void checkKey(String key, int limit) {
    var window = windows.get(key);
    if (
      window != null &&
      window.until.isAfter(clock.instant()) &&
      window.attempts >= limit
    ) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "RATE_LIMITED",
      "尝试次数较多，请 15 分钟后重试"
    );
  }

  public synchronized void failure(String purpose, String username, String ip) {
    add(key(purpose, username, ip));
    add(purpose + ":ip:" + ip);
  }

  public synchronized void success(String purpose, String username, String ip) {
    windows.remove(key(purpose, username, ip));
  }

  public synchronized void registration(String ip) {
    prune();
    checkKey("register:" + ip, 20);
    add("register:" + ip);
  }

  private void add(String key) {
    var old = windows.get(key);
    var now = clock.instant();
    if (old == null || !old.until.isAfter(now)) windows.put(
      key,
      new Window(1, now.plus(Duration.ofMinutes(15)))
    );
    else windows.put(key, new Window(old.attempts + 1, old.until));
  }

  private void prune() {
    if (windows.size() >= 10000) {
      windows
        .entrySet()
        .removeIf(entry -> !entry.getValue().until.isAfter(clock.instant()));
      if (windows.size() >= 10000) throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        "RATE_LIMITED",
        "请求较多，请稍后重试"
      );
    }
  }
}
