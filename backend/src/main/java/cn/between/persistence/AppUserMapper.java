package cn.between.persistence;

import cn.between.domain.AppUser;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface AppUserMapper extends BaseMapper<AppUser> {
  /** 串行化同账号的举报限流与屏蔽名单上限检查。 */
  @Select("SELECT * FROM app_user WHERE id = #{id} FOR UPDATE")
  AppUser lockById(Long id);
}
