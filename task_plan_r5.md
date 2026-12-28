# Task Plan: 第五轮设计反馈（四广场参与流程条统一升级 + materials 补缺）

## Goal
按 Owner 第五轮 4 截图红框反馈，在 `feat/frontend-modernization`（worktree NJURedCross-modernization）把四个广场底部「参与流程」条统一为同一个升级后的共享组件，并给缺失的 materials 广场补上。门禁+浏览器实证后提交推送，刷新 3100 本地体验入口。生产切换仍 Owner gated，不动 nginx 映射表。

## Owner 原话
「不同广场这里的相当于活动参与流程应该统一一下风格和组件（目前组件设计其实也不好看，需要升级优化一下）（甚至有一个广场还缺失了）」
- 截图：/outreach（3 步 service-flow）、/events（4 步 events-guide）、/community（旧 guide+黄框）、/materials（空白缺条）。
- 注意：Owner 截图为 **stale 旧构建**（左贴备案/旧 guide+黄框/旧卡片）；curl 证实线上 served 已是第四轮新构建（含 `pfoot__icp-ico`）。需提醒 Owner 硬刷新（Cmd+Shift+R）。

## 取证结论
- 三套各异 chrome：outreach `.service-flow`（图标徽章+编号进标题）、events `.events-guide`（aside+ol）、community `.community-guide`（timeline+黄框，仅 legacy 分支）；materials 无条。
- house style：纯 CSS+WAAPI，CSP style-src 'self' 禁内联 style → 列数用 `data-steps` 属性选择器，不用 `style={{'--x'}}`。
- community 走 legacy 分支（capabilities 404 静默回退，已知环境项）；不伪造 happy path。guide 提升 plaza 级后两分支都显示。
- 测试边界：`tests/ui-dual-viewport-audit.test.mjs` 只读 native warmth-legacy.js/plaza-layout.js 源码，web heading 结构改动安全；无 web 测试断言旧 flow markup。

## Phases
- [x] P1 新建共享组件 `web/components/portal/plaza-flow.tsx`（PlazaFlow：label/lead/steps/support；编号纸封节点+虚线轨；ol/li 语义）
- [x] P2 plaza.css 追加 `.plaza-flow*` 块：纸纹渐变带、桌面横排（data-steps 2/3/4 列）、≤900 垂直时间线、support 左 accent 边
- [x] P3 events-guide.tsx 重写为 PlazaFlow（四步文案逐字保留）
- [x] P4 outreach-flow.tsx 重写为 PlazaFlow（丢弃编号进标题+图标 quirk；三步文案保留）
- [x] P5 materials-view.tsx 补 FLOW_STEPS 四步 + PlazaFlow（选择物资/提交申请/审核登记/归还核销）
- [x] P6 community-view.tsx guide 提升 plaza 级（`{!loading ? <PlazaFlow/> : null}`，双分支）；legacy-view.tsx 删除 LegacySections
- [x] P7 删三处死 CSS：outreach.css `.service-flow*`、events.css `.events-guide*`、community.css `.community-guide__lead/step-title/step-desc/support`
- [x] P8 修复 ≤900 垂直 specificity：`.plaza-flow[data-steps] .plaza-flow__steps`（否则被桌面 `[data-steps='3']` 压住，outreach/community 三步不转垂直）
- [x] P9 门禁 check:web 全绿 + root verify 3863 pass/0 fail/2 skipped（node22）
- [x] P10 探针 PROBE CLEAN：四广场×1512/1280/760/375 列数 3/4/3/4→垂直、无 h-overflow/标题节点重叠、末轨隐藏、community lead+support；404 仅已知志愿者照+capabilities，_rsc 为良性预取取消
- [x] P11 重组 standalone + 重启 3105（BUILD_ID 47e53c2d001b70d94e8b0697）+ 3100 四广场 200
- [x] P12 目视截图验收：events/community/materials 横排带、community-375 垂直时间线、full-community 整页协调
- [x] P13 逐文件 commit + push 迁移分支（d16f7c56 feat + 7741c281 docs，推 a514ba34..7741c281）；更新 task_plan/记忆/spec（spec 已记第五轮刻意分歧）

## Decisions
- 仅 chrome 共享，文案各广场自有（outreach 标签「流程」、events/materials「参与流程」、community「怎样开始参与」+lead+support）。
- 编号纸封节点替代图标徽章/编号进标题；虚线轨桥接列 gap（margin-right:-26px），末节点轨隐藏。
- community guide 提升 plaza 级，birthday 与 legacy 都显示（结构上 `{!loading ? …}` 保证）。
- 不新增 raster 资产；纯 CSS 纸纹带。

## Errors
- 首版 ≤900 垂直规则用 `.plaza-flow__steps`（specificity 0,1,0）被桌面 `.plaza-flow[data-steps='3'] .plaza-flow__steps`（0,2,0）压住 → outreach/community 三步在 760/375 仍横排。修复：垂直规则改 `.plaza-flow[data-steps] .plaza-flow__steps` 同 specificity 且文件序在后。
- 探针误报：console「Failed to load resource: 404」无 URL 无法被 KNOWN_ENV 过滤；_rsc 预取 ERR_ABORTED 被当 reqfail。修正探针：resource 404 经 response 监听按 URL 过滤（均为已知志愿者照+capabilities），_rsc/ERR_ABORTED 视为良性预取取消（redirect 链终态 200 已 curl 证实）。

## Status
**完成** — 代码+门禁+实证全绿，BUILD_ID 47e53c2d001b70d94e8b0697；d16f7c56（feat）+7741c281（docs）已推 feat/frontend-modernization。feature 分支推送不触发 CI/部署（CI 仅 main/PR），生产切换仍 Owner gated、nginx 映射表保持空。3100 本地入口已刷新供 Owner 体验（提醒硬刷新 Cmd+Shift+R，其截图为 stale 旧构建）。