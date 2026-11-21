package cn.between.media;

import java.io.IOException;
import org.springframework.core.io.Resource;

public interface MediaStorage {
  void write(String key, byte[] data) throws IOException;
  Resource read(String key) throws IOException;
  void delete(String key) throws IOException;
}
