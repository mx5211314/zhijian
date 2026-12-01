package cn.between.operations;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "between.operations")
public class OperationsProperties {

  private String directory = "./data/operations";
  private long storageQuotaBytes;

  public String getDirectory() {
    return directory;
  }

  public void setDirectory(String value) {
    directory = value;
  }

  public long getStorageQuotaBytes() {
    return storageQuotaBytes;
  }

  public void setStorageQuotaBytes(long value) {
    if (value < 0) throw new IllegalArgumentException("站点存储配额不能小于零");
    storageQuotaBytes = value;
  }
}
