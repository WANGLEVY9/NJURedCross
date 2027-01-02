# 跨域专项缺陷明细库（权限门控 · 状态机/数据一致性 · 竞态与弹窗守卫）

> **历史审计快照。** 修复状态、重验结果和当前优先级请查[管理端回归复核](console-regression-review-2027-01-02.md)。本页保留原始发现与当时的证据。
> **主报告**：`管理端潜在缺陷与中断风险审计`
> **基线**：`main` `345508ea`。本册收录三组跨模块横向审计全文（含各自的「已核查排除项/误报说明」，避免后续重复误报）。各专项之间存在的少量交叉条目互为补充证据。

---

## 专项一：权限 Gate、异步区域与前端死路

- **审计对象**：NJURedCross 仓库 `main` `345508ea`（`fix(submit): 刷新和离开前保存最后一次输入…`）
- **仓库路径**：`/Users/laurantwang/Documents/ChatGPT/NJURedCross`
- **审计方式**：只读代码审计（工作区未改动任何源码；仅写本报告到 `/tmp/console-audit/`）。所有引用行号均逐段 Read 核对。
- **条目统计**：共 **20 条** = **已确认缺陷 19 条**（P1 × 13、P2 × 6）+ **高风险疑点 1 条**（P1 × 1，需运行验证）。无足够证据评为 P0 的无条件线上全量中断缺陷。

### 已修复项复核与误报排除说明

1. **预览页签/草稿分支高度塌陷（51f4d1e7 等）**：`console-activity.css` 嵌套伸缩已修，**不重复报告塌陷**。但 51f4d1e7 把徽章改为 `saved` 基线后，`dirty`/离开守卫仍读 `pristine`，**该残留基线分裂另列为 A16**。
2. **报名截止后导出被隐藏（eb77de2a）**：已核验 `public/app/shared/registration-capabilities.js:3` 的 `exportRegistration` 恒为 `true`（仅受管理权限控制），且 `running-detail.tsx:728-730` 在 `canManageRegistration` 下提供 `RegistrationDownloadButton`，`workflow-api.js:384-390` 导出端点按 `assertEvent` 授权而非按报名期截止。**无残留，不报。**
3. **删岗后名单/回退校验（7b9237ad）**：最新 main 已包含，**不报**。
4. **原生（`public/app`）同源的代码不等于无缺陷**：部分条目在原生层就已存在（条目内会注明），但因同一后端/路由契约与 React 入口共同触发，仍按当前代码逻辑造成的用户后果如实报告。
5. **明确核验过、未列为缺陷的点**（避免误报误导后续修复）：
   - `useAsyncRegion` 的 `load` 引用变化**不会**导致死循环刷新：`loadRef` 在 effect 中更新，`reload` 为 `useCallback(..., [])`（`web/components/ui/async-region.tsx:60-65,86,94-96`）。其另一面是 `load` 变化本身不会自动重取，但抽查的高风险调用点均有外部保障：`DataDetail` 以 `key={table.name}` 重挂（`_ops/data-view.tsx:216`）、详情以 `key={row.id}` 重挂（`_activity/workspace.tsx:629-630`）、审核人名单在 `resolvedCategory` 变化时显式 `reloadAssignees()`（`_outreach/pipeline/review-drawer.tsx:109-112`）。
   - 非 401/403 的刷新失败在已有数据时会保留数据并追加 `refreshError` + 重试（`async-region.tsx:82-84,115-119`；`OpsRegion` 同逻辑 `_ops/ops-bits.tsx:93-103`）。
   - `DataTable` 的 `buildRowAction` 单元格已阻断点击与 `keydown` 冒泡（`web/components/ui/data-table.tsx:441-448`）；物资「登记出库」列也自行包裹了 `onClick`/`onKeyDown` 的 `stopPropagation`（`_materials/applications/regions.tsx:286-292`）；`prune` 在选中集未变时返回原 `Set` 引用，不会触发选中死循环（`data-table.tsx:143-153`）。
   - 两步提交 `confirmPreview` → `submit` 使用同一 `expectedVersion` 合法：后端 `confirmPreview` 仅写 `preview` 字段，传入 `row.version` 做 CAS 且补丁不递增 `version`（`lib/events/workspace-drafts.js:91-95`）。

### 汇总表

| 编号 | 严重度 | 判定 | 一句话问题 | 核心位置 |
|---|---|---|---|---|
| A1 | P1 | 已确认 | 有活动管理资格的 `member` 被会话投影成 `consoleAccess=true` 并注入 `events` 权限，前端全壳放行，后端仍按 `session.role` 对总览待办/通知/反馈 403 | `lib/events/event-session-access.js:7-10`、`server.js:4288-4290` |
| A2 | P1 | 已确认 | 非管理角色的报销审核人（`member` + `financePermissions`）从审核邮件进入财务页后，壳层导航/Dock/Logo 全部把它踢去 `/me` 或报 403，健康检查永久「连接中」 | `web/components/console/gate.tsx:86`、`console-shell.tsx:143`、`console-nav.tsx:37,113` |
| A3 | P1 | 已确认 | 无财务职责分配的 `platform_admin` 打开任一 `guard="finance"` 页面，`ConsoleGate` 与 `refreshSession` 形成无限自续请求循环 | `web/components/console/gate.tsx:79-86,132-134`、`web/lib/api.ts:113,466` |
| A4 | P2 | 已确认 | `scope:'finance'` 使侧栏与命令面板对无财务职责的管理员隐藏财务入口，但 `resolveFinanceConsole` 明确允许其进入状态页 | `public/app/console/navigation.js:10,31`、`web/lib/console-access.ts:19-21` |
| A5 | P1 | 已确认 | 非 global 的 `events` 权限管理员看到「时长待核对」通知，点处理进 `/console/volunteers` 后 API `assertGlobal` 403，整页数据区变 ErrorState | `server.js:3450,3530,5869-5871`、`web/app/(console)/console/volunteers/page.tsx:16` |
| A6 | P1 | 已确认 | `sharedEntry` 与 `guard="session"` 放行所有人进活动日历（总览按 `events` scope 放行活动健康），但 `/calendar`、`/overview-activity` 后端要求 `authority.canEnter` | `public/app/console/navigation.js:6,31`、`lib/events/workflow-api.js:173,392-393` |
| A7 | P1 | 已确认 | `taskRoute` 输出旧版 `source`/`mode`/`scope` 参数，新活动工作区不识别，桌面端静默回退选中第一条无关活动详情并改写 URL | `public/app/console/task-route.js:73-103`、`web/components/console/_activity/use-activity-workspace.ts:114-137,424,448` |
| A8 | P2 | 已确认 | 物资 `application`/`inventory` 深链只切 tab 不开目标单据详情；现行原生与 React 页面都不消费参数，测试仍在测废弃页面 | `public/app/console/task-route.js:118-122`、`web/components/console/_materials/materials.tsx:60-65` |
| A9 | P1 | 已确认 | 停留在宣传管理页时，第二次起点击 outreach 通知/搜索结果都被永久 `handled` 锁吞掉：抽屉关闭但页面无任何反应 | `web/components/console/_outreach/dispatcher.tsx:143-162`、`pipeline/board.tsx:212-213` |
| A10 | P1 | 已确认 | 内建管理 `tab` 只作 `useState` 初始值且子面板深链只消费一次：跨 tab 通知跳转落错面板，同 tab 第二次跳转无反应 | `web/components/console/_community/community-birthday.tsx:81,173-181`、`community-legacy.tsx:470,501` |
| A11 | P1 | 已确认 | 壳层顶栏与命令面板「重新加载当前页面数据」通过改 `key` 强重挂整页，绕过 `canLeave` 离开守卫直接丢弃未保存草稿 | `web/components/console/console-shell.tsx:245,412,434` |
| A12 | P1 | 已确认 | 草稿 409 版本冲突被冲突文案正则漏判，无内联错误、不置不确定态、无表单内重载按钮且 `versionRef` 不更新，重试永远 409 | `web/components/console/_activity/draft-form.tsx:353-365,518-527,839-857` |
| A13 | P1 | 已确认 | 写入遇 HTTP 5xx 被当作「确定未写入」立即解锁按钮允许重发，违背项目 `!status \|\| status>=500` 不确定写规范 | `web/components/console/_activity/draft-form.tsx:192-196,355-360` |
| A14 | P1 | 已确认 | 草稿进入 `uncertain` 后永不复位：按钮永久禁用、7 秒后无任何常驻说明或核对入口，表单字段却仍可编辑 | `web/components/console/_activity/draft-form.tsx:249,344,356-358,792,881` |
| A15 | P1 | 已确认 | 预览抽屉提交中点「返回」直接改 state 绕过 `beforeClose`：store 拒关但 React 清空正文与提交按钮，抽屉卡空白且「返回」永久失效 | `web/components/console/_activity/draft-form.tsx:1084-1100`、`web/components/ui/overlay/declarative.tsx:65-69` |
| A16 | P2 | 已确认 | `pristine`/`saved` 双基线分裂残留：徽章显示未保存但离开守卫放行；`confirmDisabled` 用 `dirty` 而提交守卫用 `saved`，差异时可点「提交审核」静默 return | `web/components/console/_activity/draft-form.tsx:286-289,301,554,571,725,791` |
| A17 | P2 | 已确认 | Tier A 校验失败 `blocking` 条放长表单顶部不聚焦不滚动、任意击键即清除；审批修改抽屉底栏点保存时错误完全在视口外且无任何 toast | `web/components/console/_activity/draft-form.tsx:303-305,330,523-526,865-871` |
| A18 | P2 | 已确认 | `useAsyncRegion` 重试不清旧 `error`、不合并/中止并发请求：骨架与旧错误同框，早退组件重试长达 12s 无加载反馈，连点放大后端重读 | `web/components/ui/async-region.tsx:69-86,112-119` |
| A19 | P2 | 已确认 | 请求封装对所有 401 一刀切 `setSession(null)`：已登录修改密码输错验证码（`invalid_code` 401）触发全局假登出广播、清 CSRF 并触发重读会话 | `web/lib/api.ts:228-231`、`lib/identity/api.js:147` |
| B1 | P1 | 高风险疑点 | 写请求无客户端超时/取消信号兜底；上游挂起期间草稿抽屉 `isBusy` 静默拒绝关闭而「完成」按钮看似失效，`agent` 页整容器 `inert` | `web/lib/api.ts:337-350`、`web/components/ui/overlay/draft.ts:70` |

---

### 已确认缺陷（19 条）

### A1. 【P1】`member` 活动负责人被投影 `consoleAccess=true` 并注入 `events` 权限，但后端 `requireConsoleAccess` 按原始 `session.role` 403

- **位置**
  - `lib/events/event-session-access.js:7-10`（`access.canEnter` 时写入 `user.permissions += 'events'`、`user.consoleAccess = true`、`user.surfaces += 'console'`）
  - `server.js:4369-4376`（`eventSessionPayload`）、`server.js:2875-2878`（`withPersistedAvatar`）、`server.js:4382,4435`（`/api/auth/session` 与登录响应都经过 `withPersistedAvatar`）
  - `lib/permissions.js:10-11`（非 `platform_admin` 的 `normalizePermissions` 返回 `[]`）、`server.js:254`（`consoleRoles` 仅 `platform_admin`/`super_admin`）、`server.js:4288-4290`（`requireConsoleAccess` 检查 `consoleRoles.has(session.role)`）
  - `web/lib/console-access.ts:11-22`、`web/components/console/gate.tsx:60-64`
  - `web/components/shell/portal-nav.tsx:33-34,144-152`（门户显示「管理平台」指向 `/console/overview`）、`web/components/auth/signed-in-gate.tsx:88-89`
  - `web/components/console/_ops/overview-view.tsx:283,303,328` + `web/components/ui/error-state.tsx:17,47`；`web/components/console/notifications-drawer.tsx:150`；`web/components/console/_feedback/feedback-view.tsx:220`
- **触发条件**：生产 SeaTable 账号源（`organizationEvents = accountLoad.source.startsWith('seatable:')`，`server.js:822`）。某账号 `role` 为普通 `member`，但在地区/类别负责人名单中是活动负责人、项目主任团或类别负责人，`organizationAuthority.canEnter === true`（`lib/events/organization-authority.js:52`）。该用户登录后点击门户「管理平台」，或直接进入 `/console/overview`、`/console/feedback`。
- **根因代码逻辑**：后端为了让 scoped `member` 能进新版活动工作区，故意在**会话展示投影**里把 `user.consoleAccess` 置为 `true` 并注入 `'events'` 权限（而 `/api/volunteer/workflow/*` 在 `getEventAuthority` 存在时走 `requirePortalSession` + `authority.canEnter`，见 `lib/events/workflow-api.js:119,134-174`，确实允许他们管理活动）。但前端 `hasConsoleAccess()` 直接信任这个被覆盖的 `user.consoleAccess`，于是 `ConsoleGate` 的 `'session'` 守卫、`visibleConsoleSections` 的无 scope 入口、`ConsoleNav` 全部把他们当作完整管理端用户放行。真正的通用管理接口仍走 `requireConsoleAccess`：
  - `/api/notifications/overview` 在 `scopeForConsolePath` 中映射为 `null`（`lib/permissions.js:40-52`），落到 `server.js:5987-5989` 的 `requireConsoleAccess(req, res, null)`，第 4288 行因 `session.role === 'member'` 返回 403 `console_forbidden`（甚至在进入 `server.js:6825` 的业务分支前就被拦截）。
  - `/api/console/feedback` 在 `lib/feedback/index.js:519` 调 `requireConsoleAccess`（无 scope）→ 同样 403。
- **用户可见后果**：
  - 这类负责人从门户点击「管理平台」后落在总览 `/console/overview`：活动健康卡能加载，但**顶部指标区（`overview-view.tsx:303`）和「待处理事项」面板（`:328`）同时挂出两个 403 `ErrorState`**（提示「当前账号没有访问该数据的权限」）；点开右上角通知中心同样必现「待办统计无法加载」403 错误。侧栏还显示「问题反馈」等无 scope 入口（`navigation.js:4`），点进去 `guard="session"` 放行而 `/api/console/feedback` 403，主区域变 ErrorState。用户处于「半个管理端能进、另半个一直提示无权限」的撕裂状态，且重试按钮点击后仍是 403。
- **建议修复**：统一后端权限模型，二选一：
  1. 若设计上允许 scoped `member` 使用管理壳：让壳级共享只读端点（`/api/notifications/overview`、壳健康检查、反馈查看等）支持「`consoleRoles` **或** `eventAuthority.canEnter`」的守卫，并在业务数据层继续按 `normalizePermissions`/`eventAuthority` 过滤（不要放宽业务表写权限）。
  2. 若不允许其进完整壳：不要在 `projectEventSessionAccess` 里改 `user.consoleAccess`（保留原始 `false`），改为单独下发如 `eventWorkspaceAccess: true` 字段，让门户入口与 `/console/events` 守卫识别该字段并直接进入聚焦的活动工作区壳（不挂载依赖 `consoleAccess` 的全量导航与通知中心）。
- **防回归测试建议**：构造 `role:'member'` 且 `canEnter:true` 的真实 `sessionPayload` → `projectEventSessionAccess` 输出，跑集成/契约测试同时请求 `/api/volunteer/workflow/catalog`、`/api/notifications/overview`、`/api/console/feedback` 与 `GET /api/auth/session`，断言「前端 `hasConsoleAccess()` 为 true 时，壳内所有 `guard='session'` 页面首屏数据源均不得返回 `console_forbidden` 403」。

---

### A2. 【P1】非管理角色的报销审核人（`financePermissions` 有值但 `consoleAccess=false`）过财务 Gate 后，被壳层所有导航入口踢走

- **位置**
  - `lib/reimbursements/production-api.js:9-15`（`productionFinancePermissions` 不按 `account.role` 过滤，绑定初审/终审 `accountId` 的 `member` 同样拿到 `['initial']` 或 `['final','view']`）与 `:54`（报销 API 用 `requirePortalSession` / `requirePortalWrite` 授权，不要求 console role）
  - `lib/reimbursements/notifications.js:47-49,58-59`（发给初审/终审人的邮件内链为 `/console/reimbursements?request=…`、`/console/reimbursements/summary?activity=…`）
  - `web/components/console/gate.tsx:72-87`（`resolveFinanceConsole` 第 86 行 `user?.financePermissions?.length || hasConsoleAccess() ? true : '/me'`）与 `:11` 注释「finance assignments OR consoleAccess may enter」
  - `web/lib/console-access.ts:19-22`（`hasPermission` 对所有 scope 都要求 `hasConsoleAccess()`）
  - `public/app/console/navigation.js:3-17,30-32`
  - `web/components/console/console-nav.tsx:37,113,124,185`（品牌 Logo `/console/overview`、侧栏项、页脚 `/`）；`web/components/console/console-shell.tsx:143`（`!consoleAccess` 直接跳过健康与待办加载，健康初值 `连接中` 在 `:121`）、`:397`（面包屑「管理端」链接 `/console/overview`）；`web/components/console/console-nav.tsx:212` + `web/components/console/routes.ts:84`（移动 Dock `['/console/overview','/console/admin','/console/events']`）
  - `web/app/(console)/console/overview/page.tsx:16` 等 `guard="session"` 页面
- **触发条件**：某普通成员账号（`role: 'member'`，`consoleAccess: false`）被配置为报销初审人、终审人或补充终审人（`productionFinancePermissions` 非空）。该用户点击报销审核通知邮件里的「请在平台内完成审核」链接进入 `/console/reimbursements?request=…` 或其汇总页。
- **根因代码逻辑**：财务守卫与后端报销 API 明确采用「`financePermissions` 独立于 `consoleAccess`」模型，因此 `resolveFinanceConsole` 返回 `true` 放行，业务页正常挂载。但该路由位于 `web/app/(console)/layout.tsx:17` 的 `<ConsoleShell>` 内，壳层所有逻辑假定 `user.consoleAccess === true`：
  - `hasPermission('finance')` 第 20 行要求 `hasConsoleAccess()`，所以财务本人也看不到侧栏「财务管理」；侧栏只剩无 `scope` 的 `/console/overview`、`/console/feedback`、`/console/admin`、`/console/gallery`、`/console/agent`（`visibleConsoleSections` 对 `!s.scope` 直接放行）。
  - 这些无 `scope` 页面全部是 `guard="session"`，进入后因 `hasConsoleAccess()` 为 false 而 `verdict = '/me'`（`gate.tsx:63`），`leaveTo('/me')` 整页跳去用户个人中心。品牌 Logo、面包屑「管理端」同样指向 `/console/overview` → `/me`。
  - `loadChromeData` 第 143 行 `!consoleAccess` 直接 return，导致 `health` 永远停留在初始状态 `连接中`（`console-shell.tsx:121`），通知中心点击则 403。
- **用户可见后果**：审核人从邮件链接点进审核页，页面内容能看；但只要点侧栏任意入口、品牌 Logo、面包屑「管理端」或手机底部 Dock 快捷项，就会被直接踢出财务工作台跳回用户端 `/me`（无确认提示，未处理完的内部筛选状态丢失）。侧栏没有任何高亮项指向当前财务页，左下角健康状态永远显示「连接中」。在手机窄屏下，底部 Dock 只有两个会把他踢去 `/me` 的入口加「全部模块」（展开后同样全是会把他踢走的链接）。
- **建议修复**：财务审核工作台若为「无 console role 也可使用」的跨角色模块，应提供不依赖完整 `ConsoleShell` 财务导航假设的外壳（或给壳传入 `consoleMode: 'finance-only' | 'full'`）：在 `finance-only` 模式下只渲染财务管理内部导航 + 明确指向 `/reimbursements`（用户端报销页）或「进入用户端」的出口，隐藏 `guard="session"` 的管理端入口、健康检查与通知铃；或者明确产品决策「报销审核人必须是 `platform_admin`」并在 `productionFinancePermissions`/`resolveFinanceConsole` 同步收紧。
- **防回归测试建议**：用 `role:'member'` + `financePermissions:['initial']` 的会话渲染 `/console/reimbursements`（`ConsoleGate finance` + `ConsoleShell`），断言页面上所有指向 `/console/overview` 等 `guard="session"` 路由的可见链接数量为 0，且不存在指向当前角色进不去页面的导航；对 `role:'member'` 账号请求报销详情接口验证 200。

---

### A3. 【P1】无 `financePermissions` 的 `platform_admin` 打开财务页时，`ConsoleGate` 与 `refreshSession` 无限自续循环

- **位置**
  - `web/components/console/gate.tsx:79-83`（`if (!user?.financePermissions?.length) { await refreshSession()… }`）、`:84-86`（注释明确允许管理员进入状态页，`hasConsoleAccess()` 为 true 时返回 `true`）、`:112-134`（`run` 与 `onSessionChange(() => { void run()… })`）
  - `web/lib/api.ts:104-114`（`setSession` 第 113 行无条件遍历调用所有 listener）、`:462-469`（`refreshSession` 每次 authenticated 都调 `setSession(payload)`）
  - `web/lib/public-reads.ts:46-47`（`/api/auth/session` 不在白名单 `lifetimes` 中，`get` 直接 `return load()`，不合并并发请求）
  - 入口页面：`web/app/(console)/console/reimbursements/page.tsx:18`、`reimbursements/summary/page.tsx:19`、`reimbursements/ledger/page.tsx:19`
- **触发条件**：任意 `platform_admin`（`consoleAccess=true`）当前没有任何报销职责绑定，且非 super_admin 直通项（`financePermissions` 为 `[]`）。直接输入 URL 或从链接进入 `/console/reimbursements`（或 `/ledger`、`/summary`），停留在该页不离开。
- **根因代码逻辑**：
  1. 挂载 effect 调 `run()` → `resolveFinanceConsole()`。因 `financePermissions` 为空，调 `refreshSession()`。
  2. `/api/auth/session` 返回 200（`authenticated: true`，`financePermissions` 仍为 `[]`），`refreshSession` 调 `setSession(payload)`。
  3. `setSession` 不区分内容是否变化，同步执行 `listener(...)`（第 113 行）；`useConsoleGate` 注册的 `onSessionChange` 回调再次调用 `run()`。
  4. 新 `run()` 再次进入 `resolveFinanceConsole`，第 86 行虽然允许 `hasConsoleAccess()` 进入，但每次第 79 行仍因 `financePermissions` 为空再次调用 `refreshSession()`（没有「本会话已刷新过」记忆，也没有 in-flight Promise 去重）。
  5. 形成严格的闭环：`fetch('/api/auth/session')` → 响应 → `setSession` → 同步触发新 `run` → 再次 `fetch('/api/auth/session')`。在离开该页面前永不停止。`setStatus('allowed')` 只影响本地状态，不会阻断由 `onSessionChange` 驱动的下一轮请求。
- **用户可见后果**：页面能显示出来，但后台以接口往返速度不间断发送 `/api/auth/session` 请求（在网络面板可见瀑布持续滚动），账号菜单等订阅者每次收到新 session 对象都重渲染。与此同时，`/api/auth/session` 对非 `super_admin` 会执行 `withPersistedAvatar → eventSessionPayload → eventAuthority(session)`（`server.js:4373-4376, 883-886`），涉及账号/活动权限证据读取，单个管理员打开财务页就会造成持续的后端负载放大，影响本人后续正常操作和其他用户。
- **建议修复**：
  1. 给 `ConsoleGate` 增加按 `key`（guard + 会话指纹/已刷新标记）去重的一次性刷新语义：`financePermissions` 为空时只在挂载或权限指纹变化后的首次守卫执行刷新一次，而非每次重跑都刷新。
  2. 在 `setSession` 中仅当会话权限/用户/CSRF 等有效字段确实变化时才广播 `onSessionChange`（或至少提供 `force` 选项与去重后的比较）；并让 `run` 用递增序号忽略过期执行，避免并发 `run` 交错 `setStatus`。
  3. 对 `refreshSession` 本身做 in-flight 合并（同一时刻并发调用共享一个 Promise）。
- **防回归测试建议**：用假 `fetch`（每次返回带同一 cookie/session 的 `financePermissions:[]`）渲染 `<ConsoleGate guard="finance">`，假时钟推进 10 秒后断言 `/api/auth/session` 请求次数 `<= 2`；再模拟权限从 `[]` 变为 `['initial']` 后触发一次 session 刷新，断言守卫能正常响应一次且不进入循环。

---

### A4. 【P2】财务导航可见条件（`financePermissions.length > 0`）与财务路由 Gate 准入条件（管理员即可进）相反

- **位置**
  - `public/app/console/navigation.js:10,30-32`（`/console/reimbursements` 带 `scope:'finance'`，`visibleConsoleSections` 调 `canAccess(s.scope)`；本条目为纯原生逻辑同源）
  - `web/lib/console-access.ts:19-21`（`finance` 要求 `hasConsoleAccess()` 且 `financePermissions.length > 0`）
  - `web/components/console/console-nav.tsx:112-124`（侧栏只渲染 `visibleConsoleSections`，`activePath` 匹配不到任何可见项）、`web/components/console/command-palette.tsx:143-150`（命令面板「前往」也基于 `visibleConsoleSections(hasPermission)`）
  - `web/components/console/gate.tsx:84-86`（注释「Administrators can see the entry/status page」并放行 `hasConsoleAccess()`）
- **触发条件**：`platform_admin` 有管理端权限但没有任何财务职责分配（`financePermissions: []`）。不手动输入 URL，而是尝试从侧栏、手机菜单或 ⌘K 命令面板查找财务入口/状态页。
- **根因代码逻辑**：`visibleConsoleSections` 用 `canAccess('finance')` 过滤导航；前端的 `hasPermission('finance')` 以「当前是否有审核职责」作为可见条件。路由守卫 `resolveFinanceConsole` 却允许所有 `hasConsoleAccess()` 管理员进入（用于查看入口/状态页）。即便管理员经直接 URL 进入财务页，`activePath` 为 `/console/reimbursements` 而侧栏 `sections` 中无该项，侧栏高亮消失。
- **用户可见后果**：管理员无法在侧栏或命令面板找到「财务管理」，无法发现 Gate 为其开放的入口/状态页；直接进入页面后左侧导航当前模块定位丢失（且若同时触发 A3，还会伴随无限 session 刷新）。
- **建议修复**：让导航可见性与 gate 准入共用一个纯函数（如 `canEnterFinanceConsole(user)` = `financePermissions.length>0 || consoleAccess===true`）；若导航只想显示「有职责者的审核入口」，则在管理员中心提供显式的「财务状态页」入口，二者不要共用一个含糊的 `finance` scope 谓词。
- **防回归测试建议**：对三类用户（有财务职责的 admin、无财务职责的 admin、有财务职责的 member）分别断言 `visibleConsoleSections` 结果与 `resolveConsoleGuard({scope:'finance'})`/`resolveFinanceConsole()` 结果一致：凡 `resolveFinanceConsole` 允许进入者，均应有可见的财务入口（或明确的设计例外）。

---

### A5. 【P1】非 global 的 `events` 权限管理员收到「时长待核对」待办，点击后跳 `/console/volunteers` 整页 403

- **位置**
  - `server.js:3446-3450`（志愿时长来源只按 `when('events', … getVolunteerOverview …)` 模块 scope 读取）、`:3523-3532`（生成 `view:'services'`, `target:{kind:'hours', id}`）、`:3612-3613`（`scopeByView.services = 'events'`，只按 `events` 过滤）、`:3622-3624`（总览活动板块 `types` 含 `'时长待核对'`）
  - `public/app/console/task-route.js:5,56-68`（`services` → `/console/volunteers?hours=<id>`）
  - `web/components/console/notifications-drawer.tsx:69-77`（`go` → `router.push(target)`）
  - `web/app/(console)/console/volunteers/page.tsx:16`（`ConsoleGate guard={{ scope: 'events' }}`）
  - `web/components/console/_activity/activity-api.ts:119-128`（只把特定 503 转 `unconfigured`，403 原样抛出）、`web/components/console/_activity/volunteers-board.tsx:91-92,190`（`error` 渲染整区 `ErrorState`）
  - `lib/permissions.js:43`（`/api/volunteer` 映射 `'events'`）、`server.js:5869-5872`（`organizationEvents` 下 `scopeForConsolePath === 'events'` 一律先执行 `eventAuthority(session).assertGlobal()`）、`lib/events/organization-authority.js:46,64`（`global` 与 `assertGlobal`：非 global 抛 403 `event_scope_forbidden`，文案「此操作需要全范围活动管理角色」）、`server.js:6366-6368`（真正 handler 在守卫之后）
- **触发条件**：`organizationEvents` 为 true（生产 SeaTable）；用户是 `platform_admin`，`permissions` 包含 `events`，但在工作区名单中不是 `global` 角色（例如只有特定类别/地区的负责人或主席团类别成员）。其通知队列或总览聚合中出现「时长待核对」事项，点击通知的「处理」按钮（或总览板块入口）。
- **根因代码逻辑**：通知聚合层把 `getVolunteerOverview` 放进 `'events'` 模块权限分支，并用 `'events'` 作为 `services` 项的可见条件；前端 `/console/volunteers` 页面守卫也只查 `'events'` scope。但 `server.js` 在 `organizationEvents` 下对所有 `scopeForConsolePath(path) === 'events'` 的旧版接口（含 `/api/volunteer/overview`）**在 scope 之上再强制执行 `assertGlobal()`**。前端没有任何一层检查 `global`，因此 gate 100% 放行、接口 100% 403。
- **用户可见后果**：用户从通知点「处理」后，`NotificationsDrawer` 先关闭（`notifications-drawer.tsx:72`），跳到 `/console/volunteers?hours=…`。页面进入后请求 `/api/volunteer/overview` 收到 403，`useAsyncRegion` 设置 `data: undefined, error`，`VolunteersBoard` 主体只剩「志愿服务数据无法加载 / 此操作需要全范围活动管理角色」的 ErrorState（`volunteers-board.tsx:190`）。侧栏高亮落在「活动管理」（`navigation.js:25`），页面内两个项目 tab 只有「活动流程」和当前这个报错的「服务记录核对」（`:174-180`），没有任何「前往活动内时长审核」的替代入口，用户完全无法从该待办完成核对。
- **建议修复**：
  - 后端 `getNotificationsOverview` 生成 `services` 待办前检查 `eventAuthority(session).global`（或改按当前用户 `authority.filter` 后允许的非 global 时长队列数据源生成），不要把无权限执行的待办推给用户。
  - 若业务要求非 global 负责人处理时长，应把深链指向其有权限的活动内时长审核视图（`/console/events?event=<id>&…` 对应时长 tab），或让 `/api/volunteer/overview` 与 `/console/volunteers` 改为按 `authority.filter` 过滤的非 global 授权读取。
  - 前端通知 `go` 的目标页若返回 403，应提供回退入口（如「返回活动管理」链接按钮 `onBack`），而不只给注定失败的「重新加载」。
- **防回归测试建议**：用非 global、`permissions:['events']` 的合成角色测试 `getNotificationsOverview`：断言不产生无法访问的 `services` 链接（或链接指向其可访问的过滤后页面）；Playwright 模拟点击该通知「处理」，断言目标页不出现 403 `ErrorState`。

---

### A6. 【P1】活动日历 `sharedEntry` + `guard="session"` 放行所有管理员，后端 `/calendar` 却要求 `canEnter`；同类 `events` scope 用户总览「活动健康」403

- **位置**
  - `public/app/console/navigation.js:6`（`{ path:'/console/calendar', scope:'events', sharedEntry:true, … }`）、`:30-32`（`s.sharedEntry || …` 绕过 `canAccess('events')`；`sharedEntry` 为原生与 React 共享）
  - `web/app/(console)/console/calendar/page.tsx:8-13,19`（注释与代码均为 `guard="session"`，并假设「anyone with console access may read the calendar」）
  - `web/components/console/_activity/activity-calendar-board.tsx:35-36,83-92,182,336`（加载 `CALENDAR_ENDPOINT` `/api/volunteer/workflow/calendar`；`error` 渲染 `ErrorState`）
  - `lib/events/workflow-api.js:134-140`（`denyEntry`：无 `events` scope 时返回 `consoleScopeError('events')` 403，有 scope 但无资格时返回 `eventRoleError` 403）、`:155-156`（共享读白名单 `consoleViewer` 只含 `catalog` 和 `information`）、`:173`（其余 workflow 接口在 `!authority.canEnter` 时一律 `denyEntry()`）、`:392-393`（`/overview-activity` 与 `/calendar` handler 都在 173 行之后）
  - `lib/events/organization-authority.js:23-28,52`（`canEnter` 需要 `global`、已验证地区名单、显式策略覆盖、`legacyOrganization.categories` 或有可管理的可见活动；单纯持有 `permissions` 中 `events` 但不具备活动职务的 `platform_admin` 其 `canEnter === false`）
  - 总览侧：`web/components/console/_ops/overview-view.tsx:279,284,334-342`（`canEvents = hasPermission('events')` 为 true 即加载 `/overview-activity`）、`web/components/console/_ops/ops-api.ts:43-45`
- **触发条件**：`organizationEvents` 为 true（生产）。两类常见角色：
  - 情况 1：无 `events` scope 的纯模块管理员（如 `platform_admin` 且 `permissions:['outreach']`），在侧栏看到「活动日历」并点击。
  - 情况 2：被授予了 `events` 模块权限、但未加入任何活动负责人/主席团名单的 `platform_admin`（有 `events` scope，但 `authority.canEnter === false`），打开活动日历或在总览查看活动健康。
- **根因代码逻辑**：
  - `sharedEntry:true` 的语义本意是「跨 scope 共享浏览入口」，但 `/calendar` 后端并未放进第 156 行 `consoleViewer` 共享读白名单（该白名单只有 `/catalog` 和 `/information`，后者第 156 行允许所有 `platform_admin`），而是落在第 173 行 `if (!authority.canEnter) return denyEntry()` 之后。前端 `calendar/page.tsx:12` 的注释假设「anyone with console access may read the calendar」与后端实现直接矛盾。
  - 同理，总览用模块权限 `hasPermission('events')` 决定是否拉取 `/overview-activity`，而后端第 392 行在第 173 行 `canEnter` 检查之后，因此「有 `events` scope 但无 `canEnter` 职务」的用户被总览允许发起请求却收到 403。
- **用户可见后果**：
  - 情况 1 用户点「活动日历」进入页面后，日历网格完全不显示，页面只出现「活动日历无法加载 / 当前账号缺少 events 模块权限…」的 403 ErrorState 和一个点了也必定再报 403 的「重新加载」按钮（`activity-calendar-board.tsx:336`），没有任何「返回总览」或入口说明。
  - 情况 2 用户在总览看到「活动健康」卡一片红错（`/overview-activity` 403），日历页同样 403；而「活动管理」（`/catalog`，第 156 行允许）却能正常以只读方式打开，同一模块内自相矛盾。
- **建议修复**：先明确产品口径：
  - 若活动日历属于全管理端共享信息：后端把 `/api/volunteer/workflow/calendar` 与 `/overview-activity` 加入与 `/catalog` 一致的 `consoleViewer` 读分支，并通过 `authority.filter(payload)` 过滤（`ctx.json` 包装器已在 `:201-205` 做事件过滤，但注意 `activityOverview` 聚合统计也需按权限裁剪或仅在 `canEnter` 时展示全量统计）。
  - 若只允许 `canEnter` 用户查看：去掉 `navigation.js:6` 的 `sharedEntry:true`（使 `scope:'events'` 生效）并把日历页 guard 改回 `{ scope:'events' }`，总览 `canEvents` 同时参考会话中的活动职务资格（如 `canManageActivities` / `eventAuthority.canEnter` 投影）而非只看模块 scope。
- **防回归测试建议**：针对 `permissions:['outreach']` 的 admin 与 `permissions:['events']` 但 `canEnter:false` 的 admin，分别跑 `workflowRoutes` 的 `/calendar`、`/overview-activity` 与页面 gate 一致性测试；断言「导航可见且 gate 放行 ⟹ 首屏请求不返回 403」。

---

### A7. 【P1】`taskRoute` 仍生成旧版活动中心的 `source`/`mode`/`scope` 参数，新工作区不识别并静默打开第一条无关活动详情

- **位置**
  - `public/app/console/task-route.js:71-103`（`draft` → `?draft=`；`event` → `?event=<id>&scope=session&mode=all|trash&tab=overview`；`source` → `?source=managed:…&mode=sources&tab=overview`；`mode`/`scope` 为旧 `activity-center.js` 参数，见 `public/app/console/pages/activity-center.js:141,149`）
  - 调用方：
    - `web/components/console/notifications-drawer.tsx:71-76`（通知「处理」）
    - `web/components/console/command-palette.tsx:193-201`（命令面板业务搜索结果 `run: () => go(href)`）
    - `server.js:3517-3521`（旧版活动草稿待发布通知产生 `target:{kind:'source', id:'managed:…'}`）、`server.js:3363-3368`（全局搜索所有活动产生 `target:{kind:'event', id, mode: item['状态']==='已归档' ? 'trash' : 'all'}`）
  - React 工作区解析与回退：
    - `web/components/console/_activity/use-activity-workspace.ts:114-137`（`parseWorkspaceQuery` 只读 `draft`、`event`、`history`（值 `'1'`/`'trash'`）等，**完全不读 `source`、`mode`、`scope`**；`tab` 虽在 `:128` 存入 query，但全模块无消费者）
    - `use-activity-workspace.ts:301-306`（`buildActivityRows`：`recycling` 只收 `status === '已删除'`；非回收模式排除 `已删除` 及不满足条件的 `已归档`）、`:543-545`（`recycling` 只看 `historyMode === 'trash'`，`requested = requestedDraft || requestedEvent`）
    - `use-activity-workspace.ts:424`（`if (!next && desktop) next = available[0]?.id || ''`）、`:445-448`（`resolveSelection` 找不到目标时 `if (!rows.some(...)) next = desktop ? available[0]?.id || '' : ''`，注释写明「Silent — never an error or a 404」）
    - `use-activity-workspace.ts:713-714`（`patchWorkspaceQuery({ draft: row?.draft ? next : null, event: row?.event ? next : null })` 把 URL 的 `event` 改写成错误选中的首行 id，且原 `source`/`mode` 残留）
    - `web/components/console/_activity/workspace.tsx:526,626-631`（`row = rows.find(item => item.id === selected)`，直接以该行 `key={row.id}` 渲染 `<ActivityDetail row={row}>`）
- **触发条件**：桌面视口（`desktop === true`）下，用户执行以下任一操作：
  1. 在通知中心点击旧版 `source` 类型「活动待发布」待办的「处理」。
  2. 用 ⌘K 搜索一条状态为「已归档」的活动并点击搜索结果（`mode=trash`）。
  3. 任何传入 `kind:'source'` 或 `mode:'trash'` 目标的外部深链。
- **根因代码逻辑**：`/console/events` 现在挂载的是重构后的活动工作区（React `ActivityWorkspace`，原生 `main.js:208` 也是 `activity-management-entry.js`），URL 状态机读的是 `draft`/`event`/`history`。而共享的 `taskRoute`（及被测试锁住的 `tests/console-task-route.test.mjs:121-133,180-210`）仍按旧 `activity-center` 输出 `source`/`mode`/`scope`。
  - `kind:'source'` 链接中 `draft` 与 `event` 均为空 → `requested` 为 `''`、`explicit` 为 false → 桌面端 `resolveSelection` 第 424 行直接选 `available[0]`（列表第一条未结束活动）。
  - `mode=trash` 的已归档活动链接中 `event` 虽非空，但 `mode` 被忽略导致 `recycling=false`，该活动在非回收 `rows` 中已被过滤掉 → 第 448 行静默回退 `available[0]`。
  - 两种情况下 UI 都不提示「未找到目标」，反而把 URL 和详情面板切到另一个无关活动上。
- **用户可见后果**：用户明确点击了「活动 X 待办/归档活动 X」的搜索结果，看到的却是**完全无关的另一条活动 A 的管理详情和全部操作按钮**（URL 也变成了活动 A），没有任何“目标不存在/已切换”的提示。桌面端左侧列表还可能因筛选条件高亮在别处或不明显。若用户顺手点「修改/通知信息编辑/取消」等按钮，存在误操作其他活动的风险。移动端虽然不自动选中首行，但也只是落在未按来源过滤的普通列表里，无任何提示。
- **建议修复**：
  1. 更新 `task-route.js` 输出新工作区契约：`kind:'draft'` → `?draft=<id>`；`kind:'event'` → 普通活动 `?event=<id>`，回收/归档目标使用新工作区对应的 `history` 参数（并核对 `buildActivityRows` 对 `history=trash`/`history=1` 的状态过滤能否包含该目标）；`kind:'source'` 应映射为对应的管理源详情深链（若新版没有 source 详情，先映射到能定位对应活动/草稿的有效参数，或显式落到带搜索词的列表 `?q=…&mode=…`）。
  2. 修改 `resolveSelection`：当 URL 带显式目标（`explicit`）且该目标在 `rows` 中找不到时，**不要静默替换成 `available[0]`**，应返回空选中并给出可见提示（「未找到目标活动，可能已删除或不在当前视图」），保留用户手动选择。
  3. 同步更新 `tests/console-task-route.test.mjs`：不仅断言 URL 形状，还应把 URL 喂给真实的 `parseWorkspaceQuery` + `resolveSelection` 做端到端闭环断言，保证解析回来的选中对象就是原目标。
- **防回归测试建议**：对 `taskRoute` 生成的每一种 `target.kind`（`draft`/`event`/`source`/`hours`）构造真实目录数据，断言 `resolveSelection({ selected: parseWorkspaceQuery(url.search).draft || … })` 返回的 id 等于原目标，或显式失败提示而非首行 id；覆盖 `mode:'trash'`/`history=trash` 场景。

---

### A8. 【P2】物资 `application`/`inventory` 深链只切到 tab，不打开目标详情（深链处理逻辑遗留在未挂载的旧页面文件中）

- **位置**
  - `public/app/console/task-route.js:106-123`（`?tab=applications&application=<id>`、`?tab=inventory&inventory=<id>`）
  - 上游真实产生方：`server.js:3483-3508`（物资逾期、库存预警、物资审批通知，`view:'materials'`）、`server.js:3335-3341`（业务搜索物资申请）
  - 现行挂载页面与 React 页面：
    - `public/app/main.js:87,197` 指定 `/console/materials` 加载 `materials-preview.js`；`public/app/console/pages/materials-preview.js:629` 只读取 `context.query.get('tab')`
    - `web/components/console/_materials/materials.tsx:60-65`（只读 `tab`、`filter`、`health`）
    - `web/components/console/_materials/applications/regions.tsx:168-173`（只读 `filter`）
    - `web/components/console/_materials/stock/inventory-region.tsx:61-70`（只读 `health`、`availability`）
  - 被遗忘的旧实现与误导向测试：`public/app/console/pages/materials.js:476-483`（`openTaskTarget` 读取 `application`/`inventory`）及 `tests/material-task-target.test.mjs:6-12`（读取并测试的是 `materials.js` 而非 `materials-preview.js` 或 React 页面）
- **触发条件**：有物资权限的管理员在通知中心点击「物资审批 / 物资逾期 / 库存预警」的「处理」，或在命令面板搜索并点击某条物资借用申请。
- **根因代码逻辑**：`taskRoute` 生成的 `application`/`inventory` 查询参数只有旧版 `materials.js` 的 `openTaskTarget` 识别；而 `/console/materials` 路由（无论当前原生挂载的 `materials-preview.js` 还是 React `MaterialsConsole`）都没有实现读取并消费这两个参数的逻辑。`applications` 和 `inventory` 是合法 tab 值（`model.ts:23,215,320`），所以页面只切到了对应 tab。
- **用户可见后果**：点击「处理」后只跳到了「物资申请」或「库存台账」列表 tab，目标单据的详情 inspector 不会自动弹出，列表也不定位/不高亮目标行，不给「未找到」提示；URL 上一直残留 `application=<id>`。用户面对默认 `filter=all` 的长列表只能自己搜索用途或申请人，通知「一键直达处理」失效（若该记录刚被他人处理移出默认视图，用户更无从知晓是哪条）。
- **建议修复**：在 React `MaterialsConsole`（或两个 region 的挂载层）实现一次性深链消费：同时只接受 `application` 或 `inventory` 之一，在 `snapshot` 到达后查找目标行并调用现成的 `inspect(application)` / `showInventoryInspector`（与 `regions.tsx:201-216`、`stock/inventory-region.tsx` 中行点击同一入口），未命中显示明确提示，消费后清理对应 URL 参数。同步把测试迁到实际生效组件。
- **防回归测试建议**：Playwright 访问 `/console/materials?tab=applications&application=<真实id>` 与 `?tab=inventory&inventory=<真实id>`，断言对应 inspector 自动打开且只打开一次（刷新/切 tab 后不重复弹出），不存在 id 时显示提示而非静默。

---

### A9. 【P1】宣传管理页内第二次及以后的通知/搜索深链被永久 `handled` 锁吞掉：抽屉关了但页面毫无反应

- **位置**
  - `web/components/console/_outreach/dispatcher.tsx:143-144`（`campaignHandled`、`submissionHandled` 两个 `useState(false)`）、`:159-162`（`campaignTarget`/`submissionTarget` 计算要求 `!campaignHandled`/`!submissionHandled`）、`:164-172`（`onCampaignHandled`/`onSubmissionHandled` 把 state 置 true 并删 URL 参数）
  - `web/components/console/_outreach/pipeline/board.tsx:104`（`handled = useRef(false)`）、`:211-222`（effect：`if (!campaignTarget || !data || handled.current) return; handled.current = true; …`）
  - `web/components/console/_outreach/pipeline/public.tsx:40,52-60`（同样的 `handled` ref 一次性闸门）
  - `web/components/console/console-shell.tsx:434`（`.wsview` 的 `key` 为 `${pathname}:${refreshToken}`，**不含 query**；同 pathname 改 query 不重挂页面）
  - `web/components/console/notifications-drawer.tsx:71-76`（先 `onOpenChange(false)` 再 `router.push(target)`）
- **触发条件**：用户**已经停留在 `/console/outreach`**（宣传管理页），打开通知中心点一条 outreach 待办的「处理」（或 ⌘K 点一条 outreach 搜索结果）→ 正常打开一次目标详情。关闭该详情后**不离开 `/console/outreach`**，再次打开通知中心点击另一条 outreach 待办（从详情 A 换成详情 B）。
- **根因代码逻辑**：
  1. 第一次深链消费时，`OutreachDispatcher` 的 `campaignHandled`（或 `submissionHandled`）被 `onCampaignHandled` 置为 `true`；同时 `BoardRegion`/`PublicRegion` 内部的 `handled.current` 也置为 `true`。两者都**没有任何按 `rawCampaign`/`rawSubmission` 新值复位为 `false` 的 effect**。
  2. 第二次点击通知时，Next 客户端路由只改变 search params，`pathname` 不变，`wsview` 的 key 不变，整个 `OutreachDispatcher` 与当前 `Region` 保持挂载、状态保留。
  3. 通知抽屉执行了 `onOpenChange(false)` 把抽屉关掉，然后 `router.push` 了新 URL；但 `campaignTarget` 因 `!campaignHandled` 为 false 直接算成 `null`，即便非 null，子组件 effect 也会被 `handled.current` 拦下。`campaign` 参数还会残留在地址栏里无人清理。
- **用户可见后果**：管理员处理宣传待办的典型节奏是「点开一条 → 审核完关掉 → 再开通知中心点下一条」。第二次点「处理」时，通知抽屉正常关闭，用户回到宣传列表，**没有任何新抽屉打开、没有任何提示、列表也无定位变化**，看起来就像按钮坏掉或平台卡住。只有彻底导航离开 `/console/outreach`（去别的路由再回来）才能恢复，用户不会知道这一点。
- **建议修复**：去掉双层锁，改为「按目标值变化触发」：dispatcher 直接用 `campaign`/`submission` 查询串作为目标状态，在消费后用一次 `router.replace` 删除参数；子组件 effect 只在 `target` 非空且与上一次消费的 target id 不同（`lastHandledTargetRef.current !== target`）时执行，而不是一次性永久 `boolean/ref` 锁。目标消费后开关详情与 URL 解耦即可。
- **防回归测试建议**：在已挂载 `/console/outreach?tab=board&campaign=c1` 上先消费一次，再用模拟通知点击 `router.push('/console/outreach?tab=board&campaign=c2')`（不卸载 dispatcher），断言第二个详情抽屉打开且 `campaign` 参数被清理；`tab=public` 的 `submission` 深链做同样连续两次测试。

---

### A10. 【P1】内建管理 `tab` 不随 URL 同步且子面板深链只消费一次：通知跳转落错 tab 或完全落空

- **位置**
  - `web/components/console/_community/community-birthday.tsx:80-84`（`tab` 和 `submissionsView` 仅 `useState(() => … searchParams.get('tab'))` 初始化，组件全文 `:105-150,173-189` 没有任何 effect 在 `searchParams` 外部变化时同步 `tab`）、`:141-145`（仅 `switchTab` 改 `tab`）、`:173-181`（`InterestsRegion`/`SubmissionsRegion` 按 `tab` 条件挂载/卸载）
  - `web/components/console/_community/community-legacy.tsx:470`（`tab` 同样仅初始读取）、`:474`（`targetHandled = useRef(false)`）、`:499-519`（深链 effect 要求 `!targetHandled.current` 且按当前 `tab` 选 `kind`）、`:521-526`（`switchTab` 把 `targetHandled` 置 true 并改 query）
  - `web/components/console/_community/birthday/interests-region.tsx:140,149-163`（`targetHandled` 一次性 ref，打开目标抽屉时**不清 URL 的 `interest`**）、`web/components/console/_community/birthday/submissions-region.tsx:107,204-219`（同理，`targetHandled.current = true`）
  - `public/app/console/task-route.js:34-53`（`community` 深链生成 `/console/community?program=…&tab=interests|submissions&interest=…|submission=…`）、`server.js:3556-3600`（温暖连接投稿和参加登记待办，`program` 来自 `item.program`）
  - `web/components/console/console-shell.tsx:434`（同 pathname 改 query 不重挂页面）；`web/components/console/notifications-drawer.tsx:72,75`
- **触发条件**：用户已停留在 `/console/community`（生日祝福分支 `gate.enabled` 或 legacy 分支均可），打开通知中心点击「处理」内建待办：
  - 情形 A（跨 tab）：当前停留在「参加登记」（`tab=interests`），点击一条「温暖连接待审核」投稿（`target` 要求 `tab=submissions&submission=S`）。
  - 情形 B（同 tab 连续跳转）：已在目标 tab 上通过通知打开过一次 `interest`/`submission` 详情并关闭抽屉，再次从通知中心点另一个 `interest`/`submission`。
- **根因代码逻辑**：
  - 情形 A：`router.push` 改了 URL 上的 `tab=submissions`，但 `CommunityBirthday`/`CommunityLegacy` 的 `tab` 是独立 `useState` 且没有监听 `searchParams` 的 effect，`tab` 仍是 `'interests'`。于是 `SubmissionsRegion` 根本不挂载（或 legacy effect 第 502 行按当前 `tab` 判定 `kind='interest'`，URL 里没有 `interest` 参数而直接 return），地址栏显示 `tab=submissions` 而界面停在「参加登记」。
  - 情形 B：子面板的 `targetHandled.current` 第一次消费后永久为 true（除非把子面板卸载重挂——而 `switchTab` 又先清了参数并把当前 ref 置 true，子组件因同 tab 重选不会重挂），新 `interest`/`submission` 参数进来时 effect 第 150/206/501 行直接返回。
- **用户可见后果**：与 A9 类似但更隐蔽：点击通知「处理」后抽屉关掉，有时页面停在错误的 tab（甚至地址栏 tab 与可见分段按钮选中态不一致），有时 tab 正确但目标审核抽屉不弹。连续在内建模块里处理多条审核待办时，第二条开始频繁“点了没反应”。
- **建议修复**：将 `tab` 改为直接由 URL 派生（`const tab = normalizeTab(searchParams.get('tab'))`，`switchTab` 只写 URL），或添加受控同步 effect 处理外部 `router.push`；深链消费不要在子面板用一次即焚的 `targetHandled` ref，而应由父 dispatcher 读取 query 中的目标 id 作为 prop 下传，匹配成功打开目标、消费后清参数，目标 id 改变时重新响应。
- **防回归测试建议**：在同一挂载实例上依次执行 `router.push` 到 `?tab=interests&interest=I1` → 关闭 → `?tab=submissions&submission=S2` → 关闭 → `?tab=submissions&submission=S3`，断言每次 URL 对应 tab 激活且目标抽屉正确打开。legacy（`program=morning`）分支同样覆盖。

---

### A11. 【P1】壳层「重新加载当前页面数据」通过改 key 强重挂整页，绕过未保存离开守卫直接清空表单

- **位置**
  - `web/components/console/console-shell.tsx:245`（`refreshPage = () => setRefreshToken(token => token + 1)`）、`:412`（顶栏常驻图标按钮 `label="重新加载当前页面数据"`，`onClick={refreshPage}`）、`:432-435`（`<div className="wsview" key={`${pathname}:${refreshToken}`}>{children}</div>`）
  - `web/components/console/command-palette.tsx:152`（命令项「重新加载当前页面数据」`run: onRefresh`）与 `console-shell.tsx:460-463`（同样调 `refreshPage()`）
  - 对比已有的未保存保护链：
    - `web/components/console/_activity/detail.tsx:132-141`（draft 分支安装 `leaveGuard`，`canLeave` 在 dirty 时弹 `confirmAction`「放弃未保存的修改？」）
    - `web/components/console/_activity/use-activity-workspace.ts:736-746`（`beforeunload` 检查 `hasUnsaved()` 阻止刷新/关页）、`:748-752`（`canLeave` 调 `leaveGuardRef.current.canLeave()`）、`:754-768`（切换选中项 `select` 先 `await canLeave()`）
- **触发条件**：用户在任何带本地未保存表单状态的管理页（尤其是活动草稿 `DraftDetail`、登记总表草稿等），已经填写了多个岗位/时间段但尚未点「保存草稿」。此时点击右上角醒目的刷新图标，或按 ⌘K 执行「重新加载当前页面数据」。
- **根因代码逻辑**：`refreshPage` 只递增 `refreshToken`，直接改变 `wsview` 外层 div 的 React `key`。`key` 变化强制 React **卸载旧整棵页面子树、挂载全新实例**，完全绕过了工作区内部的 `select`/`canLeave`/`GuardedLink` 守卫，也不触发 `beforeunload`（因为这是 SPA 内部状态重挂而非浏览器卸载）。没有任何代码在 `refreshPage` 前检查 `leaveGuardRef.current?.hasUnsaved()` 或调用 `canLeave()`。
- **用户可见后果**：按钮的 aria-label 和命令面板名称都叫「重新加载当前页面数据」，用户合理预期是后台刷新一下列表数据，结果**所有未保存的输入瞬间被重置为服务器旧值，且没有任何「放弃未保存的修改？」确认框**——这与同页面切换活动、点链接、甚至刷新浏览器都会弹出确认保护的行为完全相反。长多岗位草稿一旦误点该图标即需全部重填。
- **建议修复**：将顶栏「重新加载当前页面数据」改为非破坏性的数据失效/重读（通过 context 暴露页面注册的 `softReload` 回调，页面默认执行各 `region.reload()`/`refreshDirectory()` 而不是 `key` 重挂）；若保留重挂式硬刷新，必须先 `await` 已注册的 `canLeave()`（未注册时若有通用 dirty 信号也检查），用户取消则完全不动页面。
- **防回归测试建议**：Playwright 打开活动草稿修改活动名称（不保存），点击顶栏「重新加载当前页面数据」：断言弹出「放弃未保存的修改？」确认框；点击「取消」后输入值仍保留；命令面板执行该命令同理。

---

### A12. 【P1】草稿 409 版本冲突漏过冲突识别与内联提示，版本号不刷新且没有表单内重载入口，重试永远失败

- **位置**
  - `web/components/console/_activity/draft-form.tsx:192-196`（`errorStatus` 提取 HTTP 状态码）、`:350-366`（`run` catch：`conflict` 只看两个排班冲突 code 和 `/重叠|冲突/.test(message)`；`!conflict` 时 `setFeedback(null)`；非零 `errorStatus` 不置 `uncertain`；`finally` 清 `busy`）
  - `draft-form.tsx:303-305,872-878`（内联 `feedback` 只在 `feedback` 非空时渲染并聚焦，而上面已被置为 null）
  - `draft-form.tsx:528-535`（`versionRef.current` 只在保存成功时更新）、`:550-562`（`openPreview` 也用旧 `versionRef.current`）、`:839-857`（工具条只有 活动信息查看 / 活动信息修改 / 预览并提交 / 保存草稿，没有「重新加载草稿」按钮）
  - `web/components/console/_activity/draft-detail.tsx:86,178-188,197`（`DraftDetail` 持有 `reload`，但只用于写后刷新和 `refreshError` 时展示，版本冲突时表单内拿不到重载入口）
  - 后端真实错误形状：`lib/events/workspace-drafts.js:7`（所有 `fail` 的 `code` 都是 `'activity_workspace_conflict'`）、`:14`（`checkVersion` 409 文案为 `'此草稿已提交或提交结果待核对，不能继续修改'`、`'活动已被修改，请重新加载后核对'`、`'当前阶段不能保存草稿'`）、`:86`（preview 版本不符 409 `'活动已被修改，请重新加载后核对'`）、`:94`（`'预览版本已失效，请重新预览'`）；`web/components/console/flash.tsx:34-38`（toast 7 秒自动消失）
- **触发条件**：某负责人打开草稿并停留在编辑页；另一标签页或协作者保存了该草稿（或上次请求已在服务端落库但响应丢失），使服务端 `version` 前进。用户在当前表单继续点「保存草稿」或「预览并提交」。
- **根因代码逻辑**：
  1. 后端返回 HTTP 409，但文案是「活动已被修改，请重新加载后核对」——不包含「冲突」或「重叠」字样，`code` 又是泛化的 `'activity_workspace_conflict'`（也不在代码识别的两个白名单 code 内），因此 `conflict` 为 `false`。
  2. `run` catch 执行 `setFeedback(null)` → **内联错误块不渲染，焦点也不移动**；只在 `:360` 弹一个 7 秒后消失的 toast，标题还写着「操作未完成，输入已保留」（暗示原样重试即可，实际上原样重试 100% 还会失败）。
  3. 因 `errorStatus` 为 409（非零），不会置 `uncertain`；`finally` 把 `busy` 清回 false，保存和预览按钮重新可点。
  4. `versionRef.current` 保持旧值，后端乐观并发每次 `checkVersion` 都抛 409。表单内部没有任何刷新版本号的按钮或逻辑；预览也带同一个旧 `expectedVersion` 而 409。
- **用户可见后果**：按钮看似正常，但每次点保存/预览都弹一下转瞬即逝的错误 toast 然后恢复原样，表单内没有任何红字说明「版本已过期、需要先重新加载」，也没有重载按钮。用户反复点击完全无效，形成事实上的死循环；唯一出路是自己发现「切换到别的活动再切回来」（可能触发放弃本地修改确认而丢失尚未保存的新编辑）或点壳层那个同样会丢未保存输入的顶栏强刷新图标（见 A11）。
- **建议修复**：在 `run` catch 中优先按结构化信息识别状态：`error.status === 409` 或 `code` 属于版本/并发类（后端应把冲突细分独立 code，如 `version_conflict`、`draft_already_submitted`，不要所有 400/409 共用 `activity_workspace_conflict`）：
  - 版本过期类单独进入「版本已过期」内联 `Notice` 状态（带 `role="alert"` 并聚焦），提供明确「重新加载最新草稿（保留本地副本）」按钮：重读草稿后对比展示本地改动或把本地 content 套在新 `version`/`expectedVersion` 上供用户确认保存。
  - 若 message 含「已提交或提交结果待核对」，直接切到 `DraftDetail` 的 `pending` 核对视图并触发一次 `readDraft` 重载状态，而不是继续允许编辑。
- **防回归测试建议**：模拟第一次 `saveDraft` 返回 `new ApiError('活动已被修改，请重新加载后核对', { status: 409, code: 'activity_workspace_conflict' })`，断言表单内出现可聚焦的常驻 `role=alert` 提示与「重新加载」按钮，而不是只有 toast；点击重新加载后再次保存携带服务端新 `version` 并成功。

---

### A13. 【P1】写入遇 HTTP 5xx（500/502/503）被当作「确定未写入」立即解锁重试，可能导致重复提交/不可逆状态错乱

- **位置**
  - `web/components/console/_activity/draft-form.tsx:192-196`（`errorStatus` 对 `ApiError` 返回 `error.status`，500/502/503 均为非零真值）、`:355-361`（`if (!readOnly && !errorStatus(error))` 才置 `uncertain`；5xx 走 `else` 报「操作未完成，输入已保留」）、`:362-365`（`busy` 立即复位）
  - 对比项目内已建立的正确规范 `web/components/console/_activity/uncertain-action.ts:66-73`（`const status = error instanceof ApiError ? error.status : 0; if (!status || status >= 500) { setUncertain(true); … }`）
  - 后端承认「先持久化后断链」的注释与机制：`lib/events/workflow.js:1957-1958`（明确注释 transport error 可能发生在持久化私有计划与首个远端写入之间）；`lib/events/workspace-drafts.js:14,76-83,99-101`（写入会递增版本、写入 `submission` 状态，`checkVersion` 对已有 `row.submission` 的行直接抛 409）
- **触发条件**：网关/代理上游超时后返回 502/504、服务端内部处理在写入后抛 500、或反代在响应转发阶段产生 503。例如点击「提交审核」的 `/submit` 请求在服务端已提交草稿或已建立提交流程后返回 502。
- **根因代码逻辑**：`draft-form` 的 `run` 只用 `!errorStatus(error)`（即 `status === 0`）判定「网络不确定」，把**所有 5xx 都排除在 `uncertain` 之外**。HTTP 5xx 只代表服务端或中间代理返回了错误状态码，并不代表写入没有落库（例如写库成功后触发邮件/同步步骤失败返回 500，或网关在后端完成写后才回 502）。而 `uncertain-action.ts` 已经把 `status >= 500` 统一视为可能落库的不确定写。
- **用户可见后果**：用户在收到「操作未完成，输入已保留」后立刻再点一次「保存草稿」或「提交审核」：
  - 若第一次已生成正式活动/写入 `submission`，第二次 `confirmPreview` 或 `submit` 撞 `checkVersion`（`workspace-drafts.js:14`）得到 409「此草稿已提交或提交结果待核对」——又掉进 A12 的误导循环，界面仍显示为普通未保存草稿（本地 `draft.submissionStatus` 未刷新），用户根本不知道后台其实已经提交。
  - 对非严格幂等的辅助写操作还可能造成重复外部动作（如重复审核/通知）。
- **建议修复**：与 `useUncertainAction` 对齐：写入请求（`!readOnly`）在 `!errorStatus(error) || errorStatus(error) >= 500` 时一律进入「结果待核对」状态，不直接放开原参数重发；并提供「核对提交结果/重新读取活动状态」按钮主动查询当前真实 `stage`/`version`/`submissionStatus`。后端草稿/提交接口同时返回明确独立 `code` 并保证重复请求幂等返回原结果。
- **防回归测试建议**：分别 mock `save` 与 `submit` 抛出 `status: 502` 和 `status: 0` 的 `ApiError`，断言两者行为一致：不直接把表单恢复为可盲目重试状态，而出现「结果待核对」提示与核对动作；mock 核对接口返回已提交状态后，UI 自动切到已提交详情。

---

### A14. 【P1】进入 `uncertain`（status=0 网络中断）后永不复位：按钮死锁、无常驻提示，表单字段却仍允许继续编辑

- **位置**
  - `web/components/console/_activity/draft-form.tsx:249,272`（`uncertain` state 与 `uncertainRef`；全文件只有 `:357` `setUncertain(true)`，**没有任何 `setUncertain(false)` 复位路径**）
  - `draft-form.tsx:307`（`onLockedChange?.(busy || uncertain)`）、`:344`（`if ((!canEdit && !readOnly) || busyRef.current || uncertainRef.current) return;` 所有 `run` 动作直接静默拦截）
  - `draft-form.tsx:356-358`（进入 uncertain 时只调 `notify` 警告 toast，文案「请重新加载活动确认结果，不要重复提交」）
  - `draft-form.tsx:791-792`（`confirmDisabled` 含 `uncertain`、`toolbarDisabled = busy || uncertain`）、`:840-855`（工具条按钮禁用）、`:881`（**`<fieldset disabled={!canEdit || busy}>` 漏掉了 `uncertain`**）、`:985-988,1027,1058`（岗位复制/删除、添加岗位、生成通知按钮均只受 fieldset 禁用控制，且处理函数本身不检查 `uncertain`）
  - `web/components/console/flash.tsx:34-38`（warning toast **7000ms 后自动清除**）
  - `web/components/console/_activity/draft-detail.tsx:178-189`（内联草稿分支**没有传 `onLockedChange`**，`pending` 黄条只在服务端 `draft.submissionStatus === 'pending'` 时显示；而本地 `uncertain` 时提交结果未知，`afterWrite/reload` 并未执行，`draft` 仍是旧快照 `submissionStatus` 为空）
  - `web/components/console/_activity/approval-detail.tsx:328-339,365`（抽屉 footer 保存/提交按钮受 `locked` 禁用；只有「完成」可点）
- **触发条件**：可编辑草稿的用户点击「保存草稿」或「提交审核」，请求在客户端收到响应前发生网络中断/断网/连接重置（`fetch` reject 非 AbortError → `api.ts:210` 抛 `status: 0` 的 `ApiError`），随后用户在当前页面停留超过 7 秒。
- **根因代码逻辑**：`uncertain` 设计为一次性硬锁，但实现只做了「把几个按钮 disabled + 弹一个 7 秒自动消失的 toast」，既没有持久可见的锁定原因说明，也没有在锁定状态下把表单字段一并禁用（第 881 行漏了 `uncertain`），更没有提供原地「核对结果/重新加载状态」的出口（提交按钮在 `run` 第 344 行还会被静默拦截）。内联 `DraftDetail` 的「核对提交结果」按钮（`draft-detail.tsx:164`）仅在服务端已经标记 `submissionStatus==='pending'` 时出现，对这种客户端未知的响应丢失帮不上忙。
- **用户可见后果**：7 秒 toast 消失后，用户看到的是：所有保存/预览按钮灰掉不能点，但鼠标点进文本框、改岗位、加岗位**全都还能改**，界面上没有一行字解释为什么不能保存（工具条状态字还只显示「有未保存的修改」或「已保存」）。用户会继续花费精力修改一堆根本提交不出去的内容；想恢复只能自行领悟去关掉抽屉再打开（抽屉分支）或切走活动再切回来（内联分支，可能触发放弃修改确认丢失刚才继续敲的改动）。
- **建议修复**：
  1. 为 `uncertain` 增加常驻、可聚焦的内联 `Notice tone="warning"`（`role="alert"`），写明「上次操作因网络中断结果未知，已暂停提交以防重复写入」，并提供两个明确动作按钮：「核对/重新加载最新状态」（调后端读取草稿/活动详情，对比结果后自动复位 `setUncertain(false)` 并更新 `version`）与「放弃本地重读」。
  2. 要么让 `<fieldset disabled={!canEdit || busy || uncertain}>` 及内部独立按钮同时禁用 `uncertain`（并明确提示字段已临时锁定），要么允许查看但锁定后禁止继续输入，不能出现「字段可改但所有出口死锁」的中间态。
  3. `DraftDetail` 也传入 `onLockedChange` 或自行处理本地 `uncertain` 展示「核对提交结果」。
- **防回归测试建议**：模拟 `endpoints.save` 抛出 `new ApiError('网络连接中断', { status: 0 })`，推进假时钟 8 秒让 toast 消失后断言：页面仍存在可见的「结果待核对」内联提示与「核对结果」按钮，按钮点击恢复（mock 重读返回新版本或 `canEdit`）后可重新保存；检查 fieldset 与编辑控件状态一致性。

---

### A15. 【P1】预览抽屉「返回」按钮在提交中直接 `setPreview(null)` 绕过关闭守卫，卡出正文空白的抽屉且「返回」永久失效

- **位置**
  - `web/components/console/_activity/draft-form.tsx:570-590`（`submitPreview`：`run` 开始时 `:572-573` 把 `submittingRef.current = true`、`setSubmitting(true)`；成功时 `:583` 先置 `submittingRef.current = false` 再 `:585` `setPreview(null)`）
  - `draft-form.tsx:1083-1101`（声明式 `<Drawer open={preview !== null} beforeClose={() => !submittingRef.current} onOpenChange={(open) => { if (!open) setPreview(null); }}>`；footer `<Button variant="secondary" onClick={() => setPreview(null)}>返回</Button>` —— **没有 `disabled={submitting}`，也没有调用 store controller 的关闭**）
  - `draft-form.tsx:1104-1109`（`previewContent ? … : null`；而 `:1085` 标题取 `preview?.confirmable ? '完整活动预览' : '活动信息'`，`:1096` 提交按钮只在 `preview?.confirmable` 时渲染）
  - `web/components/ui/overlay/declarative.tsx:39-69`（`props.open` 变 false 时 effect 调 `void controller.close().then(...)`；被拒关时 `controllerRef.current` 保留非 null；`:40-41` 下次 `open` 为 true 时 `if (controllerRef.current) return`；`onOpenChange(false)` 只由 store 的 `onClose` 回调触发 `:55-59`）
  - `web/components/ui/overlay/store.ts:131-142`（`requestClose` 在 `beforeClose` 不等于 `true` 时返回 false，不执行 `teardown`，不触发 `entry.onClose`）
- **触发条件**：用户打开「预览并提交」，在预览抽屉里点击「提交审核」，提交请求尚未完成时（`busy`/`submitting` 为 true，`确认发布/提交审核` 按钮虽已禁用，但「返回」按钮仍可点）点击左下/底部的「返回」按钮。
- **根因代码逻辑**：
  1. 点击「返回」直接执行 React state setter `setPreview(null)`，不走 store 的 `requestClose`，因此 `beforeClose` 此刻根本没有机会阻止这次 state 修改。
  2. React 立即重渲染：`preview` 已是 null → 传给 `<Drawer>` 的 `open` 为 false，同时 children 变成 `null`（因为 `previewContent` undefined）、title 变成「活动信息」、footer 里只剩一个「返回」按钮（`提交审核` 按钮消失）。`useOverlayBridge` 的 `setBody`/`setFooter`/`setHeader` effect 把这些空内容推给了仍然开着的 store entry。
  3. 桥接层 `props.open` 变 false 后调用 `controller.close()`，store 检查 `beforeClose` 读到 `submittingRef.current === true` 而**拒绝关闭**（返回 false），因此不触发 `onClose`，抽屉继续显示在屏幕上，但里面已经什么都没有了。
  4. 之后提交正常结束：成功分支先把 `submittingRef.current` 设 false，再调 `setPreview(null)`——由于 React 的 `preview` **早已经是 null**，`Object.is` 相同导致 React 直接 bail out，不触发任何渲染或桥接 effect；失败分支也不会再设 `preview`。结果 `beforeClose` 虽已放行，但界面上那个「返回」按钮仍只调 `setPreview(null)`（又是 no-op），点击永远无效。
- **用户可见后果**：用户点提交后想收起预览，抽屉瞬间变成只剩标题「活动信息」和页脚一个「返回」按钮的**空白大抽屉**，提交按钮消失，看起来像是提交被取消或页面崩了。等后台提交完成（甚至已经在后台创建了正式活动），用户点「返回」依然毫无反应。此时只有按 `Esc`、点击遮罩或点右上角关闭图标（走 store `requestClose`）才能关掉这个僵尸抽屉；若用户在卡点期间去别的页面重复操作草稿，可能撞见「草稿已提交」或重复状态困惑。
- **建议修复**：
  - 所有声明式 Drawer/Modal 的 footer「返回/取消/完成」按钮必须统一通过 `controller.close()`（或 store 的关闭请求）关闭，而不是直接修改 `open` state；声明式桥接层确保只有 store `onClose` 回调后才把 `open` 置 false（或把「返回」改为先调 `requestClose`，被拒时不改 React state）。
  - 同时给预览抽屉「返回」加上 `disabled={submitting}`，在 `beforeClose` 拒绝或提交中给用户可见提示（如按钮显示 loading「提交中…」）。
  - 修复 `declarative.tsx` 桥接健壮性：当 `open` prop 为 false 且 `controller.close()` 返回 `false` 被拒时，若内部状态由 `onOpenChange` 受控，应回滚（重新以 `open=true` 对齐内部状态，或保证 `beforeClose`/`closeGuard` 拒绝时 body 不会先被外部 state 清空）。
- **防回归测试建议**：组件测试中渲染预览抽屉并 mock `confirmPreview`/`submit` 为可控 deferred Promise；点「提交审核」后立即点「返回」，断言：抽屉正文和标题不消失，若设计禁用返回则按钮处于 disabled；在 Promise resolve 后断言抽屉最终按预期关闭且 store `entries` 中无残留空 entry。

---

### A16. 【P2】`pristine` 与 `saved` 双基线分裂残留：徽章与离开守卫结论相反；`confirmDisabled` 与提交守卫不一致时「提交审核」可点却静默 return

- **位置**
  - `web/components/console/_activity/draft-form.tsx:286-289`（`dirty = content !== pristine`，注释已承认自动改动推进 `pristine` 而不推进服务端 `saved`，因此新增 `unsaved = content !== saved`）、`:859-861`（徽章使用 `unsaved`）
  - `draft-form.tsx:314-330`（`commit`：`automatic && !manualRef.current` 时推进 `pristineRef`/`setPristine`，但不改 `saved`；`:329` 置 `previewStale(true)`）
  - `draft-form.tsx:324-327,408-444,467-472`（挂载 effect 调用 `refreshPeople()`，`reset` 默认 false → `ownerId` 为真时自动回填 `projectOwnerId`/`responsibleId`/`responsibleIds`/`reviewerIds` 并以 `{ automatic: !reset }` 即 `automatic:true` 调 `commit`；注意 `ownerId = initial.ownerId || content.projectOwnerId`，`initial.ownerId` 来自草稿记录创建者 `row.ownerId`，见 `draft-detail.tsx:74` 与 `workspace-drafts.js:15`，若历史草稿 `content.bookingMode` 等自动回填值不同即改变 `content`）
  - `draft-form.tsx:301`（`onDirtyChange` 用 `pristineRef.current`）、`:725`（`hasUnsaved` 用 `pristineRef.current`）
  - 离开守卫消费：`web/components/console/_activity/detail.tsx:134-138`（`canLeave: !dirtyRef.current || confirmAction(...)`）、`web/components/console/_activity/use-activity-workspace.ts:740`（`beforeunload` 看 `leaveGuardRef.current?.hasUnsaved()`）
  - 提交门禁分裂：`draft-form.tsx:791`（`confirmDisabled` 用 **`dirty`**）、`:554`（`openPreview` 检查 **`savedRef.current`**）、`:571`（`submitPreview` 第一行 `if (JSON.stringify(contentRef.current) !== savedRef.current) return;` —— **裸 `return`，无任何 notify/feedback**）、`:365`（`openPreview` 的 `run` finally 无条件 `setPreviewStale(false)`）
- **触发条件**：`automatic` 自动回填把 `content` 改到与 `saved` 不同（例如历史草稿 `content.projectOwnerId` 为空或与 `initial.ownerId` 不一致、`responsibleIds` 顺序/集合需归一）的挂载实例上：
  - 常态后果：徽章立刻显示「有未保存的修改」，但离开守卫 `hasUnsaved`/`dirty` 认为没脏。
  - 按钮静默失效时序：用户在该自动回填网络请求尚未完成时立即点「预览并提交」（此刻 `content === saved` 通过 `:554` 检查，`busy` 置 true 发起 `endpoints.preview`）→ 自动回填在 `endpoints.preview` 响应前完成并 `commit(automatic:true)`（`content` 变为新值、`pristine` 同步推进使 `dirty=false`）→ `endpoints.preview` 随后返回且服务端 `preview.data.errors` 为空（旧内容本身校验无误）→ `run` finally `:365` 把 `previewStale` 清回 false。
- **根因代码逻辑**：51f4d1e7 只把视觉徽章从 `dirty`（`pristine` 基线）改成了 `unsaved`（`saved` 基线），却没有同步 `onDirtyChange`、`hasUnsaved`（离开守卫）和 `confirmDisabled`。于是出现了两套互相矛盾的「有没有未保存内容」判定；且 `submitPreview` 第 571 行在发现与 `saved` 不一致时**选择静默 return**，而不是提示或禁用按钮，将状态矛盾直接变成「可点击按钮点不动且无提示」。
- **用户可见后果**：
  - 常态：界面顶部明确写着「有未保存的修改」，用户切换活动或刷新浏览器却**不会弹出放弃修改确认**（守卫认为没修改），直接离开。
  - 特定响应顺序下：预览抽屉打开，「提交审核」按钮处于**可点击的启用状态**，用户点一次、点十次都毫无反应——不弹 toast、不出错误、不关抽屉、按钮不变灰，用户彻底卡在预览弹窗里不知道发生了什么。
- **建议修复**：把 `saved`（服务端已持有内容的 JSON 快照）确立为**唯一**的 dirty/未保存判定来源：`dirty`/`hasUnsaved`/`onDirtyChange`/`confirmDisabled` 统一改为 `JSON.stringify(content) !== saved`（或独立维护 `contentDirty` 只用于判断「自上次本地编辑后是否改动」，提交门禁一律看 `unsaved`）。同时把 `:571` 的裸 `return` 改为显式兜底：若发生不一致，关闭预览或刷新预览并 `notify` 提示「草稿已变更，请重新预览」，绝不能静默吞掉点击。`openPreview` finally 也只在内容未变化时清 `previewStale`。
- **防回归测试建议**：构造 `initial.ownerId` 与 `initial.content.projectOwnerId` 不同或自动回填会改变 `responsibleIds` 的草稿，断言自动回填完成后 `hasUnsaved()`、`onDirtyChange` 与徽章文案一致为未保存；用可控 deferred Promise 按「先 `loadProjectPeopleOptions`、后 `endpoints.preview`」顺序 resolve，断言「提交审核」按钮禁用，或在点击时给出明确提示且绝不静默无反应。

---

### A17. 【P2】草稿 Tier A 校验失败（`blocking`）只显示在表单顶部且不聚焦/不滚动，抽屉底部保存时错误完全在视口外

- **位置**
  - `web/components/console/_activity/draft-form.tsx:303-305`（只有 `feedback` 变化时才 `feedbackRef.current?.focus()`，没有针对 `blocking` 的 ref 或 effect）、`:330`（任意字段 `commit` 都执行 `setBlocking(null)`）
  - `draft-form.tsx:518-527`（`save` 内 `normalizeWorkspaceDraft` throw 被就地 catch，`setBlocking(...)` 后 `return`——外层 `run` 视为正常完成，`:349` 还会 `setFeedback(null)`，**不调用 `notify`**；由于同步返回 microtask 即 `setBusy(false)`，React 批处理后 `busy` 连一帧 loading 都不会显示）
  - `draft-form.tsx:865-871`（`blocking` Notice 渲染在整个表单最顶部、工具条之下，普通 `<div>` 无 `ref`/`tabIndex`）；对比下方 `feedback` 块 `:872-878` 专门做了 `ref={feedbackRef}` + `tabIndex={-1}`
  - `draft-form.tsx:791` 及 `:1106-1107`（Tier B 预览校验错误 `preview.data.errors` 渲染在 `<ActivityInformationPreview>` 整块长预览内容**下方**，而 `confirmDisabled` 因 `errors.length > 0` 禁用提交按钮，打开抽屉时也无滚动/聚焦到错误汇总）
  - 外部按钮触发点：`draft-form.tsx:168,183,730` 与 `web/components/console/_activity/approval-detail.tsx:327-343`（`ApprovalEditBody` 用 `openDrawer` 挂载，`setFooter` 把「保存修改」「预览并提交」固定在抽屉底部；`:333` `formRef.current?.save()`）
- **触发条件**：用户在草稿表单中把名称清空（`normalizeWorkspaceDraft` 要求 `name` 非空，`public/app/shared/activity-workspace.js:67`）、把弹性名额填成 `>10`（`:54`）或字段超过最大长度后，在「修改退回/待审批活动」抽屉里滚动到底部区域（或直接用抽屉底部固定 footer），点击底部「保存修改」。或者在预览抽屉里遇到错误汇总位于长预览下方。
- **根因代码逻辑**：Tier A 校验失败的路径没有复用 `feedback` 的焦点管理，只设置了 `blocking` 文本；它既没有滚动 `rootRef`/`blocking` 元素进视口，也没有聚焦到出错字段（`nameRef` 等），还没有 toast/alert 播报可见性兜底。`commit` 又在任何字段变化时直接 `setBlocking(null)`——用户在底部随便改一个字，顶部的错误提示就消失了，即使真正错误并未修正。
- **用户可见后果**：在审批修改抽屉里，用户视线停留在底部 footer 和刚编辑的底部字段附近。点击「保存修改」后：按钮不转圈、不弹 toast、不移动焦点、不滚动，屏幕上一切如常——错误横幅其实在抽屉内容滚动区的最上方被遮在视口外。用户会反复点击「保存修改」，误以为保存按钮坏了；即便滚上去看到红条，在别的字段改一个字红条也会立刻消失。预览抽屉里错误列表在 `ActivityInformationPreview` 下方，多岗位长内容时用户也看不到为什么「提交审核」被禁用。
- **建议修复**：
  - 给 `blocking` 容器加 `ref` + `tabIndex={-1}` + `role="alert"`，设置后在 `useEffect` 中 `scrollIntoView({ block: 'nearest' })` 并 `.focus()`（最好同时映射常见校验 key 聚焦到对应 `FieldHandle`，如缺名称聚焦 `nameRef`）。
  - 不要在 `commit` 里无条件清空所有 `blocking`（或仅在修改了报错对应字段/重新点击保存时重算）；至少在抽屉场景同时 `notify` 一条错误提示兜底。
  - 预览抽屉打开时若有 `preview.data.errors.length`，把校验错误汇总放到预览抽屉正文**顶部**（或顶部+底部各一份），聚焦错误汇总，并提供点击错误项定位到对应表单项的引导。
- **防回归测试建议**：在 `ApprovalEditBody` 场景 mock `formRef` 外部 footer 触发 `save()`，令 `content.name = ''`，断言错误 Notice 被聚焦且 `scrollIntoView` 被调用、同时有可见错误提示；修改非错误字段后错误提示按设计保持或重算，不会无故消失。多岗位预览含 `errors` 时断言错误 Notice 位于预览内容前部或已自动滚入视口。

---

### A18. 【P2】`useAsyncRegion` 重试期间不清除旧 `error` 也不合并/中止请求：错误条与骨架并存、按钮无 loading，连点放大后端重读

- **位置**
  - `web/components/ui/async-region.tsx:65-86`（`reload` 第 69 行 `setState(previous => ({ ...previous, loading: true, started: true, refreshError: null }))` **未清除 `error`**；`load` 上下文类型 `:36` 只有 `{ fresh: boolean }`，无 `AbortSignal`；`sequence` 守卫只在 `:72,76` 丢弃结果，不能阻止服务端已执行的读取）；`:108-121`（`AsyncRegion` 同时渲染 `:112` `region.loading && !region.loaded` 骨架与 `:114` `region.error ? <ErrorState onRetry={region.reload}>`）
  - `web/components/ui/error-state.tsx:49-55`（`ErrorState` 的「重新加载」按钮没有 `loading` 或 `disabled` 属性）
  - 具体受影响的页面模式：
    - 早退 `if (error) return <ErrorState …>`：`web/components/console/_activity/draft-detail.tsx:149-156`、`approval-detail.tsx:166-171`（重试时 `error` 仍为真 → 永远走第一行 return，**连骨架都不显示**，整屏一直停在旧红错上直到请求完成或超时）
    - 骨架与错误同框：`web/components/console/_materials/materials.tsx:110-115,165`、`web/components/console/_activity/volunteers-board.tsx:183-190`、`notifications-drawer.tsx:115,150`
    - 读取预算上限 `web/lib/api.ts:277,289-325`（外层 12s deadline，意味着慢请求下用户要面对长达十几秒“没有任何变化”的旧错误框）
- **触发条件**：任何首次加载或致命 403/网络失败后显示 `ErrorState` 的区域，用户点击「重新加载」发起重试，尤其是接口响应较慢（数秒到 12s）或用户以为没点上而连续点击多次。
- **根因代码逻辑**：`useAsyncRegion` 在成功或失败落地前保留旧 `error` 状态，消费方要么按 `region.error` 继续渲染旧错误框、要么像 `DraftDetail`/`ApprovalDetail` 那样 `if (error) return` 把加载骨架分支短路掉。同时每次调用 `region.reload()` 都会新起一个独立的 `load()` Promise（不检查是否已有同一轮请求在飞、不通过 `AbortController` 取消上一轮），仅靠响应到达后的序号比较丢弃过期结果——服务端的多次完整查询（例如 `DraftDetail` 并行读草稿+能力，`ApprovalDetail` 并行读详情+workspace-content）照样执行。
- **用户可见后果**：点「重新加载」后界面没有任何“正在重试”的反馈：重试按钮不变灰也不转圈，页面上红彤彤的「加载失败」错误原样挂着（部分页面还同时挂着加载骨架，自相矛盾）。等待十几秒超时或连点 4~5 次「重新加载」，会在后台制造 4~5 倍并发的重读请求（尤其活动目录/草稿/材料聚合是重接口），服务器更慢，用户更容易继续狂点。
- **建议修复**：`reload` 开始时对致命重试（`!loadedRef.current` 或已有 `error`）清除旧 `error`（保留数据刷新路径不动 `data`），让消费方自然进入 `loading` 骨架/忙碌分支；给 hook 增加每次 `reload` 的 `AbortController`（传给 `load({ fresh, signal })`，由 `api.ts` 的 `options.signal` 接收）或在 hook 内对进行中的 `reload` 做复用/去重；`ErrorState` 支持 `retrying` 状态（按钮 `loading` + `disabled`）。修改 `DraftDetail`/`ApprovalDetail` 早退顺序为「有 `data` 时优先展示数据 + `refreshError`，无 `data` 且 `loading` 时显示骨架，最后才显示 `error`」。
- **防回归测试建议**：组件测试 mock 首次 `load` reject、第二次返回 pending Promise，点击「重新加载」后断言旧 `role="alert"` 消失（或重试按钮 `disabled`/`aria-busy` 且显示 loading），不重复渲染旧错误；连续调用三次 `reload` 验证底层请求合并或前两次 signal 被 abort。

---

### A19. 【P2】`api.ts` 对所有 HTTP 401 无差别 `setSession(null)`：已登录输错邮箱验证码（`invalid_code`）触发全局假登出广播与壳状态重置

- **位置**
  - `web/lib/api.ts:228-231`（`if (response.status === 401) { assertReadSession(options); if (revision === sessionRevision) setSession(null); }`；`executeBlob` 同样在 `:401` 对任何 401 `setSession(null)`）、`:104-113`（`setSession(null)` 清空 `user`、`csrfToken`、`authenticated=false`，自增 `sessionRevision` 并通知全部监听器）、`:199`（写请求仅当 `state.csrfToken` 非空才附带 `X-CSRF-Token`）
  - 后端非会话失效类 401 真实存在：
    - `lib/identity/api.js:135-147`（`checkCode` 验证码错误返回 401，`code: 'invalid_code'`）
    - `lib/identity/api.js:268-270`（`/api/auth/change-password` 先 `requireSession` 要求已登录）、`:175`（路由注册）、`:302-304`（校验新密码格式及非原密码后，调用 `checkCode` 校验当前账号改密验证码）
    - 其它非登录会话 401：`lib/identity/api.js:243`（`registration_password_mismatch` 401）
  - 前端监听器连锁反应：
    - `web/components/portal/gate.tsx:67-72,85-87`（`onSessionChange` 重跑 `run()`，触发 `ensureSession` → `readPortalRouteSession` → `GET /api/auth/session`；`run` 期间不把 status 置回 checking，故表单通常不立刻卸载）
    - `web/components/shell/portal-shell.tsx:57-60`（`onSessionChange` 更新 header session）
    - `web/components/shell/profile-reminder.tsx:23-27,44-46`（未认证时清空 reminder，恢复后再请求资料）
    - 管理端若发生同类 401：`web/components/console/console-shell.tsx:172-186`（`sessionKey` 变化时 `setPaletteOpen(false)`、`setInspector(null)`、`setTodos(null)`、`scrollState.current.clear()`）、`web/components/ui/async-region.tsx:78`（收到该 401 也会清空所在区域全部已加载数据）
- **触发条件**：已登录用户在 `/change-password` 点击「获取验证码」，在输入 6 位验证码时输错（如把 `8` 看成 `3`；服务端允许前 4 次返回 401，第 5 次才锁到 429），输入符合密码策略且不等于旧密码的新密码后提交 `/api/auth/change-password`（避免先走 `:302-303` 的密码策略/原密码拦截）。服务端此时返回 `{ ok:false, code:'invalid_code', message:'验证码错误…' }` 且 HTTP 状态 401，但**用户的登录 cookie 在服务端仍然完全有效，服务端并未销毁 session**。
- **根因代码逻辑**：前端网络层把「HTTP 401」与「登录会话已失效/不存在（`login_required`）」画等号。后端使用 401 表达「业务验证码错误」与「未登录会话失效」两种完全不同的语义，前端不分 `code` 一律执行本地登出。虽然几秒后的 `refreshSession` 读到有效 cookie 能把 session 恢复回来，但中间已经同步广播了一次完整的“用户已退出、CSRF 为 null”状态。
- **用户可见后果**：输错一次改密验证码后，除正常看到「验证码错误」文案外，还会经历一次全局假登出抖动：门户顶栏账号态瞬间变未登录再恢复、资料提醒清空重拉；这期间 CSRF token 被清空，若用户此时（或其它后台并发请求正好此刻发出写操作）发起提交，会因为不带 CSRF 头吃到额外的 403 `csrf_failed`（再触发 `api.ts:220-226` 的 CSRF 刷新重试链）；若恢复请求 `/api/auth/session` 恰好碰上网络抖动失败，页面表单的本地 session 就停在 `null`（用户以为自己被莫名登出/后续操作莫名失败）。在管理端场景中同类 401 还会直接关掉已打开的 Inspector、清空所有页面滚动位置记忆并清空表格数据（因 `useAsyncRegion` 遇 401 清数据）。
- **建议修复**：
  1. 后端规范化 401 语义：会话无效统一返回 401 + `code: 'login_required'`（或 `session_expired`/`account_unavailable`），业务校验失败（验证码错误、密码不匹配）改用 `400`/`422`（语义最准确）或带明确业务 `code`。
  2. 前端 `api.ts` 在 `response.status === 401` 时检查响应 JSON 的 `code`：只对会话失效类 code（如 `login_required`、`session_expired`、`account_unavailable`）执行 `setSession(null)`；其它 401 只抛出携带原始 `code` 的 `ApiError` 交给表单显示错误，绝不清全局会话和 CSRF。
- **防回归测试建议**：mock `POST /api/auth/change-password` 返回 401 `{ code:'invalid_code', message:'验证码错误' }`，断言 `getSessionState().authenticated` 保持 `true`、`csrfToken` 不变、`onSessionChange` 监听计数为 0，且 `/api/auth/session` 不被额外触发；再 mock 401 `{ code:'login_required' }` 断言正常触发清会话与登出门控。

---

### 高风险疑点（1 条，需运行验证）

### B1. 【P1，高风险疑点（需运行验证）】写请求无客户端超时与取消兜底，上游挂起时 `busy` 永久锁定表单/抽屉关闭与整容器 `inert`

- **位置**
  - `web/lib/api.ts:337-351`（注释明确「Writes go straight through」，非 GET/HEAD 请求不进入 `timedRead` 的 12s 预算，直接 `performRequest`；`executeRequest` 在 `:186,191` 只使用调用方传入的 `options.signal`，没有内部超时 controller）
  - 调用方均未传 `signal`：`web/components/console/_activity/draft-api.ts:121-138`（草稿 `saveDraft`/`previewDraft`/`confirmDraftPreview`/`submitDraft` 的 `request` 调用均只传 `method`/`body`）、`web/components/console/_ops/agent-api.ts:145-149,227-232`
  - `draft-form.tsx:341-368`（`run` 在 `await action()` 悬挂期间不会执行 `:362-365` 的 `finally` 复位）、`:792,881`（`busy` 为 true 时工具条和整个 `fieldset` 禁用）、`draft-form.tsx:726`（`isSaving` 返回 `busyRef.current`）
  - `web/components/console/_activity/approval-detail.tsx:297-301,328-335`（`useDrawerDraft` 的 `isBusy` 绑定到 `isSaving`；footer「完成」按钮未 disabled、无 loading，`onClick={() => void controller.close()}`）
  - `web/components/ui/overlay/draft.ts:69-71`（`protectDrawerDraft` 的 `canLeave` 第一行 `if (isBusy()) return false;` —— **静默拒绝关闭，不弹确认框、不 toast**）
  - `web/components/console/_ops/agent-view.tsx:267-286`（`perform` 的 `busy`）、`:676`（整段工作区 `<div className="stack-6" aria-busy={busy || undefined} inert={busy || undefined}>`）
- **触发条件（为什么标为“疑点”）**：客户端只在网络层收到响应或底层 TCP 报错时才 settle。若后端/SeaTable SDK 对写请求自身**没有较短的超时**、或上游连接处于“连接未断但长时间无响应”的半挂起状态，而生产网关 `proxy_read_timeout` 又较长（仓库注释 `lib/attachment/box.js:43` 提到生产 Box 网关 `proxy_read_timeout` 为 180s），则客户端 `busy` 会持续锁定直到上游/网关真正断开（可能数十秒到数分钟，极端网络黑洞下更久）。需要通过运行时压测/故障注入确认真实上游写超时上限与网关断链时间；一旦请求在指定窗口内悬挂，以下卡死链路是代码逻辑确定的。
- **根因代码逻辑**：写请求为了不误杀已到达服务端的写而刻意不加超时（设计初衷合理），但前端没有在**不中止底层写**的前提下提供「超时后进入不确定态并解锁界面」的看门狗。结果 `busy` 完全等同于「界面冻结」：
  - 在 `ApprovalEditBody` 修改抽屉中，「保存修改」被 `locked` 禁用，用户改点「完成」想退出抽屉：「完成」按钮外观正常（没有 loading、没有 disabled），但 `controller.close()` 走 `requestClose` → `protectDrawerDraft` 第 70 行 `isBusy()` 返回 true → 直接 return false。不弹「正在保存中」提示，抽屉纹丝不动。
  - 在 `AgentView` 中，`inert={busy}` 直接把整个操作区从交互与焦点树中抹掉。
- **用户可见后果（在悬挂窗口内确定发生）**：写入卡住期间，用户在修改抽屉里点什么都没反应：字段灰、保存灰、点「完成」也毫无反应且无解释，像是整个弹窗死机；在助手页整个主工作区不可点。若用户等不及直接关浏览器标签或点浏览器后退，`beforeunload`/路由离开又可能被拦截或导致不确定写状态丢失上下文。若最终网关返回 504，草稿表单又会落入 A13（把 504 当确定失败解锁重试）。
- **建议修复**：写请求继续保持「不盲目自动重发」，但引入「UI 看门狗超时（如 15~20s）」：到达阈值仍未 settle 时，**不假定写失败**，而是把状态切换为与 A14 一致的「结果待核对」（解除整页 `inert`、允许用户离开或关闭抽屉并明确提示，同时提供一个「核对这次操作结果」按钮去查询权威状态）；同时在 `protectDrawerDraft` 因 `isBusy` 拒绝关闭时至少 `notify` 一条「正在提交，请稍候或选择后台继续等待」并给「完成」按钮显示忙碌反馈。
- **防回归测试建议**：用永不 resolve（或 60s 后才 resolve）的 `save` Promise 做故障注入测试，验证：
  - 20s（或设定阈值）后界面自动进入「结果待核对」而不是无限 `busy`，用户可正常关闭抽屉/离开且出现核对入口；
  - 若关闭被拒（在阈值前），「完成」按钮有可见忙碌反馈或提示，而不是静默无响应；
  - 迟到的旧请求 resolve/reject 不会覆盖已进入「核对后」的新状态。

---

### 修复优先级建议（面向“无法操作/中断”止损）

1. **第一批（投入小、立刻止住恶性循环与数据丢失/错改）**：A3（财务 gate 无限刷新）、A11（壳强刷新绕过守卫丢草稿）、A15（预览返回绕过守卫卡空白）、A7（深链静默落到第一条错误活动上）。
2. **第二批（消除确定性“无权限/403 墙”）**：A1（member `consoleAccess` 投影与 `requireConsoleAccess` 分裂）、A2（非 admin 财务审核人被壳导航踢走）、A5（非 global 时长待办跳 `assertGlobal` 页 403）、A6（日历 `sharedEntry` 与 `/calendar` `canEnter` 不一致）。
3. **第三批（修复草稿写状态机与校验反馈）**：A12（409 版本冲突死循环）、A13（5xx 盲目重试）、A14（`uncertain` 死锁与可编辑输入矛盾）、A16/A17（基线统一与错误聚焦），并用同一套「可重读核对 + 持久内联提示 + 显式 `controller.close`」收敛。
4. **第四批（通知/深链一致性与体验）**：A9、A10（去掉一次性 `handled` 锁，改由 URL 目标值驱动）、A8（物资深链定位）、A4（财务导航与 gate 谓词统一），以及 A18/A19（重试与 401 语义收敛）。

---

## 专项二：业务状态机与数据一致性

- 仓库：`/Users/laurantwang/Documents/ChatGPT/NJURedCross`（只读审计，未修改仓库文件）
- 审计基点：`main` `345508ea`（含近期修复 `eb77de2a`、`7b9237ad`）
- 主题：活动全生命周期状态机与岗位/字段一致性、乐观锁/409 恢复、幂等与并发/display-reads 缓存、CSRF/Origin/Session、导出下载接口与前端处理
- 条目统计：共 **17 条**（**P1 7 条、P2 10 条**；其中 **16 条为代码逻辑已核实的问题**——含第 12、17 条两条代码缺陷确定但后果需特定时序/窗口触发的条目，另 **1 条为条件触发的高风险疑点**，即第 14 条 Origin/反代场景）

---

### 活动全生命周期状态机与岗位/字段一致性

#### [P1｜已确认缺陷] 退回时长初审把终审状态写成 `'reviewing'`，实际状态为 `'review'`：终审已开始仍可退回初审，且旧 `FINAL:` 明细会静默覆盖新初审结果

- **证据（`文件:行`）**
  - `lib/events/running-review.js:355`：`if(['reviewing','exported'].includes(c.finalHours?.status))throw fail(409,'终审已开始或已完成，不能退回初审');`
  - 终审实际写入的状态只有 `'review'` 与 `'exported'`：`lib/events/final-hours.js:381`（`ctx.c.finalHours={status:'review',...}`）、`lib/events/final-hours.js:399`、`:403`、`:495`（`status:'exported'`）。全仓没有任何代码给 `finalHours.status` 写过 `'reviewing'`。
  - 退回初审直接放行并把初审改回草稿：`lib/events/running-review.js:364-366`（`status:'draft'`，仅删 `submittedAt`/`previewToken`，保留旧 `sourceDigest` 等，不动 `c.finalHours`）。
  - 退回期间终审接口全部 409：`lib/events/final-hours.js:142`（要求 `c.runningReview?.status==='submitted'`，否则抛 `409 活动尚未提交时长审核`）。
  - 初审重新提交后，终审组装行时仍用旧 `FINAL:` 台账覆盖新初审值：`lib/events/final-hours.js:152`（`previousOf` 优先取 `finalRows`）、`:232-236`（先以新初审 `original` 组装 `serviceHours/decision/...`，随后 `if(previous)for(const key of editKeys)row[key]=previous[key]` 把 `serviceHours/trainingHours/travelHours/decision/reason/evidenceChecked/...` 全部改回旧终审值；`editKeys` 见 `lib/events/final-hours.js:13`）。
  - 前端入口恰好开在「时长审核」阶段：`public/app/console/pages/activity-workspace-page.js:470`（`row.stage==='时长审核'` 即显示「重新打开初审」）、`:478`（调 `running-reopen`），以及 `web/components/console/_activity/removal-dialog.tsx:397`。后端授权只要求项目内任一目标通过 `assertHoursRecorder`（`lib/events/running-review.js:361`），负责人即可触发。
- **触发条件**：项目初审已提交进入终审阶段，主席团已保存过一次终审明细或补录（`c.finalHours.status === 'review'`，或已有 `FINAL:` 台账行但配置状态未更新时同样漏拦明细覆盖），负责人通过「更多操作 → 重新打开初审」退回初审并重新编辑、提交。
- **根因**：状态枚举字面量拼写错误（`'reviewing'` vs `'review'`），且退回初审未同步作废或隔离已存在的 `FINAL:` 终审草稿明细；终审 `rootRows` 无条件用旧 `FINAL:` 明细覆盖新初审值。
- **用户影响**：
  1. 本该拦截的「终审已开始不能退回初审」完全失效，负责人可把主席团正在审的项目打回初审草稿；在重新提交前，主席团的终审页持续报 409 无法打开。
  2. 更隐蔽的是重新提交后，负责人在重开初审里改好的时长或「不通过」结论，会被重开前保存的旧 `FINAL:` 明细覆盖回去，界面无明显提示，终审可能按旧数值导出归档。
- **严重度**：P1
- **建议修复**：
  - 将 `running-review.js:355` 改为 `['review','exported'].includes(c.finalHours?.status)`（与 `final-hours.js` 写入枚举对齐；若要允许终审未做任何保存时退回，应显式判断是否存在 `FINAL:` 台账行或 `c.finalHours.updatedAt`）。
  - 对确实允许退回的场景，明确在 `reopenRunningReview` 或 `submitRunningReview` 中清理/归档旧 `FINAL:` 行与 `c.finalHours` 草稿状态，或在 `final-hours.js` 仅在证据/初审来源未变时继承 `previous`（按 `firstDecision`/来源摘要匹配），不要无条件用 `previous` 覆盖新初审结果。
- **防回归测试建议**：构造 `finalHours.status='review'` 且已有 `FINAL:` 行的项目，断言 `reopenRunningReview` 抛 `409 终审已开始或已完成`；另测「合法退回并重新提交后，新初审时长与 `decision` 不被旧 `FINAL:` 值覆盖」。

---

#### [P1｜已确认缺陷] Legacy 非底表献血车活动「停点」为单向死胡同：后端禁止恢复停点、两套 UI 均隐藏截止报名入口、签到拒绝 `停点`；且 `legacy-detail` 在非 `报名中` 也展示必失败的「停点」按钮

- **证据（`文件:行`）**
  - `stop` 对非 `generated_blood` 直接改库为 `停点`（只允许 `报名中`）：`lib/events/workflow.js:2033-2036`（`:2034` 非 `报名中` 抛 `409 只有已开放的献血车班次可以停点`）。
  - `resumeStop` 明确拒绝非底表生成班次：`lib/events/workflow.js:2048-2050`（`409 仅底表同步献血车班次可以恢复停点`）。
  - 签到与签到窗口均不含 `停点`：`lib/events/workflow.js:650`（`checkinRow` 白名单 `['报名中','进行中','已结束']`）、`lib/events/attendance-window.js:37`（`attendanceWindowOpen` 同样排除 `'停点'`）。
  - 后端 `close` 允许从 `停点` 进入 `进行中`：`lib/events/workflow.js:1632`、`:1638`（过滤 `['报名中','停点']`）。
  - 但 `activityStage` 把 `停点` 映射为 `'running'`（不是 `'registering'`）：`public/app/shared/activity-stage.js:54`。
  - 原生 `legacy-activity-workspace` 的「停点」与「报名截止」按钮都只认 `state === 'registering'`：`public/app/console/pages/legacy-activity-workspace.js:392-393`；非底表 `resume-stop` 也不渲染。进入 `停点` 后页面上两个按钮都消失。
  - Next `legacy-detail`：
    - 「停点」按钮对 `config.blood` 在 `['报名中','进行中','停点']` 都显示：`web/components/console/_activity/legacy-detail.tsx:1035-1042`（状态判断在 `:1040`）——对 legacy 非生成班次，在 `进行中` 或 `停点` 点击必撞 `workflow.js:2034` 的 409。
    - 「恢复停点」按钮仅限 `generated_blood`：`:1046`；「报名截止」仅限 `stage === 'registering'`：`:1051`，因此 `停点`（stage 为 `running`）时同样无出口。
  - `reopenRegistration` 也救不了：要求 `approval.mode === 'workspace-regional'` 且目标状态全为 `进行中`（`lib/events/workflow.js:1642,1653`）。
- **触发条件**：一条非底表同步的存量献血车活动（`blood` 存在、`source.kind !== 'generated_blood'`，如 `prepareBloodWeek` 旧路径或源表未接入时手工创建的献血车活动）在 `报名中` 由负责人点击「停点」。
- **根因**：停点/恢复停点状态矩阵只围绕新生成的底表班次设计，旧实体行 `停点` 没有对应的恢复路径；前端 `activityStage` 又把 `停点` 归入 `running` 阶段，隐藏了唯一能把 `停点` 推到 `进行中` 的 `close` 按钮。
- **用户影响**：负责人在原生或 Next 页面点一次「停点」，活动即卡死在 `停点`：不能恢复报名/签到（签到接口 409）、页面找不到「报名截止」按钮、后端也没有回 `进行中` 或 `报名中` 的接口路径（只能手工直接调 API `close` 才能进入 `进行中`）。Next 页面还会在 `进行中`/`停点` 继续给出点了必报错的「停点」按钮。
- **严重度**：P1
- **建议修复**：
  - 统一口径：若停点允许恢复，让 `resumeStop` 支持非 `generated_blood` 实体行（校验 `状态==='停点'`、未结束时把 `状态` 恢复为 `报名中`、清理 `停点说明`，并做 `authorizeRemovalProject` 权限校验）；若设计上旧班次停点不可恢复，则禁止非 `generated_blood` 进入 `stop`（改引导走 `close` 截止报名），两套逻辑只能选一种闭环。
  - `legacy-detail.tsx` 的「停点」按钮对非 `generated_blood` 仅在 `状态 === '报名中'` 时展示；`close`/「报名截止」在 `停点` 且后端允许时应可见可用。
- **防回归测试建议**：对非 `generated_blood` 活动依次走 `报名中 → stop → resume-stop` 或 `报名中 → stop → close`（按选定产品语义），断言每一步后端状态与前端可见按钮集合一致；断言 `legacy-detail` 不为非 `generated_blood` 的 `进行中/停点` 渲染 `stop` 按钮。

---

#### [P1｜已确认缺陷] 报名截止 `close` 的 `scope: 'event'` 语义矛盾：在项目父活动上会静默关闭整个项目；在子岗位调用只关单个子岗，留下让初审与回退双双 409 的混合状态

- **证据（`文件:行`）**
  - API 明确接受 `'event'` 或 `'project'`：`lib/events/workflow-api.js:830`（`body.scope` 校验为 `'event'`/`'project'`），`:831` 调 `w.close(id,{scope:body.scope,...})`；前端封装同样暴露 `'event'`：`web/components/console/_activity/roster-api.ts:527-528`（`closeRegistration(eventId, scope: 'project' | 'event')`）。
  - 后端 `close`：`lib/events/workflow.js:1619`（接受 `event`）、`:1623` `const groupId=config.positionPlan?.groupId||(scope==='project'?config.ordinary?.groupId:null);`、`:1624` 按 `groupId` 取 `projectEvents`、`:1636` 关闭整个 group 的 `报名开关` 并置 `进行中`、`:1638` 把所有 `报名中/停点` targets 置 `进行中`。
  - 混合状态下初审必 409：`lib/events/running-review.js:225`（`misaligned` 对 `hoursProjectEvents` 里所有行（含父活动与兄弟岗位）检查 `row['状态'] !== '进行中'`）。
  - 混合状态下回退报名必 409：`lib/events/workflow.js:1648`（`targets = hoursProjectEvents(...)` 含全部未移除岗位）、`:1653`（任一 target `状态 !== '进行中'` 即抛 `409 仅已批准且未提交时长的进行中活动可返回报名中`）。
- **触发条件**：
  - 对一个 `bookingMode === 'grouped'` 项目的**父活动**调用 `POST /events/:id/close` 传 `{scope:'event'}`（或省略 `scope`，默认 `'event'`）：`config.positionPlan.groupId` 存在使 `groupId` 非空，忽略 `scope:'event'`，直接关闭整个项目所有岗位及项目报名开关。
  - 对一个子岗位调用 `close` 传 `{scope:'event'}`：子岗 `positionPlan` 为空且 `scope !== 'project'`，`groupId` 为 `null`，只把该子岗改为 `进行中`，父活动、其他子岗仍为 `报名中`，项目表 `报名开关` 仍为 `开放`。
- **根因**：`groupId` 计算式把 `positionPlan.groupId` 无条件放在 `scope` 判断之外，导致父行 `scope` 被吞；子行 `scope:'event'` 又未同步维护项目级状态机约束（本工作区初审/回退均按整项目状态一致建模）。
- **用户影响**：API 契约允许的操作会把用户预期「只截止一个岗位」执行成「全项目提前截止报名」（影响其他岗位学生报名）；反向调用则让项目进入任何正常路径都无法回退或初审的状态，只能再对整个项目执行一次 `close` 才解锁初审。
- **严重度**：P2（当前原生/Next 按钮固定传 `'project'`：`activity-workspace-page.js:388`、`registration-detail.tsx:560`，普通界面点击暂不触发；但接口与共享 `roster-api.ts` 直接暴露 `'event'`，一旦调用即产生错误业务后果）
- **建议修复**：明确状态机粒度：`grouped`/`positionPlan` 项目与带 `ordinary.groupId` 的共享项目只允许项目级 `close`，对 `scope:'event'` 显式返回 400 引导使用项目截止；或若支持单班次截止，则保证 `runningReview`/`reopenRegistration` 按同一「开放/截止集合」口径判定，并同步维护 `ORDINARY_GROUP_TABLE` 计数/开关语义。
- **防回归测试建议**：参数化测试 `close` 对父行/子行传 `'event'` 与 `'project'` 的结果矩阵；任何允许的 `close` 组合后，断言 `runningReview`（在班次开始后）与 `reopenRegistration` 不会落入互相矛盾的 409。

---

#### [P2｜已确认缺陷] 工作区/实时编辑字段归一化把 `活动类别` 固定写成默认模板 `'公益活动'`、`templateId` 写成 `'general'`，并在子岗合并时覆盖旧 `templateId/benefits/requirements`

- **证据（`文件:行`）**
  - `prepare` 的类别与模板来源：`lib/events/workflow.js:808`（`body.templateId||'general'`）、`:809`（`config.templateId=template.id`）、`:817`（`活动类别: config.blood?'献血车志愿服务':required(body.category||template.category,'类别')`）。
  - 默认模板类别：`public/app/shared/activity-templates.js:3` `{id:'general',label:'普通活动',category:'公益活动',...}`。
  - 工作区转 `body` 时只传 `center: content.category`，不传 `category` 与 `templateId`：`lib/events/workspace-workflow-bridge.js:23`（专项）、`:29`（普通 unified/grouped 的 `body`）。
  - 因此 `prepareWorkspaceSubmission`（`lib/events/workflow.js:1928` `prepare(input.body)`）和实时编辑子岗构造（`lib/events/workspace-live-edit.js:53`）得到的 `row['活动类别']` 都是 `'公益活动'`；`childConfig` 用 `{...(existing?workflowConfig(existing):{}),...workflowConfig(row),...}`（`workspace-live-edit.js:54`）把 `prepare` 生成的 `templateId:'general'` 以及默认 `benefits/requirements`（`workflow.js:802`）覆盖到已有子岗配置上。
  - 非进行中分支也直接 `{...row}` 覆盖整行：`lib/events/workflow.js:1988`（`row=await build(...)`）、`:1992`（`{...row,...}`）；实时编辑 `parentPatch` 同样展开 `prepared`：`lib/events/workspace-live-edit.js:75`。
  - 暴露面：`catalog` 下发 `活动类别`（`lib/events/workflow.js:456`）、`detail` 返回完整行、`activityInformationView` 也含 `活动类别`（`lib/events/activity-information-view.js:7`）；报名行还把它写进 `活动类型` 列：`lib/events/registration-schema.js:93`（`活动类型:event['活动类别']||''`，而同行的 `活动类别` 用 `activityKind` 取 `组织类别` 反而是正确分类，两列自相矛盾）。
- **触发条件**：任何通过新版工作区创建/提交/修改的活动（类别通常是 `生命中心`、`博爱中心`、`主席团专项` 等工作区类别，见 `public/app/shared/activity-taxonomy.js:2`）；以及由模板活动复制成草稿或实时编辑的已有活动。
- **根因**：`workspaceWorkflowInput` 把工作区 `category` 映射成了 `center`（`组织类别`），漏传 `category`/`templateId`，而底层 `prepare` 强制用默认模板补齐这两列；`planWorkspaceLiveEdit` 合并子岗配置时用 `prepare` 全量默认值覆盖旧 config，而不是只合并被编辑的字段。
- **用户影响**：活动与报名行上的 `活动类别` 与实际业务类别（`组织类别`/`center`）不一致，统一显示/导出为 `'公益活动'`，`活动类型` 列也写错；模板来源活动改一次信息后就永久丢失原 `templateId` 和自定义福利/报名要求默认值。地区与审批权限因使用 `组织类别` 未受影响，故不定为 P1。
- **严重度**：P2
- **建议修复**：在 `workspaceWorkflowInput` 的 `body` 中显式传 `category: content.category`（并保留合理的 `templateId` 或不强制改写已有 `templateId`）；`planWorkspaceLiveEdit` 的 `childConfig` 合并改为以 `existing` 为基础、只覆盖本次实际变更的键，不要展开 `prepare` 的未传入默认值。
- **防回归测试建议**：用 `category:'生命中心'` 创建工作区草稿、发布后再做实时改岗保存，断言父/子行的 `活动类别 === '生命中心'`、`templateId` 不被改成 `'general'`，且报名行 `活动类型` 与 `活动类别` 一致。

---

#### [P2｜已确认缺陷] 删岗后目录卡片 `sessionCount` 仍计入 `projectPositions.configure` 移除后标为 `'已结束'` 的退役岗位（与报名名单岗位 tabs 不一致）

- **证据（`文件:行`）**
  - `projectPositions.configure` 移除子岗时写入的是 `'已结束'`：`lib/events/project-positions.js:115`（筛出 removed）、`:132`（`update(eventsTable,child,{状态:'已结束'})`）。（对比实时编辑 `planWorkspaceLiveEdit` 标的是 `'已归档'`：`lib/events/workspace-live-edit.js:108`。）
  - 目录过滤 `visibleEvents` 只剔除 `'已归档'`/`'已删除'`，不排除 `'已结束'` 的已移除子岗：`web/components/console/_activity/use-activity-workspace.ts:301-313`、`:315-316`（传入 `activityProjects`）；原生同样如此：`public/app/console/pages/activity-workspace-page.js:132-138`。
  - `activityProjects` 把组内所有行放进 `sessions`：`public/app/shared/activity-projects.js:158`、`:167`（`sessions` 数组包含所有非 `sourceSuperseded` 行）。
  - `sessionCount` 注释写着「do not count the parent or retired positions」，实现却只排除 `positionPlan` 父行：`web/components/console/_activity/use-activity-workspace.ts:347-350`（`sessions.filter((session) => !activityConfig(session).positionPlan).length`）。而分支条件 `Array.isArray(positions)`（`positions = config.positionPlan?.positions`）对 `catalog` 数据恒为 false——因为 `catalog()` 只序列化 `positionPlan: {groupId}`，不带 `positions`/`eventIds`：`lib/events/workflow.js:456`。原生 `sessionCount` 同样逻辑：`public/app/console/pages/activity-workspace-page.js:154`。
  - 展示位置：原生卡片 `${sessions} 个场次`（`public/app/console/pages/activity-workspace-page.js:179,184`）、Next 目录卡片使用 `row.sessionCount`（`web/components/console/_activity/directory.tsx:180`）。
  - 对照：名单 tabs 用的 `hoursProjectEvents`（`public/app/shared/activity-running.js:10-35`，经 `runningPositions` 供 `registration-detail.tsx:230` 等使用）会正确排除该退役子岗。
- **触发条件**：通过「配置报名岗位」`configure-positions`（`project-positions.js` 路径）移除一个已有子岗并重新发布项目。
- **根因**：两条删岗路径分别标 `已归档` 与 `已结束`，目录计数只按 `已归档` 过滤且没有复用 `hoursProjectEvents` 的岗位计划口径；`catalog` 投影又省略了 `positionPlan.eventIds/positions` 供前端自行过滤。
- **用户影响**：项目实际只剩 2 个岗位，目录卡片仍显示「3 个场次」（若移除到只剩 1 个岗位，卡片仍把数字算多，且多出来的卡片场次数字会让负责人误以为还有岗位未生成/未展示）。
- **严重度**：P2
- **建议修复**：在 `catalog` 的 `positionPlan` 摘要中带上 `eventIds`（或 `positionCount`），并用 `hoursProjectEvents`/岗位计划成员关系计算 `sessionCount`；同时统一 `configure` 与 `planWorkspaceLiveEdit` 移除子岗的目标状态语义。
- **防回归测试建议**：构造 3 岗位项目经 `configure` 移除 1 个空岗并重新发布，断言 `/catalog` 构建出的目录行 `sessionCount === 2` 且卡片不显示被移除岗位数。

---

#### [P2｜已确认缺陷] `eb77de2a` 残留：报名中工作台「下载报名信息表」只按恒为 true 的 `capabilities.exportRegistration` 启用，未按 `canManageRegistration` 裁剪（进行中页已按 `canManageRegistration` 修好）

- **证据（`文件:行`）**
  - `exportRegistration` 是常量 `true`（workspace 与 legacy 都是）：`public/app/shared/registration-capabilities.js:3`。
  - Next 报名中页面下载按钮：`web/components/console/_activity/registration-detail.tsx:839`（`disabled={blocked || !capabilities.exportRegistration}`）——紧邻的「报名截止」在 `:836` 用的是 `disabled={blocked || !manager()}`，而 `manager()` 在 `:232-234` 定义为 `canManageRegistration === true && 状态 === '报名中'`。
  - 原生报名中页面：`public/app/console/pages/activity-registration-workspace.js:169`（`canDownload:()=>capabilities.exportRegistration&&!busy&&!uncertain`，同样不含 `canManageRegistration`）。
  - 对照 `eb77de2a` 在「进行中」新增的下载按钮：已显式按 `canManageRegistration` 裁剪（`web/components/console/_activity/running-detail.tsx:728-730`、原生 `public/app/console/pages/activity-running-workspace.js:187`）。
  - 后端下载接口：`lib/events/workflow-api.js:386`（`authority.assertEvent(id)`）、`lib/events/workflow.js:1361`（`approvalRouting.assertRegistrar(event, actor)`）。`describe` 里的 `canManageRegistration` 也正是由 `assertRegistrar` 算出（`lib/events/workspace-approval-routing.js:135`）。
  - 但能否打开详情/工作台由 `access(event).manage` 决定，而 `manage` 在 `lib/events/organization-access.js:36,42` 还包含 `categoryManager`（来自 `organizationDirectory` 的部门证据）；`assertRegistrarEvidence`（`lib/events/workspace-approval-routing.js:74-80`）依据的是 `workspaceRosterEvidence` 的 `eligible` 或「分类负责人 + `eventResponsibleIds`」，两套证据源不一致时会出现 `manage === true` 但 `canManageRegistration === false` 的用户（例如中心主任在档案表中属该类别，却不在本工作区负责人/审批名单内）。
- **触发条件**：拥有项目 `manage` 查看权限、但 `assertRegistrar` 不通过（`canManageRegistration === false`）的账号打开「报名中」活动详情页，点击「下载报名信息表」。
- **根因**：前端复用了表示「功能存在」的静态 `registrationCapabilities` 标志作为权限条件，漏接后端同款 `canManageRegistration`。
- **用户影响**：按钮看似可用且未被禁用，点击后必定收到 `403 仅本项目负责人或有该地区和类别权限的主席团可以处理报名`。无越权数据泄露（后端拦截有效），但界面误导操作人反复重试。
- **严重度**：P2
- **建议修复**：两处报名中入口统一改为 `approvalAccess.canManageRegistration === true && capabilities.exportRegistration`（与 `eb77de2a` 进行中入口一致）；导出按钮如需在非 `报名中` 保留，权限条件也保持 `canManageRegistration` 而非静态常量。
- **防回归测试建议**：模拟 `approvalAccess.canManageRegistration=false` 与 `true` 两种详情投影，断言原生/Next 报名中工作台下载按钮的渲染/禁用状态，并断言 403 响应体经 `requestBlob` 显示为错误提示而非下载文件。

---

### 乐观锁 / digest / expectedVersion 冲突（409）恢复

#### [P1｜已确认缺陷] 时长初审「预览时长表」遇 409 token 失效时不显示「核对提交结果」也不刷新 token：弹窗内每次点预览都拿旧 token 撞 409，只能关闭弹窗丢弃全部未保存初审

- **证据（`文件:行`）**
  - 后端预览校验 token，不符抛 409：`lib/events/running-review.js:343`（`body.token!==ctx.token` → `409 名单或初审已更新，请刷新后重新预览`）。
  - `ctx.token` 极易变化：`:259` 的 `token` 哈希包含 `c.runningReview` 整体，而 `saveRunningReview`（含单人保存 `:330-340`）每次都在 `:339` 写入新的 `updatedAt`——另一负责人或本账号另一标签页保存任意一人草稿就会改变 `ctx.token`。
  - 原生编辑器 `public/app/console/pages/activity-running-editor.js`：
    - `writing` 初始 `false`，只在 `single` 保存或 `proof` 已存在提交分支设为 `true`（`:77-80`）；预览分支 `:79`（`else if(!proof){proof=await preview({token,items});...}`）不设置 `writing`。
    - `:81` catch 里 `if(writing){uncertain=true;...}`——预览失败时 `uncertain` 仍为 `false`。
    - `:67` `reconcile.hidden=!uncertain`——「核对提交结果」按钮被隐藏；`token` 只在 `picked()` 上传成功或 `reconcile` 中更新，预览失败后保持旧值。
  - Next 编辑器 `web/components/console/_activity/running-detail.tsx`：
    - `:351-352` 预览分支调用 `previewRunningReview(eventId,{token:editorToken,items})`，`writing` 保持 `false`；`:376-377` `if (writing) { setEditorUncertain(true); ... }` 不执行。
    - `:957-960` `{editorUncertain ? (<Button ...>核对提交结果</Button>) : null}`——按钮不渲染；`editorToken` 未更新。
    - 编辑器关闭有 `useDrawerDraft` 未保存守卫（`running-detail.tsx:329`），取消关闭即意味着放弃未保存修改。
- **触发条件**：负责人 A 打开「上传及预览时长表」并修改了若干人时长/结论（或上传了表格），此时另一负责人 B（或 A 的另一标签页/批量初审）保存了一次初审草稿；A 点击「预览时长表」。
- **根因**：把「预览」当成只读请求，失败时不进入 `uncertain`/冲突恢复分支；但预览接口本身带乐观锁 `token` 校验，返回 409 时代码既没有刷新 `token` 也没有给出刷新入口。
- **用户影响**：弹窗看起来正常可编辑，点「预览时长表」每次都报同样的 409，界面没有任何「重新加载版本」按钮；用户为恢复只能关闭弹窗，辛苦改好或刚导入的几百行初审修改全部丢失。
- **严重度**：P1
- **建议修复**：在预览 `catch` 中单独识别 `status === 409`（以及 `status === 0` 网络异常）：不要直接锁死，提供「刷新版本并重试预览」按钮（或自动调用 `loadReview`/`readRunningReview` 取新 `token` 与最新 `entries`，保留本地 `items` 中用户改过的值、清空 `proof` 后提示用户核对再预览）；也可复用现有 `reconcile`（在 409 时展示「重新加载最新名单版本」按钮并保留 `items`）。
- **防回归测试建议**：模拟首次 `preview` 返回 409、随后 `loadReview` 返回新 `token` 的场景，断言无需关闭弹窗即可更新 token、保留未保存 `items` 并成功重新预览；同时断言 400 输入校验失败不触发 `uncertain` 锁定。

---

#### [P1｜已确认缺陷] 草稿提交 409 `workspace_submission_uncertain` 被前端当作普通失败处理：外层不刷新导致「核对提交结果/恢复草稿」按钮不出现，预览「提交审核」重新可点并循环 409，本地表单仍允许编辑已锁定草稿

- **证据（`文件:行`）**
  - 后端不确定结果用 **409** 表达：`lib/events/workspace-submissions.js:4` `const uncertain=()=>fail(409,'提交结果待核对，请核对原活动，不要重新创建','workspace_submission_uncertain');`。
  - `submit` 先在 `:68` 落库 `submission` claim 并把 `row.version` 加 1（客户端 `version` 仍停留在旧值 V），`:70` `apply` 抛错时 `catch{throw uncertain()}`。后端有 CAS 与 claim 防重（`:53-58` 重试只 `inspect`/`finish`，不会重复 `apply` 建活动——因此问题不在重复建单，而在前端锁死式误导）。
  - 草稿一旦带上 `submission`，`save`/`confirmPreview`/`submission` 全部走 `checkVersion` 在 `lib/events/workspace-drafts.js:14` 抛 `409 此草稿已提交或提交结果待核对，不能继续修改`；`preview` 也在 `:86` 因 `expectedVersion`（旧 V）≠ `row.version`（V+1）抛 409 `活动已被修改`。
  - 原生工作区 `public/app/console/pages/activity-draft-workspace.js`：
    - `:133` `if(!readOnly&&!error.status&&error.statusCode===undefined){uncertain=true;...}else reportError(error,...)`——`ApiError` 的 `status` 为 `409`（truthy），走 `else`，只提示 `操作未完成`/`输入已保留`，不置 `uncertain`。
    - `:134` `finally` 里 `fields.disabled=!editable`（局部 `editable` 仍为 `true`）、`previewSubmit.disabled` 重新算回 `false`；`:144` 的「提交审核」按钮立即可再点。
    - 外层 `public/app/console/pages/activity-workspace-page.js:334` 的 `核对提交结果` 与 `恢复为可编辑草稿` 按钮只在 `renderDetail` 时判断 `row.draft.submissionStatus==='pending'` 追加；`submit` 失败后既不调用 `load()` 也不更新 `drafts`，即便关掉预览弹窗，页面上也没有这两个恢复按钮。
  - Next `web/components/console/_activity/draft-form.tsx`：
    - `:355-361` 同样只对 `!errorStatus(error)` 置 `uncertain`；409 只弹 `notify`（title 为 `操作未完成`，与后端 message `提交结果待核对` 自相矛盾）。
    - `:570` `submitPreview` 调 `run` 失败不会触发 `endpoints` 外的 `reload`；`confirmDisabled`（`:791`）在 `busy`/`submitting` 复位后重新变为 `false`。
    - 外层 `web/components/console/_activity/draft-detail.tsx:91` `pending` 来自旧 `draft` props，`:163-172` 只有 `pending` 为 true 才渲染 `核对提交结果`/`恢复为可编辑草稿`；失败后未 `reload`（`reload` 只在 `:86` 的 `useAsyncRegion` 内部暴露给错误态重试），当前屏幕同样没有恢复按钮。
- **触发条件**：用户在预览弹窗点击「提交审核」，服务端已完成 `workspace-preview` 确认并写入 `submission` claim，但 `apply` 阶段超时或返回异常（如 SeaTable 响应丢失），接口返回 `409 workspace_submission_uncertain`。
- **根因**：前端仅以 HTTP `status` 是否缺失区分「不确定」，而后端业务约定把「提交结果待核对」显式编码为 `statusCode: 409` + `code: 'workspace_submission_uncertain'`；前端没有按 `code` 特判，也没有在失败后重新拉取草稿详情。
- **用户影响**：系统进入「服务端已锁定草稿、等待核对」状态，但界面显示「操作未完成，输入已保留」，不显示核对/恢复按钮；用户点「提交审核」反复得到 409，改字段点保存/预览也全是 409，只能整页刷新或切走再切回才能看到核对按钮。
- **严重度**：P1（触发于提交超时这一常见真实场景，发生后当前页面所有操作均失效且无界面内指引）
- **建议修复**：
  - 在原生 `activity-draft-workspace.js` 与 Next `draft-form.tsx` 中显式判断 `error.code === 'workspace_submission_uncertain'` 或 `code === 'workspace_submission_conflict'` 且涉及 `row.submission` 的情况：不要重新启用「提交审核」，而是立即调用父级 `onSubmitted`/`reload`（重新 `GET workspace-drafts/:id` 或 `list` 刷新外层 `submissionStatus`），关闭预览弹窗并展示「提交结果待核对」横幅与核对/恢复按钮。
  - 对普通 409 版本冲突（`activity_workspace_conflict` 版本不符）也提供「重新加载草稿版本（保留当前未保存输入供对照）」入口，而不是静默保持旧 `version`。
- **防回归测试建议**：注入 `submit` 抛 `{status:409, code:'workspace_submission_uncertain'}`（同时 stub 后续 `GET` 返回 `submissionStatus:'pending'`），断言「提交审核」按钮保持禁用或弹窗关闭、页面出现「核对提交结果/恢复为可编辑草稿」按钮、不会连续自动重试 `submit`。

---

#### [P1｜已确认缺陷] Next 草稿表单 `uncertain`/`uncertainRef` 只有置 true、没有任何复位路径：一次网络层异常（status 0）永久锁死整个表单及父抽屉按钮，只能整页刷新

- **证据（`文件:行`）**
  - 状态定义：`web/components/console/_activity/draft-form.tsx:249`（`const [uncertain, setUncertain] = useState(false);`）、`:272`（`const uncertainRef = useRef(false);`）。
  - 全文件检索：`uncertainRef.current` 仅出现于 `:272`（声明）、`:344`（读取）、`:356`（赋 `true`）；`setUncertain` 仅出现于 `:249`（声明）与 `:357`（`setUncertain(true)`）——**没有任何 `setUncertain(false)` 或 `uncertainRef.current = false`**。
  - 锁定效果：`:344` `run` 开头 `if ((!canEdit && !readOnly) || busyRef.current || uncertainRef.current) return;`（即使 `readOnly:true` 的查看预览也会被 `uncertainRef.current` 拦下）；`:791-792` `confirmDisabled` 与 `toolbarDisabled` 均包含 `uncertain`；字段区亦随锁定禁用。
  - 触发赋值的条件：`:355-358` `if (!readOnly && !errorStatus(error))`；`errorStatus`（`:192-196`）对 `ApiError` 直接返回 `error.status`。`web/lib/api.ts` 网络断连与 `incomplete_response` 都抛 `status: 0` 的 `ApiError`（`web/lib/api.ts:210` 与 `:163`）——因此一次短暂断网即满足 `!errorStatus(error)`。
  - `submitPreview` 调用 `run` 未传 `{readOnly:true}`（`draft-form.tsx:570-588`，`options` 默认 `{}` → `readOnly=false`）：即使断网发生在第一步幂等的 `confirmPreview`（`expectedVersion` 尚未变）也会永久锁死表单。
  - 父抽屉连锁锁死：`:307` `onLockedChange?.(busy || uncertain)` 把 `locked` 置 true 后永不回落；`approval-detail.tsx` 将其接到 footer 的「保存修改/预览并提交」`disabled={locked}`（`web/components/console/_activity/approval-detail.tsx:333,337,365`），「完成/关闭」之外的抽屉按钮全部失效。
- **触发条件**：在 `ActivityDraftForm` 中执行「保存草稿」「保存修改」（工作区实时编辑的 `draft-form` 复用处）或「预览并提交」，请求遇到断网、VPN 切换、浏览器中断导致 `status === 0`。
- **根因**：把 `uncertain` 设计成了单次挂载内不可逆的终态锁，却没有在组件内部实现「核对/刷新并解除锁定」的入口或状态复位逻辑；`draft-detail` 等宿主未提供对应的解锁回调。
- **用户影响**：表单所有按钮永久灰掉或点击无反应（`run` 直接 return），toast 虽写「请重新加载活动确认结果」但界面没有重载按钮；用户只能手动刷新浏览器或离开页面再回来，当前未保存修改全部丢失。
- **严重度**：P1
- **建议修复**：为 `draft-form` 提供显式的「核对并重载版本」按钮（在 `uncertain` 时显示在表单顶部与预览弹窗 footer），点击后重新拉取草稿/内容最新版本与 `version`，对照保留本地未保存字段（或让用户选择保留本地/采用服务端），完成后执行 `uncertainRef.current = false; setUncertain(false)`；另外 `submitPreview` 中 `confirmPreview` 阶段的网络异常应允许重试而非锁死。
- **防回归测试建议**：模拟 `save` 或 `confirmPreview` 抛 `new ApiError('网络连接中断',{status:0})`，断言出现可点击的恢复按钮，点击并 mock 拉取成功后 `toolbarDisabled === false`、表单可再次保存；并覆盖 `approval-detail` 的 `locked` 同步复位。

---

#### [P1｜已确认缺陷] 原生活动管理顶部「刷新」按钮不透传 `fresh` 到右侧详情请求：目录已刷新、名单/初审/终审仍展示 30–120s 浏览器缓存旧快照，409 后靠「刷新」恢复会陷入旧 token 循环

- **证据（`文件:行`）**
  - 顶部「刷新」按钮调用 `load({fresh:true})`：`public/app/console/pages/activity-workspace-page.js:678`；`runLoad`（`:540`）把 `fresh` 传给 `/catalog` 和草稿请求（`:543-544`），随后调 `renderDetail()`（`:556`）——`renderDetail`（`:236`）不接收 `fresh` 参数。
  - `renderDetail` 内的详情请求全都不带 `{fresh:true}`：
    - 报名设置/审批信息 `:352`（`workspace-content`）、`:353`（`detail`）；
    - 报名名单工作台 `:366`（`detail`）、`:376`（`workspace-content`）；
    - 进行中工作台 `:395`（`detail`）、`:396`（`running-review`）；
    - 终审工作台 `:424`（`loadSheet` 只在 `options?.fresh` 时传 `{fresh:true}`，而首次渲染 `loadSheet()` 与 `fresh()` 都不传）。
  - 工作区内部 `fresh()` 也不传 `fresh`：
    - `public/app/console/pages/activity-final-hours-workspace.js:16` `fresh(){const next=await load();...}`；
    - `public/app/console/pages/activity-running-workspace.js:35` `fresh()` 调 `reload()`/`loadReview()`（均来自上面无 `fresh` 的闭包）；
    - `public/app/console/pages/activity-live-information.js:14` `reconcile` 中 `await load()`（`load` 为 `activity-workspace-page.js:352` 的无 fresh `loadContent`）。
  - 浏览器缓存机制：`public/app/core/api.js:202` `managementReads = createPublicReadCache({ttlMs:30_000,maxAgeMs:120_000})`；`:205` `isManagementProjection` 明确包含 `detail|workspace-content|running-review|final-hours`；`:278` 对其调用 `managementReads.get(path,...,{fresh:options.fresh})`。
  - `public/app/core/public-read-cache.js:27-31`：`age < ttlMs`（30s）直接返回缓存克隆；`age < maxAgeMs`（120s）先返回旧克隆、仅后台 `refresh`，**没有任何回调通知已重建的 UI 重渲染**。
- **触发条件**：页面打开超过/不足 30 秒内，其他负责人或管理员在另一会话改动了名单、审批、初审或终审明细（或本人在另一标签页修改）；用户点击页面右上角「刷新」，或在目录列表来回切换活动卡片，或在 `reconcile` 里多次点击核对。
- **根因**：`fresh` 只在 `runLoad` 的列表请求层传递，未贯穿到详情 `request` 参数；`managementReads` 对 `/detail`、`/running-review`、`/final-hours`、`/workspace-content` 默认开启 30s 缓存，且 stale-while-revalidate 的后台刷新不会触发当前详情工作区更新。
- **用户影响**：用户看到左侧活动状态已变、右侧名单/时长表却还是旧的（最长可到 120s 前的快照，且后台取回新数据后画面也不更新）。若用户是因 409 点「刷新」想解决冲突，会拿着同一个旧 `rosterToken`/`token` 再试再 409，直到缓存过期或强制刷新浏览器。
- **严重度**：P1
- **建议修复**：让 `renderDetail({fresh=false})` 接收并下传 `fresh`，所有详情类 `reload`/`loadReview`/`loadContent`/`loadSheet` 默认传 `request(path,{fresh})`；工作区 `fresh()` 一律调用 `request(url,{fresh:true})`（`fresh:true` 也会避开 30s 缓存直接回源），不要只依赖 POST 后清空缓存。
- **防回归测试建议**：用带时间的假缓存测试 `runLoad({fresh:true})`：预填旧 `/detail` 与 `/running-review` 缓存，调用顶部刷新后断言这两个请求以 `{fresh:true}` 发出并渲染新返回值；另测两个 `fresh()` 连续调用且中间有外部写入时，第二次 `load()` 不被旧缓存命中。

---

#### [P2｜已确认缺陷] 活动中「修改活动信息」（`live-information`）遇到 409 版本冲突后保留旧 `token/version`、隐藏「核对保存结果」按钮但保持「保存修改」可点：弹窗内后续每次保存必 409

- **证据（`文件:行`）**
  - 后端乐观锁冲突返回 409：`lib/events/workflow.js:1954`（`body.token!==workflowApprovalHash(event)||body.expectedVersion!==Number(event['申请版本'])` → `409 活动已更新，请刷新核对`）。
  - 原生 `public/app/console/pages/activity-live-information.js`：
    - `:12-16` 定义 `reconcile`，`:16` `reconcile.hidden=!request`（初始 `request` 为 null → 隐藏）。
    - `:20` 每次保存构造 `request={expectedVersion:source.version,token:source.token,content}`，`source` 只在初次 `load()` 时赋值（`:7`），保存失败后从不重赋。
    - `:22` catch：只有 `!error.status || error.status >= 500` 才 `reconcile.hidden=false`；对 409 走 `else request=null; throw error`——`reconcile` 依然隐藏，`source` 未刷新。
    - 工作区 `editable`（`:17`）为初始值 `true`，「保存修改」按钮继续可用。
  - Next `web/components/console/_activity/live-information-drawer.tsx`：
    - `:171-176` 用 `sourceRef.current` 的 `version`/`token` 构造请求；`sourceRef.current` 只在 `:94`（`data` 变化时）或 `reconcile` 路径（`:137`）更新。
    - `:191-201` 409（`status` 为 4xx）走 `pendingRef.current=null; setPending(null); throw caught`（`:199-200`），不重载 `sourceRef`。
    - `:227` `editable = Boolean(data && data.canEdit !== false && !pending)`——`pending` 清空后 `editable` 仍为 true，「保存修改」仍可点；而 `:236` `{pending ? (` 使「核对保存结果」按钮只在 `pending` 非空时渲染，409 后反而不显示。
- **触发条件**：两位有权限的人（或同一人的两个标签页）先后修改同一活动信息并保存，后保存的一方在抽屉内收到 409。
- **根因**：把 409 归类为「确定性失败、无未确认写入」从而清除 `pending` 是对的，但漏了第二步「重新拉取 `source`（version/token）或提供刷新入口」；表单本地 `content` 仍保留、版本指纹却永远是旧的。
- **用户影响**：用户看到 `活动已更新，请刷新核对` 提示后，在当前抽屉里没有任何「刷新核对」按钮；继续点「保存修改」永远 409，只能取消抽屉（放弃刚改的所有内容）再重新打开。
- **严重度**：P2（关闭重开可恢复，但丢失抽屉内未保存修改且界面无指引）
- **建议修复**：409 时提供「重新加载最新版本」按钮：调 `readWorkspaceContent(eventId, {fresh:true})`（原生用 `request(url,{fresh:true})`）更新 `source`/`sourceRef.current`，保留当前表单 `content` 供用户对照后再次保存；若活动已被改为不可编辑，则明确禁用保存并说明原因。
- **防回归测试建议**：先加载 `version:1, token:T1`，mock 首次 `PATCH` 返回 409、随后 `GET workspace-content` 返回 `version:2, token:T2`；断言点击恢复后再次保存发送的是 `expectedVersion:2, token:T2` 且表单未丢本地修改。

---

### 幂等与并发、队列/锁覆盖、display-reads 缓存

#### [P2｜已确认并发缺陷（触发需时间窗口重叠）] 献血车周次后台自动化 `runBloodWeekAutomation` 调用未进 `write()`/`serial` 队列的裸 `generateBloodWeek`，与手动「生成下一周」并发时检查-追加非原子，可整周重复写入排班底表

- **证据（`文件:行`）**
  - 手动入口进队列：`lib/events/workflow.js:1493` `generateBloodWeek:body=>write(()=>generateBloodWeek(body||{}))`（`write` 见 `:540-543`，串行 `serial`）；HTTP 层还套着全局 `withSharedWriteLock`（`server.js:5758`）。
  - 后台自动化绕过队列：`lib/events/workflow.js:1092-1103` 的 `runBloodWeekAutomation` 在 `:1100` 检查 `bloodWeekStore.run(runKey)` 后，于 `:1102` 直接 `await generateBloodWeek({actor,automatic:true})`（未包 `write`），直到 `:1103` 写完源表才 `markRun`。
  - `generateBloodWeek` 内部是非原子的先查后插：`lib/events/workflow.js:1048` 直读源表、`:1049-1050` `planBloodWeek` 判 `plan.existing` 不存在才继续、`:1059` `appendBloodWeekRows` 批量追加；事后 `:1062` 只检查 `count < plan.positions.length`（行数翻倍变大反而通过）。
  - 后台定时器用自己的局部布尔值而非共享锁：`server.js:7591-7604`（`bloodWeekRunning` 只防后台任务彼此重叠；`:7597` 调 `workflow.runBloodWeekAutomation`，每 5 分钟一次且启动即执行，不经过 `server.js:5758` 的 HTTP `withSharedWriteLock`）。
- **触发条件**：后台 5 分钟定时器正在执行某周自动生成（处于读源表与 `appendBloodWeekRows` 之间），管理员同时在管理界面点击手动「生成下一周」（或指定同一周 `POST /blood-week/generate`，见 `lib/events/workflow-api.js:721-726`）。
- **根因**：互斥锁覆盖不一致——手动路径进 workflow `serial`，自动路径不进任何共享队列（既不拿 `serial` 也不拿 `withSharedWriteLock`），且「本周是否已生成」的幂等标记 `markRun` 在远程写入完成后才落，属于典型的 check-then-act 竞态。
- **用户影响**：献血底表同一周被追加两套排班岗位行；事后行数校验 `count < plan.positions.length` 不会报错（反而翻倍），`generatedBloodEvents` 投影出重复场次、重复容量，需要管理员去 NJUTable 底表手工删重。
- **严重度**：P2（并发窗口需重叠才触发，但一旦发生即写入需人工清理的权威底表重复数据）
- **建议修复**：把 `runBloodWeekAutomation` 的 `generateBloodWeek` 调用也包进同一个 `write(() => ...)`（与手动路径共用 `serial`），并把 `bloodWeekStore.run(runKey)` 的「认领运行」在 `serial` 内先落 `running` 标记、失败再清除；手动入口对同一 `monday` 也应复用同一运行锁/`runKey` 检查；`:1062` 校验改为 `count !== plan.positions.length`（在明确不允许并发追加的前提下精确比对新增数）。
- **防回归测试建议**：构造可控 barrier：后台 `generateBloodWeek` 在 `appendBloodWeekRows` 前暂停，期间发起手动 `generateBloodWeek` 同一 `monday`，断言手动请求等待串行锁并在进入后因 `plan.existing` 已存在而拒绝（409），源表最终只有一套该周行。

---

#### [P2｜已确认缺陷] 两处 `displayRead` 使用空 `tables` 标签（`[]`），导致 `invalidateDisplayReads(tables)` 按表失效对它们永远无效，写后仍读旧缓存

- **证据（`文件:行`）**
  - `displayRead` 默认 `tables = []`：`lib/http/display-reads.js:115`；未显式给 `staleMs` 时默认 `staleMs = Math.min(ttlMs, 15_000)`：`:112`。
  - 缓存引擎按标签匹配失效：`lib/cache/service.js:39`（`overlaps` 要求标签交集）与 `:118`（`if (overlaps(entry.tags, labels)) entries.delete(key)`）——当 `entry.tags` 为空时，`overlaps` 恒为 `false`，任何 `invalidateDisplayReads(['某表'])` 都删不到它（只能全量 `clear` 或等 TTL/手工 `refresh`）。
  - 漏传 `tables` 的位置一（管理目录权限描述）：`lib/events/workflow-api.js:166` `displayRead(CATALOG_DESCRIBE_CLIENT, JSON.stringify(['catalog-describe',...]), () => ...describeForAuthority(manageable,...))` 只传了 3 个参数（默认 `ttlMs=5000`、`tables=[]`），缓存值含 `approvalAccess.canManageRegistration/canPublish/canReopenRegistration/canReview`。而 `/catalog` 本身属于展示请求（`lib/http/display-reads.js:55`），`setOwners`（`lib/events/workflow.js:1579`）或角色配置保存只按 `WF.events`/`ACCOUNT_TABLE` 等表名失效，清不到这条 `[]` 缓存：5s 内直接返回旧权限标志，5–10s 内还会先返回旧值再后台刷新。
  - 漏传 `tables` 的位置二（通知/待办总览）：`server.js:6831` 与 `server.js:7238` 的 `GET /api/notifications/overview` 显式传 `15_000, []`（`tables=[]`、`ttlMs=15s`、默认 `staleMs=15s`）。该路径匹配 `isDisplayRequest`（`lib/http/display-reads.js:59` 包含 `notifications/overview`），会走进进程级展示缓存；而 `getNotificationsOverview` 聚合了 7 个来源的待办，任何来源的写入按表失效都无法让它失效（只有显式带 `?fresh` 才绕过，代码中 `refresh: url.searchParams.has('fresh')`）。
- **触发条件**：
  - 管理员调整负责人/负责人角色名单后立刻查看 `/catalog` 列表按钮权限（最长约 10s 看到旧 `canManageRegistration` 等标志）。
  - 处理完一条审批、请假、反馈、任务等待办后，未点专门带 `?fresh=1` 的刷新而重新打开通知总览（15s 内必看到旧待办，15–30s 内可能先回旧值）。
- **根因**：调用方省略或传空了 `tables` 标签，绕过了本项目「写入后按表精确失效」的机制。
- **用户影响**：写操作明明已成功，列表上的权限按钮或待办列表却仍显示旧状态，最长持续 10–30 秒，误导用户以为操作没生效而重复操作或刷新。
- **严重度**：P2
- **建议修复**：为 `catalog-describe` 显式传入 `5000, [WF.events]`（并评估负责人名单/角色文件变更时一并 `invalidateDisplayReads()` 或在 `describe` 内只缓存无权限的静态字段）；为 `/api/notifications/overview` 传入其聚合依赖的全部真实表名列表，或改用请求级 `withRequestReads` 合并而不跨请求缓存。
- **防回归测试建议**：单测预热上述两个 `displayRead` key 后调用 `invalidateDisplayReads([对应表名])`，断言缓存 `entries` 已失效、下次读取触发新 `load`；并测 `setOwners` 后立即请求 `/catalog` 返回最新 `approvalAccess`。

---

### CSRF / Origin / Session

#### [P2｜高风险疑点·条件触发（标准 443 裸域名生产配置不受影响）] workflow 写请求 Origin 校验硬比 `origin.host === req.headers.host`、忽略 `x-forwarded-host`；nginx 用 `Host $host`（去端口）在非标准端口或反代改写 Host 场景下会把正常用户全部拦成 403

- **证据（`文件:行`）**
  - `lib/events/workflow-api.js:175-192`：所有 mutating 请求先过 `requireCsrf`（`:176`），随后若带 `Origin`，`:181` 要求 `origin.host === req.headers.host`（且 `:182` 协议仅检查是 `http:`/`https:`，不比协议），失败返回 `403 code:'origin_forbidden', message:'请求来源不受信任。'`。未读取 `x-forwarded-host`/`x-forwarded-proto`。
  - 生产 nginx：`ops/nginx/njuredcross-site.conf:38` 与 `:52` 均为 `proxy_set_header Host $host;`。nginx 变量 `$host` 取请求行/`Host` 的主机名但**不含端口**，同时 `proxy_set_header` 未传递 `X-Forwarded-Host`（只传了 `X-Forwarded-Proto` 与 `X-Forwarded-For`）。
  - 同样的写法也在 `server.js:5780`（`/api/auth/*` POST）出现，说明是全站统一习惯，不是 workflow 独有。
- **触发条件**（满足其一即可，标准 `https://njuredcross.cn`（443）或 `https://www.njuredcross.cn` 直连 nginx 时 `origin.host` 与 `$host` 一致，不触发）：
  1. 通过带非默认端口的外部地址访问（例如内网穿透/运维临时映射到 `:8443`、`:8080`，或经 nginx 监听非 443 端口）：浏览器 `Origin` 为 `http(s)://域名:端口`，`origin.host` 含端口，而 nginx `$host` 已剥掉端口 → 两者不等。
  2. 前置 CDN/WAF/反代回源时改写了 `Host`（如改为回源 IP 或内网域名）或只在 `X-Forwarded-Host` 保留原始域名：后端 `req.headers.host` 与浏览器 `Origin` 主机名不同。
  3. 本地联调 `next dev`（`web/next.config.ts` 的 rewrites 把 `/api/*` 代理到 `NATIVE_ORIGIN=http://127.0.0.1:3121`）若代理将 `Host` 改为目标地址，而 `Origin` 仍是 `http://localhost:3000`，所有 workflow 写请求 403（同域 `/api` 业务域受影响）。
- **根因**：Origin 校验假定「到达 Node 的 `Host` 头与浏览器地址栏完全同 host:port」，没有结合受信代理的转发头或统一归一化默认端口/主机白名单。
- **用户影响**：在上述部署/访问形态下，CSRF token 明明正确，页面读取（GET）一切正常，但所有保存、审批、报名、截止等写操作一律弹 `请求来源不受信任`（403），表现为「前端突然全部点不动」。
- **严重度**：P2（条件触发；代码逻辑已确认，生产默认 443 拓扑下是否触发取决于真实前置代理配置，故标为高风险疑点）
- **建议修复**：Origin 期望主机按「受信代理场景取第一个 `X-Forwarded-Host`（仅当直连对端是受信 nginx/回环地址时采用），否则取 `Host`」解析，并对 `80/443` 默认端口归一化后比较 `origin.host`；同时与运维核对生产 nginx 实际是否再有一层反代。若不希望信任 `X-Forwarded-Host`，也可改为校验 `Origin` 主机名属于显式配置的站点域名集合（如 `njuredcross.cn`、`www.njuredcross.cn` 及配置的 `publicBaseUrl` host），比比对代理后的 `Host` 更稳。
- **防回归测试建议**：单测构造带 `Host: njuredcross.cn` 与 `Host: njuredcross.cn:8443`、`X-Forwarded-Host` 的 POST 请求，分别断言合法 Origin 放行、跨域 Origin 仍 403；补一条 `Origin` 与转发后 `Host` 端口表示不一致（`https://njuredcross.cn` vs `njuredcross.cn:443`）的边界用例。

---

#### [P2｜已确认缺陷] Session 过期（401）时前端不先核对会话即清空本地会话；原生同步清空控制台 `outlet` 与 Inspector 绕过未保存确认，并跳登录页丢失 `?event=` 等 query，重登后丢失定位与未保存表单

- **证据（`文件:行`）**
  - 原生请求层收到任何 401 立即 `setSession(null)`（不调用 `refreshSession` 确认，对比 403 `csrf_failed` 会先 `refreshSession` 并重试一次）：`public/app/core/api.js:354-356`（401）与 `:344-352`（403 csrf 刷新重试）。Next 请求层同样在 401 时 `setSession(null)`：`web/lib/api.ts:228-231`。
  - 原生控制台监听 `onSessionChange`：`public/app/console/shell.js:661` 起，`sessionKey`（`:659`）因 `user` 变 null 改变后，`:668` 同步执行 `clear(outlet);closeInspector();`——不经过路由未保存守卫，直接销毁工作区 DOM 与编辑器实例。
  - 随后 `public/app/main.js:362-369` 的全局监听判断会话失效（排除 `/console/login`，见 `:366`，因此**不会死循环**），在 `:368` 执行 `redirect('/console/login?next=' + encodeURIComponent(location.pathname))`——`next` 只含 `location.pathname`，丢掉 `location.search`。
  - 活动管理页把当前选中的活动/草稿 id 放在 URL query 里：`public/app/console/pages/activity-workspace-page.js:239`（`patchQuery({draft:...,event:...})`）。登录页 `public/app/console/pages/login.js:26` 取 `context.query.get('next')` 跳转——重登后只能回到 `/console/events` 裸路径，丢失原来打开的具体活动/草稿定位。
  - Next 侧 `web/components/console/gate.tsx:56-58` 的 `loginTarget` 保留了 `pathname + search`，但 `:114-116,132-134` 在会话变化跳登录时同样会把抽屉内未提交表单随组件卸载丢弃。
- **触发条件**：用户在原生控制台打开活动详情抽屉/弹窗填写内容（未保存），此时会话 cookie 过期或服务端会话失效；任意一次保存请求或后台轮询 GET 返回 401。
- **根因**：401 处理策略是「立即广播退出 + 同步清空整个工作区 DOM + 软跳转登录」，未先确认会话确已失效，也未在清理工作区前触发草稿暂存或保留完整返回地址（含 query）。
- **用户影响**：未保存表单立即丢失、当前打开的活动定位（`?event=...`）也丢失；重新登录后落在一个通用列表页，需要重新找到活动并重填内容。确认不会产生 401↔login 死循环（`/console/login` 已排除）。
- **严重度**：P2
- **建议修复**：401 时先调用一次 `refreshSession()`（防会话竞态/瞬时异常误登出）；确认未登录后再跳登录，且在跳转前：保留完整 `location.pathname + location.search` 作为 `next`、利用现有的草稿/本地暂存机制（如 `sessionStorage` 按用户保存未提交表单草稿）暂存打开抽屉的未保存输入；避免在路由守卫前用 `clear(outlet)` 无提示强拆 DOM。
- **防回归测试建议**：模拟会话初始已登录，保存请求返回 401 且 `/api/auth/session` 返回未认证，断言跳转 `next` 包含完整 query、重登后可回到原活动，且已暂存的表单内容可恢复；若 `/api/auth/session` 仍认证则断言不清空表单。

---

### 导出 / 下载接口与前端处理匹配

#### [P1｜已确认缺陷] 原生登记项目「导出当前项目」100% 失败：`downloadFile` 先发 `HEAD` 预检，而 `registry-export.xlsx` 只实现 `GET`，`HEAD` 一律 405

- **证据（`文件:行`）**
  - 原生导出按钮：`public/app/console/pages/special-registry-workspace.js:75` `onClick:()=>downloadFile(root+'/registry-export.xlsx', event['活动名称']+'登记记录.xlsx').catch(error=>reportError(error,'导出失败'))`。
  - `downloadFile` 第一步发 `HEAD`：`public/app/core/api.js:301-304`（`await request(path, { method: 'HEAD' });`），HEAD 不通过就直接抛错、绝不创建下载链接。
  - 后端路由只认 `GET`：`lib/events/special-registry-api.js:53`（`if(admin&&action==='registry-export.xlsx'&&req.method==='GET')`），其它方法落到 `:62` `return ctx.json(res,405,{ok:false,message:'不支持此登记操作'});`。
  - 该原生模块是当前线上原生控制台活动页的正式分支：`public/app/console/pages/activity-workspace-page.js:320-321`（`special?.type` 为 `'province-service'`/`'component-donation'` 时动态加载 `special-registry-workspace.js`；仓库 `ops/nginx/njuredcross-portal-paths.conf` 不含 `/console/*`）。Next 版则走 `requestBlob` GET（`web/components/console/_activity/registry-api.ts:126`），不受此影响。
- **触发条件**：在原生控制台打开「省血液献血车」或「成分献血」登记项目，点击「导出当前项目」（包括页面提示「Excel 导出长期保留，可随时下载」的已归档项目）。
- **根因**：通用 `downloadFile` 假设所有下载接口都支持语义完整的 `HEAD`；`registry-export.xlsx` 没有实现 `HEAD`（也没有落在 404 路由分支，而是被同一路径匹配后直接回 405）。
- **用户影响**：每次点击都弹「导出失败：不支持此登记操作」（405），永远拿不到 Excel 文件；功能完全不可用。且错误文案「不支持此登记操作」会误导用户以为是当前登记状态不允许导出。
- **严重度**：P1
- **建议修复**：
  - 短期立即把原生 `special-registry-workspace.js:75` 改为与 Next 一致的 `requestBlob` GET 下载（参照 `registration-download.js` / `running-template` 的 blob 下载写法，从 `Content-Disposition` 解析文件名），同时校验 `blob.type` 不为 `application/json`。
  - 或在后端 `special-registry-api.js` 支持 `HEAD`（复用同一权限检查与响应头生成、只不发送 body），长期建议淘汰「HEAD 探测 + 原生 `<a>`」双请求下载方式。
- **防回归测试建议**：对 `/registry-export.xlsx` 同时测 `HEAD` 与 `GET` 状态码与权限矩阵；前端组件测试点击「导出当前项目」时 mock 网络层断言不会先发 `HEAD`、能拿到有效 blob 文件名，并在 403/500 JSON 响应时显示错误提示而不触发浏览器下载。

---

#### [P2｜已确认设计缺陷（损坏文件后果为条件触发）] `downloadFile` 的 `HEAD` 通过后即当作下载成功返回；`hours-export` 的 `HEAD` 跳过工作簿生成与审计，后续 `GET` 一旦失败会被存成含 JSON 的损坏 `.xlsx` 且无任何前端提示

- **证据（`文件:行`）**
  - `public/app/core/api.js:301-312`：`await request(path,{method:'HEAD'})` 通过后，创建 `<a href=path download=filename data-native="true">` 并 `link.click()`，函数 Promise 随即 resolve（`link.dataset.native='true'` 见 `:308`，使 SPA 路由不拦截；`public/app/core/router.js:99` 对 `dataset.native==='true'` 直接放行浏览器原生行为）。后续真正发 GET 的结果无人监听。
  - `hours-export` 后端 `HEAD` 分支：`lib/events/workflow-api.js:658-666`——`HEAD` 与 `GET` 都做 `requireHoursReviewer`（`:659`）与 `exportDraft`（`:660`），但 `:661-664` 直接 `res.writeHead(200,...); return res.end();`，跳过了 `:665` 的 `ctx.audit` 和 `:666` 的 `sendHoursWorkbook`（内部调用 `hoursWorkbook(draft)`，`lib/events/hours-workbook.js:42-43`）。`blood-week-download`（`workflow-api.js:627`）则在 HEAD 也执行 `sendHoursWorkbook`（两次生成整个工作簿）。
  - 原生调用方：`public/app/console/pages/hours-workspace.js:144-145`（`download()` 调 `downloadFile`）及 `:299`（按钮 `try{await download();}catch(error){reportError(error,'暂不可下载');}`）——这个 catch 只能捕获 HEAD 的错误，永远捕获不到随后 GET 的错误。
  - 出错响应格式：`lib/http/request-middleware.js:57-68` 的 `sendFailure` 在响应头未发出时统一 `sendJson`（`Content-Type: application/json`，无 `Content-Disposition: attachment`）。
  - 对照正确实现：同一项目的 `requestBlob`（`public/app/core/api.js:409-414`）在 `!response.ok` 时先解析 JSON 并抛带服务端 message 的 `ApiError`，只有成功才返回 `blob`——Next 的 `hours-embed.tsx:415` 与 `registry-api.ts:361` 正是这样做的。
- **触发条件**：`hours-export` 或 `blood-week-download` 的 `HEAD` 请求在请求预算内成功返回，但紧接着浏览器发出的 `GET` 失败（例如大活动第二次 `exportDraft` 计算超时预算耗尽、工作簿生成抛错、连接中断、权限在两次请求间被收回）。
- **根因**：用「两次独立 HTTP 请求（HEAD + GET）」模拟一次原子下载，HEAD 又不完整执行 GET 的生成逻辑；前端在浏览器原生导航/下载发起时即认为成功，丢失了对真实下载请求的状态码与响应体校验。
- **用户影响**：在 HEAD 成功而 GET 失败时，浏览器会把错误响应体按 `<a download="…志愿时长录入表.xlsx">` 的文件名下载下来——用户拿到一个内容是 JSON 错误文本、Excel 打不开的文件，并且页面**没有任何失败提示**（`downloadFile` 已正常 resolve）。此外每次正常下载都把昂贵的 `exportHours`（全量台账读取 + 逐条 `evidence`/`assertReviewedLedger`）在 HEAD 和 GET 中完整跑两遍，HEAD 还不记审计日志。
- **严重度**：P2（代码缺陷确定；下载出坏文件且零提示需 HEAD 与 GET 之间出现差异失败，概率低于第 16 条的必现问题）
- **建议修复**：废弃 `downloadFile` 的 HEAD 预检模式，原生 `hours-workspace.js` 和 `special-registry-workspace.js` 统一改用 `requestBlob` GET，拿到非 JSON 的 `blob` 后再创建临时 object URL 触发下载；若确需 HEAD 预检，则后端 HEAD 必须执行与 GET 完全一致的业务与生成校验（在写出前构建好 buffer）并保持审计口径一致，但最佳方案仍是单请求 `requestBlob`。
- **防回归测试建议**：模拟 `HEAD` 返回 200、`GET` 返回 409 JSON 或 503 的场景，断言下载函数 reject 且页面弹出对应 message、绝不产生下载事件；正常导出断言只发出一次 GET（无 HEAD），且后端审计记录一次 `workflow.hours.export`。

---

### 附：已重点核查、未发现对应缺陷的相邻点（避免后续重复误报）

1. **正常写后的服务端表级缓存失效（带表名的 `workflowRows`/`scopedRows`/`eventRows`）**：`trackClient`（`lib/cache/write-tracker.js:43-72`）在 `updateRow/appendRow/batchUpdateRows/batchAppendRows/deleteRow` 完成前序 `.then` 中同步调用 `invalidateWrittenSnapshots` → `invalidateDisplayReads([table])`，且 `displayRead` 在写请求中走请求级 `requestReads`（`display-reads.js:117-118`）按 `entry.tables` 清理；主流程写后鉴权与写内重读直读权威源，未发现主流名单/终审写入因服务端表标签写错而持续脏读（问题集中在第 13 条的 `tables=[]` 调用与第 10 条的浏览器缓存）。
2. **`requestBlob` 下载错误解析**：报名导出 `registration-export`、时长模板 `running-template`、最终表下载 `final-hours-download` 使用 `requestBlob`，在 `!response.ok` 时解析 JSON 错误并抛 `ApiError`，不会把 JSON 错误存成 Excel（第 16、17 条仅涉及仍使用 `downloadFile` 或裸 `<a>` 的路径）。
3. **并发重复入账与重复提交的后端防重**：时长入账幂等键 `SERVICE:`/`FINAL:`/`RUNNING:`、最终表导出 `finalHours.requestToken` 幂等分支（`final-hours.js:482`）、草稿提交 claim + 原子 CAS（`workspace-submissions.js:53-68`）、补录 `requestId` 指纹核对（`manual-hours.js:49-73` 与 `activity-lifecycle-store.js:70-73`）均能阻止重复建单/重复累加；相关缺陷主要在前端 409/409-uncertain 后的恢复体验（第 7、8、9、10、11 条）。
4. **CSRF 与 Origin 组合安全性**：workflow 所有 mutating 路由（含 `workspace-drafts`、`/portal/workflow` 学生端）在 `lib/events/workflow-api.js:175-176` 统一校验 `requireCsrf`（先于 `workspaceDraftRoutes` 分发），配合 `SameSite=Lax; HttpOnly` 会话 Cookie（`server.js:4215`）未发现 CSRF 绕过；Origin 校验问题仅为特定反代/端口形态下的误拦截（第 14 条）。
5. **`synchronizeHours` 不在 `serial` 内是刻意设计且受独立租约保护**：`hours-posting.js:132-164` 有 `active` 单飞、`store.acquire(owner)` 跨进程租约/心跳，且按人分组通过 `withGroup`（`writeHours`）进队列，不属于无保护并发写。

---

## 专项三：Overlay 守卫、竞态与下载超时

- **仓库 / 基准**：`/Users/laurantwang/Documents/ChatGPT/NJURedCross`，`main` @ `345508ea`（`345508eafa9ef36144997267272e285c7228d0fe`）
- **审计方式**：只读仓库（未修改任何仓库文件），逐文件 Read + TypeScript AST 全量扫描 `setBusy`/`setSaving`/`setSubmitting`/`setLoading` 的 try/catch/finally 路径、`markSaved` 上下文、`useAsyncRegion`/`useDrawerDraft` 调用点、模块级缓存键、`requestBlob`/`fetch` 超时与 `URL.revokeObjectURL` 时序，并对照 `web/NOTES.md` §3 / §11.13 / §11.29 / §11.30 / §11.44、`public/app/ui/overlay.js`、`public/app/ui/drawer-draft.js` 及本地安装的 Radix `1.3.4` 与 Next `16.5.1` 源码。
- **下文文件路径均相对于仓库根目录**，所有行号均在上述 commit 实测核对。
- **结论概览**：共 **17 条**（**已确认缺陷 15 条**，其中 P1 8 条 / P2 7 条；**高风险疑点 2 条**，均 P2）。P0 = 0（未将“需网络异常/`onClose` 抛错才触发”的路径夸大为必现 P0）。

#### 严重度口径
- **P1**：有确定性业务交互路径或常见操作序列即可复现，导致保存后抽屉不关/幽灵抽屉、按钮失效、必现误弹放弃确认、登出或换号后展示他人私有数据、后端已写入但前端表现异常引导重复操作。
- **P2**：需要特定时序窗口（240ms 退场、首帧 rAF）、外部异常/网络挂起、跨标签换 cookie 后触发刷新，或局部下载/导出中断；代码路径与因果链明确，但非常规单次点击必现。

#### 条目索引

| # | 严重度 / 状态 | 一句话问题 | 主要位置 |
|---|---|---|---|
| 1 | P1 已确认 | `useDrawerDraft` 的 `isBusy` 读 state，保存成功同批关闭被旧 `busy=true` 拒绝（4 文件 10 抽屉） | `_activity/registration-detail.tsx:452` 等 |
| 2 | P1 已确认 | 声明式浮层 `props.open→false` 走带守卫 `close()`，拒绝后不回写 `open` → 取消按钮死 + 幽灵抽屉 | `web/components/ui/overlay/declarative.tsx:65` |
| 3 | P1 已确认 | 物资资料编辑抽屉异步 schema 播种后未 `markSaved` → 未编辑也必弹放弃确认 | `_materials/stock/edit-drawer.tsx:69` |
| 4 | P1 已确认 | 4 个物资回执抽屉点「完成」/X/Esc 必弹「放弃未保存的修改？」 | `_materials/stock/create-drawer.tsx:72` 等 |
| 5 | P1 已确认 | `FlowReviewDrawer` 保存后抽屉不关且手动关闭必弹脏确认（`close` 早于 busy 复位 + `saving` 入快照） | `_materials/flows/flow-review-drawer.tsx:65` |
| 6 | P1 已确认 | `ScanDrawer` 提前 `markSaved` + `next()` 未等关旧就开新 → 放弃确认叠在新抽屉上 | `_materials/stock/scan-drawer.tsx:71` |
| 7 | P2 已确认 | `<Dialog.Root open>` 恒 true，退场 240ms 吞下层 Esc/点击并困焦点于 `inert` 节点 | `web/components/ui/overlay/host.tsx:50` |
| 8 | P2 已确认代码缺陷（需 `onClose` 抛错触发） | `teardown` 裸调 `onClose` 在排 `remove` 前，抛错使 `closed` entry 永留栈、全屏锁死 | `web/components/ui/overlay/store.ts:116` |
| 9 | P2 已确认代码路径 | 草稿守卫一次性 rAF 基线：后台标签页挂起 `closePending`，首帧前 `markSaved` 被覆盖 | `web/components/ui/overlay/draft.ts:61` |
| 10 | P2 已确认 | `PersonalActivitySlot` `load` 无序列守卫且重载不置 `loading`、换号不重载 → 旧响应覆盖/错人数据 | `web/components/portal/events/personal-activity.tsx:158` |
| 11 | P1 已确认 | `/workflow-events` 退出登录后仍向匿名访客展示前账号报名记录与资料 | `workflow-events/_workflow-events/workflow-events-view.tsx:748` |
| 12 | P1 已确认 | 通知中心跨账号双路径残留：fresh 晚到响应回写 `cache`，抽屉 `region.data` 与 shell `todos` 被旧会话覆盖 | `web/components/console/todos.ts:79` |
| 13 | P2 已确认代码路径 | `MeView`/`TasksView` 只按布尔 `authenticated` 重载，A→B 直换不重载 → 永久显示 A 的资料/申领 | `app/(portal)/me/_me/me-view.tsx:136` 等 |
| 14 | P2 已确认 | `requestBlob` 无超时/无 body 停滞计时 → 账本导出、原件下载、zip 下载按钮永久 busy | `web/lib/api.ts:363` |
| 15 | P2 已确认 | 下载 objectURL 过早/卸载即 revoke 致下载静默中断但提示成功；zip 全量入内存无勾选上限 | `web/components/console/_reimbursements/ledger/download.ts:14` |
| 16 | P2 高风险疑点 | `useOverlayBridge` 只在 mount 读 `beforeClose`/`dismissible`，后续 props 更新丢失 | `web/components/ui/overlay/declarative.tsx:42` |
| 17 | P2 高风险疑点 | `useAsyncRegion` 对 `load` 身份变化不重载、`<AsyncRegion>` 无 key 复用风险（`ReviewDrawer` 调用点未加 key） | `web/components/ui/async-region.tsx:60` |

---

### Overlay / Drawer / Modal 守卫管线（#1–#8）

#### [P1 · 已确认缺陷] 10 个活动抽屉 `useDrawerDraft` 的 `isBusy` 读 React state：保存成功后 `isBusy()` 仍读到旧的 `true`，抽屉拒绝关闭并变成“幽灵表单”，取消/主按钮随之失效
- **主题**：守卫管线（同时是典型 effect 顺序 + stale closure 竞态）。
- **代码位置与证据**：
  - `web/components/ui/overlay/draft.ts:70`：`canLeave` 首行 `if (isBusy()) return false;`；`draft.ts:110-112` 用无依赖数组的 `useEffect(() => { latest.current = options; })` 在 **commit 后（passive effect）** 才刷新 `latest.current`。
  - `web/components/ui/overlay/declarative.tsx:39-70`（`:65-69`）：声明式 `<Drawer>/<Sheet>` 在 `props.open` 变 `false` 的 `useEffect` 里调 `controller.close()`。React passive effect **子组件先于父组件执行**：`<Drawer>` 在页面组件内是子 fiber，它的 close effect 先于页面组件里 `useDrawerDraft` 刷新 `latest.current` 的 effect 执行。`requestClose`（`store.ts:136-137`）同步调到 `canLeave` 首行 `isBusy()`，拿到的仍是上一次 commit 闭包里的 `busy === true`。
  - 代码库自己已在 `web/components/console/_activity/hours-embed.tsx:307-309` 写下这条规则并改用 ref（`hours-embed.tsx:389-390` 用 `editBusyRef.current`），但以下 4 个文件 10 个抽屉仍在读 state：
    1. `web/components/console/_activity/registration-detail.tsx:452-454`（`rejectBusy`、`leaveBusy`、`leaveBatchBusy`）；对应成功关闭点：`:460-465`（`confirmReject`：`setRejectBusy(false)` 与 `setRejectRows(null)` 在同一 `await` 后续体中被自动批处理）、`:479-482`（`reviewLeave`）、`:536-538`（`submitBatchLeave`）。
    2. `web/components/console/_activity/running-detail.tsx:329-331`（`editorBusy`、`leaveBusy`、`reasonBusy`）；关闭点：`closeEditor` `:333-337`（被 `:349`、`:367` 在 `try` 内 `finally` 前调用）、`reviewLeave` `:479-481`、`submitReason` `:498-500`。
    3. `web/components/console/_activity/legacy-detail.tsx:423,430`（`editSaving`、`reasonSaving`）；关闭点：`submitReason` `:579-581`、`saveEditInformation` `:948-950`。
    4. `web/components/console/_activity/final-hours-detail.tsx:204-205`（`editBusy`、`batchBusy`）；关闭点：`saveEdit` `:236-239`、`saveBatch` `:302-305`。
- **触发条件**：在上述任一抽屉中填写内容并点击保存/确认，后端写入成功。
- **根因**：`setBusyState(false)` 与关闭抽屉的 state（如 `setLeaveTarget(null)`）在同一批次提交渲染；子 `<Drawer>` 的 `[props.open]` effect 先于父组件 `useDrawerDraft` 更新 `latest.current` 的 passive effect 执行，导致 `canLeave` 读到旧 `busy=true` 返回 `false`；`declarative.tsx:67-69` 只在 `closed === true` 时清理 `controllerRef`，守卫拒绝后浮层保持打开且父 `open` 已是 `false`。
- **用户影响（前端无法操作/中断）**：后端已写入并弹出成功 toast，但抽屉不关；随后 `setHeader`/`setBody` effect（`declarative.tsx:72-82`）照常把界面刷成 `leaveTarget === null` 对应的兜底态——例如请假抽屉标题从「批准请假」翻成「**驳回请假**」（`registration-detail.tsx:1224`），正文姓名变空（`:1244`），footer 主按钮和「取消」（`onClick={() => setLeaveTarget(null)}`）因 `leaveTarget` 已为 `null` 成为**完全无响应的死按钮**。用户极易误以为未保存而重复提交。最终只能靠 X/Esc（`host.tsx` 直接 `requestClose`）退出。
- **建议修复**：这 4 个文件全部改为 ref 镜像 busy（`busyRef.current` 在 `setBusy` 同一同步语句内赋值，`isBusy: () => xxxRef.current`），并在成功分支先落 `xxxRef.current = false` 再关抽屉；同时在 `useDrawerDraft` 内部用 `useLayoutEffect`（或直接在 effect setup 之外同步更新）维护 `latest.current`，消除子 close effect 先于父 `latest` 更新的窗口。
- **防回归测试建议**：对这 10 个抽屉写 React Testing Library / 浏览器参数化测试：打开抽屉 → 填字段 → mock 写接口成功 → 断言 `[role="dialog"]` 在 1 个 tick 内 detached（或 `getOverlaySnapshot()` 不再含该 entry），且不弹出「放弃未保存的修改？」，不出现标题翻成「驳回请假」的空表单残留。

---

#### [P1 · 已确认缺陷] 声明式 overlay 在 `props.open` 变 `false` 时以带守卫的 `controller.close()` 关闭；守卫拒绝后不回写 `onOpenChange(true)`，导致浮层与父 `open` 永久脱钩、footer「取消」按钮失效、内容被清空
- **主题**：声明式与命令式共用守卫管线的契约（NOTES §3「声明式 `<Drawer>/<Modal>/<Sheet>` 与命令式 API 共用同一守卫管线」、`declarative.tsx:9` 自称「`onOpenChange` is the source of truth for the parent's `open` state」）。
- **代码位置与证据**：
  - `web/components/ui/overlay/declarative.tsx:65-69`：
    ```ts
    void controller.close().then((closed) => {
      if (closed && controllerRef.current === controller) controllerRef.current = null;
    });
    ```
    `controller.close()` 走完整守卫（`store.ts:131-145`），守卫返回 `false` 时只留 `controllerRef.current` 不动，**从不调用 `props.onOpenChange(true)` 让父组件把 `open` 改回 `true`**。另外若 `closed === true`，`teardown` 中的 `onClose`（`declarative.tsx:55-58`）已同步把 `controllerRef.current` 置为 `null`，使 `:68` 的 `controllerRef.current === controller` 恒为 `false`（该赋值实际不可达，进一步说明这段同步逻辑未经推敲）。
- **触发条件（无需任何竞态，100% 可复现）**：使用声明式 `<Drawer open={target !== null}>` 且 footer「取消」按钮直接改父 state（而非调 `controller.close()`）的抽屉——典型实例：
  - `web/components/console/_activity/registration-detail.tsx:1222-1234`（请假审批，`leaveTarget !== null`，取消 `onClick={() => setLeaveTarget(null)}`）及 `:1172-1184`（报名失败原因）；
  - `web/components/console/_outreach/pipeline/review-drawer.tsx:143`（`close = useCallback(() => setOpen(false), [])`）、`:358-379`（footer `:377`「取消」调 `close`，内部 `useState` 的 `open` 直接置 `false`）；
  - `web/components/console/_activity/final-hours-detail.tsx:822-833`（`editing !== null`，取消 `setEditing(null)`）及 `:898-909`（`batchOpen`）；
  - `web/components/_outreach` 之外的 `web/components/console/_activity/legacy-detail.tsx:1798-1808`（`reasonTarget !== null`，取消 `setReasonTarget(null)`）。
  用户输入内容（脏）→ 点 footer「取消」→ 弹出「放弃未保存的修改？」→ 用户在确认框上点「**取消**」（反悔，想继续编辑）。
- **根因**：父组件已经把自己的 `open`/`target` 置为关闭态，桥接层却拿这个“关闭意图”去跑关闭守卫；守卫拒绝时桥接层既不恢复父 `open=true`，也不卸载 store entry，使 React 父状态（`open=false`）与 store `entries`（仍在挂载）永久分叉。随后用户再点 footer「取消」执行 `setLeaveTarget(null)` / `setOpen(false)`，因为 state 值没变，`props.open` 仍是 `false`，`useOverlayBridge` 的 `[props.open, kind]` effect（`declarative.tsx:70`）**不会重跑**。
- **用户影响（前端无法操作/中断）**：
  1. 浮层留在屏幕上，但 `leaveTarget` 已是 `null`：标题变「驳回请假」、正文变「：未填写原因」；`outreach` 审核抽屉中若 `open` 内部置 false，`onClosed` 也未触发，父级 `reviewItem` 与浮层状态不一致。
  2. **footer「取消」按钮永久失效**（点多少次都是同值 setState no-op）。用户只能再按 X 或 Esc 重新触发一次守卫，且这次还可能再弹一次放弃确认。同样地，任何父级程序化 `setOpen(false)`（如保存后外部关窗）都会意外触发一次脏确认弹窗。
- **建议修复**：区分「用户在浮层内请求关闭（X/Esc/遮罩）」与「父组件主动把 `open` 置为 `false`」：
  - 父 `open: true → false` 是父级已做出的决定，桥接应静默关闭/摘 entry（调用不跑业务守卫的关闭通道，或先 `guard.release`/内部 bypass flag 再 `controller.close()`），而不是再跑一遍 `canLeave`；
  - footer 的「取消」按钮统一改为调 `controller.close()`（走守卫管线），不要直接 `setOpen(false)`；
  - 若保留 `props.open` 触发 `controller.close()` 的设计，守卫返回 `false` 时必须回调 `latest.current.onOpenChange?.(true)` 把父状态拉回 `true`，并修正 `controllerRef` 清理条件。
- **防回归测试建议**：以 `registration-detail` 请假抽屉与 `outreach` 审核抽屉为对象做浏览器测试：填脏 → 点 footer「取消」→ 在 `.overlay-modal` 中点「取消」→ 断言抽屉仍在且标题/正文未变（仍是「批准请假」和原姓名）、再点 footer「取消」→ 放弃确认 → 抽屉关闭且 `onOpenChange(false)` 只触发一次。

---

#### [P1 · 已确认缺陷] 物资资料编辑抽屉（`EditDrawer`）异步加载 schema 播种后未 `markSaved()`，表单刚加载完未改一字就被判为脏，取消/X/Esc 必弹「放弃未保存的修改？」
- **主题**：草稿守卫基线契约（`protectDrawerDraft`）。
- **代码位置与证据**：
  - `web/components/console/_materials/stock/edit-drawer.tsx`：`:60-61` `values`/`initial` 初值为 `{}`；`:69-72` `useDrawerDraft(controller, { readExtraState: () => ({ values, loaded: Boolean(schema) }), isBusy: () => busyRef.current })`（**未传 `readFields`**，用默认 DOM 快照）。
  - `edit-drawer.tsx:74-96` `load()` 异步 `await fetchSchema()` 后才 `setSchema(payload); setValues(next)`；`:98-100` 挂载后异步触发；`:222` `{schema ? LABELS.map(... <Field .../>) : null}` 在 schema 到达前**不渲染任何表单控件**（显示 `loading` 骨架）。
  - `web/components/ui/overlay/draft.ts:55` 默认 `readFields` 为 `fieldSnapshot(document.getElementById(drawer.id))`（抓 DOM `input, textarea, select`）；`:61-67` 在**下一个 `requestAnimationFrame`** 抓取基线 `saved`；`:71-72` 比较 `capture() === saved`，不等则弹 `confirmAction({ title: '放弃未保存的修改？' })`。
  - `edit-drawer.tsx` 全文唯一的 `markSaved()` 在提交成功处（`:163`），schema 播种完成后**没有**重设基线。
- **触发条件**：在物资台账打开任一物资的「编辑/资料维护」抽屉，等表单字段加载出来，不做任何修改直接点 footer「取消」（`edit-drawer.tsx:200` `onClick={close}`）或 X/Esc。
- **根因**：抽屉先于数据打开，首帧 rAF 基线抓的是 `schema === null` 的空表单 DOM 与 `{ values: {}, loaded: false }`；网络响应（正常耗时几十~几百毫秒，远晚于首帧 rAF）到达后 `values` 被填入物资真实值、`loaded` 变 `true`、DOM 挂出全部 `<Field>`，`capture()` 与基线必然不等。仓库内同类抽屉（`contact-drawer.tsx:89-95`、`admin-information-drawer.tsx:125-131`）已经写明「React 里抽屉先开、数据后到，播种提交后必须重设基线，否则未编辑的表单也被判为脏」并实现了 `useEffect` 播种后 `markSaved()`，`EditDrawer` 漏掉了这一步。
- **用户影响（前端无法操作/中断）**：每次打开编辑物资抽屉、未改任何内容点取消，都会被拦下并要求确认「放弃未保存的修改？」。长期训练用户习惯性点「放弃修改」，使真正的未保存修改保护形同虚设，并打断正常编辑流。
- **建议修复**：仿照 `contact-drawer.tsx:90-95`，在 `load()` 播种完成、`<Field>` 已提交的 `useEffect`（依赖 `schema`/`initial`/`guard`）里调用 `guard.markSaved()`；更稳妥的是给 `EditDrawer` 传 `readFields: () => values`（用 React state 快照代替 DOM 快照）并在 `values` 播种 effect 中 `markSaved()`。同时修正 NOTES §11.30 相关结论，避免误以为该抽屉只需处理提交关闭。
- **防回归测试建议**：mock `fetchSchema` 延迟 100ms 返回，挂载 `EditDrawer` → 等表单 `input` 值就绪 → **不做任何输入**直接触发 `controller.close()` / 点取消 → 断言返回 `true`、不出现 `.overlay-modal` 的「放弃未保存的修改？」；再手动改一个字段断言守卫正常拦截。

---

#### [P1 · 已确认缺陷] 4 个物资回执抽屉（新增/库存出入库/启用停用/借用出库归还）成功回执页点「完成」/X/Esc 100% 误弹「放弃未保存的修改？」
- **主题**：草稿守卫快照与回执视图切换（NOTES §11.30 已知它们“成功后故意留在打开状态展示回执，不调用 `close()`”，但漏查了用户随后关闭回执时守卫的表现）。
- **代码位置与证据**：
  - 根因在 `web/components/ui/overlay/draft.ts:28-45`（`fieldSnapshot` 只收 `input, textarea, select`）与 `:55,56,72`：默认快照包含抽屉 DOM 内全部表单控件值；一旦 body 换成不含表单控件的回执组件，`fieldSnapshot` 返回空数组（或少大量项），`JSON.stringify` 必与基线不同。
  - 4 处同时叠加 `readExtraState` 含 `receipt: Boolean(receipt)` 与 `setReceipt` 后同步 `markSaved()`（`markSaved` 同步执行 `capture()`，读到的是上一 commit 的 `receipt=false` 和尚未卸载的表单 DOM）：
    | 抽屉 | guard `readExtraState` | `setReceipt` + `markSaved` | body 切到 `<Receipt>` | 「完成」按钮 |
    |---|---|---|---|---|
    | 新增物资 `stock/create-drawer.tsx` | `:72-75` | `:176-186` | `:234-235` | `:215`（`close` 在 `:114-117`） |
    | 库存操作 `stock/transaction-drawer.tsx` | `:80-83` | `:151-152` | `:166-168` | `:280`（`close` 调 `controller.close()`） |
    | 启用/停用 `stock/availability-drawer.tsx` | `:46-49` | `:76-81` | `:130-131` | `:112`（`close` 在 `:51-54`） |
    | 出库/归还 `applications/fulfilment-drawer.tsx` | `:100-103` | `:214-223` | `:241-243` | `:394`（`close` 在 `:105-108`） |
  - 对比仓库内正确处理同一问题的先例：`web/components/console/_community/drawers/submission-review-drawer.tsx:126-130` 注释「the done phase replaces the body (no inputs left in the DOM), which would otherwise look like a dirty draft」并改用 state 快照；`app/(portal)/morning/_components/morning-invite-drawer.tsx:147-150` 的 `finish()` 先 `guard?.release()` 再关。
- **触发条件**：在任一上述抽屉完成一次真实的出库/归还/新增/停用提交，后端返回成功并显示 `<Receipt>` 回执页，然后点击「完成」（或按 X/Esc）。
- **根因**：回执页把表单 `<Field>` 全部卸载换成纯文本 `<Receipt>`，`readExtraState().receipt` 也从 `false` 变为 `true`，而基线 `saved` 仍是表单态快照 → `canLeave` 的 `capture() === saved` 恒为 `false` → 走 `confirmAction('放弃未保存的修改？')` 分支。所有 `close` 回调在 `controller` 非空时只调 `controller.close()`，不会再走 `onOpenChange` 兜底。
- **用户影响（前端无法操作/中断）**：**每一次**成功登记结束后，点「完成」都会弹出「关闭后，本次填写的内容不会保留」的警告框——明明写入已经落库成功，却吓唬用户“填写内容不会保留”，容易误导用户以为没保存而点「取消」再去重复提交库存/归还流水（虽然部分有幂等键，但风险提示与事实完全相反）；用户必须点「放弃修改」才能关掉成功回执。
- **建议修复**：回执阶段不应再受表单脏守卫约束：
  - 参考 `morning-invite-drawer.tsx:148`：进入回执态或点「完成」时先 `guard?.release()` 再关（若希望保留守卫句柄，可在 `close` 成功回执分支直接调 `onOpenChange(false)` 并配合 `useOverlayBridge` 的程序化关闭直通修复）；
  - 或参考 `submission-review-drawer.tsx:128`：把 `readFields` 改为稳定的 React state 字段快照，且 `readExtraState` **不要放入 `receipt`/`phase` 等视图切换标记**，在 `receipt` 提交后的 `useEffect([receipt])` 中 `guard.markSaved()` 重设基线（注意要等 `<Receipt>` 已 commit）。
- **防回归测试建议**：对这 4 个抽屉参数化测试：填表 → 提交成功 → 出现回执文本 → 点「完成」→ 断言**不出现**「放弃未保存的修改？」modal 且抽屉在退场后从 `entries` 消失；对 X 关闭路径同样断言无二次确认。

---

#### [P1 · 已确认缺陷] `FlowReviewDrawer`（流水核查）保存说明后抽屉不关、手动关闭必弹脏确认；恢复同步成功后同样误报脏
- **主题**：busy 守卫与关闭时序（NOTES §11.30）+ 基线内容污染。
- **代码位置与证据**（`web/components/console/_materials/flows/flow-review-drawer.tsx`）：
  - `:65-68`：`useDrawerDraft(controller, { readExtraState: () => ({ note, synced, saving, retrying }), isBusy: () => busyRef.current })` —— 把瞬态 `saving`/`retrying` 放进了脏快照。
  - `:70-73`：`close` 只调 `controller.close()`，不调 `onOpenChange(false)`。
  - `:88-106`（`save`）：`:88-89` `busyRef.current = true; setSaving(true);` → `await reviewFlow(...)`（网络期间 React 已提交 `saving: true`，`latest.current.readExtraState` 闭包里的 `saving` 已是 `true`）→ `:94` `guard?.markSaved()`（**基线记下 `saving: true`**）→ `:95` `onDone()` → `:96` `close()` → `finally` `:104-105` 才把 `busyRef.current = false; setSaving(false)`。
  - 父级挂载 `web/components/console/_materials/flows/flows-region.tsx:178-181,378-388`：`afterWrite` 只做 `void reload(); void reloadFlows()`（**不关抽屉**），且 `<FlowReviewDrawer ... open>`（`:381`）的 `open` 是字面量 `true`，只有 `onOpenChange(false)` → `setReview(null)` 才能关闭它。
  - `:128-145`（`retry`）：`:128` `setSynced(true)` 在 `:133` `guard?.markSaved()` **之前同步调用但未 commit**，`markSaved` 仍采到旧 `synced: false`（且 `retrying: true`）；`finally` 后 `synced: true, retrying: false` 与基线不符。
  - `:166` footer「关闭」按钮 `onClick={close}`（`disabled={saving || retrying}`，保存结束后恢复可点）。
- **触发条件**：打开任一物资流水的核查抽屉 → 修改核查说明 → 点「保存核查说明」；或点「恢复同步」确认成功。
- **根因**：三层叠加：
  1. `close()` 在 `finally` 执行前同步运行，`canLeave` 首行 `isBusy()`（`busyRef.current` 仍为 `true`）立刻拒绝（NOTES §11.30 已明令禁止的同款写法，这里漏改）。
  2. 父组件 `open` 恒 `true`、`onDone` 又不关闭，因此拒绝后抽屉**必定留在屏幕上**（不像 `props.open` 会变 false 的场景还有第二次 effect 关闭机会）。
  3. 快照包含 `saving`/`retrying`，且 `markSaved` 在状态提交前调用，导致基线与 finally 之后的快照永远不相等。
- **用户影响（前端无法操作/中断）**：写入已经保存成功并提示「核查说明已保存」，抽屉却纹丝不动地留在屏幕上；用户再点「关闭」或 X/Esc 想退出，又被弹「放弃未保存的修改？」。恢复同步成功后抽屉同样残留并在下次关闭时误弹放弃确认。用户必须点「放弃修改」才能离开一个已经保存成功的表单。
- **建议修复**：
  - `save` 成功分支改为 `guard?.markSaved()` → `busyRef.current = false; setSaving(false);`（同步落 ref/state）→ `onDone()` → `onOpenChange(false)`（或保留 `close()` 但确保 `busyRef` 已先落 false；优先直接调 `onOpenChange(false)` 并配合 #2 的程序化关闭修复）。
  - `readExtraState` 只保留业务字段（`{ note, synced }` 或仅 `{ note }`），移除 `saving`/`retrying`；`retry` 中如需基线覆盖 `synced`，用 `readExtraState` 读 ref 或在 `synced` commit 后的 effect 里 `markSaved()`。
- **防回归测试建议**：浏览器/RTL 测试挂载 `FlowReviewDrawer`（外层模拟 `flows-region` 的 `open` 固定为 true、`onDone` 只刷新列表）：修改 note → 保存 → 断言抽屉消失且无二次确认弹窗；另测 `retry` 成功后手动点「关闭」，断言直接关闭不弹「放弃未保存的修改？」。

---

#### [P1 · 已确认缺陷] `ScanDrawer` 只读定位后提前 `markSaved` 采到旧 `item`，导致关闭必误弹脏确认；`next()` 不等旧抽屉关闭就开新抽屉，「放弃修改」弹窗直接叠在新开的出入库抽屉上
- **主题**：`markSaved` 同步快照竞态 + 多层浮层叠加顺序。
- **代码位置与证据**（`web/components/console/_materials/stock/scan-drawer.tsx`）：
  - `:47-50`：`useDrawerDraft(controller, { readExtraState: () => ({ located: item?.code ?? null }), isBusy: () => busyRef.current })`。
  - `:68-72`：`lookup` 成功分支 `setItem(null)`（`:68`）→ `await scan(value)` → `setItem(payload.item)`（`:71`）→ 紧接同步 `guard?.markSaved()`（`:72`）。
  - `:53-56` `close` 只 `void controller.close()`（fire-and-forget，不返回 Promise 也不等待）；`:90-96` `next` 为 `close(); openTransactionDrawer(target, { defaultOperation: operation, onDone });`（`close()` 未 `await` 即同步开新抽屉）；`:154-169`「入库」「出库」按钮调 `next`。
  - `web/components/ui/overlay/draft.ts:86-88`：`markSaved()` 立即执行 `saved = capture()`；`useDrawerDraft` 的 `readExtraState` 包装读 `latest.current`（`draft.ts:117`），仍是**上一次已 commit 渲染**的闭包（`item` 还是 `null`）。
- **触发条件**：打开扫码定位抽屉 → 输入编码触发 `lookup` 成功（第一次定位前 `item` 为 `null`）→ (a) 直接点取消/X/Esc 关闭，或 (b) 点击结果卡上的「入库」或「出库」。
- **根因**：`setItem` 与 `markSaved` 在同一个同步微任务里执行，React 尚未重渲染，`latest.current.readExtraState` 仍捕获旧 `item === null`，把 `located: null` 写成基线；随后渲染提交，`located` 变为 `payload.item.code`，快照与基线不等 → 一次纯读取的定位被误判为未保存编辑。
- **用户影响（前端无法操作/中断）**：
  - 场景 (a)：只读扫码查了一下物资，关闭抽屉却被质问「放弃未保存的修改？」。
  - 场景 (b)（更乱）：点「入库」→ `close()` 启动异步守卫并在 `await baselined`（`draft.ts:71`）让出微任务 → `next()` 同一同步帧继续执行 `openTransactionDrawer` 把**新 TransactionDrawer 挂上栈顶** → 微任务恢复后 `ScanDrawer` 的守卫判脏，`confirmAction` 再把「放弃未保存的修改？」Modal **盖在刚打开的 TransactionDrawer 上面**。用户看到刚点开新窗口就被问“关闭后本次填写内容不保留”，若点「取消」，新 TransactionDrawer 不会关闭，底下的旧 ScanDrawer 也没关，两层抽屉 + scrim 叠在一起，焦点恢复目标混乱。
- **建议修复**：`lookup` 成功不要把 `located` 当脏字段（定位是只读预览，不是表单草稿）——可从 `readExtraState` 移除 `located`，或改用 ref 同步写入 `locatedRef.current = payload.item.code` 后再 `markSaved()`；`next` 改为 `async` 并先 `guard?.markSaved()`（在正确基线下）再 `const ok = await controller?.close()`，`if (ok) openTransactionDrawer(...)`（或先显式关闭确认完成再挂载下一抽屉，避免关旧开新同时进行）。
- **防回归测试建议**：打开 `ScanDrawer` → mock `scan` 成功 → 断言直接点取消/X 不弹确认即关闭；另测定位成功后点「入库」→ 断言**不出现**「放弃未保存的修改？」modal、栈中最终只剩 1 个出入库抽屉（`getOverlaySnapshot().filter(e => e.kind !== 'menu').length === 1`）。

---

#### [P2 · 已确认缺陷] `<Dialog.Root open>` 恒为 `true`，退场 240ms 内关闭中的浮层仍占据 Radix 栈顶：吞掉下层浮层的 Esc、拦截点击，并在 `inert` 节点上保留 FocusScope 导致焦点掉落
- **主题**：焦点恢复、嵌套层级与 Esc 处理（NOTES §3「焦点与 modality」及 top-only Escape）。
- **代码位置与证据**：
  - `web/components/ui/overlay/store.ts:87`（`OVERLAY_EXIT_MS = 240`）、`:116-128`：`teardown` 只置 `entry.closed = true; entry.closing = true; notify()`，entry **继续留在 `entries` 数组 240ms**，直到 `setTimeout(remove, OVERLAY_EXIT_MS)` 才 `filter` 移除。
  - `web/components/ui/overlay/host.tsx:50-55`：`<Dialog.Root open ...>` 的 `open` 是**字面量 `true`**（不是 `!entry.closed` / `!entry.closing`），因此 Radix 的 `Presence` 不会因 `open` 变 false 而启动退出，浮层一直完整挂载到 240ms 后 `entries` 移除。
  - `host.tsx:46`（`locked = !entry.dismissible || entry.closing`）、`:66`（`inert={entry.closing || undefined}`）、`:75-83`：`onEscapeKeyDown` 在 `locked` 时 `event.preventDefault()`；`onPointerDownOutside` / `onInteractOutside` 在 `locked` 时也 `preventDefault()`。
  - 对照本地 Radix 源码（已读 `web/node_modules/@radix-ui/react-dismissable-layer/dist/index.mjs`）：`isHighestLayer` 决定哪个层在 `document` 上挂 **capture 阶段** `keydown` 监听（`layers` 是 `Set`，按 mount 顺序，退场 entry 未卸载就一直是最后一个）；只有最高层的 Escape 处理会运行，且 `handleKeyDown` 在 `event.defaultPrevented` 时不再 `onDismiss`。`DialogContentModal`（`react-dialog/dist/index.mjs`）传 `trapFocus: context.open`（即恒 true）和 `disableOutsidePointerEvents: context.open`（恒 true），所以退场期间 `body` 的 `pointer-events: none`、FocusScope 的 focusin 捕获仍然生效。
  - 对照原生 `public/app/ui/overlay.js:27-37`：`teardown` **同步**执行 `stack.splice(index, 1)`、`entry.scrim.inert = true`、`entry.releaseFocus?.()`、`entry.releaseKey?.()`，视觉退场动画与交互栈完全解耦。
- **触发条件**：在非 `prefers-reduced-motion` 环境（默认用户），关闭任意上层浮层（如确认 Modal、嵌套抽屉）后的 **240ms 退场动画期间**：立即对下层抽屉按 Esc、或立即点击下层抽屉/按 Tab。
- **根因**：React 版把 `closing` 视觉状态与 Radix 的 `open`/DismissableLayer/FocusScope 交互生命周期绑在了一起（`Dialog.Root open` 写死 true），没有像原生那样在 `teardown` 同步摘除交互栈。
- **用户影响（前端无法操作/中断）**：
  - 键盘用户按 Esc 关掉弹窗后紧接着按 Esc 关抽屉，**第二次 Esc 被正在退场、已是 `inert` 的弹窗捕获并 `preventDefault` 吞掉**（退场弹窗自身因 `closing` 锁死不关，下层抽屉也收不到 Esc）——表现为 Esc 间歇性“失灵/卡死”。
  - 退场 FocusScope 仍 `trapped: true` 但内容已 `inert`，此间焦点若落到下层抽屉，`focusin` 捕获会尝试把焦点拉回不可聚焦的 `inert` 节点，浏览器拒绝后焦点停在 `<body>`；且焦点归还回调 `onCloseAutoFocus` 要等 240ms 卸载才触发。此间点击下层抽屉会被仍 `pointer-events: auto` 的退场 scrim 挡住，且 `onPointerDownOutside` 被 `locked` 吞掉。
- **建议修复**：让 Radix 的 `open` 反映真实开关态（`<Dialog.Root open={!entry.closed && !entry.closing}>` 并用 `forceMount` 配合 CSS 动画控制退场，或在退场时 `modal={false}`/摘除 `DialogContent` 的 `trapFocus` 与 `disableOutsidePointerEvents`）；最小改动方案是在 `entry.closing` 时给 `Dialog.Content` 传 `onEscapeKeyDown={(e) => { if (entry.closing) { e.stopPropagation(); return; } ... }}` 不足以解决（capture 在 document 先跑），正确做法是 `entry.closing` 时不再渲染 `Dialog.Content` 的交互包装，改用非 FocusScope/非 DismissableLayer 的纯展示 Portal 承载 240ms 退场动画（与原生 `surface` 脱离 `stack` 一致）。
- **防回归测试建议**：Playwright 实测：开 Drawer A → 在其上开确认 Modal B → 点确认关闭 B → **立刻（<100ms）按 Esc 关 A** → 断言 A 正常进入关闭流程（出现脏确认或直接关闭）；另测 B 关闭后 50ms 内对 A 内 input 调用 `.focus()` 断言 `document.activeElement` 不被抢回 B。

---

#### [P2 · 已确认代码缺陷（触发条件：`onClose` 回调抛异常）] `teardown` 在安排 `remove` 定时器之前无保护地同步调用 `entry.onClose?.()`，一旦抛错将永久残留 `closed` 状态的遮罩与 `inert` 浮层，全站无法点击且无法通过任何关闭接口清除
- **主题**：关闭幂等与异常路径（NOTES §3「抛错也保持打开；关闭幂等且防重入」——此处在半关闭态抛错导致既不完整关闭也无法恢复打开）。
- **代码位置与证据**（`web/components/ui/overlay/store.ts`）：
  - `:116-128`：
    ```ts
    function teardown(entry: OverlayEntry) {
      if (entry.closed) return;
      entry.closed = true;
      entry.closing = true;
      notify();
      entry.onClose?.();        // :121 —— 裸调用，抛错则跳过后续所有清理调度
      const remove = () => { ... };  // :122-125
      if (prefersReducedMotion()) remove();
      else setTimeout(remove, OVERLAY_EXIT_MS);
    }
    ```
  - `:138-141`：`teardown(entry)` 在 `requestClose` 的 `try` 内调用，`onClose` 抛错被 `catch { return false; }` 吞掉并返回 `false`（对外谎报“没关闭”），但 `:118` 的 `entry.closed = true` 与 `:119` `entry.closing = true` 和 `:120` `notify()` 已经生效。
  - `:133`：`requestClose` 开头 `if (!entry || entry.closed || entry.closePending) return false;` → 之后任何 `controller.close()` / X / Esc 都直接返回 false。
  - `:153-156`：`detachOverlay` 开头 `if (!entry || entry.closed) return;` → **连绕过守卫的静默摘除函数也拒绝清理 `closed === true` 的 entry**。
  - 可达 `onClose` 调用点：`declarative.tsx:55-58` 的 `onClose` 会执行业务方传入的 `latest.current.onController?.(null)` 与 `latest.current.onOpenChange?.(false)`（自定义回调完全可能抛错）；`web/components/console/_activity/approval-detail.tsx:150-152` 的 `onClose` 调 `afterChange()`（若同步段抛错同样触发）；`store.ts:208` `setCloseGuard` 对非函数参数抛 `TypeError`——已 grep 全部 `setCloseGuard` 调用点，均传函数或 `null`，**未发现传非函数的实际调用点**（此处如实说明，不虚报该路径已被触发）。
- **触发条件**：任一已挂载浮层的 `onClose`（含声明式 `onOpenChange(false)` 回调链或 `onController(null)` 回调）同步抛出异常。
- **根因**：`teardown` 没有遵循“先完成内部清理与资源回收（安排移除、解除 trap），最后 best-effort 通知外部回调并 try/catch 隔离”的顺序；同时 `detachOverlay` 用 `entry.closed` 而不是“是否已不在 `entries` 中”作为幂等判断，把半关闭状态的 entry 永久锁死在数组里。
- **用户影响（前端无法操作/中断）**：一旦触发，`entries` 中永远留着一个 `closed: true, closing: true` 的 `<DialogSurface>`：它仍渲染全屏 `.overlay-scrim`（`z-index: var(--z-overlay)`）和 `inert` 的 `Dialog.Content`，Radix `open` 恒 true 继续锁 body `pointer-events: none`、捕获焦点并隐藏背景。用户看到屏幕变暗或残影，**整站所有按钮无法点击、键盘焦点被吞，任何关闭操作都无效，只能刷新整个浏览器页面**。
- **建议修复**：
  - `teardown` 先把 `remove` 排好（或先执行 DOM/栈清理状态），再用独立 `try { entry.onClose?.(); } catch { /* report to telemetry */ }` 包裹回调，确保回调异常不影响 entry 移除与退场；
  - `requestClose` 中若 `teardown` 已置 `closed` 就不应返回 `false`（应返回 `true` 并隔离回调异常）；
  - `detachOverlay` 去掉 `entry.closed` 早退限制，改为幂等地从 `entries` 中过滤并清除对应退场定时器。
- **防回归测试建议**：单元测试给 `mountOverlay({ onClose: () => { throw new Error('boom'); } })` 挂一层遮罩，调 `controller.close()` 后推进 `OVERLAY_EXIT_MS` 假定时器（并单独测 `prefersReducedMotion()` 为 true 分支），断言 `getOverlaySnapshot()` 为空、`document.body.style.pointerEvents` 已还原、无残留 `.overlay-scrim`。另测 `detachOverlay` 对 `closed` entry 也能清出数组。

---

### 竞态与 stale closure（#9–#10）

#### [P2 · 已确认代码路径] `protectDrawerDraft` 用一次性 `requestAnimationFrame` 建基线：后台标签页 rAF 不派发会使 `canLeave` 永久挂起并卡死 `requestClose` 的 `closePending` 锁；首帧前 `markSaved()` 会被稍后 rAF 回调覆盖基线
- **主题**：守卫异步等待与重入锁（`requestClose` 防重入）的交叉竞态。
- **代码位置与证据**：
  - `web/components/ui/overlay/draft.ts:61-67`：
    ```ts
    let saved: string | null = null;
    const baselined = new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        saved = capture();
        resolve();
      });
    });
    ```
    `:62` 没有保存 rAF 句柄，也没有在 `release()` / 卸载时 `cancelAnimationFrame` 或提前 `resolve`。
  - `draft.ts:69-72`：`canLeave` 中 `if (isBusy()) return false;` 之后执行 `await baselined;`（即使 `markSaved()` 已经给 `saved` 赋过值，`canLeave` 仍然要等这个 `baselined` Promise 才 resolve）。
  - `draft.ts:86-91`：`markSaved()` 直接 `saved = capture()`；`release()` 只调 `drawer.setCloseGuard(null)`，**不会 resolve `baselined`**（已在执行的旧 `canLeave` 仍在等 rAF），且 rAF 回调之后照常执行 `saved = capture()` 覆盖基线。
  - `web/components/ui/overlay/store.ts:131-145`：`requestClose` 在 `entry.closePending = true` 后 `await entry.closeGuard()`；`closePending` 直到该 Promise settle 的 `finally` 才复位（`:143`），而 `closePending === true` 期间所有 `requestClose` 在 `:133` 直接返回 `false`。
- **触发条件**：
  - (a) 抽屉在 `document.hidden === true` 的后台标签页被打开并装上守卫（例如跨标签流程/深链在后台标签页恢复、页面隐藏期间由异步回调 `openDrawer`），随后在该标签页仍处于后台时触发程序化 `controller.close()`（例如超时自动关闭、远端状态同步关闭）。浏览器按 HTML 规范在隐藏文档中**暂停派发 `requestAnimationFrame`**，`baselined` 一直不 resolve。
  - (b) 抽屉挂载后、首个 rAF 回调触发之前（同一帧内，例如 mount effect 中同步初始化/预填后立即 `markSaved()`），调用方先调了 `markSaved()` 建立基线，随后首帧 rAF 回调才执行并覆盖 `saved`。
- **根因**：把基线就绪和守卫释放都绑在一个不受生命周期管理的裸 `requestAnimationFrame` 上，且 `canLeave` 无条件等待 `baselined` 而非只在 `saved === null` 时等待。
- **用户影响（前端无法操作/中断）**：
  - (a) 后台期间 `controller.close()` 永不 settle，`entry.closePending` 卡在 `true`；用户切回标签页之前/期间所有程序化关窗请求静默返回 false（若后台触发了路由/弹窗状态变更，浮层与路由状态脱钩）。虽然切回可见标签后 rAF 会补发使 Promise 恢复，但后台期间关闭锁完全死锁且无遥测/无提示。
  - (b) 首帧 rAF 前的 `markSaved()` 被静默覆盖，基线变成 rAF 时刻的新快照（可能把刚发生的编辑错误地标为“已保存”，或在 DOM 尚未稳定时采到中间态）。
- **建议修复**：基线改为同步兜底 + 异步校正：`canLeave` 里只在 `saved === null` 时 `await baselined`；`markSaved()` 立即 `saved = capture()` 并置 `baselinedDone = true`（或 resolve `baselined` 并取消未执行的 rAF，防止 rAF 后续覆盖）；`release()` 时 `cancelAnimationFrame` 并 resolve `baselined`。更进一步：不要用 rAF 等 DOM，直接读 React state/ref 快照即可同步拿基线。
- **防回归测试建议**：单测 mock `requestAnimationFrame` 为手动触发队列：挂载 `protectDrawerDraft` 后先调 `guard.markSaved()`（此时 `capture` 返回 A），再把模拟状态改为 B 后手动 flush rAF 回调，断言基线仍是 A 而非被覆盖成 B；另测不 flush rAF 直接调用 `canLeave()`（在已 `markSaved` 情况下）应立即 resolve `true`。

---

#### [P2 · 已确认缺陷] `PersonalActivitySlot`（活动详情页“我的参与”）`load` 无序列/Abort 守卫且重载不置 `loading: true`：并发响应乱序覆盖，A→B 换号永久显示上一账号的报名与反馈记录
- **主题**：旧请求晚到覆盖新对象 / 跨账号 stale closure（未用 `useAsyncRegion`，自写 `useState` 异步加载）。
- **代码位置与证据**（`web/components/portal/events/personal-activity.tsx`）：
  - `:146-156`：`const { authenticated, ready } = usePortalSession()`（`usePortalSession` 只暴露布尔 `authenticated` 和 `session` 对象，本组件没取 `session`），`state` 初值 `loading: true`。
  - `:158-181`：`load` 依赖 `[event]`，`await Promise.all([request('/api/portal/workflow/me'), ...])` 后直接 `setState({ records: ..., feedbacks, ..., loading: false })`——**开始时没有 `setState(... loading: true)`，完成时没有 sequence 或 AbortController 检查，也没有 sessionRevision 检查**。`request` 的 GET `timedRead` 保护的是超时与重试，不会替调用方丢弃过期的组件内旧响应。
  - `:183-186`：`useEffect(() => { if (!ready || !authenticated) return; void load(); }, [ready, authenticated, load, tick])` —— 依赖里没有 `session.user?.username` 或 `getSessionRevision()`。
  - `:188-216`：渲染只按 `!ready || !authenticated` 返回 null、`state.loading` 显骨架，随后直接把 `records={state.records}`、`feedbacks={state.feedbacks}` 交给 `<PersonalActivityCard>`，并把 `onRefresh={load}`（`:214`）交给卡片（卡片上的刷新按钮会调用 `onRefresh`）。
- **触发条件**：
  - 乱序：组件挂载的 `load()` 尚在途中（`state.loading` 初值 true 时不一定显示可点刷新，但上次 `load` 完成后用户连续点卡片内刷新按钮，或 `tick` 重试与卡片 `onRefresh` 同时触发），两个 `load()` 并发，**先发起的慢请求后返回**，直接覆盖后返回的新数据。
  - 错人：用户在标签页 1 开着活动详情页（`PersonalActivitySlot` 已展示 A 的报名记录），在标签页 2 退出 A 并登录 B（替换同源 session cookie）；回到标签页 1 做一次触发 CSRF 刷新的写操作或调用 `refreshSession()`（`web/lib/api.ts:220-226` 在 403 `csrf_failed` 且 revision 未变时自动 `refreshSession()` 并 `setSession(B)`）→ `onSessionChange` 发出 `username` 从 A 变 B、但 `authenticated` **从 true 到 true 不变** → `PersonalActivitySlot` 的 effect（`:186`）不重跑，页面**无限期展示 A 的个人报名记录和私人反馈内容**给 B。即使 A→退出→B 走了一次 `authenticated=false`（`:188` 隐藏），B 登录后 `load()` 发起时 `state.loading` 仍是 A 留下的 `false`（`:176`），导致在 B 的请求完成前**无任何骨架地直接展示 A 的 `state.records` 与 `state.feedbacks`**。
- **根因**：自写数据加载绕过了 `useAsyncRegion` 的 sequence/错误清理契约；reload 依赖布尔 `authenticated` 而非账号身份/revision；把 `loading` 只当初始值而不作为每次请求的起点状态。
- **用户影响（前端无法操作/中断）**：切换活动/刷新后显示旧的报名进度或他人报名记录与反馈内容（错人数据），用户据此判断自己是否已报名/已签到而重复报名或误提交反馈。
- **建议修复**：
  - 为 `load` 加 `seqRef`（`const seq = ++seqRef.current`，setState 前校验 `seq === seqRef.current`）和 `readSession: getSessionRevision()` 请求参数（`api.ts:123,179-183` 已内置该守卫，跨会话响应会直接抛 401 `session_changed`）；
  - 每次 `load` 开始先 `setState(s => ({ ...s, loading: true }))`（或在切换对象/账号时清空 `records/feedbacks`）；
  - effect 依赖加入 `session.user?.username ?? ''` 或 `getSessionRevision()`，并在 `!authenticated` 时重置 `state` 为初始空态。
- **防回归测试建议**：mock 两次 `/api/portal/workflow/me` 返回不同 `registrations`（第一次延迟 500ms、第二次延迟 50ms 先完成），断言最终渲染第二次的数据而非第一次覆盖；mock `onSessionChange` 从 A（authenticated）变为 B（authenticated）断言触发重新请求且加载期间不展示 A 的记录卡片。

---

### 多页 / 跨标签共享状态与跨账号隔离（#11–#13）

#### [P1 · 已确认缺陷] 在 `/workflow-events`（含 `?view=records`）退出登录后，前账号的个人报名记录、个人资料与「已报名」状态仍完整展示给匿名访客
- **主题**：跨会话残留缓存 + `useAsyncRegion` `lazy` 语义 + 视图门控缺失（NOTES §3 要求「401/403 必须清空」「无数据或 401/403 必须清空」的脱敏精神；`useAsyncRegion` 顶部注释 `async-region.tsx:11-12` 也承诺“未经授权视图绝不残留”）。
- **代码位置与证据**：
  - `web/components/ui/async-region.tsx:48-55,94-96`：`state`（含 `data`、`loaded`）只在 `reload()` 内被重置或写入；挂载 effect 为 `useEffect(() => { if (!lazy) void reload(); }, [lazy, reload])` —— **`lazy` 从 `false` 变 `true`（登出）时不会调 `reload`，也绝不会清空已有 `state.data` 和 `loaded: true`**。
  - `app/(portal)/workflow-events/_workflow-events/workflow-events-view.tsx`：
    - `:249-250` `account` 和 `wishes` 两个私有区域写 `lazy: blocked || !authenticated`；组件 `WorkflowEventsView`（`:101`）自身**没有**像 `/community` 的 `CompanionPlans`（`app/(portal)/community/_community/community-view.tsx:136` `key={session.authenticated ? 'member:' + session.user?.username : 'guest'}`）那样按账号加 `key`。
    - `:256` `registrations = account.data?.registrations ?? NO_RECORDS`（取自 `account.data`，不是会话状态）。
    - `:705-714` `recordsRegion` 直接由 `account.data ? <RecordsRegion records={visibleRecords} ... profile={account.data.profile} .../> : null` 构成；`RecordsRegion`（`_workflow-events/records.tsx:66,117-125`）直接渲染 `records.map` 的 `<RegistrationRecord>`（定义于 `:169` 起，接收 `onLeave`/`onAttendance` 回调渲染请假/上传签到照片操作）和 `profile`。
    - `:748-751`：`{recordsOnly ? (<> ... {recordsRegion} ...` —— **`recordsOnly` 分支渲染 `{recordsRegion}` 之前没有检查 `authenticated`**（对比 `:774` 非 `recordsOnly` 分支外层写了 `{authenticated ? (`）。`recordsOnly` 来自 URL `query.get('view') === 'records'`（`app/(portal)/workflow-events/_workflow-events/workflow-query.ts:48`），退出登录不会改变 URL，因此 `recordsOnly` 保持 `true`。
    - 即使在普通视图（非 `recordsOnly`），`listBody`（`:646-656`）也会把残留的 `registrations` 传给 `<BloodCalendar registrations={registrations}>` 和 `<OrdinarySessions registrations={registrations}>`（这些分支在 `:765` 无 `authenticated` 门控）：
      - `_workflow-events/shift-detail.tsx:97-105`：`existing` 查找在 `if (authenticated)` 分支**之前**——只要旧 `registrations` 里有该活动记录，就渲染 `<RegistrationCallout record={existing} />`（报名回执卡片）而非报名/登录引导。
      - `_workflow-events/ordinary-sessions.tsx:168-177`：`own` 为 true 就渲染 `label = '已报名'`。
  - 退出登录链路（无 401、无 region reload）：`web/lib/auth.ts:60-65` `logout()` 请求 `/api/auth/logout` 后 `finally { setSession(null); }`（登出 POST 本身若成功不会触发 `request` 对 401 的 `setSession(null)` 之外的区域清理；即便登出请求失败 `finally` 也本地清会话）→ `setSession(null)`（`web/lib/api.ts:104-114`）同步触发 `onSessionChange` → `usePortalSession`（`web/components/portal/session-gate.tsx:48-51`）`setSession(next)` 更新本地 React state → `WorkflowEventsView` 原地以 `authenticated = false` 重渲染，**不会向服务端发出任何让 `account` 区域 401 的请求**。因此 `useAsyncRegion` 既不清数据也不重新加载，`account.data` 完整保留。
- **触发条件**：登录账号 A，在已迁移的 Next 前端打开 `/workflow-events?view=records`（我的报名记录页）或普通 `/workflow-events` 并选中已报名班次 → 直接点击页面头部「退出登录」（不跳转/不整页刷新的情况下）。若站点退出登录会跳转离开页面则该路径被跳转掩盖，但只要 SPA 内退出后停留或回退（bfcache/Next router cache 复用组件 state）也会暴露。
- **根因**：`useAsyncRegion` 在 `lazy` 切 true 时保留 `data` 与 `loaded` 的设计，叠加调用方假定“`authenticated` 变 false 会自动清空私有 region”并把部分私有渲染分支（`recordsOnly` 的 `recordsRegion`、传给班次列表的 `registrations`）放在 `authenticated` 判断之外。
- **用户影响（前端无法操作/中断）**：在公用电脑/借用电脑上点击“退出登录”后，前用户以为个人信息已清除，但屏幕上仍显示其「我的报名与签到」卡片列表、个人资料 `profile`、各班次「已报名」标记和报名回执；匿名访客还能点击卡片上的请假/上传凭证按钮，触发一串 401 报错或误导性弹窗。A→B 直接换会话（`authenticated` 一直 true）时这些记录同样不重载，错人展示。
- **建议修复**：
  - 在 `WorkflowEventsView` 外层按 `session.authenticated ? `member:${session.user?.username}` : 'guest'` 加 `key`（与 `community-view.tsx:136` 完全一致的做法，最彻底），或在 `useAsyncRegion` 层支持传入 `resetKey`（如 `getSessionRevision()`），revision 变化时重置 `state` 并 bump `sequence`；
  - 同时把 `:748` 的 `recordsOnly` 分支的 `recordsRegion` 也用 `{authenticated && ...}` 包起来，并在 `!authenticated` 时给 `listBody` 传空 `registrations`（双保险）。
- **防回归测试建议**：Playwright 登录合成账号 A 打开 `/workflow-events?view=records` 等列表出现 → 调页面内退出（`logout()` 后 `setSession(null)`）→ 断言页面**不出现** A 的报名编号/姓名卡片区（`#workflow-records` 的私有记录列表）、不显示 `RegistrationCallout`；另测在普通视图退出后各班次的 aria/文本不含「已报名」。

---

#### [P1 · 已确认缺陷] 通知中心跨账号污染双路径：`readNotifications({fresh:true})` 晚到响应在换号清缓存后回写模块 `cache`；`NotificationsDrawer` 的 `useAsyncRegion` 与打开状态未随会话隔离，把 A 的待办经 `onPayload` 重新写回 shell `todos`
- **主题**：跨账号缓存清理与在途 Promise 晚到回写竞态（与近期修复的“换号后丢弃旧会话响应”同类，但通知中心这条链路未隔离）。
- **代码位置与证据**：
  - 模块级缓存无会话版本号（`web/components/console/todos.ts`）：
    - `:56-57` `let cache: TodoPayload | null = null; let inFlight: Promise<TodoPayload> | null = null;`
    - `:69-82`：`readNotifications({ fresh = false })` —— 非 fresh 走 `if (!fresh && cache) return cache;`（`:70`）；`fresh = true` 时 `:79-80` `const payload = await pending; cache = payload;` —— **在 `await` 之后无条件写 `cache = payload`，没有 `sessionRevision` / generation 校验，也没有核对请求发起时的账号**。
    - `:90-93` `clearTodoCache()` 只是把 `cache`/`inFlight` 置 null，无法阻止已发出的旧 `pending` 在之后 resolve 时重新写入 `cache`。
  - Shell 换号处理遗漏通知抽屉状态（`web/components/console/console-shell.tsx`）：
    - `:172-188`：`onSessionChange` 里当 `sessionKey(next)` 变化时执行 `chromeVersion.current += 1; clearTodoCache(); resetConsoleWarm(); setTodos(null); setPaletteOpen(false); setInspector(null);` —— **唯独没有调用 `setNotificationsOpen(false)`**（全文 grep `setNotificationsOpen` 只有 `:262/:347/:423/:458` 的 `setNotificationsOpen(true)`，从未在会话变化或关闭chrome时置 false）。
    - `:469` `<NotificationsDrawer open={notificationsOpen} onOpenChange={setNotificationsOpen} route={pathname} onPayload={setTodos} />` 常驻挂载（不随 `notificationsOpen` 卸载）。
  - `NotificationsDrawer` 与 `useAsyncRegion`（`web/components/console/notifications-drawer.tsx`）：
    - `:46-54` `useAsyncRegion<TodoPayload>({ load, lazy: !open })`；`load` 透传 `{ fresh: bypass }` 给 `readNotifications({ fresh: bypass })`。
    - `:65-67` `useEffect(() => { if (region.data) onPayload?.(region.data); }, [region.data, onPayload])` —— 抽屉自己拉到 `region.data` 会直接推给 shell 的 `setTodos`（覆盖 rail 角标）。
    - `web/components/ui/async-region.tsx:65-86`：`sequence` 只在 `reload()` 被调用时 `++sequence.current`（`:68`）；会话变化时没有任何代码 bump `sequence` 或清空 `region.data`/`loaded`。
- **触发条件**：
  - 路径 A（晚到响应回写缓存与列表，明确的时序竞态）：账号 A 打开通知中心并点击「重新统计」（`notifications-drawer.tsx:56-60` `reload(true)` → `readNotifications({ fresh: true })` 发起 `?fresh=1` 请求，**注意非 `inFlight` 路径**，`:73` 的 `inFlight` 复用管不到它）→ 请求尚未返回时发生账号切换（另一标签换号后本标签会话刷新，或本标签 A 登出 B 登录触发 `onSessionChange`）→ `console-shell` 执行 `clearTodoCache()`、`setTodos(null)` 并加载 B 的 `todos` → 此时 A 的旧 `?fresh=1` 响应晚到：
    1. `todos.ts:80` 把 A 的 payload 重新写进模块 `cache`，此后任何 `readNotifications({ fresh: false })`（`:70`）都会直接拿到 **A 的待办缓存**而不发请求；
    2. `NotificationsDrawer` 的 `useAsyncRegion` `sequence` 未被换号 bump，`:72-74` 判定 `current === sequence.current` 通过 → `setState({ data: A的payload, ... })` → `:66` effect 触发 `onPayload(A的payload)` → `setTodos` **把刚清成 null/刚换成 B 的 rail 角标和通知数据覆盖回 A 的数据**，同时打开着的抽屉直接渲染 A 的待办列表。
  - 路径 B（开着抽屉直接换号，零竞态）：抽屉开着（`open=true, lazy=false`）时 `onSessionChange` 换号 → `setNotificationsOpen` 未被调用，抽屉保持打开 → `lazy` 不变 false→false 不重载，`region.data` 又是 A 的 → **B 无限期看着 A 的待办列表**。即便抽屉是关着的，换号后 B 第一次打开抽屉时 `lazy` true→false 虽会触发 `reload()`，但由于 `region.loaded` 仍为 A 留下的 `true`，`async-region.tsx:112` 骨架条件 `region.loading && !region.loaded` 为 false，**请求途中直接展示 A 的待办列表**。
- **根因**：通知缓存 `cache` 与 `NotificationsDrawer` 组件内 region 状态都只认 `pathname`/挂载生命周期，不认 `sessionRevision`/账号身份；`clearTodoCache` 没有 generation 版本号来作废已在途的 fresh 请求，shell 清 `todos` 与抽屉内 `region.data` 不是同一个状态源（双向 `setTodos`/`onPayload` 互相覆盖）。
- **用户影响（前端无法操作/中断）**：换号后 B 的侧边栏待办角标、通知中心列表显示成 A 的待办事项（包含他人姓名、投稿/报销/物资申请标题等敏感业务摘要），B 可能误点 A 的待办深链；数据在 B 手动强刷前持续错误，表现为“换号后数据串了/改了角标又跳回去”。
- **建议修复**：
  - `todos.ts` 引入 `let todoGeneration = 0`，`clearTodoCache()` 中 `todoGeneration += 1`；`readNotifications` 记录调用时 `const gen = todoGeneration` 和 `const sessionRev = getSessionRevision()`，`await` 后仅在 `gen === todoGeneration && getSessionRevision() === sessionRev` 时才写 `cache`（或抛 `session_changed` ApiError 拒绝把旧数据交给 UI）；所有请求（含 fresh）都传 `readSession: getSessionRevision()` 给 `request`（`api.ts:123` 原生支持在会话变更时拒绝响应）。
  - `console-shell.tsx:172-188` 的 `onSessionChange` 增加 `setNotificationsOpen(false)`，并按 `key={sessionKey}`（或 `session.user?.username`）给 `<NotificationsDrawer>` 加 key，强制换号卸载重挂内部 `useAsyncRegion`，杜绝 `region.data` 跨账号复用。
- **防回归测试建议**：模拟可控延迟的 `request`：A 触发 `readNotifications({ fresh: true })`（挂起）→ 调用 `setSession(B)` 并 `clearTodoCache()` → B 调 `readNotifications({ fresh: true })` 先返回 B 数据 → 再 resolve A 的旧请求 → 断言 `cache` 与 `ConsoleShell` 收到的 `todos` 都是 B 的、绝不是 A 的；另测抽屉打开状态下切会话，抽屉被关闭且重开后不闪现旧账号条目。

---

#### [P2 · 已确认代码路径（触发前提：同标签会话发生 `authenticated` 恒为 true 的 A→B 替换）] `MeView`、`TasksView` 等门户私有视图只按布尔 `authenticated` 决定加载，`useAsyncRegion` 实例未按账号 key 隔离：同标签 A→B 换会话时永久展示 A 的个人资料/申领记录
- **主题**：跨账号缓存 key/状态隔离（`useAsyncRegion` 未随身份失效）。
- **代码位置与证据**：
  - 共性根因：`web/components/ui/async-region.tsx:65-96` —— `reload` 是 `useCallback(..., [])` 恒定引用，`useEffect(() => { if (!lazy) void reload(); }, [lazy, reload])` 只在 `lazy` 布尔翻转时重跑；`data`/`loaded` 从不因身份或 `load` 变化自动失效。
  - `MeView`（`app/(portal)/me/_me/me-view.tsx`）：`MeView`（`:111`）未按 username 加 key，内部 `:129-137` `member`、`extras` 均 `lazy: true`；重载 effect `:144-148` 依赖的是 `[ready, reloadExtras, reloadMember]`，而 `ready = capability.loaded`（`:127`）只是公开接口 `/api/public/warmth/capabilities` 是否已加载——**换号后 `ready` 根本不变**，effect 永不重跑。外层 `PortalGate`（`app/(portal)/me/page.tsx` 包裹，`web/components/portal/gate.tsx:75-83,105-116`）在 `resolvePortalSession` 仍返回 `true`（B 也是登录态）时执行 `setStatus('allowed')`，React 对相同字符串 state bail out，**`MeView` 不会卸载重挂**，于是 `member.data`（A 的会员资料）与 `extras.data`（A 的生日/温暖计划数据）继续渲染给 B。
  - `TasksView`（`app/(portal)/tasks/_tasks/tasks-view.tsx`）：`:85` `const { authenticated, ready } = usePortalSession()`；`:93-104` `tasks`/`claims` 的 `useEffect` 依赖 `[authenticated, reloadTasks, reloadClaims]`，无 username/revision。A→B 直换时 `authenticated` 恒 true → 不重载，B 在「我申领的」标签页看到 A 的 `myClaims`（`ClaimCard`）和 `model.myStars`（`:198`）。另外即使经过登出（`authenticated` false）再登录 B，`:186` 仅检查 `!authenticated` 隐藏，`tasks.loaded`/`claims.loaded` 在 A 时期已是 true，重登后 `claims.loading && !claimsReady`（`:259`）骨架不出现，**新请求途中直接渲染 A 的 `myClaims`**。
  - 会话如何在标签页内发生 A→B 而 `authenticated` 不变：跨标签共享同一 cookie 名——标签页 2 退出 A 登录 B 后，标签页 1 内任意非 GET 请求收到 403 `csrf_failed` 会触发 `web/lib/api.ts:220-226` 自动 `await refreshSession()`，从 `/api/auth/session` 读到 B 并 `setSession(B)`（`api.ts:105-108` 检测 `username` 变化会 bump `sessionRevision` 并通知 `onSessionChange`，但 `state.authenticated` 在 B 上仍是 true）。这说明代码库已有 `sessionRevision`/`getSessionRevision` 机制（`api.ts:99-101` 注释「Local generation for private reads, including A → B → A account switches」），但这些视图没有消费它。
- **触发条件**：两个标签页先后切换登录账号后，回到仍挂载 `MeView`/`TasksView` 的原标签页并触发一次会话刷新（CSRF 自动刷新或页面内 `refreshSession`），全程不整页刷新。
- **根因**：组件把“是否登录（boolean）”当成“哪个账号（identity）”来驱动私有数据生命周期，忽略了库内已专门提供的 `sessionRevision` 与 `username` 变化语义。
- **用户影响（前端无法操作/中断）**：B 在「会员中心」「任务申领」长期看到 A 的资料、生日计划信息和已申领任务卡片（错人数据残留）；基于 A 的 `task` 状态点击申领又会用 B 的 CSRF 提交，状态认知与真实账号权限错位。
- **建议修复**：在门户私有视图顶层消费 `getSessionRevision()` / `session.user?.username`：要么像 `CompanionPlans` 一样给视图主体加 `key={`${username}:${revision}`}` 直接重挂载所有私有 region（最简单、无残留窗口），要么给 `useAsyncRegion` 增加可选 `scopeKey` 参数（内部 `useEffect` 监听 `scopeKey` 变化时重置 `loadedRef`/`startedRef`/`sequence` 与 `state` 并按 `lazy` 重载）。
- **防回归测试建议**：挂载 `MeView`/`TasksView` 并返回 A 的数据后，不经历 `authenticated=false` 直接触发 `setSession(B)`（模拟 CSRF `refreshSession` 换号）→ 断言组件重新发起 A→B 对应的新请求，且在请求完成前不渲染 A 的姓名/`myClaims`。

---

### 长任务 / 下载 / 上传超时与 Blob 内存（#14–#15）

#### [P2 · 已确认缺陷] `requestBlob` 完全绕过读超时与响应体停滞计时，多个下载/导出按钮在响应体挂起时永久 busy（按钮卡死转圈）
- **主题**：fetch 无超时导致永久 pending 的按钮 busy（对照 NOTES §3 / `api.ts` 顶部承诺的 12s 预算与 6s 停滞计时，以及 NOTES §11.19「二进制下载走 `requestBlob`」）。
- **代码位置与证据**：
  - `web/lib/api.ts:289-335` 的 `timedRead`（12s 总预算 + 6s inactivity timer + 流式读取 `onProgress`）**只被 `request` 的 GET 分支调用**（`:341-356`）。
  - `web/lib/api.ts:363-459`：`requestBlob` 直接调 `executeBlob`（`:428`），**不经过 `timedRead`、没有任何默认 deadline/timeout**：
    - `executeBlob`（`:387-388`）`await fetch(path, init)` 只在调用方传 `options.signal` 时才有取消能力；
    - `:411` `const blob = await response.blob();` 一次性缓冲整个响应体，**没有流式 `reader.read()` 的 `onProgress` 停滞检测**；`options.onProgress` 只在 `requestBlob` 的响应头回调里调用了一次（`:428-432`），响应头之后 body 下载/停滞期间回调再不触发，`performRequest` 中 `:248` 那种 headers 到达 progress 也一样无法覆盖 body 传输期；
    - CSRF 重试路径 `:398` `return requestBlob(path, { method, body, headers, retryCsrf: false, signal })` 递归调用外层 `requestBlob`（还漏传 `onProgress`）：内外两层 `requestBlob` 各自发一条 `binary` 遥测，外层 `status` 被记录为第一次的 403 且 `outcome` 落成 `'http'`，即使内层重试成功也会多发一条假的失败遥测（观测失真附带问题）。
  - 具体把 UI 锁死的调用方：
    1. **报销账本「导出 Excel」**：`web/components/console/_reimbursements/ledger/export-panel.tsx:90-93` `runExport` 创建 `new AbortController()` 并把 `abort.signal` 传给 `reimbursementsApi.ledgerExport`（底层 `reimbursements/api.ts:241` 调 `requestBlob(..., { method: 'POST', body, signal })`）。这个 `abort` **除了组件卸载（`export-panel.tsx:59`）没有任何超时定时器去 abort 它**（对比 `:115` 的 `runArchive` 至少传了 `AbortSignal.timeout(ARCHIVE_TIMEOUT)`）。按钮 `export-panel.tsx:152` `<Button variant="primary" ... onClick={() => runExport()}>导出 Excel</Button>` 依赖 `Button` 的异步 `onClick` 自动 busy（`web/components/ui/button.tsx:85-95`）：Promise 不 settle，`busyRef`/`busy` 一直 true，`data-busy="true"` + `pointer-events:none`（`button.tsx:17,106`），按钮永久转圈不可点。
    2. **初审队列「下载原件」（重命名分支）**：`web/components/console/_reimbursements/queue/bundle-details.tsx:411-427` `renameDownload` 调 `requestBlob(file.url)` **完全不传 `signal`**，`setPending(file.url)` 只在 `finally` 复位；按钮 `:452` `loading={pending === file.url}` 在 body 挂起时永久 `loading` 且不可点击。
    3. **财务报销原件下载**：`web/components/console/_reimbursements/finance/materials.tsx:203-226` `download` 同样 `await requestBlob(file.url)` 无 `signal`，`:252` `loading={pending === file.url}` 永久 busy。
    4. **照片广场「批量下载（zip）」**：`app/(portal)/photos/_photos/photos-data.ts:180-181` `mediaDownloadZip` 调 `requestBlob('/api/public/media/download-zip', { method: 'POST', body: { ids } })` 无 signal/timeout；`app/(portal)/photos/_photos/photos-view.tsx:530-545` `downloadSelected` 传给 `BatchBar` 的 `onDownload`（`:166-168` `<Button ... onClick={onDownload}>`）返回 Promise 触发 Button 自动 busy，在服务端打包+网络传输挂起时一直转圈（前端还只提示「文件较大时请稍等」）。
- **触发条件**：下载/导出请求响应头已返回（或响应头挂起），但响应体连接停滞、极慢或代理半开连接不断开，而调用方没传 `AbortSignal.timeout`。由于非 GET 写操作（`POST` 导出）无服务端固定预算、GET `requestBlob` 也完全没接入 GET 的 12s/6s 预算，浏览器原生 `fetch` 对 body 停滞本身没有超时上限，可挂起数十分钟直到 TCP 超时或永远。
- **根因**：`requestBlob` 作为 NOTES §11.19 规定的“下载唯一入口”，没有复用 `timedRead` 对只读请求的安全预算（二进制下载中止重试不会像非幂等 POST 写入那样重复落库，即便 POST 导出/zip 也是只读副作用的读操作，完全应该设总预算与 body inactivity 计时），也没有流式 body progress 回调。
- **用户影响（前端无法操作/中断）**：弱网/代理挂起时，导出 Excel、下载原件、批量下载 zip 的按钮进入**永久 busy/转圈**状态，无法点击重试也无法取消（无取消按钮），只能刷新页面或离开当前工作台才能恢复操作；批量下载期间用户还可能以为浏览器已自动下载而反复切换勾选。
- **建议修复**：
  - 给 `requestBlob` 增加默认读预算（GET 默认对齐 `timedRead` 的 12s 总预算 + 6s 无字节进展 stall 超时；POST 导出/打包给可配置的较大默认预算如 120s，并允许调用方传 `timeoutMs` 覆盖），用 `response.body.getReader()` 流式累积（参考 `api.ts:142-157` 的流式读取写法）并在每次收到 chunk 时重置 stall timer 与触发 `onProgress`；保留 `signal` 外部取消优先级。
  - `executeBlob` CSRF 重试改为调用 `executeBlob`/`performBlobOnce` 内部函数而非递归 `requestBlob`，避免双份遥测与丢 `onProgress`。
  - `LedgerExportPanel` 的 `runExport` 除加超时外，在发起新导出前主动 `inflight.current?.abort()`，并为按钮提供「取消下载」或确保超时后错误提示文案为中文可读信息（当前 `AbortSignal.timeout` 抛出的 `TimeoutError` DOMException `.message` 是英文 `"The operation timed out."`，`messageOf` 会直接显示英文原生 message）。
- **防回归测试建议**：单测 mock `fetch` 返回 `status: 200`、带 `ReadableStream`（首 chunk 后不再推送也不关闭）：对 `requestBlob` 断言在默认 stall/预算时间内 reject `status === 408` 的 `ApiError`（`code: 'read_timeout'` 或统一超时码），并断言对应按钮 `busy` 复位、错误提示可读；另测 CSRF 403→刷新→成功重试只发一条最终成功的 `binary` 遥测记录。

---

#### [P2 · 已确认缺陷] 下载 objectURL 回收过早或组件一卸载就立即 revoke，导致下载被静默中断但界面提示「已导出/已下载」；zip 与原件全量进内存且照片批量下载无勾选数量上限
- **主题**：Blob 下载生命周期与内存问题。
- **代码位置与证据**：
  - **卸载立即撤销已点击的 objectURL**（三个 hook/模块同款）：
    - `web/components/console/_reimbursements/ledger/download.ts:14,22-30,43-46` `useBlobDownload`：定时器仅 **1000ms**（`REVOKE_DELAY = 1000`）后 `revokeObjectURL`；且卸载 cleanup（`:25-29`）**立即撤销 `urls.current` 中所有未过期 URL**。该 hook 被外宣审核抽屉跨域复用（`web/components/console/_outreach/bits.tsx:26` 重导出，`_outreach/pipeline/review-drawer.tsx:95` 使用）：`review-drawer.tsx:176-177` 调 `download(blob, ...)` 后**立刻**弹成功提示 `'审核意见已下载'`，若用户点完「生成意见 Word」顺手在 1 秒内关掉抽屉，或抽屉因提交/父级状态卸载，cleanup 会立即把正在下载的 blob URL 吊销。
    - `web/components/console/_activity/roster-api.ts:689`（`REVOKE_DELAY_MS = 60_000`）、`:700-708`：60 秒窗口更长，但卸载 cleanup（`:703-707`）同样**立刻遍历 `pending` 全部 `URL.revokeObjectURL`**。典型调用 `registration-download.tsx:56-60` 在抽屉/详情内下载报名表：用户点下载后马上关闭抽屉或切换活动（`ActivityDetail` 有 `key={row.id}`，`workspace.tsx:630`，切活动必卸载旧详情 → 卸载 `useRosterDownload`），URL 被立刻吊销。
    - `web/components/console/_reimbursements/queue/bundle-details.tsx:123-145` `usePreviewResources` 的 `track` 也是 1000ms revoke + 卸载立即 revoke 全部，`:417` `renameDownload` 把每次下载原件的 URL 都放进这套 `track`。
    - `web/components/console/_reimbursements/finance/materials.tsx:216-220` 下载原件固定 1000ms 后 revoke。
    - `web/components/console/_materials/flows/csv.ts:4-5,20`：注释写着「不再用 `setTimeout(…, 1000)` 竞态 hack；click 之后排一个宏任务即可」，于是用 `setTimeout(() => URL.revokeObjectURL(url), 0)` **0ms 回收**。实际上浏览器在 `a.click()` 之后异步解析/启动 blob 下载，0ms 宏任务反而把竞态窗口拉得更极端（WebKit/Safari 下 blob 下载已开始但尚未完成句柄绑定时被 revoke 会直接静默失败或下载出 0 字节文件）。
  - **全量 Blob 内存缓冲且无大小/数量上限**：
    - 所有下载最终都经 `api.ts:411` `await response.blob()` 把完整文件一次性物化为内存 `Blob`（无法流式落盘）。
    - 照片广场批量 zip：`app/(portal)/photos/_photos/photos-view.tsx:488-492` `toggleSelect` 对 `selected` 数组**没有任何数量上限**（`query.selected` 甚至可由 URL `sel` 参数直接注入，`photos-query.ts:32`）；`BatchBar`（`photos-view.tsx:154-168`）中 `pickReady`（`min`/`max` 精选数量限制）**只用于「提交精选申请」按钮**（`:161-163` 的 variant/hint），旁边的「批量下载（zip）」按钮（`:166`）**没有 `disabled`**，勾多少张都能发起 zip 打包。服务端打包几十上百张原图 zip（几百 MB 甚至更大）后，前端 `response.blob()` 整包吃进浏览器标签页内存，`photos-model.ts:235-244` 再为整包创建 objectURL 并固定 4000ms 后回收——4 秒对于大 zip 的下载启动同样偏短。
    - `export-panel.tsx:105-122` `runArchive` 把按月打包的全部报销材料 zip（附件原件合集，可达上百 MB）一次性读成 Blob，且超时仅 60s（`:37`），大包正常下载也可能被 60s 超时打断，提示又不区分超时与失败。
- **触发条件**：
  - 下载开始后 0~1000ms（或 60s 内）内关闭抽屉/切换活动/切换路由卸载持有 hook 的组件；或在 Safari/WebKit 下触发 0ms/1s 回收。
  - 在照片页跨文件夹/当前页勾选几十至上百张照片后点「批量下载（zip）」，或网络下载中途内存压力升高。
- **根因**：为了“防内存泄漏”把 objectURL 的回收绑在 React 组件卸载上和固定短定时器上，而浏览器下载读取 blob URL 是独立于 React 生命周期的异步过程；同时 `requestBlob` 用全内存缓冲换取代码简单，缺少大文件的流式下载（如流式转存 File System Access API / 受控 anchor 直接跳转同源下载端点）或体积预估与分批限制。
- **用户影响（前端无法操作/中断）**：用户看到「审核意见已下载」「已按当前筛选条件导出」的成功反馈，实际下载文件夹里**文件缺失或只有半截/0 字节损坏文件**（静默失败，属于下载流程被中断）；大批量 zip 下载时标签页内存暴涨导致页面卡顿甚至浏览器标签页崩溃（整个前端中断退出）。
- **建议修复**：
  - 区分「预览图 URL（与组件生命周期绑定，卸载 revoke 正确）」与「下载触发用 URL」：下载专用 URL **不要在 React 卸载 cleanup 中立即撤销**，交由延迟回收定时器（如 60s~5min）处理（组件卸载时**不要 `clearTimeout`** 把延迟回收也取消，timer 到点自行 revoke 即可，既没有泄漏也不会误杀在途下载）；删除 `csv.ts` 的 0ms 回收（改为 60s）和各处 1000ms 短回收。
  - 同源、服务端已设置 `Content-Disposition: attachment` 的下载（如 `download-zip`、导出、报名导出）优先考虑直接浏览器导航/`fetch` 流式落盘能力而非全量 `response.blob()`；若必须走 `requestBlob` 校验 CSRF/错误，则限制单次批量 zip 的最大张数/总字节数（`BatchBar` 下载按钮按体积/数量上限 `disabled` 并给出提示），`runArchive` 超时放宽至与包体大小匹配并给超时专属文案。
- **防回归测试建议**：
  - 单测 mock `URL.createObjectURL` / `URL.revokeObjectURL`：触发下载后立刻 unmount hook 组件并推进 2 秒定时器，断言卸载当下 `revokeObjectURL` **未被调用**，只有在设定长延迟到期后才回收；
  - 组件测试：在 `BatchBar` 中模拟超过单次下载上限的勾选数量，断言「批量下载（zip）」按钮 `disabled` 并显示上限说明，而精选申请按钮状态互不影响。

---

### 高风险疑点 / 冻结契约缺口（#16–#17）

> 以下两条的底层代码缺陷路径明确，但当前已排查的调用点大多有外部兜底（如 ref 型 `beforeClose`、`key` 重挂载或先置 `null` 再切换），因此按「高风险疑点 / 契约缺口」列出，如实说明现有兜底与触发条件，不夸大为线上必现 P1。

#### [P2 · 高风险疑点] `useOverlayBridge` 只在 mount 时读取 `beforeClose`、`dismissible`（及 `width`/`tone`/`workspace`/`className`），后续 props 变化从不写回 store entry
- **主题**：声明式浮层与命令式 store 的属性同步契约（与 NOTES §11.29 修过的 `title` stale 同源，当时只补了 `setHeader` 和 `setBody/setFooter`）。
- **代码位置与证据**：
  - `web/components/ui/overlay/declarative.tsx:42-60`：`mountOverlay` 只在 `props.open` 首次为 true 的分支调用，传入 `beforeClose: latest.current.beforeClose ?? null`（`:54`）、`dismissible: latest.current.dismissible`（`:50`）、`width`/`tone`/`workspace`/`className` 同理；之后 `[props.open, kind]` effect 不再重跑。
  - `declarative.tsx:72-82`：后续同步 effect 只有 `setHeader`、`setBody`、`setFooter` 三个，**没有同步 `dismissible` 和 `beforeClose` 的 effect**。
  - `web/components/ui/overlay/store.ts:78-85`：`OverlayController` 接口本身也只有 `setCloseGuard/setHeader/setBody/setFooter/close`，没有 `setDismissible` 或更新 `beforeClose` 的方法；`entry.beforeClose` 只在 `mountOverlay` 创建对象时赋值（`store.ts:194`）。
  - `host.tsx:46,75-83`：`dismissible` 决定 `locked`（Esc/外部点击是否 `preventDefault`），`entry.beforeClose` 在 `requestClose`（`store.ts:136`）每次关闭时执行。
- **已存在的受影响调用点（当前有 ref `beforeClose` 兜底）**：
  - `web/components/console/_activity/removal-dialog.tsx:180-181`：`<Modal dismissible={dismissible && !busy && pending === null} beforeClose={beforeClose}>`，其中 `beforeClose`（`:123`）是 `useCallback(() => !guardRef.current.busy && !guardRef.current.pending, [])`（读 ref）；
  - `web/components/console/_activity/approval-detail.tsx:431-432` 与 `:549-550`：`dismissible={!sending}` / `dismissible={!busy}` 配 `beforeClose={() => !sendingRef.current}` / `() => !busyRef.current`（读 ref）。
  - 已 grep 其余 `beforeClose=` 调用点（`draft-form.tsx:1087`、`blood-registration-board.tsx:670`），均捕获 ref，**当前没有把非 ref state 闭包传 `beforeClose` 的实例**（如实说明）。
- **触发条件与根因**：
  - 对现有调用点：`dismissible` 在 mount 时（`busy=false`）被固化为 `true` 写进 `entry.dismissible`；保存开始后 `entry.dismissible` 永远是 `true`，`host.tsx` 的 `locked` 不会因 `!busy` 而锁上 Esc/外部点击。目前靠 `beforeClose` 返回 `false` 才没让浮层在提交中被关掉——即**契约第一层防线（`dismissible`）形同虚设，全部压力推给 `beforeClose` 兜底**。
  - 若未来任一业务方传入捕获 state 的普通内联 `beforeClose={() => ... state ...}`（这是 `OverlayProps` 类型签名完全允许的写法）或传入 `dismissible={false}` 后异步改 `true` 解锁，由于 `entry.beforeClose`/`entry.dismissible` 从不更新，前者永久拿到旧 state 闭包，后者**永远解不了 Esc/遮罩锁死**（唯一自救是点 header 的 X，X 走 `requestClose` 看 `beforeClose`/`closeGuard` 不看 `dismissible`；若 `closeGuard` 也 stale 则彻底卡死）。
- **用户影响（前端无法操作/中断）**：
  - 现有路径下：提交进行中用户按 Esc 或点遮罩，浮层不关闭但**没有任何“正在保存请勿离开”的反馈或阻止光标/提示**，用户以为页面卡死按键失灵（`beforeClose` 返回 false 静默吞掉 Esc）。
  - 潜在路径下：非 ref 闭包 `beforeClose` stale 或 `dismissible` 由 false 解锁失败 → 浮层永久拒绝关闭/守卫行为错乱。
- **建议修复**：给 `OverlayController` 增加 `setOptions(patch: { beforeClose?, dismissible?, width?, tone? })`（或直接扩展 store 内部 `updateOverlayConfig(id, patch)`），在 `useOverlayBridge` 中用 effect 同步 `[props.beforeClose, props.dismissible, ...]` 到 store entry（注意 `beforeClose` 内联函数每次渲染变化不要触发 `notify()` 导致无意义重渲染，可只改 `target.beforeClose` 不 `notify()`，仅 `dismissible` 等影响渲染的属性变化时才 `notify()`）；或桥接统一把 `beforeClose` 包装成 `() => latest.current.beforeClose?.() ?? true`（但 `beforeClose` 为 undefined 时不能返回非 true——需精确处理 `null` 时返回 `true` 放行后续 `closeGuard`，与 `requestClose` 语义对齐：`latest.current.beforeClose ? latest.current.beforeClose() : Promise.resolve(true)`）。
- **防回归测试建议**：渲染 `<Drawer open dismissible={!busy} beforeClose={...state...}>`，切换 `busy` 与 `beforeClose` 闭包状态后：断言 Esc 在 `busy=true` 时被阻止、在 `busy=false` 时走最新闭包判断；断言 `dismissible` 从 `false` 改 `true` 后点遮罩可正常触发 `onOpenChange(false)`。

---

#### [P2 · 高风险疑点] `useAsyncRegion` 对 `load` 身份变化从不自动重载（`loadRef` 在 effect 里更新、`reload` 引用恒定），`<AsyncRegion>` 组件式封装也不随 `load` 重置：声明式/未加 `key` 的复用实例存在“切对象仍显示旧数据”陷阱
- **主题**：切换 event/draft/submission 对象后旧数据残留或显示错对象数据（竞态与缓存失效契约）。
- **代码位置与证据**：
  - `web/components/ui/async-region.tsx:60-63`：`loadRef.current = load` 在 `useEffect` 里更新；`:65-86` `reload` 是 `useCallback(..., [])`（空依赖，永远稳定）；`:94-96` 挂载/初次加载 effect 为 `useEffect(() => { if (!lazy) void reload(); }, [lazy, reload])`。
  - 结果：**只要 `lazy` 布尔值不变、调用方不手动调 `reload()`，哪怕 `load` 闭包里捕获的 `eventId`/`draftId`/`submissionId` 已经换成另一个对象，region 也永远不会重新请求，继续展示旧对象的 `data`**。组件形式 `<AsyncRegion>`（`:108-122`）内部直接调 `useAsyncRegion` 且不以任何 `key` 重置，把这个行为原样继承。
  - 仓库内多个调用点已经意识到并手写规避（`morning-view.tsx:23-25` 与 `:698-705` 注释及 ref 比较 effect、`community-birthday.tsx:12-15`、`outreach/queues.tsx:12-14` 专门写注释解释 `loadRef` 在 effect 更新所以必须在 effect 里 `reload`），但裸用 `<AsyncRegion>` 或未写对应 effect 的组件仍暴露风险：
    - `web/components/console/_outreach/pipeline/review-drawer.tsx:97-99`：`chainRegion = useAsyncRegion({ load: () => outreachApi.reviewChain(flow.contentId) })`，其 reload effect 只写了 `assigneeRegion`（`:106-110` 依赖 `resolvedCategory`），**没有对 `flow.contentId` 重载 `chainRegion` 的 effect**（只有 `:116-120` 在 `chainData` 到达时 `setChain` 的 effect）；
    - 同文件 `:398` `<AttachmentsArea submissionId={config.attachments.submissionId} ... />` 未传 `key`；`AttachmentsArea` 内部（`web/components/console/_outreach/pipeline/attachments.tsx:102-105`）是 `<AsyncRegion load={() => outreachApi.submissionAttachments(submissionId)}>`（**未按 `submissionId` 加 key，也没有 effect 监听 `submissionId` 调 `reload`**）；
    - 外层 `ReviewDrawer` 在两个调用方处都**没有传 `key`**：`web/components/console/_outreach/pipeline/board.tsx:337-360`（`{reviewItem ? <ReviewDrawer config={{ flow: { contentId: reviewItem.id ... } }} ... />} : null`）和 `web/components/console/_outreach/pipeline/public.tsx:151-183`。
  - **可达性核查（为什么本条定高风险疑点而不是已确认 P1）**：已检查 `board.tsx:189`（`setReviewItem(item)` 来自列表行按钮）与 `board.tsx:360`、`public.tsx:50`（`setReviewRow`）与 `public.tsx:183`——目前改变 `reviewItem`/`reviewRow` 的入口只有行按钮点击和关闭时置 `null`，浮层打开期间背景行被 scrim 挡住，因此常规点击路径都是「先 `null` 卸载 → 再挂新实例」，暂时规避了上述不自动 reload 的问题。**但 `<ReviewDrawer>` 与 `<AttachmentsArea>` 组件本身不具备“props 中 id 变了就正确加载新对象”的保证**：一旦后续加上深链接 `?review=<id>` 随 URL 同步 `reviewItem`、审核抽屉内加「下一条投稿」按钮、或外层用 `<ReviewDrawer>` 复用实例切换稿件（无需先置 null），React 会原地复用 `<ReviewDrawer>` 和 `<AttachmentsArea>`，此时：
    - `chainRegion` 不重取新 `flow.contentId` 的审核链，`chain` state 仍是上一篇稿件的审核链/当前级别/`canReturn`；
    - `AttachmentsArea` 继续显示上一篇投稿的附件；
    - 而提交时 `submit` 用的是 `flow.contentId`（新稿件 id，`review-drawer.tsx:168` 意见下载和 `:235` `reviewStep` 都用 `flow.contentId`）配 `chain.current.level` 等旧 `chain` 状态——会把 A 的审核上下文/意见提交到 B 稿件上。
- **建议修复**：
  - 在 `useAsyncRegion` 中支持显式 `deps`/`key` 参数（如 `useAsyncRegion({ load, lazy, deps: [id] })`），内部 effect 依赖 `deps` 变化时重置 `loadedRef`（避免切对象把新对象请求失败当成旧对象的 `refreshError` 保留旧 `data`——注意切对象后**不应保留旧对象 `data`**，应直接清空 `data` 显示新对象骨架，这正符合 NOTES §3「切换对象不残留旧数据」精神），并 bump `sequence` 作废旧请求；
  - 在 `ReviewDrawer`（`outreach/pipeline/review-drawer.tsx`）和 `AttachmentsArea` 中分别给 `<AsyncRegion>` 加 `key={submissionId}`、给 `chainRegion` 加 `useEffect`（`flow.contentId` 变化时 `chainRegion.reload()`，或更好直接在 `<ReviewDrawer>` 外层加 `key={reviewItem.id}` / `key={reviewRow.id}`，最小改动最彻底）。加 `key` 时注意 `ReviewDrawer` 卸载会触发 `onClosed`？`useOverlayBridge` 卸载 cleanup 用的是 `detachOverlay`（`declarative.tsx:84-91` 静默摘除不调 `onClose`），因此给 `<ReviewDrawer>` 加 `key={id}` 不会误调 `onClosed`，安全。
- **防回归测试建议**：不经过 `null` 直接 rerender `<ReviewDrawer config={{...flowA}}>` 为 `flowB`（模拟未来「下一条」或 URL 切稿）：断言组件拉取并展示 B 的审核链和 B 的附件列表、标题为 B，且 `chain` 不残留 A 的 `current.level`；若团队决定把「调用方必须加 key」作为契约，则在 `ReviewDrawer` 文档/`CONSOLE_OUTREACH_SPEC` 中显式声明并在 eslint/单测中固定外层必须传 `key={id}`。

---

### 附：已核查并排除的常见嫌疑（避免后续重复误报）

以下点已实际读代码核实，**不属于缺陷**，未计入上面 17 条：

1. **上传无超时导致永久 busy**：`web/lib/upload.ts:109,123` XHR 上传已设 `xhr.timeout = timeoutMs`（默认 `UPLOAD_TIMEOUT_MS`）并注册 `timeout`/`error`/`abort` reject（`:139-142`），`signal` 中止会调 `xhr.abort()`（`:185`），`location`/`submit` 等上传按钮 busy 由 `finally` 复位。无 fetch 上传裸奔问题。
2. **`useAsyncRegion` 乱序响应覆盖与骨架闪烁**：`web/components/ui/async-region.tsx:68,72,76` 有 `sequence` 序号守卫丢弃旧响应，且 `:112` 骨架只在 `loading && !loaded` 出现，已有数据刷新失败走 `refreshError` 保留旧数据，符合 NOTES §3 契约（本报告指出的问题是它**从不主动**在 `load`/`lazy=true` 变化时失效，而非乱序保护失效）。其 `useEffect` 加载若抛错均在内部 `try/catch` 捕获并转 `ErrorState`。
3. **活动工作区/工时班次详情切换复用旧组件**：`web/components/console/_activity/workspace.tsx:629-631` `<ActivityDetail key={row.id}>` 与 `workflow-events-view.tsx:660,668,693,698` `<ShiftDetail key={...id}>` 均已按对象 id 加 `key`；`_materials/subroutes/review-queue.tsx:95` `<ReviewDrawer key={selected.id}>` 与 `flows-region.tsx:380` `<FlowReviewDrawer key={review.id}>` 也都加了 key。因此详情区跨活动 `useAsyncRegion` 不会原地复用旧实例。
4. **防抖 timer 卸载未清**：AST 扫描所有 `useEffect` 内 `setTimeout`/`setInterval` 未发现缺少 `clearTimeout`/`clearInterval` cleanup 的实例；自研 ref debounce（`service-records.tsx:241-245`、`registry-detail.tsx:131-136`、`console-nav.tsx:81` `useEffect(() => stop, [stop])`、`community-birthday.tsx:103-106`）均有卸载清理。`workflow-events` 60s 轮询（`workflow-events-view.tsx:348-363`）检查 `document.hidden`、`submittingRef`、`mutationsRef`、全局 `getOverlaySnapshot().length` 与焦点在表单控件上，不会在抽屉草稿打开时刷新覆盖表单。
5. **`useUncertainAction` / `ActivityRemovalDialog` / `CreateActivityDialog` 在 `pending` 非空时禁止关闭**：这是 `removal-dialog.tsx:17` 明确声明的原生 parity 不变量（§5.3：不确定写入结果必须先用同一 `requestId` 核对，禁止未核对直接关窗丢失核对上下文），`run` 有 `finally { setBusy(false) }`（`uncertain-action.ts:83-85`），核对成功路径先清 ref 再关（`removal-dialog.tsx:146`）。不按“关不掉 bug”处理。
6. **物资三抽屉（transaction / availability / fulfilment）成功后留在打开态本身**：符合 NOTES §11.30 明示的设计（展示回执）；本报告 #4 指出的只是它们**随后关闭回执时**误弹脏确认，不是要求去掉回执页。
7. **Button 组件异步 onClick busy**：`web/components/ui/button.tsx:85-95` 内部用 `Promise.resolve(result).catch(...).finally(...)` 复位 `busyRef`/`busy`，调用方 `onClick` 返回 Promise 时按钮自身 busy 总能复位；会永久 busy 的都是像 #14 那样**Promise 本身因无超时永不 settle** 的上游问题，或组件自管 `loading`/`disabled`（如 #14 的 `pending` 状态）未复位。`Button` 对 `loading` 态键盘重复点击在 `handleClick:80-83` 用 `event.preventDefault()` 拦截，可阻断隐式 form submit。
