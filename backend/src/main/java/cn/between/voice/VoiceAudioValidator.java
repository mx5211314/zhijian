package cn.between.voice;

import cn.between.common.ApiException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.springframework.web.multipart.MultipartFile;

/** 只做有限大小及容器、音轨标识检查，不在请求线程运行媒体解码器。 */
public final class VoiceAudioValidator {
  public static final int MAX_BYTES = 5 * 1024 * 1024;
  private VoiceAudioValidator() {}
  public record Audio(String contentType, byte[] bytes) {}

  public static Audio validate(MultipartFile file) throws IOException {
    if (file == null || file.isEmpty()) throw ApiException.bad("请选择或录制一段音频");
    if (file.getSize() > MAX_BYTES) throw ApiException.bad("每段语音不能超过 5 MB");
    byte[] bytes;
    try (var input = file.getInputStream()) { bytes = input.readNBytes(MAX_BYTES + 1); }
    if (bytes.length > MAX_BYTES) throw ApiException.bad("每段语音不能超过 5 MB");
    String declared = file.getContentType() == null ? "" : file.getContentType().split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
    String detected = detect(bytes);
    String normalized = switch (declared) {
      case "audio/x-wav", "audio/wave" -> "audio/wav";
      case "audio/x-m4a", "audio/m4a" -> "audio/mp4";
      case "audio/mp3" -> "audio/mpeg";
      default -> declared;
    };
    if (detected == null || !detected.equals(normalized))
      throw ApiException.bad("音频格式不匹配，请选择 WebM、Ogg、M4A、WAV 或 MP3 音频");
    return new Audio(detected, bytes);
  }

  private static String detect(byte[] b) {
    if (b.length < 16) return null;
    if (matches(b, 0, "RIFF") && matches(b, 8, "WAVE") && validWave(b)) return "audio/wav";
    String head = new String(b, 0, Math.min(b.length, 65536), StandardCharsets.ISO_8859_1);
    if (matches(b, 0, "OggS") && (head.contains("OpusHead") || head.contains("\u0001vorbis"))
        && !head.contains("theora")) return "audio/ogg";
    if ((b[0] & 255) == 0x1a && (b[1] & 255) == 0x45 && (b[2] & 255) == 0xdf && (b[3] & 255) == 0xa3
        && head.contains("webm") && (head.contains("A_OPUS") || head.contains("A_VORBIS"))
        && !head.contains("V_VP") && !head.contains("V_AV1")) return "audio/webm";
    if (matches(b, 4, "ftyp") && mp4Audio(b, 0, b.length, 0) == 1) return "audio/mp4";
    if (validMp3(b)) return "audio/mpeg";
    return null;
  }

  /** 至少两个完整且相邻的 MPEG Layer III 帧，不能只凭扩展名或 ID3 标签放行。 */
  private static boolean validMp3(byte[] b) {
    int p = 0;
    if (matches(b, 0, "ID3")) {
      if (b.length < 10) return false;
      for (int i = 6; i < 10; i++) if ((b[i] & 128) != 0) return false;
      p = 10 + ((b[6] & 127) << 21) + ((b[7] & 127) << 14) + ((b[8] & 127) << 7) + (b[9] & 127);
      if ((b[5] & 16) != 0) p += 10;
    }
    int frames = 0;
    while (p + 4 <= b.length) {
      if ((b[p] & 255) != 255 || (b[p + 1] & 0xe0) != 0xe0) break;
      int version = (b[p + 1] >> 3) & 3, layer = (b[p + 1] >> 1) & 3;
      int rateIndex = (b[p + 2] >> 2) & 3, bitrateIndex = (b[p + 2] >> 4) & 15;
      if (version == 1 || layer != 1 || rateIndex == 3 || bitrateIndex == 0 || bitrateIndex == 15) return false;
      int[] rates = {44100, 48000, 32000};
      int[] bitrates = version == 3 ? new int[]{0,32,40,48,56,64,80,96,112,128,160,192,224,256,320}
        : new int[]{0,8,16,24,32,40,48,56,64,80,96,112,128,144,160};
      int sampleRate = rates[rateIndex] / (version == 3 ? 1 : version == 2 ? 2 : 4);
      int length = (version == 3 ? 144000 : 72000) * bitrates[bitrateIndex] / sampleRate + ((b[p + 2] >> 1) & 1);
      if (length < 4 || length > b.length - p) return false;
      p += length; frames++;
    }
    return frames >= 2 && (p == b.length || (b.length - p == 128 && matches(b, p, "TAG")));
  }

  private static boolean validWave(byte[] b) {
    boolean format = false, data = false;
    if (unsigned(b, 4, true) + 8 != b.length) return false;
    for (int pos = 12; pos + 8 <= b.length;) {
      long size = unsigned(b, pos + 4, true), end = (long) pos + 8 + size;
      if (end > b.length) return false;
      if (matches(b, pos, "fmt ")) format = validWaveFormat(b, pos + 8, size);
      if (matches(b, pos, "data")) data = size > 0;
      pos = (int) end + (int) (size & 1);
    }
    return format && data;
  }

  private static boolean validWaveFormat(byte[] b, int p, long size) {
    if (size < 16) return false;
    int codec = (b[p] & 255) | ((b[p + 1] & 255) << 8);
    int channels = (b[p + 2] & 255) | ((b[p + 3] & 255) << 8);
    long sampleRate = unsigned(b, p + 4, true);
    int blockAlign = (b[p + 12] & 255) | ((b[p + 13] & 255) << 8);
    int bits = (b[p + 14] & 255) | ((b[p + 15] & 255) << 8);
    boolean knownAudioCodec = codec == 1 || codec == 3 || codec == 6 || codec == 7;
    boolean extensiblePcm = codec == 0xfffe && size >= 40 && p + 40 <= b.length
      && ((b[p + 24] & 255) == 1 || (b[p + 24] & 255) == 3)
      && (b[p + 25] & 255) == 0 && (b[p + 26] & 255) == 0
      && (b[p + 27] & 255) == 0 && (b[p + 28] & 255) == 0
      && (b[p + 29] & 255) == 0 && (b[p + 30] & 255) == 0x10
      && (b[p + 31] & 255) == 0 && (b[p + 32] & 255) == 0x80
      && (b[p + 33] & 255) == 0 && (b[p + 34] & 255) == 0
      && (b[p + 35] & 255) == 0xaa && (b[p + 36] & 255) == 0
      && (b[p + 37] & 255) == 0x38 && (b[p + 38] & 255) == 0x9b
      && (b[p + 39] & 255) == 0x71;
    return channels > 0 && channels <= 32 && sampleRate > 0 && sampleRate <= 768000
      && blockAlign > 0 && bits > 0 && bits <= 64 && (knownAudioCodec || extensiblePcm);
  }

  /** 返回 1 表示发现音轨，视频轨或非法容器返回 -1。 */
  private static int mp4Audio(byte[] b, int start, int limit, int depth) {
    if (depth > 8) return -1;
    int result = 0;
    for (int p = start; p < limit;) {
      if (p + 8 > limit) return -1;
      long size = unsigned(b, p, false); int header = 8;
      if (size == 1) {
        if (p + 16 > limit || unsigned(b, p + 8, false) != 0) return -1;
        size = unsigned(b, p + 12, false); header = 16;
      } else if (size == 0) size = limit - p;
      if (size < header || size > limit - p) return -1;
      int end = p + (int) size;
      if (matches(b, p + 4, "hdlr")) {
        if (size < header + 12) return -1;
        if (matches(b, p + header + 8, "vide")) return -1;
        if (matches(b, p + header + 8, "soun")) result = 1;
      }
      if (matches(b, p + 4, "moov") || matches(b, p + 4, "trak") || matches(b, p + 4, "mdia")) {
        int child = mp4Audio(b, p + header, end, depth + 1);
        if (child < 0) return -1;
        result |= child;
      }
      p = end;
    }
    return result;
  }

  private static long unsigned(byte[] b, int p, boolean little) {
    long value = 0;
    for (int i = 0; i < 4; i++) value = (value << 8) | (b[p + (little ? 3 - i : i)] & 255);
    return value;
  }
  private static boolean matches(byte[] b, int p, String text) {
    if (p < 0 || p + text.length() > b.length) return false;
    for (int i = 0; i < text.length(); i++) if ((b[p + i] & 255) != text.charAt(i)) return false;
    return true;
  }
}
