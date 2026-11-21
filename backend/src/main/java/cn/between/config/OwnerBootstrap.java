package cn.between.config;

import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
@Profile("prod")
public class OwnerBootstrap implements CommandLineRunner {

  private final AppUserMapper users;
  private final PasswordEncoder passwords;
  private final Environment env;

  public OwnerBootstrap(
    AppUserMapper users,
    PasswordEncoder passwords,
    Environment env
  ) {
    this.users = users;
    this.passwords = passwords;
    this.env = env;
  }

  @Override
  public void run(String... args) {
    if (users.selectCount(new QueryWrapper<>()) != 0) return;
    String username = env.getProperty("BOOTSTRAP_USERNAME", "");
    String password = env.getProperty("BOOTSTRAP_PASSWORD", "");
    if (
      !username.matches("[a-z0-9_]{3,24}") ||
      password.length() < 12 ||
      password.length() > 60 ||
      password.toLowerCase(java.util.Locale.ROOT).contains("replace-with") ||
      password.getBytes(StandardCharsets.UTF_8).length > 72
    ) throw new IllegalStateException(
      "首次生产启动必须设置 BOOTSTRAP_USERNAME 和至少 12 字符的 BOOTSTRAP_PASSWORD"
    );
    var user = new AppUser();
    user.username = username;
    user.passwordHash = passwords.encode(password);
    user.displayName = "新朋友";
    user.bio = "";
    user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    users.insert(user);
  }
}
