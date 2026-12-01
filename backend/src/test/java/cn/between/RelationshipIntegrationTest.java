package cn.between;

import static cn.between.relationship.RelationshipContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.relationship.RelationshipService;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.List;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class RelationshipIntegrationTest {
  @Autowired RelationshipService relationships;
  @Autowired RelationshipArchiveMapper archives;
  @Autowired RelationshipEntryMapper entries;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;
  @Autowired ContributionMapper contributions;
  @Autowired CommentEntryMapper comments;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, friend, third, stranger;
  Long circleId;
  final LocalDate met = LocalDate.of(2016, 9, 1);

  @BeforeEach void setup() {
    owner = account("档案主人"); friend = account("朋友小林"); third = account("另一位朋友"); stranger = account("陌生人");
    circleId = circles.create(owner.id, "关系档案验收圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER"); circles.addMember(circleId, third.id, "MEMBER");
  }
  AppUser account(String name) {
    var u = new AppUser(); u.username = "relationship_" + System.nanoTime(); u.displayName = name;
    u.passwordHash = "test-hash"; u.avatarColor = "sage"; u.bio = ""; u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  ArchiveInput input(Long userId, String visibility, long revision) {
    return new ArchiveInput("我的私人称呼", userId, met, "老教室", visibility, revision);
  }
  EntryInput experience(String title, String visibility, Long postId, long revision) {
    return new EntryInput("EXPERIENCE", "", title, "只有我们记得的细节", met, "河边", postId, visibility, revision);
  }
  EntryInput preference(String visibility) { return new EntryInput("PREFERENCE", "食物", "桂花拿铁", "少糖", null, "", null, visibility, 0L); }
  Long record(AppUser author, String title) {
    return posts.create(author.id, new PostInput("MEMORY", "CIRCLE", circleId, title, "一段正文", met, "", "河边", "", List.of())).id();
  }
  void notFound(Runnable action) { assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(HttpStatus.NOT_FOUND)); }

  @Test void manualArchivesArePrivateAndCanClearOptionalFields() {
    var a = relationships.create(owner.id, input(null, "PRIVATE", 0));
    assertThat(a.canShare()).isFalse(); assertThat(relationships.received(friend.id)).isEmpty();
    assertThat(relationships.list(friend.id, "", null, 30).items()).isEmpty();
    var changed = relationships.edit(owner.id, a.id(), new ArchiveInput("新的称呼", null, null, "", "PRIVATE", 0L));
    assertThat(changed.firstMetOn()).isNull(); assertThat(changed.firstMetPlace()).isEmpty();
    assertThat(changed.revision()).isEqualTo(1);
  }

  @Test void linkedArchivesStillDefaultToPrivateAndPeopleAreScoped() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    assertThat(a.canShare()).isTrue();
    assertThat(relationships.received(friend.id)).isEmpty();
    assertThat(relationships.people(owner.id)).extracting(Person::id).containsExactlyInAnyOrder(friend.id, third.id);
    assertThat(relationships.people(stranger.id)).isEmpty();
    assertThatThrownBy(() -> relationships.create(owner.id, input(stranger.id, "PRIVATE", 0))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> relationships.create(owner.id, input(owner.id, "PRIVATE", 0))).isInstanceOf(ApiException.class);
  }

  @Test void onlyExplicitlySharedFieldsAndEntriesReachFriendProjection() throws Exception {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    relationships.addEntry(owner.id, a.id(), experience("私人经历标题", "PRIVATE", null, 0));
    var e = relationships.addEntry(owner.id, a.id(), preference("FRIEND"));
    var shared = relationships.receivedDetail(friend.id, a.id());
    assertThat(shared.firstMetOn()).isNull(); assertThat(shared.firstMetPlace()).isEmpty();
    assertThat(shared.entries()).extracting(SharedEntry::id).containsExactly(e.id());
    mvc.perform(get("/api/relationship-archives/received/" + a.id()).with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.friendName").doesNotExist())
      .andExpect(jsonPath("$.friendUserId").doesNotExist()).andExpect(jsonPath("$.revision").doesNotExist())
      .andExpect(jsonPath("$.entries[0].revision").doesNotExist())
      .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("私人经历标题"))))
      .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("老教室"))));
    var current = relationships.get(owner.id, a.id());
    relationships.edit(owner.id, a.id(), input(friend.id, "FRIEND", current.revision()));
    assertThat(relationships.receivedDetail(friend.id, a.id()).firstMetOn()).isEqualTo(met);
    relationships.deleteEntry(owner.id, a.id(), e.id());
    current = relationships.get(owner.id, a.id()); relationships.edit(owner.id, a.id(), input(friend.id, "PRIVATE", current.revision()));
    assertThat(relationships.received(friend.id)).isEmpty(); notFound(() -> relationships.receivedDetail(friend.id, a.id()));
  }

  @Test void unauthorizedReadWriteAndEnumerationReturn404() throws Exception {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var e = relationships.addEntry(owner.id, a.id(), preference("PRIVATE"));
    String path = "/api/relationship-archives/" + a.id();
    for (var actor : List.of(friend, stranger)) {
      mvc.perform(get(path).with(user(principal(actor)))).andExpect(status().isNotFound());
      mvc.perform(get(path + "/records").with(user(principal(actor)))).andExpect(status().isNotFound());
      mvc.perform(get(path + "/memory-list").with(user(principal(actor)))).andExpect(status().isNotFound());
      mvc.perform(put(path).with(user(principal(actor))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input(friend.id, "PRIVATE", 1)))).andExpect(status().isNotFound());
      mvc.perform(delete(path).with(user(principal(actor))).with(csrf())).andExpect(status().isNotFound());
      mvc.perform(post(path + "/entries").with(user(principal(actor))).with(csrf()).contentType("application/json").content(json.writeValueAsString(preference("PRIVATE")))).andExpect(status().isNotFound());
      mvc.perform(put(path + "/entries/" + e.id()).with(user(principal(actor))).with(csrf()).contentType("application/json").content(json.writeValueAsString(preference("PRIVATE")))).andExpect(status().isNotFound());
      mvc.perform(delete(path + "/entries/" + e.id()).with(user(principal(actor))).with(csrf())).andExpect(status().isNotFound());
    }
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/relationship-archives").with(user(principal(owner))).contentType("application/json").content(json.writeValueAsString(input(null, "PRIVATE", 0)))).andExpect(status().isForbidden());
  }

  @Test void changingFriendRevokesAllSharesAndInvalidatesStaleEntryEditors() {
    var a = relationships.create(owner.id, input(friend.id, "FRIEND", 0));
    var e = relationships.addEntry(owner.id, a.id(), preference("FRIEND"));
    var changed = relationships.edit(owner.id, a.id(), input(third.id, "FRIEND", 1));
    assertThat(changed.meetingVisibility()).isEqualTo("PRIVATE");
    assertThat(changed.entries()).allMatch(row -> row.visibility().equals("PRIVATE") && row.revision() == 1);
    assertThat(relationships.received(friend.id)).isEmpty(); assertThat(relationships.received(third.id)).isEmpty();
    assertThatThrownBy(() -> relationships.editEntry(owner.id, a.id(), e.id(), preference("FRIEND")))
      .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.status).isEqualTo(HttpStatus.CONFLICT));
  }

  @Test void bothDirectionsOfBlockingRevokeSharingAndRecords() {
    var a = relationships.create(owner.id, input(friend.id, "FRIEND", 0));
    var p = record(owner, "双方讨论"); posts.comment(p, friend.id, "记得");
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).hasSize(1);
    blocks.add(friend.id, owner.id); assertThat(relationships.received(friend.id)).isEmpty();
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
    assertThat(relationships.get(owner.id, a.id()).canShare()).isFalse();
    blocks.remove(friend.id, owner.id); blocks.add(owner.id, friend.id);
    notFound(() -> relationships.receivedDetail(friend.id, a.id()));
    assertThat(relationships.people(owner.id)).extracting(Person::id).doesNotContain(friend.id);
  }

  @Test void leavingCircleRevokesFriendAccessWhileOwnerKeepsPersonalNotes() {
    var a = relationships.create(owner.id, input(friend.id, "FRIEND", 0));
    relationships.addEntry(owner.id, a.id(), preference("FRIEND"));
    circles.removeMember(circleId, friend.id, owner.id, "权限测试");
    assertThat(relationships.received(friend.id)).isEmpty(); notFound(() -> relationships.receivedDetail(friend.id, a.id()));
    assertThat(relationships.get(owner.id, a.id()).entries()).hasSize(1);
    assertThat(relationships.get(owner.id, a.id()).canShare()).isFalse();
    assertThatThrownBy(() -> relationships.addEntry(owner.id, a.id(), preference("FRIEND"))).isInstanceOf(ApiException.class);
  }

  @Test void commonRecordsRequireRealParticipationAndBothCurrentPermissions() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var own = record(owner, "我发表朋友评论"); posts.comment(own, friend.id, "评论");
    var theirs = record(friend, "朋友发表我补充"); posts.contribute(theirs, owner.id, "共同补充", List.of());
    var other = record(third, "第三人发表双方参与"); posts.comment(other, owner.id, "评论"); posts.contribute(other, friend.id, "补充", List.of());
    record(owner, "只有我参与"); record(third, "仅仅同圈");
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).extracting(SharedRecord::id).containsExactly(other, theirs, own);
    blocks.add(friend.id, third.id);
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).extracting(SharedRecord::id).containsExactly(theirs, own);
    circles.removeMember(circleId, friend.id, owner.id, "退圈测试");
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
  }

  @Test void hiddenOrDeletedPostsAndHiddenParticipationAreNotIndexed() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var p = record(owner, "隐藏评论不算参与"); posts.comment(p, friend.id, "讨论");
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("post_id", p).set("moderation_hidden", true));
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
    posts.contribute(p, friend.id, "一起补充", List.of());
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).hasSize(1);
    contributions.update(null, new UpdateWrapper<Contribution>().eq("post_id", p).set("deleted", true));
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("post_id", p).set("moderation_hidden", false));
    postRows.update(null, new UpdateWrapper<Post>().eq("id", p).set("moderation_hidden", true));
    assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
    postRows.update(null, new UpdateWrapper<Post>().eq("id", p).set("moderation_hidden", false));
    postRows.deleteById(p); assertThat(relationships.records(owner.id, a.id(), null, 30).items()).isEmpty();
  }

  @Test void linkedPostsAreReauthorizedOnEveryReadAndCannotBeSharedOutsideScope() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var personal = posts.create(owner.id, new PostInput("NOTE", "SELF", null, "私人记录", "正文", met, "", "", "", List.of())).id();
    relationships.addEntry(owner.id, a.id(), experience("私人关联", "PRIVATE", personal, 0));
    notFound(() -> relationships.addEntry(owner.id, a.id(), experience("不能分享", "FRIEND", personal, 0)));
    var p = record(owner, "圈内关联");
    relationships.addEntry(owner.id, a.id(), experience("分享经历", "FRIEND", p, 0));
    assertThat(relationships.receivedDetail(friend.id, a.id()).entries()).hasSize(1);
    postRows.update(null, new UpdateWrapper<Post>().eq("id", p).set("moderation_hidden", true));
    assertThat(relationships.get(owner.id, a.id()).entries()).filteredOn(e -> e.title().equals("分享经历")).allMatch(e -> e.postId() == null && e.postTitle() == null);
    assertThat(relationships.received(friend.id)).isEmpty();
    assertThat(relationships.memoryList(owner.id, a.id()).items()).noneMatch(e -> p.equals(e.postId()));
  }

  @Test void staleRevisionsAndCrossArchiveEntryUpdatesAreRejected() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var b = relationships.create(owner.id, input(null, "PRIVATE", 0));
    var e = relationships.addEntry(owner.id, a.id(), preference("PRIVATE"));
    assertThatThrownBy(() -> relationships.edit(owner.id, a.id(), input(friend.id, "PRIVATE", 0))).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.status).isEqualTo(HttpStatus.CONFLICT));
    relationships.editEntry(owner.id, a.id(), e.id(), preference("PRIVATE"));
    assertThatThrownBy(() -> relationships.editEntry(owner.id, a.id(), e.id(), preference("PRIVATE"))).isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.status).isEqualTo(HttpStatus.CONFLICT));
    notFound(() -> relationships.editEntry(owner.id, b.id(), e.id(), preference("PRIVATE")));
    notFound(() -> relationships.deleteEntry(owner.id, b.id(), e.id()));
  }

  @Test void paginationSearchAndRecordCursorsAreStableAndScoped() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var b = relationships.create(owner.id, input(null, "PRIVATE", 0));
    var c = relationships.create(owner.id, new ArchiveInput("特殊%朋友", null, null, "", "PRIVATE", 0L));
    var page = relationships.list(owner.id, "", null, 2);
    assertThat(page.items()).extracting(ArchiveSummary::id).containsExactly(c.id(), b.id());
    assertThat(relationships.list(owner.id, "", Long.valueOf(page.nextCursor()), 2).items()).extracting(ArchiveSummary::id).containsExactly(a.id());
    assertThat(relationships.list(owner.id, "%", null, 30).items()).extracting(ArchiveSummary::id).containsExactly(c.id());
    for (int i = 0; i < 3; i++) { var p = record(owner, "共同记录" + i); posts.comment(p, friend.id, "讨论"); }
    var first = relationships.records(owner.id, a.id(), null, 2);
    var last = relationships.records(owner.id, a.id(), Long.valueOf(first.nextCursor()), 2);
    assertThat(first.items()).hasSize(2); assertThat(last.items()).hasSize(1); assertThat(last.nextCursor()).isNull();
    assertThat(first.items()).doesNotContainAnyElementsOf(last.items());
  }

  @Test void memoryListCombinesDatedExperiencesAndDeduplicatesLinkedRecords() {
    var a = relationships.create(owner.id, input(friend.id, "PRIVATE", 0));
    var p = record(owner, "共同故事"); posts.comment(p, friend.id, "在场");
    relationships.addEntry(owner.id, a.id(), experience("再次想起", "PRIVATE", p, 0));
    relationships.addEntry(owner.id, a.id(), preference("PRIVATE"));
    var list = relationships.memoryList(owner.id, a.id());
    assertThat(list.items()).hasSize(2); assertThat(list.items()).extracting(MemoryItem::source).containsExactlyInAnyOrder("MEETING", "EXPERIENCE");
    assertThat(list.items()).filteredOn(e -> p.equals(e.postId())).hasSize(1);
    assertThat(list.hasMoreEntries()).isFalse();
  }

  @Test void archiveDeletionCascadesEntriesAndRevokesReceivedProjection() {
    var a = relationships.create(owner.id, input(friend.id, "FRIEND", 0));
    relationships.addEntry(owner.id, a.id(), preference("FRIEND")); relationships.delete(owner.id, a.id());
    assertThat(entries.selectCount(new QueryWrapper<RelationshipEntry>().eq("archive_id", a.id()))).isZero();
    assertThat(relationships.received(friend.id)).isEmpty(); notFound(() -> relationships.get(owner.id, a.id()));
  }

  @Test void invalidDatesVisibilityAndPaginationAreRejectedThroughHttp() throws Exception {
    var tomorrow = LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1);
    mvc.perform(post("/api/relationship-archives").with(user(principal(owner))).with(csrf()).contentType("application/json")
      .content(json.writeValueAsString(new ArchiveInput("朋友", null, tomorrow, "", "PRIVATE", 0L)))).andExpect(status().isBadRequest());
    mvc.perform(post("/api/relationship-archives").with(user(principal(owner))).with(csrf()).contentType("application/json")
      .content(json.writeValueAsString(new ArchiveInput(" " , null, null, "", "PUBLIC", 0L)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/relationship-archives?limit=51").with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/relationship-archives?cursor=-1").with(user(principal(owner)))).andExpect(status().isBadRequest());
    assertThatThrownBy(() -> relationships.create(owner.id, input(null, "FRIEND", 0))).isInstanceOf(ApiException.class);
  }

  @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentEditorsCannotOverwriteOneAnother() throws Exception {
    var a = relationships.create(owner.id, input(null, "PRIVATE", 0));
    try (var pool = Executors.newFixedThreadPool(2)) {
      var start = new CountDownLatch(1);
      Callable<Boolean> update = () -> { start.await(); try { relationships.edit(owner.id, a.id(), input(null, "PRIVATE", 0)); return true; } catch (ApiException e) { assertThat(e.status).isEqualTo(HttpStatus.CONFLICT); return false; } };
      var first = pool.submit(update); var second = pool.submit(update); start.countDown();
      assertThat(List.of(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS))).containsExactlyInAnyOrder(true, false);
      assertThat(relationships.get(owner.id, a.id()).revision()).isEqualTo(1);
    } finally { relationships.delete(owner.id, a.id()); }
  }
}
