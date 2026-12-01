package cn.between.persistence;

import cn.between.domain.SharedItemNotice;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SharedItemNoticeMapper extends BaseMapper<SharedItemNotice> {
  @Select("SELECT * FROM shared_item_notice WHERE id = #{id} FOR UPDATE")
  SharedItemNotice lockById(Long id);
}

