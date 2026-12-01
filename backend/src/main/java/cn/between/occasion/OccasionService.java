package cn.between.occasion;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;
import static cn.between.occasion.OccasionContracts.*;

@Service
public class OccasionService {
  private static final Set<Integer> MINUTES = Set.of(0,15,30,60,120,1440,4320,10080,20160,43200);
  private final JdbcTemplate db;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final CircleMapper circles;
  private final CircleMemberMapper members;
  private final CircleActivityMapper activities;
  private final CircleAnniversaryMapper anniversaries;
  private final ActivityRsvpMapper rsvps;
  private final TransactionTemplate transactions;
  public OccasionService(JdbcTemplate db, AccessPolicy access, BlockPolicy blocks, CircleMapper circles,
      CircleMemberMapper members, CircleActivityMapper activities, CircleAnniversaryMapper anniversaries,
      ActivityRsvpMapper rsvps, org.springframework.transaction.PlatformTransactionManager manager) {
    this.db=db; this.access=access; this.blocks=blocks; this.circles=circles; this.members=members;
    this.activities=activities; this.anniversaries=anniversaries; this.rsvps=rsvps;
    this.transactions=new TransactionTemplate(manager);
    this.transactions.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
  }
  private String column(boolean activity) { return activity ? "activity_id" : "anniversary_id"; }
  public CircleMember member(Long circleId, Long userId) {
    var member=members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id",circleId).eq("user_id",userId));
    if(member==null) throw ApiException.notFound();
    return member;
  }
  public Reminder preference(Long memberId, Long targetId, boolean activity) {
    var rows=db.query("SELECT enabled, minutes_before FROM occasion_reminder WHERE member_id=? AND "+column(activity)+"=?",
      (rs,n)->new Reminder(rs.getBoolean(1),rs.getInt(2)),memberId,targetId);
    return rows.isEmpty() ? new Reminder(false,activity?60:1440) : rows.getFirst();
  }
  public void defaultActivity(Long memberId, Long id) {
    if(db.queryForObject("SELECT COUNT(*) FROM occasion_reminder WHERE member_id=? AND activity_id=?",Long.class,memberId,id)==0)
      db.update("INSERT INTO occasion_reminder(member_id,activity_id,enabled,minutes_before) VALUES(?,?,TRUE,60)",memberId,id);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Reminder set(Long circleId, Long targetId, Long userId, boolean activity, ReminderInput input) {
    access.requireActive(circleId,userId);
    if(activity) {
      var row=activities.lockById(targetId);
      if(row==null || !circleId.equals(row.circleId) || !blocks.visible(userId,row.creatorId)) throw ApiException.notFound();
    } else {
      var row=anniversaries.lockById(targetId);
      if(row==null || !circleId.equals(row.circleId) || !blocks.visible(userId,row.creatorId)) throw ApiException.notFound();
    }
    if(input.enabled()==null || input.minutesBefore()==null || !MINUTES.contains(input.minutesBefore()))
      throw ApiException.bad("请选择有效的提醒时间");
    Long memberId=member(circleId,userId).id;
    int count=db.update("UPDATE occasion_reminder SET enabled=?,minutes_before=? WHERE member_id=? AND "+column(activity)+"=?",
      input.enabled(),input.minutesBefore(),memberId,targetId);
    if(count==0) db.update("INSERT INTO occasion_reminder(member_id,"+column(activity)+",enabled,minutes_before) VALUES(?,?,?,?)",
      memberId,targetId,input.enabled(),input.minutesBefore());
    return new Reminder(input.enabled(),input.minutesBefore());
  }
  /** 调用方已持有圈子及活动行锁；通知和活动变更在同一事务中提交。 */
  public void changed(CircleActivity activity, Long actorId, boolean cancelled) {
    for(var row:rsvps.selectList(new QueryWrapper<ActivityRsvp>().eq("activity_id",activity.id).in("response",List.of("GOING","TENTATIVE")))) {
      var member=members.selectById(row.memberId);
      if(member==null || !activity.circleId.equals(member.circleId) || actorId.equals(member.userId)
        || !blocks.visible(member.userId,actorId) || !blocks.visible(member.userId,activity.creatorId)) continue;
      String body=cancelled ? "这次活动已取消。"+(activity.cancelReason.isBlank()?"":"原因："+activity.cancelReason)
        : "时间或地点有更新，请查看最新约定。北京时间："+activity.startsAt.atOffset(ZoneOffset.UTC).atZoneSameInstant(OccasionDates.ZONE).toLocalDateTime()+"；地点："+(activity.location.isBlank()?"待商量":activity.location);
      insert(member.id,actorId,activity.id,null,"change:"+activity.id+":"+activity.revision,
        cancelled?"ACTIVITY_CANCELLED":"ACTIVITY_CHANGED",body,LocalDateTime.now(Clock.systemUTC()));
    }
  }
  /** 调用方已持有圈子和活动行锁，重复报名状态由调用方排除。 */
  public void registration(CircleActivity activity, Long actorId, String response) {
    if (actorId.equals(activity.creatorId) || !blocks.visible(activity.creatorId, actorId)) return;
    var recipient = members.selectOne(new QueryWrapper<CircleMember>()
      .eq("circle_id", activity.circleId).eq("user_id", activity.creatorId));
    if (recipient == null) return;
    String body = switch (response) {
      case "GOING" -> "一位朋友报名参加了活动，点击查看最新报名名单。";
      case "TENTATIVE" -> "一位朋友将活动报名设为待定，点击查看最新报名名单。";
      case "DECLINED" -> "一位朋友回复了不参加活动，点击查看最新报名名单。";
      case "WITHDRAWN" -> "一位朋友撤回了活动报名，点击查看最新报名名单。";
      default -> throw new IllegalArgumentException("Unknown registration response");
    };
    insert(recipient.id, actorId, activity.id, null, "rsvp:" + UUID.randomUUID(),
      "ACTIVITY_RSVP", body, LocalDateTime.now(Clock.systemUTC()));
  }

  private void insert(Long memberId, Long actorId, Long activityId, Long anniversaryId, String key, String kind, String body, LocalDateTime now) {
    if(db.queryForObject("SELECT COUNT(*) FROM occasion_notice WHERE member_id=? AND dedupe_key=?",Long.class,memberId,key)>0) return;
    db.update("INSERT INTO occasion_notice(member_id,actor_id,activity_id,anniversary_id,dedupe_key,kind,body,created_at) VALUES(?,?,?,?,?,?,?,?)",
      memberId,actorId,activityId,anniversaryId,key,kind,body,Timestamp.valueOf(now));
  }
  private long cursor=0;
  /** 每批最多 200 条；游标轮转避免低编号的远期偏好饿死后面的提醒。 */
  public synchronized void dispatch(Instant instant) {
    var ids=db.queryForList("SELECT id FROM occasion_reminder WHERE enabled=TRUE AND id>? ORDER BY id LIMIT 200",Long.class,cursor);
    if(ids.isEmpty()) { cursor=0; return; }
    for(Long id:ids) { transactions.executeWithoutResult(s->deliver(id,instant)); cursor=id; }
    if(ids.size()<200) cursor=0;
  }
  private record Pending(Long id,Long memberId,Long activityId,Long anniversaryId,int minutes,String last) {}
  private List<Pending> pending(Long id, boolean lock) {
    return db.query("SELECT id,member_id,activity_id,anniversary_id,minutes_before,last_occurrence FROM occasion_reminder WHERE id=? AND enabled=TRUE"+(lock?" FOR UPDATE":""),
      (rs,n)->new Pending(rs.getLong(1),rs.getLong(2),rs.getObject(3,Long.class),rs.getObject(4,Long.class),rs.getInt(5),rs.getString(6)),id);
  }
  private void deliver(Long id, Instant instant) {
    var initial=pending(id,false);
    if(initial.isEmpty()) return;
    var snapshot=initial.getFirst();
    var member=members.selectById(snapshot.memberId());
    if(member==null) return;
    var circle=circles.lockById(member.circleId);
    if(circle==null || !"ACTIVE".equals(circle.status)) return;
    member=members.selectById(snapshot.memberId());
    if(member==null) return;
    CircleActivity activity=snapshot.activityId()==null?null:activities.lockById(snapshot.activityId());
    CircleAnniversary anniversary=snapshot.anniversaryId()==null?null:anniversaries.lockById(snapshot.anniversaryId());
    if(activity==null && anniversary==null) return;
    Long creator=activity==null?anniversary.creatorId:activity.creatorId;
    Long targetCircle=activity==null?anniversary.circleId:activity.circleId;
    if(!member.circleId.equals(targetCircle) || !blocks.visible(member.userId,creator)) return;
    var locked=pending(id,true);
    if(locked.isEmpty()) return;
    var p=locked.getFirst();
    Instant at; String key; String kind; String body;
    if(activity!=null) {
      at=activity.startsAt.toInstant(ZoneOffset.UTC);
      if(!"PLANNED".equals(activity.status) ||
        (p.minutes()==0 ? !instant.isBefore(at.plusSeconds(60)) : !at.isAfter(instant))) return;
      var response=rsvps.selectOne(new QueryWrapper<ActivityRsvp>().eq("member_id",member.id).eq("activity_id",activity.id));
      if(response==null || !Set.of("GOING","TENTATIVE").contains(response.response)) return;
      key="activity:"+activity.id+":"+activity.startsAt; kind="ACTIVITY_REMINDER";
      body="活动即将开始。北京时间："+at.atZone(OccasionDates.ZONE).toLocalDateTime()+"；地点："+(activity.location.isBlank()?"待商量":activity.location);
    } else {
      var today=instant.atZone(OccasionDates.ZONE).toLocalDate();
      var date=OccasionDates.next(anniversary.occurredOn,today);
      at=date.atTime(9,0).atZone(OccasionDates.ZONE).toInstant();
      key="anniversary:"+anniversary.id+":"+date; kind="ANNIVERSARY_REMINDER";
      body="下一次纪念日是 "+date+"，距离这一天还有 "+java.time.temporal.ChronoUnit.DAYS.between(today,date)+" 天。";
    }
    if(instant.isBefore(at.minusSeconds(p.minutes()*60L)) || key.equals(p.last())) return;
    insert(member.id,creator,p.activityId(),p.anniversaryId(),key,kind,body,LocalDateTime.ofInstant(instant,ZoneOffset.UTC));
    db.update("UPDATE occasion_reminder SET last_occurrence=? WHERE id=?",key,id);
  }
  private static final String VISIBLE="""
    FROM occasion_notice n JOIN circle_member m ON m.id=n.member_id
    LEFT JOIN circle_activity a ON a.id=n.activity_id AND a.circle_id=m.circle_id
    LEFT JOIN circle_anniversary d ON d.id=n.anniversary_id AND d.circle_id=m.circle_id
    WHERE m.user_id=? AND (a.id IS NOT NULL OR d.id IS NOT NULL)
    AND (n.kind <> 'ACTIVITY_RSVP' OR (a.creator_id=m.user_id AND EXISTS(
      SELECT 1 FROM circle_member actor WHERE actor.circle_id=m.circle_id AND actor.user_id=n.actor_id)))
    AND NOT EXISTS(SELECT 1 FROM user_block b WHERE
      (b.user_id=m.user_id AND b.blocked_user_id IN(n.actor_id,COALESCE(a.creator_id,d.creator_id))) OR
      (b.blocked_user_id=m.user_id AND b.user_id IN(n.actor_id,COALESCE(a.creator_id,d.creator_id))))
    """;
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<Notice> notices(Long userId) {
    return db.query("SELECT n.*,m.circle_id,COALESCE(a.title,d.title) AS title "+VISIBLE+" AND n.kind<>'ACTIVITY_RSVP' ORDER BY n.id DESC LIMIT 80",
      (rs,n)->new Notice(rs.getLong("id"),rs.getLong("circle_id"),rs.getObject("activity_id",Long.class),rs.getObject("anniversary_id",Long.class),
        rs.getString("title"),rs.getString("body"),rs.getString("kind"),rs.getTimestamp("read_at")!=null,
        rs.getTimestamp("created_at").toLocalDateTime().atOffset(ZoneOffset.UTC)),userId);
  }
  public List<Long> unreadIds(Long userId) {
    return db.queryForList("SELECT n.id "+VISIBLE+" AND n.read_at IS NULL ORDER BY n.id",Long.class,userId);
  }
  public long unreadCount(Long userId) {
    return db.queryForObject("SELECT COUNT(*) "+VISIBLE+" AND n.read_at IS NULL",Long.class,userId);
  }
  public List<Long> categoryUnreadIds(Long userId, boolean registrations) {
    return db.queryForList("SELECT n.id "+VISIBLE+" AND n.read_at IS NULL AND n.kind"
      +(registrations ? "='ACTIVITY_RSVP'" : "<>'ACTIVITY_RSVP'")+" ORDER BY n.id",Long.class,userId);
  }

  public record RegistrationPage(List<Notice> items, Long nextCursor, long unreadCount) {}

  public long registrationUnreadCount(Long userId) {
    return db.queryForObject("SELECT COUNT(*) " + VISIBLE +
      " AND n.kind='ACTIVITY_RSVP' AND n.read_at IS NULL", Long.class, userId);
  }

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public RegistrationPage registrations(Long userId, Long cursor) {
    if (cursor != null && cursor < 1) throw ApiException.bad("分页位置无效");
    var args = new ArrayList<Object>();
    args.add(userId);
    if (cursor != null) args.add(cursor);
    var rows = db.query("SELECT n.*,m.circle_id,a.title " + VISIBLE +
      " AND n.kind='ACTIVITY_RSVP'" + (cursor == null ? "" : " AND n.id<?") + " ORDER BY n.id DESC LIMIT 25",
      (rs,n)->new Notice(rs.getLong("id"),rs.getLong("circle_id"),rs.getObject("activity_id",Long.class),null,
        rs.getString("title"),rs.getString("body"),rs.getString("kind"),rs.getTimestamp("read_at")!=null,
        rs.getTimestamp("created_at").toLocalDateTime().atOffset(ZoneOffset.UTC)), args.toArray());
    return new RegistrationPage(rows.stream().limit(24).toList(), rows.size() > 24 ? rows.get(23).id() : null,
      registrationUnreadCount(userId));
  }
  @Transactional
  public void read(Long userId, List<Long> ids) {
    if(ids==null || ids.size()>80 || ids.stream().anyMatch(id->id==null || id<1)) throw ApiException.bad("请选择有效的通知");
    for(Long id:ids) db.update("UPDATE occasion_notice SET read_at=? WHERE read_at IS NULL AND id IN (SELECT visible.id FROM (SELECT n.id "+VISIBLE+") visible WHERE visible.id=?)",
      Timestamp.valueOf(LocalDateTime.now(Clock.systemUTC())),userId,id);
  }
}
