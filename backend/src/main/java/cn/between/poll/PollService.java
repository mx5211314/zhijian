package cn.between.poll;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.poll.PollContracts.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PollService {
  private final CirclePollMapper polls;
  private final PollOptionMapper options;
  private final PollBallotMapper ballots;
  private final PollChoiceMapper choices;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  public PollService(CirclePollMapper polls, PollOptionMapper options, PollBallotMapper ballots,
      PollChoiceMapper choices, CircleMemberMapper members, AppUserMapper users, AccessPolicy access, BlockPolicy blocks) {
    this.polls = polls; this.options = options; this.ballots = ballots; this.choices = choices;
    this.members = members; this.users = users; this.access = access; this.blocks = blocks;
  }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, "REVISION_CONFLICT", message); }
  private CirclePoll readable(Long circleId, Long id, Long userId) {
    access.requireCircle(circleId, userId);
    var poll = polls.selectById(id);
    if (poll == null || !circleId.equals(poll.circleId) || !blocks.visible(userId, poll.creatorId)) throw ApiException.notFound();
    return poll;
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page list(Long circleId, Long userId, Long cursor) {
    access.requireCircle(circleId, userId);
    var q = new QueryWrapper<CirclePoll>().eq("circle_id", circleId)
      .and(w -> w.eq("creator_id", userId).or().notInSql("creator_id", blocks.excludedSql(userId)));
    if (cursor != null) q.lt("id", cursor);
    var rows = polls.selectList(q.orderByDesc("id").last("LIMIT 13"));
    var page = rows.subList(0, Math.min(12, rows.size()));
    return new Page(page.stream().map(p -> view(p, userId)).toList(), rows.size() > 12 ? page.getLast().id : null);
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public PollView detail(Long circleId, Long id, Long userId) { return view(readable(circleId, id, userId), userId); }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PollView create(Long circleId, Long userId, Create input) {
    access.requireActive(circleId, userId);
    if (input.question() == null || input.question().isBlank() || input.question().strip().length() > 100
        || input.options() == null || input.options().size() < 2 || input.options().size() > 10
        || input.options().stream().anyMatch(s -> s == null || s.isBlank() || s.strip().length() > 100)
        || input.resultsVisibility() == null || !Set.of("ALWAYS", "AFTER_VOTE", "AFTER_CLOSE").contains(input.resultsVisibility())
        || input.closesAt() == null || input.requestKey() == null || !input.requestKey().matches("[0-9a-fA-F-]{36}"))
      throw ApiException.bad("请填写完整的投票题目、2–10 个选项、截止时间和规则");
    var labels = input.options().stream().map(String::strip).toList();
    if (new HashSet<>(labels).size() != labels.size()) throw ApiException.bad("投票选项不能重复");
    var close = LocalDateTime.ofInstant(input.closesAt().toInstant(), ZoneOffset.UTC);
    // 带长度的编码避免题目或选项中分隔符造成幂等内容碰撞。
    var raw = new StringBuilder();
    for (var part : List.of(input.question().strip(), String.valueOf(input.multiple()),
        close.toString(), String.valueOf(input.allowChange()), input.resultsVisibility()))
      raw.append(part.length()).append(':').append(part);
    for (var label : labels) raw.append(label.length()).append(':').append(label);
    String hash;
    try { hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.toString().getBytes(StandardCharsets.UTF_8))); }
    catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    var existing = polls.selectOne(new QueryWrapper<CirclePoll>().eq("circle_id", circleId)
      .eq("creator_id", userId).eq("request_key", input.requestKey()));
    if (existing != null) {
      if (!hash.equals(existing.requestHash)) throw conflict("这次投票已创建，请刷新后查看");
      return view(existing, userId);
    }
    if (!close.isAfter(now()) || close.getYear() > 9999) throw ApiException.bad("截止时间必须晚于现在");
    var poll = new CirclePoll(); poll.circleId = circleId; poll.creatorId = userId; poll.question = input.question().strip();
    poll.multiple = input.multiple(); poll.closesAt = close; poll.allowChange = input.allowChange();
    poll.resultsVisibility = input.resultsVisibility(); poll.createdAt = now();
    poll.requestKey = input.requestKey(); poll.requestHash = hash; polls.insert(poll);
    for (int i = 0; i < labels.size(); i++) {
      var option = new PollOption(); option.pollId = poll.id; option.label = labels.get(i); option.position = i; options.insert(option);
    }
    return view(poll, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PollView vote(Long circleId, Long id, Long userId, Vote input) {
    access.requireActive(circleId, userId);
    readable(circleId, id, userId);
    var poll = polls.lockById(id);
    if (poll == null || !circleId.equals(poll.circleId) || !blocks.visible(userId, poll.creatorId)) throw ApiException.notFound();
    if (!now().isBefore(poll.closesAt)) throw ApiException.bad("投票已经截止");
    var member = members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", userId));
    var ballot = ballots.selectOne(new QueryWrapper<PollBallot>().eq("poll_id", id).eq("member_id", member.id));
    if (input.revision() == null || !input.revision().equals(ballot == null ? 0L : ballot.revision))
      throw conflict("你的投票已在其他页面更新，请刷新后再操作");
    if (ballot != null && !poll.allowChange) throw ApiException.bad("这项投票不允许修改选择");
    var available = options.selectList(new QueryWrapper<PollOption>().eq("poll_id", id)).stream().map(o -> o.id).toList();
    var ids = input.optionIds();
    if (ids == null || ids.isEmpty() || ids.size() > available.size() || new HashSet<>(ids).size() != ids.size()
        || !available.containsAll(ids) || (!poll.multiple && ids.size() != 1)) throw ApiException.bad("请选择有效的投票选项");
    var time = now();
    if (ballot == null) {
      ballot = new PollBallot(); ballot.pollId = id; ballot.memberId = member.id; ballot.revision = 1L;
      ballot.createdAt = time; ballot.updatedAt = time; ballots.insert(ballot);
    } else {
      choices.delete(new QueryWrapper<PollChoice>().eq("ballot_id", ballot.id));
      ballot.revision++; ballot.updatedAt = time; ballots.updateById(ballot);
    }
    for (var optionId : ids) { var choice = new PollChoice(); choice.ballotId = ballot.id; choice.optionId = optionId; choices.insert(choice); }
    return view(poll, userId);
  }

  private PollView view(CirclePoll poll, Long userId) {
    var circle = access.requireCircle(poll.circleId, userId);
    var member = members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", poll.circleId).eq("user_id", userId));
    if (member == null) throw ApiException.notFound();
    var ballot = ballots.selectOne(new QueryWrapper<PollBallot>().eq("poll_id", poll.id).eq("member_id", member.id));
    var mine = ballot == null ? List.<Long>of() : choices.selectList(new QueryWrapper<PollChoice>().eq("ballot_id", ballot.id))
      .stream().map(c -> c.optionId).toList();
    boolean closed = !now().isBefore(poll.closesAt);
    boolean visible = "ALWAYS".equals(poll.resultsVisibility) || ("AFTER_VOTE".equals(poll.resultsVisibility) && ballot != null)
      || ("AFTER_CLOSE".equals(poll.resultsVisibility) && closed);
    var result = options.selectList(new QueryWrapper<PollOption>().eq("poll_id", poll.id).orderByAsc("position"))
      .stream().map(o -> new Option(o.id, o.label, visible ? choices.selectCount(new QueryWrapper<PollChoice>().eq("option_id", o.id)) : null)).toList();
    return new PollView(poll.id, poll.circleId, access.userView(users.selectById(poll.creatorId), userId), poll.question,
      poll.multiple, poll.closesAt.atOffset(ZoneOffset.UTC), poll.allowChange, poll.resultsVisibility, closed, visible, result,
      visible ? ballots.selectCount(new QueryWrapper<PollBallot>().eq("poll_id", poll.id)) : null, mine,
      ballot == null ? 0L : ballot.revision, "ACTIVE".equals(circle.status) && !closed && (ballot == null || poll.allowChange));
  }
}
