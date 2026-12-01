package cn.between.monitoring;

import java.time.*;
import java.util.*;
import org.springframework.stereotype.Component;

/** 有界滚动聚合；不保存账号、地址、请求体、URL 或错误详情。 */
@Component
public class MonitoringMetrics {

  public static final int WINDOW_SECONDS = 900;
  public static final int BUCKET_SECONDS = 15;
  private static final int BUCKETS = WINDOW_SECONDS / BUCKET_SECONDS;
  private static final double[] BOUNDS = {
    1,
    5,
    10,
    25,
    50,
    100,
    200,
    300,
    500,
    750,
    1000,
    2000,
    3000,
    5000,
    10000,
    30000,
    60000,
    Double.MAX_VALUE,
  };
  private final Bucket[] buckets = new Bucket[BUCKETS];
  private final Set<String> routeKeys = new HashSet<>();
  private final Clock clock;
  private final Instant startedAt;

  public MonitoringMetrics() {
    this(Clock.systemUTC());
  }

  MonitoringMetrics(Clock clock) {
    this.clock = clock;
    this.startedAt = clock.instant();
  }

  public record Rate(long total, long failed, Double failureRate) {}

  public record Latency(
    long total,
    long failed,
    Double averageMillis,
    Double p95UpperBoundMillis,
    Double maxMillis
  ) {}

  public record Route(String method, String route, Latency latency) {}

  public record Resource(String kind, Rate rate) {}

  public record Snapshot(
    int windowSeconds,
    int bucketSeconds,
    Instant since,
    Instant measuredAt,
    Latency api,
    List<Route> routes,
    Rate imageUploads,
    Rate mail,
    Rate logins,
    Rate resources,
    List<Resource> resourceKinds
  ) {}

  private static class Counts {

    long total, failed;

    void add(long count, long failures) {
      total += count;
      failed += failures;
    }

    void add(Counts other) {
      add(other.total, other.failed);
    }

    Rate view() {
      return new Rate(
        total,
        failed,
        total == 0 ? null : (double) failed / total
      );
    }
  }

  private static class Timing extends Counts {

    double sum, max;
    final long[] histogram = new long[BOUNDS.length];

    void record(int status, double millis) {
      add(1, status >= 500 ? 1 : 0);
      sum += millis;
      max = Math.max(max, millis);
      for (int i = 0; i < BOUNDS.length; i++) if (millis <= BOUNDS[i]) {
        histogram[i]++;
        break;
      }
    }

    void merge(Timing other) {
      add(other);
      sum += other.sum;
      max = Math.max(max, other.max);
      for (int i = 0; i < histogram.length; i++) histogram[i] +=
        other.histogram[i];
    }

    Latency latency() {
      if (total == 0) return new Latency(0, 0, null, null, null);
      long seen = 0,
        rank = (long) Math.ceil(total * .95);
      double p95 = max;
      for (int i = 0; i < histogram.length; i++) {
        seen += histogram[i];
        if (seen >= rank) {
          p95 = Math.min(BOUNDS[i], max);
          break;
        }
      }
      return new Latency(total, failed, sum / total, p95, max);
    }
  }

  private static class Bucket {

    final long slot;
    final Timing api = new Timing();
    final Counts uploads = new Counts(),
      mail = new Counts(),
      logins = new Counts(),
      resources = new Counts();
    final Map<String, Timing> routes = new HashMap<>();
    final Map<String, Counts> kinds = new HashMap<>();

    Bucket(long slot) {
      this.slot = slot;
    }
  }

  private Bucket current() {
    long slot = clock.instant().getEpochSecond() / BUCKET_SECONDS;
    int index = Math.floorMod(slot, BUCKETS);
    if (buckets[index] == null || buckets[index].slot != slot) buckets[index] =
      new Bucket(slot);
    return buckets[index];
  }

  public synchronized void request(
    String method,
    String route,
    int status,
    long nanos,
    boolean imageUpload,
    boolean login
  ) {
    Bucket b = current();
    double millis = Math.max(0, nanos) / 1_000_000d;
    b.api.record(status, millis);
    String safeMethod = Set.of(
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "HEAD",
      "OPTIONS"
    ).contains(method)
      ? method
      : "OTHER";
    String key = safeMethod + " " + route;
    if (!routeKeys.contains(key) && routeKeys.size() >= 100) key =
      "OTHER OTHER";
    else routeKeys.add(key);
    b.routes
      .computeIfAbsent(key, ignored -> new Timing())
      .record(status, millis);
    if (imageUpload) b.uploads.add(1, status >= 400 ? 1 : 0);
    if (login) b.logins.add(1, status >= 400 ? 1 : 0);
  }

  public synchronized void mail(boolean success) {
    current().mail.add(1, success ? 0 : 1);
  }

  public synchronized void resources(String kind, int loaded, int failed) {
    Bucket b = current();
    b.resources.add((long) loaded + failed, failed);
    b.kinds
      .computeIfAbsent(kind, ignored -> new Counts())
      .add((long) loaded + failed, failed);
  }

  public synchronized Snapshot snapshot() {
    Instant now = clock.instant();
    long slot = now.getEpochSecond() / BUCKET_SECONDS;
    var total = new Bucket(slot);
    for (Bucket b : buckets) {
      if (b == null || b.slot <= slot - BUCKETS || b.slot > slot) continue;
      total.api.merge(b.api);
      total.uploads.add(b.uploads);
      total.mail.add(b.mail);
      total.logins.add(b.logins);
      total.resources.add(b.resources);
      b.routes.forEach((key, value) ->
        total.routes.computeIfAbsent(key, ignored -> new Timing()).merge(value)
      );
      b.kinds.forEach((key, value) ->
        total.kinds.computeIfAbsent(key, ignored -> new Counts()).add(value)
      );
    }
    var routes = total.routes
      .entrySet()
      .stream()
      .sorted(
        Comparator.<Map.Entry<String, Timing>>comparingLong(
          e -> e.getValue().total
        )
          .reversed()
          .thenComparing(Map.Entry::getKey)
      )
      .map(e -> {
        int split = e.getKey().indexOf(' ');
        return new Route(
          e.getKey().substring(0, split),
          e.getKey().substring(split + 1),
          e.getValue().latency()
        );
      })
      .toList();
    var kinds = total.kinds
      .entrySet()
      .stream()
      .sorted(Map.Entry.comparingByKey())
      .map(e -> new Resource(e.getKey(), e.getValue().view()))
      .toList();
    Instant since = Instant.ofEpochSecond(
      (slot - BUCKETS + 1) * BUCKET_SECONDS
    );
    if (since.isBefore(startedAt)) since = startedAt;
    return new Snapshot(
      WINDOW_SECONDS,
      BUCKET_SECONDS,
      since,
      now,
      total.api.latency(),
      routes,
      total.uploads.view(),
      total.mail.view(),
      total.logins.view(),
      total.resources.view(),
      kinds
    );
  }
}
