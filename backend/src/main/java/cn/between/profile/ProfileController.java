package cn.between.profile;

import cn.between.auth.MemberPrincipal;
import cn.between.common.*;
import cn.between.common.Views.UserView;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Set;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/profile")
public class ProfileController {

  private final AppUserMapper users;
  private final cn.between.media.MediaService media;

  public ProfileController(
    AppUserMapper users,
    cn.between.media.MediaService media
  ) {
    this.users = users;
    this.media = media;
  }

  public record Avatar(@Size(min = 36, max = 36) String mediaId) {}

  public record Cover(
    @Size(min = 36, max = 36) String mediaId,
    @NotNull @Min(0) @Max(100) Integer position
  ) {}

  public record Update(
    @NotBlank(message = "昵称不能为空") @Size(max = 30) String displayName,
    @NotNull @Size(max = 200) String bio,
    @NotBlank String avatarColor,
    @Valid Avatar avatar,
    @Valid Cover cover
  ) {}

  @org.springframework.transaction.annotation.Transactional
  @PatchMapping
  public UserView update(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Update input
  ) {
    if (
      !Set.of("sage", "peach", "blue", "lavender", "sand").contains(
        input.avatarColor()
      )
    ) throw ApiException.bad("请选择有效的头像颜色");
    var current = users.lockById(p.id());
    if (current == null) throw ApiException.notFound();
    if (input.avatar() != null) media.setAvatar(
      p.id(),
      current.avatarMediaId,
      input.avatar().mediaId()
    );
    if (input.cover() != null) media.setProfileCover(
      p.id(),
      current.profileCoverMediaId,
      input.cover().mediaId()
    );
    // 资料编辑只更新展示字段，不能把并发修改后的密码或认证版本写回旧值。
    users.update(
      null,
      new UpdateWrapper<AppUser>()
        .eq("id", p.id())
        .set("display_name", input.displayName().strip())
        .set("bio", input.bio().strip())
        .set("avatar_color", input.avatarColor())
    );
    if (input.cover() != null) users.update(
      null,
      new UpdateWrapper<AppUser>()
        .eq("id", p.id())
        .set("profile_cover_position", input.cover().position())
    );
    return Views.user(users.selectById(p.id()), true);
  }
}
