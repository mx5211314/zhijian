package cn.between;

import static org.assertj.core.api.Assertions.*;
import cn.between.auth.Totp;
import org.junit.jupiter.api.Test;

class TotpTest {
  @Test void matchesRfc6238Sha1VectorsAtSixDigits() {
    String secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    long[] times = {59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000L};
    String[] expected = {"287082", "081804", "050471", "005924", "279037", "353130"};
    for (int i = 0; i < times.length; i++) assertThat(Totp.code(secret, times[i] / 30)).isEqualTo(expected[i]);
  }
  @Test void limitsClockSkewAndRejectsReplays() {
    String secret = Totp.secret(); long now = 6000;
    assertThat(secret).matches("[A-Z2-7]{32}");
    assertThat(Totp.match(secret, Totp.code(secret, now / 30), -1, now)).isEqualTo(now / 30);
    assertThat(Totp.match(secret, Totp.code(secret, now / 30), now / 30, now)).isEqualTo(-1);
    assertThat(Totp.match(secret, Totp.code(secret, now / 30 - 2), -1, now)).isEqualTo(-1);
    assertThat(Totp.match(secret, "12345a", -1, now)).isEqualTo(-1);
  }
}
