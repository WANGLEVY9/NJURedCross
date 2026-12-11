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
`generateBuildId` 是 web/ + packages/shared 源码树的内容哈希，
保证「只改原生」的发布产出逐字节相同的 blob，不无谓重启 Next。

**转发的原生模块会被打包进 chunk，不是以源码形式复制**（已取证）：
`find .next/standalone -path '*packages/shared*' -o -path '*public/app*'` 零命中，
但 `grep -rl porcelain .next/standalone/web/.next/server` 与 `.next/static/chunks`
都命中——SSR 与客户端两侧都把逻辑内联了。所以运行包只需
`standalone/` + `static/` + `public/`，**不要**往发布白名单里加
`packages/shared/` 或 `public/app/` 源码目录，那是多余的。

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