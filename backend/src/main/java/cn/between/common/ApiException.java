package cn.between.common;

import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {

  public final HttpStatus status;
  public final String code;

  public ApiException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public static ApiException notFound() {
    return new ApiException(
      HttpStatus.NOT_FOUND,
      "NOT_FOUND",
      "内容不存在，或你没有访问权限"
    );
  }

  public static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
  }

  public static ApiException forbidden() {
    return new ApiException(
      HttpStatus.FORBIDDEN,
      "FORBIDDEN",
      "你没有进行此操作的权限"
    );
  }
}
