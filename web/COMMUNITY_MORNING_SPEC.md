# 内建广场（早安侧）页面蓝图 · `/morning` 家族

> 面向 morning-page Agent 的**行为规格**，不是代码。范围：`/morning`、`/morning/plaza`、
> `/morning/plaza/:cardId`、`/morning/invite-feedback`。
> `/community`、`/warmth` 归 `web/COMMUNITY_WARMTH_SPEC.md`（兄弟 Agent），`/me` 不在范围内。
> 冻结地基见 `web/NOTES.md` §11；格式参照 `web/EVENTS_SPEC.md`、`web/OUTREACH_SPEC.md`。

### 任务要求 → 本文档章节对照

| 任务要求的最小章节 | 本文档位置 |
| --- | --- |
| 1 Route & URL contract | §2 |
| 2 Data contract（端点/方法/请求/响应/鉴权 + `file:line`） | §3 |
| 3 Module inventory（渲染顺序 + 空/错/加载态） | §4 |
| 4 Interaction inventory（overlay、守卫、反馈、键盘/焦点） | §5 |
| 5 Session gating（`/login?next=…`） | §6 |
| 6 Visual & typography | §7 |
| 7 Responsive（1440 / 768 / 390 / 320） | §8 |
| 8 Telemetry | §9 |
| 9 File ownership plan + do-not-touch | §0 |
| 10 Acceptance checklist | §10 |
| 11 Open questions | §11 |
| 附加：裁定（原生缺陷与有意偏差） | §12（体例同 `EVENTS_SPEC.md` §15/§14） |

## 0. 文件所有权与摘要

### 0.1 本 Agent 只写这些新文件

| 新文件 | 用途 |
| --- | --- |
| `web/app/(portal)/morning/page.tsx` | `/morning` 报名/名片状态页（client 组件） |
| `web/app/(portal)/morning/plaza/page.tsx` | `/morning/plaza` 同行广场 |
| `web/app/(portal)/morning/plaza/[cardId]/page.tsx` | `/morning/plaza/:cardId` 名片详情整页 |
| `web/app/(portal)/morning/invite-feedback/page.tsx` | `/morning/invite-feedback?token=…` |
| `web/app/(portal)/morning/_components/**` | 页内组件：`morning-card-tile.tsx`、`morning-card-detail.tsx`、`morning-signup-form.tsx`、`morning-tag-picker.tsx`、`morning-invite-drawer.tsx`、`morning-feedback-drawer.tsx`、`morning-signup-drawer.tsx`、`morning-letter.tsx` 等 |
| `web/app/(portal)/morning/_lib/morning-api.ts` | 本页专用 `request<T>()` 封装（**只**包 `lib/api.ts`，不裸 fetch） |
| `web/app/styles/morning.css` | **已存在的 3 行占位文件**，由本 Agent 填充（信笺质感、tag picker、卡片网格等 `plaza.css` 未覆盖的部分） |

> `morning.css` **不是新增文件**：`web/app/styles/morning.css` 已经作为 page-owned 占位存在，
> 且 `web/app/globals.css:29` 已预先 `@import` 它（`:20-21` 的注释明确「page-owned」豁免）。
> 因此实现时**直接编辑这个文件即可**，不需要新建、不需要动 `globals.css`，
> 也不要改成 `app/(portal)/morning/_components/morning.css`（会出现两份样式）。
> 占位文件自带的约束原文：「Shared surface tokens, framed hero geometry and the focus ring
> live in plaza.css — do not redeclare them here.」→ §7 会说明早安**不在** `plaza.css:23`
> 的 `.plaza-surface` 别名清单里，这条约束对早安只覆盖「不要重新声明 `--plaza-*` 令牌值」。
> NOTES §1 字面上禁改 `web/app/styles/**`，与此处预置的 carve-out 冲突 → §11 OQ-1，已由 §12 D9 裁定放行。
> **无论如何都不要修改 `plaza.css`、`tokens.css`、`globals.css`、`shell.css`。**

### 0.2 明确不许碰的共享文件

`web/proxy.ts`、`web/next.config.ts`、`web/app/layout.tsx`、`web/app/globals.css`、
`web/app/styles/{tokens,plaza,home,events,outreach,community,blessing,shell,events-fonts}.css`
（既有共享文件；`web/app/styles/morning.css` 是唯一例外，归本 Agent）、
`web/components/ui/**`、`web/components/portal/**`（含 `plaza-hero.tsx`）、
`web/components/media/**`、`web/components/shell/**`、`web/lib/**`（含 `navigation.ts`、
`api.ts`、`telemetry.ts`）、`web/app/(portal)/layout.tsx`、`web/app/(portal)/_home/**`、
`packages/shared/**`、原生 `public/app/**`、`public/styles/**`、`lib/morning/**`、`server.js`、
根 `scripts/**`、`ops/**`、`.github/**`、`tests/**`、`eslint.config.js`。
兄弟文件 `web/COMMUNITY_WARMTH_SPEC.md` 也不属于本 Agent。

### 0.3 关键发现（先读，会影响实现范围）

1. **`/morning` 家族只有 4 条已注册路由**（`public/app/main.js:154-157`，`defineRoutes`）。
   `public/app/portal/pages/morning-received-comments.js` **没有注册任何路径**，
   全仓库零 importer（Grep `received-comments|morningReceivedComments` 只命中它自己）。
2. **评论功能在原生客户端是死代码**：`public/app/portal/morning-comments.js` 的
   `buildMorningCommentsPanel` / `buildMorningOwnerCommentsPanel` 零 importer；
   它调用的 `morningApi.comments` / `createComment` / `reportComment`
   **在 `public/app/core/api.js:657-672` 的 `morningApi` 里根本不存在**
   （该文件全文没有任何 `comment` 字样）。服务端 `lib/morning/comments.js:196-198`
   却实现了 `GET/POST /api/morning/cards/:id/comments` 与 `POST …/comments/:commentId/report`。
   → 迁移**不要**凭空复活评论 UI；§11 OQ-2，已由 §12 D1 裁定不复活。
3. **早安广场没有 framed 主视觉**：`morning-plaza.js:1-14` 只 import `plazaHeader`，
   没有 `plazaHero`。因此本页**不使用** `PlazaHero`，也不自建 hero chrome（§7）。
   这与 `/events`、`/outreach` 不同，是原生事实，不是遗漏。
4. **`plazaHeader` 丢弃 `meta`**：`public/app/portal/plaza-layout.js:6` 的解构只有
   `{label,title,description,actions,iconName,note}`，而 `morning.js:23` 与
   `morning-plaza.js:116` 都传了 `meta:[badge(...)]` → 这两页的 meta badge
   **在原生从来不渲染**。`pageHead`（`public/app/ui/primitives.js:560-575`）才渲染 meta，
   所以 `/morning/plaza/:cardId` 与 `/morning/invite-feedback` 的 badge 是可见的。
5. **`?card=` 是单向深链**：`morning-plaza.js:194-196` 读 query 打开详情抽屉，
   但卡片点击（`:25-28`）`preventDefault()` 后只开抽屉，**不写 URL**；
   关闭抽屉也不清 query。全家族没有 `patchQuery`/`location.hash` 调用（已 Grep 确认）。
6. **广场没有任何筛选控件**：无搜索框、无 segmented、无排序。唯一的「状态」是
   `viewer.canInvite` 决定的文案分支。不要发明筛选 scheme。
7. **抽屉里嵌确认**：报名抽屉的「退出计划」与评论举报都走 `confirmAction`
   （`morning-drawer.js:108`、`morning-comments.js:105`），名片详情抽屉 → 邀约抽屉是
   **先关再开**（`morning-plaza.js:91-94`）。焦点还原必须按 `NOTES.md` §3 的
   `restoreOverlayFocus` 语义实现，不能掉到 `<body>`。
8. **原生 morning 的 `placement:'center'` / `surfaceClass:'morning-detail-modal'` 是死参数**：
   `public/app/ui/overlay.js:119` 的 `openDrawer` 只解构
   `{title,eyebrow,description,body,footer,width,dismissible,onClose,beforeClose,workspace}`，
   `:120` `const narrow = window.matchMedia('(max-width: 720px)').matches`，
   `:139-141` 据此挂 `.sheet`（窄）或 `.drawer`（宽）。所以 `morning-plaza.js:74`、
   `morning-card-detail.js` 传的居中/自定义 class **从未生效**；原生早安 overlay
   实际就是 **>720px 右侧 Drawer / ≤720px 底部 Sheet**，与冻结契约一致，**不需要有意偏差**。
   连带 `public/styles/morning.css:658-665` 的 `.drawer.drawer--center.morning-detail-modal`
   与 `.scrim--blur-strong` 规则是**死 CSS**，不要移植（§12 D8）。
9. **早安不继承纸面广场皮肤**：`public/styles/events-plaza.css:10-14` 的 ink/paper/`--accent`
   只给 `.events-page/.outreach-page/.community-view/.materials-page`；`:3-7` 只给
   `.morning-view` 令牌与 `font-family`。`web/app/styles/plaza.css:23` 的 `.plaza-surface`
   别名清单同样**不含** `.morning-view`。早安是**跟随主题**（`--bg-base`/`--surface`/`--accent`）
   的页面，不是纸面页；且早安**不在 `.plaza-frame` 里**（全家族无该 wrapper），
   所以 frame 内的 padding / 44px 按钮 / 2px focus ring 规则都不适用（§7、§8）。

## 1. 证据源（原生，只读）

| 文件 | 行数 | 本规格引用的符号 |
| --- | --- | --- |
| `public/app/main.js` | 400+ | `defineRoutes` 路由表 `:142-205`（morning `:154-157`）、`portalPage` `:71`、`requirePortalSession` `:129-133`、`renderer` `:233-302`、遥测 `:240,251,275,290,375,389,391` |
| `public/app/core/router.js` | 230+ | `matchRoute` `:104-115`（params `decodeURIComponent`）、`navigate` `:121-137`、`redirect` `:139-141`、`resolve` 的 `context.query/params` `:143-176`、`patchQuery` `:213-223`（morning 未用） |
| `public/app/portal/navigation.js` | 16 | `PORTAL_NAV[2]` `:4`（内建广场/同伴/heart）、`portalSection` `:12` |
| `public/app/portal/shell.js` | 253 | `PORTAL_PREFETCH` `:27-34`、`PORTAL_MODULES` `:35-40`、`warmPortal` `:41-44`、`createShell` `:47+`、`outlet#main` `:57`、mobile dock `:59-63` |
| `public/app/portal/pages/morning.js` | 113 | `morningPage` `:16-113` |
| `public/app/portal/pages/morning-plaza.js` | 198 | `cardNode` `:16-62`、`openMorningCardDetailModal` `:64-102`、`morningPlazaPage` `:104-198` |
| `public/app/portal/pages/morning-card-detail.js` | 151 | `morningCardMetadata` `:18-32`、`buildMorningCardDetail` `:34-102`、`morningCardDetailPage` `:104-151` |
| `public/app/portal/pages/morning-invite-feedback.js` | 49 | `morningInviteFeedbackPage` `:7-49` |
| `public/app/portal/pages/morning-received-comments.js` | 130 | **未注册**，`morningReceivedCommentsPage` `:13-130`（死代码，见 §0.3） |
| `public/app/portal/morning-form.js` | 362 | `CAMPUS_OPTIONS` `:17`、`TAG_PRESETS` `:18`、`STATUS_TONE` `:19-25`、`parseMorningTags` `:27-32`、`morningStatusBadge` `:34-36`、`morningIdentityPanel` `:38-55`、`morningCardSummary` `:57-68`、`buildMorningSignupForm` `:70-362` |
| `public/app/portal/morning-drawer.js` | 144 | `openMorningSignupDrawer` `:10-144`、`withdraw` `:107-130` |
| `public/app/portal/morning-invitation.js` | 159 | `redirectToCardSignup` `:14-22`、`openMorningInviteDrawer` `:24-118`、`openInviteFeedbackModal` `:120-159` |
| `public/app/portal/morning-comments.js` | 409 | `reportStatusMeta` `:17-25`、`openMorningReportDrawer` `:58-126`、`openMorningCommentDetail` `:128-167`、`morningReceivedCommentRow` `:169-181`、`buildMorningOwnerCommentsPanel` `:183-225`、`buildMorningCommentsPanel` `:227-409`（**全部死代码**） |
| `public/app/portal/plaza-layout.js` | 25 | `plazaHeader` `:6-18`、`serviceFlow` `:20-25`（morning 未用） |
| `public/app/portal/auth-gate.js` | 90 | `loginHref` `:29-31`、`loginRequiredPanel` `:38-58`、`redirectIfAuthError` `:86-90` |
| `public/app/core/api.js` | 700+ | `morningApi` `:657-672`、权限投影 `:163` |
| `public/app/ui/primitives.js` | 600+ | `pageHead` `:560-575`、`metric` `:580+`（morning 未用） |
| `public/styles/morning.css` | 680 | 见 §7/§8 |
| `lib/morning/api.js` | 340 | `validateMorningCardInput` `:69-91`、`toMorningCardView` `:106-128`、`profileState` `:159-178`、`morningRoutes` `:180-340` |
| `lib/morning/plaza.js` | 189 | 见 §3.3 |
| `lib/morning/invitations.js` | 465 | 见 §3.5 |
| `lib/morning/comments.js` | 382 | 见 §3.7（服务端存在、客户端未接） |
| `lib/morning/tags.js` | 104 | 见 §3.6 |
| `lib/morning/shared.js` | 107 | 状态常量与限额，见 §3.1 |
| `lib/morning/revisions.js` | 261 | `toMorningRevisionView`，见 §3.2 |

### 1.1 web 侧地基快照（并发落地，实现前请复核）

- `web/lib/navigation.ts:39` → `MIGRATED_ROUTES = new Set(['/'])`。
  **除 `/` 外全部未迁移**，包括 `/events`、`/outreach`、`/community`、`/me`、`/login`。
  `isMigrated` `:42-45` 只看 path（query/hash 不参与）；`leaveTo` `:53-55` 是唯一逃逸口。
- `web/lib/navigation.ts:33` 的 `portalSection` 与原生 `navigation.js:12` 逐字一致，
  `/morning` 与 `/morning/*` 已归入 `/community` 高亮段。
- 冻结原语入口：`@/components/ui/*`（`overlay` 的 `openDrawer/openSheet/openModal/showMenu`、
  `confirmAction`、`requestText`、`protectDrawerDraft`、`AsyncRegion`/`useAsyncRegion`、
  `DataTable`、`Button`、`Field`、`Segmented`、`ErrorState`、`Badge`、`StatusIndicator`）。
- 图标一律 `shellIcon(name)`（`web/components/shell/icons.tsx`），未知名字回退 `info`；
  `.ico` 15px / stroke 1.6。
- 遥测 `web/lib/telemetry.ts`：`reportTiming`、`timeBrowserPhase(route, phase, task)`、
  `observePageResources()`；phase 白名单
  `api navigation session module render paint resource binary upload image`。

## 2. 路由与 URL 契约

### 2.1 已注册路径（`public/app/main.js:154-157`，逐字）

| path | handler | guard | Next 文件 |
| --- | --- | --- | --- |
| `/morning` | `portal/pages/morning.js` | 无（页内自行门控） | `morning/page.tsx` |
| `/morning/plaza` | `portal/pages/morning-plaza.js` | 无 | `morning/plaza/page.tsx` |
| `/morning/plaza/:cardId` | `portal/pages/morning-card-detail.js` | 无 | `morning/plaza/[cardId]/page.tsx` |
| `/morning/invite-feedback` | `portal/pages/morning-invite-feedback.js` | 无 | `morning/invite-feedback/page.tsx` |

**四条都没有 route guard**：`requirePortalSession`（`main.js:129-133`）只挂在
`/materials/reimburse`、`/reimbursements`、`/me`、`/change-password` 上。
morning 的门控全部发生在页面函数内部（§6），因此**未登录也能拿到 200 页面 + 登录面板**，
不是 302。迁移必须保持这一点：不要在 Next 侧加 middleware/redirect 把匿名访客踢走。

`/morning/received-comments`、`/morning/comments`、`/morning/favorites`、`/morning/invitations`
**都不存在**（路由表里没有；收藏夹与邀约列表在 `/me?view=warmth&focus=…`）。
`/console/community/morning`（`main.js:160`）属管理端，不在本规格范围。

### 2.2 路径参数

- `:cardId` 由 `matchRoute` 用 `decodeURIComponent` 解码（`router.js:110`），
  生成侧用 `encodeURIComponent(card.id)`（`morning-plaza.js:22`）。
  id 形如 `MNG-<base36 时间戳>-<6 位大写 hex>`（`lib/morning/api.js:155-157`），
  全大写字母数字与连字符，实际不需要转义，但**两端都必须保留 encode/decode 对称**。
- `morningCardDetailPage` 在 `cardId` 为空串时渲染「名片不存在」空态
  （`morning-card-detail.js:122-125`）。Next 的 `[cardId]` 段不会匹配空串，
  这条分支只在原生 `/morning/plaza/` 尾斜杠被 `matchRoute` 归一时才可能触发；
  React 侧保留一个「id 缺失/解码失败」的兜底空态即可（§4.3）。
- 尾斜杠：`matchRoute` 会 `pathname.replace(/\/+$/,'')`（`router.js:106`），
  即 `/morning/plaza/` 等价 `/morning/plaza`。Next 侧用 `trailingSlash` 默认行为即可，
  不要为此改 `next.config.ts`。

### 2.3 query 参数（全部必须保持可寻址、可书签）

| 路由 | 参数 | 读取处 | 语义 | 默认 | 是否写回 |
| --- | --- | --- | --- | --- | --- |
| `/morning` | `intent=invite` | `morning.js:43` `context.query?.get('intent') === 'invite'` | 严格等于字符串 `invite` 才插入「先准备自己的同行名片」info notice（`:44-49`）。其他值（`Invite`、`1`、空）一律忽略 | 无 notice | 由 `morning-invitation.js:21` `navigate('/morning?intent=invite')` 写入 |
| `/morning` | `updated=<Date.now()>` | **无读取方** | `morning.js:72` 抽屉 `onDone` 里 `navigate('/morning?updated='+Date.now())`，纯粹强制重渲染/破缓存 | 忽略 | 只写不读 |
| `/morning/plaza` | `card=<cardId>` | `morning-plaza.js:194` `context.query.get('card') \|\| ''` | 非空即在首屏 `void load()` 之后立刻 `openMorningCardDetailModal(requestedCard)`（`:195-196`），**与列表加载并行**，不等列表 | 不打开抽屉 | **不写回**：点卡片不改 URL（`:25-28`），关抽屉不清 query |
| `/morning/invite-feedback` | `token=<token>` | `morning-invite-feedback.js:8` | 缺失 → error notice「缺少邀约反馈令牌，请从邮件中的完整链接重新打开。」（`:25-28`），不发请求 | 报错 | 邮件链接外部写入（`lib/morning/invitations.js`） |

**没有 hash 契约**：morning 家族任何模块都不读 `location.hash`，也不调用
`patchQuery`/`buildPath`（已 Grep 确认）。`/me?view=warmth&focus=…` 的 `focus` 锚点
（`morning-plaza.js:112-113`）属于 `/me`，由 warmth/me 规格负责，本规格只保证链接原样传出。

### 2.4 状态往返规则（照抄，不要改良）

1. `?card=` 深链：进入 `/morning/plaza?card=X` → 列表骨架 + 详情抽屉同时出现；
   抽屉自行 `GET /api/morning/cards/X`。列表失败不影响抽屉，抽屉失败不影响列表
   （两条独立请求，`morning-plaza.js:80-100` vs `:135-192`）。
2. 抽屉关闭后 URL **仍带 `?card=X`**；此时刷新会再次打开抽屉。这是原生行为，
   迁移保持一致（§11 OQ-3，已由 §12 D5 裁定保持单向）。
3. `intent=invite` 与 `updated=` 可以共存，互不影响；`updated` 值不参与任何逻辑。
4. 广场无筛选/排序/分页参数，`GET /api/morning/cards` 也不接受 query（§3.3）。
   每日六张由服务端快照决定，客户端不做过滤。
5. 浏览器前进/后退：原生 `navigate` 对「同 path+search」的目标走 `replace` 重解析
   （`router.js:130-133`），所以 `?updated=` 变化会产生新 history 条目。
   React 侧用 `router.replace` 表达同一语义即可，不要 `push` 出多余条目。

### 2.5 出站链接与 strangler 判定（`MIGRATED_ROUTES = {'/'}`）

| 出现处 | href | 目标是否已迁移 | 实现方式 |
| --- | --- | --- | --- |
| `morning.js:21` 浏览同行名片 | `/morning/plaza` | 本家族，随本次迁移一起落地 | 家族内可用 Next `<Link>`；**若主代理尚未把 `/morning*` 加进 `MIGRATED_ROUTES`，一律 `ShellLink`**（它自己判 `isMigrated`） |
| `morning.js:56,102` 去会员中心 | `/me` | 否 | `ShellLink`/`ButtonLink` → 整页 `<a>` |
| `morning.js:72,101` 进入广场 | `/morning/plaza` | 同上 | `ShellLink` |
| `morning-plaza.js:111` 我的名片 | `/morning` | 同上 | `ShellLink` |
| `morning-plaza.js:112` 我的邀约 | `/me?view=warmth&focus=member-warmth-invitations` | 否 | `ShellLink`，query 原样 |
| `morning-plaza.js:113` 我的收藏夹 | `/me?view=warmth&focus=morning-favorites` | 否 | `ShellLink`，query 原样 |
| `morning-plaza.js:114`、`morning-received-comments.js:26` 返回内建广场 | `/community` | 否（兄弟 Agent） | `ShellLink` |
| `morning-plaza.js:22` 卡片 | `/morning/plaza/<id>` | 本家族 | `<a href>` + `onClick` `preventDefault()` 开抽屉（**保留 href 以便中键/复制**） |
| `morning-card-detail.js:111,133` 返回广场 | `/morning/plaza` | 本家族 | `ShellLink` |
| `morning-invite-feedback.js:14` 返回同行广场 | `/morning/plaza` | 本家族 | `ShellLink` |
| `auth-gate.js:53`、`morning-drawer.js:27` 登录 | `/login?next=<encodeURIComponent(pathname+search)>` | 否 | `ShellLink`；`next` 必须含 query（`loginHref` `:29-31`） |
| `morning-drawer.js:28` 先去注册 | `/register` | 否 | `ShellLink` |
| `morning-drawer.js:49` 去会员中心 | `/me` | 否 | `ShellLink` |
| `morning-invitation.js:21` 先完善名片 | `/morning?intent=invite` | 本家族 | 家族内导航；未加入 Set 前用 `leaveTo()` |
| `morning-drawer.js:96` 进入广场（收据页脚） | `/morning/plaza` | 本家族 | 先 `drawer.close()` 再导航 |
| `morning-received-comments.js:59` 去报名/查看报名状态 | `/morning` | 本家族 | 死代码，不实现 |

**没有任何 morning 出站链接指向 `/`**，所以当前 `MIGRATED_ROUTES` 下全部是整页 `<a>`。
禁止 `router.push('/community')`、`<Link href="/me">` 这类写法（`NOTES.md` §9/§11.6）。

## 3. 数据契约

### 3.0 传输层（不可自行发明）

- 全部走 `web/lib/api.ts` 的 `request<T>(path, options)`（`:178`）。它铸 `clientTrace`、
  带 `X-Client-Trace-ID`、处理 CSRF、`401` 时 `setSession(null)`（`web/lib/api.ts:173`），
  抛 `ApiError`（`:24-53`，`isAuth=401 / isForbidden=403 / isConflict=409 /
  isRateLimited=429 / isOffline=status 0`）。原生同名字段见 `public/app/core/api.js:13-38`。
- **只在浏览器里取数**（`NOTES.md` §5）：页面是 client 组件 + `useAsyncRegion`，
  SSR 只输出壳与骨架。不要自造 SSR fetch helper。
- 会话 hydration：`refreshSession()` → `GET /api/auth/session`
  （原生 `core/api.js:353-360`，web `lib/api.ts:220-221`）。
  原生 router 在渲染 morning 页前**一定**先跑 `ensureSession`
  （`main.js:231` 的 `publicFirstPaint` 白名单不含 `/morning*`，故 `:238-241` 走 session 阶段）。
  React 侧沿用：未拿到会话前不渲染业务数据。
- 原生 `morningApi` 全表（`public/app/core/api.js:657-672`）就是本家族的客户端 API 面；
  **没有 comments 三员**（见 §3.7）。`request` 的 body 一律 JSON，
  `addFavorite/removeFavorite/withdrawCard` 显式传 `body:{}`（`:663-664,671`），
  迁移必须保留空对象 body，否则服务端 `readJsonObject` 分支行为不同。
- 权限投影：`/api/morning/*` 归 `community` scope（`core/api.js:163`），
  但 portal 侧只用 `requirePortalSession` / `requirePortalWrite`，不需要 console 权限。

### 3.1 `GET /api/morning/card` — 我的报名状态

调用方：`morning.js:35`、`morning-drawer.js:36`（死代码 `morning-received-comments.js:44`）。
鉴权：`ctx.requirePortalSession`（`lib/morning/api.js:183-186`）；账号缺失 →
`401 {ok:false, code:'login_required', message:'请重新登录后再报名。'}`（`:189-192`）。

响应 `200`（`lib/morning/api.js:212-217`）：

```ts
{
  ok: true,
  profile: {                       // profileState() :159-178，全部 string（缺失为 ''）
    realName: string, studentId: string, gender: string, email: string,
    campus: string, department: string, grade: string, qq: string, wechat: string,
    missing: string[]              // 只可能是 '真实姓名' | '学号' | '性别'（:161-163）
  },
  card: MorningCardView | null,    // 只取 isActiveMorningCardStatus 的那张（:200-201）
  revision: MorningRevisionView | null  // 已发布名片的待审修订（:202-210）
}
```

`MorningCardView`（`toMorningCardView` `lib/morning/api.js:106-128`）：
`id, accountId, realName, studentId, gender, department, grade: string`；
`showDepartment, showGrade: boolean`（`'是'` 判定）；
`campus, nickname, note, status, reviewNote: string`；
`interestTags: string[]`（`parseTags` JSON 解析，失败回 `[]`，`shared.js:64-71`）；
`reviewedAt, submittedAt, publishedAt, updatedAt: string | null`（ISO 或空串→`null`）。

> **隐私边界**：`realName / studentId / accountId` 只出现在**本人**的 `/api/morning/card`。
> 广场列表与详情视图（§3.3/§3.4）**不含**这些字段。React 端不要把 card view 直接
> 透传给广场组件，也不要把 `profile.realName` 渲染进任何公开区块
> （`morningIdentityPanel` 只在报名表单内，文案明写「仅本人和管理员可见」，`morning-form.js:44`）。

状态词表（`lib/morning/shared.js:10-17`）：`待审核 / 已发布 / 需修改 / 已拒绝 / 已退出 / 已删除`。
`已下架` 是 legacy，服务端 `normalizeMorningCardStatus` 会归一成 `已退出`（`shared.js:52,77-80`）；
`isActiveMorningCardStatus` 把 `已退出/已删除/已下架` 视为非活跃（`:53-57,73-75`）。
客户端 `STATUS_TONE`（`morning-form.js:19-25`）只覆盖 `待审核/需修改=warning`、
`已发布=success`、`已拒绝=error`、`已下架=neutral`，**`已退出` 落到 `|| 'neutral'`**（`:35`）。
`morningStatusBadge(status)` 对空值回退 `待审核`。

`MorningRevisionView`（`lib/morning/revisions.js:47-71`）：
`id, version:number, cardId, accountId, realName, studentId, gender, nickname, campus,
department, grade, showDepartment:boolean, showGrade:boolean, interestTags:string[],
note, status（默认 '待审核'）, reviewNote, reviewedBy, reviewedAt|null, submittedAt|null, updatedAt|null`。
修订状态词表 `shared.js:36-41`：`待审核/需修改/已拒绝/已通过`。

### 3.2 `POST /api/morning/card` — 报名 / 重新提交 / 提交更新

调用方 `morning-form.js:339-347`（`morningApi.submitCard`，`core/api.js:670`）。
鉴权 `ctx.requirePortalWrite`（`lib/morning/api.js:184-185`）+ 限流
`enforcePublicLimit(req,'morning-card',10,accountId)`（`:251`）。

请求体（逐字，`morning-form.js:340-346`）：

```ts
{ nickname: string, campus: '鼓楼'|'仙林'|'苏州'|'浦口', interestTags: string[],
  note: string, showDepartment: boolean, showGrade: boolean, consent: true }
```

服务端校验 `validateMorningCardInput`（`lib/morning/api.js:69-91`）：
`consent !== true` → 400「必须确认自愿报名并接受人工审核。」；
`nickname` 非空、≤40（`NICKNAME_MAX_LENGTH` `:31`）、禁换行与控制字符（`cleanText` `:34-45`）；
`campus` 必须命中四选项（`MORNING_CAMPUS_OPTIONS` `shared.js:18`）；
`interestTags` 至少 1、最多 5（`MORNING_INTEREST_TAG_LIMIT` `shared.js:19`）、
单个 ≤5 字（`TAG_MAX_LENGTH` `:32`）、去重（`normalizeInterestTags` `:52-67`）；
`note` 可空、≤100（`MORNING_NOTE_MAX_LENGTH` `shared.js:20`）、**允许换行**。
`showDepartment/showGrade` 严格 `=== true`，且服务端还会与账号资料交集
（`cardRowFromInput` `:139-140`：资料为空则强制 `'否'`）。

响应分支：

| 情况 | 状态码 | payload | 证据 |
| --- | --- | --- | --- |
| 首次报名 | `201` | `{ok:true, card, message:'报名已提交，等待管理员审核。'}` | `api.js:327-334` |
| 退回/拒绝后重新提交（同一张 active 名片） | `200` | `{ok:true, card, message:'报名信息已更新，等待管理员审核。'}` | 同上 |
| 退出后重新报名 | `201` | `{ok:true, card（新 id）, message:'已重新报名，将使用一张新名片。'}` | `:310-314,332` |
| 已发布名片提交更新 | `202` | `{ok:true, pendingReview:true, card（原样）, revision, message:'名片更新已提交管理员审核，通过后会更新广场展示。'}` | `:282-307` |
| 资料不全 | `409` | `{ok:false, code:'profile_required', message:'请先在会员中心补全…。', missing:string[]}` | `:253-259` |
| 账号被拉黑 | `403` | `{ok:false, code:'morning_account_blacklisted', message:'该账号已被管理员拉黑，暂时不能报名或重新提交。'}` | `:269-277` |
| 字段非法 | `400` | `{ok:false, message, field?}` | `cleanText`/`normalizeInterestTags` |
| 超限 | `429` | 限流投影 | `:251` |

`pendingReview === true` 是「更新已提交」与「报名已提交」两套文案的唯一开关
（`morning.js:87,91,95`、`morning-drawer.js:78,81,85,89`、`morning-form.js:348`）。
**不要**用 HTTP 202 之外的信号推断它，也不要把 202 当失败。

### 3.3 `POST /api/morning/card/withdraw` — 退出计划

`morningApi.withdrawCard()`，`body:{}`（`core/api.js:671`），调用方 `morning-drawer.js:116`。
`requirePortalWrite` + `withMorningCardLock(accountId)`（`lib/morning/api.js:222`）。
成功 `200 {ok:true, card（status='已退出'）, message:'已退出早安晚安计划。'}`（`:238-245`）；
无 active 名片 `404 {ok:false, message:'尚未报名早安晚安。'}`（`:227`）。
退出会清空审核意见/审核人/审核时间/发布时间（`:229-236`）。

### 3.4 `GET /api/morning/cards` — 同行广场（每日六张）

调用方 `morning-plaza.js:140`。**不接受任何 query**（`lib/morning/plaza.js:78-84` 只匹配路径）。
鉴权 `requirePortalSession`；限流 `morning-plaza-read` 120（`:86-89`）。

响应 `200`（`plaza.js:177-188`）：

```ts
{
  ok: true,
  source: 'seatable:早安晚安名片表',
  viewer: { canBrowse: true, canInvite: boolean, cardStatus: string | null },  // toMorningPlazaViewer :68-76
  stats: { published: number, total: number, snapshotDate: 'YYYY-MM-DD', sort: 'daily_random' },
  cards: PlazaCardView[]
}
```

`PlazaCardView`（`toMorningPlazaCardView` `plaza.js:28-45`）：
`id, nickname, gender, campus: string`；
`department: string`（`展示院系 !== '是'` 时为 `''`）；
`grade: string`（`展示年级 !== '是'` 时为 `''`，否则优先取外部年级源 `sourceGrade` `:20-26`）；
`interestTags: string[]`；
`notePreview: string`（>80 字时截到 79 字 + `…`，`MORNING_PLAZA_NOTE_PREVIEW_LENGTH=80` `:16,39-41`）；
`hasMoreNote: boolean`；`publishedAt: string | null`。
**没有** `note`、`status`、`realName`、`studentId`、`accountId`、`reviewNote`。

`viewer.canInvite` = 本人有 active 且 `已发布` 的名片（`:73`）；
`cardStatus` = 本人 active 名片的归一状态或 `null`（`:74`）。

选片规则（服务端，客户端不参与）：排除本人名片、只留 `已发布`、
按 `发布时间` 倒序 + `名片ID` 字典序（`:158-162`），再交给
`morningPlazaSnapshotStore.getOrCreate(accountId, shanghaiDate(), ids)`（`:166-171`）。
每日上限 6（`plaza-snapshot-store.js:6`），按**账号 + 北京时间日期**持久化在 SQLite，
优先未展示过的新片，不足 6 张时用历史片补齐（`:30-37`），保留 7 天（`:87`）。
`stats.published` 与 `stats.total` **都等于当日快照张数**，不是全站总数（`:182-183`）。

失败：`503 {ok:false, code:'plaza_snapshot_unavailable', message:'同行广场今日名片暂不可用。'}`（`:163-164`）；
`503 {ok:false, code:'plaza_favorites_unavailable', message:'名片收藏暂不可用。'}`（`:100-101`，
收藏存储缺失时**列表请求也会失败**，这是一个真实的耦合缺陷，见 §11 OQ-6 / §12 D11）。

### 3.5 `GET /api/morning/cards/:cardId` — 名片详情

调用方 `morning-card-detail.js:129`（整页）与 `morning-plaza.js:80`（抽屉）。
路径参数校验：非空、≤200 字符、不含 `/ \ ` 与控制字符，否则
`400 {ok:false, code:'invalid_card_id', message:'名片编号格式不正确。'}`（`plaza.js:91-98`）。

响应 `200 {ok:true, viewer, favorite:boolean, card: PlazaDetailView}`（`plaza.js:150-155`）。
`PlazaDetailView`（`:47-60`）= `PlazaCardView` 去掉 `notePreview/hasMoreNote`，换成完整 `note: string`。
`favorite` 来自 `store.listFavorites(accountId).includes(cardId)`。
`404 {ok:false, code:'card_not_found', message:'名片不存在或尚未通过审核。'}`（`:153`）——
**自己的名片也返回 404**（`findViewableCard` 排除 `accountId`，`:62-66`）。
整页把 `error.code === 'card_not_found'` 的 notice 标题换成「名片不可用」
（`morning-card-detail.js:132`），抽屉不换标题（`morning-plaza.js:99`）。

### 3.6 收藏夹

| 端点 | 方法 | body | 响应 | 证据 |
| --- | --- | --- | --- | --- |
| `/api/morning/favorites/:id` | POST | `{}` | `200 {ok:true, favoriteIds:string[]}`；`404 card_not_found`「只有已发布的他人名片可以收藏。」 | `plaza.js:121-131`，`core/api.js:663` |
| `/api/morning/favorites/:id` | DELETE | `{}` | `200 {ok:true, favoriteIds:string[]}`（幂等，不校验名片存在） | `plaza.js:123-125`，`core/api.js:664` |
| `/api/morning/favorites` | GET | — | `200 {ok:true, favorites:PlazaCardView[]}`（按收藏顺序，过滤已下架/本人） | `plaza.js:103-119`，`core/api.js:662` |

写操作走 `requirePortalWrite`（`plaza.js:86`）。客户端调用点：
`morning-card-detail.js:143-144` 与 `morning-plaza.js:87-88`，两处都是
`onFavoriteChange(shouldFavorite)` → `await add/remove` → `return shouldFavorite`。
**响应里的 `favoriteIds` 被丢弃**，本地乐观状态由返回值决定；失败时
`reportError(error,'收藏操作未完成')`（`morning-card-detail.js:56`）且 `isFavorite` 不变。
GET 列表只被 `/me` 使用（`morning-plaza.js:113` 的链接目标），本家族不请求它。

### 3.7 兴趣标签

| 端点 | 方法 | body | 响应 | 证据 |
| --- | --- | --- | --- | --- |
| `/api/morning/tags` | GET | — | `200 {ok:true, tags:string[]}`：15 个预设在前，后接状态 `启用` 的自定义词条，大小写不敏感去重 | `tags.js:6-9,35-49,83-86`，`core/api.js:665` |
| `/api/morning/tags` | POST | `{tag:string}` | `201 {ok:true, tag}`；`400 tag_required / tag_too_long / invalid_tag`；限流 `morning-tag` 20 | `tags.js:15-25,88-103`，`core/api.js:666` |

预设 15 项逐字（`tags.js:6-9` 与 `morning-form.js:18` **完全一致**）：
`摄影 跑步 读书 音乐 桌游 旅行 电影 编程 羽毛球 公益 健身 动漫 咖啡 博物馆 志愿`。
客户端 `morningApi.tags()` 失败**静默忽略**（`morning-form.js:255` `.catch(() => {})`），
`createTag` 失败只 `notify.warning('标签库暂未同步', …)`（`:208`），不阻断报名。
提交报名时服务端还会 `ensureMorningTags`（`lib/morning/api.js:320`），
所以新建词条即使 POST 失败也可能随报名落库。

### 3.8 好友邀约

**发出**：`POST /api/morning/cards/:id/invitations`，body `{message:string}`
（`morning-invitation.js:75-77`，客户端先 `.trim()`；`core/api.js:667`）。
`requirePortalWrite`（`invitations.js:443`）+ 限流 `morning-invite` 10（`:145`）。
`message` ≤200（`MORNING_INVITE_MESSAGE_MAX_LENGTH` `shared.js:35`）、禁控制字符、**可为空**
（`cleanInviteMessage` `:81-96`）。

| 结果 | 状态码 | code / message | 证据 |
| --- | --- | --- | --- |
| 成功 | `201` | `{ok:true, invitation:InvitationView, message:'邀约邮件已发送。'}` 或 `'邀约已记录，但邮件暂时未发送成功。'` | `:259-263` |
| 本人名片未发布 | `403` | `morning_card_required`「先完成早安晚安报名并发布名片，才能发起邀约。」 | `:164-166` |
| 目标名片不可见 | `404` | `card_not_found`「名片不存在或尚未通过审核。」 | `:167-168` |
| 对方无邮箱 | `409` | `recipient_email_missing` | `:176-178` |
| 本人无邮箱 | `409` | `inviter_email_missing` | `:179-181` |
| 当日已满 3 个 | `429` | `morning_invite_daily_limit`「每个账号每天最多发出 3 个邀约，今天的名额已用完，请明天再来（北京时间零点重置）。」 | `:188-191`，`MORNING_INVITE_DAILY_LIMIT=3` `:21`，按 `Asia/Shanghai` 日界 `:23-27` |
| 附言超长/非法 | `400` | `invite_message_too_long` / `invalid_invite_message` | `:81-96` |

`InvitationView`（`toMorningInvitationView` `:112-131`）：
`id, cardId, inviterCampus, inviterAccountId, inviterNickname, inviterEmail（**掩码** `ab***@domain`，`maskEmail` `:74-79`）,
recipientAccountId, recipientNickname, recipientEmail（掩码）, message, status, mailStatus,
expiresAt|null, feedbackAt|null, coordinatorNotifyStatus, createdAt|null`。
`status` 由 `statusOf` 派生（`:104-110`）：`已反馈/已拒绝` 原样，过期 → `已过期`，否则 `已发送`。
`mailStatus` ∈ `待发送/已发送/发送失败`（`:215,248`）。
反馈链接 `${PUBLIC_BASE_URL}/morning/invite-feedback?token=<encodeURIComponent(token)>`（`:202`），
token = `base64url({v:1,id,exp}).HMAC-SHA256`（`:41-48`），TTL 3 天（`shared.js:34`）。
邀约 id 形如 `MNG-INV-<base36>-<hex>`（`:70-72`）。

**读取反馈页**：`GET /api/morning/invitations/feedback/:token`
（`morning-invite-feedback.js:33`，`core/api.js:668`）。`requirePortalSession`，限流 read 60（`:300`）。
`200 {ok:true, invitation:{id, cardId, inviterNickname, recipientNickname, message, status,
createdAt, expiresAt, feedbackAt, card?:PlazaDetailView, inviterEmail?:string}}`（`:311-327`）。
`card` 是**发起人**的已发布名片（`:323-325`）；`inviterEmail` **只在 `status==='已反馈'` 时出现，且是完整邮箱**（`:326`）。

| 失败 | 状态码 | code |
| --- | --- | --- |
| token 签名/哈希不符、secret 缺失 | `410` | `invite_link_invalid` / `invite_secret_missing`，message「邀约链接无效或已过期。」（`:294-297`） |
| 超过 3 天 | `410` | `invite_expired`「该邀约链接已超过 3 天有效期。」（`:305-307`） |
| 登录账号不是收件人 | `403` | `invite_recipient_mismatch`「该邀约不属于当前登录账号。」（`:301-303`） |
| 发起人名片已下架 | `409` | 无 code，message「对方名片暂不可用。」（`:324`） |

**提交反馈**：`POST` 同路径，body `{decision:'accept'|'reject'}`
（`morning-invitation.js:146`，`core/api.js:669`）。`requirePortalWrite`，限流 20（`:300,449-461`）。
`200 {ok:true, invitation（accept 时带完整 inviterEmail）, message:'已同意邀约，并自动记录成功结识。'|'已拒绝邀约。'}`（`:369-380`）；
重复同选择 → `200 {ok:true, alreadyReported:true, invitation, message:'该邀约结果已经记录。'}`（`:334-337`）；
改选择 → `409`「邀约已处理，不能更改选择。」（`:335`）；
并发状态变化 → `409 invite_state_changed`「邀约状态已变化，请刷新后重试。」（`:345-346,358-361`）；
非法 decision → `400`「请选择同意或拒绝邀约。」（`:332`）。
两种决定都会给发起人发通知邮件，失败不回滚（`:279-290`）。

**我的邀约列表**：`GET /api/morning/invitations/mine` → `{ok:true, sent[], received[]}`，
`received` 项在 `已反馈` 时带完整 `inviterEmail`、在 `已发送` 时带 `actionToken`
（`invitations.js:405-433`）。**调用方是 `/me`（`me-birthday.js`），不是本家族**；
`/morning/plaza` 的「我的邀约」按钮只是链接过去（`morning-plaza.js:112`）。

### 3.9 评论：**服务端存在，客户端未接**（不要凭空实现）

服务端 `lib/morning/comments.js:194-200` 注册了：

| 端点 | 方法 | 鉴权 / 限流 | 响应 |
| --- | --- | --- | --- |
| `/api/morning/cards/:id/comments` | GET | `requirePortalSession`，read 120（`:202-209`） | `200 {ok:true, viewer:'owner'\|'member', comments:[], total:number}`（`:243-253`） |
| 同上 | POST | `requirePortalWrite`，`morning-comment` 20（`:256`） | 见下 |
| `/api/morning/cards/:id/comments/:commentId/report` | POST | `requirePortalWrite`，report 20（`:122`） | `200 {ok:true, comment, message:'举报已提交；该评论已退出公开列表，等待管理员处理。'}`（`:182-189`） |

- GET 的可见性分叉：本人名片（`ownerView`）看到除 `已删除` 外全部，投影
  `toMorningOwnerCommentView`（`:84-94`：`id, content, createdAt, status（默认 '可见'）,
  reportStatus, canReport:boolean`）；他人名片只看到 `状态==='可见'`，投影
  `toMorningCommentView`（`:76-82`：只有 `id, content, createdAt`）。按 `createdAt` **升序**（`:247`）。
- POST body（死代码 `morning-comments.js:378-387` 的形状，服务端 `:271-283` 校验）：
  `{content:string(≤300，非空，禁控制字符), sendEmail:boolean, shareStudentId:boolean,
  shareEmail:boolean, shareQq:boolean, shareWechat:boolean, qq:string(≤40), wechat:string(≤60)}`。
  四个 share 开关**只有在 `sendEmail===true` 时才生效**（`:272-275`）。
  无本人已发布名片 → `403 morning_card_required`「先完成早安晚安报名，才能评论。」（`:229-237`）。
- report body `{reason:string}`，非空 ≤500（`MORNING_COMMENT_REPORT_REASON_MAX_LENGTH`
  `shared.js:22`，`cleanReportReason` `:47-62`）。错误：`403 morning_card_required` /
  `403 not_card_owner` / `404 comment_not_found` / `409 cannot_report_own_comment` /
  `409 comment_already_reported` / `409 comment_not_reportable`（`:144-165`）。
  举报状态词表 `待处理/已处理/已驳回`（`shared.js:23-27`）。
- **客户端缺口**：`morningApi` 没有 `comments/createComment/reportComment`
  （`core/api.js:657-672`），`morning-comments.js` 的两个 panel 零 importer，
  `morning-received-comments.js` 零路由。`buildMorningCardDetail` 也不渲染评论
  （`morning-card-detail.js:63-101` 无评论节点）。
  → 本次迁移**默认不实现评论 UI**；若主代理决定复活，必须先补 `lib/api` 侧封装
  并按 §5.6 的冻结契约实现（OQ-2）。

### 3.10 本家族**不**请求的端点（避免误加）

`/api/community/overview`（那是 `/community` 的首屏，`shell.js:31`）、
`/api/auth/account`（`getAccountProfile`，只被死代码评论面板与壳层资料提醒使用，
`core/api.js:411-423`、`shell.js:49`）、`/api/morning/favorites` GET、
`/api/morning/invitations/mine`（`/me`）、`/api/community/morning/*`（管理端）。
壳层的资料补全提醒会自己请求 `/api/auth/account`，页面不要重复请求。

## 4. 模块清单（渲染顺序）

通用规则：

- **任何区块都不得因为数据/媒体缺失而隐藏**（Owner 红线）。缺图渲染占位块，
  缺字段渲染原生同款 fallback 文案（下面逐条列出）。
- 原生 `/morning`、`/morning/plaza/:cardId`、`/morning/invite-feedback` 在页面函数里
  `await` 首个请求后才返回 node，所以**页内没有骨架**，加载态由壳层 splash 文案承担
  （`main.js:239,243`）。只有 `/morning/plaza` 有页内骨架（`morning-plaza.js:132,137`）。
  React 侧统一用 `useAsyncRegion`：**首次加载出骨架**，已有数据时刷新失败保留数据并在下方
  追加可 retry 的错误态（`NOTES.md` §3）。这是有意的改进，不是 parity 破坏。
- 标题层级：`plazaHeader`/`pageHead` 各产出**一个 `h1`**；卡片昵称是 `h2.t-h3`
  （`morning-plaza.js:42`），详情昵称是 `h2.t-h1`（`morning-card-detail.js:79`）。
  抽屉标题在 web host 里是 `h2`（`overlay/host.tsx:100`）。

### 4.1 `/morning`（`morning.js:16-113`）

| # | 区块 | 类名 / 组件 | 内容与逐字文案 | 空 / 错 / 加载 |
| --- | --- | --- | --- | --- |
| 1 | 页头 | `plazaHeader` → `header.discovery-intro.plaza-intro` | eyebrow `早安晚安`；h1 `早安晚安，从认识彼此开始`；description `让同学通过兴趣认识彼此。报名信息经管理员审核后进入广场。`；actions `[浏览同行名片]`(secondary, href `/morning/plaza`)；symbol 图标默认 `heart`（`plaza-layout.js:6,13`） | 常驻。**`meta:[仅注册用户, 好友邀约]` 被 `plazaHeader` 丢弃**（§0.3-4），原生不渲染；React 侧也不要渲染，否则与生产不一致 |
| 2 | 未登录面板 | `loginRequiredPanel` → `section.panel.panel--raised` | notice warning 标题 `这一步需要账号身份`，正文 `报名早安晚安需要先登录活动平台。登录后提交的内容会归属到你的账号，之后可以在会员中心里随时查看审核与处理进度。`；hint `报名后才能创建名片。`；按钮 `登录活动平台`(primary, `lock`, href `loginHref()`)；旁注 `还没有账号？账号由平台管理员发放。`（`auth-gate.js:38-58`） | 未登录时**替换 #3 之后的一切**，且不发任何 morning 请求（`morning.js:26-29`） |
| 3 | 内容容器 | `div.morning-content.stack-6` | — | 登录后常驻 |
| 4 | 邀约意图提示 | `notice` tone info | 标题 `先准备自己的同行名片`，正文 `发起好友邀约需要一张已通过管理员审核的同行名片。先完成报名，审核通过后再回到广场发起邀约。` | 仅 `?intent=invite`（`morning.js:43-49`）；出现在资料/状态分支**之前**，所以资料不全时两条 notice 并存 |
| 5 | 资料不全 | notice warning + 按钮 | 标题 `账号资料未完整`，正文 `报名需要个人资料中的{missing.join('、')}。请先在会员中心补全资料后再回来。`；按钮 `去会员中心完善资料`(primary, `user`, → `/me`) | `profile.missing.length > 0` 时**终止渲染**（`morning.js:50-59`），表单不出现 |
| 6 | 名片状态面板 | `section.panel.morning-card-status` > `.panel__body.stack-4` | 行 1：`morningStatusBadge(card.status)` + `badge(card.campus, accent)`；行 2：`morningCardSummary(card)`（8 行定义列表，见 §4.5）；行 3：notice — `已发布` → tone success 正文 `你的名片已经发布到广场。可以直接编辑资料并提交审核，审核期间原名片继续展示。`，否则 tone info 正文 `你的报名正在等待管理员审核。审核通过后会进入广场。`；行 4：`[编辑资料]`(已发布) / `[管理报名]`(其他) secondary → 打开报名抽屉，`[进入广场]` primary `handshake` + `arrowRight` href `/morning/plaza` | 条件：`card && !['需修改','已拒绝'].includes(card.status)`（`morning.js:61-77`），命中即终止渲染。**`badge(card.campus)` 无条件渲染**，campus 为空串时会出现一枚空 badge（原生 quirk，React 侧建议保留同样结构但用 `未填写校区` 文案需主代理裁定，OQ-7） |
| 7 | 重新提交提示 | notice warning | 标题 `重新提交`，正文 `这张名片之前被退回或拒绝。修改后会重新进入待审核。` | 仅 `card` 存在且状态为 `需修改/已拒绝`（`morning.js:83,109`） |
| 8 | 报名表单面板 | `section.panel.morning-form-panel` > `.panel__body` > `form.morning-form` | 见 §4.5 逐块 | 与 #6 互斥。`.morning-form-panel .morning-form` 被 `morning.css:680` 去掉边框/内距（外层 panel 提供边界） |
| 9 | 提交成功收据 | 替换 #8 的 `.panel__body` 为 `.panel__body.stack-4` | `receipt` 标题 `名片更新已提交审核`(pendingReview) / `报名已提交`；rows `名片编号=submitted.id`、`昵称=submission.revision?.nickname \|\| submitted.nickname`、`状态=待审核`(pendingReview) / `submitted.status`；notice info 正文 `审核期间广场继续展示原名片，审核通过后自动更新。`(pendingReview) / `管理员审核通过后，这张名片才会进入广场。`；actions `[进入广场]` primary `handshake`+`arrowRight` href `/morning/plaza`、`[返回会员中心]` secondary `user` → `/me` | `onSubmitted`（`morning.js:84-105`）。**URL 不变**，只有抽屉路径会写 `?updated=` |
| — | 首屏加载失败 | notice error | 标题 `加载失败`，正文 `error.message \|\| '暂时无法读取报名信息。'` | `morning.js:36-40`；`redirectIfAuthError(error)` 命中 401 → `redirect(loginHref())` 并返回已构建的 node（`auth-gate.js:86-90`）。**原生没有 retry 按钮**；React 用 `ErrorState onRetry`（改进） |

页面标题：`早安晚安报名`（`morning.js:28,37,39,58,76,112`）→ `document.title` 加后缀
`· 南京大学红十字会`（`main.js:302`）。Next 侧用 `generateMetadata` 或 `document.title`
保持同一字符串；**不要**改成「早安晚安」之类的新文案。

### 4.2 `/morning/plaza`（`morning-plaza.js:104-198`）

| # | 区块 | 类名 | 内容与逐字文案 | 空 / 错 / 加载 |
| --- | --- | --- | --- | --- |
| 1 | 页头 | `plazaHeader` | eyebrow `早安晚安`；h1 `同行广场`；description `每天为每位用户更新六张已审核的同行名片；发起好友邀约前，需要先让自己的名片通过审核。`；actions 顺序固定：`[我的名片]`(secondary `user` → `/morning`)、`[我的邀约]`(secondary `mail` → `/me?view=warmth&focus=member-warmth-invitations`)、`[我的收藏夹]`(secondary `heart` → `/me?view=warmth&focus=morning-favorites`)、`[返回内建广场]`(secondary `chevronLeft` → `/community`)；meta 同样被丢弃 | 常驻（`morning-plaza.js:106-117`） |
| 2 | 未登录面板 | `loginRequiredPanel` | `what:'浏览早安晚安广场'`，hint `登录平台账号后即可浏览已审核的同行名片。` | 未登录即终止，不发请求（`:119-122`） |
| 3 | 播报区 | `p.sr-only[role=status][aria-live=polite][aria-atomic=true]` | 成功后 `今日展示 {cards.length} 张同行名片。`（`:151`） | **常驻 DOM**，失败/空态时保持上一次文本（原生不清空） |
| 4 | 列表槽 | `div.stack-5` | 初始 3 × `skeletonBlock('220px')`（`:132`） | 每次 `load()` 都重建骨架（`:137`）——React 侧改为 `useAsyncRegion`：骨架只在首次成功前出现 |
| 5 | 汇总条 | `div.morning-plaza-summary[tabindex="-1"]` | `p.t-secondary` `这里每天只展示六张名片，次日重新抽取。珍惜与你同行的伙伴哦～`；`span.spacer`；`badge('今日 {n} 张', accent)`；`badge('更新于 {stats.snapshotDate \|\| '今天'}', neutral)`；`badge(viewer.canInvite ? '可发起邀约' : '邀约需先审核名片', success\|warning)` | **空态时整条不渲染**（`:152-167` 提前 return）。这不是「因缺数据隐藏板块」，而是原生空态分支本身；React 保持同一分支 |
| 6 | 隐私说明 | `notice` info | canInvite → `这里只展示他人已通过审核的名片，不展示真实姓名、学号、邮箱或联系方式。`；否则 → `浏览不受报名状态限制；发起好友邀约时，平台会先要求你提交自己的名片并等待管理员审核。` | 有卡片时渲染（`:180-185`） |
| 7 | 名片网格 | `section.morning-plaza-grid[aria-label="早安晚安同行名片列表"]` | 每张卡见 §4.2.1；`grid-template-columns: repeat(3,1fr)`、`grid-auto-rows:1fr`、`gap:18px`（`morning.css:195-201`） | 卡片数 = 服务端快照数（0–6），**客户端不补位、不截断** |
| 8 | 空态 | notice info + `emptyState` | notice：canInvite → `你可以浏览全部已审核名片并直接发起好友邀约；名片详情不会显示真实姓名、学号、邮箱或联系方式。`；否则 → `你可以浏览全部已审核名片；发起好友邀约前，需要先提交自己的名片并通过管理员审核。`；emptyState `iconName:'handshake'`、title `暂时还没有可浏览的名片`、description `等更多同学通过审核后，这里会出现他们的同行名片。` | `cards.length === 0`（`:152-167`） |
| 9 | 错误态 | notice error | 标题 `加载失败`，正文 `error.message \|\| '暂时无法打开广场。'` | `:141-145`，**替换骨架**，无 retry 按钮；React 用 `ErrorState onRetry`（改进）。序列守卫 `sequence !== loadSequence` 丢弃乱序响应（`:136,142,146`）→ 直接用 `useAsyncRegion` |
| 10 | 详情抽屉 | `openMorningCardDetailModal` | 见 §4.4 | `?card=` 非空时与列表**并行**打开（`:194-196`） |

页面标题 `早安晚安广场`。

#### 4.2.1 单张名片卡（`cardNode`，`morning-plaza.js:16-62`）

根节点是 **`a.morning-plaza-card`**（不是 button、不是 article），
`href="/morning/plaza/{encodeURIComponent(card.id)}"`，
`aria-label="查看 {card.nickname || '这位同学'} 的名片详情"`，
`click` → `preventDefault()` + 打开抽屉。中键/新标签仍走整页详情路由。

子节点顺序（不可换）：

1. `p.morning-plaza-card__letterhead` 文本 `早安晚安 · 同行信笺`
2. `header.morning-plaza-card__head`
   - `div.__identity`：`span.__avatar[aria-hidden=true]` 文本 `initials(card.nickname)`；
     `div.__title > h2.t-h3` 文本 `card.nickname || '未命名同行'`
   - `card.campus ? badge(card.campus, accent) : badge('未填写校区', neutral)`
3. `morningCardMetadata(card)`（`morning-card-detail.js:18-32`）：
   - `div.__tags`：`[gender, department, grade].filter(Boolean)` 各一个 `span.__tag`
     （**全空时是一个空 div**，不渲染占位文案）
   - `div.__profile.row-2.row-wrap`：`interestTags` 非空 → 每个 `badge(tag, neutral)`；
     空 → `span.t-caption.t-muted` `暂未填写兴趣标签`
4. `p.morning-plaza-card__note` 文本 `card.notePreview || '这位同学还没有留下留言。'`
   （CSS 3 行截断 + `min-height:4.9em`，`morning.css:340-355`）
5. `footer.morning-plaza-card__foot`
   - `div.row-2.row-wrap`：`badge(canInvite ? '可发起好友邀约' : '邀约需先审核名片', accent\|warning, iconName send\|user)` + `badge('已通过审核', success)`
   - `span.t-caption.t-muted`：`card.hasMoreNote ? '点击查看完整留言' : publishedLabel`，
     `publishedLabel = card.publishedAt ? '发布于 ' + relative(card.publishedAt) : '已通过管理员审核'`

`initials`（`core/format.js:186-194`）：空 → `·`；纯 ASCII 且 ≥2 个字母 →
按空白切词取首字母最多 2 个并大写；否则取首字符（中文昵称就是第一个字）。
`relative`（`:69-83`）：<1min `刚刚`；<1h `N 分钟前/后`；<1d `N 小时前/后`；
<30d `N 天前/后`；否则 `zh-CN` `Asia/Shanghai` `yyyy/MM/dd`（`fmtDate` `:8`）。
非法日期 → `—`。

### 4.3 `/morning/plaza/:cardId`（`morning-card-detail.js:104-151`）

| # | 区块 | 内容 | 状态 |
| --- | --- | --- | --- |
| 1 | `pageHead`（`header.pagehead`） | label `早安晚安`；h1 `名片详情`；description `这里展示对方公开的同行名片信息和完整留言。`；actions `[返回广场]`(secondary `chevronLeft` → `/morning/plaza`)；**meta 会渲染**：`badge('注册用户可浏览', neutral)`、`badge('邀约需名片已发布', info)`（`primitives.js:570`） | 常驻 |
| 2 | 未登录面板 | `what:'查看名片详情'`，hint `登录平台账号后即可查看已审核的广场名片。` | 终止渲染（`:115-118`） |
| 3 | id 缺失空态 | `emptyState` `iconName:'inbox'`、title `名片不存在`、description `请返回广场重新选择一张名片。` | `!cardId`（`:122-125`） |
| 4 | 错误态 | notice error，标题 `error.code === 'card_not_found' ? '名片不可用' : '加载失败'`，正文 `error.message \|\| '暂时无法读取这张名片。'`；下方 `[返回广场]`(secondary `chevronLeft`) | `:130-136`，终止渲染 |
| 5 | 隐私说明 | notice info `详情页仍不会展示真实姓名、学号、邮箱或联系方式。` | 成功时常驻（`:139`） |
| 6 | 信笺详情 | `buildMorningCardDetail(payload.card, {favorite, onFavoriteChange, onInvite})`，见 §4.4.1 | 成功时渲染；`onInvite` **不关任何抽屉**（整页没有抽屉），直接 `openMorningInviteDrawer(card,{viewer})`（`:147`） |

页面标题 `${payload.card.nickname || '同行'} · 早安晚安名片`（`:150`），
其余分支统一 `早安晚安名片详情`。

### 4.4 详情抽屉与信笺正文

#### 4.4.1 `buildMorningCardDetail`（`morning-card-detail.js:34-102`）

`article.morning-card-detail.morning-letter`，子节点顺序：

1. `div.morning-letter__top`
   - `p.morning-letter__masthead` `早安晚安 · 同行信笺`
   - `img.morning-letter__postmark` `src="/assets/nju-red-cross-stamp-128.webp"`
     `alt="南京大学红十字会 · 已审核"` `width=64 height=64 decoding="async"`
     （CSS `object-fit:contain`、`rotate(7deg)`，`morning.css:409-416`）
     **这是本家族唯一的位图**。加载失败时原生没有 onerror 分支 → 破图。
     React 侧必须给占位块（`Skeleton variant="block"` 或同尺寸 stamp 占位），
     **不得删除该节点**（Owner 红线）。资产路径属 `/assets/*`，永不迁移，
     dev 由 `preview-site`（3122）提供，不要指向合成后端（`NOTES.md` §5/§7）。
2. `header.morning-card-detail__head`：`span.__avatar[aria-hidden]` `initials(nickname)`；
   `div.__title > h2.t-h1` `nickname || '未命名同行'`；`campus ? badge(campus, accent) : null`
3. `morningCardMetadata(card)`（同 §4.2.1 第 3 项）
4. `section.morning-card-detail__note.morning-letter__body`：
   `p.t-label` `写给愿意认识你的人`；`p` `card.note || '这位同学还没有留下留言。'`
   （`white-space:pre-wrap`，保留换行；`::before` 是装饰性 `“`，`morning.css:463-472`）
5. `p.t-caption.t-muted`：`publishedAt ? '发布于 ' + fullDateTime(publishedAt) : '已通过管理员审核'`
   （`fullDateTime` = `zh-CN` / `Asia/Shanghai` / `dateStyle:'medium', timeStyle:'short'`，`format.js:12,52-55`）
6. `invitationPreview ? null : div.morning-card-detail__actions`
   - 收藏按钮：label `已收藏`(isFavorite) / `加入收藏夹`，variant `secondary`(已收藏) / `primary`，
     iconName `heart`；busy 时 `disabled`（原生）→ React 用 `Button` 异步 busy（`aria-disabled`）
   - `onInvite` 存在时：`[发起好友邀约]` primary `send`

`invitationPreview:true` 只由邀约反馈窗使用（`morning-invitation.js:126`），
此时**不渲染收藏与邀约按钮**，避免收件人反向邀约。

#### 4.4.2 广场详情抽屉（`openMorningCardDetailModal`，`morning-plaza.js:64-102`）

原生调用逐字：`openDrawer({placement:'center', width:720, eyebrow:'早安晚安 · 同行广场',
title:'名片详情', description:'这里展示对方公开的同行名片信息和完整留言。',
surfaceClass:'morning-detail-modal', footer:[spacer, 关闭(ghost)]})`。
**其中 `placement` 与 `surfaceClass` 是死参数**（`overlay.js:119` 不解构它们），
实际渲染 = `>720px` 右侧 `.drawer`（`--drawer-w:720px`）/ `≤720px` 底部 `.sheet`
（`overlay.js:120,139-144`）。类名 `morning-detail-modal` 只是历史命名，**不代表 Modal**。

- body 初始：`notice('正在读取名片详情…', neutral)`（**不是骨架**）
- 成功：`notice('详情弹窗仍不会展示真实姓名、学号、邮箱或联系方式。', info)` + `buildMorningCardDetail`
- 失败：`notice(error.message || '暂时无法读取这张名片。', error, title '加载失败')`，
  **无 retry、无返回广场按钮**（与整页分支不同）
- `onInvite`：`drawer.close()` 然后 `openMorningInviteDrawer(card,{viewer:payload.viewer})`
  —— 先关再开，不是嵌套（`:91-94`）
- `onFavoriteChange`：`await addFavorite/removeFavorite` 后 `return shouldFavorite`
- 抽屉内的信笺有独立皮肤：`public/styles/morning.css:490-497` 的 `.drawer .morning-card-detail`
  把 padding 改成 `24px 24px 24px 34px` 并叠三层渐变（含 31px/32px 的 repeating-linear 横线）。
  web 侧对应「抽屉里的 letter」这一层，选择器要写成 `.morning-letter[data-surface="drawer"]`
  之类的页内类，**不要**依赖 `.drawer` 祖先（web overlay host 的类名归共享层）。

web 侧选型与原生**一致，无偏差**：`openDrawer`（`>720px`）/ `openSheet`（`≤720px`），
不用 Modal。详见 §5.1。

### 4.5 报名表单（`buildMorningSignupForm`，`morning-form.js:70-362`）

`form.morning-form` 子节点顺序（逐字文案）：

1. `morningIdentityPanel(profile)` → `section.morning-identity`
   - `p.t-label` `报名身份`；`p.t-caption.t-muted` `身份信息来自账号资料，仅本人和管理员可见。`
   - `definitionList` 6 行：`真实姓名`(`realName || '—'`)、`性别`(`gender || '—'`)、
     `学号`(`studentId || '—'`)、`学院`(`department || '未填写'`)、`年级`(`grade || '未填写'`)、
     `联系邮箱`(`email || '—'`)
   - **这是唯一展示实名的地方，只在本人报名语境**；广场/详情/邀约预览一律不得出现
2. `div.morning-form__grid`（2 列，≤760px 1 列）
   - `nicknameField`：label `昵称`，required，`maxlength=40`，
     placeholder `其他同学在广场上看到的称呼`，hint `昵称由你填写并公开展示，请不要使用真实姓名。`
   - `campusField`：`segmentedField`，label `校区`，required，
     options `鼓楼 / 仙林 / 苏州 / 浦口`（`morning-form.js:17`），hint `选择你主要活动的校区。`，
     `role='radiogroup'`（`segmented-field.js:23`），根类 `field campus-segmented-field`，
     `aria-invalid` 由 `setError` 切换（`:45-55`），`focus()` 落在第一个 button（`:56`）。
     初值：`card.campus` 命中四选项 → 用它；否则 `profile.campus` 命中 → 用它；否则 `''`（`:80-82`）
3. `div.field`：`p.field__label` `公开资料范围`；`p.field__hint`
   `昵称由你填写；性别固定展示；学院和年级由你决定是否公开。`
   - `showDepartment` checkbox：label `公开展示学院：{department}`（无学院时 `公开展示学院`），
     description 有学院 → `关闭后，广场卡片和详情页都不会返回你的学院。`，
     无 → `账号资料尚未填写学院，暂时无法公开展示。`；
     `checked = Boolean(profile.department) && card?.showDepartment === true`；`disabled = !profile.department`
   - `showGrade` 同构（文案换成年级）
4. `div.field.morning-tags-field`
   - `p.field__label` `兴趣标签` + `span.field__req` `必填`
   - `p.field__hint` `搜索预设标签，或输入后新建词条。最多 5 个，每个不超过 5 字。`
   - `div.morning-tag-picker__selected`：已选 chip（`button[aria-label="移除 {tag}"]` + `span` + `icon('close','ico ico--sm')`），
     空时 `p.t-caption.t-muted` `还没有选择标签`
   - `tagSearch` field：label `搜索或新建标签`，placeholder `输入兴趣标签，例如摄影、跑步`，
     hint `从预设中选择；搜不到时可以新建词条。最多 5 个，每个不超过 5 字。`
   - `div.morning-tag-picker__suggestions`：预设 chip（`button` + `icon('plus','ico ico--sm')` + `span`），
     以及条件出现的 `button.morning-tag-picker__create`（label `新建词条：{query}`，
     >5 字时 label `标签最多 5 个字` 且 `disabled`）
   - `div.row-between`：`span.t-caption.t-muted[aria-live=polite]` `已选择 {n}/5`；
     `p.field__error[role=alert][hidden]`
5. `noteField`：label `留言`，multiline `rows=4`，`maxlength=100`，
   placeholder `写下你希望别人了解的自我介绍、想找的搭子或近期期待。`，
   hint `最多 100 字，审核通过后会出现在名片详情页。`
6. `emailField`：label `通知邮箱`，`readonly`，value `profile.email`，
   hint `使用会员中心已绑定的邮箱；如需修改，请前往会员中心。`
7. notice info 标题 `隐私说明` 正文 `个人名片不会展示任何联系方式。好友邀约只通过校园邮箱发送，不会在广场公开。`
8. `consent` checkbox：label `我自愿报名，并接受管理员审核`，
   description `审核通过后的名片才会进入广场，请遵守友善交流与隐私保护约定。`（**默认不勾选**）
9. `div.morning-form__actions`：`p.t-caption.t-muted` `提交后状态为“待审核”，审核通过后才会进入广场。`
   （弯引号）；`span.spacer`；提交按钮 label `提交更新审核`(card 已发布) /
   `重新提交报名`(card 存在但非已发布) / `提交报名`(无 card)，primary，`arrowRight`，`iconMotion:'nudge'`

`morningCardSummary(card)`（`:57-68`）8 行定义列表，用于状态面板与抽屉：
`昵称`(`nickname||'—'`)、`性别`(`gender||'—'`)、
`学院`(`showDepartment ? department||'未填写' : '不公开'`)、
`年级`(`showGrade ? grade||'未填写' : '不公开'`)、
`兴趣标签`(`interestTags.join('、') || '未填写'`)、`留言`(`note||'未填写'`)、
`提交时间`(`submittedAt||'—'`，**原始 ISO 字符串，未格式化**，原生 quirk）、
`审核意见`(`reviewNote||'—'`)。

### 4.6 `/morning/invite-feedback`（`morning-invite-feedback.js:7-49`）

| # | 区块 | 内容 | 状态 |
| --- | --- | --- | --- |
| 1 | `pageHead` | label `早安晚安 · 好友邀约`；h1 `邀约反馈`；description `查看对方的同行名片，选择同意或拒绝好友邀约。`；actions `[返回同行广场]`(secondary `chevronLeft` → `/morning/plaza`)；meta `badge('仅用于活动统计', neutral)`、`badge('链接有效期 3 天', info)` | 常驻 |
| 2 | 未登录面板 | `what:'提交邀约反馈'`，hint `请使用收到邀约邮件的账号登录，反馈结果只会记录在该账号下。` | 终止（`:18-24`） |
| 3 | 缺 token | notice error 标题 `链接不完整` 正文 `缺少邀约反馈令牌，请从邮件中的完整链接重新打开。` | `!token`（`:25-28`），**不发请求** |
| 4 | 校验中 | `div.morning-content.stack-5` 内 notice neutral `正在校验邀约链接…` | 首屏（`:30`）；React 用骨架 + 同一文案 |
| 5 | 校验成功 | notice info `这是南大红会「早安晚安」好友邀约，请在窗口查看名片并处理。` + `[查看邀约]`(primary) → 重新打开反馈窗；**并立即自动打开反馈窗**（`:35-39`） | 窗被关掉后，这个按钮是唯一的重新入口 |
| 6 | 校验失败 | notice error 标题 `无法读取邀约` 正文 `error.message \|\| '邀约链接无效或已过期。'` | `:40-47`，无 retry |

页面标题 `邀约反馈`（所有分支）。

#### 4.6.1 反馈窗（`openInviteFeedbackModal`，`morning-invitation.js:120-159`）

原生 `openDrawer({placement:'center', width:680, eyebrow:'南京大学红十字会 · 早安晚安',
title:'新的好友邀约', description:'查看对方的同行名片，按自己的意愿选择是否认识。'})`。
`buildMorningCardDetail` 是**动态 import**（`:121`），React 侧用 `next/dynamic` 或直接 import
（同一 chunk 内即可，不要为此造 suspense 边界）。

body 三分支：

| 分支 | 条件 | 内容 |
| --- | --- | --- |
| 已同意 | `invitation.status === '已反馈'` | 信笺（`invitationPreview:true`）+ notice success `已同意邀约，平台已自动记录双方成功结识。你可以通过以下邮箱联系对方。` + `receipt` 标题 `对方邮箱` rows `[['邮箱', inviterEmail \|\| '暂不可用']]` |
| 已拒绝 | `invitation.status === '已拒绝'` | 仅 notice neutral `你已拒绝这次邀约。`（**不渲染信笺**） |
| 待处理 | 其他 | 信笺 + （`message` 非空时）notice neutral `邀约附言：{message}` + notice info `同意后才会显示对方邮箱，并自动记录成功结识；同意或拒绝都会邮件通知发起人。` |

`invitation.card` 缺失时用 notice warning `对方名片暂不可用，请稍后重试。` 替代信笺（`:126-127`）。
footer：终态 → `[关闭]`(secondary)；待处理 → `[拒绝邀约]`(secondary) + `[同意邀约]`(primary)，
**没有 spacer，拒绝在左、同意在右**（`:140`）。

`decide()`：`busy` 重入守卫 + 两个按钮 `disabled`（React 改 `aria-disabled`）；
`reject` → `drawer.close()` + `notify.success('已拒绝邀约')`；
`accept` → `setBody(acceptedBody(payload.invitation))` + `setFooter([关闭 secondary])` + `notify.success('已同意邀约')`；
失败 → `reportError(error,'邀约处理未完成')`，窗保持打开；`finally` 解除 busy。
`alreadyReported:true` 的 200 走同一成功路径，无额外文案。

### 4.7 报名抽屉（`openMorningSignupDrawer`，`morning-drawer.js:10-144`）

原生 `openDrawer({placement:'center', width:760, eyebrow:'内建广场 · 早安晚安',
title:'报名同行名片', description:'填写兴趣与简介，审核后认识志趣相投的同学。',
footer:[关闭 ghost]})`，body 初始 notice neutral `正在读取报名信息…`。

分支顺序（**互斥，命中即返回**）：

1. 未登录 → notice warning 标题 `需要账号身份` 正文 `报名需要先登录活动平台。`
   + `[登录活动平台]`(primary `lock` href `loginHref()`) + `[先去注册]`(secondary href `/register`)
2. `GET /api/morning/card` 失败 → notice error 标题 `加载失败` 正文 `error.message || '暂时无法读取报名信息。'`
3. `profile.missing.length` → notice warning 标题 `账号资料未完整`
   正文 `报名需要个人资料中的{missing.join('、')}。请先在会员中心补全资料。`
   + `[去会员中心]`(primary `user` href `/me`)
4. `status==='已发布' && startEdit` → 直接 `showForm(card)`
5. `status==='已发布' && !startEdit` → `morningCardSummary(card)` +
   （`payload.revision` ? notice warning `你提交的名片更新正在等待管理员审核。审核通过前，广场继续展示当前版本。`
   : notice info `可以直接编辑资料并提交审核，审核通过后自动更新广场名片。`）+ `setFormFooter()`
6. 其他 → `showForm(status ∈ {已退出, 已下架} ? null : card)`

`setFormFooter({editing})`：
`[退出计划]`(danger `close`) 当 `currentCard && !['已退出','已下架'].includes(status)`；
`[编辑资料]`(primary `edit`) 当 `status==='已发布' && !editing`；
然后 `spacer` + `[关闭]`(ghost)。

`showReceipt(card,result)`：`receipt` 标题 `名片更新已提交审核`/`报名已提交`，
rows `名片编号 / 昵称(result.revision?.nickname || card.nickname) / 状态(待审核 | card.status)`；
notice info `审核期间广场继续展示原名片；审核通过后自动更新，无需退出计划。`(pendingReview) /
`管理员审核通过后，这张名片才会进入广场。`；
footer `[进入广场]`(primary `handshake`+`arrowRight`，先 close 再 `navigate('/morning/plaza')`) +
spacer + `[完成]`(ghost，close + `onDone()`)。

`withdraw()`：`confirmAction({title:'退出早安晚安计划？',
description:'退出后报名信息不再在会员中心显示，重新报名会从空白名片开始。',
confirmLabel:'确认退出', tone:'danger'})` → `runWithLoading` 包 `withdrawCard()` →
`notify.success('已退出计划', result.message)`；body 换成 `receipt` 标题 `已退出计划`
rows `名片编号 / 状态` + notice neutral `重新报名时会从一份空白名片开始。`；
footer `[完成]`(primary)。失败 `reportError(error,'退出失败')`，抽屉保持打开。

### 4.8 邀约抽屉（`openMorningInviteDrawer`，`morning-invitation.js:24-118`）

`viewer.canInvite === false` → **不开抽屉**，`notify.warning('先完善同行名片', …)` +
`navigate('/morning?intent=invite')`，返回 `null`（`:14-28`）。
warning 正文：`cardStatus==='待审核'` → `你的名片正在等待管理员审核，审核通过后即可发起好友邀约。`；
否则 → `提交名片并等待管理员审核通过后，才能发起好友邀约。`

否则 `openDrawer({placement:'center', width:560, eyebrow:'早安晚安 · 好友邀约',
title:'向{card.nickname || "这位同学"}发起好友邀约',
description:'邀请将通过校园邮箱发送给对方，不进入公开广场。'})`，body：

1. notice info 标题 `对方会收到什么` 正文 `邮件会邀请对方查看你的同行名片，并选择同意或拒绝；只有对方同意后，平台才会向其展示你的邮箱。`
2. `messageField`：label `邀约附言`，multiline `rows=4`，`maxlength=200`，
   placeholder `写一句想对对方说的话，可不填。`，hint `最多 200 字。附言只会出现在发给对方的邀约邮件中，不会公开。`
3. notice neutral `每个账号每天最多发出 3 个邀约，北京时间零点重置。邀约处理链接有效期为 3 天。请勿在附言中填写身份证、住址等敏感信息。`

footer：spacer + `[取消]`(ghost) + `[发送好友邀约]`(primary `send` + `arrowRight`)。
成功：`notify.success('邀约已提交', payload.message)`，body 换成 `receipt` 标题 `好友邀约已记录`
rows `邀约编号=payload.invitation.id / 收件人=card.nickname||'对方' / 有效期='3 天'`
+ notice（`payload.message`，tone `mailStatus==='已发送' ? success : warning`）；
footer spacer + `[完成]`(primary，close + `onDone(payload)`)。

### 4.9 评论区块（**当前不存在于任何已注册路由**）

`morning-comments.js` 的两个 panel 与 `morning-received-comments.js` 整页都是死代码（§0.3-2、§3.9）。
若主代理裁定复活，模块顺序必须是：

- 他人名片详情下方：`section.morning-comments` > `header.morning-comments__head`
  （`h3.t-h3` `评论` + `p.t-caption` `已通过审核的同行可以在这里留言。`）→ `div.morning-comments__list`
  → `form.morning-comments__form`（`h3.t-h3` `给这位同学留言` + `p.t-caption`
  `评论会公开显示在名片详情里；邮件选项只影响通知。`）。
- 本人视角：`section.morning-comments.morning-owner-comments`，`h3.t-h3` `我收到的评论` +
  `p.t-caption` `查看名片收到的评论；只有遇到不当内容时，才需要举报。`
- 空态：他人视角 `还没有评论，来写下第一条留言吧。`；本人视角 `暂时还没有人评论你的名片。`
- 加载：notice neutral `正在读取评论…`；错误：notice error `error.message || '评论暂时无法读取。'`
- 独立页 `我收到的评论`：`plazaHeader` + `skeletonRows(5)` + `panel#morning-received-comments`
  （`h2.t-h2` `评论预览`、`p.t-caption` `按收到时间排列，点击任意一条查看完整内容。`、
  `badge('{n} 条', accent|neutral)`）+ 30s 轮询 / focus / visibilitychange 静默刷新与 `dispose`。

**在裁定前不要实现这些区块**，也不要为它们预留空容器（会违反「不隐藏板块」的反向要求：
凭空多出一个原生没有的板块同样是 parity 破坏）。

## 5. 交互清单

### 5.0 通用反馈 / busy 契约（原生 → web 映射）

| 原生 | 证据 | web 对应 | 不可违反的点 |
| --- | --- | --- | --- |
| `runWithLoading(node, task)` | `primitives.js:92-105`：`dataset.loading` 重入守卫 + `aria-busy` + **`disabled=true`** | `Button` 异步 `onClick` 自动 busy（`button.tsx:79-97`） | **busy 用 `aria-disabled`，不用 `disabled`**（`button.tsx:106-109`），键盘焦点不得在提交中丢失；重入由 `busyRef` 挡 |
| `favoriteButton.disabled = favoriteBusy` | `morning-card-detail.js:41,48-60` | 同上，收藏按钮改 `Button` 异步 busy | 原生这里**真的 disabled**，是缺陷 D4；迁移必须改成 aria-disabled |
| `notify.success/info/warning/error(title, desc)` | `core/toast.js:111-123`；TTL `success 3600 / info 4200 / warning 6000 / error 8000 / neutral 4200`（`:10`）；`MAX_STACK=4`（`:11`）；dedupe key `${tone}:${title}`（`:44`）；`role=alert`(error) / `role=status`(其他)（`:55`）；hover 暂停、离开后 1200ms 关闭（`:94-101`）；关闭按钮 `aria-label="关闭通知"`（`:82`） | **web 侧目前没有任何 toast 原语**（`web/components/**`、`web/lib/**` 零命中 `toast/notify`，`package.json` 无 sonner）→ 地基请求 **R2** | R2 落地前，页面用**内联 `Notice` + `role="status"` 活区**承载同一文案，不得静默丢弃反馈；文案逐字保留 |
| `reportError(error, fallbackTitle)` | `toast.js:141-147`：`AbortError` 静默；`status===0` → 标题 `网络连接中断`；否则 fallbackTitle；正文 `error.message \|\| '请稍后重试，或联系平台管理员。'`；TTL 8000 | `ErrorState`（`error-state.tsx:32-64`，读 `isOffline/isAuth/isForbidden/isRateLimited/status`）+ R2 toast | 5xx 时 `ErrorState` **隐藏服务端细节**（`:33-34`），这是有意的脱敏差异 |
| `shake(node)` | `morning-form.js` 校验失败 | `shake` from `@/lib/motion`（`motion.ts:89`） | reduced-motion 下不动 |
| `confirmAction({...})` | `morning-drawer.js:108-113` | `confirmAction`（`overlay/actions.tsx:83-120`）→ `Promise<boolean>` | 取消/关闭 resolve `false`，**绝不 throw**；只有显式确认才 `true`。原生 `if (!confirmed) return;`（`:114`），**不 throw、不 toast** |
| `redirectIfAuthError(error)` | `auth-gate.js:86-90` | `error.isAuth` → `leaveTo(loginHref())`（`navigation.ts:53`） | `/login` 未迁移 → 必须整页跳出，**不能 `router.push`** |

### 5.1 overlay 选型裁定（**冻结契约优先于原生外观**）

原生六个面全部是 `openDrawer({placement:'center'})`；web 的 drawer **只能右对齐**
（`overlay/host.tsx:44` `align = modal ? 'center' : sheet ? 'bottom' : 'end'`），
没有居中 drawer。按 `NOTES.md:45` 的选型规则重新归类：

| 面 | 原生 | web 裁定 | 理由 |
| --- | --- | --- | --- |
| 报名/编辑名片（`morning-drawer.js:10`） | center drawer 760 | **`openDrawer` width 760**（≥某断点）/ **`openSheet`**（窄屏） | 创建/编辑流程 = Drawer；窄屏同类流程 = Sheet |
| 名片详情（`morning-plaza.js:64`） | center drawer 720，`surfaceClass:'morning-detail-modal'` | **`openDrawer` width 720 / `openSheet`**，**不是 Modal** | 只读浏览 + 两个写操作入口（收藏/邀约），不是不可逆确认。类名 `morning-detail-modal` 是历史命名，**不要据此选 Modal** |
| 发起邀约（`morning-invitation.js:31`） | center drawer 560 | **`openDrawer` width 560 / `openSheet`** | 创建流程 |
| 邀约反馈（`morning-invitation.js:120`） | center drawer 680 | **`openDrawer` width 680 / `openSheet`** | 含不可逆的「同意」，但同意本身不是删除类破坏操作，且窗内还要读信笺 → Drawer。**同意/拒绝的二次确认不需要再套 Modal**（原生没有，别加） |
| 退出计划确认（`morning-drawer.js:106`） | `confirmAction` | **`confirmAction`（= `openModal` width 440，tone danger）** | 唯一符合「Modal 只用于不可逆确认」的面 |
| 对象操作菜单 | **原生没有** | **不引入 `showMenu`/`ObjectMenu`** | 名片卡是链接，不是右键对象；凭空加菜单是 parity 破坏 |

宽/窄屏切换阈值：原生没有（居中抽屉在窄屏也是居中）。web 必须选一个断点，
建议 **`≤960px` 用 Sheet**（与移动 dock 同一档，`shell.css:298`），
`>960px` 用 Drawer。**这是新增裁定，需主代理确认（OQ-4）**。
`openSheet` 不接受 width（`store.ts:219-221` 用默认 480），Sheet 宽度由 CSS 决定。

### 5.2 `/morning` 交互

| 控件 | 触发 | 行为 | 反馈 | 键盘 / 焦点 |
| --- | --- | --- | --- | --- |
| `浏览同行名片`（页头 secondary） | click | `/morning/plaza` | — | 迁移后 `ButtonLink`→`Link`；未迁移则纯 `<a>`（`button.tsx:135-146`） |
| `登录活动平台`（未登录面板 primary `lock`） | click | `loginHref()` = `/login?next=%2Fmorning`（含 search） | — | 整页跳出 |
| `去会员中心完善资料`（primary `user`） | click | `/me` | — | `/me` 未迁移 → 纯 `<a>`/`leaveTo` |
| `编辑资料` / `管理报名`（secondary） | click | `openMorningSignupDrawer({startEdit: status==='已发布', onDone})` | 抽屉内 notice `正在读取报名信息…` | **焦点进抽屉**；关闭还焦点到该按钮（§5.6） |
| `进入广场`（primary `handshake` + `arrowRight`） | click | `/morning/plaza` | — | 同页头链接 |
| 表单提交按钮 | click / Enter | §5.4 校验链 → `POST /api/morning/card` | 成功 toast + 面板换收据；400/409/429 → warning toast `报名未提交`；其他 → `reportError` | busy 期间 `aria-disabled`，焦点留在按钮 |
| 收据 `进入广场` / `返回会员中心` | click | `/morning/plaza` / `/me` | — | **面板 body 被替换** → 原提交按钮已卸载，焦点必须显式落到收据第一个可聚焦元素（原生靠 `main.js:296-300` 的兜底把焦点丢给 `main`，是缺陷 D5） |
| `?updated=<ts>` | 抽屉 `onDone` | `navigate('/morning?updated='+Date.now())`（`morning.js:71`） | 触发整页重取 | 原生**不读**这个值，只当作 cache-buster；React 侧用 `reload()`，URL 写不写需裁定（OQ-5） |

### 5.3 `/morning/plaza` 交互

| 控件 | 触发 | 行为 | 反馈 | 键盘 / 焦点 |
| --- | --- | --- | --- | --- |
| 名片卡 `a.morning-plaza-card` | click | `preventDefault()` → 详情抽屉（`morning-plaza.js:25-28`） | 抽屉 loading notice | **Enter 天然触发 click**；`aria-label="查看 {nickname\|\|'这位同学'} 的名片详情"`（`:23`） |
| 同上 | 中键 / Ctrl+Click / `target=_blank` | 走 `href` 整页详情 | — | **不要 `preventDefault` 掉修饰键点击**：原生只拦左键无修饰的 click（`event.preventDefault()` 在 handler 内无条件执行，但浏览器对 Ctrl/中键不派发 click）→ React 侧同样只在 `onClick` 里拦，`href` 必须保留 |
| 页头 `我的名片` | click | `/morning` | — | — |
| 页头 `我的邀约` | click | `/me?view=warmth&focus=member-warmth-invitations` | — | `/me` 未迁移 → 整页 |
| 页头 `我的收藏夹` | click | `/me?view=warmth&focus=morning-favorites` | — | 同上 |
| 页头 `返回内建广场` | click | `/community` | — | `/community` 未迁移（sibling 负责）→ 整页 |
| 汇总条 `.morning-plaza-summary[tabindex="-1"]` | 程序化 | 原生给它 `tabindex=-1` 但**从不调用 `.focus()`** | — | 保留 `tabIndex={-1}` 作为可编程焦点锚；刷新后是否聚焦需裁定（OQ-5） |
| `p.sr-only[role=status][aria-live=polite][aria-atomic=true]` | 数据到达 | `今日展示 N 张同行名片。` | 屏幕阅读器播报 | **常驻 DOM**，不要在空态/错误态卸载它 |
| `?card=<id>` | 首屏 | 与列表并行打开详情抽屉（`:194-196`） | — | 抽屉关闭后 **URL 里的 `?card=` 不会被清掉**（原生单向）→ 刷新会再次自动打开。React 侧建议关闭时 `router.replace` 去掉该键，**属行为改进，需确认（OQ-3）** |
| 详情抽屉 `收藏` | click | `addFavorite/removeFavorite` → 返回 `shouldFavorite` | 失败 `reportError(error,'收藏操作未完成')`，`isFavorite` 不变 | busy 用 aria-disabled |
| 详情抽屉 `发起好友邀约` | click | **先 `drawer.close()`**，再 `openMorningInviteDrawer(card,{viewer})`（`:91-94`） | `canInvite===false` → warning toast + `navigate('/morning?intent=invite')` | 见 §5.6 焦点链 |
| 详情抽屉 `关闭`（ghost） | click / Esc / 点遮罩 | `requestClose` | — | 还焦点到 invoking 卡片 |

### 5.4 报名表单：校验链与标签选择器

**校验链（`morning-form.js:303-336`）——不是短路，是「全部标记 + 聚焦第一个」**：

进入 `submit()` 先清掉四个错误槽（`:304-307`），然后**五条检查全部执行**，
每条命中都 `setError`/写 `tagError`，并用 `invalid = invalid || …` 记住**第一个**失败控件：

| 顺序 | 条件 | 错误文案 | 记入 invalid |
| --- | --- | --- | --- |
| 1 | `!nickname.trim()`（`:313`） | `请填写昵称` | `nicknameField` |
| 2 | `!campusField.getValue()`（`:314`） | `请选择校区` | `campusField` |
| 3 | `tags.length === 0`（`:315-319`） | `请至少填写一个兴趣标签` | **`tagSearch`**（不是 chip 区） |
| 4 | `tags.some(t => t.length > 5)`（`:320-324`） | `单个兴趣标签不能超过 5 字` | `tagSearch` |
| 5 | `note.trim().length > 100`（`:325`） | `留言不能超过 100 字` | `noteField` |

- `invalid` 非空 → `shake(invalid)` + `invalid.focus()`（无 `focus` 时退到 `invalid.control.focus()`），
  **return，不提交**（`:326-331`）。多个字段同时红是原生真实行为，**不要改成只标第一个**。
- `consent.control.checked === false` → `shake(consent)` +
  `notify.warning('需要确认报名规则','请先勾选自愿报名并接受审核。')`，
  **不设 field error、不 focus**（`:332-336`）。
- 通过 → `runWithLoading(submitButton, () => morningApi.submitCard({...}))`（`:339-347`），
  body 里 **`consent: true` 是硬编码**；服务端仍独立校验
  `body.consent !== true → 400 '必须确认自愿报名并接受人工审核。'`（`lib/morning/api.js:70-72`）。
- 成功 → `notify.success(payload.pendingReview ? '更新已提交' : '报名已提交', payload.message)` + `onSubmitted`（`:348-349`）。
- 失败 → `redirectIfAuthError` → 400/409/429 `notify.warning('报名未提交', error.message)` →
  其余 `reportError(error,'报名未提交')`（`:350-357`）。**抽屉/表单内容必须保留**。

`nickname`/`note` 都有 `maxlength` 属性（`:75,99`），所以第 5 条是防御性分支。
**React 侧 `Field maxLength` 必须同样落到 DOM**（`field.tsx:169,190`）。
`通知邮箱` 用 **`Field readOnly`**（`field.tsx:177-197`，仍是可 Tab 的 `<input>`），
**不要用 `ReadonlyField`**（`field.tsx:237-266` 明确「not in the tab order」，会改变原生 Tab 序列）。

**标签选择器（`morning-form.js:134-255`）**：

| 行为 | 规则 |
| --- | --- |
| 初值 | `card.interestTags` trim + 去空 + `Set` 去重（**区分大小写**），`slice(0,5)`（`:91`） |
| 候选池 | `TAG_PRESETS` **15 个词**（`:18`：摄影/跑步/读书/音乐/桌游/旅行/电影/编程/羽毛球/公益/健身/动漫/咖啡/博物馆/志愿）+ 服务端 `GET /api/morning/tags` 的自定义词；请求失败**静默 `.catch(() => {})`**（`:248-255`），只在 `createTag` 失败时 `notify.warning('标签库暂未同步', error.message \|\| tag)`（`:203-210`） |
| 搜索态 | query 非空 → 在 `availableTags` 里做 **lowercase 子串匹配**、排除已选（lowercase 比较）、`slice(0,8)`（`:165-166`） |
| 空闲态 | `[...libraryTags, ...TAG_PRESETS]` 按 lowercase 去重（保留首次出现）、排除已选、`slice(0,12)`（`:167-173`） |
| 新建按钮 | query 非空 && 无精确匹配 && 未选 → 显示；`query.length > 5` 时 **disabled** 且 label 换成 `标签最多 5 个字`；否则 label `新建词条：{query}`（`:181-194`） |
| Enter | `preventDefault()`；query 为空直接 return；取精确匹配词否则原 query；`persist = !exact`；清空输入；重算候选（`:237-246`） |
| 添加 | 按 `/[,，、\n]+/` 拆分 → trim → 过滤空；**任一词 >5 字 → 整批中止** + `tagError='单个兴趣标签不能超过 5 字'`；lowercase 重复跳过；已满 5 → `notify.info('5 个标签已经填满','可以移除一个标签后再添加。')` 并 return；每成功一个就 `tagError.hidden = true`（`:211-229`） |
| 移除 | chip `button[aria-label="移除 {tag}"]` → splice → `updateTagState()` → **`tagSearch.control.focus()`**（`:230-235`，焦点必须回搜索框，不能掉 body） |
| 计数 | `已选择 {n}/5`，`aria-live="polite"`（`:143,145`） |
| 错误槽 | `p.field__error[role=alert]`（`:142`）；**`updateTagState` 在 `selectedTags.length>0` 时无条件 `hidden=true`**（`:146`）→ 选了标签后「超长」错误也会被清掉，这是原生 quirk（D6），React 侧建议只在「空标签」错误时自动清，**需确认** |
| 持久化 | 新建词 → `rememberTag(tag,{custom:true})` 后 `POST /api/morning/tags`；失败只 warning，**不阻断报名**（标签仍留在本地已选列表，`:226`） |
| 预设 chip | `button.morning-tag-picker__preset` + `icon('plus','ico ico--sm')` + `span`；点击后清空搜索框并重算（`:175-180`） |

**校区控件**：原生 `segmentedField`（`ui/segmented-field.js:6-58`）= `role="radiogroup"` +
`aria-checked` + roving tabindex + Arrow/Home/End（`primitives.js:501-512`），
错误槽 `p.field__error[role=alert]`，`setError` 同时给控件加 `aria-invalid`（`:49`），
`focus()` 落第一个 button（`:56`）。
web `Segmented`（`segmented.tsx:30-131`）语义**完全一致**（含 `role='radiogroup'`、
`aria-checked`、roving tabindex、Arrow/Home/End、`ResizeObserver` 重定位），
但**没有 `error`/`aria-invalid`/`describedBy` 到错误槽的接线**：
`describedBy` 有（`:24,77`），`aria-invalid` 无。
→ 页面自己包一层 `_components/campus-field.tsx`：`p.t-label` + `必填` + `Segmented role="radiogroup" ariaLabel="校区" describedBy={errorId}` + hint + `p[role=alert][id=errorId]`，
并在出错时给 Segmented 根节点设 `aria-invalid`（**用 ref + `setAttribute`，不是 `style` prop**）。
是否需要把 `invalid` 提升为 `Segmented` 的正式 prop → 地基请求 **R5**。

**公开范围 / 自愿报名 checkbox**：web `Checkbox` 是 **Radix `CheckboxPrimitive.Root`**
（`controls.tsx:39-66`，渲染 `button[role=checkbox]`），不是原生 `<input type=checkbox>`。
两个后果必须处理：

1. `fieldSnapshot()` 只扫 `input, textarea, select`（`overlay/draft.ts:28`）→
   Radix 只在**存在 `<form>` 祖先**时才吐 bubble input。草稿守卫**必须**用
   `readExtraState` 显式带上 `campus / selectedTags / showDepartment / showGrade / consent`，
   不能只靠 DOM 快照（否则改了标签/校区却判定为「未修改」）。
2. `disabled`（无学院/无年级时）要透传给 Radix Root；label 文案随 `profile.department` 变化（§4.5-3）。

### 5.5 抽屉 footer 状态机与草稿守卫

报名抽屉 footer 随状态变化（`morning-drawer.js:56-74`，分支入口 `:132-142`）：

| 状态 | footer（从左到右） |
| --- | --- |
| 读取中 | `[关闭 ghost]` |
| 未登录 | body 内两个链接按钮，footer 仍 `[关闭 ghost]` |
| 资料不全 | body 内 `[去会员中心]`，footer `[关闭 ghost]` |
| 已发布 && !editing | `[退出计划 danger close]`（若状态非已退出/已下架）+ `[编辑资料 primary edit]` + spacer + `[关闭 ghost]` |
| 表单态（editing） | `[退出计划 danger]`（若有 card）+ spacer + `[关闭 ghost]`（**`编辑资料` 消失**） |
| 收据态 | `[进入广场 primary handshake+arrowRight]` + spacer + `[完成 ghost]` |
| 退出成功 | spacer + `[完成 primary]` |

**草稿守卫（原生没有 → 迁移必须加，`NOTES.md:50`）**：

- 表单态用 `useDrawerDraft(drawer, { readExtraState, isBusy })`（`draft.ts:99-108`）。
- `readExtraState` 返回 `{ nickname, campus, tags, showDepartment, showGrade, note, consent }`
  的**当前 React state**（不要读 DOM，见 §5.4）。
- `isBusy()` = 提交 in-flight（`Button` 的 busy 之外还要有页面级 ref，因为守卫在 store 层跑）。
- 提交成功 → `guard.markSaved()`；随后 `showReceipt` 换 body，**基线必须重取**，
  否则收据态会被判为 dirty。
- `进入广场` / `完成` 这类**故意离开** → `guard.release()` 后再 `close()`（`draft.ts:89-91`）。
- 退出计划走 `confirmAction`，**它自己是一个 Modal**，会叠在 Drawer 上（§5.6）。
- 读取中 / 未登录 / 资料不全 / 已发布摘要态**不挂守卫**（没有可丢失的输入）。
- `beforeClose` 与 `closeGuard` 都必须 resolve **恰好 `true`**（`store.ts:135-136`）；
  抛错 = 保持打开（`:139-140`）。不要返回 truthy 字符串/对象。

邀约抽屉：`message` 是唯一输入 → 同样挂 `useDrawerDraft`，`readExtraState: () => ({ message })`。
成功后 body 换收据 → `markSaved()`；`完成` → `release()` + `close()` + `onDone(payload)`。
反馈窗：**只读 + 两个决定按钮，不挂草稿守卫**；但 `busy` 期间必须拒绝关闭
（原生靠 `busy` 守卫 + `disabled`，web 用 `setCloseGuard(() => !busyRef.current)`，
返回 `true` 才关）。**同意成功后窗不关**（换 body），所以守卫要在成功后解除。

### 5.6 嵌套 overlay 与焦点（**本节是硬验收项**）

web 的焦点还原由 `store.ts:152-160` + `host.tsx:70-74` 承担：
`mountOverlay` 记录挂载时的 `document.activeElement`（`store.ts:185`），
关闭时 `onCloseAutoFocus` **`preventDefault()` 掉 Radix 的默认还原**，改调 `restoreOverlayFocus`：
trigger 仍连着 → 还给它；否则 → 找**下方最近一个非 menu、非 closing 的 entry**，聚焦其 `#id` 容器。

morning 的三条嵌套链必须逐条验：

1. **报名抽屉 → 退出确认 Modal → 取消**
   Modal 挂载时 `activeElement` 是抽屉里的 `退出计划` 按钮 → 取消后焦点回到该按钮，
   **抽屉仍开，焦点不得掉 `<body>`**。这是 `store.ts:146-151` 注释里点名的回归。
2. **报名抽屉 → 退出确认 → 确认退出**
   `confirmAction` 先 `resolve(true)` 再 `controller.close()`（`actions.tsx:95-100`）→
   Modal 开始退场（`EXIT_MS=240`，`store.ts:86,126`），此时 `entry.closing=true`，
   `restoreOverlayFocus` 会跳过它（`:157`）→ 焦点落到抽屉容器。
   随后抽屉 body 换成「已退出计划」收据、footer 换成 `[完成]`：
   **必须显式把焦点移到 `[完成]`**，否则焦点停在已被替换的 body 容器上。
3. **详情抽屉 → 发起邀约抽屉**
   原生是**先关再开**（`morning-plaza.js:92-93`），不是嵌套。
   关详情时 `restoreOverlayFocus` 把焦点还给卡片 `<a>`；紧接着开邀约抽屉，
   `mountOverlay` 记录的 trigger 就是那张卡片 → 邀约抽屉关闭后焦点回卡片。**这条链是正确的，保持先关再开。**
   ⚠ 若实现成「详情还开着就叠邀约」，邀约抽屉的 trigger 会是详情抽屉内的按钮，
   而详情随后关闭 → 该按钮 `isConnected=false` → 焦点掉到下方 entry 或 body。
   **不要改成嵌套。**
4. **`?card=` 自动打开 + 列表仍在加载**
   抽屉挂载时 `activeElement` 可能是 `<body>`（首屏无焦点）→ `trigger` 为 body 元素。
   关闭后 `restoreOverlayFocus` 会聚焦 body（等于没还）。
   → 自动打开的场景必须**显式指定还原目标**：列表渲染完成后聚焦对应卡片
   （`document.querySelector('a[href="/morning/plaza/<id>"]')`），找不到则聚焦汇总条（`tabindex=-1`）。
   原生没有这个处理（D7），迁移必须补。
5. **邀约反馈页自动开窗**（`morning-invite-feedback.js:38`）
   同 4：关窗后焦点应落到页面上的 `[查看邀约]` 按钮（它是唯一重新入口），不得掉 body。

其他焦点规则：

- 抽屉/Sheet 打开 → Radix FocusScope 自动聚焦第一个可聚焦元素；
  **报名抽屉希望首焦点落在 `昵称` 输入框**（原生 `trapFocus` 也是取第一个可聚焦元素，
  而抽屉 header 的关闭按钮在 DOM 里更靠前 → 原生首焦点其实是关闭按钮）。
  是否改成昵称输入框属**行为改进**，需确认（OQ-5）。
- Esc 只到达最上层（`host.tsx:75-77` + Radix DismissableLayer）；
  `dismissible:false` 或 `closing` 时 Esc/点遮罩都被 `preventDefault`。
- 退场 240ms 内 entry 带 `inert`（`host.tsx:66`）→ 不要在退场动画期间往里塞焦点。
- `prefers-reduced-motion` 下退场立即移除（`store.ts:125`），焦点还原同一帧发生。
- 页面级兜底：原生 `main.js:296-300` 在 paint 后若 `activeElement===body` 就聚焦 `main[tabindex=-1]`。
  React 侧**不要复刻这个兜底**（它会把焦点从抽屉里抢走的风险由 Radix 管），
  但路由切换后若焦点在 body，应聚焦 `main`（壳层职责，非本页）。

### 5.7 键盘与无障碍矩阵

| 场景 | 要求 |
| --- | --- |
| Tab 顺序 | 页头 actions → 内容区；卡片网格按 DOM 顺序（3 列时逐行） |
| 卡片 | `<a>` + `aria-label`，Enter 打开抽屉；焦点环见 §7.4 |
| 校区 radiogroup | Arrow/Home/End 移动并选中，roving tabindex（`segmented.tsx:63-70,112`） |
| 标签搜索 | Enter 添加/新建；Backspace **不删除已选标签**（原生没有这个行为，别加） |
| 标签 chip | 每个是 `button[aria-label="移除 X"]`，Enter/Space 移除后焦点回搜索框 |
| 抽屉 | `aria-modal="true"`（host 自设，`host.tsx:69`）、`aria-labelledby` 指向 `h2` 标题、有 description 时 `aria-describedby` |
| 活区 | 广场 `sr-only[role=status][aria-live=polite][aria-atomic=true]`；标签计数 `aria-live=polite`；错误槽 `role=alert` |
| 头像 | `aria-hidden="true"`（首字母缩写是装饰，昵称已在 h2 里） |
| 邮戳图 | `alt="南京大学红十字会 · 已审核"`，**不是装饰**，不得改 `alt=""` |
| 触控目标 | 页头 actions `.btn` min-height 46px（`portal-discovery.css:151`）；表单提交按钮 min-height 48px（`morning.css:674`）；**morning 不在 `.plaza-frame` 内，所以 `:179` 的 44px 规则不适用** |

### 5.8 评论 composer（**死代码，裁定前不实现**）

任务书要求「特别关注评论 composer」。取证结论：`morning-comments.js`（409 行）
**没有任何 importer**，且它调用的 `morningApi.comments/createComment/reportComment`
在 `core/api.js:657-672` 的 13 个方法里**不存在**；服务端 `lib/morning/comments.js:194-300`
的路由却真实存在。`morning-received-comments.js`（130 行）同样未注册（`main.js:154-157` 只有四条）。
→ 详见 §3.9 与 OQ-2。若主代理裁定复活，交互契约如下（全部取自死代码，**不是线上行为**）：

- composer：`content` multiline rows 3 **maxlength 300**；`sendEmail` checkbox 仅当
  `allowEmail` 为真才可用；四个共享 checkbox（学院/年级/邮箱/QQ/微信）配
  `getAccountProfile()` 的 readonly 学号/邮箱；QQ ≤40、微信 ≤60；
  `syncContactOptions` 按账号资料有无隐藏/禁用对应项。
- 提交成功 → `notify.success('评论已发布')` + 清空 + reload；400/429 → warning。
- 举报：center drawer 500，`reason` ≤500 **必填**，再套一层 `confirmAction`（带 details）。
- 评论详情：原生用 **`openModal` width 620** —— 这违反「Modal 只用于不可逆确认」，
  复活时必须改 Drawer/Sheet（与 §5.1 同理）。
- 独立页：30s 轮询 + focus/visibilitychange 静默刷新 + `dispose`；
  React 侧用 `useAsyncRegion`（序列守卫 + 刷新失败保留数据），**轮询不得整表重建**。

## 6. 会话门控

**四条路由都没有路由级 guard。** `main.js:154-157` 逐字只有
`{ path, handler: portalPage(...) }`，对比 `/materials/reimburse`（`:150`）带
`guard: requirePortalSession`。所以四个文档对匿名访客**都可到达**，门控发生在页内。
不要给它们加 Next 侧的重定向门。

### 6.1 匿名分支（逐字文案，四页各不相同）

| 页 | 取证 | `what` | `hint` | 返回 title |
| --- | --- | --- | --- | --- |
| `/morning` | `morning.js:26-29` | `报名早安晚安` | `报名后才能创建名片。` | `早安晚安报名` |
| `/morning/plaza` | `morning-plaza.js:119-122` | `浏览早安晚安广场` | `登录平台账号后即可浏览已审核的同行名片。` | — |
| `/morning/plaza/:cardId` | `morning-card-detail.js:115-118` | `查看名片详情` | `登录平台账号后即可查看已审核的广场名片。` | — |
| `/morning/invite-feedback` | `morning-invite-feedback.js:18-23` | `提交邀约反馈` | `请使用收到邀约邮件的账号登录，反馈结果只会记录在该账号下。` | `邀约反馈` |

判定式一律 `if (!getSessionState().authenticated)`，**先 append 页头再 append 登录面板**，
然后早退——页头与 actions 对匿名访客仍然可见。

`loginRequiredPanel`（`auth-gate.js:38-58`）的解剖，文案逐字：

- `section.panel.panel--raised` > `div.panel__body.stack-4`
- `notice(...)` tone `warning`、title **`这一步需要账号身份`**、正文
  **`${what}需要先登录活动平台。登录后提交的内容会归属到你的账号，之后可以在会员中心里随时查看审核与处理进度。`**
- `hint` 存在时 → `p.t-caption.t-muted`
- `div.row-3.row-wrap` > `button` label **`登录活动平台`** variant primary iconName `lock` href `loginHref()`；
  兄弟 `span.t-caption.t-muted` 文案 **`还没有账号？账号由平台管理员发放。`**

`loginHref()`（`auth-gate.js:29-31`）= `/login?next=${encodeURIComponent(location.pathname + location.search)}`。
`/login` **未迁移** → 必须整页 `<a>` / `ButtonLink` / `leaveTo`，不得 Next `<Link>`。

### 6.2 其余门控（都在 `/morning`）

1. **401 重定向**：`morning.js:37` `if (redirectIfAuthError(error)) return { title:'早安晚安报名', node }`。
   `redirectIfAuthError`（`auth-gate.js:86-90`）只在 `error.isAuth` 时 `redirect(loginHref())` 并返回 true。
   **全家族只有 `/morning` 用它**；另外三页把失败渲染成 notice，不跳转。
2. **资料不全**：`morning.js:50-58`，`profile.missing.length` → warning notice
   `报名需要个人资料中的${profile.missing.join('、')}。请先在会员中心补全资料后再回来。`
   title `账号资料未完整` + primary button `去会员中心完善资料`（iconName `user`，`navigate('/me')`），随后早退。
3. **邀约意图**：`morning.js:43-49`，`context.query.get('intent') === 'invite'` → info notice
   `发起好友邀约需要一张已通过管理员审核的同行名片。先完成报名，审核通过后再回到广场发起邀约。`
   title `先准备自己的同行名片`。**这是提示，不是门**，后面照常渲染表单。
4. **令牌缺失**：`morning-invite-feedback.js:25-28`，无 `token` → error notice
   `缺少邀约反馈令牌，请从邮件中的完整链接重新打开。` title `链接不完整`，早退。
5. **抽屉内匿名**：`morning-drawer.js:23-27` 不用面板，直接在抽屉里给
   primary button `登录活动平台`（iconName `lock`，href `loginHref()`）。
6. **邀约能力**：`morning-invitation.js:25` `viewer?.canInvite === false` 是**能力**分支而非登录分支，
   文案见 §4.8；广场卡片徽标随 `canInvite` 变（`morning-plaza.js:53-55` accent/`可发起好友邀约`
   与 warning/`邀约需先审核名片`；页头侧 `:176` 是 success/`可发起邀约`）。

### 6.3 React 映射

- 会话读 `getSessionState()`（`web/lib/api.ts:83`），订阅 `onSessionChange`（`:95`）：
  登录后**原地** hydrate，不整页重载（与 warmth §12 Q16 同一裁定）。
- 没有 SSR 取数 helper，页面一律 client 组件；匿名判定不得依赖 `document` 之外的全局。
- 私有区 401/403 → 清空 + 登录 CTA；公共区（页头、说明）不因鉴权清空。
- `ErrorState` 读 `isAuth` 决定是否给登录 CTA，不要在业务代码里手写跳转。

## 7. 视觉与字体

### 7.1 容器与表面

- `.morning-view`（`morning.css:3-8`）= `display:grid; gap:24px; width:min(100%,1120px); margin-inline:auto`。
  **比广场窄**（1120 对 1360），且**不在 `.plaza-frame` 里**，也不套 `.shell-container` 的 cap。
  实现时外层仍用壳层 gutter，内层宽度按 1120 收。
- 令牌来源 `events-plaza.css:3-7`：选择器清单**含 `.morning-view`**，所以它拿到
  `--plaza-paper/red/deep/ink/muted/line` 与 `--plaza-sans/--plaza-serif` 和 `font-family`。
- 但 `:10-14` 的**上色块不含 `.morning-view`** → 早安**没有**纸面背景、没有 `--accent` 覆盖、
  没有 `overflow-x:clip`。它跟随主题（`--bg-base`/`--surface`/`--accent`）。
- `web/app/styles/plaza.css:23` 的 `.plaza-surface` 别名清单同样不含 `.morning-view`
  → **`morning.css` 必须自己声明这组令牌**，不能靠 `.plaza-surface`。
- 无 framed 主视觉（§0.3 第 3 条）：只有 `plazaHeader`。**不要 import `PlazaHero`，也不要自建 hero chrome。**

### 7.2 字体角色（原生权威）

| 角色 | 原生规则 | 落到 web |
| --- | --- | --- |
| 正文 / UI | `events-plaza.css:6` `font-family:var(--plaza-sans)`，`:4` `--plaza-sans:var(--font-role-ui)` | `--font-role-ui` |
| 标题（`h1..h6`、`.t-h*`、`.morning-plaza-card__title h2`、`.morning-card-detail__title h1`） | `events-plaza.css:185` → `var(--plaza-serif)` + `letter-spacing:0` + `text-wrap:balance` | `--font-role-editorial`（见 §12 D3 的有意统一） |
| 小字 / 信头（`small`、`figcaption`、`.t-caption`、`.field__hint`、`.field__error`、`.help-text`、`.morning-plaza-card__letterhead`、`.morning-letter__masthead`） | `events-plaza.css:186` → `var(--font-role-annotation)` | `--font-role-annotation`（Times/Kaiti） |
| 数字（`.metric__value`、`.stat__value`、`.plaza-stat__value`、`.morning-plaza-card__date b`） | `events-plaza.css:187` → `var(--font-role-numeric)` + `tabular-nums` | `--font-role-numeric` |
| 信笺正文 / 卡片 note | `morning.css:271,348,405,469,476` `var(--font-serif)`；`:316,447` `var(--font-heading)` | web `tokens.css:77,80` 两者都 = `--font-role-editorial`，等价 |

**已落地的有意修正**：原生 `tokens.css:303` 把 `"Times New Roman"` 放在 UI sans 角色的**第一位**
（衬线字体冒充界面字体，是全站评阅指出的「字体角色错配」根因之一）。
web `tokens.css:201` 已改为 `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', …`。
早安继承这个修正，**不要为了 parity 把衬线放回 UI 角色**。

授权字族（`Events Serif` / `NJU Heading`）原生只在 `/events` 通过 `prepareEventsFonts` 注入，
早安整条路由不加载 webfont。迁移后的统一裁定见 §12 D3。

### 7.3 卡片与死 CSS

- 卡片皮肤：`morning.css:218-238`（`.morning-plaza-card`，`min-height:420px`）、`:239-250` `::before`、
  `:251-258` 悬停、`:259-263` `:focus-visible`、`:264-267` `:active`、`:268-275` letterhead、
  `:285-367` head/identity/avatar/title/tag/profile/note/foot。
  详情整页 `:368-393`、信笺 `:394-417`、详情头/头像/标题/note/actions `:418-489`，
  **抽屉内详情另有 `:490-498` `.drawer .morning-card-detail`**（抽屉里要收窄 padding，别漏）。
- `:669-680` 的覆盖块**生效**，要一起移植：卡片 `background:var(--surface); box-shadow:none; padding:24px`、
  `::before{display:none}`、letterhead `--text-muted`、`.morning-card-detail{box-shadow:none;background:var(--surface)}`、
  `.morning-form{padding:clamp(18px,3vw,32px); border:1px solid var(--border); radius:var(--r-lg); background:var(--surface)}`、
  `.morning-form__actions .btn{min-height:48px}`、`.morning-view > .plaza-intro{margin-bottom:8px}`、
  `.morning-member-entry{flex wrap; gap:16px; justify-content:space-between; padding:20px}`、
  note `overflow-wrap:anywhere`，以及 `:680` `.morning-form-panel .morning-form{border:0;padding:0;border-radius:0}`
  （表单嵌在 panel 里时去掉自带边框，避免双层框）。
- **死 CSS，不要移植**：`:658-665` 的 `.drawer.drawer--center.morning-detail-modal` 与
  `.scrim--blur-strong`（§0.3 第 8 条已取证 `openDrawer` 从不解构 `placement`/`surfaceClass`）。见 §12 D8。
  `:499-605` 整段 `.morning-comments*` / `.morning-comment*` 属评论死代码（§12 D1），同样不移植。
- `.plaza-intro` 在早安是否真实存在需实现时复核；warmth 侧已裁定为死 CSS（§12 Q17），
  早安若同样不渲染该节点，则 `:675` 一并跳过。

## 8. 响应式行为

| 断点 | 来源 | 行为（已核对原文） |
| --- | --- | --- |
| `max-width:980px` | `morning.css:606-610` | `.morning-plaza-grid` → `repeat(2, minmax(0,1fr))` |
| `max-width:760px` | `morning.css:612-645` | 广场网格 → `1fr` + `grid-auto-rows:auto`；`.morning-identity`/`.morning-form__grid`/`.morning-tags__grid` → `1fr`；`.morning-plaza-entry__body` 与 `.morning-plaza-summary` 转 column（前者 `align-items:stretch`、后者 `flex-start`）；`.morning-form__actions` `align-items:stretch` 且 `.btn{width:100%}` |
| `(hover:hover) and (pointer:fine)` | `morning.css:251-258` | 卡片悬停位移**只给精确指针**；触控不得有 hover 残留 |
| `prefers-reduced-motion:reduce` | `morning.css:647-656`（活）| 卡片与 tag picker 的 `transform:none; transition:none`；React 侧另用 `useReducedMotion()` |
| 壳层 `max-width:1180px` | `shell.css` | `.pnav` 隐藏 |
| 壳层 `max-width:960px` | `shell.css` | mobile dock 显示 + outlet 底部 66px padding |
| overlay `max-width:720px` | `ui/overlay.js:120` | >720 右侧 Drawer / ≤720 底部 Sheet |

`:634-636` 的 `.morning-comments__contact-options` 属评论死代码（§12 D1），**不移植**。
`:658-665` 在同一个 reduced-motion 块内，但选择器全是死 class（§12 D8），**只移植 `:648-656`**。

**720 / 760 / 960 / 980 / 1180 五个数字并存是原生事实**，不要擅自统一成一个；
但新增的页面级断点应与壳层 gutter 对齐（warmth §12 Q20 的同类裁定）。

- 身份区 `morning.css:14-22`：`grid-template-columns:minmax(180px,0.8fr) minmax(260px,1.2fr); gap:20px; padding:20px; border:1px solid var(--border); radius:var(--r-md); background:var(--surface-accent-soft)`。
  180+260+20 = 460px 是最小内容宽，**320 视口必须 collapse**，否则横向溢出。
- 广场网格 `morning.css:195`、摘要 `:203-217`。
- 触控目标：页头 actions `.btn` min-height **46px**（`portal-discovery.css:151`）、
  表单提交 min-height **48px**（`morning.css:674`）。
  **`.plaza-frame` 的 44px 规则不适用**（早安不在 frame 内）。
- 硬验收：1440 / 768 / 390 / 320 四档 `scrollWidth == clientWidth`，唯一 h1，
  320 下 dock 命中区 ≥44px。

## 9. 遥测

统一入口 `web/lib/telemetry.ts`，**四条路由共用组件**，所以 route 一律取
`usePathname()` 的实际值，不得硬编码 `/morning`。

| phase | 打点位置 |
| --- | --- |
| `session` | `ensureSession` / 会话 hydrate |
| `api` | 每个 `morningApi.*` 调用（`card`/`plaza`/`cards/:id`/收藏/标签/邀约/反馈），一次调用一条 |
| `render` | 纯派生（卡片视图模型、标签解析、状态徽标映射） |
| `paint` | 首屏双 `requestAnimationFrame` |
| `navigation` | `leaveTo` 出站（`/me`、`/login`、`/morning/plaza` 等未迁移路由） |
| `resource` | `observePageResources()`，每路由一次 |

- phase 是闭合白名单：`api navigation session module render paint resource binary upload image`。
- fire-and-forget、5% 采样亚秒成功、闭合 body 白名单、SSR 守卫；**遥测失败绝不影响业务结果**。
- **四条已注册路由都不轮询**：全家族 `setInterval`/`visibilitychange` 只出现在
  `morning-received-comments.js:118-127`（未注册死代码）。
  → 不要给 live 路由加轮询，也不要产生周期性遥测。`morning-plaza.js:124-149` 的
  `loadSequence` 是**序列守卫**（等价 `useAsyncRegion`），不是定时器。
- 原生打点参考 `main.js:240,251,275,290,375,389,391`。

## 10. 验收清单

实现后逐条实测（四档视口 × 五主题 dawn/sail/garden/iris/amber）：

1. 四条路由都返回 200，且**匿名可到达**（无路由级重定向）；匿名时页头可见、登录面板文案与 §6.1 表逐字一致。
2. `loginHref` 的 `next` 参数等于 `encodeURIComponent(pathname + search)`，含 query。
3. 唯一 h1；四档 `scrollWidth == clientWidth`；`.morning-view` 内容宽 ≤1120 且居中。
4. **无 `PlazaHero`、无 `.plaza-frame`、无 `.page-art`**；`.morning-view` 存在。
5. 五主题下正文/小字对比度 ≥4.5:1（大字 ≥3:1），0 失败；卡片 note 长串不溢出（`overflow-wrap:anywhere`）。
6. 卡片悬停位移只在 `(hover:hover) and (pointer:fine)` 出现；`prefers-reduced-motion` 下无动画。
7. overlay：>720 右侧 Drawer、≤720 底部 Sheet；**不出现** `.drawer--center` / `.morning-detail-modal` / `.scrim--blur-strong`。
8. 嵌套 overlay 焦点：详情抽屉 → 邀约抽屉是**先关再开**，焦点不得掉 `<body>`；
   报名抽屉内「退出计划」走 `confirmAction`，取消后焦点回触发按钮、草稿保留。
9. 草稿守卫：报名抽屉有编辑态时 Escape 不直接关；放弃确认后重检 busy；成功 `markSaved()`。
10. `?card=` 深链打开详情抽屉；**卡片点击不写 URL**、关闭不清 query（§0.3 第 5 条，单向深链是原生事实）。
11. `?intent=invite` 显示 info 提示但**不阻断**表单；`profile.missing` 非空时显示 warning + `去会员中心完善资料` 并早退。
12. 广场**无任何筛选控件**（无搜索框、无 segmented、无排序）；唯一状态分支是 `viewer.canInvite` 文案。
13. 评论 UI **不存在**（除非 §12 D1 另行裁定）；`morning-received-comments` 不注册路由。
14. 所有出站未迁移链接都是整页导航；`MIGRATED_ROUTES` 由主代理登记，实现者不改。
15. 0 条应用代码控制台错误、0 条应用代码 CSP 违规（devtools 噪声按 `NOTES.md` §10 归因排除）。
16. 遥测：每个 API 调用一条 `api`，首屏一条 `paint`，route 等于实际 pathname；无周期性打点。

## 11. 待决问题（Open questions）

| 编号 | 问题 | 取证 | 裁定 |
| --- | --- | --- | --- |
| OQ-1 | NOTES §1 字面禁改 `web/app/styles/**`，与 `globals.css` 预置的 page-owned carve-out 冲突 | §0.1 引文、`globals.css:20-29` | D9 |
| OQ-2 | 评论功能服务端存在、客户端死代码。复活还是保持缺失？ | §0.3 第 2 条、§3.9、§5.8 | D1 |
| OQ-3 | `?card=` 单向深链（点击不写 URL、关闭不清 query）是缺陷还是有意？ | `morning-plaza.js:25-28,194-196`；全家族无 `patchQuery` | D5 |
| OQ-4 | 早安标题要不要统一到授权字族（与 `/community` 一致）？ | §7.2；原生早安不加载 webfont | D3 |
| OQ-5 | `.morning-view` 1120 cap 与广场 1360 不一致，要不要统一？ | `morning.css:3-8` vs `shell.css` | D4 |
| OQ-6 | 收藏存储缺失会让**列表请求整体 503**（`plaza_favorites_unavailable`），真实耦合缺陷 | §3.4、`plaza.js:100-101` | D11 |
| OQ-7 | 早安要不要补 framed 主视觉以与其他广场一致？ | `morning-plaza.js:1-14` 只 import `plazaHeader` | D6 |
| OQ-8 | 五个断点数字（720/760/960/980/1180）要不要收敛？ | §8 表 | D7 |
| OQ-9 | `plazaHeader` 丢弃 `meta`，两页的 badge 原生从不渲染。迁移要不要渲染？ | `plaza-layout.js:6` 解构无 `meta`；`morning.js:23`、`morning-plaza.js:116` 都传了 | D2 |
| OQ-10 | `placement:'center'` / `surfaceClass` 死参数与死 CSS 如何处置？ | §0.3 第 8 条、`overlay.js:119-141`、`morning.css:658-665` | D8 |

## 12. 裁定（绑定，实现以本节为准）

- **D1（OQ-2）不复活评论。** 服务端 `lib/morning/comments.js` 的路由存在，但客户端
  `morningApi` 无对应方法、`morning-comments.js` 与 `morning-received-comments.js` 零 importer 且后者未注册。
  迁移**不新增**评论 UI、不注册 `/morning/received-comments`。理由：复活等于上线一个从未验收过的新功能，
  超出「迁移」范围，且需要 Owner 决定产品取舍。保留服务端不动。
- **D2（OQ-9）渲染 meta badge。** `plazaHeader` 丢 `meta` 是原生缺陷（调用方明确传了值）。
  迁移用 `PageHead`（`web/components/ui/panel.tsx:52-78`，`meta` 在 `:75` 渲染）把 badge 显示出来：
  `/morning` 是 `仅注册用户`(neutral) + `好友邀约`(info)，`/morning/plaza` 按 `:116` 原文。
  这是**有意偏离原生**，与 warmth 侧「补齐原生缺失的可 reachability」同一取向。
- **D3（OQ-4）标题统一到授权衬线。** 早安的 `h1/h2/h3` 与 `.morning-plaza-card__title h2`、
  `.morning-card-detail__title h1` 用 `--font-brand-serif`（`'Events Serif', var(--font-role-editorial)`），
  与 `/community` 一致；letterhead/masthead 仍走 `--font-role-annotation`，数字仍走 `--font-role-numeric`。
  字族已由 `globals.css` 全局 `@import`，**不需要运行时注入、不新增字体请求**。
  CJK 落回 Songti 是预期行为（与四广场相同）。UI/正文角色保持已修正的 system sans（§7.2）。
- **D4（OQ-5）保留 1120 cap。** 早安是信件/表单流，窄栏是它的排版意图，不是遗漏。
  不要为了「对齐广场」把它拉到 1360。外层壳层 gutter 仍生效。
- **D5（OQ-3）保持单向深链。** `?card=` 只读不写是原生行为；改成可往返会改变 Back 语义，
  属产品决策。迁移照抄，并在代码注释里写明这是有意保留。
- **D6（OQ-7）不补 framed 主视觉。** 早安原生无 hero，补一个等于新设计而非迁移。
  用 `plazaHeader` 等价的页头 + D2 的 badge。若 Owner 后续要求统一 hero，另开任务。
  实现：`_components/morning-intro.tsx` + `morning.css` 的 `.plaza-intro` 段
  （照抄 `plaza-layout.js:6-18` 结构与 `portal-discovery.css:51-55,133,144-154` 几何）。
  **不要退回裸 `PageHead`**：那会丢掉 `clamp(28px,3.2vw,44px)/650/1.3` 的 display 尺度
  与卡片框，`/morning` 与 `/morning/plaza` 是 `plazaHeader` 唯一的 live 调用方
  （`main.js:154-155`；`materials.js:226` 与 `morning-received-comments.js:22` 均未注册）。
- **D7（OQ-8）不收敛既有断点。** 720（overlay）/760/980（morning.css）/960/1180（壳层）
  各自有原生依据，照抄。**新增**的页面级断点才需与壳层 gutter 对齐。
- **D8（OQ-10）死参数与死 CSS 一律不移植。** `placement:'center'`、`surfaceClass:'morning-detail-modal'`
  在原生从未生效（`overlay.js:119` 不解构），`morning.css:658-665` 因此是死规则。
  React 侧直接用冻结契约的 Drawer/Sheet（>720 / ≤720 由原语自己决定），
  **不要**为这两个 class 写任何 CSS，也不要传等价 props。
- **D9（OQ-1）page-owned carve-out 生效。** `globals.css:20-21` 的注释是权威：
  `web/app/styles/morning.css` 归本家族实现者，**直接编辑既有占位文件**，不新建第二份样式、
  不改 `globals.css`。NOTES §1 的「禁改 styles/**」指的是**共享**样式层
  （tokens/plaza/base/shell/home/events/outreach/community/blessing），不含 page-owned 文件。
  实现者只写 §0.1 表里的文件；需要动共享层就报告主代理。
- **D10 共享层边界。** 生日祝福层（`components/portal/blessing-*.tsx`）由专职 Agent 拥有，
  早安**不得**复制或改写它；早安自己的信笺（`.morning-letter__masthead`）是另一套表面，归 `morning.css`。
- **D11（OQ-6）耦合缺陷不在迁移里修服务端。** 收藏存储缺失导致列表整体 503 是服务端缺陷，
  修它属后端改动、超出本次前端迁移范围。客户端照实处理：`ErrorState` + retry，
  **不得**因为收藏不可用就隐藏名片列表或整块区域（Owner 红线：不靠隐藏板块处理缺失）。
  已记入主代理的待办，供后续单独排期。