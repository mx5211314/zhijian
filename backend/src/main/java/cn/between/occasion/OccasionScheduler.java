package cn.between.occasion;

import java.time.Instant;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.*;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name="between.occasion.scheduling-enabled",havingValue="true",matchIfMissing=true)
public class OccasionScheduler {
  private final OccasionService occasions;
  @org.springframework.beans.factory.annotation.Autowired private cn.between.operations.OperationsGate operationsGate;
  public OccasionScheduler(OccasionService occasions) { this.occasions=occasions; }
  @Scheduled(fixedDelayString="${between.occasion.interval-ms:30000}",initialDelayString="${between.occasion.interval-ms:30000}")
  public void tick() { operationsGate.background(() -> occasions.dispatch(Instant.now())); }
}
