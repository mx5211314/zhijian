package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.ledger.*;
import cn.between.ledger.LedgerContracts.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class LedgerIntegrationTest {
  @Autowired LedgerService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired org.mybatis.spring.SqlSessionTemplate sql;
  AppUser owner, alice, bob, observer, outsider;
  Long circleId;
  @BeforeEach void setup() {
    owner = account("圈主"); alice = account("小林"); bob = account("阿远"); observer = account("旁观者"); outsider = account("圈外人");
    circleId = circles.create(owner.id, "旅行账本测试", "", "forest").id();
    for (var u : List.of(alice, bob, observer)) circles.addMember(circleId, u.id, "MEMBER");
  }
  AppUser account(String name) {
    var u = new AppUser(); u.username = "ledger_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20); u.displayName = name;
    u.passwordHash = "hash"; u.avatarColor = "sage"; u.bio = ""; u.authVersion = 0L; u.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  String key() { return UUID.randomUUID().toString(); }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  Detail ledger() { return service.create(circleId, owner.id, new Create("周末旅行", "一起算清", List.of(owner.id, alice.id, bob.id), key())); }
  ExpenseInput equal(Detail ledger, Long payer, String amount, Long... ids) {
    return new ExpenseInput("晚饭", amount, payer, LocalDate.of(2026,11,26), "EQUAL", Arrays.stream(ids).map(id -> new ShareInput(id, null)).toList(), ledger.revision(), key());
  }
  Detail dinner() { var d = ledger(); return service.addExpense(circleId, d.id(), owner.id, equal(d, owner.id, "90.00", owner.id, alice.id, bob.id)); }
  Balance balance(Detail d, AppUser user) { return d.balances().stream().filter(b -> b.userId().equals(user.id)).findFirst().orElseThrow(); }
  Settle settleInput(Detail d, AppUser from, AppUser to, String amount) { return new Settle(from.id, to.id, amount, "线下已核对", true, d.revision(), key()); }
  void rejected(Runnable action, HttpStatus status) { assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(status)); }

  @Test void equalSplitRemainderUsesStableIdsAndBalancesAlwaysSumToZero() {
    var d = ledger(); d = service.addExpense(circleId, d.id(), alice.id, equal(d, owner.id, "100.00", bob.id, alice.id, owner.id));
    assertThat(d.expenses().getFirst().shares()).extracting(Share::amount).containsExactly("33.34", "33.33", "33.33");
    assertThat(balance(d, owner).paid()).isEqualTo("100.00"); assertThat(balance(d, owner).net()).isEqualTo("66.66");
    assertThat(d.expenses().getFirst().recordedBy()).isEqualTo(alice.id);
    assertThat(d.expenses().getFirst().updatedAt()).isEqualTo(d.expenses().getFirst().createdAt());
    assertThat(d.balances().stream().mapToLong(b -> new java.math.BigDecimal(b.net()).movePointRight(2).longValueExact()).sum()).isZero();
  }
  @Test void payerCanBeExcludedAndCustomZeroSharesArePreserved() {
    var d = ledger(); d = service.addExpense(circleId, d.id(), bob.id, new ExpenseInput("车费", "0.03", owner.id,
      LocalDate.of(2026,11,26), "CUSTOM", List.of(new ShareInput(alice.id, "0.03"), new ShareInput(bob.id, "0")), d.revision(), key()));
    assertThat(balance(d, owner).owed()).isEqualTo("0.00"); assertThat(balance(d, alice).net()).isEqualTo("-0.03");
    assertThat(d.expenses().getFirst().shares()).extracting(Share::amount).containsExactly("0.03", "0.00");
  }
  @Test void tinyExpenseAllowsZeroEqualSharesWithoutLosingCents() {
    var d = ledger(); d = service.addExpense(circleId, d.id(), owner.id, equal(d, owner.id, "0.01", bob.id, alice.id, owner.id));
    assertThat(d.expenses().getFirst().shares()).extracting(Share::amount).containsExactly("0.01", "0.00", "0.00"); assertThat(d.transfers()).isEmpty();
  }
  @Test void rejectsInvalidAmountsAndCustomMismatch() {
    var d = ledger();
    for (var amount : List.of("0", "-1", "NaN", "1e2", "1.001", "1000000", "01.00", " 1.00"))
      rejected(() -> service.addExpense(circleId, d.id(), owner.id, equal(d, owner.id, amount, owner.id)), HttpStatus.BAD_REQUEST);
    rejected(() -> service.addExpense(circleId,d.id(),owner.id,new ExpenseInput("晚饭","10",owner.id,LocalDate.now(),"CUSTOM",List.of(new ShareInput(owner.id,"9.99")),0L,key())),HttpStatus.BAD_REQUEST);
    assertThat(service.detail(circleId,d.id(),owner.id).expenses()).isEmpty();
  }
  @Test void rejectsDuplicateForeignAndMissingParticipants() {
    rejected(() -> service.create(circleId,owner.id,new Create("账本","",List.of(owner.id,owner.id),key())),HttpStatus.BAD_REQUEST);
    rejected(() -> service.create(circleId,owner.id,new Create("账本","",List.of(alice.id),key())),HttpStatus.BAD_REQUEST);
    rejected(() -> service.create(circleId,owner.id,new Create("账本","",List.of(owner.id,outsider.id),key())),HttpStatus.BAD_REQUEST);
    var d=ledger(); rejected(()->service.addExpense(circleId,d.id(),owner.id,equal(d,outsider.id,"10",owner.id)),HttpStatus.BAD_REQUEST);
    rejected(()->service.addExpense(circleId,d.id(),owner.id,equal(d,owner.id,"10",alice.id,alice.id)),HttpStatus.BAD_REQUEST);
    rejected(()->service.addExpense(circleId,d.id(),owner.id,equal(d,owner.id,"10",observer.id)),HttpStatus.BAD_REQUEST);
  }
  @Test void creationAndExpenseRetriesDoNotDuplicateAndChangedPayloadConflicts() {
    var input=new Create("行程账本","",List.of(owner.id,alice.id),key()); var d=service.create(circleId,owner.id,input);
    assertThat(service.create(circleId,owner.id,input).id()).isEqualTo(d.id());
    rejected(()->service.create(circleId,owner.id,new Create("另一本","",input.participantIds(),input.requestKey())),HttpStatus.CONFLICT);
    var expense=equal(d,owner.id,"20",owner.id,alice.id); var saved=service.addExpense(circleId,d.id(),owner.id,expense);
    assertThat(service.addExpense(circleId,d.id(),owner.id,expense).revision()).isEqualTo(saved.revision());
    rejected(()->service.addExpense(circleId,d.id(),owner.id,new ExpenseInput("不同用途",expense.amount(),expense.payerId(),expense.occurredOn(),expense.splitMode(),expense.shares(),expense.revision(),expense.requestKey())),HttpStatus.CONFLICT);
    assertThat(service.detail(circleId,d.id(),owner.id).expenses()).hasSize(1);
  }
  @Test void staleVersionCannotOverwriteAndEditingRecomputesShares() {
    var d=dinner(); var original=d.expenses().getFirst(); var newExpense=equal(d,alice.id,"60",owner.id,alice.id);
    var edited=service.editExpense(circleId,d.id(),original.id(),owner.id,newExpense); assertThat(edited.total()).isEqualTo("60.00");
    assertThat(balance(edited,bob).owed()).isEqualTo("0.00"); assertThat(balance(edited,alice).paid()).isEqualTo("60.00");
    rejected(()->service.editExpense(circleId,d.id(),original.id(),owner.id,newExpense),HttpStatus.CONFLICT);
    assertThat(edited.expenses().getFirst().createdAt()).isEqualTo(original.createdAt());
  }
  @Test void onlyRecorderCreatorOrParticipatingManagerCanManageExpenses() {
    var d=ledger(); d=service.addExpense(circleId,d.id(),alice.id,equal(d,owner.id,"9",owner.id,alice.id));
    var current=d; rejected(()->service.voidExpense(circleId,current.id(),current.expenses().getFirst().id(),bob.id,new Reason(current.revision(),"误记")),HttpStatus.FORBIDDEN);
    var voided=service.voidExpense(circleId,d.id(),d.expenses().getFirst().id(),alice.id,new Reason(d.revision(),"重复记账"));
    assertThat(voided.total()).isEqualTo("0.00"); assertThat(voided.expenses()).hasSize(1); assertThat(voided.expenses().getFirst().voidReason()).isEqualTo("重复记账");
    assertThat(voided.expenses().getFirst().shares()).hasSize(2);
  }
  @Test void partialSettlementLocksExpensesAndReversalRestoresBalanceWithHistory() {
    var d=dinner(); var input=settleInput(d,alice,owner,"10.00"); var paid=service.settle(circleId,d.id(),alice.id,input);
    assertThat(balance(paid,alice).net()).isEqualTo("-20.00"); assertThat(balance(paid,alice).sent()).isEqualTo("10.00"); assertThat(balance(paid,owner).received()).isEqualTo("10.00"); assertThat(paid.expensesLocked()).isTrue();
    assertThat(service.settle(circleId,d.id(),alice.id,input).settlements()).hasSize(1);
    rejected(()->service.addExpense(circleId,d.id(),owner.id,equal(paid,owner.id,"1",owner.id)),HttpStatus.CONFLICT);
    var record=paid.settlements().getFirst(); var reversed=service.reverse(circleId,d.id(),record.id(),alice.id,new Reason(paid.revision(),"尚未到账"));
    assertThat(balance(reversed,alice).net()).isEqualTo("-30.00"); assertThat(reversed.expensesLocked()).isFalse();
    assertThat(reversed.settlements().getFirst().confirmedBy()).isEqualTo(alice.id); assertThat(reversed.settlements().getFirst().reversedAt()).isNotNull();
    assertThat(service.addExpense(circleId,d.id(),owner.id,equal(reversed,owner.id,"1",owner.id)).expenses()).hasSize(2);
  }
  @Test void confirmingAllSuggestionsSettlesExactlyAndKeepsAuditTrail() {
    var d=dinner(); d=service.settle(circleId,d.id(),owner.id,settleInput(d,alice,owner,"30"));
    d=service.settle(circleId,d.id(),bob.id,settleInput(d,bob,owner,"30"));
    assertThat(d.transfers()).isEmpty(); assertThat(d.balances()).allMatch(b->b.net().equals("0.00"));
    assertThat(d.settlements()).hasSize(2).allMatch(s->s.confirmedAt()!=null); assertThat(service.list(circleId,alice.id,null).items().getFirst().settled()).isTrue();
  }
  @Test void rejectsOverpaymentWrongDirectionAndUnauthorizedSettlementOrReversal() {
    var d=dinner(); rejected(()->service.settle(circleId,d.id(),alice.id,settleInput(d,alice,owner,"30.01")),HttpStatus.BAD_REQUEST);
    rejected(()->service.settle(circleId,d.id(),owner.id,settleInput(d,owner,alice,"1")),HttpStatus.BAD_REQUEST);
    rejected(()->service.settle(circleId,d.id(),bob.id,settleInput(d,alice,owner,"1")),HttpStatus.FORBIDDEN);
    rejected(()->service.settle(circleId,d.id(),alice.id,new Settle(alice.id,owner.id,"1","",false,d.revision(),key())),HttpStatus.BAD_REQUEST);
    var paid=service.settle(circleId,d.id(),alice.id,settleInput(d,alice,owner,"1"));
    rejected(()->service.reverse(circleId,d.id(),paid.settlements().getFirst().id(),bob.id,new Reason(paid.revision(),"误记")),HttpStatus.FORBIDDEN);
  }
  @Test void outsiderNonparticipantAndManagerCannotReadOtherPeoplesLedger() {
    var d=ledger(); rejected(()->service.detail(circleId,d.id(),outsider.id),HttpStatus.NOT_FOUND);
    rejected(()->service.detail(circleId,d.id(),observer.id),HttpStatus.NOT_FOUND); assertThat(service.list(circleId,observer.id,null).items()).isEmpty();
    db.update("UPDATE circle_member SET role='ADMIN' WHERE circle_id=? AND user_id=?",circleId,observer.id);
    sql.clearCache();
    rejected(()->service.detail(circleId,d.id(),observer.id),HttpStatus.NOT_FOUND);
    rejected(()->service.addExpense(circleId,d.id(),observer.id,equal(d,owner.id,"1",owner.id)),HttpStatus.NOT_FOUND);
    var other=circles.create(owner.id,"其他圈子","","forest").id(); rejected(()->service.detail(other,d.id(),owner.id),HttpStatus.NOT_FOUND);
  }
  @Test void blockingInEitherDirectionHidesEntireLedgerAndTotals() {
    var d=dinner(); blocks.add(alice.id,bob.id);
    rejected(()->service.detail(circleId,d.id(),alice.id),HttpStatus.NOT_FOUND); rejected(()->service.detail(circleId,d.id(),bob.id),HttpStatus.NOT_FOUND);
    assertThat(service.list(circleId,alice.id,null).items()).isEmpty(); assertThat(service.detail(circleId,d.id(),owner.id).total()).isEqualTo("90.00");
  }
  @Test void leavingPreservesAccountsButRemovesAccessAndPreventsNewShares() {
    var d=dinner(); db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circleId,alice.id); sql.clearCache();
    rejected(()->service.detail(circleId,d.id(),alice.id),HttpStatus.NOT_FOUND); var kept=service.detail(circleId,d.id(),owner.id);
    assertThat(kept.participants()).filteredOn(p->p.userId().equals(alice.id)).allMatch(p->!p.active()); assertThat(balance(kept,alice).owed()).isEqualTo("30.00");
    rejected(()->service.addExpense(circleId,d.id(),owner.id,equal(kept,owner.id,"1",alice.id)),HttpStatus.BAD_REQUEST);
    var paid=service.settle(circleId,d.id(),owner.id,settleInput(kept,alice,owner,"30")); assertThat(balance(paid,alice).net()).isEqualTo("0.00");
    circles.addMember(circleId,alice.id,"MEMBER"); assertThat(service.detail(circleId,d.id(),alice.id).settlements()).hasSize(1);
  }
  @Test void archiveIsReadOnlyAndCrossLedgerExpenseAndSettlementIdsAreRejected() {
    var a=dinner(); var b=dinner();
    rejected(()->service.voidExpense(circleId,b.id(),a.expenses().getFirst().id(),owner.id,new Reason(b.revision(),"误记")),HttpStatus.NOT_FOUND);
    var paid=service.settle(circleId,a.id(),owner.id,settleInput(a,alice,owner,"1"));
    rejected(()->service.reverse(circleId,b.id(),paid.settlements().getFirst().id(),owner.id,new Reason(b.revision(),"误记")),HttpStatus.NOT_FOUND);
    db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId); sql.clearCache(); var archived=service.detail(circleId,a.id(),owner.id);
    assertThat(archived.canWrite()).isFalse(); assertThat(archived.transfers()).allMatch(t->!t.canConfirm());
    rejected(()->service.settle(circleId,a.id(),owner.id,settleInput(archived,bob,owner,"1")),HttpStatus.BAD_REQUEST);
    rejected(()->service.create(circleId,owner.id,new Create("新账本","",List.of(owner.id),key())),HttpStatus.BAD_REQUEST);
  }
  @Test void listPaginationFiltersUnauthorizedRowsBeforeChoosingCursor() {
    for(int i=0;i<14;i++) ledger();
    service.create(circleId,owner.id,new Create("仅我自己","",List.of(owner.id),key()));
    var first=service.list(circleId,alice.id,null); assertThat(first.items()).hasSize(12); assertThat(first.nextCursor()).isNotNull();
    var second=service.list(circleId,alice.id,first.nextCursor()); assertThat(second.items()).hasSize(2); assertThat(second.nextCursor()).isNull();
    assertThat(first.items()).noneMatch(s->s.title().equals("仅我自己"));
  }
  @Test void httpRequiresLoginCsrfValidationAndStringAmounts() throws Exception {
    var d=ledger(); var url="/api/circles/"+circleId+"/ledgers";
    mvc.perform(get(url)).andExpect(status().isUnauthorized());
    var input=new Create("HTTP账本","",List.of(owner.id),key());
    mvc.perform(post(url).with(user(principal(owner))).contentType("application/json").content(json.writeValueAsString(input))).andExpect(status().isForbidden());
    mvc.perform(post(url).with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input))).andExpect(status().isOk()).andExpect(jsonPath("total").value("0.00"));
    var expense=equal(d,owner.id,"1.00",owner.id); var tree=json.valueToTree(expense); ((com.fasterxml.jackson.databind.node.ObjectNode)tree).put("amount",1.00);
    mvc.perform(post(url+"/"+d.id()+"/expenses").with(user(principal(owner))).with(csrf()).contentType("application/json").content(tree.toString())).andExpect(status().isBadRequest());
    mvc.perform(get(url+"/"+d.id()).with(user(principal(observer)))).andExpect(status().isNotFound());
    mvc.perform(get(url+"/"+d.id()).with(user(principal(owner)))).andExpect(status().isOk()).andExpect(header().string("Cache-Control", "private, no-store"));
  }
}
