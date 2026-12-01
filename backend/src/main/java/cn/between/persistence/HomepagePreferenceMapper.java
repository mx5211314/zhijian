package cn.between.persistence;

import cn.between.domain.HomepagePreference;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

public interface HomepagePreferenceMapper extends BaseMapper<HomepagePreference> {
  default void saveOrUpdate(HomepagePreference row) {
    if (selectById(row.userId) == null) insert(row);
    else updateById(row);
  }
}
