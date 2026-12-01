package cn.between.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Locale;
import org.springframework.web.context.request.*;

/** 只保留有限的辅助设备信息，不把原始请求头或完整 IP 写入数据库。 */
final class DeviceRequestInfo {
  private DeviceRequestInfo() {}

  static HttpServletRequest currentRequest() {
    var attributes = RequestContextHolder.getRequestAttributes();
    return attributes instanceof ServletRequestAttributes servlet ? servlet.getRequest() : null;
  }

  static String name(HttpServletRequest request) {
    String raw = request == null ? null : request.getHeader("User-Agent");
    String agent = raw == null ? "" : raw.substring(0, Math.min(1024, raw.length())).toLowerCase(Locale.ROOT);
    String system = agent.contains("android") ? "Android"
      : agent.contains("iphone") ? "iPhone"
      : agent.contains("ipad") || agent.contains("macintosh") && agent.contains("mobile") ? "iPad"
      : agent.contains("windows") ? "Windows"
      : agent.contains("mac") ? "macOS"
      : agent.contains("linux") ? "Linux" : "未知系统";
    String browser = agent.contains("micromessenger") ? "微信浏览器"
      : agent.contains("edg/") || agent.contains("edga/") || agent.contains("edgios/") ? "Edge"
      : agent.contains("opr/") ? "Opera"
      : agent.contains("firefox") || agent.contains("fxios") ? "Firefox"
      : agent.contains("chrome") || agent.contains("crios") ? "Chrome"
      : agent.contains("safari") ? "Safari" : "浏览器";
    return system + " · " + browser;
  }

  static String address(HttpServletRequest request) {
    String address = request == null ? null : request.getRemoteAddr();
    if (address == null || address.isBlank()) return "未知网络";
    if (address.equals("127.0.0.1") || address.equals("::1") || address.equals("0:0:0:0:0:0:0:1")) return "本机／代理网络";
    if (address.matches("[0-9]{1,3}(?:[.][0-9]{1,3}){3}")) {
      String[] parts = address.split("[.]");
      return parts[0] + "." + parts[1] + ".*.*";
    }
    if (address.matches("[0-9a-fA-F:]+") && address.contains(":")) {
      String[] parts = address.split(":", -1);
      return parts[0] + ":" + parts[1] + ":*:*";
    }
    return "未知网络";
  }
}
