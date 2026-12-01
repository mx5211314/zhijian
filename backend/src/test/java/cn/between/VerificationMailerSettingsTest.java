package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.auth.EmailProperties;
import cn.between.auth.VerificationMailer;
import org.junit.jupiter.api.Test;

class VerificationMailerSettingsTest {

  @Test
  void disabledDoesNotRequireCredentials() {
    var mailer = new VerificationMailer(
      new EmailProperties(false, null, 0, null, null, null, null)
    );
    try {
      assertThat(mailer.enabled()).isFalse();
    } finally {
      mailer.close();
    }
    var empty = new VerificationMailer(
      new EmailProperties(false, "", null, "", "", "", "")
    );
    try {
      assertThat(empty.enabled()).isFalse();
    } finally {
      empty.close();
    }
  }

  @Test
  void remoteUnencryptedSmtpOrMissingCredentialsIsRejected() {
    assertThatThrownBy(() ->
      new VerificationMailer(
        new EmailProperties(
          true,
          "smtp.example.test",
          25,
          "owner",
          "password",
          "owner@example.test",
          "NONE"
        )
      )
    ).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() ->
      new VerificationMailer(
        new EmailProperties(
          true,
          "smtp.example.test",
          587,
          "",
          "",
          "owner@example.test",
          "STARTTLS"
        )
      )
    ).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void plaintextOnlyAllowedForLocalTestInboxAndHeaderInjectionRejected() {
    var mailer = new VerificationMailer(
      new EmailProperties(
        true,
        "127.0.0.1",
        1026,
        "",
        "",
        "test@example.test",
        "NONE"
      )
    );
    try {
      assertThat(mailer.enabled()).isTrue();
    } finally {
      mailer.close();
    }
    assertThatThrownBy(() ->
      new VerificationMailer(
        new EmailProperties(
          true,
          "127.0.0.1",
          1026,
          "",
          "",
          "test@example.test\r\nBcc: victim",
          "NONE"
        )
      )
    ).isInstanceOf(IllegalStateException.class);
  }
}
