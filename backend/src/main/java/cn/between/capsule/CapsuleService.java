package cn.between.capsule;

import static cn.between.capsule.CapsuleContracts.*;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.UserView;
import cn.between.domain.CircleMember;
import cn.between.domain.MediaAsset;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class CapsuleService {
  private final CapsuleStore store;
  private final CapsulePolicy policy;
  private final AccessPolicy access;
  private final AppUserMapper users;
  private final CircleMapper circles;
  private final CircleMemberMapper members;
  private final MediaAssetMapper assets;
  private final DraftMediaMapper drafts;
  private final MediaService media;
  private final ObjectMapper json;
  private final TransactionTemplate transactions;

  public CapsuleService(CapsuleStore store,CapsulePolicy policy,AccessPolicy access,AppUserMapper users,
      CircleMapper circles,CircleMemberMapper members,MediaAssetMapper assets,DraftMediaMapper drafts,
      MediaService media,ObjectMapper json,org.springframework.transaction.PlatformTransactionManager manager) {
    this.store=store;this.policy=policy;this.access=access;this.users=users;this.circles=circles;
    this.members=members;this.assets=assets;this.drafts=drafts;this.media=media;this.json=json;
    this.transactions=new TransactionTemplate(manager);
  }

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public Page list(Long user,Long circleId,String filter,Long cursor) {
    if(!Set.of("ALL","SEALED","OPENED").contains(filter) || cursor!=null&&cursor<1) throw ApiException.bad("请选择有效的胶囊筛选条件");
    if(circleId!=null) access.requireCircle(circleId,user);
    var sql=new StringBuilder("SELECT c.* "+CapsulePolicy.VISIBLE);
    var args=new ArrayList<Object>();args.add(user);
    if(circleId!=null) {sql.append(" AND c.circle_id=?");args.add(circleId);}
    if(!"ALL".equals(filter)) {sql.append(" AND c.opens_at"+("SEALED".equals(filter)?">?":"<=?"));args.add(CapsulePolicy.now());}
    if(cursor!=null) {sql.append(" AND c.id<?");args.add(cursor);}
    var rows=store.jdbc().query(sql+" ORDER BY c.id DESC LIMIT 25",CapsuleStore.ROW,args.toArray());
    var page=rows.stream().limit(24).toList();
    return new Page(page.stream().map(row->view(row,user,false)).toList(),rows.size()>24?page.getLast().id():null);
  }

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public Capsule detail(Long id,Long user) {return view(policy.require(id,user),user,true);}

  public List<UserView> recipients(Long circleId,Long user) {
    access.requireCircle(circleId,user);
    return members.selectList(new QueryWrapper<CircleMember>().eq("circle_id",circleId).orderByAsc("id"))
      .stream().filter(m->!m.userId.equals(user)&&policy.authorVisible(user,m.userId))
      .map(m->access.userView(users.selectById(m.userId),user)).toList();
  }

  @Transactional
  public Capsule create(Long user,Create input) {
    validateCreate(input);
    if(input.recipientIds().contains(user)) throw ApiException.bad("请选择其他圈友；留给自己请使用本人胶囊");
    // 圈内写入先锁圈子，成员变更、归档和本次封存不会交错。
    if(input.circleId()!=null) access.requireActive(input.circleId(),user);
    if(users.lockById(user)==null) throw ApiException.notFound();
    var hash=hash(input.mode(),input.circleId(),new TreeSet<>(input.recipientIds()),input.title().trim(),input.opensOn(),input.body().trim(),input.mediaIds());
    var previous=store.previous(user,input.requestKey());
    if(previous!=null) {same(previous.requestHash(),hash);return view(policy.require(previous.id(),user),user,true);}
    var today=LocalDate.now(CapsulePolicy.ZONE);
    if(!input.opensOn().isAfter(today) || input.opensOn().isAfter(today.plusYears(10))) throw ApiException.bad("开启日期必须晚于今天，且在未来十年内");
    var selected=new TreeSet<>(input.recipientIds());selected.add(user);
    var memberIds=new HashMap<Long,Long>();
    if(input.circleId()!=null) for(Long person:selected) {
      var member=members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id",input.circleId()).eq("user_id",person));
      if(member==null || !policy.authorVisible(user,person)) throw ApiException.bad("收件人必须是当前未屏蔽的圈友，请重新选择");
      memberIds.put(person,member.id);
    }
    var now=CapsulePolicy.now();
    var open=LocalDateTime.ofInstant(input.opensOn().atStartOfDay(CapsulePolicy.ZONE).toInstant(),ZoneOffset.UTC);
    var id=store.insert("INSERT INTO time_capsule(creator_id,circle_id,mode,title,opens_on,opens_at,created_at,request_key,request_hash) VALUES(?,?,?,?,?,?,?,?,?)",
      user,input.circleId(),input.mode(),input.title().trim(),input.opensOn(),open,now,input.requestKey(),hash);
    for(Long person:selected) {
      store.jdbc().update("INSERT INTO capsule_participant(capsule_id,user_id,member_id,can_write) VALUES(?,?,?,?)",id,person,memberIds.get(person),person.equals(user)||"GROUP".equals(input.mode()));
      if(!person.equals(user)) notice(id,person,"INVITED",now);
    }
    sealContent(id,user,input.body().trim(),input.mediaIds(),input.requestKey(),hash(input.body().trim(),input.mediaIds()),now);
    return view(store.find(id,false),user,true);
  }

  @Transactional
  public Capsule seal(Long id,Long user,Seal input) {
    if(input==null) throw ApiException.bad("请填写封存内容");
    validateContent(input.body(),input.mediaIds(),input.requestKey());
    var snapshot=policy.require(id,user);policy.writable(snapshot,user);
    var row=store.find(id,true);
    if(row==null || !policy.visible(row,user)) throw ApiException.notFound();
    var hash=hash(input.body().trim(),input.mediaIds());
    var existing=store.content(id,user);
    if(existing!=null) {
      if(!existing.requestKey().equals(input.requestKey())) throw conflict("你的内容已经封存，不能覆盖或再次添加");
      same(existing.requestHash(),hash);return view(row,user,true);
    }
    var person=store.people(id).stream().filter(p->p.userId().equals(user)).findFirst().orElseThrow(ApiException::notFound);
    if(!"GROUP".equals(row.mode())||!person.canWrite()) throw ApiException.forbidden();
    var now=CapsulePolicy.now();
    if(!row.opensAt().isAfter(now)) throw ApiException.bad("胶囊已经到期，不能再加入内容");
    sealContent(id,user,input.body().trim(),input.mediaIds(),input.requestKey(),hash,now);
    return view(row,user,true);
  }

  private void sealContent(Long id,Long user,String body,List<String> ids,String key,String hash,LocalDateTime now) {
    // 媒体按主键加锁后核对所有独占用途，避免与草稿、头像或记录抢占同一照片。
    var locked=new HashMap<String,MediaAsset>();
    for(String mediaId:new TreeSet<>(ids)) {
      var asset=assets.lockById(mediaId);
      if(asset==null||!user.equals(asset.ownerId)||asset.postId!=null||asset.contributionId!=null||asset.coverCircleId!=null||
        asset.avatarUserId!=null||asset.profileCoverUserId!=null||asset.capsuleEntryId!=null||asset.memoryCallSubmissionId!=null||drafts.lockDraftId(mediaId)!=null)
        throw ApiException.bad("照片不属于你或已被使用，请重新上传");
      locked.put(mediaId,asset);
    }
    var entry=store.insert("INSERT INTO capsule_entry(capsule_id,author_id,body,sealed_at,request_key,request_hash) VALUES(?,?,?,?,?,?)",id,user,body,now,key,hash);
    for(int index=0;index<ids.size();index++) {var asset=locked.get(ids.get(index));asset.capsuleEntryId=entry;asset.sortIndex=index;assets.updateById(asset);}
  }

  private Capsule view(CapsuleStore.Row row,Long user,boolean includeContent) {
    var people=store.people(row.id());
    var mine=people.stream().filter(p->p.userId().equals(user)).findFirst().orElseThrow(ApiException::notFound);
    var opened=!row.opensAt().isAfter(CapsulePolicy.now());
    var circle=row.circleId()==null?null:circles.selectById(row.circleId());
    var visible=people.stream().filter(p->policy.authorVisible(user,p.userId())).toList();
    var participants=visible.stream().map(p->new Participant(access.userView(users.selectById(p.userId()),user),p.canWrite(),p.sealed(),policy.active(row,p))).toList();
    var entries=new ArrayList<Entry>();
    if(opened&&includeContent) for(var person:visible) {
      if(!person.sealed()) continue;
      var content=store.content(row.id(),person.userId());
      var images=assets.selectList(new QueryWrapper<MediaAsset>().eq("capsule_entry_id",content.id()).orderByAsc("sort_index","id")).stream().map(media::view).toList();
      entries.add(new Entry(content.id(),access.userView(users.selectById(person.userId()),user),content.body(),utc(content.sealedAt()),images));
    }
    return new Capsule(row.id(),row.circleId(),circle==null?null:circle.name,row.mode(),row.title(),access.userView(users.selectById(row.creatorId()),user),
      row.opensOn(),utc(row.opensAt()),utc(row.createdAt()),opened,
      !opened&&mine.canWrite()&&!mine.sealed()&&(circle==null||"ACTIVE".equals(circle.status)),mine.sealed(),
      (int)visible.stream().filter(CapsuleStore.Person::sealed).count(),participants,entries);
  }

  private static OffsetDateTime utc(LocalDateTime time) {return time.atOffset(ZoneOffset.UTC);}
  private void validateCreate(Create input) {
    if(input==null||input.mode()==null||!Set.of("SELF","FRIENDS","GROUP").contains(input.mode())||input.opensOn()==null||input.title()==null||input.title().isBlank()||input.title().length()>80) throw ApiException.bad("请填写胶囊标题和开启日期");
    if(input.recipientIds()==null||input.recipientIds().size()>20||input.recipientIds().stream().anyMatch(i->i==null||i<1)||new HashSet<>(input.recipientIds()).size()!=input.recipientIds().size()) throw ApiException.bad("请选择有效且不重复的圈友，最多 20 人");
    boolean self="SELF".equals(input.mode());
    if(self&&(input.circleId()!=null||!input.recipientIds().isEmpty())||!self&&(input.circleId()==null||input.recipientIds().isEmpty())) throw ApiException.bad("送给圈友或共同封存时，请选择圈子和收件人");
    validateContent(input.body(),input.mediaIds(),input.requestKey());
  }
  private void validateContent(String body,List<String> ids,String key) {
    if(body==null||body.length()>10000||ids==null||ids.size()>6||ids.stream().anyMatch(id->id==null||id.isBlank()||id.length()>36)||new HashSet<>(ids).size()!=ids.size()) throw ApiException.bad("每份内容最多 10000 字、6 张不同照片");
    if(body.isBlank()&&ids.isEmpty()) throw ApiException.bad("请写一段文字或放入至少一张照片");
    if(key==null||!key.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")) throw ApiException.bad("封存凭证已失效，请重新打开编辑器");
  }
  private String hash(Object... values) {try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(values).getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException("无法生成胶囊封存摘要",e);}}
  private static ApiException conflict(String text) {return new ApiException(HttpStatus.CONFLICT,"CAPSULE_CONFLICT",text);}
  private static void same(String previous,String next) {if(!previous.equals(next)) throw conflict("这次封存已处理，内容与原请求不同，请刷新后查看");}

  private void notice(Long capsule,Long user,String kind,LocalDateTime now) {
    store.jdbc().update("INSERT INTO capsule_notice(capsule_id,user_id,kind,created_at) VALUES(?,?,?,?)",capsule,user,kind,now);
  }

  /** 胶囊行锁与唯一索引共同保证多实例、重复轮询和重启补发只产生一次提醒。 */
  public void dispatch() {
    var ids=store.jdbc().queryForList("SELECT id FROM time_capsule WHERE notified_at IS NULL AND opens_at<=? ORDER BY opens_at,id LIMIT 200",Long.class,CapsulePolicy.now());
    for(Long id:ids) transactions.executeWithoutResult(status->{
      var row=store.find(id,true);
      if(row==null||row.opensAt().isAfter(CapsulePolicy.now())||store.jdbc().queryForObject("SELECT COUNT(*) FROM time_capsule WHERE id=? AND notified_at IS NULL",Long.class,id)==0) return;
      var now=CapsulePolicy.now();
      for(var person:store.people(id)) if(policy.active(row,person)&&policy.authorVisible(person.userId(),row.creatorId())) notice(id,person.userId(),"OPENED",now);
      store.jdbc().update("UPDATE time_capsule SET notified_at=? WHERE id=?",now,id);
    });
  }

  private static final String NOTICE_VISIBLE="""
    FROM capsule_notice n JOIN time_capsule c ON c.id=n.capsule_id
    JOIN capsule_participant p ON p.capsule_id=c.id AND p.user_id=n.user_id
    WHERE n.user_id=? AND (c.circle_id IS NULL OR EXISTS(SELECT 1 FROM circle_member m WHERE m.id=p.member_id AND m.circle_id=c.circle_id AND m.user_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM user_block b WHERE (b.user_id=n.user_id AND b.blocked_user_id=c.creator_id) OR (b.blocked_user_id=n.user_id AND b.user_id=c.creator_id))
    """;
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<Notice> notices(Long user) {
    return store.jdbc().query("SELECT n.*,c.title,c.opens_on "+NOTICE_VISIBLE+" ORDER BY n.id DESC LIMIT 80",
      (rs,n)->new Notice(rs.getLong("id"),rs.getLong("capsule_id"),rs.getString("title"),rs.getString("kind"),rs.getObject("opens_on",LocalDate.class),rs.getObject("read_at",LocalDateTime.class)!=null,utc(rs.getObject("created_at",LocalDateTime.class))),user);
  }
  public List<Long> unreadIds(Long user) {
    return store.jdbc().queryForList("SELECT n.id "+NOTICE_VISIBLE+" AND n.read_at IS NULL ORDER BY n.id",Long.class,user);
  }
  public long unreadCount(Long user) {
    return store.jdbc().queryForObject("SELECT COUNT(*) "+NOTICE_VISIBLE+" AND n.read_at IS NULL",Long.class,user);
  }
  @Transactional
  public void read(Long user,List<Long> ids) {
    if(ids==null||ids.size()>80||ids.stream().anyMatch(id->id==null||id<1)) throw ApiException.bad("请选择有效的胶囊提醒");
    for(Long id:ids) store.jdbc().update("UPDATE capsule_notice SET read_at=? WHERE id=? AND read_at IS NULL AND id IN(SELECT visible.id FROM(SELECT n.id "+NOTICE_VISIBLE+") visible)",CapsulePolicy.now(),id,user);
  }
}
