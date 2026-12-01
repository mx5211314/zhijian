-- 反馈诊断信息、公开帮助文档与公告关联；保留旧反馈及已执行迁移。
ALTER TABLE site_feedback ADD COLUMN browser_info VARCHAR(512) NOT NULL DEFAULT '' COMMENT '提交时浏览器信息';
ALTER TABLE site_feedback ADD COLUMN error_code VARCHAR(80) NOT NULL DEFAULT '' COMMENT '问题相关错误代码';
ALTER TABLE site_feedback ADD COLUMN request_id VARCHAR(80) NOT NULL DEFAULT '' COMMENT '问题相关请求编号';
ALTER TABLE site_feedback DROP CHECK ck_site_feedback_category;
ALTER TABLE site_feedback ADD CONSTRAINT ck_site_feedback_category CHECK(category IN ('DISPLAY_ISSUE','UPLOAD_FAILURE','PERMISSION_ISSUE','OPERATION_FAILURE','FEATURE_SUGGESTION'));

CREATE TABLE help_article (
 id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '帮助文档主键',
 slug VARCHAR(80) NOT NULL UNIQUE COMMENT '稳定文档地址',
 title VARCHAR(100) NOT NULL COMMENT '文档标题',
 summary VARCHAR(240) NOT NULL COMMENT '文档摘要',
 body TEXT NOT NULL COMMENT '纯文本操作说明',
 kind VARCHAR(16) NOT NULL COMMENT 'FAQ 常见问题、GUIDE 操作说明',
 category VARCHAR(24) NOT NULL COMMENT '公开帮助分类',
 status VARCHAR(16) NOT NULL COMMENT 'DRAFT 草稿、PUBLISHED 已发布',
 revision BIGINT NOT NULL DEFAULT 0 COMMENT '编辑版本号',
 created_at DATETIME(6) NOT NULL COMMENT '创建时间，UTC',
 updated_at DATETIME(6) NOT NULL COMMENT '更新时间，UTC',
 CONSTRAINT ck_help_kind CHECK(kind IN ('FAQ','GUIDE')),
 CONSTRAINT ck_help_status CHECK(status IN ('DRAFT','PUBLISHED')),
 CONSTRAINT ck_help_category CHECK(category IN ('ACCOUNT','CIRCLES','RECORDS','UPLOADS','PRIVACY','FEEDBACK'))
) COMMENT='公开帮助文档与操作说明';
CREATE INDEX ix_help_public ON help_article(status, kind, updated_at, id);
ALTER TABLE site_announcement ADD COLUMN help_article_id BIGINT NULL COMMENT '公告关联的公开帮助文档';
ALTER TABLE site_announcement ADD CONSTRAINT fk_announcement_help FOREIGN KEY(help_article_id) REFERENCES help_article(id);

INSERT INTO help_article(slug,title,summary,body,kind,category,status,revision,created_at,updated_at) VALUES
('upload-failed','照片上传失败怎么办？','检查网络、文件格式与文件大小，再重新选择照片。','1. 确认网络连接正常，先选择一张 JPG 或 PNG 照片重试。

2. 查看上传处显示的文件大小和数量限制。手机照片可先压缩或转换格式，原图请自行保留。

3. 不要连续重复提交；先查看记录是否已经保存。

4. 仍然失败时，点击页面里的反馈入口，选择“上传失败”，附上错误提示截图。系统会自动附上页面和可用的错误编号。','FAQ','UPLOADS','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('permissions','为什么提示没有权限？','确认登录账号与当前圈子成员资格。','1. 检查是否登录了正确的账号。

2. 圈内记录、相册和附件需要当前圈子成员资格；退出或移出圈子后，旧收藏和通知不会继续授予读取权限。

3. 内容可能已被删除或改为仅自己可见。请向圈主确认成员状态。

4. 仍有问题时，提交“权限问题”反馈。无需提供密码、恢复码或私人分享链接。','FAQ','PRIVACY','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('display-issues','页面错位或按钮看不到怎么办？','刷新页面，检查缩放与阅读设置，并附截图反馈。','先刷新一次页面并检查网络；将浏览器缩放恢复为默认值。如果开启了大字或高对比度，可在阅读设置里调整。

仍然有遮挡、文字挤压或按钮不可点击时，请从当前页面进入反馈，选择“显示异常”，描述设备、操作步骤并附上截图。截图前请遮盖不想提供的私人信息。','FAQ','FEEDBACK','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('feedback-progress','如何提交问题并查看处理进度','在站内提交反馈，与管理员持续沟通处理情况。','1. 从导航打开“反馈与帮助”，选择“提交问题”，或点击错误提示中的“反馈这个问题”。

2. 选择显示异常、上传失败、权限问题或功能建议；填写发生情况与复现步骤，可选附上 JPG 或 PNG 截图。

3. 提交前可看到自动记录的页面、浏览器和错误编号。截图仅向你和站点管理员提供。

4. 在“我的反馈”打开对应问题，查看待处理、处理中或已解决状态，以及管理员回复。

5. 需要补充时在同一条会话里发送说明；已解决的问题会重新进入待处理。','GUIDE','FEEDBACK','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('first-record','写下第一条记录','选择记录的可见范围，添加文字与照片后发布。','打开写记录入口，填写内容并按需要添加照片。发布前确认可见范围：仅自己可见的内容只供本人读取，圈内记录需要当前圈子成员资格。

保存草稿后可以继续编辑；发布后可从记录菜单编辑或删除自己的内容。分享给圈外的人需要另行确认公开预览和分享范围。不要把本网站当作原始照片的唯一备份。','GUIDE','RECORDS','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('circle-members','如何邀请朋友加入圈子','由有权限的圈子成员创建邀请，按圈子设置完成加入。','进入圈子，打开邀请入口，按页面提示创建或复制邀请。朋友打开链接后按提示登录或注册，再完成加入或提交入圈申请。

需要审核的圈子，由当前圈主或管理员在申请列表处理；通过前不会开放圈内记录、照片或成员信息。邀请失败时先检查是否已失效、使用完毕或已撤销。','GUIDE','CIRCLES','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('account-recovery','忘记密码时如何找回账号？','使用已配置的恢复码或找回邮箱。','在登录页选择找回账号，按提示使用之前保存的恢复码；如果已经绑定找回邮箱，也可以使用邮箱找回入口。

恢复码与邮箱验证码均属于私密信息，不要放入反馈或截图。登录后可在账号安全中修改密码、管理设备，并检查邮箱设置。没有可用恢复方式时，可先阅读当前找回页面说明。','FAQ','ACCOUNT','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('sharing-privacy','公开分享与圈内记录有什么区别？','公开链接由持链接者阅读，圈内内容需要成员资格。','圈内记录只向符合可见范围的当前成员提供。收藏和通知不能代替成员权限。

确认生成公开分享链接后，持链接者无需账号即可看到你确认的正文与照片。请先检查内容并取得相关朋友同意。撤回分享后，旧链接不再提供内容；已经被别人保存的副本无法收回。','FAQ','PRIVACY','PUBLISHED',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
