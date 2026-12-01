package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;

@TableName("circle_footprint_route_stop")
public class CircleFootprintRouteStop {
  @TableId(type = IdType.AUTO) public Long id;
  public Long routeId;
  public Long footprintId;
  public Integer position;
}
