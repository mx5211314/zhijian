package cn.between.shareditem;

import static cn.between.shareditem.SharedItemContracts.*;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.time.*;
import java.util.*;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Service
public class SharedItemService {
  private final SharedItemMapper items;
  private final SharedItemLoanMapper loans;
  private final SharedItemHandoverMapper handovers;
  private final SharedItemPhotoMapper photoRows;
  private final SharedItemNoticeMapper notices;
  private final SharedItemPhotos photos;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final ObjectMapper json;
  public SharedItemService(SharedItemMapper items, SharedItemLoanMapper loans, SharedItemHandoverMapper handovers,
      SharedItemPhotoMapper photoRows, SharedItemNoticeMapper notices, SharedItemPhotos photos,
      AppUserMapper users, AccessPolicy access, BlockPolicy blocks, ObjectMapper json) {
    this.items=items; this.loans=loans; this.handovers=handovers; this.photoRows=photoRows; this.notices=notices;
    this.photos=photos; this.users=users; this.access=access; this.blocks=blocks; this.json=json;
  }
  public static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  public static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Shanghai")); }

  @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
  public ItemPage list(Long circleId, Long userId, String filter, String search, Long cursor) {
    var circle=access.requireCircle(circleId,userId);
    if (!Set.of("all","available","mine","borrowed").contains(filter)) throw ApiException.bad("请选择有效的物品范围");
    if (cursor!=null && cursor<=0) throw ApiException.bad("物品分页位置无效");
    if (search!=null && search.length()>80) throw ApiException.bad("搜索内容最多 80 字");
    var q=new QueryWrapper<SharedItem>().eq("circle_id",circleId).eq("deleted",false)
      .notInSql("owner_id",blocks.excludedSql(userId)).notInSql("custodian_id",blocks.excludedSql(userId));
    if (filter.equals("mine")) q.eq("owner_id",userId);
    if (filter.equals("available")) q.notExists("SELECT 1 FROM shared_item_loan l WHERE l.item_id=shared_item.id AND l.status IN ('APPROVED','BORROWED')")
      .exists("SELECT 1 FROM circle_member cm WHERE cm.circle_id=shared_item.circle_id AND cm.user_id=shared_item.owner_id")
      .exists("SELECT 1 FROM circle_member cm WHERE cm.circle_id=shared_item.circle_id AND cm.user_id=shared_item.custodian_id");
    if (filter.equals("borrowed")) q.exists("SELECT 1 FROM shared_item_loan l WHERE l.item_id=shared_item.id AND l.borrower_id="+userId.longValue()+" AND l.status IN ('PENDING','APPROVED','BORROWED')");
    if (search!=null && !search.isBlank()) q.apply("name LIKE {0} ESCAPE '!'", "%"+search.strip().replace("!","!!").replace("%","!%").replace("_","!_")+"%");
    if (cursor!=null) q.lt("id",cursor);
    var rows=items.selectList(q.orderByDesc("id").last("LIMIT 13"));
    var page=rows.subList(0,Math.min(12,rows.size()));
    return new ItemPage(page.stream().map(i->itemView(i,circle,userId)).toList(),rows.size()>12?page.getLast().id:null);
  }

  @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
  public Detail detail(Long circleId, Long id, Long userId) {
    var circle=access.requireCircle(circleId,userId); var item=readable(items.selectById(id),circleId,userId);
    var q=new QueryWrapper<SharedItemLoan>().eq("item_id",id).notInSql("borrower_id",blocks.excludedSql(userId));
    if (!manager(item,userId)) q.eq("borrower_id",userId);
    // 有效借用优先，防止旧待审申请淹没正在进行的交接。
    var rows=loans.selectList(q.orderByAsc("CASE WHEN status IN ('APPROVED','BORROWED') THEN 0 ELSE 1 END").orderByDesc("id").last("LIMIT 50"));
    var ids=rows.stream().map(l->l.id).toList();
    var events=ids.isEmpty()?List.<SharedItemHandover>of():handovers.selectList(new QueryWrapper<SharedItemHandover>()
      .in("loan_id",ids).notInSql("actor_id",blocks.excludedSql(userId)).orderByDesc("id").last("LIMIT 100"));
    return new Detail(itemView(item,circle,userId),rows.stream().map(l->loanView(l,item,circle,userId)).toList(),events.stream().map(h->
      new HandoverView(h.id,h.loanId,h.kind,h.note,person(h.actorId),h.previousDueOn,h.dueOn,h.createdAt.atOffset(ZoneOffset.UTC),photoViews(item.id,h.id))).toList());
  }

  @Transactional(isolation=Isolation.READ_COMMITTED, rollbackFor=IOException.class)
  public ItemView create(Long circleId, Long userId, Registration input, List<MultipartFile> files) throws IOException {
    var circle=access.requireActive(circleId,userId); metadata(input.name(),input.description(),input.custodianId(),circleId,userId); key(input.requestKey());
    var prepared=photos.prepare(files); var hash=hash(input.name().strip(),input.description().strip(),input.custodianId(),fingerprints(prepared));
    var existing=items.selectOne(new QueryWrapper<SharedItem>().eq("circle_id",circleId).eq("owner_id",userId).eq("request_key",input.requestKey()));
    if (existing!=null) {
      if (Boolean.TRUE.equals(existing.deleted) || !hash.equals(existing.requestHash)) throw conflict("这次登记已使用，请刷新后重新登记");
      return itemView(existing,circle,userId);
    }
    var item=new SharedItem(); item.circleId=circleId; item.ownerId=userId; item.custodianId=input.custodianId();
    item.name=input.name().strip(); item.description=input.description().strip(); item.revision=0L; item.deleted=false;
    item.requestKey=input.requestKey(); item.requestHash=hash; item.createdAt=item.updatedAt=now(); items.insert(item);
    photos.save(item.id,null,userId,prepared); return itemView(item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED, rollbackFor=IOException.class)
  public ItemView edit(Long circleId, Long id, Long userId, Edit input, List<MultipartFile> files) throws IOException {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); owner(item,userId); version(input.revision(),item.revision);
    metadata(input.name(),input.description(),input.custodianId(),circleId,userId);
    if (!item.custodianId.equals(input.custodianId()) && active(item.id)!=null) throw conflict("借用结束后再更换保管人");
    if (!input.replacePhotos() && files!=null && !files.isEmpty()) throw ApiException.bad("替换照片时请确认更新照片");
    var prepared=photos.prepare(files);
    if (input.replacePhotos()) { photos.removeItemPhotos(item.id); photos.save(item.id,null,userId,prepared); }
    item.name=input.name().strip(); item.description=input.description().strip(); item.custodianId=input.custodianId();
    item.revision++; item.updatedAt=now(); items.updateById(item); return itemView(item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void delete(Long circleId, Long id, Long userId, Long revision) {
    access.requireActive(circleId,userId); var item=locked(circleId,id,userId); owner(item,userId); version(revision,item.revision);
    if (loans.selectCount(new QueryWrapper<SharedItemLoan>().eq("item_id",id).in("status","PENDING","APPROVED","BORROWED"))>0)
      throw conflict("请先处理待审申请或完成借还，再移除物品");
    item.deleted=true; item.revision++; item.updatedAt=now(); items.updateById(item);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public LoanView apply(Long circleId, Long id, Long userId, Application input) {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); key(input.requestKey());
    dates(input.startsOn(),input.dueOn()); text(input.note(),1000,true);
    var hash=hash(input.startsOn(),input.dueOn(),input.note().strip());
    var existing=loans.selectOne(new QueryWrapper<SharedItemLoan>().eq("item_id",id).eq("borrower_id",userId).eq("request_key",input.requestKey()));
    if (existing!=null) {
      if (!hash.equals(existing.requestHash)) throw conflict("这次申请已使用，请重新填写");
      return loanView(existing,item,circle,userId);
    }
    if (item.ownerId.equals(userId)) throw ApiException.bad("不能申请借用自己登记的物品");
    if (input.startsOn().isBefore(today())) throw ApiException.bad("借用日期不能早于今天");
    participants(item,null);
    if (active(id)!=null) throw conflict("物品已保留或借出，请归还后再申请");
    if (loans.selectCount(new QueryWrapper<SharedItemLoan>().eq("item_id",id).eq("borrower_id",userId).eq("status","PENDING"))>0)
      throw conflict("你已提交申请，等物主确认即可");
    var loan=new SharedItemLoan(); loan.itemId=id; loan.borrowerId=userId; loan.startsOn=input.startsOn(); loan.dueOn=input.dueOn();
    loan.note=input.note().strip(); loan.status="PENDING"; loan.revision=0L; loan.requestKey=input.requestKey(); loan.requestHash=hash;
    loan.createdAt=loan.updatedAt=now(); loans.insert(loan); notify(item,loan,"REQUEST",Set.of(item.ownerId),"REQUEST",null);
    return loanView(loan,item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public LoanView decide(Long circleId, Long id, Long loanId, Long userId, Decision input) {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); owner(item,userId); var loan=lockedLoan(item,loanId,userId);
    version(input.revision(),loan.revision);
    if (!"PENDING".equals(loan.status)) throw conflict("申请状态已变更，请刷新后查看");
    if (input.approved()==null) throw ApiException.bad("请明确同意或拒绝");
    if (input.approved()) {
      participants(item,loan);
      if (loan.dueOn.isBefore(today())) throw ApiException.bad("预计归还日期已过，请借用人重新申请");
      if (active(id)!=null) throw conflict("这件物品已有有效借用，不能重复出借");
    }
    loan.status=input.approved()?"APPROVED":"REJECTED"; save(loan);
    notify(item,loan,input.approved()?"APPROVED":"REJECTED",Set.of(loan.borrowerId),"DECISION",null);
    return loanView(loan,item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public LoanView cancel(Long circleId, Long id, Long loanId, Long userId, Version input) {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); var loan=lockedLoan(item,loanId,userId);
    if (!item.ownerId.equals(userId) && !loan.borrowerId.equals(userId)) throw ApiException.forbidden();
    version(input.revision(),loan.revision);
    if (!Set.of("PENDING","APPROVED").contains(loan.status)) throw conflict("借出后请记录归还交接，不能直接取消");
    loan.status="CANCELLED"; save(loan);
    notify(item,loan,"CANCELLED",Set.of(loan.borrowerId,item.ownerId),"CANCEL",null);
    return loanView(loan,item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED, rollbackFor=IOException.class)
  public LoanView handover(Long circleId, Long id, Long loanId, Long userId, Handover input, List<MultipartFile> files) throws IOException {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); var loan=lockedLoan(item,loanId,userId);
    if (!manager(item,userId)) throw ApiException.forbidden();
    text(input.note(),1000,false); key(input.requestKey());
    if (!Set.of("OUT","RETURN").contains(input.kind())) throw ApiException.bad("请选择借出或归还交接");
    var prepared=photos.prepare(files); var hash=hash(userId,input.kind(),input.note().strip(),fingerprints(prepared));
    var existing=handovers.selectOne(new QueryWrapper<SharedItemHandover>().eq("loan_id",loanId).eq("request_key",input.requestKey()));
    if (existing!=null) {
      if (!hash.equals(existing.requestHash)) throw conflict("这次交接已登记，请刷新后查看");
      return loanView(loan,item,circle,userId);
    }
    version(input.revision(),loan.revision); boolean out=input.kind().equals("OUT");
    if (!(out?"APPROVED":"BORROWED").equals(loan.status)) throw conflict("借用状态已变更，请刷新后重新交接");
    if (out) {
      participants(item,loan);
      if (today().isBefore(loan.startsOn)) throw ApiException.bad("还没到约定借用日");
      if (loan.dueOn.isBefore(today())) throw ApiException.bad("预计归还日已过，请先延长时间");
    }
    var event=new SharedItemHandover(); event.loanId=loanId; event.actorId=userId; event.kind=input.kind(); event.note=input.note().strip();
    event.requestKey=input.requestKey(); event.requestHash=hash; event.createdAt=now(); handovers.insert(event); photos.save(id,event.id,userId,prepared);
    loan.status=out?"BORROWED":"RETURNED"; save(loan);
    notify(item,loan,out?"BORROWED":"RETURNED",Set.of(loan.borrowerId,item.ownerId),"HANDOVER:"+event.id,null);
    return loanView(loan,item,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public LoanView extend(Long circleId, Long id, Long loanId, Long userId, Extension input) {
    var circle=access.requireActive(circleId,userId); var item=locked(circleId,id,userId); owner(item,userId); var loan=lockedLoan(item,loanId,userId);
    version(input.revision(),loan.revision); text(input.note(),1000,false); dates(loan.startsOn,input.dueOn());
    if (!Set.of("APPROVED","BORROWED").contains(loan.status)) throw conflict("只有待交接或借出的物品可以延期");
    if (!input.dueOn().isAfter(loan.dueOn) || input.dueOn().isBefore(today())) throw ApiException.bad("新的归还日需晚于原日期，且不能早于今天");
    var event=new SharedItemHandover(); event.loanId=loanId; event.actorId=userId; event.kind="EXTEND"; event.note=input.note().strip();
    event.previousDueOn=loan.dueOn; event.dueOn=input.dueOn(); event.createdAt=now(); event.requestKey=UUID.randomUUID().toString(); event.requestHash=hash(input.dueOn(),input.note());
    handovers.insert(event); loan.dueOn=input.dueOn(); save(loan);
    notify(item,loan,"EXTENDED",Set.of(loan.borrowerId),"EXTEND:"+event.id,loan.dueOn);
    return loanView(loan,item,circle,userId);
  }

  public record PhotoFile(Resource resource, String contentType, long size) {}
  @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
  public PhotoFile photo(Long circleId, Long id, String photoId, Long userId) throws IOException {
    access.requireCircle(circleId,userId); var item=readable(items.selectById(id),circleId,userId); var photo=photoRows.selectById(photoId);
    if (photo==null || !id.equals(photo.itemId) || !blocks.visible(userId,photo.uploaderId)) throw ApiException.notFound();
    if (photo.handoverId!=null) {
      var event=handovers.selectById(photo.handoverId); if (event==null) throw ApiException.notFound();
      readableLoan(loans.selectById(event.loanId),item,userId);
    }
    return new PhotoFile(photos.read(photo.storageKey),photo.contentType,photo.fileSize);
  }

  @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
  public List<NoticeView> notices(Long userId, Long circleId) {
    if (circleId!=null) access.requireCircle(circleId,userId);
    return notices.selectList(visibleNoticeQuery(userId,circleId).orderByDesc("id").last("LIMIT 50")).stream().map(n->{
      var loan=loans.selectById(n.loanId); var item=items.selectById(loan.itemId);
      return new NoticeView(n.id,item.circleId,item.id,item.name,loan.id,n.kind,n.dueOn,n.readAt!=null,n.createdAt.atOffset(ZoneOffset.UTC));
    }).toList();
  }

  public List<Long> unreadNoticeIds(Long userId) {
    return notices.selectList(visibleNoticeQuery(userId,null).select("id").isNull("read_at").orderByAsc("id"))
      .stream().map(n->n.id).toList();
  }
  public long unreadNoticeCount(Long userId) {
    return notices.selectCount(visibleNoticeQuery(userId,null).isNull("read_at"));
  }

  private QueryWrapper<SharedItemNotice> visibleNoticeQuery(Long userId, Long circleId) {
    var q=new QueryWrapper<SharedItemNotice>().eq("recipient_id",userId).exists("SELECT 1 FROM shared_item_loan l JOIN shared_item i ON i.id=l.item_id JOIN circle_member cm ON cm.circle_id=i.circle_id AND cm.user_id="+userId.longValue()+
      " WHERE l.id=shared_item_notice.loan_id AND i.deleted=FALSE AND (i.owner_id="+userId.longValue()+" OR i.custodian_id="+userId.longValue()+" OR l.borrower_id="+userId.longValue()+")"+
      " AND i.owner_id NOT IN ("+blocks.excludedSql(userId)+") AND i.custodian_id NOT IN ("+blocks.excludedSql(userId)+") AND l.borrower_id NOT IN ("+blocks.excludedSql(userId)+")"+
      " AND (shared_item_notice.kind <> 'DUE' OR (l.status='BORROWED' AND l.due_on=shared_item_notice.due_on))"+(circleId==null?"":" AND i.circle_id="+circleId.longValue()));
    return q;
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void readNotice(Long userId, Long id) {
    var n=notices.selectById(id);
    if (n==null || !userId.equals(n.recipientId)) throw ApiException.notFound();
    var loan=loans.selectById(n.loanId); if (loan==null) throw ApiException.notFound();
    var item=items.selectById(loan.itemId); if (item==null) throw ApiException.notFound();
    access.requireCircle(item.circleId,userId); readable(item,item.circleId,userId); readableLoan(loan,item,userId);
    if ("DUE".equals(n.kind) && (!"BORROWED".equals(loan.status) || !loan.dueOn.equals(n.dueOn))) throw ApiException.notFound();
    notices.update(null,new UpdateWrapper<SharedItemNotice>().eq("id",id).isNull("read_at").set("read_at",now()));
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void remindOne(Long loanId, LocalDate date) {
    var initial=loans.selectById(loanId); if (initial==null) return;
    var first=items.selectById(initial.itemId); if (first==null || Boolean.TRUE.equals(first.deleted)) return;
    cn.between.domain.Circle circle;
    try { circle=access.requireActive(first.circleId,first.ownerId); } catch (ApiException ignored) { return; }
    var item=items.lockById(first.id); var loan=loans.lockById(loanId);
    if (item==null || Boolean.TRUE.equals(item.deleted) || loan==null || !"BORROWED".equals(loan.status) || loan.dueOn.isAfter(date)) return;
    notify(item,loan,"DUE",Set.of(item.ownerId,loan.borrowerId),"DUE:"+loan.dueOn,loan.dueOn);
  }

  private void notify(SharedItem item, SharedItemLoan loan, String kind, Set<Long> recipients, String eventKey, LocalDate dueOn) {
    for (var recipient:recipients) {
      if (!access.isMember(item.circleId,recipient) || !blocks.visible(recipient,item.ownerId) || !blocks.visible(recipient,item.custodianId) || !blocks.visible(recipient,loan.borrowerId)) continue;
      if (notices.selectCount(new QueryWrapper<SharedItemNotice>().eq("loan_id",loan.id).eq("recipient_id",recipient).eq("event_key",eventKey))>0) continue;
      var n=new SharedItemNotice(); n.loanId=loan.id; n.recipientId=recipient; n.kind=kind; n.eventKey=eventKey; n.dueOn=dueOn; n.createdAt=now(); notices.insert(n);
    }
  }
  private SharedItem readable(SharedItem item, Long circleId, Long userId) {
    if (item==null || Boolean.TRUE.equals(item.deleted) || !circleId.equals(item.circleId) || !blocks.visible(userId,item.ownerId) || !blocks.visible(userId,item.custodianId)) throw ApiException.notFound();
    return item;
  }
  private SharedItem locked(Long circleId, Long id, Long userId) { return readable(items.lockById(id),circleId,userId); }
  private SharedItemLoan readableLoan(SharedItemLoan loan, SharedItem item, Long userId) {
    if (loan==null || !item.id.equals(loan.itemId) || !blocks.visible(userId,loan.borrowerId) || (!manager(item,userId) && !loan.borrowerId.equals(userId))) throw ApiException.notFound();
    return loan;
  }
  private SharedItemLoan lockedLoan(SharedItem item, Long loanId, Long userId) { return readableLoan(loans.lockById(loanId),item,userId); }
  private SharedItemLoan active(Long id) { return loans.selectOne(new QueryWrapper<SharedItemLoan>().eq("item_id",id).in("status","APPROVED","BORROWED").last("LIMIT 1")); }
  private boolean manager(SharedItem item, Long userId) { return item.ownerId.equals(userId) || item.custodianId.equals(userId); }
  private void owner(SharedItem item, Long userId) { if (!item.ownerId.equals(userId)) throw ApiException.forbidden(); }
  private void participants(SharedItem item, SharedItemLoan loan) {
    if (!access.isMember(item.circleId,item.ownerId) || !access.isMember(item.circleId,item.custodianId) ||
        loan!=null && (!access.isMember(item.circleId,loan.borrowerId) || !blocks.visible(item.ownerId,loan.borrowerId) || !blocks.visible(item.custodianId,loan.borrowerId)))
      throw ApiException.bad("物主、保管人和借用人需为当前可互动圈友");
  }
  private Person person(Long id) { var u=users.selectById(id); return new Person(id,u==null?"已离开的圈友":u.displayName); }
  private ItemView itemView(SharedItem item, cn.between.domain.Circle circle, Long userId) {
    var active=active(item.id); boolean writable="ACTIVE".equals(circle.status);
    boolean ready=access.isMember(item.circleId,item.ownerId) && access.isMember(item.circleId,item.custodianId);
    boolean pending=loans.selectCount(new QueryWrapper<SharedItemLoan>().eq("item_id",item.id).eq("borrower_id",userId).eq("status","PENDING"))>0;
    return new ItemView(item.id,item.circleId,item.name,item.description,person(item.ownerId),person(item.custodianId),active==null?(ready?"AVAILABLE":"UNAVAILABLE"):(active.status.equals("BORROWED")?"BORROWED":"RESERVED"),
      item.revision,photoViews(item.id,null),writable && item.ownerId.equals(userId),writable && ready && active==null && !pending && !item.ownerId.equals(userId),writable);
  }
  private LoanView loanView(SharedItemLoan loan, SharedItem item, cn.between.domain.Circle circle, Long userId) {
    boolean write="ACTIVE".equals(circle.status), isOwner=item.ownerId.equals(userId), isManager=manager(item,userId), pending="PENDING".equals(loan.status), approved="APPROVED".equals(loan.status), borrowed="BORROWED".equals(loan.status);
    return new LoanView(loan.id,person(loan.borrowerId),loan.startsOn,loan.dueOn,loan.note,loan.status,loan.revision,borrowed && loan.dueOn.isBefore(today()),
      write && isOwner && pending,write && (isOwner || loan.borrowerId.equals(userId)) && (pending || approved),write && isManager && approved,
      write && isManager && borrowed,write && isOwner && (approved || borrowed));
  }
  private List<Photo> photoViews(Long itemId, Long handoverId) { return photos.rows(itemId,handoverId).stream().map(p->new Photo(p.id,"/api/circles/"+items.selectById(itemId).circleId+"/shared-items/"+itemId+"/photos/"+p.id,p.width,p.height)).toList(); }
  private void metadata(String name, String description, Long custodian, Long circleId, Long userId) {
    text(name,80,false); text(description,2000,true);
    if (custodian==null || !access.isMember(circleId,custodian) || !blocks.visible(userId,custodian)) throw ApiException.bad("请选择当前圈友作为保管人");
  }
  private void dates(LocalDate start, LocalDate due) { if (start==null || due==null || due.isBefore(start) || due.isAfter(today().plusYears(5))) throw ApiException.bad("归还日期需不早于借用日期，且不超过未来五年"); }
  private void text(String value, int max, boolean blank) { if (value==null || value.length()>max || !blank && value.isBlank()) throw ApiException.bad("请填写完整且不超过字数限制的内容"); }
  private void key(String key) { if (key==null || !key.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) throw ApiException.bad("请求标识无效，请刷新后重试"); }
  private void version(Long expected, Long actual) { if (expected==null || !expected.equals(actual)) throw conflict("内容已被更新，请刷新后重试"); }
  private void save(SharedItemLoan loan) { loan.revision++; loan.updatedAt=now(); loans.updateById(loan); }
  private String hash(Object... values) { try { return SharedItemPhotos.sha(json.writeValueAsBytes(values)); } catch (IOException e) { throw new IllegalStateException(e); } }
  private List<String> fingerprints(List<SharedItemPhotos.Prepared> files) { return files.stream().map(SharedItemPhotos.Prepared::sha256).toList(); }
  private ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT,"CONFLICT",message); }
}
