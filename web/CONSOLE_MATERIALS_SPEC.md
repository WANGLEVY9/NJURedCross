# CONSOLE_MATERIALS_SPEC — `/console/materials` 域（管理端物资）

主代理逐行核实原生源码后写下。**实现前必读 `NOTES.md` §3 / §9 / §10 / §11.13 / §11.19、
`CONSOLE_FOUNDATION_SPEC.md` §1–§4 / §12–§13。** 与原生冲突时以本文件为准，并在报告里说明。

本轮范围：`/console/materials` 及其四个子路由。报销域（`_reimbursements/**`）已完成，**只读参考，不得编辑**。

---

## 0. 最重要的发现：入口不是 `materials.js`

任务书里写的 `shell.js:51 → pages/materials.js` 是**预热表里的死代码指针**，不是路由。

已核实的三行：

```js
// public/app/main.js:81
const materialsConsole = () => import('./console/pages/materials-preview.js');
// public/app/main.js:187
{ path: '/console/materials', handler: consolePage(materialsConsole), guard: requireConsoleScope('materials') },
// public/app/console/shell.js:51  ← NAV_MODULES（预热），指向死代码
'/console/materials': () => import('./pages/materials.js'),
```

`CONSOLE_FOUNDATION_SPEC.md:417-418` 已裁定 `pages/materials.js`（966 行）**不可达、不迁**。
它的文件头注释（`materials-preview.js:2`）也仍写着 `console/pages/materials.js`，是历史遗留，别被误导。

> **权威源文件是 `public/app/console/pages/materials-preview.js`（1303 行）。**
> 照 `materials.js` 实现会做出一个线上根本不存在的页面。

### 0.1 路由与守卫表（全部已核）

| 路径 | 原生 handler | 注册行 | guard | `ConsoleGate guard` |
| --- | --- | --- | --- | --- |
| `/console/materials` | `materials-preview.js` | `main.js:187` | `requireConsoleScope('materials')` | `{ scope: 'materials' }` |
| `/console/materials/returns` | `materials-return-review.js`（61 行） | `main.js:188` | 同上 | `{ scope: 'materials' }` |
| `/console/materials/rooms` | `materials-rooms.js`（12 行） | `main.js:189` | 同上 | `{ scope: 'materials' }` |
| `/console/materials/intake` | `materials-intake.js`（258 行） | `main.js:193` | 同上 | `{ scope: 'materials' }` |
| `/console/materials/inbound` | `materials-inbound-review.js`（58 行） | `main.js:194` | 同上 | `{ scope: 'materials' }` |

**五个都是独立 document（独立 `page.tsx`），不是 in-page tab。**
`/console/materials` 内部的四个视图才是 in-page tab（§0.3）。

rail 入口：`public/app/console/navigation.js:10`
`{ path:'/console/materials', label:'物资管理', iconName:'box', scope:'materials', group:'业务模块', description:'借用审批、库存、出库归还与流水' }`。
子路由的 rail 高亮由 `consoleSection` 的前缀匹配回落（`navigation.js:23`）到「物资管理」。

### 0.2 标题与面包屑（逐字，已核行号）

| 路由 | `ConsoleMeta title` | `ConsoleMeta crumb` | pageHead label / title / description | 出处 |
| --- | --- | --- | --- | --- |
| `/console/materials` | `物资中心` | `物资中心` | `物资中心` / `物资管理` / `查看库存与借还台账，处理借用审批和待办事项。` | `materials-preview.js:1302`、`:1289-1292` |
| `…/intake` | `出入库登记` | `出入库登记` | `物资服务` / `出入库登记` / `选择入库或出库，关联借用记录，核对实物后更新库存与借用状态。` | `materials-intake.js:257`、`:67` |
| `…/returns` | `归还核对` | **原生无 crumb** | `出入库登记` / `归还核对` / `核对用户交回的实物与照片，确认后更新库存和原借用单的待还数量。` | `materials-return-review.js:59`、`:60` |
| `…/inbound` | `入库申请核对` | **原生无 crumb** | `物资管理` / `入库申请核对` / `处理此前保留的入库待核对记录；新的采购与捐赠请使用扫码出入库入口。` | `materials-inbound-review.js:56`、`:57` |
| `…/rooms` | `场地借用` | `场地借用` | `物资服务` / `场地借用` / `管理校内活动室借用与预约安排。` | `materials-rooms.js:6`、`:8` |

**注意 title ≠ rail label**：rail 是「物资管理」，document title 与 crumb 是「物资中心」。不要统一。
returns / inbound 原生只返回 `{ title, node }`，没有 `crumb`，壳层回落到 section label「物资管理」。
React 侧**照此不传 crumb**（`ConsoleMeta` 只设 title），不要自作主张补一个。

`/console/materials/rooms` 是**纯占位页**：`emptyState({ iconName:'door', title:'活动室预约功能建设中', description:'场地清单、可借时段与预约登记正在整理中，稍后开放。' })`
（`materials-rooms.js:10-11`）。无任何 API 调用。用 `EmptyState` 原语复刻，不要造业务。

### 0.3 URL 可寻址状态

**原生只有一个 query 参数进 URL：`?tab=`。**

`materials-preview.js:622` 逐字：

```js
let tab = ['tasks', 'inventory', 'applications', 'flows'].includes(context.query.get('tab')) ? context.query.get('tab') : 'tasks';
```

四个 tab（`:649-659`，`segmented`，`ariaLabel: '物资管理视图'`）：

| value | label |
| --- | --- |
| `tasks` | `任务队列` |
| `inventory` | `库存台账` |
| `applications` | `借用申请` |
| `flows` | `出入库流水` |

非法值回落 `tasks`。**默认是 `tasks`，不是 `inventory`。**

**原生不在 URL 里的状态（迁移要补，这是已批准的改进）**：

| 状态 | 原生位置 | 建议 query | 取值 |
| --- | --- | --- | --- |
| 借用状态筛选 | `:623` `applicationFilter`，默认 `'all'` | `?filter=` | `all｜pending｜checkout｜borrowed｜overdue｜abnormal`（`:993`） |
| 库存健康筛选 | `:623` `inventoryHealthFilter`，默认 `'all'` | `?health=` | `all｜low`（`:945`） |
| 物资管理状态筛选 | `:625` `inventoryAvailability`，默认 `'all'` | `?availability=` | `all｜active｜disabled`（`:977`） |
| 流水分页与筛选 | `:626` `flowState` | `?page=&pageSize=&q=&assetCode=&operation=&operator=&from=&to=&errorOnly=` | 见 §2.4 |

约束：
- `switchTab(value, filter)`（`:661-678`）会**同时**改 tab 与对应筛选：切到 `applications` 设 `applicationFilter`，
  切到 `inventory` 设 `inventoryHealthFilter`，且 `filter === 'low'` 时**强制 `inventoryAvailability = 'all'`**（`:666`）。
- `renderInventory` 在 `inventoryLifecycleEnabled(snapshot,'availability')` 为假时**强制 `inventoryAvailability = 'all'`**（`:941`）。
- 概览卡片点击 = `switchTab('applications', key, { scroll:true })`（`:876`）；低库存卡 = `switchTab('inventory','low')`（`:882`）。
  迁移后这些必须是**改 URL**（`router.replace`，保留其它参数），不是纯 setState，否则深链与刷新语义丢失。
- **`scroll:true` 的 `scrollIntoView`（`:670-677`）不要复刻**：`.wsmain` 是唯一滚动容器，
  滚动位置由壳层保管（FOUNDATION §3）。改为聚焦列表标题或什么都不做，并在报告里说明。

### 0.4 子路由深链

- `…/intake?applicationId=<id>`：由 `materials-preview.js:862` `goToCheckout` 产生
  （`navigate('/console/materials/intake?applicationId=' + encodeURIComponent(application.id))`）。
  intake 侧 `materials-intake.js:11` 读它，`:247-256` 消费：**它只是选择提示**，
  必须在最新 snapshot 的 `candidates` 里重新找到该 id；找不到 → warning
  `该借用记录不存在或已不处于待出库状态，请刷新借用台账后核对。`（`:251`）。
  找到 → 选中并 `await selectApplication()`（会自动定位物资）。
- `…/returns`、`…/inbound`、`…/rooms` **无 query 参数**。
- 跨页链接（全部 console 内部，一律 `ConsoleLink`）：
  - intake pageHead actions（`materials-intake.js:68`）：`核对用户归还` → `/console/materials/returns`；
    `刷新记录`（本地 reload）；`查看共用台账` → `/console/materials`。
  - returns pageHead action（`materials-return-review.js:60`）：`返回出入库登记` → `/console/materials/intake`。
  - inbound pageHead action（`materials-inbound-review.js:57`）：`扫码出入库` → `/console/materials/intake`。
  - `materialServices(...)` 服务导航条（`shared/material-services.js:5-21`）：见 §1.4。

### 0.5 页面骨架

`materials-preview.js:1285-1299`：node class
`view wspad wspad--wide operations-module material-management-page console-operations-redesign`，
子节点顺序 = `materialServices('loan',{console:true})` → `pageHead` → `dataRegion`。

React 侧：`ConsoleGate` + `ConsoleMeta` + `.wspad`（FOUNDATION §1），
**不要复刻 `view` / `wspad--wide` / `operations-module` / `console-operations-redesign` 这些原生壳类**，
域样式表只写模块内容。`pageHead` 的等价物用域内 header 组件（`Panel` + 标题行），不要新造原语。

---

## 1. 冻结共享层（S1 独占，S2/S3 只 import）

### 1.1 三个 slice 与文件所有权（**互斥，任何文件只被一个 slice 编辑**）

| Slice | 业务面 | 独占路由文件 | 独占组件 | 独占 CSS |
| --- | --- | --- | --- | --- |
| **S1 `shell-stock`** | 壳 + 概览 + 库存台账 + 全部库存写操作 + 扫码 | `app/(console)/console/materials/page.tsx` | `_materials/api.ts`、`_materials/model.ts`、`_materials/bits.tsx`、`_materials/materials.tsx`、`_materials/summary.tsx`、`_materials/services-nav.tsx`、`_materials/stock/**`（含 `inventory-region.tsx`、`inventory-inspector.tsx`、`transaction-drawer.tsx`、`edit-drawer.tsx`、`create-drawer.tsx`、`availability-drawer.tsx`、`scan-drawer.tsx`、`stock-drawers.ts`） | `console-materials.css`（`.mt-shell` / `.mt-stock`，兼作样式 barrel） |
| **S2 `applications`** | 任务队列 + 借用申请 + 申请 inspector + 审批/出库/归还 | 无（是 `/console/materials` 的 in-page tab） | `_materials/applications/**`（含 `tasks-region.tsx`、`applications-region.tsx`、`application-inspector.tsx`、`reject-drawer.tsx`、`fulfilment-drawer.tsx`、`application-drawers.ts`、`photo-field.tsx`） | `console-materials-applications.css`（`.mt-app`） |
| **S3 `flows-subroutes`** | 出入库流水 + 四个子路由 document | `app/(console)/console/materials/flows/`**不建**；建 `intake/page.tsx`、`returns/page.tsx`、`inbound/page.tsx`、`rooms/page.tsx` | `_materials/flows/**`（含 `flows-region.tsx`、`flow-drawer.tsx`、`flows-csv.ts`）、`_materials/intake/**`、`_materials/review/**`（returns + inbound 共用） | `console-materials-flows.css`（`.mt-flow` / `.mt-intake` / `.mt-review`） |

**流水是 in-page tab，不是 `/console/materials/flows` 路由。不要建那个目录。**

** fan-out 前主代理必须完成的唯一一次接线**（实现方一律不许碰）：
`web/app/styles/console-materials.css` 现在是 5 行注释 stub，已由 `globals.css:42` 引入。
主代理在其中加三行 `@import './console-materials-applications.css';`、`@import './console-materials-flows.css';`
（S1 自己的规则直接写在这个文件里），并创建两个空 stub。
**这样无需改 `globals.css`**，嵌套 `@import` 与现有 `globals.css` 同一机制。
两个新 stub 未接线前 S2/S3 的样式不会生效——**这是假绿，主代理必须先接**。

**任何 slice 都不许改**：`globals.css`、`web/lib/**`、`web/components/ui/**`、`web/components/console/**`（壳层）、
`web/components/console/_reimbursements/**`、`web/components/console/_activity/**`、`packages/shared/**`、
`scripts/**`、`public/**`、`web/app/styles/` 里不属于自己的表、`routes.ts`、`next.config.ts`、`proxy.ts`。
跨 slice **只能 import，不能编辑**；需要的导出若不存在，在自己域内实现并在报告里列出。

### 1.2 `_materials/api.ts`（S1 独占，冻结）

镜像 `public/app/core/api.js:492-514`。**端点路径与 root 切换逐字照抄，不许"统一"。**

```ts
const ROOT = '/api/materials';
// core/api.js:450 —— 只有四个动词走这个切换，其余全部硬编码 ROOT
export const managementRoot = (): string =>
  getSessionState().user?.localPreview === true ? '/api/preview/materials' : '/api/materials';
```

| 导出动词 | 方法 + 路径 | 出处 |
| --- | --- | --- |
| `overview(options?)` | `GET /api/materials/overview` | `core/api.js:493` |
| `schema()` | `GET /api/materials/schema` | `:502` |
| `scan(code)` | `GET /api/materials/scan?code=<enc>` | `:494` |
| `qrUrl(id)` | **返回字符串** `/api/materials/inventory/<enc>/qr`，喂 `<img src>`，**不是 request** | `:495` |
| `flows(filters)` | `GET /api/materials/flows?<qs>`，**空串/null/undefined 的键一律不发送** | `:507-511` |
| `approve(id)` | `POST /api/materials/applications/<enc>/approve`，body `{}` | `:497` |
| `reject(id, reason)` | `POST …/<enc>/reject`，body `{ reason }` | `:498` |
| `checkout(id, form)` | `POST …/<enc>/checkout`，**`form: FormData`** | `:499` |
| `returnItems(id, form)` | `POST …/<enc>/return`，**`form: FormData`** | `:500` |
| `transaction(body)` | `POST /api/materials/transactions`，JSON | `:501` |
| `updateInventory(id, body)` | `PATCH /api/materials/inventory/<enc>`，JSON | `:503` |
| `createInventory(body)` | `POST ${managementRoot()}/inventory`，JSON | `:504`（原生名 `createInventoryDemo`） |
| `movement(form)` | `POST ${managementRoot()}/movements`，**FormData** | `:505`（原生名 `movementDemo`） |
| `updateAvailability(id, body)` | `PATCH ${managementRoot()}/inventory/<enc>/availability`，JSON | `:506`（原生名 `updateAvailabilityDemo`） |
| `retrySync(id)` | `POST /api/materials/flows/<enc>/retry-sync`，body `{}` | `:512` |
| `reviewFlow(id, note)` | `PATCH /api/materials/flows/<enc>/review`，body `{ note }` | `:513` |
| `returns()` | `GET ${managementRoot()}/returns` | `materials-return-review.js:25` |
| `reviewReturn(id, body)` | `POST ${managementRoot()}/returns/<enc>/review` | `materials-return-review.js:52-54` |
| `inbound()` | `GET ${managementRoot()}/inbound` | `materials-inbound-review.js:25` |
| `reviewInbound(id, body)` | `POST ${managementRoot()}/inbound/<enc>/review` | `materials-inbound-review.js:49-51` |

**不在本轮范围**（存在但管理端物资页不调用，不要接）：
`POST /api/materials/applications`（`core/api.js:496`，公众端提交）、
`POST /api/materials/operations/<key>/recover`（`server.js:6082-6141`，恢复凭证，无 UI 入口）。

一律走 `request<T>()` / `requestBlob()`（`web/lib/api.ts:180` / `:282`）。
**不要裸 fetch、不要手搓 CSRF、不要在 request 外再包 `timeBrowserPhase(route,'api',…)`**（FOUNDATION §12）。
QR 是 `image/svg+xml`（`server.js:6149`），**用 `<img>`，不要用 `requestBlob`**。

### 1.3 `_materials/model.ts`（S1 独占，冻结）

**只放类型与本地派生；跨域纯逻辑走 §6 的 shared 转发，不要在域内复制。**

必须导出的类型（字段名与服务端逐字一致，服务端行是中文键但**投影后是英文键**）：

```ts
export type MaterialsTab = 'tasks' | 'inventory' | 'applications' | 'flows';
export type StockOperation = '入库' | '出库' | '盘点增加' | '盘点减少' | '报损';   // 流水里另有 '归还'
export type Availability = 'active' | 'disabled';
export type ThresholdStatus = 'critical' | 'notice' | null;
export type ReturnProgressState = 'unverified' | 'not-borrowed' | 'completed' | 'partial' | 'not-returned';

export interface InventoryItem {
  id: string; code: string; name: string; center: string; unit: string; cabinet: string; level: string;
  initial: number; baselineQuantity: number; quantity: number; difference: number;
  baselineDifference: number; baselineBorrowed: number; baselineReturned: number; baselineOutstanding: number;
  untrackedDifference: number; threshold: number | null; thresholdEnabled: boolean;
  outbound: number; returned: number; inbound: number; loss: number; adjustment: number;
  destinations: { applicationId: string; applicant: string; purpose: string; label: string; quantity: number; date: string | null }[];
  sourceStatuses: string[]; lowStock: boolean; thresholdStatus: ThresholdStatus;
  availability?: Availability; availabilityReason?: string;
  availabilityHistory?: { key?: string; date: string; operator: string; action: 'create'|'disable'|'restore'; reason: string }[];
  initialization?: 'inbound-ledger';
}

export interface MaterialApplication {
  id: string; code: string;                 // code = `REQ-${id}`
  approvalMode: 'automatic' | 'manual'; requestedAssetCode: string; materialId: string;
  applicant: string; purpose: string; items: string; quantity: number;
  status: string; approval: string; returnStatus: string;
  plannedBorrowDate: string | null; plannedReturnDate: string | null;
  actualBorrowDate: string | null; actualReturnDate: string | null;
  returned: boolean; overdueDays: number;
  assetCode: string; checkoutQuantity: number; returnedQuantity: number; lossQuantity: number;
  outstandingQuantity: number | null; returnProgress: ReturnProgressState;
  syncPending: boolean; verified: boolean; hasHistory: boolean;
}

export interface MaterialFlow {
  id: string; applicationId: string; operation: string; material: string; assetCode: string;
  quantity: number; loss: number; before: number; after: number; operator: string;
  date: string | null; note: string; destination: string; syncPending: boolean;
  resolution: { note: string; operator: string; date: string } | null;
}

export interface ReadMeta { total: number; truncated: boolean; maxRows: number | null }
export interface Capabilities {
  inventoryLifecycle?: { mode: 'local-demo' | 'production'; create: boolean; availability: boolean };
  stockMovements?: { mode: 'local-only' | 'production'; remoteWrites: boolean };
}
export interface MaterialsSnapshot {
  ok: true;
  policy: { thresholdRule: string; source: string };
  reads: Record<'applications'|'inventory'|'config'|'flows', ReadMeta>;
  stats: { categoryCount: number; totalInventoryItems: number; totalInitialQuantity: number; totalCurrentQuantity: number;
    totalDifference: number; totalUntrackedDifference: number; totalLossQuantity: number; lowStockCount: number;
    thresholdNoticeCount: number; pendingCount: number; borrowedCount: number; overdueCount: number;
    abnormalReturnCount: number; flowCount: number; activeQuantity?: number; disabledQuantity?: number };
  series: { labels: string[]; inbound: number[]; outbound: number[] };   // 14 天，原生 UI 未画，见 §8
  inventory: InventoryItem[]; applications: MaterialApplication[];
  pending: MaterialApplication[]; overdue: MaterialApplication[]; abnormalReturns: MaterialApplication[];
  lowStock: InventoryItem[]; thresholdNotices: InventoryItem[]; recentFlows: MaterialFlow[];
  capabilities?: Capabilities;
}
```

字段权威出处：`lib/materials/service.js:83-85`（inventory）、`:109`（application）、`:114`（flow）、`:209`（overview）。
`availability*` / `initialization` / `activeQuantity` / `disabledQuantity` / `capabilities` 由
`preview-lifecycle.js:44-49,80-84` 或 `production-workflow.js:117-125` 叠加，**基础 overview 里没有**，全部可选。

本地派生（**S1 实现，S2/S3 import**）：
- `OPERATIONS`：五项常量，逐字照抄 `materials-preview.js:34-40`（`value/label/tone/needsDestination/hint`）。
  tone 依次 `success / accent / info / warning / error`；只有 `出库` 的 `needsDestination` 为 true。
- `newIdempotencyKey(prefix)`：照抄 `materials-preview.js:42-44`
  （`${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`.toUpperCase()）。
  `materials-lifecycle.js:13` 的 slice 是 `(2,10)`，**两处长度不同，不要统一**；按各自抽屉的原生出处取。
- `thresholdText(item)`：`materials-preview.js:65-67`。
- `inventoryHealth(item)` 的**判定顺序**：`materials-preview.js:57-63`（停用 → 预警未启用 → critical → notice → 正常）。
- `applicationStatusTone(status)`：`materials-preview.js:27-32`（`/待审批|待审核/` → `error` + `.material-pending-status`，否则 `statusFor`）。

### 1.4 `_materials/bits.tsx` 与 `services-nav.tsx`（S1 独占）

原生 `ui/primitives.js` 的这几个件**在 `components/ui` 里没有对应原语**，S1 在域内实现一次，S2/S3 只 import：

| 导出 | 原生出处 | 语义 |
| --- | --- | --- |
| `Receipt({ title, rows })` | `primitives.js` `receipt()`；用法 `materials-preview.js:298-306` | 写入成功后的凭据块，`rows: [string, ReactNode][]` |
| `CopyableCode({ value })` | `copyableCode()`；用法 `:713` | 等宽码 + 复制按钮，`navigator.clipboard?.writeText` |
| `ImpactPreview({ label, from, to, unit })` | `impactPreview()`；用法 `:185`、`:453` | 库存变化预览 `from → to` |
| `BarTrack({ segments })` | `barTrack()`；用法 `:705-708` | 双色条；颜色**只取 `var(--warning)` / `var(--success)` / `var(--error)`** |

**`DefinitionList` 不要重造**：已存在 `web/components/console/_activity/activity-bits.tsx:47`
（`items: ([string, ReactNode] | null | undefined)[]`，空对自动丢弃），
跨域 import 已有先例（`_reimbursements/finance/materials.tsx:24`、`request-editor.tsx:10`）。**只 import，不改。**

`services-nav.tsx` = `materialServices(active, { console: true })` 的 React 等价
（`public/app/shared/material-services.js:5-21`）。**这个模块不能整体转发**（依赖 `core/api` 的 `hasPermission`
与 `core/dom` 的 `h/icon`，FOUNDATION §11.2 已列 `material-services.js` 22 exports / 11 依赖）。S1 在域内重写：

- 四项（`material-services.js:6-11`，console 分支）：
  `loan 物资借用 → /console/materials`（icon `box`）、
  `intake 出入库登记 → /console/materials/intake`（icon `scan`）、
  `finance 财务报销 → /console/reimbursements`（icon `file`）、
  `venue 场地借用 → /console/materials/rooms`（icon `pin`）。
- 可见性（`:13`）：`active` 项恒显；`finance` 项需 `hasPermission('finance') || hasPermission('materials')`；
  其余项需 `hasPermission('materials')`。**可用项 < 2 时整条导航不渲染**（`:14`）。
- 不可用项渲染为 `span.is-disabled`，`title` = `venue ? '暂未开放' : '由管理人员操作'`，
  尾部 `small` 文案 = `venue ? '待开放' : '管理端'`（`:18-20`）。
- 当前项 `aria-current="page"` + `.is-active`；`nav` 的 `aria-label="物资服务"`。
- 链接一律 `ConsoleLink`（FOUNDATION §7）。权限读 `web/lib/console-access.ts` 的 `hasPermission`。
- 各页 active 值：`/console/materials` → `loan`（`materials-preview.js:1288`）；
  intake / returns / inbound → `intake`（`materials-intake.js:66`、`return-review.js:59`、`inbound-review.js:56`）；
  rooms → `venue`（`materials-rooms.js:7`）。

### 1.5 冻结的跨 slice 接口（**签名不许改，改了就是漂移**）

```ts
// _materials/model.ts —— S1 导出，S2/S3 import
export interface MaterialsRegionProps {
  snapshot: MaterialsSnapshot;
  reload: () => Promise<void>;                       // = useAsyncRegion().reload
  navigate: (tab: MaterialsTab, filter?: string) => void;   // 只有 S1 实现；写 URL
}

// _materials/applications/regions.tsx —— S2 导出，S1 的 materials.tsx import
export function TasksRegion(props: MaterialsRegionProps): ReactElement;
export function ApplicationsRegion(props: MaterialsRegionProps): ReactElement;

// _materials/flows/flows-region.tsx —— S3 导出，S1 import
export function FlowsRegion(props: MaterialsRegionProps): ReactElement;

// _materials/stock/inventory-region.tsx —— S1 自己的
export function InventoryRegion(props: MaterialsRegionProps): ReactElement;

// _materials/stock/stock-drawers.ts —— S1 导出，S3 的 intake 页 import
export function openInventoryCreateDrawer(opts: {
  capabilities: Capabilities | undefined;
  inbound?: boolean;
  onDone: (payload: { item: InventoryItem; duplicate?: boolean }) => void;
}): void;
```

**URL 参数所有权也是互斥的**：
S1 独占 `tab` / `filter` / `health` / `availability`；S3 独占流水九个参数（§0.3）。
S3 写 URL 时**必须用 `URLSearchParams` 合并保留 S1 的四个键**，S1 同理保留 S3 的九个键。
两边都只用 `router.replace`（不产生历史堆栈），且都包 `timeBrowserPhase(pathname,'navigation',…)`。

**inspector 一律走 `useConsoleChrome().openInspector`**（FOUNDATION §3），
不要自建右侧栏或 Drawer。`onClose` 里清自己的选中态。
只有 S2 需要 inspector（库存 inspector 归 S1，申请 inspector 归 S2），各自在自己的组件里调 hook。

---

## 2. API 清单与单位约定

### 2.0 单位约定（**本域没有金额，不要引入分/元换算**）

| 量 | 类型 | 权威 |
| --- | --- | --- |
| 所有数量（`quantity` / `initial` / `baselineQuantity` / `threshold` / `loss` / `returnedQuantity` / `lossQuantity` / `checkoutQuantity` / `outstandingQuantity`） | **非负安全整数**，`Number.isSafeInteger` | `service.js:17-23` `integer()`；字符串必须匹配 `/^\d+$/`，否则 400 |
| 数量下限 | 除 `归还` 外一律 `min: 1`；`归还` 允许 `quantity = 0`（纯损耗登记） | `service.js:162` |
| `difference` / `adjustment` / `operationDelta` | **可为负**的整数，展示用 `fmt.signed` | `service.js:83`、`:64-65`、`:24` |
| 日期（`plannedBorrowDate` / `plannedReturnDate` / `actualBorrowDate` / `actualReturnDate` / flow `date`） | `YYYY-MM-DD` 字符串或 `null`，**时区固定 `Asia/Shanghai`**，日串用 `Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'})` | `service.js:11`、`:42-48` |
| `availabilityHistory[].date` | **ISO 带偏移**（`2026-10-04T12:00:00+08:00`），不是日串 | `preview-lifecycle.js:40`；生产 `production-workflow.js:20` `now()` |
| `overdueDays` | 非负整数天数，按 `+08:00` 零点差 / 86400000 向下取整 | `service.js:42-48` |
| 文本长度 | 见 §2.4 上限表 | — |

**不要 `new Date('2026-10-04')` 直接比较**（会按 UTC 解析，跨日界差一天）。逾期与日期筛选一律走日串比较（`service.js:224-225` 用 `slice(0,10)` 字符串比较）。

### 2.1 读接口

| # | 方法 + 路径 | 请求 | 响应 | 出处 |
| --- | --- | --- | --- | --- |
| R1 | `GET /api/materials/overview` | 无 | `MaterialsSnapshot`（§1.3） | `server.js:6073-6075`；`management-api.js:18`；`service.js:199-210` |
| R2 | `GET /api/materials/schema` | 无 | `{ ok, fields, baselineEditable:false, capabilities?, creation?, registrationReady? }` | `management-api.js:19`；`service.js:344`；`production-workflow.js:128-133`；`preview-lifecycle.js:87-94`；`preview-materials.mjs:251-254` |
| R3 | `GET /api/materials/scan?code=<enc>` | `code` 必须匹配 `/^NJU-RC-[A-Za-z0-9_-]+$/` | `{ ok, item: InventoryItem }` | `server.js:6152-6160`；`management-api.js:20`；`service.js:211` |
| R4 | `GET /api/materials/inventory/<id>/qr` | 无 | **`image/svg+xml`，不是 JSON** | `server.js:6143-6151`（`:6148` 颜色 `dark:'#520d2e'`、`light:'#fffdfb'`，`errorCorrectionLevel:'M'`、`margin:1`）；合成端 `preview-materials.mjs:271-278` **不带颜色** |
| R5 | `GET /api/materials/flows?<qs>` | 见 §2.2 | `{ ok, flows, total, page, pageSize, totalPages, reads:{flows,applications} }` | `management-api.js:21`；`service.js:213-231` |
| R6 | `GET ${managementRoot()}/returns` | 无 | `{ ok, registrationReady:boolean, records:ReviewRecord[] }` | `materials-return-review.js:25`；`management-api.js:22`；`production-workflow.js:42-46` |
| R7 | `GET ${managementRoot()}/inbound` | 无 | 同 R6 | `materials-inbound-review.js:25`；`management-api.js:23`；`production-workflow.js:214` |

`fields` 形状（`service.js:329-343`）：键为 `name/unit/center/cabinet/level/threshold/thresholdEnabled`，
值 `{ editable:boolean, type:string|null, options:string[] }`。`creation.fields` 额外含
`initialQuantity:{editable:true,type:'number',options:[]}`（生产 `production-workflow.js:131`；合成多 `min:0,integer:true`，`preview-lifecycle.js:91`）。
`creation.required` 八项、`creation.assetCode:'generated'`、`creation.stockInitialization:'inbound-ledger'` **只有合成端有**（`preview-lifecycle.js:92`）。
**不要假设生产端返回这三个键**，用可选链。

`ReviewRecord`（`production-workflow.js:70-72` + `:17` `publicRecord` 剥掉 `owner/fingerprint/photo/kind/creation/actor/processingActor`）：
`{ id, code, applicationId?, applicationCode?, assetCode, name, unit, quantity, note, status:'pending'|'approved'|'rejected', revision:number, createdAt, photoUrl:string|null, source?, location?, flowId?, reviewer?, reviewNote?, reviewedAt? }`。
inbound 记录另有 `source` / `location`（`production-workflow.js:102` 用到）。

### 2.2 流水筛选参数（R5）——**服务端过滤，不是 DataTable 前端过滤**

`service.js:214-229`，全部可选，**空值不发送**（`core/api.js:507-511`）：

| 参数 | 语义 | 校验 |
| --- | --- | --- |
| `page` | 1 起 | `integer(min:1)`，缺省 **1** |
| `pageSize` | 每页 | 缺省 **20**（`:216`），上限 **200**（`:217`）。**UI 缺省是 25**（`materials-preview.js:626`），选项 `25/50/100`。**必须显式发 25，不要依赖服务端缺省** |
| `q` | 在 `material / assetCode / applicationId / operator / note / destination / resolution.note` 七字段做**大小写不敏感子串**匹配（`:228`） | 无长度限制 |
| `assetCode` | **全等**（`:222`） | — |
| `operation` | **全等**（`:223`） | — |
| `operator` | **子串**、大小写不敏感（`:224`） | — |
| `from` / `to` | 日串闭区间，比 `date.slice(0,10)`（`:225-226`） | `/^\d{4}-\d{2}-\d{2}$/` 且 `Date.parse` 有效；`from > to` → 400 `开始日期不能晚于结束日期`（`:218-219`） |
| `errorOnly` | 只留 `loss > 0 \|\| operation === '报损' \|\| syncPending`（`:227`） | 接受 `'1'` 或 `'true'`；**UI 发 `'true'`**（`materials-preview.js:1114`） |

排序在服务端：`sortedFlows`（`service.js:212`）按 `操作时间 || _mtime` 降序，再按 `_ctime || _id` 降序。
**前端不要再排一次**，否则翻页会错位。

### 2.3 写接口

| # | 方法 + 路径 | 请求体 | 成功响应 | 出处 |
| --- | --- | --- | --- | --- |
| W1 | `POST /api/materials/applications/<id>/approve` | `{}` | `{ ok, result, application, message:'申请已通过审批。' }` | `server.js:6168-6182`；`service.js:232-241` |
| W2 | `POST …/<id>/reject` | `{ reason: string }` **必填** | `{ ok, result, application, message:'申请已拒绝。' }` | 同上；`service.js:237` `userNote(reason, true)` |
| W3 | `POST …/<id>/checkout` | **`FormData`**：`assetCode`、`quantity`、`note`、`idempotencyKey`、`destination`、`photo`（**必填**） | `{ ok, flowId, result:{_id}, item, application, message:'出库已记录。' }` | `server.js:6183-6187`；`materials-preview.js:570-577`；`service.js:242-289` |
| W4 | `POST …/<id>/return` | **`FormData`**：`assetCode`、`quantity`、`lossQuantity`、`note`、`idempotencyKey`、`photo`（可选） | `{ ok, flowId, result, item, application, message:'归还已记录。' }` | 同上 |
| W5 | `POST /api/materials/transactions` | JSON `{ assetCode, operation, quantity, lossQuantity?, note?, destination?, idempotencyKey }` | `{ ok, flowId, result:{_id}, item, message:'库存流水已记录。' }` | `server.js:6188-6192`；`service.js:290-309`；生产 `production-workflow.js:135-155` |
| W6 | `PATCH /api/materials/inventory/<id>` | JSON，**只允许** `name/unit/center/cabinet/level/threshold/thresholdEnabled` 的非空子集 | `{ ok, item, message:'物资资料已保存。' }` | `service.js:368-395`；`management-api.js:34` |
| W7 | `POST ${managementRoot()}/inventory` | JSON `{ name, unit, center, cabinet, level, initialQuantity, threshold, thresholdEnabled, idempotencyKey }` **九项全必填** | `{ ok, item, duplicate?, message:'物资资料与首次入库已保存。' }` | `management-api.js:28`；`production-workflow.js:156-188`；`preview-lifecycle.js:95-127` |
| W8 | `POST ${managementRoot()}/movements` | **`FormData`**：`direction('in'\|'out')`、`reason`、`assetCode`、`quantity`、`lossQuantity?`、`reference`、`idempotencyKey`、`applicationId?`、`photo?` | 转发到 W3/W4/W5 的响应 | `management-api.js:24-27`；`local-movements.js:7-26`；`materials-intake.js:204-207` |
| W9 | `PATCH ${managementRoot()}/inventory/<id>/availability` | JSON `{ availability:'active'\|'disabled', reason, idempotencyKey }` | `{ ok, item, message }` | `management-api.js:32-33`；`production-workflow.js:189-207`；`preview-lifecycle.js:128-147` |
| W10 | `POST /api/materials/flows/<id>/retry-sync` | `{}` | `{ ok, flow, application, message:'申请状态已同步，库存未重复变更。' }` | `management-api.js:35`；`service.js:310-317` → `:181-198` |
| W11 | `PATCH /api/materials/flows/<id>/review` | `{ note: string }` **必填** | `{ ok, flow, message:'核查记录已保存，借还数量和结清状态未变更。' }` | `management-api.js:36`；`service.js:318-328` |
| W12 | `POST ${managementRoot()}/returns/<id>/review` | JSON `{ action:'approve'\|'reject', revision:number, physicalChecked:boolean, note:string }` | `{ ok, record }` | `materials-return-review.js:52-54`；`production-workflow.js:83-108` |
| W13 | `POST ${managementRoot()}/inbound/<id>/review` | 同 W12 | `{ ok, record }` | `materials-inbound-review.js:49-51`；`production-workflow.js:214` |

**状态码不要硬判 200。** 生产端全部 200（`management-api.js:40`、`server.js:6186/6191`），
但合成端 `movements`/`inventory`/`transactions`/`checkout`/`return` 返回 **201**（`preview-materials.mjs:257,261,264,290`），
`syncPending` 覆盖为 **202**、`duplicate` 覆盖为 **200**（`:295-296`）。
**一律只读响应体的 `ok` / `duplicate` / `syncPending` 字段**（`web/lib/api.ts:180` 的 `request` 已按 `res.ok` 判定）。

**`managementRoot()` 切换是刻意不对称的**（`core/api.js:450` + `:492-514`）：
只有 W7 / W8 / W9 / R6 / R7 / W12 / W13 走它；R1–R5、W1–W6、W10、W11 **硬编码 `/api/materials`**。
合成端两条前缀都服务（`preview-materials.mjs:249-294`），所以照抄即可。
**不要"顺手统一成一个 root"**——那会让生产端的新建/登记/停用打到不存在的路由。

### 2.4 文本上限（**UI maxlength 与服务端上限不同，照抄 UI 值，不要放宽**）

| 字段 | 服务端上限 | UI 原生上限 | 出处 |
| --- | --- | --- | --- |
| `note`（流水备注） | 2000，且不得含 `[RC-MATERIALS-V1]` | **1000** | `service.js:37-41`；`materials-preview.js:161`（库存操作）、`:386`（借还）、`:1040`（流水核查） |
| `reason`（拒绝理由） | 2000，必填 | **无 maxlength**（只有 `required`） | `service.js:237`；`materials-preview.js:326` |
| `destination`（独立出库去向） | 2000，必填，不得含标记 | **无 maxlength** | `service.js:293`；`materials-preview.js:160`、`:385` |
| `reference`（登记来源/去向） | **500**，必填，不得含标记 | 500 | `local-movements.js:14`；`materials-intake.js:24` |
| 停用/恢复 `reason` | **2000**，必填 | **1000**（另有显式长度校验） | `production-workflow.js:192`；`preview-lifecycle.js:20-23`；`materials-lifecycle.js:152`、`:167` |
| 物资资料文本字段 | **120** | 120 | `service.js:356`；`production-workflow.js:161`；`materials-preview.js:98`；`materials-lifecycle.js:84` |
| 核对说明 `note`（W12/W13） | **500**；`approve` 时可空，`reject` 时必填 | 500 | `production-workflow.js:88`；`materials-return-review.js:32`；`materials-inbound-review.js:33` |
| `idempotencyKey` | 流水 **160**（`service.js:169`）；生产 transaction **128**（`production-workflow.js:137`）；create/availability **160**（`preview-lifecycle.js:17`） | — | 生成上限取最严的 **128** 最安全 |

**`报损` / `盘点增加` / `盘点减少` 的 `note` 是必填**（`service.js:298`），
原生在 `materials-preview.js:176-177` 动态切换 `required` 与 placeholder。迁移后必须保留这个联动。

`note` 最终落库形态：W8 会被拼成 `` `${reason}：${reference}` ``（`local-movements.js:19`），
W12/W13 会被拼成 `` `${code} · ${note} · 核对：${reviewNote}` ``（`production-workflow.js:100-102`）。
**前端不要自己拼这个前缀**，否则双重拼接。

### 2.5 会静默改坏数据的陷阱（**逐条都是必须保留的语义**）

1. **`现有数量` 是基线，不是活库存。**
   `quantity = baselineQuantity + Σ operationDelta(flow)`（`service.js:75`）。
   `initial`（初始数量）与 `baselineQuantity`（现有数量）是**两个不同的列**。
   W6 明确拒绝任何数量字段（`service.js:370`：`仅允许修改名称、单位、位置和预警设置；库存数量须登记流水。`）。
   **迁移后"编辑物资"抽屉里绝不能出现数量输入框**；改库存只能走 W5/W8。

2. **`operationDelta` 符号表**（`service.js:24`，与 `materials-preview.js:167-170` 的客户端 `delta()` **不同**）：

   | operation | 服务端 delta | 客户端 `delta()` |
   | --- | --- | --- |
   | 入库 | `+q` | `+q` |
   | 盘点增加 | `+q` | `+q` |
   | **归还** | **`+q`** | **客户端 OPERATIONS 里没有这一项** |
   | 出库 | `−q` | `−q` |
   | 报损 | `−q` | `−q` |
   | 盘点减少 | `−q` | `−q` |
   | 其他 | `0` | `−q`（**客户端 fallback 是负号**） |

   客户端 `delta()` 只服务五项 OPERATIONS 的本地预览，**不要拿它算流水**。
   流水的 `before`/`after` 一律用服务端返回值，不要前端重算。

3. **损耗只在 `归还` 上合法，且损耗抵减待还但不回库存。**
   `service.js:164`：非归还操作 `lossQuantity !== 0` → 400 `只有归还操作可以登记借出物资损耗`。
   `service.js:165`：归还时 `quantity + loss === 0` → 400 `实物归还与损耗数量不能同时为零`。
   `operationDelta('归还', q)` 只加 `q`，**`loss` 不进库存**（`service.js:62` 单独累计 `stats.loss`）。
   `outstanding = max(0, borrowed − returned − loss)`（`materials-model.js:22`）。
   **把 loss 也加回库存、或把 loss 从 outstanding 里漏掉，都会让台账对不上。**

4. **`applicationProgress` 要求"恰好一条出库流水"。**
   `service.js:92`：`checkouts.length === 1 ? checkouts[0] : null`。两条出库 ⇒ `checkout = null` ⇒ `invalid`。
   `invalid` 的完整条件在 `service.js:98`（资产码缺失/非安全整数/≤0、任一归还流水资产码不一致或数量/损耗非法、
   `returned + loss > checkoutQuantity`、`归还件数 > returnedQuantity`）。
   `invalid` 时 `returnProgress` = 有历史 → `'unverified'`，无历史 → `'not-borrowed'`（`:101`），
   且 `outstandingQuantity = null`（`:100`）。
   **`unverified` 必须禁用全部三个动作**（`materials-model.js:45-50`），并提示人工核查，**不能当成"未借出"放行出库**。

5. **部分归还 + 损耗会写 `归还状态` 但不写 `已归还`。**
   `service.js:273-276`：`full = returned + loss === checkoutQuantity`；
   `归还状态` 仅在 `full || loss > 0` 时写（`loss > 0` → `物品缺失/数量减少`，否则 `已全部归还`）；
   `实际归还日期` 与 `状态='已归还'` **仅在 `full` 时写**。
   前端判断"已结清"必须用 `outstandingQuantity === 0`，**不能用 `returnStatus` 非空**。

6. **幂等键必须"每次打开抽屉生成一次"，不是每次提交生成一次。**
   原生在抽屉打开时取键（`materials-preview.js:157`、`:366`；`materials-lifecycle.js:43`、`:154`），
   提交失败重试复用同一个键。
   `duplicate()`（`service.js:172-180`）比对 `assetCode / applicationId / operation / quantity / lossQuantity` 五项指纹，
   不一致 → 409 `material_idempotency_conflict`；一致 → 返回 `duplicate:true` 且**不重复改库存**。
   生产端还额外比对 `操作人 / 流转去向 / note`（`production-workflow.js:140`）。
   **重试时换新键 = 双写库存。这是本域最严重的静默数据损坏路径。**

7. **共用台账两阶段写：`syncPending` 不是失败，库存已经变了。**
   `service.js:278-287`：先把带 `[RC-MATERIALS-V1]` 持久化 patch 注解的流水 append 进台账（库存此刻已变），
   再 `synchronize()` 把 patch 应用到申请单。第二步失败 → 返回
   `{ ok:true, syncPending:true, flowId, item, application, message:'流水已记录，申请状态待同步，请在流水记录中重试同步。' }`（`:286`），HTTP **202**。
   **此时绝不能提示"登记失败请重试"、绝不能重新提交 W3/W4/W8。**
   唯一恢复入口是 W10 `retry-sync`（`service.js:310-317`），它靠注解里的精确 patch 幂等重放，
   成功文案 `申请状态已同步，库存未重复变更。`（`:196`）。
   注解不可验证 → 409 `material_history_unverified`（`:187`），**只能人工核查，没有自动恢复**。
   同一申请单或同一资产存在 pending 流水时，`pendingGuard`（`service.js:159`）会让后续所有登记 409 `material_sync_pending`。
   停用物资同样被 pending 流水挡住（`production-workflow.js:203`、`preview-lifecycle.js:137-139`）。

8. **`[RC-MATERIALS-V1]` 是系统保留标记，用户输入必须拒绝。**
   `service.js:6` 定义、`:39` 校验 note、`:293` 校验 destination、`local-movements.js:14` 校验 reference、
   `preview-lifecycle.js:21` 校验 reason。**前端不要做这层校验以外的"清洗"**，直接把服务端 400 文案透出来。

9. **历史异常说明里可能含 SDK 原文（凭证），已被服务端替换。**
   `service.js:32`：以 `申请状态同步失败` 开头的旧注解 → 固定文案
   `历史申请状态同步失败，请人工核查原申请与流水。` + `legacyPending:true`。
   **前端只渲染 `flow.note`，永远不要去读原始 `异常说明` 列或自己解析注解。**

10. **阈值三态，`notice` 不是低库存。**
    `service.js:76-80`：`thresholdEnabled = !flagOff(config['阈值启用'])`（`flagOff` 见 `:12`，接受 `false/'false'/'否'/'no'/'n'/'0'/'禁用'/'关闭'`）；
    启用但未配置有效数字 → fallback `initial > 0 ? min(initial, max(1, ceil(initial*0.2))) : 0`（`:77`）；
    停用 → `threshold = null`。
    `thresholdStatus = quantity <= threshold ? (quantity < initial ? 'critical' : 'notice') : null`（`:80`）。
    **`lowStock` 只等于 `critical`**（`:85`）。`notice` 走"阈值待校准"，不进低库存计数、不进低库存筛选。
    策略文案固定：`优先采用配置表阈值；未配置时采用初始数量的 20%（至少 1）`（`service.js:209`）。

11. **`untrackedDifference` 不是 `difference`。**
    `service.js:84`：`max(0, |initial − baselineQuantity| − baselineOutstanding)`，
    其中 `baselineOutstanding = max(0, 借出数量 − 归还数量)`（`:82`）。
    新建物资（`initialization === 'inbound-ledger'`）强制归零（`preview-lifecycle.js:47`、`production-workflow.js:120`）。
    **不要把 `difference` 当"账实不符"直接报警。**

12. **申请人姓名脱敏是分层的。**
    `service.js:13` `masked()` = 首字 + 最多 3 个 `＊`，空值 → `未填写`。
    管理端 actor `revealApplicantNames: true`（`server.js:455`、`preview-materials.mjs:109`）→ `application.applicant` 是真名；
    但 **`inventory.destinations[].applicant` 永远脱敏**（`service.js:68`），`flow.destination` 的兜底拼接也脱敏（`:114`）。
    **不要为了"统一"把 destinations 也换成真名。**

13. **CSV 导出必须防公式注入。**
    `materials-model.js:36-41` `csvCell`：以 `= + - @`（允许前导空白/BOM）或 `\t \r \n` 开头时前置 `'`，再双引号包裹、内部 `"` 翻倍。
    `flowsCsv`（`:61-76`）15 列固定顺序、`\uFEFF` BOM、`\r\n` 行尾、末尾多一个 `\r\n`；
    `syncPending` 导出为 `是/否`，`resolution` 导出为 `JSON.stringify`。
    **走 §6 的 shared 转发，不要在域内重写。**

14. **`reads[].truncated` 必须显式告警。**
    四张表各自带 `{ total, truncated, maxRows }`（`service.js:14`、`:200`）。
    原生在概览（`materials-preview.js:638-643`）与流水（`:1189`）都渲染下界提示。
    **截断时所有统计都是下界，不能当精确值展示**；迁移后必须保留这条 Notice。

15. **停用物资只挡新增入库/出库，不挡归还。**
    `materials-model.js:14-16` `inventoryOperationAllowed`；服务端 `preview-lifecycle.js:68`（409 `preview_material_disabled`）、
    `production-workflow.js:109-113`（409 `material_disabled`，只对 `入库`/`出库` 生效）。
    文案：`该物资已停用，不能登记新的入库或出库；原申请归还仍可继续。`
    **停用后把归还按钮也禁掉是错的。**

16. **W6 是"部分成功"接口。**
    `service.js:383-391`：基本资料先写，预警配置后写；后者失败 → **502** `material_metadata_partial`，
    文案分两种（已保存基本资料 / 未保存）。**此时不能当整体失败回滚 UI，也不能当成功**；
    必须提示"刷新核对后重新保存预警设置"并 `reload()`。

17. **W12/W13 是乐观锁 + 处理中锁。**
    `production-workflow.js:89`：`status !== 'pending' || revision !== body.revision` → 409 `登记状态或版本已变化，请刷新。`
    `:90`：`processing` 中只允许**原审核人按原意见 approve 重试**，不能 reject、不能改内容。
    `:92`：approve 必须 `physicalChecked === true`，否则 400 `请先核对实物、数量和完好情况。`
    `:97`：内部幂等键固定 `material-review:${hash(id)}`，**前端不要传自己的键**。
    **`revision` 必须原样回传列表里的值，不要 +1、不要省略。**

### 2.6 错误码总表（`ApiError.code` 可读，`ErrorLike` 不可读）

`web/lib/api.ts:24` 的 `ApiError` 有 `code`，`:57` 的 `ErrorLike` **没有**。
需要按码分支时先 `instanceof ApiError`。

| code | HTTP | 含义 | 出处 |
| --- | --- | --- | --- |
| `material_validation_failed` | 400 | 默认校验失败 | `service.js:15` |
| `material_sync_pending` | 409 | 存在待同步流水，先 retry-sync | `service.js:159`；`preview-lifecycle.js:138` |
| `material_idempotency_conflict` | 409 | 同键不同指纹 | `service.js:178` |
| `material_history_unverified` | 409 | 注解不可验证 / 出库记录不可验证 | `service.js:187`、`:261` |
| `material_metadata_partial` | 502 | 资料已存、预警未确认 | `service.js:390` |
| `material_storage_failed` | 502 | 读不到字段配置 | `service.js:331` |
| `material_disabled` | 409 | 生产端物资已停用 | `production-workflow.js:112` |
| `materials_schema_pending` | 503 | 登记表未配置完成 | `production-workflow.js:159` |
| `preview_material_disabled` | 409 | 合成端物资已停用 | `preview-lifecycle.js:68` |
| `preview_lifecycle_idempotency_conflict` | 409 | 合成端新建/停用同键不同指纹 | `preview-lifecycle.js:54` |
| `preview_lifecycle_create_failed` | 502 | 合成端新建已回退 | `preview-lifecycle.js:118` |
| `preview_lifecycle_validation` | 400 | 合成端默认校验码 | `preview-lifecycle.js:10` |
| `local_movement_invalid` | 400 | 登记表单适配失败 | `local-movements.js:4` |
| `preview_route_not_found` | 404 | 合成端不提供该接口 | `preview-materials.mjs:293` |
| `preview_loopback_only` / `preview_origin_rejected` | 403 | 合成端只接受本机 + 白名单 Host/Origin | `preview-materials.mjs:169,173` |
| （无 code，仅 message） | 401/403/404/405/409/502/503 | 见 §2.3 各条 | `management-api.js:14,37`；`server.js:6147,6154,6157,6173-6177` |

**没有 code 的 409 也要按文案分支**（例如 `申请单已结清，不能再次归还`、`出库数量须与申请件数一致`）。
统一策略：`ErrorState` 展示 `error.message` 原文 + 重试；**不要自己编文案覆盖服务端文案**，
只有 §4 列出的"缺失确认"处才新增前端文案。

---

## 3. 子区域语义（逐区冻结，字符串逐字照抄）

原生权威文件：`public/app/console/pages/materials-preview.js`（1303 行，下称 **MP**）、
`public/app/console/materials-lifecycle.js`（189 行，下称 **ML**）、
`public/app/console/pages/materials-intake.js`（258 行，下称 **MI**）、
`materials-return-review.js`（61 行，**MR**）、`materials-inbound-review.js`（58 行，**MB**）、`materials-rooms.js`（12 行）。

### 3.1 S1 — 壳、概览、库存台账

**壳**（MP`:1285-1302`）：
`pageHead` label `物资中心` / title `物资管理` / desc `查看库存与借还台账，处理借用审批和待办事项。`，
actions = `扫码定位`（secondary, icon `qr`）+ `刷新数据`（`reloadAction`）。
返回 `{ title:'物资中心', crumb:'物资中心' }`（MP`:1302`）。
顶部 `materialServices('loan',{console:true})`（MP`:1288`）。
节点 class 逐字：`view wspad wspad--wide operations-module material-management-page console-operations-redesign`（MP`:1286-1287`）。
**React 侧只保留语义 class，视觉由 `console-materials.css` 重建；不要照抄 `operations-module` 这类原生全局钩子。**

`asyncRegion` 配置（MP`:631-646`）：skeleton = `skeletonMetrics(4) + skeletonRows(8)`，
`errorTitle:'物资数据无法加载'`，load = `overview(options)`。
render 顺序固定：**summary → 截断 Notice → bodySlot**。
截断文案（MP`:642`）：`` `以下数据读取达到服务端上限：${names.join('、')}。当前统计是下界，不能视为完整总量。` ``，
title `数据读取不完整`，tone `warning`。

**概览**（MP`:866-897`，`renderSummary`）：
四张 `metric` 卡，`unit:'单'`、`animate:false`、`metricRow(cards,{columns:4})`：

| key | label | count 来源 | tone | hint |
| --- | --- | --- | --- | --- |
| `pending` | `待审批` | `stats.pendingCount` | `alert` | `处理借用审批` |
| `checkout` | `待出库` | `applications.filter(canCheckout).length` | `''` | `备货并登记出库` |
| `borrowed` | `借出中` | `stats.borrowedCount` | `''` | `查看归还进度` |
| `overdue` | `逾期未还` | `stats.overdueCount` | `alert` | `跟进逾期归还` |

hint 用 `statusIndicator(hint,{tone: tone==='alert'?'error':'info'})`；
卡片 `aria-label` = `` `${label} ${count} 单，${hint}` ``；点击 → `switchTab('applications', key, {scroll:true})`。
**`checkout` 的 count 必须前端按 `applicationActions().canCheckout` 重算，服务端没有这个统计字段。**

低库存按钮（MP`:881-885`）：class `material-low-stock`、`data-filter="low"`，
内容 `低库存预警` + `` `${fmt.int(stats.lowStockCount)} 项` `` + `查看物资` + `arrowRight`；点击 → `switchTab('inventory','low')`。
库存 dl（MP`:890-892`）：`库存品类` = `fmt.int(stats.categoryCount)` + ` 种`；`台账库存` = `fmt.int(stats.totalCurrentQuantity)` + ` 件`。
meta 行（MP`:893`）：`` `理论总量 ${fmt.int(totalInitialQuantity)} 件 · 差额 ${fmt.signed(totalDifference)} 件` ``，
`stats.disabledQuantity` 非零时追加 `` ` · 含停用 ${fmt.int(disabledQuantity)} 件` ``。
`syncSummary`（MP`:899-906`）给当前筛选对应的卡加 `.is-active` + `aria-pressed`。
**迁移后 `aria-pressed` 必须保留**，这是唯一的"当前筛选"无障碍信号。

**tab 条**（MP`:649-659`）：`segmented`，`ariaLabel:'物资管理视图'`，四项 label 逐字
`任务队列 / 库存台账 / 借用申请 / 出入库流水`。
右侧 caption：`` `数据来源：${snapshot.policy.source}` ``（MP`:1277`），值固定 `物资配置表 + 物资流水表`。
非 tasks tab 的内容包在 `panel panel--raised` 里（MP`:1278`）。

**库存表格**（MP`:939-989`，`renderInventory`）：
- 行过滤（MP`:942-943`）：`health==='low'` 只留 `item.lowStock`；`availability` 为 `disabled` 只留停用、`active` 只留非停用。
  **`lifecycleDemo` 为假时强制 `inventoryAvailability='all'`**（MP`:940-941`）。
- 7 列，顺序与渲染逐字照抄 MP`:949-957`：
  `物资名称`(strong，副行 `` `${center} · ${cabinet} 柜 ${level} 层` ``)、`资产编码`(mono，`fmt.shortCode(code, 8)`)、
  `初始`(right，`fmt.int`)、`当前`(right，`thresholdStatus==='critical'` 时加 `t-accent`)、
  `差额`(right，`fmt.signed`，`>0` 时 `t-muted`)、`阈值`(right，停用或 null → `—`)、`状态`(不可排序)。
- `getKey: row.code`（**不是 id**）、`initialSort:{key:'quantity',direction:'asc'}`、
  `searchPlaceholder:'搜索物资名称、编码或位置'`、`searchKeys:['name','code','center','cabinet','level']`、
  `countLabel: n => `${n} / ${rows.length} 项 · 全台账 ${snapshot.inventory.length} 项``。
- `filters`：`库存状态` select（`全部物资` / `低库存预警`）+ lifecycleDemo 时的 `segmented`
  （`全部` / `启用` / `停用`，`ariaLabel:'物资管理状态筛选'`）。
- `actions`：`inventoryLifecycleEnabled(snapshot,'create')` 时 `新增物资（本地演示）`(primary,sm,plus) + 恒有 `扫码定位`(secondary,sm,qr)。
- `buildRowMenu` 九项（MP`:965-975`），顺序与 disabled 条件逐字：
  `查看资产详情`(eye) / `编辑物资资料`(edit) / lifecycleDemo 时 `停用物资（本地演示）`|`恢复物资（本地演示）`
  （icon `close`|`check`，**`disabled: row.availability!=='disabled' && assetSyncPending(row)`**）/ separator /
  `登记入库`(plus，`disabled: !inventoryOperationAllowed(row,'入库')`) / `登记出库`(upload，同理) / `盘点调整`(scan) / separator /
  `复制资产编码`(copy) / `报损登记`(alert，`variant:'danger'`)。
- 表头（MP`:986-988`）：`health==='low'` 时 h2 = `低库存物资` 且副行显示 `snapshot.policy.thresholdRule`；否则 h2 = `库存台账`。
- `assetSyncPending(item)`（MP`:681-683`）= `item.syncPending || applications.some(a => a.syncPending && a.assetCode === item.code)`。
  **`InventoryItem` 上没有 `syncPending` 字段，必须靠申请单关联推导。**

**库存 inspector**（MP`:685-773`，`shell.openInspector`）：
eyebrow `库存资产`、title `item.name`、subtitle `` `${item.code} · ${item.center}` ``。
body 顺序：健康 badge + `badge(`${cabinet} 柜 ${level} 层`,{tone:'neutral',iconName:'pin'})` →
大数字 `quantity` + caption `` `${unit} · 在库${availability==='disabled'?'（已停用）':''}` `` →
`initial` 非零时 `barTrack([{label:'当前在库',value:quantity,color: 停用或lowStock ? 'var(--warning)':'var(--success)'},{label:'差额',value:max(0,initial-quantity),color:'var(--error)'}])` →
divider → `definitionList` 八行（MP`:712-721`）：
`资产编码`(copyableCode) / `初始数量` / `当前数量` / `库存差额`(`fmt.signed`) / `预警阈值`(`thresholdText`) /
`新系统流水` = `` `入 ${inbound} / 出 ${outbound} / 还 ${returned} / 损 ${loss}` `` /
`未关联差额` = `untrackedDifference ? `${n} ${unit}` : '无'` /
有 `availability` 时追加 `管理状态`(`停用`|`启用`) 与 `状态原因`(`availabilityReason || '未填写'`)。
随后四条条件 Notice（MP`:722-736`）：
- 停用：`已停用，库存仍保留在台账中。禁止入库与新增出库；原借出物资可以归还，盘点和报损可以继续核查。`(warning)
- `inventoryLifecycleEnabled(snapshot,'availability') && availability!=='disabled' && assetSyncPending(item)`：
  `此物资有关联申请状态待同步，请先到出入库流水恢复同步，再停用。`(warning, title `暂时不能停用`)
- `untrackedDifference` 非零：`请核对历史库存差额，再进行盘点调整。`(warning, title `存在未关联的差额`)
- `availabilityHistory?.length`：标题 `物资状态历史（本地演示）`，**倒序**（`.slice().reverse()`），
  每条 `` `${{create:'新增',disable:'停用',restore:'恢复'}[action] || '状态变更'} · ${operator||'未记录操作人'}` `` +
  `` `${fmt.dateTime(date)} · ${reason||'未填写原因'}` ``。
  **标题里的"（本地演示）"是原生写死的，生产端也这么显示；迁移后按 `capabilities.inventoryLifecycle.mode` 决定后缀，见 §4-D8。**
- `destinations?.length`：标题 `已关联的流转去向`，**只取前 6 条**，每行 `arrowRight` + `destination.label`(truncate) + `destination.quantity`。
- 末尾 `资产二维码`：`<img class="qr qr--sm" alt={`${item.name} 资产二维码`} src={qrUrl(item.id)}>` +
  caption `二维码只编码不透明资产码，不含姓名、用途或数量。扫码查询同样需要有效会话。`

footer（MP`:754-772`）：一行三键 `入库`(primary,sm,plus) / `出库`(secondary,sm,upload) / `盘点`(secondary,sm,scan)，
前两个按 `inventoryOperationAllowed` 禁用，**盘点永不禁用**；
`编辑物资资料`(secondary,sm,block) → 成功后 `closeInspector()` + `reload()`；
lifecycleDemo 时 `停用物资（本地演示）`|`恢复物资（本地演示）`（danger|secondary，禁用条件同上）；
`报损登记`(danger,sm,block,alert)。

**库存操作抽屉**（MP`:154-320`，`openTransactionDrawer(item,{defaultOperation='入库',onDone})`）：
- `allowedOperations = OPERATIONS.filter(inventoryOperationAllowed)`；
  `operation = inventoryOperationAllowed(item,defaultOperation) ? defaultOperation : '盘点增加'`（MP`:155-156`）。
  **停用物资打开时默认操作自动落到 `盘点增加`，不是 `入库`。**
- `idempotencyKey = newIdempotencyKey('TX')`，**打开时生成一次**（MP`:157`）。
- 字段：`数量`(number,min 1,step 1,value `'1'`,required)、
  `流转去向`(placeholder `例如：仙林校区献血宣传日 · 张同学领用`，hint `出库必须写明去向，便于后续追溯差额。`)、
  `核查说明`(multiline,rows 2,maxlength 1000,placeholder `异常、损耗或与台账不一致的情况`)。
- `renderImpact`（MP`:172-192`）：`hintNode` = 当前 operation 的 `hint`；
  `destinationField.hidden = !needsDestination`；`note.required = ['盘点增加','盘点减少','报损'].includes(operation)`，
  required 时 placeholder 换成 `请说明盘点差额或报损原因（必填）`，否则 `可选：记录交接或核查情况`。
  数量非法 → Notice `请填写正整数数量后查看库存变化。`(neutral)；
  否则 `impactPreview({label:`${item.name} 当前数量`, from:item.quantity, to:after, unit:` ${item.unit}`})`，
  `after<0` → Notice(error, title `无法提交`) `` `库存不足：当前只有 ${item.quantity} ${item.unit}，无法扣减 ${Math.abs(delta())} ${item.unit}。服务端也会拒绝这次写入。` ``；
  `after<=threshold` 且阈值启用 → Notice(warning, title `将触发低库存预警`) `` `提交后将低于预警阈值 ${item.threshold} ${item.unit}，建议同时安排补充。` ``。
- `segmented` 操作类型，`ariaLabel:'操作类型'`。提交按钮 label **`预览并确认写入`**(primary,check)。
- 抽屉：eyebrow `库存操作`、title `item.name`、description `` `${item.code} · ${item.center} · ${item.cabinet} 柜 ${item.level} 层` ``、**width 520**。
  停用时 body 首条 Notice(warning) `此物资已停用，仍可核查盘点或报损；禁止入库与新增出库。`（MP`:215`）。
- 提交（MP`:265-320`）：先本地校验 `quantity + delta() < 0` → `shake(impactSlot)` + `notify.warning('库存不足','请调整数量后再提交。')`；
  再 `confirmAction`（MP`:272-277`）：title `` `确认${operation} ${quantity} ${item.unit}？` ``，
  description `` `${item.name}（${item.code}）的当前数量将从 ${item.quantity} 变为 ${item.quantity+delta()} ${item.unit}。` ``，
  confirmLabel `` `确认${operation}` ``，**`tone: operation==='报损'||operation==='盘点减少' ? 'danger':'neutral'`**。
- 成功：`duplicate` → `notify.info('这次操作已经记录过','库存已更新。')`；否则 `notify.success(`${operation}已记录`, `${item.name} · ${quantity} ${item.unit}`)`。
  抽屉 body 换成 `receipt({title:`${operation}已写入物资流水`, rows:[['物资',`${name}（${code}）`],['操作',`${operation} ${quantity} ${unit}`],['操作后库存', item ? `${quantity} ${unit}` : '请刷新台账核对实际数量']]})`
  + Notice(info) `可以在「出入库流水」中核对这条记录。`；footer 换成单个 `完成`(primary)。
- 失败：`saveStatus` 内 Notice(error, title `库存操作未完成`)，文案 `error.message || '请保留填写内容，核对后重试。'`；
  `ApiError && (isConflict || status===400)` → 额外 `notify.warning('写入被拒绝', error.message)` 并**保留抽屉内容**；否则 `reportError`。

**编辑物资资料抽屉**（MP`:69-149`）：eyebrow `物资资料维护`、title `item.name`、description `item.code`、**width 520**。
body 首条 Notice(info)：`库存数量通过出入库、盘点和报损调整。这里只维护名称、单位、存放位置和预警设置。`
先 `skeletonRows(4)`，`schema()` 成功后渲染七个字段，label 逐字（MP`:90`）：
`物资名称 / 计量单位 / 存放中心 / 柜号 / 层数 / 预警阈值 / 启用库存预警`。
`thresholdEnabled` 固定两项 `启用`/`关闭`（value `'true'`/`'false'`）；其余字段用 `schema.fields[k].options`，
**当前值不在选项里时前插 `` `${value||'未设置'}（当前值）` ``**（MP`:97`）。
`disabled: !editable`，hint `数据表中没有可编辑的对应列。`；`threshold` hint `低于或等于该数量时预警。`；maxlength 120。
`thresholdEnabled==='false'` 时 `threshold` 控件禁用（MP`:102-105`）。
提交按钮 `保存物资资料`，**`schema.fields` 全不可编辑时禁用**（MP`:106`）。
schema 失败 → Notice(error, title `资料配置加载失败`) + `重试加载` 按钮（MP`:110`）。
提交只发**变化过的可编辑字段**（MP`:114-137`）；`threshold` 在"从关闭切到启用"时即使值未变也要发（`enabling` 判定在 MP`:118`）。
空 body → `notify.info('没有需要保存的改动','修改资料后再保存。')`。
失败 → Notice(warning)，title 按 `error.code==='material_metadata_partial'` 选 `部分资料已保存，请刷新核对` 或 `资料未保存`（MP`:145`）。

**新增物资抽屉**（ML`:36-145`，`openInventoryCreateDrawer({capabilities,onDone,inbound=false})`）：
- **`inventoryLifecycleEnabled({capabilities},'create')` 为假直接 return，不开抽屉**（ML`:37`）。
- `local = capabilities.inventoryLifecycle.mode === 'local-demo'`（ML`:38`）。
- eyebrow：`inbound ? '首次入库' : local ? '本地演示 · 新增物资' : '新增物资'`；
  title：`inbound ? '新增物资并入库' : '新增物资资料'`；**width 540**（ML`:48`）。
- 首条 Notice(neutral)（ML`:49`）：
  inbound → `填写新物资资料和本次到货数量。系统自动生成类别码，并记录首次入库，无需再登记同一批数量。`
  否则 → `资产编码由系统生成。创建后以首条入库记录登记初始库存并保留来源；初始数量为 0 时不生成空流水。`
- 八字段 label（ML`:8-11`）：`物资名称 / 计量单位 / 存放中心 / 柜号 / 层数 / 初始库存数量 / 预警阈值 / 启用库存预警`；
  **inbound 时 `initialQuantity` 的 label 换成 `首次入库数量`、min 1、required**（ML`:82-84`）。
- `idempotencyKey = newKey('NEW')`（ML`:43`，`newKey` 在 ML`:13`，随机段 `slice(2,10)`）。
- 预览 Notice（ML`:57-59`，title `新增预览`）：数量非法 → warning；
  否则 `` `创建后在库数量为 ${quantity} ${unit}。` `` + （`quantity ? '本次数量将登记为一条入库流水，无需再次入库。' : '只创建资料，不生成空入库流水。'`）。
- 能力缺失 → Notice(warning) `当前环境尚未开放新增物资。`（ML`:72`）；
  字段不支持 → `字段配置尚不完整，暂时不能新增物资。`（ML`:93`）；
  schema 失败 → Notice(error, title `新增表单无法加载`) + `重试加载`（ML`:99`）。
- 提交按钮：`inbound ? '新增并入库' : local ? '预览并新增物资（本地演示）' : '新增物资'`(primary,plus)。
- `confirmAction`（ML`:127-128`）title：`确认新增物资并入库？`|`确认新增本地演示物资？`|`确认新增物资？`。
- 成功 receipt title（ML`:132`）：`duplicate` → `本次新增已有记录，当前资料如下`；
  否则 inbound → `新物资已入库`、local → `本地演示物资已创建`、其他 → `物资资料已创建`。
  行含 `初始 / 当前数量` = `` `${item?.initial ?? body.initialQuantity} / ${item?.quantity ?? body.initialQuantity} ${unit}` ``、
  `管理状态` = `停用`|`启用`（ML`:134`）。
- 失败 → Notice(error, title `物资新增未完成`)；`error.code?.includes('idempotency')` 时**追加** Notice(warning)
  `这次新增已有提交记录，不能改用另一份资料重试。请先核对台账；若确实需要新增另一项物资，关闭此面板后重新新增。`（ML`:141`）。

**停用/恢复抽屉**（ML`:147-189`，`openAvailabilityDrawer(item,{capabilities,onDone})`）：
- `inventoryLifecycleEnabled(...,'availability')` 为假直接 return（ML`:148`）。
- `availability = item.availability==='disabled' ? 'active':'disabled'`；`action = availability==='disabled' ? '停用':'恢复'`（ML`:150-151`）。
- `reasonField` label `` `${action}原因` ``，required、multiline、rows 3、**maxlength 1000**，
  placeholder 停用 → `例如：设备故障，等待检修；暂停新增借出。`，恢复 → `例如：检修完成，已确认可继续使用。`（ML`:152`）。
- `idempotencyKey = newKey(availability==='disabled' ? 'DISABLE':'RESTORE')`（ML`:154`）。
- 提交按钮 `` `确认${action}${local?'（本地演示）':''}` ``，**停用 `variant:'danger'` icon `close`，恢复 `primary` icon `check`**（ML`:155`）。
- eyebrow `` `${local?'本地演示 · ':''}${action}物资` ``、title `item.name`、description `item.code`、**width 500**（ML`:156`）。
- 首条 Notice（ML`:157-159`）：停用(warning) `停用保留库存数量和全部历史；停止入库与新增出库，已借出的物资仍可归还，盘点和报损仍可核查。待同步记录须先恢复。`；
  恢复(info) `恢复后重新允许入库和新增出库；库存数量及原有停用历史保留。`
- 校验：`!reason || reason.length>1000` → `请填写 1 至 1000 字的原因`（ML`:167`）。
- `confirmAction`（ML`:171-173`）title `` `确认${action}${local?'本地演示':''}物资？` ``，
  description `` `${item.name}（${item.code}）将${action}；在库数量仍为 ${item.quantity} ${item.unit}。原因：${reason}` ``，
  confirmLabel `` `确认${action}` ``，**tone 停用 `danger`、恢复 `neutral`**。
- 成功 receipt title：`duplicate` → `本次状态操作已有记录，当前资料如下`，否则 `` `${local?'本地演示':''}物资已${action}` ``；
  四行 `物资 / 管理状态 / 当前状态原因 / 在库数量`（ML`:176-179`）。
- 失败 → Notice(error, title `` `${action}未完成` ``)；`code?.includes('idempotency')` 追加
  `这次状态变更已有提交记录，请先核对台账和状态历史，再关闭面板重新操作。`（ML`:185`）。

**扫码定位抽屉**（MP`:1211-1267`）：eyebrow `扫码定位`、title `按资产编码定位库存`、
description `扫码查询需要有效会话；未注册或格式不正确的编码会被拒绝。`、**width 460**。
字段 `资产编码`(placeholder `NJU-RC-XXXXXXXX`，hint `可用扫码枪直接输入，或手工录入二维码内容。`，iconName `qr`)。
Enter 触发查询。前端先校验 `/^NJU-RC-[A-Za-z0-9_-]+$/`，不匹配 → `编码格式应为 NJU-RC- 开头` + `shake`。
成功 receipt title `` `已定位：${item.name}` ``，行 `资产编码 / 位置 / 当前数量 / 预警阈值`，
有 `availability` 时追加 `管理状态`（`停用（允许原借出归还）`|`启用`）与 `状态原因`。
下方三键 `入库`(primary,sm,plus) / `出库`(secondary,sm,upload) / `查看详情`(ghost,sm)，
**都先 `drawer.close()` 再开下一个抽屉/inspector**。失败 → Notice(error, title `查询失败`)。

### 3.2 S2 — 任务队列与借用申请

**任务队列**（MP`:908-937`，`renderTasks`）：四组，`material-task-grid`：

| key | label | items | empty |
| --- | --- | --- | --- |
| `pending` | `待审批借用` | `snapshot.pending` | `暂无待审批申请。` |
| `checkout` | `待出库借用` | `applications.filter(canCheckout)` | `暂无等待出库的申请。` |
| `overdue` | `逾期未还` | `snapshot.overdue` | `暂无逾期记录。` |
| `abnormal` | `归还异常` | `snapshot.abnormalReturns` | `暂无归还异常。` |

排序（MP`:916-917`）：`overdue` 组按 `overdueDays` 降序，其余按 `plannedReturnDate` **字符串降序**（空串排最后）。
组头：h2 label + `badge(`${items.length} 单`,{tone: pending/overdue/abnormal → 'error'，checkout → 'neutral'})` +
`查看全部`(ghost,sm,iconAfter `arrowRight`，`ariaLabel:`查看全部${group.label}``) → `switchTab('applications', group.key)`。
**只渲染前 3 条**（`.slice(0,3)`）；超过 3 条时底部 caption
`` `显示前 3 单，另有 ${items.length-3} 单，点击"查看全部"处理。` ``（MP`:935`，注意原生用的是中文弯引号）。
行内容：`purpose`(t-secondary t-strong t-clamp-2) + `` `${applicant} · ${items}` ``(t-caption t-clamp-1) +
`fmt.shortCode(code)` + （`overdueDays ? badge(`逾期 ${n} 天`,{tone:'error'}) : applicationStatus(status)`）+ `chevronRight`。
整行是 `<button>`，点击 → `showApplicationInspector`。

**借用申请表格**（MP`:991-1036`，`renderApplications`）：
六个筛选（MP`:992-994`）：`all 全部申请 / pending 待审批 / checkout 待出库 / borrowed 借出中 / overdue 逾期未还 / abnormal 归还异常`。
行集合（MP`:1000-1002`）：**`[...snapshot.applications].reverse()`**（服务端已按 overdueDays 降序，反转后是升序），再按筛选过滤：
`borrowed` → `!returned && status.includes('借出')`；`checkout` → `applicationActions().canCheckout`；
`pending`/`overdue`/`abnormal` → 对应快照数组的 **id 集合**；`all` → 不过滤。
8 列（MP`:1005-1017`）：`申请单`(mono，`fmt.shortCode(code)`) / `借用用途`(strong，副行 `items`) / `申请人` /
`件数`(right) / `拟归还`(`fmt.date`) / `状态`(不可排序，`applicationStatus` + `badge(`逾期 ${n}`,{tone:'error'})`) /
`审批`(badge，`approvalMode==='automatic'` → `自动通过`；tone：`审批通过`→success，`审批不通过`|`待审核`→error，其余 warning) /
`出库登记`(不可排序，`canCheckout` 时 `登记出库`(secondary,sm) 按钮，**必须 `stopPropagation` 阻止行点击**，否则 `—`)。
`getKey: row.id`、`initialSort:{key:'plannedReturnDate',direction:'desc'}`、
`searchPlaceholder:'搜索用途、物资或申请人'`、`searchKeys:['purpose','items','applicant','code']`、
`countLabel: n => `${n} / ${rows.length} 单 · 全部 ${snapshot.applications.length} 单``。
`buildRowMenu` 五项（MP`:1025-1031`）：`查看申请详情`(eye) / separator /
`审批通过`(check，`disabled:!canApprove`，**onSelect 只是打开 inspector，不直接审批**) /
`登记出库`(upload，`disabled:!canCheckout`，→ `goToCheckout`) / `登记归还`(download，`disabled:!canReturn`，→ 归还抽屉)。
表头 h2 = 当前筛选 label，副行 `点击申请查看详情，办理审批、出库与归还。`（MP`:1035`）。

**申请 inspector**（MP`:775-859`）：eyebrow `借用申请`、title `application.purpose`、
subtitle `` `${application.code} · ${application.applicant}` ``。
badge 行：`applicationStatus(status)` + 审批 badge（同上规则）+ `逾期 ${n} 天`(error,alert) +
`returnStatus.includes('物品缺失')` → `归还异常`(error) + `syncPending` → `状态待同步`(warning)。
`definitionList` 十四行（MP`:793-807`），逐字：
`申请单号`(copyableCode) / `申请人` / `借用物资` / `审批方式`（`automatic` → **`马甲免人工审批`**，否则 `人工审批`）/
`借用件数` = `` `${quantity} 件` `` / `拟借用` / `拟归还` / `实际借出` / `实际归还`（均 `fmt.date`）/
`归还状态` = `fmt.text(returnStatus,'未登记')` / `原出库资产` = `assetCode || '未关联'` /
`累计归还 / 损耗` = `` `${returnedQuantity??0} / ${lossQuantity??0} 件` `` / `剩余待核销` = `` `${returnProgress(application).outstanding} 件` ``。
**`剩余待核销` 用 `returnProgress()` 而不是 `outstandingQuantity`**：后者在 `unverified` 时是 `null`，前者会退回 `quantity`。
这是刻意的展示兜底，不要"修正"成 `?? '—'`。

下一步 Notice（MP`:808-817`，**互斥优先级从上到下**）：
1. `syncPending` → warning，title `需要恢复同步`：`流水已经记录，申请状态尚未同步。请到出入库流水重试同步，再继续操作，避免重复扣增库存。`
2. `returnProgress==='unverified' || (!assetCode && (actualBorrowDate || status.includes('借出')))` → warning，title `历史借还资料待核实`：
   `这张历史申请的出库资产或归还数量无法完整核实，无法安全登记归还，请先核查流水。`
3. `canApprove` → info，title `下一步：审批`：`审批通过后才能出库。通过不需要填写理由；不通过必须说明原因，理由会写回 SeaTable。`
4. `canCheckout` → info，title `下一步：登记出库`：`出库需要绑定库存资产编码并上传现场照片，系统会同时写入流水与申请状态。`
5. `canReturn` → info，title `下一步：登记归还`：`归还按「实际归还数量 + 损耗数量」判断是否结清；存在损耗时会保留异常状态进入关注队列。`
6. 否则 neutral：`这张申请单当前没有待执行的动作。`

footer（MP`:820-857`）：
- `canApprove` → 一行两键：`审批通过`(primary,sm,check) 与 `不通过`(danger,sm,close)。
  **审批通过必须 `confirmAction`**（MP`:831-835`）：title `确认审批通过？`，
  description `` `${applicant} 申请借用「${items}」，用途：${purpose}。通过后即可登记出库。` ``，confirmLabel `审批通过`，**tone 缺省 neutral**。
  成功 → `notify.success('已审批通过', purpose)` + `closeInspector()` + `reload()` + **`shell.refreshTodos()`**。
  失败 → `reportError(error,'审批未完成')`。
  `不通过` → `openRejectDrawer`，onDone 同样 `closeInspector + reload + refreshTodos`。
- `canCheckout` → `登记出库`(primary,sm,block,upload)：**先 `closeInspector()` 再 `goToCheckout()`**。
- `canReturn` → `登记归还`(primary,sm,block,download)：直接开归还抽屉，onDone `closeInspector + reload`。

`goToCheckout`（MP`:861-863`）：**再查一次 `applicationActions().canCheckout`**，通过才
`navigate('/console/materials/intake?applicationId=' + encodeURIComponent(id))`。

**不通过抽屉**（MP`:325-362`）：eyebrow `借用审批`、title `` `不通过：${purpose}` ``、
description `` `${applicant} · ${items}` ``、**width 460**。
首条 Notice(warning)：`不通过后申请状态会变为「审批不通过」，理由会写入 SeaTable，申请人可以据此调整后重新申请。`
`不通过理由`(required,multiline,rows 3,placeholder `说明原因，便于申请人调整后重新提交`，**无 maxlength**)。
提交按钮 `确认不通过`(**danger**,close)。空理由 → `必须填写不通过理由` + shake。
**原生此处没有 `confirmAction`**（理由本身就是确认载体）；迁移后保持一致，见 §4-D1。
成功 → `notify.success('已登记不通过', purpose)` + close + onDone。
失败 → `ApiError && (isConflict||status===400)` → `notify.warning('操作被拒绝', error.message)`；否则 `reportError(error,'审批未完成')`。

**借还抽屉**（MP`:364-615`，`openFulfilmentDrawer(application, inventory, {mode,onDone})`）：
- `idempotencyKey = newIdempotencyKey(isCheckout ? 'OUT':'RET')`（MP`:366`）。
- **前置守卫（MP`:369-372`）：`syncPending || returnProgress==='unverified' || (!isCheckout && !originalItem)` →
  `notify.warning('暂时不能登记', syncPending ? '请先在出入库流水中恢复申请状态同步。' : '原出库或归还历史尚未核实，请先核查历史流水。')` 后直接 return，不开抽屉。**
  这是 Notice 而非 ErrorState 的合理用法（动作被拒，不是区域加载失败），迁移后保留为 `notify.warning`。
- 字段（MP`:374-386`）：
  `资产编码`(required；checkout 初值 `''`、可选，return 初值 `application.assetCode`、**disabled**，
  hint `归还固定关联原出库资产，不能改为其他物资。`)。
  选项 label 逐字：`` `${item.name} · ${item.code} · 现有 ${item.quantity} ${item.unit}${item.availability==='disabled' ? ' · 停用（允许归还）' : ''}` ``；
  **checkout 时选项先按 `inventoryOperationAllowed(item,'出库')` 过滤，return 时不过滤**。
  `出库数量`|`实际归还数量`(number，min checkout 1 / return 0，初值 checkout `application.quantity||1`、return `previous.outstanding`，required)。
  `损耗数量`(**仅 return**，number,min 0,初值 `'0'`，hint `无法归还、损坏或丢失的件数。填写后申请会标记为归还异常。`)。
  `流转去向`(**仅 checkout**，初值 `` `${applicant} · ${purpose}` ``，hint `默认使用申请人与借用用途，可按实际情况调整。`)。
  `出库备注`|`归还核查说明`(multiline,rows 2,maxlength 1000,placeholder `现场交接情况`|`外观、配件与功能核查结果`)。
- 照片（MP`:388-397`，hint 在 MP`:495`）：`<input type="file" accept="image/jpeg,image/png,image/webp">`，
  label `现场照片`(checkout，带 `必填` 标记) | `归还照片`(return)，
  hint `JPG / PNG / WebP，单张不超过 8 MB。多次操作的照片会追加保存。`
  `photoId = `material-photo-${idempotencyKey}``，error 节点 `aria-live="polite"` 且 `aria-describedby` 关联。
- `renderImpact`（MP`:434-467`）：checkout 且选中物资停用 → Notice(error) `此物资已停用，不能用于新增借出。请选择启用的物资。`
  数量用 `integerInput(value,{allowZero:!isCheckout})`，损耗 `allowZero:true`；任一非法 → Notice(neutral) `请填写整数数量后查看库存与结算预览。`
  `after = item.quantity + (isCheckout ? -quantity : quantity)`（MP`:451`）→ `impactPreview`；`after<0` → Notice(error,`无法提交`) `` `库存不足：当前 ${item.quantity} ${item.unit}。` ``。
  **return 额外追加"累计归还结算预览" Notice**（MP`:456-465`，title 固定 `累计归还结算预览`）：
  `exceeds` → tone error，文案 `` `实际归还与损耗之和不能超过剩余待核销的 ${previous.outstanding} ${item.unit}。` ``；
  否则 tone = `outstanding===0 && loss===0 ? 'success' : 'warning'`，文案
  `` `已归还 ${previous.returned}、已登记损耗 ${previous.loss}；本次后累计归还 ${progress.returned}、损耗 ${progress.loss}，剩余待核销 ${progress.outstanding} / ${progress.borrowed} ${item.unit}。` `` +
  （`progress.loss ? '损耗将保留在异常核查记录中。' : ''`）。
- 抽屉：eyebrow `登记出库`|`登记归还`、title `application.purpose`、
  description `` `${applicant} · ${items} · ${quantity} 件` ``、**width 540**。
  提交按钮 `确认出库`|`确认归还`(primary,check)。
- 提交校验（MP`:507-556`）：未选物资 → `请选择资产编码`；checkout 且停用 → `停用物资不能用于新增借出`；
  **return 且 `quantity+loss > previous.outstanding` → 拒绝**（MP`:542-546`）；
  **checkout 且 `quantity > item.quantity` → 拒绝**（MP`:547-551`）；checkout 无照片 → 拒绝。
- `confirmAction`（MP`:560-567`）：title `确认登记出库？`|`确认登记归还？`；
  description checkout → `` `${item.name}（${item.code}）出库 ${quantity} ${item.unit}，库存预览 ${item.quantity} → ${item.quantity-quantity}。` ``；
  return → `` `${item.name}（${item.code}）实际归还 ${quantity}、损耗 ${loss} ${item.unit}，登记后剩余待核销 ${previous.outstanding-quantity-loss} ${item.unit}。` ``；
  confirmLabel `确认出库`|`确认归还`；**`tone: loss>0 ? 'danger':'neutral'`**。
- FormData（MP`:570-577`）：`assetCode / quantity / note / idempotencyKey`，checkout 追加 `destination`，return 追加 `lossQuantity`，有照片追加 `photo`。
- 成功三分支（MP`:584-586`）：**`syncPending` → `notify.warning('流水已记录，状态待同步', payload.message || '请在出入库流水中重试同步，勿重复登记。')`**；
  `duplicate` → `notify.info('这次操作已经记录过','请查看最新记录。')`；否则 `notify.success('出库已登记'|'归还已登记', `${item.name} · ${quantity} ${item.unit}`)`。
  receipt title `出库已写入流水`|`归还已写入流水`，行：`申请单`(code) / `物资` / `数量` / return 追加 `本次损耗` /
  `操作后库存`（无 item 时 `请刷新台账核对`）/ return 且有 application 时追加 `累计归还 / 损耗` 与 `剩余待核销`。
- 失败（MP`:609`）：`error.code==='material_sync_pending'` → `notify.warning('请先恢复状态同步', error.message)`，否则 `notify.warning('操作未完成', error.message)`。

### 3.3 S3 — 出入库流水（in-page tab）

**筛选区**（MP`:1107-1116`）八个字段，label 与选项逐字：
`关键词`(placeholder `物资、编码、去向或备注`) /
`资产编码`(select，`全部物资` + `` `${item.name} · ${item.code}` ``) /
`操作类型`(select，`全部操作` + **五项 OPERATIONS 再加 `归还`**，共六项) /
`操作人`(placeholder `按操作人搜索`) / `起始日期`(date) / `结束日期`(date) /
`核查范围`(select，`全部流水` / `仅损耗 / 报损 / 待同步`，后者 value **`'true'`**) /
`每页条数`(select，`'25'/'50'/'100'`)。
按钮行：`查询流水`(primary,sm,search) / `清空条件`(ghost,sm) / spacer / `导出当前页 CSV`(secondary,sm,download)。
**所有字段 Enter 都触发查询**（MP`:1146`）。
`清空条件` 把 `flowState` 重置为 `{page:1,pageSize:25,q:'',assetCode:'',operation:'',operator:'',from:'',to:'',errorOnly:''}`（MP`:1134`）。
`from > to` → 给 `to` 字段 `setError('结束日期不能早于起始日期')` + focus，**不发请求**（MP`:1138-1140`）。
底部 caption（MP`:1204`）：`导出包含当前页的已查询记录，不会导出其他页。点击流水可填写或更新核查说明，也可恢复待同步申请。`

**加载与序号守卫**（MP`:1148-1199`）：`const version = ++flowVersion`；
`aria-busy=true`、导出与查询按钮禁用、`clear(rowsSlot)` + `skeletonRows(6)`；
响应回来 `version !== flowVersion` 直接丢弃（MP`:1158`、`:1193`）。
**`payload.page > max(1,totalPages)` 时自动回退到最后一页并重新加载**（MP`:1159-1163`）。
成功后 `currentRows = payload.flows`、`loadedPage = payload.page`、`flowState.page = payload.page`。

**表格**（MP`:1168-1185`）9 列：
`操作`(badge，tone：`入库`/`归还`/`盘点增加` → success，`报损` → error，其余 accent) /
`物资`(strong) / `资产编码`(mono，`fmt.shortCode(code,8)`) / `数量`(right) / `损耗`(right，`loss||0`) /
`库存变化`(不可排序，`` `${before} → ${after}` ``) / `操作人` / `时间`(`fmt.dateTime`) /
`核查`(不可排序，**四态优先级**：`syncPending` → `状态待同步`(warning)；`resolution` → `已有核查说明`(neutral)；
`loss>0 || operation==='报损'` → `报损待核查`|`损耗待核查`(error)；否则 `已记录`(success))。
`getKey: row.id`、**`searchable:false`**（搜索在服务端）、
`countLabel: n => `本页 ${n} 条 · 筛选结果共 ${payload.total} 条``、
`empty: emptyState({iconName:'search', title:'没有符合条件的流水', description:'可以清空条件或扩大日期范围。'})`、
`onRowClick` → `showFlowDrawer`、`buildRowMenu` 单项 `查看 / 核查流水`(eye)。

**分页**（MP`:1186-1188`）：`上一页`(secondary,sm，`page<=1` 禁用) / `下一页`(secondary,sm，`page>=totalPages` 禁用)，
中间 caption `` `第 ${page} / ${max(1,totalPages)} 页 · 按时间从新到旧` ``。
翻页后 `loadPage(true)` → **焦点落到可用的那个翻页按钮**（MP`:1191`）。
`reads` 任一截断 → Notice(warning, title `流水读取不完整`)
`数据读取达到上限，当前筛选结果不完整，导出仅包含本页已读取的数据。`（MP`:1189`）。
失败 → `currentRows=[]`、Notice(error, title `流水查询失败`) `error.message || '无法读取物资流水。'` + `重试查询`(secondary)（MP`:1192-1196`）。

**CSV 导出**（MP`:1120-1129`）：`new Blob([flowsCsv(currentRows)],{type:'text/csv;charset=utf-8'})` →
`URL.createObjectURL` → 临时 `<a download={`物资流水-当前页${loadedPage}.csv`}>` → click → remove →
`setTimeout(()=>URL.revokeObjectURL(url),1000)`。**只导出当前页**，按钮在无行时禁用。
迁移后改用 §5 的下载原语，但**文件名格式与"仅当前页"语义必须保留**。

**流水核查抽屉**（MP`:1038-1104`）：eyebrow `物资流水核查`、title `` `${flow.operation} · ${flow.material}` ``、
description `flow.id`、**width 560**。
`definitionList` 九行（MP`:1091-1096`）：`资产编码`(copyableCode) / `关联申请`(`applicationId||'无'`) /
`数量 / 损耗` = `` `${quantity} / ${loss||0}` `` / `库存变化` = `` `${before} → ${after}` `` / `操作人` /
`时间`(`fmt.dateTime`) / `流转去向`(`destination||'未填写'`) / `原操作备注`(`note||'未填写'`) /
`已有核查记录` = `` `${resolution.note||'未填写'}（${resolution.operator||'未记录操作人'} · ${fmt.dateTime(resolution.date)}）` `` 或 `未填写`。
`syncPending` 时插入 Notice(warning, title `状态待同步`)
`这条流水已影响库存，但申请状态待同步。恢复同步会沿用现有流水，不能重复登记相同操作。` + `重试申请状态同步`(secondary,refresh) 按钮。
`核查说明`|`更新核查说明`(multiline,rows 3,maxlength 1000,初值 `resolution?.note||''`,
hint `保存会更新本条流水的核查说明；不会结清借用单或清除损耗标记。`,placeholder `记录核查结果、后续处置及负责人。`)。
footer：`关闭`(ghost) + `保存核查说明`(primary,check)。
保存校验：空 → `请填写核查说明`；**与初值相同 → `notify.info('没有需要保存的改动','修改核查说明后再保存。')` 且不发请求**。
保存期间禁用 retry 按钮与 textarea；成功 → `notify.success('核查说明已保存','原流水与数量未改动。')` + close + reload；
失败 → Notice(error, title `核查说明未保存`)。
retry 成功 → `notify.success('申请状态已同步','恢复同步未重复写入库存流水。')`、移除 syncNotice、隐藏 retry 按钮、
追加 Notice(success) `申请状态已同步，库存没有重复变更。填写中的核查说明已保留，可继续保存。` + reload；
retry 仍 pending → Notice(warning) `payload.message || '申请状态仍待同步，请稍后再试。'`；
retry 失败 → Notice(error, title `恢复同步失败`)。
**两个按钮互斥禁用**（MP`:1049-1050`、`:1064-1065`），迁移后必须保留，否则并发写入会撞锁。

### 3.4 S3 — `/console/materials/intake`（独立 document）

MI`:66-73`：`materialServices('intake',{console:true})` +
`pageHead` label `物资服务` / title `出入库登记` / desc `选择入库或出库，关联借用记录，核对实物后更新库存与借用状态。`，
actions = `核对用户归还`(secondary, href `/console/materials/returns`) + `刷新记录`(ghost) + `查看共用台账`(ghost, href `/console/materials`)。
返回 `{title:'出入库登记', crumb:'出入库登记'}`（MI`:257`）。
两栏：左 `panel material-scan-form`，右 `panel material-registration`。
两个步骤标题用 `materialSection`（`public/app/shared/material-ui.js`）：
`选择登记业务` / `先选择入库或出库，关联借用记录后核对物资。` / `01`（MI`:44`），
`核对与登记` / `核对物资、数量和来源 / 去向后确认。` / `02`（MI`:72`）。
**`materialSection` 不可转发（FOUNDATION §11.2），S3 在域内用 `Panel` + 步骤标号重建。**

**能力门（MI`:239-244`）**：`schema()` 与 `overview()` 并发拉取；
`enabled = (mode==='local-only' && remoteWrites===false) || (mode==='production' && remoteWrites===true)`。
**`local-only + remoteWrites:true` 或 `production + remoteWrites:false` 都视为未开放**，
显示 Notice(warning) `当前环境尚未开放出入库登记，请联系物资负责人。`，全部控件禁用。
`create.hidden = !inventoryLifecycleEnabled(schema,'create')`。

**表单联动（MI`:88-112`，`updateReason`）**：
- `direction` 改变 → 重建 `reason` 选项：`in` → `['借用归还', ...MOVEMENT_REASONS.in 去掉 '借用归还']`（即 `借用归还/采购/捐赠/调拨/其他`）；
  `out` → `MOVEMENT_REASONS.out`（`借用备货/领用/消耗`），**`借用备货` 的显示文案是 `借用出库`，value 仍是 `借用备货`**。
- `loanFields.hidden = !returning() && !borrowing()`；`loss.hidden = !returning()`；`photo.hidden = !borrowing()`。
- label 动态：`reason` → `入库类型`|`出库类型`；`application` → `选择借出中的记录`(returning)|`选择待出库记录`。
  **`aria-label` 也要同步**（MI`:96-97`）。
- 候选 = `movementApplications(overview.applications, null, reason)`（`materials-model.js:55-59`）。
  returning 时额外把"借出中但不在候选里"的申请作为 **disabled option** 列出，文案
  `` `${code} · ${items}（需核查物资、出库数量或待同步状态）` ``，并提示
  `` `${n} 条借出记录需先在借用台账核查，暂不能直接归还入账。` ``（MI`:104-107`）。
- `asset.hidden = returning() || borrowing()`；`manualAsset.open = direction==='in'`；`scanner.open = direction==='out'`；
  `newMaterialActions.hidden = direction!=='in' || returning() || !inventoryLifecycleEnabled(schema,'create')`。
- 无候选 → Notice(neutral)：returning `暂无可登记归还的借出记录。历史记录缺少原物资或出库数量时，需先在借用台账核查。`；
  borrowing `暂无待出库记录，请先完成借用审批。`
- `quantity.min = returning() ? '0':'1'`；`reference.placeholder` 四态（MI`:110-111`）：
  returning `例如：已核对原借用记录，归还至 A 柜`；borrowing `例如：已按申请核对物资，备货放在空教室供领取`；
  其他 out `例如：活动名称、领用人或消耗用途`；in `例如：采购单号、捐赠人或调拨来源`。

**扫码定位（MI`:120-127`、`:161-180`）**：`code` 输入后 **250ms 防抖**，且仅当输入值精确等于某个 `inventory[].code` 时才自动 `locate()`。
`locate()` 成功后 **`key = crypto.randomUUID()`**（MI`:170`）——**每次成功定位都换新键**，与 MP/ML 的"打开即固定"不同，照抄。
定位后校验 `inventoryOperationAllowed(item, returning()?'归还':direction==='in'?'入库':'出库')`，
不通过抛 `该物资已停用，仍可处理原借用归还。`；候选与物资不匹配抛 `所选物资与原借用记录不一致，请核对类别码。`
右侧 `definitionList` 四行：`物资 / 类别码 / 当前库存 / 存放位置`。
数量初值：returning → `returnProgress(selected).outstanding`；borrowing → `max(1, selected.quantity||1)`；否则 `1`。
失败 → Notice(error, title `物资未定位或暂不能登记`)，右侧回到 `materialEmpty('选择要登记的记录','入库归还请选择借出中的记录；借用出库请选择待出库记录。','inbox')`。

**余额行（MI`:128-138`）**：`库存：${item.quantity} ${direction==='in'?'+':'−'} ${count} = ${after} ${unit}`；
出库超库存 → `库存不足：当前 ${q} ${unit}，拟出库 ${count} ${unit}。`；数量非法 → `请输入有效的整数数量。`
选中申请时 hint = `` `${code} · ${applicant} · ${items} · ${purpose}` ``，returning 追加 `` ` · 待归还 ${outstanding} 件` ``。

**提交（MI`:181-224`）**：七条前端校验（MI`:186-195`）逐字保留：
`请填写非负整数数量`|`请填写正整数数量` / `归还与损耗须为非负整数，且不能同时为零` / `请选择原借用申请` /
`出库数量须与申请件数一致` / `归还与损耗总数超过待核销件数` / `出库数量不能超过当前库存` / `请填写来源、去向或核对说明`；
borrowing 照片校验 `请上传不超过 8 MB 的 JPG、PNG 或 WebP 出库照片`。
`confirmAction`（MI`:200-201`）title `` `确认${reasonLabel()}登记？` ``，
description = `` `${item.name} · ${balance.textContent}${selected ? ` · ${selected.code} · ${selected.items}` : ''}${returning ? ` · 损耗 ${missing} 件` : ''}。` `` +
（production → `确认后将保存流水并更新库存，请核对实物。`；否则 → `仅保存在本地，不修改远端库。`），confirmLabel `确认登记`。
FormData 八键（MI`:204-207`）：`direction / reason / assetCode / quantity / lossQuantity / reference / idempotencyKey / applicationId`（无申请时 `''`），borrowing 追加 `photo`。
成功 → 清空扫码框 + `invalidate()`，**再拉一次 `overview()`**；
receipt title：`duplicate` → `本次登记已有记录，库存未重复变更`，否则 `` `${label}已${production?'':'在本地'}登记` ``；
行 `物资 / 登记数量 / (returning)损耗 / 当前库存 / 流水编号 / (selected)借用状态 / (syncPending)申请同步`。
`借用状态` 三态（MI`:219`）：`syncPending` → `待同步`；returning 且 `count+missing === outstanding` → `已归还`，否则 `借出中（部分归还）`；borrowing → `借出中`。
`申请同步` 行固定 `流水已登记，请到共用台账重试同步，勿重复登记`。
**overview 刷新失败 ≠ 登记失败**：追加 Notice(warning) `登记已完成，但记录列表刷新失败，请点击"刷新记录"，勿重复登记。`（MI`:221`）。
登记失败 → Notice(error, title `登记未完成，填写内容已保留`)（MI`:222`）。

**新增物资并入库**（MI`:49-65`）：调 S1 的 `openInventoryCreateDrawer({capabilities:schema.capabilities, inbound:true, onDone})`。
onDone 里再拉 overview，成功显示 receipt `新物资已入库`（四行 `物资 / 类别码 / 当前库存 / 后续操作`，
`后续操作` = `本次数量已登记，可直接用于借用；同一批物资无需再次入库。`）；
刷新失败 → Notice(warning) `` `新物资已入库，但目录刷新失败：${error.message}。请刷新记录，勿重复登记。` ``。
按钮下方 caption：`目录中没有这类物资？新增资料与首次入库一次完成。已有同类物资请直接补充库存。`

**深链复核（MI`:247-256`）**：`?applicationId=` **只是选择提示**。
必须在最新快照的候选里重新查找；找不到 → Notice(warning) `该借用记录不存在或已不处于待出库状态，请刷新借用台账后核对。`；
找到 → 选中并 `await selectApplication()`。**不要凭 URL 参数直接放行登记。**

### 3.5 S3 — `/console/materials/returns` 与 `/console/materials/inbound`

两页结构同构，**S3 用一个 `_materials/review/` 共享组件 + 两份配置实现**，不要复制两遍。

| 项 | returns（MR） | inbound（MB） |
| --- | --- | --- |
| 返回 title | `归还核对`（MR`:59`，**无 crumb**） | `入库申请核对`（MB`:56`，**无 crumb**） |
| pageHead label | `出入库登记` | `物资管理` |
| pageHead title | `归还核对` | `入库申请核对` |
| description | `核对用户交回的实物与照片，确认后更新库存和原借用单的待还数量。` | `处理此前保留的入库待核对记录；新的采购与捐赠请使用扫码出入库入口。` |
| action | `返回出入库登记`(secondary, href `/console/materials/intake`) | `扫码出入库`(secondary, 同 href) |
| 状态字典 | `{pending:'待核对', approved:'已归还入账', rejected:'已退回'}`（MR`:9`） | `{pending:'待核对', approved:'已入库', rejected:'已拒绝'}`（MB`:9`） |
| 筛选 label | `归还状态`（name `returnReviewStatus`） | `登记状态`（name `inboundReviewStatus`） |
| 筛选选项 | `待核对` / `全部`(value `''`) / `已归还入账` / `已退回` | `待核对` / `全部` / `已入库` / `已拒绝` |
| 刷新按钮 | `刷新归还`(ghost) | `刷新登记`(ghost) |
| 行按钮 | pending → `核对归还`，否则 `查看记录` | pending → `核对入库`，否则 `查看记录` |
| 行副标题 | `原借用单 ${applicationCode}` | `${source} · ${location}` |
| 空态标题 | `当前没有此状态的归还登记` | `当前没有此状态的登记` |
| 空态描述 | `用户提交的归还会进入此处；核对实物后，按原借用单计入共用台账。` | `保留此前的入库待核对记录，采购与捐赠现由管理员在出入库入口登记，核对通过后写入共用台账。` |
| 抽屉 title | `归还核对 · ${item.code}` | `入库登记 · ${item.code}` |
| approve 按钮 | `item.syncPending ? '重试归还状态同步' : '核对通过并入账'` | `核对通过并入库` |
| reject 按钮 | `退回登记`，**`disabled: Boolean(item.flowId \|\| item.processing)`** | `拒绝登记`，**原生未禁用（缺陷，见 §4-D2）** |
| 勾选框 label | `已核对归还实物、数量与完好情况` | `已核对实物、件数与存放位置` |
| 核对说明 hint | `数量或实物不一致时，请说明原因并退回。` | `拒绝时须说明原因。` |
| 空理由错误 | `请说明退回原因` | `请说明拒绝原因` |
| 照片 | `photoUrl` → `<img class="material-return-photo" alt="申请人上传的归还照片">`；无照片 → Notice(neutral) `该登记未上传照片，请现场核对归还实物、数量与完好情况。` | 无照片区 |
| syncPending 额外 | badge `已记账，状态待同步` 覆盖状态 badge；抽屉内 Notice(warning) `归还已计入库存，重试只补齐借用单状态，不会再次增加库存。` | 无 |

共同：抽屉 **width 620**、`closeOnBackdrop:false`；
`definitionList` returns 八行（`物资 / 类别码 / 本次归还 / 原借用单 / 归还说明 / 状态 / 核对意见 / 流水编号`），
inbound 九行（`物资 / 类别码 / 件数 / 来源 / 存放位置 / 登记说明 / 状态 / 核对意见 / 流水编号`）；
空值兜底 `note||'无'`、`reviewNote||'无'`、`flowId||'待登记'`。
`registrationReady===false` → **整个面板换成** Notice(neutral) `该项登记尚未开放，请联系物资负责人完成配置。`（MR`:27`、MB`:27`）。
未勾选就 approve → Notice(warning) `请先完成实物核对并勾选确认。`（MR`:48`、MB`:45`）。
提交期间四个控件全禁用，`finally` 恢复（returns 还要重算 reject 的 disabled）。
失败 → 抽屉内 Notice(error) `error.message`，**不关抽屉**。成功 → 关抽屉 + `data.reload()`。
列表容器 class `material-finance-list` / 行 `material-finance-row`（**与报销域同名但是原生独立样式，迁移后归 S3 自己的 sheet**）。

### 3.6 S1 — `/console/materials/rooms`

`materials-rooms.js`（12 行）是纯占位：`materialServices('venue',{console:true})` +
`emptyState`（门图标）标题 `活动室预约`、描述 `活动室预约功能建设中。`。
**没有任何 API 调用。** 迁移后用 `EmptyState` 原语重建，返回 `{title:'活动室预约', crumb:'活动室预约'}`。
`materialServices` 里 `venue` 项在 `!hasPermission('materials')` 时是 disabled span（§1.4），
但**路由本身仍按 `requireConsoleScope('materials')` 守卫**（`main.js:189`）。

---

## 4. 工作流安全缺陷清单（迁移必修）

### 4.0 原生对话框盘点结果：**零 `window.prompt` / `window.confirm` / `alert`**

对以下 11 个文件逐一 grep `window.prompt`、`window.confirm`、`window.alert`、裸 `alert(`、`prompt(`、`confirm(`，
**每个文件命中数均为 0**：
`pages/materials-preview.js`、`pages/materials-intake.js`、`pages/materials-return-review.js`、
`pages/materials-inbound-review.js`、`pages/materials-rooms.js`、`materials-lifecycle.js`、`materials-model.js`、
`shared/material-services.js`、`shared/material-ui.js`、`shared/materials-sync.js`、`shared/materials-unavailable.js`。

**物资域原生已全面使用 `confirmAction`**，共 6 处，全部已验证：

| 出处 | 动作 | tone | 迁移后 |
| --- | --- | --- | --- |
| MP`:272-277` | 库存操作写入 | `报损`/`盘点减少` → `danger`，其余 `neutral` | 保留，改 import `ui/overlay` |
| MP`:560-567` | 出库 / 归还登记 | `loss > 0` → `danger`，其余 `neutral` | 保留 |
| MP`:831-835` | 审批通过 | 缺省 `neutral` | 保留 |
| ML`:127-128` | 新增物资（含首次入库分支） | 缺省 `neutral` | 保留 |
| ML`:171-173` | 停用 / 恢复 | 停用 `danger`、恢复 `neutral` | 保留 |
| MI`:200-201` | 出入库登记 | 缺省 `neutral` | 保留；出库分支建议 `danger`（见 D1 说明） |

原生 `confirmAction` 来自 `public/app/ui/overlay.js`；React 侧对应
`web/components/ui/overlay/actions.tsx:83`，**取消 resolve `false`，永不 throw**；
`requestText`（`:131`）取消 resolve `null`，**空字符串是合法答案**。
本域**没有需要 `requestText` 的纯文本输入场景**——拒绝理由、核查说明、停用原因都是多字段抽屉的一部分，
不要为了"用上新原语"把抽屉拆成 `requestText`。

### 4.1 缺陷表（必修）

| ID | 缺陷 | 验证出处 | 修法（冻结） | 归属 |
| --- | --- | --- | --- | --- |
| **D1** | **归还核对 / 入库核对的 approve 与 reject 完全没有确认**。点一下就直接写共用台账（approve 真扣/真加库存），reject 永久退回用户登记 | MR`:46-57`（`decide()` 内只有勾选与理由校验，无 `confirmAction`）；MB`:43-54` 同；MP`:1063-1077`（流水抽屉的`重试申请状态同步`按钮，同样无确认） | approve 前加 `confirmAction`：title `确认核对通过并入账？`（returns）/ `确认核对通过并入库？`（inbound），description 含 `` `${item.name} · ${item.quantity} ${item.unit} · ${item.assetCode}` `` 与"将写入共用台账并更新库存"，**`tone:'danger'`**，confirmLabel `确认入账`/`确认入库`。reject 前加 `confirmAction`：title `确认退回这条登记？`，description 含理由原文，`tone:'danger'`，confirmLabel `确认退回`。**`syncPending` 的"重试归还状态同步"按钮同样要确认**，文案必须写明"库存已变更，只补齐申请状态" | S3 |
| **D2** | **inbound 的 reject 按钮没有 disabled 守卫**。returns 有 `disabled: Boolean(item.flowId \|\| item.processing)`，inbound 没有 → 已入账记录仍可被退回，台账与登记状态不一致 | MR`:36` 有；MB`:37` 无 | MB 侧补齐同一条件：`disabled={Boolean(item.flowId \|\| item.processing)}`。**这是原生 bug，迁移时修掉并在报告注明** | S3 |
| **D3** | **10 个抽屉全部没有草稿守卫**。grep `protectDrawerDraft`/`useDrawerDraft`/`beforeClose`/`draftGuard` 在五个物资 UI 文件里 **0 命中**。填了一半的出库照片、盘点原因、核查说明点遮罩就没了 | 10 个 `openDrawer` 配置：MP`:213`、`:333`、`:479`、`:1089`、`:1220`；ML`:48`、`:156`；MR`:40`；MB`:38`（均无 `beforeClose`） | 每个写抽屉挂 `useDrawerDraft(controller, { readExtraState })`（`ui/overlay/draft.ts:103`）。`readExtraState` 必须覆盖 **React state 里的照片 File、选中资产、operation、损耗数量**——`fieldSnapshot`（`draft.ts:26`）只读 DOM `input/textarea/select`，**File 对象读不到**。保存成功后**只调 `markSaved()`，绝不调 `release()`**（NOTES §11.13）。`receipt` 展示态视为已保存 | S1×5 / S2×2 / S3×3 |
| **D4** | **全量 overview 轮询**。每次窗口 focus、每次 visibilitychange、每条 BroadcastChannel 消息都重拉整个 overview（四张表全量） | MP`:1301` `watchMaterialChanges(() => dataRegion.reload())`；`shared/materials-sync.js:12-31`（`:19` focus、`:20` visibilitychange、`:22-23` channel）；MI`:212`、`:228` 每次写入后整表重拉 | 保留"跨标签页刷新"语义，但：① 用 `useAsyncRegion.reload()`，**序号守卫丢弃乱序响应**；② `document.visibilityState !== 'visible'` 时不拉（原生 `materials-sync.js:15` 已有，必须保留）；③ **不要新增定时轮询**；④ 写入成功后只 `reload()` 一次，不要像 MI 那样在 `onDone` 与 `submit` 里各拉一次；⑤ `DataTable` 用 `getKey` 做**增量行更新**，禁止整表重建（D5） | S1（壳）/ S3（intake） |
| **D5** | **`renderBody` 每次整块销毁重建**，且 `flowVersion++` 会**把正在飞的流水请求作废**。切筛选、切 tab、任何 `reload()` 都丢掉表格排序、搜索词、滚动位置与焦点 | MP`:1269-1283`（`:1271` `flowVersion++`、`:1280` `clear(bodySlot)`） | React 侧**四个 tab 组件常驻挂载**，用 `hidden`/CSS 或 `Tabs` 的 `forceMount` 切换，**不要条件卸载**。`reload()` 只换数据不换组件树。流水序号守卫改用 `useAsyncRegion` 内建机制，**不要再手写 `flowVersion`** | S1（壳）+ S2/S3（各自 region 内部保持自身 state） |
| **D6** | **流水翻页先清空再骨架**，每次翻页白屏一闪；失败分支也清空 | MP`:1154-1155`（`clear(rowsSlot)` + `skeletonRows(6)`）、`:1167`、`:1195` | 首次加载才显示骨架；翻页/改筛选**保留旧行 + `aria-busy`**，响应到达后增量替换（`AsyncRegion` 的 `loaded` 语义，`ui/async-region.tsx:31`） | S3 |
| **D7** | **加载失败一律用 `notice` 而非 `ErrorState`**，无统一重试入口、无 `errorCause` 脱敏 | MP`:110`（schema 失败）、`:1192-1196`（流水查询失败）、`:1264`（扫码失败）；ML`:99`；MI`:61`、`:63`、`:178`、`:222`、`:229`、`:245`；MR`:55`；MB`:52` | 分两类：**区域级加载失败** → `ErrorState`（`ui/error-state.tsx:32`，`title`+`error`+`onRetry`），即 MP`:110`、`:1192-1196`、ML`:99`、MI`:229`、`:245`，以及 MR/MB 的 `asyncRegion` 失败态（由 `AsyncRegion` 自动接管）。**动作级失败**（提交被拒、扫码未命中、定位失败）→ 保留抽屉内 `Notice`，因为要保住已填内容：MP`:1264`、MI`:61`、`:63`、`:178`、`:222`、MR`:55`、MB`:52`。**刷新失败不清空已有数据**，在下方追加 `ErrorState`（`refreshError`，`async-region.tsx:29`） | S1/S2/S3 各自 |
| **D8** | **"（本地演示）"字样在生产端也显示**。MP 侧写死后缀，ML 侧已按 `local` 分支——两边不一致 | MP`:729`（`物资状态历史（本地演示）`）、`:764`（footer 停用/恢复按钮）、`:967`（rowMenu）、`:982`（`新增物资（本地演示）`）；ML`:45`、`:48`、`:155-156`、`:171`、`:176` 已按 `local` 分支 | 统一按 `capabilities.inventoryLifecycle.mode === 'local-demo'` 决定后缀；`production` 时去掉"（本地演示）"，**状态历史标题同理**。文案缺陷，但会让生产用户误以为数据不落地 | S1 |
| **D9** | **复制资产编码无任何反馈**，且 `navigator.clipboard` 可能不存在 | MP`:973` `onSelect: () => navigator.clipboard?.writeText(row.code)`（无 await、无 catch、无 notify） | 用 S1 的 `CopyableCode` 统一实现：`await navigator.clipboard.writeText` → 成功 `notify({ tone:'success', title:'已复制资产编码', message: code })`；失败/不可用 → `notify({ tone:'warning', title:'复制失败，请手动选择编码', message: code })` 并回退到选中文本。**不要静默失败**。`notify` 来自 `useFlash()`（`components/console/flash.tsx:25`），**不是原生 `notify.success`** | S1 |
| **D10** | **手写 objectURL 下载**，`setTimeout(revoke, 1000)` 是竞态 hack | MP`:1120-1129` | 保留本地 Blob 下载（`requestBlob` 不适用），但**在 `link.click()` 之后用 `setTimeout(0)`/`queueMicrotask` 回收 objectURL**。文件名 `物资流水-当前页${page}.csv` 与"仅当前页"语义不许改 | S3 |
| **D11** | **待办计数只在审批后刷新**。出库/归还/登记成功后不调 `shell.refreshTodos()`，侧栏待办数滞后 | MP`:842`、`:848` 有；`:820-857` 的出库/归还 `onDone` 无；MI 全文无 | 所有改变 `pendingCount`/`borrowedCount`/`overdueCount` 的写入成功后都调 `useConsoleChrome().refreshTodos()`。**出库、归还、入库登记、核对入账都算** | S2 / S3 |
| **D12** | **intake 的幂等键每次定位都换新**：`key = crypto.randomUUID()` 在 `locate()` 成功分支里 | MI`:170` | 保留原生行为（每次成功定位视为一次新操作），但**提交失败后重试必须复用当前 `key`，不得重新 `locate()`**。抽屉内把 `key` 与"已定位物资"绑定，`invalidate()` 才清键。**若改成"打开页面生成一次"，必须同时保证换物资时换键**，否则撞 `material_idempotency_conflict` | S3 |
| **D13** | **动作被拒时只弹 toast、抽屉不开**。用户点"登记归还"却什么都没发生，只有一条稍纵即逝的 warning | MP`:369-372` | 保留 `useFlash().notify({ tone:'warning', … })`（这是前置条件不满足，不是区域失败），**但同时在 inspector 里把对应按钮设为 disabled 并给 title 说明原因**，让用户点之前就知道不可用。`applicationActions()` 已算三个 gate，前置守卫是第二道防线 | S2 |
| **D14** | **只有 review 抽屉设了 `closeOnBackdrop:false`，其余抽屉无统一关闭策略** | MR`:45`、MB`:42` 有；MP/ML 各抽屉无 | 全部写抽屉统一：`beforeClose` 由 `useDrawerDraft` 提供（D3），**脏草稿时弹 `confirmAction` 询问是否放弃**；`receipt` 成功态可直接关。review 抽屉保留 `closeOnBackdrop:false` | S1/S2/S3 |
| **D15** | **停用物资的"盘点/报损"入口无任何标记**。停用后仍可盘点增减与报损（刻意设计），但 rowMenu 里看不出来 | MP`:965-975`（rowMenu）、`:754-772`（footer） | 保留可用（**禁用是错的**，见 §2.5-15），但当 `row.availability === 'disabled'` 时把菜单项 `label` 改为 `盘点调整（物资已停用）` / `报损登记（物资已停用）`。**`MenuItem`（`ui/overlay/store.ts:27-36`）只有 `label/icon/keys/onSelect/variant/disabled/separator/heading`，没有 `description` 字段——不要臆造** | S1 |

### 4.2 不许"顺手修"的地方（原生行为是正确的）

- MP`:369-372` 的前置守卫**不是缺陷**，是防止对 `unverified` 申请重复扣库存的最后一道闸。
- ML`:37`、`:148` 的"能力不足直接 return 不开抽屉"**不是缺陷**，按钮本身已按能力隐藏。
- MP`:1047` 的"核查说明与 `initialNote` 相同就不发请求"（`notify.info('没有需要保存的改动', …)`）**不是缺陷**，避免无意义写入与审计噪声。
- MP`:1159-1163` 的"页码越界自动回退最后一页"**不是缺陷**，删除筛选条件后必须保留。
- MR`:36` 的 reject disabled 条件**不是缺陷**，是要复制到 MB 的正确样板（D2）。
- `returnProgress()` 用 `checkoutQuantity ?? quantity` 兜底（`materials-model.js:19`）**不是缺陷**，
  历史申请没有出库流水时仍要显示申请件数作为待还基数。
- MP`:967` 的 `disabled: row.availability !== 'disabled' && assetSyncPending(row)` **不是缺陷**：
  停用中的物资允许恢复，不受 syncPending 阻塞。

---

## 5. 冻结原语清单

### 5.0 import 规则（**违反即返工**）

- `web/components/ui/` **没有 barrel index**。一律逐文件 import：
  `import { DataTable, type DataTableColumn } from '@/components/ui/data-table';`
- **唯一例外**：`web/components/ui/overlay/index.ts`（27 行）存在，`:1-23` 转发 `store.ts`，
  `:24` `OverlayHost`，`:25` `confirmAction`/`requestText` 及其 config 类型，
  `:26` `protectDrawerDraft`/`useDrawerDraft`/`fieldSnapshot`/`DraftGuard`/`DraftGuardOptions`，
  `:27` `Drawer`/`Modal`/`Sheet`/`OverlayProps`。
  **overlay 一律走 `@/components/ui/overlay`，不要深入 `overlay/store` 等子文件。**
- **禁止新建任何 `web/components/ui/**` 文件**（其他代理正在改）。本域缺的展示件一律放 S1 的 `_materials/bits.tsx`（§1.4）。
- 跨域复用只允许 `DefinitionList`：`import { DefinitionList } from '@/components/console/_activity/activity-bits';`
  （定义在 `_activity/activity-bits.tsx:47`，签名 `({ items }: { items: ([string, ReactNode] | null | undefined)[] })`；
  `_reimbursements/finance/materials.tsx:24` 与 `request-editor.tsx:10` 已这样跨域 import，是既有先例）。
  **不要 import `_reimbursements/**` 的任何其他东西。**

### 5.1 异步与错误

| 原语 | 出处 | 签名 / 默认值 | 本域用法 |
| --- | --- | --- | --- |
| `useAsyncRegion<T>` | `ui/async-region.tsx:47` | `({ load, lazy = false }: UseAsyncRegionOptions<T>) => AsyncRegionController<T>`；`load: (ctx:{fresh:boolean}) => Promise<T>`（`:36`） | S1 overview 唯一数据源；S3 flows 分页；S3 returns/inbound 列表 |
| `AsyncRegionController<T>` | `:40-45` | `extends AsyncRegionState<T>` + `reload():Promise<void>`、`ensureLoaded():void`、`redraw():void`、`redrawKey:number` | `reload` 传给 §1.5 的 region props |
| `AsyncRegionState<T>` | `:24-33` | `data:T\|undefined`、`error:ErrorLike\|null`（致命，什么都不显示）、`refreshError:ErrorLike\|null`（**非致命，数据留在屏上，下方给重试**）、`loading`、`loaded`、`started` | D6/D7 的判据：**`loaded===true` 后不再出骨架** |
| `AsyncRegion<T>` | `:108` | `({ load, lazy=false, errorTitle='这个区域无法加载', skeleton, children, className })` | S3 returns/inbound 整页包一层；`skeleton` 传 `<SkeletonRows count={6}/>` |
| `ReloadAction` | `:125` | `({ reload, label='刷新' }: { reload:()=>void\|Promise<void>; label?:string })` | 放在 `SectionHead.actions` |
| `SummaryMetric` | `:134` | `(props: Omit<MetricProps,'animate'>)` | S1 summary 六格 |
| `ErrorState` | `ui/error-state.tsx:32` | `({ title='这个区域暂时无法显示', error=null, onRetry, onBack, hint='', className }: ErrorStateProps)`（props `:23`） | D7 区域级失败 |
| `errorCause` | `ui/error-state.tsx:14` | `(error: ErrorLike\|null\|undefined) => string` | **脱敏**：只输出安全文案，不要自己拼 `error.stack` |
| `SkeletonMetrics` / `SkeletonRows` | `ui/skeleton.tsx:12` / `:26` | `({count=4})` / `({count=6})` | 首屏骨架；原生 MP`:632` 用 `skeletonMetrics(4)+skeletonRows(8)`，**照抄 4/8** |
| `Skeleton` / `SkeletonLine` / `SkeletonBlock` | `:4` / `:8` / `:43` | `variant:'line'\|'text'\|'num'\|'circle'\|'avatar'\|'block'`；`width:'w-40'\|'w-55'\|'w-70'\|'w-85'` | 抽屉内字段骨架（ML`:39` 原生 `skeletonRows(5)`） |

### 5.2 表格与列表

| 原语 | 出处 | 签名 | 本域用法 |
| --- | --- | --- | --- |
| `DataTable<Row>` | `ui/data-table.tsx:99` | props 见 `:61-84` | 库存 / 申请 / 流水三张表 |
| `DataTableColumn<Row>` | `:40-52` | `{ key; label; align?:'left'\|'right'; sortable?; width?; mono?; strong?; tight?; className?; value?:(row)=>unknown; render?:(row)=>ReactNode }` | 资产编码列 `mono:true`；数量列 `align:'right'` |
| `DataTableProps<Row>` 关键字段 | `:61-84` | `columns`、`rows?`、`getKey?`、`onRowClick?`、`buildRowMenu?:(row)=>MenuItem[]`、`buildRowAction?`、`rowActionLabel?`、`selectable?`、`searchable?`、`searchPlaceholder?`、`searchKeys?:string[]\|null`、`filters?:ReactNode`、`actions?`、`empty?`、`countLabel?:(n)=>string`、`initialSort?`、`pageSize?`、`mobileCards?`、`initialQuery?`、`onStateChange?:({query,sort})=>void`、`onSelectionChange?` | **`getKey` 必传**（增量行更新的前提）；筛选条走 `filters`，不要自建 toolbar；`mobileCards` 在 375 视口必开 |
| `DataTableHandle` | `:54-59` | `{ setRows(next:unknown[]):void; getSelection():string[]; clearSelection():void; refresh():void }` | 轮询/写入后**只调 `setRows`**，禁止重挂组件（D4/D5） |
| `Sort` | `:35-38` | `{ key:string; direction:'asc'\|'desc' }` | 流水默认按时间倒序 |
| `Queue` / `QueueRow` | `ui/queue.tsx:7` / `:20` | `Queue({children,className})`；`QueueRow` 见 `:20` | S2 待办队列（MP`:908-937`） |
| `QueuePriority` | `ui/queue.tsx:4` | `'low'\|'medium'\|'high'` | 逾期 → `high`，待审批 → `medium` |
| `EmptyState` | `ui/empty-state.tsx:6` | 见原文件 | 空表、`rooms` 占位（§3.6） |

**`DataTable` 只做浏览与筛选。任何写入都必须离开表格进 Drawer**（NOTES 冻结契约）。
rowMenu 里的"出库/归还/盘点/停用"是**打开抽屉**，不是就地提交。

### 5.3 表单与控件

| 原语 | 出处 | 签名 | 本域用法 |
| --- | --- | --- | --- |
| `Field` | `ui/field.tsx:62` | `forwardRef<FieldHandle, FieldProps>`；props `:28-57` | 所有抽屉字段 |
| `FieldProps` 关键字段 | `:28-57` | `label?`、`labelHidden?`（筛选条用）、**`name` 必填**、`type?`、`value?`、`defaultValue?`、`placeholder?`、`hint?`、`required?`、`multiline?`、`rows?`、`options?:FieldOption[]\|null`、`searchable?:boolean\|null`（**省略则按选项数 >7 自动决定**）、`disabled?`、`readOnly?`、`icon?`、`min?`、`max?`、`step?`、`autoComplete?`、`inputMode?`、`maxLength?`、`error?`、`onInput?`、`children?` | 数量 `type:'number'` `inputMode:'numeric'` `min:1` `step:1`；原因/说明 `multiline` `rows:3` `maxLength` 按 §2.4 |
| `FieldOption` | `:19` | `string \| { value; label; disabled?; description? }` | MI`:101` 的不可用候选 → `{value,label,disabled:true}`，**`description` 放"需核查物资、出库数量或待同步状态"** |
| `FieldHandle` | `:21-26` | `{ control: HTMLInputElement\|HTMLTextAreaElement\|HTMLSelectElement\|null; setError(msg:string\|null):void; focus():void; value:string }` | 校验失败时 `setError` + `focus`，照抄 MP`:1046` 的模式 |
| `ReadonlyField` | `:237` | `forwardRef<FieldHandle,{label?,name?,value:string,hint?,icon?,className?}>` | 抽屉里回显资产编码 / 申请单号 |
| `SelectMenu` | `ui/select-menu.tsx:60` | `forwardRef<HTMLSelectElement, SelectMenuProps>`（props `:23`，option `:16`） | 流水筛选的操作类型 / 类别（选项 ≤7 时用 `Field options` 即可，不要滥用） |
| `Switch` / `Checkbox` / `Separator` | `ui/controls.tsx:11` / `:39` / `:68` | `Separator({className,orientation='horizontal',...rest})` | MR`:33` / MB 的 `physicalChecked` → `Checkbox`；阈值开关 → `Switch` |
| `Segmented` | `ui/segmented.tsx:30` | `({ items, value, onChange, ariaLabel='视图切换', describedBy=null, role='tablist', layout='inline', className })`；item `:13`，props `:19` | 库存健康度 / 可用性筛选（MP`:940-943`、`:992-994`） |
| `Tabs` / `TabsList` / `TabsTrigger` / `TabsContent` | `ui/tabs.tsx:7` / `:9` / `:18` / `:31` | Radix 原语直转 | **四个主 tab 用它，且必须 `forceMount` 保活**（D5） |
| `Button` / `ButtonLink` / `IconButton` | `ui/button.tsx:72` / `:125` / `:150` | `ButtonProps` `:50`（`href?:never`）、`ButtonLinkProps` `:51`（`href:string` 必填）、`IconButton` 需 `label:string`；`buttonVariants` `:16`、`ButtonVariantProps` `:39` | 停用/报损 `variant:'danger'`；`IconButton` 必须给 `label`（无障碍） |
| `Badge` / `Chip` | `ui/badge.tsx:17` / `:48` | `BadgeTone` `:5` = `'neutral'\|'success'\|'warning'\|'error'\|'info'\|'accent'` | 状态徽标；**tone 映射走 `model.ts` 的 `applicationStatusTone`，不要在组件里散写** |
| `StatusIndicator` / `StatusFor` | `ui/status-indicator.tsx:19` / `:42` | `StatusFor({value,live=false,className})` | 阈值状态、`syncPending` |
| `Notice` | `ui/notice.tsx:16` | `NoticeTone` `:5` = `'neutral'\|'info'\|'success'\|'warning'\|'error'` | **动作级**失败与提示（D7） |
| `Metric` / `MetricRow` | `ui/metric.tsx:44` / `:122` | `MetricRow({children,columns?:number})`；`MetricHandle` `:15`、`MetricProps` `:19` | summary 六格用 `MetricRow columns={6}`，≤960 降为 2 |
| `Panel` / `SectionHead` / `PageHead` | `ui/panel.tsx:5` / `:41` / `:54` | `SectionHead({label?,title,description?,actions?})` | 每个 region 的外壳；`PageHead` 承载 §0.2 的标题与动作 |
| `ObjectMenu` | `ui/object-menu.tsx:15` | 见原文件 | inspector footer 的"更多动作" |
| `Tooltip` / `TooltipProvider` | `ui/tooltip.tsx:10` / `:7` | — | 截断的资产编码 / 申请单号 |

### 5.4 Overlay（**选择契约冻结，不许自选**）

| 场景 | 用什么 | 出处 |
| --- | --- | --- |
| 新建 / 编辑 / 登记 / 核对 / 扫码 / 流水核查 | **`Drawer`** | `ui/overlay/declarative.tsx:91`；命令式 `openDrawer` `store.ts:215` |
| ≤720px 窄屏自行决定的轻量面板 | `Sheet` | `declarative.tsx:97`；`openSheet` `store.ts:219` |
| **仅不可逆确认** | `Modal` / `confirmAction` | `declarative.tsx:103`；`openModal` `store.ts:224`；`actions.tsx:83` |
| 对象动作菜单 | `showMenu` / `menuFromTrigger` / `attachContextMenu` | `store.ts:244` / `:296` / `:282` |

- `OverlayConfig`（`store.ts:38-51`）：`title` 必填，`eyebrow?`、`description?`、`body?`、`footer?`、`width?`、
  `dismissible?`、`tone?`、`workspace?`、`className?`、`beforeClose?:CloseGuard|null`、`onClose?`。
  **原生 `closeOnBackdrop:false`（MR`:45`/MB`:42`）对应 `dismissible:false`。**
  **`width` 逐字照抄 §3**：520 / 460 / 540 / 560 / 460 / 540 / 500 / 620 / 620。
- `OverlayController`（`store.ts:78-84`）：`id`、`close():Promise<boolean>`、`setCloseGuard(guard)`、`setBody(node)`、`setFooter(node)`。
  **没有 `setTitle`**——标题要变就重开抽屉。
- `CloseGuard = () => boolean | Promise<boolean>`（`store.ts:25`）。**`beforeClose` 必须恰好 resolve `true` 才关闭**；
  resolve `false` / `undefined` 都视为取消。
- `MenuItem`（`store.ts:27-36`）：`label?`、`icon?`、`keys?`、`onSelect?`、`variant?:'danger'`、`disabled?`、`separator?`、`heading?`。
  **没有 `description`**。
- `confirmAction(config):Promise<boolean>`（`actions.tsx:83`），`ConfirmActionConfig`（`:14-23`）：
  `{ title; description?; confirmLabel?; cancelLabel?; tone?:OverlayTone; requirePhrase?:string|null; details?:(ReactNode|string)[] }`；
  默认 `description=''`、`confirmLabel='确认'`、`cancelLabel='取消'`、`tone='neutral'`、`requirePhrase=null`、`details=[]`。
  **取消 resolve `false`，永不 throw**——不要 `try/catch` 包它。
  `requirePhrase` 本域**不使用**（原生没有输入短语确认，加了会改变工作流）。
- `requestText(config):Promise<string|null>`（`actions.tsx:131`），`RequestTextConfig`（`:122-128`）：
  `{ title; description?; label?; required?; maxLength? }`；默认 `label='说明'`、`required=false`、`maxLength=500`。
  **取消 resolve `null`，空字符串是合法答案**——判 `=== null`，不要判 falsy。本域不用（§4.0）。
- `useDrawerDraft(drawer, options):DraftGuard|null`（`draft.ts:103`）/ `protectDrawerDraft(drawer, options):DraftGuard`（`:54`）；
  `DraftGuardOptions`（`:19-23`）`{ readExtraState?; readFields?; isBusy? }`，默认 `readExtraState=()=>null`、`isBusy=()=>false`；
  `DraftGuard`（`:48-52`）`{ canLeave:CloseGuard; markSaved():void; release():void }`；
  `fieldSnapshot(body:ParentNode|null):unknown[]`（`:26`）。
  **保存成功只调 `markSaved()`，绝不调 `release()`**（NOTES §11.13）。
- `OverlayHost`（`overlay/host.tsx:30`）由 console shell 挂载，**页面不要再挂一个**。
- `OVERLAY_EXIT_MS = 240`（`store.ts:86`）：Playwright 断言关闭后要等动画，别用 `waitFor({state:'detached'})` 裸等。

### 5.5 shell / HTTP / 观测

| 能力 | 出处 | 签名 | 约束 |
| --- | --- | --- | --- |
| `useConsoleChrome()` | `components/console/chrome.tsx:49` | 返回 `ConsoleChromeValue`（`:25-41`）：`crumb`、`setCrumb`、`refreshToken`、`refreshPage()`、`openNotifications()`、`refreshTodos():Promise<void>`、`openInspector(config)`、`closeInspector()`、`inspector` | **必须在 console shell 内**，否则 throw（`:51`） |
| `InspectorConfig` | `chrome.tsx:16-23` | `{ eyebrow?; title; subtitle?; body:ReactNode; footer?; onClose? }` | ≥1241px 常驻列，≤1240px 自动 Drawer（FOUNDATION 冻结） |
| `ConsoleMeta` | `chrome.tsx:59` | `({ title:string; crumb?:string })` | 每个 page.tsx 渲染一次，字符串见 §0.2 |
| `ConsoleGate` | `components/console/gate.tsx:144` | `({ guard='session', children })`，`ConsoleGuard = 'session'\|'finance'\|{scope:string}` | 本域全部 `{ scope:'materials' }` |
| `useFlash()` | `components/console/flash.tsx:25` | `{ notify(flash:ConsoleFlash):void }`；`ConsoleFlash`（`:13-17`）`{ tone:NoticeTone; title:string; message?:string }` | **React 侧没有 `notify.success(...)` 这种原生签名**。一次只显示一条；`warning`/`error` 7s，其余 5s（`:36`） |
| `request<T>` | `web/lib/api.ts:180` | `(path:string, options?:RequestOptions) => Promise<T>` | **唯一 HTTP 入口**，仅浏览器端。`ApiError`（`:24`）有 `code`；`ErrorLike`（`:57`）**没有 `code`** |
| `requestBlob` | `web/lib/api.ts:282` | `(path, options?) => Promise<BlobPayload>` | 本域**不需要**（CSV 是本地 Blob，二维码本轮不做，见 §8） |
| `timeBrowserPhase` | `web/lib/telemetry.ts:73` | `<T>(route:string, phase:TelemetryPhase, task:()=>Promise<T>\|T) => Promise<T>` | **不要双层包裹 `request`**（`request` 内部已计时）。只包导航与本地计算 |
| `refreshToken` | `chrome.tsx:34` | shell 用它 key outlet | **整页重挂**语义；region 内部 state 会丢，这是设计，不要试图保住 |

### 5.6 React 侧**不存在**、必须由 S1 在 `_materials/bits.tsx` 新建的展示件

`Receipt`、`CopyableCode`、`ImpactPreview`、`BarTrack` —— 全 `web/` grep 无 React 等价物（§1.4 已给规格）。
`DefinitionList` **存在**，只 import，不要重写。

---

## 6. shared 转发候选（主代理串行冻结，实现方不要自建）

### 6.0 结论先说：`public/app/shared/material*.js` **一个都不能转发**

逐个验证 import 与 DOM 依赖：

| 模块 | 验证出处 | 为什么不能转发 | React 侧替代 |
| --- | --- | --- | --- |
| `shared/material-services.js` | `:1` import `core/api.js` 的 `hasPermission`；`:2` import `core/dom.js` 的 `h, icon`；`:5` `materialServices(active,{console:admin=false})` | 依赖权限单例 + DOM 构造 | S1 重写 `services-nav.tsx`（§1.4），权限走 `ConsoleGate`/session |
| `shared/material-ui.js` | `:1` `h, icon`；`:2` `badge`；`:4` `materialSection`、`:11` `materialEmpty`、`:16` `reimbursementStatus` | 纯 DOM 工厂 | `Panel`/`SectionHead`（`ui/panel.tsx:5`/`:41`）、`EmptyState`（`ui/empty-state.tsx:6`）、`Badge`（`ui/badge.tsx:17`） |
| `shared/material-preview.js` | `:1-5` import `h`、`button`、`mountOverlay`、`pdfPreview`、`materialExtension`；`:8` `openMaterialPreview(file,{title,download,onClose})` | DOM + overlay + PDF 预览栈 | **本轮不迁**（照片预览用 `<img>` + Drawer，见 §3.2 photo-field） |
| `shared/materials-unavailable.js` | `:1` `h`；`:2` `emptyState`；`:4` `export default unavailable()` | DOM | `EmptyState` + `ConsoleGate` 的拒绝态 |
| `shared/materials-sync.js` | `:15` `document.visibilityState`；`:19` `window.addEventListener('focus')`；`:20` `document.addEventListener('visibilitychange')`；`:22-23` `BroadcastChannel`；`:27-28` 解绑 | 浏览器事件 + 跨标签通道，**不是纯函数** | S1 在壳里写 `useEffect`：同样三个触发源 + `:15` 的可见性守卫，调 `useAsyncRegion.reload()`（D4） |
| `shared/material-analysis-feedback.js` | `:4` `materialAnalysisFeedback(bundle, state)`，无 import | 看似纯，但**本域五个 UI 文件均未 import**，属报销分析域 | 不在本轮范围，不要顺手转发 |

### 6.1 唯一必须转发的一件：`materials-model`

**源文件：`public/app/console/materials-model.js`（76 行，`^import` 命中数 0，全部 10 个导出均为纯函数/冻结常量）。**
它不在 `public/app/shared/` 下，但它是本域唯一的纯逻辑层，**必须转发，否则 S1/S2/S3 会各写一份 `returnProgress` 然后漂移**。

四件套（**主代理串行冻结，实现方只 import，不要自建**）：

1. `packages/shared/src/materials-model.js` —— 纯 re-export：
   `export * from '../../../public/app/console/materials-model.js';`（路径深度按现有 `src/reimbursement-material-rules.js` 的写法对齐）
2. `packages/shared/types/materials-model.d.ts` —— **手写**，必须暴露下列**全部 10 个符号**，签名逐字对应源文件：

   | 符号 | 源出处 | 必须声明的签名（**已逐行核对源文件，不许改**） |
   | --- | --- | --- |
   | `integerInput` | `:2-7` | `(value: unknown, opts?: { allowZero?: boolean }) => number \| null`。`/^\d+$/` + `Number.isSafeInteger` + `>= (allowZero ? 0 : 1)`，**默认 `allowZero=false`，所以 `'0'` → `null`** |
   | `inventoryLifecycleEnabled` | `:9-12` | `(payload: { capabilities?: { inventoryLifecycle?: { mode?: string; create?: boolean; availability?: boolean } } } \| null \| undefined, capability: 'create' \| 'availability') => boolean`。`mode` 必须是 `'local-demo'` 或 `'production'` **且** `lifecycle[capability] === true` |
   | `inventoryOperationAllowed` | `:14-16` | `(item: { availability?: string } \| null \| undefined, operation: string) => boolean`。实现是 `item?.availability !== 'disabled' \|\| !['入库','出库'].includes(operation)`——**停用只挡入库/出库，盘点与报损永远允许** |
   | `returnProgress` | `:18-23` | `(application: MaterialApplication) => { borrowed: number; returned: number; loss: number; outstanding: number }`。**返回数值四元组，不是枚举字符串**。`borrowed = Number(checkoutQuantity ?? quantity ?? 0)`、`returned = Number(returnedQuantity ?? 0)`、`loss = Number(lossQuantity ?? 0)`、`outstanding = Math.max(0, borrowed - returned - loss)` |
   | `returnPreview` | `:25-34` | `(application: MaterialApplication, quantity: number, loss: number) => { borrowed: number; returned: number; loss: number; outstanding: number; exceeds: boolean }`。`returned += quantity`、`loss += loss`、`outstanding = Math.max(0, previous.outstanding - quantity - loss)`、**`exceeds = quantity + loss > previous.outstanding`**。**没有 `after` 字段**（`after` 是服务端 `transactionRow` 的字段，`service.js:166`） |
   | `csvCell` | `:36-41` | `(value: unknown) => string`。**含公式注入防护**：`/^[\s\uFEFF]*[=+\-@]/` 或 `/^[\t\r\n]/` 命中时前缀 `'`，然后 `"` 包裹并把内部 `"`  doubling。**不许简化成只加引号** |
   | `applicationActions` | `:43-52` | `(application: MaterialApplication) => { canApprove: boolean; canCheckout: boolean; canReturn: boolean }`。**是 `canApprove`，不是 `canReview`**。三者共同前置：`!syncPending && returnProgress !== 'unverified' && !returned`；`canApprove` 另需 `!borrowed && status.includes('待审批')`；`canCheckout` 另需 `!borrowed && approval === '审批通过'`；`canReturn` 另需 `borrowed && status.includes('借出') && returnProgress(app).outstanding > 0 && Boolean(assetCode)`。`borrowed = Boolean(checkoutQuantity \|\| actualBorrowDate \|\| String(status).includes('借出'))` |
   | `MOVEMENT_REASONS` | `:54` | `Readonly<{ in: readonly ['采购','捐赠','调拨','其他','借用归还']; out: readonly ['借用备货','领用','消耗'] }>`（`Object.freeze`，**字符串与顺序逐字不许改**） |
   | `movementApplications` | `:55-59` | `(applications: readonly MaterialApplication[], item: { code: string } \| null, reason: string) => MaterialApplication[]`。`reason==='借用归还'` → `canReturn && (!item \|\| assetCode === item.code)`；`reason==='借用备货'` → `canCheckout && (!item \|\| !requestedAssetCode \|\| requestedAssetCode === item.code)`；**其余 reason 返回空数组** |
   | `flowsCsv` | `:61-76` | `(rows: readonly MaterialFlow[]) => string`（**表头与列序是契约**，S3 的导出必须直接用它，不要自己拼） |

   > `MaterialApplication` / `InventoryItem` / `MaterialFlow` 复用 §1.3 的接口名，
   > 但 `.d.ts` 里要自带最小结构声明（`packages/shared` 不许 import `web/`）。
   > **`application.returnProgress` 是服务端下发的字符串字段**（`'unverified'` / `'partial'` / `'not-returned'` / `'not-borrowed'` 等，
   > 由 `service.js:101` 计算），**与同名纯函数 `returnProgress()` 的数值返回值是两回事，不要混用**。

3. `packages/shared/package.json` 的 `exports` 增加 `"./materials-model"`（**只加子路径，不要塞进 barrel `.`**；
   现有 barrel 只导出 `activity-stage`/`telemetry`/`themes`/`status-tone`，其余 40 个子路径都是 subpath-only，照此办理）。
4. parity 测试：在**现有** `packages/shared/test/parity.test.mjs` 里加一组用例
   （写法参考 `packages/shared/test/display-forwards.test.mjs`），断言：
   - `returnProgress({checkoutQuantity:4,returnedQuantity:2,lossQuantity:1})` 深等于 `{borrowed:4,returned:2,loss:1,outstanding:1}`；
     `returnProgress({quantity:5})` → `{borrowed:5,returned:0,loss:0,outstanding:5}`（**兜底路径**）；
   - `returnPreview({checkoutQuantity:4,returnedQuantity:2,lossQuantity:1}, 2, 1)` →
     `{borrowed:4,returned:4,loss:2,outstanding:0,exceeds:true}`（`2+1 > 1`）；
   - `applicationActions(fixture.synthetic-approved).canCheckout === true`、
     `applicationActions(fixture.synthetic-sync).canCheckout === false`（`syncPending`）、
     `applicationActions(fixture.synthetic-pending).canApprove === true`；
   - `csvCell('=1+1')` === `"'=1+1"` 包引号后的结果（**公式注入前缀不许丢**）、`csvCell('a"b')` === `"a""b"`；
   - `integerInput('0') === null`、`integerInput('0',{allowZero:true}) === 0`、`integerInput('2.5') === null`；
   - `MOVEMENT_REASONS.in` / `.out` 数组**逐字逐序**相等；
   - `flowsCsv([fixtureFlow])` 的首行表头与源文件 `:61-76` 一致。

冻结后 import 方式（三个 slice 统一）：
`import { applicationActions, returnProgress, returnPreview, MOVEMENT_REASONS, flowsCsv, integerInput, csvCell, inventoryLifecycleEnabled, inventoryOperationAllowed, movementApplications } from '@njuredcross/shared/materials-model';`
（包名以 `packages/shared/package.json` 的 `name` 为准，照现有 `web/` 里的 import 写法抄。）

### 6.2 明确**不**转发的服务端算术

`lib/materials/service.js` 的 `operationDelta`(`:24`)、`inventorySummaries`(`:50-87`)、`applicationProgress`(`:89-102`)、
`lateDays`(`:42-48`) **依赖服务端行结构与数据库注解，不是纯客户端模块，本轮不转发、不抽取**
（抽取要改 `lib/materials/service.js`，属服务端重构，超出前端迁移范围）。

因此冻结如下防漂移规则：

- **库存数量、阈值状态、待还件数、逾期天数一律读服务端返回值**（`quantity`/`thresholdStatus`/`outstandingQuantity`/`overdueDays`），
  **客户端不许重算**。
- 唯一允许的客户端算术是 `ImpactPreview` 的**预览 delta**：S1 在 `_materials/model.ts` 里声明
  `operationDelta(operation, quantity)`，规则逐字照抄 `service.js:24`
  （`['入库','归还','盘点增加'] → +quantity`；`['出库','报损','盘点减少'] → -quantity`；其余 `0`）。
  **§7.3 的验收探针必须断言：预览 delta 与提交后服务端返回的 `flow.delta` 完全相等**，这是防漂移的唯一闸门。
- `OPERATIONS`(`service.js:7`) 与 `stockOperations`(`:8`) 的顺序与字符串由 S1 `model.ts` 照抄，
  **`归还` 在 `OPERATIONS` 里但不在 `stockOperations` 里**——这个差异是 §2.5 的核心陷阱，不许"顺手统一"。

---

## 7. 合成数据与验收

### 7.0 后端接线（**与任务简报不同，已验证，照这里做**）

简报说"合成后端在 `http://127.0.0.1:3121`，用 `await page.request.get('http://127.0.0.1:3121/preview/account/admin')` 登录"。
**对物资域这两条都不成立**：

- `scripts/preview-workflow.mjs`（3121，`package.json:56` `preview:workflow`）**没有任何 `/api/materials/*` 路由**，
  `/preview/account/admin` 只存在于它上面。
- `scripts/preview-materials.mjs`（`package.json:60` `preview:materials:synthetic`）**有全套物资路由**，
  但默认端口是 **3122**（`:317` `PORT || 3122`），且**没有 `/preview/account/admin`**（请求它会 404）。
  它用 cookie session：`:20` `COOKIE_NAME='synthetic_materials_session'`、`:91` `signedIn=true`（默认已登录）、
  `:140-152` `getSession`（HttpOnly / SameSite=Strict）、`:178` `GET /api/auth/session`、`:180` `POST /api/auth/login`、
  `:153-163` `sessionPayload`（`:161` `localPreview:true`、`permissions:['materials']`、`role:'platform_admin'`）。
- `web/next.config.ts:62-67`：`devOrigins.api = NATIVE_ORIGIN ?? 'http://127.0.0.1:3121'`，
  `devOrigins.assets = NATIVE_ASSET_ORIGIN ?? 'http://127.0.0.1:3122'`；`:95-113` 把 `/api/:path*` 重写到 `devOrigins.api`。

**因此二选一（推荐 A）：**

- **A**：`PORT=3121 npm run preview:materials:synthetic` —— 让物资合成后端占用 3121，Next 默认重写即命中。
  此时**不要**同时跑 `preview:workflow`（端口冲突）。照片走 `/api/preview/photos/N`（`:100-105`），同源，无需改 assets。
- **B**：`npm run preview:materials:synthetic`（3122）+ `NATIVE_ORIGIN=http://127.0.0.1:3122 npm run dev`（3100）。

**登录探针（替代 `/preview/account/admin`）：**

```ts
// cookie 忽略端口，但必须经 Next 重写拿到，才能落在 127.0.0.1 上
const session = await page.request.get('http://127.0.0.1:3100/api/auth/session');
expect(session.ok()).toBeTruthy();
const body = await session.json();
expect(body.authenticated).toBe(true);
expect(body.user.permissions).toContain('materials');
// 若 authenticated 为 false：await page.request.post('http://127.0.0.1:3100/api/auth/login', { data: {} })
```

`web/lib/api.ts:324` 的 session bootstrap 读的就是 `{authenticated?,user?,csrfToken?,expiresAt?}`。
**写操作一律通过 UI 触发**，不要用 `page.request.post` 绕过 CSRF（`lib/materials/management-api.js:15`）；
若必须直连，先从 `/api/auth/session` 取 `csrfToken`，并照 `web/lib/api.ts` 里 `request()` 的 header 写法带上。

**合成后端与生产的状态码不同**（§2.3）：`preview-materials.mjs:255-264` 的 movements/inventory/transactions 返 **201**，
`:265-293` 的 checkout/return 返 **201**，`:295-296` `syncPending` 返 **202**、`duplicate` 返 **200**。
**探针断言一律读 body 的 `ok`/`duplicate`/`syncPending`，绝不硬断 `status===200`。**

### 7.1 硬编码 fixture（`lib/materials/fixtures.js:32-62`，逐行核对）

**库存 6 行**（`:34-39`，资产编码 = `NJU-RC-<id>`，`:61`）：

| id | 名称 | 单位 | 柜/层 | 初始 | **期望现有** | 期望差值 | 期望报损 | 阈值 | 期望状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `synthetic-kit` | 急救箱（合成） | 个 | 合成A柜/1 | 12 | **10** | 2 | 1 | 1 | 正常 |
| `synthetic-pressure` | 血压计（合成） | 台 | 合成A柜/2 | 6 | **1** | 5 | 0 | **2**（`:62`） | **`critical` 低库存** |
| `synthetic-speaker` | 扩音器（合成） | 台 | 合成B柜/1 | 5 | **5** | 0 | 0 | 1 | 正常 |
| `synthetic-camera` | 拍摄器材（合成） | 台 | 合成B柜/2 | 3 | **2** | 1 | 0 | 1 | **`syncPending`** |
| `synthetic-stickers` | 宣传贴纸（合成） | 张 | 合成C柜/1 | 100 | **100** | 0 | 0 | 1 | 正常（12 条盘点流水净 delta 0） |
| `synthetic-tent` | 帐篷（合成） | 顶 | 合成C柜/2 | 2 | **2** | 0 | 0 | 1 | **`disabled`**（`preview-lifecycle.js:42-43`） |

**申请 5 行**（`:42-48`，`code = REQ-<id>`，`service.js:109`）：

| id | 状态 / 审批 | 件数 | 期望 `returnProgress` | 期望 outstanding | 期望逾期 | gate |
| --- | --- | --- | --- | --- | --- | --- |
| `synthetic-pending` | 待审批 / 待审核 | 2 | `not-borrowed` | `null` | 0 | `canApprove=true` |
| `synthetic-approved` | 开始 / 审批通过 | 2 | `not-borrowed` | `null` | 0 | **`canCheckout=true`** |
| `synthetic-partial` | 借出（物资） / 审批通过；实际借用 2026-10-02、归还件数 2、归还状态 `物品缺失/数量减少` | 4 | **`partial`** | **1**（借 4 − 还 2 − 损 1） | **0** | `canReturn=true` |
| `synthetic-overdue` | 借出（物资） / 审批通过；实际借用 2026-09-29、拟借用 2026-10-01 | 5 | **`not-returned`** | **5** | **3** | `canReturn=true` |
| `synthetic-sync` | 开始 / 审批通过 | 1 | `not-borrowed` | `null` | 0 | **`canCheckout=false`（`syncPending`）** |

**流水 16 条**：`:51-53` 三条（`synthetic-out-kit` 出库 4 / after 12、`synthetic-return-kit` 归还 2 损 1 / after 8、
`synthetic-out-pressure` 出库 5 / after 6）+ `:56-59` 十二条 `synthetic-ledger-0..11`（全为 `synthetic-stickers`，
偶数 index `盘点增加` after 100、奇数 `盘点减少` after 101，日期 `2026-09-10..21`）+ `preview-materials.mjs:110-122`
注入的 camera checkout 1 条（幂等键 `fixture:pending-sync`，**期望 502 → `syncPending`**）。

**期望 overview 统计**（`service.js:199-210`，"今天"= `2026-10-04`，`preview-materials.mjs:108-109`）：
`categoryCount=6`、`totalInitialQuantity=128`、`totalCurrentQuantity=120`、`totalDifference=8`、`totalLossQuantity=1`、
`lowStockCount=1`、`thresholdNoticeCount=0`、`pendingCount=1`、`borrowedCount=2`、`overdueCount=1`、
`abnormalReturnCount=2`、`flowCount=16`。
**`revealApplicantNames:true`**（`:108`）→ 申请人姓名必须显示为 `合成同学甲/乙/丙/丁/戊`，不是掩码。

**新增物资演示**：`preview-lifecycle.js:95-127`，id 形如 `synthetic-added-N`（`fixtures.js:89`），
首次入库流水 note 固定 `本地演示：新物资初始入库`、幂等键 `preview:create-inbound:${id}`（`:112-113`）。
**`capabilities.stockMovements = { mode:'local-only', remoteWrites:false }`**（`preview-materials.mjs:249-254`）。

### 7.2 只读探针（**先跑，可任意顺序、可重复**）

前置：`page.goto('http://127.0.0.1:3100/console/materials')`，等 `.wsmain` 内首屏数据到达。

| # | 探针 | 断言 |
| --- | --- | --- |
| R1 | 路由与 chrome | URL `/console/materials`；document title 与 crumb **逐字等于 §0.2**；rail 高亮物资；`ConsoleGate` 未跳登录 |
| R2 | summary 六格 | 文本含 `128` / `120` / `8` / `1` / `1` / `2`（按 §7.1 顺序核对，**不要只断"有数字"**） |
| R3 | 库存表 | 6 行；`synthetic-pressure` 行显示现有 `1` 且带低库存 `StatusIndicator`；`synthetic-tent` 行带停用徽标；`synthetic-camera` 行带待同步标记 |
| R4 | 健康度筛选 | 点"低库存"→ 只剩 `synthetic-pressure` 1 行；URL 出现 §0.3 约定的 `health` 参数；刷新页面后筛选保持 |
| R5 | 可用性筛选 | 选"已停用"→ 只剩 `synthetic-tent`；`availability` 参数入 URL |
| R6 | 库存 inspector | 点 `synthetic-kit` 行 → ≥1241px 常驻列出现，标题 `急救箱（合成）`；`BarTrack` 比例 10/12；`DefinitionList` 含差值 `2`、报损 `1`；阈值文案按 `thresholdText` |
| R7 | 申请 inspector | 点 `synthetic-partial` → 待还 `1`、`partial` 状态、`canReturn` 按钮可用；点 `synthetic-sync` → 待同步 Notice + **出库按钮 disabled** |
| R8 | 待办队列 | `synthetic-pending`（待审批）与 `synthetic-overdue`（逾期 3 天）都在；逾期优先级 `high` |
| R9 | tab 切换保活 | 库存 → 流水 → 库存，**库存表的搜索词/排序/滚动位置不丢**（D5）；URL `?tab=` 正确 |
| R10 | 流水分页 | 默认每页 **25**（客户端值，服务端默认 20，§2.2）；共 16 条 → 1 页；把 pageSize 调到 5 → 4 页；翻到第 2 页**旧行不消失、无骨架闪屏**（D6） |
| R11 | 流水筛选 | `operation=归还` → 1 条 `synthetic-return-kit`；`errorOnly=1` → 只含 `syncPending` 那条；`from>to` 时按 MP`:1138-1140` 提示且不请求 |
| R12 | 流水 CSV | 点导出 → 下载文件名 `物资流水-当前页1.csv`；内容表头与 `flowsCsv` 一致；**只含当前页行** |
| R13 | 扫码抽屉 | 输入 `NJU-RC-synthetic-kit` → 定位成功；输入 `BAD-CODE` → 按 MP`:1233` 正则拒绝并出 Notice（**不是 ErrorState**） |
| R14 | 子路由 | `/console/materials/intake`、`/returns`、`/inbound`、`/rooms` 各自 title/crumb 按 §0.2；**`/console/materials/flows` 必须 404**（§1.1） |
| R15 | intake 深链 | `/console/materials/intake?applicationId=synthetic-approved` → 自动选中该申请（MI`:11`、`:247-256`）；换成 `synthetic-pending` → 按 MI`:251` 提示"不处于待出库状态" |
| R16 | returns / inbound 列表 | 各自 `registrationReady` Notice 按 MR`:27`；空态用 `EmptyState` |
| R17 | rooms | `EmptyState` 标题 `活动室预约`、描述 `活动室预约功能建设中。`；**Network 面板零 `/api/materials/*` 请求** |
| R18 | 复制反馈 | 库存 rowMenu 点复制 → 出现 success flash（D9） |
| R19 | 错误态 | 用 `page.route` 把 `/api/materials/overview` 改成 500 → 出 `ErrorState`（**不是 Notice**）且有重试；恢复后点重试 → 数据回来 |
| R20 | 刷新失败不清屏 | 首屏成功后把 overview 改 500，触发 `reload()` → **旧数据仍在**，下方追加 `ErrorState`（`refreshError`） |
| R21 | 草稿守卫 | 打开出库抽屉填数量后点遮罩 → 弹放弃确认；取消 → 抽屉与内容都还在（D3/D14） |
| R22 | 五主题 × 四视口 | 主题 `porcelain`/`blueprint`/`botanic`/`atelier`/`archive` × 视口 **375 / 768 / 1280 / 1920**，共 20 组：无横向溢出（`document.scrollWidth <= innerWidth`）、`.wsmain` 是唯一滚动容器、375 下 `mobileCards` 生效、1280 下 inspector 走 Drawer、1920 下常驻列 |
| R23 | 断点边界 | 只有 960 与 1240 两个断点生效；**1240→1241 切换时 inspector 形态正确迁移，内容不丢** |
| R24 | 观测 | 每次读请求都有 `timeBrowserPhase` 记录；**失败响应的日志不含申请人姓名/手机号等敏感字段**（脱敏，AGENTS.md 要求） |

### 7.3 写探针（**会改合成 fixture，必须最后跑，且按此顺序**）

每条开始前**重启合成后端**（`createMaterialsFixtures()` 是进程内内存态，`fixtures.js:31` 注释明示"fresh, private in-memory store"），
或按下列顺序串行执行并接受状态累积。**推荐：每个写探针独立重启后端，避免相互污染。**

| # | 探针 | 步骤 | 断言 |
| --- | --- | --- | --- |
| W1 | 幂等重放 | 对 `synthetic-kit` 做 `入库 2`，**用同一个幂等键提交两次** | 第二次 body `duplicate=true`；库存只 +2（10→12），**流水只多 1 条** |
| W2 | 预览 delta  parity | 出库抽屉选 `出库 3`，记录 `ImpactPreview` 的 delta 与 after | 提交后服务端 `flow.delta === -3`、`after === 7`，**与预览完全相等**（§6.2 的唯一闸门） |
| W3 | 报损必填说明 | 选 `报损`，说明留空点提交 | 按 `service.js:298` 拒绝，字段 `setError`，**不发请求** |
| W4 | 归还结算 | 对 `synthetic-partial` 登记归还 `quantity=1, loss=1` | 先出 `confirmAction`（`loss>0` → **danger**）；确认后 outstanding 1→0、`returnProgress` 变 `completed`；**库存不重复扣**（归还 delta 为正） |
| W5 | 超额归还 | 对 `synthetic-partial` 填 `quantity=5` | `returnPreview().exceeds===true`，UI 出结算 Notice（MP`:456-465`），提交被服务端拒 |
| W6 | 出库照片 | 对 `synthetic-approved` 出库，**不传照片** | 按 `service.js:259` 拒绝；传合法 jpeg（≤8MB，`preview-materials.mjs:100-105`）→ 成功，`flow.photoUrl` 形如 `/api/preview/photos/N` |
| W7 | 审批 | 通过 `synthetic-pending` | `confirmAction` 出现；成功后 `canCheckout` 变 true、`pendingCount` 1→0、**侧栏待办数同步刷新**（D11） |
| W8 | 拒绝 | 拒绝另一条待审批（先造一条或重启后用 `synthetic-pending`） | 理由必填（MP`:326` **无 maxlength**，按 §2.4 处理）；成功后状态 `审批不通过` |
| W9 | **syncPending 恢复** | 对 `synthetic-sync` 点出库 → 期望 **202 / `syncPending`**；再点流水抽屉的`重试申请状态同步` | 重试前**必须有 `confirmAction`**（D1）；成功后返回 `申请状态已同步，库存未重复变更。`（`service.js:196`）；**流水条数不变、camera 库存仍为 2** |
| W10 | 新增物资 | `新增物资` 填全字段 + 初始数量 3 | `confirmAction` → receipt；库存多 1 行 `synthetic-added-N`；**首次入库流水 note = `本地演示：新物资初始入库`**；`totalInitialQuantity` 128→131 |
| W11 | 停用 / 恢复 | 停用 `synthetic-speaker`（原因必填，≤1000，ML`:152`/`:167`） | 停用 `confirmAction` **tone danger**；停用后 **`入库`/`出库` 被拒但 `盘点增加`/`报损` 仍允许**（`inventoryOperationAllowed`，§2.5-15）；恢复后全部可用 |
| W12 | 阈值编辑 | 改 `synthetic-pressure` 阈值为 0 | 按 MP`:102-105` 同步；`lowStockCount` 变化正确；**`现有数量` 字段不可编辑**（`service.js:370`） |
| W13 | 流水核查 | 改某条流水的核查说明 | 说明未变时按 MP`:1047` 出 info 且**不发请求**；改了才发；成功后 `原流水与数量未改动。` |
| W14 | **归还核对（D1 修复验证）** | `/returns` 打开一条 pending，勾 `physicalChecked`，点通过 | **必须出现 `confirmAction`（danger）**；取消 → 无任何请求；确认 → 写入台账，`flowId` 出现，**reject 按钮随即 disabled** |
| W15 | **入库核对 + D2 修复验证** | `/inbound` 打开一条**已有 `flowId`** 的记录 | **reject 按钮必须 disabled**（原生 MB`:37` 是 bug）；对 pending 记录点通过 → 同样有 `confirmAction` |
| W16 | intake 登记 | `/intake` 选 `借用备货` + `synthetic-approved`，定位后提交 | `confirmAction`；成功后 receipt；**失败重试复用同一幂等键**（D12），不产生第二条流水 |
| W17 | 部分失败 | 用 `page.route` 让 `updateInventory` 返 502 | 出 `material_metadata_partial` 语义提示（`service.js:390`），**UI 必须告知"资料已写入、库存未变更，勿重复登记"**，不得静默成功 |
| W18 | 收尾 | 全部写探针跑完后重启后端，重跑 R2/R3 | 统计回到 §7.1 的 128/120/8/1/1/2，**证明合成 fixture 未被持久污染**（AGENTS.md：合成测试不得写真实业务表） |

### 7.4 执行顺序（冻结）

1. 起后端（§7.0 A 或 B）→ 起 `web` dev（3100）。
2. **R1–R24 全部只读探针**（含 20 组主题×视口）。
3. **W1–W17 写探针**，每条前重启后端；**W14/W15 放在最后**（它们验证的正是本轮新加的确认与 disabled 守卫，
   且会不可逆地改掉登记状态）。
4. **W18 收尾复位校验**。
5. 任何一条失败：**先修实现，不要改探针断言来迁就实现**；断言里的字符串与数字全部来自本 spec 的已验证出处。

---

## 8. 未覆盖

以下是本轮**静态研究未能确定或刻意排除**的内容。实现方遇到时**不要自行发明**，回报主代理。

### 8.1 刻意不迁（原生有、本轮无 UI 入口）

| 项 | 出处 | 原因 |
| --- | --- | --- |
| `POST /api/materials/operations/<key>/recover` | `server.js:6082-6141` | 原生五个 UI 文件**没有任何调用点**，无入口可迁。§1.2 已列入"不在本轮范围" |
| `POST /api/materials/applications` | `server.js:6161-6167`（201） | 门户侧提交申请，不属 console |
| `GET /api/materials/qr` | `server.js:6143-6151`（dark `#520d2e` / light `#fffdfb`）；preview 版 `preview-materials.mjs:271-278` **不带颜色参数** | 二维码生成/打印本轮不做。扫码抽屉只做手工输入 + `service.js:211` 的 `/^NJU-RC-[A-Za-z0-9_-]+$/` 校验。**两端颜色行为不一致，将来做时必须先统一** |
| overview 的 `series` | `service.js:209` 返回 | 原生从未渲染趋势图。本轮**不实现图表**，字段保留在 `MaterialsSnapshot` 里不消费 |
| `shared/material-preview.js` 的 PDF/文件预览栈 | `:1-8` | 依赖 `pdfPreview` + `materialExtension`，属报销文件域。本轮照片用 `<img>` + Drawer |
| `shared/material-analysis-feedback.js` | `:4` | 本域未 import，是否纯函数**未验证**，不转发 |

### 8.2 合成后端**测不到**的路径

- **`capabilities` 的 production 分支**：`production-workflow.js:125` 给 production 能力，
  但 `preview-materials.mjs:249-254` 永远给 `inventoryLifecycle.mode='local-demo'` 与
  `stockMovements={mode:'local-only',remoteWrites:false}`。
  → **D8 的"生产端去掉（本地演示）"无法用合成数据验收**，需要主代理另造 production-capability fixture 或在真实环境核对。
- **`managementRoot()` 的生产路径**：§1.2 冻结了 localPreview 下只有 7/20 个 verb 走 `/api/preview/materials` 的不对称，
  但**生产端 `/api/materials/management/*`（`management-api.js:7-10` 的 matcher）与 preview 端的路径差异未在真实环境验证**。
- **照片上传边界**：preview 限 jpeg/png/webp、8MB（`preview-materials.mjs:100-105`）；
  **生产端是否同限未验证**。`service.js:269-271` 的照片 502 分支合成后端可触发，但真实存储失败路径未覆盖。
- **`material_metadata_partial`（`service.js:390`）**：W17 用 `page.route` 模拟 502，
  **真实的"元数据写入成功但库存表写入失败"部分失败态无法合成**，只能验证 UI 文案与不重复登记的行为。

### 8.3 未逐字抄录、实现方必须回源核对的细节

- **`flowsCsv` 的表头与列序**（`materials-model.js:61-76`）：本 spec 只冻结"必须直接 import 使用"，
  **没有把表头字符串抄进来**。S3 不要手拼 CSV。
- **服务端 `returnProgress` 枚举的完整取值**（`service.js:89-102`，尤其 `:101`）：
  §1.3 列了 `'unverified' | 'not-borrowed' | 'completed' | 'partial' | 'not-returned'`，
  **是否还有其他取值未逐一核对**。以 `service.js:89-102` 原文为准。
- **`inventorySummaries` 的 `destinations` 与掩码规则**（`service.js:68`）：
  合成后端 `revealApplicantNames:true` 会绕过掩码，**生产掩码形态未在合成数据里见过**。
- **`fieldDefinitions` / `getFields` 的真实列集合**（`service.js:329`、`:333-343`）：
  合成 metadata 只给了 `fixtures.js:65-69` 那几列，**生产表结构可能更宽**。
  编辑抽屉必须按服务端 schema 动态渲染，不要硬编码字段列表。
- **`/console/materials/rooms` 的未来 API**：完全未知，本轮只做 `EmptyState`。

### 8.4 本轮**未执行**的动作（遵守任务约束）

- 未运行 `npm run build` / `dev` / `ci` / `check:web`，未起任何服务，未跑任何浏览器探针。
  **§7 的全部断言都是静态推导出来的期望值，首次实跑时若与合成后端实际返回不符，先回源核对 `fixtures.js` 与 `service.js`，
  再判断是 spec 错还是实现错——不要直接改断言迁就实现。**
- 未修改除本文件外的任何文件；未触碰 `packages/shared`、`web/app/globals.css`、`web/lib/**`、
  `web/components/ui/**`、`web/components/console/_reimbursements/**`；未读写 `web/CONSOLE_OUTREACH_SPEC.md`。
- 未 git commit / push / 改 git config。
- **主代理在派发实现前必须串行完成的两件事**：
  ① §6.1 的 `materials-model` 四件套冻结；
  ② §1.1 的 CSS 预接线（在既有 `web/app/styles/console-materials.css` 桩里加两行 `@import`）
  与 `web/components/console/routes.ts:20` 的 `CONSOLE_MIGRATED_ROUTES` 注册。
  **这两件不做完，S2/S3 无法并行开工。**