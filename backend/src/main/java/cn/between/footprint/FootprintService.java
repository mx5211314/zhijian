package cn.between.footprint;

import static cn.between.footprint.FootprintContracts.*;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class FootprintService {
  private final CircleFootprintMapper footprints;
  private final CircleFootprintRouteMapper routes;
  private final CircleFootprintRouteStopMapper stops;
  private final PostMapper posts;
  private final CircleActivityMapper activities;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final ObjectMapper json;

  public FootprintService(CircleFootprintMapper footprints, CircleFootprintRouteMapper routes,
      CircleFootprintRouteStopMapper stops, PostMapper posts, CircleActivityMapper activities,
      AccessPolicy access, BlockPolicy blocks, ObjectMapper json) {
    this.footprints=footprints; this.routes=routes; this.stops=stops; this.posts=posts;
    this.activities=activities; this.access=access; this.blocks=blocks; this.json=json;
  }

  /** 关联内容的权限进入查询，统计、地图和路线均复用这一个集合。 */
  private QueryWrapper<CircleFootprint> readable(Long circleId, Long userId) {
    var excluded=blocks.excludedSql(userId);
    return new QueryWrapper<CircleFootprint>().eq("circle_id",circleId).notInSql("creator_id",excluded)
      .apply("(post_id IS NULL OR EXISTS (SELECT 1 FROM post p WHERE p.id=circle_footprint.post_id AND p.circle_id=circle_footprint.circle_id AND p.visibility='CIRCLE' AND p.deleted=FALSE AND p.moderation_hidden=FALSE AND p.author_id NOT IN ("+excluded+")))")
      .apply("(activity_id IS NULL OR EXISTS (SELECT 1 FROM circle_activity a WHERE a.id=circle_footprint.activity_id AND a.circle_id=circle_footprint.circle_id AND a.creator_id NOT IN ("+excluded+")))");
  }

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public FootprintPage list(Long circleId,Long userId) {
    var circle=access.requireCircle(circleId,userId);
    var rows=footprints.selectList(readable(circleId,userId).orderByDesc("occurred_on","id"));
    return new FootprintPage(views(rows,circle,userId),500);
  }

  private List<FootprintView> views(List<CircleFootprint> rows,Circle circle,Long userId) {
    var postIds=rows.stream().map(r->r.postId).filter(Objects::nonNull).distinct().toList();
    var activityIds=rows.stream().map(r->r.activityId).filter(Objects::nonNull).distinct().toList();
    Map<Long,Post> pm=postIds.isEmpty()?Map.of():posts.selectByIds(postIds).stream().collect(Collectors.toMap(p->p.id,Function.identity()));
    Map<Long,CircleActivity> am=activityIds.isEmpty()?Map.of():activities.selectByIds(activityIds).stream().collect(Collectors.toMap(a->a.id,Function.identity()));
    boolean manager=access.isManager(circle.id,userId);
    return rows.stream().map(r->new FootprintView(r.id,r.circleId,r.creatorId,r.title,r.story,r.label,r.precisionLevel,
      r.latitude,r.longitude,r.occurredOn,r.postId==null?null:postReference(pm.get(r.postId)),
      r.activityId==null?null:activityReference(am.get(r.activityId)),r.revision,
      "ACTIVE".equals(circle.status) && (r.creatorId.equals(userId)||manager))).toList();
  }

  private Reference postReference(Post p) {
    return p==null?null:new Reference(p.id,p.title.isBlank()?p.body.substring(0,Math.min(60,p.body.length())):p.title,"post");
  }
  private Reference activityReference(CircleActivity a) {return a==null?null:new Reference(a.id,a.title,"activity");}
  private FootprintView view(CircleFootprint row,Circle circle,Long userId) {return views(List.of(row),circle,userId).getFirst();}

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public ReferencePage references(Long circleId,Long userId,String kind,String search,Long cursor) {
    access.requireCircle(circleId,userId);
    if(cursor!=null && cursor<1) throw ApiException.bad("分页位置无效");
    if(search!=null && search.length()>100) throw ApiException.bad("搜索词最多 100 字");
    var pattern="%"+(search==null?"":search.strip().replace("!","!!").replace("%","!%").replace("_","!_"))+"%";
    List<Reference> all;
    if("post".equals(kind)) {
      var q=new QueryWrapper<Post>().eq("circle_id",circleId).eq("visibility","CIRCLE").eq("moderation_hidden",false)
        .notInSql("author_id",blocks.excludedSql(userId)).apply("(title LIKE {0} ESCAPE '!' OR body LIKE {0} ESCAPE '!')",pattern);
      if(cursor!=null) q.lt("id",cursor);
      all=posts.selectList(q.orderByDesc("id").last("LIMIT 21")).stream().map(this::postReference).toList();
    } else if("activity".equals(kind)) {
      var q=new QueryWrapper<CircleActivity>().eq("circle_id",circleId).notInSql("creator_id",blocks.excludedSql(userId))
        .apply("title LIKE {0} ESCAPE '!'",pattern);
      if(cursor!=null) q.lt("id",cursor);
      all=activities.selectList(q.orderByDesc("id").last("LIMIT 21")).stream().map(this::activityReference).toList();
    } else throw ApiException.bad("请选择记录或活动");
    var page=all.subList(0,Math.min(all.size(),20));
    return new ReferencePage(page,all.size()>20?page.getLast().id():null);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public FootprintView create(Long circleId,Long userId,Create input) {
    var circle=access.requireActive(circleId,userId); var content=normalize(input.content());
    validateLinks(circleId,userId,content); var hash=fingerprint(content); key(input.requestKey());
    var old=footprints.selectOne(new QueryWrapper<CircleFootprint>().eq("circle_id",circleId).eq("creator_id",userId).eq("request_key",input.requestKey()));
    if(old!=null) {sameRequest(old.requestHash,hash); return view(require(circleId,old.id,userId,false),circle,userId);}
    if(footprints.selectCount(new QueryWrapper<CircleFootprint>().eq("circle_id",circleId))>=500) throw ApiException.bad("每个圈子最多保存 500 次足迹");
    var row=new CircleFootprint(); row.circleId=circleId; row.creatorId=userId; row.revision=0L;
    row.requestKey=input.requestKey(); row.requestHash=hash; row.createdAt=now(); fill(row,content);
    footprints.insert(row); return view(row,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public FootprintView edit(Long circleId,Long id,Long userId,Edit input) {
    var circle=access.requireActive(circleId,userId); var row=require(circleId,id,userId,true);
    manage(circleId,row.creatorId,userId,row.revision,input.revision()); var content=normalize(input.content());
    validateLinks(circleId,userId,content); fill(row,content); row.revision++; footprints.updateById(row);
    return view(row,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void delete(Long circleId,Long id,Long userId,Long revision) {
    access.requireActive(circleId,userId); var row=require(circleId,id,userId,true);
    manage(circleId,row.creatorId,userId,row.revision,revision);
    var linked=stops.selectList(new QueryWrapper<CircleFootprintRouteStop>().eq("footprint_id",id));
    for(var stop:linked) routes.deleteById(stop.routeId);
    footprints.deleteById(id);
  }

  private CircleFootprint require(Long circleId,Long id,Long userId,boolean lock) {
    if(lock) footprints.lockById(id);
    var row=footprints.selectOne(readable(circleId,userId).eq("id",id));
    if(row==null) throw ApiException.notFound(); return row;
  }

  private Content normalize(Content c) {
    if(c==null) throw ApiException.bad("请填写足迹内容");
    text(c.title(),100,"足迹标题",true); text(c.story(),2000,"故事",false); text(c.label(),120,"地点名称",true);
    if(c.precision()==null || !Set.of("CITY","AREA","PLACE").contains(c.precision())) throw ApiException.bad("地点精度无效");
    coordinate(c.latitude(),90); coordinate(c.longitude(),180);
    if(c.occurredOn()!=null && (c.occurredOn().getYear()<1000 || c.occurredOn().getYear()>2100 || c.occurredOn().isAfter(LocalDate.now(ZoneId.of("Asia/Shanghai")))))
      throw ApiException.bad("足迹日期应在 1000 年至今天之间");
    int scale=switch(c.precision()) {case "CITY"->0;case "AREA"->1;default->5;};
    return new Content(c.title().strip(),c.story().strip(),c.label().strip(),c.precision(),
      c.latitude().setScale(scale,RoundingMode.HALF_UP),c.longitude().setScale(scale,RoundingMode.HALF_UP),c.occurredOn(),c.postId(),c.activityId());
  }
  private void coordinate(BigDecimal n,int max) {
    if(n==null || n.abs().compareTo(BigDecimal.valueOf(max))>0) throw ApiException.bad("请填写有效的经纬度");
  }
  private void text(String value,int max,String name,boolean required) {
    if(value==null || value.length()>max || (required && value.isBlank())) throw ApiException.bad(name+"不能为空且最多 "+max+" 字");
  }
  private void validateLinks(Long circleId,Long userId,Content c) {
    if(c.postId()!=null) {
      var p=access.requirePost(c.postId(),userId);
      if(!"CIRCLE".equals(p.visibility)||!circleId.equals(p.circleId)) throw ApiException.notFound();
    }
    if(c.activityId()!=null) {
      var a=activities.selectById(c.activityId());
      if(a==null || !circleId.equals(a.circleId) || !blocks.visible(userId,a.creatorId)) throw ApiException.notFound();
    }
  }
  private void fill(CircleFootprint r,Content c) {
    r.title=c.title(); r.story=c.story(); r.label=c.label(); r.precisionLevel=c.precision();
    r.latitude=c.latitude(); r.longitude=c.longitude(); r.occurredOn=c.occurredOn();
    r.postId=c.postId(); r.activityId=c.activityId(); r.updatedAt=now();
  }

  @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
  public List<RouteView> routes(Long circleId,Long userId) {
    var circle=access.requireCircle(circleId,userId);
    var visible=views(footprints.selectList(readable(circleId,userId)),circle,userId).stream().collect(Collectors.toMap(FootprintView::id,Function.identity()));
    var rows=routes.selectList(new QueryWrapper<CircleFootprintRoute>().eq("circle_id",circleId).notInSql("creator_id",blocks.excludedSql(userId)).orderByDesc("id"));
    if(rows.isEmpty()) return List.of();
    var grouped=stops.selectList(new QueryWrapper<CircleFootprintRouteStop>().in("route_id",rows.stream().map(r->r.id).toList()).orderByAsc("position"))
      .stream().collect(Collectors.groupingBy(s->s.routeId));
    List<RouteView> result=new ArrayList<>();
    for(var row:rows) {
      var ordered=grouped.getOrDefault(row.id,List.of());
      if(ordered.size()<2 || ordered.stream().anyMatch(s->!visible.containsKey(s.footprintId))) continue;
      result.add(routeView(row,ordered.stream().map(s->visible.get(s.footprintId)).toList(),circle,userId));
    }
    return result;
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public RouteView createRoute(Long circleId,Long userId,CreateRoute input) {
    var circle=access.requireActive(circleId,userId); var content=routeContent(input.content());
    var selected=selected(circleId,userId,content.footprintIds(),circle); key(input.requestKey()); var hash=fingerprint(content);
    var old=routes.selectOne(new QueryWrapper<CircleFootprintRoute>().eq("circle_id",circleId).eq("creator_id",userId).eq("request_key",input.requestKey()));
    if(old!=null) {
      sameRequest(old.requestHash,hash); return visibleRoute(circleId,old.id,userId);
    }
    if(routes.selectCount(new QueryWrapper<CircleFootprintRoute>().eq("circle_id",circleId))>=100) throw ApiException.bad("每个圈子最多保存 100 条路线");
    var row=new CircleFootprintRoute(); row.circleId=circleId; row.creatorId=userId; row.title=content.title();
    row.description=content.description(); row.revision=0L; row.requestKey=input.requestKey(); row.requestHash=hash;
    row.createdAt=now(); row.updatedAt=row.createdAt; routes.insert(row); saveStops(row.id,content.footprintIds());
    return routeView(row,selected,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public RouteView editRoute(Long circleId,Long id,Long userId,EditRoute input) {
    var circle=access.requireActive(circleId,userId); var row=requireRoute(circleId,id,userId);
    manage(circleId,row.creatorId,userId,row.revision,input.revision()); var content=routeContent(input.content());
    var selected=selected(circleId,userId,content.footprintIds(),circle);
    row.title=content.title(); row.description=content.description(); row.revision++; row.updatedAt=now(); routes.updateById(row);
    stops.delete(new QueryWrapper<CircleFootprintRouteStop>().eq("route_id",id)); saveStops(id,content.footprintIds());
    return routeView(row,selected,circle,userId);
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void deleteRoute(Long circleId,Long id,Long userId,Long revision) {
    access.requireActive(circleId,userId); var row=requireRoute(circleId,id,userId);
    manage(circleId,row.creatorId,userId,row.revision,revision); routes.deleteById(id);
  }
  private CircleFootprintRoute requireRoute(Long circleId,Long id,Long userId) {
    var row=routes.lockById(id);
    if(row==null || !circleId.equals(row.circleId)) throw ApiException.notFound();
    visibleRoute(circleId,id,userId); return row;
  }
  private RouteView visibleRoute(Long circleId,Long id,Long userId) {
    return routes(circleId,userId).stream().filter(r->r.id().equals(id)).findFirst().orElseThrow(ApiException::notFound);
  }
  private RouteContent routeContent(RouteContent c) {
    if(c==null) throw ApiException.bad("请填写路线");
    text(c.title(),100,"路线名称",true); text(c.description(),2000,"路线说明",false);
    if(c.footprintIds()==null || c.footprintIds().size()<2 || c.footprintIds().size()>50 ||
        c.footprintIds().stream().anyMatch(id->id==null||id<1) || new HashSet<>(c.footprintIds()).size()!=c.footprintIds().size())
      throw ApiException.bad("请选择 2–50 次不重复的足迹");
    return new RouteContent(c.title().strip(),c.description().strip(),List.copyOf(c.footprintIds()));
  }
  private List<FootprintView> selected(Long circleId,Long userId,List<Long> ids,Circle circle) {
    var rows=footprints.selectList(readable(circleId,userId).in("id",ids));
    if(rows.size()!=ids.size()) throw ApiException.notFound();
    var map=views(rows,circle,userId).stream().collect(Collectors.toMap(FootprintView::id,Function.identity()));
    return ids.stream().map(map::get).toList();
  }
  private void saveStops(Long routeId,List<Long> ids) {
    for(int i=0;i<ids.size();i++) {
      var row=new CircleFootprintRouteStop(); row.routeId=routeId; row.footprintId=ids.get(i); row.position=i; stops.insert(row);
    }
  }
  private RouteView routeView(CircleFootprintRoute r,List<FootprintView> ordered,Circle circle,Long userId) {
    return new RouteView(r.id,r.circleId,r.title,r.description,ordered,r.revision,
      "ACTIVE".equals(circle.status) && (r.creatorId.equals(userId)||access.isManager(circle.id,userId)));
  }
  private void manage(Long circleId,Long creatorId,Long userId,Long current,Long revision) {
    if(!creatorId.equals(userId) && !access.isManager(circleId,userId)) throw ApiException.forbidden();
    if(revision==null || revision<0) throw ApiException.bad("请提供有效版本");
    if(!current.equals(revision)) throw new ApiException(HttpStatus.CONFLICT,"FOOTPRINT_CHANGED","足迹或路线已更新，请刷新后重试");
  }
  private void key(String key) {
    if(key==null || !key.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) throw ApiException.bad("创建请求编号无效");
  }
  private void sameRequest(String old,String current) {
    if(!old.equals(current)) throw new ApiException(HttpStatus.CONFLICT,"FOOTPRINT_REQUEST_REUSED","该请求已用于其他内容，请重新保存");
  }
  private String fingerprint(Object content) {
    try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(content).getBytes(StandardCharsets.UTF_8)));}
    catch(NoSuchAlgorithmException|JsonProcessingException impossible) {throw new IllegalStateException(impossible);}
  }
  private LocalDateTime now() {return LocalDateTime.now(Clock.systemUTC());}
}
