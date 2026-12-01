package cn.between.persistence;

import cn.between.domain.SiteFeedback;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SiteFeedbackMapper extends BaseMapper<SiteFeedback> {
  @Select("SELECT id, user_id, category, description, page_path, browser_info, error_code, request_id, status, created_at, updated_at FROM site_feedback WHERE id = #{id} FOR UPDATE")
  SiteFeedback lockById(Long id);

  @Select("SELECT screenshot_bytes FROM site_feedback WHERE id = #{id}")
  SiteFeedback selectScreenshot(Long id);

  @Select("SELECT CASE WHEN screenshot_bytes IS NULL THEN FALSE ELSE TRUE END FROM site_feedback WHERE id = #{id}")
  boolean hasScreenshot(Long id);
}
