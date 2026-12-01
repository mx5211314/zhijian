package cn.between.persistence;

import cn.between.domain.SharedItemPhoto;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SharedItemPhotoMapper extends BaseMapper<SharedItemPhoto> {
  @Select("SELECT * FROM shared_item_photo WHERE id = #{id} FOR UPDATE")
  SharedItemPhoto lockById(String id);
}

