package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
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
class ContentEditingIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  CircleService circles;

  @Autowired
  PostService posts;

  @Autowired
  DraftService drafts;

  @Autowired
  ContributionMapper contributions;

  @Autowired
  CommentEntryMapper comments;

  @Autowired
  PostDraftMapper draftMapper;

  @Autowired
  DraftMediaMapper draftMedia;

  @Autowired
  MediaAssetMapper assets;

  private AppUser owner, friend, outsider;
  private Long circleId;
  private Long postId;

  @BeforeEach
  void setup() {
    owner = user("writer");
    friend = user("friend");
    outsider = user("outside");
    circleId = circles.create(owner.id, "写作测试", "", "mountain").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    postId = posts
      .create(
        owner.id,
        input("CIRCLE", circleId, "MEMORY", "旧标题", "旧正文", List.of())
      )
      .id();
  }

  private AppUser user(String username) {
    var u = new AppUser();
    u.username = username + System.nanoTime();
    u.displayName = username;
    u.passwordHash = passwords.encode("Testing2026!");
    u.bio = "";
    u.avatarColor = "sage";
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(u);
    return u;
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, "", u.authVersion);
  }

  private PostInput input(
    String scope,
    Long circle,
    String kind,
    String title,
    String body,
    List<String> images
  ) {
    return new PostInput(
      kind,
      scope,
      circle,
      title,
      body,
      null,
      "",
      "",
      "",
      images
    );
  }

  private DraftController.Input draft(
    String title,
    String body,
    List<String> ids,
    long revision
  ) {
    return new DraftController.Input(
      revision,
      "NOTE",
      "SELF",
      null,
      title,
      body,
      null,
      "",
      "",
      "",
      ids
    );
  }

  private MediaAsset pendingImage(String prefix) {
    var image = new MediaAsset();
    image.id = prefix + UUID.randomUUID().toString().substring(0, 8);
    image.ownerId = owner.id;
    image.storageKey = image.id + ".jpg";
    image.contentType = "image/jpeg";
    image.fileSize = 10L;
    image.width = 1;
    image.height = 1;
    image.createdAt = LocalDateTime.now(Clock.systemUTC());
    assets.insert(image);
    return image;
  }

  @Test
  void authorCanEditMainRecordWithoutChangingPrivacyOrDeletingFriendsContributions() {
    var contribution = posts
      .contribute(postId, friend.id, "朋友的独立视角", List.of())
      .contributions()
      .getFirst();
    var update = new EditPostInput(
      0L,
      "修改后的标题",
      "修改后的正文",
      null,
      "",
      "",
      "",
      List.of()
    );
    var result = posts.edit(postId, owner.id, update);
    assertThat(result.title()).isEqualTo("修改后的标题");
    var detail = posts.detail(postId, owner.id);
    assertThat(detail.contributions()).hasSize(1);
    assertThat(detail.contributions().getFirst().id()).isEqualTo(
      contribution.id()
    );
    assertThat(detail.post().circleId()).isEqualTo(circleId);
    assertThat(detail.post().kind()).isEqualTo("MEMORY");
    assertThat(detail.post().createdAt()).isNotNull();
    assertThatThrownBy(() ->
      posts.edit(postId, friend.id, update)
    ).isInstanceOf(RuntimeException.class);
    assertThatThrownBy(() ->
      posts.edit(postId, outsider.id, update)
    ).isInstanceOf(RuntimeException.class);
    assertThatThrownBy(() -> posts.edit(postId, owner.id, update))
      .isInstanceOf(RuntimeException.class)
      .hasMessageContaining("覆盖");
  }

  @Test
  void recordEditApiRejectsVisibilityEscalationAndObsoleteRevisions()
    throws Exception {
    mvc
      .perform(
        patch("/api/posts/" + postId)
          .with(
            authentication(
              new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                principal(owner),
                null,
                principal(owner).getAuthorities()
              )
            )
          )
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"revision\":0,\"title\":\"已编辑\",\"body\":\"新正文\",\"timeLabel\":\"\",\"location\":\"\",\"linkUrl\":\"\",\"mediaIds\":[]}"
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.circleId").value(circleId))
      .andExpect(jsonPath("$.visibility").value("CIRCLE"))
      .andExpect(jsonPath("$.revision").value(1));
    mvc
      .perform(
        patch("/api/posts/" + postId)
          .with(
            authentication(
              new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                principal(owner),
                null,
                principal(owner).getAuthorities()
              )
            )
          )
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"revision\":0,\"title\":\"覆盖\",\"body\":\"旧页面\",\"timeLabel\":\"\",\"location\":\"\",\"linkUrl\":\"\",\"mediaIds\":[]}"
          )
      )
      .andExpect(status().isConflict())
      .andExpect(jsonPath("$.code").value("REVISION_CONFLICT"));
    mvc
      .perform(
        patch("/api/posts/" + postId)
          .with(
            authentication(
              new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                principal(friend),
                null,
                principal(friend).getAuthorities()
              )
            )
          )
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"revision\":1,\"title\":\"越权编辑\",\"body\":\"不该通过\",\"timeLabel\":\"\",\"location\":\"\",\"linkUrl\":\"\",\"mediaIds\":[]}"
          )
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void commentAndContributionEditRequireOriginalAuthorAndKeepOriginalTimestamp() {
    var detail = posts.comment(postId, friend.id, "原评论");
    var comment = detail.comments().getFirst();
    var edited = posts.editComment(
      postId,
      comment.id(),
      friend.id,
      "修正的评论",
      0L
    );
    assertThat(edited.comments().getFirst().body()).isEqualTo("修正的评论");
    assertThat(edited.comments().getFirst().createdAt()).isEqualTo(
      comment.createdAt()
    );
    var addition = posts
      .contribute(postId, friend.id, "原补充", List.of())
      .contributions()
      .getFirst();
    var editedAddition = posts.editContribution(
      postId,
      addition.id(),
      friend.id,
      "修正的补充",
      0L,
      List.of()
    );
    assertThat(editedAddition.contributions().getFirst().body()).isEqualTo(
      "修正的补充"
    );
    assertThat(editedAddition.contributions().getFirst().createdAt()).isEqualTo(
      addition.createdAt()
    );
    assertThatThrownBy(() ->
      posts.editComment(postId, comment.id(), owner.id, "冒充作者", 1L)
    ).isInstanceOf(RuntimeException.class);
    assertThatThrownBy(() ->
      posts.editContribution(
        postId,
        addition.id(),
        owner.id,
        "冒充作者",
        1L,
        List.of()
      )
    ).isInstanceOf(RuntimeException.class);
  }

  @Test
  void archivedCircleDisablesCommentsContributionsAndEditing() {
    circles.archive(circleId, owner.id);
    assertThatThrownBy(() ->
      posts.comment(postId, friend.id, "归档后不能评论")
    ).hasMessageContaining("归档");
    assertThatThrownBy(() ->
      posts.contribute(postId, friend.id, "归档后不能补充", List.of())
    ).hasMessageContaining("归档");
    assertThatThrownBy(() ->
      posts.edit(
        postId,
        owner.id,
        new EditPostInput(0L, "标题", "正文", null, "", "", "", List.of())
      )
    ).hasMessageContaining("归档");
  }

  @Test
  void draftsArePrivateRevisionedAndPublishTransactionally() {
    var first = drafts.create(owner.id, draft("未发布", "", List.of(), 0));
    assertThat(drafts.list(outsider.id)).isEmpty();
    assertThatThrownBy(() ->
      drafts.detail(first.id(), outsider.id)
    ).isInstanceOf(RuntimeException.class);
    var saved = drafts.save(
      first.id(),
      owner.id,
      draft("", "准备继续写的正文", List.of(), 0)
    );
    assertThat(saved.revision()).isEqualTo(1);
    assertThatThrownBy(() ->
      drafts.save(
        first.id(),
        owner.id,
        draft("过期版本", "旧内容", List.of(), 0)
      )
    )
      .isInstanceOf(RuntimeException.class)
      .hasMessageContaining("草稿已");
    var published = drafts.publish(first.id(), owner.id, saved.revision());
    assertThat(published.body()).isEqualTo("准备继续写的正文");
    assertThat(draftMapper.selectById(first.id())).isNull();
    assertThat(
      posts.detail(published.id(), owner.id).post().visibility()
    ).isEqualTo("SELF");
  }

  @Test
  void anUnpublishedImageCannotBeSharedAcrossDraftsAndGetsReleasedWhenDraftIsDeleted()
    throws Exception {
    var draft = drafts.create(
      owner.id,
      draft("图片草稿", "带一张图", List.of(), 0)
    );
    var image = new MediaAsset();
    image.id = "draft-private-image";
    image.ownerId = owner.id;
    image.storageKey = "draft-private-image.jpg";
    image.contentType = "image/jpeg";
    image.fileSize = 10L;
    image.width = 1;
    image.height = 1;
    image.createdAt = LocalDateTime.now(Clock.systemUTC());
    assets.insert(image);
    var saved = drafts.save(
      draft.id(),
      owner.id,
      draft("图片草稿", "带一张图", List.of(image.id), 0)
    );
    assertThat(draftMedia.imageIds(saved.id())).containsExactly(image.id);
    assertThatThrownBy(() ->
      drafts.create(
        owner.id,
        draft("再次引用", "不能复用", List.of(image.id), 0)
      )
    ).isInstanceOf(RuntimeException.class);
    drafts.delete(saved.id(), owner.id, saved.revision());
    assertThat(draftMedia.imageIds(saved.id())).isEmpty();
    assertThat(assets.selectById(image.id)).isNull();
  }

  @Test
  void savedDraftPhotosRemainVisibleAfterResavingAndAreBoundWhenPublished() {
    var image = pendingImage("draft-resave-");
    var created = drafts.create(
      owner.id,
      draft("图文草稿", "草稿原文", List.of(image.id), 0)
    );
    assertThat(created.images())
      .extracting(view -> view.id())
      .containsExactly(image.id);
    var saved = drafts.save(
      created.id(),
      owner.id,
      draft("新的标题", "继续写完正文", List.of(image.id), 0)
    );
    assertThat(saved.images())
      .extracting(view -> view.id())
      .containsExactly(image.id);
    assertThat(saved.canPublish()).isTrue();
    var published = drafts.publish(saved.id(), owner.id, saved.revision());
    assertThat(published.images())
      .extracting(view -> view.id())
      .containsExactly(image.id);
    assertThat(assets.selectById(image.id).postId).isEqualTo(published.id());
    assertThat(draftMedia.imageIds(saved.id())).isEmpty();
    assertThat(draftMapper.selectById(saved.id())).isNull();
  }

  @Test
  void directlyPublishingAnImageAlreadyReservedByDraftFailsWithoutChangingIt() {
    var image = pendingImage("draft-reserved-");
    var draft = drafts.create(
      owner.id,
      draft("保留照片", "还没有发布", List.of(image.id), 0)
    );
    assertThatThrownBy(() ->
      posts.create(
        owner.id,
        input("SELF", null, "NOTE", "不应占用", "正文", List.of(image.id))
      )
    ).hasMessageContaining("草稿占用");
    assertThat(draftMedia.imageIds(draft.id())).containsExactly(image.id);
    assertThat(assets.selectById(image.id).postId).isNull();
  }

  @Test
  void removingAnImageWhileSavingDraftReleasesOnlyThatDraftsImage() {
    var kept = pendingImage("kept-");
    var removed = pendingImage("removed-");
    var first = drafts.create(
      owner.id,
      draft("第一份", "保留", List.of(kept.id), 0)
    );
    var second = drafts.create(
      owner.id,
      draft("第二份", "移除", List.of(removed.id), 0)
    );
    drafts.save(
      second.id(),
      owner.id,
      draft("第二份", "照片已移除", List.of(), 0)
    );
    assertThat(assets.selectById(removed.id)).isNull();
    assertThat(drafts.detail(first.id(), owner.id).images())
      .extracting(view -> view.id())
      .containsExactly(kept.id);
  }

  @Test
  void failedPublicationKeepsDraftAndItsImagesIntact() {
    var image = pendingImage("invalid-link-");
    var invalid = new DraftController.Input(
      0L,
      "NOTE",
      "SELF",
      null,
      "待修正",
      "正文",
      null,
      "",
      "",
      "javascript:alert(1)",
      List.of(image.id)
    );
    var created = drafts.create(owner.id, invalid);
    assertThatThrownBy(() ->
      drafts.publish(created.id(), owner.id, 0L)
    ).hasMessageContaining("链接");
    // 接口事务回滚由浏览器回归验证；这里验证未发布文件从未改成公开内容附件。
    assertThat(assets.selectById(image.id).postId).isNull();
    assertThat(draftMapper.selectById(created.id())).isNotNull();
  }

  @Test
  void draftsStayPrivateAndCannotBeSavedOrPublishedByAnotherMember()
    throws Exception {
    var created = drafts.create(
      owner.id,
      draft("私人草稿", "没有发布", List.of(), 0)
    );
    mvc
      .perform(
        get("/api/drafts/" + created.id()).with(
          authentication(
            new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
              principal(friend),
              null,
              principal(friend).getAuthorities()
            )
          )
        )
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/drafts/" + created.id() + "/publish")
          .with(
            authentication(
              new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                principal(friend),
                null,
                principal(friend).getAuthorities()
              )
            )
          )
          .with(csrf())
          .contentType("application/json")
          .content("{\"revision\":0}")
      )
      .andExpect(status().isNotFound());
    assertThatThrownBy(() ->
      drafts.save(
        created.id(),
        friend.id,
        draft("篡改", "不允许", List.of(), 0)
      )
    ).isInstanceOf(RuntimeException.class);
  }

  @Test
  void removingAMemberKeepsTheirDraftButBlocksPublishingBackToCircle() {
    var target = new DraftController.Input(
      0L,
      "NOTE",
      "CIRCLE",
      circleId,
      "旧圈草稿",
      "我的未发布内容",
      null,
      "",
      "",
      "",
      List.of()
    );
    var created = drafts.create(friend.id, target);
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    var mine = drafts.detail(created.id(), friend.id);
    assertThat(mine.body()).isEqualTo("我的未发布内容");
    assertThat(mine.circleName()).isEqualTo("原圈子已不可用");
    assertThat(mine.canPublish()).isFalse();
    assertThatThrownBy(() ->
      drafts.publish(created.id(), friend.id, 0L)
    ).isInstanceOf(RuntimeException.class);
  }
}
