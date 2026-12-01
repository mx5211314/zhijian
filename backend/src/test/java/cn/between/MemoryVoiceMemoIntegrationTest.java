package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import cn.between.voice.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MemoryVoiceMemoIntegrationTest {
  @Autowired MemoryVoiceMemoService service;
  @Autowired MemoryVoiceMemoMapper memoRows;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired PostMapper posts;
  @Autowired ContributionMapper contributions;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired org.mybatis.spring.SqlSessionTemplate sqlSession;
  AppUser owner, friend, outsider;
  Long circleId;
  Post post;
  Contribution contribution;

  @BeforeEach void setup() {
    owner = account("记录作者"); friend = account("补充圈友"); outsider = account("圈外人");
    circleId = circles.create(owner.id, "语音权限测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    post = memory(circleId, owner.id);
    contribution = new Contribution(); contribution.postId = post.id; contribution.authorId = friend.id;
    contribution.body = "我的另一段记忆"; contribution.createdAt = LocalDateTime.now(Clock.systemUTC());
    contribution.revision = 0L; contribution.deleted = false; contribution.moderationHidden = false;
    contributions.insert(contribution);
  }
  AppUser account(String name) {
    var u = new AppUser(); u.username = "voice_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    u.displayName = name; u.passwordHash = "test"; u.avatarColor = "sage"; u.bio = ""; u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  Post memory(Long circle, Long author) {
    var p = new Post(); p.authorId = author; p.circleId = circle; p.kind = "MEMORY"; p.visibility = "CIRCLE";
    p.title = "共同回忆"; p.body = "一起留下的声音"; p.timeLabel = ""; p.location = ""; p.linkUrl = "";
    p.createdAt = LocalDateTime.now(Clock.systemUTC()); p.updatedAt = p.createdAt;
    p.revision = 0L; p.deleted = false; p.moderationHidden = false; posts.insert(p); return p;
  }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, u.passwordHash); }
  @FunctionalInterface interface Checked { void run() throws Exception; }
  void code(Checked action, HttpStatus expected) {
    assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status).isEqualTo(expected));
  }

  @Test void authorsSaveSeparateTargetsAndMetadataNeverContainsAudioOrAccountDetails() throws Exception {
    var main = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    var extra = service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file());
    assertThat(service.list(post.id, friend.id)).extracting(MemoryVoiceMemoService.Memo::id).containsExactly(main.id(), extra.id());
    assertThat(service.list(post.id, friend.id).getFirst().canDelete()).isFalse();
    assertThat(service.list(post.id, friend.id).getLast().canDelete()).isTrue();
    assertThat(memoRows.selectById(main.id()).audioData).isNull();
    assertThat(service.audio(post.id, main.id(), friend.id).audioData).isEqualTo(VoiceTestAudio.wave());
    var text = json.writeValueAsString(service.list(post.id, friend.id));
    assertThat(text).doesNotContain("audioData", "password", "username", "email", "targetKey");
  }
  @Test void onlyTheTargetAuthorCanSaveOrDelete() throws Exception {
    code(() -> service.upload(post.id, friend.id, null, VoiceTestAudio.file()), HttpStatus.FORBIDDEN);
    code(() -> service.upload(post.id, owner.id, contribution.id, VoiceTestAudio.file()), HttpStatus.FORBIDDEN);
    var memo = service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file());
    code(() -> service.delete(post.id, memo.id(), owner.id), HttpStatus.FORBIDDEN);
    service.delete(post.id, memo.id(), friend.id);
    assertThat(service.list(post.id, owner.id)).isEmpty();
    assertThat(memoRows.withAudio(memo.id())).isNull();
  }
  @Test void outsidersCannotListPlayUploadOrDelete() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    code(() -> service.list(post.id, outsider.id), HttpStatus.NOT_FOUND);
    code(() -> service.audio(post.id, memo.id(), outsider.id), HttpStatus.NOT_FOUND);
    code(() -> service.upload(post.id, outsider.id, null, VoiceTestAudio.file()), HttpStatus.NOT_FOUND);
    code(() -> service.delete(post.id, memo.id(), outsider.id), HttpStatus.NOT_FOUND);
  }
  @Test void formerMemberLosesAccessEvenWithKnownAudioUrl() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    code(() -> service.list(post.id, friend.id), HttpStatus.NOT_FOUND);
    code(() -> service.audio(post.id, memo.id(), friend.id), HttpStatus.NOT_FOUND);
    mvc.perform(get(memo.audioUrl()).with(user(principal(friend))).header("Range", "bytes=0-15")).andExpect(status().isNotFound());
  }
  @Test void archivePreservesReadingAndDeletionButRejectsUpload() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    circles.archive(circleId, owner.id);
    assertThat(service.audio(post.id, memo.id(), friend.id).audioData).isNotEmpty();
    code(() -> service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file()), HttpStatus.BAD_REQUEST);
    service.delete(post.id, memo.id(), owner.id);
    assertThat(service.list(post.id, friend.id)).isEmpty();
  }
  @Test void wrongPostAndWrongContributionCannotBeUsedAsAnAccessBridge() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    var other = memory(circleId, owner.id);
    code(() -> service.audio(other.id, memo.id(), friend.id), HttpStatus.NOT_FOUND);
    code(() -> service.delete(other.id, memo.id(), owner.id), HttpStatus.NOT_FOUND);
    code(() -> service.upload(other.id, friend.id, contribution.id, VoiceTestAudio.file()), HttpStatus.NOT_FOUND);
  }
  @Test void notesAndSelfOnlyMemoriesHaveNoVoiceEndpoint() {
    db.update("UPDATE post SET kind='NOTE' WHERE id=?", post.id);
    code(() -> service.list(post.id, owner.id), HttpStatus.NOT_FOUND);
    db.update("UPDATE post SET kind='MEMORY',visibility='SELF',circle_id=NULL WHERE id=?", post.id);
    code(() -> service.list(post.id, owner.id), HttpStatus.NOT_FOUND);
  }
  @Test void softDeletedAndModeratedPostsImmediatelyHideStoredAudio() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    db.update("UPDATE post SET deleted=TRUE WHERE id=?", post.id);
    code(() -> service.audio(post.id, memo.id(), friend.id), HttpStatus.NOT_FOUND);
    db.update("UPDATE post SET deleted=FALSE,moderation_hidden=TRUE WHERE id=?", post.id);
    sqlSession.clearCache();
    code(() -> service.list(post.id, friend.id), HttpStatus.NOT_FOUND);
    db.update("UPDATE post SET moderation_hidden=FALSE WHERE id=?", post.id);
    sqlSession.clearCache();
    assertThat(service.audio(post.id, memo.id(), friend.id).audioData).isNotEmpty();
  }
  @Test void hiddenOrDeletedContributionHidesOnlyItsOwnRecording() throws Exception {
    var main = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    var extra = service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file());
    for (String column : List.of("deleted", "moderation_hidden")) {
      db.update("UPDATE contribution SET " + column + "=TRUE WHERE id=?", contribution.id);
      sqlSession.clearCache();
      assertThat(service.list(post.id, owner.id)).extracting(MemoryVoiceMemoService.Memo::id).containsExactly(main.id());
      code(() -> service.audio(post.id, extra.id(), owner.id), HttpStatus.NOT_FOUND);
      db.update("UPDATE contribution SET " + column + "=FALSE WHERE id=?", contribution.id);
      sqlSession.clearCache();
    }
  }
  @Test void bidirectionalBlockAppliesToPostAndContributionAudio() throws Exception {
    var extra = service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file());
    circles.addMember(circleId, outsider.id, "MEMBER");
    blocks.add(outsider.id, friend.id);
    assertThat(service.list(post.id, outsider.id)).isEmpty();
    code(() -> service.audio(post.id, extra.id(), outsider.id), HttpStatus.NOT_FOUND);
    blocks.add(friend.id, owner.id);
    code(() -> service.audio(post.id, extra.id(), friend.id), HttpStatus.NOT_FOUND);
    assertThat(service.list(post.id, owner.id)).isEmpty();
  }
  @Test void oneRecordingPerTargetAndDeletingDoesNotRefundDailyQuota() throws Exception {
    var first = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    code(() -> service.upload(post.id, owner.id, null, VoiceTestAudio.file()), HttpStatus.BAD_REQUEST);
    assertThat(memoRows.dailyUploads(owner.id, LocalDate.now(ZoneId.of("Asia/Shanghai")))).isEqualTo(1);
    service.delete(post.id, first.id(), owner.id);
    for (int i = 1; i < 10; i++) {
      var next = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
      service.delete(post.id, next.id(), owner.id);
    }
    code(() -> service.upload(post.id, owner.id, null, VoiceTestAudio.file()), HttpStatus.BAD_REQUEST);
    assertThat(memoRows.dailyUploads(owner.id, LocalDate.now(ZoneId.of("Asia/Shanghai")))).isEqualTo(10);
  }
  @Test void invalidAudioDoesNotConsumeQuota() {
    code(() -> service.upload(post.id, owner.id, null, new MockMultipartFile("file", "fake.wav", "audio/wav", "不是音频".getBytes())), HttpStatus.BAD_REQUEST);
    assertThat(memoRows.dailyUploads(owner.id, LocalDate.now(ZoneId.of("Asia/Shanghai")))).isNull();
  }
  @Test void physicalDeletionCascadesWhileDailyQuotaSurvives() throws Exception {
    var main = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    var extra = service.upload(post.id, friend.id, contribution.id, VoiceTestAudio.file());
    db.update("DELETE FROM contribution WHERE id=?", contribution.id);
    assertThat(memoRows.withAudio(extra.id())).isNull();
    db.update("DELETE FROM post WHERE id=?", post.id);
    assertThat(memoRows.withAudio(main.id())).isNull();
    assertThat(memoRows.dailyUploads(owner.id, LocalDate.now(ZoneId.of("Asia/Shanghai")))).isEqualTo(1);
  }
  @Test void httpUploadRequiresCsrfAndReturnsSafeMetadata() throws Exception {
    mvc.perform(multipart("/api/posts/" + post.id + "/voice-memos").file(VoiceTestAudio.file()).with(user(principal(owner))))
      .andExpect(status().isForbidden());
    mvc.perform(multipart("/api/posts/" + post.id + "/voice-memos").file(VoiceTestAudio.file()).with(user(principal(owner))).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("author.displayName").value(owner.displayName))
      .andExpect(jsonPath("audioData").doesNotExist()).andExpect(jsonPath("author.username").doesNotExist());
    mvc.perform(get("/api/posts/" + post.id + "/voice-memos").with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"));
  }
  @Test void audioSupportsRangesNoStoreAndAuthenticationOnEveryRequest() throws Exception {
    var memo = service.upload(post.id, owner.id, null, VoiceTestAudio.file());
    mvc.perform(get(memo.audioUrl())).andExpect(status().isUnauthorized());
    mvc.perform(get(memo.audioUrl()).with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
      .andExpect(header().string("X-Content-Type-Options", "nosniff"))
      .andExpect(content().contentType("audio/wav")).andExpect(content().bytes(VoiceTestAudio.wave()));
    mvc.perform(get(memo.audioUrl()).with(user(principal(friend))).header("Range", "bytes=0-15"))
      .andExpect(status().isPartialContent()).andExpect(header().string("Content-Range", "bytes 0-15/" + VoiceTestAudio.wave().length))
      .andExpect(content().bytes(Arrays.copyOf(VoiceTestAudio.wave(), 16)));
    mvc.perform(get(memo.audioUrl()).with(user(principal(friend))).header("Range", "bytes=999999-"))
      .andExpect(status().isRequestedRangeNotSatisfiable());
  }
}
