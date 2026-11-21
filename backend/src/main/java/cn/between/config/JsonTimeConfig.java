package cn.between.config;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.*;
import java.io.IOException;
import java.time.*;
import java.time.format.DateTimeFormatter;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.*;

@Configuration
public class JsonTimeConfig {

  @Bean
  Jackson2ObjectMapperBuilderCustomizer utcTimes() {
    return builder ->
      builder.serializerByType(
        LocalDateTime.class,
        new JsonSerializer<LocalDateTime>() {
          @Override
          public void serialize(
            LocalDateTime time,
            JsonGenerator generator,
            SerializerProvider provider
          ) throws IOException {
            generator.writeString(
              time
                .atOffset(ZoneOffset.UTC)
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            );
          }
        }
      );
  }
}
