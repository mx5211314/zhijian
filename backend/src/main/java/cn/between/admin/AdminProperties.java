package cn.between.admin;

import java.util.*;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "between.admin")
public class AdminProperties {

  private volatile Set<Long> ids = Set.of();
  private String mailConfigFile = "";

  public void setIds(String value) {
    if (value == null || value.isBlank()) {
      ids = Set.of();
      return;
    }
    var parsed = new HashSet<Long>();
    for (var part : value.split(",", -1)) {
      if (
        !part.strip().matches("[1-9][0-9]{0,17}")
      ) throw new IllegalArgumentException(
        "BETWEEN_ADMIN_IDS 只能包含正整数用户 ID"
      );
      parsed.add(Long.valueOf(part.strip()));
    }
    ids = Set.copyOf(parsed);
  }

  public boolean permits(Long userId) {
    return userId != null && ids.contains(userId);
  }

  public String getMailConfigFile() {
    return mailConfigFile;
  }

  public void setMailConfigFile(String value) {
    mailConfigFile = value == null ? "" : value;
  }
}
