package cn.between.memorycall;

import cn.between.circle.AccessPolicy;
import cn.between.common.*;
import cn.between.common.Views.*;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class MemoryCallService {

  public record Summary(
    Long id,
    Long circleId,
    UserView organizer,
    String title,
    String prompt,
    Instant deadline,
    String revealMode,
    String status,
    Long revision,
    Long resultPostId,
    boolean canSubmit,
    boolean canEdit,
    boolean canClose,
    boolean canReveal
  ) {}

  public record CallPage(List<Summary> items, Long nextCursor) {}

  public record SubmissionView(
    Long id,
    UserView author,
    String body,
    Long revision,
    Instant createdAt,
    Instant updatedAt,
    List<MediaView> images
  ) {}

  public record Detail(
    Summary call,
    SubmissionView mySubmission,
    List<SubmissionView> submissions,
    Long nextCursor
  ) {}

  private final MemoryCallMapper calls;
  private final MemoryCallSubmissionMapper submissions;
  private final AppUserMapper users;
  private final PostMapper postMapper;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final MemoryCallPolicy policy;
  private final MediaService media;
  private final PostService posts;

  public MemoryCallService(
    MemoryCallMapper calls,
    MemoryCallSubmissionMapper submissions,
    AppUserMapper users,
    PostMapper postMapper,
    AccessPolicy access,
    BlockPolicy blocks,
    MemoryCallPolicy policy,
    MediaService media,
    PostService posts
  ) {
    this.calls = calls;
    this.submissions = submissions;
    this.users = users;
    this.postMapper = postMapper;
    this.access = access;
    this.blocks = blocks;
    this.policy = policy;
    this.media = media;
    this.posts = posts;
  }

  public CallPage list(Long circleId, Long userId, Long cursor) {
    var circle = access.requireCircle(circleId, userId);
    var query = new QueryWrapper<MemoryCall>()
      .eq("circle_id", circleId)
      .notInSql("organizer_id", blocks.excludedSql(userId))
      .orderByDesc("id")
      .last("LIMIT 21");
    if (cursor != null) query.lt("id", cursor);
    var rows = calls.selectList(query);
    var page = rows.stream().limit(20).toList();
    return new CallPage(
      page
        .stream()
        .map(call -> summary(call, circle, userId))
        .toList(),
      rows.size() > 20 ? page.getLast().id : null
    );
  }

  public Detail detail(Long circleId, Long id, Long userId, Long cursor) {
    var call = policy.require(circleId, id, userId);
    var circle = access.requireCircle(circleId, userId);
    var own = submissions.selectOne(
      new QueryWrapper<MemoryCallSubmission>()
        .eq("call_id", id)
        .eq("author_id", userId)
    );
    // 权限和成员资格先在 SQL 内过滤，分页游标不暴露其他密封稿件。
    var query = new QueryWrapper<MemoryCallSubmission>()
      .eq("call_id", id)
      .eq("selected", false)
      .inSql(
        "author_id",
        "SELECT user_id FROM circle_member WHERE circle_id=" +
          circleId.longValue()
      )
      .notInSql("author_id", blocks.excludedSql(userId))
      .orderByAsc("id")
      .last("LIMIT 21");
    if (
      "SEALED".equals(call.revealMode) &&
      !(userId.equals(call.organizerId) && policy.closed(call))
    ) query.eq("author_id", userId);
    if (cursor != null) query.gt("id", cursor);
    var rows = submissions.selectList(query);
    var page = rows.stream().limit(20).toList();
    return new Detail(
      summary(call, circle, userId),
      own != null && policy.canRead(call, own, userId)
        ? view(own, userId)
        : null,
      page
        .stream()
        .filter(s -> policy.canRead(call, s, userId))
        .map(s -> view(s, userId))
        .toList(),
      rows.size() > 20 ? page.getLast().id : null
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail create(
    Long circleId,
    Long userId,
    MemoryCallInputs.Create input
  ) {
    access.requireActive(circleId, userId);
    access.requireManager(circleId, userId);
    validate(
      input.title(),
      input.prompt(),
      input.deadline(),
      input.revealMode()
    );
    var call = new MemoryCall();
    call.circleId = circleId;
    call.organizerId = userId;
    call.title = input.title().strip();
    call.prompt = input.prompt().strip();
    call.deadline = LocalDateTime.ofInstant(input.deadline(), ZoneOffset.UTC);
    call.revealMode = input.revealMode();
    call.revision = 0L;
    call.createdAt = policy.utcNow();
    calls.insert(call);
    return detail(circleId, call.id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail edit(
    Long circleId,
    Long id,
    Long userId,
    MemoryCallInputs.Edit input
  ) {
    var call = lock(circleId, id, userId);
    requireOrganizer(call, userId);
    version(call.revision, input.revision());
    if ("SEALED".equals(call.revealMode)) throw ApiException.bad(
      "密封征集创建后不能再修改问题或揭晓约定"
    );
    if (
      policy.closed(call) ||
      submissions.selectCount(
        new QueryWrapper<MemoryCallSubmission>().eq("call_id", id)
      ) > 0
    ) throw ApiException.bad("已有投稿或征集已结束，不能再修改约定");
    validate(
      input.title(),
      input.prompt(),
      input.deadline(),
      input.revealMode()
    );
    call.title = input.title().strip();
    call.prompt = input.prompt().strip();
    call.deadline = LocalDateTime.ofInstant(input.deadline(), ZoneOffset.UTC);
    call.revealMode = input.revealMode();
    call.revision++;
    calls.updateById(call);
    return detail(circleId, id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail submit(
    Long circleId,
    Long id,
    Long userId,
    MemoryCallInputs.Submission input
  ) {
    var call = lock(circleId, id, userId);
    if (policy.closed(call)) throw ApiException.bad(
      "征集已经结束，不能再提交或修改"
    );
    if (
      input.body() == null ||
      input.body().isBlank() ||
      input.body().length() > 5000
    ) throw ApiException.bad("写下你的回答，最多 5000 个字符");
    var submission = submissions.selectOne(
      new QueryWrapper<MemoryCallSubmission>()
        .eq("call_id", id)
        .eq("author_id", userId)
    );
    if (submission == null) {
      version(0L, input.revision());
      submission = new MemoryCallSubmission();
      submission.callId = id;
      submission.authorId = userId;
      submission.revision = 1L;
      submission.createdAt = policy.utcNow();
      submission.selected = false;
    } else {
      version(submission.revision, input.revision());
      submission.revision++;
    }
    submission.body = input.body().strip();
    submission.updatedAt = policy.utcNow();
    if (submission.id == null) submissions.insert(submission);
    else submissions.updateById(submission);
    media.replaceSubmission(submission.id, userId, input.mediaIds());
    return detail(circleId, id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail close(Long circleId, Long id, Long userId, Long revision) {
    var call = lock(circleId, id, userId);
    requireOrganizer(call, userId);
    version(call.revision, revision);
    if (policy.closed(call)) throw ApiException.bad("征集已经结束");
    call.closedAt = policy.utcNow();
    call.revision++;
    calls.updateById(call);
    return detail(circleId, id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail reveal(
    Long circleId,
    Long id,
    Long userId,
    MemoryCallInputs.Reveal input
  ) {
    var call = lock(circleId, id, userId);
    requireOrganizer(call, userId);
    version(call.revision, input.revision());
    if (call.revealedAt != null) throw conflict(
      "这次征集已经揭晓，请刷新查看共同记录"
    );
    if (!policy.closed(call)) throw ApiException.bad(
      "请等待截止，或先结束征集再挑选揭晓"
    );
    var ids = input.submissionIds();
    if (
      !input.confirmed() ||
      ids == null ||
      ids.isEmpty() ||
      ids.size() > 50 ||
      new HashSet<>(ids).size() != ids.size()
    ) throw ApiException.bad("请预览并确认 1 至 50 份不同投稿");
    var chosen = new ArrayList<MemoryCallSubmission>();
    for (var submissionId : ids) {
      var submission = submissions.selectById(submissionId);
      if (
        submission == null ||
        !id.equals(submission.callId) ||
        !policy.canRead(call, submission, userId)
      ) throw ApiException.bad("部分投稿已不可用，请刷新后重新挑选");
      chosen.add(submission);
    }
    var result = posts.create(
      userId,
      new PostInput(
        "MEMORY",
        "CIRCLE",
        circleId,
        call.title,
        call.prompt,
        null,
        "",
        "",
        "",
        List.of()
      )
    );
    for (var submission : chosen) {
      var images = media.takeSubmissionImages(
        submission.id,
        submission.authorId
      );
      var detail = posts.contribute(
        result.id(),
        submission.authorId,
        submission.body,
        images
      );
      submission.contributionId = detail.contributions().getLast().id();
      submission.selected = true;
      // 内容从此由共同补充承载，删除或隐藏后不能从征集快照重新读出。
      submission.body = "";
      submissions.updateById(submission);
    }
    call.resultPostId = result.id();
    call.revealedAt = policy.utcNow();
    call.revision++;
    calls.updateById(call);
    return detail(circleId, id, userId, null);
  }

  private MemoryCall lock(Long circleId, Long id, Long userId) {
    access.requireActive(circleId, userId);
    var call = calls.lockById(id);
    policy.requireVisible(call, circleId, userId);
    return call;
  }

  private Summary summary(MemoryCall call, Circle circle, Long userId) {
    boolean organizer = call.organizerId.equals(userId),
      closed = policy.closed(call),
      active = "ACTIVE".equals(circle.status);
    Long resultId =
      call.resultPostId != null &&
      access.canRead(postMapper.selectById(call.resultPostId), userId)
        ? call.resultPostId
        : null;
    return new Summary(
      call.id,
      call.circleId,
      access.userView(users.selectById(call.organizerId), userId),
      call.title,
      call.prompt,
      call.deadline.toInstant(ZoneOffset.UTC),
      call.revealMode,
      call.revealedAt != null ? "REVEALED" : closed ? "CLOSED" : "OPEN",
      call.revision,
      resultId,
      active && !closed,
      active &&
        organizer &&
        !closed &&
        "IMMEDIATE".equals(call.revealMode) &&
        submissions.selectCount(
          new QueryWrapper<MemoryCallSubmission>().eq("call_id", call.id)
        ) == 0,
      active && organizer && !closed,
      active && organizer && closed && call.revealedAt == null
    );
  }

  private SubmissionView view(MemoryCallSubmission submission, Long userId) {
    return new SubmissionView(
      submission.id,
      access.userView(users.selectById(submission.authorId), userId),
      submission.body,
      submission.revision,
      submission.createdAt.toInstant(ZoneOffset.UTC),
      submission.updatedAt.toInstant(ZoneOffset.UTC),
      media.submissionImages(submission.id, userId)
    );
  }

  private void validate(
    String title,
    String prompt,
    Instant deadline,
    String mode
  ) {
    if (
      title == null ||
      title.isBlank() ||
      title.length() > 100 ||
      prompt == null ||
      prompt.isBlank() ||
      prompt.length() > 2000
    ) throw ApiException.bad(
      "请填写标题和统一问题，标题最多 100 字，问题最多 2000 字"
    );
    if (
      deadline == null ||
      !deadline.isAfter(policy.now()) ||
      deadline.isAfter(policy.now().plus(Duration.ofDays(366)))
    ) throw ApiException.bad("请选择未来一年内的截止时间");
    if (
      !Set.of("IMMEDIATE", "SEALED").contains(mode == null ? "" : mode)
    ) throw ApiException.bad("请选择有效的揭晓方式");
  }

  private void requireOrganizer(MemoryCall call, Long userId) {
    if (!call.organizerId.equals(userId)) throw ApiException.forbidden();
  }

  private void version(Long expected, Long actual) {
    if (!Objects.equals(expected, actual)) throw conflict(
      "内容已被更新，请刷新后重试，避免覆盖其他修改"
    );
  }

  private ApiException conflict(String message) {
    return new ApiException(
      HttpStatus.CONFLICT,
      "MEMORY_CALL_CONFLICT",
      message
    );
  }
}
