package cn.between.media;

import cn.between.common.ApiException;
import java.util.concurrent.Semaphore;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** 图像解码会同时占用输入、像素与重编码内存；单实例最多处理一张。 */
@Component
public class UploadGuard {

  private final Semaphore decoder = new Semaphore(1);

  public void acquire() {
    if (!decoder.tryAcquire()) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "UPLOAD_BUSY",
      "正在处理其他照片，请稍后重试"
    );
  }

  public void release() {
    decoder.release();
  }
}
