package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import cn.between.auth.MemberPrincipal;
import cn.between.capsule.*;
import cn.between.capsule.CapsuleContracts.*;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties="between.capsules.scheduling-enabled=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class TimeCapsuleIntegrationTest {
  @Autowired CapsuleService service;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired CircleMemberMapper members;
  @Autowired MediaAssetMapper assets;
  @Autowired MediaService media;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner,friend,outsider,unselected; Long circleId;
  @BeforeEach void setup() {
    owner=account("owner");friend=account("friend");outsider=account("outside");unselected=account("unselected");
    circleId=circles.create(owner.id,"胶囊测试","","forest").id();
    circles.addMember(circleId,friend.id,"MEMBER");circles.addMember(circleId,unselected.id,"ADMIN");
  }
  private AppUser account(String name) {
    var user=new AppUser();user.username="cap_"+name+System.nanoTime();user.displayName=name;user.passwordHash="hash";user.avatarColor="sage";user.bio="";user.authVersion=0L;user.createdAt=LocalDateTime.now(Clock.systemUTC());users.insert(user);return user;
  }
  private String key() {return UUID.randomUUID().toString();}
  private MemberPrincipal principal(AppUser user) {return new MemberPrincipal(user.id,user.username,"",0L);}
  private LocalDate tomorrow() {return LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(1);}
  private Create input(String mode,List<String> images) {return new Create(mode,mode.equals("SELF")?null:circleId,mode.equals("SELF")?List.of():List.of(friend.id),"未来的信",tomorrow(),"只有未来才能看到的正文",images,key());}
  private void due(Long id) {db.update("UPDATE time_capsule SET opens_at=? WHERE id=?",LocalDateTime.now(Clock.systemUTC()).minusSeconds(1),id);}
  private MediaAsset image(Long user) {
    var asset=new MediaAsset();asset.id=key();asset.ownerId=user;asset.storageKey=asset.id+".png";asset.contentType="image/png";asset.fileSize=20L;asset.width=1;asset.height=1;asset.createdAt=LocalDateTime.now(Clock.systemUTC());assets.insert(asset);return asset;
  }
  @Test void sealedResponsesNeverContainBodyOrImageIdsEvenForAuthor() throws Exception {
    var image=image(owner.id);var capsule=service.create(owner.id,input("GROUP",List.of(image.id)));
    assertThat(capsule.entries()).isEmpty();assertThat(capsule.mySealed()).isTrue();
    for(var user:List.of(owner,friend)) {
      var detail=service.detail(capsule.id(),user.id);assertThat(detail.entries()).isEmpty();assertThat(detail.opened()).isFalse();
      mvc.perform(get("/api/capsules/"+capsule.id()).with(user(principal(user)))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("只有未来才能看到")))).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(image.id))));
      mvc.perform(get("/api/media/"+image.id).with(user(principal(user)))).andExpect(status().isNotFound());
    }
    assertThat(service.list(owner.id,null,"SEALED",null).items()).hasSize(1);
    assertThat(service.list(owner.id,null,"OPENED",null).items()).isEmpty();
  }
  @Test void onlySelectedParticipantsCanReadAndManagersHaveNoOverride() throws Exception {
    var capsule=service.create(owner.id,input("FRIENDS",List.of()));due(capsule.id());
    for(var user:List.of(outsider,unselected)) {
      assertThatThrownBy(()->service.detail(capsule.id(),user.id)).isInstanceOf(ApiException.class);
      assertThat(service.list(user.id,null,"ALL",null).items()).isEmpty();
      mvc.perform(get("/api/capsules/"+capsule.id()).with(user(principal(user)))).andExpect(status().isNotFound());
    }
    assertThat(service.detail(capsule.id(),friend.id).entries()).hasSize(1);
    var self=service.create(owner.id,input("SELF",List.of()));due(self.id());
    assertThatThrownBy(()->service.detail(self.id(),friend.id)).isInstanceOf(ApiException.class);
  }
  @Test void coSealingIsPrivateImmutableAndOpensWithOriginalDates() {
    var photo=image(friend.id);var capsule=service.create(owner.id,input("GROUP",List.of()));
    assertThat(service.detail(capsule.id(),friend.id).canContribute()).isTrue();
    var sealed=service.seal(capsule.id(),friend.id,new Seal("朋友从自己的角度写的话",List.of(photo.id),key()));
    assertThat(sealed.entries()).isEmpty();assertThat(sealed.sealedCount()).isEqualTo(2);assertThat(sealed.canContribute()).isFalse();
    var sealedAt=db.queryForObject("SELECT sealed_at FROM capsule_entry WHERE capsule_id=? AND author_id=?",LocalDateTime.class,capsule.id(),friend.id);
    assertThatThrownBy(()->service.seal(capsule.id(),friend.id,new Seal("覆盖",List.of(),key()))).isInstanceOf(ApiException.class);
    due(capsule.id());var opened=service.detail(capsule.id(),owner.id);
    assertThat(opened.opened()).isTrue();assertThat(opened.entries()).hasSize(2);
    var entry=opened.entries().stream().filter(e->e.author().id().equals(friend.id)).findFirst().orElseThrow();
    assertThat(entry.body()).isEqualTo("朋友从自己的角度写的话");assertThat(entry.sealedAt().toLocalDateTime()).isEqualTo(sealedAt);
    assertThat(entry.images()).extracting(i->i.id()).containsExactly(photo.id);assertThat(media.readable(photo.id,owner.id)).isNotNull();
  }
  @Test void recipientsCannotContributeToGiftAndNobodyCanContributeAfterOpening() {
    var gift=service.create(owner.id,input("FRIENDS",List.of()));
    assertThatThrownBy(()->service.seal(gift.id(),friend.id,new Seal("我的",List.of(),key()))).isInstanceOf(ApiException.class);
    var group=service.create(owner.id,input("GROUP",List.of()));due(group.id());
    assertThatThrownBy(()->service.seal(group.id(),friend.id,new Seal("迟到",List.of(),key()))).isInstanceOf(ApiException.class);
    assertThat(service.detail(group.id(),owner.id).entries()).hasSize(1);
  }
  @Test void leavingAndRejoiningDoesNotRestoreOldContentMediaOrNotices() {
    var image=image(owner.id);var capsule=service.create(owner.id,input("GROUP",List.of(image.id)));due(capsule.id());service.dispatch();
    db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circleId,friend.id);
    assertThat(service.notices(friend.id)).isEmpty();assertThatThrownBy(()->service.detail(capsule.id(),friend.id)).isInstanceOf(ApiException.class);
    circles.addMember(circleId,friend.id,"MEMBER");
    assertThat(service.list(friend.id,null,"ALL",null).items()).isEmpty();
    assertThatThrownBy(()->media.readable(image.id,friend.id)).isInstanceOf(ApiException.class);
    assertThat(service.notices(friend.id)).isEmpty();
  }
  @Test void blockHidesCapsuleAndItsMediaAndNotices() {
    var image=image(owner.id);var capsule=service.create(owner.id,input("GROUP",List.of(image.id)));due(capsule.id());service.dispatch();
    blocks.add(friend.id,owner.id);
    assertThat(service.list(friend.id,null,"ALL",null).items()).isEmpty();assertThat(service.notices(friend.id)).isEmpty();
    assertThatThrownBy(()->service.detail(capsule.id(),friend.id)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->media.readable(image.id,friend.id)).isInstanceOf(ApiException.class);
    assertThat(service.recipients(circleId,owner.id)).extracting(u->u.id()).doesNotContain(friend.id);
  }
  @Test void requestKeysRetrySafelyAndRejectChangedContent() {
    var input=input("GROUP",List.of());var capsule=service.create(owner.id,input);
    assertThat(service.create(owner.id,input).id()).isEqualTo(capsule.id());
    var changed=new Create(input.mode(),input.circleId(),input.recipientIds(),"改标题",input.opensOn(),input.body(),input.mediaIds(),input.requestKey());
    assertThatThrownBy(()->service.create(owner.id,changed)).isInstanceOf(ApiException.class);
    var seal=new Seal("同一次封存",List.of(),key());service.seal(capsule.id(),friend.id,seal);service.seal(capsule.id(),friend.id,seal);
    assertThatThrownBy(()->service.seal(capsule.id(),friend.id,new Seal("更改正文",List.of(),seal.requestKey()))).isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM capsule_entry WHERE capsule_id=?",Long.class,capsule.id())).isEqualTo(2);
  }
  @Test void rejectsInvalidDatesRecipientsAndEmptyEntriesWithoutLeavingRows() {
    var template=input("GROUP",List.of());
    for(var date:List.of(tomorrow().minusDays(1),tomorrow().plusYears(11))) assertThatThrownBy(()->service.create(owner.id,new Create("GROUP",circleId,List.of(friend.id),"标题",date,"文字",List.of(),key()))).isInstanceOf(ApiException.class);
    for(var recipients:List.of(List.of(outsider.id),List.of(owner.id),List.of(friend.id,friend.id),List.<Long>of())) assertThatThrownBy(()->service.create(owner.id,new Create("GROUP",circleId,recipients,"标题",tomorrow(),"文字",List.of(),key()))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.create(owner.id,new Create("SELF",null,List.of(),"标题",tomorrow()," ",List.of(),key()))).isInstanceOf(ApiException.class);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM time_capsule WHERE creator_id=?",Long.class,owner.id)).isZero();
    var created=service.create(owner.id,template);assertThat(created.opensAt().toInstant()).isEqualTo(tomorrow().atStartOfDay(ZoneId.of("Asia/Shanghai")).toInstant());
  }
  @Test void capsuleImagesAreExclusiveAndDoNotConsumePendingQuota() {
    var image=image(owner.id);var capsule=service.create(owner.id,input("SELF",List.of(image.id)));
    assertThat(assets.ownerUsage(owner.id).pending()).isZero();assertThat(assets.ownerUsage(owner.id).bytes()).isEqualTo(20);
    assertThatThrownBy(()->media.attach(owner.id,1L,null,List.of(image.id))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->media.setAvatar(owner.id,null,image.id)).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.create(friend.id,input("SELF",List.of(image.id)))).isInstanceOf(ApiException.class);
    assertThat(assets.selectById(image.id).capsuleEntryId).isNotNull();assertThat(service.detail(capsule.id(),owner.id).entries()).isEmpty();
  }
  @Test void openingNoticesAreDurableDeduplicatedAndReadScopeIsRestricted() {
    var capsule=service.create(owner.id,input("GROUP",List.of()));
    assertThat(service.notices(friend.id)).extracting(Notice::kind).containsExactly("INVITED");
    service.dispatch();assertThat(service.notices(owner.id)).isEmpty();due(capsule.id());service.dispatch();service.dispatch();
    assertThat(service.notices(owner.id)).extracting(Notice::kind).containsExactly("OPENED");
    assertThat(service.notices(friend.id)).extracting(Notice::kind).containsExactly("OPENED","INVITED");
    var ids=service.notices(friend.id).stream().map(Notice::id).toList();
    service.read(owner.id,ids);assertThat(service.notices(friend.id)).allMatch(n->!n.read());
    service.read(friend.id,List.of(ids.getFirst()));assertThat(service.notices(friend.id).getFirst().read()).isTrue();assertThat(service.notices(friend.id).getLast().read()).isFalse();
  }
  @Test void archivedCirclesKeepReadingAndRemindersButRejectNewContent() {
    var capsule=service.create(owner.id,input("GROUP",List.of()));circles.archive(circleId,owner.id);
    assertThat(service.detail(capsule.id(),friend.id).canContribute()).isFalse();
    assertThatThrownBy(()->service.create(owner.id,input("GROUP",List.of()))).isInstanceOf(ApiException.class);
    assertThatThrownBy(()->service.seal(capsule.id(),friend.id,new Seal("不能追加",List.of(),key()))).isInstanceOf(ApiException.class);
    due(capsule.id());service.dispatch();assertThat(service.detail(capsule.id(),friend.id).entries()).hasSize(1);assertThat(service.notices(friend.id)).anyMatch(n->n.kind().equals("OPENED"));
  }
  @Test void apiRequiresAuthenticationCsrfAndValidInputs() throws Exception {
    mvc.perform(get("/api/capsules")).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/capsules").with(user(principal(owner))).contentType("application/json").content(json.writeValueAsString(input("SELF",List.of())))).andExpect(status().isForbidden());
    mvc.perform(post("/api/capsules").with(user(principal(owner))).with(csrf()).contentType("application/json").content("{}")).andExpect(status().isBadRequest());
    mvc.perform(post("/api/capsules").with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input("SELF",List.of())))).andExpect(status().isOk()).andExpect(jsonPath("$.entries").isEmpty());
  }
}
