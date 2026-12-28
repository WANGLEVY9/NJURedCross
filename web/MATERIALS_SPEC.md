# 物资广场（`/materials`）迁移行为规格 — materials-page Agent 必读

本文件是**权威行为契约**，逐条来自原生实现（行号已核）。迁移要复刻**语义**，
不是只复刻外观；视觉语言沿用 Owner 已验收的 framed 主视觉，不得回退到旧版式。

先读 `web/NOTES.md`（CSP / 冻结契约 / 壳层 / 链接契约）与 `web/HOME_SPEC.md`
（framed chrome 与托管影像的共用口径），再读本文件。

> **范围更正（务必先读）**：任务书把 `public/app/portal/pages/materials.js`（246 行）
> 当作 `/materials` 的实现，**这是错的**。权威路由表 `public/app/main.js:80` 是
> `const materialsPortal = () => import('./portal/pages/materials-preview.js');`，
> `main.js:147` 是 `{ path: '/materials', handler: portalPage(materialsPortal) }`。
> 线上 `/materials` 渲染的是 **`portal/pages/materials-preview.js`（45 行的入口枢纽页）**：
> 一个 framed 主视觉 + 一行四张服务卡，**没有任何表单、没有任何数据请求**。
> 246 行的 `pages/materials.js` 是**孤儿死代码**：全仓检索 `materials.js|materials-preview.js`
> 的 import，只有 `main.js:80/81` 引入两个 `materials-preview.js`，以及
> `console/shell.js:51` 预热 `console/pages/materials.js`；没有任何模块引入
> `portal/pages/materials.js`。两个 Playwright 用例独立断言枢纽页的 h1：
> `tests/browser/materials-production-borrow.spec.mjs:37`、
> `tests/browser/materials-integration-boundary.spec.mjs:44`
> （`getByRole('heading', { name: '每一件物资，都服务一场公益' })`）。
> 本文件规格化**线上枢纽页**；孤儿表单完整记录在**附录 B**，由主代理决定删除或复活。
>
> 同理，任务书提到的「六处未挂守卫的 `openDrawer`」与「materials ↔ materials-preview
> 分叉」**全部在管理端**，与 `/materials` 无关，见**附录 C**。

---

## 0. 文件所有权

**只写**：
- `web/app/(portal)/materials/page.tsx`（新路由）
- `web/app/(portal)/materials/_materials/**`（页面私有组件）
- `web/components/portal/plaza-hero.tsx`（**新文件**，四个广场共用的 framed 主视觉；
  撰写时 `web/components/portal/` 下只有首页的 `home-banner.tsx`，尚无广场组件）
- `web/app/styles/materials.css`（**只放物资页自己的东西**：`.plaza-frame` 等价的 1280/36 外框、
  `.plaza-section`、`.square-grid` / `.square-card` 的最终几何与字体、焦点环宽度修正；
  `page.tsx` 里 `import '../../styles/plaza.css'` + `import '../../styles/materials.css'`，
  顺序不能反，理由见 §6.5）

**已存在的共享广场样式表（只读复用，不要改）**：`web/app/styles/plaza.css`（467 行，活动 Agent 本次会话新建，
**尚未接进 `web/app/globals.css`（它只 import tokens/themes/base/table，见 `globals.css:9-12`），
也还没有任何组件 import 它**）。它提供：

| 内容 | 行 | 物资页怎么用 |
| --- | --- | --- |
| `.plaza-surface`：六个 plaza 令牌 + `--plaza-sans/--plaza-serif` + `font-family/color/background` + `--accent/--accent-soft` + `overflow-x:clip` | 14-30 | 页面根**同时**带 `plaza-surface` 与 `materials-page plaza-page view`；**不要在 `materials.css` 重复声明这些令牌** |
| `.plaza-surface :is(button,a):focus-visible` → `outline:3px solid var(--plaza-red); offset 4px` | 32-35 | **与原生不符**：原生那条 3px 只作用于 `.events-page`（`events-plaza.css:24`），物资/宣传走 `portal-discovery.css:217` 的 **2px `--accent`**（特异性 0,3,0 > 0,2,1）。物资页要在自己的 CSS 里恢复 2px（§7.1、§9），或交回主代理统一决策 |
| `.events-hero--framed` 全套 chrome（栅格、文案区、底栏、控件、占位、失败条） | 39-332 | 直接用，**不要重复移植** |
| 交叉淡入 `[data-plaza-hero] img[data-hero-entering]` + reduced 降级 | 336-357 | 帧容器必须带 `data-plaza-hero`，进帧带 `data-hero-entering` / `is-visible` |
| 641–900 与 ≤640 断点 | 359-467 | 直接用；≤640 的 `object-fit:contain` 在 415-417（**顺序敏感**，§6.5） |

它自称移植自 `events-plaza.css:3-14` 与 `:341-416`（`plaza.css:1-2`），并记录了两处**有意偏离**（`plaza.css:4-12`）：
① hero `width:100%`、无负 margin，**前提是页面根已经是 `.shell-container`（1360/1600 上限、40px  gutter）**；
② 省略了 `__art::after` 羽化层与光场层（原生 framed 下本来就是 `background:none` / `display:none`，视觉等价）。
**物资页不能照抄前提①**：原生 `.plaza-frame` 是 `max-width:1280px; padding:0 36px 40px`（`events-plaza.css:16`），
≥1200 才变成 `padding-inline:40px` + 子元素 1360 上限（232-263），≥1700 是 1600（266-277）。
→ 物资页**不要**用 `.shell-container` 当外框（首页 `home-view.tsx:48` 用了，那是首页的口径），
要自己实现 §7.2 的 1280/36 外框；hero 与卡片区块都放进这个外框，`width:100%` 的共享 hero 规则才成立。
需要改 `plaza.css` 本身（补物资令牌、接进 `globals.css`、统一焦点环）→ **交回主代理**，不要自行编辑。

**不要改**：`web/components/shell/**`、`web/components/ui/**`、`web/lib/**`、
`web/app/styles/{tokens,themes,base,table}.css`、`web/app/(portal)/layout.tsx`、
`web/proxy.ts`、`web/next.config.ts`、`packages/shared/**`、原生 `public/**`、根 `scripts/**`。

**首页 Agent 的文件只读复用，不得编辑**（`web/HOME_SPEC.md:10-11` 归它所有）：
`web/app/(portal)/_home/home-banner.tsx`、`web/components/media/{managed-image,home-photo}.tsx`、
`web/app/(portal)/_home/**`、`web/app/styles/home.css`。
`web/components/portal/` 是共享目录但**按文件划分所有权**：新建 `plaza-hero.tsx`，
不要动 `home-banner.tsx`。若认为两者应当合并 → 交回主代理串行决策。

**可以直接 import 的现成件**（只读）：

| import | 拿到 | 出处 |
| --- | --- | --- |
| `@njuredcross/shared/media-manifest` | `MEDIA` | `packages/shared/src/media-manifest.js:10`（转发原生 `media-manifest.js`） |
| `@njuredcross/shared/image-source` | `heroSizes / framedHeroSizes / photoSizes / mediaFor` | `packages/shared/src/image-source.js:12`（**本次会话已增补 `framedHeroSizes`**） |
| `@/components/media/managed-image` | `ManagedImage / imageReady / mayPrefetch` | `web/components/media/managed-image.tsx:32,113,140` |
| `@/lib/motion` | `useReducedMotion / DUR / EASE` | `web/lib/motion.ts:38,15,24` |
| `@/lib/telemetry` | `timeBrowserPhase / observePageResources` | `web/lib/telemetry.ts:73,90` |
| `@/components/shell/shell-link`、`@/components/ui/button` | `ShellLink / ButtonLink` | `web/components/shell/shell-link.tsx`、`web/components/ui/button.tsx:125-146` |

**按 subpath import，不要走 barrel**（barrel 只含 `activity-stage / telemetry / themes / status-tone`，
理由见 `NOTES.md` §4）。`packages/shared/package.json:11-72` 是当前全部导出映射。

**不要复制语义常量**：`MATERIALS_SLIDES`（含三张 alt 逐字文案）**仍没有转发**
（`packages/shared/src/` 无 `plaza-slides.js`）→ 见**附录 D 的请求清单**，交回主代理加转发；
在转发落地前不要把 alt 文案抄进页面。
`framedHeroSizes` **已经转发**（`packages/shared/src/image-source.js:12` → `public/app/portal/image-source.js:8`），
直接 import，不要抄 sizes 字符串。

`ManagedImage` 的 props（`managed-image.tsx:17-30`，**本次会话期间已扩展**）现在**有**
`className`（24）、`cssVars`（26，挂载后经 `setCssVars` 走 CSSOM，83-85）、
`onFailure` / `onFallback` / `onLoad`（27-29）：
- 图片定位仍靠 CSS 的 `.events-hero--framed .events-hero__art > img` 选择器
  （共享 `web/app/styles/plaza.css:165-173`，≤640 的 `contain` 在 `:415-417`），不要改组件；
  **注意类名是 `events-hero__art`，不是 `plaza-hero__art`**（`plaza-hero` 只是 section 上的附加类，
  `plaza-hero.js:29-30` 的 `base='events-hero'` 决定所有子元素类名）；
- **`onFailure` / `onFallback` 正好用来补首帧失败提示（缺陷 P3）**，不需要改共享组件；
- 物资广场三张 slide **都没有 `position` 字段**（`plaza-slides.js:39-43`），原生
  `--hero-position` 恒为 `center`（`plaza-hero.js:66`），而 CSS 默认值就是 `center`
  （`public/styles/events-plaza.css:47`、`web/app/styles/plaza.css:171`）
  → **本页不需要传 `cssVars`，也不需要任何 `style={{}}`**。
  将来若 slide 带 `position`，用 `cssVars={{ 'hero-position': … }}`（组件内部走 CSSOM），
  或 `web/lib/use-css-vars.ts` 的 `useCssVars/setCssVars`；**绝不写 SSR `style` 属性**（nonce CSP）。

---

## 1. 证据源（原生，只读；行号已核）

> 原生 CSS 在 **`public/styles/`**，不是 `public/app/styles/`。JS 在 `public/app/`。

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `public/app/main.js` | 394 | **权威路由表**（142-190）、`requirePortalSession`（129-133）、渲染管线（233-308）、会话过期监听（346-364） |
| `public/app/portal/pages/materials-preview.js` | 45 | **线上 `/materials` 页面**：`MODULES`（12-17）、`plazaHero`（22-31）、卡片区块（32-43） |
| `public/app/portal/plaza-hero.js` | 191 | 四广场共用 framed 主视觉：结构、轮播、预取、失败提示、`dispose` |
| `public/app/portal/plaza-slides.js` | 50 | `PLAZA()`（12）、`MATERIALS_SLIDES`（39-43） |
| `public/app/portal/plaza-layout.js` | 25 | `plazaHeader` / `serviceFlow` — **枢纽页都不用**（见附录 B） |
| `public/app/portal/image-source.js` | 62 | `managedImage`（8-34）两级回退、`imageReady`（39-57）、`mayPrefetch`（59-62） |
| `public/app/portal/media-manifest.js` | 167 | `MEDIA`；物资三条在 **131-148** |
| `public/app/portal/auth-gate.js` | 90 | `loginHref`（29-31）、`loginRequiredPanel`（38-58）、`redirectIfAuthError`（86-90） |
| `public/app/portal/shell.js` | 253 | `PORTAL_PREFETCH`（27-34）、`PORTAL_MODULES`（35-40）、`warmPortal`（41-44）、outlet（57） |
| `public/app/portal/navigation.js` | 16 | 导航项（5）、`portalSection`（13） |
| `public/app/portal/page-art.js` | 29 | 场景表**无 `.materials-page`**；主题枚举（23） |
| `public/app/portal/development-access.js` | 10 | `DEVELOPING_PLAZAS = Object.freeze({})` → `/materials` 不受开发门禁 |
| `public/app/core/api.js` | 991 | `publicApi`（674-758）、`request`（205-224）、`timedRead`（179-200）、`prefetchRead`（231-234）、`refreshSession`（353-360） |
| `public/app/core/dom.js` | 256 | `h()` / `icon()`；图标 path：box 181、chevronRight 192、chevronLeft 193、arrowRight 196、plus 199、file 216、inbox 228、door 231 |
| `public/app/ui/primitives.js` | 898 | `button()`（15-89，`href` → `<a class="btn">` 见 83-85）、`runWithLoading`（92-105） |
| `public/app/ui/light-field.js` | 10 | `div.light-field[aria-hidden=true]` + 4 个 spark |
| `public/app/core/router.js` | 224 | `patchQuery`（213-224）、`registerLeaveGuard`、`prefetchRoute` |
| `public/index.html` | 115 | **样式级联顺序 21-49**（见 §7.1） |
| `public/styles/events-plaza.css` | 416 | 广场令牌 3-14、frame 16、outlet 豁免 **21**、基础 hero 32-75、字体 184-198、≥1200 232-263、≥1700 266-277、卡片 279-310、**framed chrome 341-416** |
| `public/styles/portal.css` | 949 | `.square-grid` / `.square-card` 630-643 |
| `public/styles/components.css` | 1669 | `.btn` 10-60、交叉淡入 69-81、首屏几何镜像 95-157、`.ico` 217-230、表格行动作 817-819、`.view` 入场 1586-1589 |
| `public/styles/portal-discovery.css` | 650 | `.plaza-frame` 131、`.plaza-section` 155、`.btn` min-height 179、focus-visible **217** |
| `public/styles/refresh-cards.css` | 111 | **最后一张样式表**，卡片最终外观 7-73、减少动效 105-107、强制颜色 109-111 |
| `public/styles/refinement.css` | 208 | 卡片 53-55、`:where(...)` focus 13-15 |
| `public/styles/experience.css` | 88 | `--reading-leading/--surface-radius` 3-4、卡片 36-41、hover 67、≤480 82-83 |
| `public/styles/cube.css` | 226 | tile 令牌 3-10、卡片 32-40、≤540 113-116 |
| `public/styles/mobile.css` | 56 | ≤960 卡片 40-41 |
| `public/styles/themes.css` | 156 | 五主题 2-19、portal 表面覆盖 38-44、减少动效 117-126 |
| `public/styles/tokens.css` | 318 | 间距/字号/时长 36-100、字体角色 302-313、portal 行高 316-317 |
| `public/app/portal/pages/materials.js` | 246 | **孤儿死代码**（附录 B） |
| `public/app/console/pages/materials.js` | 966 | 管理端（附录 C） |
| `public/app/console/pages/materials-preview.js` | 1303 | 管理端**线上**页（附录 C） |
| `tests/browser/materials-production-borrow.spec.mjs` | 96 | 枢纽页 h1 / 卡片选择器 / 子路由标题断言 |
| `tests/browser/materials-integration-boundary.spec.mjs` | 55 | 枢纽页 h1、`/console/materials` 标题 `物资管理` |

---

## 2. 数据端点

### 2.1 枢纽页自身：**零个页面级请求**

`materials-preview.js:7-10` 只 import `h/icon`、`button`、`plazaHero`、`MATERIALS_SLIDES`；
`materials-preview.js:19` 的 `materialsPage()` **不接收 `context` 参数**，函数体内没有任何
`publicApi` / `request` / `fetch` 调用。四张卡片与三段文案全部是**编译期常量**
（`MODULES` 12-17、`copy` 26、`MATERIALS_SLIDES`）。

→ React 端**不要**为本页新增任何 API 调用、不要加 `AsyncRegion` / 骨架 / 重试。
本页唯一的异步工作是**图片字节**（§6）。

### 2.2 壳层与会话（不是本页职责，但会影响首屏时序）

| 端点 | 触发 | 证据 |
| --- | --- | --- |
| `GET /api/auth/session` | `/materials` **不在** `publicFirstPaint` 白名单 → 渲染前先 `await ensureSession()` | `main.js:231,238-241`；`api.js:353-360` |
| `GET /api/auth/account` | 壳层「报名资料尚未完整」提醒（仅已登录） | `portal/shell.js:49` |
| `GET /api/public/materials/catalog` | **导航悬停/聚焦预热**，且仅已登录时发出 | `portal/shell.js:32,43`；`api.js:231-234`（`if(!getSessionState().authenticated)return;`） |

`/api/public/materials/catalog` 是**历史遗留的预热项**：枢纽页根本不消费它，
真正使用 catalog 的是 `/materials/borrow`（`materials-borrow.js:220`）。
web 侧已镜像同一张表（`web/lib/navigation.ts:102`）与同一道登录门（`web/components/shell/warm.ts`）。
**保持原样**：不要删这张表（地基所有），也不要因此给本页加数据请求。

### 2.3 子路由端点（供主代理排期，本页不调用）

`public/app/core/api.js`：

| 方法 | 行 | 端点 |
| --- | --- | --- |
| `publicApi.materialCatalog()` | 705 | `GET /api/public/materials/catalog` |
| `publicApi.materialBorrowEligibility()` | 706 | 借用资格核验 |
| `publicApi.materialLoans()` | 707 | 我的借用单 |
| `publicApi.materialReturn(form)` | 708 | `POST /api/public/materials/returns`（FormData） |
| `publicApi.materialReturnsMine()` | 709 | 我的归还登记 |
| `publicApi.materialRequest(body)` | 694 | `POST /api/public/materials/requests` — **只有孤儿模块用**（附录 B） |
| `reimbursementsApi` | 710-711 | `user.localPreview === true` 时切到 `/api/preview/...` |

`catalog` **不是**缓存公共投影：`isPublicProjection`（`api.js:201`）只含
`/api/public/events`、`/api/public/overview`、`/api/public/workflow/events`、
`/api/public/warmth/capabilities`。读请求统一 12s 总预算 / 6s 无活动超时 / 状态 0·502·504 重试一次，
超时抛 `ApiError('数据加载超时，请重试。', {status:408, code:'read_timeout'})`（`api.js:179-200`）。

网络请求一律走 `web/lib/api.ts` 的 `request<T>()`（浏览器专用，带 trace id / CSRF / 401·403 / `ApiError`）；
**没有 SSR fetch helper**，不要裸 fetch，不要引入 `publicApi` 命名空间。

---

## 3. 区块顺序与文案（`materials-preview.js:20-44`）

根 `div.materials-page.plaza-page.view`，唯一子节点 `div.plaza-frame`，其子节点**按此顺序**：

1. `plazaHero({...}).node` → `section.events-hero.plaza-hero.events-hero--framed`（§5）
2. `section.plaza-section[aria-label="物资服务"]` > `div.square-grid` > **4 张卡片**（§7）

**没有别的区块**：没有 `plazaHeader`、没有 `serviceFlow`、没有 `plaza-section__head`
（对比宣传广场 `outreach.js:33-44` 有标题与流程条）、没有 page-art 装饰
（`page-art.js` 场景表无 `.materials-page`）、没有可见光场
（framed 下 `events-plaza.css:370` 把 `.events-hero__light-field-layer` 设为 `display:none`）。
`.plaza-page` 这个 class **在全仓 CSS 里没有任何规则**，只是语义钩子。

### 3.1 主视觉文案（`materials-preview.js:23-30`，逐字，含标点）

| 位置 | 文案 |
| --- | --- |
| `label`（eyebrow） | `NJU RED CROSS · 物资广场` |
| `ariaLabel` | `物资广场精选` |
| `copy.title`（**全页唯一 h1**） | `每一件物资，都服务一场公益` |
| `copy.motto` | `借用 · 归还 · 报销` |
| `copy.description` | `借用和归还物资、登记活动报销，\n在这里办理活动所需的后勤事务。` |
| 动作 1 | `申请借用` → `/materials/borrow`，`variant: 'primary'`，`iconName: 'plus'` |
| 动作 2 | `办理报销` → `/materials/reimburse`，`variant: 'secondary'`，`iconName: 'file'` |

**description 里的 `\n` 是真实换行**，不是排版空格：`components.css:105` 与
`events-plaza.css:38` 都给 `.events-hero__description` 设了 `white-space: pre-line`。
React 端必须保留这个换行（`whitespace-pre-line`），**不要**改成 `<br>` 以外的空格、也不要合并成一行。

`copy.placeholderTitle` **未传** → 占位标题回退 `校园里的每一份善意`（`plaza-hero.js:57`），
无 slide 时 caption 回退 `活动影像`（`plaza-hero.js:76`）。物资三张 slide 都有 `image`，
所以占位分支正常情况下**不可达**（§6.4）。

### 3.2 四张服务卡（`materials-preview.js:12-17`，逐字）

| # | `h2` 标题 | icon | `href` | `p.t-secondary` 描述 | `p.t-caption` 细节 | 动作行文案 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `物资借用` | `box` | `/materials/borrow` | `急救箱、血压计、展架与活动器材面向校内活动开放借用。` | `在线申请 · 审批出库 · 拍照留痕` | `进入` + `arrowRight` |
| 2 | `物资归还` | `inbox` | `/materials/return` | `选择原借用单，登记实际归还数量，可附照片。管理员核对实物后入账。` | `关联借用 · 分次归还 · 核对入账` | `进入` + `arrowRight` |
| 3 | `财务报销` | `file` | `/materials/reimburse` | `关联活动，填写支出明细并上传凭证。提交后可查看审核进度及补充要求。` | `关联活动 · 金额明细 · 凭证上传` | `进入` + `arrowRight` |
| 4 | `场地借用` | `door` | **不渲染 href** | `场地借用暂未开放，后续统一接入预约与使用登记。` | `暂未开放` | `暂未开放`（**无箭头图标**） |

第 4 张 `disabled: true`（`materials-preview.js:16`）：渲染成
`div.square-card.square-card--disabled[aria-disabled="true"]`（34-35），
**不是 `<a>`、不是 `<button>`、不可聚焦、不可点击**；`MODULES` 里虽然写了
`href: '/materials/rooms'`，但 disabled 分支根本不输出它。
→ React 端保持同样语义：`<div aria-disabled="true">`，不要渲染成禁用按钮或空链接。
（`/materials/rooms` 路由本身存在且可直达，见附录 A；卡片不给入口是产品决定，不要"顺手修好"。）

### 3.3 标题层级与页面标题

- **全页只能有一个 `h1`**，在主视觉文案里（`plaza-hero.js:152`）：`每一件物资，都服务一场公益`。
- 四张卡片标题是 **`h2.t-h2`**（`materials-preview.js:38`）。
- `section.plaza-section` **只有 `aria-label="物资服务"`，没有可见标题**（32）——不要加一个可见 `h2`。
- 页面 `title` = `物资广场`（`materials-preview.js:20`）→ `document.title` 由壳层拼成
  **`物资广场 · 南京大学红十字会`**（`main.js:302`）。Next 端用 `export const metadata = { title: '物资广场' }`，
  由根 layout 的模板拼接；不要在页面里再写一遍后缀。

---

## 4. 路由、会话门禁与 URL 可寻址状态

### 4.1 本页：**公开、无守卫、无 URL 状态**

- `main.js:147` 的 `/materials` 条目**没有 `guard`** → 未登录也能完整看到主视觉与四张卡。
- `development-access.js` 的 `DEVELOPING_PLAZAS` 是空对象 → 不走开发门禁（`main.js:237,246-247`）。
- 页面函数不接收 `context`（`materials-preview.js:19`），**不读任何 query 参数**，
  **从不调用 `patchQuery`**（`core/router.js:213-224`），不写 history state。
- → **本页 URL 可寻址状态为空集**：没有筛选器、没有板块/分类切换、没有分页、没有 tab、
  没有"刷新后恢复"、没有深链。唯一的客户端状态是**轮播当前帧**，它**不进 URL**，
  刷新后回到第 1 张（`plaza-hero.js:183` `show(0)`）。不要为它发明 query 参数。
- 会话过期监听（`main.js:346-364`）只对 `/console*`、开发中广场、`/me` 做跳转，
  **`/materials` 不在其中** → 会话过期时本页停留原地，不弹通知、不跳登录。

### 4.2 首屏时序（原生壳层行为，供对齐首屏观感）

`publicFirstPaint`（`main.js:231`）= `['/', '/events', '/about', '/status', '/showcase']` + `/events/` 前缀。
**`/materials` 不在白名单**，所以 `main.js:238-241` 会：

1. `window.njurcBoot?.phase('正在确认登录状态…')`
2. `await timeBrowserPhase(context.path, 'session', ensureSession)`
3. 再 `phase('正在准备页面…')`（243）

→ 本页首屏**必须先确认会话**再渲染。React 端由壳层负责会话；页面不要自己再发一次
`/api/auth/session`，也不要把卡片区块藏在会话结果后面（卡片是常量，与登录态无关）。

### 4.3 门禁在子路由，不在本页（精确跳转值）

`requirePortalSession`（`main.js:129-133`）与 `loginHref()`（`auth-gate.js:29-31`）都生成
`/login?next=${encodeURIComponent(location.pathname + location.search)}`。

| 路由 | 守卫 | 未登录时的确切地址 |
| --- | --- | --- |
| `/materials` | 无 | 不跳转 |
| `/materials/borrow` | 无路由守卫；页内 `loginRequiredPanel` | 不跳转，就地显示登录面板；面板按钮 → `/login?next=%2Fmaterials%2Fborrow` |
| `/materials/return` | 无路由守卫；页内面板 | `/login?next=%2Fmaterials%2Freturn` |
| `/materials/reimburse` | **`requirePortalSession`**（`main.js:150`） | **`/login?next=%2Fmaterials%2Freimburse`** |
| `/reimbursements` | **`requirePortalSession`**（`main.js:163`） | **`/login?next=%2Freimbursements`**（`location.pathname` 就是 `/reimbursements`，不带 `/materials` 前缀） |
| `/materials/rooms` | 无 | 不跳转（建设中空态） |
| `/materials/inbound` | `guard: () => '/materials/return'`（`main.js:152`） | 无条件重定向到 `/materials/return` |

> 带 query 时 `location.search` 一并编码进 `next`（`main.js:131`、`auth-gate.js:30`）。

`loginRequiredPanel({what, hint})`（`auth-gate.js:38-58`）的文案在本页**不出现**，
但子路由会用到，逐字记录以免后续 Agent 猜：
- notice（`tone:'warning'`，`title:'这一步需要账号身份'`）：
  `${what}需要先登录活动平台。登录后提交的内容会归属到你的账号，之后可以在会员中心里随时查看审核与处理进度。`
- 主按钮 `登录活动平台`（primary，icon `lock`，href = `loginHref()`）
- 旁注 `还没有账号？账号由平台管理员发放。`
- `redirectIfAuthError(error)`（86-90）：`error.isAuth` → `redirect(loginHref())`

### 4.4 失败态（壳层，本页无自有失败态）

| 情况 | 文案 | 证据 |
| --- | --- | --- |
| 页面模块加载失败 | `errorState({ title: '页面资源加载失败', error, onRetry: () => location.reload() })`，页面 title `加载失败` | `main.js:263` |
| 壳层都没起来 | `页面资源未能加载，请检查网络后重试。` | `main.js:266` |
| 页面渲染抛错 | `errorState({ title: '这个页面无法加载', error, onRetry: () => location.reload() })` | `main.js:282` |

→ 三者都**带重试**（整页 reload）。React 端用冻结的 `ErrorState`，不要自造无重试的错误块。

### 4.5 导航高亮与预热

- `portalSection(pathname)`（`portal/navigation.js:13`）：`/materials`、`/materials/*`、`/reimbursements`
  全部归到 `/materials` → 主导航「物资广场」在这些路由上都高亮。
  web 侧已逐字镜像（`web/lib/navigation.ts:21,34`），`isNavActive`（107-109）直接用。
- 导航项文案（`portal/navigation.js:5`）：`label:'物资广场'`、`shortLabel:'物资'`、`iconName:'box'`、
  `description:'办理财务报销、物资借还与场地借用'`。
- `PORTAL_MODULES`（`portal/shell.js:35-40`）**没有 `/materials` 条目** → 悬停只预热读投影，不预热模块。
  它只是预热映射，**不是路由表**（路由表是 `main.js:142-190`）。

---

## 5. framed 主视觉 `plazaHero`（`plaza-hero.js`，四广场共用契约）

> **本节是共享契约**：活动 / 宣传 / 内建 / 物资四个广场都用它（`plaza-hero.js:6-8` 注释）。
> 后续 Agent 复用 `web/components/portal/plaza-hero.tsx` 时，**以本节为准**。
> **不要复用首页的 `HomeBanner`**：那是 `home-carousel.js` 的端口，结构不同（§5.9）。

### 5.1 签名与默认值（`plaza-hero.js:18-27`）

```
plazaHero({ label='', ariaLabel='', slides=[], copy={}, actions=[],
            intervalMs=6500, variant='plaza', framed = variant==='plaza' })
```

物资广场传参：`label`/`ariaLabel`/`slides`/`copy`/`actions`（§3.1），
**不传 `intervalMs`（→ 6500）、不传 `variant`（→ `'plaza'`）、不传 `framed`（→ `true`）**。
`base = 'events-hero'`（29），`part(name) = 'events-hero__' + name`（30）。

### 5.2 根节点与 DOM 顺序（`plaza-hero.js:159-180`）

`section.events-hero.plaza-hero.events-hero--framed`
- `aria-label = '物资广场精选'`（显式传入；回退规则 `ariaLabel || (label ? `${label}精选` : '工作区影像')`，161）
- `aria-roledescription = '轮播'`（161）— **注意不是首页的 `轮播图`**
- `data-plaza-hero = ''`（162）— 交叉淡入 CSS 靠这个属性选择器（`components.css:72`；
  web 端已移植到 `web/app/styles/plaza.css:336-357`）

子节点**按此顺序**（175-180）：
1. `div.events-hero__art`（影像容器）
2. `div.events-hero__light-field-layer[aria-hidden="true"]` > `lightField({className:'events-hero__light-field', quiet:true})`
   → framed 下 **`display:none`**（`events-plaza.css:370`）。可省略；若渲染必须 `aria-hidden` 且保持隐藏。
3. `div.events-hero__copy`（文案区）
4. `div.events-hero__copy-footer`（描述 + 动作，**framed 才有**）
5. `div.events-hero__caption-bar`（**framed 才有**；非 framed 是 `[previous, next, controls]`）
6. `span.sr-only[role="status"][aria-live="polite"]`（播报）

**没有圆点指示器**：`dots = framed ? null : …`（37）。不要加回来（与首页一致，Owner 已确认取消）。

### 5.3 文案区（`plaza-hero.js:147-157`）

`div.events-hero__copy` 子节点（framed 时 description/actionGroup **不在这里**，153-154）：
1. `p.events-hero__eyebrow` = `NJU RED CROSS · 物资广场`
2. `h1` = `每一件物资，都服务一场公益`（`copy.title || ''`）
3. `p.events-hero__motto` = `借用 · 归还 · 报销`

`div.events-hero__copy-footer`（156，framed 专属）：
1. `p.events-hero__description` = 带真实换行的描述（§3.1）
2. `div.events-hero__actions`（148，**class 硬编码 `events-hero__actions`**，banner 也一样）> 两个动作

动作由 `button()` 生成（`ui/primitives.js:15-89`）：因为传了 `href`，**渲染成 `<a>` 而不是 `<button>`**（83-85）：
- `<a class="btn btn--primary" href="/materials/borrow">` > `icon('plus','ico ico--sm ico--pop')` + `<span>申请借用</span>`
- `<a class="btn btn--secondary" href="/materials/reimburse">` > `icon('file','ico ico--sm ico--pop')` + `<span>办理报销</span>`

图标在**文字前**（`iconName`，40），不是 `iconAfter`。`ico--pop` 的 hover 放大来自
`components.css:233`（`.btn:hover .ico--pop{transform:scale(1.12)}`）。
→ web 端用 **`ButtonLink`**（`web/components/ui/button.tsx:125-146`，内部按 `isMigrated(href)` 决定
`<Link>` 还是 `<a>`），`icon` 传 lucide 组件、`variant="primary"|"secondary"`，
几何差异用页面 CSS 覆盖（§7.4），**不要改冻结的 button.tsx**。

### 5.4 标题底栏与控件（`plaza-hero.js:44-49`）

`div.events-hero__caption-bar`：
- `p.events-hero__caption` > `span.events-hero__caption-text`
  - 文本 = `slide.alt || copy.placeholderTitle || '活动影像'`（75）→ 物资第 1 帧是
    `红十字会会员证：紫红色封面与展开的内页，旁边叠放着多本证件`
  - `caption.parentElement.title`（即 `<p>` 的 `title`）同步为同一文本（76）→ 长文案省略号时靠原生 tooltip 兜底
  - **是纯文本，不是链接**：没有 `红会影像` 标签、没有 `external` 图标、没有 `target=_blank`（对比首页 §5.9）
- `div.events-hero__controls`，子节点**按此顺序**（47）：
  1. `button.events-hero__arrow.events-hero__arrow--prev[type=button][aria-label="上一张"]` > `icon('chevronLeft','ico')`
  2. `span.events-hero__counter`
  3. `button.events-hero__arrow.events-hero__arrow--next[type=button][aria-label="下一张"]` > `icon('chevronRight','ico')`
  4. `span.events-hero__control-divider[aria-hidden="true"]`
  5. `button.events-hero__pause[type=button]`

> prev/next 的 aria-label 是 **`上一张` / `下一张`**（42-43），
> 首页是 `上一张图片` / `下一张图片`（`home-carousel.js`）。**不要混用**。

**counter**（77-78）：文本 `${pad2(current+1)} / ${pad2(items.length)}` → 初始 **`01 / 03`**；
`aria-label` = `第 ${current+1} 张，共 ${items.length} 张` → `第 1 张，共 3 张`。
`pad2 = String(n).padStart(2,'0')`。

**pause**（38-41）：初始文本 `暂停轮播`；点击 `paused = !paused`，文本切到 `播放轮播` / `暂停轮播`，然后 `schedule()`。
**原生没有 `aria-pressed`**（缺陷，§5.8）。

### 5.5 播报（`plaza-hero.js:52-53,127-130`）

`span.sr-only[role="status"][aria-live="polite"]`（plaza 用 `status`，banner 用 `log`，52）。
**只有手动切换**（点 prev/next、按方向键）才写：
`第 ${current+1} 张，共 ${items.length} 张${slide.alt ? `：${slide.alt}` : ''}`
→ 例如 `第 2 张，共 3 张：志愿者手持“NJU 献血英雄”不织布挂件，前景是成堆的红色挂件`。
**自动播放不播报**。初始 `show(0)` 不是 manual → 播报区初始为空串。

### 5.6 换帧机制（`plaza-hero.js:60-132`）

**buildSlide（60-70）**：`managedImage(slide.image, { alt: slide.alt, priority, loading: prefetch?'eager':undefined,
fetchpriority: prefetch?'low':undefined, sizes: framedHeroSizes, vars:{'hero-position': slide.position || 'center'} })`；
`sizes` 三分支：`variant==='banner' ? BANNER_SIZES : framed ? framedHeroSizes : HERO_SIZES`（65）。
**`framedHeroSizes` 现在来自 `image-source.js:8`**（本次会话期间从 `plaza-hero.js` 迁出并改名，
原私有常量 `FRAMED_HERO_SIZES` 已不存在），且已由 `@njuredcross/shared/image-source` 转发。
若 `MEDIA` 没给 width → 兜底 `width=1920; height=1280`（68）。**不传 `onFailure` / `onFallback`**。

**show(index, manual)（105-132）**：
1. `current = (index + items.length) % items.length`（循环，106）
2. `ticket = ++request`（序列守卫，107）
3. `!slide.image` → `commit(placeholder(), true, slide)`（109）
4. 否则取预取缓存或 `buildSlide(slide, { priority: !art.childElementCount })`（111），随后 `prefetched.delete(current)`（112）
5. **首帧**（`!art.childElementCount`）→ `commit(next, false, slide)`：**不等 `imageReady`、不挂失败处理**（113）
6. **后续帧** → `art.setAttribute('aria-busy','true')`（116），`imageReady(next)`：
   - `then`：`node.isConnected && ticket === request` 才 `commit(next, true, slide)`（117）
   - `catch`：同样两道守卫；**保留当前影像**，只 `art.removeAttribute('aria-busy')` + `art.append(missing)`（118-123）
7. `manual` → 写播报 + `schedule()`（127-130）
8. 无论如何 `prefetchNext()`（131）

**commit(next, animate, slide)（71-96）**：
- `missing.remove()`、`art.removeAttribute('aria-busy')`（72-73）
- framed + slide → 更新 caption / `p.title` / counter / counter 的 aria-label（74-79）
- **立即替换**条件（81）：`!animate || !previous.length || reduced.matches || variant==='banner'` → `art.replaceChildren(next)`
- 否则**交叉淡入**（87-95）：`next.dataset.heroEntering=''` → `art.append(next)`（两帧共存）→
  `requestAnimationFrame` 加 `is-visible` → `setTimeout(…, CROSSFADE_MS=420)` 移除旧帧、去掉 `is-visible` 与 `data-hero-entering`
- 对应 CSS：`components.css:72-78`（`[data-plaza-hero] img[data-hero-entering]` 绝对定位铺满、`opacity:0`、
  `transition: opacity var(--dur-crossfade) var(--ease-out)`；`.is-visible{opacity:1}`），
  减少动效时 `transition:none; opacity:1`（79-81）。`--dur-crossfade: 420ms`（`tokens.css:99`），减少动效降为 `1ms`（282）。
  web 端同款规则已在 `web/app/styles/plaza.css:336-357`（**只读复用，不要重复声明**）。
- **两帧都留在 art 容器里，所以换帧永远不会白屏**（85-86 注释）

**prefetchNext（97-104）**：需要 `items.length >= 2 && mayPrefetch()`；索引 `(current+1)%len`；
已预取或无 image 则跳过；`buildSlide(..., {prefetch:true})`（→ `loading:'eager'`、`fetchpriority:'low'`）；
`imageReady(warm).catch(() => prefetched.delete(index))`。

**schedule（133-139）**：先 `clearInterval(timer)`，**全部满足**才 `setInterval(() => show(current+1), intervalMs)`：
`!paused && !hovered && !document.hidden && !node.contains(document.activeElement) && !reduced.matches && items.length > 1`

**事件（163-174）**：
- `mouseenter` → `hovered=true; clearInterval(timer)`
- `mouseleave` → `hovered=false; schedule()`
- `focusin` → `clearInterval(timer)`
- `focusout` → `if (!node.contains(event.relatedTarget)) schedule()`
- `keydown` → 只处理 `ArrowLeft`/`ArrowRight`，`preventDefault()`，`show(current∓1, true)`，然后 `clearInterval(timer)`（172）
- `document.visibilitychange` → `onVisibility`：隐藏时 `clearInterval`，可见时 `schedule()`（140-141）

**初始化与销毁（182-189）**：`show(0); schedule();` 返回
`{ node, dispose(){ clearInterval(timer); clearTimeout(fadeTimer); document.removeEventListener('visibilitychange', onVisibility); prefetched.clear(); } }`

### 5.7 单帧 / 空 slides 行为

- `items = slides.length ? slides : [{ alt: '' }]`（31）→ 空 slides 时是**一个无 image 的占位帧**，
  caption = `活动影像`，counter = `01 / 01`。
- **控件不会因为只有一帧而隐藏**（42-48 无条件创建；`schedule` 只是不启动定时器）。
  首页相反：`home-carousel.js` 在 `!multiple` 时把 prev/next/pause 设 `hidden`。
  → 物资恒有 3 帧，此差异不影响本页；但**共享组件必须保留原生语义**（不要顺手加 `hidden`），
  否则将来单帧广场的行为会与原生不一致。

### 5.8 本页确实存在的工作流安全 / 可访问性缺陷（**portal 侧**，逐条给证据）

| # | 缺陷 | 证据 | 迁移处置 |
| --- | --- | --- | --- |
| P1 | **`dispose` 被丢弃**：`plazaHero({...}).node` 只取 node，返回的 `dispose` 从未被调用 → 每次离开 `/materials` 都泄漏一个 6500ms `setInterval` 和一个 `document` 上的 `visibilitychange` 监听 | `materials-preview.js:31`；`main.js:288`（`currentDispose = typeof result?.dispose === 'function' ? result.dispose : null`）；对照 `warmth.js:38`、`events.js:242` 都正确回传 dispose；`outreach.js:32` 同样丢弃 | React 端**必须**在 `useEffect` 清理里清定时器 + 摘监听（等价于 `dispose`）。这是冻结契约要求，不是"顺手优化" |
| P2 | **不监听减少动效的变化**：`reduced = matchMedia(...)` 只在 `schedule()`/`commit()` 时读 `.matches`，从未 `addEventListener('change')` → 页面开着时用户切换系统减少动效，自动轮播不会停 | `plaza-hero.js:32,81,135`；对照 `home-carousel.js:113` 有 `change` 监听并在 127 移除 | 用 `useReducedMotion()`（`web/lib/motion.ts:38-53`，已监听 `change` + `data-motion` MutationObserver）→ 天然修好 |
| P3 | **首帧加载失败无任何提示、无重试**：首帧走 `commit(next,false,slide)`，不挂 `imageReady`、不传 `onFailure`/`onFallback` → 变体与原图都 404 时留下破图/空白，用户看不到 `这张影像暂未加载`，也没有重试入口 | `plaza-hero.js:111-113`、`60-70`（无 onFailure）；对照后续帧 118-123 才有 `missing` | **必须补**：首帧失败也要给出可感知提示与重试（用冻结 `ErrorState` 或原生同款 `这张影像暂未加载` + 重试）。**但绝不能因此隐藏主视觉或卡片区块**（Owner 红线，§6.4） |
| P4 | **pause 无 `aria-pressed`**：状态只靠按钮文本表达，读屏用户拿不到"已暂停"的开关态 | `plaza-hero.js:38-41` | 补 `aria-pressed={paused}`（文本仍逐字保留 `暂停轮播`/`播放轮播`）。属可访问性补齐，需主代理确认是否同步到原生 |
| P5 | **应用内「减少动效」开关不停自动轮播**：`plaza-hero.js` 只读系统 media query，不读 `document.documentElement.dataset.motion`；而 `core/motion.js:10` 的 `prefersReducedMotion()` 与 `hero-showcase.js:22` 都两者都读 | `plaza-hero.js:32,135`；`core/themes.js:30`（写入 `data-motion`）；`themes.css:117`（只杀 CSS 过渡） | `useReducedMotion()` 已含 `data-motion` → React 端会停播。**这是一处有意的行为改进**，必须在交付说明里显式报告，不要静默 |
| P6 | **点「播放轮播」不会立刻恢复自动播放**：`schedule()` 的条件含 `!node.contains(document.activeElement)`，而点击后焦点就在 pause 按钮上 → 定时器不启动，要等焦点离开主视觉才恢复 | `plaza-hero.js:40,135` | 原生语义如此（首页 `mayPlay` 同样含 `!focused`）。**默认复刻**；若要改成"点播放即恢复"，交回主代理决策，不要自行改动共享契约 |

**本页没有的东西（明确澄清，避免误报）**：
- **没有 `prompt()` / `confirm()`**：`materials-preview.js` 全文无调用（45 行已通读）。
- **没有抽屉**：不 import `ui/overlay.js`，因此 `protectDrawerDraft` / `useDrawerDraft` **在本页不适用**。
- **没有轮询、没有列表重建**：无 `setInterval` 拉数据（唯一的 `setInterval` 是轮播，`plaza-hero.js:137`），
  卡片是常量数组一次性渲染 → `DataTable` 的"按键增量更新"契约在本页无对象。
- **没有表格行动作**：本页无 `.table`。共享表格的 `:focus-within` **原生已经存在**
  （`components.css:817-819`：`.table tbody tr:hover .cell--actions, .table tbody tr:focus-within .cell--actions{opacity:1}`），
  所以"行动作缺 `:focus-within`"这条**不适用于物资广场**（无论 portal 还是共享组件）。
- **没有写操作** → 无重复提交、无乐观更新、无版本冲突问题（§8）。

### 5.9 与首页 `HomeBanner` 的差异（**不要复用首页组件**）

| 维度 | 广场 `plaza-hero.js`（190 行） | 首页 `home-carousel.js` / `web/app/(portal)/_home/home-banner.tsx`（271 行） |
| --- | --- | --- |
| 根 class | `events-hero plaza-hero events-hero--framed` | `home-banner home-banner--framed` |
| `aria-roledescription` | `轮播`（161） | `轮播图`（`home-banner.tsx:77`，用在 177） |
| prev/next label | `上一张` / `下一张`（42-43） | `上一张图片` / `下一张图片`（`home-banner.tsx:234,249`） |
| caption | **纯文本** `span`，无链接/无标签/无外链图标（44,49,75） | `<a target=_blank>` + `红会影像` 标签 + `external` 图标（`home-banner.tsx:218-229`） |
| 帧结构 | **一个 art 容器，换帧时两帧短暂共存**（87-95） | 全部帧常驻，`data-offset` + `aria-hidden` + **`inert`**（`home-banner.tsx:204-212`） |
| sizes | **`framedHeroSizes`**（`image-source.js:8`，已转发） | `heroSizes`（`image-source.js:4`） |
| 裁切 | **无裁切**，只有 `--hero-position`（66） | `--photo-ratio/width/left/top` 四变量 + `cropped` 判定 |
| 占位 | 会徽图 + `校园里的每一份善意` + `活动影像 · 客照待传`（54-57） | `活动影像待更新` |
| 失败提示 | `这张影像暂未加载`（58，仅后续帧） | 占位块 |
| 单帧控件 | **不隐藏**（42-48） | `hidden={!multiple}`（`home-banner.tsx:235,250,259`） |
| 定时器 | `setInterval` + 显式 `clearInterval`（137） | `setTimeout` 重排（`home-banner.tsx:112-116`） |
| 减少动效 | 只读 media query，无 `change` 监听（32） | `useReducedMotion()`（`home-banner.tsx:83`） |
| 样式来源 | `public/styles/events-plaza.css:341-416` → web 端已移植为共享 `web/app/styles/plaza.css:39-467` | `web/app/styles/home.css`（首页私有） |

---

## 6. 托管影像与裁切

### 6.1 三张 slide（`plaza-slides.js:12,39-43`，alt 逐字）

`PLAZA(slug,index,alt)` → `{ image: `/assets/plaza/${slug}-${index}.webp`, alt }`。
**物资三张都没有 `position` 字段** → `--hero-position: center`（对比 `EVENTS_SLIDES` 16-21 每张都有）。

| # | 原图 source | alt（逐字） |
| --- | --- | --- |
| 1 | `/assets/plaza/materials-1.webp` | `红十字会会员证：紫红色封面与展开的内页，旁边叠放着多本证件` |
| 2 | `/assets/plaza/materials-2.webp` | `志愿者手持“NJU 献血英雄”不织布挂件，前景是成堆的红色挂件` |
| 3 | `/assets/plaza/materials-3.webp` | `校红会文创周边：帆布袋、小熊玩偶、抱枕、贴纸与红花摆件` |

> alt 里的引号是**中文弯引号 “ ”**，冒号是**中文全角冒号 ：**，必须逐字保留。
> alt 同时是 caption 文本与手动播报文本（§5.4/§5.5），改一个字就会同时改三处。

### 6.2 `MEDIA` 条目（`media-manifest.js:131-148`）

| source | width | height | `cropped` | 变体 |
| --- | --- | --- | --- | --- |
| `/assets/plaza/materials-1.webp` | 4064 | 3048 | **无此键** | 320 / 480 / 960 / 1600，`src` 用 960 |
| `/assets/plaza/materials-2.webp` | 1920 | 1280 | **无此键** | 同上 |
| `/assets/plaza/materials-3.webp` | 5016 | 3344 | **无此键** | 同上 |

变体路径形如 `/assets/volunteers/optimized/materials-1-960-4658fa7adcd664ae.webp?v=<sha256>`。
**整个 plaza/outreach/community/console 组都没有 `cropped` 键**（只有微信封面与 volunteer/activity 条目有）
→ 本页**不存在"已裁切变体不二次裁切"的判定**，也**不需要任何裁切变量**。

### 6.3 `<img>` 属性与两级回退（`image-source.js:12-38`）

- `loading = loading || (priority ? 'eager' : 'lazy')`（16）
  → 首帧 `eager`；预取帧 `eager`；**非预取的展示帧是 `lazy`**（`plaza-hero.js:63` 只在 prefetch 时传 eager）。
  `plaza-hero.js:10` 的注释说"其余帧 eager/low"，与代码不完全一致，**以代码为准**。
- `decoding = 'async'`（16）
- `fetchpriority = fetchpriority || (priority ? 'high' : 'low')`（17）→ 首帧 `high`，其余 `low`
- `width`/`height` 取 `MEDIA[source]`（18）；无条目则不设，由 `plaza-hero.js:68` 兜底 1920×1280
- **`referrerpolicy = 'no-referrer'` 恒定**（19）——任何情况下都不能去掉
- `sizes = media ? sizes : null`；`srcset = media?.srcset`；`src = media?.src || source`（35）
- `sizes` 用 **`framedHeroSizes`**（`image-source.js:8`，逐字；**已由 `@njuredcross/shared/image-source` 转发**，
  `packages/shared/src/image-source.js:12`）：
  `'(max-width: 640px) calc(100vw - 34px), (max-width: 1199px) 62vw, (max-width: 1699px) 884px, 1040px'`
  （非 framed 广场用 `HERO_SIZES`，banner 用 `BANNER_SIZES`，`plaza-hero.js:13/15`；本页只用 framed 那条）

**两级回退（不可简化成一级）**：
- `load` → `delete image.dataset.fallback`（21）
- `error` 且 `media` 存在且未回退过 → `data-fallback='pending'`、调 `onFallback()`、
  **移除 `srcset` 与 `sizes`**、`src = source`（23-28）
- `error` 其他情况 → `data-fallback='failed'`、调 `onFailure()`（29-32）

web 端 `ManagedImage`（`web/components/media/managed-image.tsx:36-69`）已实现同一套，
且回退是**粘性的**（`originalRef`，39/43-45）——成功加载只清 `data-fallback`，不会把 img 重新指向已失败的变体。
**直接复用，不要重写。**

**`imageReady`（43-61）**：`complete && naturalWidth` 立即 resolve；否则监听 load/error，
**4000ms 超时**（56）；`error` 时若 `data-fallback === 'pending'` **不算失败**（等回退，55）。
**不要 `await decode()`**（40-42 注释：那会让换片卡住数秒）。
web 端同名函数在 `managed-image.tsx:78-98`，语义一致。

**`mayPrefetch`（63-66）**：`!document.hidden && !navigator.connection?.saveData && !/^(slow-)?2g$/.test(effectiveType || '')`。
web 端 `managed-image.tsx:105-108`。

### 6.4 资产现实与 Owner 红线

- `public/assets/plaza/` **在磁盘上不存在**；`public/assets/volunteers/optimized/` 里也没有
  materials/plaza/outreach/community 文件。`git ls-files public/assets` 里与物资相关的只有
  `public/assets/showcase/materials.svg`。
- `.gitignore:20` 忽略 `/public/assets/volunteers/`，`:23` 忽略 `/public/assets/plaza/`。
- `scripts/import-plaza-photos.mjs` 头部说明：原图与变体属**托管媒体**，不入库，须单独上传到生产主机；
  **manifest 随源码发布**。`plaza-slides.js:4-7` 同样声明。
- → 本地与生产都可能真实触发"变体 404 → 原图 404"的**两级全失败**路径。

> **Owner 红线：绝不能因为媒体缺失而隐藏区块。**
> 三张照片全 404 时，主视觉**仍要占据完整几何位置**（framed 行高由 CSS 决定，不是由图片决定，§7.2），
> 文案区、底栏、控件、**四张服务卡**全部照常渲染与可点击。
> 原生在后续帧给 `这张影像暂未加载`（`plaza-hero.js:58,122`），首帧却静默（缺陷 P3）——
> 迁移要补上首帧的可感知提示与重试，**但不得移除或折叠任何区块**。
> 会徽占位（`plaza-hero.js:54-57`，`/assets/nju-red-cross-emblem-128.webp` + `校园里的每一份善意` + `活动影像 · 客照待传`）
> 只在 `slide.image` 为空时出现；物资三张都有 image，所以**它是不可达分支**，
> 不要把它当作"图片加载失败"的兜底来用（那会改变原生语义）。

### 6.5 裁切行为（**本页无裁切变量，只有 object-fit**）

- 桌面：`.events-hero__art > img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover;
  object-position:var(--hero-position, center); background:var(--plaza-paper) }`（`events-plaza.css:47`）
  → 4064×3048 / 5016×3344 的 4:3 原图在 65% 宽、`clamp(360px,34vw,520px)` 高的轨道里**会被 cover 裁切**，
  焦点恒为 `center`（无 `position`）。这是原生现状，**不要顺手改成 contain 或加裁切焦点**。
- **≤640px 例外**：`.events-hero__art { aspect-ratio:3/2 }` + `> img { object-fit:contain }`
  （`events-plaza.css:406-407`）→ 手机上**完整显示照片不裁切**，上下留纸色边。
  这是 commit `2c3b0277`（`fix(portal): reduce plaza hero photo cropping`）的成果，**必须保留**。
- framed 下 `.events-hero__art::after { background:none }`（369）→ 桌面基础样式里那道左缘羽化渐变
  （50-56）在 framed 上**关闭**，不要加回来。
- **淡入帧的 `object-fit`：原生靠特异性、web 共享移植靠源顺序，两者结论都是手机上 `contain`（不存在不一致）**：
  - 原生：共享淡入规则 `[data-plaza-hero] img[data-hero-entering]`（`components.css:72-77`，`object-fit:cover`）
    特异性 **0,2,1**；桌面基础规则 `.events-hero__art>img`（`events-plaza.css:47`）是 **0,1,1**
    → 淡入时被 0,2,1 覆盖，但两者都是 `cover`，视觉无差；
    ≤640 的 `.portal :is(.events-page,.outreach-page,.community-view,.materials-page) .events-hero--framed .events-hero__art>img`
    （`events-plaza.css:407`）是 **0,4,1** → **压过淡入规则，入场帧同样 `contain`**。
  - web 共享移植 `web/app/styles/plaza.css`：淡入规则在 **336-346**（`object-fit:cover`，0,2,1），
    桌面 art 规则在 **165-173**（0,2,1），≤640 的 `contain` 在 **415-417**（同为 **0,2,1**）
    → **三者特异性相同，只靠"后者在文件更后"取胜**（415 > 336）。
  - **实现约束（易踩）**：`materials.css` 必须在 `plaza.css` **之后**加载，且**不得**在 `materials.css`
    或任何更晚的样式里重新声明 `[data-plaza-hero] img[data-hero-entering]` / `.events-hero__art > img`
    的 `object-fit:cover`；也不要把手机 `contain` 改写成更低特异性或更早的位置。
    否则照片会在 420ms 淡入期间被裁顶（正是 commit `2c3b0277` 修掉的回归）。验收要**逐帧**核对，
    不能只看静止帧。

---

## 7. 视觉与硬约束

### 7.1 样式级联顺序（`public/index.html:21-49`，后加载者赢同特异性）

`tokens → base → components → brand-lockup → light-field → portal → admin → activity-* →
console-operations-redesign → date-time-picker → themes → cube → mobile → refinement →
portal-discovery → warmth → morning → experience → atmosphere → calendar → booking →
discovery-art → hero-showcase → material-services → **events-plaza(47)** → home-experience(48) → **refresh-cards(49，最后)**`

物资广场的关键胜出关系（已按特异性核算）：
- `.plaza-frame`：`events-plaza.css:16`（0,3,0）压过 `portal-discovery.css:131`（0,2,0）；
  ≤640 时 `events-plaza.css:169`（0,3,0）压过 `portal-discovery.css:231`（0,2,0）。
- framed hero：`events-plaza.css:341-351`（0,3,0，且行号更大）压过基础 `.events-hero`（32）
  与 ≥1200 的出血规则（249-256，同 0,3,0 但更早）→ **framed 主视觉不出血，改为限宽居中**。
- 卡片：`events-plaza.css:281/285/308/309`（0,3,0）压过 `refresh-cards.css`（0,2,0）的
  padding/gap/min-height/icon；其余属性由**最后加载的 `refresh-cards.css`** 决定。
- 卡片 `h2` 字体：`events-plaza.css:185`（0,3,0）压过 `refresh-cards.css:31-38`（0,2,1）
  → **font-family 是 `--plaza-serif`、letter-spacing 是 0**，不是 refresh 的 `--font-sans` / `-0.018em`。
- 卡片焦点环：`portal-discovery.css:217`（0,3,0）压过 `cube.css:40`（0,2,0）与
  `refinement.css:13`（`:where()` → 0,1,0）→ **`outline: 2px solid var(--accent); outline-offset: 4px`**。
- 卡片 hover 位移：`experience.css:67`（0,3,0，`@media(hover:hover) and (pointer:fine)`）
  压过 `portal.css:641`（0,3,0，更早）→ **`transform: none`**，主题 lift/shift/scale 在本页卡片上**不生效**。

### 7.2 容器与像素级对齐（**本页不要用 `.shell-container`**）

原生根节点没有 `.shell-container`；边界由 `.plaza-frame` 自己给出：

| 视口 | `.plaza-frame` | 主视觉宽度 | 卡片区块宽度 |
| --- | --- | --- | --- |
| ≤640 | `padding:0 16px 24px; gap:16px`（`events-plaza.css:169`） | 内容盒 100%（`margin:0;padding:0`，400） | 同宽 |
| 641–1199 | `max-width:1280px; margin:auto; padding:0 36px 40px; gap:24px`（16） | 内容盒 100%（345-347） | 同宽 |
| ≥1200 | `max-width:none; padding-inline:40px; gap:22px`（233-237） | `width:100%; max-width:1360px; margin-inline:auto`（345,385） | `width:100%; max-width:1360px; margin-inline:auto`（238-244） |
| ≥1700 | 同上 | `max-width:1600px`（389） | `max-width:1600px`（267-269） |

→ **主视觉左右边缘与下方卡片区块在任何视口都严格重合**（同一内容盒、同一上限、同一居中）。
web 的 `.shell-container`（`web/components/shell/shell.css:12-23`）是 1360 / ≥1700 1600 / gutter 40 / ≤768 16，
**与原生 frame 在 <1200 时不同**（原生 1280 上限 + 36px gutter，且 ≤640 才是 16px）
→ 本页必须写自己的 `.plaza-frame` 规则，**不要套 `.shell-container`**，否则 768–1199 档会错位。

**framed chrome 精确值**（`events-plaza.css:341-416`）：

| 属性 | 桌面（>900） | 641–900 | ≤640 |
| --- | --- | --- | --- |
| 列 | `minmax(0,35%) minmax(0,65%)`（342） | `minmax(0,38%) minmax(0,62%)`（392） | `minmax(0,1fr)`（400） |
| 行 | **`clamp(360px,34vw,520px) 50px`**（343） | **`340px 50px`**（392） | **`auto auto 56px auto`**（400） |
| 边框/圆角/底色 | `1px solid var(--plaza-line)` / `12px` / `#fff9`（348-350） | 同 | 同 |
| `min-height` / `width` / `margin` / `padding` | `0` / `100%` / `0` / `0`（344-347） | 同 | 同 |
| copy | 列1行1，`padding:24px 34px 100px`，`background:var(--plaza-paper)`（352-353） | `justify-content:flex-start; padding:24px 20px 108px`（393） | 行1，`padding:19px 18px 17px`（401） |
| copy-footer | 列1行1，`align-self:end; position:relative; z-index:2; padding:0 34px 28px; pointer-events:none; background:var(--plaza-paper)`（355-356），`a{pointer-events:auto}`（358） | `padding:0 20px 24px`（394） | 行4，`padding:15px 18px 18px`（414） |
| art | 列2行1（368），`::after{background:none}`（369） | 同 | 行2，**`aspect-ratio:3/2`**（406），`>img{object-fit:contain}`（407） |
| caption-bar | 列 `1/-1` 行2，`z-index:3`，flex space-between，`gap:16px`，`padding:0 12px 0 20px`，`border-top:1px solid var(--plaza-line)`，`background:#fffdf9`（371-374） | 同 | 行3，`height:56px; padding:0 7px 0 12px; gap:6px`（408） |
| light-field-layer | **`display:none`**（370） | 同 | 同 |

排版（桌面 → 641–900 → ≤640）：
- eyebrow：`11px / mb 9`（359）→ 同 → `10px / mb 8`（402）；基础色 `--plaza-red`、`letter-spacing:.18em`、`font-weight:400`（35,196）
- **h1**：`clamp(32px,3vw,44px) / 1.24 / letter-spacing 0`（360）→ `clamp(24px,3.6vw,28px)`（395）→ `29px / 1.25`（403）；
  `font-family:var(--plaza-serif)`（185）、`font-weight:750`（194，晚于 36 的 800）、`color:var(--plaza-deep)`（36）、
  `margin:0`、`text-wrap:balance`、`overflow-wrap:anywhere`（36,185）
- motto：`17px / margin 5px 0 10px`（361）→ 同 → `15px / margin 5px 0 0`（404）；
  `font-family:var(--plaza-serif)`、`font-weight:600`、`letter-spacing:.16em`、`line-height:1.5`、`color:var(--plaza-deep)`（37,195）
- description：`14px / 1.65 / mb 14`（362）→ `13px`（396）→ `13px / margin 0 0 12px`（405）；
  `white-space:pre-line`、`color:#4d5965`、`font-family:var(--plaza-sans)`、`font-weight:400`（38,197）
- actions：flex / align-center / `gap:16px` / wrap（363）→ `gap:10px`（397）→ `gap:14px`（415）；
  `.btn{display:inline-flex; align-items:center; gap:6px; padding:9px 16px; font-size:13px; border-radius:9px}`（364）、
  `.ico{16px}`（365）；**另加 `.plaza-frame .btn{min-height:44px}`**（`portal-discovery.css:179`）
  → 实际按钮高 **44px**（基础 `.btn{height:34px}`，`components.css:11,17`，被 min-height 顶到 44）
- caption：`12px / #62574f`（375），caption-text `overflow:hidden; text-overflow:ellipsis; white-space:nowrap`（376）
  → ≤640 `max-width:46%; font-size:10px`（409）
- controls：`position:static; gap:3px; flex-shrink:0`（377）
- arrow：`34×34 / min-height 34 / radius 7 / transparent / #5e5148`，hover `#f8eae7` + `--plaza-red`（378-379）
  → ≤640 `40×44 / min-height 44`（410）
- counter：`min-width:64px; text-align:center; font:12px/1 Georgia,serif; color:#594d45; font-variant-numeric:tabular-nums; white-space:nowrap`（380）
  → ≤640 `min-width:51px; font-size:11px`（411）
- divider：`1×16 / margin 0 6px / #ddd1c6`（381）→ ≤640 `margin 0 2px`（412）
- pause：`min-height:34px; padding:6px 8px; radius 7; transparent; #6b5c53; font-size:11px`，hover `#f8eae7` + `--plaza-red`（382-383）
  → ≤640 `min-width:44px; min-height:44px; padding:6px; font-size:10px`（413）

> **`--hero-bar` 陷阱**：`web/app/styles/tokens.css:278` 的 `--hero-bar: 52px` 是**首页**的值
> （`home-experience.css` 的 `auto 52px`）。**广场底栏是 50px，≤640 是 56px**（`events-plaza.css:343,400,408`）。
> 不要直接复用 `--hero-bar`；在本页 CSS 里声明广场自己的行高。
> `--hero-radius:12px`、`--hero-copy:35%`、`--hero-row:clamp(360px,34vw,520px)`（`tokens.css:279-281`）
> 与广场桌面值一致，可以用；但 641–900 的 `340px 50px` 与 ≤640 的四行结构必须本页自己写。

**行高由内容驱动 / 不得写死高度裁掉照片顶部**：桌面 art 行高是 `clamp(360px,34vw,520px)`（343），
照片 `position:absolute; inset:0`（47）→ **图片不参与行高计算**，行高不会被 intrinsic ratio 撑开
（`events-plaza.css:40-45` 注释明确说明了这一点）。≤640 用 `aspect-ratio:3/2` + `contain`（406-407）。
**不要给 art 或 img 写死 px 高度**，Owner 曾因此要求修复（照片顶部被裁）。

**outlet 高度豁免（必须复刻）**：`events-plaza.css:21`
`.portal__outlet:has(:is(.materials-page, .outreach-page)) { min-height: 0; }`
（注释 17-20：物资/宣传是"一个主视觉 + 一行卡片"，保留整屏会在页脚上方留一条死白带）。
web 的 `.portal__outlet { min-height: calc(100svh - 76px) }`（`web/components/shell/shell.css:34`）
**没有这条豁免**，且 `shell.css` 属地基不可改 → 见**附录 D 请求**；
在豁免落地前，本页会在地脚上方出现原生没有的空白带，**必须在交付说明里报告**，不要用假内容填高。

**页面入场动画**：`.view { animation: view-in var(--dur-3) var(--ease-out) }`（`components.css:1586`），
`@keyframes view-in { from{opacity:0; transform:translateY(8px)} to{opacity:1; transform:none} }`（1587）。
`--dur-3: 280ms`（`tokens.css`）。减少动效下被 `themes.css:117/122` 全局杀掉。

### 7.3 广场令牌与五主题（**哪些随主题变、哪些不变**）

`events-plaza.css:3-7` 在 `.materials-page` 上声明：
`--plaza-paper:#fcf9f5; --plaza-red:#b50b30; --plaza-deep:#920825; --plaza-ink:#10243b;
--plaza-muted:#657082; --plaza-line:#eee6df; --plaza-sans:var(--font-role-ui); --plaza-serif:var(--font-role-editorial)`，
并设 `font-family:var(--plaza-sans)`。
`events-plaza.css:10-14` 再设 `color:var(--plaza-ink); background:var(--plaza-paper);
--accent:var(--plaza-red); --accent-soft:#fbedeb; overflow-x:clip`。

→ **主题无关（固定值）**：纸色 `#fcf9f5`、主红 `#b50b30`、深红 `#920825`、墨色 `#10243b`、
线色 `#eee6df`、`--accent-soft:#fbedeb`、framed 底栏 `#fffdf9`、控件灰 `#5e5148/#6b5c53/#594d45/#62574f/#ddd1c6`、
卡片圆角 14px、图标圆角 12px。**本页覆盖掉了主题 accent 与页面背景**，
所以主视觉与卡片主色在五个主题下**看起来一致**——这是原生现状，不要"修好"它。

→ **随主题变**（`themes.css:3-7` 定义、`themes.css:38-44` 在 `[data-surface="portal"]` 上派生）：
`--accent-ring`（卡片图标描边、hover 边框）、`--surface`（卡片底色 = `--canvas-raised`）、
`--surface-raised`（hover 底色）、`--border`（= `--border-soft` = `color-mix(in srgb, var(--hero-ink) 16%, transparent)`）、
`--text-primary`（= `--hero-ink`，卡片标题/正文色）、`--text-secondary`、`--text-muted`、
`--bg-sunken`（禁用卡底色 = `--canvas-muted`）、`--bg-readonly`（禁用图标底色）、`--r-md/--r-lg`（本页被 14/12px 覆盖）。

五主题：**dawn / sail / garden / iris / amber**（`page-art.js:23`；`themes.css:3-7` 同时定义了
porcelain/blueprint/botanic/atelier/archive 作为管理端别名）。
验收必须逐个切换，确认卡片底色/描边/文字对比度正常，且主视觉纸色与主红不被主题带偏。
`--hero-ink` / `--hero-tint` 由 `themes.css` 定义，**不要在页面 CSS 里重复声明**。

**字体角色（重要差异）**：
- `--plaza-serif` = `--font-role-editorial`（`events-plaza.css:5`）。
  `events-plaza.css:184` 的重映射只在 `html[data-events-typography]` 下生效，而该属性只由
  `events-fonts.js` 在 `/events*` 设置 → **物资页保持基础角色**。
- `events-plaza.css:185`：本页所有 `h1..h6 / .t-h1 / .t-h2 / .t-h3 / .plaza-hero h1` → `--plaza-serif`，`letter-spacing:0`，`text-wrap:balance`。
- `events-plaza.css:186`：`small / figcaption / .t-caption / .field__hint / .field__error / .help-text` → **`--font-role-annotation`**（楷体栈）。
  该选择器里还列了 `.plaza-hero__eyebrow`，但**这个 class 在 JS 里根本不存在**（实际是 `events-hero__eyebrow`，
  全仓检索只在 `events-plaza.css:186` 出现一次）→ **eyebrow 用的是 `--plaza-sans`，不是楷体**。不要照着 CSS 猜。
- `events-plaza.css:187`：数值类 → `--font-role-numeric` + `tabular-nums`；本页只有 counter，
  而 counter 被 380 的 `font:12px/1 Georgia,serif` 硬覆盖 → **counter 是 Georgia，不是角色字体**。
- **地基差异（必须报告，不要自行改）**：
  - 原生 `--font-role-ui`（`public/styles/tokens.css:303`）以 `"Times New Roman"` 开头；
    web（`web/app/styles/tokens.css:201`）以 `-apple-system` 开头 → 本页正文/eyebrow/description 的拉丁字形不同。
  - 原生 `--font-role-numeric`（306）同样以 Times 开头，web（204）以 `-apple-system` 开头。
  - web 的 Tailwind 别名 `--font-annotation` 指向 `--font-role-editorial`（`web/app/styles/tokens.css:82`），
    与原生别名 `--font-annotation`（`public/styles/tokens.css:312`，宋体栈）一致；
    但 `events-plaza.css:186` 用的是**角色变量 `--font-role-annotation`（楷体）**。
    → 卡片细节行要用楷体，必须直接引用 `--font-role-annotation`（web `tokens.css:203` 已是楷体栈），
    **不要用 `font-annotation` 这个 Tailwind 别名**。

### 7.4 服务卡片区块（最终生效值，已按 §7.1 核算）

**结构**（`materials-preview.js:32-43`）：
```
section.plaza-section[aria-label="物资服务"]
└─ div.square-grid
   └─ a.square-card[href]            (第 4 张是 div.square-card.square-card--disabled[aria-disabled=true])
      ├─ span.square-card__icon > icon(name, 'ico ico--lg')   // 18px，components.css:229
      ├─ h2.t-h2                                            // 标题
      ├─ p.t-secondary                                      // 描述
      ├─ p.t-caption                                        // 细节
      └─ span.square-card__action
         ├─ span  '进入' / '暂未开放'
         └─ icon('arrowRight', 'ico ico--sm')                 // 13px；禁用卡无此图标
```

**网格**：
| 视口 | 列 | gap | 证据 |
| --- | --- | --- | --- |
| ≤540 | `minmax(0,1fr)` | 20px | `portal.css:643`、`cube.css:113-114` |
| 541–1499 | `repeat(2,minmax(0,1fr))` | 20px | `portal.css:630`（`--s5`=20）、`cube.css:32`（`gap:20px; align-items:stretch`） |
| ≥1500 | **`repeat(4,minmax(0,1fr))`** | **16px** | `events-plaza.css:279-281` |

**卡片几何**（`.square-card`，flex column / `align-items:flex-start` / `min-width:0`，`portal.css:632`）：
| 视口 | padding | gap | min-height | 图标 |
| --- | --- | --- | --- | --- |
| ≤480 | `clamp(22px,2.2vw,30px)` → 22px | 16px | **0** | 46×46 |
| 481–1199 | `clamp(22px,2.2vw,30px)` | 16px（`--s4`） | **200px** | 46×46 |
| 1200–1499 | **22px** | **12px** | **200px** | **48×48** |
| ≥1500 | **24px** | 12px | **250px** | 48×48 |

证据：`refresh-cards.css:15-18`（gap/padding）、`experience.css:39`（min-height 200）、
`experience.css:81-83`（≤480 min-height 0）、`events-plaza.css:308-309`（≥1200）、`events-plaza.css:285`（≥1500）、
`refresh-cards.css:20-29`（图标 46×46 / radius 12 / `border:1px solid var(--accent-ring)` / `color:var(--accent)` / `background:var(--accent-soft)` / grid place-items center）。
图标 `box-shadow:none`（`refinement.css:54`；≤960 另有 `mobile.css:40`）。

**卡片外观**（`refresh-cards.css:7-13`，最后加载者胜）：
`border:1px solid var(--border)`；`border-radius:14px`；`background:var(--surface)`；
`box-shadow:0 10px 30px -24px color-mix(in srgb, var(--text-primary) 32%, transparent)`；
`transition: border-color var(--dur-2) var(--ease-out), box-shadow …, background-color …`（`--dur-2:200ms`，`tokens.css:95`）。
`color:var(--text-primary)`（`portal.css:632`）。

**卡片排版**：
- `h2`：`margin:0`、`font-weight:var(--fw-semibold)`（590）、`line-height:1.3`（`refresh-cards.css:31-38`）；
  `font-family:var(--plaza-serif)`、`letter-spacing:0`、`text-wrap:balance`（`events-plaza.css:185` 胜出）；
  `font-size:var(--fs-h2)` = `clamp(1.375rem,0.8vw+0.95rem,1.875rem)`（`base.css:186-191`、`tokens.css:36`）
- 描述 `p.t-secondary`：`font-size:var(--fs-secondary)` = `clamp(0.8125rem,0.2vw+0.72rem,0.9375rem)`（`base.css:207-211`、`tokens.css:40`）；
  `margin:0; max-width:48ch; color:var(--text-secondary); line-height:1.65`（`refresh-cards.css:40-45`，
  压过 `experience.css:40` 的 `--reading-leading:1.8` 与 `cube.css:39` 的 `42ch`）
- 细节 `p.t-caption`：`font-size:var(--fs-caption)` = `clamp(0.75rem,0.1vw+0.71rem,0.8125rem)`（`base.css:212-216`、`tokens.css:41`）；
  同样吃 `refresh-cards.css:40-45` → `line-height:1.65`、`color:var(--text-secondary)`、`max-width:48ch`、`margin:0`；
  `font-family:var(--font-role-annotation)`（`events-plaza.css:186`，楷体）
- 动作行：`display:flex; align-items:center; justify-content:space-between; align-self:stretch; margin-top:auto`（`portal.css:634`）；
  `padding-top:var(--s4)`（16px）、`border-top:1px solid var(--border)`、`color:var(--accent)`、`font-weight:var(--fw-semibold)`（`refresh-cards.css:47-53`）；
  `font-size:var(--fs-caption)`（`portal.css:634`）

**交互态**：
- hover（`a.square-card`，且 `hover:hover` + `pointer:fine`）：`transform:none`（`experience.css:66-67`）、
  `border-color:var(--accent-ring)`、`background:var(--surface-raised)`、
  `box-shadow:0 18px 42px -30px color-mix(in srgb, var(--accent) 60%, transparent)`（`refresh-cards.css:55-59`）
- **`:focus-visible` 与 hover 同一套外观**（`refresh-cards.css:55` 的 `:is(:hover,:focus-visible)`），
  外加 `outline:2px solid var(--accent); outline-offset:4px`（`portal-discovery.css:217`）
  → 本页 `--accent` = `--plaza-red` `#b50b30`
- 禁用卡：`opacity:.72; background:var(--bg-sunken); box-shadow:none`（`refresh-cards.css:69-73`）；
  `color:var(--text-secondary); cursor:not-allowed`（`portal.css:638`）；
  图标 `color:var(--text-muted); background:var(--bg-readonly)`（639）；动作行 `color:var(--text-muted)`（640）；
  **无 hover 效果**（`portal.css:641` 的 `:not(.square-card--disabled)`、`refresh-cards.css:55` 只选 `a.square-card`）
- 减少动效：`.portal .square-card{transition:none}`（`refresh-cards.css:105-107`）；
  `[data-motion="reduced"]` 与 `@media(prefers-reduced-motion:reduce)` 全局杀动画/过渡并把
  `.square-card` 的 `transform` 置 `none!important`（`themes.css:117-118,121-123`）
- 强制颜色：`border:1px solid CanvasText; background:Canvas; box-shadow:none`（`refresh-cards.css:109-111`）

**web 端按钮几何**：`ButtonLink` 的 `md` 是 `h-10 px-4 text-secondary`（`web/components/ui/button.tsx:29`），
与原生 framed 动作按钮（44px 高 / `9px 16px` / 13px / radius 9px / gap 6px / 图标 16px）不同。
→ 用 `className` + 本页 CSS 覆盖到原生值；**不要编辑 `button.tsx`**（冻结契约）。
`ButtonLink` 内部图标已是 `size-4`（16px，`button.tsx:56`），与 `.ico{16px}` 一致。

### 7.5 其余硬约束

- **CSP**：`web/app/(portal)/layout.tsx:5` 已有 `export const dynamic = 'force-dynamic'`；
  新 `page.tsx` 也照首页写一份（`web/app/(portal)/page.tsx:5`）。
  **可见 markup 里禁止 `style={{…}}`**（`web/proxy.ts` 的 `style-src`/`style-src-elem` 只有 `'self' 'nonce-…'`，
  `style-src-attr 'unsafe-inline'` 仅供结构用途）；动态样式只能走 CSSOM
  （`web/lib/use-css-vars.ts` 的 `setCssVars`/`useCssVars`）。本页按 §0 分析**不需要任何动态变量**。
  **禁止外部 CDN**（字体、图标、图片都不行）。
- **链接**：`MIGRATED_ROUTES = new Set(['/'])`（`web/lib/navigation.ts:39`），
  本页 6 个目标 **全部未迁移**：`/materials/borrow`、`/materials/return`、`/materials/reimburse`、
  `/materials/rooms`（禁用卡不输出）、`/login`（本页不出现）。
  → 必须用 **`ShellLink`**（卡片，`web/components/shell/shell-link.tsx`）与
  **`ButtonLink`**（主视觉动作，`button.tsx:135-146`），它们内部按 `isMigrated(href)`（`navigation.ts:42-45`，
  会剥掉 query/hash）决定 `<Link>` 还是原生 `<a>`。**不要直接写 `next/link`**，否则 strangler 路由会被 Next 接管而 404。
  `MIGRATED_ROUTES` 由主代理维护，本 Agent 不改。
- **图标**：`shellIcon(name)`（`web/components/shell/icons.ts:45-47`）对未知名字**静默回退 `ArrowRight`**。
  本页需要 `box / inbox / file / door / plus / arrowRight / chevronLeft / chevronRight`，
  而 `SHELL_ICONS`（26-43）只有 `box / door / arrowRight / chevron(=ChevronRight)`，
  **缺 `inbox / file / plus / chevronLeft / chevronRight`** → 见附录 D 请求。
  在补齐前**不要**用 `shellIcon('inbox')`（会画成右箭头）；页面私有组件里可直接 import lucide 图标，
  但必须与原生 sprite 语义对应（原生 path 见 `core/dom.js:181,192,193,196,199,216,228,231`）。
  所有装饰图标 `aria-hidden="true"`、`focusable="false"`（原生 `icon()` 恒定输出，`core/dom.js`）。
- **动效**：尊重 `prefers-reduced-motion`；`web/app/styles/themes.css:226-235` 与
  `tokens.css:508-517` 已双重降级（`--dur-crossfade` → 1ms）。用 `web/lib/motion.ts` 的 `DUR/EASE`，
  不要自造时长常量。交叉淡入 420ms 与 `--dur-crossfade` 一致（`plaza-hero.js:17`、`tokens.css:99`）。
- **遥测**：phase 是**闭合白名单**
  `api / navigation / session / module / render / paint / resource / binary / upload / image`
  （`packages/shared/src/telemetry.js:22-33`）。本页用
  `timeBrowserPhase('/materials', 'render'|'paint', task)`；慢资源用 `observePageResources()`（`web/lib/telemetry.ts:90`）；
  图片可用 `image` phase。**不要新增 phase 字符串**。
  上报体字段也是闭合白名单（`telemetry.js:41-54`），亚秒成功 5% 采样、60s 窗口 20 条（56-62）。
  `session`/`module`/`navigation` 由壳层负责，页面不要重复上报。
- **不要引入外部依赖**：本页不需要 Motion/GSAP（原生只有 CSS 过渡 + 一个 rAF）。

---

## 8. 空态 / 加载态 / 错误态与资金·库存安全

### 8.1 本页三态

| 态 | 原生行为 | 迁移要求 |
| --- | --- | --- |
| 加载 | **无数据加载** → 无骨架、无 `aria-busy` 区块。唯一异步是图片：后续帧换图时 `art` 上 `aria-busy="true"`（`plaza-hero.js:117`），commit 或失败时清除（74,122） | 不要加 `AsyncRegion`/骨架。保留 art 的 `aria-busy` 语义 |
| 空 | 卡片是常量，**永不为空**；主视觉空 slides 时走会徽占位（§6.4，物资不可达） | 四张卡永远渲染；不要做"无数据"空态 |
| 错误 | 图片失败：后续帧 `这张影像暂未加载`（`plaza-hero.js:59,123`，`role=status`，绝对定位 left16/bottom16 的深色小条，`events-plaza.css:57`）；**首帧静默**（缺陷 P3）。模块/渲染失败由壳层给带重试的 `ErrorState`（`main.js:263,282`） | 补首帧提示 + 重试；**任何情况下都不隐藏区块**（Owner 红线） |

### 8.2 资金 / 库存安全

- **本页没有任何写操作**（§2.1）→ 无重复提交、无乐观写入、无版本校验需求。
- 子路由的既有保护（供后续 Agent 参照，不要在本页实现）：
  - `/materials/borrow`：`operationKey = crypto.randomUUID()`（`materials-borrow.js:41`）作为
    `idempotencyKey` 提交（176），**成功后轮换**（186）；提交前检查
    `!eligible || disposed || submitButton.disabled || !materialField || !quantityField`（147）；
    `runWithLoading(submitButton, …)`（169）；库存约束文案
    `借用数量须为正整数` / `剩余数量不足，最多可借 ${remaining} ${unit}`；
    马甲免审批语义 `马甲借用免人工审批，提交后自动通过，出库时登记实际数量。`
  - `/materials/return`：`key = crypto.randomUUID()` → `form.set('idempotencyKey', key)`（`materials-return.js:104`）；
    `Promise.all([materialLoans(), materialReturnsMine()])`（77）
  - `runWithLoading`（`ui/primitives.js:92-105`）有**重入守卫**（93：`data-loading==='true'` 直接 return）；
    `button()` 的异步 onClick 自动进 busy（60-71：`data-busy`/`aria-busy`/`.is-busy`）
    → web 端对应冻结的 `Button` 异步自动 busy 契约。
- **`expectedVersion` 在整个物资域里不存在**：全仓检索 `expectedVersion` 只命中
  `portal/feedback-drawer.js:295`、管理端 activity-workspace/approval/draft/live-information/morning 页，
  以及 `lib/{morning/revisions,feedback/index,events/workflow-api}.js`。
  物资写入靠**服务端幂等键**：`lib/materials/public-portal.js:75,96` 要求
  `/^[A-Za-z0-9_-]{16,100}$/` 并按 `actor.id:key` 哈希；另见 `lib/materials/operation.js:22,33`、
  `production-workflow.js:48,49,136,137,157,171,185`、`service.js:168,244,291,302`、`local-returns.js:34,90`。
  → **不要为物资发明 `expectedVersion` 乐观锁**；如实记录"物资域用幂等键，不用版本戳"。

---

## 9. 无障碍

- **地标**：壳层 `<main class="portal__outlet" id="main" role="main">`（`portal/shell.js:57`；
  web `web/components/shell/portal-shell.tsx:127`）。本页根是普通 `div`，**不要再加一个 `main`**。
- **标题层级**：唯一 `h1`（主视觉）→ 四个 `h2`（卡片）。`section.plaza-section` 用 `aria-label="物资服务"` 命名，
  **没有可见标题**，不要为了"补齐层级"插入一个可见 `h2`（会改变原生版面）。
- **轮播**：`section[aria-label="物资广场精选"][aria-roledescription="轮播"]`；
  控件都是 `type="button"` 且有中文 `aria-label`（`上一张`/`下一张`）；
  counter 有 `aria-label="第 N 张，共 M 张"`；divider `aria-hidden="true"`；
  播报区 `span.sr-only[role="status"][aria-live="polite"]`，**仅手动切换播报**；
  失败提示 `p.events-hero__missing[role="status"]`。
- **键盘**：Tab 顺序 = eyebrow/h1/motto（不可聚焦）→ 描述 → `申请借用` → `办理报销` →
  art（无焦点）→ caption（纯文本，不可聚焦）→ `上一张` → counter（span，不可聚焦）→ `下一张` → `暂停轮播` →
  卡片 1 → 卡片 2 → 卡片 3（第 4 张是 `div`，**不在 Tab 序列里**）。
  方向键 `ArrowLeft`/`ArrowRight` 在 section 上换帧并 `preventDefault()`（`plaza-hero.js:169-174`）。
  **原生没有给 section 设 `tabindex`** → 方向键只在焦点位于其内部控件时生效；不要加 `tabindex=0` 改变 Tab 序。
- **焦点环**：`.plaza-frame :is(a,button,summary,[role="tabpanel"]):focus-visible{outline:2px solid var(--accent); outline-offset:4px}`
  （`portal-discovery.css:217`）→ 主视觉两个动作按钮与三张可点卡片都是 2px 主红环、偏移 4px。
- **触摸目标**：≤640 时 arrow `40×44`、pause `min 44×44`（`events-plaza.css:410,413`），
  动作按钮 `min-height:44px`（`portal-discovery.css:179`）→ 全部 ≥44px。
- **禁用卡**：`aria-disabled="true"` 的 `div`，不可聚焦、无 `href`、无箭头图标，动作行文案 `暂未开放`。
  读屏会读到标题/描述/细节 + `暂未开放`，**不会**读到一个不可用的链接。
- **图片替代文本**：三张 alt 逐字（§6.1），同时用作 caption 与播报；会徽占位图 `alt=""`（`plaza-hero.js:56`）。
- **减少动效**：见 §5.8 P2/P5 与 §7.4；`prefers-reduced-motion` 下交叉淡入变瞬时（`components.css:79-81`）、
  自动轮播停（`plaza-hero.js:136`）、卡片过渡与位移全关（`refresh-cards.css:106`、`themes.css:117-123`）。
- **强制颜色**：卡片 `CanvasText`/`Canvas`（`refresh-cards.css:110`）。主视觉 chrome 用的是硬编码浅色
  （`#fffdf9`/`#fff9`/`#62574f` 等），原生**没有** forced-colors 适配 → 如实复刻，不要自行发明高对比配色。
- **首屏焦点与滚动**（壳层）：绘制后若 `document.activeElement === document.body`，
  给 `#main` 设 `tabindex="-1"` 并 `focus({preventScroll:true})`（`main.js:296-300`）；
  非 popstate 导航滚到顶（303-307）。web 端由壳层/路由负责，页面不要重复实现。

---

## 10. 验收清单（Agent 自检 + 主代理复核）

- [ ] `npm run check:web` 绿（tsc + eslint --max-warnings=0 + next build + standalone 契约）
      —— **本规格作者不跑构建**（另有 Agent 占用构建目录），由实现 Agent 执行
- [ ] 1440 / 1200 / 900 / 768 / 640 / 390 / 320 各档：**0 应用代码控制台错误、0 应用代码 CSP 违规**、
      **唯一 h1 = `每一件物资，都服务一场公益`**、无横向溢出（`.materials-page{overflow-x:clip}`）。
      dev 下 `next-devtools` chunk 的 `style-src-elem` 违规按 `NOTES.md` §10 的来源口径排除
      （排除前须确认生产产物零命中）
- [ ] **主视觉左右边缘与卡片区块像素级对齐**（截图比对），含 ≥1200 的 1360 上限与 ≥1700 的 1600 上限
- [ ] 底栏高度 **50px**（≤640 **56px**），**不是**首页的 52px；art 行高 `clamp(360px,34vw,520px)`，
      641–900 为 `340px 50px`，≤640 为四行 `auto auto 56px auto`
- [ ] ≤640：art `aspect-ratio:3/2` + `object-fit:contain`，**照片顶部不被裁**（commit 2c3b0277 的成果）
- [ ] 文案逐字：eyebrow / h1 / motto / description（**含真实换行**）/ 两个动作 / 四张卡的标题·描述·细节·动作行
- [ ] 第 4 张卡是 `div[aria-disabled=true]`，**无 href、不可聚焦、无箭头图标**，动作行 `暂未开放`
- [ ] 卡片网格：≤540 一列 / 541–1499 两列 gap20 / ≥1500 **四列 gap16**；
      padding·gap·min-height·图标尺寸按 §7.4 表逐档核对
- [ ] 轮播：`01 / 03` 计数、`暂停轮播`↔`播放轮播`、`上一张`/`下一张`、ArrowLeft/Right、
      hover / focus / 切后台 / 减少动效时**停播**、6500ms 自动前进、手动切换才播报、
      换帧 420ms 交叉淡入且**两帧共存不白屏**
- [ ] **离开路由后定时器与 `visibilitychange` 监听被清理**（P1，原生缺陷，迁移必须修）
- [ ] 系统减少动效**运行时切换**立即停播（P2）；应用内「减少动效」开关也停播（P5，**有意改进，需报告**）
- [ ] 影像两级回退：变体 404 → 原图；`referrerpolicy="no-referrer"` 始终存在；
      `imageReady` 4000ms 预算、**不 await decode()**；`mayPrefetch` 在 saveData/2g/后台时不预取
- [ ] **三张照片全 404 时主视觉与四张卡仍在**、几何不塌、首帧有可感知提示与重试（P3 + Owner 红线）
- [ ] 未登录访问 `/materials` **不跳转**、四张卡全部可见可点（第 4 张除外）
- [ ] 点「申请借用」→ `/materials/borrow`；点「办理报销」→ `/materials/reimburse`；
      卡片 1/2/3 分别到 borrow/return/reimburse；**全部经 `ShellLink`/`ButtonLink`**（未迁移路由不得被 Next 接管）
- [ ] `/materials/reimburse` 未登录 → **`/login?next=%2Fmaterials%2Freimburse`**（子路由行为，联调核对）
- [ ] 五主题（dawn/sail/garden/iris/amber）逐个切换：卡片底色/描边/文字对比度正常，
      主视觉纸色 `#fcf9f5` 与主红 `#b50b30` **不被主题带偏**
- [ ] 焦点环 2px `--accent` / offset 4px；≤640 所有控件 ≥44px；禁用卡不在 Tab 序
- [ ] 遥测只用闭合白名单 phase；本页**零 API 请求**（不要为预热项 `catalog` 加页面级 fetch）
- [ ] 页脚上方**没有**原生不存在的空白带（`events-plaza.css:21` 的 outlet 豁免，见附录 D）
- [ ] 交付说明里显式列出：范围更正（枢纽页 vs 孤儿表单）、P1–P6 的处置、地基请求、字体角色差异

---

## 附录 A：独立路由 vs 辅助模块（**均已从源码核定**）

**权威路由表 = `public/app/main.js:142-190`**（`portal/shell.js:35-40` 的 `PORTAL_MODULES` 只是预热映射，
`console/shell.js:51` 同理）。`/materials` 自己**只 import 两个辅助模块**：
`plaza-hero.js`（191 行）与 `plaza-slides.js`（50 行）；`plaza-layout.js`、`material-services.js`
**都不被枢纽页 import**。

### A.1 独立路由（需要各自排期，不属于本页）

| 路由 | 模块 | 行数 | 守卫 | 页面 title | 性质 |
| --- | --- | --- | --- | --- | --- |
| `/materials` | `portal/pages/materials-preview.js` | **45** | 无 | `物资广场` | **本规格对象** |
| `/materials/borrow` | `portal/pages/materials-borrow.js` | 243 | 无路由守卫；页内资格核验 + `loginRequiredPanel` | `物资借用` | 目录驱动的借用表单（`materialCatalog` 220、`materialBorrowEligibility` 81） |
| `/materials/return` | `portal/pages/materials-return.js` | 123 | 无路由守卫；页内面板 | `物资归还` | 归还登记（`Promise.all([materialLoans(), materialReturnsMine()])` 77） |
| `/materials/reimburse` | `portal/pages/materials-reimburse.js` | **2** | **`requirePortalSession`**（`main.js:150`） | `财务报销` | **纯重导出**：`export { default } from './reimbursements.js';` |
| `/reimbursements` | `portal/pages/reimbursements.js` | 424 | **`requirePortalSession`**（`main.js:163`） | `财务报销` | 报销真正的实现（与上一条同一组件） |
| `/materials/rooms` | `portal/pages/materials-rooms.js` | 28 | 无 | `场地借用` | 建设中空态：`emptyState` `活动室预约功能建设中` + notice `临时安排` |
| `/materials/inbound` | `portal/pages/materials-inbound.js` | **2** | `guard: () => '/materials/return'`（`main.js:152`） | — | **纯重导出** `materials-return.js`，且路由无条件重定向 → 事实上不可达 |
| `/console/materials` | `console/pages/materials-preview.js` | 1303 | `requireConsoleScope('materials')`（`main.js:187`） | `物资管理` | 管理端，见附录 C |

> **两处"同名分叉"要分清**：
> 1. portal 侧 `materials-reimburse.js`（2 行）→ `reimbursements.js`（424 行）是**有意的单一实现**，
>    注释写着 `Share the upload/review workflow; keep the teammate's canonical route.`，**不是缺陷**。
> 2. `materials-inbound.js`（2 行）注释 `Legacy entry: purchase and donation inbound are now administrator-only.`
>    → 采购/捐赠入库已收归管理端，portal 入口重定向到归还页，**也不是缺陷**。
> 3. **真正的分叉在管理端**：`main.js:187` 路由到 `console/pages/materials-preview.js`，
>    而 `console/shell.js:51` 预热的是 `console/pages/materials.js`（见附录 C）。

### A.2 辅助模块（被 import，不是路由）

| 模块 | 行数 | 谁用 | 内容 |
| --- | --- | --- | --- |
| `portal/plaza-hero.js` | 191 | **本页** + events/outreach/warmth | §5 全部 |
| `portal/plaza-slides.js` | 50 | **本页** + 其它广场 | `MATERIALS_SLIDES` 39-43 |
| `portal/image-source.js` | 62 | `plaza-hero.js:3` | `managedImage`/`imageReady`/`mayPrefetch` |
| `portal/media-manifest.js` | 167 | `image-source.js:2` | `MEDIA` |
| `ui/primitives.js` | 898 | **本页**（`button`） | `button()` 15-89 |
| `ui/light-field.js` | 10 | `plaza-hero.js:2` | framed 下被 CSS 隐藏 |
| `core/dom.js` | 256 | **本页** | `h()` / `icon()` |
| `portal/plaza-layout.js` | 25 | **本页不用**；孤儿 `materials.js` 与 `outreach.js:40-44` 用 | `plazaHeader` / `serviceFlow` |
| `shared/material-services.js` | 21 | **本页不用**；borrow/return/reimbursements/rooms 用 | `nav.material-services[aria-label="物资服务"]`，`aria-current="page"`，禁用项 title `暂未开放`/`由管理人员操作`、hint `待开放`/`管理端`；可用项 <2 时返回 null |
| `portal/auth-gate.js` | 90 | **本页不用**；子路由用 | §4.3 |

> `plaza-layout.js` 的两个辅助函数**在本页不出现**，不要凭"广场应该有流程条"给物资页加
> `serviceFlow`。原生 `serviceFlow(items, label='参与流程')` 渲染
> `section.service-flow[aria-label=label]` > 每项 `div.service-flow__item` >
> `span.service-flow__step[aria-hidden=true]`>icon + `div`>`h2.t-h3` = `${index+1}. ${title}` + `p`=description；
> `plazaHeader({label,title,description,actions,iconName='heart',note})` 渲染
> `header.discovery-intro.plaza-intro` > `.plaza-intro__copy`（`p.discovery-intro__eyebrow` / `h1.t-h1` / `p.t-secondary`）
> + `.plaza-intro__side`（`span.plaza-intro__symbol[aria-hidden=true]`>icon、`.plaza-intro__actions`、可选 `.plaza-intro__note`）。
> 它们只在附录 B 的孤儿模块与宣传广场里出现。

---

## 附录 B：孤儿模块 `portal/pages/materials.js`（246 行，**死代码**）

**不要迁移它，也不要把它当作 `/materials` 的行为来源。** 完整记录以便主代理决定删除或复活。

- 无任何 import 引用（§范围更正的检索结论）。文件头注释与 `materials-preview.js:2` 一样都写着
  `portal/pages/materials.js`，**注释不可作为路由证据**。
- 它是一个**三步自由文本借用申请表**（与线上 `/materials/borrow` 的目录驱动表单**不是同一套**）：
  - `STEP_NAMES = ['申请人','借用内容','确认提交']`（16）
  - 字段（21-45）：姓名 / 学号 / 校内邮箱 / 借用物资与数量 / 总件数 / 借用用途 / 拟借用日期 / 拟归还日期
  - 责任勾选（47-51）：`我已阅读并承担借用与归还责任`
  - 面板标题（55-57）：`谁来借用` / `借什么、什么时候` / `确认提交内容`
  - 校验文案（69-104）：`这一项是必填的`、`请填写有效的邮箱地址`、`归还日期不能早于借用日期`、`总件数至少为 1`
  - 复核区（106-122）：definitionList 行 申请人 / 通知邮箱 / 借用物资 / 总件数 / 借用用途 / 借用周期，
    notice `提交后申请状态为「待审批」。审批通过后才会出库；出库和归还都会在物资流水中留下可追溯记录。`
  - 未登录（127-132）：`loginRequiredPanel({ what:'物资借用申请', hint:'借用与归还责任需要绑定到明确的申请人，审批结果也会回到你的账号。' })`
  - 按钮（139-165）：`上一步` / `继续` / `提交借用申请`
  - 提交（168-187）：`runWithLoading` + `publicApi.materialRequest`（`api.js:694`，`POST /api/public/materials/requests`）
    → **无 `idempotencyKey`**，只有 `runWithLoading` 的重入守卫（与线上 borrow 页不同，后者有 UUID 幂等键）
  - 成功回执（188-213）：`借用申请已进入审批队列` + `copyableCode(code,{label:'复制申请编号'})` +
    `审批结果会发送到你填写的邮箱。` + notice `如果活动时间有变化，请及早联系物资管理员调整，避免占用其他同学需要的物资。` +
    `返回首页` / `浏览活动`
  - 失败（214-221）：`redirectIfAuthError` → 400/限流 `notify.warning('申请未提交', error.message)` →
    否则 `reportError(error, '申请未提交')`
  - 页面骨架（224-242）：`plazaHeader({ label:'物资广场', title:'为一场好活动，准备好每一件物资',
    description:'急救箱、血压计、宣传展架与活动器材，面向校内班级、社团和公益活动开放借用。', iconName:'box',
    actions:[会员中心 → /me，primary，icon user] })` +
    `serviceFlow([填写申请 / 等待审批 / 领取与归还], '物资借用流程')` +
    `section.material-form[aria-label="借用申请"]` + `aside.service-aside`
    （`提交前，准备这些信息`，规则 `审批通过后领取` / `按约定归还` / `留意邮箱通知`）
- **与线上枢纽页的文案完全不同**（h1 是 `为一场好活动，准备好每一件物资`，不是
  `每一件物资，都服务一场公益`）→ 两个 Playwright 用例断言的是后者，进一步证明它不上线。

---

## 附录 C：管理端（**延后，不属于 `/materials`**）

> 任务书提到的「六处未挂守卫的 `openDrawer`」与「materials ↔ materials-preview 分叉」**都在这里**。
> 本 Agent 只记录证据，不规格化、不修改。

- **线上管理端页 = `console/pages/materials-preview.js`（1303 行）**（`main.js:81,187`），
  守卫 `requireConsoleScope('materials')`，标题 `物资管理`
  （`tests/browser/materials-integration-boundary.spec.mjs` 断言）。
- **六处 `openDrawer` 全部没有草稿守卫**：`console/pages/materials-preview.js:74, 209, 329, 475, 1088, 1216`；
  该文件**不 import `protectDrawerDraft`**（只 import `openDrawer, confirmAction`，11）。
- **对照 `console/pages/materials.js`（966 行，未被路由使用）**：import 了
  `protectDrawerDraft`（14），`openDrawer` 在 **95 / 210 / 327 / 883**，
  其中 95→123、210→222、327→357 都挂了 `protectDrawerDraft`，
  **只有 883（`openScanDrawer`，扫码定位 / 按资产编码定位库存，width 460）未挂**。
- **分叉/预热错配**：`console/shell.js:51` 预热 `'/console/materials': () => import('./pages/materials.js')`，
  而 `main.js:187` 实际路由到 `materials-preview.js` → 悬停预热的是**不上线的那一份**。
  同文件 `:38` 的读预热 `'/console/materials': '/api/materials/overview'` 是对的。
- **两个管理端文件都没有原生 `prompt()` / `confirm()`**（检索无命中），
  **都没有 `setInterval` 轮询**；`materials-preview.js` 有序列守卫
  `photoVersion`（413/419）与 `flowVersion`（1149/1158/1193/1198）。
- portal 子路由 `reimbursements.js:367` 也有一处 `openDrawer`
  （`报销申请详情`，width 820，`onClose: () => detail.dispose()`）——**只读详情抽屉，无草稿**，
  因此 `protectDrawerDraft` 不适用；不要把它误报成"未挂守卫的编辑抽屉"。
- 管理端迁移时的冻结替换：`protectDrawerDraft` / `useDrawerDraft`、`confirmAction` / `requestText`、
  `DataTable` 按键增量更新、`AsyncRegion` 刷新失败保留数据 + 追加重试错误态（`NOTES.md` §3）。

---

## 附录 D：地基请求（**本 Agent 不改，交回主代理串行处理**）

1. **`@njuredcross/shared/plaza-slides`**：转发 `public/app/portal/plaza-slides.js` 的
   `MATERIALS_SLIDES`（以及后续广场需要的 `EVENTS_SLIDES / OUTREACH_SLIDES / COMMUNITY_SLIDES`）。
   纯数据、无 DOM，符合转发条件（对照 `packages/shared/src/media-manifest.js:10` 的做法）。
   **在转发落地前不要把 alt 文案抄进页面**（§0）。
2. **`@njuredcross/shared/image-source` 增补 `FRAMED_HERO_SIZES`**：
   目前只转发 `heroSizes / photoSizes / mediaFor`（`packages/shared/src/image-source.js:12`），
   而广场 framed 用的是 `plaza-hero.js:14` 的 `FRAMED_HERO_SIZES`（原生是模块内私有常量，未 export）。
   需要主代理决定：原生 export 后转发，或在 shared 里以同一字符串转发。**不要复制字符串**。
3. **`SHELL_ICONS` 补图标**：`inbox`、`file`、`plus`、`chevronLeft`、`chevronRight`
   （`web/components/shell/icons.ts:26-43`）。`shellIcon()` 未知名字静默回退 `ArrowRight`（46-47），
   缺图标会**画错而不报错**。原生对应 path 见 `core/dom.js:192,193,199,216,228`。
4. **`.ico--lg`（18px）**：web 只有 `.ico`（15px）与 `.ico--sm`（13px）
   （`web/components/shell/shell.css:40-41`），原生还有 `.ico--lg{18px}`（`components.css:229`）。
   卡片图标用的是 `ico ico--lg`。
5. **`.portal__outlet` 的物资/宣传高度豁免**：原生 `events-plaza.css:21`
   `.portal__outlet:has(:is(.materials-page,.outreach-page)){min-height:0}`；
   web `shell.css:34` 恒为 `min-height: calc(100svh - 76px)` → 页脚上方会出现原生没有的死白带。
   `shell.css` 属地基，本 Agent 不改。
6. **广场令牌缺失**：web CSS 里**没有任何 `--plaza-*` 变量**（全仓检索）。
   需要主代理决定放在 `tokens.css`（全局）还是允许本页 CSS 自带一份广场令牌。
   本 Agent 倾向后者（页面私有、不污染地基），但**需要授权**，因为 `--plaza-*` 会被四个广场共用。
7. **`--hero-bar` 语义**：`web/app/styles/tokens.css:278` 的 52px 是首页值；
   广场是 50px（≤640 56px）。建议新增 `--plaza-hero-bar` 或允许本页覆盖，**不要让广场复用 `--hero-bar`**。
8. **字体角色差异**（§7.3）：web `--font-role-ui` / `--font-role-numeric` 以 `-apple-system` 开头，
   原生以 `"Times New Roman"` 开头（`public/styles/tokens.css:303,306` vs `web/app/styles/tokens.css:201,204`）。
   这是地基级差异，会影响所有已迁移页面 → 由主代理统一决策，**本页不单独改**。
9. **P4（pause 补 `aria-pressed`）与 P5（应用内减少动效停播）**是否同步回原生四广场，
   需要主代理决策；本 Agent 只在 web 端按冻结契约实现并报告。

---

## 附录 E：无法确定 / 需主代理决策（**不猜**）

1. **生产资产是否已上传**：`/assets/plaza/materials-1..3.webp` 与
   `/assets/volunteers/optimized/materials-*` 在本地磁盘与 git 里都不存在（§6.4）。
   本次只做源码勘察，**没有访问生产主机、数据库或 `.env`** → 无法确认线上这三张照片当前是 200 还是 404。
   实现 Agent 必须在真实资产源（dev 的 3122）与线上分别核对，并按 Owner 红线保证区块不隐藏。
2. **P6（点「播放轮播」不立刻恢复）**：原生 plaza 与 home 行为一致，无法判定是设计还是疏漏；
   默认复刻。
3. **孤儿模块 `portal/pages/materials.js` 的处置**（删除 / 复活 / 保留）：属产品与路由决策，
   本 Agent 只给证据（附录 B）。
4. **管理端分叉的收敛方向**（让 `console/shell.js:51` 指向 `materials-preview.js`，
   还是把路由切回 `materials.js`）：需要管理端 Agent 与主代理决策，附录 C 只给证据。
5. **`/materials/rooms` 的开放时间表**：卡片写 `暂未开放`，而路由本身可达且渲染建设中空态
   （`materials-rooms.js`，28 行）。是否要在卡片上给出入口属产品决策，**默认保持禁用**。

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
