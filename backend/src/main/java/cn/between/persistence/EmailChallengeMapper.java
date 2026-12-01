package cn.between.persistence;

import cn.between.domain.EmailChallenge;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface EmailChallengeMapper extends BaseMapper<EmailChallenge> {
  @Select("SELECT * FROM account_email_challenge WHERE id = #{id} FOR UPDATE")
  EmailChallenge lockById(String id);
}
