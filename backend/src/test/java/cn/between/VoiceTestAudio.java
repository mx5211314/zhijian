package cn.between;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import org.springframework.mock.web.MockMultipartFile;

final class VoiceTestAudio {
  private VoiceTestAudio() {}
  static byte[] wave() {
    int samples = 1600;
    var b = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN);
    b.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + samples * 2);
    b.put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1);
    b.putInt(8000).putInt(16000).putShort((short) 2).putShort((short) 16);
    b.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(samples * 2);
    for (int i = 0; i < samples; i++) b.putShort((short) (Math.sin(i * Math.PI * 2 * 440 / 8000) * 2000));
    return b.array();
  }
  static MockMultipartFile file() { return new MockMultipartFile("file", "语音.wav", "audio/wav", wave()); }
}
