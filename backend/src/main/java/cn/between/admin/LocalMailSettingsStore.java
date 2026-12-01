package cn.between.admin;

import cn.between.auth.EmailProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class LocalMailSettingsStore {

  private final AdminProperties admin;

  public LocalMailSettingsStore(AdminProperties admin) {
    this.admin = admin;
  }

  public boolean writable() {
    return path() != null;
  }

  private Path path() {
    if (admin.getMailConfigFile().isBlank()) return null;
    var path = Path.of(admin.getMailConfigFile()).toAbsolutePath().normalize();
    if (
      !path.getFileName().toString().equals(".env.mail.local") ||
      !Files.isDirectory(path.getParent()) ||
      Files.isSymbolicLink(path)
    ) return null;
    return path;
  }

  /** 凭据留在本机忽略文件，原子替换；不给其他本机普通账号读取权限。 */
  public void save(EmailProperties config) throws IOException {
    var target = path();
    if (target == null) throw new IOException("本机邮件配置目标未设置");
    for (var value : List.of(
      text(config.host()),
      text(config.username()),
      text(config.password()),
      text(config.from()),
      text(config.security())
    ))
      if (
        value.contains("\r") || value.contains("\n") || value.indexOf(0) >= 0
      ) throw new IOException("邮件配置不接受换行或控制字符");
    String contents =
      "# 本机发信配置，禁止提交、推送或分享授权码。\nEMAIL_ENABLED=" +
      config.enabled() +
      "\nSMTP_HOST=" +
      text(config.host()) +
      "\nSMTP_PORT=" +
      (config.port() == null ? 587 : config.port()) +
      "\nSMTP_USERNAME=" +
      text(config.username()) +
      "\nSMTP_PASSWORD=" +
      text(config.password()) +
      "\nSMTP_FROM=" +
      text(config.from()) +
      "\nSMTP_SECURITY=" +
      text(config.security()) +
      "\n";
    var temp = Files.createTempFile(
      target.getParent(),
      ".between-mail-",
      ".tmp"
    );
    try {
      var acl = Files.getFileAttributeView(temp, AclFileAttributeView.class);
      if (acl != null) acl.setAcl(
        List.of(
          AclEntry.newBuilder()
            .setType(AclEntryType.ALLOW)
            .setPrincipal(Files.getOwner(temp))
            .setPermissions(EnumSet.allOf(AclEntryPermission.class))
            .build()
        )
      );
      else if (
        Files.getFileAttributeView(temp, PosixFileAttributeView.class) != null
      ) Files.setPosixFilePermissions(
        temp,
        PosixFilePermissions.fromString("rw-------")
      );
      Files.writeString(
        temp,
        contents,
        StandardCharsets.UTF_8,
        StandardOpenOption.TRUNCATE_EXISTING
      );
      try {
        Files.move(
          temp,
          target,
          StandardCopyOption.ATOMIC_MOVE,
          StandardCopyOption.REPLACE_EXISTING
        );
      } catch (AtomicMoveNotSupportedException ignored) {
        Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
      }
    } finally {
      Files.deleteIfExists(temp);
    }
  }

  private static String text(String value) {
    return value == null ? "" : value;
  }
}
