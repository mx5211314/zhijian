package cn.between.auth;

import cn.between.common.ApiException;
import cn.between.domain.AccountSecurityEvent;
import cn.between.persistence.AccountSecurityEventMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SecurityEventService {
  private final AccountSecurityEventMapper events;

  public SecurityEventService(AccountSecurityEventMapper events) {
    this.events = events;
  }

  public record EventView(Long id, String kind, String title, String body, String deviceName, String addressHint, boolean alert, boolean read, OffsetDateTime createdAt) {}
  public record EventPage(List<EventView> items, Long nextCursor) {}
  public record Summary(long unreadCount, Long latestId, List<EventView> alerts) {}

  @Transactional
  public void record(Long userId, String kind, String body, boolean alert) {
    var request = DeviceRequestInfo.currentRequest();
    record(userId, kind, body, alert, DeviceRequestInfo.name(request), DeviceRequestInfo.address(request));
  }

  @Transactional
  public void record(Long userId, String kind, String body, boolean alert, String deviceName, String addressHint) {
    var now = LocalDateTime.now(Clock.systemUTC());
    events.delete(new QueryWrapper<AccountSecurityEvent>().eq("user_id", userId).lt("created_at", now.minusDays(90)));
    var event = new AccountSecurityEvent();
    event.userId = userId;
    event.kind = kind;
    event.body = body;
    event.deviceName = deviceName;
    event.addressHint = addressHint;
    event.alert = alert;
    event.createdAt = now;
    events.insert(event);
  }

  private QueryWrapper<AccountSecurityEvent> recent(Long userId) {
    return new QueryWrapper<AccountSecurityEvent>().eq("user_id", userId)
      .ge("created_at", LocalDateTime.now(Clock.systemUTC()).minusDays(90));
  }

  public EventPage list(Long userId, Long cursor) {
    var query = recent(userId).orderByDesc("id");
    if (cursor != null) query.lt("id", cursor);
    var rows = events.selectList(query.last("LIMIT 21"));
    var items = rows.stream().limit(20).map(this::view).toList();
    return new EventPage(items, rows.size() > 20 ? items.getLast().id() : null);
  }

  public Summary summary(Long userId) {
    var unread = recent(userId).eq("alert", true).isNull("read_at");
    long count = events.selectCount(unread);
    var rows = events.selectList(unread.orderByDesc("id").last("LIMIT 3"));
    return new Summary(count, rows.isEmpty() ? null : rows.getFirst().id, rows.stream().map(this::view).toList());
  }

  public List<Long> unreadIds(Long userId) {
    return events.selectList(recent(userId).eq("alert",true).isNull("read_at").orderByAsc("id"))
      .stream().map(event->event.id).toList();
  }

  public void readIds(Long userId, List<Long> ids) {
    if (!ids.isEmpty()) events.update(null,new UpdateWrapper<AccountSecurityEvent>().eq("user_id",userId)
      .eq("alert",true).isNull("read_at").in("id",ids).set("read_at",LocalDateTime.now(Clock.systemUTC())));
  }

  @Transactional
  public Summary read(Long userId, Long throughId) {
    var boundary = events.selectById(throughId);
    if (boundary == null || !userId.equals(boundary.userId)) throw ApiException.notFound();
    events.update(null, new UpdateWrapper<AccountSecurityEvent>()
      .eq("user_id", userId).eq("alert", true).isNull("read_at").le("id", throughId)
      .set("read_at", LocalDateTime.now(Clock.systemUTC())));
    return summary(userId);
  }

  private EventView view(AccountSecurityEvent event) {
    return new EventView(event.id, event.kind, title(event.kind), event.body, event.deviceName, event.addressHint,
      Boolean.TRUE.equals(event.alert), event.readAt != null || !Boolean.TRUE.equals(event.alert), event.createdAt.atOffset(ZoneOffset.UTC));
  }

  private String title(String kind) {
    return switch (kind) {
      case "NEW_DEVICE_LOGIN" -> "新设备登录";
      case "PASSKEY_ADDED" -> "Passkey 已添加";
      case "PASSKEY_REMOVED" -> "Passkey 已移除";
      case "PASSKEY_LOGIN" -> "Passkey 登录";
      case "TWO_FACTOR_ENABLED" -> "双因素验证已开启";
      case "TWO_FACTOR_DISABLED" -> "双因素验证已关闭";
      case "DEVICE_TRUSTED" -> "已设置信任设备";
      case "DEVICE_UNTRUSTED" -> "已撤销信任设备";
      case "AUTH_FACTORS_RESET" -> "高级认证凭据已重置";
      case "LOGIN" -> "账号登录";
      case "SESSION_IMPORTED" -> "已有登录设备已登记";
      case "PASSWORD_CHANGED" -> "登录密码已修改";
      case "PASSWORD_RECOVERED" -> "登录密码已重设";
      case "EMAIL_BOUND" -> "找回邮箱已绑定";
      case "EMAIL_CHANGED" -> "找回邮箱已更换";
      case "EMAIL_UNBOUND" -> "找回邮箱已解除绑定";
      case "RECOVERY_CODES_RENEWED" -> "恢复码已更新";
      case "DEVICE_SIGNED_OUT" -> "登录设备已退出";
      case "OTHER_DEVICES_SIGNED_OUT" -> "其他设备已退出";
      case "ALL_DEVICES_SIGNED_OUT" -> "全部设备已退出";
      default -> "账号安全操作";
    };
  }
}
