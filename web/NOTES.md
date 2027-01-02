# web/ 地基交接说明（公众端与管理端页面 Agent 必读）

Next.js 16 App Router + React 19 + TypeScript + Tailwind v4 + Radix + Motion + GSAP。
strangler 逐路由迁移：原生壳继续服务未迁移路由，`/api/*`、`/app/*`、`/styles/*`、
`/assets/*` 永不迁移。架构决策见 `docs/` 与迁移 ADR；本文件只讲**写页面时必须遵守的约束**。

## 1. 文件所有权

页面 Agent 只写自己的路由文件夹与页内组件，例如 `web/app/(portal)/events/**`、
`web/app/(console)/finance/**`。**不要改**下列共享地基（改动会让所有页面一起回归）：

- `web/proxy.ts`、`web/next.config.ts`、`web/app/layout.tsx`、`web/app/globals.css`、`web/app/styles/**`
- `web/components/ui/**`、`web/lib/**`
- `web/components/portal/**`、`web/components/media/**`、`web/components/shell/**`
- `web/app/(portal)/_home/**`（首页试点已验收，是其他页的参照实现）
- `packages/shared/**`
- 仓库根的 `scripts/**`、`ops/**`、`.github/**`、`eslint.config.js`、`tests/**`、原生 `public/app/**`

需要地基变更时，把需求交回主代理串行处理，不要在自己的分支里顺手改。

## 2. CSP nonce：三条硬约束

`web/proxy.ts` 每请求铸 nonce，策略是 `script-src 'self' 'nonce-…' 'strict-dynamic'`、
`style-src 'self' 'nonce-…'`、`style-src-elem` 同上、`style-src-attr 'unsafe-inline'`。
生产**没有** `'unsafe-inline'` 脚本或 `<style>` 豁免。因此：

1. **页面必须动态渲染**。用 `await connection()`、`await headers()` 或
   `export const dynamic = 'force-dynamic'`。静态预渲染的页面拿不到每请求 nonce，
   PPR 与 nonce CSP 不兼容。
2. **可见样式不要写 `style={{ … }}` prop**。SSR 的 style *属性*无法带 nonce
   （`style-src-attr 'unsafe-inline'` 只是放行 React/Radix 的结构属性，不是给业务样式用的）。
   用 Tailwind class；需要动态值时用 `lib/use-css-vars.ts`（`useCssVars` / `setCssVars`，
   挂载后走 CSSOM）或 Motion/WAAPI。
3. **不要引入外部 CDN 脚本/样式/字体**，`default-src 'self'` 会拦掉。依赖一律自托管打包。

`<style>` 元素需要 nonce 时由 `lib/csp-nonce.tsx` 的 `NonceRegistrar` 处理；
`__NEXT_DATA__` 是 `application/json`，不执行，无需 nonce。

## 3. 冻结契约：复刻语义，不是只复刻外观

从 `@/components/ui/*` 导入，不要另造一套：

| 契约 | 入口 | 不可违反的语义 |
| --- | --- | --- |
| overlay 选型 | `overlay` 的 `openDrawer/openSheet/openModal/showMenu` | Drawer=创建/编辑，Sheet=窄屏同类流程，**Modal 只用于不可逆确认**，Menu=对象操作 |
| 关闭守卫 | `mountOverlay` 的 `beforeClose` / `controller.setCloseGuard` | 两者都必须 resolve **恰好 `true`** 才关闭；抛错也保持打开；关闭幂等且防重入 |
| 焦点与 modality | `overlay/store.ts` 的 `restoreOverlayFocus` + host 的 `onCloseAutoFocus` | Radix 只把焦点还给 `Dialog.Trigger`，命令式打开的 overlay 没有 trigger。必须记录挂载时的 `document.activeElement` 并在关闭时还给它（原生 `core/dom.js` 的 `trapFocus`），否则嵌套确认取消后焦点掉到 `<body>`。Radix **不设** `aria-modal`，host 必须自己设 |
| 异步确认 | `confirmAction({...}) → Promise<boolean>` | 取消/关闭 resolve `false`，绝不 throw；`requirePhrase` 未满足时不 resolve `true` |
| 文本输入 | `requestText({...maxLength}) → Promise<string\|null>` | 取消 resolve `null`；空字符串是合法答案，与取消不同 |
| 草稿守卫 | `protectDrawerDraft(drawer,{readExtraState,readFields,isBusy})` | 提交中禁止关闭；放弃确认后**重新检查 busy**；写成功调 `markSaved()`，故意离开调 `release()` |
| 数据区域 | `AsyncRegion` / `useAsyncRegion` | 序列守卫丢弃乱序响应；骨架只在首次成功前出现；已有数据时刷新失败**保留数据并在下方追加带 retry 的错误态**；无数据或 401/403 必须清空 |
| 数据网格 | `DataTable` | 只浏览/筛选，**业务写操作离开网格进 drawer**；行 keyed 增量更新，轮询不得整表重建（焦点/选择/滚动必须存活）；zh-CN collation + 数值比较 |
| 原语 | `Button`（异步 onClick 自动 busy）、`Field`、`Segmented`、`Metric`、`ErrorState`、`Badge`、`StatusIndicator` | `ErrorState` 读 `isOffline/isAuth/isForbidden/isRateLimited/status`；`SummaryMetric` 不做 count-up（运营数字必须立刻正确） |
| 选择器 | `Field` 传 `options` 即渲染 `SelectMenu`；`searchable` 省略时按选项数决定（>7） | combobox trigger 覆盖视觉隐藏的**原生 `<select>`**：select 仍是 value/validity 源，所以 `ref.current.control.value`、`reportValidity()`、表单提交照旧；`ref.current.focus()` 落在可见 trigger 上。搜索只过滤可见项（NFKC + trim + 小写子串，**只匹配 label**），绝不改稳定值 |

声明式 `<Drawer>/<Modal>/<Sheet>` 与命令式 API 共用同一守卫管线，二选一即可。

## 4. 语义单源

`@njuredcross/shared` 是纯 ESM + 手写 `.d.ts`，Next 与 `node --test` 都能直接 import，
无构建步骤。它**转发**原生 `public/app/**` 的纯逻辑，不是复制：

- `STAGE_META` 由原生纯函数派生：`draft/approval=warning`、`ready=accent`、
  `registering/running=success`、`hours=accent`、`ended/archived/deleted=neutral`。
  **不要复刻** `activity-workspace-redesign.css` 里 `data-stage` 的 divergence
  （报名中→info、ready 被并进 warning）。这张表对两端都是权威。
- 主题：`THEMES.portal` 与 `THEMES.console` 各 5 套，`resolveTheme`/`isThemeId` 校验；
  运行时用 `lib/themes.tsx` 的 `ThemeProvider surface="portal"|"console"` + `useTheme()`。
- 遥测 phase 是闭合白名单：`api navigation session module render paint resource binary upload image`。
  新增 phase 必须先登记，不能就地发明字符串。

**barrel 与 subpath 的分工**：`src/index.js` 只导出 `activity-stage / telemetry / themes /
status-tone`——root layout 会 import barrel，而 `package.json` 没有 `sideEffects` 字段，
bundler 因此会保留 barrel 里每个模块。首页/广场的内容与派生逻辑一律走 **subpath-only**：

| subpath | 导出 | 纯度 |
| --- | --- | --- |
| `@njuredcross/shared/home-content` | `HOME_CONTENT` | 纯数据（3 slides / 4 volunteers / 9 footprints） |
| `@njuredcross/shared/media-manifest` | `MEDIA` | 纯数据 |
| `@njuredcross/shared/image-source` | `heroSizes / photoSizes / mediaFor` | 纯函数 |
| `@njuredcross/shared/activity-presentation` | `activityPresentation / bloodRegistrationWeek` | 纯函数 |
| `@njuredcross/shared/event-category` | `EVENT_CATEGORIES / eventCategory` | 纯函数 |
| `@njuredcross/shared/activity-taxonomy` | `ACTIVITY_CATEGORY_OPTIONS / canonicalActivityCategory / activityKind / activityRegion / categoryFacets` | 纯函数 |
| `@njuredcross/shared/activity-emblem` | `ACTIVITY_EMBLEM_MOTIFS / ACTIVITY_EMBLEM_PATHS` | 纯数据 |
| `@njuredcross/shared/special-activity` | `DUTY_CAPACITY / DUTY_NAME / dutyPerSessionCapacity / registryOpenStatus` | 纯函数 |
| `@njuredcross/shared/activity-status` | `isClosedActivity` | 纯函数 |
| `@njuredcross/shared/activity-row-labels` | `activityBadgeLabel / activityStatusView / activityActionLabel / activityDateTile / activityFactText` | 纯函数 |
| `@njuredcross/shared/warmth-options` | `BIRTHDAY_CAMPUS_OPTIONS / BIRTHDAY_CAMPUS_CHOICES / BIRTHDAY_MONTH_OPTIONS / BIRTHDAY_CALENDAR_OPTIONS / BIRTHDAY_CALENDAR_HINT / birthdayMonthOptions / birthdayDayOptions / birthdayLabel` | 纯数据 + 纯函数 |

`warmth-options` **不转发 `bindBirthdayMonthDay`**：它驱动原生 `<select>`
（`.options` / `replaceChildren` / `addEventListener`），React 用声明式 state 取代。
校区闭集是 4 项含浦口，与服务端 `WARMTH_CAMPUS_OPTIONS` 同一份；阳历 2 月 29 天、阴历恒 30 天。

**活动行的每一个字都走 `activity-row-labels`，不要在 TSX 里重写分支**：
`未分类` 对外显示 `公益活动`；满员时按有无 `workflowId` 区分 `名额已满` 与
`名额已满 · 可候补`；弹性报名是 `需求 N 人 · 可报名`；动作标签的优先级是
**登记类型 > 已结束/进行中 > 满员 > 默认**，显式 `actionLabel` 不能覆盖前三个分支。
`activityStatusView` 返回 `{label,tone,live}`，直接喂 `StatusIndicator`——
原生 `statusIndicator` 的 `live` 默认 **false**，只有「报名中」那一支是 true。

**两条分类轴不要混**：`event-category` 是 4 项地区/献血轴（`''`/nanjing/suzhou/blood）；
`activity-taxonomy` 是 **7 项组织类别**轴，也是七个分类图标的来源。
`activityEmblem(category)` 的 SVG 几何走 `activity-emblem` 转发，React 端在 JSX 里画同样的
paths，并保持同样属性：`viewBox 0 0 64 64`、`stroke-width 2.3`、round cap/join、`aria-hidden`，
只有 presidium 第 3 条与 life 第 2 条 path 填 `currentColor`。

**转发前必须验证 Node 可 import**：`portal/closed-activity.js` 里的 `isClosedActivity` 本身是纯的，
但同文件的 `closedActivityPage` 会连带 `ui/primitives.js` → `ui/select.js`，后者在**模块顶层**
执行 `window.addEventListener`。直接转发会让 `node --test` 与 SSR 一起炸。纯谓词因此移到
`shared/activity-status.js`，`portal/closed-activity.js` 再 re-export，三个原生调用方不受影响。
新增转发时先跑 `node -e "import('./packages/shared/src/<name>.js')"`，别等页面渲染才发现。

`image-source` **只转发 DOM-free 的三员**：原生 `managedImage` 用 `h()` 造 `<img>`，
`imageReady`/`mayPrefetch` 量测活元素，它们留在原生；React 端在 JSX 里渲染同样的属性，
并兑现同样的两级回退（变体 404 → 原图）与 4000ms readiness 预算。
把 `managedImage` 拖进 barrel 会连带 `core/dom.js` 与 ICONS 进首屏 bundle。

这些转发的 parity 测试在 `packages/shared/test/`，由 `npm run check:web` **第一步**执行
（原生 `test:node` 的 glob 不覆盖 `packages/`）。契约漂移必须在这里红，不能等到页面渲染。

## 5. 数据与遥测

- 一律走 `lib/api.ts` 的 `request<T>()`：它铸 `clientTrace`、带 `X-Client-Trace-ID`、
  处理 CSRF/401/403、抛 `ApiError`（`ErrorState` 直接可读）。**不要裸 `fetch`/XHR/WebSocket**。
- 会话：`getSessionState`/`setSession`/`onSessionChange`/`refreshSession`/`clearSession`。
  community 等需要会话门控的页面沿用原生 hydration 语义，不要在未登录时渲染业务数据。
- 浏览器阶段计时用 `lib/telemetry.ts` 的 `timeBrowserPhase(route, phase, task)`；
  资源慢加载用 `observePageResources()`。上报是 fire-and-forget，5% 采样亚秒成功、
  滚动窗口预算、闭合 body 白名单（不外泄 URL/错误文本/账号字段），且**绝不影响业务结果**。
- **`lib/api.ts` 只在浏览器里跑**（读 `window`/`localStorage`/`document`）。目前**没有** SSR
  取数 helper，也不要在页面里自己造一个：需要服务端数据时把需求交回主代理。
  页面一律 client 组件 + `useAsyncRegion`，SSR 只负责壳与首屏骨架。
- 本地 dev 由 `next.config.ts` 的 **仅 development** `rewrites()` 代理两个原生源：
  `/api/*` → `NATIVE_ORIGIN`（默认 `127.0.0.1:3121`，合成业务后端），
  `/assets/*` → `NATIVE_ASSET_ORIGIN`（默认 `127.0.0.1:3122`，真实 `public/` 静态服务）。
  两个源**故意分开**：把资产指向合成后端会伪造生产缺失的托管媒体，掩盖真实回退链。
  生产不加任何 rewrite，nginx 直接把这两个前缀交给原生。

## 6. 动效

`lib/motion.ts`：`DUR`/`EASE` 令牌、`prefersReducedMotion()`/`useReducedMotion()`、
`captureRects`/`playFlip`（keyed 行重排）、`shake`（校验失败）、`loadGsap()`（按需懒加载
GSAP/ScrollTrigger，不要在首屏同步引入）。尊重 `prefers-reduced-motion`，
`globals.css` 已把降级时长压到 1ms。入场用 stagger，退场用 `AnimatePresence`。

## 7. 本地验收

```bash
export PATH="$HOME/.nvm/versions/node/v22.23.3/bin:$PATH"
# 三个进程，缺一不可（两套检出都没有 .env，原生 npm run dev 起不来）
PORT=3121 PREVIEW_START_SIGNED_OUT=1 node scripts/preview-workflow.mjs   # 合成业务 API
PORT=3122 node scripts/preview-site.mjs                                 # 真实 public/ 静态资产
cd web && npm run dev                                                   # http://127.0.0.1:3100
npm run check:web                # 仓库根：npm ci + tsc --noEmit + web eslint + next build + standalone 契约
```

`preview-workflow` 会**合成** `/assets/volunteers/*` 等生产缺失的托管媒体，所以资产必须走
`preview-site`（真实磁盘）而不是它，否则本地全绿、生产全 404。
**不要同时跑两个 `next build`/`next dev`**：共享 `.next` 会互相竞争。

`check:web` 是 CI `web` job 的必过门，**缺 standalone 输出即硬失败**（防 .tsx false-green）。
原生根检查显式排除 `web/`，所以只跑 `npm run check` 不会校验你的页面。

## 8. 发布布局（改管线前先读）

`outputFileTracingRoot` 是仓库根（`packages/shared` 在 `web/` 之外），所以 Next 的
standalone 镜像工作区布局：**入口是 `web/.next/standalone/web/server.js`**，
静态资产须落在 `standalone/web/.next/static/`。发布包 `web/release/web-runtime.tar.gz`
按此布局组装，systemd 以 `current/web/server.js` 启动。
构建号取 `ops/server/sync-build.py` 的前端输入哈希前 24 位。两端使用仓库相对路径和正斜杠排序，
依次写入路径、空字节、文件内容和空字节。输入包括 `web/`、`packages/shared/`、根锁文件，
以及 `web/native-inputs.json` 列出的原生模块、图片和样式。增加跨目录引用时同步核对这份清单。
后端单独修改时可复用前端产物。

**转发的原生模块会被打包进 chunk，不是以源码形式复制**（已取证）：
`find .next/standalone -path '*packages/shared*' -o -path '*public/app*'` 零命中，
但 `grep -rl porcelain .next/standalone/web/.next/server` 与 `.next/static/chunks`
都命中——SSR 与客户端两侧都把逻辑内联了。所以运行包只需
`standalone/` + `static/` + `public/`，**不要**往发布白名单里加
`packages/shared/` 或 `public/app/` 源码目录，那是多余的。

### 8b. 用生产运行包做本地验收（不要用 `npm run start`）

两个已取证的坑，都会让「看起来在跑生产」的验收实际全废：

1. **`npm run start`（`next start`）与 `output: 'standalone'` 不兼容**。
   Next 自己会警告 `"next start" does not work with "output: standalone"`；
   实测 `/` 返回 200，但 HTML 引用的 `/_next/static/**` **全部 404**
   （standalone 目录里没有 static）。页面能开、样式脚本全丢，
   浏览器验收会把每条路由都判成渲染失败。
2. **dev 代理只在 `NODE_ENV=development` 存在**（`next.config.ts:63-69`）。
   生产由 nginx 把 `/api/*`、`/assets/*` 交回原生，所以生产运行包
   单独跑时这两个前缀都是 404 —— 这是设计，不是缺陷。

正确的本地生产验收＝**组装运行包 + 前置一个 nginx 等价代理**：

```bash
cd web
cp -R .next/static .next/standalone/web/.next/static   # 与 package-release.py:71 同布局
PORT=3105 HOSTNAME=127.0.0.1 node .next/standalone/web/server.js
# 另一个进程：3100 前置代理，按 ops/nginx/njuredcross-site.conf 分流
#   /api/*                -> 3121（合成业务 API）
#   /assets/* /app/* /styles/* 及任何带扩展名的文件 -> 3122（真实 public/）
#   /_next/* 与全部页面路由 -> 3105（生产运行包）
```

探针仍打 `http://127.0.0.1:3100`，无需改脚本。验收判据（curl 即可）：
`/` 200、HTML 里引用的那个 `/_next/static/*.css` 200、`/api/public/events` 200、
`/assets/events-carousel/activity-01.webp` 200、`/app/main.js` 200，
且响应头带 nonce CSP。仓库里 `ops/nginx/njuredcross-migrated-paths.conf`
**保持空表**（生产逐路由切换是 Owner 手工动作），本地代理只是模拟「61 条全迁移」。

生产 systemd 用的是 `current/web/server.js`（`ops/systemd/njuredcross-web.service`），
不走 `npm start`，所以线上不受第 1 条影响。

## 9. 壳层与 strangler 链接契约

公众端壳层已落地：`web/components/shell/**` + `web/app/(portal)/layout.tsx`。
页面放进 `(portal)` 路由组即自动获得 header / 主导航 / 移动 dock / 页脚 / 资料补全提醒 /
⌘K 命令面板 / 问题反馈抽屉 / 主题切换，**不要自己再画一套壳**。

- **容器对齐**：页面根用 `.shell-container`（`--content-max` 1360，≥1700px 时 1600，
  gutter 40px，≤768px 时 16px）。主视觉左右边缘必须与下方组件严格一致。
- **链接只能走 `ShellLink`（`components/shell/shell-link.tsx`）或 `ButtonLink`**。
  两者都消费 `lib/navigation.ts` 的 `isMigrated(href)`：已迁移路由用 Next `<Link>`，
  未迁移路由必须是整页 `<a href>`，让 nginx 把请求交回原生壳。
  **不要直接写 `<Link href="/events">` 或 `router.push('/events')`**——那会在 Next 侧 404。
- **迁移进度单源**：`lib/navigation.ts` 的 `MIGRATED_ROUTES`。某路由验收通过后由主代理
  把它的 path 加进这个 Set，页面 Agent 不要自行修改。
- 导航文案/图标/页脚分组/预热表都在 `lib/navigation.ts`，与原生
  `public/app/portal/navigation.js` 逐字一致；改文案要两端同步，交回主代理。
- 图标用 `shellIcon(name)`（原生图标名 → lucide 的单源映射），不要就地 import 散落图标。
- 点击预热用 `warmRoute(path)`：只预热已迁移路由，且沿用原生 `prefetchRead` 的
  **未登录不预热**门控。

## 10. dev-only 控制台噪声：先归因，再判定

壳层验收时浏览器报 44 条错误。逐条取证后分成三类，**没有一条来自应用代码**：

| 类别 | 条数 | 真因 | 处置 |
| --- | --- | --- | --- |
| HMR `ERR_INVALID_HTTP_RESPONSE` | 10 | dev server 对外声明 `localhost`，用 `127.0.0.1` 浏览时 `/_next/hmr` 被判跨源、拒绝 upgrade | `next.config.ts` 的 `allowedDevOrigins: ['127.0.0.1']`，重启 dev 后 `[HMR] connected` |
| `/favicon.ico` 404 | 1 | 原生用 `/assets/mark.svg`（`public/index.html:14`），web metadata 漏了 `icons` | `app/layout.tsx` 补 `icons`，与原生同一枚 mark |
| `style-src-elem` CSP 违规 | 33（首屏，重渲染会再追加） | 全部来自 `next-devtools` chunk 注入的无 nonce `<style>` | **dev-only，生产不可能发生**，见下 |

第三类的取证（不要凭印象下结论）：

```bash
cd web
grep -rl 'next-devtools' .next/static .next/standalone/web/.next   # 零命中
ls .next/dev/static/chunks                                        # devtools chunk 只在这里
```

`devIndicators: false` **不能**消除它：Next 文档明说该开关只隐藏 idle badge，
compile/runtime errors 与 Insights 面板仍会渲染；也没有别的 config flag 或 env 开关。
所以配置里保留 `devIndicators: false`（免得 badge 挡住自动化截图），
但不假装它修掉了 CSP 噪声。

**验收口径**：数「应用代码控制台错误 / 应用代码 CSP 违规」，把
`@ …/_next/static/chunks/*next-devtools*` 的条目按来源排除。
排除前先确认生产产物零命中——否则就是把真 bug 当噪声放过去了。
`curl` 不带 `Origin` 头，所以它拿到 101 不能证明浏览器能 upgrade；
这类跨源判定必须看 dev server 日志里的显式告警。

## 11. 主代理已裁定的地基决定（页面 Agent 直接采用，不要再自行偏离）

### 11.1 两个主视觉组件，不可互换

| | 首页 | 四个广场 |
|---|---|---|
| React | `web/app/(portal)/_home/home-banner.tsx` → `HomeBanner` | `web/components/portal/plaza-hero.tsx` → `PlazaHero` |
| native 源 | `public/app/portal/home-carousel.js` | `public/app/portal/plaza-hero.js` |
| 类名 | `home-banner home-banner--framed` | `events-hero plaza-hero events-hero--framed` |
| caption | `<a target=_blank>` + 「红会影像」label + external 图标 | 纯文本，无链接 |
| 帧 | 全部常驻 + `data-offset` + `inert` | 单帧，`imageReady` 门控的 420ms 交叉淡入 |
| 单张时控件 | `hidden={!multiple}` | 不隐藏 |
| 定时器 | `setTimeout` 重排，6500ms | `setInterval` |
| 样式 | `web/app/styles/home.css` | `web/app/styles/plaza.css` |

广场页**直接复用 `PlazaHero`**，不要自建 chrome，也不要把 `HomeBanner` 改成广场变体。
native `plazaHero` 的 `variant:'banner'` 与 `framed:false` 分支全仓库零调用方，React 只实现 framed。

### 11.2 图标：渲染原生路径，不翻译成图标库

native 图标是**手绘 stroke 集**（`public/app/core/dom.js` 的 `ICONS`，注释明写
「a single stroke-based geometric set, no emoji anywhere」），不是 lucide。
`packages/shared/icon-paths` 转发 `ICONS` 路径数据；`web/components/shell/icons.tsx` 的
`shellIcon(name)` 用 JSX 渲染同一批 `d`，**返回 `LucideIcon` 形状的组件**，
所以 `Button.icon`/`Badge.icon`/`Field.icon` 等冻结原语零改动即可接收。
未知名字回退 `ICONS.info`（与 native 一致，**不是** arrowRight）。
组件身份按 name 缓存——每次 render 造新类型会重挂 `<svg>` 而不是 reconcile。
`.ico` 权威尺寸 15px / stroke 1.6（`public/styles/components.css:217`），`.ico--sm` 13px。

### 11.3 字体：四广场统一授权字体（与生产有意不同）

`web/app/globals.css` 直接 `@import '../../public/styles/events-fonts.css'`，
不复制文件，重建子集能同时到达两端；**在路由样式表里静态声明**，不在运行时注入 `<link>`
（native `events-fonts.js` dispose 后把 `<link>` 留在 head，是缺陷 D15，这里结构性修掉）。

生产只有 **/events** 用授权字体：`events-fonts.js` 设 `html[data-events-typography]`，
而 `events-plaza.css:184` 又把另外三个广场改回「已装字体」role 栈。
迁移后**四个广场统一** NJU Heading / Events Serif，纸面质感不再随路由换声音。
字体全部自托管，URL 保持 `/assets/fonts/events/*.woff2?v=<hash>` 原样，`font-src 'self'` 放行。

**首页也并入同一对字体。** 授权字族的单源是 `tokens.css` 的
`--font-brand-serif: 'Events Serif', var(--font-role-editorial)` 与
`--font-brand-sans: 'NJU Heading', var(--font-role-ui)`；`plaza.css` 的
`--plaza-serif/--plaza-sans` 只是别名，`home.css` 直接消费 brand 令牌。
native 首页 h1/motto/纸鹤 h2/纸鹤注记走 `var(--font-serif,serif)`
（`home-experience.css:7,8,42,57` → `tokens.css:29` 的已装字体栈），**整条路由不加载任何 webfont**；
迁移后首页与广场共用授权字族，满足 Owner「首页整体风格和其他几个广场相似」的要求。
`Events Serif` 是 200–900 可变字重、无 unicode-range；`NJU Heading` 只有 400/700 且带 CJK 子集，
子集外字符落回 role 栈。浏览器实证：`/` 的 `document.fonts` loaded 含
`NJU Heading 400` 与 `Events Serif 200 900`，h1 computed family 以 Events Serif 开头。

### 11.4 容器：cap 说的是内容列，不是 border-box

`.shell-container` 的 max-width = `--content-max + 2 * gutter`（1360+80 / 1600+80）。
native 在 ≥1200 把 framed hero caps 在 1360、≥1700 caps 在 1600，**都在 frame 自己的
40px padding 之外**（`events-plaza.css:232, 384, 388`）。若照抄 border-box 1360，
hero 会比生产窄 80px，strangler 期间迁移路由与相邻原生路由之间出现可见接缝。
native 自己的 gutter 不一致（header 32px vs frame ≥1200 的 40px），这里**统一 40px**，
compact ≤768 用 16px。这是有意收敛，不是遗漏。

### 11.5 其他已裁定的 parity 项

- **focus ring**：四广场统一 `3px solid var(--plaza-red)` / offset 4px。native 分裂成
  events 3px（`events-plaza.css:24`）与 plaza-frame 2px（`portal-discovery.css:217`），
  取较粗的一个；选择器带上 native 的完整覆盖 `button, a, summary, [role=tabpanel]`。
- **arrow glyph 15px**：native framed 不覆盖 `.ico`，所以继承 15px，不是 18px。
  actions 里的 `.ico` 是 16px（`events-plaza.css:365`），两者不同，别统一。
  **首页 banner 的 arrow 是 18px**（`home-experience.css:28` 显式覆盖），caption 13px（`:24`）。
  那是另一个组件自己的规则，不是全屋尺寸——别把首页 arrow「修」成 15px。
- **`__art::after` 与 light-field 层**：native framed 显式 `background:none` / `display:none`
  把它们压掉（`:369-370`）。React 直接不渲染，视觉等价，**不是缺失**。
- **motto**：`.16em` / 600 / 1.5（`events-plaza.css:195` 覆盖 `:37` 的 `.2em`）。

### 11.6 strangler 逃逸口只有一个

未迁移路由必须整页跳出。`web/lib/navigation.ts` 的 `leaveTo(href)` 是**唯一**允许
`window.location.assign(相对 href)` 的地方；其余一律 `ShellLink`/`ButtonLink`/`isMigrated` 判定。

**坑**：`@next/next/no-location-assign-relative-destination` **只匹配字面量相对字符串**，
传变量会静默通过。所以这条边界靠约定 + grep 守，不靠 linter；别以为 lint 绿就等于没有违规跳转。
（曾因此在 `command-palette.tsx` 出现意外 false-green。）

### 11.7 门禁与工具坑（都真实踩过）

- `web/package.json` 的 lint 是 `eslint . --max-warnings=0`：**任何 warning 即失败**。
  多余的 `eslint-disable` 也算 warning（unused directive）。
- `no-img-element` 只在 `components/media/**/*.tsx` 与 `components/portal/*hero*.tsx` 关闭：
  托管变体要自己拼 srcset/sizes + 两级回退 + 微信外链需 `no-referrer`，
  `next/image` 会重写 URL 并再优化一次。范围外保持开启。
- **后台门禁的 exit code 不可信**：`npm run check:web; echo EXIT=$?` 这种包装，
  任务通知报的是整条命令（含 echo）的 0。必须读输出文件里的真实门禁行。
- **绝不对门禁命令加管道**（`| tail` 会用 tail 的退出码掩盖失败）。
- **zsh 裸 glob 会中断整条命令**：`grep --include=*.ts` 无匹配时报 `no matches found`，
  后面的 `|| echo NO_STALE` 照样打印 → 假绿。用 Grep/Glob 工具或 node 脚本。
- 增删路由后必须 `rm -rf web/.next`；**不要同时跑两个 `next build`/`next dev`**。
- Turbopack 把 CSS 放在 `web/.next/static/chunks/*.css`，**没有** `static/css/` 目录。
- React 端用于测量/预热的 detached 图片必须 `loading="eager"`：`lazy` 的离屏图片根本不会加载。

### 11.8 共享祝福层（`/community` 与 `/me` 共用）

原生四个模块是**命令式**的（`openBlessingDrawer()` / `openBlessingLetterModal()` /
`buildWrittenBlessingsPanel()` 返回 DOM）。React 端改成声明式组件 + 冻结契约的命令式确认：

| 原生 | React | 裁定 |
| --- | --- | --- |
| `blessing-letter.js:26 renderBlessingLetter` | `<BlessingLetter>` | 纯展示组件，可在 overlay 内或行内复用 |
| `blessing-letter.js:52 openBlessingLetterModal` | **Drawer**（不是 Modal） | §3 规定 Modal 只用于不可逆确认；读信是内容展示 → Drawer。**有意偏离原生** |
| `blessing-letter.js:71 openBlessingReportDialog` | **Drawer** + 表单 + 草稿守卫 | 举报是写操作 |
| `blessing-drawer.js:24 openBlessingDrawer` | **Drawer** + `useDrawerDraft` | 创建/编辑，提交中禁关 |
| `blessing-actions.js:11 deleteWrittenBlessing` | `confirmAction(...) → Promise<boolean>` | 不可逆，parity |
| `warmth-panels.js:126/188 build*Panel` | `<WrittenBlessingsPanel>` / `<ReceivedBlessingsPanel>` | keyed 增量行，**不整面板重挂** |

**不要复刻 `.queue__row` / `.queue__action`**：`base.css:343-348` 已用
`[data-slot='row']` / `[data-slot='row-action']` 解决同一件事，且补上了原生缺失的
`:focus-within`（原生 `components.css:886` 只有 hover，键盘用户看不到行操作）。
同理 `.drawer` / `.sheet` / `.panel__head` / `.section-head__text` / `.spacer` 在 React
设计系统里**不存在**（原语用 Tailwind + `data-slot`），不要为它们写 CSS；
用原语的 props 与 `className` 表达同一意图。

`warmth.css` 的归属切分：**`:10-38` 的信件/对话框块 → `app/styles/blessing.css`**（共享层独占）；
`:2-9` 的 `.warmth-report-banner*` 与 `:40` 起的 `.community-page` → `app/styles/community.css`（页内独占）。
`globals.css` 已预接 `blessing.css`（在 `community.css` 之前），**谁都不要改 `globals.css`**。
### 11.9 `cn()` 必须认识自定义字号scale（已修，不要再退回 `twMerge`）

`tokens.css` 的 `@theme` 用 `--text-display … --text-data` 定义字号，其中
`--text-secondary` **同时**是调色板里的一个颜色名。tailwind-merge 不认识这套 scale，
就把 `text-secondary` 当成**颜色**，于是 `cn(buttonVariants({variant,size}))` 里
`text-ink` / `text-on-accent` / `text-ink-secondary` 被当作同类冲突**删掉**：

- `secondary` 按钮丢失 `text-ink` → 继承环境色。在深色 `.community-program--morning`
  上就是 `#fffaf5` 文字压在 `#fffaf5` 底上，**两个按钮完全看不见**。
- `ghost` 只剩 `hover:text-ink`，静态色整个消失。
- `primary` / `danger` 丢失 `text-on-accent`，对比度靠运气。

`lib/cn.ts` 已改用 `extendTailwindMerge` 把这 10 个名字注册进 `font-size` 组。
**新增字号 token 时同步那份列表**，否则同一个 bug 会在新 token 上复发。
验收口径：按钮文字对比度 ≥3:1（`/tmp/accept-portal.mjs`、`/tmp/accept-console.mjs` 会逐元素算）。

### 11.10 对比度探针的已知假阳性：兄弟 thumb

`bgOf()` 沿**祖先链**找背景，看不见**兄弟**定位元素。`Segmented` 的选中态是
`[data-slot='segmented-thumb']` 兄弟滑块，`events.css` 把它刷成 accent 深红，
所以白字 chip 实际是「白字 / 深红底」，探针却按浅色祖先算出 1.25:1。
`/events` 的「全部 / 报名中」两条命中**已用截图证伪**，不是缺陷。
判定这类命中前先看渲染像素，不要直接改 CSS。

### 11.11 计算几何用 CSS 自定义属性是合法的

`style-src-attr 'unsafe-inline'` 在 CSP 里是开着的，所以 SSR 可见标记里的
`style="--hero-position: center"` 这类**自定义属性**不触发违规（实测 0 条）。
`plaza-hero.tsx` 的 `cssVars` 属于这一类，**不是**「禁 `style={{}}`」要禁的对象——
那条规则针对的是写死可见样式（颜色/间距/字号），它们必须走 CSS 与令牌。
页面 Agent 不必再为此上报。

### 11.12 图片灯箱走 modal kind，不新增原语

原生 `openLightbox`（`public/app/ui/overlay.js:200`）用裸 `mountOverlay({surface})`
挂一张全幅图。React 侧 `mountOverlay` 的 `kind` 只有 `drawer|sheet|modal|menu`
（`store.ts:23`），host 恒渲染 header/body/footer（`host.tsx:85-117`）。
裁定：**灯箱 = `mountOverlay({ kind: 'modal', title: caption, className: 'lightbox', … })`**，
「打开原图」放 `footer`，图片放 `body`，全幅留白与内边距在页面自己的
stylesheet 里用 `.lightbox` 覆盖。这样焦点陷阱、Esc 层级、滚动锁、
`restoreOverlayFocus` 全部复用冻结实现，不另造一套 modality。

§3 的「Modal 只用于不可逆确认」约束的是**工作流**界面（表单、草稿、批量写），
灯箱是没有表单也没有草稿的瞬时查看面，不在此列。不要为它新增 `OverlayKind`，
也不要绕过 store 直接用 Radix。

### 11.13 草稿守卫装在 effect 里，`markSaved()` 之后不要 `release()`

`useDrawerDraft` 曾经把 `protectDrawerDraft` 放在 `useMemo` 里。那是渲染期副作用：
StrictMode 的模拟卸载会跑 cleanup 把守卫摘掉，而 `useMemo` 不会因重挂载再跑一次，
于是抽屉**彻底没有守卫**，脏草稿静默丢弃。已改为在 effect 里安装、cleanup 对称摘除
（`components/ui/overlay/draft.ts`），选项用 ref 在每次 commit 后刷新，
这样内联闭包保持最新又不会每次渲染重建基线。

两个管理端抽屉曾各自加过 `guard?.markSaved(); guard?.release();` 来绕开
「保存后仍提示未保存」。那等于永久解除守卫：保存一次之后再编辑，关闭时不再确认。
**两处 workaround 已删除，不要再加回来。** 保存后只需要 `markSaved()`。

回归探针 `/tmp/probe-draft-guard.mjs`（8/8）覆盖：脏抽屉拦截 Esc、取消保留内容、
放弃后关闭、干净抽屉静默关闭、保存后关闭、**保存后再次编辑仍然拦截**、0 应用控制台错误。

### 11.14 对比度探针必须解析 `color(srgb …)`，否则全部比值塌成 1.00

主题令牌是 `hsl()`，但 Chromium 的 `getComputedStyle` 把它们序列化成
`color(srgb 0.390588 0.305098 0.328314)`——**分量是 0..1，不是 0..255**。
按 255 归一化会让前景和背景都趋近黑，任何组合都算出 ≈1.00，
于是把正常文字误报成「不可见」。解析时按前缀判断量纲：
`c.startsWith('color(')` 才乘 255。`rgb()/rgba()` 仍是 0..255。

### 11.15 三条已证伪的验收断言（不要据此改代码）

1. **`.morning-view` 宽 1200 不是违反 D4。** `.morning-view.shell-container`
   的 max-width 是 `1120px + 2*gutter`，`getBoundingClientRect().width` 量到的是
   **含 padding 的 border box**。阅读栏要量 `clientWidth - paddingLeft - paddingRight`，
   居中要比较 `rect.left + padL` 与 `cw - rect.right + padR`（右侧是 **加** padR）。
2. **≤720 仍是 `.overlay-drawer` 不是缺陷。** `app/styles/base.css:327` 用媒体查询
   把 drawer 变成底部 sheet，**故意不重挂载**，这样跨越阈值时表单状态不丢。
   断言要量几何：`bottom ≈ innerHeight`、`width ≈ clientWidth`、`top > 0`。
3. **`aria-label` 为空不代表抽屉没标题。** 冻结 overlay 的标题在 header 的
   `h1/h2/h3` 里。另外 header 的 X 与 footer 的「关闭」**同名**，
   `getByRole('button', { name: '关闭' })` 会 strict-mode 冲突，要限定到 footer。

### 11.16 两个共享令牌低于 AA，已改（全站生效）

`--success` 与 `--warning` 作为 caption 文字压在各自的 `-soft` 底色上时
只有 4.26 / 4.10，低于 4.5。已把亮度从 32%→30%、34%→31%
（`app/styles/tokens.css`，portal 与 console 两块都改），得到 4.73 / 4.78。
色相与饱和度不动，视觉语言不变。**新增语义色时按同样的下限校验**：
success-soft 上 L≤30，warning-soft 上 L≤31。error/info/accent 本来就达标。

### 11.17 `/api/auth/account` 是真实端点，合成服务器过去只在特殊活动开关下才应答

`lib/identity/api.js:174` 提供 GET/PATCH。壳层 `components/shell/profile-reminder.tsx:33`
在**每个公众页**都会读它，所以合成服务器漏应答会让所有公众路由多出一条 404
控制台错误，并渲染「个人资料暂时无法读取」横幅。
`scripts/preview-workflow.mjs` 已改为无条件应答（保留特殊活动开关下的原形状），
并加 `PREVIEW_PROFILE_INCOMPLETE=1` 用来验「资料缺失」分支。
合成账号本身资料齐全，因此默认不再出现横幅。

### 11.18 共享 `.d.ts` 的入参类型不要带索引签名（已中央修复）

两个互不通信的 console Agent 各自撞同一类
`TS2345 … Index signature for type 'string' is missing`，
这按「两个独立实现需要同一 workaround ⇒ 缺陷在共享层」判定为冻结层的问题，不是它们的问题。

`[key: string]: unknown` 加在**函数入参** interface 上，会让任何具体 interface 都不可赋值
（具体类型没有索引签名）。已从 6 处删除：
`reimbursement-files.d.ts` 的 `ReimbursementExpenseItem` / `ReimbursementMaterialFile` /
`ReimbursementRequestLike` / `MaterialBundleSource` / `MaterialBundle`，
以及 `activity-taxonomy.d.ts` 的 `ActivityLike`。
**服务端响应**类型（如 `ConsoleReimbursementRequest`）保留索引签名是对的——线上确实会多带字段。

删索引签名会暴露原本被它掩盖的真实缺字段，这次暴露出两个，都已按原生实现补齐：

- `ReimbursementExpenseItem.note?: string` —— 逐条「用途」，与申请级 `purpose` 不同。
  原生读写见 `public/app/shared/reimbursement-details.js:187,203`、
  `public/app/console/reimbursement-initial-editor.js:25,39`、`lib/reimbursements/finance-workspace.js:44`。
- `ReimbursementBundle.originalUrls` 是**数组不是 `Record<string,string>`**。
  线上元素形状见 `lib/reimbursements/local-service.js:89-92`：
  `{ name, originalName, size, kind, expenseItemId, materialType, url }`。
  已改为 `ReimbursementOriginalFile[]`（`components/console/_reimbursements/api.ts`）。

以后遇到「具体类型不可赋值给共享入参类型」，先查共享声明，不要在使用侧加 `as`。

### 11.19 二进制下载走 `requestBlob`；`ApiError` 确实有 `code`

两条更正，之前的 brief 里说错过：

- `ApiError` **有** public `code` 字段（`lib/api.ts:28`）与 `isConflict`，
  不是只有 message/status/isAuth/isForbidden/isRateLimited/isOffline。
  判 `csrf_failed`、`incomplete_response` 这类分支可以直接读 `error.code`。
- `request<T>` 在 content-type 不是 JSON 时**本来就返回原始 `Response`**（`lib/api.ts:132-133`），
  所以 `request<Response>(url)` 运行时是对的。两个 Agent 报的
  `TS2349 … has no call signatures` 是**变量名遮蔽**：它们的 prop 叫 `request`
  （报销申请），把导入的 `request` 函数盖掉了。域名词和网络原语同名是这个仓库的固有坑。

新增 `requestBlob(path, options): Promise<BlobPayload>`（`lib/api.ts:282`，
`BlobPayload = { blob, disposition }`，:221）作为下载唯一入口：
复用同一套 session/CSRF/401/错误边界，遥测 phase 记 `binary`，
把「传体慢」和「响应头慢」分开（`headersMs` vs `durationMs`）。
在此之前 `binary` phase 在白名单里但**全 web 零发射**。
材料下载、账本导出、汇总 docx 都用它，不要再各自 `request<Response>` + 手搓 blob。

### 11.20 `<details>` 探针坑：程序化 `open = true` 之后再点 `summary` 会把它关掉

finance 验收探针先对全部 `.rb-finance__batches` 设 `details.open = true` 收集链接，
随后又 `.locator('summary').click()` 想「展开」第一个——那一下是** toggle 成关闭**，
于是里面的按钮 `element is not visible`，30s 超时。
**这是探针错，不是应用缺陷。** 要展开就 `evaluate(node => { node.open = true })`，
不要对已知状态的 `<details>` 盲点 summary。

### 11.21 财务工作台（finance）已验收 + 跨域符号已收敛

主代理实测（finance Agent 撞 150 回合上限后接管）：
`tsc --noEmit` exit 0、scoped eslint exit 0；
`/tmp/fin-a.mjs` **19/19**（tab href、四个 filter、状态六项、全选、bogus view 回落）；
`/tmp/fin-b.mjs` 五主题 × {375,768,1280,1920,375/sheet,1280/drawer} **30 项溢出全 0**，
0 应用控制台错误、0 应用 CSP 违规、0 内联样式、0 字面色值，
五主题 accent 实测 rgb(185,28,55)/(23,95,157)/(23,104,79)/(103,68,165)/(130,87,11)；
`/tmp/fin-d.mjs` **6/6**（条目来源抽屉、原件预览新标签、关闭恢复、记录页批次控件、
抽屉标题带主语、只读不改共享 fixture）。
`/tmp/fin-c-readonly.mjs` **12/12**（把 fin-c 在写操作前截断得到的只读版）：
stale-response 守卫（首个响应延迟 4s，第二个先到；4.5s 后仍是 FRESH，STALE 不回灌）、
到账／活动／终审改单／打款四个抽屉的必填校验都**不发 POST**、
四个草稿守卫「继续编辑」保留输入、「放弃修改」真正关闭，
末条 `no-shared-write` 逐字节比对 before/after payload 且业务 POST 为 0
（全程只有 3 条 `/api/telemetry/client`）。0 应用控制台错误、0 应用 CSP。
`/tmp/fin-c.mjs` 的写半段（activity-save、re-edit save、payment-confirm-and-save）
**仍会改合成 fixture，必须等 summary/ledger/form 三个 Agent 落地后再跑**。

收敛已做（`finance/model.ts`、`finance/finance-api.ts`）：
`FINANCE_TABS` / `financeRowKey` / `financeSelection` 改为从
`@njuredcross/shared/reimbursement-finance-contract` re-export，
`FINANCE_VIEWS` 由 tabs 派生；`moveItems` / `registerFunding` / `payItems` /
`operationKey` 上移到冻结 `_reimbursements/api.ts`，finance-api 只保留
finance 投影自己的带类型读端点。收敛后 tsc/eslint 仍 exit 0。
**尚未收敛**（等在途 Agent 落地，避免打断它们的 import）：
`queue/checks.ts` 的 `createInvoiceChecks`/`invoiceCheckSummary`、
`queue/model.ts` 的 `evidenceAmountCents`、`queue/payment-drawer.tsx` 的直连 `request()`。

### 11.22 报销域三条最容易静默错的契约（详见 CONSOLE_REIMBURSEMENTS_SPEC §4）

- `SummarySettlement.amount` 是**元字符串**（≤2 位小数），服务端转分
  （`lib/reimbursements/local-summary.js:87-89`）。发分会被正则拒绝。
- `/console/reimbursements/summary` **也是 dispatcher**：无 `?activity=` 且
  `financeWorkspace===true` 时原生渲染 finance 的 activities tab。
  验收必须用 `?activity=RB-ACT-03`；web 侧批准偏离为 `router.replace('?view=activities')`。
- 两个同名 `PaymentDrawer`：`queue/payment-drawer.tsx:28` 是**单笔**登记（ledger 行内用），
  `finance/payment-drawer.tsx:31` 是**批量**对话框，签名不同，别拿错。

### 11.23 `telemetryRoute` 词表原先不含报销域，整个域的 route 维度是塌的（已修）

`public/app/shared/telemetry-route.js` 是**封闭词表**：不在表里的段一律变 `:id`。
词表早于报销域，所以第一次拿到 `binary` 实证时 route 是
`/api/:id/:id/:id/:id/:id` —— 慢导出和慢审核在 route 维度上无法区分。
这是**原生既有缺口**，不是迁移引入的。

已按 `public/app/shared/reimbursements-api.js` 的权威端点清单补入 19 个静态段
（`reimbursements config finance move summaries funding payments mine bundles
analyze requests resubmit edit payment ledger material-packets activities
original export`；`review/preview/archive/submit` 本来就在表内）。
`packages/shared/src/telemetry.js:14` 直接 import 同一个文件再 re-export，
**没有第二份副本要同步**。

验证：`test:node` / `check:browser-contracts` / `lint` / shared `npm test` 四门 exit 0
（`tests/observability.test.mjs:13,57` 与 `attendance-reminder.test.mjs:37` 的掩码断言不受影响）；
`/tmp/bin-a.mjs` 重跑 **4/4**，route 变成
`/api/reimbursements/bundles/:id/original/:id`，`binary/success`(1207.8ms) 与
`binary/http`(500) 各一条，key 白名单不变、0 条 PII。

**加词表只能加静态路径常量。** 任何来自记录 ID、文件名、用户文本的段都必须继续落 `:id`。

### 11.24 ledger 的 8 个状态与 queue 的 7 个**不是重复**，不要合并

`ledger/model.ts:70` 的 `LEDGER_STATUS_OPTIONS` 与 `api.ts:245` 的
`REVIEW_STATUS_OPTIONS` 看起来像同一份枚举的两个副本，实际是**两套词表**：

| | ledger（8 项） | queue（7 项） |
|---|---|---|
| `approved` 文案 | `待打款` | `复审通过／待打款` |
| `legacy` | 有（`旧流程待核查`） | **无** |
| 顺序 | 全部 → pending → final_pending → initial_returned → returned → approved → paid → legacy | pending → initial_returned → final_pending → returned → approved → paid → 全部 |

ledger 那份逐字对齐原生 `public/app/console/pages/reimbursement-ledger.js:14-16`（含顺序）。
**合并任何一边都会破坏 parity。** 这不是待收敛的漂移。

### 11.25 上传契约（fan-out 前冻结）：`request()` 没有错，错的是 web 还没有上传原语

`CONSOLE_OUTREACH_SPEC.md` 的 **D21 是误判，不要据此改 `lib/api.ts`**。
它声称「`ok:false` 的部分成功在 web 会抛异常、原生却 resolve」。取证：
`web/lib/api.ts:122` 与 `public/app/core/api.js:122` **逐字相同**
（`if (!response.ok || payload?.ok === false) throw new ApiError(...)`），
通用 `request()` 两侧都抛。部分成功 resolve **只存在于四个 XHR 上传助手**，
而且四者语义互不相同：

| 助手（`public/app/core/api.js`） | load 判定 | 语义 |
|---|---|---|
| `uploadAttachment` :781（load :803） | `2xx && payload?.ok` :806 | **单张严格**：`ok:false` 即 reject |
| `mediaUpload` :831（load :871） | `2xx && payload` :875 | **部分成功 resolve**，`failed[]` 交调用方逐条回显 |
| `mediaUploadDirect` :902（load :923） | `2xx` :926，**完全不看 payload** | 跨源 seafhttp，成功固定 `resolve({ok:true})`；非 2xx → code `njubox_upload_failed` |
| `showcaseBatchUpload` :944（load :967） | `2xx && payload` :971 | 同 `mediaUpload` 的部分成功 resolve |

**移植时不能用一个通用上传器覆盖这四种判定。** 尤其 `mediaUploadDirect`：
`withCredentials=false`、不带 CSRF、不带 cookie（:900、:907），
`traceUpload(xhr, '/api/public/media/direct-upload', false)` :906 —— 上报的 route 是
**领票据的本源路径常量**，不是跨源 `uploadUrl`；`sameOrigin=false` 时**不铸 clientTrace、
不发 `X-Client-Trace-ID`**（跨源带自定义头会触发预检）。

其余必须逐字保留的点：

- **进度是百分比整数**：`onProgress(Math.min(100, Math.round(loaded/total*100)))`
  （:795、:857、:915、:958）。`mediaUpload` 另有不可计算长度时的逐文件累计分支 :858-861。
  web 现有 `RequestOptions.onProgress?: () => void`（`lib/api.ts:109`）**无参、只在响应头到达时调一次**，
  语义完全不同，上传原语必须自带 `(percent: number) => void`，不要复用它。
- **`traceUpload`（:766-780）**：phase **`upload`**（不是 `api`）、method `POST`、
  outcomes `{load:'success', error:'network', abort:'aborted', timeout:'timeout'}`，
  `status>=400` 覆写为 `'http'`；`durationMs` 钳到 30 分钟；`requestId` 取响应头 `X-Request-ID`；
  监听全部 `{once:true}`。
- **三种失败各有 code**：`aborted`（用户取消）/ `offline`（连接中断）/ `timeout`（浏览器层超时），
  status 一律 0。`isRetryableUploadError` 正是靠 code 把 `aborted` 从「status 0 可重试」里摘出来。
- **幂等**：`clientUploadId` 随 form 走（:843-844），网关 504 后重试同一张服务端返回上次结果。
  重试逻辑必须复用同一个 key，否则重传会多出一张。
- **401 要 `setSession(null)`**（:810、:879、:975），与 `request()` 一致。

重试判定已转发冻结：`@njuredcross/shared/upload-retry`
（源 `public/app/core/upload-retry.js`，6 个导出，纯函数）。
`UPLOAD_AUTO_RETRIES=2`、`UPLOAD_RETRY_DELAYS=[2000,5000]`、
**`UPLOAD_TIMEOUT_MS = 30*60*1000`（30 分钟）** —— 源文件 :22 的注释「给到 120 秒」是**过期文案**，
导出值与 `traceUpload` 的钳位都是 30 分钟，以值为准。
`isMetadataOnlyFailure` 为真时 UI 必须从「重试」切到「等管理员补录」：
字节已存住，重传只会把同一份几十 MB 再发一遍再失败一次。

### 11.26 web 已不再直连 `public/`：显示层四个模块全部走 shared 转发

13 处 import（12 个文件）从 `../../../public/app/...` 改为 `@njuredcross/shared/*`。
新增三个四件套 + 扩展一个：

| 转发 | 源 | 备注 |
|---|---|---|
| `shared/format` | `core/format.js` | 30 个导出，**故意不含 `statusTone`** |
| `shared/task-route` | `console/task-route.js` | 命令面板／通知抽屉／总览「下一步」共用同一深链接解析 |
| `shared/profile-completeness` | `shared/profile-completeness.js` | 仅报名身份；会员资格与权限绝不从这些字段推导 |
| `shared/activity-taxonomy`（扩展） | 同名源 | 补 `ACTIVITY_FEEDBACK_FORMS`、`ACTIVITY_FEEDBACK_ANSWER_LIMIT` |

`statusTone` 缺席是**有意的**：它经 `shared/status-tone` 转发，那里把它与 `statusFor` 配成一对。
一个映射两个入口会让 tone 词表漂移。`test/display-forwards.test.mjs` 断言
`format` 的导出表面 === 原生表面减 `statusTone`，且**每个函数是同一引用**。

顺带删掉两处只因原 import 无类型才需要的 cast
（`shell/profile-reminder.tsx` 的 `as string[]`、`shell/feedback-drawer.tsx` 的本地
`FeedbackFormSchema` interface 与 cast）。

**`missingProfileFields` 的 admin 回落不要想当然**：已验证的 platform/super admin 缺 `studentId`
时可用邮箱 local part 顶替，但**仍须过 `/^\d{6,20}$/`** —— `staff@nju.edu.cn` 依旧缺「学号」，
只有 `20260001@nju.edu.cn` 这类数字邮箱才免填。第一版测试按「verified admin 一律免学号」写，
105/106 失败，是**测试前提错**，不是转发缺陷。

验证：shared `npm test` **111/111 exit 0**；web `tsc --noEmit` exit 0；
root 与 web scoped eslint exit 0；`/tmp/fwd-smoke.mjs` 7 条路由全 200、0 CSP、0 pageerror。

### 11.27 报销 cross-checks 已单源化：本地 port 删除，五个类型改 alias

`queue/model.ts` 曾自带一份 130 行 `crossChecks` + `normalizeName` + `verdict` +
`evidenceAmountCents`，而 `summary/model.ts` 早已走 shared，且
`CONSOLE_REIMBURSEMENTS_SPEC.md:265` 明确要求走 shared。已删除本地实现（474 → 309 行），
`bundle-details.tsx` 改调 `reimbursementCrossChecks(request, bundle, analyses)`；
`review-drawer.tsx` / `initial-editor.tsx` 改从 shared import `evidenceAmountCents`。
五个类型全部改 alias，不再各自声明：

```ts
export type FieldReading = RecognizedField;          // shared/invoice-checks
export type PageAnalysis = SharedPageAnalysis;
export type CheckState = SharedInvoiceCheckState;
export type Verdict = CrossCheckVerdict;             // shared/reimbursement-cross-checks
export type CrossCheckGroup = SharedCrossCheckGroup;
```

**alias 之后 tsc 暴露 11 个被双 cast 掩盖的真实漂移**，处置原则是取证生产端而不是加 cast：
`lib/reimbursements/invoice-fields.js:165-172` 的字段工厂**恒发 `state`**
（`conflict` / `unknown` / `extracted`），所以 shared 的 `RecognizedField.state: string`
必填是对的，本地 `state?: string` 才是错的。`confidence` / `candidates` 虽然真实存在，
但 web 报销域无任何消费方（Grep 证实），**故意不写进 d.ts**。
`summary/checks.ts` 的 `toQueueState` 随之成为恒等函数并删除（73 → 52 行），
`api.ts` 收紧 `analyze → { analysis: PageAnalysis }`、`sources?: MaterialBundleSource[]`、
`analyses?: PageAnalysis[]`，两处 `as unknown as` 一并消除。

**`materialGroups` 有意保留本地 port**：shared `MaterialGroupFile extends
ReimbursementMaterialFile` **不含 `url`**，而 queue 的 `originalRow(file)`／预览／下载都依赖
`file.url: string`。收敛需要给 d.ts 加 `url?` 再在消费端 `?? ''` 兜底（为不可能场景加防御）
或重新引入 cast，两者都比 20 行分组逻辑的重复更糟。`finance/materials.tsx:80` 还有第二份，
待同一决定一并处理。

`sharedPaymentTotalCents` / `shareExceedsTotal`（本地 port 缺、shared 有）**只被服务端
`lib/reimbursements/*` 消费**，原生 UI 与 web 都不渲染，因此不是 parity 缺口。

验证：`tsc --noEmit` exit 0；10 个改动文件 scoped eslint exit 0；
`/tmp/rb-crosschecks.mjs` **10/10、0 应用控制台错误、0 应用 CSP**。
该探针在 Node 侧用 shared 函数对「stored + live analyze 合并」的 analyses 独立算 expected，
再与浏览器 badge 的 state/title 逐组比对——**不信任 UI 自报**。
注意合成分析器恒返回「未可靠识别」，所以合成数据下 verdict 全是 `unknown`；
这不影响结论，因为 `packages/shared/src/reimbursement-cross-checks.js` 是
`public/app/shared/reimbursement-cross-checks.js` 的**纯 re-export**，
判定逻辑与原生是同一份代码，探针要验的是接线（调用点／badge 顺序／label／message）。

### 11.28 Turbopack 会按内容哈希缓存 PostCSS 的 `@import` resolve 失败

新增嵌套 `@import` 时若目标文件尚不存在，resolve 失败会被缓存；**之后把目标文件补建出来，
`touch` 改 mtime 也不失效**——`/` 持续 11ms 返回 500，日志仍报
`Can't resolve './console-materials-applications.css'`，而 `ls` 证明文件就在那里。
唯一解法是**重启 dev 进程**。所以：新增 CSS 分片后先建齐全部 `@import` 目标，
再启动／重启 dev；遇到「文件存在却 500」不要怀疑路径，直接重启。

### 11.29 overlay 标题现在会同步（原先只有 body/footer 会）

`mountOverlay` 在 mount 时捕获 title/eyebrow/description，控制器只有 `setBody`/`setFooter`，
所以声明式 `<Drawer title={…}>` 的标题若依赖**打开之后才到达的数据**就会永久 stale。
受影响的不止一处：`review-drawer` / `payment-drawer` / `record-drawer` / `funding-drawer`
都用 `subject ? … : 回落` 的写法绕开它。

已修：`OverlayController` 增加 `setHeader({ title, eyebrow?, description? })`，
`useOverlayBridge` 增加一个依赖 `[props.title, props.eyebrow, props.description]` 的 effect。
原生 `public/app/ui/overlay.js` 只有 `setBody`/`setFooter`——它是命令式的，
调用方在数据到位后才 `openDrawer`，所以这个缺口是**声明式桥接引入的**，不是 parity 问题。

随之删掉 `finance.tsx` 的 `sourceCode` state 与 `RequestSourceDrawer` 的 `code` prop
（它们存在的唯一理由就是让标题在 mount 时已知），标题改为只依赖 `ready`。

验证：`/tmp/overlay-title.mjs` **5/5、0 应用控制台错误、0 应用 CSP**。
探针把 `requestDetails` 响应**扣住 2 秒**，先断言标题是回落值 `条目来源`，
再断言数据到达后变成 `条目来源 · BX-12A08845`，并确认 eyebrow 未被 header 同步冲掉。

**顺带取证（不是缺陷，不要改）**：`dispatcher.tsx:45` 的 `params.has('request')` 会把
`?request=<id>` 判给初审队列，因此持有 `initial` 权限的账号永远到不了
`finance.tsx` 的 `?request=` 深链接。原生 `reimbursements.js:20` 与
`reimbursement-finance.js:43` 是**同样的重叠**，web 是忠实移植。
该深链接只对没有 `initial` 权限的账号可达。

### 11.30 成功分支里 `close()` 必须先落 `busyRef`，否则浮层永久卡住

`protectDrawerDraft` 的 `canLeave` 第一行就是 `if (isBusy()) return false`
（`components/ui/overlay/draft.ts:70`，契约注释在 `:8`）。
在 `try` 里 `await` 成功后立刻 `close()`，`busyRef.current` 还是 `true`
（`finally` 尚未执行），于是**写入已经落库、flash 也弹了，抽屉却永远关不掉**。

已修两处：`_materials/stock/edit-drawer.tsx`、`_materials/applications/reject-drawer.tsx`
——成功分支改为 `markSaved()` → `busyRef.current = false; setBusy(false)` → `close()` → `onDone()`。

**不要改守卫去放行 busy**：那条规则是刻意的，防止提交在途时被关掉。
其余三个物资抽屉（transaction / availability / fulfilment）与 create-drawer
成功后 `setReceipt(...)` **故意留在打开状态**展示回执，它们不调用 `close()`，不是缺陷。

发现方式：浏览器探针「填理由 → 提交 → 等 `[role="dialog"]` detached」超时，
但后端 overview 显示该申请已变成 `审批不通过`。**先查后端状态再归因**，
否则会把「关不掉」误判成「写入失败」。

### 11.31 物资合成后端两处与生产不一致（已修，附生产出处）

1. **遥测 beacon 缺失**：`scripts/preview-materials.mjs` 原先没有 `/api/telemetry/client`，
   于是 beacon 落到会话/CSRF 门上返回 403。生产在通用 API 管线**之前**分派它，
   无会话、无 CSRF，只限流（`lib/http/request-middleware.js:103-106`）。
   已在 CSRF 门之前补 `204`，与 `preview-workflow.mjs:383` 同一行写法。
2. **Origin 白名单过窄**：原先只接受**本进程端口**的 Origin。strangler 预览里浏览器
   打到 Next dev 端口（3101），由它转发到合成后端（3124），Origin 带的是 dev 端口，
   于是**所有浏览器 POST 一律 403**（curl 不带 Origin 所以测不出来）。
   已改为只校验「是否本机」不校验端口：`/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/`。
   外部 Origin 仍然 403（已实测 `https://evil.example` → 403）。

**探针教训**：GET 不带 Origin，所以「curl 全绿」不能证明浏览器写入可用；
写路径必须用真实浏览器验收。

### 11.32 物资域切片所有权与已验收范围

CSS 早已按切片分好，**不要再以为 `styles/**` 是禁区**：
`globals.css:42` → `console-materials.css` → 再 `@import`
`console-materials-applications.css`（S2）与 `console-materials-flows.css`（S3）。
公众端物资广场是另一个文件 `styles/materials.css`，不属于管理端。
`.mt-*` **不是**「语义钩子、版式由原语承担」——见 §11.33，42 个类真的没有规则。
S2 用到的 `stack-*` / `row-*` / `t-*` 工具类均已存在（逐个核实过）。

已验收（`/tmp/materials-shell.mjs` **9/9**、`/tmp/materials-applications.mjs` **20/20**，
两者均 0 应用控制台错误、0 应用 CSP）：四区域常驻 + URL 可寻址、库存台账真实行、
扫码抽屉开→关→再开不泄漏 owner、任务队列四组真实计数（1/1/1/2）、
申请表格 5 行、`?filter=pending|overdue|checkout`、行点击进 inspector 侧栏（非 modal）、
不通过理由必填、成功后关闭 + 状态回写、出库单元格 `stopPropagation` 不连带打开 inspector。

**写探针会改合成状态**：`synthetic-pending` 一旦被不通过就不再属于 pending 组，
依赖它的断言下一轮会空。复跑前重启 3124 复位（纯内存）。

### 11.33 缺失 className 怎么测：对**产出 CSS**，不对源码 CSS

物资域三个切片写完后，S1/S2 的两份 sheet
（`console-materials.css` 544B、`console-materials-applications.css` 207B）
**都只有注释、零规则**；只有 S3 的 `console-materials-flows.css`（305 行）真有规则。
于是 `.mt-*` 与 `material-*` 共 **42 个类**在页面上完全没有版式。

测法（两轮，第一轮是错的）：
1. ❌ 扫源码 `app/styles/**/*.css` 找字面选择器 → 把 Tailwind 工具类
   （`flex-1` `size-4` `sr-only` `text-accent` `border-line` `rounded-control`）
   全报成缺失，因为它们是构建期生成的，源码里没有字面选择器。
2. ✅ 读 **dev 实际产出的** CSS，对每个类做边界匹配
   `new RegExp('\\.' + name + '(?![a-zA-Z0-9_-])')`。
   Turbopack 的产物路径是 **`.next-materials/dev/static/chunks/*.css`**
   （不是 `static/chunks/`，也不是 `static/css/`），本波实测两个文件：
   `web_app_globals_*.css`（318106B）与 `web_components_shell_shell_*.css`。
   结果收敛到 PRESENT(7) / MISSING(42)。

顺带证实两件事：
- `.t-h4` **已定义**（子 Agent 报告说未定义是错的，不要为它造重复规则）。
- `.t-num` **不存在**；数字角色是 `.t-data`（tokens.css:608，带 `tabular-nums`）。
  已把 `_materials/stock/inventory-inspector.tsx:66` 的 `t-h1 t-num` 改成 `t-h1 t-data`。

**纪律**：子 Agent 报的缺口数量是「它注意到的」，不是「实际有的」。
它报 5 个，实测 42 个；决定修复范围前必须自己量。

### 11.34 outreach 字典没有 shared 转发，parity 测试是唯一防线

`public/app/shared/` 没有 outreach 模块 ⇒ `_outreach/model.ts` 是**手写副本**
（CONSOLE_OUTREACH_SPEC §7.4），不能像别的域那样靠转发保证一致。
`packages/shared/test/outreach-contracts.test.mjs`（11 test）按权威分两类比对：

| 类别 | 权威 | 比法 |
|---|---|---|
| 服务端拥有 | `lib/attachment/{store,tasks,review}.js` | 直接 import，逐值 deepEqual |
| 前端专属 | `public/app/console/pages/{outreach,showcase}.js` 的字面量 | 括号深度扫描抽出 → `new Function` 求值 |

三个可复用的技巧：
1. **原生页 import 期就摸 `window`**，Node 里 import 会炸 ⇒ 只能读源码字面量。
   扫描器要处理引号与转义，并在锚点消失时 `assert.fail`，
   否则「声明改名」会让守卫静默变成 no-op。
2. **行为级比对**：board 的 `match` 是谓词，比 label 文本没意义。
   用 17 条 fixture（v3 chain 各分支 + legacy `planning:`/`creative:` 各分支）
   过六列，比对整个布尔向量。
3. **key 集合从服务端函数派生**：
   `[...deliverySummary.toString().matchAll(/case '([a-z_]+)':/g)]` ∪ `{'no_recipient'}`
   （第九个是 default 分支）⇒ 服务端增删状态时测试自动失败。
   tone 只允许 `danger` → `error` 一处翻译，并反向断言原生仍是 `danger`。

环境前提（都已核实，不要凭印象）：
- `model.ts` 可被 Node **类型剥离**直接 import（≥22.18；本机 22.23.3 实测 14 个导出全在）。
  `import type` 与 `as const` 被擦除；`@njuredcross/shared/*` 按**被导入文件自身**位置解析。
- CI 的 shared 测试只在 **`web` job / Node 24** 跑（`scripts/check-web.mjs` 第①步），
  不在 verify matrix 的 22/24/26 ⇒ 类型剥离假设安全。
- root `eslint.config.js` 只有 `js.configs.recommended` + TS/react-hooks，
  **没有** no-new-func / no-eval ⇒ 测试里 `new Function` 合法。
- 唯一副作用是 stderr 一条 `MODULE_TYPELESS_PACKAGE_JSON`（web/package.json 无 `"type"`）。
  **不要为消除它去加 `"type":"module"`**，那会牵动 next.config / eslint 的加载方式。

### 11.35 fan-out 期间**不要重启 dev**（会给别的 Agent 注入假 tsc 失败）

`next dev` 会自动改写 `web/tsconfig.json`，把 alternate dist 的类型目录追加进 `include`
（实测追加 `.next-console4c/types/**/*.ts`、`.next-console4c/dev/types/**/*.ts`、
`.next-materials/types/**/*.ts`、`.next-materials/dev/types/**/*.ts`）。
后果：**dev 进程一边编译半成品路由，一边把路由类型写进这些目录，而所有 Agent 的 `tsc --noEmit` 都读它们。**
在别的切片正在新建 `app/(console)/console/<route>/page.tsx` 时重启 dev，
会让三个无关 Agent 同时看到不属于自己的类型错误，白烧回合。

纪律：
- 波次在途时只做**只读**核验（scoped eslint、读盘、curl 合成后端）。浏览器验收与截图排在波次落地后。
- 补 CSS 后确实需要重启才能吃进（§11.28），但**重启时机要选在没有 Agent 写路由文件的窗口**。
- 提交前把 `include` 的 alternate-dist 追加项**还原**（`exclude` 两项可保留），否则把本地 dist 名写进源码。
- 增删路由后必须 `rm -rf web/.next web/.next-materials web/.next-console4c`；**不要同时跑两个 `next build`**。

### 11.36 CSS 缺口检测器的**三类**假阳性（判定缺口前必须读组件与原语源码）

`/tmp/css-gap-detector.mjs` 比对「域内 TSX 用到的类名」与「web/native 产出 CSS 里的类名」。
三类命中**不是**缺口：
1. **类名挂在共享原语上**：如 `.feedback-inbox` 挂在 `Panel`，原语已提供 border/radius/surface/overflow。
2. **Tailwind 核心工具类**：`.sr-only`、`.truncate`、`flex`、`flex-1`、`gap-1.5`、`size-2.5`、
   `hidden`、`items-center`、`text-error`、`text-ink-secondary` 等。
3. **`cn()` 正则把 import 字符串当类名**：检测器的 `'([a-z][a-z0-9_-]*…)'` 会命中
   `from 'lucide-react'` ⇒ 报出一个叫 `lucide-react` 的「类」。

2026-12-12 复跑 `_outreach`：109 个 token，PORTING GAPS 只剩 `.sr-only`，
NOT IN EITHER 11 项全是第 2/3 类 ⇒ **真实缺口 0**（console-outreach.css 926 行已补齐）。
另：`.lightbox*` 的几何在 **`console-support.css`**（与 `showcase.css`），不在 outreach 域表里。

### 11.37 跨切片 import 用**契约桩**串行预落，提交前 grep 零残留

多个切片互相 import 时，先启动的切片会因对方文件不存在而 tsc 失败。解法（活动域已用）：
- 主代理**串行预落**带 `// CONTRACT STUB — slice X replaces this file` 标记的最小桩，
  签名冻结、返回可见占位（不是 null），让所有切片从第一回合就能 typecheck。
- 共用 hook（如 `_activity/uncertain-action.ts`）**所有权收归主代理**，
  交给任一切片都会让其它切片无法 import。
- 用 props 传能力（`ActivityDetailProps.capabilities?`）**切断对别切片 hook 的依赖**。
- owning 切片**整文件替换**并删标记；主代理提交前 `grep CONTRACT STUB`，**残留即不收**。
- 相关路由**不入册** `CONSOLE_MIGRATED_ROUTES`，所以占位永远不会到达用户。

### 11.38 注册表接线归主代理（`routes.ts` 与 `dispatcher.tsx` 同一条纪律）

`OUTREACH_REGIONS`（`_outreach/dispatcher.tsx:100-112`）与 `CONSOLE_MIGRATED_ROUTES`
（`console/routes.ts`）都是**多切片共同需要的单点**。若允许每个切片自己改，
并行时必然争同一文件。裁定：切片只导出组件 + 在报告里给**逐行替换清单**，主代理串行落地。
（本文 §1.1 原把 `dispatcher.tsx` 判给 pipeline，与 `:89` 的「后续切片自己换」注释矛盾，已更正。）

配套两条小教训：
- **`useCssVars<T>` 的泛型要与实际挂载元素一致**。`useCssVars<HTMLSpanElement>` 挂在 `<i>` 上
  tsc **不报**（`RefObject` 的 `current` 协变可赋值），属类型谎言而非运行时缺陷；已改 `HTMLElement`。
- **改合成 ctx 的能力门有风险外溢**。给 ctx 补 `getEventAuthority` 会改变**其它域**的能力返回值，
  可能让已通过的验收（物资 47/47 等）失效。这类地基改动要放到独立端口 + env 开关下做，
  不碰 3121/3123/3124 的现有语义。

### 11.39 反驳子代理前把可达性链走完（2026-12-12，我错了一次）

研究 Agent 判 `pages/activity-management.js` 的唯一活 importer 是 `legacy-activity-workspace.js:19`。
我 grep 到 `activity-create-wizard.js:7` 也 import 它，就宣称 Agent 错了。
**再走一层**：create-wizard 的唯一 importer 是 `activity-center.js:17`，而
`activity-management-entry.js:4` 的 flag（`shared/registration-capabilities.js:2`
= `Object.freeze({unifiedWorkspace:true})`）恒真 ⇒ activity-center 不可达
⇒ create-wizard / create-steps **整条链死**。**Agent 原判正确，我的纠正错误。**

- **只看一层 importer 会把死代码认成活代码。** 判「活」要一直回溯到入口，且入口自身也要判活。
- **flag 门控的 fallback 不是「无人 import」**。activity-center 有人 import（entry 的 false 分支），
  它死在**常量 flag 恒真**。写裁定理由时要写对因由，否则下一个人会以为改个 import 就能复活它。
- **连带后果**：我给切片 B 的原生参照清单里混进了这两个死模块。
  **brief 里的参照清单也要过可达性链**，否则子代理会照着移植死代码。B 落地后须盘点。

### 11.40 「规格没抄」不等于「实现有缺陷」

outreach §9.2 悬置的最后一条是「board inspector 的 subtitle 与定义列表行序未逐字抄录」。
按字面读像是实现待补；实际逐行对照 `outreach.js:1066-1112` vs `board.tsx:116-180`
——**subtitle、四行定义列表同序、divider、摘要、无 review 的 notice 文案、publication 七行全部已一致**。
缺的只是规格文本，实现者当时已照原生落地。

**悬置项结案前必须先对照实现，不要默认它是待办。** 否则会重复劳动，
更糟的是可能「照规格重写」反而破坏已经正确的实现。

### 11.41 CSP 噪声过滤必须按 `msg.location().url`，不能按消息文本

第二波基线探针一度报 **每页 35 条 CSP 违规、13 页共 455 条**，且每页数字完全相同。
取证（`/tmp/csp-source-probe.mjs`，打印 `msg.location()`）后确认：
**35 条全部来自 `…/_next/static/chunks/0aq__next_dist_compiled_next-devtools_index_*.js`**
（34 条 :3159 + 1 条 :3208），应用代码 **0 条**。
devtools 自己注入一个无 nonce 的 `<style>`（`@font-face '__nextjs-Geist'`，1364 字节）
并给 `nextjs-portal` / `next-route-announcer` 写内联 style。

**CSP 违规消息的文本里不含来源 URL**，所以 `/next-devtools/.test(msg.text())` 永远不命中。
正确写法：

```js
const isDevtools = (msg) => /next-devtools/.test(msg.location()?.url ?? '');
page.on('console', (msg) => { if (isDevtools(msg)) return; … });
```

「每页违规数完全相同」是**单一全局来源**的指纹，不是页面缺陷的指纹 —— 见到这个形状先查来源再查代码。
另：`style-src-elem` 里同时出现 nonce 与 `'unsafe-inline'` 时浏览器会忽略后者，这是规范行为，不是配置错误。

### 11.42 活动详情分支的合成 fixture 映射（已取证，可直接用于验收）

`/tmp/classify-branches.mjs` 只用 shared 纯转发（`activity-projects` / `activity-stage` /
`activity-workspace` / `schedule-board-layout`）复刻 `activityBranch()`，对 3123 的
catalog（143 events → 36 projects）分类，产出 `/tmp/branch-fixtures.json`：

| 分支 | 数量 | 可用深链 |
|---|---|---|
| registry（分支 1） | 2 | `synthetic-253`（province-service）、`synthetic-254`（component-donation） |
| final-hours | 4 | `synthetic-160/167/174/181` |
| legacy（分支 7） | 30 | 见下三种名单内形 |

legacy 的三种名单内形都有 fixture：
- **parallel（scheduled）**：`synthetic-195`（4 场次）、`199`（2）、`209`（12）、`221`、`227`、`233`
- **ordinary / blood**：`BS-a7effac80e0f0af4d09fdeb7`（报名中）、`BS-392fe6aaf4f045ecbdbed9cd`（进行中）、
  `BS-76399cff3a6a6d0089e607c3`（时长审核）、`BS-7e2c0587feb9361b96692754`（已结束）
- **rosterPanel**：`synthetic-1`、`synthetic-8`、`synthetic-191`、`synthetic-192`、`synthetic-207`

⇒ 第二波两个新分支（1 与 7）**都能在合成后端上真机验收**，不需要补 fixture。
验收探针 `/tmp/smoke-activity-wave2.mjs` 覆盖 **14** 个深链（含 `rosterView=list`、
`scheduleTask=hours|checkins` 与 `/console/workflow` 别名）。

**fixture 修正**：`synthetic-193` 是**草稿行**，`?event=synthetic-193` 会被选择解析重定向成
`?draft=218c8115-…`，到不了 legacy 分支（`detail.tsx:74` 的 `if (row.draft)` 在 legacy 之前）。
单班次板改用**子班次 id** `synthetic-196`；另加 `synthetic-247`（进行中排班）。
实测**没有任何 scheduled project 的 `sessionCount===1`**，单班次只能由子班次 id 到达。

## 11.43 活动域 CSS 缺口：8 个 REAL 候选的逐条裁定（全部假阳性，已结案，勿再重推）

`/tmp/css-gap-activity.mjs` + `/tmp/classify-gaps.mjs` 在第二波落地中途复跑，仍是
**REAL 8 / HOOKS 34 / NOISE 18**，与第一波结案时一致 ⇒ 新落地的叶子没有引入新的结构性缺口。
8 个 REAL 候选在 `web/app/styles/**` 与 served CSS 里**都查不到定义**，但逐条看用法后全部是假阳性：

| 类 | 原生规则 | web 用法 | 裁定 |
| --- | --- | --- | --- |
| `position-editor__list` | `grid; gap:24px; min-width:0` | `positions-drawer.tsx:475` `+ stack-6` | ④ utility 完整表达 |
| `position-editor__item-head` | `flex wrap center between; gap12; pb16; mb20; border-bottom` | `:478` `+ row-3 row-wrap row-between mb-5 border-b border-line pb-4` | ④ 完整表达 |
| `position-editor__actions` | `flex wrap; gap8` | `:480` `+ row-2 row-wrap` | ④ 完整表达 |
| `position-editor__error` | `color:var(--error)` | `:450/:472` `+ t-caption text-error` | ④ 完整表达 |
| `position-editor__work` | `grid-column:1/-1` | `:579` `+ sm:col-span-2`（父栅格 sm 两列） | ④ 等价表达 |
| `success-mail-mode` | 单选卡片整套皮肤 | `success-mail-drawer.tsx:660` 是 **`name="success-mail-mode"`** | ①② 根本不是类名 |
| `blood-attendance-dialog` | `.…form-workspace{width:min(880px,100vw)}` | `service-records.tsx:1120` `openDrawer({width:880, workspace:true, className:'field-edit-dialog blood-attendance-dialog'})` | ⑤ 标记类；宽度由 `width` prop 表达，`field-edit-dialog` 已在 `console-activity.css:4532/4644` 有规则 |
| `blood-batch-entry` | `[hidden]{display:none!important}` | `blood-registration-board.tsx:518` **条件渲染** `batchEditing ? null : (<div …>)` | ④ 原生该规则只为压过 display 声明；web 不用 `hidden`，规则无对象 |

**方法论补充**：`blood-batch-entry` 这一类是「原生规则存在但 web 换了实现手段」——
检测器只比对「类有没有定义」，无法识别「规则的前提在 web 不成立」。
判定必须回到**用法**：`hidden` 属性 → 条件渲染、固定宽度 → overlay `width` prop、
布局声明 → utility。另：`success-mail-mode` 说明检测器仍会把 `name=` 的值收进来，
**看到 REAL 先确认它真的是 className 而不是同名字符串**。

## 11.44 声明式浮层断点换型泄漏（已修，双路径实证）

**缺陷**：`narrow ? Sheet : Drawer`（全库 **23** 个调用点）在跨断点时卸载旧组件、挂载新组件。
`declarative.tsx` 的卸载 cleanup 原先只 `setCloseGuard(null)`，**不摘 store entry**；
而 `mountOverlay` 是 `entries = [...entries, entry]` —— 无条件追加、无去重、无上限。
于是每次旋转/resize 都堆一层浮层 + 一层 scrim。

**为什么卸载不能走 `close()`**：`teardown()` 会调 `entry.onClose?.()`，
声明式桥把它映射成 `onOpenChange(false)` —— 会把**刚挂上的替代 surface 一起关掉**。
所以必须「静默摘除」：`detachOverlay(id)` 置 `entry.closed = true`（与正常 close 互斥，
`teardown` 首行 `if (entry.closed) return`）后直接过滤出数组，不跑守卫、不调 `onClose`、不做退场动画。

**实证（3102 + 3123，`/console/community/birthday` → 我的参与 → 加入项目）**：
- 修复前：overlays **1 → 2 → 3**，scrims 1 → 2 → 3，kinds `drawer → drawer,sheet → drawer,sheet,drawer`，标题全是「加入项目」。
- 修复后：每步 overlays=1 / scrims=1，kind 正确 `drawer → sheet → drawer`，0 应用错误。
- 正常关闭路径回归（`/tmp/overlay-close-probe.mjs`）：填脏 → 关闭 → **drawer+modal 两层**（「放弃未保存的修改？」）
  → 取消 → **仍是 1 层 drawer** → 再关闭 → 放弃修改 → **0 层** → 重开 → **1 层**。0 应用错误。

**探针方法论（四条，都踩过）**：
1. **Segmented 的项是 `role="radio"`**（radiogroup），`getByRole('button'|'tab', {name})` 返回 0 匹配。
2. **`IconButton label="关闭"` 只有 aria-label、没有文本**，`locator('button', {hasText})` 必然 0 匹配。
   两者兼得的写法：`page.locator('button:is(:has-text("X"), [aria-label*="X"])')`（role-agnostic）。
3. **CSS 逗号优先级**：`'.a, .b, .c input'` 只有最后一段带后代关系。必须 `:is(.a, .b, .c) input`。
4. **`/tmp` 在 macOS 是符号链接**，`find /tmp -maxdepth 1` **不下降**，会误判「子代理没写 handoff」。
   用 `/private/tmp` 或 `find /tmp/ …`（尾斜杠）。
5. 守卫确认浮层是 **Modal**，而抽屉 footer 也有「取消」—— 断言必须 scope 到 `.overlay-modal`，
   否则 `.last()` 的 DOM 顺序假设一旦变化就点错按钮。
6. **表单可能没有 text input**：JoinDrawer 全是 SelectMenu combobox + Radix checkbox（渲染成 `button[role=checkbox]`）。
   arm 草稿守卫要走 combobox 选项，不能假设有 textarea。

## 11.45 第二波（E / D1-aux / D2-inner）跨切片裁定

**① `decideRegistrations` 的 `decision` 联合放宽到含 `'reset'`（已改冻结 seam）。**
D2-inner 原本用三元绕过冻结函数直接发 `request`。取证链：`shared/roster-review.js:49`
的草稿映射含 `reset:'待筛选'` ⇒ reset 草稿可发布；`console/pages/activity-management.js:412`
把 `draft.decision` 原样交给同一条 immediate 发布路径；`:376` 的撤销路径已在发 `decision:'reset'`；
服务端 `lib/events/management-api.js:87` 只对 confirm/reject 计算 `immediate`，reset 交由
`w.stageRoster` 决定 ⇒ 接受。故 `roster-api.ts:519` 放宽为 `'confirm'|'reject'|'reset'`，
调用方收口成单调用，`request`/`eventBase` 两个 import 随之删除。**三种结果共用一个端点，不要重新拆。**

**② 离开守卫单槽覆盖（已修 `detail.tsx`）。** `setLeaveGuard`（`use-activity-workspace.ts:690`）
是单槽 ref、last-write-wins，而 React passive effect **子先父后** ⇒ 父级 `detail.tsx` 无条件装的
draft 专用守卫会覆盖 registry / legacy 子组件自己的守卫。非 draft 分支没有 `onDirtyChange` 通道
（只有 `:392` 的 DraftDetail 有），父守卫恒 inert 却仍然占槽。**修法：父守卫 effect 加
`if (branch !== 'draft') return;`，deps 加 `branch`。** 不改 `setLeaveGuard` 语义（多切片共用）。
E 在 `registry-detail.tsx` 内把守卫 effect 键到 `task` 的自修保留，与本修复不冲突。

**③ D2 §3.5 `needsApproval` 保存后置 true —— 采纳，属工作流安全修复。**
原生面板自己的正典路径 `activity-management.js:532` 传第四参 acknowledge 回调置
`needsApproval=true`，`:515` 用它禁用「立即发布」。但分支 7 的宿主
`legacy-activity-workspace.js:64-68` 的 `mutate` 只有三参 ⇒ acknowledge 被静默丢弃，
再靠 `onChanged()` 重挂把标记抹掉，结果「通知存成草稿后仍可立即发布」。
D2 保留 acknowledge 语义（与正典宿主 `activity-center.js:263` 一致），并在 status 推进时归零
来近似「写后重建面板」。**这是把分支 7 的丢标记缺陷修回面板本意，不要为了逐字 parity 改回去。**

**④ D2 §4.1 排班场次「选择导出周次」—— 走注入位，不接受降级（已完成）。**
`RegistrationDownloadButtonProps.selectWeeks` 注入位早已存在；缺的是宿主传值。
已在冻结 `LegacyRosterManagementProps` 加可选 `selectWeeks?: (event: CatalogEvent) => Promise<string[]|null>`
并在面板内透传给下载按钮（`legacy-roster-management.tsx:785`）。宿主传值见
`legacy-detail.tsx:1207`。**原先写的「剩余一步：把 `selectExportWeeks` 提到独立模块」已证伪**：
面板不 import 宿主，函数由宿主单向传入，不存在循环 import，无需提取。

**⑤ D2 CSS 落地时的三处改写（已落地，`console-activity.css` 末尾 D2-inner 段）。**
- §2.15 采纳方案 (a)：checked 态 `background:transparent` 会压掉房屋
  `data-[state=checked]:bg-action-primary`，故补 `color:var(--accent)` 让 Check 图标可见。
  **原生 `.check` 的 `padding:4px` 不移植**：房屋 Checkbox 是 18px 按钮内含 14px 图标，
  border-box 下 4px 内边距会把图标挤出去；改去边框 + `margin:0`（吃掉 `mt-0.5`）。
- §2.12 原生作用域 `.console .activity-center` 两个祖先在房屋都不发射，而
  `activity-roster-table--grouped` 只由 `legacy-roster-management.tsx:965` 产出 ⇒ 去掉前缀，
  靠源序压过 `.activity-roster-table td` 基线（同为 0,1,1）。
- §2.14 原生 `admin.css:855` 的 `.activity-person` 卡片基类在房屋是死规则（单一产出者且恒在表内），
  只保留仍生效的 `min-width:0; overflow-wrap:anywhere`。§2.23 的 `colgroup` 规则同样不落地（未产出）。

**⑥ 落地后核验（真实退出码）**：全 web `tsc --noEmit` = 0；八叶子 scoped eslint = 0；
`console-activity.css` 997 条顶层规则、**0 重复**、括号平衡；served globals chunk 已含全部新类；
缺口检测器 REAL 8 / HOOKS 34 / NOISE 18，与 §11.43 结案基线**完全一致**（8 个 REAL 全是已裁定假阳性）。

## 11.46 D1 CSS 收尾：跨文件层叠、祖先作用域真相、合成 fixture 的可达性边界

**① 跨文件层叠必须按原生 `<link>` 顺序推演，不能只看单文件。**
`public/index.html` 里 `activity-workspace.css` 是第 9 张、`activity-workspace-redesign.css` 是第 11 张。
≤960 时排班任务条同时带 `.activity-draft-toolbar`：
`activity-workspace.css:278`（0,2,0）先把它切成两列 grid，但 **`activity-workspace-redesign.css:1101`
（0,2,0，加载更晚）改回 `display:flex` 横向滚动**，于是 `activity-workspace.css:747` 的
`grid-template-columns` 与 `:748` 的 `grid-column` **在原生也是死声明**。
⇒ 原生 ≤960 最终态是横向滚动 flex 行，**不是三列 grid**。web 的 computed 与原生一致时不要「修」。
按钮最终值：`flex:0 0 auto`（redesign:1116）、`min-width:0`（:751 压过 :1116 的 max-content）、
`min-height:40px`/`padding-inline:16px`/`font-size:13px`（:891 是 0,4,0，压过 :751 的 0,3,0）、
`padding-block:6px`（:751）、`white-space:normal`（:947）。
**按字母序排样式表是错的**（`-`=0x2D < `.`=0x2E，会把 redesign 排到 activity-workspace 前）。

**② `shell.css` 是第二个 `<link>`，排在 globals 之后 —— 它的 unlayered 规则压倒所有页面 CSS。**
`web/components/shell/shell.css` 被 `portal-shell.tsx:19` 与 `console-shell.tsx:18` 双双导入。
症状：served CSS 明写 `.activity-detail{display:flex}`，computed 却是 `grid`。
根因是 shell.css 里与 `base.css` `@layer components` 逐字等价的 `.row-2/.stack-2/.stack-3` 重复声明
（unlayered ⇒ 赢过所有层）。**已删除重复声明并加 WHY 注释。**
全库唯一受影响冲突点：`_outreach/queues/media.tsx:98`。
**缺口检测器只查「类是否有规则」，查不出跨 sheet / 同 sheet 晚序覆盖** —— 这类缺陷必须用 CSSOM 遍历
（`CSSRule.LAYER_BLOCK_RULE` 递归 + `el.matches(r.selectorText)`）列出命中规则及其 layer 与所属 sheet。

**③ 祖先作用域在 web 的存在性（浏览器 DOM 计数确证，推翻四处旧注释）。**
- **发射**：`.console`（恒在 console 根）、`.activity-schedule-workspace`（parallel 工作区）、
  `.activity-legacy-workspace`、`.activity-legacy-content`、`.activity-schedule-tasks`、
  `.service-workspace`、`.field-attendance`、`.blood-attendance-workspace`、`.blood-registration-board`、
  `.source-registration-filters/-list/-card`、`.activity-pending-tasks`。
  `.blood-hours-list` 与 `.service-review-heading` 是 hours-embed.tsx:909/912 的**同一对父子**。
- **不发射**：`.btn`、`.spacer`（web 用 `.flex-1`）、`input[type=checkbox]`、`.service-position-legend`、
  `.panel__head`、`.activity-legacy-roster` 及其全部 `__*` 子类。
- 已把 console-activity.css 四处「`.console`/`.activity-schedule-workspace` 不发射」的**错误注释**改写。
  **re-scope 决定本身保留**（同元素超集 / 恒在根 / 结构保证的祖先，三种理由都成立），不回改已验收规则。

**④ 第十类 CSS 假阳性：类名只出现在 .tsx 的文档注释里。**
`.activity-legacy-roster` 唯一出处是 `legacy-roster.tsx:4` 的注释。缺口检测器从 `className=` 上下文
提取字面量时会把注释里的类名也算进去 ⇒ 报 REAL 但实际不发射。

**⑤ 合成 fixture 的账号与可达性（3123 全文核实）。**
`preview-workflow.mjs:286-311` 的 `applyPreviewAccount` 对**任意未知名字**走 fallback：
`username=该名字、role=platform_admin、全权限`，**纯 session 交换、不写任何数据**，
`GET /preview/account/admin` 可完全还原。Playwright 用 `page.request.get(...)` 与浏览器共享 cookie。
**全部 143 个合成活动的 `负责人账号ID` 都是 `synthetic-organizer`**，admin(`preview-admin`) 的
`approvalAccess.canReview=false` ⇒ **admin 永远看不到 `.activity-pending-tasks`**（忠实原生行为，非缺陷）。
用 `/preview/account/synthetic-organizer` 即可让 owner 匹配成立。
`/preview/account/synthetic-super` 可绕过 `event_scope_forbidden`（403），把可读活动从 59 提到 91。

**⑥ 配置字段是 `报名页配置`，不是 `config`/`配置`。**
`activityConfig`（use-activity-workspace.ts:196-204 / draft-api.ts:34-44）读 `event['报名页配置']`，
可能是 JSON 字符串。**按 `config` 键做 fixture 普查会恒得空结果**，据此下的「没有 generated_blood」结论是错的。

**⑦ 献血演示 fixture 在两个检出上都不可达 —— 预存在缺陷，不是迁移回归。**
`lib/events/workflow.js:404` 的 `detail(id)` 用 `one(all,row=>row._id===id,'活动')`，
重复即 `fail(409,'活动出现重复，需对账')`（:152）。实测 **143 个活动里 52 个 409，全部是 `BS-*` 献血源 id**。
**决定性对照**：同一组 flag 下，主检出（3125）与迁移 worktree（3123）结果**逐项相同** ——
143 总数 / 91 OK / 52 冲突 / 冲突 id 列表一致 / generated_blood=0 / archived=0 / 请假待审批=0。
后端官方入口 `GET /preview/blood-attendance?role=organizer`（`preview-workflow.mjs:372-377`）
302 到 `BS-76399cff3a6a6d0089e607c3`，`&history=1` 302 到 `BS-7e2c0587feb9361b96692754`，**两者都 409**。
web 侧把它正确渲染成 `[data-slot="error-state"]`，**不是渲染缺陷**。
⇒ **`.source-registration-card` 全家族、`.activity-pending-tasks` 内的表格密度、周日历 `.is-archived` 行
三组规则按原生逐字移植但现有合成数据无法触发**，如实记为未验收，不伪造结论。
修复献血源 seeding 属共享 preview/lib 改动，超出本迁移切片，留给 Owner 决定。

**⑧ D1 CSS 落地后的三门禁（真实退出码，全部与基线一致）**：
`console-activity.css` **1063 条顶层规则 / 0 重复 / final depth 0**；
served **恰好 2 个 css link**（globals 477318B、shell 17044B）；
缺口分类 **REAL 8 / HOOKS 34 / NOISE 18**，与 §11.43 结案基线完全一致。
浏览器验收（organizer，0 应用控制台错误 / 0 应用 CSP 违规）：
parallel 工作区三宽度 × 两 tab 的 workspace/content/taskbar/按钮/picker/filters/list/pending 全部与原生吻合；
info Modal 在 **synthetic-191**（非 parallel，有「活动信息查看」直接按钮）1440/720 两宽度全家族通过
（facts 三列→两列、head row/center→column/flex-start）。
**pressed 按钮的原生怪癖忠实保留**：`bg rgba(0,0,0,0) / border rgb(185,28,55) / color rgb(32,36,43)`。

## 11.47 偏离逐条裁决结案（D1-core #10 与 D2-inner 全部条目）

**① D1-core deviation #10：离屏按钮死代码（已修）。**
`legacy-detail.tsx` 的 `changeSourceRegistration` 用 `control: HTMLElement` 置
`disabled` / `aria-busy`。工具条（`:1451`）与献血看板（`blood-registration-board.tsx:654`）
传的都是真实 `event.currentTarget`，**只有 ObjectMenu 路径**用
`document.createElement('button')` 造了一个从不入文档的节点 —— 四处 DOM 写对它完全无观察效果。
裁决：**不删参数**（它是两个真实调用点共用的接缝），改为 `HTMLElement | null`，
菜单路径传 `null`，四处 DOM 写包进 `if (control)`。
`ToolbarControl.onClick`（`:216`）同步放宽；`changeSelectionRegistration` 保持非空签名
（实参恒为真实按钮，赋给可空形参合法）。`setBusy` 仍是唯一的忙碌真相。
验证：`tsc --noEmit` 与 `eslint components/console/_activity`（整目录）真实退出码均 0。

**② D2 §3.1 与 §4.1 在交接写就后已由主代理落地，本轮只复核，无需再改。**
`roster-api.ts:519` 的 decision 联合已是 `'confirm'|'reject'|'reset'`；
`legacy-roster-management.tsx:532` 已走 `decideRegistrations`，不再有绕过冻结接缝的裸 `request`。
`LegacyRosterManagementProps.selectWeeks` 注入位与宿主传值（`legacy-detail.tsx:1207`）见 §11.45 ④。

**③ 服务端事实更正：`reset` 共用端点，但永不立即发布、永不发信。**
交接 §3.1 写的「reset 草稿是可发布的」不够准确。逐字事实：
`lib/events/management-api.js:87` `const immediate=['confirm','reject'].includes(body.decision)&&body.immediate!==false;`
`lib/events/roster-review.js:147` `if(immediate&&['confirm','reject'].includes(decision))`，
`:132` 区域模式同样 `immediate=decision!=='reset'`。
⇒ body 里的 `immediate:true` 对 reset 被服务端忽略，落 `:157` 的 `save(event,review)` 草稿分支，
不触发 `:89` 的发信块。reset 的真正特权在 `:142`：`decision!=='reset'` 才要求先撤销暂定结果，
所以 reset 是**清草稿**决定（`shared/roster-review.js:49` 映射 `reset:'待筛选'`）。
web 与原生传同一份 body 是正确的，**不要**为 reset 另加 immediate 语义。
另：`stageRoster` 只在区域模式返回 `{completed,immediate}`，`mail`/`mailPending` 由
`management-api.js:95-96` 附加 —— 本地 `DecideResult` 投影按边界 cast 读取是必要的。

**④ D2 §3.2–§3.13 全部接受，理由归类。**
宿主刷新兜底（§3.2）、`now` 入参（§3.3）、本地 override 替代改父对象（§3.4）、
`needsApproval` 随状态推进归零（§3.5）都是「原生靠壳层重挂、React 不重挂」的等价补偿；
§3.6–§3.13 是房屋原语等价改写（校验气泡 / 精确 spinner / ref 镜像选择集 /
字符串 dep / status 兜底重算 / `setCssVars` 钳制 / 行类型扩展 / DOM 钩子差异）。
§4.2 `viewState/savedState/dispose` 与 §4.3 `reconcile/conflict` 属 `activity-center.js`，
分支 7 本就不调用，照抄保留矩阵形状，不在本切片补。

**⑤ D2 两处 CSS 裁决均已落地。**
§2.11 滚动钳制消费规则在 `console-activity.css:5525`（`min-height: var(--roster-min-height, 0px)`）；
§2.15 采纳方案 (a)，`:5602-5605` 透明底 + `color: var(--accent)`，
原生「行内勾选框无填充色」的观感与图标可见性同时成立。

### 11.48 shell.css 四条结构类重复的删除：完整 blast radius 与两处真修复

`shell.css` 曾重复声明 `.row-2 / .stack-2 / .stack-3` 的
`display / align-items / align-content / gap / min-width`。这四条已删除，
值由 `base.css:106-148` 的 `@layer components` 唯一提供（逐字相同）。
删除不是无害清理——它**改变了两处真实布局**，且两处都是朝原生方向修正。

**① 静态选择器普查有盲区，不能用来界定 blast radius。**
`/tmp/shell-blast.mjs` 解析 30 个 `app/styles/*.css` + `shell.css`，
找「选择器里出现 `.row-2|.stack-2|.stack-3` 且设置那五个属性」的 unlayered 规则，
得 6 条，逐条证明无影响。但它查不出**「元素带 `.row-2`，却被另一个选择器命中」**的情形。
真正的 blast radius 必须由浏览器算层叠，不能靠推理。

**② CSSOM 模拟历史层叠必须还原相对顺序。**
第一版探针把四条规则 `insertRule` 到 sheet **末尾**，报出 15 条 diff，
全是同一个 `span.row-2.phead__auth`（gap 4px vs 8px）——**假阳性**。
`.phead__auth{gap:4px}`（`shell.css:195`，在 `@media (min-width:1181px)` 内）
与被删的 `.row-2{gap:8px}`（原 `:52`）**在同一张 sheet**、同特异性 (0,1,0)，
源码顺序后者更晚 ⇒ 删除前该元素本来就是 4px。append 到末尾等于人为把 `.row-2`
挪到 `.phead__auth` 之后。修法：用 `sheet.cssRules[i].selectorText === '.spacer'`
定位原始锚点（`shell.css:51`），`insertRule(rule, anchor + 1 + k)` 插回原位。
**同一张 sheet 内部仍按源码顺序决胜；「哪张 sheet 最后加载」只解决跨文件那一半。**
原生对照：`public/styles/portal.css:131-142` 同样把 `.phead__auth{gap:4px}`
放在 `@media (min-width:1181px)`，桌面值也是 4px。

**③ 位置忠实探针查出的两处真 diff，都是 web 多挂了结构类。**
探针读 `now`（已删除）与 `withDeleted`（插回四条＝历史态）：

| 元素 | 历史态 | 删除后 | 原生 |
| --- | --- | --- | --- |
| `div.activity-blood-directory__shortcuts.row-2` | `display:flex` | `display:grid` | grid |
| `div.activity-detail.stack-3` | `display:grid` | `display:flex` | flex |

原生 ground truth（主检出）：
- `public/app/console/pages/activity-workspace-page.js:213`
  `h('div',{class:'activity-blood-directory__shortcuts'})` —— **没有 `row-2`**；
  `activity-workspace.css:476` 设 `display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px`。
- `public/app/console/pages/activity-center.js:201`
  `detail=h('div',{class:'activity-detail'})` —— **没有 `stack-3`**；
  `admin.css:810` 设 `min-width:0;display:flex;flex-direction:column;gap:20px`。
- 原生 `.row-2/.stack-2/.stack-3` 的 gap 只在 `base.css:268/269/286`，display 在同文件更早的组选择器里；
  加载序 base(3) → admin(8) → activity-workspace(9)，**没有任何晚期原生 sheet 重新声明它们**。

⇒ 历史态是 `shell.css` 作为**第二张 `<link>`、加载晚于 globals** 且 unlayered，
以同特异性压过了页面自己的 display 规则。删除后页面规则恢复胜出，与原生一致。

**④ 顺手去掉两个多余的结构类，让类名清单与原生逐字一致。**
`directory.tsx:232` 去掉 `row-2`、`detail.tsx:433` 去掉 `stack-3`。
两处 web CSS（`console-activity.css:2372-2377` 与 `:385-390`）本就是原生的逐字移植，
自带 display/gap/min-width，不依赖结构类。去掉后唯一 computed 变化是
shortcuts 的 `align-items` 由 `center`（来自 `.row-2`）回到 `normal`＝原生 grid 的 stretch。
没有任何选择器要求 `.activity-detail.stack-3` 或 `.activity-blood-directory__shortcuts.row-2`
复合形式（全 web CSS grep 零命中）。**留着它们才是陷阱：下次有人改壳层就会再次翻车。**

**⑤ 探针必须对「服务器死了」大声失败。**
本轮 3123 与 3102 先后撞 2h 后台超时被杀，探针照样跑完并打印
`TOTAL_DIFFS=0` / `SMOKE_EXIT=0` / 全部 marker 为 0 —— **典型 false green**：
68 次测量只成功 6 次（`measured=6 elements=24`），wave3 全部 18 个 target
`status=0 failedRequests=1 ERR_CONNECTION_REFUSED`。
两个脚本已加：启动前 `waitFor()` 轮询 backend 与 dev（各最多 90×2s），不可达即 `exit 2`；
结束时 blast2 断言 `measured === ROUTES.length * 2` 否则 `exitCode 3`，
wave3 断言每个 target `status===200 && !error && census` 否则 `exitCode 3`；
`finally` 的账号还原包 try/catch，避免还原失败掩盖真实退出码。
**读日志时必须同时看 `measured=`/`TARGETS_FAILED=`，不能只看 `*_EXIT=0`。**

**⑥ 本地 `/assets/*` 404 的 URL 已确证。**
探针收集到的 ≥400 全部是 `/assets/volunteers/*`（含 `optimized/*-320-*.webp`）、
`/assets/plaza/outreach-1.webp`、`/assets/plaza/materials-1.webp` 等。
根因是 monorepo standalone 布局下 **`web/public/` 不存在**，这些文件由原生 `public/` 服务，
本地 dev 无该映射 ⇒ 已知本地预览限制，不是回归，也不得据此隐藏页面板块。

### 11.49 utility-collision 全站审计，与 wave3 的第三次 false green

**① 审计要按「元素的类名组合」找，不能按「选择器文本」找。**
§11.48 的静态普查只问「哪条规则的选择器里出现 `.row-2`」，
漏掉「元素带 `.row-2`，但 display 由 `.activity-detail` 之类别的选择器决定」。
`/tmp/utility-collision-audit.mjs` 换成两步：
先从 30 个 `app/styles/*.css` + `shell.css` 提取**单类选择器且声明 display** 的规则（559 条），
再遍历全部 `.tsx` 的字符串字面量，找「同时含结构 utility 与这些类」的类名组合。
结果 40 处共存，其中 **8 处 display 不一致**（utility 与页面类想要的 display 不同）。
只有 7 处涉及被删的 `row-2/stack-2/stack-3`；`stack-4/stack-1` 那 6 处从来不在 shell.css 里，无需动。

**② 七处裁决：六处去掉 utility，一处刻意保留。**
去掉的依据一律是**原生同一元素的类名清单**，不是「看起来更干净」：

| web 位置 | 原生 ground truth | 裁决 |
| --- | --- | --- |
| `_activity/directory.tsx:232` | `activity-workspace-page.js:213` 只有 `activity-blood-directory__shortcuts` | 去 `row-2` |
| `_activity/detail.tsx:433` | `activity-center.js:201` 只有 `activity-detail` | 去 `stack-3` |
| `_activity/final-hours-detail.tsx:669` | `activity-final-hours-workspace.js:13` 只有 `activity-registration-content` | 去 `stack-3` |
| `_activity/registration-detail.tsx:857` | `activity-registration-workspace.js:18` 同上 | 去 `stack-3` |
| `_activity/running-detail.tsx:846` | `activity-running-workspace.js:186` 同上 | 去 `stack-3` |
| `(portal)/community/_community/copy-code.tsx:24` | 原生 `primitives.js:872` 的 `copyableCode` **只有 `row-2`** | 去 `row-2`，皮肤自足 |
| `_activity/registry-detail.tsx:537` | `special-registry-workspace.js:13` 逐字 `activity-registration-content stack-3 registry-stage-content` | **保留**：原生自己就带这个惰性 utility |

`.activity-registration-content` 的原生基规则在 `activity-workspace.css:26`（长行，`^\.x{` 形式的 grep 会漏）：
`padding:16px 18px;display:flex;flex-direction:column;gap:14px;overflow:auto;min-height:0;overscroll-behavior:contain`
—— **没有 `min-width:0`**。web `console-activity.css:1345` 是逐字移植，
所以 `stack-3` 只多给 `align-content:start`（nowrap flex column 上惰性）与 `min-width:0`（原生没有）。去掉即与原生一致。
`_activity/hours-submission-panel.tsx:246` 的 `hours-submission-panel panel stack-3`
与原生 `hours-submission-panel.js:14` 逐字相同，**不动**（`.panel` 给 display，`stack-3` 与之一致）。

**③ 两个 copy _widget 是 web 自创，皮肤即规范。**
原生全库没有 `community-copy-code` / `outreach-copy` 类。
`community.css:461` 与 `console-outreach.css:796` 的 `inline-flex` 皮肤此前一直被 shell.css 的 `row-2{display:flex}` 压住；
删除后皮肤才真正生效。**`console-outreach.css:803` 的 `.outreach-copy__btn` 原本没有 `gap`**，
间距全靠 `row-2` 提供 ⇒ 去 utility 的同时补 `gap: var(--s2)`，否则 code↔icon 的 8px 会丢。
外层 `.outreach-copy` 不需要 gap：另一个子节点是 `sr-only`（absolute，脱离流）。

**④ wave3 的 18/18 全绿是第三次 false green：9 个 target 测的根本不是目标页面。**
`/tmp/wave3-report.json` 里每个 target 的 `census.url` 显示，
请求 `?event=synthetic-195` 最终落在 **`?draft=2eda5a95-…`**，
headings 是「通知信息编辑 / 报名通知 / 基本信息」——那是**草稿编辑器**，不是排班并行工作区。
原因不是应用缺陷：`synthetic-195 / 196 / 199 / 253` **在 catalog 里根本不存在**，
应用正确地回退到草稿。受影响的正是本波新组件所在的那一整片 surface
（`blood-week-picker` / `hours-submission-panel` / `publication-panel` / `legacy-roster-management`），
所以「marker 全 0」不是「组件没渲染」，而是**压根没走到那个分支**。
⇒ 探针必须断言 **URL 保真**：请求里带了 `event`，落地 URL 就必须还带着它；丢了即 hard fail。
`synthetic-247 → synthetic-244` 是另一回事（家族归一化），单独记为 `RESOLVED` 警告而不是失败。

**⑤ 真实 fixture 地图（`/tmp/fixture-classify.mjs`，直接 import 原生 shared 谓词，不靠猜）。**
catalog 共 **147 行**（95 个 `synthetic-N` + 52 个 `BS-*`）。用
`scheduledSession`（`schedule-board-layout.js:3`）、`specialActivity`、`activityStage`、`supportsHoursSubmission` 分类：

- **scheduledParallel 72 行 / 7 个家族**：`212-217` 校医院体检、`226-241` 校医院疫苗接种、
  `244-251` 校医院体检（历史类型）、`254-261` 校内服务排班、`264-265` 已开始排班（进行中）、
  `268-269` 已结束排班、`274-305` 省红会组宣部值班（30 行 / 3 个周次，最适合验周次选择器）。
  **全部 `supportsHoursSubmission === false`**（谓词排除 `special.week`）⇒ 排班场次上永远不会出现时长表提交面板，这是原生行为。
- **generatedBlood 52 行**：全是 `BS-*`、全 `stage=hours`、全 `已结束`，且全部 409（§11.47 的预存在 fixture 缺陷）。
- **registry 2 行**：`synthetic-270`（province-service）、`synthetic-271`（component-donation）。
- **ordinaryHours 21 行**：`synthetic-1 / 8 / 208 / 209` 等，`hours=true`，是时长表提交面板唯一可达的地方。
- 状态分布：报名中 81、进行中 10、已结束 53、待审核 2、草稿 1。**`可发布`（stage `ready`）0 行** ⇒ PublicationPanel 的 `ready` 分支本地不可达。

**⑥ 分支路由（`detail.tsx:68-83` `activityBranch`）决定了每个 marker 该在哪出现。**
registry 类型 → `registry`；`row.draft` → `draft`；
`待审批/草稿 + workspaceSubmission` → `approval`；`报名中 + approval.mode==='workspace-regional' + !scheduled` → `registration`；
`进行中 + workspaceSubmission + !scheduled` → `running`；`时长审核/已结束 + workspaceSubmission + !scheduled` → `final-hours`；
**其余一律 `legacy`** —— 所有 scheduledSession 都因为 `!scheduled` 不成立而落到 legacy，这正是并行工作区。
`HoursSubmissionPanel` 挂在 `renderService(kind)`（`legacy-detail.tsx:1218`）里，
**只有 `?scheduleTask=hours|checkins` 才会调用**；`PublicationPanel`（:1568）要 `stage==='draft'||'ready'`。
⇒ 验 `PublicationPanel` 用 `synthetic-159`（stage draft）。
**`HoursSubmissionPanel` 用 `synthetic-1&scheduleTask=hours` 是错的**——见 §11.50，该组件在本地 fixture 集里不可达。

**⑦ wave4 的两道新断言。**
`/tmp/smoke-activity-wave4.mjs`：23 个 target（super 18 + organizer 5），全部 id 已对 catalog 核实；
每个 target 声明 `expect` 标记列表，**任一为 0 即 hard fail**（`MISSING:`），
`event` 参数丢失即 `EVENT_DROPPED` hard fail，家族归一化记 `EVENT_RESOLVED` 警告。
沿用 §11.48 的 preflight 与 `TARGETS_FAILED` 汇总。

### §11.50 wave4 的三个失败全是探针期望写错；`HoursSubmissionPanel` 在本地不可达（已穷举证明）

**① `rosterView` 缺省是 list，不是 board。**
`legacy-detail.tsx:314` 逐字 `const bloodView = searchParams.get('rosterView') === 'board' ? 'board' : 'list';`
⇒ wave4 的 `parallel-board`（不传参）与 `parallel-list`（传 `list`）**测的是同一个面**，census 完全相同。
看板要显式 `?rosterView=board`。另有两个独立视图开关：
`hoursDefault = scheduledSession(baseEvent) ? 'board' : 'list'`（:315），`?hoursView=` 覆盖它；
`parallelTask` 由 `?scheduleTask=` 决定，缺省 `registration`，`bloodWeekArchive` 时强制 `hours`（:321-325）。

**② `.activity-roster` 只属于 `LegacyRosterManagement`，不属于 `LegacyRosterPanel`。**
两个组件名字像、类名完全不同：
- `legacy-roster-management.tsx:784` → `.activity-roster`（非并行的普通名单，`legacy-detail.tsx:1204`）
- `legacy-roster.tsx:613` → `<Panel title="报名与请假">` + `.legacy-roster__facts/:579 __filters/:619 __batch/:711 __group/:718 __session`（并行列表视图，`:1152`）

⇒ 并行列表视图断言 `.activity-roster` 必然为 0。正确断言：`.legacy-roster__filters` + 文案「切换为排班看板」；
看板视图断言 `.blood-registration-board` + 文案「切换为列表」。

**③ `?scheduleTask=` 只驱动并行分支。**
`legacy-detail.tsx:1528-1539` 的三元链：`parallel` → 按 `parallelTask` 分派；
否则 `stage==='registering'` → `renderRegistration()`；`running` → `renderService('checkins')`；
`hours|ended` → `renderService('hours')`。
`synthetic-1` 是 registering ⇒ 无论 `scheduleTask` 传什么都停在「报名管理」。这是忠实行为，不是缺陷。

**④ `HoursSubmissionPanel` 的可达性：0/37（穷举，用原生谓词）。**
`/tmp/hours-reachability.mjs` 直接 import 主检出的
`activityStage`/`stageLabel`/`workspaceStage`/`activityProjects`/`scheduledSession`/`supportsHoursSubmission`，
复刻 `activityBranch`（detail.tsx:68-83）与行 stage 派生（use-activity-workspace.ts:294-303），对全 catalog 求解：

```
catalog rows=147  projects=37
branch tally: {"legacy":30,"final-hours":4,"running":1,"registry":2}
HOURS_PANEL_REACHABLE=0
```

结构性原因（两条同时成立才挂得上，本地无一满足）：
- 面板要 `supportsHoursSubmission(event)===true`，但**所有 parallel 项目都是 false**（排班/献血源全被谓词排除）；
- 非 parallel 项目要走到 `renderService` 就得 stage 是 running/hours/ended，
  但**本地所有 running/hours/ended 的普通活动都带 `workspaceSubmission:true`**，
  被 `activityBranch` 提前分派到 `running`/`final-hours` 分支，那两个分支不挂这个面板。

**原生同构**：`hoursSubmissionPanel` 在原生只有两个调用点——
`legacy-activity-workspace.js:310` 与 `activity-center.js:585`（`showRecords` 内，kind 为 checkins/hours 时）。
两者都是 legacy 面（一个是抽出的模块、一个是内联老实现），web 合并成 `legacy-detail.tsx:1245` 一处。
`activity-running-workspace.js` 与 `activity-final-hours-workspace.js` 的 import 清单里**都没有**它。
⇒ web 单点挂载忠实；不可达是 fixture 覆盖缺口，与 `.source-registration-card`、`ready` 发布分支同类。

**⑤ 试图驱动 fixture 的三次尝试（已按 ≤3 规则换路径）。**
`stop` 端点（`workflow-api.js:776`）是唯一能把状态推到「停点」的入口，而 `activityStage` 把停点映射成 running。
实测 `POST /events/synthetic-209/stop`：先 403 `csrf_failed`（需 `x-csrf-token`，取自 `/api/auth/session` 的 `csrfToken`），
补 token 后 409 **「只有已开放的献血车班次可以停点」**。普通活动没有 start 端点，
报名中→进行中在真实环境由日期驱动，本地无法用 API 造出来。
⇒ 结论：不改共享 preview/lib 就无法验证该面板的正向渲染；改为**反向断言**（在 registering 与 parallel 面上断言它必须不存在）。

**⑥ organizer 看到不同分支是权限忠实行为，且后端会裁剪 catalog。**
`synthetic-274`（省红会组宣部值班）的 `负责人账号ID` 是 **`synthetic-super`**，不是 organizer
（推翻早前「全部合成活动 owner 都是 synthetic-organizer」的记录）。同一 id 两个账号的 catalog 行不同：

| 字段 | synthetic-super | synthetic-organizer |
| --- | --- | --- |
| `负责人账号ID` | `synthetic-super` | `undefined` |
| `报名页配置.special` | `{v:1,type,rootId,week,cutoffMinutes:1440}` | `{type,rootId,week}`（**`v` 被裁掉**） |
| detail | 200 | **403 `event_scope_forbidden`** |

`specialActivity` 要 `v===1` ⇒ organizer 侧 `scheduledSession(274)===false`，
加上 detail 403，落到 `read-only` 分支：`information-detail.tsx:349`
`<Notice tone="neutral">当前账号无此活动的操作权限，仅可查看活动信息。</Notice>`。
页面标题出现「报名通知」是只读信息视图的一部分，**不是 draft 编辑器**
（`ActivityDraftForm` 的两个消费者是 `draft-detail.tsx:178` 与 `approval-detail.tsx:354`，都不是这里）。
⇒ 正确断言：`[data-slot="notice"]` + 文案「仅可查看活动信息」，并断言 `.blood-week-picker` **不存在**。

**⑦ wave5 的三道断言。**
`/tmp/smoke-activity-wave5.mjs` 在 wave4 的 URL 保真 + `expect` 之外加：
`expectText`（对 `document.body.innerText` 做子串断言，用来钉住视图状态）与
`expectAbsent`（标记必须为 0，用来钉住不可达组件与越权面）。
任一不满足即 hard fail。24 个 target（super 19 + organizer 5）。

### 11.51 wave5 全绿（24/24）；活动两路由入册；第五次「探针期望写错」的教训

**① 结果。** `ALL_TARGETS_PASS=24`、`SMOKE_EXIT=0`。
全 24 target HTTP 200；`pageErrors 0 / failedRequests 0 / cspEvents 0 / badDocuments 0`；
`nesting violations total = 0`；唯一 2 条 consoleErrors 是已知的 `BS-*` 409（预存在 fixture 缺陷，两检出一致）。
关键正向标记：`.blood-registration-board 3`、`.blood-schedule-card 42`、`.legacy-roster__filters 5`、
`.activity-running-workspace 1`、`.activity-final-hours-table 1`、`.special-registry-workspace 2`、
`.activity-pending-tasks 2`、`.blood-week-picker 10`、`.activity-legacy-workspace 18`。

**② 第四与第五次同类错误：`.activity-pending-tasks` 的归属。**
wave5 首轮唯一失败是 `super:leave-attention` 缺 `.activity-pending-tasks`——又是我自己写错的期望。
浏览器 per-target 计数取证：

| target | pending | running | final | legacy |
| --- | --- | --- | --- | --- |
| `legacy-checkins-panel`（synthetic-8） | 1 | 0 | 0 | 1 |
| `parallel-hospital`（synthetic-212） | 1 | 0 | 0 | 1 |
| `running-workspace`（synthetic-160） | 0 | 0 | **1** | 0 |
| `leave-attention`（synthetic-188） | 0 | **1** | 0 | 0 |

`.activity-pending-tasks` 只由 `legacy-detail.tsx:1461` 发射 ⇒ **只存在于 legacy 分支**。
188 走 `running`、160 走 `final-hours`（与可达性穷举的 `branch tally {running:1, final-hours:4}` 吻合）。
修法：把 pending 断言移到 synthetic-8；188 改断言 `.activity-running-workspace` + 文案「岗位请假待办提示」
+ `expectAbsent: ['.activity-pending-tasks']`；160 改断言 `.activity-final-hours-table`。改后 24/24。

**③ 第五次：裸 URL 相等断言忽略了桌面自动选中。**
`/tmp/nav-registry-check.mjs` 首轮报「rail did not land on /console/events」，
实际落在 `/console/events?draft=2eda5a95-…`。这是忠实行为：
`use-activity-workspace.ts:362` 注释逐字「Desktop only auto-selects; a phone keeps the directory visible (§4.2 step 2)」，
`resolveSelection` 复刻原生 :584-606 的六步。⇒ **断言 pathname，不要断言整个 URL。**

**④ 入册后的导航实测（`/tmp/nav-registry-check.mjs`）。**
`/console/events`、`/console/workflow` 已加入 `CONSOLE_MIGRATED_ROUTES`（`routes.ts`，主代理独占）。
从 `/console/overview` 点侧栏「活动管理」：
`document responses before=1 after=1`（**delta 0 ⇒ 真的是客户端路由，没有整页加载**）、
`.activity-v2=1`、`panels=5`、`aria-current="page"` 指向 `/console/events`、标题「活动管理」。
未迁移的「工作助手」href 仍是 `/console/agent`（未被误改成客户端路由）。
`/console/workflow?event=synthetic-254&rosterView=board` 冷加载仍渲染 `.blood-registration-board=1`。
`CONSOLE_IDLE_WARM` / `CONSOLE_DOCK_PATHS` / `CONSOLE_VIEW_ROUTES` 早已引用 `/console/events`，入册后自动生效。

**⑤ 方法论沉淀（五次同类错误的共同根因）。**
写断言前必须先读三样东西：**哪个组件发射哪个类**、**哪个 URL 参数驱动哪个分支**、
**该分支在本地 fixture 集里是否可达**。跳过任一步就会把「应用正确」读成「应用有缺陷」。
凡是新增期望，先用一次 per-target 计数 dump 取证，再写进探针。

### 11.52 一个 CSS 块注释里的 `*/` 让整站 500；新增全局 parse 门

**① 症状与根因。** 所有路由（含 `/console/login`）返回 500，dev 日志反复同一条
`CssSyntaxError: 5:28: Missing opening (`。源头是 `console-agent-editors.css:5` 的注释文本
`Structure (stack-*/row-*) and type roles (t-*) …`：`stack-*/` 里的 `*/` **提前关闭了块注释**，
剩下的 `row-*)` 变成真 CSS。列号 28 与 `row-*)` 的位置精确吻合。
修法：注释里写 `stack-N/row-N`，不要写 glob 形式的 `stack-*/row-*`。

**② 为什么一个切片能打死全站。** `globals.css` 用 `@import` 串起 43 张 sheet，
是**单点故障面**：任何一张语法错误都会让整份 bundle 编译失败，与路由无关。
⇒ 切片交付后必须跑一次全局 parse 门，而不是只跑本域 lint。

**③ 新增廉价全局门 `/tmp/css-parse-sweep.mjs`。** 遍历 `web/app` 与 `web/components` 下所有 `.css`
（跳过 `node_modules`/`.next*`/`out`），用 web 自己的 `postcss.parse` 逐张解析，
打印 `PARSE files=N errors=M`，并带 `if (files.length < 40) throw` 的自证下限
（防第八类错误「探针读到 0 个文件却报全绿」）。实测 **45 files / 0 errors**。

**④ Turbopack 缓存 PostCSS 失败，HMR 不恢复。** 修好源文件后 dev **仍返 500**，
日志继续重复同一条 `CssSyntaxError`（同 §11.28）。**必须重启 dev 进程**。
纪律：重启前先跑 parse sweep + 把在途切片的 `@import` 一次接好，避免二次重启
（§11.35：fan-out 在途时不要重启 dev）。

### 11.53 `/console/login` 端到端验收 60/60；第十至十三次「探针期望写错」

**① 结果。** `PROBE cases=60 pass=60 fail=0`、`PROBE_EXIT=0`，
0 应用控制台错误 / 0 应用 CSP 违规 / 0 media 失败。覆盖：匿名渲染与几何、空值校验、
成员账号分流到 `/me`（handoff flash）、admin 带 `?next` 落 `/console/events`、
外部 `next` 被拒落 `/console/overview`、已登录守卫离开 login、匿名 console gate 跳 login 带 next、
主题抽屉（5 主题 / 切换改 accent / 完成关闭）、mobile 390×844 全套几何。
截图 `/tmp/authlogin-desktop.png`、`/tmp/authlogin-theme.png`、`/tmp/authlogin-mobile.png`。

**② 四条 false red，全部是期望写错或环境缺件，应用零缺陷。**

| 期望 | 实测 | 取证 | 结论 |
| --- | --- | --- | --- |
| `.auth-back .ico` = 15px | 13px | `auth-bits.tsx:127` 与 `console-login-view.tsx:228` 都写 `className="ico ico--sm"` | 13px 正确；改断言为「带 `ico--sm`」+「13px」两条 |
| `--fs-body` === `'0.875rem'` | `'.875rem'` | CSSOM 序列化省略前导 0 | 改 `parseFloat(...) === 0.875` |
| 主题 radio = 5 | 7 | `theme-picker.tsx:55-69`：console surface 额外渲染「信息密度」Segmented（2 个 radio） | scope 到 `[aria-label="界面主题"]` |
| 三处 `Failed to load resource: 500` | asset 代理失败 | dev 日志 `Failed to proxy …3122/assets/… ECONNREFUSED` | **3122 静态服务没启动**，非应用缺陷 |

**③ 补齐本地三件套。** `next.config.ts:63-69` 的 dev 双源代理要求
`NATIVE_ORIGIN`（合成 API）与 `NATIVE_ASSET_ORIGIN`（**纯静态**服务）分别可达。
注释明写 assets 不能指向合成后端，否则会「合成生产缺失的托管影像、掩盖真实 fallback 链」。
新增 `/tmp/static-assets-3122.mjs`：root = worktree `public/`，含路径穿越守卫
（`resolve` + `startsWith(ROOT + sep)`）、目录返 404、MIME 表、`cache-control: no-store`。
启动后 probe 的 asset 500 全部消失。

**④ 探针骨架新增两条硬约束。** preflight 除 `waitFor()` 外，对静态服务做 **200 硬校验**
（`status !== 200` 直接 throw，不接受「起来了但返 404」）；
`/assets/*` 的 `Failed to load resource` 单列 `media` 桶并单独报告
（生产托管影像确实缺失，属 Owner 待决项）——既不算应用缺陷，也不静默丢弃。

**⑤ 第六次「后台通知 exit code 不可信」。** 命令写成 `cmd > log 2>&1; echo EXIT=$? >> log; tail …`
时 shell 的最终命令是 `tail`，通知报 exit 0 而真实 `PROBE_EXIT=1`。
**一律读日志里的 marker，不看通知的 exit code。**

### 11.54 fixture 后端跑错检出：`/api/auth/account` 的 404 是我自己造出来的

**① 症状。** 为 `/me` 验收探接口，`/api/auth/account` 返 404
`{"ok":false,"message":"合成界面测试不提供此接口"}`，一度记成「fixture 覆盖缺口」。

**② 取证推翻。** worktree `scripts/preview-workflow.mjs:404` **无条件**处理该路径
（未登录 401、非 GET/PATCH 405、否则 200 带完整 profile）。
但 `ps -o command= -p <pid>` 显示进程命令是 `node scripts/preview-workflow.mjs`，
而 **Bash 每次调用后 cwd 重置到主检出** ⇒ 启动命令没有 `cd` 到 worktree，
跑的是**主检出的 428 行版本**，其中该路径在 `:351` 被 `specialPreviewEnabled` 门控。
两份脚本行数 428 vs 507，fixture 面差异很大。

**③ 修法与教训。** 停掉旧进程，从 worktree 启动
`PORT=3121 PREVIEW_START_SIGNED_OUT=1 PREVIEW_CONSOLE_PHASE4C=1 PREVIEW_SPECIAL_ACTIVITIES=1 node scripts/preview-workflow.mjs`。
重启后 `/api/auth/account` **200**，返回 `realName:'合成测试同学'`、`emailVerified:true` 等完整字段。
⇒ **凡「fixture 不提供此接口」的结论，先确认后端进程跑的是哪一份脚本**
（`ps -o command=` + 比对两份文件行数 / grep 该路径）。
此前记录的若干「fixture 缺口」需要按这条重新核验，不能直接当作覆盖上限报给 Owner。

**④ 仍然为真的缺口。** `/api/public/media` 在**两份**脚本里都没有 handler
（全 `scripts/*.mjs` 只有 `smoke-v3-media.mjs` 这个针对真实后端的 smoke 测试引用它）
⇒ `/photos` 的影像库在本地只能验错误态，不能验有照片的库。
探针把它单列 `fixture` 桶并断言「错误态确实出现 + 有重新加载按钮」，
既证明错误处理正确，也不把缺件伪装成通过。

## 11.55 `/me` + `/photos` 端到端 85/85：两个真缺陷都在**冻结层**，不在切片里

修好后 `/tmp/me-photos-probe.mjs` 85/85（`PROBE_EXIT=0`），
`/console/login` 邻域门 60/60 无回归。两个缺陷都由**主代理拥有的共享文件**引起，
切片本身是对的——这条值得记住：页面报错不等于页面有错。

**① `lib/auth.ts` 的 `identity` 初值把「模块晚加载」误判成「换账号」。**
症状：`/api/auth/account` 明明 200 且 profile 完整，面板却渲染
「个人资料暂不可用 / 登录状态已变更，请重新打开个人中心。」，`.pf-form` 计数 0。
取证：在唯一抛出点（`auth.ts:153` 的 version 守卫）临时打点，拿到
`{"version":0,"profileVersion":1,...}`——请求发起时 version 是 0，回来时已是 1。
再在 `onSessionChange` 里打点：**整轮只触发一次**，而网络里有三次
`/api/auth/session`。⇒ 前两次 `setSession` 发生时 `auth.ts` 还没被求值，
监听器注册晚了；它第一次看到会话时 `identity` 仍是初值 `''`，
于是把「早已存在的会话」当成账号切换，`clearProfileCache()` 把 version 顶到 1，
正在飞的 profile 请求被判为过期。
原生不会这样：原生 boot 时所有模块同步求值，会话刷新一定在监听注册之后。
**Next 的代码分割让模块求值顺序不再保证**，这是迁移引入的真分歧。
修法一行：`let identity = getSessionState().user?.username ?? '';`
——从当前会话取种子，保留「不同账号不得读到上一个账号缓存」的真实不变量。

**② `components/ui/select-menu.tsx` 的原生 `<select>` 恒受控但 handler 可选。**
症状：控制台两条 `You provided a 'value' prop to a form field without an 'onChange' handler`。
定位过程走了两条弯路，都值得记：先怀疑 `ReadonlyField`（名字像、数量也刚好 2），
读源码发现它渲染的是 `<span>`，根本没有 input——**名字和相关性都不是证据**；
再想抓 React 组件栈，但 React 把 warning 放进 scheduler 回调里延迟打印，
`new Error().stack` 只有 `MessagePort.performWorkUntilDeadline`，没有组件信息。
真正定位靠**读 DOM 上的 React props**：遍历所有 input/textarea/select，
取 `__reactProps$*` 键，筛 `value != null && typeof onChange !== 'function' && !readOnly && type !== 'hidden'`，
一次命中 `select.select-menu__native[name=certificate]`。
根因：`SelectMenu` 自己维护 `current` 并恒写 `value={current}`，
却只把调用方可选的 `onChange` 透传；调用方走非受控用法时就触发 warning。
修法：原生 select 上永远给 handler，同步 `current` 后再转发调用方的 handler
（与 `choose()` 既有行为一致，不新增受控语义）。

**③ 第十四次「探针期望写错」：把 fixture 驱动的分支当缺陷。**
`upload controls mounted` 断言 `.dropzone` 存在，实测 0。
读 `upload-controls.tsx:114` 才发现 dropzone 由 `storageConfigured` 门控，
合成后端没有 media 配置 ⇒ 走的是诚实分支
`<Notice tone="info">云盘存储尚未配置，照片直传暂未开放。</Notice>`。
改成断言 `.photos-controls` + 两个 Field + 该 Notice + `.dropzone` 计数 0，
并在注释里写明「断言 dropzone 等于断言后端不存在的 fixture」。

**④ fixture 404 必须显式白名单分桶，不能笼统压制。**
`/me` 的参与记录/技能/温暖连接三个 tab 依赖的端点在 worktree 脚本里确实没有 handler。
先实测确认 `msg.location().url` **就是失败资源的 URL**（不是页面 URL），
再用一条只覆盖已 curl 核实过的端点的正则 `FIXTURE_ABSENT`，
把 response 与 console 两侧都归到 `fixture` 桶；名单之外一律仍算应用缺陷。
这样 96 条 fixture 缺口既不被伪装成通过，也不掩盖真错误。

**⑤ 探针防崩。** 首跑因 `locator.inputValue` 等不到元素抛未捕获 TimeoutError，
③—⑦ 节全部没跑、覆盖率断言也没执行——**单点崩溃会吞掉其余覆盖，看起来像「只失败了两条」**。
现在所有可能缺元素的读取走 `text/attr/value` 三个带 5s 超时 + `.catch` 的助手，
缺元素只让它自己那条断言失败。

## 11.56 路由覆盖 61/61；脱敏闭集补词；`/workflow-events` 缺整张样式表

**① 61/61 有了可核对的分母。** 之前「61 条」是数出来的，没有脚本。
`/tmp/route-inventory.mjs` 现在从 `public/app/main.js` 的 `defineRoutes([` 表取权威分母，
和 `web/app/**/page.tsx` 的实际路由、两套注册表三方对账：
`native=61 / page.tsx=62 / registered=59 静态 + 2 动态模式`，
缺页 0、未注册 0、注册表里没有而 native 没有的 0。

写这个脚本连踩两次提取器坑，都值得记：
- 锚点猜成 `const routes`，实际是 `defineRoutes([`。**先读声明再写提取器**，
  和 §11.55 的 `MIGRATED_ROUTES` 命中注释是同一类错。
- 路径推导 `rel.split('/').filter(s => !/^\(.*\)$/.test(s))` 保留了开头的空串，
  `join('/')` 已带一个 `/`，再前置 `'/'` 就成了 `//admin`，于是**60 条全部误报缺页**。
  加 `s &&` 过滤空串后归零。报「几乎全缺」时先怀疑推导，不要怀疑仓库。

**② 脱敏闭集是个真缺口，而且是 native 预存在的。**
`public/app/shared/telemetry-route.js` 是 native 生产与 web 共用的单一来源。
补词前：27 个已注册页面路由、94 个接口字面量塌成 `:id`。
`/materials/borrow`、`/materials/return`、`/materials/inbound` 报成同一个 `/materials/:id`，
慢的借用表单和慢的归还表单在指标上分不开——这正是 `docs/TELEMETRY.md` 要求的能力。
按域补词后页面 27→0、接口 94→2。

余下 2 条是 `/api/v1`、`/api/v2`，**刻意不收**：它们是 SeaTable 网关自有前缀
（`lib/events/registration-migration.js:28`），不是本应用的路由，后面跟的 dtableUuid 本就该脱敏。

补词只让**等于该词的字面段**通过，所以学号、UUID、验证码、token 照旧脱敏。
新增两个回归测试锁住这条不变量（`tests/observability.test.mjs`）：
一条断言新覆盖的路由各自独立，一条断言同样位置上的私有标识仍被掩码。
native 13/13、shared parity 187/187 无回归。

残留风险要如实说：事件 ID 是公开 slug（`preview-first-aid` 这种），
理论上某个 slug 恰好等于词表里的词就会漏过掩码。这不是本次引入的——
`preview`、`state`、`games` 早就在词表里——且 slug 本身是公开 URL，不涉私密数据，
只会让某个指标多一个维度值。

**③ `/workflow-events` 的 TSX 齐了，样式表整张没写。**
切片撞 150 轮上限，落盘 8 个文件（view 32.5KB）、`tsc --noEmit` 全站 exit 0，
但 `web/app/styles/portal-workflow-events.css` 不存在。
`/tmp/workflow-css-gap.mjs` 扫出 **84 个类在 web 侧零规则**：
65 个 native 有规则可移植（`booking.css` / `calendar.css` / `cube.css`），
19 个是切片新建组件（`booking-week-picker__*` 等）native 也没有，要新设计。

两个扫描口径教训：
- `.workflow-back` 在 web 里只出现在 `events-detail.css:74` 的**注释**里。
  扫 CSS 必须先剥注释，否则「有规则」是假的。
- 只扫 `web/app/styles/` 会漏掉 `web/components/shell/shell.css`，
  于是 `.spacer`、`.ico--sm`、`.sr-only` 被误报成缺口。扫描范围要覆盖全部 CSS 目录。

**「tsc 绿 + 文件齐」不等于页面能看。** 类型检查看不见 CSS 缺失，
这类缺口只有按类名对账才暴露得出来。

## 11.57 /workflow-events 功能验收 44/44；献血日历在本地 fixture 上不可达

`/tmp/workflow-events-probe.mjs` 44 断言全绿（PROBE_EXIT=0）：URL 保真、单 h1、
四种标题分支（含 `?week=soon` 走未校验值，与 native :130 一致）、返回链接、
刷新按钮、records-only 分支与日历链接、`records=history` 保参、
分类切换走 replaceState（history.length 10→10）、五主题换肤
（`--accent` #b91c37→#175f9d）、390 无横向溢出，各节 0 应用错误 / 0 CSP / 0 意外 HTTP。

### 三条 false red 的共同根因：断言没对着真实 render 写

- 页面**默认自动选中首个班次**，渲染的是 `.workflow-event-detail`
  （shift-detail.tsx:186 的 Panel），不是列表。`.ordinary-sessions` /
  `.blood-calendar` 在默认视图里根本不存在。
- 能驱动 `patchWorkflowQuery` 的只有三处：view :474 普通班次、:484 献血班次、
  :516 记录分类。前两者要列表在场，本地不可达；**分类按钮只在 `?view=records`
  下渲染**（records.tsx:101-115，文案「正在进行」「历史报名」），是唯一可达的
  replaceState 驱动点。
- 用整页 innerText 匹配点位名会命中**下方报名记录区**（记录里合法地写着献血点位）。
  断言必须 scope 到日历区，不能扫全页。

### 献血日历 happy path 本地不可达（fixture 限制，不是页面缺陷）

取证链：

1. `/api/public/workflow/events` 82 条里 `blood` truthy = **0**；
   名字含「献血」的两条是 `registryType` 专项登记
   （province-service / component-donation），被 `loadWorkflowEvents` 过滤。
2. `publiclyListedWorkflowEvent`（public-workflow.js:31-41）对 blood 直接
   `return registrationOpen(row, now)`，而 `registrationOpen`
   （activity-management.js:52-59）要求 `状态==='报名中'`。
3. 管理端目录里 **98 条 BS- 排班全部 `已结束`**，包含新生成的周次。
   所以无论 `?week=` 指到哪一周，公开列表都不会有献血班次。
4. `discoveryEvents` 里那条 `preview-blood`（preview-workflow.mjs:426，`blood:true`）
   只挂在 `/api/public/events`，**不在**页面读的 `/api/public/workflow/events`；
   且它没有 `blood.weekStart`，进不了周日历。

试过的两条路（都已回退，`scripts/preview-workflow.mjs` 无改动）：

- `PREVIEW_BLOOD_ATTENDANCE=1`：把 clock 推到 2026-10-12T16:00，公开列表仍 0 条 blood。
- 临时加 `PREVIEW_BLOOD_OPEN_WEEK=1` 调 `generateBloodWeek({weeksAhead:3,publishAt:null})`：
  确实写入 49 个合成座位（周次 2026-10-19），但生成的行状态仍是 `已结束`，
  公开列表依旧 0 条。**flag 无效即回退，不留不可用的开关。**

结论：`blood-calendar.tsx`（16KB）与 `booking-week-picker.tsx`（11KB）
是本次迁移最大的两个新组件，目前**只验过空态**。
`/tmp/wf-blood-probe.mjs` 已写好（28 断言，含周选择器、七列、班次选中
replaceState、上一周/下一周、390 溢出），一旦 fixture 能产出可报名的献血周即可直接跑。
**这是 61/61 验收里唯一实质性的覆盖洞，须在向 Owner 汇总时明说。**

### §11.51 最终验收收尾（2026-12-12 07:00）——更正「唯一覆盖洞」并闭环普通活动详情

上面 §11.50 把献血日历称作「唯一实质性覆盖洞」是**当时**的判断；此后又闭环了两处，现更正：

**已闭环（浏览器实证，非仅渲染）**：
- **普通活动详情 in-place**：`/private/tmp/ordinary-detail-proof.mjs`，**41/41 pass / 0 fail / 0 skip**
  （`ORDINARY_EXIT=0`）。此前 sweep 的 `/events/:eventId` 用 `workflow:synthetic-1`，会经
  `event-detail-view.tsx:181` 的 `leaveTo('/workflow-events?event=…')` 交回原生排班页，
  从未渲染普通活动的 in-place 详情。根因：详情处理器 `preview-workflow.mjs:475` 只查
  `projectWorkflowEvents`，而列表里的普通发现活动（`preview-first-aid`/`preview-suzhou`/`preview-ended`）
  本身就是完整详情投影却无详情后端 ⇒ 404。**最小忠实修复**：详情查找加回退
  `||discoveryEvents.find(e=>e.eventId===id)`，复用既有合成行，不新增假数据。修复后两端实证：
  `preview-first-aid` URL 停住不交回、h1=校园急救培训、五事实、报名面板+「立即报名」、剩余 17/已确认 3；
  `preview-ended` 走 `.closed-activity-detail`、无报名按钮；会员点「立即报名」drawer 原地打开（不提交）；
  workflow 事件仍解析到排班（native 原地 / web `leaveTo`，刻意分歧，h1 一致）。
- **个人中心 / 温暖祝福**：`portal-me-slice` 接线后内容级探针 **77/77**（`HAPPY_ALL4_RC=0`）。
- **轮询焦点/滚动保持**：`/console/calendar` 真实 focus 事件触发 reload，焦点+`wsmain.scrollTop`+键控
  day cell 三者保持，**6/6**（`POLL_FOCUS_RC=0`）。

**仍为真实 fixture 缺口（不伪造，向 Owner 明说）**：
- **献血日历 happy path** 与 **position-roster 挂载态** 耦合：`/api/public/workflow/events` 82 条
  **blood truthy=0**，任何 fixture 模块**无 `/positions` handler**；`PositionRoster` 仅在
  `shift-detail.tsx:234` 的 `event.blood && canViewPositionRoster(session)` 下挂载 ⇒ 门永不触发。
  门控逻辑已代码级核实忠实（对齐原生 `position-access.js`）。献血周生成前序已试并回退（见 §11.50）。
- **agent 写端点（刻意 404）、media 写路径（刻意 503）、POST blessings/report、enrollment submit/withdraw**：
  只读预览不覆盖写操作，属刻意边界。

**门与边界**：root `npm run verify` 绿（3861/3859 pass/0 fail/2 skipped，eslint --max-warnings=0）；
61 路由 sweep 绿（error-state-only=1 是刻意关闭的 `/console/reimbursements`）。`web/` 本轮零改动 ⇒
不 rebuild、standalone BUILD_ID 仍 `1eda8eec5bd7bac8be24a0cb`。**生产切换仍待 Owner**：
`ops/nginx/njuredcross-migrated-paths.conf` 保持空表（零活跃行），nginx/systemd/receiver/serving 模型
不自主执行；逐条切换清单见 commit `715fd014` 与 `scripts/receiver-migration.md`。
