package cn.between.capsule;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.*;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name="between.capsules.scheduling-enabled",havingValue="true",matchIfMissing=true)
public class CapsuleScheduler {
  private final CapsuleService service;
  @org.springframework.beans.factory.annotation.Autowired private cn.between.operations.OperationsGate operationsGate;
  public CapsuleScheduler(CapsuleService service) {this.service=service;}
  @Scheduled(fixedDelayString="${between.capsules.interval-ms:30000}",initialDelayString="${between.capsules.interval-ms:30000}")
  public void tick() { operationsGate.background(service::dispatch); }
}
