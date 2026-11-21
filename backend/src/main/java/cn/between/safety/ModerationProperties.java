package cn.between.safety;

import java.util.LinkedHashSet;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 审核资格只由服务端环境变量授予，默认没有审核员。 */
@ConfigurationProperties(prefix = "between.moderation")
public class ModerationProperties {

  private Set<Long> reviewerIds = Set.of();

  public void setReviewerIds(String value) {
    if (value == null || value.isBlank()) {
      reviewerIds = Set.of();
      return;
    }
    var parsed = new LinkedHashSet<Long>();
    for (var item : value.split(",", -1)) {
      var id = item.strip();
      if (!id.matches("[1-9][0-9]{0,17}")) {
        throw new IllegalArgumentException(
          "BETWEEN_MODERATOR_IDS 只能包含正整数用户 ID"
        );
      }
      parsed.add(Long.valueOf(id));
    }
    reviewerIds = Set.copyOf(parsed);
  }

  public boolean permits(Long userId) {
    return userId != null && reviewerIds.contains(userId);
  }

  public Set<Long> configuredReviewerIds() {
    return reviewerIds;
  }
}
