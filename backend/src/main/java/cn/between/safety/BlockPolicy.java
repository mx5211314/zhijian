package cn.between.safety;

import cn.between.persistence.UserBlockMapper;
import java.util.List;
import org.springframework.stereotype.Service;

/** 双向屏蔽只影响内容和互动可见性，不改变圈子成员关系。 */
@Service
public class BlockPolicy {

  private final UserBlockMapper blocks;

  public BlockPolicy(UserBlockMapper blocks) {
    this.blocks = blocks;
  }

  public List<Long> excludedUsers(Long userId) {
    return blocks.excludedUsers(userId);
  }

  public boolean visible(Long viewerId, Long authorId) {
    return (
      viewerId.equals(authorId) || !excludedUsers(viewerId).contains(authorId)
    );
  }

  /** 参数只来自已认证的 Long 主键，不接收客户端文本。 */
  public String excludedSql(Long userId) {
    long id = userId.longValue();
    return (
      "SELECT blocked_user_id FROM user_block WHERE user_id=" +
      id +
      " UNION SELECT user_id FROM user_block WHERE blocked_user_id=" +
      id
    );
  }
}
