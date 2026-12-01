package cn.between.monitoring;

import jakarta.servlet.http.*;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.servlet.*;
import org.springframework.web.servlet.config.annotation.*;
import org.springframework.web.util.WebUtils;

/** 已解析的物品照片请求共用上传分母，不把纯资料修改当成图片上传。 */
@Component
public class MonitoringUploadObserver
  implements HandlerInterceptor, WebMvcConfigurer
{

  static final String ATTRIBUTE = "monitoring.image-upload";

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry
      .addInterceptor(this)
      .addPathPatterns(
        "/api/circles/*/shared-items/**",
        "/api/circles/*/shared-items"
      )
      .order(Ordered.HIGHEST_PRECEDENCE);
  }

  @Override
  public boolean preHandle(
    HttpServletRequest request,
    HttpServletResponse response,
    Object handler
  ) {
    var multipart = WebUtils.getNativeRequest(
      request,
      MultipartHttpServletRequest.class
    );
    if (
      multipart != null && !multipart.getFiles("photos").isEmpty()
    ) request.setAttribute(ATTRIBUTE, true);
    return true;
  }
}
