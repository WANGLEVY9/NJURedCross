# Task Plan: NJURedCross 全站 Next.js 现代化迁移

工作区：`/Users/laurantwang/Documents/ChatGPT/NJURedCross-modernization`
分支：`feat/frontend-modernization`（不推送生产 main）
本文件已跟踪在迁移分支上（`docs(plan)` 提交），只记录工作记忆，不含任何生产秘密。

## Goal

在隔离 worktree 内把全站迁到 Next.js App Router + React + TS + Tailwind v4 +
Radix/shadcn 原语 + Motion/GSAP，公众端达到营销级美术，管理端补齐工作流安全；
全部路由本地验收后汇总，待 Owner 确认生产切换。

## 硬边界（不可自主执行）

- 生产部署、nginx / systemd / 服务器侧 receiver 补丁、serving 模型切换 → 须 Owner 确认
- 不触生产 main、不强推、不删 main、不改 git config
- 提交身份用 `GIT_AUTHOR_*` / `GIT_COMMITTER_*` = WANGLEVY9
- 合成测试不得写真实业务表；生产 .env / Token / 数据库 / 照片 / 私钥不得入库
- 缺失媒体**不得靠隐藏板块**处理（Owner 红线）

## 自主迭代协议

每个阶段固定循环：**审子 Agent 产出 → 核验 → 修复 → 提交 → 启动下一步**。

1. 子 Agent 只写自己拥有的文件域，**不提交**、不改共享契约、不改 `MIGRATED_ROUTES`。
2. 主代理复核：`npm run check:web`（**绝不加管道**，`| tail` 会用 tail 退出码掩盖失败）
   + 原生根门 + 浏览器实证 + 契约语义比对。
3. 撞限流 / 回合上限 → 主线程接管已落盘产出，不重启同一 Agent。
4. 失败先取证再定向复跑；同一问题 ≤3 次后换路径，不死循环。
5. 不要同时跑两个 `next build` / `next dev`（共享 `.next` 竞争）。
   增删路由后先 `rm -rf web/.next`（stale `.next/types/validator.ts` 会让 tsc 假失败）。
6. 契约必须先串行冻结，再 fan out 页面代码。

## Phases

- [x] Phase 0a 地基：web/ 骨架、五主题令牌、冻结契约原语、shared 包、CSP nonce、遥测
      → commit 73993409
- [x] Phase 0b 管线：防 .tsx false-green 的 `check:web`、strangler nginx include、
      CI `web` job、发布 whitelist、receiver 补丁文档 → commit e1861d2f
- [x] Phase 0c 公众端壳层：`components/shell/**` 12 文件 + `(portal)` 路由组 +
      `lib/navigation.ts` + `SelectMenu` 地基增补
- [x] Phase 0d 壳层浏览器实证与地基缺陷修复（见下「已验证」）
- [ ] Phase 0e **Owner 决策点**：确认 serving 模型 A；服务器侧应用 receiver 补丁
      （`scripts/receiver-migration.md`）、装 systemd unit + nginx include、
      设 Actions 变量 `NEXT_MIGRATED_PATHS`。**不自主执行。**
- [x] Phase 1a 提交壳层 + 地基修复到迁移分支 → commit a4e639bc
- [x] Phase 1a′ shared 契约冻结：5 个 subpath 转发 + parity 测试接进 `check:web`
      → commit 5ee53277（14/14 绿，web 门 + 原生六门均 exit 0）
- [x] Phase 1b home 试点端到端（规格 `web/HOME_SPEC.md`）— 八门全绿 + 浏览器实证（见下）
- [x] Phase 2 公众端 fan-out：events / outreach / community / materials / morning
      - [x] 2a′ EVENTS / OUTREACH / MATERIALS / HOME 四份规格已落盘并审定
      - [x] 2a″ COMMUNITY 规格拆两半：`COMMUNITY_WARMTH_SPEC.md`（/community+/warmth，§12 25 裁定）
            与 `COMMUNITY_MORNING_SPEC.md`（/morning 家族四路由，§6–§12 由主代理补完，D1–D11）
      - [x] 2b events / outreach / materials 实现落盘并核验（events 四档五主题全绿）
      - [x] 2c events 样式补齐
      - [x] 2d 共享生日祝福层（Agent 撞上限后主代理接管补完）
      - [x] 2e morning 家族实现（含早安页头等价，见 commit 9a7ab132）
      - [x] 2f community/warmth 实现（复用 2d 祝福层，未复制）
      - [x] 2g 已验收路由入册 `MIGRATED_ROUTES`（**30 条 portal** + `MIGRATED_DYNAMIC`
            覆盖 `/morning/plaza/:id`、`/events/:id`）→ commit 49f543f6 / f4532ea7
- [x] Phase 3 管理端（`public/app/console/**` 20737 行 / ~50 文件）
      - [x] 3a 地基契约冻结：shared `./console-sections`、`lib/console-access.ts`、
            `SessionUser` 补 financePermissions/localPreview、`console.css` 预接
      - [x] 3b console 壳层 + `(console)` 路由组 + scope 门控 + `/console/overview` 试点
      - [x] 3c 按域拆规格并行（五个域）
      - [x] 3d 按域实现，`CONSOLE_MIGRATED_ROUTES` **29 条**入册 → commit cf2e4df0
      - [x] 3e 工作流安全修复清单逐条复核（2026-12-12 06:28，主代理只读取证，见下「3e 复核」）
- [x] Phase 4 /me 会员中心（含 feedback 编辑态）→ commit f4532ea7
      - [x] 4a 记录 tab / 温暖连接 tab 的**内容级**验收：`portal-me-slice` 已落地并接线，
            `/api/portal/me`（含 `?view=warmth`）+ blessings mine/delivered/sent 全 200 且有内容
- [ ] Phase 5 全路由验收汇总 → 待 Owner 确认生产切换
      - [x] 5a 61 条原生路由全部被两套注册表覆盖，sweep 61 tested / 0 skipped / 61 pass
      - [x] 5b 内容级探针 **77 checks / 77 pass / 0 fail / 0 skip**（4a 闭环后唯一 skip 转 PASS）
      - [x] 5c 剩余覆盖洞（均为真实 fixture 缺口，不得伪造）：献血日历 happy path 与
            position-roster 挂载态**耦合**——workflow-events 82 条 blood truthy=0、
            无任何 `/positions` handler，挂载门 `event.blood && canViewPositionRoster`
            永不触发（门控逻辑已代码级核实忠实）；agent 写端点（刻意 404）、media 写路径（刻意 503）。
            **普通活动详情 in-place 已闭环**（41/41，见下「普通活动详情 in-place」）；
            轮询焦点/滚动保持已补浏览器实证（6/6，见下「3e 复核」），不再是洞。
            可自主闭环的洞已全部闭环；剩余为已确认的真实 fixture 缺口，记录待 Owner 明说。
            **fixture 回退修复后复跑无回归**：sweep `SWEEP2_RC=0`（61/61，error-state-only=1
            是刻意关闭的 `/console/reimbursements`）、内容级 `HAPPY2_RC=0`（77/77）、
            root `ROOT_VERIFY2_RC=0`（3861/3859 pass/0 fail/2 skipped，lint 干净）。
      - [ ] 5d 向 Owner 汇总 + 逐条切换清单（commit 715fd014）；`migrated-paths.conf` 保持空表
            （汇总已交付，生产切换待 Owner 确认）
- [x] Phase 6 `AGENTS.md:9` 已改写为 Next.js 栈条（Owner 2026-12-11 授权覆盖）
      - [x] 6a `docs/FRONTEND_DESIGN.md` 已同步 Next.js strangler/CSP nonce/字体角色/check-web
            false-green 警告（无 stale lock 语言）；`web/NOTES.md` §11.51 最终验收节已追加，
            supersede §11.50「唯一覆盖洞」旧判，记录 ordinary 41/41 + portal-me 77/77 +
            poll-focus 6/6 + fixture 回退修复 + 剩余耦合真实缺口 + 生产切换待 Owner、映射表空。

## Phase 7 — Owner 本地体验反馈 round（2026-12-12，自主推进）

Owner 实地浏览 3100 后给出四点反馈，本轮落实（不触生产、映射表仍空）：
- [x] 7a 照片核查：`/assets/*` 永不迁移 ⇒ 迁移对照片零影响（实测每个 URL migrated3100==native3122）。
      本地缺图=托管媒体不入 Git（volunteers/、plaza/ 均 gitignore）；已 GET 下载生产 12 张 plaza
      原图到本地 gitignore 目录（不入库、不改 manifest），本地预览现呈现真实广场照。
      生产新鲜 GET：plaza12/activity6/封面(微信外链) 正常；**仅 4 张志愿者照 404**（需 Owner 上传，非迁移缺陷）。
- [x] 7b 首登提示框：去防御性用词 + footer 右对齐/checkbox 对齐（页面级，不动共享 overlay/host.tsx）。
      根因：共享 Modal footer `flex gap-2` 无 justify-end（host.tsx:117）⇒ 按钮左挤。
      已验收：title「注册你的平台账号」+ 一句主文案 + 一句 helper；Modal className="auth-reminder"，
      auth.css `.auth-reminder footer{justify-content:flex-end}` + header 居中 + ≤600px 44px 触控；
      stack-2 正文组/stack-4 checkbox 分离、左缘一致；26/26 computed+行为断言（1440/390 无溢出、
      焦点恢复、不再提示持久、去注册→/register?next=%2Fme）；tsc/eslint clean；截图 shots-login/after-*。
- [x] 7c 会员中心 `/me`：摆脱单列竖窄，改宽幅多列构图（保留 ?view 可寻址/panels-mounted-hidden/反馈/登出）。
      已验收：framed hero band（身份~38% | 志愿时长~62% + caption bar）+ 桌面 280px sticky 左 rail（垂直 tablist）| 右 tabbed 内容；
      ≥1240 面板内双列；<1024 rail 横排、<700 单列；role=tablist/tab/tabpanel + roving tabindex + Arrow/Home/End；
      ?view 经 history.replaceState；四 panel 保持 mounted-hidden；编辑态往返验证；212 computed 断言全过（1440/768/390/320 无溢出）；
      改 me-view/member-hero/skills-panel/warmth-slot + me.css；截图 shots-me/。
- [x] 7d 活动管理 `/console/events`：真正重设计排版与组件（对齐页头/工具栏/过滤行/列表/主从面板），
      不是换底层；保留会话门/只读边界/全部数据加载；列表错误若为 fixture 缺口须取证不伪造。
      子代理撞 150 轮上限（共享 fixture 单 session 被串行登出打断）→ 主代理接管收尾。
      切片已落：console-activity.css 恢复定高主从 flex 链（:has() 补 .wsmain→.wsview→.activity-v2）、
      sticky 工具栏适配 web 中间层 .activity-detail、阶段轨横滚、卡片 hover/selected/数据 chip、sticky 分组头、
      统计 tiles+RankedBars+chips；directory-filters/statistics-view 接线（CSS 无孤儿）。
      接管补：① 核心交互缺陷——patchWorkspaceQuery 用 history.replaceState 而 useSearchParams 不刷新
      （Next 16 实测），选中/筛选停留旧值；改 useSyncExternalStore 订阅 location（popstate+自定义事件），
      门户 table-state 靠本地 state 不受影响（实证 /events 筛选 14→1 正常）。
      ② serif 误用：.activity-v2 :is(strong,th,h3,h4) 改 font-ui（卡片标题/表头中性 sans），h1/h2 保留编辑 serif。
      ③ 报名操作三按钮由整宽居中堆叠改行内工具栏 .activity-roster-actions（legacy-roster-management.tsx+CSS）。
      ④ 移动 draft-toolbar 由隐藏横滚改 wrap（主操作不再离屏）。
      验收：console-events-proof 23/23（主从 300px+803px、列表滚动容器、唯一 h1、选中→详情、统计入口+tiles 1/63/44+
      bars/groups/chips+tag detail、768/390 无溢、390 list→detail+back）；roster-proof 6/6；
      regression-smoke 8/8（workflow 选中同步/materials/calendar/volunteers/回收站/resizer 拖拽 300→361）。
      环境级已知：4 张志愿者媒体 404（Owner 待上传）+ preview-admin 无 events 权威 403（fixture 只读边界）；
      统计入口受 statisticsRegions 门控（super 可见，与原生一致）；CSP inline-style 违规仅 dev next-devtools（生产 0）。
- 冻结方向：只用既有 tokens+共享原语（不改 ui/**、shell.css、console.css、components.css）；
  页面级 CSS（auth.css/me.css/console-activity.css）+页面组件；framed 视觉语言、满宽多列、
  简洁非防御文案、token 动效、reduced-motion；1440/768/390 无横溢、唯一 h1；root verify + check:web 绿。
- 切片文件所有权不相交：A=login-view.tsx+auth.css；B=_me/*+me.css；C=_activity/{workspace,directory,directory-filters,detail,statistics-view,charts}+console-activity.css。
  C 冻结：activity-bits(DefinitionList 共享 10+ 页)/calendar-board/volunteers-board/*-api/*-model/use-activity-workspace 数据契约；
  workspace.tsx 同服 events+workflow，console-activity.css 全局须 scoped  additive；C 须回归 workflow/materials/calendar/volunteers。
- 验证拓扑：共享 dev 3110（NEXT_DIST_DIR=.next-dev，rewrites /api→3121 /assets→3122，dev 对类型错误 resilient）；
  三子代理并行编辑不相交文件、统一对 3110 验证；主代理最后做唯一权威 production build + root verify + cp static 重启 standalone 刷新用户 3100。
- 集成清理项：dev 启动自动给 tsconfig.json 加了 `.next-dev/types` include（tracked 漂移）——提交前用 Edit 还原原始 include，勿一并提交。
- 7a 复核（新鲜 GET）：生产 plaza4/activity1 全 200，volunteer-01..04.jpg 全 404；本地 3100 plaza 全 200（已补齐）；
  navigation.ts 无 /assets 迁移路由 ⇒ 迁移媒体中性确证。4 张志愿者照需 Owner 上传 /opt/njuredcross/public/assets/volunteers/ 再 build-public-media（非迁移缺陷）。

## Phase 8 — Owner 第二轮反馈（首页顺序 + 千纸鹤留言重开，2026-12-12）

- [x] 8a 首页顺序：Owner 选定「志愿者行在上、千纸鹤全宽殿后」。home-view.tsx 改为
      Banner→Impact→service-links→HomeStories(志愿者风采|红会足迹)→HomeCranes(全宽)；
      home.css .home-cranes margin 改 24px 0 24px（mobile 16px）补 stories→cranes 间隙。
      探针 6/6：order impact<links<stories<cranes、gap 24/16、1440/390 无横溢；截图 shots-home/。
- [x] 8b 千纸鹤留言重开（留言→审核→可查看）：后端本已有 submit→待审核→已发布 逻辑；缺管理端审核。
      新增 lib/community/cranes.js craneAdminRoutes（GET /api/community/cranes 全状态列表；
      PATCH /:id 仅允许 已发布|已下架，CRANE_REVIEW_STATES 白名单，不改内容/署名，审计 cranes.review）；
      server.js + fixture 接 community 门禁+CSRF；fixture 增合成待审核种子、PATCH 仅限合成表。
      管理端 /console/messages（红会留言墙）追加「千纸鹤寄语审核」段（Segmented 待审核/已发布/已下架/全部、
      通过/下架 confirmAction、ready:false Notice），既有留言墙功能不变；console-support.css scoped 追加。
      tests/home-cranes.test.mjs 9/9；串行 E2E：member 提交→待审核→admin 通过→匿名首页可见；下架→移除；
      无效 400/未知 404/无 CSRF 403。生产「停用」根因=无审核面致永远待审核 + NJUTable 表未配置(503)；
      provisioning=scripts/apply-crane-schema.mjs（独立部署步，未触生产）。截图 shots-crane/。
- [x] 8c 活动管理重设计（=7d）主代理接管完成并验收（见 7d）。
- 集成进行中：还原 tsconfig.json dev 漂移 → root verify + 权威 build + cp static 重启 standalone + 刷新 3100 + 提交推送迁移分支。

## 已验证（Phase 0d，1440 / 768 / 390 / 320 四档）

- 唯一 h1、四档均无横向溢出（scrollWidth == clientWidth）
- ⌘K：开面板 → 焦点落搜索 → 8 项 → 筛「物资」2 项 + `aria-activedescendant` → Escape 关闭
- 反馈抽屉 + SelectMenu：8 > 7 自动启用搜索、Enter 写回原生 `select.value`、
  `checkValidity()` true、trigger 文案同步、焦点回 trigger
- 草稿守卫：Escape 不关 → 放弃确认 → 取消后**焦点回 textarea**、草稿与计数保留；
  放弃后 overlay 全清、焦点回 `[data-feedback-entry]`、scroll lock 释放
- 移动导航：768 以下 hamburger + dock（5 项，320 下 58×59 命中区），
  Escape 关闭并归还焦点
- 五主题 dawn/sail/garden/iris/amber：`data-theme` + `--accent` + `--bg` 实时切换、
  `localStorage['nju-rc.preferences.v1']['theme.portal']` 持久化、重载后 pre-paint 生效
- 控制台 44 条错误全部归因完毕，**0 条来自应用代码**（见 `web/NOTES.md` §10）

## 已验证（Phase 1b home 试点，1440×1000）

- 八门逐一记录退出码全 0：`check` / `check:links` / `check:names` / `check:security` /
  `lint` / `check:browser-contracts` / `test:node` / `check:web`；
  `test:node` 3859 tests / 3857 pass / 0 fail / 2 skipped（与基线一致）
- `check:web` 首次跑通 `next build`：路由 `ƒ /`、`ƒ /_not-found`、`ƒ /foundation`、
  `ƒ Proxy`；standalone 断言通过（`web/.next/standalone/web/server.js` 存在）
- 授权字体进产物：Turbopack 把 CSS 放 `web/.next/static/chunks/*.css`（**没有 static/css/**），
  其中一份含 4 个 @font-face、Events Serif + NJU Heading、URL 与 native 逐字一致
- 边缘对齐：banner / impact / cranes / stories 同 x=40 同 w=1345（Owner 硬要求）
- 唯一 h1；志愿者节存在且 4 个占位块（**板块未隐藏**，Owner 红线）；足迹 9；纸鹤 12 槽
- banner 3 帧 offsets 0/1/1、2 帧 inert、counter `01 / 03`、caption 是链接；
  impact `3 / 31 / 17 / 5`（献血已聚合）；原生多路径 glyph 在渲染（path 数 1–4）
- 字体修正后复测：`document.fonts` loaded = `NJU Heading 400` + `Events Serif 200 900`；
  h1/motto/纸鹤 h2 computed family 以 Events Serif 开头；root 以 NJU Heading 开头
- 控制台 49 errors = 35 dev-only devtools + 14 已知缺口（7 志愿者优化变体 404 +
  4 志愿者原图 404 + 2 `/api/public/showcase` 404 + 1 重复变体）；
  **0 应用代码 JS 异常、0 应用代码 CSP 违规**

## 本轮修复的地基缺陷

| 缺陷 | 真因 | 修法 |
| --- | --- | --- |
| HMR `ERR_INVALID_HTTP_RESPONSE` ×10 | dev 声明 localhost，127.0.0.1 浏览被判跨源 | `allowedDevOrigins: ['127.0.0.1']` |
| `/favicon.ico` 404 | metadata 漏 icons（原生用 `/assets/mark.svg`） | `app/layout.tsx` 补 icons |
| 嵌套确认取消后焦点掉 `<body>` | Radix 只还焦点给 `Dialog.Trigger`，命令式 overlay 没有 | store 记录 trigger + `restoreOverlayFocus` + host `onCloseAutoFocus` |
| 缺 `aria-modal` | Radix 从不设（原生 `overlay.js:77` 设） | host 显式 `aria-modal="true"` |
| devtools CSP 违规 ×33 | dev-only 框架噪声 | 不修；生产产物零命中已取证，验收按来源排除 |

## 文件所有权（fan-out 时 disjoint）

| Agent | 拥有 |
| --- | --- |
| home 试点（已验收，是其他页的参照实现） | `web/components/media/**`、`web/components/portal/**`、`web/app/(portal)/page.tsx`、`web/app/(portal)/_home/**`、`web/app/styles/home.css` |
| events | `web/app/(portal)/events/**`、`web/components/portal/events/**`、`web/app/styles/events.css` |
| outreach | `web/app/(portal)/outreach/**`、`web/components/portal/outreach/**`、`web/app/styles/outreach.css` |
| community | `web/app/(portal)/community/**`、`web/components/portal/community/**`、`web/app/styles/community.css` |
| materials | `web/app/(portal)/materials/**`、`web/components/portal/materials/**`、`web/app/styles/materials.css` |
| console | `web/app/(console)/**`、`web/components/console/**`、`web/app/styles/console.css` |
| 主代理独占 | `web/components/ui/**`、`web/components/shell/**`、`web/lib/navigation.ts`、`web/app/layout.tsx`、`web/proxy.ts`、`web/next.config.ts`、`packages/shared` 契约面、CI / ops / scripts |

## 路由 → 模块（已核实，写 brief 前先查这张表）

公众端很多「广场」只是**入口页**，重流程在各自独立路由上。不要把下游路由的语义
写进入口页的契约，也不要把**管理端**同名文件的缺陷记到公众端头上。

| 路由 | 模块 | 行数 | 性质 |
| --- | --- | --- | --- |
| `/` | `portal/pages/home.js` + `home-experience.js` | 78 / 96 | 组合页 |
| `/events` | `portal/pages/events.js` | 243 | 实页（过滤/聚合） |
| `/outreach` | `portal/pages/outreach.js` | **46** | **四通道入口页**，无内嵌内容流 |
| `/community` | `portal/pages/warmth.js` | **68** | 入口页（`shell.js:38` 确认） |
| `/materials` | `portal/pages/materials.js` | 246 | 实页 |
| `/me` | `portal/pages/me.js` | **8** | 极薄壳 |
| `/submit` | `portal/pages/submit.js` | 982 | 独立重流程 |
| `/photos` | `portal/pages/photos.js` | 865 | 独立重流程 |
| `/tasks` | `portal/pages/task-claim.js` | 206 | 独立路由 |
| `/showcase` | `portal/pages/showcase.js` | 31 | 薄壳 |
| `/reimbursements` | `portal/pages/reimbursements.js` | 424 | 独立路由 |

**同名陷阱**：`portal/pages/materials-preview.js` 只有 45 行；
`console/pages/materials-preview.js` 有 1303 行、`console/pages/materials.js` 966 行。
`shell.js:35-40` 的 `PORTAL_MODULES` 只是**预热映射**（4 条），不是完整路由表。

## `/events` 权威语义（主代理已逐行核实，用于审定 EVENTS_SPEC）

原生 `portal/pages/events.js` 全 243 行已读。审规格时按这张表比对，规格与此冲突以本表为准。

**两条独立的分类轴，不要混为一谈：**

| 轴 | 单源 | 项数 | 用途 |
| --- | --- | --- | --- |
| 地区 / 献血 | `portal/event-category.js` 的 `EVENT_CATEGORIES` | **4**（`''`/nanjing/suzhou/blood） | 地区 segmented（剔除 blood）+ 献血专项 |
| 组织类别 | `shared/activity-taxonomy.js:2` 的 `ACTIVITY_CATEGORY_OPTIONS` | **7** | kind 下拉 + **七个分类图标** |

Owner 要保留的「七个分类图标」是**后者**：`portal/activity-emblem.js` 的
`activityEmblem(category)`，motifs = presidium / care / life / affairs / schedule /
access / blood，对应 主席团专项 / 博爱中心 / 生命中心 / 综事中心 / 排班专项 /
一加助残专项 / 献血车专项。图标是内联 SVG（`viewBox 0 0 64 64`、`stroke-width 2.3`、
round cap/join、`aria-hidden`），presidium 第 3 条 path 与 life 第 2 条 path 填
`currentColor`，其余 `fill:none`。图标条由 `portal/events-showcase.js:23`
`eventsCategories(onSelect)` 渲染，点击是**切换**（同值再点清空，`events.js:42`）。

**URL 可寻址过滤：6 个参数**（读 `events.js:26-31`，写 `:137` `patchQuery`）

- `status`：缺省 **`'报名中'`**；`'all'` → `''`；其余原样
- `category`：**只认 `'blood'`**，其它值一律 `''`
- `region`：`region` 优先；缺省时回退 `category` 的 nanjing/suzhou
- `kind`：经 `canonicalActivityCategory`（`排班类`/`排版类` → `排班专项`）
- `campus`、`q`：原样

**其余必须复刻的语义**

- 献血占位：`show()` 先剔除**非「报名中」**的献血行；若结果无献血，unshift 一条
  `eventId:'blood-programme'`、`programmePlaceholder:true`、日期取 `bloodRegistrationWeek()`
- 计数口径：`filtered.length - bloodCount + (bloodCount ? 1 : 0)`（全部献血行合并计 1）；
  写 `listSlot.dataset.count` 与 `dataset.layout`（`empty`/`list`）
- 排序：`new Date(a.startAt || a.registrationEnd)` 升序
- FLIP 门控：capture `keydown` → `keyboardInput=true`，`pointerdown` → false；
  **键盘输入时不播 FLIP**（`events.js:184`）
- 下拉增量：`renderKinds`/`renderCampuses` 在 value 列表不变时只更新 description 与
  选中值，**不重建控件**（保焦点）；campus 选项来自已加载数据，失效的 `state.campus` 清空
- 首屏缓存：`peekPublicResponse('/api/public/events')` 命中先渲染；
  `revalidate = Boolean(previous) && hasVisited`（模块级 `hasVisited`：首次挂载吃 boot
  prefetch，**回访才 fresh**）
- 错误态双分支：已有数据 → **append 到列表下方**，标题
  `活动更新暂未完成，正在显示此前列表`；无数据 → 替换，标题 `活动列表无法加载`；
  retry = `navigate('/events',{replace:true})`。正是 `useAsyncRegion` 契约
- 空态双分支：任一筛选非空 → `没有符合条件的活动` + 「清除筛选」；
  否则 `暂时没有公开活动` + 「了解温暖连接」→ `/warmth`
- 已选筛选 chips：labels 逐字 `{q:'搜索',status:'状态',category:'专项',region:'地区',kind:'类别',campus:'校区'}`；
  清除单个 chip 后**焦点归还对应控件**（segmented 的 `[aria-checked="true"]` / combobox / 搜索框）
- 结构：`.plaza-frame` > hero + categories + `stack-5`(discovery-filters /
  events-results-head / listSlot / eventsGuide)
- dispose 需清 `document.documentElement.dataset.eventsTypography`（`prepareEventsFonts`）

**scope 边界**：`initialCategory` / `initialActivityId` 是
`portal/feedback-drawer.js:13` 的**反馈抽屉**入参，**不是 events 页的 URL 参数**。
反馈抽屉已由壳层（`web/components/shell/**`）实现，events 页**不要**再造一个。

**已冻结的转发（页面直接 import，不要再复制常量）**：
`@njuredcross/shared/activity-taxonomy`（7 类别 + kind/region/facets）、
`@njuredcross/shared/activity-emblem`（7 组 SVG paths）、
`@njuredcross/shared/special-activity`（`dutyPerSessionCapacity` / `registryOpenStatus`）、
`@njuredcross/shared/activity-status`（`isClosedActivity`）、
`@njuredcross/shared/activity-row-labels`（行内全部文案：badge / status / action /
date tile / facts，已从 `activity-row.js` 抽成纯函数并逐行比对 diff 确认等价）。
`activity-emblem` 只转发几何，`activityEmblem()` 的 DOM 构造留在原生。

## 管理端随迁移必须补的工作流安全

以下全部在 **`public/app/console/**`**（已 grep 核实，不是公众端）：

- 6 处原生 `window.prompt`/`window.confirm` → `confirmAction`/`requestText`：
  `console/pages/outreach.js:1607,1622,1713`（prompt）、
  `console/pages/outreach.js:1944,1961` + `console/pages/showcase.js:379`（confirm）
- `.queue__action` 补 `:focus-within`
- 轮询整表重建 → 增量：`reimbursement-finance.js:214`、`activity-calendar.js:58`
- 弱错误态 → `ErrorState` + retry
- `console/pages/materials.js`（967）**是死代码**，不要「reconcile fork」——见下「可达性普查」。
  真实缺陷是 `console/shell.js:51` 的**预加载映射指错模块**（注释声称「与路由表使用同一
  specifier」，但路由表 `/console/materials` 加载 `materials-preview.js`）→ 迁移时预热正确的路由
- **`STAGE_META` 与 `data-stage` 不是缺陷，不要「收敛」**（已取证，推翻原条目）：
  这是**两套有意的词汇**。`shared/activity-stage.js:23` 的 `STAGE_META` 给精确状态；
  `shared/activity-workspace.js:9` 的 `WORKSPACE_STAGES` 是粗桶（`待审核` 与 `可发布`
  合并成 `待审批`）。`data-stage` 承载**粗桶**并只驱动**颜色**
  （`redesign.css:414/419/424/429` 只覆盖 4 桶，其余落回 `:11-12` 中性），
  badge 文本优先 `statusLabel`（精确）。迁移必须让颜色继续键于粗桶、文本继续用精确标签。
  粗桶语义已冻结为 shared 第 19 个 export `./activity-workspace`。

### 管理端可达性普查（主代理取证，**写任何 console 规格前必读**）

`console/pages` 共 **89 文件 / 20826 行**，但只有 **29 条注册入口**（`main.js:178-204`）。
按 import 图（含三元 `import(cond ? a : b)`）从入口做可达性：**86 可达 / 3 不可达**。

**不可达 = 死代码，不迁移、不「修」它的缺陷：**

| 文件 | 行数 | 判定依据 |
| --- | --- | --- |
| `console/pages/events.js` | 1074 | 无任何路由或模块 import 它 |
| `console/pages/materials.js` | 967 | 只被 `console/shell.js:51` 的**预加载**映射引用（映射指错） |
| `console/pages/workflow.js` | 25 | 无引用 |

**条件分支（静态可达但运行时只走一支）：**

- `activity-management-entry.js`（8 行，`/console/events` 与 `/console/workflow` **共用**）
  按 `REGISTRATION_ENTRY_FLAGS.unifiedWorkspace` 二选一。
  `shared/registration-capabilities.js:2` 该 flag **冻结为 `true`**
  → 活的是 **`activity-workspace-page.js`（684）**；
  `activity-center.js`（1116，9 抽屉/3 守卫）是**当前不可达的 legacy 分支**。
- `console/pages/community.js`（10 行，`/console/community` 与 `/console/community/birthday` 共用）
  按 `?program=morning` 与 `birthdayAvailable()` 选
  `community-birthday.js`（1584，6/5）或 `community-legacy.js`（587，3/2）。
- `/console/materials` → `materialsConsole`（`main.js:81`）→ **`materials-preview.js`（1304，6 抽屉/0 守卫）**。
- `/console/settings` 是 `/console/admin?view=status` 的 guard 重定向，不是独立页。

**这推翻了旧优先级表**：旧表把 `events.js`（7 抽屉零守卫）列为最高优先级——它是死代码。
真正零守卫且多抽屉的**活**文件是：`materials-preview.js` 6、`reimbursement-summary.js` 5、
`morning.js` 4、`activity-service.js` 4、`hours-workspace.js` 3、`reimbursement-finance.js` 3、
`special-registry-workspace.js` 3。

### 草稿守卫盘点（已逐文件计数核实）

`console/pages` 下 **40 个文件有 `openDrawer`，共 96 处；其中 30 个文件零 `protectDrawerDraft`**。
**这不是 96 个缺陷**：只读详情抽屉本就不需要守卫，且其中一部分在死代码里（见上）。
每个点位要在实现时判断「抽屉内是否有会丢失的编辑态」。下表是**候选清单**，不是判决书。

零守卫且多抽屉（**先按可达性过滤**）：

| 文件 | openDrawer 行号 | 可达性 |
| --- | --- | --- |
| `materials-preview.js` | 74,209,329,475,1088,1216（6） | **活**（/console/materials） |
| `reimbursement-summary.js` | 192,221,276,336,355（5） | **活** |
| `activity-service.js` | 235,294,298,325（4） | 活（workspace 树） |
| `morning.js` | 84,148,398,437（4） | **活** |
| `hours-workspace.js` | 227,257,261（3） | 活 |
| `reimbursement-finance.js` | 52,71,110（3） | 活 |
| `special-registry-workspace.js` | 45,47,69（3） | 活 |
| `activity-calendar.js` / `activity-create-wizard.js` / `activity-legacy-roster.js` / `blood-registration-board.js` | 各 2 | 活 |
| ~~`events.js`~~ | ~~59,145,211,292,475,525,562（7）~~ | **死代码，跳过** |

零守卫且单抽屉（逐个判断）：`activity-admin-information.js:21`、
`activity-approval-workspace.js:36`、`activity-draft-workspace.js:145`、
`activity-schedule-source.js:24`、`activity-source-intake.js:20`、`blood-phase-board.js:26`、
`data.js:137`、`feedback.js:201`、`hours-submission-panel.js:33`、
`materials-inbound-review.js:38`、`materials-return-review.js:40`、`messages.js:110`、
`reimbursements.js:118`、`showcase.js:309`、`special-schedule-total.js:8`、
`success-mail-composer.js:173`、`volunteers.js:41`、~~`workflow.js:11`（死代码）~~

已有守卫但**覆盖不全**（抽屉数 > 守卫数，需补齐差额）：
`legacy-activity-workspace.js` 6/1（守卫 254）、
`community-birthday.js` 6/5、`activity-management.js` 4/2、
`community-legacy.js` 3/2、`activity-approval.js` 2/1。
（`activity-center.js` 9/3 与 `materials.js` 4/3 当前不可达，降优先级。）
已完全覆盖：`outreach.js` 3/3、`activity-change-editor.js` 1/1、`activity-positions.js` 1/1。

### 管理端域划分（Phase 3c 的 fan-out 边界，按 import 归属计算）

每个模块归给**第一个到达它的路由**所属域；`console/pages` 89 文件全部有归属。

| 域 | 入口路由 | 文件 / 行数 | 最大几块 |
| --- | --- | --- | --- |
| **activity** | `/console/events`、`/console/workflow`（同一入口）、`/console/calendar`、`/console/volunteers` | 54 / **6898** | activity-center 1116（**当前不可达分支**）、activity-workspace-page 684、activity-management 562、legacy-activity-workspace 489、activity-service 400 |
| **ops** | `/console`、`/admin`、`/console/overview`、`/console/login`、`/console/admin`、`/console/settings`、`/console/agent`、`/console/feedback`、`/console/data`、`/console/audit` | 15 / **3280** | agent 1082、data 373、feedback 296、overview 260、audit 194 |
| **community** | `/console/community`、`/console/community/birthday`（同一入口）、`/console/community/morning` | 4 / **3124** | community-birthday 1584、morning 943、community-legacy 587 |
| **outreach** | `/console/outreach`、`/console/showcase`、`/console/gallery`、`/console/messages` | 4 / **2849** | outreach 2122（**5 处 window.prompt/confirm**）、showcase 496 |
| **materials-finance** | `/console/materials{,/intake,/inbound,/returns,/rooms}`、`/console/reimbursements{,/summary,/ledger}` | 9 / **2609** | materials-preview 1304（6 抽屉零守卫）、reimbursement-summary 424 |
| **DEAD** | 无 | 3 / **2066** | events 1074、materials 967、workflow 25 |

注意：`admin.js` 拉进了若干 `activity-*` 命名的设置模块（activity-role-settings 161、
activity-schedule-source 125、special-registry-enable 97、hours-sync 81、
activity-approval 55、mail-settings 37）→ 它们归 **ops**，不归 activity。
**跨域共用的纯逻辑必须先由主代理冻结成 shared 转发**（照祝福层的做法），再 fan out。

普查脚本（本地 scratch，不入库）：`/tmp/console-census.mjs`、`/tmp/console-reach.mjs`、
`/tmp/console-domains.mjs`；输出同名 `.txt`。

## Owner 行动项（不自主执行）

1. 上传 4 张志愿者照片 `volunteer-01..04.jpg` + 跑 build-public-media
   （生产真 404、无上传通道、无本地原图；不阻塞迁移，阻塞最终视觉完整；板块保留不隐藏）
2. 确认 serving 模型 A，并在服务器侧应用 receiver / systemd / nginx / Actions 变量

## 已知合成后端缺口

- `/api/auth/account` **200，无条件**（2026-12-12 更正）。此前记的「404，仅
  `PREVIEW_SPECIAL_ACTIVITIES=1` 时存在」来自**主检出**那份 428 行的
  `scripts/preview-workflow.mjs`（`:351` 被 `specialPreviewEnabled` 门控）。
  worktree 这份是 507 行，`:404` 无条件返回，实测 `realName:'合成测试同学'`、
  `studentId:'999990001'`。**探针跑错检出会造出整片假缺口**——先 `ps -o command= -p <pid>`
  确认后端跑的是哪个检出，再相信它的 404。
- `/api/telemetry/client` 204（端点存在）
- `/api/public/showcase` **已补齐**（本轮）：`scripts/fixtures/showcase-base.mjs` 复用真实
  `showcaseFromRow`/`groupBySection`/`safeExternalUrl`，12 行展示 + 7 行投稿 →
  9 推文（丢 3：无链接无封面 / `javascript:` / 无标题）+ 5 文创（丢待审与非文创）。
  实测 200，7 个推文分节按 `ARTICLE_CATEGORIES` 排序、「精选推荐」兜底、同排序按
  createdAt 倒序。**封面故意为空**：真实 coverUrl 是 302 进 NJU Box，预览无法服务，
  编本地路径只会造 404；「有链接无封面」是原生支持的分支（showcase.js:91-93）。
  `/showcase` 路由迁移时才需要 covers 302 端点。
- `/api/audit/logs`、`/api/volunteer/overview` **已补齐**（本轮，见下）

## 已验证（Phase 2 events，主代理接管子 Agent 产出后实测）

events-impl 子 Agent 撞 150 回合上限，**12 文件 1133 行已落盘**，主代理接管核验：

- `tsc --noEmit` EXIT=0；scoped eslint EXIT=0（两日志 0 行）
- 四档视口全绿：1440 overflow 0 / h1=1 / Events Serif / edgesAligned / dock false / pnav true / padB 0；
  768 dock true / pnav false / padB 66px；390、320 同
- hero 盒子：1440 x40 w1360 h542；768 x16 w736 h392；390 x16 w358 h546；320 x16 w288 h500
- 五主题各 90 采样、0 对比度失败：dawn 6.03 / sail 5.72 / garden 5.33 / iris 5.82 / amber 5.31
- 结构实测：7 分类 7 图标、3 行、1 献血入口、4 流程步、2 segmented、2 chips；
  countText「当前可查看 3 项活动」、dataCount 3、dataLayout list；errorState/emptyState/skeletons 全 0
- 唯一 404 是已知生产缺失媒体 `/assets/volunteers/optimized/activity-1-960-*.webp`
- CSP 违规全部来自 `…next-devtools…` chunk（dev-only，NOTES §10 排除）
  → **0 应用代码控制台错误、0 应用代码 CSP 违规**

**七项原生 parity 逐字/逐字段取证，TSX 无需修改**：hero 三员文案与两个 action、
分类 descriptions 七条、guide 四步、row href fallback `/events/${encodeURIComponent(eventId)}`、
blood list 分支全字段、registrationActions 单按钮、`activity-emblem.js:51-58` 的
`motif ? svg : null`（**未知类别无图标是 parity，不是缺陷**；实测两条「未分类」行正确）。

**唯一真实缺口 = 样式**：`events.css` 当时仍是 3 行空壳（首行 1602px 高）
→ 已开专职 events-styles Agent，brief 带精确原生 CSS 行号 census。

**主代理自补的共享缺口**：`stack-4/stack-5/row-2/row-wrap` 等原生结构工具类
（`public/styles/base.css:258-298`）在 web 侧从未移植，而 events-view 依赖它们
→ 已移植进 `web/app/styles/base.css` 的 `@layer components`。
**有意不移植 `.spacer`**（Tailwind `flex-1` 已表达，NOTES §11.8 已声明它在 React 侧不存在）。

## 已验证（Phase 2 规格与共享层）

- `web/COMMUNITY_WARMTH_SPEC.md` ~1600 行，§12 25 条裁定 + A1–A4，被推翻的旧断言已就地改正
- `web/COMMUNITY_MORNING_SPEC.md` ~1250 行，**§6–§12 由主代理补完**（子 Agent 同样撞 150 回合上限，
  §0–§5 已落盘、§6–§11 是「（待填）」）。补完内容全部有取证：
  四路由无 guard（`main.js:154-157`）、四页 `loginRequiredPanel` 逐字文案、
  `auth-gate.js:29-31/38-58/86-90`、`morning.js` 的 inviteIntent 与 profile.missing 两个早退、
  `.morning-view` 1120px 且不在 plaza-frame、`events-plaza.css:3-7` 给令牌但 `:10-14` 不给纸面 paint、
  `:185-187` 给 morning 标题/letterhead/date 的角色字体、
  `morning.css` 的 980/760/hover-fine/reduced-motion 四组媒体查询（已核对原文逐条写进 §8）
- **纠正一处错误归因**：30s 轮询 + visibilitychange 只存在于**未注册的死代码页**
  `morning-received-comments.js:118/120/127`；`morning-plaza.js:124-149` 只有 `loadSequence`
  序列守卫 + 单次 `void load()`。§9 已明写「四条已注册路由都不轮询」，防止实现者凭空加定时器
- **修正悬空交叉引用**：原文引「§13 D8」「§11 OQ-2」但文档只到空的 §11；
  且 §0.1/§3.4 已占用的 OQ-1（styles carve-out）与 OQ-6（收藏耦合缺陷）与新表冲突
  → 重排为 OQ-1..OQ-10 + D1..D11，六处引用全部对齐
- `packages/shared` 新增第 17 个 export `./warmth-options`（8 个纯符号，排除 `bindBirthdayMonthDay`）
- `packages/shared` 新增第 18 个 export `./console-sections`（`CONSOLE_SECTIONS`/`consoleSection`/
  `visibleConsoleSections`，直接转发 `console/navigation.js`，identity-equal）
  → **`npm test` 38/38 绿**（原 34 + 新 4）

## 管理端地基（主代理本轮冻结，Phase 3 的前置契约）

取证：`web/` 只有公众端壳层（`components/shell/**` 12 文件），**没有 console 壳层、没有 `(console)` 路由组**。
但 surface 管线**早已就绪**：`proxy.ts:68` 对 `/console*` 与 `/admin*` 设 `x-surface`，
`app/layout.tsx:42` 读它，`ThemeProvider`（`lib/themes.tsx:34`）随之用 console 五主题
（默认 porcelain）并把 density 默认成 compact。

主代理已落地（冻结，供 console-foundation 与后续管理端页面使用）：

- `packages/shared/{src,types}/console-sections.*` + `test/console-sections.test.mjs` + 第 18 个 export
- `web/lib/console-access.ts`：`hasConsoleAccess()` / `hasPermission(scope)`，
  照 `public/app/core/api.js:82-94` 语义但读 **web 自己的** session store
  （**不能转发原生 helper**——它读原生模块的 state，会查错会话）
- `web/lib/api.ts` 的 `SessionUser` 补 `financePermissions?: string[]` 与 `localPreview?: boolean`
- `web/app/styles/console.css` 占位 + `globals.css` 预接 import（页面 Agent 永不改 globals.css）

管理端规模取证：`public/app/console/pages/*.js` 共 **20737 行 / ~50 文件**，
最大 outreach 2121、community-birthday 1583、materials-preview 1303、activity-center 1115、
agent 1081、events 1073、materials 966、morning 942。**远超公众端**，
单个规格 Agent 必然撞回合上限 → 必须按域拆成多份规格，且壳层契约先冻结。
console 路由表与 guard 在 `main.js:160-204` / `:98-126`。

## 已验证（共享祝福层，Phase 2d 完成）

`blessing-shared-layer` Agent 撞 150 回合上限（206 tool uses），三个 tsx 已落盘且
scoped eslint 绿；主代理接管补完最后两块并新增一个共享原语：

- 已落盘（Agent）：`blessing-actions.tsx` 53 行、`blessing-letter.tsx` 517 行、
  `blessing-drawer.tsx` 531 行
- 主代理补：`blessing-panels.tsx`（两个可折叠面板 + 纯预览 Drawer +
  `ReceivedBlessingDetail` + 举报接线）、`app/styles/blessing.css` 规则体
- 主代理新增共享原语 `components/ui/queue.tsx`（`Queue` / `QueueRow`）+
  `base.css` 的 `.queue-row` 几何与三条 priority 颜色。
  **不是过早抽象**：原生 `queueRow` 有 8 个消费方（console/shell、console/materials、
  console/volunteers、portal/morning-comments、portal/me-legacy、portal/warmth-panels、
  portal/me-birthday、ui/primitives）
- `QueueRow` 的 `actionAlwaysVisible` → `data-actions="true"`，配合 base.css 让
  「我写的祝福」行内按钮**常驻可见**（原生 warmth.css:13 的语义）
- `Panel` 加可选 `id`（折叠按钮的 `aria-controls` 需要）
- **`toneFor` 必须本地移植，不能用 shared `statusTone`**：Node 探针比对 9 个状态，
  **5 个不同**（`需修改` error vs warning、`已送达` success vs neutral、
  三个 `已举报 · …` 复合词 success/neutral/warning vs 全 neutral）。已在代码里写明原因。
- 两处有意偏离原生：纯预览 Modal → Drawer（Modal 只留给不可逆确认，NOTES §3）；
  刷新用 keyed 增量而非整面板 `replaceWith`（保焦点与滚动）
- `blessing.css` 只收**真正共享**的选择器。取证：`warmth-report-banner`（warmth.css:2-9）
  与 `.warmth-letter-panel__*`（:10-11）**只有 `warmth-birthday.js` 渲染** → 归 community.css；
  `.warmth-letter-panel` 本身**无任何消费方**（死选择器，不移植）
- scoped eslint（queue / panel / blessing-panels）`ESLINT_EXIT=0`

**令牌重名取证（`--text-secondary`）**：`tokens.css:109` 在 `@theme` 里是字号别名
`var(--fs-secondary)`，`:381`/`:440` 在 surface 块里是颜色。浏览器实测（1440，CSSOM 探针）：

| 探针 | portal | console |
| --- | --- | --- |
| `color: var(--text-secondary)` | `srgb .391 .305 .328` | `rgb(80,89,102)` |
| `font-size: var(--fs-secondary)` | 14.4px | 14.4px |
| class `text-secondary` | font-size **14.4px** ✓ | — |
| class `t-secondary` | 14.4px ✓ | — |

→ 颜色与字号两条路径都解析正确，**沿用既有约定**（home.css:75/100/169/186/194 已如此用）。
重名是隐患不是当前缺陷；改名会波及所有页面与其他 Agent 的文件域，本轮不动。

**shared 第 19 个 export `./activity-workspace`**：13 个符号转发 + 精确 .d.ts +
8 条 parity 测试（identity-equal / 粗桶合并 / 报名与时长桶 / region 收窄 /
normalisation 抛 400 `activity_draft_invalid` / 不完整草稿可保存 / 能力只来自
verified 区域绑定证据 / 生成通知识别）→ `npm test` **46/46 pass, 0 fail**。

## 已验证（Phase 3c 前置：管理端跨域契约全部冻结）

管理端五个域共用的纯逻辑**已全部冻结成 shared 转发**，fan-out 的前置条件满足。
共 8 个新 subpath（第 20–27 个 export），每个都是「src 转发 + 手写 .d.ts +
package.json exports + parity 测试」四件套：

| subpath | 符号数 | 消费域 |
| --- | --- | --- |
| `registration-capabilities` | 4 | activity（统一工作区开关） |
| `activity-window` | 3 | activity（上海时区墙钟 / 岗位落在活动窗口内） |
| `hours-submission` | 3 | activity（时长就绪度 / 提交锁 / 生成与特例排除） |
| `schedule-board-layout` | 2 | activity（排班矩阵：值班 5 天 / 否则 7 天） |
| `activity-management` | 13 | activity + ops（名单筛选 / 报名闸门 / 通知文案） |
| `activity-running` | 8 | activity（岗位解析 / 预设时长 / 待初审置顶） |
| `activity-projects` | 18 | activity + ops + outreach（项目身份 / 献血周聚合） |
| `position-labels` | 8 | activity + 公众报名回执（「岗位一」单源） |

验收：`cd packages/shared && npm test` → **65 tests / 65 pass / 0 fail, TEST_EXIT=0**；
从 `web/` 逐个 `import('@njuredcross/shared/<name>')` 四个新 subpath 全部 OK
（13 / 8 / 18 / 8 个符号）。**Node 子路径解析在仓库根会 ERR_MODULE_NOT_FOUND，必须 `cd web`。**

`.d.ts` 不是摆设：主代理写了临时 `web/lib/contract-probe.ts` 消费全部四个新模块
（含泛型保型 `filterRoster<ConsoleRosterRow>`、`runningPositions` 保留调用方字段、
`ActivityProject<T>` 交叉类型、`PositionMap.entryFor` 可选链），`npx tsc --noEmit`
**TSC_EXIT=0 / 0 errors**，验完即删。→ 手写声明确实可用，不是自说自话。

**不可整体转发的模块（已取证，域内本地移植）**：`material-services`(22 行/11 引用)、
`reimbursements-api`(30/11) 依赖 core/api 网络；`material-ui`(19/5) 依赖 ui/primitives；
`activity-region-tag`(45/4) 依赖 core/dom；`materials-sync`(32/5) 函数内用 document/window
（Node import 能成功但含浏览器副作用，比照 warmth-options 只转发纯部分）。

## 本轮子 Agent 撞上限与接管结果

`console-foundation`(181 calls)、`morning-impl`(183)、`events-styles`(188) 三个撞 150 回合硬上限。
按协议**主代理接管已落盘产出，不重启同一任务**：

- console 壳层 **2159 行 / 13 文件**已落盘且门绿；但 `app/(console)/console/page.tsx`(10)
  与 `admin/page.tsx`(11) 仍是 stub，`console.css` 只有 7 行头注释，
  `components/console/routes.ts:16` 引用的 `CONSOLE_FOUNDATION_SPEC.md` **不存在**（悬空引用）。
- morning **2171 行 / 12 文件**已落盘但**零 page.tsx** → 另开范围更小的 `morning-routes`
  只写 4 个 page.tsx（已完成落盘：`/morning`、`/morning/plaza`、`/morning/plaza/[cardId]`、
  `/morning/invite-feedback`）。
- events.css 虽撞上限但**已写完**：971 行、brace balance=0、min=0、末尾是
  `@media (forced-colors: active)` 块 → 不是半截文件。

主代理本轮修的三处（接管验收时发现）：
- `morning-invite-drawer.tsx:129` `as ErrorLike` → `as ApiError`（ErrorLike 无 `code` 字段，
  且 :23 已 import 未使用的 ApiError 同时具备 code/status/message）
- `morning-format.ts:63` `/^[\x00-\x7F]+$/` → `/^[\p{ASCII}]+$/u`（消 `no-control-regex`，语义等价）
- `console-nav.tsx:185` 裸 `<a href="/">` → `ConsoleLink`（`isConsoleMigrated('/')===false`
  仍渲染整页 `<a>`，跨 surface 语义与 lint 双正确；**不是用变量 href 绕过 lint**）

## 管理端样式所有权（本轮划分，fan-out 边界）

`globals.css` 由主代理独占，已预接 **6 个** console 样式表，域 Agent 永不改 globals.css：

| 样式表 | 归属 | 范围 |
| --- | --- | --- |
| `console.css` | `console-styles` Agent（本轮在跑） | 仅壳层：rail/topbar/crumbs/palette/inspector/dock/flash/avatar/brand-lockup |
| `console-activity.css` | activity 域 | 活动列表 / 统一工作区 / 日历 / 时长 / 特例登记 |
| `console-ops.css` | ops 域 | 概览看板 / status / settings / 主席团跨模块队列 |
| `console-community.css` | community 域 | 早安名片管理 / 祝福审核 / 成员档案 |
| `console-outreach.css` | outreach 域 | 宣传看板 / 通知编排 / 展示墙策展 |
| `console-materials.css` | materials-finance 域 | 物资服务 / 库存 / 报销汇总 / 财务审核 |

**共享层已定义、域 Agent 不得重声明**（主代理实测）：`stack-1/2/3/8`、`row-2/3`、
`row-top`、`row-wrap`、`t-h3/t-label/t-caption/t-secondary/t-faint`（base.css）、
`t-clamp-1`（tokens.css）、`ico/ico--sm/status-dot`（base/table.css）、
`sr-only/flex-1/min-h-16/contents`（**Tailwind v4 utility，已在产物 CSS 里实测到**
`.sr-only{clip-path:inset(50%)…}`）。壳层需新定义的只有 `divider-v` 等 console 专属类。
→ 一度怀疑 `.sr-only` 缺失是缺陷，**取证后否掉**：Tailwind 自己生成，不要重复定义。

surface 样式表**不包 `@layer`**（plaza/home/events/morning 实测均为 0），只有 base.css 分层。

## Errors Encountered

- `check:web 2>&1 | tail -60` → false-green（tail 退出码掩盖 tsc 失败）→ 门禁绝不加管道
- `packages/shared` 的 parity 测试**不在任何门禁里**（root `test:node` 只 glob `tests/`）→ 两条断言长期是错的却全绿 → 已接进 `check:web` 第一步
- `statusFor('待审核')` 断言写成 `info`，原生 `format.js:217` 是 `warning` → 先读原生再改断言，不改实现去迁就测试
- `stageStatus(unknown)` 回退 draft 的 meta 却回显原始入参 → `data-stage` 会带上无样式值 → 改为回显解析后的 id
- `bloodRegistrationWeek` 硬编码 `'报名中'`，永不返回 null；`lead` 应从「本周一」而非「今天」起算 → 改用两个固定时刻的精确日期，其中 16:00Z 周日那例能区分北京时间与 UTC
- 删路由后 stale `.next/types/validator.ts` 报 TS2307/TS2344 → `rm -rf web/.next`
- Edit 插入代码时 `old_string` 含锚点行而 `new_string` 漏掉 → 误删 `closeMenu();`
  → 插入时 new_string 必须原样保留锚点内容
- Bash 默认在主检出执行且每次重置 → worktree 命令必须显式 `cd`
- zsh 无匹配裸 glob 会中断整条命令 → 用 Grep/Glob 工具
- Playwright MCP 只允许写 `~/.qoder-cn/.playwright-mcp` 与 `~/.qoder-cn`
- `curl` 不带 Origin 头 → 拿到 101 不能证明浏览器能 upgrade，跨源判定要看 dev 日志
- HEAD / 带 Referer 探测远程媒体会造假 404 → 一律 GET
- 转发 `portal/closed-activity.js` 的纯谓词 → `node --test` 报 `window is not defined`：
  同文件的 `closedActivityPage` 连带 `ui/primitives.js` → `ui/select.js`，后者**模块顶层**
  执行 `window.addEventListener` → 谓词移到 `shared/activity-status.js`，原处 re-export，
  三个原生调用方零改动。**新增转发先 `node -e "import(...)"` 验一遍**
- brief 里写「七个分类图标」时差点与 `EVENT_CATEGORIES`（4 项）混淆 → 实为
  `ACTIVITY_CATEGORY_OPTIONS`（7 项组织类别）；两条轴独立，已写进本文件与 NOTES §4
- 第二次 gate 通知 exit 0 但日志 `GATE_EXIT=1`：唯一失败是 navigation.ts 的
  `Unused eslint-disable directive`（`--max-warnings=0` 把多余 directive 也算失败）。
  该 directive 本就多余——`no-location-assign-relative-destination` 只匹配字面量相对字符串，
  传变量静默通过 → 删 directive，把局限写进 docblock 与 NOTES §11.6
- 验证脚本找 `web/.next/static/css` 报 NO_CSS_DIR：Turbopack 的 CSS 在 `static/chunks/*.css`
  → 改递归遍历找 `.css`
- 差点把首页 banner arrow 从 18px「修」成 15px：native `home-experience.css:28` 显式 18px，
  是另一个组件自己的规则 → **不改**，并写进 NOTES §11.5 防止下游误修
- 首页 h1 原先走 role editorial 已装字体栈、整条路由 `loadedFonts: []` →
  授权字族提为 `tokens.css` 的 `--font-brand-*` 单源，plaza 与 home 共用（NOTES §11.3）
- **子 Agent 有 150 回合硬上限**：events-impl 与 community-morning-spec 都在此失败
  （通知 status=failed，result 停在半句）→ 按协议**主线程接管已落盘产出，不重启同一 Agent**；
  后续 brief 必须写明上限、要求增量写盘、给出优先级顺序
- 探针字段名猜错（`t.contrastFailures` 等全 undefined）→ 先 `Object.keys()` 打印真实键
  （`theme,sampled,minRatio,failCount,fails`）再重取
- `statusIndicators: 0` 是探针选择器错不是缺陷（firstRowText 含「剩余 2 个名额」证明状态正常）；
  `rowEmblems: 1`（3 行只 1 图标）取证后是 parity → **先质疑探针，再质疑实现**
- 规格把死代码页的行为写成活路由行为（30s 轮询）→ 写规格必须 grep 全家族确认归属，
  否则实现 Agent 会凭空加定时器
- 规格交叉引用悬空（引「§13 D8」但只到 §11）+ 新旧 OQ 编号冲突（OQ-1/OQ-6 已被占用）
  → 补节前先 grep 全文引用，重排编号后逐处对齐
- 本轮又犯一次锚点丢失：Edit 的 `old_string` 是 `## Errors Encountered` 而 `new_string` 未含它
  → 标题被删，立即补回。**插入型 Edit 的 new_string 必须原样保留锚点**
- **「没有注册路由」≠ 死代码**：89 个 console 页里只有 29 个直接注册，其余是被 import 的子模块。
  第一版可达性脚本还漏了三元 `import(cond ? './a.js' : './b.js')`（正则要求引号紧跟 `import(`），
  误把 community-birthday / community-legacy / materials-preview 判成不可达。
  → 改为解析 `import(...)` 括号内**全部**相对字符串后重跑，不可达从 6 降到 3。
  **写规格前必须做可达性普查**：旧优先级表把死代码 `events.js`（7 抽屉零守卫）列为最高优先级。
- 条件分支还要看**冻结的 flag**：`REGISTRATION_ENTRY_FLAGS.unifiedWorkspace` 恒 true →
  `activity-center.js`（1116）静态可达但运行时不可达，活的是 `activity-workspace-page.js`（684）。
- `console/shell.js:51` 的 `NAV_MODULES` 注释声称「与路由表使用同一 specifier」，
  但 `/console/materials` 预热 `materials.js` 而路由表加载 `materials-preview.js` → 预热错模块。
  **注释不是证据，路由表才是。**

## Status

**Phase 3 管理端按模块 fan-out 中；Phase 4 下游重路由已开工（tasks/showcase）。**

已落地并验收：home（试点）、events、outreach、materials、community（含祝福）、
morning（含四个 page.tsx）、console 壳层 + overview 试点。
管理端横向溢出 18/18 PASS；遥测重复上报全 web 命中 0；canvas parity 25/25；
管理端导航边界 8/8；shared 包 83/83 绿。

**当前并行四个子 Agent（文件域不相交）**：
1. `portal-tasks` — `app/(portal)/{tasks,showcase}/**` + `app/styles/{tasks,showcase}.css`
   （磁盘已见 `_tasks/` 5 文件、`showcase/_showcase/`）
2. `portal-reimbursements-view` — `app/(portal)/reimbursements/**` + `app/styles/reimbursements.css`
   （只做只读面；磁盘已见 view 398 / request-detail 419 / request-table 136 / page 24。
   表单由后续 `portal-reimbursements-form` 接手，
   CSS `reimbursements-form.css` 已建空壳并预接 globals.css:33）
3. `console-reimbursements-queue` — `components/console/_reimbursements/queue.tsx` + `queue/**`
   + `console-reimbursements-queue.css`（`.rb-queue`）
4. `console-reimbursements-finance` — `components/console/_reimbursements/finance.tsx` + `finance/**`
   + `console-reimbursements-finance.css`（`.rb-finance`）

**console 报销域已串行冻结（本轮，fan-out 前置）**：
- **`/console/reimbursements` 是 dispatcher 不是页面**（reimbursements.js:19-24）。
  全权限账号裸 URL 落到 **finance**；`?view=initial` 或 `?request=<id>` 才是初审队列。
  不知道这条就会照着错误的默认面「验收通过」——两个 brief 都已写死各自验收 URL。
- 冻结件（Agent 只 import 不改）：`_reimbursements/api.ts`（端点+类型单源，生产根
  `/api/reimbursements`，金额分）、`_reimbursements/dispatcher.tsx`（分派分支）、
  三条 `page.tsx`（reimbursements 用 `ConsoleGate guard="finance"` + Suspense 包 dispatcher，
  summary/ledger 是 skeleton）、四个命名空间 CSS 空壳并预接 globals.css。
- 规格 `web/CONSOLE_REIMBURSEMENTS_SPEC.md` 已落盘：§0 dispatcher、§1 所有权、
  §2 初审队列逐条、§3 finance 已知约束、§4 summary/ledger（后续）、§5 合成数据与验收。
- `CONSOLE_MIGRATED_ROUTES` 尚未含报销三条，原生仍在服务，**无 404 窗口**。

**已落地并由主代理验收（本轮新增）**：
- `console-feedback`（撞 150 回合上限，产出已落盘，主代理接手完成验收）
- `console-support`（gallery + messages，自行完成并报告）
- 证据：`tsc --noEmit` 0；scoped eslint 0；
  `/tmp/accept-console-new.mjs` **165/180**，45 个 route×theme×viewport 组合，
  溢出/内容/CSP **全绿**；15 项失败全部是 `/console/gallery` 的 404 资源。
- 404 归因已实证（`/tmp/probe-gallery-404.mjs`）：23 个 URL 全在
  `/assets/volunteers/optimized/*` 与 `/assets/plaza/*`——gitignore 且从未构建的托管影像，
  属既有 Owner 行动项，**不是本次迁移的代码缺陷**。
  6 张已授权 `events-carousel/activity-*` 正常加载，3 个分区全部渲染，
  缺图用诚实占位，**没有隐藏任何板块**（Owner 红线）。

**主代理本轮修掉的共享原语真缺陷（NOTES §11.13）**：
`useDrawerDraft` 原先在 `useMemo` 里安装守卫（渲染期副作用）。
StrictMode 模拟卸载跑 cleanup 摘掉守卫后 `useMemo` 不再执行，抽屉**彻底失去守卫**，
脏草稿静默丢弃。两个管理端抽屉各自加的 `markSaved(); release();` workaround
等于永久解除守卫（保存后再编辑不再确认），已删除。
改为 effect 安装 + 对称 cleanup，选项用 ref 每次 commit 后刷新。
回归探针 `/tmp/probe-draft-guard.mjs` **8/8**，含「保存后再次编辑仍然拦截」。

主代理独占：`packages/shared/**`、`globals.css`、`web/NOTES.md`、`scripts/**`、
各域规格、`task_plan.md`、以及尚未 fan-out 的 console reimbursements 页面壳。

**3121 已于本轮重启**（`PREVIEW_REIMBURSEMENTS=1 PREVIEW_START_SIGNED_OUT=1`，task bawg0du6f），
两个 console Agent 均已落地，重启不会打断在途断言。
实测 config ok、mine 4 条覆盖 approved|final_pending|returned|pending。
**登录只用 GET `/preview/account/admin`，绝不 logout**——`signedIn` 是模块级全局，
登出会翻转所有客户端（含其他 Agent）的登录态。

**下一步队列**：①审四个在跑 Agent 产出并核验（盘点磁盘 + 自跑 tsc/scoped eslint/Playwright，
**不读子 Agent transcript**）②`portal-reimbursements-form`（规格已冻结，见 web/REIMBURSEMENTS_SPEC.md §1/§6）
③console reimbursements summary(423) / ledger(107)——**v3 的复审只在 summary 按活动整批做**，
逐份 final-approve 被 `lib/reimbursements/workflow.js:30` 拒绝；skeleton 与 CSS 已就绪
④outreach 2121 / community-birthday 1583 / materials-preview 1303 / activity-center 1115 /
agent 1081 / events 1073 / materials 966 / morning 942 按子区域再拆
⑤morning 数据态深度验收（3301 已就绪，COMMUNITY_MORNING_SPEC §10 的 16 条）
⑥Phase 4 /me 系列、/submit(982)、/photos(865)
⑦Phase 5 汇总待 Owner 确认生产切换（Phase 0e 不自主执行）
⑧Phase 6 更新 AGENTS.md / docs/FRONTEND_DESIGN.md 的「原生 JS/CSS」约定

**提交前必做（当前未提交 105 项）**：TaskStop dev → `rm -rf web/.next` →
`npm run check:web`（**绝不加管道，读真实 GATE_EXIT**）→ 原生根门
（check / check:links / check:names / check:security / lint / check:browser-contracts / test:node）
→ 重启 dev → 把已验收路由加进 `MIGRATED_ROUTES`（portal）与 `CONSOLE_MIGRATED_ROUTES`（console，
**两套注册表独立**，跨 surface 必须整页加载）。
**不要在子 Agent 仍需 dev 做验收时停 dev。**
**改了 `scripts/preview-workflow.mjs` 后必须跑原生 browser 门。**

**3121 重启时机**：会重置全部内存态。**四个在跑 Agent 都在读同一批合成报销数据**
（finance 会写打款/资金，queue 会写审核决议），因此**本轮不再重启 3121**，
除非某个 Agent 的断言必须干净初态且已确认其他 Agent 不在途。

## 本轮主代理修掉的共享层缺陷（NOTES §11.18–11.19）

两个互不通信的 console Agent 撞同一类 `TS2345 Index signature … missing`
→ 按「两个独立实现需要同一 workaround ⇒ 缺陷在共享层」判定为**我冻结的声明有问题**。

- 删掉 6 处**入参** interface 上的 `[key: string]: unknown`
  （shared `reimbursement-files` 5 处 + `activity-taxonomy.ActivityLike` 1 处）。
  响应类型（`ConsoleReimbursementRequest`）保留索引签名是对的。
- 删后暴露两个被掩盖的真实缺字段，已按原生补齐：
  `ReimbursementExpenseItem.note?: string`（逐条用途，非申请级 purpose）；
  `ReimbursementBundle.originalUrls` **是数组不是 Record**，
  元素形状照 `lib/reimbursements/local-service.js:89-92`，
  新增 `ReimbursementOriginalFile`。
- 验证：shared **83/83 绿**；`tsc --noEmit` 从 16 错降到 **6 错**，
  **10 条共享层错误全消**，portal reimbursements view 现已 0 错；
  余下 6 条全在两个在途 Agent 自己的文件里。

**新增共享网络原语 `requestBlob`**（`web/lib/api.ts`）：
下载唯一入口，复用 session/CSRF/401/错误边界，遥测 phase 记 `binary`。
在此之前 `binary` 在白名单里但**全 web 零发射**（违反 AGENTS.md 统一观测要求）。
`tsc` + `eslint lib/api.ts` 均 0。**尚未浏览器实证**——等 portal view 落地后
把它的下载点迁过来，一并验成功/失败/超时。

**两条更正（之前 brief 说错了）**：`ApiError` **有** public `code`（api.ts:28）与 `isConflict`；
`request<T>` 在非 JSON content-type 时**本来就返回原始 Response**（api.ts:132-133），
所以两个 Agent 的 `TS2349 has no call signatures` 是**变量名遮蔽**
（prop 叫 `request`，盖掉了导入的 `request` 函数），不是网络层缺陷。
## 已验证（Phase 3d：morning/community 数据态 + 公众端全量 + 导航边界）

**合成后端打通**：`scripts/preview-morning-invitations.mjs` 改为委托真实
`morningRoutes` / `morningPlazaRoutes` / `morningTagRoutes` + tmpdir sqlite snapshot store，
不再手写 payload。`web/next.config.ts` 加 **env-gated** dev rewrite（`MORNING_ORIGIN` 未设时
逐字节不变）。四进程：3121 合成业务 / 3122 真实 public 静态 / 3301 morning / 3100 Next dev。
10 个端点直探全 200 且形状真实。

**公众端 10 路由 × 2 视口（1440/375）**：全 200、overflow=false、csp=0、**h1 恰好 1**、
pageErrors=0、failedRequests=0。`/community` 与 `/warmth` 的 **birthday 分支首次真正渲染**
（programCards=4、reportBanner=3、maildesk=1、care=1）；缺图处显示可见
「这张影像暂未加载」提示，**未隐藏任何板块**（Owner 红线）。

**导航边界 5/5 PASS**（`/tmp/accept-nav.mjs`，用 `window.__navMarker` 区分整页加载）：
home→events→community→plaza 全部 client-side；plaza tile 单击开 Drawer 且停在 plaza
（spec §12 D5，anchor 保留给中键/新标签）；**community→/me 未迁移 → 整页加载**。
已把 9 个静态路由 + `/morning/plaza/[cardId]`（单段动态，正则）加进 `MIGRATED_ROUTES`。

**管理端壳层首次渲染**：`/console`→overview、`/admin`→overview、`/console/audit`、
`/console/calendar` 全 200，consoleRoot/wsview/nav/dock 各 1，overflow=false、csp=0、
h1=1、**lowContrast=0**。`/console/admin` 与 `/console/settings` 当时 404 是
**ops Agent 正在重构该文件**（90 秒前还存在），不是缺陷，待其完成后复验。

### 本轮修复的真实缺陷：`cn()` 吞掉按钮文字色（全站）

tailwind-merge 不认识 `@theme` 的自定义字号 scale，把 `text-secondary` 当颜色，
于是删掉同组的 `text-ink` / `text-on-accent` / `text-ink-secondary`。
后果：深色 `.community-program--morning` 上两个 secondary 按钮
`#fffaf5` 文字压 `#fffaf5` 底，**完全看不见**；ghost 静态色整个消失。
`lib/cn.ts` 改用 `extendTailwindMerge` 注册 10 个字号名 → 修复后
按钮 `rgb(70,45,53)` on `#fffaf5`（≈9:1），与 native「白底深字」一致。
全站复扫：公众端 + 管理端 **lowContrast 只剩 2 条假阳性**。

### 两条探针假阳性（已证伪，不要据此改 CSS）

- `/events` 的「全部 / 报名中」1.25:1：`Segmented` 选中态是**兄弟** thumb，
  `bgOf()` 只走祖先链看不见它；截图证明是白字 / 深红底，可读。
- 上一轮 plaza tile 计数 0：marker 选择器写成 `[class*="morning-card"]`，
  真实类名是 `.morning-plaza-card`。已修。

已把这两条与「计算几何用 CSS 自定义属性合法」写进 `web/NOTES.md` §11.9–11.11，
避免后续 Agent 反复上报或误改。

**剩余 404 全部是环境缺口**：缺托管媒体（Owner 待办）；`/api/auth/account` ×30
（3121 被 `PREVIEW_SPECIAL_ACTIVITIES==='1'` 门控，单调用方 + StrictMode 双调 + 预热读，
**不是 retry 风暴**）；`/api/events/overview` 3121 未实现（只被 rail 预热用到）。
`/api/public/showcase`、`/api/audit/logs`、`/api/volunteer/overview` 本轮已补齐。
**未跑 `build-public-media.mjs`**：它会重写 tracked 的
`public/app/portal/media-manifest.js`，有污染迁移分支的风险。

## 已验证（Phase 3e：遥测收口 + 两个合成端点 + 管理端溢出回归）

### 遥测重复上报回归已完全闭环（含规格）

`request()` 自己在 finally 上报**唯一一条** `api` 记录，带真实 status 与
`success/http/timeout/network/incomplete/aborted` 分类（`web/lib/api.ts:206-218`）。
外面再包 `timeBrowserPhase(route,'api',…)` 会：①重复计数 ②因 wrapper 把任何 throw
都记 `network`（`lib/telemetry.ts:73-84`）而掩盖 4xx/5xx ③把「catch 后返回降级值」
记成**假成功**。原生同口径：`public/app/core/api.js:254` 单源，`public/app/` 内
api wrapper 调用数 **0**。

- telemetry-dedup Agent 修 13 站点；主线程补修 `_activity/activity-api.ts` 3 处
  （该目录当时被排除在 Agent 域外，activity Agent 撞上限后归主线程）
- **全 web Grep `timeBrowserPhase\([^)]*['"]api['"]` 代码命中 = 0**（只剩注释/文档）
- 同步纠正 4 个 SPEC 共 6 处错误处方（EVENTS ×2 / HOME / CONSOLE_FOUNDATION /
  COMMUNITY_WARMTH），否则后续 fan-out Agent 读规格会把回归重新写回来。
  其中 COMMUNITY_WARMTH:1143 原处方「失败时显式 reportTiming」本身就是第二条记录。
- 权威正解注释在 `community-data.ts:12-16`，新 Agent 照抄此处。
- `todos.ts` 注释与行为不符已改正（**只有 fresh 读落 cache**）；原生
  `core/api.js:487` 无客户端 cache、依赖服务器 15s 投影缓存 → **改注释不改并发行为**。

### 两个管理端合成端点（纯新增，真实纯逻辑）

| 端点 | fixture | 复用的真实逻辑 | 自验 |
| --- | --- | --- | --- |
| `/api/audit/logs` | `scripts/fixtures/audit-log.mjs` | AUDIT_BOARDS 13 项逐字抄 server.js:1780-1794；`auditTimeLiteral` 严格 ISO | 近 7 天 22 条 / 全部 50 条 hasMore=true scanned=60；13 board + other 全覆盖；非法时间 → 400 |
| `/api/volunteer/overview` | `scripts/fixtures/volunteer-base.mjs` | **import 真实** `lib/events/volunteer-workflow.js` | 六态 `{源表已录入4,待录入2,待核定时长2,待签到核验1,待名单确认2,需核验3}`、orphan 1、verified 10、queueShown 7、6 活动分组 |

`PREVIEW_VOLUNTEER_UNCONFIGURED=1` 走 503 `volunteer_not_configured` 降级分支。
**新增端点安全性已取证**：audit/volunteer 的 browser spec 全部 `page.route` mock；
`tests/page-performance.test.mjs` 自建 stub server；`tests/submission-v2.test.mjs`
直接调 `showcaseRoutes` 自带 ctx。`/api/audit/recent` 与 `/api/` catch-all 404 未动。

### 修复的真实回归：管理端 grid 轨道撑破视口

`/console/audit` 有 50 行数据后 375px 下 `document.scrollWidth=562`。
**真凶不是 DataTable**：`.ops-module` 是 `display:grid` 但没写
`grid-template-columns`，隐式 `auto` 轨道的最小值取最宽子项的 min-content，
实测轨道被撑到 **1084px**（盒子自身只有 328px）。容器上的 `min-width:0` 管不到轨道。
修复 = `console-ops.css:14` 加 `grid-template-columns: minmax(0, 1fr)`（一行）。
修复后 **6 路由 × 3 视口（375/768/1440）= 18/18 PASS**，`docScroll === clientWidth`，
宽表格与日历回到各自 `.table-wrap` / 日历滚动容器内横向滚动。

### 两条已证伪的「缺陷」（不要据此改代码）

- **`/api/materials/overview` 形状没问题**：探针只打印 body 前 150 字，我只看到
  `inventory` 就怀疑 web 类型写错。读原生消费方 `console/pages/overview.js:166-198`
  + `scripts/fixtures/admin-modules.mjs` 全文 → payload **确实含**
  `stats{categoryCount,totalCurrentQuantity,overdueCount,lowStockCount}` / `overdue` /
  `lowStock`；列表空是**合成库存健康**。**教训：截断的探针输出不是完整契约证据。**
- **横向溢出探针的 455 个假阳性**：判据含 `r.left < -1`，把移动端 off-canvas rail
  （`left:-320`）及其全部后代算进来越界。负 left 不增加 `document.scrollWidth`。
  正确判据 = 只看右边界 + 排除 `aside.nav` + **排除任何被祖先滚动/裁切容器包住的元素**
  （祖先 `overflowX !== visible` 且其 right ≤ cw）。少了最后一条会把
  `.table-wrap` 内的宽表格误报成 300 个越界者。

### 原生 console 页面规模（下一波切分依据，150 回合上限 → 单 Agent ≤600 行）

feedback 295 / gallery 83 / messages 146 / reimbursement-finance 218 /
reimbursement-summary 423 / materials-intake 258 / data 372 / volunteers 324 /
overview 259 / audit 193 / settings 186；
**需按子区域拆**：outreach 2121 / community-birthday 1583 / materials-preview 1303 /
activity-center 1115 / agent 1081 / events 1073 / materials 966 / morning 942。

**已落盘 console 路由 8 条**：`/console`、`/admin`、`/console/{overview,admin,
settings,audit,calendar,volunteers}`。13 个 rail section 中**未迁移 9 个**：
feedback / events / outreach / community / materials / reimbursements /
messages / gallery / agent。

## 已验证（Phase 4 前置：第二波公众端合成后端 + 报销共享契约冻结）

### 六个 skeleton 先消除 404 窗口
`app/(console)/console/{feedback,gallery,messages}/page.tsx` 与
`app/(portal)/{tasks,showcase,reimbursements}/page.tsx` 已落盘（tsc 0 错、8 条 curl 200）。
`tasks.css`(6) / `showcase.css`(7) / `reimbursements.css`(7) 空壳已建，
并已在 `globals.css:30-32` 预接 import——fan-out Agent 永不改 globals.css。

### 3121 新增三套合成数据，全部 HTTP 实证（不是猜测）
`scripts/preview-workflow.mjs` 接线：
- `fixtures/tasks-base.mjs` → 9 任务 6 申领，复用真实 `publicTaskRoutes`
- `fixtures/showcase-base.mjs` → 真实 `showcaseFromRow`/`groupBySection`/`safeExternalUrl` 投影
- `fixtures/reimbursements-base.mjs` → 真实 `createReimbursementLocalHandler` +
  `createLocalReimbursementService`，pdf-lib 现造真 PDF，不 stub `processFiles`

两个新 env 开关：`PREVIEW_REIMBURSEMENTS=1`（默认关，开启后会话多出财务权限，
管理端导航会多出财务入口）、`PREVIEW_DEBUG_ERRORS=1`（catch 里打印真因）。
当前 3121 task ID `b3xvl6l7j`，启动参数
`PORT=3121 PREVIEW_REIMBURSEMENTS=1 PREVIEW_START_SIGNED_OUT=1`。

实测断言（18 项全绿）：tasks 未登录 401 `login_required`；登录后 stats
`{open:6,reviewing:1,claimed:1}`、myStars 3、排序同星级按 publishedAt 升序（03 在 02 前）；
mine 4 条含 `task===null`；claim 无 CSRF 403、有 CSRF 201 且 note 去空白、
重复 409 `task_not_open`、不存在 404 `task_not_found`、claim 后 stats 与 mine 同步更新。
showcase total 15 / posts 10 / designs 5，7 有封面 3 纯链接；
covers/design-cover → 302 + `no-store` 到授权活动照，跟随重定向拿到 285944B `image/webp`；
无封面与未知 id → 404。
报销 config/activities/mine/all/finance/ledger/summaries/detail 全 200，
merged 575B、original 576B、summary form 2,187,177B 均 `application/pdf`；写操作无 CSRF 403。

### 报销 fixture 的两个真实约束（写 brief 必须带）
- **v3 禁止逐份 final-approve**（`lib/reimbursements/workflow.js:30`），
  复审必须 `summaries.create` + `summaries.review`。
- **`apiRoot` 必须与挂载根一致**：service 默认 `/api/preview/reimbursements`，
  handler 挂 `/api/reimbursements` 时要把 `apiRoot` 透传，否则 `bundle.mergedUrl` 404。
- **否决了给会话加 `localPreview`**：grep 全量后发现它同时改
  `materialManagementApiRoot()`（api.js:450）、console 门（main.js:116）、dev 页加载（main.js:246）。
  改为只加 `reimbursementsEnabled` + `financePermissions` 两个窄标志。

### 本轮修掉的 fixture 真缺陷：活动类别全在字典外
`ACTIVITY_CATEGORY_OPTIONS` 只有七个组织类别：主席团专项 / 博爱中心 / 生命中心 /
综事中心 / 排班专项 / 一加助残专项 / 献血车专项。原 fixture 用的
「志愿服务 / 急救培训 / 健康宣传 / 会议」**全部归「未分类」**，会让被测页面看不到真实分组。
已改为真实类别，并特意留一条字典外且在窗口内的 `RB-ACT-06`（临时专项 → 未分类）
与一条超 30 天的 `RB-ACT-07`。支出类别也从「其他」改为真实的「打印材料 / 物资采买」。
fixture 返回值改为**审核后重读**，不再返回过期 revision/stateVersion 的快照。
现状：7 活动 / 5 个分组 / 窗口内 6 条 / 自有申请 4 条覆盖四种状态 / summary approved。

### 报销共享契约已冻结（fan-out 前置，主代理独占 packages/shared）
四个纯模块转发三件套已建：`reimbursement-limits`(2 exports)、
`reimbursement-activities`(5)、`reimbursement-files`(13)、
`reimbursement-material-rules`(5)。`packages/shared` **83/83 绿**，
四个子路径从 `web/` 均可解析。
DOM 绑定的 `reimbursement-details.js`(206) / `material-services.js`(21) /
`materials-sync.js`(31) / `reimbursement-rail-journey.js`(19) **不转发**，由实现方重写。

### 写进测试的三个真实语义（此前无人记录）
- 关联窗口是 **Asia/Shanghai 日历日、两端含边界、排除未来**；
  造日期助手必须锚在 UTC 午夜，否则整体偏一天。
- 同日并列按 **拼音名序**（甲 < 无 < 乙）再按时段，不是插入序。
- `reimbursementMaterialIssues` 只对 `materialRulesVersion === 1` 生效，
  历史类别不被追溯拒绝。

### 灯箱唯一裁定（NOTES §11.12）
`mountOverlay({kind:'modal', title:caption, className:'lightbox'})`，
图片在 body、「打开原图」在 footer。不新增 OverlayKind、不绕过 store 用裸 Radix。
§3 的「Modal 只用于不可逆确认」约束工作流界面，灯箱不在此列。

## 已验证（Phase 4a：报销域跨域契约二次冻结 + summary/ledger fan-out）

### 六个新 shared 转发（主代理独占，fan-out 前置）
`reimbursement-finance-contract`(3 exports) / `reimbursement-groups`(2) /
`reimbursement-cross-checks`(2) / `invoice-checks`(2) /
`reimbursement-ledger-fields`(2) / `reimbursement-form`(1)。
四件套齐（src 纯 re-export + 手写 .d.ts + package.json exports + parity 测试）。
**`packages/shared` 97/97 exit 0**；六个子路径从 `web/` 实测 import 成功且导出键正确；
**web `tsc --noEmit` exit 0**；原生 **`check:links` exit 0 + `check:browser-contracts` exit 0**。
为消除 DOM 绑定，`public/app/console/reimbursement-finance-nav.js` 的三个纯符号
改为从新建的 `public/app/shared/reimbursement-finance-contract.js` re-export，
DOM 部分保留，原生调用方零改动。

### 冻结 api.ts 补齐 summary/ledger 全部写端点（additive，未破坏在途 Agent）
原 8 个动词 → 新增 `saveActivity` / `summaries` / `summaryDetails` / `previewSummary` /
`createSummary` / `reviewSummary` / `requestDetails` / `editRequest` / `registerPayment` /
`ledgerExport` / `ledgerArchive` / `operationKey`，及 8 个响应类型。
依据是原生 `public/app/shared/reimbursements-api.js` 的 24 端点权威清单。

### 三条容易静默错的契约（已写进 SPEC §4 与 .d.ts 注释）
- **`SummarySettlement.amount` 是「元」字符串**（≤2 位小数），服务端转分
  （`local-summary.js:87-89` 正则）。发分会被拒。
- **summary 也是 dispatcher**：无 `?activity=` 且 `financeWorkspace===true` 时原生渲染
  finance 的 activities tab（`reimbursement-summary.js:25-29`）。
  **验收 URL 必须 `?activity=RB-ACT-03`**；web 侧批准偏离为 `router.replace('?view=activities')`。
- **两个同名 PaymentDrawer 语义不同**：`queue/payment-drawer.tsx:28` 是单笔登记
  （ledger 行内用它），`finance/payment-drawer.tsx:31` 是批量对话框。

### 我自己写错的 parity 断言（取证后修正，不是模块缺陷）
`reimbursement-cross-checks.js` 的判定链里 **amount 只看 invoice+payment，name 只看 order**。
缺订单页只降级 `name` 为 `unknown`，`amount` 仍 `matched`。
原断言 `amount.state==='unknown'` 是错的 → 改为断言 name 降级 + 精确 message。

### 子 Agent 状态
- portal-reimbursements-view：**63/63**（`/tmp/rb-accept.mjs`，1782 行）。
- console-reimbursements-queue：**10/10**（`/tmp/q1–q4`，3083 行）。
- console-reimbursements-finance：**撞 150 回合上限**，但磁盘已落 12 文件 ~2900 行，
  无 skeleton 标记，主代理实测 **tsc exit 0 + scoped eslint exit 0**。
  它自己写了四个探针 `/tmp/fin-a..d.mjs`；主代理重跑 a/b/d（只读），
  **c 含 activity-save / payment-confirm-and-save 会改合成 fixture，延后到 summary/ledger 完成再跑**。
- summary（a2e23d91a702b630c）与 ledger（ac4c4ecc71b695b2b）已并行启动，文件域不相交。

### 长驻进程会被 2h 上限杀掉（本轮实证）
dev 3100 与 morning 3301 均在 7200000ms 后被停。已重启：
dev `baluvxsx2`、3301 `b82i6lqqi`；3121 `bawg0du6f`、3122 PID 80121 仍活。
**每轮开始先探四个端口**，不要假设上一轮的进程还在。

### 待收敛的漂移（主代理 owns，等 summary/ledger 落地后一次性做）
`finance/model.ts:9` 的本地 `FINANCE_TABS`、`finance/model.ts` 的 `financeRowKey`、
`queue/checks.ts` 与 `queue/model.ts` 的前向副本 → 改为 import shared 转发；
`finance/finance-api.ts` 的 `saveActivity/editRequest/activities/operationKey/requestDetails`
→ 收敛到冻结 api.ts；`queue/payment-drawer.tsx` → 改用 `reimbursementsApi.registerPayment`；
冻结 api.ts 的 `sources?: unknown[]` / `analyses?: unknown` → `MaterialBundleSource[]` / `PageAnalysis[]`。

## 已验证（Phase 4b：finance 只读收口 + 原生八门全绿 + 下一波 spec fan-out）

### finance 抽屉只读半段 12/12
`/tmp/fin-c-readonly.mjs`（把 fin-c 在写操作前截断）exit 0：
stale-response 守卫（首响应延迟 4s、第二响应先到，4.5s 后仍 FRESH，STALE 不回灌）、
到账／活动／终审改单／打款四个抽屉必填校验**都不发 POST**、
四个草稿守卫「继续编辑」保留输入、「放弃修改」真正关闭。
末条 `no-shared-write` 逐字节比对 before/after payload 相等，
全程业务 POST 为 0（只有 3 条 `/api/telemetry/client`）。0 应用错误、0 应用 CSP。
**写半段仍延后**，等 summary/ledger/form 落地。

### 原生八门：七绿一红 → 修复后全绿
`check` / `check:links` / `check:names` / `check:security` /
`check:browser-contracts` / `test:node` / shared `npm test` 全部 exit 0；
`lint` exit 1，报 `packages/shared/test/reimbursement-finance.test.mjs:183,187,207`
的 `setImmediate`/`setTimeout` no-undef。
**根因是配置缺声明，不是测试写错**：`eslint.config.js:23` 的 node globals 清单
从来没有覆盖 `packages/shared/test/**`（此前的 shared 测试没用到定时器，所以没暴露）。
已把 `'packages/shared/test/**/*.mjs'` 加进该清单 → `lint` exit 0。
不改测试、不加 eslint-disable。

### 下一波 console 路由地图（本轮核实，写 brief 用）
`public/app/console/shell.js:47-58` 的 `NAV_MODULES` 才是权威入口映射，
**不要按文件体积猜入口**：
- `/console/events` → `pages/activity-management-entry.js`（不是 events.js）
- `/console/community` → `pages/community.js`（不是 community-birthday.js）
- `/console/materials` → `pages/materials-preview.js`（**不是 materials.js**；`main.js:81`
  `const materialsConsole = () => import('./console/pages/materials-preview.js')`，:187 用它。
  materials.js 是死文件。materials-spec 纠正了本表原先的错误，已核实。）
- `/console/outreach` → `pages/outreach.js`
- `/console/agent` → `pages/agent.js`
`navigation.js:22`：`/console/showcase` 归入 outreach rail 段。
已迁移 console 域：`_activity` 1461 / `_feedback` 552 / `_ops` 1681 /
`_support` 619 / `_reimbursements` 6809 行；`CONSOLE_MIGRATED_ROUTES` 11 条。
`/console/gallery` 是照片墙（gallery.js），**不是** showcase.js，别混。

### 本轮 fan-out（5 个并行，文件域不相交）
实现中：summary `a2e23d91a702b630c`、ledger `ac4c4ecc71b695b2b`、
portal-form `a0326c9258a371671`。
新增两个**只写 spec、不写代码**的调研 Agent：
outreach-spec `a650f4e65a9a52db7` → `web/CONSOLE_OUTREACH_SPEC.md`；
materials-spec `a471ee3ad34e7c233` → `web/CONSOLE_MATERIALS_SPEC.md`。
理由：剩下的 console 大模块没有冻结契约就无法并行实现（报销域的漂移就是这么来的）。
spec 必须含：入口/子路由语义、端点清单与单位约定、**不相交**切片所有权、
window.prompt/confirm 等工作流安全缺陷的逐条替换方案、shared 转发候选清单、
读写分离的验收探针计划。它们**不得**创建 shared 转发（主代理串行冻结）。

## 已验证（Phase 4c：显示层收敛 + 上传契约冻结 + 四份 spec 到位）

### web 不再直连 `public/`（NOTES §11.26）
13 处 import / 12 个文件改为 `@njuredcross/shared/*`；新增 `format`、`task-route`、
`profile-completeness` 三个四件套，扩展 `activity-taxonomy`（补两个反馈符号），
再补 `upload-retry` 四件套。`packages/shared` exports 39 → **43** 个 key。
`format` **故意不含 `statusTone`**（它经 `status-tone` 与 `statusFor` 配对转发）。
parity 测试断言「导出表面逐字相等 + 每个函数是同一引用」。
顺带删掉两处只因无类型才需要的 cast 与一个重复的本地 interface。
门禁：shared `npm test` **111/111 exit 0**、web `tsc --noEmit` exit 0、
root 与 web scoped eslint exit 0、`/tmp/fwd-smoke.mjs` **7/7**（0 CSP、0 pageerror）。

### D21 证伪 → 真缺口是「web 没有上传原语」（NOTES §11.25）
`web/lib/api.ts:122` 与 `public/app/core/api.js:122` **逐字相同**，通用 `request()`
两侧都对 `ok:false` 抛异常。部分成功 resolve 只在四个 XHR 上传助手里，且**四者语义互不相同**
（uploadAttachment 严格 / mediaUpload 与 showcaseBatchUpload 部分成功 / mediaUploadDirect 跨源忽略 payload）。
已把重试判定转发冻结，并把百分比进度、`traceUpload` 的 phase=`upload`、
跨源不铸 clientTrace、`clientUploadId` 幂等、30 分钟超时（源注释「120 秒」是过期文案）
全部写进 NOTES。**fan-out 实现上传前必读 §11.25，不要各造一个上传器。**

### 两个撞 150 回合上限的 Agent，产出其实完整
- portal-form：`web/app/(portal)/reimbursements/` 11 文件 **3223 行**，CSS 齐备，
  `/reimbursements` 渲染 h1=财务报销。**不需要重跑。**
- summary：`summary.tsx` 802 + `summary/` 6 文件 ≈ **1998 行**，
  `/console/reimbursements/summary` 页面存在。
教训再次确认：**Agent 的末条消息与 failed 状态都不是产出证据，必须盘点磁盘 + 自跑门禁。**

### 报销四个面独立验收（`/tmp/rb-smoke.mjs`，14/15）
finance 四个 tab（items/activities/payments/records）、initial queue、
summary（`?activity=RB-ACT-03`）、ledger 全部 200、0 应用错误、0 CSP、0 pageerror；
裸 summary URL 正确 `router.replace` 到 `?view=activities`；
活动选择器 10 个选项、条目表 2 行、行操作开 overlay、Escape 关闭；
ledger 导出下载 `报销总表.xlsx`。
唯一 FAIL 是探针记账：`requestId` 为 null —— **所有合成 preview 服务器都不设 `X-Request-ID`**
（`grep -i x-request-id scripts/` 零匹配），不是应用缺陷。

### binary phase 实证（`/tmp/rb-binary.mjs`）
把导出响应拖过 `fastSuccessMs`(1000ms) 才能拿到确定性记录（5% 抽样会吃掉快成功）。
export：`binary/success` POST 1311ms，route=`/api/reimbursements/ledger/export`，
key 白名单 8 项、0 PII；archive：先验「未选月份 → 内联拒绝且零请求」，
再填 `2026-12` → 下载 `2026-12 待报销.zip`，`binary/success` **GET**。
两者都**没有重复的 api phase**。

### 四份 spec 全部交付（只写文档，未写代码）
| spec | 行数 | 切片 |
|---|---|---|
| CONSOLE_OUTREACH_SPEC.md | 1121 | pipeline / queues / showcase |
| CONSOLE_MATERIALS_SPEC.md | 1584 | shell-stock / applications / flows-subroutes |
| CONSOLE_ACTIVITY_SPEC.md | 1100 | 活路径 activity-workspace-page.js(683) |
| CONSOLE_COMMUNITY_SPEC.md | 572 | spine(legacy) 先落 → birthday / reports-library |

已核实的关键纠正：
- `/console/materials` 入口是 **materials-preview.js(1303)**，materials.js 是死文件（本表已改）。
- activity：`legacy-activity-workspace.js` **可达**（activity-workspace-page.js:53/445/452），
  不是死分支；`activity-center.js` 才是死的。
- community：两分支都活，`birthdayAvailable()` 任何 throw 都**静默**降级 legacy；
  `?program=morning` 短路 legacy 且零 capabilities 请求。
- 工作流安全：6 处原生对话框全在 outreach.js(1607/1622/1713/1944/1961) 与 showcase.js:379；
  materials / activity / community 域内 **0** 处，但有各自的确认缺失与草稿守卫缺失。

### 下一波的共享阻塞：合成后端 fixture（主代理 owns，先补再 fan out）
三份 spec 独立报告同一类缺口，**不补就会产出 false-green 验收**：
- outreach：宣传域只读且形状不全。
- community：3121 对 capabilities 与 warmth-* 全 404 → 只有 legacy 可跑；
  birthday 需 route-fulfill；合成 interests 缺 `displayStatus`（无分桶）。
- activity：合成 ctx 缺 `getEventAuthority` → statistics 404、入口隐藏；
  `workspace-drafts` fixture 为空 → 草稿只读验收覆盖不到。
- materials：合成后端是 `preview-materials.mjs`（默认 **3122**，无 `/preview/account/admin`）。
决定：**主代理串行补 `scripts/preview-workflow.mjs`（或新增独立 preview 模块）**，
实现 Agent 不得改 scripts/。补完后才 fan out 四个域的实现波次。

---

## 迭代日志 · 2026-12-11（第 N 波：四切片并行 + 契约补齐）

### 已核验通过（自跑，非子 Agent 报告）
| 门 | 结果 |
|---|---|
| `npm run check` | CHECK_EXIT=0（1577 JS 模块 + 206 Markdown，0 errors） |
| `npm run check:links` | LINKS_EXIT=0（1574 模块 ESM 具名导入） |
| `npm run check:names` | NAMES_EXIT=0 |
| `web` `tsc --noEmit` | TSC_EXIT=0（含三个在途域，未报类型错） |
| `packages/shared` `npm test` | SHARED_EXIT=0，**140/140**（原 129 → +11） |
| root eslint（新增文件） | LINT_EXIT=0 |

前段的 `table-state` 提升（`_activity/table-state.ts` → `web/lib/table-state.ts`）
与 `volunteers-board.tsx:40` import 改写**无回归**，已确认。

### materials-s3 已落盘并盘点（15 文件 / 2737 行）
四条子路由 page.tsx（returns/rooms/intake/inbound）+ 根 page.tsx、
`flows/{csv.ts,query.ts,flow-review-drawer.tsx,flows-region.tsx}`、
`subroutes/{intake-model.ts,intake.tsx,review-config.ts,review-drawer.tsx,review-model.ts,review-queue.tsx}`、
`styles/console-materials-flows.css`（305 行 / 6311B，**唯一真正写了规则的 sheet**）。
浏览器验收待 materials-css 完工后统一跑（CSS 未齐时量样式无意义）。

### ⚠️ 发现：物资域 CSS 是**整域缺失**，不是几条规则
`console-materials.css`（544B）与 `console-materials-applications.css`（207B）
**都只有注释、零规则**。对 dev 实际产出的 CSS
（`.next-materials/dev/static/chunks/web_app_globals_*.css`，318106B）做
`\.name(?![\w-])` 边界匹配后：
- PRESENT(7)：`t-h4 flex-1 size-4 sr-only text-accent border-line rounded-control`
- **MISSING(42)**：全部 `mt-*`（shell/body/panels/panel/summary/action-card/low-stock(+__value)/
  stock-summary/stock-data/stock-meta/stock/list-head/stock-drawer/inspector/inspector-foot/
  qr/divider/bar(+__piece)/impact(+__arrow/__from/__to)/code/code-wrap/receipt(+__rows/__row)/
  services(+__item/__hint)/app-tasks/app-task-group/app-task-list/app-list/app-inspector/app-drawer）
  ＋ `material-stock-summary/data/meta`、`material-dashboard-summary`、
  `material-action-card`、`material-low-stock` ＋ `t-num`

**教训（写进纪律）**：子 Agent 只报了 5 个缺失类；实测 42 个。
第一版检测器把 Tailwind 工具类误报为缺失，必须**对构建产出 CSS** 而非源码 CSS 做匹配。
另：materials-s3 声称 `.t-h4` 未定义是**错的**（实测已定义）→ 没有为它造重复规则。

- `t-num` → `t-data`：主代理已修 `_materials/stock/inventory-inspector.tsx:66`
  （`.t-data` 是 tokens.css:608 的真实数字角色，带 tabular-nums）。
- 其余 42 类：交 **materials-css**（a57045093e0969826）整域 port，
  权威源 `public/styles/material-services.css:220-321`（:228-234 / :263 / :271-275）。

### §7.4 阻塞解除：outreach 字典 parity 测试已落地
新建 `packages/shared/test/outreach-contracts.test.mjs`（**11 test**）。
`public/app/shared/` 没有 outreach 模块 ⇒ `_outreach/model.ts` 是**手写副本**而非转发，
这个测试是唯一的漂移防线。策略分两类权威：
- **服务端权威** → `lib/attachment/{store,tasks,review}.js` 逐值比对；
- **前端专属** → 原生页字面量用括号深度扫描抽出后 `new Function` 求值，
  于是 board 的 `match` 谓词是**行为级**比对（17 条 fixture × 6 列布尔向量），不只比文案。

关键设计：
- delivery 的 9 个 key **从服务端函数派生**（`deliverySummary.toString()` 的 switch case ∪ `no_recipient`），
  服务端将来增删状态会自动失败而不是静默放过。
- `danger` → `error` 是**唯一允许的 tone 翻译**，并反向断言原生仍是 `danger`
  （原生若改了，测试要求删掉这条翻译）。
- 原生页 import 期就摸 `window`，Node 里不能 import ⇒ 只能读源码字面量。
- `model.ts` 走 Node **类型剥离**（≥22.18）直接 import；已核实 CI 的 shared 测试只在
  `web` job（**Node 24**）跑，不在 verify matrix 的 22/24/26 ⇒ 假设成立。
- root eslint **没有** no-new-func / no-eval ⇒ `new Function` 合法。
- `MODULE_TYPELESS_PACKAGE_JSON` 只是 stderr 警告，不影响 exit code；
  **不为消除它去给 web/package.json 加 `"type":"module"`**（会牵动 next.config/eslint 加载）。

### 本地进程矩阵（八个存活，全部 curl 200）
| 端口 | 角色 | dist / 后端 |
|---|---|---|
| 3121 | 合成后端 **flag OFF** 基线 | — |
| 3122 | 纯静态 assets | — |
| 3123 | 合成后端 **flag ON**（outreach+community fixture 已挂） | — |
| 3124 | 物资合成后端（纯内存，重启复位） | — |
| 3301 | morning 邀请后端 | — |
| 3100 | Next dev（公众端验收） | `.next` → 3121 |
| 3101 | Next dev（物资域） | `.next-materials` → 3124 |
| **3102** | Next dev（outreach/community 验收，本波新起） | `.next-console4c` → 3123 |

3102 必须独立起：3100→3121 是 flag OFF，翻它会改变公众端 warmth 分支。

### 刻意推迟的串行项（不是遗漏）
**materials 全系路由入册 `CONSOLE_MIGRATED_ROUTES` 推迟到 materials-css 完工。**
理由：入册会把整页文档加载改成客户端路由，扰动它正在做的计算样式测量。
routes.ts:15-18 规定只能由主代理添加，所以现在不动是遵守约定而非拖延。

### 在途四切片（文件域互斥）
| Agent | 域 | 状态 |
|---|---|---|
| outreach-pipeline | `_outreach/**` + console-outreach.css | model.ts 660 行已落盘（14 运行时导出），其余在写 |
| community-spine | `_community/**` + console-community.css | 目录尚未出现，在写 hook 层 |
| materials-css | 只两份 materials CSS | 已在 3101 上截图/量样式 |
| portal-rb-form | `app/(portal)/reimbursements/**` + 两份 portal CSS | 11 文件 3223 行，正在核 submit 校验 |

主代理本波只动：shared 测试、一行 TSX typo、起 3102 —— 不与任何在途域抢文件。

---

## 迭代日志 · 2026-12-12（活动域第一波 fan-out + 三份 spec 裁定结案）

### 串行冻结门（fan-out 前最后一道，已绿）
- `packages/shared`：**159 tests / 159 pass / 0 fail**（前 140 + activity-capacity 10 + activity-legacy-roster 9）。
  9 个活动域新入口全部 identity + 行为双验。
- 主代理独占落地：`_activity/workspace-model.ts`（5 个冻结类型）、`_activity/uncertain-action.ts`
  （§5.3 幂等核对，所有权从 B 收归主代理，因四切片共用）、**5 个 `CONTRACT STUB` 契约桩**
  （detail/statistics-view/admin-information-drawer/legacy-detail/registry-detail）。
- `tsc --noEmit` = 0，`eslint components/console/_activity` = 0。

### 在途四 Agent（文件域互斥）
| Agent | 域 | 交付 |
|---|---|---|
| activity-A-shell | workspace/directory/filters/api/bits + **console-activity.css（唯一 CSS 写者）** + 两条路由 page.tsx | 分支 0a–6 外壳 |
| activity-B-draft | detail 八分支派发 + draft/approval/removal/change/role/source + draft-api | §5.3 语义、§5.4 覆盖层违规 |
| activity-C-roster | registration/running/final-hours/statistics/contact/admin-information + roster-api | §5.1 增量刷新、§5.2 ErrorState |
| activity-legacy-deps | **只读研究**，产出 `/tmp/activity-legacy-deps.md` | 第二波 D/E 的依赖闭包与复用图 |

CSS 交接：B/C 不写 CSS，把类名+语义追加到 `/tmp/activity-css-b.md`、`/tmp/activity-css-c.md`，A 落地。
第二波 D（分支 7 legacy）/ E（分支 1 registry）等 A/B/C 落地后启动 —— legacy 入口还拉约 15 个原生模块，
且与分支 1 共用 `activity-service.js`，必须复用 C 的名单/时长件而非重写。

### 本波主代理裁定（全部写回 spec，实现方不必再核）
- **outreach §9.2：11 条 → 10 条结案。** shake=`lib/motion.ts:89`；format=`@njuredcross/shared/format`；
  cssVars=`lib/use-css-vars.ts:16,19`；待办刷新同名 `refreshTodos`；表格状态落 **URL**（`lib/table-state.ts:26`，replaceState）；
  `memberCards` 纯且已转发（`member-lookup`）；`upload-limits`/`image-thumb` **已转发**（§7.1/§7.2 关闭）；
  showcase 高亮 rail 已消费 `consoleSection`；灯箱已落地且 `.lightbox` 几何在 **console-support.css**。
  **关键解除阻塞：checklist fixture 实测 200 / 21 项 / 8 组**（`preview-outreach-fixtures.mjs:547`），
  §8.1「合成后端不足以验收本域」部分解除，§8.4「全勾才能通过」现在可验。
  仍未结案仅 1 条：board inspector subtitle 行序（`outreach.js:1066-1089`）。
- **community §11.2 Q1–Q5 全裁**：Q1 morning 独立 brief（942 行，portal spec 明确排除 console，不能复用）；
  Q2 批准补 `?reportsView=`/`?libraryView=`，用 replaceState；
  **Q3 拒绝加入预热表** —— `use-birthday-available.ts:10-12,41` 刻意保证强制 legacy 首屏**零** capabilities 请求，
  hover 预热会破这条硬约束；Q4 批准域内自绘（`community-bits.tsx:266` 已落地，无跨域 import），
  与 `_activity/charts.tsx:141` 的重复记为技术债，待 C 交还所有权后再评估上升；Q5 沿用物资域两半段口径。
- **activity §9.5 全裁**：①=(a) 已结案；②③ **本轮不改合成 ctx / 不加草稿 seed**，
  理由是给 ctx 补 `getEventAuthority` 会改变**其它域**能力门返回值，可能让物资 47/47 等已过验收失效（风险外溢）。
  统计只验可见 ErrorState；草稿分支要求 B「按构造正确」并在报告标注未经浏览器验证。
  两者都推迟到两波落地后，在**独立端口 + env 开关**下补，不碰 3121/3123/3124 现有语义。

### 本波主代理修的 outreach 遗留（子代理观察，已逐条取证后修）
- `attachments.tsx:9-10` 头注释把 `.lightbox` 归给「本域 stylesheet」→ 实为 `console-support.css`，已更正。
- `checklist.tsx:48` `useCssVars<HTMLSpanElement>` 但 ref 挂在 `<i>`（`:74`）→ 改 `HTMLElement`。
  tsc 原本不报（`RefObject` 协变可赋值），属类型谎言而非运行时缺陷。scoped eslint = 0。
- outreach CSS 缺口检测器复跑：**真实缺口 0**。剩 `.sr-only` + 11 项全是 Tailwind 工具类与
  `lucide-react`（检测器 `cn()` 正则把 import 字符串当类名，第三类假阳性）。

### 刻意推迟（不是遗漏）
- **不重启 3102 dev**：A/B/C 正在写 `_activity/**` 与新路由目录，重启会让 Turbopack 把半成品路由类型
  写进 `.next-console4c/dev/types/**`，而 tsconfig include 含这些路径 ⇒ 给三个 Agent 的 tsc 注入假失败。
  outreach 浏览器验收与截图重拍排在第一波落地后。
- `/console/events`、`/console/workflow` **不入册**，直到全部切片验收通过（routes.ts 只由主代理改）。
  契约桩因此永不到达用户。提交前 grep `CONTRACT STUB` 必须零残留。

### 本波追加的两个切片（ outreach 域，与活动域文件不相交）
| Agent | 独占文件 | 接缝 |
|---|---|---|
| outreach-queues | `_outreach/queues.tsx`、`_outreach/queues/**` | wishlist/media/skills/claims/schema 五个 tab |
| outreach-showcase | `app/(console)/console/showcase/page.tsx`、`_outreach/showcase.tsx`、`_outreach/showcase/**` | showcase tab + 独立路由**共用一个组件**（§0.6） |

**两者都不许改 `dispatcher.tsx`**：`OUTREACH_REGIONS`（`:100-112`）是六 tab 共同单点，
并行改必冲突。裁定归主代理串行接线，切片只导出组件 + 报告逐行替换清单。已写进 spec §1.1 与 NOTES §11.38
（原文 §1.1 把 dispatcher 判给 pipeline，与 `:89` 注释矛盾，已更正）。
两者**无样式表**，只用 Tailwind 工具类 + 原语 className（`globals.css` 只预接了 pipeline 那一张）。

### 原生门本波复验（全绿）
- `npm run check` → **ROOT_CHECK_EXIT=0**，1577 modules / 206 markdown / 0 errors。
- `npm test` → **3859 tests / 3857 pass / 0 fail**（读 log 真实计数，未信通知 exit code）。

### 端口真实状态（2026-12-12，lsof 核实，非通知）
| 端口 | 状态 |
|---|---|
| 3123 | 活（pid 26912）合成后端 flag ON |
| 3124 | 活（pid 25183）物资合成后端 |
| 3102 | 活（pid 28081）dev `.next-console4c` → 3123 |
| 3103 | 活（pid 64328）dev `.next-materials` → 3124 |
| 3122 | 活（pid 80121）纯静态 assets |
| **3301** | **已死** —— morning 后端 shell 撞 2h 上限，lsof 确认 node 子进程也没了 |
| 3100 / 3101 / 3121 | 未运行 |

3301 **刻意不现在重启**：它只服务 morning 验收，而 morning 已裁定排在活动域两波之后（Q1）。
现在起只会再烧一个 2h 窗口然后再次过期。**跑 morning 验收前再起。**
同理 3102 虽活但吃的是旧 outreach CSS，波次在途不重启（NOTES §11.35）。

---

## 迭代日志 · 2026-12-12（第二波契约冻结）

### 研究结论复核：我错了一次，已更正

研究 Agent 判 `pages/activity-management.js`（561 行）唯一活 importer 是
`legacy-activity-workspace.js:19`。我 grep 到 `activity-create-wizard.js:7` 也 import 它，
一度宣称 Agent 错。**再走一层可达性链**：create-wizard 的唯一 importer 是
`activity-center.js:17`，而 `activity-management-entry.js:4` 的 flag
（`shared/registration-capabilities.js:2` = `Object.freeze({unifiedWorkspace:true})`）恒真
⇒ activity-center 不可达 ⇒ create-wizard / create-steps **整条链死**。**Agent 原判正确。**

**连带发现我自己的 brief 缺陷**：给 B 的原生参照清单里含 `activity-create-wizard.js` /
`activity-create-steps.js` 两个死模块。**B 落地后必须盘点是否产出了死代码移植，有则删除。**
（对照 `activity-information-preview.js` 是活的，六处 import，列入参照是对的。）

**教训入 NOTES**：反驳子代理前必须把可达性链走完，不能只看一层 importer。

### spec 写回（主代理独占文件，不与在途 Agent 争用）

先核实发现 §1.2/§1.3/§1.5/§8 **原本就已带正确的 flag 取证与文件名**——漂移在我的 brief，不在 spec。
实际补的是三处真缺口：

1. **§1.3 追加连带死代码清单** + 两层可达性链取证 + 活模块对照。
2. **§6.2 补齐原生参照表**：`pages/activity-management.js`(561)→D2、`activity-service-state.js`、
   `service-records/date-fields/date-state`、`special-schedule-editor/total`、`special-registry-enable`→E。
   并加**同名警示**：`shared/activity-management.js`（纯，已转发）vs `pages/activity-management.js`（DOM，不可转发）。
   `activity-service.js` 虽签名纯但 **`:398 return node`** ⇒ 同样不可转发。
   新增 D1/D2 文件：`blood-week-picker` / `legacy-roster-management` / `publication-panel` / `date-time-field`。
3. **§6.4 拆 D 为 D1/D2 并写明 E→D 顺序**：`legacy:16,:308` 调 `serviceWorkspace` ⇒ D1 依赖 E，反向不成立。

### §6.6 新增：12 条契约逐条裁定

关键三条：

- **契约 3（props 不足）**：**选兄弟扩展，照 C 的既成惯例**——`registration-detail.tsx:67`
  已经 `extends ActivityDetailProps` 加可选 `actionsNode`，且 `:142` 自取详情载荷。
  故 `event/events/data` **不进 props**，各分支自取；只有目录派生量
  （`weekOptions`/`onWeekChange`/`actionsNode`）进冻结本体，**纯可选追加**。
  §6.5「不要另加 prop」已加修订注记。
- **契约 10（eventBase 三副本）**：裁定 **`roster-api.ts:386` 为唯一权威详情读取器**（已支持 `fresh`，C 在用）；
  `draft-api.ts:209` 无 `fresh` 的简化版记技术债，B 交还后收敛。
- **契约 12（§7.4 先例）**：**维持禁止转发 `console/pages/`**。页面层转发会把 DOM 依赖悄悄拖进 shared；
  纯语义先下沉到 `public/app/shared/` 再转发。

### 新冻结件已落地

`_activity/workspace-legacy-model.ts`（主代理独占，E/D1/D2 只读）：
`BloodWeekOption` / `BloodBoard` / `ServiceHandle` / `HoursHandle` / `LegacyDetailProps` / `RegistryDetailProps`。
**刻意独立于 `workspace-model.ts`**，让第二波在 A/B/C 在途时就能冻结而不扰动它们的 tsc。
scoped eslint **ESLINT_EXIT=0**。

service/hours 的**其余 props 刻意不冻结**：`registrations/ledger/kind/actor/state` 的原生类型未取证，
不臆造。裁定由 E 在自己文件里导出 `ServiceRecordsProps`/`HoursEmbedProps`，D1 只读 import；
跨切片冻结的部分只有 handle 与 `bloodBoard?`。

### 在途状态（磁盘 mtime 核实，非 transcript）

`_activity` 28 文件，五个 Agent 全部在写（mtime 距查时 ≤4 分钟）。
C 已替换 `statistics-view.tsx` / `admin-information-drawer.tsx` 两个桩；
`registration-detail.tsx` 已 57KB。**B 的 `detail.tsx` 仍是桩**（B 在做抽屉）。
剩余 `CONTRACT STUB` 三个：`detail.tsx`(B 待替换)、`legacy-detail.tsx`/`registry-detail.tsx`(第二波，预期保留)。

**⚠️ C 已到 149 tool calls，逼近 150 上限** ⇒ 随时可能截断。
C 若 failed，按纪律**先盘点磁盘再定向补完**，不整片重跑。

### outreach-showcase 已交付并**主代理复核通过**

磁盘盘点与 Agent 自述**逐项吻合**：10 文件 / **1116 行**，
`page.tsx` 48 / `showcase.tsx` 124 / `api-limits.ts` 63 / `section.tsx` 40 / `results.tsx` 100 /
`import-panel` 116 / `batch-panel` 138 / `manual-panel` 118 / `edit-drawer` 166 / `list-panel` 203。
**我自跑 scoped eslint = ESLINT_EXIT=0**（未信它的自述）。

逐条复核它的四个关键断言，**全部成立**：

| 断言 | 我的取证 |
| --- | --- |
| flash 中继缺陷 + 桥接修复 | `bindOutreachFlash(notify: OutreachNotify \| null)` 在 `bits.tsx:53`；`dispatcher.tsx:129-132` 确实绑定；先例 `_materials/materials.tsx:54-57` **形状完全一致**。桥刻意放在 `ShowcaseAdmin` **之外**，避免切 tab 卸载时把 dispatcher 的中继清成 null——推理正确 |
| `window.confirm` → `confirmAction` | `list-panel.tsx:21` import、`:46` await。全 showcase 域 `window.confirm/prompt` **只剩注释里的一处描述**，无实际调用 |
| 无新 CSS，复用 `.wsregion*` | `console-activity.css:239-249` 确有 `.wsregion/.wsregion__head/__heading/__body/--dense` |
| `.wspad` | 基础类在 **`console.css:446`**（共享壳层，不是 A 的文件）⇒ 不构成跨域 CSS 依赖问题 |

**待主代理接线（尚未做）**：`dispatcher.tsx:111` 换 `showcase: ShowcaseRegion` + import。
**必须等 outreach-queues 也交付后一次性改六行**——两切片都指向同一注册表，
按 §1.1 裁定归主代理串行落地。`/console/showcase` **暂不入 `routes.ts`**，
未入册 ⇒ 链接经 `isConsoleMigrated` 判未迁移走原生，是安全的。

它报的 `TSC_EXIT=2` 全部落在 `_activity/{admin-information-drawer,contact-drawer,registration-detail,running-detail}.tsx`
——正是在途 A/B/C 的文件，符合 NOTES §11.35 的预期噪声，**不是 showcase 的缺陷**。

### 第二波 E 已启动（第 6 个并行切片）

E 的依赖已全部就位（A 的 hook 31KB、C 的 `roster-api.ts:386`、两个冻结类型文件），故即刻 fan-out。
**brief 前先自读 `special-registry-workspace.js` 全 84 行**，取到大量精确 ground truth
（component 分支改变 tab/列/文案、`state.hours` 缺省 `all` 而非 `todo` 及其原因注释、
`decideRow` 三种 preset 文案、summary 四项、空表 colspan 公式、`selectPending` 受搜索词约束）。

**并据此补了 spec 一个真缺口**：§3.5 原表只有四个端点，
漏了 **`GET /api/volunteer/workflow/registrations/{id}/registry-certificate`**（`:69`，登记凭证图片），
它**不在 `{base}` 下**。已补第五行并要求走 `requestBlob` 而非裸 `<img src>`。
同时注明入口只有三个 prop `{event, data, onChanged}`，且分支 1 不传 `bloodBoard`（印证契约 5）。

### outreach §9.2 **11/11 全部结案**

最后一条「board inspector subtitle 与定义列表行序」逐行对照后**发现实现早已正确**：
subtitle、四行同序、divider、摘要、无 review 的 notice 文案、publication 七行全部与原生一致。
**缺的只是规格文本，不是实现。** 教训入 NOTES §11.40：
悬置项结案前先对照实现，否则可能「照规格重写」反而破坏已正确的代码。

---

## 迭代日志 · 2026-12-12（活动域第二波 fan-out：契约先冻结，四切片并行）

### 上面两处已过时，作废
- :1141-1144「materials 入册推迟」——materials 全系已入册，`CONSOLE_MIGRATED_ROUTES` 现 23 条。
- :1146-1154「在途四切片」——outreach / community / materials-css / portal-rb-form 均已交付结案。
- :1325-1328「dispatcher.tsx:111 换 showcase 待接线、/console/showcase 暂不入册」——**已完成并入册**，
  连同报销三条一起浏览器验收通过（200 / 0 应用控制台错误 / 0 CSP 违规）。

### 串行冻结门（fan-out 前，已绿并已提交 `52b7af89`）
研究 Agent 交付 `/tmp/native-legacy-map.md`：**1391 行 / 111085 字节 / §0–§10**，
含 §9 八条阻塞歧义与 §10 六节已复核附录（rosterPanel 初始 state 链、canReviewActivity 逐字、
legacyRosterState 默认、名单面板构造序、processBoard/repeatNotifications 精确行锚、类型名注）。

主代理独占落地（四片只读）：
- `workspace-legacy-model.ts`：D1↔D2 + D1↔D1-aux 契约，**八条裁定 D-1…D-8 写进文件尾注释**。
- `legacy-api.ts`：13 个读写 + 8 个 payload 类型，**每条路径逐字取证自原生行号**，
  只补 roster/registry/draft-api 没有的。两个陷阱刻意独立成读者：
  per-event `events/{id}/mail-status`（不是全局 `/mail-status`）、`decision:'reset'`
  （不放宽切片 C 已冻结的 `'confirm'|'reject'` union）。
- `workspace-actor.ts`：会话账号读取下沉，detail 与后续切片共用。
- **五个叶桩**（legacy-roster-management / publication-panel / hours-submission-panel /
  schedule-total-drawer / schedule-source-drawer），签名与冻结契约一致，
  publication-panel 用 forwardRef 对齐 hours-embed/service-records 房屋模式。
  建桩的目的是让四片都能独立 tsc，不必等别人的文件出现。
- 门禁：`tsc --noEmit` = 0（冻结后、建桩后各一次），八个新/改文件 `eslint` = 0。

### 八条裁定（binding，已写进契约注释）
| # | 裁定 |
|---|---|
| D-1 | `PublicationMutate` 冻结成四参，**必须 honored acknowledge**；另在 `event['通知草稿']` 变化且字段不 dirty 时重播 baseline。原生 branch-7 丢第四参是被「onChanged 重挂整壳」掩盖的真 bug |
| D-2 | `refreshDirectory()` 是 **catalog-only**（use-activity-workspace.ts:742），不重挂详情；ended-week 自动脱落已由 A 的选择 effect（:656-673）复现 ⇒ 写操作后**分支自己 fresh 重载详情 + `onDirectorySync()`**，不加第二个回调（§6.6 #8） |
| D-3 | 三个 aux 叶归 D1-aux；`canReviewActivity`/`returnActivityApproval` **不重移植**，复用 `approvalAccessOf`(roster-api:485) + `mutateApproval`(draft-api:258) |
| D-4 | 新增 URL 参数 `hoursView`，默认 `scheduledSession(event)?'board':'list'`；服务/时长切换器写 hoursView，报名切换器写 rosterView，一律 replaceState 口径 |
| D-5 | `!parallel()` 逐字渲染 actionsNode；`parallel()` 改建 legacy 工作区菜单（`blood-more-actions`）——是工作区菜单不是行菜单，§6.6 #4 仍成立 |
| D-6 | scroll-clamp 改 `--roster-min-height` 自定义属性 + `setCssVars`，类名走 CSS handoff |
| D-7 | 登记总表时长 tab **直接挂 `ActivityHoursEmbed initialFilter="all"`**；`service-records.tsx` 冻结不改（它 kind='hours' 时不转发 initialFilter） |
| D-8 | `onNavigate` 收 **task 字符串**（`'hours'`）不是 registration id；service-contract 的参数名只是命名错 |

### 在途四切片（文件域互斥，主代理只动 console-activity.css）
| Agent | 独占文件 | 原生 ground truth |
|---|---|---|
| e-registry | `registry-detail.tsx` | `special-registry-workspace.js` 84 行；map §1 |
| d1-core | `legacy-detail.tsx` + 新建 `blood-week-picker.tsx` | `legacy-activity-workspace.js` 488 行 + picker 28 行；map §2/§4/§10.3-10.5 |
| d1-aux | `hours-submission-panel.tsx` / `schedule-total-drawer.tsx` / `schedule-source-drawer.tsx` / 新建 `schedule-source-api.ts` | 44 / 15 / 124 行；map §5.2 |
| d2-inner | `legacy-roster-management.tsx` / `publication-panel.tsx` | `pages/activity-management.js` :85-449 与 :463-561；map §3/§10.1 |

CSS handoff：`/tmp/activity-css-{e,d1,d1aux,d2}.md`；交付报告 `/tmp/handoff-{e,d1,d1aux,d2}.md`。
**`/console/events` 与 `/console/workflow` 仍不入册**——详情分支 1/7 落地并浏览器验收通过后由主代理添加。

### 本波已确证、可直接复用的事实（省掉重复推导）
- 真实 tsc 探针六组全绿：`ServiceEvent extends CatalogEvent`、`ServiceRegistrationRow extends RegistrationRow`、
  `ServiceLedgerRow extends LedgerRow` **新增成员全部可选** ⇒ 基类型可直接赋给子类型；
  `BloodBoard` 可直接赋给 `BloodBoardInjection`。不需要 cast。
- `source-intake-drawer.tsx`（340 行，`useSourceIntakeDrawer`）对应 `activity-source-intake.js`（来源活动纳入），
  **不是** `activity-schedule-source.js`（献血车排班来源与模板）。两者不同，必须新建。
- `hoursLocked`/`hoursReadiness`/`supportsHoursSubmission` **已转发进 shared**，不要重实现。
- 原生 `special-schedule-total.js` 用 **Drawer width 1100**，不是 Modal。

### 已识别未修（不在本波 blast radius 内）
- `ui/overlay/declarative.tsx:84-89` 卸载 cleanup 只 `setCloseGuard(null)`、**不 close overlay**
  ⇒ 跨断点 `narrow ? Sheet : Drawer` 组件类型切换时理论上泄漏一层浮层，影响 **23** 个调用点（本波 grep 实测，前记 24 作废）。
  修法必须是**静默 detach**（摘掉 store entry 但不触发 `onOpenChange(false)`），否则断点切换会把新挂的 Sheet 一起关掉。
  body 由 OverlayHost 渲染，卸载 Drawer 不会卸载 body。**刻意推迟到第二波落地后**——四个子代理正在写抽屉，
  此刻移动共享原语等于在他们脚下改地面。
- `draft-api.ts:209/223` 第四份 `eventBase`/`readActivityDetail`（§6.6 #10 已记技术债）。

### 第二波验收基线（桩态，已取证）

探针 `/tmp/smoke-activity-wave2.mjs`，**14 个深链**，`SMOKE_EXIT=0`。
CSP 过滤已改为 location-based（见 NOTES §11.41），五项计数里四项恒 0。

**fixture 修正（重要，前表作废一条）**：`synthetic-193` **是草稿行**，`?event=synthetic-193` 会被选择解析
重定向成 `?draft=218c8115-…`，永远到不了 legacy 分支。分类器 `branchOf(project, stage, false)` 恒传
`hasDraft=false`，而 `detail.tsx:74` 的 `if (row.draft) return 'draft'` 在 legacy 之前 ⇒ 分类器无法识别草稿。
改用**子班次 id**：`legacy-scheduled-single` = `synthetic-196`（synthetic-195 的子班次），
新增 `legacy-scheduled-running` = `synthetic-247`（进行中排班）。
另实测：**没有任何 scheduled project 的 sessionCount===1**，单班次板只能由子班次 id 到达。

桩态 census 已存 `/tmp/wave2-baseline-census.json`。要点：
- `directory` / `workflow-alias`：`[data-slot="panel"]`=5，其余业务 marker 全 0。
- `registry-*`：panel=0，只有「正在加载登记总表…」。
- `legacy-*`（除 scheduled-single 旧 fixture）：panel=0，只有「正在加载历史活动工作区…」。
- ⇒ **落地后必须看到 marker 从 0 变正**，「clean」本身只证明无错误、不证明功能存在。

**已抓到的真实缺陷（E 切片在途，不代改）**：`registry-component`（synthetic-254）报
`In HTML, <div> cannot be a child of <tbody>` —— `registry-detail.tsx` 的
`.activity-registration-table.registry-table > table > tbody` 里塞了 `<div>`。
`registry-province` 干净 ⇒ 只在 component-donation 分支触发（疑似空态/提示行直接放进 tbody）。
E 的进度行正是「Check React validateDOMNesting rules for tbody parent」，已在自查。落地后复跑探针核对。

### 已结案的原生 quirk 复核

`compact:true` 名单内形 —— **web 已完整复现，无需修改**：
- 原生 `activity-legacy-roster.js:27` 就地清空 `position/session/campus/leave` 并锁 `order:'asc'`；
  `:177` 筛选条在 compact 下只留 `[search,date,status]`（**连 reset 一起丢掉**）。
- web `legacy-roster.tsx:454` 改为**派生 view**（不反写父级，符合 §6.6 #7），
  `:464` `matches(row, view)`、`:544-545` 排序、`:582-597` 控件值全部读 `view`；
  `:586/:593` 两个 `compact ? null : (<>…</>)` 把 position/session 与 campus/leave/order/**reset** 一起隐藏。
  ⇒ 语义与原生一致，且避免了原生「就地改父级 state」的副作用。

---

## 迭代日志 · 2026-12-12 · utility-collision 收尾与第三次 false green

### 已完成
- **shell.css 删除的最终 blast radius 已证明为全站 no-op**：位置忠实探针
  `measured=68 elements=218`、`TOTAL_DIFFS=0`、`restoreClean all=true`、0 error records。
- **utility-collision 全站审计**（`/tmp/utility-collision-audit.mjs`）：559 条单类 display 规则、
  40 处类名共存、8 处 display 不一致，其中 7 处涉及被删的三条。
  六处去掉多余 utility（directory / detail / final-hours-detail / registration-detail /
  running-detail / community copy-code），**一处刻意保留**（registry-detail:537，原生逐字带 `stack-3`）。
  依据一律是原生同一元素的类名清单，详见 NOTES §11.49 ②。
- **`console-outreach.css:803` 补 `gap: var(--s2)`**：该皮肤原本缺 gap，间距全靠 `row-2`，
  去 utility 不补 gap 会丢 code↔icon 的 8px。
- **selectWeeks 功能缺口已修**：`LegacyRosterPanel` 新增 prop，两处挂载注入，
  排班场次列表视图不再弹「周次选择尚未接入」。
- `tsc --noEmit` 全 web + scoped eslint（_activity / _outreach / community）→ **TSC_EXIT=0 / LINT_EXIT=0**。
- root 原生门禁 `npm run verify` → **ROOT_EXIT=0**。

### 抓到的第三次 false green（探针缺陷，非应用缺陷）
wave3 报「18/18 target 200、nesting 0、SMOKE_EXIT=0」，但 `census.url` 显示
**9 个 target 的 `event` 参数被丢掉，落在 `?draft=2eda5a95-…`**（草稿编辑器）。
根因：`synthetic-195 / 196 / 199 / 253` **在 catalog 里不存在**，应用正确回退。
⇒ 本波新组件所在的整片并行 surface 从未被测到，「marker 全 0」是测错面而不是没渲染。
另：wave2 用 `synthetic-254` 当 registry-component，但它现在是**校内服务排班**（scheduled），
所以 wave2 抓到的 `tbody > div` 嵌套缺陷**也从未在真 registry 行上复验过**。
fixture 已从 143 行变为 147 行，**跨波复用 id 必须先对 catalog 核实**。

### 真实 fixture 地图（`/tmp/fixture-classify.mjs`，import 原生 shared 谓词）
147 行 = 95 `synthetic-N` + 52 `BS-*`。
scheduledParallel **72 行 / 7 家族**（212-217 / 226-241 / 244-251 / 254-261 / 264-265 / 268-269 / 274-305），
全部 `supportsHoursSubmission=false`；generatedBlood 52 行全 409；
registry **2 行**（270 province-service、271 component-donation）；ordinaryHours 21 行。
状态：报名中 81 / 进行中 10 / 已结束 53 / 待审核 2 / 草稿 1；**`可发布` 0 行**。

### 进行中
- `/tmp/smoke-activity-wave4.mjs`（后台 b97zqotqt）：23 target，id 全部核实过，
  新增 **URL 保真断言**（`EVENT_DROPPED` hard fail）与**每 target 期望标记**（`MISSING:` hard fail）。
  关键新 target：`synthetic-1&scheduleTask=hours`（时长表提交面板）、`synthetic-159`（PublicationPanel）、
  `synthetic-271`（真 component-donation，复验 tbody 嵌套）、`synthetic-274`（30 行 3 周次，验周次选择器）。

### 待办（本轮）
1. 读 wave4 结果，按 `MISSING`/`EVENT_DROPPED` 定向修复（≤3 次后换路径）。
2. `/console/events` 与 `/console/workflow` 入册 `CONSOLE_MIGRATED_ROUTES`，同步改 events/page.tsx:10-11 注释。
3. 停 dev → 复查 tsconfig 注入行 → `node scripts/check-web.mjs`。
4. 刷新 served CSS 复跑三门禁（2 links / dup 0 / 缺口分类基线）。
5. 秘密重扫 → 按名 staged → WANGLEVY9 身份提交 → 推送迁移分支。
6. 向 Owner 报告 52 个 BS-* 409（预存在、两检出一致，阻断献血看板本地验收）。

## 迭代日志 · 2026-12-12 · wave4 三个失败结案（全是探针期望错）+ 可达性穷举

**结论：应用零缺陷。** wave4 的 `TARGETS_FAILED=3/23` 三条全部是探针期望写错，已逐条取原文证伪：

1. `super:parallel-list` 缺 `.activity-roster` —— `legacy-detail.tsx:314` **rosterView 缺省就是 list**，
   wave4 的 `parallel-board`（不传参）和 `parallel-list`（传 list）测的是同一个面。
   且并行列表视图用的是 `LegacyRosterPanel`（`.legacy-roster__*`），
   `.activity-roster` 只属于 `LegacyRosterManagement`（非并行普通名单）。
2. `super:legacy-hours-panel` 缺 `.hours-submission-panel` —— `?scheduleTask=` **只驱动并行分支**；
   `synthetic-1` 是 registering，永远停在 `renderRegistration()`。
3. `organizer:parallel-multiweek` 缺 `.blood-week-picker` —— `synthetic-274` 的 owner 是 **synthetic-super**；
   后端对越权账号**裁掉 `special.v`** 并 403 detail，`specialActivity` 要 `v===1`（已读原文核实）
   ⇒ organizer 侧 `scheduledSession=false` → `read-only` 分支，
   正确渲染 `information-detail.tsx:349` 的「当前账号无此活动的操作权限，仅可查看活动信息。」

**新增确证：`HoursSubmissionPanel` 在本地 fixture 集里 0/37 可达。**
`/tmp/hours-reachability.mjs` import 原生谓词穷举全 catalog：
`projects=37`，`branch tally {legacy:30, final-hours:4, running:1, registry:2}`，`HOURS_PANEL_REACHABLE=0`。
两条必要条件本地互斥：parallel 项目全部 `supportsHoursSubmission=false`；
非 parallel 的 running/hours/ended 全部带 `workspaceSubmission:true` 而被提前分派到不挂该面板的分支。
原生两个调用点（`legacy-activity-workspace.js:310`、`activity-center.js:585`）都是 legacy 面，web 合并为一处，忠实。
试图用 `stop` 端点驱动 fixture 三次失败（403 csrf → 补 token → 409「只有已开放的献血车班次可以停点」），
普通活动无 start 端点 ⇒ 按 ≤3 规则换路径，改为反向断言。

**已完成**
- utility-collision 全站审计结案（六去一留），TSC_EXIT=0 / LINT_EXIT=0
- shell.css 删除的位置忠实 blast radius：68/68、218 元素、TOTAL_DIFFS=0
- wave4 首次真正测到并行面：23/23 全 200、nesting 0、0 pageErrors/CSP/badDocuments/failedRequests
- 三道 CSS 门禁复跑与基线逐项一致：2 links、1063 rules / 0 dup / depth 0、REAL 8 / HOOKS 34 / NOISE 18
- 秘密重扫 25 个改动文件：0 可疑行
- NOTES §11.49 ⑥ 的错误结论已就地更正；新增 §11.50 七小节（NOTES 1326 → 1403 行）

**本轮已完成（2026-12-12）**
- wave5 修正三处期望后 **`ALL_TARGETS_PASS=24`、`SMOKE_EXIT=0`**；
  0 pageErrors / 0 failedRequests / 0 cspEvents / 0 badDocuments / nesting 0；
  唯一 2 条 consoleErrors 是已知 `BS-*` 409
- 第四次探针期望错已结案：`.activity-pending-tasks` 只由 `legacy-detail.tsx:1461` 发射（legacy 分支独有）；
  188 走 running、160 走 final-hours，与可达性穷举的 branch tally 吻合
- `/console/events`、`/console/workflow` 已入册 `CONSOLE_MIGRATED_ROUTES`（23 → 25），
  `events/page.tsx` 注释同步更新
- 入册后导航实测 `/tmp/nav-registry-check.mjs`：**`NAV_PASS`**，
  侧栏点「活动管理」document 响应 delta=0（真客户端路由）、`.activity-v2=1`、
  未迁移的「工作助手」href 仍是 `/console/agent`、workflow 别名冷加载 board=1
- 第五次探针期望错已结案：桌面自动选中会给裸 `/console/events` 追加 `?draft=`
  （`use-activity-workspace.ts:362` 复刻原生 :584-606）⇒ 断言 pathname 而非整个 URL
- `TSC_EXIT=0` / `LINT_EXIT=0`；`web/tsconfig.json` 两行 `.next-console4c` 注入已删，`git diff` 为空
- **`node scripts/check-web.mjs` → `GATE_EXIT=0`**，尾行「Next sibling gates passed: typecheck, lint, standalone build.」
- 秘密重扫 26 个改动文件：0 可疑行
- NOTES 新增 §11.51（wave5 全绿 + 入册导航实测 + 五次同类错误的方法论沉淀）

**新增确证：合成后端的鉴权接口覆盖面（`/tmp/auth-surface-probe.mjs`，3123）**
| 端点 | 状态 |
| --- | --- |
| `GET /api/auth/session` | 200 |
| `POST /api/auth/login` | 200 |
| `POST /api/auth/logout` | 200 |
| `GET /api/auth/account` | **200**（推翻 `_reimbursements/summary.tsx:197` 注释里的 404 说法，那指另一个 preview 服务） |
| `GET /api/portal/workflow/me` | 200 |
| `GET /api/auth/registration-config` | 404「合成界面测试不提供此接口」 |
| `POST /api/auth/{register,email-codes,verify-email,reset-password,change-password,change-password/code}` | 全 404 |

⇒ 账号域 6 条路由里，`/login`、`/me`（含 `/console/login`）本地可端到端验收；
`/register`、`/verify-email`、`/reset-password`、`/change-password` **只能验错误态渲染**（404 → ErrorState）。
这是 fixture 覆盖缺口，不是应用缺陷；页面仍须建全，且 404 必须走统一 ErrorState。

**待办**
1. root `npm run verify` 绿 → 按名 staged → `GIT_AUTHOR_*`/`GIT_COMMITTER_*`=WANGLEVY9 提交 → 推送迁移分支
2. 冻结 `web/lib/auth.ts`（主代理串行写）后再 fan out 剩余 23 条路由
3. 向 Owner 报告 fixture 覆盖缺口：52 个 BS-* 全 409、`.source-registration-card` 不可达、
   `ready` 发布分支 0 行、`HoursSubmissionPanel` 0/37 可达、注册/验证/改密 6 个端点 404

---

## 全站路由缺口普查（2026-12-12，逐条对照 `public/app/main.js:142-205` 的 `defineRoutes`）

原生共 58 条路由项（含别名与 redirect）。web 现有 38 个 page.tsx（portal 13 + console 25）。
**剩余 23 条未迁移**，这是下一轮 fan-out 的完整清单。

### 管理端缺 4 条
| 路由 | 原生 handler | guard | 备注 |
| --- | --- | --- | --- |
| `/console/agent` | `console/pages/agent.js` | `requireConsoleSession` | 导航「工作助手」，运营支持组 |
| `/console/data` | `console/pages/data.js` | `requireConsoleScope('data')` | `consoleSection` 归到 `/console/admin` |
| `/console/community/morning` | `console/pages/morning.js` | `requireConsoleScope('community')` | web 只有 `community/birthday` |
| `/console/login` | `console/pages/login.js` | `redirectIfSignedIn` | 管理端登录面 |

`/console/settings` 原生是 redirect 到 `/console/admin?view=status`（main.js:204），web 已建独立页，保持。

### 公众端缺 19 条
- 活动：`/workflow-events`、`/events/[eventId]`
- 物资：`/materials/borrow`、`/materials/return`、`/materials/reimburse`、`/materials/rooms`、
  `/materials/inbound`（原生 redirect → `/materials/return`）
- 宣传：`/submit`、`/photos`
- 游戏：`/games/uno`、`/games/climate`
- 站点：`/status`、`/about`
- 账号：`/login`、`/register`、`/verify-email`、`/reset-password`、`/me`、`/change-password`

### 注册表现状（入册只能由主代理做）
- portal `MIGRATED_ROUTES`（`web/lib/navigation.ts:39-52`）12 条 + `MIGRATED_DYNAMIC`(:55) 1 条 = 13
- console `CONSOLE_MIGRATED_ROUTES`（`web/components/console/routes.ts:20-44`）23 条，
  `/console/events`、`/console/workflow` 待本轮 wave5 绿后入册 → 25

### 下一轮 fan-out 切片（文件域不相交）
1. **账号域**（6 条）：`web/app/(portal)/{login,register,verify-email,reset-password,me,change-password}/`
   + `web/components/portal/_account/`。原生 `portal/pages/{login,register,verify-email,reset-password,me,change-password}.js`
2. **物资子页域**（5 条）：`web/app/(portal)/materials/{borrow,return,reimburse,rooms,inbound}/`
   + `web/components/portal/_materials/`（新目录，不动 `_materials` 管理端域）
3. **活动公众域**（2 条）：`/workflow-events`、`/events/[eventId]` + `web/components/portal/_events/`
4. **宣传投稿域**（2 条）：`/submit`、`/photos` + `web/components/portal/_outreach/`
5. **站点信息域**（2 条）：`/status`、`/about` + `web/components/portal/_site/`
6. **游戏域**（2 条）：`/games/uno`、`/games/climate` + `web/components/portal/_games/`
7. **管理端补页域**（4 条）：`/console/{agent,data,login}`、`/console/community/morning`
   + `web/components/console/_ops/`（agent/data）与 `_community/`（morning）

CSS 所有权：各切片只新建自己的 `web/app/styles/<slice>.css`；`globals.css` 的 `@import` 追加与
两个注册表由主代理统一落地，避免并行写同一文件。

## 迭代日志 · 2026-12-12（活动域结案 + 全站剩余 23 条路由 fan-out）

### 已提交并推送 `00e7408b`

活动管理补齐波（26 文件 / 7690 insertions / 46 deletions）：普通名单管理、发布控制、
整份时长表、献血周次选择、排班源与合计抽屉；守卫槽让位修复；shell.css 去重复结构声明；
六处 utility 冲突清理；`/console/events` 与 `/console/workflow` 入册。

验收取证（全部读输出文件里的真实退出码，不信后台通知的 exit 0）：
- `ALL_TARGETS_PASS=24`、`SMOKE_EXIT=0`；nesting violations 0；0 pageError / 0 CSP / 0 failedRequest
- `NAV_PASS`、`NAV_EXIT=0`：document 响应 before=1 after=1（delta 0），`.activity-v2=1`、
  panels=5、`aria-current` 指向 events、workflow 别名 board=1
- `GATE_EXIT=0`（check-web 尾行「Next sibling gates passed: typecheck, lint, standalone build.」）
- `ROOT_EXIT=0`（3857 pass / 0 fail / 2 skipped）
- `SCAN_EXIT=0`（26 文件 0 可疑行）
- 六处结构类移除逐个核验：`.community-copy-code`(community.css:461)、
  `.activity-blood-directory__shortcuts`(console-activity.css:2372/2796)、
  `.activity-registration-content`(:1345/3270)、`.outreach-copy__btn`(console-outreach.css:803)
  **四个选择器都自带 display+gap ⇒ 无布局回归**

### 串行冻结门（fan-out 前，主代理独占）

1. **`web/lib/auth.ts`（新建）** —— 逐字对照 `public/app/core/api.js:350-445`。
   会话语义是契约：`login`/`verifyEmail` → `setSession(payload)`；
   `resetPassword`/`changePassword` → `setSession(null)`；`logout` → try/finally `setSession(null)`。
   资料层：60 秒内存缓存 + 并发合流 + `profile_obsolete` 守卫 + `account-profile-updated` 事件。
   **偏差（刻意）**：原生用 `sessionVersion` 计数判身份变更，web 改为订阅 `onSessionChange`
   比对 username——`lib/api.ts` 已有自己的会话模块，再加一个平行计数器会两处漂移。
   `RegistrationConfig` 类型按服务端真实响应（`lib/identity/api.js:168-172`）写死。
2. **`@njuredcross/shared/password-policy`（新四件套）** —— 源 `public/app/core/password-policy.js`，
   6 个导出。parity 测试 `test/password-policy.test.mjs` 4 例，**shared 全量 172 pass / 0 fail**。
3. **`web/lib/upload.ts`（新建）** —— 四个 XHR 助手，`loadVerdict` 三态把判定差异显式化：
   `ok`（单张严格）/ `payload`（批量部分成功 resolve）/ `status`（直传只看 2xx）。
   `traceUpload` phase=`upload`、sameOrigin=false 时不铸 clientTrace 不发自定义头、
   durationMs 钳 30 分钟、status>=400 覆写 outcome 为 `http`。
   **忠实保留的原生怪癖**：`mediaUpload` 的 `let loaded = 0` 从不递增，
   所以长度不可计算时的回退分支恒报 0%。已在代码注释里写明是照搬。
4. **`/tmp/fanout-common-brief.md`** —— 所有切片共享的硬约束单源（11 节）。

### 切片重划（原 7 片按原生体量拆成 10 片，避免撞 150 回合上限）

| 切片 | 路由 | 原生行数 | 状态 |
| --- | --- | --- | --- |
| auth | /login /register /verify-email /reset-password /change-password /console/login | ~890 | 在途 |
| me | /me（birthday 412 + legacy 277 + skills 228） | 917 | 在途 |
| events-public | /workflow-events /events/[eventId] | 538 | 在途 |
| materials-public | /materials/{borrow,return,reimburse,rooms,inbound} | ~400 | 在途 |
| site | /status /about | 224 | 在途 |
| uno | /games/uno | 1578 | 在途 |
| climate | /games/climate | 579 | 在途 |
| console-ops | /console/agent /console/data | 1453 | 待启 |
| console-morning | /console/community/morning | 942 | 待启 |
| outreach-submit | /submit /photos | 待测 | 待 upload.ts 门禁绿 |

文件域：各切片只拥有自己的路由目录 + 一张新建 `web/app/styles/<slice>.css`。
`globals.css` 的 `@import`、两个注册表、`packages/shared` 转发、`lib/**`、`ui/**`、`shell/**` 全部主代理独占。

### 本轮新确证的原生事实

- `materialsRoute = (loader) => loader`（main.js:82）是**恒等函数，没有额外门**。
- `/materials/reimburse` re-export `./reimbursements.js` ⇒ 与已迁移的 `/reimbursements` 同一页面，web 侧复用 view。
- `/materials/inbound` guard 直接 redirect → `/materials/return`。
- `/materials/rooms` 是**故意的建设中占位页**（emptyState + notice），不是缺陷。
- `redirectIfSignedIn`（main.js:136-140）：未登录放行；已登录 → `hasConsoleAccess() ? '/console/overview' : '/me'`。
  **两个登录面共用这一条。**
- `/me` 入口是运行时分流：`birthdayAvailable()` 决定 `me-birthday.js` 还是 `me-legacy.js`。
- `publicFirstPaint`（main.js:231）= `['/', '/events', '/about', '/status', '/showcase']` + `/events/*`。
- 只有三个原生页面用 XHR 上传助手：`console/pages/showcase.js`（已迁移）、
  `portal/pages/photos.js`、`portal/pages/submit.js`。**其余切片不依赖 upload.ts。**
- `lib/games/` 存在服务端游戏模块——uno/climate 切片可能需要，已在 brief 里要求先查端点。

### 切片最终划分（13 片，全部已启动，文件域不相交）

上表的 10 片在实测原生体量后进一步拆分：`console-ops` 拆成 agent-core / agent-editors / console-data，
`outreach-submit` 拆成 submit / photos。理由是 agent 域实测 **2528 原生行**（页面 1081 + 七个兄弟模块 1292 + shared 155），
单片必撞 150 回合上限；submit 982 + photos 865 同理。

| 切片 | 路由 | 原生行数 | 文件域 |
| --- | --- | --- | --- |
| auth | /login /register /verify-email /reset-password /change-password /console/login | ~890 | `(portal)/{login,register,verify-email,reset-password,change-password}`、`(console)/console/login` |
| me | /me | 917 | `(portal)/me` |
| events-public | /workflow-events /events/[eventId] | 538 | `(portal)/workflow-events`、`(portal)/events/[eventId]` |
| materials-public | /materials/{borrow,return,reimburse,rooms,inbound} | ~400 | `(portal)/materials/{borrow,return,reimburse,rooms,inbound}` |
| site | /status /about | 224 | `(portal)/{status,about}` |
| uno | /games/uno | 1578 | `(portal)/games/uno` |
| climate | /games/climate | 579 | `(portal)/games/climate` |
| agent-core | /console/agent | 1835 | `(console)/console/agent`、`_ops/agent-{api,view,conversation,candidate-panel,revision-panel,bits}` |
| agent-editors | （同上页面的三个叶子） | 538 | `_ops/agent-{activity,writing,design}-editor.tsx` |
| console-data | /console/data | 372 | `(console)/console/data`、`_ops/data-*` |
| console-morning | /console/community/morning | 942 | `(console)/console/community/morning`、`_community/morning-*` |
| submit | /submit | 982 | `(portal)/submit` |
| photos | /photos | 865 + 70 | `(portal)/photos` |

### 本轮新增的冻结契约（主代理独占，切片只读）

1. **`web/lib/upload.ts`** —— 四个 XHR 助手。`loadVerdict` 三态：
   `ok`（单张附件：2xx **且** payload.ok）/ `payload`（批量：2xx 且 body 可解析，**ok:false 也 resolve**）/
   `status`（直传云盘：只看 2xx）。**这个判定差异就是契约**，合成一个通用上传器会同时破坏两端。
   tsc 0 / scoped eslint 0。
2. **`@njuredcross/shared/agent-workflow`** + **`@njuredcross/shared/agent-draft-candidate`**（两个新四件套）。
   parity 测试 `test/agent-workflow.test.mjs` 9 例。**shared 全量 181 pass / 0 fail。**
3. **`web/components/console/_ops/agent-model.ts`** —— agent-core 与 agent-editors 之间的接缝：
   `AgentEditorProps {task, initialDraft?, onSave}` → `AgentEditorHandle {isDirty()}`。
   三个编辑器实现成 `forwardRef + useImperativeHandle`（房屋先例 `_activity/hours-embed.tsx:242`）。
   **接缝故意窄**：实测三个编辑器只读 `task.{activity,writing,design}Draft` 与 `initialDraft`，
   所以页面更宽的 task 类型结构化可赋值即可，不需要共享完整类型。

### 本轮新确证的原生事实（补前表）

- **`assessAgentDraftCandidate` 的 `issues` 是「字段名 → 中文提示」的对象，不是数组。**
  我先按数组写了断言与 `.d.ts`，实测后两处都改正。空 writing 草稿 issues = `{title:'请填写推文标题', body:'请填写推文正文'}`；
  填上 title+body 后 `complete=true, issues={}`。design 空草稿的 `palette` 默认 `'rose'`、`layout` 默认 `'editorial'`（**不是空串**）。
  `normalizeAgentDraftCandidate('activity',{capacity:'12'}).capacity === 12`（字符串强转）；`{title:null}` → `''`。
- **原生 `logout()` 在 `finally` 里 `setSession(null)`，失败也清会话**（core/api.js:439-445，调用方 console/shell.js:523）。
  web `account-menu.tsx` 原来只在成功分支 `clearSession()` —— **这是一处真实偏差，本轮已改用 `auth.logout()` 对齐**。
  同时把头像上传改走 `auth.updateAvatar(form)`（原生 `updateAvatar` 也是纯 request，会话合并留在调用方，行为不变）。
- `CommunityNav`（`_community/community-nav.tsx:22`）已支持 `active='morning'`，morning 切片直接复用，不另写导航。
- `/submit` 与 `/photos` **路由层无 guard**，但页面自己用 `isSignedIn/loginRequiredPanel/redirectIfAuthError`
  ⇒ 未登录渲染「需要登录」面板，**不是路由重定向**。已在两份 brief 里写明，防止切片擅自改成 PortalGate。
- `mediaUpload` 的 `let loaded = 0` 确认从不递增（core/api.js:854）——**原生潜在缺陷，已忠实照搬为 `const loaded = 0`**，
  不在迁移中顺手"修"。eslint 的 `prefer-const` 正好逼出这个选择。

---

## 迭代日志 · 2026-12-12（串行冻结门已提交 + 全站路由普查 + auth 切片接管）

### 提交记录

`e1232582`「feat(web): 冻结鉴权、上传与 AI 助手契约，供剩余路由并行实现」
14 files / 968 insertions / 4 deletions，已推送 `00e7408b..e1232582`。
只含主代理自有文件（lib/auth.ts、lib/upload.ts、_ops/agent-model.ts、account-menu.tsx、
shared 三个四件套 + package.json + task_plan.md）。**13 个切片的在途目录全部仍未跟踪，未被卷入。**
`git diff -- web/tsconfig.json` 为空。

### 🔴 全站路由普查（本轮新建立的分母，此前一直没有权威清单）

原生 `public/app/main.js:143-204` 共 **61 条路由**（公众端 32 + 管理端 29）。
两张 strangler 注册表现已入册 **38 条**（portal 12 静态 + 1 动态正则；console 25）。
**61 = 38 已入册 + 21 切片在途 + 2 无人认领。** 算式闭合，无遗漏。

在途 21 条：
- 公众端 18：`/events/:eventId`、`/materials/{borrow,return,reimburse,rooms,inbound}`、
  `/games/{uno,climate}`、`/submit`、`/photos`、`/status`、`/about`、
  `/login`、`/register`、`/verify-email`、`/reset-password`、`/me`、`/change-password`
- 管理端 3：`/console/community/morning`、`/console/agent`、`/console/data`

**🔴 2 条无人认领的路由（本轮发现，此前 13 切片表漏了它们）：**

1. **`/workflow-events`**（main.js:144 → `portal/pages/workflow-events.js`，131 行但行长极密，22 个 import）。
   这是**献血工作流的公众端班次报名页**：班次日历、心愿清单（满员提醒）、报名提交、
   请假/签到、报名记录（active/history）、参与须知。`portalSection()` 已把它归到 `/events`。
   **不能现在 fan-out**：它依赖的 `closed-activity`、`participation-guide`、`attendance-photo`
   三个 helper 正被 events-public 切片写进**它自己的** `web/app/(portal)/events/[eventId]/_eventId/`；
   另有 6 个 helper（`activity-personal-card`、`booking-presentation`、`blood-calendar`、
   `ordinary-sessions`、`registration-presentation`、`workflow-links`）web 侧完全不存在。
   ⇒ **必须等 events-public 交付后**，由主代理把三个共用 helper 提升到
   `web/components/portal/events/`（主代理自有的共享目录），再实现本页。现在开片会撞文件所有权。
2. **`/console/login`**（main.js:178 → `console/pages/login.js`，157 行，guard `redirectIfSignedIn`）。
   依赖 auth 切片的 `login/_login/{auth-bits,auth-flow,signed-in-gate}`。
   ⇒ **等 auth 交付后由主代理实现**（薄壳复用同一批原语），不另开片。

**结论：13 切片 ≠ 全站。剩余 2 条是 wave-2 尾巴，归主代理，按依赖顺序排在 events-public / auth 之后。**

### auth 切片撞 150 回合上限 → 主代理接管

通知 status=failed（`Reached the maximum turn limit (150)`，175 tool uses / 998s）。
**按纪律不信 failed 状态，盘点磁盘**：五个路由目录全部已写盘，共 1876 行——
`login/`（page 16 + auth-bits 130 + auth-flow 73 + signed-in-gate 118 + login-view 335）、
`register/`（16 + 397）、`reset-password/`（11 + 243）、`verify-email/`（11 + 225）、
`change-password/`（20 + 297）。
**缺的是收尾而非实现**：`web/app/styles/auth.css` 不存在，`/tmp/handoff-auth.md` 不存在。
⇒ 它是在「写 CSS + 自核验」阶段耗尽回合的。主代理接管：跑 scoped tsc/eslint → 补 auth.css →
globals.css 入册 → 注册表入册 → 浏览器验收。

---

## 当前状态（2026-12-12 03:51）

### 路由覆盖：61/61，有脚本可核对

`node /tmp/route-inventory.mjs` → `native=61 / page.tsx=62 / registered=59 静态+2 动态`，
缺页 0、未注册 0、多余注册 0。分母取自 `public/app/main.js` 的 `defineRoutes([` 表。
`web` 全站 `tsc --noEmit` **exit 0**。

第 62 个 page 是 `/foundation`——阶段①的冻结原语展示页，**原生没有这条路由**。
已核实全站无任何入链（只有它自己的 demos 引用自己的遥测 route 名）。
它不在 61 条切换清单里，生产 nginx 永远不会把它路由到 Next，属内部设计参考。

### 已提交（迁移分支，尚未推送）

- `e1232582` 冻结鉴权 / 上传 / AI 助手契约
- `ef18d011` 修模块晚加载导致的资料失效 + SelectMenu 受控告警（`/me`+`/photos` 85/85，
  `/console/login` 邻域门 60/60）
- `8a7fa0e7` 补全遥测路由脱敏闭集（页面 27→0、接口 94→2 掩码；native 13/13、
  shared parity 187/187）
- `3ea60ad4` shared 转发 `combineSignals`（两端中止原因判定一致，6/6）
- `7c44f3a1` GET 读带上 native 的 12s 预算 + 6s 静默计时 + 一次重试（挂起的读变 408）
- `5711822f` 登录/注册/找回密码/验证/改密 + 两端 gate 改走客户端路由
- `f4532ea7` 活动详情、物资四子页、会员中心、静态公众页、投稿/影像/两个游戏（104 文件）
- `cf2e4df0` 管理端 AI 助手、数据中心、早安社区模块（33 文件）
- `49f543f6` 已迁移页面的 42 份样式表入册 `globals.css` + 路由注册 + NOTES §11.57

每个提交自洽：imports 与注册只引用该提交里已存在的文件。为此 `/workflow-events`
暂缓注册，等它的样式表落地后与页面一起提交。

推送刻意推迟：`scripts/check-web.mjs` 要 `npm ci` + 停 dev，而在途切片还在写盘。
**CI 只在 `push:[main]`/PR/dispatch/schedule 触发，推迁移分支不跑 CI**，
所以推送前必须本地把六步门跑绿。

### 🔴 已修的真实缺陷：活动详情双重编码（影响所有排班活动详情链接）

`/events/:eventId` 对**任何** id 都请求 `/api/public/events/workflow%253A…`（`%253A`
是 `:` 被编码两次），因此 17 条可解析的 fixture 活动详情全部 404、页面空白。

取证链（不是探针写法问题）：
① 原始冒号 URL 与 `%3A` URL **两种写法都**产出 `%253A`；
② `web/lib/api.ts:185` 是 `fetch(path, init)`，原样透传，客户端没有二次编码；
③ 用 `preview%2Dfirst%2Daid`（连字符无需编码）探针得到 `preview-first-aid`
⇒ Next **会**解码非保留字符转义，但**保留** `%3A` 这类保留字符转义；
④ 原生 `public/app/core/router.js:110` 是
`params[key] = decodeURIComponent(match[index+1] || '')`，**显式解码**，
再由 `public/app/core/api.js:691` 的 `encodeURIComponent` 编码一次。
⇒ 原生契约是「参数已解码、边界编码一次」，web 漏了解码那一半。

修法：`event-detail-view.tsx` 按同仓既有先例
（`morning-card-detail-view.tsx:40-46`，该切片当初就做对了）在组件内
`useMemo` + `try/catch` 解码，`loadEventDetail` 与 `peekEventDetail` 同用
`resolvedId`，投影缓存键保持一致。

验证：`/tmp/dynamic-routes-probe.mjs` 从 **8 pass / 19 fail → 25 pass / 2 fail**。
两条 registry 分支现在渲染出正确活动名（`省血液献血车`、`成分献血`），
workflow 交接落到 `/workflow-events?event=synthetic-1`。
剩 2 条失败全是 morning 卡片 fixture 缺口（见下）。

### 🔴 第二个本地不可达：morning 广场卡片详情

`/api/morning/cards` 在 `lib/morning/*` 有真实实现、`tests/morning-invitations.test.mjs`
有覆盖，但**没有任何 preview fixture 服务它**：`scripts/preview-workflow.mjs`
全文无 `morning` 字样。⇒ 广场渲染不出卡片链接，`cardId` 无法解析，
`/morning/plaza/:cardId` 在本地浏览器里不可达。这是服务端 404，与用哪套壳无关，
**不是迁移回归**。与献血日历并列为两个实质覆盖洞，须向 Owner 明说。

### 本轮随手修掉的 5 个 a11y / 渲染缺陷（CSS 切片报出，主代理核实后修）

先核原生：`public/app/portal/pages/workflow-events.js` **全文没有** keydown /
Arrow / `.focus()` ⇒ 两个 radiogroup 的方向键导航都是 web 新增能力，
因此「新增能力自身不正确」是缺陷，修它不构成对原生的背离。

1. `blood-calendar.tsx` `onGridKeyDown` 只 `.click()` 不 `.focus()`：
   方向键/Home/End 改了 `aria-pressed` 却不移动键盘焦点。改为 click + focus
   （对齐同仓 `ordinary-sessions.tsx:95` 的既有写法）。
2. `ordinary-sessions.tsx` `tabIndex={selected || (!date && value===dates[0]) ? 0 : -1}`：
   选中值一旦不在 `dates` 里，整组没有任何 `tabIndex=0`，Tab 进不去。
   改为 `tabDate = dates.includes(date) ? date : dates[0]`。
3. 日期按钮 `aria-label` 漏掉班次数（`<small aria-hidden>` 把它藏了）：
   补 `，N 个班次 / 暂无班次`。
4. `.blood-calendar__legend` 是带 `aria-label` 的裸 `div`，无 role ⇒ 名字不暴露：
   补 `role="group"`。
5. `booking-week-picker.tsx` `viewingMonth` 初值 `''`，开弹窗的 effect 在绘制后才跑
   ⇒ 闪一帧「 年  月」。改为用 effect 同一个值做惰性初值，并去掉随之失效的
   `year || ''` 兜底。

### 在途

- `slice-activity-bits-css`：写 `web/app/styles/portal-activity-bits.css`。
  **跨路由样式洞**（上一个切片报出、主代理独立复核）：
  `web/components/portal/events/activity-bits.tsx` 的 `booking-identity`、
  `booking-wishes`、`blood-wish-row`、`participation-action`、
  `registration-callout`、`booking-appointment`、`workflow-slot-summary`
  等 BEM 家族在 web 侧**零规则**，而该文件被 **12 个组件/页面**引用
  （workflow-events 四个、活动详情、closed-activity、participation-guide、
  registration-drawer、special-registry、position-roster、personal-activity）。
  原生源在 `public/styles/booking.css`，另有 `cube.css`/`portal.css`/`refinement.css`
  的补充规则。该切片只拥有这一个新文件，`globals.css` 入册由主代理做。
- `all-route-sweep`（`/tmp/all-route-sweep.mjs`）：61 条路由 × 1440/390 全量普查。
  分母取自 native 路由表；动态段用 fixture 真 id，且**逐个校验 detail 可解析**
  （列表端点含只在 discovery 里、detail 404 的行，取第一条会测到 not-found 分支）。
  公众组 `preview-member`、管理组 `preview-admin`，**每条路由前重新登录**。
  `/api/*` 的 >=400 单列 triage 桶并逐条打印，不静默吞掉。

### 🔴 普查断言集的两处自身错误（已修，教训保留）

- **合成后端只有一个模块级全局 session**（`preview-workflow.mjs:237` 声明、
  `:304` 赋值、`:415` `applyPreviewAccount`）。任何地方的任何登录都会翻转全局身份。
  上一轮我让 sweep（admin）与 dynamic probe（member）并发，member 登录把 sweep
  的 console 组从中间劈开：后 15 条全部跳 `/me` 却仍报 200 + 有 landmark + h1=1。
  ⇒ **两个不同账号的浏览器探针绝不并发**；sweep 每条路由前重新断言账号。
- **「200 + 有 landmark + h1=1」是 false green**：渲染错页面也满足这三条。
  已加路由身份断言 `identity()`：finalUrl 必须等于请求 path、或落在
  `EXPECTED_FORWARD` 白名单、或是 `/events/:eventId` 的合法 workflow 交接；
  **且 shell 必须与分组匹配**（console 组必须 `.console-root`，portal 组必须 `.portal`）。
- **console 的 landmark 不是 `<main>`**：`console-shell.tsx:428` 是
  `div.wsmain#main[role=main]`，与原生 `public/app/console/shell.js:275` 完全一致。
  上一轮 14 条「no main」全是我的断言错，不是应用缺陷。选择器须 `main, [role="main"]`。
- 交接分支会在加载中途被测量 ⇒ 测量前先 `waitForFunction(h1 存在)` 再 settle；
  始终不出现 h1 的路由仍然照旧失败，不掩盖真问题。

### 🔴 普查剩下 3 条 FAIL 全部定性为「断言过严」，不是应用缺陷（2026-12-12）

上一轮 60 tested / 57 pass / 3 fail。逐条读原生与组件后确认三条都是我的断言错：

- **`/login`、`/register` 跳 `/me` 是原生行为**。`public/app/main.js:136-140`
  `redirectIfSignedIn` = `hasConsoleAccess() ? '/console/overview' : '/me'`，
  在 `:171-172` 挂到这两条路由上。sweep 用 `preview-member`（无 console 权限）
  登录，所以跳 `/me` 正确。web `SignedInGate` 的注释与实现都指向同一处原生行号。
  ⇒ 已加进 `EXPECTED_FORWARD`。
  **但这暴露一个真覆盖洞**：sweep 永远只看到转发，从没验过登录/注册表单本身。
  已另写 `/private/tmp/auth-signedout-probe.mjs`：先 `POST /api/auth/logout`
  把 fixture 的全局 `signedIn`（`preview-workflow.mjs:309`，logout 在 `:418`）清掉，
  再用无 cookie 的新 context 验 5 条 stay（`/login` `/register` `/console/login`
  `/verify-email` `/reset-password`：停在原 path、h1 文案、输入框数量与 name）
  + 3 条 forward（`/me` `/change-password` → `/login?next=…`；
  `/console/overview` → `/console/login?next=…`，原生 `:129-133` / `:98-102`），
  最后真填表提交一次验能落到 `/me`。**该探针必须独占运行**，末尾的登录会把全局旗标翻回。
- **`/console/reimbursements` h1=0 是设计内的错误态**。`/api/reimbursements/config`
  是已知 fixture 404 ⇒ dispatcher 走 `error` 分支渲染 `ErrorState`，
  而冻结的 `ErrorState` 用 `<h3>`（`web/components/ui/error-state.tsx:45`），
  标题 `报销审核尚不可用` 与原生 `public/app/console/pages/reimbursements.js:73`
  的 `errorTitle` 逐字一致。⇒ 不是缺陷。
  已给 sweep 加 `errorState` 计数：h1=0 且存在 `[data-slot='error-state']` 时
  判 `PASS(err)` 并在汇总单列 `error-state-only=N` 与路由名，
  **不静默混进普通 PASS**，这样「本地只能验错误态」的路由始终可见。
- 顺带确认 `/register` 在 config 404 时不会卡在骨架：
  `register-view.tsx:93-95` catch 里 `setConfigUnavailable(true); setConfig(CONFIG_FALLBACK)`，
  与原生 `register.js:32` 的 `.catch` 同构，表单照常渲染。

### 献血日历 happy path 本地不可达（唯一实质覆盖洞，须向 Owner 明说）

四步取证：① `/api/public/workflow/events` 82 条里 `blood` truthy = 0；
② 管理端目录 189 条里 98 条 `BS-` 排班**全部 `已结束`**；
③ `publiclyListedWorkflowEvent`（`lib/events/public-workflow.js:31-41`）对 blood
直接 `return registrationOpen(row,now)`，而 `registrationOpen`
（`public/app/shared/activity-management.js:52-59`）要求 `状态==='报名中'`；
④ fixture 时钟冻结在 `2026-10-04`（`scripts/preview-workflow.mjs:87`），
`currentTime:()=>now()` 确实用它。
两条尝试（`PREVIEW_BLOOD_ATTENDANCE=1`、临时 `generateBloodWeek` flag）均无效，
**已完全回退**，`git diff scripts/preview-workflow.mjs` 为空。
`/tmp/wf-blood-probe.mjs`（28 断言）已写好，fixture 能产出可报名周即可直接跑；
它在无 blood 时大声失败，绝不拿空日历冒充通过。

### 下一步（按序）

1. ~~workflow CSS 落地~~ **已完成**：1560 行 / 58744 bytes，parse 46 文件 0 错，
   域内缺口 84 → 2（`sr-only` 由 Tailwind 发射、`view` 按房例改用页面级 keyframe，
   两条都是刻意保留）。主代理已把 `@import './styles/portal-workflow-events.css';`
   加进 `globals.css`（紧随 `events-detail.css`），并回加 `'/workflow-events'`
   到 `navigation.ts` 的 `MIGRATED_ROUTES`。
2. ~~全量普查结果逐条定性~~ **已完成**：剩 3 条全是断言过严（见上节），已修断言并
   补 signed-out 探针。复跑链 `auth-signedout → shots-wave5 → all-route-sweep`
   严格串行（全局 session 单一，两个账号绝不并发）。
3. `slice-activity-bits-css` **已按精确清单重派**（旧切片基于我用坏提取器得出的
   「~20 家族零规则」假清单，已 TaskStop）。权威清单 `/private/tmp/ab-gap-inventory.txt`
   由 `node /private/tmp/ab-gap-scan.mjs` 生成：46 份 CSS、64 个 emitted token、
   **26 个 GAP / 21 个已有规则**。新切片只补这 26 个，禁止重声明已有 21 个；
   只拥有新文件 `web/app/styles/portal-activity-bits.css`。
   落地后由主代理入册 `globals.css` → 复跑受影响路由。
4. 全部切片静默后：停 dev → 还原 `web/tsconfig.json` → `scripts/check-web.mjs` 六步
   → root `npm run verify` → 推送。
5. 汇总 61 条验收结果 + 下列待决项，**待 Owner 确认生产切换**。

### 待 Owner 决策 / 须知（不自主执行）

- **生产切换**：nginx 逐路由 include、systemd Next 兄弟服务、receiver 补丁、
  Actions 变量、serving 模型 A。shipped include 默认空，现网不受影响。
- **AGENTS.md 与 `docs/FRONTEND_DESIGN.md`** 仍写「保持原生 JS/CSS」，
  已被 Owner 本轮授权覆盖，迁移完成后须同步改写。
- **遥测闭集是 native 共享单一来源**：`8a7fa0e7` 改的是 native 生产也在用的文件，
  纯增量、有回归测试，但发布时会同时影响 native 指标维度。
- **原生 browser 测试与 strangler 冲突**：`tests/browser/admin-login.spec.mjs`、
  `navigation.spec.mjs:6`、`route-styles.spec.mjs:57`、`scripts/smoke-public.mjs:24`
  都断言原生 `/console/login` 的 DOM。生产切换该路径时必须同步改写或排除。
- **4 张志愿者照片**生产真 404、无上传通道；板块保留不隐藏（Owner 红线）。

### 已确证但刻意未改的分歧（留待专门原语 pass）

① web 无 native 的 in-tab 读缓存与 in-flight GET dedupe，预热结果被丢弃；
② web 无跨路由存活的 toast host（`njurc:toast-handoff` 无人读取）；
③ `focusOnDesktop` 用 `(min-width:861px) and (pointer:fine)`，原生用 `innerWidth > 960`；
④ `.auth-signature` 用 `--tracking-label`(0.08em) 而非原生 .3em；
⑤ 登出后 `leaveTo('/console/login')` 整页加载而非 SPA navigate；
⑥ me.css 四项待决（倾向保留忠实）。

### 合成后端覆盖缺口（按 worktree 那份 507 行脚本重核）

404：`/api/public/media`（含 `/picks`、`/activities`）、`/api/portal/me`、
`/api/portal/skills`、`/api/public/warmth/blessings/{mine,delivered}`、
`/api/morning/invitations/mine`、`/api/morning/favorites`、
`/api/morning/{cards,card}`（⇒ 广场卡片详情整条路由不可达）、
`/api/public/materials/{catalog,loans,returns}`、`/api/materials/returns`、
`/api/public/writing-types`、`/api/console/agent/{status,history}`、
`/api/reimbursements/config`、`/api/auth/registration-config`。
⇒ `/photos` 影像库、`/me` 的参与记录 / 技能 / 温暖连接三个 tab 只能验错误态。
52 个 BS-* 全 409；注册 / 验证 / 改密 6 端点 404；agent status/history 404；
`/api/health` tables 为空。这些在探针里单列 `fixture` 桶，不算应用缺陷。

---

## §11.58 全站 sweep 首次全绿 + CSS 忠实度收口（2026-12-12）

### 三份浏览器日志的真实 marker（不采信通知 exit code）

| 日志 | marker |
| --- | --- |
| `all-route-sweep.log` | `SWEEP routes=61 tested=60 skipped=1 pass=60 fail=0 error-state-only=1` / `SWEEP_EXIT=0` |
| `shots-wave5.log` | `SHOTS targets=8 fail=0` / `SHOTS_EXIT=0`；`CSS live: {workflow:true,blood:true,bits:true}` |
| `auth-signedout.log`（修探针前） | `AUTH cases=17 fail=5` / `AUTH_EXIT=1` |

唯一 error-state-only 路由是 `/console/reimbursements`（fixture config 404，设计内终态）。

### 5 条 auth FAIL 全是探针断言错，不是应用缺陷

1. `/register` 字段名是 `studentId`（`register-view.tsx:253`），我断言了 `username`。
   六个 input：studentId / realName / emailDomain / notificationEmail / password / confirmPassword。
2. `/register`、`/reset-password` 的 `err 2` 是同一个
   `/api/auth/registration-config` fixture 404 被计两次：一次 response 桶，
   一次浏览器级 `Failed to load resource` console 桶。
   ⇒ 新增 `resource` 桶，按 `bag.fixture.length + bag.media.length`
   **原始计数**做预算（不能 `new Set().size`：double-invoked effect 会请求两次，
   浏览器每个响应各记一条）。
3. `login-submit` 用 `preview-member` 走 campus 模式，被
   `campusLoginIdentifier`（`auth-flow.ts:41-48`，`/^(\d{6,20})(?:@(smail\.nju\.edu\.cn|nju\.edu\.cn))?$/i`）
   **正确拒绝**。⇒ 换成两条真实路径：
   - campus + 数字学号 `20260001` → fixture 别名未命中兜底 `platform_admin`
     （`preview-workflow.mjs:295-308`）⇒ 应跨到 `/console/overview`；
   - 「其他已有账号方式」+ legacy 名 `preview-member` → 留在 `/me`。

### 「忠实偏差」四类判据（CSS 缺口定性的权威口径）

判真缺口的唯一依据是**原生是否向该类名写规则**；写了规则还要再排除四类架构差异：

| 类 | 判定 | 证据 |
| --- | --- | --- |
| `plogo` | 改名家族 | web `brand-lockup`（shell.css:86-96、:151）对应原生 `plogo` |
| `form-workspace` | 宽度数据驱动 | host.tsx:63 + `entry.width` 写 `--drawer-w`/`--modal-w`；两处既有注释已判定（console-outreach.css:264、console-activity.css:4526） |
| `is-searchable` | 无条件已覆盖 | base.css:254 popup 已 `display:flex`、:290 list 已 `overflow-y:auto`；原生因 plain popup 是 block 才需门控 |
| `events-hero__arrow--prev/next`、`home-banner__arrow--prev/next` | 布局不同 | web 只有一种 flex caption-bar（plaza-hero.tsx:314-345、plaza.css:291-320、home.css:175-191）；原生 grid 定位属另一种布局 |
| `sr-only`/`truncate`/`view`/`activity-emblem--*` | 假阳性 | Tailwind 发射 / 已判刻意 / 原生零规则（Owner 红线七分类图标） |

### 本段实际落地的 CSS（主代理自己拥有的文件）

- `portal-activity-bits.css`（切片一产出，244 行）已独立复核并入册 `globals.css`：
  parse 47/0、64 类全覆盖、禁模式 0 命中、只动自己的新文件。26/26 缺口关闭。
- 切片一报回的两条真缺口由我补进 `portal-workflow-events.css`：
  通用 `.participation-action__icon/__label` 几何（cube.css:177-180，
  PositionRoster 在 `.blood-registration` 之外也用同一家族）、
  `.booking-identity{margin-top}` 与 `.booking-wishes` 根几何（booking.css:94,163）、
  @700 的 `.booking-wishes{padding}`（booking.css:218）。
- `shell.css` 两条真缺口：`.pfoot__arrow` 默认 opacity 0 + hover/focus/aria-current
  揭示（portal-discovery.css:114,116）、`.pfoot__values{letter-spacing:.18em}`（:118），
  并把 `.pfoot__arrow` 加进 reduced-motion 的 `transition:none`。

### 两个在途切片（disjoint 所有权）

`slice-portal-css-fidelity`（13 表 + 可新建 `portal-fidelity.css`）、
`slice-console-css-fidelity`（19 表 + 可新建 `console-fidelity.css`）。
均禁 build/dev/npm ci/browser/login/commit/改 globals.css；新表由主代理入册。

### 目视验收方法修正

`fullPage` 截图对 workflow-events（约 26k 字符高）会缩到不可读 ⇒
新建 `/private/tmp/visual-accept.mjs`：元素级 `locator.screenshot()` +
computed-style 断言（GEOM 表）+ pfoot 箭头 hover 前后 opacity + 390 溢出。
`ok===null` 记 SKIP（该路由无此元素＝覆盖限制，不是缺陷），
fail 只数 `r.ok===false`。

### 目视 / signed-out 复跑结果（修断言后）

- `VISUAL checks=11 fail=0 skip=2`、`VISUAL_EXIT=0`。三条原 FAIL 全为断言错：
  ① 首个 `.participation-action__icon` 落在 `.blood-registration` 内，
     native booking.css:150 本就把它缩到 20px（已双实例断言）；
  ② `--fs-caption` 是 clamp（tokens.css:227），1440 下 12.8px，
     `.18em` = 2.304px 而非 2.16px（改按元素自身 font-size 比例断言）；
  ③ `.pfoot__arrow` 只在「外链 group link」才挂载（shell.js:170 /
     portal-footer.tsx:27），现导航无外链 ⇒ 两端都不挂载；
     改用**临时合成节点**放进真实 `.pfoot__col` 验 cascade（before=0 after=1），验毕移除。
     通用 42px icon 同理（PositionRoster 本地不挂载）⇒ 合成节点断言。
- `AUTH cases=18 fail=2`：16 条守卫/表单全绿；两条 login case 失败原因是
  **首访 Modal「首次登录请注册」遮罩拦截点击**（login-view.tsx:302），
  且登录方式是 **SelectMenu combobox+listbox**（Field options），不是 Segmented
  ⇒ 探针先点「继续登录」关遮罩，再开 combobox 点 `[role=option]`。已修，待复跑。

### console 切片验收 + 我补的相邻缺口（console-agent.css）

切片只改 `console-activity.css`(+6) 与 `console-agent.css`(+19/−1 尾换行)，
未建 console-fidelity.css；逐类判定与 native 行号我已抽查属实
（activity-publication.css:19、admin.css:2180/2187）。
它报回的「相邻缺规则」我核实后补齐，并修了一个**它看不到的真 cascade 缺陷**：

- **真缺陷**：web `.agent-conversation__text` 未加 `.agent-page` 前缀 (0,1,0)，
  被同表 `.agent-card p` (0,1,1) 压过 ⇒ 对话正文渲染成 secondary 字号/行高。
  native admin.css:2154 带 `.agent-page` 前缀 (0,2,0) 才赢。已按 native 加前缀。
- 补 native admin.css:2162/2169/2175/2194/2200：`__result > p:first-of-type`
  （muted/fs-secondary/1.85）、`__message > strong`（accent/fs-secondary/semibold）
  与 `--user > strong`（text-primary）、`__draft dt`（muted/fs-secondary/medium）、
  `__draft dd` 补 color/fs-secondary/1.8（加 `.agent-page` 前缀压过 `__text`）。
- `__result > .t-h2` 由 fs-h2（1440 下 26.7px）改回 native 22px/650
  （admin.css:2139-2143；650 无令牌，介于 590/680 之间，照切片惯例保留原值）；
  @720 补 20px（admin.css:2207）。`__text` @720 不需补：fs-body clamp 下限已 14px。
- **覆盖限制**：fixture 完全没有 `/api/console/agent/*` 端点 ⇒ 对话视图本地不可达。
  改用**合成节点 CSS 探针**（`/private/tmp/agent-css-probe.mjs`，在公开路由 /login 上
  按 agent-conversation.tsx:142-233 的真实类结构挂载子树，CSSOM 解析 clamp 令牌，
  验毕移除）：`AGENT_CSS checks=12 fail=0` —— `__text` 15.36px/1.9 压过 card blanket、
  result h2 22px/650（@720 20px）、lede muted/14.4/1.85、dd 14.4/1.8、dt 500、
  strong accent/590 与 user primary、t-secondary 1.75、summary 550/1.7 全部实测通过。
  **只证明层叠，不证明 agent 业务行为**；后者仍属本地不可达。
  注意 dd 自身也带 `__text`（:228），故 dd 规则必须多一层类型选择器才赢。

### signed-out / 登录复跑：18/18 全绿（原生同址比对）

`AUTH cases=18 fail=0`、`AUTH_EXIT=0`。两条 login case 已正确落地
（数字学号 → `/console/overview`，其他已有账号方式 → `/me`）。
上一轮剩下的 6 个「无法解释」HTTP 失败，改为**逐条向原生 3121 同址重放并比对状态码**
（只重放 GET，不重放写）：`503vs503` ×2 `/api/volunteer/workflow/overview-activity`、
`404vs404` ×4（warmth/blessings/mine、delivered、morning/favorites、invitations/mine）。
全部与原生逐字一致 ⇒ 合成后端自身的降级，不是 web 缺陷：
503 来自 `lib/events/organization-directory.js:3`（组织名单未配置 →
`event_identity_unavailable`），404 来自 `preview-workflow.mjs:500` 的兜底。
这五个路径都是原生自己的 API（`public/app/core/api.js:545,658,662,749,750`），
web 未发明新端点。探针不再靠手写白名单，而是靠同址比对自证。

### portal CSS 切片撞 150 轮上限：主代理接管收尾

切片 `ab2213f88d3df8cc6` 报 failed（185 tool uses / 27.2M tokens / 1231s），
最后一句是「Now I have the evidence I need. Let me write the new shared-component
sheet first.」。**它要写的表已经落地**：`web/app/styles/portal-fidelity.css`（167 行，
position-roster 家族 + 献血指南家族），我已按该文件 header 的逐字要求把
`@import './styles/portal-fidelity.css';` 加进 globals.css（紧随 portal-activity-bits.css）。

接管复核（独立 git diff 逐条读）：18 files / +427 −33，其中**只有两条真规则**，
其余全是判定注释（记录 hook / 别名 / 原生即死规则，附原生行号）：
- `events.css` `.event-row__action [data-slot='button'] { min-width: 0 }` ——
  冻结 Button 自带 whitespace-nowrap（button.tsx:17），长标签会撑破
  minmax(140px,1fr) 轨；四属性中另三条已被 plaza override 或原语覆盖。
- `morning.css` `.morning-card-status .stack-4, .morning-form-panel .stack-4 { gap: var(--s5) }`
  —— 原生 (0,2,0) 页规则把 panel__body 的 16px 抬到 20px，冻结 Panel 不发 body 钩子，
  故落在 view 渲染的 stack 上。已核实 morning-signup-view.tsx:117/143/177 三处 Panel
  内部只有直接 wrapper 带 stack-4，子组件均不渲染 stack-4 ⇒ 不会误伤。

三审计：`PARSE files=48 errors=0`；`ORPHAN_AUDIT orphans=0 deadUsedClasses=0 unstyled=35`；
`TRIAGE_EXIT=0`。triage 报的 `registration-callout__icon/__text`、`workflow-slot-summary`
是**假阳性**——portal-activity-bits.css:29/201-221 早已移植，未动。
`member-hours` 也早在 me.css:506-513 判定为 Panel 钩子（原生 panel chrome 刻意不移植）。

console 域剩余 6 个 unstyled 也已逐条判定并写进各自表内注释：
- `feedback-inbox` = 冻结 Panel（feedback-view.tsx:175），refinement.css:122 的
  border/radius/surface/overflow 由原语提供；原生 @700 `margin-bottom:92px`（:145）
  是给它自己的固定底栏让位，web 由 console.css:594 `.workspace` 的
  `--mobile-dock-h` 统一让位，再写一次会双倍。
- `position-editor__list` = `stack-6`（base.css:112-125 已给 grid + min-width:0 + 24px，
  与 admin.css:2253 逐字同值）；`__item-head` = `row-3 row-wrap row-between mb-5
  border-b border-line pb-4`（12/20/16px，:2255）；`__actions` = `row-2 row-wrap`（8px，:2257）；
  `__error` = `t-caption text-error`（:2260）。
- `rb-queue__drawer` 原生无规则，是 review-drawer.tsx:175 与 `rb-queue` 同元素的别名。

**待目视确认的分歧（不是缺陷判定）**：`feedback-inbox__toolbar` web 做成 Panel body 内的
圆角内嵌盒（padding 12 / 全边框 / r-md / gap 12），原生是贴边横条
（refinement.css:124：padding 14px 22px / 只有 border-bottom / 无圆角 / gap 16）。
两者都自洽，但视觉不同；sweep 后看 /console/feedback 截图再决定是否回到贴边条。

### shared 转发落地：agent-draft-revision

`web/components/console/_ops/agent-bits.tsx` 原来把原生
`public/app/shared/agent-draft-revision.js` 的四个函数 verbatim 抄了 ~120 行。
逐行比对确认等价后改为转发，删掉重复业务逻辑：
- 新增 `packages/shared/src/agent-draft-revision.js`（六个 export 全部按身份转发，
  含 web 不调用的 `prepareAgentDraftRevision`——identity 测试要求全集）。
- 新增 `types/agent-draft-revision.d.ts`：`AgentRevisionTask` 只声明代数真正读的成员
  （duck-typed，console 的 AgentTaskRecord 与原生 workflow task 都能塞）；
  **`AGENT_SAVED_DRAFT_KEYS` 必须是字面量映射**，否则 agent-revision-panel.tsx:52
  的 `task[KEYS[task.mode]]` 索引报错。
- package.json exports 增 `./agent-draft-revision`（types/default 双条件）。
- agent-bits 只保留一个 3 行适配器：代数返回克隆记录，`agent-api.ts` 命名它校验过的形状
  （`as unknown as AgentDraftRevisionProposal`，与原生 port 同一处 cast）。
- `test/agent-workflow.test.mjs` 从 9 个测试扩到 14 个：identity 循环加第三个模块，
  另加 5 个行为测试（未确认步骤/无草稿/不支持模式一律 throw；字段选择拒绝未知/重复/空/17 项；
  只有被选字段移动且审计跟随合并后的草稿、原草稿不被 mutate；提案键集/provider/simulated/
  未修剪 instruction/多一个键/篡改 draft 或 baseDraft 全部拒绝；prepare 只回退副本）。
  `node --test test/agent-workflow.test.mjs` → **14 pass / 0 fail**。
- `npx tsc --noEmit` 首轮只报那一处 cast（TS2352），补 `as unknown as` 后干净（TSC_RC=0）。
- shared 全套 `node --test test/*.test.mjs` → **192 pass / 0 fail**（原 187，+5）。
  唯一消费者 `agent-revision-panel.tsx` 零改动。

## 门禁与长跑服务（2026-12-12）

### 后台通知的 exit code 第十三次不可信

`b1v854wbn`（web 门禁）通知写 "completed (exit code 0)"，但输出文件里
`GATE_WEB_RC=1`、`[check:web] FAILED: web eslint`。命令尾部的 `echo … >> log`
让 shell 的最终退出码变成 echo 的 0。**判据永远读 marker，不读通知。**

### root 原生门：真绿

`bdhqx00cu` → `/private/tmp/gate-root.log`：`# pass 3859`、`# fail 0`、
`# skipped 2`、`GATE_ROOT_RC=0`。原生侧未被迁移改动破坏。

### web 门首轮失败：4 个 lint error，两处根因

都在公众端切片新写的文件里，`tsc` 与 shared 测试都已过，卡在第三步 eslint
（`--max-warnings=0`），因此 **build 从未跑到**，standalone 产物当时不存在。

1. `photos/_photos/photos-feedback.tsx:110,114` — `react-hooks/immutability`：
   `bar` 来自自定义 hook `useCssVars`，编译器把 hook 返回值当冻结值，
   `bar.current.style.animationPlayState = …` 被判为修改 hook 值。
   （同文件 `timer` 来自 `useRef`，编译器认得，所以 `timer.current = …` 不报。）
   **根因修法**：不再 imperative 改 DOM，把播放状态变成 React state，
   经同一个 `useCssVars` 写 `--play`，CSS 侧
   `.photos-toast__bar { animation-play-state: var(--play, running) }`。
   行为与原生 `toast.js:96,99` 一致（暂停保留动画进度），且仍然 CSP-safe。
2. `workflow-events/_workflow-events/records.tsx:308,405` —
   `react-hooks/preserve-manual-memoization`：`useCallback` 体内读
   `mutations.current`（ref 型 prop），手动 deps 却列 `mutations`。
   先试「从 deps 去掉 ref」→ 编译器错误消失，但 `exhaustive-deps` 立刻报
   missing dependency（`mutations` 是 prop，不是本组件的 `useRef` 结果，
   规则不认它的稳定性），`--max-warnings=0` 下仍是失败。
   **根因修法**：去掉这两处手动 `useCallback`，改普通 `const submit = async () => {}`，
   由 React Compiler 自动 memoize。web 里已有大量同形先例
   （morning-invite-drawer:112、me/profile-panel:109、community/join-drawer:168、
   console/_feedback/resolution-drawer:55 等），且 `submit` 只被
   `onClick={() => void submit()}` 消费，不依赖引用稳定。
   同文件 `submitRequest` 的 deps 不含 ref，保持 `useCallback` 不动。

两文件定向 eslint → 无输出、`LINT_RC=0`。全门复跑 `b4hid8e6e`。

### 长跑服务撞 2h 后台硬上限（两次）

- `b6mgca47i` Next dev 3100：timed out after 7200000 ms 被停 ⇒ 61 路由 sweep
  后半段 24 条 console 全 `nav` 失败（`app=000`），**不是迁移缺陷**；
  36 条 portal 在它死前已 PASS。
- `b9os3gh17` 静态 3122（`scripts/preview-site.mjs`，serve `public/`）：同样撞上限被停。
  已用 `PORT=3122 node scripts/preview-site.mjs` 重起（`bc076bpcn`），
  `/assets/events-carousel/activity-01.webp` → 200。
- fixture 3121（`bd36ql6bx`）仍存活，`/api/public/events` → 200。

**结论：浏览器验收改用 prod build + `next start`**，既避开 dev 长跑上限，
验收强度也更高（prod 下 effect 只跑一次，资源请求计数会减半，
`bag.resource > explained` 判据仍安全）。

### 改用生产运行包：两个会让验收全废的坑（已取证）

上面那句「用 `next start`」是错的，实测后纠正：

1. **`next start` 与 `output:'standalone'` 不兼容**。Next 自己警告
   `"next start" does not work with "output: standalone"`；`/` 返回 200，
   但 HTML 引用的 `/_next/static/chunks/*.css` **404**（standalone 里没有 static）。
   页面能开、样式脚本全丢 ⇒ 每条路由都会被判渲染失败。
2. **dev 代理只在 `NODE_ENV==='development'` 存在**（`next.config.ts:63-69`）。
   生产由 nginx 把 `/api/*`、`/assets/*` 交回原生（receiver-migration.md:244
   「永远不迁移 `/api/*`、`/app/*`、`/styles/*`、`/assets/*`」），
   所以生产运行包单跑时这两个前缀 404 —— 是设计，不是缺陷。

**正确的本地生产验收**（已写进 `web/NOTES.md` §8b）：
- 按 `scripts/package-release.py:71` 的同布局组装：
  `cp -R web/.next/static web/.next/standalone/web/.next/static`（108 文件 / 4.5M）。
- `PORT=3105 HOSTNAME=127.0.0.1 node .next/standalone/web/server.js`（`b1v3glnso`）。
- 前置 `/private/tmp/strangler-proxy.mjs` 监听 3100（`b7znk9zbh`），按 nginx 分流：
  `/api/*`→3121、`/assets|/app|/styles/*` 与任何带扩展名的文件→3122、
  `/_next/*` 与全部页面路由→3105。探针仍打 3100，脚本零改动。
- 契约实测：`/`=200、HTML 引用的 css=200（`text/css`）、`/api/public/events`=200、
  `/assets/events-carousel/activity-01.webp`=200、`/app/main.js`=200，
  响应头带完整 nonce CSP（`script-src 'self' 'nonce-…' 'strict-dynamic'`）。
- 仓库 `ops/nginx/njuredcross-migrated-paths.conf` **保持空表**：生产逐路由切换是
  Owner 手工动作，本地代理只模拟「61 条全迁移」，不改仓库里的上线开关。
- 生产 systemd 走 `current/web/server.js`，不经 `npm start`，线上不受坑 1 影响。
- 代理与 nginx 的一处差异：nginx `proxy_set_header Host $host` 保留原 Host，
  本代理改写成上游 host:port。实测四条重定向（`/console`、`/admin`、
  `/materials/inbound`、`/console/settings`）的 `location` **全是相对路径**，
  故无可观察影响；后续探针前仍改回保留 Host 以完全对齐。

### web 门复跑：真绿

`b4hid8e6e` → `GATE_WEB_RC=0`，五步全过（shared parity / npm ci / tsc / eslint /
next build），`[check:web] Next sibling gates passed: typecheck, lint, standalone build.`，
`web/.next/standalone/web/server.js` 与 `web/.next/static` 均存在，构建列出 67 行路由。

### 生产运行包 61 路由 sweep：真绿（`b1zvf2ekn`）

marker `SWEEP_RC=0`（通知 exit code 不可信，已读文件）。
`SWEEP routes=61 tested=60 skipped=1 pass=60 fail=0 error-state-only=1`。

- portal 32 条：31 PASS + 1 SKIP（`/morning/plaza/:cardId`，fixture 无 cardId，
  `dynamic ids: eventId=workflow:synthetic-1 cardId=null`）。
- console 29 条：28 PASS + 1 `PASS(err)`（`/console/reimbursements` 渲染
  「报销审核尚不可用」错误态，h1=0；fixture 缺 `/api/reimbursements/config`，
  不是迁移缺陷）。
- 新路由 `/workflow-events` 在生产运行包下 PASS，h1=「我的活动与班次」。
- 六条前向路由按 EXPECTED_FORWARD 命中（`/console`、`/admin`、`/console/login`
  → 运营总览；`/console/settings` → 管理员中心；`/materials/inbound` → 物资归还；
  `/login`、`/register` → 会员中心）。
- fixture 缺口桶：API ≥400 distinct=54（`/api/reimbursements/config` x10、
  `/api/morning/card` x6、`/api/portal/me` x6、materials loans/returns、
  `portal/me?view=warmth`、`public/writing-types`、`morning/cards`、
  `public/attachments/mine`、`portal/pen-name`、`public/media`、`public/media/picks`、
  `public/media/activities`、`auth/registration-config`、`public/materials/catalog`）。
- 媒体桶：`/assets` ≥400 distinct=92（含 plaza/materials-1、outreach-1、community-1
  与 4 张真坏志愿者照及其 optimized 变体）。**prod 下每条只请求一次**，
  计数约为 dev StrictMode 的一半，判据仍用原始计数。

### 代理 Host 对齐 nginx（已改）

`/private/tmp/strangler-proxy.mjs` 改为保留原 Host 的 hostname（去端口，等价
`$host`），并补 `X-Real-IP`、`X-Forwarded-For` 追加、`X-Forwarded-Proto: http`，
删除 `connection` 头（等价 `proxy_set_header Connection ""`）。
旧代理 `b7znk9zbh` 已 TaskStop，新代理 `b78fqz04a`。改后契约复测五项全 200
（`/`、HTML 引用的 css、`/api/public/events`、活动照、`/app/main.js`）+ `/workflow-events`=200，
nonce CSP 完整。

### 约定文档按 Owner 授权更新（迁移分支上）

- `AGENTS.md` 第 8 行拆分：部署条保留；新增 UI 架构条，写明 Owner 2026-12-11 授权、
  栈、`web/` 落点、`public/app/**` 仍是业务语义单源 + `packages/shared` 身份转发、
  未迁移路由仍由原生壳服务、生产切换须 Owner 手工执行且映射表出厂为空。
- `docs/FRONTEND_DESIGN.md` §前端架构 重写为「两套运行时 strangler 并存」，
  补 nginx 分流契约、**未迁移路由必须整页 `<a>`**、nonce CSP 与 CSSOM 约束、
  shared 转发须覆盖原生导出全集，并新增 `web/` + `packages/shared` + `ops/` 目录树。
- §设计系统要点 新增三条：`web/` 沿用同名语义令牌且样式表须在 `globals.css` 入册；
  **字体角色修正只落 `web/`，strangler 期间两端字体差异属预期不是回归**；
  运营数字不做 count-up（首帧即真实值）。
- §验证 补 `scripts/check-web.mjs` 五步门与「原生检查按 .js/.mjs 过滤会静默跳过
  .tsx = false-green」，并指向 `web/NOTES.md` §8b 的生产运行包验收配方。

### link 边界缺陷与修复（surface-aware 客户端路由）

`ButtonLink` / `ShellLink` 原先只查 portal 注册表 `isMigrated`，造成两类反向缺陷：
console→console 的 7 处 `ButtonLink`（reimbursements summary:127/141/152、
finance:226/230、materials intake:599/605）整页重载；console-login-view:206 的
`<ShellLink href="/login">` 反而客户端路由，违反 `console/routes.ts:53-58`
「跨 surface 必须整页加载」的冻结规则。

修法：新增 `web/lib/link-target.ts` 的 `useClientRoutable(href)`——按
`usePathname()` 判当前 surface，跨 surface 一律整页，同 surface 查各自注册表
（console 查 `isConsoleMigrated`，portal 查 `isMigrated`）；与
`signed-in-gate.tsx:52-70` 既有判据同语义。两个原语改用它。
`isConsolePath` 用边界正则 `/^\/(?:console|admin)(?:\/|$)/`（query/hash 先剥离）。
修后 web 门 `GATE_WEB_RC=0`（b8wmrmzt7）。

行为探针 `/private/tmp/link-boundary-probe.mjs`：点击前写 `window.__probeMark`，
点击后读回——整页加载清空 window、客户端路由保留。四条断言：console→console ×2
须客户端路由、portal→console 须整页、portal→portal 须客户端路由。
**首轮失败是探针自身缺陷**：`waitUntil:'networkidle'` 在会轮询的 console 页永不
settle（45s 超时）；sweep 用的是 `load` + 等 h1/error-state（all-route-sweep.mjs:176-191）。
已改为同一等待策略后复跑。

### /workflow-events 原生对照：16 FAIL 的逐条裁决

`wf-native-parity.mjs` 首轮 64 检查 48 PASS / 16 FAIL / 0 SKIP。逐条取证后：

- **h1 字号 = 真实漏 port（已修）**。native `--fs-h1` 与 web 逐字相同
  （`clamp(1.9rem,0.95vw+1.35rem,2.5rem)`，tokens.css:35 / web tokens.css:221），
  44px 来自 `booking.css:7` 的页级覆盖 `font-size:clamp(32px,3.2vw,44px)`。
  web 移植了同一条规则的 line-height:1.35 与 letter-spacing:0 却漏了 font-size，
  使标题落回 shell 尺度（35.28px@1440 / 30.4px@390）。已在
  `portal-workflow-events.css` 的 `.workflow-page > header h1` 补回该 clamp。
- **root maxWidth / paddingInline = 系统级收敛，不改**。web 的宽与内边距归
  `.shell-container`（shell.css:21-35）：content 1360 + gutter 40 → cap 1440；
  native 给本页单独的 1480/32（content 1416）。shell.css:10-20 已写明收敛理由
  （与广场 framed 主视觉的接缝对齐），native 自身各页 gutter 也不一致。
  探针改断言**系统不变量**（web cap == --content-max[-wide] + 2*gutter、
  paddingInline == gutter，按 768/1700 断点取 compact/wide），native 值只打印存档。
- 其余 48 项 PASS：padding-block 24/64、gap 24、head padding 8/24 + border-bottom 1、
  head::after 128×3 同色、btn min-height 44 / font 15、badge min-height 24、
  badge 字号 13 vs 12.8（令牌化微差，容差内）。

### /console/feedback inbox 结构裁决：保留 web 内嵌 Panel

实测（`feedback-inbox-shot.mjs`，admin，1440）：
native `.feedback-inbox` = 贴边分段盒（radius 13 / overflow hidden / padding 0；
toolbar padding 14/22、只有 border-bottom、gap 16；list 与 item 贴边，item padding 22）。
web = Panel（radius 20）+ body p-5：toolbar 为圆角内嵌盒（padding 12 / 全边框 /
radius 9 / gap 12），list/item 内缩 20，item padding 16。

裁决：**保留 web 形态**。Panel + p-5 是冻结契约原语在全部 console 页的统一用法，
把 feedback 单独改成贴边盒会在 web 内部制造不一致；22px 不在 web 间距尺度上
（16/20/24），16 属令牌化收敛。差异记录在案，不作为缺陷处理。
截图：`/private/tmp/shots-feedback-toolbar/{native,web}-inbox.png`。

### 早安页头：plazaHeader 漏 port（同一缺陷类第二例，已修）

`h1-scale-parity.mjs` 首轮 16 检查 14 PASS / 2 FAIL：`/morning/plaza` 首 h1
native 44px / lh 57.2 vs web 35.28px / lh 44.1。取证结论：

- **native 单源**：`plaza-layout.js:6-18` 的 `plazaHeader` 渲染
  `header.discovery-intro.plaza-intro`（copy: eyebrow + h1.t-h1 + p.t-secondary；
  side: 56px symbol tile + actions + note）。display 尺度来自
  `portal-discovery.css:53` `clamp(28px,3.2vw,44px)/650/-.035em/1.3`，
  卡片几何来自 `:51`（border-soft 1px / radius 24 / padding 44×36）被 `:133`
  覆盖为 grid `minmax(0,1fr) auto` / padding 40×36 / margin 0，再由
  `morning.css:675` 把 margin-bottom 收成 8px。
- **live 调用方只有早安两页**：`main.js:154-155`（`/morning`、`/morning/plaza`）。
  `materials.js:226` 的 plazaHeader 分支是未注册 legacy——`main.js:80,147` 把
  `/materials` 指向 `materials-preview.js`（framed hero，实测首 h1 即其 slogan）。
  `morning-received-comments.js:22` 同样未注册（spec D1 已裁定不复活评论）。
  `morning-card-detail.js:107` 与 `morning-invite-feedback.js:10` 用的是原生
  `pageHead`，web 的 `PageHead` 对它们是正确的，不在本次范围。
- **web 缺陷**：早安两页用裸 `PageHead`（panel.tsx:54-80），既丢 display 尺度
  也丢卡片框。spec §12 **D6 的原文是「用 plazaHeader 等价的页头 + D2 的 badge」**，
  不是「用 PageHead 代替」；D6 只禁止补 framed 照片主视觉。故这是漏 port，不是裁定分歧。
- **修法**：新增 `morning/_components/morning-intro.tsx`（照抄 native 结构与类名，
  meta 落在 note 槽 = D2），两页改用它；规则落在 page-owned `morning.css`
  （D9：不新建第二份样式、不改 globals.css），含 760/480 两个原生断点。
  组件与规则都留在早安域，因为它是唯一 live 调用方；若将来别的域采用再上提到共享层。
- **保留的裁定分歧**：D3 字族与 tracking（web `--font-brand-serif` + letter-spacing 0，
  native Times/Songti + -.035em）；D2 badge（native `plazaHeader` 解构无 `meta`，
  调用方传了却被丢弃，web 渲染）。探针只打印这两项，不断言。
- **native 实测基准**（`morning-intro-dump.mjs`，member，1440 / 390）：
  1440 grid 2 列 / gap 28 / padding 40×36 / margin-bottom 8 / radius 24 / border 1 /
  h1 44px·650·57.2 / eyebrow 12px·ls 1.2·mb 12 / secondary 15px·lh 27.75·mt 12 /
  symbol 56×56 / actions 540×46；390 grid 1 列 / gap 24 / padding 26×20 / radius 20 /
  h1 27px·650·35.1 / secondary 14px·lh 25.9 / symbol 隐藏 / actions 348×102。
  截图：`/private/tmp/shots-morning-intro/`。
- **探针补强**：`h1-scale-parity.mjs` 改为**按文本匹配全部可见 h1**（原先只比首 h1，
  正是它漏掉第二 h1 才让缺陷只暴露一半），并加入 `/morning`；新增
  `morning-intro-parity.mjs` 断言卡片几何 + display 尺度 + eyebrow/secondary/symbol/
  按钮几何，D3/D2/壳宽只打印。
- **复跑结果（BUILD_ID 1eda8eec5bd7bac8be24a0cb，standalone 3105 + 代理 3100）**：
  `morning-intro-parity` 128/128 PASS（1440/700/390 × 两路由）；
  `h1-scale-parity`（全 h1 按文本匹配，9 路由）18/18 PASS 0 SKIP；
  `wf-native-parity` 60/60 PASS；`link-boundary` 4/4 PASS。
  截图对照：`parity-morningplaza@1440-{native,web}.png` —— 卡片几何一致，
  web 多出 D2 badge、字族为 D3 授权衬线。
- **同类缺陷的其余候选已取证排除**：`material-services.css:362`
  `.finance-workspace>.pagehead .t-h1{24px}` 只被 `console/pages/reimbursement-finance.js:208`
  使用，而该模块**未注册**（main.js 只有 summary/ledger，:191-192）→ 死 CSS；
  `portal.css:829` `.event-browser .psection__head .t-h1{28px}` 在 native 页面与
  portal 助手里都没有 `psection__head` 节点 → 死 CSS；`portal.css:596` formpage
  26px 已由 site.css 移植。故 display 尺度漏 port 仅 workflow 与早安两例，均已修。

## 全路由 sweep 复跑与 Owner 交接（BUILD_ID 1eda8eec5bd7bac8be24a0cb）

本轮提交：`9a7ab132`（49 文件，+5973/−204），分支 `feat/frontend-modernization`。

运行包：standalone 3105（重新 `cp -R .next/static` 后重启）+ 3100 nginx 头部对齐代理；
fixture 后端 3121（member/admin 单全局 session，探针串行）。

- **sweep 真绿**：`SWEEP_RC=0`，`routes=61 tested=60 skipped=1 pass=60 fail=0
  error-state-only=1`（`/private/tmp/prod-sweep3.log:133,136`）。
  - skip = `/morning/plaza/:cardId`，合成后端无卡片 id，**不是产品缺陷**。
  - error-state-only = `/console/reimbursements`「报销审核尚不可用」，fixture 未提供
    该模块数据；页面正确渲染错误态而非白屏。
  - fixture 缺口桶（另行 triage，不计入 fail）：API ≥400 distinct=54；
    `/assets` ≥400 distinct=92（含 4 张真坏志愿者照）。
- **路由覆盖核对**：native 61 条全部落在两套注册表内——portal 30 静态 +
  2 动态 pattern（`/morning/plaza/:id`、`/events/:id`）、console 29，`unmigrated=[]`。
  解析注册表必须用**声明锚点**（`MIGRATED_ROUTES: ReadonlySet<string> = new Set([`）：
  该词在 `navigation.ts` 出现 3 次，首次在注释里，按首次 split 会误报 10 条「未迁移」。
- **构建期耦合（已取证）**：`web/app/globals.css:17`
  `@import '../../public/styles/events-fonts.css'` 在构建时被内联进
  `web/.next/static/chunks/3c5nro3j_2qlj.css`（含 `NJU Heading` @font-face）；
  字体二进制仍由原生 `/assets/fonts/events/*` 提供，nginx 永不迁移 `/assets/*`。
  该 native 样式表必须留在仓库，否则 web 构建失败。

### 待 Owner 确认的生产切换（硬边界，未自主执行）

- `ops/nginx/njuredcross-migrated-paths.conf` 仍是**空表**（shipped default = 全量走原生）。
- 逐条切换清单见提交 `715fd014`；**父级通配会切走未验收的兄弟路由**，只能逐条加。
- nginx / systemd / 服务器侧 receiver / serving 模型切换、以及合并生产 main，
  全部须 Owner 确认后执行；本轮只交付 worktree 分支与文档。
- 切换前置：该路由 CI 通过 + `systemctl status njuredcross-web` 健康 +
  receiver `WEB_ENDPOINTS` 与 Actions 变量 `NEXT_MIGRATED_PATHS` 同步；
  回滚 = 注释掉该行并 `nginx -t && systemctl reload nginx`，无需应用发布。

### 覆盖洞（本地不可达，不得为过断言伪造）

agent 业务行为、献血日历 happy path、普通活动详情 in-place、morning 卡片详情、
position-roster 挂载态。这些需要真实后端数据或 Owner 提供的 fixture。

### 刻意分歧（已裁定；探针只打印不断言）

- feedback 保持 web 内嵌 Panel，不做 native 的贴边化。
- `shell-container` gutter 收敛：native 各页 gutter 不一致，web 统一为系统值；
  探针断言系统不变量（cap = `--content-max` + 2×gutter）而非与 native 相等。
- 早安 D3 字族与 tracking（`--font-brand-serif` + letter-spacing 0）、
  D2 badge（native `plazaHeader` 丢弃调用方 meta，web 渲染）。
- 早安页头已按 D6 补齐 `plazaHeader` 等价卡片（本轮修复，非分歧）。

## 迭代：补合成后端 fixture，关闭「只能验错误态」的覆盖洞（2026-12-12 06:02）

sweep 全绿只证明「渲染正确、身份正确」，不证明业务 happy path：fixture 缺口让
`/morning/plaza/:cardId` 整条 SKIP，`/photos`、`/me` 技能 tab、物资借用/归还、
`/console/agent` 只能验错误态。本轮补 fixture，**复用真实 handler**，不手写假 payload。

- **取证**：`SearchWorkspace` 查明各端点的真实 handler、ctx 键与表形状。它读的是主
  checkout，已逐文件 `diff` 确认 `server.js`、`lib/morning/{plaza,api}.js`、
  `lib/attachment/{media,tasks}.js`、`lib/materials/public-api.js`、`lib/agent/api.js`
  与 worktree **完全相同**，行号可直接迁移；只有 `scripts/preview-workflow.mjs` 有
  105 行分支差异（已提交的 fixture 模块增量，不是未提交改动）。
- **冻结契约（三切片共用）**：
  `createXPreview({base,rows,getSession,getAccount,hasScope,json,readJson,requireCsrf,audit})`
  → `{owns(pathname), handle(req,res,url)}`，命中写响应返回 true，否则 false。
  接线点：实例化在 `preview-workflow.mjs:362` 之后、dispatch 在 `:455` 之后、
  必要时加进 `:419` 的 `modulePreview` 屏蔽判断。惯例照
  `preview-{outreach,community,activity}-fixtures.mjs`。
- **文件所有权（disjoint）**：
  | 切片 | 唯一拥有的新文件 | 自验端口 |
  | --- | --- | --- |
  | morning | `scripts/preview-morning-fixtures.mjs` | 3131 |
  | materials+agent | `scripts/preview-materials-agent-fixtures.mjs` | 3132 |
  | media+skills | `scripts/preview-media-skills-fixtures.mjs` | 3133 |
  主代理独占 `preview-workflow.mjs` 接线、门禁、提交；切片不得改其他文件、
  不得跑 verify/build、不得重启长跑服务。
- **已传达的假绿陷阱**：`morningPlazaSnapshotStore` 缺
  `getOrCreate/listFavorites/addFavorite/removeFavorite` 任一即在入口 503；
  广场详情只返回「他人且已发布」名片；`materials.listLoans` 先校验 actor 的
  `emailVerified/studentId/realName`，缺字段就返回空；media/skills 按
  `businessAccountRef(session)` 过滤本人。**空列表一律不算通过**。
- **安全边界**：`sendMail` noop、Box 用替身、agent 用 `lib/agent/mock-model.js`；
  全内存合成、重启即恢复；不写真实业务表、不发邮件、不访问网络、不含真实学生信息。
- **本轮不做**：`/api/portal/me` 与 warmth `blessings/{mine,delivered}` 是 `server.js`
  内联闭包（无导出，测试用 `vm` 抽取），复用风险高，仍作为覆盖洞向 Owner 明说；
  献血日历 happy path 需可报名周 fixture（时钟冻结 `2026-10-04`），本轮不动。
- **服务**：standalone 3105 撞 600000ms 后台上限被停（sweep 已在停前跑完，结果有效），
  已用 2h 上限重启（`b289na6tb`）。fixture 后端 3121 随后也撞 2h 上限被停
  （`baxfp4wa8` 重启）；基线探针因此 `ECONNREFUSED` 未跑任何断言就崩，
  **不是探针缺陷也不是产品缺陷**。已给探针加 preflight：后端不可达时打印
  `PREFLIGHT_FAIL` + `HAPPY_EXIT=1` 明确退出，不再抛未捕获异常。
  教训：长跑服务到期是常态，探针必须先验活再断言。
- **基线（补 fixture 前，`/private/tmp/happy-before.log`）**：
  `HAPPY_PATH checks=33 pass=11 fail=22 skip=1`，`HAPPY_BEFORE_RC=1`。
  22 条 FAIL 全部是同一根因——后端返回 `合成界面测试不提供此接口`（404）：
  morning cards/card/favorites/invitations、media、skills、materials
  catalog/loans/returns、agent status/history；页面侧 `/photos`、`/me`、
  `/console/agent`、`/console/materials/returns` 因此落在错误态。
  skip 1 = morning 详情（无卡片 id 可解析）。
  **这证明缺口是 fixture 而非迁移回归**，也给出补完后的对照分母。
  探针 `/private/tmp/fixture-happy-path.mjs`：API 非空 + 页面非错误态 +
  广场/详情必须显示 fixture 名片昵称；空列表一律判 FAIL。

### morning 切片已接线并验收（2026-12-12 06:13）

- **逐行复核产出**（不只信回执）：`scripts/preview-morning-fixtures.mjs` 复用真实
  `morningRoutes → morningTagRoutes → morningInvitationRoutes → morningPlazaRoutes`
  （与 `server.js:5842` 同序），`morningPlazaSnapshotStore` 用真实
  `openMorningPlazaSnapshotStore(':memory:')`（四方法齐全，异步打开、失败即本域 503），
  `sendMail` noop、`enforcePublicLimit` noop、邀约 secret 是固定合成串、
  `publicBaseUrl` 取请求 Host（不读生产 env）。名册全合成（`@example.test`、999996xxx）。
  `actor` 用名册 `accountId`（===username），即生产 `businessAccountRef` 查不到账号行时
  的回退语义——**不用注入 `getAccount()` 的固定 accountId，否则 member/admin 塌成同一身份**。
  刻意不复刻 `WARMTH_MORNING_ENABLED` 的 503（预览的目的就是让它可用）。
- **接线**（主代理独占该文件）：import 在 `:52` 后；实例化在 `activityPreview` 之后、
  `const server=` 之前；dispatch 在 community 之后。**不设 env 门控**：这些端点原本
  无条件 404，模块不改 capabilities、不翻转 legacy 分支；`:419` 的 `modulePreview`
  屏蔽判断无需改（`scripts/fixtures/admin-modules.mjs` 无 `/api/morning/` 项）。
  后端重启为 `bc8w9lq5n`（3121，2h 上限）。
- **结果**：`HAPPY_PATH checks=44 pass=27 fail=17 skip=0`（`/private/tmp/happy-morning.log`）。
  分母 33→44 是因为 morning 详情不再 SKIP，多出 11 条断言。morning 全绿：
  cards 200/5 张他人已发布、详情 `MNG-PREVIEW-E` 200、**两 surface 的
  `/morning/plaza` 与 `/morning/plaza/MNG-PREVIEW-E` 都脱离错误态并显示昵称
  「合成同学·戊」**、own card/favorites/invitations 均 200。
  这条此前完全不可达的路由现在两端都能验内容，而不只是验错误态。
- **复核中发现并修掉两个探针缺陷（不是产品缺陷）**：
  1. `invitations/mine` 的真实 payload 是 `{ok,sent[],received[]}`
     （`lib/morning/invitations.js:432`，实测 sent=2 / received=3），
     探针原来找 `invitations`/`items` 因而误判空。已改为分别断言 sent/received 非空，
     并加断言「received 中存在 `actionToken`」——那是真实
     `createInvitationToken`/`invitationTokenHash` 校验通过的证据。
  2. 带 tab 的页面会把**未激活 tab 的错误面板**留在 DOM 里。`/me` web 的
     `个人记录无法加载` 就是隐藏面板（`innerText` 无命中，`querySelector` 有），
     根因是 `/api/portal/me` 仍 404（内联闭包，本轮不做）。探针改为区分
     `errorVisible`（rect 有面积）与 `hiddenErrors`，页面级断言只看可见错误态，
     隐藏面板如实打印；`/me` 记录 tab 另记一条 **SKIP + 原因**，不冒充通过也不冒充回归。
- **顺带取证**：native `/photos` 是**真的可见错误态**（`innerText` 命中
  「照片列表加载失败，请重试。」与 toast 区「合成界面测试不提供此接口」），
  只是 native 不用 `[data-slot="error-state"]` 标记，所以 `err=null` 而 `hasErrorText=true`。
  两端同根因，等 media 切片。
- **剩余 17 条 FAIL 的归属**：media/skills/materials/agent 四域 API 共 11 条 +
  `/photos` 两端 2 条 + `/console/agent` web 1 条 + `/console/materials/returns` web 1 条
  + 上述 invitations 误判 1 条（已修）。全部落在两个在途切片的文件域内。

### 在途切片的接线前复核（主代理，只读）

- **media+skills 的合成云盘确实不出网**：`lib/attachment/box.js:132`
  `fetch: (...args) => observedFetch('njubox', config.njuboxFetch || globalThis.fetch, ...args)`
  ——注入点是真的，模块拦下全部 Box 请求在进程内应答；`:280`
  `cacheable = typeof config?.njuboxFetch !== 'function'` 说明注入 mock 时目录缓存自动关闭。
  Box origin 用保留域 `box.preview.invalid`，写路径（建目录/上传/删除）明确 503 而非假装成功。
- **dispatch 位置安全**：`preview-workflow.mjs` 原本没有任何 `/api/public/media` API 路由，
  只有 `:336`/`:395` 的静态图片路径集合，所以新模块不会抢已有响应。
- **归属过滤走真实分支**：media 切片刻意让 `accountId !== username`
  （`synthetic-media-member` vs `preview-member`），并混用两种上传人写法，
  这样 `businessAccountRef` 的查表分支真被走到，而不是退化成恒等映射。
- **待整合时处理的复核项**：media 切片的合成邮箱用了真实域名
  `999995001@smail.nju.edu.cn`（学号是合成的 999995xxx）。虽然不含真实学生信息，
  但与 morning 切片的 `@example.test` 不一致，整合时统一改成合成域，避免源码里出现
  看似真实的南大邮箱。文件在切片在途期间不改（所有权纪律），回执后由主代理修。
- **materials+agent 切片**：复用真实 `createMaterialsService` /
  `createProductionMaterialWorkflow` / `publicMaterialRoutes` / `materialManagementRoutes` /
  `agentRoutes`，agent 模型是 `createMockAgentModel()`，actor 带
  `emailVerified:true`+`studentId`+`realName`（避开 `listLoans` 缺字段返回空的假绿陷阱），
  另 import 了 `node:vm`（可能在抽取内联闭包，回执后确认覆盖到哪）。
- **门禁命令**：root `npm run verify` = `check` + `check:browser-contracts` + `lint` + `test`
  （`test:node` 跑 `tests/*.test.mjs`，120s 超时）。只有 `tests/browser/blood-week-review.spec.mjs`
  引用 `preview-workflow`，没有任何测试断言 morning 端点应当 404。
- **morning 接线后的回归检查**：61 路由 sweep 复跑中（`b02fi5ybz`，
  `/private/tmp/sweep-morning.log`，marker `SWEEP_MORNING_RC`）。关注点是新增 6 张表会改变
  `base.getMetadata()` 的表清单，可能影响枚举表的管理端页面。

### 三个切片全部接线后的内容级验收（2026-12-12 06:25）

- **接线完成**：`preview-workflow.mjs` 依次 import + 实例化 + dispatch
  `createMorningPreview`（同步）、`createMediaSkillsPreview`（同步）、
  `createMaterialsAgentPreview`（**async，必须 await**：它要打开 `:memory:` store
  并用真实 submit/review 播种归还记录）。三者都不设 env 门控——这些端点原本无条件 404，
  挂载不改 capabilities，也不翻转 legacy 分支。`:419` 的 `modulePreview` 屏蔽表
  （admin-modules.mjs 只键 `/api/materials/overview`、`/api/materials/flows`）无需改。
- **sweep（morning 单独接线时）**：`SWEEP_MORNING_RC=0`，61 routes / **61 tested / 0 skipped /
  61 pass / 0 fail**（此前是 60 tested / 1 skip）。`/morning/plaza/:cardId` 从「不可达」变成被覆盖。
- **内容级探针的三处缺陷都是探针错、不是产品错**，逐条取证后修正：
  1. invitations payload 是 `{ok, sent[], received[]}`（`lib/morning/invitations.js:432`），
     不是 `{invitations}`；改为分别断言 sent/received 非空 + `actionToken` 存在。
  2. catalog 是**裸数组**（6 项），不是 `{items}`；并补 `name`+`remaining` 字段断言。
  3. **catalog 属于 `/materials/borrow`，不属于 `/materials`**
     （`web/app/(portal)/materials/borrow/_borrow/borrow-data.ts:73`）。
     `/materials` 是广场落地页，断言打错路由必然 FAIL。取证脚本
     `/private/tmp/diag-materials.mjs` 记录了两端四个子路由的 API 调用与 innerText。
- **新增的真实内容断言**（空列表一律不算通过）：
  - `/materials/borrow` 两端显示库存名（急救箱（合成）/马甲/血压计（合成））。
  - `/materials/return` 两端显示未还借用单号（`REQ-synthetic-loan-open` 等）
    与归还登记号（`RT-9783F8FE4B`、`RT-260D6A61A3`）。
    returns 的 payload key 是 **`records`**，不是 `returns`；loans 是 `{ok, loans, registrationReady}`，
    行内单号字段是 `code`（`id` 是 `synthetic-loan-*`）。
  - `/photos` 两端显示 fixture 活动名「合成生命教育宣传」。
- **结果**：`HAPPY_ALL3_RC=0`，**61 checks / 61 pass / 0 fail / 1 skip**
  （基线 33/11/22/1 → morning 接线 44/27/17/0 → 三模块 46/45/1/1 → 修形状 51/49/2/1 → 修路由 61/61/0/1）。
  唯一 SKIP 是真实覆盖洞：`/api/portal/me` 与 warmth blessings `mine`/`delivered`
  仍是 `server.js` 内联闭包，`/me` 两个 tab 在 web 端是**隐藏**错误面板
  （`个人记录无法加载`、`温暖连接记录无法加载`），native 端不渲染该面板。
- **media 邮箱域名已统一**：`preview-media-skills-fixtures.mjs` 的 4 个合成账号邮箱
  从南大真实域改为 `@example.test`（学号本就是合成的 999995xxx）。该字段在本模块内
  **未被任何 handler 消费**，纯元数据。
  复核发现 `smail.nju.edu.cn` 在 `scripts/` 下共 **40 处 / 10 个文件**
  （test-identity-flow、smoke-identity、preview-outreach/community-fixtures 等），
  是仓库既有的合成身份写法，**不是违规**；因此本轮只改新文件、不动既有 10 个文件
  （其中身份流程脚本可能真的校验南大邮箱域，改了会破坏测试）。这是一处**刻意分歧**，记录在此。
- **下一切片已启动**（`portal-me-slice`，独占新文件 `scripts/preview-portal-me-fixtures.mjs`，
  自验端口 3134）：用 materials 切片已证明可行的 `vm` 抽取手法覆盖
  `server.js:5314-5361`（`/api/portal/me`，含 `?view=warmth` 只回 `{ok,enrollments}` 的分支）
  与 `:4856`/`:4887`/`:4954`（blessings mine/delivered/sent）。
  已核实 `scripts/preview-morning-invitations.mjs` **并未接进宿主**，
  所以它那份「mine 回空数组」的桩不影响线上预览，blessings 目前确实是 404。
- **在途门禁**：root `npm run verify`（`b14zj952y`，marker `ROOT_VERIFY_RC`）与
  61 路由 sweep 复跑（`b2ebhoqrw`，marker `SWEEP_ALL3_RC`）——上一次 sweep 只在 morning
  接线后跑过，media/materials 接线后必须复跑。本轮不改 `web/`，故不重新 build、
  不重启 standalone 3105（BUILD_ID 仍 `1eda8eec5bd7bac8be24a0cb`）。
- **root 门结果**：`ROOT_VERIFY_RC=0`；`check` 1580 JS 模块 + 206 Markdown **0 errors**；
  `eslint . --max-warnings=0` 通过；`test:node` **3861 tests / 3859 pass / 0 fail / 2 skipped**。
  `web/` 本轮零改动（`git status` 只有 `scripts/` 与本文件），故不重跑 `check:web`/不重新 build。
- **三模块全接线后的 sweep 复跑**：`SWEEP_ALL3_RC=0` / `SWEEP_EXIT=0`，
  **routes=61 tested=61 skipped=0 pass=61 fail=0**，`error-state-only=1`
  （刻意关闭的 `/console/reimbursements`，不是回归）。新增表没有影响枚举表的管理端页面。
- **本轮提交**：`c98c6268` `test(preview): 补齐早安、影像技能、物资助手三域合成 fixture`
  （5 文件 +1360/−20），已推送 `7a4633f6..c98c6268` 到 `feat/frontend-modernization`。
  提交前逐行扫过 staged diff：无真实主机 URL（只有 `example.test` / `box.preview.invalid` /
  请求 Host 派生）、无 `process.env` 读取、邮箱全 `@example.test`、token 全 `synthetic-*`。
  **未触生产 main**，`migrated-paths.conf` 仍空表。

### 3e 复核：管理端工作流安全清单逐条取证（2026-12-12 06:28，只读）

对照本文件「管理端随迁移必须补的工作流安全」六条，在 `web/` 实现里逐条核实：

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| 6 处 `window.prompt`/`confirm` → `confirmAction`/`requestText` | **已落地** | `web/` 代码里 `window.prompt|confirm|alert` **零命中**（只在规格文档与注释里被引用）。`components/ui/overlay/actions.tsx:4` 是两个共享 async prompt；`_outreach/queues/skills.tsx`（第 1、2 处）、`claims.tsx`（第 3 处）、`media.tsx`（第 4、5 处）、`_outreach/showcase/list-panel.tsx:6`（第 6 处）逐处对应。星级那处按规格用 `_outreach/queues/star-drawer.tsx`（数字校验），不是 requestText |
| `.queue__action` 补 `:focus-within` | **已落地** | `app/styles/base.css:411-414` 注释直书原生缺口（`components.css:886` 只有 hover），选择器 `[data-slot='row']:focus-within [data-slot='row-action']`；`console-outreach.css:849` 表格行动作同修 |
| 轮询整表重建 → 增量 | **已落地（机制等价）** | `finance.tsx:108-113` 与 `activity-calendar-board.tsx:117-130` 都是**可见性感知**轮询（hidden 暂停，focus/visibilitychange 恢复）；行身份用 shared `financeRowKey`，`summary/order-table.tsx:190` `getKey={financeRowKey}`（注释：Rows are keyed so focus survives reloads）；`finance.tsx:121-129` 按有效键集**修剪**选中项而非清空，未变时复用同一 Set 实例 |
| 弱错误态 → `ErrorState` + retry | **已落地** | `components/ui/error-state.tsx:38` `data-slot="error-state"`；`components/console/**` **45 文件 / 150 处**引用 |
| `shell.js:51` 预加载映射指错模块 | **无对应缺陷** | 原生那条是「预热 `materials.js` 死代码、路由实际加载 `materials-preview.js`」。Next 侧不存在手写预热映射；`components/console/routes.ts:44` 注册 `/console/materials`，`:72` 其数据依赖正确指向 `/api/materials/overview`。死代码 `events.js`/`materials.js`/`workflow.js` 未迁移 |
| `STAGE_META` 与 `data-stage` 是两套有意词汇，不得收敛 | **语义保持** | `_activity/directory.tsx:160-161`：颜色键于**粗桶** `data-stage={row.stage}`，文本优先**精确** `row.statusLabel || row.stage || '未分类'`；`console-activity.css:2751-2763` 仍只覆盖 4 桶（待审批/报名中/进行中/时长审核）；粗桶来自 shared 第 19 个 export `@njuredcross/shared/activity-workspace`（`use-activity-workspace.ts:30`） |

**轮询焦点/滚动保持已补浏览器实证**（2026-12-12 06:36，`/private/tmp/poll-focus-proof.mjs`，
`POLL_FOCUS_RC=0`，**6/6 pass**）：在**存活**的 `/console/calendar`（h1「活动日历」）上，
聚焦工具栏「今天」按钮、把内容容器 `DIV.wsmain` 滚到 scrollTop=240、给一个按日期键控的
day cell 打 `data-probe-mark`，再 `window.dispatchEvent(new Event('focus'))` 触发
`activity-calendar-board.tsx:117-130` 的可见性感知轮询真实 reload。reload 后：
焦点仍是「今天」、`wsmain.scrollTop` 仍 240、被标记的键控 day cell 节点仍在（date=2026-11-30）。
⇒ 焦点、滚动、键控行节点三者跨真实轮询刷新均保持，3e 该条不再是「仅机制证据」。
（探针前两次 FAIL 是探针缺陷：先误用 `window.scrollTo`，但 console shell 滚的是内层
`wsmain` 容器而非 document；改为滚 cell 的可滚祖先后即绿。非产品缺陷。）
position-roster 挂载态仍归 5c 待补。

### 视觉证据复核（2026-12-12 06:31，`/private/tmp/shots-migration.mjs`）

7 路由（`/`、`/events`、`/outreach`、`/community`、`/materials`、`/photos`、`/me`）×
web(3100 nginx-parity 代理)/native(3121) × desktop 1440×1000 / mobile 390×844，
deviceScaleFactor 2，视口截图共 **28 张**存 `/private/tmp/shots-migration/`。
`SHOTS_RC=0` / `SHOTS_DONE=1`，**overflow 全 0、theme 全 dawn**。

- 公众五页 + `/photos` 的 h1 两端**逐字一致**（让善意，在南大发生 / 把善意，化作行动 /
  让热心被看见，让故事被记住 / 把温暖，留在彼此的日常 / 每一件物资，都服务一场公益 / 活动影像库）。
- **刻意分歧**：`/me` web 有 h1「MEMBER CENTER · 会员中心」，native h1=null（原生会员中心
  无 h1，迁移补了可访问性页头）。不是回归。
- 目视 home-web-desktop：framed 左文案 + 右整封面，与下方统计/纸鹤边缘对齐；
  events-web-desktop：framed 授权活动照 + 7 分类图标 + 彩色日期栏(21/4/12) + 徽标 +
  URL 过滤 chip「状态: 报名中」+ 重置全部；home-web-mobile：堆叠 framed + 底部 dock 5 项。
  均与 Owner 已确认设计一致。
- mobile 统计标签换行（「可借用物资品/类」）两端**同样存在** ⇒  parity，非迁移引入的回归，
  本轮不改（Owner 红线：不做过大幅度的版面改动）。

### 献血聚合保留确认（2026-12-12 06:37，只读代码审计）

Goal 要求保留「献血聚合」。在迁移后的公众活动域逐处核实仍在：
- `components/portal/events/activity-row.tsx:34` 聚合献血项目入口（`blood` on the aggregated programme entrance）。
- `events-categories.tsx:18` 七分类含「献血车专项: 汇聚热血力量」，点击 toggle 清选逻辑保留。
- `activity-bits.tsx:300` 献血日历日期选择 `.blood-calendar__date[aria-pressed="true"]` +
  `.blood-signup-controls input` + `.blood-detail-submit a`；`:378` `blood-wish-row` 按 eventId 键控。
- `special-registry.tsx` 献血登记：实际献血日期 / 献血量（按献血证数字，与原表口径一致）/
  献血证截图必填（可遮盖身份证等敏感信息）。
- `participation-guide.tsx:68` 图片安全边界：仅 `https://` 或 `/assets/blood-guide/<safe-name>`
  （`[A-Za-z0-9_.-]+`），原生 public 资产不经 Next 资产管线（:44 注释）。
⇒ 献血聚合、分类图标、URL 可寻址过滤、会话门控均在迁移面保留。献血日历 happy path
（需 `?time=week-ended` 拨钟到 2026-10-19，且部分由 `tests/browser/blood-week-review.spec.mjs`
覆盖）归入切片落地后的定向复跑，不在本轮单独拨钟以免干扰 fixture 单全局 session。

### portal-me-slice 复核 + 接线 + 内容级闭环（2026-12-12 06:49）

子代理回执：探针 133/133 PASS、共存 54/54 PASS（3 种构造顺序）。主代理逐行复核
`scripts/preview-portal-me-fixtures.mjs`（414 行，`node --check` OK），与回执逐条对齐：
- **工厂 async**（:284），`readFile('../server.js')` 后按锚点 vm 切出生产代码；
  `productionSlice`（:79-84）锚点缺失即 throw `合成个人中心 fixture 缺少生产代码锚点`，不静默降级。
- **owns() 精确四条 GET**（:395-398）：`/api/portal/me`、`/api/public/warmth/blessings/{mine,delivered,sent}`
  （回执里「/delivered」「/sent」是缩写，实际是全路径，**不会劫持根路径**）。非 GET 祝福交回宿主 404（:409）。
- **deps 只消费 base/rows/getSession/json**（:285）+ 可选 now；不消费 hasScope/readJson/requireCsrf/audit/getAccount。
- **requirePortalSession 自写 401**（:300-305，code login_required），不挂死。
- **无落盘/无出网/无真实表**：`client={...base}`（:289）、`avatarService.key:()=>null`（:307，避开真实服务写 `.write-state`）、
  `process:{env:{}}`（:313，宿主 env 不漏进沙箱）、`reimbursementConfig:{}`；只 readFile server.js，种子只写内存 rows。
- **合成身份全 `@example.test`**，学号 999996001/002/031 避开兄弟切片号段；accountId≠登录名，查表分支真被走到。
- **真实碰撞已修**：项目名改 `合成博爱青春义卖集市`（:97），避开影像切片 `合成博爱青春集市`
  （两边都按 活动ID+活动名称 合并，同名会整行被跳过）。merge-by-business-key + 每次命中 ensureSeeded（:390-403）。
- 25 段 helper/常量切片 + 真实 lib helper 注入（readCommunityRows/readPagedRows/displayRead/assertCompleteRows/
  parseAttachmentRefs/normalizePermissions/productionFinancePermissions/reimbursementFeatureEnabled/friendDeliveryDate）。

**主代理接线**（`scripts/preview-workflow.mjs`，独占共享文件）：import（:56）；
`const portalMePreview=await createPortalMePreview({base,rows,getSession:()=>signedIn?session:null,json});`
（materialsAgent 之后，**必须 await**，无 env 门控——这些端点原本无条件 404，与 morning/media 同先例）；
dispatch 在 materialsAgent 之后、`/api/` 404 兜底之前。`node --check` 两文件均 OK。

**接线后宿主冒烟（3121，member 会话）**：`/api/portal/me` 200，account=合成同学·本人 / studentId 999996001，
stats `{registrations:3,submissions:2,enrollments:2}`；`?view=warmth` 恰回 `{ok,enrollments}` 两键；
`/mine` stats `{total:5,used:3,limit:3,pending:1,approved:2,revision:1,rejected:1,oneOnOneQuota:1}`；
`/delivered` 2 条含 withdrawn/report 分支；`/sent` 1 条。与回执逐字一致。

**内容级探针闭环**：`/private/tmp/fixture-happy-path.mjs` 把唯一 SKIP 换成真实断言
（portal/me 200+stats+三列表非空、warmth 形状、mine/delivered/sent 200+非空、`/me?view=records`
两端无可见错误且显示 REG-ME-PREVIEW 单号）。**HAPPY_ALL4_RC=0，77 checks / 77 pass / 0 fail / 0 skip**。
native 与 web 的 `/me?view=records` 都显示 REG-ME-PREVIEW-03/01/02，无「个人记录无法加载」面板
⇒ native 也认 `?view=records`（me-url.ts:8 那条「member-records 不在 native 映射」指的是锚点 id 映射，不是 view 参数）。
探针一处缺陷已修：新变量 `sent` 与邀约段重名 → 全部加 `pm` 前缀（非产品缺陷）。

**已知跨切片限制（非本切片所有，记录不冒充已修）**：community 的「参与人员」控制台使用
`memberByRef` 只认 `synthetic-warmth-1..6`，本切片报名行在那一面会显示空 realName/studentId
（生产参加表本就不存学号）。修它需改 community 切片，归后续；不影响 /me 会员端 happy path。
**刻意不覆盖**：POST blessings/report/acknowledge、enrollment submit/withdraw、`/api/public/warmth/interest` GET。

**接线后三门全绿**：内容级 `HAPPY_ALL4_RC=0`（77/77/0/0）；61 路由 sweep `SWEEP_ALL4_RC=0`
（routes=61 tested=61 skipped=0 pass=61 fail=0，error-state-only=1 仍是刻意关闭的 `/console/reimbursements`，
新增共享表行未回归任何管理端页）；root 门 `ROOT_VERIFY_ALL4_RC=0`（test:node 3861/3859 pass/0 fail/2 skipped，
eslint --max-warnings=0 通过）。web/ 本轮零改动 ⇒ 不重跑 check:web、不 rebuild、不重启 standalone 3105
（BUILD_ID 仍 `1eda8eec5bd7bac8be24a0cb`）。

### 普通活动详情 in-place 闭环（2026-12-12 07:00，`/private/tmp/ordinary-detail-proof.mjs`）

**洞的真相**：61 路由 sweep 的 `/events/:eventId` 用的是 `workflow:synthetic-1`，它是 workflow
事件，`event-detail-view.tsx:181` 的 `useEffect` 会 `leaveTo('/workflow-events?event=…')` 交回
仍原生的排班页 ⇒ sweep 从未渲染过**普通活动的 in-place 详情**（hero + ActivityFacts + 报名面板
+ RegistrationDrawer）。此前 plan 把它归为「本地不可达」是误判。

**取证**：`/api/public/events` 列表里有 3 条普通发现活动（`preview-first-aid` 校园急救培训 报名中、
`preview-suzhou` 校园公益分享会 报名中、`preview-ended` 生命教育主题活动 已结束），它们的列表行
**本身就是完整详情投影**（name/type/campus/location/status/capacity/confirmed/remaining/description/
startAt/endAt/registrationEnd/sessions）。但详情处理器 `preview-workflow.mjs:475` 只在
`projectWorkflowEvents(...)` 里查 id，普通活动详情因此 404（`{ok:false}`）。

**最小忠实修复（主代理独占文件）**：给详情查找加一个回退子句
`…find(workflow…) || discoveryEvents.find(e=>e.eventId===id)`，复用既有合成列表行，不新增假数据、
不写真实表、不出网。`node --check` OK；重启 3121（`bdue0kpzk`，2h cap）后三条普通详情全 `ok:true`。
`isClosedActivity = ['进行中','已结束'].includes(status)`（`activity-status.js:2`），与原生
`event-detail.js:258-262` 的 closed→workflow→ordinary 顺序逐字一致 ⇒ 端口忠实。

**浏览器实证 41/41 pass / 0 fail / 0 skip（`ORDINARY_EXIT=0`）**，native(3121)/web(3100) 各：
- `preview-first-aid`：**URL 停在 `/events/preview-first-aid` 不交回**（in-place 关键断言）、
  `.ordinary-event-detail` 根、h1=校园急救培训、活动介绍/活动时间/地点/报名截止/报名名额五事实、
  `.event-booking-panel` + 「立即报名」按钮、剩余 17 个名额、全活动已确认 3、查询我的状态/返回活动广场/参加须知。
- `preview-ended`：URL 停住、`.closed-activity-detail` 根、h1=生命教育主题活动、「活动地点」事实、
  **无「立即报名」按钮**、无错误态。
- workflow 回归：`workflow:synthetic-1` 仍解析到排班内容、h1「选择班次，确认参与」、无错误。
  **刻意分歧**：native 在 `/events/workflow:synthetic-1` **原地**渲染排班（SPA），web `leaveTo`
  整页跳到 `/workflow-events?event=synthetic-1`；两者 h1 一致，均正确（web 注释 :179-180 明示排班仍原生）。
- 会员 drawer：login preview-member（realName 合成测试同学/emailVerified true）→ 点「立即报名」→
  drawer 原地打开（「提交前请再次确认邮箱是否正确」+「提交报名」+ 标题校园急救培训），URL 不变；
  **不点提交**（提交是写操作，超出只读验收范围）。截图存 `/private/tmp/shots-happy/ordinary-*.png`、
  `closed-*.png`、`drawer-*.png`。

**position-roster 挂载态 + 献血日历 happy path 确认为耦合的真实 fixture 缺口（不伪造）**：
`/api/public/workflow/events` 82 条 **blood truthy=0**、registryType 仅 2 条；任何 fixture 模块
**无 `/positions` handler**。`PositionRoster` 仅在 `shift-detail.tsx:234` 的
`event.blood && canViewPositionRoster(session)` 下挂载 ⇒ 挂载门永不触发，且即便挂载其 lazy load
`/api/volunteer/workflow/events/:id/positions` 也无后端。门控逻辑已代码级核实忠实
（`canViewPositionRoster` = authenticated + consoleAccess + super_admin / platform_admin+events，
对齐原生 `position-access.js`）。献血周生成（`PREVIEW_BLOOD_ATTENDANCE`/`generateBloodWeek`）
前序已尝试并完全回退，属管理端献血初审预览（`?role=reviewer&time=week-ended`）而非公众排班面，
本轮不再拨钟以免干扰单全局 session、不陷入死循环。两者向 Owner 明说为真实缺口。

## 8d. 第三轮设计反馈：移除首页横带 + 导航触感升级（2026-12-12，Owner 已确认方向）

Owner 评估后决定：① 首页「我要投稿/宣传广场/活动广场」横带**整条移除**（投稿仍可从宣传广场进入）；
② 顶部导航**保留不变**，但把广场导航的交互动态与切换体验做得更有触感、去掉「塑料感」。

**塑料感根因（取证）**：hover 瞬时平涂底色、active 下划线每条各自 scaleX 跳入（不在标签间滑动）、
无按压反馈、`<main>` 路由切换完全无过渡（内容直接 pop）。

**实现（纯 CSS + WAAPI，CSP 安全，不引新依赖；house style 无 motion/react）**：
- `portal-nav.tsx`：单一共享 `.pnav__glider` 指示条，`useEffect` 测 active link 的 offsetLeft+padding，
  WAAPI 从旧位弹簧滑到新位（`DUR.slow`/`EASE.spring`），首次 scaleX 淡入；resize 即时重定位；
  仅桌面（≥1181）显示，移动菜单/reduced-motion 隐藏。
- `shell.css`：glider 样式；`.pnav__link` hover 抬升 translateY(-1px)+accent 柔影、`:active` scale(0.96) 按压；
  桌面隐藏旧 `::after`（glider 取代），移动菜单保留；mobile-dock `:active` scale(0.92)+active 图标 `dock-pop` 弹簧；
  reduced-motion 与 `[data-motion=reduced]` 全量降级。
- `portal-shell.tsx`：`<main>` 路由切换 opacity-only 淡入（`DUR.base`/`EASE.out`），**不用 transform**
  （避免重锚 sticky 后代）；切换前 cancel 旧 outlet 动画。
- `home-view.tsx`/`home.css`：删除 `nav.home-service-links` 及桌面/移动规则与失效图标导入（Plus/Megaphone/Calendar）。
  Impact→Stories 视觉间距 60px（impact padding 提供），节奏与 banner→impact 一致。HOME_SPEC.md 为 native 契约参照，不动。

**验收**：check:web（typecheck/lint/standalone build）全绿；nav-tactile 探针 **13/13**
（横带=0、glider 对齐主页/活动/宣传、WAAPI glider+outlet 插桩实证、hover 抬升+柔影、按压 scale、
移动 glider 隐藏+dock-pop+按压、reduced-motion 隐藏、生产 CSP=0、无意外错误）；
门户多路由回归 **7/7**（events/outreach/community/materials/me/warmth 渲染+glider 对齐+无溢+无错误态）。
已知环境项（非回归）：`/assets/volunteers/*` 缺失媒体 404（Owner 待上传，占位块保留未隐藏）；
`/api/public/warmth/capabilities` 404（合成后端不提供，CONSOLE_COMMUNITY_SPEC.md:86 明载，warmRoute 预热触发）。
新 BUILD_ID `056fb70f67944be8b5eaac35`，3105 重启、3100 用户入口已刷新。截图 `/private/tmp/shots-home/`。

## 8e. 停点升级为班次粒度（2026-12-19，Owner 反馈：停点不应一刀切全岗位）

**取证**：献血车班次是底表投影行，`assertUpdate`（workflow.js）拒写生成班次实体行 ⇒ 旧 `w.stop` 对献血车实际 409 无效；
底表本身已有按岗位行 `报名结果='停点'` 语义（血液中心维护），平台不应改外部底表。

**实现**：
- `activity-lifecycle-store.js`：新增 `activity_stop_point` 表 + `stopPoint/setStopPoints`（整批事务，null=恢复）。
- `workflow.js`：投影按班次覆盖 `状态='停点'`+`停点说明`+`config.stopPoint`；`w.stop(id,reason,{ids,actor})` 支持同周 selection（1–500、去重、拒跨周/已结束），地区权限同整周报名开关；新增 `w.resumeStop`。存量非生成献血车保留整活动写法。
- `workflow-api.js`：`/stop` 传 ids/actor，`notified` 只发所选班次已报名者（幂等键含停点时刻）；新增 `/resume-stop`。
- 前端：新增 `stop-point-drawer.tsx`（班次复选列表＋已报名/将通知人数＋原因），`legacy-detail.tsx` 更多操作「停点」「恢复停点」改开抽屉；菜单可见性改为按状态而非 stage。
- 测试 `tests/blood-stop-scope.test.mjs` 7 例：范围生效/底表不动、停后拒新报名但可请假释放、按班次恢复、重启持久、跨周/重复/空/已结束拒绝、无权限 fail-closed、API 通知只发所选。
- 文档：WORKFLOW.md / API.md 更新停点语义。

**验收**：定向 7/7；blood/workflow 回归 152/152；check:web 与 verify 待跑；部署后生产截图核对抽屉与部分停点。

**验收结果（2026-12-19）**：verify 3875 例 0 失败；check:web 绿；提交 cebf5cb2 推送 main；
打包直送部署回执 deployedCommit=cebf5cb2、web/local/publicHealth=true、备份 main-20261219T060849442677Z-cebf5cb；
服务器清单 commit 一致；匿名 POST stop/resume-stop 均 401（路由存在且 gated）。
生产 CUA 验收：更多操作→停点 打开范围抽屉，13 个班次按日期×点位×时段列出，已结束置灰、
底表停点班次显示「停点」、开放班次显示「报名中·已报名 n·将通知 n」，预选当前班次（12/19 周六浦口弘阳广场下午），
原因必填、未填时确认按钮禁用；未执行真实停点（避免向真实志愿者发信）。

## 8f. 报名名单视图重排（2026-12-19，Owner 三点反馈：待办要能直接审批／表格观感／岗位筛选与状态筛选合并统一）

- 待办区：`registration-detail.tsx` 由一行计数改为跨岗位待审批清单（姓名/学号/岗位与时间/行内报名成功·报名失败），
  表头 sticky、max-height 滚动；处理完自动移出（eligible 派生）。
- 筛选：岗位 tablist 与状态 radiogroup 同置 `.activity-registration-filterbar` 面板，统一 Segmented 组件；
  Segmented  additive 扩展 `badge`（aria-hidden 角标）与 `ariaLabel`（保留「岗位，N 条请假待审批」无障碍名）；
  岗位蓝（--info）/状态品牌红（--accent）色系区分；请假提示行收进面板底；批量请假审批收进表格工具行。
- 表格：`--review` 固定列宽（w-14/12/28/32/32/24/40/44）、岗位与时间双行（岗位名＋日期星期·分钟时段）、
  报名成功/失败语义徽标、待判定恢复琥珀、状态列纵排、操作贴右、行 hover。
- 验收：verify 3875/0 失败、check:web 绿；e9b6f433 部署回执健康全 true；生产截图确认待办清单 4 人可直接审批、
  双筛选面板与表格行观感；补岗位标签 nowrap 修复（三行换行缺陷）。

## 8g. 通知自动排版＋目录卡片对齐＋跨阶段工具条统一（2026-12-19，Owner 三截图反馈）

- 通知：`activity-bits.tsx` 新增 `splitNotice/NoticeDocument`——按【小节】拆标题＋正文块、保留换行、URL 变可点链接；
  接入 registration-detail 活动信息 Modal、information-detail 纸面预览与只读信息表。只改展示不改存储正文。
- 目录卡片：统一三行节奏（标题／徽标+地区+日期右对齐／场次或周排班），缺日期显示「日期待定」，
  单场次也显示「1 个场次」（span，保留 >1 用 small 的测试契约）；facts 单行 nowrap 保证徽标/地区/日期垂直居中。
- 工具条约定：信息类 ghost（查看/修改）→ 分隔线 → 阶段主操作 primary → 阶段次操作 → 刷新 → 状态 chip → 更多操作贴右。
  registration/running/final-hours/draft-form 四处按此重排；draft 信息按钮 secondary→ghost；
  献血车平行看板的信息入口保留在更多操作菜单（既有语义）。
- 验收：check:web 绿；verify 待跑；部署后生产核对通知 Modal、目录卡片、三阶段工具条。
- 补充：进行中/已结束视图原缺「活动信息查看」入口；新增共享 `useInformationPreview`（information-detail），
  两视图补 ghost 信息入口，四阶段信息入口与预览弹窗统一。check:web 与 verify 复跑全绿后随增量提交部署。

## 8h. 献血车视图降密度（2026-12-19，Owner：功能太多太杂、第一眼找不到该做什么）

- 待办成为主行动区：pending 卡新增直达快捷入口（报名处理（n）→／签到与初审（n）→，复用 selectParallelTask）。
- 名单工具条由四行压到两行语义行：筛选行（查找/日期/状态）+ 批量行（计数与全选 ghost 链接｜显示栏目/下载｜
  决策组：批量批准并通知 primary、批量批准/驳回请假、批量请假审批（自 tools 移入）、批量拒绝报名并通知、
  再次通知 ghost）；禁用次级按钮降透明度，空选仍禁用不隐藏（legacy-roster-filters 契约）。
- 验收：check:web 绿；verify 待跑；部署后生产截图复核。

## 8i. 学则路「每周停点」取证与恢复能力补齐（2026-12-19）

取证：生产「恢复停点」菜单不存在＝平台停点决策为零；停点全部来自底表岗位行标记。
底表停点与「新周按模板继承停点」语义自 2026-10-21（7995a64b）存在，早于本次功能；
syncBloodBooking 只写 待审核/成功/可报名，平台功能不写底表停点。故非本次改动引入。
设计缺口（我方）：恢复停点原先只覆盖平台停点，底表停点无处恢复。
补齐：resumeStop 同时把所选班次的底表停点行恢复为可报名（逐行写后读回确认，占用行身份保留），
抽屉区分（平台停点/底表停点）并支持两类恢复，菜单在有任一停点时可见。
新增第 8 例测试（底表恢复＋占用身份保留）。不做生产数据写入，恢复动作由管理员在 UI 执行。

## 8j. 排班看板切换无反应根因修复（2026-12-19）

现象：点「切换为排班看板」URL 写入 rosterView=board 但视图不变，重载后才生效。
根因：legacy-detail 用 Next `useSearchParams()`，而 patchWorkspaceQuery 走 replaceState（App Router 不刷新）。
修复：use-activity-workspace 新增 `useWorkspaceSearchParams()`（复用既有 useLocationSearch 订阅），legacy-detail 改用它；
rosterView/hoursView/scheduleTask 原地切换随之全部恢复。badcase 学则路停点卡片出处＝管理端排班看板（rosterView=board）。
既有 blood-registration-board.spec.mjs 已钉住该契约，随本修复回归通过。

## 8k. 宣传管理投稿人实名（2026-12-19，Owner 指示）

`/api/outreach/overview`（管理会话接口）原先 buildCampaignRows 对策划案/文创征集作者做 maskedApplicant 脱敏；
公众端内容投稿 author 恒空。改为：策划案/文创作者取原始姓名（空值「未填写」），公众端投稿取 contactName（联系人实名）。
公众端脱敏投影不动；console 与 public 口径分离已在注释注明。无测试钉住旧脱敏，verify 全量回归。

## 8l. 管理端跨页变慢：生产耗时定位与优化（2026-12-19）

证据（新增 /api/health runtime.stages，settings 权限只读）：
queue/activity-read 28 次 p50 942ms p95 4032ms；seatable/read 90 次 p95 1476ms——SeaTable 投影回源是主因。
isDisplayRequest 漏了 management-tools/final-hours/workspace-removal（其权限证据每次直读），management-tools 还强制 allowCache:false。
优化：① 三个 GET 纳入展示读清单；② management-tools 允许缓存权限证据（写请求仍直读）；
③ server 启动+每 25s 后台预热 w.overview() 与 readAuthorityEvents（写后按表失效，失败仅告警）。
旧测试 activity-management-tools 钉「每次直读」缺陷，按新口径反转为允许缓存。
补充（第二轮实测后）：management-tools 2.4→0.91s、final-hours 1.77→0.46s、removal 1.29→0.38s；
catalog/drafts/capabilities 仍受账号与名单快照 5s 窗口反复冷读影响，accountRefreshTtlMs 默认 5s→15s（与权限证据窗口对齐）。
为定位 catalog/drafts/capabilities 的剩余耗时，给 catalog-projection、drafts-service、drafts-list、capability-roster 加独立分段计时（observer operations 白名单同步扩充）。
热点分解（实测）：catalog-projection 691ms + describeForAuthority 952ms；drafts service.list 1599ms。
处置：activity-api 增加 8s 导航读缓存（按账号隔离、错误即弃、fresh 强制直读），跨页往返不再每次重取 catalog/drafts；
写后 runLoad({fresh:true}) 语义不变。此前服务端三件套（展示读清单/权限证据缓存/周期预热+15s账号窗口）已上线。
冷启动补齐：预热加入 w.catalog()；describeForAuthority 与 drafts service.list 各加 8s 展示缓存
（sentinel client 键；草稿写操作按 ['workspace-drafts'] 标签精确失效）。往返导航已无 catalog/drafts 请求。

## 8m. 物资概览去底层化＋控制台实名＋「进入用户端」（2026-12-19）

- 队列卡不再显示 REQ-… 内部编号，改「拟归还 日期」；申请表格删除「申请单」code 列（搜索仍可按编号）。
- 控制台申请人/流转去向实名：server.js 申请投影与流水回退、lib/materials/service.js 的 stats.destinations 与 flowSummary 回退去脱敏；
  applicationSummary 的 revealApplicantNames 既有开关不动，写入语义不变。
- 导航「打开公众端」→「进入用户端」（console-nav / console-shell / command-palette 三处），口径=用户端/管理端。

## 8n. 签到与初审表格可读性修复（2026-12-19）

根因：操作列双按钮堆叠 + 按钮/徽标允许任意换行 + 固定 86px 行高 ⇒ 逐字竖排与超高行。
修复：操作列单主按钮（核验并录入 primary／核实到场与初审 manual／查看签到详情 secondary），列宽重排
（选择3 姓名6 场次15 学号8 签到依据13 三类时长各5 工作内容16 状态8 操作16），行高自适应 min64，
操作/状态/签到依据列禁止逐字换行。既有「核验并录入」按钮语义与禁用口径不变。
补充微调：姓名 8% 且整格 nowrap，状态徽标与外层 stack 同步 nowrap，消除姓名/状态折行。

## 8o. 移动端报名名单修复（2026-12-19，Owner/金中宸 badcase：岗位时间逐字竖排）

根因：8f 的桌面固定列宽/固定表格布局未按断点隔离，窄屏仍按桌面表格挤压。
修复：registration-detail 的 DataTable 开启房屋 `mobileCards`（≤720px 同一 DOM 投影为带字段名的卡片），
--review 固定布局与列宽限定 ≥721px；≤720px min-width 归零、状态与操作右对齐。
「活动信息修改」入口权限分派未变（超管可见），移动端工具条两列网格保留全部入口。

## 8p. 总览最近操作去「other」（2026-12-22）

根因：auditBoardOf 只认 AUDIT_BOARDS 里的前缀，data./portal./messages./cranes./mail./feedback./admin./agent. 等族落成 other；
BOARD_LABELS 又只配中文名，英文 board key 查不到 → 显示「other操作/other记录」。
修复：audit-labels.ts 全覆盖（约 130 个具体动作、族前缀、英文+中文板块键、未知归平台）；
server.js AUDIT_BOARDS 补齐缺失前缀。历史存为 other 的行也按具体动作码显示动词，不再出现 other 文案。

## 8q. MR 审查与合并（2026-12-24，#148–#153）

恢复 Project verification / CI result distribution；批准 fork 首次贡献者运行。
评估：#148 补录按岗位撤回逻辑正确（歧义拒绝/身份交叉校验/撤回不可再确认），无新增负载；
#149/#152/#153 仅 packages 独立游戏，零平台承压；#150 纯文档；#151 唯一接入运行时，
房间限额完备（48 房/2h TTL/席位心跳/IP 与动作限流/SSE 背压/清扫），2C2G 可承受。
单独 CI 的 npm audit 失败均因 axios 旧版高危，#149 升级 1.23 后整合 audit 0 漏洞。
本地整合 verify 4006+107 全绿、check:web 绿、定向浏览器 137/138（1 例时序 flaky 复跑过）。
落地 main a45d4902（#149 走 API 合并，其余整合直推），PR 均已关闭并留言。
麻将 4 张大 PNG 转 WebP（5.5MB→0.5MB）同步 CSS 引用。生产 manifest=a45d4902，
wood/seat-art webp 200，/games/mahjong、/games/uno、/community 200。

## 8r. 游戏可见性与原生壳裸奔修复（2026-12-24）

Owner 疑问：#149/#152/#153 合并后为何看不到/跳转奇怪。
解释：三者为 packages/ 独立试玩包，PR 设计即不接主站路由，需维护者另行集成；站内可见游戏为
/games/uno、/games/climate（Next）与 /games/mahjong（原生）。
真故障：早前 nginx 直 serv /styles/ 提速，但 app*.css/app-route-*.css 是运行时虚拟 bundle，
磁盘缺失 ⇒ 原生壳（/games/mahjong）启动 404 裸奔。修复：scripts/emit-style-bundles.mjs 发布期落盘
10 个 bundle 并纳入 package-release 清单；部署 1621c45f 后 /styles/app*.css 200，麻将页正常渲染。

## 8s. 三游戏接入完成（2026-12-24）

挂载：发布期 build-game-mounts 重写绝对前缀落入 public/games/{boai,uno-campus,avalon}；
boai 房间/引擎 vendoring 进 lib/games 与 public/app/games/boai；uno-campus shared/src 物理落入挂载。
静态别名：/games/uno-campus/public/→主站 public；/public/→主站 public；/shared/→挂载 shared；
platform/telemetry.js→主站 core/telemetry.js；挂载缺失基建回退主站同后缀（保留包自带导出）。
外壳：game-frame.js 站点导航+同源 iframe（CSP frame-ancestors 'self' 仅游戏挂载）；
路由 /games/uno-campus、/games/boai、/games/avalon；广场卡（原生+Next）UNO→校园版、气候位→博爱之城、新增艾瓦隆；
旧 /games/uno、/games/climate 保留契约。boai 联机 /api/games/boai/ 同源+限流；uno 复用 /api/games/uno/。
生产实测三游戏 iframe 均启动渲染（UNO 牌桌/博爱开局屏/艾瓦隆 DOM），建房 200。

## 8t. 艾瓦隆卡加载/白屏修复（2026-12-24）

Owner 报障：/games/avalon 长时间「正在加载牌桌…」随后整页空白。
根因两层：① 包内联 script/style 被站点响应头 CSP（script-src/style-src 'self'）与包 meta CSP
交集拦截，游戏 DOM 不渲染（8s 轮「DOM 存在」验收是假绿，未断言渲染）；② 单文件 14.5MB，
HTML 不进缓存、每请求现压 Brotli，首字节与下载都慢。
修复：build-game-mounts 发布期外置 app.js/app.css、meta CSP 同步 'self'；static.js 对
/games/avalon/ 补 font-src data:（内嵌字体），大游戏包直读发布期预压缩 .br/.gz 侧车，
>512KB 游戏 js 跳过逐请求重写；preview-workflow 启动重建挂载（CI 无生成物），
playwright webServer 超时 180s。
测试：tests/game-mount-delivery.test.mjs 3 绿（侧车/回退/304/CSP 作用域）；
tests/browser/avalon-loading.spec.mjs 桌面+移动 <1s 见「单人练习」且零 CSP 报错；
定向回归 uno/plaza/route-styles/boot 30/30。教训：deepEqual 大 buffer 失败差分会自旋爆内存，
断言应比明文+content-length。全量 verify 后台运行中。

CI fa3955c4 大面积红根因（本地绿/CI 红分歧）：lib/games/boai-room.js 与 public/app/games/boai/
是 gitignore 生成物，CI 检出缺失 ⇒ check-project 报未解析导入，依赖它的 node 测试/覆盖率/
浏览器 shard 连锁红；package_release_test.py 的命令 pin 停留在 8s 之前。
对策（不改 CI 管道）：vendored room+引擎六件入库 tracked（UNO 引擎同例），gitignore/eslint
解除忽略；packages 源三件删冗余 /* global */ 注释（与 globals.browser 重复致 no-redeclare）；
python pin 更新为 emit-style-bundles + build-game-mounts 两条命令。50/50 OK。
lint 作用域教训：packages/boai public 树原本不在 browser-globals 覆盖内，/* global */
注释是必需的；删注释须同时把对应子树（仅 app/games/boai，入库部分）加入 globals 配置，
宽覆盖会把其余带注释文件翻成 no-redeclare。定向 lint 绿≠全量绿，提交前以全量门 marker 判定。
CI-only 门再分歧：check-telemetry-boundaries 只在 ci.yml 跑，本地 check 不含 ⇒
tracked boai online.js 的 EventSource（1 处，uno client 同类游戏传输）触顶。
按 uno 同例加 ceiling 1；本地 check 链对齐 CI（+links/security/telemetry），消除此类分歧。

## 8u. 内建广场其余游戏可靠性/交互验收（2026-12-24）

Owner 要求除艾瓦隆外其余卡片与游戏做响应/可靠性/交互测试。
新增 4 spec（双项目 16 例）：plaza-game-cards（四卡首帧可见/href 正确/无横溢/
进-背-再进往返稳定/零 404 零 CSP 零 pageerror）、game-boai-practice（同屏开局+
掷骰推进+重载续局或干净大厅）、game-uno-campus-practice（体验局发牌+摸牌手牌+1+
重载重新发牌）、game-mahjong-practice（单机发牌+出牌手牌减+重载回选择页）。
预览补 /api/public/warmth/capabilities 合成应答（外壳每页读，原 404 属 fixture 缺口）。
boai 重载断言允许续局（同屏记录恢复是特性）；UNO 改确定性摸牌（出牌可能开 wild 选色面板）。
生产真实网络实测：博爱掷骰落账（玩家4 掷5 到东大医学院）、校园UNO 摸牌 7→8、
麻将出牌 14→0→14 轮转；艾瓦隆此前已验。16/16 绿后提交部署。

## 8v. 活动管理草稿分支表单塌陷修复（2026-12-25）

Owner 报障：活动管理某些活动（草稿阶段）详情区整块空白（截图红框）。
根因（Next 面）：DraftDetail 自带 .activity-detail.stack-4 包裹（grid auto 行高），
既有伸缩链 .activity-v2-detail>.activity-detail>.activity-draft-workspace 只到直接子层，
孙层 workspace 的 flex:1/height:100% 对 auto 高度失效 ⇒ 表单被压成 padding 高（40px），
fieldset 2147px 被 overflow 裁掉。原生无此包裹层故原生正常；浏览器 spec 只跑原生面故未捕获。
修复：console-activity.css 补嵌套 stack-4 伸缩（flex:1/min-height:0/display:flex column/
padding:0/overflow:visible）+ 其直接子 workspace flex:1 height:auto；移动 <=960 既有释放规则已覆盖。
另对齐徽章语义：徽章改与预览/提交门禁同用 saved 基线（原生 :21/:44），避免「已保存」却弹
「请先保存草稿」（自动通知/名单回填推进 pristine 但不推进 saved）。
验证：Next dev 桌面表单 698px 内滚 2157、移动 2781px 全内容页滚，截图正常；
本地跨端口写请求受 origin 守卫（origin.host==req.host）限制属开发拓扑，生产同源不受影响。

## 8w. CI 通知分流：main/部署广播、分支仅通知作者（2026-12-27）

Owner 要求减少 PR 推送邮件噪音，且 mazhiyuan 分支开发只通知他本人。
notify.cjs：以触发运行的 head_branch 判定——main（其验证运行自带 deploy/production-smoke
job，故为「main/部署」广播单一来源）→ 全体 CI_COLLABORATORS；非 main → 仅 run.actor.login
（校验 handle 正则），无有效作者则跳过不分发；正文加分流说明。分支元数据转义保留。
tests/ci-notification.test.mjs 更新为 5 例（main 广播/分支仅作者/无作者跳过/幂等/配置校验）。
追加（8w 根因深化）：Owner 仍收分支邮件的真因＝他是状态 issue #7 的作者（订阅 reason=author），
GitHub 对 issue 每条评论邮件作者，与 @ 无关；且 @ 会重新订阅，退订不持久。
结构性修复：分支/PR 结果评论改落到对应 open PR（head.ref 匹配 head_branch），只触达 PR 作者/参与者；
状态 issue 仅保留 main 广播。无 open PR 的分支运行跳过不分发。测试扩为 6 例。
追加（8w 终局）：Owner 持续收邮件的真因＝ci_activity「运行失败」邮件发给触发者；
被误触发的 push 型 notify 工作流在 GitHub 侧注册损坏（name 退化为路径、启动 0 jobs 失败），
改名/加守卫均无效。终局：删除独立 notify 工作流+notify.cjs+其测试；
main/部署通知由 deploy.yml 内联 notify job 广播（push main 写权限，已实证）；
分支失败由 GitHub 原生 ci_activity 只邮件触发者（mazhiyuan），成功看 PR checks。
彻底消除给 Owner 的「运行失败」邮件源。

## 9. CI/CD 治理改造：暂停流水线 + 15 分钟服务器同步 + main 开放（2026-12-29）

Owner 要求：暂停所有流水线、全员直推 main、每 15 分钟自动同步服务器；先解决同步器与
Next 构建兼容/资源限制、验证部署回滚后再暂停；移除服务器微信 Bot（OpenClaw）只留 NJURedCross 依赖。
- 同步器重做：scripts/main_sync.py 全量解包→ops/server/sync-build.py（镜像 package-release：
  原生+样式 bundle+游戏挂载+Next standalone blob，commit=GitHub SHA）→接收器；--no-quality-gate；
  timer 10→15 分钟；service NODE_OPTIONS=--max-old-space-size=1280 + idle 调度（2GiB）。
- GitHub：ci.yml(373921830)/deploy.yml(462724915) disabled_manually；ruleset main-contributor-reviews
  (24781520) disabled（开放直推）；main-protection(24697205) 保留禁强推/删除；全员 write。
- #166（双重部署 gating）被新模型取代，评论+关闭。
- 服务器勘察：OpenClaw 已无残留；swap /swapfile-wxbot 4G；node v22.23.4；ssh prod ForceCommand 现为
  只读诊断（njuredcross-readonly-diagnostics.sh），远程 ssh 部署通道不可用→服务器本地同步直喂接收器；
  云助手可行配方＝Monaco fill + checkbox force click + 结果页 Monaco Ctrl+End/PageUp 读。
- 文档：AGENTS/OPERATIONS/MAIN_SYNC_AUTOMATION 改新模型（f89bd0c6）。
- 待代理安装同步器并验证部署 f89bd0c6 + backup 回滚证据后闭环。
