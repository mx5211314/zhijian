package cn.between.persistence;

import cn.between.domain.SharedItem;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SharedItemMapper extends BaseMapper<SharedItem> {
  @Select("SELECT * FROM shared_item WHERE id = #{id} FOR UPDATE")
  SharedItem lockById(Long id);
}

