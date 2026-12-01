package cn.between.feedback;

import cn.between.admin.AdminPolicy;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.domain.SiteFeedback;
import cn.between.domain.SiteFeedbackMessage;
import cn.between.feedback.FeedbackContracts.*;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.SiteFeedbackMapper;
import cn.between.persistence.SiteFeedbackMessageMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FeedbackService {

  private static final int PAGE_SIZE = 20;
  private static final int MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
  private static final long MAX_PIXELS = 20_000_000L;
  private static final Set<String> CATEGORIES = Set.of(
    "DISPLAY_ISSUE",
    "UPLOAD_FAILURE",
    "PERMISSION_ISSUE",
    "OPERATION_FAILURE",
    "FEATURE_SUGGESTION"
  );
  private static final Set<String> STATUSES = Set.of(
    "PENDING",
    "PROCESSING",
    "RESOLVED"
  );

  private final SiteFeedbackMapper feedbacks;
  private final SiteFeedbackMessageMapper messages;
  private final AppUserMapper users;
  private final AdminPolicy admin;
  private final Clock clock;
  @org.springframework.beans.factory.annotation.Autowired
  private cn.between.operations.OperationsRepository operationsAudit;

  public FeedbackService(
    SiteFeedbackMapper feedbacks,
    SiteFeedbackMessageMapper messages,
    AppUserMapper users,
    AdminPolicy admin
  ) {
    this.feedbacks = feedbacks;
    this.messages = messages;
    this.users = users;
    this.admin = admin;
    this.clock = Clock.systemUTC();
  }

  @Transactional
  public Item create(Long userId, Create input) {
    requireUser(userId);
    if (input == null || input.category() == null || !CATEGORIES.contains(input.category())) throw ApiException.bad(
      "请选择有效的反馈类别"
    );
    if (input.description() == null) throw ApiException.bad("请描述遇到的问题");
    String description = input.description().strip();
    if (description.isEmpty()) throw ApiException.bad("请描述遇到的问题");
    if (description.length() > 4000) throw ApiException.bad("问题描述不能超过 4000 字");
    String path = validatePath(input.pagePath());
    byte[] screenshot = decodeScreenshot(input.screenshotDataUrl());

    var row = new SiteFeedback();
    row.userId = userId;
    row.category = input.category();
    row.description = description;
    row.pagePath = path;
    row.browserInfo = diagnostic(input.browserInfo(), 512, false);
    row.errorCode = diagnostic(input.errorCode(), 80, true);
    row.requestId = diagnostic(input.requestId(), 80, true);
    row.screenshotBytes = screenshot;
    row.status = "PENDING";
    row.createdAt = row.updatedAt = now();
    feedbacks.insert(row);
    return item(row);
  }

  @Transactional(readOnly = true)
  public Page mine(Long userId, Long cursor) {
    requireUser(userId);
    validateCursor(cursor);
    var query = new QueryWrapper<SiteFeedback>().eq("user_id", userId);
    if (cursor != null) query.lt("id", cursor);
    var rows = feedbacks.selectList(query.orderByDesc("id").last("LIMIT 21"));
    return page(rows);
  }

  @Transactional(readOnly = true)
  public Page managed(Long userId, String status, Long cursor) {
    admin.require(userId);
    if (status == null || !(status.equals("all") || STATUSES.contains(status))) throw ApiException.bad(
      "反馈状态筛选无效"
    );
    validateCursor(cursor);
    var query = new QueryWrapper<SiteFeedback>();
    if (!status.equals("all")) query.eq("status", status);
    if (cursor != null) query.lt("id", cursor);
    var rows = feedbacks.selectList(query.orderByDesc("id").last("LIMIT 21"));
    return page(rows);
  }

  @Transactional(readOnly = true)
  public Detail detail(Long userId, Long id) {
    requireCanRead(userId, id);
    var row = requireFeedback(id);
    var thread = messages.selectList(
      new QueryWrapper<SiteFeedbackMessage>()
        .eq("feedback_id", id)
        .orderByAsc("id")
    );
    var views = thread.stream().map(this::messageView).toList();
    return new Detail(item(row), views);
  }

  @Transactional(readOnly = true)
  public byte[] screenshot(Long userId, Long id) {
    requireCanRead(userId, id);
    var row = feedbacks.selectScreenshot(id);
    var screenshot = row == null ? null : row.screenshotBytes;
    if (screenshot == null || screenshot.length == 0) throw ApiException.notFound();
    return screenshot;
  }

  @Transactional
  public Message addMessage(Long userId, Long id, MessageInput input) {
    requireUser(userId);
    var row = locked(id);
    boolean isAdmin = admin.canManage(userId);
    if (!isAdmin && !row.userId.equals(userId)) throw ApiException.notFound();
    if (input == null || input.body() == null || input.body().isBlank()) throw ApiException.bad(
      "请填写补充内容"
    );
    String body = input.body().strip();
    if (body.length() > 4000) throw ApiException.bad("补充内容不能超过 4000 字");

    var message = new SiteFeedbackMessage();
    message.feedbackId = id;
    message.userId = userId;
    message.authorRole = isAdmin ? "ADMIN" : "USER";
    message.body = body;
    message.createdAt = now();
    messages.insert(message);
    if (isAdmin) operationsAudit.audit(userId, "FEEDBACK_REPLY", Long.toString(id));

    row.updatedAt = now();
    if (!isAdmin && row.status.equals("RESOLVED")) row.status = "PENDING";
    else if (isAdmin && row.status.equals("PENDING")) row.status = "PROCESSING";
    feedbacks.updateById(row);
    return messageView(message);
  }

  @Transactional
  public Item updateStatus(Long userId, Long id, StatusInput input) {
    admin.requireLocked(userId);
    if (input == null || input.status() == null || !STATUSES.contains(input.status())) throw ApiException.bad(
      "请选择有效的处理状态"
    );
    var row = locked(id);
    row.status = input.status();
    operationsAudit.audit(userId, "FEEDBACK_STATUS", Long.toString(id));
    row.updatedAt = now();
    feedbacks.updateById(row);
    return item(row);
  }

  private Page page(List<SiteFeedback> rows) {
    var shown = rows.subList(0, Math.min(rows.size(), PAGE_SIZE));
    return new Page(
      shown.stream().map(this::item).toList(),
      rows.size() > PAGE_SIZE ? shown.getLast().id : null
    );
  }

  private Item item(SiteFeedback row) {
    boolean hasScreenshot = row.screenshotBytes != null
      ? row.screenshotBytes.length > 0
      : row.id != null && feedbacks.hasScreenshot(row.id);
    return new Item(
      row.id,
      row.userId,
      row.category,
      row.description,
      row.pagePath,
      row.browserInfo,
      row.errorCode,
      row.requestId,
      hasScreenshot,
      row.status,
      row.createdAt,
      row.updatedAt
    );
  }

  private Message messageView(SiteFeedbackMessage message) {
    AppUser user = users.selectById(message.userId);
    return new Message(
      message.id,
      message.authorRole,
      user == null ? "已注销用户" : user.displayName,
      message.body,
      message.createdAt
    );
  }

  private SiteFeedback requireFeedback(Long id) {
    var row = feedbacks.selectById(id);
    if (row == null) throw ApiException.notFound();
    return row;
  }

  private SiteFeedback locked(Long id) {
    var row = feedbacks.lockById(id);
    if (row == null) throw ApiException.notFound();
    return row;
  }

  private void requireCanRead(Long userId, Long id) {
    requireUser(userId);
    var row = requireFeedback(id);
    if (!row.userId.equals(userId) && !admin.canManage(userId)) throw ApiException.notFound();
  }

  private void requireUser(Long userId) {
    if (userId == null || users.selectById(userId) == null) throw ApiException.notFound();
  }

  private static String validatePath(String raw) {
    if (raw == null || raw.isBlank()) return "";
    String path = raw.strip();
    if (
      path.length() > 240 ||
      !path.startsWith("/") ||
      path.startsWith("//") ||
      path.indexOf('\\') >= 0 ||
      path.indexOf('?') >= 0 ||
      path.indexOf('#') >= 0 ||
      path.chars().anyMatch(Character::isISOControl)
    ) throw ApiException.bad("页面位置无效");
    if (path.startsWith("/share/")) return "/share/[链接]";
    if (path.startsWith("/invite/")) return "/invite/[链接]";
    return path;
  }

  private static String diagnostic(String raw, int limit, boolean identifier) {
    if (raw == null || raw.isBlank()) return "";
    String value = raw.strip();
    if (value.length() > limit || value.chars().anyMatch(Character::isISOControl) ||
        (identifier && !value.matches("[A-Za-z0-9_.:-]+"))) throw ApiException.bad("问题诊断信息无效");
    return value;
  }

  private static byte[] decodeScreenshot(String dataUrl) {
    if (dataUrl == null || dataUrl.isBlank()) return null;
    if (dataUrl.length() > 4_200_000) throw ApiException.bad("截图超过 2 MB，请压缩后重试");
    int separator = dataUrl.indexOf(",");
    if (separator < 0) throw ApiException.bad("截图格式无效");
    String header = dataUrl.substring(0, separator).toLowerCase(Locale.ROOT);
    if (!header.equals("data:image/jpeg;base64") && !header.equals("data:image/png;base64")) throw ApiException.bad(
      "截图只支持 JPG 或 PNG"
    );
    try {
      byte[] original = Base64.getDecoder().decode(dataUrl.substring(separator + 1));
      if (original.length == 0 || original.length > MAX_SCREENSHOT_BYTES) throw ApiException.bad(
        "截图超过 2 MB，请压缩后重试"
      );
      BufferedImage image;
      try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
        if (stream == null) throw ApiException.bad("无法读取截图");
        var readers = ImageIO.getImageReaders(stream);
        if (!readers.hasNext()) throw ApiException.bad("无法识别截图");
        var reader = readers.next();
        try {
          reader.setInput(stream, true, true);
          var format = reader.getFormatName().toLowerCase(Locale.ROOT);
          if (!format.equals("png") && !format.equals("jpeg")) throw ApiException.bad("截图只支持 JPG 或 PNG");
          int width = reader.getWidth(0), height = reader.getHeight(0);
          if (width < 1 || height < 1 || (long) width * height > MAX_PIXELS) throw ApiException.bad(
            "无法识别截图或图片尺寸过大"
          );
          image = reader.read(0);
        } finally {
          reader.dispose();
        }
      }
      var flattened = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
      var graphics = flattened.createGraphics();
      try {
        graphics.setColor(Color.WHITE);
        graphics.fillRect(0, 0, flattened.getWidth(), flattened.getHeight());
        graphics.drawImage(image, 0, 0, null);
      } finally {
        graphics.dispose();
        image.flush();
      }
      var output = new ByteArrayOutputStream();
      try {
        if (!ImageIO.write(flattened, "jpeg", output)) throw ApiException.bad("截图转换失败");
      } finally {
        flattened.flush();
      }
      if (output.size() > MAX_SCREENSHOT_BYTES) throw ApiException.bad("处理后的截图超过 2 MB");
      return output.toByteArray();
    } catch (IllegalArgumentException | IOException ex) {
      throw ApiException.bad("截图读取失败，请重新选择图片");
    }
  }

  private static void validateCursor(Long cursor) {
    if (cursor != null && cursor < 1) throw ApiException.bad("反馈分页位置无效");
  }

  private LocalDateTime now() {
    return LocalDateTime.now(clock);
  }
}
