package cn.between.preservation;

import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiErrorHandler;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** 安全过滤链鉴权之后执行，停用账号只保留明确的生命周期入口。 */
public class PreservationAccessFilter extends OncePerRequestFilter {
  private final PreservationRepository rows;
  private final ObjectMapper json;
  public PreservationAccessFilter(PreservationRepository rows,ObjectMapper json){this.rows=rows;this.json=json;}
  @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain) throws ServletException,IOException {
    var auth=SecurityContextHolder.getContext().getAuthentication();
    if(auth!=null&&auth.getPrincipal() instanceof MemberPrincipal user){
      var account=rows.ensure(user.id());var state=account.state();String path=request.getRequestURI().substring(request.getContextPath().length());
      if(state.equals("DELETED")) { denied(response,401,"ACCOUNT_DELETED","这个账号已永久删除");return; }
      if(!state.equals("ACTIVE")&&!allowed(path,request.getMethod())){
        denied(response,423,"ACCOUNT_PAUSED",state.equals("PAUSED")?"账号已暂时停用，请先到长期保存模式恢复使用":"账号正在等待永久删除，请到长期保存模式查看或取消申请");return;
      }
      if(state.equals("ACTIVE")&&account.lastActiveAt().isBefore(PreservationRepository.now().minusMinutes(30)))
        rows.touchActivity(user.id(),PreservationRepository.now());
    }
    chain.doFilter(request,response);
  }
  private boolean allowed(String path,String method){
    if(method.equals("GET")&&java.util.Set.of("/api/preservation/status","/api/preservation/settings").contains(path))return true;
    if(method.equals("POST")&&java.util.Set.of("/api/preservation/export","/api/preservation/resume","/api/preservation/deletion","/api/preservation/deletion/cancel").contains(path))return true;
    return java.util.Set.of("/api/auth/me","/api/auth/config","/api/auth/csrf","/api/auth/login","/api/auth/logout","/api/operations/status","/api/monitoring/resources").contains(path);
  }
  private void denied(HttpServletResponse response,int status,String code,String message)throws IOException{
    response.setStatus(status);response.setContentType("application/json;charset=UTF-8");json.writeValue(response.getOutputStream(),ApiErrorHandler.body(code,message));
  }
}
