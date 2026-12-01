package cn.between.persistence;

import cn.between.domain.CircleInvite;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

public interface CircleInviteMapper extends BaseMapper<CircleInvite> {
  @org.apache.ibatis.annotations.Select("SELECT * FROM circle_invite WHERE id = #{id} FOR UPDATE")
  CircleInvite lockById(Long id);
  @org.apache.ibatis.annotations.Select(
    "SELECT * FROM circle_invite WHERE token_hash = #{hash} FOR UPDATE"
  )
  CircleInvite lockByHash(String hash);
}
