package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import cn.between.activity.*;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.occasion.*;
import cn.between.occasion.OccasionContracts.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class GatheringsAnniversariesIntegrationTest {
  @Autowired ActivityService activities;
  @Autowired AnniversaryService anniversaries;
  @Autowired OccasionService occasions;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleActivityMapper activityRows;
  @Autowired CircleAnniversaryMapper anniversaryRows;
  @Autowired CircleMemberMapper members;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  private AppUser owner,friend,outsider;
  private Long circleId;
  @BeforeEach void setup() {
    owner=account("owner"); friend=account("friend"); outsider=account("outsider");
    circleId=circles.create(owner.id,"聚会纪念日测试","","forest").id(); circles.addMember(circleId,friend.id,"MEMBER");
  }
  private AppUser account(String name) {
    var u=new AppUser(); u.username="occasion_"+name+System.nanoTime(); u.displayName=name; u.passwordHash="hash";
    u.avatarColor="sage"; u.bio=""; u.authVersion=0L; u.createdAt=LocalDateTime.now(Clock.systemUTC()); users.insert(u); return u;
  }
  private MemberPrincipal principal(AppUser u) {return new MemberPrincipal(u.id,u.username,"",0L);}
  private OffsetDateTime future() {return OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MINUTES).plusDays(3);}
  private ActivityContracts.ActivityView activity(OffsetDateTime deadline) {
    var time=future(); return activities.create(circleId,owner.id,new ActivityContracts.Create("周末见面","一起出发",time,time.plusHours(2),"河边",UUID.randomUUID().toString(),deadline));
  }
  private AnniversaryView anniversary(LocalDate date) {
    return anniversaries.create(circleId,owner.id,new Create("认识纪念日","又到这一天",date,UUID.randomUUID().toString()));
  }
  @Test void deadlineBlocksNewAndChangedResponsesButAllowsWithdrawalAndClearing() {
    var a=activity(future().minusDays(1)); activities.respond(circleId,a.id(),friend.id,"GOING");
    db.update("UPDATE circle_activity SET registration_deadline=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).minusMinutes(1),a.id());
    var closed=activities.detail(circleId,a.id(),friend.id); assertThat(closed.registrationClosed()).isTrue(); assertThat(closed.canRespond()).isFalse(); assertThat(closed.canWithdraw()).isTrue();
    assertThatThrownBy(()->activities.respond(circleId,a.id(),friend.id,"TENTATIVE")).isInstanceOf(ApiException.class);
    activities.withdraw(circleId,a.id(),friend.id);
    var opened=activities.edit(circleId,a.id(),owner.id,new ActivityContracts.Edit(a.title(),a.description(),a.startsAt(),a.endsAt(),a.location(),a.revision(),null));
    assertThat(opened.registrationDeadline()).isNull();
    assertThat(activities.detail(circleId,a.id(),owner.id).registrationClosed()).isFalse();
    assertThat(activities.respond(circleId,a.id(),friend.id,"GOING").goingCount()).isEqualTo(1);
  }
  @Test void rejectsInvalidDeadlineAndIncludesDeadlineInIdempotency() {
    var start=future();
    assertThatThrownBy(()->activity(start.plusMinutes(1))).isInstanceOf(ApiException.class);
    var key=UUID.randomUUID().toString();
    var input=new ActivityContracts.Create("饭局","",start,start.plusHours(1),"",key,start);
    var a=activities.create(circleId,owner.id,input); assertThat(activities.create(circleId,owner.id,input).id()).isEqualTo(a.id());
    assertThatThrownBy(()->activities.create(circleId,owner.id,new ActivityContracts.Create("饭局","",start,start.plusHours(1),"",key,start.minusMinutes(1)))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->activity(start.minusDays(1).withSecond(1))).isInstanceOf(ApiException.class);
  }
  @Test void personalOptOutSurvivesRsvpAndRemindersArePerMember() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING");
    assertThat(activities.detail(circleId,a.id(),friend.id).reminder().enabled()).isTrue();
    assertThat(activities.detail(circleId,a.id(),owner.id).reminder().enabled()).isFalse();
    occasions.set(circleId,a.id(),friend.id,true,new ReminderInput(false,15));
    activities.respond(circleId,a.id(),friend.id,"TENTATIVE");
    assertThat(activities.detail(circleId,a.id(),friend.id).reminder()).isEqualTo(new Reminder(false,15));
    assertThatThrownBy(()->occasions.set(circleId,a.id(),friend.id,true,new ReminderInput(true,-1))).isInstanceOf(ApiException.class);
  }
  @Test void startsReminderIsDurableAndDoesNotRepeatAfterLeadTimeChange() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING");
    occasions.dispatch(a.startsAt().toInstant().minusSeconds(3600)); occasions.dispatch(a.startsAt().toInstant().minusSeconds(3500));
    assertThat(occasions.notices(friend.id)).hasSize(1);
    occasions.set(circleId,a.id(),friend.id,true,new ReminderInput(true,30));
    occasions.dispatch(a.startsAt().toInstant().minusSeconds(1800));
    assertThat(occasions.notices(friend.id)).hasSize(1);
  }
  @Test void zeroMinuteReminderFiresOnlyAtStartAndWithinOneMinute() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING"); occasions.set(circleId,a.id(),friend.id,true,new ReminderInput(true,0));
    occasions.dispatch(a.startsAt().toInstant().minusSeconds(1)); assertThat(occasions.notices(friend.id)).isEmpty();
    occasions.dispatch(a.startsAt().toInstant().plusSeconds(20)); assertThat(occasions.notices(friend.id)).hasSize(1);
    var b=activity(null); activities.respond(circleId,b.id(),friend.id,"GOING"); occasions.set(circleId,b.id(),friend.id,true,new ReminderInput(true,0));
    occasions.dispatch(b.startsAt().toInstant().plusSeconds(61)); assertThat(occasions.notices(friend.id)).hasSize(1);
  }
  @Test void withdrawnDeclinedCancelledAndArchivedDoNotReceiveStartReminder() {
    for(String response:List.of("WITHDRAWN","DECLINED","CANCELLED")) {
      var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING");
      if(response.equals("WITHDRAWN")) activities.withdraw(circleId,a.id(),friend.id);
      if(response.equals("DECLINED")) activities.respond(circleId,a.id(),friend.id,"DECLINED");
      if(response.equals("CANCELLED")) activities.cancel(circleId,a.id(),owner.id,new ActivityContracts.Cancel(0L,"改天"));
      occasions.dispatch(a.startsAt().toInstant().minusSeconds(3000));
    }
    assertThat(occasions.notices(friend.id)).noneMatch(n->n.kind().equals("ACTIVITY_REMINDER"));
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING"); db.update("UPDATE circle SET status='ARCHIVED' WHERE id=?",circleId);
    occasions.dispatch(a.startsAt().toInstant().minusSeconds(3000));
    assertThat(occasions.notices(friend.id)).noneMatch(n->n.kind().equals("ACTIVITY_REMINDER"));
  }
  @Test void timeAndPlaceChangesNotifyParticipantsEvenWhenStartReminderIsOff() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING"); occasions.set(circleId,a.id(),friend.id,true,new ReminderInput(false,60));
    var renamed=activities.edit(circleId,a.id(),owner.id,new ActivityContracts.Edit("改个名字",a.description(),a.startsAt(),a.endsAt(),a.location(),0L));
    assertThat(occasions.notices(friend.id)).isEmpty();
    var moved=activities.edit(circleId,a.id(),owner.id,new ActivityContracts.Edit(renamed.title(),renamed.description(),renamed.startsAt(),renamed.endsAt(),"新集合点",1L));
    assertThat(occasions.notices(friend.id)).singleElement().satisfies(n->{assertThat(n.kind()).isEqualTo("ACTIVITY_CHANGED");assertThat(n.body()).contains("新集合点");});
    activities.cancel(circleId,a.id(),owner.id,new ActivityContracts.Cancel(moved.revision(),"下雨"));
    assertThat(occasions.notices(friend.id)).hasSize(2); assertThat(occasions.notices(owner.id)).isEmpty();
  }
  @Test void noticeReadIsPrivateAndBlockingHidesPreviouslyDeliveredNotice() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING"); occasions.dispatch(a.startsAt().toInstant().minusSeconds(3000));
    var n=occasions.notices(friend.id).getFirst(); occasions.read(outsider.id,List.of(n.id())); assertThat(occasions.notices(friend.id).getFirst().read()).isFalse();
    occasions.read(friend.id,List.of(n.id())); assertThat(occasions.notices(friend.id).getFirst().read()).isTrue();
    blocks.add(friend.id,owner.id); assertThat(occasions.notices(friend.id)).isEmpty();
  }
  @Test void removingMembershipCascadesPreferencesNoticesAndRejoinDoesNotRestore() {
    var a=activity(null); activities.respond(circleId,a.id(),friend.id,"GOING"); occasions.dispatch(a.startsAt().toInstant().minusSeconds(3000));
    var old=occasions.member(circleId,friend.id).id; db.update("DELETE FROM circle_member WHERE id=?",old);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM occasion_reminder WHERE member_id=?",Long.class,old)).isZero();
    assertThat(occasions.notices(friend.id)).isEmpty(); circles.addMember(circleId,friend.id,"MEMBER");
    assertThat(activities.detail(circleId,a.id(),friend.id).reminder().enabled()).isFalse();
  }
  @Test void leapDaysCountdownAndYearBoundaryAreDeterministic() {
    var date=LocalDate.of(2020,2,29);
    assertThat(OccasionDates.next(date,LocalDate.of(2027,2,28))).isEqualTo(LocalDate.of(2027,2,28));
    assertThat(OccasionDates.next(date,LocalDate.of(2027,3,1))).isEqualTo(LocalDate.of(2028,2,29));
    assertThat(OccasionDates.next(LocalDate.of(2020,1,1),LocalDate.of(2026,12,31))).isEqualTo(LocalDate.of(2027,1,1));
    var a=anniversary(LocalDate.now(OccasionDates.ZONE).minusYears(3)); assertThat(a.daysUntil()).isZero(); assertThat(a.years()).isEqualTo(3);
  }
  @Test void anniversaryRemindsEveryYearOnceAndStopsAfterOptOut() {
    var a=anniversary(LocalDate.of(2020,2,29)); occasions.set(circleId,a.id(),friend.id,false,new ReminderInput(true,1440));
    assertThat(anniversaries.detail(circleId,a.id(),owner.id).reminder().enabled()).isFalse();
    occasions.dispatch(Instant.parse("2027-02-27T01:00:00Z")); occasions.dispatch(Instant.parse("2027-02-28T03:00:00Z"));
    assertThat(occasions.notices(friend.id)).hasSize(1); occasions.dispatch(Instant.parse("2028-02-28T01:00:00Z"));
    assertThat(occasions.notices(friend.id)).hasSize(2); occasions.set(circleId,a.id(),friend.id,false,new ReminderInput(false,1440));
    occasions.dispatch(Instant.parse("2029-02-27T01:00:00Z")); assertThat(occasions.notices(friend.id)).hasSize(2);
  }
  @Test void anniversaryCrudVersionAndIdempotencyRespectCreatorAndCircleScope() {
    var input=new Create("旅行","",LocalDate.of(2022,7,7),UUID.randomUUID().toString());
    var a=anniversaries.create(circleId,owner.id,input); assertThat(anniversaries.create(circleId,owner.id,input).id()).isEqualTo(a.id());
    assertThatThrownBy(()->anniversaries.edit(circleId,a.id(),friend.id,new Edit("改动","",a.occurredOn(),0L))).isInstanceOf(ApiException.class);
    anniversaries.edit(circleId,a.id(),owner.id,new Edit("新的旅行名","",a.occurredOn(),0L));
    assertThatThrownBy(()->anniversaries.delete(circleId,a.id(),owner.id,0L)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->anniversaries.detail(circleId,a.id(),outsider.id)).isInstanceOf(ApiException.class);
    var other=circles.create(owner.id,"另一个圈子","","forest").id();
    assertThatThrownBy(()->anniversaries.detail(other,a.id(),owner.id)).isInstanceOf(ApiException.class);
    occasions.set(circleId,a.id(),friend.id,false,new ReminderInput(true,60)); anniversaries.delete(circleId,a.id(),owner.id,1L);
    assertThat(anniversaries.list(circleId,owner.id)).isEmpty();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM occasion_reminder WHERE anniversary_id=?",Long.class,a.id())).isZero();
  }
  private long post(Long author,Long group,String visibility,LocalDate date,boolean hidden) {
    db.update("INSERT INTO post(author_id,circle_id,kind,visibility,title,body,occurred_on,time_label,location,link_url,created_at,updated_at,moderation_hidden) VALUES(?,?,'MEMORY',?,'当天记录','文字',?,'','','',?,?,?)",
      author,group,visibility,date,LocalDateTime.now(Clock.systemUTC()),LocalDateTime.now(Clock.systemUTC()),hidden);
    return db.queryForObject("SELECT MAX(id) FROM post WHERE author_id=?",Long.class,author);
  }
  @Test void historicalRecordsArePaginatedAndNeverExposeSelfHiddenBlockedOrOtherCircleRecords() {
    var a=anniversary(LocalDate.of(2020,5,1));
    for(int i=0;i<14;i++) post(owner.id,circleId,"CIRCLE",LocalDate.of(2021,5,1),false);
    post(owner.id,null,"SELF",LocalDate.of(2021,5,1),false); post(owner.id,circleId,"CIRCLE",LocalDate.of(2021,5,1),true);
    post(owner.id,circleId,"CIRCLE",LocalDate.of(2021,5,2),false); post(owner.id,circleId,"CIRCLE",LocalDate.of(2099,5,1),false);
    var first=anniversaries.memories(circleId,a.id(),friend.id,null); assertThat(first.items()).hasSize(12); assertThat(first.nextCursor()).isNotNull();
    assertThat(anniversaries.memories(circleId,a.id(),friend.id,first.nextCursor()).items()).hasSize(2);
    var mine=anniversary(LocalDate.of(2020,5,1));
    db.update("UPDATE circle_anniversary SET creator_id=? WHERE id=?",friend.id,mine.id());
    blocks.add(friend.id,owner.id); assertThat(anniversaries.memories(circleId,mine.id(),friend.id,null).items()).isEmpty();
  }
  @Test void calendarUsesStableUidEscapingFoldingAndPersonalAlarm() {
    var a=anniversary(LocalDate.of(2020,2,29));
    anniversaries.edit(circleId,a.id(),owner.id,new Edit("春天;相聚,再见","中文段落".repeat(40)+"\n下一行",a.occurredOn(),0L));
    occasions.set(circleId,a.id(),friend.id,false,new ReminderInput(true,1440));
    var text=OccasionCalendar.anniversary(anniversaries.detail(circleId,a.id(),friend.id));
    assertThat(text).contains("UID:anniversary-"+a.id()+"@between.local","RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1","TRIGGER:-PT1440M","SEQUENCE:1");
    assertThat(text.replace("\r\n ","")).contains("SUMMARY:春天\\;相聚\\,再见","\\n下一行");
    for(String line:text.split("\r\n")) assertThat(line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75);
    assertThat(OccasionCalendar.anniversary(anniversaries.detail(circleId,a.id(),owner.id))).doesNotContain("VALARM");
  }
  @Test void newEndpointsRequireMembershipAndCsrf() throws Exception {
    var a=activity(null); var d=anniversary(LocalDate.of(2020,3,3));
    String path="/api/circles/"+circleId;
    mvc.perform(get(path+"/activities/"+a.id()+"/calendar")).andExpect(status().isUnauthorized());
    mvc.perform(get(path+"/anniversaries/"+d.id()+"/calendar").with(user(principal(outsider)))).andExpect(status().isNotFound());
    mvc.perform(get(path+"/anniversaries/"+d.id()+"/memories").with(user(principal(outsider)))).andExpect(status().isNotFound());
    mvc.perform(put(path+"/activities/"+a.id()+"/reminder").with(user(principal(friend))).contentType("application/json").content("{\"enabled\":true,\"minutesBefore\":60}")).andExpect(status().isForbidden());
    mvc.perform(put(path+"/anniversaries/"+d.id()+"/reminder").with(user(principal(outsider))).with(csrf()).contentType("application/json").content("{\"enabled\":true,\"minutesBefore\":60}")).andExpect(status().isNotFound());
    mvc.perform(get(path+"/activities/"+a.id()+"/calendar").with(user(principal(friend)))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","private, no-store"));
  }
}
