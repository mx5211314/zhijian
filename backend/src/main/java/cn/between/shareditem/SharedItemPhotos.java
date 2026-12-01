package cn.between.shareditem;

import cn.between.common.ApiException;
import cn.between.config.AppProperties;
import cn.between.domain.SharedItemPhoto;
import cn.between.media.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.core.io.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.*;
import org.springframework.web.multipart.MultipartFile;

/** 借还照片独立保存，每次读取由业务服务重新核对圈子与申请权限。 */
@Service
public class SharedItemPhotos {
  public record Prepared(byte[] bytes, String extension, int width, int height, String sha256) {}
  private final Path root;
  private final AppProperties properties;
  private final UploadGuard guard;
  private final UploadLimits limits;
  private final SharedItemPhotoMapper photos;
  private final AppUserMapper users;
  private final MediaAssetMapper assets;
  private final UploadDayUsageMapper usage;
  public SharedItemPhotos(AppProperties properties, UploadGuard guard, UploadLimits limits, SharedItemPhotoMapper photos,
      AppUserMapper users, MediaAssetMapper assets, UploadDayUsageMapper usage) throws IOException {
    this.properties=properties; this.guard=guard; this.limits=limits; this.photos=photos; this.users=users; this.assets=assets; this.usage=usage;
    root=Path.of(properties.mediaDirectory()).toAbsolutePath().normalize().resolve("shared-items");
    Files.createDirectories(root);
  }
  public List<Prepared> prepare(List<MultipartFile> files) throws IOException {
    if (files == null || files.isEmpty()) return List.of();
    if (files.size()>3) throw ApiException.bad("每次最多上传三张交接或物品照片");
    if (files.stream().mapToLong(MultipartFile::getSize).sum()>properties.maxImageBytes()) throw ApiException.bad("这组照片合计需在 8 MB 以内");
    guard.acquire();
    try {
      var result=new ArrayList<Prepared>();
      for (var file:files) {
        var encoded=ImageSanitizer.encode(file,properties);
        result.add(new Prepared(encoded.bytes(),encoded.extension(),encoded.width(),encoded.height(),sha(encoded.bytes())));
      }
      return result;
    } finally { guard.release(); }
  }
  public void save(Long itemId, Long handoverId, Long userId, List<Prepared> files) throws IOException {
    if (files.isEmpty()) return;
    if (users.lockById(userId)==null) throw ApiException.notFound();
    long ownBytes=photos.selectList(new QueryWrapper<SharedItemPhoto>().eq("uploader_id",userId)).stream().mapToLong(p->p.fileSize).sum();
    long added=files.stream().mapToLong(p->p.bytes.length).sum();
    if (assets.ownerUsage(userId).bytes()+ownBytes+added>limits.getMaxOwnerBytes())
      throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE,"STORAGE_QUOTA","照片存储空间已满，请先整理物品或照片");
    var day=LocalDate.now(Clock.systemUTC());
    if (usage.count(userId,day)+files.size()>limits.getMaxDailyImages())
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,"UPLOAD_QUOTA","今天上传的照片已达上限，请稍后再试");
    int index=0;
    for (var file:files) {
      var photo=new SharedItemPhoto(); photo.id=UUID.randomUUID().toString(); photo.itemId=itemId; photo.handoverId=handoverId; photo.uploaderId=userId;
      photo.storageKey=photo.id+"."+file.extension; photo.contentType=file.extension.equals("png")?"image/png":"image/jpeg";
      photo.fileSize=(long)file.bytes.length; photo.width=file.width; photo.height=file.height; photo.sortIndex=index++; photo.createdAt=SharedItemService.now();
      Files.write(path(photo.storageKey),file.bytes,StandardOpenOption.CREATE_NEW);
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override public void afterCompletion(int status) { if (status!=STATUS_COMMITTED) removeFile(photo.storageKey); }
      });
      photos.insert(photo); usage.increment(userId,day,photo.fileSize);
    }
  }
  public List<SharedItemPhoto> rows(Long itemId, Long handoverId) {
    var q=new QueryWrapper<SharedItemPhoto>().eq("item_id",itemId);
    if (handoverId==null) q.isNull("handover_id"); else q.eq("handover_id",handoverId);
    return photos.selectList(q.orderByAsc("sort_index","id"));
  }
  public void removeItemPhotos(Long itemId) {
    var old=rows(itemId,null);
    old.forEach(p->photos.deleteById(p.id));
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override public void afterCommit() { old.forEach(p->removeFile(p.storageKey)); }
    });
  }
  public Resource read(String key) throws IOException { return new FileSystemResource(path(key)); }
  private Path path(String key) throws IOException {
    if (key==null || !key.matches("[a-f0-9-]{36}[.](png|jpg)")) throw new IOException("非法文件标识");
    var path=root.resolve(key).normalize();
    if (!path.startsWith(root)) throw new IOException("文件路径越界");
    return path;
  }
  private void removeFile(String key) { try { Files.deleteIfExists(path(key)); } catch (IOException ignored) { /* 元数据已撤销，文件可在后续清理。 */ } }
  public static String sha(byte[] data) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data)); }
    catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}
