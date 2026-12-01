package cn.between.content;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Configuration
@EnableScheduling
@Profile("!test")
@ConditionalOnProperty(name = "between.record-protection.scheduling-enabled", havingValue = "true", matchIfMissing = true)
public class RecordProtectionScheduling {
  private final RecordCleanupService cleanup;
  @org.springframework.beans.factory.annotation.Autowired private cn.between.operations.OperationsGate operationsGate;
  public RecordProtectionScheduling(RecordCleanupService cleanup) { this.cleanup = cleanup; }
  @Scheduled(fixedDelayString = "${between.record-protection.cleanup-delay-ms:3600000}",
      initialDelayString = "${between.record-protection.cleanup-initial-delay-ms:60000}")
  public void cleanup() { operationsGate.background(cleanup::scheduledCleanup); }
}
