# 「之间」前端 UI 优化完整清单

> 审查方式：5 个并行专项审查（设计体系 / 壳层导航 / 核心组件 / 页面视图 / 可访问性与移动端）+ 全局静态统计。
> 范围：`frontend/src` 全部 42 个视图、128 个组件、38 个场景 CSS + 6004 行 style.css。
> 日期：2026-12-08

## 零、硬数据总览

| 指标 | 数值 | 说明 |
|---|---|---|
| 不同十六进制颜色总数 | **1736 种** | 其中大量为肉眼无差的近似色漂移 |
| 次要文字灰"近亲色" | 约 **90 个**（#66xxxx~#69xxxx 区间） | 如 #696c63/#696c61/#686e61/#696b62… |
| 自定义 CSS 变量 token 化率 | **不足 10%**（约 2100 处硬编码颜色 vs 182 处 var() 引用） | 5 套并行变量体系互相重复 |
| `!important` | **50 处** | touch.css / accessibility.css 重灾区 |
| `#app` 特异性前缀 | ui-ux-20261208.css 全文 333 行 | 特异性军备竞赛 |
| z-index 档位 | **-2 ~ 2147483646，21 个档位** | 无层级规划 |
| 圆角值（style.css 内） | **20 种**（3px~22px、50%、999px） | |
| 阴影值 | 55 处 box-shadow，30+ 个独立值 | |
| 行高值 | **14 种**（1.1~2.0） | |
| 字号 10-11px | CSS **306 处** + Vue `text-[11px]` 25 处 | 中文可读性问题 |
| max-width 断点 | **26+ 个不同值**（350/359/360/380/400/430/440/480/520/540/600/640/680/700/720/740/760/767…） | 回归矩阵爆炸 |
| 死代码 | style.css 约 70/453 个类无模板引用（约 800-1000 行） | |

---

## 一、最高优先级（P0 · 建议立即处理）

### 1. 设计 token 体系崩坏：五套并行变量、1736 种颜色
- **证据**：`style.css:3-12` `@theme`（--color-paper/ink/forest…，几乎无人引用）；`style.css:3319-3325` 第二个 `:root`（--ui-page/surface/border/shadow）；`styles/ui-ux-20261208.css:2-14`（--ux-*）；`styles/visual-refinement.css`（--visual-*）；footprints/memory-journey/memory-games.css 各自定义 --xxx-ink/muted/line。
- 页面背景有 **4 个"官方值"**：`#f6f6f1`（@theme + index.html）、`#f5f5f0`（theme-color）、`#f5f4ef`（--ux-page）、`#f2f4ed`（--ui-page，运行时覆盖 index.html）→ 冷启动背景色跳变、PWA 状态栏与页面不一致。
- **改法**：合并为单一 `@theme` token 层（颜色 9 档 / 圆角 4 档 / 阴影 3 档 / 字号 5 档 / 行高 3 档 / z-index 7 级 / 断点 4 档），旧变量名做别名过渡；场景文件只许 `var()` 消费。

### 2. CSS 覆盖层债：38 个场景文件 5+ 层互相打架（滚动卡顿来源）
- **证据**：`style.css:3333-3338` `.sidebar` blur(18px) → `visual-refinement.css:30-35` backdrop-filter:none 覆盖 → `focus-feedback.css:2` 再清 topbar 阴影 → desktop-clarity / hierarchy-refinement / content-first / lightweight-experience / ui-ux 依次再改同一批选择器，最终效果由 `main.ts:5-22` 导入顺序决定。侧栏隐藏断点三重定义：`style.css:3647` 760px、`focus-feedback.css:198` 767px、`style.css:3701` 540px（social-shell.css:165-190 整段因此成死代码）。
- `.button-danger` 有 **3 种配色**分属 3 个文件（style.css:317-357 / visual-refinement.css:141-176 / ui-ux-20261208.css:254-263）。
- **改法**：壳层 CSS 以 desktop-clarity（桌面）+ focus-feedback（移动）为基线合并；删除被覆盖的死规则；统一断点为一个值（767px）；按钮收敛为一份定义。

### 3. 灰色文字大面积未达 WCAG AA 4.5:1
- **证据**：`accessibility.css:46` 已把 `--color-subtle` 修正为 `#596451`（≈6.2:1 达标），但大量样式绕过变量硬编码：`#8a8f7d`（footprints.css 12 处、capsules.css 20+ 处，≈3.3:1）、`CircleView.vue:979` `text-[#858a7c]`、`homepage-personalization.css:52` `#858779`、`capsules.css:29` 空态图标 `#a89a7a`（≈2.4:1）、`PostDetailModal.vue:602-607/727-731` 5 个近似灰、`MessagesView.vue:605` `opacity-75` 叠加 text-xs。
- **改法**：`#8x/#ax` 灰全部替换为 `var(--color-subtle, #596451)`；删 opacity-75；加 stylelint 规则拦截新增低对比灰。

### 4. 10-11px 小字号 306 处，中文笔画糊
- **证据**：CSS `font-size: 10px|11px` 共 306 处（style.css 110+、footprints.css 30、capsules.css 21…）；Vue `text-[11px]` 25 处、`text-[10px]` 2 处；`.text-link/.section-kicker/.brand-caption` 全是 11px。
- **改法**：10px→12px、11px→13px（脚本批量 + 人工抽查四档宽度）；stylelint 禁止 <12px。

### 5. 高对比模式在多个模块零覆盖 + 无 prefers-contrast 适配
- **证据**：`capsules.css`、`footprints.css`、`ledger.css`、`common-habits.css`、`shared-items.css`、`memory-journey.css` 中 `data-accessibility-high-contrast` 规则 **0 条**——恰是低对比灰字重灾区；`prefers-contrast` 全仓 0 匹配。
- **改法**：加一条兜底规则 `:root[data-accessibility-high-contrast] #app :is(small, .field-hint, time, …) { color:#26352a }`；同规则集复制进 `@media (prefers-contrast: more)`。

### 6. 圈子主页默认 tab 看不到「入圈申请」入口（核心流程断点）
- **证据**：`CircleView.vue:679` `v-if="isManager && tab !== 'all'"`——管理员落地页（日常 tab）既无按钮也无待审红点；圈子管理菜单（688-696 行）和 CircleTools.vue 里都没有申请入口。
- **改法**：条件改为 `v-if="isManager"` 常驻显示红点，或管理菜单固定加「入圈申请」。

### 7. 底部导航「圈子」与「我的」可同时高亮
- **证据**：`App.vue:302-326` `personalSection` 与 `circleSection` 都包含 `/circle-todos`；608-622 行两个导航项可同时获得 active + `aria-current="page"`。
- **改法**：active 判定加优先级（`personalSection && !circleSection`）。

### 8. 全局模态移动端全屏/卡片行为不统一
- **证据**：`BaseModal.vue:11-12` 有 `mobileFullScreen`；ComposerModal/PostDetailModal/PhotoViewer 用了，**CreateCircleModal:98、SafetyReportModal:44、PublicationModal:134 均未传**，小屏回落为 570px 卡片。
- **改法**：长表单模态统一补 `mobile-full-screen`；写入约定"长内容全屏、短确认卡片"。

### 9. 全站输入框没有字数统计，maxlength 静默截断
- **证据**：`ComposerModal.vue:863-870` maxlength=10000、`PostDetailModal.vue:833-845/738-744` 2000/5000，全仓库无任何计数器；中文 IME 长文超限被无提示截断。
- **改法**：textarea 下加 `x / 上限` 计数（超 90% 才 aria-live 播报），接近上限变警示色；超限改为标红 + 禁用发布而非截断。

### 10. 移动端详情模态输入框无软键盘避让
- **证据**：`ComposerModal.vue:787` 绑定 `@focusin="keepInputVisible"` + use-composer-viewport；`PostDetailModal.vue:435` 没绑——直接点 textarea 时键盘可能盖住输入行。
- **改法**：把 keepInputVisible 提取为通用 composable，PostDetailModal 接入。

### 11. toast / 撤销条 / 写作状态共享同一底部位置，互相遮挡
- **证据**：toast `bottom: calc(82px + safe-area)`（style.css:3961，z-90）、UndoNotices.vue:23 `calc(92px + safe-area)`（z-95）、focus-feedback.css:276 又把三者统一绑定同一偏移；PostCard.vue:138 删除时 toast + 撤销条同时出现叠加。
- **改法**：统一反馈堆栈容器或 `--feedback-stack-offset` 级联偏移；带撤销的操作合并为一条（撤销条已含文案，会双报）。

### 12. 弹窗初始焦点落在右上角「关闭」按钮
- **证据**：`BaseModal.vue:41-43` 找不到 [autofocus] 时取第一个按钮——即 header 关闭 X；键盘/读屏用户打开发布器第一件事听到"关闭"。
- **改法**：发布器 textarea、详情标题区加 autofocus，或 BaseModal 增加 `initialFocus` prop。

### 13. 私信 12s 全量轮询 + 无虚拟化；发现页 60s 轮询清空列表（性能）
- **证据**：`MessagesView.vue:529-534` 每 12s 全量 load() + 重读所有已展开页；`:650-669` 线程消息全量渲染；`DiscoverView.vue:93-98` load() 先 `posts.value = []` 清空、60s 轮询 → 每分钟整页闪一次空白；FeedView 无限累积几百条 PostCard。
- **改法**：线程轮询改 afterId 增量拉取；刷新保留旧数据直到新数据到达（参考 FeedView mergePage）；长列表超 ~60 条做渲染裁剪。

### 14. 加载状态三套实现 + 加载更多四种交互并存
- **证据**：骨架屏（FeedView:410 ListPlaceholder）/ spinner+文案（CircleView:657）/ 纯文字（DiscoverView:398、MessagesView:586）；加载更多：ListContinuation 自动续读 / 手动大按钮（Profile:483）/ **11px 纯文字链接**（MessagesView:609 `.text-link` 字号仅 11px，style.css:307-313）。
- **改法**：首屏列表统一 ListPlaceholder 骨架（各做一个占位变体）；分页统一 ListContinuation；spinner 只留给局部操作。

### 15. 表单字段三套写法、必填标识缺失
- **证据**：标准 `.field/.field-label`（ProfileView:623）/ 自造 `.memory-field`（MemoryBooksView:451）/ 自造 `.feedback-field`（FeedbackView:171）；CircleView:727 公告 textarea 只有 aria-label 无可见 label；`required` 无任何视觉星号。
- **改法**：收敛到 `.field/.field-label` + `.field-label.required::after` 统一必填标记。

---

## 二、中优先级（P1 · 排期处理）

### 一致性类
16. **Tab/分段控件 5 种实现**：ContentTabs（下划线）/ 全局 `.tab`（style.css:1572）/ `.social-tabs`（有 role=tablist 却无键盘方向键）/ `.social-filter` 胶囊 / NotificationsView 手写 → 收敛为 ContentTabs + pill 两型。
17. **页头两套**：一半页面用 PageHeader 组件，SecurityView:301 / AdminView:263 手写 → 迁移 PageHeader，全局只留 PageHeader + 圈子封面头两种形态。
18. **错误重试三套写法**：FeedView:405 裸 underline 按钮（触摸目标不足）/ text-link（11px）/ 标准 .button → 统一"error-text(role=alert) + 44px 重试按钮"模式。
19. **通知未读徽标三处不一致**：顶栏 19px→22px 两定义、侧栏 `.badge` #95613f、铃铛宽度随未读跳变（40→58px 引起顶栏抖动）、底部导航完全无徽标机制 → 统一 unread-badge 组件 + 固定 min-width。
20. **三种反馈视觉语言不统一**：toast 成功 #345940、失败 #a05c4b 又被 notification-readability.css:120 覆盖为 #8f2d26；撤销条米白卡；错误卡橙红 → 抽 --feedback-danger-* token 共用。
21. **顶栏与页内标题语义重复**：桌面顶栏固定 68-88px 只放一个与页内 H1 重复的标题，滚动不收缩无投影（focus-feedback.css:2 box-shadow:none）→ 滚动后收缩到 52px 加边框，或重复路由隐藏顶栏标题。

### 可访问性类
22. **CapsuleNotices `<i aria-label="未读">` 读屏不可达**（generic 角色 aria-label 被忽略）→ 改 button 的 aria-label 前缀"未读："。
23. **心情日历 320px 触摸宽度 ≈36-40px < 44px**，且 touch.css:44 显式排除 .mood-day → ≤360px 改 5 列或加 min-width。
24. **`outline:none` 20 处**，焦点替代样式依赖 main.ts 导入顺序 → 约定"移除 outline 必须同文件提供 :focus-visible 替代"。
25. **AuthLayout 封面照片上 11px `text-white/85` 无 scrim** → 加渐变遮罩 + 文字提为纯白。
26. **模态框双轨实现**：BaseModal 完整（trap+还原+busy 焦点），FeedbackView:185 手写裸 dialog → 提取 useDialogA11y() composable 统一。
27. **装饰性图标 aria-hidden 不一致**：PostCard.vue:318 MapPin 漏、:323 CalendarDays 有 → 约定 + 修齐高频组件。

### 布局与移动端类
28. **首页顶部可堆叠 5-6 条状态横幅**（App.vue:576-596），移动端首屏全是横幅；同一组件在 3 个 CSS 文件被反复重定义 → 收敛为可折叠状态栈 + 指定唯一 owner 文件。
29. **320px 顶栏标题只剩约 102px**（4 个操作钮 + 未读加宽 58px）→ ≤360px 私信入口并入「更多」面板，或标题允许两行省略。
30. **内容列 1080px 对文字页过宽**（中文行宽 40+ 字）→ content-layout-single 统一降到 860px，宽页单独放开。
31. **底部导航选中态只有颜色+字重**（focus-feedback.css:269 background:transparent 且删了指示条）→ 恢复胶囊底色 #edf2e9 或短指示条（颜色+形状双通道）。
32. **侧边栏双滚动容器**（style.css:78 overflow-y + social-shell.css:17 内层滚动）→ 外层 overflow:hidden 收敛到内层。
33. **桌面「最近浏览」渲染两份**（侧栏 details + 首页右栏同源 homepage.recent）→ 二选一。
34. **320px 遗留点**：PhotoViewer.vue:238 whitespace-nowrap 提示可溢出；`.pin-badge/.poll-vote-state/.ledger-badge` nowrap 可撑破卡片；`.capsule-header-drawing` 155px 固定挤压标题；回忆册书架 480px 以下仍两列（每列仅约 130px，22px 书名折 3-4 行）→ 逐项加 ellipsis / ≤359px 单列。
35. **首页筛选行 320px 输入框仅约 150px**（homepage-personalization.css:62-64）→ ≤359px filter-toggle 下移整行。

### 功能打磨类
36. **PhotoViewer 无捏合缩放/双击放大**，翻图每次整帖重新请求 → 补双击/捏合手势；预取命中跳过网络验证。
37. **撤销条硬编码「10 秒内可撤销」**与真实 expiresAt 可能不符 → 动态剩余时间。
38. **发布器错误提示在表单最底部且不滚动定位**（ComposerModal.vue:1232 + publish() 只滚 preflight）→ catch 里 scrollIntoView。
39. **toast 无手动关闭、单条覆盖、固定 4.2s**（stores/space.ts:148-159）→ 加关闭 X；长文案改队列。
40. **「拍照」入口桌面语义错误**（ComposerModal.vue:873-884 无摄像头环境弹文件选择器）→ 能力检测或改文案。
41. **每条私信旁常驻举报按钮**（MessagesView.vue:661-668，12px 旗子）视觉噪音 → 收进 details 更多菜单。
42. **成员管理「转让圈主」用 Check 图标**（CircleView.vue:997-1005，高危操作易误触）+ 34px 密排按钮 → 换语义图标 + 44px + gap 8px。
43. **消息会话行三行结构**（时间独占一行、未读无强调，MessagesView.vue:600-607）→ 两行结构 + 未读行加粗/色条。
44. **空状态 CTA 不齐**：MessagesView:589、MemoryBooksView:417 纯文字无按钮（对比 FeedView/CircleView 都带 CTA）→ 补"发起聊天"/"新建回忆册"按钮。

---

## 三、低优先级（P2 · 顺手清理）

45. **模态开合无动画**（全站仅发布器移动端有 180ms）→ BaseModal 统一加 150-200ms fade+位移，::backdrop 同步。
46. **列表增删无动画**（无 TransitionGroup，删除/恢复突兀）→ feed 容器加 TransitionGroup。
47. **style.css 死代码约 800-1000 行**：`.button-quiet`、`.circle-activity-entry` 整组 10 块、`.draft-page-actions`、`.desktop-bell`、5 套未用头像配色（style.css:399-418）→ 删除 + CI 未引用类检查。
48. **NotificationPreview 打开期间 scroll/resize 每帧布局读取**（:38-54 getBoundingClientRect + 捕获滚动）+ 打开并发 6 个请求 → 纯 CSS 高度 + 只刷新当前 tab。
49. **document 级监听常驻**（NotificationPreview:166、AppUtilities:30 每次点击/按键都跑）→ 随 open 状态挂/卸。
50. **已打开的全局模态永久挂载**（App.vue:78-82 opened 永不复位）→ 非输入型模态延时卸载。
51. **z-index 21 个档位无规划**（含 index.html 2147483646）→ 七级语义变量（sticky/dropdown/modal/toast/skip/boot）。
52. **断点碎片化 26+ 值**、Tailwind lg:/xl: 0 处 → 定 4-5 档断点规范，Tailwind screens 同名配置。
53. **字重 550/650 在 PingFang/雅黑下不可控**（visual-refinement.css:145、ui-ux:44）→ 收敛 400/500/600/700。
54. **行高 14 种、letter-spacing 13 种**（px/em 混用）→ 三档行高 + 统一 tracking 进 token。
55. **九宫格间距 7px vs 8px 两处定义**（style.css:1703 / PostCard.vue:392）→ --image-grid-gap token。
56. **衬线字体 3 种写法无 token**（style.css:466/497）→ 加 --font-serif。
57. **index.html 启动屏按钮自成配色**（#42643b，非 --color-forest #345940，焦点色也第三种）→ 同步 token 现值 + 注释。
58. **路由懒加载切换瞬间空白 200-800ms**（无 Suspense fallback）；侧栏圈子区加载无占位 → RouterView 套通用页骨架 + 侧栏灰条占位。
59. **ProfileView 头部操作 390px 挤压**（折行断点 430px 太晚）→ 提前到 480px。
60. **发现页 tab 窄屏横滑无溢出提示**（social.css:21）→ 改 ContentTabs 换行或加渐隐 mask。
61. **AppSelect.vue:62 隐藏 select 多余 aria-label**；**ComposerModal 相册按钮 aria-label 覆盖可见计数**（:888）→ 修文案让 AT 读到"相册 3/6"。
62. **PhotoLightEdit 两套 min-height 并存**（30/36px 被 44px 覆盖成死值）→ 删失效数值。
63. **PostCard 评论按钮缺一致的禁用策略**（三个并排按钮两个 disabled 一个可点）→ 统一交互禁用策略。
64. **tap-highlight 全局关闭但 :active 反馈未全覆盖** → 补全局 `button:active` 轻反馈。
65. **ui-ux-20261208.css 日期化命名**、"再加一层精修文件"模式 → 改语义命名，后续改动直接进组件段。

---

## 四、值得保留的亮点（重构中不要丢）

- **无障碍基础扎实**：全局 3px focus-visible；图标按钮 25/25 带 aria-label；37 张 `<img>` 全有 alt；touch.css 全局 44px 触摸目标；48 处 safe-area 避让；viewport 未禁缩放。
- **BaseModal 质量高**：原生 dialog + Tab 环回 trap（含嵌套弹窗）+ 焦点还原 + busy 焦点管理。
- **发布器完成度少见**：草稿状态条、照片导入三重确认、visualViewport 键盘避让。
- **reduced-motion 双轨大开关**：属性开关 + 系统媒体查询全局生效，JS 滚动走 lib/reduced-motion.ts。
- **ResponsiveImage** 加载占位/失败重试、EmptyState、DetailText 折叠展开已达标。
- 空态文案有温度、aria-busy/role=status 覆盖率高、320px 微调断点已有意识。

---

## 五、建议落地路线

| 阶段 | 内容 | 预估 | 对应条目 |
|---|---|---|---|
| 第 0 步 | 基线冻结：把颜色/断点/!important 统计脚本固化进 CI，防回潮 | 0.5 天 | — |
| 第 1 步 | 单一 token 层（颜色/圆角/阴影/字号/字重/行高/z-index/断点），旧变量别名过渡 | 1-2 天 | #1、#51-54 |
| 第 2 步 | 场景 CSS 只消费不定义；90 个近亲灰按亮度聚类一次性替换到 3 档文字色 | 2-3 天 | #3、#4 |
| 第 3 步 | 组件层收敛：按钮单文件 + 状态齐全；壳层 CSS 合并删死规则；Tab/表单/页头/加载统一 | 3-5 天 | #2、#14-18 |
| 第 4 步 | 一致性与 a11y 修补：导航双高亮、模态全屏、焦点、字数统计、键盘避让、高对比兜底 | 2-3 天 | #5-12、#22-27 |
| 第 5 步 | 性能：私信增量轮询、发现页刷新不闪白、长列表裁剪、NotificationPreview | 2 天 | #13、#48 |
| 第 6 步 | 深色模式：前置条件为第 1-2 步完成，届时只需一个 `[data-theme='dark']` 覆盖层 | 2-3 天 | 新能力 |

> 每阶段完成后按 AGENTS.md 约定核对 320px / 390px / 430px / 1440px 四档。
> 完成后预期：硬编码颜色 2100 处 → token 层约 40 处；!important 50 → <10；解锁深色模式与系统字体缩放完整支持。
