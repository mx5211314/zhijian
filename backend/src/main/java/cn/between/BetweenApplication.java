package cn.between;

import cn.between.config.AppProperties;
import cn.between.safety.ModerationProperties;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@MapperScan("cn.between.persistence")
@EnableConfigurationProperties({
  AppProperties.class,
  cn.between.auth.RegistrationProperties.class,
  cn.between.auth.EmailProperties.class,
  ModerationProperties.class,
  cn.between.admin.AdminProperties.class,
})
public class BetweenApplication {

  public static void main(String[] args) {
    SpringApplication.run(BetweenApplication.class, args);
  }
}
