package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.content.RecentSearchService;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class RecentSearchIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired RecentSearchService searches;
  @Autowired AppUserMapper users;
  private AppUser alice, bob;

  @BeforeEach void setup() { alice = account(); bob = account(); }

  @Test void historyIsPrivateEvenWhenCallerSuppliesAnotherUserId() throws Exception {
    searches.remember(alice.id, "只属于甲的搜索");
    searches.remember(bob.id, "只属于乙的搜索");
    mvc.perform(get("/api/search/recent").param("userId", alice.id.toString()).with(user(principal(bob))))
      .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
      .andExpect(content().json("[\"只属于乙的搜索\"]"));
    mvc.perform(delete("/api/search/recent").param("userId", alice.id.toString()).with(user(principal(bob))).with(csrf()))
      .andExpect(status().isOk()).andExpect(content().json("[]"));
    assertThat(searches.list(alice.id)).containsExactly("只属于甲的搜索");
  }

  @Test void deduplicatesPromotesAndRetainsOnlyTenMostRecentTerms() {
    for (int i = 0; i < 12; i++) searches.remember(alice.id, "关键词" + i);
    assertThat(searches.list(alice.id)).containsExactly("关键词11", "关键词10", "关键词9", "关键词8", "关键词7", "关键词6", "关键词5", "关键词4", "关键词3", "关键词2");
    searches.remember(alice.id, "  关键词5  ");
    assertThat(searches.list(alice.id)).hasSize(10).startsWith("关键词5", "关键词11", "关键词10");
    assertThat(searches.forget(alice.id, "关键词5")).doesNotContain("关键词5").hasSize(9);
    assertThat(searches.forget(alice.id, null)).isEmpty();
  }

  @Test void mutationRequiresAuthenticationCsrfAndValidKeyword() throws Exception {
    mvc.perform(get("/api/search/recent")).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/search/recent").with(user(principal(alice))).contentType("application/json").content("{\"keyword\":\"海风\"}"))
      .andExpect(status().isForbidden());
    mvc.perform(delete("/api/search/recent").with(user(principal(alice)))).andExpect(status().isForbidden());
    for (var value : Arrays.asList(null, "", " ", "字".repeat(101))) {
      assertThatThrownBy(() -> searches.remember(alice.id, value)).hasMessage("搜索词为 1–100 个字符");
    }
    mvc.perform(post("/api/search/recent").with(user(principal(alice))).with(csrf()).contentType("application/json").content("{\"keyword\":\" 海风 \",\"userId\":" + bob.id + "}"))
      .andExpect(status().isOk()).andExpect(content().json("[\"海风\"]"));
    assertThat(searches.list(bob.id)).isEmpty();
    mvc.perform(post("/api/search/recent").with(user(principal(alice))).with(csrf()).contentType("application/json").content("{}"))
      .andExpect(status().isBadRequest());
  }

  @Test void specialCharactersRoundTripAsPlainText() throws Exception {
    String word = "<img onerror=alert(1)>%_!.*";
    searches.remember(alice.id, word);
    assertThat(searches.list(alice.id)).containsExactly(word);
    mvc.perform(delete("/api/search/recent").param("keyword", word).with(user(principal(bob))).with(csrf()))
      .andExpect(status().isOk()).andExpect(content().json("[]"));
    assertThat(searches.list(alice.id)).containsExactly(word);
  }

  private AppUser account() {
    var user = new AppUser();
    user.username = "search_" + UUID.randomUUID().toString().substring(0, 8);
    user.passwordHash = "unused-test-hash"; user.displayName = "搜索测试";
    user.bio = ""; user.avatarColor = "sage"; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser actor) { return new MemberPrincipal(actor.id, actor.username, "", 0L); }
}
