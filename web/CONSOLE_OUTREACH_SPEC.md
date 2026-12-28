# CONSOLE_OUTREACH_SPEC — `/console/outreach` 域（管理端宣传管理）

主代理逐行核实 `public/app/console/pages/outreach.js`（2121 行）、`showcase.js`（495 行）、
`public/app/core/api.js:549-569,609-635`、`server.js` 的 outreach/showcase/media/tasks/skills 路由后写下。
**实现前必读 `NOTES.md` §3、§9、§10、§11.13、§11.19、§11.20 与 `CONSOLE_FOUNDATION_SPEC.md`。**
与原生冲突时以本文件为准，并在报告里说明偏离。

本域是**管理端最大的单页**（原生 2121 行 + 495 行 sibling），九个 tab。
拆成三个可并行切片：**pipeline（内容流水线）/ queues（审核队列）/ showcase（宣传展示）**。

---

## 0. 入口与路由语义

### 0.1 两条路由，同一个 scope

| 路由 | 原生注册 | guard | React |
| --- | --- | --- | --- |
| `/console/outreach` | `public/app/main.js:199` | `requireConsoleScope('outreach')` | `<ConsoleGate guard={{ scope: 'outreach' }}>` |
| `/console/showcase` | `public/app/main.js:200` | `requireConsoleScope('outreach')` | 同上 |

- 导航**只有一项**：`public/app/console/navigation.js:8`
  `{ path:'/console/outreach', label:'宣传管理', iconName:'megaphone', scope:'outreach', group:'业务模块', description:'投稿审核、排期与发布登记' }`。
- `navigation.js:22` 把 `/console/showcase` 与 `/console/showcase/*` 的**高亮归到 outreach 段**（注释在 `:21`）。
  React 侧沿用 `components/console/routes.ts` 的既有映射，**不要新增导航项**。
- 导航预取：`public/app/console/shell.js:39` `'/console/outreach': '/api/outreach/overview'`；
  模块表 `:52`、`VIEW_ROUTES.outreach` `:66`。
- 两条路由都 `export const dynamic = 'force-dynamic'`，页体 `'use client'`，
  外壳照 `app/(console)/console/reimbursements/page.tsx` 的 `ConsoleGate → ConsoleMeta → Suspense` 三层。

### 0.2 标题 / 面包屑 / 页头（逐字，不要改写）

| 面 | ConsoleMeta | 出处 |
| --- | --- | --- |
| outreach | `title="宣传管理" crumb="宣传管理"` | `outreach.js:2110-2111` |
| showcase | `title="宣传展示" crumb="宣传中心 · 宣传展示"` | `showcase.js:481-482` |

页内 `PageHead`（与 ConsoleMeta 是两件事）：

- outreach `outreach.js:2099-2104`：label `内容流水线 · 审核与排期`、title `审核内容，安排发布`、
  description `征集、审核、排期与发布结果登记在一条流水线上。外部渠道仍由人工确认发布，平台负责记录与追溯。`、
  action `公众端投稿页` → `/submit`（原生 `data-native`，React 用 `ButtonLink` + `isMigrated` 判定）。
- showcase `showcase.js:486-491`：label `宣传中心`、title `宣传展示维护`、
  description `把公众号文章半自动收进展示墙：粘链接 → 抓封面与正文图 → 落库；再对条目做分类、排序与上下架。`、
  action `公众端展示墙` → `/showcase`。
- 原生容器 class：outreach `:2098` `view wspad wspad--wide operations-module operations-outreach console-operations-redesign newsroom-desk`；
  showcase `:485` `view wspad wspad--wide`。React 只保留 `.wspad` 内容容器，
  `operations-*` / `newsroom-desk` 是原生样式钩子，**不复刻**（NOTES §11.8）。

### 0.3 九个 tab：`?tab=` 是唯一的路由级参数

`outreach.js:1024` 逐字：`let tab = context.query.get('tab') || 'board';`

| value | label（`:1031-1042`） | 切片 | 数据源 |
| --- | --- | --- | --- |
| `board` | 内容看板 | pipeline | `GET /api/outreach/overview` |
| `public` | 公众投稿 | pipeline | `GET /api/outreach/public-submissions` |
| `wishlist` | 任务发布 | queues | `GET /api/console/tasks/claims`（只取计数）+ `POST /api/console/tasks` |
| `tasks` | 发布排期 | pipeline | `GET /api/outreach/overview`（**同端点第二次全量读**，见 §5 D8） |
| `media` | 影像审核 | queues | `GET /api/console/media/picks` + `GET /api/console/media/deletes` |
| `skills` | 技能审核 | queues | `GET /api/console/skills` |
| `claims` | 任务审核 | queues | `GET /api/console/tasks/claims` |
| `showcase` | 宣传展示 | showcase | `GET /api/console/showcase/items` |
| `schema` | 数据结构 | queues | `GET /api/outreach/schema-preview` |

- `:2087` 未知 tab **静默回落 boardRegion**。React 保留回落，但要把规范化后的值 `router.replace` 写回 URL，
  否则地址栏与画面不一致（这是有意偏离，报告里写明）。
- `:1045-1056` 切 tab 必须 `patchQuery({ tab: value, submission: null, campaign: null })`
  ——**两个深链参数一起清掉**，并把一次性闸门置为已处理。
- `:2090` 工具条 = tab 控件 + spacer + `reloadAction(current, '刷新')`。
  React：`Segmented role="tablist" ariaLabel="宣传管理视图"` + `ReloadAction`（绑定当前 tab 的 region）。
- 九个 region 全部 `lazy: true`（`:1061,1262,1414,1468,1551,1590,1598,1703,1927`），
  只有当前 tab `ensureLoaded()`。**React 用 `AsyncRegion lazy` + 挂载即 `ensureLoaded`，不要预取九个端点。**

### 0.4 有意不进 URL 的状态

`:1025` `let presentation = 'list', stage = 'all';` —— board 的「任务列表 / 阶段看板」与六阶段筛选
**不写 query**（`:1193-1198` 只改本地变量后 `draw()`）。React 保持组件内 state，**不要新增 query 参数**。

public tab 的表格状态走 `tableStateOptions`（`:1377-1388`）：
`prefix: 'publicSubmissions'`、`sortKeys: ['title','category','signature','contact','status','submittedAt']`、
`clearTargets: ['submission','campaign']`。React 用 `DataTable` 的 `initialQuery` / `initialSort` / `onStateChange`，
持久化键名沿用 `publicSubmissions`；**清表格状态时必须同时清掉 `submission` / `campaign` 两个深链参数**。
其余 tab 原生没有持久化表格状态，不要自行加。

### 0.5 深链：各只触发一次

| 参数 | 生效 tab | 出处 | 命中 | 未命中 |
| --- | --- | --- | --- | --- |
| `?campaign=<id>` | `board` | `:1169-1189` | `shell.openInspector(item)` | `notify.warning('当前看板未找到对应内容', '记录可能已变化，或你暂时没有查看权限。')` |
| `?submission=<id>` | `public` | `:1316-1336` | 打开该投稿的审核抽屉 | 列表上方 **info notice**（不是 toast）：`当前投稿列表中没有找到这条记录。记录可能已变化，或你暂时没有查看权限。` |

两者都带 `!disposed` 前置条件与 `*TargetHandled` 一次性闸门。
React 用 `useSearchParams()` + `useRef` 闸门，**严禁在每次 render 重开抽屉/inspector**；
id 需 `trim()`，空串视为未命中。`/console/showcase` 无任何 query 参数。

### 0.6 showcase tab 与独立路由共用同一个组件

`:1589-1595` 原生把整页 DOM 塞进 asyncRegion：
`load: async () => (await showcaseAdminPage(context, shell)).node`，`render: (node) => [node]`。
**React 必须把 showcase 页体做成真组件 `<ShowcaseAdmin />`**，由 outreach 的 `showcase` tab 与
`/console/showcase` 路由共同渲染；不许返回 DOM 节点、不许 `dangerouslySetInnerHTML`。
`showcase.js:480-494` 的返回对象**没有 dispose**（原生缺陷），React 侧自己收 objectURL / 定时器。

---

## 1. 冻结共享层（一个切片独占，其余只 import）

### 1.1 文件所有权（**互不相交**，越界即冲突）

| 切片 | 独占文件 | 独占 CSS |
| --- | --- | --- |
| **pipeline**（兼共享层 owner） | `web/app/(console)/console/outreach/page.tsx`、`_outreach/api.ts`、`_outreach/model.ts`、`_outreach/bits.tsx`、`_outreach/dispatcher.tsx`、`_outreach/pipeline.tsx`、`_outreach/pipeline/**` | `web/app/styles/console-outreach.css` |
| **queues** | `_outreach/queues.tsx`、`_outreach/queues/**` | 无（只用 Tailwind 工具类） |
| **showcase** | `web/app/(console)/console/showcase/page.tsx`、`_outreach/showcase.tsx`、`_outreach/showcase/**` | 无（只用 Tailwind 工具类） |

`_outreach/` = `web/components/console/_outreach/`（私有目录，不生成路由）。

**注册表接线归主代理（2026-12-12 裁定，消除本文原有矛盾）**：
`dispatcher.tsx:100-112` 的 `OUTREACH_REGIONS` 目前把 wishlist/media/skills/claims/schema/showcase
六个 tab 映射到 `MigrationSeam`。`:89` 的注释说「后续切片把对应 `MigrationSeam` 换成自己的组件」，
但 §1.1 又把 `dispatcher.tsx` 判给 pipeline 独占 —— **queues 与 showcase 并行时两者都要改同一文件，必冲突**。
裁定：**两个切片都不许改 `dispatcher.tsx`**，只从自己的 `queues.tsx` / `showcase.tsx` 导出
`OutreachRegion` 兼容组件，并在报告里给出**逐行注册表替换清单**；由主代理串行落地这六行。
这与 `components/console/routes.ts` 只由主代理改是同一条纪律。
`OutreachRegionProps`（`:62-80`）是冻结 prop 契约，切片只 import 类型，不改分支。

**本域只有一张预接样式表**：`web/app/globals.css:41` 已 `@import './styles/console-outreach.css'`，
该文件当前是 6 行注释占位，归 **pipeline** 独占。
`globals.css` **没有**为 queues / showcase 预接第二、第三张表，而 `app/styles/**` 属共享地基（NOTES 开头清单），
所以这两个切片**只能用 Tailwind 工具类 + 原语 `className`**，不得新建样式表、不得改 `globals.css`。
确实需要自定义规则时，写进报告交主代理裁定，不要自行加文件。
`app/styles/outreach.css`（公众端宣传广场）与 `app/styles/showcase.css`（公众端展示墙）**都不属于本域**。

**任何切片都不许改**：`globals.css`、`app/styles/**`（pipeline 的那一张除外）、`components/ui/**`、`lib/**`、
`packages/shared/**`、`scripts/**`、`public/**`、`server.js`、`lib/attachment/**`、
`components/console/_reimbursements/**`、其他切片的目录。跨域只能 import。

### 1.2 `_outreach/api.ts`（pipeline 冻结，其余只 import）

唯一 HTTP 入口是 `@/lib/api` 的 `request<T>` / `requestBlob`（浏览器 only）。
**禁止裸 `fetch`**（原生 `outreach.js:1833` 就是反例，见 §5 D9）；
**禁止把 `request` 再包进 `timeBrowserPhase`**（会双计，NOTES §11.19）。

```ts
request<T>(path: string, options?: RequestOptions): Promise<T>
requestBlob(path: string, options?: RequestOptions): Promise<BlobPayload>  // { blob, disposition }
interface RequestOptions { method?; body?; form?: FormData; headers?; signal?; retryCsrf?; onProgress? }
class ApiError extends Error { status: number; detail: unknown; path: string; code: string; isConflict: boolean }
interface ErrorLike { message?; status?; isOffline?; isAuth?; isForbidden?; isRateLimited? }  // 没有 code
```

导出对象（命名冻结）：`outreachApi`、`taskQueueApi`、`skillQueueApi`、`mediaApi`、`showcaseApi`，
以及纯helper `opinionFilename(disposition, fallback)`、`resolveReviewCategory(chainCategory, incomingCategory)`、
`isLegacySource(item)`、`isArchiveRow(photo)`、`mediaThumbUrl(id)`、`mediaRawUrl(id)`。

### 1.3 端点全量表（路径逐字来自 `public/app/core/api.js`）

**通用约定**：本域**不涉及金额**（没有「分」）。时间字段一律 ISO 字符串或 `null`，展示走 `lib` 格式化。
`status` 是**中文枚举串**（`待人工发布` / `已发布` / `发布失败待重试` / `已退回` …）——
与 reimbursements 相反，这里服务端就是中文，**分支直接用中文串或 `chain` 布尔量，不要自造英文映射**。
例外：`decision` 英文 `approve|return`、`channel` 英文 `site|email|wechat|qq`、
`publishForm` **中文** `大推文|小绿书`。所有 id 入路径必须 `encodeURIComponent`。

#### outreach（`api.js:549-569`）

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| GET | `/api/outreach/overview` | `options.fresh` | `server.js:3275-3283`：`{ ok, stats{contentCount,planningCount,creativeCount,submissionCount,noticeCount,reviewPending,reviewApproved,reviewReturned,publicationPending}, campaigns[], notices[], sources[] }`；`notices` 是末 12 条倒序 `{type,title,status,group}` |
| GET | `/api/outreach/schema-preview` | — | `server.js:6197-6198`：`{ ok, mode:'dry-run', writes:false, tables[] }`；table 字段以消费端 `outreach.js:1559-1577` 为准：`{name,purpose,exists,columns[],matchedColumns[],missingColumns[],extraColumns[]}` |
| POST | `/api/outreach/reviews/:id` | legacy 单级审核 | **不要实现**。`api.js:552` 仍导出，但 `outreach.js` 全文零调用；v3 一律走 `/step`（`server.js:6723-6726` 注释：旧 `public-submissions/:id/review` 已移除，只写「审核状态」漏写层级/轨迹会让看板与审核链错位） |
| POST | `/api/outreach/reviews/:id/step` | 见 §2.3 | `server.js:6489-6503`：`{ ok, step, done, status, chain, delivered[], deliveryStatus, templateSync, message }`；400 `审核结果必须是 approve 或 return` |
| GET | `/api/outreach/reviews/:id/chain` | — | `{ ok, chain }`（`server.js:6345-6346`，消费 `outreach.js:761`），`chain` 形状见下 |
| POST | `/api/outreach/reviews/:id/opinion` | 见 §2.4 | **二进制 docx**，必须 `requestBlob` → `{blob,disposition}`（`api.js:564-566`） |
| POST | `/api/outreach/reviews/:id/opinion/resend` | `{ at }`（轨迹条目时间戳） | `server.js:6626-6632`：`{ ok, delivery, deliveryStatus, attempt, chain, message }` |
| GET | `/api/outreach/checklist` | — | `server.js:6330-6331` + `2119-2132`：`{ ok, checklist:[{id,kind,category,item,standard,order}] }`，按 `order` 升序、过滤 `启用==='否'`；读取失败 **503** `code:'outreach_checklist_unavailable'`（`server.js:2134`） |
| GET | `/api/outreach/assignees?category=<encoded>` | category 可空 | `server.js:6323-6327`：`{ ok, category, liaison, reviewer, directory[], categories: ARTICLE_CATEGORIES }`；`liaison/reviewer` 为 `{name,email,…}` 或空（消费 `outreach.js:568-569`） |
| GET | `/api/outreach/members?q=<encoded>` | 姓名或学号，**精确等值** | `server.js:6336-6342`：`{ ok, members[], truncated? }`，member 只含 `name/studentId/faculty/email`（`api.js:560`）；400 `请填写要检索的姓名或学号（不支持引号等特殊字符，最长 32 字）。` |
| GET | `/api/outreach/public-submissions` | — | `server.js:6694-6721`：`{ ok, stats{total,pending,approved,returned}, submissions[] }`，**最多 60 条**；行字段 `{id,title,category,articleCategory,kind,signature,excerpt(220字),content,contact,contactEmail,portraitConfirm,attachmentCount,status,submittedAt,review}`。**`contact`/`contactEmail` 已脱敏**（`maskedApplicant`/`maskedEmail`），不要当完整值回传 |
| GET | `/api/outreach/public-submissions/:id/attachments` | — | 消费端 `outreach.js:796-831`：`{ ok, attachments:[{id,filename,mimeType,size,uploadedAt,checksum}], links:{[id]:url}, storageConfigured }` |
| POST | `/api/outreach/publications/:id/schedule` | `{channel,publishForm,plannedAt,note}` | 200 `{ok,message,…}`；**409** `{ok:false,code:'outreach_not_fully_reviewed',message:'只有走完全部审核（当前 p/t 级）的内容才能排期',chain}`（`server.js:6646-6651`）；**400** `code:'publish_form_required'`（`:6664`）。服务端收 `body.publishForm ?? body.form`（`:6663`），**只发 `publishForm`** |
| POST | `/api/outreach/publications/:id/result` | `{status:'published'\|'failed',publishedLink,failureReason}` | `server.js:6687`：`{ ok, task, message }`；400 非法 status / failed 缺原因；404 `发布任务不存在` |

`campaigns[]` 元素（投稿来源，`server.js:3252-3269`）：
`{ id, type, kind, title, status, source:'公众端内容投稿', author, submittedAt, summary, authorization, reviewLevel, reviewTrail, publishForm, chain, review, publication }`。
历史来源（`planning:` / `creative:` 前缀，`outreach.js:65-67`）没有 `chain`，只有 `review`。
**`type` 是内容类型（文字稿件/文创设计），不是推文栏目**——见 §5 D1。

`review`：`{ decision:'approve'|'return', reviewer, note, reviewedAt } | null`。
`publication`（`server.js:2242-2257`）：`{ taskId, contentId, channel, publishForm, plannedAt, status, note, createdBy, createdAt, resultAt, publishedLink, failureReason, retryCount, resultBy }`。

`chain` = `reviewChainView`（`server.js:2176-2201`，**权威形状**）：
```
{ kind, kindLabel, status, category, categoryMissing, contentCategory, publishForm,
  passed, total, done, manualEditor: {name,studentId,faculty?,email?}|null,
  schedulable, canReturn,
  steps: [{ level, name, done, returnRounds, … }],
  current: { level, name, … }|null, assignees, trail: [{level,name,decision,at,note,reviewerName,checklist[],opinions[],delivery,manualEditor}] }
```
`kind`：`article`(2 级) / `design`(3 级) / `brief`(2 级)。`steps` 是权威，旧字段名 `chain.chain` 只作兜底（`outreach.js:288`）。

#### tasks / skills（`api.js:597-606`，实现于 `lib/attachment/tasks.js`）

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| POST | `/api/console/tasks` | `{title,description,type,stars,skillRequirement,skillRequirementOther,skillStars}` | `{ok,message,…}`；400 `{ok:false,code,message,errors[]}`（`tasks.js:572-579`） |
| GET | `/api/console/tasks/claims` | — | `tasks.js:526-531`：`{ ok, pending[], reviewed[], statuses }`；每条 claim 附 `task: taskPortalView|null`（任务被删则 `null`） |
| POST | `/api/console/tasks/claims/:id/review` | `{decision:'approve'\|'reject',note}` | `{ok,message,…}`；id 正则 `[A-Za-z0-9-]+`（`tasks.js:535`） |
| GET | `/api/console/skills` | — | `tasks.js:555-560`：`{ ok, queue[], reviewed[], levels }`；行附 `account,submitterName,submitterIsRealName`（`tasks.js:545-553`） |
| POST | `/api/console/skills/:id/review` | `{decision:'approve',level:1..5}` 或 `{decision:'reject',note}` | `{ok,message,…}` |

#### media（`api.js:609-625`，实现于 `lib/attachment/media.js:1411-1431`）

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| GET | `/api/console/media/picks` | — | `media.js:1400-1405`：`{ ok, queue[], total, libraries }`；行 = `mediaPortalView + {uploader,path}` |
| POST | `/api/console/media/picks/confirm` | `{ids:string[]}` | `{ok,message,confirmed[],failed:[{filename,reason}]}`（消费 `outreach.js:1948-1950`） |
| GET | `/api/console/media/deletes` | — | `media.js:1314-1322`：`{ ok, queue[] }`；行附 `uploader,path,center,activity,deleteReason` |
| POST | `/api/console/media/:id/delete-review` | `{decision:'approve'\|'reject'}` | `{ok,message}`；approve **真删云盘文件，不可恢复** |
| GET | `/api/console/media/:id/thumb` | — | 图片字节；缺图走 `sendThumbMissing`（`media.js:1480-1484`） |
| GET | `/api/console/media/:id/raw` | — | 原图字节，**上限 8MB**，超限 **413** `media_raw_too_large`（`media.js:1440-1456`） |
| GET | `/api/console/media/:id/link` | — | `{ ok, id, filename, link }`（`media.js:1499`），link 已过 `safeExternalUrl` |
| POST | `/api/console/media/:id/thumb` | **multipart**：`FormData.append('thumbnail', blob, 'thumb.jpg')`，走 `request({form})` | `{ok,…}`；CSRF 由域级前置统一校验（`media.js:1427`） |

#### showcase（`api.js:628-635` + `:944-946`，实现于 `lib/attachment/showcase.js`）

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| GET | `/api/console/showcase/items` | — | `showcase.js:267-274`：`{ ok, items[], total, groups, categories: SHOWCASE_GROUPS, libraries }`；按 `order` 升序、`createdAt` 降序兜底 |
| POST | `/api/console/showcase/extract` | `{links:string[],category,withBodyImages:boolean}` | `{ok,message,imported:[{title,group,hasCover,bodyCount}],failed:[{title,url,error}],skipped:number}`；400 `showcase_links_missing` / `showcase_category_invalid`；**413** `showcase_links_too_many`（>30，`:290-295`） |
| POST | `/api/console/showcase/manual` | `{link,title,coverUrl,category}` | `{ok,message}` 或 `{ok:false,message}`（**200 也可能 ok:false**，消费 `showcase.js:127-130`） |
| PATCH | `/api/console/showcase/items/:id` | `{showGroup?,order?,visible?}` | `{ok,message:'已更新。',patch}`；404 `showcase_not_found`；400 `showcase_category_invalid` / `showcase_order_invalid` / `showcase_patch_empty`（`:520-551`） |
| DELETE | `/api/console/showcase/items/:id` | — | `{ok,message:'展示条目已删除（Box 封面文件仍保留）。'}`；404 `showcase_not_found` |
| POST | `/api/console/showcase/batch` | **multipart**，`showcaseBatchUpload({category,files,onProgress,signal,timeoutMs})`（`api.js:944-946`） | `{ok,message,imported:[{title,group}],failed:[{title,error}]}` |

`items[]` 元素 = `showcaseFromRow(row) + rowId`（`lib/attachment/store.js:985-998`）：
`{ id, group, showGroup, title, link, coverPath, repoId, order, source, createdAt, rowId }`。
**没有 `hidden` / `visible` 字段**——这是 §5 D12 的静默数据损坏源。
`SHOWCASE_GROUPS = ARTICLE_CATEGORIES`（`store.js:232`），11 项。

### 1.4 `_outreach/model.ts`（pipeline 冻结）

常量**逐字照抄**，顺序不许改：

- `BOARD_COLUMNS`（`outreach.js:43-50`）六列 `collected/reviewing/returned/approved/scheduled/published`，
  label `已收集 · 待初审 / 审核中 / 待修改 / 已通过 · 待排期 / 待人工发布 / 已发布 / 失败`，
  tone `neutral/info/warning/success/info/accent`，`match` 谓词**优先看 `chain`，无 chain 才回落 `review`/`status`**。
- `CHANNELS`（`:36-41`）`site 平台页面 / email 校内邮件 / wechat 微信公众号 / qq QQ 群公告`。
- `CATEGORY_OPTIONS`（`:59-62`）**12 项**（11 栏目 + `文创设计`）。
- `PUBLISH_FORMS`：`大推文 / 小绿书`（`outreach.js:865-868`）。
- `DELIVERY_LABELS`（`:313-323`）九种，`[label, tone]`：
  `sent 邮件已发送 success` / `partial 部分送达（缺投稿人邮箱） warning` / `failed 发送失败（已进重试队列） danger` /
  `not_configured 邮件服务未配置 neutral` / `no_submitter 投稿人未留邮箱 warning` / `no_category 未登记推文栏目 warning` /
  `no_liaison 栏目无对接人 warning` / `no_recipient 无可用收件人 warning` / `digest 走每日汇总 neutral`。
  注意原生 tone 用 `danger`，React `BadgeTone` 是 `error`——**映射 `danger→error`，其余同名**。
- `TASK_TYPES`（`:1455`）`文字撰写/摄影摄像/平面设计/推文排版/现场执行/其他`。
- `STAR_LEVELS`（`:1456-1462`）1 了解 / 2 熟练 / 3 精通 / 4 能手 / 5 专家，含 hint 原文。
- `SKILL_NAME_FALLBACK`（`:1463-1464`）8 项；`SKILL_OTHER = '其他'`。
- `SHOWCASE_CATEGORY_FALLBACK`（`showcase.js:27-28`）11 项，**顺序与 `CATEGORY_OPTIONS` 不同**，不要合并成一个数组。
- `THUMB_BACKFILL_CONCURRENCY = 3`（`:1799`）、`THUMB_MAX_EDGE = 480` / `THUMB_QUALITY = 0.72`（`core/image-thumb.js:13-14`）。

类型（手写，不许 `any` 兜底）：`OutreachOverview`、`OutreachCampaign`、`ReviewChainView`、`ChainStep`、
`ReviewTrailEntry`、`DeliveryRecord`、`ChecklistItem`、`OpinionRow`、`ManualEditor`、`Publication`、
`PublicSubmission`、`SubmissionAttachment`、`AssigneePayload`、`SchemaTable`、`ClaimRow`、`SkillRow`、
`MediaPhoto`、`ShowcaseItem`、`ShowcaseListPayload`、`ReviewStepPayload`、`SchedulePayload`、`ResultPayload`。

### 1.5 `_outreach/bits.tsx`（pipeline 冻结，三个切片共用）

只放**跨切片复用**的小件，不放业务流：

- `DeliveryBadge({status})` —— `DELIVERY_LABELS` 查表 + `Badge`，未知值 `投递未记录 / neutral`（`:325-328`）。
- `StageBadge({item})` / `stageOf(item)` —— `BOARD_COLUMNS.find(match)`，回落 `item.status`。
- `CopyableId({value})` —— 原生 `copyableCode` 等价物（`components/ui` **没有**这个原语）。
- `useBlobDownload()` —— **优先 import** `@/components/console/_reimbursements/ledger/download`
  （已导出 `(blob, filename) => boolean`，自带 objectURL 回收与 unmount 清理）；
  该导出若被其 owner 改名，就在 `bits.tsx` 内实现等价物并在报告里列出。
- `DefinitionList` —— **import** `@/components/console/_activity/activity-bits` 的
  `DefinitionList({items: ([string, ReactNode]|null|undefined)[]})`（`:47`），不要自建第二份。

原生 `timeline()` / `openLightbox()` 在 `components/ui` 里**没有对应原语**：
时间线用 `Queue`/`QueueRow` 或自绘有序列表（pipeline 内部实现）；
图片灯箱按 NOTES §11.12 走 **modal kind**，参考 `_support/gallery-view.tsx:66` 的 `LightboxFigure`（只读参考，不许改）。

---

## 2. pipeline 切片

独占：`outreach/page.tsx`、`_outreach/{api,model,bits,dispatcher,pipeline}.tsx|ts`、`_outreach/pipeline/**`、
`app/styles/console-outreach.css`。负责 tab：**board / public / tasks**，以及三个抽屉 + 附件区 + 缩略图回填的**共享 hook**。

### 2.1 dispatcher（`outreach.js:1023-2108`）

- `useSearchParams()` 读 `tab`，非法值回落 `board` 并 `router.replace` 规范化（§0.3）。
- 一个 `setTab(next)`：写 URL（`tab` + 清 `submission`/`campaign`）、置一次性闸门、切 region。
- **overview region 提升到 dispatcher**（D8）：`useAsyncRegion({ load: ({fresh}) => outreachApi.overview({fresh}), lazy: true })`，
  board 与 tasks 共用；其余六个 tab 各自 `AsyncRegion lazy`。
- 工具条：`Segmented role="tablist" ariaLabel="宣传管理视图"` + `ReloadAction reload={当前region.reload} label="刷新"`。
- 页头 actions：`公众端投稿页` → `/submit`。

### 2.2 board（内容看板，`:1060-1258`）

- `AsyncRegion errorTitle="宣传内容无法加载"`，skeleton = `SkeletonMetrics count={4}` + `SkeletonRows count={6}`。
- 四个 `SummaryMetric`（`:1228-1231`，**不许 count-up**）：
  `内容资产 / stats.contentCount / 条`、`待审核 / reviewPending / 条 / tone=warning(>0)`、
  `已通过 / reviewApproved / 条`、`待人工发布 / publicationPending / 条 / tone=warning(>0)`。`MetricRow columns={4}`。
- neutral notice（`:1235`）：`来源：${sources.join('、')}。审核与排期记录保存在服务端本地，等正式宣传表结构确认后再迁移。`
- 阶段计数条（`:1236-1239`）：`<ol aria-label="宣传流水线各阶段计数">`，每列 `<b>{label}</b><span>{n} 条</span>`，**六列恒在**（含 0）。
- 有内容时左右分栏（`:1241-1249`）：主区 = 呈现切换 + 阶段筛选 + 内容；
  侧栏 `aria-label="审核规则"`，两节逐字：
  `审核链` / `文字 2 级、文创 3 级。退回修改同一级最多一次；末级通过后仍需人工确认渠道发布。`；
  `阶段口径` / `看板按真实审核链状态归类，列表与阶段计数保持一致；外部渠道发布由人工登记结果。`
- 无内容空态（`:1251-1255`）：icon megaphone、`还没有可审核的内容资产`、
  `策划案与文创征集会自动汇总到这里。公众端的新投稿会出现在「公众投稿」标签下。`
- 呈现切换（`:1198`）`Segmented role="radiogroup" ariaLabel="内容呈现"`：`list 任务列表` / `board 阶段看板`，默认 `list`。
- 阶段筛选（`:1193-1197`）`role="radiogroup" ariaLabel="内容阶段"`：`全部 ${campaigns.length}` + 六列 `${label} ${count}`，默认 `all`。
- 列表（`:1203-1210`）`DataTable`：`searchPlaceholder="搜索标题、投稿人或栏目"`、`searchKeys=['title','author','type']`、
  `getKey=item.id`、`onRowClick=showInspector`、`buildRowAction=` `查看内容`(secondary sm)。
  五列：`title 内容`(strong, clamp-2) / `author 投稿人` / `type 栏目` / `status 阶段`（`StageBadge`，值 `stageOf(item)?.label || item.status`）/ `submittedAt 提交时间`。
  **`type` 列的原生表头就是「栏目」而值是内容类型**——照抄表头（parity），不要自行改名，D1 只约束审核抽屉。
- 看板（`:1213-1220`）：六列，**空列不渲染**（`:1216` 注释：计数条已保留全部阶段），
  列头 `h2 label` + `Badge count tone`；卡片是 button：`<b>{title}</b>`、`{author} · {type}`、`{summary || '暂无摘要'}`(clamp-2)。
  筛选后 0 行 → `EmptyState` icon check、`这一阶段没有内容`、`选择其他阶段继续查看。`
- inspector（`:1066-1166`，`useConsoleChrome().openInspector`）：eyebrow `item.type`、title `item.title`；
  审核记录用 timeline，无记录时 info notice `这条内容还没有审核记录。审核结果保存在服务端本地记录中，与 SeaTable 原始内容隔离。`（`:1096`）；
  有 publication 时 `发布任务` 定义列表七行（`:1101-1110`）：任务编号 / 渠道 / 计划时间 / 状态 / 重试次数 / 发布链接(有则) / 失败原因(有则)。
  footer：`isLegacySource(item)` → info notice `此条目来自历史来源（策划案 / 纪念品大赛），未纳入 v3 多级审核，因此不提供审核入口。`（`:1116`）；
  否则 `重新审核`(有 review) / `开始审核`(无 review)，primary sm block icon eye → 审核抽屉。
  第二行：`创建排期` secondary sm clock（disabled 判据见 D7）、`登记结果` secondary sm send（仅有 publication 时）。
  两个按钮成功后都要 `closeInspector()` + `reload()`（`:1159`、`:1162`）。
- 深链 `?campaign=`：见 §0.5。

### 2.3 public（公众投稿，`:1261-1410`）+ 审核抽屉

列表：`errorTitle="公众投稿无法加载"`，skeleton `SkeletonRows count={6}`。
`DataTable` 六列（`:1361-1376`）：`title 标题`(strong) / `category 类型` / `signature 署名` / `contact 联系人` /
`status 状态`(`StatusFor`) / `submittedAt 提交时间`；`searchPlaceholder="搜索标题、类型或正文"`、
`searchKeys=['title','category','excerpt']`、`countLabel=n => `${n} 篇投稿``；
`onRowClick=openPublicReview`；`buildRowMenu`：`审核这篇投稿`(eye) / `复制投稿编号`(copy → `navigator.clipboard.writeText(row.id)`)。
表格状态持久化见 §0.4。空态（`:1338-1355`）：icon inbox、`还没有来自公众端的投稿`、
`同学在公众端「内容投稿」提交后会立即进入这个队列，并在通知中心标记为高优先级。`、action `查看公众端投稿页` → `/submit`。

**审核抽屉**（`openReviewDrawer`，`:89-780`）——本域最重的组件，`Drawer width={1120} workspace`（`:601-602`）：

- 两栏：左 `作品与来源`（h2）= meta 定义列表 + 正文 `content || '（无正文）'` + 附件区；
  右 `审核与处理`（h2），**顺序固定**（`:592-593`）：审核链 → 审核记录 → 当前投稿栏目 → 责任人 → 美编登记 → 预期发布时间 → 检查清单 + 修改意见 → `最终决策` + 决策切换 + 提示 → 审核意见。
- public 入口（`:1268-1285`）：eyebrow `公众投稿 · ${row.category}`，meta 七行：
  投稿编号(`CopyableId`) / 署名方式 / 联系人 `${contact} · ${contactEmail}` / 肖像授权 `已确认`|`未涉及/未确认` /
  附件 `${n} 个（见下方附件区）`|`无` / 提交时间 / 当前状态。
  `reviewFlow = { contentId: row.id, category: row.articleCategory || row.category }`（**兜底顺序不许反**，D1）。
- board 入口（`:1124-1135`）：eyebrow `${item.type} · ${item.source}`，meta 三行：投稿人 / 提交时间 / 授权状态 `item.authorization || '待核对'`；
  `reviewFlow = { contentId: item.id, kind: item.kind }`（**不传 category**）。
- 决策切换（`:131-139`）`Segmented ariaLabel="审核结果"`：`approve 审核通过` / `return 退回修改`，默认 approve。
  提示语（`:141-149`）逐字：
  approve 有清单 → `通过前须逐项确认全部检查项（已确认 ${checked.size}/${total}）；末级通过后进入渠道排期，仍需人工确认才对外发布。`
  approve 无清单 → `通过前须逐项确认全部检查项；末级通过后进入渠道排期，仍需人工确认才对外发布。`
  return → `退回后投稿人会收到《审核意见》邮件（正文 + Word 附件）；同一级最多退回一次，对方未收到可在下方审核记录中重发。`
- 审核意见 `Field name="note" multiline rows={4} placeholder="通过时可以留空；退回修改必须写明具体意见"`（`:101`）。
- 审核链（`:283-307`）：标题 `${kindLabel || '审核链'}（${passed}/${total} 级已完成）`；
  每级 `Badge `${level}. ${name}``，tone = `done||level<=passed ? success : current ? warning : neutral`，icon check/clock；
  `chain.done` → success notice `已完成全部审核，可以创建排期任务。`，否则 info `当前待「${current?.name || '—'}」处理。`
- 当前投稿栏目（`:586-590`）：`ReadonlyField label="当前投稿栏目"`，值见 D1；链未回来前**留占位**，不要先显示内容类型。
- 责任人（`:559-576`）：标题 `本次审核责任人（按栏目自动匹配）`，两行
  `对接人（初审）` / `审核人（终审）`，值 `${name}${email ? ' · '+email : ' · 邮箱未配置'}`，缺人 `未配置，暂停审核`；
  加载中 `SkeletonLine`；失败 → `ErrorState`（D10）。栏目变化要重新拉。
- 审核记录（`:347-401`）：标题 `审核记录（退回意见与邮件投递）`，空 `还没有审核记录。`；
  只取 `decision === 'return' | 'approve'` 的轨迹，**倒序**；每条 title `第 ${level} 级 · ${name || '审核'}`，
  badge `退回修改`(warning) / `通过`(success)；正文 `审核人：${reviewerName || reviewer || '—'}${checklist.length ? ` · 已确认 ${n} 项` : ''}`，
  note 按 `\n` 分段（空行用 `\u00a0` 占位），意见有序列表 `[${position || '未标注位置'}] ${problem}${requirement ? ` → ${requirement}` : ''}`；
  退回条目附投递结果 + 重发历史 `第 ${attempt || '?'} 次重发 · ${at} · ${DELIVERY_LABELS[status][0]}${by ? ` · ${by}` : ''}`；
  两个按钮：`重发意见邮件`(secondary sm send，title `重发同一轮意见，不改变审核状态，也不占用新一轮退回次数`) 仅退回条目、
  `下载意见 Word`(ghost sm download) 恒在。
  投递行（`:330-345`）：无 delivery → `投递结果未记录（该轮退回发生在本功能上线前，无法追溯是否送达）。`；
  有则 `DeliveryBadge` + `${at} · ${recipients.join('、')}`，失败追加 `未送达：${reasons.join('；')}`。
- 检查清单（`:165-256`）：标题 `审核检查清单`，副标题 `勾选即代表该项已确认合格；共 ${n} 项，分 ${g} 组。`；
  计数 `${done} / ${total}` + ` 项已确认`（全勾时 ` · 已全部确认`），`aria-live="polite"`；
  进度条 `role="progressbar" aria-label="检查项确认进度" aria-valuemin=0 aria-valuemax=n aria-valuenow=done`；
  批量按钮 `全部确认` / `清空`（ghost sm）；按 `category` 分组**保持服务端 order 顺序**，组头 `${category}` + `${groupDone}/${groupCount}`；
  每项 `Checkbox label={item.item} description={item.standard}` + 常驻标签 `已确认`（颜色+图标+文字三重信号）。
  **宽度/进度条走 `setCssVars`，不许 `style={{}}`**（NOTES §2、§11.11）。
- 修改意见（`:259-280`）：标题 `修改意见（选填，逐条填写；会写入《审核意见》Word 的意见表）`；
  每行 caption `意见 ${i+1}` + `删除`(ghost sm x)，三字段
  `位置`(placeholder `如：第 3 段 / 封面图`) / `问题描述`(`如：数据与活动记录不一致`) / `修改要求`(`如：改为 120 人，并补一句说明`)；
  末尾 `添加一条意见`(secondary sm plus)。提交时过滤掉三字段全空的行（`:724`）。
- 美编登记（`:451-557`，**仅 `chain.kind === 'article'`**）：
  初审（`current.level === 1`）→ `Field label="美编登记（初审含美编招募）" name="editorQuery"` + `查找成员`(secondary sm search) + `清除`(ghost sm x)；
  Enter 触发检索；空值 `setError('请输入姓名或学号')`；检索中 `检索中…`；
  查无此人 → `memberLookupHint` 的 warning notice（两种文案见 §7）；唯一命中自动选中；同名多人 → 横向可滑卡片按学号选人；
  `truncated` → `结果较多，只显示前 ${n} 条；直接填完整学号可一步定位。`；检索异常 → warning notice `名册检索失败，请稍后重试。`
  非初审 → 只读 `美编（初审登记）`，值 `${name} · ${studentId || '学号未登记'}${faculty ? ' · '+faculty : ''}`，
  未登记时逐字 `初审时未登记——终审建行会缺美编姓名/学号，请退回让对接人补登记。`
- 预期发布时间（`:117-121`、`:440-449`）：`Field label="预期发布时间" type="date" required hint="终审通过后自动写入「新媒体审核表」的「预期发布时间」列。"`，
  **仅 article 且 `current.level === chain.total` 时可见**。
- footer（`:604-614`）：`生成意见 Word`(secondary download，仅 `reviewFlow && reviewFlow.isSubmission !== false`) + spacer + `取消`(ghost) + `提交审核结果`(primary check)。
- **校验顺序**（`:664-717`，不许重排）：
  ① `reviewFlow && (!chain || (approve && !checklist.length))` → `审核链或检查清单尚未就绪，请刷新或联系管理员配置。`
  ② article 初审 approve 且 `!manualEditor?.studentId` → `请先检索并选中美编（初审含美编招募），再提交通过。` + shake
  ③ article 终审 approve 且日期空 → `终审通过前必须填写预期发布时间` + shake
  ④ approve 且有未勾项 → `还有 ${n} 项未确认合格（如「${missing[0].item}」）。请逐项打勾确认，或改选「退回修改」。` + shake
  ⑤ return 且 note 空 → `退回修改必须填写审核意见` + shake
  ⑥ return 且 `!chain.canReturn` → D6 的逐字长文案 + shake
- 提交 body（`:720-727` → `:1137-1142` / `:1289-1308`）：
  ```json
  { "decision": "approve|return", "note": "trim", "expectedLevel": "chain.current.level",
    "manualEditor": { "name": "…", "studentId": "…" } | null,
    "expectedPublishDate": "YYYY-MM-DD" | "",
    "opinions": [{ "position": "…", "problem": "…", "requirement": "…", "fixed": false }],
    "checklist": [{ "id": "…", "category": "…", "item": "…", "standard": "…", "checked": true }] }
  ```
  **checklist 只含已勾选项**（D2）。成功后：board 入口 `closeInspector()` + `reload()` + `refreshTodos()`；
  public 入口 `reload()` + `refreshTodos()`（**不关 inspector**，原生如此）。
  语气按 D5。失败：`ApiError && (status===400 || isConflict)` → `noteField.setError(message)` + shake；否则 `reportWriteFailure(…, '审核未完成')`。
- 意见 Word（`:631-662`）：body `{ level: chain.current?.level || chain.total || 1, levelName: chain.current?.name || '', decision, note, checklist: 全量+checked, opinions: 过滤空行 }`；
  `requestBlob` → `useBlobDownload(blob, opinionFilename(disposition, `审核意见-${title}.docx`))`；成功 `审核意见已下载 / 可直接回传给投稿人。`；失败 `意见 Word 未生成`。
  历史条目下载（`:416-437`）用 `entry.level/name/decision/note`，checked 由 `entry.checklist` 的 id 集合还原，fallback 文件名 `审核意见-${level}-${title}.docx`。
- 重发（`:403-414`）：`resendOpinion(contentId, { at: entry.at })` → 用响应 `chain` 覆盖本地链并重渲染；
  `deliveryStatus === 'sent'` → success `退回意见已重发`，否则 warning `重发未成功`，message 取服务端。
- 草稿守卫（`:617-629`）：`readFields: () => [{ note }]`、
  `readExtraState: () => ({ decision, checked: [...checked].sort(), opinions: [{position,problem,requirement}] })`、`isBusy: () => submitting`。
  成功后 **`markSaved()`**（D11）。

### 2.4 排期抽屉（`:859-946`）

`Drawer width={480}`，eyebrow `发布排期`、title `item.title`、description `${item.type} · ${item.source}`。
body：`发布形式（必选）` + `Segmented ariaLabel="发布形式"`（`大推文` / `小绿书`，默认 `item.publishForm || '大推文'`）+ 提示语（`:874-878`）：
小绿书 `小绿书走「对接人初审 → 审核人终审」两级审核，篇幅短、以图文卡片为主。`；
大推文 `大推文走常规两级审核，正文与排版完整。发布形式会写入任务，便于统计。`
然后 `发布渠道`（`Field options=CHANNELS`，默认 `site`）+ `计划发布时间`（`type="datetime-local" required`）、
`发布备注`（multiline rows 2，placeholder `需要配图、需要负责人确认文案等`）、
`Checkbox name="manual" label="我理解平台不会自动向外部渠道发送" description="排期只会创建一条「待人工发布」任务。实际发布仍由运营同学在对应渠道完成，并回到平台登记结果。"`。
footer：spacer + `取消`(ghost) + `创建排期任务`(primary clock)。
校验：日期空 → `请选择计划发布时间` + shake；未勾选 → shake + warning `需要确认发布方式 / 请确认外部渠道仍由人工发布。`
body：`{ channel, publishForm, plannedAt: new Date(value).toISOString(), note: trim }`（D3）。
成功 `排期任务已创建` + `payload.message`，关抽屉 + `onDone()`；400/409 → `plannedField.setError(message)` + shake（**409 也走这里**）；其余 `排期未创建`。
守卫 `readExtraState: () => ({ publishForm })`、`isBusy`；成功后 `markSaved()`。

### 2.5 结果抽屉（`:948-1018`）

`Drawer width={480}`，eyebrow `发布结果登记`、title `item.title`、
description `${publication.channel} · 计划 ${fullDateTime(plannedAt)} · 已重试 ${retryCount || 0} 次`。
`发布结果` + `Segmented ariaLabel="发布结果"`：`published 已发布` / `failed 发布失败`，默认 published；
`发布链接`（placeholder `https://…`，hint `记录对外可访问的地址，便于日后核对。`，failed 时隐藏）、
`失败原因`（multiline rows 3，placeholder `例如：公众号素材未通过审核、群公告被限流`，published 时隐藏）、
warning notice `发布失败时，可重新登记发布结果。`
校验：failed 且原因空 → `发布失败必须填写原因` + shake。
body：`{ status, publishedLink: trim, failureReason: trim }`。成功 `结果已登记` + message；
**补 D15 的 inline 分支**；守卫 `readExtraState: () => ({ status })`，成功后 `markSaved()`。

### 2.6 tasks（发布排期，`:1413-1450`）

**派生视图，不独立请求**（D8）：`overview.campaigns.filter(i => i.publication)`。
`errorTitle="发布任务无法加载"`，skeleton `SkeletonRows count={5}`。
空态：icon send、`还没有发布任务`、`为审核通过的内容安排渠道和发布时间。`、action `前往内容看板`(primary) → **`setTab('board')` 必须写 URL**（D14）。
`DataTable` 六列：`title 内容`(strong) / `channel 渠道`（`Badge` 取 `CHANNELS.label`，tone info）/
`plannedAt 计划时间`(caption) / `status 状态`(`StatusFor`，`sortable:false`) / `retry 重试`(align right，值 `retryCount || 0`) /
`actions 操作`(`sortable:false, tight`，`登记结果` secondary sm check → 结果抽屉，`onDone: reload`)。
`searchPlaceholder="搜索内容或渠道"`、`countLabel=n => `${n} 个发布任务``。

### 2.7 附件区（`:785-854`，public 审核抽屉内）

标题 `附件（${submission.attachmentCount ?? 0}）`；抽屉打开即懒加载 `submissionAttachments(id)`，
加载中两条 `SkeletonLine`；失败 → `ErrorState` + 重试（D10，原生是 caption+重试按钮）。
空 → neutral notice `这篇投稿没有附件。`；`storageConfigured === false` → warning
`对象存储未配置，下载链接暂不可用；文件名、校验与上传记录仍可核对。`
每行：mime 图标（image/camera/file）、`filename`、
`${mimeType || '未知类型'} · ${bytes(size)} · 上传于 ${fullDateTime(uploadedAt)}`、
有 checksum 时 `SHA-256 ${checksum.slice(0,16)}…`；
操作：`预览`(ghost sm eye，仅 `image/*` 且有 link → **modal kind 灯箱**，NOTES §11.12)、
`下载`(secondary sm download，`<a target="_blank" rel="noopener">`，D17)。

### 2.8 缩略图回填 hook（`:1785-1923`，pipeline 实现，queues 的 media 消费）

导出 `useThumbBackfill()`：返回 `{ thumbSrc(photo), onThumbError(photo), dispose() }` 与 `MediaThumb`/`MediaPreview` 组件。
冻结要点：3 路并发（`:1799`）；`isArchiveRow` 直接占位不排队（`:34`、`:1826`、`:1881-1883`）；
原图一到就先贴 objectURL，压缩上传后台继续（`:1844-1845`）；`makeThumbnail` 压不出就保留原图预览（`:1848`）；
回存成功后**预加载**正式地址 `${thumbUrl(id)}?v=${Date.now()}`，`onload` 再换 src 并回收 objectURL（`:1851-1858`）；
回收延迟 1000ms（`:1819`）；413/404 标记已处理不再排队（`:1834-1838`）；
全部状态 per-mount（D16）；`MediaPreview` 的按钮文案 `下载压缩包`(archive) / `查看原图`，
caption `压缩包不支持在线预览，请下载后解压查看。` / `预览为压缩图，确认光影与构图建议看原图。`（`:1917-1921`）。

---

## 3. queues 切片

独占：`_outreach/queues.tsx`、`_outreach/queues/**`。负责 tab：**wishlist / skills / claims / media / schema**。
只 import §1 冻结层与 `components/ui/**`（**不得 import pipeline 内部文件**，缩略图 hook 从 `_outreach/bits.tsx` 取）。
全部用 Tailwind utilities + 现有 token 类，**不新建样式表、不改 `globals.css`**（§1.2）。

### 3.1 wishlist（任务发布，`:1467-1547`）

- `AsyncRegion lazy skeleton={SkeletonRows count={5}} errorTitle="任务发布页无法加载"`，load = `tasksApi.claims()`。
  **D19：wishlist 与 claims 打的是同一个 `GET /api/console/tasks/claims`**（`:1471` 与 `:1706`）。
  冻结做法：在 `queues.tsx` 里建**一个** claims region，两个 tab 共用其 data + reload，切 tab 不重复请求。
- Panel：eyebrow `心愿清单`、title `发布任务`、
  description `成员会在「宣传广场 · 任务申领」里看到这些任务并申领；申领后仍需你在「任务审核」里通过，才算正式接单。`
  actions：`Badge icon="inbox" tone={open?'warning':'neutral'}` `待审核申领 ${open} 条`。
- 表单（两列 + 单列交替，顺序固定）：
  | 字段 | name | 约束 |
  | --- | --- | --- |
  | `任务标题` | `task-title` | required, maxLength 60, placeholder `如：秋季急救培训现场摄影`, hint `一句话说清要做什么` |
  | `任务类型` | `task-type` | `SelectMenu options=TASK_TYPES`（value=label） |
  | `星级要求（发布人自评）` | `task-stars` | 首项 `（自评星级）` value `''`；其余 `${level} 星 · ${label}（${hint}）`；hint `1 星=了解即可，5 星=需要专家级成员` |
  | `技能要求` | `task-skill` | required，首项 `（选择所需技能）`；其余 `SKILL_NAME_FALLBACK`；hint `与成员技能认证同一套字典；选「其他」可手填。` |
  | `技能名称（其他）` | `task-skill-other` | maxLength 30，placeholder `请填写技能名称`，**仅当技能要求 === `其他` 时渲染** |
  | `所需技能星级` | `task-skill-stars` | required，首项 `（选择所需星级）`；其余 `${level} 星 · ${label}` |
  | `任务说明` | `task-desc` | multiline rows 3, maxLength 400, placeholder `做什么、什么时候、交付什么` |
- 提交按钮 `发布任务`(primary icon send)，footer 行尾 spacer。
- **校验顺序与语气**（`:1510-1513`，逐字保留）：
  ① title 空 → `titleField.setError('请填写任务标题')` + shake；
  ② skillRequirement 空 → warning `请选择技能要求` / `任务需要标注所需技能方向。`；
  ③ 其他且 other 空 → warning `请填写技能名称` / `选择「其他」时需手动填写。`；
  ④ skillStars 空 → warning `请选择所需技能星级` / `任务需要标注要求的星级。`
  （②③④ 是 toast 不是 inline，照抄；不要"顺手统一"成 inline。）
- body：`{ title, description, type, stars: Number(...)||0, skillRequirement, skillRequirementOther: 非其他时 '', skillStars: Number(...)||0 }`。
- 成功：success `任务已发布` / `res.message || title`，**清空全部七个字段**（含隐藏 other）+ `reload()`；
  失败：`ApiError` → warning `发布未成功`，否则 `reportWriteFailure(…, '发布失败')`。
- 尾注 caption faint：`历史上已有 ${reviewed} 条申领被处理过；发布与审核记录都会写进审计日志。`
- 表单**不在 Drawer 内**（原生是页面内 Panel），因此**不加 draft guard**；但离开 tab 会丢草稿——
  冻结：wishlist 表单状态提升到 `queues.tsx`（切 tab 不卸载），避免 D11 类丢稿。

### 3.2 skills（技能审核，`:1597-1699`）

- region：`skeleton = SkeletonMetrics count={2} + SkeletonRows count={5}`，`errorTitle="技能审核队列无法加载"`，load = `skillsApi.queue()`。
- 待审核块：`h3 技能待审核` + `Badge icon="star" tone={n?'warning':'neutral'}` `${n} 条待审核`；
  caption faint `成员在会员中心提交技能（说明必填）。通过时确认最终星级，系统会把该账号的技能星级更新为其已通过技能的最高星。`
- 待审核 `DataTable` 六列：`name 技能`(strong) / `softwares 常用软件`(join `、` 或 `—`, sortable:false) /
  `submitterName 提交人`（主行 `submitterName || account || '—'`，`submitterIsRealName && account` 时副行显示 account；排序值 `submitterName || account`）/
  `selfStars 自评星级`(Badge `${n} 星` neutral icon star, sortable:false) / `description 说明`(clamp-2, sortable:false) /
  `submittedAt 提交时间`(caption)。`searchPlaceholder="搜索技能或提交人"`、`countLabel=n=>`${n} 条待审核``。
- 空态：icon star、`没有待审核的技能`、`成员在会员中心提交技能后会出现在这里。`
- inspector：eyebrow `技能审核`、title `row.name`、subtitle `submitterName || account || '—'`；
  `DefinitionList`：自评星级 / 常用软件（空 `（未填）`）/ 提交时间 / 往期作品链接（`row.proof ? CopyableId : '（未提供）'`）/ 技能说明；
  footer：`驳回`(secondary sm) + `通过并定星`(primary sm)。
- **两个 prompt 的替换（§5.0 第 1、2 行）**：
  - 驳回 → `requestText({ title: `驳回技能「${skill.name}」`, description: '请写明原因：', label: '驳回原因', required: true, maxLength: 500 })`；
    `null` 直接返回；空串 → warning `需要填写驳回原因` / `skill.name`（**保留原生这条二次校验**，因为 `requestText` 的 required 只在抽屉内提示）。
    body `{ decision:'reject', note: trim }` → success `已驳回` / `res.message || skill.name`。
  - 通过定星 → **不是自由文本**：用 `Drawer width={420}` + `Field label="最终星级" options=1..5`（默认 `skill.selfStars || 3`）
    + caption `自评 ${selfStars} 星，通过后账号技能星级取已通过技能的最高星。`，footer `取消` / `确认定星`(primary)。
    校验 `1 <= level <= 5` 整数，否则 warning `星级无效` / `请输入 1-5 之间的整数。`
    body `{ decision:'approve', level }` → success `已通过` / `res.message || `${skill.name} → ${level} 星``。
    **禁止用 `requestText` 收数字**（会放行 `3.5`、`abc`，原生 `Number()` 校验必须等价保留）。
  - 失败统一：`ApiError` → warning `审核未生效`；否则 `技能审核失败`。成功后 `reload()`，**inspector 保持打开**（原生如此），
    但行已从队列消失 → 冻结：成功后 `closeInspector()`，避免展示已失效行。
- 已审核块：`h3 `已审核（${n}）``，`Separator`；六列：技能 / 常用软件 / 提交人（同上）/
  `selfStars 最终星级`(Badge accent icon star) / `status 结论`(`StatusFor`) / `reviewNote 审核意见`(caption, `|| '—'`)；
  `searchPlaceholder="搜索已审核技能"`、`countLabel=n=>`${n} 条记录``；空 → neutral notice icon info `还没有审核记录。`

### 3.3 claims（任务审核，`:1702-1783`）

- 共用 §3.1 的 claims region；`errorTitle="任务申领队列无法加载"`，skeleton `SkeletonMetrics count={2} + SkeletonRows count={5}`。
- 待审核块：`h3 待审核的申领` + `Badge icon="inbox" tone={n?'warning':'neutral'}` `${n} 条待审核`；
  caption faint `成员提交申领后不会立即接单：管理员在这里审核，通过后任务才分配给该成员，驳回则任务重新开放申领。`
- 四列：`task 任务`(strong，排序值 `task?.title || taskId`，显示 `task?.title || '（任务已删除）'`) /
  `claimant 申领人` / `skill 技能要求`（`${skillRequirement}${skillStars ? ` · ${skillStars} 星` : ''}` 或 `—`, sortable:false）/
  `at 提交时间`(caption)。`searchPlaceholder="搜索任务或申领人"`、`countLabel=n=>`${n} 条待审核``。
- 空态：icon inbox、`没有待审核的申领`、`成员在心愿清单提交申领后会出现在这里。`
- inspector：eyebrow `任务申领审核`、title `task?.title || '（任务已删除）'`、subtitle `申领人：${claimant}`；
  `DefinitionList`：任务状态(`task?.status || '—'`) / 技能要求 / 申领留言(`note || '（无）'`) / 提交时间；
  footer `驳回`(secondary sm) + `通过并分配`(primary sm)。
- **§5.0 第 3 行**：驳回 → `requestText({ title: `驳回「${claimant}」的申领`, description: `任务：${task?.title || taskId}。请写明原因：`, label: '驳回原因', required: true })`；
  空 → warning `需要填写驳回原因` / `claimant`。body `{ decision:'reject', note: trim }`。
- **D13：通过没有确认**。冻结：`confirmAction({ title: `通过「${claimant}」的申领？`, description: `通过后任务「${task?.title || taskId}」将分配给该成员，其他申领不再开放。`, confirmLabel: '通过并分配', tone: 'neutral' })`；
  body `{ decision:'approve', note: '' }`（**approve 也带 note 字段，值空串**）。
- 成功 success `已通过`/`已驳回` + `res.message || claimant`，`reload()` + `closeInspector()`；
  失败 `ApiError` → warning `审核未生效`，否则 `申领审核失败`。
- 已处理块：`h3 `已处理（${n}）``，五列：任务 / 申领人 / `status 结论`(`StatusFor`) / `reviewer 审核人` / `reviewNote 审核意见`；
  `searchPlaceholder="搜索任务或申领人"`、`countLabel=n=>`${n} 条记录``；空 → neutral notice `还没有审核记录。`

### 3.4 media（影像审核，`:1926-2083`）

- region：`errorTitle="影像审核队列无法加载"`，skeleton `SkeletonMetrics count={3} + SkeletonRows count={5}`；
  load 并发 `mediaApi.picksQueue()` + `mediaApi.deleteQueue()`，**各自 catch 成 `{ ok:false, error, queue:[] }`**（保留部分可用）。
  **D10：不许只发一条 info notice**（原生 `:2073-2078`）。冻结：失败的那一节渲染 `ErrorState error={…} onRetry={reload}`，
  健康的那一节照常渲染；两节都失败时整 region 走 `AsyncRegion` 错误态。
- 行映射（`:1973-1993`）：`location = `${center || '未分类'} / ${activity || '未命名活动'}``、`uploader || '—'`、
  picks `size = bytes(size)`、`requestedAt = fullDateTime(pickRequestedAt || uploadedAt)`、
  deletes `reason = deleteReason || '（未填写）'`、`requestedAt = fullDateTime(deleteReviewedAt || uploadedAt)`、`path || '—'`。
- **精选确认**：`h3 精选确认` + `Badge icon="star" tone={n?'info':'neutral'}` `${n} 张待确认` + spacer +
  `全部确认（${n} 张）`(primary icon check，`disabled={n===0}`)；
  caption faint `确认后照片会复制一份到精选库「南大红会精选图片库」，主库原件与路径保持不变。每批由上传人勾选 3-5 张。`
  五列：`filename 文件名`(strong，单元格 = `MediaThumb` + 文件名，`title` 属性给全名) / `location 归档位置` /
  `uploader 上传人` / `size 大小`(sortable:false) / `requestedAt 申请时间`(caption)；
  `searchPlaceholder="搜索文件名或位置"`、`countLabel=n=>`${n} 张待确认``；
  `onSelectionChange` 收集勾选 → 工具条追加 `确认所选（${k} 张）`(primary sm)，`k===0` 时禁用。
  inspector：eyebrow `精选申请`、title filename、subtitle location；body = `MediaPreview` +
  `DefinitionList`(上传人 / 大小 / 申请时间 / 主库路径 `CopyableId`)；footer `确认进入精选库`(primary sm)。
  空态：icon star、`没有待确认的精选申请`、`成员在公众端勾选 3-5 张照片提交精选申请后，会出现在这里。`
  - **§5.0 第 4 行** → `confirmAction({ title: `确认把 ${ids.length} 张照片复制到精选库？`, description: '复制到「南大红会精选图片库」，主库原件与路径保持不变。', confirmLabel: '确认复制', tone: 'neutral' })`。
  - 空选择（`:1943`）：info `先勾选照片` / `勾选「已申请待确认」的照片后再点确认。`——按钮已 disabled，这条只作为兜底保留。
  - body `{ ids }`；**D20：部分失败时原生先 warning 再 success，两条 toast 互相矛盾**。
    冻结：`failed.length` → **只发一条** warning `部分未确认` / `已确认 ${confirmed.length} 张；未确认：${failed.map(f=>`${f.filename}：${f.reason}`).join('；')}`；
    否则 success `精选确认完成` / `payload.message || `已确认 ${confirmed?.length || 0} 张。``。两种情况都 `reload()`。
  - 失败：`ApiError` → warning `精选确认未完成`，否则 `精选确认失败`。
- **删除审核**：`h3 删除审核` + `Badge icon="trash" tone={n?'warning':'neutral'}` `${n} 张待审核`；
  caption faint `成员提交删除申请后，照片不会立即消失。这里通过才真正从云盘删除，驳回则原样保留。`
  五列：文件名(同上) / 归档位置 / 上传人 / `reason 删除理由`(clamp-2, sortable:false) / 申请时间；
  `countLabel=n=>`${n} 张待审核``；inspector eyebrow `删除申请`，`DefinitionList`(上传人 / 删除理由 / 申请时间 / 云盘路径 `CopyableId`)；
  footer `驳回（保留照片）`(secondary sm) + `通过并删除`(**danger** sm)。
  空态：icon trash、`没有待审核的删除申请`、`成员提交删除申请后会出现在这里，审核通过才真正删除文件。`
  - **§5.0 第 5 行** → `confirmAction`，两分支文案：
    approve：title `确定对「${filename}」通过删除？`、description `通过后云盘文件会立即删除，不可恢复。`、
    `confirmLabel: '通过并删除'`、`tone: 'danger'`、**`requirePhrase: '删除'`**（不可逆，NOTES §11.12 要求短语确认）；
    reject：title `确定对「${filename}」驳回删除？`、description `照片原样保留，驳回理由会记录在审计日志。`、`confirmLabel: '驳回删除'`、`tone: 'neutral'`。
  - `DELETE /api/console/media/delete-queue/:id`，body `{ decision }`（见 §1.4）；
    success `已${action}` / `payload.message || filename` + `reload()` + `closeInspector()`；
    失败 `ApiError` → warning `审核未生效`，否则 `删除审核失败`。
- 缩略图/预览：用 §2.8 的 hook，**不要在本切片重写并发或 objectURL 回收**。

### 3.5 schema（数据结构，`:1550-1583`）

- region：`skeleton={SkeletonRows count={4}}`、`errorTitle="结构预览无法加载"`、load = `outreachApi.schemaPreview()`（只读）。
- `payload.tables.map`：每表一个 dense Panel，eyebrow `table.exists ? '已存在' : '尚未创建'`、title `table.name`、description `table.purpose`；
  actions `Badge tone=success 已存在` / `Badge tone=warning 待创建`；
  body：`table.columns` 逐个 `Badge`（命中 `matchedColumns` → success + icon check，否则 neutral）；
  `missingColumns.length` → caption `缺少字段：${join('、')}`；`extraColumns.length` → caption faint `额外字段：${join('、')}`。
- **纯只读，无任何写操作**；`tables` 为空时 `EmptyState title="没有可预览的表结构"`（原生无此分支，属补齐）。

---

## 4. showcase 切片

独占：`showcase/page.tsx`、`_outreach/showcase.tsx`、`_outreach/showcase/**`。
`/console/outreach?tab=showcase` 与 `/console/showcase` **渲染同一个组件**（§0.1、`outreach.js:1589-1595`）：
`showcase.tsx` 导出 `<ShowcaseAdmin />`，两处都用 `<ConsoleGate guard={{ scope:'outreach' }}>` + `<ConsoleMeta>` 包一层，
标题/面包屑按各自路由取（§0.2），**组件内部不许读路由来决定文案**。

### 4.1 页面骨架（`showcase.js:363-495`）

- PageHead：label `宣传中心`、title `宣传展示维护`、
  description `把公众号文章半自动收进展示墙：粘链接 → 抓封面与正文图 → 落库；再对条目做分类、排序与上下架。`
  actions `公众端展示墙`(ghost iconAfter external) → `/showcase`（**原生页，`data-native="true"`**，用 `<a>` 不用 `Link`）。
- 单一 region：`lazy`、skeleton `SkeletonMetrics count={3} + SkeletonRows count={6}`、`errorTitle="展示条目无法加载"`、
  load = `showcaseApi.items()`；挂载即 `ensureLoaded()`（`:478`）。
- `categories = payload.categories?.length ? payload.categories : SHOWCASE_CATEGORY_FALLBACK`（11 项，顺序见 §1.3，**与投稿栏目字典顺序不同，不许合并**）。
- 三个 `SummaryMetric`（`MetricRow columns={3}`）：`展示条目 / items.length / 条`、
  `未分类 / items.filter(i=>!i.showGroup).length / 条 / tone=warning(>0)`、
  `Box 主库 / main?.configured ? '已配置' : '未配置' / tone=warning(未配置)`（字符串值，**无动画**，`SummaryMetric` 本身不带 animate）。
  `main = libraries.main || libraries.primary || null`（**兜底顺序照抄**）。
- `main?.configured === false` → warning notice icon alert，逐字：
  `NJU Box 主库未配置，导入时无法上传封面（条目仍会写入，但不含封面）。请在服务器 .env 补齐 NJUBOX_MAIN_TOKEN。`
  （这是**配置提示**，可以出现 env 变量名；不要在前端回显任何 token 值。）
- 顺序：metrics → 配置 notice → 导入面板 → `Separator` → 列表面板。

### 4.2 导入面板（`:33-295`）

Panel：eyebrow `半自动导入`、title `粘贴链接 → 一键提取入库`、
description `封面与标题自动抓取并上传到 NJU Box；重复内容按「标题 + 链接」自动跳过，不会产生重复行。`

1. **链接提取**：`Field label="公众号文章链接" name="links" multiline rows={6}`
   placeholder `每行一条，例如：\nhttps://mp.weixin.qq.com/s/xxxxxxxx\nhttps://mp.weixin.qq.com/s/yyyyyyyy`、
   hint `单次最多 30 条。支持任意 http(s) 文章页，会自动抓取标题与封面图。`
   - 分类：`p.field__label` 文案 `展示分类（决定展示墙分节）` + `Chip` 行（单选，默认 `categories[0] || '活动总结'`）。
   - `Checkbox name="withBodyImages" label="同时抓取正文全文图"` description
     `打开后会把正文里的图片一并下载到「宣传展示 / 栏目 / 标题」子目录。图片多时耗时更长，失败不影响条目本身。`
   - `提取并导入`(primary icon download)。解析：`split(/\r?\n/).map(trim).filter(Boolean)`。
     校验：0 条 → `setError('请至少粘贴一条链接')` + shake；>30 → `setError(`单次最多 30 条（当前 ${n} 条）`)` + shake。
   - body `{ links, category, withBodyImages }`；**400 → `linksField.setError(message)` + shake**，其余 `reportWriteFailure(…, '导入未完成')`。
   - 成功且有 imported → success `导入完成` / `payload.message`，清空 textarea，`reload()`；
     否则 warning `没有新条目被导入` / `payload.message`。
   - 逐条结果（`renderResults`，`:228-257`）：notice tone = `failed.length ? warning : imported.length ? success : neutral`，
     icon alert/check/info，文案 `payload.message || '导入完成。'`；
     `成功导入（${n}）` 分组，每行 `Badge 成功`(success check) + title(strong) +
     `${group || '未分类'}${hasCover ? ' · 含封面' : ''}${bodyCount ? ` · 正文图 ${bodyCount} 张` : ''}`；
     `失败（${n}）` 分组，每行 `Badge 失败`(**error**，原生写 `danger`，`BadgeTone` 无此值) + `title || url || '(未知)'` + `error || ''`；
     `skipped` → caption faint `${skipped} 条因重复或缺少标题/链接被跳过。`
     **逐条结果必须留在页面上**（不能只发 toast），且失败明细不截断（导入面板全量，批量面板见下）。
2. **批量上传封面**（`batchPanel`，`:153-226`，默认折叠）：
   toggle `批量上传封面图（用提取器抓好的图片）`(ghost icon image)，`aria-expanded` 必须同步。
   拖放区：icon upload、`拖入图片，或点击选择`(strong)、
   caption faint `支持 JPG / PNG / GIF / WebP，单张 ≤20MB，一次最多 30 张；文件名会作为文章标题。`
   `<input type="file" multiple accept="image/*" aria-label="选择封面图片">`（**label 包裹，键盘可达**）。
   已选提示：`已选 ${n} 张：${前 3 个文件名 join('、')}${n>3 ? ' …' : ''}`。
   `上传并入库`(secondary icon download)；空选择 → warning `还没有选图片` / `先把提取器下载的封面图拖进来。`
   - 请求：`POST /api/console/showcase/batch`，**`request(path, { method:'POST', form })`**，
     FormData 字段 `category`（非空才 append）+ 重复 `files`（`form.append('files', file, file.name)`）——
     与 `public/app/core/api.js:946-955` 完全一致。**不要手写 Content-Type**（`lib/api.ts:144-149` 对 form 自动不设）。
   - **D21（已落地并取证，2026-12-12 — showcase 切片直接复用，不要重写）**：原生 XHR 对 `ok:false` 的部分成功**照常 resolve**（`api.js:970-973`），
     而 `web/lib/api.ts:122-129` 见到 `payload.ok === false` 会**抛 ApiError**。
     冻结：`showcaseApi.batch()` / `.extract()` / `.manual()` 在 api 层 catch，
     若 `error instanceof ApiError && error.detail?.ok === false` 则**把 `error.detail` 当作 payload 返回**，
     让页面继续走逐条回显；其余错误照常抛。**不许在页面里判 `payload.ok === false`**（web 永远拿不到这种 payload）。
     **落地取证**：`_outreach/api.ts:84-94` 的 `partial<T>()` 是**独立 opt-in 包装**，
     **没有**塞进通用 `read`（`:62`）/ `write`（`:74`）—— 这很重要，否则会把本域其它真实失败也吞成「成功 payload」。
     三个调用点恰好就是三个逐条回显端点：`.extract()` `:283`、`.manual()` `:286`、`.batch()` `:303`。
     新增端点若需同样语义，**显式套 `partial()`**，不要改 `read`/`write`。
   - **D22**：`RequestOptions.onProgress` 是 `() => void`（`api.ts:109`、`:192`），**拿不到百分比**；
     `request` 也没有 timeout 参数。冻结：按钮用 `loading` 态（`Button` 的 async onClick 自动 busy），
     **不做百分比进度条**；超时用 `AbortSignal.timeout(UPLOAD_DEADLINE_MS)` 并按 `_ops/ops-api.ts:30-40` 的写法
     把 `TimeoutError` 映射成 `ApiError('上传超时，网络太慢或已断开。', { status:0, code:'timeout' })`。
     `UPLOAD_DEADLINE_MS` 由本切片在 `_outreach/showcase/api-limits.ts` 定义，取值对齐 `upload-limits.js` 的 `uploadTimeoutFor`（§7）。
   - 结果：notice `payload.message || '上传完成。'`，tone `failed.length ? warning : success`；
     imported / failed **各只展示前 12 条**（`:196`、`:202`，照抄这个上限，但要在标题上给出总数）；
     有 imported → success `已入库` + 清空 input/picked/提示 + `reload()`；否则 warning `没有入库` / `payload.message || '请查看逐条结果。'`
     异常：`ApiError` → warning `上传未成功`，否则 `上传失败`。
3. **手动补全**（`manualPanel`，`:92-147`，默认折叠）：
   info notice icon info，逐字：
   `线上抓取公众号常被反爬拦下（服务器在境外，微信只回「环境异常」页）。抓不到时用下面的手动通道：标题 + 封面图地址照样能入库并落到云盘。`
   toggle `抓不到？手动补一条`(ghost icon edit)，`aria-expanded` 同步。
   三字段：`文章链接`(name `manual-link`, required, placeholder `https://mp.weixin.qq.com/s/...`)、
   `文章标题`(name `manual-title`, required, maxLength 120, placeholder `从公众号页面直接复制标题`)、
   `封面图地址（可留空）`(name `manual-cover`, placeholder `https://mmbiz.qpic.cn/...`,
   hint `在微信里长按封面图 → 复制图片地址；服务器能把这张图下载并存到云盘。`)。
   `手动入库`(secondary icon check)。校验：链接空 → `请填写文章链接` + shake；标题空 → `请填写文章标题` + shake（先清三个 error）。
   body `{ link, title, coverUrl, category }`（**category 取导入面板当前选中的分类**，不是独立字段）。
   成功 success `已入库` / `message || title` + 清空三字段 + `reload()`；
   `ApiError` → warning `没有入库` / message（**含 D21 的 `ok:false` 分支，文案 `message || '请检查链接与标题。'`**）；其余 `手动入库失败`。

### 4.3 列表面板（`:406-458`）

Panel：eyebrow `列表管理`、title `展示条目（${items.length}）`、
description `改栏目决定展示墙分节；排序越小越靠前；删除条目不会删除 Box 封面文件。`、actions `ReloadAction label="刷新"`。
`DataTable` 八列：
- `title 标题`(strong)：主行 title(clamp-1)，副行 caption faint `item.link || '（无链接）'`(clamp-1)
- `showGroup 展示分类`(sortable:false)：有值 `Badge accent`，否则 `Badge warning 未分类`
- `group 原分组` / `source 来源`
- `cover 封面`(sortable:false)：`Badge` 值 `已上传`(success) / `无`(neutral)
- `order 排序`(align right，数值排序)
- `createdAt 创建时间`(sortable:false，caption，**`fmt.date` 不是 fullDateTime**，空 `—`)
- `actions 操作`(sortable:false, tight)：`编辑`(secondary sm edit) + `删除`(ghost sm trash)

`searchPlaceholder="搜索标题、分类或来源"`、`searchKeys=['title','showGroup','group']`、`countLabel=n=>`${n} 条展示条目``。
inspector：eyebrow `展示条目`、title、subtitle `showGroup || '未分类'`；
`DefinitionList`：条目编号(`CopyableId`) / 链接(`CopyableId` 或 `（无）`) / 来源(`|| '—'`) / 封面 / 排序(String) / 创建时间(fullDateTime 或 `—`)；
footer `编辑`(primary sm edit)。
空态：icon image、`还没有展示条目`、`在上方粘贴公众号链接，一键提取后条目会出现在这里。`

**删除**（§5.0 第 6 行，`:379`）→
`confirmAction({ title: `确定删除展示条目「${item.title}」？`, description: '只删除列表记录，Box 里的封面文件仍会保留。', confirmLabel: '删除条目', tone: 'danger' })`；
`DELETE /api/console/showcase/items/:id` → success `已删除` / title + `reload()`；
`ApiError` → warning `删除未生效`，否则 `删除失败`。**不需要 requirePhrase**（可恢复：Box 文件仍在）。

### 4.4 编辑抽屉（`:300-358`）

`Drawer width={460}`，eyebrow `展示条目`、title `item.title`、description `item.group || '未分类'`。
body：`DefinitionList`(条目编号 / 来源 `item.source || '手动导入'` / 链接 / 封面 `coverPath ? '已上传' : '无封面'` / 创建时间) → `Separator` →
`Field label="展示分类" name="showGroup" options=categories`（默认 `item.showGroup || categories[0] || '活动总结'`）、
`Field label="排序（越小越靠前）" name="order" type="number"`（默认 `String(item.order ?? 0)`）、
`Checkbox name="visible" label="在展示墙上显示"`。
footer：spacer + `取消`(ghost) + `保存`(primary check)。
校验：`Number(order)` 非有限 → `setError('排序必须是数字')` + shake；400 → 同样落在 orderField；其余 `保存失败`。
成功 success `已保存` / title，关抽屉 + `reload()`。

**两处必修**：
- **D12（静默数据损坏）**：`showcaseFromRow`（`lib/attachment/store.js:985-998`）**不返回 `hidden`/`visible`**，
  所以 `checked: !item.hidden` 恒为 true（`:306`），保存时无条件带 `visible:true`（`:343`），
  服务端把 `上架` 写成 `是`（`lib/attachment/showcase.js:542-543`）——**编辑已下架条目的排序会把它重新上架**。
  冻结：`visible` 复选框初始值取 `item.visible ?? item.hidden === undefined ? null : !item.hidden`；
  拿不到真值时渲染为**三态不可知**（`Checkbox` 不勾 + caption `当前上架状态未知，保存不会改动它`），
  且 **PATCH body 只在用户真的拨动过开关时才带 `visible`**（用 `touched` 标记，不要用「值 !== 初始值」推断）。
  `showGroup`/`order` 照常提交。
- **D11**：原生编辑抽屉**完全没有草稿守卫**。冻结：`protectDrawerDraft(drawer, { readFields: () => [{ showGroup }, { order }], readExtraState: () => ({ visible, visibleTouched }), isBusy: () => saving })`，
  成功后 `markSaved()`（**绝不 `release()`**，NOTES §11.13）。

---

## 5. 工作流安全缺陷（迁移必修，不是可选装饰）

### 5.0 六处 `window.prompt` / `window.confirm`（**行号已逐行核实，全部正确**）

| # | 位置 | 原生调用 | 冻结替换 |
| --- | --- | --- | --- |
| 1 | `outreach.js:1607` | `window.prompt('驳回技能「${skill.name}」，请写明原因：', '')` | `requestText({ title:'驳回技能', description:skill.name, label:'驳回原因', required:true, maxLength:500 })` → `null` 取消不提交；空串按原生 `:1609` 报 warning `需要填写驳回原因` |
| 2 | `outreach.js:1622` | `window.prompt('通过技能「${skill.name}」，确认最终星级（1-5，自评 ${skill.selfStars} 星）：', String(skill.selfStars \|\| 3))` | **不是 requestText**（要数字校验）。用 `Drawer` + `Field type="number" min=1 max=5`，默认 `selfStars \|\| 3`；非法 → `星级无效 / 请输入 1-5 之间的整数。`（`:1625`）。提交前 `confirmAction` |
| 3 | `outreach.js:1713` | `window.prompt('驳回「${claim.claimant}」对任务「${claim.task?.title \|\| claim.taskId}」的申领，请写明原因：', '')` | `requestText({ title:'驳回申领', description:`${claim.claimant} · ${taskTitle}`, label:'驳回原因', required:true })`；空串 → warning `需要填写驳回原因`（`:1715`） |
| 4 | `outreach.js:1944` | `window.confirm('确认把 ${ids.length} 张照片复制到精选库（南大红会精选图片库）？\n\n主库原件与路径保持不变。')` | `confirmAction({ title:'确认进入精选库', description:`把 ${n} 张照片复制到精选库（南大红会精选图片库）。`, details:['主库原件与路径保持不变。'], confirmLabel:'确认复制' })` → `false` 直接 return，**不 throw、不提交** |
| 5 | `outreach.js:1961` | `window.confirm('确定对「${filename}」${action}？' + (approve ? '\n\n通过后云盘文件会立即删除，不可恢复。' : ''))` | approve：`confirmAction({ tone:'danger', title:'通过并删除', description:filename, details:['通过后云盘文件会立即删除，不可恢复。'], confirmLabel:'确认删除', requirePhrase:'删除' })`；reject：普通 `confirmAction`（可逆，保留照片） |
| 6 | `showcase.js:379` | `window.confirm('确定删除展示条目「${item.title}」？\n\n只删除列表记录，Box 里的封面文件仍会保留。')` | `confirmAction({ tone:'danger', title:'删除展示条目', description:item.title, details:['只删除列表记录，Box 里的封面文件仍会保留。'], confirmLabel:'删除条目' })` |

**规则**：`confirmAction` 只用于**不可逆或批量**动作（Modal kind）；
`requestText` 用于「必须写一段文字」的驳回；创建/编辑一律 **Drawer**，不用 Modal。
取消路径必须静默返回（`false` / `null`），**不许弹错误 toast**。

### 5.1 静默数据损坏 / 工作流陷阱

| ID | 缺陷 | 证据 | 冻结修法 |
| --- | --- | --- | --- |
| **D1** | 拿**内容类型**当**推文栏目**去查对接人 → 责任人恒显示「未配置，暂停审核」 | `outreach.js:69-78`（注释+`resolveReviewCategory`）、`:764`、`:1133-1135`、`:1284` | 栏目权威值 = `chain.category`；入口值仅兜底。public tab 兜底顺序 `row.articleCategory \|\| row.category`。`chain.categoryMissing` 为真必须显示 `未登记（投稿时未选择推文栏目）`（`:767`），**不是**「未配置」 |
| **D2** | checklist 两种形状被混用 → Word 的初审/复审列恒空 | `:638-646`（opinion 传**全量模板 + checked**）vs `:1141`、`:1301-1307`（step 只传**已勾选项**且 `checked:true`） | **两个端点两种形状，不许统一**。`/opinion`：`checklist.map(i => ({...i, checked: checked.has(i.id)}))`；`/step`：`checklists.filter(checked).map(i => ({id,category,item,standard,checked:true}))`。服务端按 id 还原全量（`server.js:6415-6421`） |
| **D3** | `publishForm` 漏发 / `plannedAt` 发本地串 | `:863-878`、`:924-929`；`server.js:6663-6664` | `publishForm` 是**中文必填枚举**；`plannedAt = new Date(datetimeLocalValue).toISOString()`。缺 form → 400 `publish_form_required` |
| **D4** | 用裸 `fetch` 或 `request<T>` 取意见 Word | `api.js:564-566`、`outreach.js:427`、`:652` | 必须 `requestBlob`（自动注入会话 CSRF、403 自动刷新重试一次）。`meta[name="csrf-token"]` **从未被注入**，手读会得到空串 → 403 `csrf_failed`。文件名走 `opinionFilename(disposition, fallback)`，RFC 5987 `filename*=UTF-8''` 优先（`:81-87`） |
| **D5** | 退回成功但邮件没送达，却报 success | `:734-741`（注释列出 `no_category/no_liaison/not_configured`）、`:408-410` | `decision==='return' && payload.deliveryStatus && payload.deliveryStatus!=='sent'` → **warning**，标题仍是 `已退回修改`。approve 固定 `deliveryStatus:'digest'`（`server.js:6457`），**不要**因为不是 sent 就降级 |
| **D6** | 同一级重复退回 | `:713-717` | `chain.canReturn === false` 时拦截，`noteField.setError` 逐字：`当前级别已提过一轮修改意见（同一级限一轮）；若对方没收到，请在下方「审核记录」里重发，不必再退一次`。补救入口是 `重发意见邮件`（`:364-368`），不是再退一次 |
| **D7** | 「创建排期」按钮判据与服务端门禁不一致 | `:1158` 用 `item.review?.decision !== 'approve'`；服务端用 `canSchedule` / `chain.schedulable`（`server.js:6646-6651`） | 冻结判据：`chain ? chain.schedulable : item.review?.decision === 'approve'`。**仍要保留 409 的 inline 报错**（`:936-939`），因为链可能在抽屉打开后变化。有意偏离，报告写明 |
| **D8** | 全表重读（**本域没有定时轮询**：`outreach.js`/`showcase.js` 全文 0 处 `setInterval`、0 处 `watchMaterialChanges`） | `:1064` 与 `:1417` 是**同一个** `/api/outreach/overview`；每次写后 `reload()` 拉全表 | board 与 tasks **共用一个 overview region**（controller 提到 dispatcher），tasks 只是 `campaigns.filter(i => i.publication)` 的派生视图。写成功只 `reload()` 一次。`DataTable` keyed 增量行保证焦点/滚动/选中不丢 |
| **D9** | 裸 `fetch` 取原图 | `:1833` `fetch(consoleApi.media.rawUrl(id), {credentials:'same-origin'})` | 改 `requestBlob(mediaRawUrl(id))`，拿 `.blob`。413/404 时**标记已处理不再排队**（`:1834-1838`），保留占位图标 |
| **D10** | 吞错 / 弱错误态 | checklist `.catch(() => {})`（`:778`）；media 两队列 `.catch → {ok:false}`（`:1932-1933`）却只渲染 **info** notice（`:2073-2078`）；assignees 失败裸 caption（`:574`）；chain 失败裸 caption（`:774`）；附件失败 caption+重试（`:834-840`） | 全部换 `ErrorState`（带 `onRetry`）。checklist 失败时**禁用「审核通过」**并显示 503 原因；media **按分区**降级：一个队列失败只让该分区 ErrorState，另一个照常渲染 |
| **D11** | 草稿守卫用错 / 缺失 | `:729`、`:931`、`:1008` 三处 `draftProtection.release()`；`showcase.js:300-358` 编辑抽屉**完全没有守卫** | 保存成功后只 `markSaved()`，**绝不 `release()`**（NOTES §11.13）。showcase 编辑抽屉补 `useDrawerDraft`。`isBusy` 必须接 submitting，提交中拒绝关闭 |
| **D12** | showcase「在展示墙上显示」恒为勾选 → 一次编辑就把下架条目重新上架 | `store.js:985-998` 的 `showcaseFromRow` **不返回 hidden/visible**；`showcase.js:306` `checked: !item.hidden` 恒 true；`:343` 无条件发 `visible`；服务端 `showcase.js:542-543` 写 `上架='是'` | **只有用户真的拨动开关才把 `visible` 放进 PATCH body**，未拨动就省略该键（服务端 `body.visible !== undefined` 才写）。开关初值只能标为「未知」并禁用，或默认 true 但**不提交**。需要服务端补字段才能正确回显——写进报告交主代理 |
| **D13** | 破坏性/分配性动作缺确认 | claims **通过**（`:1710-1727`）无任何确认就把任务分配给成员；skills 通过/驳回只有 prompt | claims approve 也要 `confirmAction({title:'通过并分配', description:`${claimant} · ${taskTitle}`, confirmLabel:'确认分配'})`；skills approve 见 5.0 #2 |
| **D14** | URL 漂移 | `:1425` tasks 空态按钮直接改 `tab` 变量 + `renderTab()`，**没有 patchQuery** | 所有 tab 切换走同一个 `setTab()`，一定写 URL（并清 `submission`/`campaign`） |
| **D15** | result 抽屉缺 inline 错误分支 | `:1012-1013` 只 `reportError`；review（`:744-748`）与 schedule（`:936-940`）都有 400/409 inline | result 也加 `error instanceof ApiError && (error.status===400 \|\| error.isConflict)` → `reasonField.setError(error.message)` + `shake` |
| **D16** | 缩略图回填用模块级全局态 + `document.querySelectorAll` | `:1800-1805` 三个模块级 Map/Set、`:1808` 全局查询、`:2113-2119` 只有 outreach 页 dispose（showcase 页无 dispose） | 队列/已处理集合/objectURL 全部放 **per-mount `useRef`**，unmount 清理；src 更新走 keyed state，**不许 querySelectorAll**。`refreshToken` 重挂后必须能重新回填（不要把「已回填」集合提到模块级） |
| **D17** | `window.open` 下载/看原图 | `:826`（附件下载）、`:1912`（原图直链） | 用 `<a href={link} target="_blank" rel="noopener">`（服务端已 `safeExternalUrl`，`media.js:1497-1499`）；docx 走 `useBlobDownload` |
| **D18** | 空选择仍发请求 | `:1943` `notify.info('先勾选照片', …)` | 「全部确认」按钮 `disabled={pickQueue.length===0}`（原生 `:1997` 已如此），单张确认走 inspector footer |
| **D19** | wishlist 与 claims 重复读同一接口 | `:1471` 与 `:1706` 都是 `consoleApi.tasks.claims()` | `queues.tsx` 持有**一个** claims region，两个 tab 共用 data + reload（§3.1、§6.2 `RegionShell`） |
| **D20** | 部分失败时先 warning 再 success，两条 toast 互相矛盾 | `:1949-1950` | `failed.length` 时**只发一条** warning，正文合并已确认张数与逐条失败原因（§3.4） |
| **D21** | `ok:false` 的部分成功在 web 会被当成异常抛掉 | 原生 `core/api.js:970-973` 照常 resolve；`web/lib/api.ts:122-129` 见 `payload.ok===false` 抛 `ApiError` | api 层 catch 后把 `error.detail` 当 payload 返回（仅 `detail.ok === false` 时），页面继续逐条回显；**页面里不许判 `payload.ok`**（§4.2） |
| **D22** | 上传进度与超时能力不对等 | 原生 XHR 有百分比 + `UPLOAD_TIMEOUT_MS`；`web/lib/api.ts:109` 的 `onProgress` 是 `() => void`，且无 timeout 参数 | 只用按钮 `loading` 态，**不做百分比进度条**；超时用 `AbortSignal.timeout` + `TimeoutError → ApiError(code:'timeout')`，写法照抄 `_ops/ops-api.ts:30-40`（§4.2） |

### 5.2 错误语气二分（保留原生语义）

原生统一写法：`if (error instanceof ApiError) notify.warning(title, error.message); else reportError(error, title)`
（`:1526-1527`、`:1616-1617`、`:1724-1725`、`:1953-1954`、`:1968-1969`、`showcase.js:137-138` 等）。
React 冻结等价物放 `bits.tsx`：

```ts
reportWriteFailure(notify, error, title)  // ApiError → { tone:'warning', title, message:error.message }
                                        // 其他     → { tone:'error',   title, message:error.message || '请稍后重试。' }
```

`notify` 来自 `useFlash()`（`components/console/flash.tsx:25`，签名 `notify({tone,title,message?})`）。
**列表加载失败不走 toast，走 `ErrorState`**（D10）。

---

## 6. 冻结原语清单（真实签名）

`components/ui` **没有 barrel**：除 `overlay` 外一律按文件导入。以下签名均已逐行核对。

### 6.1 外壳（`components/console/*`）

| 来源 | 签名 / 用法 |
| --- | --- |
| `gate.tsx:144` | `<ConsoleGate guard={{ scope:'outreach' }}>{children}</ConsoleGate>`；`ConsoleGuard` 类型在 `:30` |
| `chrome.tsx:59` | `<ConsoleMeta title="宣传管理" crumb="宣传管理" />`（showcase 路由用 `宣传展示` / `宣传中心 · 宣传展示`） |
| `chrome.tsx:49` | `useConsoleChrome()` → `ConsoleChromeValue`（`:25`）：`openInspector(config)` / `closeInspector()` / `refreshTodos()`；`InspectorConfig` 在 `:16` |
| `flash.tsx:25` | `useFlash()` → `notify({ tone, title, message })`；tone 见 `ConsoleFlash`（`:13`） |
| `console-link.tsx:23` | `<ConsoleLink href>`：已迁移路由走 `next/link`，否则裸 `<a>` 整文档加载。**跨 surface 不许用 `next/link` 指向原生页**（D17） |
| `routes.ts:20` | `CONSOLE_MIGRATED_ROUTES` **不含** `/console/outreach`、`/console/showcase`；`routes.ts:15-18` 规定**页面 agent 只能经主代理添加**。三个切片都**不许改 `routes.ts`**，见 §9 |
| `routes.ts:54` | `CONSOLE_NAV_PREFETCH['/console/outreach'] = ['/api/outreach/overview']` 已存在，无需新增 |
| `routes.ts:10-12` | 栏目名/分组/图标/scope/别名来自 `@njuredcross/shared/console-sections`（已转发 `navigation.js`），**不要在 web 侧重新声明** |

### 6.2 数据与错误

- `async-region.tsx:47` `useAsyncRegion<T>({ load, lazy?=false })` → `AsyncRegionController<T>`（`:40`）
  = `AsyncRegionState<T>`（`:24`：`data / error / refreshError / loading / loaded / started`）+ `{ reload, ensureLoaded, redraw, redrawKey }`。
  `load: (ctx:{fresh:boolean}) => Promise<T>`，`fresh` 在首次之后为 true（用于绕过缓存）。
- `async-region.tsx:108` `<AsyncRegion load lazy? errorTitle?="这个区域无法加载" skeleton? className?>{(data,{reload,redraw}) => …}</AsyncRegion>`。
  **它自己持有 region，不接受外部 controller**；默认 skeleton 是 `SkeletonRows count={4}`（`:112`）。
  渲染规则（`:111-119`，必须等价保留）：`loading && !loaded` 才显示 skeleton；有 data 就渲染 children；
  `error` → `ErrorState`；`refreshError` → 数据下方追加 `ErrorState`（`data-slot="region-refresh-error"`）。
  失败时 `!loaded || status===401 || status===403` **清空数据**（`:78-81`），否则保留数据只挂 refreshError。
- **跨 tab 共享 region 的冻结做法**（D8/D19）：`AsyncRegion` 无法复用，所以在 `_outreach/bits.tsx` 增补一个
  **冻结组件** `RegionShell`（pipeline 独占实现，queues 只 import）：
  ```tsx
  export function RegionShell<T>(props: {
    region: AsyncRegionController<T>;
    errorTitle?: string;              // 默认 '这个区域无法加载'
    skeleton?: ReactNode;             // 默认 <SkeletonRows count={4} />
    children: (data: T, ctx: { reload: () => Promise<void>; redraw: () => void }) => ReactNode;
    className?: string;
  }): ReactNode
  ```
  内部逐字复刻 `async-region.tsx:111-119` 的四段渲染与 `aria-busy` / `data-slot="region"`。
  dispatcher 用 `useAsyncRegion` 持有 overview，`queues.tsx` 持有一个 claims region，两个 tab 共用；
  **其余只服务单一 tab 的区域直接用 `AsyncRegion`，不要多套一层**。
- `async-region.tsx:125` `<ReloadAction reload label?="刷新" />`（ghost sm + RefreshCw）；
  `:134` `SummaryMetric = Omit<MetricProps,'animate'>`，内部强制 `animate={false}`——**运营计数不许 count-up**。
- `error-state.tsx:23` `<ErrorState title?="这个区域暂时无法显示" error? onRetry? onBack? hint? className? />`，按钮 `重新加载` / `返回`；
  `errorCause(error)`（`:14`）已把 `ApiError` 归一成六种中文原因，**不要自己拼错误文案**。
- `data-table.tsx:1-95`：`DataTableProps` 含 `columns / rows / getKey / searchPlaceholder / searchKeys / countLabel /
  initialQuery / initialSort / onStateChange / onSelectionChange / mobileCards / pageSize / onRowClick / buildRowAction / buildRowMenu`；
  同文件导出 `DataTableColumn`、`Sort`、`DataTableHandle`。行 keyed 增量更新；**写操作离开表格进 Drawer**（NOTES §11.9）。
- `metric.tsx:15` `MetricProps = { label, value, unit?, hint?, tone?, onClick?, decimals?=0, animate?=true }`；`MetricRow`（`:122`）`{ children, columns? }`。
- `status-indicator.tsx` `<StatusIndicator label tone?="idle" live? />`、`<StatusFor value live? />`（原生 `statusFor` 等价物）。

### 6.3 表单与控件

- `field.tsx:19-62`：`<Field label name … />`，`FieldHandle = { control, setError, focus, value }`；
  支持 `multiline / rows?=4 / options / searchable?=null / type / required / hint / maxLength / placeholder`；`FieldOption` 同文件。
  **`setError(msg)` + shake 是唯一 inline 报错通道**；带 `options` 时内部用 `SelectMenu`。
- `select-menu.tsx:16-78` 独立下拉；`segmented.tsx` `SegmentedItem = { value, label, compactLabel? }`、
  `SegmentedProps = { items, value, onChange?, ariaLabel?="视图切换", describedBy?, role?="tablist", layout?="inline", className? }`。
  **tab 条 `role="tablist"`；视图/阶段/决策/发布形式/发布结果 `role="radiogroup"`**（对齐原生）。
- `controls.tsx:11/39/68`：`Switch` / `Checkbox`（`label` + `description`）/ `Separator`。
- `button.tsx:16-50`：variant `primary|secondary|ghost|danger|accent`（默认 secondary），size `sm|md|lg|icon`（默认 md）；
  `CommonProps = { icon, iconAfter, loading, keys }`；**async `onClick` 自动 busy**，不要再手写 `runWithLoading`。
- `badge.tsx`：`BadgeTone = neutral|success|warning|error|info|accent`（**没有 `danger`/`warn`**：原生 `danger→error`、`warn→warning`）；
  `<Badge tone icon? count?=false>`、`<Chip selected onClick? icon? count?>`。
- `notice.tsx` `NoticeTone` 五值；`<Notice tone title? icon? className?>`。
- `empty-state.tsx` `<EmptyState icon?=Inbox title description?="" actions? />`。
- `panel.tsx` `Panel`、`SectionHead`（`:41`）、`PageHead`（`:54`）。
- `queue.tsx` `<Queue>` + `QueueRow = { type, title, detail?, priority?="low", meta?, action?, actionAlwaysVisible?, onClick?, ariaLabel?, className? }`。
- `skeleton.tsx` `Skeleton` / `SkeletonLine width="w-40|w-55|w-70|w-85"` / `SkeletonMetrics count?=4` / `SkeletonRows count?=6` / `SkeletonBlock`。
- `object-menu.tsx:15-27`、`tabs.tsx:7/9/18/31`、`tooltip.tsx`、`theme-picker.tsx`：按需复用，**不要另造菜单/标签页**。
- 图标一律 `lucide-react`（原生 icon 名 → lucide 对照见 CONSOLE_FOUNDATION_SPEC.md），**不要内联 SVG**。

### 6.4 覆盖层（唯一有 barrel：`@/components/ui/overlay`）

`overlay/index.ts:1-27` 导出：`Drawer / Modal / Sheet / OverlayProps`；`confirmAction / requestText / ConfirmActionConfig / RequestTextConfig`；
`protectDrawerDraft / useDrawerDraft / fieldSnapshot / DraftGuard / DraftGuardOptions`；
store 侧 `openDrawer / openModal / openSheet / mountOverlay / requestClose / showMenu / menuFromTrigger / attachContextMenu /
closeMenu / dismissMenuEntry / subscribeOverlays / getOverlaySnapshot / getServerOverlaySnapshot / OverlayHost / OVERLAY_EXIT_MS`
及 `CloseGuard / MenuItem / OverlayConfig / OverlayController / OverlayEntry / OverlayKind / OverlayTone`。

- `declarative.tsx:14-106` `OverlayProps = { open, title, eyebrow?, description?, children?, footer?, width?, dismissible?, tone?, workspace?, className?, beforeClose?, onOpenChange?, onController? }`；
  `Drawer`（`:91`）/ `Sheet`（`:97`）/ `Modal`（`:103`）。**创建/编辑用 Drawer；不可逆确认用 Modal；附件预览用 Modal（灯箱）**。
- `actions.tsx:83` `confirmAction(config): Promise<boolean>`；`ConfirmActionConfig`（`:14`）
  `{ title, description?, confirmLabel?="确认", cancelLabel?="取消", tone?="neutral", requirePhrase?: string|null, details?: (ReactNode|string)[] }`。
  取消返回 `false`，**永不 throw**。
- `actions.tsx:131` `requestText(config): Promise<string|null>`；`RequestTextConfig`（`:122`）
  `{ title, description?, label?="说明", required?=false, maxLength?=500 }`。内部 Drawer + multiline Field，**自动 trim**，取消 `null`。
- `draft.ts:54` `protectDrawerDraft(drawer, options)`；`:103` `useDrawerDraft(drawer|null, options)`；
  `DraftGuardOptions`（`:19`）`{ readExtraState?, readFields?, isBusy? }`；`DraftGuard`（`:48`）`{ canLeave, markSaved, release }`；`fieldSnapshot`（`:26`）。
  基线在 rAF 后采样；丢弃确认固定 `放弃未保存的修改？` / `关闭后，本次填写的内容不会保留。` / `放弃修改`，并复查 `isBusy`。
  **成功后只调 `markSaved()`，任何路径都不许 `release()`**（NOTES §11.13）。

### 6.5 跨域可复用（**只读引用，不许改**）

- `_reimbursements/ledger/download.ts` `useBlobDownload()` → `(blob: Blob, filename: string) => boolean`；
  内部 `createObjectURL` + 1000ms 后 revoke + unmount 清理。**意见 Word 下载直接用它**。
- `_activity/activity-bits.tsx:47` `DefinitionList({ items })`。
  `components/ui` **没有** definition-list / timeline / copyable-code，**不要在 ui 下新建**：
  `CopyableId`、`DeliveryBadge`、`StageBadge`、`RegionShell` 一律落在本域 `_outreach/bits.tsx`（§1.4 + 本节）。
- `_support/gallery-view.tsx:66` 的 `LightboxFigure` 是**局部组件**，仅作参考，不跨域 import。

### 6.6 HTTP 与观测（`web/lib/**`，冻结，不许改）

- `api.ts:180` `request<T>(path, options)` 是**唯一** HTTP 入口；`RequestOptions`（`:102`）
  `{ method?, body?, form?: FormData, headers?, signal?, retryCsrf?, onProgress?: () => void }`。
  `form` 与 `body` 互斥，`form` 时**不设 Content-Type**（`:144-149`）；非 GET 自动带 `X-CSRF-Token`，
  403 `csrf_failed` 自动刷新会话并重试一次（`:164-174`）；401 清会话（`:175`）。
  **`payload.ok === false` 会抛 `ApiError`（`:122-129`）**——见 D21。
- `api.ts:282` `requestBlob(path, options)` → `BlobPayload { blob, disposition }`（`:221`）；docx 下载专用。
- `ApiError`（`:24`）字段 `status / detail / path / code`，getter `isAuth / isForbidden / isConflict / isRateLimited / isOffline`（`:39-53`）。
  `ErrorLike`（`:57`）**没有 `code`**，传给 `ErrorState` 前不要读 `code`。
- `telemetry.ts` `reportTiming`（`:42`）、`timeBrowserPhase`（`:73`）、`observePageResources`（`:90`）、`resetTelemetryWindow`（`:124`）。
  **绝不把 `request` 包进 `timeBrowserPhase`**（`lib/api` 自己计时）；页面级资源用 `observePageResources`。
- 读超时统一 `AbortSignal.timeout(READ_DEADLINE_MS)` + `TimeoutError → ApiError('数据加载超时，请重试。', { status:408, code:'read_timeout' })`，
  照抄 `_ops/ops-api.ts:20-40`；上传超时文案见 §4.2。

---

## 7. shared 转发候选（主代理串行冻结，实现方不要自建）

**结论先说**：`public/app/shared/` 里**没有宣传域模块**（已核对目录），所以本域大部分常量只能冻结在
`_outreach/model.ts`（§1.3）。真正值得走 `packages/shared` 四件套的只有下面三组，**全部由主代理串行落地，
三个实现切片一律不许新建/修改 `packages/shared`**。

四件套格式（与现有 `src/reimbursement-*.js` 一致，目录已核对）：
1. `packages/shared/src/<name>.js`：纯 ESM，**只 re-export 原生模块的符号**，不复制实现；
2. `packages/shared/types/<name>.d.ts`：手写类型（原生是 JS，无类型可推导）；
3. `packages/shared/package.json` 的 `exports` 增加子路径 `@njuredcross/shared/<name>`（**子路径 only，不动 barrel `index.js`**）；
4. `packages/shared/test/<name>.test.mjs`：parity 测试，逐符号断言与原生模块**同值同序**（含中文文案与数组顺序）。

### 7.1 候选 A：`upload-limits`（**最干净，优先**）

- 原生：`public/app/shared/upload-limits.js`，**零 import**（已核对），纯常量 + 纯函数。
- 精确符号：`MB`(:3)、`DIRECT_UPLOAD_MAX_BYTES`(:6)、`DIRECT_UPLOAD_THRESHOLD_BYTES`(:11)、
  `RELAY_UPLOAD_MAX_BYTES`(:16)、`SPREADSHEET_MIME_PATTERN`(:18)、`FILE_RULES`(:38，`Object.freeze` 数组)、
  `fileRuleFor(mimeType, filename='')`(:63)、`ALLOWED_UPLOAD_HINT`(:74)、`uploadTimeoutFor(bytes)`(:76)。
- 用途：showcase 批量上传的 20MB/30 张上限与超时时长按 `uploadTimeoutFor` 推导（§4.2 D22），
  不要在本域硬编码毫秒数。
- **落地前必查**：`src/reimbursement-limits.js` 是否已经转发过同一原生模块；若已存在则**直接复用现有子路径**，
  不要重复转发（重复转发会让 parity 测试出现两份真相）。

### 7.2 候选 B：`image-thumb`（浏览器纯函数，但依赖 canvas）

- 原生：`public/app/core/image-thumb.js`，`THUMB_MAX_EDGE = 480`、`THUMB_QUALITY = 0.72`（`:13-14`）、`makeThumbnail`。
- 只用 `document.createElement('canvas')` / `Image` / `toBlob`，**无框架依赖**，可转发。
- 注意：parity 测试只能在 Node 里断言**常量与函数导出形状**，像素级行为交给 Playwright（§8）；
  不要在 Node parity 里调 `makeThumbnail`（无 canvas 会炸）。
- 用途：§2.8 缩略图回填。`THUMB_MAX_EDGE/THUMB_QUALITY` 必须与服务端 `_thumbnails` 口径一致，**不许在 web 侧改值**。

### 7.3 候选 C：`member-picker` 的**纯逻辑部分**（模块整体不纯）

- 原生：`public/app/ui/member-picker.js` **import 了 `h`（dom.js）**，整模块**不可转发**。
- 但两个导出是纯数据变换，可**抽新纯模块**后转发（抽离动作属主代理，不是实现切片）：
  - `memberLookupHint(query, payload)`（`:25-42`）：命中返回 `null`；纯数字且长度 < 6 →
    `{ tone:'warning', title:'学号还没填完整', text:`「${keyword}」只有 ${n} 位，学号是 6–20 位数字，请补全后再查。` }`；
    否则 → `{ tone:'warning', title:'该成员未注册', text:`名册（全体成员表·26~27学年）里没有「${keyword}」，无法登记为美编。请先核对姓名或学号是否写错；若确是新成员，需联系管理员补录名册，补录后再回来登记。` }`。
    内部常量 `STUDENT_ID_MIN = 6`（`:19`，**未导出**，转发时要一并导出或在新模块里显式声明并加 parity 断言）。
  - `memberCards(members)`（`:48`）：按学号收敛重复行 + 统计同名人数，返回
    `{ id, name, studentId, faculty, email, sameName, label }[]`。**落地前需确认函数体无 DOM 依赖**。
- 用途：§2.3 美编登记的查无此人/学号不全提示与同名卡片。**两条中文文案必须逐字一致**，parity 测试要断言全字符串。
- 若主代理判断抽离成本过高：**退化方案**是把这两条文案与 `STUDENT_ID_MIN` 冻结进 `_outreach/model.ts`，
  并写一个 Node 侧 parity 测试 import 原生 `member-picker.js`（它会拉 dom.js，需 jsdom 或 stub）——
  **退化方案也要主代理决定，实现切片不许自行复制文案**。

### 7.4 明确**不可**转发的（不要尝试）

- `lib/attachment/store.js`：`:12` `import … from 'node:crypto'`，Node-only。
- `lib/attachment/review.js`：`:21-33` import `store.js` + `mail/subject.js`，Node-only。
- 因此 `BOARD_COLUMNS`、`CHANNELS`、`CATEGORY_OPTIONS`、`PUBLISH_FORMS`、`DELIVERY_LABELS`、`TASK_TYPES`、
  `STAR_LEVELS`、`SKILL_NAME_FALLBACK`、`SHOWCASE_CATEGORY_FALLBACK` 只能**冻结在 `_outreach/model.ts`**，
  由主代理另写一个 **Node 环境 parity 测试**（`test/outreach-contracts.test.mjs`）import 服务端模块逐值比对。
  这是本域唯一能防"前端字典漂移"的手段，**必须做**，且必须在实现切片开工前落地。

---

## 8. 合成数据与验收

### 8.1 前置：合成后端当前**不足以验收本域**（阻塞项，主代理先解决）

已核对的合成预览后端（`http://127.0.0.1:3121`）对宣传域是**只读且形状不全**：

- 写操作一律 **405**；`/api/console/showcase/items`、`/api/outreach/checklist`、`/api/outreach/assignees`、
  `/api/outreach/members`、`/api/outreach/schema-preview`、`/api/outreach/reviews/:id/chain`、附件相关 → **404**。
- board 的 `campaigns[]` **缺 `chain.steps/total/current/canReturn`**；skills/claims/media fixture **键名与真实响应不符**。
- 没有 `PREVIEW_OUTREACH` 之类的开关可打开完整宣传域。

因此**开工前**必须由主代理（不是三个实现切片）补齐合成 fixture，最低要求：
1. `overview` 的每条 campaign 带完整 `chain`（含 `steps[]`、`total`、`current`、`canReturn`、`done`）与 `publication`（含 `retryCount`）；
2. `checklist` 返回 21 项、分组顺序稳定；`assignees` 覆盖"配齐/缺人"两种；`members` 覆盖"唯一命中/同名多人/查无此人/学号不全"四种；
3. `schema-preview` 覆盖 `exists:true/false` 与 `missingColumns/extraColumns` 非空；
4. skills/claims/media 队列键名与 §1 表格一致，且各含空队列与非空队列两套；
5. showcase `items` 至少一条**已下架**条目，用来验 D12（当前 `showcaseFromRow` 不返回 `hidden`，fixture 要能表达"未知"与"已知下架"两种）。

**fixture ID 冻结**（探针里直接硬编码，不许运行时查询取第一个）：
`submission:preview-0` / `preview-1` / `preview-2`；showcase `sc-01`…`sc-13`；design `ds-01`…`ds-07`；
task `TSK-PREVIEW-01`…`TSK-PREVIEW-09`；claim `TSK-PREVIEW-C1`…`TSK-PREVIEW-C6`；已删除任务 `TSK-PREVIEW-GONE`。

### 8.2 通用断言（每条探针都要带）

- 基址：应用 `http://127.0.0.1:3100`，合成后端 `http://127.0.0.1:3121`。
- 登录**只用**：`await page.request.get('http://127.0.0.1:3121/preview/account/admin')`；
  **绝不请求 logout / 真实登录接口**，绝不在探针里写真实业务表（AGENTS.md）。
- 五套控制台主题各跑一遍：`porcelain` / `blueprint` / `botanic` / `atelier` / `archive`。
- 四个视口：`375` / `768` / `1280` / `1920`（960/1240 是布局断点，768 与 1280 分别落在断点两侧）。
- **0 条应用 console error**、**0 条应用 CSP 违规**（`next-devtools` 自身的噪声排除在外）。
  特别盯 `style-src 'self'` + nonce：**任何 `style={{}}` 内联样式都会报违规**，
  进度条/宽度必须走 CSS 自定义属性（`cssVars`）或 Tailwind 类。
- 每个 region 都要断言四态：skeleton（仅首次）→ 数据 → 空态 → `ErrorState` + 重试可用。
- 键盘可达：tab 条方向键、Drawer 焦点陷阱与 Esc、`confirmAction` 的短语输入、Checkbox 空格切换。
- 断言文案用**精确字符串**（§2–§4 已逐字给出），不要 `toContain` 宽松匹配关键提示。

### 8.3 只读探针（先跑，`outreach-readonly.spec.ts`）

1. `/console/outreach` 默认落 `board`；URL 无 `tab` 时被规范化为 `?tab=board`。
2. 九个 tab 逐个点击：URL `tab` 同步、`ConsoleMeta` 标题/面包屑正确、非法 `?tab=nope` 回落 board。
3. `?tab=showcase` 渲染的是**真实组件**（导入面板 + 列表都在），不是占位；与 `/console/showcase`  DOM 等价（除页头文案）。
4. `/console/showcase` 独立打开：标题 `宣传展示`、面包屑 `宣传中心 · 宣传展示`、导航高亮仍归「宣传管理」。
5. 深链 `?campaign=ds-01`（board）与 `?submission=preview-0`（public）各断言：目标 inspector/抽屉打开、
   无效 ID 走 §0.5 的警告/提示文案、参数被消费后从 URL 清除。
6. board：四个指标数值与 fixture 一致且**无 count-up**；六阶段计数条恒在（含 0）；
   `任务列表`/`阶段看板` 切换后行数一致；看板空列不渲染；阶段筛选后空态文案正确。
7. public：表格六列、搜索命中 `title/category/excerpt`、行菜单两项、`复制投稿编号` 写入剪贴板。
8. tasks：**与 board 共用一次 overview 请求**（用 `page.on('request')` 计数，切 tab 不新增 `/api/outreach/overview`）；
   空态按钮 `前往内容看板` 点击后 URL 变成 `?tab=board`（D14）。
9. wishlist/claims：**共用一次 `/api/console/tasks/claims`**（D19，同样用请求计数断言）；
   表单字段顺序、`其他` 条件字段显隐、四条校验文案与语气（inline vs toast）逐条命中。
10. skills/claims/media：待审 + 已审两表列名与排序可用性、inspector 定义列表行序、空态/空记录文案。
11. media：缩略图 404 时触发回填且**并发不超过 3**；`isArchiveRow` 不排队；预览按钮文案分支；
        单队列失败时**只有那一节**出现 `ErrorState`，另一节照常渲染（D10）。
12. schema：`已存在`/`待创建` 徽章、命中列 success+check、缺少/额外字段文案。
13. showcase：三个指标、Box 未配置 warning 逐字、导入面板三块折叠区的 `aria-expanded` 同步、
        链接解析（空行/超过 30 条）校验文案、列表八列与 inspector。
14. 刷新失败保留数据：拦截一次 overview 返回 500，断言旧数据仍在 + 下方 `ErrorState`（不是整页清空）。
15. 401/403：断言 region 被清空并出现 `ErrorState`（`async-region.tsx:78-81` 语义）。

### 8.4 MUTATING 探针（**最后跑**，`outreach-mutating.spec.ts`）

合成后端对写操作返回 405，所以**写路径用 `page.route()` 打桩**（stub 响应体按 §1 的形状），
这样既能验前端行为，又**绝不写真实业务表**。桩只在本 spec 文件内生效，**不得污染只读探针**。

1. 审核抽屉：21 项清单未勾满时 approve 被拦（文案含未确认项名）；`全部确认`/`清空` 与进度条 `aria-valuenow` 同步；
   return 空意见被拦；`canReturn:false` 时 return 被拦并给出 D6 长文案；
   article 初审缺美编、终审缺预期发布时间各被拦；**校验顺序与 §2.3 完全一致**。
2. 提交 body 断言（用 `route` 捕获请求体）：`checklist` **只含已勾选项**（D2）、
   `opinions` 过滤三字段全空行、`expectedLevel` 等于 `chain.current.level`、
   `expectedPublishDate` 为 `YYYY-MM-DD`、非 article 不带 `manualEditor`。
3. 意见 Word：`requestBlob` 路径 + 文件名取自 `Content-Disposition`，缺省回落 `审核意见-${title}.docx`；
   历史条目回落 `审核意见-${level}-${title}.docx`；下载后 objectURL 被回收。
4. 重发意见邮件：只改 `chain`，**不新增退回轮次**；`deliveryStatus !== 'sent'` 时是 warning 而非 success（D5）。
5. 排期抽屉：`publishForm` 是中文枚举、`plannedAt` 是 ISO（D3）；未勾人工确认被拦；400/409 都落在日期字段 inline。
6. 结果抽屉：failed 必填原因；**失败时也有 inline 分支**（D15）；成功后 inspector/抽屉关闭并 reload。
7. skills 通过定星：Drawer 里选 1–5，`3.5`/`abc` 不可能提交（D 校验等价）；驳回空原因被拦。
8. claims 通过：**必须先出 `confirmAction`**（D13），取消不发请求；approve body 带 `note: ''`。
9. media 精选确认：`confirmAction` 文案与张数一致；部分失败**只发一条 warning**（D20）；空选择不发请求。
10. media 删除通过：`tone:'danger'` + `requirePhrase:'删除'`，短语不对时确认按钮不可用；驳回无短语要求。
11. showcase 删除：`confirmAction` 文案含"Box 封面仍保留"；取消不发 DELETE。
12. **D12 回归**：编辑一条"上架状态未知"的条目，只改排序 → 断言 PATCH body **不含 `visible`**；
    手动拨动开关 → body 含 `visible` 且值正确。这是本域最高优先级的回归。
13. 草稿守卫：审核抽屉/排期/结果/showcase 编辑四处，改动后 Esc/点遮罩 → 出 `放弃未保存的修改？`；
    保存成功后再关 → **不出确认**（`markSaved()` 生效）；提交中（`isBusy`）关闭被拒。
14. 批量上传：FormData 字段名 `category` + 重复 `files`；**`ok:false` 的部分成功被 api 层还原成 payload**（D21），
    逐条结果留在页面上、imported/failed 各最多 12 行但标题给总数；超时映射成 `上传超时，网络太慢或已断开。`（D22）。
15. 手动入库：`category` 取导入面板当前分类；`ok:false` 走 warning `没有入库`。

### 8.5 运行顺序与判定

- 顺序：**只读全绿 → 再跑 MUTATING**。MUTATING 失败不得回写只读结论；两者分文件、分 report。
- 任一主题/视口出现应用 console error 或 CSP 违规即判失败（不是 warning）。
- 写路径探针**不得**依赖真实后端可写；若主代理后续打开了合成写模式，仍保留 `page.route` 版本作为回归基线。
- 探针里出现的任何 ID 必须是 §8.1 的冻结 fixture ID；**不许"取列表第一条"**（fixture 顺序一变探针就假绿）。

---

## 9. 未覆盖 / 待主代理确认

### 9.1 必须由主代理串行完成（实现切片不许碰）

1. **路由注册**：`web/components/console/routes.ts:20` 的 `CONSOLE_MIGRATED_ROUTES` 需加
   `/console/outreach` 与 `/console/showcase`。`routes.ts:15-18` 明确规定只能经主代理添加。
   未注册前 `ConsoleLink` 会把这两个地址当原生页整文档加载，**页面写完也验不出客户端路由**。
2. **`packages/shared` 三组转发 + parity**（§7.1–§7.3），以及 `_outreach/model.ts` 常量对服务端模块的
   **Node 环境 parity 测试**（§7.4）。字典漂移是本域最大的静默风险，必须先落地。
3. **合成 fixture 补齐**（§8.1 五条最低要求 + 冻结 ID）。当前后端形状不全，**只读探针都跑不绿**，
   这是开工前的硬阻塞。
4. **`web/app/globals.css` 与 `web/app/styles/**` 属共享地基**（NOTES.md:12）。本域只有
   `console-outreach.css` 一个预接线样式表（`globals.css:41`），归 pipeline；
   queues/showcase **只能写 Tailwind utilities**。若确实需要新样式表，必须由主代理接线，不许自行 import。

### 9.2 未能确定 → **主代理已逐条核定（2026-12-12）**

下列 11 条原本标「未核对」。**10 条已取证结案，实现方直接按结论写，不要再自行核查或自造替代品。**

| 原问题 | 裁定 | 取证 |
| --- | --- | --- |
| `shake` 的 web 等价物 | **用 `shake()` from `@/lib/motion`**。WAAPI 实现，不注入 `<style>`，reduced-motion 直接 return ⇒ CSP 安全。**禁止各切片自造抖动。** | `web/lib/motion.ts:89-101`；已落地调用方 `_outreach/pipeline/review-drawer.tsx:222` |
| 格式化函数 import 路径 | **`import { bytes, fullDateTime, date } from '@njuredcross/shared/format'`**（30 个导出，全部 re-export 自 `public/app/core/format.js`）。`statusTone` 刻意不在此，走 `/status-tone`。 | 已落地调用方 `_outreach/pipeline/attachments.tsx:14` |
| CSS 自定义属性 helper | **`setCssVars` / `useCssVars` from `@/lib/use-css-vars`**（`CssVars` 类型在 `:16`）。进度条宽度走 `--w`。 | `web/lib/use-css-vars.ts:16,19`；已落地 `_outreach/pipeline/checklist.tsx:16,48,74` |
| 待办刷新方法名 | **同名 `refreshTodos`**，另有 `refreshPage` / `refreshToken` / `openInspector` / `closeInspector`。 | `web/components/console/chrome.tsx:25-42` `ConsoleChromeValue` |
| 表格状态持久化落点 | **URL，不是 localStorage**。用 `tableStateOptions({prefix,sortKeys,defaultSort,clearTargets})` from `@/lib/table-state`，内部 `window.history.replaceState`（不 pushState、不触发 Next 导航），`clearTargets` 深链消费一次后清空。 | `web/lib/table-state.ts:26`；跨域共享，已被 volunteers-board / community-legacy / birthday 两 region / `_outreach/pipeline/public.tsx` 使用 |
| `memberCards` 是否纯 | **纯，且已转发**。`memberCards` + `memberLookupHint` 走 `@njuredcross/shared/member-lookup`；DOM 轨 `memberPicker` 仍 native-only。§7.3 候选关闭。 | `packages/shared/src/member-lookup.js` |
| `upload-limits` 是否已转发 | **已转发，直接用 `@njuredcross/shared/upload-limits`**（9 个导出：`ALLOWED_UPLOAD_HINT`/`DIRECT_UPLOAD_MAX_BYTES`/`DIRECT_UPLOAD_THRESHOLD_BYTES`/`FILE_RULES`/`MB`/`RELAY_UPLOAD_MAX_BYTES`/`SPREADSHEET_MIME_PATTERN`/`fileRuleFor`/`uploadTimeoutFor`）。§7.1 改为复用，**不新建子路径**。`image-thumb` 同样已转发（§7.2 关闭）。 | `packages/shared/src/upload-limits.js`；`packages/shared/package.json` exports |
| `/console/showcase` 导航高亮 | **已消费，无需额外工作**。rail 与 ⌘K 都经 `consoleSection(pathname)` 取别名。 | `console-nav.tsx:112,211`、`console-shell.tsx:355`、`command-palette.tsx:16` |
| 附件灯箱 | **已落地，只此一处**。`_outreach/pipeline/attachments.tsx:35` 用共享 `Modal` + `className="lightbox"`；`.lightbox*` 几何由 **`console-support.css`** 提供（不是本域 stylesheet，原注释已更正）。未上升为 ui 原语。 | `web/app/styles/console-support.css`、`showcase.css` 命中 `.lightbox`；`console-outreach.css` 无 |
| 21 项检查清单 fixture | **已齐，阻塞解除**。`GET /api/outreach/checklist` 在 3123 返 **200 / 21 项 / 8 组**（内容 5、表述 3、隐私 3、图片 2、格式 3、排版 3、后台 1、发布 1），id 形如 `CHK-PREVIEW-01`。§8.4 第 1 条「全勾才能通过」**可验**。 | `scripts/preview-outreach-fixtures.mjs:99,111,358,547-549`；实测 payload |

**全部 11 条已结案（2026-12-12 复核最后一条）：**

- **board inspector 的 subtitle 与定义列表行序 —— 已实现且与原生逐字一致，无需改动。**
  取证对照 `outreach.js:1066-1112` vs `_outreach/pipeline/board.tsx:116-180`：
  `subtitle: item.source`（`:119`）；`row-3 row-wrap` = StatusFor + Badge(neutral, shield)（`:122-127`）；
  定义列表**四行同序**「内容标识 / 投稿人 / 提交时间 / 授权状态」（`:128-135`）；
  `hr.outreach-divider`（`:136`，几何在 `console-outreach.css:48`）；
  `stack-2` 摘要 + `content-preview t-secondary`（`:137-140`）；
  无 review 的 info notice 文案**逐字相同**（`:162` vs 原生 `:1096`）；
  publication 七行同序、两个条件行同样 `: null`（`:164-179` vs 原生 `:1097-1111`）。
  **本条属规格未抄录，不是实现缺陷**——实现者当时已照原生落地。

> §8.1 原记「合成后端当前不足以验收本域」已随 checklist fixture 落地而**部分解除**：
> 只读半段与「全勾才能通过」写半段现在都可跑。仍需独占后端窗口，见 §8.5。

### 9.3 本文有意不做的事

- 不新增 UI 原语、不改 `web/lib/**`、不改 `components/ui/**`、不动 `_reimbursements/**`（只读引用两个 helper）。
- 不引入轮询：本域**原生就没有** `setInterval` / `watchMaterialChanges`（已核对两页 0 命中）。
  真实问题是重复全表读与写后全量 reload，按 D8/D19 处理，**不要顺手加 polling**。
- 不做百分比上传进度（`RequestOptions.onProgress` 拿不到百分比，§4.2 D22）。
- 不在前端回显任何 token / `.env` 值；Box 未配置提示只出现变量名（§4.1）。