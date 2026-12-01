package cn.between.auth;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 6238：30 秒、6 位、HMAC-SHA1，配置密钥采用无填充 Base32。 */
public final class Totp {
  private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  private Totp() {}
  public static String secret() {
    byte[] bytes = new byte[20]; new SecureRandom().nextBytes(bytes);
    StringBuilder result = new StringBuilder(); int buffer = 0, bits = 0;
    for (byte value : bytes) {
      buffer = (buffer << 8) | (value & 255); bits += 8;
      while (bits >= 5) { bits -= 5; result.append(ALPHABET.charAt((buffer >> bits) & 31)); }
    }
    return result.toString();
  }
  public static String code(String secret, long step) {
    try {
      byte[] decoded = new byte[secret.length() * 5 / 8]; int buffer = 0, bits = 0, index = 0;
      for (char value : secret.toCharArray()) {
        int digit = ALPHABET.indexOf(value); if (digit < 0) throw new IllegalArgumentException("Base32 密钥格式错误");
        buffer = (buffer << 5) | digit; bits += 5;
        if (bits >= 8) { bits -= 8; decoded[index++] = (byte) (buffer >> bits); }
      }
      var mac = Mac.getInstance("HmacSHA1"); mac.init(new SecretKeySpec(decoded, "HmacSHA1"));
      byte[] digest = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array()); int offset = digest[digest.length - 1] & 15;
      int binary = ByteBuffer.wrap(digest, offset, 4).getInt() & 0x7fffffff;
      return String.format(Locale.ROOT, "%06d", binary % 1_000_000);
    } catch (GeneralSecurityException error) { throw new IllegalStateException(error); }
  }
  public static long match(String secret, String code, long lastStep, long epochSeconds) {
    if (code == null || !code.matches("[0-9]{6}")) return -1;
    long now = epochSeconds / 30;
    for (long step : new long[]{now, now - 1, now + 1}) {
      if (step > lastStep && MessageDigest.isEqual(code(secret, step).getBytes(StandardCharsets.US_ASCII), code.getBytes(StandardCharsets.US_ASCII))) return step;
    }
    return -1;
  }
}
