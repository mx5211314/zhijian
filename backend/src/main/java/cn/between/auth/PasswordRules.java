package cn.between.auth;

import cn.between.common.ApiException;
import java.nio.charset.StandardCharsets;

/** BCrypt 只处理前 72 字节，必须先拒绝过长输入，不能静默截断密码。 */
public final class PasswordRules {

  private PasswordRules() {}

  public static void validate(String password, String confirmation) {
    if (
      password == null || password.length() < 8 || password.length() > 60
    ) throw ApiException.bad("密码需为 8—60 个字符");
    if (
      password.getBytes(StandardCharsets.UTF_8).length > 72
    ) throw ApiException.bad("密码 UTF-8 长度不能超过 72 字节");
    if (!password.equals(confirmation)) throw ApiException.bad(
      "两次输入的密码不一致"
    );
  }
}
