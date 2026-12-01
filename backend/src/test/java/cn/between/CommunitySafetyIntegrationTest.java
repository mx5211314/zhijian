package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.EditPostInput;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.domain.CommentEntry;
import cn.between.domain.ContentReport;
import cn.between.domain.Contribution;
import cn.between.domain.MediaAsset;
import cn.between.domain.NotificationEntry;
import cn.between.media.MediaService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.CommentEntryMapper;
import cn.between.persistence.ContentReportMapper;
import cn.between.persistence.ContributionMapper;
import cn.between.persistence.MediaAssetMapper;
import cn.between.persistence.NotificationEntryMapper;
import cn.between.persistence.PostMapper;
import cn.between.persistence.PostPublicationMapper;
import cn.between.publication.PublicationService;
import cn.between.safety.ModerationProperties;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
class CommunitySafetyIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  CircleService circles;

  @Autowired
  PostService posts;

  @Autowired
  MediaAssetMapper media;

  @Autowired
  MediaService mediaService;

  @Autowired
  NotificationEntryMapper notifications;

  @Autowired
  ContentReportMapper reports;

  @Autowired
  PostPublicationMapper publications;

  @Autowired
  PublicationService publicPosts;

  @Autowired
  PostMapper postRows;

  @Autowired
  CommentEntryMapper commentRows;

  @Autowired
  ContributionMapper contributionRows;

  @Autowired
  ModerationProperties moderators;

  private String previousReviewerIds;
  private AppUser owner;
  private AppUser member;
  private AppUser reviewer;
  private AppUser outsider;
  private Long circleId;
  private Long storyId;
  private final List<String> writtenFiles = new ArrayList<>();

  @BeforeEach
  void setup() {
    previousReviewerIds = moderators
      .configuredReviewerIds()
      .stream()
      .map(String::valueOf)
      .collect(java.util.stream.Collectors.joining(","));
    moderators.setReviewerIds("");
    owner = account("safety-owner");
    member = account("safety-member");
    reviewer = account("safety-reviewer");
    outsider = account("safety-outsider");
    circleId = circles.create(owner.id, "安全测试圈", "", "forest").id();
    circles.addMember(circleId, member.id, "MEMBER");
    circles.addMember(circleId, reviewer.id, "MEMBER");
    storyId = posts
      .create(
        owner.id,
        new PostInput(
          "MEMORY",
          "CIRCLE",
          circleId,
          "一起记下",
          "原始故事正文",
          null,
          "",
          "",
          "",
          List.of()
        )
      )
      .id();
  }

  @AfterEach
  void restoreReviewers() throws Exception {
    moderators.setReviewerIds(previousReviewerIds);
    for (var key : writtenFiles) mediaService.storage().delete(key);
  }

  @Test
  void blockIsMutualForContentButDoesNotRemoveCircleMembership()
    throws Exception {
    var contribution = posts
      .contribute(storyId, member.id, "朋友的另一段", List.of())
      .contributions()
      .getFirst();
    var image = media(contribution.id());
    assertThat(mediaService.readable(image.id, owner.id).id).isEqualTo(
      image.id
    );
    posts.reaction(storyId, member.id, true);
    posts.comment(storyId, member.id, "屏蔽后通知不应可见");

    mvc
      .perform(
        post("/api/blocks/" + member.id)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        post("/api/blocks/" + member.id)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());

    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.contributions.length()").value(0))
      .andExpect(jsonPath("$.post.contributionCount").value(0))
      .andExpect(jsonPath("$.comments.length()").value(0))
      .andExpect(jsonPath("$.post.commentCount").value(0))
      .andExpect(jsonPath("$.post.reactionCount").value(0));
    mvc
      .perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(0));
    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(member))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + image.id).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/circles/" + circleId + "/photos").with(user(principal(owner)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));

    assertThat(circles.members(circleId, owner.id))
      .extracting(view -> view.user().id())
      .contains(member.id);
    assertThat(circles.detail(circleId, member.id).postCount()).isZero();
    mvc
      .perform(
        delete("/api/circles/" + circleId + "/members/" + member.id)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"reason\":\"验证屏蔽后仍由圈主决定成员关系\"}")
      )
      .andExpect(status().isOk());
  }

  @Test
  void confirmedPublicNoteUsesSeparateAnonymousProjectionAndRevokeRemovesImageAccess()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("分享测试", "这是作者主动选择公开的正文")
    );
    var photo = mainPhoto(note.id(), owner.id);
    mediaService
      .storage()
      .write(photo.storageKey, new byte[] {
        (byte) 255,
        (byte) 216,
        (byte) 255,
        (byte) 217,
      });
    writtenFiles.add(photo.storageKey);
    String publicUrl;
    mvc
      .perform(get("/api/public/posts/not-a-token"))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/public/posts/" + UUID.randomUUID()))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/posts/" + note.id() + "/publication").with(
          user(principal(owner))
        )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.eligible").value(true))
      .andExpect(jsonPath("$.active").value(false));

    mvc
      .perform(
        post("/api/posts/" + note.id() + "/publish-public")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "confirmed",
                true,
                "includeTime",
                false,
                "includeLocation",
                false,
                "includeLink",
                false
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.active").value(true));
    var publication = publications.selectById(note.id());
    publicUrl = "/api/public/posts/" + publication.token;
    assertThat(publication.includeTime).isFalse();

    mvc
      .perform(get(publicUrl))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.body").value("这是作者主动选择公开的正文"))
      .andExpect(jsonPath("$.author.displayName").value(owner.displayName))
      .andExpect(jsonPath("$.author.id").doesNotExist())
      .andExpect(jsonPath("$.author.username").doesNotExist())
      .andExpect(jsonPath("$.circleId").doesNotExist())
      .andExpect(jsonPath("$.reactionCount").doesNotExist())
      .andExpect(
        header().string(
          "Cache-Control",
          org.hamcrest.Matchers.containsString("no-store")
        )
      )
      .andExpect(
        header().string("X-Robots-Tag", "noindex, nofollow, noarchive")
      );
    mvc
      .perform(get(publicUrl + "/media/" + photo.id))
      .andExpect(status().isOk())
      .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    mvc
      .perform(get("/api/posts/" + note.id()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + photo.id).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + photo.id))
      .andExpect(status().isUnauthorized());
    var unrelated = mainPhoto(storyId, owner.id);
    mvc
      .perform(get(publicUrl + "/media/" + unrelated.id))
      .andExpect(status().isNotFound());

    mvc
      .perform(
        delete("/api/posts/" + note.id() + "/publication")
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isNoContent());
    mvc.perform(get(publicUrl)).andExpect(status().isNotFound());
    mvc
      .perform(get(publicUrl + "/media/" + photo.id))
      .andExpect(status().isNotFound());
  }

  @Test
  void requiresFreshAuthorConfirmationAndOnlyOwnerCanPublish()
    throws Exception {
    var note = posts.create(owner.id, noteInput("revision", "原正文"));
    mvc
      .perform(
        get("/api/posts/" + note.id() + "/publication").with(
          user(principal(outsider))
        )
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/posts/" + note.id() + "/publish-public")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "confirmed",
                false,
                "includeTime",
                false,
                "includeLocation",
                false,
                "includeLink",
                false
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/posts/" + note.id() + "/publish-public")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                9,
                "confirmed",
                true,
                "includeTime",
                false,
                "includeLocation",
                false,
                "includeLink",
                false
              )
            )
          )
      )
      .andExpect(status().isConflict());
    mvc
      .perform(
        post("/api/posts/" + storyId + "/publish-public")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "confirmed",
                true,
                "includeTime",
                false,
                "includeLocation",
                false,
                "includeLink",
                false
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void anotherMembersCommentRevokesShareAndRemovingCommentDoesNotRestoreOldLink()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("朋友评论", "这条记录起初可以公开")
    );
    var path = publish(note.id(), owner, 0);
    var comment = posts
      .comment(note.id(), member.id, "不公开朋友之间的留言")
      .comments()
      .getFirst();
    mvc.perform(get(path)).andExpect(status().isNotFound());
    assertThat(publications.selectById(note.id())).isNull();
    posts.deleteComment(note.id(), comment.id(), member.id);
    mvc.perform(get(path)).andExpect(status().isNotFound());
    assertThat(publish(note.id(), owner, 0)).isNotEqualTo(path);
  }

  @Test
  void optionalFieldsAreExplicitAndSameConfirmationIsIdempotent()
    throws Exception {
    var note = posts.create(
      owner.id,
      new PostInput(
        "NOTE",
        "SELF",
        null,
        "附加信息",
        "公开正文",
        LocalDate.of(2026, 8, 16),
        "那个下午",
        "海边步道",
        "https://example.com/story",
        List.of()
      )
    );
    var path = publish(note.id(), owner, 0);
    assertThat(publish(note.id(), owner, 0)).isEqualTo(path);
    mvc
      .perform(get(path))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.occurredOn").doesNotExist())
      .andExpect(jsonPath("$.timeLabel").value(""))
      .andExpect(jsonPath("$.location").value(""))
      .andExpect(jsonPath("$.linkUrl").value(""));
    var next = publicPosts.publish(
      note.id(),
      owner.id,
      0L,
      true,
      new PublicationService.Options(true, true, true)
    );
    var newPath =
      "/api/public/posts/" + publications.selectById(note.id()).token;
    assertThat(next.active()).isTrue();
    mvc.perform(get(path)).andExpect(status().isNotFound());
    mvc
      .perform(get(newPath))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.occurredOn").value("2026-08-16"))
      .andExpect(jsonPath("$.timeLabel").value("那个下午"))
      .andExpect(jsonPath("$.location").value("海边步道"))
      .andExpect(jsonPath("$.linkUrl").value("https://example.com/story"));
    var body = json.readTree(
      mvc.perform(get(newPath)).andReturn().getResponse().getContentAsString()
    );
    var fields = new java.util.HashSet<String>();
    body.fieldNames().forEachRemaining(fields::add);
    assertThat(fields).containsExactlyInAnyOrder(
      "author",
      "title",
      "body",
      "occurredOn",
      "timeLabel",
      "location",
      "linkUrl",
      "createdAt",
      "images",
      "canReport"
    );
    assertThat(postRows.selectById(note.id()).visibility).isEqualTo("SELF");
  }

  @Test
  void editingRevokesPreviousVersionAndReconfirmationUsesNewToken()
    throws Exception {
    var note = posts.create(owner.id, noteInput("原分享", "旧正文"));
    var path = publish(note.id(), owner, 0);
    posts.edit(
      note.id(),
      owner.id,
      new EditPostInput(
        0L,
        "改过的分享",
        "新正文尚未确认公开",
        null,
        "",
        "",
        "",
        List.of()
      )
    );
    mvc.perform(get(path)).andExpect(status().isNotFound());
    assertThat(publications.selectById(note.id())).isNull();
    var changed = publish(note.id(), owner, 1);
    assertThat(changed).isNotEqualTo(path);
    mvc
      .perform(get(changed))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.body").value("新正文尚未确认公开"));
    mvc.perform(get(path)).andExpect(status().isNotFound());
  }

  @Test
  void archivedCircleAndLeavingAuthorPermanentlyRevokeExistingLinks()
    throws Exception {
    var ownerNote = posts.create(owner.id, noteInput("归档测试", "归档前公开"));
    var ownerPath = publish(ownerNote.id(), owner, 0);
    circles.archive(circleId, owner.id);
    mvc.perform(get(ownerPath)).andExpect(status().isNotFound());
    circles.restore(circleId, owner.id);
    mvc.perform(get(ownerPath)).andExpect(status().isNotFound());
    assertThat(publish(ownerNote.id(), owner, 0)).isNotEqualTo(ownerPath);

    var memberNote = posts.create(
      member.id,
      noteInput("退圈测试", "成员的独立日常")
    );
    var memberPath = publish(memberNote.id(), member, 0);
    circles.removeMember(circleId, member.id, owner.id, "测试操作原因");
    mvc.perform(get(memberPath)).andExpect(status().isNotFound());
    circles.addMember(circleId, member.id, "MEMBER");
    mvc.perform(get(memberPath)).andExpect(status().isNotFound());
    assertThat(publish(memberNote.id(), member, 0)).isNotEqualTo(memberPath);
  }

  @Test
  void blockAppliesToSignedInPublicReadersAndImagesButAnonymousIdentityRemainsUnknown()
    throws Exception {
    circles.addMember(circleId, outsider.id, "MEMBER");
    var note = posts.create(
      owner.id,
      noteInput("屏蔽与公开", "作者明确公开的正文")
    );
    var photo = mainPhoto(note.id(), owner.id);
    var path = publish(note.id(), owner, 0);
    mvc
      .perform(
        post("/api/blocks/" + outsider.id)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(get(path).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get(path + "/media/" + photo.id).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc.perform(get(path)).andExpect(status().isOk());
    mvc
      .perform(
        delete("/api/blocks/" + outsider.id)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(get(path).with(user(principal(outsider))))
      .andExpect(status().isOk());
  }

  @Test
  void hiddenInteractionsForeignPhotosAndDeletedRecordsCannotBecomePublic()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("隐藏互动", "拒绝代朋友同意公开")
    );
    var comment = posts
      .comment(note.id(), member.id, "仅圈内的留言")
      .comments()
      .getFirst();
    var row = commentRows.selectById(comment.id());
    row.moderationHidden = true;
    commentRows.updateById(row);
    assertThat(publicPosts.status(note.id(), owner.id).eligible()).isFalse();
    org.assertj.core.api.Assertions.assertThatThrownBy(() ->
      publicPosts.publish(
        note.id(),
        owner.id,
        0L,
        true,
        new PublicationService.Options(false, false, false)
      )
    ).isInstanceOf(ApiException.class);
    commentRows.deleteById(comment.id());
    var extra = new Contribution();
    extra.postId = note.id();
    extra.authorId = member.id;
    extra.body = "旧数据的朋友补充";
    extra.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    extra.revision = 0L;
    contributionRows.insert(extra);
    assertThat(publicPosts.status(note.id(), owner.id).eligible()).isFalse();
    contributionRows.deleteById(extra.id);
    var foreign = mainPhoto(note.id(), member.id);
    assertThat(publicPosts.status(note.id(), owner.id).eligible()).isFalse();
    media.deleteById(foreign.id);
    var path = publish(note.id(), owner, 0);
    posts.delete(note.id(), owner.id);
    assertThat(publications.selectById(note.id())).isNull();
    mvc.perform(get(path)).andExpect(status().isNotFound());
  }

  @Test
  void withdrawnPublicReportCannotExposePrivateOriginalOrHideAReconfirmedShare()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("原圈子不能泄露", "曾经公开的正文")
    );
    var path = publish(note.id(), owner, 0);
    var token = path.substring(path.lastIndexOf('/') + 1);
    moderators.setReviewerIds(String.valueOf(reviewer.id));
    circles.removeMember(circleId, reviewer.id, owner.id, "测试操作原因");
    var result = mvc
      .perform(
        post(path + "/reports")
          .with(user(principal(outsider)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"reason\":\"PRIVACY\"}")
      )
      .andExpect(status().isOk())
      .andReturn();
    var reportId = json
      .readTree(result.getResponse().getContentAsString())
      .get("id")
      .asLong();
    mvc
      .perform(
        post(path + "/reports")
          .with(user(principal(outsider)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"reason\":\"OTHER\"}")
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.id").value(reportId));
    mvc
      .perform(get("/api/posts/" + note.id()).with(user(principal(reviewer))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(outsider))))
      .andExpect(status().isForbidden());
    publicPosts.revoke(note.id(), owner.id);
    var newPath = publish(note.id(), owner, 0);
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].sourceAvailable").value(false))
      .andExpect(jsonPath("$.items[0].title").value(""))
      .andExpect(jsonPath("$.items[0].images.length()").value(0));
    decide(reviewer, reportId, "HIDE", 0L).andExpect(status().isConflict());
    mvc.perform(get(newPath)).andExpect(status().isOk());
    decide(reviewer, reportId, "DISMISS", null).andExpect(status().isOk());
    assertThat(reports.selectById(reportId).publicToken).isEqualTo(token);
  }

  @Test
  void ordinaryContentEndpointsCannotGrantPublicAccessAndPublicationWritesRequireCsrf()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("私密范围", "只有独立确认才公开")
    );
    mvc
      .perform(
        post("/api/posts/" + note.id() + "/publish-public")
          .with(user(principal(owner)))
          .contentType("application/json")
          .content("{\"revision\":0,\"confirmed\":true}")
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/posts/" + note.id() + "/publish-public")
          .with(csrf())
          .contentType("application/json")
          .content("{\"revision\":0,\"confirmed\":true}")
      )
      .andExpect(status().isUnauthorized());
    mvc
      .perform(
        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
          "/api/posts/" + note.id()
        )
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                0,
                "title",
                "新的标题",
                "body",
                "仍然私密",
                "timeLabel",
                "",
                "location",
                "",
                "linkUrl",
                "",
                "mediaIds",
                List.of(),
                "visibility",
                "PUBLIC"
              )
            )
          )
      )
      .andExpect(status().isOk());
    assertThat(postRows.selectById(note.id()).visibility).isEqualTo("CIRCLE");
    assertThat(publications.selectById(note.id())).isNull();
    mvc
      .perform(get("/api/posts/" + note.id()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
  }

  @Test
  void publicReportCanBeReviewedWithoutPrivateCircleMembership()
    throws Exception {
    var note = posts.create(
      owner.id,
      noteInput("公开举报", "仅公开投影进入审核")
    );
    var path = publish(note.id(), owner, 0);
    var token = path.substring(path.lastIndexOf('/') + 1);
    moderators.setReviewerIds(String.valueOf(outsider.id));
    var result = mvc
      .perform(
        post("/api/public/posts/" + token + "/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"reason\":\"PRIVACY\",\"details\":\"授权审核测试\"}")
      )
      .andExpect(status().isOk())
      .andReturn();
    long reportId = json
      .readTree(result.getResponse().getContentAsString())
      .get("id")
      .asLong();
    assertThat(reports.selectById(reportId).circleId).isNull();
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(outsider))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].circleName").value("公开分享"))
      .andExpect(jsonPath("$.items[0].body").value("仅公开投影进入审核"));
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(outsider)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "action",
                "HIDE",
                "note",
                "按公开分享举报隐藏",
                "targetRevision",
                0
              )
            )
          )
      )
      .andExpect(status().isOk());
    mvc.perform(get(path)).andExpect(status().isNotFound());
  }

  private String publish(Long postId, AppUser author, long revision)
    throws Exception {
    mvc
      .perform(
        post("/api/posts/" + postId + "/publish-public")
          .with(user(principal(author)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "revision",
                revision,
                "confirmed",
                true,
                "includeTime",
                false,
                "includeLocation",
                false,
                "includeLink",
                false
              )
            )
          )
      )
      .andExpect(status().isOk());
    return "/api/public/posts/" + publications.selectById(postId).token;
  }

  private PostInput noteInput(String title, String body) {
    return new PostInput(
      "NOTE",
      "CIRCLE",
      circleId,
      title,
      body,
      null,
      "",
      "",
      "",
      List.of()
    );
  }

  private MediaAsset mainPhoto(Long postId, Long ownerId) {
    var asset = new MediaAsset();
    asset.id = "share-photo-" + postId;
    asset.ownerId = ownerId;
    asset.postId = postId;
    asset.storageKey = "not-written-" + postId + ".jpg";
    asset.contentType = "image/jpeg";
    asset.fileSize = 1L;
    asset.width = 1;
    asset.height = 1;
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    media.insert(asset);
    return asset;
  }

  @Test
  void reportsAreIdempotentPrivateAndDoNotReturnReporterIdentity()
    throws Exception {
    var first = mvc
      .perform(
        post("/api/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                storyId,
                "reason",
                "PRIVACY",
                "details",
                "请检查这条内容"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.reporterId").doesNotExist())
      .andExpect(jsonPath("$.targetAuthorId").doesNotExist())
      .andReturn();
    var created = json.readTree(first.getResponse().getContentAsString());

    mvc
      .perform(
        post("/api/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                storyId,
                "reason",
                "OTHER",
                "details",
                "第二次说明"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.id").value(created.get("id").asLong()))
      .andExpect(jsonPath("$.details").value("请检查这条内容"));

    mvc
      .perform(get("/api/reports").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
    mvc
      .perform(
        post("/api/reports")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                storyId,
                "reason",
                "OTHER",
                "details",
                "自己"
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
    assertThat(
      reports.selectCount(new QueryWrapper<ContentReport>())
    ).isEqualTo(1);
  }

  @Test
  void reportRateLimitIsSerializedPerAccountAndDuplicateDoesNotSpendQuota()
    throws Exception {
    var postIds = new java.util.ArrayList<Long>();
    for (int index = 0; index < 11; index++) {
      postIds.add(
        posts
          .create(
            owner.id,
            new PostInput(
              "NOTE",
              "CIRCLE",
              circleId,
              "举报限流 " + index,
              "一条可举报的测试内容",
              null,
              "",
              "",
              "",
              List.of()
            )
          )
          .id()
      );
    }
    for (int index = 0; index < 10; index++) {
      mvc
        .perform(
          post("/api/reports")
            .with(user(principal(member)))
            .with(csrf())
            .contentType("application/json")
            .content(
              json.writeValueAsString(
                Map.of(
                  "targetType",
                  "POST",
                  "targetId",
                  postIds.get(index),
                  "reason",
                  "OTHER",
                  "details",
                  "限流验证"
                )
              )
            )
        )
        .andExpect(status().isOk());
    }
    mvc
      .perform(
        post("/api/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                postIds.get(10),
                "reason",
                "OTHER",
                "details",
                "超过每小时限额"
              )
            )
          )
      )
      .andExpect(status().isTooManyRequests());
    mvc
      .perform(
        post("/api/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                postIds.getFirst(),
                "reason",
                "SPAM",
                "details",
                "重复请求不消耗额度"
              )
            )
          )
      )
      .andExpect(status().isOk());
  }

  @Test
  void reviewerMustBeConfiguredRemainInCircleAndCannotSeeReporterIdentity()
    throws Exception {
    var contribution = posts
      .contribute(storyId, owner.id, "圈主写下的补充", List.of())
      .contributions()
      .getFirst();
    var notification = posts.comment(storyId, member.id, "一条待审核评论");
    long commentId = notification.comments().getFirst().id();
    var reportResult = mvc
      .perform(
        post("/api/reports")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "COMMENT",
                "targetId",
                commentId,
                "reason",
                "HARASSMENT",
                "details",
                "请核实"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn();
    long reportId = json
      .readTree(reportResult.getResponse().getContentAsString())
      .get("id")
      .asLong();

    assertThat(moderators.permits(reviewer.id)).isFalse();
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isForbidden());

    moderators.setReviewerIds(reviewer.id + "," + owner.id + "," + outsider.id);
    mvc
      .perform(
        get("/api/moderation/capabilities").with(user(principal(reviewer)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.canReview").value(true));
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1))
      .andExpect(jsonPath("$.items[0].body").value("一条待审核评论"))
      .andExpect(jsonPath("$.items[0].report.reporterId").doesNotExist());

    mvc
      .perform(get("/api/moderation/reports").with(user(principal(outsider))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));

    // 评论作者可见也不能绕过被屏蔽的主记录作者。
    mvc
      .perform(
        post("/api/blocks/" + owner.id)
          .with(user(principal(reviewer)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
    decide(reviewer, reportId, "HIDE", 0L).andExpect(status().isNotFound());
    mvc
      .perform(
        delete("/api/blocks/" + owner.id)
          .with(user(principal(reviewer)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    decide(outsider, reportId, "HIDE", 0L).andExpect(status().isNotFound());
    decide(reviewer, reportId, "HIDE", 1L).andExpect(status().isConflict());

    String hide = json.writeValueAsString(
      Map.of("action", "HIDE", "note", "确认违反圈内约定", "targetRevision", 0)
    );
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(hide)
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(hide)
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(reviewer)))
          .with(csrf())
          .contentType("application/json")
          .content(hide)
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.status").value("ACTIONED"));
    decide(reviewer, reportId, "DISMISS", null).andExpect(
      status().isConflict()
    );

    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.comments.length()").value(0));
    mvc
      .perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(0));
    assertThat(contribution.id()).isPositive();
  }

  @Test
  void hidingContributionAlsoHidesItsPhotoAndRemovesItsNotification()
    throws Exception {
    var detail = posts.contribute(
      storyId,
      member.id,
      "需要审核的补充",
      List.of()
    );
    var contribution = detail.contributions().getFirst();
    var image = media(contribution.id());
    assertThat(mediaService.readable(image.id, reviewer.id).id).isEqualTo(
      image.id
    );
    var reportResult = mvc
      .perform(
        post("/api/reports")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "CONTRIBUTION",
                "targetId",
                contribution.id(),
                "reason",
                "PRIVACY",
                "details",
                "请核实补充中的个人信息"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn();
    long reportId = json
      .readTree(reportResult.getResponse().getContentAsString())
      .get("id")
      .asLong();
    moderators.setReviewerIds(String.valueOf(reviewer.id));
    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].images[0].id").value(image.id));
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(reviewer)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "action",
                "HIDE",
                "note",
                "确认包含未经同意的隐私信息",
                "targetRevision",
                contribution.revision()
              )
            )
          )
      )
      .andExpect(status().isOk());

    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.contributions.length()").value(0));
    mvc
      .perform(get("/api/media/" + image.id).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/circles/" + circleId + "/photos").with(user(principal(owner)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
    mvc
      .perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(0));
  }

  @Test
  void hidingPostBlocksAuthorMembersAndAllAttachedMedia() throws Exception {
    var asset = new MediaAsset();
    asset.id = "safety-main-image";
    asset.ownerId = owner.id;
    asset.postId = storyId;
    asset.storageKey = "safety-main-image.jpg";
    asset.contentType = "image/jpeg";
    asset.fileSize = 1L;
    asset.width = 1;
    asset.height = 1;
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    media.insert(asset);
    var child = posts
      .comment(storyId, member.id, "主记录隐藏时不应展示这段正文")
      .comments()
      .getFirst();
    long childReportId = report(owner, "COMMENT", child.id());
    var reportResult = mvc
      .perform(
        post("/api/reports")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                "POST",
                "targetId",
                storyId,
                "reason",
                "PRIVACY",
                "details",
                "主记录需要审核"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn();
    long reportId = json
      .readTree(reportResult.getResponse().getContentAsString())
      .get("id")
      .asLong();
    moderators.setReviewerIds(String.valueOf(reviewer.id));
    mvc
      .perform(
        post("/api/moderation/reports/" + reportId + "/decision")
          .with(user(principal(reviewer)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "action",
                "HIDE",
                "note",
                "确认需要隐藏",
                "targetRevision",
                0
              )
            )
          )
      )
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/posts/" + storyId).with(user(principal(member))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + asset.id).with(user(principal(owner))))
      .andExpect(status().isNotFound());

    mvc
      .perform(get("/api/moderation/reports").with(user(principal(reviewer))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].report.id").value(childReportId))
      .andExpect(jsonPath("$.items[0].sourceAvailable").value(false))
      .andExpect(jsonPath("$.items[0].images.length()").value(0));
    decide(reviewer, childReportId, "HIDE", 0L).andExpect(
      status().isConflict()
    );
    decide(reviewer, childReportId, "DISMISS", null)
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.status").value("DISMISSED"));

    posts.delete(storyId, owner.id);
    assertThat(
      reports.selectCount(new QueryWrapper<ContentReport>())
    ).isEqualTo(2);
  }

  @Test
  void blockedNotificationsDoNotDisplaceVisibleEntriesBeforeLimit()
    throws Exception {
    posts.comment(storyId, reviewer.id, "较早但仍可见的回应");
    var later = posts
      .comment(storyId, member.id, "这些回应会被屏蔽")
      .comments()
      .getLast();
    // 模拟超过通知展示上限的后续活动，不占用项目主库。
    for (int index = 0; index < 80; index++) {
      var notification = new NotificationEntry();
      notification.userId = owner.id;
      notification.actorId = member.id;
      notification.postId = storyId;
      notification.kind = "COMMENT";
      notification.activityId = later.id();
      notification.body = later.body();
      notification.createdAt = later.createdAt();
      notifications.insert(notification);
    }
    mvc
      .perform(
        post("/api/blocks/" + member.id)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(1))
      .andExpect(jsonPath("$[0].body").value("较早但仍可见的回应"));
  }

  private long report(AppUser reporter, String targetType, Long targetId)
    throws Exception {
    var result = mvc
      .perform(
        post("/api/reports")
          .with(user(principal(reporter)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of(
                "targetType",
                targetType,
                "targetId",
                targetId,
                "reason",
                "OTHER"
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andReturn();
    return json
      .readTree(result.getResponse().getContentAsString())
      .get("id")
      .asLong();
  }

  private org.springframework.test.web.servlet.ResultActions decide(
    AppUser reviewer,
    Long reportId,
    String action,
    Long revision
  ) throws Exception {
    var data = new java.util.HashMap<String, Object>();
    data.put("action", action);
    data.put("note", "测试审核处理");
    if (revision != null) data.put("targetRevision", revision);
    return mvc.perform(
      post("/api/moderation/reports/" + reportId + "/decision")
        .with(user(principal(reviewer)))
        .with(csrf())
        .contentType("application/json")
        .content(json.writeValueAsString(data))
    );
  }

  private MediaAsset media(Long contributionId) {
    var asset = new MediaAsset();
    asset.id = "safety-image-" + contributionId;
    asset.ownerId = member.id;
    asset.postId = storyId;
    asset.contributionId = contributionId;
    asset.storageKey = "safety-image.jpg";
    asset.contentType = "image/jpeg";
    asset.fileSize = 1L;
    asset.width = 1;
    asset.height = 1;
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    media.insert(asset);
    return asset;
  }

  private AppUser account(String username) {
    var user = new AppUser();
    user.username = username;
    user.displayName = username;
    user.passwordHash = passwords.encode("Testing2026!");
    user.bio = "";
    user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, user.passwordHash);
  }
}
