package cn.between.notification;

import cn.between.common.ApiException;
import java.util.List;

/** 展示分类独立于事件类型，回复和评论在同一分类中分页。 */
public enum NotificationCategory {
  COMMENTS("comments", List.of("COMMENT", "REPLY")),
  MENTIONS("mentions", List.of("MENTION")),
  CONTRIBUTIONS("contributions", List.of("CONTRIBUTION"));

  private final String value;
  private final List<String> kinds;

  NotificationCategory(String value, List<String> kinds) {
    this.value = value;
    this.kinds = kinds;
  }

  public List<String> kinds() { return kinds; }

  public static NotificationCategory parse(String value) {
    if (value == null) return null;
    for (var category : values()) if (category.value.equals(value)) return category;
    throw ApiException.bad("请选择有效的通知分类");
  }
}
