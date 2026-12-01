package cn.between.monitoring;

import cn.between.admin.AdminPolicy;
import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiException;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import javax.sql.DataSource;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class MonitoringController {

  private final MonitoringMetrics metrics;
  private final AdminPolicy admin;
  private final DataSource dataSource;
  private long rateSecond;
  private int rateCount;

  public MonitoringController(
    MonitoringMetrics metrics,
    AdminPolicy admin,
    DataSource dataSource
  ) {
    this.metrics = metrics;
    this.admin = admin;
    this.dataSource = dataSource;
  }

  public record Pool(
    boolean available,
    Integer active,
    Integer idle,
    Integer total,
    Integer max,
    Integer pending,
    Double usage
  ) {}

  public record Overview(
    int windowSeconds,
    int bucketSeconds,
    java.time.Instant since,
    java.time.Instant measuredAt,
    MonitoringMetrics.Latency api,
    List<MonitoringMetrics.Route> routes,
    MonitoringMetrics.Rate imageUploads,
    MonitoringMetrics.Rate mail,
    MonitoringMetrics.Rate logins,
    MonitoringMetrics.Rate resources,
    List<MonitoringMetrics.Resource> resourceKinds,
    Pool pool
  ) {}

  @GetMapping("/api/admin/operations/monitoring")
  public Overview overview(
    @AuthenticationPrincipal MemberPrincipal p,
    jakarta.servlet.http.HttpServletResponse response
  ) {
    admin.require(p.id());
    response.setHeader("Cache-Control", "private, no-store");
    var s = metrics.snapshot();
    return new Overview(
      s.windowSeconds(),
      s.bucketSeconds(),
      s.since(),
      s.measuredAt(),
      s.api(),
      s.routes(),
      s.imageUploads(),
      s.mail(),
      s.logins(),
      s.resources(),
      s.resourceKinds(),
      pool()
    );
  }

  private Pool pool() {
    try {
      var source =
        dataSource instanceof HikariDataSource h
          ? h
          : dataSource.unwrap(HikariDataSource.class);
      var bean = source.getHikariPoolMXBean();
      if (bean != null && source.getMaximumPoolSize() > 0) {
        int active = bean.getActiveConnections(),
          max = source.getMaximumPoolSize();
        return new Pool(
          true,
          active,
          bean.getIdleConnections(),
          bean.getTotalConnections(),
          max,
          bean.getThreadsAwaitingConnection(),
          (double) active / max
        );
      }
    } catch (Exception unavailable) {
      /* 未启动或非 Hikari 数据源不伪造读数。 */
    }
    return new Pool(false, null, null, null, null, null, null);
  }

  public enum Kind {
    SCRIPT,
    STYLE,
    IMAGE,
    FONT,
    OTHER,
  }

  public record Sample(
    @NotNull Kind kind,
    @NotNull @Min(0) @Max(200) Integer loaded,
    @NotNull @Min(0) @Max(200) Integer failed
  ) {}

  public record Batch(
    @NotNull @Size(min = 1, max = 8) List<@NotNull @Valid Sample> samples
  ) {}

  @PostMapping("/api/monitoring/resources")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void resources(@Valid @RequestBody Batch input) {
    if (
      input
        .samples()
        .stream()
        .anyMatch(
          s ->
            (long) s.loaded() + s.failed() > 200 || s.loaded() + s.failed() == 0
        )
    ) throw ApiException.bad("资源采样数量无效");
    limit();
    for (var s : input.samples())
      metrics.resources(s.kind().name(), s.loaded(), s.failed());
  }

  private synchronized void limit() {
    long second = System.nanoTime() / 1_000_000_000L;
    if (second != rateSecond) {
      rateSecond = second;
      rateCount = 0;
    }
    if (++rateCount > 100) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "MONITORING_BUSY",
      "资源采样繁忙"
    );
  }
}
