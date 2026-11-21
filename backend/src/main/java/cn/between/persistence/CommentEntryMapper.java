package cn.between.persistence;

import cn.between.domain.CommentEntry;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CommentEntryMapper extends BaseMapper<CommentEntry> {
  @Select("SELECT * FROM comment_entry WHERE id = #{id} FOR UPDATE")
  CommentEntry lockById(Long id);
}
