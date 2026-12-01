package cn.between.persistence;

import cn.between.domain.CircleFile;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleFileMapper extends BaseMapper<CircleFile> {
  @Select("SELECT * FROM circle_file WHERE id=#{id} FOR UPDATE")
  CircleFile lockById(Long id);
}
