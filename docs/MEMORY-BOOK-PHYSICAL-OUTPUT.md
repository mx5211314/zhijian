# 记忆册与实体输出

## 设计（2026-11-27）

在既有回忆册上提供实体输出。选择时间范围或圈子，选择真实记录、照片和参与人，编辑封面、标题、章节与顺序，确认后生成可保存、打印的成果。参与人是用户手动填写的册内署名，不读取额外成员资料，也不扩大任何原始记录权限。最多 30 人，每个名字最多 40 字。

输出包括：嵌入中文字体的 A4 PDF 回忆册、每页一张或四张的 A4 照片 PDF、保留服务器高清原图字节与尺寸的 ZIP 图片包，以及 PNG 二维码。照片完整等比放入画框，不裁剪；打印按 100% 实际尺寸，预览提供照片数、页数和按版面计算的低分辨率提示。高清是当前服务端保存的最大尺寸，不声称恢复上传前的原始文件或提高真实像素。

输出仅册主可下载，须已确认保存（SAVED 或 SHARED），请求携带当前 revision 与 confirmed=true；草稿、失效来源、缺失照片、版本变化明确失败。输出重新逐条检查原记录权限、revision、图片归属、提交授权，沿用 MemoryBookService 的校验；仅已收录的圈友补充参与输出。全部照片总计不超过 64 MiB，整册最多 200 页、600 张照片，最多全站 2 个且同账号 1 个生成任务；任务完成或失败均释放名额。响应 attachment、no-store，不持久保存导出文件。

二维码只编码本站相对分享路径对应的完整 HTTP(S) 地址，后端校验地址路径必须等于 /memory-books?book=当前册ID；不抓取外部资源。只为已 SHARED 的圈内册生成；用户扫码进入既有回忆册页面，未登录先登录，随后重新核对当前圈子成员、屏蔽关系、册主资格与来源权限。转回草稿、撤回分享、退圈或删除后旧二维码不能继续访问内容。二维码不会自动公开记录。PDF 和图片包可选包含此二维码；私人册仍可以独立输出。

封面提供森林、暖纸、海蓝三种配色；封面照片继续限定为本册保留的照片。封面、正文、参与人和配色都随 revision 保存；参与人不推测来源中的实际人物。

## 接口

圈友投稿新增 outputAllowed（默认 false）：只有投稿者主动勾选，才允许册主把这次投稿用于实体输出。既有投稿不自动升级授权；缺少授权时整次输出失败，不静默删掉圈友页面。原作者可撤回并重新提交，源 revision 变化和撤回仍使本册失效。二维码只用于圈内阅读。

- 扩展 GET /api/memory-books/{id}：返回 participants: string[] 与 coverTheme: FOREST|PAPER|OCEAN。
- 扩展 PUT /api/memory-books/{id}：接受 participants 与 coverTheme，缺省兼容旧客户端。仍使用既有 revision 与草稿确认流程。
- POST /api/memory-books/{id}/output/preview：{revision, format: BOOK|PHOTOS|IMAGES, photosPerPage: 1|4, shareUrl?}；仅册主，返回 title、recordCount、photoCount、pageCount（PDF 实际排版）、lowResolutionCount 与共享状态。
- POST /api/memory-books/{id}/output：同上，另加 confirmed:true；返回 application/pdf 或 application/zip。照片页与图片包要求至少一张已选择照片。ZIP 包含 photos/、manifest.json、README.txt，可选 share-qr.png，不带未选择图片。
- POST /api/memory-books/{id}/output/qr：{revision, shareUrl}；只限册主且已圈内分享，返回 image/png，二维码含四模块留白。
- 分享入口 /memory-books?book={id}：登录后直达对应回忆册，失败给出可重试反馈。

## 数据与验证

使用命名追加迁移，为 memory_book 增加 cover_theme 与 participants_json；H2、MySQL 同步，不修改旧迁移。独立 output 包内服务与 PDF 排版器避免侵入其它模块。前端独立输出面板、客户端与测试，窄幅接入 MemoryBooksView。

迁移版本 V84，同时在 memory_book_submission 增加 output_allowed，默认 FALSE。实现位于既有 memorybook 包中。PDF 使用 PDFBox 3.0.8、二维码使用 ZXing 3.5.4，中文字体为项目内固定 Noto Sans SC Regular（SIL OFL 1.1）。

验证涵盖 PDF 实际页数、中文可提取与嵌入、完整图片尺寸及顺序、ZIP 字节一致、二维码解码、私册/草稿/非册主/非成员/源修订/撤回/退圈隔离、并发与版本冲突、移动端 320/390/430 和桌面 1440 无横向溢出。完成前端构建、后端回归与浏览器下载流程，生成样例并渲染检查。
