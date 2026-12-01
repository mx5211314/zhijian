package cn.between.ledger;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.ledger.LedgerContracts.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class LedgerService {
  private final GatheringLedgerMapper ledgers;
  private final LedgerParticipantMapper participants;
  private final LedgerExpenseMapper expenses;
  private final LedgerExpenseShareMapper shares;
  private final LedgerSettlementMapper settlements;
  private final AppUserMapper users;
  private final CircleMemberMapper members;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public LedgerService(GatheringLedgerMapper ledgers, LedgerParticipantMapper participants,
      LedgerExpenseMapper expenses, LedgerExpenseShareMapper shares, LedgerSettlementMapper settlements,
      AppUserMapper users, CircleMemberMapper members, AccessPolicy access, BlockPolicy blocks) {
    this.ledgers = ledgers; this.participants = participants; this.expenses = expenses;
    this.shares = shares; this.settlements = settlements; this.users = users;
    this.members = members; this.access = access; this.blocks = blocks;
  }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private OffsetDateTime utc(LocalDateTime value) { return value == null ? null : value.atOffset(ZoneOffset.UTC); }
  private ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, "LEDGER_CONFLICT", message); }
  private String text(String value, int max, boolean required) {
    String result = value == null ? "" : value.strip();
    if ((required && result.isEmpty()) || result.length() > max) throw ApiException.bad("请检查填写内容及字数限制");
    return result;
  }
  private void key(String value) {
    if (value == null || !value.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"))
      throw ApiException.bad("请求标识无效，请重新打开表单");
  }
  private String hash(Collection<?> values) {
    var raw = new StringBuilder();
    for (var value : values) { String part = String.valueOf(value); raw.append(part.length()).append(':').append(part); }
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.toString().getBytes(StandardCharsets.UTF_8))); }
    catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
  }
  private List<LedgerParticipant> people(Long id) {
    return participants.selectList(new QueryWrapper<LedgerParticipant>().eq("ledger_id", id).orderByAsc("user_id"));
  }
  private boolean visible(List<LedgerParticipant> people, Long userId) {
    var excluded = new HashSet<>(blocks.excludedUsers(userId));
    return people.stream().anyMatch(p -> p.userId.equals(userId)) && people.stream().noneMatch(p -> excluded.contains(p.userId));
  }
  private GatheringLedger readable(Long circleId, Long id, Long userId) {
    access.requireCircle(circleId, userId);
    var ledger = ledgers.selectById(id);
    if (ledger == null || !circleId.equals(ledger.circleId) || !visible(people(id), userId)) throw ApiException.notFound();
    return ledger;
  }
  private void lockUsers(Collection<Long> ids) {
    for (var id : new TreeSet<>(ids)) if (users.lockById(id) == null) throw ApiException.notFound();
  }
  private GatheringLedger writable(Long circleId, Long id, Long userId) {
    access.requireActive(circleId, userId);
    var ledger = ledgers.lockById(id);
    if (ledger == null || !circleId.equals(ledger.circleId)) throw ApiException.notFound();
    lockUsers(people(id).stream().map(p -> p.userId).toList());
    return readable(circleId, id, userId);
  }
  private void revision(GatheringLedger ledger, Long revision) {
    if (revision == null || !revision.equals(ledger.revision)) throw conflict("账本已更新，请刷新核对后再保存；你填写的内容仍会保留");
  }
  private void changed(GatheringLedger ledger) { ledger.revision++; ledger.updatedAt = now(); ledgers.updateById(ledger); }
  private boolean manager(GatheringLedger ledger, Long userId) { return ledger.creatorId.equals(userId) || access.isManager(ledger.circleId, userId); }
  private void unlocked(Long id) {
    if (settlements.selectCount(new QueryWrapper<LedgerSettlement>().eq("ledger_id", id).isNull("reversed_at")) > 0)
      throw conflict("已有结算记录，请先撤销有效结算，再修改开销");
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page list(Long circleId, Long userId, Long cursor) {
    access.requireCircle(circleId, userId);
    // 单圈总量有上限，先做完整权限过滤再分页，避免泄漏不可见账本或漏页。
    var rows = ledgers.selectList(new QueryWrapper<GatheringLedger>().eq("circle_id", circleId)
      .lt(cursor != null, "id", cursor).orderByDesc("id"));
    var allowed = rows.stream().filter(l -> visible(people(l.id), userId)).limit(13).toList();
    var page = allowed.subList(0, Math.min(12, allowed.size()));
    return new Page(page.stream().map(l -> {
      var d = view(l, userId);
      return new Summary(l.id, l.circleId, l.title, l.description, d.total(),
        (int) d.expenses().stream().filter(e -> e.voidedAt() == null).count(), d.participants().size(),
        d.balances().stream().filter(b -> b.userId().equals(userId)).findFirst().orElseThrow().net(),
        d.transfers().isEmpty(), utc(l.updatedAt));
    }).toList(), allowed.size() > 12 ? page.getLast().id : null);
  }
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail detail(Long circleId, Long id, Long userId) { return view(readable(circleId, id, userId), userId); }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail create(Long circleId, Long userId, Create input) {
    access.requireActive(circleId, userId); key(input.requestKey());
    var title = text(input.title(), 80, true); var description = text(input.description(), 500, false); var ids = input.participantIds();
    if (ids == null || ids.isEmpty() || ids.size() > 50 || ids.stream().anyMatch(Objects::isNull)
        || new HashSet<>(ids).size() != ids.size() || !ids.contains(userId)) throw ApiException.bad("请选择 1–50 位参与人，必须包含你自己，成员不能重复");
    var sorted = ids.stream().sorted().toList();
    var values = new ArrayList<Object>(List.of(title, description)); values.addAll(sorted); var hash = hash(values); lockUsers(sorted);
    var existing = ledgers.selectOne(new QueryWrapper<GatheringLedger>().eq("circle_id", circleId).eq("creator_id", userId).eq("request_key", input.requestKey()));
    if (existing != null) {
      if (!hash.equals(existing.requestHash)) throw conflict("这次创建已处理，修改内容请重新创建账本");
      return view(readable(circleId, existing.id, userId), userId);
    }
    for (var id : sorted) if (!access.isMember(circleId, id) || !blocks.visible(userId, id)) throw ApiException.bad("参与人必须是当前可见的圈友");
    if (ledgers.selectCount(new QueryWrapper<GatheringLedger>().eq("circle_id", circleId)) >= 100) throw ApiException.bad("每个圈子最多创建 100 本账本");
    var ledger = new GatheringLedger(); ledger.circleId = circleId; ledger.creatorId = userId;
    ledger.title = title; ledger.description = description; ledger.revision = 0L;
    ledger.requestKey = input.requestKey(); ledger.requestHash = hash; ledger.createdAt = now(); ledger.updatedAt = ledger.createdAt; ledgers.insert(ledger);
    for (var id : sorted) { var p = new LedgerParticipant(); p.ledgerId = ledger.id; p.userId = id; p.displayName = users.selectById(id).displayName; participants.insert(p); }
    return view(ledger, userId);
  }

  private record NormalizedExpense(String purpose, long cents, Map<Long, Long> allocations, String hash) {}
  private NormalizedExpense normalize(ExpenseInput input, GatheringLedger ledger) {
    var purpose = text(input.purpose(), 100, true); long amount = LedgerMoney.cents(input.amount(), false); var selected = input.shares();
    if (input.payerId() == null || input.occurredOn() == null || input.occurredOn().getYear() < 1000 || input.occurredOn().getYear() > 9999
        || selected == null || selected.isEmpty() || selected.size() > 50 || selected.stream().anyMatch(s -> s == null || s.userId() == null))
      throw ApiException.bad("请填写付款人、有效日期和参与分摊的人");
    var ids = selected.stream().map(ShareInput::userId).toList(); var allowed = people(ledger.id).stream().map(p -> p.userId).collect(Collectors.toSet());
    if (new HashSet<>(ids).size() != ids.size() || !allowed.containsAll(ids) || !allowed.contains(input.payerId())) throw ApiException.bad("付款人和分摊人必须来自本账本，不能重复");
    Map<Long, Long> allocations;
    if ("EQUAL".equals(input.splitMode())) allocations = LedgerMoney.equal(amount, ids);
    else if ("CUSTOM".equals(input.splitMode())) {
      allocations = new TreeMap<>(); for (var s : selected) allocations.put(s.userId(), LedgerMoney.cents(s.amount(), true));
      if (allocations.values().stream().mapToLong(Long::longValue).sum() != amount) throw ApiException.bad("自定义分摊合计必须等于开销金额");
    } else throw ApiException.bad("请选择平均分或自定义金额");
    var values = new ArrayList<Object>(List.of(purpose, amount, input.payerId(), input.occurredOn(), input.splitMode()));
    allocations.forEach((id, cents) -> { values.add(id); values.add(cents); });
    return new NormalizedExpense(purpose, amount, allocations, hash(values));
  }
  private void currentParticipants(GatheringLedger ledger, ExpenseInput input) {
    var ids = new HashSet<>(input.shares().stream().map(ShareInput::userId).toList()); ids.add(input.payerId());
    for (var id : ids) if (!access.isMember(ledger.circleId, id)) throw ApiException.bad("已离开圈子的成员不能参与新增或修改后的开销");
  }
  private void setExpense(LedgerExpense expense, ExpenseInput input, NormalizedExpense normalized) {
    expense.purpose = normalized.purpose(); expense.amountCents = normalized.cents(); expense.payerId = input.payerId();
    expense.occurredOn = input.occurredOn(); expense.splitMode = input.splitMode(); expense.updatedAt = now();
  }
  private void saveShares(LedgerExpense expense, Map<Long, Long> allocations) {
    for (var allocation : allocations.entrySet()) {
      var share = new LedgerExpenseShare(); share.ledgerId = expense.ledgerId; share.expenseId = expense.id;
      share.userId = allocation.getKey(); share.amountCents = allocation.getValue(); shares.insert(share);
    }
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail addExpense(Long circleId, Long id, Long userId, ExpenseInput input) {
    var ledger = writable(circleId, id, userId); key(input.requestKey()); var normalized = normalize(input, ledger);
    var existing = expenses.selectOne(new QueryWrapper<LedgerExpense>().eq("ledger_id", id).eq("recorded_by", userId).eq("request_key", input.requestKey()));
    if (existing != null) { if (!normalized.hash().equals(existing.requestHash)) throw conflict("这笔记账已处理，请核对账本后再记新开销"); return view(ledger, userId); }
    revision(ledger, input.revision()); unlocked(id); currentParticipants(ledger, input);
    if (expenses.selectCount(new QueryWrapper<LedgerExpense>().eq("ledger_id", id)) >= 500) throw ApiException.bad("每本账本最多记录 500 笔开销");
    var expense = new LedgerExpense(); expense.ledgerId = id; expense.recordedBy = userId;
    expense.requestKey = input.requestKey(); expense.requestHash = normalized.hash(); expense.createdAt = now(); expense.voidReason = "";
    setExpense(expense, input, normalized); expense.createdAt = expense.updatedAt;
    expenses.insert(expense); saveShares(expense, normalized.allocations()); changed(ledger); return view(ledger, userId);
  }
  private LedgerExpense manageableExpense(GatheringLedger ledger, Long expenseId, Long userId) {
    var expense = expenses.selectById(expenseId);
    if (expense == null || !ledger.id.equals(expense.ledgerId)) throw ApiException.notFound();
    if (!expense.recordedBy.equals(userId) && !manager(ledger, userId)) throw ApiException.forbidden();
    if (expense.voidedAt != null) throw conflict("这笔开销已经作废，原记录仍保留"); return expense;
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail editExpense(Long circleId, Long id, Long expenseId, Long userId, ExpenseInput input) {
    var ledger = writable(circleId, id, userId); revision(ledger, input.revision()); unlocked(id);
    var expense = manageableExpense(ledger, expenseId, userId); var normalized = normalize(input, ledger); currentParticipants(ledger, input);
    setExpense(expense, input, normalized); expenses.updateById(expense);
    shares.delete(new QueryWrapper<LedgerExpenseShare>().eq("expense_id", expenseId)); saveShares(expense, normalized.allocations()); changed(ledger); return view(ledger, userId);
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail voidExpense(Long circleId, Long id, Long expenseId, Long userId, Reason input) {
    var ledger = writable(circleId, id, userId); revision(ledger, input.revision()); unlocked(id);
    var expense = manageableExpense(ledger, expenseId, userId); expense.voidReason = text(input.reason(), 300, true);
    expense.voidedBy = userId; expense.voidedAt = now(); expense.updatedAt = expense.voidedAt; expenses.updateById(expense); changed(ledger); return view(ledger, userId);
  }

  private static final class Totals { long owed, paid, sent, received; long net() { return paid - owed + sent - received; } }
  private Map<Long, Totals> totals(List<LedgerParticipant> people, List<LedgerExpense> rows, List<LedgerExpenseShare> allocations, List<LedgerSettlement> records) {
    var totals = new TreeMap<Long, Totals>(); for (var p : people) totals.put(p.userId, new Totals()); var active = new HashSet<Long>();
    for (var e : rows) if (e.voidedAt == null) { active.add(e.id); totals.get(e.payerId).paid += e.amountCents; }
    for (var s : allocations) if (active.contains(s.expenseId)) totals.get(s.userId).owed += s.amountCents;
    for (var s : records) if (s.reversedAt == null) { totals.get(s.fromUserId).sent += s.amountCents; totals.get(s.toUserId).received += s.amountCents; }
    return totals;
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail settle(Long circleId, Long id, Long userId, Settle input) {
    var ledger = writable(circleId, id, userId); key(input.requestKey());
    if (!input.confirmed() || input.fromUserId() == null || input.toUserId() == null || input.fromUserId().equals(input.toUserId())) throw ApiException.bad("请核对付款人和收款人，并明确确认线下已经结清");
    var note = text(input.note(), 300, false); long amount = LedgerMoney.cents(input.amount(), false); var hash = hash(List.of(input.fromUserId(), input.toUserId(), amount, note));
    var existing = settlements.selectOne(new QueryWrapper<LedgerSettlement>().eq("ledger_id", id).eq("confirmed_by", userId).eq("request_key", input.requestKey()));
    if (existing != null) { if (!hash.equals(existing.requestHash)) throw conflict("这次结算已确认，请刷新核对记录"); return view(ledger, userId); }
    revision(ledger, input.revision());
    if (!userId.equals(input.fromUserId()) && !userId.equals(input.toUserId()) && !manager(ledger, userId)) throw ApiException.forbidden();
    var balances = view(ledger, userId).balances().stream().collect(Collectors.toMap(Balance::userId, b -> new java.math.BigDecimal(b.net()).movePointRight(2).longValueExact()));
    var from = balances.get(input.fromUserId()); var to = balances.get(input.toUserId());
    if (from == null || to == null || from >= 0 || to <= 0 || amount > -from || amount > to) throw ApiException.bad("结算金额不能超过付款人的待付金额或收款人的待收金额");
    if (settlements.selectCount(new QueryWrapper<LedgerSettlement>().eq("ledger_id", id)) >= 1000) throw ApiException.bad("每本账本最多保留 1000 条结算记录");
    var record = new LedgerSettlement(); record.ledgerId = id; record.fromUserId = input.fromUserId(); record.toUserId = input.toUserId();
    record.amountCents = amount; record.note = note; record.confirmedBy = userId; record.confirmedAt = now();
    record.requestKey = input.requestKey(); record.requestHash = hash; record.reverseReason = ""; settlements.insert(record); changed(ledger); return view(ledger, userId);
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail reverse(Long circleId, Long id, Long settlementId, Long userId, Reason input) {
    var ledger = writable(circleId, id, userId); revision(ledger, input.revision()); var record = settlements.selectById(settlementId);
    if (record == null || !id.equals(record.ledgerId)) throw ApiException.notFound();
    if (!userId.equals(record.confirmedBy) && !manager(ledger, userId)) throw ApiException.forbidden();
    if (record.reversedAt != null) throw conflict("这条结算已经撤销，原记录仍保留");
    record.reverseReason = text(input.reason(), 300, true); record.reversedBy = userId; record.reversedAt = now(); settlements.updateById(record); changed(ledger); return view(ledger, userId);
  }

  private Detail view(GatheringLedger ledger, Long userId) {
    var circle = access.requireCircle(ledger.circleId, userId); var people = people(ledger.id);
    if (!visible(people, userId)) throw ApiException.notFound();
    var rows = expenses.selectList(new QueryWrapper<LedgerExpense>().eq("ledger_id", ledger.id).orderByDesc("occurred_on", "id"));
    var allocations = shares.selectList(new QueryWrapper<LedgerExpenseShare>().eq("ledger_id", ledger.id).orderByAsc("user_id"));
    var records = settlements.selectList(new QueryWrapper<LedgerSettlement>().eq("ledger_id", ledger.id).orderByDesc("id"));
    boolean writable = "ACTIVE".equals(circle.status), manager = manager(ledger, userId); boolean locked = records.stream().anyMatch(s -> s.reversedAt == null);
    var activeIds = members.selectList(new QueryWrapper<CircleMember>().eq("circle_id", ledger.circleId)).stream().map(m -> m.userId).collect(Collectors.toSet());
    var expenseViews = rows.stream().map(e -> new Expense(e.id, e.purpose, LedgerMoney.format(e.amountCents), e.payerId, e.recordedBy,
      e.occurredOn, e.splitMode, allocations.stream().filter(s -> s.expenseId.equals(e.id)).map(s -> new Share(s.userId, LedgerMoney.format(s.amountCents))).toList(),
      utc(e.createdAt), utc(e.updatedAt), e.voidedBy, utc(e.voidedAt), e.voidReason, writable && !locked && e.voidedAt == null && (manager || e.recordedBy.equals(userId)))).toList();
    var settlementViews = records.stream().map(s -> new Settlement(s.id, s.fromUserId, s.toUserId, LedgerMoney.format(s.amountCents), s.note, s.confirmedBy,
      utc(s.confirmedAt), s.reversedBy, utc(s.reversedAt), s.reverseReason, writable && s.reversedAt == null && (manager || s.confirmedBy.equals(userId)))).toList();
    var totals = totals(people, rows, allocations, records);
    var balanceViews = totals.entrySet().stream().map(e -> { var t = e.getValue(); return new Balance(e.getKey(), LedgerMoney.format(t.owed), LedgerMoney.format(t.paid), LedgerMoney.format(t.sent), LedgerMoney.format(t.received), LedgerMoney.format(t.net())); }).toList();
    var debts = new TreeMap<Long, Long>(); var credits = new TreeMap<Long, Long>();
    totals.forEach((person, total) -> { if (total.net() < 0) debts.put(person, -total.net()); if (total.net() > 0) credits.put(person, total.net()); });
    var transfers = new ArrayList<Transfer>();
    for (var debt : debts.entrySet()) for (var credit : credits.entrySet()) {
      long amount = Math.min(debt.getValue(), credit.getValue()); if (amount == 0) continue;
      transfers.add(new Transfer(debt.getKey(), credit.getKey(), LedgerMoney.format(amount), writable && (manager || userId.equals(debt.getKey()) || userId.equals(credit.getKey()))));
      debt.setValue(debt.getValue() - amount); credit.setValue(credit.getValue() - amount);
    }
    return new Detail(ledger.id, ledger.circleId, ledger.creatorId, ledger.title, ledger.description, ledger.revision, writable, locked,
      people.stream().map(p -> new Participant(p.userId, p.displayName, activeIds.contains(p.userId))).toList(), expenseViews,
      LedgerMoney.format(rows.stream().filter(e -> e.voidedAt == null).mapToLong(e -> e.amountCents).sum()), balanceViews, transfers, settlementViews, utc(ledger.createdAt));
  }
}
