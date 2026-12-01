package cn.between.shareditem;

import cn.between.domain.SharedItemLoan;
import cn.between.persistence.SharedItemLoanMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import org.springframework.stereotype.Service;

/** 每条借用独立事务，与批准、交接、延期复用同一锁顺序。 */
@Service
public class SharedItemReminderService {
  private final SharedItemLoanMapper loans;
  private final SharedItemService service;
  public SharedItemReminderService(SharedItemLoanMapper loans, SharedItemService service) { this.loans=loans; this.service=service; }
  public void dispatch(Instant instant) {
    var date=instant.atZone(ZoneId.of("Asia/Shanghai")).toLocalDate(); Long cursor=0L;
    while (true) {
      var page=loans.selectList(new QueryWrapper<SharedItemLoan>().eq("status","BORROWED").le("due_on",date).gt("id",cursor).orderByAsc("id").last("LIMIT 100"));
      for (var loan:page) service.remindOne(loan.id,date);
      if (page.size()<100) return;
      cursor=page.getLast().id;
    }
  }
}
