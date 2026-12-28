# 首页（`/`）迁移行为规格 — home-page Agent 必读

本文件是**权威行为契约**，逐条来自原生实现（行号已核）。迁移要复刻**语义**，
不是只复刻外观；视觉语言沿用 Owner 已验收的 framed 主视觉，不得回退到旧版式。

先读 `web/NOTES.md`（CSP / 冻结契约 / 壳层 / 链接契约），再读本文件。

## 0. 文件所有权

**只写**：`web/app/(portal)/page.tsx`（替换现有临时占位）、`web/app/(portal)/_home/**`、
`web/components/media/**`、`web/app/(portal)/_home/home-banner.tsx`、`web/app/styles/home.css`。

**不要改**：`web/components/shell/**`、`web/components/ui/**`、`web/lib/**`、
`web/app/styles/{tokens,themes,base,globals}.css`、`web/proxy.ts`、`web/next.config.ts`、
`packages/shared/**`、原生 `public/app/**`、根 `scripts/**`。
需要地基变更（例如 shared 转发新模块）→ 交回主代理串行处理。

`packages/shared` 已转发首页所需的纯模块，**按 subpath import，不要走 barrel**
（barrel 只含 `activity-stage / telemetry / themes / status-tone`，理由见 `NOTES.md` §4）：

| import | 拿到 |
| --- | --- |
| `@njuredcross/shared/home-content` | `HOME_CONTENT` |
| `@njuredcross/shared/media-manifest` | `MEDIA` |
| `@njuredcross/shared/image-source` | `heroSizes / photoSizes / mediaFor` |
| `@njuredcross/shared/activity-presentation` | `activityPresentation / bloodRegistrationWeek` |
| `@njuredcross/shared/event-category` | `EVENT_CATEGORIES / eventCategory` |

`managedImage / imageReady / mayPrefetch` 依赖 DOM，**没有**转发：在 JSX 里渲染同样的
属性，并兑现同样的两级回退与 4000ms readiness 预算。网络请求走 `@/lib/api` 的
`request<T>(path)`（它已带 trace id / CSRF / 遥测 / `ApiError`），没有 `publicApi` 命名空间。
仍然**不要复制这些常量**；缺新的转发 → 交回主代理。

## 1. 证据源（原生，只读）

| 文件 | 行数 | 内容 |
| --- | --- | --- |
| `public/app/portal/home-experience.js` | 96 | 首页组合、impact 双源、stories 回退 |
| `public/app/portal/home-content.js` | 110 | `HOME_CONTENT`：3 slides / 4 volunteers / 9 footprints |
| `public/app/portal/home-carousel.js` | 128 | framed 轮播、`photo()`、`articleLink()` |
| `public/app/portal/home-cranes.js` | 77 | 12 槽纸鹤、寄语作曲抽屉、`craneArt()` |
| `public/app/portal/image-source.js` | 62 | `managedImage` 两级回退、`heroSizes/photoSizes`、`imageReady`、`mayPrefetch` |
| `public/app/portal/media-manifest.js` | 167 | `MEDIA`：src/srcset/width/height/cropped |
| `public/app/portal/pages/home.js` | 78 | `eventCard`（首页不用，属 events） |
| `public/app/portal/activity-presentation.js` | — | `activityPresentation` → `{ blood, ordinary }` |

## 2. 数据端点（`public/app/core/api.js:674-746`）

- `publicApi.events()` → `GET /api/public/events`（首页不传 params）
- `publicApi.overview()` → `GET /api/public/overview`
- `publicApi.showcaseFeed()` → `GET /api/public/showcase`
- `publicApi.craneMessages()` → `GET /api/public/cranes`
- `publicApi.submitCraneMessage(body)` → `POST /api/public/cranes`，body `{content, author, consent}`

一律走 `web/lib/api.ts` 的 `request<T>()`，不要裸 fetch。

## 3. 区块顺序与文案（`home-experience.js:36-43`）

根 `div.view.home-page.home-redesign`，子节点**按此顺序**：

1. `lightField({ className: 'home-light-field' })` — 装饰光场（读 `public/app/ui/light-field.js`）
2. 轮播 `section.home-banner.home-banner--framed`
3. `section.home-impact`（参与概览）
4. `section.home-cranes`（纸鹤）
5. `nav.home-service-links[aria-label="常用服务入口"]`：
   - 我要投稿 → `/submit`，primary，icon `plus`
   - 宣传广场 → `/outreach`，secondary，icon `megaphone`
   - 活动广场 → `/events`，secondary，icon `calendar`
6. `div.home-stories`：
   - `section.home-volunteers[aria-labelledby=home-volunteers-title]` > `h2#home-volunteers-title` 志愿者风采
   - `section.home-footprints[aria-labelledby=home-footprints-title]` > `h2#home-footprints-title` 红会足迹

**全页只能有一个 `h1`**，在轮播文案里（`home-carousel.js:49`）：`让善意，<br>在南大发生`。
其余区块标题一律 `h2`。页面 `title` = `首页`。

## 4. 参与概览 impact（`home-experience.js:10-13, 25, 44-83`）

四个指标，label **逐字**：
`['正在开放报名的活动', '剩余名额', '累计报名人次', '可借用物资品类']`

- 每项 `div.home-impact__item` > `b`（数值）+ `span`（label，失败时 `${label} · 暂未更新`）
- 数值渲染：`value != null && Number.isFinite(Number(value)) ? String(Number(value)) : '—'`
  → **初始为 `—`，不是 0，不是骨架数字**
- **不做 count-up 动画**（运营数字必须立刻正确；`SummaryMetric` 契约同样禁止）
- 指标 1 = `activityPresentation(catalog.events.filter(e => e.status === '报名中'))`
  的 `ordinary.length + (blood.length ? 1 : 0)`
  → **献血活动无论多少场都聚合成 1**，这是 Owner 明确要求保留的语义
- 指标 2/3/4 = `overview.stats.openSeats / totalRegistrations / inventoryCategories`
- `overview` 响应缺 `stats` → 视为失败（原生 `throw new Error('参与概览响应缺少统计数据')`）
- **两个源完全独立**：各自 `then/catch/finally`，任一完成就重渲染四项，不等另一个
- 失败只给**自己负责的项**加 ` · 暂未更新` 后缀（源 1 失败只影响指标 1；源 2 失败影响 2/3/4）
- `section` 初始 `aria-label="参与概览"` `aria-busy="true"`；
  每次渲染后 `aria-busy = String(!catalogDone || !overviewDone)`
- 组件卸载后所有回调必须 no-op（原生 `disposed` 守卫）→ React 用序列守卫 / AbortController

## 5. framed 轮播（`home-carousel.js:30-128`）

结构：`section.home-banner.home-banner--framed[aria-label="红会活动影像轮播"][aria-roledescription="轮播图"]`
> `copy`、`stage`、`captionBar`、`announce`

**copy**（`.home-banner__copy`）：
- `.home-banner__copy-main`：
  - `p.home-banner__eyebrow` = `NJU RED CROSS · 校园人道行动`
  - `h1` = `让善意，` + `<br>` + `在南大发生`
  - `p.home-banner__motto` = `人道 · 博爱 · 奉献`
- `.home-banner__copy-footer`：
  - `p.home-banner__description` = `从一次报名、一次陪伴开始，让每一份青年热情都有回应。`
  - `.home-banner__actions`：参与活动 → `/events` primary iconAfter `arrowRight`；
    了解红会 → `/community` secondary iconAfter `arrowRight`

**stage**（`.home-banner__stage`）> 每帧 `div.home-banner__frame` > `contentFor(item, photo(...))`
- `contentFor`：`articleLink(item.link)` 有值 → `a[href][target=_blank][rel="noopener noreferrer"][aria-label="${title}（在新窗口打开）"]` 包住图片；否则直接图片
- 首帧 `priority: true`，全部用 `heroSizes`

**captionBar**（`.home-banner__caption-bar`）：
- `a.home-banner__caption[target=_blank][rel="noopener noreferrer"]` >
  `span.home-banner__caption-label` = `红会影像` + `span.home-banner__caption-text` + `icon('external')`
- `.home-banner__controls`：prev、counter、next、`span.home-banner__control-divider[aria-hidden=true]`、pause
- prev/next = `button.home-banner__arrow.home-banner__arrow--prev|--next[aria-label="上一张图片"|"下一张图片"]`
- pause = `button.home-banner__pause`，文案在 `暂停轮播` / `播放轮播` 间切换
- counter = `span.home-banner__counter`，文本 `${pad2(current+1)} / ${pad2(total)}`（`01 / 03`），
  `aria-label` = `第 ${current+1} 张，共 ${total} 张`；无 slide 时两者为空串
- caption 文本 = `item.title || '红会活动影像'`，`caption.title` 同步；
  有 https link 才设 `href` + `aria-label="${text}（在新窗口打开）"`，否则**移除**这两个属性

**announce** = `span.sr-only[role=status][aria-live=polite]`；
仅**手动**切换时写 `第 ${current+1} 张，共 ${total} 张：${item.title}`（自动播放不播报）

**播放条件**（`mayPlay`，全部满足才自动前进）：
`!disposed && slides.length > 1 && !stopped && !hovered && !focused && !document.hidden && !reduced.matches`
- 间隔 **6500ms**；每次 `schedule()` 先 `clearTimeout`
- `mouseenter/mouseleave` 改 hovered；`focusin` 置 focused=true；
  `focusout` 置 `focused = node.contains(event.relatedTarget)`；两者都重排定时器
- 监听 `document.visibilitychange` 与 `matchMedia('(prefers-reduced-motion: reduce)')` 的 `change`，卸载时移除
- section `keydown`：只处理 `ArrowLeft`/`ArrowRight`，`preventDefault()` 后 `move(∓1)`
- **没有圆点指示器**（Owner 已确认取消），不要加回来

**update(nextSlides)**：
- `slides = nextSlides.filter(item => item.image).slice(0, 8)`
- `multiple = slides.length > 1`；`prev/next/pause` 三个按钮 `hidden = !multiple`
- `current = 0`；重建全部帧
- `slides` 为空 → 单帧 `photo(null)`（占位）
- 之后 `sync()` + `schedule()`

**sync()**：每帧 `data-offset` = `0`（当前）/ `-1`（之前）/ `1`（之后），
`aria-hidden = String(!active)`，**`inert = !active`**（非当前帧不可聚焦、不可点击）

**show(index, manual)**：`current = (index + len) % len`（循环）；`move(step)` 在 `len < 2` 时 no-op

## 6. 托管影像与裁切（`image-source.js` + `home-carousel.js:12-28`）

`heroSizes = '(max-width: 900px) calc(100vw - 34px), (max-width: 1699px) 65vw, 1040px'`
`photoSizes = '(max-width: 640px) 45vw, (max-width: 1280px) 23vw, 300px'`

> `HERO_SIZES` 在 2200px 以上欠声明是**已知遗留问题**，本次迁移**不要顺手改**，
> 保持与原生逐字一致；要改交回主代理单独决策。

`managedImage(source, opts)` 的 `<img>` 属性：
- `loading = priority ? 'eager' : 'lazy'`，`decoding = 'async'`
- `fetchpriority = priority ? 'high' : 'low'`
- `width`/`height` 取 `MEDIA[source]` 的值（无条目则不设）
- **`referrerpolicy = 'no-referrer'` 恒定**（微信外链防盗链必需，任何情况下都不能去掉）
- `sizes = media ? sizes : null`；`srcset = media?.srcset`；`src = media?.src || source`

**两级回退**（不可简化成一级）：
- `load` → 清除 `data-fallback`
- `error` 且 `media` 存在且未回退过 → `data-fallback='pending'`，调 `onFallback()`，
  **移除 `srcset` 与 `sizes`**，`src = source`（原始外链/原图）
- `error` 其他情况 → `data-fallback='failed'`，调 `onFailure()`

`photo(item, className, {priority, crop=true, sizes})`：
- 外层 `div.home-photo`
- `!item?.image` → 立即占位：`frame.dataset.imageState='failed'`，
  子节点 `span.home-photo__empty` 文案 **`活动影像待更新`**
- `onFailure` = 上述占位；`onFallback` = `applyCrop`
- **`if (!mediaFor(item?.image)?.cropped) applyCrop()`** —— 已裁切的优化变体不再二次裁切；
  回退到未裁切原图时由 `onFallback` 补上 CSS 裁切
- `applyCrop` 前置校验：`crop && region` 且 `x/y/width/height/sourceWidth` 全为有限数
  且 `width>0 && height>0`，否则 no-op
- 加 class `home-photo--crop`，设四个 CSS 变量：
  - `--photo-ratio = width / height`
  - `--photo-width = ${sourceWidth / width * 100}%`
  - `--photo-left = ${-x / width * 100}%`
  - `--photo-top = ${-y / height * 100}%`
- **CSP 禁 SSR inline style**：这四个变量必须走 `web/lib/use-css-vars.ts`
  的 `useCssVars`/`setCssVars`（挂载后 CSSOM），不要写 `style={{}}`

`HOME_CONTENT.slides[*].crop = { x:0, y:40, width:900, height:342, sourceWidth:900 }`
（`home-content.js:3`，三张共用）

`imageReady(image)`：`complete && naturalWidth` 立即 resolve；否则监听 load/error，
**4000ms 超时**；`error` 时若 `data-fallback === 'pending'` 则**不算失败**（等回退）。
**不要 `await decode()`**——原生注释明确说那会让换片卡住数秒。

`mayPrefetch()`：`!document.hidden && !navigator.connection?.saveData && !/^(slow-)?2g$/.test(effectiveType)`

## 7. 志愿者风采 / 红会足迹（`home-experience.js:14-35, 86-94`）

`articleLink(value)`：`new URL(value)` 成功且 `protocol === 'https:'` 才返回 `url.href`，否则 `null`。
`linked(item, child, className)`：有 link → `a[class][href][target=_blank][rel="noopener noreferrer"]`，
否则 `div[class]`。**http/ javascript: 一律降级为 div**。

**showcase 回退链**（`publicApi.showcaseFeed()`）：
- `groups = payload.boards?.posts?.groups || payload.groups || []`
- `items = groups.flatMap(g => (g.items||[]).map(item => ({...item, group: g.name})))`
- 轮播：**仅当 `HOME_CONTENT.slides.length === 0`** 才用 `items.filter(i => i.coverUrl).map(i => ({...i, image: i.coverUrl}))`
- 照片：`HOME_CONTENT.volunteers` 非空则**编辑态优先**；否则 `items.filter(i => i.group === '志愿者风采' && i.coverUrl)`
- 足迹：`HOME_CONTENT.footprints` 非空则优先；否则 `items.filter(i => ['活动总结','红会足迹'].includes(i.group))`
- `catch` → **静默**（原生注释：独立配置的首页在 showcase 服务不可用时仍可用）。
  不要弹错误 toast，不要隐藏板块。

**renderStories(photos, stories)**：
- 照片：`photos.length ? photos.slice(0,4) : [{}, {}]`
  → **空时渲染 2 个占位**（不是 0 个、不是 4 个），每个仍走 `photo(item)` → `活动影像待更新`
- 容器 `div.home-volunteers__photos`；每项 `linked(item, figure, 'home-volunteers__photo')`，
  `figure` > `photo(item)` + 有 title 时 `figcaption`
- 足迹：`ol.home-footprints__list[tabindex=0][aria-label="红会足迹时间轴，可上下滚动查看更多"]`
- 排序：`[...stories].sort((a,b) => storyDate(b).localeCompare(storyDate(a)))` —— **降序**
  `storyDate = String(item.dateTime || item.date || '').replaceAll('.', '-')`
- 每项 `li` > `linked(item, div, 'home-footprints__story')`：
  - 有 `date` → `time[datetime=item.dateTime || item.date.replaceAll('.','-')]` >
    `span`（`item.date` 原文，如 `2025.05.08–09`）+ 有 `dateLabel` 时 `small`
  - `h3` = `item.title`；有 `detail` 时 `p`
- 空 → 单个 `li.home-footprints__empty` 文案 **`新的红会足迹，正在记录。`**

> 生产 `/assets/volunteers/volunteer-01..04.jpg` 目前真 404（Owner 待上传）。
> **必须保留板块与占位块，不得隐藏**（Owner 红线，曾因此被要求回退）。
> 本地 3122 资产源同样 404，正好真实触发回退链。

## 8. 纸鹤（`home-cranes.js`）

`section.home-cranes[aria-labelledby=home-cranes-title]`：
- `.home-cranes__head` > `div` > `h2#home-cranes-title` = `让善意，乘风而行` + `p` = `把想说的话，折进一只纸鹤。`；
  同级 `写下寄语` 按钮（secondary）
- `.home-cranes__sky[aria-label="纸鹤寄语，悬停、聚焦或轻触纸鹤阅读"]`
- `p.home-cranes__hint[role=status]`

**12 个槽位恒定**：`messages = items.slice(0,12)`，`Array.from({length:12})`
- 无寄语的槽 → `div.home-crane.home-crane--{i}.home-crane--decoration[aria-hidden=true]` > `craneArt()`
- 有寄语 → `div.home-crane.home-crane--{i}` > `trigger` + `note`
  - `note` = `span.home-crane__note#crane-note-{i}` > `span`（content）+ `small`（`—— ${author || '一位南大志愿者'}`）
  - `trigger` = `button.home-crane__trigger[type=button]`，
    `aria-label` = `展开${author || '志愿者'}的寄语`，`aria-expanded`，`aria-controls=noteId`，`aria-describedby=noteId`
  - `click` / `focus` → `aria-expanded='true'` + wrapper 加 `is-open`
  - `keydown Escape` → 移除 `is-open`、`aria-expanded='false'`、`trigger.blur()`
  - `blur` → 移除 `is-open`、`aria-expanded='false'`
  - wrapper `mouseenter` → `aria-expanded='true'`；
    `mouseleave` → **仅当** `!wrapper.contains(document.activeElement) && !wrapper.classList.contains('is-open')` 才置 false

**hint 文案**：有寄语 `轻触纸鹤，读一份温暖；写下寄语，让善意继续飞。`；
无寄语 `第一份善意，等你写下。寄语经审核通过后，就会化作这里的一只纸鹤。`；
加载失败 `寄语暂未加载，你仍可以写下自己的心意。`

初始 `update([])`，然后 `craneMessages().then(payload => update(payload.items || []))`。

**寄语作曲抽屉**（`openComposer`）：
- **未登录 → 跳 `/login?next=%2F`**，不开抽屉
- Drawer title `把善意折进纸鹤`，description `每一份真诚的心意，都值得被看见。寄语经审核后，会化作首页的一只纸鹤。`，width **480**
- `form.home-crane-form`：
  - `label[for=crane-content]` 你的寄语 + `textarea#crane-content[name=content][maxlength=200][required][rows=5]`
    placeholder `写下你对红会的寄语，或一次志愿行动中的感想……`
  - `span.t-caption` 计数 `${content.value.length} / 200`（**原生用 `.length`，不是码点数**）
  - `label[for=crane-author]` 署名（选填）+ `input#crane-author[name=author][maxlength=20][autocomplete=off]` placeholder `可留空，匿名展示`
  - `label.home-crane-form__consent` > `input[type=checkbox][required]` +
    `span` `我同意寄语与署名在审核通过后于首页公开展示，请勿填写手机号等个人资料。`
  - `p[role=status].t-secondary` 状态行
  - `button[type=submit].btn.btn--primary` `折成纸鹤，送出善意`
- submit：`preventDefault()`；`!form.reportValidity() || submit.disabled` → return；
  置 disabled；status `正在提交寄语……`；
  POST `{content: content.value.trim(), author: author.value.trim(), consent: consent.checked}`
- 成功 → **整个 form 替换为** `h3` `寄语已提交` + `p[role=status]`
  （`result.message || '您的寄言已提交，正在审核中，审核通过后将在主页进行展示。'`）+ `完成` primary 按钮关闭抽屉
- **绝不乐观插入首页纸鹤列表**（原生注释：寄语需先经审核）
- 失败 → status = `error.message || '寄语暂未送出，请稍后再试。'`，重新启用 submit
- 抽屉必须挂草稿守卫（`useDrawerDraft`），提交中禁止关闭

`craneArt()`：`svg[viewBox="0 0 160 120"][aria-hidden=true]`，5 个 polygon + 1 path，
class 与 points/d **逐字照抄** `home-cranes.js:9-15`（`crane__wing-back / wing / wing-light / body / neck / fold`）。

## 9. 视觉与硬约束

- 容器：页面根用 `.shell-container`，主视觉左右边缘必须与 impact / 纸鹤 / stories **严格对齐**
- framed chrome 令牌已在 `web/app/styles/tokens.css`：
  `--hero-bar 52` / `--hero-radius 12` / `--hero-copy 35%` /
  `--hero-row clamp(360px,34vw,520px)` / `--hero-cover-ratio 900/342`；
  `@theme` 已映射 `container-content-wide` / `color-hero-ink` / `color-hero-tint` / `radius-hero`
- 行高**由内容驱动**，不要写死高度导致照片顶部被裁（Owner 曾因此要求修复）
- 五主题（dawn/sail/garden/iris/amber）全部要能跟随；`--hero-ink` 由 `themes.css` 定义，不要重复声明
- CSP：页面 `export const dynamic = 'force-dynamic'`；禁 `style={{}}`；禁外部 CDN
- 链接：`/submit`、`/outreach`、`/events`、`/community`、`/login` **都未迁移** →
  必须 `ShellLink` / `ButtonLink`（内部按 `isMigrated` 决定 `<a>` 还是 `<Link>`）
- 动效尊重 `prefers-reduced-motion`；`themes.css` 与 `tokens.css` 已双重降级
- 遥测：首屏用 `timeBrowserPhase('/', 'render'|'paint', task)`，
  **数据读直接 `request()`，不包 `'api'`**（`request()` 已在 finally 单源上报真实
  status 与 outcome，再包会重复计数并把失败错标成 `network`）；
  慢资源用 `observePageResources()`；phase 只能用闭合白名单里的字符串

## 10. 验收清单（Agent 自检 + 主代理复核）

- [ ] `npm run check:web` 绿（tsc + eslint --max-warnings=0 + next build + standalone 契约）
- [ ] 1440 / 768 / 390 / 320 四档：**0 应用代码控制台错误、0 应用代码 CSP 违规**、
      **唯一 h1**、无横向溢出。dev 下 `next-devtools` chunk 的 `style-src-elem` 违规是
      框架 dev-only 噪声，按 `NOTES.md` §10 的来源口径排除（排除前须确认生产产物零命中）
- [ ] 主视觉左右边缘与下方所有组件像素级对齐（截图比对）
- [ ] impact 初始四项全 `—` + `aria-busy=true`；两源各自到达后立刻更新；
      单源失败只给自己负责的项加 ` · 暂未更新`；**无 count-up**
- [ ] 献血聚合：多场献血只计 1（用合成后端数据核对）
- [ ] 轮播：`01 / 03` 计数、暂停/播放文案切换、上一张/下一张、ArrowLeft/Right、
      hover/focus/切后台/减少动效时**停播**、6500ms 自动前进、非当前帧 `inert`
- [ ] 单张时 prev/next/pause `hidden`；空 slides 时显示 `活动影像待更新`
- [ ] 影像两级回退：优化变体 404 → 原始外链；`no-referrer` 始终存在；
      `cropped:true` 不二次裁切，回退后补裁切
- [ ] 志愿者 4 张照片 404 时**板块仍在**、显示占位块（不得隐藏）
- [ ] 足迹降序、`time[datetime]` 正确、空态文案正确
- [ ] 纸鹤 12 槽、键盘可聚焦展开、Escape 关闭、blur 关闭、hover 离开不误关
- [ ] 未登录点「写下寄语」→ `/login?next=%2F`；登录后提交成功**不立即出现在列表**
- [ ] 五主题切换后对比度与 framed chrome 均正常
- [ ] 草稿守卫：填写中关闭抽屉要确认；提交中禁止关闭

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
