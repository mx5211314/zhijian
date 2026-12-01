package cn.between.common;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class ApiErrorHandler {

  /** 兼容既有 code/message 字段，给排查问题保留不含敏感信息的请求编号。 */
  public static Map<String, String> body(String code, String message) {
    return Map.of(
      "code",
      code,
      "message",
      message,
      "requestId",
      java.util.Objects.toString(org.slf4j.MDC.get("requestId"), "")
    );
  }

  private static final Logger log = LoggerFactory.getLogger(
    ApiErrorHandler.class
  );

  @ExceptionHandler(ApiException.class)
  ResponseEntity<?> domain(ApiException e) {
    var response = ResponseEntity.status(e.status);
    if (e.status == HttpStatus.TOO_MANY_REQUESTS) response.header(
      "Retry-After",
      "UPLOAD_BUSY".equals(e.code)
        ? "2"
        : "MAIL_CONFIGURATION_COOLDOWN".equals(e.code)
          ? "10"
          : "EMAIL_COOLDOWN".equals(e.code)
            ? "60"
            : "900"
    );
    return response.body(body(e.code, e.getMessage()));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<?> validation(MethodArgumentNotValidException e) {
    return ResponseEntity.badRequest().body(
      body(
        "INVALID_INPUT",
        e
          .getBindingResult()
          .getFieldErrors()
          .stream()
          .findFirst()
          .map(x -> x.getDefaultMessage())
          .orElse("请检查输入内容")
      )
    );
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<?> auth() {
    return ResponseEntity.status(401).body(
      body("INVALID_CREDENTIALS", "账号或密码不正确")
    );
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<?> forbidden() {
    return ResponseEntity.status(403).body(
      body("FORBIDDEN", "你没有进行此操作的权限")
    );
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<?> conflict() {
    return ResponseEntity.status(409).body(
      body("CONFLICT", "该信息已存在，或操作与当前状态冲突")
    );
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<?> large() {
    return ResponseEntity.status(413).body(
      body("FILE_TOO_LARGE", "每张图片不能超过 8 MB")
    );
  }

  @ExceptionHandler({
    HttpMessageNotReadableException.class,
    jakarta.validation.ConstraintViolationException.class,
    org.springframework.web.method.annotation.HandlerMethodValidationException.class,
    IllegalArgumentException.class,
    org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
  })
  ResponseEntity<?> malformed() {
    return ResponseEntity.badRequest().body(
      body("INVALID_INPUT", "请求格式不正确，请检查输入内容")
    );
  }

  @ExceptionHandler({
    org.springframework.web.servlet.resource.NoResourceFoundException.class,
    org.springframework.web.servlet.NoHandlerFoundException.class,
  })
  ResponseEntity<?> missingRoute() {
    return ResponseEntity.status(404).body(
      body("NOT_FOUND", "内容不存在，或你没有访问权限")
    );
  }

  @ExceptionHandler(
    org.springframework.web.HttpRequestMethodNotSupportedException.class
  )
  ResponseEntity<?> method() {
    return ResponseEntity.status(405).body(
      body("METHOD_NOT_ALLOWED", "该接口不支持此请求方式")
    );
  }

  @ExceptionHandler(
    org.springframework.web.HttpMediaTypeNotSupportedException.class
  )
  ResponseEntity<?> contentType() {
    return ResponseEntity.status(415).body(
      body("UNSUPPORTED_MEDIA_TYPE", "请求内容类型不受支持")
    );
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> other(Exception e) {
    log.error("请求处理失败", e);
    return ResponseEntity.status(500).body(
      body("INTERNAL_ERROR", "服务暂时出了点问题，请稍后重试")
    );
  }
}
