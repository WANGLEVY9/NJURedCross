# 管理端功能 · 按钮 · 接口 · 底层逻辑契约手册

> **适用范围**：南京大学红十字会管理平台（`/console/*`、`/admin`）全部业务模块的前端功能、按钮、后端接口与底层状态机。
> **定位**：本文件是**持续维护的唯一契约指南**（living document）。新增或修改管理端功能/按钮/接口时，必须同步更新对应表格与状态机，防止「改 A 漏 B」「已有功能被新开发悄悄改坏」。
> **审计入口**：[当前复核与验证台账](../reports/console-regression-review-2027-01-02.md) · [历史审计与三册明细](../reports/CONSOLE-POTENTIAL-BUGS-AUDIT-2027-01-02.md)。
> **代码基线**：`main` 的 `eb7c66da`。分册保留了历史行号，定位时优先使用路径、函数名和接口方法。生产实际路由与版本以运行环境为准。

---

## 目录

1. **阅读指南与铁律（先看这 10 条）**
2. **运行拓扑与双壳架构**
3. **权限模型：角色、Scope、财务细分权限与工作区名册**
4. **横切契约：请求、CSRF、会话竞态、超时与下载**
5. **横切契约：后端管线、展示缓存、错误包络与观测**
6. **八大模块分册导航与核心不变量速览**
7. **已解决典型事故复盘与防回归矩阵**
8. **AI 开发者防引入 Bug 操作清单**
9. **入口覆盖表与交付验收**

---

## 1. 阅读指南与铁律（先看这 10 条）

以下规则来自仓库既有架构约束（`AGENTS.md`、`web/NOTES.md`、`docs/NAMING.md`、`docs/TELEMETRY.md`）与近期真实线上事故复盘。违反任何一条，都有实际引发过线上故障的先例。

| # | 铁律 | 违反后果（真实案例） | 正确做法与出处 |
| --- | --- | --- | --- |
| 1 | **单一网络边界**：Next 前端所有请求只走同源 `/api/*`（`web/lib/api.ts:341`），不直接持库 token、不另造 fetch 封装绕过 CSRF/会话竞态 | 绕过 CSRF 重刷、401 会话清理或请求追踪，出现跨账号串数据 | 用 `request()`；二进制下载用 `requestBlob()`（`web/lib/api.ts:421`） |
| 2 | **普通读取与写入分别处理**：`request` 的 GET 有总预算和有限瞬断重试；写请求的 CSRF 拒绝可在确认同一账号后刷新并重送一次 | 服务端可能已落库，换键重试会重复提交或扣库存 | 不确定写入时保留原始内容、操作键与目标，核对权威结果后再操作 |
| 3 | **权限由服务端裁决，前端 gate 只决定显隐**（`web/lib/console-access.ts:11`）；但前端显隐条件必须与后端状态机矩阵一致 | 「按钮不显示但后端允许」或「显示入口却 403」→ 用户以为系统坏了（本次群反馈核心） | 修改后端状态门槛时同步改前端按钮显隐表，并在本文件登记矩阵 |
| 4 | **状态机中的「已移除岗位/已停点场次」必须区分「真异常」与「计划删岗」** | 报名中增删岗位后，已删空岗卡在「项目状态不一致」→ 全项目初审/终审/回退不可用（`7b9237ad`、`eb77de2a`） | 时长/回退统一用 `hoursProjectEvents()`（`public/app/shared/activity-running.js:10`），不要回退用裸 `projectEvents()` |
| 5 | **关键写链路幂等与版本校验**：草稿提交链 `preview → confirm-preview(digest) → submit` | 跳过预览或复用旧 digest 直接提交 → 409 或提交错版本 | 走 `web/components/console/_activity/draft-form.tsx` 既有链路 |
| 6 | **Overlay 契约**：关闭守卫拒绝时保留抽屉内容，成功关闭后再清目标；busy 在 `finally` 复位 | React 父状态已清空却留下实际覆盖层，会出现白屏或失效按钮 | 遵循 `web/NOTES.md` §3。已修调用点使用提交守卫，声明式桥的通用边界仍见[复核台账](../reports/console-regression-review-2027-01-02.md) |
| 7 | **布局高度链**：在固定高度详情 pane 内嵌入滚动表单时，中间包裹层必须参与 flex 伸缩 | grid auto 行高使 `height:100%`/`flex:1` 失效 → 表单压成 40px 空框（`51f4d1e7`） | 新增分支包装层后实测 `form.getBoundingClientRect().height > 200` 且可见 |
| 8 | **写后缓存失效与表名标签**：展示读缓存按表 tag 失效；`invalidateWrittenSnapshots` 的写 journal 表名须与真实写表一致 | 保存成功但界面/导出立刻读旧快照 → 用户误以为没保存又点一次 | 写接口显式声明写表；核对 `lib/http/display-reads.js:74` 与 request-middleware 的 journal |
| 9 | **观测与审计命名**：审计动作用 `<domain>.<entity>.<action>`；新外部依赖/后台任务/接口走 `observer.dependency` 并遵守脱敏白名单 | 审计页再次出现「other 操作」；失败无法归因 | 新 action 同步加入 `web/components/console/_ops/audit-labels.ts`；遵守 [TELEMETRY.md](TELEMETRY.md) |
| 10 | **文件与命名**：持续文档用 `docs/kebab-case.md`；中文状态值用 NJUTable 原文（`报名中` 而非 `open`） | `npm run check:names` 红；前后端枚举不匹配 | 遵循 [NAMING.md](NAMING.md)；状态文本见 [WORKFLOW.md](WORKFLOW.md) |

---

## 2. 运行拓扑与双壳架构

平台处于 **strangler 渐进迁移**状态：Next.js 负责页面壳与交互组件，但**所有业务 API、写库、会话与 CSRF 都留在原生 Node 服务**（`ops/nginx/njuredcross-migrated-paths.conf` 注释明确 `/api/*`、`/app/*`、`/styles/*`、`/assets/*` 永不迁移到 Next）。

```mermaid
flowchart LR
  U[管理员浏览器] --> N[Nginx :443]
  N -->|GET 页面 HTML<br/>按 migrated-paths map| Next[Next standalone :3002<br/>njuredcross-web.service]
  N -->|其余页面 /api /app /styles /assets| Native[原生 Node :3000<br/>njuredcross.service]
  B[Deploy Bridge :3001<br/>发布期间透传] -. 部署锁定时排队 .-> Native
  Next -->|SSR / RSC 只读投影<br/>或浏览器 fetch 同源 /api| Native
  Native -->|lib/ 业务层 + packages/shared| DB[(NJUTable SeaTable<br/>+ 私有 SQLite 状态库)]
  subgraph 源码层
    S1[packages/shared/src<br/>纯逻辑单源] --> S2[public/app/shared<br/>原生转发/真源]
    S1 --> W1[web/ 直接 import<br/>@njuredcross/shared]
  end
```

### 2.1 双壳与路由归属

- **导航单源**：`public/app/console/navigation.js` 的 `CONSOLE_SECTIONS`（15 个主模块），通过 `@njuredcross/shared/console-sections` 转发到 Next（`web/components/console/routes.ts:1` 注释）。**不要**在 Next 另抄一份菜单文案/scope。
- **Next 路由注册表**：`web/components/console/routes.ts:20` 的 `CONSOLE_MIGRATED_ROUTES` 只决定「Next 内客户端跳转」还是「整页跳转回原生壳」；`isConsoleMigrated()` 刻意不查门户 registry（两套样式 bundle 不兼容，`routes.ts:40` 注释）。
- **子路由归属**：`consoleSection()` 在 `navigation.js` 中有特殊前缀规则：`/console/materials/intake`、`/console/materials/rooms` 必须先于 `/console/materials` 匹配；`/console/settings`、`/console/data` 归「管理员中心」；`/console/volunteers`、`/console/workflow` 归「活动管理」；`/console/showcase` 归「宣传管理」。
- **跨页面导航**：从控制台跳往**门户**页面必须整页加载（`a` 标签 / `location`），不能用 Next router，否则会带着 console 样式壳进入门户。

### 2.2 15 分钟同步部署模型（2026-12-29 起）

CI（`ci.yml` / `deploy.yml`）已暂停；`njuredcross-main-sync.timer` 每 15 分钟调用 `scripts/main_sync.py` → `ops/server/sync-build.py` 全量构建（含 Next standalone、样式 bundle、游戏挂载）→ 发布接收器（备份、健康检查、失败回滚）。因此：

- **合并到 main ≠ 立即上线**，最长延迟一个同步周期 + 构建时间；排障时先看 `release.json` 与 `sync-state.json`。
- `web` 输入（`web/`、`packages/shared/`、`public/` 相关真源）未变时同步器复用已构建 web blob（`HASH_VERSION` 缓存）；改纯原生逻辑不会触发 Next 重构建。

---

## 3. 权限模型：角色、Scope、财务细分权限与工作区名册

管理端有**四层权限判定**，排查「没有权限」类反馈时，必须先分清卡在哪一层：

| 层级 | 字段 / 判定 | 来源与位置 | 失败表现 |
| --- | --- | --- | --- |
| ① 会话与控制台准入 | session cookie 有效、`user.consoleAccess === true` | `web/lib/console-access.ts:13`；后端 `requireConsoleAccess` | 401（清前端 session）或 403 |
| ② 模块 Scope（7 个） | `materials`、`events`、`outreach`、`community`、`data`、`settings`、`accounts`（`lib/permissions.js:3`） | `normalizePermissions()`：super_admin 全量；platform_admin 取显式授权数组；member 为 `[]` | 403 `permission_denied` + `requiredScope` |
| ③ 财务细分权限 | `financePermissions`（`initial`、`final`、`view`、`payment` 等），独立判定 `hasMaterialsFinanceAccess` | 前端 `hasPermission('finance')`（`web/lib/console-access.ts:21`）要求 `consoleAccess` 且 `financePermissions.length > 0`；后端按岗位职责判 | 能看到财务入口但某级审核按钮不出现（或反之） |
| ④ 业务对象级权限 | 活动负责人/立项负责人/协作负责人、审批人名册（regional / workspace-regional 审批链）、分管主席/主席团终审 | `lib/events/workspace-approval-routing.js`、`organization-authority.js` 的 `describe` / `assert*` | 页面可进，但具体活动按钮禁用或提交时 403 |

### 3.1 URL 前缀 → Scope 映射（后端兜底）

`scopeForConsolePath()`（`lib/permissions.js:40`）：

| URL 前缀 | Scope | 备注 |
| --- | --- | --- |
| `/api/materials`、`/api/venues` | `materials` | 财务相关接口另有 finance 职责判定 |
| `/api/events`、`/api/event-notices`、`/api/event-attachments`、`/api/volunteer` | `events` | 注意 `/api/volunteer/workflow` 的学生端自助接口在 `workflow-api.js` 提前分支走 `requirePortalSession`，**不走**兜底 scope |
| `/api/outreach`、`/api/console/tasks`、`/api/console/skills`、`/api/console/showcase` | `outreach` | 任务/技能/展示维护归宣传中心 |
| `/api/community` | `community` | `/api/community/morning` 在 `server.js:5873` 另有提前分支 |
| `/api/rows` | `data` | 数据维护表读写 |
| `/api/audit`、`/api/state/schema-preview` | `settings` | 操作日志检索 |
| `/api/reimbursements/*` | 财务细分权限 | 写操作在 `server.js:5753` 走独立 `writeLock` |

> **AI 开发注意**：在 `server.js` 主兜底之前插入新的 `/api/...` 分支时，若绕过了 `requireConsoleAccess` / `requireCsrf`，必须自带等价的会话、scope 与 CSRF 校验；`/api/*` 写请求的 `Origin` 校验在 `lib/events/workflow-api.js:175`（`origin.host === req.headers.host`）。

---

## 4. 横切契约：请求、CSRF、会话竞态、超时与下载

### 4.1 Next 请求基元（`web/lib/api.ts`）

| 能力 | 实现位置 | 精确语义 |
| --- | --- | --- |
| `ApiError` | `web/lib/api.ts:31` | `isAuth`(401)、`isForbidden`(403)、`isConflict`(409)、`isRateLimited`(429)、`isOffline`(0)、`status`、`code`；服务端业务拒绝 `payload.ok===false` 也会抛错（`api.ts:160`） |
| `request()` | `web/lib/api.ts:341` | GET 走 `publicReads` 合并（仅匿名只读精确列表）与 `timedRead`；非 GET/HEAD **直接 `performRequest`**，前后清 `publicReads` |
| `timedRead` | `web/lib/api.ts:289` | 外层 12s 总预算；首尝试内层 6s 无进展（headers/body chunk 推进重置）超时；仅首次出现 stalled 或 `0/502/504` 重试一次；重试后超时映射 408 `read_timeout` |
| CSRF 自动重刷 | `executeRequest`（`web/lib/api.ts:185` 起） | 非 GET 遇 403 且 `code==='csrf_failed'` 时，若 `sessionRevision` 未变则 `refreshSession()`，确认同一 username 后用 `retryCsrf:false` 重发一次（`requestBlob` 同样支持） |
| 401 会话清理 | `executeRequest`（`web/lib/api.ts:228`） | 仅当请求发起时的 `revision === sessionRevision` 才 `setSession(null)`，防止旧请求把新登录的 session 清掉 |
| 跨账号防串 | `sessionRevision`（`web/lib/api.ts:100`） | 登录/退出/换 cookie 递增 `sessionRevision` 并清 `publicReads`；`readSession` 参数不匹配抛 401 `session_changed` |
| 下载 `requestBlob` | `web/lib/api.ts:421`（底层 `executeBlob`） | 非 `response.ok` 时读 JSON 报错抛 `ApiError`；成功返回 `{ blob, disposition }`。**注意：`requestBlob` 没有 `timedRead` 那样的 12s 超时预算**（见审计报告下载超时条目） |

> 原生壳对应实现为 `public/app/core/api.js`，语义一致但**模块级 session 存储是两套**：Next 的 `console-access.ts` 不能转发原生 `public/app/core/api.js` 的权限 helper（`web/lib/console-access.ts:4` 注释明确说明会读到错 session）。

### 4.2 表单/草稿的「脏」与「已保存」基线

活动草稿表单（`web/components/console/_activity/draft-form.tsx`）同时维护三个 JSON 快照基线，修改任何一个条件前必须先理解三者关系：

- `saved` / `savedRef`：**服务端已持久化**的内容快照；用于 `openPreview`（`draft-form.tsx:550`）与 `submitPreview` 的「请先保存草稿」门禁。
- `pristine` / `pristineRef`：**用户手动编辑**基线；自动回填（如负责人名单回填 `commit(next, {automatic:true})`）在未发生手动修改时会推进 `pristine`，不推进 `saved`（`draft-form.tsx:311`）。
- 页签徽章现在与门禁同用 `unsaved = JSON.stringify(content) !== saved`（`:289`），避免「显示已保存却弹请先保存草稿」；离开守卫 `onDirtyChange` 用 `pristine` 基线。

---

## 5. 横切契约：后端管线、展示缓存、错误包络与观测

### 5.1 后端请求管线（`lib/http/request-middleware.js`）

1. `/healthz`、`/readyz`、`/metrics` 探针走 `requestGate` 并发闸。
2. 桌游 `/api/games/{uno,mahjong,boai}/` 走 `tableRoom`（同源 Origin + 限流），SSE 不占 `requestGate`（长连接）。
3. `/api/*` 经 `assertApiRequestPath` → 写请求 `createWriteJournal()` → `withWriteJournal` → `withHttpRequestBudget` → 若为 `isDisplayRequest(method, pathname)` 再包 `withDisplayReads()`（`request-middleware.js:141-146`）。
4. 请求结束 `finally`：`if (journal.size) for (const table of journal) invalidateWrittenSnapshots(table)`（**按写 journal 记录的表名做缓存失效**）。

### 5.2 展示读缓存三级结构（`lib/http/display-reads.js`）

| 层级 | 作用域 | 关键函数 | 规则 |
| --- | --- | --- | --- |
| 请求内单飞 | 单次请求（`AsyncLocalStorage`） | `withRequestReads` / `requestRead`（`:27`） | 同 client + key 合并；异常或 `cacheIf` 不满足则丢弃 |
| 进程级 TTL 缓存 | 按 client 弱引用索引的 WeakMap | `displayRead`（`:115`） | **仅当 `withDisplayReads` 上下文内且 `ttlMs>0` 生效**；鉴权、权限判定、写路径在上下文外直读权威源 |
| stale 兜底窗口 | `displayStaleMs`（`:109`） | 自然 TTL 过期后的短暂旧值兜底 | 默认 `min(ttlMs, 15s)`，`PLATFORM_DISPLAY_STALE_MS` 可覆盖；**只对未被写失效的自然过期条目生效**。按表失效 `invalidate()` 会直接删除匹配条目并递增 tag 代次（`lib/cache/service.js:111`），旧在途加载也不得回填（`service.js:45` 版本比对）——因此**正常写请求失效后，下一次读不会返回 stale 旧值**。 |

- 失效粒度：`invalidateDisplayReads(tables)`（`:74`）按表 tag 丢弃匹配投影；无表名参数则全量清空。
- **常见坑**：给某个 GET 加了 `displayRead(...)` 却忘记传写表 `tables` tag（或写 journal 未记录被写表名），会导致保存后界面/导出仍读到**自然过期窗口内或 TTL 内**未失效的旧快照；反之给「鉴权/落库核对」套了展示缓存则会造成安全漏洞。另外 `withDisplayReads` 只对 `isDisplayRequest`（`:47`）命中的 GET 包上下文。

### 5.3 错误包络与脱敏（`lib/http/errors.js:11`）

`apiFailure(error, { method })`：

- `error.statusCode`（400–599 整数）优先作为业务拒绝状态；`error.code` 须匹配 `/^[a-z][a-z0-9_]{0,79}$/` 才外发。
- 上游 SeaTable 401/403（`response.status`）映射为 **503 `seatable_auth_failed`**，避免把「库 token 失效」误当成「用户无权限」。
- **读请求（GET/HEAD）失败绝不提示「写入结果可能需要核对」**；只有写请求在 `ERR_CANCELED` 等不确定结果场景才提示核对（文件头注释明确）。
- 5xx 响应统一兜底文案，真实原因只写服务端 `console.error`（`request-middleware.js:57-60`）。

### 5.4 CSP 与样式约束（Next 面）

- 生产 CSP 由 `web/proxy.ts` 每请求铸 nonce：`script-src 'self' 'nonce-…' 'strict-dynamic'`，`style-src-elem 'self' 'nonce-…'`，`style-src-attr 'unsafe-inline'`。
- 约束（`web/NOTES.md` §2）：页面必须动态渲染（`connection()`/`headers()`/`force-dynamic`）；不写可见内联 `<style>`（用 Tailwind class 或 `useCssVars` CSSOM）；不引外部 CDN 脚本/字体。
- 注意：管理端高度链依赖 CSS 文件规则（如 `web/app/styles/console-activity.css`）。**在 flex/grid 滚动容器内新增一层 `div` 包装时，必须确认它不把高度链断掉**（详见第 7 章复盘 R3）。

## 6. 八大模块分册导航与核心不变量速览

为避免单文件过大导致阅读与 GitHub 预览截断，**「逐按钮 × API × 后端入口 × 状态机 × 接口清单」全量契约表按模块拆为 8 册**，全部通过文件链接互相关联：

| 模块 | 路由 | 权限 Scope / 关键门控 | 契约分册（逐按钮详表） | 缺陷明细对应册 |
| --- | --- | --- | --- | --- |
| 活动管理 | `/console/events`（别名 `/console/workflow`） | `events` + 负责人/审批人名册 `describe`；学生端 `/api/volunteer/workflow` 部分走 portal session | [活动管理契约分册](console-activity-contracts.md) | [明细库 A](../reports/CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md) |
| 时长、排班与活动日历 | `/console/volunteers`、`/console/calendar` | `events`（非 global 有细分限制）；时长终审/初审判定 | [时长排班日历契约分册](console-hours-calendar-contracts.md) | 明细库 A |
| 宣传管理与展示维护 | `/console/outreach`、`/console/showcase` | `outreach` + 审核链角色；任务/技能/展示归 outreach | [宣传契约分册](console-outreach-contracts.md) | 明细库 A |
| 内建管理、留言墙与照片墙 | `/console/community`（含 `morning`、`birthday`）、`/console/messages`、`/console/gallery` | `community`（照片墙部分接口只需登录，以后端为准） | [内建社区契约分册](console-community-contracts.md) | 明细库 A |
| 物资、出入库与场地借用 | `/console/materials`（含 `returns`、`intake`、`inbound`、`rooms`） | `materials`（库存写/核对独立预算与幂等键） | [物资契约分册](console-materials-contracts.md) | [明细库 B](../reports/CONSOLE-MODULE-BUGS-OPS-2027-01-02.md) |
| 财务管理 | `/console/reimbursements`（含 `ledger`、`summary`） | `financePermissions`（`initial/final/view/payment`）+ 活动终审角色 | [财务契约分册](console-finance-contracts.md) | 明细库 B |
| 总览、问题反馈与工作助手 | `/console/overview`、`/console/feedback`、`/console/agent` 及全局 Chrome | 会话 `consoleAccess` + 各子接口各自 scope | [总览反馈助手契约分册](console-workbench-contracts.md) | 明细库 B |
| 管理员中心、权限设置与操作日志 | `/console/admin`（含 `settings`、`data`）、`/console/audit` | `settings`/`data`/`accounts` 细分；超管工具专有门控 | [管理员中心契约分册](console-admin-settings-contracts.md) | 明细库 B |

另有跨模块横向缺陷证据（权限 gate 不一致、乐观锁/缓存、Overlay 与竞态）见 [跨域缺陷明细库](../reports/CONSOLE-CROSS-BUGS-2027-01-02.md)。

当前行为与旧审计措辞冲突时，先用 [当前复核台账](../reports/console-regression-review-2027-01-02.md) 定位变更，再看下列分册及源码。不要把历史风险记分牌当作当前待修清单。

全局刷新、活动来源通知和操作日志结果筛选的最新行为，分别记录在工作台、活动管理和管理员中心分册。修改时先核对未保存守卫、来源键与业务 ID 的边界、日志原始结果码三个契约。

### 6.1 各模块最容易被改坏的核心不变量（开发速记）

- **活动管理**：①草稿 `preview→confirm-preview→submit` 三链不可跳，脏判定分清 `saved` 与 `pristine`；②计划删岗用 `positionPlan` + `hoursProjectEvents` 口径，部分场次停点不阻断其余场次名单；③详情的分支判定顺序（`detail.tsx`）决定草稿/审批/名单/时长渲染哪个组件，改顺序等于改入口。
- **时长排班日历**：①初审、退回、补录、终审必须同一岗位范围（`hoursProjectEvents`）；②初审锁定 token/digest 后任何行变动都要重新 preview；③`/console/workflow` 与 `/console/volunteers` 分支含义不同，跳转参数见分册 1.2。
- **宣传与展示维护**：①投稿 `审核状态` 字典由服务端权威定义，前端不得自造状态别名；②封面外链封面 302 与 Box 直传凭证分离，附件接口有独立限流桶；③宣传看板（board）与子 tab 共用状态，深链参数要清理而非只消费一次。
- **内建留言照片**：①温暖/祝福有环境开关与 schema 就绪门控，关闭时不能显示可点审核；②审核状态变更与入库落表的先后顺序决定失败能否重试；③拉黑/解封、举报与祝福库是不同实体，操作后必须各自失效缓存。
- **物资出入库场地**：①申请单关联资产 `assetCode` 与进度字段是「归还」入口前置条件；②核对 `processing` 互斥锁与幂等键必须配对恢复；③出入库数量与损耗合法性前后端同源校验；④场地预约冲突以后端服务为准。
- **财务管理**：①`financePermissions`（initial/final/view/payment）细粒度决定按钮与 PDF 可见性；②初审材料勾选修改后必须重置核对确认；③协议版本（workflowVersion）决定状态字典；④全局串行队列意味着慢 OCR/导出会阻塞其他财务写。
- **总览反馈助手**：①总览各卡片数据源不同（待办≠全部概览），深链参数必须被目标页识别；②反馈状态流转与通知邮件发送结果分开显示；③Agent 任务引用（taskRef）必须随创建回执同步，否则会话推进断链；④全局 Chrome 的刷新不得绕过未保存离开守卫。
- **管理员中心与审计**：①角色/权限保存有 `version` 乐观锁，409 必须重新拉取再改；②权限范围 `settings` 与模块 `data` 不同；③审计动作命名 `<domain>.<entity>.<action>` 并同步 `audit-labels.ts`；④涉及真实邮箱的通知按钮与纯预览严格分离。

---

---

## 7. 已解决典型事故复盘与防回归矩阵

本章把团队近期真实遇到、并已修复的问题抽象成**不变量**。每个案例列出：现象 → 根因 → 修复位置 → **今天还会再犯的条件（同类隐患自查点）**。配套审计报告中的条目正是按这些自查点核出的。

| # | 事故与现象 | 根因（机制级） | 已落地的修复（位置） | 今天还会再犯的条件（同类自查点） |
| --- | --- | --- | --- | --- |
| R1 | **报名暂停/截止后无法导出报名表**（用户群反馈「报名暂停后就下不了报名表吗」） | 导出按钮或导出后端把「正在报名中」当成了可导出的前置条件，把「截止/暂停/已结束但名单存在」误排除 | `eb77de2a`：`running-detail.tsx` 与原生 `activity-running-workspace.js` 保留截止后下载入口；共享层统一口径 | 任何按「状态 == 报名中」才渲染导出/查看名单按钮的新分支；或导出前多做了一次「所有子岗位状态一致」校验，导致部分停点/删岗项目被拒 |
| R2 | **已移除岗位仍参与后续状态校验，时长审核/补录/终审卡死**（报名中途增减岗位） | 初审、补录、终审各自用 `projectEvents(data.events, event)` 取子岗集合，把已删空岗算入；再用「所有班次都进行中且已批准」校验整体状态 | `eb77de2a`：统一改用 `hoursProjectEvents(data, event)`（`public/app/shared/activity-running.js:10`）；`7b9237ad`：修复报名名单、截止与回退校验；补 `hours-review` 空岗判断（`if(!jobs.length)`） | 新写的报表/签到/时长导出/撤销归档若绕开 `hoursProjectEvents` 直接 `projectEvents`；或把「岗位计划 `positionPlan.eventIds` 不含」与「该岗还有报名/签到/时长证据 `evidence`」混淆——有证据的旧岗不能静默丢弃，无证据已删空岗不能卡流程 |
| R3 | **预览页签/草稿表单整块空白（空框、只剩一条滚动条）** | Next 草稿分支比原生多套一层 `.activity-detail.stack-4`（grid auto 行高），`workspace` 的 `height:100%`/`flex:1` 对自动高度失效，表单被压成 40px，2147px 内容被 `overflow:hidden` 裁掉 | `51f4d1e7`：`web/app/styles/console-activity.css` 补嵌套层 flex 伸缩规则 | ① 在详情 pane 与内部 workspace 之间再套 `div`（grid auto 行、`items-start`、`flex-shrink:0`）；② 浏览器 spec 只跑原生面（`preview-workflow.mjs`），**原生绿不代表 Next 绿**——Next 布局改动必须在 Next dev 面实测或加独立验收 |
| R4 | **徽章显示「已保存」但点「预览并提交」弹「请先保存草稿」** | 页签徽章用 `pristine`（自动回填推进）判脏，而预览门禁 `openPreview` 用 `saved`（服务端快照）判脏，两个基线不一致 | `51f4d1e7`：徽章改用 `unsaved = JSON.stringify(content) !== saved`（`draft-form.tsx:289`） | 新增「保存状态」文案或新的门禁时混用 `dirty`（pristine）与 `unsaved`（saved）。注意自动通知 `workspaceNotice` 在未保存前不等于服务端文本 |
| R5 | **提交后刷新/离开丢最后一次输入、旧稿回写、换号后旧响应重试** | 用户端投稿两套表单各自维护草稿计时器与回写，未在隐藏/卸载时落盘，旧回执覆盖新输入；换号未递增会话代次 | `345508ea`：`packages/shared/src/submission-draft.js` 单一草稿生命周期（用户端投稿）；`web/lib/api.ts:100` `sessionRevision` 隔离跨账号响应 | 管理端**自动保存/轮询回写**组件若直接用轮询响应覆盖 `content`（不经 `dirty`/`version` 守卫），会把正在输入的表单冲掉；手动 setState 忘记 `contentRef.current = value` 同步 ref（异步点击读取到旧闭包） |
| R6 | **操作日志大量出现「other 操作 / other 记录」** | 审计 action 英文标识符（如 `portal.*`、`admin.*`、`mail.*`）未登记在标签映射表，回退文案写成「other」 | 重写 `web/components/console/_ops/audit-labels.ts`（约 130 个 ACTION_LABELS + 前缀 + 板块映射，回退不再输出 other）；`server.js` 扩充 `AUDIT_BOARDS` 前缀 | 新增审计动作时不跑「标签覆盖检查」；或者回退函数直接把 `action` 原文或 `'other'` 展示。规范动作名 `<domain>.<entity>.<action>`（[NAMING.md](NAMING.md)） |
| R7 | **「一推触发两次自动部署」与「通知邮件轰炸」**（2026-12-27 运维事故） | `deploy.yml`（push main）与 `ci.yml` deploy job 同时自动部署；独立 notify 工作流被误触发且启动失败，GitHub 给触发者发 ci_activity 邮件 | `deploy.yml`、`ci.yml` 暂停；改服务器 15 分钟同步器；删除独立 notify 工作流，main/部署广播改内联在 `deploy.yml` notify job（手动入口） | 重新启用 CI 时不注意与服务器同步器双通道并发写生产（虽有 `deploy.lock` 串行化，但会造成刚部署完又被覆盖的来回抖动）；恢复 notify 工作流时把分支评论写进 Owner authored 的 issue #7（issue 作者自动收每条评论邮件，与 @ 无关） |

---

## 8. AI 开发者防引入 Bug 操作清单

本清单专为「用 AI 辅助开发本仓库」的场景设计。**建议在每次让 AI 改管理端代码时，把本节贴进提示词，或要求 AI 先读本文件（`docs/console-functions-contracts.md`）对应模块章节。**

### 8.1 改代码前：先回答 6 个问题

1. **这段页面在哪个壳里跑？** 查 `web/components/console/routes.ts` 与目标 `page.tsx`。Next 组件不会加载原生 `public/app/core/*` 的模块级状态（如 `api.js` session）；需要权限/请求时 import `web/lib/*`，纯业务逻辑从 `@njuredcross/shared` import。
2. **我改的按钮背后有几个后端接口？** 在本文件对应模块契约表里按行找到所有 API，逐一检查状态码（409/403/422）在前端是否都有可恢复分支，而不是 `catch` 后只弹一个 toast 留一个永久 disabled 按钮。
3. **这个操作是否受「状态矩阵」约束？** 先查本模块状态机表：哪些状态允许（报名中/进行中/时长审核/已结束/已归档/停点/截止）？改门槛时**同时改**前端显隐和后端 `assert*` 校验，并检查 `packages/shared` 里被原生与 Next 共用的真源是否需要同步。
4. **岗位/场次增删对我有影响吗？** 任何按子岗位循环或校验整体状态的逻辑，先问自己：「空岗被删掉但有历史证据怎么办？部分场次停点/停报名怎么办？」默认用共享真源（`hoursProjectEvents`、`workflowConfig`），不要手写 `filter(...)` 重抄规则。
5. **写请求返回后缓存失效了吗？** 新接口若返回列表/详情投影，检查 `isDisplayRequest` 白名单、缓存 `tables` tag 与写 journal 失效是否匹配；若新增 GET 走 display cache，验证保存后 2 秒内刷新能看到新值（注意默认 stale 窗口）。
6. **新按钮在 375px 手机上还能点吗？** 表格列宽、`white-space: nowrap`、固定宽度弹窗/抽屉（width=1100 需响应式收缩）在移动端是否横向溢出或把主按钮挤出屏幕；`console-activity.css` 是否已有移动端分支覆盖你的类名。

### 8.2 写代码时：禁止事项（红色清单）

- ❌ **禁止**在 `web/` 重抄 `public/app/shared/` 或 `lib/` 的业务判断（状态文案、权限判断、岗位过滤、时间计算）。`AGENTS.md` 明确：`public/app/**` 是业务语义单源，纯逻辑经 `packages/shared` 转发。双份拷贝必然在一侧修 bug 时漏掉另一侧（R1/R2 的历史根因之一正是 Next 与原生两处实现不同步）。
- ❌ **禁止**在 `try { await api(...) ; setBusy(false) }` 中不写 `finally` 复位 `busy / submitting / uncertain`。失败路径必须有用户可见的恢复手段（重试 / 返回列表 / 刷新状态）。
- ❌ **禁止**把服务端 `errors` 数组丢弃。后端 preview/validation 返回的 `errors`（如草稿 preview）是告诉用户「为什么不能提交」的唯一依据，必须渲染成可见 `Notice`。
- ❌ **禁止**给下载/导出接口只做「按钮隐藏」控制状态可用性而后端不校验，或后端允许导出但前端按「状态不符」隐藏按钮——两者必须一致。
- ❌ **禁止**引入未经 Owner 授权的照片/素材文件到 `public/`（唯一豁免为 `public/assets/events-carousel/activity-01..06.webp`，见 [AGENTS.md](../AGENTS.md)）；不要把 `.env`、token、cookie 值打进前端 bundle 或日志。
- ❌ **禁止**在 `web/app/(console)` 页面写 `<style>` 或内联非 Tailwind 大块样式（生产 CSP nonce），或把管理端页面设为静态预渲染（拿不到 nonce CSP 会崩）。

### 8.3 提交代码前：必跑门禁与实证

| 门禁 | 命令 | 说明 |
| --- | --- | --- |
| 模块/链接/命名/安全 | `npm run check`（或拆开 `check:links`、`check:names`、`check:security`） | 校验 ESM 链接与 Markdown 链接；行尾锚点类文件引用注意大小写 |
| Next 类型/lint/standalone | `npm run check:web` | 修改 `web/` 后必跑，不只是原生 `verify` |
| 全量逻辑与浏览器契约检查 | `npm run verify`（Node ≥22，见 `.nvmrc`） | 包含 `node --test`（含 SQLite/工作流）与 Playwright spec 契约 lint |
| 浏览器实证（管理端变更） | 相关 `tests/browser/*.spec.mjs`（注意其默认跑**原生预览** `scripts/preview-workflow.mjs`） | 若改的是 Next 专属组件或 CSS，**必须在 Next dev（3100）面对真实 `page.tsx` 实测 DOM 尺寸与点击**，不能只信原生 spec |
| 文案与状态验收 | 用真实中文按钮名/列名核对 | 写 spec 断言时优先断「角色+可见名称」和状态结果（表格行内容、接口写入值），不要只断「DOM 存在」——DOM 存在不等于可见（R3 假绿教训） |

---

## 9. 入口覆盖表与交付验收

本表覆盖 `CONSOLE_MIGRATED_ROUTES` 的 **29 条路径**，含登录、跳转别名和占位页；左栏中的菜单归属沿用原生导航的 **15 个菜单项**。逐按钮明细见第 6 节的分册；Next 页面存在、菜单可见、生产分流、业务可操作分别核对。

| 管理端入口 | 路径（各模块均以 `/console` 为前缀） | 首要边界 | 出问题时先定位 |
| --- | --- | --- | --- |
| 登录与入口 | `/admin`、`/console`、`/console/login` | 别名、登录返回地址、会话 | [Gate](../web/components/console/gate.tsx) → `GET /api/auth/session`；[工作台](console-workbench-contracts.md) |
| 总览、反馈、助手 | `/overview`、`/feedback`、`/agent` | 控制台会话；反馈还按活动对象授权 | 通知目标 URL → 模块参数；[反馈/助手](console-workbench-contracts.md) |
| 活动管理 | `/events`、`/workflow` | 目录、工作区分支、负责人或审批名册 | 按钮 → `activity-api.ts`、`roster-api.ts` → [workflow 路由](../lib/events/workflow-api.js)；[活动分册](console-activity-contracts.md) |
| 时长、排班与日历 | `/volunteers`、`/calendar` | 按人员、项目或校区判定可见范围 | [时长分册](console-hours-calendar-contracts.md)；初审、终审、正式入账使用不同接口 |
| 宣传与展示 | `/outreach`、`/showcase` | `outreach` 与栏目审核职责 | [宣传分册](console-outreach-contracts.md)；区分看板 `campaign`、投稿 `submission` 和展示条目 ID |
| 内建、留言与照片 | `/community`、`/community/birthday`、`/community/morning`、`/messages`、`/gallery` | 按子模块核对 scope、项目开关与历史数据分支 | [社区分册](console-community-contracts.md)；逐条、批量、入库与投递分别看 |
| 物资与场地 | `/materials`、`/materials/intake`、`/materials/returns`、`/materials/inbound`、`/materials/rooms` | `materials`；库存、借用核销与核对回执；场地分流 | [物资分册](console-materials-contracts.md)；按钮从 overview 投影出发核对字段，写入跟到流水与状态同步 |
| 财务 | `/reimbursements`、`/reimbursements/ledger`、`/reimbursements/summary` | 财务职责与各接口权限分别核对 | [财务分册](console-finance-contracts.md)；材料、审核、台账、打款和归档分别追踪 |
| 管理员中心与日志 | `/console/admin`、`/settings`、`/data`、`/audit` | `accounts`、`settings`、`data` 和超管权限 | [设置分册](console-admin-settings-contracts.md)；设置保存走对象版本，操作日志分页走复合游标 |

### 9.1 一条变更怎样写进契约

| 需要登记 | 开发者或 AI 应交付的证据 |
| --- | --- |
| 按钮与入口 | 页面、子页、按钮名、可见/禁用条件、键盘行为、目标记录 ID 的类型；仅前端操作写明「无 HTTP」 |
| 请求与响应 | HTTP 方法、路径、请求字段、版本/幂等字段、成功包络、可恢复错误；下载注明 GET/HEAD、文件类型和失败时的恢复入口 |
| 权限与数据 | 页面准入、后端 scope、对象级授权、管理读投影字段、旧记录兼容；会话变化时不得复用上一账号的结果 |
| 持久化与联动 | handler → service → 业务表或本地状态；写入顺序、半失败恢复、列表重读、缓存失效、通知和审计 |
| 失败后下一步 | 弹窗取消后仍可编辑；失败后按钮可继续操作；409 有重读；结果不确定时可用原操作标识核对；同页连续两次跳转命中各自记录 |

### 9.2 合并前验证顺序

1. 从按钮追到真实 handler、投影和持久化。字段名或状态改动同时检查原生和 Next 两个消费者，以及已有记录。
2. 用生产路径函数加合成数据覆盖一次「读投影 → 算按钮 → 点按钮 → 回读」。同时验一次权限拒绝或旧版本冲突。模拟写入完成但回执丢失时，核对原业务标识未产生重复写入。
3. 用浏览器至少覆盖一个桌面宽度和一个窄屏。检查两次同页深链、拒绝关闭后的弹窗内容、刷新前未保存数据、错误提示和焦点恢复。合成测试使用隔离预览。
4. 通用命令为 `npm run verify`、`npm run check:web`、`npm run test:responsive`。按模块选择原生浏览器 spec；当前执行记录与剩余风险见[复核台账](../reports/console-regression-review-2027-01-02.md)。
