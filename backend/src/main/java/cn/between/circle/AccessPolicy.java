package cn.between.circle;

import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class AccessPolicy {

  private final CircleMemberMapper members;
  private final CircleMapper circles;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final BlockPolicy blocks;

  public AccessPolicy(
    CircleMemberMapper members,
    CircleMapper circles,
    PostMapper posts,
    ContributionMapper contributions,
    BlockPolicy blocks
  ) {
    this.members = members;
    this.circles = circles;
    this.posts = posts;
    this.contributions = contributions;
    this.blocks = blocks;
  }

  public boolean canReadAvatar(Long ownerId, Long viewerId) {
    if (viewerId == null) return false;
    if (ownerId.equals(viewerId)) return true;
    if (!blocks.visible(viewerId, ownerId)) return false;
    return circleIds(viewerId)
      .stream()
      .anyMatch(id -> circles.selectById(id) != null && isMember(id, ownerId));
  }

  public cn.between.common.Views.UserView userView(
    AppUser user,
    Long viewerId
  ) {
    return cn.between.common.Views.user(user, canReadAvatar(user.id, viewerId));
  }

  public List<Long> circleIds(Long userId) {
    return members
      .selectList(new QueryWrapper<CircleMember>().eq("user_id", userId))
      .stream()
      .map(m -> m.circleId)
      .toList();
  }

  public boolean isMember(Long circleId, Long userId) {
    return (
      circleId != null &&
      members.selectCount(
        new QueryWrapper<CircleMember>()
          .eq("circle_id", circleId)
          .eq("user_id", userId)
      ) > 0
    );
  }

  public Circle requireCircle(Long id, Long userId) {
    var circle = circles.selectById(id);
    if (circle == null || !isMember(id, userId)) throw ApiException.notFound();
    return circle;
  }

  public Circle requireOwner(Long id, Long userId) {
    var circle = requireCircle(id, userId);
    if (!circle.ownerId.equals(userId)) throw ApiException.forbidden();
    return circle;
  }

  /** 圈主或管理员可以管理圈子设置和普通成员，但仍受具体操作规则约束。 */
  public Circle requireManager(Long id, Long userId) {
    var circle = requireCircle(id, userId);
    var role = members.selectOne(
      new QueryWrapper<CircleMember>().eq("circle_id", id).eq("user_id", userId)
    );
    if (
      role == null || !("OWNER".equals(role.role) || "ADMIN".equals(role.role))
    ) throw ApiException.forbidden();
    return circle;
  }

  public boolean isManager(Long circleId, Long userId) {
    if (circleId == null) return false;
    return members.selectCount(new QueryWrapper<CircleMember>()
      .eq("circle_id", circleId).eq("user_id", userId)
      .in("role", List.of("OWNER", "ADMIN"))) > 0;
  }

  /** 圈内写入与归档共用圈子行锁，等到锁后重新核对成员身份和当前状态。 */
  public Circle requireActive(Long id, Long userId) {
    var circle = circles.lockById(id);
    if (circle == null || !isMember(id, userId)) throw ApiException.notFound();
    if (!"ACTIVE".equals(circle.status)) throw ApiException.bad(
      "这个圈子已经归档，恢复后才能继续操作"
    );
    return circle;
  }

  public boolean canRead(Post post, Long userId) {
    return (
      inOriginalScope(post, userId) &&
      !Boolean.TRUE.equals(post.deleted) &&
      !Boolean.TRUE.equals(post.moderationHidden) &&
      blocks.visible(userId, post.authorId)
    );
  }

  /** 内容删除与审核处置仍以原隐私范围鉴权，不以屏蔽或隐藏扩权。 */
  public boolean inOriginalScope(Post post, Long userId) {
    if (post == null) return false;
    return "SELF".equals(post.visibility)
      ? post.authorId.equals(userId)
      : "CIRCLE".equals(post.visibility) && isMember(post.circleId, userId);
  }

  public Post requirePost(Long id, Long userId) {
    var post = posts.selectById(id);
    if (!canRead(post, userId)) throw ApiException.notFound();
    return post;
  }

  public Post requirePostForRemoval(Long id, Long userId) {
    var post = posts.selectById(id);
    if (!inOriginalScope(post, userId)) throw ApiException.notFound();
    return post;
  }

  public void requireContribution(Long id, Long postId, Long userId) {
    var contribution = contributions.selectById(id);
    if (
      contribution == null ||
      Boolean.TRUE.equals(contribution.deleted) ||
      !postId.equals(contribution.postId) ||
      Boolean.TRUE.equals(contribution.moderationHidden) ||
      !blocks.visible(userId, contribution.authorId)
    ) throw ApiException.notFound();
  }

  /** 写入和读取分开鉴权，归档只保留浏览和个人收藏等能力。 */
  public Post requireWritablePost(Long id, Long userId) {
    var snapshot = requirePost(id, userId);
    if (snapshot.circleId != null) requireActive(snapshot.circleId, userId);
    // 等待圈子锁期间可能发生审核隐藏，拿锁后必须重新读取当前内容。
    var post = posts.lockById(id);
    if (!canRead(post, userId)) throw ApiException.notFound();
    return post;
  }

  public boolean canDelete(Post post, Long userId) {
    if (post.authorId.equals(userId)) return true;
    var circle =
      post.circleId == null ? null : circles.selectById(post.circleId);
    return circle != null && circle.ownerId.equals(userId);
  }
}
