package cn.between.monitoring;

import static org.assertj.core.api.Assertions.*;

import java.time.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;

class MonitoringMetricsTest {

  static class MutableClock extends Clock {

    Instant now = Instant.parse("2026-11-27T00:00:00Z");

    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    public Clock withZone(ZoneId zone) {
      return this;
    }

    public Instant instant() {
      return now;
    }
  }

  @Test
  void emptyWindowAndExpiredSamplesAreNotZeroPercent() {
    var clock = new MutableClock();
    var metrics = new MonitoringMetrics(clock);
    assertThat(metrics.snapshot().logins().failureRate()).isNull();
    assertThat(metrics.snapshot().api().averageMillis()).isNull();
    metrics.request("POST", "/api/auth/login", 401, 10_000_000, false, true);
    metrics.resources("SCRIPT", 3, 1);
    metrics.mail(true);
    metrics.mail(false);
    assertThat(metrics.snapshot().logins().failureRate()).isEqualTo(1);
    assertThat(metrics.snapshot().resources().failureRate()).isEqualTo(.25);
    assertThat(metrics.snapshot().mail().failureRate()).isEqualTo(.5);
    clock.now = clock.now.plusSeconds(900);
    assertThat(metrics.snapshot().api().total()).isZero();
    assertThat(metrics.snapshot().resources().failureRate()).isNull();
    assertThat(metrics.snapshot().mail().total()).isZero();
  }

  @Test
  void recordsDenominatorsHistogramAndBoundedRoutes() {
    var metrics = new MonitoringMetrics(new MutableClock());
    for (int i = 0; i < 100; i++) metrics.request(
      "POST",
      "/api/media",
      i == 99 ? 500 : 200,
      (i + 1) * 1_000_000L,
      true,
      false
    );
    var s = metrics.snapshot();
    assertThat(s.api().averageMillis()).isEqualTo(50.5);
    assertThat(s.api().p95UpperBoundMillis()).isEqualTo(100);
    assertThat(s.api().maxMillis()).isEqualTo(100);
    assertThat(s.api().failed()).isEqualTo(1);
    assertThat(s.imageUploads().failureRate()).isEqualTo(.01);
    for (int i = 0; i < 1000; i++) metrics.request(
      "GET",
      "/template/" + i,
      200,
      0,
      false,
      false
    );
    assertThat(metrics.snapshot().routes()).hasSize(101);
    assertThat(metrics.snapshot().routes()).anyMatch(r ->
      r.route().equals("OTHER")
    );
  }

  @Test
  void concurrentIncrementsDoNotLoseSamples() throws Exception {
    var metrics = new MonitoringMetrics(new MutableClock());
    try (var executor = Executors.newFixedThreadPool(8)) {
      for (int i = 0; i < 8; i++) executor.submit(() -> {
        for (int j = 0; j < 1000; j++) {
          metrics.mail(j % 2 == 0);
          metrics.request(
            "GET",
            "/api/circles/{id}",
            200,
            1_000_000,
            false,
            false
          );
        }
      });
    }
    assertThat(metrics.snapshot().mail().total()).isEqualTo(8000);
    assertThat(metrics.snapshot().mail().failed()).isEqualTo(4000);
    assertThat(metrics.snapshot().api().total()).isEqualTo(8000);
  }
}
