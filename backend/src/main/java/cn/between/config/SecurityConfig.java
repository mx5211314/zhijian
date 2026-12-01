package cn.between.config;

import cn.between.auth.MemberPrincipal;
import cn.between.auth.DeviceSessionService;
import cn.between.auth.SessionVersionFilter;
import cn.between.common.ApiErrorHandler;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.web.servlet.ServletListenerRegistrationBean;
import org.springframework.context.annotation.*;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.*;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.*;
import org.springframework.security.web.csrf.*;
import org.springframework.web.util.HttpSessionMutexListener;

@Configuration
public class SecurityConfig {

  @Bean
  ServletListenerRegistrationBean<HttpSessionMutexListener> sessionMutexListener() {
    return new ServletListenerRegistrationBean<>(new HttpSessionMutexListener());
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  UserDetailsService users(AppUserMapper users) {
    return username -> {
      var u = users.selectOne(
        new QueryWrapper<AppUser>().eq(
          "username",
          username.toLowerCase(java.util.Locale.ROOT)
        )
      );
      if (u == null) throw new UsernameNotFoundException("账号不存在");
      return new MemberPrincipal(
        u.id,
        u.username,
        u.passwordHash,
        u.authVersion
      );
    };
  }

  @Bean
  AuthenticationManager authenticationManager(
    UserDetailsService users,
    PasswordEncoder encoder
  ) {
    var provider = new DaoAuthenticationProvider(users);
    provider.setPasswordEncoder(encoder);
    return new ProviderManager(provider);
  }

  @Bean
  SecurityContextRepository contextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  CsrfTokenRepository csrfRepository() {
    return new HttpSessionCsrfTokenRepository();
  }

  @Bean
  SecurityFilterChain filterChain(
    HttpSecurity http,
    SecurityContextRepository context,
    CsrfTokenRepository csrf,
    AppUserMapper users,
    ObjectMapper json,
    DeviceSessionService devices,
    cn.between.preservation.PreservationRepository preservation
  ) throws Exception {
    return http
      .addFilterAfter(
        new SessionVersionFilter(users, json, devices),
        org.springframework.security.web.context.SecurityContextHolderFilter.class
      )
      .addFilterAfter(new cn.between.preservation.PreservationAccessFilter(preservation, json), SessionVersionFilter.class)
      .csrf(c ->
        c
          .csrfTokenRepository(csrf)
          .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
      )
      .securityContext(s -> s.securityContextRepository(context))
      .authorizeHttpRequests(a ->
        a
          .requestMatchers(
            "/api/auth/csrf",
            "/api/auth/config",
            "/api/operations/status",
            "/api/monitoring/resources",
            "/api/auth/login",
            "/api/auth/mfa/verify",
            "/api/auth/passkeys/login/options",
            "/api/auth/passkeys/login/finish",
            "/api/auth/register",
            "/api/auth/recover",
            "/api/auth/email-recovery/config",
            "/api/auth/email-recovery/code",
            "/api/auth/email-recovery/reset",
            "/error"
          )
          .permitAll()
          .requestMatchers(HttpMethod.GET, "/api/help", "/api/help/*")
          .permitAll()
          .requestMatchers(HttpMethod.GET, "/api/invitations/*")
          .permitAll()
          .requestMatchers(
            HttpMethod.GET,
            "/api/health/live",
            "/api/health/ready"
          )
          .permitAll()
          .requestMatchers(
            HttpMethod.GET,
            "/api/public/posts/*",
            "/api/public/posts/*/media/*"
          )
          .permitAll()
          .requestMatchers("/api/**")
          .authenticated()
          .anyRequest()
          .denyAll()
      )
      .exceptionHandling(e ->
        e
          .authenticationEntryPoint((req, res, ex) -> {
            res.setStatus(401);
            res.setContentType("application/json;charset=UTF-8");
            json.writeValue(
              res.getOutputStream(),
              ApiErrorHandler.body("UNAUTHENTICATED", "请先登录")
            );
          })
          .accessDeniedHandler((req, res, ex) -> {
            res.setStatus(403);
            res.setContentType("application/json;charset=UTF-8");
            json.writeValue(
              res.getOutputStream(),
              ApiErrorHandler.body("FORBIDDEN", "请求被拒绝，请刷新页面后重试")
            );
          })
      )
      .requestCache(c -> c.disable())
      .formLogin(c -> c.disable())
      .httpBasic(c -> c.disable())
      .logout(l ->
        l
          .logoutUrl("/api/auth/logout")
          .addLogoutHandler((req, res, auth) -> devices.logout(req))
          .invalidateHttpSession(true)
          .deleteCookies("JSESSIONID")
          .logoutSuccessHandler((req, res, a) -> res.setStatus(204))
      )
      .headers(h ->
        h.referrerPolicy(r ->
          r.policy(
            org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN
          )
        )
      )
      .build();
  }
}
