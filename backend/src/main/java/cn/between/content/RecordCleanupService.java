package cn.between.content;

import cn.between.domain.*;
import cn.between.media.MediaStorage;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.io.IOException;
import java.time.*;
import org.slf4j.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class RecordCleanupService {
  private static final Logger log = LoggerFactory.getLogger(RecordCleanupService.class);
  private final RecordDeletionMapper deletions;
  private final RecordFileCleanupMapper files;
  private final MediaAssetMapper assets;
  private final ContentMentionMapper mentions;
  private final CircleMapper circles;
  private final MediaStorage storage;
  private final TransactionTemplate transaction;

  public RecordCleanupService(RecordDeletionMapper deletions, RecordFileCleanupMapper files,
      MediaAssetMapper assets, ContentMentionMapper mentions, CircleMapper circles, MediaStorage storage, org.springframework.transaction.PlatformTransactionManager manager) {
    this.deletions = deletions;
    this.files = files;
    this.assets = assets;
    this.mentions = mentions;
    this.circles = circles;
    this.storage = storage;
    this.transaction = new TransactionTemplate(manager);
    // 即使调用方有外层事务，文件清理也只能在本次数据库删除提交后开始。
    this.transaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  /** 每轮有上限；先提交数据库删除，再清理文件，避免回滚留下损坏的可恢复记录。 */
  public void scheduledCleanup() {
    try { cleanupExpired(); }
    catch (RuntimeException error) { log.warn("回收站清理失败，将在下轮重试", error); }
  }

  public int cleanupExpired() {
    var now = LocalDateTime.now(Clock.systemUTC());
    var expired = deletions.selectList(new QueryWrapper<RecordDeletion>().le("purge_after", now)
        .orderByAsc("post_id", "id").last("LIMIT 100"));
    int count = 0;
    for (var snapshot : expired) {
      try {
      var purged = transaction.execute(status -> {
        var parent = deletions.postIncludingDeleted(snapshot.postId);
        if (parent == null) return false;
        if (parent.circleId != null) circles.lockById(parent.circleId);
        var post = deletions.lockPost(snapshot.postId);
        if (post == null) return false;
        if (snapshot.contributionId != null) deletions.lockContribution(snapshot.contributionId);
        var deletion = deletions.lockById(snapshot.id);
        if (deletion == null || deletion.purgeAfter.isAfter(now)) return false;
        return purgeLocked(deletion);
      });
      if (Boolean.TRUE.equals(purged)) count++;
      } catch (RuntimeException error) {
        log.warn("单条回收站内容清理失败，已保留供下轮重试", error);
      }
    }
    // execute 返回时事务已提交；文件系统失败不会丢失重试条目。
    retryFiles();
    return count;
  }

  /** 调用方必须已按顺序锁定圈子、主记录、补充和本次删除记录，并置于同一事务。 */
  boolean purgeLocked(RecordDeletion deletion) {
    var q = new QueryWrapper<MediaAsset>().eq("post_id", deletion.postId);
    if (deletion.contributionId != null) q.eq("contribution_id", deletion.contributionId);
    var removedAssets = assets.selectList(q);
    int removed = deletion.contributionId == null ? deletions.purgePost(deletion.postId)
        : deletions.purgeContribution(deletion.contributionId);
    if (removed != 1) return false;
    for (var asset : removedAssets) {
      if (files.selectById(asset.storageKey) == null) {
        var file = new RecordFileCleanup();
        file.storageKey = asset.storageKey;
        file.createdAt = LocalDateTime.now(Clock.systemUTC());
        file.attempts = 0;
        files.insert(file);
      }
    }
    if (deletion.contributionId != null) {
      // 提及同时支持多类内容，补充外键无法级联，随补充在同一事务移除。
      mentions.delete(new QueryWrapper<ContentMention>().eq("post_id", deletion.postId)
          .eq("target_type", "CONTRIBUTION").eq("activity_id", deletion.contributionId));
    }
    return true;
  }

  void retryFilesAfterCommit() {
    org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
        new org.springframework.transaction.support.TransactionSynchronization() {
          @Override public void afterCommit() {
            // 数据库已经提交，清理异常不能把成功删除报告成失败。
            try { retryFiles(); }
            catch (RuntimeException error) { log.warn("图片清理已保留，将在下轮重试", error); }
          }
        });
  }

  public void retryFiles() {
    for (var snapshot : files.selectList(new QueryWrapper<RecordFileCleanup>()
        .orderByAsc("attempts", "created_at", "storage_key").last("LIMIT 200"))) {
      try {
      transaction.executeWithoutResult(status -> {
        var file = files.lockByKey(snapshot.storageKey);
        if (file == null) return;
        if (assets.selectCount(new QueryWrapper<MediaAsset>().eq("storage_key", file.storageKey)) > 0) {
          files.deleteById(file.storageKey);
          return;
        }
        try {
          storage.delete(file.storageKey);
          files.deleteById(file.storageKey);
        } catch (IOException error) {
          files.update(null, new UpdateWrapper<RecordFileCleanup>().eq("storage_key", file.storageKey)
              .set("attempts", file.attempts + 1));
          log.warn("回收站图片清理失败，已保留重试任务");
        }
      });
      } catch (RuntimeException error) {
        log.warn("单张图片清理失败，已保留供下轮重试", error);
      }
    }
  }
}
