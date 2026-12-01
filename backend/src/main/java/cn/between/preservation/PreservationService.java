package cn.between.preservation;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.persistence.*;
import cn.between.auth.VerificationMailer;
import cn.between.notification.NotificationMailSender;
import cn.between.content.RecordTrashService;
import cn.between.safety.BlockPolicy;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;
import static cn.between.preservation.PreservationContracts.*;
import static cn.between.preservation.PreservationRepository.*;

@Service
public class PreservationService {
  private final PreservationRepository rows;
  private final JdbcTemplate db;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final PasswordEncoder passwords;
  private final VerificationMailer mail;
  private final AccountArchiveService archives;
  private final NotificationMailSender reminderMailer;
  private final RecordTrashService trash;
  private final PreservationFileCleanupService fileCleanup;
  private final TransactionTemplate lifecycleTransaction;
  public PreservationService(PreservationRepository rows,JdbcTemplate db,AppUserMapper users,AccessPolicy access,BlockPolicy blocks,
      PasswordEncoder passwords,VerificationMailer mail,AccountArchiveService archives,NotificationMailSender reminderMailer,RecordTrashService trash,
      PreservationFileCleanupService fileCleanup,
      org.springframework.transaction.PlatformTransactionManager transactionManager){
    this.rows=rows;this.db=db;this.users=users;this.access=access;this.blocks=blocks;this.passwords=passwords;this.mail=mail;this.archives=archives;this.reminderMailer=reminderMailer;this.trash=trash;this.fileCleanup=fileCleanup;
    this.lifecycleTransaction=new TransactionTemplate(transactionManager);
    this.lifecycleTransaction.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_READ_COMMITTED);
    this.lifecycleTransaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }
  public Status status(Long user){var a=rows.ensure(user);return new Status(a.state(),utc(a.lastActiveAt()),utc(a.deleteAfter()),a.revision());}
  public Settings settings(Long user){return view(rows.ensure(user));}
  private Settings view(PreservationRepository.Account a){
    var user=users.selectById(a.userId());return new Settings(a.state(),utc(a.lastActiveAt()),a.remindersEnabled(),a.reminderDays(),
      a.emailReminders(),a.notifyContacts(),a.retentionDays(),utc(a.retentionEnabledAt()),utc(a.deleteAfter()),a.revision(),
      mail.enabled(),user!=null&&user.emailAddress!=null&&user.emailVerifiedAt!=null);
  }
  @Transactional
  public Settings update(Long user,SettingsInput input){
    var a=rows.lock(user);requireActive(a);
    if(input==null||input.revision()==null||input.revision()!=a.revision())throw conflict();
    if(!Set.of(90,180,365).contains(input.reminderDays())||!Set.of(0,365,1095,1825).contains(input.retentionDays()))throw ApiException.bad("请选择有效的提醒与自动删除周期");
    var account=users.selectById(user);
    if(input.emailReminders()&&(account.emailAddress==null||account.emailVerifiedAt==null))throw ApiException.bad("请先在账号安全中绑定并验证邮箱");
    var enabledAt=input.retentionDays()==0?null:input.retentionDays()!=a.retentionDays()?now().plusDays(30):a.retentionEnabledAt();
    db.update("UPDATE account_preservation SET reminders_enabled=?,reminder_days=?,email_reminders=?,notify_contacts=?,retention_days=?,retention_enabled_at=?,revision=revision+1,last_reminded_at=NULL WHERE user_id=?",
      input.remindersEnabled(),input.reminderDays(),input.emailReminders(),input.notifyContacts(),input.retentionDays(),enabledAt,user);
    return view(rows.find(user));
  }
  private String scope(Long user){
    return "((p.visibility='SELF' AND p.author_id="+user.longValue()+") OR (p.visibility='CIRCLE' AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id="+user.longValue()+"))) AND p.author_id NOT IN ("+blocks.excludedSql(user)+")";
  }
  private SavedRecord record(java.sql.ResultSet r,int index)throws java.sql.SQLException{
    var body=r.getString("body");return new SavedRecord(r.getLong("id"),r.getString("title"),body.substring(0,Math.min(160,body.length())),
      r.getString("circle_name"),r.getBoolean("saved"),r.getObject("updated_at",LocalDateTime.class).atOffset(ZoneOffset.UTC));
  }
  private String recordSql(Long user){return "SELECT p.id,p.title,p.body,p.updated_at,COALESCE(c.name,'仅自己可见') circle_name,CASE WHEN s.post_id IS NULL THEN FALSE ELSE TRUE END saved FROM post p LEFT JOIN circle c ON c.id=p.circle_id LEFT JOIN preserved_record s ON s.post_id=p.id WHERE p.author_id=? AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND "+scope(user);}
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public RecordPage records(Long user,String filter,Long cursor){
    if(!Set.of("all","saved").contains(filter)||cursor!=null&&cursor<=0)throw ApiException.bad("记录筛选或游标无效");
    var args=new ArrayList<Object>();args.add(user);var sql=recordSql(user);
    if(filter.equals("saved"))sql+=" AND s.post_id IS NOT NULL";
    if(cursor!=null){sql+=" AND p.id<?";args.add(cursor);}
    var found=db.query(sql+" ORDER BY p.id DESC LIMIT 21",this::record,args.toArray());
    var shown=found.stream().limit(20).toList();return new RecordPage(shown,found.size()>20?shown.getLast().id():null);
  }
  public SavedRecord record(Long user,Long id){
    var found=db.query(recordSql(user)+" AND p.id=?",this::record,user,id);if(found.isEmpty())throw ApiException.notFound();return found.getFirst();
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public SavedRecord saveRecord(Long user,Long id,boolean saved){
    // 标记与自动清理均先锁圈子再锁记录，等锁后再次检查作者和成员。
    var snapshot=access.requirePost(id,user);if(!user.equals(snapshot.authorId))throw ApiException.notFound();
    if(snapshot.circleId!=null) db.queryForList("SELECT id FROM circle WHERE id=? FOR UPDATE",snapshot.circleId);
    db.queryForList("SELECT id FROM post WHERE id=? FOR UPDATE",id);
    var post=access.requirePost(id,user);if(!user.equals(post.authorId))throw ApiException.notFound();
    if(saved){if(db.queryForObject("SELECT COUNT(*) FROM preserved_record WHERE post_id=?",Long.class,id)==0)
      db.update("INSERT INTO preserved_record(post_id,user_id,created_at) VALUES(?,?,?)",id,user,now());}
    else db.update("DELETE FROM preserved_record WHERE post_id=? AND user_id=?",id,user);
    return record(user,id);
  }
  public List<CircleArchive> circles(Long user){return db.query("SELECT c.id,c.name,c.status,(SELECT COUNT(*) FROM circle_member m WHERE m.circle_id=c.id AND m.user_id<>?) others FROM circle c WHERE c.owner_id=? AND EXISTS(SELECT 1 FROM circle_member x WHERE x.circle_id=c.id AND x.user_id=?) ORDER BY c.id DESC",
    (r,n)->new CircleArchive(r.getLong("id"),r.getString("name"),r.getString("status"),r.getLong("others")),user,user,user);}
  public List<Contact> contacts(Long user){return contactList(user,false);}
  public List<Contact> incoming(Long user){return contactList(user,true);}
  private List<Contact> contactList(Long user,boolean incoming){
    String other=incoming?"owner_id":"contact_id",mine=incoming?"contact_id":"owner_id";
    return db.query("SELECT t.id,t."+other+" other,u.display_name,t.status,t.created_at FROM trusted_memory_contact t JOIN app_user u ON u.id=t."+other+" WHERE t."+mine+"=? ORDER BY t.id DESC",
      (r,n)->new Contact(r.getLong("id"),r.getLong("other"),r.getString("display_name"),r.getString("status"),r.getObject("created_at",LocalDateTime.class).atOffset(ZoneOffset.UTC)),user);
  }
  @Transactional
  public List<Contact> addContact(Long user,ContactInput input){
    requireActive(rows.lock(user));var username=input.username().strip().toLowerCase(Locale.ROOT);
    var matches=db.queryForList("SELECT id FROM app_user WHERE username=?",Long.class,username);
    if(matches.isEmpty())throw ApiException.bad("未找到可设置的圈友，请核对账号");var target=matches.getFirst();
    if(user.equals(target)||!blocks.visible(user,target)||rows.deleted(target)||db.queryForObject("SELECT COUNT(*) FROM circle_member a JOIN circle_member b ON a.circle_id=b.circle_id WHERE a.user_id=? AND b.user_id=?",Long.class,user,target)==0)
      throw ApiException.bad("只能设置有共同圈子的其他账号");
    if(db.queryForObject("SELECT COUNT(*) FROM trusted_memory_contact WHERE owner_id=? AND contact_id=?",Long.class,user,target)>0)return contacts(user);
    if(db.queryForObject("SELECT COUNT(*) FROM trusted_memory_contact WHERE owner_id=?",Long.class,user)>=3)throw ApiException.bad("最多设置 3 位可信联系人");
    db.update("INSERT INTO trusted_memory_contact(owner_id,contact_id,created_at) VALUES(?,?,?)",user,target,now());
    rows.notice(target,"contact-request:"+user+":"+UUID.randomUUID(),"CONTACT_REQUEST","一位圈友希望将你设为可信联系人。接受后只接收通用提醒，不会获得其隐私内容或账号权限。",now());
    return contacts(user);
  }
  @Transactional
  public List<Contact> accept(Long user,Long id,boolean accepted){
    requireActive(rows.lock(user));var found=db.queryForList("SELECT owner_id FROM trusted_memory_contact WHERE id=? AND contact_id=? FOR UPDATE",Long.class,id,user);
    if(found.isEmpty())throw ApiException.notFound();
    if(accepted){if(!blocks.visible(user,found.getFirst())||rows.deleted(found.getFirst())||db.queryForObject("SELECT COUNT(*) FROM circle_member a JOIN circle_member b ON a.circle_id=b.circle_id WHERE a.user_id=? AND b.user_id=?",Long.class,user,found.getFirst())==0)throw ApiException.notFound();db.update("UPDATE trusted_memory_contact SET status='ACCEPTED',accepted_at=? WHERE id=?",now(),id);}
    else db.update("DELETE FROM trusted_memory_contact WHERE id=?",id);
    return incoming(user);
  }
  @Transactional public void removeContact(Long user,Long id){
    rows.lock(user);if(db.update("DELETE FROM trusted_memory_contact WHERE id=? AND (owner_id=? OR contact_id=?)",id,user,user)!=1)throw ApiException.notFound();
  }
  public NoticePage notices(Long user,Long cursor){
    if(cursor!=null&&cursor<=0)throw ApiException.bad("提醒游标无效");
    var found=db.query("SELECT * FROM preservation_notice WHERE user_id=?"+(cursor==null?"":" AND id<?")+" ORDER BY id DESC LIMIT 21",
      (r,n)->new Notice(r.getLong("id"),r.getString("kind"),r.getString("body"),r.getObject("read_at",LocalDateTime.class)!=null,r.getObject("created_at",LocalDateTime.class).atOffset(ZoneOffset.UTC)),cursor==null?new Object[]{user}:new Object[]{user,cursor});
    var shown=found.stream().limit(20).toList();return new NoticePage(shown,found.size()>20?shown.getLast().id():null,
      db.queryForObject("SELECT COUNT(*) FROM preservation_notice WHERE user_id=? AND read_at IS NULL",Long.class,user));
  }
  @Transactional public void read(Long user,Long through){
    if(db.queryForObject("SELECT COUNT(*) FROM preservation_notice WHERE user_id=? AND id=?",Long.class,user,through)!=1)throw ApiException.notFound();
    db.update("UPDATE preservation_notice SET read_at=? WHERE user_id=? AND id<=? AND read_at IS NULL",now(),user,through);
  }
  /** 每次只取 100 个候选；通知在状态与幂等提醒一并提交后才排入邮件队列。 */
  public int runReminderBatch(LocalDateTime instant){
    var ids=db.queryForList("SELECT user_id FROM account_preservation WHERE state='ACTIVE' AND reminders_enabled=TRUE AND last_active_at<=CASE reminder_days WHEN 90 THEN ? WHEN 180 THEN ? WHEN 365 THEN ? END AND (last_reminded_at IS NULL OR last_reminded_at<=?) ORDER BY last_active_at,user_id LIMIT 100",Long.class,instant.minusDays(90),instant.minusDays(180),instant.minusDays(365),instant.minusDays(30));
    int processed=0;for(var id:ids){try{if(Boolean.TRUE.equals(lifecycleTransaction.execute(status->remindOne(id,instant))))processed++;}catch(RuntimeException ignored){/* 每个账号独立提交；失败账号保留供下一轮重试。 */}}return processed;
  }
  @Transactional
  boolean remindOne(Long id,LocalDateTime instant){
    var a=rows.lock(id);
    if(!a.state().equals("ACTIVE")||!a.remindersEnabled()||a.lastActiveAt().isAfter(instant.minusDays(a.reminderDays()))||(a.lastRemindedAt()!=null&&a.lastRemindedAt().isAfter(instant.minusDays(30))))return false;
    rows.notice(id,"idle-reminder:"+instant.toLocalDate(),"IDLE_REMINDER","你已较久没有使用之间。登录后可查看保存设置并确认账号状态。",instant);
    if(a.notifyContacts())for(var contact:db.queryForList("SELECT contact_id FROM trusted_memory_contact WHERE owner_id=? AND status='ACCEPTED'",Long.class,id))
      if(blocks.visible(contact,id)&&!rows.deleted(contact))rows.notice(contact,"contact-idle:"+id+":"+instant.toLocalDate(),"CONTACT_REMINDER","你的一位可信联系人较久没有使用之间。此提醒不代表可访问对方内容或账号。",instant);
    var account=users.selectById(id);
    boolean sendEmail=a.emailReminders()&&account!=null&&account.emailAddress!=null&&account.emailVerifiedAt!=null&&mail.enabled();
    db.update("UPDATE account_preservation SET last_reminded_at=? WHERE user_id=?",instant,id);
    if(sendEmail)org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization(){
      @Override public void afterCommit(){try{reminderMailer.sendPreservationReminder(account.emailAddress);}catch(RuntimeException ignored){/* 下轮调度继续发送通用提醒。 */}}
    });
    return true;
  }

  /** 到期清理仅把符合全部保护条件的本人内容移入既有回收站，不直接物理删除。 */
  public int runRetentionBatch(LocalDateTime instant){
    var ids=db.queryForList("SELECT p.id FROM post p JOIN account_preservation a ON a.user_id=p.author_id LEFT JOIN preserved_record s ON s.post_id=p.id LEFT JOIN circle c ON c.id=p.circle_id WHERE a.state='ACTIVE' AND a.retention_days>0 AND a.retention_enabled_at<=? AND p.updated_at<=CASE a.retention_days WHEN 365 THEN ? WHEN 1095 THEN ? WHEN 1825 THEN ? END AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND s.post_id IS NULL AND (p.visibility='SELF' OR (c.status='ACTIVE' AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id=p.author_id))) AND NOT EXISTS(SELECT 1 FROM contribution x WHERE x.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM comment_entry x WHERE x.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM memory_voice_memo x WHERE x.post_id=p.id) ORDER BY p.updated_at,p.id LIMIT 100",Long.class,instant,instant.minusDays(365),instant.minusDays(1095),instant.minusDays(1825));
    int moved=0;for(var id:ids){try{if(Boolean.TRUE.equals(lifecycleTransaction.execute(status->retainOne(id,instant))))moved++;}catch(RuntimeException ignored){/* 本条失败回滚，其他记录继续处理。 */}}return moved;
  }
  private boolean retainOne(Long id,LocalDateTime instant){
    var snapshots=db.queryForList("SELECT author_id,circle_id FROM post WHERE id=?",id);
    if(snapshots.isEmpty())return false;var snapshot=snapshots.getFirst();
    if(snapshot.get("circle_id")!=null)db.queryForList("SELECT id FROM circle WHERE id=? FOR UPDATE",snapshot.get("circle_id"));
    db.queryForList("SELECT id FROM post WHERE id=? FOR UPDATE",id);
    var author=((Number)snapshot.get("author_id")).longValue();
    var settings=db.queryForList("SELECT retention_days FROM account_preservation WHERE user_id=? FOR UPDATE",Integer.class,author);
    if(settings.isEmpty()||!trashEligible(id,settings.getFirst(),instant))return false;
    trash.deletePost(id,author);return true;
  }
  private boolean trashEligible(Long post,int days,LocalDateTime instant){return db.queryForObject("SELECT COUNT(*) FROM post p JOIN account_preservation a ON a.user_id=p.author_id LEFT JOIN preserved_record s ON s.post_id=p.id LEFT JOIN circle c ON c.id=p.circle_id WHERE p.id=? AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND s.post_id IS NULL AND a.state='ACTIVE' AND a.retention_days=? AND a.retention_enabled_at IS NOT NULL AND a.retention_enabled_at<=? AND p.updated_at<=? AND (p.visibility='SELF' OR (c.status='ACTIVE' AND EXISTS(SELECT 1 FROM circle_member m WHERE m.circle_id=p.circle_id AND m.user_id=p.author_id))) AND NOT EXISTS(SELECT 1 FROM contribution x WHERE x.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM comment_entry x WHERE x.post_id=p.id) AND NOT EXISTS(SELECT 1 FROM memory_voice_memo x WHERE x.post_id=p.id)",Long.class,post,days,instant,instant.minusDays(days))>0;}

  /** 每轮最多处理 25 个到期账号；每个账号单独提交，失败账号保留等待下轮重试。 */
  public int runDeletionBatch(LocalDateTime instant){
    var ids=db.queryForList("SELECT user_id FROM account_preservation WHERE state='DELETION_PENDING' AND delete_after<=? ORDER BY delete_after,user_id LIMIT 25",Long.class,instant);
    int completed=0;for(var id:ids){try{var done=lifecycleTransaction.execute(status->deleteAccountOne(id,instant));if(Boolean.TRUE.equals(done))completed++;}catch(RuntimeException ignored){/* 单账号回滚，后续账号继续处理。 */}}
    fileCleanup.retryPending();return completed;
  }
  private boolean deleteAccountOne(Long user,LocalDateTime instant){
    // 与生命周期写入统一先锁账号；先锁圈子使到期检查与邀请入圈互斥。
    if(users.lockById(user)==null)return false;
    db.queryForList("SELECT id FROM circle WHERE owner_id=? ORDER BY id FOR UPDATE",user);
    var lifecycle=rows.lock(user);var deadline=lifecycle.deleteAfter();
    if(!"DELETION_PENDING".equals(lifecycle.state())||deadline==null||deadline.isAfter(instant))return false;
    // 申请期间允许圈友加入，因此到期时重新核对圈主约束，不删除仍有成员的圈子。
    if(db.queryForObject("SELECT COUNT(*) FROM circle c JOIN circle_member m ON m.circle_id=c.id AND m.user_id<>c.owner_id WHERE c.owner_id=?",Long.class,user)>0)return false;
    var media=db.query("SELECT DISTINCT m.id,m.storage_key FROM media_asset m LEFT JOIN post p ON p.id=m.post_id WHERE m.owner_id=? AND (m.avatar_user_id=? OR m.profile_cover_user_id=? OR m.capsule_entry_id IN(SELECT id FROM capsule_entry WHERE author_id=?) OR m.memory_call_submission_id IN(SELECT id FROM memory_call_submission WHERE author_id=?) OR (p.author_id=? AND p.visibility='SELF') OR (m.post_id IS NULL AND m.cover_circle_id IS NULL AND m.avatar_user_id IS NULL AND m.profile_cover_user_id IS NULL AND m.capsule_entry_id IS NULL AND m.memory_call_submission_id IS NULL)) ORDER BY m.id",(r,n)->new String[]{r.getString("id"),r.getString("storage_key")},user,user,user,user,user,user);
    for(var asset:media){db.update("INSERT INTO preservation_file_cleanup(storage_kind,storage_key,created_at,attempts) VALUES('IMAGE',?,?,0) ON DUPLICATE KEY UPDATE storage_key=VALUES(storage_key)",asset[1],instant);}
    db.update("UPDATE app_user SET avatar_media_id=NULL,profile_cover_media_id=NULL WHERE id=?",user);
    db.update("UPDATE media_asset SET avatar_user_id=NULL,profile_cover_user_id=NULL WHERE avatar_user_id=? OR profile_cover_user_id=?",user,user);
    for(var asset:media)db.update("DELETE FROM media_asset WHERE id=?",asset[0]);

    // 删除个人私密域与账号凭据；圈内共同内容及可审计的作者外键保留并使用匿名占位资料。
    for(String sql:List.of(
      "DELETE FROM account_email_challenge WHERE user_id=?","DELETE FROM account_recovery_code WHERE user_id=?",
      "DELETE FROM account_auth_factor WHERE user_id=?","DELETE FROM account_passkey WHERE user_id=?",
      "DELETE FROM account_trusted_device WHERE user_id=?","DELETE FROM account_login_device WHERE user_id=?",
      "DELETE FROM account_security_event WHERE user_id=?","DELETE FROM personal_recent_search WHERE user_id=?",
      "DELETE FROM announcement_read WHERE user_id=?","DELETE FROM capsule_notice WHERE user_id=?",
      "DELETE FROM shared_item_notice WHERE recipient_id=?","DELETE FROM memory_voice_daily_quota WHERE author_id=?",
      "DELETE FROM social_identity WHERE user_id=?","DELETE FROM social_preference WHERE user_id=?",
      "DELETE FROM author_follow WHERE user_id=? OR author_id=?","DELETE FROM user_block WHERE user_id=? OR blocked_user_id=?",
      "DELETE FROM trusted_memory_contact WHERE owner_id=? OR contact_id=?","DELETE FROM preservation_notice WHERE user_id=?",
      "DELETE FROM preservation_export_receipt WHERE user_id=?","DELETE FROM preserved_record WHERE user_id=?",
      "DELETE FROM post_reaction WHERE user_id=?","DELETE FROM bookmark WHERE user_id=?",
      "DELETE FROM bookmark_folder WHERE user_id=?","DELETE FROM notification_preference WHERE user_id=?",
      "DELETE FROM notification_delivery WHERE user_id=?","DELETE FROM homepage_preference WHERE user_id=?",
      "DELETE FROM homepage_recent_visit WHERE user_id=?","DELETE FROM upload_day_usage WHERE user_id=?",
      "DELETE FROM personal_export_consent WHERE grantee_id=?",
      "DELETE FROM personal_export_consent WHERE contribution_id IN(SELECT id FROM contribution WHERE author_id=?)",
      "DELETE FROM mood_journal_share WHERE author_id=?","DELETE FROM mood_journal WHERE user_id=?",
      "DELETE FROM post_draft WHERE author_id=?","DELETE FROM circle_join_request WHERE applicant_id=?",
      "DELETE FROM memory_book_invitation WHERE user_id=?","DELETE FROM memory_book_submission WHERE author_id=?",
      "DELETE FROM memory_book WHERE owner_id=? AND circle_id IS NULL","DELETE FROM relationship_archive WHERE owner_id=?",
      "DELETE FROM data_migration_job WHERE owner_id=?",
      "DELETE FROM site_feedback WHERE user_id=?",
      "DELETE FROM direct_message_report WHERE reporter_id=? OR target_user_id=?",
      "DELETE FROM content_write_operation WHERE author_id=?",
      "DELETE FROM memory_voice_memo WHERE author_id=?","DELETE FROM memory_game_submission WHERE user_id=?",
      "DELETE FROM capsule_entry WHERE author_id=?")) {
      if(sql.contains("author_follow")||sql.contains("user_block")||sql.contains("trusted_memory_contact")||sql.contains("direct_message_report"))db.update(sql,user,user);else db.update(sql,user);
    }
    // 圈内征集可继续作为共同工具，但未收录投稿和本人密封胶囊正文不再保留。
    db.update("DELETE FROM memory_call_submission WHERE author_id=? AND selected=FALSE",user);
    db.update("UPDATE memory_call_submission SET body='' WHERE author_id=? AND selected=TRUE",user);
    // 失效由该账号创建的圈子邀请，避免注销后仍可通过旧链接加入。
    db.update("UPDATE circle_invite SET revoked=TRUE WHERE created_by=? AND revoked=FALSE",user);
    db.update("DELETE FROM notification_entry WHERE user_id=? OR actor_id=?",user,user);
    db.update("DELETE FROM post_publication WHERE post_id IN(SELECT id FROM post WHERE author_id=?)",user);
    db.update("UPDATE public_social_activity SET active=FALSE,title='已注销用户',description='',location='',tags='' WHERE author_id=?",user);
    db.update("UPDATE direct_message SET body='',removed=TRUE WHERE sender_id=?",user);
    // 私密主记录正文不可继续保留；共同范围内的主记录、补充和评论保留但统一匿名署名。
    db.update("UPDATE post SET title='已注销用户的记录',body='',location='',link_url='',time_label='',deleted=TRUE,moderation_hidden=TRUE WHERE author_id=? AND visibility='SELF'",user);
    db.update("UPDATE record_revision SET title='已注销用户',body='',location='',link_url='',time_label='' WHERE author_id=? AND post_id IN(SELECT id FROM post WHERE visibility='SELF')",user);
    // 搜索副本与私人正文一并移除；共同记录及圈友的独立补充保持原文。
    db.update("DELETE FROM post_search_document WHERE post_id IN(SELECT id FROM post WHERE author_id=? AND visibility='SELF')",user);
    db.update("DELETE FROM post_search_term WHERE post_id IN(SELECT id FROM post WHERE author_id=? AND visibility='SELF')",user);
    db.update("DELETE FROM content_mention WHERE user_id=?",user);
    db.update("UPDATE ledger_participant SET display_name='已注销用户' WHERE user_id=?",user);
    db.update("UPDATE circle SET status='ARCHIVED' WHERE owner_id=?",user);
    db.update("DELETE FROM circle_member WHERE user_id=?",user);
    // 轮换唯一登录名和密码散列，并清除所有个人资料；外键所需账号行仅作不可登录占位。
    db.update("UPDATE app_user SET username=?,password_hash=?,display_name='已注销用户',bio='',email_address=NULL,email_verified_at=NULL,avatar_color='sage',profile_cover_position=50,password_changed_at=?,auth_version=auth_version+1 WHERE id=?",
      "deleted_"+UUID.randomUUID().toString().replace("-","").substring(0,24),UUID.randomUUID().toString(),instant,user);
    db.update("UPDATE account_preservation SET state='DELETED',deleted_at=?,reminders_enabled=FALSE,email_reminders=FALSE,notify_contacts=FALSE,retention_days=0,retention_enabled_at=NULL,delete_after=NULL,deletion_requested_at=NULL,revision=revision+1 WHERE user_id=?",instant,user);
    return true;
  }
  void confirm(Long user,String password){
    var account=users.lockById(user);if(account==null||password==null||password.getBytes(StandardCharsets.UTF_8).length>72||!passwords.matches(password,account.passwordHash))throw ApiException.bad("当前密码不正确");
    if(rows.deleted(user))throw ApiException.notFound();
  }
  private void revoke(Long user){
    db.update("UPDATE app_user SET auth_version=auth_version+1 WHERE id=?",user);
    db.update("UPDATE account_login_device SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL",now(),user);
    db.update("DELETE FROM account_trusted_device WHERE user_id=?",user);
    db.update("DELETE FROM post_publication WHERE post_id IN(SELECT id FROM post WHERE author_id=?)",user);
    db.update("UPDATE public_social_activity SET active=FALSE WHERE author_id=?",user);
  }
  @Transactional public Status pause(Long user,StateInput input){
    confirm(user,input.currentPassword());var a=rows.lock(user);requireActive(a);
    db.update("UPDATE account_preservation SET state='PAUSED',paused_at=?,revision=revision+1 WHERE user_id=?",now(),user);revoke(user);return status(user);
  }
  @Transactional public Status resume(Long user,StateInput input){
    confirm(user,input.currentPassword());var a=rows.lock(user);if(!a.state().equals("PAUSED"))throw ApiException.bad("当前账号不处于暂时停用状态");
    db.update("UPDATE account_preservation SET state='ACTIVE',paused_at=NULL,last_active_at=?,revision=revision+1 WHERE user_id=?",now(),user);return status(user);
  }
  @Transactional public Status requestDeletion(Long user,DeleteInput input){
    confirm(user,input.currentPassword());var a=rows.lock(user);
    if(a.state().equals("DELETION_PENDING"))throw ApiException.bad("删除申请已提交，可在等待期内取消");
    if(!users.selectById(user).username.equals(input.username().strip().toLowerCase(Locale.ROOT)))throw ApiException.bad("请输入当前账号确认永久删除");
    db.queryForList("SELECT id FROM circle WHERE owner_id=? ORDER BY id FOR UPDATE",user);
    if(!circles(user).stream().allMatch(c->c.otherMembers()==0))throw ApiException.bad("请先把仍有其他成员的圈子转让给圈友，再申请删除账号");
    var receipts=db.queryForList("SELECT fingerprint FROM preservation_export_receipt WHERE id=? AND user_id=? AND created_at>? AND used_at IS NULL FOR UPDATE",String.class,input.exportReceipt(),user,now().minusDays(1));
    if(receipts.isEmpty()||!receipts.getFirst().equals(archives.fingerprint(user)))throw new ApiException(HttpStatus.CONFLICT,"EXPORT_REQUIRED","资料已变化或导出回执已失效，请重新下载完整导出后再申请");
    db.update("UPDATE preservation_export_receipt SET used_at=? WHERE id=?",now(),input.exportReceipt());
    db.update("UPDATE account_preservation SET state='DELETION_PENDING',deletion_requested_at=?,delete_after=?,revision=revision+1 WHERE user_id=?",now(),now().plusDays(30),user);revoke(user);return status(user);
  }
  @Transactional public Status cancelDeletion(Long user,StateInput input){
    confirm(user,input.currentPassword());var a=rows.lock(user);if(!a.state().equals("DELETION_PENDING"))throw ApiException.bad("当前没有可取消的删除申请");
    db.update("UPDATE account_preservation SET state='ACTIVE',deletion_requested_at=NULL,delete_after=NULL,last_active_at=?,revision=revision+1 WHERE user_id=?",now(),user);return status(user);
  }
  static void requireActive(PreservationRepository.Account a){if(!a.state().equals("ACTIVE"))throw new ApiException(HttpStatus.LOCKED,"ACCOUNT_PAUSED","请先恢复账号使用");}
  static ApiException conflict(){return new ApiException(HttpStatus.CONFLICT,"PRESERVATION_CHANGED","保存设置已在另一处更新，请刷新后重试");}
}
