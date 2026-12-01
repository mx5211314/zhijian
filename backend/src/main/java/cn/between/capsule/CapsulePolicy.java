package cn.between.capsule;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.persistence.CircleMemberMapper;
import cn.between.safety.BlockPolicy;
import java.time.*;
import org.springframework.stereotype.Service;

@Service
public class CapsulePolicy {
  static final ZoneId ZONE=ZoneId.of("Asia/Shanghai");
  // 成员主键绑定本次入圈，离开再加入不会恢复旧胶囊资格。
  static final String VISIBLE="""
    FROM time_capsule c JOIN capsule_participant p ON p.capsule_id=c.id
    WHERE p.user_id=? AND (c.circle_id IS NULL OR EXISTS(
      SELECT 1 FROM circle_member m WHERE m.id=p.member_id AND m.circle_id=c.circle_id AND m.user_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM user_block b WHERE
      (b.user_id=p.user_id AND b.blocked_user_id=c.creator_id) OR (b.blocked_user_id=p.user_id AND b.user_id=c.creator_id))
    """;
  private final CapsuleStore store;
  private final CircleMemberMapper members;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  public CapsulePolicy(CapsuleStore store,CircleMemberMapper members,AccessPolicy access,BlockPolicy blocks) {this.store=store;this.members=members;this.access=access;this.blocks=blocks;}
  CapsuleStore.Row require(Long id,Long user) {
    var row=store.find(id,false);
    if(row==null || !visible(row,user)) throw ApiException.notFound();
    return row;
  }
  boolean visible(CapsuleStore.Row row,Long user) {
    return blocks.visible(user,row.creatorId()) && store.people(row.id()).stream().anyMatch(p->p.userId().equals(user)&&active(row,p));
  }
  boolean active(CapsuleStore.Row row,CapsuleStore.Person person) {
    if(row.circleId()==null) return row.creatorId().equals(person.userId());
    if(person.memberId()==null) return false;
    var member=members.selectById(person.memberId());
    return member!=null && member.circleId.equals(row.circleId()) && member.userId.equals(person.userId());
  }
  public void requireMedia(Long entryId,Long viewer) {
    var rows=store.jdbc().query("SELECT capsule_id,author_id FROM capsule_entry WHERE id=?",(rs,n)->new Long[]{rs.getLong(1),rs.getLong(2)},entryId);
    if(rows.isEmpty()) throw ApiException.notFound();
    var entry=rows.getFirst();
    var row=require(entry[0],viewer);
    if(row.opensAt().isAfter(now()) || !blocks.visible(viewer,entry[1])) throw ApiException.notFound();
  }
  boolean authorVisible(Long viewer,Long author) {return blocks.visible(viewer,author);}
  void writable(CapsuleStore.Row row,Long user) { if(row.circleId()!=null) access.requireActive(row.circleId(),user); }
  static LocalDateTime now() {return LocalDateTime.now(Clock.systemUTC());}
}
