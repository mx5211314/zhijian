package cn.between.filelibrary;

import static cn.between.filelibrary.FileLibraryContracts.*;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.*;
import org.springframework.web.multipart.MultipartFile;

@Service
public class FileLibraryService {

  private final CircleFileMapper files;
  private final CircleFileVersionMapper versions;
  private final CircleActivityMapper activities;
  private final PostMapper posts;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final LibraryFileStorage storage;
  private final LibraryFileValidator validator;
  private final ObjectMapper json;

  public FileLibraryService(
    CircleFileMapper files,
    CircleFileVersionMapper versions,
    CircleActivityMapper activities,
    PostMapper posts,
    AccessPolicy access,
    BlockPolicy blocks,
    LibraryFileStorage storage,
    LibraryFileValidator validator,
    ObjectMapper json
  ) {
    this.files = files;
    this.versions = versions;
    this.activities = activities;
    this.posts = posts;
    this.access = access;
    this.blocks = blocks;
    this.storage = storage;
    this.validator = validator;
    this.json = json;
  }

  /** 关联内容权限进入查询，使分页、详情和下载使用同一可见集合。 */
  private QueryWrapper<CircleFile> readable(Long circleId, Long userId) {
    var excluded = blocks.excludedSql(userId);
    return new QueryWrapper<CircleFile>()
      .eq("circle_id", circleId)
      .eq("deleted", false)
      .notInSql("creator_id", excluded)
      .apply(
        "EXISTS (SELECT 1 FROM circle_file_version v WHERE v.file_id=circle_file.id AND v.version_number=circle_file.current_version AND v.uploader_id NOT IN (" +
          excluded +
          "))"
      )
      .apply(
        "(post_id IS NULL OR EXISTS (SELECT 1 FROM post p WHERE p.id=circle_file.post_id AND p.circle_id=circle_file.circle_id AND p.visibility='CIRCLE' AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND p.author_id NOT IN (" +
          excluded +
          ")))"
      )
      .apply(
        "(activity_id IS NULL OR EXISTS (SELECT 1 FROM circle_activity a WHERE a.id=circle_file.activity_id AND a.circle_id=circle_file.circle_id AND a.creator_id NOT IN (" +
          excluded +
          ")))"
      );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public FilePage list(
    Long circleId,
    Long userId,
    String category,
    String search,
    Long cursor,
    Long postId,
    Long activityId
  ) {
    var circle = access.requireCircle(circleId, userId);
    positive(cursor);
    positive(postId);
    positive(activityId);
    validateLinks(circleId, userId, postId, activityId);
    var q = readable(circleId, userId);
    if (
      category != null && !category.isBlank() && !category.equals("all")
    ) q.eq("category", category(category));
    if (search != null && search.length() > 100) throw ApiException.bad(
      "搜索词最多 100 字"
    );
    if (search != null && !search.isBlank()) q.apply(
      "title LIKE {0} ESCAPE '!'",
      pattern(search)
    );
    if (cursor != null) q.lt("id", cursor);
    if (postId != null) q.eq("post_id", postId);
    if (activityId != null) q.eq("activity_id", activityId);
    var rows = files.selectList(q.orderByDesc("id").last("LIMIT 21"));
    var page = rows.subList(0, Math.min(rows.size(), 20));
    return new FilePage(
      page
        .stream()
        .map(row -> view(row, circle, userId))
        .toList(),
      rows.size() > 20 ? page.getLast().id : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public FileDetail detail(Long circleId, Long id, Long userId) {
    var circle = access.requireCircle(circleId, userId);
    var row = require(circleId, id, userId, false);
    var history = versions
      .selectList(
        new QueryWrapper<CircleFileVersion>()
          .eq("file_id", id)
          .notInSql("uploader_id", blocks.excludedSql(userId))
          .orderByDesc("version_number")
      )
      .stream()
      .map(v ->
        new VersionView(
          v.versionNumber,
          v.originalFilename,
          v.fileSize,
          v.contentType,
          v.note,
          v.createdAt,
          v.uploaderId,
          v.sha256
        )
      )
      .toList();
    return new FileDetail(view(row, circle, userId), history);
  }

  @Transactional(
    isolation = Isolation.READ_COMMITTED,
    rollbackFor = Exception.class
  )
  public FileView create(
    Long circleId,
    Long userId,
    MultipartFile upload,
    String title,
    String category,
    String description,
    String note,
    Long postId,
    Long activityId,
    String requestKey
  ) throws IOException {
    var circle = access.requireActive(circleId, userId);
    var meta = normalize(
      new Metadata(title, category, description, postId, activityId, 0L)
    );
    validateLinks(circleId, userId, postId, activityId);
    key(requestKey);
    note = note(note, false);
    var checked = validator.check(upload);
    String hash = fingerprint(
      List.of(meta, checked.filename(), checked.sha256(), note)
    );
    var existing = files.selectOne(
      new QueryWrapper<CircleFile>()
        .eq("circle_id", circleId)
        .eq("creator_id", userId)
        .eq("request_key", requestKey)
    );
    if (existing != null) {
      sameHash(existing.requestHash, hash);
      return view(
        require(circleId, existing.id, userId, false),
        circle,
        userId
      );
    }
    if (
      files.selectCount(
        new QueryWrapper<CircleFile>()
          .eq("circle_id", circleId)
          .eq("deleted", false)
      ) >= 500
    ) throw ApiException.bad("每个圈子最多保存 500 份文件");
    quota(circleId, checked.bytes().length);
    var row = new CircleFile();
    row.circleId = circleId;
    row.creatorId = userId;
    row.currentVersion = 1;
    row.revision = 0L;
    row.deleted = false;
    row.requestKey = requestKey;
    row.requestHash = hash;
    row.createdAt = now();
    fill(row, meta);
    files.insert(row);
    saveVersion(row, userId, checked, note, requestKey, hash);
    return view(row, circle, userId);
  }

  @Transactional(
    isolation = Isolation.READ_COMMITTED,
    rollbackFor = Exception.class
  )
  public FileView addVersion(
    Long circleId,
    Long id,
    Long userId,
    MultipartFile upload,
    String note,
    Long revision,
    String requestKey
  ) throws IOException {
    var circle = access.requireActive(circleId, userId);
    var row = require(circleId, id, userId, true);
    manage(row, userId);
    key(requestKey);
    note = note(note, true);
    if (revision == null || revision < 0) throw ApiException.bad(
      "文件版本无效"
    );
    var checked = validator.check(upload);
    String hash = fingerprint(
      List.of(revision, checked.filename(), checked.sha256(), note)
    );
    var existing = versions.selectOne(
      new QueryWrapper<CircleFileVersion>()
        .eq("file_id", id)
        .eq("uploader_id", userId)
        .eq("request_key", requestKey)
    );
    if (existing != null) {
      sameHash(existing.requestHash, hash);
      return view(row, circle, userId);
    }
    revision(row, revision);
    if (row.currentVersion >= 50) throw ApiException.bad(
      "一份文件最多保留 50 个版本，请另建资料"
    );
    quota(circleId, checked.bytes().length);
    row.currentVersion++;
    row.revision++;
    row.updatedAt = now();
    saveVersion(row, userId, checked, note, requestKey, hash);
    files.updateById(row);
    return view(row, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public FileView edit(Long circleId, Long id, Long userId, Metadata input) {
    var circle = access.requireActive(circleId, userId);
    var row = require(circleId, id, userId, true);
    manage(row, userId);
    var meta = normalize(input);
    revision(row, meta.revision());
    validateLinks(circleId, userId, meta.postId(), meta.activityId());
    fill(row, meta);
    row.revision++;
    files.updateById(row);
    return view(row, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void delete(Long circleId, Long id, Long userId, Long revision) {
    access.requireActive(circleId, userId);
    var row = require(circleId, id, userId, true);
    manage(row, userId);
    revision(row, revision);
    row.deleted = true;
    row.revision++;
    row.updatedAt = now();
    files.updateById(row);
  }

  public record Download(
    Resource resource,
    String filename,
    String contentType,
    long size
  ) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Download download(Long circleId, Long id, Long userId, Integer number)
    throws IOException {
    return downloadResource(circleId, id, userId, number, true);
  }

  /** 账号导出复用原权限；缺失文件交给流读取报错，避免误作无权限而静默漏导。 */
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Download downloadForExport(Long circleId, Long id, Long userId, Integer number)
      throws IOException {
    return downloadResource(circleId, id, userId, number, false);
  }

  private Download downloadResource(Long circleId, Long id, Long userId, Integer number, boolean requireFile)
      throws IOException {
    access.requireCircle(circleId, userId);
    var row = require(circleId, id, userId, false);
    if (number != null && number < 1) throw ApiException.bad("文件版本无效");
    var version = versions.selectOne(
      new QueryWrapper<CircleFileVersion>()
        .eq("file_id", id)
        .eq("version_number", number == null ? row.currentVersion : number)
        .notInSql("uploader_id", blocks.excludedSql(userId))
    );
    if (version == null) throw ApiException.notFound();
    var resource = storage.read(version.storageKey);
    if (requireFile && !resource.exists()) throw ApiException.notFound();
    return new Download(
      resource,
      version.originalFilename,
      version.contentType,
      version.fileSize
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ReferencePage references(
    Long circleId,
    Long userId,
    String kind,
    String search,
    Long cursor
  ) {
    access.requireCircle(circleId, userId);
    positive(cursor);
    if (search != null && search.length() > 100) throw ApiException.bad(
      "搜索词最多 100 字"
    );
    List<Reference> rows;
    if ("post".equals(kind)) {
      var q = new QueryWrapper<Post>()
        .eq("circle_id", circleId)
        .eq("visibility", "CIRCLE")
        .eq("moderation_hidden", false)
        .notInSql("author_id", blocks.excludedSql(userId))
        .apply(
          "(title LIKE {0} ESCAPE '!' OR body LIKE {0} ESCAPE '!')",
          pattern(search)
        );
      if (cursor != null) q.lt("id", cursor);
      rows = posts
        .selectList(q.orderByDesc("id").last("LIMIT 21"))
        .stream()
        .map(this::postReference)
        .toList();
    } else if ("activity".equals(kind)) {
      var q = new QueryWrapper<CircleActivity>()
        .eq("circle_id", circleId)
        .notInSql("creator_id", blocks.excludedSql(userId))
        .apply("title LIKE {0} ESCAPE '!'", pattern(search));
      if (cursor != null) q.lt("id", cursor);
      rows = activities
        .selectList(q.orderByDesc("id").last("LIMIT 21"))
        .stream()
        .map(this::activityReference)
        .toList();
    } else throw ApiException.bad("请选择记录或活动");
    var page = rows.subList(0, Math.min(rows.size(), 20));
    return new ReferencePage(
      page,
      rows.size() > 20 ? page.getLast().id() : null
    );
  }

  private CircleFile require(
    Long circleId,
    Long id,
    Long userId,
    boolean lock
  ) {
    if (lock) files.lockById(id);
    var row = files.selectOne(readable(circleId, userId).eq("id", id));
    if (row == null) throw ApiException.notFound();
    return row;
  }

  private FileView view(CircleFile row, Circle circle, Long userId) {
    var v = versions.selectOne(
      new QueryWrapper<CircleFileVersion>()
        .eq("file_id", row.id)
        .eq("version_number", row.currentVersion)
    );
    if (v == null) throw ApiException.notFound();
    return new FileView(
      row.id,
      row.circleId,
      row.creatorId,
      row.title,
      row.category,
      row.description,
      row.currentVersion,
      row.revision,
      v.originalFilename,
      v.fileSize,
      v.contentType,
      row.updatedAt,
      v.note,
      row.postId == null ? null : postReference(posts.selectById(row.postId)),
      row.activityId == null
        ? null
        : activityReference(activities.selectById(row.activityId)),
      "ACTIVE".equals(circle.status) &&
        (row.creatorId.equals(userId) || access.isManager(circle.id, userId))
    );
  }

  private Reference postReference(Post post) {
    if (post == null) return null;
    String text =
      post.title == null || post.title.isBlank()
        ? Objects.toString(post.body, "")
        : post.title;
    return new Reference(
      post.id,
      text.substring(0, Math.min(60, text.length())),
      "post"
    );
  }

  private Reference activityReference(CircleActivity activity) {
    return activity == null
      ? null
      : new Reference(activity.id, activity.title, "activity");
  }

  private void validateLinks(
    Long circleId,
    Long userId,
    Long postId,
    Long activityId
  ) {
    positive(postId);
    positive(activityId);
    if (postId != null) {
      var p = access.requirePost(postId, userId);
      if (
        !"CIRCLE".equals(p.visibility) || !circleId.equals(p.circleId)
      ) throw ApiException.notFound();
    }
    if (activityId != null) {
      var a = activities.selectById(activityId);
      if (
        a == null ||
        !circleId.equals(a.circleId) ||
        !blocks.visible(userId, a.creatorId)
      ) throw ApiException.notFound();
    }
  }

  private void saveVersion(
    CircleFile row,
    Long userId,
    LibraryFileValidator.Checked checked,
    String note,
    String key,
    String hash
  ) throws IOException {
    String storageKey = UUID.randomUUID() + ".bin";
    // 在写文件前注册补偿，连部分写入失败也会清理。
    TransactionSynchronizationManager.registerSynchronization(
      new TransactionSynchronization() {
        @Override
        public void afterCompletion(int status) {
          if (status != STATUS_COMMITTED) try {
            storage.delete(storageKey);
          } catch (IOException ignored) {}
        }
      }
    );
    storage.write(storageKey, checked.bytes());
    var v = new CircleFileVersion();
    v.fileId = row.id;
    v.versionNumber = row.currentVersion;
    v.uploaderId = userId;
    v.originalFilename = checked.filename();
    v.storageKey = storageKey;
    v.contentType = checked.contentType();
    v.fileSize = (long) checked.bytes().length;
    v.sha256 = checked.sha256();
    v.note = note;
    v.requestKey = key;
    v.requestHash = hash;
    v.createdAt = now();
    versions.insert(v);
  }

  private Metadata normalize(Metadata m) {
    if (
      m == null ||
      m.title() == null ||
      m.title().isBlank() ||
      m.title().length() > 120 ||
      m.description() == null ||
      m.description().length() > 2000 ||
      m.revision() == null ||
      m.revision() < 0
    ) throw ApiException.bad(
      "文件标题最多 120 字、说明最多 2000 字，请同时提供有效版本"
    );
    positive(m.postId());
    positive(m.activityId());
    return new Metadata(
      m.title().strip(),
      category(m.category()),
      m.description().strip(),
      m.postId(),
      m.activityId(),
      m.revision()
    );
  }

  private void fill(CircleFile row, Metadata meta) {
    row.title = meta.title();
    row.category = meta.category();
    row.description = meta.description();
    row.postId = meta.postId();
    row.activityId = meta.activityId();
    row.updatedAt = now();
  }

  private void manage(CircleFile row, Long userId) {
    if (
      !row.creatorId.equals(userId) && !access.isManager(row.circleId, userId)
    ) throw ApiException.forbidden();
  }

  private void revision(CircleFile row, Long expected) {
    if (!Objects.equals(row.revision, expected)) throw changed();
  }

  private String category(String value) {
    if (
      value == null ||
      !Set.of("ITINERARY", "GUIDE", "RECEIPT", "REFERENCE").contains(value)
    ) throw ApiException.bad("请选择行程、攻略、票据或资料");
    return value;
  }

  private String note(String value, boolean required) {
    String n = Objects.toString(value, "").strip();
    if (n.length() > 1000 || (required && n.isBlank())) throw ApiException.bad(
      "请填写 1000 字以内的版本更新说明"
    );
    return n;
  }

  private void key(String value) {
    try {
      if (
        !UUID.fromString(value).toString().equals(value)
      ) throw new IllegalArgumentException();
    } catch (RuntimeException e) {
      throw ApiException.bad("上传请求标识无效，请重新打开上传窗口");
    }
  }

  private void quota(Long circleId, int extra) {
    if (
      versions.circleBytes(circleId) + extra > 512L * 1024 * 1024
    ) throw new ApiException(
      HttpStatus.PAYLOAD_TOO_LARGE,
      "FILE_STORAGE_QUOTA",
      "这个圈子的文件空间已达 512 MB（含历史版本）"
    );
  }

  private void positive(Long id) {
    if (id != null && id < 1) throw ApiException.bad("内容编号或分页位置无效");
  }

  private String pattern(String value) {
    return (
      "%" +
      Objects.toString(value, "")
        .strip()
        .replace("!", "!!")
        .replace("%", "!%")
        .replace("_", "!_") +
      "%"
    );
  }

  private String fingerprint(Object value) {
    try {
      return LibraryFileValidator.sha256(
        json.writeValueAsString(value).getBytes(StandardCharsets.UTF_8)
      );
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  private void sameHash(String old, String current) {
    if (!Objects.equals(old, current)) throw changed();
  }

  private ApiException changed() {
    return new ApiException(
      HttpStatus.CONFLICT,
      "FILE_CHANGED",
      "文件已更新或上传请求内容发生变化，请刷新后再试"
    );
  }

  private LocalDateTime now() {
    return LocalDateTime.now(Clock.systemUTC());
  }
}
