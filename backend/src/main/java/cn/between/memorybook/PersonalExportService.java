package cn.between.memorybook;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PersonalExportService {
  private static final long MAX_BYTES=64L*1024*1024;
  private final Set<Long> running=ConcurrentHashMap.newKeySet();
  private final Semaphore slots=new Semaphore(2);
  private final MemoryBookStore store;
  private final AccessPolicy access;
  private final cn.between.content.PostService postService;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final MediaAssetMapper assets;
  private final MediaService media;
  private final BlockPolicy blocks;
  private final ObjectMapper json;
  public PersonalExportService(MemoryBookStore store,AccessPolicy access,cn.between.content.PostService postService,
    PostMapper posts,ContributionMapper contributions,MediaAssetMapper assets,MediaService media,BlockPolicy blocks,ObjectMapper json) {
    this.store=store;this.access=access;this.postService=postService;this.posts=posts;this.contributions=contributions;
    this.assets=assets;this.media=media;this.blocks=blocks;this.json=json;
  }
  public record ConsentView(Long contributionId,Long postId,String body,long revision,boolean allowed,
    boolean available,boolean canGrant,boolean canRevoke) {}
  public record ConsentPage(List<ConsentView> items,Long nextCursor) {}
  public record Photo(String id,String path,int width,int height) {}
  public record Addition(Long id,Long postId,Long authorId,String body,LocalDate occurredOn,LocalDateTime createdAt,List<Photo> images) {}
  public record Record(Long id,Long circleId,String kind,String title,String body,LocalDate occurredOn,String timeLabel,
    String location,String linkUrl,LocalDateTime createdAt,LocalDateTime updatedAt,List<Photo> images,List<Addition> contributions) {}
  public record Archive(int schemaVersion,OffsetDateTime exportedAt,Long ownerId,MemoryBookInputs.Export scope,
    List<Record> records,List<Addition> ownContributions) {}

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<ConsentView> consents(Long user) {
    return consents(user,null).items();
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public ConsentPage consents(Long user,Long cursor) {
    store.refreshSources();
    // 已有授权即使来源不可读也保留撤回入口；正文只在当前成员和屏蔽规则允许时返回。
    var readable="c.deleted=FALSE AND c.moderation_hidden=FALSE AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND p.author_id<>c.author_id AND p.visibility='CIRCLE' AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id=c.author_id) AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id=p.author_id) AND NOT EXISTS(SELECT 1 FROM user_block b WHERE (b.user_id=c.author_id AND b.blocked_user_id=p.author_id) OR (b.user_id=p.author_id AND b.blocked_user_id=c.author_id))";
    var sql="SELECT v.* FROM (SELECT c.id,c.post_id,c.body,c.revision,p.author_id AS owner_id,s.status AS circle_status,g.grantee_id,g.source_revision AS consent_revision,CASE WHEN "+readable+" THEN TRUE ELSE FALSE END AS available FROM contribution c JOIN post p ON p.id=c.post_id LEFT JOIN circle s ON s.id=p.circle_id LEFT JOIN personal_export_consent g ON g.contribution_id=c.id WHERE c.author_id=?) v WHERE (v.available=TRUE OR v.grantee_id IS NOT NULL)";
    var args=new ArrayList<Object>();args.add(user);
    if(cursor!=null) {sql+=" AND v.id<?";args.add(cursor);}
    var rows=store.db.query(sql+" ORDER BY v.id DESC LIMIT 31",(r,n)->{
      boolean available=r.getBoolean("available"),granted=r.getObject("grantee_id")!=null;
      long revision=r.getLong("revision");
      boolean allowed=available&&granted&&r.getLong("grantee_id")==r.getLong("owner_id")&&r.getLong("consent_revision")==revision;
      return new ConsentView(r.getLong("id"),r.getLong("post_id"),available?r.getString("body"):"",revision,allowed,available,
        available&&"ACTIVE".equals(r.getString("circle_status")),granted);
    },args.toArray());
    var page=List.copyOf(rows.subList(0,Math.min(30,rows.size())));
    return new ConsentPage(page,rows.size()>30?page.getLast().contributionId():null);
  }
  boolean authorized(Contribution c,Long grantee) {
    return store.db.queryForObject("SELECT COUNT(*) FROM personal_export_consent WHERE contribution_id=? AND grantee_id=? AND source_revision=?",
      Long.class,c.id,grantee,c.revision)>0;
  }
  private boolean livePost(Long id) { return store.db.queryForObject("SELECT COUNT(*) FROM post WHERE id=? AND deleted=FALSE",Long.class,id)==1; }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void consent(Long id,Long user,MemoryBookInputs.Consent input) {
    store.refreshSources();
    if(!input.allowed()) {
      // 撤回只校验原作者，不让逻辑删除过滤器挡住授权清理；与授予操作共用主记录锁。
      var source=store.db.query("SELECT post_id FROM contribution WHERE id=? AND author_id=?",(r,n)->r.getLong(1),id,user);
      if(source.isEmpty()) throw ApiException.notFound();
      store.db.queryForList("SELECT id FROM post WHERE id=? FOR UPDATE",Long.class,source.getFirst());
      store.db.update("DELETE FROM personal_export_consent WHERE contribution_id=?",id);
      return;
    }
    var snapshot=contributions.selectById(id);
    if(snapshot==null||!user.equals(snapshot.authorId)) throw ApiException.notFound();
    if(!livePost(snapshot.postId)) throw ApiException.notFound();
    // 先锁圈子和主记录，与记录 / 补充编辑保持相同顺序，避免授予旧修订。
    var p=access.requireWritablePost(snapshot.postId,user);
    var c=contributions.lockById(id);
    if(c==null||!user.equals(c.authorId)||Boolean.TRUE.equals(c.moderationHidden)||store.db.queryForObject("SELECT COUNT(*) FROM contribution WHERE id=? AND deleted=FALSE",Long.class,id)!=1) throw ApiException.notFound();
    if(c.revision.longValue()!=input.revision()) throw MemoryBookService.conflict();
    if(p.authorId.equals(user)) throw ApiException.bad("自己的内容无需另行授权");
    store.db.update("DELETE FROM personal_export_consent WHERE contribution_id=?",id);
    if(input.allowed()) {
      access.requireCircle(p.circleId,p.authorId);
      if(!blocks.visible(user,p.authorId)) throw ApiException.notFound();
      store.db.update("INSERT INTO personal_export_consent(contribution_id,grantee_id,source_revision,granted_at) VALUES(?,?,?,?)",id,p.authorId,c.revision,MemoryBookStore.now());
    }
  }
  private boolean inRange(Post p,MemoryBookInputs.Export input) {
    if(input.circleId()!=null && !input.circleId().equals(p.circleId)) return false;
    if(p.occurredOn==null) return input.includeUndated();
    return input.from()==null||(!p.occurredOn.isBefore(input.from())&&!p.occurredOn.isAfter(input.to()));
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public byte[] export(Long user,MemoryBookInputs.Export input) throws IOException {
    store.refreshSources();
    if(!input.confirmed()) throw ApiException.bad("请确认导出范围与个人数据下载");
    MemoryBookService.range(input.from(),input.to());
    if(input.circleId()!=null) access.requireCircle(input.circleId(),user);
    if(!running.add(user)) throw busy();
    if(!slots.tryAcquire()) { running.remove(user); throw busy(); }
    try { return pack(user,input); } finally { slots.release();running.remove(user); }
  }
  private ApiException busy() { return new ApiException(HttpStatus.TOO_MANY_REQUESTS,"EXPORT_BUSY","导出正在处理中，请稍后再试"); }
  private byte[] pack(Long user,MemoryBookInputs.Export input) throws IOException {
    var q=postService.readableQuery(user,input.circleId()).eq("deleted",false).eq("author_id",user);
    if(input.from()!=null) q.and(w->{ w.between("occurred_on",input.from(),input.to()); if(input.includeUndated()) w.or().isNull("occurred_on"); });
    else if(!input.includeUndated()) q.isNotNull("occurred_on");
    var own=posts.selectList(q.orderByAsc("id").last("LIMIT 501"));
    if(own.size()>500) throw ApiException.bad("记录超过 500 条，请缩小导出范围");
    var ownAdditions=new ArrayList<Contribution>();
    // 范围、成员与屏蔽必须在 LIMIT 前生效，避免扫描全部圈内记录或静默截断。
    var sql=new StringBuilder("SELECT c.id FROM contribution c JOIN post p ON p.id=c.post_id WHERE c.author_id=? AND c.deleted=FALSE AND c.moderation_hidden=FALSE AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND ((p.visibility='SELF' AND p.author_id=?) OR (p.visibility='CIRCLE' AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id=?))) AND NOT EXISTS(SELECT 1 FROM user_block x WHERE (x.user_id=? AND x.blocked_user_id=p.author_id) OR (x.user_id=p.author_id AND x.blocked_user_id=?))");
    var args=new ArrayList<Object>(List.of(user,user,user,user,user));
    if(input.circleId()!=null) { sql.append(" AND p.circle_id=?");args.add(input.circleId()); }
    if(input.from()!=null) { sql.append(input.includeUndated()?" AND (p.occurred_on BETWEEN ? AND ? OR p.occurred_on IS NULL)":" AND p.occurred_on BETWEEN ? AND ?");args.add(input.from());args.add(input.to()); }
    else if(!input.includeUndated()) sql.append(" AND p.occurred_on IS NOT NULL");
    sql.append(" ORDER BY c.id LIMIT 501");
    for(var id:store.db.query(sql.toString(),(r,n)->r.getLong(1),args.toArray())) ownAdditions.add(contributions.selectById(id));
    if(ownAdditions.size()>500) throw ApiException.bad("本人补充超过 500 条，请缩小导出范围");
    var bytes=new ByteArrayOutputStream();
    try(var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)) {
      var photos=new LinkedHashMap<String,Photo>();long[] used={0};
      var records=new ArrayList<Record>();int additionCount=ownAdditions.size();
      for(var p:own) {
        var nested=new ArrayList<Addition>();
        if(input.includeAuthorizedContributions()) {
          var candidates=contributions.selectList(new QueryWrapper<Contribution>().eq("post_id",p.id).eq("deleted",false).eq("moderation_hidden",false).ne("author_id",user)
            .notInSql("author_id",blocks.excludedSql(user)).inSql("author_id","SELECT user_id FROM circle_member WHERE circle_id="+(p.circleId==null?-1:p.circleId.longValue()))
            .inSql("id","SELECT c.id FROM contribution c JOIN personal_export_consent g ON g.contribution_id=c.id AND g.source_revision=c.revision WHERE g.grantee_id="+user.longValue()).orderByAsc("id").last("LIMIT 501"));
          for(var c:candidates) if(authorized(c,user)) {
            if(++additionCount>500) throw ApiException.bad("授权补充超过 500 条，请缩小导出范围");
            nested.add(addition(c,p,user,zip,photos,used));
          }
        }
        records.add(new Record(p.id,p.circleId,p.kind,p.title,p.body,p.occurredOn,p.timeLabel,p.location,p.linkUrl,p.createdAt,p.updatedAt,
          images(p.id,null,user,zip,photos,used),nested));
      }
      var additions=new ArrayList<Addition>();
      for(var c:ownAdditions) {
        var p=access.requirePost(c.postId,user);
        additions.add(addition(c,p,user,zip,photos,used));
      }
      if(records.isEmpty()&&additions.isEmpty()) throw ApiException.bad("所选范围没有可导出的本人记录或补充");
      var archive=new Archive(1,OffsetDateTime.now(ZoneOffset.UTC),user,input,records,additions);
      put(zip,"records.json",json.writerWithDefaultPrettyPrinter().writeValueAsBytes(archive));
      put(zip,"records.html",html(archive).getBytes(StandardCharsets.UTF_8));
      put(zip,"README.txt",("之间 · 个人数据导出\n打开 records.html 离线阅读；records.json 保留结构化日期与正文；photos/ 保存重新编码后的原图。\n事情发生日期为空表示原记录未注明，createdAt / updatedAt 为 UTC。\n不含他人主文、评论、密码、恢复码、邮箱、成员名单。本人补充和已另行授权的补充分开标记。\n下载文件由本人保管；已下载的副本无法通过撤回授权远程删除。\n").getBytes(StandardCharsets.UTF_8));
    }
    return bytes.toByteArray();
  }
  private Addition addition(Contribution c,Post p,Long user,ZipOutputStream zip,Map<String,Photo> photos,long[] used) throws IOException {
    access.requireContribution(c.id,p.id,user);
    return new Addition(c.id,p.id,c.authorId,c.body,p.occurredOn,c.createdAt,images(p.id,c.id,user,zip,photos,used));
  }
  private List<Photo> images(Long postId,Long contribution,Long user,ZipOutputStream zip,Map<String,Photo> photos,long[] used) throws IOException {
    var result=new ArrayList<Photo>();
    for(var image:media.images(postId,contribution,user)) {
      if(!photos.containsKey(image.id())) {
        var asset=media.readable(image.id(),user);
        if(!postId.equals(asset.postId)||!Objects.equals(contribution,asset.contributionId)) throw ApiException.notFound();
        if(asset.fileSize<0||asset.fileSize>MAX_BYTES-used[0]) throw ApiException.bad("图片总量超过 64 MiB，请缩小导出范围");
        byte[] content;
        try(var stream=media.storage().read(asset.storageKey).getInputStream()) { content=stream.readNBytes((int)asset.fileSize.longValue()+1); }
        if(content.length!=asset.fileSize.longValue()) throw ApiException.bad("有图片缺失或已变化，请整理该记录后重试");
        used[0]+=content.length;
        var path="photos/photo-"+(photos.size()+1)+("image/png".equals(asset.contentType)?".png":".jpg");
        put(zip,path,content);photos.put(asset.id,new Photo(asset.id,path,asset.width,asset.height));
      }
      result.add(photos.get(image.id()));
    }
    return result;
  }
  private void put(ZipOutputStream zip,String name,byte[] content) throws IOException { zip.putNextEntry(new ZipEntry(name));zip.write(content);zip.closeEntry(); }
  private static String esc(String value) { return value==null?"":value.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;"); }
  private static void imageHtml(StringBuilder s,List<Photo> images) { for(var p:images) s.append("<img loading=\"lazy\" alt=\"记录照片\" src=\"").append(p.path()).append("\">"); }
  private static String html(Archive archive) {
    var s=new StringBuilder("<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'\"><title>我的记录 · 之间</title><style>body{max-width:860px;margin:40px auto;padding:0 20px;background:#faf8f2;color:#263e35;font:16px/1.8 system-ui}article{border-top:1px solid #d6ddd7;padding:24px 0}p{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%;max-height:520px;margin:8px 0}aside{border-left:3px solid #a5bbad;padding-left:16px}</style><h1>我的记录</h1>");
    for(var p:archive.records()) {
      s.append("<article><h2>").append(esc(p.title().isBlank()?"一段日常":p.title())).append("</h2><p>").append(p.occurredOn()==null?"未注明日期":p.occurredOn()).append("</p><p>").append(esc(p.body())).append("</p>");
      imageHtml(s,p.images());
      for(var c:p.contributions()) {s.append("<aside><h3>单独授权的补充</h3><p>").append(esc(c.body())).append("</p>");imageHtml(s,c.images());s.append("</aside>");}
      s.append("</article>");
    }
    s.append("<h2>我写的补充</h2>");
    for(var c:archive.ownContributions()) {s.append("<article><p>原记录 #").append(c.postId()).append(" · ").append(c.occurredOn()==null?"未注明日期":c.occurredOn()).append("</p><p>").append(esc(c.body())).append("</p>");imageHtml(s,c.images());s.append("</article>");}
    return s.append("</html>").toString();
  }
}
