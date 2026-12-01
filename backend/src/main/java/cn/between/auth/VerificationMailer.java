package cn.between.auth;

import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Component;

/** 验证码只在内存投递队列中存在，不写日志或持久化明文。 */
@Component
public class VerificationMailer {

  private static final Logger log = LoggerFactory.getLogger(
    VerificationMailer.class
  );

  private record Configuration(
    EmailProperties properties,
    JavaMailSenderImpl sender
  ) {}

  private volatile Configuration configuration;
  @org.springframework.beans.factory.annotation.Autowired
  private cn.between.operations.OperationsFaultRecorder operationsFaults;
  @org.springframework.beans.factory.annotation.Autowired
  private cn.between.monitoring.MonitoringMetrics monitoring;
  private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
    1,
    1,
    0,
    TimeUnit.SECONDS,
    new ArrayBlockingQueue<>(64),
    task -> {
      var thread = new Thread(task, "between-verification-mail");
      thread.setDaemon(true);
      return thread;
    },
    new ThreadPoolExecutor.AbortPolicy()
  );

  public VerificationMailer(EmailProperties properties) {
    configuration = configuration(properties);
  }

  private static Configuration configuration(EmailProperties properties) {
    var sender = new JavaMailSenderImpl();
    if (!properties.enabled()) return new Configuration(properties, sender);
    var security =
      properties.security() == null
        ? ""
        : properties.security().toUpperCase(Locale.ROOT);
    boolean loopback =
      properties.host() != null &&
      Set.of("127.0.0.1", "localhost", "::1").contains(properties.host());
    if (
      properties.host() == null ||
      properties.host().isBlank() ||
      properties.port() == null ||
      properties.port() < 1 ||
      properties.port() > 65535 ||
      properties.from() == null ||
      !properties.from().matches("[^\\s@<>]+@[^\\s@<>]+") ||
      !Set.of("STARTTLS", "TLS", "NONE").contains(security) ||
      (security.equals("NONE") && !loopback) ||
      (!loopback &&
        (properties.username() == null ||
          properties.username().isBlank() ||
          properties.password() == null ||
          properties.password().isBlank()))
    ) {
      throw new IllegalStateException(
        "邮件配置不完整；远程 SMTP 必须启用并验证 TLS"
      );
    }
    sender.setHost(properties.host());
    sender.setPort(properties.port());
    sender.setDefaultEncoding("UTF-8");
    sender.setUsername(properties.username());
    sender.setPassword(properties.password());
    var config = new Properties();
    config.setProperty(
      "mail.smtp.auth",
      String.valueOf(
        properties.username() != null && !properties.username().isBlank()
      )
    );
    config.setProperty("mail.smtp.connectiontimeout", "5000");
    config.setProperty("mail.smtp.timeout", "5000");
    config.setProperty("mail.smtp.writetimeout", "5000");
    config.setProperty(
      "mail.smtp.starttls.enable",
      String.valueOf(security.equals("STARTTLS"))
    );
    config.setProperty(
      "mail.smtp.starttls.required",
      String.valueOf(security.equals("STARTTLS"))
    );
    config.setProperty(
      "mail.smtp.ssl.enable",
      String.valueOf(security.equals("TLS"))
    );
    config.setProperty("mail.smtp.ssl.checkserveridentity", "true");
    sender.setJavaMailProperties(config);
    return new Configuration(properties, sender);
  }

  /** 仅管理服务使用，HTTP 永不直接返回这个含凭据的对象。 */
  public EmailProperties currentSettings() {
    return configuration.properties();
  }

  public void checkConnection(EmailProperties properties)
    throws jakarta.mail.MessagingException {
    configuration(properties).sender().testConnection();
  }

  public void configure(EmailProperties properties) {
    configuration = configuration(properties);
  }

  public boolean enabled() {
    return configuration.properties().enabled();
  }

  public void queue(
    String address,
    String code,
    String purpose,
    LocalDateTime expiresAt
  ) {
    var selected = configuration;
    if (!selected.properties().enabled()) return;
    // 无效账号也接受同样的排队动作，但绝不会向未匹配的地址发邮件。
    try {
      executor.execute(() -> {
        if (
          address == null ||
          !expiresAt.isAfter(LocalDateTime.now(Clock.systemUTC()))
        ) return;
        try {
          var message = new SimpleMailMessage();
          message.setFrom(selected.properties().from());
          message.setTo(address);
          message.setSubject(
            "之间 · " + (purpose.equals("BIND") ? "验证邮箱" : "找回密码")
          );
          message.setText(
            "验证码 / Verification code: " +
              code +
              "\n\n10 分钟内有效，仅能使用一次。\n如果不是你本人申请，请忽略这封邮件。不要把验证码告诉其他人。\n之间 · 从朋友开始的分享空间"
          );
          selected.sender().send(message);
          if (monitoring != null) monitoring.mail(true);
        } catch (RuntimeException ignored) {
          if (monitoring != null) monitoring.mail(false);
          if (operationsFaults != null) operationsFaults.mail("VERIFICATION_SEND_FAILED");
          log.warn("邮箱验证码投递失败，请检查邮件服务配置；敏感内容未记录");
        }
      });
    } catch (RejectedExecutionException ignored) {
      if (address != null && expiresAt.isAfter(LocalDateTime.now(Clock.systemUTC())) && monitoring != null) monitoring.mail(false);
      if (operationsFaults != null) operationsFaults.mail("VERIFICATION_QUEUE_FULL");
      log.warn("邮箱验证码投递队列繁忙，请稍后重试；敏感内容未记录");
    }
  }

  @PreDestroy
  public void close() {
    executor.shutdownNow();
  }
}
