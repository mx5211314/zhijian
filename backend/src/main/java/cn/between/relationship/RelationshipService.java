package cn.between.relationship;

import static cn.between.relationship.RelationshipContracts.*;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.CursorPage;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import jakarta.validation.Validator;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class RelationshipService {
  private final RelationshipArchiveMapper archives;
  private final RelationshipEntryMapper entries;
  private final AppUserMapper users;
  private final CircleMemberMapper members;
  private final PostMapper posts;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final Validator validator;

  public RelationshipService(RelationshipArchiveMapper archives, RelationshipEntryMapper entries,
      AppUserMapper users, CircleMemberMapper members, PostMapper posts, AccessPolicy access,
      BlockPolicy blocks, Validator validator) {
    this.archives = archives; this.entries = entries; this.users = users; this.members = members;
    this.posts = posts; this.access = access; this.blocks = blocks; this.validator = validator;
  }

  @Transactional(readOnly = true)
  public CursorPage<ArchiveSummary> list(Long ownerId, String search, Long cursor, int limit) {
    pageInput(cursor, limit);
    if (search == null || search.length() > 80) throw ApiException.bad("搜索词最多 80 字");
    var query = new QueryWrapper<RelationshipArchive>().eq("owner_id", ownerId);
    // 固定按主键倒序，编辑不会造成跨页重复或漏项。
    if (!search.isBlank()) query.apply("LOCATE({0}, friend_name) > 0", search.trim());
    if (cursor != null) query.lt("id", cursor);
    var rows = archives.selectList(query.orderByDesc("id").last("LIMIT " + (limit + 1)));
    return new CursorPage<>(rows.stream().limit(limit).map(this::summary).toList(), next(rows, limit));
  }

  @Transactional(readOnly = true)
  public List<Person> people(Long ownerId) {
    var ids = access.circleIds(ownerId);
    if (ids.isEmpty()) return List.of();
    return members.selectList(new QueryWrapper<CircleMember>().in("circle_id", ids).ne("user_id", ownerId))
      .stream().map(m -> m.userId).distinct().filter(id -> blocks.visible(ownerId, id))
      .map(users::selectById).filter(Objects::nonNull).map(u -> new Person(u.id, u.displayName))
      .sorted(Comparator.comparing(Person::displayName).thenComparing(Person::id)).toList();
  }

  public ArchiveView create(Long ownerId, ArchiveInput input) {
    validate(input); date(input.firstMetOn());
    if (input.revision() != 0) throw stale();
    if (input.friendUserId() != null) requireLink(ownerId, input.friendUserId());
    if ("FRIEND".equals(input.meetingVisibility())) requireLink(ownerId, input.friendUserId());
    var a = new RelationshipArchive();
    a.ownerId = ownerId; a.friendName = input.friendName().trim(); a.friendUserId = input.friendUserId();
    a.firstMetOn = input.firstMetOn(); a.firstMetPlace = input.firstMetPlace().trim();
    a.meetingVisibility = input.meetingVisibility(); a.revision = 0L;
    a.createdAt = a.updatedAt = now();
    archives.insert(a);
    return view(a);
  }

  @Transactional(readOnly = true)
  public ArchiveView get(Long ownerId, Long id) { return view(owned(ownerId, id, false)); }

  public ArchiveView edit(Long ownerId, Long id, ArchiveInput input) {
    var a = owned(ownerId, id, true);
    validate(input); date(input.firstMetOn()); revision(a.revision, input.revision());
    boolean changed = !Objects.equals(a.friendUserId, input.friendUserId());
    if (changed && input.friendUserId() != null) requireLink(ownerId, input.friendUserId());
    if (!changed && "FRIEND".equals(input.meetingVisibility())) requireLink(ownerId, input.friendUserId());
    a.friendName = input.friendName().trim(); a.friendUserId = input.friendUserId();
    a.firstMetOn = input.firstMetOn(); a.firstMetPlace = input.firstMetPlace().trim();
    a.meetingVisibility = changed ? "PRIVATE" : input.meetingVisibility();
    if (changed) {
      // 换人等同撤回全部授权，并使其他浏览器中的旧条目修订号失效。
      entries.update(null, new UpdateWrapper<RelationshipEntry>().eq("archive_id", id)
        .set("visibility", "PRIVATE").set("updated_at", now()).setSql("revision = revision + 1"));
    }
    a.revision++; a.updatedAt = now(); archives.updateById(a);
    return view(a);
  }

  public void delete(Long ownerId, Long id) { archives.deleteById(owned(ownerId, id, true).id); }

  public EntryView addEntry(Long ownerId, Long id, EntryInput input) {
    var a = owned(ownerId, id, true);
    validateEntry(a, input);
    if (input.revision() != 0) throw stale();
    var e = new RelationshipEntry(); e.archiveId = id; e.revision = 0L; e.createdAt = now();
    fill(e, input); entries.insert(e); touch(a);
    return entry(e, a.ownerId);
  }

  public EntryView editEntry(Long ownerId, Long id, Long entryId, EntryInput input) {
    var a = owned(ownerId, id, true);
    var e = entryOwned(id, entryId);
    validateEntry(a, input); revision(e.revision, input.revision());
    fill(e, input); e.revision++; entries.updateById(e); touch(a);
    return entry(e, a.ownerId);
  }

  public void deleteEntry(Long ownerId, Long id, Long entryId) {
    var a = owned(ownerId, id, true);
    entries.deleteById(entryOwned(id, entryId).id); touch(a);
  }

  @Transactional(readOnly = true)
  public CursorPage<SharedRecord> records(Long ownerId, Long id, Long cursor, int limit) {
    var a = owned(ownerId, id, false); pageInput(cursor, limit);
    if (!linkAvailable(a.ownerId, a.friendUserId)) return new CursorPage<>(List.of(), null);
    var query = new QueryWrapper<Post>().eq("visibility", "CIRCLE").eq("moderation_hidden", false)
      .inSql("circle_id", "SELECT circle_id FROM circle_member WHERE user_id = " + ownerId.longValue())
      .inSql("circle_id", "SELECT circle_id FROM circle_member WHERE user_id = " + a.friendUserId.longValue())
      .notInSql("author_id", blocks.excludedSql(ownerId))
      .notInSql("author_id", blocks.excludedSql(a.friendUserId))
      .apply(participation(ownerId)).apply(participation(a.friendUserId));
    if (cursor != null) query.lt("id", cursor);
    var rows = posts.selectList(query.orderByDesc("id").last("LIMIT " + (limit + 1)));
    return new CursorPage<>(rows.stream().limit(limit).map(p -> new SharedRecord(p.id, title(p),
      excerpt(p.body), p.occurredOn, p.location, p.kind)).toList(),
      rows.size() > limit ? rows.get(limit - 1).id.toString() : null);
  }

  @Transactional(readOnly = true)
  public MemoryList memoryList(Long ownerId, Long id) {
    var a = owned(ownerId, id, false);
    var result = new ArrayList<MemoryItem>();
    if (a.firstMetOn != null || !a.firstMetPlace.isBlank()) result.add(new MemoryItem("meeting",
      "MEETING", "第一次认识", "", a.firstMetOn, a.firstMetPlace, null));
    var experiences = entries.selectList(new QueryWrapper<RelationshipEntry>().eq("archive_id", id)
      .eq("kind", "EXPERIENCE").orderByDesc("id").last("LIMIT 51"));
    var linkedIds = new HashSet<Long>();
    for (var e : experiences.stream().limit(50).toList()) {
      var p = readablePost(e.postId, ownerId);
      if (p != null) linkedIds.add(p.id);
      result.add(new MemoryItem("entry-" + e.id, "EXPERIENCE", e.title, e.body,
        e.occurredOn, e.location, p == null ? null : p.id));
    }
    var records = records(ownerId, id, null, 50);
    for (var p : records.items()) if (!linkedIds.contains(p.id())) result.add(new MemoryItem("post-" + p.id(),
      "RECORD", p.title(), p.excerpt(), p.occurredOn(), p.location(), p.id()));
    result.sort(Comparator.comparing(MemoryItem::occurredOn, Comparator.nullsLast(Comparator.naturalOrder()))
      .thenComparing(MemoryItem::key));
    return new MemoryList(result, experiences.size() > 50, records.nextCursor());
  }

  @Transactional(readOnly = true)
  public List<ReceivedSummary> received(Long viewerId) {
    // 不包含任何未授权档案的编号或存在性；授权失效时整份投影消失。
    return archives.selectList(new QueryWrapper<RelationshipArchive>().eq("friend_user_id", viewerId)
      .and(q -> q.eq("meeting_visibility", "FRIEND").or().inSql("id",
        "SELECT archive_id FROM relationship_entry WHERE visibility = 'FRIEND'"))
      .orderByDesc("id")).stream().filter(a -> linkAvailable(a.ownerId, viewerId))
      .filter(a -> hasSharedContent(a, viewerId))
      .map(a -> new ReceivedSummary(a.id, users.selectById(a.ownerId).displayName)).toList();
  }

  @Transactional(readOnly = true)
  public ReceivedView receivedDetail(Long viewerId, Long id) {
    var a = archives.selectById(id);
    if (a == null || !viewerId.equals(a.friendUserId) || !linkAvailable(a.ownerId, viewerId) ||
        !hasSharedContent(a, viewerId)) throw ApiException.notFound();
    var shared = sharedEntries(a, viewerId);
    boolean meeting = "FRIEND".equals(a.meetingVisibility);
    return new ReceivedView(a.id, users.selectById(a.ownerId).displayName,
      meeting ? a.firstMetOn : null, meeting ? a.firstMetPlace : "", shared);
  }

  private boolean hasSharedContent(RelationshipArchive a, Long viewerId) {
    return "FRIEND".equals(a.meetingVisibility) || !sharedEntries(a, viewerId).isEmpty();
  }

  private List<SharedEntry> sharedEntries(RelationshipArchive a, Long viewerId) {
    return entries.selectList(new QueryWrapper<RelationshipEntry>().eq("archive_id", a.id)
      .eq("visibility", "FRIEND").orderByDesc("id")).stream()
      .filter(e -> e.postId == null || (readablePost(e.postId, a.ownerId) != null && readablePost(e.postId, viewerId) != null))
      .map(e -> {
        var p = readablePost(e.postId, viewerId);
        return new SharedEntry(e.id, e.kind, e.category, e.title, e.body, e.occurredOn,
          e.location, p == null ? null : p.id, p == null ? null : title(p));
      }).toList();
  }

  private ArchiveView view(RelationshipArchive a) {
    boolean available = linkAvailable(a.ownerId, a.friendUserId);
    var es = entries.selectList(new QueryWrapper<RelationshipEntry>().eq("archive_id", a.id).orderByDesc("id"))
      .stream().map(e -> entry(e, a.ownerId)).toList();
    return new ArchiveView(a.id, a.friendName, a.friendUserId,
      available ? users.selectById(a.friendUserId).displayName : null, available, a.firstMetOn,
      a.firstMetPlace, a.meetingVisibility, a.revision, a.updatedAt, es);
  }

  private ArchiveSummary summary(RelationshipArchive a) {
    return new ArchiveSummary(a.id, a.friendName, a.friendUserId, a.firstMetOn, a.firstMetPlace,
      a.meetingVisibility, a.revision, a.updatedAt);
  }

  private EntryView entry(RelationshipEntry e, Long ownerId) {
    var p = readablePost(e.postId, ownerId);
    return new EntryView(e.id, e.kind, e.category, e.title, e.body, e.occurredOn, e.location,
      p == null ? null : p.id, p == null ? null : title(p), e.visibility, e.revision);
  }

  private RelationshipArchive owned(Long ownerId, Long id, boolean lock) {
    var a = lock ? archives.lockOwned(id, ownerId) : archives.selectById(id);
    if (a == null || !ownerId.equals(a.ownerId)) throw ApiException.notFound();
    return a;
  }

  private RelationshipEntry entryOwned(Long archiveId, Long entryId) {
    var e = entries.selectById(entryId);
    if (e == null || !archiveId.equals(e.archiveId)) throw ApiException.notFound();
    return e;
  }

  private boolean linkAvailable(Long ownerId, Long friendId) {
    if (friendId == null || ownerId.equals(friendId) || !blocks.visible(ownerId, friendId)) return false;
    var circles = access.circleIds(ownerId);
    return !circles.isEmpty() && members.selectCount(new QueryWrapper<CircleMember>()
      .eq("user_id", friendId).in("circle_id", circles)) > 0;
  }

  private void requireLink(Long ownerId, Long friendId) {
    if (!linkAvailable(ownerId, friendId)) throw ApiException.bad("请选择当前有共同圈子的朋友，确认双方没有互相屏蔽");
  }

  private void validateEntry(RelationshipArchive a, EntryInput input) {
    validate(input); date(input.occurredOn());
    if ("PREFERENCE".equals(input.kind()) && (input.postId() != null || input.occurredOn() != null || !input.location().isBlank()))
      throw ApiException.bad("偏好不关联记录、日期或地点，请添加到共同经历");
    if ("FRIEND".equals(input.visibility())) requireLink(a.ownerId, a.friendUserId);
    if (input.postId() != null) {
      var p = access.requirePost(input.postId(), a.ownerId);
      if ("FRIEND".equals(input.visibility()) && !access.canRead(p, a.friendUserId)) throw ApiException.notFound();
    }
  }

  private void fill(RelationshipEntry e, EntryInput input) {
    e.kind = input.kind(); e.category = input.category().trim(); e.title = input.title().trim();
    e.body = input.body().trim(); e.occurredOn = input.occurredOn(); e.location = input.location().trim();
    e.postId = input.postId(); e.visibility = input.visibility(); e.updatedAt = now();
  }

  private void touch(RelationshipArchive a) {
    a.revision++; a.updatedAt = now(); archives.updateById(a);
  }

  private Post readablePost(Long postId, Long viewerId) {
    if (postId == null || viewerId == null) return null;
    var p = posts.selectById(postId);
    return access.canRead(p, viewerId) ? p : null;
  }

  /** 参数均为已认证或数据库读取的 Long，不接收客户端 SQL 文本。 */
  private String participation(Long userId) {
    long id = userId.longValue();
    return "(post.author_id = " + id +
      " OR EXISTS (SELECT 1 FROM contribution rp WHERE rp.post_id = post.id AND rp.author_id = " + id +
      " AND rp.deleted = FALSE AND rp.moderation_hidden = FALSE)" +
      " OR EXISTS (SELECT 1 FROM comment_entry rc WHERE rc.post_id = post.id AND rc.author_id = " + id +
      " AND rc.moderation_hidden = FALSE))";
  }

  private void validate(Object input) {
    if (input == null || !validator.validate(input).isEmpty()) throw ApiException.bad("填写内容不完整或超过长度限制");
  }
  private void date(LocalDate value) {
    if (value != null && (value.getYear() < 1 || value.getYear() > 9998 || value.isAfter(LocalDate.now(ZoneId.of("Asia/Shanghai")))))
      throw ApiException.bad("日期需要是今天或过去的有效日期");
  }
  private void pageInput(Long cursor, int limit) {
    if ((cursor != null && cursor <= 0) || limit < 1 || limit > 50) throw ApiException.bad("分页参数无效");
  }
  private String next(List<RelationshipArchive> rows, int limit) { return rows.size() > limit ? rows.get(limit - 1).id.toString() : null; }
  private void revision(Long actual, Long supplied) { if (!Objects.equals(actual, supplied)) throw stale(); }
  private ApiException stale() { return new ApiException(HttpStatus.CONFLICT, "STALE_REVISION", "档案已有新的修改，请重新打开后再保存"); }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private String title(Post p) { return p.title == null || p.title.isBlank() ? "一段共同日常" : p.title; }
  private String excerpt(String value) { return value == null ? "" : value.substring(0, Math.min(180, value.length())); }
}
