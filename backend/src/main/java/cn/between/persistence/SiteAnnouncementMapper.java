package cn.between.persistence;

import cn.between.domain.SiteAnnouncement;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SiteAnnouncementMapper extends BaseMapper<SiteAnnouncement> {
  @Select("SELECT * FROM site_announcement WHERE id = #{id} FOR UPDATE")
  SiteAnnouncement lockById(Long id);
}
