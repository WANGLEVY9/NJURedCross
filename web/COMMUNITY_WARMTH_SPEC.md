# 内建广场（温暖侧）页面蓝图 · `/community` + `/warmth`

> 状态：**规格完成，待主代理复核**。本文件是页面实现蓝图，不是代码。
> §11 列 **25** 条待决问题，其中 Q14/Q10/Q12 涉及与冻结契约的语义冲突，**必须先裁定再实现**。
> 范围：`/community` 与其别名 `/warmth` 的「温暖」半边（生日祝福 / 早安晚安入口卡 / 私人信箱 / 关怀条）。
> 不在范围：`/morning` 全部子路由（见 `web/COMMUNITY_MORNING_SPEC.md`）、`/me` 的生日与 legacy 页
> （`public/app/portal/pages/me-birthday.js`、`me-legacy.js`），本文件只作交叉引用。
>
> 冻结地基以 `web/NOTES.md` §11 为准；格式参照 `web/EVENTS_SPEC.md` / `web/OUTREACH_SPEC.md`。
> 所有 `file:line` 均为本次会话实读；行号会漂移，故同时给出符号名。

## 0. 摘要与关键发现

**这是一个「能力开关分叉」的页面，不是一个页面。** `public/app/portal/pages/warmth.js`
（`page()`，:42-68）本身**不渲染业务内容**，它只做三件事：

1. 立刻渲染一个**结构完整的骨架页** `loadingPage()`（:10-39）——含真实 `PlazaHero`、
   两张真实文案的 program 卡、以及**首屏就存在的 UNO 卡**；
2. 调 `birthdayAvailable()`（`public/app/portal/warmth-rollout.js:4-9`）探测能力；
3. 按结果 **动态 import** `./warmth-birthday.js`（enabled && ready）或 `./warmth-legacy.js`
   （其余一切情况，**包括探测请求失败**），用 `region.replaceChildren()` 整体换掉骨架。

因此实现者必须交付**三套渲染**：`loading` / `birthday` / `legacy`，且 legacy 不是「降级空态」，
它是一套**文案、字段、布局都不同的完整页面**（见 §3.4）。把 legacy 当成 birthday 的空态实现是错的。

**关键发现（与任务书给出的路径不符，已实读纠正）：**

| 任务书说法 | 实际情况 |
| --- | --- |
| `pages/warmth-panels.js` (~215) | 在 **`public/app/portal/warmth-panels.js`**（214 行），不在 `pages/` |
| `pages/warmth-options.js` (~74) | 在 **`public/app/portal/warmth-options.js`**（73 行） |
| `pages/warmth-rollout.js` (~10) | 在 **`public/app/portal/warmth-rollout.js`**（9 行） |
| `pages/warmth-birthday.js` ~443 | 实为 **442** 行 |
| `pages/warmth-legacy.js` ~248 | 实为 **247** 行 |
| `styles/warmth.css` ~121 | 实为 **120** 行 |
| `main.js:162` 注册 `/community` | 实读 **`public/app/main.js:162`** 确为 `/community`；`/warmth` 在 **:169** |

**另外三个必须知道的事实：**

- **`/community` 与 `/warmth` 不是重定向关系**，两条路由各自 `portalPage(() => import('./portal/pages/warmth.js'))`，
  **都没有 `guard`**（`main.js:162`、`:169`）。页面自身**不读任何 query/hash**，
  所以 URL 契约极简（§1）。唯一的「路由感知」分支在 `warmth-panels.js:117-124` 的 `goToJoinEntry()`。
- **program 卡实际是 4 张，不是 2 张**：`buildCards()`（`warmth-birthday.js:278-317`）在
  `.community-programs` 里渲染 `PROGRAMS`（birthday、morning）**再加 `buildUnoCard()` 与 `buildClimateCard()`**（:316）。
  骨架页只有 3 张（`warmth.js:18-33`，无 climate 卡）——这是**首屏到 hydrated 的一次可见增卡**，
  不是 bug，但实现时必须决定如何处置（§11 Q3）。
- **shell 的预热依赖与页面真实依赖不一致**：`public/app/portal/shell.js:31` 为 `/community`
  预热 `/api/community/overview`，但**温暖侧页面从不调用它**（全仓 grep：调用方只有
  `public/app/core/api.js:572` 的 console `community.overview` 与 `public/app/console/shell.js:40`）。
  该端点是**管理端投影**（`server.js:6779` 在 console 分支、`server.js:7187` 在另一分支）。
  迁移后**不要**把这个预热依赖照搬进 `web/lib/navigation.ts:111`（§11 Q1）。

## 1. 路由与 URL 契约

### 1.1 路径与别名

| 项 | 值 | 证据 |
| --- | --- | --- |
| 主路径 | `/community` | `public/app/main.js:162` |
| 别名 | `/warmth`（**同一 handler，同一模块，无重定向**） | `public/app/main.js:169` |
| 路由 guard | **无**（两条都没有 `guard:`，与 `/me`、`/reimbursements` 的 `requirePortalSession` 不同） | `main.js:162`、`:169` |
| 页面 title | `内建广场`（birthday 与 legacy 都返回这个 title） | `warmth-birthday.js:441`、`warmth-legacy.js:246`、`warmth.js:67` |
| 导航归属 section | `/community` | `public/app/portal/navigation.js:12` `portalSection()` |
| 导航项 | `path:'/community'`、`label:'内建广场'`、`shortLabel:'同伴'`、`iconName:'heart'`、`description:'生日祝福与早安晚安，让同伴更亲近'` | `navigation.js:4` |
| 根类名 | `view plaza-page community-view` | `warmth.js:34`、`warmth-birthday.js:431`、`warmth-legacy.js:220` |

`portalSection()` 把 `/warmth`、`/community`、`/morning`、`/morning/*` 全部归到 `/community`
导航高亮（`navigation.js:12`）。**`/morning` 由 sibling agent 负责**，本文件只保证
从本页跳出去的链接正确（§4）。

### 1.2 query / hash：**本页零 URL 状态**

实读三个入口模块与两个 page 模块，**没有任何 `URLSearchParams`、`location.search`、
`location.hash`、`getCurrent().query` 的读取**用于筛选或视图切换。因此：

- **本页没有可寻址的筛选器**。不存在 tab/filter/page 参数需要 round-trip。
  不要发明 `?program=` / `?tab=` 之类的新 scheme。
- 唯一的折叠状态（`collapsiblePanel` 的 `defaultOpen`，`warmth-panels.js:56-73`）
  是**纯内存态**，两个面板都传 `defaultOpen` 缺省 `false`
  （`warmth-birthday.js:414-415` 未传 `defaultOpen`）→ **首屏两个面板都是收起的**，
  且**不写 URL**。刷新后回到收起。这是必须保留的行为。
- `<details>` 隐私说明（`warmth-birthday.js:311`）与投递规则（:327）同样是纯 DOM 开合，不入 URL。

### 1.3 本页**发出**的带参 URL（出站，必须逐字保留）

| 出站 href | 出现位置 | 语义 |
| --- | --- | --- |
| `/me?view=warmth` | hero action（`warmth.js:16`、`warmth-birthday.js:429`、`warmth-legacy.js:229`）；关怀条按钮（`warmth-birthday.js:438`） | 会员中心的温暖视图 |
| `/me?focus=member-warmth-enrollments` | 加入成功回执的「去会员中心」（`warmth-birthday.js:193`）；已登记但未确认时的主按钮（:308） | 滚动定位到登记面板 |
| `/me?focus=member-warmth-blessings` | 已确认但祝福读取失败时的主按钮（`warmth-birthday.js:307`） | 滚动定位到祝福面板 |
| `/morning` | morning 卡主按钮（`warmth-birthday.js:305`）、`openJoinDrawer` 的 morning 分支（:50） | 早安晚安入口（sibling 范围） |
| `/morning/plaza` | morning 卡次按钮「进入同行广场」（`warmth-birthday.js:302`） | 同行广场（sibling 范围） |
| `/warmth` | `goToJoinEntry()` 在**非**本页时 `navigate('/warmth')`（`warmth-panels.js:123`） | 注意：跳的是别名 `/warmth`，不是 `/community` |
| `/login?next=<encodeURIComponent(location.pathname + location.search)>` | `loginHref()`（`public/app/portal/auth-gate.js:29-31`） | 见 §5 |

**`focus` 与 `view` 是 `/me` 的参数，不是本页的**。本页只需原样产出这些 href；
`/me` 未迁移，所以全部必须是整页 `<a href>`（§1.4）。

### 1.4 锚点滚动（本页内的「可寻址」行为）

两处**同页滚动**，靠 DOM id，不靠 hash：

1. `goToJoinEntry()`（`warmth-panels.js:117-124`）：读 `getCurrent()?.path || location.pathname`，
   **若 `=== '/warmth' || === '/community'`** → `document.getElementById('warmth-write-entry')?.scrollIntoView({behavior:'smooth', block:'start'})`；
   否则 `navigate('/warmth')`。
   → **这是 `/warmth` 与 `/community` 唯一的行为分叉点**，两个别名必须**都**被识别。
   `warmth-write-entry` 这个 id 挂在 **birthday program 卡**上（`warmth-birthday.js:289`，
   `id: birthday ? 'warmth-write-entry' : null`）。**legacy 页没有这个 id**（`warmth-legacy.js:171-211` 用 `.program`，无 id）。
2. `openReceivedPanel()`（`warmth-birthday.js:337-342`）：取 `#community-warmth-delivered`，
   调 `panel.setOpen(true)` 展开，再 `scrollIntoView({behavior: prefersReducedMotion() ? 'instant' : 'smooth', block:'start'})`。
   → **必须尊重 reduced-motion**（这里用 `instant`，不是 `auto`）。

必须保留的 DOM id（供上述滚动与 `/me` 同款面板复用）：
`warmth-write-entry`、`community-warmth-blessings`、`community-warmth-delivered`、`community-report-banner`
（`warmth-birthday.js:289`、:414、:415、:369）。
面板 body id 由 `collapsiblePanel` 派生为 `${id}-body`（`warmth-panels.js:57`），
`aria-controls` 指向它（:67）——**这两个 id 也必须保留**，否则 `aria-controls` 断链。

### 1.5 Strangler 链接判定

`web/lib/navigation.ts` 的 `MIGRATED_ROUTES` / `isMigrated(href)` / `leaveTo(href)` 是唯一判据。
本页**所有**出站目标（`/me`、`/morning`、`/morning/plaza`、`/warmth`、`/login`）在实现时
都必须先查 `isMigrated()`；未迁移一律整页 `<a href>`（经 `ShellLink`/`ButtonLink`），
**禁止** Next `<Link>` / `router.push`。详见 §4 的逐链接判定表与 §9。

## 2. 数据契约

全部经 `web/lib/api.ts` 的 `request<T>()`（NOTES §5），**禁止裸 fetch**。
原生客户端定义集中在 `public/app/core/api.js`；服务端在 `server.js` 与 `lib/`。

### 2.1 调用清单（按发生顺序）

| # | 端点 | 方法 | 客户端符号 | 何时调 | 会话门控 |
| --- | --- | --- | --- | --- | --- |
| 1 | `/api/public/warmth/capabilities` | GET | `birthdayAvailable()` → `request(...)`，`warmth-rollout.js:6` | **每次进入页面，无条件**（含未登录） | **公开**，无需登录 |
| 2 | `/api/portal/me?view=warmth` | GET | `portal.warmthState()`，`core/api.js:654` | birthday 分支且 `sessionState.authenticated`（`warmth-birthday.js:236-237`） | **需登录** |
| 3 | `/api/morning/card` | GET | `morningApi.card()`，`core/api.js:659` | 与 #2 **并行** `Promise.allSettled`（`warmth-birthday.js:237`） | **需登录** |
| 4 | `/api/public/warmth/blessings/mine` | GET | `publicApi.myWarmthBlessings()`，`core/api.js:749` | **仅当** `myBirthday?.status === '已确认'`（`warmth-birthday.js:243-244`） | **需登录** |
| 5 | `/api/public/warmth/blessings/delivered` | GET | `publicApi.deliveredWarmthBlessings()`，`core/api.js:750` | 与 #4 **并行**，同一条件（:244） | **需登录** |
| 6 | `/api/public/warmth/interest` | POST | `publicApi.warmthInterest(body)`，`core/api.js:703` | 加入抽屉提交 | **需登录 + CSRF**（`requirePortalWrite`） |
| 7 | `/api/public/warmth/reports/{id}/acknowledge` | POST | `publicApi.acknowledgeWarmthReport(id)`，`core/api.js:753` | 举报横幅「确认」 | **需登录 + CSRF**，且**仅举报人本人** |

**#4/#5 是条件调用，不是无条件调用**——未加入或状态非 `已确认` 时**根本不发**。
这一点必须保留：它决定了未加入用户的首屏只有 1 个请求（capabilities）。

**legacy 分支只发 #1 和（点击加入时）#6**。`warmth-legacy.js` 全文不 import
`portal` / `morningApi` / `getSessionState`，`warmthPage()`（:167-247）**不做任何 hydration 读取**。

### 2.2 `GET /api/public/warmth/capabilities`

- 服务端：`server.js:4483-4485`，在 `publicRoutes()` **最前面**，**早于** `getBase()`，
  因此**不触碰数据库权威**；工厂 `createWarmthCapabilities`（`lib/community/capabilities.js:6-24`）
  带 **30s read-cache**（:7），异常时返回 `unavailable()`（:8-11、:22）。
- 响应：`{ ok: true, birthday: { enabled: boolean, ready: boolean, automaticDelivery: boolean }, morning: { enabled: boolean, ready: boolean } }`
  （`capabilities.js:17-20`；`server.js:4484` 展开）。
- **判定式（必须逐字复刻）**：`result.birthday?.enabled === true && result.birthday?.ready === true`
  （`warmth-rollout.js:7`）。**严格 `=== true`**，不是 truthy。
- **失败即 legacy**：`catch { return false; }`（`warmth-rollout.js:8`）——网络错误、超时、
  非 2xx、JSON 解析失败**全部**落到 legacy，**不显示错误态**。这是有意的向后兼容
  （注释：「Old deployments and incomplete production schemas retain main's existing UI」，:3）。
- 该端点在**公开只读投影白名单**里（`lib/http/response.js:42`、`public/app/core/api.js:201`），
  所以未登录也能读，且走只读缓存通道。
- `automaticDelivery` 与 `morning` 字段**本页不读**（只读 `birthday.enabled/ready`）。不要据此新增 UI。

### 2.3 `GET /api/portal/me?view=warmth`

- 服务端：`server.js:5314`；`warmthOnly = url.searchParams.get('view') === 'warmth'`（:5315）。
  `warmthOnly` 时**跳过** registrations/projects/sessions/submissions 四路读取（:5316-5321），
  只读 `readWarmthInterests(client, { 参与者标识: [session.username, businessAccountRef(session)] })`。
- **专用短响应**：`if (warmthOnly) return json(res, 200, { ok: true, enrollments: myEnrollments })`（:5352）。
  **没有** `account` / `stats` / `registrations` 字段——不要按完整 `/api/portal/me` 的形状建模。
- `enrollments[]` 元素（`server.js:5348-5350`）：
  `{ id: string, program: string, frequency: string, status: string, submittedAt: string|null, campus: string, birthdayMonthDay: string, birthdayCalendar: string }`
- **页面只用两个字段**：`item.program === 'birthday' && item.status !== '已退出'`，取**第一条**
  （`warmth-birthday.js:239`：`(member.value.enrollments || []).find(...) || null`）。
  随后只读 `myBirthday.status`（:243、:281、:283-288、:307-308、:320、:410、:414）。
- 关键状态字面量（原生硬编码中文，必须逐字保留）：`'已退出'`（排除）、`'已确认'`（解锁祝福区）。
  其余状态原样显示在 `community-program__status`（:284 `myBirthday?.status || '尚未加入'`）。
- 失败 → `stateError = true`（:240），**不抛**（`allSettled`）。

### 2.4 `GET /api/morning/card`

- 服务端：`lib/morning/api.js:181-217`。GET 用 `requirePortalSession`（:183-185），
  账号缺失时 **401 `{ ok:false, code:'login_required', message:'请重新登录后再报名。' }`**（:190）。
- 响应：`{ ok: true, profile: {...identity, missing}, card: MorningCardView|null, revision: ...|null }`（:210-215）。
- `card` 为 `toMorningCardView(row)`（`lib/morning/api.js:106-128`）或 **`null`**（无有效名片时，:213）。
  字段含 `id, accountId, realName, studentId, gender, department, grade, showDepartment, showGrade,
  campus, nickname, interestTags, note, status, reviewNote, reviewedAt, submittedAt, publishedAt, updatedAt`。
  `status: normalizeMorningCardStatus(row['审核状态'])`（:121）。
- **本页只读 `card.status`**（`warmth-birthday.js:284`、:288）。**不要**把 `realName`/`studentId`/`gender`
  渲染到本页——那是 `/morning` 的范围，且本页隐私承诺明确「不向其他成员公开真实姓名和账号资料」（:44）。
- 状态字面量分支：`'已发布'` → 「管理我的名片」；`card` 非 null 但非已发布 → 「查看我的名片」；
  `card` 为 null → 「创建同行名片」（:288）。状态文本缺省 `'还没有同行名片'`（:284）。
- 失败 → `morningError = true`，`morningState = null`（:241-242）。**独立于 birthday 的失败**：
  `failed = birthday ? stateError : morningError`（:282），两张卡各自降级。

### 2.5 `GET /api/public/warmth/blessings/mine`

- 服务端：`server.js:4856-4884`，`requirePortalSession`（:4857）。
- 响应：`{ ok: true, stats: {...}, blessings: [...] }`。
- `stats`（:4873）：`{ total, used, limit, pending, approved, revision, rejected, oneOnOneQuota }`，全为 number。
  **`limit` 是服务端单一来源**；`WARMTH_SUBMISSION_LIMIT` 常量在 `server.js` 与
  `warmth-birthday.js:24` 各有一份，前端那份**只是兜底**：
  `Number(written.value.stats?.limit) || WARMTH_SUBMISSION_LIMIT`（:247，兜底值 **3**）。
  注释明写「实际以 …/mine 返回的 stats.limit 为准（服务端为单一来源）」（:23）。
- `blessings[]`（:4874-4882）：`{ ...item, campus: string, excerpt: string }`，
  `excerpt = item.content.slice(0, 60)`；`campus` 取自**本人**生日登记的校区（不是投稿时填的）。
  `deliveryKey === 'friend'` 时**额外**有 `friendDeliveryStatus`，取值闭集：
  `'已发送' | '邮件待核对' | '已过期' | '未通过审核' | '等待生日投递' | '等待审核'`（:4876-4881）。
- 页面实际读到的 item 字段（`warmth-panels.js:133-157` + `warmth-birthday.js:321`）：
  `id, status, content, excerpt, submittedAt, delivery, deliveryKey, reviewNote, previousReviewNote,
  nickname, campus, senderCampus, friendNickname, friendBirthdayCalendar, friendBirthday, friendEmail,
  scheduledDate, friendDeliveryStatus`。
- **额度计算在前端重复实现**（`warmth-birthday.js:321`）：
  `myBlessings.filter(item => item.status !== '已拒绝' && item.deliveryKey !== 'friend' && item.delivery !== '写给挚友').length`
  ——与服务端 `stats.used`（`server.js:4873`）**同一谓词**。页面显示的是**前端算的 `used`**，不是 `stats.used`。
  迁移时保持前端计算（§11 Q4 记录这个重复）。
- 状态字面量：`'待审核'`、`'需修改'` 可编辑（`warmth-panels.js:93` `EDITABLE_BLESSING_STATUSES`）；
  `'已拒绝'` 只可重写；其余（含 `'已通过'`）只可删除（:134-154）。
- 失败 → `lettersError = true`（:250，**written 或 received 任一失败都置位**）。

### 2.6 `GET /api/public/warmth/blessings/delivered`

- 服务端：`server.js:4887-4951`，`requirePortalSession`（:4888）。
- 响应：`{ ok: true, recipientName: string, blessings: [...] }`（:4950）。
  **`recipientName` 本页不读**（来自账号 `realName`，:4893）——不要渲染。
- `blessings[]` 元素（:4930-4947）：
  `{ id: string, submissionId: string, content: string, nickname: string, senderCampus: string,
     writtenLabel: string, withdrawn: boolean, source: string, reported: boolean, reportId: string,
     reportStatus: string, reportResolution: string, reportAcknowledged: boolean, deliveredAt: string }`
- **服务端已按 `submissionId` 去重**，只保留最近一次 `deliveredAt`（:4921-4927，注释解释多年生日重复投递）。
  前端**不要**再去重。
- **`content` 为空的行被服务端过滤掉**（:4948 `.filter(item => item.content)`）。
- `withdrawn === true` → **前端从收件列表隐藏**（`warmth-panels.js:190` `delivered.filter(item => !item.withdrawn)`），
  但**举报横幅仍保留**（横幅只按 `reported && !reportAcknowledged` 过滤，`warmth-birthday.js:362`）。
  注释：「管理员受理举报并撤下的祝福，从收件列表消失（举报进展在顶部横幅里保留）」（`warmth-panels.js:189`）。
- `source` 闭集 → 中文标签映射 `DELIVERED_SOURCE_LABELS`（`warmth-panels.js:17`）：
  `指定 → '有同学指定送给你'`、`一对一匹配 → '随机匹配送给你'`、`仓库抽取 → '来自祝福仓库'`；未命中 → `'—'`（:177）或 `''`（:204）。
- `writtenLabel` 是**粗粒度时间**（「年月日 + 早/下/晚」），服务端**故意不下发精确时间戳**（:4913-4914 注释）。
  在详情弹窗里作为 `origin` 传入（`warmth-panels.js:174`）。**不要**试图还原精确时间。
- `reportStatus` 字面量：`'已处理'` / `'已驳回'` / `'待处理'` / `''`。两套映射：
  - 横幅：`reportStatusLabel` → `已受理 / 未予受理 / 处理中`；`reportStatusTone` → `success / neutral / warning`（`warmth-birthday.js:330-335`）
  - 收件行：`deliveredStatus()` → `已送达`（未举报）/ `已举报 · 已受理` / `已举报 · 已驳回` / `已举报 · 处理中`（`warmth-panels.js:48-53`）
- 失败 → `lettersError = true`（:250）。

### 2.7 `POST /api/public/warmth/interest`（加入登记）

**服务端有两套实现，由 `birthdayRollout.enabled` 决定**：
`server.js:4729` `if (!birthdayRollout.enabled && url.pathname.startsWith('/api/public/warmth/')) { … }`
包住 legacy 版（:4730-4781），块尾 **:4783** 返回
`503 { ok:false, code:'birthday_disabled', message:'生日祝福升级尚未启用。' }`。
enabled 时走 :5122 的另一套。**前端两个分支的 payload 不同**，必须分别实现。

#### 2.7.1 birthday 分支 payload（`warmth-birthday.js:149-157`）

```
{ program: 'birthday',
  campus: string,              // 必选，闭集 ['鼓楼','仙林','苏州','浦口']
  birthdayMonthDay: 'MM-DD',   // `${monthField.value}-${dayField.value}`，均 zero-pad 2 位
  birthdayCalendar: 'solar' | 'lunar',
  consent: true }
```

**§12 Q2 裁定：birthday payload 省略 `nickname` 键，不渲染昵称输入框。**
原生缺陷取证：birthday 分支的 body（:88-96）**不包含 `nicknameField`**
（它只在 :57 创建、只在非 birthday 分支 :99 使用），但 payload :152 仍读
`nicknameField.control.value.trim()` → **恒为 `''`**；校验 :125 的昵称必填检查被 `!isBirthday` 短路。
服务端取证 `server.js:5141-5146`：birthday 分支只读 `birthdayMonthDay`/`birthdayCalendar`/`campus`，
**从不读 `body.nickname`**（:5135 初始化 `''`，只有 morning 分支 :5148 赋值）
→ 「发空串」与「不发」服务端完全等价，删字段是安全的死代码清理，不是行为变更。

#### 2.7.2 legacy / morning payload

- legacy（`warmth-legacy.js:129-138`）：
  `{ program, frequency: 'weekly'|'once', nickname, email, campus, birthdayMonthDay, note, consent: true }`
  `birthdayMonthDay` 是**自由文本** `maxlength: 5`，正则 `/^\d{2}-\d{2}$/`（:112），非 birthday 时为 `''`。
- birthday 页的 morning 分支（`warmth-birthday.js:158-166`）：同 legacy 但**无 `birthdayMonthDay`**。
  **然而 `openJoinDrawer` 在 `program.id === 'morning'` 时直接 `navigate('/morning'); return;`（:49-52）**
  → **这条 morning payload 路径在 birthday 页不可达**（死代码）。见 §11 Q5。

#### 2.7.3 服务端校验（legacy 版，`server.js:4730-4781`）

`requirePortalWrite`（:4731）→ `enforcePublicLimit(req, 'warmth', 5)`（:4733，**5 次限流**）→
`program ∈ ['birthday','morning']` 否则 **400**「暂不支持该温暖连接项目。」（:4736）→
`frequency ∈ ['once','weekly']` 否则 **400**「请选择有效的接收频率。」（:4738）→
`nickname` `requiredText(…, 40)`（:4739）→ `email` `assertPublicEmail(requiredText(…,160))`（:4740）→
`consent !== true` → **400**「必须确认自愿参加、可随时退出与人工审核规则。」（:4741）→
同 email+program 且 `status !== '已退出'` 已存在 → **409**「该邮箱已经登记过这个项目，无需重复提交。」（:4743-4745）。

成功 **201**：`{ ok:true, interest: { id, program, frequency, status }, message: '已记录你的参加意愿。平台不会自动发送内容，所有内容都会先经人工审核。' }`（:4776-4780）。
`id` 由 `eventIdentifier('WARM')` 生成（:4747），`status` 初值 **`'待人工确认'`**（:4754）。

**注意 birthday 分支的 payload 没有 `frequency`/`email`**，而 legacy 服务端**强制要求**二者
（:4737-4740）→ birthday 分支必然打到 :5122 的 enabled 版处理器。实现时不要拿 legacy 校验去套 birthday payload。

#### 2.7.4 前端错误处置（两个分支一致）

`warmth-birthday.js:199-206` / `warmth-legacy.js:156-163`：
1. `redirectIfAuthError(error)` → 若 `error.isAuth` 则 `redirect(loginHref())` 并 **return**（`auth-gate.js:86-90`）；
2. `error instanceof ApiError && (error.isConflict || error.status === 400 || error.isRateLimited)`
   → `notify.warning('未能完成登记', error.message)`，**抽屉保持打开、表单内容保留**；
3. 其余 → `reportError(error, '未能完成登记')`。

### 2.8 `POST /api/public/warmth/reports/{id}/acknowledge`

- 客户端：`core/api.js:753`，`body: {}`，`id` 经 `encodeURIComponent`。
- 服务端：`server.js:5013-5033`。`requirePortalWrite`（:5015）→
  找不到 → **404**「举报记录不存在」（:5020）→
  `row['举报人标识'] !== actorRef` → **403**「只有举报人本人可以确认处理结果。」（:5021）→
  `status` 不是 `REPORT_STATUS_HANDLED`/`REPORT_STATUS_DISMISSED` → **409**「举报还在处理中，暂时不能确认。」（:5023-5025）。
- **幂等**：`acknowledgedAt` 已存在则**跳过写入与审计**，仍返回 200（:5026-5031）。
- 成功 200：`{ ok:true, report: { id, status, acknowledgedAt }, message: '已确认，这条举报不再置顶显示。' }`（:5032）。
- 前端：`runWithLoading(node, …)` → `notify.success('已确认', '这条举报不再置顶显示，记录仍保留在「我收到的生日祝福」里。')`
  → `await refresh()`；失败 `reportError(error, '确认失败')`（`warmth-birthday.js:348-357`）。
  **前端不预检 409**——「确认」按钮只在 `reportConcluded(item) && item.reportId` 时渲染（:398），
  即客户端已按 `已处理`/`已驳回` 门控（:344-346）。

### 2.9 本页**不调用**的相邻端点（避免误加）

`publicApi.warmthBlessing`（POST `/blessings`，`core/api.js:748`）、`sentWarmthBlessings`（:751）、
`reportWarmthBlessing`（:752）、`resubmitWarmthBlessing`（:754）、`deleteWarmthBlessing`（:755）、
`withdrawWarmthInterest`（:756）、`updateWarmthInterest`（:757）
**都由共享抽屉/弹窗模块调用**（`blessing-drawer.js` / `blessing-letter.js` / `blessing-actions.js`），
本页只是**打开**它们。它们的契约属于共享层，见 §4.4 与 §11 Q6。
`/api/community/overview` 见 §0（预热依赖错配，本页不调用）。

## 3. 模块清单（渲染顺序）

> **Owner 红线：任何区块都不因数据或媒体缺失而隐藏。** 缺媒体 → 渲染占位块；
> 缺数据 → 渲染该区块自己的空态/错误态。下文标注 `hidden` 的地方是**原生已有的**
> 条件渲染（不是新增的隐藏），必须逐条按原条件复刻，且**不得扩大**隐藏范围。

### 3.0 三套渲染的顶层结构

| 渲染 | 根 | 结构 |
| --- | --- | --- |
| **loading**（`warmth.js:34-36`） | `div.view.plaza-page.community-view` | `div.plaza-frame > hero` + `div.community-page > (programs, sr-only status)` |
| **birthday**（`warmth-birthday.js:431-438`） | 同上 | `div.plaza-frame > hero` + `div.community-page > (cards, reportBanner, blessingEntry, blessingPanels, footer.community-care)` |
| **legacy**（`warmth-legacy.js:218-244`） | 同上 | **`div.plaza-frame.community-page`（两个类在同一个 div 上！）** `> (hero, cards, section.stack-4, notice)` |

**legacy 的 `plaza-frame` 与 `community-page` 合并**是真实差异，不是笔误：
`.community-page` 的 `width: calc(100% - clamp(40px,10vw,144px)); max-width:1440px; padding:48px 0 64px`
（`public/styles/warmth.css:42`）在 legacy 里**作用到 frame 本身**，birthday 里只作用到 frame 下方的内容列。
迁移后容器语义由 `.shell-container` 接管（NOTES §11.4），**不要复刻这两套宽度**，
但要在验收里确认 legacy 与 birthday 的**视觉留白差异**被有意收敛还是保留（§11 Q7）。

三套都调 `attachPageArt(node)`：loading 在 `warmth.js:37`，birthday 由调度层在
`warmth.js:56` 对结果补挂（`warmthPage` 自身**不**调），legacy 同样由 :56 补挂。

### 3.1 区块 A — framed 主视觉（三套共有，**必须复用 `PlazaHero`**）

- 组件：`web/components/portal/plaza-hero.tsx` 的 `PlazaHero`（NOTES §11.1）。
  **禁止自建 hero chrome，禁止改用 `HomeBanner`。**
- props 映射（原生 `plazaHero({...})` → React）：

| 原生入参 | 值（birthday / loading，`warmth-birthday.js:424-430`、`warmth.js:11-17`） | React prop |
| --- | --- | --- |
| `label` | `'NJU RED CROSS · 内建广场'` | `eyebrow` |
| `ariaLabel` | `'内建广场精选'` | `ariaLabel` |
| `slides` | `COMMUNITY_SLIDES` | `slides` |
| `copy.title` | `'把温暖，留在彼此的日常'` | `title` |
| `copy.motto` | `'生日 · 问候 · 同伴'` | `motto` |
| `copy.description` | `'生日里的一封信，日常里的一声问候。\n在这里，让善意有来有往。'` | `description` |
| `actions` | 一个 primary 按钮「我的温暖连接」`href:'/me?view=warmth'`、`iconName:'inbox'` | `actions`（ReactNode） |

- **legacy 的 hero 文案不同**（`warmth-legacy.js:224-230`）：
  `title:'把温暖留给身边的同伴'`（**无逗号**）、
  `description:'生日时收到一句祝福，忙碌的一周里互道早安。\n按自己的节奏，参与同伴的日常。'`。
  `label`/`ariaLabel`/`motto`/`actions` 与 birthday 相同。**必须按分支切换文案**，不要统一。
- slides 单源：`import { COMMUNITY_SLIDES } from '@njuredcross/shared/plaza-slides'`
  （subpath-only，NOTES §4；`packages/shared/src/plaza-slides.js:9-15` 转发
  `public/app/portal/plaza-slides.js`）。**3 张**（`plaza-slides.js:32-36`）：
  1. `/assets/plaza/community-1.webp` — alt「南京大学红十字会 1991–2026 纪念蛋糕，叶片上写着成员的名字」
  2. `/assets/plaza/community-2.webp` — alt「2026 年“博爱青春”暑期夏令营成员围着蛋糕摆姿势合影」
  3. `/assets/plaza/community-3.webp` — alt「学生分会会员大会暨特色体验活动现场，嘉宾与成员在“传承红十字精神，共启新学年华章”横幅后合影」
  **community slides 没有 `position` 字段**（只有 `EVENTS_SLIDES` 有，`plaza-slides.js:16-21`）→ 裁切焦点走默认。
- **caption 是纯文本，无链接**（NOTES §11.1 表）。alt 逐字来自上表。
- **加载态**：`PlazaHero` 自带 `placeholderTitle`（默认 `'校园里的每一份善意'`，`plaza-hero.tsx:60`）
  与 `missing` 提示；**不要**为 community 覆写 `placeholderTitle`，除非有裁定。
- **错误态**：组件注释明写「A failed or slow load leaves the current photograph on screen and
  adds a visible notice, so the frame never blanks」（`plaza-hero.tsx:16-18`）→ **缺图不隐藏 hero**。
- **空态**：`slides` 为空数组时组件用 `[{ alt: '' }]` 兜底（`plaza-hero.tsx:66`）→ 渲染占位块。
- 定时器 `AUTOPLAY_MS = 6500`、`READY_BUDGET_MS = 4000`（`plaza-hero.tsx:26-27`）。
  **单张时控件不隐藏**（NOTES §11.1，与 `HomeBanner` 相反）；本页恒 3 张。
- 键盘：原生 `ArrowLeft`/`ArrowRight` 换片并 `clearInterval`（`plaza-hero.js:168-173`），
  `focusin` 停自动播放、`focusout` 且 `relatedTarget` 不在节点内才恢复（:166-167）。React 端已实现，勿改。

### 3.2 区块 B — program 卡网格（`.community-programs`）

**birthday 版 4 张**（`warmth-birthday.js:279-316`），顺序固定：

#### B1 生日祝福卡（`article.community-program.community-program--birthday#warmth-write-entry`）

| 子块 | 内容（逐字） | 证据 |
| --- | --- | --- |
| `__top` | span `'一封祝福 · 一份惦念'` + `icon('sparkle','ico')` | :290 |
| `__art` | `div.community-art.community-art--birthday[aria-hidden=true]` > `span.community-art__paper` + `span.community-art__seal` | :291-292 |
| `__copy` | `h2 '生日祝福'`；`p '把心意写进信里，\n为同学的生日添一份温暖。'`；`p.__description '自愿加入，写下祝福。经审核后，由平台转达这份心意。'` | :293-296 |
| `__participation` | `span.__status` = 状态文本；`div.__actions` = **仅 1 个按钮**（birthday 无次按钮，:300-301） | :297-310 |
| `__privacy` | `details > summary '参与方式与隐私说明'` + `p summary` + `p '会用到的信息：…'` + `ul > li × never` | :311-315 |

**状态文本决策树**（:283-284，顺序即优先级）：
1. `!authenticated` → `'登录后参与'`
2. `stateLoading` → `'正在读取参与状态…'`
3. `failed`（= `stateError`）→ `'参与状态暂未读取'`
4. 否则 → `myBirthday?.status || '尚未加入'`

**主按钮标签决策树**（:286-288）：
1. `failed` → `'重新读取状态'`
2. `joined`（`myBirthday.status === '已确认'`）→ `canWrite ? '写生日祝福' : '查看我的祝福'`
   （`canWrite = joined && !lettersError`，:285）
3. `myBirthday` 非 null（已登记但未确认）→ `'查看参与状态'`
4. 否则 → `'加入生日祝福'`

按钮 `variant:'primary'`、`iconAfter:'arrowRight'`、`disabled: stateLoading`，
且 `stateLoading` 时**标签也被替换**为 `'正在读取参与状态…'`（:303）。
**注意**：冻结契约要求 Button 异步 busy 用 `aria-disabled` 而非 `disabled`（NOTES §3）；
这里的 `disabled` 是**数据加载门控**，不是异步 onClick busy，两者不同（§11 Q8）。

**`__privacy` 文案单源 `PROGRAMS[0]`**（:30-37）：
- `summary`：`'生日祝福计划让同学在站内写下祝福、经人工审核后由平台转达。投稿通过审核后入库，生日当天由平台启用的投递任务送达。'`
- `collects`（3 项，`'；'` 连接）：`'生日历法、月和日（不需要年份）'`、`'校区'`、`'联系邮箱（来自账号，只读）'`
- `never`（3 个 li）：`'不读取成员表中的已有生日'`、`'不收集手机号、微信或 QQ'`、`'不把你的邮箱交给投稿人'`

**空态**：未加入时状态 `'尚未加入'` + 按钮 `'加入生日祝福'`——**卡片本身照常渲染**，不隐藏。
**错误态**：`stateError` → 状态 `'参与状态暂未读取'` + 按钮变 `'重新读取状态'`（点击 `void refresh()`，:304）。
**卡片不消失、不换成 ErrorState 面板**。
**加载态**：`stateLoading` → 状态与按钮都是 `'正在读取参与状态…'`，按钮 disabled。

#### B2 早安晚安卡（`article.community-program.community-program--morning`，**无 id**）

- `__top`：`'一声问候 · 一路同行'` + `icon('handshake','ico')`（:290）
- `__art`：`community-art--morning`（:291-292）
- `__copy`：`h2 '早安晚安'`；`p '从一句早安开始，\n找到校园里与你同频的人。'`；
  `p.__description '介绍自己，分享兴趣。名片审核通过后，可以认识同学并发起好友邀约。'`（:294-296）
- `__actions`：**2 个按钮**（:300-310）
  1. `button({label:'进入同行广场', href:'/morning/plaza', variant:'secondary', iconAfter:'arrowRight'})`（:302）
     ——**恒定渲染，不受登录/加载/错误影响**
  2. 主按钮 `variant:'secondary'`（**不是 primary**，与 birthday 卡不同，:303）、`iconAfter:'arrowRight'`
- 状态文本（:283-284）：未登录 `'登录后参与'` / 加载 `'正在读取参与状态…'` /
  `morningError` → `'参与状态暂未读取'` / 否则 `morningState?.card?.status || '还没有同行名片'`
- 主按钮标签（:288）：`failed → '重新读取状态'`；`card.status === '已发布' → '管理我的名片'`；
  `card` 非 null → `'查看我的名片'`；否则 `'创建同行名片'`
- 主按钮 onClick（:304-305）：`failed → void refresh()`；否则 **无条件 `navigate('/morning')`**
  ——**morning 卡不检查登录**（与 birthday 卡 :306 的 `isSignedIn()` 检查不同）。
- `__privacy` 单源 `PROGRAMS[1]`（:38-45）：
  `summary '用一张同行名片介绍自己。审核通过后，可以按兴趣认识同学并发起私密好友邀约。'`；
  `collects`：`'昵称、校区、兴趣标签和简介用于名片展示'`、`'真实姓名、学号和性别用于审核核验'`；
  `never`：`'不向其他成员公开真实姓名和账号资料'`、`'联系方式不会展示在名片页，只有你在邮件中主动提供时对方才可见'`
- **错误态独立**：`morningError` 只影响本卡，birthday 卡不受影响（:282）。

#### B3 南小红UNO 卡（`article.community-program.community-program--uno#uno-entry`）

`public/app/portal/uno-card.js:65-87`，**与能力开关无关，三套渲染都有**。

- `__top`：`'一副手绘 · 一场小聚'` + `icon('sparkle','ico')`（:69）
- `__art`：`community-art--uno[aria-hidden]` > paper + seal（:70-71）
- `__copy`：`h2 '南小红UNO'`；`p '休息时来一局。\n支持人机练习与联机房间，+2/+4 可叠加、+4 还能质疑。'`；
  `p.__description '原创牌面，非官方、非商业的内部娱乐功能；联机房间数据仅在内存，服务器重启即清空。'`（:73-75）
- `__status`：**恒定 `'无需登录即可游玩'`**（:77）
- `__actions`：`button({label:'去玩一局', href:'/games/uno', variant:'primary', iconAfter:'arrowRight'})`（:79）
- `__privacy`：`summary '玩法说明'`；`p '标准 108 张牌；变色与加四随时可出，+2/+4 被罚时可继续叠加，+4 仅当手里没有当前色牌才能出且可被下家质疑。'`；
  `ul` 3 项：`'非官方、非商业的内部娱乐'`、`'联机由服务端判定，看不到他人手牌'`、`'房间数据仅在内存，重启清空'`（:80-83）
- **无空态/错误态/加载态**——纯静态。
- **节点缓存**：`cachedCard` 模块级单例（:38、:67、:85），注释明写「在业务卡刷新时复用同一个 DOM 节点，
  避免『先两张、后突然冒出第三张』的闪烁与动画重播」（:6-7）。
  → React 端必须保证 UNO 卡**跨 loading→birthday 切换不重挂**（稳定 key / 提升到不随分支重建的层级）。
- **样式自注入**：`ensureUnoEntryStyles()` 动态插 `<link rel=stylesheet href=/styles/uno-entry.css>`（:14-22）。
  **迁移后禁止运行时注入**（NOTES §11.3 对字体同理，缺陷 D15）→ 改为页内静态 import（§6、§9）。
- **预热**：`watchUnoIntent()` 在 `pointerenter`/`focusin`/`touchstart` 一次性触发 `prefetchUno()`，
  并在 `requestIdleCallback({timeout:1200})`（无则 `setTimeout 0`）空闲预热（:53-63）。
  预热 9 个原生模块 + `/styles/uno.css`（:24-36）。
  **`/games/uno` 未迁移** → 这些是**原生壳的模块**，Next 侧不能 `modulepreload` 它们当作自己的 chunk；
  处置见 §11 Q9。

#### B4 气候哨兵卡（`article.community-program.community-program--climate#climate-entry`）

`public/app/portal/climate-card.js:19-37`。**birthday 与 legacy 都有，loading 骨架没有**（`warmth.js:18-33`）。

- `__top`：`'24 角色 · 共创桌游'` + `icon('sparkle','ico')`（:22）
- `__art`：`community-art--climate[aria-hidden]` > **`img src=LOGO alt=''`**（:23-24），
  `LOGO` 来自 `public/app/games/climate/data.js`（:7）。**这是唯一带真实 `<img>` 的 program 卡装饰**。
  → 缺图时**渲染占位块，不隐藏卡片**（Owner 红线）；`alt=''` 是有意的装饰性空 alt，保留。
- `__copy`：`h2 '气候哨兵 · 韧性社区'`；
  `p '气候变化与人道行动主题的身份推理桌游。核实线索、守住韧性、找出灾谣首领。'`（**无 `\n`**）；
  `p.__description '协调员魔典工具，支持 5–13 人；24 名玩家共创角色与 8 张天气卡。非官方、非商业的内部娱乐功能。'`（:26-28）
- `__status`：恒定 `'无需登录即可使用'`（:30）
- `__actions`：`button({label:'查看魔典', href:'/games/climate', variant:'primary', iconAfter:'arrowRight'})`（:32）
- `__privacy`：`summary '玩法说明'`；`p '社区与灾谣两阵营，白天提名表决、夜晚秘密行动。韧性初始 3、上限 4，归零则灾谣获胜；首领离队且无人接任则社区获胜。'`；
  `ul` 3 项：`'由协调员掌握真实身份并执行流程'`、`'角色与科普内容须经相关工作者审核后正式宣传'`、`'规则以完整规则书与策划案为准'`（:33-36）
- 样式自注入 `/styles/climate-entry.css`（:9-17），**注意这里用的是裸路径，不经 `assetUrl()`**（与 UNO 的 :19 不同）。
- **无节点缓存**（每次 `buildClimateCard()` 造新节点）→ 与 UNO 不同，refresh 时会重挂。

#### B 网格的加载态（loading 骨架，`warmth.js:18-33`）

`.community-programs.community-programs--loading`，**只有 3 张**：birthday、morning、UNO（真实节点）。

- 两张骨架 `article` 带 **`aria-hidden="true"`**（:23）——**整个骨架卡对 AT 不可见**，
  由外层 `span.sr-only[role=status] '正在加载参与计划'`（:36）播报。
- 骨架保留**真实文案**：`__top`、`__copy` 的 h2/p/description 都是真文本（:24-26），
  只有 `__participation` 与 `__privacy` 用 `.community-loading-line` 占位条：
  - `--status`（76×13px）、`--button`（132×46px，radius 9px）、`--privacy`（110×13px，margin 4px 0）
    （`public/styles/warmth.css:116-119`）
  - **morning 骨架有 2 条 button 占位，birthday 只有 1 条**（`warmth.js:28` 的 `card.id === 'morning'` 分支）
  - `.community-programs--loading .community-program__actions { min-height:46px }`（`warmth.css:120`）
- 占位条颜色 `color-mix(in srgb, currentColor 13%, transparent)`（`warmth.css:116`）→ **跟随卡片前景色**，
  morning 卡是深底浅字，所以占位条自动变浅。不要用固定灰。
- **UNO 卡在骨架期就是真实可点的**（:33 注释：「show it with the first paint and reuse the same node …
  so it never flashes in a moment later」）。

### 3.3 区块 C — 举报受理置顶横幅（`#community-report-banner`）

`buildReportBanner()`（`warmth-birthday.js:360-406`）。**仅 birthday 分支存在**；legacy 无此区块。

- **隐藏条件（原生既有，必须逐字复刻）**：
  `!sessionState.authenticated` → `h('div',{hidden:true})`（:361）；
  `reported.length === 0` → 同样 hidden div（:363）。
  `reported = deliveredBlessings.filter(item => item.reported && !item.reportAcknowledged)`（:362）。
- 容器：`section.panel.warmth-report-banner[data-tone=overallTone]`（:369）
- `overallTone`（:364-366）：`accepted = 已处理条数`，`pending = (!reportStatus || reportStatus === '待处理') 条数`；
  `accepted ? 'success' : pending ? 'warning' : 'neutral'`
- 背景由 `data-tone` 驱动（`public/styles/warmth.css:2-4`）：
  默认 `var(--warning-soft)`；`success` → `var(--success-soft)`；`neutral` → `var(--surface-raised)`
- 结构：`div.panel__body.stack-3` >
  1. `div.row-3.row-wrap`：`statusIndicator('我的举报受理状态',{tone:overallTone})` + `span.spacer` + `badge(`${reported.length} 条`,{tone:'accent'})`（:374-379）
  2. `div.stack-2`：每条一个 `div.warmth-report-banner__row`（:383-401）
  3. `div.row-3.row-wrap`：`button '查看我收到的祝福'`（secondary/sm/iconAfter arrowRight，onClick `openReceivedPanel`）（:403）
- **每行两个元素**：
  - `button.warmth-report-banner__item[type=button]`，`aria-label` = `` `查看被举报祝福详情（${reportStatusLabel(item)}）` ``（:386-397）
    内含：`statusIndicator(reportStatusLabel, {tone:reportStatusTone})` +
    `span.t-secondary` = **content 前 36 字符，超长追加 `…`**（:395，`slice(0,36)`）+
    可选 `span.t-caption.t-muted` = `` `· ${item.reportResolution}` ``（:396）
    onClick → `openReceivedBlessingDetail(item,{onChanged:refresh})`（:392）
  - **条件按钮**：仅 `reportConcluded(item) && item.reportId` 时渲染
    `button '确认'`（secondary/sm/iconName check），
    `ariaLabel` = `` `确认已阅这条举报的结果（${reportStatusLabel(item)}）` ``（:398-400）
- **空态**：无未确认举报 → 整个区块 hidden（不是「0 条」空面板）。
- **错误态**：无独立错误态。`deliveredBlessings` 读取失败时 `lettersError=true` 且
  `deliveredBlessings` 保持 `[]`（:232、:250）→ 横幅 hidden。**这是原生行为，不要改成显示错误**（§11 Q10）。
- **加载态**：首次 hydration 前 `deliveredBlessings=[]` → hidden。横幅**突然出现**是原生行为。
- 布局：`.community-page > .warmth-report-banner { margin-top:24px }`（`warmth.css:88`）；
  ≤720px 时 `__row` 变纵向 stretch（`warmth.css:23`）。

### 3.4 区块 D — 私人信箱台（`.community-maildesk`）

`buildBlessingEntry()`（`warmth-birthday.js:319-328`）。**仅 birthday 分支**。

- **隐藏条件**：`myBirthday?.status !== '已确认'` → `h('div',{hidden:true})`（:320）。
  **未登录、未加入、待确认、已退出全部 hidden**。
- 结构：`section.community-maildesk`（2 列 grid，`warmth.css:76`）
  1. `div` > `span.community-eyebrow '只属于你的信笺'` + `h2 '我的生日祝福'`（:323）
  2. **二选一**（:324-326）：
     - `lettersError` → `div.stack-2` > `notice('祝福记录暂未完整读取，请重试后查看。',{tone:'warning'})`
       + `button '重新读取祝福'`（secondary，onClick `refresh`）
     - 正常 → `p` = `` `随机匹配与祝福仓库已占用 ${used} / ${mySubmissionLimit} 条投稿名额。「写给挚友」不占额度。` ``
  3. `details.community-maildesk__rules`（`grid-column: 1/-1`，`warmth.css:80`）>
     `summary '了解祝福投递规则'` + `p PRIVATE_BLESSING_RULE`（:327）
- `PRIVATE_BLESSING_RULE` 逐字（:27）：
  `'生日当天会按已审核的投稿数量匹配祝福；没有有效投稿时，会从祝福库抽取一条。祝福不足时可能无法送达，你可以先为同学写下祝福。'`
- `used` 计算见 §2.5；`mySubmissionLimit` 来自 `stats.limit`，兜底 3。
- **这是「额度」文本，不是 `SummaryMetric`/`Metric` 组件**——原生就是一个 `<p>`。
  若实现者改用 Metric，**必须不做 count-up**（NOTES §3）。建议保持 `<p>`。
- **空态**：`used === 0` 时照常显示 `0 / 3`，**不隐藏**。
- **错误态**：如上，notice + 重试按钮，**区块本体仍在**。
- **加载态**：`stateLoading` 期间 `myBirthday` 为 null → hidden；hydration 后出现。

### 3.5 区块 E — 两个可折叠祝福面板（`.community-mailboxes`）

`buildBlessingPanels()`（`warmth-birthday.js:409-417`）+ `warmth-panels.js`。**仅 birthday 分支**。

- **隐藏条件（三重）**：`!authenticated || myBirthday?.status !== '已确认' || lettersError` → hidden div（:410）。
  **注意 `lettersError` 时整个面板区隐藏**，错误改由区块 D 的 notice 承载。
- 容器 `div.community-mailboxes`（`display:grid; gap:16px`，`warmth.css:82`），内含两个
  `section.panel.member-anchor.warmth-member-blessings`：

#### E1 「我写的生日祝福」`#community-warmth-blessings`

`buildWrittenBlessingsPanel(myBlessings, {id:'community-warmth-blessings', onChanged:refresh, joined:true})`（:414）

- 标题 `h2.t-h2 '我写的生日祝福'`；描述 `p.t-caption '每条都可就地操作：查看详情、编辑（含删除）或重写。'`（`warmth-panels.js:129-130`）
- `badge(`${count} 条`, {tone: count ? 'accent':'neutral'})`（:82）
- 折叠按钮：`button` ghost/sm/iconName `chevronDown`，标签 `defaultOpen ? '收起':'展开'`，
  `aria-expanded`、`aria-controls=`${id}-body``（:65-67）；`setOpen` 同步更新标签文本（:68-73）
- **`defaultOpen` 未传 → `false` → 首屏收起**（:56、:60 `hidden: !defaultOpen`）
- 行：`queueRow`（`blessingRow`，:34-46），`type:'生日祝福'`，
  `title = item.excerpt || item.content?.slice(0,60) || '生日祝福投稿'`（:138），
  `priority = priorityFor(status)`（:30-33：success→low、error→high、其余 medium），
  `meta = [statusIndicator(status || '未知',{tone:toneFor(status)})]`（:40），
  **`onClick: null`**（:149，行本身不可点），`data:{actions:'true'}`（:156）
- `detail` 由 `' · '` 连接（:140-148）：`内容：${content||excerpt}`、`item.id`、
  `fmt.fullDateTime(submittedAt)`、`delivery`、friend 时 `${friendBirthday} · ${friendDeliveryStatus||'等待审核'}`、
  `审核意见：${reviewNote}` 或 `上一次审核意见：${previousReviewNote}`、
  末尾提示语三选一：`editable → '可直接「编辑」，或「查看」详情'`；
  `rejected → '审核不通过，可点「重写」再写一条'`；否则 `'点「查看」详情'`
- **行内按钮（`div.row-2.row-wrap`，:150-155）**：
  - `'查看'` ghost/sm — **恒有**
  - `'编辑'` primary/sm — 仅 `status ∈ ['待审核','需修改']`
  - `'删除'` **danger**/sm — 仅 `!editable && !rejected`
  - `'重写'` primary/sm/iconName sparkle — 仅 `rejected`
- `toneFor(status)`（:19-29）：含 `'已举报'` → 含 `已处理|已受理` success / 含 `已驳回` neutral / 否则 warning；
  `['已确认','已通过','已签到','已送达']` → success；`['已取消','需修改','已退出','已拒绝']` → error；**默认 warning**
- **空态**（:159-163）：`emptyState({iconName:'inbox', title:'还没有生日祝福投稿',
  description:'加入生日祝福计划后就可以给同学写祝福，审核通过后也会收到一对一的祝福。', actions:[…]})`
  - `joined` → `button '去写祝福'`（primary/sm/sparkle，`openBlessingDrawer({onDone})`）
  - `!joined` → `button '加入生日祝福'`（primary/sm/heart，`goToJoinEntry`）
  - 本页恒传 `joined: myBirthday?.status === '已确认'`，而区块 E 只在已确认时渲染 → **本页恒为「去写祝福」**
- **错误态**：无（`lettersError` 时整个 E 隐藏，见上）
- **加载态**：无骨架；hydration 后一次性出现

#### E2 「我收到的生日祝福」`#community-warmth-delivered`

`buildReceivedBlessingsPanel(deliveredBlessings,{id:'community-warmth-delivered', onChanged:refresh})`（:415）

- 标题 `'我收到的生日祝福'`；描述 `'生日当天由平台送达；举报后这里会显示处理进展。'`（`warmth-panels.js:193-194`）
- **`visible = delivered.filter(item => !item.withdrawn)`**（:190），`count = visible.length`
- 行：`type:'收到的祝福'`，`title = item.content`（**全文，不截断**，:199），
  `status = deliveredStatus(item)`（:48-53），
  `detail` `' · '` 连接：`来自：${nickname}`、`写信人校区：${senderCampus}`、`DELIVERED_SOURCE_LABELS[source]`、
  `fmt.fullDateTime(deliveredAt)`、`reported ? '查看举报进展' : '点击查看详情'`（:201-207）
- **`onClick` 有值**（:208）→ 整行可点，打开 `openReceivedBlessingDetail`；
  `ariaLabel` = `` `查看来自 ${item.nickname || '一位同学'} 的生日祝福` ``（:209）
- **无行内 action 按钮**（与 E1 不同）
- **空态**（:211-212）：`emptyState` inbox / `'还没有收到生日祝福'` /
  `'生日当天，写给你的祝福会送达到这里，可以随时点开慢慢读。'`，**无 action**
- 面板暴露 `panel.setOpen`（:88）供区块 C 的「查看我收到的祝福」调用

#### E 的共享布局约束（`public/styles/warmth.css`）

- `.warmth-member-blessings .panel__head { flex-wrap:wrap; gap:var(--s3) }`（:20）
- `.panel__head > .section-head__text { flex:1 1 260px; min-width:0 }`（:33）
- `.panel__head > .btn { flex:0 0 auto; white-space:nowrap }`（:34）
- **`.panel__head > .spacer { display:none }`**（:35）——原生 `collapsiblePanel` 渲染了 spacer（`warmth-panels.js:81`）但 CSS 压掉
- ≤720px：`.section-head__text { flex-basis:100% }`（:37）、`.queue__row { flex-wrap:wrap }`（:24）、
  `[data-actions=true] .queue__action { margin-left:0; flex-wrap:wrap }`（:25）
- **`[data-actions="true"] .queue__action { opacity:1; transform:none }`**（:13）
  ——覆盖共享 queue 的「hover 才显操作」默认，**本页操作按钮常驻可见**。这是无障碍要求，必须保留。

### 3.6 区块 F — 关怀条（`footer.community-care`）

`warmth-birthday.js:435-438`。**仅 birthday 分支**（legacy 用 notice 替代，见 §3.7）。

- `footer.community-care` > `icon('heart','ico')` + `div` + `button`
- `h2 '按自己的节奏，靠近彼此'`
- `p '参与是自愿的，你可以在会员中心调整或退出。收到不恰当的生日祝福，可在信件详情中举报；其他参与问题可向管理员反馈。'`
- `button({label:'前往会员中心', href:'/me?view=warmth', variant:'ghost', iconAfter:'arrowRight'})`
- 布局：`display:flex; gap:20px; border-top:1px solid var(--border); margin-top:40px; padding-top:26px`（`warmth.css:83`）；
  `> .ico { color:var(--accent); flex-shrink:0 }`（:84）；`p { max-width:70em }`（:87）
- **恒渲染，无空/错/加载态**。≤720px 变 `align-items:flex-start; flex-wrap:wrap`，`> div { flex-basis:80% }`（:104-105）

### 3.7 legacy 分支独有的区块（`warmth-legacy.js`）

**legacy 不是 birthday 的空态**，它有自己的完整版面：

#### L1 program 卡（**完全不同的 DOM**）

`div.programs.community-programs`（:170，**多一个 `programs` 类**）> 2 个 `div.program`（:173，**不是 `article.community-program`**）：
- `span.program__icon` > `icon(iconName,'ico ico--lg')`（:175）
- `div.program__body`：
  - `div.row-3.row-wrap` > `h2.t-h3 program.name` + `badge('自愿加入',{tone:'success',iconName:'check'})`（:179）
  - `p.t-secondary program.summary`（:180）
  - `details.program-details` > `summary`(span `'参与信息说明'` + `icon('chevronDown','ico ico--sm')`)
    + `div.warmth__facts > div.stack-2 > p.t-label '会用到的信息' + ul.bullets > li`(icon check ico--sm + span)（:181-192）
- `button({label:`加入${program.name}`, variant:'primary', iconAfter:'arrowRight', iconMotion:'nudge'})`（:195-210）
- **无状态文本、无 `__participation`、无 `__art`、无 id**
- `PROGRAMS` 文案与 birthday **不同**（:20-37）：
  - birthday：name `'生日祝福'`，summary `'在你的生日当天收到来自红会同学的手写祝福。祝福由其他同学投稿、经人工审核后转达，对你匿名、对管理员可追溯。'`，
    collects 4 项 `['显示昵称','生日的月和日（不需要年份）','联系邮箱','希望接收的频率']`，never 3 项（同 birthday 页）
  - morning：name **`'早安晚安 · 同行计划'`**（birthday 页是 `'早安晚安'`），
    summary `'以 7 天为一期的轻量同伴陪伴。系统按校区、时段与兴趣给出推荐，由管理员人工确认批次，问候统一由平台转达。'`，
    collects `['显示昵称','校区与可联系时段','兴趣标签（可选）','联系邮箱']`，
    never `['首版不交换微信、QQ 或手机号','不使用不可解释的自动匹配','不会在你退出后继续发送']`
- **legacy 卡不读任何会话状态**：`isSignedIn()` 只在**点击时**检查（:203），
  未登录 → `notify.info('加入前请先登录','登录后这条登记会归属到你的账号，随时可以查看和退出。')` + `navigate(loginHref())`（:204-206）
- 同样追加 `buildUnoCard()` + `buildClimateCard()`（:213-214）→ **legacy 也是 4 张卡**

#### L2 「怎样开始参与」timeline

`section.stack-4`（:232-241）> `div.section-head > div.section-head__text` >
`h2.t-h2 '怎样开始参与'` + `p.t-caption '选择计划，完成登记，在会员中心查看你的参与记录。'`
+ `timeline([...])` 3 步：
1. `{title:'选择喜欢的计划', description:'生日祝福或早安晚安，按自己的节奏参与。', state:'done', iconName:'heart'}`
2. `{title:'填写参与信息', description:'留下昵称、联系邮箱与希望接收的频率。', state:'active', iconName:'user'}`
3. `{title:'期待同伴的问候', description:'在邮件里接收祝福，随时在会员中心调整参与状态。', iconName:'mail'}`（**无 state**）

#### L3 警告 notice

`notice('如果你在参与过程中感到不适，或收到任何不恰当的内容，请立刻联系管理员举报。举报会暂停相关发送并进入人工处置流程。',{tone:'warning',title:'遇到问题怎么办'})`（:242）

**legacy 没有**：举报横幅、私人信箱台、祝福面板、关怀条。

> **Owner 第四轮反馈刻意分歧（2026-12-12，覆盖 L2/L3 与 legacy 封面）**：
> 原生 parity 契约在此被 Owner 明确改写，不再以 native warmth-legacy.js 为准。
> - L2 guide 重写为「说明广场作用 + 各模块如何参加」：新增 lead
>   `LEGACY_GUIDE_LEAD`，三步改为 `生日祝福·写下一封信 / 早安晚安·结一段同行 /
>   桌游小聚·打开即玩`（`LEGACY_STEPS`），字号放大（step-title 用 plaza-serif 18px、
>   step-desc fs-secondary/1.85）。原 `p.t-caption` 副标题移除。
> - L3 警告 notice 移除，替换为平静的支持行 `LEGACY_SUPPORT`（左 accent 边 + 纸 tint）。
>   与全站「去防御性/解释性文案」一致（首登框、反馈抽屉 notice 同轮移除）。
> - legacy 瓷砖与两张游戏卡新增纸质封面带 `.program__cover`（纯 CSS 插画居中：
>   信封/日出/牌扇/气候徽章），不再是要素芯片或浮动角饰；封面插画为居中子元素，
>   避免整带旋转压到标题。文案常量见 community-copy.ts。

> **Owner 第五轮反馈刻意分歧（2026-12-12，参与流程条全站统一）**：
> 四个广场（outreach/events/community/materials）底部的「参与流程」条统一为同一个
> 共享组件 `web/components/portal/plaza-flow.tsx`（`PlazaFlow`），样式集中在
> `plaza.css` 的 `.plaza-flow*` 块；原生 `service-flow` / `events-guide` /
> `community-guide` 三套各异 chrome 不再 parity。
> - 视觉：纸纹渐变带 + 编号纸封节点（plaza-serif）+ 虚线连接轨；桌面横排
>   （`data-steps` 控制 2/3/4 列），≤900px 转垂直时间线。文案仍各广场自有，仅 chrome 共享。
> - community：guide 从 legacy 分支内（`LegacySections`，已删除）**提升到 plaza 级**，
>   `community-view.tsx` 以 `{!loading ? <PlazaFlow …/> : null}` 渲染，birthday 与
>   legacy 两分支都显示；lead/support 沿用第四轮 `LEGACY_GUIDE_LEAD` / `LEGACY_SUPPORT`。
> - materials：原本**缺失**该条，本轮补上（`FLOW_STEPS` 四步：选择物资/提交申请/审核登记/归还核销）。
> - outreach 丢弃「编号进标题 + 图标徽章」quirk；events 四步文案逐字保留。
> - 三处死 CSS（outreach.css `.service-flow*`、events.css `.events-guide*`、
>   community.css `.community-guide__lead/step-title/step-desc/support`）已删除。
> - 修复：≤900 垂直规则需 `.plaza-flow[data-steps] .plaza-flow__steps` 提升 specificity，
>   否则被桌面 `[data-steps='3']` 列覆盖压住（outreach/community 三步曾不转垂直）。

### 3.8 装饰层 `page-art`（三套共有）

`attachPageArt(root)`（`public/app/portal/page-art.js:14-29`）：
匹配 `['.community-view', '.plaza-hero', 'letter']`（:9）→ 在 `.plaza-hero` 上设
`data-art-scene="letter"`（:19）并 **prepend** `div.page-art[aria-hidden=true]`（:21-26），内含：
`span.page-art__plane` + **5 个 `svg.page-art__ornament.page-art__ornament--{theme}`**
（theme ∈ `dawn,sail,garden,iris,amber`，`viewBox="0 0 320 220"`、`focusable="false"`，
每个含 `use href="/assets/page-art/{theme}.svg#art"`）+ `span.page-art__axis`。
**幂等**：`host.querySelector('.page-art')` 已存在则跳过（:18）。
注释：「Static, local artwork follows the section bounds, never the viewport or pointer」（:3）。
→ **已被 §12 Q25 推翻：React 端不渲染 `.page-art`、不设 `data-art-scene`。**
依据 `public/styles/events-plaza.css:65` `.events-hero > .page-art{display:none}`（无条件），
社区 hero 是 `.plaza-hero.events-hero`，所以这层装饰在原生**本来就不可见**，
`atmosphere.css:36-38` 的 letter 规则是死规则。与 outreach/materials 的既有裁定一致。
**保留内层 `.community-page` 类名**（`atmosphere.css:7` 的纸面背景以它为键）。
以下原文仅存档，说明原生 DOM 形状；`/assets/page-art/*.svg` 属 `/assets/*`，永不迁移。

## 4. 交互清单

### 4.1 出站链接逐条判定（strangler）

**实现时 `MIGRATED_ROUTES = new Set(['/'])`**（实读 `web/lib/navigation.ts:39`）——
**只有首页已迁移**。因此下表**全部**目标当前都未迁移，必须是整页 `<a href>`。
`isMigrated(href)` 只看 path，query/hash 不参与判定（`navigation.ts:42-45`）。

| # | 触发元素 | href | 当前迁移? | 实现方式 |
| --- | --- | --- | --- | --- |
| 1 | hero action「我的温暖连接」 | `/me?view=warmth` | **否** | `ButtonLink`（内部 `isMigrated` → `<a>`） |
| 2 | 关怀条「前往会员中心」 | `/me?view=warmth` | **否** | `ButtonLink` ghost |
| 3 | 加入成功回执「去会员中心」 | `/me?focus=member-warmth-enrollments` | **否** | `ButtonLink` secondary；**先 `drawer.close()` 再跳**（`warmth-birthday.js:193`） |
| 4 | birthday 主按钮（已登记未确认） | `/me?focus=member-warmth-enrollments` | **否** | 原生是 `navigate()`（:308）→ React 用 `leaveTo()` 或 `<a>`；**不要 `router.push`** |
| 5 | birthday 主按钮（已确认但 `lettersError`） | `/me?focus=member-warmth-blessings` | **否** | 同上（:307） |
| 6 | morning 卡「进入同行广场」 | `/morning/plaza` | **否** | `ButtonLink` secondary |
| 7 | morning 卡主按钮 | `/morning` | **否** | 原生 `navigate('/morning')`（:305）→ `leaveTo()` / `<a>` |
| 8 | `openJoinDrawer` morning 分支 | `/morning` | **否** | `warmth-birthday.js:50`（死代码，§11 Q5） |
| 9 | UNO 卡「去玩一局」 | `/games/uno` | **否** | `ButtonLink` primary |
| 10 | 气候卡「查看魔典」 | `/games/climate` | **否** | `ButtonLink` primary |
| 11 | legacy 卡未登录点击 | `/login?next=…` | **否** | `notify.info` 后 `navigate(loginHref())`（`warmth-legacy.js:204-206`） |
| 12 | birthday 主按钮未登录 | `/login?next=…` | **否** | `warmth-birthday.js:306`，**无 notify**（与 legacy 不同） |
| 13 | 写请求 401 | `/login?next=…` | **否** | `redirectIfAuthError` → `redirect(loginHref())`（`auth-gate.js:86-90`） |
| 14 | `goToJoinEntry()` 非本页时 | `/warmth` | **否** | `warmth-panels.js:123` |
| 15 | `goToJoinEntry()` 在本页时 | **无跳转** | — | 同页滚动到 `#warmth-write-entry`（:119-121） |

**`/warmth` 与 `/community` 都必须存在于 Next 侧**（两条独立 route，或一条 route + 一条
`redirect()`/rewrite 别名）。**注意 `MIGRATED_ROUTES` 由主代理维护**（NOTES §9），
页面 Agent 不得自行添加；验收通过后交回主代理登记**两个 path**。

### 4.2 同页交互（不产生导航）

| 元素 | 行为 | overlay 选型 | 守卫 / 草稿 | 反馈 | 键盘 / 焦点 |
| --- | --- | --- | --- | --- | --- |
| birthday 主按钮 `failed` 态 | `void refresh()`（:304） | 无 | 序列守卫 | 成功→状态文本更新；失败→仍 `failed` | 保持焦点在按钮 |
| morning 主按钮 `failed` 态 | `void refresh()`（:304） | 无 | 同上 | 同上 | 同上 |
| 「重新读取祝福」（区块 D） | `refresh`（:325） | 无 | 同上 | 成功→notice 消失、额度文本出现；失败→notice 保留 | 焦点留在按钮 |
| 「确认」（举报横幅，:399） | `acknowledgeReport` → POST #7 → `notify.success` → `await refresh()` | 无 | `runWithLoading(node,…)` → **Button 异步自动 busy，用 `aria-disabled`** | 成功 toast `'已确认'`；失败 `reportError(error,'确认失败')` | 行消失后**焦点必须落到横幅内下一个可聚焦元素或「查看我收到的祝福」**，不得掉 `<body>` |
| 举报横幅行按钮（:386-397） | `openReceivedBlessingDetail(item,{onChanged:refresh})` | **Modal**（见 §4.4） | 无写操作 | — | 关闭后焦点还给该行按钮 |
| 「查看我收到的祝福」（:403） | `openReceivedPanel()`：`setOpen(true)` + `scrollIntoView` | 无 | — | 面板展开并滚动 | **reduced-motion 用 `'instant'`**（:341）；展开后焦点应移到面板折叠按钮（原生未做，§11 Q11） |
| E1/E2 折叠按钮（`warmth-panels.js:65-73`） | `setOpen(body.hidden)` | 无 | — | 标签 `展开`↔`收起`，`aria-expanded` 同步 | `aria-controls` 指向 `${id}-body`；**必须保留** |
| E1「查看」（:151） | `openWrittenBlessingPreview(item)` | **Modal**（纯预览，:96-114） | 无 | — | 关闭还焦点 |
| E1「编辑」（:152） | `openBlessingDrawer({blessing:item,onDone:onChanged})` | **Drawer**（创建/编辑） | **需 `protectDrawerDraft`** | 见 §4.3 | — |
| E1「删除」（:153） | `deleteWrittenBlessing(item,{onChanged})` | **Modal**（不可逆确认） | `confirmAction → Promise<boolean>` | 见 §4.4 | 取消 resolve `false`，**绝不 throw** |
| E1「重写」（:154） | `openBlessingDrawer({onDone:onChanged})`（**不带 blessing**） | **Drawer** | 同上 | 同上 | — |
| E1 空态「去写祝福」（:162） | `openBlessingDrawer({onDone})` | **Drawer** | 同上 | 同上 | — |
| E2 行点击（:208） | `openReceivedBlessingDetail` | **Modal** | 无 | — | 行是 `queueRow` 的可点行，需 `role`/`tabindex` 与 Enter/Space |
| `details.__privacy` / `details.__rules` | 原生 `<details>` 开合 | 无 | — | — | `summary` 天然可聚焦；focus ring 3px（`plaza.css:45-50` 覆盖 `summary`） |
| hero 左右箭头 / 暂停 / 计数 | `PlazaHero` 内部 | 无 | — | — | `ArrowLeft`/`ArrowRight` 换片（`plaza-hero.js:168-173`） |

**没有 `DataTable`**：两个祝福面板是 `queueRow` 列表（`warmth-panels.js:35-45`），
不是可排序网格。**不要**把它们实现成 `DataTable`——原生无排序、无 `aria-sort`、无列头。
若实现者认为需要网格，必须先交回主代理裁定（§11 Q12）。

**没有 `Menu`（对象操作菜单）**：E1 的操作是**行内并列按钮**（`div.row-2.row-wrap`，:150），
不是 dropdown。保持行内按钮，不要改成 `showMenu`。

### 4.3 加入抽屉（birthday 分支，`warmth-birthday.js:48-208`）

- **overlay**：`openDrawer`（:106）→ React `Drawer`。`width: 500`（:110），
  `eyebrow:'温暖连接'`、`title:`加入${program.name}``、`description:'自愿加入 · 人工审核 · 随时退出'`（:107-109）
- **窄屏**：按冻结契约同类流程走 `Sheet`（NOTES §3）。原生 `warmth.css:31` 已有
  `:is(.drawer,.sheet):has(.blessing-delivery-hint) .drawer__foot{flex-wrap:wrap}` 的响应式先例。
- **body 顺序（birthday，:88-96）**：
  1. `notice('学号与联系邮箱直接来自你的账号，不能在这里修改。生日只需要「月」和「日」，不会收集出生年份。',{tone:'info',title:'这次会用到的信息'})`
  2. `definitionList([['学号', user.studentId || '—'],['联系邮箱', user.email || '—']])`
     ——`user = getSessionState().user || {}`（:54），**只读展示，不可编辑**
  3. `calendarField`：`label:'生日历法'`、`name:'birthdayCalendar'`、options `BIRTHDAY_CALENDAR_OPTIONS`、`value:'solar'`、`hint:BIRTHDAY_CALENDAR_HINT`（:61）
  4. `div.formgrid` > `monthField`（`label:'生日（月）'`、required、options `MONTH_OPTIONS`、`value:'01'`）
     + `dayField`（`label:'生日（日）'`、required、options `dayOptions('01')`、`value:'01'`）（:62-63、:93）
  5. `campusField`：`label:'校区'`、required、options `[{value:'',label:'请选择校区'}, …CAMPUS_OPTIONS]`（:59）
  6. `consent` checkbox（:80-84）
- **`bindBirthdayMonthDay(monthControl, dayControl, calendarControl)`**（:64 → `warmth-options.js:53-73`）：
  月/历法变化时**重建日选项**并 `dayControl.value = String(Math.min(Number(previous)||1, options.length)).padStart(2,'0')`（:68）
  ——**尽量保留原选择，超出则夹到该月最后一天**。阳历 2 月 **29 天**（`BIRTHDAY_DAYS_IN_MONTH[1] = 29`，:17），
  阴历恒 **30 天**（:42）。`calendarControl` 存在时**立即 sync 一次**（:72）。
- **选项单源**（`warmth-options.js`，**必须走 shared 转发或逐字复刻，不要在 TSX 重写**）：
  - `BIRTHDAY_CAMPUS_OPTIONS = ['鼓楼','仙林','苏州','浦口']`（:8）——**4 项，含浦口**；
    legacy 抽屉的 placeholder 原生只写 `'鼓楼 / 仙林 / 苏州'`（`warmth-legacy.js:44`），**文案与闭集不一致**；
    **§12 Q13 裁定：React 侧补成 `'鼓楼 / 仙林 / 苏州 / 浦口'`**（morning 校区仍是自由文本，不改校验）
  - `BIRTHDAY_MONTH_OPTIONS`：12 项，`value` 为 `'01'..'12'`，`label` 为 `'1 月'..'12 月'`（:13-16）
  - `birthdayMonthOptions(calendar, traditional=true)`：阴历且 traditional 时 label 换
    `['正月','二月','三月','四月','五月','六月','七月','八月','九月','十月','冬月','腊月']`（:18、:27-31）
  - `birthdayDayOptions(month, calendar, traditional)`：阴历 traditional 时用
    `初一..初十 / 十一..十九 / 二十 / 廿一..廿九 / 三十`（:20-26、:41-47）
  - `BIRTHDAY_CALENDAR_OPTIONS = [{value:'solar',label:'阳历（公历）'},{value:'lunar',label:'阴历（农历）'}]`（:32）
  - `BIRTHDAY_CALENDAR_HINT`（:33，逐字）：`'阴历生日按每年对应的农历日期投递；闰月出生按普通同月，三十遇到小月按二十九。当前日期数据覆盖至 2030 年底。'`
  - `birthdayLabel(item, traditional=true)`（:34-40）：阴历且 `/^\d{2}-\d{2}$/` 且月 1-12、日 1-30 →
    `阴历 ${LUNAR_MONTH_NAMES[m-1]}${lunarDayName(d)}`；否则 `${阴历|阳历} ${birthdayMonthDay || '—'}`
- **`traditional` 参数**：`warmth-birthday.js` 调用 `birthdayLabel(payloadBody)`（:174）**不传 traditional** → 默认 `true`。
  本页**没有**「传统农历名」开关（`/me` 侧可能有，属交叉引用）。
- **footer（:112-117）**：`p.t-caption.t-faint '生日资料之后可以再次提交更新'` + `span.spacer` +
  `button '取消'`(ghost, `drawer.close()`) + `submitButton`
- **submitButton**：`label:'确认加入'`、`variant:'primary'`、`iconName:'check'`（:86）；
  `runWithLoading(submitButton, …)`（:169）→ React **Button 异步 onClick 自动 busy（`aria-disabled`）**
- **校验顺序（:120-147）**：先清错 → birthday 分支只校验 `campusField.control.value` 非空
  （`'请选择校区'`）→ `invalid` 则 `shake(invalid)` + `invalid.control.focus()` + return →
  再查 `consent.control.checked`，未勾则 `shake(consent)` +
  `notify.warning('需要你的明确同意','这个项目必须自愿加入，请先勾选同意说明。')` + return
  **（注意：consent 失败只 shake + toast，不设 field error、不 focus）**
- **成功（:184-198）**：`drawer.setBody(receipt({title:'已加入生日祝福计划', rows:[登记编号/项目/生日/校区/当前状态]}),
  div.row-3.row-wrap > copyableCode(payload.interest.id,{label:'复制登记编号'}),
  notice(PRIVATE_BLESSING_RULE,{tone:'info',title:'怎么收到私人祝福'}))`；
  `drawer.setFooter(button '去写生日祝福'(primary/sparkle, **先 close 再 `openBlessingDrawer({onDone})`**),
  button '去会员中心'(secondary/user, href `/me?focus=member-warmth-enrollments`, onClick close), span.spacer,
  button '完成'(**ghost**))`；
  `notify.success('已加入生日祝福计划', payload.message, {duration:7000})`；`onDone?.()` → `refresh`
- **失败**：见 §2.7.4。**抽屉保持打开、已填内容保留**。
- **草稿守卫（原生缺失，迁移必须补）**：实读 `warmth-birthday.js` / `warmth-legacy.js` /
  `blessing-drawer.js` / `blessing-letter.js` / `blessing-actions.js`，
  **`beforeClose` / `setCloseGuard` / `protectDrawerDraft` 零命中**（原生 `ui/overlay.js:52,62,98,119` 支持但未被使用）。
  冻结契约（NOTES §3）要求创建/编辑抽屉有草稿守卫 → **必须加 `protectDrawerDraft(drawer,{readFields,isBusy})`**：
  提交中禁止关闭；放弃确认后**重新检查 busy**；写成功调 `markSaved()`；
  成功回执后点「去写生日祝福」/「去会员中心」属**故意离开**，调 `release()`。
  `beforeClose` 必须 resolve **恰好 `true`** 才关闭，抛错保持打开，关闭幂等防重入。
  **这是有意的契约升级，不是 parity 复刻**——验收要单独测（§10）。
- **焦点**：命令式打开的 Drawer 没有 `Dialog.Trigger`，必须由 overlay host 记录挂载时
  `document.activeElement` 并在关闭时还原（NOTES §3 焦点与 modality 行）；host 自设 `aria-modal`。
  嵌套场景：加入成功 → 「去写生日祝福」→ 祝福抽屉里点「删除」→ `confirmAction` 取消
  → **焦点必须回到祝福抽屉的删除按钮，不是 `<body>`**。

### 4.4 共享祝福 overlay（本页只负责打开，契约属共享层）

| 入口 | 模块 | overlay | 关键语义 |
| --- | --- | --- | --- |
| `openBlessingDrawer({blessing?, onDone})` | `public/app/portal/blessing-drawer.js:97-127` | **Drawer** width 520 | `eyebrow:'生日祝福'`；title `editing ? '修改生日祝福':'给同学写一句祝福'`；提交 `editing ? resubmitWarmthBlessing(id,body) : warmthBlessing(body)`（:172）；内容 **≤200 字**（:136）；`delivery ∈ random/repository/friend`；仓库每人限一条（:149-154）；consent 失败设 `aria-invalid` + `role=alert` 错误段 + focus + shake（:155-161，**比加入抽屉更完整**）；编辑态且 `status !== '已拒绝'` 时 footer 有 danger「删除」（:113-122） |
| `openWrittenBlessingPreview(item)` | `warmth-panels.js:96-114` | **Modal** width 680 | 纯预览，**无编辑/删除**（注释 :95）；body = `renderBlessingLetter(...)` + `definitionList`；friend 时追加 5 行（挚友昵称/生日/邮箱/计划投递日期/邮件投递）；`reviewNote` 优先于 `previousReviewNote`（:109）；footer 只有关闭 |
| `openReceivedBlessingDetail(item,{onChanged})` | `warmth-panels.js:168-186` → `blessing-letter.js:52-68` | **Modal** width 680 | `seal:'已送达'`、`origin:item.writtenLabel`、`rows:[['来源',DELIVERED_SOURCE_LABELS[source]||'—'],['送达时间',fmt.fullDateTime(deliveredAt)]]`、`reportable:true`；已举报 → footer 是 `badge('已举报',{tone:'neutral',iconName:'shield'})`，否则 `button '举报'`(ghost/sm/alert)，**点击先 `modal.close()` 再 `onReport()`**（`blessing-letter.js:56`） |
| `openBlessingReportDialog({submissionId,onDone})` | `blessing-letter.js:71-95` | **Modal** width 480 | `reasonField` multiline rows 4 **maxlength 500** required；空理由 → `setError('请填写举报理由')` + shake + focus；`runWithLoading` → `reportWarmthBlessing(submissionId,{reason})`；成功 `notify.success('举报已提交','管理员会核实并处理。')` + close + `onDone()`；400/409 → `setError(error.message)` + shake（**不 toast**）；其余 `reportError(error,'举报失败')` |
| `deleteWrittenBlessing(item,{onChanged})` | `blessing-actions.js:11-30` | **`confirmAction`** | `title:'删除这条生日祝福？'`；description 按 `status === '已通过'` 二选一（**不可逆文案**）；`confirmLabel:'确认删除'`、`tone:'danger'`；`ok === false` → return false（**不 throw**）；成功 `notify.success('已删除','这条生日祝福已删除。')` + `onChanged()` + return true；失败 `reportError(error,'删除失败')` + return false |

**`renderBlessingLetter`**（`blessing-letter.js:26-40`）：`div.warmth-letter` >
可选 `span.warmth-letter__seal` + `p.blessing-preview__content`(content) +
`p.warmth-letter__signature` > 3 个 span：`来自：${nickname||'匿名'}`、
`TA的校区：${campus ? `${campus}校区` : '—'}`、`这份心意来自 ${origin || letterOriginTime(submittedAt)}`。
`letterOriginTime`（:16-24）用 `Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',…})`，
时段划分 `hour>=5&&<12 → 早上`、`>=12&&<18 → 下午`、否则 `晚上`。**本页详情走 `origin=writtenLabel`，不走这个函数**。

**举报状态 notice**（`blessing-letter.js:42-50`）：`已处理` → success`举报已受理：${resolution||'管理员已核实并处理你的举报。'}`；
`已驳回` → neutral`举报未予受理：${resolution||'管理员核实后未予受理。'}`；
其余 → warning`'举报已提交，管理员正在处理，处理结果会在这里显示。'`；title 恒 `'举报状态'`。

**这些共享模块在 Next 侧的归属未定**（`web/components/portal/` 目前只有 `plaza-hero.tsx`）。
本页**不得**把它们复制进 `web/app/(portal)/community/**` 造成双份实现（§9、§11 Q6）。

### 4.5 `useAsyncRegion` 映射

原生调度层（`warmth.js:42-68`）与 birthday 页的 `refresh()`（:258-276）**已经是**序列守卫语义：

| 冻结契约要求 | 原生对应 | 迁移做法 |
| --- | --- | --- |
| 序列守卫丢弃乱序响应 | `warmth.js:43,47,54,60,63` 的 `sequence`；`warmth-birthday.js:221,259,261` 的 `refreshToken` | 用 `useAsyncRegion`，**不要自己写 token** |
| 骨架只在首次成功前 | `loadingPage()` 只在首次渲染，`region.replaceChildren` 后不再回骨架（:58） | 同 |
| 刷新失败保留数据 + 下方追加可 retry 错误 | `warmth.js:59-61`：`region.append(div.region__refresh-error > errorState({title:'参与计划暂时无法加载', error, onRetry:load}))`，**骨架/已有内容不移除**；下次 load 先 `region.querySelector('.region__refresh-error')?.remove()`（:49） | 同 |
| 无数据或 401/403 必须清空 | **原生不符**：`birthdayAvailable()` catch → false → 渲染 legacy（**不是清空**）；`loadState` 用 `allSettled`，401 只置 `stateError`/`morningError`，**不清空已有数据** | **冲突点，见 §11 Q14**。不要静默改语义 |
| `aria-busy` | `region` 初始 `'true'`（:45），load 开始置 true（:48），`finally` 里仅当 `!disposed && current===sequence` 才 `removeAttribute`（:63） | 由 `AsyncRegion` 承载 |

**两个不同的错误面**：
1. **能力探测/模块加载失败** → `.region__refresh-error` + `errorState`，标题逐字 `'参与计划暂时无法加载'`，`onRetry: load`（`warmth.js:61`）。
   `ErrorState` 读 `isOffline/isAuth/isForbidden/isRateLimited/status`（NOTES §3）。
2. **业务 hydration 失败** → **不用 ErrorState**，用卡片状态文本 `'参与状态暂未读取'` + 按钮 `'重新读取状态'`（:283-286）、
   信箱台 notice + `'重新读取祝福'`（:325）。**不要把这些换成 ErrorState 面板**。

**`dispose`**：`warmth.js:67` 置 `disposed=true`、`sequence++`、`loading.dispose()`、`child?.dispose?.()`；
`warmth-birthday.js:441` 置 `disposed=true`、`refreshToken++`。
React 端由 effect cleanup + `useAsyncRegion` 承担；**`PlazaHero` 的定时器必须被清理**
（原生 `hero.dispose` → `clearInterval`/`clearTimeout`/移除 `visibilitychange`/`prefetched.clear()`，`plaza-hero.js:182-188`）。
**legacy 的 `warmthPage` 返回 `{title,node}`，没有 `dispose`**（`warmth-legacy.js:246`）——
但它内嵌的 `plazaHero(...)` 的 dispose **被丢弃了**（:224-230 只取 `.node`）→ **原生定时器泄漏**（§11 Q15）。

## 5. 会话门控

### 5.1 路由层：**无门控**

`main.js:162`（`/community`）与 `:169`（`/warmth`）**都没有 `guard`**。
对比 `/me`（`main.js:177` `guard: requirePortalSession`）与 `/reimbursements`（:163）。
→ **未登录用户可以完整浏览本页**，不会被路由重定向到 `/login`。
这与 `auth-gate.js:5-8` 的注释一致：「Reading stays open … Writing does not」。

### 5.2 会话读取语义

`getSessionState()`（`public/app/core/api.js:68-69`）返回
`{ user, csrfToken, expiresAt, authenticated: Boolean(state.user) }`。
**`authenticated` 就是 `Boolean(user)`**，没有独立标志。

`warmth-birthday.js:212` 在 `warmthPage()` **入口一次性快照** `const sessionState = getSessionState()`，
之后**全部判定都用这个快照**（:226、:236、:283、:361、:410、:440），**不重新读取**。
唯一例外是点击时的 `isSignedIn()`（:306），它**实时**读 `getSessionState().authenticated`（`auth-gate.js:16-18`）。

**迁移含义（重要）**：React 端若用 `useSession()` 订阅实时会话，行为会与原生**不同**：
原生在页面停留期间登录状态变化**不会**重渲染本页（快照已固定），只有点击主按钮时才用实时值。
建议：用实时会话 + `onSessionChange` 触发 `refresh()`，**这是有意的改进**，但必须记录（§11 Q16）。
壳层已有 `onSessionChange(() => {renderAuth(); void refreshProfileReminder();})`（`public/app/portal/shell.js:151`），
它**不重渲染 outlet**，所以原生页面确实不会因登录而刷新。

### 5.3 未登录 vs 已登录可见性矩阵（birthday 分支）

| 区块 | 未登录 | 已登录未加入 | 已登录 `待人工确认`/其他非 `已确认` | 已登录 `已确认` |
| --- | --- | --- | --- | --- |
| A hero | ✅ | ✅ | ✅ | ✅ |
| B1 birthday 卡 | ✅ 状态`登录后参与`，按钮`加入生日祝福` | ✅ 状态`尚未加入` | ✅ 状态=`myBirthday.status`，按钮`查看参与状态` | ✅ 按钮`写生日祝福`/`查看我的祝福` |
| B2 morning 卡 | ✅ 状态`登录后参与`，主按钮仍`创建同行名片` | ✅ | ✅ | ✅ |
| B3 UNO / B4 气候 | ✅ 恒定 | ✅ | ✅ | ✅ |
| C 举报横幅 | **hidden**（:361） | **hidden**（无 delivered） | **hidden** | 有未确认举报才显示 |
| D 信箱台 | **hidden**（:320） | **hidden** | **hidden** | ✅ |
| E 两个面板 | **hidden**（:410） | **hidden** | **hidden** | ✅（`lettersError` 时 hidden） |
| F 关怀条 | ✅ 恒渲染 | ✅ | ✅ | ✅ |

**未登录时首屏只有 1 个网络请求**（capabilities）。
`stateLoading = sessionState.authenticated`（:226）→ **未登录时 `stateLoading` 恒 false**，
所以未登录用户**永远看不到「正在读取参与状态…」**，直接是 `登录后参与`。
`if (sessionState.authenticated) void refresh()`（:440）→ 未登录**不调 refresh**。

### 5.4 重定向到 `/login?next=…` 的**全部**触发点

`loginHref()`（`auth-gate.js:29-31`）= `` `/login?next=${encodeURIComponent(location.pathname + location.search)}` ``。
**`next` 含 pathname + search，不含 hash**。在 `/community` 上就是 `/login?next=%2Fcommunity`；
在 `/warmth` 上是 `/login?next=%2Fwarmth`。**别名必须保留在 next 里**，不要规范化成 `/community`。

| 触发 | 位置 | 前置反馈 |
| --- | --- | --- |
| birthday 主按钮点击且 `!isSignedIn()` | `warmth-birthday.js:306` | **无 notify**，直接 `navigate(loginHref())` |
| legacy 卡按钮点击且 `!isSignedIn()` | `warmth-legacy.js:203-207` | `notify.info('加入前请先登录','登录后这条登记会归属到你的账号，随时可以查看和退出。')` |
| 加入提交返回 401（`error.isAuth`） | `warmth-birthday.js:200`、`warmth-legacy.js:157` → `auth-gate.js:86-90` | `redirect(loginHref())`，**抽屉直接丢弃** |
| 祝福提交返回 401 | `blessing-drawer.js:190` | 同上 |

**morning 卡主按钮不检查登录**（`warmth-birthday.js:305` 无条件 `navigate('/morning')`）——
门控由 `/morning` 自己承担（sibling 范围）。**不要在本页给它加登录检查**。

**`redirectIfAuthError` 只处理 `isAuth`**（`auth-gate.js:87`），**不处理 403**。
403 落到 `reportError(error, …)`。`ErrorState` 需能区分 `isForbidden`（NOTES §3）。

### 5.5 会话门控的写请求

`requirePortalWrite`（服务端）用于 #6/#7 与所有祝福写操作 → **需要 CSRF**。
`lib/api.ts` 的 `request<T>()` 已处理 CSRF/401/403（NOTES §5），页面不要自己加头。
`requirePortalSession`（只读）用于 #2/#3/#4/#5。

## 6. 视觉与字体

### 6.1 必须复用的共享面（**不要重declare**）

| 共享文件 | 提供什么 | 本页怎么用 |
| --- | --- | --- |
| `web/components/shell/shell.css:21-35` | `.shell-container`：`max-width: calc(var(--content-max) + 2*var(--content-gutter))`，`padding-inline: var(--content-gutter)`；≥1700 用 `--content-max-wide`；≤768 用 compact | **页面根用它**。`--content-max:1360px`、`--content-max-wide:1600px`、`--content-gutter:40px`、`--content-gutter-compact:16px`（`web/app/styles/tokens.css:276-279`）。**禁止**再写 `max-width` / `padding-inline` / 负 margin |
| `web/app/styles/plaza.css:23-38` | `:is(.plaza-surface,.events-page,.outreach-page,.community-view,.materials-page)` 的纸面调色板：`--plaza-paper:#fcf9f5`、`--plaza-red:#b50b30`、`--plaza-deep:#920825`、`--plaza-ink:#10243b`、`--plaza-muted:#657082`、`--plaza-line:#eee6df`、`--plaza-sans:var(--font-brand-sans)`、`--plaza-serif:var(--font-brand-serif)`、`--accent:var(--plaza-red)`、`--accent-soft:#fbedeb`、`overflow-x:clip` | **根类名保留 `community-view`**（已被覆盖，无需新增 `.plaza-surface`） |
| `web/app/styles/plaza.css:45-50` | 统一 focus ring：`3px solid var(--plaza-red)` / `outline-offset:4px`，选择器含 `button, a, summary, [role=tabpanel]` | **不要**复刻 `warmth.css:7` 的 `2px solid var(--accent)` / offset 2px，也不要复刻 `warmth.css:66` 的 `2px solid currentColor` / offset 4px。**全部收敛到 3px**（NOTES §11.5） |
| `web/app/styles/plaza.css:54+` | `.events-hero--framed` 几何：`grid-template-columns: minmax(0,35%) minmax(0,65%)`、`grid-template-rows: clamp(360px,34vw,520px) 50px` | 由 `PlazaHero` 自带，**页面不碰** |
| `web/app/styles/themes.css:116-142` | `--hero-ink`、`--art-accent`、`--canvas-raised`、`--canvas-muted`、`--art-paper: color-mix(in srgb, var(--canvas-base) 70%, var(--canvas-raised))` | program 卡用（见 §6.3） |
| `web/app/styles/tokens.css:216-217` | `--font-brand-serif: 'Events Serif', var(--font-role-editorial)`；`--font-brand-sans: 'NJU Heading', var(--font-role-ui)` | 经 `plaza.css` 的 `--plaza-serif/sans` 间接使用 |
| `web/components/shell/icons.tsx` | `shellIcon(name)` | 本页用到：`heart`、`sparkle`、`handshake`、`inbox`、`arrowRight`、`chevronDown`、`check`、`user`、`mail`、`alert`、`shield`、`chevronLeft`/`chevronRight`（hero）。**未知名回退 `info`**（NOTES §11.2） |

### 6.2 字体（NOTES §11.3，**已裁定，不要偏离**）

- 授权字体由 `web/app/globals.css` 静态 `@import '../../public/styles/events-fonts.css'` 提供，
  **页面不要注入 `<link>`，也不要复制字体文件**。
- **四个广场统一** NJU Heading / Events Serif。原生 `public/styles/events-plaza.css:184` 把
  `.community-view` 的 `--plaza-sans/--plaza-serif` 改回**已装字体** role 栈
  （`html[data-events-typography] :is(.outreach-page,.community-view,…) {--plaza-sans:var(--font-role-ui);--plaza-serif:var(--font-role-editorial)}`）
  → **迁移后这条 divergence 被有意消除**，community 与 events 同声。
- 原生 `events-plaza.css:185` 规定 `.community-view` 的
  `h1..h6, .t-display, .t-h1/.t-h2/.t-h3/.t-title, .plaza-hero h1, .plaza-intro .t-h1` 用 `var(--plaza-serif)`、
  `letter-spacing:0`、`text-wrap:balance`；
  `:186` 规定 `small, figcaption, .t-caption, .field__hint, .field__error, .help-text, .plaza-hero__eyebrow` 用 `var(--font-role-annotation)`；
  `:187` 规定 `.metric__value, .stat__value, .plaza-stat__value` 用 `var(--font-role-numeric)` + `font-variant-numeric:tabular-nums`。
  **这些 role 映射必须保留**（它们不是「授权字体 divergence」的一部分）。
- **`--font-display-editorial`**（`web/app/styles/tokens.css:209` = `var(--font-role-editorial)`）
  被 `warmth.css:45`（`.community-heading h1`）与 `:111`（`.plaza-intro .t-h1`）使用——
  **但这两个选择器在本路由是死 CSS**（见 §6.5）。

### 6.3 program 卡的配色（**主题相关，与纸面不同**）

`public/styles/warmth.css:50-51`：
- `.community-program`：`color: var(--hero-ink)`、`background: var(--art-paper)`、`border:1px solid var(--border-soft)`、`border-radius:12px`、`padding:30px 34px 22px`、`overflow:hidden`、`position:relative`、`display:flex; flex-direction:column`、`min-width:0`
- `.community-program--morning`：`color: var(--canvas-raised)`、`background: var(--art-accent)`、`border-color: var(--art-accent)`（**深底浅字，反转**）
- `.community-program--morning .community-program__participation`：`border-color: color-mix(in srgb, var(--canvas-raised) 40%, transparent)`（:58）
- `.community-program--morning .btn--primary`：`background/border-color: var(--canvas-raised)`、`color: var(--art-accent)`；hover → `var(--canvas-muted)`（:62-63）

**关键张力（必须知道）**：`plaza.css:23-38` 的纸面调色板是**不随主题变的**
（注释：「Native defines these tokens once, unthemed … so the paper palette does not follow the five themes」），
但 program 卡用的 `--art-paper/--hero-ink/--art-accent/--canvas-raised` **来自 `themes.css`，随 5 套主题变**。
→ **页面 chrome 恒定纸色，卡片跟随主题**。这不是 bug，不要「统一」掉。
`--accent` 在 `.community-view` 上被 `plaza.css:36` 覆写为 `--plaza-red`，
所以 `.community-care > .ico { color: var(--accent) }`（`warmth.css:84`）是**广场红**，不是主题 accent。

### 6.4 页面专属 CSS（**必须新建 `web/app/styles/community.css`**）

`public/styles/warmth.css` 共 120 行，**分两段**（注释 :1 与 :40-41 明确分界）：

**段 1（:1-38）「Birthday-specific layout only」——共享信件/面板样式，`/me` 也用**：
`.warmth-report-banner*`（:2-9）、`.warmth-letter-panel__intro/__hint`（:10-11）、
`.warmth-letter*`（:12-19）、`.warmth-member-blessings .panel__head`（:20、:33-38）、
`.blessing-preview__content`（:29）、`.drawer:has(.blessing-delivery-hint)`（:30-31）、
≤720px 媒体块（:21-26、:36-38）。
→ **这些属于共享层**（`/me` 的生日页同样使用，交叉引用 `me-birthday.js`）。
**归属未定，见 §11 Q6**；本页**不要**把它们抄进 `community.css` 造成双份。

**段 2（:40-120）「These selectors own this route only」——本页独占，进 `community.css`**：

| 选择器 | 关键值 | 行 |
| --- | --- | --- |
| `.community-page` | `width: calc(100% - clamp(40px,10vw,144px)); max-width:1440px; margin:0 auto; padding:48px 0 64px` | :42 |
| `.community-heading` / `__aside` / `.community-eyebrow` | grid `1.4fr 1fr` gap 48px；eyebrow 13px/600/`.08em` | :43-48 |
| `.community-programs` | `grid-template-columns: 1.12fr 1fr; gap:24px` | :49 |
| `.community-program` 及变体 | 见 §6.3 | :50-68 |
| `.community-art` 及 `--birthday/--morning` | `position:absolute; right:30px; top:74px; width:152px; height:124px; opacity:.55; pointer-events:none`；birthday `rotate(-12deg)` + `clip-path: polygon(0 0,100% 0,50% 62%)` + seal 24px 圆 `#aa4b55`；morning 半圆 120×60 `#dfb780` + seal 30px 圆 `box-shadow: 8px 5px 0 0 #e9e1cf` | :69-75 |
| `.community-maildesk` | `grid 1fr 1fr; gap:16px 40px; padding:36px 0 20px; margin-top:12px`；`__rules { grid-column:1/-1 }` | :76-81 |
| `.community-mailboxes` | `grid; gap:16px` | :82 |
| `.community-care` | 见 §3.6 | :83-87 |
| `.community-page > .warmth-report-banner` | `margin-top:24px` | :88 |
| hover 装饰动效 | `@media (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)` + `html:not([data-motion="reduced"])`：`.community-art { transition: transform 220ms ease-out }`；birthday hover → `rotate(-6deg) translateY(-4px)`；morning hover → `translateY(-4px)` | :89-93 |
| ≤1100px | `.community-art { width:100px; right:20px; opacity:.3 }`；`.community-program { padding:26px 24px 20px }` | :94-97 |
| ≤720px | 见 §7 | :98-108 |
| `.community-loading-line*` | 见 §3.2 B 加载态 | :115-120 |

**死 CSS（本路由零命中，已取证）**：
- `.community-heading` / `.community-heading h1` / `__aside`（`warmth.css:43-48`、:101-102）：
  全仓 `public/**/*.js` grep **零调用方**。
- `.portal .community-page .plaza-intro*`（`warmth.css:109-113`）：`.plaza-intro` 只由
  `public/app/portal/plaza-layout.js:7` 的 `plazaIntro()` 产生，而三个 warmth 模块**都不 import 它**
  （`warmth.js:1-7`、`warmth-birthday.js:7-21`、`warmth-legacy.js:7-18` 只 import `plazaHero`）。
  → **不要迁移这两组规则**，也不要在 React 里造一个 `.community-heading` 或 `.plaza-intro`。
  若认为需要 editorial heading，交回主代理裁定（§11 Q17）。
- `.community-art__paper`（`warmth.js:25`、`warmth-birthday.js:292`、`uno-card.js:71` 都渲染这个 span）
  在 `warmth.css` 里**没有任何规则**——它只是个空占位 span，视觉由 `::before` 与 `__seal` 承担。保留 DOM 即可。

**`.community-page` 的宽度必须删除**：`max-width:1440px` 与 `width: calc(100% - clamp(40px,10vw,144px))`
违反 NOTES §11.4（容器 cap 由 `.shell-container` 独占）。
原生 `.plaza-frame` 自己还有 `max-width:1280px; padding:0 36px 40px`（`events-plaza.css:16`）
与 ≥1200 的 `max-width:none; padding-inline:40px` + 子元素 `max-width:1360px`（:232-244）。
**这三层宽度全部由 `.shell-container` 取代**，页面只保留**纵向** padding（`48px 0 64px`，≤720 时 `padding-top:28px`）。

### 6.5 装饰层与外部资产

- `page-art`（§3.8）：**不渲染**（§12 Q25）。`.page-art` count 0，无 `data-art-scene`；保留 `.community-page` 类名。
  `/assets/*` **永不迁移**，`default-src 'self'` 放行。**不要**改成 inline SVG 复制品。
- UNO 卡装饰：纯 CSS（`clip-path`/`border-radius`），无图片。
- 气候卡装饰：**唯一 `<img>`**，`src=LOGO`（`public/app/games/climate/data.js`），`alt=''`。
  实现时需确认 `LOGO` 的实际 URL 前缀（§11 Q18）；**缺图渲染占位块，不隐藏卡片**。
- **禁止运行时注入 stylesheet**：`uno-card.js:14-22` 与 `climate-card.js:9-17` 的
  `ensureStyles()` 动态 `<link>` 必须改为**静态 import**（NOTES §2 的 nonce CSP + §11.3 的 D15 结构性修法）。
  `/styles/uno-entry.css` 与 `/styles/climate-entry.css` 属原生 `/styles/*`（**永不迁移**）
  → 需要主代理裁定是「静态 `@import` 原生路径」还是「把规则搬进 `community.css`」（§11 Q19）。

## 7. 响应式行为

### 7.1 实际生效的断点（**已实读，与任务书描述有出入**）

任务书说「plaza frame padding changes at ≤760/≤640 and ≥1200/≥1700」。实读结果：

| 断点 | 来源 | 对本页的作用 |
| --- | --- | --- |
| **≥1700px** | `web/components/shell/shell.css:27-29` | `.shell-container` cap 换 `--content-max-wide`（1600+80） |
| **≥1500px** | `public/styles/events-plaza.css:312-318` | **`.community-programs` 变 `repeat(4, minmax(0,1fr))`**（四卡一行）；`.community-art` 78×64 / top 46 / right 16；`.community-program h2` 22px |
| **≥1200px** | `events-plaza.css:232-244` | `.plaza-frame` `max-width:none; padding-inline:40px; gap:22px`；`> :not(.plaza-hero)` `width:100%; max-width:1360px; margin-inline:auto` |
| **≥1200px** | `events-plaza.css:293-311` | **`.community-programs` 变 `repeat(2, minmax(0,1fr))`、gap 16px、`align-items:stretch`**；`.community-program` padding 22px；`__copy` margin `38px 0 20px`；`h2` 25px/margin-bottom 12px；`__copy > p` 16px/1.6；`__description` 13px/1.65/margin-top 14px；`.community-art` 100×82/top 52/right 22/opacity .3；`__participation` padding-top 16px + `flex-wrap:wrap`；`__privacy` margin-top 12px |
| **≥1181px** | `shell.css:187-197` | 完整桌面 `.pnav`；`/me` 链接左分隔线 |
| **≤1180px** | `shell.css:199-211+` | **`.pnav { display:none }`（:211）**，`.pmenu-btn { display:grid }`（:208）；`.phead__inner` height 68px；`.brand-lockup__en` 隐藏 |
| **≤1100px** | `public/styles/warmth.css:94-97` | `.community-art` width 100px / right 20px / opacity .3；`.community-program` padding `26px 24px 20px` |
| **641–900px** | `web/app/styles/plaza.css:385-406` | framed hero 列比 `38%/62%`、行 `340px 50px`；copy padding `24px 20px 108px`；h1 `clamp(24px,3.6vw,28px)`；description 13px |
| **≤960px** | `shell.css:298-311` | **`.mobile-dock` 显示**；`.portal { --mobile-dock-h: calc(66px + env(safe-area-inset-bottom,0px)); padding-bottom: var(--mobile-dock-h) }` |
| **≤860px** | `shell.css:292-294` | `.pfoot__inner` 单列 |
| **≤768px** | `shell.css:30-35` | `.shell-container` gutter 换 **16px**，cap `1360+32` |
| **≤760px** | `public/styles/portal-discovery.css:230-247` | `.plaza-frame` padding `20px 16px 48px`、gap 24px；**`.community-programs` 单列**（:243）；`.program` padding 24px（:244）；`.panel__head/.panel__body` padding 20px（:245） |
| **≤720px** | `warmth.css:21-26、36-38、98-108` | 见 §7.2 |
| **≤640px** | `plaza.css:408-492`；`events-plaza.css:169` | framed hero **单列 4 行**（`auto auto 56px auto`），art `aspect-ratio:3/2` + **`object-fit:contain`**（`plaza.css:439-443`，注释说明这是 Owner 要求修的裁切回归）；caption bar 56px；arrow 40×44；pause min 44×44 |

**⚠ 断点冲突（必须裁定）**：`.community-programs` 的列数在原生有**三条互相覆盖的规则**：
- `warmth.css:49` 基线 `1.12fr 1fr`（**2 列不等宽**）
- `portal-discovery.css:243` ≤760 → `minmax(0,1fr)`（1 列）
- `events-plaza.css:294` ≥1200 → `repeat(2,minmax(0,1fr))`（**2 列等宽**）
- `events-plaza.css:313` ≥1500 → `repeat(4,minmax(0,1fr))`（4 列）

`events-plaza.css:288-292` 的注释解释了为什么是 2 而不是 3：
「exactly four programmes, so three columns always left one card orphaned on a second row;
two columns give a clean 2x2 until the frame is wide enough for all four to stand side by side」。
→ **4 张卡是设计前提**，2×2 与 4×1 都是有意的。**不要实现成 3 列或 auto-fit**。

### 7.2 ≤720px 的本页专属变化（`warmth.css:98-108` + `:21-26` + `:36-38`）

```
.community-page            { padding-top: 28px }
.community-heading,
.community-programs,
.community-maildesk        { grid-template-columns: 1fr; gap: 24px }
.community-heading__aside  { justify-self: start }
.community-heading h1      { font-size: 38px }
.community-program__copy   { margin-top: 42px }
.community-care            { align-items: flex-start; flex-wrap: wrap }
.community-care > div      { flex-basis: 80% }
.community-program__participation { flex-wrap: wrap }
.community-program__actions{ width: 100%; justify-content: flex-start }
.warmth-letter             { padding: var(--s4) }
.warmth-report-banner__row { align-items: stretch; flex-direction: column }
.warmth-member-blessings .queue__row { flex-wrap: wrap }
.warmth-member-blessings .queue__row[data-actions="true"] .queue__action { margin-left: 0; flex-wrap: wrap }
.warmth-member-blessings .panel__head > .section-head__text { flex-basis: 100% }
```

（`.community-heading*` 三条是死 CSS，见 §6.4；其余全部生效。）

### 7.3 四个验收视口的预期

| 视口 | 壳 | hero | program 网格 | 其他 |
| --- | --- | --- | --- | --- |
| **1440×900** | `.pnav` 可见（>1180）；无 dock（>960）；`.shell-container` cap **1440px**（1360+80），gutter 40px → 内容列 **1360px** | framed 双列 `35%/65%`，行 `clamp(360px,34vw,520px)`→**489.6px** + 50px caption bar | **≥1200 且 <1500 → 2×2 等宽**，gap 16px；卡 padding 22px；h2 25px；art 100×82 opacity .3 | 信箱台 2 列；关怀条横向；举报横幅行横向 |
| **768×1024** | `.pnav` **隐藏**（≤1180），汉堡 `.pmenu-btn`；**dock 可见**（≤960），`.portal` padding-bottom **66px + safe-area**；gutter **16px**（≤768），cap 1392px → 内容列 **736px** | **641–900 区间**：列 `38%/62%`，行 `340px 50px`，h1 `clamp(24px,3.6vw,28px)`→**27.6px** | **≤760? 否（768>760）；≥1200? 否** → 落回 `warmth.css:49` 基线 **`1.12fr 1fr` 2 列不等宽**，gap 24px；但 ≤1100 生效 → 卡 padding `26px 24px 20px`、art width 100/right 20/opacity .3 | **⚠ 768px 是原生最尴尬的宽度**：2 列不等宽 + 未触发 ≤720 的堆叠。见 §11 Q20 |
| **390×844** | dock 可见 + 66px 底部留白；gutter 16px → 内容列 **358px** | **≤640 单列 4 行**：copy → art(`3/2`, `object-fit:contain`) → caption bar 56px → copy-footer；h1 **29px**；eyebrow 10px；motto 15px；description 13px；arrow 40×44；pause ≥44×44 | **1 列**（≤760），gap 24px；`__participation` wrap、`__actions` width 100% 左对齐；`__copy` margin-top 42px | 信箱台 1 列；关怀条 wrap、`> div` flex-basis 80%；举报横幅行**纵向 stretch**；面板 head 文本 flex-basis 100%；queue 行 wrap |
| **320×568** | 同 390；内容列 **288px** | 同 390（≤640 规则全生效）；caption `max-width:46%` → **≈132px**，10px 字号，**alt 长文本必须 ellipsis 不溢出** | 1 列；**主按钮 min-height 46px**（`warmth.css:60`）+ `__actions` 100% 宽 → 两个按钮在 288px 内必须 wrap 不溢出 | `community-program` padding 22px（≥1200 不生效，≤1100 生效 → `26px 24px 20px`）→ 内容宽 **288−48=240px**；`h2 clamp(28px,2.4vw,38px)` → **28px**（下限）。**必须实测无横向滚动**（`.community-view` 有 `overflow-x:clip`，`plaza.css:37`，会掩盖溢出 → 验收要查 `scrollWidth`） |

### 7.4 触控与动效降级

- hover 装饰动效三重门控：`@media (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)`
  **且** `html:not([data-motion="reduced"])`（`warmth.css:89-93`）。
  → React 端用 `useReducedMotion()`（`web/lib/motion.ts`）+ CSS 媒体查询，**不要只靠 JS**。
- `plaza.css:378-383`：`prefers-reduced-motion: reduce` 时 hero 交叉淡入 `transition:none; opacity:1`。
- `openReceivedPanel()` 的滚动在 reduced-motion 下用 **`'instant'`**（`warmth-birthday.js:341`）。
  `goToJoinEntry()` 的滚动**恒 `'smooth'`**（`warmth-panels.js:120`）——**原生这里不尊重 reduced-motion**，
  是不一致（§11 Q21）。`globals.css` 已把降级时长压到 1ms（NOTES §6）。
- 触控目标：dock item、hero arrow/pause 在 ≤640 都 ≥44px（`plaza.css:455-472`）；
  program 主按钮 `min-height:46px`（`warmth.css:60`）。

## 8. 遥测

统一入口 `web/lib/telemetry.ts`（实读 126 行）。**phase 是闭合白名单**
（`packages/shared/src/telemetry.js:22-33`：`api navigation session module render paint resource binary upload image`），
`sanitizeClientTiming` 对非法 phase **回落 `'api'`**（:104）——**不要发明字符串**。
outcome 闭集：`success network timeout http incomplete aborted`（:36）。
路由掩码 `telemetryRoute`（`public/app/shared/telemetry-route.js`）的词表**已含**
`community`、`warmth`、`morning`、`birthday`、`capabilities`、`games`、`uno`（:2）→ 两个别名都能正确掩码。

### 8.1 必须打点的位置

| 位置 | API | phase | 说明 |
| --- | --- | --- | --- |
| 能力探测 `birthdayAvailable()` | **直接 `request()`，不包 wrapper** | **api** | `request()` 自己在 finally 上报唯一一条 `api` 记录，带真实 status 与 `network/http/timeout` 分类（`lib/api.ts:206-218`），**即使调用方把异常吞掉也照样记对**。所以 `warmth-rollout.js:8` 的 `catch{return false}` 语义原样保留，外面**不要**包 `timeBrowserPhase`（会重复计数，且因 catch 吞掉 throw 而记成假成功），也**不要**再补一条 `reportTiming`（那是第二条记录）。落地见 `community-data.ts:12-16` |
| 分支模块装载（birthday / legacy） | `timeBrowserPhase(route,'module', …)` | **module** | 原生是 `await import(...)`（`warmth.js:52`）。React 端若用 `next/dynamic` 或条件组件，对应「分支 chunk 到达」 |
| 会话 hydration | `timeBrowserPhase(route,'session', …)` | **session** | 包 `getSessionState()`/`refreshSession()` 的首次就绪 |
| `loadState()` 的 `Promise.allSettled` | 每个请求各自 `request<T>()` 已带 `api` 计时 | **api** | `lib/api.ts` 铸 `clientTrace` + `X-Client-Trace-ID`（NOTES §5）。**不要重复计时同一请求** |
| 首屏骨架 → hydrated 内容替换 | `timeBrowserPhase(route,'render', …)` | **render** | 对应 `region.replaceChildren`（`warmth.js:58`） |
| 首屏可见（hero 首帧 + 4 张卡） | `timeBrowserPhase(route,'paint', …)` | **paint** | 用 `requestAnimationFrame` 双帧或 `PerformanceObserver('paint')` |
| hero 照片字节到达 | `PlazaHero` 内部 `imageReady` / `READY_BUDGET_MS=4000` | **image** | 组件已实现（`plaza-hero.tsx:27`），**页面不要重复打点** |
| 慢资源（chunk / css / font / img） | `observePageResources()` | **resource** | 在页面 effect 里调用并**在 cleanup 里执行返回的 disconnect**（`telemetry.ts:90-121`）。只报 ≥1000ms 的同源 `script/link/css/img/font`（:96-99），route 固定 `'/:asset'`（:104） |
| 加入抽屉提交 / 举报确认 | 由 `request<T>()` 承担 | **api** | 写请求同样自动带 trace |
| 出站整页跳转（`leaveTo`） | `timeBrowserPhase(route,'navigation', …)` | **navigation** | 仅在**点击到 `location.assign`** 之间计时；**不要**把它包在 `await` 里等页面卸载 |

### 8.2 硬约束

- **fire-and-forget**：`reportTiming` 永不 throw、永不 await 网络（`telemetry.ts:41-70`），
  整个函数体在 `try/catch` 里，注释「Telemetry must never alter business results」（:68）。
- **5% 采样亚秒成功**，其余全报；**20 条 / 滚动 60s 预算**（`telemetry.ts:6-7`、`CLIENT_LIMITS`）。
  → 本页一次 hydration 最多 5 个请求 + 若干 phase，**不会超预算**，但**不要**在 `refresh()` 里
  对每个卡片各打一次 render（会挤掉真正有用的记录）。
- **闭合 body 白名单**（`CLIENT_BODY_FIELDS`，`packages/shared/src/telemetry.js:41`）：
  **不外泄 URL / 错误文本 / 账号字段 / 祝福内容 / 昵称 / 邮箱 / 生日**。
  本页处理大量个人数据（生日、邮箱、学号、祝福正文），**尤其不能**把 `item.content`、
  `nickname`、`birthdayMonthDay` 放进任何自定义字段——`sanitizeClientTiming` 会丢掉它们，
  但**不要试图绕过**。
- **SSR 无计时**：`typeof window === 'undefined' && send === defaultSend` 直接 return（:45）。
- 服务端侧：`server.js:7501-7502` 已有 `observer.dependency('background','refresh',warmthCapabilities)`
  与 **30s `setInterval`**（受 `backgroundGate.allow()` 门控）。**这是既有后台任务，页面不要新增**。

## 9. 文件所有权计划

### 9.1 实现者**可以**写的文件

| 路径 | 状态 | 内容 |
| --- | --- | --- |
| `web/app/(portal)/community/page.tsx` | **新建** | `/community` 路由入口。client 组件 + `await connection()`（或 `force-dynamic`）满足 nonce CSP（NOTES §2.1） |
| `web/app/(portal)/warmth/page.tsx` | **新建** | `/warmth` 别名。**不要**复制页面实现——re-export 同一个 view 组件，或用 Next `redirect()`/`next.config` 之外的路由内手段。见 §11 Q22 |
| `web/app/(portal)/community/_community/**` | **新建** | 页内组件（建议：`community-view.tsx`、`program-card.tsx`、`uno-card.tsx`、`climate-card.tsx`、`report-banner.tsx`、`maildesk.tsx`、`blessing-panels.tsx`、`join-drawer.tsx`、`legacy-view.tsx`、`loading-view.tsx`、`use-community-state.ts`） |
| `web/app/styles/community.css` | **已存在，3 行占位 stub，未 tracked** | **填充它，不要新建**。实读内容是一段所有权注释：「Warmth side of 内建广场 … Owned by the community implementer; the import in globals.css is pre-wired so page work never touches the shared stylesheet.」 |

**`web/app/globals.css:25` 已经 `@import './styles/community.css';`**（实读）
→ **实现者不需要、也不允许改 `globals.css`**。这是主代理预先接好的线。

**私有目录约定**：参照已验收的 `web/app/(portal)/_home/**` 与并行的 `materials/_materials`、
`_outreach`，页内组件放 `_community/`（下划线前缀，Next 不当路由）。

### 9.2 实现者**绝对不能**碰的共享文件（NOTES §1）

```
web/proxy.ts
web/next.config.ts
web/app/layout.tsx
web/app/globals.css
web/app/styles/**            ← 含 tokens.css / themes.css / base.css / table.css / plaza.css
                               以及 events.css / outreach.css / materials.css / morning.css / home.css
                               （community.css 是唯一例外，见 §9.1）
web/components/ui/**         ← 全部冻结原语与 overlay
web/components/portal/**     ← plaza-hero.tsx（只消费，不改）
web/components/media/**      ← managed-image.tsx / home-photo.tsx
web/components/shell/**      ← icons.tsx / shell.css / shell-link.tsx / command-palette.tsx …
web/lib/**                   ← api.ts / navigation.ts / telemetry.ts / motion.ts / themes.tsx …
web/app/(portal)/layout.tsx
web/app/(portal)/page.tsx
web/app/(portal)/_home/**
web/app/(portal)/materials/**  web/app/(portal)/outreach/**  web/app/(portal)/_outreach/**
packages/shared/**
scripts/**  ops/**  .github/**  eslint.config.js  tests/**
public/app/**  public/styles/**   ← 原生源，只读
```

**特别强调**：
- **`web/lib/navigation.ts` 的 `MIGRATED_ROUTES` 与 `PORTAL_PREFETCH` 不得自行修改**（NOTES §9）。
  `/community` + `/warmth` 验收通过后**交回主代理**登记；`PORTAL_PREFETCH['/community']`
  的错配（§0、§11 Q1）也交回主代理。
- **`web/app/styles/plaza.css` 不得修改**。若 framed hero 几何需要 community 专属调整，
  写进 `community.css` 的**页面专属选择器**，或交回主代理。
- **`packages/shared/**` 不得新增转发**。若 `warmth-options.js` 的选项/农历逻辑需要共享
  （强烈建议，因为 `/me` 编辑抽屉共用），**把需求交回主代理**新增
  `@njuredcross/shared/birthday-options` subpath，并附 `node -e "import(...)"` 可导入性验证（NOTES §4）。
  **不要**在 TSX 里重写农历名/日数表。

### 9.3 需要交回主代理的地基请求（汇总）

1. `MIGRATED_ROUTES` 加入 `/community` 与 `/warmth`（验收后）。
2. `PORTAL_PREFETCH['/community']` 从 `/api/community/overview` 改为本页真实首屏依赖
   （建议 `/api/public/warmth/capabilities`；登录后的三个请求不宜预热，因为原生 `prefetchRead` 有未登录门控）。
3. 新增 `@njuredcross/shared/birthday-options` 转发 `public/app/portal/warmth-options.js`
   （**纯模块，无 DOM 依赖，已实读确认**：只 export 常量与纯函数，`bindBirthdayMonthDay` 触碰 DOM 但只在调用时）。
   ⚠ `bindBirthdayMonthDay` 是 DOM 绑定器，**不应转发**；只转发
   `BIRTHDAY_CAMPUS_OPTIONS / BIRTHDAY_CAMPUS_CHOICES / BIRTHDAY_MONTH_OPTIONS /
   BIRTHDAY_CALENDAR_OPTIONS / BIRTHDAY_CALENDAR_HINT / birthdayMonthOptions /
   birthdayDayOptions / birthdayLabel`。
4. 共享祝福 overlay（`blessing-drawer` / `blessing-letter` / `blessing-actions` / `warmth-panels`）
   的 Next 归属裁定（§11 Q6）——`/me` 与 `/community` 共用，不能各写一份。
5. `uno-entry.css` / `climate-entry.css` 的静态化方案（§11 Q19）。
6. `useAsyncRegion` 的 401/403 清空语义与原生 `allSettled` 保留语义的冲突裁定（§11 Q14）。

## 10. 验收清单

> 环境：NOTES §7 的**三个进程**（`preview-workflow` 3121 合成 API、`preview-site` 3122 真实资产、
> `web npm run dev` 3100）。**资产必须走 3122**，否则本地全绿生产全 404。
> 控制台口径：排除 `@ …/_next/static/chunks/*next-devtools*` 的 dev-only CSP 噪声（NOTES §10），
> 排除前先确认生产产物零命中。

### 10.1 路由与 URL

- [ ] `/community` 与 `/warmth` **都**返回 200 且渲染**同一套**内容；两者都**不**重定向到对方（原生是并列注册）。
- [ ] 未登录直接访问 `/community` **不被踢到 `/login`**（路由无 guard）。
- [ ] 在 `/warmth` 上触发未登录主按钮 → 地址栏变 `/login?next=%2Fwarmth`（**不是 `%2Fcommunity`**）。
- [ ] 在 `/community?foo=1` 上触发 → `next=%2Fcommunity%3Ffoo%3D1`（search 保留，hash 不含）。
- [ ] 本页**不产生任何 query/hash**：展开两个面板、开合两个 `<details>` 后地址栏**逐字不变**；刷新后**都回到收起/关闭**。
- [ ] 从 `/me` 侧触发 `goToJoinEntry()` 等价路径 → 整页跳到 `/warmth`；在 `/community` 或 `/warmth` 本页 → **不跳转**，平滑滚到 `#warmth-write-entry`。

### 10.2 三套渲染与能力开关

- [ ] 用 devtools 把 `/api/public/warmth/capabilities` 改成 `{birthday:{enabled:true,ready:true}}` → 渲染 **birthday 版**（hero 标题含逗号「把温暖，留在彼此的日常」）。
- [ ] 改成 `{birthday:{enabled:true,ready:false}}` → 渲染 **legacy 版**（标题「把温暖留给身边的同伴」，**无逗号**）。
- [ ] 改成 `{birthday:{enabled:false,ready:true}}` → **legacy**（`&&` 两个都要 true）。
- [ ] 把该请求**断网/500/超时/返回非法 JSON** → **legacy**，且**页面上没有任何错误提示**（`catch{return false}`）。
- [ ] 把 `enabled` 改成字符串 `"true"` → **legacy**（严格 `=== true`）。
- [ ] 首屏骨架期：`.community-programs--loading` 内**恰好 4 个 article**（birthday、morning、UNO、气候；
      **§12 Q3 已把原生的 3 张改为 4 张**），birthday/morning 带 `aria-hidden="true"`，
      UNO 与气候**不带**且**可点击**（两者都是无数据依赖的静态卡）；
      存在 `span.sr-only[role=status]` 文本「正在加载参与计划」。
- [ ] 骨架期 morning 卡有 **2 条** `.community-loading-line--button`，birthday 卡 **1 条**。
- [ ] hydrated 后**恰好 4 个** program 卡，顺序：birthday、morning、UNO、气候。
- [ ] **UNO 卡与气候卡 DOM 节点在骨架→hydrated 之间不重挂**（用 MutationObserver 或 React key 验证：无 remove+add）。
- [ ] 能力探测失败（模块 import 抛错）时：`.region__refresh-error` 出现在**已有内容下方**，
      标题逐字「参与计划暂时无法加载」，含可点 retry；**已有内容不被移除**；retry 成功后该错误块消失。

### 10.3 区块与文案

- [ ] hero 是 `PlazaHero`（DOM 上有 `[data-plaza-hero]`、类含 `events-hero plaza-hero events-hero--framed`），
      **不是** `home-banner`；caption 是**纯文本无 `<a>`**；**3 张** slide，alt 与 §3.1 逐字一致。
- [ ] hero 缺图（把 `/assets/plaza/community-*.webp` 全部 404）→ **hero 不消失**，渲染占位块 + 可见提示。
- [ ] 气候卡 `LOGO` 用**裸路径 `/assets/climate/logo.webp`（无 `?v=`，§12 Q18）**；404 → **卡片仍在**，装饰位置渲染占位块，`alt=''` 保持。
- [ ] birthday 卡 `__privacy` 展开后：summary「参与方式与隐私说明」、3 条 collects 以「；」连接、**3 个 li**。
- [ ] morning 卡 `__actions` **恒有 2 个按钮**（未登录/加载/错误态都在），第一个是「进入同行广场」`href="/morning/plaza"`。
- [ ] birthday 卡 `__actions` **只有 1 个按钮**。
- [ ] UNO 卡状态恒「无需登录即可游玩」，按钮「去玩一局」`href="/games/uno"`；气候卡状态恒「无需登录即可使用」，按钮「查看魔典」`href="/games/climate"`。
- [ ] 未登录：birthday/morning 状态都是「登录后参与」，**不出现**「正在读取参与状态…」；
      区块 C/D/E **不在可见流中**（`hidden` 或不渲染）；关怀条 F **可见**。
- [ ] 未登录时网络面板**只有 1 个** `/api/public/warmth/*` 请求（capabilities），**无** `/api/portal/me`、`/api/morning/card`、`/blessings/*`。
- [ ] 已登录未加入：birthday 状态「尚未加入」、按钮「加入生日祝福」；C/D/E 仍隐藏。
- [ ] 已登录 `已确认`：D 显示「随机匹配与祝福仓库已占用 N / L 条投稿名额。「写给挚友」不占额度。」，
      **L 来自 `stats.limit`**（把服务端 limit 改成 5 → 页面显示 5，不是 3）。
- [ ] E1/E2 首屏**都收起**，折叠按钮文本「展开」、`aria-expanded="false"`、`aria-controls` 指向存在的 `${id}-body`。
- [ ] E1 行数 = `blessings.length`；E2 行数 = `delivered.filter(!withdrawn).length`；badge 文本「N 条」，N=0 时 tone neutral。
- [ ] E1 每行操作按钮**常驻可见**（`opacity:1; transform:none`，不需 hover）：`待审核`/`需修改` → 查看+编辑；
      `已拒绝` → 查看+重写；其余 → 查看+删除（danger）。
- [ ] E2 行**整行可点**，`aria-label` = 「查看来自 X 的生日祝福」，无昵称时「一位同学」。
- [ ] 举报横幅：`data-tone` 按 accepted/pending 三态；每行 content **截断到 36 字符 + …**；
      只有 `已处理`/`已驳回` 且有 `reportId` 的行才有「确认」按钮。
- [ ] 「确认」成功后该行从横幅消失、toast「已确认」；**同一 reportId 重复确认返回 200 且不重复写审计**（服务端幂等）。
- [ ] 「查看我收到的祝福」→ E2 展开 + 滚动到位；`prefers-reduced-motion: reduce` 下滚动**瞬时**（`instant`）。
- [ ] legacy 版：2 个 `.program`（**不是** `article.community-program`）+ UNO + 气候；
      morning 名为「早安晚安 · 同行计划」；有「怎样开始参与」timeline **3 步**（done/active/无 state）；
      有 warning notice「遇到问题怎么办」；**无** C/D/E/F。

### 10.4 交互与 overlay 契约

- [ ] 加入抽屉是 **Drawer**（窄屏 **Sheet**），**不是 Modal**。
- [ ] 抽屉里填了内容后点 scrim / Esc / 取消 → **弹草稿放弃确认**；确认后关闭，取消后**仍打开且内容保留**。
- [ ] 提交进行中（按钮 busy）点关闭 → **不关闭**；`beforeClose` 只在 resolve **恰好 `true`** 时关闭。
- [ ] 提交按钮 busy 用 **`aria-disabled="true"`**，**不是** `disabled` 属性（冻结契约）。
- [ ] 校区未选 → 字段错误「请选择校区」+ shake + **焦点落到该控件**；consent 未勾 → shake + warning toast「需要你的明确同意」。
- [ ] 月/日联动：选 2 月 → 日选项 **29** 个；选 4 月 → **30** 个；切阴历 → **恒 30** 个且 label 为「初一…三十」；
      从 3 月 31 日切到 2 月 → 日值夹到 **29**（不是丢失/不是 31）。
- [ ] 阴历月 label 为「正月…冬月、腊月」；`BIRTHDAY_CALENDAR_HINT` 逐字出现。
- [ ] 提交成功 → 抽屉 body 变 receipt（5 行）+ 可复制登记编号 + info notice「怎么收到私人祝福」；
      footer 三按钮「去写生日祝福」/「去会员中心」/「完成」（**完成是 ghost**）。
- [ ] 「去写生日祝福」→ **先关加入抽屉再开祝福抽屉**；祝福抽屉里点「删除」→ `confirmAction`；
      **取消后焦点回到祝福抽屉的删除按钮，不是 `<body>`**（嵌套 modality）。
- [ ] 409 / 400 / 429 → warning toast「未能完成登记」+ **抽屉保持打开、已填内容保留**。
- [ ] 401 → 整页跳 `/login?next=…`。
- [ ] 「删除」是 **Modal 不可逆确认**，`confirmLabel='确认删除'`、`tone='danger'`；取消 resolve `false` **不 throw**。
- [ ] 「查看」是 **Modal 纯预览**，**无编辑/删除按钮**。
- [ ] 举报 dialog：理由为空 → 字段错误 + shake + focus；400/409 → **字段错误**（不是 toast）。
- [ ] 所有命令式 overlay 关闭后焦点还给**打开时的 `document.activeElement`**；host 自设 `aria-modal`。
- [ ] 全页**无 `DataTable`**、**无 `showMenu`**（原生是 queue 列表 + 行内并列按钮）。

### 10.5 视觉 / 响应式 / 无障碍

- [ ] 页面根用 `.shell-container`；**hero 左右边缘与下方 4 张卡、信箱台、关怀条严格对齐**（用 devtools 量 bounding box，误差 0px）。
- [ ] `community.css` 里**没有** `max-width` / `padding-inline` / 负 margin 声明（grep 验证）。
- [ ] focus ring 全页 **3px solid `var(--plaza-red)` / offset 4px**，覆盖 `button, a, summary, [role=tabpanel]`；
      **无 2px 残留**（`warmth.css:7,66` 的值不得出现）。
- [ ] 图标全部经 `shellIcon(name)`；`.ico` **15px / stroke 1.6**；未知 name 回退 **`info`**（不是 arrowRight）。
- [ ] 字体：`--plaza-serif` = `'Events Serif', …`、`--plaza-sans` = `'NJU Heading', …`；
      **无运行时注入的 `<link rel=stylesheet>`**（查 `document.head`，`data-uno-entry-style` / `data-climate-entry-style` **零命中**）。
- [ ] `page-art`：**不渲染**（§12 Q25）。全页 `.page-art` count **0**，hero 无 `data-art-scene`；内层 `.community-page` 类名仍在。
- [ ] **1440**：program 网格 **2×2 等宽**；**1600（≥1500）**：**4 卡一行**；**768**：见 §11 Q20 裁定后的预期；
      **390 / 320**：**1 列**，`document.scrollingElement.scrollWidth <= clientWidth`（**无横向溢出**，注意 `overflow-x:clip` 会掩盖）。
- [ ] **320px**：hero caption `max-width:46%` 内 alt 文本 ellipsis，不撑破；主按钮 ≥46px 高；hero arrow/pause ≥44px。
- [ ] **≤960**：mobile dock 可见，`.portal` 底部留白 **66px + safe-area**，关怀条不被 dock 遮挡。
- [ ] **≤1180**：`.pnav` `display:none`，汉堡按钮可见。
- [ ] 切换 5 套主题：**页面纸面 chrome 不变**（`--plaza-paper` 恒 `#fcf9f5`），
      **program 卡配色随主题变**（`--art-paper/--art-accent/--hero-ink`）；morning 卡始终深底浅字且对比度达标。
- [ ] `prefers-reduced-motion: reduce`：hero 交叉淡入 `transition:none`；卡片 hover 装饰**不动**；滚动瞬时。
- [ ] `forced-colors: active`：不依赖 `color-mix` 占位条传达信息（骨架有 `role=status` 文本兜底）。
- [ ] 骨架期 AT 只听到「正在加载参与计划」，**不朗读两张 aria-hidden 骨架卡**。

### 10.6 遥测与控制台

- [ ] 网络面板可见 POST `/api/telemetry/client`，body **只含白名单字段**；
      **不含**任何 URL、错误文本、昵称、邮箱、生日、祝福正文（逐条检查 payload）。
- [ ] phase 全部 ∈ 闭合白名单；**无自造字符串**。
- [ ] 能力探测**失败**时能看到 `outcome:'network'`（或 `http`/`timeout`）的记录，**不是假 success**（§8.1 陷阱）。
- [ ] `observePageResources()` 的 disconnect 在路由离开后执行（无残留 PerformanceObserver）。
- [ ] 遥测请求失败（把 ingest 打成 500）→ **业务完全不受影响**，无未捕获 rejection。
- [ ] 应用代码控制台错误 **0**、应用代码 CSP 违规 **0**（排除 next-devtools 后）。
- [ ] 离开页面后**无残留定时器**：hero `setInterval`、`visibilitychange` 监听、`requestIdleCallback` 均被清理
      （legacy 分支尤其要测，原生有泄漏，§11 Q15）。
- [ ] `npm run check:web` 全绿（**由主代理/门禁跑，本 Agent 不跑**）；lint **0 warning**（含无 unused eslint-disable）。

## 11. 待决问题（Open questions）

> **已全部裁定，见 §12。** 本节保留原始提问与取证，作为裁定的依据；实现以 §12 为准。
> 以下每条都**未**从源码得到确定答案，或源码与冻结契约冲突。**不要静默猜测或自行裁定。**

1. **`PORTAL_PREFETCH['/community']` 错配。** `public/app/portal/shell.js:31` 与
   `web/lib/navigation.ts:111` 都为 `/community` 预热 `/api/community/overview`，
   但温暖侧页面**从不调用**它（调用方只有 console：`core/api.js:572`、`console/shell.js:40`；
   服务端 `server.js:6779`/`:7187` 是管理端/「我的参与」投影）。
   这是**原生遗留 bug 还是有意为之**？迁移后应改成什么？（建议 `/api/public/warmth/capabilities`，但需主代理裁定。）
2. **birthday 加入 payload 的 `nickname` 恒为空串。** `warmth-birthday.js:57` 创建 `nicknameField`，
   但 birthday 分支 body（:88-96）**不渲染它**，payload :152 仍读它 → `''`；
   校验 :125 被 `!isBirthday` 短路，所以不拦。服务端 enabled 版（`server.js:5122`）是否接受空昵称？
   **迁移时是复刻这个空值，还是补一个昵称输入框，还是从 payload 删掉该字段？** 三者行为不同，需裁定。
3. **骨架 3 张卡 → hydrated 4 张卡（气候卡凭空出现）。** `warmth.js:18-33` 的骨架只有 birthday/morning/UNO，
   `warmth-birthday.js:316` 与 `warmth-legacy.js:213-214` 都追加气候卡。
   UNO 卡有明确注释说要首屏就在以避免闪烁（`uno-card.js:6-7`），**气候卡没有**。
   这是有意（气候卡晚一点出现）还是遗漏？**骨架是否应补第 4 张气候骨架卡？**
4. **`used` 在前端重算，与服务端 `stats.used` 重复。** `warmth-birthday.js:321` 的谓词与
   `server.js:4873` 完全相同。页面显示前端算的值。**迁移后是否改用 `stats.used`？**
   若改，两者在边界（`delivery === '写给挚友'` 但 `deliveryKey !== 'friend'`）是否仍一致？
5. **`openJoinDrawer` 的 morning 分支是死代码。** `warmth-birthday.js:49-52` 在 `program.id === 'morning'`
   时直接 `navigate('/morning')` 并 return，所以 :158-166 的 morning payload 与 :97-104 的 morning 表单
   **永不可达**（morning 卡主按钮 :305 也直接 navigate）。**是否删除这些分支？** 删除会改变模块导出面。
6. **共享祝福 overlay 与 `warmth.css` 段 1 的 Next 归属未定。**
   `blessing-drawer.js`(198) / `blessing-letter.js`(95) / `blessing-actions.js`(30) /
   `warmth-panels.js`(214) 被 `/community` 与 `/me` **共用**（`warmth-panels.js:4-5` 注释明写）。
   `web/components/portal/` 目前**只有 `plaza-hero.tsx`**。
   **谁先把它们搬进共享层？** 本页 Agent 不能改 `web/components/portal/**`（NOTES §1），
   也不能抄进 `_community/` 造成双份。**需主代理排期。** 同样适用于 `warmth.css:1-38` 的信件/面板样式。
7. **legacy 的 `plaza-frame` 与 `community-page` 合并在同一 div**（`warmth-legacy.js:223`），
   birthday 是父子两层（`warmth-birthday.js:432-433`）。原生因此两套留白几何。
   `.shell-container` 统一后，**这个差异是有意收敛还是需要保留某种视觉区分**？
8. **`disabled: stateLoading`（`warmth-birthday.js:303`）与冻结契约的 `aria-disabled` 冲突？**
   NOTES §3 要求 Button **异步 onClick 自动 busy** 用 `aria-disabled`。
   这里的 `disabled` 是**数据加载门控**（不是 async busy）。
   **加载期是否也应改成 `aria-disabled` 以保持焦点/AT 可达？** 原生用真 `disabled`，会移出 tab 序。
9. **UNO 预热的是原生模块。** `uno-card.js:24-36` `modulepreload` 9 个 `/app/**` 路径 + `/styles/uno.css`。
   `/games/uno` **未迁移**，这些是原生壳的模块。Next 侧 `modulepreload` 它们**是否有意义**
   （跨文档不共享 module map）？还是应改为 `warmRoute('/games/uno')`（但它未迁移会被跳过，NOTES §9）？
   **迁移期该不该保留这个预热？**
10. **举报横幅在 `lettersError` 时静默隐藏。** `deliveredBlessings` 读取失败 → 保持 `[]` → 横幅 hidden（:362-363），
    **用户看不到任何错误**，只有信箱台 D 的 notice。这符合「刷新失败保留数据 + 追加错误」的冻结契约吗？
    **是否应给横幅一个错误态？**（注意 Owner 红线是「不因缺数据隐藏区块」，但这里原生就是条件渲染。）
11. **`openReceivedPanel()` 展开后不移动焦点**（`warmth-birthday.js:337-342` 只 `setOpen` + `scrollIntoView`）。
    键盘用户点「查看我收到的祝福」后焦点仍在原按钮，**新展开的内容不在焦点路径上**。
    **是否应把焦点移到 E2 的折叠按钮或面板标题？**（无障碍改进，非 parity。）
12. **两个祝福面板用 `queueRow` 而非 `DataTable`。** 原生无排序/无列头/无 `aria-sort`。
    冻结契约的 `DataTable` 语义（keyed 增量、zh-CN collation、FLIP、键盘导航）**是否适用于此**？
    本规格判定**不适用**（保持 queue 列表），但需主代理确认，因为 `refresh()` 会
    `replaceWith` 整个面板（:270）→ **原生是全量重建，焦点/滚动会丢**，这恰恰是 DataTable 契约要防的。
    **是否应改为 keyed 增量更新？**
13. **legacy 校区 placeholder 与闭集不一致。** `warmth-legacy.js:44` placeholder `'鼓楼 / 仙林 / 苏州'`（3 项），
    但 `BIRTHDAY_CAMPUS_OPTIONS` 是 **4 项含浦口**（`warmth-options.js:8`）。
    legacy 校区是**自由文本**（无 options），所以浦口可填但不被提示。**是文案遗漏还是有意？**
14. **`useAsyncRegion` 的「401/403 必须清空」与原生 `allSettled` 保留语义冲突。**
    NOTES §3 要求「无数据或 401/403 必须清空」；原生 `loadState()`（:237-251）用 `Promise.allSettled`，
    401 只置 `stateError`/`morningError`，**不清空已有数据**，且 `birthdayAvailable()` 的 catch → legacy（**不是清空**）。
    **本页该遵循哪一套？** 直接套 `useAsyncRegion` 会改变未登录/会话过期时的可见行为。
15. **legacy 分支泄漏 hero 定时器。** `warmth-legacy.js:224-230` 只取 `plazaHero(...).node`，
    **丢弃 dispose**；返回的 `{title,node}`（:246）**无 dispose**。
    调度层 `warmth.js:67` 的 `child?.dispose?.()` 因此对 legacy 无效 →
    `setInterval` + `visibilitychange` 监听**永不清理**。
    **迁移必须修**（React effect cleanup 天然修掉），但需确认这是缺陷而非有意。
16. **会话快照 vs 实时订阅。** `warmth-birthday.js:212` 一次性快照 `sessionState`，
    页面停留期间登录/登出**不重渲染**（壳层 `onSessionChange` 只刷 auth 与资料提醒，不刷 outlet，`shell.js:151`）。
    React 端用实时会话会**改变行为**（登录后自动 hydrate）。**这是期望的改进吗？**
17. **死 CSS：`.community-heading` 与 `.portal .community-page .plaza-intro`。**
    `warmth.css:43-48`、`:101-102`、`:109-113` 在本路由**零命中**
    （`.plaza-intro` 只由 `plaza-layout.js:7` 产生，三个 warmth 模块都不 import）。
    最近有提交 `cab8c5c4 fix(portal): restore single homepage heading`。
    **这些规则是历史遗留还是为未来 editorial heading 预留？是否迁移？**
    本规格判定**不迁移**，需确认。
18. **[已解决] 气候卡 `LOGO` 的实际 URL。** 实读 `public/app/games/climate/data.js:18`：
    ``export const LOGO = `/assets/climate/logo.webp${assetSuffix()}` ``。
    属 `/assets/*`（永不迁移）。**剩余小问**：`assetSuffix()` 的缓存串在 React 端如何取得
    （它是原生 `core/asset-url.js` 的函数）？是否需要 shared 转发？
19. **`uno-entry.css`(1082B) / `climate-entry.css`(408B) 的静态化方案。**
    两者都在 `public/styles/`（**永不迁移**），原生用运行时 `<link>` 注入
    （`uno-card.js:14-22`、`climate-card.js:9-17`），违反 NOTES §2 nonce CSP 与 §11.3 的 D15 修法。
    **是 `community.css` 里 `@import '../../../public/styles/uno-entry.css'`（同 fonts 的做法），
    还是把规则搬进 `community.css`？** 前者保留单源，后者脱离原生更新。需主代理裁定。
    另注：气候卡用**裸路径** `/styles/climate-entry.css`（不经 `assetUrl()`），UNO 经 `assetUrl()` —— 原生不一致。
20. **768px 是原生最尴尬的宽度。** 该宽度下：`≤760` 单列**不触发**、`≥1200` 2 列等宽**不触发**、
    `≤720` 堆叠**不触发**、`≤1100` 卡内缩**触发**、`641–900` hero 变体**触发**、`≤768` gutter 16px **触发**。
    结果是 **`1.12fr 1fr` 2 列不等宽 + 24px gap + 736px 内容列** → 每列约 344/308px，
    卡内 padding 24px 后正文约 296/260px，而 `__copy > p` 是 **20px 字号 / `max-width:25em`**。
    **这在生产是否真的可读/无溢出？** 需实测截图确认，并裁定迁移后是否把堆叠断点从 720 提到 768 以对齐 gutter 断点。
21. **`goToJoinEntry()` 的滚动不尊重 reduced-motion。** `warmth-panels.js:120` 恒 `behavior:'smooth'`，
    而 `warmth-birthday.js:341` 的 `openReceivedPanel()` 用 `prefersReducedMotion() ? 'instant':'smooth'`。
    **同页两处滚动语义不一致。** 迁移应统一到后者（改进），需确认。
22. **`/warmth` 别名在 Next 侧的实现方式。** 原生是**两条并列路由指向同一模块**（`main.js:162,169`），
    **不是重定向**——所以 `location.pathname` 会保持 `/warmth`，`loginHref()` 的 `next` 也保持 `/warmth`。
    若用 Next `redirect('/community')` 会**改变 pathname 与 next 参数**，违反 §1.3/§5.4。
    **应建两个 `page.tsx` 共享 view 组件，还是别的机制？** 且 `MIGRATED_ROUTES` 需登记**两个** path。
23. **`traditional` 农历名开关本页缺失。** `warmth-options.js` 的所有函数都带 `traditional = true` 参数，
    `warmth-birthday.js:174` 调用 `birthdayLabel(payloadBody)` **不传** → 恒 true。
    `/me` 侧是否有开关（交叉引用 `me-birthday.js`）？**本页是否需要同样的开关？**
    本规格判定**不需要**（原生没有），需确认。
24. **骨架的 `aria-hidden` + `sr-only[role=status]` 如何映射到 `AsyncRegion`（部分已取证）。**
    原生骨架卡整体 `aria-hidden="true"`（`warmth.js:23`），播报靠外层 `span.sr-only[role=status]`
    文本「正在加载参与计划」（:36）。实读 React 原语：
    `AsyncRegion` 外层 `aria-busy={region.loading || undefined}`（`web/components/ui/async-region.tsx:111`），
    **自身不带 live region**；`Skeleton` 基元是 `<span aria-hidden>`（`web/components/ui/skeleton.tsx:5`），
    而 `SkeletonList` 自带 `role="status" aria-label="正在加载列表"`（:28）、
    `SkeletonMetrics` 是 `aria-label="正在加载指标"`（:14）。
    → **若直接用 `SkeletonList`，播报文案会变成「正在加载列表」而不是「正在加载参与计划」**。
    **剩余待决**：是保留原生那句逐字文案（自绘 `sr-only[role=status]`），还是接受原语的通用文案？
    本规格倾向**保留原生逐字文案**（§10.2 已按此写断言），需主代理确认。
25. **`attachPageArt` 的调用时机在 birthday/legacy 是调度层补挂**（`warmth.js:56`），
    而 `loadingPage()` 自己挂（:37）。`attachPageArt` 幂等（`page-art.js:18`），
    但 `region.replaceChildren(result.node)`（:58）换掉的是**整个子树** →
    **新子树的 `.plaza-hero` 需要重新挂装饰**。React 端若把 `PlazaHero` 提升到不随分支重挂的层级，
    **装饰层会不会重复/丢失**？需确认渲染树设计。

## 12. 裁定（Adjudications · 契约所有者：主代理 · 2026-12-11）

> 实现以本节为准。每条给出**结论 + 依据 + 归属**。「parity」= 逐字复刻原生；
> 「改进」= 有意偏离原生，已记录理由；「缺陷修复」= 原生 bug，迁移必须修。
> 本节未列出的细节仍按 §1–§10 与冻结契约执行。

### Q1 · `PORTAL_PREFETCH` 错配 → **缺陷修复（主代理已改）**

原生遗留 bug，不是有意为之。`/community` 与 `/warmth` 改为
`['/api/public/warmth/capabilities']`（本页唯一的首屏门控请求）。
同时修正另两条同类错配：`/outreach` 与 `/materials` 的页面**根本不发请求**
（`outreach.js:24-45`、`materials-preview.js:19` 全为编译期常量），预热置为 `[]`。
`web/lib/navigation.ts` 属主代理，**本页 Agent 不要改**。
原生 `public/app/portal/shell.js:27-34` 保持原样（不在本次迁移范围）。

### Q2 · birthday payload 的 `nickname:''` → **改进：删字段、不加输入框**

取证 `server.js:5141-5146`：birthday 分支只读 `birthdayMonthDay` / `birthdayCalendar` / `campus`，
**从不读 `body.nickname`**（`nickname` 在 :5135 初始化为 `''`，只有 morning 分支 :5148 才赋值）。
所以「发空串」与「不发」在服务端**完全等价**。
→ React 侧**不渲染昵称输入框**（原生 birthday 分支也不渲染），
birthday payload **省略 `nickname` 键**。morning payload 的形状不动（`/morning` 与 `/me` 仍需要它）。
不要为了「逐字」保留一个恒空的死字段。

### Q3 · 骨架 3 卡 vs hydrated 4 卡 → **改进：骨架补第 4 张气候卡**

气候卡是**无条件追加**的静态内容（`warmth-birthday.js:316`、`warmth-legacy.js:213-214`，
`buildClimateCard()` 无请求、无门控），与 UNO 卡同性质。
原生少一张骨架是遗漏，会让首屏→hydrated 发生一次布局跳动。
→ 骨架渲染 **4 张**（birthday / morning / UNO / climate），顺序与 hydrated 一致。
`uno-card.js:6-7` 的「首屏就在以避免闪烁」理由同样适用于气候卡。

### Q4 · 前端 `used` 谓词 vs `stats.used` → **parity：保留前端谓词**

两者当前逐字相同（`warmth-birthday.js:321` ≡ `server.js:4873`），但**边界语义只有前端那份是可验证的**：
`delivery === '写给挚友'` 与 `deliveryKey !== 'friend'` 的组合在两个数据源里可能不同步
（`stats` 是服务端聚合快照，列表是实时行）。页面显示的是**列表派生值**，改用 `stats.used`
会让计数与可见行短暂不一致。→ 保留前端谓词，`stats.used` 不用于本页渲染。

### Q5 · `openJoinDrawer` 的 morning 死分支 → **缺陷修复：删除不可达代码**

`warmth-birthday.js:49-52` 在 `program.id === 'morning'` 时 `navigate('/morning')` 并 return，
morning 卡主按钮 :305 也直接 navigate → :97-104 的表单与 :158-166 的 payload **永不可达**。
→ React 侧 join drawer **只实现 birthday**；morning 入口一律 `leaveTo('/morning')`
（`/morning` 未迁移，见 §1.5）。不导出死的 morning 表单/payload 分支。
`/morning` 自己的加入表单由 morning 规格负责，不复用这里的死代码。

### Q6 · 共享祝福层归属 → **主代理排期：专职 Agent 先搬共享层，本页等它**

`blessing-drawer.js`(198) / `blessing-letter.js`(95) / `blessing-actions.js`(30) /
`warmth-panels.js`(214) 与 `warmth.css:1-38` 由 `/community` 与 `/me` 共用。
→ 新建共享层，**文件域**：

| 文件 | 所有者 |
| --- | --- |
| `web/components/portal/blessing-drawer.tsx` | 共享祝福层 Agent |
| `web/components/portal/blessing-letter.tsx` | 共享祝福层 Agent |
| `web/components/portal/blessing-actions.tsx` | 共享祝福层 Agent |
| `web/components/portal/blessing-panels.tsx` | 共享祝福层 Agent |
| `web/app/styles/blessing.css` | 共享祝福层 Agent（主代理建空壳并预接 `globals.css` import） |
| `web/app/(portal)/community/_community/**` | 本页 Agent（**只 import 共享层，不抄一份**） |

本页 Agent **不得**改 `web/components/portal/**`，也不得把祝福 overlay 抄进 `_community/`。
共享层落地前本页可以先做程序卡 / 举报横幅 / 信箱台 / 骨架 / legacy，**祝福面板留接口**。

### Q7 · legacy 单层 vs birthday 两层留白 → **改进：统一 `.shell-container` 单框**

原生两套几何是历史产物（`warmth-legacy.js:223` 合并、`warmth-birthday.js:432-433` 父子），
不是有意的视觉区分——两个分支是**同一页面的两种数据状态**，切换时留白跳动本身就是缺陷。
→ 两个分支都用同一根：`div.view.plaza-page.community-view.plaza-surface.shell-container`，
内层保留 `.community-page`（`atmosphere.css:7` 的纸面选择器键，见 Q25）。
hero 与下方所有区块共享一个 cap 一个 gutter，与四广场一致。

### Q8 · `disabled: stateLoading` → **改进：`aria-disabled`**

冻结契约要求加载期保持焦点与 AT 可达。数据加载门控与 async busy 一样会把按钮移出 tab 序，
原生真 `disabled` 在慢网下让键盘用户失去焦点位置。
→ 用 `aria-disabled={loading || undefined}` + onClick 早退（`if (loading) return;`），
**不要**真 `disabled`。视觉态照原生（降透明度/禁指针），但 `tabindex` 保持。

### Q9 · UNO 的 `modulepreload` → **缺陷修复：删除**

`uno-card.js:24-36` 预热 9 个 `/app/**` + `/styles/uno.css`，全是**原生壳的模块**。
`/games/uno` 未迁移，点击是整页跳转 → 新文档有自己的 module map，
Next 文档里 preload 它们**不会**被下一次导航复用（跨文档不共享 module map），
只是白付 9 个请求。`warmRoute('/games/uno')` 也会被 `isMigrated` 跳过。
→ React 侧**不渲染任何 modulepreload**，UNO 卡主按钮用 `leaveTo('/games/uno')`。
这是有意偏离原生（原生那 9 个 preload 在原生壳内**是**有效的，因为同文档）。

### Q10 · 举报横幅读取失败静默隐藏 → **缺陷修复：给可重试错误态**

区分两件事：**零举报时隐藏是正确的条件内容**（不是「缺数据隐藏板块」）；
**读取失败时隐藏是错误被吞掉**。冻结契约要求「有数据时刷新失败保留数据 + 下方追加带 retry 的错误态」。
→ `deliveredBlessings` 失败：若已有数据则保留横幅 + 下方追加错误态（retry 重读）；
若无数据则渲染一个**可见的**错误态（不是 hidden），文案说明「举报状态暂时无法读取」+ 重试。
信箱台 D 的 notice 保留，但不再是唯一的错误出口。

### Q11 · `openReceivedPanel()` 不移焦点 → **改进：移动焦点**

`warmth-birthday.js:337-342` 只 `setOpen` + `scrollIntoView`，键盘用户展开后焦点仍在触发按钮，
新内容不在焦点路径上。→ 展开后把焦点移到 **E2 面板的折叠按钮**（`aria-expanded` 所在控件），
折叠态则移回触发按钮。用 `ref` + effect，不要在 render 期读 `ref.current`（`react-hooks/refs`）。

### Q12 · 祝福面板用 queue 还是 DataTable → **裁定：保持 queue 列表 + keyed 增量**

同意规格判定：两个面板是**信件流**（无列头、无排序语义、无 `aria-sort` 需求），
套 `DataTable` 会引入不存在的表格语义。
但原生 `refresh()` 的 `replaceWith` 整个面板（`warmth-panels.js:270`）**必须修**：
→ React 用 `key={blessing.id}` 的列表 reconcilation，刷新只增量更新变化的行，
**不重挂整个面板** → 焦点与滚动位置天然保留。这正是 DataTable 契约要防的缺陷，
在 queue 形态下用 keyed list 同样满足。

### Q13 · legacy 校区 placeholder 3 项 vs 闭集 4 项 → **改进：补「浦口」**

取证 `warmth-options.js:8` `BIRTHDAY_CAMPUS_OPTIONS = ['鼓楼','仙林','苏州','浦口']`；
`server.js:5146` birthday 校验用同一闭集，morning 分支 :5151 是 `optionalCleanText(...,20)` 自由文本。
legacy placeholder 少一项是文案遗漏（浦口可填但不被提示）。
→ placeholder 改为 `'鼓楼 / 仙林 / 苏州 / 浦口'`。**不改校验**（morning 校区仍是自由文本）。

### Q14 · `useAsyncRegion` 的 401/403 清空 vs 原生 `allSettled` 保留 → **裁定：按区域分治**

本页有**两类区域**，不能套同一套：

| 区域 | 策略 |
| --- | --- |
| 公共区（capabilities 探测、举报横幅、祝福广场） | **不因鉴权错误清空**。未登录是正常状态，公共内容照显。刷新失败保留已有数据 + 追加 retry 错误态。 |
| 私有区（信箱台「我发出的/我收到的」、我的参与状态） | 401/403 **清空**并显示登录引导（冻结契约）。未登录时渲染登录 CTA，不渲染空列表假装无数据。 |

`birthdayAvailable()` 的 catch → **legacy 回退保留**（`warmth-birthday.js` 的降级是产品行为，
不是错误态）：capabilities 探测失败时走 legacy 分支，**不清空、不报错横幅**。
→ 不要整页套一个 `useAsyncRegion`；按区域各用一个，或在 hook 外自行编排 `allSettled` 语义。

### Q15 · legacy 泄漏 hero 定时器 → **缺陷修复（React 天然修）**

确认是缺陷：`warmth-legacy.js:224-230` 丢弃 `plazaHero(...).dispose`，返回的 `{title,node}` 无 dispose，
`warmth.js:67` 的 `child?.dispose?.()` 因此对 legacy 无效 → `setInterval` + `visibilitychange` 永不清理。
→ React 用共享 `PlazaHero`，其 effect cleanup 已覆盖 interval 与监听（`plaza-hero.tsx`）。
验收必须实测「离开页面后无残留定时器」（§10 已列）。

### Q16 · 会话快照 vs 实时订阅 → **改进：实时订阅**

原生一次性快照（`warmth-birthday.js:212`）+ 壳层不刷 outlet（`shell.js:151`）→
页面停留期间登录后私有区仍是未登录态，必须手动刷新。这是缺陷级体验。
→ React 用 `onSessionChange`（`web/lib/api.ts:95`）实时订阅，登录后自动 hydrate 私有区，
登出后清空私有区并回到登录 CTA。公共区不受影响。

### Q17 · 死 CSS `.community-heading` / `.plaza-intro` → **裁定：不迁移**

同意规格判定。`warmth.css:43-48`、`:101-102`、`:109-113` 在本路由零命中；
`.plaza-intro` 只由 `plaza-layout.js:7` 产生，三个 warmth 模块都不 import。
契约测试要求 `.plaza-intro` 全页 count 0。→ **不搬进 `community.css`**，也不渲染对应节点。
（`cab8c5c4` 修的是首页双 h1，与这些规则无关。）

### Q18 · 气候卡 LOGO 的缓存串 → **裁定：用裸路径，不转发 `assetSuffix`**

取证链：`public/app/games/climate/data.js:10-18` 的 `assetSuffix()` 读
`document.documentElement.dataset.assetVersion`；该属性**只由原生静态处理器注入**
（`lib/http/static.js:117-118`，`data-asset-version="<16 hex>"`）。
Next 渲染的 HTML 不经该处理器 → 属性不存在。
若把 `data.js` 转发进 shared：SSR 时 `typeof document === 'undefined'` → `''`，
客户端 hydration 时 → `?v=…`，**`img src` 不一致会触发 hydration mismatch**。
→ React 气候卡用 **`/assets/climate/logo.webp`（无指纹）**，`/assets/*` 永不迁移、nginx 直供。
**不转发 `core/asset-url.js`，不转发 `games/climate/data.js`，不新增 shared export。**
代价：这一张图失去 `immutable`，回落到条件请求（304）。原生注释担心的 48 张图问题是
`/games/climate` 图鉴页的事，那页未迁移，不受影响。
若日后要恢复指纹，正确做法是**服务端**把发布指纹传进 React（SSR/客户端同值），
而不是读 `document`；本次不做。

### Q19 · `uno-entry.css` / `climate-entry.css` 静态化 → **裁定：`@import` 原生文件，保单源**

两者都在 `public/styles/`（永不迁移），原生运行时 `<link>` 注入
（`uno-card.js:14-22`、`climate-card.js:9-17`）违反 nonce CSP。
→ 在 `community.css` 里：

```css
@import '../../public/styles/uno-entry.css';
@import '../../public/styles/climate-entry.css';
```

（路径以 `web/app/styles/` 为基准，与 `globals.css:17` 引 `events-fonts.css` 同一做法；
实现时按实际相对深度核实。）
**不要把规则抄进 `community.css`** —— 那会脱离原生更新，且 `/games/uno`、`/games/climate`
仍用同一份文件，抄一份就产生双源。
原生「气候卡裸路径、UNO 经 `assetUrl()`」的不一致在 `@import` 下自动消失（构建期解析，无运行时 URL）。

### Q20 · 768px 尴尬宽度 → **裁定：堆叠断点 720 → 768，实测后确认**

原生在 768 下是 `1.12fr 1fr` 不等宽 2 列 + 24px gap + 736px 内容列，
卡内正文约 296/260px 而 `__copy > p` 是 20px / `max-width:25em` → 每行约 13–14 个汉字，可读但局促。
→ 迁移把**程序卡堆叠断点从 720 提到 768**，与 gutter 断点（`≤768` → 16px）对齐，
768 下单列满宽。**这是有意偏离原生**，理由：断点对齐后 768 不再落在两套几何的夹缝里。
实现后必须在 768×1000 实测截图 + `scrollWidth` 断言（`.community-view` 有 `overflow-x:clip`
会掩盖溢出，验收要查 `document.documentElement.scrollWidth - clientWidth`）。
若实测发现单列在 768 下反而更差（例如卡片过高），回报主代理，不要自行改回。

### Q21 · `goToJoinEntry()` 恒 smooth → **改进：统一 reduced-motion 语义**

`warmth-panels.js:120` 恒 `behavior:'smooth'`，与同页 `warmth-birthday.js:341` 的
`prefersReducedMotion() ? 'instant' : 'smooth'` 不一致。
→ 两处滚动统一用 `prefersReducedMotion()`（`web/lib/motion.ts`）。共享祝福层 Agent 负责
`blessing-panels.tsx` 那一处，本页 Agent 负责 `openReceivedPanel` 那一处。

### Q22 · `/warmth` 别名 → **裁定：两个 `page.tsx` 共享同一 view，不用 redirect**

原生是两条并列路由指向同一模块（`main.js:162,169`），**不是重定向**：
`location.pathname` 保持 `/warmth`，`loginHref()` 的 `next` 也保持 `/warmth`（§1.3/§5.4）。
Next `redirect()` 会改 pathname 与 next → 违反契约。
→ 建 `web/app/(portal)/community/page.tsx` 与 `web/app/(portal)/warmth/page.tsx`，
两者都渲染 `_community/community-view.tsx`（`warmth/page.tsx` 用相对 import 指向同一组件）。
`MIGRATED_ROUTES` 登记**两个** path（主代理负责）。
两个 page 的 `metadata.title` 相同；遥测 route 参数用 `usePathname()` 的实际值，
不要硬编码 `/community`（否则 `/warmth` 的观测会归错路由）。

### Q23 · `traditional` 农历名开关 → **裁定：本页不需要**

同意规格判定。`warmth-birthday.js:174` 调 `birthdayLabel(payloadBody)` 不传 `traditional` → 恒 true，
原生本页没有开关。→ React 侧同样恒 true，**不加开关**。
`/me` 侧是否有开关由 `me-birthday.js` 决定（Phase 4），不影响本页。

### Q24 · 骨架播报文案 → **裁定：保留原生逐字「正在加载参与计划」**

同意规格倾向。`SkeletonList` 的 `aria-label="正在加载列表"`（`skeleton.tsx:28`）是通用文案，
会丢掉本页的具体语义。→ 骨架卡整体 `aria-hidden`（用 `Skeleton` 基元或自绘 `aria-hidden` 容器），
**自绘 `span.sr-only[role="status"]`，文本逐字「正在加载参与计划」**。
外层可用 `AsyncRegion` 拿 `aria-busy`（`async-region.tsx:111`），但**不要**用 `SkeletonList`。
§10.2 的断言按此生效。

### Q25 · `page-art` 装饰层 → **裁定：不渲染（与四广场一致）**

取证 `public/styles/events-plaza.css:65`：**`.events-hero > .page-art {display:none;}`**，
无条件、无媒体查询。社区 hero 是 `.plaza-hero.events-hero`（共享 `PlazaHero`），
所以 `letter` 场景的装饰在原生**本来就不可见**；`atmosphere.css:36-38` 的 letter 规则是死规则。
→ React 社区页**不渲染 `.page-art`、不设 `data-art-scene`**，与 outreach/materials 的既有裁定一致
（`web/OUTREACH_SPEC.md:268-273`、`web/MATERIALS_SPEC.md:327`）。
因此「PlazaHero 提升到分支切换之上」是安全的：没有装饰层需要重挂，也不会重复。
**保留内层 `.community-page` 类名**：`atmosphere.css:7` 的
`.portal:has(.community-page,.morning-view,.outreach-page){background:var(--canvas-paper)}`
以它为键。当前 `--canvas-paper` 与 `--art-canvas` 都等于 `--canvas-base`
（`web/app/styles/themes.css:143,160`）→ 视觉等价，但类名保留以免日后令牌分化时失效。
§3.8 与 §10 中「必须渲染 5 个 ornament」的断言**作废**，改为「`.page-art` count 0」。

### 附带裁定（不属 25 问，但实现会撞到）

- **A1 · 光场层与 `__art::after`**：跟随共享 `plaza.css:11-12`，**省略**（framed 下原生也隐藏）。
  不要 import `_home/light-field.tsx` 或 `home.css`（路由私有 + home 所有）。
- **A2 · 页面 css 所有权**：`community.css` 由本页 Agent 独占；`blessing.css` 由共享层 Agent 独占；
  **`globals.css` 谁都不要改**（主代理已预接两个 import）。
- **A3 · 遥测 route 参数**：见 Q22，用实际 pathname。phase 只用白名单
  （`api navigation session module render paint resource binary upload image`）。
- **A4 · 未迁移链接**：`/games/uno`、`/games/climate`、`/morning`、`/me`、`/submit` 一律
  `leaveTo()` 或整页 `<a href>`，**不要** Next `<Link>` / `router.push`（`web/lib/navigation.ts:39-55`）。
  本地 dev 无 nginx，点这些链接会 Next 404，**属预期**，不是缺陷。