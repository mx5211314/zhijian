package cn.between.persistence;

import cn.between.domain.RelationshipArchive;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface RelationshipArchiveMapper extends BaseMapper<RelationshipArchive> {
  @Select("SELECT * FROM relationship_archive WHERE id = #{id} AND owner_id = #{ownerId} FOR UPDATE")
  RelationshipArchive lockOwned(Long id, Long ownerId);
}
