# 宣传广场（`/outreach`）迁移行为规格 — outreach-page Agent 必读

本文件是**权威行为契约**，逐条来自原生实现（行号已核）。迁移要复刻**语义**，不是只复刻外观。

**范围裁定（已取证，不要重新推导）**：`/outreach` 是一个 **46 行的四通道入口页**
（`public/app/portal/pages/outreach.js`），只有「plaza 主视觉 + 四张通道卡 + 三步流程条」。
原生注释逐字写明：`本页只做四通道入口，不再内嵌展示墙内容流。`（`outreach.js:13`）

本页**没有**展示墙内容流、没有投稿表单、没有上传、没有任务认领、没有看板标签页、没有 URL 筛选。
四个通道只是链接，指向 `/submit`、`/photos`、`/tasks`、`/showcase` —— 它们是**独立迁移单元**，
只在 §12 附录列出模块路径与行数，本文件不规定其行为。
管理端的 6 处 `window.prompt` / `window.confirm`（`public/app/console/pages/outreach.js:1607,1622,1713,1944,1961`、
`public/app/console/pages/showcase.js:379`）属于 console，**不在本单元范围内**。
`public/app/portal/shell.js:35-40` 的 `PORTAL_MODULES` 只是**预热映射**，不是路由表；
路由表在 `public/app/main.js:142-176`。

先读 `web/NOTES.md`（CSP / 冻结契约 / 壳层 / 链接契约），再读本文件。
格式与质量基准对齐 `web/HOME_SPEC.md`。

> **并发提示**：本规格写作期间，home / events / materials 三个 Agent 正在同一 worktree 落地共享地基
> （`web/components/media/**`、`web/app/(portal)/_home/home-banner.tsx`、`web/app/styles/{home,plaza}.css`、
> `web/app/globals.css`、`web/eslint.config.mjs`、`packages/shared` 的 `image-source` 转发面、
> `web/components/shell/icons.ts`）。
> **原生行号是权威**；§1.1 的 web 侧行号是本次核对时的快照，落地前请再确认一次文件现状。
> 原生 `plaza-hero.js` 与 `image-source.js` 刚被重构过（191→190 行、62→66 行），
> 本文件所有引用已按**当前**内容重新核对。

## 0. 文件所有权

**只写**：`web/app/(portal)/outreach/page.tsx`、`web/app/(portal)/_outreach/**`、
`web/app/styles/outreach.css`。

**共享资产现状（已核，只读复用，不要编辑）**：

| 文件 | 现状 | 本页怎么用 |
| --- | --- | --- |
| `web/app/styles/plaza.css`（480 行，events Agent 新增，**已由 `web/app/globals.css:13` 全局引入**） | 广场调色板（17-33，选择器已含 `.outreach-page`）+ `.events-hero--framed` 全套 chrome（43-346）+ 交叉淡入（350-371）+ 641–900（373-394）+ ≤640（396-481） | **自动生效**：页面根带 `outreach-page` 即可（`plaza-surface` 是等价别名）。**不要再 import 一次、更不要改 `globals.css`**；**不要在 `outreach.css` 里重抄 chrome**。覆盖范围与偏差见 §10.3 / §10.9 / §13 请求 12 |
| `web/components/media/managed-image.tsx` | `ManagedImage`（31-101）、`imageReady`（108-128）、`mayPrefetch`（135-138）；props 含 `className`（:24）与 `cssVars`（:26，经 `setCssVars` 走 CSSOM，:77-80） | **可以直接复用**：两级回退 / 4000ms / `no-referrer` / `data-fallback` 全部已实现（§7） |
| `web/app/(portal)/_home/home-banner.tsx`（271 行） | **首页专用**端口（`home-banner` 类名、caption 链接、`上一张图片`、`轮播图`、`inert` 多帧、单张隐藏控件、`HomePhoto` 裁切、`setTimeout` 链） | **不可直接复用**：与广场语义有 §4.9 的 10 处冲突。可参照其预取写法（119-147）与卸载清理（109） |
| `web/components/media/home-photo.tsx`（86 行） | 首页 `photo()` 裁切 + `活动影像待更新` 占位 | **不可**：广场无 CSS 裁切（§7.4） |
| `web/app/(portal)/_home/light-field.tsx`（10 行） | 路由私有，样式在 `web/app/styles/home.css:429-470` | **不可 import**。plaza.css 已刻意省略光场层（见 §4.2） |
| `web/lib/motion.ts` | `prefersReducedMotion()`（:31）、`useReducedMotion()`（:38） | **可以**，不要自己再写一套 `matchMedia` |
| `web/components/shell/icons.ts` | `SHELL_ICONS`（27-46）已含 `chevronLeft`（:42）/`chevronRight`（:43）；`shellIcon` 未知名回落 `ArrowRight`（48-50） | 仍缺 `edit / camera / sparkle / plus / file / check / inbox` → §13 请求 3 |

**广场版 framed 主视觉组件的归属有冲突，必须先由主代理裁定**：
`web/MATERIALS_SPEC.md:34,45,303` 已把 **新文件** `web/components/portal/plaza-hero.tsx`
划给 materials Agent，并声明「后续 Agent 复用时以该节为准」。
本文件 §4 是同一组件的**宣传广场侧契约**（四广场共用同一原生 `plaza-hero.js`）。
→ **不要抢先新建该文件**；按 §13 请求 8 等主代理指派作者与顺序，
本 Agent 先在 `web/app/(portal)/_outreach/**` 内落地页面结构与文案，主视觉组件按裁定接入。

**不要改**：`web/components/shell/**`、`web/components/ui/**`、`web/lib/**`、
`web/app/styles/{tokens,themes,base,home,plaza}.css`、`web/app/globals.css`、`web/proxy.ts`、
`web/next.config.ts`、`packages/shared/**`、原生 `public/app/**`、`public/styles/**`、
根 `scripts/**`、`tests/**`、其他 Agent 的规格（`HOME_SPEC.md` / `EVENTS_SPEC.md` / `MATERIALS_SPEC.md`）；
以及 home Agent 的产物：`web/app/(portal)/page.tsx`、`web/app/(portal)/_home/**`、
`web/components/media/**`、`web/app/(portal)/_home/home-banner.tsx`。
需要地基变更 → 交回主代理串行处理，清单见 §13。

`packages/shared` 现有 subpath（`packages/shared/package.json:13-70`，**按 subpath import，不要走 barrel**；
barrel 只含 `activity-stage / telemetry / themes / status-tone`，理由见 `NOTES.md` §4）：

| import | 拿到 | 本页是否需要 |
| --- | --- | --- |
| `@njuredcross/shared/media-manifest` | `MEDIA` | **需要**（三张主视觉的 src/srcset/width/height） |
| `@njuredcross/shared/image-source` | `heroSizes / framedHeroSizes / mediaFor / photoSizes`（`packages/shared/src/image-source.js:12`） | **需要**：`framedHeroSizes`（广场 sizes，刚转发）+ `mediaFor`（预取） |
| `@njuredcross/shared/telemetry` | `TELEMETRY_PHASES` 等 | 经 `@/lib/telemetry` 间接使用 |
| `@njuredcross/shared/themes` | 主题常量 | 壳层已处理，页面不需要 |

**没有转发、本页却需要的纯模块**（→ §13 请求 1，不要自己加 forward、不要改 `packages/shared`）：

- `public/app/portal/plaza-slides.js`（50 行，零依赖纯数据）→ `OUTREACH_SLIDES`（25-29）
- `public/app/portal/plaza-layout.js`（25 行）→ `serviceFlow`（20-25，含 DOM，转发价值低；
  本页只需在 JSX 里复刻 §6 的结构与文案）

`managedImage / imageReady / mayPrefetch` 依赖 DOM，**没有**转发，但 web 已有 React 端口
（`managed-image.tsx`）→ 直接复用，**不要复制常量、也不要重写回退逻辑**。
本页**零网络请求**（§2），所以不需要 `@/lib/api`。

## 1. 证据源（原生，只读）

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `public/app/portal/pages/outreach.js` | 46 | 本页全部：imports（1-5）、注释（7-14）、`CHANNELS`（16-21）、页面函数（23-46） |
| `public/app/portal/plaza-hero.js` | **190** | 四广场共用 framed 轮播：常量（13-16）、入参（18-27）、控件（36-58）、`buildSlide`（60-70）、`commit`（71-96）、`prefetchNext`（97-104）、`show`（105-132）、`schedule`（133-139）、文案（147-157）、section（159-180）、`dispose`（184-189） |
| `public/app/portal/image-source.js` | **66** | `heroSizes`（4）、**`framedHeroSizes`（8）**、`photoSizes`（9）、`mediaFor`（10）、`managedImage`（12-38）、`imageReady`（43-61）、`mayPrefetch`（63-66） |
| `public/app/portal/plaza-layout.js` | 25 | `serviceFlow`（20-25）；`plazaHeader`（6-18）**本页不用** |
| `public/app/portal/plaza-slides.js` | 50 | `PLAZA()`（12）、`OUTREACH_SLIDES`（25-29） |
| `public/app/portal/media-manifest.js` | 167 | `MEDIA`；outreach 三条在 95 / 101 / 107 行 |
| `public/app/portal/page-art.js` | 29 | `editorial` 场景（8）、`attachPageArt`（14-28） |
| `public/app/ui/primitives.js` | — | `button()`（15-89）：`href` → `a.btn.btn--{variant}`，`iconName` 是**前置**图标（38） |
| `public/app/ui/light-field.js` | — | `lightField()`（4-10）：4 个 spark，`aria-hidden` |
| `public/app/core/dom.js` | — | `h()` 语义（`text`→textContent、`aria`→aria-*、`vars`→CSSOM、`data`→dataset）、`icon()`（247-252，未知名回落 `ICONS.info`） |
| `public/app/portal/shell.js` | 253 | `PORTAL_PREFETCH`（27-34）、`PORTAL_MODULES`（35-40）、`warmPortal`（41-44）、触发点（62,81）、`showPage`（247-250） |
| `public/app/core/api.js` | — | `prefetchRead`（231-234，未登录直接 return） |
| `public/app/main.js` | — | 路由表（142-176）、`requirePortalSession`（129-133）、`publicFirstPaint`（231）、session 等待（237-240）、dispose（287-288）、paint（290）、焦点（296-300）、title（302）、滚动（303-305）、资源观测（375） |
| `public/app/core/motion.js` | — | `swapView`（202-210）：只 `replaceChildren` + animate，**不做清理** |
| `public/styles/events-plaza.css` | 416 | plaza 令牌（3-7）、outreach 表面（10-14）、frame（16）、outlet 豁免（21）、hero 基础（32-78）、字体角色（182-198）、≤640 frame（169）、≥1200（232-263）、≥1700（266-277）、≥1500 卡片（279-286）、≥1200 卡片（293-310）、framed chrome（341-416） |
| `public/styles/portal-discovery.css` | — | section / channels / service-flow（155-174）、btn 最小高度（179）、focus（217）、hover（166-169,218-223）、≤760（230-248）、≤480（249-262）、减少动效（263-265） |
| `public/styles/components.css` | — | 交叉淡入（69-81）、首屏几何兜底（95-113）、图标尺寸（217-230） |
| `public/styles/light-field.css` | — | 光场层（149-162，`z-index:-1`）、场变量（170-179） |
| `public/styles/atmosphere.css` | — | `.page-art`（9-18）、`editorial` 场景（33-34） |
| `public/styles/base.css` | — | 排版工具类（186-217）、标题字体（330）、`.t-caption` 楷体角色（333） |
| `public/styles/tokens.css` | — | `--dur-crossfade:420ms`（99）、`--ease-out`（100）、减少动效压到 1ms（274-283） |
| `tests/browser/plaza-hero-unity.spec.mjs` | 217 | **几何与可达性的权威不变量**（4-12 配置、14-101 结构、103-149 对齐、151-170 页脚） |
| `playwright.config.mjs` | 23 | 该套件跑在**原生预览服务器**上（`:12` baseURL 3121、`:17-19` `node scripts/preview-workflow.mjs`）→ 它验证的是原生契约，**不会自动跑在 Next 页面上**；web 侧要人工/另建等价断言 |

### 1.1 web 侧地基快照（并发落地，落地前请复核）

| 文件 | 关键锚点 |
| --- | --- |
| `web/app/styles/plaza.css`（466） | 头注释 1-12（两处刻意偏差）、`.plaza-surface` 14-30、focus-visible 32-35、framed 39-332、crossfade 336-357、641–900 359-380、≤640 382-467 |
| `web/components/media/managed-image.tsx` | props 17-29、`handleError` 50-65、hydration 兜底 69-75、`cssVars` 77-80、`<img>` 82-100、`imageReady` 108-128（4000ms 在 123）、`mayPrefetch` 135-138 |
| `web/app/(portal)/_home/home-banner.tsx`（271） | 预取 119-147、卸载 `warmed.clear()` 109、自动播放 111-116、focus 建模 180-181、键盘 182-186 |
| `web/components/shell/shell.css` | `.shell-container` 12-23、`.portal__outlet{min-height:calc(100svh - 76px)}` 34、`.ico` 15px / `.ico--sm` 13px 40-41（**无 `.ico--lg`**） |
| `web/components/shell/portal-shell.tsx` | session phase 36、`observePageResources()` 40、`<main className="portal__outlet" id="main" role="main">` 127 |
| `web/app/styles/tokens.css` | `--ease-out: var(--ease-out-expo)` 139、`--font-role-annotation` 203、`--content-max 1360` / `--content-max-wide 1600` 268-269、`--content-gutter 40` / `--content-gutter-compact 16` 270-271、`--hero-bar:52px` 278、`--dur-crossfade:420ms` 291、`--ease-out-expo` 292、减少动效 1ms 516、`.t-h2/.t-h3/.t-secondary/.t-caption` 552-586 |
| `web/lib/navigation.ts` | `MIGRATED_ROUTES = new Set(['/'])` 39、`isMigrated` 42-45、`PORTAL_PREFETCH` 97-104（`'/outreach'` 在 100） |
| `web/components/shell/warm.ts` | `!isMigrated` 早退 11-15 |
| `web/components/ui/button.tsx` | `ButtonLink` 125-147（`isMigrated` 分支 135-146）、`Inner` 图标 `className="size-4"`（56）、`data-slot="button"`（105,137,143） |
| `web/lib/use-css-vars.ts` | `setCssVars` 19、`useCssVars` 32 |
| `web/lib/telemetry.ts` | `timeBrowserPhase` 73、`observePageResources` 90 |
| `web/app/(portal)/layout.tsx` | `force-dynamic` 5 |
| `web/app/layout.tsx` | `template: '%s · 南京大学红十字会'` 20-24 |
| `web/app/(portal)/_home/home-view.tsx` | 页面根 precedent：`view home-page home-redesign shell-container`（48） |
| `web/next.config.ts` | dev 反代 `/api/*`→3121、`/assets/*`→3122（95-98）；`web/public/` **不存在** |

## 2. 数据端点：本页**零请求**（已取证）

`outreach.js:1-5` 只 import `core/dom.js`、`ui/primitives.js`、`plaza-layout.js`、`plaza-hero.js`、
`plaza-slides.js` —— **没有 api、没有 session、没有 store**；`outreach.js:23-46` 全函数体内
没有任何 `request` / `publicApi` / `fetch` 调用，返回值也没有 `dispose`。

`shell.js:30` 的 `'/outreach': ['/api/public/showcase']` 是**点击前预热投影，不是本页的数据源**：

1. 导航项与移动 dock 的 `pointerenter` / `focus` → `warmPortal(item.path)`（`shell.js:62,81`）
2. `warmPortal` 先 `import()` 页面模块，再对 `PORTAL_PREFETCH[path]` 逐个 `prefetchRead`（`shell.js:41-44`）
3. `prefetchRead` **未登录直接 return**，登录后 `void request(path).catch(()=>{})`，失败静默（`api.js:231-234`）

即：这条 `/api/public/showcase` 只是把结果放进读缓存，**本页从不读它**。
它是「四板块合并」旧版式的遗留投影（`pages/showcase.js:4` 的注释也还写着「宣传广场已内嵌同一内容流」，
同样过期）。**不要据此给本页加内容流，也不要顺手改原生。**

web 侧现状：`web/lib/navigation.ts:97-104` 已逐字镜像同一张表（`'/outreach'` 在第 100 行），
但 `web/components/shell/warm.ts:11-15` 因 `isMigrated('/outreach') === false` 直接 return，
所以现在**从 Next 侧不会发出任何预热请求**。等主代理把 `/outreach` 加进 `MIGRATED_ROUTES`
（`navigation.ts:39`）后，这条预热会开始生效 —— 是否保留见 §13 请求 7。

**遥测推论**：本页没有 `api` phase。壳层已经做了 `session`
（`web/components/shell/portal-shell.tsx:36`）与 `observePageResources()`（同文件 `:40`），
页面自己只需 `render` / `paint`（§10.7）。

## 3. 区块顺序与文案（`outreach.js:24-45`）

根 `div.view.plaza-page.outreach-page` > `div.plaza-frame`，**按此顺序**三个子节点：

1. `plazaHero({...}).node` → `section.events-hero.plaza-hero.events-hero--framed`（§4）
2. `section.plaza-section[aria-label="选择板块"]`（§5）
3. `serviceFlow([...], '流程')` → `section.service-flow[aria-label="流程"]`（§6）

页面 `title` = **`宣传广场`**（`outreach.js:24`）。原生由 `main.js:302` 拼成
`宣传广场 · 南京大学红十字会`；web 侧模板已在 `web/app/layout.tsx:20-24`
（`template: '%s · 南京大学红十字会'`），所以路由只需导出 `metadata = { title: '宣传广场' }`，
**不要手写 `document.title`**。

### 3.1 主视觉入参（`outreach.js:26-32`，逐字）

| 字段 | 值 |
| --- | --- |
| `label`（eyebrow） | `NJU RED CROSS · 宣传广场` |
| `ariaLabel` | `宣传广场精选` |
| `slides` | `OUTREACH_SLIDES`（3 张，§4.4） |
| `copy.title`（h1） | `让热心被看见，让故事被记住` |
| `copy.motto` | `记录 · 表达 · 分享` |
| `copy.description` | `分享活动记录、影像与创意，\n一起记录红会的校园日常。` |
| `actions[0]` | label `我要投稿`，href `/submit`，variant `primary`，iconName `plus` |
| `actions[1]` | label `我的投稿`，href `/me?view=records`，variant `secondary`，iconName `file` |

`copy.description` 里的 `\n` 是**真实换行**：原生 `h()` 的 `text` 走 `textContent`，
CSS `white-space:pre-line`（`events-plaza.css:38`、`components.css:105`；web 已在 `plaza.css:118`）
把它渲染成两行。React 侧用 `whitespace-pre-line` + 原文字符串，
**不要改成 `<br>`、不要吞掉换行、不要改标点**。
未传 `intervalMs` / `variant` / `framed` / `copy.placeholderTitle` → 全部走默认（§4.1）。

### 3.2 板块头（`outreach.js:34`，逐字）

- `h2.t-h2` = `你想做什么？`
- `p.t-caption` = `四个板块各自独立，点击直达；投稿后可到会员中心查看审核进度。`

### 3.3 四张通道卡（`outreach.js:16-21`，逐字，顺序不可换）

| # | title（`h3.t-h2`） | iconName | description（`p.t-secondary`） | detail（`p.t-caption`） | href |
| --- | --- | --- | --- | --- | --- |
| 1 | `投稿专栏` | `edit` | `文字投稿与文创设计两个入口，同一页切换提交。` | `文字稿件 · 文创设计 · 笔名或实名` | `/submit` |
| 2 | `影像作品` | `camera` | `按中心与活动归档上传现场照片，也可整包上传素材压缩包。` | `中心归档 · 压缩包整包 · 留用标记 · 精选送审` | `/photos` |
| 3 | `任务申领` | `sparkle` | `认领宣传任务，按技能星级匹配心愿清单。` | `任务发布 · 心愿清单 · 星级匹配` | `/tasks` |
| 4 | `宣传展示` | `megaphone` | `公众号推文与文创作品汇成一块公开展示墙。` | `公开可见 · 分组卡片 · 点击直达原文` | `/showcase` |

每张卡右下角固定文案 `前往` + `arrowRight` 图标（`outreach.js:39`）。
分隔符是**间隔号 `·`（U+00B7）两侧各一个空格**，逐字照抄，不要换成 `•`、`|` 或去掉空格。

### 3.4 三步流程条（`outreach.js:40-44`，逐字）

| # | 渲染后的标题（`h2.t-h3`） | description（`p`，无 class） | iconName |
| --- | --- | --- | --- |
| 1 | `1. 选择板块` | `准备稿件、照片或认领任务。` | `file` |
| 2 | `2. 提交审核` | `由负责同学确认内容。` | `check` |
| 3 | `3. 查看进度` | `在会员中心查看审核结果。` | `inbox` |

序号由 `serviceFlow` 自己拼：`${index + 1}. ${title}`（`plaza-layout.js:24`），
**序号后是半角句点 + 一个空格**。`aria-label` 是显式传入的 `流程`，
**不是**默认值 `参与流程`（`plaza-layout.js:20`）。

### 3.5 标题层级（全页计数，验收要数）

| 级别 | 数量 | 位置 |
| --- | --- | --- |
| `h1` | **1** | 主视觉文案区 `让热心被看见，让故事被记住`（`plaza-hero.js:151`） |
| `h2` | **4** | 板块头 `你想做什么？`（`outreach.js:34`）+ 流程条 3 个（`plaza-layout.js:24`） |
| `h3` | **4** | 四张通道卡标题（`outreach.js:38`） |

注意原生 quirk：流程条标题是 **`h2` 带 `.t-h3` 类**，不是 `h3`。
`portal-discovery.css:173` 的 `.service-flow__item h3 { … }` 因此是**死规则**（从未命中）。
迁移必须保持 `h2.t-h3`（标题大纲与原生一致），**不要把死规则搬过来、也不要为了套用样式把标题降级成 h3**。
同理 `events-plaza.css:186` 里的 `.plaza-hero__eyebrow` 也是死选择器（真实类名是 `.events-hero__eyebrow`），
后果见 §10.5（eyebrow 实际不是楷体）。

## 4. 主视觉 `plazaHero`（framed 模式，四广场共用）

### 4.1 入参与默认值（`plaza-hero.js:18-30`）

`label=''`、`ariaLabel=''`、`slides=[]`、`copy={}`、`actions=[]`、`intervalMs=6500`、
`variant='plaza'`、`framed = variant === 'plaza'`。
本页只传 §3.1 那五项 → `variant='plaza'`、`framed=true`、`base='events-hero'`、`part(n)='events-hero__'+n`。
`variant='banner'`（管理端紧凑横幅，`workspace-hero`、`role=log`、无文案区）**与本页无关，不要实现**。

### 4.2 section 属性与子节点顺序（`plaza-hero.js:159-180`）

```
section.events-hero.plaza-hero.events-hero--framed
  aria-label="宣传广场精选"  aria-roledescription="轮播"  data-plaza-hero=""
  ├─ div.events-hero__art                     ← 影像轨（同一时刻只有 1 个 img，淡入期间 2 个）
  ├─ div.events-hero__light-field-layer[aria-hidden=true]   ← 见下方裁定
  │    └─ div.light-field.light-field--quiet.events-hero__light-field[aria-hidden=true] > 4 × span.light-field__spark
  ├─ div.events-hero__copy                    ← eyebrow / h1 / motto
  ├─ div.events-hero__copy-footer             ← description + actions（framed 才有）
  ├─ div.events-hero__caption-bar             ← caption + controls
  └─ span.sr-only[role=status][aria-live=polite]
```

- `aria-label` 回落链：`ariaLabel || (label ? `${label}精选` : '工作区影像')`（`:161`）；本页显式给了 `宣传广场精选`。
- `aria-roledescription` 逐字 **`轮播`**（**不是**首页的 `轮播图`）。
- `data-plaza-hero=""` 必须保留：交叉淡入 CSS 的选择器依赖它
  （`components.css:72`；web 已在 `plaza.css:336`）。
- **光场层：原生有、web 共享样式刻意省略 —— 按主代理裁定，不要自行决定。**
  - 原生：`:176` 渲染该层，framed 下 `events-plaza.css:370` 把它 `display:none`；
    层级不变量 art `z-index:0`（`events-plaza.css:46`）> layer `z-index:-1`（`light-field.css:160`）。
    契约测试 `plaza-hero-unity.spec.mjs:63-73` 直接
    `getComputedStyle(node.querySelector('.events-hero__light-field-layer'))`，缺节点会抛错。
  - **但该套件跑在原生预览服务器上**（`playwright.config.mjs:12,17-19`），不是 Next 页面；
    且 events Agent 的 `web/app/styles/plaza.css:11-12` 头注释明确写着
    「feathered `__art::after` 与 light-field layer 两者在此省略」。
    `web/MATERIALS_SPEC.md:327` 同样裁定「可省略；若渲染必须 `aria-hidden` 且保持隐藏」。
  - → **本文件的建议：跟随共享 plaza.css，省略光场层与 `__art::after`**（两者在 framed 下都不可见，
    省略不影响任何可见像素与可达性）。若主代理要求保留节点以复刻原生 DOM，
    则必须 `aria-hidden` + `display:none`，且**不要 import `_home/light-field.tsx` / `home.css`**
    （路由私有 + home 所有）；结构对照 `public/app/ui/light-field.js:4-10`。见 §13 请求 10。
- **`page-art` 不渲染**：原生由壳层 `attachPageArt(result.node)`（`shell.js:248`）在 hero 上
  `prepend` 一个 `.page-art[aria-hidden=true]` 并打 `data-art-scene="editorial"`（`page-art.js:8,19-26`），
  但 `events-plaza.css:65` 把 `.events-hero > .page-art` 整个 `display:none`，
  `atmosphere.css:33` 另外隐藏 `editorial` 的 plane。测试只要求
  `[data-art-scene="editorial"] .page-art__plane` 隐藏（`:30`，节点不存在也算通过）
  且 `.page-art` 的 display ≠ `block`（`:69,73`，缺失时返回 `'absent'`）。
- **不要渲染 `.plaza-intro`**（旧版页头）：测试要求全页 count 0（`:54`）。本页本来就不用 `plazaHeader`。

### 4.3 文案区（`plaza-hero.js:147-157`）

`div.events-hero__copy` 子节点顺序：
`p.events-hero__eyebrow`（label 非空才渲染，`:150`）→ `h1`（`copy.title || ''`，`:151`）→
`p.events-hero__motto`（motto 非空才渲染，`:152`）。
framed 模式下 description 与 actions **不在 copy 里**，而在 `div.events-hero__copy-footer`（`:156`）：
`p.events-hero__description`（`:147`）+ `div.events-hero__actions`（`:148`，`actions.length` 才渲染）。
`copy-footer` 与 `copy` 同占 grid 第 1 列第 1 行，`align-self:end`
（`events-plaza.css:355-356`；web `plaza.css:71-80`），
所以**标题底部必须让开 footer 顶部**（测试 `:134`：`title.bottom <= copyFooter.top + 1`）。
copy 与 copy-footer 都 `pointer-events:none`，只有里面的 `a` 恢复 `auto`
（`events-plaza.css:33-34,356-358`；web `plaza.css:67,78,82-84`）。

两个 action 由 `button({href})` 生成 → **`a.btn.btn--primary` / `a.btn.btn--secondary`**，
子节点是「前置图标 + `span` 文案」（`primitives.js:33-42`），图标类 `ico ico--sm ico--pop`。
web 侧用 `ButtonLink`（`web/components/ui/button.tsx:125-147`）+ `variant` + `icon={shellIcon('plus'|'file')}`，
**图标在前、文案在后**，不要用 `iconAfter`（那是首页的写法，`button.tsx:53-56`）。
framed 下按钮尺寸被覆盖为 `padding:9px 16px;font-size:13px;border-radius:9px`，图标 16×16
（`events-plaza.css:364-365`；web `plaza.css:128-138` 用 `[data-slot='button']` 与 `.ico` 选择器，
而 `ButtonLink` 的图标是 `className="size-4"`（`button.tsx:56`）= 16px，结果一致）。
`.portal .plaza-frame .btn { min-height:44px }`（`portal-discovery.css:179`）仍然生效
→ web 侧需在 `outreach.css` 给 hero action 补 `min-height:44px`（§10.9）。

### 4.4 影像数据 `OUTREACH_SLIDES`（`plaza-slides.js:12,25-29`）

`PLAZA(slug,index,alt) => ({ image: `/assets/plaza/${slug}-${index}.webp`, alt })`。
三张**都没有 `position` 字段** → `--hero-position` 回落 `center`（`plaza-hero.js:66`），
计算值必须是 `50% 50%`（测试 `:5,36,88,93`）。**不要给宣传广场编造裁切焦点**
（`EVENTS_SLIDES` 才带 position，`plaza-slides.js:16-21`）。

| # | image | alt（逐字，同时是 caption 文案） | MEDIA width×height |
| --- | --- | --- | --- |
| 1 | `/assets/plaza/outreach-1.webp` | `南京大学红十字会原创插画：三位同学与小鸡、小鲸鱼吉祥物手牵手走过银杏校园` | 5250×3500 |
| 2 | `/assets/plaza/outreach-2.webp` | `三位红十字会志愿者在宣传摊位捧着红十字小熊玩偶合影` | 6000×3996 |
| 3 | `/assets/plaza/outreach-3.webp` | `校红会四款主题桌游卡牌与视觉设计合集` | 12800×9600 |

`MEDIA` 三条目在 `media-manifest.js:95,101,107`，各带 4 档 srcset（320w / 480w / 960w / 1600w，
指向 `/assets/volunteers/optimized/outreach-N-<w>-<hash>.webp?v=<hash>`），
**都没有 `cropped` 键**（只有 3 张微信封面 `cropped:true`）。→ 本页**不涉及**首页那套 CSS 裁切变量（§7.4）。
清单是脚本生成的托管媒体（`media-manifest.js:1-2`），照片不入 Git；
`/assets/*` 由 nginx 提供，dev 由 `web/next.config.ts:95-98` 反代到 3122 真实静态源。
**不要把照片拷进 `web/public/`（该目录不存在），不要引外部 CDN。**

### 4.5 帧构建与 sizes（`plaza-hero.js:60-70`）

- `sizes` = **`framedHeroSizes`**，从 `./image-source.js` import（`plaza-hero.js:3`），
  定义在 **`image-source.js:8`**，逐字：
  `(max-width: 640px) calc(100vw - 34px), (max-width: 1199px) 62vw, (max-width: 1699px) 884px, 1040px`
  选择逻辑 `variant === 'banner' ? BANNER_SIZES : framed ? framedHeroSizes : HERO_SIZES`（`:65`）。
  `HERO_SIZES`（`:13`）与 `BANNER_SIZES`（`:15`）是别的模式用的，
  **不要拿 `heroSizes`（`image-source.js:4`）顶替**。
  web 侧直接 `import { framedHeroSizes } from '@njuredcross/shared/image-source'`
  （已转发，`packages/shared/src/image-source.js:12`）——**不要手抄这串常量**。
- `vars: { 'hero-position': slide.position || 'center' }`（`:66`）→ CSSOM 写入，**禁 SSR inline style**（§10.1）
- `managedImage(slide.image, { alt, priority, loading?, fetchpriority?, sizes, vars })`（`:61-67`）
- `if (!image.width) { image.width = 1920; image.height = 1280; }`（`:68`）——清单缺条目时的兜底 intrinsic size
- 首帧 `priority: !art.childElementCount`（`:111`）→ 只有第一张 `eager`/`high`；
  预取帧 `loading:'eager'` + `fetchpriority:'low'`（`:63-64,101`）；其余默认 `lazy`/`low`

### 4.6 底栏 caption + controls（`plaza-hero.js:44-49,71-79`）

```
div.events-hero__caption-bar
  ├─ p.events-hero__caption > span.events-hero__caption-text
  └─ div.events-hero__controls
       ├─ button.events-hero__arrow.events-hero__arrow--prev[type=button][aria-label="上一张"] > icon('chevronLeft','ico')
       ├─ span.events-hero__counter
       ├─ button.events-hero__arrow.events-hero__arrow--next[type=button][aria-label="下一张"] > icon('chevronRight','ico')
       ├─ span.events-hero__control-divider[aria-hidden=true]
       └─ button.events-hero__pause[type=button]  文案在 暂停轮播 / 播放轮播 间切换
```

- 控件顺序**固定**：prev → counter → next → divider → pause（`:46-47`）。
- aria-label 逐字 **`上一张` / `下一张`**（`:42-43`；**不是**首页的 `上一张图片` / `下一张图片`）；
  测试用 `exact: true` 匹配 `下一张`、`暂停轮播`（`:27-28,80`）。
- counter 文本 `${String(current+1).padStart(2,'0')} / ${String(items.length).padStart(2,'0')}`（`:77`）
  → 初始 **`01 / 03`**（测试 `:77`）；`aria-label` = `第 ${current+1} 张，共 ${items.length} 张`（`:78`）。
- caption 文本 = **`slide.alt || copy.placeholderTitle || '活动影像'`**（`:75`）——
  广场用 **alt**，不是首页的 `item.title`；同时 `caption.parentElement.title` 同步为同一串（`:76`）。
  测试 `:78-79` 要求 `.events-hero__caption-text` 文本 === 当前 img 的 alt。
- caption 是 **`p` + `span`，不是链接**（`:44,49`）：没有 `href`、没有 `target=_blank`、没有 `external` 图标、
  没有 `红会影像` 前缀 label（那些都是首页 `home-carousel.js` 的语义，**不要搬过来**）。
- caption 单行省略：`overflow:hidden;text-overflow:ellipsis;white-space:nowrap`
  （`events-plaza.css:376`；web `plaza.css:261-265`），≤640 时 `max-width:46%`（`:409`；web `plaza.css:425-428`）。
- **framed 没有圆点指示器**：`dots = framed ? null : …`（`:37`），测试要求 `.events-hero__dots button` count 0（`:76`）。
  非 framed 分支的 dots（`:143-145`，aria-label `切换到第 N 张`）与本页无关。
- **单张时控件不隐藏**：广场版没有首页 `multiple` 那套 `hidden` 逻辑；`items.length < 2` 只影响自动播放（`:136`）。
  保持原样，不要顺手加 `hidden`。

### 4.7 播放 / 交互 / 播报

**自动播放条件**（`schedule()`，`plaza-hero.js:133-139`，全部满足才起 `setInterval`）：
`!paused && !hovered && !document.hidden && !node.contains(document.activeElement) && !reduced.matches && items.length > 1`
（条件在 `:135-136`，`setInterval` 在 `:137`）间隔 **6500ms**；每次 `schedule()` 先 `clearInterval(timer)`（`:134`）。

| 事件 | 行为 | 行号 |
| --- | --- | --- |
| `mouseenter` | `hovered=true` + `clearInterval` | 164 |
| `mouseleave` | `hovered=false` + `schedule()` | 165 |
| `focusin` | `clearInterval`（不置标志位） | 166 |
| `focusout` | 仅当 `!node.contains(event.relatedTarget)` 才 `schedule()` | 167 |
| `keydown` | 只处理 `ArrowLeft`/`ArrowRight`：`preventDefault()` → `show(current∓1, true)` → **再 `clearInterval`** | 168-173 |
| `document.visibilitychange` | hidden → `clearInterval`；可见 → `schedule()` | 140-141 |
| pause `click` | `paused=!paused`，文案切换，`schedule()` | 38-41 |
| prev / next `click` | `show(current∓1, true)` | 42-43 |

`show(index, manual)`（`:105-132`）：`current = (index + items.length) % items.length`（循环，`:106`）；
`ticket = ++request` 序列守卫（`:107`）；`manual` 时写播报并 `schedule()`（`:127-130`）；
末尾总是 `prefetchNext()`（`:131`）。

**播报**（`:53,127-130`）：`span.sr-only[role=status][aria-live=polite]`，
**只在手动切换时**写 `第 ${current+1} 张，共 ${items.length} 张${slide.alt ? `：${slide.alt}` : ''}`
（自动播放不播报）。测试 `:83` 要求点「下一张」后存在含 `第 2 张` 的 `role=status`。
`role` 在 plaza 模式是 `status`（`liveRole`，`:52`；`log` 只属于 banner）。

**预取下一张**（`prefetchNext`，`:97-104`）：`items.length >= 2 && mayPrefetch()`（`:98`）；
`(current+1) % len`（`:99`）；已预取或无 image 则跳过（`:100`）；构建 `prefetch:true` 的**游离 img**（不挂 DOM，`:101`），
`imageReady(warm)` 失败则从 map 删除（`:103`）。`prefetched` 是 Map（`:33`），`show()` 命中后 `delete`（`:111-112`）。

**换帧与交叉淡入**（`commit`，`:71-96`）：
- 先 `missing.remove()` + `art.removeAttribute('aria-busy')`（`:72-73`）
- framed 且有 slide → 同步 caption / title / counter（`:74-79`，§4.6）
- `!animate || 无旧帧 || reduced.matches || variant==='banner'` → `art.replaceChildren(next)`（瞬时换，`:80-84`）
- 否则：`next.dataset.heroEntering=''`（`:87`）→ `art.append(next)`（`:88`）→
  `requestAnimationFrame(() => next.classList.add('is-visible'))`（`:89`）→ `clearTimeout(fadeTimer)`（`:90`）→
  `fadeTimer = setTimeout(… , CROSSFADE_MS)`（`:91-95`，`CROSSFADE_MS = 420` 在 `:16`）里
  移除所有旧帧、去掉 `is-visible`、`delete dataset.heroEntering`（`:92-94`）
- CSS：`[data-plaza-hero] img[data-hero-entering]` 绝对定位铺满、`opacity:0`、
  `transition: opacity var(--dur-crossfade) var(--ease-out)`；`.is-visible` → `opacity:1`；
  减少动效 → `transition:none;opacity:1`（`components.css:72-81`；**web 已逐字移植在 `plaza.css:336-357`**）。
  `--dur-crossfade: 420ms`（原生 `tokens.css:99`，减少动效压到 1ms `:282`）；
  web 同名令牌 `tokens.css:291`，降级 `:516`；`--ease-out` 在 web 也存在（`tokens.css:139`，是 `--ease-out-expo` 的别名）。
- **不变量**：静止时 art 内**恰好 1 个 img**；淡入期间**恰好 1 个 `img[data-hero-entering]`**，
  结束后回到 1（测试 `:82,89`）。两帧共存期间原生**没有**给旧帧设 `inert`/`aria-hidden`
  （那是首页 `home-carousel.js` 的语义）——保持 parity，不要顺手加。

**异步换帧的失败与忙碌态**（`:114-124`）：art 已有内容时先 `art.setAttribute('aria-busy','true')`（`:116`），
`imageReady(next).then(...)` 里再校验 `node.isConnected && ticket === request` 才 `commit(next, true, slide)`（`:117`）；
`.catch(...)` 同样双重校验后（`:119`）**保留当前影像**，只 `removeAttribute('aria-busy')` + `art.append(missing)`（`:121-122`）。
`missing` = `p.events-hero__missing[role=status]`，文案逐字 **`这张影像暂未加载`**（`:58`），
样式为左下角深色小药丸（`events-plaza.css:57`；web `plaza.css:175-187`）。
**绝不清空影像轨、绝不隐藏主视觉。**

**占位帧**（`placeholder()`，`:54-57`，仅当 `slide.image` 为空，`:109`）：
`div.events-hero__placeholder` > `img[src="/assets/nju-red-cross-emblem-128.webp"][alt=""][width=96][height=96]`
+ `span.events-hero__placeholder-title`（`copy.placeholderTitle || '校园里的每一份善意'`，本页未传 → 用默认）
+ `small` 文案逐字 **`活动影像 · 客照待传`**。
占位背景是暖纸径向渐变 + 会徽水印（`events-plaza.css:59-71`，CSS 把徽标画成 92×92 圆形、≤640 时 50×50；
web 已移植在 `plaza.css:189-236,455-466`）。
`OUTREACH_SLIDES` 三张都有 image，所以占位只在数据被清空时出现；**分支仍必须实现**。
另外 `items = slides.length ? slides : [{ alt: '' }]`（`:31`）——空数组也要渲染一帧占位，不是 0 帧。

### 4.8 初始化与清理（`plaza-hero.js:182-189`）

`show(0); schedule(); return { node, dispose }`。
`dispose()` 做四件事：`clearInterval(timer)`、`clearTimeout(fadeTimer)`、
`document.removeEventListener('visibilitychange', onVisibility)`、`prefetched.clear()`。
**React 侧必须在 `useEffect` cleanup 里等价兑现这四件事**（原生本页漏了，见 §9.1）。

### 4.9 与首页 framed 轮播的差异（**不要混用两套语义**）

| 维度 | 首页 `home-carousel.js` / `home-banner.tsx` | 广场 `plaza-hero.js`（本页） |
| --- | --- | --- |
| 根类名 | `home-banner home-banner--framed` | `events-hero plaza-hero events-hero--framed` |
| `aria-roledescription` | `轮播图` | `轮播` |
| sizes | `heroSizes`（`image-source.js:4`） | **`framedHeroSizes`**（`image-source.js:8`，用在 `plaza-hero.js:65`） |
| prev/next aria-label | `上一张图片` / `下一张图片` | `上一张` / `下一张` |
| caption | `a` + `红会影像` label + `external` 图标，文本 `item.title` | `p > span`，文本 `slide.alt`，无链接 |
| 底栏高度 | `--hero-bar: 52px`（`home-experience.css:4`） | **50px**（`events-plaza.css:343`），≤640 **56px**（`:408`） |
| 裁切 | `photo()` + `--photo-*` 四变量、`cropped` 判定 | **无 CSS 裁切**，只有 `object-fit` + `object-position` |
| 非当前帧 | `aria-hidden` + `inert` | 不设（静止只有 1 帧） |
| 单张时控件 | `hidden` | 不隐藏 |
| 圆点 | 无 | framed 无（banner 才有） |
| 定时器 | `setTimeout` 链 | `setInterval` |

### 4.10 web 侧落地指引（复用已有端口，不要重写）

- **样式**：`import '../../styles/plaza.css'`（路径按实际层级），页面根加 `plaza-surface`。
  framed chrome、交叉淡入、占位、`missing`、≤640/641–900 断点**都已在 plaza.css 里**（§10.3 对照表）。
  `outreach.css` 只补 plaza.css 没有的部分（§10.9）。
- **影像元素**：直接用 `ManagedImage`（`web/components/media/managed-image.tsx:31-101`），
  传 `source / alt / priority / sizes={framedHeroSizes} / loading / fetchPriority`。
  它渲染**裸 `<img>`**（`:82-100`），定位/裁切全部由 `.events-hero__art > img` 承担
  （`plaza.css:165-173`，与原生 `events-plaza.css:47` 同式）。
  `data-fallback` 已输出（`:96`），两级回退（`:50-65`）、hydration 期 404 兜底（`:69-75`）
  与 `no-referrer`（`:95`）已内置，**不要再写一套**。
- **`--hero-position`**：`ManagedImage` 现在接受 `cssVars`（props `:26`，经 `setCssVars` 在挂载后写 CSSOM，`:77-80`），
  所以可以传 `cssVars={{ 'hero-position': slide.position ?? 'center' }}`；
  本页三张都是 `center`，也可以完全省略、靠 CSS 默认 `var(--hero-position, center)`。
  **任何情况下都不要 `style={{}}`**（§10.1）。
- **已知小缺口**：`ManagedImage` 在清单缺条目时**不设 width/height**（`:90-91`），
  没有原生 `plaza-hero.js:68` 的 1920×1280 兜底。本页三张都有清单条目（§4.4），parity 不受影响；
  若将来换成无清单条目的图，请主代理决定是否给 `ManagedImage` 加兜底（**不要自行编辑该文件**，§13 请求 11）。
- **预取下一张**：沿用已被验收的写法 `new Image()` + `mediaFor(source)`
  （参照 `web/app/(portal)/_home/home-banner.tsx:119-147`，它复刻了 `plaza-hero.js:97-104`）：
  `referrerPolicy='no-referrer'`、`decoding='async'`、`loading='eager'`、`fetchPriority='low'`、
  width/height/sizes/srcset 来自清单、`src = media?.src || source`，
  error 时移除 srcset/sizes 并回退原图；存进 ref Map，`imageReady(warm).catch(...)` 失败即删，
  **卸载时 `clear()`**（`home-banner.tsx:109` 是现成范例）。sizes 必须用 `framedHeroSizes`。
- **换帧 readiness**：`imageReady(img)`（`managed-image.tsx:108-128`）接受真实节点。
  React 侧在淡入期间同时挂载新旧两帧，用 ref 拿到新帧节点 → `imageReady` → 序列守卫
  （ticket / generation）+ 挂载校验通过后才提交并启动 420ms 清理定时器；
  失败则保留旧帧并显示 `这张影像暂未加载`（§4.7）。**不要 `await decode()`。**
- **自动播放**：原生是 `setInterval`；React 等价写法是「条件门控 + `setTimeout` 链」
  （`home-banner.tsx:111-116` 已被首页验收）。门控条件必须完整包含 §4.7 的六项，
  其中「焦点在 hero 内」用 `onFocus`/`onBlur(relatedTarget)` 建模（`home-banner.tsx:180-181`）。
  这样 §9.2（暂停后焦点仍在内部 → 不恢复）与 §9.3（方向键后停播）的 parity 自然成立：
  方向键处理里除换帧外**要把播放状态置停**，不要只换帧。
- **减少动效**：`useReducedMotion()`（`web/lib/motion.ts:38`），不要自己 `matchMedia` 再写一套。
- **光场层 / `__art::after`**：按 §4.2 的裁定，跟随 plaza.css 省略；不要 import `_home/**` 或 `home.css`。
- **交叉淡入 CSS**：**不要再移植一遍**，`plaza.css:336-357` 已逐字对应 `components.css:72-81`。
  注意 ≤640 的 `object-fit:contain`（`plaza.css:415-417`，特异性 0,2,1）与淡入规则
  （`plaza.css:336`，同为 0,2,1）**靠文件内先后顺序取胜**；原生是 0,4,1 压过 0,2,1（§7.4）。
  → `outreach.css` 里**不要**再写任何 `.events-hero__art > img { object-fit: … }`，否则可能压过 contain。

## 5. 四通道卡（`outreach.js:33-39`）

```
section.plaza-section[aria-label="选择板块"]
  ├─ div.plaza-section__head
  │    ├─ h2.t-h2  你想做什么？
  │    └─ p.t-caption  四个板块各自独立，点击直达；投稿后可到会员中心查看审核进度。
  └─ div.outreach-channels
       └─ 4 × a.outreach-channel[href=channel.link]
            ├─ span.outreach-channel__icon > icon(channel.iconName, 'ico ico--lg')
            ├─ div.outreach-channel__body
            │    ├─ h3.t-h2      channel.title
            │    ├─ p.t-secondary channel.description
            │    └─ p.t-caption   channel.detail
            └─ span.outreach-channel__action
                 ├─ span  前往
                 └─ icon('arrowRight', 'ico ico--sm')
```

- **整张卡就是一个 `<a>`**，没有嵌套 button、没有 `onClick` 路由拦截。
  web 侧用 `ShellLink`（`web/components/shell/shell-link.tsx`）承载整卡；
  四个 href 全部未迁移 → 必须是整页 `<a href>`（§10.4）。
- 原生**没有给卡片设 `aria-label`**，可访问名 = 卡内全部文本拼接
  （标题 + 描述 + detail + `前往`）。保持 parity；不要自行加 `aria-label` 改写可访问名。
- `前往` 行是装饰性 affordance，**在同一锚点内**，不是独立链接；箭头图标 `aria-hidden`
  （`icon()` 恒定输出 `aria-hidden="true" focusable="false"`，`dom.js:249`）。
- 图标尺寸：`.ico` 15px、`.ico--sm` 13px、`.ico--lg` **18px**（`components.css:217-229`）。
  卡片图标容器 52×52、圆角 14、`color:var(--accent)`、`background:var(--accent-soft)`
  （`portal-discovery.css:160`），**glyph 只有 18px**，不要放大成 24/32px。
  web 侧 `.ico`/`.ico--sm` 已在 `web/components/shell/shell.css:40-41`，
  **`.ico--lg` 未定义** → 由 `outreach.css` 补 18px（§10.9）。
- 图标名 → lucide：`megaphone`、`arrowRight`、`chevronLeft`、`chevronRight` 已有
  （`web/components/shell/icons.ts:27-46`）；**`edit` / `camera` / `sparkle` / `plus` / `file` / `check` / `inbox` 仍缺失**，
  `shellIcon()` 未知名**静默回落 `ArrowRight`**（`:48-50`）。
  → 必须先落地 §13 请求 3，否则四张卡会出现三个右箭头、两个 hero action 也会变成右箭头。
  **不要就地 import 散落图标**（`NOTES.md:189`）。

### 5.1 卡片与网格几何（生效值，已按层叠顺序核算）

| 断点 | `.outreach-channels` | `.outreach-channel` | 其他 |
| --- | --- | --- | --- |
| 基础 | 2 列 `minmax(0,1fr)`，gap 18（`portal-discovery.css:158`） | grid `52px minmax(0,1fr)`，`align-items:start`，gap 18，padding 28，`color:--text-primary`，border 1px `--border`，radius 20，bg `--surface`，`text-decoration:none`，transition `border-color 180ms ease, box-shadow 180ms ease`（`:159`） | body grid gap 10（`:161`）；`.t-h2` 22px（`:162`）；body p `margin:0;line-height:1.8`（`:163`）；action `grid-column:2`、flex space-between、gap 12、`margin-top:8`、`padding-top:16`、`border-top:1px --border`、`color:--accent`、600、13px（`:164`） |
| ≤760 | **1 列**（`:241`） | 同上 | — |
| ≤480 | 1 列 | grid `40px minmax(0,1fr)`，padding `22px 20px`，gap 14（`:255`） | icon 40×40 radius 12（`:256`）；`.t-h2` 20px（`:257`）；action `grid-column:1/-1`（`:258`） |
| ≥1200 | 2 列 | **padding 22、gap 14**（`events-plaza.css:307`） | — |
| ≥1500 | **4 列**，gap 16（`events-plaza.css:280-281`） | grid **单列** `minmax(0,1fr)`；padding/gap 被 `:307` 覆盖为 **22 / 14**（同特异性 0,3,0、后者在文件更后） | body gap 9（`:283`）；action `grid-column:1`、`align-self:end`、`margin-top:0`（`:284`） |

`section.plaza-section` 自身 `min-width:0;display:grid;gap:18px`（`portal-discovery.css:155`）；
`__head` 是 `flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px 24px`（`:156`），
`p{margin:0}`（`:157`）；≥1200 时 outreach 再次声明 `align-items:baseline`（`events-plaza.css:261`）。
**这些规则 plaza.css 一条都没有** → 全部由 `outreach.css` 承担（§10.9）。

### 5.2 交互态

- **hover**（仅 `@media(hover:hover) and (pointer:fine)`）：文件里有两条同特异性规则，
  **后者生效**（`portal-discovery.css:219-220` 覆盖 `:167-168`）：
  `border-color:var(--accent)`、`box-shadow:0 10px 24px -20px rgb(45 18 24 / .3)`、
  箭头 `translateX(4px)`；`translateY(-2px)` 来自 `:167`，未被覆盖，**仍然生效**。
  过渡 `border-color 180ms ease, box-shadow 180ms ease`（`:159`），箭头
  `transform 180ms cubic-bezier(.22,1,.36,1)`（`:165`）。
- **focus-visible**：原生 `.plaza-frame :is(a,button,summary,[role=tabpanel]):focus-visible`
  → `outline:2px solid var(--accent); outline-offset:4px`（`portal-discovery.css:217`）。
  （`events-plaza.css:24` 那条 3px `--plaza-red` 只作用于 `.events-page`，**不适用本页**。）
  **web 共享样式是 3px**：`plaza.css:32-35` 的 `.plaza-surface :is(button,a):focus-visible`
  → `outline:3px solid var(--plaza-red); outline-offset:4px`。颜色等价（本页 `--accent` = `--plaza-red`），
  粗细 2→3 是共享地基的刻意统一 → **不要在 `outreach.css` 里改回 2px**，见 §13 请求 12。
- **减少动效**：`.outreach-channel, .outreach-channel__action .ico { transition:none }`
  （`portal-discovery.css:263-265`）。

## 6. 流程条 `serviceFlow`（`plaza-layout.js:20-25`）

```
section.service-flow[aria-label="流程"]
  └─ 3 × div.service-flow__item
       ├─ span.service-flow__step[aria-hidden=true] > icon(iconName || 'check', 'ico ico--sm')
       └─ div
            ├─ h2.t-h3  `${index+1}. ${title}`
            └─ p        description（无 class）
```

- 容器：3 列 `minmax(0,1fr)`，padding 24，gap 24，border 1px `--border`，radius 18，
  **bg `--bg-sunken`**（`portal-discovery.css:170`）；≤760 → 1 列、gap 20、padding 20（`:242`）。
- item：grid `32px minmax(0,1fr)`，gap 12（`:171`）。
- step：32×32、radius 10、`color:--accent`、`background:--surface`（`:172`），
  整块 `aria-hidden`（序号语义由标题文本 `1. ` 承担）。
- 标题：`h2.t-h3`（§3.5 quirk）；`.t-h3` = `--fs-h3` / `--lh-snug` / `--fw-semibold`
  （原生 `base.css:192-197`，web `tokens.css:558-563`），
  并被 `events-plaza.css:185` 指定为 `--plaza-serif`（= `--font-role-editorial`，`:5`）。
  **`portal-discovery.css:173` 的 `.service-flow__item h3` 是死规则，不要移植。**
- 描述：`p` 命中 `.service-flow__item p { margin:0; color:var(--text-secondary); font-size:13px; line-height:1.75 }`
  （`portal-discovery.css:174`）——这条**是活的**，必须复刻（13px / 1.75）。
- 图标 `file` / `check` / `inbox` 同样缺 lucide 映射（§13 请求 3）。
- plaza.css **不含**任何 `.service-flow*` 规则 → 全部由 `outreach.css` 承担（§10.9）。

## 7. 托管影像与裁切（`image-source.js`）

> **web 侧已有端口**：`web/components/media/managed-image.tsx` 已实现 §7.1–7.3 的全部语义
> （`ManagedImage` 31-101、`imageReady` 108-128、`mayPrefetch` 135-138）。
> 本节是**核对基准**，不是让你重写；本页真正要做的只有 §7.4（广场裁切模型）与 sizes 串。
> 落地写法见 §4.10。

### 7.1 `managedImage(source, opts)` 的 `<img>` 属性（`image-source.js:12-38`）

- `loading = opts.loading || (priority ? 'eager' : 'lazy')`；`decoding='async'`（`:16`）
- `fetchpriority = opts.fetchpriority || (priority ? 'high' : 'low')`（`:17`）
- `width`/`height` 取 `MEDIA[source]`（`:18`；无条目则不设，再由 `plaza-hero.js:68` 兜底 1920×1280）
- **`referrerpolicy='no-referrer'` 恒定**（`:19`，微信外链防盗链必需，任何情况下不能去掉）
- `sizes = media ? sizes : null`；`srcset = media?.srcset`；`src = media?.src || source`（`:35`）
- 其余 `...attributes` 透传（本页透传 `alt` 与 `vars`）

### 7.2 两级回退（**不可简化成一级**，`:20-34`）

1. `load` → `delete image.dataset.fallback`（`:21`）
2. `error` 且 `media` 存在且未回退过 → `data-fallback='pending'`（`:24`）、调 `onFallback()`（`:25`）、
   **移除 `srcset` 与 `sizes`**（`:26-27`）、`src = source`（原始路径 `/assets/plaza/outreach-N.webp`，`:28`）
3. `error` 其他情况 → `data-fallback='failed'`（`:30`）、调 `onFailure()`（`:31`）

本页两个回调都是默认 no-op（`plaza-hero.js:61-67` 未传）——
**失败提示由 `imageReady` 的 reject 分支负责**（§4.7），不是 `onFailure`。
web 端口额外做了「在途 error 事件守卫」（`managed-image.tsx:52-55`）与 hydration 期兜底（`:69-75`），
是**增强而非偏差**，保留即可。

### 7.3 `imageReady(image)`（`:43-61`）

`!image` → 立即 resolve（`:44`）；`complete && naturalWidth` → 立即 resolve（`:45`）；
否则监听 load/error，**4000ms 超时**（`:56`）；
`error` 时若 `data-fallback === 'pending'` **不算失败**（等回退，`:55`）；
`complete && !naturalWidth` 立即判失败（`:59`）。
**不要 `await decode()`**——原生注释明确说那会让换片卡住数秒（`:40-42`、`plaza-hero.js:115`）。

`mayPrefetch()`（`:63-66`）：`!document.hidden && !navigator.connection?.saveData && !/^(slow-)?2g$/.test(effectiveType || '')`。

### 7.4 广场的裁切模型：**没有 CSS 裁切**

- art 内 img：`position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:var(--hero-position,center)`
  （`events-plaza.css:47`；首屏兜底同式 `components.css:97`；web `plaza.css:165-173`）
- **≤640：`aspect-ratio:3/2` + `object-fit:contain`**（`events-plaza.css:406-407`；web `plaza.css:408-417`）
  → 窄屏完整显示照片，不裁切。这是 commit `2c3b0277`「fix(portal): reduce plaza hero photo cropping」
  的成果（同时把桌面行高从 `300px` 改成 `clamp(360px,34vw,520px)`、移动端从 `auto 190px 56px auto`
  改成 `auto auto 56px auto`）。**不要回退这些值。**
- **特异性细节**：原生 ≤640 的 contain 规则是 `.portal :is(…) .events-hero--framed .events-hero__art>img`
  = **0,4,1**，压过淡入规则 `[data-plaza-hero] img[data-hero-entering]` = **0,2,1**
  → **入场帧同样 `contain`**。web 侧两者都是 0,2,1（`plaza.css:415` vs `:336`），
  靠**同文件后者在前者之后**取胜 → `outreach.css` 里不要再声明 `object-fit`（§4.10 末条）。
- 本页**不使用**首页 `photo()` 的 `--photo-ratio/--photo-width/--photo-left/--photo-top`，
  也不做 `cropped` 判定（三张 plaza 图都没有 `cropped` 键）。
- framed 下照片左缘**不再叠暖纸渐变**：`.events-hero--framed .events-hero__art::after { background:none }`
  （`events-plaza.css:369`），测试要求 `::after` 的 `backgroundImage` 与 `boxShadow` 都是 `none`（`:55-61`）。
  web 侧 plaza.css 直接不生成 `::after`（头注释 `:11-12`）→ 计算值同样是 `none`，等价。
- **行高由内容 / clamp 驱动，不要写死高度**（Owner 曾因照片顶部被裁要求修复）。

### 7.5 Owner 红线：影像缺失**不得隐藏板块**

三张 plaza 照片是托管媒体（不入 Git）。若优化变体与原图都 404：
主视觉**仍在**、art 轨**仍在**、caption/counter/controls **仍在**，
异步失败追加 `这张影像暂未加载`，无 image 时渲染品牌占位（§4.7）。
四张通道卡与流程条与影像无关，**任何情况下都必须完整渲染**。
本地验收时资产走 3122 真实静态源（`NOTES.md:150-151`），不要用 3121 的合成媒体掩盖 404。

## 8. 会话门控、加载 / 空 / 错误态

### 8.1 本页无门控

- 路由无 guard：`main.js:153` `{ path: '/outreach', handler: portalPage(() => import('./portal/pages/outreach.js')) }`
- 页面不 import session，也不读 `getSessionState()`（`outreach.js:1-5,23-46`）
- `development-access.js` 的 `DEVELOPING_PLAZAS = Object.freeze({})` → `developingPlaza('/outreach')` 为假，无开发闸门
- **登录 / 未登录看到的页面内容完全一致**；差异只来自壳层（auth 插槽、移动 dock、资料补全提醒）

### 8.2 但原生首屏要等 session

`/outreach` **不在** `publicFirstPaint` 白名单（`main.js:231` = `['/','/events','/about','/status','/showcase']` + `/events/` 前缀），
所以 `renderer` 会先 `window.njurcBoot?.phase('正在确认登录状态…')`（`main.js:239`）
再 `await timeBrowserPhase(path,'session',ensureSession)`（`:240`），之后才渲染页面。
web 侧：壳层已在 `portal-shell.tsx:36` 做 `session` phase，页面是 `force-dynamic`；
**页面内容不要依赖 session、不要为等 session 而阻塞渲染或加骨架屏**。
（这是原生路由层的取舍，不是本页语义；是否把 `/outreach` 纳入首屏白名单属主代理决策，§13 请求 9。）

### 8.3 「我的投稿」按钮的下游门控

`/me` 有 guard（`main.js:175` → `requirePortalSession`，`:129-133`）：
未登录点「我的投稿」→ 整页跳 `/me?view=records` → 原生重定向
**`/login?next=%2Fme%3Fview%3Drecords`**（`encodeURIComponent(location.pathname + location.search)`）。
本页**不得**预先隐藏该按钮、不得自行判登录改 href、不得改成 `/login?next=…`。
`/submit`、`/photos`、`/tasks`、`/showcase` 均无 guard（`main.js:164-167`）。

### 8.4 加载 / 空 / 错误态汇总（本页只有影像异步态）

| 状态 | 表现 | 证据 |
| --- | --- | --- |
| 页面加载 | **无骨架、无 spinner、无 loading 文案**（零请求） | `outreach.js:23-46` |
| 页面空态 | **不存在**（内容全是静态常量） | `outreach.js:16-21,40-44` |
| 页面错误态 | **不存在**（没有可失败的请求） | §2 |
| 换帧等待 | `art[aria-busy=true]`，**保留当前影像** | `plaza-hero.js:116` |
| 换帧失败 | 保留当前影像 + `p.events-hero__missing[role=status]` = `这张影像暂未加载` | `plaza-hero.js:58,118-123` |
| 无 image | 品牌占位：会徽 + `校园里的每一份善意` + `活动影像 · 客照待传` | `plaza-hero.js:54-57,109` |
| 首帧失败 | **不显示 `这张影像暂未加载`**：`show(0)` 时 art 为空 → 直接 `commit(next,false)`，不走 `imageReady` | `plaza-hero.js:111-113` |

首帧失败那条是原生真实行为（§9.4），**保持 parity，不要顺手"修好"**。

## 9. 本页真实缺陷与已知 quirk（只列本页，不从别的模块搬）

### 9.1 真实缺陷：hero 的 `dispose` 未被接出（内存/定时器泄漏）

`outreach.js:32` 只取 `.node`，`outreach.js:24-45` 的返回值**没有 `dispose`**。
而 `plazaHero` 在构造时就起了 `setInterval`（`:137,183`）、`setTimeout`（`:91`）、
`document.addEventListener('visibilitychange', …)`（`:141`）与游离 img 预取（`:101-103`）。
路由切换时 `main.js:287-288` 只调用 `result.dispose`（本页为 null），
`swapView` 也只做 `container.replaceChildren(nextNode)` + animate（`motion.js:202-210`），
**没有任何兜底清理** → 每访问一次 `/outreach` 就累积一份定时器 + 全局监听器 + 预取 Map。

对照：`pages/events.js:242` 与 `pages/warmth.js:38,67` 都正确接出了 `hero.dispose`。
（`pages/materials-preview.js:22` 同样只取 `.node`，属物资单元的问题，不在本文件范围。）

**迁移必须修好**：React 侧把 §4.8 的四项清理放进 `useEffect` cleanup（或组件卸载回调），
并保证卸载后所有异步回调 no-op（`node.isConnected` + ticket 序列守卫的等价物）。
这是本页**唯一**的真实缺陷修复项，验收要专门测（§11）。

### 9.2 quirk：暂停后焦点留在 hero 内 → 自动播放不恢复

`schedule()` 的条件含 `!node.contains(document.activeElement)`（`:135`）。
点「暂停轮播」再点「播放轮播」时焦点仍在 pause 按钮上 → **不会重新起定时器**，
要等焦点移出 hero（`focusout`，`:167`）或鼠标移出（`mouseleave`，`:165`）才恢复。
保持 parity；若要改，交主代理单独决策（会影响四个广场）。

### 9.3 quirk：方向键换帧后自动播放被清掉

`keydown` 先 `show(..., true)`（内部 `manual` 分支会 `schedule()`，`:129`），
**随后又 `clearInterval(timer)`**（`:172`）→ 用方向键翻一次就停播，直到 hover/focus/visibility 事件重排。
保持 parity，不要"顺手修正"顺序。

### 9.4 quirk：首帧加载失败没有可见提示

见 §8.4 最后一行。`missing` 只在**异步换帧**失败时追加。保持 parity。

### 9.5 死规则 / 过期注释（不要移植）

- `portal-discovery.css:173` `.service-flow__item h3`（实际是 `h2.t-h3`）
- `events-plaza.css:186` `.plaza-hero__eyebrow`（实际是 `.events-hero__eyebrow`）→ eyebrow 不是楷体（§10.5）
- `pages/showcase.js:4` 注释仍称「宣传广场已内嵌同一内容流」——**过期**，以 `outreach.js:13` 为准
- `shell.js:30` 的 `/api/public/showcase` 预热投影同为旧版式遗留（§2）

### 9.6 工作流安全：**本页无风险面**

本页没有任何写操作、没有 `window.prompt` / `window.confirm`、没有表单 / 上传 / 草稿 / 认领 / 审核动作，
因此**不需要**草稿守卫、`confirmAction`、`AsyncRegion` 或提交去重。
`NOTES.md` §3 的冻结契约里，本页只涉及链接契约与壳层。
**不要把 console 或其他模块的缺陷清单搬进本单元。**

## 10. 视觉与硬约束

### 10.1 CSP（`NOTES.md` §2）

- 路由 `export const dynamic = 'force-dynamic'`（`(portal)/layout.tsx:5` 已有，路由自己也显式声明，与首页占位一致）
- **禁 `style={{…}}`**（含 SSR 与 hydration）；动态值走 `web/lib/use-css-vars.ts` 的
  `useCssVars`（`:32`）/ `setCssVars`（`:19`），或 `ManagedImage` 的 `cssVars` prop（内部同样走 CSSOM）。
  本页唯一的动态变量是 `--hero-position`（三张都是 `center`，可省略）。
- 禁外部 CDN / 远程字体 / 远程脚本；照片与图标全部同源 `/assets/*`
- 其余样式用 Tailwind v4 + 路由样式表 `web/app/styles/outreach.css`
  （由页面/组件 `import`，参照 `portal-shell.tsx:19` 引 `shell.css`、`_home/home-view.tsx` 侧引 `home.css` 的做法；
  `web/app/globals.css:1-12` 只 import tokens/themes/base/table，**不要去改它**）

### 10.2 容器与几何（原生权威值 + web 地基的刻意偏差）

**原生 `.plaza-frame` 几何**（`events-plaza.css`）：

| 断点 | `.plaza-frame` | 子节点（非 hero） | framed hero |
| --- | --- | --- | --- |
| 基础 | `max-width:1280;margin:auto;padding:0 36px 40px;min-height:100%;display:grid;align-content:start;gap:24`（`:16`） | 随 frame | `width:100%;margin:0;padding:0`（`:345-347`） |
| ≤640 | `padding:0 16px 24px;gap:16`（`:169`） | 随 frame | 同基础 |
| ≥1200 | `max-width:none;padding-inline:40px;gap:22`（`:233-237`） | `width:100%;max-width:1360;margin-inline:auto`（`:238-244`） | `max-width:1360;margin-inline:auto`（`:385`） |
| ≥1700 | 同上 | `max-width:1600`（`:267-269`） | `max-width:1600`（`:389`） |

- 基础规则特异性 `.portal :is(.events-page,.outreach-page,…) .plaza-frame`（0,3,0）
  **高于** `portal-discovery.css:131` 的 `.portal .plaza-frame`（0,2,0）与 `:231` 的 ≤760 覆盖
  → 那两条对本页**不生效**，不要照抄 `padding:32px 32px 72px` / `20px 16px 48px`。
- 原生靠「同一 frame + 同一 cap」实现对齐，不是靠 `100vw` 出血
  （`events-plaza.css:225-231` 明确说明 `vw` 在 125% 缩放下会算错，**改用百分比**）。

**web 地基的取舍（events Agent 已定，plaza.css 头注释 `:4-10` 逐字说明）**：
页面根直接用 `.shell-container`（`web/components/shell/shell.css:12-23`：
`max-width:--content-max(1360)`、≥1700 → 1600、`padding-inline:--content-gutter(40)`、≤768 → 16），
hero `width:100%`、**无负 margin**，对齐「by construction」。首页已采用同一 precedent
（`_home/home-view.tsx:48` 根类 `view home-page home-redesign shell-container`）。

→ **本页照此办理**：根类建议 `view plaza-page outreach-page plaza-surface shell-container`，
不再套一层 `.plaza-frame`（plaza.css 里零个 `.plaza-frame` 选择器）。
但 `.plaza-frame` 原本承担的 **grid / gap / 底部 padding** 必须在 `outreach.css` 里补回（§10.9）。

**必须知道的绝对宽度偏差（不要自行"修正"）**：`.shell-container` 是 border-box，
1360 的上限**含 40px 两侧 gutter** → 宽视口内容列 **1280**；原生 ≥1200 是把**子节点**封顶 1360
（frame 本身满幅、gutter 40）→ 内容列 **1360**。同理 <1200 时原生 gutter 36、web 40；
641–768 原生 gutter 36、web 16。这是**整个 web 地基（含壳层头/脚）统一的偏差**，
不是本页可以单独改的：若给本页加负 margin 或改 gutter，就会与 `.phead__inner` / `.pfoot__inner`
（都用 `.shell-container`，`portal-shell.tsx:87`、`portal-footer.tsx:10,37`）错位。
→ 记录在 §13 请求 12，由主代理决定是否全局收敛。

**本页必须守住的不变量**：

- framed hero 与 `.outreach-channels`（以及 `.service-flow`）左右边缘
  在 **2000 / 1440 / 1280 / 900 / 768 / 641 / 390** 七档宽度下误差 **≤1px**
  （测试 `:105,129-132`）。同一容器 + 同一 `width:100%` 即天然成立。
- **页脚紧跟内容**：原生 `events-plaza.css:21`
  `.portal__outlet:has(:is(.materials-page,.outreach-page)) { min-height:0 }`。
  web 的 `.portal__outlet` 有 `min-height:calc(100svh - 76px)`（`shell.css:34`），
  而 `shell.css` **不在本 Agent 的所有权内** → §13 请求 6。
  验收要求 1920×1080 与 1440×900 下「最后一个板块底部 → `.pfoot` 顶部」间距 **24~64px**（测试 `:151-167`）。
- 页面根 `overflow-x:clip`（原生 `events-plaza.css:13`；web 已在 `plaza.css:29`），
  七档宽度均**无横向溢出**（测试 `:146,167`）。

### 10.3 framed chrome 精确值（原生 `events-plaza.css:341-416` ↔ web `plaza.css`）

| 项 | 桌面（>900） | 641–900 | ≤640 | web 已移植 |
| --- | --- | --- | --- | --- |
| grid 列 | `minmax(0,35%) minmax(0,65%)`（`:342`） | `38% / 62%`（`:392`） | `minmax(0,1fr)`（`:400`） | `plaza.css:44,361,384` |
| grid 行 | **`clamp(360px,34vw,520px) 50px`**（`:343`） | **`340px 50px`**（`:392`） | **`auto auto 56px auto`**（`:400`） | `:45,362,385` |
| 外框 | `border:1px solid --plaza-line;border-radius:12px;background:#fff9;min-height:0`（`:344-350`） | 同 | 同 | `:46-53` |
| copy | 列1行1，`padding:24px 34px 100px`，bg `--plaza-paper`（`:353`） | `justify-content:flex-start;padding:24px 20px 108px`（`:393`） | 行1，`padding:19px 18px 17px`（`:401`） | `:56-69,364-367,387-391` |
| copy-footer | 列1行1，`align-self:end`，`padding:0 34px 28px`，`z-index:2`（`:356`） | `padding:0 20px 24px`（`:394`） | **行4**，`padding:15px 18px 18px`（`:414`） | `:71-80,368-370,447-451` |
| art | 列2行1（`:368`） | 同 | **行2**，`aspect-ratio:3/2`（`:406`），img `object-fit:contain`（`:407`） | `:155-173,408-417` |
| caption-bar | `grid-column:1/-1;grid-row:2;z-index:3`，flex space-between，gap 16，`padding:0 12px 0 20px`，`border-top:1px --plaza-line`，`background:#fffdf9`（`:371-374`） | 同 | 列1**行3**，`height:56px;padding:0 7px 0 12px;gap:6`（`:408`） | `:238-250,418-424` |
| eyebrow | 11px，`margin-bottom:9px`（`:359`） | 同 | 10px，`margin-bottom:8px`（`:402`） | `:86-91,392-395` |
| h1 | `clamp(32px,3vw,44px)`，`line-height:1.24`，`letter-spacing:0`（`:360`），`font-weight:750`（`:194` 覆盖 `:36` 的 800） | `clamp(24px,3.6vw,28px)`（`:395`） | `29px / 1.25`（`:403`） | `:93-103,371-373,396-399` |
| motto | 17px，`margin:5px 0 10px`（`:361`）；**生效 `letter-spacing:.16em`、`font-weight:600`、`line-height:1.5`**（`:195` 覆盖 `:37` 的 `.2em`） | 同 | 15px，`margin:5px 0 0`（`:404`） | `:105-111,400-403`（**letter-spacing 写成 .2em，见 §13 请求 12**） |
| description | 14px / 1.65，`margin-bottom:14px`（`:362`） | 13px（`:396`） | 13px，`margin:0 0 12px`（`:405`） | `:113-119,374-376,404-407` |
| arrow | 34×34，`min-height:34`，radius 7，透明底，`color:#5e5148`；hover `#f8eae7` + `--plaza-red`（`:378-379`） | 同 | **40×44**，`min-height:44`（`:410`） | `:275-294,429-433` |
| arrow glyph | `.ico` **15px**（`components.css:217-229`，framed 未覆盖） | 同 | 同 | `:296-299` 写成 **18px**（偏差，§13 请求 12） |
| counter | `min-width:64`，居中，`font:12px/1 Georgia,serif`，`color:#594d45`，tabular-nums，nowrap（`:380`） | 同 | `min-width:51`，11px（`:411`） | `:301-308,434-437` |
| divider | `1×16`，`margin:0 6px`，`#ddd1c6`（`:381`） | 同 | `margin:0 2px`（`:412`） | `:310-315,438-440` |
| pause | `min-height:34`，`padding:6px 8px`，radius 7，透明底，`color:#6b5c53`，11px；hover 同 arrow（`:382-383`） | 同 | `min-width:44;min-height:44;padding:6px;font-size:10px`（`:413`） | `:317-332,441-446` |
| controls | `position:static`，flex，gap **3**，`flex-shrink:0`（`:377`） | 同 | 同 | `:267-273` |
| caption | flex，`min-width:0`，`margin:0`，12px，`#62574f`（`:375`） | 同 | `max-width:46%`，10px（`:409`） | `:252-265,425-428` |
| actions | flex，gap 16，wrap（`:363`）；btn `padding:9px 16px;font-size:13px;radius:9px`（`:364`）；`.ico` 16px（`:365`） | gap 10（`:397`） | gap 14（`:415`） | `:121-138,377-379,452-454` |
| missing | 左下 16/16，`padding:6px 10px`，radius 8，`rgba(23,18,14,.62)`，白字 13px/1.4（`:57`） | 同 | 同 | `:175-187` |
| placeholder | 暖纸径向渐变 + 水印（`:59-71`），徽标 CSS 92×92 圆形 | 同 | 顶部对齐、徽标 50×50、标题 20px | `:189-236,455-466` |
| `__art::after` / 光场层 | framed 下 `background:none`（`:369`）/ `display:none`（`:370`） | 同 | 同 | **两者都不生成**（`plaza.css:11-12`） |

> 底栏 **50px / 56px** 与 web 现有 `--hero-bar: 52px`（`web/app/styles/tokens.css:278`，首页用）**不一致**。
> 该令牌注释已写明「home 与 plazas 的行高各自内容驱动，强行等高会裁切其中一个」（`:275-277`）。
> plaza.css 已把 50/56 **硬编码**在 `:45,362,385,421`，没有新增令牌 → **不要改 `--hero-bar`、也不要在 outreach.css 里重写行高**；
> 是否收敛成 `--plaza-bar` 令牌见 §13 请求 5。

其他几何不变量（测试 `:37-52,134-145`）：
`caption-bar.top >= art.bottom - 1`；`prev.left >= art.left`；`next.right <= art.right`；
controls 完全落在 caption-bar 内；>900 时 art 高度 = `min(520, max(360, width*0.34))` ±1px；
≤640 时 art 宽高比 = **1.5 ±0.02**；`h1.bottom <= copy-footer.top + 1`。

### 10.4 链接契约（`NOTES.md` §9）

`MIGRATED_ROUTES` 目前只有 `['/']`（`web/lib/navigation.ts:39`），`isMigrated` 忽略 query/hash（`:42-45`）。
本页 5 个 href **全部未迁移**：`/submit`、`/photos`、`/tasks`、`/showcase`、`/me?view=records`
→ 一律 `ShellLink`（整卡）/ `ButtonLink`（两个 hero action，`button.tsx:135-146` 自动降级为整页 `<a href>`）。
**禁止 `<Link href="/submit">`、禁止 `router.push(...)`**（会在 Next 侧 404）。
`MIGRATED_ROUTES` 由主代理在验收通过后登记，本 Agent 不改。

### 10.5 主题、调色板与字体角色

原生 `events-plaza.css:3-7` 在 `.outreach-page`（与其他广场）上声明 plaza 专用令牌：
`--plaza-paper:#fcf9f5`、`--plaza-red:#b50b30`、`--plaza-deep:#920825`、`--plaza-ink:#10243b`、
`--plaza-muted:#657082`、`--plaza-line:#eee6df`、`--plaza-sans:var(--font-role-ui)`、`--plaza-serif:var(--font-role-editorial)`。
`:10-14` 再声明 `color:--plaza-ink`、`background:--plaza-paper`、
**`--accent:var(--plaza-red)`、`--accent-soft:#fbedeb`**、`overflow-x:clip`。
（`:184` 的 `html[data-events-typography]` 重映射对 outreach 是**同值重复声明**，
该属性只由 `events-fonts.js:13` 设置、`pages/events.js:242` 清除，与本页无关。）

**web 侧这套令牌已落地**：`plaza.css:14-30` 的 `.plaza-surface` 逐字对应上面两段
（含 `--accent` / `--accent-soft` / `overflow-x:clip`）→ **不要在 outreach.css 里重抄色值**，
页面根加 `plaza-surface` 即可。（原 §13 请求 4「web 无 `--plaza-*` 令牌」已由此解决。）

- 这套 plaza 调色板**与主题无关**：dawn / sail / garden / iris / amber 五主题下
  主视觉与页面底色都是同一张暖纸 + 红十字红。
- 但**卡片与流程条仍跟随主题**：它们用 `--surface` / `--border` / `--bg-sunken` / `--text-primary` /
  `--text-secondary`（`portal-discovery.css:159,170,172,174`），这些由 `themes.css` 驱动；
  `--accent` 被本页覆盖成 plaza 红，所以图标底色 / 步骤色 / `前往` 文字在五主题下都是 plaza 红。
- **字体角色（已核，别照 CSS 选择器猜）**：
  - 标题（`h1..h6` / `.t-h2` / `.t-h3` / `.plaza-hero h1`）→ `--plaza-serif`、`letter-spacing:0`、`text-wrap:balance`
    （`events-plaza.css:185`）。web `.t-h2/.t-h3` 已用 `--font-role-editorial`（`tokens.css:553,559`），等价。
  - **`.t-caption` / `small` / `figcaption` → `--font-role-annotation`（楷体栈）**
    （`events-plaza.css:186` + 原生 `base.css:333`）。web 的 `.t-caption` 用的是 `--font-role-ui`
    （`tokens.css:581-586`）→ `outreach.css` 需为 `.outreach-page .t-caption` 恢复
    `font-family:var(--font-role-annotation)`（该令牌 web 已有，`tokens.css:203`）。
    这会影响**板块头 caption 与四张卡的 detail 行**。
  - **hero 的 eyebrow 与 caption 不是楷体**：`:186` 列的是死选择器 `.plaza-hero__eyebrow`，
    真实类名 `.events-hero__eyebrow` 只在 `:196` 设 `font-weight:400`，
    `.events-hero__caption` 只在 `:375` 设字号/颜色 → 两者都继承页面根的
    `font-family:var(--plaza-sans)`（`:6`）= `--font-role-ui`。
    hero description 显式 `--plaza-sans`（`:197`），motto 显式 `--plaza-serif`（`:195`）。
  - counter 是显式 `font:12px/1 Georgia,serif`（`:380`），不走角色令牌。
  - 字号阶梯两端一致（`--fs-h2/h3/secondary/caption` 逐字相同）；卡片标题另有 22px / ≤480 20px 覆盖（§5.1）。

### 10.6 动效

- 交叉淡入 420ms（`--dur-crossfade`，web `tokens.css:291`）；减少动效 → 1ms（`:516`）+ JS 瞬时换帧（`plaza-hero.js:81`）
- 卡片 hover 过渡 180ms；减少动效 → `transition:none`（`portal-discovery.css:263-265`）
- `prefers-reduced-motion: reduce` 时**自动播放必须停**（`plaza-hero.js:32,136`），
  且原生监听的是 `matchMedia` 对象本身（`:32`）——React 侧用 `useReducedMotion()` 订阅变化并在卸载时清理
- 入场动画由壳层/路由过渡负责，本页不自造 stagger；`NOTES.md` §6 的降级已在 `globals`/`tokens` 双重生效

### 10.7 遥测（闭合白名单）

phase 只能取 `packages/shared/src/telemetry.js:22-33` 的白名单
（`api navigation session module render paint resource binary upload image`）。
本页：`timeBrowserPhase('/outreach','render',…)` 与 `'paint'`（`web/lib/telemetry.ts:73`）。
**没有 `api` phase**（§2）；`session` 与 `observePageResources()` 已由壳层做
（`portal-shell.tsx:36,40`），**不要重复注册**。原生对应点：`main.js:290`（paint）、`:375`（资源）。

### 10.8 可达性清单

- `section[aria-label="宣传广场精选"][aria-roledescription="轮播"]`；`section[aria-label="选择板块"]`；
  `section[aria-label="流程"]`
- 控件全部 `type="button"`，aria-label 逐字 `上一张` / `下一张`，pause 用可见文案 `暂停轮播` / `播放轮播`
- counter `aria-label="第 N 张，共 M 张"`；caption 的 `title` 与文本同步（长 alt 可悬停读全）
- 播报区 `span.sr-only[role=status][aria-live=polite]`，只手动切换时写
- `missing` 也是 `role=status`（`plaza-hero.js:58`）
- 装饰层全部 `aria-hidden`：divider、step、所有 `icon()` 输出（若保留光场层，它也 `aria-hidden`）
- 键盘：Tab 顺序 = 壳层 → hero（prev → counter(非焦点) → next → pause）→ 两个 action → 四张卡 → 流程条（无焦点元素）；
  hero 内 `ArrowLeft`/`ArrowRight` 换帧并 `preventDefault()`；**焦点进入 hero 即停播**
- 触摸目标：≤640 时 arrow `40×44`、pause `min 44×44`（`events-plaza.css:410,413`）
- 路由切换后原生把焦点移到 `#main`（`main.js:296-300`，`tabindex=-1` + `focus({preventScroll:true})`）
  并滚到顶（`:303-305`）；web 侧 `main#main[role=main]` 已由壳层提供（`portal-shell.tsx:127`），
  页面不要自建 main / 跳过链接
- 标题层级严格按 §3.5（1 / 4 / 4），**全页唯一 h1**

### 10.9 `outreach.css` 必须自己补的规则（plaza.css 未覆盖）

plaza.css 只有 `.plaza-surface` + framed hero + crossfade。以下**全部**要由 `outreach.css` 承担：

1. 页面根布局：`display:grid;align-content:start;gap:24px;padding-bottom:40px`
   （≥1200 `gap:22px`；≤640 `gap:16px;padding-bottom:24px`）——原生 `.plaza-frame`（`events-plaza.css:16,169,233-237`）。
   `min-height:100%` 由 outlet 豁免替代（§13 请求 6），不要自己写死高度。
2. `.plaza-section`（`min-width:0;grid;gap:18px`）、`.plaza-section__head`（flex baseline space-between wrap，gap `8px 24px`，`p{margin:0}`）
   —— `portal-discovery.css:155-157` + `events-plaza.css:261`。
3. `.outreach-channels` / `.outreach-channel` / `__icon` / `__body` / `__action` 全套 + hover + focus + reduced-motion
   —— `portal-discovery.css:158-169,217-223,263-265`，断点 `:241-242,255-258`，
   桌面覆盖 `events-plaza.css:279-286,307`（**注意 ≥1500 的 padding/gap 被 `:307` 覆盖成 22/14**）。
4. `.service-flow` / `__item` / `__step` / `__item p` —— `portal-discovery.css:170-172,174`，≤760 `:242`。
   **不要移植死规则 `:173`。**
5. `.ico--lg { width:18px;height:18px }`（`components.css:217-229`；`shell.css:40-41` 只有 `.ico`/`.ico--sm`）。
6. `.outreach-page .t-caption { font-family:var(--font-role-annotation) }`（§10.5）。
7. hero action `min-height:44px`（`portal-discovery.css:179`）。
8. **不要**重声明：plaza 调色板、framed chrome 任何一项、crossfade、`object-fit`、`--hero-bar`、focus-visible 粗细。

## 11. 验收清单（Agent 自检 + 主代理复核）

- [ ] `npm run check:web` 绿（tsc + eslint --max-warnings=0 + next build + standalone 契约）
      —— **由主代理在串行窗口运行**：本 Agent 不得自行跑 `check:web` / `next build` / dev server（共享 `.next`）
- [ ] 1440 / 768 / 390 / 320 四档：**0 应用代码控制台错误、0 应用代码 CSP 违规**、
      **唯一 h1**（h2=4、h3=4）、无横向溢出。dev 下 `next-devtools` chunk 的 `style-src-elem` 违规是
      框架 dev-only 噪声，按 `NOTES.md` §10 的来源口径排除（排除前须确认生产产物零命中）
- [ ] 文案逐字核对 §3.1–3.4：eyebrow / h1 / motto / description（**含 `\n` 两行**）/ 两个 action /
      板块头 h2+caption / 四卡 title+description+detail+`前往` / 三步 `1. 2. 3.` 标题与描述 / `aria-label="流程"`
- [ ] `metadata.title = '宣传广场'` → 浏览器标题 `宣传广场 · 南京大学红十字会`
- [ ] 逐条复刻契约测试 `tests/browser/plaza-hero-unity.spec.mjs` 中 `/outreach` 的断言
      （**该套件跑原生预览，不会自动验证 Next 页面**，需人工或另建等价检查）：
      framed 类名、h1 可见、按钮名精确 `下一张`/`暂停轮播`、dots **0**、`.plaza-intro` **0**、
      counter `01 / 03`、caption-text === 首图 alt、点下一张 → `02 / 03` + 恰好 1 个 `img[data-hero-entering]` +
      含 `第 2 张` 的 `role=status`，过渡后 img 数回到 **1**
- [ ] art img `object-fit`：>640 `cover` / ≤640 `contain`（**入场帧同样 contain**）；`object-position` 恒 `50% 50%`；
      art `::after` 的 backgroundImage 与 boxShadow 均 `none`（不生成伪元素亦满足）；
      `.page-art` 不存在或 display ≠ `block`；光场层按 §4.2 裁定处理
- [ ] 七档宽度（2000/1440/1280/900/768/641/390）hero 左右边缘与 `.outreach-channels`、`.service-flow` 误差 ≤1px；
      `h1.bottom <= copy-footer.top+1`；>900 art 高 = `min(520,max(360,w*0.34))`±1；
      ≤640 art 宽高比 1.5±0.02；caption-bar 在 art 之下；controls 在 bar 内；无横向溢出
- [ ] 1920×1080 与 1440×900：最后板块底部到 `.pfoot` 顶部间距 **24~64px**（需 §13 请求 6 落地）
- [ ] 播放语义：6500ms 自动前进；hover / 焦点进入 / 切后台 / `prefers-reduced-motion` **停播**；
      pause 文案切换；ArrowLeft/Right 换帧 + `preventDefault` + 换帧后停播（§9.3）；循环首尾相接
- [ ] 影像：`referrerpolicy="no-referrer"` 恒在；srcset 4 档 + sizes 逐字等于 **`framedHeroSizes`**
      （从 `@njuredcross/shared/image-source` import，不是手抄）；
      首帧 `eager/high`、其余 `lazy/low`、预取帧 `eager/low`；width/height = 5250×3500 / 6000×3996 / 12800×9600
- [ ] 两级回退：优化变体 404 → 移除 srcset/sizes、`src=/assets/plaza/outreach-N.webp`、`data-fallback=pending`；
      再失败 → `failed`；`imageReady` 4000ms 超时、`pending` 不算失败、**不 `await decode()`**
- [ ] 影像全 404 时**主视觉与三个板块都仍在**：异步失败显示 `这张影像暂未加载` 且保留当前帧；
      无 image 时占位显示 `校园里的每一份善意` + `活动影像 · 客照待传`（Owner 红线）
- [ ] **卸载清理**（§9.1 修复项）：离开 `/outreach` 后无残留 `setInterval` / fade `setTimeout` /
      `visibilitychange` 监听 / 预取 Map；反复进出 5 次不累积；卸载后异步回调 no-op
- [ ] 链接：5 个 href 全部渲染为整页 `<a>`（未迁移），无 `<Link>` / `router.push`；
      未登录点「我的投稿」最终落到 `/login?next=%2Fme%3Fview%3Drecords`；本页不预先隐藏该按钮
- [ ] 登录 / 未登录两种状态下**页面内容完全一致**（差异只在壳层）
- [ ] 五主题（dawn/sail/garden/iris/amber）切换：主视觉暖纸 + plaza 红恒定，
      卡片 / 流程条底色与文字跟随主题且对比度达标；`.t-caption` 用楷体角色，hero eyebrow/caption 用 UI 角色
- [ ] 图标：`edit / camera / sparkle / megaphone / plus / file / check / inbox / arrowRight / chevronLeft / chevronRight`
      全部有正确 lucide 映射，**无 `ArrowRight` 静默回落**；卡片 glyph 18px、hero action 16px、流程步骤 13px
- [ ] 网格断点：≥1500 四列（卡片单列布局、padding 22 / gap 14）、1200–1499 两列（padding 22 / gap 14）、
      ≤760 一列、≤480 图标 40px / 标题 20px / `前往` 行跨满；流程条 ≤760 一列
- [ ] hover / focus-visible / reduced-motion 三态与 §5.2 一致（focus 粗细按共享 plaza.css 的 3px，不单独改回）
- [ ] `outreach.css` 与 `plaza.css` **无重复声明**（§10.9 第 8 条），且 plaza.css 未被本 Agent 编辑
- [ ] 遥测只出现 `render` / `paint`（+ 壳层的 `session` / `resource`），**无本页 `api` phase**；
      失败 / 超时路径不产生未脱敏日志

## 12. 附录：四个下游路由（**独立迁移单元，本文件不规定其行为**）

| href | 原生模块 | 行数 | 备注 |
| --- | --- | --- | --- |
| `/submit` | `public/app/portal/pages/submit.js` | 982 | 页内顶部标签切换「文字投稿 / 文创设计」（`outreach.js:9`），无 guard（`main.js:164`） |
| `/photos` | `public/app/portal/pages/photos.js` | 865 | 中心/活动归档、压缩包整包、留用标记、精选送审，无 guard（`main.js:165`） |
| `/tasks` | `public/app/portal/pages/task-claim.js` | 206 | 任务发布 / 心愿清单 / 星级匹配，无 guard（`main.js:166`） |
| `/showcase` | `public/app/portal/pages/showcase.js` | 31 | 渲染委托 `public/app/portal/pages/showcase-board.js`（176 行），无 guard（`main.js:167`） |
| `/me?view=records` | `public/app/portal/pages/me.js` | 8 | **有 guard**（`main.js:175` + `129-133`） |

`pages/showcase.js:4` 的「宣传广场已内嵌同一内容流」注释已过期（§9.5）。
这五个路由的迁移顺序、数据端点与表单/上传语义由各自单元负责，**不要在本页提前实现或预取它们的数据**。

## 13. 需要主代理处理的地基请求（本 Agent 不实施）

1. **转发 `plaza-slides`（仍缺）**：新增 `@njuredcross/shared/plaza-slides` subpath（纯数据、零依赖，
   与 `home-content` 同类）。四个广场 + console 共用，是语义单源（`NOTES.md` §4）。
   在落地前，本页需要的三张 image 路径与 alt 以 §4.4 为逐字契约；
   **是否允许临时路由内数据模块、以及何时收敛，请主代理裁决**（不要自行改 `packages/shared`）。
2. ~~转发广场 sizes 常量~~ **已解决**：原生已把常量提到 `image-source.js:8` 的 `framedHeroSizes`
   并由 `plaza-hero.js:3,65` 使用；`packages/shared/src/image-source.js:12` 已转发
   （连同 `types/image-source.d.ts`）。本页直接 import，**不要手抄**。
   `HERO_SIZES`（`plaza-hero.js:13`）与 `BANNER_SIZES`（`:15`）仍是模块私有，但**本页不需要**。
3. **补 `SHELL_ICONS` 映射（部分解决）**：`chevronLeft` / `chevronRight` 已落地
   （`web/components/shell/icons.ts:42-43`）。本页仍缺 **`edit`、`camera`、`sparkle`、`plus`、`file`、`check`、`inbox`**
   （`megaphone`、`arrowRight` 已有）。未知名会静默回落 `ArrowRight`（`:48-50`），
   不补就等于交付三个错误卡片图标 + 两个错误 action 图标。
   建议同时把回落改成显式可见的开发期告警（属主代理决策）。
4. ~~新增 `--plaza-*` 令牌~~ **已由共享样式表解决**：`web/app/styles/plaza.css:14-30` 的 `.plaza-surface`
   已含全部 6 个色值 + sans/serif 角色 + `--accent`/`--accent-soft`/`overflow-x:clip`。
   本页只需给根节点加 `plaza-surface`。**遗留决策**：这些值目前硬编码在 plaza.css 而非 `tokens.css`，
   是否上收为全局令牌由主代理定（不影响本页落地）。
5. **底栏高度令牌（部分解决）**：plaza.css 已把广场 **50px / ≤640 56px** 硬编码在 `:45,362,385,421`，
   与首页 `--hero-bar:52px`（`tokens.css:278`）并存且互不影响。
   请主代理决定是否收敛成 `--plaza-bar` / `--plaza-bar-compact` 令牌。
   **不要改 `--hero-bar`**（会裁切首页封面带），也不要在 outreach.css 里重写行高。
6. **`.portal__outlet` 短页放行（仍缺，阻塞验收）**：把原生 `events-plaza.css:21`
   `.portal__outlet:has(:is(.materials-page,.outreach-page)){min-height:0}` 等价规则加进
   `web/components/shell/shell.css`（现值 `min-height:calc(100svh - 76px)`，`:34`），
   否则 §11 的「页脚间距 24~64px」不可能通过。`shell.css` 不在本 Agent 所有权内。
   （`web/MATERIALS_SPEC.md:1082` 也提了同一条，请合并处理，注意选择器要同时覆盖两个页面。）
7. **`PORTAL_PREFETCH['/outreach']` 的遗留投影**：`web/lib/navigation.ts:100` 与原生 `shell.js:30`
   都还挂着 `/api/public/showcase`，而本页零请求（§2）。登记 `MIGRATED_ROUTES` 后它会真的开始发请求。
   请主代理决定「保持两端逐字一致」还是「两端同时删除」——**不要只改一端**。
8. **广场版 framed 主视觉的归属与落地顺序（有冲突，需裁定）**：
   `web/MATERIALS_SPEC.md:34,45,303` 已把新文件 `web/components/portal/plaza-hero.tsx` 划给 materials Agent；
   本文件 §4 是同一原生组件（`plaza-hero.js`）的宣传广场侧契约，两者必须一致。
   `web/app/(portal)/_home/home-banner.tsx`（271 行，home Agent）是**首页专用**端口，
   与广场语义有 §4.9 的 10 处冲突，**不能直接复用**；`managed-image.tsx` 则可直接只读复用。
   请指派 `plaza-hero.tsx` 的作者与顺序（避免两个 Agent 同时写 `web/components/portal/**`），
   并明确本 Agent 是否获准新建/修改该文件；在裁定前本页只落地 `_outreach/**` 与 `outreach.css`。
9. **首屏 session 白名单**：原生 `/outreach` 不在 `publicFirstPaint`（`main.js:231`），
   渲染前要等 `ensureSession()`。web 侧是否需要等价取舍（还是让页面直接渲染、session 交给壳层）
   请主代理明确；本文件按「页面内容不依赖 session」规定（§8.2）。
10. **光场层 / `__art::after` 的 DOM 裁定**：原生渲染后隐藏（`plaza-hero.js:176`、`events-plaza.css:369-370`），
    契约测试在**原生**上要求节点存在（`plaza-hero-unity.spec.mjs:63-73`）；
    共享 `plaza.css:11-12` 与 `MATERIALS_SPEC.md:327` 都裁定 web 侧省略。
    本文件按「省略」给指引（§4.2）。若主代理要求四广场与首页共用一份**动画**光场，
    请把组件与样式从 `web/app/(portal)/_home/light-field.tsx` + `home.css:429-470` 提升到
    `web/components/portal/light-field.tsx` + 共享样式表，并同步 `HOME_SPEC.md` 的所有权条目。
11. **`ManagedImage` 的剩余小缺口**：`className` / `cssVars` 已补齐（props `:24,26`，CSSOM `:77-80`），
    仍缺「清单无条目时的 1920×1280 intrinsic 兜底」（`:90-91` vs 原生 `plaza-hero.js:68`）。
    本页三张图都有清单条目，**当前不阻塞**；若其他广场/物资页需要，请主代理统一决定（home Agent 所有）。
12. **共享 plaza.css 的 4 处偏差 + 容器宽度偏差（请裁定，不要本页单独改）**：
    - focus-visible：`plaza.css:32-35` 是 **3px** `--plaza-red`；原生 outreach 是 **2px** `--accent`
      （`portal-discovery.css:217`；3px 那条 `events-plaza.css:24` 只属 `.events-page`）。
    - arrow glyph：`plaza.css:296-299` 是 **18px**；原生 framed 未覆盖 `.ico`，实际 **15px**（`components.css:217-229`）。
    - motto：`plaza.css:105-111` 用 `letter-spacing:.2em` 且未设 weight/line-height；
      原生生效值是 `:195` 的 **.16em / 600 / 1.5**（覆盖 `:37`）。
    - 光场层与 `__art::after` 省略（见请求 10）。
    - 容器：`.shell-container` 是 border-box 1360/1600 **含 gutter**，宽视口内容列 1280；
      原生 ≥1200 内容列 1360、<1200 gutter 36（web 40）、641–768 gutter 36（web 16）。
      这是壳层 + 首页 + 广场共同的地基偏差（§10.2），**本页不单独修正**，请主代理决定是否全局收敛。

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
