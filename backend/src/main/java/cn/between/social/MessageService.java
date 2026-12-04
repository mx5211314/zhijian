package cn.between.social;

import static cn.between.social.SocialContracts.*;
import cn.between.social.SocialContracts.Thread;
import cn.between.common.ApiException;
import cn.between.domain.UserBlock;
import cn.between.persistence.UserBlockMapper;
import cn.between.safety.ModerationProperties;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
public class MessageService {
  private final SocialRepository db;
  private final SocialPolicy policy;
  private final DiscoveryService discovery;
  private final UserBlockMapper blocks;
  private final ModerationProperties moderators;
  public MessageService(SocialRepository db, SocialPolicy policy, DiscoveryService discovery, UserBlockMapper blocks, ModerationProperties moderators) {
    this.db=db; this.policy=policy; this.discovery=discovery; this.blocks=blocks; this.moderators=moderators;
  }
  public record ConversationRow(Long id,Long lowerUserId,Long upperUserId,Long requesterId,String status,Long lowerReadId,Long upperReadId,LocalDateTime createdAt,LocalDateTime updatedAt) {}
  public record MessageRow(Long id,Long conversationId,Long senderId,String body,String requestKey,boolean removed,LocalDateTime createdAt) {}
  public record ReportRow(Long id,Long reporterId,Long messageId,Long targetUserId,String bodySnapshot,String reason,String details,String status,LocalDateTime createdAt,Long reviewerId,LocalDateTime reviewedAt,String reviewNote) {}

  public Preference settings(Long viewer) { return policy.preference(viewer); }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Preference settings(Long viewer,String mode) {
    if(!Set.of("REQUESTS","CIRCLE","NOBODY").contains(mode))throw ApiException.bad("请选择消息接收范围");
    policy.lock(viewer); policy.ensurePreference(viewer);
    db.update("UPDATE social_preference SET receive_mode=? WHERE user_id=?",mode,viewer);
    return settings(viewer);
  }
  public List<Person> contacts(Long viewer) {
    return db.list(Person.class,"SELECT DISTINCT u.id,u.display_name,u.avatar_color FROM app_user u JOIN circle_member n ON n.user_id=u.id JOIN circle_member m ON m.circle_id=n.circle_id JOIN circle c ON c.id=m.circle_id WHERE m.user_id=? AND u.id<>? AND c.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM user_block b WHERE (b.user_id=? AND b.blocked_user_id=u.id) OR (b.blocked_user_id=? AND b.user_id=u.id)) ORDER BY u.id LIMIT 200",viewer,viewer,viewer,viewer);
  }
  private ConversationRow owned(Long id,Long viewer,boolean lock) {
    var row=db.one(ConversationRow.class,"SELECT * FROM direct_conversation WHERE id=?"+(lock?" FOR UPDATE":""),id);
    if(row==null || (!viewer.equals(row.lowerUserId()) && !viewer.equals(row.upperUserId())))throw ApiException.notFound();
    return row;
  }
  private Long peer(ConversationRow row,Long viewer) {return viewer.equals(row.lowerUserId())?row.upperUserId():row.lowerUserId();}
  private boolean receivable(Long sender,Long recipient) {
    var mode=policy.preference(recipient).receiveMode();
    return policy.visible(sender,recipient) && !"NOBODY".equals(mode) && (!"CIRCLE".equals(mode) || policy.circleFriends(sender,recipient));
  }
  private Conversation view(ConversationRow row,Long viewer) {
    Long other=peer(row,viewer);
    long read=viewer.equals(row.lowerUserId())?row.lowerReadId():row.upperReadId();
    var last=db.one(MessageRow.class,"SELECT * FROM direct_message WHERE conversation_id=? ORDER BY id DESC LIMIT 1",row.id());
    return new Conversation(row.id(),policy.person(other),row.status(),!row.requesterId().equals(viewer),!policy.visible(viewer,other),"ACCEPTED".equals(row.status()) && receivable(viewer,other),db.count("SELECT COUNT(*) FROM direct_message WHERE conversation_id=? AND sender_id<>? AND id>?",row.id(),viewer,read),last==null?"":last.removed()?"该消息已被移除":last.body().substring(0,Math.min(last.body().length(),80)),row.updatedAt());
  }
  private record ConversationCursor(LocalDateTime updatedAt,long id) {}
  private String conversationToken(ConversationRow row) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(("1|"+row.updatedAt()+"|"+row.id()).getBytes(StandardCharsets.UTF_8));
  }
  private ConversationCursor conversationCursor(Long viewer,Long cursor,String token) {
    if(token!=null) {
      ConversationCursor parsed;
      try {
        if(token.length()>200)throw new IllegalArgumentException();
        var parts=new String(Base64.getUrlDecoder().decode(token),StandardCharsets.UTF_8).split("\\|",-1);
        if(parts.length!=3 || !"1".equals(parts[0]))throw new IllegalArgumentException();
        parsed=new ConversationCursor(LocalDateTime.parse(parts[1]),Long.parseLong(parts[2]));
        if(parsed.id()<=0)throw new IllegalArgumentException();
      } catch(IllegalArgumentException | DateTimeException error) {
        throw ApiException.bad("聊天列表分页参数无效，请刷新列表");
      }
      owned(parsed.id(),viewer,false);
      return parsed;
    }
    policy.cursor(cursor);
    if(cursor==null)return null;
    var row=owned(cursor,viewer,false);
    return new ConversationCursor(row.updatedAt(),row.id());
  }
  public ConversationPage conversations(Long viewer,Long cursor) {return conversations(viewer,cursor,null);}
  public ConversationPage conversations(Long viewer,Long cursor,String pageToken) {
    var boundary=conversationCursor(viewer,cursor,pageToken);
    String sql="SELECT * FROM direct_conversation WHERE (lower_user_id=? OR upper_user_id=?)";
    var args=new ArrayList<Object>(List.of(viewer,viewer));
    if(boundary!=null) {
      sql+=" AND (updated_at<? OR (updated_at=? AND id<?))";
      args.add(boundary.updatedAt());args.add(boundary.updatedAt());args.add(boundary.id());
    }
    var rows=db.list(ConversationRow.class,sql+" ORDER BY updated_at DESC,id DESC LIMIT 21",args.toArray());
    var last=rows.size()>20?rows.get(19):null;
    return new ConversationPage(rows.stream().limit(20).map(row->view(row,viewer)).toList(),last==null?null:last.id(),last==null?null:conversationToken(last));
  }
  public Thread thread(Long id,Long viewer,Long before) {
    policy.cursor(before);
    var row=owned(id,viewer,false);
    var messages=db.list(MessageRow.class,"SELECT * FROM direct_message WHERE conversation_id=? AND id<? ORDER BY id DESC LIMIT 41",id,before==null?Long.MAX_VALUE:before);
    var result=new ArrayList<>(messages.stream().limit(40).map(m->new Message(m.id(),m.senderId().equals(viewer),m.removed()?"该消息已被移除":m.body(),m.removed(),m.createdAt())).toList());
    Collections.reverse(result);
    return new Thread(view(row,viewer),result,messages.size()>40?messages.get(39).id():null);
  }
  private void validateSend(String body,String key) {
    if(body==null || body.isBlank() || body.strip().length()>2000)throw ApiException.bad("消息应为 1—2000 字");
    if(key==null || !key.matches("[0-9a-f-]{36}"))throw ApiException.bad("请刷新后重试发送");
  }
  private MessageRow retry(Long sender,String key) { return db.one(MessageRow.class,"SELECT * FROM direct_message WHERE sender_id=? AND request_key=?",sender,key); }
  private void rate(Long sender) {
    policy.limit(db.count("SELECT COUNT(*) FROM direct_message WHERE sender_id=? AND created_at>=?",sender,policy.now().minusMinutes(1))>=30,"消息发送较快，请稍后再试");
  }
  private void insert(ConversationRow row,Long sender,String body,String key) {
    rate(sender); var now=policy.now();
    db.insert("INSERT INTO direct_message(conversation_id,sender_id,body,request_key,created_at) VALUES(?,?,?,?,?)",row.id(),sender,body.strip(),key,now);
    db.update("UPDATE direct_conversation SET updated_at=? WHERE id=?",now,row.id());
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Thread start(Long viewer,StartInput input) {
    validateSend(input.body(),input.requestKey());
    if((input.targetUserId()==null)==(input.authorKey()==null))throw ApiException.bad("请选择一位圈友或公开作者");
    Long target=input.targetUserId()!=null?input.targetUserId():policy.authorId(input.authorKey());
    if(viewer.equals(target))throw ApiException.bad("不能给自己发私信");
    policy.lock(viewer,target);
    var previous=retry(viewer,input.requestKey());
    if(previous!=null) {
      var row=owned(previous.conversationId(),viewer,false);
      if(!target.equals(peer(row,viewer)) || !input.body().strip().equals(previous.body()))throw policy.conflict("发送编号已用于其他消息");
      return thread(row.id(),viewer,null);
    }
    if(!receivable(viewer,target))throw ApiException.notFound();
    boolean friends=policy.circleFriends(viewer,target);
    if(input.targetUserId()!=null && !friends)throw ApiException.notFound();
    if(input.authorKey()!=null && !discovery.activeAuthor(target,viewer))throw ApiException.notFound();
    long lower=Math.min(viewer,target),upper=Math.max(viewer,target);
    var row=db.one(ConversationRow.class,"SELECT * FROM direct_conversation WHERE lower_user_id=? AND upper_user_id=? FOR UPDATE",lower,upper);
    if(row==null) {
      if(!friends)policy.limit(db.count("SELECT COUNT(*) FROM direct_conversation WHERE requester_id=? AND created_at>=?",viewer,policy.now().toLocalDate().atStartOfDay())>=5,"今天发起的聊天已达上限，请等待对方回复");
      long id=db.insert("INSERT INTO direct_conversation(lower_user_id,upper_user_id,requester_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?)",lower,upper,viewer,friends?"ACCEPTED":"PENDING",policy.now(),policy.now());
      row=owned(id,viewer,true);
    } else if(!"ACCEPTED".equals(row.status()))throw policy.conflict("该会话尚未接收或已拒收，不能重复发送申请");
    insert(row,viewer,input.body(),input.requestKey());
    return thread(row.id(),viewer,null);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Thread send(Long id,Long viewer,SendInput input) {
    validateSend(input.body(),input.requestKey());
    var snapshot=owned(id,viewer,false);
    policy.lock(viewer,peer(snapshot,viewer));
    var row=owned(id,viewer,true);
    var previous=retry(viewer,input.requestKey());
    if(previous!=null) {
      if(!id.equals(previous.conversationId()) || !input.body().strip().equals(previous.body()))throw policy.conflict("发送编号已用于其他消息");
      return thread(id,viewer,null);
    }
    if(!"ACCEPTED".equals(row.status()) || !receivable(viewer,peer(row,viewer)))throw policy.conflict("当前会话不能发送消息");
    insert(row,viewer,input.body(),input.requestKey());return thread(id,viewer,null);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public Thread decide(Long id,Long viewer,String action) {
    var snapshot=owned(id,viewer,false);policy.lock(viewer,peer(snapshot,viewer));var row=owned(id,viewer,true);
    String status=switch(action) {case "ACCEPT"->"ACCEPTED";case "DECLINE"->"DECLINED";case "REFUSE"->"REFUSED";default->throw ApiException.bad("请选择接收或拒收");};
    if(row.status().equals(status) && (!row.requesterId().equals(viewer) || action.equals("REFUSE")))return thread(id,viewer,null);
    if(action.equals("REFUSE")) {
      if(!Set.of("ACCEPTED","PENDING").contains(row.status()))throw policy.conflict("会话已经关闭");
    } else if(!"PENDING".equals(row.status()) || row.requesterId().equals(viewer))throw ApiException.notFound();
    if(action.equals("ACCEPT") && !policy.visible(viewer,peer(row,viewer)))throw ApiException.notFound();
    db.update("UPDATE direct_conversation SET status=? WHERE id=?",status,id);return thread(id,viewer,null);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void read(Long id,Long viewer,Long messageId) {
    var row=owned(id,viewer,true);
    if(db.count("SELECT COUNT(*) FROM direct_message WHERE id=? AND conversation_id=?",messageId,id)==0)throw ApiException.notFound();
    var column=viewer.equals(row.lowerUserId())?"lower_read_id":"upper_read_id";
    db.update("UPDATE direct_conversation SET "+column+"=GREATEST("+column+",?) WHERE id=?",messageId,id);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void block(Long id,Long viewer) {
    var row=owned(id,viewer,false);Long target=peer(row,viewer);policy.lock(viewer,target);
    if(blocks.selectCount(new QueryWrapper<UserBlock>().eq("user_id",viewer).eq("blocked_user_id",target))>0)return;
    if(blocks.selectCount(new QueryWrapper<UserBlock>().eq("user_id",viewer))>=200)throw ApiException.bad("屏蔽名单最多 200 个账号");
    var block=new UserBlock();block.userId=viewer;block.blockedUserId=target;block.createdAt=policy.now();blocks.insert(block);
  }
  private ReportView reportView(ReportRow row) {return new ReportView(row.id(),row.messageId(),row.reason(),row.details(),row.status(),row.reviewNote(),row.createdAt());}
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public ReportView report(Long viewer,ReportInput input) {
    policy.lock(viewer);
    var message=db.one(MessageRow.class,"SELECT * FROM direct_message WHERE id=?",input.messageId());
    if(message==null || message.senderId().equals(viewer))throw ApiException.notFound();owned(message.conversationId(),viewer,false);
    var existing=db.one(ReportRow.class,"SELECT * FROM direct_message_report WHERE reporter_id=? AND message_id=?",viewer,message.id());
    if(existing!=null)return reportView(existing);
    if(!Set.of("SPAM","HARASSMENT","PRIVACY","OTHER").contains(input.reason()))throw ApiException.bad("请选择举报原因");
    String details=input.details()==null?"":input.details().strip();if(details.length()>1000)throw ApiException.bad("举报说明最多 1000 字");
    policy.limit(db.count("SELECT COUNT(*) FROM direct_message_report WHERE reporter_id=? AND created_at>=?",viewer,policy.now().toLocalDate().atStartOfDay())>=20,"今天的举报已达上限");
    long id=db.insert("INSERT INTO direct_message_report(reporter_id,message_id,target_user_id,body_snapshot,reason,details,created_at) VALUES(?,?,?,?,?,?,?)",viewer,message.id(),message.senderId(),message.body(),input.reason(),details,policy.now());
    return reportView(db.one(ReportRow.class,"SELECT * FROM direct_message_report WHERE id=?",id));
  }
  public Page<ReportView> reports(Long viewer,Long cursor) {
    policy.cursor(cursor);var rows=db.list(ReportRow.class,"SELECT * FROM direct_message_report WHERE reporter_id=? AND id<? ORDER BY id DESC LIMIT 21",viewer,cursor==null?Long.MAX_VALUE:cursor);
    return new Page<>(rows.stream().limit(20).map(this::reportView).toList(),rows.size()>20?rows.get(19).id():null);
  }
  public Page<ReviewItem> reviewQueue(Long viewer,Long cursor) {
    if(!moderators.permits(viewer))throw ApiException.forbidden();policy.cursor(cursor);
    var rows=db.list(ReportRow.class,"SELECT * FROM direct_message_report WHERE status='PENDING' AND reporter_id<>? AND target_user_id<>? AND id<? ORDER BY id DESC LIMIT 21",viewer,viewer,cursor==null?Long.MAX_VALUE:cursor);
    return new Page<>(rows.stream().limit(20).map(r->new ReviewItem(reportView(r),r.bodySnapshot())).toList(),rows.size()>20?rows.get(19).id():null);
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void review(Long id,Long viewer,ReviewInput input) {
    if(!moderators.permits(viewer))throw ApiException.forbidden();
    var row=db.one(ReportRow.class,"SELECT * FROM direct_message_report WHERE id=? FOR UPDATE",id);
    if(row==null || viewer.equals(row.reporterId()) || viewer.equals(row.targetUserId()))throw ApiException.notFound();
    if(!Set.of("REMOVE","DISMISS").contains(input.action()) || input.note()==null || input.note().isBlank() || input.note().length()>500)throw ApiException.bad("请填写有效的审核决定和说明");
    String status=input.action().equals("REMOVE")?"ACTIONED":"DISMISSED";
    if(!row.status().equals("PENDING")) { if(row.status().equals(status))return; throw policy.conflict("举报已处理"); }
    if(input.action().equals("REMOVE"))db.update("UPDATE direct_message SET removed=TRUE WHERE id=?",row.messageId());
    db.update("UPDATE direct_message_report SET status=?,reviewer_id=?,reviewed_at=?,review_note=? WHERE id=?",status,viewer,policy.now(),input.note().strip(),id);
  }
}
