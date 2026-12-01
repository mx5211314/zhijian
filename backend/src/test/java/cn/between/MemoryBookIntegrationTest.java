package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.memorybook.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MemoryBookIntegrationTest {
  @Autowired MemoryBookService books;
  @Autowired PersonalExportService exports;
  @Autowired AppUserMapper users;
  @Autowired PostMapper rows;
  @Autowired ContributionMapper additions;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired MediaService media;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate db;
  AppUser owner,friend,stranger; Long circleId,otherCircle;
  static final LocalDate DAY=LocalDate.of(2024,8,6);
  @BeforeEach void setup() {
    owner=account("册主");friend=account("圈友");stranger=account("圈外");
    circleId=circles.create(owner.id,"回忆册测试","","forest").id();circles.addMember(circleId,friend.id,"MEMBER");
    otherCircle=circles.create(stranger.id,"圈外","","forest").id();
  }
  AppUser account(String name) {
    var u=new AppUser();u.username="mb"+UUID.randomUUID().toString().replace("-","").substring(0,20);
    u.displayName=name;u.passwordHash="test-hash";u.avatarColor="sage";u.bio="";u.authVersion=0L;u.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(u);return u;
  }
  Long record(AppUser user,Long circle,LocalDate day,String title,String... photos) {
    return posts.create(user.id,new PostInput("MEMORY",circle==null?"SELF":"CIRCLE",circle,title,"真实正文："+title,day,day==null?"某个夏天":"","海边","",List.of(photos))).id();
  }
  MemoryBookService.Detail draft(boolean generate) { return books.create(owner.id,new MemoryBookInputs.Create("MONTHLY",circleId,DAY.withDayOfMonth(1),DAY.withDayOfMonth(31),"八月回顾",generate)); }
  MemoryBookInputs.Edit edit(MemoryBookService.Detail d,List<MemoryBookInputs.Entry> entries,String cover) { return new MemoryBookInputs.Edit(d.book().revision(),d.book().title(),"扉页",cover,entries); }
  List<MemoryBookInputs.Entry> entries(MemoryBookService.Detail d) { return d.entries().stream().map(e->new MemoryBookInputs.Entry(e.id(),e.title(),e.body(),e.chapter(),e.images().stream().map(m->m.id()).toList())).toList(); }
  String upload(AppUser user) throws Exception {
    var image=new BufferedImage(3,2,BufferedImage.TYPE_INT_RGB);var bytes=new ByteArrayOutputStream();ImageIO.write(image,"png",bytes);
    return media.upload(user.id,new MockMultipartFile("file","private.png","image/png",bytes.toByteArray())).id();
  }
  MemoryBookInputs.Export scope(boolean authorized) { return new MemoryBookInputs.Export(circleId,DAY.withDayOfMonth(1),DAY.withDayOfMonth(31),false,authorized,true); }
  Map<String,byte[]> unzip(byte[] bytes) throws Exception {
    var result=new LinkedHashMap<String,byte[]>();try(var zip=new ZipInputStream(new ByteArrayInputStream(bytes),StandardCharsets.UTF_8)) { ZipEntry e;while((e=zip.getNextEntry())!=null) result.put(e.getName(),zip.readAllBytes()); }return result;
  }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id,u.username,"",0L); }
  @Test void generatesOnlyRealOwnDatedRecordsWithinCircleAndRange() {
    var a=record(owner,circleId,DAY,"八月海边");record(owner,circleId,DAY.minusMonths(1),"七月");record(owner,circleId,null,"未注明日期");
    record(friend,circleId,DAY,"圈友");record(owner,null,DAY,"个人");record(stranger,otherCircle,DAY,"圈外");
    var d=draft(true);assertThat(d.book().status()).isEqualTo("DRAFT");assertThat(d.entries()).singleElement().satisfies(e->{assertThat(e.postId()).isEqualTo(a);assertThat(e.occurredOn()).isEqualTo(DAY);assertThat(e.body()).isEqualTo("真实正文：八月海边");});
    assertThat(books.sources(owner.id,circleId,DAY.withDayOfMonth(1),DAY.withDayOfMonth(31),null,null).items()).hasSize(1);
  }
  @Test void editsPhotosTextChaptersOrderAndRequiresFreshConfirmation() throws Exception {
    var photo=upload(owner);record(owner,circleId,DAY,"第一段",photo);record(owner,circleId,DAY.plusDays(1),"第二段");
    var d=draft(true);var items=new ArrayList<>(entries(d));Collections.reverse(items);var first=items.getFirst();
    items.set(0,new MemoryBookInputs.Entry(first.id(),"自定义标题","本人调整的文字","旅行第二章",first.mediaIds()));
    var edited=books.edit(d.book().id(),owner.id,edit(d,items,photo));
    assertThat(edited.entries().getFirst().title()).isEqualTo("自定义标题");assertThat(edited.coverMediaId()).isEqualTo(photo);
    assertThatThrownBy(()->books.confirm(d.book().id(),owner.id,new MemoryBookInputs.Confirm(d.book().revision(),true,false))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->books.confirm(d.book().id(),owner.id,new MemoryBookInputs.Confirm(edited.book().revision(),false,false))).isInstanceOf(ApiException.class);
    var shared=books.confirm(d.book().id(),owner.id,new MemoryBookInputs.Confirm(edited.book().revision(),true,true));
    assertThat(shared.book().status()).isEqualTo("SHARED");assertThat(books.detail(d.book().id(),friend.id).entries()).hasSize(2);
    var changed=books.edit(d.book().id(),owner.id,edit(shared,entries(shared),photo));assertThat(changed.book().status()).isEqualTo("DRAFT");
    assertThatThrownBy(()->books.detail(d.book().id(),friend.id)).isInstanceOf(ApiException.class);
  }
  @Test void invitationsHideDraftBodyAndSubmissionsNeedOwnerAcceptanceAndCanBeWithdrawn() {
    record(owner,circleId,DAY,"册主私密草稿");var own=record(friend,circleId,DAY,"圈友视角");var foreign=record(stranger,otherCircle,DAY,"外圈");
    var d=draft(true);d=books.edit(d.book().id(),owner.id,new MemoryBookInputs.Edit(d.book().revision(),d.book().title(),"不可提前泄露的扉页",null,entries(d)));
    final Long id=d.book().id();
    var invited=books.invite(id,owner.id,new MemoryBookInputs.Invitation(d.book().revision(),friend.id));
    var guest=books.detail(id,friend.id);assertThat(guest.entries()).isEmpty();assertThat(guest.description()).isEmpty();assertThat(guest.canSubmit()).isTrue();
    assertThatThrownBy(()->books.submit(id,friend.id,new MemoryBookInputs.Submission(foreign,0L))).isInstanceOf(ApiException.class);
    var submission=books.submit(id,friend.id,new MemoryBookInputs.Submission(own,0L));assertThat(submission.entries()).isEmpty();
    assertThat(books.detail(id,owner.id).entries()).hasSize(1);
    var accepted=books.decide(id,submission.submissions().getFirst().id(),owner.id,new MemoryBookInputs.Decision(invited.book().revision(),true));
    assertThat(accepted.entries()).hasSize(2);assertThat(accepted.book().status()).isEqualTo("DRAFT");
    var shared=books.confirm(id,owner.id,new MemoryBookInputs.Confirm(accepted.book().revision(),true,true));
    assertThat(books.detail(id,friend.id).entries()).hasSize(2);
    books.withdraw(id,submission.submissions().getFirst().id(),friend.id);
    assertThat(books.detail(id,owner.id).entries()).hasSize(1);assertThat(books.detail(id,owner.id).book().revision()).isGreaterThan(shared.book().revision());
    assertThat(books.detail(id,owner.id).submissions()).singleElement().satisfies(s->{
      assertThat(s.status()).isEqualTo("WITHDRAWN");assertThat(s.source()).isNull();assertThat(s.available()).isFalse();
    });
  }
  @Test void sourceChangesBlocksAndLeavingNeverServeOldExcerpts() {
    var p=record(owner,circleId,DAY,"原始秘密");var d=draft(true);books.confirm(d.book().id(),owner.id,new MemoryBookInputs.Confirm(d.book().revision(),true,true));
    db.update("UPDATE post SET body='新版本',revision=revision+1 WHERE id=?",p);
    var unavailable=books.detail(d.book().id(),friend.id).entries().getFirst();assertThat(unavailable.available()).isFalse();assertThat(unavailable.body()).isEmpty();assertThat(unavailable.postId()).isNull();
    assertThatThrownBy(()->books.confirm(d.book().id(),owner.id,new MemoryBookInputs.Confirm(1L,true,true))).isInstanceOf(ApiException.class);
    blocks.add(friend.id,owner.id);assertThat(books.list(friend.id)).isEmpty();assertThatThrownBy(()->books.detail(d.book().id(),friend.id)).isInstanceOf(ApiException.class);
    blocks.remove(friend.id,owner.id);circles.removeMember(circleId,friend.id,owner.id, "测试操作原因");
    assertThatThrownBy(()->books.detail(d.book().id(),friend.id)).isInstanceOf(ApiException.class);
  }
  @Test void deletedSourcesAndArchivedCircleAreReadOnlyAndPrivateCannotShare() {
    var p=record(owner,circleId,DAY,"待删除");var d=draft(true);db.update("UPDATE post SET deleted=TRUE WHERE id=?",p);
    assertThat(books.detail(d.book().id(),owner.id).entries().getFirst().available()).isFalse();
    db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId);assertThat(books.detail(d.book().id(),owner.id).canEdit()).isFalse();
    assertThatThrownBy(()->books.edit(d.book().id(),owner.id,edit(d,List.of(),null))).isInstanceOf(ApiException.class);
    record(owner,null,DAY,"私密");var personal=books.create(owner.id,new MemoryBookInputs.Create("YEARLY",null,DAY.withDayOfYear(1),LocalDate.of(2024,12,31),"我的一年",true));
    assertThatThrownBy(()->books.confirm(personal.book().id(),owner.id,new MemoryBookInputs.Confirm(0L,true,true))).isInstanceOf(ApiException.class);
  }
  @Test void exportsZipWithActualPhotosDatesEscapedHtmlAndNoForeignContent() throws Exception {
    var photo=upload(owner);var id=record(owner,circleId,DAY,"<script>alert(1)</script>",photo);
    record(friend,circleId,DAY,"他人的主文不能导出");record(stranger,otherCircle,DAY,"外圈秘密");record(owner,circleId,null,"日期待补");
    var file=unzip(exports.export(owner.id,scope(false)));assertThat(file).containsKeys("records.json","records.html","README.txt");
    var root=json.readTree(file.get("records.json"));assertThat(root.path("records")).hasSize(1);assertThat(root.path("records").get(0).path("id").asLong()).isEqualTo(id);
    assertThat(root.path("records").get(0).path("occurredOn").asText()).isEqualTo(DAY.toString());
    var path=root.path("records").get(0).path("images").get(0).path("path").asText();assertThat(ImageIO.read(new ByteArrayInputStream(file.get(path))).getWidth()).isEqualTo(3);
    var html=new String(file.get("records.html"),StandardCharsets.UTF_8);assertThat(html).contains("&lt;script&gt;").doesNotContain("<script>","他人的主文不能导出","外圈秘密");
  }
  @Test void contributionExportIsSeparateOptInBoundToRevisionAndRevocable() throws Exception {
    var p=record(owner,circleId,DAY,"共同记录");var photo=upload(friend);var c=posts.contribute(p,friend.id,"朋友单独的文字",List.of(photo)).contributions().getFirst();
    assertThat(json.readTree(unzip(exports.export(owner.id,scope(true))).get("records.json")).path("records").get(0).path("contributions")).isEmpty();
    assertThatThrownBy(()->exports.consent(c.id(),owner.id,new MemoryBookInputs.Consent(0L,true))).isInstanceOf(ApiException.class);
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,true));
    assertThat(exports.consents(friend.id)).singleElement().satisfies(v->assertThat(v.allowed()).isTrue());
    var approved=json.readTree(unzip(exports.export(owner.id,scope(true))).get("records.json"));assertThat(approved.path("records").get(0).path("contributions")).hasSize(1);
    assertThat(json.readTree(unzip(exports.export(owner.id,scope(false))).get("records.json")).path("records").get(0).path("contributions")).isEmpty();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,false));
    assertThat(json.readTree(unzip(exports.export(owner.id,scope(true))).get("records.json")).path("records").get(0).path("contributions")).isEmpty();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,true));db.update("UPDATE contribution SET revision=revision+1 WHERE id=?",c.id());
    assertThat(json.readTree(unzip(exports.export(owner.id,scope(true))).get("records.json")).path("records").get(0).path("contributions")).isEmpty();
  }
  @Test void ownContributionsExportWithoutOtherAuthorsMainTextAndPermissionsStayCurrent() throws Exception {
    var p=record(friend,circleId,DAY,"他人正文不应携带");posts.contribute(p,owner.id,"只导出我自己的补充",List.of());
    var archive=json.readTree(unzip(exports.export(owner.id,scope(false))).get("records.json"));assertThat(archive.path("records")).isEmpty();assertThat(archive.path("ownContributions")).hasSize(1);assertThat(archive.toString()).doesNotContain("他人正文不应携带");
    blocks.add(owner.id,friend.id);assertThatThrownBy(()->exports.export(owner.id,scope(false))).isInstanceOf(ApiException.class);blocks.remove(owner.id,friend.id);
    db.update("UPDATE post SET deleted=TRUE WHERE id=?",p);assertThatThrownBy(()->exports.export(owner.id,scope(false))).isInstanceOf(ApiException.class);
  }
  @Test void deletedContributionCanStillRevokeItsExistingExportConsent() {
    var p=record(owner,circleId,DAY,"授权撤回");
    var c=posts.contribute(p,friend.id,"补充删除后仍可撤回",List.of()).contributions().getFirst();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,true));
    db.update("UPDATE contribution SET deleted=TRUE WHERE id=?",c.id());
    assertThatCode(()->exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,false))).doesNotThrowAnyException();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM personal_export_consent WHERE contribution_id=?",Long.class,c.id())).isZero();
  }
  @Test void unreadableConsentRemainsRevocableWithoutExposingItsBody() {
    var p=record(owner,circleId,DAY,"失去读取权限");
    var c=posts.contribute(p,friend.id,"不可继续返回的正文",List.of()).contributions().getFirst();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,true));
    blocks.add(friend.id,owner.id);
    assertThat(exports.consents(friend.id)).singleElement().satisfies(v->{
      assertThat(v.contributionId()).isEqualTo(c.id());assertThat(v.body()).isEmpty();
    });
    assertThatThrownBy(()->exports.consent(c.id(),stranger.id,new MemoryBookInputs.Consent(0L,false))).isInstanceOf(ApiException.class);
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,false));
    assertThat(exports.consents(friend.id)).isEmpty();
  }
  @Test void staleConsentsCannotHideLaterValidAdditionsBehindCandidateLimit() throws Exception {
    var p=record(owner,circleId,DAY,"授权分页边界");
    var batch=new ArrayList<Object[]>();
    for(int i=0;i<502;i++) batch.add(new Object[]{p,friend.id,"授权补充"+i,LocalDateTime.now(Clock.systemUTC()),i<501?1L:0L});
    db.batchUpdate("INSERT INTO contribution(post_id,author_id,body,created_at,revision) VALUES(?,?,?,?,?)",batch);
    db.update("INSERT INTO personal_export_consent(contribution_id,grantee_id,source_revision,granted_at) SELECT id,?,0,? FROM contribution WHERE post_id=?",owner.id,LocalDateTime.now(Clock.systemUTC()),p);
    var root=json.readTree(unzip(exports.export(owner.id,scope(true))).get("records.json"));
    assertThat(root.path("records").get(0).path("contributions")).hasSize(1);
    assertThat(root.path("records").get(0).path("contributions").get(0).path("body").asText()).isEqualTo("授权补充501");
  }
  @Test void consentPagesFilterBeforeLimitAndReachOlderAuthorizations() throws Exception {
    var p=record(owner,circleId,DAY,"授权管理分页");
    var batch=new ArrayList<Object[]>();
    for(int i=0;i<35;i++) batch.add(new Object[]{p,friend.id,"可管理补充"+i,LocalDateTime.now(Clock.systemUTC())});
    db.batchUpdate("INSERT INTO contribution(post_id,author_id,body,created_at) VALUES(?,?,?,?)",batch);
    var hidden=record(stranger,otherCircle,DAY,"不可读主文");
    batch.clear();
    for(int i=0;i<501;i++) batch.add(new Object[]{hidden,friend.id,"不可读补充"+i,LocalDateTime.now(Clock.systemUTC())});
    db.batchUpdate("INSERT INTO contribution(post_id,author_id,body,created_at) VALUES(?,?,?,?)",batch);
    var first=exports.consents(friend.id,null);assertThat(first.items()).hasSize(30);assertThat(first.nextCursor()).isNotNull();
    var next=exports.consents(friend.id,first.nextCursor());assertThat(next.items()).hasSize(5);assertThat(next.nextCursor()).isNull();
    assertThat(first.items()).allSatisfy(v->{assertThat(v.available()).isTrue();assertThat(v.canGrant()).isTrue();});
    assertThat(first.items()).noneMatch(a->next.items().stream().anyMatch(b->a.contributionId().equals(b.contributionId())));
    mvc.perform(get("/api/personal-export/consents").param("cursor",first.nextCursor().toString()).with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(5));
  }
  @Test void archivedAndStaleConsentOnlyAllowValidActions() {
    var p=record(owner,circleId,DAY,"归档授权");
    var c=posts.contribute(p,friend.id,"原始补充",List.of()).contributions().getFirst();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,true));
    db.update("UPDATE contribution SET revision=revision+1 WHERE id=?",c.id());
    var stale=exports.consents(friend.id).getFirst();
    assertThat(stale.allowed()).isFalse();assertThat(stale.canRevoke()).isTrue();assertThat(stale.canGrant()).isTrue();
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(1L,true));
    db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId);
    var archived=exports.consents(friend.id).getFirst();
    assertThat(archived.canGrant()).isFalse();assertThat(archived.canRevoke()).isTrue();
    assertThatThrownBy(()->exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(1L,true))).isInstanceOf(ApiException.class);
    exports.consent(c.id(),friend.id,new MemoryBookInputs.Consent(0L,false));
    assertThat(exports.consents(friend.id).getFirst().canRevoke()).isFalse();
  }
  @Test void invalidScopeAndPhotoSubstitutionAreRejectedAndSourcesPaginate() throws Exception {
    var photo=upload(owner);var wrong=upload(owner);record(owner,circleId,DAY,"主记录",photo);var d=draft(true);
    var e=d.entries().getFirst();assertThatThrownBy(()->books.edit(d.book().id(),owner.id,edit(d,List.of(new MemoryBookInputs.Entry(e.id(),"","正文","",List.of(wrong))),wrong))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->exports.export(owner.id,new MemoryBookInputs.Export(otherCircle,null,null,true,false,true))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->exports.export(owner.id,new MemoryBookInputs.Export(null,DAY,null,true,false,true))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->exports.export(owner.id,new MemoryBookInputs.Export(null,null,null,true,false,false))).isInstanceOf(ApiException.class);
    for(int i=0;i<32;i++) record(owner,circleId,DAY,"分页"+i);
    var page=books.sources(owner.id,circleId,null,null,null,null);assertThat(page.items()).hasSize(30);
    var next=books.sources(owner.id,circleId,null,null,null,page.nextCursor());assertThat(next.items()).hasSize(3);
    assertThat(page.items()).noneMatch(a->next.items().stream().anyMatch(b->a.id().equals(b.id())));
  }
  @Test void httpRequiresAuthenticationCsrfAndActualOwnerConfirmation() throws Exception {
    record(owner,circleId,DAY,"HTTP");var d=draft(true);
    mvc.perform(get("/api/memory-books")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/memory-books/"+d.book().id()).with(user(principal(stranger)))).andExpect(status().isNotFound());
    mvc.perform(post("/api/memory-books/"+d.book().id()+"/confirm").with(user(principal(owner))).contentType("application/json").content("{\"revision\":0,\"confirmed\":true}")).andExpect(status().isForbidden());
    mvc.perform(post("/api/memory-books/"+d.book().id()+"/confirm").with(user(principal(owner))).with(csrf()).contentType("application/json").content("{\"revision\":0,\"confirmed\":false}")).andExpect(status().isBadRequest());
    mvc.perform(post("/api/personal-export").with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(scope(false))))
      .andExpect(status().isOk()).andExpect(content().contentType("application/zip")).andExpect(header().string("Cache-Control","no-store"));
    mvc.perform(put("/api/memory-books/"+d.book().id()).with(user(principal(owner))).with(csrf()).contentType("application/json")
      .content("{\"revision\":0,\"title\":\"非法空条目\",\"description\":\"\",\"entries\":[null]}"))
      .andExpect(status().isBadRequest());
  }
}
