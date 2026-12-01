package cn.between.ledger;

import cn.between.auth.MemberPrincipal;
import cn.between.ledger.LedgerContracts.*;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/ledgers")
public class LedgerController {
  private final LedgerService service;
  public LedgerController(LedgerService service) { this.service = service; }
  @ModelAttribute public void privateResponse(HttpServletResponse response) { response.setHeader("Cache-Control", "private, no-store"); }
  @GetMapping public Page list(@PathVariable Long circleId, @RequestParam(required=false) Long cursor, @AuthenticationPrincipal MemberPrincipal user) { return service.list(circleId, user.id(), cursor); }
  @PostMapping public Detail create(@PathVariable Long circleId, @Valid @RequestBody Create input, @AuthenticationPrincipal MemberPrincipal user) { return service.create(circleId, user.id(), input); }
  @GetMapping("/{id}") public Detail detail(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal user) { return service.detail(circleId, id, user.id()); }
  @PostMapping("/{id}/expenses") public Detail addExpense(@PathVariable Long circleId, @PathVariable Long id, @Valid @RequestBody ExpenseInput input, @AuthenticationPrincipal MemberPrincipal user) { return service.addExpense(circleId, id, user.id(), input); }
  @PatchMapping("/{id}/expenses/{expenseId}") public Detail editExpense(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long expenseId, @Valid @RequestBody ExpenseInput input, @AuthenticationPrincipal MemberPrincipal user) { return service.editExpense(circleId, id, expenseId, user.id(), input); }
  @PostMapping("/{id}/expenses/{expenseId}/void") public Detail voidExpense(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long expenseId, @Valid @RequestBody Reason input, @AuthenticationPrincipal MemberPrincipal user) { return service.voidExpense(circleId, id, expenseId, user.id(), input); }
  @PostMapping("/{id}/settlements") public Detail settle(@PathVariable Long circleId, @PathVariable Long id, @Valid @RequestBody Settle input, @AuthenticationPrincipal MemberPrincipal user) { return service.settle(circleId, id, user.id(), input); }
  @PostMapping("/{id}/settlements/{settlementId}/reverse") public Detail reverse(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long settlementId, @Valid @RequestBody Reason input, @AuthenticationPrincipal MemberPrincipal user) { return service.reverse(circleId, id, settlementId, user.id(), input); }
}
