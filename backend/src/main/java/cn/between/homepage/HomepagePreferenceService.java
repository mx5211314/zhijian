package cn.between.homepage;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.HomepagePreference;
import cn.between.persistence.HomepagePreferenceMapper;
import cn.between.persistence.AppUserMapper;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

@Service
public class HomepagePreferenceService {
  private static final List<String> KINDS = List.of("ALL", "NOTE", "MEMORY", "PHOTOS");
  private static final List<String> DENSITIES = List.of("COMPACT", "LARGE");

  private final HomepagePreferenceMapper preferences;
  private final AccessPolicy access;
  private final AppUserMapper users;

  public HomepagePreferenceService(HomepagePreferenceMapper preferences, AccessPolicy access, AppUserMapper users) {
    this.preferences = preferences;
    this.access = access;
    this.users = users;
  }

  public HomepageContracts.Preferences get(Long userId) {
    var stored = preferences.selectById(userId);
    return stored == null
      ? new HomepageContracts.Preferences(List.of(), null, "ALL", "COMPACT")
      : contract(stored);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public HomepageContracts.Preferences update(Long userId, HomepageContracts.UpdatePreferences input) {
    if (input.kind() == null || input.density() == null || !KINDS.contains(input.kind()) || !DENSITIES.contains(input.density())) {
      throw ApiException.bad("首页筛选或阅读密度无效");
    }
    var favorites = input.favoriteCircleIds() == null ? List.<Long>of() : input.favoriteCircleIds();
    if (favorites.size() > 100 || favorites.stream().anyMatch(java.util.Objects::isNull)) {
      throw ApiException.bad("常用圈子最多 100 个，且不能包含空值");
    }
    if (favorites.size() != favorites.stream().distinct().count()) {
      throw ApiException.bad("常用圈子不能重复");
    }
    users.lockById(userId);
    for (var circleId : favorites) access.requireCircle(circleId, userId);
    if (input.circleId() != null) access.requireCircle(input.circleId(), userId);

    var row = new HomepagePreference();
    row.userId = userId;
    row.favoriteCircleIds = favorites.isEmpty()
      ? ""
      : "," + String.join(",", favorites.stream().map(String::valueOf).toList()) + ",";
    row.circleId = input.circleId();
    row.kind = input.kind();
    row.density = input.density();
    row.updatedAt = LocalDateTime.now(java.time.Clock.systemUTC());
    if (preferences.selectById(userId) == null) preferences.insert(row);
    else preferences.updateById(row);
    return contract(row);
  }

  private HomepageContracts.Preferences contract(HomepagePreference row) {
    var favorites = new ArrayList<Long>();
    if (row.favoriteCircleIds != null && !row.favoriteCircleIds.isBlank()) {
      for (var value : row.favoriteCircleIds.split(",")) {
        if (value.isBlank()) continue;
        try {
          long circleId = Long.parseLong(value);
          if (access.isMember(circleId, row.userId)) favorites.add(circleId);
        } catch (NumberFormatException ignored) {
          // 忽略损坏的旧偏好，不影响圈子或首页动态访问。
        }
      }
    }
    return new HomepageContracts.Preferences(
      List.copyOf(favorites),
      row.circleId != null && access.isMember(row.circleId, row.userId) ? row.circleId : null,
      row.kind,
      row.density
    );
  }
}
