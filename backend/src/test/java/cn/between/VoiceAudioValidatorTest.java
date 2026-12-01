package cn.between;

import static org.assertj.core.api.Assertions.*;
import cn.between.common.ApiException;
import cn.between.voice.VoiceAudioValidator;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class VoiceAudioValidatorTest {
  @Test void validPcmWaveAcceptsMimeAlias() throws Exception {
    var file = new MockMultipartFile("file", "anything.bin", "audio/x-wav", VoiceTestAudio.wave());
    assertThat(VoiceAudioValidator.validate(file).contentType()).isEqualTo("audio/wav");
  }
  @Test void rejectsEmptyOversizedAndMimeMismatch() {
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", new byte[0]))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.wav", "audio/wav", new byte[VoiceAudioValidator.MAX_BYTES + 1]))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.mp3", "audio/mpeg", VoiceTestAudio.wave()))).isInstanceOf(ApiException.class);
  }
  @Test void rejectsMalformedWaveAndUnknownCodec() {
    var wave = VoiceTestAudio.wave(); wave[4] = 0;
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.wav", "audio/wav", wave))).isInstanceOf(ApiException.class);
    var unknown = VoiceTestAudio.wave(); unknown[20] = 99;
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.wav", "audio/wav", unknown))).isInstanceOf(ApiException.class);
  }
  @Test void rejectsHtmlRenamedAudioAndVideoContainer() {
    for (var type : new String[]{"audio/wav", "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg"})
      assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "fake", type, "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8)))).isInstanceOf(ApiException.class);
    byte[] video = new byte[]{0x1a,0x45,(byte)0xdf,(byte)0xa3};
    var bytes = new java.io.ByteArrayOutputStream(); bytes.writeBytes(video); bytes.writeBytes("webm A_OPUS V_VP9".getBytes(StandardCharsets.US_ASCII));
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.webm", "audio/webm", bytes.toByteArray()))).isInstanceOf(ApiException.class);
  }
  @Test void acceptsMultipleMp3FramesAndRejectsTruncationOrId3Only() throws Exception {
    byte[] bytes = new byte[834];
    for (int p : new int[]{0, 417}) { bytes[p] = (byte)0xff; bytes[p+1] = (byte)0xfb; bytes[p+2] = (byte)0x90; }
    assertThat(VoiceAudioValidator.validate(new MockMultipartFile("file", "x.mp3", "audio/mpeg", bytes)).contentType()).isEqualTo("audio/mpeg");
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.mp3", "audio/mpeg", java.util.Arrays.copyOf(bytes, 600)))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> VoiceAudioValidator.validate(new MockMultipartFile("file", "x.mp3", "audio/mpeg", "ID3abcdefghijklmnopqrstuv".getBytes()))).isInstanceOf(ApiException.class);
  }
}
