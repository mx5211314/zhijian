package cn.between.persistence;

import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface RecentSearchMapper {
  @Select("SELECT keyword FROM personal_recent_search WHERE user_id = #{userId} ORDER BY id DESC LIMIT 10")
  List<String> recent(@Param("userId") Long userId);

  @Insert("INSERT INTO personal_recent_search(user_id, keyword) VALUES(#{userId}, #{keyword})")
  int insert(@Param("userId") Long userId, @Param("keyword") String keyword);

  @Delete("DELETE FROM personal_recent_search WHERE user_id = #{userId} AND keyword = #{keyword}")
  int forget(@Param("userId") Long userId, @Param("keyword") String keyword);

  @Delete("DELETE FROM personal_recent_search WHERE user_id = #{userId}")
  int clear(@Param("userId") Long userId);

  @Delete("DELETE FROM personal_recent_search WHERE user_id = #{userId} AND id NOT IN (SELECT id FROM (SELECT id FROM personal_recent_search WHERE user_id = #{userId} ORDER BY id DESC LIMIT 10) retained)")
  int trim(@Param("userId") Long userId);
}
