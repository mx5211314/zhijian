package cn.between.preservation;

import cn.between.common.ApiException;
import cn.between.filelibrary.FileLibraryService;
import cn.between.media.MediaService;
import cn.between.persistence.MediaAssetMapper;
import cn.between.shareditem.SharedItemService;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import cn.between.domain.MediaAsset;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.zip.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import static cn.between.preservation.PreservationContracts.*;
import static cn.between.preservation.PreservationRepository.*;

/** 独立的本人资料导出；名单是显式范围，新增模块必须同步维护导出和注销清理。 */
@Service
public class AccountArchiveService {
  private final PreservationRepository rows;
  private final JdbcTemplate db;
  private final MediaService media;
  private final MediaAssetMapper assets;
  private final FileLibraryService library;
  private final SharedItemService shared;
  private final ObjectMapper json;
  private final BlockPolicy blocks;
  private final Semaphore slots=new Semaphore(2);
  public AccountArchiveService(PreservationRepository rows,JdbcTemplate db,MediaService media,MediaAssetMapper assets,
      FileLibraryService library,SharedItemService shared,ObjectMapper json,BlockPolicy blocks){
    this.rows=rows;this.db=db;this.media=media;this.assets=assets;this.library=library;this.shared=shared;this.json=json;this.blocks=blocks;
  }
  private String member(Long user,String circle){return "EXISTS(SELECT 1 FROM circle_member cm WHERE cm.circle_id="+circle+" AND cm.user_id="+user.longValue()+")";}
  private String postScope(Long user){return "p.moderation_hidden=FALSE AND p.author_id NOT IN ("+blocks.excludedSql(user)+") AND ((p.visibility='SELF' AND p.author_id="+user.longValue()+") OR (p.visibility='CIRCLE' AND "+member(user,"p.circle_id")+")) AND (p.deleted=FALSE OR EXISTS(SELECT 1 FROM record_deletion d WHERE d.post_id=p.id AND d.target_type='POST' AND d.purge_after>CURRENT_TIMESTAMP))";}
  private Object plain(Object value)throws SQLException,IOException{
    if(value instanceof Blob b){try(var in=b.getBinaryStream()){return in.readAllBytes();}}
    if(value instanceof Clob c){try(var r=c.getCharacterStream()){var out=new StringWriter();r.transferTo(out);return out.toString();}}
    if(value instanceof java.sql.Timestamp t)return t.toLocalDateTime().toString();
    if(value instanceof java.sql.Date d)return d.toLocalDate().toString();
    return value;
  }
  private List<Map<String,Object>> query(String sql,Object... args){
    return db.query(sql,(r,n)->{
      var row=new TreeMap<String,Object>();var meta=r.getMetaData();
      for(int i=1;i<=meta.getColumnCount();i++){
        var key=meta.getColumnLabel(i).toLowerCase(Locale.ROOT);
        if(Set.of("request_key","request_hash","fingerprint","storage_key","browser_info","request_id").contains(key))continue;
        try{row.put(key,meta.getColumnType(i)==Types.TIMESTAMP?r.getObject(i,java.time.LocalDateTime.class):plain(r.getObject(i)));}catch(IOException error){throw new SQLException("导出附件读取失败",error);}
      }return row;
    },args);
  }
  private void add(Map<String,Object> data,String name,String sql,Object... args){data.put(name,query(sql,args));}
  private record FileRef(String kind,String id,String path,String key,long size,long parent,long circle,Integer version) {}
  private record Snapshot(Map<String,Object> data,List<FileRef> files) {}
  private Snapshot snapshot(Long user){
    var data=new TreeMap<String,Object>();String scope=postScope(user),member=member(user,"t.circle_id"),excluded=blocks.excludedSql(user);
    add(data,"profile","SELECT id,username,display_name,bio,avatar_color,created_at,email_address,email_verified_at FROM app_user WHERE id=?",user);
    add(data,"posts","SELECT p.* FROM post p WHERE p.author_id=? AND "+scope+" ORDER BY p.id",user);
    add(data,"contributions","SELECT t.* FROM contribution t JOIN post p ON p.id=t.post_id WHERE t.author_id=? AND t.moderation_hidden=FALSE AND "+scope+" AND (t.deleted=FALSE OR EXISTS(SELECT 1 FROM record_deletion d WHERE d.contribution_id=t.id AND d.purge_after>CURRENT_TIMESTAMP)) ORDER BY t.id",user);
    add(data,"comments","SELECT t.* FROM comment_entry t JOIN post p ON p.id=t.post_id WHERE t.author_id=? AND t.moderation_hidden=FALSE AND "+scope+" ORDER BY t.id",user);
    add(data,"revisions","SELECT t.* FROM record_revision t JOIN post p ON p.id=t.post_id WHERE t.author_id=? AND "+scope+" ORDER BY t.id",user);
    add(data,"drafts","SELECT * FROM post_draft WHERE author_id=? ORDER BY id",user);
    add(data,"mood_journals","SELECT * FROM mood_journal WHERE user_id=? ORDER BY id",user);
    add(data,"relationships","SELECT * FROM relationship_archive WHERE owner_id=? ORDER BY id",user);
    add(data,"relationship_entries","SELECT t.* FROM relationship_entry t JOIN relationship_archive a ON a.id=t.archive_id WHERE a.owner_id=? ORDER BY t.id",user);
    add(data,"memory_books","SELECT id,kind,title,description,from_date,to_date,status,cover_theme,created_at,updated_at FROM memory_book t WHERE owner_id=? AND (circle_id IS NULL OR "+member+") ORDER BY id",user);
    add(data,"memory_book_entries","SELECT t.* FROM memory_book_entry t JOIN memory_book b ON b.id=t.book_id JOIN post p ON p.id=t.post_id WHERE b.owner_id=? AND p.author_id=? AND "+scope+" ORDER BY t.id",user,user);
    add(data,"feedback","SELECT * FROM site_feedback WHERE user_id=? ORDER BY id",user);
    add(data,"feedback_messages","SELECT t.* FROM site_feedback_message t JOIN site_feedback f ON f.id=t.feedback_id WHERE f.user_id=? ORDER BY t.id",user);
    add(data,"direct_messages","SELECT id,conversation_id,body,removed,created_at FROM direct_message WHERE sender_id=? AND removed=FALSE ORDER BY id",user);
    add(data,"preservation_settings","SELECT reminders_enabled,reminder_days,email_reminders,notify_contacts,retention_days FROM account_preservation WHERE user_id=?",user);
    add(data,"trusted_contacts","SELECT id,contact_id,status,created_at,accepted_at FROM trusted_memory_contact WHERE owner_id=? ORDER BY id",user);
    add(data,"preservation_notices","SELECT id,kind,body,created_at,read_at FROM preservation_notice WHERE user_id=? ORDER BY id",user);
    add(data,"homepage_preferences","SELECT * FROM homepage_preference WHERE user_id=?",user);
    add(data,"notification_preferences","SELECT * FROM notification_preference WHERE user_id=?",user);
    add(data,"bookmarks","SELECT t.id,t.post_id,t.folder_id,t.created_at FROM bookmark t JOIN post p ON p.id=t.post_id WHERE t.user_id=? AND "+scope+" ORDER BY t.id",user);
    add(data,"bookmark_folders","SELECT * FROM bookmark_folder WHERE user_id=? ORDER BY id",user);
    add(data,"common_habits","SELECT t.* FROM common_habit t WHERE creator_id=? AND "+member+" ORDER BY id",user);
    add(data,"memory_calls","SELECT t.* FROM memory_call t WHERE organizer_id=? AND "+member+" ORDER BY id",user);
    add(data,"capsules","SELECT id,mode,title,opens_on,opens_at,created_at FROM time_capsule WHERE creator_id=? AND (circle_id IS NULL OR "+member(user,"time_capsule.circle_id")+") ORDER BY id",user);
    add(data,"shared_items","SELECT t.* FROM shared_item t WHERE owner_id=? AND "+member+" ORDER BY id",user);
    add(data,"shared_item_loans","SELECT t.* FROM shared_item_loan t JOIN shared_item s ON s.id=t.item_id WHERE t.borrower_id=? AND "+member(user,"s.circle_id")+" ORDER BY t.id",user);
    add(data,"ledger_expenses","SELECT t.* FROM ledger_expense t JOIN gathering_ledger l ON l.id=t.ledger_id WHERE t.recorded_by=? AND "+member(user,"l.circle_id")+" ORDER BY t.id",user);
    add(data,"ledger_settlements","SELECT t.* FROM ledger_settlement t JOIN gathering_ledger l ON l.id=t.ledger_id WHERE (t.from_user_id=? OR t.to_user_id=?) AND "+member(user,"l.circle_id")+" ORDER BY t.id",user,user);
    add(data,"post_reactions","SELECT t.* FROM post_reaction t JOIN post p ON p.id=t.post_id WHERE t.user_id=? AND "+scope+" ORDER BY t.id",user);
    add(data,"memory_game_submissions","SELECT t.* FROM memory_game_submission t JOIN memory_game g ON g.id=t.game_id WHERE t.user_id=? AND "+member(user,"g.circle_id")+" AND g.creator_id NOT IN ("+excluded+") ORDER BY t.id",user);
    add(data,"join_requests","SELECT id,circle_id,message,status,created_at,resolved_at FROM circle_join_request WHERE applicant_id=? ORDER BY id",user);
    add(data,"public_social_activities","SELECT * FROM public_social_activity WHERE author_id=? ORDER BY id",user);
    add(data,"preserved_records","SELECT t.* FROM preserved_record t JOIN post p ON p.id=t.post_id WHERE t.user_id=? AND "+scope+" ORDER BY t.post_id",user);
    for(var table:List.of("circle_activity","circle_anniversary","circle_checklist","circle_footprint","circle_footprint_route","circle_poll","memory_game","gathering_ledger"))
      add(data,table,"SELECT t.* FROM "+table+" t WHERE t.creator_id=? AND "+member+" ORDER BY t.id",user);
    add(data,"checklist_items","SELECT t.* FROM checklist_item t JOIN circle_checklist l ON l.id=t.list_id WHERE t.creator_id=? AND "+member(user,"l.circle_id")+" ORDER BY t.id",user);
    add(data,"habit_entries","SELECT t.* FROM habit_entry t JOIN common_habit h ON h.id=t.habit_id WHERE t.user_id=? AND "+member(user,"h.circle_id")+" ORDER BY t.id",user);
    add(data,"collaboration_sections","SELECT t.* FROM draft_collaboration_section t JOIN draft_collaboration c ON c.id=t.collaboration_id WHERE t.claimant_id=? AND "+member(user,"c.circle_id")+" ORDER BY t.id",user);
    add(data,"collaboration_suggestions","SELECT t.* FROM draft_collaboration_suggestion t JOIN draft_collaboration c ON c.id=t.collaboration_id WHERE t.author_id=? AND "+member(user,"c.circle_id")+" AND c.author_id NOT IN ("+excluded+") ORDER BY t.id",user);
    // opens_at 按 UTC 无时区时间保存，显式绑定 UTC，避免数据库会话时区提前开启或延迟导出。
    add(data,"capsule_entries","SELECT e.* FROM capsule_entry e JOIN time_capsule c ON c.id=e.capsule_id JOIN capsule_participant cp ON cp.capsule_id=c.id AND cp.user_id=e.author_id WHERE e.author_id=? AND c.creator_id NOT IN ("+excluded+") AND c.opens_at<=? AND (c.circle_id IS NULL OR EXISTS(SELECT 1 FROM circle_member cm WHERE cm.id=cp.member_id AND cm.user_id=e.author_id AND cm.circle_id=c.circle_id)) ORDER BY e.id",user,now());
    add(data,"memory_call_submissions","SELECT t.* FROM memory_call_submission t JOIN memory_call c ON c.id=t.call_id WHERE t.author_id=? AND "+member(user,"c.circle_id")+" AND c.organizer_id NOT IN ("+excluded+") AND t.selected=FALSE ORDER BY t.id",user);
    var files=new ArrayList<FileRef>();var imageRows=new ArrayList<Map<String,Object>>();
    for(var asset:assets.selectList(new QueryWrapper<MediaAsset>().eq("owner_id",user).orderByAsc("id"))){
      try{media.readable(asset.id,user);}catch(ApiException denied){
        if(denied.status!=HttpStatus.NOT_FOUND)throw denied;
        if(asset.capsuleEntryId!=null||asset.memoryCallSubmissionId!=null||asset.postId==null||db.queryForObject("SELECT COUNT(*) FROM post p WHERE p.id=? AND "+scope,Long.class,asset.postId)==0)continue;
        if(asset.contributionId!=null&&db.queryForObject("SELECT COUNT(*) FROM contribution c WHERE c.id=? AND c.author_id=? AND c.moderation_hidden=FALSE AND (c.deleted=FALSE OR EXISTS(SELECT 1 FROM record_deletion d WHERE d.contribution_id=c.id AND d.purge_after>CURRENT_TIMESTAMP))",Long.class,asset.contributionId,user)==0)continue;
      }
      String path="images/"+asset.id+("image/png".equals(asset.contentType)?".png":".jpg");
      var meta=new TreeMap<String,Object>();meta.put("id",asset.id);meta.put("path",path);meta.put("size",asset.fileSize);meta.put("caption",asset.caption);meta.put("post_id",asset.postId);meta.put("contribution_id",asset.contributionId);imageRows.add(meta);
      files.add(new FileRef("IMAGE",asset.id,path,asset.storageKey,asset.fileSize,0,0,null));
    }data.put("images",imageRows);
    var libraryRows=query("SELECT v.* ,t.circle_id FROM circle_file_version v JOIN circle_file t ON t.id=v.file_id WHERE v.uploader_id=? AND t.deleted=FALSE AND "+member+" ORDER BY v.id",user);
    var acceptedLibrary=new ArrayList<Map<String,Object>>();
    for(var row:libraryRows){long circle=num(row,"circle_id"),parent=num(row,"file_id");int version=(int)num(row,"version_number");
      try{library.downloadForExport(circle,parent,user,version);}catch(ApiException denied){if(denied.status==HttpStatus.NOT_FOUND)continue;throw denied;}catch(IOException error){throw ApiException.bad("文件资料缺失，请修复后再完整导出");}
      String id=row.get("id").toString(),path="files/"+id+".bin";row.put("path",path);acceptedLibrary.add(row);
      files.add(new FileRef("LIBRARY",id,path,"",num(row,"file_size"),parent,circle,version));
    }data.put("library_versions",acceptedLibrary);
    var photoRows=query("SELECT t.*,s.circle_id FROM shared_item_photo t JOIN shared_item s ON s.id=t.item_id WHERE t.uploader_id=? AND "+member(user,"s.circle_id")+" ORDER BY t.id",user);
    var acceptedPhotos=new ArrayList<Map<String,Object>>();
    for(var row:photoRows){String id=row.get("id").toString();long parent=num(row,"item_id"),circle=num(row,"circle_id");
      try{shared.photo(circle,parent,id,user);}catch(ApiException denied){if(denied.status==HttpStatus.NOT_FOUND)continue;throw denied;}catch(IOException error){throw ApiException.bad("物品照片缺失，请修复后再完整导出");}
      String path="shared-items/"+id+".jpg";row.put("path",path);acceptedPhotos.add(row);files.add(new FileRef("SHARED",id,path,"",num(row,"file_size"),parent,circle,null));
    }data.put("shared_item_photos",acceptedPhotos);
    add(data,"voice_memos","SELECT v.id,v.post_id,v.contribution_id,v.content_type,v.file_size,v.created_at FROM memory_voice_memo v JOIN post p ON p.id=v.post_id WHERE v.author_id=? AND "+scope+" AND (v.contribution_id IS NULL OR EXISTS(SELECT 1 FROM contribution c WHERE c.id=v.contribution_id AND c.author_id=v.author_id AND c.moderation_hidden=FALSE AND (c.deleted=FALSE OR EXISTS(SELECT 1 FROM record_deletion d WHERE d.contribution_id=c.id AND d.purge_after>CURRENT_TIMESTAMP)))) ORDER BY v.id",user);
    @SuppressWarnings("unchecked") var voices=(List<Map<String,Object>>)data.get("voice_memos");
    for(var v:voices){String id=v.get("id").toString(),path="audio/"+id+".bin";v.put("path",path);files.add(new FileRef("AUDIO",id,path,"",num(v,"file_size"),0,0,null));}
    data.put("excluded",Map.of("scope","已退出圈子、审核隐藏、到期删除、未开启的密封胶囊及他人正文不会因导出获得额外读取权限"));
    return new Snapshot(data,files);
  }
  private static long num(Map<String,Object> row,String key){return ((Number)row.get(key)).longValue();}
  private String hash(Map<String,Object> data){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(data)));}catch(Exception error){throw new IllegalStateException("导出资料指纹生成失败",error);}}
  public String fingerprint(Long user){return hash(snapshot(user).data());}
  @Transactional(isolation=Isolation.REPEATABLE_READ,rollbackFor=Exception.class)
  public Exported export(Long user,String password,PreservationService service)throws IOException{
    service.confirm(user,password);rows.lock(user);
    if(!slots.tryAcquire())throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,"EXPORT_BUSY","完整导出正在处理中，请稍后重试");
    Path output=null;
    try{
      var snapshot=snapshot(user);
      output=Files.createTempFile("between-account-export-",".zip");
      try(var zip=new ZipOutputStream(Files.newOutputStream(output),StandardCharsets.UTF_8)){
        put(zip,"account.json",json.writerWithDefaultPrettyPrinter().writeValueAsBytes(Map.of("schemaVersion",1,"format","between-account-archive","data",snapshot.data())));
        for(var f:snapshot.files()){
          InputStream input;
          if(f.kind().equals("AUDIO")){
            var bytes=db.queryForObject("SELECT audio_data FROM memory_voice_memo WHERE id=? AND author_id=?",byte[].class,Long.valueOf(f.id()),user);
            if(bytes==null)throw new IOException("导出语音缺失");input=new ByteArrayInputStream(bytes);
          }else {var resource=switch(f.kind()){
            case "IMAGE"->media.storage().read(f.key());case "LIBRARY"->library.downloadForExport(f.circle(),f.parent(),user,f.version()).resource();
            default->shared.photo(f.circle(),f.parent(),f.id(),user).resource();};
            input=resource.getInputStream();}
          try(input){zip.putNextEntry(new ZipEntry(f.path()));if(input.transferTo(zip)!=f.size())throw new IOException("导出附件缺失或已变化");zip.closeEntry();}
        }
        put(zip,"README.txt",("之间 · 完整账号导出\naccount.json 为本人当前权限内的资料清单，附件按 path 关联。\n不含密码、验证码、密钥、设备会话和他人正文。已退出圈子、审核隐藏和未开启密封内容遵守原权限。\n下载文件由本人保管；本站无法确认浏览器下载是否完成，请打开文件核对后再确认已保存。\n").getBytes(StandardCharsets.UTF_8));
      }
      var receipt=UUID.randomUUID().toString();db.update("DELETE FROM preservation_export_receipt WHERE user_id=? AND created_at<?",user,now().minusDays(1));
      db.update("INSERT INTO preservation_export_receipt(id,user_id,fingerprint,created_at) VALUES(?,?,?,?)",receipt,user,hash(snapshot.data()),now());
      var exportedPath=output;
      org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization(){
        @Override public void afterCompletion(int status){if(status!=STATUS_COMMITTED)try{Files.deleteIfExists(exportedPath);}catch(IOException ignored){/* 临时目录由系统周期清理。 */}}
      });
      return new Exported(output,receipt);
    }catch(IOException|RuntimeException error){if(output!=null)try{Files.deleteIfExists(output);}catch(IOException cleanupError){error.addSuppressed(cleanupError);}throw error;}
    finally{slots.release();}
  }
  private static void put(ZipOutputStream zip,String path,byte[] bytes)throws IOException{zip.putNextEntry(new ZipEntry(path));zip.write(bytes);zip.closeEntry();}
}
