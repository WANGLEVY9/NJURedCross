# 管理端活动工作台规格（/console/events · /console/workflow）

> **状态：十节全部填写完成，契约已冻结。** 实现 Agent 据此施工，不得自行改契约；
> 需要改动时先回报主代理。文中所有 `file:line` 均已实读核对，与 brief 不一致处在 §1.4 列出。
> 权威上游：`web/NOTES.md`（§2 CSP / §3 冻结契约 / §4 语义单源 / §5 遥测 / §11 已裁定）与
> `web/CONSOLE_FOUNDATION_SPEC.md`（§0 所有权 / §2 守卫 / §3 壳层 / §12 遥测 / §13 工作流安全）。
> 本文件只描述 activity 域的**活动工作台**；已迁移的 calendar / volunteers 不重复规格化。
>
> 所有 `file:line` 均在 `feat/frontend-modernization` 工作树中逐条读证。行号与 brief 口述不一致处
> 以本文件为准，并在 §1.4 列出更正。

---

## 1. 范围与活代码判定

### 1.1 覆盖的路由与守卫

| 路径 | 原生 handler | 原生 guard | React `ConsoleGate guard` | 状态 |
| --- | --- | --- | --- | --- |
| `/console/events` | `console/pages/activity-management-entry.js` | `requireConsoleSession` | `'session'` | **本规格** |
| `/console/workflow` | `console/pages/activity-management-entry.js` | `requireConsoleSession` | `'session'` | **本规格**（同一实现的别名路由） |
| `/console/events?statistics=1` | `console/pages/activity-statistics.js` | 同上（同一 handler 内分派） | `'session'` | **本规格**（同页子视图，见 §2.4） |
| `/console/calendar` | `activity-calendar.js` | `requireConsoleSession` | `'session'` | 已迁移，不重复规格化 |
| `/console/volunteers` | `volunteers.js` | `requireConsoleScope('events')` | `{ scope: 'events' }` | 已迁移，不重复规格化 |

证据（逐行读证）：

- `public/app/main.js:195` → `/console/workflow`，`guard: requireConsoleSession`
- `public/app/main.js:197` → `/console/events`，`guard: requireConsoleSession`
- `public/app/main.js:196` → `/console/calendar`，`guard: requireConsoleSession`
- `public/app/main.js:198` → `/console/volunteers`，`guard: requireConsoleScope('events')`
- `public/app/main.js:202` → `/console/data`，`guard: requireConsoleScope('data')`

**不要给工作台加 scope 门。** rail 上 `/console/events` 标了 `scope:'events'` + `sharedEntry`
（`public/app/console/navigation.js` 的 `CONSOLE_SECTIONS`，经
`@njuredcross/shared/console-sections` 转发），那只决定**入口可见性**；页面放行只看 session。
与 `CONSOLE_FOUNDATION_SPEC.md` §2 的三个坑一致。

### 1.2 分派链（唯一活实现）

```
main.js:195/197
  └─ console/pages/activity-management-entry.js:3-6   (7 行)
       └─ REGISTRATION_ENTRY_FLAGS.unifiedWorkspace   (shared/registration-capabilities.js:2 = Object.freeze({unifiedWorkspace:true}))
            ├─ true  → console/pages/activity-workspace-page.js   (683 行)  ← 唯一活实现
            └─ false → console/pages/activity-center.js           (1115 行) ← 死分支
```

`activity-management-entry.js:4` 是三元分派，`:7` 才 import flag（ESM hoisting，合法）。
`activity-workspace-page.js:60` 另有一条**页内**分派：`?statistics=1` → `activityStatisticsPage(context)`。

### 1.3 死分支警告（不要浪费一个 wave）

- **`public/app/console/pages/activity-center.js`（1115 行）不可达，不迁。**
  唯一入口是 `activity-management-entry.js:4` 的 `false` 分支，而 flag 被 `Object.freeze` 成 `true`
  （`shared/registration-capabilities.js:2`）。`CONSOLE_FOUNDATION_SPEC.md` §11.3 已裁定。
- **连带死代码（2026-12-12 补取证，可达性链走完两层）**：`activity-create-wizard.js`、
  `activity-create-steps.js` **同样不迁**。前者 import `activity-management.js` 的 `publicationPanel`，
  看起来是活的；但它的**唯一** importer 是 `activity-center.js:17`，而 activity-center 本身不可达
  ⇒ 整条链死。**只查一层 importer 会误判它们为活代码**（主代理曾据此误纠研究结论，已更正）。
  对照：`activity-information-preview.js` 是**活的**，被 running/approval/registration/draft/
  final-hours/workspace-page 六处 import，列入参照是对的。
- **`public/app/console/pages/events.js`（1073 行）、`materials.js`（966 行）、`workflow.js`（25 行）同样不迁**
  （`CONSOLE_FOUNDATION_SPEC.md` §11.3）。`shell.js:51` 的预热指向 `materials.js` 死代码，
  React 侧预热表在 `web/components/console/routes.ts:38-47`，**不要照抄原生那一行**。
- **`legacy-activity-workspace.js`（488 行）需要主代理裁定 —— 见 §1.5 的取证更正。**
  它**不是** entry 分派的死分支，而是活工作台 `else` 兜底分支里 `import()` 的**子工作区**。
  本规格按 brief 的指示**不规格化它的整体移植**，但必须让实现者知道它当前仍在服务真实流量，
  否则「统一工作台已覆盖全部阶段」的假设会在排班/献血车/历史活动上直接落空。

### 1.4 行号更正（brief 口述与实测不一致，以本文件为准）

| 事项 | brief 口述 | 实测 |
| --- | --- | --- |
| `/console/events` 路由行 | `main.js:196` | **`main.js:197`** |
| `/console/workflow` 路由行 | `main.js:198` | **`main.js:195`** |
| `/console/volunteers` 路由行 | `main.js:199` | **`main.js:198`** |
| `/console/data` 路由行 | `main.js:203` | **`main.js:202`** |
| `NAV_MODULES` 范围 | `shell.js:44-73` | **`shell.js:47-58`**（`NAV_PREFETCH` 在 `:35-44`，`VIEW_ROUTES` 在 `:60-68`） |

守卫、分派目标、flag 值三项结论与 brief 完全一致，只有行号偏移。

### 1.5 `legacy-activity-workspace.js` 的可达性取证（**需主代理裁定**）

`activity-workspace-page.js:442-455` 是 `renderDetail()` 的最后一个 `else`：

- `:445` `void Promise.all([request(base), import('./legacy-activity-workspace.js')])`
- `:452` `editor = legacyActivityWorkspace({ weekOptions, onWeekChange, event, events, data, actionsNode, onChanged })`

进入该分支的条件是前面所有 `else if` 都不成立，即：

1. `scheduledSession(row.event)` 为真（排班专项 / 常态值班场次）——`:363`、`:392`、`:422` 三个分支都显式排除它；
2. 或 `config(row.event).workspaceSubmission` 不为真（历史活动，未走新版投稿）；
3. 且不是 `province-service` / `component-donation` 登记总表（`:319`）、不是草稿（`:322`）、不是 readOnly（`:304`）。

同时 `:50-56` 的 `warmLegacyWorkspace()` 在 `requestIdleCallback` 里预热同一个模块，
`:577` 每轮 `runLoad` 结束都会调它。**一个真正死掉的模块不会被首屏空闲预热。**

> **主代理裁定（2026-12-11）：选 (a)，一并移植 `legacyActivityWorkspace` 的语义。**
> 理由：`:50-56` 的空闲预热 + `:577` 每轮 `runLoad` 后都调它 ⇒ 这是活代码，不是死分支；
> 它覆盖排班专项、献血车与全部非 `workspaceSubmission` 历史活动。一旦 `/console/events`
> 进入 nginx 迁移清单，这些活动就没有原生文档可回退，(b) 会把它们困死在只读壳里。
> 据此 §7.3 的三个条件候选**已批准并落地**（见 §7.3），§3.5 的 `activity-service.js`
> 与 `hours-workspace.js` 也一并迁移。实现者仍**不得**把 `activity-center.js` 当成替代。
> 落地归属：分支 7 → 切片 D，分支 1 → 切片 E（§6.4）。

### 1.6 已迁移、本规格只复用不重写的资产

`web/app/(console)/console/` 下已有 `page.tsx` 的路由：`calendar`、`volunteers`、`overview`、
`admin`、`audit`、`feedback`、`gallery`、`messages`（另有 `reimbursements`、`settings` 目录）。
可复用件在 `web/components/console/_activity/`（**实测 8 文件**，本规格早先写的 9 文件含一个不存在的
`lib/table-state.ts`；URL 表格状态实际住在 **`web/lib/table-state.ts`**，跨域共享，任何切片只读）：

| 文件 | 行数 | 本工作台如何用 |
| --- | --- | --- |
| `activity-api.ts` | 155 | 只复用 `ApiError` 判定范式与 `request` 用法；**日历/志愿时长端点不属于工作台**，新端点写进新文件（§6） |
| `activity-bits.tsx` | 59 | `ActivityRegion`（`.wsregion` 无框分区）、`DefinitionList`（`.dl`，空对丢弃）直接复用 |
| `activity-calendar-board.tsx` | ~430 | 不复用（日历专属）；只借鉴其 `useAsyncRegion` + 增量行写法 |
| `calendar-card.tsx` | ~90 | 不复用 |
| `calendar-packing.ts` | 61 | 不复用（1px 行网格专属） |
| `charts.tsx` | ~200 | `?statistics=1` 若需要图形可复用；首版统计是 `<details>` 列表，不引入 |
| `hours-preview.tsx` | 83 | **范式复用**：只读预览抽屉 + `ErrorState` + retry，正是 §5 要替换的弱错误态样板 |
| `web/lib/table-state.ts` | 65 | **直接复用**：`tableStateOptions({prefix,sortKeys,…})`（`:26`）把网格 query/sort 写回 URL（`history.replaceState`，不触发 Next 导航）。import 路径 `@/lib/table-state` |
| `volunteers-board.tsx` | ~520 | 不复用（服务记录链专属） |

## 2. 信息架构与 URL 可寻址性

### 2.1 页面骨架（`activity-workspace-page.js:657-682`）

```
pageHead  title「活动管理」                                     :678
  actions（按顺序，recycling 时只剩第一个 + 刷新）
    ├─ 「回收站」/「返回历史活动」  href = ?history=trash | ?history=1   :678
    ├─ 「权限配置」   仅 role==='super_admin'                    :670-672
    ├─ 「分类统计」   href = ?statistics=1，默认 hidden，能力门控  :673-677
    ├─ 「新建活动」   primary，初始 disabled，能力就绪后启用       :668-671
    └─ 「刷新」      先 leave() 守卫，再 load({fresh:true})       :678
message 区域（notice 列表，草稿服务/名单降级提示）                 :566-569
workspace = directory + directoryResizer + pane                  :665
```

- **directory**（`aside.activity-v2-directory`，`aria-label="活动筛选与目录"`，`id="activity-directory"`，`:660-664`）
  - head：`h2`「活动列表」/「活动回收站」+ `count`（`aria-live="polite"`，文案 `${total} 项`）+「清除筛选」（默认 hidden，`:234` 决定显隐）
  - filterSection（`aria-label="活动筛选"`，`:657-659`）：搜索框「搜索活动」（150ms debounce，`:95`）、
    阶段 `segmented`（`role="radiogroup"`，`aria-label="活动阶段筛选"`，recycling 时**不渲染**）、地区 select、类别 select
  - results：按类别分组的 `section.activity-v2-group`（`aria-labelledby` 指向 `h3`）+ `ul[role=list]`
- **directoryResizer**（`button[role=separator]`，`aria-orientation="vertical"`，
  `aria-valuemin=300`、`aria-valuemax=460`、`aria-valuenow`、`aria-controls="activity-directory"`，`:663`）
  常量来自 `public/app/console/activity-directory-width.js:4-5`（MIN 300 / MAX 460 / STEP 20，`:6`）。
- **pane**（`section.activity-v2-detail`，`aria-label="活动操作工作区"`，`:64`）
  - heading（`:242`）：折叠 toggle（`›`/`‹`，`aria-expanded`，`aria-label` 展开/收起活动列表）、
    「返回活动列表」ghost（仅移动视图有意义）、`h2` = `activityRegionTitle(row.name,row)`、
    `ol[aria-label="活动阶段"]` 六个 `li`（`WORKSPACE_STAGES`），当前阶段 `is-current` + `aria-current="step"`
  - heading 右侧可追加「恢复活动」（`:257`）或「移入回收站」（`:287`）
  - 之后是**八个互斥分支**之一（§2.3）

### 2.2 目录分组与卡片

`renderList()`（`:163-235`）：

1. 过滤：`history==='1'` 只留 `stage==='已结束'`；名称子串匹配搜索；`matchesStage`；地区；类别。
2. 分组容器初始为 `[...workspaceCategories(''),'未分类']`（`:166`），即 7 个组织类别 + 未分类。
3. 三条特殊归组规则（`:187-216`）：
   - `config.source.kind==='generated_blood'` → 收集到 `blood[]`，合成**一张**「献血车专项」卡，
     标题固定「市血液献血车」，副标 `${blood.length} 周排班`，另带两个快捷按钮
     「历史签到」/「历史时长」→ `?history=1&scheduleTask=checkins|hours&rosterView=list&event=<历史周代表>`（`:206-215`）
   - `scheduledSession(row.event)` 为真 → 按 `config.special.rootId` 归组，合成**一张**「排班专项」卡，
     副标 `${weeks} 周排班`
   - 其余 → 按 `row.category||'未分类'` 普通卡
4. 周代表选择：`group.find(id===selected) || weekRowContainingDate(group, shanghaiToday()) || group[0]`（`:198`、`:203`）。
   `shanghaiToday()` = `new Date(Date.now()+8*3600000).toISOString().slice(0,10)`（`:33`）。
5. 卡片：`button.activity-v2-card`，`aria-pressed` = 是否选中，`data-record`（普通卡）/`data-region`/`data-category`/`data-sessions`；
   头部 `strong[title=name]` + `chevronRight`；事实行 = 阶段 badge（`data-stage`）+ `activityRegionTag(row)` + 场次数/周数；日期行。
   **满员特例**：`row.stage==='报名中' && occupancy.get(row.id)` → badge 文案「报名已满」（`:176`）。
6. 空态（`:233`）：标题「没有符合条件的活动」，描述三选一（recycling / `stageValue==='active'` / 其他）。
7. 焦点保全（`:229-232`）：重渲染前记录 `document.activeElement` 在按钮序列中的下标，重渲染后按同下标 `focus({preventScroll:true})`。
   **React 必须用 keyed 行 + 稳定 id 达成同一效果，不得整表重挂。**

### 2.3 详情面板的八个互斥分支（判定顺序即优先级）

| # | 条件（`renderDetail()`） | 编辑器 | 骨架文案 |
| --- | --- | --- | --- |
| 0a | `row.event.configurationError` | 只有 warning notice，**直接 return** | —（`:243-246`） |
| 0b | `row.event.relationshipError` | warning notice + `relationshipIssueCodes`，**直接 return** | —（`:247-250`） |
| 0c | `row.event.readOnly` | 禁用工具条 + neutral notice + 只读信息表（`GET …/information`） | 「正在加载活动信息…」（`:304-318`） |
| 1 | `config.special.type ∈ {province-service, component-donation}` | `specialRegistryWorkspace`（登记总表） | 「正在加载登记总表…」（`:319-321`） |
| 2 | `row.draft` | `activityDraftWorkspace` | 无骨架，直接挂（`:322-347`） |
| 3 | `stage ∈ {待审批, 草稿}` 且 `config.workspaceSubmission` | `activityApprovalWorkspace` | 「正在加载活动信息…」（`:349-362`） |
| 4 | `stage==='报名中'` 且 `config.approval.mode==='workspace-regional'` 且 `!scheduledSession` | `activityRegistrationWorkspace` | 「正在加载报名名单…」（`:363-391`） |
| 5 | `stage==='进行中'` 且 `config.workspaceSubmission` 且 `!scheduledSession` | `activityRunningWorkspace` | 「正在加载参与名单…」（`:392-421`） |
| 6 | `stage ∈ {时长审核, 已结束}` 且 `config.workspaceSubmission` 且 `!scheduledSession` | `activityFinalHoursWorkspace` | 「正在加载分工时长表…」（`:422-441`） |
| 7 | 以上皆不成立（排班 / 献血车 / 非 workspaceSubmission 历史活动） | `legacyActivityWorkspace`（**§1.5 已裁定 (a) 一并移植 → 切片 D**） | 「正在加载历史活动工作区…」（`:442-455`） |

另有两条**前置**插入（在分支之前）：

- 恢复入口（`:251-277`）：`!readOnly && ((recycling && removal.action==='recycle') || (history==='1' && removal.action==='end'))`
  → `GET …/workspace-restoration`，`result.canRestore` 为真才追加「恢复活动」按钮。
- 回收站提示（`:278-281`）：`recycling` → info notice「活动已移入回收站，报名、签到和时长记录仍保留。」后 **return**（不挂编辑器）。
- 移入回收站（`:282-303`）：`row.event && stage==='已结束' && !readOnly` → `GET …/workspace-removal`，`result.canRecycle` 为真才追加按钮。

`recycling`（`?history=trash`）时目录只留 `状态==='已删除' && !readOnly`（`:134`），
`records()` 直接返回 `projectRows`（草稿不进回收站，`:160`），且 `stage` 一律覆写为 `'已删除'`（`:141`）。

### 2.4 `?statistics=1` 子视图

`activity-workspace-page.js:60` 在**任何目录逻辑之前**分派到 `activityStatisticsPage(context)`
（`activity-statistics.js:9-38`，39 行）。它是**独立页面形状**：自己的 `pageHead`（title/crumb「分类统计」）、
「返回活动管理」按钮（`href=context.path`，即丢掉全部 query）、`aria-live="polite"` 内容区。

- 首屏：`GET /api/volunteer/workflow/activity-statistics` → `result.{criterion,groups,totals}`；
  渲染 info notice（`criterion` + 固定口径说明）、总计行、每个 group 一个 `<details>`，
  `summary` = `${group.name} · 实际举办活动数 N · 报名人数 N · 实际参与人次 N`（`:6`、`:29-32`）。
- 点击 group 内 item → `load(item.name)` → `GET …?tag=<name>` → 在**已有内容下方追加**明细块
  （`[data-statistics-detail]`，先移除旧块，`:16-17`），每行是一个 `href=?event=<id>` 的 ghost 按钮 + 日期/指标 caption。
- 序列守卫：`sequence`（`:13`、`:21`、`:34`），dispose 时 `sequence++`。
- **入口默认隐藏**：`statisticsLink.hidden=true`（`:674`），只有
  `GET /api/volunteer/workflow/management-tools` 返回 `capabilities.activityStatistics===true` 才显示（`:675-677`），
  且 `recycling` 时根本不读（`:675`）。失败静默 `.catch(()=>{})`。
- **合成后端不具备该能力**（§3.4 取证）：3121 的 `management-tools` 不返回 `activityStatistics`，
  `activity-statistics` 直接 404。只读验收必须把这一支当作「入口隐藏 + 深链降级」断言，不能当作可用功能。

### 2.5 URL 契约（原生现状）

| query | 取值 | 语义 | 证据 |
| --- | --- | --- | --- |
| `statistics` | `'1'` | 切到分类统计子视图 | `:60` |
| `history` | `'1'` / `'trash'` / 其他 | 历史活动 / 回收站 / 活跃目录 | `:61`、`:103`、`:164`、`:252` |
| `draft` | 草稿 id | 选中草稿；与 `event` 互斥（`patchQuery` 会把另一个置 null） | `:62`、`:239` |
| `event` | 活动 `_id`（可以是**场次** id） | 选中活动；`resolveSelection` 会把场次 id 归一到项目代表 id | `:62`、`:602-603` |
| `tab` | 任意 | **只在「返回活动列表」时被清空**，本页不读 | `:90` |
| `scheduleTask` | `checkins` / `hours` | 由分支 7 的子工作区读取 | `legacy-activity-workspace.js:53,58` |
| `rosterView` | `board` / `list` | 献血车名单视图；非 `board` 一律 `list` | `legacy-activity-workspace.js:39,185` |

**原生没有 `?view=`。** 不要引入它与 `history` 竞争；`VIEW_ROUTES`（`shell.js:60-68`）里的
`activities`/`events` 是壳层别名映射，不是本页 query。

写入方式：`patchQuery`（`core/router.js`）= `history.replaceState`，**不产生历史条目**；
只有 `openActivity`（移动端，`:82`）与 `returnToDirectory`（`:89-90`）走 `navigate`/`history.back()`。

### 2.6 React 侧必须新增的 URL 可寻址筛选（Owner 要求）

原生四个筛选**只存在内存**：`search.control.value` / `stageValue` / `region.control.value` / `category.control.value`，
跨列表/详情往返靠模块级 `directoryStates: Map`（`:35`、`:67-73`）按
`username:path:history` 键保存，且**只在移动端、且未选中活动时**写入（`:70`）。
刷新页面即丢失，分享链接无法复现视图。**这是必须修的缺陷，不是可选项。**

冻结参数名（新增，全部 `replaceState`，复用 `lib/table-state.ts` 的写法）：

| 参数 | 值域 | 缺省 | 非法值回落 |
| --- | --- | --- | --- |
| `q` | 任意字符串（名称子串） | 空 | 原样保留（子串匹配无非法值） |
| `stage` | `active` / `ongoing` / `WORKSPACE_STAGES` 六项 / `all` | `history==='1'` → `已结束`；否则 `active` | **回落到该缺省**（与 `setStage` `:108-112` 同语义） |
| `region` | `''` / `nanjing` / `suzhou` | `''` | `''`（全部） |
| `category` | `''` / `workspaceCategories(region)` 中的值 | `''` | `''`；且**地区变更时若旧类别不在新集合内必须清空**（`syncCategories` `:128`） |

- `stage` 的合法集合由 `activeStageFilters`（`:96-102`）定义：`active`、`ongoing`、
  `WORKSPACE_STAGES` 去掉 `已结束`/`进行中` 后的四项（`草稿`/`待审批`/`报名中`/`时长审核`）、`已结束`、`all`。
  **`''` 归一为 `all`**（`:110`），但 URL 上应写 `all` 而不是删参数，避免与缺省混淆。
- 「清除筛选」按钮把四个参数一并删除、`stage` 回到缺省、焦点回到搜索框（`:646-655`）。
  显隐条件：四个筛选都为缺省时 hidden（`:234`）。
- **未知 `event`/`draft` id**：`resolveSelection()`（`:584-606`）先尝试按 id 或场次 id 命中；
  命中不到则桌面端回落到 `available[0]?.id`、移动端回落到 `''`（`:604`）。
  React 必须同样**静默回落，不报错、不 404**，并把 URL 上的无效 id 替换成实际选中项（`patchQuery` 语义）。
- **未知 `history` 值**（如 `?history=banana`）：既不等于 `'1'` 也不等于 `'trash'`，一律按活跃目录处理。
- **未知 `statistics` 值**：只有 `'1'` 生效，其余忽略。
- **`?draft=` 与 `?event=` 同时出现**：原生 `:62` 是 `draft || event`，草稿优先；
  `renderDetail` 的 `patchQuery`（`:239`）会按实际行类型把另一个置 null。React 保持同一优先级。

### 2.7 响应式与布局

- 断点 **960px**（`:66` `matchMedia('(max-width:960px)')`、`:666` `'(min-width:961px)'`），
  与壳层 `MOBILE_QUERY`（`CONSOLE_FOUNDATION_SPEC` §9）一致，**不要自造第三个断点**。
- `node.dataset.mobileView = selected ? 'detail' : 'list'`（`:74`）——窄屏是**列表/详情二选一**，不是并排。
- 窄屏点卡片 = **导航**（`navigate(buildPath(...))` + `state:{activityDirectory:true}`，`:80-83`），
  返回时若 `context.state?.activityDirectory` 则 `history.back()`（`:89`），否则 `replace` 清掉 `draft/event/tab`。
- 宽屏且未选中时自动选第一条（`:76`、`:588`），并在无显式 `event`/`draft` 时把排班/献血车定位到**本周**（`:590-598`）。
- 目录宽度可拖拽/键盘调整，持久化在 `prefs`（localStorage）键 `activityDirectoryWidth`
  （`activity-directory-width.js:3,17`），双击复位到 MIN（`:77`）。
- **`useMediaQuery` SSR 返回 false**（`CONSOLE_FOUNDATION_SPEC` §9），所以首屏 DOM 不能由 JS 分支决定；
  列表/详情切换的纯视觉差异用 CSS media query，`data-mobile-view` 只作为增强。

## 3. 数据契约

全部端点都在 `/api/volunteer/workflow` 前缀下（原生 `request` = `public/app/core/api.js`，
React = `web/lib/api.ts` 的 `request<T>()` / `requestBlob()`）。
**服务端权威路由表**：`lib/events/workflow-api.js`（810 行）、`lib/events/workspace-draft-api.js`（62 行）、
`lib/events/management-api.js`（131 行）。下面每条都给出服务端行号。

约定：`{id}` = `encodeURIComponent(活动 _id)`；`{draftId}` = 草稿 id（服务端限定 `[a-zA-Z0-9_-]{1,100}`）；
`base` = `/api/volunteer/workflow/events/{id}`；`root` = `/api/volunteer/workflow/workspace-drafts`。
**所有写请求都经 CSRF + trusted-origin 校验**（`workflow-api.js:135-151`），`lib/api.ts` 已处理，页面不要自己加头。

### 3.1 目录与能力（首屏）

| # | 方法 路径 | 请求 | 响应 | 服务端 | 调用方 |
| --- | --- | --- | --- | --- | --- |
| D1 | `GET /api/volunteer/workflow/catalog` | `fresh?:boolean`（绕过读缓存） | `{ok:true, lazyDetails:true, canManageActivities?:boolean, events:CatalogEvent[]}` | `workflow-api.js:113-128`（有 authority）/ `:344`（无 authority）→ `lib/events/workflow.js:391-400` | `activity-workspace-page.js:543`、`:618` |
| D2 | `GET {root}` | `fresh?` | `{ok:true, drafts:Draft[], capabilities:{canSubmit:boolean}}` | `workspace-draft-api.js:45` | `:544` |
| D3 | `GET {root}/capabilities` | `fresh?` | `{ok:true, capabilities:{enabled:boolean, canCreate:boolean, creationScopes?:Scope[], rosterAvailable:boolean, canSubmit:boolean}}` | `workspace-draft-api.js:17-24`；未开放时 `workflow-api.js:88-90` 返回 `{enabled:false,rosterAvailable:false,canSubmit:false}` | `:544` |
| D4 | `GET /api/volunteer/workflow/management-tools` | — | `{ok:true, capabilities:{enableRegistry:boolean, bloodSchedule:boolean, activityStatistics?:true}}` | `workflow-api.js:79-85` | `:675` |
| D5 | `GET {root}/responsible-options?region=&category=` | query | `{ok:true, options:{id,name,…}[]}`；名单未接入 → **503** | `workspace-draft-api.js:39-43` | `:325`、`:358`、`:380`、`:411` |
| D6 | `GET {root}/responsible-profile?region=&category=&accountId=` | query | `{ok:true, profile}`；不在有效名单 → **403**；档案未接入 → **503** | `workspace-draft-api.js:27-33` | `:326`、`:359`、`:380`、`:411` |
| D7 | `GET {root}/project-people-options?region=&category=` | query | `{ok:true, options}`；未接入 → **503** | `workspace-draft-api.js:34-38` | `:30`（`loadProjectPeopleOptions`） |
| D8 | `GET {root}/role-settings` | `fresh:true` | `{ok:true, result:{version, accounts[], assignments[], …}}` | `workspace-draft-api.js:12-14` | `activity-role-settings.js:19` |
| D9 | `PUT {root}/role-settings` | `{version, assignments}` | `{ok:true, result}` | `workspace-draft-api.js:15` | `activity-role-settings.js:139` |

`CatalogEvent` 的中文键（实测 3121 返回，`/tmp/spec-catalog.json`）：
`_id, 活动ID, 活动名称, 活动类别, 组织类别, 活动地区, 负责人账号ID, 申请版本, 状态, 报名日期, 报名时段,
地点, 容量, 服务时长, 培训时长, 交通时长, 工作内容, 通知草稿, 岗位, hoursSubmission, 报名页配置,
approvalAccess, hoursAccess, groupId`；权威投影另有 `readOnly`、`configurationError`、
`relationshipError`、`relationshipIssueCodes`、`sourceSuperseded`（`workflow.js:397-400`、
`workflow-api.js:126-128`）。**`报名页配置` 是 JSON 字符串**，解析失败一律当 `{}`（`:31`）。

`Scope`（`creationScopes` 元素）形状：`{region:'nanjing'|'suzhou', category:string}`
（消费点 `:626-627`：地区选项按 `scope.region` 禁用，类别选项按 `region+category` 双匹配过滤）。

两条**服务端推导规则**，前端不得自行改写：

- `capabilities.canCreate = ctx.workspaceAuthority ? Boolean(creationScopes?.length) : true`（`workspace-draft-api.js:23`）。
- `capabilities.canSubmit = rosterAvailable && typeof ctx.getWorkspaceSubmissions === 'function'`（同行）；
  `rosterAvailable` 只有在名单服务返回 `complete === true` 时才为真，**抛错一律吞成 `false`**（`:19-22`）。
  所以「名单服务超时」与「名单未配置」在能力面上不可区分 —— 前端只能照实呈现 `rosterAvailable:false`，
  不要猜测原因文案。
- **生产 catalog 会把不可管理的活动降级成只读投影**：`workflow-api.js:121-127` 先筛出
  `projectEventsFrom(groups,row).every(target=>authority.access(target).manage)` 的行，
  命中的补 `groupId` + `readOnly:false`，未命中的走 `activityInformationView(row)`。
  因此 `readOnly` 为真的行**可能缺少写操作所需的字段**，详情分支必须先判 `readOnly`（§2.3 分支 0c）。

**能力合成规则（`:562-572`，必须逐字复刻）**：

```
canSubmit   = draftPayload?.capabilities?.canSubmit === true || capabilities?.canSubmit === true
creationScopes = Array.isArray(capabilities?.creationScopes) ? capabilities.creationScopes : null
canCreate   = Boolean(draftPayload)
              && capabilities?.enabled !== false
              && (capabilities?.canCreate ?? catalog.canManageActivities !== false)
```

- `canCreate===false` 时「新建活动」disabled，`title` 二选一（`:572`）：
  `capabilities.canCreate===false` → 「当前账号未配置可创建的中心权限」；否则「新版草稿服务暂不可用」。
- `catalog.canManageActivities===false` 时「权限配置」也 disabled（`:570`）。
- 两条降级 notice（`:566-569`）：
  - 草稿读失败 **且** `canManageActivities!==false` → warning「新版草稿服务暂不可用；全部历史活动仍可在当前工作区管理。」
  - 否则 `capabilities.rosterAvailable===false` → warning「新版地区负责人名单尚未配置：可以新建并保存草稿，暂不能提交审批；现有活动仍可正常管理。」

### 3.2 草稿生命周期（分支 2）

| # | 方法 路径 | 请求体（**服务端白名单闭集，多一个键即 400**） | 响应 | 服务端 |
| --- | --- | --- | --- | --- |
| W1 | `POST {root}` | `{requestId, content}` | **201** `{ok:true,result:Draft}` | `workspace-draft-api.js:46` |
| W2 | `GET {root}/{draftId}` | — | `{ok:true,result:Draft}` | `:56` |
| W3 | `PATCH {root}/{draftId}` | `{expectedVersion, content}` | `{ok:true,result:Draft}` | `:57` |
| W4 | `POST {root}/{draftId}/preview` | `{expectedVersion}` | `{ok:true,result:{content, errors:string[], digest}}` | `:58` |
| W5 | `POST {root}/{draftId}/confirm-preview` | `{expectedVersion, digest}` | `{ok:true,result}` | `:59` |
| W6 | `POST {root}/{draftId}/submit` | `{expectedVersion, digest}` | `{ok:true,result}` | `:55` |
| W7 | `POST {root}/{draftId}/reconcile` | `{}`（**必须恰好空对象**，`exact(body,[])`） | `{ok:true,result}` | `:54` |
| W8 | `POST {root}/{draftId}/restore` | `{expectedVersion}` | `{ok:true,result:{restored:boolean,…}}` | `:53` |
| W9 | `POST {root}/{draftId}/copy` | `{requestId, expectedVersion}` | **201** `{ok:true,result:Draft}` | `:52` |
| W10 | `POST {root}/from-event/{id}/copy` | `{requestId, expectedVersion}` | **201** `{ok:true,result:Draft}` | `:26` |
| W11 | `POST {root}/{draftId}/remove` | `{requestId, expectedVersion}` | `{ok:true,result}` | `:51` |

- `content` 的合法键闭集 = `normalizeWorkspaceDraft` 的 `fields` + `positions/responsibleIds/projectOwnerId/reviewerIds/flexibleCapacity/special`
  （`shared/activity-workspace.js:24`、`:45`）。**不要自己拼 content**，一律先过 `normalizeWorkspaceDraft`。
- `Draft` = `{id, version, ownerId, stage, activityId?, submissionStatus?, content, access?:{canEdit,canReconcile,canRestore}}`
  （消费点 `:161`、`:323`、`:334`、`:337`、`:487`、`:493`）。
- 新建时 `category==='排班专项'` 会额外注入
  `{bookingMode:'grouped', special:{v:1,type:'schedule',dates:[],places:[],cutoffMinutes:1440}}`（`:630`）。
- **幂等**：`requestId = crypto.randomUUID()` 只在**首次**生成，失败重试复用同一个（`:263`、`:291`、`:462`、`:493`、`:513`、`:625`）。
  网络不确定（`!error.status || error.status>=500`）时**保留 pending 并把按钮文案改成「核对…结果」**，
  绝不重发新 requestId。这是本域最重要的安全语义，见 §5.3。
- `notify-results` 的 `requestId` 另有**格式约束** `/^[-a-zA-Z0-9]{16,80}$/`（`management-api.js:120`）；
  `crypto.randomUUID()`（36 字符含连字符）满足，**不要换成时间戳或递增序号**。
- `notify-results` 每批 **1–10 条且不得重复**（`:111`，文案「每批请选择1至10条报名记录」）；
  名单状态已变 → **409**「报名状态已变化，请刷新名单」（`:115`）；
  存在未通过邮箱核验的报名 → **409** 且带 `items`（`:119`）；邮箱服务缺失 → **503**（`:116`）。
- `registrations/batch` 要求所有 id **属于同一活动项目**，否则 400「批量操作必须属于同一活动项目」（`:685`）；
  返回的 `results` 是**逐条成败混合**（`:687`），前端必须按条呈现失败原因，不能整批当成功或整批当失败。
- 草稿服务整体未开放 → **503 `{code:'workspace_not_enabled'}`**（`workspace-draft-api.js:9`）。

### 3.3 活动详情与各阶段工作区

| # | 方法 路径 | 请求 | 响应 | 服务端 | 调用方 |
| --- | --- | --- | --- | --- | --- |
| E1 | `GET {base}/detail` | — | `{ok:true, events[], registrations[], participants?, ledger?, displayNames, …}`；服务端为选中活动补 `approvalAccess.canEditInformation` / `canEditReason` | `workflow-api.js:379-390`（补权限 `:384-388`） | `:321`、`:353`、`:365-367`、`:395`、`:444` |
| E2 | `GET {base}/information` | — | `{ok:true, events[]}`（只读投影） | `workflow-api.js:111-120` | `:307` |
| E3 | `GET {base}/workspace-content` | — | `{ok:true, result:{content, version, token, canEdit?, pendingEdit?, lastEdit?}}` | `workflow-api.js:726-730` | `:352`、`:376`、`:410`、`:435`、`:439` |
| E4 | `PATCH {base}/workspace-content` | `{expectedVersion, content, token}` | `{ok:true,result}` | `:734` | `:356`、`:380`、`:411` |
| E5 | `POST {base}/workspace-preview` | `{token}` | `{ok:true,result}` | `:735` | `activity-approval-workspace.js:26` |
| E6 | `POST {base}/workspace-resubmit` | `{token}` | `{ok:true,result}` | `:736` | `activity-approval-workspace.js:27` |
| E7 | `POST {base}/approve` | `{token}` | `{ok:true,result}` | `:762-765` | `activity-approval-workspace.js:38` |
| E8 | `POST {base}/return-approval` | `{reason, token}` | `{ok:true,result}` | `:745-750` | `activity-approval-workspace.js:41` |
| E9 | `POST {base}/publish` | `{}` | `{ok:true,result}` | `:762`、`:776` | `activity-approval-workspace.js:35` |
| E10 | `POST {base}/schedule` | `{publishAt:string\|null}` | `{ok:true,result}` | `:719-725` | `activity-approval-workspace.js:35`、`:44` |
| E11 | `GET {base}/registration-contact` | `fresh:true` | `{ok:true,result:{contact:{qqGroup,invitation,notes}, canEdit:boolean, token}}` | `:364-367` | `activity-contact.js:7` |
| E12 | `PATCH {base}/registration-contact` | `{token, qqGroup, invitation, notes}` | `{ok:true,result}` | `:368` | `activity-contact.js:10` |
| E13 | `GET {base}/admin-information` | `fresh:true` | `{ok:true, values:{name,description,notice?,qqGroup,invitation,notes,serviceHours?,trainingHours?,travelHours?}, token}`（服务端是**展开**返回，`values`/`token` 在顶层） | `:370-377`；**GET 与 PATCH 都要求「启用且已验证的超管」**，否则 403（`:373`） | `activity-admin-information.js:12` |
| E14 | `PATCH {base}/admin-information` | `{token, values}`（`values` 只含实际渲染出的字段） | `{ok:true,result}` | `:376` | `activity-admin-information.js:18` |
| E15 | `GET {base}/workspace-removal` | `fresh:true` | `{ok:true,result:{token,action,canRemove,canRecycle,reason,sourceManaged,purgeCounts:{registrations,checkins,ledger}\|null,…}}` | `:409-412` → `lib/events/workspace-removal.js:84` | `:284`、`:531` |
| E16 | `POST {base}/workspace-removal` | `{token,mode:'delete'\|'end'\|'recycle',requestId,reason}` | `{ok:true,result}` | `:413-417` → `workspace-removal.js:90-105` | `:293`、`:514` |
| E17 | `GET {base}/workspace-restoration` | `fresh:true` | `{ok:true,result:{token,canRestore,phase,reason}}` | `:402-405` → `workspace-removal.js:67` | `:255` |
| E18 | `POST {base}/workspace-restoration` | `{token,requestId}` | `{ok:true,result}` | `:406` | `:265` |
| E19 | `POST {base}/close` | `{scope:'project'\|'event'}`（**闭集，多键 400**） | `{ok:true,result}` | `:762`、`:771-774` | `:388` |
| E20 | `POST {base}/batch-decide` | `{ids:string[], decision:'confirm'\|'reject', reason, token, immediate?:boolean}` | `{ok:true,result:{…,mailPending?,mail?}}`；`immediate` 省略即视为 `true`，只有显式 `false` 才留草稿 | `management-api.js:80-103`（`:87`） | `:387` |
| E21 | `POST {base}/notify-results` | 预览 `{preview:true, ids}`；发送 `{repeat:true, requestId, ids}` | 预览 `{ok:true,items[]}`（元素含 `id/email/reason/information`）；发送 `{ok:true,results:{id,status:'sent'\|'failed'\|'unknown',reason}[]}` | `management-api.js:110-127` | `activity-registration-workspace.js:156`、`:160` |
| E22 | `GET /api/volunteer/workflow/mail-status?ids=<csv>` | 去重后 1–**50** 个 id；空 → 400「缺少活动标识」；>50 → 400「一次查询的场次过多」 | `{ok:true, items:{id,status:'sent'\|'failed'\|'not_sent'\|'unknown',sentAt}[], missing:string[]}` | `workflow-api.js:392-399` → `management-api.js:15-31`（状态归一 `:28`） | `:385` |
| E23 | `POST /api/volunteer/workflow/registrations/{regId}/leave-approve` \| `leave-reject` | `{reason}` | `{ok:true,result}` | `workflow-api.js:762`、`:793` | `:379`、`:402` |
| E24 | `POST /api/volunteer/workflow/registrations/batch` | `{ids(去重后 ≤100), action:'confirm'\|'leave-approve'\|'leave-reject'\|'checkin'\|'checkin-review', reason?}`；请假类 `reason` ≤500 字 | `{ok:true, results:{id,ok:boolean,result?\|message?}[], mailPending?}` —— **逐条部分成功** | `:671-690`（校验 `:673-675`，同项目约束 `:685`，逐条 catch `:687`） | `activity-leave-review.js:38` |
| E25 | `GET /api/volunteer/workflow/registrations/{regId}/attendance-detail` | — | `{ok:true,name,studentId,submittedAt,verified:{at}\|false,hasPhoto,warnings[],legacy[]}` | `:572-573` | `:412` |
| E26 | `GET /api/volunteer/workflow/registrations/{regId}/photo` | — | 图片二进制；报名不存在 → **404 JSON** `{ok:false,message:'报名不存在'}` | `:695-696` | `activity-running-workspace.js:65` |
| E27 | `GET {base}/registration-export?weeks=<csv>` | 排班场次先选周 | **xlsx 二进制** + `Content-Disposition` | `:333-341` | `registration-download.js:11` |
| E28 | `GET {base}/schedule-total` | `fresh:true` | `{ok:true, rows:{id,date,slot,location,name,studentId,status,hoursStatus,serviceHours,archived}[]}`；非排班项目 → **409**「仅排班项目可以查看跨周总表」 | `lib/events/special-schedule-api.js:6-18`（挂载点 `workflow-api.js:208`） | `schedule-export-weeks.js:7` |
| E29 | `GET /api/volunteer/workflow/hours-supplement-directory?event={id}&q=<text>` | `q.trim().length<2` → `items:[]` | `{ok:true,items:{accountId,name,studentId,department}[]}`（≤20） | `:513-526` | `:417`、`:433` |
| E30 | `GET /api/volunteer/workflow/sources` | `fresh:true` | `{ok:true,sources[],warnings:string[]}`；项目表读取失败时 `warnings` 含「活动项目表暂时无法读取；志愿服务表中的活动仍可配置。」 | `:753` | `activity-source-intake.js:14` |
| E31 | `POST /api/volunteer/workflow/adopt` | `{key, config:{…}}`（`config` 经 `validateOwners` 校验，无键闭集） | **201** `{ok:true,result}` | `:754` | `activity-source-intake.js:55` |
| E32 | `GET /api/volunteer/workflow/activity-statistics?tag=<name>` | — | `{ok:true,result:{criterion,groups:{name,items,held,applicants,participations}[],totals,details?}}`；无 `statisticsRegions` → 权限失败（`consoleScopeError('events')` 或 `eventRoleError('activity_presidium',…)`） | `:98-106` → `lib/events/activity-statistics.js:16-65` | `activity-statistics.js:20` |
| E33 | `GET {base}/change-request?request=<id>` | `fresh:true`；**`request` 可省略**，省略时返回该活动当前生效的申请 | `{ok:true, result, …service.context(event,actor)}`；`request` 不匹配 `[A-Za-z0-9_-]{1,100}` → 400 | `lib/events/activity-change-api.js:18-23`（`identifier` `:1`） | `activity-change-editor.js:42,121,164` |
| E34 | `POST {base}/change-request` | `{requestId, patch, expectedDigest}`；`expectedDigest` 必须是 **64 位小写十六进制**（sha256） | **201** `{ok:true,result}` | `activity-change-api.js:24-30` | `activity-change-editor.js:110` |
| E35 | `POST {base}/change-request/preview` | `{patch, expectedDigest}`（同样 64-hex 校验） | `{ok:true,result}` | `activity-change-api.js:12-17` | `activity-change-editor.js:146` |
| E36 | `POST {base}/change-request/{proposalId}/review` | `{version:int≥1, decision:'approve'\|'return', reason?}`；`reason` ≤500 字，**`decision==='return'` 时必填非空白** | `{ok:true,result}` | `activity-change-api.js:31-39` | `activity-change-editor.js:70,83` |

> 变更审核服务未启用时，E33–E36 全部 **503** `{ok:false,message:'活动变更审核尚未启用'}`（`activity-change-api.js:9`）。
> `decision` 的取值是 **`approve` / `return`**，不是 `reject`；实现者不要按其它审批端点的词汇类推。

### 3.4 进行中（分支 5）与终审（分支 6）

| # | 方法 路径 | 请求体白名单 | 响应 | 服务端 |
| --- | --- | --- | --- | --- |
| R1 | `GET {base}/running-review` | — | `{ok:true,result:{entries[],canRecord,canRecordReason?,status?,token,supplements?}}` | `workflow-api.js:527,535` |
| R2 | `PATCH {base}/running-review` | `{token, items}` | `{ok:true,result}` | `:536-545` |
| R3 | `POST {base}/running-import` | `{name, bytes}`（base64，≤40KB，走默认 body 上限） | `{ok:true,result}`；`!canRecord` → **403**，文案取 `canRecordReason` 或「仅本项目负责人或本地区主席团可以上传时长表」 | `:539`、`:542-544` |
| R4 | `POST {base}/running-preview` | `{token, items}`（**没有 `previewToken`**） | `{ok:true,result}` | `:539`、`:545` |
| R5 | `POST {base}/running-submit` | `{token, items, previewToken}` | `{ok:true,result}` | `:539`、`:545` |
| R6 | `PATCH {base}/running-reopen` | `{reason}` | `{ok:true,result}` | `:536`、`:539`、`:545` |
| R7 | `GET {base}/running-template` | — | **xlsx 二进制** | `:530-534` |
| R8 | `POST {base}/reopen-registration` | `{reason}` | `{ok:true,result}` | `:712-718` |
| R9 | `GET {base}/hours-supplement` | — | `{ok:true,result:{canSupplement,…}}` | `:491,494` |
| R10 | `POST {base}/hours-supplement` | `manualHoursInput(body)`（含 `eventId`/`studentId`） | `{ok:true,result}` | `:495-502` |
| R11 | `POST {base}/hours-supplement-confirm` \| `-revoke` | `{rowId}`（**只允许这一个键**） | `{ok:true,result}` | `:503-509` |
| F1 | `GET {base}/final-hours` | `fresh?` | `{ok:true,result:{rows[],canEdit,status,token,positions?,hoursProgress?,mailStatus?,sourceDrift?,pendingManual?,pendingRequests?}}`；服务端**追加** `hoursProgress` | `:461-470` |
| F2 | `PATCH {base}/final-hours` | `{token, items}` | `{ok:true,result}` | `:474-478` |
| F3 | `POST {base}/final-hours-export` | `{token}`（**只允许 token**） | `{ok:true,result}`；触发 `queueHoursSync` + `queueFinalHoursMail` | `:474-484` |
| F4 | `GET {base}/final-hours-download` | — | **xlsx 二进制**，`Content-Disposition` 带 `filename*=UTF-8''…` | `:471-473` |
| F5 | `POST {base}/final-hours-mail` | `{}` | `{ok:true,result}` | `:474,485` |
| F6 | `POST {base}/final-hours-participants` | `manualHoursInput(body)` | `{ok:true,result}`；`!canEdit` → 403 | `:464-469` |
| F7 | `GET {base}/hours-posting` | — | `{ok:true,result}`（`w.hoursPostingStatusFor(id)`，同步取值） | `:432`、`:436` |
| F8 | `POST {base}/hours-posting` | `{action:'admit'\|'skip', keys:string[]}`；`admit` 另需 `reason`（**5–300 字**），`skip` 不需要 | `{ok:true,result}`；keys 去重后 1–**100** 条，否则 400；**仅启用且已验证的超管**，否则 403（`:439`）；`skip` 会排一次全站时长重算（`:454`） | `:437-457` |
| F9 | `GET /api/volunteer/workflow/hours-sync` | `fresh:true` | `{ok:true,result}`（`w.hoursSyncStatus()`）；**仅启用且已验证的超管**（`:254`） | `:253-255` |
| F10 | `POST /api/volunteer/workflow/hours-sync` | 键闭集 `['profiles','force','reason','keys']`；`force:true` 时 `reason` 必填 5–300 字，`keys` **截断到前 50 条**，空数组表示整批放行 | `{ok:true,result}`；有 `queueHoursSync` 时非 force 路径返回 `{queued:true}` | `:256-275` |
| F11 | `GET/POST …/hours-sync/year-base` \| `/revision` \| `/acknowledge` | GET `?key=`；POST 三者都要求 `confirmed===true` + `key`/`token` 字符串；`year-base` 另允许 `reason`+`includedHours`，`revision` 另允许 `reason`+`previousCreditedHours`，`acknowledge` **只允许 `{key,token,confirmed}`** | `{ok:true,result}`；三者都**仅启用且已验证的超管** | `:227-235` / `:236-244` / `:245-250` |

> **`final-hours` 的 action 名是隐式的**：服务端正则
> `final-hours(?:-(export|download|mail|participants))?`（`workflow-api.js:461`），
> **无后缀时 `action='review'`**（`:463`）。所以 `GET/PATCH {base}/final-hours` 就是 review，
> 不存在 `final-hours-review` 这个路径。实现者不要「补全」后缀。

> **`running-review` 的 body 上限被服务端特意放大**（`:537-539` 注释：献血周 16 场次约 384 条 ≈ 90KB，
> 超过默认 64KB）。React 侧一次性提交整份名单是**契约要求**，不要为了「减小 payload」拆成多次 PATCH。

### 3.5 登记总表（分支 1）

`special-registry-workspace.js:13` 的 `root` 同样是 `{base}`：

| 方法 路径 | 请求 | 响应 | 服务端 | 调用方 |
| --- | --- | --- | --- | --- |
| `GET {base}/registry` | `fresh:true` | `{ok:true, event, rows:{_id,code,date,name,studentId,department,email,campus,status,time,position,registry,hasHours}[]}` | `special-registry-api.js:30-33` | `special-registry-workspace.js:53` |
| `POST {base}/registry-decisions` | `exact(['items','decision','reason'])`，`items:[{id,revision}]`，`decision:'verify'\|'return'` | `{ok:true,result}` | `special-registry-api.js:47-48` | `:63`、`:64` |
| `POST {base}/registry-end` | `exact(['reason'])` | `{ok:true,result}` | `special-registry-api.js:50-51` | `:49` |
| `GET {base}/registry-export.xlsx` | — | **xlsx 二进制**，`filename*=UTF-8''<活动名称>登记记录.xlsx` | `special-registry-api.js:53-60` | 登记总表导出按钮 `:75` |
| `GET /api/volunteer/workflow/registrations/{id}/registry-certificate` | — | **图片二进制**（登记凭证） | — | `:69`「查看凭证」按钮 |

> **⚠️ 第五个端点（2026-12-12 补）**：`registry-certificate` **不在 `{base}` 下**，
> 而是挂在 `registrations/{row._id}` 上，原生 `:69` 直接用作 `<img src>`。
> 只有 `row.registry?.photoId` 存在时才渲染该按钮。web 侧走 `requestBlob`，
> **不要**把裸 URL 塞进 `<img src>`（会绕过会话与遥测）。
>
> **入口签名只有三个 prop**：`specialRegistryWorkspace({event, data, onChanged})`（`:12`）。
> `data` 提供 `.events` / `.registrations` / `.ledger` 三份兄弟数据，转发给内嵌子工作区（`:37-39`）。
> **分支 1 不传 `bloodBoard`**，印证 §6.6 契约 5 的「必须可选」。

服务端在 `lib/events/special-registry-api.js`。该分支还会内嵌 `activity-service.js`（399 行）与
`hours-workspace.js`（316 行）。**§1.5 已裁定 (a)，这三块一并迁移，归切片 E**（§6.4）。

### 3.6 原生调用方与服务端的分歧（取证结论）

**逐条核对后，原生 caller 与真实服务端在路径/方法/ body 白名单上没有分歧。**
所有 `exact()` 白名单（`workspace-draft-api.js:4`）与 caller 实际发送的键一致；
`close` 的 `{scope:'project'}`、`hours-supplement-confirm` 的 `{rowId}`、
`final-hours-export` 的 `{token}`、`reconcile` 的 `{}` 都在闭集内。

**但合成预览后端（3121）与生产有三处已取证的能力缺口**，直接影响验收：

| 缺口 | 实测 | 真因 | 影响 |
| --- | --- | --- | --- |
| `catalog` 无 `canManageActivities` | `GET /api/volunteer/workflow/catalog` → `{ok,lazyDetails,events}`（58 条活动） | `scripts/preview-workflow.mjs:463` 调真实 `workflowRoutes`，但 ctx **没有** `getEventAuthority`，于是跳过 `workflow-api.js:92-131` 整块，落到 `:344` 的简版投影 | `canManageActivities===undefined`，`!==false` 为真 → `canCreate` 只由草稿服务决定。**React 必须把该字段当可选**，不能 `=== true` 判定 |
| `management-tools` 无 `activityStatistics` | `{ok:true,capabilities:{enableRegistry:false,bloodSchedule:true}}` | `workflow-api.js:84` 只在 `current?.statisticsRegions?.length` 时追加该键；合成 ctx 无 authority → `current=null` | 「分类统计」入口**永远隐藏** |
| `activity-statistics` 404 | `{ok:false,message:'流程接口不存在'}` | 该路由整段在 `if(admin&&ctx.getEventAuthority)` 内（`:92-106`），合成 ctx 走不到 | `?statistics=1` 深链在 3121 上必然失败 |

> **验收口径**：只读半段必须断言「入口隐藏 + 深链给出可见错误态而非白屏」，
> **不得**把 404 当成应用缺陷去「修」。要真正验统计功能，需要主代理在合成 ctx 上补
> `getEventAuthority`（**地基改动，域 Agent 不动**），或改在 morning 后端（3301）上验。
> 本规格把这一项列为 §9 的**显式 open question**，不擅自扩大范围。

另需注意 `GET {root}` 在合成后端返回 `{ok:true,drafts:[],capabilities:{canSubmit:true}}`
（**空草稿列表**），所以「草稿分支」的只读验收需要主代理提供含草稿的合成账号，
否则只读半段只能覆盖活动分支。已记入 §9.1 的前置条件。

## 4. 状态与交互契约

### 4.1 状态归属（**禁止模块级可变状态**）

`refreshToken` 变化会以 `key={`${pathname}:${refreshToken}`}` **重挂整个 outlet**，
任何模块级 `let` / `Map` 都会在重挂后与新组件实例失配。归属规则：

| 状态 | 归属 | 依据 |
| --- | --- | --- |
| `q/stage/region/category/statistics/history/draft/event/tab/scheduleTask/rosterView` | **URL**（`history.replaceState`，用 `tableStateOptions`，`lib/table-state.ts:26`） | §2.5、§2.6 |
| `events/drafts/capabilities/tools` | 服务端状态，由 `useAsyncRegion`（`web/components/ui/async-region.tsx:47`）持有 | 原生 `:62`、`:541-576` |
| `selected` | 从 URL 派生 + `resolveSelection` 归一（§4.2） | 原生 `:584-606` |
| 详情面板数据、`pending` 幂等对象、`busy` | 组件 `useRef` / state，**随详情实例生灭** | 原生 `:237`、`:259`、`:458`、`:508` |
| 目录宽度 | `sessionStorage['activityDirectoryWidth']`，300–460，步进 20，双击复位 | `activity-directory-width.js:3-6`、`:9-13`、`:77` |
| 目录滚动/展开 | 组件 state（原生放模块级 Map，**必须改**） | `:35`、`:69-73` → §5.5 |
| 抽屉草稿 | `protectDrawerDraft` / `useDrawerDraft`（`ui/overlay/draft.ts:54`、`:103`），**在 effect 中安装**，保存成功只 `markSaved()` | NOTES §11；`reactStrictMode:true` 下不得放 `useMemo` |

### 4.2 加载编排与陈旧响应

原生有三层序号守卫，React 必须等价（`useAsyncRegion` 已内建 sequence guard，不要自己再造一套）：

1. **目录层** `loadSequence`（`:62`、`:541`）：`const sequence=++loadSequence`；
   两处 `if(disposed||sequence!==loadSequence)return`（`:546`、`:559`）；
   `dispose` 时 `loadSequence++` 让在途响应作废（`:682`）。
2. **详情层** `detailSequence`（`:62`、`:237`）：`renderDetail` 先 `++detailSequence`、
   `editor?.dispose()`、清空 pane；**每一个**异步回调都要 `if(disposed||sequence!==detailSequence)return`
   （`:256`、`:285`、`:308`、`:354`、`:368`、`:400`、`:420`、`:426`、`:446`）。
3. **交叉层**：`runLoad` 在开头快照 `const shownDetail=detailSequence`（`:557`），
   只有 `selected!==priorSelection || (waitForSelection && detailSequence===shownDetail)` 才 `renderDetail()`（`:576`）
   —— 即**目录刷新期间用户已切换详情时，不得用旧目录结果覆盖新详情**。
4. **请求合并**：`load({fresh})`（`:608-613`）用 `pendingLoad` 复用在途 Promise；
   `fresh:true` 强制新一轮；`.finally` 里只有 `pendingLoad===current` 才清空。
   React 用 `useRef<Promise|null>` 复刻，**不要**用 `useCallback` 依赖数组去抖。
5. **邮件状态层** `mailSequence`（`activity-registration-workspace.js:15`、`:108-110`）：
   失败时**不推断**发送结果（注释原文：A failed read does not prove a message was sent or failed）。

`resolveSelection()`（`:584-606`）的归一顺序**必须逐条保留**：

| 步 | 规则 | 行 |
| --- | --- | --- |
| 1 | `available = history===‘1’ ? 仅 stage==='已结束' : 全部` | `:586-587` |
| 2 | 无选中时：**桌面**自动选 `available[0]`，**移动端不自动选**（保持目录可见） | `:588` |
| 3 | URL 未带 `event`/`draft` 且选中项属于排班项目（`special.rootId`）或献血车（`source.kind==='generated_blood'`）→ 改选**本周**行 `weekRowContainingDate(group, shanghaiToday())` | `:590-598` |
| 4 | 选中草稿若已绑定活动（`draft.activityId` → `events['活动ID']`）→ 跳到该活动 `_id` | `:599-600` |
| 5 | **深链保护**：`selected` 命中某行的 `sessions[]._id` 时，归一到该代表行；隐藏已结束卡片不得丢弃已打开的详情或直链 | `:601-603` |
| 6 | 选中项已不存在 → 移动端清空、桌面回落 `available[0]` | `:604` |

`syncDirectory()`（`:616-622`）只重取 catalog 并更新左侧行，**不重建当前工作区**（`:615` 注释）。
React 里对应「目录增量刷新」，失败处理见 §5.1。

### 4.3 草稿校验：两层，**阻断级别不同**

**Tier A — `normalizeWorkspaceDraft`（`shared/activity-workspace.js:44-81`）会 `throw`，
连「保存草稿」都硬阻断。** 保存前必须 try/catch，把 `error.message` 作为单条阻断错误显示在表单顶部。

| 触发条件 | 精确文案 | 行 |
| --- | --- | --- |
| 键不在 `fields` + `positions/responsibleIds/projectOwnerId/reviewerIds/flexibleCapacity/special` 闭集内 | `草稿字段无效` | `:45` |
| 非字符串 / 超长 / 含控制字符（`notice`≤10000、`description`≤2000、其余≤500） | `${label}格式无效` | `:40`、`:47` |
| `projectOwnerId` 不匹配 `^[A-Za-z0-9_-]{1,100}$` | `立项负责人账号无效` | `:49` |
| `reviewerIds` 非法/重复/超过 **50** | `审批人列表无效或重复` | `:25-30`、`:52` |
| 传了 `reviewerIds` 却没传 `projectOwnerId` | `审批人选择须绑定立项负责人` | `:53` |
| `flexibleCapacity` 不是 0–10 的整数（空值视为 0） | `弹性名额须为0（关闭）或1至10人的整数` | `:54`、`:76` → `shared/activity-capacity.js:2-6` |
| `responsibleIds` 非法/重复/超过 **21** | `活动负责人列表无效或重复` | `:31-36`、`:56` |
| `responsibleId !== responsibleIds[0]` | `活动负责人字段不一致` | `:57` |
| `projectOwnerId` 存在且 `responsibleId !== projectOwnerId` | `立项负责人须与项目主负责人一致` | `:60` |
| 传 `special` 但 `category !== '排班专项'` | `请在现有排班专项类别内配置专项方式` | `:63` |
| `scheduleType(special.type)` 但 `bookingMode !== 'grouped'` | `排班活动须使用按班次报名方式` | `:65` |
| `name` 为空 | `请填写活动名称` | `:67` |
| `region` 不在 `WORKSPACE_REGIONS` | `活动地区无效` | `:68` |
| `category` 不在 `workspaceCategories(region)`（苏州 5 项 / 其它 7 项） | `活动地区与类别不匹配` | `:69` |
| `bookingMode` 不在 `unified/grouped` | `岗位数量选项无效` | `:70` |
| `positions` 非数组或长度 > **200** | `岗位数量无效` | `:71` |
| 岗位键不在 `positionFields + flexibleCapacity` 内 | `岗位字段无效` | `:74` |
| 岗位 `id` 不匹配 `^[a-zA-Z0-9_-]{1,100}$` 或重复 | `岗位标识无效或重复` | `:77` |
| `bookingMode !== 'grouped'` 却带岗位 | `当前岗位数量选项不能包含多岗位安排` | `:79` |

**Tier B — `workspaceDraftErrors`（`:85-122`）返回 `string[]`，允许保存草稿，
但阻断预览确认与提交。** 注意 `:86` 内部先调 `normalizeWorkspaceDraft`，
所以 Tier A 的错误在这条路径上表现为**抛异常**，不是数组元素。

| 触发条件 | 精确文案 | 行 |
| --- | --- | --- |
| `isManagedDutyContent(d)` | `请在管理员中心开启省红会组宣部值班，无需新建草稿` | `:87` |
| 有 `projectOwnerId` 但 `reviewerIds` 为空 | `请选择审批人` | `:88` |
| 非排班类且 `qqGroup` 不匹配 `^\d{5,30}$` | `请填写QQ群号（5至30位数字）` | `:89` |
| `invitation` 非 http/https 或带用户名密码 | `邀请链接须为有效的HTTP或HTTPS网址` | `:90` |
| `region/category/bookingMode/notice` 任一为空 | `请填写活动地区` / `请填写活动类别` / `请填写岗位数量` / `请填写报名通知` | `:91` |
| 排班专项：`normalizeSpecialActivity` 抛错 | 原样透传 `error.message` | `:93` |
| 排班专项：`work` 为空 / 非排班型且 `location` 为空 | `请填写工作内容` / `请填写服务地点`（**随后 `return`，跳过下面所有日期与岗位校验**） | `:94-96` |
| `date/endDate` 非 `YYYY-MM-DD` 或 `endDate < date` | `活动日期范围无效` | `:98` |
| `deadline` 不是有效上海时刻 | `报名截止时间无效` | `:99` |
| 起止时间非 `HH:mm`（时<24、分<60）或窗口非法 | `${label}起止时间无效` | `:101` |
| `location` / `work` 为空 | `请填写${label}地点` / `请填写${label}工作内容` | `:102` |
| `capacity` 非纯数字整数或不在 **1–100000** | `${label}人数无效` | `:103` |
| `capacity + flexibleCapacity > 100000` | `${label}含弹性名额的报名上限超过限制` | `:104` |
| `serviceHours` ≤0 或非有限数；`trainingHours/travelHours` 负数（可为空） | `${label}时长无效` | `:105` |
| `deadline >= 活动结束`（grouped 取 `endDateT23:59`，unified 取 `endDateTend`） | `报名截止须早于活动结束` | `:107-108` |
| grouped 且无岗位 | `请添加岗位` | `:111` |
| 岗位 `name` 为空 | `请填写岗位${i+1}名称` | `:114` |
| 岗位日期非法或落在活动范围外 | `岗位${i+1}日期须在活动范围内` | `:115` |
| `[name,date,start,end,location]` 五元组重复 | `不能重复设置同一岗位` | `:117` |
| 全部岗位 `capacity+flexible` 合计 > 100000 | `岗位总人数超过限制` | `:119` |

`label` 取值：unified 为 `活动`（`:109`），grouped 为 `岗位${i+1}`（`:116`）。
`flexibleCapacity` 合法区间 **0–10**（`shared/activity-capacity.js:2`）。
**React 不得重写这些规则**，一律 `import … from '@njuredcross/shared/activity-workspace'`（已转发）。

提交流程：`normalizeWorkspaceDraft` → `workspaceDraftErrors` 为空 →
`POST preview`（W4）→ 用户确认预览 → `POST confirm-preview`（W5，带 `digest`）→
`POST submit`（W6，带同一 `digest` + `expectedVersion`）。
`submissionStatus==='pending'` 且 `access.canReconcile ?? canSubmit` 时，只暴露「核对结果」（W7），
**不得再给提交按钮**（`:334`）。

### 4.4 权限判定

- `workspacePermissions(event,evidence)`（`shared/activity-workspace.js:124-131`）返回
  `{view,edit,review,recordHours,reviewHours}`。`evidence` 必须
  `verified===true && active===true && WORKSPACE_REGIONS.includes(region) && (event.region===evidence.region || unassigned)`；
  `chair = role∈{presidium,global}`；`owner = actor===ownerId || responsibleIds.includes(actor)` 且类别匹配。
  `edit = owner&&草稿 || chair&&stage∈{草稿,待审批,报名中}`；`review = chair&&待审批`；
  `recordHours = owner&&进行中`；`reviewHours = chair&&时长审核`。
- 「活动信息修改」入口门槛（`:378`、`:401`）：
  `user.role==='super_admin' || (row.stage==='已结束' && row.event.approvalAccess?.canManageRegistration===true)`。
- 进入 `editAdminActivityInformation` 后，若 `状态==='已结束'` **改走变更申请抽屉**
  （`activity-admin-information.js:10` → `openActivityChangeDrawer`），不是直接 PATCH。
- `admin-information` 端点本身**只允许启用且已验证的超管**（`workflow-api.js:373`），
  所以非超管即使看到入口也会 403 → 用 `ErrorState isForbidden`，不要伪装成可编辑。

### 4.5 选择、批量与占用

| 约束 | 值 | 依据 |
| --- | --- | --- |
| `registrations/batch` 单批上限 | **100**，去重、必须同一活动项目 | `workflow-api.js:673`、`:685`；分片 `activity-leave-review.js:38` `ids.slice(i,i+100)` |
| 请假处理说明 | ≤**500** 字 | `workflow-api.js:675` |
| `notify-results` 单批 | **1–10**，不得重复 | `management-api.js:111` |
| `mail-status` 单次查询 | ≤**50** 个 id | `workflow-api.js:395` |
| `hours-posting` 单次 keys | ≤**100** | `workflow-api.js:442` |
| `hours-sync` force keys | 截断到前 **50** | `workflow-api.js:267` |
| 批量结果 | **逐条成败混合**，必须按条显示 `message` | `workflow-api.js:687` |
| 选择集计算 | `selectedPendingIds` / `selectedResultIds` / `canDecideRegistration` / `hasRegistrationResult`（`@njuredcross/shared/activity-management`，已转发） | `activity-management.js:14` |
| 名额占用 | `registrationCapacity(event,registrations)`（`shared/activity-registration.js:3`，**尚未转发**，见 §7） | `activity-workspace-page.js:10`、`activity-registration-workspace.js:11` |

写成功后**保留选择集**（只剔除失效 id），不得像原生 `fresh()` 那样 `selected.clear()`（§5.1）。

### 4.6 刷新与轮询

- **本域没有定时轮询**。唯一的定时器是搜索 **150ms** debounce（`:95`，`:682` 清理）。
- 首屏预热：原生 `NAV_PREFETCH['/console/events']='/api/volunteer/workflow/catalog'`（`shell.js:36`）；
  React 用 `warmConsoleRoute`（`web/components/console/console-link.tsx:46`）。
- 写操作后的刷新顺序：**增量更新受影响行 → `syncDirectory()`（只更新目录）→ `refreshTodos()`**。
  **不要调 `refreshPage()`**：它会 bump `refreshToken` 并重挂 outlet，丢掉抽屉草稿与 pending。
- 待办/通知：`readNotifications({fresh})`（`web/components/console/todos.ts:69`，服务端 15s 缓存）。
- 原生 `warmLegacyWorkspace()`（`:50-56`，`requestIdleCallback` timeout 5000）为死分支预热，**不迁**（§1.5）。

### 4.7 错误呈现矩阵

| 情况 | 呈现 | 备注 |
| --- | --- | --- |
| 401 / 会话失效 | `ConsoleGate guard="session"` 接管 | 不要在页面里再弹登录提示 |
| 403 | `ErrorState`（`isForbidden`） | 区分「权限不足」与「服务未开放」 |
| 404（统计、photo、变更申请） | `ErrorState` + 重试；photo 失败回退占位图 | 合成后端统计 404 属预期（§3.6） |
| 409（名单已变 / 邮箱未核验 / 非排班项目） | `Notice tone="warning"` + 「刷新名单」动作，**保留用户已填内容** | `management-api.js:115`、`:119`；`special-schedule-api.js:10` |
| 429 | `ErrorState`（`isRateLimited`） | 不自动重试 |
| 5xx / 网络中断 / 超时（写） | **保留 pending + 「核对操作结果」**（§5.3） | 绝不重发新 `requestId` |
| 5xx / 网络中断（读，已有数据） | 保留数据 + 下方追加 `ErrorState` + 重试 | `useAsyncRegion` 契约 |
| 503（草稿服务 / 名单 / 变更审核未开放） | 能力降级 `Notice`，按钮 disabled + `title` 说明原因 | `workspace-draft-api.js:9`、`:28`、`:35`、`:40`；`activity-change-api.js:9` |
| 校验失败 | 字段级 `Field.setError` + 顶部汇总；**Tier A 阻断保存，Tier B 只阻断提交** | §4.3 |

## 5. 工作流安全修复清单（必须实现，不是 TODO）

### 5.0 原生对话框：本域 **0 处**

对 `public/app/` 全量 grep `\b(window\.)?(prompt|alert)\(|window\.confirm\(`，命中 **6 处，全部在活动域之外**：

| 文件:行 | 调用 | 所属域 |
| --- | --- | --- |
| `public/app/console/pages/outreach.js:1607` | `window.prompt` 驳回技能原因 | outreach（未迁移） |
| `public/app/console/pages/outreach.js:1622` | `window.prompt` 技能星级 | outreach |
| `public/app/console/pages/outreach.js:1713` | `window.prompt` 驳回申领原因 | outreach |
| `public/app/console/pages/outreach.js:1944` | `window.confirm` 复制到精选库 | outreach |
| `public/app/console/pages/outreach.js:1961` | `window.confirm` 照片审核 | outreach |
| `public/app/console/pages/showcase.js:379` | `window.confirm` 删除展示条目 | showcase |

`public/app/core/toast.js:3` 的注释已声明「Replaces alert()/confirm() entirely.」——
活动域早已改用 `confirmAction` / `openModal` / `notify`。
**因此本节的修复对象不是原生对话框，而是另外五类工作流安全缺陷**，逐条给出替换。

### 5.1 全量重载当刷新（full-reload-as-refresh）

| 位置 | 现状 | 必须的替换 |
| --- | --- | --- |
| `activity-registration-workspace.js:112` | `async function fresh(){snapshot=await reload();if(disposed)return;selected.clear();render();onChanged(snapshot);void readMailStatuses();}` —— 每处理**一条**报名就重取整份 detail、重建整张表、**清空选择** | 写成功后用响应里的 `result` / `results[]` **就地更新受影响行**（`DataTable` 以 `_id` 为 key 做增量行更新）；选择集**保留**，只剔除已不再满足条件的 id；`onChanged` 只更新计数，不重建列表。整份 `reload()` 仅保留给显式「刷新」与 `refreshToken` |
| `activity-workspace-page.js:366` | `const reload=()=>request(detailUrl)`，作为 prop 传进报名工作区（`:378`） | 保留为 `refreshDetail()`，但**不再是写操作的默认后续**；改名以免实现者顺手 `await reload()` |
| `activity-workspace-page.js:395`、`:399-401` | 进行中分支同样把 `reload` + `loadReview` 传下去（`:401`） | 同上；初审行更新走 `editor.applyReview(next)`（`:420` 已有该入口），**只替换 entries，不重建面板** |
| `activity-workspace-page.js:616-622` | `syncDirectory()` 重取 catalog 后 `renderList()` 全量重建目录，且 `catch{/* 目录同步失败不打断当前操作，列表会在下次进入时刷新。 */}` **完全静默** | 目录按 `groupId`/`_id` keyed 增量更新（保住焦点与滚动）；失败时按 `useAsyncRegion` 契约**保留数据 + 下方追加错误态与重试**，不得静默也不得清空 |
| `activity-workspace-page.js:576` | `if(selected!==priorSelection||(waitForSelection&&detailSequence===shownDetail))renderDetail()` —— 目录刷新可能连带重建详情 | 目录刷新与详情刷新**解耦**：目录增量更新不得触发详情重挂；详情只在 `selected` 变化或显式刷新时重取（保留 `shownDetail` 快照判定） |

### 5.2 弱错误处理 → `ErrorState`

`ErrorState`（`web/components/ui/error-state.tsx:32`）读 `isOffline/isAuth/isForbidden/isRateLimited/status`，
必须带 `onRetry`。下面每一处都要换成它，**不能只换成 `Notice`**（`Notice` 无重试、无网络/权限分辨）。

| 位置 | 现状 | 替换 |
| --- | --- | --- |
| `activity-workspace-page.js:316` | `.catch(… info.replaceChildren(notice(error.message||'活动信息加载失败',{tone:'warning'})))` | 只读信息区 → `ErrorState title="活动信息加载失败"` + 重试（重新 GET information） |
| `activity-workspace-page.js:362` | 草稿分支 `loading.replaceWith(notice(…'活动信息加载失败'))` | `ErrorState` + 重试；**草稿内容不得丢失**（重试只重取，不重置表单） |
| `activity-workspace-page.js:391` | 报名分支 `notice(…'报名名单加载失败')` | `ErrorState` + 重试 |
| `activity-workspace-page.js:421` | 进行中分支 `notice(…'参与名单加载失败')` | `ErrorState` + 重试 |
| `activity-workspace-page.js:438-439` | 终审分支失败后**降级成一个「活动信息查看」按钮**，点击再失败只 `reportError` | 主区域 `ErrorState` + 重试；只读预览作为**次级**入口保留 |
| `activity-workspace-page.js:454` | 历史活动兜底分支 `notice(…'历史活动加载失败')` | 该分支不迁（§1.5）；若主代理裁定要迁，同样用 `ErrorState` |
| `activity-admin-information.js:12` | `catch(error){reportError(error,'活动信息加载失败');return;}` —— **直接放弃**，用户看不到任何可重试入口 | Drawer 内 `ErrorState` + 重试；Drawer 保持打开 |
| `activity-contact.js:7` | `const {result}=await request(path,{fresh:true})` —— **完全没有 try/catch**，失败即未处理拒绝 | Drawer 内 `ErrorState` + 重试 |
| `activity-registration-workspace.js:110` | `catch{/* A failed read does not prove a message was sent or failed. */}` | **保留不推断语义**（读失败不等于未发送），但必须把受影响行的邮件状态显式渲染成「未知」，并在区域上方给一条可重试的 `Notice`；不得留白 |
| `activity-workspace-page.js:420` | `loadReview().catch(… editor.applyReview({entries:[],canRecord:false,canRecordReason:error?.message||'初审状态加载失败，请刷新重试'}))` | **这是正确范式，照搬**：把失败原因交给工作区自己显示，而不是静默 |

### 5.3 不确定结果与幂等核对（**最高优先级，语义逐字保留**）

四处写操作都实现了同一个模式，React 版必须等价：

| 位置 | 操作 | pending 初值 |
| --- | --- | --- |
| `activity-workspace-page.js:259-274` | 回收站恢复 | `:263` `pending||={token:result.token,requestId:crypto.randomUUID()}` |
| `:286-298` | 移入回收站 | `:291` `pending||={token:result.token,mode:'recycle',requestId:crypto.randomUUID(),reason:''}` |
| `:458-465` | 复制草稿 / 从活动复制 | `:462` `pending||={requestId:crypto.randomUUID(),expectedVersion:…}` |
| `:508-518` | 取消活动 / 结束项目 / 删除草稿 | `:513` `pendingRemoval||={token:state.token,requestId:crypto.randomUUID(),reason:reason.control.value,mode}` |

规则（**不可简化**）：

1. `requestId` **只在首次生成**，重试复用同一个 `pending` 对象（`||=` 语义）。
2. 成功 → `pending=null`，关闭覆盖层，`notify.success`，增量刷新。
3. **网络层不确定**（`!error.status || error.status>=500`，见 `:465`、`:517`）→
   **保留 `pending`**，把确认按钮文案改成「核对操作结果」（`:517` `confirm.textContent='核对操作结果'`），
   隐藏会造成二次不可逆写入的替代按钮（`:517` `endOnly.hidden=true`；`:270`/`:298` `confirm.hidden=true`），
   并 `notify.warning('操作结果待核对','请点击核对操作结果。')`（复制路径文案为
   `notify.warning('复制结果待核对','再次操作将核对原复制请求。')`，`:465`）。
4. **明确的 4xx** → `pending=null` + `reportError`，允许重新发起（`:270`、`:298`、`:465`、`:517`）。
5. pending 存在期间 **取消按钮必须 disabled**（`:271`、`:518` `cancel.disabled=Boolean(pendingRemoval)`），
   关闭守卫同时挡 busy 与 pending（`:274` `setCloseGuard(()=>!saving&&!pending)`、`:527`）。
6. 草稿删除另有 `:493` `removal||={requestId:crypto.randomUUID(),expectedVersion:drafts.find(...)?.version}`。

**React 落法**：`pending` 放 `useRef`（**禁止模块级变量** —— `refreshToken` 会重挂整个 outlet，
模块级状态会让「核对」按钮丢失 pending 而重发新 `requestId`，造成重复不可逆写入）。
`confirmAction`（`web/components/ui/overlay/actions.tsx:83-120`）只返回 `Promise<boolean>`，
**无法表达 pending / 文案切换 / 取消禁用**，因此这四个流程必须用基于共享 `openModal` 的
专用确认组件（见 §8 的偏离说明）。`requestText`（`actions.tsx:131-173`，内部是 **Drawer**）
只用于「先取原因、再单独确认」的两步流程，不能替代本模式。

### 5.4 覆盖层契约违规

| 位置 | 现状 | 判定与替换 |
| --- | --- | --- |
| `activity-contact.js:12` | **`openModal` 承载可编辑表单**（QQ群号 / 邀请链接 / 注意事项 + 保存） | **违规**：Modal 只用于不可逆确认。改 `openDrawer`（窄屏自动 Sheet），并装 `useDrawerDraft` |
| `activity-contact.js:12` | `dialog.setCloseGuard(()=>!saving)` —— 只挡「正在保存」，**不挡未保存编辑** | 装 `protectDrawerDraft`（`ui/overlay/draft.ts:54`）/ `useDrawerDraft`（`:103`），在 effect 中安装，保存成功只 `markSaved()` |
| `activity-admin-information.js:21` | `openDrawer` ✓ 合规，但 `drawer.setCloseGuard(()=>!busy)` 同样只挡 busy | 同上，补草稿守卫 |
| `activity-workspace-page.js:439` | `openModal({title:'活动信息',width:1100,body:activityInformationPreview(result),footer:[]})` | **合规**（NOTES §11.12 允许的临时只读预览），保留为 Modal |
| `activity-workspace-page.js:527` | `openModal({…,dismissible:false,footer:[cancel,endOnly,confirm]})` 承载不可逆确认 + 选填原因 | **合规**（不可逆确认），但必须保留 §5.3 的 pending 语义与三按钮布局 |
| `activity-workspace-page.js:289` | 已使用 `confirmAction({title:'将活动移入回收站？',description:'活动会从历史列表移除。报名、签到和时长记录会保留，可在回收站恢复。',confirmLabel:'移入回收站'})` | **合规**，文案逐字保留 |

### 5.5 模块级可变状态与离开守卫

| 位置 | 现状 | 替换 |
| --- | --- | --- |
| `activity-workspace-page.js:35` | `const directoryStates=new Map()` —— **模块级**，跨页面实例残留滚动/展开状态 | 目录 UI 状态放组件 state / `useRef`；需要跨路由保留的只有「目录宽度」，走 `sessionStorage`（键 `activityDirectoryWidth`，`activity-directory-width.js:3`） |
| `activity-workspace-page.js:69-73`、`:682` | `rememberDirectory()` 在 dispose 时写回模块级 Map | 改为在卸载/路由离开时写 `sessionStorage`；**不要**依赖模块级单例 |
| `activity-workspace-page.js:121-127` | `leave()` + `setLeaveGuard` + `window.addEventListener('beforeunload',…)` | 覆盖层内用 `protectDrawerDraft`；页面级离开用 Next 路由拦截 + 同一守卫判定，`beforeunload` 仅在存在未保存草稿时挂载 |
| `activity-workspace-page.js:95` | 搜索 150ms debounce（`clearTimeout(searchDebounce)` 在 `:682`） | effect 内 150ms 定时器或 `useDeferredValue`，卸载必须清理 |
| `activity-workspace-page.js:66`、`:666-667` | 两处 `matchMedia`（960 / 桌面）+ `resizeLayout` | 只用 `useMediaQuery`（`web/components/console/use-media.ts:10`，SSR 返回 false）；**首屏不得依赖它**（§2.7） |

### 5.6 修复清单汇总（实现者验收用）

必须落地的修复共 **21 处**：全量重载 5（§5.1）、弱错误处理 10（§5.2）、
覆盖层与草稿守卫 3（§5.4 前三行）、模块级状态与守卫 3（§5.5 前三行）。
§5.3 的四处幂等流程不是「修复」而是**必须原样保留的既有安全语义**，回归时按 §9 的写半段逐条验。

## 6. 组合计划与切片所有权

### 6.1 复用既有 `_activity/*` 资产（**不重写**）

| 现有文件 | 行数 | 本域用法 |
| --- | --- | --- |
| `web/components/console/_activity/activity-api.ts` | 154 | 已有 calendar / volunteer-overview / hours-preview 读取；**扩展**目录与能力端点（切片 A 独占） |
| `_activity/activity-bits.tsx` | 58 | `ActivityRegion`（`.wsregion`）、`DefinitionList`（`.dl`）直接用于详情头与只读信息区 |
| `web/lib/table-state.ts` | 65 | `tableStateOptions({prefix,sortKeys,defaultSort,clearTargets})`（`:26`）→ §2.6 的 URL 过滤器**直接复用**，不要另写 query 同步。**跨域共享，任何切片只读** |
| `_activity/hours-preview.tsx` | 82 | Drawer 内 `ErrorState` + 重试的范式，终审/补录抽屉照抄 |
| `_activity/charts.tsx` | 200 | `?statistics=1` 子视图的图表 |
| `_activity/calendar-packing.ts` / `activity-calendar-board.tsx` / `calendar-card.tsx` / `volunteers-board.tsx` | 60 / 352 / 96 / 395 | 属已迁移的 calendar / volunteers 路由，**本域只读引用，不改** |

### 6.2 新增文件（全部落在本域所有权范围内）

```
web/app/(console)/console/events/page.tsx     # 薄壳：ConsoleGate guard="session" + ConsoleMeta + <ActivityWorkspace/>
web/app/(console)/console/workflow/page.tsx   # 薄壳：同一组件（NAV_MODULES 里两条路由同入口）
web/components/console/_activity/
  workspace-model.ts           # 冻结类型（主代理已落地，A–E 只读）：CatalogEvent/DraftRecord/ActivityRow/WorkspaceCapabilities/ActivityDetailProps
  workspace.tsx                # 编排：布局、目录/详情分栏、resizer、statistics 分派
  use-activity-workspace.ts    # load 合并 + 三层序号守卫 + resolveSelection（§4.2）
  directory.tsx                # 左侧目录：分组卡片、周聚合、占用徽标、焦点保持
  directory-filters.tsx        # q/stage/region/category + 清空（URL 可寻址）
  detail.tsx                   # 八分支路由（§2.3），只负责选择分支与序号守卫
  information-detail.tsx       # 0a/0b/0c 只读 + 预览 Modal
  draft-detail.tsx             # 分支 2
  draft-form.tsx               # normalize/validate/positions 编辑（Drawer）
  approval-detail.tsx          # 分支 3
  registration-detail.tsx      # 分支 4：DataTable + 批量 + 邮件状态
  running-detail.tsx           # 分支 5
  final-hours-detail.tsx       # 分支 6
  legacy-detail.tsx            # 分支 7（切片 D1；主代理已落契约桩，D1 替换内部）
  legacy-roster.tsx            # 献血车名单 board/list（切片 D2）
  legacy-roster-management.tsx # activity-management.js 的 rosterPanel（切片 D2）
  publication-panel.tsx        # activity-management.js 的 publicationPanel（切片 D2）
  blood-week-picker.tsx        # 献血周选择器（切片 D1）
  date-time-field.tsx          # enhanceDateTimeField 的 React 版（切片 D2）
  legacy-api.ts                # 历史工作区端点（切片 D1 独占）
  registry-detail.tsx          # 分支 1（切片 E；主代理已落契约桩，E 替换内部）
  service-records.tsx          # activity-service.js 的服务记录链（切片 E）
  hours-embed.tsx              # hours-workspace.js 的内嵌时长工作区（切片 E）
  registry-api.ts              # 登记总表端点 + xlsx 导出（切片 E 独占）
  statistics-view.tsx          # ?statistics=1
  removal-dialog.tsx           # §5.3 专用不可逆确认（pending/核对）
  uncertain-action.ts          # pending ref + requestId 复用 + 文案切换的共享逻辑
  contact-drawer.tsx           # 由 openModal 改 Drawer（§5.4）
  admin-information-drawer.tsx
  change-request-drawer.tsx
  role-settings-drawer.tsx
  source-intake-drawer.tsx
  draft-api.ts                 # 草稿/变更/权限配置端点（切片 B 独占）
  roster-api.ts                # 名单/初审/终审/补录/导出端点（切片 C 独占）
web/app/styles/console-activity.css        # 扩展；切片 A 独占
```

原生参照文件都在 **`public/app/console/pages/`**（本规格正文省略了 `pages/` 前缀）：
`activity-workspace-page.js` 683 行、`legacy-activity-workspace.js` 488、`activity-legacy-roster.js` 190、
`special-registry-workspace.js` 84、`activity-service.js` 399、`hours-workspace.js` 316。
`activity-center.js`（1115 行）是**死分支**，见 §1.3，不要移植。

**补齐的原生参照（2026-12-12 依赖闭包测绘，`/tmp/activity-legacy-deps.md`）**：

| 原生文件 | 行数 | 归属 | 说明 |
| --- | --- | --- | --- |
| `pages/activity-management.js` | **561** | **D2** | `rosterPanel:85-450` + `publicationPanel:463-561`，**原先无主**。唯一活 importer 是 `legacy-activity-workspace.js:19` |
| `pages/activity-service-state.js` | — | E | `serviceSession:31` 走 `data.events` 兄弟场次 |
| `pages/service-records.js` / `service-date-fields.js` / `service-date-state.js` | — | E | 服务记录链与日期字段 |
| `pages/special-schedule-editor.js` / `special-schedule-total.js` / `special-registry-enable.js` | — | E | 排班编辑/合计/启用 |

> **⚠️ 两个同名 `activity-management.js` 必须区分**：
> `public/app/shared/activity-management.js` 是**纯模块，已转发**为 `@njuredcross/shared/activity-management`
> （ACTIVITY_CENTERS/HALF_HOURS/serviceDuration/filterRoster/noticeTemplate/…），**直接 import**；
> `public/app/console/pages/activity-management.js` 是 **561 行 DOM 面板，不可转发**，只能 React 重写（D2）。
>
> **`activity-service.js` 同样不可转发**：`:24` 签名虽是纯参数，但 **`:398 return node`** ⇒ DOM-returning，
> E 必须 React 重写，不要提案 shared 转发。D2 还需要 React 版 `enhanceDateTimeField`（web 侧不存在）。

`page.tsx` **不 import 自己的 CSS**；样式一律进 `console-activity.css`，
颜色/间距/圆角/时长只取 `tokens.css`；可见样式不得用 `style={{}}`（CSS 自定义属性合法）。

### 6.3 共享符号（只读引用，**任何切片都不得修改**）

| 用途 | 符号与位置 |
| --- | --- |
| 会话守卫 / 标题 | `ConsoleGate`（`web/components/console/gate.tsx:144`，`guard="session"`）、`ConsoleMeta`（`chrome.tsx:59`） |
| 外壳能力 | `useConsoleChrome()`（`chrome.tsx:49`）：`crumb/setCrumb/refreshToken/refreshPage/openNotifications/refreshTodos/openInspector/closeInspector/inspector` |
| 异步区域 | `useAsyncRegion`（`ui/async-region.tsx:47`）、`SummaryMetric`（`:134`，无 count-up） |
| 表格 / 表单 / 按钮 | `DataTable`（`ui/data-table.tsx:99`，只浏览筛选，写操作离开表格进 Drawer）、`Field`（`ui/field.tsx:62`，带 `options` 自动 `SelectMenu`）、`SelectMenu`（`ui/select-menu.tsx:60`）、`Button`（`ui/button.tsx:72`，async onClick 自动 busy） |
| 反馈 | `Notice`（`ui/notice.tsx:16`）、`ErrorState`（`ui/error-state.tsx:32`）、`EmptyState`（`ui/empty-state.tsx:6`）、`Skeleton*`（`ui/skeleton.tsx:4-43`）、`Badge`（`ui/badge.tsx:17`）、`useFlash().notify`（`console/flash.tsx:25`） |
| 覆盖层 | `confirmAction` / `requestText`（`ui/overlay/actions.tsx:83` / `:131`）、`protectDrawerDraft` / `useDrawerDraft`（`ui/overlay/draft.ts:54` / `:103`） |
| 路由 / 断点 / 待办 | `ConsoleLink`（`console/console-link.tsx:23`）、`warmConsoleRoute`（`:46`）、`isConsoleMigrated`（`console/routes.ts:40`）、`useMediaQuery`（`console/use-media.ts:10`）、`readNotifications`（`console/todos.ts:69`） |
| 网络 | `request<T>()` / `requestBlob()` / `ApiError`（`web/lib/api.ts`）—— **不得**再包 `timeBrowserPhase(...,'api')` |
| 领域语义 | `@njuredcross/shared/activity-workspace`、`activity-stage`、`activity-management`、`activity-running`、`activity-projects`、`activity-taxonomy`、`special-activity`、`schedule-board-layout`、`registration-capabilities`、`position-labels`、`hours-submission`、`activity-window`、`event-category`（均已转发，见 §7.1） |
| 领域语义（本批新增，主代理已落地 + parity 测试） | `@njuredcross/shared/activity-capacity`、`activity-registration`、`activity-responsibility`、`activity-leave-attention`、`activity-final-hours`、`activity-change`、`blood-lifecycle`、`roster-review`、`registration-profile`（见 §7.2/§7.3） |
| 冻结类型 | `_activity/workspace-model.ts`：`CatalogEvent`/`DraftRecord`/`ActivityRow`/`WorkspaceCapabilities`/`ActivityDetailProps`。**主代理独占，A–E 只读** |
| URL 表格状态 | `tableStateOptions`（`web/lib/table-state.ts:26`，import `@/lib/table-state`）。**跨域共享，A–E 只读** |
| 图标 | `CONSOLE_ICONS` 索引，**渲染期不得调 `shellIcon()`** |

### 6.4 切片所有权（**互斥，可 5 人并行**）

| 切片 | 独占文件（可写） | 只读依赖 | 交付边界 |
| --- | --- | --- | --- |
| **A 目录与外壳** | `app/(console)/console/events/page.tsx`、`app/(console)/console/workflow/page.tsx`、`_activity/workspace.tsx`、`use-activity-workspace.ts`、`directory.tsx`、`directory-filters.tsx`、`activity-api.ts`、`activity-bits.tsx`、**`app/styles/console-activity.css`** | B 的 `detail.tsx`、C 的名单组件、D/E 的两个入口（按 §6.5 的 prop 契约挂进去） | 两条路由可寻址、过滤器进 URL、目录分组/周聚合/占用、resizer、首屏骨架、`?statistics=1` 分派 |
| **B 草稿与审批** | `_activity/detail.tsx`（替换契约桩）、`information-detail.tsx`、`draft-detail.tsx`、`draft-form.tsx`、`approval-detail.tsx`、`removal-dialog.tsx`、`change-request-drawer.tsx`、`role-settings-drawer.tsx`、`source-intake-drawer.tsx`、`draft-api.ts` | A 的 shell、`workspace-model.ts`、主代理的 `uncertain-action.ts`、C 的 `useAdminInformationDrawer`、D/E 的两个入口、shared 校验符号 | 八分支路由（1/7 委托 D/E）、草稿两层校验、预览→确认→提交、回收/恢复/复制/删除的 pending 语义、权限配置与源表接入 |
| **C 名单与时长** | `_activity/registration-detail.tsx`、`running-detail.tsx`、`final-hours-detail.tsx`、`statistics-view.tsx`（替换契约桩）、`contact-drawer.tsx`、`admin-information-drawer.tsx`（替换契约桩）、`roster-api.ts`、`hours-preview.tsx`、`charts.tsx` | A 的目录刷新回调、主代理的 `uncertain-action.ts`、`workspace-model.ts` | 报名名单增量刷新与批量、初审整份提交、终审/补录/入账、二进制导出、通知信息 Drawer、统计子视图 |
| **D1 历史工作区（分支 7 壳）** | `_activity/legacy-detail.tsx`（替换契约桩）、`blood-week-picker.tsx`、`legacy-api.ts` | A 的 `useActivityWorkspace()`（`rows`/`activityConfig`/`isBloodRow`/`scheduleRootOf`/`history`/`shanghaiToday`/`select`/`setLeaveGuard`）、**E 的 `service-records.tsx`/`hours-embed.tsx` 及其 handle**、D2 的名单与面板、`workspace-model.ts`、shared `blood-lifecycle`/`schedule-board-layout` | `legacyActivityWorkspace`（488 行）：周切换、`?scheduleTask=checkins\|hours`、`bloodBoard` 组装、**聚合 E/D2 子组件的离开守卫**（照 `registry:83` 口径） |
| **D2 献血车名单与面板（分支 7 内层）** | `_activity/legacy-roster.tsx`、`legacy-roster-management.tsx`、`publication-panel.tsx`、`date-time-field.tsx` | A 的目录刷新回调、D1 的 `BloodBoard`/周选项、主代理的 `uncertain-action.ts`、shared `roster-review`/`registration-profile`/`blood-lifecycle` | `activity-legacy-roster.js`（190 行）+ **`pages/activity-management.js`（561 行，rosterPanel/publicationPanel）**：`?rosterView=board\|list`、签到与时长补录、React 版 `enhanceDateTimeField` |
| **E 登记总表（分支 1）** | `_activity/registry-detail.tsx`（替换契约桩）、`service-records.tsx`、`hours-embed.tsx`、`registry-api.ts` | 同 D1（但**不依赖 D**） | `specialRegistryWorkspace`（84 行）+ `activity-service.js`（399 行）+ `hours-workspace.js`（316 行）：§3.5 四个端点、verify/return 批量、registry-end、xlsx 二进制导出 |

**⚠️ 第二波执行顺序：E 必须先于 D1/D2。**
`legacy-activity-workspace.js:16,:308` import 并调用 `serviceWorkspace` ⇒ **D1 依赖 E 的产出**，
反向不成立（分支 1 不传 `bloodBoard`，见 §6.5 契约 5）。体量上 D1+D2 ≈ 2×E，故拆两片并行。
E 落地前 D1/D2 只对着 §6.5 冻结的 `ServiceHandle`/`BloodBoard` 类型写，不得自行猜签名。

**冲突规避规则**：
`activity-api.ts` 只由 A 改；B/C/D/E 的新端点分别写进 `draft-api.ts` / `roster-api.ts` / `legacy-api.ts` / `registry-api.ts`。
`console-activity.css` 只由 A 改 —— B/C/D/E 需要新类名时**把类名与语义写进交接说明**，由 A 落地，
不得各自追加样式块。`ui/**`、`console/{chrome,gate,flash,todos,routes,use-media,console-link}.tsx`、
`lib/api.ts`、`lib/table-state.ts`、`_activity/workspace-model.ts`、`_activity/uncertain-action.ts`、`packages/shared/**` 五个切片都**只读**。

**主代理已落地的冻结件（A–E 只读，不得改写）**：
`workspace-model.ts`（类型）、`uncertain-action.ts`（§5.3 幂等 hook，B/C/D/E 共用）。
`useUncertainAction` 之所以由主代理实现而不是切片 B：它是最高优先级的安全语义，
四个切片都要用，交给任一切片都会让其他切片在落地前无法 typecheck。

**契约桩纪律**：下列 5 个文件由主代理预先落地为带 `// CONTRACT STUB` 标记的类型化占位，
只为让跨切片 import 从第一回合就能通过 tsc：

| 桩文件 | 替换者 | 冻结签名 |
| --- | --- | --- |
| `detail.tsx` | B | `ActivityDetail(props: ActivityDetailProps)` |
| `statistics-view.tsx` | C | `ActivityStatisticsView()`（无 props，自己读 URL） |
| `admin-information-drawer.tsx` | C | `useAdminInformationDrawer(): { open(event: CatalogEvent, onSaved: () => void): void }` |
| `legacy-detail.tsx` | D（第二波） | `ActivityLegacyDetail(props: ActivityDetailProps)` |
| `registry-detail.tsx` | E（第二波） | `ActivityRegistryDetail(props: ActivityDetailProps)` |

 owning 切片**必须整文件替换**并删掉该标记。主代理在提交前 grep `CONTRACT STUB`，**残留即不收**；
且 `/console/events`、`/console/workflow` 在全部切片验收通过前**不得**写进 `CONSOLE_MIGRATED_ROUTES`
（`console/routes.ts` 只由主代理改），所以占位永远不会到达用户。

**波次**：第一波 A/B/C 并行（分支 0a–6 完整实现，分支 1/7 先挂 D/E 的桩）。
第二波 D/E 在 A/B/C 落地后启动 —— 分支 7 的 `legacyActivityWorkspace` 还依赖
`activity-management.js`、`hours-submission-panel.js`、`blood-registration-board.js` 等
十余个原生模块，且与分支 1 共用 `activity-service.js`，必须等 C 的名单/时长组件就位才能复用而不是重写。

**`.form-workspace` 归属**：`ui/overlay/host.tsx:63` 在 `entry.workspace` 为真时挂该类，
目前 web 侧**没有任何调用方**设 `workspace: true`（已 grep 取证）。原生 `admin.css:1510-1565`
给它 `width:min(1120px,100vw)` + `.drawer__body{padding:0}` +  sticky 步骤导航 + 双栏布局。
它是活动创建/编辑抽屉的壳，**由切片 A 在 `console-activity.css` 里落地**，B 设 `workspace: true` 时生效。

### 6.5 跨切片冻结接口

类型已落地在 **`_activity/workspace-model.ts`**（主代理独占，A–E 只读）：
`CatalogEvent`、`DraftRecord`、`ActivityRow`、`WorkspaceCapabilities`、`ActivityDetailProps`。
`ActivityRow` 是 `records()` 两种行形状的并集（project 行 `activity-workspace-page.js:143-155`、
draft 行 `:161`），比早先草稿多出 `statusLabel/date/endDate/sessionCount`，`occupancy` 由 A 计算后附加。

```ts
// A 提供，B/C/D/E 消费（use-activity-workspace.ts）
function useActivityWorkspace(): {
  rows: ActivityRow[]; selected: string; select(id: string): void;
  refreshDirectory(): Promise<void>;      // 增量，不重挂详情
  capabilities: WorkspaceCapabilities;    // §3.1 合成规则
  refreshTodos(): void;
};

// 主代理已落地，B/C/D/E 消费（§5.3，uncertain-action.ts）
function useUncertainAction<T>(options: {
  confirmLabel: string;                   // 正常态文案
  uncertainTitle?: string;                // 缺省「操作结果待核对」；复制路径传「复制结果待核对」
  uncertainMessage?: string;              // 缺省「请点击核对操作结果。」；复制路径传「再次操作将核对原复制请求。」
  successTitle?: string;                  // 传了才发 success flash
}): {
  pending: T | null; busy: boolean; uncertain: boolean;
  confirmLabel: string;                   // uncertain 时自动变成「核对操作结果」
  run(makePayload: () => T, send: (p: T) => Promise<unknown>): Promise<boolean>;  // true 才允许关闭覆盖层
  reset(): void;
};
// requestId 由调用方在 makePayload 里 crypto.randomUUID() 生成；run 内部 `?? makePayload()`
// 保证重试复用同一个 pending 对象。pending 存在期间调用方必须 disabled 取消按钮，
// 并把 closeGuard 写成 () => !busy && !pending。

// B 提供，A 挂载（detail.tsx）——八分支路由，1/7 委托下面两个
<ActivityDetail row={ActivityRow} sequence={number} onDirectorySync={() => void refreshDirectory()} />

// D 提供，B 挂载（legacy-detail.tsx，分支 7）
<ActivityLegacyDetail {...ActivityDetailProps} />
// E 提供，B 挂载（registry-detail.tsx，分支 1）
<ActivityRegistryDetail {...ActivityDetailProps} />
```

D/E 的入口 props **与 `ActivityDetailProps` 完全一致**，B 直接展开传入，不要另加 prop。
需要目录刷新时调 `onDirectorySync()`；需要 pending 语义时用 B 的 `useUncertainAction`。

> **⚠️ 上面这句「不要另加 prop」已被 §6.6 契约 3 修订**（2026-12-12）。
> 依据是 C 落地后形成的既成惯例：`registration-detail.tsx:67`
> `export interface RegistrationDetailProps extends ActivityDetailProps { actionsNode?: ReactNode; … }`。
> **允许在自己文件里声明可选扩展**；`ActivityDetailProps` 本体仍冻结。

### 6.6 第二波（E / D1 / D2）冻结契约 —— 主代理裁定（2026-12-12）

来源：`/tmp/activity-legacy-deps.md` §6 的 12 条待冻结项，逐条裁定如下。
**新类型统一落在 `workspace-legacy-model.ts`（主代理独占，E/D1/D2 只读）**，
不改 `workspace-model.ts` 本体，避免扰动在途 A/B/C 的 tsc（NOTES §11.35）。

| # | 契约 | 裁定 |
| --- | --- | --- |
| 1 | `BloodWeekOption` | **冻结** `{ id: string; date: string; dates: string[]; archived: boolean }`。**只能由 A 从完整 `records()` 构造**，不得从单条 `row` 推导。生产者语义逐字照 `activity-workspace-page.js:452`：排班场次按 `special.rootId` 同根过滤，否则按 `source.kind==='generated_blood'`；`history` 决定 `stage==='已结束'` 取反。`archived = Boolean(config(item.event).bloodWeekArchive) \|\| item.stage==='已结束'`。**周一为周首、UTC+8 运算两侧必须一致**：`today` 用 A 的 `shanghaiToday()`（`use-activity-workspace.ts:219`），不得另写 `Date.now()+8*3600000` |
| 2 | `onWeekChange` | **冻结** `(id: string) => void`，映射到 A 的 `select(id)`。**不得 push 历史条目**（原生 `patchQuery` = `replaceState`） |
| 3 | `ActivityDetailProps` 不足 | **选「兄弟扩展」，照 C 的既成惯例**。`event/events/data` **不进 props**——各分支自取详情载荷（`registration-detail.tsx:142` 已是此形）。D1 声明 `LegacyDetailProps extends ActivityDetailProps`，E 声明 `RegistryDetailProps extends ActivityDetailProps`。**只有目录派生量进冻结本体**：`ActivityDetailProps` 追加三个**可选**字段 `weekOptions?: BloodWeekOption[]`、`onWeekChange?: (id:string)=>void`、`actionsNode?: ReactNode`（纯追加，A/B/C 现有代码不受影响）。**落地时机：A/B/C 全部交还所有权之后**，由主代理改 |
| 4 | `actionsNode` / `moreActions(row)` | **由 B 渲染并注入**（B 拥有详情工具条与行菜单），照 `registration-detail.tsx:69,849` 已落地的形状。D1/E 只把它当不透明插槽渲染，**不得自己造行菜单**。原生参照 `activity-workspace-page.js:457` |
| 5 | `BloodBoard`（双向） | **冻结** `{ view: 'board' \| 'list'; events: CatalogEvent[]; switcher?: ReactNode; weekPicker?: ReactNode }`。D1 组装并下传，E 的 `service-records.tsx`/`hours-embed.tsx` 接 `bloodBoard?: BloodBoard` 并把 `switcher`/`weekPicker` 当**不透明插槽**渲染。**必须可选**——分支 1 不传（`special-registry-workspace.js:37-39`）。`view` 来自 `?rosterView` |
| 6 | service/hours 生命周期 | **冻结 `forwardRef` handle**：`ServiceHandle { hasUnsaved(): boolean; isSaving(): boolean; discard(): void; focusWorkspace(): void }`；`HoursHandle` 同形去掉 `discard`。E 实现，D1 用 ref 聚合并接到 A 的 `setLeaveGuard`。**聚合口径逐字照 `special-registry-workspace.js:83`**：`isSaving = () => busy \|\| sub?.isSaving?.()`、`hasUnsaved = () => sub?.hasUnsaved?.() \|\| false` |
| 7 | `state` 归属 | 原生 `state` 是**按引用可变**（`registry:37-38` 写 `state.hours ||= {filter:'all'}`）。**React 侧改为父组件持有的受控状态**：D1/E 各自持有自己的 `state`，E 的子组件通过 `onStateChange` 回写，**禁止跨组件按引用改对象**（§4.1 禁模块级可变状态的同一条理由） |
| 8 | `onChanged` | D1 与 E **各自声明**，语义都是「子工作区落库后请父级刷新目录」⇒ 统一收敛到已有的 `onDirectorySync()`，**不新增第二个同义回调** |
| 9 | URL 词表 | 补齐 §2.5/§2.6 缺的 `hoursView`；`rosterView`/`scheduleTask` 沿用。一律 `tableStateOptions`（`lib/table-state.ts:26`）的 `replaceState` 口径，非法值回落缺省、缺省不写 URL |
| 10 | canonical `eventBase` | 原生有**三副本**。裁定：**`roster-api.ts:386 readActivityDetail(eventId,{fresh})` 为唯一权威详情读取器**（它已支持 `fresh`，C 已在用）。D1/E **只读 import**，不得再写第四份。`draft-api.ts:209` 的同名简化版（无 `fresh`）记为**技术债**，B 交还所有权后由主代理收敛 |
| 11 | CSS 类名 | D1/D2/E 的新类名一律**交接给 A**（§6.4 冲突规避规则不变），写进 `/tmp/activity-css-d1.md` 等交接文件，不得自行追加样式块 |
| 12 | 转发批次 | 批准 `blood-points` + `registration-leave` **同批**、`result-mail`；扩展 `special-activity`→`registryHours`、`activity-taxonomy`→`ACTIVITY_TAG_GROUPS`/`ACTIVITY_FEEDBACK_CHOICES`。**`pages/activity-service.js` 与 `pages/activity-management.js` 一律不转发**（前者 `:398 return node`，后者 DOM 面板）。§7.4「禁止转发 `console/pages/` 纯导出」的先例问题**维持禁令**：`pages/` 是页面层，转发它会把 DOM 依赖悄悄拖进 shared；纯语义请先下沉到 `public/app/shared/` 再转发 |

## 7. 建议的 shared 转发（候选，**本规格不创建任何文件**）

### 7.1 已经存在的转发（**直接 import，不要重复提案**）

`packages/shared/src/` 现有 41 个入口，活动域需要的绝大多数**已就位**（各有 `types/*.d.ts`）：

`activity-workspace`、`activity-stage`、`activity-management`、`activity-running`、`activity-projects`、
`activity-taxonomy`、`activity-calendar`、`activity-window`、`activity-presentation`、`activity-status`、
`activity-row-labels`、`activity-emblem`、`special-activity`、`schedule-board-layout`、
`registration-capabilities`、`position-labels`、`hours-submission`、`event-category`、
`console-sections`、`format`、`status-tone`、`themes`、`telemetry`、`icon-paths`。

例：`packages/shared/src/activity-workspace.js:14-28` 已转出
`WORKSPACE_CATEGORIES/WORKSPACE_REGIONS/WORKSPACE_STAGES/isWorkspaceNoticeAuto/normalizeWorkspaceDraft/
syncWorkspaceNotice/workspaceCategories/workspaceDraftErrors/workspaceNotice/workspacePermissions/
workspaceResponsibleIds/workspaceReviewerIds/workspaceStage`；
`schedule-board-layout.js:8-11` 已转出 `scheduleBoardLayout/scheduledSession`。
**除 `activity-stage/telemetry/themes/status-tone` 外一律走子路径**，不要从 barrel 取。

### 7.2 真正缺失的候选（6 个，全部已确认是纯模块）

| 候选源文件 | 导出符号与行号 | 谁需要 | 依赖 |
| --- | --- | --- | --- |
| `public/app/shared/activity-capacity.js` | `flexibleCapacity`（`:2`）、`activityRegistrationLimit`（`:9`） | `activity-information-preview.js:5`；Tier B 校验 `activity-workspace.js:54`、`:104`、`:116` | 无 |
| `public/app/shared/activity-registration.js` | `registrationCapacity`（`:3`） | `activity-workspace-page.js:10`、`activity-registration-workspace.js:11`（占用徽标与名额判定） | **依赖 `activity-capacity.js:2`**，必须同批转发 |
| `public/app/shared/activity-responsibility.js` | `eventResponsibleIds`（`:2`）、`canReviewActivityLeave`（`:7`） | `activity-workspace-page.js:27`、`activity-leave-review.js:2` | 无 |
| `public/app/shared/activity-leave-attention.js` | `positionLeaveSummary`（`:4`） | `activity-running-workspace.js:11` | 依赖 `activity-running.js`（**已转发**） |
| `public/app/shared/activity-final-hours.js` | `FINAL_HOURS_COLUMNS`（`:1`）、`FINAL_HOURS_INSTRUCTIONS`（`:4`）、`finalTrainingHours`（`:5`） | `activity-final-hours-workspace.js:6` | 无 |
| `public/app/shared/activity-change.js` | `isActivityChangeSupported`（`:1`）、`activityChangePatch`（`:9`） | `activity-change-editor.js:7`、`:9`（后者还**再导出**该符号） | 无 |

每个候选按既有范式落地：`packages/shared/src/<name>.js` 纯再导出 +
`packages/shared/types/<name>.d.ts` + `package.json` 导出条目 + parity 测试。
**本规格的 Agent 不创建这些文件**；由主代理决定批次与归属。

> **主代理已落地（2026-12-11）**：上表 6 个候选 + §7.3 的 3 个条件候选，共 **9 个入口**
> 全部就位（`src/` 转发 + `types/*.d.ts` + `package.json` exports + 两个 parity 测试文件
> `test/activity-capacity.test.mjs`、`test/activity-legacy-roster.test.mjs`）。
> `cd packages/shared && npm test` → **159 tests / 159 pass / 0 fail**。
> 切片直接 `import … from '@njuredcross/shared/<name>'`，**不要再提案、不要再建文件**。

### 7.3 条件候选（**已随 §1.5=(a) 裁定批准并落地**）

`blood-lifecycle.js`（`bloodConfig`、`generatedBlood`、`bloodWeekArchived`、`bloodAttendanceOpen`、`registrationIsHistorical`）、
`roster-review.js`（`rosterReview`、`reviewTokenDigest`、`decodeRosterResult`、`encodeRosterResult`、`rosterRow`、`publishedRosterRow`、`rosterMailKey`）、
`registration-profile.js`（`certificateStatus`、`registrationParticipant`）。
消费方：切片 D（献血车名单与历史兜底）、切片 E（`activity-service.js:3`、`hours-workspace.js:2`）。
三个入口的 `.d.ts` 与 parity 测试已就位，**直接 import**。

### 7.4 明确不可转发

| 模块 | 原因 |
| --- | --- |
| `public/app/shared/activity-region-tag.js` | NOTES §11.2 已列为不可转发（依赖 `core/dom`）。`activityRegionTitle` / `activityRegionTag` 的**文案**在 React 侧用 `ActivityRegion`（`_activity/activity-bits.tsx`）呈现 |
| `public/app/console/activity-directory-width.js` | 直接操作 DOM 与 `sessionStorage`；React 侧改写为 hook + CSS 自定义属性，**不转发** |
| `public/app/shared/telemetry-route.js` | 闭合词表，已由既有观测入口消费；本域不新增路由词 |
| 所有 `public/app/console/pages/activity-*.js` | 页面/覆盖层实现，含 DOM 与网络，一律**重写为 React**，只复用其语义与文案 |

## 8. 有意偏离（每条都给理由与用户可见后果）

| # | 偏离 | 理由 | 用户可见后果 |
| --- | --- | --- | --- |
| 1 | **不迁 `legacy-activity-workspace.js` 兜底编辑器**（`:445`、`:452`） |  brief 判定为死分支，但代码证明可达（§1.5）；在未裁定前不投入 | 落到兜底分支的历史活动只呈现只读信息 + `ErrorState`，**不能就地编辑**；需主代理裁定后补齐 |
| 2 | 不迁 `activity-center.js`（1115 行） | `REGISTRATION_ENTRY_FLAGS.unifiedWorkspace===true`（`registration-capabilities.js:2`）恒真，入口永不选它 | 无 |
| 3 | 新增 URL 过滤器 `q/stage/region/category` | Owner 要求筛选可寻址；原生搜索与阶段筛选只在内存 | 筛选可分享、可后退、刷新后保留；非法值**静默回落默认**而不是报错（§2.6） |
| 4 | 写成功后**增量刷新**而非整表重载 | §5.1；原生 `fresh()` 会清空选择并重建整表 | 明显更快，选择与滚动位置保留；若服务端投影不足，需点显式「刷新」兜底 |
| 5 | 通知信息编辑由 `openModal` 改 `openDrawer` | 冻结契约：Modal 只用于不可逆确认（§5.4） | 窄屏变成底部 Sheet；关闭前会拦未保存编辑（原生不会） |
| 6 | 不可逆确认用**专用 Modal**而不是 `confirmAction` | `confirmAction` 只返回 boolean，无法表达 pending / 「核对操作结果」/ 禁用取消（§5.3） | 网络不确定时按钮变成「核对操作结果」且取消被禁用，避免重复删除；视觉与 `confirmAction` 一致（同一 Modal 原语） |
| 7 | 预览环境隐藏「分类统计」入口 | 合成 ctx 无 `getEventAuthority`，`management-tools` 不返回 `activityStatistics`（§3.6） | 3121 上看不到统计入口；`?statistics=1` 深链给出可见错误态而非白屏；生产不受影响 |
| 8 | 目录宽度/滚动存 `sessionStorage` + 组件 state，不用模块级 Map | `refreshToken` 重挂 outlet 会让模块级状态失配（§5.5） | 刷新后仍记住宽度；**不同标签页之间不再共享**目录状态 |
| 9 | 首屏不依赖 `useMediaQuery`，指标不做 count-up | SSR 安全（hook 首帧返回 false）+ NOTES 冻结契约 | 首屏即最终布局，无宽度跳变、无数字滚动 |
| 10 | 不引入轮询 | 与原生一致，避免多 Agent 探针互相干扰 | 他人改动需显式刷新或待办提示才可见 |
| 11 | 不支持 `?view=` | 原生 URL 契约里没有该参数（§2.5） | 带 `view` 的旧链接参数被忽略，其余参数照常生效 |
| 12 | 二进制下载一律走 `requestBlob` | 唯一二进制入口，遥测 phase 为 `binary` | 文件名取自 `Content-Disposition`（含 `filename*=UTF-8''`），中文文件名正确 |
| 13 | 草稿/名单/变更端点拆成三个 API 模块 | 三切片并行且文件互斥（§6.4） | 无 |

## 9. 验收计划（只读半段 / 写半段分列）

### 9.0 前置条件与安全边界（**两个半段都适用**）

- 四个预览进程**已在运行**：合成 API `3121`、静态站 `3122`、morning 后端 `3301`、Next dev `3100`。
  **不得启动、停止或重启任何一个**；不得跑 `npm run build/dev/ci/check:web`。
- 取证身份：`curl -s -c /tmp/spec-cookies.txt 'http://127.0.0.1:3121/preview/account/admin'`（302 + Set-Cookie）。
  **绝不 POST 登录/登出，绝不切换预览账号** —— `signedIn` 与当前账号是
  `scripts/preview-workflow.mjs:303` 的模块级全局，切换会掀翻其它 Agent 正在进行的浏览器探针。
- **只读半段零 fixture 写入**；写半段必须**独占**合成后端（见 §9.2）。
- 合成 fixture **全在内存**（`scripts/preview-workflow.mjs:388`「Public discovery fixtures remain entirely in memory」），
  磁盘写入只可能落在 `.write-state/`（现有 `attendance-requests.sqlite`、`local-account-backups/`，
  以及按需出现的 `preview-mail-<pid>.json`，`:330`）。

### 9.1 只读半段（**可立即执行，零写入**）

**步骤 0 — 基线快照**

```bash
cd /Users/laurantwang/Documents/ChatGPT/NJURedCross-modernization
find .write-state -type f -exec shasum -a 256 {} + | sort > /tmp/spec-before-write-state.txt
git status --porcelain > /tmp/spec-before-git.txt
for p in catalog workspace-drafts workspace-drafts/capabilities management-tools; do
  curl -s -b /tmp/spec-cookies.txt "http://127.0.0.1:3121/api/volunteer/workflow/$p" \
    > "/tmp/spec-before-$(basename $p).json"
done
```

**步骤 1 — 浏览器只读巡检**（`http://127.0.0.1:3100`）
用 CDP/Playwright 的 `Network.requestWillBeSent` 收集 **method + url**，覆盖：

| 场景 | URL |
| --- | --- |
| 目录首屏、分组卡片、周聚合、占用徽标 | `/console/events` |
| 同一工作区别名 | `/console/workflow` |
| 四个过滤器逐个 + 组合 + 非法值 | `?q=…&stage=…&region=…&category=…`（§2.6 的 bogus 值全跑一遍） |
| 历史视图 / 回收站 | `?history=1`、回收站入口 |
| 八个详情分支各至少一条 | `?event=<id>`、`?draft=<id>`（分支覆盖见 §2.3） |
| 子场次深链归一 | `?event=<sessions[]._id>`（验证 `resolveSelection` 第 5 步） |
| 统计子视图 | `?statistics=1`（预期：入口隐藏 + 可见错误态，§3.6） |
| 只读覆盖层 | 活动信息预览 Modal、通知信息 Drawer（**只打开不保存**）、权限配置 Drawer（只读） |
| 目录宽度拖拽 + 双击复位 | 300 / 460 边界 |
|  inspector 详情 | ≥1241px 走列、≤1240px 走 Drawer |

**只读白名单（断言：所有 `/api/` 请求的 method ∈ {GET, HEAD}，且路径 ∈ 下表）**

```
catalog | workspace-drafts | workspace-drafts/capabilities | management-tools
workspace-drafts/{id} | workspace-drafts/{responsible-options,responsible-profile,project-people-options,role-settings}
events/{id}/{detail,information,workspace-content,registration-contact,admin-information,
             workspace-removal,workspace-restoration,running-review,final-hours,hours-posting,
             hours-supplement,schedule-total,registry,change-request,registration-export,
             final-hours-download,running-template,registry-export.xlsx}
registrations/{id}/{attendance-detail,photo}
mail-status | hours-supplement-directory | sources | activity-statistics | hours-sync
```

> **必须排除**：`_activity/activity-api.ts` 的 `readHoursPreview` 是 **POST（无副作用）**。
> 只读半段**不得打开时长预览抽屉**；该路径归入 §9.2 的「无副作用 POST」小节单独验。
> 二进制导出（`registration-export` / `final-hours-download` / `running-template` / `registry-export.xlsx`）
> 是 GET，但服务端会写审计（`workflow-api.js:338`）——**只读半段也不触发下载**，放到 §9.2。

**步骤 2 — 断言**

1. `POST/PUT/PATCH/DELETE` 计数 **= 0**（按 `/api/` 前缀过滤，排除 Next 自身资源）。
2. 应用 console 错误 **= 0**；应用 CSP 违规 **= 0**（`next-devtools` chunk 噪声按来源排除）。
3. 每个异步区域：首屏只出骨架一次；刷新失败时**保留数据 + 下方错误态 + 重试**（§5.1/§5.2）。
4. 陈旧响应：快速连续切换 5 个活动，最终面板必须等于最后一次选择（`detailSequence` 等价物）。
5. URL 双向：改过滤器 → URL 更新；直接改 URL → 视图更新；非法值回落默认且**不抛错**。
6. 焦点保持：目录增量刷新后，当前焦点卡片与滚动位置不变。

**步骤 3 — 逐字节比对（证明零业务写入）**

```bash
find .write-state -type f -exec shasum -a 256 {} + | sort > /tmp/spec-after-write-state.txt
diff /tmp/spec-before-write-state.txt /tmp/spec-after-write-state.txt   # 必须无输出
git status --porcelain > /tmp/spec-after-git.txt
diff /tmp/spec-before-git.txt /tmp/spec-after-git.txt                   # 必须无输出
for p in catalog workspace-drafts workspace-drafts/capabilities management-tools; do
  curl -s -b /tmp/spec-cookies.txt "http://127.0.0.1:3121/api/volunteer/workflow/$p" \
    > "/tmp/spec-after-$(basename $p).json"
  cmp "/tmp/spec-before-$(basename $p).json" "/tmp/spec-after-$(basename $p).json"  # 必须逐字节相同
done
```

内存 fixture 无法直接 hash，因此用**只读投影逐字节比对**作为等价证明：
catalog / drafts / capabilities / tools 四份 payload 完全一致 ⇒ 期间没有发生任何业务写入。
（catalog 含 `lazyDetails` 与稳定排序，实测可重复；若出现时间戳字段导致差异，
必须先证明该字段与写入无关，再改用规范化 JSON 比对，**不得**直接放宽断言。）

### 9.2 写半段（**需要独占合成后端，明确标注**）

> **执行门槛**：其它四个 Agent 的浏览器探针全部结束、且主代理确认 3121 可独占后才可执行。
> 仍然**不得切换账号、不得 POST 登录/登出**；所有写入只针对合成 fixture。
> 若无法独占，**跳过本节并如实报告未覆盖**，不要用只读结果冒充写验收。

| 流程 | 步骤 | 必须观察到的行为 |
| --- | --- | --- |
| 无副作用 POST | 打开时长预览抽屉（`readHoursPreview`） | 唯一允许的只读 POST；前后投影仍逐字节一致 |
| 二进制下载 | 报名导出 / 终审下载 / 初审模板 / 登记导出 | 走 `requestBlob`，文件名取自 `filename*=UTF-8''`，遥测 phase=`binary` |
| 新建草稿 → 保存 → 预览 → 确认 → 提交 | W1→W3→W4→W5→W6 | Tier A 错误**阻断保存**；Tier B 错误允许保存但阻断提交；文案与 §4.3 逐字一致 |
| 草稿核对 | 提交后处于 `submissionStatus==='pending'` | 只出现「核对结果」（W7），**没有提交按钮**（`:334`） |
| 复制 / 从活动复制 | W9 / W10 | 复用同一 `requestId`；不确定时 toast「复制结果待核对」 |
| 移入回收站 → 恢复 | `confirmAction` → W16/E16 → E18 | 确认文案逐字一致；恢复后目录增量出现该行 |
| 取消活动 / 结束项目 / 删除草稿 | E16 三模式、W11 | 三按钮布局；`sourceManaged` 时标题为「结束项目？」 |
| **不确定结果注入** | 用 CDP `Fetch.failRequest`/`Network.emulateNetworkConditions` 让上述写请求超时或返回 503 | 按钮变「核对操作结果」；取消 disabled；替代不可逆按钮隐藏；**再点一次复用同一 requestId**（抓包比对 body） |
| 明确 4xx | 注入 409 | pending 清空、`reportError`、允许重新发起 |
| 名单批量 | E20 / E24（>100 条分片） | 逐条成败混合呈现；跨项目选择被拒；**选择集不被清空** |
| 再次通知 | E21 预览 → 发送（>10 条分批） | 预览列出未核验邮箱；409 时保留已填内容 |
| 初审整份提交 | R1→R4→R5（≈384 条 / ≈90KB） | **一次性提交**，不得拆分；`previewToken` 只在 submit 出现 |
| 终审 / 补录 / 入账 | F1→F2→F3、R9→R10→R11、F7→F8 | `final-hours-export` body 只有 `token`；`hours-supplement-confirm` 只有 `rowId`；`admit` 原因 5–300 字 |
| 变更申请 | E33→E35→E34→E36 | `expectedDigest` 为 64-hex；`decision` 只用 `approve`/`return`；`return` 必填原因 |
| 通知信息 / 活动信息 Drawer | E11–E14 | 未保存关闭被拦；保存成功只 `markSaved()`；非超管访问 admin-information 得 403 → `ErrorState` |
| 权限配置 / 源表接入 | D8/D9、E30/E31 | `globalAdmin===true` 归一为 `roles:['R11']`；adopt 返回 201 |

写半段结束后**同样跑一次 §9.1 步骤 3 的比对**，但这次**预期会有差异**：
必须逐条解释每个差异对应哪一次授权写入，任何无法解释的差异都视为缺陷。

### 9.3 主题 × 视口溢出

5 个主题（porcelain 默认 / blueprint / botanic / atelier / archive）× 视口
**{360, 719, 720, 959, 960, 1240, 1241, 1440}**（720/960/1240 是契约断点，两侧各取一像素）×
{目录首屏, 报名名单表格, 初审表格, 终审表格, 草稿 Drawer, 通知信息 Drawer, 不可逆确认 Modal, 统计子视图}。

断言：`document.documentElement.scrollWidth <= window.innerWidth`；
`.wsmain` 是**唯一**滚动容器；表格横向溢出只发生在表格自身容器内；
Drawer 在 <720px 变 Sheet 且不遮挡底部安全区；Modal 在 360px 下按钮不换行溢出。
密度默认 `compact`，另验一次舒适密度。

### 9.4 遥测（成功 / 失败 / 超时 / 脱敏）

- 每个 `request<T>()` 在 `finally` 里**只报一个 `api` phase**；
  **不得**再包 `timeBrowserPhase(...,'api')`（会双计并把抛错标成 `network`）。
- 二进制下载 phase=`binary`，区分 `headersMs` 与 `durationMs`。
- phase 只允许 `api navigation session module render paint resource binary upload image`；
  路由词必须在 `public/app/shared/telemetry-route.js` 的闭合词表内。
- 四种路径各验一次：成功（200）、失败（403/404/409）、超时（注入延迟）、脱敏。
- **脱敏断言**：遥测与 console 输出中不得出现姓名、学号、邮箱、QQ 群号、邀请链接、
  照片 ID、账号 ID、`token`、`digest`、`requestId` 之外的业务标识；
  错误只带 `status/code/path`，不带响应体原文。

### 9.5 未决问题 → **主代理已裁定（2026-12-12）**

1. **§1.5 的死分支裁定 — 已结案：(a) 一并移植。** 见 §1.5。`legacyActivityWorkspace` 归切片 D（第二波），
   §7.3 三个条件转发已批准并落地。**不得用 `activity-center.js` 替代**（1115 行，死分支）。
2. **统计能力缺口 — 裁定：本轮不改合成 ctx，统计只验错误态。**
   理由不是省事：给 ctx 补 `getEventAuthority` 会改变**其它域**的能力门返回值，
   可能让已通过的验收（物资 47/47、community、outreach）失效，属地基改动，风险外溢。
   因此切片 C 按 §3.6 把 `activityStatistics` 当可选能力，`?statistics=1` 深链渲染可见 `ErrorState`
   （**不是空白、不是静默**），只读半段就验这条错误态。真实统计数据的验收推迟到活动域两波落地后，
   由主代理在**独立端口 + 独立 fixture 开关**下补 authority 再跑，不碰现有 3121/3123/3124 的语义。
3. **草稿 fixture 为空 — 裁定：同上，波次落地后再补，且必须带开关。**
   `GET workspace-drafts` 现返 `{ok:true,drafts:[],capabilities:{canSubmit:true}}`，
   只读半段覆盖不到草稿分支。切片 B 仍须**按构造正确**实现两层校验（§4.3）与预览→确认→提交，
   并在报告里明确标注「草稿分支未经浏览器验证」。主代理随后加**env 开关控制的**草稿 seed
   （默认关闭，不影响既有验收），再跑写半段。

## 10. 相邻但不在本规格内的路由

| 路由 | 原生入口与守卫 | 状态 / 为什么不在此规格内 |
| --- | --- | --- |
| `/console/data` | `public/app/main.js:202`，`requireConsoleScope('data')`，页面 `public/app/console/pages/data.js` | **web/ 下没有对应页面**。属数据域，需要独立规格；本域只在目录里保留跳转（`ConsoleLink` + `isConsoleMigrated` 判定为未迁移 → `leaveTo` 回原生） |
| `/console/calendar` | `main.js:196`，`requireConsoleSession` | **已迁移**（`_activity/activity-calendar-board.tsx` 等），不重复规格 |
| `/console/volunteers` | `main.js:198`，`requireConsoleScope('events')` | **已迁移**（`_activity/volunteers-board.tsx`），不重复规格 |
| `/console/overview` | `main.js:186`，`requireConsoleSession` | 已迁移 |
| `/console/admin`、`/console/audit`、`/console/feedback`、`/console/gallery`、`/console/messages` | 各自入口 | 已迁移，不重复规格 |
| `/console/settings` | `main.js:204`，守卫直接重定向 `() => '/console/admin?view=status'` | 只是重定向，无独立页面 |
| materials | `NAV_MODULES`（`shell.js:51`）指向 `materials.js` | **死条目**（NOTES §11.3），不迁 |
| reimbursements / outreach / community / showcase / agent / login | 各自页面 | 其它域；outreach 与 showcase 还持有全部 6 处原生对话框（§5.0），由各自的规格处理 |

**边界提醒**：本域只拥有 `console/events/`、`console/workflow/`、`console/_activity/**`
与 `web/app/styles/console-activity.css`（地基规格 §0 的所有权表）。
`console/calendar/`、`console/volunteers/` 虽同属活动域所有权，但**已迁移完成**，
本次不得改动；若实现中发现必须改，先回报主代理，不要顺手改。