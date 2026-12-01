package cn.between.persistence;

import cn.between.domain.Contribution;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface ContributionMapper extends BaseMapper<Contribution> {
  @Select("SELECT * FROM contribution WHERE id = #{id} AND deleted = FALSE FOR UPDATE")
  Contribution lockById(Long id);
}
