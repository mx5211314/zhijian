package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.Views.PostView;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SmartSearchIntegrationTest {
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper rows;
  @Autowired PostSearchIndex index;
  @Autowired RecordHistoryService history;
  @Autowired RecordRevisionMapper revisions;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  AppUser owner, friend, outsider;
  Long circleId;

  @BeforeEach
  void setup() {
    owner = account(); friend = account(); outsider = account();
    circleId = circles.create(owner.id, "智能整理圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void searchesTitleBodyDatesAndLocationWithIndexAndLiteralMatching() {
    var post = record("杭州东站100%_!", "车票票价 123 元，Vue Cafe café", LocalDate.of(2001, 7, 6));
    for (var word : List.of("杭州东站", "100%_!", "2001-07-06", "2001年7月6日", "票价", "vue", "café"))
      assertThat(search(friend, word)).as(word).extracting(PostView::id).containsExactly(post.id());
    assertThat(search(friend, "杭州西站")).isEmpty();
    assertThat(search(outsider, "杭州东站")).isEmpty();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM post_search_document WHERE post_id = ?", Integer.class, post.id())).isEqualTo(1);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM post_search_term WHERE post_id = ?", Integer.class, post.id())).isGreaterThan(10);
  }

  @Test
  void missingOrStaleIndexFallsBackAndRebuilds() {
    var post = record("南京南站", "候车记录", LocalDate.of(1998, 2, 3));
    db.update("DELETE FROM post_search_term WHERE post_id = ?", post.id());
    db.update("DELETE FROM post_search_document WHERE post_id = ?", post.id());
    assertThat(search(friend, "南京南站")).hasSize(1);
    index.run(null);
    assertThat(search(friend, "1998年2月3日")).hasSize(1);
    rows.update(null, new UpdateWrapper<Post>().eq("id", post.id()).set("location", "上海虹桥站").set("revision", 1));
    assertThat(search(friend, "上海虹桥站")).hasSize(1);
    assertThat(search(friend, "南京南站")).isEmpty();
  }

  @Test
  void editingAndHistoryRestoreReplaceSearchTermsAtomically() {
    var post = record("旧车站", "旧菜单文字", LocalDate.of(2010, 1, 2));
    var baseline = revisions.selectOne(new QueryWrapper<RecordRevision>().eq("post_id", post.id()).eq("revision", 0));
    posts.edit(post.id(), owner.id, new EditPostInput(0L, "新标题", "新菜单文字", LocalDate.of(2020, 3, 4), "", "新车站", "", List.of()));
    assertThat(search(friend, "旧车站")).isEmpty();
    assertThat(search(friend, "2020-03-04")).hasSize(1);
    history.restore(post.id(), baseline.id, owner.id, 1);
    assertThat(search(friend, "旧车站")).hasSize(1);
    assertThat(search(friend, "新车站")).isEmpty();
    assertThat(db.queryForObject("SELECT source_revision FROM post_search_document WHERE post_id = ?", Long.class, post.id())).isEqualTo(2L);
  }

  @Test
  void indexNeverBypassesBlockHiddenTrashOrMembership() throws Exception {
    var post = record("保密地点", "私密内容", LocalDate.of(2008, 8, 8));
    posts.create(owner.id, new PostInput("NOTE", "SELF", null, "个人私密", "本人正文", null, "", "私人地点", "", List.of()));
    assertThat(search(friend, "私人地点")).isEmpty();
    blocks.add(friend.id, owner.id);
    assertThat(search(friend, "保密地点")).isEmpty();
    blocks.remove(friend.id, owner.id);
    rows.update(null, new UpdateWrapper<Post>().eq("id", post.id()).set("moderation_hidden", true));
    assertThat(search(friend, "2008-08-08")).isEmpty();
    rows.update(null, new UpdateWrapper<Post>().eq("id", post.id()).set("moderation_hidden", false));
    posts.delete(post.id(), owner.id);
    assertThat(search(friend, "保密地点")).isEmpty();
    record("退出圈子地点", "正文", null);
    circles.removeMember(circleId, friend.id, friend.id, "测试退出");
    assertThat(search(friend, "退出圈子地点")).isEmpty();
    mvc.perform(get("/api/posts").param("circleId", circleId.toString()).param("search", "退出圈子地点")
        .with(user(new MemberPrincipal(friend.id, friend.username, friend.passwordHash, 0L))))
      .andExpect(status().isNotFound());
  }

  private List<PostView> search(AppUser viewer, String word) { return posts.feed(viewer.id, null, null, word, null, null, false).items(); }
  private PostView record(String place, String body, LocalDate date) {
    return posts.create(owner.id, new PostInput("NOTE", "CIRCLE", circleId, "出行记录", body, date, "某个夏天", place, "", List.of()));
  }
  private AppUser account() {
    var user = new AppUser(); user.username = "smart_" + UUID.randomUUID().toString().substring(0, 12);
    user.displayName = "整理测试"; user.passwordHash = "unused"; user.avatarColor = "sage";
    user.bio = ""; user.authVersion = 0L; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user); return user;
  }
}
