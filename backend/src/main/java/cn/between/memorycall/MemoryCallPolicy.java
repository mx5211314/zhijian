package cn.between.memorycall;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import java.time.*;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

/** 投稿列表与媒体直链复用同一权限，不能只在页面隐藏密封内容。 */
@Service
public class MemoryCallPolicy {

  private final MemoryCallMapper calls;
  private final MemoryCallSubmissionMapper submissions;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final Clock clock;

  public MemoryCallPolicy(
    MemoryCallMapper calls,
    MemoryCallSubmissionMapper submissions,
    AccessPolicy access,
    BlockPolicy blocks,
    @Qualifier("memoryCallClock") Clock clock
  ) {
    this.calls = calls;
    this.submissions = submissions;
    this.access = access;
    this.blocks = blocks;
    this.clock = clock;
  }

  public Instant now() {
    return clock.instant();
  }

  public LocalDateTime utcNow() {
    return LocalDateTime.ofInstant(now(), ZoneOffset.UTC);
  }

  public boolean closed(MemoryCall call) {
    return (
      call.closedAt != null ||
      call.revealedAt != null ||
      !now().isBefore(call.deadline.toInstant(ZoneOffset.UTC))
    );
  }

  public MemoryCall require(Long circleId, Long id, Long viewerId) {
    access.requireCircle(circleId, viewerId);
    var call = calls.selectById(id);
    requireVisible(call, circleId, viewerId);
    return call;
  }

  public void requireVisible(MemoryCall call, Long circleId, Long viewerId) {
    if (
      call == null ||
      !circleId.equals(call.circleId) ||
      !blocks.visible(viewerId, call.organizerId)
    ) throw ApiException.notFound();
  }

  public boolean canRead(
    MemoryCall call,
    MemoryCallSubmission submission,
    Long viewerId
  ) {
    if (
      Boolean.TRUE.equals(submission.selected) ||
      !call.id.equals(submission.callId) ||
      !access.isMember(call.circleId, viewerId) ||
      !access.isMember(call.circleId, submission.authorId) ||
      !blocks.visible(viewerId, call.organizerId) ||
      !blocks.visible(viewerId, submission.authorId)
    ) return false;
    return (
      viewerId.equals(submission.authorId) ||
      "IMMEDIATE".equals(call.revealMode) ||
      (viewerId.equals(call.organizerId) && closed(call))
    );
  }

  public void requireMedia(Long submissionId, Long ownerId, Long viewerId) {
    var submission = submissions.selectById(submissionId);
    if (
      submission == null || !ownerId.equals(submission.authorId)
    ) throw ApiException.notFound();
    var call = calls.selectById(submission.callId);
    if (
      call == null || !canRead(call, submission, viewerId)
    ) throw ApiException.notFound();
  }
}
