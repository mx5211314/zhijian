package cn.between.media;

import cn.between.common.ApiException;
import cn.between.domain.MediaAsset;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Set;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

/** 仅缓存派生字节；每次读取仍由控制器先校验媒体权限与原文件是否存在。 */
@Service
public class MediaThumbnails {
  private static final Set<Integer> WIDTHS = Set.of(160, 320, 640, 960, 1280);
  private static final long MAX_CACHE_BYTES = 32L * 1024 * 1024;
  private final LinkedHashMap<String, byte[]> cache = new LinkedHashMap<>(16, 0.75f, true);
  private long cacheBytes;

  // 同时只解码一张，避免首屏多图并发放大 JVM 内存占用。
  public synchronized Resource read(MediaAsset asset, Resource original, int width) throws IOException {
    if (!WIDTHS.contains(width)) throw ApiException.bad(
      "缩略图宽度仅支持 160、320、640、960、1280"
    );
    String key = asset.storageKey + ":" + width;
    byte[] cached = cache.get(key);
    if (cached != null) return new ByteArrayResource(cached);
    BufferedImage source;
    try (var input = original.getInputStream()) {
      source = ImageIO.read(input);
    }
    if (source == null) throw ApiException.notFound();
    try {
      int targetWidth = Math.min(width, source.getWidth());
      int targetHeight = Math.max(1, (int) Math.round(
        source.getHeight() * (double) targetWidth / source.getWidth()
      ));
      boolean png = "image/png".equals(asset.contentType);
      var scaled = new BufferedImage(targetWidth, targetHeight,
        png ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
      try {
        var graphics = scaled.createGraphics();
        try {
          graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
          graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
          graphics.drawImage(source, 0, 0, targetWidth, targetHeight, null);
        } finally {
          graphics.dispose();
        }
        var bytes = new ByteArrayOutputStream();
        if (png) {
          if (!ImageIO.write(scaled, "png", bytes)) throw new IOException("缩略图编码失败");
        } else {
          var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
          try (var output = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(output);
            var parameters = writer.getDefaultWriteParam();
            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parameters.setCompressionQuality(0.8f);
            writer.write(null, new IIOImage(scaled, null, null), parameters);
          } finally {
            writer.dispose();
          }
        }
        byte[] encoded = bytes.toByteArray();
        if (encoded.length <= MAX_CACHE_BYTES) {
          while (cacheBytes + encoded.length > MAX_CACHE_BYTES && !cache.isEmpty()) {
            var first = cache.entrySet().iterator();
            cacheBytes -= first.next().getValue().length;
            first.remove();
          }
          cache.put(key, encoded);
          cacheBytes += encoded.length;
        }
        return new ByteArrayResource(encoded);
      } finally {
        scaled.flush();
      }
    } finally {
      source.flush();
    }
  }
}
