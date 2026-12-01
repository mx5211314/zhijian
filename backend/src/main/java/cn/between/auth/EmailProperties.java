package cn.between.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "between.email")
public record EmailProperties(
  boolean enabled,
  String host,
  Integer port,
  String username,
  String password,
  String from,
  String security
) {
  @Override
  public String toString() {
    return "EmailProperties[enabled=" + enabled + ", credentials=<redacted>]";
  }
}
