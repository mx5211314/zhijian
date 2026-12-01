package cn.between.auth;

import cn.between.common.ApiException;
import org.springframework.http.HttpStatus;

/** 仅验证码失败次数允许提交；密码和账号写入失败仍正常回滚。 */
public class EmailCodeRejected extends ApiException {

  public EmailCodeRejected() {
    super(
      HttpStatus.BAD_REQUEST,
      "EMAIL_CODE_INVALID",
      "验证码不正确、已过期或已使用，请重新申请后再试"
    );
  }
}
