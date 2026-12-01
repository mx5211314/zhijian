package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cn.between.admin.AdminProperties;
import cn.between.auth.MemberPrincipal;
import cn.between.domain.AppUser;
import cn.between.feedback.FeedbackContracts.Create;
import cn.between.feedback.FeedbackContracts.MessageInput;
import cn.between.feedback.FeedbackContracts.StatusInput;
import cn.between.feedback.FeedbackService;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Base64;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class FeedbackIntegrationTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired AdminProperties properties;
  @Autowired FeedbackService feedback;

  private AppUser admin, owner, stranger;

  @BeforeEach
  void setup() {
    admin = account("admin");
    owner = account("owner");
    stranger = account("stranger");
    properties.setIds(admin.id.toString());
  }

  @AfterEach
  void resetRoles() {
    properties.setIds("");
  }

  private AppUser account(String label) {
    var row = new AppUser();
    row.username = "feedback_" + label + "_" + java.util.UUID.randomUUID().toString().substring(0, 6);
    row.displayName = label;
    row.passwordHash = "test-hash";
    row.bio = "";
    row.avatarColor = "sage";
    row.authVersion = 0L;
    row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row);
    return row;
  }

  private MemberPrincipal principal(AppUser row) {
    return new MemberPrincipal(row.id, row.username, "", 0L);
  }

  @Test
  void usersCanOnlyReadOwnFeedbackWhileConfiguredAdminCanManage() throws Exception {
    var item = feedback.create(
      owner.id,
      new Create("DISPLAY_ISSUE", "页面排版错位", "/profile", null)
    );

    mvc
      .perform(
        get("/api/feedback/{id}", item.id())
          .with(user(principal(stranger)))
      )
      .andExpect(status().isNotFound());

    mvc
      .perform(
        get("/api/admin/feedback").with(user(principal(stranger)))
      )
      .andExpect(status().isForbidden());

    mvc
      .perform(
        get("/api/feedback/{id}", item.id()).with(user(principal(admin)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.feedback.status").value("PENDING"));

    mvc
      .perform(
        post("/api/feedback/{id}/messages", item.id())
          .with(user(principal(stranger)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsBytes(new MessageInput("越权补充")))
      )
      .andExpect(status().isNotFound());

    mvc
      .perform(
        patch("/api/admin/feedback/{id}/status", item.id())
          .with(user(principal(admin)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsBytes(new StatusInput("PROCESSING")))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.status").value("PROCESSING"));

    mvc
      .perform(
        post("/api/feedback/{id}/messages", item.id())
          .with(user(principal(admin)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsBytes(new MessageInput("已经开始处理")))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.authorRole").value("ADMIN"));

    assertThat(feedback.detail(owner.id, item.id()).messages()).hasSize(1);
  }

  @Test
  void resolvedFeedbackReopensOnUserAdditionAndScreenshotsStayPrivate() throws Exception {
    var item = feedback.create(
      owner.id,
      new Create("OPERATION_FAILURE", "按钮点击后没有响应", "/", pngDataUrl())
    );
    assertThat(item.hasScreenshot()).isTrue();
    assertThat(feedback.screenshot(owner.id, item.id())).startsWith(
      new byte[] { (byte) 0xff, (byte) 0xd8 }
    );

    mvc
      .perform(
        get("/api/feedback/{id}/screenshot", item.id())
          .with(user(principal(stranger)))
      )
      .andExpect(status().isNotFound());

    feedback.updateStatus(admin.id, item.id(), new StatusInput("RESOLVED"));
    feedback.addMessage(owner.id, item.id(), new MessageInput("补充复现步骤"));
    assertThat(feedback.detail(owner.id, item.id()).feedback().status()).isEqualTo(
      "PENDING"
    );
  }

  @Test
  void submissionRequiresAuthenticationAndCsrfAndValidCategory() throws Exception {
    var payload = new Create(
      "DISPLAY_ISSUE",
      "页面有遮挡",
      "/circles/1",
      null
    );
    mvc
      .perform(
        post("/api/feedback")
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsBytes(payload))
      )
      .andExpect(status().isUnauthorized());
    mvc
      .perform(
        post("/api/feedback")
          .with(user(principal(owner)))
          .contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsBytes(payload))
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/feedback")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content(
            json.writeValueAsBytes(
              new Create("ADMIN", "非法类别", "https://example.com", null)
            )
          )
      )
      .andExpect(status().isBadRequest());
  }

  private String pngDataUrl() throws Exception {
    var image = new BufferedImage(3, 2, BufferedImage.TYPE_INT_RGB);
    image.setRGB(1, 1, Color.GREEN.getRGB());
    var bytes = new ByteArrayOutputStream();
    javax.imageio.ImageIO.write(image, "png", bytes);
    return "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes.toByteArray());
  }

  @Test
  void missingCategoryAndStatusReturnBadRequest() throws Exception {
    mvc
      .perform(
        post("/api/feedback")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"description\":\"缺少类别\"}")
      )
      .andExpect(status().isBadRequest());

    var item = feedback.create(owner.id, new Create("DISPLAY_ISSUE", "测试状态校验", null, null));
    mvc
      .perform(
        patch("/api/admin/feedback/{id}/status", item.id())
          .with(user(principal(admin)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{}")
      )
      .andExpect(status().isBadRequest());
    assertThat(feedback.detail(owner.id, item.id()).feedback().status()).isEqualTo("PENDING");
  }

  @Test
  void transparentPngIsStoredAsWhiteBackgroundJpeg() throws Exception {
    var transparent = new BufferedImage(3, 2, BufferedImage.TYPE_INT_ARGB);
    var bytes = new ByteArrayOutputStream();
    javax.imageio.ImageIO.write(transparent, "png", bytes);
    var item = feedback.create(
      owner.id,
      new Create("DISPLAY_ISSUE", "透明截图", null, "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes.toByteArray()))
    );
    var saved = feedback.screenshot(owner.id, item.id());
    assertThat(saved).startsWith(new byte[] { (byte) 0xff, (byte) 0xd8 });
    var image = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(saved));
    assertThat(image.getWidth()).isEqualTo(3);
    assertThat(image.getHeight()).isEqualTo(2);
    assertThat(image.getRGB(0, 0) & 0xFFFFFF).isEqualTo(0xFFFFFF);
  }

  @Test
  void personalListAndStatusWritesStayRestricted() throws Exception {
    var own = feedback.create(owner.id, new Create("FEATURE_SUGGESTION", "我的建议", null, null));
    feedback.create(stranger.id, new Create("DISPLAY_ISSUE", "他人的反馈", null, null));
    mvc
      .perform(get("/api/feedback").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1))
      .andExpect(jsonPath("$.items[0].id").value(own.id()));
    mvc
      .perform(
        patch("/api/admin/feedback/{id}/status", own.id())
          .with(user(principal(owner)))
          .with(csrf())
          .contentType(MediaType.APPLICATION_JSON)
          .content("{\"status\":\"RESOLVED\"}")
      )
      .andExpect(status().isForbidden());
    mvc.perform(get("/api/feedback/{id}", own.id())).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/feedback/{id}/screenshot", own.id())).andExpect(status().isUnauthorized());
  }
}
