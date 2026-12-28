# 活动广场（`/events`）迁移行为规格 — events-page Agent 必读

本文件是**权威行为契约**，逐条来自原生实现（行号在撰写时逐一核过）。迁移要复刻**语义**，
不是只复刻外观；七个类别图标、彩色日期条、徽章与状态词汇是 Owner 明确要求保留的身份线索
（曾因改版被要求部分回退），不得简化。视觉语言沿用 Owner 已验收的 framed 主视觉。

先读 `web/NOTES.md`（CSP / 冻结契约 / 语义单源 / 壳层 / strangler 链接），再读本文件。
格式与质量基线对齐 `web/HOME_SPEC.md`。

> **取证时效**：撰写期间另一 Agent 持续改动原生与 web 地基，本文件行号以**最后一次核过的树**为准：
> ① `activity-row.js` 57→50 行、文案抽到 `activity-row-labels.js`（54 行）并转发为
> `@njuredcross/shared/activity-row-labels`——**已提交**（`f9c7ec6a`、`8873917e`、`5ee53277`）；
> ② `FRAMED_HERO_SIZES` 从 `plaza-hero.js` 移到 `image-source.js:8` 并改名 **`framedHeroSizes`**，
> 已经 `@njuredcross/shared/image-source` 转发（`plaza-hero.js` 因此 191→190 行，**§10 全部行号已按新文件重核**）；
> ③ `web/components/shell/icons.ts` 补了 `chevronLeft/chevronRight`（16→18 个名字）；
> ④ 新增共享样式表 `web/app/styles/plaza.css`（466 行，`.plaza-surface` + `.events-hero--framed` 全套 chrome）。
> ②③④ 在撰写时**仍未提交**（`git status` 显示 ` M` / `??`）。实现前必须再核一次 `git status`
> 与这些文件的行号；若又变了，重新取证再动手（见 §16 G9/G11）。

## 0. 文件所有权

**只写**：

- `web/app/(portal)/events/page.tsx`
- `web/app/(portal)/_events/**`（页内组件与页内样式表，例如 `_events/events.css`，由 page 直接 import）

**不要改**：`NOTES.md:11-16` 列出的全部地基（`web/proxy.ts`、`web/next.config.ts`、
`web/app/layout.tsx`、`web/app/globals.css`、`web/app/styles/**`、`web/components/ui/**`、
`web/lib/**`、`packages/shared/**`、根 `scripts/**`、原生 `public/app/**`），
**以及 home-page Agent 拥有的** `web/app/(portal)/page.tsx`、`web/app/(portal)/_home/**`、
`web/components/media/**`、`web/app/(portal)/_home/home-banner.tsx`、`web/app/styles/home.css`
（`HOME_SPEC.md:10-11`）。

`web/app/styles/**` 是地基（`NOTES.md:13`）→ 想要 `web/app/styles/events.css` 必须交回主代理
（首页拿到的是显式豁免）。本规格默认把广场样式放在 **`_events/events.css`**：App Router 允许
在路由文件夹里 import 全局 CSS；`web/app/globals.css:1-12` 只 `@import` 四个地基表，**不要往里加**。

**已存在的共享广场样式表（只读复用，不要改）**：`web/app/styles/plaza.css`（466 行，撰写时未提交、
**尚无任何组件 import 它**）。它自称移植自 `events-plaza.css:3-14` 与 `:341-416`（`plaza.css:1-2`），
已经提供本页需要的两块地基：

| 它提供的 | 行号 | 本页怎么用 |
| --- | --- | --- |
| `.plaza-surface`：六个 plaza 令牌 + `--plaza-sans/--plaza-serif` + `font-family/color/background` + `--accent/--accent-soft` + `overflow-x:clip` | `:14-30` | 页面根加 `plaza-surface` 类，**不要在 `_events/events.css` 重复声明这些令牌** |
| `.plaza-surface :is(button,a):focus-visible` 3px 红边 offset 4 | `:32-35` | 直接生效 |
| `.events-hero--framed` 全套 chrome：35%/65% + `clamp(360px,34vw,520px) **50px**`、copy/copy-footer、eyebrow、h1 `clamp(32px,3vw,44px)`/750、motto、description、actions、`__me`、art、missing、placeholder、caption-bar、controls/arrow/counter/divider/pause | `:39-332`（50px 在 `:45`） | 自建 `_events/events-hero.tsx` 时**沿用这些类名**即可拿到 chrome，不必重写 |
| 交叉淡入 `[data-plaza-hero] img[data-hero-entering]` + reduced 降级 | `:336-357` | 帧容器必须带 `data-plaza-hero`，进帧带 `data-hero-entering`/`is-visible` |
| 641–900 与 ≤640 断点（38%/62%、`340px 50px`；单列 `auto auto 56px auto`、art `aspect-ratio:3/2` + `contain`、arrow 40×44、pause 44×44） | `:359-380`、`:382-467` | 直接生效 |

它记录了两处**有意偏离**（`plaza.css:4-12`）：① hero `width:100%`、无负 margin，因为页面根已是
`.shell-container`（1360/1600 上限由壳层承担）；② 原生 framed 下被隐藏的 `__art::after` 羽化与
光场层**直接不渲染**。两者与 §10.7/§10.8 的结论一致。
**它不含**：七类快捷筛选、筛选栏与容器查询、结果头、`event-list`/行网格、日期条与七类色表、
参与流程 guide、`.events-page` 作用域的字体覆盖 → 这些仍由 `_events/events.css` 承担。
原生这些规则都以 `.events-page` 为作用域（如 `events-plaza.css:182,199-201,206-208`），
所以页面根要**同时**带 `plaza-surface` 与一个页面钩子类（建议保留 `events-page`）。
需要改动 `plaza.css` 本身（补令牌、接进 `globals.css`、或让壳层统一 import）→ 交回主代理（§15 R6）。

**只读复用（不要改）**：`@/components/media/managed-image` 的 `ManagedImage`
（`managed-image.tsx:26`）、`imageReady`（`:78`）、`mayPrefetch`（`:105`）。

- `HomePhoto`（`home-photo.tsx:49`）是**首页专用**：占位文案 `活动影像待更新`（`:73`）与
  `--photo-*` 裁切变量（`:40-47`）都不是广场语义 → **不要用它渲染广场主视觉**。
- `HomeBanner`（`home-banner.tsx:69`）当前只表达首页 chrome：`home-banner__*` 类名
  （`:175-265`）、caption 是外链 + `captionLabel` + external 图标（`:218-229`）、箭头
  aria-label `上一张图片`（`:234,249`）、固定 `heroSizes`（`:60`）。广场需要 `events-hero__*`、
  caption 为 alt 纯文本、`上一张`/`下一张`、`framedHeroSizes`、`--hero-position`（§10）。
  **不要改 `home-banner.tsx`**。两条路：(a) 在 `_events/events-hero.tsx` 自建广场 chrome，
  复用 `ManagedImage/imageReady/mayPrefetch`；(b) 把「HomeBanner 增加 plaza 变体」作为地基
  请求交回主代理（§15 R7）。**默认 (a)**。

`packages/shared` 已转发广场所需的全部纯模块（`packages/shared/package.json:32-71` 核过），
**按 subpath import，不要走 barrel**（barrel 只含 `activity-stage / telemetry / themes /
status-tone`，理由见 `NOTES.md:70-73`）：

| import | 拿到 | 广场用途 |
| --- | --- | --- |
| `@njuredcross/shared/activity-taxonomy` | `ACTIVITY_CATEGORY_OPTIONS / canonicalActivityCategory / activityKind / activityRegion / categoryFacets` | 七类轴、别名归一、行分类、地区判定、类别选项 |
| `@njuredcross/shared/activity-emblem` | `ACTIVITY_EMBLEM_MOTIFS / ACTIVITY_EMBLEM_PATHS` | 七个类别图标几何 |
| `@njuredcross/shared/activity-row-labels` | `activityBadgeLabel / activityStatusView / activityActionLabel / activityDateTile / activityFactText` | **活动行的每一个字** |
| `@njuredcross/shared/activity-status` | `isClosedActivity` | 关闭态谓词 |
| `@njuredcross/shared/special-activity` | `DUTY_CAPACITY / DUTY_NAME / dutyPerSessionCapacity / registryOpenStatus` | 值班容量、登记开放判定 |
| `@njuredcross/shared/event-category` | `EVENT_CATEGORIES / eventCategory` | 4 项地区/献血轴 |
| `@njuredcross/shared/activity-presentation` | `activityPresentation / bloodRegistrationWeek` | 献血聚合与周窗口 |
| `@njuredcross/shared/image-source` | `heroSizes / framedHeroSizes / photoSizes / mediaFor` | 变体查找；**广场主视觉用 `framedHeroSizes`**（`packages/shared/src/image-source.js:12`、`types/image-source.d.ts:4`，原生 `image-source.js:8`） |
| `@njuredcross/shared/media-manifest` | `MEDIA` | 六张主视觉的 src/srcset/尺寸 |

**不要复制这些常量或重写这些分支**（`NOTES.md:74-90`）。仍然缺的转发见 §15，
它们是**前置依赖**，落地前不要开工对应区块，也不要把值抄进 TSX 造第二份语义源。

## 1. 证据源（原生，只读）

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `public/app/portal/pages/events.js` | 243 | 页面组合、URL 状态、六级筛选、计数、空/错态、FLIP |
| `public/app/portal/events-showcase.js` | 40 | `HERO_COPY`、`EVENT_SLIDES` 再导出、七类快捷筛选、参与流程 |
| `public/app/portal/plaza-hero.js` | 190 | framed 轮播（广场变体）、预取、播报、自动播放条件（**本次会话期间 -1 行**） |
| `public/app/portal/image-source.js` | 66 | `heroSizes:4` / **`framedHeroSizes:8`** / `photoSizes:9` / `mediaFor:10` / `managedImage:12-38` / `imageReady:43-61` / `mayPrefetch:63-66` |
| `public/app/portal/plaza-slides.js` | 50 | `EVENTS_SLIDES` 六张影像 alt + position（纯数据，零 import） |
| `public/app/portal/activity-row.js` | 50 | 行 DOM 结构（重构已提交 `f9c7ec6a`） |
| `public/app/portal/activity-row-labels.js` | 54 | 徽章/状态/动作/日期块/三条 fact 的全部梯子（新文件，已转发） |
| `public/app/portal/activity-emblem.js` | 59 | 七类图标几何 + SVG 属性（几何已转发） |
| `public/app/portal/blood-entry.js` | 41 | 献血聚合入口（`list` 分支是唯一在用的） |
| `public/app/portal/activity-presentation.js` | 22 | `activityPresentation` / `bloodRegistrationWeek` |
| `public/app/shared/blood-publication.js` | 10 | 北京时间「下下周」周一–周日 |
| `public/app/portal/event-category.js` | 13 | 4 项地区/献血轴 + `eventCategory` |
| `public/app/shared/activity-taxonomy.js` | 57 | 7 项组织类别轴 + 别名规范化 + `categoryFacets` |
| `public/app/shared/special-activity.js` | 148 | `dutyPerSessionCapacity`（:23-38）、`registryOpenStatus`（:41） |
| `public/app/shared/activity-status.js` | 1 | `isClosedActivity` |
| `public/app/portal/registration-actions.js` | 8 | 行动作按钮（primary + arrowRight） |
| `public/app/ui/search-field.js` | 23 | 搜索输入契约（180ms / IME / Enter / 清除） |
| `public/app/ui/primitives.js` | 898 | `badge:184` / `statusIndicator:194` / `field:255` / `segmented:454` / `skeletonBlock:708` / `emptyState:717` / `errorState:732` |
| `public/app/ui/select.js` | — | combobox 覆盖原生 select；**顶层** window 监听（:5-6） |
| `public/app/core/format.js` | 229 | `Asia/Shanghai`（:6）日期助手 |
| `public/app/core/motion.js` | :164-188 | `captureRects` / `playFlip` |
| `public/app/core/router.js` | :203-224 | `buildPath` / `patchQuery`（`replaceState`） |
| `public/app/core/api.js` | :179-215, :683-693 | `timedRead` / `peekPublicResponse` / `publicApi.events` |
| `public/app/main.js` | :231, :238-241, :383 | `publicFirstPaint` 跳过 `ensureSession`；boot 预取 |
| `public/app/portal/events-fonts.js` + `public/styles/events-fonts.css` | 26 + 5 | 延迟字体表与四个 `@font-face` |
| `public/styles/events-plaza.css` | 416 | 广场全部视觉（令牌/图标/日期条/色表/framed/断点） |
| `public/styles/discovery-art.css` | :209, :231-234, :236-249 | `container-type` / emblem 基准 / 重复色表 |
| `public/styles/portal-discovery.css` | :2-3, :17-23, :38-43 | `registration-actions` / `filter-segments` / 小屏 compactLabel |
| `public/styles/components.css` | :69-81, :95-104, :257 | crossfade / 首屏 `min-height` / `badge--accent` |
| `public/styles/portal.css` | :933 | 苏州 chip 配色 |
| `public/app/ui/light-field.js` | :4-10 | 光场（framed 下被隐藏） |
| `public/app/portal/page-art.js` | :7, :14-28 | 场景挂载（广场被 CSS 隐藏） |

跨路由（**只读取证，本次不迁移**）：`portal/pages/event-detail.js`（407）、
`portal/pages/workflow-events.js`（131）、`portal/auth-gate.js`、`portal/workflow-links.js`、
`portal/blood-calendar.js`（82）、`portal/booking-presentation.js`、`portal/blood-status.js`、
`portal/closed-activity.js`（26）、`portal/feedback-drawer.js`。

## 2. 数据端点与启动时序

- **唯一端点** `GET /api/public/events`（`api.js:683-690`）。`publicApi.events(params)` 只支持
  `status` / `campus` / `q` 三个参数，而**广场一个都不传**（`events.js:234`）→ 取全量目录，
  筛选完全在客户端。迁移保持这一点：把筛选推到服务端会破坏「校区选项来自已加载活动」的
  不变量（`events.js:89-90, 224-226`）。
- 响应里被读到的字段：`payload.events[]`、`payload.facets.categories`（`events.js:218, 223`）。
  行级字段见 §6。
- 原生两阶段启动：`peekPublicResponse('/api/public/events')`（`events.js:229`；
  `api.js:202` + `:214` 的 `publicReads` 缓存）→ 有缓存立刻 `show(previous)`；
  `revalidate = Boolean(previous) && hasVisited`（`:232`，模块级 `hasVisited` 在 `:22`）；
  然后 `publicApi.events({}, { fresh: revalidate })`。boot 还会在 `/` 与 `/events` 预取
  （`main.js:383`）。
- **web 侧没有等价物**：`lib/api.ts` 只有 `request<T>()`（`api.ts:178`），没有 `publicReads`/`peek`；
  `RequestOptions`（`api.ts:100-105`）只有 method/body/form/headers/signal，**没有 `fresh`**。
  `useAsyncRegion` 会把 `{fresh}` 传给 `load`（`async-region.tsx:36, 66`），但 `request` 忽略它。
  → 迁移用 `useAsyncRegion` 单次加载 + `reload()` 承担「返回页面时刷新」，**不要自造缓存**
  （`NOTES.md:120-123`）。这是已知语义差，见 §16 G3。
- **首屏不阻塞会话**：`publicFirstPaint` 含 `/events` 与 `/events/*`（`main.js:231`），
  renderer 因此跳过 `await ensureSession`（`main.js:238-241`）→ 广场对未登录完全可用，
  不要在首屏等待会话，也不要在未登录时隐藏目录。
- 原生读预算：12s 总预算 / 6s 无进展 / 仅对 status `0,502,504` 重试一次 / 超时抛
  `数据加载超时，请重试。`（`api.js:179-199`）。web 侧是否有等价实现未取证到 → §16 G4，
  **不要自己加超时**。
- 遥测：`timeBrowserPhase('/events', 'render'|'paint', task)` + `observePageResources()`
  （`NOTES.md:117-119`）。**数据读不要包 `'api'`**——`request()` 已单源上报真实
  status 与 outcome（`lib/api.ts:206-218`），再包会重复计数并把失败错标成 `network`。
  phase 只能用闭合白名单
  `api navigation session module render paint resource binary upload image`（`NOTES.md:67-68`）。

## 3. 区块顺序与逐字文案

根 `div.view.plaza-page.events-page.event-browser.event-browser--aligned`（`events.js:192`）
> `div.plaza-frame`（`:195`），子节点**按此顺序**：

1. framed 主视觉 `section.events-hero.plaza-hero.events-hero--framed`（`:196` → `events-showcase.js:10-21` → `plaza-hero.js`，详见 §10）
2. `nav.events-categories[aria-label="活动类别快捷筛选"]`（`:197` → `events-showcase.js:30`，七个按钮，§5）
3. `div.stack-5`（`:200`）
   1. `div.discovery-filters`（`:201`）> 搜索（`:202`）、`discovery-filters__kind`（`:203`）、
      `discovery-filters__campus`（`:204`）、`discovery-filters__region`（`:205`）、
      `discovery-filters__status`（`:206`）
   2. `div.events-results-head`（`:207`）> `div.events-results-heading` > `h2` **`近期活动`**
      + countNode（`:208`）；同级 `div.active-filters[role="group"][aria-label="当前筛选"][hidden]`（`:209, :36`）
   3. `div#activity-results.stack-4.discovery-results`（`:210, :34`）
   4. `aside.events-guide[aria-label="参与流程"]`（`:211` → `events-showcase.js:37`，§11）

**全页只能有一个 `h1`**，在主视觉文案里：**`把善意，化作行动`**（`events-showcase.js:7`，
`plaza-hero.js:151`）。`近期活动`（`events.js:208`）与 `参与流程`（`events-showcase.js:37`）都是 `h2`。
页面 `title` = **`活动广场`**（`events.js:242`）。

主视觉文案逐字（`events-showcase.js:7, 12-18`）：

| 位置 | 逐字文案 |
| --- | --- |
| `p.events-hero__eyebrow` | `NJU RED CROSS · 活动广场` |
| `h1` | `把善意，化作行动` |
| `p.events-hero__motto` | `人道 · 博爱 · 奉献` |
| `p.events-hero__description` | `从校园出发，\n让每一份热情都有回应。` |
| primary 动作 | `浏览可报名活动`（iconAfter `chevronRight`，`href="#activity-results"`） |
| `a.events-hero__me` | `我的报名`（icon `user` **在前**，`href="/me"`） |
| `section` aria-label | `活动广场精选` |

`description` 里的 `\n` 是**字面换行符**，靠 `white-space:pre-line` 生效
（`events-plaza.css:38`）→ 迁移要保留两行，不要拼成一行，也不要改成 `<br>` 之外的语义。

七类快捷筛选文案（`events-showcase.js:24-32`，顺序 = `ACTIVITY_CATEGORY_OPTIONS`）：

| 类别 | 说明（`span`，同时写 `title`） | motif |
| --- | --- | --- |
| `主席团专项` | `凝聚骨干力量` | `presidium` |
| `博爱中心` | `传递人道关怀` | `care` |
| `生命中心` | `守护生命健康` | `life` |
| `综事中心` | `共建有序校园` | `affairs` |
| `一加助残专项` | `携手温暖同行` | `access` |
| `献血车专项` | `汇聚热血力量` | `blood` |
| `排班专项` | `协力值守校园` | `schedule` |

> 渲染顺序按 `ACTIVITY_CATEGORY_OPTIONS`（`activity-taxonomy.js:2`）：主席团专项 / 博爱中心 /
> 生命中心 / 综事中心 / **排班专项** / 一加助残专项 / **献血车专项**。上表按文案字典顺序列出，
> **DOM 顺序以数组为准**（`events-showcase.js:29-32`）。

参与流程四步（`events-showcase.js:38`）：

| 序号 | `strong` | `span` |
| --- | --- | --- |
| 1 | `选择活动` | `浏览感兴趣的活动` |
| 2 | `提交报名` | `填写并提交报名信息` |
| 3 | `等待确认` | `查看审核结果` |
| 4 | `到场参与` | `按时参加活动` |

## 4. URL 可寻址筛选

### 4.1 载入时从 query 重建 state（`events.js:25-32`，逐字规则）

| key | 规则 | 默认 |
| --- | --- | --- |
| `status` | `query.has('status') ? (get('status')==='all' ? '' : get('status')) : '报名中'` | **`报名中`** |
| `category` | `get('category')==='blood' ? 'blood' : ''`（**只认 blood**） | `''` |
| `region` | `get('region') \|\| (['nanjing','suzhou'].includes(get('category')) ? get('category') : '')` | `''` |
| `kind` | `canonicalActivityCategory(get('kind') \|\| '')` | `''` |
| `campus` | `get('campus') \|\| ''` | `''` |
| `q` | `get('q') \|\| ''` | `''` |

- **默认只看「报名中」**；`?status=all` 才表示全部（写回时 `state.status || 'all'`，`:137`）。
- **旧链接兼容必须保留**：`?category=nanjing` / `?category=suzhou` 会被解释成**地区**（`:28`），
  而 `?category=blood` 仍是专项轴。两条轴不要混（`NOTES.md:86-90`）。
- `kind` 别名归一（`activity-taxonomy.js:3, 6`）：`主席团`/`主席团类` → `主席团专项`；
  `一加助残` → `一加助残专项`；`博爱类` → `博爱中心`；`生命类` → `生命中心`；
  `综事类` → `综事中心`；`排班类`/`排版类` → `排班专项`。
- 非法 `status` 值的原生行为见 §14 D16（控件显示与 state 不一致）。

### 4.2 写回 URL

`apply({persist=true})` → `patchQuery({ status: state.status||'all', campus, category, region, kind, q })`
（`events.js:137`）。空值**删除键**（`router.js:216-221`）；`patchQuery` 用
**`history.replaceState`**（`router.js:223`）→ 不产生历史条目；`pendingPop` 期间跳过，
避免后台刷新覆盖 popstate 的目标条目（`router.js:215`）。
数据到达后的首渲染用 `apply({persist:false})`（`events.js:227`），不改写 URL。

迁移要求：URL 是筛选状态的**单源**——载入、前进/后退都要从 query 重建 state，
不要只信 React state。历史语义的改进见 §14 D5（需确认，§16 G5）。

### 4.3 深链入口澄清（任务书前提纠正）

- **`initialCategory` / `initialActivityId` 不是 `/events` 的 URL 参数。** 它们只出现在
  `public/app/portal/feedback-drawer.js:13, 19, 21` 的
  `openFeedbackDrawer({ category: initialCategory='', activityId: initialActivityId='', existingFeedback=null, onSaved })`，
  是**问题反馈抽屉**的入参（web 侧已有 `web/components/shell/feedback-drawer.tsx`）。
  `/events` 的真实入口就是 §4.1 的六个 query 键。
- **`/events` 没有日期筛选。** 周次/班次筛选只在未迁移的 `/workflow-events`
  （`workflow-events.js:91` 的 `patchQuery({slot, week, type:'blood'})`）。广场的「日期」只体现
  在排序（§9）与日期块（§6）。
- 活动级深链是 `/events/{eventId}`（`activity-row.js:46`）与 `/workflow-events?type=blood`
  （`blood-entry.js:23`），**两者都未迁移** → 必须 `ButtonLink`/`ShellLink`。

## 5. 七个类别图标、彩色日期条与状态词汇

### 5.1 图标（`activity-emblem.js`）

- 七项类别顺序 frozen（`activity-taxonomy.js:2`），快捷筛选渲染**七个**按钮
  （`events-showcase.js:29-32`）——不是六个、不是四个。
- motif 映射（`activity-emblem.js:3-11`）：`主席团专项→presidium`、`博爱中心→care`、
  `生命中心→life`、`综事中心→affairs`、`排班专项→schedule`、`一加助残专项→access`、
  `献血车专项→blood`。
- SVG 属性逐字（`activity-emblem.js:52-59`）：class `activity-emblem activity-emblem--{motif}`、
  `viewBox="0 0 64 64"`、`aria-hidden="true"`、`focusable="false"`、`fill="none"`、
  `stroke="currentColor"`、`stroke-width="2.3"`、`stroke-linecap="round"`、`stroke-linejoin="round"`；
  **只有 `presidium` 第 3 条与 `life` 第 2 条 path 填 `currentColor`**，其余 `fill="none"`。
- 未知类别（如 `未分类`）返回 `null`（`:59`）→ 日期条走无图标兜底（`events-plaza.css:134`）。
- 几何走 `@njuredcross/shared/activity-emblem`，**在 JSX 里画同样的 paths，不要重抄/重画**
  （`NOTES.md:86-90`）。
- 尺寸两处不同：快捷筛选 **36×36 + `stroke-width:2.6`**（`events-plaza.css:85`）；
  行内日期条 **34×34 + 2.6**（`:136`）。`discovery-art.css:231-234` 的 72×72 是别的页面的基准，
  广场被覆盖，不要照搬。

### 5.2 彩色日期条（Owner 红线）

`events-plaza.css:133`：`width:68px; height:calc(100% + 10px); padding:10px 4px;`
背景 `color-mix(in srgb, var(--category-label-bg,#eef0fb) 32%, var(--plaza-paper))`，
文字 `var(--category-label-ink,#42579b)`，`border-radius:0`，纵向 flex、`justify-content:flex-start`。
**这是身份线索，不要改成灰底、不要去掉、不要改成圆角卡片。**

色表（`events-plaza.css:150-158`，逐字）：

| `data-category` | `--category-label-bg` | `--category-label-ink` |
| --- | --- | --- |
| `主席团专项` | `#f4e9fb` | `#6d3596` |
| `博爱中心` | `#fdeade` | `#9c4220` |
| `生命中心` | `#e2f2e6` | `#276b44` |
| `综事中心` | `#e6eefb` | `#35599f` |
| `一加助残专项` | `#e4f3e8` | `#276b44` |
| `献血车专项` | `#fde8e6` | `#a82330` |
| `排班类` **与** `排班专项` | `#F9F1C0` | `#806515` |
| `未分类`（无规则） | 兜底 `#eef0fb` | 兜底 `#42579b` |

徽章同色：`.event-row[data-category] .badge{background:var(--category-label-bg);color:var(--category-label-ink)}`
（`:159`）。设计意图见 `:131-132` 注释：**类别色只是安静的身份线索，强色留给可用性/状态徽章**，
两种含义不能互相竞争。原生注释 `events-plaza.css:150` 明确「文字对比度均达到 4.5:1」。

### 5.3 状态词汇（`activity-row-labels.js:13-27`）

`报名中`(success) / `名额已满`(warning) / `名额已满 · 可候补`(warning) /
`需求 N 人 · 可报名`(success) / `剩余 N 个名额`(success) / `进行中`(info) / `已结束`(idle)。
**颜色 + 文字 + live 圆点三者一起**，绝不用颜色单独表意
（`StatusIndicator`，`status-indicator.tsx:19-35`；`NOTES.md:88-90`）。
原生 `statusIndicator` 的 `live` 默认 **false**（`primitives.js:194-201`），只有「报名中」那一支为 true。

快捷筛选按钮的选中态用 **`aria-pressed`**（`events-showcase.js:31, 33`），
视觉是 `border-color:var(--plaza-red); background:#f9e5df`（`events-plaza.css:81-84`）。

## 6. 活动行（`eventRow`）

### 6.1 DOM（`activity-row.js:12-48`）

```
article.event-row.event-row--category[data-flip-key=eventId][data-category=activityKind(event)]
├─ div.event-row__date            (:15-21)  emblem + b(tile.day) + span(tile.month)
├─ div.event-row__body            (:22-41)
│  ├─ div.row-2.row-wrap          (:25-30)  Badge(badgeLabel, tone=accent) + StatusIndicator(label/tone/live)
│  ├─ h3                          (:31-33)  见「苏州 chip」
│  └─ div.event-row__facts        (:34-40)  三个 div.event__fact[data-fact]
├─ p.event-row__summary           (:42)     仅 showDescription && description
└─ div.registration-actions.event-row__action (:43-47)  primary 按钮 + iconAfter arrowRight
```

- 三个 fact（`:37-39`）：`data-fact="date|location|sessions"`，每个 = icon（`clock`/`pin`/`list`）
  + `span.event-row__fact-label`（**`日期`/`地点`/`安排`**）+ `span`（值）。
  广场 CSS 隐藏 label（`events-plaza.css:144`）→ 只见图标与值；**不要因此删掉 label 节点**。
  图标名 `clock`/`pin`/`list` 目前不在 `shellIcon` 词表里（`icons.ts:27-46`，现 18 个名字，
  `chevronLeft`/`chevronRight` 已在 `:42-43` 补齐）→ §15 R4。
- `data-flip-key = event.eventId`（`:14`）；献血行额外 `data-programme="blood"`（`blood-entry.js:27`）。
- **苏州 chip**（`:11, 31-33`）：`activityRegion(event)==='suzhou'` 时 h3 变成
  `h3.t-h3.event-row__heading[aria-label=event.name][aria-describedby=regionId]`，
  内含 `event.name` + `span.event-row__region#event-region-{uuid}` 文本 **`苏州`**；
  否则 `h3.t-h3.t-clamp-1`。chip 配色 `portal.css:933`（`#f8e1f0` / `#8e1f66` / border `#cd83b0`）。
  原生用 `crypto.randomUUID()` 只为避免 id 碰撞 → React 用 `useId()`。
- **广场不渲染简介**：`events.js:181` 传 `{showDescription:false}` → `p.event-row__summary` 不出现
  （即使 CSS `:146` 给了它 clamp-2 样式）。
- 行动作 href：`href || `/events/${encodeURIComponent(event.eventId)}``（`:46`）→ 未迁移，
  必须 `ButtonLink`（`NOTES.md:170-174`）。按钮容器契约 `registration-actions.js:5-8`
  （默认 label `查看并报名`，variant primary，iconAfter `arrowRight`），
  布局 `portal-discovery.css:2-3`（`minmax(140px,1fr)`，按钮 `min-height:44px`）。
- 行网格（`events-plaza.css:130`）：`grid-template-columns:68px minmax(0,1fr)`、
  `grid-template-rows:1fr auto`、`gap:4px 14px`、`padding:0 14px 10px 0`、
  `border:1px solid var(--plaza-line)`、`border-radius:12px`、`background:#fff9`、
  **`min-height:0`、`box-shadow:none`、`align-items:start`**。body 在 col2/row1（`:137`），
  action 在 col2/row2 右下（`:148`）。`.row-2{min-height:24px}`（`:141`，注释 `:139-140`）
  保证徽章行恒定一行高，让标题与 fact 在所有卡片上同一起始线。
  h3 `18px/700`、clamp 2（`:138`）。**行高由内容驱动，不要写死高度**（Owner 曾因照片顶部被裁要求修复）。
- 列表网格：默认 **2 列** gap 12（`:128`）；≥1200 **3 列**（`:262`）；≥1700 **4 列**（`:276`）；
  ≤640 **1 列**（`:171-174`）。

### 6.2 每一个字都走 `activity-row-labels`（不要在 TSX 重写分支）

以下梯子来自 `public/app/portal/activity-row-labels.js`，已转发为
`@njuredcross/shared/activity-row-labels`（`NOTES.md:86-90`）。写出来是为了**验收**，不是让你重实现。

- **徽章**（`:7-10`）：`activityKind(event)==='未分类' ? '公益活动' : activityKind(event)`，
  tone `accent`（`activity-row.js:28`）。`activityKind` 取值顺序：显式 `activityCategory||center`
  → `type` → `未分类`（`activity-taxonomy.js:8-13`）。
- **日期块**（`:36-42`）：`source = startAt || registrationEnd`；
  `day = longTerm ? '∞' : fmt.dayOfMonth(source)`；
  `month = longTerm ? '长期' : fmt.monthLabel(source) || '待定'`。
  `dayOfMonth` 无值返回 **`'--'`**（`format.js:56-59`），`monthLabel` 无值返回 **`''`**（`:60-63`）
  → 无日期且非长期时显示 `--` / `待定`。`b` 基础样式 Georgia 30px（`events-plaza.css:135`），
  但 `:208` 把 font-family 覆盖成 `--plaza-sans`（最终是 NJU Heading 30px/700）。
- **状态**（`:13-27`）优先级：
  1. `registryType && registryOpenStatus(status)`（status ∈ {`报名中`,`进行中`}，`special-activity.js:41`）
     → `{label:'报名中', tone:'success', live:false}`
  2. `status==='报名中'` → `label = statusLabel || (full ? (workflowId ? '名额已满' : '名额已满 · 可候补') : flexibleRegistration ? `需求 ${capacity} 人 · 可报名` : `剩余 ${remaining} 个名额`)`，
     `tone = full ? 'warning' : 'success'`，**`live:true`**
  3. 其他 → `{label: status, tone: status==='进行中' ? 'info' : 'idle', live:false}`
- **动作标签**（`:29-34`）优先级 **登记类型 > 已结束/进行中 > 满员 > 默认**：
  `registryType ? (registryOpenStatus(status) ? '查看并登记' : '查看登记记录')`
  → `isClosedActivity(event) ? '查看活动'`
  → `full ? (workflowId ? '查看活动详情' : '查看名额与候补')`
  → `actionLabel || '查看并报名'`。
  **显式 `actionLabel` 不能覆盖前三支**（`NOTES.md:88-90`）。
  `isClosedActivity = ['进行中','已结束'].includes(event?.status)`（`activity-status.js:1`）。
- **三条 fact**（`:44-53`）：
  - `date`：`recurringDuty ? '每周一至周五 · 长期开放' : longTerm ? '长期开放' : fmt.activityDateRange(startAt, endAt)`。
    `activityDateRange`（`format.js:105-115`）：无值 **`日期待公布`**；只有 start **`截至 …`**；
    双值 **`YYYY-MM-DD — YYYY-MM-DD`**（em dash `—`）。
  - `location`：`[campus, location].filter(Boolean).join(' · ') || '地点待公布'`。
  - `sessions`：`recurringDuty ? `每日两班 · 每班${dutyPerSessionCapacity(event)}人` : registryType ? '自主登记' : sessionLabel || `${sessions?.length || 1} 个场次``。
  - `dutyPerSessionCapacity`（`special-activity.js:23-38`）：优先取开放班次容量、向前回溯、
    兜底 `DUTY_CAPACITY = 2`（`:11-12`）；`DUTY_NAME = '省红会组宣部值班'`。
- **时区**：所有日期助手用 `Asia/Shanghai`（`format.js:6`）→ 不要在浏览器本地时区格式化。

## 7. 献血聚合（Owner 红线：多班次 → 一个入口）

- **分组只在展示层**（`activity-presentation.js:9` 注释逐字：
  *"Presentation groups only. Source rows remain independent booking places."*）。
  `activityPresentation(events)`（`:10-22`）返回
  `{ordinary, blood, summary:{shifts: blood.length, points: new Set(locations).size, remaining: Σ Math.max(0, Number(remaining)||0), dates: unique startAt.slice(0,10) 且匹配 /^\d{4}-\d{2}-\d{2}$/ 后排序}}`。
  **源行仍是独立报名点位，不要合并/删除源数据。**
- `eventCategory`（`event-category.js:7-13`）：`blood || /献血车/.test(type)` → `blood`；
  否则 `[campus,location,type,name].filter(Boolean).join(' ')` 命中 `/苏州/` → `suzhou`；否则 `nanjing`。
- **目录过滤**（`events.js:218`）：`all = payload.events.filter(e => eventCategory(e)!=='blood' || e.status==='报名中')`
  → 非报名中的献血班次**不进广场目录**（它们只在 `/workflow-events` 日历里）。
- **占位不变量**（`events.js:219-222`）：若 `all` 里没有任何 blood，`unshift` 合成行
  `{eventId:'blood-programme', name:'献血车志愿服务', type:'献血车专项', status:'报名中', blood:true, programmePlaceholder:true, startAt:week.start, endAt:week.end, location:'', description:''}`，
  `week = bloodRegistrationWeek()` → **献血入口恒定存在**（真实或占位），不得因为无数据而消失。
- **周窗口**（`activity-presentation.js:5-7` → `blood-publication.js:2-8`）：status 必须是 `报名中`
  否则返回 `null`；`today = new Date(now + 8*3600000).toISOString().slice(0,10)`（UTC+8）；
  `start = 本周一 + 14 天`（`-(getUTCDay()+6)%7 + 14`）；`end = start + 6`
  → **「下下周」周一–周日**，不是本周也不是下周。
- **列表入口**（`blood-entry.js:8-28`；唯一调用方是 `events.js:181` 的 `{list:true}`）：
  - 先 `filter(e => !e.programmePlaceholder)`（`:9`）→ 占位行不参与 summary。
  - `points = unique location`（`:12`）；
    `period = `${start.slice(5).replace('-','/')} – ${end.slice(5).replace('-','/')}``（`:13`，**en dash `–`**）。
  - 合成 event（`:15-21`）：`eventId:'blood-programme'`、`name:'献血车志愿服务'`、`type:'献血车专项'`、
    `startAt:start`、`endAt:end`、`schedule:period`、`location:points.join(' / ')`、
    `remaining:summary.remaining`、`full: events.length>0 && !summary.remaining`、`status:'报名中'`、
    `statusLabel: events.length ? undefined : '报名中'`、`workflowId:'blood-programme'`。
  - opts（`:22-26`）：`href:'/workflow-events?type=blood'`；
    `actionLabel = !events.length || summary.remaining ? '查看并报名' : '查看班次'`；
    `sessionLabel = events.length ? `${summary.points} 个点位 · ${summary.shifts} 个班次` : '班次安排待更新'`。
  - `row.dataset.programme = 'blood'`（`:27`）。
  - **实际输出**（按 §6.2 梯子推导，必须一致）：有真实班次且满员 → 状态 `名额已满`（因为存在
    `workflowId`，**不是** `名额已满 · 可候补`），动作 **`查看活动详情`**（`activity-row-labels.js:32`
    优先于 `:33`，显式 `查看班次` 被覆盖）；日期 fact 是 `activityDateRange(start,end)`
    → `YYYY-MM-DD — YYYY-MM-DD`，**`schedule:period` 传了但没人读**。见 §14 D7 / §16 G6。
  - 无真实班次（占位）→ `full:false`、`statusLabel:'报名中'`、动作 `查看并报名`、
    安排 `班次安排待更新`、地点 `地点待公布`。
- **非 list 分支（`:30-40`）当前无调用方**（grep 确认只有 `events.js:181`）→ **不要迁移它**，
  也不要因为「看起来更完整」而改用它。文案仅留档：`献血车志愿服务`、
  `选一个合适的班次，让爱心在城市里流动。`、`剩余 N 个名额` / `名额已满 · 可订阅提醒`、
  `服务日期`、`N 个点位 · M 个班次`、`点位待公布`。
- **计数口径**（`events.js:149-152`）：`count = filtered.length - bloodCount + (bloodCount ? 1 : 0)`
  → **多场献血只计 1**，与首页 impact 同一口径（`HOME_SPEC.md:85-87`）。
- **位置**：献血行恒在列表**首位**（`events.js:181` 先 spread blood 再 ordinary），不参与日期排序。

## 8. 筛选控件语义

DOM 顺序（`events.js:201-206`）：**搜索 → 类别 → 校区 → 地区 → 状态**。
对齐版是 5 列 grid `minmax(0,1.2fr) minmax(0,.8fr) minmax(0,.9fr) minmax(0,1.25fr) minmax(0,1.2fr)`
（`events-plaza.css:91`），容器 `padding:12px`、`border:1px solid var(--plaza-line)`、
`border-radius:12px`、`background:#fff8`（`:88`）。

### 8.1 搜索（`events.js:39` → `search-field.js:4-22`）

- `div.search-field` > search 图标 + `input[type="search"][autocomplete="off"][aria-label="搜索活动"][placeholder="搜索活动名称、类型或地点"]`
  + `button.search-field__clear[type="button"][aria-label="清除搜索"]`（`hidden = !value`）。
- **180ms debounce**（`:4`）；`compositionstart` 清定时器（`:11`）；`compositionend` 重新计时（`:12`）；
  `input` 仅在 `!composing && !event.isComposing` 时计时（`:13-16`）→ **IME 组词期间不筛选**；
  **Enter 立即 emit**（同样排除 IME，`:17`）；clear 点击 → 置空 + `input.focus()` + 立即 emit（`:18`）。
- `setValue(next)` 清定时器、写值、同步 clear 可见性，**不 emit**（`:20`）；`dispose` 清定时器（`:21`）。
- web 侧**没有** SearchField 组件（grep 确认）→ 在 `_events/search-field.tsx` 自建并照抄上述语义；
  不要改用 `Field type="search"`（它没有 debounce / IME / clear 契约）。

### 8.2 类别（`events.js:76-88`）

- `field({label:'活动类别', name:'activity-kind', value:state.kind, options:choices, onInput})`
  + class `activity-category-field` + `.field__label` 加 `sr-only`（`:85-86`）
  → web 侧 `Field label="活动类别" labelHidden name="activity-kind" options={choices}`（`field.tsx:28-55`）。
- `choices = [{value:'', label:'全部类别', description:`${programmes.size} 项活动`}, ...options.map(v => ({value:v, label:v, description:`${counts.get(v)||0} 项活动`}))]`（`:80`）。
- `options` 来自 `categoryFacets(all, payload.facets.categories)`（`:223`），初始 `categoryFacets([])`（`:100`）。
  **`categoryFacets` 忽略 `events` 参数，恒返回 `ACTIVITY_CATEGORY_OPTIONS`**
  （`activity-taxonomy.js:23-25`）→ 七个类别恒定出现，计数可能为 `0 项活动`。
- **计数口径**（`:78-79`）：按 programme 去重，key = `eventCategory(e)==='blood' ? 'blood-programme' : e.eventId`；
  每个 programme 只计一次，按 `activityKind` 累加 → **献血多班次只给「献血车专项」+1**；
  `全部类别` 的 description 是 programme 总数。
- **同值短路**（`:81`）：新旧 options 的 value 序列 JSON 相同 → 只更新
  `option.dataset.description` 与 `.select-menu__description` 文本，并同步 `control.value`，
  **不重建 field**（保住焦点与展开态）。React 侧对应「options 稳定 + 只改 description」，
  不要每次渲染重挂 `SelectMenu`。
- 7 类 + 全部 = **8 项 > 7 → 可搜索**（`select.js:9-10`；`select-menu.tsx:43, 106`）。
  搜索只匹配 label（NFKC + trim + 小写子串），绝不改稳定值（`NOTES.md:52-55`）。
  搜索框 placeholder `输入关键词筛选`，无匹配 `没有匹配项，试试其他关键词`（`select.js:14-15, 31-32`）。
- **快捷筛选与下拉双向同步**：`categories.setValue(state.kind)`（`events.js:136`）；
  点图标是 **toggle**（`state.kind = state.kind===value ? '' : value`，`:42`），
  并同步 `kindField.control.value`（`:43`）。

### 8.3 校区（`events.js:89-99`）

- `choices = [{value:'', label:'全部校区'}, ...campuses.map(v => ({value:v, label:v}))]`；
  `field({label:'校区', name:'activity-campus'})`，label `sr-only`（`:97`）。
- 选项**来自已加载活动**：`[...new Set(all.map(e => e.campus).filter(Boolean))]`（`:224`）。
  注释 `:89-90` 逐字：*"Campus options come from the loaded activities, so the control can never
  offer a value that would filter the list down to nothing."*
- 数据到达后若 `state.campus` 不在选项里 → **清空**（`:225`）。同值短路（`:93`）。
- ≤7 项时不可搜索（`select.js:9-10`）。

### 8.4 地区 / 状态（`events.js:47-70`）

- 地区：`segmented({role:'radiogroup', layout:'equal', items: EVENT_CATEGORIES.filter(v!=='blood').map(带 compactLabel {nanjing:'南京', suzhou:'苏州'}), value:state.region, ariaLabel:'按地区筛选'})`
  → 三项 `全部` / `南京地区` / `苏州地区`（`event-category.js:1-6`）。
- 状态：同构，四项 `全部`(`''`) / `报名中` / `进行中` / `已结束`，`ariaLabel:'按状态筛选'`，
  onChange 里显式 `statusControl.setValue(value)`（`:58`）。
- segmented 契约（`primitives.js:454-514`）：`radiogroup`/`radio`、roving tabindex、
  Arrow/Home/End 循环（`:501-512`）、equal 布局给每个 radio 设 `aria-label=item.label`（`:464`）、
  `--choices`/`--choice` 驱动指示器 `translateX(calc(var(--choice)*100%))`、
  `transition:transform 220ms cubic-bezier(.22,1,.36,1)`（`portal-discovery.css:17-18`）；
  `filter-segments--keyboard` 关过渡（`:23`；pointerdown 移除 `primitives.js:500`，keydown 添加 `:509`）；
  reduced-motion 也关过渡（`portal-discovery.css:42-43`）。
  **equal 布局的 `setValue` 会把未知值 coerce 成第一项**（`primitives.js:487`）→ §14 D16。
- web 侧 `Segmented`（`segmented.tsx:30`）已支持 `role='radiogroup'`、`layout='equal'`、
  `compactLabel`（小屏 `hidden sheet:inline` 切换，对应 `portal-discovery.css:38-39`）。
- 两组都以「全部」开头 → CSS `::before` 给可见组名 **`地区`** / **`状态`**
  （`events-plaza.css:99-101`，注释 `:95-97`）。**迁移必须保留这两个可见标签**，
  用真实文本节点而不是 CSS `content`（可朗读、可翻译）。

### 8.5 当前筛选 chips 与清除（`events.js:107-133`）

- labels 逐字：`{q:'搜索', status:'状态', category:'专项', region:'地区', kind:'类别', campus:'校区'}`（`:113`）。
- 只渲染 truthy 的键，顺序 = `Object.keys(labels)`；容器 `hidden = !selected.length`（`:114-115`）。
- chip = `button({label:`${labels[key]}：${value}`, ariaLabel:`清除${labels[key]}：${value}`, iconAfter:'close', variant:'secondary', size:'sm'})`
  （**全角冒号 `：`**，`:118`）。`category`/`region` 的 value 显示
  `EVENT_CATEGORIES.find(...)?.label`（即 `献血车专项`/`南京地区`/`苏州地区`），其余显示原始 state 值（`:117`）。
- 末尾追加 **`重置全部`**（ghost, sm，`:132`）。
- **单键清除**：置空 → 同步对应控件 → `apply()` → **焦点恢复**（`:126-130`）：
  `status`/`region` → 该组 `[aria-checked="true"]`；`kind`/`campus` → `[role="combobox"]`；
  `q` → 搜索输入框。
- **`clearFilters()`**（`:107-111`）：六个键全置 `''`（**`status` 也变成 `''` 即「全部」，
  不是回到默认 `报名中`**），同步全部控件，`apply()`，`searchBox.input.focus()`。
- web 侧 `Chip`（`badge.tsx:48`）是 `aria-pressed` 语义；这里的 chip 是**清除动作**，不是 toggle
  → 用 `Button variant="secondary" size="sm" iconAfter={X}` + `aria-label`，
  **不要套 Chip 的 aria-pressed**（会误报选中态）。

## 9. 列表渲染、计数、空态 / 加载态 / 错误态

### 9.1 `apply()` 顺序（`events.js:134-185`，顺序本身是契约）

1. `renderActiveFilters()`（`:135`）
2. `categories.setValue(state.kind)`（`:136`）
3. `persist` → `patchQuery(...)`（`:137`）
4. `needle = state.q.trim().toLowerCase()`（`:138`）
5. **六级过滤，顺序固定**（`:139-147`）：
   `category`(`eventCategory`) → `region`(`activityRegion`) → `kind`(`activityKind`) →
   `campus`(`event.campus`) → `status`(`event.status`) →
   needle 子串匹配 `` `${event.name} ${event.type} ${event.description} ${event.location}` ``（小写）
6. **排序升序**（`:147`）：`(a,b) => new Date(a.startAt||a.registrationEnd) - new Date(b.startAt||b.registrationEnd)`
   （最早在前）。两者都缺 → `NaN` → 顺序未定义（§14 D4）。
7. 计数 + `dataset.count` + `dataset.layout`（`:149-154`）
8. `captureRects(qsa('[data-flip-key]', listSlot))`（`:155`）
9. 空态或行列表（`:156-183`）
10. `if(!keyboardInput) playFlip(...)`（`:184`）

### 9.2 计数与 live region

`countNode = p.t-caption[role="status"][aria-live="polite"][aria-atomic="true"]`（`:35`），
文本逐字 **`当前可查看 ${count} 项活动`**（`:150`），
`count = filtered.length - bloodCount + (bloodCount ? 1 : 0)`（`:152`）。
`listSlot.dataset.count = String(count)`、`dataset.layout = count===0 ? 'empty' : 'list'`（`:153-154`）
→ CSS 靠 `[data-layout]` 切网格（`events-plaza.css:128-129`）。筛选变化必须播报。

### 9.3 FLIP 与键盘抑制

`keyboardInput` 由根节点 **capture 阶段 `keydown` → true**、**`pointerdown` → false**（`:192`）
→ **键盘操作时不做位移动画**（避免焦点跳动）。
web 侧 `captureRects`/`playFlip` 已在 `lib/motion.ts:56, 65`（`DUR.slower=380`、`EASE.out`、
新 key 淡入 `translateY(8px) scale(0.99)`、reduced-motion no-op，对应 `core/motion.js:164-188`）。
React 里必须在 **DOM 更新前**捕获矩形（`useLayoutEffect` 的清理阶段等等价手法），不要渲染后再量。

### 9.4 加载态

`div#activity-results.stack-4.discovery-results` 初始 **三个 `skeletonBlock('120px')`**（`:34`）。
原生 `skeletonBlock` 写 `node.style.minHeight`（`primitives.js:708-712`）→ **CSP 禁止**；
用 `SkeletonBlock className`（`skeleton.tsx:43`）+ Tailwind 高度类。
`useAsyncRegion` 的骨架只在首次成功前出现（`async-region.tsx:112`）。

### 9.5 空态（`:156-177`，逐字）

`narrowed = state.q || state.status || state.category || state.region || state.kind || state.campus`
（**默认 `status='报名中'` 就算 narrowed**）。

| 条件 | title | description | action |
| --- | --- | --- | --- |
| `narrowed` | `没有符合条件的活动` | `试试减少一个筛选条件，或清除筛选查看全部活动。` | `清除筛选`（secondary，icon `close`，onClick = `clearFilters`） |
| 否则 | `暂时没有公开活动` | `新的急救培训、无偿献血宣传与生命教育课程发布后会出现在这里。` | `了解温暖连接`（primary，icon `heart`，href `/warmth`） |

`iconName:'calendar'`（`:160`）→ `EmptyState icon={shellIcon('calendar')}`（`empty-state.tsx:6-18`）。
`/warmth` 未迁移 → `ButtonLink`。**原生空态没有 retry**（§14 D13）。

### 9.6 错误态（`:236-240`，逐字）

- title = `displayed ? '活动更新暂未完成，正在显示此前列表' : '活动列表无法加载'`
- `displayed ? listSlot.append(feedback) : listSlot.replaceChildren(feedback)`
- `onRetry: () => navigate('/events', {replace:true})`（**丢查询串**，§14 D1）
- cause 梯子与按钮文案（`primitives.js:732-763` / web `errorCause`，`error-state.tsx:14-21`）：
  `浏览器与平台服务之间的连接中断。` / `登录会话已过期，需要重新登录。` /
  `当前账号没有访问该数据的权限。` / `操作较频繁，请稍后重试。` /
  `暂时无法加载，请稍后重试。` / `请稍后重试。`；
  按钮 **`重新加载`**（primary，refresh）/ **`返回`**（ghost，chevronLeft）。
- 迁移用 `useAsyncRegion`：首次失败 → `error`（清空数据）；已有数据刷新失败 → `refreshError`
  （**保留列表 + 下方追加带 retry 的错误态**，`async-region.tsx:78-88, 115-119`）。
  这正好覆盖原生两种 title，但**不要复刻 append 累积**（§14 D2）。
  `AsyncRegion` 默认 `errorTitle='这个区域无法加载'`（`:108`）→ **必须显式传**上面两个逐字 title。

## 10. framed 主视觉（广场变体）

入口 `plazaHero({label, ariaLabel, slides, copy, actions, intervalMs=6500, variant='plaza', framed=variant==='plaza'})`
（`plaza-hero.js:18-27`）。广场传参见 `events-showcase.js:10-21`。

### 10.1 结构（`plaza-hero.js:159-180`）

```
section.events-hero.plaza-hero.events-hero--framed
        [aria-label="活动广场精选"][aria-roledescription="轮播"][data-plaza-hero=""]
├─ div.events-hero__art
├─ div.events-hero__light-field-layer[aria-hidden=true] > lightField({className:'events-hero__light-field', quiet:true})
├─ div.events-hero__copy        (eyebrow + h1 + motto)
├─ div.events-hero__copy-footer (description + actions)
├─ div.events-hero__caption-bar (caption + controls)
└─ span.sr-only[role=status][aria-live=polite]
```

- **framed 没有圆点**（`:37` `dots = framed ? null : …`）→ 不要加回来
  （Owner 已确认取消，`HOME_SPEC.md:136`）。
- copy（`:149-157`）：`p.events-hero__eyebrow`(label) + `h1`(copy.title，`:151`) + `p.events-hero__motto`；
  **framed 把 description 与 actions 移进 `div.events-hero__copy-footer`**（`:156`），copy 里不含它们
  （`:153-154` 显式置 null）。子节点顺序 = art、光场层、copy、copy-footer、captionBar、announce（`:175-180`）。
- `aria-roledescription` 是 **`轮播`**（`:161`），不是首页默认的 `轮播图`
  （`home-banner.tsx:77`）；`liveRole='status'`（`:52`，banner 变体才用 `log`）。

### 10.2 caption bar（`:46-49, 74-78`）

- `div.events-hero__caption-bar` > `p.events-hero__caption` > `span.events-hero__caption-text`；
  同级 `div.events-hero__controls` = prev、counter、next、
  `span.events-hero__control-divider[aria-hidden=true]`、pause。
- **caption 是纯文本，不是链接**（对比首页 `home-banner.tsx:218-229` 的外链 + `红会影像` label + external 图标）。
- caption 文本 = `slide.alt || copy.placeholderTitle || '活动影像'`，并同步父节点 `title`（`:75-76`）。
- counter = `${pad2(current+1)} / ${pad2(items.length)}`（`01 / 06`），
  `aria-label` = `第 ${current+1} 张，共 ${items.length} 张`（`:77-78`）。
- prev/next aria-label = **`上一张` / `下一张`**（`:42-43`），图标 `chevronLeft`/`chevronRight`。
- pause 文案 **`暂停轮播` ↔ `播放轮播`**（`:38-41`）。

### 10.3 影像与裁切焦点（`:60-70`）

`managedImage(slide.image, {alt: slide.alt, priority, loading: prefetch?'eager':undefined,
fetchpriority: prefetch?'low':undefined, sizes: framedHeroSizes, vars:{'hero-position': slide.position||'center'}})`
（`:61-67`，sizes 三元在 `:65`：banner→`BANNER_SIZES`、framed→`framedHeroSizes`、否则 `HERO_SIZES`）；
无 MEDIA 条目时兜底 `width=1920, height=1280`（`:68`）。

- **`framedHeroSizes = '(max-width: 640px) calc(100vw - 34px), (max-width: 1199px) 62vw, (max-width: 1699px) 884px, 1040px'`**
  （原生 `image-source.js:8`，注释 `:5-7` 说明为什么与首页不同）——**不是** `heroSizes`（`image-source.js:4`）。
  **已转发**：`import { framedHeroSizes } from '@njuredcross/shared/image-source'`
  （`packages/shared/src/image-source.js:12`、`types/image-source.d.ts:4`）→ 不要抄字符串。
- `--hero-position` 必须走 `useCssVars`（`use-css-vars.ts:32`）挂在帧容器上，
  CSS 用 `object-position:var(--hero-position,center)`（`events-plaza.css:47`）。
  **不要写 `style={{}}`**（`NOTES.md:26-30`）。
- 六张 slide（`plaza-slides.js:15-22`，逐字；`ACTIVITY(i,alt)` → `/assets/events-carousel/activity-0${i}.webp`，`:11`）：

| # | image | alt | position |
| --- | --- | --- | --- |
| 1 | `/assets/events-carousel/activity-01.webp` | `南京大学红十字会青春风采展志愿者合影` | `50% 48%` |
| 2 | `/assets/events-carousel/activity-02.webp` | `红十字会成员手持会旗与项目奖牌合影` | `50% 45%` |
| 3 | `/assets/events-carousel/activity-03.webp` | `红十字志愿者在教室内手持会旗合影` | `50% 45%` |
| 4 | `/assets/events-carousel/activity-04.webp` | `生命的信任宣讲会南京大学篇现场合影` | `50% 50%` |
| 5 | `/assets/events-carousel/activity-05.webp` | `南京大学博爱青春服务队活动合影` | `50% 65%` |
| 6 | `/assets/events-carousel/activity-06.webp` | `红十字青年交流活动现场合影` | `50% 55%` |

- 全部 `MEDIA` 条目 `width:1920, height:1280, cropped:false`（`media-manifest.js:53-94`），
  变体 `/assets/volunteers/optimized/activity-N-{320,480,960,1600}-{hash}.webp?v={hash}`。
- **两级回退 + `referrerpolicy="no-referrer"` 恒定**：复用 `ManagedImage`
  （`managed-image.tsx:41-69`，sticky 回退、`referrerPolicy` 在 `:65`）。
  原生契约见 `image-source.js:12-38`：`load` 清 `data-fallback`（`:21`）；首次 `error` 且有 media →
  `pending` + `onFallback()` + 去掉 srcset/sizes + `src=source`（`:23-28`）；再失败 → `failed` + `onFailure()`（`:30-31`）。
- `imageReady`：`complete && naturalWidth` 立即 resolve；否则监听 load/error，**4000ms 超时**；
  `data-fallback==='pending'` 时不算失败；**不要 `await decode()`**
  （`image-source.js:43-61`，超时 `:56`、pending 判定 `:55` / `managed-image.tsx:78-98`）。
- `mayPrefetch()`：`!document.hidden && !saveData && !/^(slow-)?2g$/.test(effectiveType)`
  （`image-source.js:63-66` / `managed-image.tsx:105-108`）。

### 10.4 占位与失败提示（逐字）

- 占位（`:54-57`）：`div.events-hero__placeholder` >
  `img[src="/assets/nju-red-cross-emblem-128.webp"][alt=""][width=96][height=96]` +
  `span.events-hero__placeholder-title` = `copy.placeholderTitle || '校园里的每一份善意'` +
  `small` = **`活动影像 · 客照待传`**。
  **与首页 `活动影像待更新` 不同**（`home-photo.tsx:73`），不要混用。
- 加载失败（`:58`）：`p.events-hero__missing[role="status"]` = **`这张影像暂未加载`**。
- `items = slides.length ? slides : [{alt:''}]`（`:31`）→ 空 slides 时走占位，计数为 `01 / 01`。

### 10.5 换片与预取

- `show(index, manual)`（`:105-132`）：`current = (index+len)%len`；`ticket = ++request`（序列守卫）。
  - 无 image → `commit(placeholder(), true, slide)`
  - **首帧**（`!art.childElementCount`）→ `commit(next, false, slide)` 立即显示，`priority:true`
  - 后续帧 → `art.setAttribute('aria-busy','true')`，`imageReady(next).then(...)` 才 commit；
    失败 → 移除 `aria-busy` + `art.append(missing)`，**保留当前影像**（`:118-123`）
  - `node.isConnected && ticket===request` 双重守卫（`:117, 119`）
  - 手动切换播报（`:127-130`）：`第 ${current+1} 张，共 ${len} 张${slide.alt ? `：${slide.alt}` : ''}`；
    **自动播放不播报**；随后 `schedule()`
  - 每次 show 结束都 `prefetchNext()`（`:131`）
- `commit(next, animate, slide)`（`:71-96`）：先 `missing.remove()` + 移除 `aria-busy`；
  framed 且有 slide 时更新 caption/counter；
  `!animate || !previous.length || reduced.matches || variant==='banner'` → 直接 `replaceChildren`；
  否则 `next.dataset.heroEntering=''` → `art.append(next)` → rAF 加 `is-visible` →
  **`CROSSFADE_MS = 420`**（`:16`）后移除旧帧并清标记。
  CSS 在 `components.css:69-81`（`[data-plaza-hero] img[data-hero-entering]`），
  **web 侧已移植到 `plaza.css:336-357`**（含 reduced 降级）；
  token 双降级 `tokens.css:291 → :516`（`--dur-crossfade:420ms → 1ms`）。
- **与首页实现的差异**：`home-banner.tsx:200-215` 把所有帧常驻挂载 + `data-offset` + `inert`；
  原生广场是**单帧 + 420ms 交叉淡入**。两种都可接受，但必须保证：非当前帧不可聚焦/不可点击、
  慢链路不空窗、失败保留旧帧、`aria-busy` 与 `这张影像暂未加载` 仍要出现。
- `prefetchNext()`（`:97-104`）：`items.length>=2 && mayPrefetch()`；`index=(current+1)%len`；
  已预取或无 image 跳过；detached warm img（`loading:'eager'`、`fetchpriority:'low'`）；
  `imageReady(warm).catch(() => prefetched.delete(index))`。

### 10.6 自动播放条件（`:133-139`）

`clearInterval` 后，**仅当全部满足**才 `setInterval(() => show(current+1), 6500)`（`:137`）：
`!paused && !hovered && !document.hidden && !node.contains(document.activeElement) && !reduced.matches && items.length>1`

- **焦点判定用 `node.contains(document.activeElement)`**，不是布尔 flag
  （对比 `home-banner.tsx:90, 111` 的 `focused`）。
- `mouseenter` → `hovered=true` + `clearInterval`；`mouseleave` → `hovered=false` + `schedule()`；
  `focusin` → `clearInterval`；`focusout` → 仅当 `!node.contains(event.relatedTarget)` 才 `schedule()`（`:164-167`）。
- `visibilitychange`：hidden → `clearInterval`，否则 `schedule()`（`:140-141`）。
- `keydown` ArrowLeft/Right → `preventDefault()` → `show(current∓1, true)` → **然后 `clearInterval`**（`:168-173`）
  → 原生缺陷：`show(manual)` 内部先 `schedule()` 再被清掉，自动播放停到下一次
  mouseleave/focusout/visibility/pause（§14 D11）。
- 卸载：`clearInterval` + `clearTimeout(fadeTimer)` + 移除 visibility 监听 + `prefetched.clear()`（`:184-189`）。

### 10.7 装饰层

- 光场（`:176`）：`lightField({className:'events-hero__light-field', quiet:true})` =
  `div.light-field.light-field--quiet[aria-hidden=true]` > 4 × `span.light-field__spark`
  （`light-field.js:4-10`）。**framed 下被 CSS 隐藏**（`events-plaza.css:370`
  `.events-hero__light-field-layer{display:none}`）→ 可以渲染但不可见，不要为它引 GSAP。
- `page-art`：`page-art.js:7, 14-28` 会把场景挂到 `.event-browser--aligned`，但
  `events-plaza.css:65` `.events-hero > .page-art{display:none}` → **广场不显示 page-art，不要迁移**。

### 10.8 布局与断点（`events-plaza.css`）

- framed（`:341-351`）：`grid-template-columns:minmax(0,35%) minmax(0,65%)`；
  `grid-template-rows:clamp(360px,34vw,520px) 50px`；
  `min-height:0; width:100%; margin:0; padding:0; border:1px solid var(--plaza-line);
  border-radius:12px; background:#fff9`。
  `display:grid; position:relative; isolation:isolate; align-items:stretch; overflow:hidden`
  来自基础 `.events-hero`（`:32`，同时设 `min-height:320px; margin:0 -36px; padding-inline-start:36px`，
  被 framed 归零）；art 的 `position:relative; inset:auto; z-index:0` 在 `:46`，
  `> img` 的 `object-fit:cover` + `object-position:var(--hero-position,center)` 在 `:47`。
  **caption bar 是 50px，不是首页的 52px**（`tokens.css:278 --hero-bar:52px` 是首页值）。
  → **web 侧 `plaza.css:39-54` 已把基础 + framed 合并成一条规则，50px 写在 `:45`**：
  沿用该类名即可，**不需要新令牌，也不要改 `tokens.css`**（§15 R6 已降级为「接线」）。
- framed h1 覆盖（`:360`）：`font-size:clamp(32px,3vw,44px); line-height:1.24; letter-spacing:0`；
  `font-weight:750` 继承 `:194`，`color:var(--plaza-deep)`/`text-wrap:balance`/`overflow-wrap:anywhere`
  继承 `:36`。web 侧对应 `plaza.css:93-103`（已合并，值一致）。
- ≥1200（`:384-387`）：`max-width:1360px; margin-inline:auto`，copy `padding:24px 34px 100px`。
- ≥1700（`:388-390`）：`max-width:1600px`。
- 641–900（`:391-398`）：`38%/62%`，rows `340px 50px`，copy `justify-content:flex-start; padding:24px 20px 108px`，
  copy-footer `padding:0 20px 24px`，h1 `clamp(24px,3.6vw,28px)`，description 13px，actions gap 10。
- ≤640（`:399-416`）：单列，rows `auto auto 56px auto`；copy row1 `padding:19px 18px 17px`；
  eyebrow 10px；h1 29px/1.25；motto 15px；description 13px；art row2 **`aspect-ratio:3/2` + `object-fit:contain`**；
  caption-bar row3 **56px**、caption `max-width:46%`/10px；arrow 40×44（min-height 44）；
  counter `min-width:51px`/11px；pause `min 44×44`/10px；copy-footer row4 `padding:15px 18px 18px`；actions gap 14。
- 首屏兜底 `.events-hero{min-height:440px}`（`components.css:95`）、广场基础层改 `min-height:320px`
  （`events-plaza.css:32`）防 CLS；framed 用 `min-height:0` 覆盖两者 → 迁移要保证首屏不跳动
  （占位/骨架尺寸先就位）。
- **web 侧断点已就位**：`plaza.css:359-380`（641–900）、`:382-467`（≤640，含 `contain` 与 56px 底栏、
  44px 触摸目标）；≥1200/≥1700 的 1360/1600 上限由 `.shell-container` 承担
  （`shell.css:12-22`、`tokens.css:268-271`），`plaza.css:4-9` 明确说明这是有意取代原生负 margin 出血。
- 外框（`:16`）：`.plaza-frame{max-width:1280px; margin:auto; padding:0 36px 40px; min-height:100%;
  display:grid; align-content:start; gap:24px}`；≤640 `padding:0 16px 24px; gap:16px`（`:169`）。
  ≥1200（`:232-263`）frame 变全宽 `padding-inline:40px; gap:22px`，
  子元素 `width:100%; max-width:1360px; margin-inline:auto`，
  hero `margin-inline:-40px; padding-inline-start:max(40px, calc(40px + (100% - 1360px)/2))`；
  ≥1700（`:266-277`）子元素 1600、hero 用 1600 计算。
  注释 `:226-231` 说明**用百分比而不是 `100vw`**：Chromium 在 125% 布局缩放下把 `vw` 解析成
  未缩放视口，`100vw` 出血会宽 1.25 倍并把标题裁掉。
- **web 侧壳层已经是 `.shell-container`**（`shell.css:12-22`；`tokens.css:268-271`：
  1360 / ≥1700 1600 / gutter 40 / ≤768 16）→ 迁移用 `.shell-container` 统一边界，
  hero 与 categories / filters / results / guide **左右边缘像素级一致**（`NOTES.md:167-169`）。
  不要照抄原生 `-40px` 负 margin hack，除非截图证明壳层下仍需要。

## 11. 参与流程 guide

`aside.events-guide[aria-label="参与流程"]` > `h2` **`参与流程`** + `ol` > 4 `li`，
每 `li` > `b`（序号 `1..4`）+ `div` > `strong`（title）+ `span`（detail）
（`events-showcase.js:37-39`，文案见 §3）。

视觉（`events-plaza.css:161-163`）：`display:flex; align-items:center; gap:22px; padding:20px;
background:#faeeea; border-radius:12px; color:var(--plaza-red)`；
`h2` 18px `white-space:nowrap`；`ol` `list-style:none`、4 列 grid gap 22、`flex:1`；
`li` flex gap 12；序号圆 **32×32**、`background:#b82940`、白字、`font:20px/1 Arial,sans-serif`、
`font-variant-numeric:lining-nums tabular-nums`；`strong` 13px block；`span` 11px `#6b665f` margin-top 4。
≤900 改为纵向、`ol` 满宽 gap 12（`:168`）；≤640 `ol` 2 列 gap 18（`:169`）。

**纯静态说明，不是可点击步骤条** → 不要加 `aria-current`、不要加路由跳转。

## 12. 会话门禁与报名 / 取消 / 签到（跨路由，均未迁移）

广场本身**完全匿名可用**（`main.js:231, 238-241`）。所有写操作都在下游路由：

- 行动作 → `/events/{eventId}`（`activity-row.js:46`）；献血 → `/workflow-events?type=blood`
  （`blood-entry.js:23`）。两者都**未迁移**（`navigation.ts:39` `MIGRATED_ROUTES = new Set(['/'])`）
  → `ButtonLink`/`ShellLink`（`NOTES.md:170-174`）。
- **`loginHref()`**（`auth-gate.js:29-31`）= `/login?next=${encodeURIComponent(location.pathname + location.search)}`。
  - 在 `/events?category=blood&q=x` 上触发登录 → **`/login?next=%2Fevents%3Fcategory%3Dblood%26q%3Dx`**。
  - 但**广场页自身没有登录门**：报名点击发生在详情页。详情页未登录 →
    `notify.info('报名需要先登录','登录后这条报名会归属到你的账号，可在会员中心查看。')` +
    `navigate(loginHref())`（`event-detail.js:286-290`），此时 next 是 `/events%2F{eventId}`。
  - `/workflow-events` 用另一套：`loginPath(e) = `/login?next=${encodeURIComponent(workflowEventPath(e, calendarState.week))}``
    （`workflow-events.js:46`）；`workflowEventPath`（`workflow-links.js:6-13`）：
    blood → `?type=blood&slot={id}[&week=…]`，其他 → `?event={id}`。
    未登录按钮文案 **`登录后报名`**（`:81`）、满员关注 **`登录后关注`**（`:52`）。
  - **迁移广场时不要自造 login 跳转**；若将来把报名抽屉搬进广场，必须沿用
    `encodeURIComponent(pathname + search)` 口径。
- 详情页分支（`event-detail.js:257-262`）：`registryType` → specialRegistryPage；
  `isClosedActivity && !scheduled` → closedActivityPage；`workflowId` → workflowEventsPage
  （`query={event:workflowId}`）。
- 报名抽屉（`event-detail.js:27-232`）：width **520**（`:95`），步骤 `['填写信息','确认授权','完成']`（`:31`）；
  资料门 `notify.error('请先在会员中心完善姓名和邮箱验证')` + `navigate('/me')`（`:28-29`）；
  名额提示（`:56-63`）：满员 `该场次/活动名额已满。提交后你会进入候补队列…`（title `提交结果：进入候补`）；
  未满 `提交后名额将立即确认，剩余名额 N → N-1，并生成仅你可见的签到凭证。`（title `提交结果：直接确认`）；
  回执（`:160-213`）`报名已确认` / `已进入候补（第 N 位）`、`现场签到凭证`、
  `请保存这张二维码或记下报名编号。签到码只在本次响应中出现，平台只保存它的摘要，无法二次展示。`、
  `复制报名编号`、`下载凭证图片`。**只有 `submitting` 防重复提交（`:116-118`），没有草稿守卫** → §14 D8。
- 关闭态（`closed-activity.js:9-25`）：`返回活动广场`、badge `event.type||'公益活动'`、
  facts `活动时间`/`活动地点`（缺值 `待公布`）、`活动介绍`、`场次安排`、`时间`/`地点`。
- 取消/请假（`workflow-events.js:105`）：POST `${path}/leave`，body `{reason}`；
  文案 `申请取消报名`/`申请请假`，字段 `请假原因` maxlength 500 required。
- 照片签到（`workflow-events.js:106`）：POST `${path}/attendance`，form 上传；
  `提交照片签到`、`请选择 JPEG、PNG 或 WebP 现场照片`、`签到证据已提交，等待管理员核验`。
- 班次报名（`workflow-events.js:75-78`）：POST `/api/portal/workflow/events/{id}/register`，
  body `{consent:true}`；反馈（`:53-70`）`正在提交报名，请稍候…` / `报名成功。` / `报名已提交。` /
  `提交结果确认中，稍后可在报名记录中查看。` / `报名未完成：${message}`。
- 详情页 404/错误（`event-detail.js:391-404`）：`这个活动不存在或尚未公开` / `活动详情无法加载`。

这些路由**本次不迁移**；写在这里是为了让广场的链接、文案与门禁口径不漂移。
真要迁移它们，必须按 `NOTES.md:38-49` 的 overlay / 草稿守卫 / DataTable 契约重做，而不是照抄原生。

## 13. 视觉与硬约束

- **CSP**（`NOTES.md:20-33`）：页面 `export const dynamic = 'force-dynamic'`
  （`(portal)/layout.tsx:5` 已声明，页面仍显式声明）；**禁 `style={{…}}`**；
  动态值走 `useCssVars`/`setCssVars`（`use-css-vars.ts:19, 32`）或 Motion/WAAPI；
  **禁外部 CDN**（字体也必须自托管）。
- **容器**：`.shell-container`（`shell.css:12-22`；`tokens.css:268-271`）；
  hero 与下方所有区块边缘严格对齐。
- **广场令牌**（`events-plaza.css:3-7`）：`--plaza-paper:#fcf9f5`、`--plaza-red:#b50b30`、
  `--plaza-deep:#920825`、`--plaza-ink:#10243b`、`--plaza-muted:#657082`、`--plaza-line:#eee6df`；
  `:10-14` 另设 `color/background`、`--accent:var(--plaza-red)`、`--accent-soft:#fbedeb`、`overflow-x:clip`。
  这些是**广场局部令牌**，不要写进 `tokens.css`/`themes.css`。
  **web 侧已由 `plaza.css:14-30` 的 `.plaza-surface` 提供完全同值的一套** → 页面根挂 `plaza-surface`
  直接复用，**不要在 `_events/events.css` 重复声明**（重复声明会造第二份语义源）。
  基础 `--plaza-sans/--plaza-serif` 在 `:5` 指向 `var(--font-role-ui)`/`var(--font-role-editorial)`，
  字面字体栈在 `:182` 覆盖（见下）。
- **五主题** dawn/sail/garden/iris/amber 全部要能跟随（`NOTES.md:64-66`）；主题色由 `themes.css` 提供，
  不要重复声明。广场红是品牌色，但**五主题下文字/背景对比度都要 ≥4.5:1**
  （`events-plaza.css:86` 注释明确要求类别说明小字达标）。
- **focus-visible**：`outline:3px solid var(--plaza-red); outline-offset:4px`（`events-plaza.css:24`；
  web 侧 `plaza.css:32-35` 已提供）。
- **容器查询**：`.portal .event-browser--aligned{container-type:inline-size}`（`discovery-art.css:209`）；
  筛选栏 `@container` 断点 **1199 / 1100 / 660**（`events-plaza.css:107-119`）：
  ≤1199 变 6 列（search span3 / kind span2 / campus span1 / region span3 / status span3）；
  ≤1100 segmented 按钮 13px、`padding-inline:3px`；≤660 单列。
  注释 `:103-106` 说明**按容器而不是视口**：浏览器/文字缩放会缩小内容盒但不改视口宽度。
  → 迁移必须保留容器查询语义，不要换成媒体查询。
- **行高内容驱动**（`events-plaza.css:130` `min-height:0`）；**不要写死行高**。
- **溢出**：`overflow-x:clip`（`:13`）→ 320px 不得横向滚动。
- **字体**（`events-fonts.js:7-26` + `events-fonts.css:2-5`）：四个自托管 `@font-face`——
  `NJU Heading` 400/700（CJK `unicode-range` 子集，`/assets/fonts/events/ui-400.woff2`、`ui-700.woff2`）、
  `Events Serif` 200–900（`title.woff2`）、`Events Running` 400（`wordmark.woff2`），全部 `font-display:swap`。
  原生用 `link[rel=stylesheet][media=print][data-deferred-style]` 延迟加载、`load` 后翻 `media='all'`
  （`:18-21`），并设 `documentElement.dataset.eventsTypography='true'`（`:13`）；
  只在 `/events`、`/events/*`、`/design/events-plaza.html` 生效（`:8-10, 26`）。
  - 字面栈（`events-plaza.css:182`）：`--plaza-sans:'NJU Heading','Microsoft YaHei','PingFang SC',sans-serif`；
    `--plaza-serif:'Events Serif','Noto Serif CJK SC','Songti SC','SimSun',serif`。
    `:177-181` 还把 `--font-sans/--font-heading/--font-ui/--font-reading/--font-numeric` 全指向 NJU Heading。
  - hero h1 用 serif、`font-weight:750`、基础 `clamp(32px,4.1vw,54px)`（`:194`，另见 `:36`），
    **framed 覆盖为 `clamp(32px,3vw,44px)` + `letter-spacing:0`**（`:360`）；
    motto 最终 = serif + **`font-weight:600` + `letter-spacing:.16em` + `line-height:1.5`**（`:195`
    压过 `:37` 的 `.2em`）+ `color:var(--plaza-deep)`（`:37`），framed `font-size:17px; margin:5px 0 10px`（`:361`）；
    description sans 400（`:197`）。
    ⚠ **共享 `plaza.css:105-111` 与之不符**：写的是 `letter-spacing:0.2em`，且**缺 `font-weight:600`
    与 `line-height:1.5`** → 见 §15 R6 / §16 G12，不要照抄共享表的值当 parity。
  - **`近期活动` h2 最终是 sans**：`:125` 先声明 serif 24px `#352d29` + 下划线
    `color-mix(--plaza-red 40%)`，但 `:206` 覆盖成 `font-family:var(--plaza-sans); font-size:24px; font-weight:700`。
  - 日期块 `b` 同理：`:135` Georgia 30px → `:208` 覆盖为 `--plaza-sans` 700。
  - 类别按钮文字 `strong` 15px/700、说明 12px/400，两者 `nowrap + ellipsis`（`:199-201`）；
    641–1000 时 `strong` `clamp(10px,1.3vw,14px)`（`:202-205`）；
    ≤640 时 categories 变 **12 列 grid、每项 span 4、前四项 span 3**（`:215-218`），
    `strong` `clamp(10px,3vw,14px)`、说明 11px（`:220-221`）。
  - **web 侧完全没有这套字体**（grep `NJU Heading`/`Events Serif`/`events-fonts` 在 `web/` 零命中）
    → §15 R5。落地前用系统栈兜底，**不要引外部 CDN 字体**，也不要声称视觉已 parity。
- **动效**：`prefers-reduced-motion` 双降级（`tokens.css:516`、`portal-discovery.css:42-43`、
  `components.css:69-81`、`events-plaza.css:170` 的 `scroll-behavior:auto!important`）；
  FLIP 在 reduced 下 no-op（`motion.ts:66`）。
- **遥测**：`timeBrowserPhase('/events','render'|'paint',task)`、`observePageResources()`；
  **数据读直接 `request()`，不包 `'api'`**（`request()` 已单源上报，见 §5）；
  phase 只能用闭合白名单（`NOTES.md:67-68, 117-119`）；上报 fire-and-forget，绝不影响业务结果。
- **链接**：`/events/{id}`、`/workflow-events`、`/me`、`/warmth`、`/login` 全部未迁移 →
  `ShellLink`/`ButtonLink`（`NOTES.md:170-174`）。`#activity-results` 是**页内锚**，
  用普通 `<a href="#activity-results">`，目标节点 id 必须保留（`events.js:34`）。
- **图标**：一律 `shellIcon(name)`（`icons.ts:48-49`），不要就地散落 import lucide
  （`NOTES.md:180`）。缺失名会**静默回退 `ArrowRight`**（`icons.ts:49`）→ §15 R4。
  词表现为 18 个名字（`:27-46`），`chevronLeft`/`chevronRight` 已补（`:42-43`）；
  **`clock`/`pin`/`list` 仍缺**，三条 fact 的图标在 R4 落地前不要谎报 parity。
- **冻结契约**：`Field options` → `SelectMenu`（combobox 覆盖视觉隐藏的原生 `<select>`，
  select 仍是 value/validity 源）；`Segmented`；`Badge`/`StatusIndicator`；`EmptyState`/`ErrorState`；
  `AsyncRegion`/`useAsyncRegion`；`Button`/`ButtonLink`/`IconButton`（`NOTES.md:38-55`）。
  广场**没有 overlay**（无抽屉/模态）→ 不要为它引入 overlay 管线。

## 14. 工作流安全缺陷（迁移必须修，不要复刻）

> **取证结论先说清**：原生 **portal/events 依赖链里没有 `prompt()`/`confirm()`/`alert()`**。
> 全仓命中只在管理端：`public/app/console/pages/outreach.js:1607, 1622, 1713`（`window.prompt`）、
> `:1944, 1961`（`window.confirm`）、`public/app/console/pages/showcase.js:379`（`window.confirm`）。
> `core/toast.js:3` 逐字写着 *"Replaces alert()/confirm() entirely."*。
> 所以**不要凭空写「广场用了系统对话框」这条缺陷**；管理端那六处是真实缺陷，但不在本次范围。
> 任何确认一律走 `confirmAction`（`NOTES.md:42-43`）。

| # | 原生证据 | 问题 | 迁移要求 |
| --- | --- | --- | --- |
| D1 | `events.js:238` | retry 用 `navigate('/events',{replace:true})` **丢查询串** → 六个筛选全清、status 回默认 `报名中`，且整页重挂 | retry 只重取数据（`useAsyncRegion.reload()`），URL 与筛选状态不动 |
| D2 | `events.js:239` | `displayed` 时每次失败都 `listSlot.append(feedback)` → 连续失败**堆叠多个错误块**，无去重/移除 | 单一 `refreshError` 槽（`async-region.tsx:115-119`） |
| D3 | `events.js:234` + `api.js:683-690` | 从不传 `status/campus/q`，全量目录客户端筛 | 保持现状（这是不变量，不是 bug）；若将来推服务端，必须同时保住「校区选项来自已加载活动」（`events.js:89-90, 224-226`） |
| D4 | `events.js:147` | 两个日期都缺 → `NaN` 比较 → 顺序未定义 | 显式兜底（无日期排最后）+ 稳定排序，验收覆盖 |
| D5 | `router.js:213-224` | `patchQuery` 用 `replaceState` → 筛选**不产生历史条目**，Back 直接离开广场而不是撤销筛选 | 筛选变更产生可回退条目；popstate/Back 时从 URL 重建 state。**行为改进，需确认**（§16 G5） |
| D6 | `activity-taxonomy.js:23-25` | `categoryFacets(events, options)` **忽略 events**（死参数） | 直接用转发，不要复刻误导性签名；注释说明恒返回七项 |
| D7 | `blood-entry.js:17` vs `activity-row-labels.js:48`；`blood-entry.js:24` vs `activity-row-labels.js:32` | `schedule:period`（`MM/DD – MM/DD`）传了但日期 fact 读 `activityDateRange`；`actionLabel:'查看班次'` 被 `workflowId+full` 分支覆盖成 `查看活动详情` | **先按原生真实输出复刻**；是否改用 period / `查看班次` 交 Owner 决策（§16 G6），不要自行「修正」 |
| D8 | `event-detail.js:91-111, 116-118` | 报名抽屉**无 `protectDrawerDraft`/close guard**，只有 `submitting` 防重；长备注可因误关丢失 | 若迁移该抽屉：`useDrawerDraft` + 提交中禁关（`NOTES.md:44-46`） |
| D9 | `workflow-events.js:105-106, 113-115` + `booking-presentation.js:28-49` | 取消原因/签到照片放在内联 `<details>`，无草稿守卫，靠手工搬运 open/value/files/focus/selection | Drawer/Sheet + 草稿守卫；轮询不得重建表单 |
| D10 | `blood-calendar.js:46-62`（`clear(grid)` 在 `:46`） | `draw()` **整表重建**，焦点只靠 `focusedDate` 补（`:33, 63`） | keyed 增量行（DataTable 契约，`NOTES.md:47`）。**注意**：`workflow-events.js:129` 的 60s 轮询**已有守卫**（`document.hidden`/`disposed`/`submitting`/`mutations.size`/展开的 select 或 details/焦点在表单控件）→ 不要写成「无守卫轮询」；真正的缺陷是重建方式 |
| D11 | `plaza-hero.js:168-173` | Arrow 键后 `show(manual)` 先 `schedule()` 再被 `clearInterval` → 自动播放停到下一次 hover/focus/visibility/pause | 手动切换后按播放条件重新评估（与 `home-banner.tsx:111-116` 的 effect 一致），或显式复刻并记录 |
| D12 | `discovery-art.css:236-249` | 重复色表 + `@media(forced-colors:none)` 徽章覆盖的 `:where()` 列表**漏了 排班专项/排班类**（被 `events-plaza.css:159` 掩盖） | 单一色表来源，七类齐全（含 `未分类` 兜底） |
| D13 | `events.js:156-177` | 空态**无 retry**，唯一恢复路径是 errorState | 保留原生文案与动作，另给「重新加载」次级动作。**新增 affordance，需确认**（§16 G5） |
| D14 | `primitives.js:708-712` | `skeletonBlock` 写 inline `style.minHeight` → **CSP 违规** | `SkeletonBlock className`（`skeleton.tsx:43`）+ Tailwind 高度类 |
| D15 | `events.js:242` | dispose 删 `documentElement.dataset.eventsTypography`，但注入的 `<link>` **留在 head** | 字体由路由样式表静态承载（§15 R5），不要运行时注入/遗留 head 节点 |
| D16 | `events.js:26` + `primitives.js:487` | 未知 `?status=xxx` 原样进 state，但 equal segmented 把**显示** coerce 成第一项 → 控件显示「全部」而列表按未知值筛空 | URL 入参做白名单校验（非法值视为未设，走默认 `报名中`），保留 `all` 语义。**行为改进，需确认**（§16 G5） |
| D17 | `select.js:5-6` | 模块**顶层**执行 `window.addEventListener('resize')` / `document.addEventListener('scroll',…,true)` → 任何转发/SSR import 都会炸（`NOTES.md:92-96`） | web 侧只用 `SelectMenu`（`select-menu.tsx`），**不要 import 原生 `ui/select.js` 或 `ui/primitives.js`** |

## 15. 需要主代理处理的地基请求（不要自己改）

| # | 需求 | 证据 | 说明 |
| --- | --- | --- | --- |
| R1 | ~~转发 `FRAMED_HERO_SIZES`~~ **已满足，无需请求** | 原生 `image-source.js:8`（常量已从 `plaza-hero.js` 迁出并改名 `framedHeroSizes`） | `packages/shared/src/image-source.js:12` + `types/image-source.d.ts:4` 已转发（撰写时未提交）→ 直接 `import { framedHeroSizes } from '@njuredcross/shared/image-source'`，**不要抄字符串** |
| R2 | 转发 **`EVENTS_SLIDES`** | `plaza-slides.js:15-22` | 纯数据、零 import，理想转发候选（含 alt 与 position）。同文件还有 `OUTREACH/COMMUNITY/MATERIALS/CONSOLE_SLIDES`（`:25-50`），可一并转发为 `./plaza-slides`。**主视觉前置依赖** |
| R3 | 转发 `core/format.js` 日期助手 | `dayOfMonth:56-59`、`monthLabel:60-63`、`activityDateRange:105-115`、`dateRange:94-102`、`fullDateTime:52-55`、`timeSlot:44-46`、`activitySchedule:48-51`、TZ `:6` | 目前只有 `statusTone` 经 `./status-tone` 转发。**行文案本身不需要 R3**（`activity-row-labels.js:4` 已 import 原生 format.js）；只有当广场要直接格式化日期时才需要 → 优先级低于 R1/R2 |
| R4 | 补 `shellIcon` 词表：**只剩 `clock`、`pin`、`list`** | `icons.ts:27-46` 现 18 个名字；`chevronLeft`/`chevronRight` 已在 `:42-43` 补齐 | 三条 fact 的图标（`activity-row.js:37-39`）仍缺；缺失会静默回退 `ArrowRight`（`icons.ts:49`）。`refresh` 已由 `error-state.tsx:11` 直接用 lucide |
| R5 | 广场字体落地 | `events-fonts.css:2-5` 四个 `@font-face` + `/assets/fonts/events/*.woff2`；`events-fonts.js:18-21` 的延迟加载 | `web/` 零命中。请决定纳入 `web/app/styles/**` 还是路由局部样式表；必须自托管、`font-display:swap`、只在广场加载 |
| R6 | **共享 `plaza.css` 接线 + motto 修正**（原「50px 令牌」请求已被它解决） | `plaza.css:45` 已写死 50px、`:385/:421` 已写死 56px → **不需要新令牌，也不要改 `tokens.css:278`**；但 ① 全仓没有任何组件/样式表 import `plaza.css`（`globals.css:9-12` 只引四个地基表）② `plaza.css:105-111` 的 motto 是 `letter-spacing:0.2em` 且缺 `font-weight:600`/`line-height:1.5`，与原生 `events-plaza.css:195` 的 `.16em`/600/1.5 不符 | 请主代理决定谁 import 它并修正 motto 三处值。**已有先例**：首页 `web/app/(portal)/page.tsx:3` 直接 `import '../styles/home.css'` → events 可在 `events/page.tsx` 里 `import '../../styles/plaza.css'`（只读引用，不改文件）。**events 不改 `web/app/styles/**`** |
| R7 | （可选，优先级已降低）`HomeBanner` 增加 plaza 变体 | `home-banner.tsx:60, 175-265` | caption 纯文本模式、`上一张`/`下一张`、`events-hero__*` 类名前缀、`sizes` 与 `--hero-position` 入参、广场占位文案。**chrome 样式已由 `plaza.css:39-332` 提供**，所以默认路径 (a)「在 `_events/events-hero.tsx` 自建结构 + 复用这些类名」成本很低；不做 R7 也能 parity |
| R8 | （可选，仅当迁移 `/workflow-events`） | `blood-status.js:2-12`、`registration-presentation.js`、`booking-presentation.js` 的纯部分 | 本次不需要 |

所有转发落地前必须 `node -e "import('./packages/shared/src/<name>.js')"` 验证
（`NOTES.md:92-96`）；parity 测试放 `packages/shared/test/`，由 `npm run check:web` **第一步**执行
（`NOTES.md:103-104`）。

## 16. 无法从源码确定 / 需要决策的事项（不要猜）

- **G1** 任务书里的 `initialCategory`/`initialActivityId` **不是 `/events` 参数**，只在
  `feedback-drawer.js:13, 19, 21`。本规格按真实六个 query 键写（§4）。
- **G2** 任务书提到的「日期筛选」在 `/events` **不存在**；周次筛选只在 `/workflow-events`
  （`workflow-events.js:91`）。广场的日期只体现在排序与日期块。
- **G3** `lib/api.ts` 没有 `publicReads`/`peek`，`RequestOptions` 没有 `fresh`（`api.ts:100-105`）
  → 原生「缓存先渲染 + 返回时 revalidate」两阶段**无法 1:1 复刻**。本规格选择单次加载 + `reload()`；
  是否要主代理补一个公共投影缓存，需决策。
- **G4** `request<T>()` 是否复刻 12s/6s/一次重试/408 文案（`api.js:179-199`）未在 web 侧取证到
  等价实现 → 不要自造超时；如需，交回主代理。
- **G5** **D5（筛选历史）、D13（空态 retry）、D16（非法 status 白名单）是有意的行为改进**，
  与原生逐字 parity 冲突 → 需主代理/Owner 确认后再落地。
- **G6** **D7** 是「原生真实输出」与「看起来应有的文案」之间的差异 → 先复刻真实输出，
  改动需 Owner 决策。
- **G7** `/events/{eventId}` 与 `/workflow-events` 未迁移，广场只能整页跳出去；
  它们的抽屉/日历语义本规格只留档，**不作为广场验收项**。
- **G8** 生产 `/assets/events-carousel/activity-01..06.webp` 是 Owner 已授权入库的六张公开活动照
  （`AGENTS.md` 豁免），同时是 `activity-*` 优化变体的构建输入 → **不要删除或替换**；
  新增照片需 Owner 授权。
- **G9** 原生行组件重构（`activity-row.js` 50 行 + 新 `activity-row-labels.js` 54 行 + shared 转发）
  **已提交**：`f9c7ec6a`、`8873917e`、`5ee53277`。撰写结束时**仍未提交**的是
  `public/app/portal/image-source.js`、`public/app/portal/plaza-hero.js`、
  `packages/shared/src/image-source.js`、`packages/shared/types/image-source.d.ts`、
  `packages/shared/test/portal-content.test.mjs`、`web/components/shell/icons.ts`、
  `web/app/(portal)/page.tsx`，以及未跟踪的 `web/app/styles/plaza.css`、`web/app/styles/home.css`、
  `web/app/(portal)/_home/**`、`web/components/media/**`、`web/components/portal/**`。
  §1/§10 的行号按这批文件的**当前内容**核过；实现前再核一次，若又变必须重新取证。
- **G10** **R2（`EVENTS_SLIDES` 转发）、R4（`clock/pin/list`）、R5（广场字体）、R6（`plaza.css` 接线 +
  motto 修正）** 未落地前，视觉不可能与原生逐像素 parity → 验收时明确标注依赖哪一条，
  **不要谎报通过**。R1 已满足，不再是阻塞项。
- **G11** 首页已落地（`web/app/(portal)/page.tsx:1-11` → `_home/home-view.tsx`，`:3` import
  `../styles/home.css`），但 `_home/**`、`components/media/**`、`components/portal/home-banner.tsx`、
  `home.css` 在撰写时**仍未提交** → 广场只依赖已稳定的 `ManagedImage/imageReady/mayPrefetch`
  （`managed-image.tsx:26, 78, 105`），**不要依赖首页尚未定稿的类名或 props**，也不要改它们。
- **G12** 共享 `plaza.css` 与原生有两处需要主代理裁决：① motto `letter-spacing`/`font-weight`/
  `line-height`（`plaza.css:105-111` vs `events-plaza.css:195`，见 §13）；② 它**有意省略**
  `__art::after` 羽化与光场层（`plaza.css:10-12`），而原生只是 `display:none`
  （`events-plaza.css:369-370`）——视觉上等价，但 DOM 断言/截图比对要知道这点。
  本页**不改共享表**；若主代理决定保留 `.2em`，必须在验收里显式记录为「有意偏离」。

## 17. 验收清单（Agent 自检 + 主代理复核）

- [ ] `npm run check:web` 绿（shared parity 测试 + tsc + eslint --max-warnings=0 + next build + standalone 契约）
- [ ] 1440 / 768 / 390 / 320 四档：**0 应用代码控制台错误、0 应用代码 CSP 违规**、
      **唯一 h1 = `把善意，化作行动`**、无横向溢出。dev 下 `next-devtools` chunk 的
      `style-src-elem` 违规按 `NOTES.md:186-219` 的来源口径排除（排除前须确认生产产物零命中）
- [ ] 页面 `title` = `活动广场`；`近期活动` 与 `参与流程` 都是 `h2`
- [ ] 主视觉左右边缘与 categories / filters / results / guide **像素级对齐**（截图比对）
- [ ] **七个**类别按钮，顺序 = `ACTIVITY_CATEGORY_OPTIONS`，图标几何来自 shared 转发，
      `viewBox 0 0 64 64` / `stroke-width 2.3`（快捷筛选 CSS 覆盖为 2.6）/ round cap+join / `aria-hidden`，
      只有 presidium 第 3 条与 life 第 2 条填 `currentColor`
- [ ] 类别说明文案逐字（§3 表），`title` 同步；选中态 `aria-pressed` + 红边 `#f9e5df`
- [ ] 彩色日期条：68px 宽、`height:calc(100% + 10px)`、七类色值逐字（§5.2），
      `未分类` 走 `#eef0fb`/`#42579b` 兜底；徽章同色；**行高由内容驱动，照片顶部不被裁**
- [ ] 日期块：`∞`/`长期`（longTerm）、`--`/`待定`（无日期）；三条 fact 的 label `日期`/`地点`/`安排` 存在但视觉隐藏
- [ ] 状态词汇与 tone/live 逐字（§6.2）：满员按有无 `workflowId` 区分 `名额已满` 与 `名额已满 · 可候补`；
      弹性报名 `需求 N 人 · 可报名`；其余 `剩余 N 个名额`；只有「报名中」支 `live:true`
- [ ] 动作标签优先级 **登记类型 > 关闭态 > 满员 > 默认**，显式 `actionLabel` 不能覆盖前三支
- [ ] 苏州行：h3 `aria-label=event.name` + `aria-describedby` 指向 `苏州` chip；非苏州行 `t-clamp-1`
- [ ] **献血聚合**：多场献血只出现**一个**入口且恒在首位；计数只 +1；
      `N 个点位 · M 个班次`；无真实班次时占位行仍在（`班次安排待更新` / `地点待公布` / `查看并报名`）；
      周窗口是**下下周**周一–周日（北京时间），合成后端数据核对
- [ ] 献血满员时状态 `名额已满`、动作 `查看活动详情`（原生真实输出，§14 D7）
- [ ] URL：默认 `status=报名中`；`?status=all` → 全部；`?category=blood` 生效；
      `?category=nanjing|suzhou` 落到 region；`?kind=排班类` 归一为 `排班专项`；
      载入/刷新/分享链接都能重建同一视图；空值不留在 query 里
- [ ] 筛选历史按 D5 的决策实现，Back/Forward 与 URL 一致（若决定复刻 replaceState，须显式记录）
- [ ] 搜索：180ms debounce、IME 组词期间不筛选、Enter 立即生效、`清除搜索` 按钮聚焦回输入框
- [ ] 类别下拉 8 项 → 可搜索；`全部类别` + 七类，description `N 项活动` 计数按 programme 去重；
      数据刷新时**只改 description，不重挂控件**（焦点/展开态存活）
- [ ] 校区选项来自已加载活动；URL 里的失效校区被清空；≤7 项不可搜索
- [ ] 地区/状态两组 radiogroup + roving tabindex + Arrow/Home/End 循环；
      可见组名 `地区`/`状态` 存在；小屏 `南京`/`苏州` compactLabel 切换；指示器 220ms，键盘/reduced 时关过渡
- [ ] chips：`搜索：…`/`状态：…`/`专项：献血车专项`/`地区：南京地区`/`类别：…`/`校区：…`（全角冒号），
      `清除…` aria-label，末尾 `重置全部`；单键清除后焦点回到对应控件；
      `clearFilters` 后 status 变「全部」且焦点在搜索框
- [ ] 计数 live region 文本 `当前可查看 N 项活动`，`role=status`/`aria-live=polite`/`aria-atomic=true`
- [ ] 空态两套文案逐字（§9.5），`清除筛选` / `了解温暖连接`（后者 `ButtonLink` 到 `/warmth`）
- [ ] 加载态三个骨架块，**无 inline style**；错误态两套 title 逐字，cause 梯子与 `重新加载`/`返回` 正确
- [ ] 刷新失败**保留列表**并在下方追加**一个**带 retry 的错误态（不堆叠）；retry **不清筛选、不改 URL**
- [ ] FLIP：鼠标筛选有位移动画，**键盘操作时不做位移动画**；reduced-motion 下 no-op
- [ ] 主视觉：`01 / 06` 计数、`上一张`/`下一张`、`暂停轮播`↔`播放轮播`、ArrowLeft/Right、
      hover/focus/切后台/reduced 时停播、6500ms 自动前进、**无圆点**、
      `aria-roledescription="轮播"`、手动切换才播报 `第 N 张，共 M 张：{alt}`
- [ ] 影像：`framedHeroSizes` 从 `@njuredcross/shared/image-source` import（**不是** `heroSizes`、
      **不是**抄字符串）、六张 alt/position 逐字、
      `--hero-position` 走 `useCssVars`、两级回退、`no-referrer` 始终存在、
      慢链路保留旧帧 + `aria-busy`、失败显示 `这张影像暂未加载`、
      空 slides 显示 `校园里的每一份善意` + `活动影像 · 客照待传`
- [ ] 预取：低优先 eager/low、`mayPrefetch` 门控（save-data / 2g / 后台不预取）
- [ ] caption bar 高度 50px（≤640 为 56px），**不是首页的 52px**（`plaza.css:45, 385, 421` 已提供）
- [ ] 页面根同时带 `plaza-surface` 与页面钩子类；plaza 令牌/framed chrome/交叉淡入**复用共享
      `plaza.css`，未在 `_events/events.css` 重复声明**；motto 最终 `.16em`/600/1.5
      （共享表若仍是 `.2em` 且缺 weight/line-height，按 §16 G12 显式记录偏离）
- [ ] 容器查询：≤1199 六列重排、≤1100 按钮缩字、≤660 单列；文字缩放 125% 下标题不被裁
- [ ] 列表列数 2 / 3（≥1200）/ 4（≥1700）/ 1（≤640）
- [ ] 参与流程四步文案与序号圆 32px 正确，**不是可点击步骤条**
- [ ] 五主题切换后对比度与 framed chrome 均正常；类别色表不被主题冲掉
- [ ] 所有未迁移链接（`/events/{id}`、`/workflow-events?type=blood`、`/me`、`/warmth`）走
      `ShellLink`/`ButtonLink`，整页跳出；`#activity-results` 页内锚可用
- [ ] 遥测 phase 只用白名单字符串；上报失败不影响列表
- [ ] R2/R4/R5/R6 未落地的项**明确标注为阻塞**，不谎报 parity（§16 G10）；R1 已满足

---

## 附：首页主视觉组件已改名并移位（主代理）

本文撰写时引用的 `web/components/portal/framed-hero.tsx`（271 行）已移动为
`web/app/(portal)/_home/home-banner.tsx`，导出名 `FramedHero` → `HomeBanner`。
文中所有 `framed-hero.tsx:NN` 行号仍指**移动前**的 271 行版本，请按符号名定位。

它是**首页专用**端口（native `public/app/portal/home-carousel.js`）。
四个广场的 framed 主视觉是另一个组件：`web/components/portal/plaza-hero.tsx`
（native `public/app/portal/plaza-hero.js`），chrome 样式在 `web/app/styles/plaza.css`。
**两者不可互换**：首页 caption 是链接、所有帧常驻 + `inert`；广场 caption 是纯文本、
单帧 + `imageReady` 门控的 420ms 交叉淡入。广场页请直接复用 `PlazaHero`，不要自建。
