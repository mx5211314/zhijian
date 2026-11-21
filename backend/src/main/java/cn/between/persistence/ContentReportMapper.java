package cn.between.persistence;

import cn.between.domain.ContentReport;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface ContentReportMapper extends BaseMapper<ContentReport> {
  @Select("SELECT * FROM content_report WHERE id = #{id} FOR UPDATE")
  ContentReport lockById(Long id);

  /** 公开来源独立授权；私密来源仍要求成员权限，过滤在分页前执行。 */
  @Select({
    "<script>",
    "SELECT r.* FROM content_report r",
    "LEFT JOIN post p ON p.id = r.post_id",
    "WHERE r.status = 'PENDING' AND r.reporter_id &lt;&gt; #{userId} AND r.target_author_id &lt;&gt; #{userId}",
    "AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = r.target_author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = r.target_author_id))",
    "AND (r.public_token IS NOT NULL OR (EXISTS (SELECT 1 FROM circle_member m WHERE m.circle_id = r.circle_id AND m.user_id = #{userId}) AND (p.id IS NULL OR (p.visibility = 'CIRCLE' AND p.circle_id = r.circle_id AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = p.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = p.author_id))))))",
    "<if test='cursor != null'>AND r.id &lt; #{cursor}</if>",
    "ORDER BY r.id DESC LIMIT 21",
    "</script>",
  })
  List<ContentReport> queue(
    @Param("userId") Long userId,
    @Param("cursor") Long cursor
  );
}
