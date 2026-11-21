package cn.between.persistence;

import java.time.LocalDate;
import org.apache.ibatis.annotations.*;

/** 日配额独立于图片元数据保留，删除图片不会重置当天上传次数。 */
public interface UploadDayUsageMapper {
  @Select(
    "SELECT COALESCE(MAX(image_count), 0) FROM upload_day_usage WHERE user_id = #{userId} AND usage_on = #{day}"
  )
  long count(@Param("userId") Long userId, @Param("day") LocalDate day);

  @Insert(
    "INSERT INTO upload_day_usage(user_id, usage_on, image_count, byte_count) VALUES(#{userId}, #{day}, 1, #{bytes}) ON DUPLICATE KEY UPDATE image_count = image_count + 1, byte_count = byte_count + #{bytes}"
  )
  int increment(
    @Param("userId") Long userId,
    @Param("day") LocalDate day,
    @Param("bytes") long bytes
  );
}
