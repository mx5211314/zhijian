package cn.between.circle;

import cn.between.common.ApiException;
import cn.between.common.Views.CircleView;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CircleOrganizationService {
  private final CircleService service;
  private final CircleMapper circles;
  private final CircleMemberMapper members;
  private final AccessPolicy access;
  private final CircleOrganizationMapper organization;

  public CircleOrganizationService(CircleService service, CircleMapper circles,
      CircleMemberMapper members, AccessPolicy access,
      CircleOrganizationMapper organization) {
    this.service = service; this.circles = circles; this.members = members;
    this.access = access; this.organization = organization;
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public List<CircleView> save(Long userId, List<Long> ids, List<Long> pinnedIds) {
    if (ids == null || pinnedIds == null || ids.size() > 50 || pinnedIds.size() > 50
        || ids.stream().anyMatch(Objects::isNull) || pinnedIds.stream().anyMatch(Objects::isNull)
        || new HashSet<>(ids).size() != ids.size() || new HashSet<>(pinnedIds).size() != pinnedIds.size()
        || !ids.containsAll(pinnedIds)) throw ApiException.bad("圈子顺序不正确，请重新加载后再试");
    // 同一批圈子的保存串行化；圈子升序加锁后再写成员关系，与归档保持一致。
    var currentIds = access.circleIds(userId).stream().sorted().toList();
    var activeIds = new HashSet<Long>();
    for (var id : currentIds) {
      var circle = circles.lockById(id);
      if (circle != null && access.isMember(id, userId) && "ACTIVE".equals(circle.status)) activeIds.add(id);
    }
    if (!new HashSet<>(currentIds).equals(new HashSet<>(access.circleIds(userId)))) {
      throw ApiException.bad("圈子列表已变化，请重新加载后再整理");
    }
    if (!activeIds.equals(new HashSet<>(ids))) throw ApiException.bad("圈子列表已变化，请重新加载后再整理");
    var pinned = new HashSet<>(pinnedIds);
    for (int index = 0; index < ids.size(); index++) {
      members.update(null, new UpdateWrapper<CircleMember>().eq("circle_id", ids.get(index))
        .eq("user_id", userId).set("sort_order", index + 1).set("pinned", pinned.contains(ids.get(index))));
    }
    return service.list(userId);
  }

  @Transactional
  public CircleView snooze(Long id, Long userId) {
    access.requireActive(id, userId);
    members.update(null, new UpdateWrapper<CircleMember>().eq("circle_id", id).eq("user_id", userId)
      .set("inactivity_snoozed_until", LocalDateTime.now(Clock.systemUTC()).plusDays(30)));
    return service.detail(id, userId);
  }

  public record ArchiveImpact(Long circleId, long memberCount, long postCount, long photoCount,
      long activeInviteCount, long pendingRequestCount, long publicLinkCount) {}

  @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
  public ArchiveImpact impact(Long id, Long userId) {
    var circle = access.requireOwner(id, userId);
    if (!"ACTIVE".equals(circle.status)) throw ApiException.bad("圈子已经归档，请重新加载");
    return new ArchiveImpact(id, members.selectCount(new QueryWrapper<CircleMember>().eq("circle_id", id)),
      organization.visiblePostCount(id, userId), organization.visiblePhotoCount(id, userId),
      organization.activeInviteCount(id, LocalDateTime.now(Clock.systemUTC())),
      organization.pendingRequestCount(id), organization.publicLinkCount(id));
  }
}
