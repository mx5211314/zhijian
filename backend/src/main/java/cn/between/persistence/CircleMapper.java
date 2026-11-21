package cn.between.persistence;

import cn.between.domain.Circle;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

public interface CircleMapper extends BaseMapper<Circle> {
  /** 串行化圈主转让、角色修改、归档和成员变动，避免圈主与角色不一致。 */
  @org.apache.ibatis.annotations.Select(
    "SELECT * FROM circle WHERE id = #{id} FOR UPDATE"
  )
  Circle lockById(Long id);
}
