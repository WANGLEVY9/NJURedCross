# 管理端地基契约 — 五个 console 域 Agent 必读

本文件是**管理端壳层的权威契约**，逐条来自已落地的 React 实现与原生实现（行号已核）。
迁移要复刻**语义**，不是只复刻外观。

先读 `web/NOTES.md`（§2 CSP / §3 冻结契约 / §4 语义单源 / §5 遥测 / §9 strangler / §10 噪声归因 / §11 已裁定决定），
再读本文件。公众端页面规格（`HOME_SPEC.md` / `EVENTS_SPEC.md` / `OUTREACH_SPEC.md` / `MATERIALS_SPEC.md` /
`COMMUNITY_*_SPEC.md`）描述的是**另一个 surface**，不要把它们的视觉语言搬进管理端。

管理端是**高密度工作台**：rail + topbar + 可滚动 outlet + 右侧 inspector。
公众端是 framed 主视觉 + 纸感广场。**两套壳层、两套样式 bundle，禁止在一个 document 内互穿**
（原生 `public/app/main.js:44-52`）。

---

## 0. 文件所有权

主代理独占（**域 Agent 一律只读，不得编辑**）：

| 文件 | 内容 |
| --- | --- |
| `web/components/console/**`（14 文件 2122 行） | 壳层全部：shell / nav / chrome / gate / flash / inspector / todos / routes / icons / use-media / console-link / account-menu / notifications-drawer / command-palette |
| `web/components/shell/**` | 跨 surface 共享 chrome（`.ico` `.icon-btn` `.kbd` `.brand-lockup` `.palette` `.mobile-dock` 等） |
| `web/components/ui/**` | 冻结的设计系统原语 |
| `web/lib/**` | api / navigation / telemetry / motion / themes / console-access |
| `web/app/globals.css` | **唯一的样式 import 单源**，六个 console 样式表已预接 |
| `web/app/(console)/layout.tsx` | 只挂 `ConsoleShell` |
| `web/app/(console)/console/page.tsx`、`admin/page.tsx` | 别名重定向，已完成 |
| `packages/shared/**` | 语义单源转发 + 手写 `.d.ts` + parity 测试 |
| `web/eslint.config.mjs`、`web/next.config.ts`、`web/proxy.ts` | 门禁与管线 |

域 Agent 只写自己的三处：**路由目录 + 私有组件目录 + 一张域样式表**。

| 域 | 路由（`web/app/(console)/…`） | 私有组件 | 样式表 |
| --- | --- | --- | --- |
| **activity** | `console/events/`、`console/workflow/`、`console/calendar/`、`console/volunteers/` | `console/_activity/**` | `web/app/styles/console-activity.css` |
| **ops** | `console/overview/`、`console/admin/`、`console/settings/`、`console/feedback/`、`console/audit/`、`console/agent/`、`console/gallery/`、`console/data/` | `console/_ops/**` | `console-ops.css` |
| **community** | `console/community/`、`console/community/morning/`、`console/community/birthday/`、`console/messages/` | `console/_community/**` | `console-community.css` |
| **outreach** | `console/outreach/`、`console/showcase/` | `console/_outreach/**` | `console-outreach.css` |
| **materials-finance** | `console/materials/`（含 `returns/ rooms/ intake/ inbound/`）、`console/reimbursements/`（含 `summary/ ledger/`） | `console/_materials/**` | `console-materials.css` |

> `_` 前缀目录在 App Router 里是**私有文件夹**，不产生路由。域内共享组件放这里，跨域共享必须先经主代理冻结。
>
> **样式表已由 `globals.css` 全局引入**（在 `console.css` 之后，所以域可以覆盖壳层）。
> 页面 `page.tsx` **不要** import 自己的 css，**不要**改 `globals.css`，**不要**在域样式表里重抄壳层几何。
>
> `console-community.css` **不得**编辑 `styles/blessing.css` 与 `styles/morning.css`（公众端资产）；
> `console-outreach.css` 不得编辑 `styles/outreach.css`；`console-materials.css` 不得编辑 `styles/materials.css`。

---

## 1. 一个 console 页面的最小形状

```tsx
'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { ActivityBoard } from '../_activity/activity-board';

export default function ConsoleEventsPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="活动管理" crumb="活动管理" />
      <div className="wspad">
        <ActivityBoard />
      </div>
    </ConsoleGate>
  );
}
```

规则：

1. **`'use client'`**：管理端每个页面都要读会话、发请求、开 overlay。`layout.tsx` 已 `force-dynamic`，
   页面不需要再声明；若页面自身要做服务端重定向（别名），才写 `export const dynamic = 'force-dynamic'`。
2. **`ConsoleGate` 包住全部业务内容**。`status !== 'allowed'` 时它渲染 `.wspad` 骨架
   （`gate.tsx:144-157`），业务子树**根本不挂载**——不要自己再写一层「加载中」把业务组件提前渲染出来。
3. **`ConsoleMeta`** 设 `document.title`（自动补 ` · 南京大学红十字会`）与面包屑尾段
   （`chrome.tsx:59-68`）。卸载时把 crumb 复位为 `null`，壳层回落到 owning section 的 label。
   原生页面返回 `{ title, crumb }`，React 用这个组件代替。
4. **`.wspad` 是页面内容的外边距容器**，由 `console.css` 提供。页面不要再套一层 max-width 容器：
   outlet 宽度由壳层决定，inspector 打开时会收窄。
5. **不要渲染 rail / topbar / dock / 主题控件 / 密度控件 / 通知中心 / 账号菜单 / 权限判定 UI**。
   它们已经在壳层里（`console-shell.tsx:357-447`）。

---

## 2. 路由与守卫表（权威）

来自 `public/app/main.js:142-205`。**守卫决定页面能不能进，rail 的 scope 决定入口看不看得见——两者不是一回事。**

| 路径 | 原生 handler | 原生 guard | `ConsoleGate guard` |
| --- | --- | --- | --- |
| `/console` | overview.js | `() => '/console/overview'` | 已实现：服务端 `redirect` |
| `/admin` | overview.js | `() => '/console/overview'` | 已实现：服务端 `redirect` |
| `/console/overview` | overview.js | `requireConsoleSession` | `'session'` |
| `/console/admin` | admin.js | `requireConsoleSession` | `'session'` |
| `/console/settings` | admin.js | `() => '/console/admin?view=status'` | 服务端 `redirect('/console/admin?view=status')` |
| `/console/feedback` | feedback.js | `requireConsoleSession` | `'session'` |
| `/console/agent` | agent.js | `requireConsoleSession` | `'session'` |
| `/console/gallery` | gallery.js | `requireConsoleSession` | `'session'` |
| `/console/events` | **activity-management-entry.js** | `requireConsoleSession` | `'session'` |
| `/console/workflow` | **activity-management-entry.js** | `requireConsoleSession` | `'session'` |
| `/console/calendar` | activity-calendar.js | `requireConsoleSession` | `'session'` |
| `/console/volunteers` | volunteers.js | `requireConsoleScope('events')` | `{ scope: 'events' }` |
| `/console/outreach` | outreach.js | `requireConsoleScope('outreach')` | `{ scope: 'outreach' }` |
| `/console/showcase` | showcase.js | `requireConsoleScope('outreach')` | `{ scope: 'outreach' }` |
| `/console/community` | community.js | `requireConsoleScope('community')` | `{ scope: 'community' }` |
| `/console/community/morning` | morning.js | `requireConsoleScope('community')` | `{ scope: 'community' }` |
| `/console/community/birthday` | community.js | `requireConsoleScope('community')` | `{ scope: 'community' }` |
| `/console/messages` | messages.js | `requireConsoleScope('community')` | `{ scope: 'community' }` |
| `/console/materials` | materialsConsole | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/materials/returns` | materials-return-review.js | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/materials/rooms` | materials-rooms.js | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/materials/intake` | materials-intake.js | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/materials/inbound` | materials-inbound-review.js | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/reimbursements` | reimbursements.js | **`requireFinanceConsole`** | `'finance'` |
| `/console/reimbursements/summary` | reimbursement-summary.js | `requireFinanceConsole` | `'finance'` |
| `/console/reimbursements/ledger` | reimbursement-ledger.js | `requireFinanceConsole` | `'finance'` |
| `/console/data` | data.js | `requireConsoleScope('data')` | `{ scope: 'data' }` |
| `/console/audit` | audit.js | `requireConsoleScope('settings')` | `{ scope: 'settings' }` |
| `/console/login` | login.js | `redirectIfSignedIn` | **已迁**，但**不用 ConsoleGate**：`SignedInGate surface="console"`，且住在无壳的 `(console-auth)` 组（原生 `chrome:false`，shell.js:741-757） |

**三个容易踩的坑（已取证）**：

- `/console/events` 与 `/console/workflow` 的 guard 是 **`requireConsoleSession`，不是 `scope: 'events'`**。
  rail 里 `/console/events` 标了 `scope: 'events'` + `sharedEntry`，那只影响**入口可见性**
  （`console-sections` 的 `visibleConsoleSections`），页面本身按 session 放行。照抄 rail 的 scope 会把人误挡在外面。
- `/console/calendar` 同理：rail `scope: 'events'` + shared，页面 guard 是 session。
- `/console/settings` **不是一个页面**，是 `/console/admin?view=status` 的 guard 重定向。
  用服务端 `redirect()`，不要渲染一个空壳再客户端跳转。

### 2.1 strangler 注册规则

`web/components/console/routes.ts:20` 的 `CONSOLE_MIGRATED_ROUTES` 是**管理端半边**的迁移注册表，
与 `web/lib/navigation.ts:39` 的 portal `MIGRATED_ROUTES` **完全独立**。

- **只有主代理能改这两个集合。** 域 Agent 落地页面后在报告里列出「请求注册的路径」，主代理验收后加入。
- 注册表里有、`web/app/(console)/**` 里没有对应 page → `router.push` 会撞 Next 404。
  这是**假绿**：本地 dev 看着能点，生产 nginx 一旦放行该路径就 404。
  （本轮已因此把 `/console/overview` 从集合里摘掉，等 ops 域落地后再加回。）
- `isConsoleMigrated(href)`（`routes.ts:28-31`）先剥 query/hash 再查表，**故意不查 portal 注册表**：
  从管理端去公众端必须整页加载。
- 生产 nginx 的逐路由清单 `ops/nginx/njuredcross-migrated-paths.conf` **shipped 默认空**，
  由 Owner 确认后才逐条放行。域 Agent 不碰它。

---

## 3. 壳层契约：`useConsoleChrome()`

`web/components/console/chrome.tsx:25-41`。原生页面拿到的是一个 `shell` 对象
（`public/app/console/shell.js:728-763`），React 里是 context。

```ts
interface ConsoleChromeValue {
  crumb: string | null;
  setCrumb: (crumb: string | null) => void;
  refreshToken: number;
  refreshPage: () => void;
  openNotifications: () => void;
  refreshTodos: () => Promise<void>;
  openInspector: (config: InspectorConfig) => void;
  closeInspector: () => void;
  inspector: InspectorConfig | null;
}

interface InspectorConfig {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  body: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
}
```

用法与边界：

- **`useConsoleChrome()` 只能在壳层内调用**，否则 throw（`chrome.tsx:51`）。域组件都在 `.wsmain` 里，天然满足。
- **详情面板一律走 `openInspector`，不要自己渲染右侧栏或 Drawer。**
  ≥1241px 它是 `.wsbody` 里的常驻列；≤1240px 同一份内容自动变 Drawer（`inspector.tsx:16,29-44`）。
  页面自己写一个 Drawer 会在窄屏叠两层。
- `onClose` 在**两种形态下都会被调用**（`inspector.tsx:22-25`），用来清页面自己的选中态。
- **`refreshToken`**：topbar 刷新按钮与 ⌘K「重新加载当前页面数据」都会 bump 它，
  壳层用 `key={`${pathname}:${refreshToken}`}` 重建 outlet（`console-shell.tsx:431`）。
  → **页面组件会被整体卸载重挂**。不要依赖模块级可变状态保存草稿；
  需要跨刷新保留的东西走 `useDrawerDraft` / `protectDrawerDraft`（NOTES §3）。
  也不要在模块顶层缓存「本次会话已读过」的标志位，刷新后语义会错。
- **`refreshPage()`** 供页面内部「保存成功后重载」使用；它等价于原生的 `refreshCurrent()`。
- **滚动位置由壳层保管**：`.wsmain` 是滚动容器，壳层按 pathname 记录/恢复 `scrollTop`
  （`console-shell.tsx:297,305`）。页面**不要**把 `body` 或自己的 div 变成滚动容器，
  也不要在页面里调 `window.scrollTo`。

---

## 4. 权限门控

`web/components/console/gate.tsx`，复刻 `public/app/main.js:98-126`。

```ts
type ConsoleGuard = 'session' | 'finance' | { scope: string };
type ConsoleVerdict = true | string;   // string = 要跳去的 href
```

| 判定 | 行为 |
| --- | --- |
| `resolveConsoleSession()` | 无会话 → `/console/login?next=<pathname+search>`；有会话但无 `consoleAccess` → `/me` |
| `resolveConsoleScope(scope)` | 先跑 session 判定；缺 scope → `/console/overview?forbidden=<scope>` |
| `resolveFinanceConsole()` | `localPreview === true` 回落到 `scope: 'materials'`；`financePermissions` 为空时**刷新一次会话**；`financePermissions.length` **或** `hasConsoleAccess()` 任一成立即放行，否则 `/me` |

- **`useConsoleGate(guard)`** 返回 `'checking' | 'allowed' | 'leaving'`，并在 `onSessionChange`
  （登出、授权变更、CSRF 刷新）时**重跑判定**（`gate.tsx:131-133`）。
  需要在业务里读状态就用它；只是挡门就用 `<ConsoleGate>`。
- 判定结果指向已迁移路由用 `router.replace`，否则 `leaveTo`（`gate.tsx:123-124`）。
  `/console/login` 已迁移（`(console-auth)` 组，客户端导航会整块换掉 ConsoleShell）；
  `/me` 未迁移，那个 verdict 仍整页离开。
  例外：`account-menu.tsx` 登出后**刻意** `leaveTo('/console/login')`，
  用一次整页加载丢掉所有模块级客户端缓存（会话、预热集合）。
- **`forbidden=<scope>` 落在 `/console/overview`**：ops 域要读这个 query 并给出可见的说明，
  不能静默吞掉（原生就是这么提示的）。
- **服务端仍是每次读写的权威**。这些谓词只决定「显示什么 / 跳去哪」，
  **不要**用它们做写操作的前置校验替代——按钮该不该禁用看业务状态，越权由服务器拒。
- 权限读取用 `web/lib/console-access.ts` 的 `hasConsoleAccess()` / `hasPermission(scope)`，不要自己解析 session。

**已裁定偏离（不要「修回去」）**：`ensureSession()` 在 promise settle 后释放句柄
（`gate.tsx:44-48`），原生 `main.js:85-92` 永久保留 settled promise。
原生生行为会让「首次刷新失败」的标签页永远卡住；这里允许后续导航重试。

---

## 5. 反馈：`useFlash()`

`web/components/console/flash.tsx`。

```ts
useFlash().notify({ tone: NoticeTone, title: string, message?: string });
```

- 一次只显示一条（原生 toast 会堆叠，但壳层实际只发单条：登出、头像、刷新、连接重试）。
- 自动消失：`warning` / `error` 7000ms，其余 5000ms（`flash.tsx:36`）。
- 渲染在 `.console-flash` 的 `role="status" aria-live="polite"` 里，**页面不要再建 live region 播报同一件事**。
- **flash 不是错误态**。区域性加载失败用 `ErrorState`（NOTES §3），不要用一条 toast 代替整块错误 UI。

---

## 6. 通知与待办：`todos.ts`

`web/components/console/todos.ts`，端点与缓存语义来自 `public/app/core/api.js:485-490`、
`public/app/console/shell.js:390-418`。

```ts
readNotifications({ fresh?: boolean }): Promise<TodoPayload>
primeTodoCache(payload | null): void
clearTodoCache(): void
todoCounts(payload | null): Map<string, RailCount>   // RailCount = { count, alert }
NOTIFICATIONS_ENDPOINT = '/api/notifications/overview'
```

- **服务器缓存 15s**，所以显式刷新**必须带 `?fresh=1`**（`todos.ts:61`）。
  页面里的「刷新待办」按钮走 `readNotifications({ fresh: true })`，不要裸 `request`。
- 并发的非 fresh 调用共享一个 in-flight；**只有 fresh 读会落 `cache`**，
  后续挂载重新读、由服务器 15s 缓存吸收（与原生 `core/api.js:487` 同一依赖）。
- 会话 permission key 变化时壳层调 `clearTodoCache()`（`console-shell.tsx:177`）。
  **页面不要自己清缓存**，也不要绕过 `readNotifications` 直接打端点——会双读且丢缓存语义。
- `TodoPayload = { items: TodoItem[], stats: TodoStats, groups?: TodoGroup[] }`；
  `stats` 含 `high/medium/low/total?/hiddenTests?/groups?`。`hiddenTests` 要在 UI 上说明，不能静默丢弃。
- rail 徽标由 `todoCounts` 按 `CONSOLE_VIEW_ROUTES`（`routes.ts:56-64`）聚合，`priority === 'high'` 置 alert。
  **页面不要自己往 rail 塞计数。**
- **通知读取失败时保留上次计数、不隐藏模块**（`console-shell.tsx:160-161` 的 Owner 红线注释）。
  域内同理：读失败用 `ErrorState` + retry，**不得**把整块业务藏起来。

---

## 7. 链接与导航

- **`<ConsoleLink href>`**（`console-link.tsx:23-36`）：已迁移 → Next `<Link>`；未迁移 → 普通 `<a>`。
  **管理端内部链接一律用它**，不要裸 `<a href="/console/...">`（`@next/next/no-html-link-for-pages` 会拦），
  也不要无条件 `router.push`（未迁移路由会 404）。
- **跨 surface 去公众端**：`ConsoleLink` 会自动给普通 `<a>`（`isConsoleMigrated` 不查 portal 表）。
  程序式跳转用 `leaveTo(href)`（`web/lib/navigation.ts:53-55`），它是唯一把相对 href 交给 `location.assign` 的地方。
- **程序式导航的标准写法**（照 `console-shell.tsx:315`）：

  ```ts
  void timeBrowserPhase(pathname, 'navigation', () => {
    if (isConsoleMigrated(href)) router.push(href);
    else leaveTo(href);
  });
  ```

- **`warmConsoleRoute(path)`**（`console-link.tsx:46-52`）：hover/focus 预热，
  只在有活会话、且目标已迁移时发 `CONSOLE_NAV_PREFETCH` 里的读；失败吞掉。
  预热表在 `routes.ts:38-47`，**主代理维护**。域 Agent 若新增昂贵首屏读，在报告里申请加表。
- `resetConsoleWarm()` 是测试缝，业务代码不要调。

---

## 8. 图标

`web/components/console/icons.ts`：

```ts
CONSOLE_ICONS: Readonly<Record<string, LucideIcon>>   // 模块加载时一次性解析全部原生 glyph
FALLBACK_ICON = CONSOLE_ICONS.info
```

- **索引，不要在 render 里调 `shellIcon(name)`**：`react-hooks/static-components` 禁止 render 期调用组件工厂。
  需要局部常量就 `const RefreshIcon = CONSOLE_ICONS.refresh;` 放模块顶层。
- 名字与 path data 单源来自 `@njuredcross/shared/icon-paths` → `core/dom.js ICONS`。
  **不要重绘、不要改名、不要引 lucide 的其它图标**冒充原生 glyph。
- 原生 `.ico` 规格：15px、`stroke: currentColor`、1.6、round cap/join、`fill: none`；
  `--sm` 13、`--lg` 18、`--xl` 22/stroke 1.5。这些类在 `components/shell/shell.css`，**已定义**。

---

## 9. 响应式、密度、主题

- **断点只有两个，来自 JS，不要自造**：
  - `MOBILE_QUERY = '(max-width: 960px)'`（`console-shell.tsx:40`）→ rail 变 off-canvas drawer，dock 出现。
  - `INSPECTOR_QUERY = '(max-width: 1240px)'`（`inspector.tsx:16`）→ inspector 变 Drawer。
- **`useMediaQuery(query)`**（`use-media.ts:10-20`）SSR 安全：服务端渲染 `false`，挂载后纠正。
  → **首屏不能依赖它**。需要「窄屏换布局」的纯视觉差异用 CSS media query，不要用 JS 分支决定首屏 DOM。
- **密度**：`useTheme()` 的 `density`，管理端默认 `compact`，备选 `comfortable`；
  topbar 与 ⌘⇧D 切换（`console-shell.tsx:235`）。域样式表要同时适配两档（用壳层落在 DOM 上的密度属性，
  落地前 grep `density` 确认选择器，不要自造属性名）。
- **五个 console 主题**：`porcelain`（默认）/ `blueprint` / `botanic` / `atelier` / `archive`，
  见 `web/app/styles/themes.css:15,27,47,67,87` 与 `[data-surface='console']` 覆盖（:107-111）。
  **域样式表必须在五个主题下都成立**，不得硬编码只在 porcelain 下正确的 hex。
- 移动 rail 打开时壳层给 `.workspace` 与 dock 设 `inert`、给 nav 做焦点陷阱
  （`console-shell.tsx:218-224`）。域内容此时不可交互，**不要**用 `pointer-events` 或 z-index 去「绕过」它。

---

## 10. 样式：共享层已定义清单

`web/app/styles/console.css` 拥有壳层几何（rail / topbar / crumbs / omnibox / inspector / dock / flash / avatar / workspace）。
**域样式表只写模块内容**，不得重声明下列任何一项（主代理已机械核对）：

| 来源 | 已定义 |
| --- | --- |
| `components/shell/shell.css`（477 行，由 `console-shell.tsx:18` import） | `.brand-lockup` 及 `__cn/__emblem/__en/__text`、`.ico`、`.ico--sm`、`.icon-btn`、`.kbd`、`.mobile-dock`、`.mobile-dock__item`、`.palette`、`.palette-scrim`、`.palette__foot/__go/__group/__item/__list/__search/__search-icon/__search-label/__text`、`.theme-trigger__label`、`.stack-2/3`、`.row-2` |
| `app/styles/base.css`（419 行） | `stack-1/2/3/8`、`row-2/3`、`row-top`、`row-wrap`、`t-h3`、`t-label`、`t-caption`、`t-secondary`、`t-faint`、`status-dot`、元素默认值、焦点环语言、keyframes、overlay 几何 |
| `app/styles/tokens.css`（623 行） | `t-clamp-1` 与全部颜色/间距/圆角/字号/时长变量 |
| `app/styles/table.css` | 表格基元 |
| Tailwind v4 utilities（**已在产物 CSS 实测存在**） | `sr-only`、`flex-1`、`min-h-16`、`contents`、`text-accent`（= `color: var(--accent)`，来自 `tokens.css:46`） |

其它硬约束：

1. **surface / 页面样式表不包 `@layer`**（plaza / home / events / morning / console 实测均为 0）；
   只有 `base.css` 用 `@layer base`(:10) 与 `@layer components`(:106)。
2. **只有外部 CSS**。CSP 是 `style-src 'self'` + 每请求 nonce：
   禁 `style={{}}` 内联、禁运行时注入 `<link>`、禁外部 CDN、禁远程 `@import`。
   需要动态数值走 `cssVars`（`ManagedImage` 的 `setCssVars` 走 CSSOM，见 NOTES §2）。
3. 每个 transition/animation 都要 honoring `prefers-reduced-motion`。
4. 交互元素保留可见焦点环，**不要移除 outline**。
5. 收尾加 `@media (forced-colors: active)` 覆盖自定义 chrome。
6. 颜色/间距/圆角/时长**只从 `tokens.css` 取变量**。

---

## 11. 语义单源

**跨域共用的纯逻辑必须先由主代理冻结成 `packages/shared` 转发，再 fan out。**
`packages/shared` 是纯 ESM + 手写 `.d.ts`，无构建步骤，逐字转发原生纯逻辑；
barrel 只导出 `activity-stage` / `telemetry` / `themes` / `status-tone`，其余 **subpath-only**。

现有 27 个 subpath（`packages/shared/package.json` exports，已核）：

```
activity-stage  telemetry  themes  status-tone  home-content  media-manifest  image-source
activity-presentation  event-category  activity-taxonomy  activity-emblem  special-activity
activity-status  activity-row-labels  plaza-slides  icon-paths  warmth-options  console-sections
activity-workspace  registration-capabilities  activity-window  hours-submission
schedule-board-layout  activity-management  activity-running  activity-projects  position-labels
```

管理端跨域契约（后八个）**已全部冻结并验证**：`packages/shared npm test` → **65 tests / 65 pass / 0 fail**。
每个 subpath 都是「src 转发 + 手写 `.d.ts` + exports 条目 + parity 测试」四件套。

`.d.ts` 约定（照现有 types 写，不要另起风格）：

- 服务端行是**中文键**：只命名 helper 真正读到的字段，其余用 `[key: string]: unknown` 兜住。
- **需要保型的 helper 用泛型**（`filterRoster<T extends RosterRow>(rows: readonly T[]): T[]`、
  `runningPositions<T extends RunningEvent>`、`ActivityProject<T> = T & {…}`），
  这样调用方自己附加的字段（如 `ownerId`）不会在过滤后丢失。

### 11.1 直接 import 原生模块的逃生口

`web/tsconfig.json` 开了 **`allowJs: true`**，所以从 `web/` 直接相对 import 原生 `.js` 也能推断类型。
现有先例（已核）：

```
components/console/account-menu.tsx:17      → ../../../public/app/core/format.js
components/console/notifications-drawer.tsx:20-21 → core/format.js、console/task-route.js
components/console/command-palette.tsx:23   → console/task-route.js
components/shell/profile-reminder.tsx:4     → shared/profile-completeness.js
```

规则：

- **有 shared 转发就用转发**（它带手写 `.d.ts` 与 parity 测试）。没有的才直接 import。
- 直接 import 只允许**纯模块**。import 期就碰 `document` / `window` 的模块会让 SSR 炸
  （曾因此踩坑：转发 `closed-activity` 触发 `window is not defined`）。
- 需要新的跨域转发面 → **在报告里申请，主代理冻结**，不要自己在域内复制一份逻辑。

### 11.2 不可整体转发的模块（已取证，别浪费时间）

| 模块 | 原因 |
| --- | --- |
| `material-services.js`（22 exports / 11 依赖） | 依赖 `core/api` 网络层 |
| `reimbursements-api.js`（30 / 11） | 依赖 `core/api` 网络层 |
| `material-ui.js`（19 / 5） | 依赖 `ui/primitives` DOM 层 |
| `activity-region-tag.js`（45 / 4） | 依赖 `core/dom` |
| `materials-sync.js`（32 / 5） | 函数体内 `document` / `window` |

这些要么在域内用 React 重写交互层、要么只挑其中的纯函数请主代理单独冻结。

### 11.3 不迁的死代码

`public/app/console/pages/events.js`（1073 行）、`materials.js`（966 行）、`workflow.js`（25 行）
**当前不可达**，不要迁。

`/console/workflow` 与 `/console/events` 都走 `activity-management-entry.js`；
`REGISTRATION_ENTRY_FLAGS.unifiedWorkspace = true` → 实际渲染 `activity-workspace-page.js`（683 行）。
`activity-center.js`（1115 行）当前**不可达**，同样不迁。

> 顺带修一个原生缺陷：`public/app/console/shell.js:51` 的预热指向 `materials.js` 死代码。
> 迁移侧的预热表在 `routes.ts:38-47`，已指向真实端点，**不要照抄原生那一行**。

---

## 12. 数据与遥测

- **`request<T>(path, options)`**（`web/lib/api.ts:178`）是唯一 HTTP 入口，**只在浏览器里跑**。
  `ApiError`（:24）带 `status/detail/path/code` 与 `isAuth/isForbidden/isConflict/isRateLimited` getter；
  `ErrorLike`（:57）**只有** `message/status/isOffline/isAuth/isForbidden/isRateLimited`，**没有 `code`**。
  → 捕获后若要读 `code`，必须 `as ApiError` 而不是 `as ErrorLike`（曾因此踩坑）。
- **`useAsyncRegion`**（NOTES §3 冻结契约）：序列守卫、骨架只在首载、
  **已有数据时刷新失败要保留数据并在下方追加带 retry 的错误态**。域内所有区域性读都用它。
- **`ErrorState`** 读 `isOffline/isAuth/isForbidden/isRateLimited/status` 分文案，不要自己写「加载失败」。
- **`DataTable`** 只做浏览与筛选；**写操作离开网格进 Drawer**（NOTES §3）。
- **遥测**（NOTES §5，`web/lib/telemetry.ts`）：
  - 区域性读 → **直接 `request(...)`，不要再包 `timeBrowserPhase(route,'api',…)`**。
    `request()` 自己在 finally 里上报唯一一条 `api` 记录，带真实 status 与
    `success/http/timeout/network/incomplete/aborted` 分类（`lib/api.ts:206-218`）；
    外面再包一层会**重复计数**，且 wrapper 把任何 throw 都记成 `network`
    （`lib/telemetry.ts:73-84`），会掩盖 4xx/5xx，并把「catch 后返回降级值」记成假成功。
    原生同此口径（`public/app/core/api.js:254` 单源，`public/app/` 内零个 api wrapper）。
  - 导航 → `'navigation'`；会话判定 → `'session'`；模块加载 → `'module'`
  - phase 白名单：`api navigation session module render paint resource binary upload image`
  - 页面挂载调 `observePageResources()`；上报 same-origin `POST /api/telemetry/client`，
    5% 采样亚秒成功、闭合 body 白名单、SSR 守卫、fire-and-forget。
  - **新增接口/外部依赖/后台任务/页面加载必须接统一观测入口，并验证成功、失败、超时与脱敏**（AGENTS.md）。
- **合成测试不得写入真实业务表**（AGENTS.md）。本地审计/预览只用合成后端。

---

## 13. 工作流安全修复（随域落地，不是可选装饰）

原生管理端这些缺陷**必须在迁移时修掉**，不要原样搬：

| 缺陷 | 位置 | 迁移做法 |
| --- | --- | --- |
| `window.prompt` / `window.confirm`（6 处） | `console/pages/outreach.js:1607,1622,1713,1944,1961`、`showcase.js:379` | `requestText` / `confirmAction`（NOTES §3）。**不可逆确认才用 Modal**；`confirmAction` 取消返回 `false`，**绝不 throw** |
| 轮询整表 | `reimbursement-finance.js:214`、`activity-calendar.js:58` | 改增量读；保留失败时的既有数据 |
| 弱错误态（一条 toast / 空白） | 各域 | `ErrorState` + retry，**不隐藏板块** |
| 无草稿守卫 | `materials-preview`(6)、`reimbursement-summary`(5)、`morning`(4)、`activity-service`(4)、`hours-workspace`(3)、`reimbursement-finance`(3)、`special-registry-workspace`(3) | `protectDrawerDraft` / `useDrawerDraft`；`beforeClose` resolve **恰好 `true`** 才关 |

overlay 选型（NOTES §3 冻结，不要自创）：
**Drawer = 创建/编辑**；**Sheet = 窄屏（≤720px 由原语自决）**；**Modal 只用于不可逆确认**；**Menu = 对象操作**。
命令式 overlay 没有 `Dialog.Trigger`，store 记录挂载时的 `activeElement` 并由 `restoreOverlayFocus` 归还；
**不要嵌套 confirm**（曾因此焦点掉到 body）。

---

## 14. 本地验收

三个进程（主代理维护，域 Agent **不要自己起 Next**）：

| 端口 | 命令 | 用途 |
| --- | --- | --- |
| 3121 | `PORT=3121 PREVIEW_START_SIGNED_OUT=1 node scripts/preview-workflow.mjs` | 合成业务后端。**它会合成生产缺失的媒体**，资产绝不能指向它 |
| 3122 | `PORT=3122 node scripts/preview-site.mjs` | 真实 `public/` 静态，业务 API 一律 503 |
| 3100 | `cd web && npm run dev` | Next dev（`next.config.ts:61-67` 把 `/api/*` 代理到 3121、`/assets/*` 到 3122） |

域 Agent 的边界：

- **不要跑** `npm run build` / `npm run dev` / `npm ci` / `npm run check:web` / 根门禁。
  同时跑两个 Next 进程会毁掉已在跑的 dev。
- **可以**跑 `npx tsc --noEmit`（在 `web/` 下）与 scoped `npx eslint <自己的文件>`。
  `web/package.json:14` 是 `eslint . --max-warnings=0`：**任何 warning 即失败，unused eslint-disable 也失败**。
- **不要用 Playwright MCP 浏览器**（共享，会被抢占）。需要浏览器证据就在报告里申请，主代理用私有 headless 脚本跑。
- **增量写盘**，不要攒一个巨型最终 write。子 Agent 有 **150 回合硬上限**，先读必需文件再动手。
- **不提交、不推送。** 主代理统一验收后提交。

验收口径（NOTES §10）：**0 应用代码控制台错误 / 0 应用代码 CSP 违规**。
dev-only 的 `…/_next/static/chunks/*next-devtools*` 噪声按来源排除，不要把它当缺陷，也不要用它掩盖真错误。

主代理提交前会跑（**绝不加管道**，读真实 `GATE_EXIT=`）：
`npm run check:web`（shared 测试 → `npm ci` → tsc → lint → build → standalone 产物断言）
＋根门禁 `check` / `check:links` / `check:names` / `check:security` / `lint` / `check:browser-contracts` / `test:node`。
增删路由后必须 `rm -rf web/.next`（stale `.next/types/validator.ts` 会造假绿）。

---

## 15. 已裁定，不要重新推导

1. 管理端**不引入**公众端的 framed hero / 纸感广场语言。
2. 详情面板**只走 inspector**，不自建右侧栏或 Drawer。
3. 刷新会**整体重挂页面**（`refreshToken` key），不要依赖模块级可变态存草稿。
4. `.wsmain` 是**唯一滚动容器**，滚动位置由壳层保管。
5. 断点**只有 960 / 1240**，来自 JS；纯视觉差异用 CSS media query。
6. rail 的 `scope` 管**可见性**，页面 guard 管**放行**；`/console/events`、`/console/workflow`、`/console/calendar` 是 **session**。
7. `/console/settings` 是**重定向**，不是页面。
8. 通知读失败**保留计数、不隐藏模块**；任何域读失败都**不得隐藏板块**（Owner 红线）。
9. `ensureSession` 释放 settled 句柄是**有意偏离**原生。
10. 死代码（`events.js` / `materials.js` / `workflow.js` / `activity-center.js`）**不迁**。
11. 跨域纯逻辑**先冻结再 fan out**；域内不复制一份。
12. 生产部署、nginx / systemd / 服务器侧 receiver 变更、serving 模型切换**须 Owner 确认**，域 Agent 与主代理都不自主执行。