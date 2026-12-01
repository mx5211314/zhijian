package cn.between.filelibrary;

import cn.between.common.ApiException;
import java.io.*;
import java.nio.*;
import java.nio.charset.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public class LibraryFileValidator {

  public static final int MAX_BYTES = 8 * 1024 * 1024;
  private static final Map<String, String> TYPES = Map.ofEntries(
    Map.entry("pdf", "application/pdf"),
    Map.entry(
      "docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ),
    Map.entry(
      "xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ),
    Map.entry(
      "pptx",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ),
    Map.entry("odt", "application/vnd.oasis.opendocument.text"),
    Map.entry("ods", "application/vnd.oasis.opendocument.spreadsheet"),
    Map.entry("odp", "application/vnd.oasis.opendocument.presentation"),
    Map.entry("txt", "text/plain"),
    Map.entry("csv", "text/csv"),
    Map.entry("md", "text/markdown")
  );

  public record Checked(
    String filename,
    String contentType,
    byte[] bytes,
    String sha256
  ) {}

  public Checked check(MultipartFile file) throws IOException {
    if (
      file == null || file.isEmpty() || file.getSize() > MAX_BYTES
    ) throw ApiException.bad("请选择 8 MB 以内的 PDF、Office 文档或文本文件");
    String name = Objects.toString(file.getOriginalFilename(), "").strip();
    // 不将路径、控制字符或方向控制符带入下载响应。
    if (
      name.isBlank() ||
      name.length() > 180 ||
      name.indexOf('/') >= 0 ||
      name.indexOf('\\') >= 0 ||
      name
        .codePoints()
        .anyMatch(
          c ->
            Character.isISOControl(c) ||
            Character.getType(c) == Character.FORMAT
        )
    ) throw ApiException.bad("文件名无效，请使用 180 字以内的普通文件名");
    String ext = name
      .substring(name.lastIndexOf('.') + 1)
      .toLowerCase(Locale.ROOT);
    String type = TYPES.get(ext);
    if (type == null) throw ApiException.bad(
      "支持 PDF、DOCX、XLSX、PPTX、ODT、ODS、ODP、TXT、CSV 和 MD 文件"
    );
    byte[] data;
    try (var in = file.getInputStream()) {
      data = in.readNBytes(MAX_BYTES + 1);
    }
    if (data.length == 0 || data.length > MAX_BYTES) throw ApiException.bad(
      "文件不能为空或超过 8 MB"
    );
    if (ext.equals("pdf")) {
      var head = new String(
        data,
        0,
        Math.min(12, data.length),
        StandardCharsets.US_ASCII
      );
      var tail = new String(
        data,
        Math.max(0, data.length - 2048),
        Math.min(2048, data.length),
        StandardCharsets.US_ASCII
      );
      if (
        !head.matches("(?s)%PDF-[12][.][0-9].*") || !tail.contains("%%EOF")
      ) throw ApiException.bad("PDF 格式不完整或扩展名与内容不符");
    } else if (Set.of("txt", "csv", "md").contains(ext)) {
      try {
        var text = StandardCharsets.UTF_8.newDecoder()
          .onMalformedInput(CodingErrorAction.REPORT)
          .onUnmappableCharacter(CodingErrorAction.REPORT)
          .decode(ByteBuffer.wrap(data));
        if (
          text
            .codePoints()
            .anyMatch(
              c ->
                Character.isISOControl(c) && c != '\n' && c != '\r' && c != '\t'
            )
        ) throw ApiException.bad("文本文件包含二进制内容");
      } catch (CharacterCodingException e) {
        throw ApiException.bad("文本文件请使用 UTF-8 编码保存");
      }
    } else checkContainer(data, ext, type);
    return new Checked(name, type, data, sha256(data));
  }

  private void checkContainer(byte[] data, String ext, String type) {
    String required = switch (ext) {
      case "docx" -> "word/document.xml";
      case "xlsx" -> "xl/workbook.xml";
      case "pptx" -> "ppt/presentation.xml";
      default -> "content.xml";
    };
    var entries = new HashSet<String>();
    String mime = null;
    long expanded = 0;
    try (var zip = new ZipInputStream(new ByteArrayInputStream(data))) {
      ZipEntry entry;
      var buffer = new byte[8192];
      while ((entry = zip.getNextEntry()) != null) {
        String name = entry.getName(),
          lower = name.toLowerCase(Locale.ROOT);
        if (
          !entries.add(name) ||
          entries.size() > 2048 ||
          name.startsWith("/") ||
          name.contains("..") ||
          name.contains("\\") ||
          lower.contains("vbaproject") ||
          lower.contains("macros/")
        ) throw ApiException.bad("文档容器无效或包含宏");
        var small = new ByteArrayOutputStream();
        int n;
        while ((n = zip.read(buffer)) != -1) {
          expanded += n;
          if (expanded > 64L * 1024 * 1024) throw ApiException.bad(
            "文档解压后过大，请精简后上传"
          );
          if (name.equals("mimetype")) {
            if (small.size() + n > 200) throw ApiException.bad("文档类型无效");
            small.write(buffer, 0, n);
          }
        }
        if (name.equals("mimetype")) mime = small.toString(
          StandardCharsets.UTF_8
        );
      }
    } catch (IOException e) {
      throw ApiException.bad("文档损坏、加密或扩展名与内容不符");
    }
    boolean openDocument = Set.of("odt", "ods", "odp").contains(ext);
    if (
      !entries.contains(required) ||
      (openDocument
        ? !type.equals(mime)
        : !entries.contains("[Content_Types].xml"))
    ) throw ApiException.bad("文档扩展名与内容不符");
  }

  public static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(bytes)
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
