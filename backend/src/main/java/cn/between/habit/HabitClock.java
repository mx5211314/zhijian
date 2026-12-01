package cn.between.habit;

import java.time.*;
import org.springframework.stereotype.Component;

@Component
public class HabitClock {
  public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  public LocalDate today() { return LocalDate.now(ZONE); }
  public LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
}
