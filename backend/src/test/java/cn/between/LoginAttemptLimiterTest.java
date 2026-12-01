package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.auth.LoginAttemptLimiter;
import cn.between.common.ApiException;
import java.time.*;
import org.junit.jupiter.api.Test;

class LoginAttemptLimiterTest {

  @Test
  void blocksRepeatedFailuresButNotAnotherAccount() {
    var limiter = new LoginAttemptLimiter(
      Clock.fixed(Instant.parse("2026-11-20T03:00:00Z"), ZoneOffset.UTC)
    );
    for (int i = 0; i < 8; i++) limiter.failure(
      "login",
      "someone",
      "127.0.0.1"
    );
    assertThatThrownBy(() ->
      limiter.check("login", "someone", "127.0.0.1")
    ).isInstanceOf(ApiException.class);
    assertThatCode(() ->
      limiter.check("login", "another", "127.0.0.1")
    ).doesNotThrowAnyException();
  }

  @Test
  void successClearsAccountFailureCounter() {
    var limiter = new LoginAttemptLimiter();
    for (int i = 0; i < 8; i++) limiter.failure(
      "login",
      "someone",
      "127.0.0.2"
    );
    limiter.success("login", "someone", "127.0.0.2");
    assertThatCode(() ->
      limiter.check("login", "someone", "127.0.0.2")
    ).doesNotThrowAnyException();
  }

  @Test
  void emailCooldownAndRecipientLimitCannotBeBypassedWithOtherAccounts() {
    var limiter = new LoginAttemptLimiter(
      Clock.fixed(Instant.parse("2026-11-23T00:00:00Z"), ZoneOffset.UTC)
    );
    limiter.emailRequest("BIND", "one", "same@example.test", "127.0.0.1");
    assertThatThrownBy(() ->
      limiter.emailRequest("BIND", "two", "same@example.test", "127.0.0.2")
    ).isInstanceOf(ApiException.class);
    // 不同用途允许刚绑定的本人立即申请找回，但共享收件地址总量限制。
    assertThatCode(() ->
      limiter.emailRequest("RESET", "one", "same@example.test", "127.0.0.1")
    ).doesNotThrowAnyException();
  }
}
