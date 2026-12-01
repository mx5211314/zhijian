package cn.between.memorybook;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.MediaView;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import static cn.between.memorybook.MemoryBookStore.*;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class MemoryBookService {
  private final MemoryBookStore store;
  private final AccessPolicy access;
  private final PostService postService;
  private final PostMapper posts;
  private final AppUserMapper users;
  private final MediaService media;
  private final BlockPolicy blocks;
  private final ObjectMapper json;
  public MemoryBookService(MemoryBookStore store, AccessPolicy access, PostService postService, PostMapper posts,
    AppUserMapper users, MediaService media, BlockPolicy blocks, ObjectMapper json) {
    this.store=store; this.access=access; this.postService=postService; this.posts=posts;
    this.users=users; this.media=media; this.blocks=blocks; this.json=json;
  }
  public record SourceView(Long id,long revision,String title,String body,LocalDate occurredOn,String timeLabel,
    Long circleId,List<MediaView> images) {}
  public record SourcePage(List<SourceView> items,Long nextCursor) {}
  public record Summary(Long id,String kind,String title,String status,Long circleId,boolean owner,boolean invited,long revision,LocalDateTime updatedAt) {}
  public record EntryView(Long id,Long postId,String title,String body,String chapter,LocalDate occurredOn,String timeLabel,
    String authorName,List<MediaView> images,List<MediaView> availableImages,boolean available) {}
  public record SubmissionView(Long id,Long authorId,String authorName,String status,SourceView source,boolean available) {}
  public record InviteView(Long userId,String displayName) {}
  public record Detail(Summary book,String description,LocalDate from,LocalDate to,String coverMediaId,List<EntryView> entries,
    List<SubmissionView> submissions,List<InviteView> invitations,boolean canEdit,boolean canSubmit,boolean canShare,
    List<String> participants,String coverTheme) {}

  static void range(LocalDate from,LocalDate to) {
    if ((from==null)!=(to==null) || (from!=null && (from.isAfter(to)||from.getYear()<1||to.getYear()>9999)))
      throw ApiException.bad("请选择完整、有效的起止日期");
  }
  static ApiException conflict() { return new ApiException(HttpStatus.CONFLICT,"REVISION_CONFLICT","内容已更新，请重新打开后再操作"); }
  private void revision(Book b,long revision) { if(b.revision()!=revision) throw conflict(); }
  private Book readable(Long id,Long user) {
    store.refreshSources();
    var b=store.find(id);
    if(b==null || !blocks.visible(user,b.ownerId())) throw ApiException.notFound();
    if(b.circleId()!=null) { access.requireCircle(b.circleId(),user); access.requireCircle(b.circleId(),b.ownerId()); }
    if(!b.ownerId().equals(user) && !("SHARED".equals(b.status()) && b.circleId()!=null) && !store.invited(id,user)) throw ApiException.notFound();
    return b;
  }
  private Book writable(Long id,Long user,boolean owner) {
    var snapshot=readable(id,user);
    if(snapshot.circleId()!=null) access.requireActive(snapshot.circleId(),user);
    var b=store.lock(id);
    readable(id,user);
    if(owner && !b.ownerId().equals(user)) throw ApiException.forbidden();
    return b;
  }
  private Summary summary(Book b,Long user) {
    return new Summary(b.id(),b.kind(),b.title(),b.status(),b.circleId(),b.ownerId().equals(user),store.invited(b.id(),user),b.revision(),b.updatedAt());
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<Summary> list(Long user) {
    return store.db.query("SELECT b.* FROM memory_book b WHERE (b.owner_id=? OR EXISTS(SELECT 1 FROM memory_book_invitation i WHERE i.book_id=b.id AND i.user_id=?) OR b.status='SHARED') AND (b.circle_id IS NULL AND b.owner_id=? OR EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=b.circle_id AND m.user_id=?) AND EXISTS(SELECT 1 FROM circle_member o WHERE o.circle_id=b.circle_id AND o.user_id=b.owner_id)) AND NOT EXISTS(SELECT 1 FROM user_block x WHERE (x.user_id=? AND x.blocked_user_id=b.owner_id) OR (x.user_id=b.owner_id AND x.blocked_user_id=?)) ORDER BY b.id DESC LIMIT 100",
      MemoryBookStore::book,user,user,user,user,user,user).stream().map(b->summary(b,user)).toList();
  }
  private QueryWrapper<Post> sourceQuery(Long user,Long circle,LocalDate from,LocalDate to,String search) {
    store.refreshSources();
    range(from,to);
    var q=postService.readableQuery(user,circle).eq("deleted",false).eq("author_id",user);
    if(from!=null) q.ge("occurred_on",from).le("occurred_on",to);
    if(search!=null && !search.isBlank()) {
      if(search.length()>100) throw ApiException.bad("搜索词最多 100 字");
      q.and(w->w.like("title",search.strip()).or().like("body",search.strip()));
    }
    return q;
  }
  SourceView sourceView(Post p,Long user) {
    return new SourceView(p.id,p.revision,p.title,p.body,p.occurredOn,p.timeLabel,p.circleId,media.images(p.id,null,user));
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public SourcePage sources(Long user,Long circle,LocalDate from,LocalDate to,String search,Long cursor) {
    var q=sourceQuery(user,circle,from,to,search);
    if(cursor!=null) q.lt("id",cursor);
    var rows=posts.selectList(q.orderByDesc("id").last("LIMIT 31"));
    var page=rows.subList(0,Math.min(30,rows.size()));
    return new SourcePage(page.stream().map(p->sourceView(p,user)).toList(),rows.size()>30?page.getLast().id:null);
  }
  public Detail create(Long user,MemoryBookInputs.Create input) {
    range(input.from(),input.to());
    if(input.title().isBlank()) throw ApiException.bad("请填写标题");
    if(!"TOPIC".equals(input.kind()) && input.from()==null) throw ApiException.bad("回顾需要选择时间范围");
    if(input.circleId()!=null) access.requireActive(input.circleId(),user);
    if(store.db.queryForObject("SELECT COUNT(*) FROM memory_book WHERE owner_id=?",Long.class,user)>=100) throw ApiException.bad("最多保存 100 本，请先整理旧回忆册");
    List<Post> selected=input.generate()?posts.selectList(sourceQuery(user,input.circleId(),input.from(),input.to(),null).orderByAsc("occurred_on","id").last("LIMIT 101")):List.of();
    if(selected.size()>100) throw ApiException.bad("记录超过 100 条，请缩小时间或圈子范围");
    if(input.generate() && selected.isEmpty()) throw ApiException.bad("这个范围还没有本人记录，请调整范围或新建空白专题册");
    var id=store.insert("INSERT INTO memory_book(owner_id,circle_id,kind,title,from_date,to_date,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,'DRAFT',0,?,?)",
      user,input.circleId(),input.kind(),input.title().strip(),input.from(),input.to(),now(),now());
    int order=0; for(var p:selected) addEntry(id,p,user,order++);
    return detail(id,user);
  }
  private long addEntry(Long book,Post p,Long user,int order) {
    var ids=media.images(p.id,null,user).stream().map(MediaView::id).toList();
    return store.insert("INSERT INTO memory_book_entry(book_id,post_id,source_revision,title,body,chapter,media_ids,sort_order) VALUES(?,?,?,?,?,?,?,?)",
      book,p.id,p.revision,p.title,p.body,p.occurredOn==null?"日期待补":p.occurredOn.toString().substring(0,7),encode(ids),order);
  }
  private Post usable(Book b,Long postId,long sourceRevision,Long viewer) {
    if(store.db.queryForObject("SELECT COUNT(*) FROM post WHERE id=? AND deleted=FALSE",Long.class,postId)!=1) throw ApiException.notFound();
    var p=access.requirePost(postId,viewer);
    access.requirePost(postId,b.ownerId());
    if(!Objects.equals(b.circleId(),p.circleId) && b.circleId()!=null) throw ApiException.notFound();
    if(b.circleId()==null && !p.authorId.equals(b.ownerId())) throw ApiException.notFound();
    if(p.circleId!=null && !access.isMember(p.circleId,p.authorId)) throw ApiException.notFound();
    if(p.revision!=sourceRevision) throw conflict();
    return p;
  }
  private List<String> decode(String value) {
    try { return json.readValue(value,new TypeReference<List<String>>(){}); } catch(Exception e) { throw new IllegalStateException("回忆册照片数据无效",e); }
  }
  private String encode(List<String> value) { try { return json.writeValueAsString(value); } catch(Exception e) { throw new IllegalStateException(e); } }
  private List<MediaView> photos(Post p,Long viewer,List<String> ids) {
    var allowed=media.images(p.id,null,viewer);
    if(new HashSet<>(ids).size()!=ids.size()) throw ApiException.bad("照片不能重复");
    var result=new ArrayList<MediaView>();
    for(var id:ids) result.add(allowed.stream().filter(m->m.id().equals(id)).findFirst().orElseThrow(ApiException::notFound));
    return result;
  }
  private EntryView entryView(Book b,Entry e,Long user) {
    try {
      var p=usable(b,e.postId(),e.sourceRevision(),user);
      return new EntryView(e.id(),p.id,e.title(),e.body(),e.chapter(),p.occurredOn,p.timeLabel,users.selectById(p.authorId).displayName,
        photos(p,user,decode(e.mediaIds())),media.images(p.id,null,user),true);
    } catch(ApiException ex) {
      return new EntryView(e.id(),null,"来源已变更或不可用","","",null,"","",List.of(),List.of(),false);
    }
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public Detail detail(Long id,Long user) {
    var b=readable(id,user);
    boolean owner=b.ownerId().equals(user), shared="SHARED".equals(b.status());
    boolean active=b.circleId()==null || "ACTIVE".equals(access.requireCircle(b.circleId(),user).status);
    var entries=owner||shared?store.entries(id).stream().map(e->entryView(b,e,user)).toList():List.<EntryView>of();
    var cover=b.coverMediaId()!=null && entries.stream().filter(EntryView::available).flatMap(e->e.images().stream()).anyMatch(m->m.id().equals(b.coverMediaId()))?b.coverMediaId():null;
    var submissions=new ArrayList<SubmissionView>();
    for(var s:store.submissions(id)) {
      if(!owner && !s.authorId().equals(user)) continue;
      if("WITHDRAWN".equals(s.status())) {
        submissions.add(new SubmissionView(s.id(),s.authorId(),"圈友",s.status(),null,false));
        continue;
      }
      try {
        var p=usable(b,s.postId(),s.sourceRevision(),user);
        if(!blocks.visible(user,s.authorId())) continue;
        submissions.add(new SubmissionView(s.id(),s.authorId(),users.selectById(s.authorId()).displayName,s.status(),sourceView(p,user),true));
      } catch(ApiException ex) {
        if(owner || s.authorId().equals(user)) submissions.add(new SubmissionView(s.id(),s.authorId(),"圈友",s.status(),null,false));
      }
    }
    var invited=owner?store.db.query("SELECT i.user_id,u.display_name FROM memory_book_invitation i JOIN app_user u ON u.id=i.user_id JOIN circle_member m ON m.user_id=i.user_id AND m.circle_id=? WHERE i.book_id=?",
      (r,n)->new InviteView(r.getLong(1),r.getString(2)),b.circleId(),id).stream().filter(i->blocks.visible(user,i.userId())).toList():List.<InviteView>of();
    var presentation=store.db.queryForMap("SELECT participants_json,cover_theme FROM memory_book WHERE id=?",id);
    return new Detail(summary(b,user),owner||shared?b.description():"",b.from(),b.to(),cover,entries,submissions,invited,owner&&active,!owner&&active&&store.invited(id,user),owner&&active&&b.circleId()!=null,
      owner||shared?decode((String)presentation.get("participants_json")):List.of(),(String)presentation.get("cover_theme"));
  }
  public Detail edit(Long id,Long user,MemoryBookInputs.Edit input) {
    var b=writable(id,user,true); revision(b,input.revision());
    var old=store.entries(id); var seen=new HashSet<Long>(); var retained=new HashSet<String>();
    int order=0;
    for(var item:input.entries()) {
      if(!seen.add(item.id())) throw ApiException.bad("条目不能重复");
      var entry=old.stream().filter(e->e.id().equals(item.id())).findFirst().orElseThrow(ApiException::notFound);
      var p=usable(b,entry.postId(),entry.sourceRevision(),user);
      photos(p,user,item.mediaIds()); retained.addAll(item.mediaIds());
      store.db.update("UPDATE memory_book_entry SET title=?,body=?,chapter=?,media_ids=?,sort_order=? WHERE id=? AND book_id=?",
        item.title().strip(),item.body().strip(),item.chapter().strip(),encode(item.mediaIds()),order++,item.id(),id);
    }
    if(input.coverMediaId()!=null && !retained.contains(input.coverMediaId())) throw ApiException.bad("封面必须来自保留条目的照片");
    for(var e:old) if(!seen.contains(e.id())) {
      store.db.update("UPDATE memory_book_submission SET status='REJECTED',entry_id=NULL WHERE entry_id=?",e.id());
      store.db.update("DELETE FROM memory_book_entry WHERE id=?",e.id());
    }
    store.db.update("UPDATE memory_book SET title=?,description=?,cover_media_id=? WHERE id=?",input.title().strip(),input.description().strip(),input.coverMediaId(),id);
    if(input.participants()!=null) {
      var names=input.participants().stream().map(String::strip).distinct().toList();
      if(names.size()>30 || names.stream().anyMatch(n->n.isBlank()||n.length()>40)) throw ApiException.bad("参与人最多 30 位，每位署名最多 40 字");
      store.db.update("UPDATE memory_book SET participants_json=? WHERE id=?",encode(names),id);
    }
    if(input.coverTheme()!=null) {
      if(!Set.of("FOREST","PAPER","OCEAN").contains(input.coverTheme())) throw ApiException.bad("请选择有效的封面配色");
      store.db.update("UPDATE memory_book SET cover_theme=? WHERE id=?",input.coverTheme(),id);
    }
    store.touch(id); return detail(id,user);
  }
  public Detail add(Long id,Long user,MemoryBookInputs.Source input) {
    var b=writable(id,user,true); revision(b,input.revision());
    var p=usable(b,input.postId(),input.sourceRevision(),user);
    if(!p.authorId.equals(user)) throw ApiException.forbidden();
    var entries=store.entries(id);
    if(entries.size()>=100) throw ApiException.bad("每本最多 100 条记录");
    if(entries.stream().anyMatch(e->e.postId().equals(p.id))) throw ApiException.bad("这条记录已经在册中");
    addEntry(id,p,user,entries.stream().mapToInt(Entry::sortOrder).max().orElse(-1)+1);
    store.touch(id); return detail(id,user);
  }
  public Detail confirm(Long id,Long user,MemoryBookInputs.Confirm input) {
    var b=writable(id,user,true); revision(b,input.revision());
    if(!input.confirmed()) throw ApiException.bad("请本人确认内容");
    if(input.share() && b.circleId()==null) throw ApiException.bad("跨圈或个人回忆册仅可保存给自己");
    var entries=store.entries(id); if(entries.isEmpty()) throw ApiException.bad("请先加入真实记录");
    for(var e:entries) { var p=usable(b,e.postId(),e.sourceRevision(),user); photos(p,user,decode(e.mediaIds())); }
    store.db.update("UPDATE memory_book SET status=?,revision=revision+1,updated_at=? WHERE id=?",input.share()?"SHARED":"SAVED",now(),id);
    return detail(id,user);
  }
  public void delete(Long id,Long user,long revision) { var b=writable(id,user,true); revision(b,revision); store.db.update("DELETE FROM memory_book WHERE id=?",id); }
  public Detail invite(Long id,Long user,MemoryBookInputs.Invitation input) {
    var b=writable(id,user,true); revision(b,input.revision());
    if(b.circleId()==null || input.userId().equals(user)) throw ApiException.bad("请选择同圈的其他圈友");
    access.requireCircle(b.circleId(),input.userId());
    if(!blocks.visible(user,input.userId())) throw ApiException.notFound();
    if(!store.invited(id,input.userId())) store.db.update("INSERT INTO memory_book_invitation(book_id,user_id,created_at) VALUES(?,?,?)",id,input.userId(),now());
    store.db.update("UPDATE memory_book SET revision=revision+1,updated_at=? WHERE id=?",now(),id);
    return detail(id,user);
  }
  public Detail submit(Long id,Long user,MemoryBookInputs.Submission input) {
    var b=writable(id,user,false);
    if(b.ownerId().equals(user)||!store.invited(id,user)) throw ApiException.forbidden();
    var p=usable(b,input.postId(),input.sourceRevision(),user);
    if(!user.equals(p.authorId)) throw ApiException.forbidden();
    var existing=store.submissions(id).stream().filter(s->s.postId().equals(p.id)).findFirst();
    if(existing.isPresent()) {
      var s=existing.get(); if(Set.of("PENDING","ACCEPTED").contains(s.status())) throw ApiException.bad("已经提交过这条记录");
      store.db.update("UPDATE memory_book_submission SET status='PENDING',source_revision=?,entry_id=NULL,output_allowed=? WHERE id=?",p.revision,input.outputAllowed(),s.id());
    } else {
      if(store.submissions(id).size()>=100) throw ApiException.bad("每本最多接收 100 条补充");
      store.insert("INSERT INTO memory_book_submission(book_id,post_id,author_id,source_revision,status,created_at,output_allowed) VALUES(?,?,?,?,'PENDING',?,?)",id,p.id,user,p.revision,now(),input.outputAllowed());
    }
    // 待审核补充不改变已确认版本，也不会提前暴露给圈友。
    return detail(id,user);
  }
  public Detail decide(Long id,Long submissionId,Long user,MemoryBookInputs.Decision input) {
    var b=writable(id,user,true); revision(b,input.revision());
    var s=store.submissions(id).stream().filter(x->x.id().equals(submissionId)).findFirst().orElseThrow(ApiException::notFound);
    if(!"PENDING".equals(s.status())) throw conflict();
    Long entry=null;
    if(input.accept()) {
      var p=usable(b,s.postId(),s.sourceRevision(),user);
      var entries=store.entries(id); if(entries.size()>=100) throw ApiException.bad("每本最多 100 条记录");
      entry=addEntry(id,p,user,entries.stream().mapToInt(Entry::sortOrder).max().orElse(-1)+1);
      store.touch(id);
    } else store.db.update("UPDATE memory_book SET revision=revision+1,updated_at=? WHERE id=?",now(),id);
    store.db.update("UPDATE memory_book_submission SET status=?,entry_id=? WHERE id=?",input.accept()?"ACCEPTED":"REJECTED",entry,s.id());
    return detail(id,user);
  }
  public Detail withdraw(Long id,Long submissionId,Long user) {
    writable(id,user,false);
    var s=store.submissions(id).stream().filter(x->x.id().equals(submissionId)&&x.authorId().equals(user)).findFirst().orElseThrow(ApiException::notFound);
    if(s.entryId()!=null) { store.db.update("DELETE FROM memory_book_entry WHERE id=?",s.entryId()); store.touch(id); }
    store.db.update("UPDATE memory_book_submission SET status='WITHDRAWN',entry_id=NULL WHERE id=?",s.id());
    return detail(id,user);
  }
}
