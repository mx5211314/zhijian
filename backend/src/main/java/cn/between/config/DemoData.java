package cn.between.config;

import cn.between.circle.CircleService;
import cn.between.domain.*;
import cn.between.media.MediaStorage;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.io.*;
import java.time.*;
import javax.imageio.ImageIO;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name = "between.demo", havingValue = "true")
public class DemoData implements CommandLineRunner {

  private final AppUserMapper users;
  private final CircleService circles;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final CommentEntryMapper comments;
  private final PostReactionMapper reactions;
  private final BookmarkMapper bookmarks;
  private final NotificationEntryMapper notifications;
  private final MediaAssetMapper assets;
  private final MediaStorage storage;
  private final PasswordEncoder passwords;

  public DemoData(
    AppUserMapper users,
    CircleService circles,
    PostMapper posts,
    ContributionMapper contributions,
    CommentEntryMapper comments,
    PostReactionMapper reactions,
    BookmarkMapper bookmarks,
    NotificationEntryMapper notifications,
    MediaAssetMapper assets,
    MediaStorage storage,
    PasswordEncoder passwords
  ) {
    this.users = users;
    this.circles = circles;
    this.posts = posts;
    this.contributions = contributions;
    this.comments = comments;
    this.reactions = reactions;
    this.bookmarks = bookmarks;
    this.notifications = notifications;
    this.assets = assets;
    this.storage = storage;
    this.passwords = passwords;
  }

  @Override
  @Transactional
  public void run(String... args) throws Exception {
    if (users.selectCount(new QueryWrapper<>()) > 0) return;
    var me = user(
      "demo",
      "阿寻",
      "在平凡的日子里，捡一点闪闪发光的瞬间。",
      "sage"
    );
    var lin = user("xiaolin", "小林", "日常散步，偶尔拍照。", "peach");
    var yu = user("ayu", "阿宇", "下一个周末去哪里？", "blue");
    var summer = user("xiaoxia", "小夏", "喜欢晚风，也喜欢热闹。", "lavender");
    var orange = user("chengzi", "橙子", "不想错过每一场日落。", "sand");
    var c1 = circles.create(
      me.id,
      "周末出逃计划",
      "不赶路，只感受路。和你们一起收集山野、海风与小小的冒险。",
      "mountain"
    );
    circles.addMember(c1.id(), lin.id, "MEMBER");
    circles.addMember(c1.id(), yu.id, "MEMBER");
    circles.addMember(c1.id(), summer.id, "MEMBER");
    circles.addMember(c1.id(), orange.id, "MEMBER");
    var c2 = circles.create(
      me.id,
      "我们这几个",
      "一些老朋友，一些只有我们听得懂的话。",
      "table"
    );
    circles.addMember(c2.id(), lin.id, "MEMBER");
    circles.addMember(c2.id(), yu.id, "MEMBER");
    circles.addMember(c2.id(), summer.id, "MEMBER");
    var c3 = circles.create(
      yu.id,
      "今晚再来一局",
      "不一定赢，但一定一起。",
      "night"
    );
    circles.addMember(c3.id(), me.id, "MEMBER");
    circles.addMember(c3.id(), orange.id, "MEMBER");
    var c4 = circles.create(
      me.id,
      "城市漫游者",
      "把走过的街角，变成属于我们的地图。",
      "city"
    );
    circles.addMember(c4.id(), summer.id, "MEMBER");
    circles.addMember(c4.id(), orange.id, "MEMBER");
    var old = post(
      me,
      c2.id(),
      "MEMORY",
      "毕业那晚，聊到天亮",
      "本来说好吃完就回去，结果从烧烤摊聊到了天亮。谁也没认真说再见，我们只是约好了下一次见面。",
      LocalDate.of(2026, 6, 22),
      "毕业那年夏天",
      "熟悉的路口",
      5
    );
    photo(old, null, "table", 1);
    contribution(
      old,
      lin,
      "某人说好只坐半小时，结果最后一个走。照片里的我们，比想象中更舍不得。",
      4
    );
    var game = post(
      yu,
      c3.id(),
      "NOTE",
      "",
      "说好赢一把就睡，最后发现重要的不是输赢，是耳机里一直有人在笑。下次继续，老时间。",
      null,
      "",
      "",
      3
    );
    comment(game, orange, "下次我一定不掉线了！", 2);
    var city = post(
      summer,
      c4.id(),
      "NOTE",
      "偶然走进的街角",
      "没安排目的地，随便走走，反而遇见了喜欢的风景。把这条路线留给下次一起散步的你们。",
      null,
      "",
      "一座熟悉的城市",
      2
    );
    photo(city, null, "city", 2);
    var coast = post(
      lin,
      c1.id(),
      "NOTE",
      "海风会替我们记得",
      "相册里翻到一张很喜欢的照片。那天没有发生什么特别的事，但有风，有海，还有你们。",
      LocalDate.of(2026, 10, 18),
      "",
      "海边",
      1
    );
    photo(coast, null, "coast", 3);
    comment(coast, me, "下次还去这里，好不好？", 0);
    var mountain = post(
      me,
      c1.id(),
      "MEMORY",
      "逃进山里，把周末过慢一点",
      "临时起意的出发，意料之外的好天气。走了很久的路，拍了很多没什么用的照片。可回头想想，这些没什么用的瞬间，才是最想留下来的。",
      LocalDate.of(2026, 11, 1),
      "",
      "山野之间",
      0
    );
    photo(mountain, null, "mountain", 4);
    photo(mountain, null, "forest", 5);
    var add = contribution(
      mountain,
      lin,
      "我还记得走到湖边的那一刻，大家突然都安静了。除了风，好像什么都不用说。",
      0
    );
    photo(mountain, add, "forest", 6);
    contribution(
      mountain,
      yu,
      "补充一个细节：带的零食在上山前就吃完了。下次这个任务还是交给我。",
      0
    );
    comment(mountain, summer, "已经开始期待下一次了。", 0);
    comment(mountain, orange, "那天的空气，好像也有颜色。", 0);
    for (var p : new Post[] { mountain, coast, city, old })
      for (var u : new AppUser[] { lin, yu, summer }) {
        var r = new PostReaction();
        r.postId = p.id;
        r.userId = u.id;
        r.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
        reactions.insert(r);
      }
    var b = new Bookmark();
    b.postId = coast.id;
    b.userId = me.id;
    b.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    bookmarks.insert(b);
    var n = new NotificationEntry();
    n.userId = me.id;
    n.actorId = lin.id;
    n.postId = mountain.id;
    n.kind = "CONTRIBUTION";
    n.body = "我还记得走到湖边的那一刻，大家突然都安静了。";
    n.createdAt = LocalDateTime.now(java.time.Clock.systemUTC()).minusHours(1);
    notifications.insert(n);
  }

  private AppUser user(String username, String name, String bio, String color) {
    var u = new AppUser();
    u.username = username;
    u.passwordHash = passwords.encode("Between2026!");
    u.displayName = name;
    u.bio = bio;
    u.avatarColor = color;
    u.createdAt = LocalDateTime.now(java.time.Clock.systemUTC()).minusDays(10);
    users.insert(u);
    return u;
  }

  private Post post(
    AppUser author,
    Long circleId,
    String kind,
    String title,
    String body,
    LocalDate happened,
    String timeLabel,
    String location,
    int days
  ) {
    var p = new Post();
    p.authorId = author.id;
    p.circleId = circleId;
    p.kind = kind;
    p.visibility = "CIRCLE";
    p.title = title;
    p.body = body;
    p.occurredOn = happened;
    p.timeLabel = timeLabel;
    p.location = location;
    p.linkUrl = "";
    p.createdAt = LocalDateTime.now(java.time.Clock.systemUTC())
      .minusDays(days)
      .minusHours(2);
    p.updatedAt = p.createdAt;
    posts.insert(p);
    return p;
  }

  private Contribution contribution(
    Post p,
    AppUser author,
    String body,
    int days
  ) {
    var c = new Contribution();
    c.postId = p.id;
    c.authorId = author.id;
    c.body = body;
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC())
      .minusDays(days)
      .minusHours(1);
    contributions.insert(c);
    return c;
  }

  private void comment(Post p, AppUser author, String body, int days) {
    var c = new CommentEntry();
    c.postId = p.id;
    c.authorId = author.id;
    c.body = body;
    c.createdAt = LocalDateTime.now(java.time.Clock.systemUTC())
      .minusDays(days)
      .minusMinutes(40);
    comments.insert(c);
  }

  private void photo(Post p, Contribution c, String name, int suffix)
    throws IOException {
    var resource = new ClassPathResource("demo-images/" + name + ".jpg");
    if (!resource.exists()) return;
    var bytes = resource.getContentAsByteArray();
    var decoded = ImageIO.read(new ByteArrayInputStream(bytes));
    var id = "demo-" + name + "-" + suffix;
    var key = id + ".jpg";
    if (!storage.read(key).exists()) storage.write(key, bytes);
    var m = new MediaAsset();
    m.id = id;
    m.ownerId = c == null ? p.authorId : c.authorId;
    m.postId = p.id;
    m.contributionId = c == null ? null : c.id;
    m.storageKey = key;
    m.contentType = "image/jpeg";
    m.fileSize = (long) bytes.length;
    m.width = decoded.getWidth();
    m.height = decoded.getHeight();
    m.createdAt = p.createdAt;
    assets.insert(m);
  }
}
