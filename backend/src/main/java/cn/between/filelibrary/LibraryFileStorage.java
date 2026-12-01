package cn.between.filelibrary;

import cn.between.config.AppProperties;
import java.io.IOException;
import java.nio.file.*;
import org.springframework.core.io.*;
import org.springframework.stereotype.Component;

/** 文件资料与图片分目录保存，存储标识只由服务端生成。 */
@Component
public class LibraryFileStorage {

  private final Path root;

  public LibraryFileStorage(AppProperties properties) throws IOException {
    root = Path.of(properties.mediaDirectory())
      .toAbsolutePath()
      .normalize()
      .resolve("library");
    Files.createDirectories(root);
  }

  private Path path(String key) throws IOException {
    if (
      key == null || !key.matches("[a-f0-9-]{36}[.]bin")
    ) throw new IOException("非法文件标识");
    var target = root.resolve(key).normalize();
    if (!target.startsWith(root)) throw new IOException("文件路径越界");
    return target;
  }

  public void write(String key, byte[] data) throws IOException {
    Files.write(path(key), data, StandardOpenOption.CREATE_NEW);
  }

  public Resource read(String key) throws IOException {
    return new FileSystemResource(path(key));
  }

  public void delete(String key) throws IOException {
    Files.deleteIfExists(path(key));
  }
}
