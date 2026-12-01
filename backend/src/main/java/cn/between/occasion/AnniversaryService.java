package cn.between.occasion;

import static cn.between.occasion.OccasionContracts.*;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class AnniversaryService {
  private final CircleAnniversaryMapper rows;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final OccasionService reminders;
  private final PostService posts;
  private final PostMapper postRows;
  public AnniversaryService(CircleAnniversaryMapper rows,AppUserMapper users,AccessPolicy access,BlockPolicy blocks,
      OccasionService reminders,PostService posts,PostMapper postRows) {
    this.rows=rows; this.users=users; this.access=access; this.blocks=blocks; this.reminders=reminders; this.posts=posts; this.postRows=postRows;
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<AnniversaryView> list(Long circleId,Long userId) {
    var circle=access.requireCircle(circleId,userId);
    return rows.selectList(new QueryWrapper<CircleAnniversary>().eq("circle_id",circleId).notInSql("creator_id",blocks.excludedSql(userId)).orderByAsc("id").last("LIMIT 200"))
      .stream().map(row->view(row,circle,userId)).sorted(Comparator.comparing(AnniversaryView::nextDate).thenComparing(AnniversaryView::id)).toList();
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public AnniversaryView detail(Long circleId,Long id,Long userId) {return view(require(circleId,id,userId,false),access.requireCircle(circleId,userId),userId);}
  private CircleAnniversary require(Long circleId,Long id,Long userId,boolean lock) {
    access.requireCircle(circleId,userId);
    var row=lock?rows.lockById(id):rows.selectById(id);
    if(row==null || !circleId.equals(row.circleId) || !blocks.visible(userId,row.creatorId)) throw ApiException.notFound();
    return row;
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public AnniversaryView create(Long circleId,Long userId,Create input) {
    var circle=access.requireActive(circleId,userId); validate(input.title(),input.description(),input.occurredOn());
    if(input.requestKey()==null || !input.requestKey().matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) throw ApiException.bad("创建请求编号无效");
    String hash=hash(input);
    var old=rows.selectOne(new QueryWrapper<CircleAnniversary>().eq("circle_id",circleId).eq("creator_id",userId).eq("request_key",input.requestKey()));
    if(old!=null) {
      if(!old.requestHash.equals(hash)) throw new ApiException(HttpStatus.CONFLICT,"ANNIVERSARY_REQUEST_REUSED","这个请求已用于另一份纪念日");
      return view(old,circle,userId);
    }
    if(rows.selectCount(new QueryWrapper<CircleAnniversary>().eq("circle_id",circleId))>=200) throw ApiException.bad("每个圈子最多保存 200 个纪念日");
    var row=new CircleAnniversary(); row.circleId=circleId; row.creatorId=userId; row.title=input.title().strip();
    row.description=input.description().strip(); row.occurredOn=input.occurredOn(); row.revision=0L; row.requestKey=input.requestKey(); row.requestHash=hash;
    row.createdAt=LocalDateTime.now(Clock.systemUTC()); row.updatedAt=row.createdAt; rows.insert(row); return view(row,circle,userId);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public AnniversaryView edit(Long circleId,Long id,Long userId,Edit input) {
    var circle=access.requireActive(circleId,userId); var row=require(circleId,id,userId,true); manage(row,userId,input.revision());
    validate(input.title(),input.description(),input.occurredOn()); row.title=input.title().strip(); row.description=input.description().strip();
    row.occurredOn=input.occurredOn(); row.revision++; row.updatedAt=LocalDateTime.now(Clock.systemUTC()); rows.updateById(row); return view(row,circle,userId);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void delete(Long circleId,Long id,Long userId,Long revision) {
    access.requireActive(circleId,userId); var row=require(circleId,id,userId,true); manage(row,userId,revision); rows.deleteById(id);
  }
  private void manage(CircleAnniversary row,Long userId,Long revision) {
    if(!row.creatorId.equals(userId) && !Set.of("OWNER","ADMIN").contains(reminders.member(row.circleId,userId).role)) throw ApiException.forbidden();
    if(revision==null || revision<0) throw ApiException.bad("请提供有效版本");
    if(!row.revision.equals(revision)) throw new ApiException(HttpStatus.CONFLICT,"ANNIVERSARY_CHANGED","纪念日已更新，请刷新后重试");
  }
  private void validate(String title,String description,LocalDate date) {
    if(title==null || title.isBlank() || title.length()>80 || description==null || description.length()>2000) throw ApiException.bad("请填写纪念日名称，说明最多 2000 字");
    if(date==null || date.getYear()<1000 || date.getYear()>2100) throw ApiException.bad("纪念日期应在 1000 到 2100 年之间");
  }
  private AnniversaryView view(CircleAnniversary row,Circle circle,Long userId) {
    var today=LocalDate.now(OccasionDates.ZONE); var next=OccasionDates.next(row.occurredOn,today); var member=reminders.member(circle.id,userId);
    return new AnniversaryView(row.id,row.circleId,access.userView(users.selectById(row.creatorId),userId),row.title,row.description,row.occurredOn,next,
      ChronoUnit.DAYS.between(today,next),next.getYear()-row.occurredOn.getYear(),row.revision,
      "ACTIVE".equals(circle.status) && (row.creatorId.equals(userId) || Set.of("OWNER","ADMIN").contains(member.role)),reminders.preference(member.id,row.id,false));
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public MemoryPage memories(Long circleId,Long id,Long userId,Long cursor) {
    var row=require(circleId,id,userId,false);
    if(cursor!=null && cursor<1) throw ApiException.bad("历史记录分页位置无效");
    var query=posts.readableQuery(userId,circleId).eq("visibility","CIRCLE").le("occurred_on",LocalDate.now(OccasionDates.ZONE))
      .apply("MONTH(occurred_on)={0}",row.occurredOn.getMonthValue()).apply("DAY(occurred_on)={0}",row.occurredOn.getDayOfMonth());
    if(cursor!=null) query.lt("id",cursor);
    var all=postRows.selectList(query.orderByDesc("id").last("LIMIT 13")); var page=all.subList(0,Math.min(12,all.size()));
    return new MemoryPage(page.stream().map(p->posts.view(p,userId)).toList(),all.size()>12?page.getLast().id:null);
  }
  private String hash(Create input) {
    try {
      String text=input.title().strip().length()+":"+input.title().strip()+input.description().strip().length()+":"+input.description().strip()+input.occurredOn();
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch(NoSuchAlgorithmException impossible) {throw new IllegalStateException(impossible);}
  }
}
