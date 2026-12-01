package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.DraftController;
import cn.between.content.DraftService;
import cn.between.domain.AppUser;
import cn.between.domain.PostDraft;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.PostDraftMapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {
  "spring.datasource.url=jdbc:h2:mem:draft-autosave-test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class DraftAutosaveIntegrationTest {
  @Autowired DraftService drafts;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired PostDraftMapper rows;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, other;

  @BeforeEach void setup() { owner = account(); other = account(); }

  AppUser account() {
    var user = new AppUser();
    user.username = "autosave_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    user.displayName = "自动保存测试";
    user.passwordHash = "test-hash";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  DraftController.Input input(long revision, String body) {
    return new DraftController.Input(revision, "NOTE", "SELF", null, "自动保存", body,
      null, "", "", "", List.of());
  }

  @Test void staleTabCannotOverwriteAndCanExplicitlySaveAgainstLatestRevision() {
    var first = drafts.create(owner.id, input(0, "初始内容"));
    var persisted = drafts.detail(first.id(), owner.id);
    assertThat(first.createdAt()).isEqualTo(persisted.createdAt());
    assertThat(first.updatedAt()).isEqualTo(persisted.updatedAt());
    var saved = drafts.save(first.id(), owner.id, input(0, "第一个标签页"));
    assertThat(saved.revision()).isEqualTo(1L);
    assertThat(saved.updatedAt()).isAfterOrEqualTo(first.updatedAt());
    assertThatThrownBy(() -> drafts.save(first.id(), owner.id, input(0, "第二个标签页")))
      .isInstanceOfSatisfying(ApiException.class, error -> {
        assertThat(error.status).isEqualTo(HttpStatus.CONFLICT);
        assertThat(error.code).isEqualTo("REVISION_CONFLICT");
      });
    assertThat(drafts.detail(first.id(), owner.id).body()).isEqualTo("第一个标签页");
    assertThat(drafts.save(first.id(), owner.id, input(1, "明确选择本机版本")).revision()).isEqualTo(2L);
  }

  @Test void listUsesLastEditThenIdAndDoesNotExposeAnotherAuthorsDrafts() {
    var first = drafts.create(owner.id, input(0, "先创建"));
    var second = drafts.create(owner.id, input(0, "后创建"));
    drafts.create(other.id, input(0, "其他用户私密内容"));
    var before = LocalDateTime.of(2026, 1, 1, 0, 0);
    rows.update(null, new UpdateWrapper<PostDraft>().eq("author_id", owner.id).set("updated_at", before));
    assertThat(drafts.list(owner.id)).extracting(DraftService.DraftView::id).containsExactly(second.id(), first.id());
    drafts.save(first.id(), owner.id, input(0, "旧草稿最近编辑"));
    assertThat(drafts.list(owner.id)).extracting(DraftService.DraftView::id).containsExactly(first.id(), second.id());
  }

  @Test void circleMembershipDoesNotGrantAccessToAnAuthorsUnpublishedDraft() throws Exception {
    var circle = circles.create(owner.id, "私密草稿权限", "测试", "forest");
    circles.addMember(circle.id(), other.id, "MEMBER");
    var first = drafts.create(owner.id, new DraftController.Input(0L, "NOTE", "CIRCLE", circle.id(),
      "草稿仅作者可见", "未发布正文", null, "", "", "", List.of()));
    var principal = new MemberPrincipal(other.id, other.username, "", 0L);
    mvc.perform(get("/api/drafts/" + first.id()).with(user(principal))).andExpect(status().isNotFound());
    mvc.perform(put("/api/drafts/" + first.id()).with(user(principal)).with(csrf())
      .contentType("application/json").content(json.writeValueAsString(input(0, "越权保存"))))
      .andExpect(status().isNotFound());
    mvc.perform(get("/api/drafts").with(user(principal))).andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(0));
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void simultaneousTabsHaveOneWinnerWithoutLosingRevisionChecks() throws Exception {
    var first = drafts.create(owner.id, input(0, "初始内容"));
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var start = new CountDownLatch(1);
      var pending = new java.util.ArrayList<Future<Boolean>>();
      for (int i = 0; i < 2; i++) {
        String body = "标签页" + i;
        pending.add(executor.submit(() -> {
          start.await();
          try { drafts.save(first.id(), owner.id, input(0, body)); return true; }
          catch (ApiException error) {
            assertThat(error.code).isEqualTo("REVISION_CONFLICT");
            return false;
          }
        }));
      }
      start.countDown();
      int winners = 0;
      for (var result : pending) if (result.get(20, TimeUnit.SECONDS)) winners++;
      assertThat(winners).isEqualTo(1);
      assertThat(drafts.detail(first.id(), owner.id).revision()).isEqualTo(1L);
    }
  }
}
