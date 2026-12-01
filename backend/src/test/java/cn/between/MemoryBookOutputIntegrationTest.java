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
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.List;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MemoryBookOutputIntegrationTest {
  @Autowired MemoryBookService books;
  @Autowired MemoryBookOutputService outputs;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired MediaService media;
  @Autowired BlockService blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate db;
  AppUser owner,friend,stranger;Long circle;
  static final String ORIGIN="https://between.example.test";
  @BeforeEach void setup() {
    owner=account("林间");friend=account("小满");stranger=account("圈外");
    circle=circles.create(owner.id,"有风的日子","","forest").id();circles.addMember(circle,friend.id,"MEMBER");
  }
  AppUser account(String name) {
    var user=new AppUser();user.username="out"+UUID.randomUUID().toString().replace("-","").substring(0,20);
    user.displayName=name;user.passwordHash="test-hash";user.avatarColor="sage";user.bio="";user.authVersion=0L;user.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(user);return user;
  }
  String upload(AppUser user,int width,int height,Color color) throws Exception {
    var image=new BufferedImage(width,height,BufferedImage.TYPE_INT_RGB);var g=image.createGraphics();
    g.setColor(color);g.fillRect(0,0,width,height);g.setColor(Color.WHITE);g.fillOval(width/4,height/4,width/3,height/3);g.dispose();
    var bytes=new ByteArrayOutputStream();ImageIO.write(image,"png",bytes);
    return media.upload(user.id,new MockMultipartFile("file","photo.png","image/png",bytes.toByteArray())).id();
  }
  Long post(AppUser user,String title,String... images) {
    return posts.create(user.id,new PostInput("MEMORY","CIRCLE",circle,title,"海风吹过，我们在这里留下了一段共同的记忆。",LocalDate.of(2026,8,6),"","海边","",List.of(images))).id();
  }
  List<MemoryBookInputs.Entry> entries(MemoryBookService.Detail detail) {
    return detail.entries().stream().map(e->new MemoryBookInputs.Entry(e.id(),e.title(),e.body(),e.chapter(),e.images().stream().map(m->m.id()).toList())).toList();
  }
  MemoryBookService.Detail draft() {
    return books.create(owner.id,new MemoryBookInputs.Create("TOPIC",circle,null,null,"有风的日子 · 八月海边",true));
  }
  MemoryBookService.Detail saved(boolean share) {
    var detail=draft();
    return books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,share));
  }
  MemoryBookOutputInputs.Request input(MemoryBookService.Detail detail,String format,int count,boolean qr) {
    return new MemoryBookOutputInputs.Request(detail.book().revision(),format,count,qr?ORIGIN+"/memory-books?book="+detail.book().id():null,true);
  }
  Map<String,byte[]> unzip(byte[] bytes) throws Exception {
    var files=new LinkedHashMap<String,byte[]>();
    try(var zip=new ZipInputStream(new ByteArrayInputStream(bytes),StandardCharsets.UTF_8)) {ZipEntry entry;while((entry=zip.getNextEntry())!=null) files.put(entry.getName(),zip.readAllBytes());}
    return files;
  }
  void artifact(String name,byte[] bytes) throws Exception {
    var destination=System.getenv("MEMORY_BOOK_ARTIFACT_DIR");
    if(destination!=null) {Files.createDirectories(Path.of(destination));Files.write(Path.of(destination,name),bytes);}
  }
  @Test void pdfContainsChineseParticipantsOrderedTextAndEmbeddedFont() throws Exception {
    var photo=upload(owner,1600,1000,new Color(89,126,140));post(owner,"第一天 · 海边散步",photo);post(owner,"第二天 · 山间晚餐");
    var detail=draft();var ordered=new ArrayList<>(entries(detail));Collections.reverse(ordered);
    detail=books.edit(detail.book().id(),owner.id,new MemoryBookInputs.Edit(detail.book().revision(),detail.book().title(),
      "给一起走过这段时光的我们。",photo,ordered,List.of("林间","小满"),"OCEAN"));
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,true));
    var request=input(detail,"BOOK",4,true);var preview=outputs.preview(detail.book().id(),owner.id,request,ORIGIN);
    var file=outputs.generate(detail.book().id(),owner.id,request,ORIGIN);
    try(var pdf=Loader.loadPDF(file.bytes())) {
      var text=new PDFTextStripper().getText(pdf);
      assertThat(pdf.getNumberOfPages()).isEqualTo(preview.pageCount()).isEqualTo(5);
      assertThat(text).contains("有风的日子","林间、小满","给一起走过这段时光的我们","扫码打开");
      assertThat(text.indexOf("第二天")).isLessThan(text.indexOf("第一天"));
      for(var page:pdf.getPages()) for(var name:page.getResources().getFontNames()) assertThat(page.getResources().getFont(name).isEmbedded()).isTrue();
      assertThat(pdf.getPage(0).getMediaBox().getWidth()).isBetween(595f,596f);
    }
    artifact("memory-book.pdf",file.bytes());
  }
  @Test void zipPreservesSelectedFullResolutionBytesOrderAndQr() throws Exception {
    var a=upload(owner,1200,800,Color.BLUE);var b=upload(owner,600,900,Color.ORANGE);
    post(owner,"有两张照片",a,b);var detail=draft();var entry=entries(detail).getFirst();
    detail=books.edit(detail.book().id(),owner.id,new MemoryBookInputs.Edit(detail.book().revision(),detail.book().title(),"",b,
      List.of(new MemoryBookInputs.Entry(entry.id(),entry.title(),entry.body(),entry.chapter(),List.of(b,a))),List.of("小满"),"PAPER"));
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,true));
    var files=unzip(outputs.generate(detail.book().id(),owner.id,input(detail,"IMAGES",4,true),ORIGIN).bytes());
    assertThat(files.keySet()).containsExactly("photos/001.png","photos/002.png","manifest.json","README.txt","share-qr.png");
    var image=ImageIO.read(new ByteArrayInputStream(files.get("photos/001.png")));assertThat(image.getWidth()).isEqualTo(600);assertThat(image.getHeight()).isEqualTo(900);
    var asset=media.readable(b,owner.id);
    try(var stream=media.storage().read(asset.storageKey).getInputStream()) {assertThat(files.get("photos/001.png")).isEqualTo(stream.readAllBytes());}
    assertThat(json.readTree(files.get("manifest.json")).path("photos").get(0).path("id").asText()).isEqualTo(b);
    artifact("photos.zip",outputs.generate(detail.book().id(),owner.id,input(detail,"IMAGES",4,true),ORIGIN).bytes());
  }
  @Test void photoPdfHasExpectedPagesAndSelectedPhotosOnly() throws Exception {
    var a=upload(owner,800,500,Color.BLUE);var b=upload(owner,500,800,Color.GREEN);post(owner,"只保留一张",a,b);
    var detail=draft();var e=entries(detail).getFirst();
    detail=books.edit(detail.book().id(),owner.id,new MemoryBookInputs.Edit(detail.book().revision(),detail.book().title(),"",a,
      List.of(new MemoryBookInputs.Entry(e.id(),e.title(),e.body(),e.chapter(),List.of(a)))));
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,false));
    for(int count:List.of(1,4)) {
      var preview=outputs.preview(detail.book().id(),owner.id,input(detail,"PHOTOS",count,false),ORIGIN);assertThat(preview.photoCount()).isEqualTo(1);
      var file=outputs.generate(detail.book().id(),owner.id,input(detail,"PHOTOS",count,false),ORIGIN);
      try(var pdf=Loader.loadPDF(file.bytes())) {
        assertThat(pdf.getNumberOfPages()).isEqualTo(1);
        var resources=pdf.getPage(0).getResources();var names=new ArrayList<String>();
        for(var name:resources.getXObjectNames()) {assertThat(resources.getXObject(name)).isInstanceOf(org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject.class);names.add(name.getName());}
        assertThat(names).hasSize(1);
      }
      artifact("print-photos-"+count+".pdf",file.bytes());
    }
  }
  @Test void qrDecodesToExactProtectedSharePageAndRejectsOtherOriginsAndPaths() throws Exception {
    post(owner,"扫码回忆");var detail=saved(true);var url=ORIGIN+"/memory-books?book="+detail.book().id();
    var bytes=outputs.qr(detail.book().id(),owner.id,new MemoryBookOutputInputs.Qr(detail.book().revision(),url),ORIGIN);
    var image=ImageIO.read(new ByteArrayInputStream(bytes));int[] pixels=image.getRGB(0,0,image.getWidth(),image.getHeight(),null,0,image.getWidth());
    var result=new MultiFormatReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(image.getWidth(),image.getHeight(),pixels))));
    assertThat(result.getText()).isEqualTo(url);assertThat(image.getRGB(0,0)&0xffffff).isEqualTo(0xffffff);
    for(var bad:List.of("https://evil.example/memory-books?book="+detail.book().id(),ORIGIN+"/memory-books?book=999",ORIGIN+"/memory-books?book="+detail.book().id()+"#x","javascript:alert(1)"))
      assertThatThrownBy(()->outputs.qr(detail.book().id(),owner.id,new MemoryBookOutputInputs.Qr(detail.book().revision(),bad),ORIGIN)).isInstanceOf(ApiException.class);
    artifact("share-qr.png",bytes);
  }
  @Test void draftOwnerConfirmationAndRevisionAreRequiredAndPrivateQrIsRejected() {
    post(owner,"本人确认");var detail=draft();final var draft=detail;
    assertThatThrownBy(()->outputs.generate(draft.book().id(),owner.id,input(draft,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,false));final var saved=detail;
    assertThatThrownBy(()->outputs.generate(saved.book().id(),friend.id,input(saved,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->outputs.generate(saved.book().id(),owner.id,new MemoryBookOutputInputs.Request(saved.book().revision(),"BOOK",4,null,false),ORIGIN)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->outputs.generate(saved.book().id(),owner.id,new MemoryBookOutputInputs.Request(0L,"BOOK",4,null,true),ORIGIN)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->outputs.qr(saved.book().id(),owner.id,new MemoryBookOutputInputs.Qr(saved.book().revision(),ORIGIN+"/memory-books?book="+saved.book().id()),ORIGIN)).isInstanceOf(ApiException.class);
  }
  @Test void changedDeletedBlockedAndFormerMemberSourcesCannotBeExported() {
    var post=post(owner,"需要实时核对的来源");var detail=saved(true);
    db.update("UPDATE post SET revision=revision+1 WHERE id=?",post);
    assertThatThrownBy(()->outputs.generate(detail.book().id(),owner.id,input(detail,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
    db.update("UPDATE post SET revision=revision-1,deleted=TRUE WHERE id=?",post);
    assertThatThrownBy(()->outputs.preview(detail.book().id(),owner.id,input(detail,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
    db.update("UPDATE post SET deleted=FALSE WHERE id=?",post);
    blocks.add(friend.id,owner.id);assertThatThrownBy(()->books.detail(detail.book().id(),friend.id)).isInstanceOf(ApiException.class);blocks.remove(friend.id,owner.id);
    circles.removeMember(circle,friend.id,owner.id,"验证权限收回");assertThatThrownBy(()->books.detail(detail.book().id(),friend.id)).isInstanceOf(ApiException.class);
    db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circle,owner.id);
    assertThatThrownBy(()->outputs.generate(detail.book().id(),owner.id,input(detail,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
  }
  @Test void otherAuthorMustExplicitlyAllowPhysicalOutputAndWithdrawalRevokesIt() throws Exception {
    post(owner,"册主记录");var source=post(friend,"朋友的记录");var detail=draft();
    detail=books.invite(detail.book().id(),owner.id,new MemoryBookInputs.Invitation(detail.book().revision(),friend.id));
    var submitted=books.submit(detail.book().id(),friend.id,new MemoryBookInputs.Submission(source,0L,false));
    var submission=submitted.submissions().getFirst().id();
    detail=books.decide(detail.book().id(),submission,owner.id,new MemoryBookInputs.Decision(detail.book().revision(),true));
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,true));final var notAllowed=detail;
    assertThatThrownBy(()->outputs.generate(notAllowed.book().id(),owner.id,input(notAllowed,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class).hasMessageContaining("允许实体输出");
    books.withdraw(detail.book().id(),submission,friend.id);
    books.submit(detail.book().id(),friend.id,new MemoryBookInputs.Submission(source,0L,true));detail=books.detail(detail.book().id(),owner.id);
    detail=books.decide(detail.book().id(),submission,owner.id,new MemoryBookInputs.Decision(detail.book().revision(),true));
    detail=books.confirm(detail.book().id(),owner.id,new MemoryBookInputs.Confirm(detail.book().revision(),true,true));
    assertThat(outputs.generate(detail.book().id(),owner.id,input(detail,"BOOK",4,false),ORIGIN).bytes()).isNotEmpty();
    final var allowed=detail;books.withdraw(detail.book().id(),submission,friend.id);
    assertThatThrownBy(()->outputs.generate(allowed.book().id(),owner.id,input(allowed,"BOOK",4,false),ORIGIN)).isInstanceOf(ApiException.class);
  }
  @Test void endpointNeedsAuthenticationCsrfOwnerAndUsesNoStoreAttachment() throws Exception {
    post(owner,"接口下载");var detail=saved(true);var body=json.writeValueAsString(input(detail,"BOOK",4,false));
    var url="/api/memory-books/"+detail.book().id()+"/output";
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url).with(csrf()).contentType("application/json").content(body)).andExpect(status().isUnauthorized());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url).with(user(new MemberPrincipal(owner.id,owner.username,"",0L))).contentType("application/json").content(body)).andExpect(status().isForbidden());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url).with(csrf()).with(user(new MemberPrincipal(stranger.id,stranger.username,"",0L))).contentType("application/json").content(body)).andExpect(status().is4xxClientError());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url).with(csrf()).with(user(new MemberPrincipal(owner.id,owner.username,"",0L))).contentType("application/json").content(body))
      .andExpect(status().isOk()).andExpect(content().contentType("application/pdf")).andExpect(header().string("Cache-Control","no-store"))
      .andExpect(header().string("Content-Disposition",org.hamcrest.Matchers.containsString("attachment; filename=\"between-memory-book-")));
  }
  @Test void emptyPhotoOutputsFailCleanlyAndFollowingBookOutputStillWorks() throws Exception {
    post(owner,"只有文字");var detail=saved(false);
    for(var format:List.of("PHOTOS","IMAGES")) assertThatThrownBy(()->outputs.generate(detail.book().id(),owner.id,input(detail,format,4,false),ORIGIN)).isInstanceOf(ApiException.class);
    assertThat(outputs.generate(detail.book().id(),owner.id,input(detail,"BOOK",4,false),ORIGIN).bytes()).isNotEmpty();
  }
}
