package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.common.ApiException;
import cn.between.config.AppProperties;
import cn.between.media.ImageSanitizer;
import java.io.*;
import java.nio.charset.StandardCharsets;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockMultipartFile;

class ImageSanitizerTest {

  private final AppProperties properties = new AppProperties(
    false,
    "unused",
    8388608,
    25000000
  );

  @ParameterizedTest
  @ValueSource(strings = { "jpg", "png" })
  void removesExifGpsXmpAndTextEvenWithoutBrowserPreprocessing(String format)
    throws Exception {
    byte[] source = MediaProtectionFixtures.privateImage(format);
    assertThat(new String(source, StandardCharsets.ISO_8859_1)).contains(
      MediaProtectionFixtures.SECRET
    );
    assertThat(ImageIO.read(new ByteArrayInputStream(source))).isNotNull();
    var encoded = ImageSanitizer.encode(
      new MockMultipartFile("file", "secret-name.exe", "text/html", source),
      properties
    );
    assertThat(encoded.extension()).isEqualTo(format);
    assertThat(encoded.width()).isEqualTo(80);
    assertThat(encoded.height()).isEqualTo(40);
    assertThat(
      new String(encoded.bytes(), StandardCharsets.ISO_8859_1)
    ).doesNotContain(
      MediaProtectionFixtures.SECRET,
      "Exif",
      "eXIf",
      "tEXt",
      "iTXt",
      "zTXt",
      "adobe.com"
    );
    var decoded = ImageIO.read(new ByteArrayInputStream(encoded.bytes()));
    assertThat(decoded.getWidth()).isEqualTo(80);
    assertThat(decoded.getHeight()).isEqualTo(40);
    if (format.equals("png")) {
      assertThat(decoded.getColorModel().hasAlpha()).isTrue();
      assertThat(decoded.getRGB(79, 39) >>> 24).isZero();
      assertThat(decoded.getRGB(0, 0)).isEqualTo(0xff218547);
    }
  }

  @Test
  void rejectsTruncatedPngAsBadInput() throws Exception {
    byte[] truncated = java.util.Arrays.copyOf(
      MediaProtectionFixtures.image("png"),
      40
    );
    assertThatThrownBy(() ->
      ImageSanitizer.encode(
        new MockMultipartFile("file", truncated),
        properties
      )
    ).isInstanceOfSatisfying(ApiException.class, e ->
      assertThat(e.status.value()).isEqualTo(400)
    );
  }
}
