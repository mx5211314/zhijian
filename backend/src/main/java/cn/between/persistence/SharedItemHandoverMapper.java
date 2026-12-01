package cn.between.persistence;

import cn.between.domain.SharedItemHandover;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SharedItemHandoverMapper extends BaseMapper<SharedItemHandover> {
  @Select("SELECT * FROM shared_item_handover WHERE id = #{id} FOR UPDATE")
  SharedItemHandover lockById(Long id);
}

