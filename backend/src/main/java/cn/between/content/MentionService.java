package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.MentionView;
import cn.between.common.Views.MemberView;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class MentionService {
  private final ContentMentionMapper mentions;
  private final AppUserMapper users;
  private final NotificationEntryMapper notifications;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final CircleMemberMapper members;

  public MentionService(ContentMentionMapper mentions, AppUserMapper users,
      NotificationEntryMapper notifications, AccessPolicy access, BlockPolicy blocks, CircleMemberMapper members) {
    this.mentions = mentions; this.users = users; this.notifications = notifications;
    this.access = access; this.blocks = blocks;
    this.members = members;
  }

  public List<MemberView> available(Long circleId, Long userId) {
    access.requireCircle(circleId, userId);
    return members.selectList(new QueryWrapper<CircleMember>().eq("circle_id", circleId).orderByAsc("id")).stream()
      .filter(m -> !m.userId.equals(userId) && blocks.visible(userId, m.userId))
      .map(m -> new MemberView(access.userView(users.selectById(m.userId), userId), m.role,
        m.joinedAt == null ? null : m.joinedAt.atOffset(ZoneOffset.UTC))).toList();
  }

  public List<MentionView> selected(Long circleId, List<Long> ids, Long userId) {
    if (circleId == null || !access.isMember(circleId, userId)) return List.of();
    return ids.stream().filter(id -> access.isMember(circleId, id) && blocks.visible(userId, id))
      .map(users::selectById).filter(Objects::nonNull).map(u -> new MentionView(u.id, u.displayName)).toList();
  }

  public List<Long> validate(Long circleId, Long actorId, List<Long> requested) {
    if (requested == null) return List.of();
    if (requested.size() > 20 || requested.stream().anyMatch(id -> id == null || id < 1))
      throw ApiException.bad("最多选择 20 位有效圈友");
    var ids = new LinkedHashSet<>(requested);
    if (!ids.isEmpty() && circleId == null) throw ApiException.bad("仅圈内记录可以提及圈友");
    for (var id : ids) {
      if (!access.isMember(circleId, id) || !blocks.visible(actorId, id))
        throw ApiException.bad("所选圈友已不可用，请重新选择");
    }
    return List.copyOf(ids);
  }

  public List<MentionView> view(Post post, String type, Long activityId, Long viewerId) {
    return mentions.selectList(query(post.id, type, activityId).orderByAsc("id")).stream()
      .filter(m -> access.isMember(post.circleId, m.userId) && blocks.visible(viewerId, m.userId))
      .map(m -> users.selectById(m.userId)).filter(Objects::nonNull)
      .map(u -> new MentionView(u.id, u.displayName)).toList();
  }

  private QueryWrapper<ContentMention> query(Long postId, String type, Long activityId) {
    return new QueryWrapper<ContentMention>().eq("post_id", postId)
      .eq("target_type", type).eq("activity_id", activityId);
  }

  /** 新增选择才提醒；删除选择同时撤回旧提及通知。调用方持有圈子与记录锁。 */
  public List<Long> replace(Post post, String type, Long activityId, Long actorId, List<Long> requested) {
    if (requested == null) return List.of();
    var ids = validate(post.circleId, actorId, requested);
    var previous = mentions.selectList(query(post.id, type, activityId)).stream()
      .map(m -> m.userId).collect(java.util.stream.Collectors.toSet());
    var removed = new HashSet<>(previous); removed.removeAll(ids);
    if (!removed.isEmpty()) {
      mentions.delete(query(post.id, type, activityId).in("user_id", removed));
      notifications.delete(new QueryWrapper<NotificationEntry>().eq("post_id", post.id)
        .eq("target_type", type).eq("activity_id", activityId).eq("kind", "MENTION").in("user_id", removed));
    }
    var added = ids.stream().filter(id -> !previous.contains(id)).toList();
    for (var id : added) {
      var mention = new ContentMention(); mention.postId = post.id; mention.targetType = type;
      mention.activityId = activityId; mention.userId = id; mentions.insert(mention);
    }
    return added;
  }

  public void remove(Long postId, String type, Long activityId) {
    mentions.delete(query(postId, type, activityId));
  }

  /** 同一动作每位接收者只收到一条，回复优先于提及与普通互动。 */
  public void notify(Post post, String type, Long activityId, Long actorId, String body,
      List<Long> added, Long replyAuthorId, boolean creation) {
    var recipients = new LinkedHashMap<Long, String>();
    if (creation && !"POST".equals(type)) recipients.put(post.authorId, type);
    for (var id : added) recipients.put(id, "MENTION");
    if (creation && replyAuthorId != null) recipients.put(replyAuthorId, "REPLY");
    for (var item : recipients.entrySet()) {
      Long id = item.getKey();
      if (id.equals(actorId) || !access.canRead(post, id) || !blocks.visible(id, actorId)) continue;
      var existing = notifications.selectOne(new QueryWrapper<NotificationEntry>()
        .eq("user_id", id).eq("actor_id", actorId).eq("post_id", post.id)
        .eq("target_type", type).eq("activity_id", activityId).last("LIMIT 1"));
      if (existing != null) {
        // 编辑补选提及时复用原提醒，保留已读状态，并且不覆盖优先级更高的回复提醒。
        if (!"REPLY".equals(existing.kind) && !existing.kind.equals(item.getValue()))
          notifications.update(null, new UpdateWrapper<NotificationEntry>().eq("id", existing.id)
            .set("kind", item.getValue()));
        continue;
      }
      var entry = new NotificationEntry(); entry.userId = id; entry.actorId = actorId;
      entry.postId = post.id; entry.targetType = type; entry.activityId = activityId;
      entry.kind = item.getValue(); entry.body = body.strip().substring(0, Math.min(180, body.strip().length()));
      entry.createdAt = LocalDateTime.now(Clock.systemUTC()); notifications.insert(entry);
    }
  }
}
