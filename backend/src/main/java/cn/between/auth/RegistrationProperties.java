package cn.between.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 账号注册与圈子邀请分开：创建账号本身不会授予任何圈子权限。 */
@ConfigurationProperties(prefix = "between.registration")
public record RegistrationProperties(Mode mode) {
  public enum Mode {
    OPEN,
    INVITE_ONLY,
  }

  public RegistrationProperties {
    if (mode == null) mode = Mode.OPEN;
  }

  public boolean requiresInvitation() {
    return mode == Mode.INVITE_ONLY;
  }
}
