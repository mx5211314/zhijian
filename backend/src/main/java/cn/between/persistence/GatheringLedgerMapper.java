package cn.between.persistence;

import cn.between.domain.GatheringLedger;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface GatheringLedgerMapper extends BaseMapper<GatheringLedger> {
  @Select("SELECT * FROM gathering_ledger WHERE id = #{id} FOR UPDATE")
  GatheringLedger lockById(Long id);
}
