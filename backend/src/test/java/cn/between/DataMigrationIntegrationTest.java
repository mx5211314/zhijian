package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.migration.*;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import static cn.between.migration.MigrationContracts.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class DataMigrationIntegrationTest {
  @Autowired MigrationService service;
  @Autowired MigrationExportService exports;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  AppUser owner,friend,stranger;Long circleId;
  static final LocalDate DAY=LocalDate.of(2020,8,16);
  @BeforeEach void setup() {
    owner=account("迁移本人");friend=account("迁移圈友");stranger=account("圈外账号");
    circleId=circles.create(owner.id,"旧时光","","forest").id();circles.addMember(circleId,friend.id,"MEMBER");
  }
  AppUser account(String name) {
    var u=new AppUser();u.username="mig"+UUID.randomUUID().toString().replace("-","").substring(0,20);
    u.displayName=name;u.passwordHash="test";u.avatarColor="sage";u.bio="";u.authVersion=0L;u.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(u);return u;
  }
  static String key() {return UUID.randomUUID().toString();}
  ItemInput text(String body) {return new ItemInput(key(),"TEXT","旧日记.txt",null,DAY,"旧日记",body,null);}
  byte[] png(int color) throws IOException {
    var image=new BufferedImage(30,20,BufferedImage.TYPE_INT_RGB);for(int x=0;x<30;x++)for(int y=0;y<20;y++) image.setRGB(x,y,color);
    var out=new ByteArrayOutputStream();ImageIO.write(image,"png",out);return out.toByteArray();
  }
  String hash(byte[] bytes) throws Exception {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
  ItemInput photo(byte[] bytes,LocalDate day) throws Exception {return new ItemInput(key(),"PHOTO","手机照片.png",hash(bytes),day,"","",null);}
  Job create(ItemInput... items) throws Exception {return service.create(owner.id,new Create(key(),circleId,List.of(items)));}
  Job upload(Job job,ItemInput value,byte[] bytes) throws Exception {return service.upload(owner.id,job.id(),value.id(),new MockMultipartFile("file","照片.png","image/png",bytes));}
  Job finish(Job job) {for(var key:job.items().stream().map(Item::groupKey).distinct().toList()) job=service.commit(owner.id,job.id(),new Commit(key));return job;}
  Export export(String format) {return new Export(circleId,null,null,format,true);}
  MemberPrincipal principal(AppUser user) {return new MemberPrincipal(user.id,user.username,"",0L);}

  @Test void previewsWithoutPublishingThenGroupsSevenPhotosAndTwoTextsAndRetriesWithoutDuplicates() throws Exception {
    var values=new ArrayList<ItemInput>();var images=new HashMap<String,byte[]>();
    for(int i=0;i<7;i++) {var bytes=png(i*1000);var value=photo(bytes,DAY);values.add(value);images.put(value.id(),bytes);}
    values.add(text("旧日记第一天"));values.add(text("旧日记第二天"));
    var job=service.create(owner.id,new Create(key(),circleId,values));
    assertThat(job.report().before()).isEqualTo(new Counts(0,0));assertThat(job.report().remaining()).isEqualTo(9);
    assertThat(job.items().stream().map(Item::groupKey).distinct()).hasSize(4);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM post WHERE circle_id=?",Long.class,circleId)).isZero();
    var first=values.getFirst();var incomplete=job;
    assertThatThrownBy(()->service.commit(owner.id,incomplete.id(),new Commit(incomplete.items().getFirst().groupKey()))).isInstanceOf(ApiException.class);
    job=upload(job,first,images.get(first.id()));var mediaId=job.items().getFirst().mediaId();
    job=upload(job,first,images.get(first.id()));assertThat(job.items().getFirst().mediaId()).isEqualTo(mediaId);
    for(var value:values) if(images.containsKey(value.id())&&!value.id().equals(first.id())) job=upload(job,value,images.get(value.id()));
    job=finish(job);job=finish(job);
    assertThat(job.report().imported()).isEqualTo(9);assertThat(job.report().remaining()).isZero();
    assertThat(job.report().newRecords()).isEqualTo(4);assertThat(job.report().newPhotos()).isEqualTo(7);
    assertThat(job.report().current()).isEqualTo(new Counts(4,7));assertThat(job.report().reconciled()).isTrue();
  }
  @Test void sameRequestReusesJobAndRejectsDifferentManifest() throws Exception {
    var request=key();var item=text("唯一原文");var input=new Create(request,circleId,List.of(item));
    var first=service.create(owner.id,input);assertThat(service.create(owner.id,input).id()).isEqualTo(first.id());
    assertThatThrownBy(()->service.create(owner.id,new Create(request,circleId,List.of(text("变化原文"))))).isInstanceOf(ApiException.class);
  }
  @Test void duplicatesAreScopedToOwnerAndTargetAndDeletedOrEditedSourcesCanImportAgain() throws Exception {
    var source=text("我的原始正文");var one=finish(create(source));
    assertThat(create(source).report().duplicates()).isEqualTo(1);
    assertThat(service.create(friend.id,new Create(key(),circleId,List.of(source))).report().duplicates()).isZero();
    assertThat(service.create(owner.id,new Create(key(),null,List.of(source))).report().duplicates()).isZero();
    db.update("UPDATE post SET body='后来编辑的正文' WHERE id=?",one.items().getFirst().postId());
    assertThat(create(source).report().duplicates()).isZero();
    db.update("UPDATE post SET body=?,deleted=TRUE WHERE id=?",source.body(),one.items().getFirst().postId());
    assertThat(create(source).report().duplicates()).isZero();assertThat(service.get(owner.id,one.id()).report().sourcesIntact()).isFalse();
  }
  @Test void duplicatePhotoDetectionChecksTheCurrentAssetAndFingerprint() throws Exception {
    var bytes=png(300);var source=photo(bytes,DAY);var one=finish(upload(create(source),source,bytes));
    assertThat(create(photo(bytes,DAY)).report().duplicates()).isEqualTo(1);
    db.update("UPDATE media_asset SET post_id=NULL WHERE id=?",one.items().getFirst().mediaId());
    assertThat(create(photo(bytes,DAY)).report().duplicates()).isZero();
    var pending=create(photo(bytes,DAY));var other=png(500);var id=pending.items().getFirst().id();
    assertThatThrownBy(()->service.upload(owner.id,pending.id(),id,new MockMultipartFile("file","bad.png","image/png",other))).isInstanceOf(ApiException.class);
    assertThat(service.get(owner.id,pending.id()).items().getFirst().status()).isEqualTo("PENDING");
  }
  @Test void groupRechecksOtherJobsAtCommitAndKeepsSuccessfulGroupsAfterFailure() throws Exception {
    var a=text("成功项");var bytes=png(900);var b=photo(bytes,DAY);var pending=create(a,b);var pendingId=pending.id();
    service.commit(owner.id,pendingId,new Commit(pending.items().getFirst().groupKey()));
    var photoKey=pending.items().getLast().groupKey();
    assertThatThrownBy(()->service.commit(owner.id,pendingId,new Commit(photoKey))).isInstanceOf(ApiException.class);
    assertThat(service.get(owner.id,pendingId).report().imported()).isEqualTo(1);
    pending=upload(pending,b,bytes);assertThat(finish(pending).report().remaining()).isZero();
    var competing=create(text("竞态重复"));var other=create(text("竞态重复"));finish(competing);
    assertThat(finish(other).report().duplicates()).isEqualTo(1);assertThat(finish(other).report().newRecords()).isZero();
  }
  @Test void archiveRecordBodyAndPhotosAreRestoredIntoOneRecord() throws Exception {
    var bytes=png(700);var link=key();var text=text("照片与这段正文在一起");
    var body=new ItemInput(text.id(),text.kind(),text.filename(),null,DAY,text.title(),text.body(),link);
    var photo=photo(bytes,DAY);var image=new ItemInput(photo.id(),photo.kind(),photo.filename(),photo.fingerprint(),DAY,"","照片说明",link);
    var job=finish(upload(create(body,image),image,bytes));assertThat(job.report().newRecords()).isEqualTo(1);
    var id=job.items().getFirst().postId();assertThat(db.queryForObject("SELECT body FROM post WHERE id=?",String.class,id)).isEqualTo(body.body());
    assertThat(job.items().getLast().postId()).isEqualTo(id);
  }
  @Test void taskOwnershipCircleMembershipArchiveAndCsrfAreEnforced() throws Exception {
    var job=create(text("成员私密正文"));
    assertThatThrownBy(()->service.get(friend.id,job.id())).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.create(stranger.id,new Create(key(),circleId,List.of(text("越权"))))).isInstanceOf(ApiException.class);
    mvc.perform(get("/api/data-migration/jobs/"+job.id()).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(post("/api/data-migration/jobs").with(user(principal(owner))).contentType("application/json").content(json.writeValueAsBytes(new Create(key(),circleId,List.of(text("CSRF")))))).andExpect(status().isForbidden());
    db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId);
    assertThat(service.get(owner.id,job.id()).items()).hasSize(1);
    assertThatThrownBy(()->finish(job)).isInstanceOf(ApiException.class);
    db.update("UPDATE circle SET status='ACTIVE' WHERE id=?",circleId);db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circleId,owner.id);
    assertThatThrownBy(()->service.get(owner.id,job.id())).isInstanceOf(ApiException.class);
    assertThat(service.list(owner.id,null).items()).isEmpty();
    assertThatThrownBy(()->exports.preview(owner.id,export("ZIP"))).isInstanceOf(ApiException.class);
  }
  @Test void localDuplicatesAreSkippedAndUnknownDatesStayUnknown() throws Exception {
    var bytes=png(100);var a=photo(bytes,null);var b=photo(bytes,null);var job=create(a,b,text("同段文字"),text("同段文字"));
    assertThat(job.report().duplicates()).isEqualTo(2);assertThat(job.items().getFirst().occurredOn()).isNull();
    job=finish(upload(job,a,bytes));assertThat(job.report().newRecords()).isEqualTo(2);assertThat(job.report().newPhotos()).isEqualTo(1);
  }
  @Test void jsonZipAndPdfContainOnlyOwnReadableRecordsPhotosAndRealCounts() throws Exception {
    var bytes=png(0x659573);var photo=photo(bytes,DAY);var body=text("留住中文回忆。\n"+"从旧手机搬进来的故事，照片和正文都在这里。".repeat(150));
    finish(upload(create(photo,body),photo,bytes));
    var foreign=service.create(friend.id,new Create(key(),circleId,List.of(text("朋友不应导出的秘密"))));
    for(var item:foreign.items())service.commit(friend.id,foreign.id(),new Commit(item.groupKey()));
    assertThat(exports.preview(owner.id,export("ZIP")).counts()).isEqualTo(new Counts(2,1));
    var archive=json.readTree(exports.export(owner.id,export("JSON")));assertThat(archive.path("counts").path("photos").asInt()).isEqualTo(1);
    assertThat(archive.toString()).doesNotContain("朋友不应导出的秘密");
    byte[] exportedPhoto = Base64.getDecoder().decode(archive.path("records").get(0).path("images").get(0).path("data").asText());
    var original = ImageIO.read(new ByteArrayInputStream(bytes));
    var actual = ImageIO.read(new ByteArrayInputStream(exportedPhoto));
    try {
      assertThat(actual).isNotNull();
      assertThat(actual.getWidth()).isEqualTo(original.getWidth());
      assertThat(actual.getHeight()).isEqualTo(original.getHeight());
      assertThat(actual.getRGB(0, 0)).isEqualTo(original.getRGB(0, 0));
    } finally {
      if (original != null) original.flush();
      if (actual != null) actual.flush();
    }
    var zipFiles=new HashSet<String>();try(var zip=new ZipInputStream(new ByteArrayInputStream(exports.export(owner.id,export("ZIP"))))) {ZipEntry entry;while((entry=zip.getNextEntry())!=null) {zipFiles.add(entry.getName());zip.readAllBytes();}}
    assertThat(zipFiles).contains("records.json","photos/1.png","README.txt");
    var pdf=exports.export(owner.id,export("PDF"));
    try(var document=Loader.loadPDF(pdf)) {
      assertThat(document.getNumberOfPages()).isGreaterThan(1);String text=new PDFTextStripper().getText(document);
      assertThat(text).contains("留住中文回忆","数量核对：2 条记录 / 1 张照片").doesNotContain("朋友不应导出的秘密");
    }
    Files.createDirectories(Path.of("target/migration-validation"));Files.write(Path.of("target/migration-validation/chinese-export.pdf"),pdf);
    mvc.perform(post("/api/data-migration/export").with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsBytes(export("ZIP"))))
      .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(content().contentType("application/zip"));
  }
  @Test void reportsExternalChangesAndExportsRequireConfirmation() throws Exception {
    var a=finish(create(text("本批第一条")));finish(create(text("后续其他导入")));
    assertThat(service.get(owner.id,a.id()).report().reconciled()).isFalse();assertThat(service.get(owner.id,a.id()).report().newRecords()).isEqualTo(1);
    assertThatThrownBy(()->exports.export(owner.id,new Export(circleId,null,null,"JSON",false))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->exports.preview(owner.id,new Export(circleId,DAY,DAY.minusDays(1),"ZIP",false))).isInstanceOf(ApiException.class);
  }
}
