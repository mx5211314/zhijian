package cn.between.safety;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.UserBlock;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.CircleMemberMapper;
import cn.between.persistence.UserBlockMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.TreeSet;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BlockService {

  private final UserBlockMapper blocks;
  private final AppUserMapper users;
  private final CircleMemberMapper members;
  private final AccessPolicy access;

  public BlockService(
    UserBlockMapper blocks,
    AppUserMapper users,
    CircleMemberMapper members,
    AccessPolicy access
  ) {
    this.blocks = blocks;
    this.users = users;
    this.members = members;
    this.access = access;
  }

  public record BlockView(
    Long userId,
    String displayName,
    String avatarColor,
    LocalDateTime createdAt
  ) {}

  public List<BlockView> list(Long userId) {
    return blocks
      .selectList(
        new QueryWrapper<UserBlock>()
          .eq("user_id", userId)
          .orderByDesc("id")
          .last("LIMIT 200")
      )
      .stream()
      .map(block -> {
        var user = users.selectById(block.blockedUserId);
        return new BlockView(
          block.blockedUserId,
          user.displayName,
          user.avatarColor,
          block.createdAt
        );
      })
      .toList();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void add(Long userId, Long targetId) {
    if (userId.equals(targetId)) throw ApiException.bad("不能屏蔽自己");
    for (var id : new TreeSet<>(List.of(userId, targetId))) {
      if (users.lockById(id) == null) throw ApiException.notFound();
    }
    if (
      blocks.selectCount(
        new QueryWrapper<UserBlock>()
          .eq("user_id", userId)
          .eq("blocked_user_id", targetId)
      ) > 0
    ) return;
    var circleIds = access.circleIds(userId);
    if (
      circleIds.isEmpty() ||
      members.selectCount(
        new QueryWrapper<cn.between.domain.CircleMember>()
          .eq("user_id", targetId)
          .in("circle_id", circleIds)
      ) == 0
    ) throw ApiException.notFound();
    if (
      blocks.selectCount(new QueryWrapper<UserBlock>().eq("user_id", userId)) >=
      200
    ) throw ApiException.bad("屏蔽名单最多 200 个账号，请先整理");
    var block = new UserBlock();
    block.userId = userId;
    block.blockedUserId = targetId;
    block.createdAt = LocalDateTime.now(Clock.systemUTC());
    blocks.insert(block);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void remove(Long userId, Long targetId) {
    // 解除只操作本人的关系，目标账号不存在与没有这条关系的结果一致。
    if (users.lockById(userId) == null) throw ApiException.notFound();
    blocks.delete(
      new QueryWrapper<UserBlock>()
        .eq("user_id", userId)
        .eq("blocked_user_id", targetId)
    );
  }
}
