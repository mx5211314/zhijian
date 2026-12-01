package cn.between.checklist;

import cn.between.checklist.ChecklistContracts.*;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class ChecklistService {
  private final CircleChecklistMapper lists;
  private final ChecklistItemMapper items;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final PostMapper postRows;
  private final PostService posts;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  public ChecklistService(CircleChecklistMapper lists, ChecklistItemMapper items, CircleMemberMapper members,
      AppUserMapper users, PostMapper postRows, PostService posts, AccessPolicy access, BlockPolicy blocks) {
    this.lists = lists; this.items = items; this.members = members; this.users = users;
    this.postRows = postRows; this.posts = posts; this.access = access; this.blocks = blocks;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ListPage lists(Long circleId, Long userId, String category, Long cursor) {
    var circle = access.requireCircle(circleId, userId);
    if (!Set.of("all", "WISH", "PREPARATION").contains(category)) throw ApiException.bad("请选择有效的清单类型");
    validCursor(cursor);
    var query = new QueryWrapper<CircleChecklist>().eq("circle_id", circleId).eq("deleted", false)
      .notInSql("creator_id", blocks.excludedSql(userId));
    if (!category.equals("all")) query.eq("category", category);
    if (cursor != null) query.lt("id", cursor);
    var rows = lists.selectList(query.orderByDesc("id").last("LIMIT 13"));
    var page = rows.subList(0, Math.min(12, rows.size()));
    return new ListPage(page.stream().map(row -> view(row, circle, userId)).toList(), rows.size() > 12 ? page.getLast().id : null);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail detail(Long circleId, Long listId, Long userId, String filter, Long cursor) {
    var circle = access.requireCircle(circleId, userId);
    var list = readable(lists.selectById(listId), circleId, userId);
    if (!Set.of("all", "open", "done").contains(filter)) throw ApiException.bad("请选择有效的事项状态");
    validCursor(cursor);
    var query = visibleItems(list.id, userId);
    if (!filter.equals("all")) query.eq("status", filter.equals("done") ? "DONE" : "OPEN");
    if (cursor != null) query.gt("id", cursor);
    var rows = items.selectList(query.orderByAsc("id").last("LIMIT 31"));
    var page = rows.subList(0, Math.min(30, rows.size()));
    return new Detail(view(list, circle, userId), page.stream().map(row -> view(row, list, circle, userId)).toList(),
      rows.size() > 30 ? page.getLast().id : null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ListView create(Long circleId, Long userId, CreateList input) {
    var circle = access.requireActive(circleId, userId);
    validateList(input.title(), input.description(), input.category()); validKey(input.requestKey());
    var hash = hash(input.title().strip(), input.description().strip(), input.category());
    var existing = lists.selectOne(new QueryWrapper<CircleChecklist>().eq("circle_id", circleId)
      .eq("creator_id", userId).eq("request_key", input.requestKey()));
    if (existing != null) return replay(existing, circle, userId, hash, "清单");
    var list = new CircleChecklist(); list.circleId = circleId; list.creatorId = userId;
    list.title = input.title().strip(); list.description = input.description().strip(); list.category = input.category();
    list.revision = 0L; list.deleted = false; list.requestKey = input.requestKey(); list.requestHash = hash;
    list.createdAt = list.updatedAt = now(); lists.insert(list); return view(list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ListView edit(Long circleId, Long listId, Long userId, EditList input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId);
    requireManager(list, null, userId); version(input.revision(), list.revision);
    validateList(input.title(), input.description(), input.category());
    list.title = input.title().strip(); list.description = input.description().strip(); list.category = input.category();
    list.revision++; list.updatedAt = now(); lists.updateById(list); return view(list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void deleteList(Long circleId, Long listId, Long userId, Long revision) {
    access.requireActive(circleId, userId); var list = writable(circleId, listId, userId);
    requireManager(list, null, userId); version(revision, list.revision);
    list.deleted = true; list.revision++; list.updatedAt = now(); lists.updateById(list);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ItemView add(Long circleId, Long listId, Long userId, CreateItem input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId);
    validateItem(input.title(), input.note(), input.dueOn()); validKey(input.requestKey());
    var hash = hash(input.title().strip(), input.note().strip(), input.dueOn());
    var previous = items.selectOne(new QueryWrapper<ChecklistItem>().eq("list_id", listId)
      .eq("creator_id", userId).eq("request_key", input.requestKey()));
    if (previous != null) return replay(previous, list, circle, userId, hash, "事项");
    var item = new ChecklistItem(); item.listId = listId; item.creatorId = userId; item.title = input.title().strip(); item.note = input.note().strip();
    item.dueOn = input.dueOn(); item.status = "OPEN"; item.deleted = false; item.revision = 0L;
    item.requestKey = input.requestKey(); item.requestHash = hash; item.createdAt = item.updatedAt = now(); items.insert(item);
    return view(item, list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ItemView editItem(Long circleId, Long listId, Long id, Long userId, EditItem input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId); var item = writableItem(listId, id, userId);
    requireManager(list, item, userId); version(input.revision(), item.revision); validateItem(input.title(), input.note(), input.dueOn());
    item.title = input.title().strip(); item.note = input.note().strip(); item.dueOn = input.dueOn(); save(item); return view(item, list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void deleteItem(Long circleId, Long listId, Long id, Long userId, Long revision) {
    access.requireActive(circleId, userId); var list = writable(circleId, listId, userId); var item = writableItem(listId, id, userId);
    requireManager(list, item, userId); version(revision, item.revision); item.deleted = true; save(item);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ItemView claim(Long circleId, Long listId, Long id, Long userId, Claim input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId); var item = writableItem(listId, id, userId);
    version(input.revision(), item.revision);
    if (!"OPEN".equals(item.status)) throw ApiException.bad("已完成的事项不能更换认领，请先恢复待办");
    var member = membership(circleId, userId);
    if (Boolean.TRUE.equals(input.claimed())) {
      if (item.assigneeMemberId != null && !member.id.equals(item.assigneeMemberId)) throw changed("这件事已经被朋友认领，请刷新后查看");
      if (member.id.equals(item.assigneeMemberId)) return view(item, list, circle, userId);
      item.assigneeMemberId = member.id;
    } else {
      if (item.assigneeMemberId == null) return view(item, list, circle, userId);
      if (!member.id.equals(item.assigneeMemberId)) requireManager(list, item, userId);
      item.assigneeMemberId = null;
    }
    save(item); return view(item, list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ItemView complete(Long circleId, Long listId, Long id, Long userId, Completion input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId); var item = writableItem(listId, id, userId);
    version(input.revision(), item.revision);
    boolean done = Boolean.TRUE.equals(input.completed());
    if (done == "DONE".equals(item.status)) return view(item, list, circle, userId);
    if (!done && item.memoryHash != null) throw ApiException.bad("这件事已经留下共同回忆，保留完成状态");
    if (item.assigneeMemberId != null && !membership(circleId, userId).id.equals(item.assigneeMemberId)) requireManager(list, item, userId);
    item.status = done ? "DONE" : "OPEN"; item.completedAt = done ? now() : null; save(item);
    return view(item, list, circle, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public MemoryResult memory(Long circleId, Long listId, Long id, Long userId, MemoryInput input) {
    var circle = access.requireActive(circleId, userId); var list = writable(circleId, listId, userId); var item = writableItem(listId, id, userId);
    text(input.title(), 100, false); text(input.body(), 10000, false); text(input.location(), 80, true); validDate(input.occurredOn());
    if (input.occurredOn() == null || input.mediaIds() == null || input.mediaIds().size() > 6) throw ApiException.bad("请填写回忆日期，并选择至多六张照片");
    var hash = hash(userId, input.title().strip(), input.body().strip(), input.occurredOn(), input.location().strip(),
      input.mediaIds(), input.mediaCaptions() == null ? Map.of() : new TreeMap<>(input.mediaCaptions()));
    if (item.memoryHash != null) {
      var linked = item.memoryPostId == null ? null : postRows.selectById(item.memoryPostId);
      if (hash.equals(item.memoryHash) && access.canRead(linked, userId)) return new MemoryResult(view(item, list, circle, userId), item.memoryPostId);
      throw changed("这件事已经留下回忆，请刷新后查看");
    }
    version(input.revision(), item.revision);
    if (!"DONE".equals(item.status)) throw ApiException.bad("先完成这件事，再把感想留下来");
    var post = posts.create(userId, new PostInput("MEMORY", "CIRCLE", circleId, input.title(), input.body(),
      input.occurredOn(), "", input.location(), "", input.mediaIds(), List.of(), input.mediaCaptions()));
    item.memoryPostId = post.id(); item.memoryHash = hash; save(item);
    return new MemoryResult(view(item, list, circle, userId), post.id());
  }

  private CircleChecklist readable(CircleChecklist list, Long circleId, Long userId) {
    if (list == null || Boolean.TRUE.equals(list.deleted) || !circleId.equals(list.circleId) || !blocks.visible(userId, list.creatorId)) throw ApiException.notFound();
    return list;
  }
  private ListView replay(CircleChecklist row, Circle circle, Long userId, String hash, String label) {
    if (Boolean.TRUE.equals(row.deleted) || !hash.equals(row.requestHash)) throw changed("这次创建已使用，请刷新后重新填写" + label);
    return view(row, circle, userId);
  }
  private ItemView replay(ChecklistItem row, CircleChecklist list, Circle circle, Long userId, String hash, String label) {
    if (Boolean.TRUE.equals(row.deleted) || !hash.equals(row.requestHash)) throw changed("这次创建已使用，请刷新后重新填写" + label);
    return view(row, list, circle, userId);
  }
  private CircleChecklist writable(Long circleId, Long listId, Long userId) { return readable(lists.lockById(listId), circleId, userId); }
  private ChecklistItem writableItem(Long listId, Long id, Long userId) {
    var item = items.lockById(id);
    if (item == null || Boolean.TRUE.equals(item.deleted) || !listId.equals(item.listId) || !blocks.visible(userId, item.creatorId)) throw ApiException.notFound();
    return item;
  }
  private boolean manager(CircleChecklist list, ChecklistItem item, Long userId) {
    return list.creatorId.equals(userId) || item != null && item.creatorId.equals(userId) || access.isManager(list.circleId, userId);
  }
  private void requireManager(CircleChecklist list, ChecklistItem item, Long userId) { if (!manager(list, item, userId)) throw ApiException.forbidden(); }
  private CircleMember membership(Long circleId, Long userId) {
    var member = members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", userId));
    if (member == null) throw ApiException.notFound(); return member;
  }
  private QueryWrapper<ChecklistItem> visibleItems(Long listId, Long userId) {
    return new QueryWrapper<ChecklistItem>().eq("list_id", listId).eq("deleted", false).notInSql("creator_id", blocks.excludedSql(userId));
  }
  private ListView view(CircleChecklist list, Circle circle, Long userId) {
    boolean active = "ACTIVE".equals(circle.status);
    return new ListView(list.id, list.circleId, access.userView(users.selectById(list.creatorId), userId), list.title, list.description,
      list.category, list.revision, items.selectCount(visibleItems(list.id, userId)), items.selectCount(visibleItems(list.id, userId).eq("status", "DONE")),
      active && manager(list, null, userId), active);
  }
  private ItemView view(ChecklistItem item, CircleChecklist list, Circle circle, Long userId) {
    boolean active = "ACTIVE".equals(circle.status), done = "DONE".equals(item.status), manage = manager(list, item, userId);
    var assignee = item.assigneeMemberId == null ? null : members.selectById(item.assigneeMemberId);
    boolean mine = assignee != null && assignee.userId.equals(userId), claimed = assignee != null;
    boolean control = !claimed || mine || manage;
    var post = item.memoryPostId == null ? null : postRows.selectById(item.memoryPostId);
    return new ItemView(item.id, item.listId, access.userView(users.selectById(item.creatorId), userId), item.title, item.note, item.dueOn,
      item.status, assignee != null && list.circleId.equals(assignee.circleId) && blocks.visible(userId, assignee.userId)
        ? access.userView(users.selectById(assignee.userId), userId) : null, mine,
      item.completedAt == null ? null : item.completedAt.atOffset(ZoneOffset.UTC), item.revision,
      access.canRead(post, userId) ? item.memoryPostId : null, claimed, active && manage, active && !done && !claimed,
      active && !done && claimed && (mine || manage), active && !done && control,
      active && done && control && item.memoryHash == null, active && done && item.memoryHash == null);
  }
  private void save(ChecklistItem item) { item.revision++; item.updatedAt = now(); items.updateById(item); }
  private static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private static void version(Long expected, Long actual) {
    if (expected == null || !expected.equals(actual)) throw changed("朋友刚刚更新了清单，请刷新后再操作");
  }
  private static ApiException changed(String message) { return new ApiException(HttpStatus.CONFLICT, "CHECKLIST_CHANGED", message); }
  private static void validCursor(Long cursor) { if (cursor != null && cursor <= 0) throw ApiException.bad("分页位置无效"); }
  private static void validKey(String key) {
    if (key == null || !key.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) throw ApiException.bad("请重新打开创建窗口后再试");
  }
  private static void text(String text, int max, boolean empty) {
    if (text == null || text.length() > max || !empty && text.isBlank()) throw ApiException.bad("请填写完整内容，并检查字数限制");
  }
  private static void validDate(LocalDate date) {
    if (date != null && (date.getYear() < 2000 || date.getYear() > 2100)) throw ApiException.bad("日期请选择 2000–2100 年");
  }
  private static void validateList(String title, String description, String category) {
    text(title, 80, false); text(description, 1000, true);
    if (category == null || !Set.of("WISH", "PREPARATION").contains(category)) throw ApiException.bad("请选择心愿或准备清单");
  }
  private static void validateItem(String title, String note, LocalDate date) { text(title, 100, false); text(note, 2000, true); validDate(date); }
  private static String hash(Object... values) {
    try {
      var digest = MessageDigest.getInstance("SHA-256");
      for (Object value : values) {
        var bytes = String.valueOf(value).getBytes(StandardCharsets.UTF_8);
        digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array()); digest.update(bytes);
      }
      return HexFormat.of().formatHex(digest.digest());
    } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
  }
}
