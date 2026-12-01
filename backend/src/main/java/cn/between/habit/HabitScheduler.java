package cn.between.habit;

import cn.between.operations.OperationsGate;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.*;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "between.habits.scheduling-enabled", havingValue = "true", matchIfMissing = true)
public class HabitScheduler {
  private final HabitService service;
  private final OperationsGate gate;
  public HabitScheduler(HabitService service, OperationsGate gate) { this.service = service; this.gate = gate; }
  @Scheduled(fixedDelayString = "${between.habits.interval-ms:60000}", initialDelayString = "${between.habits.interval-ms:60000}")
  public void tick() {
    gate.background(() -> {
      for (var circle : service.enabledCircles()) {
        try { service.maintain(circle); }
        catch (RuntimeException error) { LoggerFactory.getLogger(HabitScheduler.class).warn("共同习惯自动整理失败，稍后重试，圈子 {}", circle, error); }
      }
    });
  }
}
