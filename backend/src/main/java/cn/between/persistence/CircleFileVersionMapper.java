package cn.between.persistence;

import cn.between.domain.CircleFileVersion;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleFileVersionMapper extends BaseMapper<CircleFileVersion> {
  @Select(
    "SELECT COALESCE(SUM(v.file_size),0) FROM circle_file_version v JOIN circle_file f ON f.id=v.file_id WHERE f.circle_id=#{circleId}"
  )
  long circleBytes(Long circleId);
}
