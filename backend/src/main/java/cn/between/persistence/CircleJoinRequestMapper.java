package cn.between.persistence;

import cn.between.domain.CircleJoinRequest;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface CircleJoinRequestMapper extends BaseMapper<CircleJoinRequest> {
  @Select("SELECT * FROM circle_join_request WHERE id = #{id} FOR UPDATE")
  CircleJoinRequest lockById(Long id);

  @Insert("INSERT INTO join_request_read(member_id,request_id,read_at) VALUES(#{memberId},#{requestId},#{readAt})")
  int markRead(@Param("memberId") Long memberId, @Param("requestId") Long requestId,
      @Param("readAt") LocalDateTime readAt);
}
