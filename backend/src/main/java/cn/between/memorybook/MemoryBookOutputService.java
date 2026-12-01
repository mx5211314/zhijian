package cn.between.memorybook;

import cn.between.common.ApiException;
import cn.between.media.MediaService;
import cn.between.persistence.PostMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.zxing.*;
import com.google.zxing.qrcode.QRCodeWriter;
import java.awt.image.BufferedImage;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(isolation=Isolation.READ_COMMITTED, rollbackFor=IOException.class)
public class MemoryBookOutputService {
  public record Photo(String id,String path,int width,int height,String title,byte[] bytes) {}
  public record Snapshot(MemoryBookService.Detail detail,List<Photo> photos,byte[] qr) {}
  public record Preview(String title,int recordCount,int photoCount,int pageCount,int lowResolutionCount,boolean shared) {}
  public record File(byte[] bytes,String contentType,String filename) {}
  private static final long MAX_BYTES=64L*1024*1024;
  private final Semaphore capacity=new Semaphore(2);
  private final Set<Long> active=ConcurrentHashMap.newKeySet();
  private final MemoryBookService books;
  private final MemoryBookStore store;
  private final MediaService media;
  private final PostMapper posts;
  private final ObjectMapper json;
  public MemoryBookOutputService(MemoryBookService books,MemoryBookStore store,MediaService media,PostMapper posts,ObjectMapper json) {
    this.books=books;this.store=store;this.media=media;this.posts=posts;this.json=json;
  }
  private void acquire(Long user) {
    if(!active.add(user)) throw busy();
    if(!capacity.tryAcquire()) { active.remove(user);throw busy(); }
  }
  private ApiException busy() { return new ApiException(HttpStatus.TOO_MANY_REQUESTS,"OUTPUT_BUSY","正在生成其它文件，请稍后重试"); }
  private void release(Long user) { active.remove(user);capacity.release(); }
  private MemoryBookService.Detail checked(Long id,Long user,long revision,boolean requireOutputConsent) {
    var detail=books.detail(id,user);
    if(!detail.book().owner()) throw ApiException.forbidden();
    var locked=store.lock(id);
    if(locked==null) throw ApiException.notFound();
    detail=books.detail(id,user);
    if(detail.book().revision()!=revision) throw MemoryBookService.conflict();
    if("DRAFT".equals(detail.book().status())) throw ApiException.bad("请先确认保存这本回忆册，再生成实体输出");
    if(detail.entries().isEmpty()||detail.entries().stream().anyMatch(e->!e.available()))
      throw ApiException.bad("有记录来源已变化或不可用，请重新整理并确认回忆册");
    for(var entry:detail.entries()) {
      var post=posts.selectById(entry.postId());
      if(post==null) throw ApiException.notFound();
      if(requireOutputConsent && !user.equals(post.authorId) && store.db.queryForObject(
        "SELECT COUNT(*) FROM memory_book_submission WHERE book_id=? AND entry_id=? AND author_id=? AND status='ACCEPTED' AND output_allowed=TRUE",
        Long.class,id,entry.id(),post.authorId)!=1)
        throw ApiException.bad("有圈友记录尚未允许实体输出，请原作者撤回后勾选授权重新提交，或从本册移除");
    }
    return detail;
  }
  private static String shareUrl(Long id,String value,String origin) {
    try {
      var uri=URI.create(value);var base=URI.create(origin);
      if(!Set.of("http","https").contains(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null||uri.getFragment()!=null
        ||!"/memory-books".equals(uri.getPath())||!("book="+id).equals(uri.getRawQuery())
        ||!Objects.equals(uri.getScheme(),base.getScheme())||!Objects.equals(uri.getRawAuthority(),base.getRawAuthority())
        ||base.getUserInfo()!=null) throw new IllegalArgumentException();
      return uri.toASCIIString();
    } catch(RuntimeException e) { throw ApiException.bad("二维码地址必须是本站这本回忆册的分享页"); }
  }
  public static byte[] encodeQr(String value) throws IOException {
    try {
      var bits=new QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,600,600,
        Map.of(EncodeHintType.MARGIN,4,EncodeHintType.ERROR_CORRECTION,com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M));
      var image=new BufferedImage(bits.getWidth(),bits.getHeight(),BufferedImage.TYPE_INT_RGB);
      for(int y=0;y<bits.getHeight();y++) for(int x=0;x<bits.getWidth();x++) image.setRGB(x,y,bits.get(x,y)?0x000000:0xffffff);
      var bytes=new ByteArrayOutputStream();ImageIO.write(image,"png",bytes);return bytes.toByteArray();
    } catch(WriterException e) { throw ApiException.bad("分享地址过长，无法生成二维码"); }
  }
  private Snapshot snapshot(Long id,Long user,MemoryBookOutputInputs.Request input,String origin) throws IOException {
    if(!Set.of("BOOK","PHOTOS","IMAGES").contains(input.format())||!(input.photosPerPage()==1||input.photosPerPage()==4))
      throw ApiException.bad("请选择有效的输出格式和每页照片数");
    var detail=checked(id,user,input.revision(),true);
    byte[] qr=null;
    if(input.shareUrl()!=null&&!input.shareUrl().isBlank()) {
      if(!"SHARED".equals(detail.book().status())||detail.book().circleId()==null) throw ApiException.bad("请先将回忆册分享给圈友，再加入二维码");
      qr=encodeQr(shareUrl(id,input.shareUrl(),origin));
    }
    var result=new ArrayList<Photo>();long used=0;int index=0;
    for(var entry:detail.entries()) for(var image:entry.images()) {
      var asset=media.readable(image.id(),user);
      if(!entry.postId().equals(asset.postId)||asset.contributionId!=null) throw ApiException.notFound();
      if(asset.fileSize<=0||asset.fileSize>MAX_BYTES-used) throw ApiException.bad("照片总量超过 64 MiB，请减少本册照片");
      byte[] bytes;
      try(var stream=media.storage().read(asset.storageKey).getInputStream()) { bytes=stream.readNBytes((int)(asset.fileSize+1)); }
      catch(IOException error) { throw ApiException.bad("有照片文件缺失，请整理来源后重试"); }
      if(bytes.length!=asset.fileSize) throw ApiException.bad("有照片缺失或已变化，请整理来源后重试");
      used+=bytes.length;
      result.add(new Photo(asset.id,"photos/"+String.format(Locale.ROOT,"%03d",++index)+(asset.contentType.equals("image/png")?".png":".jpg"),
        asset.width,asset.height,entry.title(),bytes));
    }
    if(result.size()>600) throw ApiException.bad("每次最多输出 600 张照片");
    if(!input.format().equals("BOOK")&&result.isEmpty()) throw ApiException.bad("这本回忆册尚未选择照片，请先加入照片");
    return new Snapshot(detail,result,qr);
  }
  public Preview preview(Long id,Long user,MemoryBookOutputInputs.Request input,String origin) throws IOException {
    acquire(user);try {
      var snapshot=snapshot(id,user,input,origin);
      int pages=input.format().equals("IMAGES")?0:MemoryBookPdf.render(snapshot,input.format(),input.photosPerPage(),false).pages();
      return new Preview(snapshot.detail().book().title(),snapshot.detail().entries().size(),snapshot.photos().size(),pages,
        (int)snapshot.photos().stream().filter(p->MemoryBookPdf.dpi(p,input.format().equals("PHOTOS")?input.photosPerPage():1)<150).count(),
        "SHARED".equals(snapshot.detail().book().status()));
    } finally { release(user); }
  }
  public File generate(Long id,Long user,MemoryBookOutputInputs.Request input,String origin) throws IOException {
    if(!input.confirmed()) throw ApiException.bad("请先核对输出内容并确认下载");
    acquire(user);try {
      var snapshot=snapshot(id,user,input,origin);
      File file;
      if(input.format().equals("IMAGES")) file=new File(zip(snapshot),"application/zip","between-memory-book-"+id+"-photos.zip");
      else file=new File(MemoryBookPdf.render(snapshot,input.format(),input.photosPerPage(),true).bytes(),"application/pdf",
        "between-memory-book-"+id+(input.format().equals("BOOK")?".pdf":"-print-photos.pdf"));
      checked(id,user,input.revision(),true);
      return file;
    } finally { release(user); }
  }
  public byte[] qr(Long id,Long user,MemoryBookOutputInputs.Qr input,String origin) throws IOException {
    var detail=checked(id,user,input.revision(),false);
    if(!"SHARED".equals(detail.book().status())||detail.book().circleId()==null) throw ApiException.bad("请先确认并分享给圈友，再生成二维码");
    return encodeQr(shareUrl(id,input.shareUrl(),origin));
  }
  private byte[] zip(Snapshot snapshot) throws IOException {
    var bytes=new ByteArrayOutputStream();
    try(var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)) {
      for(var photo:snapshot.photos()) put(zip,photo.path(),photo.bytes());
      var manifest=new LinkedHashMap<String,Object>();
      manifest.put("title",snapshot.detail().book().title());manifest.put("revision",snapshot.detail().book().revision());
      manifest.put("participants",snapshot.detail().participants());
      manifest.put("photos",snapshot.photos().stream().map(p->Map.of("id",p.id(),"path",p.path(),"width",p.width(),"height",p.height(),"title",p.title())).toList());
      put(zip,"manifest.json",json.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest));
      put(zip,"README.txt",("之间 · 高清照片包\nphotos/ 按册内记录与照片顺序编号，保留当前服务端最大尺寸照片的字节，不放大、不裁剪。\nmanifest.json 记录标题、参与人和每张照片的像素尺寸。\n"
        +"如含 share-qr.png，扫码仍需登录并拥有当前圈子权限。请保管已下载的文件，撤回分享不会删除本地副本。\n").getBytes(StandardCharsets.UTF_8));
      if(snapshot.qr()!=null) put(zip,"share-qr.png",snapshot.qr());
    }
    return bytes.toByteArray();
  }
  private void put(ZipOutputStream zip,String path,byte[] bytes) throws IOException { zip.putNextEntry(new ZipEntry(path));zip.write(bytes);zip.closeEntry(); }
}
