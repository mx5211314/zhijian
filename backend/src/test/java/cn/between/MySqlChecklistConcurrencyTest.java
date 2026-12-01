package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.checklist.*;
import cn.between.checklist.ChecklistContracts.*;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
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
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@ActiveProfiles({"test", "mysqltest"})
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlChecklistConcurrencyTest {
  @Autowired ChecklistService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMapper circleRows;
  @Autowired CircleChecklistMapper listRows;
  @Autowired ChecklistItemMapper itemRows;
  @Autowired PostMapper posts;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactions;
  AppUser owner, friend, other;
  Long circleId;
  ListView list;

  @BeforeEach void setup() {
    assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("zhijian_test_db");
    owner = account("圈主"); friend = account("圈友"); other = account("另一圈友");
    circleId = circles.create(owner.id, "清单并发测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER"); circles.addMember(circleId, other.id, "MEMBER");
    list = service.create(circleId, owner.id, new CreateList("一起出发", "", "WISH", UUID.randomUUID().toString()));
  }
  AppUser account(String name) {
    var user = new AppUser(); user.username = "cc_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    user.displayName = name; user.passwordHash = "test"; user.bio = ""; user.avatarColor = "sage"; user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(user); return user;
  }
  @AfterEach void cleanup() {
    // 仅删除本用例新建的数据；临时 MySQL 与任何现有库完全独立。
    if (circleId != null) {
      for (var row : listRows.selectList(new QueryWrapper<CircleChecklist>().eq("circle_id", circleId)))
        itemRows.delete(new QueryWrapper<ChecklistItem>().eq("list_id", row.id));
      listRows.delete(new QueryWrapper<CircleChecklist>().eq("circle_id", circleId));
      jdbc.update("DELETE FROM post WHERE circle_id = ?", circleId);
      jdbc.update("DELETE FROM circle_member WHERE circle_id = ?", circleId);
      jdbc.update("DELETE FROM circle WHERE id = ?", circleId);
      jdbc.update("DELETE FROM app_user WHERE id IN (?, ?, ?)", owner.id, friend.id, other.id);
    }
  }
  ItemView item() { return service.add(circleId, list.id(), owner.id, new CreateItem("看海", "", null, UUID.randomUUID().toString())); }
  String attempt(Runnable run) { try { run.run(); return "saved"; } catch (ApiException error) { return error.code; } }
  <T> List<T> together(Callable<T> a, Callable<T> b) throws Exception {
    var ready = new CountDownLatch(2); var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var first = executor.submit(() -> { ready.countDown(); assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); return a.call(); });
      var second = executor.submit(() -> { ready.countDown(); assertThat(start.await(5, TimeUnit.SECONDS)).isTrue(); return b.call(); });
      assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue(); start.countDown(); return List.of(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS));
    }
  }
  @Test void concurrentCreateAndAddReuseKeysWithoutDuplicates() throws Exception {
    var create = new CreateList("准备旅行", "", "PREPARATION", UUID.randomUUID().toString());
    var created = together(() -> service.create(circleId, friend.id, create).id(), () -> service.create(circleId, friend.id, create).id());
    assertThat(created.getFirst()).isEqualTo(created.getLast());
    var input = new CreateItem("相机", "", null, UUID.randomUUID().toString());
    var added = together(() -> service.add(circleId, list.id(), friend.id, input).id(), () -> service.add(circleId, list.id(), friend.id, input).id());
    assertThat(added.getFirst()).isEqualTo(added.getLast()); assertThat(service.detail(circleId, list.id(), friend.id, "all", null).items()).hasSize(1);
  }
  @Test void competingClaimsAndEditsHaveExactlyOneWinner() throws Exception {
    var item = item();
    var claims = together(() -> attempt(() -> service.claim(circleId, list.id(), item.id(), friend.id, new Claim(true, 0L))),
      () -> attempt(() -> service.claim(circleId, list.id(), item.id(), other.id, new Claim(true, 0L))));
    assertThat(claims).containsExactlyInAnyOrder("saved", "CHECKLIST_CHANGED");
    var edits = together(() -> attempt(() -> service.edit(circleId, list.id(), owner.id, new EditList("一号编辑", "", "WISH", 0L))),
      () -> attempt(() -> service.edit(circleId, list.id(), owner.id, new EditList("二号编辑", "", "WISH", 0L))));
    assertThat(edits).containsExactlyInAnyOrder("saved", "CHECKLIST_CHANGED");
  }
  @Test void repeatedConcurrentMemoriesCreateOnePostAndInvalidPhotosRollback() throws Exception {
    var item = item(); var completed = service.complete(circleId, list.id(), item.id(), owner.id, new Completion(true, 0L));
    var invalid = new MemoryInput(completed.revision(), "回忆", "完成了", LocalDate.of(2026, 11, 26), "", List.of(UUID.randomUUID().toString()), Map.of());
    long before = posts.selectCount(null);
    assertThatThrownBy(() -> service.memory(circleId, list.id(), item.id(), friend.id, invalid)).isInstanceOf(ApiException.class);
    assertThat(posts.selectCount(null)).isEqualTo(before); assertThat(itemRows.selectById(item.id()).memoryPostId).isNull();
    var input = new MemoryInput(completed.revision(), "回忆", "完成了", LocalDate.of(2026, 11, 26), "", List.of(), Map.of());
    var results = together(() -> service.memory(circleId, list.id(), item.id(), friend.id, input).postId(),
      () -> service.memory(circleId, list.id(), item.id(), friend.id, input).postId());
    assertThat(results.getFirst()).isEqualTo(results.getLast()); assertThat(posts.selectCount(null)).isEqualTo(before + 1);
  }
  @Test void waitingWriterRechecksArchiveAfterCircleLock() throws Exception {
    var item = item(); var tx = new TransactionTemplate(transactions); tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    try (var pool = Executors.newSingleThreadExecutor()) {
      var future = tx.execute(status -> {
        circleRows.lockById(circleId);
        var started = new CountDownLatch(1);
        var pending = pool.submit(() -> { started.countDown(); return attempt(() -> service.claim(circleId, list.id(), item.id(), friend.id, new Claim(true, 0L))); });
        try { assertThat(started.await(5, TimeUnit.SECONDS)).isTrue(); } catch (InterruptedException error) { throw new IllegalStateException(error); }
        circles.archive(circleId, owner.id); return pending;
      });
      assertThat(future.get(10, TimeUnit.SECONDS)).isEqualTo("INVALID_INPUT");
      assertThat(itemRows.selectById(item.id()).assigneeMemberId).isNull();
    }
  }
  @Test void waitingWriterRechecksMembershipAndLeavingClearsAssignment() throws Exception {
    var item = item(); var tx = new TransactionTemplate(transactions); tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    try (var pool = Executors.newSingleThreadExecutor()) {
      var future = tx.execute(status -> {
        circleRows.lockById(circleId); var started = new CountDownLatch(1);
        var pending = pool.submit(() -> { started.countDown(); return attempt(() -> service.claim(circleId, list.id(), item.id(), friend.id, new Claim(true, 0L))); });
        try { assertThat(started.await(5, TimeUnit.SECONDS)).isTrue(); } catch (InterruptedException error) { throw new IllegalStateException(error); }
        circles.removeMember(circleId, friend.id, owner.id, "测试操作原因"); return pending;
      });
      assertThat(future.get(10, TimeUnit.SECONDS)).isEqualTo("NOT_FOUND");
      assertThat(itemRows.selectById(item.id()).assigneeMemberId).isNull();
    }
  }
  @Test void deletingLinkedMemoryReleasesForeignKeyAndNeverRepublishesIt() {
    var item = item(); var completed = service.complete(circleId, list.id(), item.id(), owner.id, new Completion(true, 0L));
    var input = new MemoryInput(completed.revision(), "回忆", "完成了", LocalDate.of(2026, 11, 26), "", List.of(), Map.of());
    var result = service.memory(circleId, list.id(), item.id(), friend.id, input);
    jdbc.update("DELETE FROM post WHERE id = ?", result.postId());
    var after = service.detail(circleId, list.id(), owner.id, "all", null).items().getFirst();
    assertThat(after.memoryPostId()).isNull(); assertThat(after.canReopen()).isFalse(); assertThat(after.canWriteMemory()).isFalse();
    assertThatThrownBy(() -> service.memory(circleId, list.id(), item.id(), friend.id, input)).isInstanceOf(ApiException.class);
  }
}
