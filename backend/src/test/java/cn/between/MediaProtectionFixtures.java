package cn.between;

import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;
import org.springframework.mock.web.MockMultipartFile;

final class MediaProtectionFixtures {

  private MediaProtectionFixtures() {}

  static final String SECRET = "private-camera-owner-location";

  static MockMultipartFile file(String format) throws IOException {
    return new MockMultipartFile(
      "file",
      "private-original-trip." + format,
      format.equals("png") ? "image/png" : "image/jpeg",
      image(format)
    );
  }

  static byte[] image(String format) throws IOException {
    var image = new BufferedImage(
      80,
      40,
      format.equals("png")
        ? BufferedImage.TYPE_INT_ARGB
        : BufferedImage.TYPE_INT_RGB
    );
    image.setRGB(0, 0, 0xff218547);
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(image, format, bytes);
    image.flush();
    return bytes.toByteArray();
  }

  static byte[] privateImage(String format) throws IOException {
    byte[] original = image(format);
    var result = new ByteArrayOutputStream();
    if (format.equals("jpg")) {
      result.write(original, 0, 2);
      var payload = new ByteArrayOutputStream();
      payload.write("Exif\0\0".getBytes(StandardCharsets.ISO_8859_1));
      payload.write(exif());
      jpegSegment(result, 0xe1, payload.toByteArray());
      jpegSegment(
        result,
        0xe1,
        ("http://ns.adobe.com/xap/1.0/\0" + SECRET).getBytes(
          StandardCharsets.UTF_8
        )
      );
      jpegSegment(result, 0xfe, SECRET.getBytes(StandardCharsets.UTF_8));
      result.write(original, 2, original.length - 2);
    } else {
      result.write(original, 0, 33);
      pngChunk(result, "eXIf", exif());
      pngChunk(
        result,
        "tEXt",
        ("Author\0" + SECRET).getBytes(StandardCharsets.ISO_8859_1)
      );
      result.write(original, 33, original.length - 33);
    }
    return result.toByteArray();
  }

  private static byte[] exif() {
    byte[] name = (SECRET + "\0").getBytes(StandardCharsets.US_ASCII);
    int gps = 38 + name.length;
    var tiff = ByteBuffer.allocate(gps + 54).order(ByteOrder.LITTLE_ENDIAN);
    tiff
      .put((byte) 'I')
      .put((byte) 'I')
      .putShort((short) 42)
      .putInt(8)
      .putShort((short) 2);
    tiff
      .putShort((short) 0x013b)
      .putShort((short) 2)
      .putInt(name.length)
      .putInt(38);
    tiff
      .putShort((short) 0x8825)
      .putShort((short) 4)
      .putInt(1)
      .putInt(gps)
      .putInt(0)
      .put(name);
    tiff.putShort((short) 2);
    tiff
      .putShort((short) 1)
      .putShort((short) 2)
      .putInt(2)
      .put(new byte[] { 'N', 0, 0, 0 });
    tiff
      .putShort((short) 2)
      .putShort((short) 5)
      .putInt(3)
      .putInt(gps + 30)
      .putInt(0);
    tiff.putInt(39).putInt(1).putInt(54).putInt(1).putInt(12345).putInt(1000);
    return tiff.array();
  }

  private static void jpegSegment(OutputStream out, int marker, byte[] data)
    throws IOException {
    out.write(0xff);
    out.write(marker);
    out.write((data.length + 2) >>> 8);
    out.write((data.length + 2) & 255);
    out.write(data);
  }

  private static void pngChunk(OutputStream out, String type, byte[] data)
    throws IOException {
    var stream = new DataOutputStream(out);
    byte[] name = type.getBytes(StandardCharsets.US_ASCII);
    var crc = new CRC32();
    crc.update(name);
    crc.update(data);
    stream.writeInt(data.length);
    stream.write(name);
    stream.write(data);
    stream.writeInt((int) crc.getValue());
  }
}
