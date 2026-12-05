package cn.between.habit;

import static cn.between.habit.HabitContracts.*;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.time.temporal.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class HabitService {
  private final CommonHabitMapper habits;
  private final HabitEntryMapper entries;
  private final CircleMapper circles;
  private final AppUserMapper users;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final HabitClock clock;
  private static final List<String> QUESTIONS = List.of(
    "这周让你觉得生活可爱的一件小事是什么？", "最近最想和大家一起做什么？",
    "这周听到的一句话，你愿意留给大家吗？", "最近有什么值得慢慢期待的事？",
    "这周想谢谢谁，或者谢谢哪件小事？", "如果用一个画面记住这周，会是什么？",
    "最近发现了什么好吃、好看或好玩的东西？", "这周有什么想给未来的我们留一句话？");

  public HabitService(CommonHabitMapper habits, HabitEntryMapper entries, CircleMapper circles,
      AppUserMapper users, AccessPolicy access, BlockPolicy blocks, HabitClock clock) {
    this.habits = habits; this.entries = entries; this.circles = circles; this.users = users;
    this.access = access; this.blocks = blocks; this.clock = clock;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public HabitPage current(Long circleId, Long viewer) {
    var circle = circles.lockById(circleId);
    access.requireCircle(circleId, viewer);
    if ("ACTIVE".equals(circle.status)) prepare(circleId);
    return list(circleId, viewer, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public WeeklyQuestion weekly(Long circleId, Long viewer) {
    var circle = circles.lockById(circleId);
    access.requireCircle(circleId, viewer);
    if ("ACTIVE".equals(circle.status)) prepare(circleId);
    var monday = clock.today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    var habit = habits.selectOne(new QueryWrapper<CommonHabit>().eq("circle_id", circleId)
      .eq("auto_key", "WEEKLY:" + monday));
    // 使用原详情投影，私人回答、退出成员与屏蔽关系仍由同一权限规则过滤。
    return new WeeklyQuestion(habit == null ? null : detailView(habit, viewer, circle, null));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public HabitPage list(Long circleId, Long viewer, Long cursor) {
    var circle = access.requireCircle(circleId, viewer);
    var query = new QueryWrapper<CommonHabit>().eq("circle_id", circleId)
      .and(q -> q.eq("visibility", "CIRCLE").or().eq("creator_id", viewer))
      .and(q -> q.isNull("creator_id").or(c -> c
        .inSql("creator_id", membersSql(circleId)).notInSql("creator_id", blocks.excludedSql(viewer))))
      .lt(cursor != null, "id", cursor).orderByDesc("id").last("LIMIT 21");
    var rows = habits.selectList(query);
    var page = rows.stream().limit(20).map(h -> view(h, viewer, circle)).toList();
    return new HabitPage(page, rows.size() > 20 ? page.getLast().id() : null, clock.today());
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail detail(Long circleId, Long id, Long viewer, Long cursor) {
    var circle = access.requireCircle(circleId, viewer);
    var habit = readable(circleId, id, viewer);
    return detailView(habit, viewer, circle, cursor);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail create(Long circleId, Long viewer, TravelInput input) {
    var circle = access.requireActive(circleId, viewer);
    var today = clock.today();
    if (input.startDate().isAfter(input.endDate()) || input.endDate().isBefore(today) ||
        input.startDate().isBefore(today.minusDays(365)) || input.endDate().isAfter(today.plusYears(2)) ||
        ChronoUnit.DAYS.between(input.startDate(), input.endDate()) > 365)
      throw ApiException.bad("请选择有效的旅行日期，行程最多 366 天，结束日期不能早于今天");
    var h = new CommonHabit();
    h.circleId = circleId; h.creatorId = viewer; h.kind = "TRAVEL";
    h.title = text(input.title(), 100); h.prompt = text(input.prompt(), 500);
    h.visibility = input.visibility(); h.startDate = input.startDate(); h.endDate = input.endDate();
    h.revision = 0L; h.createdAt = clock.now(); habits.insert(h);
    return detailView(h, viewer, circle, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail edit(Long circleId, Long id, Long viewer, EditInput input) {
    var circle = access.requireActive(circleId, viewer);
    var h = writable(circleId, id, viewer);
    requireManage(h, viewer); checkRevision(h.revision, input.revision());
    if (ended(h)) throw ApiException.bad("这个周期已结束，问题已收好");
    h.title = text(input.title(), 100); h.prompt = text(input.prompt(), 500); h.revision++;
    habits.updateById(h);
    return detailView(h, viewer, circle, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail finish(Long circleId, Long id, Long viewer, RevisionInput input) {
    var circle = access.requireActive(circleId, viewer);
    var h = writable(circleId, id, viewer);
    requireManage(h, viewer); checkRevision(h.revision, input.revision());
    if (h.startDate.isAfter(clock.today())) throw ApiException.bad("这个周期还没开始");
    if (!ended(h)) { h.finishedAt = clock.now(); h.revision++; habits.updateById(h); }
    return detailView(h, viewer, circle, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail save(Long circleId, Long id, Long viewer, LocalDate date, EntryInput input) {
    var circle = circles.lockById(circleId);
    access.requireCircle(circleId, viewer);
    var h = writable(circleId, id, viewer);
    validateDate(h, date);
    var existing = own(h.id, viewer, date);
    checkRevision(existing == null ? 0L : existing.revision, input.revision());
    boolean skipped = Boolean.TRUE.equals(input.skipped());
    String content = skipped ? "" : text(input.content(), 500);
    String visibility = skipped || "SELF".equals(h.visibility) ? "SELF" : input.visibility();
    boolean withdrawing = existing != null && !Boolean.TRUE.equals(existing.skipped) && !skipped &&
      "SELF".equals(visibility) && "CIRCLE".equals(existing.visibility) && existing.content.equals(content);
    if ((!"ACTIVE".equals(circle.status) || ended(h)) && !withdrawing)
      throw ApiException.bad("这个周期已结束或圈子已归档，只能收为私密或删除已有记录");
    if (date.isAfter(clock.today()) || h.startDate.isAfter(clock.today()))
      throw ApiException.bad("还没到这一天，等到了再来记一句吧");
    var entry = existing == null ? new HabitEntry() : existing;
    if (existing == null) {
      entry.habitId = h.id; entry.userId = viewer; entry.entryDate = date;
      entry.createdAt = clock.now(); entry.revision = 0L;
    }
    entry.content = content; entry.visibility = visibility; entry.skipped = skipped;
    entry.revision++; entry.updatedAt = clock.now();
    if (existing == null) entries.insert(entry); else entries.updateById(entry);
    return detailView(h, viewer, circle, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail delete(Long circleId, Long id, Long viewer, LocalDate date, Long revision) {
    var circle = circles.lockById(circleId); access.requireCircle(circleId, viewer);
    var h = writable(circleId, id, viewer); validateDate(h, date);
    var entry = own(h.id, viewer, date);
    if (entry == null) throw ApiException.notFound();
    checkRevision(entry.revision, revision); entries.deleteById(entry.id);
    return detailView(h, viewer, circle, null);
  }

  // 调度器逐圈调用代理事务，和成员变更/归档共用圈子锁。
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void maintain(Long circleId) {
    var circle = circles.lockById(circleId);
    if (circle == null) return;
    habits.update(null, new UpdateWrapper<CommonHabit>().eq("circle_id", circleId)
      .isNull("finished_at").lt("end_date", clock.today()).set("finished_at", clock.now())
      .setSql("revision = revision + 1"));
    if ("ACTIVE".equals(circle.status)) prepare(circleId);
  }

  public List<Long> enabledCircles() {
    return habits.selectList(new QueryWrapper<CommonHabit>().select("DISTINCT circle_id")
      .and(q -> q.isNotNull("auto_key").or().isNull("finished_at")))
      .stream().map(h -> h.circleId).toList();
  }

  private void prepare(Long circleId) {
    var today = clock.today();
    var monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    long week = Math.floorDiv(monday.toEpochDay(), 7);
    auto(circleId, "WEEKLY", "本周的共同问题", QUESTIONS.get(Math.floorMod(week, QUESTIONS.size())), monday, monday.plusDays(6));
    auto(circleId, "DAILY", "今日一句话", "用一句话，留住今天的一个瞬间。", today, today);
  }

  private void auto(Long circleId, String kind, String title, String prompt, LocalDate start, LocalDate end) {
    String key = kind + ":" + start;
    if (habits.selectCount(new QueryWrapper<CommonHabit>().eq("circle_id", circleId).eq("auto_key", key)) > 0) return;
    var h = new CommonHabit();
    h.circleId = circleId; h.kind = kind; h.title = title; h.prompt = prompt; h.visibility = "CIRCLE";
    h.startDate = start; h.endDate = end; h.autoKey = key; h.revision = 0L; h.createdAt = clock.now(); habits.insert(h);
  }

  private Detail detailView(CommonHabit h, Long viewer, Circle circle, Long cursor) {
    var mine = entries.selectList(new QueryWrapper<HabitEntry>().eq("habit_id", h.id).eq("user_id", viewer)
      .orderByAsc("entry_date"));
    var shared = entries.selectList(sharedQuery(h, viewer).lt(cursor != null, "id", cursor)
      .orderByDesc("id").last("LIMIT 51"));
    var authorIds = new HashSet<Long>(); authorIds.add(viewer); shared.forEach(e -> authorIds.add(e.userId));
    var names = users.selectByIds(authorIds).stream().collect(Collectors.toMap(u -> u.id, u -> u.displayName));
    var visible = shared.stream().limit(50).map(e -> entryView(e, viewer, names)).toList();
    String common = null, personal = null;
    if (ended(h)) {
      if ("CIRCLE".equals(h.visibility)) {
        var all = entries.selectList(sharedQuery(h, viewer).orderByAsc("entry_date", "id"));
        common = recap(h, all, false);
      }
      personal = recap(h, mine.stream().filter(e -> !Boolean.TRUE.equals(e.skipped)).toList(), true);
    }
    return new Detail(view(h, viewer, circle), mine.stream().map(e -> entryView(e, viewer, names)).toList(),
      visible, shared.size() > 50 ? visible.getLast().id() : null, common, personal, clock.today());
  }

  private QueryWrapper<HabitEntry> sharedQuery(CommonHabit h, Long viewer) {
    var q = new QueryWrapper<HabitEntry>().eq("habit_id", h.id).eq("visibility", "CIRCLE").eq("skipped", false)
      .inSql("user_id", membersSql(h.circleId)).notInSql("user_id", blocks.excludedSql(viewer));
    // 私密旅行无圈内投影，即使旧客户端提交了 CIRCLE 也不能泄露。
    if ("SELF".equals(h.visibility)) q.eq("user_id", -1L);
    return q;
  }

  private String recap(CommonHabit h, List<HabitEntry> source, boolean personal) {
    if (source.isEmpty()) return personal ? "这一段日子，暂时没有留下文字。" : "这一段日子，还没有可整理的圈内记录。";
    String start = personal ? "这段日子，我在《" : "这段日子，我们在《";
    return start + h.title + "》里留下一些片刻：" + source.stream()
      .map(e -> e.entryDate.getMonthValue() + "月" + e.entryDate.getDayOfMonth() + "日，" + e.content)
      .collect(Collectors.joining("；")) + "。这些小小的记录，连成了这段日子的回顾。";
  }

  private EntryView entryView(HabitEntry e, Long viewer, Map<Long, String> names) {
    boolean mine = e.userId.equals(viewer);
    return new EntryView(e.id, e.userId, names.getOrDefault(e.userId, "圈友"), e.entryDate,
      e.content, e.visibility, Boolean.TRUE.equals(e.skipped), mine, mine ? e.revision : null);
  }
  private HabitView view(CommonHabit h, Long viewer, Circle circle) {
    String status = ended(h) ? "ENDED" : h.startDate.isAfter(clock.today()) ? "UPCOMING" : "ACTIVE";
    boolean active = "ACTIVE".equals(circle.status);
    var finished = h.finishedAt != null ? h.finishedAt : ended(h)
      ? h.endDate.plusDays(1).atStartOfDay(HabitClock.ZONE).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime() : null;
    return new HabitView(h.id, h.circleId, h.kind, h.title, h.prompt, h.visibility, h.startDate, h.endDate,
      status, h.revision, active && canManage(h, viewer), active && "ACTIVE".equals(status), finished);
  }
  private CommonHabit readable(Long circleId, Long id, Long viewer) {
    var h = habits.selectById(id);
    if (h == null || !circleId.equals(h.circleId) ||
        ("SELF".equals(h.visibility) && !viewer.equals(h.creatorId)) ||
        (h.creatorId != null && (!access.isMember(circleId, h.creatorId) || !blocks.visible(viewer, h.creatorId))))
      throw ApiException.notFound();
    return h;
  }
  private CommonHabit writable(Long circleId, Long id, Long viewer) {
    readable(circleId, id, viewer);
    var h = habits.lockById(id);
    if (h == null) throw ApiException.notFound();
    return h;
  }
  private HabitEntry own(Long habitId, Long user, LocalDate date) {
    return entries.selectOne(new QueryWrapper<HabitEntry>().eq("habit_id", habitId).eq("user_id", user).eq("entry_date", date));
  }
  private String membersSql(Long circleId) { return "SELECT user_id FROM circle_member WHERE circle_id = " + circleId.longValue(); }
  private boolean ended(CommonHabit h) { return h.finishedAt != null || h.endDate.isBefore(clock.today()); }
  private boolean canManage(CommonHabit h, Long viewer) {
    return "TRAVEL".equals(h.kind) ? viewer.equals(h.creatorId) : access.isManager(h.circleId, viewer);
  }
  private void requireManage(CommonHabit h, Long viewer) { if (!canManage(h, viewer)) throw ApiException.forbidden(); }
  private void validateDate(CommonHabit h, LocalDate date) {
    if (date.isBefore(h.startDate) || date.isAfter(h.endDate) || ("WEEKLY".equals(h.kind) && !date.equals(h.startDate)))
      throw ApiException.bad("记录日期不在这个周期内");
  }
  private void checkRevision(Long actual, Long expected) {
    if (!Objects.equals(actual, expected)) throw new ApiException(HttpStatus.CONFLICT, "HABIT_REVISION_CONFLICT", "记录已在别处更新，请刷新后再试");
  }
  private String text(String value, int max) {
    if (value == null || value.isBlank() || value.strip().length() > max) throw ApiException.bad("请填写有效的一句话（最多 " + max + " 字）");
    return value.strip();
  }
}
