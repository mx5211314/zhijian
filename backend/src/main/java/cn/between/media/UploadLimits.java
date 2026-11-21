package cn.between.media;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

/** 单实例的上传配额，可按实际内测规模调小；不允许无上限配置。 */
@Component
@Validated
@ConfigurationProperties(prefix = "between.upload")
public class UploadLimits {

  private long maxOwnerBytes = 512L * 1024 * 1024;
  private int maxDailyImages = 100;
  private int maxPendingImages = 100;

  @Min(1)
  public long getMaxOwnerBytes() {
    return maxOwnerBytes;
  }

  public void setMaxOwnerBytes(long value) {
    maxOwnerBytes = value;
  }

  @Min(1)
  public int getMaxDailyImages() {
    return maxDailyImages;
  }

  public void setMaxDailyImages(int value) {
    maxDailyImages = value;
  }

  @Min(1)
  public int getMaxPendingImages() {
    return maxPendingImages;
  }

  public void setMaxPendingImages(int value) {
    maxPendingImages = value;
  }
}
