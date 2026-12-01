package cn.between.operations;

import java.time.Instant;
import org.slf4j.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class OperationsFaultRecorder {

  private static final Logger log = LoggerFactory.getLogger(
    OperationsFaultRecorder.class
  );
  private final JdbcTemplate jdbc;

  public OperationsFaultRecorder(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @org.springframework.transaction.annotation.Transactional(
    propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW
  )
  public void record(
    String category,
    String code,
    String route,
    String requestId
  ) {
    try {
      jdbc.update(
        "INSERT INTO site_operations_fault(category,code,route,request_id,created_at) VALUES(?,?,?,?,?)",
        category,
        code,
        route == null ? "" : route.substring(0, Math.min(180, route.length())),
        requestId != null && requestId.matches("[a-zA-Z0-9-]{1,64}")
          ? requestId
          : "",
        OperationsRepository.time(Instant.now())
      );
    } catch (RuntimeException failure) {
      log.warn("运维故障计数保存失败；敏感信息未记录");
    }
  }

  @org.springframework.transaction.annotation.Transactional(
    propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW
  )
  public void mail(String code) {
    record("MAIL", code, "", "");
  }
}
