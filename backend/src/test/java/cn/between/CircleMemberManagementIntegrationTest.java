package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestBuilders.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.circle.JoinRequestService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CircleMemberManagementIntegrationTest {
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMemberActionMapper actions;
  @Autowired PasswordEncoder passwords;
  @Autowired MockMvc mvc;

  AppUser owner, admin, member, applicant;
  Long circleId;

  @BeforeEach
  void setup() {
    owner = account("管理圈主");
    admin = account("管理协作者");
    member = account("普通成员");
    applicant = account("申请朋友");
    circleId = circles.create(owner.id, "成员管理验证", "", "forest").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    circles.addMember(circleId, member.id, "MEMBER");
  }

  private AppUser account(String displayName) {
    var user = new AppUser();
    user.username = "member_" + System.nanoTime();
    user.displayName = displayName;
    user.bio = "不要暴露的简介";
    user.avatarColor = "sage";
    user.passwordHash = passwords.encode("MemberTest2026!");
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, "", user.authVersion);
  }

  @Test
  void managementProjectionIsPrivateAndPendingRequestsRemainFiltered() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    circles.request(invite.token(), applicant.id, "同城的朋友");
    mvc.perform(get("/api/circles/" + circleId + "/members/management")
        .with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.members.length()").value(3))
      .andExpect(jsonPath("$.members[0].joinedAt").isNotEmpty())
      .andExpect(jsonPath("$.pendingCount").value(1))
      .andExpect(jsonPath("$.pendingRequests[0].applicant.displayName").value("申请朋友"))
      .andExpect(jsonPath("$.pendingRequests[0].applicant.bio").doesNotExist())
      .andExpect(jsonPath("$.pendingRequests[0].applicant.avatarUrl").doesNotExist());
    mvc.perform(get("/api/circles/" + circleId + "/members/management")
        .with(user(principal(admin))))
      .andExpect(status().isOk());
    mvc.perform(get("/api/circles/" + circleId + "/members/management")
        .with(user(principal(member))))
      .andExpect(status().isForbidden());
  }

  @Test
  void memberChangesRequireReasonAndPersistActorTargetAndReasonAtomically() throws Exception {
    mvc.perform(delete("/api/circles/" + circleId + "/members/" + member.id)
        .with(user(principal(owner))).with(csrf()).contentType("application/json").content("{}"))
      .andExpect(status().isBadRequest());
    mvc.perform(delete("/api/circles/" + circleId + "/members/" + member.id)
        .with(user(principal(owner))).with(csrf()).contentType("application/json")
        .content("{\"reason\":\"   \"}"))
      .andExpect(status().isBadRequest());
    mvc.perform(patch("/api/circles/" + circleId + "/members/" + member.id + "/role")
        .with(user(principal(owner))).with(csrf()).contentType("application/json")
        .content("{\"role\":\"ADMIN\",\"reason\":\"\"}"))
      .andExpect(status().isBadRequest());
    mvc.perform(post("/api/circles/" + circleId + "/transfer-owner")
        .with(user(principal(owner))).with(csrf()).contentType("application/json")
        .content("{\"memberId\":" + admin.id + "}"))
      .andExpect(status().isBadRequest());
    assertThat(actions.selectCount(new QueryWrapper<>())).isZero();

    circles.setMemberRole(circleId, member.id, "ADMIN", owner.id, "分担圈内日常管理");
    var action = actions.selectOne(new QueryWrapper<CircleMemberAction>()
        .eq("circle_id", circleId).eq("actor_id", owner.id).eq("member_id", member.id));
    assertThat(action).isNotNull();
    assertThat(action.action).isEqualTo("ROLE_CHANGED");
    assertThat(action.reason).isEqualTo("分担圈内日常管理");
    assertThat(action.createdAt).isNotNull();

    circles.removeMember(circleId, member.id, owner.id, "双方确认结束圈内协作");
    assertThat(actions.selectCount(new QueryWrapper<CircleMemberAction>()
        .eq("circle_id", circleId).eq("actor_id", owner.id)
        .eq("member_id", member.id).eq("action", "MEMBER_REMOVED"))).isEqualTo(1);
    assertThatThrownBy(() -> circles.setMemberRole(circleId, admin.id, "MEMBER", owner.id, "  "))
      .isInstanceOf(ApiException.class);
  }
}
