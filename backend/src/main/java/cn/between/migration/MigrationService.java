package cn.between.migration;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.media.MediaService;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.mybatis.spring.SqlSessionTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import static cn.between.migration.MigrationContracts.*;

@Service
public class MigrationService {
  private final JdbcTemplate db;
  private final AccessPolicy access;
  private final AppUserMapper users;
  private final MediaService media;
  private final PostService posts;
  private final ObjectMapper json;
  private final SqlSessionTemplate sessions;
  public MigrationService(JdbcTemplate db,AccessPolicy access,AppUserMapper users,MediaService media,
    PostService posts,ObjectMapper json,SqlSessionTemplate sessions) {
    this.db=db;this.access=access;this.users=users;this.media=media;this.posts=posts;this.json=json;this.sessions=sessions;
  }
  private record Row(String id,Long owner,Long circle,String hash,Counts before,LocalDateTime created) {}
  private static Row row(ResultSet r,int n) throws SQLException {
    return new Row(r.getString("id"),r.getLong("owner_id"),r.getObject("circle_id",Long.class),r.getString("request_hash"),
      new Counts(r.getLong("before_records"),r.getLong("before_photos")),r.getObject("created_at",LocalDateTime.class));
  }
  private static Item item(ResultSet r,int n) throws SQLException {
    return new Item(r.getString("id"),r.getInt("item_order"),r.getString("kind"),r.getString("filename"),r.getString("fingerprint"),
      r.getObject("occurred_on",LocalDate.class),r.getString("title"),r.getString("body"),r.getString("group_key"),r.getString("status"),
      r.getString("media_id"),r.getObject("post_id",Long.class));
  }
  private Row owned(String id,Long user,boolean write) {
    sessions.clearCache();
    var rows=db.query("SELECT * FROM data_migration_job WHERE id=? AND owner_id=?",MigrationService::row,id,user);
    if(rows.isEmpty()) throw ApiException.notFound();
    var job=rows.getFirst();
    if(job.circle()!=null) { if(write) access.requireActive(job.circle(),user);else access.requireCircle(job.circle(),user); }
    if(write) { users.lockById(user);db.queryForList("SELECT id FROM data_migration_job WHERE id=? FOR UPDATE",String.class,id); }
    return job;
  }
  static String digest(byte[] bytes) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
    catch(NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
  private Counts counts(Long user,Long circle) {
    String scope=circle==null?"p.visibility='SELF' AND p.circle_id IS NULL":"p.visibility='CIRCLE' AND p.circle_id="+circle.longValue();
    String where=" FROM post p WHERE p.author_id=? AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND "+scope;
    long records=db.queryForObject("SELECT COUNT(*)"+where,Long.class,user);
    long photos=db.queryForObject("SELECT COUNT(*) FROM media_asset a WHERE a.contribution_id IS NULL AND a.post_id IN (SELECT p.id"+where+")",Long.class,user);
    return new Counts(records,photos);
  }
  private List<Item> items(String id) { return db.query("SELECT * FROM data_migration_item WHERE job_id=? ORDER BY item_order",MigrationService::item,id); }
  private boolean duplicate(Row job,Item value) {
    var scope=job.circle()==null?"j.circle_id IS NULL AND p.visibility='SELF'":"j.circle_id="+job.circle().longValue()+" AND p.circle_id=j.circle_id AND p.visibility='CIRCLE'";
    return db.queryForObject("SELECT COUNT(*) FROM data_migration_item i JOIN data_migration_job j ON j.id=i.job_id JOIN post p ON p.id=i.post_id WHERE j.owner_id=? AND "+scope+" AND i.fingerprint=? AND i.kind=? AND i.status='IMPORTED' AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND p.author_id=? AND ((i.kind='TEXT' AND p.body=i.body) OR (i.kind='PHOTO' AND EXISTS(SELECT 1 FROM media_asset a WHERE a.id=i.media_id AND a.post_id=p.id AND a.contribution_id IS NULL)))",Long.class,job.owner(),value.fingerprint(),value.kind(),job.owner())>0;
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Job create(Long user,Create input) throws IOException {
    sessions.clearCache();
    if(input.circleId()!=null) access.requireActive(input.circleId(),user);
    users.lockById(user);
    String hash=digest(json.writeValueAsBytes(input));
    var existing=db.query("SELECT * FROM data_migration_job WHERE owner_id=? AND request_key=?",MigrationService::row,user,input.requestKey());
    if(!existing.isEmpty()) {
      if(!hash.equals(existing.getFirst().hash())) throw new ApiException(HttpStatus.CONFLICT,"IMPORT_CONFLICT","该导入请求的预览已变化，请新建任务");
      return view(existing.getFirst());
    }
    if(db.queryForObject("SELECT COUNT(*) FROM data_migration_job WHERE owner_id=?",Long.class,user)>=200)
      throw ApiException.bad("导入任务已达 200 个，请先联系站长整理历史任务");
    var id=UUID.randomUUID().toString();var before=counts(user,input.circleId());var now=LocalDateTime.now(Clock.systemUTC());
    db.update("INSERT INTO data_migration_job(id,owner_id,circle_id,request_key,request_hash,before_records,before_photos,created_at) VALUES(?,?,?,?,?,?,?,?)",id,user,input.circleId(),input.requestKey(),hash,before.records(),before.photos(),now);
    var job=new Row(id,user,input.circleId(),hash,before,now);
    var seen=new HashSet<String>();var ids=new HashSet<String>();var groups=new HashMap<String,Integer>();
    int order=0;
    for(var source:input.items()) {
      if(!ids.add(source.id())) throw ApiException.bad("条目标识不能重复");
      if(source.occurredOn()!=null&&(source.occurredOn().getYear()<1||source.occurredOn().getYear()>9998)) throw ApiException.bad("日期超出支持范围");
      boolean photo="PHOTO".equals(source.kind());
      if(photo&&(source.fingerprint()==null||source.fingerprint().isBlank())) throw ApiException.bad("照片缺少文件指纹，请重新预览");
      if(!photo&&source.body().isBlank()) throw ApiException.bad("文字内容不能为空");
      String fingerprint=photo?source.fingerprint():digest(source.body().strip().replace("\r\n","\n").getBytes(StandardCharsets.UTF_8));
      boolean repeated=!seen.add(source.kind()+fingerprint);
      String date=source.occurredOn()==null?"undated":source.occurredOn().toString();
      String key=source.sourceKey()!=null?"record:"+source.sourceKey():photo?"photo:"+date+":"+(groups.getOrDefault(date,0)/6):"text:"+source.id();
      var value=new Item(source.id(),order++,source.kind(),source.filename(),fingerprint,source.occurredOn(),source.title(),source.body().strip().replace("\r\n","\n"),key,"PENDING",null,null);
      boolean skip=repeated||duplicate(job,value);
      if(photo&&!skip) groups.merge(date,1,Integer::sum);
      db.update("INSERT INTO data_migration_item(id,job_id,item_order,kind,filename,fingerprint,occurred_on,title,body,group_key,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        value.id(),id,value.order(),value.kind(),value.filename(),fingerprint,value.occurredOn(),value.title(),value.body(),key,skip?"DUPLICATE":"PENDING");
    }
    var grouped=items(id).stream().collect(java.util.stream.Collectors.groupingBy(Item::groupKey));
    for(var group:grouped.values()) {
      if(group.stream().filter(i->"PHOTO".equals(i.kind())&&!"DUPLICATE".equals(i.status())).count()>6||group.stream().filter(i->"TEXT".equals(i.kind())&&!"DUPLICATE".equals(i.status())).count()>1)
        throw ApiException.bad("每条归档记录最多包含一段正文和 6 张照片");
    }
    return view(job);
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public Job get(Long user,String id) { return view(owned(id,user,false)); }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public JobPage list(Long user,String cursor) {
    if(cursor!=null&&!cursor.matches("[a-f0-9-]{36}")) throw ApiException.bad("任务分页位置无效");
    var sql="SELECT j.* FROM data_migration_job j WHERE j.owner_id=? AND (j.circle_id IS NULL OR EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=j.circle_id AND m.user_id=j.owner_id))";
    var args=new ArrayList<Object>();args.add(user);
    if(cursor!=null) {sql+=" AND j.id<?";args.add(cursor);}
    var rows=db.query(sql+" ORDER BY j.id DESC LIMIT 21",MigrationService::row,args.toArray());
    var page=rows.subList(0,Math.min(20,rows.size()));
    return new JobPage(page.stream().map(this::view).toList(),rows.size()>20?page.getLast().id():null);
  }
  private Job view(Row row) {
    var values=items(row.id());int imported=0,skipped=0,photos=0;var records=new HashSet<Long>();
    for(var item:values) {
      if("DUPLICATE".equals(item.status())) skipped++;
      if("IMPORTED".equals(item.status())) {
        imported++;records.add(item.postId());if("PHOTO".equals(item.kind())) photos++;
      }
    }
    boolean intact=db.queryForObject("SELECT COUNT(*) FROM data_migration_item i LEFT JOIN post p ON p.id=i.post_id LEFT JOIN media_asset a ON a.id=i.media_id WHERE i.job_id=? AND i.status='IMPORTED' AND (p.id IS NULL OR p.author_id<>? OR p.deleted=TRUE OR p.moderation_hidden=TRUE OR (i.media_id IS NOT NULL AND (a.id IS NULL OR a.post_id IS NULL OR a.post_id<>i.post_id OR a.contribution_id IS NOT NULL)))",Long.class,row.id(),row.owner())==0;
    var current=counts(row.owner(),row.circle());var expected=new Counts(row.before().records()+records.size(),row.before().photos()+photos);
    var report=new Report(values.size(),imported,skipped,values.size()-imported-skipped,records.size(),photos,row.before(),current,expected,current.equals(expected)&&intact,intact);
    return new Job(row.id(),row.circle(),row.circle()==null?"仅自己":access.requireCircle(row.circle(),row.owner()).name,row.created(),values,report);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED,rollbackFor=Exception.class)
  public Job upload(Long user,String id,String itemId,MultipartFile file) throws IOException {
    var job=owned(id,user,true);
    var value=items(id).stream().filter(i->i.id().equals(itemId)).findFirst().orElseThrow(ApiException::notFound);
    if(!"PHOTO".equals(value.kind())) throw ApiException.bad("该条目不是照片");
    if(!"PENDING".equals(value.status())) return view(job);
    if(file.isEmpty()||file.getSize()>8L*1024*1024) throw ApiException.bad("请选择处理后 8 MiB 内的图片");
    byte[] bytes;try(var stream=file.getInputStream()) {bytes=stream.readNBytes(8*1024*1024+1);}
    if(bytes.length>8*1024*1024||!digest(bytes).equals(value.fingerprint())) throw ApiException.bad("所选照片与预览指纹不一致，请选择原文件");
    if(duplicate(job,value)) {db.update("UPDATE data_migration_item SET status='DUPLICATE' WHERE job_id=? AND id=?",id,itemId);return view(job);}
    var image=media.upload(user,file);
    db.update("UPDATE data_migration_item SET media_id=?,status='READY' WHERE job_id=? AND id=?",image.id(),id,itemId);
    return view(job);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED,rollbackFor=Exception.class)
  public Job commit(Long user,String id,Commit input) {
    var job=owned(id,user,true);
    var group=items(id).stream().filter(i->i.groupKey().equals(input.groupKey())).toList();
    if(group.isEmpty()) throw ApiException.notFound();
    var pending=new ArrayList<Item>();
    for(var value:group) if(!Set.of("IMPORTED","DUPLICATE").contains(value.status())) {
      if(duplicate(job,value)) {
        db.update("UPDATE data_migration_item SET status='DUPLICATE' WHERE job_id=? AND id=?",id,value.id());
      } else pending.add(value);
    }
    if(pending.isEmpty()) return view(job);
    if(pending.stream().anyMatch(i->"PHOTO".equals(i.kind())&&i.mediaId()==null)) throw ApiException.bad("这组照片尚未上传完整，请继续上传后重试");
    var first=pending.stream().filter(i->"TEXT".equals(i.kind())).findFirst().orElse(pending.getFirst());boolean photo="PHOTO".equals(first.kind());
    var imageIds=pending.stream().map(Item::mediaId).filter(Objects::nonNull).toList();
    String title=photo?(first.occurredOn()==null?"未注明日期的照片":first.occurredOn()+" 的照片"):first.title();
    String body=photo?pending.stream().map(i->i.body().isBlank()?i.filename():i.body()).reduce((a,b)->a+"\n"+b).orElse("导入的照片"):first.body();
    if(body.length()>10000) body=body.substring(0,10000);
    var captions=new LinkedHashMap<String,String>();for(var value:pending) if(value.mediaId()!=null) captions.put(value.mediaId(),value.body().isBlank()?value.filename():value.body().substring(0,Math.min(300,value.body().length())));
    var post=posts.create(user,new PostInput("NOTE",job.circle()==null?"SELF":"CIRCLE",job.circle(),title,body,first.occurredOn(),"","","",imageIds,List.of(),captions));
    for(var value:pending) db.update("UPDATE data_migration_item SET status='IMPORTED',post_id=? WHERE job_id=? AND id=?",post.id(),id,value.id());
    return view(job);
  }
}
