package cn.between;

import static cn.between.shareditem.SharedItemContracts.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import cn.between.shareditem.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.time.*;
import java.util.*;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties="between.shared-items.scheduling-enabled=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SharedItemsIntegrationTest {
  @Autowired SharedItemService service;
  @Autowired SharedItemReminderService reminders;
  @Autowired CircleService circles;
  @Autowired AppUserMapper users;
  @Autowired SharedItemMapper itemRows;
  @Autowired SharedItemLoanMapper loanRows;
  @Autowired SharedItemHandoverMapper handoverRows;
  @Autowired SharedItemPhotoMapper photoRows;
  @Autowired BlockService blocks;
  @Autowired JdbcTemplate db;
  @Autowired ObjectMapper json;
  @Autowired MockMvc mvc;
  AppUser owner, borrower, custodian, stranger, friend;
  Long circleId, otherId;

  @BeforeEach void setup() {
    owner=account("物主"); borrower=account("借用人"); custodian=account("保管人"); stranger=account("圈外人"); friend=account("其他圈友");
    circleId=circles.create(owner.id,"朋友的共享物品","","forest").id();
    circles.addMember(circleId,borrower.id,"MEMBER"); circles.addMember(circleId,custodian.id,"MEMBER"); circles.addMember(circleId,friend.id,"ADMIN");
    otherId=circles.create(owner.id,"另一个圈子","","forest").id();
  }
  AppUser account(String name) {
    var u=new AppUser(); u.username="loan_"+UUID.randomUUID().toString().replace("-","").substring(0,15); u.displayName=name;
    u.passwordHash="test"; u.avatarColor="sage"; u.bio=""; u.authVersion=0L; u.createdAt=SharedItemService.now(); users.insert(u); return u;
  }
  String key() { return UUID.randomUUID().toString(); }
  LocalDate today() { return SharedItemService.today(); }
  MockMultipartFile photo() throws IOException {
    var bytes=new ByteArrayOutputStream(); ImageIO.write(new BufferedImage(8,8,BufferedImage.TYPE_INT_RGB),"png",bytes);
    return new MockMultipartFile("photos","物品.png","image/png",bytes.toByteArray());
  }
  ItemView create() throws IOException { return service.create(circleId,owner.id,new Registration("露营相机","含充电器和镜头盖",custodian.id,key()),List.of(photo())); }
  LoanView apply(ItemView item) { return service.apply(circleId,item.id(),borrower.id,new Application(today(),today().plusDays(2),"周末露营用",key())); }
  LoanView approve(ItemView item, LoanView loan) { return service.decide(circleId,item.id(),loan.id(),owner.id,new Decision(true,loan.revision())); }
  LoanView out(ItemView item, LoanView loan) throws IOException { return service.handover(circleId,item.id(),loan.id(),custodian.id,new Handover("OUT","配件齐全，镜头无划痕",loan.revision(),key()),List.of(photo())); }
  @FunctionalInterface interface Checked { void run() throws Exception; }
  void code(Checked action, HttpStatus expected) { assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class,e->assertThat(e.status).isEqualTo(expected)); }

  @Test void fullBorrowingFlowWithCustodianPhotosAndExtension() throws Exception {
    var item=create(); assertThat(item.status()).isEqualTo("AVAILABLE"); assertThat(item.photos()).hasSize(1);
    assertThat(service.detail(circleId,item.id(),borrower.id).item().canApply()).isTrue();
    var loan=apply(item); assertThat(loan.status()).isEqualTo("PENDING");
    loan=approve(item,loan); assertThat(service.detail(circleId,item.id(),friend.id).item().status()).isEqualTo("RESERVED");
    loan=out(item,loan); assertThat(loan.status()).isEqualTo("BORROWED");
    loan=service.extend(circleId,item.id(),loan.id(),owner.id,new Extension(today().plusDays(5),"露营延长两天",loan.revision()));
    assertThat(loan.dueOn()).isEqualTo(today().plusDays(5));
    loan=service.handover(circleId,item.id(),loan.id(),owner.id,new Handover("RETURN","已收到，相机和配件完好",loan.revision(),key()),List.of(photo()));
    assertThat(loan.status()).isEqualTo("RETURNED");
    var detail=service.detail(circleId,item.id(),borrower.id);
    assertThat(detail.item().status()).isEqualTo("AVAILABLE");
    assertThat(detail.handovers()).extracting(HandoverView::kind).containsExactly("RETURN","EXTEND","OUT");
    assertThat(detail.handovers().getLast().photos()).hasSize(1);
    var image=detail.handovers().getLast().photos().getFirst();
    assertThat(service.photo(circleId,item.id(),image.id(),borrower.id).contentType()).isEqualTo("image/png");
    assertThat(service.notices(borrower.id,circleId)).extracting(NoticeView::kind).contains("APPROVED","BORROWED","EXTENDED","RETURNED");
  }

  @Test void onlyOwnerDecidesAndOnlyOwnerOrCustodianConfirmsHandover() throws Exception {
    var item=create(); var loan=apply(item);
    code(()->service.decide(circleId,item.id(),loan.id(),custodian.id,new Decision(true,0L)),HttpStatus.FORBIDDEN);
    code(()->service.decide(circleId,item.id(),loan.id(),friend.id,new Decision(true,0L)),HttpStatus.FORBIDDEN);
    var approved=approve(item,loan);
    code(()->service.handover(circleId,item.id(),loan.id(),borrower.id,new Handover("OUT","自行领取",approved.revision(),key()),List.of()),HttpStatus.FORBIDDEN);
    var borrowed=out(item,approved);
    code(()->service.handover(circleId,item.id(),loan.id(),borrower.id,new Handover("RETURN","自称已还",borrowed.revision(),key()),List.of()),HttpStatus.FORBIDDEN);
    code(()->service.extend(circleId,item.id(),loan.id(),custodian.id,new Extension(today().plusDays(9),"延期",borrowed.revision())),HttpStatus.FORBIDDEN);
  }

  @Test void ordinaryCircleMembersCannotReadOtherPeoplesApplicationsOrProofPhotos() throws Exception {
    var item=create(); var loan=out(item,approve(item,apply(item)));
    var proof=service.detail(circleId,item.id(),borrower.id).handovers().getFirst().photos().getFirst();
    assertThat(service.detail(circleId,item.id(),friend.id).loans()).isEmpty();
    assertThat(service.detail(circleId,item.id(),friend.id).handovers()).isEmpty();
    code(()->service.photo(circleId,item.id(),proof.id(),friend.id),HttpStatus.NOT_FOUND);
    code(()->service.cancel(circleId,item.id(),loan.id(),friend.id,new Version(loan.revision())),HttpStatus.NOT_FOUND);
    assertThat(service.photo(circleId,item.id(),item.photos().getFirst().id(),friend.id).resource()).isNotNull();
  }

  @Test void outsidersCrossCircleAndFormerMembersCannotReadRecordsPhotosOrNotices() throws Exception {
    var item=create(); apply(item);
    var notice=service.notices(owner.id,circleId).getFirst();
    code(()->service.detail(circleId,item.id(),stranger.id),HttpStatus.NOT_FOUND);
    code(()->service.detail(otherId,item.id(),owner.id),HttpStatus.NOT_FOUND);
    code(()->service.photo(circleId,item.id(),item.photos().getFirst().id(),stranger.id),HttpStatus.NOT_FOUND);
    code(()->service.photo(otherId,item.id(),item.photos().getFirst().id(),owner.id),HttpStatus.NOT_FOUND);
    code(()->service.readNotice(borrower.id,notice.id()),HttpStatus.NOT_FOUND);
    circles.removeMember(circleId,borrower.id,owner.id, "测试操作原因");
    code(()->service.detail(circleId,item.id(),borrower.id),HttpStatus.NOT_FOUND);
    code(()->service.photo(circleId,item.id(),item.photos().getFirst().id(),borrower.id),HttpStatus.NOT_FOUND);
    assertThat(service.notices(borrower.id,null)).isEmpty();
  }

  @Test void bidirectionalBlockHidesListsDetailsPhotosAndReminders() throws Exception {
    var item=create(); var loan=approve(item,apply(item));
    var notice=service.notices(borrower.id,circleId).getFirst();
    blocks.add(owner.id,borrower.id);
    assertThat(service.list(circleId,borrower.id,"all",null,null).items()).isEmpty();
    code(()->service.detail(circleId,item.id(),borrower.id),HttpStatus.NOT_FOUND);
    code(()->service.photo(circleId,item.id(),item.photos().getFirst().id(),borrower.id),HttpStatus.NOT_FOUND);
    code(()->service.readNotice(borrower.id,notice.id()),HttpStatus.NOT_FOUND);
    assertThat(service.notices(borrower.id,null)).isEmpty();
    code(()->service.handover(circleId,item.id(),loan.id(),custodian.id,new Handover("OUT","不能向屏蔽用户出借",loan.revision(),key()),List.of()),HttpStatus.BAD_REQUEST);
  }

  @Test void cannotApproveTwoBorrowersAndCancellingReservationReleasesIt() throws Exception {
    var item=create(); var a=apply(item);
    var b=service.apply(circleId,item.id(),friend.id,new Application(today(),today().plusDays(1),"备用申请",key()));
    var approved=approve(item,a);
    code(()->approve(item,b),HttpStatus.CONFLICT);
    service.cancel(circleId,item.id(),a.id(),borrower.id,new Version(approved.revision()));
    assertThat(approve(item,b).status()).isEqualTo("APPROVED");
  }

  @Test void createApplyAndHandoverRetryAreIdempotentAndDifferentPayloadConflicts() throws Exception {
    var createKey=key(); var input=new Registration("相机","说明",owner.id,createKey);
    var a=service.create(circleId,owner.id,input,List.of(photo())); var b=service.create(circleId,owner.id,input,List.of(photo()));
    assertThat(a.id()).isEqualTo(b.id());
    code(()->service.create(circleId,owner.id,new Registration("另一台相机","说明",owner.id,createKey),List.of(photo())),HttpStatus.CONFLICT);
    var application=new Application(today(),today().plusDays(2),"说明",key());
    var loan=service.apply(circleId,a.id(),borrower.id,application);
    assertThat(service.apply(circleId,a.id(),borrower.id,application).id()).isEqualTo(loan.id());
    code(()->service.apply(circleId,a.id(),borrower.id,new Application(today(),today().plusDays(3),"说明",application.requestKey())),HttpStatus.CONFLICT);
    loan=approve(a,loan); var h=new Handover("OUT","镜头完整",loan.revision(),key());
    var first=service.handover(circleId,a.id(),loan.id(),owner.id,h,List.of(photo()));
    var retry=service.handover(circleId,a.id(),loan.id(),owner.id,h,List.of(photo()));
    assertThat(first.revision()).isEqualTo(retry.revision());
    assertThat(service.detail(circleId,a.id(),owner.id).handovers()).hasSize(1);
  }

  @Test void versionsGuardEditsDecisionsAndHandover() throws Exception {
    var item=create(); var loan=apply(item); var approved=approve(item,loan);
    code(()->approve(item,loan),HttpStatus.CONFLICT);
    code(()->service.handover(circleId,item.id(),loan.id(),owner.id,new Handover("OUT","旧版本",loan.revision(),key()),List.of()),HttpStatus.CONFLICT);
    assertThat(approved.revision()).isEqualTo(1);
    service.edit(circleId,item.id(),owner.id,new Edit("新名字","说明",custodian.id,0L,false),List.of());
    code(()->service.edit(circleId,item.id(),owner.id,new Edit("覆盖","说明",custodian.id,0L,false),List.of()),HttpStatus.CONFLICT);
    code(()->service.delete(circleId,item.id(),owner.id,0L),HttpStatus.CONFLICT);
  }

  @Test void noReturnBeforeBorrowAndNoCancellationAfterHandover() throws Exception {
    var item=create(); var pending=apply(item);
    code(()->service.handover(circleId,item.id(),pending.id(),owner.id,new Handover("RETURN","尚未借出",0L,key()),List.of()),HttpStatus.CONFLICT);
    var borrowed=out(item,approve(item,pending));
    code(()->service.cancel(circleId,item.id(),borrowed.id(),borrower.id,new Version(borrowed.revision())),HttpStatus.CONFLICT);
    code(()->service.apply(circleId,item.id(),friend.id,new Application(today(),today().plusDays(2),"新申请",key())),HttpStatus.CONFLICT);
  }

  @Test void validateDatesCustodianAndPhotoContents() throws Exception {
    var item=create();
    code(()->service.apply(circleId,item.id(),borrower.id,new Application(today().minusDays(1),today(),"",key())),HttpStatus.BAD_REQUEST);
    code(()->service.apply(circleId,item.id(),borrower.id,new Application(today(),today().minusDays(1),"",key())),HttpStatus.BAD_REQUEST);
    code(()->service.apply(circleId,item.id(),owner.id,new Application(today(),today(),"",key())),HttpStatus.BAD_REQUEST);
    code(()->service.create(circleId,owner.id,new Registration("帐篷","",stranger.id,key()),List.of()),HttpStatus.BAD_REQUEST);
    code(()->service.create(circleId,owner.id,new Registration("假图","",owner.id,key()),List.of(new MockMultipartFile("photos","a.png","image/png","hello".getBytes()))),HttpStatus.BAD_REQUEST);
    code(()->service.create(circleId,owner.id,new Registration("过多照片","",owner.id,key()),List.of(photo(),photo(),photo(),photo())),HttpStatus.BAD_REQUEST);
    var loan=approve(item,apply(item));
    code(()->service.extend(circleId,item.id(),loan.id(),owner.id,new Extension(loan.dueOn(),"没有延长",loan.revision())),HttpStatus.BAD_REQUEST);
  }

  @Test void futureStartRequiresWaitingAndCustodianChangesRequireCompletedLoan() throws Exception {
    var item=create(); var loan=service.apply(circleId,item.id(),borrower.id,new Application(today().plusDays(1),today().plusDays(2),"明天取",key()));
    var approved=approve(item,loan);
    code(()->service.handover(circleId,item.id(),approved.id(),owner.id,new Handover("OUT","提前取",approved.revision(),key()),List.of()),HttpStatus.BAD_REQUEST);
    code(()->service.edit(circleId,item.id(),owner.id,new Edit(item.name(),item.description(),owner.id,0L,false),List.of()),HttpStatus.CONFLICT);
  }

  @Test void archivedCircleIsReadOnlyAndLeavingCustodianPausesNewLoans() throws Exception {
    var item=create(); circles.removeMember(circleId,custodian.id,owner.id, "测试操作原因");
    assertThat(service.detail(circleId,item.id(),borrower.id).item().status()).isEqualTo("UNAVAILABLE");
    code(()->apply(item),HttpStatus.BAD_REQUEST);
    service.edit(circleId,item.id(),owner.id,new Edit(item.name(),item.description(),owner.id,0L,false),List.of());
    circles.archive(circleId,owner.id);
    assertThat(service.detail(circleId,item.id(),borrower.id).item().canApply()).isFalse();
    code(()->apply(item),HttpStatus.BAD_REQUEST);
    code(()->service.create(circleId,owner.id,new Registration("书","",owner.id,key()),List.of()),HttpStatus.BAD_REQUEST);
  }

  @Test void removalRequiresNoActiveApplicationsAndPhotoReplacementKeepsProofPhotos() throws Exception {
    var item=create(); var loan=apply(item);
    code(()->service.delete(circleId,item.id(),owner.id,0L),HttpStatus.CONFLICT);
    var borrowed=out(item,approve(item,loan));
    var proof=service.detail(circleId,item.id(),owner.id).handovers().getFirst().photos().getFirst();
    var oldPhoto=item.photos().getFirst();
    var edited=service.edit(circleId,item.id(),owner.id,new Edit(item.name(),"补充说明",custodian.id,0L,true),List.of(photo()));
    code(()->service.photo(circleId,item.id(),oldPhoto.id(),owner.id),HttpStatus.NOT_FOUND);
    assertThat(service.photo(circleId,item.id(),proof.id(),borrower.id)).isNotNull();
    service.handover(circleId,item.id(),loan.id(),owner.id,new Handover("RETURN","完好归还",borrowed.revision(),key()),List.of());
    service.delete(circleId,item.id(),owner.id,edited.revision());
    code(()->service.detail(circleId,item.id(),borrower.id),HttpStatus.NOT_FOUND);
    code(()->service.photo(circleId,item.id(),proof.id(),borrower.id),HttpStatus.NOT_FOUND);
    assertThat(service.notices(borrower.id,circleId)).isEmpty();
  }

  @Test void dueRemindersAreOncePerRecipientAndDateAndOldReminderDisappearsAfterExtension() throws Exception {
    var item=create(); var loan=out(item,approve(item,apply(item)));
    var instant=loan.dueOn().atStartOfDay(ZoneId.of("Asia/Shanghai")).toInstant();
    reminders.dispatch(instant.minusSeconds(1));
    assertThat(service.notices(borrower.id,circleId)).noneMatch(n->n.kind().equals("DUE"));
    reminders.dispatch(instant); reminders.dispatch(instant.plusSeconds(60));
    assertThat(service.notices(borrower.id,circleId).stream().filter(n->n.kind().equals("DUE"))).hasSize(1);
    assertThat(service.notices(owner.id,circleId).stream().filter(n->n.kind().equals("DUE"))).hasSize(1);
    var extended=service.extend(circleId,item.id(),loan.id(),owner.id,new Extension(loan.dueOn().plusDays(3),"延期",loan.revision()));
    assertThat(service.notices(borrower.id,circleId)).noneMatch(n->n.kind().equals("DUE"));
    reminders.dispatch(extended.dueOn().atStartOfDay(ZoneId.of("Asia/Shanghai")).toInstant());
    assertThat(service.notices(borrower.id,circleId).stream().filter(n->n.kind().equals("DUE"))).hasSize(1);
    service.handover(circleId,item.id(),loan.id(),owner.id,new Handover("RETURN","归还",extended.revision(),key()),List.of());
    assertThat(service.notices(borrower.id,circleId)).noneMatch(n->n.kind().equals("DUE"));
  }

  @Test void formerMembersCannotReadOldNoticesOrReceiveNewReminders() throws Exception {
    var item=create(); var loan=out(item,approve(item,apply(item)));
    var notice=service.notices(borrower.id,circleId).getFirst();
    circles.removeMember(circleId,borrower.id,owner.id, "测试操作原因");
    reminders.dispatch(loan.dueOn().atStartOfDay(ZoneId.of("Asia/Shanghai")).toInstant());
    assertThat(service.notices(borrower.id,null)).isEmpty();
    code(()->service.readNotice(borrower.id,notice.id()),HttpStatus.NOT_FOUND);
  }

  @Test void httpMultipartCsrfValidationAndPrivateImageHeaders() throws Exception {
    var principal=user(new MemberPrincipal(owner.id,owner.username,"test",0L));
    var input=new Registration("接口登记相机","说明",custodian.id,key());
    var data=new MockMultipartFile("data","data.json","application/json",json.writeValueAsBytes(input));
    mvc.perform(multipart("/api/circles/{id}/shared-items",circleId).file(data).with(principal)).andExpect(status().isForbidden());
    var body=mvc.perform(multipart("/api/circles/{id}/shared-items",circleId).file(data).file(photo()).with(principal).with(csrf()))
      .andExpect(status().isOk()).andExpect(header().string("Cache-Control","private, no-store")).andReturn().getResponse().getContentAsString();
    var item=json.readValue(body,ItemView.class);
    mvc.perform(get(item.photos().getFirst().url()).with(principal)).andExpect(status().isOk()).andExpect(content().contentType("image/png"))
      .andExpect(header().string("Cache-Control","private, no-store")).andExpect(header().string("X-Content-Type-Options","nosniff"));
    mvc.perform(post("/api/circles/{circleId}/shared-items/{id}/loans",circleId,item.id()).with(principal).with(csrf())
      .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
  }

  @Test void pausedUploadsRejectItemPhotosWithoutBlockingReadingOrExtension() throws Exception {
    var item=create(); var loan=approve(item,apply(item));
    var principal=user(new MemberPrincipal(owner.id,owner.username,"test",0L));
    db.update("UPDATE site_operations_settings SET enabled=TRUE,mode='PAUSE_UPLOADS',message='暂停上传' WHERE id=1");
    var registration=new MockMultipartFile("data","data.json","application/json",
      json.writeValueAsBytes(new Registration("维护期相机","",custodian.id,key())));
    mvc.perform(multipart("/api/circles/{circleId}/shared-items",circleId)
      .file(registration).file(photo()).with(principal).with(csrf()))
      .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SITE_MAINTENANCE"));
    var edit=new MockMultipartFile("data","data.json","application/json",
      json.writeValueAsBytes(new Edit(item.name(),item.description(),custodian.id,item.revision(),true)));
    mvc.perform(multipart(org.springframework.http.HttpMethod.PATCH,"/api/circles/{circleId}/shared-items/{id}",circleId,item.id())
      .file(edit).file(photo()).with(principal).with(csrf()))
      .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SITE_MAINTENANCE"));
    var handover=new MockMultipartFile("data","data.json","application/json",
      json.writeValueAsBytes(new Handover("OUT","维护期交接",loan.revision(),key())));
    mvc.perform(multipart("/api/circles/{circleId}/shared-items/{id}/loans/{loanId}/handover",circleId,item.id(),loan.id())
      .file(handover).file(photo()).with(principal).with(csrf()))
      .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SITE_MAINTENANCE"));
    assertThat(service.detail(circleId,item.id(),owner.id).loans().getFirst().status()).isEqualTo("APPROVED");
    assertThat(service.detail(circleId,item.id(),owner.id).handovers()).isEmpty();
    assertThat(service.list(circleId,owner.id,"all",null,null).items()).hasSize(1);
    mvc.perform(get(item.photos().getFirst().url()).with(principal)).andExpect(status().isOk());
    mvc.perform(post("/api/circles/{circleId}/shared-items/{id}/loans/{loanId}/extend",circleId,item.id(),loan.id())
      .with(principal).with(csrf()).contentType("application/json")
      .content(json.writeValueAsString(new Extension(loan.dueOn().plusDays(2),"维护期间调整归还日",loan.revision()))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.dueOn").value(loan.dueOn().plusDays(2).toString()));
  }

  @Test void listFiltersLiteralSearchAndPaginationDoNotExposeOtherCircleItems() throws Exception {
    var item=create(); apply(item);
    assertThat(service.list(circleId,borrower.id,"borrowed",null,null).items()).extracting(ItemView::id).contains(item.id());
    assertThat(service.list(circleId,borrower.id,"mine",null,null).items()).isEmpty();
    assertThat(service.list(circleId,owner.id,"all","%",null).items()).isEmpty();
    for(int i=0;i<13;i++) service.create(circleId,owner.id,new Registration("书"+i,"",owner.id,key()),List.of());
    var page=service.list(circleId,owner.id,"all",null,null); assertThat(page.items()).hasSize(12); assertThat(page.nextCursor()).isNotNull();
    assertThat(service.list(circleId,owner.id,"all",null,page.nextCursor()).items()).hasSize(2);
    assertThat(service.list(otherId,owner.id,"all",null,null).items()).isEmpty();
  }
}
