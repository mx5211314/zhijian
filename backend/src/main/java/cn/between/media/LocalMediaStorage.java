package cn.between.media;

import cn.between.config.AppProperties;
import java.io.IOException;
import java.nio.file.*;
import org.springframework.core.io.*;
import org.springframework.stereotype.Component;

@Component
public class LocalMediaStorage implements MediaStorage {

  private final Path root;

  public LocalMediaStorage(AppProperties properties) throws IOException {
    root = Path.of(properties.mediaDirectory()).toAbsolutePath().normalize();
    Files.createDirectories(root);
  }

  private Path path(String key) throws IOException {
    if (!key.matches("[a-zA-Z0-9-]+[.](jpg|png)")) throw new IOException(
      "非法文件标识"
    );
    var path = root.resolve(key).normalize();
    if (!path.startsWith(root)) throw new IOException("文件路径越界");
    return path;
  }

  @Override
  public void write(String key, byte[] data) throws IOException {
    Files.write(path(key), data, StandardOpenOption.CREATE_NEW);
  }

  @Override
  public Resource read(String key) throws IOException {
    return new FileSystemResource(path(key));
  }

  @Override
  public void delete(String key) throws IOException {
    Files.deleteIfExists(path(key));
  }
}
