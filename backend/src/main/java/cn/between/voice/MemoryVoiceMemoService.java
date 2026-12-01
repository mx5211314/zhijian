package cn.between.voice;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.io.IOException;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MemoryVoiceMemoService {
  private final MemoryVoiceMemoMapper memos;
  private final ContributionMapper contributions;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final CircleMapper circles;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public MemoryVoiceMemoService(MemoryVoiceMemoMapper memos, ContributionMapper contributions, AppUserMapper users,
      PostMapper posts, CircleMapper circles, AccessPolicy access, BlockPolicy blocks) {
    this.memos = memos; this.contributions = contributions; this.users = users; this.posts = posts;
    this.circles = circles; this.access = access; this.blocks = blocks;
  }

  public record Author(Long id, String displayName, String avatarColor) {}
  public record Memo(Long id, Long contributionId, Author author, String contentType, long fileSize,
      LocalDateTime createdAt, String audioUrl, boolean canDelete) {}

  public List<Memo> list(Long postId, Long viewerId) {
    var post = requireMemory(postId, viewerId);
    return memos.selectList(new QueryWrapper<MemoryVoiceMemo>().eq("post_id", postId).orderByAsc("id"))
      .stream().filter(m -> visible(m, post, viewerId)).map(m -> view(m, viewerId)).toList();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = IOException.class)
  public Memo upload(Long postId, Long viewerId, Long contributionId, MultipartFile file) throws IOException {
    var post = requireMemory(postId, viewerId);
    post = access.requireWritablePost(post.id, viewerId);
    requireMemoryShape(post);
    Long authorId = post.authorId;
    if (contributionId != null) {
      var contribution = contributions.lockById(contributionId);
      if (!visibleContribution(contribution, post.id, viewerId)) throw ApiException.notFound();
      authorId = contribution.authorId;
    }
    if (!authorId.equals(viewerId)) throw ApiException.forbidden();
    String key = contributionId == null ? "POST:" + postId : "CONTRIBUTION:" + contributionId;
    if (memos.selectCount(new QueryWrapper<MemoryVoiceMemo>().eq("target_key", key)) > 0)
      throw ApiException.bad("这里已经有一段语音，请先删除原语音");
    var audio = VoiceAudioValidator.validate(file);
    // 作者行锁覆盖所有圈子的当天配额，删除录音不改变计数。
    if (users.lockById(viewerId) == null) throw ApiException.notFound();
    var day = LocalDate.now(ZoneId.of("Asia/Shanghai"));
    var count = memos.dailyUploads(viewerId, day);
    if (count != null && count >= 10) throw ApiException.bad("今天已保存 10 段语音，明天再继续吧");
    if (count == null) memos.startDailyQuota(viewerId, day);
    else if (memos.incrementDailyQuota(viewerId, day) != 1) throw ApiException.bad("今天的语音保存次数已用完");
    var memo = new MemoryVoiceMemo();
    memo.postId = postId; memo.contributionId = contributionId; memo.authorId = viewerId; memo.targetKey = key;
    memo.contentType = audio.contentType(); memo.fileSize = (long) audio.bytes().length; memo.audioData = audio.bytes();
    memo.createdAt = LocalDateTime.now(Clock.systemUTC());
    memos.insert(memo);
    return view(memo, viewerId);
  }

  public MemoryVoiceMemo audio(Long postId, Long memoId, Long viewerId) {
    var post = requireMemory(postId, viewerId);
    var memo = requireMemo(post, memoId, viewerId);
    var audio = memos.withAudio(memo.id);
    if (audio == null || audio.audioData == null) throw ApiException.notFound();
    return audio;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void delete(Long postId, Long memoId, Long viewerId) {
    var snapshot = requireMemory(postId, viewerId);
    // 归档仍允许作者移除自己的录音；同成员变动使用圈子行锁。
    if (circles.lockById(snapshot.circleId) == null) throw ApiException.notFound();
    var post = posts.lockById(postId);
    if (!access.canRead(post, viewerId)) throw ApiException.notFound();
    requireMemoryShape(post);
    var memo = requireMemo(post, memoId, viewerId);
    if (!memo.authorId.equals(viewerId)) throw ApiException.forbidden();
    memos.deleteById(memo.id);
  }

  private Post requireMemory(Long id, Long viewerId) {
    var post = access.requirePost(id, viewerId);
    requireMemoryShape(post);
    access.requireCircle(post.circleId, viewerId);
    return post;
  }
  private void requireMemoryShape(Post post) {
    if (!"MEMORY".equals(post.kind) || !"CIRCLE".equals(post.visibility) || post.circleId == null)
      throw ApiException.notFound();
  }
  private MemoryVoiceMemo requireMemo(Post post, Long memoId, Long viewerId) {
    var memo = memos.selectById(memoId);
    if (memo == null || !post.id.equals(memo.postId) || !visible(memo, post, viewerId)) throw ApiException.notFound();
    return memo;
  }
  private boolean visible(MemoryVoiceMemo memo, Post post, Long viewerId) {
    if (!blocks.visible(viewerId, memo.authorId)) return false;
    if (memo.contributionId == null) return memo.authorId.equals(post.authorId);
    var contribution = contributions.selectById(memo.contributionId);
    return visibleContribution(contribution, post.id, viewerId) && memo.authorId.equals(contribution.authorId);
  }
  private boolean visibleContribution(Contribution c, Long postId, Long viewerId) {
    return c != null && postId.equals(c.postId) && !Boolean.TRUE.equals(c.deleted)
      && !Boolean.TRUE.equals(c.moderationHidden) && blocks.visible(viewerId, c.authorId);
  }
  private Memo view(MemoryVoiceMemo memo, Long viewerId) {
    var author = users.selectById(memo.authorId);
    return new Memo(memo.id, memo.contributionId, new Author(author.id, author.displayName, author.avatarColor),
      memo.contentType, memo.fileSize, memo.createdAt,
      "/api/posts/" + memo.postId + "/voice-memos/" + memo.id + "/audio", memo.authorId.equals(viewerId));
  }
}
