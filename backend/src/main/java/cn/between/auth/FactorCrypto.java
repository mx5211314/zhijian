package cn.between.auth;

import cn.between.common.ApiException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** 验证器密钥静态加密；生产密钥由环境注入，本地开发密钥独立保存。 */
@Component
public class FactorCrypto {
  private final byte[] key;
  private final SecureRandom random = new SecureRandom();
  public FactorCrypto(Environment env) {
    try {
      String configured = env.getProperty("BETWEEN_SECURITY_ENCRYPTION_KEY", "");
      if (!configured.isBlank()) key = Base64.getDecoder().decode(configured);
      else if (Arrays.stream(env.getActiveProfiles()).anyMatch(p -> p.equals("test"))) {
        key = new byte[32]; random.nextBytes(key);
      } else if (Boolean.parseBoolean(env.getProperty("between.demo", "false"))) {
        Path file = Path.of(env.getProperty("between.security.key-file", "./data/security/totp.key"));
        Files.createDirectories(file.toAbsolutePath().getParent());
        if (!Files.exists(file)) {
          byte[] generated = new byte[32]; random.nextBytes(generated);
          try { Files.writeString(file, Base64.getEncoder().encodeToString(generated), StandardOpenOption.CREATE_NEW); }
          catch (FileAlreadyExistsException concurrentStart) { /* 读取先启动进程生成的密钥。 */ }
        }
        key = Base64.getDecoder().decode(Files.readString(file).strip());
      } else key = null;
      if (key != null && key.length != 32) throw new IllegalArgumentException("BETWEEN_SECURITY_ENCRYPTION_KEY 必须是 Base64 编码的 32 字节密钥");
    } catch (Exception error) { throw new IllegalStateException("账号安全加密密钥初始化失败，请检查密钥配置和目录权限", error); }
  }
  public boolean available() { return key != null; }
  public String encrypt(Long userId, String secret) {
    requireKey();
    try {
      byte[] nonce = new byte[12]; random.nextBytes(nonce);
      Cipher cipher = cipher(Cipher.ENCRYPT_MODE, userId, nonce);
      byte[] encrypted = cipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
      return Base64.getEncoder().encodeToString(ByteBuffer.allocate(nonce.length + encrypted.length).put(nonce).put(encrypted).array());
    } catch (GeneralSecurityException error) { throw new IllegalStateException("验证器密钥加密失败", error); }
  }
  public String decrypt(Long userId, String value) {
    requireKey();
    try {
      byte[] bytes = Base64.getDecoder().decode(value);
      return new String(cipher(Cipher.DECRYPT_MODE, userId, Arrays.copyOf(bytes, 12)).doFinal(Arrays.copyOfRange(bytes, 12, bytes.length)), StandardCharsets.UTF_8);
    } catch (GeneralSecurityException | IllegalArgumentException error) { throw new IllegalStateException("验证器密钥无法读取，请检查安全密钥配置", error); }
  }
  private Cipher cipher(int mode, Long userId, byte[] nonce) throws GeneralSecurityException {
    var cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
    cipher.updateAAD(("between:totp:" + userId).getBytes(StandardCharsets.UTF_8));
    return cipher;
  }
  private void requireKey() { if (key == null) throw ApiException.bad("验证器暂未开放，请由站点管理员配置安全加密密钥"); }
  static String token() { byte[] bytes = new byte[32]; new SecureRandom().nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
  static String hash(String value) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
    catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
  }
}
