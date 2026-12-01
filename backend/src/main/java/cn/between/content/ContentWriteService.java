package cn.between.content;

import cn.between.common.ApiException;
import cn.between.common.Views.*;
import cn.between.domain.ContentWriteOperation;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.MessageDigest;
import java.time.*;
import java.util.HexFormat;
import java.util.function.Supplier;
import java.util.function.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

/** 请求标识与业务写入原子提交，响应丢失时不重复创建。 */
@Service
public class ContentWriteService {
  private final AppUserMapper users;
  private final ContentWriteOperationMapper operations;
  private final DraftService drafts;
  private final PostService posts;
  private final ObjectMapper json;

  public ContentWriteService(AppUserMapper users, ContentWriteOperationMapper operations,
      DraftService drafts, PostService posts, ObjectMapper json) {
    this.users = users;
    this.operations = operations;
    this.drafts = drafts;
    this.posts = posts;
    this.json = json;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public DraftService.DraftView createDraft(Long userId, DraftController.Input input, String key) {
    return execute(userId, key, "DRAFT_CREATE", input,
      () -> drafts.create(userId, input), id -> drafts.detail(id, userId), DraftService.DraftView::id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView createPost(Long userId, PostInput input, String key) {
    return execute(userId, key, "POST_CREATE", input,
      () -> posts.create(userId, input), id -> posts.detail(id, userId).post(), PostView::id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView publishDraft(Long id, Long userId, Long revision, String key) {
    return execute(userId, key, "DRAFT_PUBLISH:" + id, revision,
      () -> drafts.publish(id, userId, revision), result -> posts.detail(result, userId).post(), PostView::id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView publishCollaborativeDraft(Long collaborationId, Long userId, DraftCollaborationService.PublishInput preview,
      String key, Supplier<PostView> publisher) {
    return execute(userId, key, "DRAFT_COLLAB_PUBLISH:" + collaborationId, preview,
      publisher, id -> posts.detail(id, userId).post(), PostView::id);
  }

  private <T> T execute(Long userId, String key, String operation, Object input,
      Supplier<T> write, Function<Long, T> read, Function<T, Long> resultId) {
    if (key == null) return write.get();
    if (!key.matches("[A-Za-z0-9_-]{8,100}")) throw ApiException.bad("操作标识无效，请重新打开草稿");
    if (users.lockById(userId) == null) throw ApiException.notFound();
    String fingerprint;
    try {
      fingerprint = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(input)));
    } catch (Exception ex) {
      throw new IllegalStateException("无法生成写入回执", ex);
    }
    var previous = operations.selectOne(new QueryWrapper<ContentWriteOperation>()
      .eq("author_id", userId).eq("request_key", key));
    if (previous != null) {
      if (!operation.equals(previous.operation) || !fingerprint.equals(previous.fingerprint))
        throw new ApiException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "这次操作标识已用于其他内容，请先确认上次操作结果");
      // 不返回历史快照；退圈、删除和审核后的读取权限仍由原服务检查。
      return read.apply(previous.resultId);
    }
    T result = write.get();
    var receipt = new ContentWriteOperation();
    receipt.authorId = userId;
    receipt.requestKey = key;
    receipt.operation = operation;
    receipt.fingerprint = fingerprint;
    receipt.resultId = resultId.apply(result);
    receipt.createdAt = LocalDateTime.now(Clock.systemUTC());
    operations.insert(receipt);
    return result;
  }
}
