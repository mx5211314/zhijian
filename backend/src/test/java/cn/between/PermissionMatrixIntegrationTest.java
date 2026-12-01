package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.Views.PostView;
import cn.between.content.BookmarkFolderService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.publication.PublicationService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

/** 同一组真实 HTTP 断言覆盖全部撤权原因，MySQL 子类原样复用。 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PermissionMatrixIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;
  @Autowired ContributionMapper contributionRows;
  @Autowired MediaService media;
  @Autowired NotificationEntryMapper notifications;
  @Autowired BookmarkMapper bookmarks;
  @Autowired BookmarkFolderService folders;
  @Autowired PublicationService publications;

  private static final String SEARCH = "权限矩阵检索";
  private static final List<Integer> WIDTHS = List.of(160, 320, 640, 960, 1280);
  private AppUser owner, viewer, actor, outsider;
  private Long circleId, postId, controlId, outsiderControlId, folderId, controlNoticeId;
  private List<String> images;
  private List<Long> noticeIds;

  enum Revocation { LEFT, REMOVED, VIEWER_BLOCKED_AUTHOR, AUTHOR_BLOCKED_VIEWER, HIDDEN, DELETED, SELF_ONLY }

  @BeforeEach
  void setup() throws Exception {
    owner = account("矩阵作者"); viewer = account("矩阵读者");
    actor = account("矩阵互动者"); outsider = account("矩阵圈外人");
    circleId = circles.create(owner.id, "私密圈名不得外泄", "", "forest").id();
    circles.addMember(circleId, viewer.id, "MEMBER");
    circles.addMember(circleId, actor.id, "MEMBER");
    String main = upload(owner), own = upload(viewer), addition = upload(actor);
    postId = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId,
      SEARCH + "目标记录", "私密正文不得外泄", null, "", "", "", List.of(main), List.of(viewer.id))).id();
    posts.contribute(postId, viewer.id, "本人留在圈内的补充", List.of(own));
    posts.contribute(postId, actor.id, "私密补充不得外泄", List.of(addition), List.of(viewer.id), Map.of());
    posts.comment(postId, actor.id, "私密评论不得外泄", null, List.of(viewer.id));
    images = List.of(main, own, addition);
    noticeIds = notifications.selectList(new QueryWrapper<NotificationEntry>()
      .eq("user_id", viewer.id).eq("post_id", postId)).stream().map(n -> n.id).toList();
    assertThat(noticeIds).hasSize(3);

    // 合法对照来自另一个圈子；拒绝全部请求不能算权限测试通过。
    var controlCircle = circles.create(outsider.id, "仍有权限的圈子", "", "forest").id();
    circles.addMember(controlCircle, viewer.id, "MEMBER");
    controlId = posts.create(viewer.id, new PostInput("MEMORY", "CIRCLE", controlCircle,
      SEARCH + "合法对照", "可继续读取", null, "", "", "", List.of())).id();
    var outsiderCircle = circles.create(outsider.id, "圈外合法对照圈子", "", "mountain").id();
    outsiderControlId = posts.create(outsider.id, new PostInput("NOTE", "CIRCLE", outsiderCircle,
      SEARCH + "圈外合法对照", "只对圈内成员可见", null, "", "", "", List.of())).id();
    posts.comment(controlId, outsider.id, "仍然有效的通知");
    controlNoticeId = notifications.selectOne(new QueryWrapper<NotificationEntry>()
      .eq("user_id", viewer.id).eq("post_id", controlId)).id;
    folderId = folders.create(viewer.id, "权限矩阵收藏夹").id();
    for (Long id : List.of(postId, controlId)) {
      posts.bookmark(id, viewer.id, true);
      posts.moveBookmark(id, viewer.id, folderId);
    }
  }

  @ParameterizedTest(name = "撤权原因 {0}：所有读取入口同时失效")
  @EnumSource(Revocation.class)
  void revocationInvalidatesEveryPrivateEntryPoint(Revocation reason) throws Exception {
    assertAccessible();
    revoke(reason);
    assertContentRevoked();
    for (String id : images) assertMedia(id, viewer, 404);
    assertNotificationsRevoked(noticeIds, 0);
    assertBookmarksRevoked();
    if (reason == Revocation.LEFT || reason == Revocation.REMOVED) assertCircleRevoked(viewer);
    mvc.perform(get("/api/posts/" + controlId).with(user(principal(viewer)))).andExpect(status().isOk());
    mvc.perform(get("/api/posts/" + postId).with(user(principal(actor))))
      .andExpect(reason == Revocation.HIDDEN || reason == Revocation.DELETED || reason == Revocation.SELF_ONLY
        ? status().isNotFound() : status().isOk());
  }

  @ParameterizedTest(name = "原作者失去成员资格：{0}")
  @EnumSource(value = Revocation.class, names = {"LEFT", "REMOVED"})
  void formerAuthorCannotReadOwnCirclePostOrOwnImages(Revocation reason) throws Exception {
    String image = upload(viewer);
    var ownPost = posts.create(viewer.id, new PostInput("NOTE", "CIRCLE", circleId,
      "本人旧记录", "上传人身份不能代替成员资格", null, "", "", "", List.of(image)));
    var publication = publications.publish(ownPost.id(), viewer.id, ownPost.revision(), true,
      new PublicationService.Options(false, false, false));
    String publicPath = "/api/public/posts/" + publication.path().substring("/share/".length());
    mvc.perform(get(publicPath)).andExpect(status().isOk());
    mvc.perform(get(publicPath + "/media/" + image)).andExpect(status().isOk());
    assertMedia(image, viewer, 200);
    revoke(reason);
    mvc.perform(get("/api/posts/" + ownPost.id()).with(user(principal(viewer)))).andExpect(status().isNotFound());
    assertMedia(image, viewer, 404);
    mvc.perform(get(publicPath)).andExpect(status().isNotFound());
    mvc.perform(get(publicPath + "/media/" + image)).andExpect(status().isNotFound());
    mvc.perform(get("/api/posts/" + ownPost.id()).with(user(principal(owner)))).andExpect(status().isOk());
  }

  @ParameterizedTest(name = "屏蔽互动操作者：{0}")
  @EnumSource(value = Revocation.class, names = {"VIEWER_BLOCKED_AUTHOR", "AUTHOR_BLOCKED_VIEWER"})
  void blockedActorCannotLeakThroughNotificationsOrContributionMedia(Revocation direction) throws Exception {
    assertAccessible();
    block(direction == Revocation.VIEWER_BLOCKED_AUTHOR ? viewer : actor,
      direction == Revocation.VIEWER_BLOCKED_AUTHOR ? actor : viewer);
    var actorNotices = notifications.selectList(new QueryWrapper<NotificationEntry>()
      .eq("user_id", viewer.id).eq("actor_id", actor.id)).stream().map(n -> n.id).toList();
    assertThat(actorNotices).hasSize(2);
    assertNotificationsRevoked(actorNotices, 1);
    mvc.perform(get("/api/posts/" + postId).with(user(principal(viewer))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.comments").isEmpty())
      .andExpect(jsonPath("$.contributions.length()").value(1))
      .andExpect(jsonPath("$.contributions[0].author.id").value(viewer.id));
    assertMedia(images.get(2), viewer, 404);
    assertMedia(images.getFirst(), viewer, 200);
  }

  @Test
  void outsiderAndAnonymousCannotEnumeratePrivateResources() throws Exception {
    assertCircleRevoked(outsider);
    for (String path : Stream.concat(Stream.of("/api/posts/" + postId, "/api/circles/" + circleId,
        "/api/circles/" + circleId + "/members", "/api/circles/" + circleId + "/photos"),
        noticeIds.stream().map(id -> "/api/notifications/" + id)).toList()) {
      mvc.perform(get(path).with(user(principal(outsider)))).andExpect(status().isNotFound());
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
    }
    for (String id : images) {
      assertMedia(id, outsider, 404);
      mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
      mvc.perform(get("/api/media/" + id).param("width", "320")).andExpect(status().isUnauthorized());
    }
    mvc.perform(get("/api/posts").param("search", SEARCH).with(user(principal(outsider))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items[*].id")
        .value(org.hamcrest.Matchers.containsInAnyOrder(controlId.intValue(), outsiderControlId.intValue())))
      .andExpect(jsonPath("$.items[*].id").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasItem(postId.intValue()))));
    mvc.perform(get("/api/notifications/" + noticeIds.getFirst()).with(user(principal(outsider))))
      .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("私密"))));
  }

  @Test
  void publicShareUsesExactAllowlistAndDoesNotGrantPrivateAccess() throws Exception {
    var shared = shareablePost();
    posts.comment(shared.id(), owner.id, "作者的私密评论也不能进入公开投影");
    var publication = publications.publish(shared.id(), owner.id, shared.revision(), true,
      new PublicationService.Options(false, false, false));
    String token = publication.path().substring("/share/".length());
    String path = "/api/public/posts/" + token, image = shared.images().getFirst().id();
    for (AppUser visitor : Arrays.asList(null, outsider, viewer)) {
      var request = get(path);
      if (visitor != null) request.with(user(principal(visitor)));
      var response = mvc.perform(request).andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
      var body = json.readTree(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
      assertFields(body, "author", "title", "body", "timeLabel", "location", "linkUrl", "createdAt", "images", "canReport");
      assertFields(body.get("author"), "displayName", "avatarColor");
      assertThat(body.get("location").asText()).isEmpty();
      assertThat(body.get("linkUrl").asText()).isEmpty();
      assertThat(body.get("images")).hasSize(1);
      assertFields(body.get("images").get(0), "id", "url", "width", "height", "caption");
      assertThat(body.get("images").get(0).get("url").asText()).isEqualTo(path + "/media/" + image);
      assertThat(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
        .doesNotContain("私密圈名", "私密评论", viewer.username, actor.username, owner.username);
    }
    mvc.perform(get(path + "/media/" + image)).andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "no-store"));
    mvc.perform(get(path + "/media/" + images.getFirst())).andExpect(status().isNotFound());
    for (String privatePath : List.of("/api/posts/" + shared.id(), "/api/circles/" + circleId + "/members", "/api/media/" + image)) {
      mvc.perform(get(privatePath).param("token", token)).andExpect(status().isUnauthorized());
      mvc.perform(get(privatePath).param("token", token).with(user(principal(outsider)))).andExpect(status().isNotFound());
    }
  }

  enum ShareInvalidation { COMMENT, CONTRIBUTION, REVOKED, HIDDEN, DELETED }

  @ParameterizedTest(name = "屏蔽后公开搜索同样失效：{0}")
  @EnumSource(value = Revocation.class, names = {"VIEWER_BLOCKED_AUTHOR", "AUTHOR_BLOCKED_VIEWER"})
  void blockingAlsoRemovesPublicDiscoverySearchResults(Revocation direction) throws Exception {
    var shared = shareablePost();
    var publication = publications.publish(shared.id(), owner.id, shared.revision(), true,
      new PublicationService.Options(false, false, false));
    mvc.perform(put("/api/posts/" + shared.id() + "/discovery").with(user(principal(owner))).with(csrf())
      .contentType("application/json").content(json.writeValueAsString(Map.of(
        "revision", shared.revision(), "confirmed", true, "tags", List.of("权限矩阵")))))
      .andExpect(status().isOk());
    var before = mvc.perform(get("/api/discovery/posts").param("search", shared.title()).with(user(principal(viewer))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1)).andReturn().getResponse();
    String authorKey = json.readTree(before.getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
      .get("items").get(0).get("author").get("key").asText();
    revoke(direction);
    for (String mode : List.of("latest", "recommended", "following"))
      mvc.perform(get("/api/discovery/posts").param("search", shared.title()).param("mode", mode)
        .with(user(principal(viewer)))).andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get("/api/discovery/authors/" + authorKey).with(user(principal(viewer)))).andExpect(status().isNotFound());
    String path = "/api/public/posts/" + publication.path().substring("/share/".length());
    mvc.perform(get(path).with(user(principal(viewer)))).andExpect(status().isNotFound());
    mvc.perform(get(path + "/media/" + shared.images().getFirst().id()).with(user(principal(viewer)))).andExpect(status().isNotFound());
    // 主动公开仍对其他访客有效；屏蔽不能被错误实现为全局撤回。
    mvc.perform(get(path).with(user(principal(outsider)))).andExpect(status().isOk());
  }

  @ParameterizedTest(name = "公开链接及图片同步失效：{0}")
  @EnumSource(ShareInvalidation.class)
  void oldShareCannotExposeNewPrivateInteractions(ShareInvalidation reason) throws Exception {
    var shared = shareablePost();
    var publication = publications.publish(shared.id(), owner.id, shared.revision(), true,
      new PublicationService.Options(false, false, false));
    String path = "/api/public/posts/" + publication.path().substring("/share/".length());
    String imagePath = path + "/media/" + shared.images().getFirst().id();
    mvc.perform(get(path)).andExpect(status().isOk());
    mvc.perform(get(imagePath)).andExpect(status().isOk());
    switch (reason) {
      case COMMENT -> posts.comment(shared.id(), viewer.id, "不可公开的圈友评论");
      case CONTRIBUTION -> {
        // NOTE 现已禁止新增补充；模拟历史数据，公开读取仍必须自行检查。
        var addition = new Contribution();
        addition.postId = shared.id(); addition.authorId = viewer.id;
        addition.body = "历史记录中不可公开的圈友补充";
        addition.createdAt = LocalDateTime.now(Clock.systemUTC());
        addition.revision = 0L; addition.deleted = false; addition.moderationHidden = false;
        contributionRows.insert(addition);
      }
      case REVOKED -> publications.revoke(shared.id(), owner.id);
      case HIDDEN -> postRows.update(null, new UpdateWrapper<Post>().eq("id", shared.id()).set("moderation_hidden", true));
      case DELETED -> postRows.deleteById(shared.id());
    }
    for (String url : List.of(path, imagePath)) {
      mvc.perform(get(url)).andExpect(status().isNotFound());
      mvc.perform(get(url).with(user(principal(outsider)))).andExpect(status().isNotFound());
    }
  }

  private void assertAccessible() throws Exception {
    mvc.perform(get("/api/posts/" + postId).with(user(principal(viewer))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.post.bookmarked").value(true))
      .andExpect(jsonPath("$.comments.length()").value(1)).andExpect(jsonPath("$.contributions.length()").value(2));
    assertThat(ids(get("/api/posts").param("search", SEARCH), "items")).containsExactly(controlId, postId);
    assertThat(ids(get("/api/posts").param("scope", "saved").param("folderId", folderId.toString()), "items"))
      .containsExactly(controlId, postId);
    assertThat(ids(get("/api/notifications"), null)).containsAll(noticeIds).contains(controlNoticeId);
    assertThat(ids(get("/api/notifications/groups/page"), "items")).containsAll(noticeIds).contains(controlNoticeId);
    for (String image : images) assertMedia(image, viewer, 200);
  }

  private void revoke(Revocation reason) throws Exception {
    switch (reason) {
      case LEFT, REMOVED -> mvc.perform(delete("/api/circles/" + circleId + "/members/" + viewer.id)
        .with(user(principal(reason == Revocation.LEFT ? viewer : owner))).with(csrf())
        .contentType("application/json").content("{\"reason\":\"权限矩阵撤权测试\"}")).andExpect(status().isOk());
      case VIEWER_BLOCKED_AUTHOR -> block(viewer, owner);
      case AUTHOR_BLOCKED_VIEWER -> block(owner, viewer);
      case HIDDEN -> postRows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("moderation_hidden", true));
      case DELETED -> postRows.deleteById(postId);
      // 构造原记录权限变化，不依赖产品是否开放修改可见范围的编辑功能。
      case SELF_ONLY -> postRows.update(null, new UpdateWrapper<Post>().eq("id", postId)
        .set("visibility", "SELF").set("circle_id", null));
    }
  }

  private void assertContentRevoked() throws Exception {
    mvc.perform(get("/api/posts/" + postId).with(user(principal(viewer)))).andExpect(status().isNotFound());
    for (String sort : List.of("newest", "oldest", "occurred", "recentInteraction", "photosFirst", "participated")) {
      assertThat(ids(get("/api/posts").param("search", SEARCH).param("sort", sort), "items")).doesNotContain(postId);
    }
    assertThat(ids(get("/api/posts").param("search", SEARCH), "items")).containsExactly(controlId);
    assertThat(ids(get("/api/posts").param("search", SEARCH).param("authorId", owner.id.toString()), "items")).isEmpty();
    assertThat(ids(get("/api/posts").param("search", SEARCH).param("photosOnly", "true"), "items")).isEmpty();
    assertThat(ids(get("/api/posts").param("cursor", Long.toString(postId + 1)), "items")).doesNotContain(postId);
    assertThat(ids(get("/api/posts/authors"), null)).doesNotContain(owner.id).contains(viewer.id);
  }

  private void assertCircleRevoked(AppUser person) throws Exception {
    for (String path : List.of("/api/circles/" + circleId, "/api/circles/" + circleId + "/members",
        "/api/circles/" + circleId + "/photos"))
      mvc.perform(get(path).with(user(principal(person)))).andExpect(status().isNotFound());
    for (String path : List.of("/api/posts", "/api/posts/authors"))
      mvc.perform(get(path).param("circleId", circleId.toString()).with(user(principal(person)))).andExpect(status().isNotFound());
  }

  private void assertNotificationsRevoked(List<Long> revoked, int remainingMentions) throws Exception {
    for (String path : List.of("/api/notifications", "/api/notifications/page", "/api/notifications/groups/page")) {
      assertThat(ids(get(path), path.endsWith("page") ? "items" : null)).doesNotContainAnyElementsOf(revoked).contains(controlNoticeId);
    }
    for (String path : List.of("/api/notifications/page", "/api/notifications/groups/page")) {
      mvc.perform(get(path).param("category", "mentions").with(user(principal(viewer))))
        .andExpect(status().isOk()).andExpect(jsonPath("$.unreadCount").value(remainingMentions))
        .andExpect(jsonPath("$.items.length()").value(remainingMentions));
      mvc.perform(get(path).with(user(principal(viewer))))
        .andExpect(status().isOk()).andExpect(jsonPath("$.unreadCount").value(remainingMentions + 1));
    }
    mvc.perform(get("/api/notifications/categories").with(user(principal(viewer))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.mentions").value(remainingMentions)).andExpect(jsonPath("$.comments").value(1));
    mvc.perform(get("/api/notifications/unread").with(user(principal(viewer))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.categories.responses").value(remainingMentions + 1));
    for (Long id : revoked) {
      mvc.perform(get("/api/notifications/" + id).with(user(principal(viewer)))).andExpect(status().isNotFound());
      mvc.perform(get("/api/notifications/groups/" + id + "/items").with(user(principal(viewer)))).andExpect(status().isNotFound());
      mvc.perform(put("/api/notifications/" + id + "/read").with(user(principal(viewer))).with(csrf())).andExpect(status().isNotFound());
    }
    String payload = json.writeValueAsString(Map.of("ids", revoked));
    for (String path : List.of("/api/notifications/read", "/api/notifications/groups/read"))
      mvc.perform(put(path).with(user(principal(viewer))).with(csrf()).contentType("application/json").content(payload)).andExpect(status().isOk());
    mvc.perform(put("/api/notifications/categories/mentions/read").with(user(principal(viewer))).with(csrf())).andExpect(status().isOk());
    mvc.perform(put("/api/notifications/read").with(user(principal(viewer))).with(csrf())).andExpect(status().isOk());
    for (Long id : revoked) assertThat(notifications.selectById(id).readAt).isNull();
    assertThat(notifications.selectById(controlNoticeId).readAt).isNotNull();
  }

  private void assertBookmarksRevoked() throws Exception {
    for (String sort : List.of("newest", "oldest", "savedNewest", "savedOldest")) {
      for (boolean folder : List.of(false, true)) {
        var request = get("/api/posts").param("scope", "saved").param("search", SEARCH).param("sort", sort);
        if (folder) request.param("folderId", folderId.toString());
        assertThat(ids(request, "items")).containsExactly(controlId);
      }
    }
    String folder = json.writeValueAsString(Map.of("folderId", folderId));
    mvc.perform(put("/api/posts/" + postId + "/bookmark-folder").with(user(principal(viewer))).with(csrf())
      .contentType("application/json").content(folder)).andExpect(status().isNotFound());
    mvc.perform(put("/api/posts/" + postId + "/bookmark").with(user(principal(viewer))).with(csrf())
      .contentType("application/json").content("{\"active\":true}")).andExpect(status().isNotFound());
    mvc.perform(post("/api/posts/" + postId + "/bookmark/restore").with(user(principal(viewer))).with(csrf())
      .contentType("application/json").content(folder)).andExpect(status().isNotFound());
    bookmarks.delete(new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", viewer.id));
    mvc.perform(post("/api/posts/" + postId + "/bookmark/restore").with(user(principal(viewer))).with(csrf())
      .contentType("application/json").content(folder)).andExpect(status().isNotFound());
    assertThat(bookmarks.selectCount(new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", viewer.id))).isZero();
  }

  private void assertMedia(String id, AppUser person, int expected) throws Exception {
    for (Integer width : Stream.concat(Stream.<Integer>of((Integer) null), WIDTHS.stream()).toList()) {
      var request = get("/api/media/" + id).with(user(principal(person)));
      if (width != null) request.param("width", width.toString());
      var result = mvc.perform(request).andExpect(status().is(expected));
      if (expected == 200) result.andExpect(header().string("Cache-Control", "no-store"));
    }
  }

  private List<Long> ids(MockHttpServletRequestBuilder request, String field) throws Exception {
    var response = mvc.perform(request.with(user(principal(viewer)))).andExpect(status().isOk()).andReturn().getResponse();
    JsonNode rows = json.readTree(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    if (field != null) rows = rows.get(field);
    assertThat(rows.isArray()).isTrue();
    var ids = new ArrayList<Long>();
    rows.forEach(row -> ids.add(row.get("id").asLong()));
    return ids;
  }

  private void block(AppUser from, AppUser to) throws Exception {
    mvc.perform(post("/api/blocks/" + to.id).with(user(principal(from))).with(csrf())).andExpect(status().isOk());
  }

  private void assertFields(JsonNode node, String... expected) {
    var fields = new HashSet<String>();
    node.fieldNames().forEachRemaining(fields::add);
    assertThat(fields).containsExactlyInAnyOrder(expected);
  }

  private PostView shareablePost() throws Exception {
    return posts.create(owner.id, new PostInput("NOTE", "CIRCLE", circleId, "作者主动公开的日常",
      "独立公开正文", java.time.LocalDate.of(2026, 11, 27), "非公开时间", "非公开地点", "https://example.com/private", List.of(upload(owner))));
  }

  private String upload(AppUser person) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(12, 8, BufferedImage.TYPE_INT_RGB), "png", bytes);
    return media.upload(person.id, new MockMultipartFile("file", "matrix.png", "image/png", bytes.toByteArray())).id();
  }

  private AppUser account(String name) {
    var row = new AppUser();
    row.username = "matrix_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
    row.displayName = name; row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row);
    return row;
  }

  private MemberPrincipal principal(AppUser person) {
    return new MemberPrincipal(person.id, person.username, "", 0L);
  }
}
