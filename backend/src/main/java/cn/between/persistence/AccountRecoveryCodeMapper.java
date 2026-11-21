package cn.between.persistence;

import cn.between.domain.AccountRecoveryCode;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface AccountRecoveryCodeMapper
  extends BaseMapper<AccountRecoveryCode>
{
  /** 行锁保证同一恢复码并发请求中只有一次能完成重设。 */
  @Select(
    "SELECT * FROM account_recovery_code WHERE user_id = #{userId} AND code_hash = #{hash} AND used_at IS NULL FOR UPDATE"
  )
  AccountRecoveryCode lockUnused(
    @Param("userId") Long userId,
    @Param("hash") String hash
  );
}
