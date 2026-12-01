package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.domain.AppUser;
import cn.between.domain.MediaAsset;
import cn.between.media.MediaStorage;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.MediaAssetMapper;
import cn.between.preservation.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class PreservationDeletionFailureTest {
  @Autowired PreservationService service;
  @Autowired PreservationRepository rows;
  @Autowired JdbcTemplate db;
  @Autowired AppUserMapper users;
  @Autowired MediaAssetMapper assets;
  @Autowired MediaStorage storage;
  @Test void singleAccountFailureRollsBackAndNextAccountStillFinishes()throws Exception{
    var now=LocalDateTime.now(Clock.systemUTC());var first=account();var second=account();
    rows.ensure(first);rows.ensure(second);
    db.update("UPDATE account_preservation SET state='DELETION_PENDING',delete_after=? WHERE user_id IN (?,?)",now.minusDays(1),first,second);
    var token=UUID.randomUUID().toString();db.update("INSERT INTO preservation_export_receipt(id,user_id,fingerprint,created_at) VALUES(?,?,?,?)",token,first,"a".repeat(64),now);
    var image=new MediaAsset();image.id=UUID.randomUUID().toString();image.ownerId=first;image.storageKey=image.id+".png";
    image.contentType="image/png";image.fileSize=3L;image.width=1;image.height=1;image.createdAt=now;
    assets.insert(image);storage.write(image.storageKey,new byte[]{1,2,3});
    // 在删除回执之后、清理账号完成之前制造异常，核验整账号回滚。
    db.execute("ALTER TABLE app_user ADD CONSTRAINT ck_preservation_failure CHECK(id<>"+first+" OR display_name<>'已注销用户')");
    try{
      assertThat(service.runDeletionBatch(now)).isEqualTo(1);
      assertThat(service.status(first).state()).isEqualTo("DELETION_PENDING");assertThat(service.status(second).state()).isEqualTo("DELETED");
      assertThat(db.queryForObject("SELECT COUNT(*) FROM preservation_export_receipt WHERE id=?",Long.class,token)).isEqualTo(1);
      assertThat(assets.selectById(image.id)).isNotNull();assertThat(storage.read(image.storageKey).exists()).isTrue();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM preservation_file_cleanup WHERE storage_key=?",Long.class,image.storageKey)).isZero();
      db.execute("ALTER TABLE app_user DROP CONSTRAINT ck_preservation_failure");
      assertThat(service.runDeletionBatch(now)).isEqualTo(1);assertThat(service.status(first).state()).isEqualTo("DELETED");
      assertThat(assets.selectById(image.id)).isNull();assertThat(storage.read(image.storageKey).exists()).isFalse();
    }finally{
      try{db.execute("ALTER TABLE app_user DROP CONSTRAINT ck_preservation_failure");}catch(Exception ignored){}
      db.update("UPDATE account_preservation SET state='DELETED' WHERE user_id IN (?,?)",first,second);
      storage.delete(image.storageKey);
    }
  }
  Long account(){var u=new AppUser();u.username="failure_"+UUID.randomUUID().toString().substring(0,20);u.passwordHash="hash";u.displayName="未注销";u.bio="";u.avatarColor="sage";u.authVersion=0L;u.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(u);return u.id;}
}
