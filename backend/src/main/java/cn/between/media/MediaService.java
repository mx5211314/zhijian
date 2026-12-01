package cn.between.media;

import cn.between.circle.AccessPolicy;
import cn.between.common.*;
import cn.between.common.Views.MediaView;
import cn.between.config.AppProperties;
import cn.between.domain.DraftMedia;
import cn.between.domain.MediaAsset;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.DraftMediaMapper;
import cn.between.persistence.MediaAssetMapper;
import cn.between.persistence.UploadDayUsageMapper;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.io.*;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MediaService {

  private final MediaAssetMapper assets;
  private final MediaStorage storage;
  private final AccessPolicy access;
  private final AppProperties properties;
  private final DraftMediaMapper draftMedia;
  private final BlockPolicy blocks;
  private final UploadGuard uploadGuard;
  private final UploadLimits uploadLimits;
  private final AppUserMapper users;
  private final UploadDayUsageMapper dailyUsage;
  private final cn.between.capsule.CapsulePolicy capsules;
  private final cn.between.memorycall.MemoryCallPolicy memoryCalls;

  public MediaService(
    MediaAssetMapper assets,
    MediaStorage storage,
    AccessPolicy access,
    AppProperties properties,
    DraftMediaMapper draftMedia,
    BlockPolicy blocks,
    UploadGuard uploadGuard,
    UploadLimits uploadLimits,
    AppUserMapper users,
    UploadDayUsageMapper dailyUsage,
    cn.between.capsule.CapsulePolicy capsules,
    cn.between.memorycall.MemoryCallPolicy memoryCalls
  ) {
    this.assets = assets;
    this.storage = storage;
    this.access = access;
    this.properties = properties;
    this.draftMedia = draftMedia;
    this.blocks = blocks;
    this.uploadGuard = uploadGuard;
    this.uploadLimits = uploadLimits;
    this.users = users;
    this.dailyUsage = dailyUsage;
    this.capsules = capsules;
    this.memoryCalls = memoryCalls;
  }

  @Transactional(rollbackFor = IOException.class)
  public MediaView upload(Long userId, MultipartFile file) throws IOException {
    uploadGuard.acquire();
    try {
      return decodeAndSave(userId, file);
    } finally {
      uploadGuard.release();
    }
  }

  private MediaView decodeAndSave(Long userId, MultipartFile file)
    throws IOException {
    var encoded = ImageSanitizer.encode(file, properties);
    var bytes = encoded.bytes();
    var extension = encoded.extension();
    // 锁住同账号再核对字节与数量，避免并发上传分别通过配额检查。
    if (users.lockById(userId) == null) throw ApiException.notFound();
    var day = java.time.LocalDate.now(java.time.Clock.systemUTC());
    var usage = assets.ownerUsage(userId);
    if (
      usage.bytes() + bytes.length > uploadLimits.getMaxOwnerBytes()
    ) throw new ApiException(
      org.springframework.http.HttpStatus.PAYLOAD_TOO_LARGE,
      "STORAGE_QUOTA",
      "照片存储空间已满，请先整理不需要的记录或草稿"
    );
    if (dailyUsage.count(userId, day) >= uploadLimits.getMaxDailyImages()) throw new ApiException(
      org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
      "UPLOAD_QUOTA",
      "今天上传的照片已达上限，请在配额重置后再试"
    );
    if (usage.pending() >= uploadLimits.getMaxPendingImages()) throw new ApiException(
      org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
      "UPLOAD_QUOTA",
      "未发布照片数量已达上限，请先整理不需要的照片或草稿"
    );
    String id = UUID.randomUUID().toString(),
      key = id + "." + extension;
    storage.write(key, bytes);
    TransactionSynchronizationManager.registerSynchronization(
      new TransactionSynchronization() {
        @Override
        public void afterCompletion(int status) {
          if (status != STATUS_COMMITTED) try {
            storage.delete(key);
          } catch (IOException ignored) {}
        }
      }
    );
    var asset = new MediaAsset();
    asset.id = id;
    asset.ownerId = userId;
    asset.storageKey = key;
    asset.contentType = extension.equals("png")
      ? "image/png"
      : "image/jpeg";
    asset.fileSize = (long) bytes.length;
    asset.width = encoded.width();
    asset.height = encoded.height();
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    assets.insert(asset);
    dailyUsage.increment(userId, day, bytes.length);
    return view(asset);
  }

  public List<MediaView> images(Long postId, Long contributionId, Long userId) {
    if (contributionId != null) access.requireContribution(
      contributionId,
      postId,
      userId
    );
    var query = new QueryWrapper<MediaAsset>()
      .eq("post_id", postId)
      .and(w ->
        w
          .eq("owner_id", userId)
          .or()
          .notInSql("owner_id", blocks.excludedSql(userId))
      );
    if (contributionId == null) query.isNull("contribution_id");
    else query.eq("contribution_id", contributionId);
    return assets
      .selectList(query.orderByAsc("sort_index", "created_at", "id"))
      .stream()
      .map(this::view)
      .toList();
  }

  public void attach(
    Long ownerId,
    Long postId,
    Long contributionId,
    List<String> ids
  ) {
    if (ids == null) return;
    validateIds(ids);
    var locked = lockAssets(ids);
    for (var id : ids) {
      requirePending(locked.get(id), id, ownerId, null);
      var update = new UpdateWrapper<MediaAsset>()
        .eq("id", id)
        .eq("owner_id", ownerId)
        .isNull("post_id")
        .set("post_id", postId)
        .set("sort_index", ids.indexOf(id));
      if (contributionId != null) update.set("contribution_id", contributionId);
      if (assets.update(null, update) != 1) throw ApiException.bad(
        "图片不属于你，或已经被其他记录使用"
      );
    }
  }

  public MediaAsset readable(String id, Long userId) {
    var asset = assets.selectById(id);
    if (asset == null) throw ApiException.notFound();
    if (asset.memoryCallSubmissionId != null) {
      memoryCalls.requireMedia(asset.memoryCallSubmissionId, asset.ownerId, userId);
    } else if (asset.capsuleEntryId != null) {
      capsules.requireMedia(asset.capsuleEntryId, userId);
    } else if (asset.profileCoverUserId != null) {
      var owner = users.selectById(asset.profileCoverUserId);
      if (
        owner == null ||
        !id.equals(owner.profileCoverMediaId) ||
        !access.canReadAvatar(asset.profileCoverUserId, userId)
      ) throw ApiException.notFound();
    } else if (asset.avatarUserId != null) {
      var owner = users.selectById(asset.avatarUserId);
      if (
        owner == null ||
        !id.equals(owner.avatarMediaId) ||
        !access.canReadAvatar(asset.avatarUserId, userId)
      ) throw ApiException.notFound();
    } else if (asset.coverCircleId != null) {
      var circle = access.requireCircle(asset.coverCircleId, userId);
      if (!id.equals(circle.coverMediaId)) throw ApiException.notFound();
      if (!blocks.visible(userId, asset.ownerId)) throw ApiException.notFound();
    } else if (asset.postId == null) {
      if (!asset.ownerId.equals(userId)) throw ApiException.notFound();
    } else {
      access.requirePost(asset.postId, userId);
      if (!blocks.visible(userId, asset.ownerId)) throw ApiException.notFound();
      if (asset.contributionId != null) {
        access.requireContribution(asset.contributionId, asset.postId, userId);
      }
    }
    return asset;
  }

  public MediaView view(MediaAsset asset) {
    return new MediaView(
      asset.id,
      "/api/media/" + asset.id,
      asset.width,
      asset.height,
      asset.caption == null ? "" : asset.caption
    );
  }

  /** 调用方已鉴权草稿所有权；这里再核对每张图片仍未发布且属于作者。 */
  public List<MediaView> draftImages(Long ownerId, Long draftId) {
    return draftMedia
      .imageIds(draftId)
      .stream()
      .map(assets::selectById)
      .filter(
        asset ->
          asset != null &&
          ownerId.equals(asset.ownerId) &&
          asset.postId == null &&
          asset.avatarUserId == null &&
          asset.profileCoverUserId == null &&
          asset.capsuleEntryId == null &&
          asset.memoryCallSubmissionId == null &&
          asset.coverCircleId == null
      )
      .map(this::view)
      .toList();
  }

  /** 草稿更新和删除复用同一流程；被移除的图片在事务提交后清理。 */
  public void replaceDraft(Long draftId, Long ownerId, List<String> ids) {
    validateIds(ids);
    var previous = draftMedia.imageIds(draftId);
    var all = new ArrayList<>(previous);
    all.addAll(ids);
    var locked = lockAssets(all);
    for (var id : ids) requirePending(locked.get(id), id, ownerId, draftId);
    draftMedia.deleteForDraft(draftId);
    for (var id : ids) {
      var link = new DraftMedia();
      link.draftId = draftId;
      link.mediaId = id;
      link.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
      draftMedia.insert(link);
    }
    var removed = previous
      .stream()
      .filter(id -> !ids.contains(id))
      .map(locked::get)
      .filter(
        asset ->
          asset != null &&
          ownerId.equals(asset.ownerId) &&
          asset.postId == null &&
          asset.avatarUserId == null &&
          asset.profileCoverUserId == null &&
          asset.capsuleEntryId == null &&
          asset.memoryCallSubmissionId == null &&
          asset.coverCircleId == null
      )
      .toList();
    for (var asset : removed) assets.deleteById(asset.id);
    deleteFilesAfterCommit(removed);
  }

  /** 必须在绑定/替换的同一事务内调用；只操作本次已鉴权的照片集合。 */
  public void organize(Long ownerId, List<String> ids, Map<String, String> captions) {
    validateIds(ids);
    if (captions != null && (captions.size() > 6 || !ids.containsAll(captions.keySet()) ||
        captions.values().stream().anyMatch(value -> value == null || value.length() > 300)))
      throw ApiException.bad("照片说明最多 300 个字符，且只能填写本次选择的照片");
    for (int index = 0; index < ids.size(); index++) {
      String id = ids.get(index);
      var update = new UpdateWrapper<MediaAsset>().eq("id", id).eq("owner_id", ownerId).set("sort_index", index);
      if (captions != null && captions.containsKey(id)) update.set("caption", captions.get(id).strip());
      if (assets.update(null, update) != 1) throw ApiException.bad("照片已不可用或不属于你");
    }
  }

  /** 同一事务内释放草稿引用，再交给发布流程绑定，失败时引用随事务恢复。 */
  public List<String> takeDraftImages(Long draftId, Long ownerId) {
    var ids = draftMedia.imageIds(draftId);
    var locked = lockAssets(ids);
    for (var id : ids) requirePending(locked.get(id), id, ownerId, draftId);
    draftMedia.deleteForDraft(draftId);
    return ids;
  }

  private Map<String, MediaAsset> lockAssets(List<String> ids) {
    var locked = new HashMap<String, MediaAsset>();
    // 统一按主键排序加锁，不让两次并发上传、替换或发布反向加锁。
    for (var id : new TreeSet<>(ids)) locked.put(id, assets.lockById(id));
    return locked;
  }

  private void requirePending(
    MediaAsset asset,
    String id,
    Long ownerId,
    Long allowedDraft
  ) {
    if (
      asset == null ||
      !ownerId.equals(asset.ownerId) ||
      asset.postId != null ||
      asset.coverCircleId != null ||
      asset.avatarUserId != null ||
      asset.profileCoverUserId != null ||
      asset.capsuleEntryId != null ||
      asset.memoryCallSubmissionId != null ||
      asset.contributionId != null
    ) {
      throw ApiException.bad("照片已不可用或不属于你，请重新选择");
    }
    var linkedDraft = draftMedia.lockDraftId(id);
    if (
      linkedDraft != null && !linkedDraft.equals(allowedDraft)
    ) throw ApiException.bad("照片已被另一份草稿占用，请重新选择");
  }

  /** 调用方已鉴权投稿；读取时仍使用同一媒体权限检查。 */
  public List<MediaView> submissionImages(Long submissionId, Long userId) {
    return assets
      .selectList(
        new QueryWrapper<MediaAsset>()
          .eq("memory_call_submission_id", submissionId)
          .orderByAsc("sort_index", "created_at", "id")
      )
      .stream()
      .map(asset -> view(readable(asset.id, userId)))
      .toList();
  }

  /** 与普通发布共用图片行锁，阻止密封照片被草稿、封面或动态抢用。 */
  public void replaceSubmission(
    Long submissionId,
    Long ownerId,
    List<String> ids
  ) {
    validateIds(ids);
    if (ids.size() > 3) throw ApiException.bad("每份投稿最多 3 张照片");
    var previous = assets.selectList(
      new QueryWrapper<MediaAsset>().eq(
        "memory_call_submission_id",
        submissionId
      )
    );
    var all = new ArrayList<>(ids);
    previous.forEach(asset -> all.add(asset.id));
    var locked = lockAssets(all);
    for (var id : ids) {
      var asset = locked.get(id);
      if (
        asset == null || !ownerId.equals(asset.ownerId)
      ) throw ApiException.bad("照片已不可用或不属于你");
      if (!submissionId.equals(asset.memoryCallSubmissionId)) requirePending(
        asset,
        id,
        ownerId,
        null
      );
      if (
        assets.update(
          null,
          new UpdateWrapper<MediaAsset>()
            .eq("id", id)
            .eq("owner_id", ownerId)
            .set("memory_call_submission_id", submissionId)
            .set("sort_index", ids.indexOf(id))
        ) != 1
      ) throw ApiException.bad("照片已不可用");
    }
    var removed = previous
      .stream()
      .filter(asset -> !ids.contains(asset.id))
      .toList();
    for (var asset : removed) assets.deleteById(asset.id);
    deleteFilesAfterCommit(removed);
  }

  /** 先释放投稿占用，再由同一事务绑定对应原作者的共同补充。 */
  public List<String> takeSubmissionImages(Long submissionId, Long ownerId) {
    var images = assets.selectList(
      new QueryWrapper<MediaAsset>()
        .eq("memory_call_submission_id", submissionId)
        .orderByAsc("sort_index", "created_at", "id")
    );
    var ids = images
      .stream()
      .map(asset -> asset.id)
      .toList();
    var locked = lockAssets(ids);
    for (var id : ids) {
      var asset = locked.get(id);
      if (
        asset == null ||
        !ownerId.equals(asset.ownerId) ||
        !submissionId.equals(asset.memoryCallSubmissionId)
      ) throw ApiException.bad("投稿照片已变更，请刷新后重试");
      assets.update(
        null,
        new UpdateWrapper<MediaAsset>()
          .eq("id", id)
          .set("memory_call_submission_id", null)
      );
    }
    return ids;
  }

  /** 只替换当前主记录或当前补充的图片，不触及朋友的其他贡献。调用方必须开启事务。 */
  public void replace(
    Long ownerId,
    Long postId,
    Long contributionId,
    List<String> ids
  ) {
    validateIds(ids);
    var query = new QueryWrapper<MediaAsset>().eq("post_id", postId);
    if (contributionId == null) query.isNull("contribution_id");
    else query.eq("contribution_id", contributionId);
    var old = assets.selectList(query);
    var existing = old
      .stream()
      .map(asset -> asset.id)
      .collect(Collectors.toSet());
    var additions = ids
      .stream()
      .filter(id -> !existing.contains(id))
      .toList();
    attach(ownerId, postId, contributionId, additions);
    var removed = old
      .stream()
      .filter(asset -> !ids.contains(asset.id))
      .toList();
    for (var asset : removed) assets.deleteById(asset.id);
    deleteFilesAfterCommit(removed);
  }

  private void deleteFilesAfterCommit(List<MediaAsset> removed) {
    if (removed.isEmpty()) return;
    TransactionSynchronizationManager.registerSynchronization(
      new TransactionSynchronization() {
        @Override
        public void afterCommit() {
          for (var asset : removed)
            try {
              // 同一文件可能仍被另一条媒体元数据引用，不能随本次移除一起删除。
              if (assets.selectCount(new QueryWrapper<MediaAsset>().eq("storage_key", asset.storageKey)) > 0) continue;
              storage.delete(asset.storageKey);
            } catch (IOException ignored) {
              /* 文件删除失败不影响已提交的数据库变更。 */
            }
        }
      }
    );
  }

  /** 调用方已锁圈子并核对管理权限；封面不可与草稿或帖子共享同一元数据。 */
  public void setCircleCover(
    Long circleId,
    Long userId,
    String previousId,
    String nextId
  ) {
    var ids = new ArrayList<String>();
    if (previousId != null) ids.add(previousId);
    if (nextId != null) ids.add(nextId);
    var locked = lockAssets(ids);
    if (Objects.equals(previousId, nextId)) {
      if (
        nextId != null &&
        (locked.get(nextId) == null ||
          !circleId.equals(locked.get(nextId).coverCircleId))
      ) throw ApiException.bad("封面已不可用，请重新上传");
      return;
    }
    if (nextId != null) {
      var next = locked.get(nextId);
      requirePending(next, nextId, userId, null);
      next.coverCircleId = circleId;
      assets.updateById(next);
    }
    if (previousId != null) {
      var previous = locked.get(previousId);
      if (previous != null && circleId.equals(previous.coverCircleId)) {
        assets.deleteById(previousId);
        deleteFilesAfterCommit(List.of(previous));
      }
    }
  }

  /** 调用方先锁本人账号；头像与内容媒体不能复用。 */
  public void setAvatar(Long userId, String previousId, String nextId) {
    var ids = new ArrayList<String>();
    if (previousId != null) ids.add(previousId);
    if (nextId != null) ids.add(nextId);
    var locked = lockAssets(ids);
    if (Objects.equals(previousId, nextId)) {
      if (
        nextId != null &&
        (locked.get(nextId) == null ||
          !userId.equals(locked.get(nextId).avatarUserId))
      ) throw ApiException.bad("头像已不可用，请重新上传");
      return;
    }
    if (nextId != null) requirePending(
      locked.get(nextId),
      nextId,
      userId,
      null
    );
    // 先解除用户引用，再释放旧头像独占索引；事务回滚会恢复全部引用。
    users.update(
      null,
      new UpdateWrapper<cn.between.domain.AppUser>()
        .eq("id", userId)
        .set("avatar_media_id", null)
    );
    if (previousId != null) {
      var previous = locked.get(previousId);
      if (previous != null && userId.equals(previous.avatarUserId)) {
        assets.deleteById(previousId);
        deleteFilesAfterCommit(List.of(previous));
      }
    }
    if (nextId != null) {
      var next = locked.get(nextId);
      next.avatarUserId = userId;
      assets.updateById(next);
    }
    users.update(
      null,
      new UpdateWrapper<cn.between.domain.AppUser>()
        .eq("id", userId)
        .set("avatar_media_id", nextId)
    );
  }

  /** 调用方先锁本人账号；个人封面与头像、草稿和内容独占。 */
  public void setProfileCover(Long userId, String previousId, String nextId) {
    var ids = new ArrayList<String>();
    if (previousId != null) ids.add(previousId);
    if (nextId != null) ids.add(nextId);
    var locked = lockAssets(ids);
    if (Objects.equals(previousId, nextId)) {
      if (
        nextId != null &&
        (locked.get(nextId) == null ||
          !userId.equals(locked.get(nextId).profileCoverUserId))
      ) throw ApiException.bad("封面已不可用，请重新选择");
      return;
    }
    if (nextId != null) requirePending(
      locked.get(nextId),
      nextId,
      userId,
      null
    );
    users.update(
      null,
      new UpdateWrapper<cn.between.domain.AppUser>()
        .eq("id", userId)
        .set("profile_cover_media_id", null)
    );
    if (previousId != null) {
      var previous = locked.get(previousId);
      if (previous != null && userId.equals(previous.profileCoverUserId)) {
        assets.deleteById(previousId);
        deleteFilesAfterCommit(List.of(previous));
      }
    }
    if (nextId != null) {
      var next = locked.get(nextId);
      next.profileCoverUserId = userId;
      assets.updateById(next);
    }
    users.update(
      null,
      new UpdateWrapper<cn.between.domain.AppUser>()
        .eq("id", userId)
        .set("profile_cover_media_id", nextId)
    );
  }

  private static void validateIds(List<String> ids) {
    if (
      ids == null ||
      ids.size() > 6 ||
      ids.stream().anyMatch(id -> id == null || id.isBlank()) ||
      new HashSet<>(ids).size() != ids.size()
    ) throw ApiException.bad("每次最多选择 6 张不同图片");
  }

  public MediaStorage storage() {
    return storage;
  }
}
