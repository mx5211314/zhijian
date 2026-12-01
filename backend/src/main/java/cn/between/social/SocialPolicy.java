package cn.between.social;

import cn.between.common.ApiException;
import cn.between.domain.AppUser;
import cn.between.persistence.AppUserMapper;
import cn.between.safety.BlockPolicy;
import static cn.between.social.SocialContracts.*;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class SocialPolicy {
  private final SocialRepository db;
  private final AppUserMapper users;
  private final BlockPolicy blocks;
  public SocialPolicy(SocialRepository db, AppUserMapper users, BlockPolicy blocks) { this.db=db; this.users=users; this.blocks=blocks; }
  public record Identity(Long userId, String authorKey) {}
  public record Preferences(Long userId, String receiveMode, String interests) {}
  public LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  public void lock(Long... ids) {
    for (Long id : new TreeSet<>(Arrays.asList(ids))) if (id == null || users.lockById(id)==null) throw ApiException.notFound();
  }
  public boolean visible(Long a, Long b) { return blocks.visible(a,b); }
  public AppUser user(Long id) { var u=users.selectById(id); if(u==null) throw ApiException.notFound(); return u; }
  public Person person(Long id) { var u=user(id); return new Person(u.id,u.displayName,u.avatarColor); }
  public boolean circleFriends(Long a, Long b) {
    return db.count("SELECT COUNT(*) FROM circle_member m JOIN circle_member n ON n.circle_id=m.circle_id JOIN circle c ON c.id=m.circle_id WHERE m.user_id=? AND n.user_id=? AND c.status='ACTIVE'",a,b)>0;
  }
  public String ensureIdentity(Long id) {
    var row=db.one(Identity.class,"SELECT * FROM social_identity WHERE user_id=?",id);
    if(row!=null) return row.authorKey();
    var key=UUID.randomUUID().toString();
    db.update("INSERT INTO social_identity(user_id,author_key) VALUES(?,?)",id,key);
    return key;
  }
  public Long authorId(String key) {
    if(key==null || !key.matches("[0-9a-f-]{36}")) throw ApiException.notFound();
    var row=db.one(Identity.class,"SELECT * FROM social_identity WHERE author_key=?",key);
    if(row==null) throw ApiException.notFound(); return row.userId();
  }
  public Author author(Long id,Long viewer) {
    var identity=db.one(Identity.class,"SELECT * FROM social_identity WHERE user_id=?",id);
    if(identity==null || !visible(viewer,id)) throw ApiException.notFound();
    var u=user(id);
    return new Author(identity.authorKey(),u.displayName,u.avatarColor,following(viewer,id),id.equals(viewer));
  }
  public boolean following(Long viewer,Long author) { return db.count("SELECT COUNT(*) FROM author_follow WHERE user_id=? AND author_id=?",viewer,author)>0; }
  public Preference preference(Long id) {
    var row=db.one(Preferences.class,"SELECT * FROM social_preference WHERE user_id=?",id);
    return row==null ? new Preference("REQUESTS",List.of()) : new Preference(row.receiveMode(),tags(row.interests()));
  }
  public void ensurePreference(Long id) { if(db.count("SELECT COUNT(*) FROM social_preference WHERE user_id=?",id)==0) db.update("INSERT INTO social_preference(user_id) VALUES(?)",id); }
  public List<String> tags(String value) { return value==null || value.isBlank() ? List.of() : List.of(value.split("[|]")); }
  public String tags(List<String> values) {
    if(values==null || values.size()>5) throw ApiException.bad("最多填写 5 个兴趣标签");
    var result=new LinkedHashSet<String>();
    for(var value:values) {
      if(value==null || value.isBlank() || value.strip().length()>24 || value.contains("|") || value.codePoints().anyMatch(Character::isISOControl)) throw ApiException.bad("标签应为 1—24 字，不能包含竖线或控制字符");
      result.add(value.strip().toLowerCase(Locale.ROOT));
    }
    return String.join("|",result);
  }
  public void mode(String mode) { if(!Set.of("latest","following","recommended").contains(mode)) throw ApiException.bad("请选择有效的发现方式"); }
  public String search(String text) { if(text==null)return ""; if(text.length()>100)throw ApiException.bad("搜索最多 100 字");return text.strip().toLowerCase(Locale.ROOT); }
  public void cursor(Long cursor) { if(cursor!=null && cursor<1)throw ApiException.bad("分页位置无效"); }
  public ApiException conflict(String message) { return new ApiException(org.springframework.http.HttpStatus.CONFLICT,"SOCIAL_CONFLICT",message); }
  public void limit(boolean over,String message) { if(over)throw new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,"SOCIAL_RATE_LIMIT",message); }
}
