package cn.between.persistence;

import cn.between.domain.SharedItemLoan;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface SharedItemLoanMapper extends BaseMapper<SharedItemLoan> {
  @Select("SELECT * FROM shared_item_loan WHERE id = #{id} FOR UPDATE")
  SharedItemLoan lockById(Long id);
}

