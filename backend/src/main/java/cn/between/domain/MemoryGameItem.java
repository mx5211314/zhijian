package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

@TableName("memory_game_item")
public class MemoryGameItem {
  @TableId(type = IdType.AUTO) public Long id;
  public Long gameId;
  public Integer position;
  public Long sourcePostId;
  public String mediaId;
  public String clue;
  public String target;
  public String answer;
  public String story;
  public Integer previewPercent;
}
