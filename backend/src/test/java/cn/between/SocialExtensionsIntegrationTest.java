package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static cn.between.social.SocialContracts.*;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.publication.PublicationService;
import cn.between.safety.ModerationProperties;
import cn.between.social.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SocialExtensionsIntegrationTest {
  @Autowired MessageService messages;
  @Autowired DiscoveryService discovery;
  @Autowired SocialRepository db;
  @Autowired SocialPolicy policy;
  @Autowired PublicationService publications;
  @Autowired PostService posts;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired CircleMemberMapper members;
  @Autowired ModerationProperties moderators;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser alice,bob,stranger,reviewer;
  Long circle;
  @BeforeEach void setup(){
    alice=account("alice");bob=account("bob");stranger=account("stranger");reviewer=account("reviewer");
    circle=circles.create(alice.id,"社交权限测试圈","不能公开的圈子简介","forest").id();circles.addMember(circle,bob.id,"MEMBER");
  }
  @AfterEach void reset(){moderators.setReviewerIds("");}
  AppUser account(String name){
    var user=new AppUser();user.username="social_"+name+System.nanoTime();user.displayName=name;user.passwordHash="test-hash";user.bio="私密简介";user.avatarColor="sage";user.authVersion=0L;user.createdAt=policy.now();users.insert(user);return user;
  }
  MemberPrincipal principal(AppUser user){return new MemberPrincipal(user.id,user.username,"",0L);}
  Long note(AppUser user,Long circleId,String title,String body){return posts.create(user.id,new PostInput("NOTE",circleId==null?"SELF":"CIRCLE",circleId,title,body,null,"隐藏时间","隐藏地点","https://example.test/private",List.of())).id();}
  String enroll(AppUser user,Long postId,String...tags){
    var state=publications.status(postId,user.id);publications.publish(postId,user.id,state.revision(),true,new PublicationService.Options(false,false,false));
    discovery.enroll(postId,user.id,new DiscoverInput(state.revision(),true,List.of(tags)));return policy.author(user.id,user.id).key();
  }
  String author(){return enroll(alice,note(alice,null,"摄影日常","公园里拍的树叶"),"摄影");}
  StartInput startInput(Long target,String key,String text){return new StartInput(target,key,text,UUID.randomUUID().toString());}
  ActivityInput activity(String title,List<String> tags){
    var start=OffsetDateTime.now(ZoneOffset.UTC).plusDays(2).withNano(0);return new ActivityInput(title,"公开活动安排",start,start.plusHours(2),"公园南门",tags,true,UUID.randomUUID().toString(),null);
  }
  void unavailable(org.assertj.core.api.ThrowableAssert.ThrowingCallable call){assertThatThrownBy(call).isInstanceOfSatisfying(ApiException.class,e->assertThat(e.status).isIn(HttpStatus.NOT_FOUND,HttpStatus.CONFLICT));}

  @Test void circleFriendsChatIdempotentlyAndOnlyParticipantsRead(){
    var input=startInput(bob.id,null,"你好圈友");var thread=messages.start(alice.id,input);long id=thread.conversation().id();
    assertThat(thread.conversation().status()).isEqualTo("ACCEPTED");assertThat(messages.start(alice.id,input).messages()).hasSize(1);
    assertThat(messages.thread(id,bob.id,null).conversation().unreadCount()).isEqualTo(1);
    unavailable(()->messages.thread(id,stranger.id,null));
    var sent=new SendInput("很高兴见到你",UUID.randomUUID().toString());messages.send(id,bob.id,sent);assertThat(messages.send(id,bob.id,sent).messages()).hasSize(2);
    assertThatThrownBy(()->messages.send(id,bob.id,new SendInput("不同的内容",sent.requestKey()))).isInstanceOf(ApiException.class);
    messages.read(id,bob.id,thread.messages().getFirst().id());assertThat(messages.thread(id,bob.id,null).conversation().unreadCount()).isZero();
    unavailable(()->messages.read(id,stranger.id,thread.messages().getFirst().id()));
  }
  @Test void conversationsSortByRecentActivityAndPageThroughTies(){
    var sameTime=LocalDateTime.of(2026,12,4,10,0);
    var ids=new ArrayList<Long>();
    for(int i=0;i<45;i++){
      var other=account("page"+i);
      long lower=Math.min(alice.id,other.id),upper=Math.max(alice.id,other.id);
      ids.add(db.insert("INSERT INTO direct_conversation(lower_user_id,upper_user_id,requester_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?)",lower,upper,alice.id,"ACCEPTED",sameTime,sameTime));
    }
    db.update("UPDATE direct_conversation SET updated_at=? WHERE id=?",sameTime.plusHours(1),ids.getFirst());
    var expected=new ArrayList<Long>(ids.reversed());expected.remove(ids.getFirst());expected.addFirst(ids.getFirst());
    var first=messages.conversations(alice.id,null);
    assertThat(first.items().stream().map(Conversation::id).toList()).isEqualTo(expected.subList(0,20));
    var second=messages.conversations(alice.id,null,first.nextPageToken());
    var third=messages.conversations(alice.id,null,second.nextPageToken());
    assertThat(second.items().stream().map(Conversation::id).toList()).isEqualTo(expected.subList(20,40));
    assertThat(third.items().stream().map(Conversation::id).toList()).isEqualTo(expected.subList(40,45));
    assertThat(third.nextPageToken()).isNull();
    assertThat(messages.conversations(alice.id,first.nextCursor()).items()).isEqualTo(second.items());
  }
  @Test void pageTokenKeepsItsBoundaryWhenTheAnchorConversationBecomesActive(){
    var time=LocalDateTime.of(2026,12,4,9,0);
    for(int i=0;i<24;i++){
      var other=account("moving"+i);
      db.insert("INSERT INTO direct_conversation(lower_user_id,upper_user_id,requester_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?)",Math.min(alice.id,other.id),Math.max(alice.id,other.id),alice.id,"ACCEPTED",time,time);
    }
    var first=messages.conversations(alice.id,null);
    var before=messages.conversations(alice.id,null,first.nextPageToken());
    db.update("UPDATE direct_conversation SET updated_at=? WHERE id=?",time.plusDays(1),first.nextCursor());
    assertThat(messages.conversations(alice.id,null,first.nextPageToken()).items()).isEqualTo(before.items());
    assertThat(messages.conversations(alice.id,null).items().getFirst().id()).isEqualTo(first.nextCursor());
  }
  @Test void conversationCursorsRejectMalformedAndForeignBoundaries() throws Exception {
    long id=messages.start(alice.id,startInput(bob.id,null,"分页权限")).conversation().id();
    assertThat(messages.conversations(stranger.id,null).items()).isEmpty();
    unavailable(()->messages.conversations(stranger.id,id));
    String foreign=Base64.getUrlEncoder().withoutPadding().encodeToString(("1|2026-12-04T09:00|"+id).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    unavailable(()->messages.conversations(stranger.id,null,foreign));
    for(String token:List.of("", "invalid!", "x".repeat(201),Base64.getUrlEncoder().encodeToString("1|bad|0".getBytes()))){
      assertThatThrownBy(()->messages.conversations(alice.id,null,token)).isInstanceOfSatisfying(ApiException.class,e->assertThat(e.status).isEqualTo(HttpStatus.BAD_REQUEST));
    }
    mvc.perform(get("/api/messages/conversations").param("pageToken","invalid!").with(user(principal(alice)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/messages/conversations").param("cursor",String.valueOf(id)).with(user(principal(stranger)))).andExpect(status().isNotFound());
  }
  @Test void readingHistoricalMessagesDoesNotClearLaterUnreadMessages(){
    var thread=messages.start(bob.id,startInput(alice.id,null,"第一条"));
    var first=thread.messages().getFirst();
    long id=thread.conversation().id();
    messages.send(id,bob.id,new SendInput("第二条",UUID.randomUUID().toString()));
    messages.read(id,alice.id,first.id());
    assertThat(messages.thread(id,alice.id,null).conversation().unreadCount()).isEqualTo(1);
    var last=messages.thread(id,alice.id,null).messages().getLast();
    messages.read(id,alice.id,last.id());messages.read(id,alice.id,first.id());
    assertThat(messages.thread(id,alice.id,null).conversation().unreadCount()).isZero();
  }
  @Test void strangersNeedActivePublicIdentityAndRecipientAcceptance(){
    unavailable(()->messages.start(stranger.id,startInput(alice.id,null,"猜用户编号")));
    String key=author();var input=startInput(null,key,"你好，我也喜欢摄影");var request=messages.start(stranger.id,input);long id=request.conversation().id();
    assertThat(request.conversation().status()).isEqualTo("PENDING");assertThat(request.conversation().canSend()).isFalse();
    unavailable(()->messages.send(id,stranger.id,new SendInput("再发一条",UUID.randomUUID().toString())));
    unavailable(()->messages.start(stranger.id,startInput(null,key,"再申请一次")));
    unavailable(()->messages.decide(id,stranger.id,"ACCEPT"));unavailable(()->messages.decide(id,bob.id,"ACCEPT"));
    assertThat(messages.decide(id,alice.id,"ACCEPT").conversation().canSend()).isTrue();
    assertThat(messages.send(id,stranger.id,new SendInput("谢谢接收",UUID.randomUUID().toString())).messages()).hasSize(2);
    assertThat(messages.thread(id,alice.id,null).conversation().peer().id()).isEqualTo(stranger.id);
  }
  @Test void declinedRequestsCannotBeReopenedByEitherParty(){
    String key=author();long id=messages.start(stranger.id,startInput(null,key,"想认识你")).conversation().id();
    messages.decide(id,alice.id,"DECLINE");messages.decide(id,alice.id,"DECLINE");
    unavailable(()->messages.start(stranger.id,startInput(null,key,"重新申请")));unavailable(()->messages.decide(id,alice.id,"ACCEPT"));
    assertThat(messages.thread(id,stranger.id,null).conversation().status()).isEqualTo("DECLINED");
  }
  @Test void receivingSettingsApplyOnEverySendAndCircleDepartureDoesNotGrantPrivateContent(){
    String key=author();messages.settings(alice.id,"CIRCLE");unavailable(()->messages.start(stranger.id,startInput(null,key,"陌生申请")));
    long id=messages.start(bob.id,startInput(alice.id,null,"圈友问候")).conversation().id();
    messages.settings(alice.id,"NOBODY");unavailable(()->messages.send(id,bob.id,new SendInput("被拒收",UUID.randomUUID().toString())));
    messages.settings(alice.id,"REQUESTS");circles.removeMember(circle,bob.id,bob.id, "测试操作原因");
    assertThat(messages.send(id,bob.id,new SendInput("已有的独立聊天",UUID.randomUUID().toString())).messages()).hasSize(2);
    Long secret=note(alice,circle,"只对圈友","不可泄露");unavailable(()->posts.detail(secret,bob.id));
    messages.decide(id,bob.id,"REFUSE");unavailable(()->messages.send(id,alice.id,new SendInput("已拒收",UUID.randomUUID().toString())));
  }
  @Test void blockingStrangerStopsBothDirectionsButRetainsReportEvidence(){
    String key=author();var request=messages.start(stranger.id,startInput(null,key,"骚扰信息"));long id=request.conversation().id();
    messages.decide(id,alice.id,"ACCEPT");messages.block(id,alice.id);messages.block(id,alice.id);
    unavailable(()->messages.send(id,stranger.id,new SendInput("再次骚扰",UUID.randomUUID().toString())));unavailable(()->messages.send(id,alice.id,new SendInput("反向发送",UUID.randomUUID().toString())));
    assertThat(messages.thread(id,alice.id,null).messages()).hasSize(1);assertThat(discovery.feed(stranger.id,"latest","","",null,null).items()).isEmpty();
    assertThat(messages.report(alice.id,new ReportInput(request.messages().getFirst().id(),"HARASSMENT","已屏蔽，保留证据")).status()).isEqualTo("PENDING");
  }
  @Test void reportReviewOnlyExposesReportedMessageAndRequiresConfiguredUnrelatedReviewer() throws Exception {
    long id=messages.start(bob.id,startInput(alice.id,null,"被举报的原文")).conversation().id();
    messages.send(id,bob.id,new SendInput("不能提供给审核的其他消息",UUID.randomUUID().toString()));
    long message=messages.thread(id,alice.id,null).messages().getFirst().id();var report=messages.report(alice.id,new ReportInput(message,"HARASSMENT","举报说明"));
    assertThat(messages.report(alice.id,new ReportInput(message,"OTHER","重复举报")).id()).isEqualTo(report.id());
    unavailable(()->messages.report(stranger.id,new ReportInput(message,"OTHER","")));
    assertThatThrownBy(()->messages.reviewQueue(reviewer.id,null)).isInstanceOf(ApiException.class);
    moderators.setReviewerIds(reviewer.id+","+bob.id+","+alice.id);
    assertThat(messages.reviewQueue(bob.id,null).items()).isEmpty();assertThat(messages.reviewQueue(alice.id,null).items()).isEmpty();
    var queue=messages.reviewQueue(reviewer.id,null);assertThat(queue.items()).hasSize(1);assertThat(queue.items().getFirst().body()).isEqualTo("被举报的原文");
    assertThat(json.writeValueAsString(queue)).doesNotContain("不能提供给审核",alice.username,bob.username,"password","reporterId");
    messages.review(report.id(),reviewer.id,new ReviewInput("REMOVE","确认移除骚扰消息"));
    assertThat(messages.thread(id,alice.id,null).messages().getFirst().body()).isEqualTo("该消息已被移除");
    assertThat(messages.thread(id,bob.id,null).messages().getFirst().removed()).isTrue();
    assertThat(messages.reports(alice.id,null).items().getFirst().status()).isEqualTo("ACTIONED");
    assertThat(messages.reports(bob.id,null).items()).isEmpty();
  }
  @Test void onlyExplicitDiscoveryConsentMakesShareSearchableAndPrivateFieldsAreExcluded() throws Exception {
    Long secret=note(alice,circle,"秘密密码","圈内机密"), post=note(alice,null,"摄影散步","公开树叶");
    var status=publications.status(post,alice.id);publications.publish(post,alice.id,status.revision(),true,new PublicationService.Options(false,false,false));
    assertThat(discovery.feed(stranger.id,"latest","","",null,null).items()).isEmpty();
    discovery.enroll(post,alice.id,new DiscoverInput(status.revision(),true,List.of("摄影")));
    var feed=discovery.feed(stranger.id,"latest","摄影","",null,null);assertThat(feed.items()).hasSize(1);
    var serialized=json.writeValueAsString(feed);assertThat(serialized).doesNotContain("circleId","username","私密简介","隐藏地点","隐藏时间","private","圈内机密");
    assertThat(discovery.feed(stranger.id,"latest","隐藏地点","",null,null).items()).isEmpty();unavailable(()->posts.detail(secret,stranger.id));
    unavailable(()->discovery.enroll(post,bob.id,new DiscoverInput(status.revision(),true,List.of())));
    assertThatThrownBy(()->discovery.enroll(post,alice.id,new DiscoverInput(status.revision(),false,List.of()))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->discovery.enroll(post,alice.id,new DiscoverInput(99L,true,List.of()))).isInstanceOf(ApiException.class);
  }
  @Test void followingAndInterestsOnlyUseOptedInPublicTags(){
    String key=author();enroll(bob,note(bob,null,"读书","公开书摘"),"读书");
    discovery.preferences(stranger.id,List.of("摄影"));var recommended=discovery.feed(stranger.id,"recommended","","",null,null);assertThat(recommended.items()).hasSize(1);assertThat(recommended.items().getFirst().recommendation()).contains("摄影");
    discovery.follow(key,stranger.id,true);discovery.follow(key,stranger.id,true);assertThat(discovery.following(stranger.id)).hasSize(1);
    assertThat(discovery.feed(stranger.id,"following","","",null,null).items()).hasSize(1);
    discovery.follow(key,stranger.id,false);assertThat(discovery.feed(stranger.id,"following","","",null,null).items()).isEmpty();
    assertThatThrownBy(()->discovery.follow(key,alice.id,true)).isInstanceOf(ApiException.class);
  }
  @Test void withdrawnOrChangedPublicationLosesDiscoveryAndOldGrantDoesNotReappear(){
    Long post=note(alice,null,"版本授权","初稿");enroll(alice,post,"摄影");
    publications.revoke(post,alice.id);assertThat(discovery.feed(stranger.id,"latest","","",null,null).items()).isEmpty();assertThat(db.count("SELECT COUNT(*) FROM discovery_entry WHERE post_id=?",post)).isZero();
    var state=publications.status(post,alice.id);publications.publish(post,alice.id,state.revision(),true,new PublicationService.Options(false,false,false));
    assertThat(discovery.feed(stranger.id,"latest","","",null,null).items()).isEmpty();
    discovery.enroll(post,alice.id,new DiscoverInput(state.revision(),true,List.of()));
    posts.edit(post,alice.id,new EditPostInput(state.revision(),"更新","未经再次公开确认的新文字",null,"","","",List.of()));
    assertThat(discovery.feed(stranger.id,"latest","新文字","",null,null).items()).isEmpty();
  }
  @Test void filteringHappensBeforePaginationAndConsentCanBeWithdrawnSeparately(){
    for(int i=0;i<15;i++)enroll(alice,note(alice,null,"第"+i+"篇","公开正文"),"摄影");
    var first=discovery.feed(stranger.id,"latest","","",null,null);assertThat(first.items()).hasSize(12);assertThat(first.nextCursor()).isNotNull();
    var second=discovery.feed(stranger.id,"latest","","",null,first.nextCursor());assertThat(second.items()).hasSize(3);assertThat(second.nextCursor()).isNull();
    assertThat(first.items().stream().map(PostItem::id)).doesNotContainAnyElementsOf(second.items().stream().map(PostItem::id).toList());
    Long post=note(bob,null,"可撤回发现","仍可用分享链接");enroll(bob,post);discovery.withdraw(post,bob.id);
    assertThat(publications.status(post,bob.id).active()).isTrue();assertThat(discovery.status(post,bob.id).active()).isFalse();
  }
  @Test void publicActivitiesAreIndependentExplicitIdempotentAndRevocable() {
    var input=activity("公开摄影散步",List.of("摄影"));var event=discovery.createActivity(alice.id,input);
    assertThat(discovery.createActivity(alice.id,input).key()).isEqualTo(event.key());assertThat(discovery.activities(stranger.id,"latest","摄影",null,false,null).items()).hasSize(1);
    assertThat(discovery.activities(stranger.id,"latest","圈内机密",null,false,null).items()).isEmpty();
    discovery.preferences(stranger.id,List.of("读书"));assertThat(discovery.activities(stranger.id,"recommended","",null,false,null).items()).isEmpty();
    var changed=new ActivityInput("公开新安排",input.description(),input.startsAt(),input.endsAt(),input.location(),input.tags(),true,null,event.revision());
    unavailable(()->discovery.editActivity(event.key(),stranger.id,changed));
    var edited=discovery.editActivity(event.key(),alice.id,changed);assertThat(edited.revision()).isEqualTo(1);
    unavailable(()->discovery.withdrawActivity(event.key(),alice.id,0L));
    discovery.withdrawActivity(event.key(),alice.id,edited.revision());unavailable(()->discovery.activity(event.key(),stranger.id));
    assertThat(discovery.activities(stranger.id,"latest","",null,false,null).items()).isEmpty();
    assertThat(discovery.activities(alice.id,"latest","",null,true,null).items().getFirst().active()).isFalse();
  }
  @Test void messageRateLimitReadRangeAndHttpCsrfDoNotLeakOrDuplicate() throws Exception {
    var thread=messages.start(alice.id,startInput(bob.id,null,"第一条"));long id=thread.conversation().id();
    for(int i=0;i<29;i++)messages.send(id,alice.id,new SendInput("消息"+i,UUID.randomUUID().toString()));
    assertThatThrownBy(()->messages.send(id,alice.id,new SendInput("超限",UUID.randomUUID().toString()))).isInstanceOfSatisfying(ApiException.class,e->assertThat(e.status).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
    assertThatThrownBy(()->messages.read(id,bob.id,Long.MAX_VALUE)).isInstanceOf(ApiException.class);
    mvc.perform(get("/api/messages/conversations/"+id).with(user(principal(stranger)))).andExpect(status().isNotFound());
    mvc.perform(post("/api/messages/conversations/"+id+"/messages").with(user(principal(alice))).contentType("application/json").content(json.writeValueAsString(new SendInput("没有CSRF",UUID.randomUUID().toString())))).andExpect(status().isForbidden());
    mvc.perform(get("/api/discovery/posts")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/messages/contacts").with(user(principal(alice)))).andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("username"))));
    mvc.perform(put("/api/messages/settings").with(user(principal(alice))).with(csrf()).contentType("application/json").content("{\"receiveMode\":\"INVALID\"}")).andExpect(status().isBadRequest());
  }
}
