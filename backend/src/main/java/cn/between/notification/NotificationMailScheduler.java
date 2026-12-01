package cn.between.notification;

import cn.between.domain.NotificationPreference;
import cn.between.persistence.NotificationPreferenceMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import org.slf4j.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.*;

@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "between.notifications.scheduling-enabled", havingValue = "true", matchIfMissing = true)
public class NotificationMailScheduler {
  private static final Logger log = LoggerFactory.getLogger(NotificationMailScheduler.class);
  private final NotificationPreferenceMapper preferences;
  private final NotificationEmailService service;
  private long cursor = 0;
  @org.springframework.beans.factory.annotation.Autowired private cn.between.operations.OperationsGate operationsGate;
  public NotificationMailScheduler(NotificationPreferenceMapper preferences, NotificationEmailService service) { this.preferences = preferences; this.service = service; }
  @Scheduled(fixedDelayString = "${between.notifications.interval-ms:60000}", initialDelayString = "${between.notifications.interval-ms:60000}")
  public synchronized void tick() {
    operationsGate.background(this::deliverBatch);
  }
  private void deliverBatch() {
    var batch = preferences.selectList(new QueryWrapper<NotificationPreference>().gt("user_id", cursor).and(q -> q.eq("email_enabled", true).or().eq("announcement_email", true)).orderByAsc("user_id").last("LIMIT 100"));
    for (var row : batch) {
      try { service.deliver(row.userId, NotificationPreferenceService.now()); }
      catch (RuntimeException failure) { log.warn("订阅消息摘要本轮处理失败，保留待处理状态"); }
      cursor = row.userId;
    }
    if (batch.size() < 100) cursor = 0;
  }
}
