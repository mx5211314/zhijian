package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.photopeople.PhotoPeopleContracts.*;
import cn.between.photopeople.PhotoPeopleService;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class PhotoPeopleIntegrationTest {

  @Autowired
  PhotoPeopleService people;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleMemberMapper members;

  @Autowired
  CircleMapper circleRows;

  @Autowired
  PostMapper posts;

  @Autowired
  MediaAssetMapper media;

  @Autowired
  ContributionMapper contributions;

  @Autowired
  PhotoPersonTagMapper tags;

  @Autowired
  BlockService blocks;

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  AppUser owner, friend, other, outsider;
  Long circleId;
  Post post;
  MediaAsset photo;

  @BeforeEach
  void setup() {
    owner = account("拍照的人");
    friend = account("小林");
    other = account("阿远");
    outsider = account("圈外朋友");
    circleId = circles.create(owner.id, "很多年以后", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    circles.addMember(circleId, other.id, "MEMBER");
    post = storyPost(circleId, owner, "CIRCLE", "海边合影");
    photo = photo(post, owner);
  }

  AppUser account(String name) {
    var user = new AppUser();
    user.username = "pep_" + UUID.randomUUID().toString().substring(0, 12);
    user.passwordHash = "test";
    user.displayName = name;
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  Post storyPost(Long circle, AppUser author, String visibility, String title) {
    var row = new Post();
    row.circleId = circle;
    row.authorId = author.id;
    row.visibility = visibility;
    row.kind = "MEMORY";
    row.title = title;
    row.body = "一起去海边";
    row.timeLabel = row.location = row.linkUrl = "";
    row.revision = 0L;
    row.deleted = row.moderationHidden = false;
    row.createdAt = row.updatedAt = LocalDateTime.now(Clock.systemUTC());
    posts.insert(row);
    return row;
  }

  MediaAsset photo(Post story, AppUser author) {
    var row = new MediaAsset();
    row.id = UUID.randomUUID().toString();
    row.ownerId = author.id;
    row.postId = story == null ? null : story.id;
    row.storageKey = row.id + ".png";
    row.contentType = "image/png";
    row.width = 800;
    row.height = 600;
    row.fileSize = 100L;
    row.caption = "原照片说明";
    row.sortIndex = 0;
    row.createdAt = LocalDateTime.now(Clock.systemUTC());
    media.insert(row);
    return row;
  }

  AddTag member(AppUser person) {
    return new AddTag(2500, 6800, person.id, null);
  }

  AddTag named(String name) {
    return new AddTag(10000, 0, null, name);
  }

  MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, "", 0L);
  }

  void expect(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.status).isEqualTo(status)
    );
  }

  long tagged(AppUser person) {
    return people.add(photo.id, owner.id, member(person)).tags().getLast().id();
  }

  cn.between.common.Views.CirclePhotoPage find(
    Long person,
    String name,
    boolean pending,
    String cursor
  ) {
    return people.photos(
      circleId,
      friend.id,
      person,
      name,
      pending,
      null,
      null,
      cursor
    );
  }

  @Test
  void addsManualPositionsAndRequiresOnlyTheTaggedPersonToConfirm() {
    var result = people.add(photo.id, owner.id, member(friend));
    var tag = result.tags().getFirst();
    assertThat(tag.state()).isEqualTo("PENDING");
    assertThat(tag.x()).isEqualTo(2500);
    assertThat(tag.y()).isEqualTo(6800);
    assertThat(tag.canConfirm()).isFalse();
    expect(
      () -> people.confirm(photo.id, tag.id(), owner.id),
      HttpStatus.FORBIDDEN
    );
    expect(
      () -> people.confirm(photo.id, tag.id(), other.id),
      HttpStatus.FORBIDDEN
    );
    assertThat(
      people.get(photo.id, friend.id).tags().getFirst().canConfirm()
    ).isTrue();
    assertThat(
      people.confirm(photo.id, tag.id(), friend.id).tags().getFirst().state()
    ).isEqualTo("CONFIRMED");
    assertThat(people.confirm(photo.id, tag.id(), friend.id).tags()).hasSize(1);
  }

  @Test
  void selfTagsAreConfirmedAndFreeNamesDoNotPretendToBeAccounts() {
    people.add(photo.id, owner.id, member(owner));
    var result = people.add(photo.id, friend.id, named(" 小姨 "));
    assertThat(result.tags())
      .extracting(Tag::state)
      .containsExactly("CONFIRMED", "NAMED");
    var named = result.tags().getLast();
    assertThat(named.name()).isEqualTo("小姨");
    assertThat(named.userId()).isNull();
    expect(
      () -> people.confirm(photo.id, named.id(), friend.id),
      HttpStatus.FORBIDDEN
    );
    assertThat(people.people(circleId, friend.id))
      .extracting(Person::name)
      .containsExactlyInAnyOrder(owner.displayName, "小姨");
  }

  @Test
  void selfCreatorAndUploaderCanRemoveButUnrelatedMembersCannot() {
    long id = tagged(friend);
    expect(() -> people.remove(photo.id, id, other.id), HttpStatus.FORBIDDEN);
    assertThat(people.remove(photo.id, id, friend.id).tags()).isEmpty();
    var own = people
      .add(photo.id, other.id, named("路过的小伙伴"))
      .tags()
      .getFirst();
    people.remove(photo.id, own.id(), owner.id);
    var created = people
      .add(photo.id, friend.id, named("阿姨"))
      .tags()
      .getFirst();
    assertThat(
      people.remove(photo.id, created.id(), friend.id).tags()
    ).isEmpty();
  }

  @Test
  void rejectsOutsidersOtherCirclePeopleAndCrossPhotoTagIds() {
    long id = tagged(friend);
    expect(() -> people.get(photo.id, outsider.id), HttpStatus.NOT_FOUND);
    expect(
      () -> people.add(photo.id, outsider.id, member(friend)),
      HttpStatus.NOT_FOUND
    );
    expect(
      () -> people.add(photo.id, owner.id, member(outsider)),
      HttpStatus.NOT_FOUND
    );
    expect(
      () ->
        people.photos(
          circleId,
          outsider.id,
          friend.id,
          null,
          false,
          null,
          null,
          null
        ),
      HttpStatus.NOT_FOUND
    );
    expect(() -> people.people(circleId, outsider.id), HttpStatus.NOT_FOUND);
    var second = photo(post, owner);
    expect(
      () -> people.confirm(second.id, id, friend.id),
      HttpStatus.NOT_FOUND
    );
    expect(() -> people.remove(second.id, id, owner.id), HttpStatus.NOT_FOUND);
  }

  @Test
  void validatesCoordinatesIdentityNamesDuplicatesAndPerPhotoLimit() {
    expect(
      () -> people.add(photo.id, owner.id, new AddTag(-1, 0, friend.id, null)),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () ->
        people.add(photo.id, owner.id, new AddTag(0, 10001, friend.id, null)),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> people.add(photo.id, owner.id, new AddTag(0, 0, friend.id, "小林")),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> people.add(photo.id, owner.id, named("  ")),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> people.add(photo.id, owner.id, named("啊".repeat(61))),
      HttpStatus.BAD_REQUEST
    );
    tagged(friend);
    expect(
      () -> people.add(photo.id, owner.id, member(friend)),
      HttpStatus.BAD_REQUEST
    );
    people.add(photo.id, owner.id, named("小姨"));
    expect(
      () -> people.add(photo.id, owner.id, named(" 小姨 ")),
      HttpStatus.BAD_REQUEST
    );
    for (int i = 0; i < 48; i++) people.add(
      photo.id,
      owner.id,
      named("朋友" + i)
    );
    expect(
      () -> people.add(photo.id, owner.id, named("第51位")),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void keepsOriginalCaptionAndUsesVersionedGroupStoryPermissions() {
    expect(
      () -> people.story(photo.id, friend.id, new UpdateStory("改动", 0L)),
      HttpStatus.FORBIDDEN
    );
    var result = people.story(
      photo.id,
      owner.id,
      new UpdateStory(" 左边是发小，右边是新朋友。\n那天风很大。 ", 0L)
    );
    assertThat(result.story()).isEqualTo(
      "左边是发小，右边是新朋友。\n那天风很大。"
    );
    assertThat(result.revision()).isEqualTo(1);
    expect(
      () -> people.story(photo.id, owner.id, new UpdateStory("旧窗口", 0L)),
      HttpStatus.CONFLICT
    );
    expect(
      () ->
        people.story(
          photo.id,
          owner.id,
          new UpdateStory("啊".repeat(2001), 1L)
        ),
      HttpStatus.BAD_REQUEST
    );
    assertThat(media.selectById(photo.id).caption).isEqualTo("原照片说明");
    assertThat(
      people.story(photo.id, owner.id, new UpdateStory("", 1L)).story()
    ).isEmpty();
  }

  @Test
  void includesContributionPhotosAndAllowsUploaderOrStoryAuthorToEditStory() {
    var c = new Contribution();
    c.postId = post.id;
    c.authorId = friend.id;
    c.body = "另一个角度";
    c.revision = 0L;
    c.deleted = c.moderationHidden = false;
    c.createdAt = LocalDateTime.now(Clock.systemUTC());
    contributions.insert(c);
    var added = photo(post, friend);
    added.contributionId = c.id;
    media.updateById(added);
    people.add(added.id, owner.id, member(friend));
    assertThat(find(friend.id, null, true, null).items())
      .extracting(cn.between.common.Views.CirclePhoto::id)
      .containsExactly(added.id);
    people.story(added.id, friend.id, new UpdateStory("补图的人记得", 0L));
    assertThat(
      people
        .story(added.id, owner.id, new UpdateStory("大家的回忆", 1L))
        .revision()
    ).isEqualTo(2);
    contributions.update(
      null,
      new UpdateWrapper<Contribution>()
        .eq("id", c.id)
        .set("moderation_hidden", true)
    );
    expect(() -> people.get(added.id, friend.id), HttpStatus.NOT_FOUND);
    assertThat(find(friend.id, null, true, null).items()).isEmpty();
  }

  @Test
  void pendingInboxAndPersonSearchSharePermissionsAndDoNotLeakProfiles()
    throws Exception {
    long id = tagged(friend);
    people.add(photo.id, owner.id, named("小姨"));
    assertThat(find(friend.id, null, true, null).items()).hasSize(1);
    assertThat(find(null, "小姨", false, null).items()).hasSize(1);
    mvc
      .perform(
        get("/api/photos/" + photo.id + "/people").with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "no-store"))
      .andExpect(jsonPath("$.tags[0].name").value(friend.displayName))
      .andExpect(jsonPath("$.members[0].username").doesNotExist())
      .andExpect(jsonPath("$.tags[0].creatorId").doesNotExist());
    people.confirm(photo.id, id, friend.id);
    assertThat(find(null, null, true, null).items()).isEmpty();
    assertThat(find(friend.id, null, false, null).items()).hasSize(1);
  }

  @Test
  void filtersBeforePagingAndBindsCursorToViewerCircleAndFilters() {
    for (int i = 0; i < 27; i++) {
      var p = photo(post, owner);
      people.add(p.id, owner.id, member(friend));
    }
    var first = find(friend.id, null, false, null);
    assertThat(first.items()).hasSize(24);
    assertThat(first.nextCursor()).isNotBlank();
    var next = find(friend.id, null, false, first.nextCursor());
    assertThat(next.items()).hasSize(3);
    assertThat(next.nextCursor()).isNull();
    assertThat(next.items())
      .extracting(cn.between.common.Views.CirclePhoto::id)
      .doesNotContainAnyElementsOf(
        first
          .items()
          .stream()
          .map(cn.between.common.Views.CirclePhoto::id)
          .toList()
      );
    expect(
      () -> find(friend.id, null, true, first.nextCursor()),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () ->
        people.photos(
          circleId,
          owner.id,
          friend.id,
          null,
          false,
          null,
          null,
          first.nextCursor()
        ),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () ->
        people.photos(
          circleId,
          friend.id,
          friend.id,
          null,
          false,
          "2018-08",
          null,
          first.nextCursor()
        ),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> find(friend.id, null, false, "invalid"),
      HttpStatus.BAD_REQUEST
    );
  }

  @Test
  void combinesLiteralTitleDateAndPersonWithoutCrossingCircle() {
    tagged(friend);
    post.title = "合影_100%";
    post.occurredOn = LocalDate.of(2018, 8, 16);
    posts.updateById(post);
    assertThat(
      people
        .photos(
          circleId,
          friend.id,
          friend.id,
          null,
          false,
          "2018-08",
          "_100%",
          null
        )
        .items()
    ).hasSize(1);
    assertThat(
      people
        .photos(
          circleId,
          friend.id,
          friend.id,
          null,
          false,
          "undated",
          null,
          null
        )
        .items()
    ).isEmpty();
    assertThat(
      people
        .photos(
          circleId,
          friend.id,
          friend.id,
          null,
          false,
          "2018-09",
          null,
          null
        )
        .items()
    ).isEmpty();
    var elsewhere = circles.create(owner.id, "另一圈", "", "forest").id();
    circles.addMember(elsewhere, friend.id, "MEMBER");
    var another = photo(storyPost(elsewhere, owner, "CIRCLE", "合影"), owner);
    people.add(another.id, owner.id, member(friend));
    assertThat(find(friend.id, null, false, null).items()).hasSize(1);
    expect(
      () ->
        people.photos(
          circleId,
          friend.id,
          friend.id,
          null,
          false,
          "2018-99",
          null,
          null
        ),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> find(friend.id, "也传称呼", false, null),
      HttpStatus.BAD_REQUEST
    );
    expect(() -> find(null, null, false, null), HttpStatus.BAD_REQUEST);
  }

  @Test
  void blockedTaggersAndTaggedPeopleDisappearButSelfCanRemove() {
    var id = people
      .add(photo.id, other.id, member(friend))
      .tags()
      .getFirst()
      .id();
    blocks.add(friend.id, other.id);
    assertThat(people.get(photo.id, friend.id).tags()).hasSize(1);
    assertThat(people.remove(photo.id, id, friend.id).tags()).isEmpty();
    people.add(photo.id, owner.id, member(other));
    people.add(photo.id, other.id, named("屏蔽人的称呼"));
    assertThat(people.get(photo.id, friend.id).tags()).isEmpty();
    assertThat(people.people(circleId, friend.id)).isEmpty();
    expect(() -> find(other.id, null, false, null), HttpStatus.NOT_FOUND);
    expect(
      () -> people.add(photo.id, friend.id, member(other)),
      HttpStatus.NOT_FOUND
    );
    blocks.add(friend.id, owner.id);
    expect(() -> people.get(photo.id, friend.id), HttpStatus.NOT_FOUND);
    assertThat(find(null, "屏蔽人的称呼", false, null).items()).isEmpty();
  }

  @Test
  void leftMembershipCascadesTagAndRejoiningDoesNotRestoreIt() {
    long id = tagged(friend);
    members.delete(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", friend.id)
    );
    assertThat(tags.selectById(id)).isNull();
    expect(() -> people.get(photo.id, friend.id), HttpStatus.NOT_FOUND);
    circles.addMember(circleId, friend.id, "MEMBER");
    assertThat(people.get(photo.id, friend.id).tags()).isEmpty();
    assertThat(people.people(circleId, friend.id)).isEmpty();
  }

  @Test
  void archivedCircleAllowsOnlySelfRemovalAndReading() {
    long id = tagged(friend);
    circleRows.update(
      null,
      new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED")
    );
    var result = people.get(photo.id, friend.id);
    assertThat(result.canAdd()).isFalse();
    assertThat(result.canEditStory()).isFalse();
    assertThat(result.tags().getFirst().canRemove()).isTrue();
    assertThat(result.tags().getFirst().canConfirm()).isFalse();
    expect(
      () -> people.confirm(photo.id, id, friend.id),
      HttpStatus.BAD_REQUEST
    );
    expect(
      () -> people.add(photo.id, owner.id, named("新增")),
      HttpStatus.BAD_REQUEST
    );
    expect(() -> people.remove(photo.id, id, owner.id), HttpStatus.BAD_REQUEST);
    assertThat(people.remove(photo.id, id, friend.id).tags()).isEmpty();
  }

  @Test
  void hiddenDeletedDetachedPrivateAndPendingPhotosCannotExposePeople() {
    tagged(friend);
    people.story(photo.id, owner.id, new UpdateStory("照片里的秘密", 0L));
    posts.update(
      null,
      new UpdateWrapper<Post>().eq("id", post.id).set("moderation_hidden", true)
    );
    expect(() -> people.get(photo.id, friend.id), HttpStatus.NOT_FOUND);
    assertThat(find(friend.id, null, false, null).items()).isEmpty();
    posts.update(
      null,
      new UpdateWrapper<Post>()
        .eq("id", post.id)
        .set("moderation_hidden", false)
    );
    var pending = photo(null, owner);
    expect(() -> people.get(pending.id, owner.id), HttpStatus.NOT_FOUND);
    var privatePhoto = photo(
      storyPost(null, owner, "SELF", "自己的照片"),
      owner
    );
    expect(() -> people.get(privatePhoto.id, owner.id), HttpStatus.NOT_FOUND);
    media.update(
      null,
      new UpdateWrapper<MediaAsset>().eq("id", photo.id).set("post_id", null)
    );
    expect(() -> people.get(photo.id, owner.id), HttpStatus.NOT_FOUND);
    assertThat(people.people(circleId, owner.id)).isEmpty();
    media.update(
      null,
      new UpdateWrapper<MediaAsset>().eq("id", photo.id).set("post_id", post.id)
    );
    posts.deleteById(post.id);
    expect(() -> people.get(photo.id, owner.id), HttpStatus.NOT_FOUND);
    assertThat(find(friend.id, null, false, null).items()).isEmpty();
  }

  @Test
  void reattachedMediaDoesNotCarryOldPeopleOrStoryToAnotherPost() {
    tagged(friend);
    people.add(photo.id, owner.id, named("只属于旧故事的称呼"));
    people.story(photo.id, owner.id, new UpdateStory("旧故事中的关系", 0L));
    var next = storyPost(circleId, owner, "CIRCLE", "另一个故事");
    media.update(
      null,
      new UpdateWrapper<MediaAsset>().eq("id", photo.id).set("post_id", next.id)
    );
    var result = people.get(photo.id, friend.id);
    assertThat(result.tags()).isEmpty();
    assertThat(result.story()).isEmpty();
    assertThat(result.revision()).isZero();
    assertThat(people.people(circleId, friend.id)).isEmpty();
    assertThat(find(friend.id, null, false, null).items()).isEmpty();
    assertThat(people.add(photo.id, owner.id, member(friend)).tags()).hasSize(
      1
    );
    assertThat(
      people
        .story(photo.id, owner.id, new UpdateStory("新故事中的关系", 0L))
        .story()
    ).isEqualTo("新故事中的关系");
  }

  @Test
  void endpointsValidateCsrfIdentityAndBodyAndCompleteTheWorkflow()
    throws Exception {
    String path = "/api/photos/" + photo.id + "/people";
    mvc
      .perform(
        post(path)
          .with(user(principal(owner)))
          .contentType("application/json")
          .content(json.writeValueAsString(member(friend)))
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        post(path)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"x\":10001,\"y\":10,\"userId\":" + friend.id + "}")
      )
      .andExpect(status().isBadRequest());
    var response = mvc
      .perform(
        post(path)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(json.writeValueAsString(member(friend)))
      )
      .andExpect(status().isOk())
      .andReturn();
    long id = json
      .readTree(response.getResponse().getContentAsByteArray())
      .get("tags")
      .get(0)
      .get("id")
      .asLong();
    mvc
      .perform(
        get("/api/circles/" + circleId + "/people-photos")
          .param("pendingMine", "true")
          .with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1));
    mvc
      .perform(
        post(path + "/" + id + "/confirm")
          .with(user(principal(friend)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.tags[0].state").value("CONFIRMED"));
    mvc
      .perform(
        put("/api/photos/" + photo.id + "/group-story")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"story\":\"从左到右是老朋友们\",\"revision\":0}")
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        delete(path + "/" + id)
          .with(user(principal(friend)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.tags.length()").value(0));
  }
}
