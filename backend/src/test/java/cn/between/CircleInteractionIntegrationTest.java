package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.poll.*;
import cn.between.poll.PollContracts.*;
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
class CircleInteractionIntegrationTest {
  @Autowired PostService posts;
  @Autowired DraftService drafts;
  @Autowired PinService pins;
  @Autowired RecordTrashService trash;
  @Autowired MentionService mentions;
  @Autowired PollService polls;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMapper circleRows;
  @Autowired PostMapper postRows;
  @Autowired CommentEntryMapper comments;
  @Autowired ContributionMapper contributions;
  @Autowired CirclePollMapper pollRows;
  @Autowired NotificationEntryMapper notifications;
  @Autowired PollBallotMapper ballots;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, friend, admin, outsider;
  Long circleId;

  @BeforeEach void setup() {
    owner = account("圈主"); friend = account("圈友"); admin = account("管理员"); outsider = account("圈外人");
    circleId = circles.create(owner.id, "圈子互动测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER"); circles.addMember(circleId, admin.id, "ADMIN");
  }
  AppUser account(String name) {
    var u = new AppUser(); u.username = "inter_" + UUID.randomUUID().toString().replace("-", "").substring(0, 15);
    u.displayName = name; u.passwordHash = "test"; u.avatarColor = "sage"; u.bio = ""; u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  cn.between.common.Views.PostView post(AppUser author, List<Long> selected) {
    return posts.create(author.id, new PostInput("MEMORY", "CIRCLE", circleId, "一起出游", "记得那天的阳光", null, "", "", "", List.of(), selected));
  }
  void expectCode(Runnable call, HttpStatus status) {
    assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status));
  }
  Create pollInput(boolean multiple, boolean allowChange, String visibility) {
    return new Create("周末去哪", List.of("山里", "海边", "公园"), multiple, OffsetDateTime.now(ZoneOffset.UTC).plusDays(1), allowChange, visibility, UUID.randomUUID().toString());
  }
  void archive() { circleRows.update(null, new UpdateWrapper<Circle>().eq("id", circleId).set("status", "ARCHIVED")); }

  @Test void mentionsNotifyExactContentAndEditsOnlyNewPeople() {
    var p = post(owner, List.of(friend.id, friend.id, owner.id));
    assertThat(p.mentions()).extracting(m -> m.id()).containsExactly(friend.id, owner.id);
    var first = notifications.visibleForUser(friend.id);
    assertThat(first).hasSize(1); assertThat(first.getFirst().kind).isEqualTo("MENTION");
    assertThat(first.getFirst().targetType).isEqualTo("POST"); assertThat(first.getFirst().activityId).isEqualTo(p.id());
    posts.edit(p.id(), owner.id, new EditPostInput(0L, "一起出游", "更新后的正文", null, "", "", "", List.of(), List.of(friend.id, admin.id)));
    assertThat(notifications.visibleForUser(friend.id)).hasSize(1);
    assertThat(notifications.visibleForUser(friend.id).getFirst().body).isEqualTo("更新后的正文");
    assertThat(notifications.visibleForUser(admin.id)).hasSize(1);
    posts.edit(p.id(), owner.id, new EditPostInput(1L, "一起出游", "移除提及", null, "", "", "", List.of(), List.of(admin.id)));
    assertThat(notifications.visibleForUser(friend.id)).isEmpty();
    assertThat(notifications.visibleForUser(owner.id)).isEmpty();
  }

  @Test void mentionsRejectPrivateCrossCircleBlockedAndFormerMembers() {
    expectCode(() -> post(owner, List.of(outsider.id)), HttpStatus.BAD_REQUEST);
    expectCode(() -> posts.create(owner.id, new PostInput("NOTE", "SELF", null, "", "私密", null, "", "", "", List.of(), List.of(friend.id))), HttpStatus.BAD_REQUEST);
    blocks.add(owner.id, friend.id);
    assertThat(mentions.available(circleId, owner.id)).extracting(m -> m.user().id()).doesNotContain(friend.id, outsider.id, owner.id);
    expectCode(() -> post(owner, List.of(friend.id)), HttpStatus.BAD_REQUEST);
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", admin.id));
    expectCode(() -> post(owner, List.of(admin.id)), HttpStatus.BAD_REQUEST);
    expectCode(() -> mentions.available(circleId, outsider.id), HttpStatus.NOT_FOUND);
  }

  @Test void draftPreservesMentionsWithoutNotificationsUntilPublication() {
    var input = new DraftController.Input(0L, "MEMORY", "CIRCLE", circleId, "回忆草稿", "还没写完", null, "", "", "", List.of(), List.of(friend.id));
    var draft = drafts.create(owner.id, input);
    assertThat(draft.mentions()).extracting(m -> m.displayName()).containsExactly(friend.displayName);
    assertThat(notifications.visibleForUser(friend.id)).isEmpty();
    var p = drafts.publish(draft.id(), owner.id, draft.revision());
    assertThat(p.mentions()).extracting(m -> m.id()).containsExactly(friend.id);
    assertThat(notifications.visibleForUser(friend.id)).hasSize(1);
  }

  @Test void repliesKeepDirectRecipientAndRootAndDeduplicateNotifications() {
    var p = post(owner, List.of());
    var root = posts.comment(p.id(), friend.id, "第一条").comments().getFirst();
    var result = posts.comment(p.id(), admin.id, "回复圈友", root.id(), List.of(friend.id, owner.id));
    var reply = result.comments().getLast();
    assertThat(reply.replyToCommentId()).isEqualTo(root.id()); assertThat(reply.threadRootId()).isEqualTo(root.id());
    assertThat(reply.replyToAuthor().id()).isEqualTo(friend.id);
    var ns = notifications.visibleForUser(friend.id);
    assertThat(ns).hasSize(1); assertThat(ns.getFirst().kind).isEqualTo("REPLY");
    assertThat(ns.getFirst().activityId).isEqualTo(reply.id());
    assertThat(notifications.visibleForUser(owner.id).stream().filter(n -> n.activityId.equals(reply.id()))).hasSize(1);
    var next = posts.comment(p.id(), owner.id, "再接一句", reply.id(), List.of()).comments().getLast();
    assertThat(next.threadRootId()).isEqualTo(root.id()); assertThat(next.replyToAuthor().id()).isEqualTo(admin.id);
    posts.deleteComment(p.id(), root.id(), friend.id);
    var after = posts.detail(p.id(), owner.id).comments();
    assertThat(after).hasSize(2); assertThat(after.getFirst().replyToAuthor()).isNull();
    assertThat(after.getFirst().threadRootId()).isEqualTo(root.id());
  }

  @Test void editingMentionsReusesAnExistingInteractionAndPreservesReadReply() {
    var p = post(owner, List.of());
    var root = posts.comment(p.id(), owner.id, "根评论").comments().getFirst();
    var reply = posts.comment(p.id(), friend.id, "回复圈主", root.id(), List.of()).comments().getLast();
    var original = notifications.visibleForUser(owner.id).getFirst();
    var readAt = LocalDateTime.now(Clock.systemUTC()).withNano(0);
    notifications.update(null, new UpdateWrapper<NotificationEntry>().eq("id", original.id).set("read_at", readAt));
    posts.editComment(p.id(), reply.id(), friend.id, "编辑后提及圈主", 0L, List.of(owner.id));
    var replies = notifications.visibleForUser(owner.id);
    assertThat(replies).hasSize(1);
    assertThat(replies.getFirst().id).isEqualTo(original.id);
    assertThat(replies.getFirst().kind).isEqualTo("REPLY");
    assertThat(replies.getFirst().readAt).isEqualTo(readAt);
    assertThat(replies.getFirst().createdAt).isEqualTo(original.createdAt);
    assertThat(replies.getFirst().body).isEqualTo("编辑后提及圈主");

    var addition = posts.contribute(p.id(), friend.id, "补充视角", List.of()).contributions().getFirst();
    var previous = notifications.visibleForUser(owner.id).stream()
      .filter(n -> "CONTRIBUTION".equals(n.targetType)).findFirst().orElseThrow();
    posts.editContribution(p.id(), addition.id(), friend.id, "补充中加入提及", 0L, List.of(), List.of(owner.id));
    var additions = notifications.visibleForUser(owner.id).stream()
      .filter(n -> "CONTRIBUTION".equals(n.targetType)).toList();
    assertThat(additions).hasSize(1);
    assertThat(additions.getFirst().id).isEqualTo(previous.id);
    assertThat(additions.getFirst().kind).isEqualTo("MENTION");
    assertThat(additions.getFirst().body).isEqualTo("补充中加入提及");
  }

  @Test void repliesRejectOtherPostHiddenBlockedAndArchivedTargets() {
    var p = post(owner, List.of()); var other = post(owner, List.of());
    var root = posts.comment(p.id(), friend.id, "目标").comments().getFirst();
    expectCode(() -> posts.comment(other.id(), admin.id, "跨记录回复", root.id(), List.of()), HttpStatus.NOT_FOUND);
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("id", root.id()).set("moderation_hidden", true));
    expectCode(() -> posts.comment(p.id(), admin.id, "不可见回复", root.id(), List.of()), HttpStatus.NOT_FOUND);
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("id", root.id()).set("moderation_hidden", false));
    blocks.add(admin.id, friend.id);
    expectCode(() -> posts.comment(p.id(), admin.id, "屏蔽回复", root.id(), List.of()), HttpStatus.NOT_FOUND);
    archive(); expectCode(() -> posts.comment(p.id(), owner.id, "归档", null, List.of()), HttpStatus.BAD_REQUEST);
  }

  @Test void mentionNotificationsFollowEditDeletionModerationBlockAndMembership() {
    var p = post(owner, List.of());
    var detail = posts.contribute(p.id(), owner.id, "补充并提及", List.of(), List.of(friend.id));
    var addition = detail.contributions().getFirst();
    assertThat(notifications.visibleForUser(friend.id).getFirst().targetType).isEqualTo("CONTRIBUTION");
    posts.editContribution(p.id(), addition.id(), owner.id, "最新补充", 0L, List.of(), List.of(friend.id));
    assertThat(notifications.visibleForUser(friend.id)).hasSize(1);
    assertThat(notifications.visibleForUser(friend.id).getFirst().body).isEqualTo("最新补充");
    contributions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("moderation_hidden", true));
    assertThat(notifications.visibleForUser(friend.id)).isEmpty();
    var comment = posts.comment(p.id(), owner.id, "评论提及", null, List.of(friend.id)).comments().getLast();
    assertThat(notifications.visibleForUser(friend.id)).hasSize(1);
    posts.deleteComment(p.id(), comment.id(), owner.id); assertThat(notifications.visibleForUser(friend.id)).isEmpty();
    post(owner, List.of(friend.id)); blocks.add(friend.id, owner.id);
    assertThat(notifications.visibleForUser(friend.id)).isEmpty();
  }

  @Test void notificationEndpointReturnsExactTargetAndRefusesFormerMember() throws Exception {
    var p = post(owner, List.of(friend.id));
    mvc.perform(get("/api/notifications").with(user(principal(friend)))).andExpect(status().isOk())
      .andExpect(jsonPath("$[0].targetType").value("POST")).andExpect(jsonPath("$[0].activityId").value(p.id()));
    var id = notifications.visibleForUser(friend.id).getFirst().id;
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    mvc.perform(get("/api/notifications").with(user(principal(friend)))).andExpect(jsonPath("$").isEmpty());
    mvc.perform(put("/api/notifications/" + id + "/read").with(user(principal(friend))).with(csrf())).andExpect(status().isNotFound());
  }

  @Test void pollsHideAllCountsUntilAllowedAndEnforceBallotVersions() {
    var p = polls.create(circleId, owner.id, pollInput(true, true, "AFTER_VOTE"));
    assertThat(p.resultsVisible()).isFalse(); assertThat(p.participantCount()).isNull();
    assertThat(p.options()).allSatisfy(o -> assertThat(o.voteCount()).isNull());
    var ids = List.of(p.options().get(0).id(), p.options().get(1).id());
    var voted = polls.vote(circleId, p.id(), friend.id, new Vote(ids, 0L));
    assertThat(voted.resultsVisible()).isTrue(); assertThat(voted.participantCount()).isEqualTo(1);
    assertThat(voted.ballotRevision()).isEqualTo(1L); assertThat(voted.myOptionIds()).containsExactlyElementsOf(ids);
    expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(List.of(ids.getFirst()), 0L)), HttpStatus.CONFLICT);
    var changed = polls.vote(circleId, p.id(), friend.id, new Vote(List.of(p.options().getLast().id()), 1L));
    assertThat(changed.ballotRevision()).isEqualTo(2L); assertThat(changed.options().getFirst().voteCount()).isZero();
    assertThat(polls.detail(circleId, p.id(), admin.id).resultsVisible()).isFalse();
  }

  @Test void pollsEnforceSingleSelectionFixedBallotsDeadlineAndOptionOwnership() {
    var p = polls.create(circleId, owner.id, pollInput(false, false, "AFTER_CLOSE"));
    expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(p.options().stream().map(Option::id).toList(), 0L)), HttpStatus.BAD_REQUEST);
    var other = polls.create(circleId, owner.id, pollInput(false, true, "ALWAYS"));
    expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(List.of(other.options().getFirst().id()), 0L)), HttpStatus.BAD_REQUEST);
    var voted = polls.vote(circleId, p.id(), friend.id, new Vote(List.of(p.options().getFirst().id()), 0L));
    assertThat(voted.resultsVisible()).isFalse(); assertThat(voted.canVote()).isFalse();
    expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(List.of(p.options().getLast().id()), 1L)), HttpStatus.BAD_REQUEST);
    pollRows.update(null, new UpdateWrapper<CirclePoll>().eq("id", p.id()).set("closes_at", LocalDateTime.now(Clock.systemUTC()).minusSeconds(1)));
    var closed = polls.detail(circleId, p.id(), admin.id);
    assertThat(closed.closed()).isTrue(); assertThat(closed.resultsVisible()).isTrue(); assertThat(closed.participantCount()).isEqualTo(1);
    expectCode(() -> polls.vote(circleId, p.id(), admin.id, new Vote(List.of(p.options().getFirst().id()), 0L)), HttpStatus.BAD_REQUEST);
  }

  @Test void pollsPreventOutsidersArchivedBlockedAndDeleteVotesOnLeaving() {
    var p = polls.create(circleId, owner.id, pollInput(false, true, "ALWAYS"));
    expectCode(() -> polls.detail(circleId, p.id(), outsider.id), HttpStatus.NOT_FOUND);
    expectCode(() -> polls.vote(circleId, p.id(), outsider.id, new Vote(List.of(p.options().getFirst().id()), 0L)), HttpStatus.NOT_FOUND);
    polls.vote(circleId, p.id(), friend.id, new Vote(List.of(p.options().getFirst().id()), 0L));
    members.delete(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", friend.id));
    assertThat(ballots.selectCount(new QueryWrapper<PollBallot>().eq("poll_id", p.id()))).isZero();
    circles.addMember(circleId, friend.id, "MEMBER");
    assertThat(polls.detail(circleId, p.id(), friend.id).myOptionIds()).isEmpty();
    blocks.add(admin.id, owner.id);
    assertThat(polls.list(circleId, admin.id, null).items()).isEmpty();
    expectCode(() -> polls.detail(circleId, p.id(), admin.id), HttpStatus.NOT_FOUND);
    archive(); expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(List.of(p.options().getFirst().id()), 0L)), HttpStatus.BAD_REQUEST);
    expectCode(() -> polls.create(circleId, friend.id, pollInput(false, true, "ALWAYS")), HttpStatus.BAD_REQUEST);
  }

  @Test void pollCreationIsIdempotentAndInvalidChoicesAreRejected() {
    var input = pollInput(false, true, "ALWAYS"); var p = polls.create(circleId, owner.id, input);
    assertThat(polls.create(circleId, owner.id, input).id()).isEqualTo(p.id());
    expectCode(() -> polls.create(circleId, owner.id, new Create("另一个题目", input.options(), false, input.closesAt(), true, "ALWAYS", input.requestKey())), HttpStatus.CONFLICT);
    expectCode(() -> polls.create(circleId, owner.id, new Create("问题", List.of("重复", " 重复 "), false, input.closesAt(), true, "ALWAYS", UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    expectCode(() -> polls.create(circleId, owner.id, new Create("问题", input.options(), false, OffsetDateTime.now().minusDays(1), true, "ALWAYS", UUID.randomUUID().toString())), HttpStatus.BAD_REQUEST);
    var id = p.options().getFirst().id();
    expectCode(() -> polls.vote(circleId, p.id(), friend.id, new Vote(List.of(id, id), 0L)), HttpStatus.BAD_REQUEST);
  }

  @Test void pollsPageAndRestInputValidationDoNotLeakOtherCircles() throws Exception {
    for (int i = 0; i < 14; i++) polls.create(circleId, owner.id, pollInput(false, true, "ALWAYS"));
    var first = polls.list(circleId, friend.id, null); var next = polls.list(circleId, friend.id, first.nextCursor());
    assertThat(first.items()).hasSize(12); assertThat(next.items()).hasSize(2);
    assertThat(first.items()).extracting(PollView::id).doesNotContainAnyElementsOf(next.items().stream().map(PollView::id).toList());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/circles/" + circleId + "/polls").with(user(principal(owner))).with(csrf())
      .contentType("application/json").content("{\"question\":\"问题\",\"options\":[\"唯一\"]}"))
      .andExpect(status().isBadRequest());
  }

  @Test void pinsRequireManagersMaintainOrderAndRejectStaleLists() {
    var p = post(friend, List.of()); var second = post(owner, List.of());
    expectCode(() -> pins.toggle(p.id(), friend.id, true), HttpStatus.FORBIDDEN);
    expectCode(() -> pins.list(circleId, outsider.id), HttpStatus.NOT_FOUND);
    assertThat(pins.toggle(p.id(), admin.id, true).pinPosition()).isEqualTo(1);
    assertThat(pins.toggle(second.id(), owner.id, true).pinPosition()).isEqualTo(2);
    assertThat(pins.order(circleId, admin.id, List.of(second.id(), p.id()))).extracting(v -> v.id()).containsExactly(second.id(), p.id());
    expectCode(() -> pins.order(circleId, owner.id, List.of(p.id())), HttpStatus.CONFLICT);
    expectCode(() -> pins.order(circleId, owner.id, List.of(p.id(), p.id())), HttpStatus.CONFLICT);
    assertThat(pins.toggle(p.id(), owner.id, false).pinPosition()).isNull();
    assertThat(pins.list(circleId, friend.id)).extracting(v -> v.id()).containsExactly(second.id());
    archive(); expectCode(() -> pins.toggle(second.id(), owner.id, false), HttpStatus.BAD_REQUEST);
  }

  @Test void pinsRespectBlockModerationDeletionAndMaximumCount() {
    var p = post(friend, List.of()); pins.toggle(p.id(), owner.id, true);
    postRows.update(null, new UpdateWrapper<Post>().eq("id", p.id()).set("moderation_hidden", true));
    assertThat(pins.list(circleId, admin.id)).isEmpty();
    postRows.update(null, new UpdateWrapper<Post>().eq("id", p.id()).set("moderation_hidden", false));
    blocks.add(admin.id, friend.id); assertThat(pins.list(circleId, admin.id)).isEmpty();
    for (int i = 0; i < 9; i++) pins.toggle(post(owner, List.of()).id(), owner.id, true);
    var extra = post(owner, List.of()); expectCode(() -> pins.toggle(extra.id(), owner.id, true), HttpStatus.BAD_REQUEST);
    var privatePost = posts.create(owner.id, new PostInput("NOTE", "SELF", null, "", "仅自己", null, "", "", "", List.of()));
    expectCode(() -> pins.toggle(privatePost.id(), owner.id, true), HttpStatus.BAD_REQUEST);
    posts.delete(p.id(), owner.id); assertThat(pins.list(circleId, friend.id)).hasSize(9);
  }

  @Test void restoredRecordDoesNotRecoverItsOldPinSlot() {
    var p = post(owner, List.of()); pins.toggle(p.id(), owner.id, true);
    posts.delete(p.id(), owner.id);
    var next = post(owner, List.of()); pins.toggle(next.id(), owner.id, true);
    trash.restore("POST", p.id(), owner.id);
    assertThat(posts.detail(p.id(), owner.id).post().pinPosition()).isNull();
    assertThat(pins.list(circleId, friend.id)).extracting(v -> v.id()).containsExactly(next.id());
  }
}
