package cn.between.migration;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.content.PostService;
import cn.between.domain.Post;
import cn.between.media.MediaService;
import cn.between.persistence.PostMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.zip.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import static cn.between.migration.MigrationContracts.*;

@Service
public class MigrationExportService {
  private final AccessPolicy access;private final PostService posts;private final PostMapper rows;
  private final MediaService media;private final ObjectMapper json;
  private final Semaphore slots=new Semaphore(2);
  public MigrationExportService(AccessPolicy access,PostService posts,PostMapper rows,MediaService media,ObjectMapper json) {
    this.access=access;this.posts=posts;this.rows=rows;this.media=media;this.json=json;
  }
  public record Photo(String path,String contentType,String data,int width,int height,String caption) {}
  public record Record(String kind,String title,String body,LocalDate occurredOn,String timeLabel,String location,String linkUrl,List<Photo> images) {}
  public record Archive(int schemaVersion,String format,OffsetDateTime exportedAt,Counts counts,List<Record> records) {}
  private List<Post> records(Long user,Export input) {
    if(input.circleId()!=null) access.requireCircle(input.circleId(),user);
    for(var date:Arrays.asList(input.from(),input.to()))
      if(date!=null&&(date.getYear()<1||date.getYear()>9998)) throw ApiException.bad("日期超出支持范围");
    if(input.from()!=null&&input.to()!=null&&input.from().isAfter(input.to())) throw ApiException.bad("开始日期不能晚于结束日期");
    var q=posts.readableQuery(user,input.circleId()).eq("author_id",user);
    if(input.from()!=null) q.ge("occurred_on",input.from());if(input.to()!=null) q.le("occurred_on",input.to());
    var records=rows.selectList(q.orderByAsc("id").last("LIMIT 501"));
    if(records.size()>500) throw ApiException.bad("记录超过 500 条，请缩小圈子或日期范围");
    return records;
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public ExportPreview preview(Long user,Export input) {
    var records=records(user,input);long photos=0;for(var p:records) photos+=media.images(p.id,null,user).size();
    return new ExportPreview(new Counts(records.size(),photos),input.circleId()==null?"全部可读的本人主记录":access.requireCircle(input.circleId(),user).name);
  }
  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public byte[] export(Long user,Export input) throws IOException {
    if(!input.confirmed()) throw ApiException.bad("请先核对导出范围并确认下载");
    if(!slots.tryAcquire()) throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,"EXPORT_BUSY","导出正在处理中，请稍后再试");
    try {return pack(user,input);} finally {slots.release();}
  }
  private byte[] pack(Long user,Export input) throws IOException {
    var records=records(user,input);if(records.isEmpty()) throw ApiException.bad("所选范围没有可导出的本人记录");
    var files=new LinkedHashMap<String,byte[]>();var output=new ArrayList<Record>();long used=0;int photos=0;
    for(var p:records) {
      var images=new ArrayList<Photo>();
      for(var image:media.images(p.id,null,user)) {
        var asset=media.readable(image.id(),user);
        if(!user.equals(asset.ownerId)||!p.id.equals(asset.postId)||asset.contributionId!=null) throw ApiException.notFound();
        if(asset.fileSize<0||asset.fileSize>64L*1024*1024-used) throw ApiException.bad("照片总量超过 64 MiB，请缩小导出范围");
        byte[] bytes;try(var stream=media.storage().read(asset.storageKey).getInputStream()) {bytes=stream.readNBytes(Math.toIntExact(asset.fileSize+1));}
        if(bytes.length!=asset.fileSize) throw ApiException.bad("照片缺失或已变化，请整理后重试");
        used+=bytes.length;String path="photos/"+(++photos)+("image/png".equals(asset.contentType)?".png":".jpg");files.put(path,bytes);
        images.add(new Photo(path,asset.contentType,"JSON".equals(input.format())?Base64.getEncoder().encodeToString(bytes):null,asset.width,asset.height,image.caption()));
      }
      output.add(new Record(p.kind,p.title,p.body,p.occurredOn,p.timeLabel,p.location,p.linkUrl,images));
    }
    var archive=new Archive(1,"between-migration",OffsetDateTime.now(ZoneOffset.UTC),new Counts(output.size(),photos),output);
    if("JSON".equals(input.format())) return json.writerWithDefaultPrettyPrinter().writeValueAsBytes(archive);
    if("PDF".equals(input.format())) return MigrationPdf.render(archive,files);
    var bytes=new ByteArrayOutputStream();try(var zip=new ZipOutputStream(bytes,StandardCharsets.UTF_8)) {
      put(zip,"records.json",json.writerWithDefaultPrettyPrinter().writeValueAsBytes(archive));
      for(var file:files.entrySet()) put(zip,file.getKey(),file.getValue());
      put(zip,"README.txt","之间 · 数据迁移归档\nrecords.json 保存本人主记录，photos/ 保存照片。可在「批量导入与迁移」重新选择本 ZIP 恢复。\n不包含朋友正文、补充、评论、密码或成员信息。\n".getBytes(StandardCharsets.UTF_8));
    }return bytes.toByteArray();
  }
  private static void put(ZipOutputStream zip,String name,byte[] bytes) throws IOException {zip.putNextEntry(new ZipEntry(name));zip.write(bytes);zip.closeEntry();}
}
