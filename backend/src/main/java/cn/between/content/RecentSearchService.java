package cn.between.content;

import cn.between.common.ApiException;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.RecentSearchMapper;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RecentSearchService {
  private final RecentSearchMapper searches;
  private final AppUserMapper users;

  public RecentSearchService(RecentSearchMapper searches, AppUserMapper users) {
    this.searches = searches;
    this.users = users;
  }

  public List<String> list(Long userId) {
    return searches.recent(userId);
  }

  @Transactional
  public List<String> remember(Long userId, String value) {
    var keyword = keyword(value);
    users.lockById(userId);
    // 删除后重新插入，主键同时提供并发安全且不依赖时钟精度的使用顺序。
    searches.forget(userId, keyword);
    searches.insert(userId, keyword);
    searches.trim(userId);
    return list(userId);
  }

  @Transactional
  public List<String> forget(Long userId, String value) {
    var keyword = value == null ? null : keyword(value);
    users.lockById(userId);
    if (keyword == null) searches.clear(userId);
    else searches.forget(userId, keyword);
    return list(userId);
  }

  private String keyword(String value) {
    var keyword = value == null ? "" : value.strip();
    if (keyword.isBlank() || keyword.length() > 100) throw ApiException.bad("搜索词为 1–100 个字符");
    return keyword;
  }
}
