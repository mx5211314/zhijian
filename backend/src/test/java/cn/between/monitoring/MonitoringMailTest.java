package cn.between.monitoring;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import cn.between.auth.EmailProperties;
import cn.between.auth.VerificationMailer;
import cn.between.notification.NotificationMailSender;
import java.time.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.test.util.ReflectionTestUtils;

/** 只使用 SMTP 替身，不向真实邮箱投递。 */
class MonitoringMailTest {

  EmailProperties enabled() {
    return new EmailProperties(
      true,
      "127.0.0.1",
      1026,
      "",
      "",
      "test@example.test",
      "NONE"
    );
  }

  @Test
  void notificationSmtpSuccessAndFailureAreEachCountedOnce() {
    var metrics = new MonitoringMetrics();
    var settings = mock(VerificationMailer.class);
    when(settings.currentSettings()).thenReturn(enabled());
    var sender = new NotificationMailSender(settings);
    ReflectionTestUtils.setField(sender, "monitoring", metrics);
    try (var constructed = mockConstruction(JavaMailSenderImpl.class)) {
      sender.send("recipient@example.test", 2);
      assertThat(metrics.snapshot().mail().total()).isEqualTo(1);
      assertThat(metrics.snapshot().mail().failed()).isZero();
      verify(constructed.constructed().getFirst()).send(
        any(SimpleMailMessage.class)
      );
    }
    try (
      var ignored = mockConstruction(
        JavaMailSenderImpl.class,
        (smtp, context) ->
          doThrow(new MailSendException("模拟 SMTP 拒绝"))
            .when(smtp)
            .send(any(SimpleMailMessage.class))
      )
    ) {
      assertThatThrownBy(() ->
        sender.send("recipient@example.test", 2)
      ).isInstanceOf(MailSendException.class);
    }
    assertThat(metrics.snapshot().mail().total()).isEqualTo(2);
    assertThat(metrics.snapshot().mail().failureRate()).isEqualTo(.5);
  }

  @Test
  void verificationCountsActualAsyncResultButNotExpiredOrUnmatchedRecipient()
    throws Exception {
    var metrics = new MonitoringMetrics();
    var sent = new CountDownLatch(2);
    try (
      var constructed = mockConstruction(
        JavaMailSenderImpl.class,
        (smtp, context) -> {
          doAnswer(call -> {
            sent.countDown();
            if (sent.getCount() == 0) throw new MailSendException(
              "模拟 SMTP 拒绝"
            );
            return null;
          })
            .when(smtp)
            .send(any(SimpleMailMessage.class));
        }
      )
    ) {
      var mailer = new VerificationMailer(enabled());
      ReflectionTestUtils.setField(mailer, "monitoring", metrics);
      try {
        var future = LocalDateTime.now(Clock.systemUTC()).plusMinutes(10);
        mailer.queue(null, "123456", "BIND", future);
        mailer.queue(
          "recipient@example.test",
          "123456",
          "BIND",
          future.minusHours(1)
        );
        mailer.queue("recipient@example.test", "123456", "BIND", future);
        mailer.queue("recipient@example.test", "123456", "RECOVER", future);
        assertThat(sent.await(5, TimeUnit.SECONDS)).isTrue();
        var executor = (ThreadPoolExecutor) ReflectionTestUtils.getField(
          mailer,
          "executor"
        );
        executor.submit(() -> {}).get(5, TimeUnit.SECONDS);
        assertThat(metrics.snapshot().mail().total()).isEqualTo(2);
        assertThat(metrics.snapshot().mail().failed()).isEqualTo(1);
        verify(constructed.constructed().getFirst(), times(2)).send(
          any(SimpleMailMessage.class)
        );
      } finally {
        mailer.close();
      }
    }
  }

  @Test
  void disabledAndUnmatchedRejectionDoNotInflateFailureDenominator() {
    var metrics = new MonitoringMetrics();
    try (var ignored = mockConstruction(JavaMailSenderImpl.class)) {
      var mailer = new VerificationMailer(enabled());
      ReflectionTestUtils.setField(mailer, "monitoring", metrics);
      mailer.close();
      var future = LocalDateTime.now(Clock.systemUTC()).plusMinutes(10);
      mailer.queue(null, "123456", "BIND", future);
      assertThat(metrics.snapshot().mail().total()).isZero();
      mailer.queue("recipient@example.test", "123456", "BIND", future);
      assertThat(metrics.snapshot().mail().failureRate()).isEqualTo(1);
      mailer.configure(
        new EmailProperties(false, null, null, null, null, null, null)
      );
      mailer.queue("recipient@example.test", "123456", "BIND", future);
      assertThat(metrics.snapshot().mail().total()).isEqualTo(1);
    }
  }
}
