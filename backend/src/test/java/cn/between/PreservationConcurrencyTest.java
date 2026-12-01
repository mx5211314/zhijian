package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import cn.between.preservation.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles("test")
class PreservationConcurrencyTest {
  @Autowired PreservationService service;
  @Autowired PreservationRepository rows;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired AppUserMapper users;
  @Autowired PlatformTransactionManager manager;
  @MockitoSpyBean JdbcTemplate db;
  Long user,circle,post;
  LocalDateTime instant=LocalDateTime.now(Clock.systemUTC());

  @BeforeEach void setup(){
    var u=new AppUser();u.username="presrace_"+UUID.randomUUID().toString().substring(0,15);u.displayName="并发保护";
    u.passwordHash="hash";u.avatarColor="sage";u.bio="";u.authVersion=0L;u.createdAt=instant;users.insert(u);user=u.id;
    circle=circles.create(user,"自动清理并发保护","","forest").id();rows.ensure(user);
    post=posts.create(user,new PostInput("NOTE","CIRCLE",circle,"保护记录","不能误删",null,"","","",List.of())).id();
    db.update("UPDATE post SET updated_at=? WHERE id=?",instant.minusDays(400),post);
    db.update("UPDATE account_preservation SET retention_days=365,retention_enabled_at=? WHERE user_id=?",instant.minusDays(1),user);
  }
  @AfterEach void cleanup(){db.update("UPDATE account_preservation SET retention_days=0,reminders_enabled=FALSE WHERE user_id=?",user);}

  @Test void settingProtectionAfterCandidateScanPreventsDeletion()throws Exception{
    whileCircleLockedAndCandidateSelected(()->db.update("INSERT INTO preserved_record(post_id,user_id,created_at) VALUES(?,?,?)",post,user,instant));
  }
  @Test void disablingRetentionAfterCandidateScanPreventsDeletion()throws Exception{
    whileCircleLockedAndCandidateSelected(()->db.update("UPDATE account_preservation SET retention_days=0,retention_enabled_at=NULL WHERE user_id=?",user));
  }
  @Test void archivingAfterCandidateScanPreventsDeletion()throws Exception{
    whileCircleLockedAndCandidateSelected(()->db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circle));
  }
  @Test void interactionAfterCandidateScanPreventsDeletion()throws Exception{
    whileCircleLockedAndCandidateSelected(()->posts.comment(post,user,"先取得圈子锁的评论必须保护记录"));
  }
  void whileCircleLockedAndCandidateSelected(Runnable change)throws Exception{
    var selected=new CountDownLatch(1);
    doAnswer(invocation->{var result=invocation.callRealMethod();if(((String)invocation.getArgument(0)).startsWith("SELECT p.id FROM post p JOIN account_preservation"))selected.countDown();return result;})
      .when(db).queryForList(anyString(),eq(Long.class),any(Object[].class));
    try(var executor=Executors.newSingleThreadExecutor()){
      var future=new java.util.concurrent.atomic.AtomicReference<Future<Integer>>();
      new TransactionTemplate(manager).executeWithoutResult(status->{
        db.queryForList("SELECT id FROM circle WHERE id=? FOR UPDATE",circle);
        future.set(executor.submit(()->service.runRetentionBatch(instant)));
        try{assertThat(selected.await(15,TimeUnit.SECONDS)).as("调度必须先读取到旧候选").isTrue();}catch(InterruptedException error){Thread.currentThread().interrupt();throw new RuntimeException(error);}
        change.run();
      });
      assertThat(future.get().get(20,TimeUnit.SECONDS)).isZero();
      assertThat(db.queryForObject("SELECT deleted FROM post WHERE id=?",Boolean.class,post)).isFalse();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM record_deletion WHERE post_id=?",Long.class,post)).isZero();
    }
  }
}
