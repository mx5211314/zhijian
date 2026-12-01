package cn.between.media;

import cn.between.common.ApiException;
import cn.between.config.AppProperties;
import java.awt.image.BufferedImage;
import java.io.*;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import org.springframework.web.multipart.MultipartFile;

/** 不信任客户端预处理：只保存重新绘制的像素，不传递输入元数据或文件名。 */
public final class ImageSanitizer {

  private ImageSanitizer() {}

  public record Encoded(
    byte[] bytes,
    String extension,
    int width,
    int height
  ) {}

  public static Encoded encode(MultipartFile file, AppProperties properties)
    throws IOException {
    if (
      file == null ||
      file.isEmpty() ||
      file.getSize() > properties.maxImageBytes()
    ) throw ApiException.bad("请选择 8 MB 以内的 JPG 或 PNG 图片");
    byte[] input;
    try (var stream = file.getInputStream()) {
      input = stream.readNBytes(
        Math.toIntExact(properties.maxImageBytes() + 1)
      );
    }
    if (
      input.length == 0 || input.length > properties.maxImageBytes()
    ) throw ApiException.bad("请选择 8 MB 以内的 JPG 或 PNG 图片");
    try (
      var stream = ImageIO.createImageInputStream(
        new ByteArrayInputStream(input)
      )
    ) {
      if (stream == null) throw ApiException.bad(
        "无法识别图片，只支持 JPG 和 PNG"
      );
      var readers = ImageIO.getImageReaders(stream);
      if (!readers.hasNext()) throw ApiException.bad(
        "无法识别图片，只支持 JPG 和 PNG"
      );
      var reader = readers.next();
      try {
        reader.setInput(stream, true, true);
        String format = reader.getFormatName().toLowerCase(Locale.ROOT);
        if (
          !Set.of("jpeg", "jpg", "png").contains(format)
        ) throw ApiException.bad("只支持 JPG 和 PNG 图片");
        int width = reader.getWidth(0),
          height = reader.getHeight(0);
        if (
          width <= 0 ||
          height <= 0 ||
          (long) width * height > properties.maxImagePixels()
        ) throw ApiException.bad("图片尺寸过大，最多支持 2500 万像素");
        var decoded = reader.read(0);
        if (decoded == null) throw ApiException.bad(
          "照片损坏，请重新选择 JPG 或 PNG 图片"
        );
        boolean png = format.equals("png");
        var pixels = new BufferedImage(
          width,
          height,
          png ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB
        );
        try {
          var graphics = pixels.createGraphics();
          try {
            graphics.drawImage(decoded, 0, 0, null);
          } finally {
            graphics.dispose();
          }
          var output = new ByteArrayOutputStream();
          String extension = png ? "png" : "jpg";
          if (!ImageIO.write(pixels, extension, output)) throw ApiException.bad(
            "图片转换失败"
          );
          if (
            output.size() > properties.maxImageBytes()
          ) throw ApiException.bad("图片处理后超过 8 MB，请先压缩");
          return new Encoded(output.toByteArray(), extension, width, height);
        } finally {
          decoded.flush();
          pixels.flush();
        }
      } finally {
        reader.dispose();
      }
    } catch (javax.imageio.IIOException e) {
      throw ApiException.bad("照片损坏，请重新选择 JPG 或 PNG 图片");
    }
  }
}
