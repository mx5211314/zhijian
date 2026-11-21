package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.persistence.AppUserMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** 部署选择邀请制时，不能仅凭修改前端绕过服务端策略。 */
@SpringBootTest(properties = "between.registration.mode=INVITE_ONLY")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class InviteOnlyRegistrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Test
  void advertisesConfiguredPolicy() throws Exception {
    mvc
      .perform(get("/api/auth/config"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.registrationMode").value("INVITE_ONLY"));
  }

  @Test
  void rejectsMissingInvitationBeforeCreatingAnAccount() throws Exception {
    long count = users.selectCount(null);
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"username\":\"closed_signup\",\"displayName\":\"自己\",\"password\":\"ClosedTest2026!\",\"confirmPassword\":\"ClosedTest2026!\"}"
          )
      )
      .andExpect(status().isBadRequest())
      .andExpect(
        jsonPath("$.message").value("当前注册需要朋友邀请，请填写有效邀请码")
      );
    assertThat(users.selectCount(null)).isEqualTo(count);
  }
}
