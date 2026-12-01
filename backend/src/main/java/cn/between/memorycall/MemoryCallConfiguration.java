package cn.between.memorycall;

import java.time.Clock;
import org.springframework.context.annotation.*;

@Configuration
public class MemoryCallConfiguration {

  @Bean("memoryCallClock")
  Clock memoryCallClock() {
    return Clock.systemUTC();
  }
}
