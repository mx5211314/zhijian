package cn.between.ledger;

import cn.between.common.ApiException;
import java.math.BigDecimal;
import java.util.*;

public final class LedgerMoney {
  private LedgerMoney() {}
  public static long cents(String value, boolean allowZero) {
    if (value == null || !value.matches("(?:0|[1-9][0-9]{0,5})(?:\\.[0-9]{1,2})?"))
      throw ApiException.bad("金额请填写 0.01–999999.99 元，最多两位小数");
    long cents = new BigDecimal(value).movePointRight(2).longValueExact();
    if (cents == 0 && !allowZero) throw ApiException.bad("金额必须大于 0");
    return cents;
  }
  public static String format(long cents) { return BigDecimal.valueOf(cents, 2).toPlainString(); }
  public static Map<Long, Long> equal(long cents, Collection<Long> userIds) {
    var ids = userIds.stream().sorted().toList();
    if (ids.isEmpty() || new HashSet<>(ids).size() != ids.size()) throw ApiException.bad("请选择不重复的分摊人");
    var result = new LinkedHashMap<Long, Long>();
    for (int i = 0; i < ids.size(); i++) result.put(ids.get(i), cents / ids.size() + (i < cents % ids.size() ? 1 : 0));
    return result;
  }
}
