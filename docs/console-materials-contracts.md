# 物资、出入库与场地借用契约分册

> **所属手册**：`管理端功能 · 按钮 · 接口 · 底层逻辑契约手册`（先读总纲铁律与权限模型）
> **本册模块**：Materials 物资场地
> **配套审计**：`管理端潜在缺陷与中断风险审计`
> **维护规则**：修改本模块任何按钮、接口路径、状态门槛或权限判断时，必须同步更新本册对应行；`file:line` 行号随代码演进漂移，函数名/接口路径为稳定锚点。

---

- 源码引用以仓库根目录为起点。旧行号沿用初稿基线 `345508ea`，以同路径函数或 HTTP 入口查找现行实现。
- 审计日期：2027-01-02；范围：`scope=materials`（`/console/materials`、`/returns`、`/intake`、`/inbound`、`/rooms`，以及原生独有的 `/console/materials/capacity`）
- 方式：只读静态核对 + 本地纯内存 Node 验证脚本（不访问远端 SeaTable、不写业务表、不改仓库文件）。
- 下文路径缩写：仓库根相对路径全称或省略 `` 前缀；`MP` = `public/app/console/pages/materials-preview.js`（**原生 `/console/materials` 真正的路由页**），`MI` = `public/app/console/pages/materials-intake.js`，`MR` = `public/app/console/pages/materials-return-review.js`，`MB` = `public/app/console/pages/materials-inbound-review.js`，`MRooms` = `public/app/console/pages/materials-rooms.js`。
  - **极易踩坑**：`public/app/console/pages/materials.js`（964 行）**不是**线上原生 `/console/materials` 页面。`public/app/main.js:87` 的 `materialsConsole` 加载的是 `materials-preview.js`；`materials.js` 仅被 `public/app/console/shell.js:51` 的悬停预热 import（只缓存模块不执行页面），以及若干测试直接引用，属于**未被路由渲染的孤儿文件**。文件头注释写 `console/pages/materials.js` 的两份文件都有，`MP:2` 只是历史注释。

---

## 当前实现要点（`eb7c66da`）

- **生产归还入口**　管理端 overview 用已脱敏的完整申请投影给出 `assetCode` 与归还进度。前端 `applicationActions` 按下发字段判断；关联缺失的旧借用申请可进入核验提示，不能直接出库。
- **全损与部分归还**　可登记实还为 0、损耗大于 0；实还加损耗必须大于 0 且不超过待核销数量。实物归仓只加实还数量；损耗计入借用单核销。借用详情和出入库登记需同测。
- **归还/入库核对**　只读校验在保留 `processing` 之前；进入待确认后用原审核人、原意见和固定键恢复。两套 UI 预填原意见，禁用退回和修改说明。原审核人不可用、凭证永久不匹配仍需受控恢复方案。
- **待办深链**　`application` 打开借用申请，`inventory` 打开库存条目。目标页保留对象定位能力，缺记录时给反馈；不要根据标签页默认选一条。
- **凭证与库存选择**　时间比较走语义归一化，核对需匹配足够的业务字段；同一键未核实前不换键。打开编辑/扫码后从库存现行状态核对目标，避免误对另一条。

## 1. 范围与入口

### 1.1 子路由、守卫与入口归属

| 路径 | Next 页面（文件:行） | 原生路由与模块（`public/app/main.js`） | 页面守卫 / scope | Next `ConsoleMeta`（title / crumb） | rail 高亮段（`consoleSection`） | 在 Next `CONSOLE_MIGRATED_ROUTES`？ |
|---|---|---|---|---|---|---|
| `/console/materials` | `web/app/(console)/console/materials/page.tsx:14-22`（`ConsoleGate` :16，`MaterialsConsole` :19） | `main.js:197` → `materialsConsole`（`main.js:87` → `MP`）；原生 guard 在 `main.js:197` | 前端 `ConsoleGate guard={{scope:'materials'}}`；原生 `requireConsoleScope('materials')`（`main.js:110-116`） | `物资管理` / `物资管理`（`page.tsx:17`；原生 `MP:1338` 返回 `物资中心`/`物资中心`） | `/console/materials`（物资管理） | 是（`web/components/console/routes.ts:44`） |
| `/console/materials/returns`（归还核对） | `web/app/(console)/console/materials/returns/page.tsx:15-21`（`ReviewQueue` + `RETURNS_REVIEW`） | `main.js:198` → `materials-return-review.js` | 同上，`scope:'materials'` | `归还核对` / 不传 crumb（`page.tsx:18`） | **`/console/materials`（物资管理）**，非「出入库登记」 | 是（`routes.ts:45`） |
| `/console/materials/rooms`（场地借用） | `web/app/(console)/console/materials/rooms/page.tsx:20-35`（**纯静态建设中空态，0 API**） | `main.js:199` → `materials-rooms.js`（328 行完整实现，非占位！） | 同上；原生页内还判 `localPreview` / `hasPermission('materials')`（`MRooms:325`） | `场地借用` / `场地借用` | `/console/materials/rooms`（场地借用，独立 rail 项） | 是（`routes.ts:46`） |
| `/console/materials/intake`（出入库登记） | `web/app/(console)/console/materials/intake/page.tsx:16-29`（`IntakeRoute` 读 `?applicationId=` :17-18，传 `linkedApplicationId`） | `main.js:204` → `materials-intake.js` | 同上；`?applicationId=` 仅是选择提示 | `出入库登记` / `出入库登记` | `/console/materials/intake`（出入库登记，独立 rail 项） | 是（`routes.ts:47`） |
| `/console/materials/inbound`（入库申请核对） | `web/app/(console)/console/materials/inbound/page.tsx:14-20`（`ReviewQueue` + `INBOUND_REVIEW`） | `main.js:205` → `materials-inbound-review.js` | 同上 | `入库申请核对` / 不传 crumb（`page.tsx:17`） | **`/console/materials`（物资管理）** | 是（`routes.ts:48`），但**全站无任何页面链接指向它**（孤儿直达 URL） |
| `/console/materials/capacity`（容量报表，原生独有） | **无** Next 页面（目录不存在） | `main.js:200` → `materials-capacity.js`（只读容量统计，`GET /api/materials/capacity`） | `requireConsoleScope('materials')`（`main.js:200`） | 原生 `title/crumb = 容量报表`（`materials-capacity.js:57-58`） | `/console/materials`（物资管理，前缀回落） | 否（`routes.ts` 未列） |
| `/console/materials/flows` | **无** Next 页面 | `main.js` **也未注册**；流水在 `/console/materials` 的 `tab=flows` | — | — | `/console/materials`（若落到原生壳） | 否（`CONSOLE_MATERIALS_SPEC.md` R14 明确要求不建） |

### 1.2 `consoleSection` 与导航特殊规则（`public/app/console/navigation.js`）

- 单源转发链：`packages/shared/src/console-sections.js:9-13` 原样 re-export `public/app/console/navigation.js`；React 壳 `web/components/console/console-nav.tsx:112,211` 与 `console-shell.tsx:356` 直接调用 `consoleSection(pathname)`，没有自写映射。
- rail / 移动端导航条中属于物资域的条目共 **3 个**（`navigation.js:11-13`），全部 `group:'业务模块'`、`scope:'materials'`、无 `sharedEntry`：
  1. `/console/materials` — `物资管理`（`iconName:'box'`，描述 `借用审批、库存、出库归还与流水`）
  2. `/console/materials/intake` — `出入库登记`（`iconName:'scan'`，描述 `入库出库登记、归还核对与入库申请核对`）
  3. `/console/materials/rooms` — `场地借用`（`iconName:'pin'`，描述 `校内活动室借用与预约安排`）
- 可见性：`visibleConsoleSections(canAccess)`（`navigation.js:30-32`）对 `scope:'materials'` 项要求 `canAccess('materials')`；React 侧 `hasPermission('materials')`（`web/lib/console-access.ts:15-23`）= `user.consoleAccess === true && user.permissions.includes('materials')`。
- **`consoleSection` 特殊匹配顺序（`navigation.js:19-29`）**：
  1. `:20` 先截获 `/console/reimbursements(/...)`（避免落进通用前缀匹配之外的规则）。
  2. `:22` 先匹配 `/console/materials/intake` 及 `/console/materials/intake/*` → 「出入库登记」段。注释 `:21` 明确说明原因：*「出入库登记与场地借用是独立模块，复用物资子路由；必须先于 `/console/materials` 前缀匹配」*。
  3. `:23` 再匹配 `/console/materials/rooms` 及 `/console/materials/rooms/*` → 「场地借用」段。
  4. `:24-27` 其它模块别名（settings/data → admin；volunteers/workflow → events；showcase → outreach）。
  5. `:28` 兜底：`pathname === s.path || pathname.startsWith(s.path + '/')` 取第一个命中项。
     - 因此 `/console/materials/returns`、`/console/materials/inbound`、`/console/materials/capacity` 都命中 `/console/materials` 段 → **rail 高亮「物资管理」而非「出入库登记」**（`tests/console-navigation.test.mjs:52-53` 明确固化了这一行为）。
     - `/console/materials/intake-invalid`、`/console/materials/rooms-invalid`（无斜杠边界）落回 `/console/materials`（`tests/console-navigation.test.mjs:56-57`）。
- **跨页跳转与链接形态**：
  - Next 内部 `ButtonLink`（如 `intake.tsx:597` 去 `/returns`、`review-config.ts:91,134` 回 `/intake`）经 `web/components/ui/button.tsx:125-147` 调 `useClientRoutable`（`web/lib/link-target.ts:20-27`），查 `isConsoleMigrated`（`routes.ts:59-62` 先剥 `?` 与 `#`）。上述路径均已迁移，所以走 Next `<Link>` 客户端跳转。
  - 原生 `button({ href })` / `navigate(...)` 由原生 router 处理（`MP:871` `goToCheckout` 跳 `/console/materials/intake?applicationId=...`）。
  - 原生还有一条横向服务切换条 `materialServices`（`public/app/shared/material-services.js:5-21`，4 项：物资借用 `/console/materials`、出入库登记 `/console/materials/intake`、财务报销 `/console/reimbursements`、场地借用 `/console/materials/rooms`），原生渲染于 `MP:648`、`MRooms:292`、`materials-capacity.js:60`；**React 版 `materials.tsx` 与 `rooms/page.tsx` 均未渲染该条**（原生 `MI` 本身也未调用它，页头只有「核对用户归还」「刷新记录」）。
  - **孤儿入口**：`/console/materials/inbound`（入库申请核对）在 `CONSOLE_SECTIONS` 中无 rail 项，且全仓前端无任何按钮/链接指向它（`grep materials/inbound` 只命中路由注册、`routes.ts:48` 与文案指向 `/intake`）；用户只能通过手输 URL 或外部书签进入。`/console/materials/returns` 则由 `/intake` 页头「核对用户归还」按钮可达。

### 1.3 双壳（strangler）与生产部署边界

- nginx 按 `map $uri $njuredcross_backend` 分流（`ops/nginx/njuredcross-site.conf:22-25,46-59`）：命中项去 `127.0.0.1:3002` Next standalone，未命中去 `127.0.0.1:3001` 原生 Node（`server.js`）。
- **仓库出厂映射为空**：`ops/nginx/njuredcross-migrated-paths.conf:19` 写明 *shipped default: empty list = all traffic stays native*。生产建议清单 `scripts/receiver-migration.md:390-394` 为**精确 URI（非正则）** 五行：`/console/materials`、`/console/materials/returns`、`/console/materials/rooms`、`/console/materials/intake`、`/console/materials/inbound`。
  - 含义 1：若只配了这 5 行精确映射，用户直达 `/console/materials/capacity` 由原生服务；在 Next `/console/materials` 内部若跳 `/console/materials/capacity`（目前 React 无此链接），`isConsoleMigrated` 返回 false，走 `<a>` 整页请求交 nginx 回原生。
  - 含义 2：若线上只映射了 `/console/materials` 而未映射子路由（或反过来），会出现同一个模块里一半页面 Next、一半页面原生壳的混搭；两者都请求同一台 `server.js` 的 `/api/*`（nginx 不切 `/api/*`，`njuredcross-migrated-paths.conf:10-11` 规则明确禁止迁移 `/api/*`）。
  - `/materials/rooms`（**公众端**场地借用）已列入 `web/lib/navigation.ts:58` 和 `ops/nginx/njuredcross-portal-paths.conf:32`，即按仓库 portal 配置默认走 Next → 命中 Next 占位页（见 §5 B2）。
- **门户 `/materials/inbound` ≠ 管理端 `/console/materials/inbound`**：前者是公众端「扫码出入库」旧入口，无条件重定向到 `/materials/return`（Next `web/app/(portal)/materials/inbound/page.tsx:17-19` 服务端 `redirect`；原生 `public/app/main.js:158` `guard: () => '/materials/return'`）；后者是管理端「入库申请核对」队列页，不重定向。
- **本地预览服务器与生产服务器投影不同（测试全绿但线上坏的关键原因）**：
  - `scripts/preview-materials.mjs:254` 的预览服务器 `/api/materials/overview` 直接调 `service.overview()`（`lib/materials/service.js:234-248` 完整投影，含 `assetCode`、`checkoutQuantity`、`returnProgress` 字符串、`syncPending` 等），并把 `/api/preview/materials/*` 挂载到内存沙箱（`tests/materials-movements.test.mjs:140-156`）。
  - 生产 `server.js:6121-6123` 调 `materialWorkflow.overview(...)`（`production-workflow.js:132-137`），其 `readOverview` 在 `server.js:463` 被注入为 **`getMaterialsOverview`**（`server.js:3932-4019`），**不是** `core(actor).overview()`。
  - 多数物资前端/概览测试（如 `tests/materials-preview.test.mjs:5,9`）跑的是 `createPreviewServer`；`tests/materials-batched-read.test.mjs:69` 与 `tests/helpers/material-production-fixture.js:61` 给 `production-workflow` 注入的 `readOverview` 也是完整 `core.overview()` 形状；`tests/material-recovery-api.test.mjs:7-26` 甚至只是用 `vm` 跑 `server.js` 文本切片。因此**没有任何自动化测试覆盖生产 `getMaterialsOverview` 与前端 `applicationActions` 的真实组合**。
  - `api.ts:26-27` 的 `managementRoot()` 在 `user.localPreview === true` 时指向 `/api/preview/materials`（仅预览服务器有挂载）；生产 `server.js` 没有 `/api/preview/materials` 路由（会落到 `server.js:5987-5988` 的 console 权限检查后再在 `:7461` 返回 404）。正式账号 `localPreview` 不为 true，正常走 `/api/materials`。

### 1.4 权限、CSRF、观测与内部字段清洗现状

- **前端门禁**：5 个页面都包 `<ConsoleGate guard={{ scope: 'materials' }}>`。`web/components/console/gate.tsx:60-70` 复刻 `main.js:104-115`：无会话 → `/console/login?next=...`；有会话但无 `consoleAccess` → `/me`（Next `/me` 未迁移时整页离开）；有 console 会话但无 `materials` scope → `/console/overview?forbidden=materials`。`ConsoleGate` 只是界面门禁，服务端仍是权威。
- **服务端门禁链（`server.js`）**：
  1. `api()`（`server.js:5729-5758`）把所有非 `GET/HEAD/OPTIONS` 且非 `/api/reimbursements/`、非 `/api/auth/` 的请求包进 `withSharedWriteLock`（SQLite `BEGIN IMMEDIATE` 协调器，`lib/materials/write-coordinator.js:45-121`），并套 `withRequestReads`（单请求读合并）。
  2. `dispatchApi` 先处理公众端前缀（`/api/public/` 在 `server.js:5954` 或更早 `:4512` 分流，不进 console 兜底）；其余请求进入 `server.js:5987-5991`：`requiredScope = scopeForConsolePath(url.pathname)` → `requireConsoleAccess(req,res,requiredScope)` → 写方法强制 `requireCsrf`。
  3. `scopeForConsolePath`（`lib/permissions.js:40-43`）把 `/api/materials*` 与 `/api/venues`、`/api/venues/*` 都归为 `'materials'`。
  4. `requireConsoleAccess`（`server.js:4282-4298`）要求有会话（否则 401 `login_required`）、`session.role ∈ {'platform_admin','super_admin'}`（`server.js:254` `consoleRoles`，否则 403 `console_forbidden`）、且 `hasPermission(account, requiredScope)`（否则 403 `permission_denied`，`requiredScope` 原样回传）。
  5. `hasPermission` / `normalizePermissions`（`lib/permissions.js:7-21,31-34`）：`super_admin` 全量 scope；`platform_admin` 取账号 `permissions` 数组中合法 scope；`hasMaterialsFinanceAccess(account)` 为真时**额外附带 `'materials'`**（`:20`），所以财务职责账号可能因此获得物资模块权限。
  6. `materialManagementRoutes`（`lib/materials/management-api.js:20-23`）与 `venueManagementRoutes`（`lib/materials/venue-api.js:25-29`）在 `server.js:6125-6130` 被调用时又做一次 `requireConsoleAccess(req,res,'materials')` 和 CSRF，并额外检查 `actor.canReview`（`materialPortalActor` `server.js:649` 定义为 `hasPermission(account,'materials')`），否则 403「需要物资管理权限。」。
- **错误与观测约定**：
  - 写接口在路由成功后才写审计（`management-api.js:51-52` 在 `ctx.json` **之前** `await ctx.audit`），`recordAudit` 在 `server.js:1743-1755`。所有未捕获异常经 `dispatchApi` catch（`server.js:7462-7470`）调 `apiFailure`（`lib/http/errors.js:11-167`）输出 `{ ok:false, code, message, seaTableStatus, ... }`（**不含 `operationKey` / `flowId`**）。
  - 前端 `web/lib/api.ts:185-233` 对非 GET 自动带 `X-CSRF-Token`（`:199-201`），遇 `403 csrf_failed` 自动刷新会话后**原样重放一次原请求**（`:215-226`，含同一个 FormData 与幂等键，业务幂等键保证不重复扣库存）；`form` 直接作为 `body` 交给 fetch，不手设 `Content-Type`（`:193-194`）；非 GET/HEAD 抛 `ApiError(message, { status, code, detail })`（`:165-171`）。
  - 遥测按 `AGENTS.md` / `docs/TELEMETRY.md` 要求走统一 `request` / `timeBrowserPhase`（`web/components/console/_materials/bits.tsx:209-230` URL 写入包 `navigation` phase，注释强调不重复包 `api` phase）；后端链路观测依赖 `observer.http`（`server.js:7525`）与 `recordAudit`。
- **内部字段/编号暴露（按任务要求视为已修，本报告不重报）**：
  - 归还/入库核对文档经 `publicRecord`（`lib/materials/production-workflow.js:17`）剥离 `owner`、`fingerprint`、`photo`（二进制引用）、`kind`、`creation`、`actor`、`processingActor`（`processing` 仍下发，属前端判断需要）。
  - 流水 `异常说明` 在 `service.js:28-37` `readAnnotation` 中把 `\n[RC-MATERIALS-V1]` 后的 JSON 拆为结构化元数据，旧版以「申请状态同步失败」开头的 SDK 报错被替换为固定中文提示（`:35` 注释明确 *Keep credentials out of the UI*）；`flowSummary`/`listFlows`（`service.js:137-142,280`）输出的是清洗后的 `note`、`resolution`、`syncPending`，而非原始异常说明。
  - 预览/非管理端申请姓名脱敏：`service.js:16,124-130` `masked()`，`revealApplicantNames` 仅管理端 `materialCore` 开启（`server.js:461`）。
  - 二维码 SVG 只编码 `NJU-RC-<rowId>` 资产码（`server.js:6199`、`service.js:19`），不含姓名用途数量。`inventory-region.tsx:117` 列表里把资产码显示为 `fmt.shortCode(..., 8)` 短码并配「复制资产编码」，属于正常产品形态。

---

## 2. 详尽契约表

> 说明：「前端处理」列同时给出 Next 组件文件与行号；涉及原生独有行为或两端一致的共享纯函数时注明原生/共享文件行号。后端列给出真实命中的入口（注意区分 `management-api.js` 路由与 `server.js` 兜底直连路由，以及生产 `performMaterialApplication` 与未挂载的 `service.applicationAction`）。

| 子页/场景 | 按钮/操作 | 前端处理(文件:行) | API(方法 路径) | 后端入口(文件:行/函数) | 权限与业务规则/不变量 | 注意/易踩坑 |
|---|---|---|---|---|---|---|
| 物资管理·首屏 | 进入页面加载概览 | `web/components/console/_materials/materials.tsx:50`（`useAsyncRegion` 调 `overview`）；`api.ts:229-230`；`web/app/(console)/console/materials/page.tsx:16` | GET `/api/materials/overview` | `server.js:6121-6123` → `lib/materials/production-workflow.js:132-137`（`overview`/`projectOverview` :119-131）→ `server.js:3932-4018`（`getMaterialsOverview`） | 会话 + console 角色 + `materials` scope；`manager(actor)` 再查 `canReview`（`production-workflow.js:16,133`） | **生产 `readOverview` 是 `getMaterialsOverview` 而非 `service.overview`**：`applications[]` 缺 `assetCode`/`checkoutQuantity`/`returnProgress`/`syncPending` 等（`server.js:3130-3142`），库存阈值公式也与 `/scan` 不同（见 §5 B1/B11） |
| 物资管理·跨页同步 | 跨标签页同步刷新（`borrow-created`） | `materials.tsx:44-45,58`（`useMaterialChanges(reload, SYNC_TYPES)`） | GET `/api/materials/overview` | 同上（`server.js:6121`） | 同上 | 无轮询；只监听 `borrow-created` 类型与窗口可见/聚焦事件；审批/出入库后本页手动调 `reload()`，不依赖广播 |
| 物资管理·页头 | 扫码定位 | `materials.tsx:102`（`openScanDrawer(reload)`）；`stock/scan-drawer.tsx:57-79,114` | 输入后点「定位物资」才发 GET `/api/materials/scan?code=<enc>` | `lib/materials/management-api.js:15,28` → `production-workflow.js:147-152`（`scan`）→ `service.js:249-260`（`scan`） | `manager` 权限；资产码长度 ≤256；精确 `NJU-RC-<id>` 或唯一旧 `资产编码`/原始 `_id`（重复旧码 409 `service.js:257`） | React `scan-drawer.tsx:28,61-65` 额外强制 `/^NJU-RC-[A-Za-z0-9_-]+$/` 正则，**拦截了后端支持的旧编码和原始行 ID**（原生 `MP:1244` 提示支持旧编码）；且页头打开未传 `onInspect`，「查看详情」恒 disabled（`scan-drawer.tsx:175`） |
| 物资管理·页头 | 刷新数据 | `materials.tsx:105`（`ReloadAction reload={reload}`） | GET `/api/materials/overview` | `server.js:6121-6123` | 同概览 | 刷新失败若已有数据，`useAsyncRegion` 走 `refreshError` 保留旧内容并附 `ErrorState`（`materials.tsx:166-170`）；401/403 会清空旧数据（`async-region.tsx:78-81`） |
| 物资管理·概览卡 | 4 张任务卡（待审批/待出库/借出中/逾期未还）与低库存卡 | `summary.tsx:91-102,111-121,135-150`；`materials.tsx:68-86`（`navigate` 写 URL） | 无新请求（前端切换 URL 参数 + 本地筛选） | — | 纯前端派生 | 「待出库」数由 `snapshot.applications.filter(canCheckout)` 前端算（`summary.tsx:96`），其余取 `stats`；切低库存时强制 `availability=all`（`materials.tsx:79`）；URL `tab`/`filter`/`health` 可寻址 |
| 物资管理·任务队列 | 队列行点击 / 查看全部（待审批借用、待出库借用、逾期未还、归还异常） | `applications/regions.tsx:80-100,119,129-149`；`inspect` :60-78 调 `showApplicationInspector` | 点击不发请求；「查看全部」切 tab 到 applications | — | 4 组数据源：pending=`snapshot.pending`，checkout=前端 `canCheckout` 过滤，overdue=`snapshot.overdue`，abnormal=`snapshot.abnormalReturns` | 数据源本身受 `getMaterialsOverview` 口径影响：overdue 含未审批/已拒单的假逾期（`server.js:3133,3983`）；abnormal 漏 `syncPending`（`server.js:3984`） |
| 物资管理·借用申请 tab | 状态筛选下拉（全部/待审批/待出库/借出中/逾期未还/归还异常）与关键词搜索 | `regions.tsx:172-173,220-240,320-339` | 无请求（`filter` 写 URL，其余 DataTable 前端过滤） | — | 先 `[...snapshot.applications].reverse()` 再筛选（`regions.tsx:231`） | 行表格 `columns`（`regions.tsx:242-297`）**没有 `申请单` 单号列**（原生 `MP:1020` 有 `REQ-` 短码列），只能搜索 `code` 或点开详情看单号 |
| 物资管理·借用申请·详情 | 打开 inspector（行点击、行菜单「查看申请详情」/「审批通过」） | `regions.tsx:201-217,303,306,328` → `applications/application-inspector.tsx:99-142`（`openInspector`） | 无请求 | — | 菜单「审批通过」只打开 inspector，不直接写库（`regions.tsx:305-306`） | inspector 下一步提示（`application-inspector.tsx:57-97`）在生产会把所有 `借出` 状态申请误判为「历史借还资料待核实」（因 `assetCode` 缺失 `:67`）；「累计归还/损耗」显示 `0 / 0`（`:136`）；马甲「审批方式」显示为「人工审批」（`approvalMode` 缺失 `:128`） |
| 物资管理·审批通过 | inspector「审批通过」→ 确认弹窗 | `application-inspector.tsx:148-173`（`confirmAction` :153，`approve(application.id)` :160，成功后 `closeInspector` + `reload` + `refreshTodos` :107-111,162）；`api.ts:252-253` | POST `/api/materials/applications/:id/approve`（JSON `{}`） | `server.js:6219-6233`（`applicationAction` 正则分支，**非** `management-api.js`，也**非** `service.js` 的 `reviewApplication`） | console 边界 `materials` scope + CSRF（`server.js:5987-5991`）；行存在且 `状态` 含 `'待审批'`（`:6225` 否则 409）；写 `{借出审批:'审批通过', 状态:'开始'}`（`:6229`）；写审计 `materials.application.approve`（`:6231`） | **不扣库存、不锁单、不回读确认更新结果**；通过后的 `状态` 字面量是 `'开始'` 而非「待出库/审批通过」；不校验库存余量与 `可借用物资` link 完整性；若同键/并发导致行已被改，`updateRow` 后无持久化确认 |
| 物资管理·审批不通过 | 「不通过」抽屉 → 「确认不通过」 | `application-inspector.tsx:174-181`（`openReject`）→ `reject-drawer.tsx:56-89,105,115-126`；`api.ts:255-256` | POST `/api/materials/applications/:id/reject`（JSON `{reason}`） | `server.js:6220-6232` | 同 approve；`状态` 必须含 `'待审批'`；`String(body.reason).trim()` 非空（`:6228`）→ 写 `借出审批:'审批不通过'`、`状态:'审批不通过'`、`不通过理由` | 前端 `reason` 必填、trim 非空（`reject-drawer.tsx:59-65`），**无 `maxLength`**；后端也未限长度和原始类型（非字符串对象会被 `String()` 成 `[object Object]`）；409/400 只发 warning flash 不关抽屉（`reject-drawer.tsx:80-82`）；无 `confirmAction`（设计如此，理由输入即确认） |
| 物资管理·登记出库（入口） | 申请表格「登记出库」按钮、行菜单「登记出库」、inspector「登记出库」 | `regions.tsx:186-192,285-292,307`、`application-inspector.tsx:184-197`、`regions.tsx:71-73`（任务队列 inspector 同样就地开抽屉） | 点击不发请求；打开 `FulfilmentDrawer`（mode=checkout） | — | 前置 `applicationActions(application).canCheckout`（`regions.tsx:188,285`） | **原生 `MP:870-872` 是跳 `/console/materials/intake?applicationId=...`，React 改为就地开抽屉**；`regions.tsx:183-184` 注释「该路由本轮尚未迁移」已过时（`intake` 已迁移）。就地抽屉不会预填 `requestedAssetCode` |
| 物资管理·出库抽屉 | 提交「确认出库」（选资产、数量、去向、照片、备注） | `applications/fulfilment-drawer.tsx:125-239`（校验 :133-173，`confirmAction` :178-186，组 FormData :188-195，调 `checkout` :198）；`photo-field.tsx:20-25`；`api.ts:258-259` | POST `/api/materials/applications/:id/checkout`（`multipart/form-data` 或 JSON：`assetCode,quantity,note,idempotencyKey,destination,photo`） | `server.js:6234-6238` → `readMaterialAction`（`server.js:2805-2849`）→ `performMaterialApplication`（`server.js:483-643`，函数内 `materialOperationIdentity` :487，`transactionPayload` :570，`materialApplicationPlan` :583，`executeMaterialRecovery` :603） | scope+CSRF；`idempotencyKey` 1..128 字符且同键同指纹（`operation.js:33,76-80`）；`quantity` 正整数且 `=== 借用件数`（`public-portal.js:28-30`）；`可借用物资` link 恰好 1 个且对应 `assetCode`（`public-portal.js:23-27`）；`借出审批='审批通过'`（`server.js:546`）；`状态` 不含 `'借出'`（`:552`）；**照片必填**（`:563`）且为 JPG/PNG/WebP、≤8MB、≤12MP、边长≤6000、单帧、内容类型与 MIME 一致（`server.js:2903-2908` → `photo-validation.js:34-54`）；资产未停用（`server.js:520` → `production-workflow.js:114-118`）；无未完成凭证（`:508-519`）；库存扣后 `≥0`（`server.js:4153-4154`）。成功后写一条 `出库` 流水并改 `状态='借出（物资）'`、`实际借用日期`、追加 `物资出库照片` | ① 抽屉 `assetCode` 初值 `''`、下拉为全部启用物资（`fulfilment-drawer.tsx:80,110-118`），不预填/过滤申请 link 资产，前端也不校验 `count===application.quantity`，选错或改数量要点确认后才被 409 打回；② 照片像素/尺寸/静态帧规则前端不查，高像素原图易 400；③ 30s 请求预算（未入上传白名单）+ 15s 图片上传超时易中断并留下未完成凭证锁死该资产（§5 B5）；④ 无照片或 `quantity<=0` 直接拒；`syncPending` 字段后端从不返回（`:632-641` 无此字段），前端 `payload.syncPending` 分支（`fulfilment-drawer.tsx:200`）恒 false |
| 物资管理·归还抽屉 | 提交「确认归还」（实还数量 + 损耗数量、照片、说明） | `fulfilment-drawer.tsx:80-82,141-166,194-199`（`returnItems`）；`api.ts:261-262` | POST `/api/materials/applications/:id/return`（FormData/JSON：`assetCode,quantity,lossQuantity,note,idempotencyKey`） | `server.js:6234-6238` → `performMaterialApplication`（`server.js:485,543` 仅出库校验资产 link，`:558-562` 归还状态检查，`:580-592` progress 与 plan） | 除 scope+CSRF 外：`状态` 含 `'借出'`；`progress.verified` 且 `assetCode` 与原出库一致（`:580-581`）；`quantity + lossQuantity <= outstandingQuantity`；`quantity` 正整数且 `lossQuantity` 在 `0..quantity` 之间（`operation.js:38-47`、`server.js:4150-4152`）；库存只加 `quantity` 不加损耗；`归还件数` 只累加实物归还（`application-plan.js:42`）；当累计实还+损耗 ≥ 借用件数时 `状态='已归还'`、`实际归还日期` 落当天，否则保留 `借出（物资）`（`application-plan.js:38-45`） | **生产 UI 当前根本进不来这个抽屉**：`canReturn` 因 overview 缺 `assetCode` 恒 false（§5 B1）。即便绕过 UI，全损（`quantity=0`）或损耗大于实还（`loss>quantity`）前端放行但后端 400（§5 B3）。归还照片若上传会追加到申请 `物资归还照片` |
| 物资管理·归还前置守卫 | 打开归还抽屉前检查 | `applications/drawers.tsx:49-68`（`application.syncPending` / `returnProgress==='unverified'` / `mode==='return' && !originalItem` 拦截并 toast）；`application-inspector.tsx:105,198-206`（`disabled={returnBlocked}`） | 无请求 | — | 前端守卫只信 overview 字段 | 因生产 overview `assetCode` 为空，`originalItem = inventory.find(item => item.code === application.assetCode)` 恒 undefined（`drawers.tsx:51`、`application-inspector.tsx:104`），归还抽屉 100% 被前置守卫拦下 |
| 库存台账·区域操作 | 行菜单：查看资产详情 / 编辑物资资料 / 停用·恢复 / 登记入库 / 登记出库 / 盘点调整 / 复制资产编码 / 报损登记 | `stock/inventory-region.tsx:101-153`（列）、`:155-205`（菜单）、`:88-99`（`copyCode`） | 复制编码无 API；其余打开对应 Drawer | — | 入库/出库菜单项 `disabled: !inventoryOperationAllowed(row, ...)`（`:179,185`）；停用/恢复仅在 `inventoryLifecycleEnabled(snapshot,'availability')` 时出现（`:67,164`） | 「停用」菜单禁用条件 `!disabled && syncPending`（`:169`）中的 `syncPending` 来自 `assetSyncPending`（`model.ts:303-308`），生产 overview `applications` 无 `syncPending`/`assetCode`，恒 false（后端仍兜底校验） |
| 库存台账·inspector | inspector 底部：入库 / 出库 / 盘点 / 编辑物资资料 / 停用·恢复物资 / 报损登记；二维码图 | `stock/inventory-inspector.tsx:145-153`（`<img src={qrUrl(item.id)}>`）、`:159-231`（按钮） | 二维码 GET `/api/materials/inventory/:id/qr`；按钮仅开抽屉 | QR：`server.js:6194-6202`（`QRCode.toString(materialCode(row),'svg')`）；`management-api.js` 正则不匹配 `/qr` 故落到 `server.js` 直连 | QR 在 `server.js:5987-5991` 统一 console 门禁后，需 `materials` scope；行不存在 404 | 二维码内容就是 `NJU-RC-<row._id>`，与 `/scan` 支持的原生行 ID 对应；停用状态下入/出按钮 disabled，盘点与报损仍可点（`:178` 注释明确设计） |
| 库存操作抽屉 | 选操作类型（入库/出库/盘点增加/盘点减少/报损）并「预览并确认写入」 | `stock/transaction-drawer.tsx:60-63`（停用默认改盘点增加）、`:99-164`（校验与提交），`:141-148` 调 `transaction`；`api.ts:264-265` | POST `/api/materials/transactions`（JSON：`assetCode,operation,quantity,destination,note,idempotencyKey`） | `server.js:6239-6243` → `production-workflow.js:153-173`（`transaction`）→ `service.js:359-369`（`planTransaction`）+ `workflow-store.js:25-47`（`store.once`） | 字段白名单严格（`production-workflow.js:154`）；`operation` 只允许 5 种库存操作（**不含「归还」**）且禁止带 `applicationId`（`service.js:361`）；`quantity` 正整数；`出库` 必须填 1..2000 字去向（`service.js:362`）；`盘点增加/减少/报损` `note` 必填且禁含 `[RC-MATERIALS-V1]`（`:367` → `userNote` :40-44）；未停用（`production-workflow.js:159` `assertActive` 仅拦入/出，`:114-115`）；无同资产未完成凭证（`server.js:464` / `:6241`）；库存 `after >= 0`（`service.js:201-202`）；幂等键 ≤128 且 `fingerprint` 绑定 `actor.id` 与 body（`production-workflow.js:155`） | ① 库存变化公式是 `现有数量 + Σ operationDelta`，`现有数量` 基线列本身不改（`service.js:78,201`），`盘点减少/报损` 若减超当前可用在 plan 阶段 409；② 幂等 `reconcile` 对 `操作时间` 严格 JSON 比较，跨格式不一致会导致已写入流水无法被认领，换键重试重复扣加库存（§5 B6）；③ 操作人写 `actor.realName`（`materialCore` `server.js:461`），而 `/checkout` 走的 `transactionPayload` 写 `session.username`（`server.js:4157`），流水「操作人」口径不一，按操作人筛选会漏单 |
| 库存·编辑资料抽屉 | 「保存物资资料」（改名称/单位/中心/柜号/层数/预警） | `stock/edit-drawer.tsx:74-100`（读 schema）、`:110-185`（diff 提交，`updateInventory` :161）；`api.ts:267-268` | GET `/api/materials/schema`（打开时）；PATCH `/api/materials/inventory/:id`（保存） | schema：`management-api.js:27` → `production-workflow.js:138-146` → `service.js:403-414`；PATCH：`management-api.js:44-46` → `core.updateInventory`（`service.js:438-465`） | body 非空且仅允许 7 个字段（`service.js:440`）；数量不可在此改；各字段受 SeaTable 列类型约束（`columnValue` :415-430：文本 1..120 字、number 非负整数、single-select 必须在 options 内、`thresholdEnabled` 按 checkbox/text/single-select 映射）；写后逐字段回读确认（`:175-185,182`）；配置表无行时需 `资产编码` 列为 text 才补建行（`:447-452`） | `material_metadata_partial`（502）表示「基本资料已存但预警未确认」（`service.js:459-460`），前端识别 `code` 提示部分成功并 `onDone()` 刷新（`edit-drawer.tsx:171-180`）；关闭阈值预警时前端不提交 `threshold`（`:121`）；若原阈值禁用导致 `item.threshold=null`，开启时 `threshold` 初值为空，用户必须手动填一个数才能提交（`:123,128-129`） |
| 库存·新增物资抽屉 | 「新增物资」/「新增并入库」（首次入库数量） | `stock/create-drawer.tsx:77-122`（读 schema 与 `unsupported` 判定）、`:126-198`（提交 `createInventory` :174）；`stock/stock-drawers.ts:79-92`（能力关闭直接 return）；`api.ts:271-272` | GET `/api/materials/schema`；POST `/api/materials/inventory`（JSON 含 `idempotencyKey`） | `management-api.js:40` → `production-workflow.js:174-206`（`createInventory`） | `inventoryLifecycle.create` 取决于 `平台物资登记表` schema 就绪（`production-workflow.js:130,143,177`）；9 个白名单字段（`:175`）；名称/单位/位置按 schema 类型与选项校验（`:178-182,185`）；`initialQuantity`/`threshold` 非负整数、`thresholdEnabled` 布尔（`:183-184`）；元数据必须存在 number 型 `初始数量`/`现有数量` 列与 text 型配置表 `资产编码`（`:186-188`）；先建 `现有数量:0` 行，再调 `updateInventory` 写预警，再写 `asset` 状态文档，若 `initial>0` 再调 `transaction` 登记一笔「新物资首次入库」流水（`:194-204`） | 首次入库不是直接改 `初始数量` 就算库存，而是靠 `现有数量(0) + 首条入库流水` 推导（`:194,203`），与后续台账一致；若中途失败，同幂等键重试从 `create:`/`asset:`/`create-inbound:` 分段恢复，但若配置表列不合规在建行前已 503/409 拦截；前端 `MaterialsSchema.creation` 类型声明里的 `assetCode`/`stockInitialization`（`api.ts:57-58`）后端并未下发，好在组件未读 |
| 库存·停用/恢复抽屉 | 「确认停用」/「确认恢复」（填原因） | `stock/availability-drawer.tsx:56-96`（`updateAvailability` :75）；`api.ts:279-280` | PATCH `/api/materials/inventory/:id/availability`（JSON `{availability,reason,idempotencyKey}`） | `management-api.js:45` → `production-workflow.js:207-227`（`changeAvailability`） | `availability ∈ {active, disabled}`（`:209`）；`reason` 1..2000 字（`:210` `text`）；幂等键历史查重（`:212-216`）；新状态不能与当前相同（`:221`）；停用时调 `beforeStockWrite` 查未完成凭证（`:222`）且不能有 `异常说明` 含 `"state":"pending"` 的流水（`:223`）；历史追加到 `平台物资登记表` 的 `asset` 文档 `availabilityHistory` | 前端把原因限制为 1..1000 字（`availability-drawer.tsx:59`）比后端 2000 更严；停用只禁止后续入/出库与公众端目录展示，**不清零库存、不取消已借出单**，原借出归还、盘点、报损仍允许 |
| 库存·扫码抽屉内部 | 定位成功后点「入库」「出库」 | `stock/scan-drawer.tsx:90-98,154-171`（先 `close()` 再 `openTransactionDrawer`） | 无新 API（复用已查到的 `item`） | — | 停用物资入/出按钮 disabled（`:158,167`） | 点「入库/出库」打开的 `TransactionDrawer` 内部 `onDone` 是外层传入的 `reload`（`materials.tsx:102` 传的是概览 `reload`）；抽屉草稿守卫只把 `located` 编码放进 `readExtraState`（`:48`），实际 `code` 是 input 可由 fieldSnapshot 捕获 |
| 出入库流水 tab | 填 8 个筛选后「查询流水」（含 Enter 提交表单） | `flows/flows-region.tsx:134-157`（`runQuery`）、`:231-303`（表单）；`flows/query.ts:64-95`；`api.ts:244-250` | GET `/api/materials/flows?page=&pageSize=&q=&assetCode=&operation=&operator=&from=&to=&errorOnly=`（空值不发） | `management-api.js:29` → `service.js:262-300`（`listFlows`） | 服务端过滤：`page ≥ 1`、`pageSize ≤ 200`（`:266-268`）；`from`/`to` 必须 `YYYY-MM-DD` 且 `from ≤ to`（`:269-270`）；`errorOnly` 接受 `'1'`/`'true'` 时筛 `loss>0 \|\| operation==='报损' \|\| syncPending`（`:293`）；`q` 在物资/资产码/申请ID/操作人/清洗后备注/去向/核查说明中模糊匹配（`:294`）；默认排除已归档流水（`:264-265`） | 前端显式传 `pageSize=25`（默认，`query.ts:28`），不依赖后端默认 20；`from > to` 前端拦下不发请求（`flows-region.tsx:138-142`）；`errorOnly` UI 值是 `'true'`（`query.ts:51`）；过滤「待同步」只认 annotation 同步标记，管不到 `material-receipts.sqlite` 里的未完成凭证（两套恢复体系） |
| 出入库流水 tab | 「清空条件」「上一页」「下一页」「导出当前页 CSV」 | `flows-region.tsx:115-119`（越界回退）、`:159-171`（清空/翻页）、`:173-176`（导出）、`:305,309-317,346-363`；`flows/csv.ts:11-20`（`flowsCsv` 防公式注入 `materials-model.js:36-41`） | 翻页/查询发 GET `/api/materials/flows?...`；导出不发 API（本地 Blob 下载） | `service.js:262-300` | 分页只切服务端 `page` 参数；导出仅导出当前已加载页的 `data.flows` | 文件名固定 `物资流水-当前页${page}.csv`（`csv.ts:16`），不包含未读页；React 不支持原生 `includeArchived` 筛选（见下行） |
| 出入库流水·行核查 | 点击流水行 → 「保存核查说明」/「重试申请状态同步」 | `flows-region.tsx:340,378-388`；`flows/flow-review-drawer.tsx:75-107`（`save`）、`:109-146`（`retry`）、`:167-175,198-209`（按钮）；`api.ts:282-286` | 保存：PATCH `/api/materials/flows/:id/review`（JSON `{note}`）；重试：POST `/api/materials/flows/:id/retry-sync`（JSON `{}`） | `management-api.js:47-48` → `core.reviewFlow`（`service.js:387-398`）/ `core.retrySync`（`service.js:379-386` → `synchronize` :216-233） | 两接口均 `materials` scope + `canReview` + CSRF。`reviewFlow`：`note` 1..2000 字且不含标记（`userNote`），已归档流水 409（`:391`），只把 `resolution:{note,operator,date}` 写进 annotation JSON，**不改数量/借还状态**（`:393-396`）。`retrySync`：流水必须有合法 `annotation.sync`（`applicationId/assetCode/operation/patch` 匹配），把 `sync.patch` 写回申请单，再把 `sync.state` 改 `'synced'`，**不再追加库存流水**（`:222-231`） | 生产 `performMaterialApplication` 不写 `sync` annotation，所以正常新流水不会显示「状态待同步」；只有历史 `sync.state==='pending'` 才能重试成功。`legacyPending`（`异常说明` 以「申请状态同步失败」开头，`service.js:35,39`）会被前端判为 `syncPending=true` 显示重试按钮，但后端 `:222` 对 `legacyPending` 必抛 409 → **死按钮必败**（§5 B14） |
| 出入库流水·归档（仅原生有入口） | 流水 tab「归档清理」抽屉：预览归档范围 → 输口令确认归档；行菜单「恢复归档」 | 原生 `MP:1234` 打开 `openArchiveDrawer`（`public/app/console/materials-archive.js:16-109`）；恢复按钮 `MP:1100-1110`；API 客户端 `public/app/core/api.js:585-587`；**Next `_materials` 无对应 UI 与 API 封装** | GET `/api/materials/archive?before=YYYY-MM-DD`；POST `/api/materials/archive?before=...`（`{confirm,previewToken}`）；POST `/api/materials/archive/restore`（`{flowIds}`） | `management-api.js:33-35` → `lib/materials/archive.js:110-116`（`archivePreview`）、`:166-187`（`archiveFlows`）、`:188-199`（`restoreFlows`） | `materials` scope + `canReview` + CSRF；`before` 为合法日期且不晚于今天（`:94,111`）；软归档只隐藏列表不改库存与结清；先写 `物资流水归档备份表`（`ARC-<sha256>` 备份键）并核验，再批量标记 `归档状态='已归档'`（`:180-182,155-165`）；每批 ≤100 条（`:12,102`），待同步流水跳过（`:98`）；确认口令必须精确等于 `'ARCHIVE-MATERIAL-FLOWS'` 且 `previewToken` 匹配最新快照（`:167-175`）；恢复要求 1..100 个不重复 ID（`:189-190`） | **Next UI 完全缺失归档/恢复入口**（`api.ts` 未封装、`query.ts` 无 `includeArchived`、`flow-review-drawer.tsx` 无恢复按钮）；原生 `MP` 在 `productionManager()`（`:624-625` 要求 `mode==='production'`）时显示；归档前必须 `ensureMaterialArchiveSchema` 就绪（`归档状态` text 列 + 备份表），否则 503 `material_archive_not_ready` |
| 出入库登记 `/intake` | 首屏加载与能力开关判定 | `subroutes/intake.tsx:120-126`（`fetchSchema` + `fetchOverview` 并发）、`:185-193`（`enabled`/`canCreate`/`locked`）；`intake/page.tsx:17-18`（`?applicationId=`） | GET `/api/materials/schema` + GET `/api/materials/overview` | `management-api.js:27`（`schema` → `production-workflow.js:138-146`）；`server.js:6121`（overview） | `enabled` 仅当 `stockMovements.mode==='production' && remoteWrites===true`（或本地预览 `local-only`）才为 true（`intake.tsx:185-190`；后端 `production-workflow.js:143` 生产恒返回 `production, remoteWrites:true`） | 生产 `schema()` 的 `creation.required` 包含 `initialQuantity` 等 8 项（`production-workflow.js:145`），且 `capabilities.stockMovements` 仅在 `schema()` 下发，`overview` 只下发 `capabilities.inventoryLifecycle`（`:130`） |
| 出入库登记 `/intake` | 深链 `?applicationId=<id>` 自动选单 | `intake.tsx:130-131`（初始方向 `out`、类型 `借用备货`）、`:334-346`（`deepLinkRef` 一次性 effect）；`selectApplication` :309-331 | 命中候选后内部调 `locate` → GET `/api/materials/scan?code=...` | `management-api.js:28` → `production-workflow.js:147-152` → `service.js:249-260` | 只在 `candidates`（`movementCandidates(applications,'借用备货')`，即 `canCheckout` 为真的申请）里找得到才选中（`:337`） | 若该单不可出库（已出库/未审批/已归还）只提示「该借用记录不存在或已不处于待出库状态」（`:341`）；由于 `canCheckout` 不查 `requestedAssetCode`/`needsVerification`，无 link 的申请可能被选上然后卡在提交 409 |
| 出入库登记 `/intake` | 切换「登记方向」（入库/出库）或「类型」（借用归还、采购、捐赠、调拨、其他；借用备货显示为借用出库、领用、消耗） | `intake.tsx:536-555`（`onDirectionChange`/`onReasonChange` → `resetSelection`）；`intake-model.ts:30-44` | 不发 API（本地重置表单、清空幂等键 `item/idemKey`） | — | 重置逻辑清空定位物资、`item`、`idemKey`、照片、说明和错误，但 `onReasonChange` 同时 `setApplicationId('')`（经 `resetSelection` :222-226） | 无 `applicationId` 直达 `/intake` 时初始方向是 `in` 且默认原因取 `reasonValues('in')[0]` = **`借用归还`**（`intake.tsx:130-131` + `intake-model.ts:32`），页面临初开就是「入库 + 借用归还」，而生产借用归还候选因 B1 恒为 0，用户第一眼看到的是「暂无可登记归还的借出记录」，容易误以为入库功能坏了 |
| 出入库登记 `/intake` | 选择「借用记录」下拉 | `intake.tsx:581-587,309-331`（`selectApplication`） | 选中后若推导出 `nextCode` 自动调 `locate` → GET `/api/materials/scan?code=...` | 同上（`service.js:249-260`） | 候选只含 `movementApplications` 过滤后的项；`nextCode = matched.assetCode \|\| matched.requestedAssetCode \|\| matchedCode`（`:315`） | 借用出库时 `assetCode` 生产为 undefined，落到 `requestedAssetCode`（来自 `可借用物资` link，`server.js:3137`）；无 link 时显示提示要求手输编号；定位阶段 `locate` 会再校验所选物资与申请兼容（`intake.tsx:266-268`） |
| 出入库登记 `/intake` | 手动输入/扫码编号（防抖或回车/点「定位物资」） | `intake.tsx:251-292`（`locate`）、`:294-299`（250ms 防抖）、`:557-567`（`onCodeInput` 仅当 `inventory.some(entry.code===trimmed)` 时设 `autoCode`）、`:656-677`（表单 submit 与按钮） | GET `/api/materials/scan?code=<trim>` | `management-api.js:28` → `production-workflow.js:147-152`（含停用状态合并）→ `service.js:249-260` | 定位成功后生成新幂等键 `crypto.randomUUID()`（`intake.tsx:270`）；检查 `inventoryOperationAllowed`（停用只允许归还操作，`:262-263`）与 `movementApplications` 一致性（`:266`）；停用物资提示「该物资已停用，仍可处理原借用归还」（`:263`） | 与扫码抽屉不同，这里**不限制 `NJU-RC-` 前缀**，支持旧编码/行 ID；自动防抖只在输入恰好等于目录中某 `item.code` 时触发（`:564`），手输旧编码需回车或点按钮；每次定位成功都重置 `loss='0'`、`reference=''`（`:275-276`） |
| 出入库登记 `/intake` | 备用「按名称选择物资」下拉 | `intake.tsx:569-579`（`onAssetChange`）、`:679-695`（`<details hidden={assetHidden}>`） | 选择即调 `locate(value)` → GET `/api/materials/scan?code=...` | 同上 | `assetOptions` 已按当前方向过滤停用项（`intake-model.ts:73-84`） | `assetHidden = loanVisible ? !selected \|\| Boolean(selected.assetCode \|\| selected.requestedAssetCode) : false`（`intake.tsx:195`）：选了带 link 的借用申请后该下拉被隐藏，只能扫码/手输框改编号，且改成非申请 link 资产会被一致性校验拦截 |
| 出入库登记 `/intake` | 右栏「确认登记」——采购/捐赠/调拨/其他入库、领用/消耗出库（不关联申请） | `intake.tsx:349-480`（校验 :352-386，confirm :399-406，FormData :408-417，`movement(form)` :418，重读 overview :428，回执 :435-446）；`api.ts:275-276` | POST `/api/materials/movements`（FormData：`direction,reason,assetCode,quantity,lossQuantity,reference,idempotencyKey,applicationId=''`；无 photo） | `management-api.js:36-39` → `local-movements.js:7-26`（`createLocalMovements`）→ `production-workflow.js:153-173`（`transaction`）→ `service.js:359-369`（`planTransaction`） | `local-movements` 白名单 8 字段（`:9-10`）；`reason` 必须在 `reasons[direction]` 内（`:3,11`）；`reference` trim 后 1..500 字且不含标记（`:13-14`）；非归还数量正整数且 `loss=0`（`:17`）；非借还单要求 `applicationId` 为空（`:24`）；随后走 `workflow.transaction`（`入库`/`出库`），独立出库 `destination=reference` 非空；`idempotencyKey` 不能为空（`local-movements` `:12` 与 `text` ≤128） | FormData 所有文本字段到后端都是 string：`integer` 接受数字字符串（`service.js:20-25`）；若因超时失败重试沿用 `idemKey`（不重新 `locate` 就不换键），但同 `reconcile` 日期格式坑（§5 B6）；若用户改任何字段**不会**自动换幂等键（`idemKey` 只在 `locate` 时生成）——不过 `store.once` fingerprint 不同会 409 提示「操作标识已用于不同内容」（`workflow-store.js:28`），必须重新定位物资才能继续 |
| 出入库登记 `/intake` | 「确认登记」——借用出库（`借用备货`） | `intake.tsx:370-373,378-391,408-418`；`quantityReadOnly`（`:197` 有 `requestedAssetCode` 时只读数量）；`PhotoField`（`:792-806`） | POST `/api/materials/movements`（FormData 同上 + `applicationId=<id>` + `photo` 文件） | `local-movements.js:16,20-22`（`borrowing` → `applicationAction(id,'checkout',values,photo)`）→ `management-api.js:39` 注入的 `ctx.performApplication` = `server.js:483-643`（`performMaterialApplication`） | 走与 `/checkout` 完全相同的 `performMaterialApplication` 校验（照片必填、link 资产与件数一致、审批通过、未借出等） | **`reference` 被拼成 `note`（`借用备货：<reference>`），而 `values` 没带 `destination`**（`local-movements.js:18-19`）→ 流水 `流转去向` 落回默认的 `姓名 · 借用用途`（`server.js:567-569`），管理员填写的备货位置只进备注（§5 B10）；前端 `intake.tsx:370` 只在有 `requestedAssetCode` 时卡数量一致，后端则**无条件**卡 `quantity === 借用件数`（`public-portal.js:28-30`） |
| 出入库登记 `/intake` | 「确认登记」——借用归还（`借用归还`） | `intake.tsx:169-174`（候选与不可用列表）、`:352-363,374-377`（前端允许 `count=0`、只禁全 0）、`:792`（归还隐藏照片） | POST `/api/materials/movements`（`direction:'in', reason:'借用归还', lossQuantity>0 或 quantity>0`） | `local-movements.js:16-17,20-22`（`returning` → `'return'`）→ `performMaterialApplication`（`server.js:483`） | 生产 `/movements` 归还也走 `materialOperationIdentity`：`quantity` 必须 >0 且 `lossQuantity <= quantity`（`operation.js:38-47`） | **双重不可达**：① overview 缺字段导致 `movementApplications(...,'借用归还')` 候选恒空（§5 B1），下拉全是 disabled「需核查物资…」；② 即便直接 POST API，`quantity=0` 全损或 `loss>quantity` 也被 400 拒绝（§5 B3）。原生 `MI:180-207` 与 React 逻辑一致，同样中招 |
| 出入库登记 `/intake` | 「新增物资并入库」按钮（左栏，仅入库非归还且 `canCreate`） | `intake.tsx:192,196,501-533`（`openInventoryCreateDrawer({capabilities, inbound:true, onDone})`）；`stock/create-drawer.tsx` | 同「新增物资抽屉」（`schema` + `POST /api/materials/inventory`） | 同上（`production-workflow.js:174-206`） | 首次入库数量 `inbound=true` 时必须正整数（`create-drawer.tsx:95,123,140-141`） | 抽屉自己渲染在页尾的 `<StockDrawerHost/>`（`intake.tsx:831`）内（不在 root OverlayHost 之外丢失 provider）；成功后 `intake.tsx:509-528` 重读 overview 并把回执放到右侧 `target`；若重读失败显示「新物资已入库，但目录刷新失败…勿重复登记」 |
| 出入库登记 `/intake` | 页头「核对用户归还」「刷新记录」 | `intake.tsx:597-602`（`ButtonLink` → `/console/materials/returns`；`refresh` :483-499） | 跳转无 API；刷新调 GET `/api/materials/overview` | `server.js:6121` | 刷新时 `locked = busy \|\| !enabled`，刷新失败保留旧 snapshot 并在左栏 `status` 显示错误（`intake.tsx:492-494`） | 页头**没有**回 `/console/materials` 的按钮（只能靠 rail 点「物资管理」），也**没有**去 `/console/materials/inbound`（入库申请核对）的入口 |
| 归还核对 `/returns` | 列表加载、状态筛选（默认 `pending`）、「刷新归还」 | `subroutes/review-queue.tsx:38-48`（`registrationReady === false` 时整面板替换为提示）、`:56-69`（`Field` + `ReloadAction`）、`:125-131`（`AsyncRegion`）；`review-config.ts:50-53`（`load: returns`）；`api.ts:289` | GET `/api/materials/returns`（`localPreview` 时 `${managementRoot()}/returns`） | `management-api.js:30` → `production-workflow.js:240,47-51`（`list(actor, true)`，kind 固定 `'return'`）→ `workflow-store.js:52-68`（`entries`） | `manager(actor)`（`canReview`）；数据存于 SeaTable **`平台物资登记表`**（列：`登记ID/登记类型/版本/内容/摘要`，`workflow-store.js:6-7`），要求 schema 恰好 1 张匹配表且每行列类型正确（`materialWorkflowReady` :13-16）；若表未就绪，`records(kind,false)` 返回 `ready:false, records:[]`（`production-workflow.js:22-25`）→ 响应 `{registrationReady:false, records:[]}` | 若 `平台物资登记表` schema 未就绪，页面显示「该项登记尚未开放，请联系物资负责人完成配置」（`review-queue.tsx:46-48`），**不显示空列表**；若表就绪但某一行 `摘要` sha256 或 `版本` 对不上，`entries` 直接抛 503 `materials_record_conflict` 导致整页报错（`workflow-store.js:60-64`） |
| 归还核对 `/returns` | 行按钮「核对归还」（非 pending 为「查看记录」）→ 抽屉展示照片/明细 | `review-queue.tsx:86-88,96-107`；`review-drawer.tsx:41,160-199`；`review-config.ts:61,68-78` | 列表已含全部字段，点开不发请求；照片 `<img src={record.photoUrl}>` → GET `/api/public/materials/returns/:id/photo` | 照片：`public-api.js:5-15` → `production-workflow.photo`（`production-workflow.js:81-87`） | 照片接口在公众端路由挂载（`server.js:4512`），GET 只要求 `requirePortalSession`（任意登录会话），随后 `photo()` 内部判 `record.owner === actor.id \|\| actor.canReview === true`（`production-workflow.js:83`）；管理员 `canReview=true` 可读；返回前校验图片 sha256（`:85`） | 记录若由门户提交带照片则有 `photoUrl`（`production-workflow.js:77`）；无照片时显示提示文案；列表中 `record.syncPending` 徽标（`review-queue.tsx:80`）在生产恒不出现（后端不写 `syncPending`） |
| 归还核对 `/returns` | 「核对通过并入账」（勾选实物核对 + 可选核对说明 → 弹二次确认） | `review-drawer.tsx:66-129`（`decide('approve')`：勾选检查 :71-74，`confirmAction` :82-104，`config.submit` :109-114）；`review-config.ts:53,80`（`reviewReturn`）；`api.ts:292-293` | POST `/api/materials/returns/:id/review`（JSON `{action:'approve', revision, physicalChecked, note}`） | `management-api.js:42-43` → `production-workflow.js:88-113`（`review`，kind=`'return'`）→ 内部调 `performApplication`（`production-workflow.js:103` = `server.js:483` `performMaterialApplication`） | `fields` 严格只允许 `action,revision,physicalChecked,note`（`:89`）；`action` 限 approve/reject（`:92`）；`note` ≤500 字（approve 可空，reject 必填，`:93`）；`record.status==='pending'` 且 `record.revision===body.revision`（`:94`，乐观锁）；**`physicalChecked===true`**（`:97`）；固定幂等键 `key='material-review:'+sha256(id)`（`:102`，长度 80 ≤128）；归还数量 = 用户登记 `record.quantity`，**`lossQuantity` 硬编码 `0`**，调用照片参数传 **`null`**（`:103-105`）；成功后才写 `status:'approved'`、`revision+1`、`reviewer`、`reviewNote`、`flowId`（`:108-111`）；成功后 `management-api.js:51-52` 再记一次 `materials.returns` 审计 | ① 前置 `processing` 保存与失败僵尸锁死（详见 §5 B4）；② **不能改归还件数、不能录损耗**，短少/破损只能整条退回让用户重新登记（`lossQuantity:0`）；③ 用户照片只留在核对记录里，不追加到申请单 `物资归还照片`（photo 传 null）；④ 任何一次失败都会把 `record.processing=true` 持久化，之后退回被前后端双禁、非原审核人必 409、改 note 必 409；⑤ 前端「重试归还状态同步」文案分支依赖 `record.syncPending`，生产永不触发 |
| 归还核对 `/returns` | 「退回登记」（填写退回原因 → 确认）与抽屉关闭 | `review-drawer.tsx:64`（`rejectDisabled = Boolean(record.flowId \|\| record.processing)`）、`:75-79`、`:82-89`（确认弹窗「退回后用户会看到这条理由」）、`:146-152`（按钮）；`dismissible={false}`（`:138`） | POST `/api/materials/returns/:id/review`（`action:'reject'`） | `production-workflow.js:89-95,110-112` | `note` 必填（`:93` `text(..., false)`，1..500 字）；`status==='pending'` 且 `revision` 匹配；`record.processing` 为真时因 `body.action !== 'approve'` 在 `:95` 直接 409 | `dismissible={false}` 只禁点遮罩/Esc 关闭，右上关闭与「取消」仍走 `onOpenChange`/`close()`（组件 footer 没放取消按钮，只有底部 X 关闭——`review-drawer.tsx:143-156` footer 在 pending 时仅渲染退回/通过两个按钮加 spacer，用户关抽屉只能靠抽屉头部自带关闭控件）；成功退回后公众端用户可重新提交新的归还登记 |
| 归还核对 `/returns` | 页头「返回出入库登记」 | `review-queue.tsx:115-123`（`ButtonLink href={config.head.actionHref}`）；`review-config.ts:86-92`（`actionHref:'/console/materials/intake'`） | 无 API（Next 客户端路由跳转，因 `/console/materials/intake` 在 `CONSOLE_MIGRATED_ROUTES`） | — | — | 与原生 `MR:59` 一致；rail 在本页高亮的是「物资管理」，点击 rail「物资管理」会离开到总台账而非返回登记页，两套「返回」指向不同页面 |
| 入库申请核对 `/inbound` | 列表加载、状态筛选、「刷新登记」 | `review-queue.tsx:39-68,125-131`；`review-config.ts:96-99`（`load: inbound`）；`api.ts:296` | GET `/api/materials/inbound` | `management-api.js:31` → `workflow.inbound.list`（`production-workflow.js:240`）→ `list(actor,true,'inbound')`（`:47-51`） | 同 returns，但过滤 `entry.document.kind === 'inbound'`；未就绪同样 `registrationReady:false` → 「该项登记尚未开放」（`:26` 复用组件 `:46-48`） | **生产已没有新建 `inbound` 登记的用户/管理端提交入口**（`production-workflow` 只暴露 `inbound.list` 与 `inbound.review`，没有 inbound `submit`）；页面文案明确是「处理此前保留的入库待核对记录」（`review-config.ts:106,132`）。因此正常生产此页通常为空，且全站无链接可达本页（孤儿 URL） |
| 入库申请核对 `/inbound` | 「核对通过并入库」（勾选实物核对）/「拒绝登记」（填原因） | `review-drawer.tsx:64-129,146-155`（两页共用组件，React 对 inbound 也加了 `rejectDisabled` 守卫，注释 `review-config.ts:95`）；`review-config.ts:99,108,127` | POST `/api/materials/inbound/:id/review`（JSON `{action,revision,physicalChecked,note}`） | `management-api.js:43` → `production-workflow.js:88-113`（`review`，kind=`'inbound'`）→ approve 走 `transaction(actor, {assetCode, operation:'入库', quantity, note, idempotencyKey:key})`（`:106-107`） | 通过需 `physicalChecked===true`、`revision` 匹配；入库幂等键同样为 `material-review:<sha256(id)>`；走 `production-workflow.transaction` → `planTransaction`（`operation:'入库'`，`destination` 可不填），流水备注为 `${record.code} · ${record.source} · ${record.location} · ${record.note} · 核对：${note}`（`:107`） | 原生 inbound 的「拒绝登记」**没有** `flowId/processing` disabled（原生 `MB:36` 不设 disabled），React 补齐了 `rejectDisabled`（`review-drawer.tsx:64`），但后端 `review:95` 同样禁退回 `processing` 记录；若入库时该资产**已停用**，`assertActive('入库')` 抛 409 `material_disabled`（`production-workflow.js:117`）→ 记录卡进 `processing:true` 死局；若走 `transaction` 又遇 `reconcile` 日期坑（§5 B6），同样永久卡死 |
| 入库申请核对 `/inbound` | 页头「扫码出入库」 | `review-queue.tsx:120`；`review-config.ts:129-135`（`actionLabel:'扫码出入库'`, `actionHref:'/console/materials/intake'`） | 无 API | — | 跳转 `/console/materials/intake`（已迁移走客户端路由） | 原生 `MB:56` 相同；若用户点它进去做普通采购入库，会直接登记库存流水而**不经过**本核对队列，本页只消化历史 pending 记录 |
| 场地借用 `/console/materials/rooms`（Next 实际渲染） | 页面加载与展示（**无任何按钮，只有空态**） | `web/app/(console)/console/materials/rooms/page.tsx:20-35`（`ConsoleGate` :22，`ConsoleMeta` :23，`PageHead` :25，`EmptyState` :27-30） | **无**（不发任何 API） | — | 仅前端 `ConsoleGate scope:'materials'`；服务端没有任何请求发出 | **与原生 `MRooms` 完全断裂**：`page.tsx:13-16` 注释声称原生 `materials-rooms.js:6-11` 不发请求、是纯占位——这是**过时错误注释**，当前 `MRooms`（328 行）早已实现完整工作台（只有未就绪/无权限/`localPreview` 时才 fallback 到 `placeholder()`，见下）。只要 nginx 把 `/console/materials/rooms` 指给 Next，管理员就永远看不到场地管理界面 |
| 场地借用（原生 `/console/materials/rooms`） | 加载工作台（场地清单 + 申请审批 + 占用日历） | 原生 `MRooms:28-48`（`roomsRegion` `load` 调 `consoleApi.venues.workspace` :33；404/`venue_not_ready` 返回 `null` 显示 `placeholder()` :35,43,23-26；`:325` `localPreview` 或无权限直接显示 placeholder）；`consoleApi.venues` 定义于 `public/app/core/api.js:590-603` | GET `/api/venues?view=workspace` | `venue-api.js:21-37`（`venueManagementRoutes`：`view==='workspace'` → `service.workspace()` :35）→ `lib/materials/venue-service.js:257-264`（`workspace`）、`:149-176`（`ready`/`list`/`bundle`） | `scope:'materials'` + `actor.canReview`（`venue-api.js:25-28`）；`ready()` 校验 `场地表` 与 `场地借用申请表` 列类型与 `venue-schema.js` 完全一致（`venue-service.js:155` `planVenueSchema`），未建好表返回 503 `code='venue_not_ready'`；返回 `{ok, integration, rooms, applications}`，`integration.status='pending'`（「指间管理」未对接，`venue-service.js:13`） | 原生在 503 `venue_not_ready` 时**不报错而是静默显示「活动室预约功能建设中」**（`MRooms:35,43`），管理员分不清「没初始化表结构」和「功能未开放」；若需初始化表结构需 Owner 执行带确认口令 `'ADD-VENUE'` 的 `ensureVenueSchema`（`lib/materials/venue-schema.js:60-67`） |
| 场地借用（原生） | 「新增场地」/ 点击场地行编辑 →「创建场地」/「保存场地」 | 原生 `MRooms:54-70`（表格列与行点击）、`:116-191`（`openRoomDrawer`/`submit`：校验名称非空 :158、`openTime`/`closeTime` 同时填且 open<close :159-161、容量非负整数 :162；新建时带稳定 `requestId` :172-176；调用 :178-180） | 新建：POST `/api/venues/rooms`；编辑：PATCH `/api/venues/rooms/:id` | `venue-api.js:38-43` → `venue-service.js:388-404`（`createRoom`）、`:405-416`（`updateRoom`）、`:369-387`（`roomPatch`） | `fields` 白名单（新建可带 `requestId`，编辑只允许 6 个资料字段 + `status`，`:389,406`）；名称 1..120 字必填、地点 ≤200、备注 ≤500、容量非负整数、可借窗口同填或同空且 `HH:mm` 且 `open<close`（`:32-59,369-381`）；`status` 仅 `启用`/`停用`（`:382-385`）；新建默认 `状态='启用'`（`:401`）；写后 `readRow` 回读逐字段确认，不一致报 502 `venue_write_unconfirmed`（`:242-249`）；创建用 `创建回执` + `receipts.onceForVenue` 防重（`:197-240,391-399`） | 原生编辑抽屉里 `statusField` 非空时总是传 `status`（`MRooms:169`）；改时间窗口或停用场地时后端 `roomPatch` 会把 `openTime`/`closeTime` 合并旧值再校验（`:376-378`），若原本只有单边时间脏数据会导致保存失败；停用场地**不检查未来已批准预约**（见 §5 B15）；`roomFields` 不含 `status` 传给 `createRoom` 的白名单，新建不能直接指定停用（`:388` `roomPatch` 虽支持 `status` 但 `fields()` 白名单先拒） |
| 场地借用（原生） | 「申请审批」状态筛选（全部/待审批/已通过/已拒绝/已取消）与搜索 | 原生 `MRooms:73-90`（表格）、`:270-290`（`segmented` 筛选、`appStatusFilter` 本地过滤） | 无请求（基于 `workspace` 已返回的 `applications` 本地过滤） | — | 纯前端派生 | 「已通过」按钮筛选值是 `'审批通过'`、「已拒绝」对应 `'审批不通过'`（`MRooms:280-281`）；列表不显示「不通过理由」列，需点行开抽屉看 |
| 场地借用（原生） | 申请抽屉「通过」（确认弹窗后通过） | 原生 `MRooms:220-240`（`actions` 与 `approve`：`current.status==='待审批'` 且 `!current.ended` 才渲染「通过」按钮 :223；`confirmAction` :235-238；调 `review(id,{approve:true})` :239）→ `save` :252-266 | POST `/api/venues/applications/:id/review`（JSON `{approve:true}`） | `venue-api.js:32,44-49` → `venue-service.js:341-358`（`reviewApplication`）→ `changeApplication`（`:323-339`） | 仅 `待审批` 可审（`:346` 否则 409）；`end <= now`（北京时间分钟串）409「借用时段已经结束，无法审批通过」（`:350`）；批准前再次 `checkAvailability(data, roomId, start, end, id)`（`:351`）：场地须启用、符合可借窗口、无重叠占用单（`excludeId` 排除自身）；写 `状态='审批通过'`、`审批人=actorName()`、`审批时间`（`:354`）；按 `'room:'+roomId` 互斥队列执行（`:328-338`）并回读确认 | **冲突校验把其它「待审批」单也算占用**（`isOccupyingVenue` `:24-25`）：若另一张 pending 单时间重叠（理论上提交时就会拦截重叠，除非房间窗口/时间后来被改或旧数据），审批会 409 `venue_conflict`；已开始未结束的申请（`start<now<end`）后端与原生按钮都允许批过（原生 `ended` 按 `end<=now` 判，`venue-service.js:114`） |
| 场地借用（原生） | 申请抽屉「不通过」（输入必填理由） | 原生 `MRooms:224,242-245`（`requestText` 必填、maxLength 200） | POST `/api/venues/applications/:id/review`（JSON `{approve:false, reason}`） | `venue-api.js:44-49` → `venue-service.js:341-357` | `approve` 必须是布尔（`:343`）；`reason` 1..200 字必填（`:344`）；仅 `待审批` 可拒（`:346`）；写 `状态='审批不通过'`、`不通过理由`、`审批人/审批时间` | 原生对 `不通过` 无二次 confirm（`requestText` 弹窗本身就是确认）；结束后未审的 pending 单也可拒绝（无 `end<=now` 限制），可用来清理过期 pending |
| 场地借用（原生） | 申请抽屉「取消申请」（二次确认后取消已批准申请） | 原生 `MRooms:226-228,247-250`（`confirmAction` 描述「取消后该时段释放，可重新申请」） | POST `/api/venues/applications/:id/cancel`（JSON `{}`） | `venue-api.js:32,44-49`（`cancelApplication(id, null, {admin:true})`）→ `venue-service.js:360-366` | 管理员 `admin:true` 跳过本人归属检查（`:362`）；仅当前状态属于 `待审批`/`审批通过`（`isOccupyingVenue`）可取消（`:363` 否则 409）；写 `状态='已取消'`（`:364`） | 原生只在 `status==='审批通过'` 显示「取消申请」（`MRooms:226`），`待审批` 状态前端不给取消按钮（但后端允许对 pending 取消——前端不能撤自己的待审批在管理端，只能拒）；后端不限制已结束时间，**已结束但仍为 `审批通过` 的历史单也能被取消**，且取消 patch 不清空 `审批人`/`审批时间` |
| 场地借用（原生） | 「占用安排」区块展示与刷新、「刷新场地清单」 | 原生 `MRooms:92-114`（`renderCalendar`）、`:277`（`bookings = data.applications.filter(row => row.occupying)` 按 `start` 升序）、`:293-303`（3 个 `reloadAction(roomsRegion)`） | 点击刷新重新 GET `/api/venues?view=workspace`（**不调** `/api/venues/calendar`） | `venue-service.js:257-264`（`workspace`） | 原生 `renderCalendar` 再过滤 `!booking.ended`（`MRooms:93`，`ended` 由后端 `end<=now` 算，`:114`），按 `roomId` 分组展示 `start → end` 与状态 badge | `GET /api/venues/calendar`（`venue-api.js:36` → `venue-service.js:278-289`）和 `GET /api/venues/applications`（`:37`）在管理端 UI **都没被调用**，只是备用 API；顶部提示「第三方『指间管理』尚未对接，占用日历仅在本平台内维护」（`MRooms:101`、`venue-service.js:13`），不校验学校官方教室占用 |
| 容量报表 `/console/materials/capacity`（仅原生） | 「刷新报表」与只读表格展示（表行数、已统计、Top5） | 原生 `public/app/console/pages/materials-capacity.js:15-25`（`consoleApi.materials.capacity()`）、`:36-48`（表格）、`:65`（`reloadAction`）；客户端 `public/app/core/api.js:584` | GET `/api/materials/capacity` | `management-api.js:32` → `core.capacity`（`service.js:161`）→ `lib/materials/archive.js:40-67`（`readMaterialCapacity`） | 固定白名单表（`MATERIAL_TABLES` 四张 + 归档备份表 + 场地两表，共 8 张候选，只统计 metadata 中存在的，`:44-45`）；优先用 SQL `SELECT COUNT(*)`（`:49-58`），失败或不可 query 则标 `readable:false, rows:null` 不逐行拉取；按行数降序取 `top5` | 统计的是物理表行数——**已归档流水仍占 `物资流水表` 行数**（页面 `:52` 有说明）；原生 `MP` 里的「容量报表」按钮只在 `productionManager()` 时显示（`MP:627-628,644`），Next 页面无此入口 |
| 标签打印（仅原生有入口） | 库存台账勾选多行 →「打印标签」 | 原生 `MP:956,968,994-997`（`selectable: canPrint` 与按钮）；`public/app/console/materials-labels.js:16-40`（生成标签 DOM、移到 `.print-labels` 调 `window.print()`） | 每张标签 `<img>` 请求 GET `/api/materials/inventory/:id/qr` | `server.js:6194-6202` | QR 需有效管理会话与 `materials` scope；批量并发限制在 `materials-labels.js:14`（`QR_CONCURRENCY=4`） | **Next `InventoryRegion` 不支持表格多选、也没有「打印标签」按钮**（`inventory-region.tsx:213-276`）；原生若打印样式未加载（`getComputedStyle(container).display !== 'none'`）会提示「打印样式未加载」而不弹打印窗（`materials-labels.js:30-33`） |
| 底层恢复（无 UI 按钮） | 原操作账号手工调恢复接口（只能脚本/curl，无页面按钮） | **前端无调用点**（Next `_materials` 与 `public/app` 均 grep 不到 `/recover`） | POST `/api/materials/operations/:operationKey/recover`（JSON 空/无 body 要求） | `server.js:6133-6192`（`recoveryAction` 分支）→ `executeMaterialRecovery`（`lib/materials/execute-recovery.js:10-78`）→ `planMaterialRecovery`（`lib/materials/recovery.js:21-102`） | 会话 + `materials` scope + CSRF（`:5987-5991`）；凭证不存在 404（`:6139`）；**`stored.identity.payload.actor` 必须等于当前 `session.username`**（`:6147`，严格登录名而非 `actor.id`）；持 `withMaterialLock(assetCode)` 执行；只按已存计划的 `identity`/`flow`/`before`/`after` 恢复，不接受新数量或照片 | README（`lib/materials/README.md:23`）明写「当前尚未提供控制台恢复按钮」。由于 409「存在未完成操作」报错（`server.js:509-518`）与 `apiFailure` payload（`errors.js:158-165`）都不带 `operationKey`，操作员在 UI 上既看不到也调不到这个接口；唯一 UI 内自救手段是**不关闭抽屉用完全相同的参数/照片/note/幂等键重试**（命中同一 receipt 走恢复流程 `server.js:505` 跳过新建直接 `executeMaterialRecovery`） |

---

## 3. 状态机

### 3.1 借用申请 → 审批 → 出库 → 归还 → 核销

#### 3.1.1 底层存储与关键不变量

申请单存在业务 Base 的 **`物资管理`** 表（`materialsTable`，`server.js:2921`；`service.js:7` `MATERIAL_TABLES.applications`）；流水在 **`物资流水表`**；库存基线在 **`工位物资表`**（`inventoryTable = PUBLIC_INVENTORY_TABLE`，`server.js:2922`；`service.js:7`）；预警配置在 **`物资配置表`**。归还/入库登记另存在 **`平台物资登记表`**（kind=`return`/`inbound`/`asset`/`create`，`workflow-store.js:6-7,72`）。

`物资管理` 关键字段：
- `状态`（文本）：典型值 `'待审批'` →（批过）`'开始'` 或（马甲自动通过，`public-portal.js:123`）`'开始'`；出库后 `'借出（物资）'`；结清后 `'已归还'`；拒绝后 `'审批不通过'`。
- `借出审批`（选择/文本）：`'待审核'`/空 → `'审批通过'` 或 `'审批不通过'`。
- `可借用物资`（link 列，指向 `工位物资表`）：公众端正式申请写入并校验恰好 1 个链接（`public-portal.js:107-109,146-155`）；后端出库强制靠它识别资产（**不是**靠文本 `申请资产编码` 或 `借用物资名及数量`）。
- 还账字段：`归还件数`（只累计实物归还数，不含损耗，`application-plan.js:42`）、`归还状态`（`'已全部归还'` 或 `'物品缺失/数量减少'`）、`实际借用日期`、`实际归还日期`、`不通过理由`、`物资出库照片`（数组）、`物资归还照片`（数组）。

#### 3.1.2 状态转移表

| 阶段 / 动作 | 前置条件（代码强制） | 对 `物资管理` 行的写入 | 对 `物资流水表` / 库存的影响 | 入口与代码位置 |
|---|---|---|---|---|
| 门户正式借用申请（人工审批类） | 登录且实名/邮箱核验通过、符合借用资格（`canBorrow` 或会员部门库核验，`public-portal.js:37-53`）；`consent===true`；幂等键 16..100 字符；库存 `remaining >= quantity`；日期 `YYYY-MM-DD` 且 `return >= borrow >= today`；`可借用物资` link 列 schema 正确 | 先 append `{姓名,学号,邮箱,借用用途,借用物资名及数量:"名称 × n 单位",借用件数,拟借用日期,拟归还日期, 状态:'待审批'}`（**不设 `借出审批`**），再 `updateLink` 写 `可借用物资` 并 `getRow` 回读确认 | **不改库存、不写流水**（只做资格与库存余量预检，不预扣） | `POST /api/public/materials/requests`（`public-api.js:32-49`）→ `public-portal.js:69-162`（提交限流 5 次） |
| 门户正式借用申请（马甲自动通过） | 同上，且目录项名称 NFKC trim 后 === `'马甲'`（`lib/materials/borrow-policy.js:2-4`） | `状态:'开始'`、`借出审批:'审批通过'`（**在写 link 之前就 append 了**，`:123,133`） | 同上（不改库存，直接成为待出库） | 同上，`public-portal.js:119-125` |
| 管理端旧接口代建申请（备用） | console `materials` scope + CSRF；姓名/学号/邮箱/用途/物资描述/拟借还日期非空，`returnDate >= borrowDate` | 写 `状态:'待审批'` 等字段；**不写 `可借用物资` link，也不写 `借出审批`** | 不改库存 | `POST /api/materials/applications`（`server.js:6212-6218` → `materialRequestPayload` :4162-4174）→ 产生无 link 单，后续审批后能进待出库但出库 409（§5 B7） |
| 审批通过 | `状态` 含 `'待审批'`（否则 409） | `借出审批:'审批通过'`, `状态:'开始'` | **不扣库存**、不锁库存、不写流水 | `server.js:6219-6233` |
| 审批不通过 | `状态` 含 `'待审批'` 且 `reason.trim()` 非空 | `借出审批:'审批不通过'`, `状态:'审批不通过'`, `不通过理由` | 不改库存；终态（无“撤销拒绝”接口） | `server.js:6219-6233` |
| 借用出库（核销审批 → 借出） | ① 无未完成 receipt（同资产/同申请）；② 资产未停用（`assertActive('出库')`）；③ 同幂等键流水不存在或走同 receipt 恢复；④ 申请存在、资产码存在；⑤ `可借用物资` link 恰好 1 个且等于所选资产、数量严格等于 `借用件数`；⑥ `借出审批==='审批通过'`；⑦ `状态` 不含 `'借出'`；⑧ 有照片且通过 `validateAttendancePhoto` 与 SeaTable 上传 | `状态:'借出（物资）'`、`实际借用日期: today()`、追加 `物资出库照片`（`application-plan.js:14-17,50-56`）；`before` 快照含 `状态/借出审批/借用件数/可借用物资/归还件数` 等 watched 键（`:58-68`） | 追加一条 `操作类型:'出库'`、`数量:q`、`损耗数量:0`、`幂等键:key` 流水；库存 `quantity = 现有数量 + Σdelta` **减少 q**；恢复执行保证流水与申请先后落地且回读匹配（`recovery.js`、`execute-recovery.js`） | `POST /checkout`（`server.js:6234-6238`）或 `POST /movements` reason=`借用备货`（`local-movements.js:20-22`）→ `performMaterialApplication`（`server.js:483-643`） |
| 管理员直接归还（实还+损耗核销） | ① `状态` 含 `'借出'`；② `applicationProgress` `verified`（关联出库流水恰好 1 条、`checkoutQuantity` 为正整数、所有归还流水同资产码、`归还件数 <= 流水实还合计`、`实还+损耗 <= 出库量`）且 `progress.checkoutQuantity === 借用件数`（`application-plan.js:34`）；③ `assetCode === progress.assetCode`；④ `quantity + lossQuantity <= outstandingQuantity`；⑤ **`quantity >= 1` 且 `lossQuantity <= quantity`**（`operation.js:38-47`、`server.js:4150-4152`） | `归还件数 = 累计实还`（不含损耗）；`full = (累计实还 + 累计损耗 >= 借用件数)`：`full` → `状态:'已归还'`、`实际归还日期:today()`，否则保留原 `状态`（`借出（物资）`）；`归还状态 = full && totalLoss===0 ? '已全部归还' : '物品缺失/数量减少'`；有照片则追加 `物资归还照片` | 追加 `操作类型:'归还'`、`数量:quantity`（实物）、`损耗数量:lossQuantity` 流水；**库存只增加 `quantity`**，损耗件数不回库存、只抵减待核销责任 | `POST /return`（`server.js:6234-6238`）→ `performMaterialApplication` + `materialApplicationPlan`（`application-plan.js:18-45`） |
| 门户用户发起归还登记（待核对） | 登录会话 + CSRF（`requirePortalWrite`），限流 20；本人名下 `listLoans` 命中的已核验借出单（`emailVerified` + 6..20 位学号 + 姓名匹配，`production-workflow.js:26-33`）；`quantity` 正整数（`:55` **不允许 0**）且 `<= outstanding`；该申请没有另一笔 `status==='pending'` 的归还登记（`:72` `pendingReturn`）；照片可选但须 ≤8MB、JPG/PNG/WebP 且内容匹配 | 不改 `物资管理` 行；在 `平台物资登记表` 新增 `kind:'return'` 文档：`status:'pending', revision:1`，`code:'RT-'+hash后10位`，存照片到 NJUBOX 并记录 sha256/size | **不改库存、不写流水**（只是预登记） | `POST /api/public/materials/returns`（`public-api.js:6-22`）→ `production-workflow.submit`（`:52-80`） |
| 归还核对·通过并入账 | 管理员 `manager` + CSRF；`record.kind==='return'`、`status==='pending'`、`revision` 匹配、`physicalChecked===true`；若 `record.processing` 已为真，要求仍是原 `processingActor` 且 `note` 与已存 `reviewNote` 逐字相同（`:95`） | 执行 `performMaterialApplication('return')` 的前置校验后、第一次写入前，保留 `processing:true` 与原意见（沿用上面“管理员直接归还”全部校验，但 `quantity=record.quantity, lossQuantity:0, photo=null`，幂等键固定 `material-review:<sha256(id)>`）；成功后回写登记表 `processing:false, status:'approved', revision+1, flowId, reviewer, reviewNote, reviewedAt` | 通过则写一条 `归还` 流水并恢复库存 `record.quantity`、更新申请归还字段；保留状态之后失败时，以同键核对既有流水；只读校验拒绝会保留普通待审核状态 | `POST /api/materials/returns/:id/review` → `production-workflow.review`（`:88-113`） |
| 归还核对·退回 | `status==='pending'`、`revision` 匹配、`note` 非空（1..500）、`!record.processing`（`:95`） | 登记表写 `status:'rejected', processing:false, revision+1, reviewNote...`；原 `物资管理` 行不变 | 不动库存与流水；因 `pendingReturn` 消失，用户可重新提交归还登记 | 同上，`action:'reject'` |
| 已结清核销判定（读取时） | `service.applicationProgress`（`service.js:110-123`）重算流水：`outstandingQuantity = max(0, checkoutQuantity - returnedQuantity - lossQuantity)`；`returnProgress = invalid ? (hasHistory?'unverified':'not-borrowed') : returned+loss >= checkout ? 'completed' : returned+loss > 0 ? 'partial' : 'not-returned'` | `service.applicationSummary` 的 `returned` = `verified ? outstanding===0 : 按日期/文本兜底`（`:126`） | 核销只看流水账与字段一致性；若同一申请出现 2 条出库流水（`checkouts.length !== 1`）或多资产归还流水，`verified=false` 永久无法通过归还校验 | `lib/materials/service.js:110-131`（**注意：生产 overview 不走这段，见 B1**） |

> **审批后库存扣减问题的直接结论**：
> - **审批通过本身不扣库存**（只改 `借出审批` 和 `状态`）；库存在**出库流水落库时**按流水差额扣减（`quantity = baselineQuantity('现有数量') + Σ operationDelta`）。
> - **正常 UI 下不会重复扣**：HTTP 层全局写锁串行化（`server.js:5758`）+ `withMaterialLock(assetCode)` 进程内按资产互斥（`server.js:4028`）+ SQLite 凭证表 `material-receipts.sqlite` 固化计划与阶段（`receipt-store.js`）+ `物资流水表.幂等键` 唯一键查重（`recovery.js:59-65` 发现同键多条流水立即 409 停止自动恢复）+ 同幂等键参数指纹绑定（`operation.js:76-95`）。同键重试或恢复都先按流水是否已存在、申请是否已达 `after` 快照来跳过已完成的步骤。
> - **真正会“重复扣/加库存”的现实路径**是 §5 **B6**：非申请单的 `workflow.transaction`（`/api/materials/transactions` 或 inbound 核对入库）在 ack 丢失后 `reconcile` 因 `操作时间` 字符串格式比较失败而报 503/409，用户关掉抽屉换新生成的 `idempotencyKey` 重提 → 新键查不到旧流水 → 再写一条同量流水。
> - **“审批后出不了库/库存不扣”的现实路径**：审批接口不查 link（B7/B8），审批通过后到出库才报 `material_application_asset_mismatch` 或库存不足；或出库已成功但状态未同步假象（B5 超时中断后 receipt 未完成，`recover` 未暴露 UI）。

#### 3.1.3 借用主状态机 Mermaid

```mermaid
stateDiagram-v2
    [*] --> 待审批: 门户提交人工类申请\n(写可借用物资 link)
    [*] --> 审批通过待出库: 马甲自动通过\n(状态=开始, 借出审批=审批通过)
    待审批 --> 审批通过待出库: 管理员 approve\n(借出审批=审批通过, 状态=开始\n不扣库存, 不查 link/余量)
    待审批 --> 审批不通过: 管理员 reject\n(理由必填, 终态)
    审批通过待出库 --> 借出中: checkout / 借用备货\n(照片+link资产+件数一致\n追加出库流水, 库存-q)
    借出中 --> 借出中: 部分归还\n(实还+损耗 < 借用件数\n库存只+实还, 归还件数累加实还)
    借出中 --> 已归还结清: 全部核销\n(累计实还+累计损耗 >= 借用件数\n状态=已归还, 记实际归还日期\n归还状态区分全部归还/物品缺失)
    审批不通过 --> [*]
    已归还结清 --> [*]

    note right of 审批通过待出库
        隐藏子状态: 可借用物资 link 缺失/多值时
        前端标记待核验，禁直接出库,
        提交被 assertMaterialRequestAsset 409 拦截
    end note
    note right of 借出中
        归还核销受 operation.js 约束:
        quantity + lossQuantity > 0
        纯损耗/损耗>实还被 400 拒绝
        若出现2条出库流水则 verified=false 死锁
    end note
```

#### 3.1.4 归还登记（`平台物资登记表`）子状态机与卡点

| 当前状态 | 用户/管理员可见表现 | 可执行转移 | 卡点风险 |
|---|---|---|---|
| `status='pending', processing=false`（初始，`revision=1`） | 列表「待核对」；抽屉可勾实物、填说明；退回按钮可用 | → `approve`（需勾选）或 `reject`（需说明） | 用户在同一借用单有 pending 登记期间无法提交第二张归还登记（`production-workflow.js:72`） |
| `status='pending', processing=true`（点击 approve 后先落库的中间态） | 仍在核对队列；两壳预填原审核意见，禁止修改说明或退回 | 仅原审核人用固定业务键继续核对，相同流水不重复入账 | 原审核人无法操作或凭证始终不匹配时需受控恢复；详见复核台账 |
| `status='approved'` | 列表「已归还入账」；抽屉无操作按钮（`footer` 仅 pending 渲染） | 终态（重试靠同 `key` 命中幂等，不会重复加库存） | `record.syncPending` 从不设置 → 原生/React 设计的「重试归还状态同步」态在生产不会出现 |
| `status='rejected'` | 列表「已退回」；详情显示 `reviewNote` | 终态；用户可重新提交新登记（新 `idempotencyKey`） | — |

```mermaid
stateDiagram-v2
    [*] --> Pending: 用户提交归还登记\n(status=pending, processing=false)
    Pending --> Processing: 只读校验通过后保留核对状态与原意见
    Pending --> Rejected: 管理员 reject\n(理由非空且 !processing)
    Processing --> Approved: performApplication 归还成功\n(固定 key 不重复加库存)\n(写 status=approved, processing=false)
    Processing --> Processing: 抛错中断\n(processing=true 残留)\n拒绝 reject / 换人或改 note
    Rejected --> [*]: 用户可另起新幂等键重报
    Approved --> [*]
```

### 3.2 库存增减、凭证恢复与停用状态

#### 3.2.1 库存数量计算与操作约束表

库存**没有一个权威累加列被业务代码直接增减**：`工位物资表.现有数量` 是基线（创建新物资时写 `0`，`production-workflow.js:194`），实时库存由流水推导：

```
当前数量 quantity(item) = toFiniteNumber(row['现有数量']) + Σ over flows(assetCode) operationDelta(操作类型, 数量)
operationDelta:
  +q : '入库'、'归还'、'盘点增加'        （归还只加 quantity 实物，不加 损耗数量）
  -q : '出库'、'报损'、'盘点减少'
   0 : 其它（如系统提醒流水 '逾期提醒'，server.js:4132 写数量 0）
```

- 两套 `inventorySummaries` 实现细节差异：
  - `service.js:53-90`（用于 `core` 的 `bundle`、含 `scan`）：逐流水累加 `stats` 与 `delta`，`thresholdEnabled = !flagOff(阈值启用)`，`threshold` 支持配置为 `0`，不压上限到 `initial`。
  - `server.js:4072-4082,3106-3129`（用于 `performMaterialApplication` 内 `materialBundle` 与 `getMaterialsOverview`）：`quantity = baselineQuantity + __ledgerDelta` 与上面一致，所以**可用库存数量口径一致**；但 `server.js` 版 `threshold` 公式不同（`0` 被当未配置、上限压到 `initial`、漏发 `thresholdEnabled`，且 `untrackedDifference` 与 `service.js` 公式不同：`server.js:3120` 多减了 `max(0, outbound-returned)`，`service.js:87` 是 `max(0, abs(initial-baselineQuantity) - baselineOutstanding)`）。
- 归档流水**仍计入库存 delta**（`archive.js` 与 `service.js:242` 只过滤展示用 `visibleFlows`），归档不改变库存也不改变申请结清（`archive-schema.js:33` `isArchivedFlow` 只按 `归档状态==='已归档'` 判）。
- `existing` 通用 CRUD 全部封死：`genericWriteProtectedTables`（`server.js:2935-2938`）禁止通过 `/api/rows` 直接改 `物资管理`、`工位物资表`、`物资配置表`、`物资流水表`。

| 操作类别 | 允许的 `operation` | 关键字段约束 | 库存 delta | 状态/流水备注规则 |
|---|---|---|---|---|
| 申请单出库 | `出库`（固定） | link 单资产 + `quantity === 借用件数` + 照片必填 + 审批通过 + 未借出 + 未停用 | `-quantity` | 写 `申请单ID`，申请 `状态→借出（物资）`；备注 `note` 直接进 `异常说明`（不附 annotation sync） |
| 申请单归还 | `归还`（固定） | 已借出、原资产、可核验；实还与损耗均为非负整数且合计介于 1 与待核销量之间 | 库存加实还数 | 流水记损耗并参与核销，申请归还件数只加实还数 |
| 非申请库存出入（`/transactions` 或 `/movements` 非借还 reason） | `入库`、`出库`、`盘点增加`、`盘点减少`、`报损`（`stockOperations`，`service.js:10`） | **禁止 `归还`**、禁止非空 `applicationId`（`service.js:361`）；`出库` 必填去向 ≤2000 字；`盘点增加/减少/报损` 备注必填；`quantity` 正整数；`lossQuantity` 只能为 0（`transactionRow` `:199`）；`after >= 0` | 按符号表 `±quantity` | 不触碰任何申请单；`/movements` 的 `note` 为 `${reason}：${reference}`，`destination` 为 `reference`；`/transactions` 直接用表单 `note`/`destination` |
| 新增物资首入 | `入库`（内部调 `transaction`） | 先建 `初始数量=initial, 现有数量=0` 行，再用 `create-inbound:<hash>` 键调 `transaction`（`note:'新物资首次入库'`, `destination:'新物资存放位置'`） | `+initial`（所以新物资 `difference = initial - quantity = 0`） | 若 `initial=0` 不写流水（`production-workflow.js:203`），但会落 `threshold=0` 时触发 `thresholdStatus='notice'`（阈值待校准，`service.js:82-83`） |

#### 3.2.2 可用性（启用/停用）与凭证恢复状态机

- `availability` 存在 `平台物资登记表` 的 `kind:'asset'` 文档（`inventoryId` 关联库存行，字段 `availability: 'active'|'disabled'`、`availabilityReason`、`availabilityHistory`），`production-workflow.projectOverview`（`:119-126`）把它合并到每个库存项上；没有 `asset` 文档的历史物资默认 `active`（除非有 `initialization:'inbound-ledger'` 标记项另附 `untrackedDifference:0`）。
- 停用影响矩阵（代码强制位置）：
  - 新增入库/独立出库/借用出库：拦（`production-workflow.assertActive` `:114-118` 在 `transaction` `:159` 和 `performMaterialApplication` `server.js:520` 调用；前端 `inventoryOperationAllowed` 同步禁用按钮）。
  - 公众端可借目录：`filterAvailable`（`production-workflow.js:234-237`）与 `loadCatalogInventory`（`server.js:4070`）把 disabled 过滤掉，用户看不到不能申请。
  - 原借出归还：**允许**（`assertActive` 对 `'归还'` 直接 return，`production-workflow.js:115`；`inventory-inspector.tsx:100-103` 文案亦说明）。
  - 盘点增加/减少、报损：**允许**（`assertActive` 不拦这三类操作；`transaction-drawer.tsx:180-181` 明示）。
  - 编辑名称/位置/预警资料：允许（`service.js:438-465` 不查 availability）。
- 两套互不影响又各自独立的“卡死锁”来源（容易混淆）：
  1. **`material-receipts.sqlite` 凭证锁（管出库/归还与库存写互斥）**：`state != 'completed'` 即视为未完成（`receipt-store.js:10-16,95-112`），存在时新 `/checkout`、`/return`、`/movements` 报 409，库存 `/transactions` 报 409（`server.js:6241`），停用物资报 409（`production-workflow.js:156,222` → `server.js:464`）。只能同键重试或调 `/operations/:key/recover`（无 UI）。
  2. **流水 annotation `sync.state:'pending'` 锁（`service.js` 旧预览/历史流水体系）**：`pendingGuard`（`service.js:194`）在有 sync-pending 流水时拦 `planTransaction` 与同申请 `applicationAction`（`:321,365`），`changeAvailability` 也查 `异常说明` 含 `"state":"pending"`（`production-workflow.js:223`）；由流水抽屉「重试申请状态同步」（`retrySync`）解除。生产 `performMaterialApplication` **不使用**这套 annotation sync 锁（它用上面第 1 套 receipt 锁），所以会出现「receipt 卡 pending 但流水列表里没有任何『状态待同步』标记可点」的割裂现象——管理员在流水页找不到恢复入口。

```mermaid
stateDiagram-v2
    [*] --> prepared: materialReceiptStore.create\n(已上传照片, 固化 before/after/flow)
    prepared --> flow_attempted: persist(flow_attempted)\nappendFlow(出库或归还流水)
    flow_attempted --> flow_confirmed: 下一轮 readState\n确认唯一且匹配的流水
    flow_confirmed --> application_attempted: persist(application_attempted)\nupdateApplication(after)
    application_attempted --> completed: readState 确认申请匹配 after\npersist(completed), 解除资产占用
    prepared --> completed: 极端短路按 plan 判定
    flow_attempted --> flow_attempted: 超时/中断 → 凭证仍非 completed\npendingForAsset 非空 → 后续新操作 409
    application_attempted --> application_attempted: 超时/中断 → 只能同键重试或\nPOST /operations/:key/recover (无 UI)
```

（状态读取规划器 `lib/materials/recovery.js:21-102` 是幂等状态机而非盲目重放：按流水是否存在、`existing` 是否与 `receipt.flow` 匹配、`application` 是否匹配 `before` 或 `before+after` 决定 `append_flow` / `update_application` / `complete`；一旦 `flow_attempted` 后找不到流水、同键多条流水、内容不一致、或申请快照既不是 `before` 也不是 `after`，立即 409/503 停止自动恢复转人工。）

### 3.3 场地预约状态机与冲突规则

#### 3.3.1 场地与申请状态表

数据表：`场地表`（`VENUE_ROOM_TABLE`）与 `场地借用申请表`（`VENUE_APPLICATION_TABLE`），列与类型见 `lib/materials/venue-schema.js:12-38`（状态与类别列都是 `text`，由 service 层强制值域，不靠 SeaTable 下拉选项）。外部对接常量 `VENUE_INTEGRATION_STATUS = 'pending'`（`:50`）。

| 对象 / 状态 | 是否占用时段（`isOccupyingVenue`） | 允许进入该状态的路径 | 允许离开的转移 | 关键规则 |
|---|---|---|---|---|
| 场地 `启用` | —（场地可借前提） | 新建场地默认 `启用`（`venue-service.js:401`）；`updateRoom` `status:'启用'` | → `停用`（`updateRoom` 改 `status`） | 只有 `启用` 场地才能通过 `checkAvailability`（`:69`）；启用本身不自动审批已有单 |
| 场地 `停用` | — | `updateRoom` `status:'停用'` | → `启用` | 已有 `待审批`/`审批通过` 单不会被取消，继续占时段；停用后新提交直接 409「该场地已停用或尚未启用」；停用后批准 pending 单也被 409 |
| 申请 `待审批` | **是** | 公众端 `submitApplication` 新建（`venue-service.js:316`） | → `审批通过`（管理端 review）<br>→ `审批不通过`（管理端 review）<br>→ `已取消`（本人 public cancel 或管理员 admin cancel） | **pending 就占坑**（`VENUE_ACTIVE_STATUS = {待审批, 审批通过}`，`:24`）：别人提交与审批重叠时段会被它 409 拦截；`activeBookings` 和占用日历也把它计入 |
| 申请 `审批通过` | **是** | 管理端 `reviewApplication` `approve:true` | → `已取消`（管理员、或本人 public cancel） | 批准时二次校验冲突与窗口与房间启用；一旦批过没有“完成核销/归还”字段，结束后仅 `ended=true` 不再出现在原生占用日历当前展示里（但状态仍是 `审批通过`） |
| 申请 `审批不通过` | 否 | 管理端 `approve:false` + 1..200 字 `reason` | 无（终态，需重新提交新申请） | 不计占用；同一人同一 `requestId` 重放仍返回旧结果（幂等回执），改内容报 409 `venue_request_conflict` |
| 申请 `已取消` | 否 | 本人（`row['申请人账号'] === actorRef`）或管理员 `admin:true` 执行 `cancelApplication` | 无（终态） | 要求当前状态仍占坑（`待审批` 或 `审批通过`），否则 409；释放时段（后续 overlap 检查跳过）；patch 只改 `状态`，保留原审批人/时间字段 |

#### 3.3.2 预约冲突、时间窗与幂等规则

1. **区间重叠判定（`venue-service.js:26`）**：`venueOverlap(aStart, aEnd, bStart, bEnd) = aStart < bEnd && aEnd > bStart`。所有时间都是 `'YYYY-MM-DD HH:mm'`（北京墙钟分钟，长度 16，`validTime` `:50-51`），字典序即时间序。半开区间：前一场 10:00–11:00、后一场 11:00–12:00 **不冲突**；差 1 分钟（10:59 结束 vs 11:00 开始其实不冲突，10:01 结束 vs 11:00 开始冲突）。
2. **参与冲突比较的行过滤顺序（`checkAvailability` `:77-85`）**：
   - 排除自己（`row._id === excludeId`）与其它场地的行（`text(row['场地ID']) !== roomId`）。
   - 跳过 `审批不通过`、`已取消`。
   - **其它任何状态必须属于 `待审批`/`审批通过` 且起止时间合法且 `from < to`**，否则直接抛 **503「场地现有申请信息不完整，请联系管理员核对。」**（fail-closed，单行脏数据锁死该房间全部预约与审批）。
   - `venueOverlap` 命中 → **409 `venue_conflict`**「该时段与已有申请冲突，请调整借用时间。」（注意：`venueFailure` 的 `code` 经 `apiFailure` 白名单正则 `/^[a-z][a-z0-9_]{0,79}$/` 可透传给前端）。
3. **可借窗口（`checkAvailability` `:70-76` + `checkWindow` `:56-59`）**：
   - `openTime` 与 `closeTime` **同时为空** → 视为全天可借，**不检查起止是否同一天**（跨天/跨多日可连续预约）。
   - 只要两者之一非空 → `checkWindow` 要求两个都合法 `HH:mm` 且 `open < close`，然后要求 `start` 与 `end` **同一自然日**（`start.slice(0,10) === end.slice(0,10)`）且 `start >= open` 且 `end <= close`，否则 409「借用时段需在该场地同一天的可借时段（open–close）内。」
4. **当前时刻约束（`now()` 为上海时区 `'YYYY-MM-DD HH:mm'`，`:15-18`）**：
   - 提交申请：`start < time` → 400「不能申请已经开始的时段」（`:312`）；等于当前分钟允许。
   - 审批通过：仅 `end <= time` → 409「借用时段已经结束，无法审批通过」（`:350`）；**`start` 已过但 `end` 未过仍可批过**。
   - 拒绝/取消：无开始/结束时间限制（只要状态符合）。
5. **身份与隐私边界**：
   - 公众端申请归属强制取 `actor.id`（`businessAccountRef(session)`），**绝不采用表单里提交的姓名当 owner**（`venue-api.js:1-2` 注释；`submitApplication` `:293`）。`申请人姓名` 从账号档案 `realName` 取（`:315`）。
   - 公众 `listApplications`（`venuePublicRoutes` `my-applications`）按 `ownerId = actor.id` 过滤 `申请人账号`（`venue-api.js:70`、`venue-service.js:271`）；管理端 `workspace` / `listApplications` 不过滤申请人（可见全部）。
   - 公众提交限流 `venue-application` 10 次/窗口（`venue-api.js:80`）；写操作全部要求 `requirePortalWrite`（会话+CSRF），管理端写要求 `requireCsrf` + `materials` scope + `canReview`（`venue-api.js:25-29`）。
6. **并发与幂等写确认**：
   - 进程内按 key 排队的 mutation queue（`venue-service.js:143-144`）：`submitApplication` 同时锁 `'room:'+roomId` 与 `'request:'+sha256(actorId+requestId)`（`:300-301,319` 注释说明先锁 request 再锁 room 防同请求换场地）；`changeApplication`/`updateRoom` 锁 `'room:'+roomId`（`:338,407`）；叠加 HTTP 全局 `withSharedWriteLock`（跨进程串行）。
   - `receiptFor`（`:119-123`）生成 `sha256(actorId+requestId) : sha256(values)`，存入 `提交回执`/`创建回执` 列；`previous`（`:124-130`）前缀匹配若发现同前缀多条直接 `unconfirmed` 502，同 requestId 不同内容 409 `venue_request_conflict`；`append`/`update` 写后一律 `readRow` 或重查比对 `matches`（字符串化相等），不一致抛 502 `venue_write_unconfirmed`（`:242-249`）。`receipts` 复用 `materialWorkflowStore.onceForVenue`（SQLite `commands` 表存 intent 结果）。

```mermaid
stateDiagram-v2
    [*] --> 待审批: 公众提交\n(校验: 场地启用 + 窗口 + 不与占坑单重叠 + start>=now)
    待审批 --> 审批通过: 管理员通过\n(再查冲突排除自身 + end>now + 窗口/启用)
    待审批 --> 审批不通过: 管理员拒绝\n(理由 1..200 字)
    待审批 --> 已取消: 本人或管理员取消\n(释放时段)
    审批通过 --> 已取消: 本人或管理员取消\n(释放时段, 无时间限制)
    审批不通过 --> [*]
    已取消 --> [*]

    note right of 待审批
        占坑状态: 与审批通过共同构成
        VENUE_ACTIVE_STATUS
        重叠判定: aStart < bEnd && aEnd > bStart
        冲突仅在本地表闭环, 未对接指间管理
    end note
```

---

## 4. 关键后端接口清单

### 4.1 公共边界（除特别标注外适用于所有 `/api/materials/*` 与 `/api/venues/*`）

- 认证与角色：Cookie 会话 `getSession(req)`；必须 `session.role ∈ {platform_admin, super_admin}`（`server.js:254,4288`）。
- 模块权限：`scopeForConsolePath` 对 `/api/materials`、`/api/venues` 前缀统一要求 `hasPermission(account, 'materials')`（`lib/permissions.js:42`、`server.js:4293`）；`materialManagementRoutes` / `venueManagementRoutes` 内部还检查 `actor.canReview`（同一个 `hasPermission(account,'materials')`）。
- CSRF：所有非 GET 管理接口强制 `X-CSRF-Token` 与 `session.csrf` 常量时间相等（`server.js:4310-4317,5990-5991`、`management-api.js:23`、`venue-api.js:29`）。
- 请求体：JSON 经 `readJson`（默认上限 64KB `DEFAULT_JSON_BODY_LIMIT_BYTES`，`lib/http/request-limits.js:3`）；FormData 出入库/借还动作经 `readMaterialAction`（`server.js:2805-2849`，multipart 总字节 ≤8MB，重复字段 400，非 File 字段转 string，`photo` 只认非空 File）。
- 写串行：所有非 GET 请求被 `server.js:5753-5758` 包进 `withSharedWriteLock`（`write-lock.sqlite` `BEGIN IMMEDIATE`，等待超时默认 30s `write_lock_timeout` 503，排队上限 64 → `write_lock_busy` 503，见 `write-coordinator.js:15-17,52-57,71-78`）。
- 请求预算：默认 **30,000ms**（`lib/http/request-budget.js:10,74`）；**没有任何 `/api/materials/*` 路径进入 180s 上传预算白名单**（`UPLOAD_POST_PATTERNS` `:27-42`）。
- 权限返回码：未登录 401 `login_required`；非 console 角色 403 `console_forbidden`；无 scope 403 `permission_denied`（附带 `requiredScope:'materials'`）；CSRF 失败 403 `csrf_failed`。

### 4.2 `/api/materials/*` 管理接口总表

挂载顺序（`server.js:6121-6243`）：
1. `server.js:6121` 截获 `GET /api/materials/overview`（直接调 `materialWorkflow.overview`，走管理边界，先于 `materialManagementRoutes`）。
2. `server.js:6125` 调 `materialManagementRoutes`（内部只处理 `matched` 列表中的路径，其余返回 `false` 放行给后面）。
3. `server.js:6133` 起是 `server.js` 直连兜底路由（`/operations/:key/recover`、QR、`POST /applications`、`approve|reject`、`checkout|return`、`POST /transactions`）。`materialManagementRoutes` 中 `/scan` 在 `matched` 精确列表里，GET/POST 都会被它处理或回 405，**`server.js:6203-6211` 的旧 `/scan` 永远不可达**。

| 方法 路径 | 后端入口(文件:行/函数) | 业务实现与关键规则 | 响应要点 | 备注/前端调用方 |
|---|---|---|---|---|
| GET `/api/materials/overview` | `server.js:6121-6123` → `production-workflow.overview`（`production-workflow.js:132`） | `readOverview = getMaterialsOverview`（`server.js:3932`）+ 合并 `asset` 可用性状态到 inventory/lowStock/thresholdNotices；补 `stats.totalUntrackedDifference` 和 `capabilities.inventoryLifecycle` | `{ok, policy, reads, stats, series, inventory, applications, pending, overdue, abnormalReturns, lowStock, thresholdNotices, recentFlows, capabilities}` | 所有概览与 intake 都调；`applications` 缺关键进度字段（§5 B1） |
| GET `/api/materials/schema` | `management-api.js:27` → `production-workflow.schema`（`:138-146`）→ `core.schemaSnapshot`（`service.js:403-412`） | 返回 7 个可编辑字段元信息 `fields`、`baselineEditable:false`；`capabilities.stockMovements:{mode:'production',remoteWrites:true}` 与 `inventoryLifecycle`；`creation.fields` 增加 `initialQuantity`，`creation.required` 8 项 | 不下发原始 SeaTable metadata（`:140` 注释） | `edit`/`create`/`intake` 打开或初始化时调用 |
| GET `/api/materials/scan?code=` | `management-api.js:28` → `production-workflow.scan`（`:147-152`）→ `core.scan`（`service.js:249-260`） | 支持标准 `NJU-RC-<id>`、旧 `资产编码` 唯一匹配或原始行 `_id`（歧义 409）；返回 item 经 `projectOverview` 附 `availability` 等字段 | `{ok:true, item}` | 替代了 `server.js:6203` 旧 `/scan`（不可达） |
| GET `/api/materials/inventory/:id/qr` | `server.js:6194-6202`（直连兜底） | 按行 `_id` 在 `工位物资表` 找到行，生成 `materialCode(row)`（`NJU-RC-<id>`）SVG | `image/svg+xml`，`Cache-Control: no-store` | `<img src>` 直接引用（`inventory-inspector.tsx:148`、`materials-labels.js:18`）；参数是行 `_id` 不是 `NJU-RC-...` 编码 |
| GET `/api/materials/flows?...` | `management-api.js:29` → `core.listFlows`（`service.js:262-300`） | 服务端筛选/分页/日期校验/`errorOnly`/`includeArchived`（后端支持 `includeArchived=1/true`） | `{ok, flows, total, page, pageSize, totalPages, reads}` | React `flows()` 调用（不带 `includeArchived`） |
| PATCH `/api/materials/flows/:id/review` | `management-api.js:48` → `core.reviewFlow`（`service.js:387-398`） | 写 `resolution` 到 annotation；不改数量 | `{ok, flow, message}` | `flow-review-drawer.tsx:92` `reviewFlow` |
| POST `/api/materials/flows/:id/retry-sync` | `management-api.js:47` → `core.retrySync`（`service.js:379-386`） | 按 `annotation.sync.patch` 幂等补写申请状态并标 `synced` | `{ok, flow, application, message}` | `flow-review-drawer.tsx:122` `retrySync`；对无 annotation 流水 409 |
| POST `/api/materials/transactions` | `server.js:6239-6243`（直连）→ `production-workflow.transaction`（`:153-173`） | 非申请库存登记（入/出/盘点±/报损）；`beforeStockWrite` 查 receipt 未完成；`store.once('flow:'+key)` 幂等 | `{ok, flowId, item, message}`（重复时 `duplicate:true`） | `transaction-drawer.tsx`；**注意走 `workflow.transaction` 而非 `core.transaction`**（故用 `store.once` reconcile 与 `异常说明` 无 annotation 写法） |
| POST `/api/materials/movements` | `management-api.js:36-39` → `createLocalMovements`（`local-movements.js:7-26`） | `reason==='借用备货'` → `performMaterialApplication(...,'checkout')`；`reason==='借用归还'` → `performMaterialApplication(...,'return')`；其它 → `workflow.transaction`（`入库`/`出库`） | 借还类返回 `{ok, result:{_id}, flowId, item, recovered, message}`；普通类返回 `{ok, flowId, item, message}` | `intake.tsx:418` `movement(form)` 与原生 `MI:207`；两类返回结构字段不同（借还类无 `duplicate` 只有 `recovered`） |
| PATCH `/api/materials/inventory/:id` | `management-api.js:46`（无 `/availability` 子段）→ `core.updateInventory`（`service.js:438-465`） | 改基础资料与预警；回读确认；部分成功 502 `material_metadata_partial` | `{ok, item, message}` | `edit-drawer.tsx:161`；`management-api.js` 审计只记 `materials.inventory`（target 固定 `'materials'`） |
| POST `/api/materials/inventory` | `management-api.js:40` → `production-workflow.createInventory`（`:174-206`） | 新增物资资料 + 可选首次入库 + 预警配置 | `{ok, duplicate, item, message}` | `create-drawer.tsx:174`；注意 URL 与 PATCH 同前缀但由 `management-api` 处理，非 `server.js:6212` |
| PATCH `/api/materials/inventory/:id/availability` | `management-api.js:45` → `production-workflow.changeAvailability`（`:207-227`） | 启停用与原因历史 | `{ok, item, message}` | `availability-drawer.tsx:75` |
| GET `/api/materials/returns` | `management-api.js:30` → `workflow.list(actor, true)`（`production-workflow.js:47`） | 列 `kind='return'` 全部登记（`publicRecord` 清洗） | `{ok, registrationReady, records}` | `returns` 页（`api.ts:289`） |
| POST `/api/materials/returns/:id/review` | `management-api.js:43` → `production-workflow.review(..., 'return')`（`:88-113`） | 归还核对通过（调 `performApplication`）或退回 | `{ok, record}` | `review-drawer.tsx:109` |
| GET `/api/materials/inbound` | `management-api.js:31` → `workflow.inbound.list`（`production-workflow.js:240`） | 列 `kind='inbound'` 历史保留登记 | `{ok, registrationReady, records}` | `inbound` 页（`api.ts:296`） |
| POST `/api/materials/inbound/:id/review` | `management-api.js:43` → `production-workflow.inbound.review`（`:240` → `:88`） | 核对通过调 `workflow.transaction` 写一笔 `入库` | `{ok, record}` | `reviewInbound`（`api.ts:299`） |
| POST `/api/materials/applications` | `server.js:6212-6218`（直连）→ `materialRequestPayload`（`:4162`） | 旧接口代建申请（不写 `可借用物资` link、不设 `借出审批`） | 201 `{ok, result, message}` | 管理端 UI 不调用（`consoleApi.materials.createApplication` 定义在 `api.js:566` 但控制台页面未用） |
| POST `/api/materials/applications/:id/approve` | `server.js:6220-6232`（直连） | 状态含「待审批」→ `借出审批:'审批通过', 状态:'开始'` | 200 `{ok, result, message}` | `application-inspector.tsx:160`；**`service.reviewApplication` 未被挂载到生产 HTTP** |
| POST `/api/materials/applications/:id/reject` | `server.js:6220-6232`（直连） | 理由非空 → `审批不通过` | 200 `{ok, result, message}` | `reject-drawer.tsx:69` |
| POST `/api/materials/applications/:id/checkout` | `server.js:6234-6238` → `readMaterialAction` → `performMaterialApplication`（`:483-643`） | 借用出库，凭证恢复模式，照片必填 | 200 `{ok, result:{_id}, flowId, item, recovered, message}` | `fulfilment-drawer.tsx:198`；返回**无 `application` 字段**（`FulfilmentDrawer` 对 checkout 也不读它） |
| POST `/api/materials/applications/:id/return` | `server.js:6234-6238` → `performMaterialApplication` | 借用归还，支持纯损耗；实还加损耗为 1 到待核销数量 | 200 `{ok, result:{_id}, flowId, item, recovered, message}` | `fulfilment-drawer.tsx:199`（当前 UI 因 B1 不可达） |
| POST `/api/materials/operations/:operationKey/recover` | `server.js:6133-6192` → `executeMaterialRecovery` | 按已存 receipt 恢复；仅原 `session.username` 可操作 | 200 `{ok, result:{_id}, message:'原操作已核对并完成。'}` | **无 UI 调用方**；README 确认未做按钮 |
| GET `/api/materials/capacity` | `management-api.js:32` → `core.capacity` → `readMaterialCapacity`（`archive.js:40`） | 8 张固定业务/备份/场地表的 COUNT 汇总 | `{ok, totalTables, measuredTables, totalRows, tables, top5}` | 原生 `/console/materials/capacity` 使用 |
| GET `/api/materials/archive?before=` | `management-api.js:33` → `archivePreview`（`archive.js:110-116`） | 预览早于 `before` 且未归档、非待同步的最多 100 条 | `{ok, before, count, remaining, previewToken, samples}` | 仅原生 `materials-archive.js` 调用 |
| POST `/api/materials/archive?before=` | `management-api.js:34` → `archiveFlows`（`archive.js:166-187`） | 备份到 `物资流水归档备份表` → 标 `归档状态='已归档'`；需口令 + `previewToken` | `{ok, archived, backedUp, remaining, message}` | 仅原生；软归档不改库存 |
| POST `/api/materials/archive/restore` | `management-api.js:35` → `restoreFlows`（`archive.js:188-199`） | 把 `归档状态` 恢复为 `未归档` | `{ok, restored, message}` | 仅原生 `MP:1103`；Next 无入口 |

### 4.3 场地相关接口（`/api/venues/*` 与 `/api/public/venues*`）

挂载点：管理端在 `server.js:6128-6130`（`venueManagementRoutes` 传入 `venue: venueCore`（`server.js:481`），权限 `materials`）；公众端在 `server.js:4515-4517`（`venuePublicRoutes` 传入 `venue: publicVenueService`（`server.js:482`））。两者共享同一个业务 Base 与 `venueOptions`（`server.js:477-480`：`client: base`、`getClient: getBase`、`locks: new Map()`、`receipts: materialWorkflowStore`）。

| 方法 路径 | 入口(文件:行) | service 方法与规则 | 前端使用方 |
|---|---|---|---|
| GET `/api/venues` 或 `/api/venues?view=workspace` | `venue-api.js:34-35` | `view=workspace` → `service.workspace()`（返回 rooms+全部 applications+occupying+integration）；否则 `service.rooms(false)`（只返回全部 rooms） | 原生 `MRooms:33` 用 `view=workspace`；`rooms()` 管理端未被直接用 |
| GET `/api/venues/calendar?from=&to=&roomId=` | `venue-api.js:36` → `venue-service.calendar`（`:278-289`） | 只返回占坑状态且与 `[from,to)` 相交的申请（`from/to` 支持 `YYYY-MM-DD`，`to` 日期型补 `' 24:00'`）+ rooms + integration | 无管理端页面调用（备用 API） |
| GET `/api/venues/applications?roomId=&status=&q=` | `venue-api.js:37` → `listApplications`（`:265-277`） | 全部申请（不按本人过滤），支持房间/状态/关键词过滤，按 `start` 降序 | 无管理端页面直接调用（workspace 已含全量） |
| POST `/api/venues/rooms` | `venue-api.js:38-40` → `createRoom`（`:388-404`） | 建场地（默认启用），`requestId` 幂等回执 | 原生 `MRooms:180` |
| PATCH `/api/venues/rooms/:id` | `venue-api.js:41-43` → `updateRoom`（`:405-416`） | 改资料/启停用，回读确认 | 原生 `MRooms:179` |
| POST `/api/venues/applications/:id/review` | `venue-api.js:44-49` → `reviewApplication`（`:341-358`） | `{approve:boolean, reason}`；批准前重查冲突与窗口 | 原生 `MRooms:239,244` |
| POST `/api/venues/applications/:id/cancel` | `venue-api.js:49` → `cancelApplication(id, null, {admin:true})` | 管理员取消占坑状态申请 | 原生 `MRooms:249` |
| GET `/api/public/venues` | `venue-api.js:64` → `venue.rooms(true)` | **无需登录**；只返回 `启用` 场地（`roomList` 的 `enabledOnly=true`，`:103`）及 `activeBookings`（当前未结束占坑数） | 原生门户 `portal/pages/materials-rooms.js:155`（Next 门户页未调用） |
| GET `/api/public/venues/my-applications` | `venue-api.js:65-71` | 需登录 `requirePortalSession`；只返回本人 `申请人账号 === actor.id` 的申请 | 原生门户 `portal/pages/materials-rooms.js:179` |
| POST `/api/public/venues/:roomId/applications` | `venue-api.js:72-86` → `submitApplication`（`venue-service.js:291-320`） | 需 `requirePortalWrite`；限流 `venue-application` 10；body 白名单 `roomId,purpose,note,start,end,requestId`（`roomId` 以 URL 为准覆盖 body）；返回 201（重放 200） | 原生门户 `portal/pages/materials-rooms.js:113` `publicApi.venueApply`（Next 门户未调用） |
| POST `/api/public/venues/applications/:id/cancel` | `venue-api.js:73,88-90` → `cancelApplication(id, actor.id)` | 需 `requirePortalWrite`；只能取消本人 `申请人账号` 匹配的单；限流无单独 enforceLimit（仅通用全局规则） | 原生门户取消按钮（`portal/pages/materials-rooms.js` 后段） |

### 4.4 与核对队列联动的公众端物资接口（`/api/public/materials/*`）

挂载于 `server.js:4512-4514`（在 `server.js:5954` 通用 `/api/public/` 分支之前命中），不经过 `scopeForConsolePath`，自带权限校验：

| 方法 路径 | 入口 | 权限/规则 | 与 `/console` 的关系 |
|---|---|---|---|
| POST `/api/public/materials/requests` | `public-api.js:32-49` → `publicMaterialsPortal.request`（`public-portal.js:69`） | `requirePortalWrite`（登录+CSRF）；限流 5；资格/实名/日期/数量/库存/link 校验（见 §3.1） | 产生管理端 `/console/materials` 里的 `待审批` 或 `审批通过` 申请 |
| GET `/api/public/materials/catalog` | `public-api.js:24-26` → `portal.catalog` | 公开可读；只含启用且未停用物资（`loadCatalogInventory` `server.js:4052-4070`），不含配置阈值等敏感管理字段（`loadCatalogInventory` 只传 `configs=[]`） | 门户选物资来源 |
| GET `/api/public/materials/borrow-eligibility` | `public-api.js:27-31` | `requirePortalSession`；返回实名/会员资格状态 | 门户借用表单前置提示 |
| GET `/api/public/materials/loans` | `public-api.js:16` → `workflow.listLoans`（`production-workflow.js:26-46`） | `requirePortalSession` + `listLoans` 内部要求 `emailVerified` 与学号格式，按 `学号`+`邮箱`+`姓名` 匹配本人借出单；返回已核验（`verified && !syncPending`）且 `outstanding>0` 的可还项 | 决定用户能否在门户发起归还登记 |
| GET/POST `/api/public/materials/returns` | `public-api.js:6-23` → `workflow.list(actor)`（非管理）或 `workflow.submit` | GET 只返回 `entry.document.owner === actor.id` 的本人归还登记（`production-workflow.js:50`）；POST 需 `requirePortalWrite` + 限流 20 + `quantity≥1` | **产生管理端 `/console/materials/returns` 队列里的记录**（管理端 `list(actor,true)` 不过滤 owner） |
| GET `/api/public/materials/returns/:id/photo` | `public-api.js:11-15` → `workflow.photo` | 任意登录会话 + 本人或 `actor.canReview`；从 NJUBOX 取字节并校验 sha256 | `/console/materials/returns` 抽屉 `<img>` 直接展示 |

---
