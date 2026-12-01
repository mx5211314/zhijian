package cn.between.notification;

import cn.between.auth.VerificationMailer;
import java.util.Properties;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Component;

/** 与验证码邮件共享已校验的运行时 SMTP 配置，但独立投递纯计数摘要。 */
@Component
public class NotificationMailSender {
  private final VerificationMailer settings;
  @org.springframework.beans.factory.annotation.Autowired
  private cn.between.operations.OperationsFaultRecorder operationsFaults;
  @org.springframework.beans.factory.annotation.Autowired
  private cn.between.monitoring.MonitoringMetrics monitoring;
  public NotificationMailSender(VerificationMailer settings) { this.settings = settings; }

  public void send(String address, int count) {
    sendMessage(address, "之间 · 你订阅的消息提醒", "你有 " + count + " 条尚未查看的新消息。\n\n请打开之间并登录，在通知中心查看。为保护圈子隐私，邮件不展示私密内容。\n\n你可以在「通知中心 → 提醒设置」中随时退订邮件，或调整分类、圈子免打扰和安静时段。");
  }

  /** 只发送不含记录、圈子或账号内容的长期未活动提醒。 */
  public void sendPreservationReminder(String address) {
    sendMessage(address, "之间 · 账号活动提醒", "你好，距离你上次使用之间已经有一段时间。请登录账号查看并确认保存设置。为保护隐私，此邮件不包含你的记录、圈子或联系人信息。\n\n如果你不希望收到这类邮件，可在「长期保存模式」中关闭邮件提醒。");
  }

  private void sendMessage(String address, String subject, String text) {
    var p = settings.currentSettings();
    if (!p.enabled()) throw new IllegalStateException("邮件提醒服务暂不可用");
    var sender = new JavaMailSenderImpl();
    sender.setHost(p.host()); sender.setPort(p.port()); sender.setUsername(p.username()); sender.setPassword(p.password()); sender.setDefaultEncoding("UTF-8");
    var config = new Properties();
    config.setProperty("mail.smtp.auth", String.valueOf(p.username() != null && !p.username().isBlank()));
    config.setProperty("mail.smtp.starttls.enable", String.valueOf("STARTTLS".equalsIgnoreCase(p.security())));
    config.setProperty("mail.smtp.starttls.required", String.valueOf("STARTTLS".equalsIgnoreCase(p.security())));
    config.setProperty("mail.smtp.ssl.enable", String.valueOf("TLS".equalsIgnoreCase(p.security())));
    config.setProperty("mail.smtp.ssl.checkserveridentity", "true");
    for (var key : new String[] {"connectiontimeout", "timeout", "writetimeout"}) config.setProperty("mail.smtp." + key, "5000");
    sender.setJavaMailProperties(config);
    var message = new SimpleMailMessage();
    message.setFrom(p.from()); message.setTo(address); message.setSubject(subject);
    message.setText(text);
    try { sender.send(message); if (monitoring != null) monitoring.mail(true); }
    catch (RuntimeException failure) {
      if (monitoring != null) monitoring.mail(false);
      if (operationsFaults != null) operationsFaults.mail("NOTIFICATION_SEND_FAILED");
      throw failure;
    }
  }
}
