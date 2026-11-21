package cn.between.persistence;

import cn.between.domain.UserBlock;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.Select;

public interface UserBlockMapper extends BaseMapper<UserBlock> {
  @Select(
    "SELECT blocked_user_id FROM user_block WHERE user_id = #{userId} UNION SELECT user_id FROM user_block WHERE blocked_user_id = #{userId}"
  )
  List<Long> excludedUsers(Long userId);
}
