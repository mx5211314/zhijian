package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.*;

@SpringBootTest(properties = {
  "spring.datasource.url=jdbc:h2:mem:offline-write-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class OfflineWriteIntegrationTest {
  @Autowired ContentWriteService writes;
  @Autowired DraftService drafts;
  @Autowired PostService posts;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired PostMapper postRows;
  @Autowired ContentWriteOperationMapper operations;
  @Autowired ObjectMapper json;
  @Autowired MockMvc mvc;
  AppUser owner, friend;
  Long circleId;

  @BeforeEach void setup() {
    owner = account("owner");
    friend = account("friend");
    circleId = circles.create(owner.id, "离线写作测试圈", "测试环境", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  AppUser account(String name) {
    var user = new AppUser();
    user.username = "off_" + name + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    user.displayName = name;
    user.passwordHash = "test-hash";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  DraftController.Input draftInput(String body) {
    return new DraftController.Input(0L, "NOTE", "SELF", null, "断网记录", body,
      null, "", "", "", List.of());
  }

  PostInput postInput(Long circle) {
    return new PostInput("NOTE", circle == null ? "SELF" : "CIRCLE", circle,
      "重试测试", "重试只能生成一份内容", null, "", "", "", List.of());
  }

  void unavailable(org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
    assertThatThrownBy(call).isInstanceOfSatisfying(ApiException.class,
      error -> assertThat(error.status).isIn(HttpStatus.NOT_FOUND, HttpStatus.FORBIDDEN));
  }

  @Test void createDraftReplayReturnsTheSameDraft() {
    var first = writes.createDraft(owner.id, draftInput("第一份内容"), "draft-create-01");
    var second = writes.createDraft(owner.id, draftInput("第一份内容"), "draft-create-01");
    assertThat(second.id()).isEqualTo(first.id());
    assertThat(drafts.list(owner.id)).hasSize(1);
  }

  @Test void publishReplaySurvivesDraftDeletionAndDoesNotCreateAnotherPost() {
    var draft = writes.createDraft(owner.id, draftInput("第一份内容"), "draft-create-02");
    var first = writes.publishDraft(draft.id(), owner.id, draft.revision(), "draft-publish-02");
    var second = writes.publishDraft(draft.id(), owner.id, draft.revision(), "draft-publish-02");
    assertThat(second.id()).isEqualTo(first.id());
    assertThat(drafts.list(owner.id)).isEmpty();
    assertThat(postRows.selectCount(new QueryWrapper<Post>().eq("author_id", owner.id))).isEqualTo(1);
  }

  @Test void postCreationReplayReturnsTheSamePost() {
    var first = writes.createPost(owner.id, postInput(null), "post-create-03");
    assertThat(writes.createPost(owner.id, postInput(null), "post-create-03").id()).isEqualTo(first.id());
  }

  @Test void changingThePayloadOrEndpointRejectsKeyReuse() {
    writes.createDraft(owner.id, draftInput("原始正文"), "shared-key-04");
    assertThatThrownBy(() -> writes.createDraft(owner.id, draftInput("后来修改"), "shared-key-04"))
      .isInstanceOfSatisfying(ApiException.class, error -> {
        assertThat(error.status).isEqualTo(HttpStatus.CONFLICT);
        assertThat(error.code).isEqualTo("IDEMPOTENCY_CONFLICT");
      });
    assertThatThrownBy(() -> writes.createPost(owner.id, postInput(null), "shared-key-04"))
      .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.code).isEqualTo("IDEMPOTENCY_CONFLICT"));
  }

  @Test void keysAreIsolatedByAccount() {
    var first = writes.createDraft(owner.id, draftInput("相同内容"), "account-key-05");
    var second = writes.createDraft(friend.id, draftInput("相同内容"), "account-key-05");
    assertThat(first.id()).isNotEqualTo(second.id());
    unavailable(() -> drafts.detail(first.id(), friend.id));
  }

  @Test void replayStillChecksCircleMembership() {
    var first = writes.createPost(friend.id, postInput(circleId), "circle-post-06");
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    unavailable(() -> writes.createPost(friend.id, postInput(circleId), "circle-post-06"));
    unavailable(() -> posts.detail(first.id(), friend.id));
  }

  @Test void publishedDraftReplayDoesNotBypassLostCircleMembership() {
    var input = new DraftController.Input(0L, "NOTE", "CIRCLE", circleId,
      "圈内草稿", "不能通过回执绕过退圈", null, "", "", "", List.of());
    var draft = writes.createDraft(friend.id, input, "circle-draft-07");
    writes.publishDraft(draft.id(), friend.id, 0L, "circle-publish-07");
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    unavailable(() -> writes.publishDraft(draft.id(), friend.id, 0L, "circle-publish-07"));
  }

  @Test void deletedPublishResultIsUnavailableAndCannotBeRecreated() {
    var draft = writes.createDraft(owner.id, draftInput("删除后的结果"), "deleted-draft-08");
    var published = writes.publishDraft(draft.id(), owner.id, 0L, "deleted-publish-08");
    posts.delete(published.id(), owner.id);
    unavailable(() -> writes.publishDraft(draft.id(), owner.id, 0L, "deleted-publish-08"));
    assertThat(postRows.selectCount(new QueryWrapper<Post>().eq("author_id", owner.id))).isZero();
    assertThat(operations.selectCount(new QueryWrapper<ContentWriteOperation>()
      .eq("author_id", owner.id).eq("request_key", "deleted-publish-08"))).isEqualTo(1);
  }

  @Test void failedOperationDoesNotConsumeTheKey() {
    var invalid = new PostInput("MEMORY", "SELF", null, "", "缺少标题", null, "", "", "", List.of());
    assertThatThrownBy(() -> writes.createPost(owner.id, invalid, "retry-failed-09")).isInstanceOf(ApiException.class);
    assertThat(operations.selectCount(new QueryWrapper<ContentWriteOperation>()
      .eq("author_id", owner.id).eq("request_key", "retry-failed-09"))).isZero();
    assertThat(writes.createPost(owner.id, postInput(null), "retry-failed-09").id()).isNotNull();
  }

  @Test void httpContractUsesTheHeaderAndKeepsExistingClientsCompatible() throws Exception {
    var principal = new MemberPrincipal(owner.id, owner.username, "", 0L);
    var request = json.writeValueAsString(draftInput("HTTP 重试正文"));
    var first = mvc.perform(post("/api/drafts").with(user(principal)).with(csrf())
      .header("Idempotency-Key", "http-draft-10").contentType("application/json").content(request))
      .andExpect(status().isOk()).andReturn();
    long id = json.readTree(first.getResponse().getContentAsString()).get("id").asLong();
    mvc.perform(post("/api/drafts").with(user(principal)).with(csrf())
      .header("Idempotency-Key", "http-draft-10").contentType("application/json").content(request))
      .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id));
    mvc.perform(post("/api/drafts").with(user(principal)).with(csrf())
      .header("Idempotency-Key", "bad key").contentType("application/json").content(request))
      .andExpect(status().isBadRequest());
    mvc.perform(post("/api/drafts").with(user(principal)).with(csrf())
      .contentType("application/json").content(request)).andExpect(status().isOk());
    mvc.perform(post("/api/drafts/" + id + "/publish").with(user(principal)).with(csrf())
      .header("Idempotency-Key", "http-publish-10").contentType("application/json").content("{\"revision\":0}"))
      .andExpect(status().isOk());
    mvc.perform(post("/api/drafts/" + id + "/publish").with(user(principal)).with(csrf())
      .header("Idempotency-Key", "http-publish-10").contentType("application/json").content("{\"revision\":0}"))
      .andExpect(status().isOk());
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentRetriesCreateOnePostAndOneReceipt() throws Exception {
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var start = new CountDownLatch(1);
      List<Future<Long>> pending = new ArrayList<>();
      for (int i = 0; i < 5; i++) pending.add(executor.submit(() -> {
        start.await();
        return writes.createPost(owner.id, postInput(null), "parallel-create-11").id();
      }));
      start.countDown();
      var ids = new HashSet<Long>();
      for (var future : pending) ids.add(future.get(20, TimeUnit.SECONDS));
      assertThat(ids).hasSize(1);
      assertThat(postRows.selectCount(new QueryWrapper<Post>().eq("author_id", owner.id))).isEqualTo(1);
      assertThat(operations.selectCount(new QueryWrapper<ContentWriteOperation>()
        .eq("author_id", owner.id).eq("request_key", "parallel-create-11"))).isEqualTo(1);
    }
  }
}
