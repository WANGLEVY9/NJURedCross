# REIMBURSEMENTS_SPEC — `/reimbursements`（财务报销，公众端）

主代理逐行核实 `public/app/portal/pages/reimbursements.js`（424 行）后写下。
**实现前必读 NOTES.md §3（冻结契约）、§10（验收口径）、§11.11（CSP/样式）。**
本文件是裁定，不是建议；与原生行为冲突时以本文件为准，并在报告里说明。

---

## 0. 为什么拆成两个 Agent

原生页是一个 424 行、约 15 个互相牵制的状态变量的密集表单。单个 Agent 有 150 回合硬上限，
不可能同时把只读面和提交流做到验收级。因此**串行冻结契约后按文件域拆**：

| Agent | 负责 | 独占文件 |
| --- | --- | --- |
| A `portal-reimbursements-view` | 页面壳、config 门控、我的报销表、详情抽屉、深链、刷新、跨 surface 入口 | `app/(portal)/reimbursements/page.tsx`、`_reimbursements/{model,view,request-table,request-detail}.tsx`、`app/styles/reimbursements.css` |
| B `portal-reimbursements-form` | 申请表单（新建 + 补充重提）、上传与材料清单、校验与提交 | `_reimbursements/form/**`、`app/styles/reimbursements-form.css` |

A 先落地，B 按 §1 的 props 契约接手。**两个 Agent 都不许改对方的文件，也不许改
`globals.css`（两个 CSS 的 import 已由主代理预接）。**

---

## 1. 冻结契约：view ↔ form

A 定义并导出以下类型（放 `_reimbursements/model.ts`），B 只 import 不重定义：

```ts
export interface ReimbursementFormProps {
  /** GET /api/reimbursements/config 的原始 payload。 */
  config: ReimbursementConfig;
  /** GET /api/reimbursements/activities 的 activities，未过滤。 */
  activities: ReimbursementActivity[];
  /** null = 新建申请；非 null = 补充重提，用这条已存申请预填。 */
  supplement: ReimbursementRequest | null;
  /** 提交成功。view 负责展示 receipt、刷新我的报销、清掉 supplement。 */
  onSubmitted: (request: ReimbursementRequest) => void;
  /** 用户点「取消补充」。view 把 supplement 置回 null。 */
  onCancelSupplement: () => void;
}
```

约定：
- form **自己拥有**面板内的一切反馈（校验错误、上传失败、提交中提示）。
- 页面级 `aria-live` 状态区与成功 receipt 由 **view** 拥有；form 不往页面级区域写。
- form 不自己刷新我的报销，只调 `onSubmitted`。
- form 不读 URL、不做导航。深链与跨 surface 跳转全归 view。

---

## 2. 真实 payload 形状（主代理已对活服务取证，不要猜）

`GET /api/reimbursements/config` →
```
{ ok, local, persistent, limits:{files,fileMB,totalMB,pages},
  materialUploads:{version,kinds,automaticNames,supportingFormats},
  bankAccount, workflow:{version,permissions,requireDistinctReviewers,activityReview,
  financeWorkspace,requestEditing,retainedMaterials,paymentRegistration,ledger,exports},
  notice }
```
本地 `workflow.version=3`、`retainedMaterials=true`、`materialUploads.version=3`、
`supportingFormats=['pdf','doc','docx','jpg','jpeg','png']`。
**本地没有 `available` 也没有 `activityWarning` 字段，但生产会返回，两条分支都必须实现。**

`GET /api/reimbursements/mine` → `{ requests: [...] }`，每条 request 的键（实测）：
```
id code owner history revision createdAt name purpose amountCents bundleId
expenseDate voucherNote activityId expenseItems status updatedAt workflowVersion
stateVersion initialReview finalReview paymentStatus initialAssignment
activityNameSnapshot financeItems activityName statusLabel paymentEligibility
notificationStatuses summaryEligibility bundle
```
- `bundle`：`id pageCount sources createdAt analyses mergedName mergedUrl supportingDocxUrl supportingDocxName originalUrls`
- `expenseItems[i]`：`id category label amountCents note`（可能带 `railJourney`）
- `history[i]`：`action actor at bundleId revision`（`note` 在退回条目上）
- **金额一律以分（`amountCents`）传输**，展示用 `reimbursementAmount`，输入用元字符串。

`status` 是英文枚举，`statusLabel` 是中文展示串。v3 五种
（`lib/reimbursements/workflow.js:4-5`）：
`pending` 待初审 / `final_pending` 待复审 / `initial_returned` 复审退回初审 /
`returned` 待申请人补充 / `approved` 复审通过 · 待打款。
**徽标用 `statusLabel`，分支判断用 `status`**，不要拿中文串做逻辑。

---

## 3. 启动顺序与门控（原生 :386-422，必须保序）

1. `GET /config`。
2. `config.available === false` → 只渲染一条 neutral 提示
   （`config.message || '财务报销尚未正式开放，请联系财务负责人。'`），**不渲染表单也不渲染列表**，结束。
3. `retainOnServer = config.workflow?.retainedMaterials === true`。
4. `typedUploads = config.materialUploads?.version >= 2`。
   `supportingFormats` 要**过滤**到 `['pdf','doc','docx','jpg','jpeg','png']` 白名单内再用。
5. `GET /activities` → `activityGrouping = activities.some(a => Object.hasOwn(a, 'campus'))`。
   这是为了兼容尚未提供分组元数据的旧后端；**不要写死 true**。
6. `config.activityWarning` 存在 → 追加 warning。
7. `recentReimbursementActivities(...)` 为空 → 追加 warning
   「近 30 天暂无可选活动，或活动尚未登记校区。请联系管理员核对活动资料；已有申请仍可查看或补充。」
8. 渲染表单 + 我的报销，然后 `loadMine()`。
9. 整个启动链失败：`error.status === 404` → 「当前环境尚未启用报销申请，请稍后再试。」
   否则用 `error.message`，tone warning。

`typedUploads === false`（legacy）时：隐藏补充材料区，发票区标题改「报销材料」、
按钮文案「选择 PDF 材料」、说明「支持一次选择多份，可继续添加」，
上传区标题说明改「上传本次报销的 PDF 原件，可调整材料顺序。」
支出类别列与铁路行程字段隐藏，`rules()` 不发 `materialRulesVersion`。
**本地永远是 v3，但这条降级分支必须实现且可被单测覆盖。**

---

## 4. 我的报销（view 独占）

原生 :359-376 是一张表，列：**物资名称 / 状态 / 活动名称 / 金额 / 材料与操作**。
- 行标题 = `expenseItems.map(label).filter(Boolean).join('、') || purpose || '报销材料'`。
- `status === 'returned'` 的行额外显示「补充要求：`history.at(-1)?.note || '请查看审核记录'`」。
- 活动名 = `activityName || activities.find(id)?.name || '未关联活动'`。
- 金额 = `reimbursementAmount(amountCents)`。
- 操作：
  - **查看材料** → 抽屉，`title = activityName || '报销申请详情'`，`width 820`，
    内容 = 申请信息 + 材料明细。原生用 `bundleDetails(bundle, {withPreview:false})`
    并在 `onClose` 里 `dispose()`；React 侧用 `openDrawer` 的 `beforeClose`/卸载清理等价处理，
    **不要泄漏 object URL**。
  - **下载 Word 材料** — 仅当 `bundle.supportingDocxUrl` 存在。
  - **补充后重提** — 仅当 `status === 'returned'`；点击把该行设为 `supplement` 并滚到表单、聚焦姓名。
- 空态：`materialEmpty('暂无报销申请', '提交后可在这里查看审核进度和补充意见。', 'file')` 的 React 等价。
- 原生把表包在 `tabIndex=0` / `role=region` / aria-label「我的报销申请列表，可横向滚动」里。
  React 侧用 `DataTable`（**只浏览筛选，写操作离开网格进抽屉**——「补充后重提」是写操作，
  它切换页面内表单区，不在网格内编辑，符合契约）。
- 区块头：`h2` 「我的报销申请」 + 「刷新状态」按钮 +
  **仅当 `hasPermission('materials')`** 才显示「打开审核管理」→ `/console/reimbursements`。
  **这是跨 surface 跳转，必须整页加载**：用 `ConsoleLink` 或 `leaveTo`，
  绝不能用 portal 的 `router.push`（两套注册表独立，见 NOTES）。

刷新失败要把错误显示出来，不能静默。用 `useAsyncRegion`：
有数据时刷新失败**保留数据**并在下方追加带 retry 的错误态。

---

## 5. 深链 `?request=<id>`（view 独占，URL 可寻址，必须保留）

原生 :377-384。首次 `loadMine()` 完成后处理一次（`linkedOpened` 只触发一次）：
- 命中且 `status === 'returned'` → 直接进入补充态。
- 命中其他状态 → 平滑滚动到该行居中。
- 未命中 → warning「未找到邮件对应的申请，请确认当前登录的是申请人账号。」

这是邮件通知的落地路径，**不许退化成「忽略 query」**。

---

## 6. 申请表单（form 独占）

### 6.1 字段与联动
- **申请人姓名**：默认 `session.user?.realName`；`readOnly`，除非 `user.localPreview === true`。
  **本地预览不提供 localPreview，所以本地是只读**——不要为了「能改」去加这个标志。
- **报销金额（元）**：`readOnly`，由明细自动求和。`cents()` 正则
  `^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$` 且必须 > 0；任一项非法则合计显示空。
- **关联活动**：searchable、required。`activityGrouping` 时先选**活动校区**（南京/苏州）
  再选**活动类别**，两级联动过滤；否则直接列活动。
  选项文案必须带时段：`${name} · ${date||'日期未登记'}${timeSlot?` ${timeSlot}`:''}`——
  同一天可能有 10:00 / 13:00 两班，不带时段两条选项文字完全一样。
  原申请活动若已超窗口，仍要保留并标「（原申请活动）」。
  空态文案分三种：未选校区「请先选择活动校区」/ 未选类别「请先选择活动类别」/
  有筛选但无结果「该校区、该类别近 30 天暂无活动」。
- **活动日期**：选活动后自动带出，**用户手动改过（`dateEdited`）就不再覆盖**。
- **报销事由**：multiline、required、maxlength 500。
- **支出明细**：1..50 项，每项 类别 / 支出项目 / 金额 / 用途备注；
  类别为「火车票/高铁票」时展开铁路行程字段（出发站/到达站/单程往返）。
  「移除此项」在只剩 1 项时禁用。
- **是否参加会议 / 本申请只对应一笔订单 / 本订单分摊的实付金额 / 特殊情况说明**：
  仅在 `rules().materialRulesVersion` 为真时显示。
  **分摊金额仅当材料里存在「共用付款账单」时才出现。**
- **材料要求提示区**：由所有明细类别的 `requiredReimbursementMaterials(category, meeting)`
  并集驱动，逐条附 `reimbursementMaterialHint(type)`。

### 6.2 上传与材料清单
- 两个区：发票（只收 pdf）/ 补充材料（收 `supportingFormats`）。
- 新增后整体排序：**发票在前，补充材料在后**。
- 超限（份数 > `limits.files`、单份 > `fileMB`、合计 > `totalMB`、格式不符、空文件）→
  **保留原列表**并给出 warning，绝不部分接受。
- 每份材料：派生文件名预览（`materialFilename`）、原文件名、
  对应支出项目下拉（发票必选，补充可选「整份申请」）、
  材料类型下拉（补充必选，取自 `SUPPORTING_MATERIAL_TYPES`）、
  替换 / 上移 / 下移 / 移除。**上下移只在同 kind 内生效。**
- 替换失败同样保留原材料并报错。
- 任何改动都要 `invalidate()`：清掉已上传 bundle、重置幂等键、按条件禁用提交。

### 6.3 提交（两段：先传材料，再登记申请）
1. 前置校验：必填、金额格式、铁路行程、`reimbursementMaterialIssues`、材料关联完整性。
   第一个非法字段要 **focus**；材料问题要滚到反馈区。
2. `bundle` 为空 → `POST /bundles`（multipart，字段只允许 files/invoices/supporting + manifest + revisionSource）。
3. `POST /api/reimbursements`（补充重提走 `/:id/resubmit`），带
   `name amount purpose bundleId idempotencyKey activityId expenseDate voucherNote expenseItems`，
   补充时带 `revision` + `stateVersion`。
4. 成功 → `onSubmitted(result.request)`。

### 6.4 **提交结果不确定态（原生 :317-330，必须原样移植）**
这是本页最重要的一条工作流安全规则：

> 5xx 与网络中断都可能是「已经写进去了，只是没等到响应」。这时候断言「未提交」
> 会诱导用户再点一次：幂等键能拦住同一份材料，但补充材料每次都会换新 bundle，
> 重复点击仍会多出一条待补充记录。

实现：
- `uncertain = 已进入提交阶段 && !(status >= 400 && status < 500)`。
- 标题三分支：未进入提交 →「材料上传未完成，原件和表单已保留」；
  uncertain →「**提交结果待确认，填写内容已保留**」；
  确定失败 →「申请未提交，填写内容已保留」。
- uncertain 时**立刻回读一次我的报销**（通过 view 的刷新回调），让用户看见真实结果而不是靠猜。
- 提示语区分「材料已就绪。重试会沿用本次已上传的材料。」与「可核对材料后重试上传。」
- **`ApiError` 没有 `code` 字段**（`web/lib/api.ts:57` 只有 message/status/isOffline/isAuth/
  isForbidden/isRateLimited）。原生 :323 会拼错误码；React 侧要么从 `ApiErrorDetail` 取，
  要么不拼。**不要写 `error.code` 然后得到 undefined。**

### 6.5 补充重提预填（原生 :340-357）
`rulesVersion` 取自已存申请的 `materialRulesVersion === 1 ? 1 : 0`——
**历史申请不被新规则追溯拒绝**。预填姓名/金额/事由/校区/类别/活动/日期/说明/明细，
材料用已保存原件（`retainedMaterialEntries` 的等价），
`expenseDate` 存在即视为 `dateEdited = true`。
顶部提示「正在补充 {code}：{最后一条 history.note}。已保留原附件，可替换、移除或追加。」
提交按钮文案改「提交补充材料」，并显示「取消补充」。

---

## 7. 共享契约来源（只 import，不复制）

`@njuredcross/shared/reimbursement-limits` → `UPLOAD_LIMITS` `MB`
`@njuredcross/shared/reimbursement-activities` → `REIMBURSEMENT_ACTIVITY_CATEGORIES`
  `reimbursementCampus` `reimbursementActivityCategory` `reimbursementCategoryOptions`
  `recentReimbursementActivities`
`@njuredcross/shared/reimbursement-files` → `MATERIAL_KINDS` `MATERIAL_UPLOADS`
  `SUPPORTING_MATERIAL_TYPES` `INVOICE_FIELD_LABELS` `materialExtension`
  `materialContentType` `materialFilename` `currentMaterialName` `mergedFilename`
  `supportingPacketFilename` `requestMaterialFilename` `invoicePages` `analysisPages`
`@njuredcross/shared/reimbursement-material-rules` → `SCHOOL_TAX_ID`
  `REIMBURSEMENT_CATEGORIES` `requiredReimbursementMaterials`
  `reimbursementMaterialHint` `reimbursementMaterialIssues`

四个模块都已冻结并有 parity 测试（`packages/shared/test/reimbursement-contracts.test.mjs`）。
**DOM 绑定的 `reimbursement-details.js` / `material-services.js` / `materials-sync.js` /
`reimbursement-rail-journey.js` 没有转发**，需要用 React 原语重写，不要去 import 原生 DOM 模块。

三个已写进测试的真实语义：
- 关联窗口是 **Asia/Shanghai 日历日、含边界、排除未来**。
- 同日并列按**拼音名序**再按时段。
- `reimbursementMaterialIssues` 只对 `materialRulesVersion === 1` 生效。

---

## 8. 合成数据现状（3121，`PREVIEW_REIMBURSEMENTS=1`）

- 7 个活动：`RB-ACT-01/02` 同日不同时段（10:00 / 13:00，献血车专项）、
  `03` 生命中心、`04` 博爱中心（苏州）、`05` 博爱中心、
  `06` **字典外类别「临时专项」→ 未分类，且在窗口内**、`07` 超 30 天（主席团专项）。
  窗口内 6 条，分组 5 个。**类别必须取自七个组织类别**，否则一律归未分类。
- 当前账号自有申请 4 条，覆盖 `approved` / `final_pending` / `returned` / `pending`。
- 另有 1 条他人申请（`preview-member`），全量视图 5 条。
- 1 个活动汇总已终审通过。
- 三种二进制下载都是真 PDF：merged / original / summary form。
- 端点全在**生产根** `/api/reimbursements`，不是 `/api/preview/reimbursements`。
- 会话已带 `reimbursementsEnabled` 与 `financePermissions`。
  **没有 `localPreview`**（它会连带改材料 API 根与 console 门，已明确否决）。

---

## 9. 验收清单

view：config `available:false` 分支；legacy 降级分支；四种状态徽标；
returned 行的补充要求文案；详情抽屉开合与焦点恢复、无 object URL 泄漏；
Word 下载按钮的有无；`?request=` 三种分支；刷新失败保留数据 + retry；
「打开审核管理」按权限出现且**整页加载**；空态。

form：金额自动求和与只读；校区→类别→活动三级联动；同日双时段选项文字可区分；
超窗口活动不出现在新建下拉但保留在补充态；`expenseDate` 手改后不被覆盖；
材料超限保留原列表；上下移跨 kind 禁用；发票必须关联支出项目；
补充材料必须选类型；共用付款账单触发分摊金额；
材料要求提示随类别与会议标志变化；**提交 5xx 的 uncertain 文案与立即回读**。

两端共同：375 / 768 / 1280 / 1920 无横向溢出（测量时排除 off-canvas 导航）；
五主题（dawn/sail/garden/iris/amber）对比度；
**0 应用代码控制台错误 / 0 应用代码 CSP 违规**（排除 `next-devtools` chunk）。