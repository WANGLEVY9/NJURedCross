# CONSOLE_REIMBURSEMENTS_SPEC — `/console/reimbursements` 域（管理端财务）

主代理逐行核实 `public/app/console/pages/reimbursements.js`（160 行）与
`reimbursement-finance.js` 头部后写下。**实现前必读 NOTES.md §3、§9、§10、§11.13。**
与原生冲突时以本文件为准，并在报告里说明。

---

## 0. 最重要的发现：这是一个 dispatcher，不是一个页面

`reimbursements.js:19-24` 逐字逻辑：

```js
const initialQueue = permissions.includes('initial') && (query.get('view') === 'initial' || query.has('request'));
if (!initialQueue && workflow.financeWorkspace && permissions.some(p => ['final','view','payment'].includes(p)))
  return financePage({ workflow });
```

**同一个 URL 渲染两个完全不同的工作台。** 预览账号 `preview-admin` 拥有全部权限，
所以裸 `/console/reimbursements` 落到**终审财务工作台**，不是初审队列。
要拿初审队列必须带 `?view=initial` 或 `?request=<id>`。

> 不知道这条就会照着错误的默认面「验收通过」。两个 Agent 都必须先确认自己看到的是哪一面。

**dispatcher 已由主代理冻结**，见 `components/console/_reimbursements/dispatcher.tsx`。
两个实现方都不许改这个分支，也不许改 `api.ts`。

---

## 1. 已冻结的共享件（只 import，不改）

`web/components/console/_reimbursements/api.ts`：
`reimbursementsApi`（config / list / finance / ledger / activities / summaries / analyze / review）、
`reimbursementAmount(cents)`、`REVIEW_STATUS_OPTIONS`、`may(workflow, permission)`、
`initialStage(item)`，以及 `ReimbursementConfig` / `ReimbursementWorkflow` /
`ConsoleReimbursementRequest` / `ReimbursementBundle` / `ReimbursementExpenseItem` 等类型。

端点全在**生产根** `/api/reimbursements`。金额一律**分**。
`status` 是英文枚举做逻辑，`statusLabel` 是中文串做展示，**不要拿中文做分支**。

文件所有权：

| Agent | 独占组件 | 独占 CSS |
| --- | --- | --- |
| queue | `_reimbursements/queue.tsx` + `_reimbursements/queue/**` | `console-reimbursements-queue.css`（`.rb-queue`） |
| finance | `_reimbursements/finance.tsx` + `_reimbursements/finance/**` | `console-reimbursements-finance.css`（`.rb-finance`） |
| summary | 见 §4.4 | `console-reimbursements-summary.css`（`.rb-summary`） |
| ledger | 见 §4.4 | `console-reimbursements-ledger.css`（`.rb-ledger`） |

四个 CSS 的 import 已预接 globals.css。**任何 Agent 都不许改 globals.css、
`api.ts`、`dispatcher.tsx`、`components/ui/**`、`lib/**`、`packages/shared/**`、`scripts/**`、`public/**`。**

---

## 2. 初审队列（queue Agent）

原生 `reimbursements.js:25-159`。

### 2.1 列表
- 状态筛选七个选项，见 `REVIEW_STATUS_OPTIONS`，**顺序与文案照抄**。
- 默认值按权限决定（:78，只设一次）：`initial → 'pending'`，否则 `final → 'final_pending'`，
  否则 `payment → 'approved'`，否则 `''`。
- 过滤语义（:46-51）：`'paid'` 匹配 `paymentStatus === 'paid'`；
  其余值匹配 `status === filter` **且 `paymentStatus !== 'paid'`**；`''` 全放行。
- 计数串逐字：`当前 ${items.length} 份申请 · 初审 ${初审数} 份 · 复审 ${final_pending 数} 份`。
  初审数 = `initialStage` 为真的条数（`pending` 或 `initial_returned`）。
- **按 `activityId` 分组**（无活动归 `''` 一组），组标题
  `${activityName || '未关联活动'} · ${n} 份申请`，保持首次出现顺序。
- 行内：姓名 + 状态徽标、事由、编号、发票核对摘要、金额、一个操作按钮。
- 按钮文案与变体（:58）：`mayHandle` → `final_pending ? '复审材料' : '初审材料'`；
  否则 `mayPay` → `'登记打款'`；否则 `'查看记录'`。前两者 secondary，后者 ghost。
- 空态：`当前没有此状态的申请` / `可切换为“全部”查看记录，或刷新获取最新审核任务。`
- 工具条：状态筛选 + 计数 + 「刷新申请」。
- 页头 actions：`终审财务工作台`（有 final/view/payment 时）、
  `活动报销汇总`（**仅 final 或 view**）、`总表与明细导出`（**仅 `workflow.ledger === true`**）。
  三者都是 console 内部链接。

权限判定逐字：
```js
mayHandle = initialStage(item) && may('initial') || item.status === 'final_pending' && may('final')
mayPay    = workflow.paymentRegistration === true && may('payment') && item.paymentEligibility?.eligible
```

### 2.2 深链 `?request=<id>`
首次加载后打开一次审核抽屉（`linkedRequestOpened` 只触发一次）。找不到就静默不打开。
**注意 dispatcher 会因为 `request` 存在而强制走队列面**，即使账号有 final 权限。

### 2.3 审核抽屉（:89-155）
- `openDrawer`，标题 `报销材料 · ${item.code}`，**width 1050**，
  两栏：左材料明细、右「申请与审核」侧栏。
- 材料明细 `withPreview: true`、`originalsFirst: true`、
  `mergedFirst: workflow.activityReview`。
- 侧栏：v3 且可操作且非终审 → 初审编辑器；否则只读申请信息。
- `initial_returned` 行额外 warning：
  `复审意见：${history.findLast(e => e.action === 'final-return')?.note || '请核查审核记录。'}`
- 决议区：勾选「已逐份核对原材料与申请金额」+ 审核意见（multiline，rows 3，maxlength 1000，
  hint「退回时必填，请说明需补充的内容。」）。
- **v3 + activityReview + final_pending 时，「通过」不是动作而是一条链接**：
  `前往活动终审` → `/console/reimbursements/summary?activity=<activityId>`。
  逐份 final-approve 会被 `lib/reimbursements/workflow.js:30` 拒绝。
- 其余按钮文案：v1 `审核通过`/`退回补充`；v2+ 终审 `复审通过`/`退回初审`；
  初审 `初审通过并送复审`/`退回申请人补充`。
- 校验顺序（:128-139）：退回必须有意见（否则 field error +「请先填写审核意见后退回」+ focus）；
  通过必须 `editor.read()` 通过且勾选核对（否则 `aria-invalid` + warning + focus）。
- 二次确认 `confirmAction`：title = `${按钮文案}？`，
  description = `${name} · ${金额} · 第 ${revision} 版材料。`，
  confirmLabel `确认通过`/`确认退回`。**取消不报错、不提交。**
- 提交 body：`{ action, revision, note, stateVersion(v>=2), materialsChecked, changes? }`。
  `action` = v1 `approve|return`；v2+ `${final|initial}-${approve|return}`。
- 提交期间禁用两个按钮与两个控件；失败在抽屉内 inline 报错「审核未完成」；
  成功关抽屉并 reload 列表。
- 抽屉关闭必须 dispose 材料预览与编辑器，**不能泄漏 object URL**。

### 2.4 其他
- 发票核对：`createInvoiceChecks(api.analyze, { includeSupporting: true })` 的 React 等价，
  对 `mayHandle` 的行预热，行内显示 `invoiceCheckSummary`。
- `watchMaterialChanges(..., { types: ['reimbursement-created'] })` → reload。
  React 侧用现有的材料变更订阅等价物；没有就退化为手动刷新并在报告里说明。

---

## 3. 终审财务工作台（finance Agent）

原生 `reimbursement-finance.js`（218 行）+ 四个辅助模块：
`reimbursement-finance-nav.js`(12)、`reimbursement-finance-dialogs.js`(80)、
`reimbursement-finance-activity.js`(33)、`reimbursement-payment.js`(42)、
`reimbursement-request-edit.js`(23)。**自己读这些源码**，本节只固定已知约束。

- 四个 tab 由 `?view=` 选择：`items | activities | payments | records`，
  非法值回落 `items`（:22-23）。**URL 可寻址，必须保留。**
- 过滤器：活动类别 / 活动（searchable）/ 处理状态 / 搜索（maxlength 160，
  placeholder「活动、支出项目、申请人、编号」）/ 分组方式。
- 分组四选项逐字：`活动类别 → 活动` / `活动 → 申请人` / `申请人（跨活动汇总）` / `平铺列表`；
  **payments tab 默认 `person`，其余默认 `activity`**。
- 状态六段逐字：`pending 待初审 / final_pending 待终审 / initial_returned 退回初审 /
  returned 待申请人补充 / approved 待打款 / paid 已打款`。
  注意这里 `final_pending` 的文案是**待终审**，与初审队列的「待复审」不同，不要统一。
- 类别下拉 = `REIMBURSEMENT_ACTIVITY_CATEGORIES`，
  **仅当存在无类别或「未分类」的活动时才追加「未分类」选项**（:39-40）。
- 刷新用递增 sequence 守卫（:32-35），过期响应必须丢弃。
- 金额合计一律分求和后再格式化。
- 批量选择、打款登记、资金对话框、活动对话框、申请编辑都走冻结 overlay 契约：
  **Drawer 用于创建编辑，Modal 只用于不可逆确认**，`confirmAction` 取消返回 false 不 throw。
- 草稿守卫用 `useDrawerDraft`，**保存后只 `markSaved()`，不要 `release()`**（NOTES §11.13）。

---

## 4. 活动汇总（summary Agent）与台账（ledger Agent）

### 4.0 先读这一条：summary 也是 dispatcher

`reimbursement-summary.js:25-29`：

```js
const initialConfig = await api.config(), useWorkspace = initialConfig.workflow?.financeWorkspace === true;
if (useWorkspace && !new URLSearchParams(location.search).has('activity')) {
  const { default: financePage } = await import('./reimbursement-finance.js');
  return financePage({ view: 'activities', workflow: initialConfig.workflow });
}
```

**裸 `/console/reimbursements/summary` 不是汇总页，是财务工作台的「活动终审」tab。**
拿裸 URL 验收会对着错误的屏幕报「通过」。

web 侧的做法（**有意偏离原生，已批准**）：无 `?activity=` 且 `financeWorkspace === true` 时
`router.replace('/console/reimbursements?view=activities')`，把别名收敛到规范 URL。
不要为此去改 `finance.tsx`（它只认 URL 上的 `?view=`，没有 view prop，且归 finance Agent 所有）。

**验收 URL 必须带活动 ID**：`/console/reimbursements/summary?activity=RB-ACT-03`。
ledger 的验收 URL 是 `/console/reimbursements/ledger`（它不是 dispatcher）。

### 4.1 已冻结、可直接 import 的件

新增六个 shared 转发（`packages/shared`，97/97 测试绿，均已从 `web/` 实测可 import）：

| subpath | 导出 |
| --- | --- |
| `@njuredcross/shared/reimbursement-finance-contract` | `FINANCE_TABS` / `financeSelection` / `financeRowKey` |
| `@njuredcross/shared/reimbursement-groups` | `isOrderPayment` / `reimbursementMaterialGroups` |
| `@njuredcross/shared/reimbursement-cross-checks` | `evidenceAmountCents` / `reimbursementCrossChecks` |
| `@njuredcross/shared/invoice-checks` | `createInvoiceChecks` / `invoiceCheckSummary` |
| `@njuredcross/shared/reimbursement-ledger-fields` | `LEDGER_COLUMNS`(13) / `ITEM_LEDGER_COLUMNS`(30) |
| `@njuredcross/shared/reimbursement-form` | `REIMBURSEMENT_FORM_FUND_ACCOUNT` |

**不要再本地移植这些符号。** queue 的 `queue/checks.ts` 与 finance 的 `finance/model.ts`
里的前向副本由主代理后续收敛，新 Agent 一律走 shared。

`_reimbursements/api.ts` 已补齐 summary/ledger 需要的全部动词（**只 import，不改**）：
`saveActivity` / `summaries` / `summaryDetails` / `previewSummary` / `createSummary` /
`reviewSummary` / `requestDetails` / `editRequest` / `registerPayment` /
`ledgerExport` / `ledgerArchive` / `operationKey`，以及类型
`ReimbursementActivityRecord` / `SummaryForm` / `SummarySelection` / `SummarySettlement` /
`SummaryCreateBody` / `SummaryRecord` / `SummaryOutstanding`。

**`SummarySettlement.amount` 是「元」字符串**（最多两位小数），服务端自己转分
（`local-summary.js:87-89`）。发分会被正则拒绝。这是最容易静默错的一条。

二进制下载一律走 `requestBlob`（`lib/api.ts`，返回 `{ blob, disposition }`，
上报 `binary` phase）。**不要手搓 fetch + CSRF**——原生 ledger:43-45 那样做是历史遗留，
迁移要修掉它，不是复刻它。

跨域组件（**只 import，不改**）：
- `queue/bundle-details.tsx:316` `BundleDetails` —— summary 的「查看材料」抽屉用它。
- `queue/payment-drawer.tsx:28` `PaymentDrawer({ item, onOpenChange, onSaved })` ——
  这是 `reimbursement-payment.js` 的单笔登记，**ledger 行内「登记打款」用它**。
  注意别拿错：`finance/payment-drawer.tsx:31` 是批量 `financePaymentDialog`，签名不同。
- `finance/request-editor.tsx:90` `RequestEditor` —— summary 的「修改信息」用它。

PDF：沿用 portal/queue 的先例，**新标签页打开或下载**，不做 pdfjs canvas 内嵌
（端点带 `X-Frame-Options: DENY` + attachment）。这是已批准的偏离。

### 4.2 summary 权威语义（`reimbursement-summary.js` 423 行）

**权限与不可用分支**
- `mayReadActivity = !useWorkspace || permissions.some(p => ['final','view'].includes(p))`(:30)。
- 不可用：neutral notice 用 `config.message`。
- 无权限：warning「活动终审资料面向终审与财务查看账号开放。」title「当前账号没有活动终审查看权限」，
  button「返回财务管理」href `/console/reimbursements`。
- `mayGenerate = permissions.includes('final')`；`activityReview = workflow.activityReview === true`。
- `preview` / `edit` 按钮 `hidden = !mayGenerate`。

**核定金额与日期**
- `settlementCents(value,row)`(:16-20)：`/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/`，
  且 `cents <= (row.schoolLimitCents ?? row.amountCents)`，否则 null。
- `localDate()`(:22) = `toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})`。

**字段**(:38-42)：`summaryActivity`(searchable)、`summaryHandlerName`(required,50)、
`summaryHandlerPhone`(required,50,hint「自动使用终审账号联系电话；账号未填写时可在此补齐。」)、
`summaryFillDate`(date,默认 localDate,required)、`summaryMerge` checkbox「合并相同项目与备注」
desc「保留每行对应的原申请；不同备注仍分行。」

**load**(:73-89)：`Promise.all([activities(), list(), summaries(), config()])`；
finance 数据 `useWorkspace ? api.finance() : 由 requests.flatMap 派生`。
`useWorkspace && mayGenerate && !operator.phone` → `request('/api/auth/account')` 取
`account.phone` 兜底，失败静默（缺资料就留成显式必填）。
`handlerName/Phone` 有值即 `readOnly`。`merge.hidden = activityReview` 且强制不勾选。
errorTitle「活动汇总暂不可用」。

**活动下拉**(:91-94)：previousId = 当前值 || `?activity=`；option 文案 `${name}${date?' · '+date:''}`；
值不存在则回退 `activities[0]`。`?summary=<id>` 一次性打开记录抽屉(:96-97)。

**结构**(:98-108)：panel `material-summary-panel` > body `stack-5` >
toolbar(activity + edit/「新建活动资料」ghost plus + editHint + activityInfo)、
materialSection「支出条目与材料顺序」/「勾选要纳入的支出，排序同时应用于报销表和附件。调整核定金额须填写原因。」、
candidatesSlot、orderSlot、handler 三字段、merge、feedback、decisionFeedback；
footer 含 selectionCount + caption（`activityReview ? '先生成草稿预览，再确认终审通过。退回按整笔申请处理。' : '核对支出及材料顺序后生成报销单。'`）+ returnAll + preview；
第二 section「已生成的汇总」/「草稿可继续终审，终审通过后进入待打款。」+ historySlot。

**updateCount**(:111-121)：`已选择 ${n} 项支出 · 核定合计 ${total}`，total 含 null 则「待校验」；
`preview.disabled = !mayGenerate || !entries.length || loading`；
pending = 去重 requestId 数；`returnAll.hidden = !activityReview || !mayGenerate || !itemOrder.length`；
文案 `pending ? '退回本批 ${pending} 笔申请' : '退回所选申请'`。

**候选**(:122-152)：`eligibleRows = financeItems.filter(activityId===item?.id && canSummarize)`；
**默认勾选前 20 笔候选的条目**；activityInfo details `${name} · ${category||'未分类'} · 活动资料` + 五项 definitionList；
空态 `materialEmpty(item?'暂无可汇总申请':'先选择活动', …, 'file')`；
unlinked notice `${n} 笔申请缺少活动关联或明细，待用户端对接后再参与汇总。`；
>20 notice「可汇总申请超过 20 笔，本次默认勾选前 20 笔。」；
history 行 `${activity.name} · ${amount}` + `${code} · ${n} 笔申请 · ${m} 行支出`，
按钮 `draft && mayGenerate ? '预览与终审' : '查看与下载'`；空「尚未生成汇总表。」；
activityReview 两条 warning：`${n} 项尚未完成初审，本批不会纳入…`、
`非南京大学抬头，请按实际渠道另行报销：${applicant · label join 、}`。

**顺序表**(:153-203)：itemOrder 保序追加；
`crossChecks = reimbursementCrossChecks(request, bundle, analyses||[])`（**走 shared**）；
limit = `schoolLimitCents ?? amountCents`；draft 默认 `(limit/100).toFixed(2)`；
checkbox aria `纳入${label}`，**非 workspace 时勾选整份申请的所有条目**；
amount number min0 max limit/100 step .01、reason maxlength300 placeholder「金额减少时必填原因」，
非 workspace 时 amount readOnly / reason disabled；aria `${label}核定金额` / `${label}核定原因`；
`sharedInvoice = materialRulesVersion===1 && singleOrderConfirmed`；
发票完整性按 `source.startPage..endPage` 全覆盖；
`checked()` span class `finance-check is-${state}`，符号 ✓/✕/○，后缀 无需核验/''/有异常/待核对；
四检查 抬头/疑似红章/金额（`amountScope==='order'` 时标签「订单总额（分摊需人工确认）」）/物资名；
上移/下移 ghost sm，端点 disabled，aria `上移${label}`；
表头 10 列 `['纳入','顺序','支出项目','申请人','原申请金额','核定金额（元）','核定原因','核验提示','材料','条目操作']`；
「查看材料」→ `BundleDetails` 抽屉 width **1000**；
「退回初审」(`activityReview && mayGenerate`)；「修改信息」(`useWorkspace && mayGenerate`) → `RequestEditor`，
onDone 清空 settlements 并 reload；
`orderSlot.hidden = !itemOrder.length || !mayGenerate`；
scrollHint「横向滑动表格可查看核验、材料与退回操作。」

**退回初审**(:205-248)：按 requestId 聚合 cents/labels；抽屉 width **720**，
title `groups>1 ? '退回本批 ${n} 笔申请' : '退回初审 · ${applicant}'`；
warning `将退回初审：${applicant · amount · n 项 join ；}。`；
draftCodes notice `相关草稿 ${codes} 需在退回后重新生成。`；
note `activityReturnNote` multiline rows3 max1000 required
hint「退回整笔申请，包括该申请下的所有支出。原因会记入审核记录，由初审人跟进。」；
submit 文案 `groups>1 ? '确认退回 ${n} 笔申请' : '确认退回初审'`；
空值 → 「请填写退回原因」+focus；attempted 去重；
逐组 `review(requestId,{action:'final-return',revision,stateVersion,note})`；
部分失败 notice `已退回 ${n-failed} 笔。未完成：… 。关闭窗口后可按最新状态重新选择。` title「部分申请未退回」+reload；
全成功 close+reload+success `已将 ${n} 笔申请退回初审。`

**活动资料编辑**(:249-279)：抽屉 width **680**，title 编辑/新建活动资料；
7 字段（name required100、category options、campus 四校区、date、location100、
participantCount number 1..100000、description multiline rows4 max1000）；
intro「可先保存名称；生成报销表前须补齐下列活动资料。」；formgrid；
name 空 → 「请填写活动名称」；
body 全 trim + `unitName='南京大学红十字会'` + `fundAccount=REIMBURSEMENT_FORM_FUND_ACCOUNT`（**走 shared**），
非 workspace 删 category，participantCount `''→null`；`saveActivity` 带 id+revision；
成功后 append option/选中/清空 selection/close/reload/renderCandidates(true)。

**生成预览**(:280-346)：校验顺序 =
① handler 三字段（「请填写此项」+focus）→
② 活动缺字段 `[['date','活动日期'],['location','活动地点'],['participantCount','活动人数'],['description','目的与内容'],['unitName','单位名称']]`
→ promptActivityEdit(`请先补齐：${labels}。`) →
③ 逐行 settlement（无效或改了金额没填原因 → focus + 两条精确文案）。
body = `{itemOrder, activityId, activityRevision, selections[{requestId,revision,itemIds?,stateVersion?}],
settlements?, mergeSameItems, form{...}, idempotencyKey: operationKey()}`。
- **activityReview 分支**：fingerprint = `JSON.stringify({...body,idempotencyKey:''})`，
  变了才换新 key（draftAttempt），直接 `createSummary(duplicateMaterialsConfirmed:false)` → showRecord+reload。
- **非 activityReview**：`previewSummary` → 抽屉 width **860** title「活动报销表预览」，
  含 formTable、重复材料 warning + duplicateCheck「已人工核对相同材料，没有重复申报金额」、
  `后附 ${n} 笔申请材料，共 ${pages} 页。审批签字与公章栏留空。`、materialDirectory、unmergedLinks；
  create「生成报销表与材料包」→ 未勾选 warning「请先核对重复材料并勾选确认。」+focus →
  `confirmAction('确认生成活动汇总？', desc '${name} · ${n} 笔 · ${amount}。生成后标记为已纳入汇总，不表示付款完成。', confirmLabel '确认生成')`
  → `createSummary` → setBody(recordBody)+footer「完成」；
  错误 title「生成未完成，申请未重复纳入」；
  外层 catch 含「请先补齐活动」→ promptActivityEdit，否则 title「暂不能生成汇总」。

**记录抽屉**(:347-371)：width **1050**，title `${activity.name} · ${code}`；
`actionable = protocolVersion===2 && status==='draft' && mayGenerate`；
两 checkbox「已核对完整报销表及全部合并材料」(activityFinalChecked)、
「已确认本次活动申请范围和重复材料，不遗漏或重复申报」(activityFinalScope)；
note「终审意见」max1000 hint「退回初审时必填。」；
approve「终审通过，进入待打款」primary / back「退回初审」secondary；
通过需两勾否则 warning「请先核对完整材料并确认本次申请范围。」；
退回需 note 否则「请填写退回初审的原因」+focus；confirmAction 两套文案；
`reviewSummary(id,{action:'approve'|'return',stateVersion,materialsChecked,scopeConfirmed,note})`。

**页头与返回**(:373-375)：title/crumb「活动报销汇总」，
node class `view wspad wspad--wide material-summary finance-operations-surface console-operations-redesign`，
pageHead label「财务报销」title「活动终审」desc「核定支出并预览报销材料。需要修改的申请可以直接退回初审。」
action「返回活动列表」href `/console/reimbursements?view=activities`，useWorkspace 时 finance tabs('activities')。

**报销表**(:378-391)：h2「南京大学活动费报销表」；经办人行；
meta 四行（单位名称/经费卡号、活动名称/活动日期、活动人数/活动地点、目的内容 colspan3）；
lines 表头 `['支出项目','金额（元）','备注']` + 合计行 `大写：${amountUpper}`；
签章「单位负责人审批：」「单位公章：」；details `查看 ${n} 笔来源申请`。

**记录正文与下载**(:392-423)：PDF 新标签页；
两个下载按钮（「下载活动报销表」secondary formUrl；有 unmergedAttachments 时「下载 PDF 材料合集」否则「下载完整材料包」primary packetUrl），
都带 `download` 属性；四种 notice 按 protocolVersion/status；outstanding/duplicateMaterials warning；
材料目录页码表述 `材料包第 ${start}–${end} 页` / `${n} 页` / 'Word 原件另附'。

### 4.3 ledger 权威语义（`reimbursement-ledger.js` 107 行）

- `workflow.ledger !== true` → warning「报销台账暂不可用，请返回审核页面查看记录。」
- `enabled = permissions.some(['final','view'])`；`exportPanel.hidden = !enabled`。
- 8 个状态选项：`''`全部 / pending待初审 / final_pending待复审 / initial_returned复审退回初审 /
  returned待申请人补充 / approved待打款 / paid已打款 / legacy旧流程待核查。
- 5 个 filter：activityId / status / from / to / search（姓名／编号／事由，maxlength100）。
- 导出 mode `requests|items`；默认列 requests=`['code','applicant','activity','amount','status','expenseDate','paidDate']`、
  items=`['code','applicant','activity','status','expenseLabel','expenseAmount','invoiceNumber','invoiceDate','invoiceAmount']`。
  列定义**只从 shared `LEDGER_COLUMNS` / `ITEM_LEDGER_COLUMNS` 取**。
- 导出：`reimbursementsApi.ledgerExport({mode, columns, filters})` → `{blob}` → objectURL →
  文件名 items?'报销项目及发票明细.xlsx':'报销总表.xlsx'。空列 warning「请至少选择一列。」；成功「已按当前筛选条件导出。」
- 归档：`ledgerArchive({month, activityId}, AbortSignal.timeout(60000))` → 文件名 `${month} 待报销.zip`；
  月份空 → `setError('请选择归档月份')`。
- 导出面板 caption「身份证和银行卡字段不提供导出。明细按项目分行；申请金额和打款金额只在本申请首行列出，避免重复累计。发票识别结果需人工核对。」
- load 有序列守卫（`++sequence`）；totals 三块（申请/待打款/已登记打款）；
  表头 `['申请编号','申请人','活动','金额','状态','费用日期','操作']`；
  行内 `canRegisterPayment` → 「登记打款」→ `requestDetails` + `PaymentDrawer`(onDone:load)，否则 paidDate；
  `retainUntil` → `原件至少保留至 ${…}`；空「当前筛选没有申请。」
- 订阅 `watchMaterialChanges(load,{types:['reimbursement-created']})`（web 侧用 `queue/sync.ts` 的等价物）。
- pageHead title「报销台账与明细导出」desc「按活动、状态及活动日期查看申请与打款登记。」action「返回工作台」；finance tabs('records')。

### 4.4 文件所有权（本轮）

| Agent | 独占组件 | 独占 CSS |
| --- | --- | --- |
| summary | `app/(console)/console/reimbursements/summary/page.tsx` + `_reimbursements/summary.tsx` + `_reimbursements/summary/**` | `console-reimbursements-summary.css`（`.rb-summary`） |
| ledger | `app/(console)/console/reimbursements/ledger/page.tsx` + `_reimbursements/ledger.tsx` + `_reimbursements/ledger/**` | `console-reimbursements-ledger.css`（`.rb-ledger`） |

两个 CSS 的 import 已预接 globals.css。**不许改 globals.css、`api.ts`、`dispatcher.tsx`、
`queue/**`、`finance/**`、`components/ui/**`、`lib/**`、`packages/shared/**`、`scripts/**`、`public/**`。**
跨域只能 import，不能编辑；需要的导出若不存在，在自己的域内实现并在报告里列出。

---

## 5. 合成数据与验收

3121 以 `PREVIEW_REIMBURSEMENTS=1` 运行。当前账号 `preview-admin` 全权限。
全量 5 份申请（4 份自有覆盖 `approved|final_pending|returned|pending`，1 份他人），
7 个活动 5 个分组，1 个活动汇总已终审通过。三种二进制下载都是真 PDF。

**登录只用 GET** `http://127.0.0.1:3121/preview/account/admin`，**绝不 logout**：
`signedIn` 是模块级全局，登出会翻转其他 Agent 的登录态。

验收：375/768/1280/1920 无横向溢出（测量排除 off-canvas `aside.nav` 与可横滚祖先）；
五个 console 主题 porcelain/blueprint/botanic/atelier/archive；
**0 应用代码控制台错误 / 0 应用代码 CSP 违规**（排除 `next-devtools` chunk）。
两个面都要各自验收：裸 URL（finance）与 `?view=initial`（queue）。