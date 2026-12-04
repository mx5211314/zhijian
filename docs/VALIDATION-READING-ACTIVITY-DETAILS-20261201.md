# 记录阅读与活动详情验收 · 2026-12-01

## 结论

`frontend/tests/reading-activity-details.spec.ts` 的 11 项真实接口浏览器回归全部通过，并纳入内容查找整组 25 项、零失败、零跳过、零重试的最终运行。前端单元测试、类型检查、构建及 Java 21 后端测试/打包结果和固定产物指纹见 `docs/VALIDATION-CONTENT-DISCOVERY-20261201.md`。

## 改动与验证

- `frontend/src/composables/use-text-overflow.ts`、`frontend/src/components/PostCard.vue`：按实际三行截断判断“阅读全文 / 查看详情”，观察正文容器、视口及字体变化。少于 130 字的五行正文确认实际截断，并能打开全文读到第五行；320 / 390 / 430 / 1440px、动态容器宽度、大字模式和搜索摘要均通过。
- 记录卡片保留互动文字和明确发生日期，置顶及编辑入口继续可达；长姓名、长圈名、私密范围、键盘菜单及至少 44px 的互动操作均通过。
- `frontend/src/components/ActivityDetailModal.vue`、`frontend/src/components/CircleFiles.vue`：先呈现报名及参与者，再呈现附件；只在活动内启用紧凑空文件状态。四档顺序、非空文件可下载、附件失败不挡报名及重试均通过。
- 活动管理按需展开，编辑、标记结束可用；取消先填可选原因，再二次确认，关闭重开会清除草稿原因；结束后报名只读。
- `frontend/src/components/CircleActivities.vue`：空活动只保留一个发起入口；归档后无创建入口。
- 普通成员可以报名但没有管理操作；归档活动只读；普通成员被移出后，再次操作由服务端拒绝，页面清除报名名单及取消表单。

活动夹具以相对时间创建未来及进行中的活动；不依赖固定日期，也不使用圈主被移出的不合法场景。测试保留现有服务端成员鉴权、危险操作确认及权限失效清空流程。

## 证据与边界

- 测试代码：`frontend/tests/reading-activity-details.spec.ts`。
- 浏览器报告：`runtime/content-discovery-20261201/browser-report.json`。
- 附件：同目录 `browser-results/` 内的截断尺寸、四档测量、活动顺序等断言数据和截图。
- 视觉自检与内容查找任务合计两张：390px 筛选页及活动详情，未另增看图次数。其余场景通过 DOM、布局和交互验证。

客户端任务日期为 2026-12-01；执行环境生成的 2026-12-02 日志时间及产物目录原样保留。固定构建与当前共享工作区的范围边界同内容查找验收记录；不宣称真机或 MySQL 专项通过。

未替换本机网站，未远程部署、提交或推送。
