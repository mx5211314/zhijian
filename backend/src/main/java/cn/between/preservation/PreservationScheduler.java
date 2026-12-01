package cn.between.preservation;

import cn.between.operations.OperationsGate;
import java.time.LocalDateTime;
import java.time.Clock;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration
@EnableScheduling
@org.springframework.context.annotation.Profile("!test")
@ConditionalOnProperty(name="between.preservation.scheduling-enabled",havingValue="true",matchIfMissing=true)
public class PreservationScheduler {
  private final PreservationService service;
  private final PreservationFileCleanupService fileCleanup;
  private final OperationsGate gate;
  public PreservationScheduler(PreservationService service,PreservationFileCleanupService fileCleanup,OperationsGate gate){this.service=service;this.fileCleanup=fileCleanup;this.gate=gate;}
  @Scheduled(fixedDelay=3600000,initialDelay=120000)
  public void tick(){gate.background(()->{
    var now=LocalDateTime.now(Clock.systemUTC());
    service.runReminderBatch(now);
    service.runRetentionBatch(now);
    service.runDeletionBatch(now);
    fileCleanup.retryPending();
  });}
}
