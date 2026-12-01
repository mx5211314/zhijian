package cn.between;

import static org.assertj.core.api.Assertions.*;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.voice.MemoryVoiceMemoService;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MemoryVoiceMemoConcurrencyTest {
  @Autowired MemoryVoiceMemoService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired PostMapper posts;
  @Autowired JdbcTemplate db;
  AppUser owner;
  final List<Long> postIds = new ArrayList<>(), circleIds = new ArrayList<>();
  @BeforeEach void setup() {
    owner = new AppUser(); owner.username = "vrace_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    owner.displayName = "语音并发作者"; owner.passwordHash = "test"; owner.bio = ""; owner.avatarColor = "sage";
    owner.authVersion = 0L; owner.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(owner);
  }
  Post memory() {
    var circleId = circles.create(owner.id, "语音并发测试", "", "forest").id(); circleIds.add(circleId);
    var p = new Post(); p.authorId = owner.id; p.circleId = circleId; p.kind = "MEMORY"; p.visibility = "CIRCLE";
    p.title = "语音"; p.body = "记录"; p.timeLabel = ""; p.location = ""; p.linkUrl = "";
    p.createdAt = owner.createdAt; p.updatedAt = owner.createdAt; p.deleted = false; p.moderationHidden = false; p.revision = 0L;
    posts.insert(p); postIds.add(p.id); return p;
  }
  @AfterEach void cleanup() {
    for (var id : postIds) db.update("DELETE FROM post WHERE id=?", id);
    for (var id : circleIds) db.update("DELETE FROM circle WHERE id=?", id);
    if (owner != null) users.deleteById(owner.id);
    postIds.clear(); circleIds.clear();
  }
  @FunctionalInterface interface Call { Object run() throws Exception; }
  List<Object> race(Call a, Call b) throws Exception {
    var gate = new CyclicBarrier(2); var pool = Executors.newFixedThreadPool(2);
    try {
      var one = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); try { return a.run(); } catch (ApiException e) { return e.status.value(); } });
      var two = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); try { return b.run(); } catch (ApiException e) { return e.status.value(); } });
      return List.of(one.get(25, TimeUnit.SECONDS), two.get(25, TimeUnit.SECONDS));
    } finally { pool.shutdownNow(); }
  }
  LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Shanghai")); }
  @Test void sameTargetConcurrentUploadsSaveExactlyOneAndConsumeOneQuota() throws Exception {
    var p = memory();
    var result = race(() -> service.upload(p.id, owner.id, null, VoiceTestAudio.file()), () -> service.upload(p.id, owner.id, null, VoiceTestAudio.file()));
    assertThat(result.stream().filter(MemoryVoiceMemoService.Memo.class::isInstance)).hasSize(1);
    assertThat(result).contains(400);
    assertThat(db.queryForObject("SELECT uploads FROM memory_voice_daily_quota WHERE author_id=? AND quota_date=?", Integer.class, owner.id, today())).isEqualTo(1);
  }
  @Test void concurrentFirstUploadsAcrossCirclesShareOneDailyQuota() throws Exception {
    var a = memory(); var b = memory();
    var result = race(() -> service.upload(a.id, owner.id, null, VoiceTestAudio.file()), () -> service.upload(b.id, owner.id, null, VoiceTestAudio.file()));
    assertThat(result).allMatch(MemoryVoiceMemoService.Memo.class::isInstance);
    assertThat(db.queryForObject("SELECT uploads FROM memory_voice_daily_quota WHERE author_id=? AND quota_date=?", Integer.class, owner.id, today())).isEqualTo(2);
  }
  @Test void concurrentCrossCircleUploadsCannotExceedTenthDailySave() throws Exception {
    var a = memory(); var b = memory();
    db.update("INSERT INTO memory_voice_daily_quota(author_id,quota_date,uploads) VALUES(?,?,9)", owner.id, today());
    var result = race(() -> service.upload(a.id, owner.id, null, VoiceTestAudio.file()), () -> service.upload(b.id, owner.id, null, VoiceTestAudio.file()));
    assertThat(result.stream().filter(MemoryVoiceMemoService.Memo.class::isInstance)).hasSize(1);
    assertThat(result).contains(400);
    assertThat(db.queryForObject("SELECT uploads FROM memory_voice_daily_quota WHERE author_id=? AND quota_date=?", Integer.class, owner.id, today())).isEqualTo(10);
  }
}
