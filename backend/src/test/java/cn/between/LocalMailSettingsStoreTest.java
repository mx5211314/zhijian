package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.admin.*;
import cn.between.auth.EmailProperties;
import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;

class LocalMailSettingsStoreTest {

  @TempDir
  Path directory;

  @Test
  void writesOnlyConfiguredIgnoredFileAndRejectsInjectionWithoutChangingOriginal()
    throws Exception {
    var settings = new AdminProperties();
    settings.setMailConfigFile(directory.resolve(".env.mail.local").toString());
    var store = new LocalMailSettingsStore(settings);
    store.save(
      new EmailProperties(
        true,
        "smtp.example.test",
        465,
        "sender@example.test",
        "authorization-only",
        "sender@example.test",
        "TLS"
      )
    );
    var first = Files.readString(directory.resolve(".env.mail.local"));
    assertThat(first).contains(
      "EMAIL_ENABLED=true",
      "SMTP_PASSWORD=authorization-only"
    );
    assertThatThrownBy(() ->
      store.save(
        new EmailProperties(
          true,
          "smtp.example.test",
          465,
          "sender@example.test",
          "code\nBETWEEN_ADMIN_IDS=2",
          "sender@example.test",
          "TLS"
        )
      )
    ).hasMessageContaining("不接受换行");
    assertThat(
      Files.readString(directory.resolve(".env.mail.local"))
    ).isEqualTo(first);
    assertThat(Files.list(directory)).hasSize(1);
  }

  @Test
  void missingOrWrongConfigTargetCannotBeWritten() {
    var settings = new AdminProperties();
    var store = new LocalMailSettingsStore(settings);
    assertThat(store.writable()).isFalse();
    settings.setMailConfigFile(
      directory.resolve("other.properties").toString()
    );
    assertThat(store.writable()).isFalse();
    assertThatThrownBy(() ->
      store.save(new EmailProperties(false, "", 587, "", "", "", "TLS"))
    ).isInstanceOf(java.io.IOException.class);
  }
}
