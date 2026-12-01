package cn.between.social;

import static cn.between.social.SocialContracts.*;
import cn.between.common.ApiException;
import cn.between.publication.PublicationService;
import cn.between.persistence.PostMapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
public class DiscoveryService {
  private final SocialRepository db;
  private final SocialPolicy policy;
  private final PublicationService publications;
  private final PostMapper posts;
  public DiscoveryService(SocialRepository db,SocialPolicy policy,PublicationService publications,PostMapper posts) {this.db=db;this.policy=policy;this.publications=publications;this.posts=posts;}
  public record Entry(Long id,Long postId,String token,Long authorId,String tags) {}
  public record ActivityRow(Long id,String activityKey,Long authorId,String title,String description,LocalDateTime startsAt,LocalDateTime endsAt,String location,String tags,Long revision,boolean active,String requestKey,String requestHash,LocalDateTime createdAt) {}

  public Preference preferences(Long viewer) {return policy.preference(viewer);}
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Preference preferences(Long viewer,List<String> interests) {
    String tags=policy.tags(interests);policy.lock(viewer);policy.ensurePreference(viewer);
    db.update("UPDATE social_preference SET interests=? WHERE user_id=?",tags,viewer);return preferences(viewer);
  }
  public DiscoverStatus status(Long postId,Long viewer) {
    var state=publications.status(postId,viewer);
    var row=db.one(Entry.class,"SELECT d.id,d.post_id,p.token,s.author_id,d.tags FROM discovery_entry d JOIN post_publication p ON p.post_id=d.post_id JOIN post s ON s.id=d.post_id WHERE d.post_id=?",postId);
    return new DiscoverStatus(state.active() && row!=null,row==null?List.of():policy.tags(row.tags()));
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public DiscoverStatus enroll(Long postId,Long viewer,DiscoverInput input) {
    if(!Boolean.TRUE.equals(input.confirmed()))throw ApiException.bad("请先确认加入公开搜索与推荐");
    String tags=policy.tags(input.tags());
    // 与分享发布共用圈子→主记录顺序，再锁账号生成公开身份。
    var before=publications.status(postId,viewer);
    if(!before.active())throw ApiException.bad("请先预览并生成有效的分享链接");
    publications.publish(postId,viewer,input.revision(),true,before.options());
    var post=posts.lockById(postId);
    if(post==null || !viewer.equals(post.authorId) || !Objects.equals(post.revision,input.revision()))throw policy.conflict("记录已更新，请重新确认");
    policy.lock(viewer);policy.ensureIdentity(viewer);
    if(db.count("SELECT COUNT(*) FROM discovery_entry WHERE post_id=?",postId)>0)db.update("UPDATE discovery_entry SET tags=? WHERE post_id=?",tags,postId);
    else db.insert("INSERT INTO discovery_entry(post_id,tags,created_at) VALUES(?,?,?)",postId,tags,policy.now());
    return status(postId,viewer);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void withdraw(Long postId,Long viewer) {
    var post=posts.selectById(postId);if(post==null || !viewer.equals(post.authorId))throw ApiException.notFound();
    // 删除授权表的行与分享撤回串行，退出或归档后仍允许收回本人发现授权。
    db.update("DELETE FROM discovery_entry WHERE post_id=?",postId);
  }
  private List<Entry> entries(Long authorId,long before) {
    var sql="SELECT d.id,d.post_id,p.token,s.author_id,d.tags FROM discovery_entry d JOIN post_publication p ON p.post_id=d.post_id JOIN post s ON s.id=d.post_id WHERE d.id<?";
    return authorId==null?db.list(Entry.class,sql+" ORDER BY d.id DESC LIMIT 64",before):db.list(Entry.class,sql+" AND s.author_id=? ORDER BY d.id DESC LIMIT 64",before,authorId);
  }
  public boolean activeAuthor(Long authorId,Long viewer) {
    if(!policy.visible(viewer,authorId))return false;
    if(db.count("SELECT COUNT(*) FROM public_social_activity WHERE author_id=? AND active=TRUE",authorId)>0)return true;
    long before=Long.MAX_VALUE;
    while(true) {
      var rows=entries(authorId,before);if(rows.isEmpty())return false;
      for(var row:rows)if(publications.findPublic(row.token(),viewer)!=null)return true;
      before=rows.getLast().id();
    }
  }
  public Author author(String key,Long viewer) {
    Long id=policy.authorId(key);if(!viewer.equals(id) && !activeAuthor(id,viewer))throw ApiException.notFound();return policy.author(id,viewer);
  }
  private boolean matchMode(String mode,Long viewer,Long author,List<String> tags,List<String> interests) {
    if(mode.equals("following"))return policy.following(viewer,author);
    return !mode.equals("recommended") || interests.isEmpty() || policy.following(viewer,author) || tags.stream().anyMatch(interests::contains);
  }
  private String reason(String mode,Long viewer,Long author,List<String> tags,List<String> interests) {
    if(mode.equals("latest"))return "最近主动公开";
    if(policy.following(viewer,author))return "来自你关注的作者";
    return tags.stream().filter(interests::contains).findFirst().map(t->"与你的兴趣「"+t+"」相关").orElse("还未设置兴趣，先看看最近公开的内容");
  }
  public Page<PostItem> feed(Long viewer,String mode,String search,String tag,String authorKey,Long cursor) {
    policy.mode(mode);policy.cursor(cursor);String text=policy.search(search),topic=policy.search(tag);
    Long authorId=authorKey==null?null:policy.authorId(authorKey);
    var interests=policy.preference(viewer).interests();var result=new ArrayList<PostItem>();long before=cursor==null?Long.MAX_VALUE:cursor;
    // 在同一快照内先重新验证公开资格，再筛选和分页，避免私有数据进入匹配或计数。
    while(result.size()<13) {
      var rows=entries(authorId,before);if(rows.isEmpty())break;
      for(var row:rows) {
        before=row.id();
        if(publications.findPublic(row.token(),viewer)==null)continue;
        var tags=policy.tags(row.tags());
        if(!topic.isEmpty() && !tags.contains(topic))continue;
        if(!matchMode(mode,viewer,row.authorId(),tags,interests))continue;
        var post=publications.read(row.token(),viewer);
        if(!(post.title()+"\n"+post.body()+"\n"+post.location()+"\n"+String.join(" ",tags)).toLowerCase(Locale.ROOT).contains(text))continue;
        result.add(new PostItem(row.id(),row.token(),policy.author(row.authorId(),viewer),tags,reason(mode,viewer,row.authorId(),tags,interests),post));
        if(result.size()==13)break;
      }
      if(rows.size()<64)break;
    }
    return new Page<>(result.stream().limit(12).toList(),result.size()>12?result.get(11).id():null);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void follow(String key,Long viewer,boolean active) {
    Long target=policy.authorId(key);if(viewer.equals(target))throw ApiException.bad("不能关注自己");policy.lock(viewer,target);
    if(!active) {db.update("DELETE FROM author_follow WHERE user_id=? AND author_id=?",viewer,target);return;}
    if(!activeAuthor(target,viewer))throw ApiException.notFound();
    if(policy.following(viewer,target))return;
    policy.limit(db.count("SELECT COUNT(*) FROM author_follow WHERE user_id=?",viewer)>=1000,"最多关注 1000 位作者");
    db.insert("INSERT INTO author_follow(user_id,author_id,created_at) VALUES(?,?,?)",viewer,target,policy.now());
  }
  public List<Author> following(Long viewer) {
    return db.list(SocialPolicy.Identity.class,"SELECT i.user_id,i.author_key FROM social_identity i JOIN author_follow f ON f.author_id=i.user_id WHERE f.user_id=? ORDER BY f.id DESC LIMIT 1000",viewer).stream().filter(r->activeAuthor(r.userId(),viewer)).map(r->policy.author(r.userId(),viewer)).toList();
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void blockAuthor(String key,Long viewer) {
    Long target=policy.authorId(key);if(viewer.equals(target))throw ApiException.bad("不能屏蔽自己");policy.lock(viewer,target);
    if(db.count("SELECT COUNT(*) FROM user_block WHERE user_id=? AND blocked_user_id=?",viewer,target)>0)return;
    if(!activeAuthor(target,viewer))throw ApiException.notFound();
    if(db.count("SELECT COUNT(*) FROM user_block WHERE user_id=?",viewer)>=200)throw ApiException.bad("屏蔽名单最多 200 个账号");
    db.insert("INSERT INTO user_block(user_id,blocked_user_id,created_at) VALUES(?,?,?)",viewer,target,policy.now());
  }
  private String hash(ActivityInput input,String tags) {
    String data=input.title().strip()+"\n"+input.description().strip()+"\n"+input.startsAt().toInstant()+"\n"+input.endsAt().toInstant()+"\n"+input.location().strip()+"\n"+tags;
    try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8)));}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
  }
  private String validateActivity(ActivityInput input,boolean create) {
    if(!Boolean.TRUE.equals(input.confirmed()))throw ApiException.bad("请确认活动信息可以公开");
    if(input.title()==null || input.title().isBlank() || input.title().length()>80 || input.description()==null || input.description().length()>2000 || input.location()==null || input.location().length()>120)throw ApiException.bad("请填写有效的标题、说明和地点");
    if(input.startsAt()==null || input.endsAt()==null || !input.endsAt().isAfter(input.startsAt()) || Duration.between(input.startsAt(),input.endsAt()).compareTo(Duration.ofDays(7))>0)throw ApiException.bad("活动结束时间应晚于开始，时长不超过 7 天");
    if(create && (input.requestKey()==null || !input.requestKey().matches("[0-9a-f-]{36}")))throw ApiException.bad("请刷新后重新创建");
    return policy.tags(input.tags());
  }
  private PublicActivity activityView(ActivityRow row,Long viewer,String mode) {
    var tags=policy.tags(row.tags());return new PublicActivity(row.activityKey(),policy.author(row.authorId(),viewer),row.title(),row.description(),row.startsAt().atOffset(ZoneOffset.UTC),row.endsAt().atOffset(ZoneOffset.UTC),row.location(),tags,row.revision(),row.active(),reason(mode,viewer,row.authorId(),tags,policy.preference(viewer).interests()));
  }
  private ActivityRow requireActivity(String key,Long viewer,boolean lock) {
    if(key==null || !key.matches("[0-9a-f-]{36}"))throw ApiException.notFound();
    var row=db.one(ActivityRow.class,"SELECT * FROM public_social_activity WHERE activity_key=?"+(lock?" FOR UPDATE":""),key);
    if(row==null || (!row.active() && !viewer.equals(row.authorId())) || !policy.visible(viewer,row.authorId()))throw ApiException.notFound();return row;
  }
  public PublicActivity activity(String key,Long viewer) {return activityView(requireActivity(key,viewer,false),viewer,"latest");}
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public PublicActivity createActivity(Long viewer,ActivityInput input) {
    String tags=validateActivity(input,true),hash=hash(input,tags);policy.lock(viewer);
    var existing=db.one(ActivityRow.class,"SELECT * FROM public_social_activity WHERE author_id=? AND request_key=?",viewer,input.requestKey());
    if(existing!=null) {if(!hash.equals(existing.requestHash()))throw policy.conflict("创建编号已用于其他活动");return activityView(existing,viewer,"latest");}
    if(!input.startsAt().toInstant().isAfter(policy.now().toInstant(ZoneOffset.UTC)))throw ApiException.bad("请选择未来的活动开始时间");
    policy.limit(db.count("SELECT COUNT(*) FROM public_social_activity WHERE author_id=? AND created_at>=?",viewer,policy.now().toLocalDate().atStartOfDay())>=5,"每天最多创建 5 场公开活动");
    policy.ensureIdentity(viewer);String key=UUID.randomUUID().toString();
    db.insert("INSERT INTO public_social_activity(activity_key,author_id,title,description,starts_at,ends_at,location,tags,request_key,request_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",key,viewer,input.title().strip(),input.description().strip(),input.startsAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime(),input.endsAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime(),input.location().strip(),tags,input.requestKey(),hash,policy.now());
    return activity(key,viewer);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public PublicActivity editActivity(String key,Long viewer,ActivityInput input) {
    String tags=validateActivity(input,false);policy.lock(viewer);var row=requireActivity(key,viewer,true);
    if(!viewer.equals(row.authorId()))throw ApiException.notFound();
    if(!row.active())throw policy.conflict("活动已经撤回");
    if(!Objects.equals(input.revision(),row.revision()))throw policy.conflict("活动已更新，请重新打开");
    db.update("UPDATE public_social_activity SET title=?,description=?,starts_at=?,ends_at=?,location=?,tags=?,revision=revision+1 WHERE id=?",input.title().strip(),input.description().strip(),input.startsAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime(),input.endsAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime(),input.location().strip(),tags,row.id());return activity(key,viewer);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void withdrawActivity(String key,Long viewer,Long revision) {
    policy.lock(viewer);var row=requireActivity(key,viewer,true);if(!viewer.equals(row.authorId()))throw ApiException.notFound();
    if(!row.active())return;if(!Objects.equals(revision,row.revision()))throw policy.conflict("活动已更新，请重新打开");
    db.update("UPDATE public_social_activity SET active=FALSE,revision=revision+1 WHERE id=?",row.id());
  }
  public Page<PublicActivity> activities(Long viewer,String mode,String search,String authorKey,boolean mine,Long cursor) {
    policy.mode(mode);policy.cursor(cursor);String text=policy.search(search);Long authorId=mine?viewer:authorKey==null?null:policy.authorId(authorKey);
    var interests=policy.preference(viewer).interests();var result=new ArrayList<PublicActivity>();var ids=new ArrayList<Long>();long before=cursor==null?Long.MAX_VALUE:cursor;
    while(result.size()<13) {
      String sql="SELECT * FROM public_social_activity WHERE id<?";var args=new ArrayList<Object>();args.add(before);
      if(authorId!=null){sql+=" AND author_id=?";args.add(authorId);}
      if(!mine){sql+=" AND active=TRUE AND ends_at>?";args.add(policy.now());}
      var rows=db.list(ActivityRow.class,sql+" ORDER BY id DESC LIMIT 64",args.toArray());if(rows.isEmpty())break;
      for(var row:rows) {
        before=row.id();if(!policy.visible(viewer,row.authorId()))continue;
        var tags=policy.tags(row.tags());
        if(!mine && !matchMode(mode,viewer,row.authorId(),tags,interests))continue;
        if(!(row.title()+"\n"+row.description()+"\n"+row.location()+"\n"+String.join(" ",tags)).toLowerCase(Locale.ROOT).contains(text))continue;
        result.add(activityView(row,viewer,mode));ids.add(row.id());if(result.size()==13)break;
      }
      if(rows.size()<64)break;
    }
    return new Page<>(result.stream().limit(12).toList(),result.size()>12?ids.get(11):null);
  }
}
