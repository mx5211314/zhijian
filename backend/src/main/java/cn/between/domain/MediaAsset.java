package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 受权限保护的图片元数据。 */
@TableName("media_asset")
public class MediaAsset {

  @TableId(type = IdType.INPUT)
  /** 媒体随机标识，不使用用户文件名作为路径。 */
  public String id;

  /** 上传者用户主键。 */
  public Long ownerId;
  /** 关联主记录，未发布上传时为空。 */
  public Long postId;
  /** 作为封面时属于该圈子，不再是个人暂存。 */
  public Long coverCircleId;
  /** 头像独占的本人账号，不可绑定其他内容。 */
  public Long avatarUserId;
  /** 个人空间封面独占账号，不可挪作其他用途。 */
  public Long profileCoverUserId;
  /** 时间胶囊内容独占；到期且具备参与资格后才可读取。 */
  public Long capsuleEntryId;
  /** 关联补充主键，主记录图片时为空。 */
  public Long contributionId;
  /** 尚未整理进共同记录的投稿独占引用。 */
  public Long memoryCallSubmissionId;
  /** 私有存储中的文件标识。 */
  public String storageKey;
  /** 重新编码后的图片 MIME 类型。 */
  public String contentType;
  /** 重新编码后的文件大小，字节。 */
  public Long fileSize;
  /** 图片宽度，像素。 */
  public Integer width;
  /** 图片高度，像素。 */
  public Integer height;
  /** 照片说明与同一记录中的展示顺序。 */
  public String caption;
  public Integer sortIndex;
  /** 上传时间，UTC。 */
  public LocalDateTime createdAt;
}
