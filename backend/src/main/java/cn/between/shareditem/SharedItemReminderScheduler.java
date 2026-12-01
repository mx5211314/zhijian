package cn.between.shareditem;

import java.time.Instant;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.*;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name="between.shared-items.scheduling-enabled",havingValue="true",matchIfMissing=true)
public class SharedItemReminderScheduler {
  private final SharedItemReminderService reminders;
  @org.springframework.beans.factory.annotation.Autowired private cn.between.operations.OperationsGate operationsGate;
  public SharedItemReminderScheduler(SharedItemReminderService reminders) { this.reminders=reminders; }
  @Scheduled(fixedDelayString="${between.shared-items.interval-ms:60000}",initialDelayString="${between.shared-items.interval-ms:60000}")
  public void tick() { operationsGate.background(() -> reminders.dispatch(Instant.now())); }
}
