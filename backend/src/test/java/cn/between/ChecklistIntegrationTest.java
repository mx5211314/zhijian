package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.checklist.*;
import cn.between.checklist.ChecklistContracts.*;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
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
class ChecklistIntegrationTest {
  @Autowired ChecklistService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMapper circleRows;
  @Autowired ChecklistItemMapper itemRows;
  @Autowired PostMapper postRows;
  @Autowired MediaAssetMapper mediaRows;
  @Autowired MediaService media;
  @Autowired PostService posts;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, friend, other, admin, outsider;
  Long circleId;

  @BeforeEach void setup() {
    owner = account("圈主"); friend = account("圈友"); other = account("另一位圈友"); admin = account("管理员"); outsider = account("圈外");
    circleId = circles.create(owner.id, "共同清单测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER"); circles.addMember(circleId, other.id, "MEMBER"); circles.addMember(circleId, admin.id, "ADMIN");
  }
  AppUser account(String name) {
    var user = new AppUser(); user.username = "cl_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    user.displayName = name; user.passwordHash = "test"; user.avatarColor = "sage"; user.bio = ""; user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(user); return user;
  }
  MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  void expect(Runnable action, HttpStatus status) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status));
  }
  ListView list(AppUser author) { return service.create(circleId, author.id, new CreateList("想一起去的地方", "说过就记下来", "WISH", UUID.randomUUID().toString())); }
  ItemView item(ListView list, AppUser author) {
    return service.add(circleId, list.id(), author.id, new CreateItem("去海边看日出", "带上相机", LocalDate.of(2026, 12, 1), UUID.randomUUID().toString()));
  }
  ItemView done(ListView list, AppUser author) {
    var item = item(list, author); return service.complete(circleId, list.id(), item.id(), author.id, new Completion(true, item.revision()));
  }
  MemoryInput memory(ItemView item, List<String> images) {
    return new MemoryInput(item.revision(), "一起看到日出", "终于做到了，值得记住。", LocalDate.of(2026, 11, 26), "海边", images, Map.of());
  }
  String pendingImage(AppUser owner) {
    var image = new MediaAsset(); image.id = UUID.randomUUID().toString(); image.ownerId = owner.id; image.storageKey = image.id + ".png";
    image.contentType = "image/png"; image.fileSize = 10L; image.width = 10; image.height = 10; image.createdAt = LocalDateTime.now(Clock.systemUTC());
    mediaRows.insert(image); return image.id;
  }

  @Test void createsWishAndPreparationListsIdempotentlyAndRejectsReusedKey() {
    var input = new CreateList("  周末露营  ", "  各带一点  ", "PREPARATION", UUID.randomUUID().toString());
    var first = service.create(circleId, friend.id, input); var retry = service.create(circleId, friend.id, input);
    assertThat(first.id()).isEqualTo(retry.id()); assertThat(first.title()).isEqualTo("周末露营"); assertThat(first.description()).isEqualTo("各带一点");
    expect(() -> service.create(circleId, friend.id, new CreateList("别的清单", "", "WISH", input.requestKey())), HttpStatus.CONFLICT);
    assertThat(service.lists(circleId, friend.id, "PREPARATION", null).items()).hasSize(1);
    assertThat(service.lists(circleId, friend.id, "WISH", null).items()).isEmpty();
  }
  @Test void createsItemsIdempotentlyAndRejectsInvalidDateOrWhitespace() {
    var list = list(owner); var input = new CreateItem("帐篷", "两人用", LocalDate.of(2100, 12, 31), UUID.randomUUID().toString());
    var first = service.add(circleId, list.id(), friend.id, input);
    assertThat(service.add(circleId, list.id(), friend.id, input).id()).isEqualTo(first.id());
    expect(() -> service.add(circleId, list.id(), friend.id, new CreateItem("水杯", "", null, input.requestKey())), HttpStatus.CONFLICT);
    expect(() -> service.add(circleId, list.id(), friend.id, new CreateItem(" ", "", null, UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    expect(() -> service.add(circleId, list.id(), friend.id, new CreateItem("过远日期", "", LocalDate.of(2101, 1, 1), UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    expect(() -> service.lists(circleId, owner.id, "unknown", null), HttpStatus.BAD_REQUEST);
    expect(() -> service.detail(circleId, list.id(), owner.id, "unknown", null), HttpStatus.BAD_REQUEST);
    expect(() -> service.detail(circleId, list.id(), owner.id, "all", -1L), HttpStatus.BAD_REQUEST);
  }
  @Test void claimIsExclusiveVersionedAndOnlySelfOrManagerMayRelease() {
    var list = list(friend); var item = item(list, friend);
    var claimed = service.claim(circleId, list.id(), item.id(), other.id, new Claim(true, 0L));
    assertThat(claimed.assignedToMe()).isTrue(); assertThat(claimed.assignee().id()).isEqualTo(other.id);
    expect(() -> service.claim(circleId, list.id(), item.id(), owner.id, new Claim(true, 0L)), HttpStatus.CONFLICT);
    expect(() -> service.claim(circleId, list.id(), item.id(), owner.id, new Claim(true, claimed.revision())), HttpStatus.CONFLICT);
    var strangerMember = account("普通成员"); circles.addMember(circleId, strangerMember.id, "MEMBER");
    expect(() -> service.claim(circleId, list.id(), item.id(), strangerMember.id, new Claim(false, claimed.revision())), HttpStatus.FORBIDDEN);
    var released = service.claim(circleId, list.id(), item.id(), friend.id, new Claim(false, claimed.revision()));
    assertThat(released.claimed()).isFalse(); assertThat(released.assignee()).isNull();
  }
  @Test void completionAndReopeningPreserveAssignmentAndPermission() {
    var list = list(owner); var item = item(list, owner);
    var claimed = service.claim(circleId, list.id(), item.id(), friend.id, new Claim(true, item.revision()));
    expect(() -> service.complete(circleId, list.id(), item.id(), other.id, new Completion(true, claimed.revision())), HttpStatus.FORBIDDEN);
    var done = service.complete(circleId, list.id(), item.id(), friend.id, new Completion(true, claimed.revision()));
    assertThat(done.status()).isEqualTo("DONE"); assertThat(done.completedAt()).isNotNull(); assertThat(done.canWriteMemory()).isTrue();
    expect(() -> service.claim(circleId, list.id(), item.id(), friend.id, new Claim(false, done.revision())), HttpStatus.BAD_REQUEST);
    var reopened = service.complete(circleId, list.id(), item.id(), friend.id, new Completion(false, done.revision()));
    assertThat(reopened.status()).isEqualTo("OPEN"); assertThat(reopened.completedAt()).isNull(); assertThat(reopened.assignedToMe()).isTrue();
    expect(() -> service.complete(circleId, list.id(), item.id(), friend.id, new Completion(true, done.revision())), HttpStatus.CONFLICT);
  }
  @Test void editsRequireOwnershipOrManagementAndRevisionAndCanClearDeadline() {
    var list = list(friend); var item = item(list, friend);
    expect(() -> service.edit(circleId, list.id(), other.id, new EditList("变更", "", "WISH", 0L)), HttpStatus.FORBIDDEN);
    expect(() -> service.editItem(circleId, list.id(), item.id(), other.id, new EditItem("变更", "", null, 0L)), HttpStatus.FORBIDDEN);
    var changed = service.editItem(circleId, list.id(), item.id(), admin.id, new EditItem("改为湖边", "准备野餐", null, 0L));
    assertThat(changed.dueOn()).isNull(); assertThat(changed.title()).isEqualTo("改为湖边");
    expect(() -> service.editItem(circleId, list.id(), item.id(), friend.id, new EditItem("旧编辑", "", null, 0L)), HttpStatus.CONFLICT);
    var updated = service.edit(circleId, list.id(), friend.id, new EditList("准备", "新说明", "PREPARATION", 0L));
    assertThat(updated.category()).isEqualTo("PREPARATION");
    expect(() -> service.deleteList(circleId, list.id(), friend.id, 0L), HttpStatus.CONFLICT);
  }
  @Test void outsidersAndCrossCirclePathsCannotReadOrWrite() {
    var list = list(owner); var item = item(list, owner); var another = circles.create(owner.id, "另一圈子", "", "forest").id();
    expect(() -> service.lists(circleId, outsider.id, "all", null), HttpStatus.NOT_FOUND);
    expect(() -> service.detail(circleId, list.id(), outsider.id, "all", null), HttpStatus.NOT_FOUND);
    expect(() -> service.add(circleId, list.id(), outsider.id, new CreateItem("越权", "", null, UUID.randomUUID().toString())), HttpStatus.NOT_FOUND);
    expect(() -> service.detail(another, list.id(), owner.id, "all", null), HttpStatus.NOT_FOUND);
    var second = list(owner);
    expect(() -> service.claim(circleId, second.id(), item.id(), owner.id, new Claim(true, 0L)), HttpStatus.NOT_FOUND);
  }
  @Test void archiveKeepsReadAccessAndDisablesAllWritesIncludingMemory() {
    var list = list(owner); var item = done(list, owner);
    circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED"));
    var result = service.detail(circleId, list.id(), friend.id, "all", null);
    assertThat(result.list().canWrite()).isFalse(); assertThat(result.items().getFirst().canWriteMemory()).isFalse();
    expect(() -> service.create(circleId, owner.id, new CreateList("归档", "", "WISH", UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    expect(() -> service.add(circleId, list.id(), owner.id, new CreateItem("归档", "", null, UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    expect(() -> service.editItem(circleId, list.id(), item.id(), owner.id, new EditItem("归档", "", null, item.revision())), HttpStatus.BAD_REQUEST);
    expect(() -> service.claim(circleId, list.id(), item.id(), owner.id, new Claim(true, item.revision())), HttpStatus.BAD_REQUEST);
    expect(() -> service.complete(circleId, list.id(), item.id(), owner.id, new Completion(false, item.revision())), HttpStatus.BAD_REQUEST);
    expect(() -> service.memory(circleId, list.id(), item.id(), owner.id, memory(item, List.of())), HttpStatus.BAD_REQUEST);
    expect(() -> service.deleteList(circleId, list.id(), owner.id, list.revision()), HttpStatus.BAD_REQUEST);
  }
  @Test void leavingClearsAssignmentAndRejoiningDoesNotRestoreIt() {
    var list = list(owner); var item = item(list, owner);
    service.claim(circleId, list.id(), item.id(), friend.id, new Claim(true, item.revision()));
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    assertThat(itemRows.selectById(item.id()).assigneeMemberId).isNull();
    expect(() -> service.detail(circleId, list.id(), friend.id, "all", null), HttpStatus.NOT_FOUND);
    circles.addMember(circleId, friend.id, "MEMBER");
    assertThat(service.detail(circleId, list.id(), friend.id, "all", null).items().getFirst().claimed()).isFalse();
  }
  @Test void blocksFilterListsItemsAndCountsConsistentlyAndHideAssigneeIdentity() {
    var list = list(owner); var hidden = done(list, friend); var visible = item(list, owner); var friendList = list(friend);
    var claimed = service.claim(circleId, list.id(), visible.id(), friend.id, new Claim(true, visible.revision()));
    blocks.add(other.id, friend.id);
    var detail = service.detail(circleId, list.id(), other.id, "all", null);
    assertThat(detail.items()).extracting(ItemView::id).containsExactly(visible.id());
    assertThat(detail.list().totalCount()).isEqualTo(1); assertThat(detail.list().completedCount()).isZero();
    assertThat(detail.items().getFirst().assignee()).isNull(); assertThat(detail.items().getFirst().claimed()).isTrue();
    assertThat(service.lists(circleId, other.id, "all", null).items()).extracting(ListView::id).doesNotContain(friendList.id());
    expect(() -> service.claim(circleId, list.id(), hidden.id(), other.id, new Claim(true, hidden.revision())), HttpStatus.NOT_FOUND);
    expect(() -> service.detail(circleId, friendList.id(), other.id, "all", null), HttpStatus.NOT_FOUND);
  }
  @Test void listAndItemPaginationHaveStableNoDuplicateCursorsAndStateFilters() {
    for (int index = 0; index < 14; index++) list(owner);
    var first = service.lists(circleId, owner.id, "all", null); var second = service.lists(circleId, owner.id, "all", first.nextCursor());
    assertThat(first.items()).hasSize(12); assertThat(second.items()).hasSize(2);
    assertThat(first.items().stream().map(ListView::id)).doesNotContainAnyElementsOf(second.items().stream().map(ListView::id).toList());
    var list = first.items().getFirst();
    for (int index = 0; index < 32; index++) item(list, friend);
    var page1 = service.detail(circleId, list.id(), owner.id, "all", null);
    var page2 = service.detail(circleId, list.id(), owner.id, "all", page1.nextCursor());
    assertThat(page1.items()).hasSize(30); assertThat(page2.items()).hasSize(2);
    var item = page1.items().getFirst(); service.complete(circleId, list.id(), item.id(), owner.id, new Completion(true, item.revision()));
    assertThat(service.detail(circleId, list.id(), owner.id, "done", null).items()).hasSize(1);
    assertThat(service.detail(circleId, list.id(), owner.id, "open", null).list().completedCount()).isEqualTo(1);
  }
  @Test void completionDoesNotPublishAndManualMemoryAttachesProtectedPhotosIdempotently() {
    var list = list(owner); var item = done(list, friend); var before = postRows.selectCount(null);
    assertThat(item.memoryPostId()).isNull(); var image = pendingImage(friend); var input = memory(item, List.of(image));
    var result = service.memory(circleId, list.id(), item.id(), friend.id, input);
    assertThat(postRows.selectCount(null)).isEqualTo(before + 1);
    assertThat(result.item().memoryPostId()).isEqualTo(result.postId()); assertThat(result.item().canReopen()).isFalse();
    assertThat(service.memory(circleId, list.id(), item.id(), friend.id, input).postId()).isEqualTo(result.postId());
    assertThat(postRows.selectCount(null)).isEqualTo(before + 1);
    var post = posts.detail(result.postId(), owner.id).post();
    assertThat(post.kind()).isEqualTo("MEMORY"); assertThat(post.visibility()).isEqualTo("CIRCLE"); assertThat(post.images()).hasSize(1);
    assertThat(media.readable(image, owner.id).postId).isEqualTo(result.postId());
    expect(() -> media.readable(image, outsider.id), HttpStatus.NOT_FOUND);
    expect(() -> service.memory(circleId, list.id(), item.id(), other.id, input), HttpStatus.CONFLICT);
    expect(() -> service.complete(circleId, list.id(), item.id(), friend.id, new Completion(false, result.item().revision())), HttpStatus.BAD_REQUEST);
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    expect(() -> media.readable(image, friend.id), HttpStatus.NOT_FOUND);
  }
  @Test void memoryLinkIsHiddenWhenPostDeletedModeratedOrBlocked() {
    var list = list(owner); var item = done(list, owner);
    var result = service.memory(circleId, list.id(), item.id(), friend.id, memory(item, List.of()));
    postRows.update(null, new UpdateWrapper<Post>().eq("id", result.postId()).set("deleted", true));
    assertThat(service.detail(circleId, list.id(), owner.id, "all", null).items().getFirst().memoryPostId()).isNull();
    postRows.update(null, new UpdateWrapper<Post>().eq("id", result.postId()).set("deleted", false).set("moderation_hidden", true));
    assertThat(service.detail(circleId, list.id(), owner.id, "all", null).items().getFirst().memoryPostId()).isNull();
    postRows.update(null, new UpdateWrapper<Post>().eq("id", result.postId()).set("moderation_hidden", false));
    blocks.add(other.id, friend.id);
    assertThat(service.detail(circleId, list.id(), other.id, "all", null).items().getFirst().memoryPostId()).isNull();
  }
  @Test void removingItemsOrListsKeepsPublishedMemoriesAndOldKeysCannotResurrectThem() {
    var list = list(owner); var item = done(list, owner); var memory = service.memory(circleId, list.id(), item.id(), owner.id, memory(item, List.of()));
    service.deleteItem(circleId, list.id(), item.id(), owner.id, memory.item().revision());
    assertThat(service.detail(circleId, list.id(), owner.id, "all", null).items()).isEmpty();
    service.deleteList(circleId, list.id(), owner.id, list.revision());
    assertThat(posts.detail(memory.postId(), friend.id).post().id()).isEqualTo(memory.postId());
    expect(() -> service.detail(circleId, list.id(), owner.id, "all", null), HttpStatus.NOT_FOUND);
  }
  @Test void httpContractsRequireSessionCsrfAndValidateFields() throws Exception {
    String path = "/api/circles/" + circleId + "/checklists";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    var input = new CreateList("旅行行李", "", "PREPARATION", UUID.randomUUID().toString());
    mvc.perform(post(path).with(user(principal(owner))).contentType("application/json").content(json.writeValueAsString(input))).andExpect(status().isForbidden());
    var response = mvc.perform(post(path).with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input)))
      .andExpect(status().isOk()).andExpect(jsonPath("category").value("PREPARATION")).andReturn();
    long listId = json.readTree(response.getResponse().getContentAsString()).get("id").asLong();
    mvc.perform(get(path + "/" + listId).with(user(principal(outsider)))).andExpect(status().isNotFound());
    mvc.perform(post(path + "/" + listId + "/items").with(user(principal(friend))).with(csrf()).contentType("application/json")
      .content("{\"title\":\"\",\"note\":\"\",\"requestKey\":\"invalid\"}")).andExpect(status().isBadRequest());
  }
}
