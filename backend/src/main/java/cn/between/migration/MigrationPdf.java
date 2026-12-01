package cn.between.migration;

import java.awt.image.BufferedImage;
import java.io.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.springframework.core.io.ClassPathResource;

/** 字体随应用分发；所有文字按实际字宽换行，照片按页内可用区域缩放。 */
final class MigrationPdf implements AutoCloseable {
  private final PDDocument doc=new PDDocument();private final PDType0Font font;
  private PDPageContentStream canvas;private float y;private int page;
  private MigrationPdf() throws IOException {
    try(var input=new ClassPathResource("fonts/NotoSansSC-Regular.ttf").getInputStream()) {font=PDType0Font.load(doc,input,true);}
    newPage();
  }
  private void newPage() throws IOException {
    if(canvas!=null) canvas.close();var sheet=new PDPage(PDRectangle.A4);doc.addPage(sheet);canvas=new PDPageContentStream(doc,sheet);
    y=790;page++;canvas.setNonStrokingColor(0.35f,0.42f,0.38f);line("之间 · 个人记录    /    "+page,9,36);y-=24;
  }
  private void line(String text,float size,float x) throws IOException {
    canvas.beginText();canvas.setFont(font,size);canvas.newLineAtOffset(x,y);canvas.showText(text);canvas.endText();
  }
  private String printable(String value) {
    var out=new StringBuilder();value.codePoints().forEach(cp->{
      if(cp=='\n') out.append('\n');else if(cp=='\t') out.append("    ");else if(!Character.isISOControl(cp)) {
        String ch=new String(Character.toChars(cp));try {font.encode(ch);out.append(ch);} catch(Exception e) {out.append('□');}
      }
    });return out.toString();
  }
  private void text(String value,float size) throws IOException {
    for(var paragraph:printable(value==null?"":value).split("\n",-1)) {
      var row=new StringBuilder();float width=0;
      for(int cp:paragraph.codePoints().toArray()) {
        String ch=new String(Character.toChars(cp));float w=font.getStringWidth(ch)*size/1000;
        if(width+w>515&&!row.isEmpty()) {drawRow(row.toString(),size);row.setLength(0);width=0;}
        row.append(ch);width+=w;
      }drawRow(row.toString(),size);
    }
  }
  private void drawRow(String value,float size) throws IOException {
    if(y-size*1.7f<48) newPage();canvas.setNonStrokingColor(0.12f,0.22f,0.18f);line(value,size,40);y-=size*1.7f;
  }
  private void photo(byte[] bytes) throws IOException {
    BufferedImage image=ImageIO.read(new ByteArrayInputStream(bytes));if(image==null) throw new IOException("无法读取归档照片");
    try {
      float scale=Math.min(515f/image.getWidth(),300f/image.getHeight());float w=image.getWidth()*scale,h=image.getHeight()*scale;
      if(y-h<48) newPage();canvas.drawImage(LosslessFactory.createFromImage(doc,image),40,y-h,w,h);y-=h+14;
    }finally {image.flush();}
  }
  static byte[] render(MigrationExportService.Archive archive,Map<String,byte[]> files) throws IOException {
    try(var pdf=new MigrationPdf()) {
      pdf.text("我的记录",22);pdf.text("数量核对："+archive.counts().records()+" 条记录 / "+archive.counts().photos()+" 张照片",11);
      pdf.text("导出日期："+archive.exportedAt().toLocalDate(),10);pdf.y-=12;
      for(var record:archive.records()) {
        if(pdf.y<190) pdf.newPage();
        pdf.text(record.title().isBlank()?"一段日常":record.title(),16);
        pdf.text(record.occurredOn()==null?"未注明日期":record.occurredOn().toString(),10);
        if(!record.location().isBlank()) pdf.text(record.location(),10);
        pdf.text(record.body(),11);pdf.y-=8;
        for(var image:record.images()) {pdf.photo(files.get(image.path()));if(image.caption()!=null&&!image.caption().isBlank()) pdf.text(image.caption(),9);}
        pdf.y-=20;
      }
      pdf.canvas.close();pdf.canvas=null;var bytes=new ByteArrayOutputStream();pdf.doc.save(bytes);return bytes.toByteArray();
    }
  }
  @Override public void close() throws IOException {if(canvas!=null) canvas.close();doc.close();}
}
