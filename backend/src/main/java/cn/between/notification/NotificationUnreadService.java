package cn.between.notification;

import cn.between.announcement.AnnouncementContracts.ReadItem;
import cn.between.announcement.AnnouncementService;
import cn.between.auth.SecurityEventService;
import cn.between.capsule.CapsuleService;
import cn.between.circle.JoinRequestService;
import cn.between.common.ApiException;
import cn.between.domain.NotificationEntry;
import cn.between.occasion.OccasionService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.NotificationEntryMapper;
import cn.between.shareditem.SharedItemService;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 未读与主动提醒资格分开；计数和分类已读均复用业务可见性。 */
@Service
public class NotificationUnreadService {
  private static final Set<String> CATEGORIES = Set.of("items","capsules","occasions","requests","announcements","responses","comments","mentions","contributions","activities","security");
  private final NotificationEntryMapper responses;
  private final AppUserMapper users;
  private final SharedItemService items;
  private final CapsuleService capsules;
  private final OccasionService occasions;
  private final JoinRequestService requests;
  private final AnnouncementService announcements;
  private final SecurityEventService security;

  public NotificationUnreadService(NotificationEntryMapper responses, AppUserMapper users,
      SharedItemService items, CapsuleService capsules, OccasionService occasions,
      JoinRequestService requests, AnnouncementService announcements, SecurityEventService security) {
    this.responses=responses; this.users=users; this.items=items; this.capsules=capsules;
    this.occasions=occasions; this.requests=requests; this.announcements=announcements;
    this.security=security;
  }

  public record Summary(long total, Map<String,Long> categories) {}
  public record ReadResult(String category, long markedCount, List<Long> ids, List<ReadItem> announcements) {}

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public Summary summary(Long userId) {
    var counts = new java.util.LinkedHashMap<String,Long>();
    counts.put("items",items.unreadNoticeCount(userId));
    counts.put("capsules",capsules.unreadCount(userId));
    long registrations = occasions.registrationUnreadCount(userId);
    counts.put("activities",registrations);
    counts.put("occasions",Math.max(0,occasions.unreadCount(userId)-registrations));
    counts.put("requests",requests.unreadCount(userId));
    counts.put("announcements",announcements.summary(userId).unreadCount());
    counts.put("security",security.summary(userId).unreadCount());
    var byKind = responses.visibleUnreadByKind(userId);
    counts.put("comments",byKind.stream().filter(r->Set.of("COMMENT","REPLY").contains(r.kind())).mapToLong(NotificationEntryMapper.KindUnread::unreadCount).sum());
    counts.put("mentions",byKind.stream().filter(r->r.kind().equals("MENTION")).mapToLong(NotificationEntryMapper.KindUnread::unreadCount).sum());
    counts.put("contributions",byKind.stream().filter(r->r.kind().equals("CONTRIBUTION")).mapToLong(NotificationEntryMapper.KindUnread::unreadCount).sum());
    long total=counts.values().stream().mapToLong(Long::longValue).sum();
    counts.put("responses",counts.get("comments")+counts.get("mentions")+counts.get("contributions"));
    return new Summary(total,counts);
  }

  @Transactional(isolation=Isolation.REPEATABLE_READ)
  public ReadResult readCategory(Long userId, String category) {
    if (!CATEGORIES.contains(category)) throw ApiException.bad("请选择有效的通知分类");
    // 与公告已读保持同一用户锁顺序，串行化同一用户的分类批量提交。
    if (users.lockById(userId)==null) throw ApiException.notFound();
    if (category.equals("requests")) {
      var snapshot = requests.unreadRequests(userId);
      requests.readRequests(userId,snapshot);
      return new ReadResult(category,snapshot.size(),snapshot.stream().map(JoinRequestService.UnreadRequest::id).toList(),List.of());
    }
    if (category.equals("announcements")) {
      var snapshot = announcements.unreadItems(userId);
      var marked = new java.util.ArrayList<Long>();
      for (int offset=0;offset<snapshot.size();offset+=80)
        marked.addAll(announcements.readBatch(userId,snapshot.subList(offset,Math.min(offset+80,snapshot.size()))).markedIds());
      return new ReadResult(category,marked.size(),marked,snapshot.stream().filter(a->marked.contains(a.id())).toList());
    }
    var ids = switch(category) {
      case "items" -> items.unreadNoticeIds(userId);
      case "capsules" -> capsules.unreadIds(userId);
      case "occasions" -> occasions.categoryUnreadIds(userId,false);
      case "activities" -> occasions.categoryUnreadIds(userId,true);
      case "security" -> security.unreadIds(userId);
      case "comments","mentions","contributions" -> responses.visibleCategoryUnreadIds(userId,NotificationCategory.parse(category).kinds());
      default -> responses.visibleUnreadIds(userId);
    };
    for (int offset=0;offset<ids.size();offset+=80) {
      var batch = ids.subList(offset,Math.min(offset+80,ids.size()));
      switch(category) {
        case "items" -> batch.forEach(id->items.readNotice(userId,id));
        case "capsules" -> capsules.read(userId,batch);
        case "occasions","activities" -> occasions.read(userId,batch);
        case "security" -> security.readIds(userId,batch);
        default -> responses.update(null,new UpdateWrapper<NotificationEntry>().eq("user_id",userId)
          .in("id",batch).isNull("read_at").set("read_at",LocalDateTime.now(Clock.systemUTC())));
      }
    }
    return new ReadResult(category,ids.size(),ids,List.of());
  }
}
