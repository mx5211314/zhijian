package cn.between.admin;

import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import org.springframework.stereotype.Service;

@Service
public class AdminPolicy {

  private final AdminProperties properties;
  private final AppUserMapper users;

  public AdminPolicy(AdminProperties properties, AppUserMapper users) {
    this.properties = properties;
    this.users = users;
  }

  public boolean canManage(Long id) {
    return properties.permits(id) && users.selectById(id) != null;
  }

  public void require(Long id) {
    if (!canManage(id)) throw ApiException.forbidden();
  }

  public AppUser requireLocked(Long id) {
    if (!properties.permits(id)) throw ApiException.forbidden();
    var row = users.lockById(id);
    if (row == null || !properties.permits(id)) throw ApiException.forbidden();
    return row;
  }
}
