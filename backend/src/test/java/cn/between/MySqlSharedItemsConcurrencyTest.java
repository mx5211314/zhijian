package cn.between;

import static cn.between.shareditem.SharedItemContracts.*;
import static org.assertj.core.api.Assertions.*;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.shareditem.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties="between.shared-items.scheduling-enabled=false")
@ActiveProfiles({"test","mysqltest"})
@EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST",matches="true")
class MySqlSharedItemsConcurrencyTest {
  @Autowired SharedItemService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMapper circleRows;
  @Autowired JdbcTemplate db;
  AppUser owner, borrower, friend;
  Long circleId;
  @BeforeEach void setup() {
    assertThat(db.queryForObject("SELECT DATABASE()",String.class)).isEqualTo("zhijian_test_db");
    owner=account("物主"); borrower=account("借用人"); friend=account("朋友");
    circleId=circles.create(owner.id,"物品并发验证","","forest").id();
    circles.addMember(circleId,borrower.id,"MEMBER"); circles.addMember(circleId,friend.id,"MEMBER");
  }
  AppUser account(String name) {
    var u=new AppUser(); u.username="loanrace_"+UUID.randomUUID().toString().replace("-","").substring(0,15); u.displayName=name;
    u.passwordHash="test"; u.avatarColor="sage"; u.bio=""; u.authVersion=0L; u.createdAt=SharedItemService.now(); users.insert(u); return u;
  }
  @AfterEach void cleanup() {
    if(circleId!=null) circleRows.deleteById(circleId);
    for(var u:Arrays.asList(owner,borrower,friend)) if(u!=null) users.deleteById(u.id);
  }
  String key() { return UUID.randomUUID().toString(); }
  ItemView item() throws Exception { return service.create(circleId,owner.id,new Registration("同一台相机","",owner.id,key()),List.of()); }
  LoanView application(ItemView item, AppUser user) { return service.apply(circleId,item.id(),user.id,new Application(SharedItemService.today(),SharedItemService.today().plusDays(3),"借用",key())); }
  @FunctionalInterface interface Call { Object run() throws Exception; }
  List<Object> race(Call one, Call two) throws Exception {
    var gate=new CyclicBarrier(2); var pool=Executors.newFixedThreadPool(2);
    try {
      var a=pool.submit(()->{gate.await(10,TimeUnit.SECONDS);try{return one.run();}catch(ApiException e){return e.status.value();}});
      var b=pool.submit(()->{gate.await(10,TimeUnit.SECONDS);try{return two.run();}catch(ApiException e){return e.status.value();}});
      return List.of(a.get(20,TimeUnit.SECONDS),b.get(20,TimeUnit.SECONDS));
    } finally { pool.shutdownNow(); }
  }
  @Test void concurrentApprovalsOnlyReserveOneBorrower() throws Exception {
    var item=item(); var a=application(item,borrower); var b=application(item,friend);
    var results=race(()->service.decide(circleId,item.id(),a.id(),owner.id,new Decision(true,0L)),
      ()->service.decide(circleId,item.id(),b.id(),owner.id,new Decision(true,0L)));
    assertThat(results.stream().filter(LoanView.class::isInstance)).hasSize(1);
    assertThat(results).contains(409);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM shared_item_loan WHERE item_id=? AND status='APPROVED'",Long.class,item.id())).isEqualTo(1);
  }
  @Test void concurrentRetriesCreateOneItemAndOneHandover() throws Exception {
    var registration=new Registration("幂等相机","",owner.id,key());
    var results=race(()->service.create(circleId,owner.id,registration,List.of()),()->service.create(circleId,owner.id,registration,List.of()));
    assertThat(results).allMatch(ItemView.class::isInstance);
    assertThat(results.stream().map(r->((ItemView)r).id()).distinct()).hasSize(1);
    var item=(ItemView)results.getFirst(); var pending=application(item,borrower);
    var loan=service.decide(circleId,item.id(),pending.id(),owner.id,new Decision(true,0L));
    var handover=new Handover("OUT","配件齐全",loan.revision(),key());
    var handed=race(()->service.handover(circleId,item.id(),loan.id(),owner.id,handover,List.of()),
      ()->service.handover(circleId,item.id(),loan.id(),owner.id,handover,List.of()));
    assertThat(handed).allMatch(LoanView.class::isInstance);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM shared_item_handover WHERE loan_id=?",Long.class,loan.id())).isEqualTo(1);
  }
  @Test void returningAndExtendingSameRevisionHaveOneWinner() throws Exception {
    var item=item(); var pending=application(item,borrower);
    var approved=service.decide(circleId,item.id(),pending.id(),owner.id,new Decision(true,0L));
    var loan=service.handover(circleId,item.id(),pending.id(),owner.id,new Handover("OUT","借出",approved.revision(),key()),List.of());
    var results=race(()->service.extend(circleId,item.id(),loan.id(),owner.id,new Extension(loan.dueOn().plusDays(2),"延期",loan.revision())),
      ()->service.handover(circleId,item.id(),loan.id(),owner.id,new Handover("RETURN","归还",loan.revision(),key()),List.of()));
    assertThat(results.stream().filter(LoanView.class::isInstance)).hasSize(1); assertThat(results).contains(409);
  }
  @Test void concurrentReminderWorkersDoNotDuplicateNotices() throws Exception {
    var item=item(); var pending=application(item,borrower);
    var approved=service.decide(circleId,item.id(),pending.id(),owner.id,new Decision(true,0L));
    var loan=service.handover(circleId,item.id(),pending.id(),owner.id,new Handover("OUT","借出",approved.revision(),key()),List.of());
    race(()->{service.remindOne(loan.id(),loan.dueOn());return true;},()->{service.remindOne(loan.id(),loan.dueOn());return true;});
    assertThat(db.queryForObject("SELECT COUNT(*) FROM shared_item_notice WHERE loan_id=? AND kind='DUE'",Long.class,loan.id())).isEqualTo(2);
  }
}
