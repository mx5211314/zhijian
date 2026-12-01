package cn.between;

import static cn.between.footprint.FootprintContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import cn.between.activity.ActivityContracts;
import cn.between.activity.ActivityService;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.footprint.FootprintService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class FootprintIntegrationTest {
  @Autowired FootprintService footprints;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired ActivityService activities;
  @Autowired AppUserMapper users;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired org.mybatis.spring.SqlSessionTemplate sessions;
  AppUser owner,friend,admin,outsider;
  Long circleId,otherId;
  @BeforeEach void setup() {
    owner=account("圈主"); friend=account("圈友"); admin=account("管理员"); outsider=account("圈外人");
    circleId=circles.create(owner.id,"足迹地图测试","","forest").id();
    circles.addMember(circleId,friend.id,"MEMBER"); circles.addMember(circleId,admin.id,"ADMIN");
    otherId=circles.create(owner.id,"另一圈","","forest").id();
  }
  AppUser account(String name) {
    var u=new AppUser(); u.username="foot_"+UUID.randomUUID().toString().replace("-","").substring(0,15);
    u.displayName=name; u.passwordHash="test"; u.avatarColor="sage"; u.bio=""; u.authVersion=0L; u.createdAt=LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  MemberPrincipal principal(AppUser u) {return new MemberPrincipal(u.id,u.username,"",0L);}
  Content content(String precision,String lat,String lon,Long postId,Long activityId) {
    return new Content("一起去过杭州","记得那天下午的风","杭州",precision,new BigDecimal(lat),new BigDecimal(lon),LocalDate.of(2025,4,12),postId,activityId);
  }
  Content content() {return content("CITY","30.26758","120.15392",null,null);}
  FootprintView create(AppUser u,Content c) {return footprints.create(circleId,u.id,new Create(c,UUID.randomUUID().toString()));}
  RouteView route(List<Long> ids) {return footprints.createRoute(circleId,owner.id,new CreateRoute(new RouteContent("江南慢行","一起的三天",ids),UUID.randomUUID().toString()));}
  Long post(AppUser author,Long group,String visibility) {
    return posts.create(author.id,new PostInput("MEMORY",visibility,group,"旅行记录","正文",null,"","","",List.of())).id();
  }
  Long activity(Long group) {
    var start=OffsetDateTime.now(ZoneOffset.UTC).plusDays(1).withSecond(0).withNano(0);
    return activities.create(group,owner.id,new ActivityContracts.Create("周末见面","",start,start.plusHours(1),"西湖边",UUID.randomUUID().toString())).id();
  }
  void code(Runnable call,HttpStatus status) {assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class,e->assertThat(e.status).isEqualTo(status));}
  void change(String sql,Object... values) {db.update(sql,values); sessions.clearCache();}

  @Test void precisionIsAppliedBeforePersistingAndIdempotencyHashing() {
    for(var precision:List.of("CITY","AREA","PLACE")) {
      var c=content(precision,"-30.250005","120.153926",null,null);
      var input=new Create(c,UUID.randomUUID().toString()); var item=footprints.create(circleId,owner.id,input);
      var expected=switch(precision) {case "CITY"->new BigDecimal("-30");case "AREA"->new BigDecimal("-30.3");default->new BigDecimal("-30.25001");};
      assertThat(item.latitude()).isEqualByComparingTo(expected);
      assertThat(db.queryForObject("SELECT latitude FROM circle_footprint WHERE id=?",BigDecimal.class,item.id())).isEqualByComparingTo(expected);
      assertThat(footprints.create(circleId,owner.id,input).id()).isEqualTo(item.id());
    }
    String key=UUID.randomUUID().toString(); var first=footprints.create(circleId,owner.id,new Create(content(),key));
    var sameCity=content("CITY","30.49","120.49",null,null);
    assertThat(footprints.create(circleId,owner.id,new Create(sameCity,key)).id()).isEqualTo(first.id());
    code(()->footprints.create(circleId,owner.id,new Create(content("CITY","31","120",null,null),key)),HttpStatus.CONFLICT);
  }

  @Test void missingDatesAreAllowedAndEditingCanClearBothDateAndReferences() {
    var p=post(owner,circleId,"CIRCLE"); var a=activity(circleId); var row=create(owner,content("PLACE","30.25","120.15",p,a));
    assertThat(row.post().id()).isEqualTo(p); assertThat(row.activity().id()).isEqualTo(a);
    var cleared=new Content("再次走过","","杭州","CITY",new BigDecimal("30"),new BigDecimal("120"),null,null,null);
    var edited=footprints.edit(circleId,row.id(),owner.id,new Edit(cleared,0L));
    assertThat(edited.occurredOn()).isNull(); assertThat(edited.post()).isNull(); assertThat(edited.activity()).isNull();
    var stored=db.queryForMap("SELECT occurred_on,post_id,activity_id FROM circle_footprint WHERE id=?",row.id());
    assertThat(stored.values()).allMatch(Objects::isNull);
  }

  @Test void creatorAndManagersCanManageWithRevisionButOtherMembersCannot() {
    var row=create(owner,content());
    assertThat(footprints.list(circleId,friend.id).items().getFirst().canManage()).isFalse();
    code(()->footprints.edit(circleId,row.id(),friend.id,new Edit(content(),0L)),HttpStatus.FORBIDDEN);
    code(()->footprints.delete(circleId,row.id(),friend.id,0L),HttpStatus.FORBIDDEN);
    var edited=footprints.edit(circleId,row.id(),admin.id,new Edit(content(),0L)); assertThat(edited.revision()).isEqualTo(1);
    code(()->footprints.delete(circleId,row.id(),owner.id,0L),HttpStatus.CONFLICT);
    footprints.delete(circleId,row.id(),owner.id,1L); assertThat(footprints.list(circleId,owner.id).items()).isEmpty();
  }

  @Test void membershipCrossCircleAndArchiveApplyToEveryReadAndWrite() {
    var first=create(owner,content()); var second=create(owner,content()); var r=route(List.of(first.id(),second.id()));
    code(()->footprints.list(circleId,outsider.id),HttpStatus.NOT_FOUND);
    code(()->footprints.routes(circleId,outsider.id),HttpStatus.NOT_FOUND);
    code(()->footprints.references(circleId,outsider.id,"post","",null),HttpStatus.NOT_FOUND);
    code(()->footprints.create(circleId,outsider.id,new Create(content(),UUID.randomUUID().toString())),HttpStatus.NOT_FOUND);
    code(()->footprints.edit(otherId,first.id(),owner.id,new Edit(content(),0L)),HttpStatus.NOT_FOUND);
    code(()->footprints.deleteRoute(otherId,r.id(),owner.id,0L),HttpStatus.NOT_FOUND);
    change("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circleId,friend.id);
    code(()->footprints.list(circleId,friend.id),HttpStatus.NOT_FOUND);
    change("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId);
    assertThat(footprints.list(circleId,owner.id).items()).allMatch(p->!p.canManage());
    assertThat(footprints.routes(circleId,owner.id)).allMatch(p->!p.canManage());
    code(()->create(owner,content()),HttpStatus.BAD_REQUEST);
    code(()->footprints.edit(circleId,first.id(),owner.id,new Edit(content(),0L)),HttpStatus.BAD_REQUEST);
    code(()->footprints.delete(circleId,first.id(),owner.id,0L),HttpStatus.BAD_REQUEST);
    code(()->route(List.of(first.id(),second.id())),HttpStatus.BAD_REQUEST);
    code(()->footprints.editRoute(circleId,r.id(),owner.id,new EditRoute(new RouteContent("改名","",List.of(first.id(),second.id())),0L)),HttpStatus.BAD_REQUEST);
    code(()->footprints.deleteRoute(circleId,r.id(),owner.id,0L),HttpStatus.BAD_REQUEST);
  }

  @Test void referencesRejectPrivateOtherCircleHiddenDeletedAndBlockedContent() {
    var privatePost=post(owner,null,"SELF"); var otherPost=post(owner,otherId,"CIRCLE"); var hidden=post(owner,circleId,"CIRCLE"); var deleted=post(owner,circleId,"CIRCLE");
    change("UPDATE post SET moderation_hidden=TRUE WHERE id=?",hidden); change("UPDATE post SET deleted=TRUE WHERE id=?",deleted);
    for(var id:List.of(privatePost,otherPost,hidden,deleted)) code(()->create(owner,content("CITY","30","120",id,null)),HttpStatus.NOT_FOUND);
    code(()->create(owner,content("CITY","30","120",null,activity(otherId))),HttpStatus.NOT_FOUND);
    assertThat(footprints.references(circleId,owner.id,"post","",null).items()).isEmpty();
    var friendPost=post(friend,circleId,"CIRCLE"); blocks.add(friend.id,owner.id);
    code(()->create(owner,content("CITY","30","120",friendPost,null)),HttpStatus.NOT_FOUND);
  }

  @Test void changingLinkedContentVisibilityHidesFootprintCountsAndEntireRoute() {
    var p=post(owner,circleId,"CIRCLE");
    var linked=create(friend,content("CITY","30","120",p,null)); var normal=create(friend,content()); var trip=route(List.of(linked.id(),normal.id()));
    assertThat(footprints.routes(circleId,friend.id)).hasSize(1);
    change("UPDATE post SET moderation_hidden=TRUE WHERE id=?",p);
    assertThat(footprints.list(circleId,friend.id).items()).extracting(FootprintView::id).containsExactly(normal.id());
    assertThat(footprints.routes(circleId,friend.id)).isEmpty();
    change("UPDATE post SET moderation_hidden=FALSE WHERE id=?",p);
    assertThat(footprints.routes(circleId,friend.id)).extracting(RouteView::id).containsExactly(trip.id());
    blocks.add(friend.id,owner.id);
    assertThat(footprints.list(circleId,friend.id).items()).extracting(FootprintView::id).containsExactly(normal.id());
    assertThat(footprints.routes(circleId,friend.id)).isEmpty();
  }

  @Test void deletedLinkedRecordAndBlockedActivityDoNotLeakAnyPlaceOrRoute() {
    var p=post(owner,circleId,"CIRCLE"); var a=activity(circleId);
    create(friend,content("CITY","30","120",p,null)); create(friend,content("CITY","30","120",null,a));
    change("UPDATE post SET deleted=TRUE WHERE id=?",p);
    assertThat(footprints.list(circleId,friend.id).items()).hasSize(1);
    blocks.add(owner.id,friend.id); assertThat(footprints.list(circleId,friend.id).items()).isEmpty();
    assertThat(footprints.references(circleId,friend.id,"activity","",null).items()).isEmpty();
  }

  @Test void retryAfterManagerChangesReferenceDoesNotExposeNewlyUnreadableContent() {
    var c=content(); String key=UUID.randomUUID().toString(); var row=footprints.create(circleId,friend.id,new Create(c,key));
    var p=post(owner,circleId,"CIRCLE"); footprints.edit(circleId,row.id(),owner.id,new Edit(content("CITY","30","120",p,null),0L));
    blocks.add(owner.id,friend.id); code(()->footprints.create(circleId,friend.id,new Create(c,key)),HttpStatus.NOT_FOUND);
  }

  @Test void routesPreserveExplicitOrderAndVersionAndRemoveOnlyTheirOwnStops() {
    var a=create(owner,content()); var b=create(owner,content()); var c=create(friend,content());
    var input=new CreateRoute(new RouteContent("三天的旅行","",List.of(c.id(),a.id(),b.id())),UUID.randomUUID().toString());
    var r=footprints.createRoute(circleId,owner.id,input);
    assertThat(r.stops()).extracting(FootprintView::id).containsExactly(c.id(),a.id(),b.id());
    assertThat(footprints.createRoute(circleId,owner.id,input).id()).isEqualTo(r.id());
    code(()->footprints.editRoute(circleId,r.id(),friend.id,new EditRoute(input.content(),0L)),HttpStatus.FORBIDDEN);
    var next=footprints.editRoute(circleId,r.id(),admin.id,new EditRoute(new RouteContent("反向回顾","",List.of(b.id(),a.id())),0L));
    assertThat(next.stops()).extracting(FootprintView::id).containsExactly(b.id(),a.id());
    code(()->footprints.deleteRoute(circleId,r.id(),owner.id,0L),HttpStatus.CONFLICT);
    footprints.deleteRoute(circleId,r.id(),owner.id,1L);
    assertThat(footprints.routes(circleId,owner.id)).isEmpty(); assertThat(footprints.list(circleId,owner.id).items()).hasSize(3);
  }

  @Test void routeValidationAndFootprintDeletionCannotLeaveMisleadingPartialTrips() {
    var a=create(owner,content()); var b=create(owner,content());
    for(var ids:List.of(List.of(a.id()),List.of(a.id(),a.id()),List.of(a.id(),Long.MAX_VALUE))) {
      assertThatThrownBy(()->route(ids)).isInstanceOf(ApiException.class);
    }
    var elsewhere=footprints.create(otherId,owner.id,new Create(content(),UUID.randomUUID().toString()));
    code(()->route(List.of(a.id(),elsewhere.id())),HttpStatus.NOT_FOUND);
    var r=route(List.of(a.id(),b.id())); footprints.delete(circleId,a.id(),owner.id,0L);
    assertThat(footprints.routes(circleId,owner.id)).isEmpty();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM circle_footprint_route_stop WHERE route_id=?",Long.class,r.id())).isZero();
    assertThat(footprints.list(circleId,owner.id).items()).extracting(FootprintView::id).containsExactly(b.id());
  }

  @Test void referencePaginationAndLiteralSearchCannotExpandCircleScope() {
    for(int i=0;i<23;i++) post(owner,circleId,"CIRCLE");
    var first=footprints.references(circleId,owner.id,"post","旅行",null); assertThat(first.items()).hasSize(20); assertThat(first.nextCursor()).isNotNull();
    var next=footprints.references(circleId,owner.id,"post","旅行",first.nextCursor()); assertThat(next.items()).hasSize(3); assertThat(next.nextCursor()).isNull();
    assertThat(footprints.references(circleId,owner.id,"post","%_",null).items()).isEmpty();
    code(()->footprints.references(circleId,owner.id,"bad","",null),HttpStatus.BAD_REQUEST);
    code(()->footprints.references(circleId,owner.id,"post","",0L),HttpStatus.BAD_REQUEST);
  }

  @Test void invalidCoordinatesPrecisionAndFutureDateAreRejectedByService() {
    code(()->create(owner,content("CITY","91","120",null,null)),HttpStatus.BAD_REQUEST);
    code(()->create(owner,content("CITY","30","-181",null,null)),HttpStatus.BAD_REQUEST);
    code(()->create(owner,content("EXACT","30","120",null,null)),HttpStatus.BAD_REQUEST);
    var c=content(); code(()->create(owner,new Content(c.title(),c.story(),c.label(),c.precision(),c.latitude(),c.longitude(),LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1),null,null)),HttpStatus.BAD_REQUEST);
  }

  @Test void httpEndpointsRequireAuthenticationMembershipCsrfAndPrivateCaching() throws Exception {
    var row=create(owner,content()); var path="/api/circles/"+circleId+"/footprints";
    for(var suffix:List.of("","/routes","/references?kind=post")) {
      mvc.perform(get(path+suffix)).andExpect(status().isUnauthorized());
      mvc.perform(get(path+suffix).with(user(principal(outsider)))).andExpect(status().isNotFound());
      mvc.perform(get(path+suffix).with(user(principal(friend)))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","private, no-store"));
    }
    var body=json.writeValueAsString(new Create(content(),UUID.randomUUID().toString()));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).with(user(principal(owner))).contentType("application/json").content(body)).andExpect(status().isForbidden());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).with(user(principal(outsider))).with(csrf()).contentType("application/json").content(body)).andExpect(status().isNotFound());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).with(user(principal(owner))).with(csrf()).contentType("application/json").content(body)).andExpect(status().isOk());
    mvc.perform(delete(path+"/"+row.id()+"?revision=0").with(user(principal(friend))).with(csrf())).andExpect(status().isForbidden());
  }
}
