package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.admin.AdminProperties;
import cn.between.announcement.AnnouncementContracts;
import cn.between.announcement.AnnouncementService;
import cn.between.auth.MemberPrincipal;
import cn.between.domain.AppUser;
import cn.between.feedback.FeedbackService;
import cn.between.help.HelpContracts;
import cn.between.help.HelpService;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.MediaType;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class HelpCenterIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired HelpService help;
  @Autowired FeedbackService feedback;
  @Autowired AnnouncementService announcements;
  @Autowired AdminProperties admins;
  @Autowired AppUserMapper users;
  private AppUser admin, member;

  @BeforeEach void setup() { admin = account(); member = account(); admins.setIds(admin.id.toString()); }
  @AfterEach void reset() { admins.setIds(""); }
  private AppUser account() {
    var row = new AppUser(); row.username = "help_" + UUID.randomUUID().toString().substring(0, 20); row.displayName = "帮助测试";
    row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage"; row.authVersion = 0L;
    row.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(row); return row;
  }
  private MemberPrincipal principal(AppUser row) { return new MemberPrincipal(row.id, row.username, "", 0L); }
  private HelpContracts.Input input(String slug, String status, Long revision) {
    return new HelpContracts.Input(slug, "测试帮助文档", "仅公开操作说明", "第一步\n\n第二步", "GUIDE", "UPLOADS", status, revision);
  }
  private AnnouncementContracts.Content content(Long helpId) {
    return new AnnouncementContracts.Content("帮助中心更新", "可阅读对应文档", "更新说明", "UPDATE", LocalDate.now(ZoneId.of("Asia/Shanghai")), false, helpId);
  }

  @Test void anonymousCanReadAndSearchPublishedHelpWithoutPrivateFields() throws Exception {
    mvc.perform(get("/api/help").param("query", "上传失败"))
      .andExpect(status().isOk()).andExpect(jsonPath("$[?(@.slug == 'upload-failed')]").isNotEmpty())
      .andExpect(jsonPath("$[0].body").doesNotExist()).andExpect(jsonPath("$[0].revision").doesNotExist());
    mvc.perform(get("/api/help/upload-failed")).andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "no-store"))
      .andExpect(jsonPath("$.body").isNotEmpty()).andExpect(jsonPath("$.status").doesNotExist());
    mvc.perform(get("/api/help").param("kind", "PRIVATE")).andExpect(status().isBadRequest());
    mvc.perform(get("/api/help").param("query", "x".repeat(101))).andExpect(status().isBadRequest());
  }

  @Test void draftsStayPrivateAndOnlyExplicitAdminCanWrite() throws Exception {
    var draft = help.save(admin.id, null, input("draft-" + System.nanoTime(), "DRAFT", null));
    mvc.perform(get("/api/help/" + draft.slug())).andExpect(status().isNotFound());
    mvc.perform(get("/api/help").param("query", draft.slug())).andExpect(jsonPath("$.length()").value(0));
    mvc.perform(get("/api/admin/help")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/admin/help").with(user(principal(member)))).andExpect(status().isForbidden());
    mvc.perform(post("/api/admin/help").with(user(principal(member))).with(csrf())
      .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input("unauthorized", "PUBLISHED", null))))
      .andExpect(status().isForbidden());
    mvc.perform(post("/api/admin/help").with(user(principal(admin)))
      .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input("no-csrf", "PUBLISHED", null))))
      .andExpect(status().isForbidden());
  }

  @Test void documentUpdatesUseVersionsAndPreserveStableAddress() throws Exception {
    var draft = help.save(admin.id, null, input("guide-" + System.nanoTime(), "DRAFT", null));
    var published = help.save(admin.id, draft.id(), input(draft.slug(), "PUBLISHED", draft.revision()));
    assertThat(published.revision()).isEqualTo(1L);
    mvc.perform(put("/api/admin/help/" + draft.id()).with(user(principal(admin))).with(csrf())
      .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input(draft.slug(), "DRAFT", draft.revision()))))
      .andExpect(status().isConflict());
    assertThat(help.detail(draft.slug()).title()).isEqualTo(published.title());
    mvc.perform(put("/api/admin/help/" + draft.id()).with(user(principal(admin))).with(csrf())
      .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input("changed-slug", "PUBLISHED", published.revision()))))
      .andExpect(status().isBadRequest());
  }

  @Test void announcementsLinkOnlyPublishedHelpAndHideWithdrawnDocuments() throws Exception {
    var article = help.save(admin.id, null, input("announcement-" + System.nanoTime(), "PUBLISHED", null));
    var draft = announcements.create(admin.id, new AnnouncementContracts.Create(content(article.id()), UUID.randomUUID().toString()));
    var published = announcements.publish(admin.id, draft.id(), draft.revision());
    assertThat(announcements.detail(member.id, draft.id()).helpArticle().slug()).isEqualTo(article.slug());
    help.save(admin.id, article.id(), input(article.slug(), "DRAFT", article.revision()));
    assertThat(announcements.detail(member.id, draft.id()).helpArticle()).isNull();
    mvc.perform(get("/api/help/" + article.slug())).andExpect(status().isNotFound());
    assertThatThrownBy(() -> announcements.create(admin.id, new AnnouncementContracts.Create(content(article.id()), UUID.randomUUID().toString())))
      .isInstanceOf(cn.between.common.ApiException.class);
    var cleared = announcements.edit(admin.id, draft.id(), new AnnouncementContracts.Edit(content(null), published.revision()));
    assertThat(cleared.helpArticleId()).isNull();
    assertThat(announcements.detail(member.id, draft.id()).helpArticle()).isNull();
  }

  @Test void changingHelpLinkParticipatesInAnnouncementIdempotency() {
    var first = help.list("", "all", "all").getFirst();
    var key = UUID.randomUUID().toString();
    announcements.create(admin.id, new AnnouncementContracts.Create(content(first.id()), key));
    assertThatThrownBy(() -> announcements.create(admin.id, new AnnouncementContracts.Create(content(null), key)))
      .isInstanceOf(cn.between.common.ApiException.class);
  }

  @Test void diagnosticsAndNewCategoriesAreStoredAndStayOwnerRestricted() throws Exception {
    for (String category : new String[] { "UPLOAD_FAILURE", "PERMISSION_ISSUE", "OPERATION_FAILURE" }) {
      var response = mvc.perform(post("/api/feedback").with(user(principal(member))).with(csrf())
        .header("User-Agent", "TestBrowser/2.0").contentType(MediaType.APPLICATION_JSON)
        .content("{\"category\":\"" + category + "\",\"description\":\"问题说明\",\"pagePath\":\"/circles/1\",\"errorCode\":\"FORBIDDEN\",\"requestId\":\"test-request-1\"}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.browserInfo").value("TestBrowser/2.0"))
        .andExpect(jsonPath("$.errorCode").value("FORBIDDEN")).andReturn();
      long id = json.readTree(response.getResponse().getContentAsByteArray()).get("id").asLong();
      mvc.perform(get("/api/feedback/" + id)).andExpect(status().isUnauthorized());
      var other = account();
      mvc.perform(get("/api/feedback/" + id).with(user(principal(other)))).andExpect(status().isNotFound());
      mvc.perform(get("/api/feedback/" + id).with(user(principal(admin))))
        .andExpect(jsonPath("$.feedback.requestId").value("test-request-1"));
    }
  }

  @Test void diagnosticsRejectOversizeOrArbitraryTextAndRedactShareTokens() throws Exception {
    var item = feedback.create(member.id, new cn.between.feedback.FeedbackContracts.Create("DISPLAY_ISSUE", "分享页面显示异常", "/share/secret-token", null));
    assertThat(item.pagePath()).isEqualTo("/share/[链接]");
    mvc.perform(post("/api/feedback").with(user(principal(member))).with(csrf()).contentType(MediaType.APPLICATION_JSON)
      .content("{\"category\":\"DISPLAY_ISSUE\",\"description\":\"问题\",\"requestId\":\"<script>\"}"))
      .andExpect(status().isBadRequest());
    mvc.perform(post("/api/feedback").with(user(principal(member))).with(csrf()).contentType(MediaType.APPLICATION_JSON)
      .content("{\"category\":\"DISPLAY_ISSUE\",\"description\":\"问题\",\"browserInfo\":\"" + "x".repeat(513) + "\"}"))
      .andExpect(status().isBadRequest());
  }
}
