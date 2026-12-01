package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.domain.MediaAsset;
import cn.between.persistence.*;
import cn.between.preservation.*;
import cn.between.preservation.PreservationContracts.*;
import cn.between.common.ApiException;
import cn.between.media.MediaService;
import cn.between.capsule.CapsuleService;
import cn.between.capsule.CapsuleContracts;
import cn.between.filelibrary.FileLibraryService;
import cn.between.filelibrary.LibraryFileStorage;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PreservationIntegrationTest {
  @Autowired PreservationService service;
  @Autowired PreservationRepository rows;
  @Autowired AccountArchiveService archives;
  @Autowired PreservationFileCleanupService cleanup;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired AppUserMapper users;
  @Autowired MediaAssetMapper assets;
  @Autowired MediaService media;
  @Autowired FileLibraryService library;
  @Autowired LibraryFileStorage libraryStorage;
  @Autowired CapsuleService capsules;
  @Autowired BlockService blocks;
  @Autowired PasswordEncoder passwords;
  @Autowired JdbcTemplate db;
  @Autowired ObjectMapper json;
  @Autowired MockMvc mvc;
  static final String PASSWORD="Preserve2026!";
  AppUser owner,friend,outsider;
  Long circle;
  @AfterEach void disableLeftovers(){db.update("UPDATE account_preservation SET reminders_enabled=FALSE,retention_days=0 WHERE user_id IN (?,?,?)",owner.id,friend.id,outsider.id);}

  @BeforeEach void setup(){
    owner=account();friend=account();outsider=account();
    circle=circles.create(owner.id,"长期保存测试","","forest").id();
    circles.addMember(circle,friend.id,"MEMBER");
    rows.ensure(owner.id);rows.ensure(friend.id);rows.ensure(outsider.id);
  }
  AppUser account(){
    var u=new AppUser();u.username="pres_"+UUID.randomUUID().toString().substring(0,20);u.displayName="保存测试";
    u.passwordHash=passwords.encode(PASSWORD);u.avatarColor="sage";u.bio="个人简介";u.authVersion=0L;
    u.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(u);return u;
  }
  MemberPrincipal principal(AppUser u){return new MemberPrincipal(u.id,u.username,"",db.queryForObject("SELECT auth_version FROM app_user WHERE id=?",Long.class,u.id));}
  org.springframework.mock.web.MockHttpSession login(AppUser u)throws Exception{
    var response=mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
      .content(json.writeValueAsBytes(Map.of("username",u.username,"password",PASSWORD)))).andExpect(status().isOk()).andReturn();
    return (org.springframework.mock.web.MockHttpSession)response.getRequest().getSession(false);
  }
  Long record(AppUser u,Long circleId,String body){return posts.create(u.id,new PostInput("NOTE",circleId==null?"SELF":"CIRCLE",circleId,"保存标题",body,null,"","","",List.of())).id();}
  void aged(Long id,int days){db.update("UPDATE post SET updated_at=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).minusDays(days),id);}
  void retention(AppUser user,int days){db.update("UPDATE account_preservation SET retention_days=?,retention_enabled_at=? WHERE user_id=?",days,LocalDateTime.now(Clock.systemUTC()).minusDays(1),user.id);}
  MediaAsset image(AppUser u,Long post,boolean write)throws Exception{
    var a=new MediaAsset();a.id=UUID.randomUUID().toString();a.ownerId=u.id;a.postId=post;a.storageKey=a.id+".png";a.fileSize=3L;
    a.contentType="image/png";a.width=1;a.height=1;a.createdAt=LocalDateTime.now(Clock.systemUTC());assets.insert(a);
    if(write)media.storage().write(a.storageKey,new byte[]{1,2,3});return a;
  }
  Map<String,byte[]> unzip(byte[] bytes)throws Exception{
    var result=new TreeMap<String,byte[]>();try(var zip=new ZipInputStream(new ByteArrayInputStream(bytes))){
      for(var entry=zip.getNextEntry();entry!=null;entry=zip.getNextEntry())result.put(entry.getName(),zip.readAllBytes());
    }return result;
  }
  String exportReceipt(AppUser user)throws Exception{try(var archive=archives.export(user.id,PASSWORD,service)){return archive.receipt();}}

  @Test void defaultsSettingsVersionsAndThirtyDayGrace(){
    var initial=service.settings(owner.id);assertThat(initial.state()).isEqualTo("ACTIVE");assertThat(initial.retentionDays()).isZero();
    assertThat(initial.reminderDays()).isEqualTo(180);assertThat(initial.emailReminders()).isFalse();assertThat(initial.notifyContacts()).isFalse();
    var input=new SettingsInput(initial.revision(),true,90,false,false,365);var changed=service.update(owner.id,input);
    assertThat(changed.retentionEnabledAt().toInstant()).isAfter(Instant.now().plusSeconds(29L*86400));
    assertThatThrownBy(()->service.update(owner.id,input)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.update(owner.id,new SettingsInput(changed.revision(),true,1,false,false,365))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.update(owner.id,new SettingsInput(changed.revision(),true,90,true,false,365))).isInstanceOf(ApiException.class);
  }

  @Test void marksPaginationAndMembershipNeverGrantExtraReadAccess()throws Exception{
    Long id=record(owner,circle,"只能在原圈子读取");
    service.saveRecord(owner.id,id,true);assertThat(service.records(owner.id,"saved",null).items()).hasSize(1);
    mvc.perform(put("/api/preservation/records/"+id).with(user(principal(friend))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(new SavedInput(true)))).andExpect(status().isNotFound());
    db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circle,owner.id);
    assertThat(service.records(owner.id,"all",null).items()).isEmpty();assertThatThrownBy(()->service.record(owner.id,id)).isInstanceOf(ApiException.class);
    for(int i=0;i<24;i++)record(owner,null,"分页 "+i);
    var page=service.records(owner.id,"all",null);assertThat(page.items()).hasSize(20);assertThat(page.nextCursor()).isNotNull();
    assertThat(service.records(owner.id,"all",page.nextCursor()).items()).hasSize(4);
  }

  @Test void trustedContactsRequireConsentAndCannotReadPrivateRecordsOrExport()throws Exception{
    var privatePost=record(owner,null,"只有本人才可读取的正文");var contact=service.addContact(owner.id,new ContactInput(friend.username)).getFirst();
    assertThat(contact.status()).isEqualTo("PENDING");
    assertThatThrownBy(()->service.accept(outsider.id,contact.id(),true)).isInstanceOf(ApiException.class);
    service.accept(friend.id,contact.id(),true);assertThat(service.contacts(owner.id).getFirst().status()).isEqualTo("ACCEPTED");
    mvc.perform(get("/api/posts/"+privatePost).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(post("/api/preservation/export").with(user(principal(friend))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(new PasswordInput("wrong")))).andExpect(status().isBadRequest());
    assertThatThrownBy(()->service.addContact(owner.id,new ContactInput(outsider.username))).isInstanceOf(ApiException.class);
    service.removeContact(owner.id,contact.id());assertThat(service.incoming(friend.id)).isEmpty();
  }

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void remindersHonorChosenDeadlineConsentAndThirtyDayDeduplication(){
    var now=LocalDateTime.now(Clock.systemUTC());
    var c=service.addContact(owner.id,new ContactInput(friend.username)).getFirst();service.accept(friend.id,c.id(),true);
    db.update("UPDATE account_preservation SET last_active_at=?,reminder_days=365,notify_contacts=TRUE WHERE user_id=?",now.minusDays(100),owner.id);
    assertThat(service.runReminderBatch(now)).isZero();
    db.update("UPDATE account_preservation SET last_active_at=? WHERE user_id=?",now.minusDays(366),owner.id);
    assertThat(service.runReminderBatch(now)).isEqualTo(1);assertThat(service.runReminderBatch(now)).isZero();
    assertThat(service.notices(friend.id,null).items()).anyMatch(n->n.kind().equals("CONTACT_REMINDER"));
    String notice=jsonText(service.notices(friend.id,null));assertThat(notice).doesNotContain(owner.username,"个人简介");
    rows.touchActivity(owner.id,now);assertThat(service.runReminderBatch(now.plusDays(10))).isZero();
  }
  String jsonText(Object value){try{return json.writeValueAsString(value);}catch(Exception e){throw new RuntimeException(e);}}

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void retentionSkipsProtectedArchivedGraceAndAnyInteractions(){
    var due=record(owner,null,"到期私人记录");var saved=record(owner,null,"保护记录");var discussed=record(owner,circle,"有自己的评论");
    var archived=record(friend,circle,"归档内记录");var fresh=record(owner,null,"新记录");
    for(var id:List.of(due,saved,discussed,archived))aged(id,1100);
    service.saveRecord(owner.id,saved,true);posts.comment(discussed,owner.id,"我的评论也保护记录");
    retention(owner,365);retention(friend,1095);circles.archive(circle,owner.id);
    assertThat(service.runRetentionBatch(LocalDateTime.now(Clock.systemUTC()))).isEqualTo(1);
    assertThat(db.queryForObject("SELECT deleted FROM post WHERE id=?",Boolean.class,due)).isTrue();
    for(var id:List.of(saved,discussed,archived,fresh))assertThat(db.queryForObject("SELECT deleted FROM post WHERE id=?",Boolean.class,id)).isFalse();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM record_deletion WHERE post_id=?",Long.class,due)).isEqualTo(1);
  }

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void retentionDoesNotLetDepartedOwnersStarveOtherCandidates(){
    var friendCircle=circles.create(friend.id,"朋友的圈子","","forest").id();circles.addMember(friendCircle,owner.id,"MEMBER");
    for(int i=0;i<101;i++){var id=record(owner,friendCircle,"离开后跳过"+i);aged(id,500);}
    db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",friendCircle,owner.id);
    var eligible=record(owner,null,"仍有权限的私人记录");aged(eligible,400);retention(owner,365);
    assertThat(service.runRetentionBatch(LocalDateTime.now(Clock.systemUTC()))).isEqualTo(1);
    assertThat(db.queryForObject("SELECT deleted FROM post WHERE id=?",Boolean.class,eligible)).isTrue();
  }

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void pausedAndPendingAccountsOnlyAllowLifecycleEndpointsAndCsrf()throws Exception{
    service.pause(owner.id,new StateInput(PASSWORD,true));
    var session=login(owner);
    mvc.perform(get("/api/preservation/settings").session(session)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("PAUSED"));
    for(var path:List.of("/api/posts","/api/preservation/records","/api/preservation/circles","/api/preservation/contacts"))
      mvc.perform(get(path).session(session)).andExpect(status().isLocked());
    mvc.perform(post("/api/preservation/resume").session(session).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(new StateInput(PASSWORD,true)))).andExpect(status().isForbidden());
    service.resume(owner.id,new StateInput(PASSWORD,true));assertThat(service.status(owner.id).state()).isEqualTo("ACTIVE");
    assertThat(db.queryForObject("SELECT auth_version FROM app_user WHERE id=?",Long.class,owner.id)).isGreaterThan(0);
  }

  @Test void fullExportContainsAllOwnRecordsAndPhotoBytesButNoCredentialsOrOtherBody()throws Exception{
    for(int i=0;i<24;i++)record(owner,null,"私人原文 "+i);
    var friendsPost=record(friend,circle,"朋友正文不应导出");posts.comment(friendsPost,owner.id,"我的评论可以导出");
    var image=image(owner,null,true);
    try(var archive=archives.export(owner.id,PASSWORD,service)){
      var zip=unzip(archive.bytes());
      var document=json.readTree(zip.get("account.json")).path("data");
      assertThat(document.path("posts").size()).isEqualTo(24);assertThat(document.path("comments").size()).isEqualTo(1);
      String text=new String(zip.get("account.json"),StandardCharsets.UTF_8);
      assertThat(text).contains("我的评论可以导出").doesNotContain("朋友正文不应导出",owner.passwordHash,"password_hash","code_hash","totp_secret","session_hash","token_hash");
      assertThat(zip.get("images/"+image.id+".png")).containsExactly(1,2,3);
    }finally{media.storage().delete(image.storageKey);}
  }

  @Test void missingPhotoPreventsSigningExportReceipt()throws Exception{
    image(owner,null,false);
    assertThatThrownBy(()->archives.export(owner.id,PASSWORD,service)).isInstanceOf(IOException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM preservation_export_receipt WHERE user_id=?",Long.class,owner.id)).isZero();
  }

  @Test void deletionRequiresFreshOwnReceiptAndOwnershipTransfer()throws Exception{
    record(owner,null,"资料版本一");var receipt=exportReceipt(owner);
    record(owner,null,"导出后新增内容");
    db.update("UPDATE circle SET owner_id=? WHERE id=?",friend.id,circle);
    assertThatThrownBy(()->service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,receipt,true))).isInstanceOf(ApiException.class);
    var fresh=exportReceipt(owner);
    assertThatThrownBy(()->service.requestDeletion(friend.id,new DeleteInput(PASSWORD,friend.username,true,fresh,true))).isInstanceOf(ApiException.class);
    var pending=service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,fresh,true));
    assertThat(pending.state()).isEqualTo("DELETION_PENDING");assertThat(pending.deleteAfter().toInstant()).isAfter(Instant.now().plusSeconds(29L*86400));
    service.cancelDeletion(owner.id,new StateInput(PASSWORD,true));assertThat(service.status(owner.id).state()).isEqualTo("ACTIVE");
    assertThatThrownBy(()->service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,fresh,true))).isInstanceOf(ApiException.class);
  }

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void deletionCleansPrivateFilesWhileKeepingCircleFriendsContent()throws Exception{
    var privatePost=record(owner,null,"清除的私密正文");var sharedPost=record(owner,circle,"保留的共同正文");
    posts.comment(sharedPost,owner.id,"原作者评论保留");posts.comment(sharedPost,friend.id,"朋友评论保留");
    var ownImage=image(owner,privatePost,true);var sharedImage=image(owner,sharedPost,true);
    try{
      db.update("UPDATE circle SET owner_id=? WHERE id=?",friend.id,circle);
      var receipt=exportReceipt(owner);
      service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,receipt,true));
      assertThat(service.runDeletionBatch(LocalDateTime.now(Clock.systemUTC()).plusDays(31))).isEqualTo(1);
      assertThat(service.status(owner.id).state()).isEqualTo("DELETED");assertThat(db.queryForObject("SELECT display_name FROM app_user WHERE id=?",String.class,owner.id)).isEqualTo("已注销用户");
      assertThat(db.queryForObject("SELECT body FROM post WHERE id=?",String.class,privatePost)).isEmpty();
      assertThat(posts.detail(sharedPost,friend.id).post().body()).isEqualTo("保留的共同正文");
      assertThat(db.queryForList("SELECT body FROM comment_entry WHERE post_id=?",String.class,sharedPost)).contains("朋友评论保留","原作者评论保留");
      assertThat(assets.selectById(ownImage.id)).isNull();assertThat(assets.selectById(sharedImage.id)).isNotNull();
      assertThat(media.storage().read(ownImage.storageKey).exists()).isFalse();assertThat(media.storage().read(sharedImage.storageKey).exists()).isTrue();
    }finally{media.storage().delete(ownImage.storageKey);media.storage().delete(sharedImage.storageKey);}
  }

  @Test void exportCannotUnsealPhotosOrBypassDepartureAndBlocking()throws Exception{
    var sealedImage=image(owner,null,true);
    try{
      var capsule=capsules.create(owner.id,new CapsuleContracts.Create("GROUP",circle,List.of(friend.id),"未来的信",LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1),"密封私文不能提前导出",List.of(sealedImage.id),UUID.randomUUID().toString()));
      var friendPost=record(friend,circle,"已屏蔽的朋友主文");posts.comment(friendPost,owner.id,"被屏蔽后不应导出的评论");
      blocks.add(owner.id,friend.id);
      try(var archive=archives.export(owner.id,PASSWORD,service)){
        var zip=unzip(archive.bytes());assertThat(zip).doesNotContainKey("images/"+sealedImage.id+".png");
        assertThat(new String(zip.get("account.json"),StandardCharsets.UTF_8)).doesNotContain("密封私文不能提前导出","被屏蔽后不应导出的评论");
      }
      db.update("UPDATE time_capsule SET opens_at=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).minusMinutes(1),capsule.id());
      var own=record(owner,circle,"退圈后不能导出的原文");var departed=image(owner,own,true);
      try{
        db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circle,owner.id);
        try(var archive=archives.export(owner.id,PASSWORD,service)){
          var zip=unzip(archive.bytes());assertThat(zip).doesNotContainKeys("images/"+departed.id+".png","images/"+sealedImage.id+".png");
          assertThat(new String(zip.get("account.json"),StandardCharsets.UTF_8)).doesNotContain("退圈后不能导出的原文","密封私文不能提前导出");
        }
      }finally{media.storage().delete(departed.storageKey);}
    }finally{media.storage().delete(sealedImage.storageKey);}
  }

  @ParameterizedTest
  @ValueSource(strings={"+08:00","+00:00","-07:00"})
  void exportUsesUtcCapsuleDeadlineRegardlessOfDatabaseSessionZone(String offset)throws Exception{
    boolean mysql=Boolean.TRUE.equals(db.execute((org.springframework.jdbc.core.ConnectionCallback<Boolean>)
      connection->connection.getMetaData().getDatabaseProductName().equals("MySQL")));
    String original=db.queryForObject(mysql?"SELECT @@session.time_zone":
      "SELECT SETTING_VALUE FROM INFORMATION_SCHEMA.SETTINGS WHERE SETTING_NAME='TIME ZONE'",String.class);
    String setZone=mysql?"SET SESSION time_zone = ":"SET TIME ZONE ";
    try{
      db.execute(setZone+"'"+offset+"'");
      var capsule=capsules.create(owner.id,new CapsuleContracts.Create("GROUP",circle,List.of(friend.id),
        "时区边界",LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1),"必须等到 UTC 开启时刻",List.of(),UUID.randomUUID().toString()));
      db.update("UPDATE time_capsule SET opens_at=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).plusHours(1),capsule.id());
      assertThat(capsules.detail(capsule.id(),owner.id).opened()).isFalse();
      try(var archive=archives.export(owner.id,PASSWORD,service)){
        var data=json.readTree(unzip(archive.bytes()).get("account.json")).path("data");
        assertThat(data.path("capsule_entries").size()).as("未到期正文不受数据库时区影响").isZero();
      }
      db.update("UPDATE time_capsule SET opens_at=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).minusMinutes(1),capsule.id());
      assertThat(capsules.detail(capsule.id(),owner.id).opened()).isTrue();
      try(var archive=archives.export(owner.id,PASSWORD,service)){
        var entries=json.readTree(unzip(archive.bytes()).get("account.json")).path("data").path("capsule_entries");
        assertThat(entries.size()).as("到期后按原权限导出本人正文").isEqualTo(1);
        assertThat(entries.get(0).path("body").asText()).isEqualTo("必须等到 UTC 开启时刻");
      }
    }finally{
      // 会话时区不随测试事务回滚，必须在连接归还池前恢复。
      db.execute(setZone+"'"+original.replace("'","''")+"'");
    }
  }

  @Test void missingLibraryFileFailsExportAndDoesNotSignReceipt()throws Exception{
    var upload=new org.springframework.mock.web.MockMultipartFile("file","说明.txt","text/plain","文件原文".getBytes(StandardCharsets.UTF_8));
    var file=library.create(circle,owner.id,upload,"保存说明","REFERENCE","","",null,null,UUID.randomUUID().toString());
    var key=db.queryForObject("SELECT storage_key FROM circle_file_version WHERE file_id=?",String.class,file.id());
    libraryStorage.delete(key);
    assertThatThrownBy(()->archives.export(owner.id,PASSWORD,service)).isInstanceOf(IOException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM preservation_export_receipt WHERE user_id=?",Long.class,owner.id)).isZero();
  }

  @Test @Transactional(propagation=Propagation.NOT_SUPPORTED) void actualDownloadedZipMatchesReceiptAndPendingSessionCannotUseBusinessApis()throws Exception{
    record(owner,null,"HTTP 完整导出正文");var session=login(owner);
    var response=mvc.perform(post("/api/preservation/export").session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
      .content(json.writeValueAsBytes(new PasswordInput(PASSWORD)))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn().getResponse();
    var zip=unzip(response.getContentAsByteArray());assertThat(new String(zip.get("account.json"),StandardCharsets.UTF_8)).contains("HTTP 完整导出正文");
    var receipt=response.getHeader("X-Preservation-Export-Receipt");
    assertThatThrownBy(()->service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,receipt,true))).isInstanceOf(ApiException.class);
    db.update("UPDATE circle SET owner_id=? WHERE id=?",friend.id,circle);
    service.requestDeletion(owner.id,new DeleteInput(PASSWORD,owner.username,true,receipt,true));
    mvc.perform(get("/api/preservation/status").session(session)).andExpect(status().isUnauthorized());
    var pending=login(owner);
    mvc.perform(get("/api/preservation/status").session(pending)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("DELETION_PENDING"));
    mvc.perform(get("/api/posts").session(pending)).andExpect(status().isLocked());
    mvc.perform(post("/api/preservation/deletion/cancel").session(pending).with(csrf()).contentType(MediaType.APPLICATION_JSON)
      .content(json.writeValueAsBytes(new StateInput(PASSWORD,true)))).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("ACTIVE"));
  }
}
