# CONSOLE_COMMUNITY_SPEC — 管理端「内建管理」(community) 冻结规格

> 实现代理的唯一权威。范围 = `/console/community` 派发器及其**两条都活着的分支**
> （`community-birthday.js` 1583 行 / `community-legacy.js` 586 行）+ 共享模块导航 chrome。
> 先读 `web/NOTES.md`（§2 CSP / §3 冻结契约 / §4 语义单源 / §5 遥测 / §11 已裁定）与
> `web/CONSOLE_FOUNDATION_SPEC.md`（§0 所有权 / §1 页面形状 / §2 路由守卫 / §3 壳层 / §12 数据遥测 / §13 工作流安全）。
> 公众端 `COMMUNITY_WARMTH_SPEC.md` / `COMMUNITY_MORNING_SPEC.md` 是**另一个 surface**，只引用其端点形状与词汇，不搬视觉语言。
>
> 本文件**只写规格，不写应用代码**。所有 `file:line` 均已逐条读源核对（见 §11 核验台账）。
> 共享符号一律**按名引用**，不复述其逻辑；只在原生页里、本应共享的语义列入 §7「建议转发」，由主代理串行冻结。

---

## 0. 阅读顺序与硬边界（实现前必须确认）

- **不写**：`web/lib/**`、`web/components/ui/**`、`web/components/console/**`（壳层 14 文件）、`web/app/globals.css`、`web/app/styles/**`（除本域 `console-community.css`）、`packages/shared/**`、原生 `public/app/**`、`scripts/**`。需要地基变更 → 报告里申请，主代理串行处理（NOTES §1 / FOUNDATION §0）。
- **只写三处**：`web/app/(console)/console/community/**`（路由）、`web/components/console/_community/**`（私有组件）、`web/app/styles/console-community.css`（域样式表，已由 globals.css 预接）。
- **不跑** `npm run build/dev/ci/check:web`；不提交、不推送；不起停任何预览进程（3121/3122/3301/3100 已在跑）。
- 验收口径：**0 应用控制台错误 / 0 应用 CSP 违规**（`*next-devtools*` chunk 噪声按来源排除，NOTES §10）。
- 刷新会**整体重挂页面**（`refreshToken` key，FOUNDATION §3）→ 不要依赖模块级可变态存草稿；草稿走 `useDrawerDraft`。
- `.wsmain` 是唯一滚动容器；详情面板只走 `openInspector`；断点只有 960 / 1240（FOUNDATION §9）。

---

## 1. 范围与活代码判定（Scope & live-code determination）

### 1.1 路由与守卫（逐条核源）

| 路径 | 原生 handler | 守卫 | 出处（已核） |
| --- | --- | --- | --- |
| `/console/community` | `console/pages/community.js`（派发器） | `requireConsoleScope('community')` | `public/app/main.js:201` |
| `/console/community/birthday` | **同一个** `console/pages/community.js` | `requireConsoleScope('community')` | `public/app/main.js:161` |
| `/console/community/morning` | `console/pages/morning.js`（942 行，**另一页，见 §10**） | `requireConsoleScope('community')` | `public/app/main.js:160` |
| `/console/messages` | `console/pages/messages.js`（**已迁移**，不在本规格） | `requireConsoleScope('community')` | `public/app/main.js:184` |

- `NAV_MODULES` 是权威 route→module 映射：`/console/community` → `pages/community.js`，**不是** `community-birthday.js`（`public/app/console/shell.js:47-58`，community 在 `:53`）。不要按文件名/体量猜归属。
- React 守卫：`<ConsoleGate guard={{ scope: 'community' }}>`（FOUNDATION §2 表，`/console/community` 行）。`/console/community/birthday` 是**同一派发器的别名路由**，渲染同一组件，不是独立页面。
- 预热表已含 `/console/community` → `['/api/community/overview','/api/community/submissions']`（`web/components/console/routes.ts:55`，与原生 `shell.js:40` 一致）。**派发器首屏还会无条件打 capabilities**（见 §1.3），预热表未含它——是否加表由主代理裁定（§7 / 问题 Q3）。

### 1.2 派发链（两条分支都活 — 本规格最重要的事实）

`public/app/console/pages/community.js`（全文 9 行，已逐行核）：

```js
// :6
const enabled = new URL(location.href).searchParams.get('program') !== 'morning' && await birthdayAvailable();
// :7
const module = await import(enabled ? './community-birthday.js' : './community-legacy.js');
// :8
const page = await module.default(...args); page.node.prepend(communityModuleNav('birthday')); return page;
```

**判定式（必须逐字复刻）**：`enabled = (program !== 'morning') && birthdayAvailable()`。

| 条件 | 渲染分支 |
| --- | --- |
| `?program=morning`（任意 capabilities） | **legacy**（短路，`program !== 'morning'` 为 false，**不请求 capabilities**） |
| 无 `?program=morning` 且 `birthday.enabled===true && birthday.ready===true` | **birthday** |
| 无 `?program=morning` 且 capabilities `enabled=false` 或 `ready=false` | **legacy** |
| 无 `?program=morning` 且 capabilities 请求**抛错**（网络/404/500/`ok:false`） | **legacy**（静默降级） |

- 与 activity 域不同：activity 的派发旗标冻结 `true`，一条分支是死代码；**这里派发是运行时依赖的，两条分支都必须实现并验收**。
- `?program=morning` 是 **URL 可寻址**的强制 legacy 开关，必须保留（Owner 要求）。注意它**短路**：`&&` 左侧为 false 时 `birthdayAvailable()` 根本不被调用 → 强制 legacy 时首屏**零** capabilities 请求。
- `communityModuleNav('birthday')` 被 **prepend 到 whichever 分支**（`community.js:8`）——它是共享 chrome，**不属于任何一条分支**（§2.1）。两条分支渲染时导航都高亮「生日祝福」（`active='birthday'` 硬编码），即使当前是 legacy 或 `?program=morning`。这是原生既有行为，React 复刻（§8 偏离 D1 讨论是否保留高亮语义）。

### 1.3 门控 `birthdayAvailable()`（精确成功/错误语义）

`public/app/portal/warmth-rollout.js`（全文 9 行，已核）：

```js
// :6-8
const result = await request('/api/public/warmth/capabilities');
return result.birthday?.enabled === true && result.birthday?.ready === true;
// catch { return false; }
```

- **任何抛错 → `false` → legacy**。失败的 capabilities 端点**静默降级到 legacy UI**，不报错横幅、不清空、不硬失败。
- 端点权威形状（引用 `COMMUNITY_WARMTH_SPEC.md §2.2`，核 `lib/community/capabilities.js:6-24` + `server.js:4483-4484`）：
  `{ ok:true, birthday:{ enabled:boolean, ready:boolean, automaticDelivery:boolean }, morning:{ enabled:boolean, ready:boolean } }`。
  - `ready = birthday.enabled && inspectBirthdaySchema(metadata).ready`（`capabilities.js:16`）→ `enabled=false` 时 `ready` 恒 false。
  - 工厂内部 `catch → unavailable()`：`{birthday:{enabled:birthday.enabled, ready:false, automaticDelivery:false}, morning:{enabled:morningEnabled, ready:false}}`（`capabilities.js:8-11,22`）。即**服务端自身**降级时仍回 200 + `ready:false`，客户端门控据此走 legacy。
  - 30s 读缓存（`capabilities.js:7`）。门控**只读** `birthday.enabled/ready`；`automaticDelivery` 与 `morning` **本模块不读**，不要据此新增 UI。
- **React 端错误/慢响应行为（冻结）**：
  - 用 `request<Capabilities>('/api/public/warmth/capabilities')`（`web/lib/api.ts`）。`parse()` 在 `!response.ok || payload.ok===false` 时 **throw ApiError**（`lib/api.ts:122-129`）→ 门控 `catch → false → legacy`。**与原生同口径**。
  - **慢响应**：门控是首屏阻塞读（原生 `await`）。React 派发器在门控 settle 前渲染**壳层骨架**（`.wspad` + 模块导航 + 占位），**不**提前渲染任一分支业务子树（FOUNDATION §1.2：gate 未 allowed 不挂业务）。门控 settle 后再挂分支。给 capabilities 请求设**超时**（`AbortSignal.timeout`，建议 8s）→ 超时按 throw 处理 → legacy。**不得**把静默降级改成硬失败，也不得把硬失败改成静默降级——任何偏离必须在 §8 显式登记。
  - **本地预览实证**：合成后端**不提供** capabilities（`GET /api/public/warmth/capabilities` → **404** `{ok:false,message:"合成界面测试不提供此接口"}`，`scripts/preview-workflow.mjs:464` 兜底）。`request` 据 `ok:false` throw → 门控 false → **本地默认渲染 legacy**。birthday 分支的本地验收必须靠 Playwright 路由拦截伪造 capabilities（§9），**不改共享合成服务器**（其他代理在用）。

### 1.4 已迁移 / 不重复实现

`/console/messages`（同守卫）已有 `web/app/(console)/console/messages/page.tsx` + `_support/messages-view.tsx`，**不在本规格**。`/console/calendar、volunteers、overview、admin、audit、feedback、gallery` 均已落地。`/console/community` 在 `web/` **完全未实现**：`web/app/styles/console-community.css` 是 6 行 stub，无 `web/components/console/_community/`，`routes.ts:20-32` 的 `CONSOLE_MIGRATED_ROUTES` **不含** community 任何路径。

---

## 2. 信息架构（Information architecture）

### 2.1 共享模块导航 chrome（不属于任一分支）

`public/app/console/community-nav.js:3-7`（全文 7 行，已核）：`communityModuleNav(active)` 渲染
`<nav class="community-module-nav row-3 row-wrap" aria-label="内建管理模块">`，内含两个 `button`（链接形态）：

| 文案 | href | 高亮条件 |
| --- | --- | --- |
| 生日祝福 | `/console/community/birthday` | `active==='birthday'` → primary，否则 secondary |
| 早安晚安 | `/console/community/morning` | `active==='morning'` → primary，否则 secondary |

- 派发器恒以 `communityModuleNav('birthday')` prepend（`community.js:8`）→ **生日祝福恒高亮**，无论分支/`?program`。
- React：`_community/community-nav.tsx`，两个链接走 **`ConsoleLink`**（`web/components/console/console-link.tsx:23-36`）。`/console/community/birthday` 与 `/console/community/morning` 落地并注册前是**未迁移** → 普通 `<a>` 整页加载；注册后 → Next `<Link>`。**不要**裸 `<a href="/console/...">`（lint 拦），**不要**无条件 `router.push`。
- 导航是 chrome：放在分支容器**之外、之上**，两条分支共用同一实例语义。`aria-label="内建管理模块"` 保留。
- 「早安晚安」目标 `/console/community/morning`（`morning.js`）是**相邻路由**（§10），本规格不实现其内容，但导航链接必须指向它且可整页跳出。

### 2.2 页头（两分支共有，文案微异）

两分支 `pageHead` 均为：label `成员关怀 · 两条项目线`、title `内建管理`、description `按项目管理参加记录、内容审核与举报，检查发送规则和处理结果。`、action `公众端项目页`（ghost，iconAfter external，href `/warmth`，`data-native=true`）。返回 `{title:'内建管理', crumb:'内建管理'}`。

| | legacy（`community-legacy.js:567-573`） | birthday（`community-birthday.js:1563-1569`） |
| --- | --- | --- |
| meta 状态指示 | `默认不自动发送`（tone **warning**） | `生日祝福按计划发送`（tone **info**） |

- React：`ConsoleMeta title="内建管理" crumb="内建管理"`（FOUNDATION §1.3）。`公众端项目页` 链接 href `/warmth` 是**公众端未迁移路由** → `ConsoleLink` 自动给普通 `<a>` 整页加载（`isConsoleMigrated` 不查 portal 表，FOUNDATION §7）。**不要**把它写成 Next `<Link>`。
- 根容器类：原生 `view wspad wspad--wide operations-module operations-community console-operations-redesign newsroom-desk`。React 用 `.wspad`（壳层提供，FOUNDATION §1.4）；`operations-community` 等修饰类**先 grep `console.css`/`base.css` 确认是否已定义**，只在本域样式表补缺失项（§6.4），不要重抄壳层几何。

### 2.3 Legacy 分支 IA（4 tab）

`community-legacy.js:292-312` segmented，`aria-label="温暖连接视图"`。默认 tab `interests`（`:245` `context.query.get('tab') || 'interests'`）。

| tab 值 | 文案 | 区域 | 数据读 | URL |
| --- | --- | --- | --- | --- |
| `interests` | 参加登记 | 指标(4) + DataTable + 脱敏 notice | `community.interests()` | `?tab=interests` |
| `submissions` | 投稿池审核 | 指标(3) + DataTable | `community.submissions()` | `?tab=submissions` |
| `matching` | 匹配预览 | warning notice + 候选统计/构成 donut/快照 | `community.matchingPreview()` | `?tab=matching` |
| `pilot` | 我的参与 | 指标(2) + 参与行/空态 + 加入按钮 | `community.overview()` | `?tab=pilot` |

- **tab 切换**：`patchQuery({tab:value, interest:null, submission:null})`（`:304-308`）→ URL 可寻址，且清除深链 target。
- **未知/伪造 `?tab=`**：`renderTab()` 三元兜底（`:558`）→ 任何非 submissions/matching/pilot 值都落 **interests**。`?tab=blacklist` 在 legacy **不**特殊处理（legacy 无 blacklist tab）→ 兜底 interests。
- **深链**：`?interest=<id>` / `?submission=<id>`（`openCommunityTaskTarget`，`:250-290`）：仅当当前 tab 匹配（interest→interests，submission→submissions）且 query 含该 key 时，在已加载 rows 里按 `id`（+ 可选 `?program=` 过滤）找目标并开对应抽屉；找不到 → `notify.warning('当前列表未找到对应记录', …)`，**不**硬失败。一次性消费（`communityTargetHandled`）。
- **legacy 无子视图分段**（interests/submissions 各单表）。表格搜索/排序经 `tableStateOptions` URL 持久化（§4.4）：prefix `communityInterests` / `communitySubmissions`。
- 每 tab 顶部有 `reloadAction(current,'刷新')`（`:560`）→ React `ReloadAction`（`async-region.tsx:125`）。

### 2.4 Birthday 分支 IA（6 tab + 子视图）

`community-birthday.js:633-656` segmented，`aria-label="温暖连接视图"`，`role="radiogroup"`。默认 tab `interests`（`:575`）；**`?tab=blacklist` 被强制改写为 `interests`**（`:576`）。

| tab 值 | 文案 | 子视图（segmented） | 子视图 URL | 数据读 |
| --- | --- | --- | --- | --- |
| `interests` | 参与人员 | `normal`/`withdrawn`/`blacklist`（`:696-715`） | `?interestsView=`（默认 normal，伪造→normal，`:659-663`） | `Promise.all([interests(), warmthBlacklist()])`（`:669`） |
| `submissions` | 投稿池审核 | `active`/`revision`/`approved`/`rejected`（`:900-920`） | `?submissionsView=`（默认 active，伪造→active，`:821-825`） | `submissions({view, fresh})`（`:831`，**服务端按 view 过滤**） |
| `reports` | 举报处理 | `pending`/`handled`（`:1080-1089`） | **不 URL 可寻址**（局部 `let reportsView='pending'`，`:1065`） | `warmthReports()`（`:1071`） |
| `library` | 祝福库 | `repository`/`random`/`sent`/`friend`/`offline`（`:1005-1020`） | **不 URL 可寻址**（局部 `let libraryView='repository'`，`:986`） | `blessingLibrary()`（`:992`） |
| `matching` | 匹配预览 | 无 | — | `matchingPreview()`（`:1140`） |
| `pilot` | 我的参与 | 无 | — | `overview()`（`:1248`） |

- **tab 切换**：`patchQuery({tab:value, interest:null, submission:null})`（`:648-652`）。
- **未知/伪造 `?tab=`**：`renderTab()` 三元兜底（`:1554`）→ 非 submissions/reports/library/matching/pilot 一律 **interests**；`?tab=blacklist` 先被 `:576` 改写为 interests。
- **子视图 URL 语义**：
  - `interestsView` 切换 → `patchQuery({interestsView:value, interest:null, submission:null})` + **`redraw()`**（客户端分桶，数据已加载，`:705-714`）。
  - `submissionsView` 切换 → `patchQuery({submissionsView:value, …})` + **`reload()`**（服务端按 view 过滤，必须重取，`:910-919`）。
  - `reportsView` 切换 → **`redraw()`**（客户端分桶，`:1088`），**不写 URL**。
  - `libraryView` 切换 → **`reload()`**（`:1018`）但 `blessingLibrary()` 不接受 view 参数、返回全量 → 这是**可优化为 redraw 的多余重取**（§5 修复 R3 / §8 偏离 D4）。**不写 URL**。
- **深链**：`?interest=<id>` / `?submission=<id>`（`openCommunityTaskTarget`，`:590-631`）同 legacy，但 `onDone` 是**增量** `applyReview`（投稿）或 `reload`（参与），并 `scheduleTodoRefresh()`（1500ms 防抖，`:582-588`）。
- **Owner URL 可寻址要求**：tab + interestsView + submissionsView + 表格 search/sort（§4.4）均 URL 可寻址。reportsView/libraryView 原生**不**可寻址——React 是否补 URL 见 §8 偏离 D5（建议补，但需登记）。
- 每 tab 顶部 `reloadAction(current,'刷新')`（`:1556`）。

### 2.5 区域结构共性

两分支每个数据区域都是原生 `asyncRegion({lazy:true, skeleton, errorTitle, load, render})`（legacy `:314/374/425/492`；birthday `:665/827/988/1067/1136/1244`）。React 一律 `useAsyncRegion({load, lazy:true})` + `AsyncRegion`（`async-region.tsx`）：骨架只在首载、序列守卫、刷新失败保留数据 + 下方追加带 retry 的 `ErrorState`（NOTES §3 / FOUNDATION §12）。tab 面板 `ensureLoaded()` 懒加载（`async-region.tsx:88-90`）。

---

## 3. 数据契约（Data contracts）

> 全部经 `web/lib/api.ts` 的 `request<T>()` / `requestBlob()`。**不要**裸 fetch，**不要**外包 `timeBrowserPhase(...,'api')`（`request` 自己在 finally 报唯一一条 api 记录，NOTES §5 / FOUNDATION §12）。原生 helper 单源 `public/app/core/api.js:571-594`（`consoleApi.community`）、`:703/:756`（`publicApi`）。

### 3.1 端点清单（method / path / payload / response）

| # | 方法 | 路径 | 请求体 | 原生 helper（已核） | 用于 |
| --- | --- | --- | --- | --- | --- |
| G | GET | `/api/public/warmth/capabilities` | — | `warmth-rollout.js:6` | 派发门控（§1.3），**公开无需登录** |
| 1 | GET | `/api/community/interests` | — | `api.js:582` | legacy interests / birthday interests |
| 2 | GET | `/api/community/warmth-blacklist` | — | `api.js:588` | birthday interests（与 #1 **Promise.all**） |
| 3 | GET | `/api/community/submissions?view=<v>` | — (`{fresh}` 透传) | `api.js:574-577` | legacy/birthday submissions |
| 4 | GET | `/api/community/matching-preview` | — | `api.js:573` | 两分支 matching |
| 5 | GET | `/api/community/overview` | — | `api.js:572` | 两分支 pilot |
| 6 | GET | `/api/community/warmth-reports` | — | `api.js:583` | birthday reports |
| 7 | GET | `/api/community/blessing-library` | — | `api.js:590` | birthday library |
| 8 | GET | `/api/community/warmth-members/{ref}` | — | `api.js:589` | member 抽屉（ref=学号/账号/投稿人） |
| W1 | POST | `/api/community/interests/{id}/{action}` | `{}` | `api.js:585` | `decideInterest(id,'confirm'\|'withdraw')`（legacy） |
| W2 | POST | `/api/community/interests/{id}/kick` | `{}` | `api.js:586` | `kickInterest`（ birthday 踢出，经 blacklist 流程） |
| W3 | POST | `/api/community/interests/{id}/blacklist` | `{reason}` | `api.js:587` | `blacklistInterest`（birthday 拉黑登记） |
| W4 | POST | `/api/community/submissions/{id}/review` | `{decision, note}` | `api.js:579` | 投稿审核（decision: approve/return/reject/reopen） |
| W5 | POST | `/api/community/warmth-reports/{id}/{action}` | `{note}` | `api.js:584` | `decideWarmthReport(id,'handle'\|'dismiss',{note})` |
| W6 | POST | `/api/community/warmth-blacklist` | `{participantRef, reason}` | `api.js:591` | `blacklistParticipant`（按账号拉黑） |
| W7 | POST | `/api/community/warmth-blacklist/{id}/release` | `{}` | `api.js:592` | `releaseBlacklist(id)` |
| W8 | POST | `/api/community/warmth-blacklist/release` | `{studentId}` | `api.js:593` | `releaseBlacklistByRef`（仅踢出无黑名单记录时） |
| W9 | POST | `/api/community/consent` | `{program,frequency,contentMode,consent}` | `api.js:580` | **legacy** join |
| W10 | POST | `/api/community/consent/{program}/withdraw` | `{}` | `api.js:581` | **legacy** pilot 退出 |
| P1 | POST | `/api/public/warmth/interest` | birthday:`{program,birthdayCalendar,birthdayMonthDay,campus,consent}`；morning:`{program,nickname,frequency,campus,note,consent}` | `api.js:703` | **birthday** join（`publicApi.warmthInterest`） |
| P2 | POST | `/api/public/warmth/interests/{id}/withdraw` | `{}` | `api.js:756` | **birthday** pilot 退出（`publicApi.withdrawWarmthInterest(entry.id)`） |

> `community.submit`（`api.js:578`，POST `/api/community/submissions`）在 community 控制台页**无调用方**（投稿来自公众端）——不实现。

### 3.2 响应形状（核合成预览 + 原生 render 读取字段）

- **capabilities**：见 §1.3（`{ok, birthday:{enabled,ready,automaticDelivery}, morning:{enabled,ready}}`）。
- **interests**（`GET #1`）：`{ok, interests:Row[], stats:{total,pending,accepted,withdrawn}}`。
  - legacy 读 `row.{id,nickname,program,frequency,campus,contactEmail,status,submittedAt,note,handledBy,handledAt,birthdayMonthDay}`（`legacy:340-368,37-47`）。
  - birthday 读 `row.{id,realName,nickname,studentId,program,department,grade,gender,campus,contactEmail,displayStatus,status,submittedAt,blacklisted,blacklistId,memberCode,birthdayMonthDay,birthdayCalendar,note,handledBy,handledAt}`（`birthday:174-190,716-732`）。**分桶键 = `displayStatus||status` ∈ {正常,已退出,已拉黑}**（`:676-691`）。
  - ⚠ **合成预览保真缺口（已实证）**：`GET /api/community/interests` 合成样例回 `status:"待确认"`、**无 `displayStatus`** → birthday 三桶都不命中（normal 为空）。生产服务端供 `displayStatus`（实现前对 `server.js` interests 投影核一次）。birthday 验收必须用**带 `displayStatus` 的拦截 payload**（§9）。
- **warmth-blacklist**（`GET #2`）：`{ok, entries:[{id,reason,handledBy,createdAt}]}`（birthday `:674-691` 按 `entry.id`↔`row.blacklistId` 关联）。
- **submissions**（`GET #3`）：`{ok, submissions:Row[], stats:{total,pending,returned,approved,rejected}}`。
  - legacy stats 只读 `{total,pending,approved}`（`legacy:391-394`）；birthday 读全 5 项（`:925-929`）。
  - row：`{id,program,content,tone,actor,nickname,delivery,status,submittedAt,review, friendNickname,friendBirthday,friendBirthdayCalendar,friendEmail,scheduledDate}`（birthday `:293-299,935-943`；`delivery==='写给挚友'` 时展开挚友字段）。
  - `?view=` 服务端过滤：active/revision/approved/rejected（birthday `:831`）。legacy 不传 view（全量）。
- **matching-preview**（`GET #4`）：`{ok, message, mode, generatedAt, requiresManualApproval, candidateCount, byProgram:[{program,eligible,weekly,projected,status}], pairs:[], stats?, previewRows?}`。
  - legacy 读 `candidateCount,byProgram[].{program,eligible,weekly},generatedAt,mode,pairs.length,requiresManualApproval`（`legacy:430-486`）。
  - birthday 另读 `stats.{candidates,projectedDeliveries,randomMatched,repositoryFallback,shortfall,randomPool,repositoryPool,sentPool,offlinePool,writtenQuota,missingBirthday}` + `previewRows[].{id,displayName,campus,birthday,written,projected,source,status}`（`:1142-1206`）。`pairs` 恒 0（预览不创建关系）。
- **overview**（`GET #5`）：`{ok, stats:{active,currentUserActive}, current:[{program,frequency,status,campus,submittedAt,updatedAt,birthdayMonthDay,birthdayCalendar,id}]}`（legacy `:497-518`；birthday `:1249-1277`，退出用 `entry.id`）。
- **warmth-reports**（`GET #6`）：`{ok, reports:Row[], stats:{total,pending,handled,dismissed}}`。row：`{id,submissionId,content,reason,reporterStudentId,status,submittedAt,nickname,category,author,authorRef,authorReportCount,resolutionNote,handledBy,handledAt,acknowledgedAt}`（birthday `:1073-1108,1375-1417`）。
- **blessing-library**（`GET #7`）：`{ok, items:[{id,submissionId,category,content,nickname,status,storedAt}]}`。category ∈ {祝福仓库,一对一随机,一对一已发过的,写给挚友,已下线的}（birthday `:995-1001`）。
- **warmth-members/{ref}**（`GET #8`）：`{ok, member:{realName,studentId,email,department,grade,gender,memberCode,accountId,username, warmth:{enrollmentStatus,reported,blacklisted,blacklistReason,written,received,joinedAt,birthdayMonthDay,birthdayCalendar}}}`（birthday `:81-101`）。
- **写响应**：`reviewSubmission` → `{ok, message, submission:{status,review}}`（birthday `:372-384`）；`decideWarmthReport` → `{ok, report:{status,resolutionNote,handledBy,handledAt}}`（`:1529-1532`）；`consent`/`warmthInterest` → `{ok, message, consent?}`（`server.js:6865/7332`）。

### 3.3 原生调用方 / 服务端分歧（已核，实现时注意）

1. **两分支 join/withdraw 走不同端点**（§3.1 W9/W10 vs P1/P2）：legacy 用 `consoleApi.community.consent/withdraw`（管理端模型，`contentMode:'reviewed'`）；birthday 用 `publicApi.warmthInterest/withdrawWarmthInterest`（**与公众端同一套模型**，birthday `:463-465` 注释）。**不要合并**——这是有意的双模型，按分支分别实现。
2. **interests 状态词表**：legacy 直接 `statusFor(row.status)`；birthday 按 `displayStatus||status` 分桶（正常/已退出/已拉黑）。合成样例 `待确认` 与 birthday 桶词表不一致（§3.2 ⚠）。生产以服务端 `displayStatus` 为准。
3. **submissions stats 字段**：legacy 3 项 vs birthday 5 项（多 returned/rejected）。birthday `adjustSubmissionStats`（`:51-58`）按 view↔字段映射增量调整，**纯逻辑，建议共享**（§7）。
4. **capabilities 公开性**：`isPublicProjection` 含 capabilities（`api.js:201`）→ 未登录也读。但 community 控制台页受 `scope:'community'` 守卫，未登录根本进不来（gate 先跳 login）。门控读发生在 gate allowed 之后。

---

## 4. 状态与交互契约（State & interaction）

### 4.1 抽屉清单与草稿守卫

所有创建/编辑表单 = **Drawer**（NOTES §3）；不可逆确认 = **`confirmAction`（Modal）**；对象操作 = **Menu / 行内按钮**。**不新增 overlay 原语**。≤720px Drawer 自动变底部 Sheet（纯 CSS，类名仍 `.overlay-drawer`，断言量几何，NOTES §11.15）。

| 抽屉 | 分支 | 草稿守卫（原生 `protectDrawerDraft`） | React | 关键字段 |
| --- | --- | --- | --- | --- |
| `openInterestDrawer` | 两者 | **无**（只读详情 + 动作按钮） | Drawer，无 `useDrawerDraft` | 详情 definitionList；footer 动作 |
| `openSubmissionReviewDrawer` | 两者 | 有（`readExtraState:{decision}`，`isBusy`）legacy:132 / bday:312 | `useDrawerDraft` | decision segmented + noteField |
| `openJoinDrawer` | 两者 | 有（`{program,frequency}`，`isBusy`）legacy:217 / bday:543 | `useDrawerDraft` | program/frequency + 同意 checkbox + (bday) 生日/校区/昵称 |
| `openMemberDrawer` | birthday | 有（`readFields:[{reason}]`，`isBusy`）:73 | `useDrawerDraft` | 只读资料 slot + 拉黑原因 reasonField |
| `openBlacklistDrawer` | birthday | 有（`isBusy`）:142 | `useDrawerDraft` | reasonField（required） |
| `openReportDrawer` | birthday | 有（`readFields:[{note}]`+`{editAction}`，`isBusy`）:1353 | `useDrawerDraft` | noteField + 处理结果 segmented；pending/processed/edit 三态 |

- **冻结规则（NOTES §11.13）**：`useDrawerDraft` 装在 **effect**，**绝不 `useMemo`**（StrictMode 模拟卸载会摘守卫）。写成功调 **`markSaved()`**，**不要 `release()`**（原生多处 `release()` 是 native 模式，React 不复刻，见 §5 R4）。`beforeClose`/`setCloseGuard` 必须 resolve **恰好 `true`** 才关；提交中禁关；放弃确认后重查 busy。
- **抽屉→抽屉导航**（interest→member、submission→member、report→member/拉黑作者）：原生先 `await draftProtection.canLeave()`，再 `release()`+`close()`+开下一抽屉（bday:286-289,1360-1363,1450）。React：关闭前走草稿守卫确认；命令式 overlay 无 trigger，靠 `restoreOverlayFocus` 归还焦点（NOTES §3），**不要嵌套 confirm**。

### 4.2 校验规则（字段 / 文案 / 是否阻断提交）

| 抽屉·动作 | 字段 | 触发 | 文案 | 阻断 | 出处 |
| --- | --- | --- | --- | --- | --- |
| legacy 投稿审核 | note | `decision==='return' && !note.trim()` | `退回投稿必须填写审核意见` | 是（shake） | legacy:141-145 |
| bday 投稿审核 | note | `decision!=='approve' && !note.trim()` | reject:`直接拒绝必须填写理由`；return:`退回投稿必须填写审核意见` | 是（shake） | bday:322-330 |
| bday 投稿 reject | — | decision==='reject' 通过校验后 | `confirmAction`（不可逆，details 含编号+理由） | 取消则中止 | bday:334-343 |
| bday 拉黑（登记/成员） | reason | `!reason.trim()` | `请填写拉黑原因` | 是（shake） | bday:113,150 |
| bday 举报受理 | note | `action==='handle' && !note.trim()` | `受理举报必须填写处理意见` | 是（shake） | bday:1487 |
| bday 举报编辑保存 | note | `!note.trim()` | `请填写处理意见` | 是（shake） | bday:1524 |
| join（两者） | consent | `!consent.checked` | `notify.warning('需要明确同意','请先确认自愿参加与随时退出的规则。')` + shake | 是 | legacy:224-228 / bday:550-554 |
| bday join | month/day/campus（birthday）；nickname/campus（morning） | `required:true` 字段 | 原生仅 consent 门控，required 字段空值交服务端 400 | React 硬化：`Field required` + `reportValidity()` 客户端阻断（§8 D6） | bday:495-499 |

- `maxlength`：审核/拉黑/举报 note = **500**；join note = **300**；member reason = **500**（bday:63,132,233,510,1325）。React `Field maxLength`。
- 服务端 400 → 把 `error.message` 写回 noteField + shake（legacy:154-158 / bday:353-355），**不** toast 吞掉。其余写失败 → `reportError`/flash（§4.6）。
- **服务端是每次读写权威**（FOUNDATION §4）：客户端校验只决定 UX，越权/非法由服务器拒。

### 4.3 审核决策与状态机

- **legacy 投稿审核**：2 决策 `approve`/`return`（segmented，legacy:102-113）。提交 → `reviewSubmission(id,{decision,note})` → 成功 toast + close + onDone(reload)。
- **birthday 投稿审核**：3 决策 `approve`/`return`/`reject`（bday:235-250），footer 按钮外观随决策变（`SUBMIT_APPEARANCE`，:252-266）。仅 `status==='待审核'` 可审（`actionable`，:225）；`已拒绝` 显示「撤销拒绝并重新审核」→ `confirmAction` → `reviewSubmission(id,{decision:'reopen',note:''})`（:444-460）；其余已完成状态只读 + 关闭。
- **审核完成流**（bday:362-438）：写成功 → `markSaved()` → `onDone(applyReview)` 增量更新 → 找下一条待审核（`nextPending`，:842-844）→ `drawer.setBody/setFooter` 换成「审核完成」notice + `下一条`/`完成`。React：抽屉内切到完成态（同一 Drawer，不重挂），`下一条` 关闭并开下一份审核抽屉。
- **举报处理三态**（bday:1391-1549）：`showPending`（待处理：受理/驳回 + 作者动作）/`showProcessed`（已处理：只读 + 编辑处理）/`showEdit`（改结果 + 保存/取消）。受理=`handle`（撤下祝福），驳回=`dismiss`。编辑保存后回 `showProcessed`，`acknowledgedAt` 清空（举报人需重新确认）。完成流同投稿（下一条/完成）。

### 4.4 表格状态 URL 持久化（Owner 要求）

原生 `tableStateOptions`（`public/app/console/table-state.js:3-37`）把搜索/排序写进 query：`${prefix}Query` / `${prefix}Sort` / `${prefix}Direction`，经 `patchQuery`（`history.replaceState`，**不 pushState**，浏览不增历史项）。sort key 必须在 `sortKeys` 白名单 + direction ∈ {asc,desc}，否则回落默认。`clearTargets:['interest','submission']` → 浏览时清深链。

- **React 已有移植先例**：`web/components/console/_activity/table-state.ts`（逐字同契约，SSR 守卫 `typeof window`，`history.replaceState`）。community 域**复用同一契约**；是否上移为共享转发见 §7（候选 `console-table-state`）。
- prefix 清单：legacy `communityInterests`/`communitySubmissions`；birthday `communityMembers_${interestsView}`/`communitySubmissions_${submissionsView}`（bday:745,946）。
- 接线：`DataTable initialQuery/initialSort/onStateChange`（`data-table.tsx:80-81,118-120`）← `tableStateOptions`。伪造 sort/query 值 → 白名单校验回落默认，**不**崩。

### 4.5 选择与批量（仅 birthday submissions active 视图）

- 原生 `batchApprovalControls`（`public/app/console/community-review-controls.js`，全文 107 行，已核，**无 window.\***）：`selectedSubmissionIds` Set 跨 redraw 存活；eligible = `status==='待审核'`（active 视图所有行都 eligible）；全选/取消已选切换；`通过所选（N）`。
- 批量通过：`confirmAction`（title `批量通过选中的投稿？`，details 逐行 `昵称 · id`）→ **顺序** per-row `reviewSubmission(id,{decision:'approve',note:''})`（:62-69）→ 成功移出选择，失败保留选择 + `notify.warning('批量审核部分完成', …)`（:73）→ `onDone` 增量更新 + redraw + scheduleTodoRefresh。
- React：`DataTable selectable + onSelectionChange`（`data-table.tsx:69,82`）+ ref `getSelection()/clearSelection()`（:54-59）+ `_community/birthday/batch-toolbar.tsx` 复刻上述语义（全选/通过所选/部分失败保留）。**写操作离开网格进 confirmAction**，不在网格内直接写。

### 4.6 刷新、增量更新、遥测、错误

- **无轮询**：两分支均无 `setInterval` 轮询（已 grep 核）。唯一计时器是 `scheduleTodoRefresh` 的 **1500ms 防抖** `setTimeout`（bday:582-588）→ `shell.refreshTodos()`。React：`useConsoleChrome().refreshTodos`，写成功后防抖触发；dispose 清计时器（bday:1580）。
- **增量刷新（冻结契约）**：birthday 投稿审核 `applyReview`（:845-855）**原地改 row.status + `adjustSubmissionStats` 调 stats + `redraw()`**，**不整表重取** → 焦点/选择/滚动存活（NOTES §3 DataTable）。React：`useAsyncRegion.data` 不可变 → 维护局部 `reviewOverrides: Map<id,{status,review}>` 叠加在 `region.data` 上，重算 stats/rows 后 `redraw()`（`async-region.tsx:92`）。**不要**用 reload 代替增量。
- **区域读失败**：`useAsyncRegion` 序列守卫丢乱序响应；骨架只首载；**已有数据时刷新失败保留数据 + 下方追加带 retry 的 `ErrorState`**；无数据或 401/403 清空（`async-region.tsx:78-83`，FOUNDATION §12）。`AsyncRegion`/`CommunityRegion` 渲染（参照 `_support/support-bits.tsx:27-52` 的 `SupportRegion`）。
- **写失败反馈**：`reportError(error,title)` → React `useFlash().notify(supportFailure(error,title))`（参照 `support-bits.tsx:55-62`，offline 自带标题）。flash 不是错误态（FOUNDATION §5）。
- **遥测**：区域读直接 `request()`（自带唯一 api 记录）；页面挂载 `observePageResources()`；paint 用 `timeBrowserPhase(route,'paint',…)`（参照 `useSupportPaint`，support-bits.tsx:13-25）。**禁**外包 api phase。门控 capabilities 读也是一条 api 记录（成功/失败/超时分类由 request 报）。

---

## 5. 工作流安全修复（随迁移落地，非可选）

### 5.1 `window.prompt / confirm / alert` — 本域 **0 处**

对 `community.js`、`community-birthday.js`、`community-legacy.js`、`community-nav.js`、`community-review-controls.js` 全量 grep：**零命中**。这些页已正确使用 `confirmAction`（`ui/overlay.js`）与 `openDrawer`。

> grep 命中的 `window.prompt/confirm` 全部在**别的域**：`console/pages/outreach.js:1607,1622,1713,1944,1961`、`console/pages/showcase.js:379`（FOUNDATION §13 已列，归 outreach 域）。`agent.js:525` 是 `agentApi.confirm(...)` 方法调用，非 `window.confirm`。**均不在本规格范围**，不要在本域「修」它们。

### 5.2 需修复项（逐条 file:line + 精确替换）

| 编号 | 缺陷 | 位置（已核） | 迁移替换 |
| --- | --- | --- | --- |
| **R1** | 成员资料**读失败**用一条 warning `notice` 塞进 slot，非错误态、无 retry | `community-birthday.js:104-107`（`openMemberDrawer.load` catch） | 改 **`ErrorState`**（读 `isOffline/isAuth/isForbidden/isRateLimited/status`）+ `onRetry` 重跑 load，渲染在抽屉 slot 内。**不隐藏**资料区（Owner 红线） |
| **R2** | 祝福库子视图切换用 `reload()` 重取全量，但 `blessingLibrary()` 不接受 view、返回全量 | `community-birthday.js:1018`（libraryView onChange） | 改 **`redraw()`**（客户端分桶，数据已在 `region.data`），与 reports/interests 子视图一致（:1088/:713）。省一次无谓回源 |
| **R3** | 写成功后 `draftProtection.release()`（永久解除守卫的 native 模式） | bday:117,154,405,561,1467,1504；legacy:149,232 | React **只 `markSaved()`**，**绝不 `release()`**（NOTES §11.13：release 作 workaround 会让保存后再编辑不再拦截）。完成/下一条态无草稿，守卫自然放行 |
| **R4** | 「找下一条」二次读失败被静默吞成 null | bday:396-398（submissions）、:1503（reports） | 保留降级（next=null → 完成态文案「没有更多」），但**不**误报成功；可选在完成后给一条中性 notice 说明「未能确认是否还有下一条」。非关键读，不阻断主写结果 |
| **R5** | 区域读失败原生 `asyncRegion` 已给 errorTitle，但 member 抽屉外其余写失败仅 toast | 各 `reportError(...)` | 写失败 → flash（FOUNDATION §5 允许）；**区域读**失败一律 `ErrorState`+retry，**不得**用 toast 代替整块错误 UI、**不得**隐藏板块 |

- **整表 reload 当刷新**：除 R2 外，birthday 投稿审核已是增量（`applyReview`+redraw，:845-855），interests 写后 `reloadAll`（:671）是合法的写后刷新（`useAsyncRegion` 刷新失败保留数据）。submissions 子视图 `reload()`（:918）是**服务端 view 过滤**，合法，保留。**无轮询整表重建**。
- **草稿守卫缺失**：本域所有编辑抽屉原生**已有** `protectDrawerDraft`（§4.1），React 对应 `useDrawerDraft` 即可，无「无守卫」缺陷需补。

---

## 6. 组合计划（Composition plan）

### 6.1 复用的现有共享符号（按名引用，不复述逻辑）

| subpath | 符号 | 用途 |
| --- | --- | --- |
| `@njuredcross/shared/status-tone` | `statusTone`、**`statusFor(value,{live})→{label,tone,live}`** | 所有 `statusFor(row.status)` → 喂 `StatusIndicator`。**已冻结**（`packages/shared/src/status-tone.js`），neutral→idle、默认 live=false |
| `@njuredcross/shared/warmth-options` | `BIRTHDAY_CAMPUS_OPTIONS`(4 含浦口)、`BIRTHDAY_CAMPUS_CHOICES`、`BIRTHDAY_MONTH_OPTIONS`、`BIRTHDAY_CALENDAR_OPTIONS`、`BIRTHDAY_CALENDAR_HINT`、`birthdayMonthOptions`、`birthdayDayOptions`、`birthdayLabel` | join 抽屉生日/校区/历法；interest/member 抽屉 `birthdayLabel`。**已冻结** |
| `@njuredcross/shared/console-sections` | rail 分组/scope/label | 壳层已用，页面不重声明 |
| `@njuredcross/shared/icon-paths` | 原生 glyph path | 经 `CONSOLE_ICONS` 索引（FOUNDATION §8） |

- **`bindBirthdayMonthDay` 不转发**（NOTES §4）：它驱动原生 `<select>`（`.options`/`replaceChildren`/`addEventListener`）。React join 抽屉用**受控 state**（calendar/month/day）+ `birthdayDayOptions(month,calendar)` 重算日选项。阳历 2 月 29 天、阴历恒 30 天（NOTES §4）。
- **`Field` 传 `options` 即 `SelectMenu`**（NOTES §3）：渲染隐藏 `select.select-menu__native[name=…]` 镜像 options → 断言可量 native select 的 value/validity。join 的历法/月/日/校区、审核 note 用 `Field`。

### 6.2 复用的壳层 / UI 原语（逐区域）

壳层（`web/components/console/*`，只读）：`ConsoleGate guard={{scope:'community'}}`、`ConsoleMeta`、`useConsoleChrome()`（`refreshTodos`/`openInspector`/`refreshToken`）、`useFlash().notify`、`ConsoleLink`/`warmConsoleRoute`、`CONSOLE_ICONS`、`isConsoleMigrated`。

UI 原语（`web/components/ui/*`，**无 barrel，逐文件 import**；overlay 除外有 `index.ts`）：

| 原生 | React 入口（已核 export） |
| --- | --- |
| `asyncRegion`/`region`/`reloadAction` | `useAsyncRegion`/`AsyncRegion`/`ReloadAction`（`async-region.tsx:47/103/125`）；区域渲染参照 `_support/support-bits.tsx:27` `SupportRegion` |
| `summaryMetric`/`metricRow` | **`SummaryMetric`**（`async-region.tsx:134`，**无 count-up**）/`MetricRow`（`metric.tsx:122`）。原生 metric 全部 `animate:false` → 用 SummaryMetric |
| `recordTable`(dataTable) | `DataTable`（`data-table.tsx:99`）：`columns/rows/getKey/onRowClick/buildRowMenu/buildRowAction/rowActionLabel/selectable/onSelectionChange/searchPlaceholder/actions/empty/countLabel/initialQuery/initialSort/onStateChange/mobileCards` |
| `segmented` | `Segmented`（`segmented.tsx:30`，默认 `role='tablist'`）。**逐分支 a11y 分歧（须保留）**：原生 `segmented` 默认 `role='tablist'`（`ui/primitives.js:454`，按钮 `role='tab'`/`aria-selected`）。**legacy 全部 segmented 不传 role → tablist**（tabControl `community-legacy.js:292`、decision `:102`、program `:171`、frequency `:183`）。**birthday 全部 segmented 显式 `role:'radiogroup'`**（按钮 `role='radio'`/`aria-checked`；tab `:644`、interestsView `:704`、submissionsView `:909`、libraryView `:1015`、reportsView `:1087`、decision `:243`、program `:478`、frequency `:507`、report-status `:1335`）。→ React：legacy 用 Segmented 默认；birthday 每处传 `role="radiogroup"`。两分支 `aria-label` 均「温暖连接视图」（tab） |
| `badge`/`statusFor`/`statusIndicator` | `Badge`（`badge.tsx:17`）/`statusFor`(shared)→`StatusIndicator`（`status-indicator.tsx:19`） |
| `notice`/`emptyState`/`definitionList`/`copyableCode` | `Notice`（`notice.tsx:16`）/`EmptyState`（`empty-state.tsx:6`）/definitionList·copyableCode 用 `Panel`+Tailwind 复刻（无对应原语，域内小组件） |
| `field`/`checkbox` | `Field`（`field.tsx:62`）/`Checkbox`（`controls.tsx:39`） |
| `openDrawer`/`confirmAction`/`protectDrawerDraft` | `@/components/ui/overlay`：`openDrawer`/`Drawer`、`confirmAction`、`useDrawerDraft`（`overlay/draft.ts:103`） |
| `menuFromTrigger`/`buildRowMenu` | `DataTable buildRowMenu`→`menuFromTrigger`（`overlay/store.ts:296`）/`ObjectMenu` |
| `donutChart`（`ui/chart.js`） | 见 §7 F5：`_activity/charts.tsx:141 DonutChart` 是现有 React 先例，但属**别域私有**；请主代理冻结为共享或域内自绘，**不直接 import `_activity`** |
| `shake`（校验失败） | `lib/motion.ts` `shake`（NOTES §6） |

### 6.3 新文件（建议路径，全部在本域三处所有权内）

```
web/app/(console)/console/community/page.tsx            # 派发器路由（/console/community）
web/app/(console)/console/community/birthday/page.tsx   # 别名路由（/console/community/birthday）→ 同一 CommunityModule
web/components/console/_community/
  community-module.tsx        # 派发器：?program 短路 + capabilities 门控 + 模块导航 + 分支选择 + 壳层骨架
  community-nav.tsx           # 共享模块导航 chrome（ConsoleLink ×2）
  use-birthday-available.ts   # 门控 hook：request capabilities，catch/timeout→false
  community-api.ts            # 带类型端点封装（§3.1 全部）+ 响应类型
  community-bits.tsx          # CommunityRegion(参照 SupportRegion)、useCommunityPaint、communityFailure、definitionList/copyableCode 小组件
  community-legacy.tsx        # legacy 分支（4 tab，自包含）
  community-birthday.tsx      # birthday 分支 6-tab 壳（接线各 region）
  birthday/
    interests-region.tsx      # 参与人员（normal/withdrawn/blacklist）
    submissions-region.tsx    # 投稿池（4 视图 + 批量 + 增量 applyReview）
    reports-region.tsx        # 举报处理（pending/handled）
    library-region.tsx        # 祝福库（5 分类）
    matching-region.tsx       # 匹配预览（指标 + previewRows + donut + 快照）
    pilot-region.tsx          # 我的参与
    batch-toolbar.tsx         # 批量通过工具条（复刻 batchApprovalControls 语义）
    donut.tsx                 # 若主代理不冻结共享 DonutChart，则域内自绘（§7 F5）
  drawers/
    interest-drawer.tsx       # 参与人员详情（只读 + 动作）
    member-drawer.tsx         # 成员资料（读 + 拉黑表单，R1 ErrorState）
    blacklist-drawer.tsx      # 拉黑登记（reason 表单）
    submission-review-drawer.tsx  # 投稿审核（legacy 2 决策 / birthday 3 决策 + reopen + 完成流）
    join-drawer.tsx           # 加入项目（legacy consent 模型 / birthday warmthInterest 模型）
    report-drawer.tsx         # 举报处理（pending/processed/edit 三态 + 完成流）
web/app/styles/console-community.css   # 域样式表（当前 6 行 stub，Slice A 拥有）
```

> `submission-review-drawer`/`join-drawer` 两分支语义不同（§3.3）：用 props 区分 `variant:'legacy'|'birthday'`，或拆两个文件。**建议同一文件按 variant 分支**，避免重复抽屉骨架；决策集/端点/校验按 variant 取。

### 6.4 域样式表（console-community.css）冻结类清单

`globals.css` 已预接本表（在 `console.css` 之后）。**只写模块内容**，不重声明壳层几何（FOUNDATION §10）。先 grep `console.css`/`base.css`/`shell.css` 确认下列类是否已存在，**只补缺失**：

| 类 | 来源 | 处置 |
| --- | --- | --- |
| `.community-module-nav` | nav 布局 | 原生 `row-3 row-wrap`（base.css 已有）→ 用 Tailwind `flex flex-wrap gap-2`，**可不写专类** |
| `.content-preview` | 抽屉只读内容块（legacy:48,124；bday:191,299,1378） | **域内定义**（只读文本块排版），或 Tailwind 复刻 |
| `.pilot-row` | 我的参与行（legacy:511；bday:1264） | Tailwind `flex items-center gap-3`，可不写专类 |
| `.community-review-toolbar`/`-selection`/`-select-cell` | 批量工具条/选择格 | DataTable 自带 `data-slot='selection-bar'`；工具条用 Tailwind，**不重抄** |
| `.formgrid` | join 月/日两列（bday:512） | Tailwind `grid grid-cols-2 gap-3` |
| `.wscols` | matching 两列（legacy:434；bday:1174,1210） | **已在 `console-activity.css:251` 全局定义** → 用 Tailwind `grid gap-6 lg:grid-cols-2`，**不要在 community 表重声明**（跨域冲突）。若主代理认定 `.wscols` 属壳层几何，应移入 console.css（报告申请） |
| `.operations-community`/`.newsroom-desk`/`.console-operations-redesign`/`.operations-module` | 原生页修饰类 | web 样式表**零定义**（仅原生 public/styles）→ **不复刻**，用 `.wspad` + Tailwind |

- 颜色/间距/圆角/时长**只取 `tokens.css` 变量**；五主题（porcelain/blueprint/botanic/atelier/archive）× 两密度（compact 默认/comfortable）都成立；不包 `@layer`；禁 `style={{}}` 可见样式（动态值走 `useCssVars`）；保留焦点环；收尾 `@media (forced-colors:active)`（FOUNDATION §10）。
- **缺失媒体不得隐藏板块**（Owner 红线）：本域无图片媒体，但成员资料/祝福内容读失败一律 ErrorState + retry，不藏区。

### 6.5 切片所有权表（2–3 实现代理并行，文件不相交）

> 体量：birthday 1583 + legacy 586。**Slice A 必须先落地**（冻结门控/API/导航/区域 export 契约/ tab 壳/CSS），B、C 再 fan out。B/C **只创建自己的文件**，不改 A 的文件；A 的 tab 壳按冻结的 region export 契约 import B/C 模块。

| 切片 | 拥有文件（独占写） | 依赖 | 内容 |
| --- | --- | --- | --- |
| **A — 脊柱（先落地，阻塞 B/C）** | 两个 `page.tsx`、`community-module.tsx`、`community-nav.tsx`、`use-birthday-available.ts`、`community-api.ts`、`community-bits.tsx`、`community-legacy.tsx`、`community-birthday.tsx`(6-tab 壳)、`console-community.css` | 共享符号已冻结 | 派发器+门控+导航 chrome+API 契约+区域渲染基元+**完整 legacy 分支**（586 行自包含）+birthday tab 壳（按契约 import B/C region）+冻结 CSS 类集。落地即可用 legacy 全功能 + 派发 |
| **B — birthday 人员与内容** | `birthday/interests-region.tsx`、`birthday/submissions-region.tsx`、`birthday/batch-toolbar.tsx`、`drawers/interest-drawer.tsx`、`drawers/member-drawer.tsx`、`drawers/blacklist-drawer.tsx`、`drawers/submission-review-drawer.tsx` | A 的 api/bits/契约 | 两大 tab（参与人员 3 视图 + 投稿池 4 视图/批量/增量）+ 4 抽屉。R1/R3/R4 修复在此 |
| **C — birthday 举报/库/预览/试点** | `birthday/reports-region.tsx`、`birthday/library-region.tsx`、`birthday/matching-region.tsx`、`birthday/pilot-region.tsx`、`drawers/report-drawer.tsx`、`drawers/join-drawer.tsx`、`birthday/donut.tsx`(若需) | A 的 api/bits/契约；F5 donut 裁定 | 其余 4 tab + 举报/加入抽屉。R2(library redraw) 在此 |

- **不相交保证**：A 拥有 tab 壳与 CSS；B/C 只写 region/drawer 文件。region 的 props/export 名由 A 在 `community-birthday.tsx` 冻结（建议每 region `export function XRegion({ chrome, onOpenDrawer… })`，具体契约 A 落地时在报告里公布）。`submission-review-drawer`/`join-drawer` 归 B/C 中**一方**独占（建议 join→C、submission-review→B），另一方按 variant 复用，不共写。
- **CSS  contention 解法**：`console-community.css` 由 A 一次性写全冻结类集（§6.4）；B/C 用 Tailwind utilities + 冻结类，**需新类 → 报告申请 A/主代理加**，不并发改 CSS。
- **共享转发**（§7）由主代理在 A 落地前串行冻结；B/C 按名 import，不域内复制。

---

## 7. 建议共享转发（候选 only — 主代理串行冻结，本代理不创建）

> 规则（NOTES §4 / FOUNDATION §11）：跨域纯逻辑先冻结再 fan out。下列语义**目前只活在原生页**，应上移。每条给精确 `file:line` + 符号名。转发前必须 `node -e "import('./packages/shared/src/<name>.js')"` 验证 Node 可 import（纯模块，无顶层 window/document）。

| 编号 | 候选符号 | 精确源 | 纯度 / 注意 | 建议 subpath |
| --- | --- | --- | --- | --- |
| **F1** | `PROGRAM_LABEL`、`FREQUENCY_LABEL` | `community-birthday.js:28-29` **且** `community-legacy.js:26-27`（两分支重复） | 纯数据。⚠ **console 专用**：portal 用 `PROGRAM_LABELS`（`me-birthday.js:25`/`me-legacy.js:21`），morning 文案是 `早安晚安同行` ≠ console `早安晚安`。**不要与 portal 合并** | `warmth-console-labels`（或并入 `warmth-options`，但保持 console 值） |
| **F2** | `ACTIVE_ENROLLMENT_STATUSES`（`['待人工确认','已确认']`）+ 可选 `isActiveEnrollmentStatus(status)` 谓词 | `community-birthday.js:31`（注释称与公众端一致，但 `public/app` 内**无** `isActiveEnrollmentStatus` 定义，仅注释引用） | 纯数据/纯谓词。仅 birthday pilot 用（:1278） | `warmth-enrollment` |
| **F3** | `SUBMISSION_REVIEW_ORDER`、`submissionReviewRank`、`SUBMISSION_VIEW_BY_STATUS`、`submissionViewOf`、`SUBMISSION_STATS_FIELD_BY_VIEW`、`adjustSubmissionStats` | `community-birthday.js:35-58` | **全纯**（无 DOM/网络）。投稿视图映射 + 排序 + 增量 stats 调整，B 切片增量刷新核心 | `community-submission-view` |
| **F4** | `tableStateOptions`（URL 表格状态契约） | `public/app/console/table-state.js:3-37`；React 已移植于 `_activity/table-state.ts`（**跨域重复**，events 域另有 `events-query.ts`） | 浏览器 only（`window.location`/`history.replaceState`），SSR 守卫 `typeof window`。转发须保留守卫；parity 测试需 jsdom 或抽出纯校验部分（`isKnownSort`/param 命名） | `console-table-state` |
| **F5** | `DonutChart`（matching 构成图） | React 先例 `_activity/charts.tsx:141`；原生 `public/app/ui/chart.js donutChart` | 跨域 UI 件。主代理裁定：冻结为共享 UI 或允许 community 域内自绘（`birthday/donut.tsx`）。语义：`segments[{label,value,color}]`、`centerValue`、`centerLabel`、color `var(--accent)`/`var(--info)` | 共享 UI 或域内 |

**已共享，直接复用（非候选）**：`statusFor`/`statusTone`（`status-tone`）、`warmth-options` 全套（除 `bindBirthdayMonthDay`）。

**不可整体转发（别浪费时间，FOUNDATION §11.2 同理）**：
- `bindBirthdayMonthDay`（`portal/warmth-options.js:53`）— DOM 驱动（`.options`/`addEventListener`），React 用受控 state 取代。
- `batchApprovalControls`（`console/community-review-controls.js`）— DOM（`h`/`button`/`input`），React 用 `DataTable selectable` + `batch-toolbar.tsx` 复刻语义（§4.5）。可选：把 eligible 过滤/部分失败 reducer 抽纯函数请主代理单独冻结（低优先）。
- `consoleApi.community`/`publicApi.warmth*`（`core/api.js`）— 依赖网络层，域内 `community-api.ts` 用 `request<T>` 重写带类型封装。

---

## 8. 有意偏离（Deliberate deviations — 每条给理由 + 用户可见后果）

| 编号 | 偏离 | 理由 | 用户可见后果 |
| --- | --- | --- | --- |
| **D1** | capabilities 门控加 **8s 超时**（`AbortSignal.timeout`），超时按 throw→legacy | 原生无显式超时，慢响应会无限等首屏 | capabilities >8s 时降级 legacy 而非永久骨架；与原生「错误→legacy」同向，**不是**把降级改硬失败 |
| **D2** | library 子视图切换 `reload()`→**`redraw()`**（R2） | `blessingLibrary()` 返回全量、不接受 view，重取无谓 | 切分类不再发请求（更快）；数据新鲜度靠手动「刷新」，与 reports/interests 子视图一致 |
| **D3** | **建议**给 `reportsView`/`libraryView` 补 URL（`?reportsView=`/`?libraryView=`） | 原生不可寻址，但 Owner 要求 URL 可寻址过滤 | 举报/祝福库子视图可深链、可后退。**需主代理裁定**（Q2）；若不补则保持原生局部 state |
| **D4** | join 必填字段（月/日/校区/昵称）加**客户端 `reportValidity` 阻断** | 原生仅 consent 门控，必填空值交服务端 400 | 空必填字段就地报错阻断，而非提交后 toast 400。服务端仍是权威 |
| **D5** | 写成功**只 `markSaved()`，不 `release()`**（R3） | NOTES §11.13 冻结：release 作 workaround 会永久解除守卫 | 保存后再编辑，关闭仍拦截未保存改动（修掉原生潜在丢草稿） |
| **D6** | 成员资料读失败 `notice`→**`ErrorState`+retry**（R1） | FOUNDATION §13 弱错误态须改 ErrorState | 资料加载失败显示分类错误文案 + 重试按钮，而非一条 warning 文本 |
| **D7** | `bindBirthdayMonthDay` DOM 驱动→**受控 state** | 共享层不转发 DOM 驱动（NOTES §4） | 月/日/历法联动选项不变（阳历 2 月 29、阴历恒 30），实现为声明式 |
| **D8** | matching donut 用 React `DonutChart`（冻结或域内自绘） | 原生 `donutChart` 是 DOM；跨域 `_activity` 私有不直接 import | 视觉 parity：同 segments/centerValue/centerLabel、同 `var(--accent)`/`var(--info)` |
| **D9** | 模块导航**恒高亮「生日祝福」**（保持原生 `active='birthday'`） | `community.js:8` 硬编码；morning 页有自己的 `active='morning'` 导航 | 从 `/console/community` 进，无论 legacy/birthday/`?program=morning`，生日祝福按钮都 primary。**保持 parity，不改**（除非主代理裁定按分支高亮） |

**parity 要求（非偏离，必须复刻）**：
- `?program=morning` **短路**：强制 legacy 时**零** capabilities 请求（§1.2）。
- 门控**任何错误→legacy 静默降级**，不报错横幅、不清空、不硬失败（§1.3）。
- 两分支 join/withdraw **不同端点/模型**，不合并（§3.3）。
- 增量审核刷新**不整表重取**，焦点/选择/滚动存活（§4.6）。
- 所有 metric **无 count-up**（SummaryMetric）。
- 深链 target 一次性消费 + 找不到给 warning 不硬失败（§2.3/2.4）。

---

## 9. 验收计划（read-only 与 mutating 分离）

> 工具：主代理私有 headless Playwright 脚本（**不用共享 Playwright MCP**，FOUNDATION §14）。
> **核心手法**：用 `page.route()` **拦截 fulfill** capabilities 与 birthday 专属 warmth GET（合成服务器不提供，§1.3），
> **不改共享合成服务器**（其他代理在途 probe）。所有 fulfill 都是 GET 响应伪造，**零业务写**。
> 本地默认（不拦截）= legacy（capabilities 404）。interests/overview/submissions/matching-preview 由 3121 真实合成（200），只读透传。

### 9.A Read-only 半段（**不写任何 fixture**，末尾逐字节比对证明零业务 POST）

**A1 派发矩阵**（拦截 `**/api/public/warmth/capabilities`，每态断言分支 + tab 文案）：

| fulfill | 期望分支 | 断言 |
| --- | --- | --- |
| `{ok:true,birthday:{enabled:true,ready:true,automaticDelivery:false},morning:{enabled:false,ready:false}}` | **birthday** | 6 tab：参与人员/投稿池审核/举报处理/祝福库/匹配预览/我的参与 |
| `{ok:true,birthday:{enabled:true,ready:false,…}}` | **legacy** | 4 tab：参加登记/投稿池审核/匹配预览/我的参与 |
| `{ok:true,birthday:{enabled:false,ready:true,…}}` | **legacy** | `&&` 两个都要 true |
| `{ok:true,birthday:{enabled:false,ready:false,…}}` | **legacy** | — |
| HTTP 500 / `route.abort()` / `{ok:false,message:…}` | **legacy** | **无错误横幅、无硬失败、无清空**；静默降级 |
| 慢响应（fulfill 延迟 >8s 或 abort timeout） | **legacy** | D1 超时→legacy；门控 settle 前只有壳层骨架，业务子树未挂 |

**A1b segmented role 逐分支 parity**（§6）：legacy tab 容器 `role="tablist"`、按钮 `role="tab"`+`aria-selected`；birthday tab 容器 `role="radiogroup"`、按钮 `role="radio"`+`aria-checked`。两分支 tab `aria-label="温暖连接视图"`。子视图/decision/program/frequency 同此分歧（legacy 全 tablist，birthday 全 radiogroup）。

**A2 `?program=morning` 强制 legacy**：capabilities fulfill enabled/ready=true + URL `?program=morning` → **仍 legacy**；且 route handler 计数断言 **capabilities 请求数 = 0**（短路，§1.2）。

**A3 模块导航 chrome**（两分支都验）：`nav[aria-label="内建管理模块"]` 存在且**在分支内容之上**；两链接文案 生日祝福/早安晚安，href `/console/community/birthday`、`/console/community/morning`；生日祝福 primary（D9）；注册前是普通 `<a>`（`isConsoleMigrated` 查表，未注册）。

**A4 URL 可寻址 + 伪造回落**：
- `?tab=` 各值渲染对应区域；`?tab=bogus`→interests；birthday `?tab=blacklist`→interests（:576 改写）。
- birthday `?interestsView=normal|withdrawn|blacklist`，伪造→normal；`?submissionsView=active|revision|approved|rejected`，伪造→active。
- 表格搜索/排序写进 `?communityMembers_normalQuery/Sort/Direction`（及 per-view prefix）；伪造 sort key（不在白名单）→回落默认；浏览清 `?interest/?submission`（clearTargets）。
- tab/子视图切换用 `history.replaceState`（**不增历史项**，back 不回到上一 tab）。

**A5 深链**：`?interest=<合成id>` 开 interest 抽屉；`?submission=<id>` 开审核抽屉；未知 id → `notify.warning('当前列表未找到对应记录')`，不崩；一次性消费（再渲染不重开）。

**A6 区域错误态**（拦截某 region GET）：首载 500 → fatal `ErrorState`（无数据）；**已有数据后**刷新 500 → **数据保留 + 下方追加带 retry 的 ErrorState**（`refreshError`）；401/403 → 清空。retry 按钮重发 GET。

**A7 成员资料读失败（R1）**：拦截 `warmth-members/{ref}`→500 → 抽屉内 **ErrorState + retry**（非 warning notice）。

**A8 草稿守卫（不提交）**：开 review/join/blacklist/report 抽屉，输入内容，Esc/点关闭 → 守卫确认出现；「继续编辑」保留输入；「放弃修改」真正关闭；干净抽屉静默关闭。**read-only 半段不点成功提交**（保存后再编辑的守卫断言属 mutating 半段 D5）。

**A9 校验阻断 = 零 POST**：review decision=return note 空 → 字段错误 `退回投稿必须填写审核意见`+shake；reject 空 → `直接拒绝必须填写理由`；blacklist reason 空 → `请填写拉黑原因`；report handle note 空 → `受理举报必须填写处理意见`；join consent 未勾 → warning `需要明确同意`。每例断言**对应业务 POST 端点请求数 = 0**（客户端阻断）。

**A10 confirmAction 取消**：触发不可逆确认（pilot 退出 / submission reject / 解除拉黑 / 批量通过）→ 取消 → resolve false、**无 POST**、抽屉/列表不变、**无 console error**（cancel 绝不 throw）。

**A11 主题 × 视口溢出**：5 主题（porcelain/blueprint/botanic/atelier/archive）× {375,768,1280,1920} + {375/sheet,1280/drawer}。断言 `.wsmain` 与表格 `scrollWidth<=clientWidth`（无横向溢出）；≤720 抽屉量**几何**：`bottom≈innerHeight`、`width≈clientWidth`、`top>0`（类名仍 `.overlay-drawer`，NOTES §11.15）；按钮文字对比度 ≥3:1（解析 `color(srgb …)` 按 0..1，NOTES §11.14）；0 可见 `style={{}}`、0 域 CSS 字面 hex；五主题 accent 实测各异。

**A12 遥测**（拦截 `POST /api/telemetry/client` 收 body）：
- success：region GET 200 → **每请求恰好一条** `phase:'api'`、`outcome:'success'`（无 wrapper 重复计数）。
- failure：GET 500 → `outcome:'http'`、status 500。
- timeout：capabilities 超时 → `outcome:'timeout'`（或 aborted），门控→legacy。
- sanitisation：body key 在闭合白名单内，**无 URL/错误文本/账号字段**；route 段经 `telemetryRoute` 掩码（`community/warmth/birthday/capabilities` 在词表，参 `COMMUNITY_WARMTH_SPEC.md:1137`）；记录 ID/学号段→`:id`。
- 上报 fire-and-forget，不影响业务结果。

**A13 控制台/CSP/网络**：0 应用 console error、0 应用 CSP 违规（排除 `*next-devtools*`，先确认生产产物零命中）；0 裸 fetch（全走 `request`）；0 外包 api phase。

**A14 no-shared-write 终检（逐字节）**：read-only 全程**开始前/结束后**各 GET 一次 `/api/community/{interests,overview,submissions,matching-preview}`（3121 真实合成，稳定），**逐字节比对 JSON 相等**（排除 telemetry）；并断言拦截日志里**非 telemetry 的 POST/PUT/PATCH/DELETE 数 = 0**（只允许 GET + `POST /api/telemetry/client`）。capabilities/warmth fulfill 是 GET 伪造，不落服务器。→ 证明零业务写、零 fixture 改动。

### 9.B Mutating 半段（**单独跑，需独占后端访问**）

> **前置**：主代理提供可写合成 community 后端（capabilities responder + warmth-* GET/POST + interests/submissions/reports 写 handler），或独占 3121 窗口。**不得**在其他代理 probe 共享 3121 时跑。合成测试不写真实业务表（AGENTS.md）。

- **legacy 写**：join（`POST /api/community/consent`，payload `{program,frequency,contentMode:'reviewed',consent:true}`）；pilot 退出（`POST /api/community/consent/{program}/withdraw`）；interest confirm/withdraw（`POST /api/community/interests/{id}/{action}`）；submission review approve/return（`POST …/{id}/review`）。
- **birthday 写**：join（`POST /api/public/warmth/interest`，birthday payload 含 `birthdayCalendar/birthdayMonthDay/campus`）；pilot 退出（`POST /api/public/warmth/interests/{id}/withdraw`）；blacklist（`POST …/interests/{id}/blacklist {reason}`）/release（`…/warmth-blacklist/{id}/release` 或 `…/release {studentId}`）/member 拉黑（`POST …/warmth-blacklist {participantRef,reason}`）；submission approve/return/reject/reopen + **下一条**流；**批量通过**（顺序 per-row POST，部分失败保留选择 + warning）；report handle/dismiss/edit + 下一条。
- **断言**：POST payload 形状逐字对 §3.1；成功 toast；**增量刷新**（row.status 更新、stats 经 `adjustSubmissionStats` 调整、**不整表重取**、焦点/选择/滚动存活）；`markSaved()` 后**再编辑仍拦截**（D5）；`scheduleTodoRefresh` 1500ms 防抖**只触发一次** `refreshTodos`；reject/reopen/withdraw/拉黑走 `confirmAction`（不可逆）。
- 写半段同样验 0 应用 console error / 0 CSP / 遥测 success+failure+sanitisation。

---

## 10. 相邻路由（本规格不覆盖）

| 路由 | 出处 | 状态 / 归属 |
| --- | --- | --- |
| `/console/community/morning` | `main.js:160` → `console/pages/morning.js`（**942 行**），guard `scope:'community'` | **同 community 域所有权**（FOUNDATION §0），但是**独立页面**，非本派发器分支。portal `COMMUNITY_MORNING_SPEC.md:170` 明确「属管理端，不在本规格范围」。**本规格不实现其内容**；模块导航「早安晚安」链接指向它（整页跳出）。→ **开放问题 Q1** |
| `/console/community/birthday` | `main.js:161` → **同一** `community.js` 派发器 | **本规格覆盖**（别名路由，渲染同一 CommunityModule） |
| `/console/messages` | `main.js:184` → `messages.js`，guard `scope:'community'` | **已迁移**（`_support/messages-view.tsx`），不重复实现 |
| `/warmth`、`/community`、`/morning/*` | portal | 公众端 surface，由 `COMMUNITY_WARMTH_SPEC.md`/`COMMUNITY_MORNING_SPEC.md` 覆盖。本域「公众端项目页」/空态「查看公众端页面」链接 href `/warmth` → **整页加载**（ConsoleLink 普通 `<a>`） |
| `/console/overview?forbidden=community` | gate verdict（FOUNDATION §4） | ops 域读 `forbidden` 给可见说明，非本域 |
| `/console/login`、`/me` | gate 未登录/无 consoleAccess 跳转 | `/console/login` 已迁移（`(console-auth)` 无壳组）→ `router.replace`；`/me` 未迁移 → 整页离开（FOUNDATION §4） |

---

## 11. 核验台账与开放问题

### 11.1 已逐行核源的关键引用

- 派发：`community.js:6/7/8`（9 行全文）；门控 `warmth-rollout.js:6-8`（9 行全文）；导航 `community-nav.js:3-7`（7 行全文）。
- 路由：`main.js:201`(/console/community)、`:161`(/birthday 别名)、`:160`(/morning)、`:184`(/messages)。`NAV_MODULES` `shell.js:47-58`（community `:53`）。
  > 注：brief 给的 `main.js:202`/`shell.js:44-73` 是近似区间；**本规格引用实读行号**（community 路由在 `:201`，NAV_MODULES 在 `:47-58`）。
- capabilities：`lib/community/capabilities.js:6-24`（unavailable 降级 :8-11,22；ready 派生 :16；30s 缓存 :7）；`server.js:4483-4484`（GET handler）、`:5688`（工厂装配）。
- API：`core/api.js:571-594`（consoleApi.community 全 19 方法）、`:703`（warmthInterest）、`:756`（withdrawWarmthInterest）、`:201`（capabilities 属 public projection）。
- birthday 结构：tab `:633-656`、blacklist 改写 `:576`、interestsView `:659-663/696-715`、submissionsView `:821-825/900-920`、reportsView `:1065/1080-1089`、libraryView `:986/1005-1020`、renderTab 兜底 `:1554`、增量 applyReview `:845-855`、纯逻辑 `:35-58`、深链 `:590-631`、todo 防抖 `:582-588`、页头 `:1563-1569`。
- legacy 结构：tab `:292-312`、默认 `:245`、renderTab 兜底 `:558`、深链 `:250-290`、页头 `:567-573`、join consent 模型 `:231`、pilot withdraw `:535`。
- 批量：`community-review-controls.js`（107 行全文，无 window.*，顺序 approve :62-69，部分失败 :73）。
- React 契约：`lib/api.ts:122-129`(ok:false throw)/`:180-218`(request 唯一 api 遥测)；`async-region.tsx:47/78-83/88-92/103/125/134`；`data-table.tsx:35-123`(props/selectable/handle)；`_activity/table-state.ts`(URL 表格状态移植)；`_support/support-bits.tsx:13-62`(paint/region/failure 先例)；`console-link.tsx:23-52`；`routes.ts:20-32/55`。
- 共享：`packages/shared/src/status-tone.js`(statusFor/statusTone 已冻结)；`warmth-options.js:8-53`(导出，bindBirthdayMonthDay :53 不转发)。
- 预览实证：`preview-workflow.mjs:464`(未提供接口 404 兜底)、`:452`(仅 messages 显式合成)；GET 实测 capabilities/warmth-reports/blessing-library/warmth-blacklist/warmth-members → **404**，interests/overview/submissions/matching-preview → **200 合成**。

### 11.2 开放问题 → **主代理已裁定（2026-12-12）**

- **Q1（范围）— 裁定：独立 brief，不并入本域切片。** `/console/community/morning`（`morning.js` 942 行）
  体量与本域三切片之和相当，塞进任一切片必然超回合预算。主代理为它单独出规格与切片，
  排在活动域两波之后。**在此之前不注册该路由**：rail 点「早安晚安」经 `isConsoleMigrated` 判未迁移
  → `leaveTo` 整页回原生，strangler 期这是正确行为，不是缺陷。
  注意 portal 的 `COMMUNITY_MORNING_SPEC.md`（1342 行）**明确排除 console**，不能拿来当 console 规格用。
- **Q2（D3）— 裁定：批准补 URL 可寻址。** Owner 明确要求「URL 可寻址过滤」，原生不可寻址属缺陷而非特性。
  加 `?reportsView=` / `?libraryView=`，**用 `window.history.replaceState`**（与 `lib/table-state.ts:26` 同一口径：
  切 tab 不污染后退栈，但 URL 可分享、刷新可复原）。非法值回落缺省，缺省值不写进 URL。
  这是有意增强，须记进 §8 偏离表。
- **Q3（预热）— 裁定：不加入预热表。** 取证反对：`_community/use-birthday-available.ts:10-12,41`
  刻意保证**强制 legacy 首屏零 capabilities 请求**（Owner URL 要求）。rail hover 预热会无条件打
  `/api/public/warmth/capabilities`（`community-api.ts:30`），直接破坏该不变量。
  省一个往返不值得破一条已写进代码的硬约束。`CONSOLE_NAV_PREFETCH['/console/community']` 维持 overview/submissions。
- **Q4（F5 donut）— 裁定：批准域内自绘，且已落地。** `_community/community-bits.tsx:266 DonutChart`
  是本域冻结实现，`birthday/matching-region.tsx:26` 与 `community-legacy.tsx:68` 都从它 import，
  **没有跨域 import 私有 `_activity`**，符合约束。`birthday/donut.tsx` 不建（`matching-region.tsx:10` 已注明）。
  与 `_activity/charts.tsx:141 DonutChart` 的重复是**已知技术债**：待活动域切片 C 交还该文件所有权后，
  由主代理评估上升为共享 UI；**现在不动**，因为 C 正在写它。
- **Q5（验收后端）— 裁定：沿用物资域已验证的两半段口径。** read-only 半段用 `page.route` fulfill 自足，零业务 POST；
  mutating 半段由主代理提供**独占合成后端窗口**：独立端口 + 重启复位 fixture + 只登录 admin、不登出不切号
  （`signedIn` 与当前账号是模块级全局）。物资四条子路由已用此法拿到 47/47，可直接复用其探针骨架。

### 11.3 实现代理落地后须在报告里申请注册的路径

`/console/community`、`/console/community/birthday`（加入 `routes.ts` `CONSOLE_MIGRATED_ROUTES`，**仅主代理改**）。`/console/community/morning` 视 Q1 裁定。注册前 rail/导航对它们整页加载（原生壳），注册后 Next `<Link>`。**假绿警告**：注册表有但 `web/app/(console)/**` 无对应 page → `router.push` 撞 Next 404（FOUNDATION §2.1）。