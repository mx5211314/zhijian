package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.auth.LoginAttemptLimiter;
import cn.between.common.ApiException;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;

class LoginAttemptLimiterHardeningTest {

  @Test
  void accountFailuresSurviveAddressRotationAndNormalizeNames() {
    var limiter = new LoginAttemptLimiter();
    for (int i = 0; i < 8; i++) {
      int address = i;
      assertThatThrownBy(() ->
        limiter.verify("login", " Alice ", "198.18.0." + address, () -> {
          throw new BadCredentialsException("wrong");
        })
      ).isInstanceOf(BadCredentialsException.class);
    }
    assertLimited(() ->
      limiter.verify("login", "alice", "198.18.1.1", () -> true)
    );
    assertThat(
      limiter.verify("login", "bob", "198.18.1.1", () -> true)
    ).isTrue();
  }

  @Test
  void ipFailuresSpanAccountsAndPurposesAndSuccessfulLoginsDoNotEraseThem() {
    var limiter = new LoginAttemptLimiter();
    for (int i = 0; i < 59; i++) limiter.failure(
      "recover",
      "user" + i,
      "198.18.2.1"
    );
    assertThat(
      limiter.verify("login", "valid", "198.18.2.1", () -> true)
    ).isTrue();
    limiter.failure("current-password", "last", "198.18.2.1");
    assertLimited(() ->
      limiter.verify("login", "another", "198.18.2.1", () -> true)
    );
    assertThat(
      limiter.verify("login", "another", "198.18.2.2", () -> true)
    ).isTrue();
  }

  @Test
  void successClearsOnlyThatAccountAndPurpose() {
    var limiter = new LoginAttemptLimiter();
    for (int i = 0; i < 7; i++) limiter.failure("login", "alice", "198.18.3.1");
    assertThat(
      limiter.verify("login", "alice", "198.18.3.2", () -> true)
    ).isTrue();
    for (int i = 0; i < 7; i++) limiter.failure("login", "alice", "198.18.3.3");
    assertThatCode(() ->
      limiter.check("login", "alice", "198.18.3.4")
    ).doesNotThrowAnyException();
  }

  @Test
  void fixedWindowExpiresWithoutTrafficExtendingTheLockout() {
    var clock = new MutableClock();
    var limiter = new LoginAttemptLimiter(clock);
    for (int i = 0; i < 8; i++) limiter.failure("login", "alice", "198.18.4.1");
    clock.now = clock.now.plusSeconds(899);
    assertLimited(() ->
      limiter.verify("login", "alice", "198.18.4.2", () -> true)
    );
    clock.now = clock.now.plusSeconds(1);
    assertThat(
      limiter.verify("login", "alice", "198.18.4.2", () -> true)
    ).isTrue();
  }

  @Test
  void concurrentAttemptsCannotOvershootAccountOrIpBudget() throws Exception {
    for (boolean accountLimit : List.of(true, false)) {
      var limiter = new LoginAttemptLimiter();
      if (accountLimit) {
        for (int i = 0; i < 7; i++) limiter.failure(
          "login",
          "alice",
          "198.18.5.1"
        );
      } else {
        for (int i = 0; i < 59; i++) limiter.failure(
          "recover",
          "user" + i,
          "198.18.5.1"
        );
      }
      var entered = new CountDownLatch(1);
      var release = new CountDownLatch(1);
      var called = new AtomicInteger();
      try (var executor = Executors.newFixedThreadPool(12)) {
        var first = executor.submit(() ->
          limiter.verify("login", "alice", "198.18.5.1", () -> {
            called.incrementAndGet();
            entered.countDown();
            await(release);
            throw new BadCredentialsException("wrong");
          })
        );
        try {
          assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
          List<Future<?>> other = new ArrayList<>();
          for (int i = 0; i < 20; i++) {
            int n = i;
            other.add(
              executor.submit(() ->
                assertLimited(() ->
                  limiter.verify(
                    accountLimit ? "login" : "current-password",
                    accountLimit ? "alice" : "user-" + n,
                    accountLimit ? "198.18.6." + n : "198.18.5.1",
                    () -> called.incrementAndGet()
                  )
                )
              )
            );
          }
          for (var future : other) future.get(5, TimeUnit.SECONDS);
          assertThat(called).hasValue(1);
        } finally {
          release.countDown();
        }
        assertThatThrownBy(() ->
          first.get(5, TimeUnit.SECONDS)
        ).hasCauseInstanceOf(BadCredentialsException.class);
        assertLimited(() -> limiter.check("login", "alice", "198.18.5.1"));
      }
    }
  }

  @Test
  void infrastructureErrorsReleaseReservationsWithoutCountingAsBadPasswords() {
    var limiter = new LoginAttemptLimiter();
    for (int i = 0; i < 12; i++) {
      assertThatThrownBy(() ->
        limiter.verify("login", "alice", "198.18.7.1", () -> {
          throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "UNAVAILABLE",
            "服务不可用"
          );
        })
      ).isInstanceOf(ApiException.class);
    }
    assertThat(
      limiter.verify("login", "alice", "198.18.7.1", () -> true)
    ).isTrue();
  }

  @Test
  void fullLimiterFailsClosedAndRecoversWhenWindowsExpire() {
    var clock = new MutableClock();
    var limiter = new LoginAttemptLimiter(clock);
    for (int i = 0; i < 4995; i++) limiter.failure(
      "login",
      "user" + i,
      "source" + i
    );
    assertLimited(() ->
      limiter.verify("login", "next", "next-source", () -> true)
    );
    clock.now = clock.now.plusSeconds(900);
    assertThat(
      limiter.verify("login", "next", "next-source", () -> true)
    ).isTrue();
  }

  private static void assertLimited(Runnable action) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(
      ApiException.class,
      error -> {
        assertThat(error.status).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(error.code).isEqualTo("RATE_LIMITED");
      }
    );
  }

  private static void await(CountDownLatch latch) {
    try {
      if (!latch.await(5, TimeUnit.SECONDS)) throw new IllegalStateException(
        "等待测试请求释放超时"
      );
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(error);
    }
  }

  private static class MutableClock extends Clock {

    Instant now = Instant.parse("2026-11-27T00:00:00Z");

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
