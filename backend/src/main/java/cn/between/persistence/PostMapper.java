package cn.between.persistence;

import cn.between.domain.Post;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface PostMapper extends BaseMapper<Post> {
  @Select("SELECT * FROM post WHERE id = #{id} AND deleted = FALSE FOR UPDATE")
  Post lockById(Long id);
}
