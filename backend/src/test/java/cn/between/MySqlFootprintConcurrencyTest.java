package cn.between;

import static cn.between.footprint.FootprintContracts.*;
import static org.assertj.core.api.Assertions.*;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.footprint.FootprintService;
import cn.between.persistence.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles({"test","mysqltest"})
@EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST",matches="true")
class MySqlFootprintConcurrencyTest {
  @Autowired FootprintService footprints;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMapper circleRows;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactions;
  AppUser owner,friend;
  Long circleId;

  @BeforeEach void setup() {
    assertThat(jdbc.queryForObject("SELECT DATABASE()",String.class)).isEqualTo("zhijian_test_db");
    owner=account("圈主"); friend=account("圈友");
    circleId=circles.create(owner.id,"足迹并发验收","","forest").id();
    circles.addMember(circleId,friend.id,"MEMBER");
  }
  AppUser account(String name) {
    var row=new AppUser(); row.username="fc_"+UUID.randomUUID().toString().replace("-","").substring(0,20);
    row.displayName=name; row.passwordHash="test"; row.bio=""; row.avatarColor="sage"; row.authVersion=0L;
    row.createdAt=LocalDateTime.now(Clock.systemUTC()); users.insert(row); return row;
  }
  Content content(String title) {
    return new Content(title,"","杭州","CITY",new BigDecimal("30.2675"),new BigDecimal("120.1539"),null,null,null);
  }
  FootprintView create() {return footprints.create(circleId,owner.id,new Create(content("一起散步"),UUID.randomUUID().toString()));}

  @AfterEach void cleanup() {
    if(circleId!=null) {
      // 仅删除本用例创建的圈子和足迹，路线站点由外键清理。
      jdbc.update("DELETE FROM circle_footprint_route WHERE circle_id=?",circleId);
      jdbc.update("DELETE FROM circle_footprint WHERE circle_id=?",circleId);
      circleRows.deleteById(circleId);
    }
    if(owner!=null) users.deleteById(owner.id);
    if(friend!=null) users.deleteById(friend.id);
  }

  <T> List<T> together(Callable<T> first,Callable<T> second) throws Exception {
    var ready=new CountDownLatch(2); var start=new CountDownLatch(1);
    try(var pool=Executors.newFixedThreadPool(2)) {
      var a=pool.submit(()->{ready.countDown();assertThat(start.await(5,TimeUnit.SECONDS)).isTrue();return first.call();});
      var b=pool.submit(()->{ready.countDown();assertThat(start.await(5,TimeUnit.SECONDS)).isTrue();return second.call();});
      assertThat(ready.await(5,TimeUnit.SECONDS)).isTrue(); start.countDown();
      return List.of(a.get(15,TimeUnit.SECONDS),b.get(15,TimeUnit.SECONDS));
    }
  }
  String attempt(Runnable action) {try {action.run();return "saved";} catch(ApiException denied) {return denied.code;}}

  @Test void identicalFootprintCreatesReturnTheSameIdentifier() throws Exception {
    var input=new Create(content("一次足迹"),UUID.randomUUID().toString());
    var results=together(()->footprints.create(circleId,owner.id,input).id(),()->footprints.create(circleId,owner.id,input).id());
    assertThat(results.getFirst()).isEqualTo(results.getLast());
    assertThat(footprints.list(circleId,owner.id).items()).hasSize(1);
  }

  @Test void competingFootprintEditsHaveExactlyOneWinner() throws Exception {
    var item=create();
    var results=together(
      ()->attempt(()->footprints.edit(circleId,item.id(),owner.id,new Edit(content("一号浏览器"),0L))),
      ()->attempt(()->footprints.edit(circleId,item.id(),owner.id,new Edit(content("二号浏览器"),0L))));
    assertThat(results).containsExactlyInAnyOrder("saved","FOOTPRINT_CHANGED");
    assertThat(footprints.list(circleId,owner.id).items().getFirst().revision()).isEqualTo(1);
  }

  @Test void identicalRouteCreatesReturnOneOrderedRoute() throws Exception {
    var a=create(); var b=create();
    var input=new CreateRoute(new RouteContent("一起的两站","",List.of(b.id(),a.id())),UUID.randomUUID().toString());
    var results=together(()->footprints.createRoute(circleId,owner.id,input).id(),()->footprints.createRoute(circleId,owner.id,input).id());
    assertThat(results.getFirst()).isEqualTo(results.getLast());
    assertThat(footprints.routes(circleId,owner.id)).hasSize(1);
    assertThat(footprints.routes(circleId,owner.id).getFirst().stops()).extracting(FootprintView::id).containsExactly(b.id(),a.id());
  }

  @Test void routeReorderingAndFootprintDeletionNeverLeavePartialRoutes() throws Exception {
    var a=create(); var b=create();
    var route=footprints.createRoute(circleId,owner.id,new CreateRoute(new RouteContent("两站回忆","",List.of(a.id(),b.id())),UUID.randomUUID().toString()));
    var results=together(
      ()->attempt(()->footprints.editRoute(circleId,route.id(),owner.id,new EditRoute(new RouteContent("反向回顾","",List.of(b.id(),a.id())),0L))),
      ()->attempt(()->footprints.delete(circleId,a.id(),owner.id,0L)));
    assertThat(results.getLast()).isEqualTo("saved");
    assertThat(results.getFirst()).isIn("saved","NOT_FOUND");
    assertThat(footprints.routes(circleId,owner.id)).isEmpty();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_footprint_route_stop WHERE route_id=?",Long.class,route.id())).isZero();
  }

  @Test void waitingCreationRechecksArchiveAfterTheCircleLock() throws Exception {
    assertThat(waitingCreate(true)).isEqualTo("INVALID_INPUT");
  }
  @Test void waitingCreationRechecksMembershipAfterTheCircleLock() throws Exception {
    assertThat(waitingCreate(false)).isEqualTo("NOT_FOUND");
  }
  String waitingCreate(boolean archive) throws Exception {
    var started=new CountDownLatch(1);
    try(var pool=Executors.newSingleThreadExecutor()) {
      var pending=new TransactionTemplate(transactions).execute(status->{
        circleRows.lockById(circleId);
        var future=pool.submit(()->{
          started.countDown();return attempt(()->footprints.create(circleId,friend.id,new Create(content("等待中的足迹"),UUID.randomUUID().toString())));
        });
        try {
          assertThat(started.await(5,TimeUnit.SECONDS)).isTrue();
          assertThatThrownBy(()->future.get(200,TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
        } catch(InterruptedException failure) {Thread.currentThread().interrupt();throw new IllegalStateException(failure);}
        if(archive) circles.archive(circleId,owner.id);
        else circles.removeMember(circleId,friend.id,owner.id, "测试操作原因");
        return future;
      });
      assertThat(pending).isNotNull();
      var result=pending.get(10,TimeUnit.SECONDS);
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM circle_footprint WHERE circle_id=?",Long.class,circleId)).isZero();
      return result;
    }
  }
}
