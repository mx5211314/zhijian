package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 用户账号与个人资料。 */
@TableName("app_user")
public class AppUser {

  @TableId(type = IdType.AUTO)
  /** 用户主键。 */
  public Long id;

  /** 唯一登录账号，统一保存为小写。 */
  public String username;
  /** BCrypt 密码散列，不保存明文密码。 */
  public String passwordHash;
  /** 朋友看到的昵称。 */
  public String displayName;
  /** 个人简介。 */
  public String bio;
  /** 文字头像的预设颜色。 */
  public String avatarColor;
  /** 当前私有照片头像。 */
  public String avatarMediaId;
  /** 仅账号安全模块可读的已验证邮箱，不进入共享用户投影。 */
  public String emailAddress;
  public LocalDateTime emailVerifiedAt;
  /** 私有个人空间封面，公开投影不返回。 */
  public String profileCoverMediaId;
  public Integer profileCoverPosition;
  /** 账号创建时间，UTC。 */
  public LocalDateTime createdAt;
  /** 认证版本，修改密码或退出全部登录后递增。 */
  public Long authVersion;
  /** 最近一次修改密码的 UTC 时间。 */
  public LocalDateTime passwordChangedAt;
}
