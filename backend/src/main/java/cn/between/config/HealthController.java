package cn.between.config;

import java.nio.file.*;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** 匿名探针只报告状态，不返回数据库名称、账号、存储路径或异常。 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

  private final DataSource source;
  private final Path media;
  private final ApplicationAvailability availability;

  public HealthController(DataSource source, AppProperties properties, ApplicationAvailability availability) {
    this.source = source;
    this.media = Path.of(properties.mediaDirectory());
    this.availability = availability;
  }

  @GetMapping("/live")
  public Map<String, String> live() {
    return Map.of("status", "UP");
  }

  @GetMapping("/ready")
  public ResponseEntity<Map<String, String>> ready() {
    boolean ready = availability.getReadinessState() == ReadinessState.ACCEPTING_TRAFFIC
      && Files.isDirectory(media) && Files.isWritable(media);
    try (var connection = source.getConnection()) {
      ready &= connection.isValid(2);
    } catch (java.sql.SQLException e) {
      ready = false;
    }
    return ResponseEntity.status(ready ? 200 : 503)
      .cacheControl(CacheControl.noStore())
      .body(Map.of("status", ready ? "UP" : "DOWN"));
  }
}
