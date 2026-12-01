package cn.between.memorybook;

import cn.between.common.ApiException;
import java.awt.Color;
import java.io.*;
import java.util.*;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;

/** 中文字体嵌入与逐字换行；照片按原始比例排版，不裁剪。 */
final class MemoryBookPdf {
  record Result(byte[] bytes,int pages) {}
  private static final float W=PDRectangle.A4.getWidth(), H=PDRectangle.A4.getHeight(), M=48, INNER=W-2*M;
  static float dpi(MemoryBookOutputService.Photo photo,int count) {
    float width=count==4?(INNER-14)/2:INNER, height=count==4?310:650;
    return 72/Math.min(width/photo.width(),height/photo.height());
  }
  static Result render(MemoryBookOutputService.Snapshot snapshot,String format,int perPage,boolean save) throws IOException {
    try(var layout=new Layout(snapshot,save)) {
      if(format.equals("BOOK")) layout.book();else layout.photos(perPage);
      layout.finish();
      var bytes=new ByteArrayOutputStream();
      if(save) layout.document.save(bytes);
      return new Result(bytes.toByteArray(),layout.document.getNumberOfPages());
    }
  }
  private static final class Layout implements AutoCloseable {
    final PDDocument document=new PDDocument();
    final MemoryBookOutputService.Snapshot snapshot;
    final PDType0Font font;
    final boolean images;
    final Map<String,PDImageXObject> imageCache=new HashMap<>();
    PDPageContentStream canvas;
    float y;
    Color ink=new Color(43,64,50), muted=new Color(103,115,102);
    Layout(MemoryBookOutputService.Snapshot snapshot,boolean images) throws IOException {
      this.snapshot=snapshot;this.images=images;
      try(var stream=MemoryBookPdf.class.getResourceAsStream("/fonts/NotoSansSC-Regular.ttf")) {
        if(stream==null) throw new IOException("缺少回忆册中文字体");
        font=PDType0Font.load(document,stream,true);
      }
      var info=document.getDocumentInformation();info.setTitle(snapshot.detail().book().title());info.setCreator("之间 · 回忆册");
      info.setAuthor(String.join("、",snapshot.detail().participants()));
    }
    void newPage() throws IOException {
      if(canvas!=null) canvas.close();
      if(document.getNumberOfPages()>=200) throw ApiException.bad("排版超过 200 页，请减少记录或照片后重试");
      var page=new PDPage(PDRectangle.A4);document.addPage(page);canvas=new PDPageContentStream(document,page);y=H-M;
      text("之间 · 回忆册",M,24,9,muted);text(String.valueOf(document.getNumberOfPages()),W-M-20,24,9,muted);
    }
    void finish() throws IOException { if(canvas!=null) {canvas.close();canvas=null;} }
    String printable(String source) throws IOException {
      var out=new StringBuilder();
      for(var cp:source.codePoints().toArray()) {
        if(Character.isISOControl(cp)) { if(cp==9) out.append("    ");continue; }
        var c=new String(Character.toChars(cp));
        try { font.getStringWidth(c);out.append(c); } catch(IllegalArgumentException ex) { out.append("□"); }
      }
      return out.toString();
    }
    void text(String value,float x,float baseline,float size,Color color) throws IOException {
      canvas.beginText();canvas.setFont(font,size);canvas.setNonStrokingColor(color);canvas.newLineAtOffset(x,baseline);canvas.showText(printable(value));canvas.endText();
    }
    List<String> lines(String value,float size,float width) throws IOException {
      var result=new ArrayList<String>();
      for(var paragraph:value.replace("\r","").split("\n",-1)) {
        var line=new StringBuilder();float used=0;
        for(var cp:printable(paragraph).codePoints().toArray()) {
          var c=new String(Character.toChars(cp));float advance=font.getStringWidth(c)*size/1000;
          if(used+advance>width&&!line.isEmpty()) {result.add(line.toString());line.setLength(0);used=0;}
          line.append(c);used+=advance;
        }
        result.add(line.toString());
      }
      return result;
    }
    void paragraph(String value,float size,float leading,Color color) throws IOException {
      for(var line:lines(value,size,INNER)) {
        if(y-leading<M+20) newPage();
        text(line,M,y-size,size,color);y-=leading;
      }
      y-=12;
    }
    void image(MemoryBookOutputService.Photo photo,float x,float top,float width,float height) throws IOException {
      if(!images) return;
      var object=imageCache.get(photo.id());
      if(object==null) {object=PDImageXObject.createFromByteArray(document,photo.bytes(),photo.id());imageCache.put(photo.id(),object);}
      float scale=Math.min(width/object.getWidth(),height/object.getHeight());
      float dw=object.getWidth()*scale,dh=object.getHeight()*scale;
      canvas.drawImage(object,x+(width-dw)/2,top-height+(height-dh)/2,dw,dh);
    }
    void book() throws IOException {
      newPage();
      var theme=snapshot.detail().coverTheme();
      var background=switch(theme) {case "PAPER"->new Color(246,238,220);case "OCEAN"->new Color(229,239,242);default->new Color(234,241,228);};
      canvas.setNonStrokingColor(background);canvas.addRect(0,40,W,H-40);canvas.fill();
      text("把日子，装订成册",M,H-76,12,muted);
      y=H-124;paragraph(snapshot.detail().book().title(),snapshot.detail().book().title().length()>60?24:30,40,ink);
      var date=snapshot.detail().from()==null?"那些一起记得的事":snapshot.detail().from()+" 至 "+snapshot.detail().to();
      text(date,M,y-8,11,muted);
      var cover=snapshot.photos().stream().filter(p->p.id().equals(snapshot.detail().coverMediaId())).findFirst();
      if(cover.isPresent()) image(cover.get(),M,Math.min(y-35,470),INNER,255);
      text("之间  /  MEMORY BOOK",M,80,10,muted);
      if(!snapshot.detail().description().isBlank()||!snapshot.detail().participants().isEmpty()) {
        newPage();paragraph("写在前面",23,34,ink);
        if(!snapshot.detail().description().isBlank()) paragraph(snapshot.detail().description(),12,21,ink);
        if(!snapshot.detail().participants().isEmpty()) {
          y-=12;paragraph("一起留下这些片刻的人",14,24,muted);paragraph(String.join("、",snapshot.detail().participants()),12,21,ink);
        }
      }
      for(var entry:snapshot.detail().entries()) {
        newPage();
        if(!entry.chapter().isBlank()) paragraph(entry.chapter(),11,18,muted);
        paragraph(entry.title().isBlank()?"一段日常":entry.title(),22,32,ink);
        paragraph(entry.authorName()+" · "+(entry.occurredOn()==null?(entry.timeLabel().isBlank()?"未注明日期":entry.timeLabel()):entry.occurredOn()),10,18,muted);
        if(!entry.body().isBlank()) paragraph(entry.body(),12,21,ink);
        for(var media:entry.images()) {
          var photo=snapshot.photos().stream().filter(p->p.id().equals(media.id())).findFirst().orElseThrow();
          float height=Math.min(340,INNER*photo.height()/photo.width());
          if(y-height<M+30) newPage();
          image(photo,M,y,INNER,height);y-=height+20;
        }
      }
      if(snapshot.qr()!=null) {
        newPage();paragraph("把回忆继续留在圈子里",23,36,ink);
        paragraph("扫码打开这本回忆册的分享页。需要登录，并且仍是这个圈子的成员。",12,21,muted);
        if(images) { var qr=PDImageXObject.createFromByteArray(document,snapshot.qr(),"share-qr");canvas.drawImage(qr,(W-220)/2,y-250,220,220); }
      }
    }
    void photos(int perPage) throws IOException {
      int columns=perPage==4?2:1;float gap=14,width=(INNER-gap*(columns-1))/columns,height=perPage==4?310:650;
      for(int index=0;index<snapshot.photos().size();index++) {
        int cell=index%perPage;
        if(cell==0) {
          newPage();
          var title=lines(snapshot.detail().book().title(),12,INNER);text(title.getFirst()+(title.size()>1?"…":""),M,H-M,12,ink);
          text("A4 · 100% 实际尺寸打印 · 照片完整保留",M,H-M-20,9,muted);
        }
        var photo=snapshot.photos().get(index);float x=M+(cell%columns)*(width+gap),top=H-M-40-(cell/columns)*(height+26);
        canvas.setStrokingColor(new Color(210,218,207));canvas.setLineWidth(.4f);canvas.addRect(x,top-height,width,height);canvas.stroke();
        image(photo,x+5,top-5,width-10,height-10);
        text(String.format(Locale.ROOT,"%03d  ·  %d × %d px",index+1,photo.width(),photo.height()),x,top-height-14,8,muted);
      }
    }
    @Override public void close() throws IOException { finish();document.close(); }
  }
}
