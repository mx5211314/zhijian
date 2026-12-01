package cn.between.auth;

import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RegistrationService {

  private final AppUserMapper users;
  private final PasswordEncoder passwords;
  private final CircleService circles;
  private final RegistrationProperties properties;

  public RegistrationService(
    AppUserMapper users,
    PasswordEncoder passwords,
    CircleService circles,
    RegistrationProperties properties
  ) {
    this.users = users;
    this.passwords = passwords;
    this.circles = circles;
    this.properties = properties;
  }

  public record Registration(AppUser account, Long circleId, Long joinRequestId) {}

  /** 有邀请时账号与入圈申请同进退，审批通过之前不创建成员。 */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Registration register(AuthController.Register input) {
    PasswordRules.validate(input.password(), input.confirmPassword());
    String invitation =
      input.invitation() == null ? "" : input.invitation().strip();
    if (
      invitation.isEmpty() && properties.requiresInvitation()
    ) throw ApiException.bad("当前注册需要朋友邀请，请填写有效邀请码");
    if (!invitation.isEmpty()) circles.preview(invitation);
    var username = input.username().toLowerCase(Locale.ROOT);
    if (
      users.selectCount(new QueryWrapper<AppUser>().eq("username", username)) >
      0
    ) {
      throw ApiException.bad("这个账号已经被使用了");
    }
    var user = new AppUser();
    user.username = username;
    user.passwordHash = passwords.encode(input.password());
    user.displayName = input.displayName().strip();
    user.bio = "";
    user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    user.authVersion = 0L;
    users.insert(user);
    var request = invitation.isEmpty()
      ? null
      : circles.request(invitation, user.id, input.joinMessage());
    return new Registration(user, null, request == null ? null : request.id());
  }
}
