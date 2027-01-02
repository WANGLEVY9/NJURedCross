# 物资·财务·总览反馈助手·管理员中心 模块缺陷明细库

> **历史审计快照。** 修复状态、重验结果和当前优先级请查[管理端回归复核](console-regression-review-2027-01-02.md)。本页保留原始发现与当时的证据。

> **主报告**：`管理端潜在缺陷与中断风险审计`（先看执行摘要、已逐行核验的重点问题与修复路线图）
> **基线**：`main` `345508ea`（2027-01-02）。本文收录静态代码审计的逐条证据、触发条件、根因、影响与修复建议。其中标注「已确认缺陷」的条目均有代码级证据；标注「高风险疑点/待运行验证」的条目需在线上或合成环境复现后定谳。


---

# 模块：物资、出入库与场地借用

## 问题明细（原始审计条目）

> **关于「物资页面粗糙暴露编号 / 内部字段暴露」**：按要求该问题视为**已修复，不作为未修 bug 重报**。当前 `publicRecord`、`readAnnotation`、非管理端 `masked` 姓名、QR 只编码资产码等清洗均已在代码中生效。唯一附注级残留是 `getMaterialsOverview` 的 `recentFlows[].note` 直接用了原始 `flow['异常说明']`（`server.js:4005`），未过 `readAnnotation`（若某流水被 `reviewFlow`/`synchronize` 写过，会带 `[RC-MATERIALS-V1]{...}` 后缀文本）；但目前 React 只读 `snapshot.recentFlows.length`（`flows-region.tsx:227`）、线上原生 `MP` 不渲染 `recentFlows`、孤儿 `materials.js:860-869` 也不展示 `note` 列，**无线上可见泄露界面**，仅列为后端投影卫生建议（让 `getMaterialsOverview.recentFlows` 复用 `flowSummary` 即可一并解决）。另外 `assetCode`（`NJU-RC-<rowId>`）与申请单号（`REQ-<rowId>`）是平台设计内的公开识别码（印在二维码上、复制给管理员用），不是泄露的内部主键误用。

### 5.0 用户历史反馈对照速查

| 用户反馈 | 本次核实结论 |
|---|---|
| 「物资页面粗糙暴露编号」（含内部字段暴露） | 内部敏感字段剥离/姓名脱敏/日志脱敏已在后端生效，不再报。编号体验上仍粗糙的点在：列表资产码只显示 `shortCode(...,8)` 前 8 位短码（`inventory-region.tsx:117`、`flows-region.tsx:202`）但同一页 inspector 与抽屉显示完整 `NJU-RC-<长串rowId>`；React 申请表格直接**删掉了原生原有的申请单号列**（对比 `MP:1020` 与 `regions.tsx:242-297`），搜索 `REQ-` 却看不到单号列；`FulfilmentDrawer` 资产下拉 label 把完整 `code` 拼在每个选项里（`fulfilment-drawer.tsx:116`）供肉眼挑，同时又不预填/锁定申请绑定资产导致选错 409（见 B7）。 |
| 「出入库需业务验证」 | 后端**有**业务验证，但出现了三类验证错位：① 前端候选/按钮判定（`applicationActions`）读的是生产 overview 里没有的字段 → 该能做的归还不能做（B1）；② 前端放行的损耗核销参数被后端另一套 `operation.js` 规则 400 拒绝（B3）；③ 前端不预填/校验 link 资产，审批也不查 link，到提交一刻才报 409 物资/数量不符（B7）。另有照片像素/尺寸后端严校验而前端只查 MIME+8MB，以及上传 30s 预算过短导致半途锁单（B5）。 |
| 「场地借用为新需求」 | **场地前后端业务代码与表 schema 定义其实都已写好并挂载**（`venue-api`/`venue-service`/`MRooms`/原生门户 `materials-rooms.js`），但 **Next 管理端与 Next 门户端路由页仍停留在旧的「建设中」占位**，且门户 `/materials/rooms` 已被仓库配置切到 Next（B2）；再叠加「第三方『指间管理』未对接」「表未初始化时静默显示建设中」「pending 即占坑/跨天规则随窗口配置变化」等规则陷阱（B15）。 |

---

### 5.1 高危问题（直接造成无法操作、状态卡死或全模块受阻）

#### B1【严重度 P0｜置信度 100%（代码+本地实测）｜影响面：Next 与原生生产端全部中招】生产 `/api/materials/overview` 的 `applications` 投影缺少进度字段，导致所有借出单「归还」按钮消失、intake「借用归还」候选恒空

- **位置**：
  - 数据链路：`server.js:6121-6123` → `server.js:463`（`readOverview: getMaterialsOverview`）→ `lib/materials/production-workflow.js:132-137`（`overview` 直接透传 `snapshot` 展开，`projectOverview` `:119-131` 只重写 `inventory/lowStock/thresholdNotices/stats`，不动 `applications`）→ `server.js:3947` 调用 `server.js:3130-3142` 的 `applicationSummary(row)`。
  - 缺失字段：对照前端类型 `web/components/console/_materials/model.ts:101-110` 与 `service.js:130` 完整投影，生产返回**只有** `requestedAssetCode`（注意键名不是 `assetCode`）、`needsVerification`、`id, code, applicant, purpose, items, quantity, status, approval, returnStatus, plannedBorrowDate, plannedReturnDate, actualBorrowDate, actualReturnDate, returned, overdueDays`；**没有** `assetCode, checkoutQuantity, returnedQuantity, lossQuantity, outstandingQuantity, returnProgress, syncPending, verified, hasHistory, approvalMode`。
  - 前端消费判定：`public/app/console/materials-model.js:43-52`（`canReturn` 要求 `Boolean(application.assetCode)` 且 `returnProgress(application).outstanding > 0`）；`packages/shared/src/materials-model.js:10-21` 原样转发此文件。
  - React 受影响点：`applications/application-inspector.tsx:101,104-105,135-137,198`（归还按钮条件、`原出库资产` 显示未关联、`累计归还` 用 `?? 0` 显示 0）、`application-inspector.tsx:67`（`!application.assetCode && (actualBorrowDate || status.includes('借出'))` → 全部借出单误报「历史借还资料待核实」）、`applications/drawers.tsx:51-59`（`mode==='return' && !originalItem` 前置拦截）、`applications/regions.tsx:308`（行菜单「登记归还」恒 disabled）、`subroutes/intake.tsx:171-175` 与 `subroutes/intake-model.ts:50-55,58-70`（借用归还候选为 0，全部借出单被放进 disabled `unavailableReturns` 选项，显示「N 条借出记录需先在借用台账核查，暂不能直接归还入账」）、`model.ts:303-308`（`assetSyncPending` 失效导致停用物资前端 syncPending 守卫失效）。
  - 原生受影响点：`public/app/console/pages/materials-preview.js:22` import 同一个 `applicationActions`，`:863-865` 归还按钮、`:1044` 附近菜单同样依赖 `canReturn`；原生 `MI:96,97,107` 用同一个 `movementApplications` 算 `借用归还` 候选与 `unavailable`。
  - 测试为何没发现：`scripts/preview-materials.mjs:254` 返回 `service.overview()`（字段齐全）；`tests/materials-preview.test.mjs:5,9` 用 `createPreviewServer`；`tests/helpers/material-production-fixture.js:61` 与 `tests/materials-batched-read.test.mjs:69` 把 `readOverview` mock 成完整 `core.overview()`；没有任何测试以 `server.js:3130` 的真实 `getMaterialsOverview` 输出跑 `applicationActions`。
- **触发条件**：生产环境任何 `scope=materials` 管理员打开 `/console/materials` 或 `/console/materials/intake`（原生或 Next），存在 `状态` 含「借出」的借用申请。
- **实测验证**：用 `server.js:3136-3141` 返回键集合构造一条 `借出（物资）`、`approval='审批通过'`、`actualBorrowDate` 非空的申请，跑真实 `applicationActions` 输出 `{canApprove:false, canCheckout:false, canReturn:false}`，`movementApplications([row], null, '借用归还')` 长度为 `0`，`returnProgress` 回退成 `{borrowed:2, returned:0, loss:0, outstanding:2}`（已部分归还也会把累计归还显示成 0）。
- **影响**：管理员**无法通过任何管理端界面主动登记归还**（出借人在线下还了东西但不在门户提交归还，或管理员需现场核销丢失损耗时完全无路可走）；只能依赖用户在门户自行提交归还并去 `/console/materials/returns` 核对（那条路还受 B3/B4 限制）。同时概览 `syncPending`、`approvalMode` 等派生信息全部失真。
- **修复方向**：让 `production-workflow.overview` 接收或使用 `getCore(actor).overview()`（`service.js:234-248` 已有完整投影和脱敏后的流水），再叠加现有 `asset` 可用性状态；不要继续把简化的 `getMaterialsOverview` 当管理端 overview 源（`getMaterialsOverview({notificationsOnly:true})` 可继续留给通知中心摘要，`server.js:3447` 就是这么用的）。

#### B2【严重度 P0｜置信度 100%（代码事实；线上以 Owner 的 nginx map 为准）｜影响面：场地借用整个业务闭环】Next 双端 `/materials/rooms` 与 `/console/materials/rooms` 都是写死的建设中占位页，且门户 `/materials/rooms` 默认已路由到 Next

- **位置**：
  - Next 管理端占位：`web/app/(console)/console/materials/rooms/page.tsx:20-35`（`EmptyState title="活动室预约功能建设中"` :29，零 API 调用）；文件内注释 `:13` 声称原生 `materials-rooms.js:6-11` 不发请求——过时错误。
  - Next 公众端占位：`web/app/(portal)/materials/rooms/_rooms/rooms-view.tsx:57-67`（同样建设中空态 + 「先联系管理员线下登记」）。
  - 路由与分流配置把流量切到占位页：
    - 公众 `/materials/rooms`：`web/lib/navigation.ts:58` 在 `MIGRATED_ROUTES`；`ops/nginx/njuredcross-portal-paths.conf:32` 把 `/materials/rooms` 映射到 `njuredcross_web`；门户 `MaterialServiceNav`（`web/app/(portal)/materials/borrow/_borrow/service-nav.tsx:33,40-47`）在借用页和归还页顶部都放了可点的「场地借用」链接直达它；`service-desk.tsx:20` 又把 `/materials/rooms` 标为「暂未开放」（文案自相矛盾但链接照点）。
    - 管理端 `/console/materials/rooms`：在 `CONSOLE_MIGRATED_ROUTES`（`routes.ts:46`）、rail 一级菜单「场地借用」（`navigation.js:13`）、`scripts/receiver-migration.md:392` 推荐切到 Next。
  - 原生真实实现被架空：`public/app/console/pages/materials-rooms.js:16-328` 实现了 `workspace` 加载（`:33`）、场地 CRUD（`:127-191`）、审批通过/拒绝/取消（`:220-250`）、占用日历（`:92-114`），仅 `localPreview`/无权限/接口 404/`venue_not_ready` 时显示 placeholder（`:23-26,35,43,325`）。原生门户 `public/app/portal/pages/materials-rooms.js:60-216` 也实现了完整申请/我的申请/取消。后端 `server.js:6128-6130`、`4515-4517` 已挂载全部接口。
- **触发条件**：按仓库 `portal-paths.conf` 或推荐 `receiver-migration.md` 配置 nginx（即用户点「场地借用」进入 Next 页）。
- **影响**：学生端没有任何表单能调 `POST /api/public/venues/:roomId/applications` → 管理端审批队列永远没有新申请；即使管理员侧手工回退到原生壳，学生端仍在 Next 占位页，整个「场地借用」业务事实上关闭且不可见（连原生管理端通过界面也看不到场地清单）。就算场地表未建 schema，原生本可按 fallback 显示占位，但 Next 连「schema 已就绪、已有场地和申请」的真实数据也不读。
- **修复方向**：若场地功能按新需求已决定开放，把原生 `MRooms` 与原生门户 `materials-rooms.js` 迁移到 Next（保留 `venue_not_ready`/无权限时显示 placeholder 的原生降级分支）；若暂未决定开放，应把 `/materials/rooms` 从 `MIGRATED_ROUTES` 与 `portal-paths.conf` 撤出回原生或统一禁用入口文案，避免现在「入口可点、点进去死路、原生功能被埋」的状态。

#### B3【严重度 P0｜置信度 100%（本地 Node 实测）｜影响面：Next 与原生、所有借用归还路径】全损归还（`quantity=0`）和损耗大于实还（`lossQuantity > quantity`）前端放行、后端 400 拒绝

- **位置**：
  - 前端放行：
    - `web/components/console/_materials/applications/fulfilment-drawer.tsx:141-158`：`count = integerInput(quantity, {allowZero: !isCheckout})`（归还允许 0）；只拦截 `count + damage === 0`（`:151`）和 `count + damage > previous.outstanding`（`:155`）。预览文案 `:182` 还展示「实际归还 0、损耗 N，登记后剩余待核销 0」。
    - `web/components/console/_materials/subroutes/intake.tsx:352-362`：同样 `allowZero: returning`，只拦 `count + missing === 0`；字段 `min={returning ? 0 : 1}`（`:747`）；原生 `MI:108,129,183-186` 完全一致。
  - 后端拒绝链：两条前端归还路径（`/return` 与 `/movements` `借用归还`）最终都走 `performMaterialApplication`（`server.js:6237`、`management-api.js:39`），内部两处都会抛 400：
    - `lib/materials/operation.js:38-40`（`quantity <= 0` → 「数量必须是正整数」）与 `:41-47`（`lossQuantity > quantity` → 「损耗数量不合法」）。
    - `server.js:4150-4152` `transactionPayload`（同样 `quantity <= 0` → `'Quantity must be a positive integer'`，`lossQuantity > quantity` → `'Loss quantity must be between 0 and the transaction quantity'`）。
  - 对照未挂载路径：`lib/materials/service.js:197-200` 与 `:337` 只要求 `quantity>=0`、`quantity+loss>0`、`<= outstanding`；`tests/materials-movements.test.mjs:41-47` 专门测试了 `quantity:0, lossQuantity:2` 的全损归还算通过——但那是 `localFixture` 注入的 `service.applicationAction`（预览管线），生产 `local-movements` 的 `applicationAction` 注入的是 `performMaterialApplication`（`management-api.js:38-39`）。
- **实测验证**：直接调 `materialOperationIdentity({..., operation:'归还', quantity:0, lossQuantity:2})` 抛 400「数量必须是正整数」；`quantity:1, lossQuantity:2` 抛 400「损耗数量不合法」；`quantity:2, lossQuantity:0` 正常。
- **触发条件**：借用 N 件，其中有任意一次「丢失/损坏件数 > 本次实还件数」（典型如借 5 件丢了 5 件，或借 5 件只还回 1 件、损坏丢失 4 件）。
- **影响**：无法结清借用单，剩余待还一直挂账直至逾期；用户催还、物资台账永久失衡。且前端弹了确认框再报英文/校验错误，操作员难以理解为何「符合规则的数字」被拒。
- **修复方向**：统一 `materialOperationIdentity` 与 `transactionPayload` 的归还数量规则为 `quantity >= 0`、`lossQuantity >= 0`、`quantity + lossQuantity > 0`（仅在 `operation==='归还'` 时允许 `quantity===0`），与 `service.js` 及既有测试对齐。

#### B4【严重度 P0/P1｜置信度 100%｜影响面：Next 与原生 `/returns` 与 `/inbound`】核对 `review()` 先持久化 `processing:true` 再入账，任何失败留下不可退回、难以重试的僵尸记录；前端重试提示分支全为死代码；核对不能记损耗

- **位置**：
  - 后端：`lib/materials/production-workflow.js:88-113`（`review`）：
    - `:94` 检查 `status==='pending' && revision===body.revision`；
    - `:95` `if (record.processing && (body.action !== 'approve' || record.processingActor !== actor.id || record.reviewNote !== note)) throw fail(409, '原核对操作尚未确认，请由原审核人按原意见重试，不能退回或更换内容。')`；
    - `:98-101` 先写 `processing:true, processingActor:actor.id, reviewNote:note` 并 `store.save`；
    - `:103-108` 调 `performApplication` 或 `transaction`（**任何抛错直接跳出函数**，无 `try/finally` 复位 `processing`）；
    - `:110-111` 只有成功后才落 `processing:false, status:'approved'/'rejected', revision+1`；
    - `:17` `publicRecord` 剥掉了 `processingActor` 但**保留了 `processing`**（`:95` 后端自己读原始文档的 `processingActor`，所以前端看不到要求谁来重试，只知道 `processing=true`）。
  - 前端：`web/components/console/_materials/subroutes/review-drawer.tsx:64`（`rejectDisabled = Boolean(record.flowId || record.processing)`，`:148` 绑定 disabled）、`:45`（`const [note, setNote] = useState('')` —— **重开抽屉不回填 `record.reviewNote`**）；`review-config.ts:62,74,79-85,90-96` 与 `review-drawer.tsx:42,90-96,172` 的「重试归还状态同步」标签、`retryConfirm` 弹窗与 `syncNotice` 全部以 `record.syncPending` 为条件，而后端 `review` 从不写 `syncPending`（`performMaterialApplication` 用 receipt 恢复也不返回 `syncPending`）。原生 `MR:18,34-43,55` 同样依赖 `item.syncPending` 形成死分支。
- **触发条件**（满足其一即可让 pending 登记卡进 `processing:true`）：
  - 核对通过时 SeaTable 更新/读取抖动、请求超 30s 预算中断（B5）、NJUBOX/图片读取异常（不读图片，主要是 SeaTable）；
  - inbound 核对通过时目标物资已停用 → `transaction` 的 `assertActive` 抛 409 `material_disabled`（`production-workflow.js:159,117`）；或该资产有未完成 receipt → `beforeStockWrite` 抛 409（`server.js:464`）；
  - return 核对前管理员已经在 `/movements` 或直调 API 给该借用单办理了归还，使本次 `record.quantity` 超过剩余 `outstandingQuantity` → `performMaterialApplication` `server.js:581` 抛 409「归还数量或物资与原出库记录不一致」；
  - `workflow.transaction` 自身 `store.once` reconcile 失败抛 503/409（B6）。
- **影响**：
  - 一旦进入 `processing:true` 且记录仍 `status='pending'`：列表里仍是「待核对」，刷新后 `reject` 被前端禁用、后端 `:95` 也拒绝；非原审核人点 approve 必 409；原审核人**重新打开抽屉**时 `note` 初值为空，若原意见非空立刻 409（要求与 `reviewNote` 一字不差），只能照着详情里「核对意见」（`review-config.ts:75`）人工复制逐字重输；如果触发原因本身是「超待还 409」或「资产已停用/无库存能力」，则**无论谁怎么重试都永远失败，也无法退回**，记录永久挂在 `pending` 队列污染待办（门户端 `listLoans` 若该单仍有剩余未还，`pendingReturn` 会一直阻止用户提交新的归还登记！见 `production-workflow.js:37,72`——这一点尤其严重：用户剩余未还部分被僵尸 pending 单堵死无法重报）。
- **衍生业务缺陷（同文件同函数）**：`review` 的 return approve 写死 `lossQuantity: 0`（`:104`），前端抽屉也只有 `physicalChecked` 与文本 `note`（`review-drawer.tsx:173-194`），没有可编辑的实还数量或损耗数量输入。实物短少/破损时，管理员不能「核对时改数量/记损耗」，只能整条拒绝让用户按实物重填；若盲目通过会按用户原申报数量足额入账。
- **修复方向**：`processing` 只做并发互斥锁，不应把「能否 reject / 谁能重试」与业务内容永久绑死；入账应复用按记录 ID 固定的业务幂等键先查流水是否已落账（`flowId` 落库后再标 approved），失败时明确回滚 `processing:false` 或返回结构化 `recoverable` 状态；前端在 `record.processing` 时把 `note` 初值设为 `record.reviewNote`、展示真实恢复提示并允许放弃未入账的登记（后端确认无对应流水后允许 reject）。同时核对抽屉增加实还数量与损耗数量编辑（透传 `performApplication` 时 `lossQuantity` 受 B3 规则同步放开）。

#### B5【严重度 P0/P1｜置信度 高（预算与凭证链路代码 100% 确凿，触发频率取决于现网延迟）｜影响面：所有带照片出库/借还/库存写】物资上传与多表读写只给 30s 请求预算、照片上传给 15s 外部超时，超时中断遗留未完成凭证锁死资产且前端无恢复入口

- **位置**：
  - 预算配置：`lib/http/request-budget.js:10`（`DEFAULT_REQUEST_BUDGET_MS = 30_000`）、`:27-42`（`UPLOAD_POST_PATTERNS` 只有 media、attachments、showcase batch、reimbursements bundles，**无 `/api/materials/*`**）、`:65-75`（`requestBudgetMsFor` 非白名单返回 30s）；`lib/http/request-middleware.js:160-162` 以该预算执行 `withHttpRequestBudget`。
  - 注释自证危害：`request-budget.js:13-19` 明确写着 30s 预算套在中转上传上会「文件已经进了云盘…预算一到，SeaTable 那次写表会被 abort」，其它域因此放宽到 180s，唯独物资出库（单次最多 8MB 照片中转 SeaTable）没放宽。
  - 照片上传自身超时：`server.js:2903-2908`（`uploadSeaTableImage` 调 `uploadSeaTableImageRequest(file, { serverUrl, apiToken, filename })`，**未传 `timeoutMs`**）→ `lib/http/seatable-image.js:3-17` 默认 `timeoutMs = DEFAULT_EXTERNAL_TIMEOUT_MS = 15_000`（`lib/http/external-request.js:7`）。即图片上传到 SeaTable 超过 15s 就 abort。
  - 错误文案误导：`apiFailure` 对 `external_request_timeout` 固定映射「操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。」（`lib/http/errors.js:70`）。但 `performMaterialApplication` 的照片上传在 `server.js:582`，**早于**流水追加与凭证创建（`:595`），此时点「确认出库」失败只是照片没传上去、库存根本没变，文案却让用户以为已执行了写入不敢重试。
  - 中断后的锁与无恢复入口：
    - `execute-recovery.js:21,28,30,51,58` 每一步前后 `assertRequestActive()`；若流水 append 已发出而响应被 30s 预算 abort，凭证停在 `flow_attempted`（非 `completed`）。
    - `receipt-store.js:95-112` `pendingForAsset` / `pendingForApplication` 把非 completed 凭证视为未完成 → `server.js:508-519` 拦截同资产或同申请后续所有出入库，报 409「该物资有未完成操作，请先恢复原操作再开始新操作」；`server.js:6241` 和 `production-workflow.js:156`（经 `server.js:464` `beforeStockWrite`）连普通库存修改也一并 409。
    - 恢复接口 `POST /api/materials/operations/:operationKey/recover`（`server.js:6133-6192`）要求原 `session.username`（`:6147`）和精确 `operationKey`，但**前后端没有任何按钮或代码调用它**（全仓 grep 0 命中），`lib/materials/README.md:23` 明写「当前尚未提供控制台恢复按钮」，而错误响应 `apiFailure` payload（`lib/http/errors.js:158-165`）不含 `operationKey`。
    - 全局写锁放大：`server.js:5753-5758` + `write-coordinator.js:15,62,71-78` 所有非报销写共用一个 SQLite `BEGIN IMMEDIATE` 锁（默认等锁 30s，超过则 `write_lock_timeout` 503；`README.md:36` 说明锁内包含等待外部服务时间）。慢物资写持锁数十秒会阻塞活动、宣传、内建等其它模块的写请求。
- **触发条件**：弱网/高像素原图/SeaTable 跨校区往返慢（每次借还都要读 `物资管理`、`工位物资表`、`物资配置表`、`物资流水表`、`平台物资登记表` 多张全表并多轮回读，`server.js:522-526,607-611` 循环最多 4 次 readState，`service.js` 每次 `update` 又全表回读），导致总耗时 >30s 或照片传输 >15s。
- **影响**：出库/归还中途报错（超时或被取消），现场操作员不敢确认物资到底出没出库；换一批同物资出库立刻被 409「有未完成操作」挡住；没有界面恢复按钮，只能找技术查 SQLite `material-receipts.sqlite` 拿 `operation_key` 用原操作账号手动 curl，或原抽屉不关掉用完全相同参数（含同一张照片字节与 note）重试恢复（一旦关了抽屉重选照片，文件名虽然经 `safeUploadName` 重生成不影响 photoHash，但任何 note/数量/资产差异都会使 `assertSameMaterialOperation` 抛 409 指纹冲突，`operation.js:83-95`）。
- **修复方向**：把 `/api/materials/applications/:id/(checkout|return)` 与 `/api/materials/movements`、`/api/materials/returns/:id/review` 纳入上传预算（180s）与相应 body 限制，并把 request budget signal 传给 `uploadSeaTableImageRequest` 保持内外超时一致；在 409 未完成凭证响应中返回脱敏的恢复提示与可操作的 `recoverable` 信息（或把 recover 嵌入抽屉「恢复原操作」按钮，仅调后端已有接口）。

---

### 5.2 中高危问题（库存多扣/少扣、字段校验卡死、台账失真）

#### B6【严重度 P1｜置信度 高（模拟脚本实测复现）｜影响面：`POST /api/materials/transactions`、inbound 核对入库、`createInventory` 首入】幂等 `reconcile` 对 `操作时间` 严格字符串比对，流水已写入却认领失败 → 同键永久 409，换键重提重复扣/加库存

- **位置**：
  - `lib/materials/production-workflow.js:153-173`（`transaction`）：`:161` `store.once('flow:'+key, fingerprint, task, reconcile)`；`task` 里 `if (plan.previous) return {duplicate:true,...}`（`:162`）；但 **`reconcile`（`:166-171`）在 `:169` 用 `Object.entries(expected).every(([name, value]) => name.startsWith('_') || JSON.stringify(matches[0][name] ?? '') === JSON.stringify(value ?? ''))`** 比对 `plan.row` 全部字段，其中包括 `'操作时间'`。
  - `lib/materials/service.js:205`：`transactionRow` 写 `'操作时间': today()`（格式 `YYYY-MM-DD`）。而 SeaTable `date` 列回读常返回带时区的 ISO 字符串（本仓库 `service.js:182` 对 `实际借用日期` 特判 `.slice(0,10)`、`lib/materials/value-equality.js:11` 正则明确允许 `YYYY-MM-DDT00:00:00+08:00`、`lib/materials/archive.js:20-24` `operationDay` 专门兼容 `YYYY-MM-DDTHH:mm...`——都是同一 SeaTable date 列格式的直接证据）。于是 `JSON.stringify("2027-01-02T00:00:00+08:00") !== JSON.stringify("2027-01-02")`。
  - `lib/materials/workflow-store.js:25-47`（`once`）：`:30-34` 若 SQLite `commands` 已有该 `key` 且 `result IS NULL`，**只调 `reconcile()` 而不调 `task()`**，`reconcile` 返回 null 就抛 409 `materials_write_uncertain`（`:32`）；首次 `task` 抛错时 `:40-42` 调 reconcile 失败抛 503 `materials_write_uncertain`。所以即便下一次请求里 `planTransaction` 已经通过 `duplicate()` 找到了 `plan.previous`，`once` 仍卡在旧的空 result 命令行走 `reconcile`。
- **实测验证**：本地 mock SeaTable `appendRow` 先落库后抛网络错误、回读 `操作时间` 返回 `...T00:00:00+08:00`：第一次 `wf.transaction` 报 `503 materials_write_uncertain`（此时 SeaTable 流水已有 1 条），紧接着**同 body 同键重试**报 `409 materials_write_uncertain`，流水仍为 1 条永远无法被认领。
- **触发条件**：库存抽屉（`TransactionDrawer`）或 inbound 核对通过写流水时发生「服务端已 append 成功但客户端没收到成功确认」（网络超时、SeaTable 504、返回结构异常无 `_id` 等）。
- **影响**：流水已入账、库存已变，但操作员看到「操作保存结果尚未确认，请保留原内容重试」；在抽屉里原样重试永远 409；关掉抽屉重开（`transaction-drawer.tsx:74` 每次挂载 `useState(() => newIdempotencyKey('TX'))` 生成新键）再提交 → 生成第二笔不同 `幂等键` 的同量流水，**库存被扣两次或加两次**。若发生在 inbound 核对通过（`production-workflow.js:106-107` 也调这个 `transaction`），还会叠加 B4 把登记卡死在 `processing:true`。
- **修复方向**：`reconcile` 对日期列使用 `materialFieldEqual`（`lib/materials/value-equality.js:27-37` 已内置日期归一化，直接复用即可），或者在 `store.once` 发现 `previous` 未决但本次 `plan.previous` 已存在且业务字段匹配时直接确认 `plan.previous`；`transaction` 对 `plan.previous` 非空应优先于未决 SQLite 命令行短路返回。

#### B7【严重度 P1｜置信度 100%｜影响面：Next 与原生】`canCheckout` 不检查 `requestedAssetCode`/`needsVerification`，无有效 `可借用物资` link 的申请能进待出库队列，填完照片点确认才 409；出库抽屉不预填也不过滤绑定资产

- **位置**：
  - 前端可出库判定：`public/app/console/materials-model.js:48`（`canCheckout` 只看 `approval==='审批通过'` 与未借出/未归还/未 syncPending，**不看** `requestedAssetCode` 或 `needsVerification`）。`server.js:3137-3138` 明明算了 `requestedAssetCode` 和 `needsVerification: linked?.length !== 1`，只有孤儿 `materials.js:671` 用了 `needsVerification` 禁用按钮，线上 `MP` 和 React 都没用。
  - 抽屉选择逻辑：`web/components/console/_materials/applications/fulfilment-drawer.tsx:80`（checkout `assetCode` 初值固定 `''`，未预填 `application.requestedAssetCode`）、`:110-118`（下拉列出**全部**未停用物资供手选，不按申请 link 过滤）、`:133-162`（前端只校验非空、未停用、正整数、`<= item.quantity`，不校验是否等于申请资产和申请件数）。原生 `MP:380-383` 也一样初值为空、列全部启用物资。
  - 后端强校验：`lib/materials/public-portal.js:23-32`（`assertMaterialRequestAsset` 要求 `materialLinkedIds(application['可借用物资'])` 长度恰为 1 且等于 `item.id`，且 `quantity === Number(application['借用件数'])`，否则抛 409 `material_application_asset_mismatch` / `material_application_quantity_mismatch`），在 `server.js:543` 执行（`performMaterialApplication` 里 `:543` 只给 `'出库'` 调用）。
  - 无 link 单的产生途径：
    - `public-portal.js:120-137` **先 append 申请行**（马甲自动通过时 `:123` 直接写 `状态:'开始'`、`借出审批:'审批通过'`），`:141-155` **再 `updateLink` 写 link**；若 link 失败抛 503 `material_link_pending`（`:155`），申请行已在 SeaTable 里且审批通过、link 为空。之后用户重试原申请走 `receipt.state==='link_pending'` 分支（`:97-99` 只短路 `completed`）会尝试补 link，但若用户放弃重试，这行就永远是无 link 的「审批通过」单。
    - `server.js:6212-6218` `POST /api/materials/applications`（`materialRequestPayload` `:4170-4173`）建的单根本不写 link；或历史底表人工建的单 link 为空/多值。这些单一旦审批通过（approve 接口不检查 link，`server.js:6225-6230`），`canCheckout` 立即变 true。
- **触发条件**：存在 link 缺失/多值的已审批申请进入待出库队列，或管理员在出库抽屉手动改选了非申请资产、改了出库件数。
- **影响**：「待出库」卡片计数（`summary.tsx:96`）、任务队列（`regions.tsx:87`）包含实际出不了库的单；管理员选资产、传照片、填备注、点确认后被 409 拒绝，提示「出库物资与申请关联的物资不一致，请核对原申请」，但界面上没有任何地方告诉他原申请 link 本身缺失，也没有「重新关联物资」的界面功能。
- **修复方向**：`applicationActions` 的 `canCheckout` 加上 `Boolean(application.requestedAssetCode) && application.needsVerification === false`（或后端补 link 修复流程）；出库抽屉 `assetCode` 初值用 `application.requestedAssetCode`，并在 `requestedAssetCode` 存在时锁定或高亮提示绑定资产与固定数量，预览阶段就提示不一致。

#### B8【严重度 P1｜置信度 100%（代码事实）｜影响面：审批一致性】审批接口 `server.js:6219-6233` 不走 `service.reviewApplication`：无业务锁、无回读确认、`reason` 无长度/类型约束、不查库存余量

- **位置**：`server.js:6219-6233`；对照未被挂载的 `lib/materials/service.js:301-310`（`reviewApplication`：有 `withLocks(['application:'+id])`、用带回读确认的 `update` `:175-185`、用 `userNote(body.reason, true)` 限制 1..2000 字和禁系统标记 `:40-44`）。
- **触发与影响**：
  - `server.js:6228` 拒绝只检查 `!String(body.reason || '').trim()`：`reason` 传对象/数组会被 `String()` 成 `[object Object]` / 逗号串写入底表；不传长度上限（前端 `reject-drawer.tsx:115-126` 也无 `maxLength`），超长文本直接写 SeaTable 可能触发上游报错或超长存储。
  - `:6230` `const result = await client.updateRow(...)` 后直接当作成功写审计并返回 `result`；若 SeaTable 写成功但响应异常或返回异常结构（`service.js:177-183` 专门防这种未确认更新），用户收到失败提示，刷新却发现已批过/已拒。HTTP 全局写锁虽然串行本进程/本机写请求，但 `README.md:34-35` 明确直接改底表、其他服务器或其他脚本不经协调器，底表并发改动没有 `before` 快照保护。
  - 审批通过不检查当前可用库存（只预检在提交时 `public-portal.js:118`）：两张各借 5 件的申请在库存 5 件时都能提交并先后批过，第二张批过之后无法出库（出库时才报库存不足 409）。属于业务设计取舍，但 UI 审批确认弹窗（`application-inspector.tsx:154-156`）只说「通过后即可登记出库」，未提示当前库存可能已不足，管理员体验上像「审批通过了却出不了库」。
- **置信度**：100%（路由确实直接写在 `server.js` 而未调用带保护函数）。

#### B9【严重度 P2（后端缺口）/触发后 P1 后果｜置信度 中高｜影响面：绕过前端或底表状态异常时】`performMaterialApplication` 出库只查 `状态` 不含 `'借出'`，不查 `progress.hasHistory` / `'已归还'`，可能二次出库并毁掉归还核验

- **位置**：`server.js:545-556`（出库仅检查 `借出审批 === '审批通过'` 与 `!String(application['状态']).includes('借出')`）对比 `lib/materials/service.js:327`（预览管线还检查 `progress.hasHistory || String(application['状态']).includes('已归还')`）。
- **触发条件**：正常前端 `applicationActions.canCheckout` 有 `!borrowed && !application.returned` 拦截（`materials-model.js:44,48`），所以常规点击不会触发；但若底表人工改过状态、或某单已存在出库流水而 `状态`/`实际借用日期` 被外部清回 `'开始'`（或直调 API），后端不再拦截第二次出库。
- **影响**：一旦同一申请出现 2 条 `出库` 流水，`service.js:113` `const checkout = checkouts.length === 1 ? checkouts[0] : null` 使 `checkout=null` → `applicationProgress` `verified:false`、`returnProgress:'unverified'`（`service.js:119-122`）→ 此后所有归还全部 409「归还数量或物资与原出库记录不一致」（`server.js:581`），前端 inspector 显示「历史借还资料待核实」，管理端无任何修复流水的数量/删除手段（`reviewFlow` 明确不改数量 `service.js:396`）。`materialApplicationPlan` 出库 `after` 也不清理旧 `归还件数`/`实际归还日期`/`归还状态`（`application-plan.js:14-17`），状态字段进一步自相矛盾。
- **修复方向**：后端 `performMaterialApplication` 出库前置补上 `progress.hasHistory || 状态.includes('已归还')` 拒绝，与 `service.js` 对齐（成本极低，防御纵深）。

#### B10【严重度 P2｜置信度 100%｜影响面：流水追溯与照片档案】`/movements` 借用备货把 `reference` 只写进备注而不写 `流转去向`；核对入账与用户归还核对通过不传照片，申请单上看不到归还照片

- **位置**：
  - 去向丢失：`lib/materials/local-movements.js:18-19` 构造 `values = { assetCode, quantity, lossQuantity, note: '${body.reason}：${reference}', idempotencyKey }`，**没有 `destination` 字段**；随后 `:22` 调 `applicationAction(..., values, photo)`（生产即 `performMaterialApplication`）。`server.js:495` 取 `destination: String(body.destination || '').trim()` 得 `''`，`:567-569` 回落为 `${姓名} · ${借用用途}`，`transactionPayload` 把 `流转去向` 写成这个默认串（`server.js:4157`）。管理员在 `intake.tsx:109,784` 按 placeholder 提示认真填写的「备货放在空教室供领取」只出现在备注 `异常说明` 中，列表「去向」列（`flows-region.tsx` 抽屉 `:188`）看不到它，按去向关键词虽能搜 `note`（`service.js:294`）但展示列是 `destination`。
  - 照片不进申请单：`production-workflow.js:103-105` return 核对通过调 `performApplication(..., null)` 第 4 参照片显式传 `null`（尽管 `record` 有 `photo` 引用，`production-workflow.js:81-87` 能读图）；因此 `application-plan.js:50-56` 不会把用户归还照片追加到 `物资管理` 行的 `物资归还照片` 列。管理员日后打开借用单 inspector（`application-inspector.tsx:123-139` 也没有照片展示项）看不到归还照片，只能回 `/returns` 切到「已归还入账」筛选再逐条开抽屉看图。`intake.tsx:388,792` 借用归还干脆隐藏照片上传控件（原生 `MI:91,194` 相同）。
- **影响**：借用出库「去向」字段与管理员填写内容不符；归还照片档案割裂，单据传档核对麻烦。
- **置信度**：100%。

#### B11【严重度 P2｜置信度 100%｜影响面：库存预警显示与逾期任务队列】生产 overview 阈值公式与 `/scan` 不一致（阈值 0 失效、阈值压到初始量、漏发 `thresholdEnabled`）；待审批/已拒绝单被误报逾期

- **位置**：
  - 阈值：`server.js:3110-3114`（`getMaterialsOverview` 用的 `inventorySummary`）：`configuredThreshold > 0 ? configuredThreshold : fallbackThreshold` 把管理员设置的 **`预警阈值 = 0` 当成「未配置」**而采用初始量 20% 兜底；`Math.min(initial > 0 ? initial : Infinity, ...)` 把大于初始量的阈值**强制压到 `initial`**；返回对象 `:3124-3128` **没有 `thresholdEnabled` 字段**。对比 `/scan` 用的 `service.js:79-86`：`configured >= 0` 合法支持 0、不压到 `initial`、有 `thresholdEnabled`。
    - 前端受影响处：`TransactionDrawer` 的 `thresholdWarning` 用列表 `item.threshold`（`transaction-drawer.tsx:92,250`）和 `thresholdText(item)`（`:188`），与扫码抽屉里刚查到的 `item.threshold`（`scan-drawer.tsx:144`）可能对同一物资给出两个不同阈值。预警判定 `quantity <= threshold` 在 `server.js` 按被压后的阈值算，`lowStockCount`（`server.js:3985`）随之偏差。
    - `untrackedDifference` 也在两边不一致（`server.js:3120` vs `service.js:87`），影响 inspector 的「未关联差额」提示（`inventory-inspector.tsx:91,126`）与 `projectOverview` 汇总的 `totalUntrackedDifference`（`production-workflow.js:129`）。
  - 逾期与异常：`server.js:3132-3133`（`applicationSummary` 的 `overdueDays = returned ? 0 : daysLate(row['拟归还日期'])`，未判断 `borrowed` 与 `awaitingOrRejected`）+ `server.js:3983`（`overdue = applications.filter(item => item.overdueDays > 0)`）。`daysLate`（`server.js:3066-3072`）只用本地时区 `setHours(0,0,0,0)` 减日期（与 `service.js:45-51` 按上海时区零点对齐的实现也有细微时区差）。结果拟归还日期已过但仍在「待审批」或「审批不通过」的申请被算进 `overdueCount`、显示「逾期未还」红标（`regions.tsx:268` 表格 `status` 列直接渲染 `row.overdueDays` badge）并进入任务队列「逾期未还」组（`summary.tsx:101`、`regions.tsx:45,89`）。`service.js:129-130` 本来明确排除了 `awaitingOrRejected` 和未借出单。
  - `abnormalReturns`（`server.js:3984`）只按 `returnStatus.includes('物品缺失')` 筛，漏掉 `lossQuantity > 0`（如历史流水有损耗但行 `归还状态` 未写）和 `syncPending` 单（`service.js:240` 是三者并集）。
- **触发条件**：管理员把某物资预警阈值设为 0 或大于初始数量、库存有分段变动差额；存在拟归还日期较早但还没审批或被拒的申请。
- **影响**：库存预警误报/漏报、操作员在入库/盘点抽屉看到的阈值与扫码结果不一致；待审批/已拒绝单混进「逾期未还」待办造成误导，管理员去催一笔还没借出去的物资。
- **置信度**：100%。

---

### 5.3 场地借用专项易错点与冲突规则陷阱

#### B15【严重度 P1/P2｜置信度 100%（规则代码已核实）｜影响面：场地预约与管理端判断（原生可用时或未来迁移后）】冲突误判、跨天规则漂移、脏数据锁死房间与「指间管理」未对接

以下均为 `lib/materials/venue-service.js` 真实生效的逻辑（注意：目前 Next 页面占位不触发，走原生或修复 B2 后全部生效）：

1. **「待审批」即占坑导致的冲突拒绝（规则明确但易被当成误判）**
   - 位置：`venue-service.js:24-26`（`VENUE_ACTIVE_STATUS` 含 `待审批`）与 `:77-85`（`checkAvailability` 遍历所有非拒非取消单）、`:313`（提交时即查冲突）与 `:351`（批准时再查冲突）。
   - 触发：同一房间 14:00–16:00 已有一单 `待审批`，另一用户提交 15:00–15:30 → 提交阶段直接 409 `venue_conflict`「该时段与已有申请冲突」；若前一张 pending 单一直没人审，时段一直被锁死。
   - 影响/缓解：原生审批列表（`MRooms:73-90`）只显示申请自身状态，占用日历 `renderCalendar`（`MRooms:100-113`）按场地分组展示每个 booking 的时段和状态 badge（pending 会带 warning 色「待审批」标签），能看到冲突源是 pending 还是已通过；但用户端报错文案只写「与已有申请冲突」，不说明对方是待审批还是已批准。
2. **跨天/过夜预约规则取决于可借时段是否留空（配置耦合陷阱）**
   - 位置：`venue-service.js:70-76`（`if (open || close)` 分支内才检查 `start.slice(0,10) !== end.slice(0,10)`）与 `:56-59`（`checkWindow`）。
   - 触发：管理员把某活动室「可借开始/结束时间」留空（UI 显示「全天」，原生 `MRooms:62`），申请人提交 `2027-01-05 22:00` 到 `2027-01-06 08:00`（过夜）甚至 `2027-01-05` 到 `2027-01-08`（连续三天）。
   - 影响：后端放行（原生公众端表单校验 `portal/pages/materials-rooms.js:102-105` 同样只在 `room.openTime && room.closeTime` 存在时查同日，所以前端也放行）。一旦允许跨多天，`checkAvailability` 按整段字符串区间重叠判断，一张 3 天的单会**挡死中间所有日期该场地的任何单日预约**；反之若管理员后来给该场地补设了可借窗口（比如改成 08:00–22:00），`updateRoom` 不检查已有申请（`venue-service.js:405-415` 只更新 `场地表`），之后所有包含跨天旧单重叠的新预约在 `checkAvailability` 时，旧单本身时间格式仍合法不会触发 503，但新申请若跨天会被窗口规则拒绝。
3. **申请/审批/取消的时间边界不对称**
   - 位置：提交 `:312`（`start < time` 拒）、批准 `:350`（只查 `end <= time`）、取消 `:360-365`（只查 `isOccupyingVenue`）。
   - 触发与影响：
     - 已开始未结束的申请（`start=14:00, now=14:30, end=16:00`）仍可被批准通过（原生「通过」按钮也以 `!current.ended` 为准，`MRooms:223`、`venue-service.js:114`，两端一致，但管理员可能误以为活动都开始半小时了不该批）。
     - 已结束但状态还是 `审批通过` 的申请（`end <= now`）仍可被「取消申请」清成 `已取消`（原生按钮对任何 `审批通过` 都显示，`MRooms:226` 不判 `ended`；后端 `:363` 只看占坑状态）→ 历史已履行完的预约能被抹成「已取消」，且取消 patch 不清 `审批人`/`审批时间`（`:364`），审计展示上会出现「已取消但有审批通过时间」的记录。
4. **单行脏数据/未知状态 → 该房间所有预约与审批全部 503**
   - 位置：`venue-service.js:81-83`：`if (!isOccupyingVenue(row['状态']) || !validTime(from) || !validTime(to) || from >= to) fail(503, '场地现有申请信息不完整，请联系管理员核对。')`。注意 `:79` 只 `continue` 了 `审批不通过` 和 `已取消`，任何其它非占坑字符串（如管理员在底表写了 `'已完成'`、`'已结束'`）都会进入这个 `if` 抛 503。
   - 影响：哪怕该行已经过期 3 年，只要状态写了 `'已完成'` 或时间格式不规范，该场地所有新申请（提交时 `checkAvailability`）和所有批准（审批时也调 `checkAvailability`）**全部 503**，只能改底表状态列修复（管理端界面无法编辑状态为其它值，也取消不了不在占坑状态的行——取消会 409 `该申请当前状态不可取消`）。
5. **停用场地不处理未来预约，但卡住 pending 审批**
   - 位置：`updateRoom`/`roomPatch`（`:369-387,405-415`）只改 `场地表.状态`；`roomList`/`activeBookings`（`:97-105`）与 `calendar`（`:284`）不滤房间状态；`reviewApplication` 批准走 `checkAvailability` 在 `:69` 检查房间启用。
   - 影响：把场地停用后，未来 `审批通过` 的预约依然计入占用日历和 `activeBookings`（UI 同时显示「停用」和「占用中 N 场」）；对该场地已提交的 `待审批` 单点「通过」会报 409「该场地已停用或尚未启用」，只能拒绝或取消。
6. **与学校官方「指间管理」完全隔离 → 校内系统撞教室风险（业务最大外部隐患）**
   - 位置：`venue-schema.js:49-50`（`VENUE_INTEGRATION_STATUS = 'pending'`）、`venue-service.js:13`（`integration` note 固定返回「第三方『指间管理』尚未对接，占用日历仅在本平台内维护。」）。
   - 影响：本平台内冲突检查再严密，也只查 `场地借用申请表` 一张表。活动室若同时被学校「指间管理」系统分配出去，本平台照样批「审批通过」，到时间线下撞门。页面 `MRooms:101` 已向管理员显示该 notice，但公众申请端没有同等醒目的「需以学校教室审批为准」提示（原生公众页只提示「同一场地同一时段只能有一场有效申请」，`portal/pages/materials-rooms.js:76`）。
7. **Schema 未就绪与权限不足时静默显示「建设中」，与「产品未开放」混淆**
   - 位置：`venue-service.js:149-156`（`ready` 发现 `planVenueSchema(metadata).length` 非空即抛 503 `code:'venue_not_ready'`）、`venue-service.js:157-165`（读表 404/503 也转 `venue_not_ready`）；原生 `MRooms:35,43` 捕获后返回 `null` 渲染建设中空态。React 页面则连调都不调永远显示建设中。
   - 影响：运维上线场地功能最容易踩的一步——代码都部署了，页面永远显示「整理中，稍后开放」，其实是 SeaTable 业务 Base 还没执行带确认口令 `ADD-VENUE` 的 `ensureVenueSchema`（`venue-schema.js:60-67`）或者 Base 指错了（`venueOptions.client: base` 固定用主 Base，`server.js:478`）。另外表 schema 已就绪但某行 `_id` 重复/缺失或 `rows.readMeta.total > rows.length`（读取分页不完整）会抛 503 `incomplete_operational_data`（`venue-service.js:168-170`），这时原生会显示加载失败错误而非 placeholder。

#### B12【严重度 P2｜置信度 100%｜影响面：管理端导航可达性与心智模型】`/console/materials/inbound` 是无入口孤儿页且为历史遗留队列；`returns`/`inbound` 的 rail 高亮与页内返回指向不一致

- **位置**：`public/app/console/navigation.js:11-13`（rail 只有 3 个物资项，无 inbound）；`web/components/console/_materials/subroutes/intake.tsx:595-604`（intake 页头只有「核对用户归还」与「刷新记录」）；原生 `MI:67` 同样无 inbound 链接；`navigation.js:28`（inbound/returns 前缀回落到 `/console/materials` 段）。
- **影响**：入库申请核对功能实际上只剩直接输 URL 能进；而 intake 默认落地又是「入库 + 借用归还」（`intake.tsx:130-131` + `intake-model.ts:32`），首屏借用归还候选因 B1 恒空，新管理员很容易在 intake 迷路（想入库采购要选「采购」类型、想核对旧入库单根本找不到 `/inbound` 链接、点「核对用户归还」去 `/returns` 后 rail 高亮又跳回「物资管理」）。加上 Next 缺少原生 `materialServices` 横向导航条（原生在 `MP:648` 有、React `materials.tsx` 没有），跨子功能跳转全部依赖左侧 rail 猜测。
- **建议**：若 `/inbound` 只是封存历史数据，应在运维后台标明或加只读归档提示而非做成隐藏路由；若要保留入口，在 intake 页头补「入库申请核对」链接并把 rail 高亮与页面归属对齐（或调整 `consoleSection` 让 returns/inbound 归到 intake 段——改前注意 `tests/console-navigation.test.mjs:52` 固化了旧行为需同步更新）。

---

### 5.4 中低危与原生/Next 迁移差异清单（体验与运维断点）

#### B13【置信度 100%｜仅 Next 相对原生缺失或有差异；接口本身后端仍在】

1. **打印标签缺失**：原生 `MP:956,968,994-997`（勾选多行）+ `public/app/console/materials-labels.js:16-40`；React `web/components/console/_materials/stock/inventory-region.tsx:213-276` 无 `selectable` 与打印按钮。
2. **流水软归档/恢复/查看已归档缺失**：原生 `MP:633,1100-1110,1234` + `public/app/console/materials-archive.js:16-109`；后端 `management-api.js:33-35`、`service.js:264`（`includeArchived`）与 `service.js:391` 都在；React `api.ts` 无 archive 函数、`query.ts:64-80` 无 `includeArchived` 键、`flow-review-drawer.tsx` 无恢复按钮。
3. **容量报表入口与页面未迁移**：原生 `MP:627-628,644,1329` 页头「容量报表」→ `/console/materials/capacity`（`materials-capacity.js` 读 `GET /api/materials/capacity`）；Next `materials.tsx:100-107` 无该按钮、无 `capacity/page.tsx`、`routes.ts` 未注册。原生该页 `materialServices` 导航（`materials-capacity.js:60`）在 Next 也没有对应物。
4. **申请单号列缺失**：原生 `MP:1020` 表格首列 `申请单`（`fmt.shortCode(row.code)`）；React `regions.tsx:242-297` 无 `code` 列（搜索框 `searchKeys` 含 `code` `:326` 却看不见匹配值）。inspector 里才用 `CopyableCode` 显示完整 `REQ-<id>`（`application-inspector.tsx:125`）。
5. **两处「扫码定位」不一致 + 正则误拦旧码**：
   - 页头打开（`materials.tsx:102`）没传 `onInspect` → `ScanDrawer`「查看详情」按钮恒 disabled 并提示「请回到库存台账查看详情」（`scan-drawer.tsx:175-176`）；库存表格内打开（`inventory-region.tsx:271`）传了 `inspect` → 可正常打开详情。
   - React `scan-drawer.tsx:28,61` 限制 `^NJU-RC-[A-Za-z0-9_-]+$`，拒绝后端 `service.js:256-259` 支持的旧资产编码与原始行 ID；原生 `MP:1244` 提示语明确写「也支持已登记的旧编码和原始行 ID」。
6. **「登记出库」行为与注释过时**：原生 `MP:870-872` 统一 `navigate('/console/materials/intake?applicationId=...')` 走 intake 全流程（预填 `requestedAssetCode`、重校验候选）；React `regions.tsx:71-73,186-192` 就地打开 `FulfilmentDrawer`（`regions.tsx:183-184` 注释还停留在「该路由本轮尚未迁移」的旧状态），导致同一动作在两个 Next 入口体验与预填逻辑完全不同。
7. **流水 tab 伪懒加载**：`materials.tsx:142-160` 四个 tab 常驻挂载；`flows-region.tsx:106` 设 `lazy:true` 跳过 `useAsyncRegion` 首载，但 `:109-112` 自己的 `useEffect` 在组件一挂载就 `reloadFlows()` → 用户没点「出入库流水」也会发一次 `GET /api/materials/flows?page=1&pageSize=25`（多一次全表读，增加首屏负载）。原生 `MP:1308-1314` 只在当前 `tab==='flows'` 时才渲染 `renderFlows` 触发加载。
8. **文案/标题微差**：Next `/console/materials` `ConsoleMeta` 用 `物资管理`（`page.tsx:17`），原生 `MP:1338` 用 `物资中心`；原生 `materials.js` 孤儿文件仍是旧的「待核查物资关联」`needsVerification` 按钮逻辑（`materials.js:671`）并被 `shell.js:51` 预热（预热错文件，`MP` 才是正主——无害但浪费一次模块预取）。
9. **回收/恢复完成后的回执文案不识别 `recovered`**：`performMaterialApplication` 恢复旧 receipt 时返回 `recovered: true`（`server.js:637`）而不是 `duplicate: true`，`fulfilment-drawer.tsx:206` 和 `intake-model.ts:185` 只认 `result.duplicate` → 恢复成功后提示语像新做了一笔一样（实际库存没重复变，仅文案误导）。

#### B14【严重度 P2｜置信度 100%｜影响面：历史遗留待同步流水】`legacyPending` 流水前端显示「重试申请状态同步」按钮，后端必 409

- **位置**：`lib/materials/service.js:35`（`异常说明` 以 `'申请状态同步失败'` 开头时 `readAnnotation` 返回 `{note:'历史申请状态同步失败...', legacyPending:true}`）与 `:39`（`isSyncPending` 包含 `annotation.legacyPending`）；`service.js:132-141` `flowSummary` 把 `syncPending:true` 下发；`web/components/console/_materials/flows/flow-review-drawer.tsx:148,193-209` 据此显示「重试申请状态同步」按钮；后端 `synchronize`（`service.js:222`）第一句 `if (annotation.legacyPending || !sync ...) fail(409, '该流水缺少可验证的同步记录，请人工核查申请单和原出库记录。', 'material_history_unverified')`。
- **触发与影响**：底表有旧版同步失败流水（前端 `reviewBadge` 也把它标为「状态待同步」，`flows-region.tsx:83`），管理员点重试必收 409。按钮旁提示「恢复同步会沿用现有流水，不能重复登记相同操作」进一步引导用户反复重试。应在 `legacyPending` 时不显示「重试同步」按钮，改显示「需人工核查」并引导到 `reviewFlow` 填写核查结论（核查说明可正常保存，`reviewFlow` 不拒 legacyPending——只要流水未归档）。

#### B16【严重度 P1（跨 scope 安全/状态完整性）｜置信度 高（代码链路完整核实）｜影响面：物资全模块与公众端物资目录】`平台物资登记表` 未列入数据中心禁写/禁读名单，`data` 权限账号可绕过 `materials` 权限直写，一行坏数据引发全表校验 503 连锁瘫痪

- **位置**：
  - 保护名单：`lib/materials/management-api.js:5-9` `privateMaterialTables` 只列了 3 张表（`物资流水归档备份表`、`场地表`、`场地借用申请表`）；`server.js:2932-2959` `genericWriteProtectedTables` 列了 `物资管理`、`工位物资表`、`物资配置表`、`物资流水表`（`:2935-2938`），**唯独漏了 `平台物资登记表`**（`lib/materials/workflow-store.js:6` `MATERIAL_WORKFLOW_TABLE = '平台物资登记表'`）。
  - 通用数据中心入口：`server.js:2961-2965` `genericDataAccess` 对该表返回 `{read:true, write:true, mode:'controlled-repair'}`；`GET /api/rows` 在 `server.js:7418-7420` 检查 `genericDataAccess(table).read`（true → 放行）；`POST/PUT/DELETE /api/rows` 在 `server.js:7433-7459` 只调 `assertGenericWriteAllowed(table)`（`write:true` → 放行）；这些路由处于 `server.js:5987-5991` 边界内，`scopeForConsolePath('/api/rows')` 返回的是 **`'data'`**（`lib/permissions.js:50`）而不是 `'materials'`。
  - 全表严格校验放大器：`lib/materials/workflow-store.js:52-67` `entries()` 每次读取都对整张 `平台物资登记表` 的所有行做严格校验：`登记ID` 非空且不重复、`版本` 为 ≥1 整数、`内容` 为 ≤48000 字字符串、`materialDigest(row['内容']) === row['摘要']`（sha256 精确一致）、JSON 解析后 `document.id === 登记ID` 且 `document.kind === 登记类型`；**任一不满足直接抛 503 `materials_record_conflict`**。
  - 受影响调用面：`workflow.entries` 被 `records()`（`production-workflow.js:22-25`）调用，进而进入：
    - `overview`（`records('asset', false)` `:135`）→ 管理端 `/console/materials` 与 `/intake` 首屏 503；
    - `scan`（`projectOverview` 前 `records('asset', false)` `:150`）→ 扫码定位全 503；
    - `returns` / `inbound` 列表与核对（`records(kind, false)` `:49,23`）→ 核对队列全 503；
    - `assertActive`（`records('asset', false)` `:116`）→ 出入库与借出全 409/503；
    - 公众端物资目录 `loadCatalogInventory`（`server.js:4057-4059` 调 `materialWorkflow.disabledInventoryIds` → `records('asset', false)` `:229`，`:231` 只在 `states.ready` 为 false 时才返回 null 降级，表 schema ready 时数据行损坏会**直接 throw**）→ **`GET /api/public/materials/catalog` 公众可借目录也整个 503 打不开**。
- **触发条件**：账号拥有 `data` 模块权限但无 `materials` 模块权限（数据中心本来定位是「受控修复」，且界面元数据 `/api/health?summary=true` `server.js:7406-7412` 会向 `data`/`settings` 权限账号列出所有表及 `dataAccess` 状态），在「数据中心」对 `平台物资登记表` 做新增/编辑/删除（或者误改 `内容` 后没同步改 `摘要` sha256）。
- **影响**：越权绕过物资状态机（例如直接改 `kind='asset'` 行的 `availability` 绕过停用守卫，或篡改归还登记状态）只是第一层；更现实的是只要有一行 `摘要` 或 `版本` 对不上格式，**物资模块管理端读、写、扫码和公众端借物资目录全部 503 锁死**，排查困难（报错只有「物资登记记录不完整或冲突」）。
- **修复方向**：把 `MATERIAL_WORKFLOW_TABLE` 加进 `privateMaterialTables`（至少禁通用写，`read:false` 防止 `owner` 等内部账号引用经 `/api/rows` 暴露给纯 `data` 权限），业务读写只走 `materialWorkflowStore`；`entries` 对单条坏行可考虑隔离报错而非无差别拖垮公开目录读（至少公众 `disabledInventoryIds` 与库存可用性判断对未识别坏行采用保守策略或按行隔离，不要炸掉整个 `catalog`）。同理 `MATERIAL_TABLES` 之外的归档备份表已保护、`场地表` 已保护，唯独漏了这一张新表。

#### B17【严重度 P3（观测/审计/响应顺序）｜置信度 100%｜影响面：审计追责准确性与失败假象】`management-api.js` 审计 target 恒为 `'materials'` 且丢失业务 ID，审计写在响应发送之前

- **位置**：`lib/materials/management-api.js:51-53`：
  ```js
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) await ctx.audit(req, session,
    path === '/archive/restore' ? 'materials.archive.restore' : `materials.${path.split('/')[1]}`, 'success');
  ctx.json(res, 200, result); return true;
  ```
  `server.js:6127` 注入的 `audit` 为 `(req, session, action, outcome) => recordAudit(req, session, action, 'materials', outcome, {})`。
- **影响**：
  - `POST /api/materials/returns/<id>/review` 只记一条 `action='materials.returns'`、`target='materials'` 的审计，**不知道是哪个归还单、是 approve 还是 reject、成功与否的明细**（失败时直接抛错根本不走 `:51` 成功审计，也没有 failure outcome 记录——对比 `server.js:6231` 旧审批接口、`:6230` 等至少有具体 `applicationId`）；`/movements` 与 `/inventory` 同类问题（`/movements` 走 `performMaterialApplication` 时内部已记了一条带 `applicationId` 的 `materials.checkout/return` 审计 `:623-630`，外面又补一条 target 为 `'materials'` 的 `materials.movements`，同一动作两条口径粗细不一的审计）。
  - `recordAudit` 在 `ctx.json(res, 200, result)` **之前**执行且 `await`：业务写入已成功落库后，如果审计落盘慢触发 30s 请求预算或审计写抛错，客户端收到的是失败响应（业务其实成功了）。库存类幂等键能防重，但用户会重复操作或误以为失败。
- **修复方向**：审计调用传入真实资源 ID 与动作子类型（含 approve/reject、availability、flow review），响应先构造或失败也记 `outcome:'failure'`（按 `docs/TELEMETRY.md` 成功/失败/超时都记录且脱敏的要求补齐 failure 审计），避免业务已提交后审计异常把响应变成 5xx。

#### 其它后端细节备忘（低优先级，防踩坑）

- **库存操作「操作人」口径不一致**：`materialCore` 的 `actor` 传 `actor.realName || actor.id`（`server.js:461`），`core.planTransaction` 写流水 `操作人` 用真实姓名；而 `performMaterialApplication` 内 `transactionPayload` 用 `session.username`（登录名，`server.js:4157`）写 `操作人`。结果同一管理员做出的「独立出库」和「借用出库」在流水筛选 `operator=` 模糊匹配（`service.js:290`）时可能一个搜得到、一个搜不到（比如筛选只搜了姓名或只搜了用户名）。另外 `production-workflow.transaction` `:158` 校验 `plan.previous['操作人'] !== (actor.realName || actor.id)` 只适用它自己的流水（`transactionPayload` 的流水 `planTransaction` 不接受 `applicationId`，不会撞同一幂等键，除非管理员手工给 `/transactions` 传与历史 `/checkout` 相同的 key——`duplicate` 检查 `applicationId` 不同会 409，`service.js:213`，安全）。
- **`getMaterialsOverview` `destinations` 去重口径与 `service.js` 不同**：`server.js:3973-3977` 用 `destinationIds` 按 `applicationId` 去重（同一申请同一资产多次出库只保留第一条去向和第一次的数量，后续数量不加进 `destinations` 展示项），`service.js:71` 则每次出库都 push 一条 `{quantity}`（`inventory-inspector.tsx:133` 显示单条 `destination.quantity`）。因出库已被限制每申请一次，新流程差异不大，但历史多次出库时展示数量与总 `outbound` 对不上。
- **8MB 整边界照片会被 multipart 外壳撑爆**：`photo-field.tsx:23` 只拒绝 `file.size > 8MB`（等于 8MB 整放行）；`server.js:2809-2810` `readMaterialAction` 判断的是**整个 multipart 请求的 `content-length`**（含 boundary 与其它 7 个表单字段，约多几百字节）`> 8MB` 就 413「Photo upload is limited to 8 MB」（英文错误）。刚好接近 8MB 的照片偶发 413，错误文案又是英文（其它校验都是中文），建议把 multipart 上限留出 envelope 余量（如 8MB + 64KB）或前端改为 `< 8MB - 64KB` 并统一中文提示。
- **`quantity` 与 `lossQuantity` 的 `Number()` 转换宽容度差异**：`performMaterialApplication` 在构造 `materialOperationIdentity` 前先 `Number(body.quantity)`（`server.js:492-493`）——若绕过 FormData 用 JSON 传 `quantity: "2"`（字符串）会被转成数字通过，而 `workflow.transaction` 走 `integer` 也接受数字字符串；但若传 `quantity: true` 会被 `Number(true)` 变 `1`，`transactionPayload` 用 `toFiniteNumber` 同理——API 层 `integer` 严格正则 `/^\d+$/`（`service.js:22`）比 `Number()` 更严，直调 API 时注意不要把布尔/浮点交给借还接口。
- **锁与缓存上下文正确性（已核实非 bug，供阅读者放心）**：`base` 经 `trackClient` 包装（`server.js:393`），`appendRow`/`updateRow` settle 时通过 `invalidateWrittenSnapshots`（`server.js:3760-3769`）调用 `invalidateDisplayReads([table])`，后者同时清理 `requestReads` 请求内合并缓存（`lib/http/display-reads.js:79-83`），且 `notify` 注册在调用者 `await` 之前执行，所以 `executeMaterialRecovery` 循环里的 `readState`（`server.js:608-611`）确实能读到刚写入的新行，不会因请求级缓存旧快照而卡死。HTTP 写请求在全局写锁内串行，所以常规并发双开点击同一物资不会互相超扣库存；风险集中在请求取消/超时中断、reconcile 格式比较与绕过 HTTP 协调器的直连底表修改。

---

# 模块：财务管理

## 问题明细（原始审计条目）

评级口径：
- **严重度**：P0 = 数据一致性/资金重复或大面积不可用风险；P1 = 明确流程断点/死锁/越权可见按钮必失败/审核安全不变量被绕开；P2 = 明显口径错误、权限/体验不一致、特定条件失败；P3 = 低危边界、类型隐患或运维坑。
- **置信度**：均为静态逐行代码证据支撑的判定；「高」表示代码路径闭环、无外部配置可推翻其逻辑本身（但触发概率可能依赖账号角色或数据形态，触发条件已写明）；「中」表示依赖运行时浏览器/原生扩展行为假设。

### 5.0 索引总表

| 编号 | 严重度 | 置信度 | 问题摘要 | 核心位置 |
| --- | --- | --- | --- | --- |
| B-01 | P0/P1 | 高 | `table-service` 全局单串行队列包住所有读写与慢 OCR/PDF/Word/导出，造成全财务饥饿；排队超 30s 的请求在 `task()` 未执行前报「已执行写入待核对」 | `lib/reimbursements/table-service.js:42,53,99,130-138`；`lib/events/safety.js:43-46` |
| B-02 | P1 | 高 | `/analyze` HTTP 预算 30s < 子进程超时 45s，30–45s 完成的 OCR 在 commit 前被预算杀掉且子进程继续占队；`reimbursement_analysis_failed` 503 具体原因被 `apiFailure` 吞成通用写不确定文案；只读 `preview` 超时误报写入 | `lib/http/request-budget.js:10,65-75`；`analysis-processor.js:11,29-32`；`table-store.js:153,172,176`；`lib/http/errors.js:69-70,135-144` |
| B-03 | P1 | 高 | 前端 OCR 失败页永久记入 `job.errors` 永不重试、无重试按钮、刷新列表不清错；401/403 污染所有任务；成功 OCR 缓存禁止强刷；失败页字段在 `seal:waiting` 占位下永远显示「正在识别」 | `web/components/console/_reimbursements/queue/checks.ts:58,65-75,102-106`；`public/app/shared/invoice-checks.js:20-34,41-50`；`queue/bundle-details.tsx:165,350,544-548`；`local-service.js:246-247`；`local-http.js:106` |
| B-04 | P1 | 高 | 初审不等 OCR 完成即可通过，且通过后剩余页 OCR 仍继续写入 `bundle.analyses` 并反噬硬规则；OCR 误识抬头 `different` 把条目永久判入 `separate` 非南大另报且无任何人工纠正入口；税号误读成 `taxMismatch` 卡死 | `lib/reimbursements/workflow.js:35-36`；`local-service.js:204-206,376`；`evidence-policy.js:12-26,63-64`；`invoice-fields.js:177-183`；`local-summary.js:20-21,104-105,111`；`finance-workspace.js:54` |
| B-05 | P1 | 高 | 活动草稿「approve/return 双键死锁」：`review` 把活动 revision、申请 eligibility/版本、`outstanding` 范围校验放在动作分支外，对 `return` 同样生效；日常改活动资料、单独退回、移动、修改、重叠草稿都会让旧草稿永远卡在 `draft` 且 UI 继续给可点按钮 | `lib/reimbursements/local-summary.js:228-249`；`web/components/console/_reimbursements/summary/record-drawer.tsx:59,91-93,109-117`；`finance-workspace.js:53,85` |
| B-06 | P1 | 高 | 含非南大 `separate` 条目或只部分条目终审的申请，整单 `status` 永远无法变 `approved` 而滞留 `final_pending`；队列「复审材料 → 前往活动终审 → 暂无可汇总申请」死循环，复审计数与台账状态永久失真 | `lib/reimbursements/finance-items.js:23-32`；`local-summary.js:253-265`；`finance-workspace.js:51-55`；`queue/model.ts:219,267`；`review-drawer.tsx:190-196` |
| B-07 | P1 | 高 | `ConsoleGate` 放行无 `financePermissions` 的 `consoleAccess` 管理员，但 Next 未移植原生无权限状态页，落到 `InitialQueue` 撞后端 403 ErrorState；`/ledger` 同样 403 | `web/components/console/gate.tsx:84-86`；`dispatcher.tsx:45-52`；`local-http.js:139`；`local-service.js:57,400-401,435`；原生 `public/app/console/reimbursement-entry.js:7-19` |
| B-08 | P1 | 高 | `payment` 权限在工作台能看到批次 `formUrl/packetUrl` 和下载/查看按钮，但下载接口要求 `final/view` → 全 403；部分终审申请的行在列表可见，点详情/原件因整单未 `approved` → 404 | `lib/reimbursements/finance-workspace.js:63-67,69`；`local-service.js:61,105-112`；`review-routing.js:49`；`local-summary.js:216,279`；`finance/activity-tables.tsx:228-240`；`finance/items-table.tsx:145-153` |
| B-09 | P1 | 高 | Next 初审编辑器内容变化不重置「已核对原材料」勾选（原生每次修改重置 `checked=false`），可先勾选再改金额/明细直接 `initial-approve` | `web/components/console/_reimbursements/queue/review-drawer.tsx:83-105`；原生 `public/app/console/pages/reimbursements.js:98-100`；`workflow.js:35` |
| B-10 | P1（条件触发） | 高 | Next 管理端完全移除按项目材料包列表/生成入口，但后端对所有 approve 强制检查 `packets`；无现成 `packetSets` 的 v2 在途单在 Next 初审通过必 400 且无法自助生成 | `lib/reimbursements/workflow.js:24,36`；`web/components/console/_reimbursements/api.ts:208-244`；`queue/review-drawer.tsx:206-215`；`local-item-packets.js:28-40`；原生 `public/app/console/reimbursement-packets.js:11-28` |
| B-11 | P1/P2 | 高 | `reimbursement-action` 限流 120 次/小时/账号且 OCR `/analyze` 与全部人工审核/打款/导出共用一桶；自动 OCR 先吃掉额度，失败后前端泵无退避连发，429 后把剩余所有页都标成错误且不重试 | `production-api.js:74-78`；`lib/http/rate-limit.js:27,32-48`；`queue/checks.ts:56-74` |
| B-12 | P2 | 高（代码）/ 中（残留程度） | OCR 子进程异常详情/stderr 全丢弃、失败原因无法定位；超时 `stop()` 只发一次 SIGTERM 无 SIGKILL 升级，native/WASM 卡死时可残留进程；每页重建 tesseract worker 冷启动慢且全部在全局队列内 | `analysis-processor.js:8-9,20-24,29-38`；`analysis-child.js:8-10`；`local-analysis.js:77,208` |
| B-13 | P2 | 高 | 「导出 Excel」无 busy/loading/disabled，重复点击并发导出且 `inflight.current` 覆盖旧 controller 不 abort（原生有 `busy` 防重）；占全局队列与共享限流桶 | `web/components/console/_reimbursements/ledger/export-panel.tsx:83-103,152-154,57-64`；原生 `public/app/console/pages/reimbursement-ledger.js:36,40` |
| B-14 | P2 | 高 | 前端提示「在新标签页打开…用浏览器自带阅读器查看」，但后端所有 PDF 附件接口统一发 `Content-Disposition: attachment` → 浏览器直接下载而非阅读器预览 | `lib/reimbursements/local-http.js:74-76,98-100`；`queue/bundle-details.tsx:104-109,521-525`；`finance/materials.tsx:136-141`；`summary/form-table.tsx:177-179` |
| B-15 | P2 | 高 | `items` 明细导出在按 `activityId/status` 筛选时首行 `amount/paidAmount` 仍填整笔申请总额/整笔累计已付，求和虚高；审核人列导出原始 accountId；发票行文案页码为源内页码但取值按合并页码 | `lib/reimbursements/local-ledger.js:60-66,80-86,97-113`；`finance-items.js:34` |
| B-16 | P3（未引爆） | 高 | `api.ts` 的 `summaryDetails` 类型声明返回 `SummaryRecord`，后端实际返回 `{ok:true,summary:SummaryRecord}`，未来按类型调用会读到 `undefined.status` | `web/components/console/_reimbursements/api.ts:217`；`lib/reimbursements/local-summary.js:285`；`local-http.js:72` |
| B-17 | P1 | 高 | 「退回初审」对初审人近乎隐身：初审队列默认筛选 `'pending'` 不含 `initial_returned`，而顶部「初审 N 份」含 `initial_returned`；后端对 `final-return`（单笔和活动批量）不 enqueue 任何邮件通知；Next 审核成功也不发跨标签 BroadcastChannel | `queue/model.ts:240,266-268,271-276`；`api.ts:260-261`；`lib/reimbursements/workflow.js:18,59-60`；`local-service.js:139-140`；`local-summary.js:267`；`queue.tsx:151-155` |
| B-18 | P2 | 高 | 陈旧快照与 Summary 恢复入口缺失：`RequestSourceDrawer` 在子抽屉退回后不关闭不重读；`ReturnToInitialDrawer` 部分失败后按钮复活但用旧 `stateVersion`；`RecordDrawer` 409 不重读；Summary 页无刷新按钮/focus/广播订阅且下拉切活动不写回 URL、编辑用旧 list 快照 | `finance.tsx:369-383`；`finance/request-drawers.tsx:54-56,71-80`；`summary/return-drawer.tsx:86-103`；`summary/record-drawer.tsx:91-93`；`summary.tsx:175-209,343-349,670` |
| B-19 | P2（条件触发） | 高 | 旧整单打款链路前后端条件错位：`paymentEligibility` 不排除 v3，`queue` `mayPay` 未像台账排除 `financeItems` 终审（条件性显示必 409 的「登记打款」）；Next legacy `PaymentDrawer` 每次点击生成新 `idempotencyKey` 丢失重试幂等，未来日期前端不预检 | `lib/reimbursements/local-payment.js:11-15,40`；`queue/model.ts:221-222`；对比 `local-ledger.js:71`；`queue/payment-drawer.tsx:86-95`（对比原生 `reimbursement-payment.js:17,29`） |
| B-20 | P2 | 高 | 台账三张合计卡「笔数」与「金额」统计的不是同一集合（部分终审/部分打款时 `waitingCount` vs `waitingCents`、`paidCount` vs `paidCents` 对不上），部分已付行整单状态仍显示「待复审/待打款」 | `lib/reimbursements/local-ledger.js:14-18,60-74`；`lib/reimbursements/finance-items.js:27-34`；`ledger/model.ts:241-246` |
| B-21 | P3 | 高 | 台账 URL 筛选前端只验日期正则格式不验真日期，非法日历日期导致列表 400；`workflow.ledger` 不按权限裁剪使 `initial` 用户看到「总表与明细导出」按钮却进无导出面板页面；搜索防抖未落即刷新丢字符 | `ledger/model.ts:144,151-162`；`local-ledger.js:43-48`；`queue.tsx:176`；`ledger.tsx:99,364`；`ledger.tsx:136-140` |
| B-22 | P2 | 高 | 校区与初审归属语义混乱：两处活动编辑下拉缺 `'南京'`；初审/终审修改器把仙林/鼓楼/浦口归一成 `'南京'`，且改校区只改 `initialAssignment.campus` 不改 `key/name` → 出现「南京校区 + 苏州初审人 + 初审归属 key 仍是苏州」自相矛盾；原生编辑南京活动保存会把 `campus` 清成 `''` | `lib/reimbursements/initial-edits.js:11,16,19`；`review-routing.js:35-44,50-53`；`queue/initial-editor.tsx:50,149,281`；`finance/request-editor.tsx:63,145,267`；`finance/activity-drawers.tsx:22,161`；`summary/activity-drawer.tsx:18-21,143`；`select-menu.tsx:107-108,269`；原生 `reimbursement-finance-activity.js:13,23` |
| B-23 | P3 | 高 | 冻结条目编辑控件漏洞：单行冻结条目行输入虽 disabled，但改「报销金额」总额仍可覆写其金额（单条目场景）；`locked` 只查 `financeItems` 未走 `itemFinalReview` fallback，都导致后端 409 拒绝整次保存 | `queue/initial-editor.tsx:138-141,232-233`；`finance/request-editor.tsx:104-105,126-132`；`finance-items.js:5-10,36-43` |
| B-24 | P2（条件触发） | 高 | `financePermissions` 非空但 `consoleAccess=false`（`role='member'` 的姓名绑定审核员）能过路由守卫和 API，但侧栏/dock/命令面板因 `hasPermission('finance')` 要求 `consoleAccess` 而不显示财务管理；门户「打开审核管理」又要求 `materials` scope；若邮件未开或邮箱未验证则连通知链接都收不到 | `server.js:254,4347`；`gate.tsx:86`；`web/lib/console-access.ts:19-21`（原生 `api.js:141-143` 同）；`public/app/console/navigation.js:10,30-32`；`web/app/(portal)/reimbursements/_reimbursements/view.tsx:121-125`；`notifications.js:34-37` |
| B-25 | P2（运维） | 高 | env `REIMBURSEMENT_*_ACCOUNT_ID` 作为 `overrides` 不是「覆盖改绑」而是「白名单确认」：env 填的 accountId 与按 realName 解析结果不一致时把该岗位绑定置 `''`，导致对应初审/终审权限直接消失 | `server.js:400`；`lib/reimbursements/config.js:5-8`；`lib/reimbursements/review-routing.js:9-22`（15 行）、`:25-33`；`production-api.js:13-15` |
| B-26 | P1/P2 | 高 | 月度归档导出多重失真与易超时：30s 服务端预算 vs 60s 前端超时（60s 超时文案为英文异常）、无 busy/禁用且卸载不取消、懒加载整轮重跑 + 同步 CRC32 zip；未终审 `final_pending` 混入「待报销」包、已打款也混入、规则不符项静默剔除无清单 | `export-panel.tsx:105-123,113-116,168,175`；`local-ledger.js:119-154`；`table-service.js:78-103`；`docx-writer.js:28-58`；`request-budget.js:65-75` |
| B-27 | P2 | 高 | 5xx 文案与观测失真：报销处理兜底文案写死「提交处理异常…核对『我的报销申请』」用于审核/打款/导出；GET 的 5xx `storageFailure`（journal 冲突/状态损坏）细节全被吞；管理端关键 SeaTable/OCR/worker 缺统一 `observer.dependency` 观测（对照 `AGENTS.md`/`docs/TELEMETRY.md`） | `lib/http/errors.js:69,105,135-144`；`table-service.js:115-125`；`config.js:32`（对照 `server.js:393` `trackClient`）；`table-query.js:14-17`；`local-service.js:235` |
| B-28 | P3 | 高 | 其他低风险契约/最小化边界：`requestSummary` 全量展开下发敏感字段；`GET /` 15s 缓存按 actor 缓存、权限撤销后最长 15s 内可能命中旧权限结果；`allowWrites` 关闭连只读列表一起 503；活动 `fundAccount` 字段在报销表 PDF/HTML 中被固定常量忽略；`analyze` 的 3 路并发 429 在生产死代码；`localPreview` root 前端两栈不一致 | `local-service.js:104`；`production-api.js:70-72,80-96`；`summary-pdf.js:65`、`form-table.tsx:42`；`local-service.js:250` vs `table-service.js:53,130`；`api.ts:14` vs `public/app/shared/reimbursement-access.js:4` |
| B-29 | P2（本地/预览环境） | 高 | 本地/预览模式下 Next 硬编码请求生产根 `/api/reimbursements`，而 `preview-materials.mjs` 只挂 `/api/preview/reimbursements`（默认 root）：Next 管理端打到真库接口或 404，而不是预览内存库；`Gate` 又按 `localPreview` 做特殊放行 | `web/components/console/_reimbursements/api.ts:14`；`finance/finance-api.ts:11`；`gate.tsx:77`；`scripts/preview-materials.mjs:132`；`local-http.js:20`（默认 root）；对照 `public/app/shared/reimbursement-access.js:4-5` |

### 5.1 全局阻塞、请求预算与票据识别（B-01～B-04、B-11、B-12）

#### B-01 全局单串行队列包住全部读写与慢任务：全财务饥饿 + 未执行写入被报成「已执行写入待核对」
- 严重度 / 置信度：**P0~P1（并发财务操作可用性） / 高**。
- 位置：
  - `lib/reimbursements/table-service.js:42`（单一 `queue = createMutationQueue()`）、`:53`（`wrap` 所有方法都进 `queue`）、`:99`（`await target`name`` 在 queue 内）、`:130-138`（`list/get/attachment/analyze/summaries.list/download/preview/ledger/finance/materialPackets` 全部用同一 `wrap`）。
  - `lib/reimbursements/local-service.js:51`（OCR 本意用独立 `analysisQueue` 并发 3）、`:250`（`analysesPending.size>=3` 429）、`:358-372`（submit 内 `await generateSupportingPacket`）。
  - `lib/reimbursements/processor.js:26`（Word worker `timeoutMs:90000`）、`lib/reimbursements/summary-processor.js:5`（汇总 PDF worker 30s）、`lib/reimbursements/local-summary.js:207`（`await generate` 在 `create` 内）。
  - `lib/events/safety.js:43-46`（排队等待后先 `assertRequestActive()` 再 `task()`）。
  - `lib/http/request-budget.js:10,48-53,65-75`（默认 30s；只有 4 个重 POST 180s）；`web/lib/api.ts:277-278,289-294,329`（浏览器 GET 12s deadline）。
- 触发条件：
  1. 任一申请自动 OCR 某页跑到十几~几十秒，或某申请人提交时 Word 包 worker 运行至几十秒（最坏 90s 超时才停），或终审生成汇总 PDF（worker 最长 30s）；
  2. 与此同时其他财务账号（或同一用户另一个标签页）请求 `/config`、`GET /`（队列）、`/finance`、`/ledger`、`/activities`、`/summaries` 或下载合并件/原件附件——这些**全部排在同一全局 `queue`** 后面；
  3. 排在后面的非重 POST（如 `/review`、`/finance/payments`、`/finance/summaries/:id/funding`、`/requests/:id/edit`、`/finance/move`）排队超过各自 30s 预算后，在 `safety.js:45` 被 `assertRequestActive()` 拒绝——**第 46 行 `task()` 根本没有调用**；排在后面的 GET 虽然服务端预算也是 30s，但浏览器 `timedRead` 在 12s 就先超时（`web/lib/api.ts:329`）抛 408。
- 影响：
  - 页面上显示「数据加载超时，请重试。」（GET 408）或整页「报销审核尚不可用」（`/config` 失败时 Dispatcher 直接显示 ErrorState），同时 `config` 本身又因多调一次 `service.list` 多占一次队列（`local-http.js:27`）。
  - 对排队超 30s 才轮到的审核/打款/退回 POST，用户收到 `external_request_timeout` 的 POST 文案「操作等待超时；已执行的写入可能需要核对，请勿直接重复提交。」（`errors.js:70`）——**本次请求确定没有任何业务写入，却警告可能已写入**，严重误导审核员以为已审/已付而反复去查或不敢重试。
  - `/analyze` 的超时/并发设计失效：`table-service` 串行化使生产实际 OCR 并发恒为 1，`local-service.js:250` 的 3 路并发 429 分支成为不可达死代码；每页 OCR 仍逐个排队把整个财务控制台拖成「单线程」。
- 建议方向：读写队列分离（`wrap` 只在真正改变状态的写方法进写队列，只读走快照/读写分离）；`analyze` 移出全局写队列（自带按 bundle 页锁与有界并发池、回写时以短事务提交）；Word 包生成移到提交事务之后异步派生或真正不阻塞队列；对外部长任务传递预算取消信号并取消上游排队任务。

#### B-02 `/analyze` 30s HTTP 预算 vs 45s 子进程超时：结果丢弃 + 503 识别原因全被吞
- 严重度 / 置信度：**P1 / 高**。
- 位置：
  - `lib/http/request-budget.js:10`（默认 30s）、`:48-53`（`/analyze` 不在 180s 重 POST 白名单）、`:65-75`（预算分派）。
  - `lib/reimbursements/analysis-processor.js:11`（`statusCode:503, code:'reimbursement_analysis_failed'`）、`:29-32`（子进程 45s 超时）。
  - `lib/reimbursements/local-service.js:261,271`（先从 Box/状态读字节再跑 OCR）、`lib/reimbursements/table-service.js:99-111`（OCR 成功后才 `encodeState` + `store.commit`）。
  - `lib/reimbursements/table-store.js:153,172,176`（`commit` 多处 `assertRequestActive()`）、`lib/reimbursements/material-codec.js:89`（上传 Box 前检查）。
  - `lib/http/errors.js:50-56,69-70,132-144`（`actionMessage` 无 `reimbursement_analysis_failed`；非 GET 5xx 未列名落到 142-144）。
- 触发条件：
  1. 一页扫描件发票触发多区域 Tesseract 复核（整页 PSM11 + 购销标签列各最多 2 次 + 税号框 + 金额框，见 `local-analysis.js:103,139-145,171,190`），OCR 本身耗时 25～40s 很常见；
  2. 即使 OCR 只花 12s，前置 Box 懒加载下载 + 后置 SeaTable `getMetadata`/chunks/journal 写入与 `load()` 加上排队时间使总耗时超过 30s；
  3. 同理 `POST /summaries/preview`（只读预览但为 POST，预算只有 30s）在 Box 拉材料或排队超 30s 时也会触发。
- 影响：
  - OCR 在第 30～45 秒之间完成时，请求预算已在第 30s 过期，`store.commit` 前的 `assertRequestActive()` 抛 `external_request_timeout` → **已经算完的 OCR 结果被丢弃、不写入 `bundle.analyses` 落库**；而子进程并未被取消，仍继续跑到自身 45s 超时并占着外层全局队列。
  - 子进程自己的超时（45s）更永远不可能先触发为可读的「本页识别超过 45 秒…」文案：到第 45s 时请求早已超预算；即便子进程在 30s 内因模型/解析失败快速返回 `503 reimbursement_analysis_failed`，`apiFailure` 也因其 status=503 且 code 不在 `actionMessage` 表中，把「模型未安装」「进程无法启动」「进程已停止」等全部替换为「服务暂时不可用；若请求涉及写入，请保留记录并核对处理结果。」（`errors.js:143-144`）。
  - 前端 `analysisFeedback`（`queue/model.ts:166-176`）拿到的 `error.message` 就是这个通用文案，且正则 `/补充材料不进行发票识别|此类补充材料请查看原件…/` 匹配不到，统一渲染「识别未完成。服务暂时不可用；若请求涉及写入…」。
  - `/summaries/preview` 超预算时 `actionMessage['external_request_timeout']` 也是「已执行的写入可能需要核对」（`errors.js:70`），但 preview 代码路径根本没有任何写库动作（`local-summary.js:191`）——纯误报。
- 建议方向：将 `/analyze` 纳入与识别子进程匹配的重接口预算（或统一子进程超时 ≤ 请求预算-提交余量）；预算 abort 时主动 kill 子进程；在 `errors.js` 为 `reimbursement_analysis_failed` 单独放行经过白名单枚举的安全文案（不要直接回显任意 5xx message），并把 `/analyze`、`/summaries/preview`、`/ledger/export` 这类无业务写入语义的 POST 在预算取消文案上按只读处理。

#### B-03 前端 OCR 失败状态不可恢复、无重试按钮、成功缓存不可强刷、失败页假「正在识别」
- 严重度 / 置信度：**P1 / 高**。
- 位置：
  - Next 队列：`web/components/console/_reimbursements/queue/checks.ts:56-58`（只挑 `!results.has && !errors.has` 的页）、`:65-74`（失败写 `errors`，401/403 把所有未出结果页写错）、`:85-110`（`ensure` 只在 `bundle.analyses` 含该页结果时 `job.errors.delete`，102-106 行）。
  - Summary 与原生共享实现：`web/components/console/_reimbursements/summary/checks.ts:16-24`（包共享 `createInvoiceChecks`）；`public/app/shared/invoice-checks.js:20-34,41-50`（同样逻辑）。
  - 抽屉渲染：`web/components/console/_reimbursements/queue/bundle-details.tsx:338-339`（只 `ensure` 不重试）、`:346-352`（无结果占位 `seal:{state:'waiting'}`）、`:165-167`（`seal.state==='waiting'` 时六字段显示「正在识别，请稍候」）、`:544-548`（feedback 只渲染 `<Notice tone="error">`，无按钮）。
  - 服务端缓存与禁强刷：`lib/reimbursements/local-service.js:246-247`（有缓存直接返回）、`lib/reimbursements/local-http.js:105-106`（`Object.keys(input).some(key => key !== 'page')` 直接 400）。
- 触发条件：
  - 任意一页 `/analyze` 因瞬时 503/408/429/网络波动失败一次；或某次打开抽屉时 session 过期/CSRF 问题导致 `/analyze` 返回 401/403；或 OCR 跑完但识别字段偏差（如税号/金额错读）已经作为 `extracted` 存入 `bundle.analyses`。
- 影响：
  - 失败页写入 `job.errors` 后，`job.results.size + job.errors.size === job.pageCount` 使 `pump` 停止该 job；点「刷新申请」或重新打开抽屉调用 `checks.ensure(bundle)` 也不会清除这些 `errors`（`bundle.analyses` 里没有失败页结果）。**唯一恢复办法是整页 F5 重新挂载 `useInvoiceChecks`**（`queue/checks.ts:129-140` 只有组件卸载才 dispose 旧实例）。期间初审员看到的六字段因占位 `seal:'waiting'` 一直显示「正在识别，请稍候」，误以为系统还在后台算，实则早已停止。
  - 若一次失败是 401/403，代码把**所有其他 bundle 中尚未出结果的页**全部写进各自 `job.errors`（`checks.ts:69-73`），其他无辜单据也被永久标记失败且不会重试，同样只能 F5。
  - 对于已缓存但内容有误的 OCR 结果，服务端禁止任何强制刷新参数（多传一个字段 400），且 `bundle.analyses` 落 SeaTable 持久化 → 该材料包版本永远无法重新识别，只能让申请人重传生成新 bundle。
- 建议方向：为失败页提供显式「重新识别」按钮（清 `job.errors` 对应页并重新 `pump`）；列表 reload 时对 `errors` 中页面提供有限次数自动重试/退避；区分 `seal` 等待态与 `errors` 失败态避免假进度；为 `analyze` 提供受权限与审计约束的 `force` 重算通道（并记录重算历史）。

#### B-04 OCR 误报硬反噬业务规则：初审不等 OCR、通过后 OCR 继续改写证据、误判「非南大抬头」无人工纠正
- 严重度 / 置信度：**P1 / 高**。
- 位置：
  - 初审通过不要求 OCR 完成：`lib/reimbursements/workflow.js:35-36`（只查 `materialsChecked===true` 与 `packets` 存在）；v3 `packets` 在提交时已生成（`local-service.js:376`）。
  - 初审后仍可继续 analyze 并落库：`lib/reimbursements/local-service.js:204-206`（`authorizedBundle` 不限制申请状态，`final_pending` 仍可 analyze）、`:242-281`（结果 push 进 `bundle.analyses`）。
  - 分析优先覆盖上传初检：`lib/reimbursements/evidence-policy.js:12-19`（`analyses` Map 先装 `bundle.analyses`，再用 `checks` 补缺）。
  - 抬头与税号硬判定：`evidence-policy.js:23`（`buyer.state==='different'` → 加入 `separate`）、`:25-26`（`taxMismatch`）、`:50-52`（`schoolExpenseLimit`）；`lib/reimbursements/invoice-fields.js:177-183`（`buyer.value==='南京大学'` 精确比较，否则非空即 `different`）；`lib/reimbursements/local-analysis.js:198-204`（无文字层时 `buyerName` 由 OCR 填入）。
  - 硬排除无人工旁路：`lib/reimbursements/local-summary.js:20-21`（`separate` 全占时 `eligible:false`）、`:104-105`（选择含 separate 直接抛 `OTHER_REIMBURSEMENT_CHANNEL`）、`:111-112`（`taxMismatch`/`shareExceedsTotal` 抛错）；`lib/reimbursements/finance-workspace.js:54`（`canSummarize` 带 `!separate`）；`lib/reimbursements/initial-edits.js:6`（可修改字段白名单里没有任何抬头/核验结论覆盖字段）。
  - 前端自动后台 OCR 与人工点击的时序：`web/components/console/_reimbursements/queue.tsx:131-134`（列表出来即后台逐页串行发 `/analyze`）、`queue/checks.ts:50-78`（单实例严格串行，一页跑完才发下一页）。
- 触发条件（极易发生的日常时序，不是小概率竞态）：
  1. 某申请有 10 页需 OCR 材料，初审员打开列表或抽屉后，`pump` 还在逐页串行 POST 第 1、2 页（每页 OCR 3～10s）；
  2. 初审员凭肉眼核对 PDF 原件只花十几秒就勾选并点「初审通过」，前端 `review` POST 插入全局队列时，**后面还有好几页 `/analyze` 请求尚未从前端发出**（或排在 `review` 后面）；
  3. 服务端先执行 `review`（`validateApproval` 只看到目前已落地的 `bundle.analyses`，缺失页回退上传时 `source.checks`，`evidence-policy.js:18`），初审通过变成 `final_pending`；
  4. 剩余 `/analyze` 随后陆续执行并写入同一 bundle 的 `analyses`（服务端允许 `final_pending` 继续 analyze）——若其中某张扫描发票把「南京大学」误识成带错别字的 `different`、或税号 18 位里错识一个字符触发 `taxMismatch`（在 buyer 恰为 matched 但税号错识的场景）：
     - `taxMismatch`：虽然此时 `initial-approve` 已经做完，但单据到了活动汇总 `build` 会被 `local-summary.js:111` 报「发票税号或共用付款账单分摊金额待核对，请先退回更正」拦住；退回初审后，初审员想重新 `initial-approve` 时，`workflow.js:41` 的 `validateApproval`（`local-service.js:125` 的 `reimbursementApprovalIssue`，`evidence-policy.js:63`）**每次都会因缓存的 `taxMismatch` 报 400 拒绝通过** → **初审员连重新通过初审都做不到，只能退回申请人，而重新上传若 OCR 再次错读同样税号又陷入死循环**（且初审员无法强制重跑该页 OCR）！
     - `buyer.state==='different'` → `separate`：条目直接被 UI 从可汇总列表剔除并标注「非南京大学抬头 · 按实际渠道另行报销」，即使原件印刷体就是南京大学、只是 OCR 错字；没有任何按钮让审核员声明「人工核对抬头实为南京大学，按学校渠道报销」。若整单所有条目都被误判为 separate，整单永远无法学校汇总；若部分条目误判，则同时触发 B-06 整单永久滞留 `final_pending`。
  - 此外 `amounts`（交叉核验认定的发票/实付较低值）来自 OCR 实付/发票字段错读时，`schoolExpenseLimit` 会调低可报上限（`evidence-policy.js:50-52`），而 `local-summary.js:124` 硬性规定 `cents > limit` 即抛错「核定金额不能超过本条目可报销上限 X 元」——**`schoolExpenseLimit` 也是服务端不可人工突破的硬上限**：若 OCR 把付款截图实付金额少识一位数，真实申请了 500 元、服务端 `limit` 被算成 50 元，审核员在 `settlements` 里填 500 元会被 400 拒绝，只能退回申请人重传或线下纠正材料关联。再叠加「Summary 抽屉内 OCR 不回写列表快照」（2C 查看材料行）：服务端 `limit` 已因新 OCR 变小，前端 `schoolLimitCents` 仍是旧的大值，用户按界面默认金额点生成先撞一次 400 才看到新上限数字，而错误提示只说「上限 X 元」不回写输入框默认值。
- 影响：OCR 名义上是「辅助核验、人工确认」，但在后端规则里成了**不可推翻的硬门禁**（抬头渠道归属、税号放行、核定金额上限、分摊上限），与 UI 文案「请以原票为准」相矛盾；初审又允许不等 OCR 完成先过，导致审核结论被事后落地的缓存识别结果逆转，且没有纠错工具。
- 建议方向：区分「硬阻断（服务端计算的文件完整性、明确表单规范）」与「软提示（OCR 金额/抬头/税号识别值）」；让审核员可在抽屉内对具体页填写人工确认的 `buyer/invoiceAmount/paidAmount` 覆盖值并记入审计，或允许管理员带原因 `force` 重跑；初审通过若依赖 OCR 规则，至少应在 `analyze` 未完时明确提示或禁止把未确认页的 OCR 事后当作终审阻断依据；修正 Summary 材料抽屉 OCR 完成后刷新行数据/上限。

#### B-11 1 小时 120 次共享限流桶：自动 OCR 与人工审核/打款/导出互抢，429 后前端全量标错
- 严重度 / 置信度：**P1~P2 / 高**。
- 位置：`lib/reimbursements/production-api.js:76-77`（所有非 upload POST 统一 `'reimbursement-action'` 桶 limit 120）；`lib/http/rate-limit.js:27,32`（默认窗口 1 小时）、`:35-47`（key `${bucket}:${identity}`，超限抛 429 带 `retryAfterSeconds`）；`lib/reimbursements/local-http.js:104-107`（`analyze` 是 POST）；`web/components/console/_reimbursements/queue/checks.ts:56-75`（pump 串行无退避、429 不属于 401/403 中断分支所以继续循环）。
- 触发条件：同一审核员在 1 小时内审多份材料（自动 OCR 每页 1 次 POST）+ 初审/退回/修改操作 + 活动汇总生成/预览/退回 + 导出台账 Excel。例如 20 笔申请平均 4 页未缓存材料 = 80 次 OCR POST，再叠加多次修改后重审、退回、Summary 编辑/预览，或在多页之间反复触发（注意 Summary 页 `checks` 是独立实例，打开 Summary 材料抽屉会为尚未缓存页再发 `/analyze`，虽同页服务端去重但请求已发出并计限流）——累计逼近 120 次后，第 121 个 POST（可能是一次「初审通过」或「登记打款」）直接 429。
  - 另外若一批页面因服务异常快速失败（如模型路径瞬时异常每次 50ms 返回 503），`pump` 捕获 503 后立刻下一页（无 sleep/backoff），几十秒内即可把 120 次/小时额度烧光，之后连正常的「退回」按钮也 429。
- 影响：达到额度后该账号 **1 小时内所有报销写操作全部被 429 拒绝**（审核通过/退回、活动终审、到账登记、打款、导出 Excel 全部不可用），提示「提交过于频繁，请在 N 分钟后重试。」（最长约 60 分钟）；同时 OCR 检查器收到 429 不停止当前 pump，继续把后续每一页都发出去撞 429 并写入 `job.errors`（`checks.ts:67-68` 只特殊处理 401/403），把整屏队列的识别状态全部打残（叠加 B-03 需 F5）。
- 建议方向：将 `analyze` 拆到独立限流桶（或按读取辅助而非业务动作限流，阈值按页数合理放宽）；前端 OCR 检查器遇到 429 读取 `retryAfterSeconds` 暂停整个 pump 而非继续烧请求并标记所有页失败；对确定性 4xx（如 400 参数错误）不要重试也不要连坐。

#### B-12 OCR 子进程日志黑洞、SIGTERM 无 SIGKILL 兜底、每页冷启动 worker
- 严重度 / 置信度：**P2 / 高（代码事实）**；进程实际能否残留取决于卡死位置是否在 native 同步段（中）。
- 位置：`lib/reimbursements/analysis-processor.js:8-9`（`stdio:['ignore','ignore','ignore','ipc']`）、`:20-24`（`stop` 只 `child.kill()`）、`:29-38`（45s 超时 reject 后 `stop`；收到消息后 2s 再 `stop`）；`lib/reimbursements/analysis-child.js:8-10`（`catch` 吞掉原 error 只发固定 message，`finally process.disconnect()`）；`lib/reimbursements/local-analysis.js:77-78,208`（每次 `createWorker` + `finally terminate`）。
- 触发条件：tesseract WASM/native 层死锁或长时同步计算、pdfjs 解析畸形 PDF 陷入循环、子进程收到 SIGTERM 时 native addon 未让出 event loop、或子进程 `process.disconnect()` 后因句柄未释放不退出。
- 影响：
  - 子进程自身 catch 丢弃原始异常栈与 code，stderr 又被 `ignore`，父进程 reject 的 message 统一为「本地识别失败…」（还会被 B-02 再吞一层），线上排查只能看到 `request-middleware.js:64` 打印的一句固定中文，无法区分缺模型、内存溢出或特定 PDF 解析 bug。
  - `stop()` 只发 SIGTERM：若子进程卡在 native 代码不处理信号，进程不会被杀死；而 45s 时 Promise 已 reject，下次请求可再 fork 新子进程，持续积累驻留/高占用进程，最终压垮容器内存（每子进程上限 384MB 堆外加 WASM/worker 线程内存）。
  - 每次 OCR 新建 `tesseract.js` worker 并 terminate（无池化），每张扫描发票承担模型加载/线程初始化开销（通常数秒），进一步推高单页接近 30s 预算的概率。
- 建议方向：子进程 stderr 接管并按脱敏截断记录到服务端日志、catch 中上报错误类别 code；超时 `stop()` 先 SIGTERM，2～3s 未 exit 再 `child.kill('SIGKILL')` 并监听 exit 确认；考虑复用有界常驻 worker 池或单进程多页队列，避免每页重建 tesseract worker。

### 5.2 流程状态机、权限门控与操作中断（B-05～B-10、B-17～B-25）

#### B-05 活动草稿「approve/return 双键死锁」：5 种日常操作让草稿永远无法推进或关闭
- 严重度 / 置信度：**P1 / 高**。
- 位置：
  - 核心后端：`lib/reimbursements/local-summary.js:218-250`（`review`）：`223-224` 查 `draft` 和 `summary.stateVersion`；`226` note；`227` approve 专属勾选检查（**只有 227 在分支内**）；`228` 活动 `revision` 一致性检查、`229-232` 所选申请 `eligibility(request).eligible` 与 `revision/stateVersion/bundleId` 一致性检查、`248-249` `outstandingFor` 活动申请范围 `JSON.stringify` 对比——**这三段都在 `if (body.action === 'approve')` 之外，对 `return` 同样执行**。
  - 绕过/触发源：
    1. 改活动资料：`lib/reimbursements/local-summary.js:42-55`（`saveActivity` 每次保存 `revision+1`）；触发入口 `finance/activity-drawers.tsx:95-106` 或 `summary/activity-drawer.tsx:100`（甚至补全一个无关字段也会 bump）。目录同步若活动字段变化也 bump（`table-service.js:90-92`）。
    2. 单独退回草稿内某笔申请：`workflow.js:53-55`（`final-return` 改 `status='initial_returned'` 并 `stateVersion++`）——触发入口 `finance/request-drawers.tsx:144` 或 `summary/return-drawer.tsx:88`；UI 只提示「草稿需重新生成」（`request-drawers.tsx:182`、`return-drawer.tsx:130`），并不处理草稿。
    3. 移动草稿内条目：`finance-workspace.js:53`（`canMove` 不检查是否在草稿）、`:77-85`（`move` 只禁已终审条目，改 `financeItems` activityId 并 `request.stateVersion++`）。
    4. 修改草稿内申请信息：`local-service.js:410-426`（`editRequest` 只要申请 `final_pending` 就能改并 `stateVersion++`）。
    5. 重叠草稿先通过其一：v3 `canSummarize`（`finance-workspace.js:54-55`）不排除已在草稿的条目，`create` 也不写 `claims` 不锁选择（`local-summary.js:192-213`）；`summary.tsx:286-303` 每次切活动/重置还默认勾选前 20 笔，用户改一点核定原因换 idempotency key 就又建一份重叠草稿。先通过一份后，另一份的 `request.stateVersion` 变化且 `eligibility` 因 `itemFinalReview` 存在而变 `false`（`local-summary.js:25-27`）。
  - 前端持续给入口且不刷新：`web/components/console/_reimbursements/summary/record-drawer.tsx:59`（`actionable = protocolVersion===2 && status==='draft' && mayGenerate`）、`:91-93`（失败只 `setFeedback`，不 reload）、`:109-117`（两个按钮始终按 `actionable` 渲染）；`finance/activity-tables.tsx:218-222`（`batch.status==='draft' && canEdit` → 「继续终审」）、`summary.tsx:724-726`（「预览与终审」）。
- 触发条件：见上 5 条，任意一条命中现有 `draft` 汇总批次里的申请或其活动资料。
- 影响：
  - 该草稿在数据库与 API 中**永远是 `draft`**，在 Summary「已生成的汇总」与工作台「报销单记录」里永远显示「预览与终审 / 继续终审」按钮，打开后「终审通过，进入待打款」与「退回初审」两个按钮都可点，但都会 409（如「活动资料已变化，请重新生成材料。」「申请或材料版本已变化，请重新生成材料。」）。
  - 报错文案叫用户「重新生成材料」，但重新点「生成报销单和合并材料」只会**再建一份新 UUID 的新草稿**（`local-summary.js:204` `id: randomUUID(), code: HZ-...`），旧草稿永远不会消失或被取代；`outstanding`/`draftCodes` 提醒仍引用旧草稿，管理端没有任何「作废/关闭草稿」接口或按钮。
  - 若草稿里有的申请后来已通过别的批次打款，用户每次打开草稿列表都会看到可继续终审的假待办，且 Summary 页无刷新按钮，失败后反复点击只会重复报错（关联 B-18）。
- 建议方向：把「申请已被推进/退回、不再处于待终审」的状态变化与「同批材料/版本微调」区分开：当所选申请已不再全部处于可审状态时，允许 `return` 把草稿关闭为 `returned`（对已不满足条件的申请跳过或仅标记历史，不反向改动已 approved 条目）；活动资料变更若只是经办信息补齐，明确设计草稿是否作废并在变更入口级联标记 `returned/cancelled`；`create` 时阻止或显式接管已存在于活动草稿中的条目；提供草稿作废接口。

#### B-06 非南大 `separate` 或部分终审导致整单永久滞留 `final_pending` 与死循环入口
- 严重度 / 置信度：**P1 / 高**。
- 位置：
  - `lib/reimbursements/local-summary.js:253-265`：只对 `selection.itemIds` 包含的行写 `financeRecord(...).finalReview`（261），随后 `request.status = passing ? 'final_pending' : 'initial_returned'`（264）再 `syncFinanceRequest(request)`（265）。
  - `lib/reimbursements/finance-items.js:23-32`：`finals.every(Boolean)` 为真才 `request.status='approved'`（26-28），否则不改 `status`；`paymentStatus` 按 `payments` 和 `finals.some(Boolean)` 算（30-32）。
  - 工作台行状态是**按条目**算的（`finance-workspace.js:51-52` `review ? 'approved' : request.status`），所以工作台里已审条目显示正常；但**整单状态、队列、台账**用整单 `status`：
    - `lib/reimbursements/local-service.js:105`（`statusLabel` 取 `WORKFLOW_STATUSES[item.status]`）；
    - `web/components/console/_reimbursements/api.ts:260-261`（`initialStage`）、`queue/model.ts:218-219`（`mayHandle` 对 `final_pending` 且有 `final` 为 true）、`:230-234`（行按钮「复审材料」）、`:266-268`（`queueCount` 复审数）、`:236-242`（筛选 `final_pending`）；
    - `queue/review-drawer.tsx:190-196`（`activityReview && finalStage` 主按钮固定为「前往活动终审」href 带 `subject.activityId`）；
    - `summary.tsx:263-267`（Summary 页 `entries` 只含 `canSummarize` 行，`candidates` 只含 `entries` 涉及的 request；`summary.tsx:634-639` 无候选显示「暂无可汇总申请」）；
    - `lib/reimbursements/local-ledger.js:14-18`（`ledgerState` 非 `approved` 直接返回 `item.status` = `final_pending`，显示「待复审」）。
- 触发条件：一笔申请含两类情况之一（或兼有）：
  - 明细项里既有南京大学抬头发票条目（可进学校汇总），又有非南大抬头条目（`separate`）。非南大条目被设计为「按实际渠道另行报销」，永远不会出现在学校活动终审批次里被批准，因此 `itemFinalReview` 永远为空；
  - 财务分批只终审了部分条目，剩余条目一直未纳入后续批次，或部分条目被 `separate` 排除。
- 影响：
  - 学校部分即使已全部活动终审通过、到账分配、甚至已打款，整单 `request.status` 仍停在 `final_pending`（`statusLabel`「待复审」，若部分打款则 `paymentStatus='partial'`）。`statusLabel` 不会显示「已打款」（`local-service.js:105` 只在 `paymentStatus==='paid'` 时覆盖）。
  - 初审队列的「复审 N 份」计数永久包含它，`待复审` 筛选里永远有它；有 `final` 权限的人点行按钮看到「复审材料」，抽屉里除「退回初审」外主按钮只有「前往活动终审」——跳过去 Summary 后该申请没有任何 `canSummarize` 行（要么已审、要么 separate），页面显示「暂无可汇总申请」，用户被来回踢皮球。
  - 想把整单状态推干净，唯一界面路径是把它整笔 `final-return` 回初审（但已审条目的 `finalReview` 还在，见 3.2 要点，重走 `initial-approve` 后 `syncFinanceRequest` 仍因 separate 条目无 `finalReview` 而回到 `final_pending`）——**永远到不了整单 `approved`**。
- 建议方向：定义非学校渠道的条目级完结状态（如 `separateConfirmed` / 线下处理标记）使其不计入学校终审阻断；或让整单状态在「所有可学校报销条目均已终审」时进入 `approved` 并单独标识存在另行报销条目；队列计数/筛选同步按可行动项计算。

#### B-07 无 `financePermissions` 的 `consoleAccess` 管理员被放行后撞 403（原生状态页未移植）
- 严重度 / 置信度：**P1（该类管理员完全无法看状态页） / 高**。
- 位置：`web/components/console/gate.tsx:84-86`（注释「Administrators can see the entry/status page」并放行 `hasConsoleAccess()`）；`web/components/console/_reimbursements/dispatcher.tsx:45-52`（无权限时 `initialQueue=false, financeEnabled=false` → `return <InitialQueue config={data}/>`）；`queue.tsx:102-106`（`load` 调 `reimbursementsApi.list()`）；`local-http.js:139`（`GET /` 传 `reviewing=true`）；`local-service.js:57,401`（`reviewer` 空权限 `fail(403,'需要报销审核权限。')`）；`ledger.tsx:98,110-113` 与 `local-service.js:435`（`ledger:true` 对所有 v3 下发 → 触发 `GET /ledger` → `local-ledger.js:41 reviewer` 403）；对照原生 `public/app/main.js:79-82` 与 `public/app/console/reimbursement-entry.js:7-19`。
- 触发条件：账号 `role='platform_admin'`（因此 `consoleAccess=true`），但不是 `super_admin`、不在 `hasMaterialsFinanceAccess` 指纹白名单、也不匹配李婉荣/邹孟窈/顾语涵/陈宥廷任何唯一实名绑定，故 `financePermissions=[]`。
- 影响：
  - 原生壳访问这三条路由会展示友好状态页（标题「财务报销」、提示「当前账号未分配财务查看或审核权限…」，按钮「重新检查权限」「返回物资管理/返回管理总览」）。
  - Next `/console/reimbursements` 放行后 `Dispatcher` 把空权限账号送进 `InitialQueue`，`GET /api/reimbursements` 403，`useAsyncRegion` 因 403 清 data（`async-region.tsx:78-81`），页面只剩 `<ErrorState title="报销审核尚不可用">`（显示「当前账号没有访问该数据的权限」，重试按钮永远再撞 403），没有「返回物资管理」引导（只有侧栏，若侧栏又无高亮上下文用户易迷路）。
  - Next `/ledger` 则进入台账面板显示「报销台账暂不可用」ErrorState（同样只有重试）。
- 建议方向：在 Next `ReimbursementDispatcher`（或共用包装）复刻 `loadReimbursementConsolePage`：当 `config.workflow?.permissions?.length` 为空且无 `localPreview` 时渲染状态页而不挂载 `InitialQueue`；`ledger` 对 `workflow.permissions` 为空显示提示而非请求台账。

#### B-08 `payment` 权限前后端数据可见口径不一致：能看列表却不能看批次 PDF（403），部分终审详情 404
- 严重度 / 置信度：**P1（打款专员核心核对路径受阻） / 高**。
- 位置：
  - 后端放行与投影裁剪：`lib/reimbursements/finance-workspace.js:14`（`reader` 允许 payment）、`:61-69`（payment 无 final/view 时 `items` 过滤 `row.approvedCents!==null`，`batches` 过滤 `record.status==='approved'`，并附上 `formUrl/packetUrl`）；`finance-workspace.js:41,48,50`（部分终审通过的条目 `itemFinalReview` 存在 → `approvedCents` 非 null → 返回给 payment 用户）。
  - 前端按有无 archive 渲染按钮：`web/components/console/_reimbursements/finance/activity-tables.tsx:228-240`（`查看材料`、`下载报销表`、`下载材料包` 对所有批次渲染）；`finance/items-table.tsx:145-154`（`showMaterials` 有 `archive` 就用 `archive.packetUrl`）、`:157-171,187`（payments 和 items 分支都带 `materials(...)`）。
  - 后端 PDF 读取权限：`local-http.js:70-76` → `lib/reimbursements/local-summary.js:278-281`（`download` 调 `get`）→ `:216`（`reader`）→ `lib/reimbursements/local-service.js:61`（`summaryReader` 在 `workflowVersion===3` 且权限不含 `final/view` 时 `fail(403,'需要活动终审或财务查看权限。')`）。
  - 详情与附件 404：`finance/items-table.tsx` `showMaterials` 在 `archive` 找不到时才 `onShowRequest`（但 payment 可见行的 `review` 来自 approved 汇总故 `archive` 基本都存在；深链 `?request=` 或直接打开抽屉入口会走详情）；详情走 `local-service.js:109-112 target` → `review-routing.js:49`（`payment` 只能读 `item.status==='approved'` 的整单）→ 部分终审整单 `status` 还是 `final_pending` → **404「申请不存在。」**；`authorizedBundle`（`local-service.js:205` 用 `canRead`）同样 404。
- 触发条件：账号只被赋予 `payment`（注意 `productionFinancePermissions` 生产绑定里单独给 `payment` 的账号目前不存在——固定/额外绑定只产出 `initial` 或 `final,view`，全权限账号另有 final/view；因此**默认生产绑定下 `payment`-only 不可达**，但代码与 `FINANCE_PERMISSIONS` 明确支持独立 `payment` 维度，`local-service`/`finance-workspace` 也专门实现了 `payment`-only 的裁剪逻辑，属于预留职责一旦配置即触发的断层）。如果未来给打款专员单独授 `payment` 而不授 `view`（最小权限原则的自然配置！），立即全面触发。
- 影响：专职打款员在工作台看到应打款项和批次下载按钮，却**无法打开任何归档材料包或报销表 PDF 来核对材料**（新标签显示 403 JSON，弹窗里点新标签一样 403）；对于部分终审申请，点来源详情拿到 404「申请不存在」，误以为数据丢了。
- 建议方向：统一 `payment` 对「已终审通过且属于其可打款范围」的批次 PDF 与单笔详情/原件的读取权限：要么 `summaryReader`/`canRead` 允许 payment 读取其可打款批次/条目，要么 `finance.list` 与前端按钮明确不对 payment 暴露这些 URL/按钮并提供替代核对视图（如只读汇总明细表而非 PDF）。同时统一 `mayReadFinanceRequest` 的条目级 approved 判断（用 `itemFinalReview` 而非整单 `item.status==='approved'`）。

#### B-09 初审编辑字段不重置 `materialsChecked` 勾选（Next 相对原生的安全确认回归）
- 严重度 / 置信度：**P1（审核确认不变量被绕开） / 高**。
- 位置：Next `web/components/console/_reimbursements/queue/review-drawer.tsx:83-105`（`applyEditor` 只 `editorValues.current = values; setDraft(...)`，无 `setChecked(false)`）与 `:125-130,147`（`decide` 只看 `checked` state，提交 `materialsChecked: checked`）；原生对照 `public/app/console/pages/reimbursements.js:98-100`（`editor` 的 `onChange` 明确 `checked.control.checked = false; detail.refreshRequest?.()`）；后端 `lib/reimbursements/workflow.js:35`（只校验 `body.materialsChecked === true`，不感知勾选先后）。
- 触发条件：初审员打开 `pending` 或 `initial_returned` 申请（v3 有 `InitialEditor`），先勾选「已逐份核对原材料与申请金额」，随后在编辑器里改明细金额、类别、用途、关联活动或事由，再直接点「初审通过并送复审」。
- 影响：修改后的字段（例如把报销金额从 500 改成 800）从未伴随一次新的「已核对」勾选就携带 `materialsChecked:true` 送审；后端只校验材料规则/税号/分摊/差额说明与金额合计，不校验本次改动是否在勾选之后发生 → 前端原生层设计的「改动须重新人工确认原材料」安全约束被绕过。确认弹窗 `description` 虽显示新金额（`review-drawer.tsx:138` 用 `draft.amountCents`），但确认弹窗文案只是金额确认，不等同于重新勾选材料核对。
- 建议方向：在 `applyEditor` 中同步 `setChecked(false); setCheckedInvalid(false)`（并考虑用原生也重置逻辑一致的版本戳记录 `checkedAtVersion`），与原生语义对齐。

#### B-10 Next 无按项目材料包入口 + 后端强制检查 `packets`：缺包 v2 单据初审卡死
- 严重度 / 置信度：**P1（条件触发：无现成 packetSets 的 v2/旧版在途申请） / 高**。
- 位置：
  - Next 无入口：`web/components/console/_reimbursements/api.ts:208-244`（`reimbursementsApi` 无 `materialPackets`/`generateMaterialPackets`）；`queue/review-drawer.tsx:206-215`（抽屉主体只有 `BundleDetails` + 编辑器/`RequestInfo`，无 `reimbursementPackets` 对应物）。
  - 后端硬要求：`lib/reimbursements/workflow.js:24`（允许 `workflowVersion` 2 或 3 进入 review）、`:36`（`if (approve && !packets.list(actor, id).packets) fail(400, '请先生成并核对本版按项目合并材料，再送审或通过。')`，**没有按 workflowVersion 区分**）。
  - 材料包创建限制：`lib/reimbursements/local-item-packets.js:28-40`（`create` 要求 `workflowVersion>=2` 时 `item.status` 为 `['pending','initial_returned']`，且 `materialsChecked===true`）。
  - v2 提交不自动 prepare：`local-service.js:374-378`（`if (workflowVersion === 3) { ... await materialPackets.prepare(item) }`——v2 提交时 `workflowVersion` 是 2，不自动 prepare）。
  - 原生对照：`public/app/console/pages/reimbursements.js:101-102` 在非 activityReview 时渲染 `reimbursementPackets`（`canGenerate: may('initial') && initialStage(item)`），`public/app/console/reimbursement-packets.js:11-28` 提供「生成按项目合并材料」按钮。
- 触发条件：财务 Base 中存在 `workflowVersion===2` 且状态为 `pending` 或 `initial_returned` 的历史在途申请，其 `state.packetSets` 中尚无本 `revision+bundleId` 的材料包（例如流程切到 v2 规则后旧数据、人工导入或早期未生成记录）。操作者用 Next 页面打开初审抽屉。
- 影响：
  - 抽屉里没有任何「生成按项目合并材料」按钮，`initial-approve` 每次都撞 `workflow.js:36` 400「请先生成并核对本版按项目合并材料，再送审或通过。」；审核员按提示也无法生成，只能 `initial-return` 退回申请人——但 `resubmit` 在 `local-service.js:350` 会把重提的 `workflowVersion` 升到 3 并自动 prepare，这才间接绕开（代价是强迫申请人重传一遍材料）。
  - 即使已有 `packetSets` 的 v2 申请能过 `packets.list` 检查，Next 审核员也完全看不到按项目分组的项目合并 PDF / 订单付款 PDF 预览下载链接，只能看整份合并件核对。
- 建议方向：在 Next `ReviewDrawer` 补齐按项目材料包查看与初审生成组件（复用后端已有 `/material-packets` 接口，并在 `api.ts` 补两个方法）；或在确认 v2 全部迁移后于后端对 v2 提供明确迁移/拒绝路径，而不是留下「前端无入口、后端强制要包」的死角。

#### B-17 「退回初审」对初审人近乎隐身：默认筛选隐藏 + 计数误导 + 零邮件通知 + 无跨标签广播
- 严重度 / 置信度：**P1（退回单据积压、流程事实中断） / 高**。
- 位置：
  - 默认筛选：`web/components/console/_reimbursements/queue/model.ts:271-276`（`defaultStatusFilter` 有 `initial` 时返回 `'pending'`）与 `:236-242`（`filterByStatus` 非空非 paid 时要求 `item.status === filter` → `initial_returned !== 'pending'`）。原生 `public/app/console/pages/reimbursements.js:24-26,45-50,77` 同样默认 `'pending'`。
  - 计数口径：`queue/model.ts:266`（`initial = requests.filter(item => initialStage(item)).length`）与 `web/components/console/_reimbursements/api.ts:260-261`（`initialStage` 含 `pending` 和 `initial_returned`）；计数文案 `queueCount`（`model.ts:268`「当前 X 份申请 · 初审 Y 份 · 复审 Z 份」）在 `queue.tsx:199-201` 显示。
  - 后端零通知：`lib/reimbursements/workflow.js:18`（构造函数只接收 `onInitialApproved`、`onInitialReturned` 两个 hook，无 `onFinalReturned`）、`:59-60`（只在 `initial && approve` 或 `initial && !approve` 时调 hook）；`lib/reimbursements/local-service.js:139-140`（只挂 initial 阶段两个通知）；活动终审批量退回 `lib/reimbursements/local-summary.js:257-270` 只改 status/history，**没有任何 `notifications.enqueue`**；`lib/reimbursements/notifications.js:8`（stage 类型甚至只有 `'initial'|'final'|'applicant-return'` 三种，没有「退回初审」阶段）。注意 `notifications.js:22` `current()` 本身支持 stage `initial` 匹配 `['pending','initial_returned']` 状态，说明基础设施支持给初审发 `initial_returned` 提醒，只是退回初审时从未 enqueue。
  - 前端跨标签广播缺失：`web/components/console/_reimbursements/queue.tsx:151-155`（`saved` 只 `setReviewing(null); setPaying(null); void reload()`，无 `announceMaterialChange`）、`review-drawer.tsx:150-151`（同样无）；而 `finance/sync.ts` 与 `ledger.tsx:56,150` 都在听 `'reimbursement-created'`。
- 触发条件：终审员通过工作台行内/抽屉「退回初审」、队列「复审材料」抽屉「退回初审」或 Summary「退回本批 N 笔申请」/汇总草稿「退回初审」把申请退回。
- 影响：
  - 被退回的申请 `status='initial_returned'`，初审员下次打开 `/console/reimbursements`（或 `/console/reimbursements?view=initial`）默认筛选是「待初审」→ **列表里根本看不到这些退回单**，顶部却显示「初审 Y 份」把退回单算进初审数。初审员若不主动把下拉切到「复审退回初审」或「全部」，会以为没有待办。
  - 初审员收不到任何邮件提醒（退回申请人有 `applicant-return` 邮件、初审通过有 `final` 邮件、新提交有 `initial` 邮件，唯独退给初审人没有）；如果初审员本来开着队列标签页挂着等，退回操作又不发广播，只能等窗口重新 focus 或手动点刷新才看到列表变动——而且即使刷新了，**默认筛选仍把退回单滤掉**！
  - 叠加初审默认筛选问题，单据可能在 `initial_returned` 状态长期无人处理，而申请人收不到邮件（因为还没退给申请人）只能干等。
- 建议方向：后端在 `workflow.review` 增加 `onFinalReturned` hook 并 enqueue 初审阶段邮件（或新增 `initial-returned` 邮件阶段），活动终审 `return` 同样 enqueue；前端初审员默认筛选改为 `'all'` 或把 `pending` 视图定义为包含 `pending + initial_returned`（与「初审」计数一致），并在审核成功后调用 `announceMaterialChange('reimbursement-created')` 同步其他标签页。

#### B-18 陈旧快照与恢复入口缺失：多处重复 409、Summary 页无刷新/同步/URL 写回
- 严重度 / 置信度：**P2 / 高**。
- 位置与触发链（4 个相互独立的点，同属状态快照失同步）：
  1. **`RequestSourceDrawer` 子操作后不刷新**：`web/components/console/_reimbursements/finance/request-drawers.tsx:50-56`（`load` 依赖 `[requestId]`，`useEffect` 只 `[requestId, reload]` 变化重拉）、`:71-80`（点「退回初审」「修改申请信息」只调 `onReturn/onEdit`，不关 source drawer）；`finance.tsx:369-375`（`RequestSourceDrawer` 始终挂载）、`:380-383`（`ReturnRequestDrawer` `onSaved` 只 `setReturning(null)`，**不清 `sourceId` 也不触发 `RequestSourceDrawer` reload**）。
     - 触发：在 `RequestSourceDrawer` 点「退回初审」并确认成功 → 子抽屉关闭 → 露出来的 `RequestSourceDrawer` 里 `ready` 仍是 `region.data` 的旧对象（`status==='final_pending'`），底部仍显示「退回初审」「修改申请信息」→ 再点任意一个都拿旧 `stateVersion` 撞后端 409，且抽屉内没有手动刷新按钮。
  2. **`ReturnToInitialDrawer` 部分失败后重试按钮可点但参数旧**：`summary/return-drawer.tsx:85-97`（`entry = subject.find(...)` 取打开时旧 rows）、`:98-103`（`failed.length` 时 `setSaving(false)` 按钮恢复可点，调 `onDone`）；`summary.tsx:487-490`（`failed.length` 时 `region.reload()` 但不改 `returning` 引用）→ `subject` 因 `useEffect([rows])` 未变而不更新。重试时已成功项必 409、版本过期项仍用旧 `stateVersion` 继续 409。原生是首次尝试后永久 `submit.disabled=true`（`reimbursement-summary.js:226,230`），Next 改成了可点却未修参数。
  3. **`RecordDrawer` 审核 409 后不刷新记录**：`summary/record-drawer.tsx:45-55`（只在 `[record]` prop 变化重置 `subject`）、`:91-93`（catch 只 `setFeedback`），父级 `summary.tsx:796-799` 只有 `onReviewed`（成功回调）才 `region.reload()`。别人先审了草稿或材料变动后，用户点通过/退回得 409，抽屉里 `subject.status` 还是 `'draft'` 按钮照样亮，必须关抽屉；关掉后列表 `history` 也是旧缓存（`summary.tsx` 无轮询/focus 监听/刷新按钮），重开还是旧状态，只能按浏览器 F5（丢失未提交勾选与表单草稿）。
  4. **Summary 页缺刷新与 URL 同步**：
     - `summary.tsx:175-209`（`load` 只由 `useAsyncRegion` 初次和显式 `region.reload()` 调用）；通篇 grep 无 `useMaterialChanges`/`watchMaterialChanges`、无 `setInterval`、工具栏只有活动下拉和「编辑/新建活动资料」（`summary.tsx:563-593`），没有像其他三页的「刷新」按钮。
     - `summary.tsx:343-349`（`selectActivity` 只 `setActivityId` 不写 URL）与 `:277`（初始化/重选时 `activityId || params.get('activity')`）：带 `?activity=A` 切到 B 后，浏览器刷新又回到 A。
     - `summary.tsx:670`（`onEditRequest` 直接取 `requests.find(...)` 即 `list()` 快照）对比 `finance.tsx:351`（先 `openDetails` 拉最新 `requestDetails`），Summary 页修改信息更容易拿旧 `stateVersion` 撞 409。
  5. 深链附带问题：`summary.tsx:104,110`（`redirecting = useWorkspace && !params.has('activity')` → `router.replace('/console/reimbursements?view=activities')`）：若有人打开 `/console/reimbursements/summary?summary=<id>` 而漏了 `activity` 参数，会被重定向并**丢弃 `summary` 参数**（原生内嵌分支也忽略该参数渲染活动列表，但 Next 直接把 URL 参数清掉）。

- 影响：用户在多端/多标签协作场景反复遇到「请刷新后重试」类报错，但当前抽屉或当前页面没有安全的局部刷新按钮，只能 F5 丢失上下文；误点旧按钮产生大量无效写请求消耗 `reimbursement-action` 限流额度（B-11）。
- 建议方向：子抽屉写成功时统一触发父抽屉重新拉详情或关闭父抽屉；`ReturnToInitialDrawer` 部分失败后禁用直接重试（对齐原生）或按 `financeItems` 最新行重建参数；`RecordDrawer` 打开时按 `summaryDetails` 拉最新（先修 B-16 类型）或失败 409 时触发父 `region.reload()`；Summary 工具栏加「刷新」按钮并接 `useMaterialChanges`，`selectActivity` 用 `router.replace` 保留 `summary` 参数同步 URL。

#### B-19 旧整单打款链路的条件性错配与幂等键退化
- 严重度 / 置信度：**P2（条件触发） / 高**。
- 位置：
  - `lib/reimbursements/local-payment.js:11-15`（`paymentEligibility` 只查 `hasFinalApproval(item)` 与 `paymentStatus==='pending'`，**不排除 `workflowVersion===3`**）与 `:40`（`register` 实际拒绝 `item.workflowVersion === 3 || Object.values(item.financeItems||{}).some(row=>row.finalReview)`）。
  - `web/components/console/_reimbursements/queue/model.ts:221-222`（`mayPay` 只查 `paymentRegistration && may('payment') && item.paymentEligibility?.eligible`，未加台账 `local-ledger.js:71` 那道 `!Object.values(item.financeItems||{}).some(row=>row.finalReview)` 防线）。
  - `queue/model.ts:230-233`（`rowAction`：`mayPay` 时返回 `payment:true`，`queue.tsx:83` `action.payment ? onPay(item) : onReview(item)` 打开 legacy `PaymentDrawer`）；`queue/payment-drawer.tsx:86-95`（调 `registerPayment`）。
  - 幂等键退化：`queue/payment-drawer.tsx:94`（`idempotencyKey: crypto.randomUUID()` 写在每次 `save` 函数里）对照原生 `public/app/console/reimbursement-payment.js:17,29`（`const key = operationKey()` 在抽屉打开作用域只生成一次）。
- 触发条件：
  - 条件 A（必失败按钮显示）：某账号通过 `InitialQueue` 看到一笔 v3 申请（例如自定义权限让账号有 `initial` + `payment`，或 `financeWorkspace=false` 的旧配置环境，或 `payment`-only 在特殊配置落到 `InitialQueue`），该申请已完全活动终审通过（`item.status==='approved'`、`finalReview.summaryId` 存在、`paymentStatus==='pending'`）→ `paymentEligibility.eligible=true` 且 `mayHandle` 对纯 `payment` 为 false → 行按钮显示「登记打款」→ 打开旧抽屉点「登记为已打款」必被 `local-payment.js:40` 409「请在待打款工作区逐项登记，并先完成经费到账登记。」拒绝，且旧抽屉里没有任何跳转工作台的链接，只能关掉重来。默认生产绑定中初始权限和 payment 权限不共存，所以**默认配置下条件 A 不易触发**（如实标注），但后端把矛盾资格算成 `eligible:true` 本身是接口缺陷。
  - 条件 B（幂等键退化）：对能合法使用旧接口的 v2 历史单，用户提交后网络超时/响应丢失（服务端实际已记账），用户在抽屉里再次点「登记为已打款」：Next 换了新 `idempotencyKey`，服务端查不到旧回执 → 继续检查版本 `stateVersion` 已因第一次成功递增而返回 409「申请版本或状态已变化，请刷新后登记」（`local-payment.js:37`），原生复用同一 key 则返回 200 `duplicate:true` 正常关抽屉。
  - 条件 C：前端只校验 `paidDate` 非空（`payment-drawer.tsx:67`），允许选明天 → 后端 400「实际打款日期不能晚于今天」（`local-payment.js:28`）。
- 影响：条件触发时按钮存在但 100% 无法完成；正常 v2 打款在网络抖动重试时把幂等成功变成用户可见的 409 报错，增加误核对成本。
- 建议方向：`paymentEligibility` 与 `queue` `mayPay` 对齐 `local-payment.js:40` 排除 v3/已有逐项 `finalReview`（或在抽屉给跳转工作台指引）；把 `idempotencyKey` 提升到 `useEffect([item])` 中每次抽屉打开生成一次（与原生一致）；给 `paidDate` 加 `max={today}`。

#### B-22 校区与初审归属错配 + 活动校区下拉缺「南京」
- 严重度 / 置信度：**P2 / 高**。
- 位置：
  - 活动合法校区集合含南京：`lib/reimbursements/review-routing.js:35-38`（`['苏州','南京','仙林','鼓楼','浦口']`）；`initialAssignment` 按 `campus==='苏州' ? 'initial-suzhou' : 'initial-other'` 映射（40-44）。
  - 两处活动编辑下拉漏 `'南京'`：`web/components/console/_reimbursements/finance/activity-drawers.tsx:22`（`CAMPUSES = ['苏州','仙林','鼓楼','浦口']`）与 `:161`；`web/components/console/_reimbursements/summary/activity-drawer.tsx:18-21`（同样四个值，标签加「校区」）与 `:143`。原生 `public/app/console/reimbursement-finance-activity.js:13` 和 `public/app/console/pages/reimbursement-summary.js:253` 同样漏南京。
  - SelectMenu 对未知 value 的显示：`web/components/ui/select-menu.tsx:107-108`（`selectedIndex=-1` → `selected=undefined`）、`:269`（`selected?.label || placeholder || '请选择'`）。
  - 初审/终审修改器校区模型：`lib/reimbursements/initial-edits.js:11`（只准 `'南京'/'苏州'`）、`:16`（`patch` 用 `normalizeExpenses` 的 `activityId` 与 body `activityName` 写 `activityNameSnapshot`）、`:19`（`initialAssignment: { ...item.initialAssignment, campus: body.campus }` —— 展开旧对象保留旧 `key` 和 `name`，只覆盖 `campus`）；`web/components/console/_reimbursements/queue/initial-editor.tsx:50,149,281` 与 `finance/request-editor.tsx:63,145,267`（`campus` 非苏州一律映射 `'南京'`，选项只有 `['南京','苏州']`）。
  - 初审权限判定看 `key`：`lib/reimbursements/review-routing.js:51`（`assertInitialAssignment` 比 `actor.financeRegion` 与 `item.initialAssignment?.key`）；前端详情展示看 `campus` 和 `name`（`request-info.tsx:85-89`）。
- 触发条件与影响（分三个具体表现）：
  1. **编辑 `campus='南京'` 的活动**：Next 下拉触发器显示「请选择」（因为 options 里找不到 `'南京'`），给用户「该活动还没填校区」的错误暗示；下拉列表里根本没有南京可选，想新建一个校区为南京的手工活动做不到（只能建苏州/仙林/鼓楼/浦口，仙林/鼓楼/浦口又都归 `initial-other` 初审）。Next 的 `ActivityDrawer` 用 React state 提交（`activity-drawers.tsx:98` `value.campus.trim()`）所以没碰下拉时 `campus` 仍是 `'南京'` 不会丢；**原生**读 `f.control.value`（`reimbursement-finance-activity.js:23`），而 `<select>` 的 value 不在 option 列表中时浏览器 DOM `.value` 为 `''` → **原生直接保存把南京活动的 `campus` 清成空字符串**，之后新申请人选该活动提交报销时 `initialAssignment`（`review-routing.js:42`）抛 400「请先补齐活动举办校区，再提交报销申请。」，新人提交被阻断（且修改器里该校区的 InitialEditor 又会映射成南京显示）。
  2. **把苏州初审归属的申请在初审/终审修改里把「活动举办校区」从苏州改为南京（或选了仙林/鼓楼/浦口活动）**：前端提交 `campus:'南京'`，后端 `patch.initialAssignment` 变成 `{ key: 'initial-suzhou', name: '李婉荣', campus: '南京' }` → 详情页显示「活动举办校区：南京、初审人：李婉荣」（`request-info.tsx:87-88`），但真正的初审权限校验 `assertInitialAssignment` 比的是 `key`（仍是 `'initial-suzhou'`）→ **苏州初审员（`financeRegion='initial-suzhou'`）仍能审这条「南京」申请，南京其他初审（`initial-other`）反而 403 被拦**；反之改 `campus='苏州'` 而原 key 是 `initial-other` 也一样错配。`name` 字段也不会随新 key 更新（即便 key 改了 name 还是旧的）。
  3. **活动本身校区是仙林/鼓楼/浦口**：`initial-editor.tsx:50` 把非苏州统一显示成 `'南京'`，审核员不动校区下拉直接初审通过时，若改了其他任意字段产生 `changes`，`changes.campus` 就是 `'南京'` → 保存后 `initialAssignment.campus` 被悄悄从「仙林」改成「南京」（`key` 虽碰巧都是 `initial-other` 不变，但展示校区被篡改且审核审计记录 `before/after` 会记一笔用户并未主动做的校区变更）。
- 建议方向：活动下拉补 `{value:'南京', label:'南京校区'}`（与后端 `ACTIVITY_CAMPUSES` 对齐），值不在 options 时 `SelectMenu` 显示原值或明确「未知校区」而非「请选择」；`normalizeInitialEdits` 明确 `campus` 到底是「活动举办校区（5 值）」还是「初审路由大区域（南京/苏州）」，若是大区域应命名 `region` 并同步重算 `initialAssignment` 的 `key`/`name`（调 `initialAssignment({campus:...})`），不要用旧 `name` 拼接；提交 `changes` 时不要把未改动的派生 `campus` 强塞覆盖。

#### B-23 冻结条目编辑器的总额覆写与 fallback 漏判
- 严重度 / 置信度：**P3（后端有兜底 409，不会写坏数据，但前端允许白填后整次失败） / 高**。
- 位置：`web/components/console/_reimbursements/queue/initial-editor.tsx:138-141`（`onTotalAmount`：`rows.length===1` 时把行金额同步改成输入值，不看 `off(0)` 冻结态）、`:232-233`（`locked` 只查 `item.financeItems?.[id]?.finalReview`）；`web/components/console/_reimbursements/finance/request-editor.tsx:104-105`（`frozen` 同漏 fallback）、`:126-132`（`claimAmount` 同样覆写单行金额）；后端防线 `lib/reimbursements/finance-items.js:5-10`（`itemFinalReview` 有整单 fallback）、`:36-43`（`assertFrozenExpenses` 拒改已终审条目）、`lib/reimbursements/local-service.js:410-416`（`editRequest` 先 `normalizeInitialEdits` 再 `assertFrozenExpenses`，`initial-edits.js` 计算 patch 时 frozen 行金额已变）。
- 触发条件：部分终审后的多明细申请（整单仍 `final_pending`）中，若某条因历史数据结构只有整单 `finalReview` 而 `financeItems` 对应行无 `finalReview`（前端 `locked` 漏判为未锁），或单条申请意外带 `financeItems` finalReview 记录但状态仍 `final_pending`（如 3.2 所述 `final-return` 后若全条目已审则会被 `syncFinanceRequest` 拉回 approved，正常难出现；主要是多明细中的单行在 `financeItems` 有记录时已正确锁行输入，仅总额 `initialAmount`/`amount` 输入框未随全部冻结禁用）。
- 影响：用户改顶部「报销金额（元）」时看到本已禁用的明细金额被跟着改掉，提交后后端 `assertFrozenExpenses` 409 拒绝整次保存（连同用户对其他未冻结明细做的合法修改一起失败）。`RequestEditor` 在 `editRequest` 里只在多明细下不覆写行（`value.items.length===1` 才覆写），所以多明细不受影响，问题集中在单明细带冻结标记与 `locked` fallback 不一致。
- 建议方向：前端统一共享 `itemFinalReview` 语义判断冻结；当所有明细均冻结时禁用总额输入，或 `claimAmount` 跳过 frozen 行（并在改冻结总额时给出字段级提示而非提交后整单失败）。

#### B-24 `financePermissions` 非空但无 `consoleAccess` 的专职财务账号：路由/API 放行，导航/门户入口全隐藏
- 严重度 / 置信度：**P2（取决于初审/终审人员是否被设为 `platform_admin` 账号角色） / 高（逻辑闭环）**。
- 位置：
  - `server.js:254`（`consoleRoles = new Set(['platform_admin','super_admin'])`）、`:4347`（`consoleAccess: consoleRoles.has(session.role)`）、`:4349`（`financePermissions` 独立于 role 按绑定计算）。
  - 路由守卫：`web/components/console/gate.tsx:86`（`user?.financePermissions?.length || hasConsoleAccess()` 放行，不要求 `consoleAccess`）；后端 `production-api.js:54-57` 只要求登录 session 与 active 账号，`local-service` 权限只看 `financePermissions`。
  - 导航过滤：`public/app/console/navigation.js:10`（财务管理 `scope:'finance'`）、`:30-32`（`visibleConsoleSections` 用 `canAccess(s.scope)`）；Next `web/lib/console-access.ts:19-21`（`scope==='finance'` 时 `return hasConsoleAccess() && financePermissions.length>0`；原生 `public/app/core/api.js:141-143` 相同），被 `web/components/console/console-nav.tsx:113,212` 和 `command-palette.tsx:143` 使用。
  - 门户入口：`web/app/(portal)/reimbursements/_reimbursements/view.tsx:121-125`（`setCanReview(hasPermission('materials'))` 才渲染「打开审核管理」按钮，注释明确对齐原生 `public/app/portal/pages/reimbursements.js:419`）。
  - 邮件兜底：`lib/reimbursements/notifications.js:34-37`（收件人邮箱缺失或 `emailVerified!==true` → `waiting-configuration` 不发信，每 60s 空转）；`server.js:417`（邮件开关 `PLATFORM_REIMBURSEMENTS_MAIL_ENABLED==='true'` 才发）。
- 触发条件：姓名绑定的初审员（如李婉荣/邹孟窈对应账号）或受托终审员在平台账号表里的角色是普通 `member`（无 `consoleAccess`，权限表里 `permissions` 也可能为空即无 `materials` scope），只通过 `financePermissions` 获得审核职责。
- 影响：
  - 若邮件开启且邮箱已验证：他们能收到含 `/console/reimbursements?request=...` 链接的邮件并能正常打开页面做审核（`ConsoleGate` 放行）；但页面左侧导航、dock、命令面板**都不显示「财务管理」**；侧栏里显示的「总览」等链接若点进去因目标页 `requireConsoleSession`（要求 `consoleAccess`）又会被弹回 `/me`；想退出到能再次进入财务页的入口也找不到。
  - 若邮件未开或邮箱未验证：**没有任何自助入口**——门户「我的报销」页不显示「打开审核管理」，控制台侧栏不显示「财务管理」，他们甚至不知道要去敲 `/console/reimbursements` 这个 URL，初审待办永久积压。
- 建议方向：统一 `hasPermission('finance')` 与 `resolveFinanceConsole` 语义（既然财务职责独立于模块权限，导航 `finance` 判定应为 `Boolean(user?.financePermissions?.length)`，不一定要求 `consoleAccess`）；门户「打开审核管理」改为 `hasPermission('materials') || financePermissions.length>0`；无 `consoleAccess` 财务账号进入控制台时给一个干净的财务专用导航而非一堆点了被弹走的通用模块。

#### B-25 env `REIMBURSEMENT_*_ACCOUNT_ID` 是「确认锁」而非「覆盖绑定」：填错即清空该岗位权限
- 严重度 / 置信度：**P2（运维配置易踩坑） / 高**。
- 位置：`lib/reimbursements/config.js:5-13`（从 env `REIMBURSEMENT_INITIAL_SUZHOU_ACCOUNT_ID`、`REIMBURSEMENT_INITIAL_OTHER_ACCOUNT_ID`、`REIMBURSEMENT_FINAL_ACCOUNT_ID`、`REIMBURSEMENT_ADDITIONAL_FINAL_ACCOUNT_ID` 读值）；`server.js:400-401`（传给 `resolveFinanceReviewerBindings(accounts, reimbursementReviewerBindings())` 作为 `overrides`）；`lib/reimbursements/review-routing.js:14-15`（`id && ... && (!overrides[key] || overrides[key] === id) ? id : ''`）与 `:30-31`（额外终审同逻辑）。
- 触发条件：运维以为环境变量 `REIMBURSEMENT_FINAL_ACCOUNT_ID` 是用来指定/切换终审人的，于是在账号真实姓名不叫「顾语涵」（或重名导致匹配为空）的账号场景下填了目标账号的 `accountId`；或者实名改字/重名后解析出的 id 变了但 env 里还是旧 id。
- 影响：因为表达式要求 `overrides[key] === id`（按固定中文姓名匹配出的那个 id）才保留，env 填不同值时结果不是采用 env 的 id，而是得到 `''`——该固定岗位绑定直接失效，`productionFinancePermissions`（`production-api.js:13-15`）给对应账号返回 `[]` 或只剩其他权限 → **该职责没有任何人有权限**（连初审通过/活动终审按钮都从所有人界面消失，`readiness` 和日常页面无任何提示指出是 env 覆盖冲突）。只有留空 env 或精确填当前姓名匹配者的 accountId 才正常。
- 建议方向：在文档和 env 注释中明确这些变量是「绑定校验 pin（防误配确认值）」而非改绑覆盖，或提供独立的显式 override 机制；启动时若配置了非空 env 且未匹配上，打印醒目告警或写入 `/readiness` 结果。

### 5.3 导出、台账与汇总数据口径（B-13～B-16、B-20、B-21、B-26）

#### B-13 「导出 Excel」无并发防重与取消泄漏
- 严重度 / 置信度：**P2 / 高**。
- 位置：`web/components/console/_reimbursements/ledger/export-panel.tsx:57-64`（卸载 cleanup 只 abort `inflight.current`）、`:83-103`（`runExport` 无 `busy` state，`90-91` 每次 new `AbortController` 并直接 `inflight.current = abort` 覆盖旧引用）、`:152-154`（`<Button variant="primary" icon={DownloadIcon} onClick={() => runExport()}>` 没有 `disabled` 也没有 `loading`）。原生对照 `public/app/console/pages/reimbursement-ledger.js:22,36,40,51`（`busy` 标志与 `download.disabled = true`）。
- 触发条件：用户点击「导出 Excel」后觉得没反应（大表导出慢、按钮外观完全没变化），连续点击数次。
- 影响：并发生成多个相同的 xlsx 下载，最终浏览器连续弹出多个重复文件下载；服务端多个 `exportFile` 同时挤进 `table-service` 全局队列（`table-service.js:137`）并各自执行 `tableWorkbook` 同步 CPU 生成，还消耗宝贵的 `reimbursement-action` 120/小时配额（B-11）；组件只 abort 最后一个 controller，先发的请求在离开页面后仍继续下载到完成（`alive.current` 只阻止后续触发下载，不取消网络）。
- 建议方向：加 `exporting` state 并绑定按钮 `loading/disabled`；发起新导出前 `inflight.current?.abort()` 中止上一次未完成请求。

#### B-14 PDF「新标签打开/阅读器预览」因 `Content-Disposition: attachment` 全部变下载
- 严重度 / 置信度：**P2（体验与文案承诺不符，全站财务 PDF 预览共性） / 高**。
- 位置：
  - 服务端响应头：`lib/reimbursements/local-http.js:75`（汇总 PDF `form/packet` 均 `'Content-Disposition': 'attachment; ...'`）、`:88-89`（按项目材料包 PDF 也是 `attachment`）、`:98-99`（合并 PDF 与原件附件统一 `attachment`）。全文件没有任何 PDF 分支用 `inline`。
  - 前端明确告诉用户去浏览器阅读器看：
    - `web/components/console/_reimbursements/queue/bundle-details.tsx:104-109`（Notice 文案「PDF 原件在新标签页打开，可用浏览器自带的阅读器查看；需要留档请下载原件。」+ 按钮「在新标签打开原件」`href={file.url} target="_blank"`）与 `:521-525`（「合并 PDF 由服务端以附件形式返回，请在浏览器阅读器中打开核对。」——文案甚至自相矛盾：说以附件形式返回，又让用户在阅读器打开）；
    - `web/components/console/_reimbursements/finance/materials.tsx:136-141`（同样文案）与 `openMaterialPreview`（`:155-173` 弹窗里唯一入口也是这个新标签按钮）；
    - `web/components/console/_reimbursements/summary/form-table.tsx:177-179`（「在新标签页打开材料包 PDF」`href={record.packetUrl}`）。
- 触发条件：点击任一 PDF 原件的「在新标签打开原件」、合并 PDF「在新标签打开合并 PDF」、汇总「在新标签页打开材料包 PDF」，或在工作台「查看材料」弹窗里点「在新标签打开原件」。
- 影响：Chrome/Edge/Firefox 对 `Content-Disposition: attachment` 响应直接下载文件到本地，不在新标签内嵌阅读器打开（新标签可能一闪即关或变成空白/下载记录）。核对几十页合并 PDF 时用户每点一次就多一个下载文件，无法按提示在标签页里快速翻阅；Native 用 `pdfPreview`（pdfjs canvas）内嵌渲染所以没有这个问题，Next 声明偏离为「浏览器自带阅读器打开」却因服务端 `attachment` 未能兑现。
- 建议方向：为预览请求提供 `inline` 分支（如 URL 参数 `?disposition=inline` 或单独 `/preview` 路由，`Content-Type: application/pdf`、`Content-Disposition: inline` 且保留 `no-store` 与安全头、同样鉴权），下载按钮继续用 `attachment`；或用 `requestBlob` 取回字节生成 `type:'application/pdf'` 的 Blob URL 打开。

#### B-15 台账 `items` 导出筛选时首行金额虚高与字段口径问题
- 严重度 / 置信度：**P2（财务对账金额失真） / 高**。
- 位置：`lib/reimbursements/local-ledger.js:36-39`（`due` 定义）、`:60-67`（`project(item)` 是**整单**字段：`amount: item.amountCents/100` 63 行，`paidAmount: item.paymentRecord ? item.paymentRecord.amountCents/100 : ''` 65 行）、`:80-86`（`invoiceData`：81 行 `const page = source.startPage + check.page - 1` 用来找 `analysis` 合并页码，85 行输出字符串却写 `第 ${check.page} 页` 源内页码）、`:97-113`（`exportFile`：101-102 行 `expenses` 按 `body.filters.activityId` 和 `body.filters.status` 过滤；103 行 `rows.push({ ...base, amount: index === 0 ? base.amount : '', paidAmount: index === 0 ? base.paidAmount : '', ...})`；64 行 `initialReviewer: item.initialReview?.actor` 与 `finalReviewer` 为原始 id）；`lib/reimbursements/finance-items.js:34`（`paymentRecord` 被 `syncFinanceRequest` 写成**所有已付条目**之和与最后一次日期）。
- 触发条件：
  - 用户在台账选择某个活动筛选（`activityId`），而某笔申请里的条目曾被 `finance.move` 分到不同活动；或选择「处理状态=待打款/已打款」等状态筛选后导出「项目及发票明细」（`mode:'items'`）。
- 影响：
  - `expenses` 只剩匹配该活动/状态的条目，但第一行 `amount` 仍是整笔申请 `request.amountCents`（含其他活动/未纳入状态的条目份额），`paidAmount` 也是整笔累计打款金额。用户用 Excel 对「申请金额（元）」列求和（本以为只汇总了筛选出的活动明细）会**严重虚增**，且与「只在本申请首行列出，避免重复累计」的 caption 语义冲突（首行前提应是未被活动/状态裁剪过的整单分行）。
  - 同一列 `approvedAmount` / `payableAmount` 按条目填是正确的，导致 Excel 内「申请金额（元）」列合计与「支出金额（元）」列合计对不上。
  - 审核人两列导出的是 `accountId`（UUID 或用户名样式字符串）而不是姓名，台账接收方难以直读；`invoiceData` 混用合并页码定位与源内页码展示，多张发票拼在一个合并 PDF 不同位置时「第 N 页」标注容易误导（虽然每段前带了 `source.originalName` 文件名，但页码仍是 `check.page` 即该文件内部页码，与同一字符串里取的 `analysis` 页一致对应到正确文件，故主要是命名歧义，不算错值）。
- 建议方向：`items` 模式带 `activityId/status` 过滤时，首行 `amount` 改为所导出明细的 `expense.amountCents` 汇总（或干脆在 items 模式只输出 `expenseAmount`/`itemPaidAmount` 而置空整单 `amount/paidAmount`）；审核人列同时存姓名快照或另查账号姓名映射。

#### B-16 `summaryDetails` 客户端类型与后端包装不一致（未引爆隐患）
- 严重度 / 置信度：**P3（当前零调用方） / 高**。
- 位置：`web/components/console/_reimbursements/api.ts:217`（`summaryDetails: (id: string) => request<SummaryRecord>(\`\${ROOT}/summaries/\${encodeURIComponent(id)}\`)`）；后端 `lib/reimbursements/local-http.js:70-72`（`json(res, 200, await service.summaries.get(actor, summary[1]))`）与 `lib/reimbursements/local-summary.js:285`（导出的 `get` 返回 `{ ok: true, summary: publicSummary(get(actor, id)) }`）。
- 触发条件：当前 `web/` 内无任何调用（grep 仅命中定义处 `api.ts:217`），所以线上未发生；一旦未来按 `api.ts` 类型写 `const record = await reimbursementsApi.summaryDetails(id)`。
- 影响：运行时 `record` 实际是 `{ok:true, summary:{...}}`，TypeScript 却认为它是 `SummaryRecord`：读 `record.status` 得 `undefined`（把 approved 批次误判为「非 draft 之外的未知态」或 `RecordBody` 里 notice 文案走错分支）、读 `record.formUrl` 得 `undefined`（下载按钮 href 变 `undefined`）。若拿它修复 B-18 的「打开抽屉拉最新详情」而不同时修类型，会立刻引入新 bug。
- 建议方向：把 `api.ts:217` 改为 `request<{ summary: SummaryRecord }>` 并在调用处取 `.summary`（与 `summary.tsx:179` 的 `summaries()` 返回 `{summaries}` 包装风格保持一致）。

#### B-20 台账合计卡片「笔数」与「金额」集合不一致
- 严重度 / 置信度：**P2 / 高**。
- 位置：`lib/reimbursements/local-ledger.js:68-74`：
  - 69 行：`paid = items.filter(item => ledgerState(item) === 'paid')`、`waiting = items.filter(item => ledgerState(item) === 'approved')`；
  - 72-74 行：`waitingCount: waiting.length`，但 `waitingCents` 是对 **`items`（全部筛选行）** 的 reduce：有 `expenseItems` 时累加 `itemFinalReview(item,expense) && !itemPayment` 的条目 `due`；`paidCount: paid.length`，但 `paidCents` 也是对 **`items`** reduce `item.paymentRecord?.amountCents || 0`；
  - `lib/reimbursements/finance-items.js:26-34`：`syncFinanceRequest` 在部分打款时就会设置 `request.paymentRecord`（`recorded.length` 非零即写），且部分终审/非南大未审时 `request.status` 仍非 `approved` → `ledgerState`（`local-ledger.js:14-15`）不是 `'approved'`/`'paid'`。
  - 前端展示：`web/components/console/_reimbursements/ledger/model.ts:241-246` 与 `ledger.tsx:317-329`（渲染为 `申请 X 笔` + hint 金额、`待打款 X 笔` + hint 金额、`已登记打款 X 笔` + hint 金额）。
- 触发条件：存在部分终审（部分条目已过终审未付、其余还在 `final_pending` 或 `separate`）或部分打款（一笔申请部分条目已登记支付）的申请落在当前筛选里。
- 影响：卡片出现例如「已登记打款 0 笔」但下面金额却是「¥1,200.00」（来自部分打款申请的 `paymentRecord`）；「待打款 2 笔」但金额包含了第 3 笔整单仍标「待复审」申请里已终审条目的应付金额；表格状态列里显示「待复审」的行实际已有 `paidDate` 并计入「已登记打款」金额。财务对账按笔数核对时完全对不上。
- 建议方向：统一台账指标口径——要么全部按条目级统计（笔数标签改成「项」），要么 `waitingCents/paidCents` 只对 `waiting`/`paid` 集合累加并另设「部分结算申请」指标；行 `status` 展示在 `itemFinalReview` 部分存在时显示明确的「部分终审/部分打款」状态。

#### B-21 台账筛选与入口门控小毛病组
- 严重度 / 置信度：**P3 / 高**。
- 子项：
  1. URL 日期参数只验正则格式：`web/components/console/_reimbursements/ledger/model.ts:144`（`DATE = /^\d{4}-\d{2}-\d{2}$/`）与 `:158-159`（`from`/`to` 直接保留匹配正则的字符串）；后端 `lib/reimbursements/local-ledger.js:47` 调 `checkedDate` 用 `new Date(result).toISOString().slice(0,10) === result` 严格验日历日期（`summary-contract.js:18`）。触发：书签/手工分享 `?from=2027-02-31` → 前端保留并请求后端 → 400「开始日期须为有效的 YYYY-MM-DD 日期。」→ 台账列表 ErrorState（虽然用户可在日期输入框改日期恢复，但初次打开即报错）。建议 `filtersFromParams` 复用真日期校验或捕获后端 400 后提示筛选条件有误。
  2. 「总表与明细导出」入口对 `initial` 用户可见但导出不可用：`web/components/console/_reimbursements/queue.tsx:176-180` 只判断 `workflow?.ledger === true` 就显示该按钮；后端 `workflowInfo`（`local-service.js:435`）对 `workflowVersion>=2` 恒给 `ledger:true, exports:true`，不按个人权限裁剪；进入台账后 `ledger.tsx:99,364` 对非 final/view 隐藏 `LedgerExportPanel`，而台账标题仍叫「报销台账与明细导出」（`ledger.tsx:221`）、队列链接也叫「总表与明细导出」→ `initial` 初审员点进去发现根本没有导出功能。建议链接文案/显隐按 `may(final)||may(view)` 区分，或把「查看台账」与「导出」分开。
  3. 搜索防抖未落即丢：`ledger.tsx:136-140` 的 400ms 防抖定时器在输入后未触发前若用户刷新页面或切走，输入框字符尚未写入 `filters`/URL，刷新后搜索词消失（正常防抖取舍，属轻微交互注意）。

#### B-26 月度归档导出：规则与提示不符、静默剔除、预算必败风险与同步 zip
- 严重度 / 置信度：**P1~P2（归档材料合规与可用性） / 高**。
- 位置：
  - 前端：`web/components/console/_reimbursements/ledger/export-panel.tsx:105-123`（`runArchive`：107-109 只查 `month` 非空；113-116 调 `ledgerArchive` 传 `{ month, activityId: filters.activityId }` 与 `AbortSignal.timeout(60000)`；无 `busy` state）、`:168`（hint「按活动筛选打包该月提交、且已通过复审的申请材料。」）、`:175-177`（按钮无 `disabled`/`loading`）；`ledger.tsx:364` 挂载面板；`lib/http/errors`/`requestBlob` 失败消息经 `messageOf(error, ...)`（44、121 行）直接取 `error.message`。
  - 后端：`lib/reimbursements/local-ledger.js:20`（`ARCHIVE_MAX_BYTES = 60*MB`）、`:119-154`（`archive`：`121-122` month 与 activityId 校验；`131` `selected(actor, {activityId})` —— **只传 activityId，忽略当前页面筛选的 `status/from/to/search`**；`132` 取 `history.findLast(submit/resubmit)` 时间；`133` 过滤 `archiveMonth(submitted) === month && ['final_pending','approved'].includes(item.status)`；`135-137` `reimbursementMaterialIssues` 或 `reimbursementApprovalIssue` 非空直接 `continue`；`140-143` 有 `pageCount` 则 `archiveAttachment(actor, bundle.id)` 加合并 PDF；`144-146` 把 `bundle.files` **全部原件**加入 `原件/` 目录，不按条目筛选 `activityId`；`151` `!entries.length` 统一 404「该月份暂无符合归档条件的报销材料。」）。
  - 懒加载重跑与同步 zip：`lib/reimbursements/table-service.js:78-103`（捕获 `reimbursement_material_needed` → 拉一份材料 → `continue` 重跑整个 `target`name``，连 `selected` 过滤和已循环加过的 entries 都重来一遍，虽然 `entries` 是每次函数调用内的局部数组不会重复入 zip，但 CPU/扫描与已 `await` 步骤重做）、`lib/reimbursements/local-service.js:141-143`（`archiveAttachment` 传入的是 `attachment`）、`:218-223,228-241`（老 layout 合并件触发 `reformatMergedPdf` 起 PDF worker，且 `lastReformattedPdf` 只缓存最近 1 个 bundle，交错循环多个老 bundle 时每次都重新合并！）。
  - `zipEntries`：`lib/reimbursements/docx-writer.js:28-58`（`store:true` 不压缩，但对每个 entry 算 `crc32(raw)`，最后 `Buffer.concat([...local, directoryBytes, end])`，同步在主 event loop 跑；60MB 包内存峰值含原始 buffer + 本地数组 + concat 副本可达百 MB 以上）。
  - 预算：`lib/http/request-budget.js:65-75`（GET 默认 30s）；`lib/http/errors.js:69,141-144`（GET 的 5xx 通用文案「服务暂时不可用，请稍后重试。」）。
- 触发条件：某月份提交材料多、合并件/原件尚未在当次内存缓存（`codec.clear()` 每次请求结束清空缓存，`table-service.js:126`，所以**几乎每次都是冷缓存**）、含多份大 PDF 原件或旧版合并布局，或条目因材料/差额说明规则不完全达标。
- 影响：
  1. **内容越界与漏项**：提示承诺「已通过复审」，实际把 `final_pending`（可能连初审通过状态都不对应——例如部分条目在批次里审过或特殊状态下仍 `final_pending`）的申请也打进去；v3 已全额打款的申请因 `item.status` 仍是 `approved`（`paymentStatus` 才是 paid）也被打进名为「`YYYY-MM 待报销`」的 zip，财务拿去当作待报销材料重复送审风险；按某活动筛选时，只要申请里有任一条目属于该活动，zip 里就打入**整份申请的全部合并页和全部原件**（含属于其他活动的条目）。
  2. **静默剔除不可审计**：材料规则或发票/实付差额原因校验不通过的单据被 `continue` 悄悄略过，zip 里既没有这些材料也没有一个「未归档清单.txt」说明哪些申请被跳过及原因；用户只看到成功下载，以为该月材料已完整归档。若全部被跳过则报 404「该月份暂无符合归档条件的报销材料」，与真空月份报错文案一字不差。
  3. **大月份大概率失败**：服务端 30s 预算内要完成 journal `load`、逐个从 Box 拉几十~几百 MB 原件（每次冷缓存，每个文件 `fileLink` + 下载最多 15s 外部超时，串行 await）、老布局重排版、同步 CRC32 与 concat，30s 后 `assertRequestActive` 或 `runExternalRequest` 预算信号触发失败 → 前端拿到 503 通用「服务暂时不可用，请稍后重试。」。前端设置的 60s `AbortSignal.timeout` 根本等不到生效；就算服务端不拦而拖到 60s，AbortSignal 抛出的 `TimeoutError` DOMException 的英文 `message`（如 `"The operation timed out."`）会被 `messageOf` 原样显示在红色 Notice 里（非中文）。
  4. 重复点击与卸载泄漏：按钮不禁用无 loading，可并发跑多个 60MB 归档；归档的 signal 没存进 `inflight`，离开 `/ledger` 页面时 `inflight.current` 为 null（之前 export 的 controller 早清掉了），归档请求不会 abort，`alive.current` 只阻止最后落盘下载。
- 建议方向：归档接口明确口径（只收 `item.status==='approved'` 且学校渠道、按条目过滤附件或在 zip 内附「未归档与跳过清单.csv」说明被跳过的申请编号与原因）；在生成前用 `prefetchMaterials` 一次性并发/有界批量拉齐所有所需材料（复用 `table-service.js:22-39` 现成的预取循环思路）并放入 worker 线程做 zip 打包；将归档服务端预算与前端超时统一（例如均 120～180s 并支持进度/流式下载 `Content-Length` 分块流式写 `res` 而非一次 `Buffer.concat`）；归档纳入独立限流桶与 busy 禁用；前端识别 `TimeoutError` 给中文超时提示。

### 5.4 其余接口契约、运维与配置边界（B-27～B-29）

#### B-27 5xx 文案张冠李戴与观测覆盖缺口
- 严重度 / 置信度：**P2 / 高**。
- 位置：
  - 文案模板写死「提交/我的报销申请」：`lib/http/errors.js:105`（`reimbursement_processing_failed: '提交处理异常，结果待确认；请先核对「我的报销申请」再决定是否重试。'`）与 `lib/reimbursements/table-service.js:115-125`（`wrap` 对所有方法——**包括读方法 `list`/`finance.list`/`ledger.exportFile`**——捕获无 `code` 且非 4xx 的异常时，统一改写为 status 503 code `reimbursement_processing_failed`、message「提交处理异常，结果待确认；请先核对「我的报销申请」再决定是否重试。」）。注意 `table-service.js:124` 对 GET 也会被 `errors.js:69` 的 `readOnly` 屏蔽 `actionMessage` 而落通用只读文案，但对**管理端非 GET 操作**（如 `/review` 审核、`/finance/payments` 打款、`/finance/move` 调整、`/ledger/export` 导出）来说，这句文案在 POST 下会原样发给浏览器！
  - GET 5xx 细节全吞：`lib/http/errors.js:69`（`readOnly ? ''`）与 `:141-144`：所有 GET 的 503（如 `reimbursement_journal_conflict`「报销记录正在被其他操作更新」、`reimbursement_state_corrupt`「报销记录校验未通过…请联系财务负责人核对」、`reimbursement_query_incomplete`、`reimbursement_commit_unconfirmed` 等）一律返回「服务暂时不可用，请稍后重试。」。其中 `state_corrupt`（数据损坏需人工核对）被当成「稍后重试就好」的瞬时错误呈现，会诱导反复重试。同时 `lib/reimbursements/material-codec.js:109` 把 Box 下载的任何异常（包括预算超时 `external_request_timeout`）catch 后包成 `reimbursement_box_read_failed`，丢掉原始超时身份；POST 下该 code 的文案又是「本次提交没有写入记录」（`errors.js:83`）——在管理端打款/审核流程里因为 Box 读原件超时而报这句虽业务上确实未写业务表，但表述「提交」仍让审核员困惑。
  - 观测缺口（对照 `AGENTS.md` 要求「新增或修改接口、外部依赖、后台任务与页面加载时，使用统一观测入口」与 `docs/TELEMETRY.md`）：
    - `lib/reimbursements/table-query.js:10-20`（`query` 直接 `client.query(sql)`，`config.js:32` `createSeaTableAccess` 连接）与 `table-store.js:173,181`（`client.appendRow`）在仓库侧无 `observer.dependency` 外部依赖 span 包装，除全局 HTTP 总 span（`server.js:7525`）与队列等待 span（`lib/events/safety.js:43`）外，缺少 SeaTable 读写分项耗时/失败率观测。（附：`server.js:393` 的 `trackClient` 经 `lib/cache/write-tracker.js:43-68` 核实是写表缓存失效追踪器，与观测 span 无关；财务独立 Base 缓存独立属合理设计，不列为缺陷。）
    - 后台邮件 `server.js:7539-7544` 实读代码为 `void withRequestBudget(() => withMailBackgroundLock(() => reimbursementNotifier.deliver())).catch(error => console.warn(...))`：有预算与锁保护，但无 `observer.dependency('background', ...)` 包裹（对比 `server.js:7562` 其他后台任务用了 `observer.dependency`），失败只打 `console.warn`（截取 message 前 120 字符）。
- 触发条件与影响：管理端在打款/审核/导出发生未分类异常时，看到「提交处理异常…请核对我的报销申请」——「我的报销申请」是**申请人门户视图**（且管理端账号在门户里看不到别人的申请，只能看到自己的），根本无从核对刚操作的那笔他人打款是否成功；观测上又因缺依赖 span 与子进程错误详情，值班同学难以区分是 SeaTable 慢、Box 慢、OCR 子进程崩溃还是预算排队超时。
- 建议方向：按动作类型生成 5xx 兜底文案（审核类提示「请到财务工作台/队列核对本笔状态」，打款类提示「请到待打款与报销单记录核对本批打款记录」，导出/查询类不得用「提交」字样）；GET 的状态损坏类 code（`reimbursement_state_corrupt`、`reimbursement_journal_conflict`）给出「数据校验异常请联系财务/技术负责人核对」安全文案而非「稍后重试」；给财务 SeaTable 调用包 `observer.dependency`、给 OCR/PDF worker 包 `observer.dependency`、财务邮件 tick 包标准 `observer.dependency('background',...)`。


#### B-28 响应最小化、缓存权限窗口与配置/常量小边界组
- 严重度 / 置信度：**P3（除缓存权限窗口在特定撤销场景为 P2 外，整体低危） / 高（代码事实）**。
- 子项与精确位置：
  1. `requestSummary` 全字段展开下发给所有 `canRead` 审核员：`lib/reimbursements/local-service.js:104`（`structuredClone({ ...item, ... })`）把 request 上所有持久化字段都发给浏览器，包括历史/兼容字段 `bankAccount`（若 `item.bankAccount` 存在；当前 `/config` 下发 `bankAccount:false`（`local-http.js:27`）表示前端不采集银行卡，所以新数据一般不填该字段，但 `submit` 仍接受并保存 `body.bankAccount`（`local-service.js:288-292`），`production-api.js:41` 也会校验——接口并未拒绝带 `bankAccount` 的提交！一旦有人通过 API 带 16–19 位卡号提交，卡号会存库并随 `list`/`requestDetails` 原样下发给初审员浏览器，而前端任何界面都不展示它）；同时 `applicantStudentId`/`applicantEmail`（`table-service.js:106-108` 写入）也一并下发。台账 `local-ledger.js:33,60-67` 与导出虽刻意不含这些字段，但 `list`/`get` 响应体里仍在网络层暴露。建议 `requestSummary` 改为显式白名单投影而非 `...item` 全展开。
  2. `GET /api/reimbursements` 15s 服务端缓存不随权限撤销主动失效：`lib/reimbursements/production-api.js:50-51,80-96`（`readCache` key 为 `` `${actor.id}|${url.search}` ``，`READ_TTL_MS=15000`；只在**本进程收到财务 POST** 时 `readCache.clear()`（75 行））。若管理员在账号管理里撤销某审核员的 `financePermissions`（账号权限写入口径非 `/api/reimbursements` 路径，不会清 `readCache`），该审核员在接下来最长 15s 内请求 `GET /` 若命中缓存，会直接拿到**撤销前按旧 `canRead` 过滤生成的 `payload`**（83 行命中即 `json(res,200,hit.payload)`，不再重跑 `handler`）。影响窗口最长 15s，条件为缓存已存在且期间无人触发财务 POST。建议把 `actor.financePermissions` 与 `financeRegion` 拼进缓存 key 或命中缓存前用当前权限快速校验。
  3. `allowWrites=false` 连只读财务查询一起 503：`production-api.js:17-19`（`reimbursementFeatureEnabled` 要求 `writeEnabled` 为 true）与 `:70-72`（`!reimbursementFeatureEnabled(config)` 对**所有非 config/readiness 路由**返回 503，包含 `GET /finance`、`GET /ledger`、`GET /ledger/export`（export 本身是 POST）等纯读接口）；同时 `table-service.js:54` 只对 `write=true` 调 `store.assertWritable()`（底层 service 本支持只读）。结果：当运维只想关闭新提交/新审核写入时，所有历史台账、财务列表、汇总 PDF 下载也一并不可用（虽然 `/config` 仍 200 返回 `available:false` 提示「暂未开放提交」，点进任何数据接口却 503）。若业务本意是只关写，应把 `allowWrites` 检查留在 `write=true` 与 submit 路径。
  4. 活动 `fundAccount` 字段可被保存、被检查非空，却在表单/PDF 被固定常量覆盖：`lib/reimbursements/summary-contract.js:36` 允许传入自定义 `fundAccount`（默认才用常量），`local-summary.js:73` 还把 `fundAccount` 非空作为生成门槛；但 HTML `FormTable`（`web/components/console/_reimbursements/summary/form-table.tsx:42`）和 PDF `generateSummaryPdf`（`lib/reimbursements/summary-pdf.js:65`）都硬编码 `REIMBURSEMENT_FORM_FUND_ACCOUNT`。若 API 调用方传了其他经费卡号（两个前端抽屉都固定写死常量 `activity-drawer.tsx:97`、`finance/activity-drawers.tsx:104`），保存时不报错、审批能通过，印出来的报销表却永远是固定卡号。建议前端若只支持固定卡号则后端也只读常量，或表格/PDF 改用 `activity.fundAccount`。
  5. `local-summary.js:137` 预检页数写 `if (pageCount >= SUMMARY_LIMITS.pages ...)` 且文案「超出 300 页或 100 MB 限制」：`pageCount` 这里只是附件材料页数之和，而 worker 内 `summary-pdf.js:106` 还包含报销表封面页（`packet` 初始为 `formPdf`）按 `> SUMMARY_LIMITS.pages` 判定。由于封面至少 1 页，附件恰好 300 页时总页数必然 >300，预检 `>=300` 结果上等价于总页数超限，但报错文案「超出 300 页」与实际「附件 300 页」有表述歧义（轻微文案不精确，非逻辑放行漏洞）。
  6. `/api/reimbursements/summaries/:id` 与材料路由的 ID 正则未 decodeURIComponent：`local-http.js` 用 `url.pathname` 正则捕获 `([^/]+)`，前端 `api.ts` 用 `encodeURIComponent(id)`。当前所有单据/汇总 ID 都是 `randomUUID()`（安全字符），所以无影响；若未来 ID 含特殊字符需先 `decodeURIComponent`（有 malformed URI 风险需捕获）。
- 建议方向：按上面各子项分别做显式白名单投影、缓存 key 带权限指纹、只读/写开关解耦、`fundAccount` 口径统一（固定就后端强制固定并注释清楚）。

#### B-29 本地预览 root 不一致：Next 硬编码 `/api/reimbursements` 而预览材料服务挂 `/api/preview/reimbursements`
- 严重度 / 置信度：**P2（仅本地/预览环境，不影响当前生产默认） / 高**。
- 位置：`web/components/console/_reimbursements/api.ts:14`（`const ROOT = '/api/reimbursements'`）与 `web/components/console/_reimbursements/finance/finance-api.ts:11`（同样硬编码）；`web/components/console/gate.tsx:77`（`if (user?.localPreview === true) return resolveConsoleScope('materials');` 专门支持 `localPreview` 用户进入 Next 管理页）；对照原生 `public/app/shared/reimbursement-access.js:2-5`（`localPreview===true` 时 `root()` 返回 `/api/preview/reimbursements`）；预览宿主挂载 `scripts/preview-materials.mjs:132`（`createReimbursementLocalHandler(reimbursements)` 用默认 `root='/api/preview/reimbursements'`，见 `lib/reimbursements/local-http.js:20`）而 `scripts/preview-workflow.mjs:341` 又挂 `/api/reimbursements`（两个预览脚本 root 就不一致）。
- 触发条件：在 `preview-materials.mjs` 环境下，用 `localPreview=true` 会话访问 Next 构建/预览的 `/console/reimbursements*` 页面。
- 影响：Next 页面通过 `localPreview` 守卫后发出的所有请求都打到 `/api/reimbursements`：若该端口同时跑了生产服务则直接读写**生产真实 SeaTable/Box 财务数据**而非预览内存库（权限按真实 `account` 而非预览 `localPreview` actor 计算，`local-service` 的 `local` 演示逻辑也完全不同）；若只跑了预览服务则全部 404 显示「报销审核尚不可用」。同时 `queue.tsx`/`summary.tsx`/`ledger.tsx` 下载链接均来自后端返回的 `url`（后端按 `apiRoot` 生成），而 Next 写接口全用硬编码 `ROOT`，会出现读链接与写接口指向不同后端根的情况。
- 建议方向：Next 财务 API 客户端与原生一致按 session `localPreview` 选择 `/api/preview/reimbursements`（或通过注入 `root` 配置统一两个预览脚本挂载点），并确保预览进程绝不同时暴露生产财务凭据。

---

---

# 模块：总览、问题反馈与工作助手

## 问题明细（原始审计条目）

> 置信度说明：**高** = 代码路径完整可推导、条件确定；**中** = 代码路径确定但触发依赖外部时序/配置/故障；**低** = 边缘场景或主观体验。

### 5.1 高严重度：功能断链、按钮失效、静默丢通知/丢草稿

| 编号 | 问题（重点类别） | 位置（file:line） | 触发条件 | 影响 | 置信度 |
| --- | --- | --- | --- | --- | --- |
| B01 | **Agent 创建后首轮理解生成断链；确认需求后自动生成方案断链**（重点：agent 任务中断） | `web/components/console/_ops/agent-view.tsx:151-153`（`taskRef` 仅在 `useEffect` 同步）；`agent-view.tsx:196-227`（`applyTask` 只 `setTask` 不写 `taskRef.current`）；`agent-view.tsx:267-286`（`perform` 同步返回前不写 `taskRef`）；断链判断在 `agent-view.tsx:409-417`（`createTask`）与 `agent-view.tsx:626-633`（`confirmConversation`） | ① 点击「创建任务」成功创建 `conversation`（status `awaiting_understanding`）后执行 `const current = taskRef.current`；② 点击「确认并生成」第一次 `perform` 成功后执行 `const current = taskRef.current` | React 19 中 `useEffect` 属 passive effect，由 Scheduler 宏任务（MessageChannel/setImmediate）flush，**必然晚于 `await perform` 的微任务恢复**：此时 `taskRef.current` ①仍是 `null`/旧任务（`current.id !== created.task.id`）②仍是确认前对象（`current.status === 'awaiting_confirmation' !== 'ready'`），两个 `if` 恒成立提前 `return`。结果：从不自动进入下一步，状态停在「待生成理解」或「需求已确认」，feedback 只显示「任务已更新。」。**有手动补救入口**（对应状态分别出现「生成需求理解」/「生成完整方案」按钮，见 `agent-conversation.tsx:198-211`），但用户预期一键完成的两步自动流程被拆成需要理解状态机才能继续的手动流程 | 高（100% 代码路径） |
| B02 | **Agent「带入活动创建表单」完全落空，草稿带不进活动管理**（重点：按钮跳转错模块/无效跳转） | `web/components/console/_ops/agent-view.tsx:507-515`（`go('/console/events?agentTask=...')`）；`web/components/console/_ops/ops-bits.tsx:57-69`（`isConsoleMigrated` 为 true → `router.push`）；`web/components/console/routes.ts:30`（`/console/events` 已迁移）；消费方仅在原生 `public/app/console/pages/activity-center.js:67-83`（`context.query.get('agentTask')` + `agentActivityHandoff` + `createDrawer`）；React `web/components/console/_activity/use-activity-workspace.ts:114-134` 的 `parseWorkspaceQuery` 不含 `agentTask` | 在活动筹备任务已保存 `activityDraft` 后点击「带入活动创建表单」 | `router.push` 到 React `ActivityWorkspace`，后者**没有任何代码读取 `agentTask`**，也不调用 `/api/console/agent/tasks/:id` 做交接。页面打开后既不弹新建活动抽屉、也不预填配置、无任何 toast/提示，URL 还挂着 `?agentTask=...`；且离开 Agent 页是 SPA 跳转，未保存的 Agent 编辑器内容若 dirty 虽在前端先拦，其他未跟踪状态无保护 | 高 |
| B03 | **反馈抽屉「取消」与关闭守卫竞争：取消按钮永久失灵、保存成功抽屉也不关**（重点：无法操作/卡死） | `web/components/console/_feedback/resolution-drawer.tsx:96`（取消按钮直接 `onOpenChange(false)`，未先走 overlay 请求关闭）、`:65`（submit `busyRef` 时未禁用取消）、`:67-69`；`web/components/console/_feedback/feedback-view.tsx:228`（`onOpenChange={(open)=>!open && setResolving(null)}`）；`web/components/ui/overlay/declarative.tsx:40-70`（`open` 变 false 时调 `controller.close()`，`controllerRef.current` 只有 `closed===true` 才清 null）；`web/components/ui/overlay/store.ts:131-147`（`requestClose` guard 返回 false 时不 teardown、不调 `onClose`）；`web/components/ui/overlay/draft.ts:69-80`（busy 拒绝、`dirty` 弹 `confirmAction`） | 两种稳定触发：A. 填了解决方案（dirty）→ 点「取消」→ 弹出「放弃未保存的修改？」→ 用户点取消；B. 点「保存并发送结果」后 PATCH 仍在途中（busy 中输入框与取消按钮都可点）→ 点「取消」 | 两条路径都让 guard 返回 false：overlay 在屏幕上继续开着，但父组件 `resolving` **已经被置为 `null`**，`props.open` 已是 `false` 不再变化。此后：① 再点「取消」调 `setResolving(null)` 因 state 相同被 React bail out → `useOverlayBridge` effect 不重跑 → **「取消」按钮永久失效**；② 再点「保存并发送结果」成功后 `onSaved` 里的 `setResolving(null)` 仍是 no-op → **抽屉依旧不关闭**（用户可反复提交成功、重复写审计）；③ 用户只能依靠 Esc / 遮罩 / 右上角 X（走 `OverlayHost` 自身 `requestClose`，关闭时 `onClose` 才把内部 ref 清 null）逃脱。若失败发生在 `narrow` 切换导致 `Surface` 换组件类型，另有 `detachOverlay` 直接摘除行为 | 高 |
| B04 | **反馈重开后用相同方案再解决：邮件被幂等去重静默吞掉，却显示「已发送」**（重点：通知邮件未送达但报成功） | `lib/feedback/index.js:311-328`（`solutionHash` 进 `idempotencyKey`，判断只看 `result?.ok`）；`lib/mail/delivery-store.js:134-147`（`INSERT ... ON CONFLICT(operation_key) DO NOTHING`）；`lib/mail/delivery.js:47-51`（`entry.state==='sent'` 直接返回 `{ok:true, skipped:true}`，不发邮件）；`lib/mail/delivery.js:53-55`（`sending`/`unknown` 返回 `ok:false` 且状态无法靠重发离开） | 1) 已解决并发送过方案 X → 恢复待解决 → 再次用**完全相同文本**的方案 X 标记已解决；或 2) 首次发信失败进入 `mail_delivery_unknown`（状态 `unknown`）→ 恢复后用同文本重试发信 | 场景 1：`idempotencyKey`（含 `solutionHash`）完全一致 → 邮件层判定已发过 → 跳过发送但返回 `ok:true` → 服务端把 `解决通知状态` 写成 `'已发送'`，接口返回 `notification.ok:true`，前端弹绿色「反馈已解决」、卡片显示「解决方案已发送给反馈人」——**反馈人永远收不到第二次结果邮件**。场景 2：邮件 intent 卡在 `unknown`，同文本重试永远返回 `ok:false`「之前的发送结果尚未确认，禁止自动重发」→ 永远 `发送失败`。且 UI **没有「重发结果邮件」按钮**，恢复待解决还会清空方案原文，无任何提示告诉管理员「必须改几个字才能触发重发」 | 高（端到端代码核实） |
| B05 | **通知 / 总览 / ⌘K 深链落到错误对象或丢目标（跨模块路由参数契约断裂）**（重点：总览卡片跳错模块 / 通知跳转无效） | 跳转生成：`public/app/console/task-route.js:15-124`；入口：`overview-view.tsx:58`、`notifications-drawer.tsx:71`、`command-palette.tsx:193`；目标侧：① `web/components/console/_materials/materials.tsx:60-64`、`stock/inventory-region.tsx:64-66`、`applications/regions.tsx:172`（全文仅读 `tab/filter/health/availability/flows` 参数，**无 `application`/`inventory` 读取**；原生 `public/app/console/pages/materials.js:480-481` 有）；② `web/components/console/_activity/use-activity-workspace.ts:114-134, 397-448`（只读 `history`，不读 `mode`/`scope`/`source`；`:448` 找不到目标时静默回退第一行）；③ `web/components/console/_activity/volunteers-board.tsx:83-84, 110-126`（`hoursTarget` 只读初始 `useState`、`handled.current` 一次性）；④ `web/components/console/_outreach/dispatcher.tsx:159-172`（`campaignHandled`/`submissionHandled` 一次性） | ① 点击物资逾期/审批/低库存待办或 ⌘K 物资结果：URL 带 `?tab=applications&application=<id>` 或 `?tab=inventory&inventory=<id>`；② 点击旧版 `活动待发布`（target `kind:'source'`，id `managed:...`）→ `?source=...&mode=sources&tab=overview`，或 ⌘K 已归档活动（`mode:'trash'`）→ `?event=<id>&mode=trash`；③ 已在 `/console/volunteers` 页时从通知抽屉再点第二个时长待办；或已在 `/console/outreach` 时点第二个投稿/排期待办 | ① 只切到对应 tab，**从不定位/打开目标申请单或物资**，用户以为按钮只换了个标签；② `source` 完全被忽略：桌面自动选中并打开**第一条**活动详情（错误对象！），移动端停在列表；`mode=trash` 被忽略导致回收站活动不在非回收站 `rows` 里 → `resolveSelection:448` **静默回退选中第一条非回收站活动**（打开了完全无关的活动详情，无提示）；③ 同 pathname 下 `.wsview` 的 `key` 只是 `pathname`（`console-shell.tsx:434`）不重挂，`handled`/`submissionHandled` 已 true，第二次点击**毫无反应**（outreach 的 URL 还留下删不掉的 `?submission=`） | 高 |
| B06 | **总览活动看板行取错 `view` 导致 `时长待核对` 跳错模块 + 总览聚合丢「活动待审批/退回修改」项**（重点：总览卡片跳错模块 / 待办不一致） | 后端聚合：`server.js:3610-3628`（`NOTIFICATION_BOARDS` 与 `groups` 构造）、`server.js:3596-3608`（`scopeByView`、`TEST_ROW`）、`server.js:3651`（`items: cleanItems.slice(0,24)`）；`lib/events/workspace-notifications.js:11, 17`；前端：`overview-view.tsx:56-85`（`view: group.view` + `target: top.target`）、`overview-view.tsx:115-143, 306-322` | ① events 组 `types` 含 `时长待核对`（其 `view` 本是 `'services'`，target `kind:'hours'`），若组内首个元素是时长项，BoardTask 传 `view:'activities'`（group 固定 `view`）给 `taskRoute`；② 存在 `workspaceNotificationItems` 产生的 `'活动待审批'` 或 `'活动退回待修改'`（这两个 `type` 不在 `NOTIFICATION_BOARDS` events 白名单里）；③ 待办总数 >24 或含「测试/demo/asdf」字样标题的真实事项 | ① `taskRoute` 按 `'activities'` 分支处理 `{kind:'hours'}` → 返回裸 `/console/events`，**总览行明明写「时长待核对」却跳到活动管理首页**（原生 `overview.js:85` 同病）；② `'活动待审批'`/`'活动退回待修改'` **不进任何 `groups`**：通知抽屉列表（取 `items`）能看到它们、`stats.total`/`stats.high/medium/low` 和「待办总数」指标也计入它们，但**总览「活动待处理」指标和下方「待处理事项」看板把它们漏掉了**，甚至出现「待办总数 N 项，下方却显示『没有待处理的任务』」；③ 顶层 `items` 只给前 24 条 → 抽屉徽标 `stats.high/medium/low` 之和可大于列表条数且无截断提示，rail 角标（`todos.ts:98-105` 按 `items` 计数）最多 24 且低优先级板块可被挤成 0；`TEST_ROW` 正则误伤含「测试/demo」的正常活动名并进 `hiddenTests`，React 又把原生 `hiddenTests` 提示文案删了（`overview-view.tsx:317` 对比原生 `overview.js:58,114-116`），用户无法察觉有事项被隐藏 | 高 |
| B07 | **Agent 全局共享 100 任务硬顶 + 永久存储无自动清理 → 全员无法新建任务**（重点：agent 无法操作/中断） | `lib/agent/task-service.js:43`（`maximumTasks=100`）、`:48-51`（全局 `tasks` Map，跨所有 actor）、`:131-133`（`tasks.size >= maximumTasks` 抛 429 `agent_task_limit`「开发任务数量已达上限」）；`lib/agent/task-store.js:30-32`（`validateEntries` 对 >100 直接判存储损坏）；`task-service.js:494-507`（唯一删除入口 `remove` 要求本人 `actor`） | 所有管理账号在历史使用中累计创建且未手动删除的任务总数达到 100 个（任务不过期、无按用户配额、无管理员清理 API） | 此后**任何账号**点「创建任务」都收到 429「开发任务数量已达上限」，且 UI 把 429 当普通错误显示 `ErrorState`；用户删掉自己的任务只能释放自己名下的空位，若 100 个里很多属于已离职/其他部门管理员且本人不再上线，其他人无法代删，只能人工到服务器删状态文件（且文件超过 100 条时 `store.load()` 连启动校验都过不去） | 高 |
| B08 | **Agent 长任务超时与断连语义错位：刷新后旧请求仍在服务端跑完落盘，前端重试连环撞锁/烧配额**（重点：agent 长任务超时/中断） | 同步模型调用：`lib/agent/api.js:189, 261, 284`；`lib/agent/task-service.js:295, 372, 539`（`await model.generate` 后才 `save`）；模型独立超时：`lib/agent/compatible-model.js:139-152, 214-222`（自建 `AbortController`，不监听 `currentRequestBudget().signal` 或 `req` 断开）；超时配置：`lib/agent/model-factory.js:23`（`AGENT_MODEL_TIMEOUT_MS` 默认 60000，最大允许 120000）；HTTP 预算：`lib/http/request-budget.js:10, 65-75, 91-138`（30s 只 abort ALS signal，**不会中断**未检查该 signal 的 `operation()`，也不提前结束响应）；前端：`web/lib/api.ts:341-352`（非 GET 无超时）、`agent-view.tsx:141-146, 272-286`（unmount 只设 `disposed` 不 abort fetch）；配额：`lib/agent/call-limiter.js:62-85` | 用户在模型生成中（常见 10–60s）：刷新页面、点顶栏刷新（remount）、点侧栏离开、关闭标签，或在 504 模型超时后立刻重试 | 1) 前端离开后 HTTP 连接断开，`withHttpRequestBudget` abort 预算 signal，但 `compatible-model` 根本不听这个 signal → 模型请求继续跑；若它在模型自身超时前成功返回，`task-service` 照常 `save` 写文件并把 `version+1`（前端因 `disposed` 丢弃结果）。若模型先 60s 超时，扣掉 1 次小时配额（20 次/小时含失败）。2) 用户刷新后马上重进任务或重试：若上一次服务端生成还在跑 → 撞内存 `busy` 409 `agent_task_busy` 或 `callLimiter` 429 `agent_account_busy`（单账号并发上限 1）；若上一次刚好跑完落盘 → 用户拿着刷新前缓存的旧 `version` 提交撞 409 `agent_task_changed`（弹「任务操作未完成」ErrorState）。3) 频繁重试会在几小时内把 20 次/小时配额烧光（之后 1 小时内该账号所有生成全部 429 `agent_call_limit`，连正常新对话也不能生成） | 高 |
| B09 | **Agent 丢失原生 `registerLeaveGuard`，SPA 跳转与顶栏刷新绕过所有未保存/进行中守卫；`?task` 深链不重载**（重点：agent 数据丢失/中断） | 原生对照：`public/app/console/pages/agent.js:696`（`registerLeaveGuard(canLeaveTask)`），`public/app/core/router.js:22-38`；React 只有 `agent-view.tsx:185-193`（仅 `beforeunload`）与 `:291-305`（仅 `newConversation`/`openSaved`/`handoffToEvents` 调用 `canLeaveTask`）；绕过入口：`web/components/console/console-link.tsx:23-35`（Next `<Link>`）、`console-shell.tsx:412, 434`（顶栏刷新改 key 强 remount）、`command-palette.tsx:152`（⌘K 刷新同样走 `refreshPage`）；`?task` 只在 `agent-view.tsx:343-348` mount 读一次 | ① 在 Agent 页有未保存配置/推文/方案编辑、未提交修改意见或生成进行中，直接点左侧导航、移动端 dock、面包屑「管理端」、⌘K 任一「前往」项、或按浏览器后退/前进；② 直接点顶栏刷新按钮或 ⌘K「重新加载当前页面数据」；③ 在 `/console/agent?task=A` 上导航到 `/console/agent?task=B` | 原生路由在导航前统一 `await mayLeave()` 跑 `canLeaveTask`（busy 拦截、dirty 弹确认）；React 这些路径**全部静默丢弃未保存内容**（`beforeunload` 对 SPA 跳转和组件 remount 均不触发）。进行中任务被顶栏刷新打断本地跟踪后，页面回到空白新建态，而服务端可能继续生成并 bump `version`，用户找不到正在跑的任务进度。另外 `.wsview` key 不含 search 且 mount effect 依赖不含 search，`router.push` 或前进后退改 `?task=` 时视图仍停留旧任务（URL 与内容不一致） | 高 |
| B10 | **美编 dirty 时「打开任务」确认放弃后仍被拒绝（自相矛盾死循环）** | `agent-view.tsx:171-183`（`hasUnsavedInput` 含 `editorRef.current?.isDirty()`）；`agent-view.tsx:291-305`（`canLeaveTask`）；`agent-view.tsx:497-505`（`openSaved` 传 `allowActivityChanges/allowWritingChanges: true`，**故意/照抄漏传 `allowDesignChanges: true`**）；`agent-view.tsx:246-249`（`perform` 检查 design dirty） | 当前打开一个 `design`（美编建议）任务，编辑器里有未保存修改 → 历史列表点另一任务的「打开任务」→ 在「离开并放弃未保存的内容？」弹窗点「放弃并离开」 | 用户已明确确认放弃，但紧接着 `perform` 因 `editorMode==='design' && editorDirty && !options.allowDesignChanges` 直接 return，只显示「美编方案尚未保存，请先预览并保存」。当前任务没切走、编辑器也没重置，再点别的任务还是同样弹窗 → 确认放弃 → 再被拒。除非先去手动保存或手动「新对话」，否则**无法通过「打开任务」离开当前美编任务**（原生 `agent.js:988-995` 同样继承此缺陷） | 高 |
| B11 | **通知缓存 `todos.ts` 模块级 `cache` 永不失效且非 fresh 不写回 → 导航回来/顶栏刷新仍显示旧待办；抽屉与 rail 角标三方不同步**（重点：总览/通知数据陈旧误导） | `web/components/console/todos.ts:56-82`（`if (!fresh && cache) return cache`；非 fresh 分支从不写 `cache`、也不给 `cache` 设 TTL；只有 `fresh:true` 写 `cache`）；`web/components/console/_ops/ops-api.ts:21-23`；`web/components/ui/async-region.tsx:65-67, 94-96`（新挂载首次 `reload` 传 `fresh=false`）；`notifications-drawer.tsx:54-67`（常驻 `useAsyncRegion`，`lazy` 只在首次打开变化，无 session/外部刷新同步） | 任意一次 fresh 写入 `cache` 后（如通知抽屉点「重新统计」、总览点「刷新」、或社区/活动审批后调 `refreshTodos()`），随后：① 离开总览再导航回总览；② 点顶栏刷新按钮；③ 首次打开通知抽屉（若 `cache` 是之前 `refreshTodos` 写的） | 所有 `fresh:false` 调用**直接返回那一次旧快照，连网络请求都不发**（`cache` 没有过期时间，只有权限/sessionKey 变化 `clearTodoCache` 才清）。并且三个 UI 面互不同步：总览「刷新」只更新总览区域 + `cache`，不更新 rail 角标和已加载的抽屉列表；抽屉「重新统计」更新抽屉 + rail 角标 + `cache`，不更新总览指标；业务页 `refreshTodos()` 更新 rail 角标 + `cache`，既不更新抽屉已渲染列表也不更新总览。结果用户在同一屏幕上看到总览「待办 8」、抽屉「待办 5」、rail 角标「3」三种数字，点刷新还可能纹丝不动 | 高 |
| B12 | **反馈「解决状态写入 + 邮件状态二次写」非原子且二次写失败被吞 + 前端误把 `待发送` 当已发送；无有效邮箱永久阻断解决** | `lib/feedback/index.js:561-564`（先验邮箱否则 409 不写状态）、`:583`（第一次写）、`:594-597`（第二次写 `.catch(() => {})` 吞错）；`web/components/console/_feedback/feedback-card.tsx:24, 56-66`；`server.js:3893-3911` `resolveFeedbackReplyEmail` | ① 第二次 `updateRow`（写最终 `解决通知状态`）因 SeaTable 抖动/超时失败；② 反馈人未留有效邮箱且非已验证账号（或访客填写的邮箱后来在账号目录查不到、格式被新规则判非法） | ① 数据库行停留在 `状态='已解决'` + `解决通知状态='待发送'`：本次响应 `resolutionMailStatus` 是内存里的最终值，前端本地 patch 显示正确；但下次刷新列表后端返回 `'待发送'`，而 `feedback-card.tsx` 只认 `'发送失败'` 为失败 → **前端显示「解决方案已发送给反馈人」且无错误徽标**（若邮件实际发送抛错返回 `ok:false` 但第二次写又失败，DB 残留 `'待发送'`，同样误报）。② 邮箱无效时接口直接 409 `feedback_reply_email_unavailable` 拒绝保存解决状态——业务上即使问题已修好，管理员**永远无法**把该条标为已解决（除非反馈人联系管理员改表里的 `反馈人邮箱`），抽屉只在保存失败后弹一个错误提示，卡片列表页事先没有任何「缺有效邮箱，需先处理联系方式」提示 | 高（①触发需写失败，代码路径确定；②触发条件明确） |

### 5.2 高/中严重度：权限误判、清数据、Chrome 状态卡死与快捷键冲突

| 编号 | 问题（重点类别） | 位置（file:line） | 触发条件 | 影响 | 置信度 |
| --- | --- | --- | --- | --- | --- |
| B13 | **Gate 把瞬时刷新失败当未登录重定向；`leaving` 状态无恢复；`next` 深链丢失**（重点：gate 误判/卡死） | `web/components/console/gate.tsx:43-54`（`refreshSession().catch(()=>null)`）、`:56-64`、`:123-131`（`leaving` 后无失败兜底 UI，只有 `run().catch` 里 `leaveTo`）；`web/lib/api.ts:289-338`（GET 12s 硬超时）、`api.ts:462-470`；`web/components/auth/signed-in-gate.tsx:34-45, 100-105` | 有效登录 cookie 的用户首次打开某 console 页（或 session 变化触发重跑守卫且当前 `authenticated` 恰好已被某 401 清掉），而 `/api/auth/session` 遇到网络瞬断、502/504 重试后仍失败或 12s 读超时（408） | `refreshSession` reject 被 `.catch(()=>null)` 吞成 `null` → 守卫判定 `loginTarget()` → `router.replace('/console/login?next=...')`，把实际已登录的人踢去登录页，而非显示「网络异常，点击重试」。到登录页后 `SignedInGate` 若重试成功拿到 session，`go('/console/overview')` **硬编码丢 `?next=`**，用户回不到原本要去的页面。若 `router.replace` 因极端原因未完成，`status='leaving'` 只会一直显示骨架屏（`ConsoleGate` 对 `'leaving'` 也渲染骨架，`gate.tsx:147`） | 中（故障触发条件外部，逻辑路径确定） |
| B14 | **Chrome 连接状态永久定格：真断网仍绿「已连接」，一次抖动失败则永远红「检查失败」直到手动重试**（重点：chrome 断连状态卡死） | `web/components/console/console-shell.tsx:121, 142-164`（`loadChromeData` 受 `chromeLoaded` 单次门控；`.then` 设「已连接」后无任何订阅/轮询）；`:170-190`（只在 `sessionKey` 变化或手动 retry 时重跑）；`console-nav.tsx:253-273` | ① 页面加载成功后，用户断网、VPN 断开或服务端宕机，持续操作遇到大量 `网络连接中断` toast；② 页面首次加载时 `/api/health?summary=true` 恰好超时/503 失败，随后网络恢复 | ① 左下角连接指示**永远停在绿色「已连接」**，无任何机制因后续 API 连续网络失败而改为断连/降级（原生 `shell.js:684-698` 同样只在 `chromeLoaded` false 时读一次，属继承设计缺陷）；② 失败后 `health` 停在 `{label:'数据连接检查失败', tone:'error', retry:true}`，即使网络早已恢复也**不会自动复检**，必须用户自己去左下角找「重试数据连接」点击才变绿；若抽屉/窄屏把 rail 折叠隐藏，重试入口还不好找 | 高（行为确定；原生同样一次性，非 React 独有回归） |
| B15 | **全局快捷键抢输入框焦点、吞系统组合键、Esc 连带关掉背后 Inspector**（重点：chrome 全局误操作） | `web/components/console/console-shell.tsx:256-291`（`window` bubble 监听：`mod+i`/`mod+b` 不查 `isEditable`、不查 `altKey/shiftKey`；Escape 不查 `event.defaultPrevented` 与 `paletteOpen`/`notificationsOpen`）；`web/components/console/command-palette.tsx:113-128`（不查 `event.isComposing`、不查其他模态）；对照原生 `public/app/core/keys.js:43-51, 62-66`（原生 `allowInInput:false` 跳过输入目标、精确 signature 匹配、capture 只派发给最后一个绑定）；Radix `web/node_modules/@radix-ui/react-dismissable-layer/dist/index.js:129-139`（document capture 处理 Escape 只 `preventDefault()`，不 `stopPropagation`） | ① 在 Agent 需求/正文 textarea、反馈解决方案输入框或任意搜索框聚焦时按 `⌘B`/`Ctrl+B`（加粗/书签栏）、`⌘I`/`Ctrl+I`（斜体/书签）；② 按 `Ctrl+Shift+I`（开发者工具）；③ 右侧 Inspector 打开（宽屏）时，再打开通知抽屉/命令面板/反馈抽屉并按 Esc 关闭它们；④ 确认弹窗 Modal 打开时按 `/` 或 ⌘K | ① 打字时导航栏突然折叠/展开、通知抽屉突然弹出并抢走输入焦点，且 `preventDefault` 吞掉原输入快捷键；② 浏览器 DevTools 快捷键被 `preventDefault` 拦截并同时弹通知抽屉；③ Radix 在 document capture 已关闭目标 Dialog 并 `preventDefault`，事件继续 bubble 到 `window` 时 `console-shell` 的 `onKey` 照样执行 → **背后的右侧 Inspector 也被一并关闭**（还调用 `inspector.onClose?.()`，可能重置页面侧栏草稿状态）或移动端导航被关；④ 命令面板用独立 Radix Root 而非 `OverlayHost`，与 `confirmAction` 模态叠层时 Esc/z-index/焦点恢复顺序不可预期 | 高 |
| B16 | **权限变动后 403 清空已展示数据；权限快照非响应式导致「旧面板 → 403 清空 → 死重试」**（重点：无权限 403 后清空） | `web/components/ui/async-region.tsx:75-85`（`mustClear = !loadedRef.current \|\| status===401 \|\| status===403`，403 连已有数据一起清）；`overview-view.tsx:279-286`（`hasPermission` 非响应式直读 module state）；`gate.tsx:119-122`（重跑 verdict 仍 true 时 `setStatus('allowed')` 同值 bail out）；`web/lib/api.ts:228-231`（任意 401 `setSession(null)`）；`ops-bits.tsx:97-100`（`OpsRegion` 对 401/403 只给「重新加载」重试按钮，不给跳权限申请/返回入口） | 管理员 A 原本有 `events`/`materials`/`settings` 权限，总览已显示对应面板；随后超级管理员在服务端收回了其权限，但当前浏览器 session 对象尚未刷新（或刚通过一次其他请求刷新）；此时 A 在总览点「刷新」或某区域 `reload`；或某接口误返 401 | 服务端 403 返回后，对应区域已渲染的数据被立即清空，只留红色 `ErrorState` 和一个永远会再 403 的「重新加载」按钮；总览页的 `canEvents/canMaterials/canSettings` 不订阅 `onSessionChange`，即使前端 session 里 permissions 已更新，`ConsoleGate` 因 verdict 仍为 true 且 `status` 已是 `'allowed'` 而不重渲染，旧权限卡片仍挂在页面上反复 403。若任一接口返 401，则全局 `setSession(null)` 直接让所有 `(console)` 页面 Gate 重跑并整页跳登录（反馈页未提交的解决方案抽屉草稿直接丢失） | 高（代码机制确定；触发依赖权限变更/401） |
| B17 | `/api/volunteer/workflow/overview-activity` 前后端权限口径不一致 + 全局统计越权可见（汇总口径泄漏） | `lib/events/workflow-api.js:119`（有 `getEventAuthority` 时用 `requirePortalSession` 而非 `requireConsoleAccess(...,'events')`）、`:173`（只卡 `authority.canEnter`）、`:231`（`overview-activity` 豁免 `assertGlobal`）、`:392`；`lib/events/organization-authority.js:52`（`canEnter` 只要负责任一活动/中心即为 true）；`lib/events/workflow.js:1447-1465`（`overview()` 不按 `authority.events` 过滤） | `organizationEvents` 开启时，一个只负责某 1 个志愿活动（无 `events` 模块权限、`hasPermission('events')===false`）的账号直接请求 `/api/volunteer/workflow/overview-activity` | 返回 200 和**全平台所有活动**的活动数、报名总数、近 14 天报名、签到数、待核时长等全局汇总（聚合数字，不含个人名单 PII）；而 React 总览页用 `hasPermission('events')` 隐藏该卡片。当 `organizationEvents` 关闭时同接口又改成要求 `events` scope——同一接口在不同部署开关下权限语义不同，前端若仅凭 `hasPermission('events')` 判断可用性，在开启模式下会对有权限的部分负责人误隐藏或误解 | 高（代码路径明确；影响为全局汇总计数泄露，不含明细行） |

### 5.3 中低严重度：体验陷阱、文案失真、存储与维护隐患

| 编号 | 问题 | 位置（file:line） | 触发条件 | 影响 | 置信度 |
| --- | --- | --- | --- | --- | --- |
| B18 | 打开解决方案抽屉瞬间，背景卡片就谎报「已解决 / 解决方案已发送给反馈人」 | `feedback-view.tsx:202`（`resolving?.id===item.id` 时 `checked` 强制 true）；`feedback-card.tsx:25, 30-31, 56-66`（用 `checked` 而非 `item.resolved` 渲染状态徽标、方案区与邮件文案） | 在未解决卡片上点「标记已解决」打开抽屉（未点保存） | 背景列表中该卡片立刻变绿「已解决」徽标、出现「未填写解决方案」区块、底部写「解决方案已发送给反馈人」。虽然关抽屉（正常路径）会恢复，但在抽屉打开期间屏幕后方展示的是虚假的已解决/已发信状态，截图或旁人查看极易误判 | 高 |
| B19 | Agent 同版本重载无法兑现「放弃未保存修改」承诺；保存草稿期间用户继续敲字被静默丢弃 | `agent-view.tsx:196-205`（按 `${task.id}:${task.version}` 作 Fragment key）、`:685-695`（ErrorState 重试走 `perform(()=>get)`）、`:250-265`（`perform` 弹放弃确认后只 `get`）；`agent-conversation.tsx:88-101`（草稿初始值只在 mount 读）；`resolution-drawer.tsx:49-51, 65-80, 111-127` | ① 对话确认卡编辑了字段（dirty）→ 点「确认并生成」接口失败 → 顶部 ErrorState 点「重新加载」→ 确认「放弃并继续」；② 反馈解决抽屉点保存后、请求未返回时继续在 textarea 里打字 | ① `agentApi.get` 因之前写失败返回的仍是**同一个 `version`** → `<Fragment key>` 不变 → `AgentConversationView` 不重挂，被承诺「已放弃」的本地修改原封不动留在 state 里，`isDirty()` 仍为 true，后续每次底部「发送」又弹「需求卡有未确认的字段修改」，形成恼人的提示循环；② `markSaved()` 在 PATCH 完成后读取的是**最新 `draftRef.current`**（含提交后新敲的字），随即关窗，但邮件里发的却是提交那一刻的旧 `text`，后敲的字永远丢失 | 高 |
| B20 | 反馈 PATCH 并发无版本锁、无去重提示，可重复刷写与刷审计；`id` 双轨制易混 | `lib/feedback/index.js:214`（管理端 `id = row._id`）vs `:399`（成员端 `id = row['反馈ID']`）；`lib/feedback/index.js:543-630`（管理端 PATCH 无 `expectedVersion`）；`feedback-card.tsx` / `resolution-drawer.tsx:55-81` | 两个管理员同时打开同一条反馈并填写不同方案先后保存；或用户在抽屉卡死状态（见 B03）反复点「保存并发送结果」 | 后写覆盖先写的 `解决方案`/`解决人`，邮件文案也以最后一次为准，但第一位管理员的邮件可能已先发出（同一反馈人先后收到两个不同解决方案邮件），无任何「该反馈刚被他人更新」提示；审计里每条记 `feedback.resolve`，target 是 SeaTable `_id` 而 `metadata.feedbackId` 是 `FDB-...`，排障检索时两套 id 容易查错 | 高 |
| B21 | 反馈大表全量串行分页 + 前端 12s 读预算 → 数据量大时列表/重开前加载超时；`truncated` 边界虚报 | `lib/feedback/index.js:94-95`（`PAGE_SIZE=500, MAX_ROWS=20_000`）、`:200-204`（串行 `for` 循环最多 40 次 `base.listRows`）、`:205-229`（每行 `await contactNameFor(row)` 串行 await）、`:232`；前端 `web/lib/api.ts:277-293`（12s 超时） | 反馈表累计行数接近 2 万（例如 1.5 万–2 万行）或 SeaTable 列表接口变慢 | 单次 GET 要串行发几十次 SeaTable 分页请求（且 `listRows` 直接走 base 而非 `displayRead` 展示缓存，每次都回源），总耗时很容易超过浏览器 12s → 总览/反馈页「问题反馈暂时无法加载：数据加载超时，请重试」，而服务端请求被浏览器 abort 后仍可能继续把分页读完；另外 `truncated` 用 `rows.length >= MAX_ROWS` 判断，恰好 20,000 行时会误报「列表已达到读取上限」（虽然此处确实有上限语义，但无法区分恰好满载与溢出） | 中（依赖表规模与上游延迟） |
| B22 | Agent 会话消息达 100 条上限时报错被吞成 502「模型格式不符合要求」，且已扣配额、模型已跑完 | `public/app/shared/agent-conversation.js:28-37`（`appendMessage` 上限 100）；`agent-conversation.js:170-184`（一次追加 user + assistant 两条）；`lib/agent/task-service.js:295`（先跑完模型）与 `:301-328`（裸 `catch` 把校验/长度错误统一包成 `AgentModelError(502,'agent_conversation_output_invalid','模型对话结果格式不符合要求，已有内容仍保留')`） | 对话修改轮次累积到 `messages.length` 为 99 或 100 时，用户点「发送」提交修改意见 | 服务端先调模型生成完结果（消耗 1 次小时配额、耗时几十秒），随后 `appendMessage` 第二条时触发 100 条上限抛 `Error('当前对话已达到长度上限，请另开任务')`，被 `task-service` 的裸 catch 捕获并改写成 502 `agent_conversation_output_invalid`。用户看到的提示是模型格式问题，完全不知道为什么失败，且 `task` 内容没保存（方案结果丢失） | 高 |
| B23 | `server.js` 中 `/api/notifications/overview` 与 `/api/community/overview` 各有两份重复 handler，后一份是永远不执行的死代码且返回结构不同 | 生效份：`server.js:6825-6831`、`server.js:6833-6838`；被遮蔽死代码：`server.js:7232-7238`、`server.js:7241` 起（两份都位于同一 `dispatchApi` 顺序分支中，前一份 `return json(...)` 已直接退出） | 后续维护者搜 `/api/notifications/overview` 或 `/api/community/overview` 改到了后面那一行 | 修改完全不生效，排查浪费时间；尤其两份 `/api/community/overview` 的 `stats`/`current` 结构来源不同（前面读旧 consents，后面读 enrollment rows），容易误判线上行为以哪份为准 | 高 |
| B24 | 导航预热不查 scope 造成大量无谓 403/重表读；Agent 与反馈 hover 预热放大上游压力 | `web/components/console/routes.ts:69-78`；`web/components/console/console-link.tsx:46-52`（只查 `authenticated`）；`web/components/console/console-nav.tsx:74-80`（180ms dwell） | ① 没有 `events` 或 `materials` scope 的管理员鼠标划过侧栏「总览」；② 鼠标在侧栏「问题反馈」或「宣传管理」上停留超过 180ms（或键盘 Tab 聚焦经过） | ① 预热发出 `/api/events/overview`（总览页根本不用的接口）与 `/api/materials/overview`，无权限者稳定收到 403（虽前端 catch 静默，但污染服务端错误日志/监控告警/观测失败率）；② 聚焦反馈导航即触发整张反馈表 20,000 行上限分页读（同时服务端 GET 还有 `canViewActivity` 权限计算），`warmConsoleRoute` 的 `warmed` Set 只保证每标签页生命周期内预热一次，但在切换账号（`resetConsoleWarm` 清空）后会再来一遍 | 高 |
| B25 | 账号菜单：头像上传无大小/类型预检、无 loading 可双击重复上传；退出失败 toast 与 session 状态自相矛盾；「快捷键一览」名不副实 | `account-menu.tsx:67-73`（仅 DOM `accept`）、`:75-99`（`save` 无 busy state）、`:123-125`（按钮不 disabled）、`:161-178`（logout catch）、`:186`（快捷键一览→`onOpenPalette`）；`web/lib/auth.ts:46-51`（`logout` finally `setSession(null)`）；`server.js:4441-4450`（logout 503 路径） | ① 选一张 10MB 图片或双击「保存头像」；② 断网或 `revokedSessions.revoke` 存储异常返回 503 时点「退出登录」并确认 | ① 10MB 直接发 multipart 上传后才被后端拒；双击发两次上传和两条审计，后到的响应覆盖先到的（两个文件都可能写存储）；② 503 时服务端 cookie 与 session 仍然有效，但前端 `finally` 已 `setSession(null)` → toast 报「退出失败」，接着 `ConsoleGate` 监听到 session 变化去 `refreshSession()` 又拿到有效 session → 页面继续留在原管理页（未退出，符合 503 事实但中间 UI 闪跳）；若是断网，Gate 又会把用户跳去 `/console/login` 显示登录框，等网络恢复 `SignedInGate` 再把用户弹回已登录页面——用户会困惑「为什么退出了又自动登录回去」。「快捷键一览」实际打开搜索命令面板，面板里也不列出 ⌘I、⌘B、⌘⇧D 等快捷键 | 高（逻辑确定，影响中等偏低） |
| B26 | `ConsoleShell` 会话变更清理遗漏通知抽屉 `open` 与 `region.data` | `console-shell.tsx:172-188`（sessionKey 变化时清了 `todos`、`paletteOpen`、`inspector`，但**没有** `setNotificationsOpen(false)`）；`notifications-drawer.tsx:54, 82`（`region.data` 不随外部 session 清理重置） | 同一 SPA 会话内 session 的权限/username 发生变化（例如未走整页加载的会话替换）且通知抽屉正处于打开状态 | 抽屉保持打开并继续展示旧 session 拉取的 `region.data` 待办条目（标题/detail 可能含旧账号业务信息），点击其中「处理」会拿旧链接在新权限下跳转（轻则被 scope gate 弹回，重则跳到不相干模块） | 中（正常退出走 `leaveTo` 整页加载可规避，故仅特殊会话替换路径触发） |
| B27 | 连接健康/权限 Guard 的浏览器缓存与 display 缓存叠加：`?fresh` 参数判定只看 key 存在 | `server.js:6830`（`url.searchParams.has('fresh')` 而非 `=== '1'`） | 外部链接或手工拼 `?fresh=0`、`?fresh=false` 访问 `/api/notifications/overview` | 本意为 false 的参数也会强制绕过 15s 缓存直读 7 个 SeaTable 数据源，可能被脚本误用打爆上游（仍受 30s 请求预算与冷读单飞约束） | 高（代码明确，风险较低） |
| B28 | `useMediaQuery` 与宽度断点切换时 `ResolutionDrawer` / `Inspector` 短暂换组件树 | `web/components/console/use-media.ts:11-18`；`resolution-drawer.tsx:26, 83-86`；`declarative.tsx:84-91`（`detachOverlay` 绕过 `onClose`） | 窗口宽度跨越 720px（`ResolutionDrawer` 在 `Sheet` 与 `Drawer` 间切换）或跨 SSR 水合首帧 | `Surface` 组件类型切换导致旧 declarative overlay 卸载并 `detachOverlay`（明确绕过 `onClose`），新 `Sheet`/`Drawer` 重新 `mountOverlay` 挂载：视觉闪动、焦点跳变；`ResolutionDrawer` 本地 `solution` state 保留，但新 `useDrawerDraft` 在下一帧把当前文本重设为基线（此前未保存的 dirty 状态相对「已保存」概念被抹平，关闭不再弹放弃确认） | 中 |

### 5.4 审计中核对过「没有问题 / 与原生一致」的点（避免误报）

- **⌘K 监听是否缺失**：`⌘K` 不在 `console-shell.tsx` 的快捷键块里，而是在 `command-palette.tsx:113-128` 自行注册 `window` 监听，功能存在；`/` 也正确排除了输入框。顶栏搜索按钮、⌘K、`/` 三条路径都能打开。
- **Gate 是否对 `onSessionChange` 死循环**：`setSession` 虽每次都通知监听者，但 `ensureSession` 在已 `authenticated` 时不再调 `refreshSession`；未登录时并发 `run()` 会复用同一个 `sessionResolution`（`.finally` 在 `await` 恢复前清引用），到登录页后 `ConsoleGate` 随路由组卸载，未形成无限请求循环。
- **权限守卫一致性（React vs 原生）**：抽查全部 `(console)/console/*/page.tsx` 的 `guard`，与原生 `main.js` 的 guard 一一对应（`/console/calendar`、`/console/events` 都是 `session`，`volunteers` 是 `events` scope，`reimbursements` 是 `finance`）。`/console/reimbursements` 在 rail/⌘K 的可见性（`hasPermission('finance')` 要求有 `financePermissions`）比 `resolveFinanceConsole` 实际准入条件（有 `financePermissions` 或有 `consoleAccess`）更严——这是**原生 `core/api.js` 与 `main.js` 就有的差异**，继承未改。
- **反馈列表「刷新」是否走缓存**：`readFeedback` 直接 `request('/api/console/feedback')`，该路径不在 `web/lib/public-reads.ts` 的 3 个 TTL 白名单内，`publicReads.get` 会直接 `load()`，所以每次点「刷新」都会真实发网络请求（问题只在于通知 `todos.ts` 自己维护的 `cache`，不在反馈列表）。
- **CSRF 重试对 `FormData` 是否可重复**：头像 `FormData` 在 fetch 间可复用，CSRF 重试不会把 body 流耗尽。

---

# 模块：管理员中心、权限设置与操作日志

## 问题明细（原始审计条目）

### 5.1 风险清单（按对「无法操作与业务中断」的影响排序）

> 置信度说明：`高（代码直证）` 表示由代码路径直接推出、给定触发条件必现或逻辑必然；`中高` 表示代码机制确定，但是否触发依赖并发时序、外部配置或运维输入。所有行号均已实核。

| 编号 | 级别 / 问题摘要 | 证据位置（文件:行） | 触发条件 | 影响 | 置信度 |
| --- | --- | --- | --- | --- | --- |
| BUG-01 | **高：Next 管理员中心「权限配置」行被误标待迁移并禁用，尽管 Next 已有可用抽屉** | `web/components/console/_ops/admin-center.tsx:10-14,72-77,120-124,281`；对比已有实现 `web/components/console/_activity/workspace.tsx:561-572`、`web/components/console/_activity/use-activity-workspace.ts:856` | 线上 `/console/admin` 由 Next 提供服务，超管点击「活动权限与负责人配置」 | 按钮 `disabled`，完全无法操作；评论还误导维护者以为整个工作区角色功能未迁移。规避：去 `/console/events` 页头点「权限配置」（该按钮在 `canManageActivities===false` 时也被禁用，`roleSettingsEnabled` 在 `web/components/console/_activity/use-activity-workspace.ts:856`） | 高（代码直证） |
| BUG-02 | **高：Next 下多类超管工具全站无替代入口，原生切 Next 后即失联** | `web/components/console/_ops/admin-center.tsx:267-285`（邮件模板两行、历史审核人、重复人员、时长同步、长期登记、常态值班）；原生 `public/app/console/pages/admin.js:111-140` | 服务器 nginx map 将 `/console/admin` 指向 Next（或 Next 管理员中心内查找工具） | **邮件模板/参与说明、默认审核人配置、启用长期登记、常态值班、重复人员检测、全局时长同步**在 Next 里没有任何可点击入口；若线上只切了 `/console/admin` 到 Next，原生 `public/app/console/pages/admin.js` 的弹窗也无法再通过该路由访问。代码已有邮件弹窗、活动权限抽屉、排班抽屉等资产却未接线 | 高（代码直证；线上是否发生取决于服务器 nginx map） |
| BUG-03 | **高：全局时长同步在 Next 的间接入口也断线（`openPosting` 从不传入）** | `web/components/console/_activity/final-hours-detail.tsx:67,109,734-738`；全 `web/` grep 无父组件传 `openPosting`；`web/components/console/_ops/admin-center.tsx:284` | 活动终审进度存在失败项，想在 Next 打开全局 `hours-sync` 面板 | 原生 `public/app/console/pages/activity-workspace-page.js:428` 会传 `openPosting` 打开 `openHoursSync()`，Next 父组件不传导致 `failedProgress.some(...) && openPosting` 恒 false，按钮永不渲染；全局 `hours-sync` API 在 `web/` 无任何调用方 | 高（代码直证） |
| BUG-04 | **高：`npm run accounts:apply` 等 `*:apply` 命令与 dry-run 完全相同，假执行** | `package.json:29-30`（另见 `package.json:31-32` notices、`package.json:35-36` events、`package.json:37-38` state）；`scripts/apply-account-schema.mjs:29-35,70` | 运维按文档习惯执行 `npm run accounts:apply` 期待建表播种 | 命令不带 `--apply` 和确认短语，脚本只打印 `mode:'preview', writes:false` 后退出 0；操作者误以为初始化已完成，随后登录提示「平台账号表缺失/为空」或身份表未建 | 高（代码直证） |
| BUG-05 | **高：`scripts/apply-account-schema.mjs` 连错 Base（用业务 token 而非身份 token）+ 播种权限/邮箱默认值隐患** | `scripts/apply-account-schema.mjs:24-28`（`SEATABLE_API_TOKEN`）与 `scripts/apply-account-schema.mjs:106-118`（播种不写 `权限范围`、硬写 `邮箱已验证:'已验证'`）；对比 `server.js:433,770-779`（`SEATABLE_IDENTITY_API_TOKEN` 独立身份 Base） | 在已拆分私有身份 Base 的生产/新环境补上参数运行该脚本 | 表建到主业务 Base（而服务端 `loadAccounts` 读 `getIdentityBase()`），甚至因目标库部分表已存在直接拒绝；即便播种成功，`platform_admin` 权限空白按现行默认归一为 `[]` 无模块权限，且邮箱未经验证就被标成已验证 | 高（代码直证） |
| BUG-06 | **高：协调维护脚本全程持有全局写锁 + 独占身份锁，长脚本引起全站登录/会话与写请求超时中断** | `lib/maintenance/script-runner.js:70-81`；`server.js:332-334,356-358,5747`（所有 `/api/auth/*` 含 GET session）；`lib/materials/write-coordinator.js:15,71-78`（默认 `waitMs` 30 秒，超时抛 503 `write_lock_timeout`）；定时器 `ops/systemd/njuredcross-njutable-hygiene.service:10` | 任何协调脚本（角色/权限迁移、NJUTable 清理等）持锁执行超过 30 秒（或超过 HTTP request budget） | 所有业务写请求与**所有 `/api/auth/*` 请求**（包括已登录页面的 `/api/auth/session` 刷新、登录、改密）在锁上排队，30 秒后批量 503 `write_lock_timeout` 或请求预算超时；积压超 64 个等待者立即 503 `write_lock_busy`。NJUTable 每日 03:20 定时任务也走该双锁全程 | 高（锁互斥与超时逻辑代码直证；实际中断时长取决于上游 SeaTable 速度） |
| BUG-07 | **高：权限配置 409 冲突后「重试」必然再次 409（死循环）** | Next `web/components/console/_activity/role-settings-drawer.tsx:142`（`version=data?.version`）、`web/components/console/_activity/role-settings-drawer.tsx:275-296`（catch 不刷新 `version`）；原生 `public/app/console/pages/activity-role-settings.js:139-141` | 两人同时打开角色配置，A 先保存使版本 +1，B 再保存收到 409 | B 的界面提示「请核对配置后重试」，保存按钮保持可点且草稿未丢，但每次点击都提交旧的 `version`，永远 409；必须取消并在草稿守卫确认放弃全部未保存修改后重开抽屉才能拿到新版本（手动「刷新」列表在抽屉内也没有按钮） | 高（代码直证） |
| BUG-08 | **高：已绑定活动角色的账号一旦缺 `events` scope，会卡死整批角色保存，且错误指引指向不存在的「账号管理」** | `lib/events/workspace-role-policy.js:17-19`（`validateAccounts` 拒绝缺 events 条目）；`web/components/console/_activity/role-settings-drawer.tsx:217-220`（提示「请先在账号管理中补上该权限」）；原生 `public/app/console/pages/activity-role-settings.js:51-55`；候选保留逻辑 `lib/events/workspace-role-store.js:9-14` | 某负责人原先有活动角色，后来 `权限范围` 迁移/手改去掉了 `events`（或外部迁移漏填） | 抽屉顶部显示「有 N 位负责人缺少活动管理模块权限，保存会被拒绝」。此时超管哪怕只想修改**另一个无关负责人**的类别，后端 `compileWorkspaceRoleAssignments` 遍历全部 `body.assignments` 都会在缺 `events` 的那一行抛 400，导致**整批保存全失败**。唯一 UI 解法是先把该负责人整条「移除该负责人」再保存（丢失其角色草稿）或去服务器改表。提示的「账号管理」页面在 Next 和原生都不存在 | 高（代码直证） |
| BUG-09 | **中高：工作区角色 `R11` ≤3 上限与超管只读卡/自动全超管 global 规则互相矛盾** | `lib/events/workspace-role-store.js:26`；`web/components/console/_activity/role-settings-drawer.tsx:109-118`（`savePayload` 强制超管 R11）、`web/components/console/_activity/role-settings-drawer.tsx:222`（新建空白项非 global 选不到超管）、`web/components/console/_activity/role-settings-drawer.tsx:415-426`（超管只读全局卡）；`lib/events/workspace-role-policy.js:36-45`（所有合格超管自动 `global`） | 情形 A：文件 `assignments` 中已有 >3 条超管（历史遗留或外部写入）带 R11；情形 B：存在新超管未进 `assignments` | 情形 A：这些超管行在 UI 是只读「平台总权限」且 `savePayload` 自动写 `R11`，任何保存都被「平台总权限最多配置三人」拒绝，只能整条移除超管 assignment 才能保存；情形 B：UI「添加负责人」下拉里选不到超管（被 `global` 过滤隔离），新超管只能靠运行时 `withWorkspaceSuperAdmins` 自动成为全局，显式名单与实际生效名单不一致；运行时全局人数本来就不受 3 人限制 | 高（代码逻辑矛盾直证；触发依赖账号/文件状态） |
| BUG-10 | **中（高影响）：角色配置文件先写 `.configured` 标记再原子 rename 主文件，崩溃窗口或主文件丢失造成永久 503 且 UI 无法打开自救** | `lib/events/workspace-role-store.js:18`（读逻辑：ENOENT 时若 `.configured` 存在则抛 503）与 `lib/events/workspace-role-store.js:29`（先 `writeFile(path+'.configured')` 后 `rename(temporary,path)`）；`lib/events/workspace-providers.js:71-77`（roster 读取同样逻辑） | 进程在两步写之间崩溃/断电；或运维清理状态时误删主 json 但保留 `.configured` | `store.read()` 永久拒绝返回空配置，连只读 GET `role-settings` 都 503「活动角色配置缺失，请恢复原文件」，超管无法在 UI 重新初始化；同时所有读 `getWorkspaceRoster` 的活动权限链路也 503 停摆。只能服务器人工从备份恢复原 json 或（确认确为未初始化残留时）处理标记 | 高（代码顺序与失败行为直证；触发需崩溃/外部误删） |
| BUG-11 | **高：外部修改自身权限/角色后的「自身失权」与页面假可用** | `server.js:5783-5790`（写请求刷新账号、GET 允许缓存）、`server.js:839-850`（15 秒刷新缓存）、`server.js:4197-4209`（角色/密码版本失配使 `getSession` 返回 null）、`server.js:4282-4298`；前端 `web/lib/api.ts:215-231`（只有 CSRF 失败或 401 触发会话处理，403 `permission_denied` 不清 session 也不刷新）；`lib/events/organization-authority.js:23-33` | 管理员在 NJUTable 直接改自己的 `平台账号表` 行（或运行脚本改自己）：去掉 `settings`/`data` scope、去掉全部 scope、或去掉 `events` scope、或把 `super_admin` 降为 `platform_admin` | ① 只去 `settings`/`data`：下次写请求或缓存过期后立即 403；当前 Next 页面仍显示原按钮和 tab（因 `state.user.permissions` 未更新，gate 的 `onSessionChange` 没被触发），区域清空报错，只有**全页刷新浏览器**重新拉 session 后才跳 `/console/overview?forbidden=...`。② 平台管理员去掉 `events`：除 API `events` scope 失败外，`organizationAuthority` 把 `regional` 强制清空、`access` 全拒，**连自己是负责人的活动也进不去活动管理目录**（`canEnter=false`），影响面大于单模块。③ 改角色：旧 token `session.role!==account.role`，下一次写请求立即 401 清 session 被踢回登录页 | 高（代码直证）。注：`super_admin` 修改自身 `权限范围` **不会**丢 scope（`lib/permissions.js:10` 恒全量），超管自锁只能来自改角色、停用账号或换绑密码 |
| BUG-12 | **高：脚本晋升 `platform_admin` 不设置 `权限范围`，晋升后「能进管理员中心但什么都干不了」** | `scripts/set-account-role.mjs:21-23`（只写 `角色`、`备注`）；`lib/permissions.js:16-20`（空白默认空集，除非 env 开关）；`lib/identity/store.js:125` | 将原 `member`（`权限范围` 为空或 `none`）提升为 `platform_admin` | 该账号 `consoleAccess` 变 true，可登录管理端 `/console/admin` 的「我的账号/工作区偏好」，但 `permissions=[]`，所有业务模块 API 403、状态/审计/数据 tab 全不见，工作区角色配置里的候选名单也过滤掉它（除非已被绑定） | 高（代码直证；2026-11-25 生产空权限事故同源，见 `docs/ACTIVITY_PERMISSION_MATRIX.md:49`） |
| BUG-13 | **高：`set-account-role` 末位超管保护漏查邮箱验证与密码哈希，可移除最后一个「可用」超管** | `scripts/set-account-role.mjs:18-19` | 存在另一行 `角色==='super_admin'` 且 `状态==='启用'`，但该行 `邮箱已验证` 非 `'已验证'`、缺有效密码哈希、或 `账号ID` 异常；此时降级/改走当前唯一可用超管 | 保护检查 `rows.some(...)` 通过，留下一个无法登录或无法执行所有需 `emailVerified` 的超管功能的「超管」。角色配置、邮件模板、时长同步等全部锁死，需服务器脚本重新提拔一个合格账号 | 中高（代码检查条件缺口直证；触发需账号表中恰好有这种残缺超管行） |
| BUG-14 | **高：未验证管理员「能收到验证码却永远不能验证」+ 管理员忘密码无自救路径** | `lib/identity/api.js:225-236`（email-codes 不限角色发码，verify 限 `member`）、`lib/identity/api.js:184-198`（reset 限 member）、`lib/identity/api.js:255-256`；`lib/identity/store.js:19-21`（`canAuthenticate` 不拦未验证 admin）；`scripts/rebind-pending-email.mjs:36`（换绑也只限 member） | 管理员行 `邮箱已验证` 非 `'已验证'`（例如手工在身份表建管理员、或先把已验证改回未验证）；或管理员忘记密码且未登录 | 未验证管理员可登录控制台，点重发验证码会真发邮件到其邮箱，但在 `/verify-email` 输入正确验证码+密码仍返回 400 `account_unavailable`；于是所有需要 `emailVerified` 的超管配置永久不可用。若管理员忘记密码，`reset` 流故意 202 不发码（页面也写明仅限学生），仓库又无离线重置密码脚本，只能服务器人工改身份表哈希或请另一超管处理（超管之间也无法互改密码） | 高（代码直证） |
| BUG-15 | **高：admin permission migration 的 preview 前置校验与非原子逐行写入陷阱** | `lib/identity/admin-permission-migration.js:71`（preview 也先调 `nextScope`）、`lib/identity/admin-permission-migration.js:80`（preview 返回在后）、`lib/identity/admin-permission-migration.js:84-96`（逐行循环写入与回读，外部变更即 `throw`） | ① `--prepare` 后未把 `scopes:null` 全改成数组就执行 `--plan` 预览；② apply 期间有人直接在 NJUTable 改了计划内某行权限 | ① 预览直接报「每个账号都要确认 scopes…」失败（虽然预览本身不写库，但报错信息容易让人误以为预览不能跑）；② 第 K 行中止时前 K-1 行已真实生效，业务上进入半迁移状态；必须保留原计划和 `.before-write.json` 快照，不能重跑 `--prepare`（重名 `wx` 也写不进）或手工改计划文件，只能用原命令 resume 或 rollback | 高（代码直证；`docs/ACTIVITY_PERMISSION_MATRIX.md` 已要求先改 scopes 再 preview） |
| BUG-16 | **高：数据中心写锁短语与删除短语仅前端校验，服务端对「未列入保护 Map 的表」默认可写** | 前端短语 `web/components/console/_ops/data-bits.tsx:33-34`、`web/components/console/_ops/data-view.tsx:142-149,260-266`；服务端 `server.js:2911-2918`（任意表名）、`server.js:2961-2974`（不在 Map 即 `write:true`）、`server.js:7433-7459`（只查 `data` scope 与 CSRF） | 持 `data` scope 的管理员直接调用 `/api/rows`（或 XSS/同源恶意脚本盗用会话与 CSRF），或未来新建了一张含敏感状态的业务表但未加进 `genericWriteProtectedTables` | 不需要输入 `UNLOCK-WRITE` 或 `DELETE`、不需要二次确认即可直接改/删行；绕过业务状态机、额度/库存/报名规则。通用写入的保护是「黑名单制」而非「白名单制」 | 高（代码直证；服务端 CSRF 与 scope 检查本身有效，不是未授权匿名可写） |
| BUG-17 | **高：数据中心「敏感列隐藏」只是前端显示层遮罩，接口返回明文且抽屉明文回填** | `server.js:7421-7431`（原样返回 rows）；`web/components/console/_ops/data-view.tsx:383-387`（预览遮罩）与 `web/components/console/_ops/data-view.tsx:545`（抽屉 `defaultValue` 取原值）；`web/components/console/_ops/data-bits.tsx:30-38`（列名正则） | `data` scope 用户浏览含手机号/邮箱/学号/密码类列的表，打开 DevTools 看响应或直接请求接口；或解锁后点「编辑这一行」；列名是英文（如 `phone`/`contactEmail`）时连前端预览正则都不命中 | 未解锁写入也能拿到全量敏感字段明文（前 100 行）；敏感正则漏匹配英文列名或特殊叫法；抽屉内敏感字段明文可见可改。另 `平台账号表` 等安全表在 `genericWriteProtectedTables` 只禁写，若业务 Base 留有含密码哈希的副本，`data` scope 可读全表行 | 高（代码直证） |
| BUG-18 | **高：数据行抽屉不能清空字段、非文本类型无输入约束、Next 无 busy 防重可重复建行** | `web/components/console/_ops/data-view.tsx:478-497`（只收非空 trim 字符串，无 busy 状态）、`web/components/console/_ops/data-view.tsx:527-549`（保存按钮无 `loading/disabled`，所有类型普通 Field）；对比原生 `public/app/console/pages/data.js:153,168`（原生有 `runWithLoading`） | ① 编辑时把某字段清空后保存；② 给日期/单选/多选/数字列填普通文本；③ 网络慢或确认后连续点「保存修改/新增记录」 | ① 清空无效（字段被丢弃，旧值保留），容易让管理员误以为已清空手机号/备注等；② 值原样传给 SeaTable，可能 400/500 或写入脏值；③ 新增时产生重复行，修改时并发覆盖写；服务端 PUT 对 `body.row` 非对象也缺少 POST 那样的类型检查（`server.js:7449`） | 高（代码直证） |
| BUG-19 | **高：`/console/data` 左侧列出服务端禁读的表，点击后必显示读取 403 错误** | `server.js:7407-7412`（`tables` 不按 `dataAccess.read` 过滤）；`lib/materials/management-api.js:5-9`（3 张 `privateMaterialTables`）；`web/components/console/_ops/data-view.tsx:207`（列表照常渲染）、`web/components/console/_ops/data-view.tsx:248`（无条件 `readTableRows`） | `data` scope 用户在左侧点击「流水归档」或两张场地表 | 详情数据区直接报「无法读取这张表的数据」（403 `business_route_required`），而不是显示「该表仅供专用流程查询」的友好说明；列表上只显示「专用流程保护」徽标，用户难以区分「可浏览不可写」与「不可浏览」 | 高（代码直证） |
| BUG-20 | **高：`scripts/clean-test-rows.mjs` 不核对 Base UUID、子串匹配误伤、删失败仍退出 0、purge 抹审计** | `scripts/clean-test-rows.mjs:21-38`（无 UUID 校验）、`scripts/clean-test-rows.mjs:45-58`（单页 `listRows` 且 `value.includes(marker)`）、`scripts/clean-test-rows.mjs:70`（预览输出 80 字文本值）、`scripts/clean-test-rows.mjs:75-86`（`failed` 非空不设非零退出码）、`scripts/clean-test-rows.mjs:30`（含 `操作审计表`） | `.env` 指错 Base；普通业务文本含 `VERIFY-` 子串；部分 `deleteRow` 被上游限流/报错；执行 `--purge` | 在错误 Base 清空六表（含审计表）且脚本自报成功退出码 0；单页读超 1000 行时漏删后续测试行；预览输出可能把真实行的姓名/电话/邮箱片段打印进日志；purge 连审计证据一起删除且无新审计记录 | 高（代码直证） |
| BUG-21 | **高：审计日志分页「空匹配页死循环」与「同时间戳漏行」** | `server.js:1887-1894`（SQL 只取 `safeLimit*4` 原始行）、`server.js:1906-1911`（内存过滤，`hasMore: entries.length>safeLimit 或 rows.length>=safeLimit*4`）；`web/components/console/_ops/audit-log.tsx:294-297`（`before: entries.at(-1)?.at 或 ''` —— 报告中写为文字逻辑）；原生 `public/app/console/pages/audit.js:129` | 选择某板块/结果/操作人过滤后，最新 200 条原始审计里 **0 条匹配**（如冷门 `rejected`、或手调 API 按某 role 过滤），而更老的记录里有匹配项；或同一毫秒时间戳的记录跨页 | ① `entries` 为空但 `hasMore=true`，「更早」按钮可点，点完 `before=''` 又查同一批最新 200 条，页码递增到第 2、3、4 页全是同样的空结果，**永远翻不到真正有匹配记录的老页**；② 若第 50 条与第 51 条 `时间` 完全相同，下一页 `时间 < before` 把第 51 条及同刻其它记录永久跳过。`hasMore` 在原始行数恰好 200 但全表已读完时也会误报 true（产生一页幻影空页） | 高（代码直证，极易复现） |
| BUG-22 | **高：审计「操作人」筛选与提示文案「姓名、账号或邮箱」严重不符** | `public/app/core/api.js` 无涉；前端 placeholder `web/components/console/_ops/audit-log.tsx:216`；参数传递 `web/components/console/_ops/ops-api.ts:131`；服务端 `server.js:1861-1870`（`actor` 是原始 `操作人`）、`server.js:1907`（`entry.actor === actor`）、`server.js:1736-1739`（identity 操作人存 `ACC-*` 或 `REF-HMAC`） | 在操作人框输入表格里看到的姓名、邮箱、部分名字、或账号 ID（当非 identity 行存的是登录名时）后点查询 | 几乎总是返回「没有匹配的操作记录」。只有精确等于 `row['操作人']` 原值（例如非 identity 动作且输入与 `登录名` 完全相同的字符串）才命中。不支持姓名（`actorName`）、展示邮箱（`actorEmail`）、`actorAccount`、模糊匹配，也不忽略大小写 | 高（代码直证，必现） |
| BUG-23 | **高：时长强制入账/批准入账/跳过三类审计调用参数错配，审计理由丢失且 `metadata` 变成字符串 `'success'` 被拆字符显示** | wrapper `server.js:5858`；`recordAudit` `server.js:1753,1769`；解析 `server.js:1877`；错误调用 `lib/events/workflow-api.js:312,506,511` | 超管执行 `{force:true}` 强制时长入账，或在活动终审确认入账区执行 `admit`（填了入账说明）/`skip` | 第 6 参 `{reason,keys}` 被丢弃；字符串 `'success'` 被当 `metadata` 序列化成 `备注='"success"'`；前端内嵌操作记录把字符串 `'success'` 的 `Object.entries` 渲染成 `0=s · 1=u · 2=c · 3=c · 4=e · 5=s · 6=s`，详情 inspector 显示 `0:s ... 6:s` 七个伪字段。**合规审计最需要的「强制入账理由」在审计表里完全看不到**（只能去业务自身回执库碰运气，且 `/hours-sync` force 结果存哪需另查，平台审计行里已丢） | 高（代码直证，参数级实锤） |
| BUG-24 | **高：审计「失败」筛选词表错位，`failure`/`limited`/`mail-failed` 行无法筛出** | `web/components/console/_ops/audit-log.tsx:50-55`（`RESULT_OPTIONS` 只有 success/rejected/failed）；实际写入 `failure`：`lib/attachment/showcase.js:310,314,365,511`、`lib/attachment/api.js:398,556,599`、`lib/attachment/media.js` 多处；`mail-failed` 与 `limited`：`lib/identity/api.js:211,356` | 用户选「结果 = 失败」（`result=failed`）想查展示导入失败、附件上传失败、影像处理失败或验证码发送失败 | 服务端 `server.js:1910` 精确比较 `entry.result==='failed'`，而模块写的是 `'failure'` 等其它字符串 → **返回 0 条或只返回极少数别的记录**；这些失败行在「全部结果」里却以红色 `failure` 原文徽标出现。下拉也没有对应选项能单独筛出它们 | 高（代码直证） |
| BUG-25 | **高：审计标签三级回退仍稳定产生「其他操作 / 其他记录 / 其他」，且 `other` 板块不可选** | 服务端板块 `server.js:1797-1824`（`AUDIT_BOARDS` 与前缀匹配）；未覆盖的真实动作：`lib/attachment/showcase.js:310,365,511,551,564`（`showcase.*`）、`lib/attachment/tasks.js:427,594,634,688`（`task.*`、`skill.*`）、`lib/materials/venue-api.js:39,42,45`（`venue.*`）、`lib/attachment/api.js:334,398,428,556,599,605`（`submission.attachment.*`）；前端 `web/components/console/_ops/audit-labels.ts:155-222,254-263`；错误传参 `web/components/console/_ops/audit-log.tsx:69-72,119,129,169-170,174` | 平台发生上述任一动作（宣传展示导入/手工录入/批量上传/更新/删除、心愿任务发布/申领/审核、技能审核、场地房间创建/更新/审批、投稿附件槽位/上传/删除）后查看 Next `/console/audit` | ① `auditBoardOf` 找不到前缀 → `board='other'`；② 下拉 `boards` 来自 `AUDIT_BOARDS` **不含 `other`**，无法筛出这批 `other` 行；③ 行上板块徽标显示「其他」；④ `actionLabel` 无 exact/prefix 命中，收到本页 `boardLabel` 返回的 `'其他'`，产出**「其他操作」**，对象产出**「其他记录」**；⑤ 同一行在运营总览最近操作里（传原始 `'other'`）却显示「平台操作 / 平台记录」。19a28bab 提交只补了 `AUDIT_BOARDS` 8 个前缀与部分 label，漏了这 5 个前缀，且没改 `web/components/console/_ops/audit-log.tsx` 传中文显示名的调用方式 | 高（代码直证，动作发生后必现） |
| BUG-26 | **高：审计「志愿时长」与「财务报销」板块失效、同名板块两项、角色/类型筛选缺失** | `server.js:1797-1819`（`workflow` 在 `hours` 前；`finance` 前缀 `reimbursement.`；`admin`/`system` 同 label「系统与数据」）；`web/components/console/_ops/ops-api.ts:117-135`（前端不发 `role`）；`lib/reimbursements/workflow.js:56-58`（报销只写自身 `item.history`）；`web/components/console/_ops/audit-log.tsx:167,180` | 用户在下拉选「志愿时长」或「财务报销」查对应操作；按页面描述找角色/类型筛选 | ① 真实时长动作码都是 `workflow.hours.*` → 全归 `workflow` 板块，「志愿时长」`hours` 板块几乎恒空（测试 `tests/audit-read-completeness.test.mjs:69` 用的是合成 `hours.admit` 假数据，掩盖了真实动作码不命中问题）。② 报销业务根本不写平台 `recordAudit`，「财务报销」板块恒空，`web/components/console/_ops/audit-labels.ts:119-121` 的 `finance.reimbursement.*` 映射是死映射，`PREFIX_LABELS:202` 写成复数 `reimbursements.` 也不匹配单数 `reimbursement.`。③ 下拉出现两个都叫「系统与数据」的选项。④ 描述与导航写「按角色、板块与类型检索」，实际没有角色筛选（后端明明支持 `role` 参数）和类型/动作筛选 | 高（代码直证） |
| BUG-27 | **高：身份审计动作码与标签表不一致、`identity.logout` 不记录、新注册账号在审计里显示「匿名」** | 映射键 `web/components/console/_ops/audit-labels.ts:12-17`；真实动作码 `lib/identity/api.js:162,251,262,299,309,356,401`；logout `server.js:4438-4450`（无 recordAudit）；注册 `lib/identity/api.js:348-356`（未 `ctx.accounts.set`）与脱敏 `server.js:1736-1738,1757-1763` | 用户改资料、改密码、验证邮箱、改密码发码、上传头像；或新用户注册 | ① 上述身份动作全落到 `identity.` 前缀兜底 → 动作全显示「账号操作」、对象全显示「账号记录」，无法区分改密和改头像；`identity.verify-email` 等映射键永远不会被用到。② 用户退出登录后审计里查不到退出记录（映射表和 `targetLabel` 特判的 `identity.logout` 永不出现）。③ 新注册 `identity.register` 调用 `recordAudit` 时 `accountsByUsername` 还没插入该新用户（或 username 与 email 不同导致 key 不命中），`auditIdentityRef` 退化成 `REF-HMAC`，`auditActorIndex` 匹配不到 → Next 操作人列显示**「匿名」**，按邮箱也搜不到 | 高（代码直证） |
| BUG-28 | **高：原生日志页与内嵌「操作记录」tab 未接入 `audit-labels`，仍直接暴露原始机器码/ID；Next 详情又过度隐藏关键定位信息** | 原生 `public/app/console/pages/audit.js:74-90,146-147`；内嵌 `web/components/console/_ops/admin-settings.tsx:69-83`；Next inspector `web/components/console/_ops/audit-log.tsx:124-140` | ① 线上 `/console/audit` 由原生壳提供（仓库默认 nginx map 为空即原生），或② 用户在 Next 管理员中心点「操作记录」tab；③ 在 Next `/console/audit` 点行查具体对象 | ①② 两个面直接渲染原始 `row.action`（如 `workflow.hours.supplement.xxx`）和原始 `target`（账号/行 ID），不受 `web/components/console/_ops/audit-labels.ts` 保护——若之前用户抱怨「看到很多 other / 机器码」，需要区分他看到的是原生页面、内嵌 tab 还是 Next 独立页的「其他操作」回退。③ Next `/console/audit` 详情隐藏了 `target` 原始 ID 和 `IP`，metadata 只显示前 8 项且嵌套对象变成 `[object Object]`，排障时难以定位具体记录 | 高（代码直证） |
| BUG-29 | **高：把「系统状态绿标」或离线配置检查当成 SMTP / 数据面健康证明，或期望有测试发送按钮** | `web/components/console/_ops/admin-settings.tsx:49-55`（固定绿标「已连接」，只看 `/api/health` 成功）；`lib/maintenance/configuration-check.js:90-118` 与 `scripts/check-local-configuration.mjs:16-22`（不联网）；`lib/mailer.js:245-250`（生产无 SMTP 返回 `ok:false`） | 运维看到「系统状态：已连接」或 `check-local-configuration` `ok:true`（其实只验证了三件套齐全和端口格式）就判断邮件链路正常；或试图在界面找「测试发送」 | SMTP 密码错误、SMTP 服务器不可达、端口被墙都不会被这两个检查或 `/api/health` 发现；生产无 SMTP 时部分业务路径只打 warn 或返回 `ok:false` 而页面仍提示操作成功（`server.js:5412-5416` 注释自陈），造成漏通知。反之若为了验证 SMTP 去点业务「重发/通知」按钮，又会真发给志愿者（见 5.2 专项 4） | 高（代码直证） |
| BUG-30 | **中高：修改「前一天提醒时间」可能推迟待发提醒，特定重试场景下还会触发保护把提醒置 `unknown` 停发（漏发，非误重发）** | `lib/events/participation-reminders.js:29-34`（`due` 用当前 `time`，inner `idempotencyKey` 哈希含 `time`）；`lib/events/decision-mail-store.js:26-29`（operation key 不含 time）；`lib/events/decision-mail.js:20-25,80-84`（pending 重评估、`message` 冻结后 `idempotencyKey` 不同则转 `unknown`） | ① 任务已入队但还在 `pending` 时，把提醒时间改晚到尚未到达的时间；② 任务首次尝试因可重试 SMTP 错误回到 `pending`，重试前管理员改了提醒时间 | 已 `sent` 的记录不会重发（队列 operation key 不变、状态机 `sent` 无出边，且 `sendMail` 自身也有幂等历史），**不存在改时间导致全员重复收信**（已实核排除误报）。但场景①已排队任务会被推迟到新时间；场景②重评估出的 inner `idempotencyKey` 与首次冻结的不一致，`lib/events/decision-mail.js:80-81` 直接把任务转 `unknown` 不再发送，且这类 `unknown` 在普通管理员页没有明显重发入口 | 高（代码逻辑直证；场景②需 SMTP 失败重试与改配置时间重叠） |
| BUG-31 | **高：证据照片清理预览把「引用完整性」写死为 true 且非原子快照，人工照单删文件有误删风险** | `scripts/preview-evidence-cleanup.mjs:69-89`（`referencesComplete:true` 硬编码、`atomicSnapshot:false` 输出）、`lib/events/evidence-cleanup-preview.js:15-25,89-98` | 运维传了一个过期/不完整的 `--references` JSON 清单和照片目录，然后自己（或写小脚本）按输出的 `reviewCandidates` 思路删除本地未引用文件 | 预览工具本身零删除（安全），但它把不完整清单当作完整引用集，仍被报名记录引用的照片也会被列进候选；`sampleLimit=20` 只展示样本前 20 条，若只看 stdout 前 20 条人工操作还会漏掉其余候选或误判总量 | 高（代码直证；实际删除需外部人工/脚本执行） |
| BUG-32 | **高：`/me` GET 资料有写副作用；Next 表单把后端允许为空的字段全部标必填，无法清空** | `lib/identity/api.js:406-408`；`lib/identity/volunteer-profile.js:105-112,142-152`（append 个人主页/写关联/写账号）；`web/app/(portal)/me/_me/profile-panel.tsx:212,218-266` | ① 打开 `/me`（每次超过 60 秒缓存或 fresh）触发 `GET /api/auth/account`；② 用户想清空微信、QQ、电话、年级等字段 | ① 页面打开即可能对志愿平台个人主页表 append 新行（学号对应行不存在且其它绑定条件满足时，`lib/identity/volunteer-profile.js:105-109`）并写多次账号关联/账号行，耗时与外部写入风险藏在 GET 里；② 后端 `validateProfileValues` 允许这些字段空字符串（`lib/identity/volunteer-profile.js:45-50`），但 UI 全标 `required`，浏览器 `reportValidity()` 拦截提交（`web/app/(portal)/me/_me/profile-panel.tsx:112`），永远清空不了 | 高（代码直证） |
| BUG-33 | **中：头像图片 URL 完全公开且公共缓存 1 年；映射文件一次写失败后后续写全部失败** | `server.js:2889-2895`（无鉴权、`Cache-Control: public, max-age=31536000, immutable`）；`web/components/console/account-menu.tsx:115`（文案「不会出现在公众端」）；`lib/account-avatar-store.js:40-44`（`pending = pending.then(...)` 无失败恢复） | ① 任何人拿到某管理员的 `/api/account-avatar/<sha256>.webp` URL；② 磁盘满/权限问题导致一次头像映射 `rename` 失败，之后进程不重启继续有人传头像 | ① 图片字节可被未登录者访问（链接熵高难猜，但若出现在公开日志/截图/外链中即可长期公开访问并缓存一年，与「只用于管理端识别」的直觉有落差）；② `store.set` 里后续每次调用都链在 rejected 的 `pending` 上立即失败，**所有管理员头像上传全部失败直到进程重启**（尽管内容寻址文件写入 `writeFile` 在前一步可能已成功，映射却不更新） | 高（代码直证） |
| BUG-34 | **中：`SessionCard`「可管理板块数/权限范围」与真实 scope 不一致；内嵌 tab 切回重读、计时失真** | `web/components/console/_ops/admin-center.tsx:171-198`（用 `CONSOLE_SECTIONS` 过滤）、`web/components/console/_ops/admin-center.tsx:338-341`（`timeBrowserPhase` 包同步 `router.replace`）、`web/components/console/_ops/admin-center.tsx:352-355`（条件挂载子组件） | ① 只授予 `data` scope 的管理员看自己权限卡；② 超管查看板块数；③ 反复切换管理员中心 tab | ① 显示「0 个 / 当前仅有基础访问权限」，但实际能进数据中心；② 超管显示 10 个板块（重复子项凑数）而不是 7 个 scope；③ 原生切回已看过的 status/audit tab 不重发请求（`public/app/console/pages/settings.js:158-169` `ensureLoaded`），Next 每次切回都重新请求 `/api/health` 或 `/api/audit/recent` 并丢失表格搜索词；`timeBrowserPhase` 里 `router.replace` 同步返回 void，上报的 navigation 时长接近 0ms，不能反映真实切换耗时 | 高（代码直证） |
| BUG-35 | **中：外部改完模块权限后立刻打开角色抽屉或按页面刷新，仍看到旧的「缺少模块权限」** | `web/components/console/_activity/draft-api.ts:417`（`?fresh=true` 写在 URL）；`server.js:893`（`rosterAccounts` 用 `displayRead` 且不传 `refresh:true`）；`lib/http/display-reads.js:109-132`（TTL + `displayStaleMs` 旧值兜底窗口）；`server.js:839-850`（`loadSessionAccount` GET 15 秒缓存） | 刚用迁移脚本或直接改 NJUTable 补了 `events` 权限，马上在抽屉里刷新或重新打开 | `GET role-settings` 属于 display 请求，URL 里的 `fresh=true` 只是普通 query 参数，服务端没有据此传 `{refresh:true}`，因此会继续返回进程缓存（及过期后的 stale 快照，默认最多约 TTL 15s + stale 15s ≈ 30 秒）里的旧 `hasEventsScope:false`，误导超管以为权限没写进去（若此时点保存，PUT 写路径直读权威源反而不受该缓存影响——出现「提示缺权限但保存却成功」或「提示还缺权限」的不一致感） | 高（代码直证；持续时长取决于 env TTL/stale 设置） |
| BUG-36 | **中高：nginx 实际切换与前端静态迁移表、发布健康检查清单三处可能脱节** | `ops/nginx/njuredcross-migrated-paths.conf`（出厂空，线上手工维护）；`web/components/console/routes.ts:21-62`（前端静态认定 4 条均已迁移）；`web/components/console/_ops/audit-log.tsx:181`（`/console/admin?view=status` 走 `ConsoleLink`）；`scripts/receive-release.py:36-48`（`WEB_ENDPOINTS` 不含 console） | 线上 Owner 手工只把部分 console 路径加入 nginx map（例如只切 `/console/audit` 而不切 `/console/admin`），或把 Next 管理页切上去但未更新 `scripts/receive-release.py` | ① 前端 `isConsoleMigrated('/console/admin')` 为 true，在 `/console/audit` 点「数据与连接」会用 Next `router.push` 在客户端渲染 Next 管理页，**绕过服务器把 `/console/admin` 留给原生的分流意图**（客户端路由不再问 nginx）；② Next 管理页故障不会被发布接收器的 `WEB_ENDPOINTS` 健康检查发现，不会自动回滚；③ 手动回滚 nginx map 后，已打开的 Next 页面内跳转仍按静态表留在 Next | 高（前端静态表与配置注释代码直证；线上触发取决于 nginx 实际 map） |
| BUG-37 | **中：`regional.describe` 在目录/overview 的 `describeForAuthority` 中对每个事件重复读盘编译 roster（N+1 放大）** | `lib/events/workspace-providers.js:17-21`（每次 `getRoster` 都 `readWorkspaceRoster` 读文件）、`lib/events/workspace-providers.js:172-176`（regional 分支调 `regional.describe`）；`lib/events/workspace-approval-routing.js:37,135`（每个事件的多个 assert 各自调 `evidence()`）；调用方 `lib/events/workflow-api.js:166,382,632` | 活动目录或大活动集触发 `describeForAuthority`（尤其非 manageable 之外的 regional 活动数量多） | 单次请求内产生数十到数百次本地 JSON 读取 + `compileWorkspaceRoleAssignments` 计算（每次遍历账号数组 `accounts.filter` 也是 O(账号数)），造成 Node 事件循环 CPU 尖峰与延迟毛刺，在 `runtime.stages` 里体现为 `queue/catalog-describe` p95 高 | 中高（代码调用链直证；实际延迟幅度取决于活动数与机器负载） |

### 5.2 用户重点关注的五个专项结论

#### 1）「权限保存后自身失权」会不会发生？哪条路会、哪条路不会？

- **Web 界面上根本保存不了账号的模块权限或角色**：`/console/admin` 没有改 `权限范围` 的表单，`PATCH /api/auth/account` 明确拒绝角色/权限/邮箱字段（`lib/identity/api.js:369`），`/api/rows` 对 `平台账号表` 禁写（`server.js:2954`）。所以「在管理员中心点保存导致自己失权」**不可能通过保存 `权限范围` 表单发生**，因为该表单不存在。Web 上能保存的只有两类权限配置：**工作区角色 `role-settings`** 与 **默认审核人 `approval-routing`**，二者都要求 `super_admin`（运行时 `normalizePermissions` 给超管恒全量 7 scopes，`lib/permissions.js:10`），保存它们**不会减少超管自己的模块 scopes**。
- **外部改 `平台账号表` 后失权的真实路径**（NJUTable 手改或运行迁移/角色脚本）：
  - 改 `platform_admin` 自己的 `权限范围`：服务端在**下一次写请求**或 **GET 缓存过期后（≤15 秒）**用新 scope 判权（`server.js:5786-5788,4293`），去掉哪个 scope 就立即失去哪个 scope 的后端访问；`data` 没了去不了数据中心，`settings` 没了去不了 `/console/audit` 与状态/内嵌审计 tab。**若去掉 `events`，还会因 `lib/events/organization-authority.js:23-30` 的 `missingEventsScope` 连活动负责人身份带来的活动管理资格一并清零**。前端因为内存里的 `user.permissions` 没刷新，会继续显示旧 tab/按钮但请求报 403；全页刷新浏览器后 `ensureSession` 才会拉新 session 并正确重定向到 `forbidden` 页（`web/components/console/gate.tsx:43-54`）。
  - 改角色（如超管降级自己或把别人 `platform_admin` 改 `member`）：旧 token 的 `session.role` 与新行不一致，`getSession` 判 null（`server.js:4207`），下一次写请求立即 401 清 cookie，页面跳登录；脚本返回 `reloginRequired:true` 与代码一致。
  - `set-account-role` 脚本有「不能去掉最后一个 `状态==='启用'` 超管」的防线（`scripts/set-account-role.mjs:19`），但防线漏查该超管是否已验证邮箱/有密码（BUG-13）；且把 member 升成 `platform_admin` 不补 `权限范围`（BUG-12），会造成「新管理员零模块权限」而非原操作者失权。
- **恢复手段**：必须保留至少一个 `super_admin` 不被降级/停用（超管 scope 恒全量，且 `/console/admin` 只查 `consoleAccess` 角色）；若超管 emailVerified 失效或密码丢失，只能服务器侧 `set-account-role` 提升另一个已验证账号或人工修身份 Base 行。

#### 2）「角色配置死锁」逐类核查结论

- **后端串行队列本身不会死锁**：`createMutationQueue` 的 `finally` 里调用 `release()`（`lib/events/safety.js:44-53`），单次校验失败/409/磁盘报错不会污染队列尾部，后续保存能继续执行。乐观锁版本 `version` 检查在串行队列内部重新 `read()` 后进行（`lib/events/workspace-role-store.js:23-24`），并发写本身不会互相覆盖。
- **会「卡死 / 无法保存」的实际原因是前端与校验状态，而非后端死锁**：
  1. **409 重试死循环**（BUG-07）：`version` 不刷新而提示重试，永远失败，只能放弃草稿重开。
  2. **缺 `events` 的历史绑定项阻断无关修改**（BUG-08）：所有条目一起 `validateAccounts:true` 全量重验，一个坏条目卡死全部保存；提示去不存在的「账号管理」。解法是移除该坏条目（牺牲其活动权限配置）或服务器脚本补 `events`。
  3. **配置文件 `.configured` 标记先于主文件 rename**（BUG-10）：中途崩溃或误删主文件后进入「曾配置但文件缺失」的 503 分支，GET 都失败，UI 彻底打不开，必须服务器恢复文件。
  4. **R11 规则自相矛盾导致的卡点**（BUG-09）：只读超管行强制 R11 与 ≤3 校验冲突，或超 3 历史配置让任何保存都被拒。
  5. **依赖其他业务表/存储初始化的隐性耦合**：`lib/events/workspace-draft-api.js:13-14` 在进入 `/role-settings` 分支前先检查并调用 `ctx.getWorkspaceDrafts(session, ctx.workspaceAuthority)`，角色配置因此还依赖草稿存储 `getWorkspaceDraftStore()` 能正常打开（`server.js:1031-1033`），若草稿 SQLite 存储损坏/不可用，角色配置接口会连带失败。

#### 3）「audit 标签回退再出现 other」核查结论

- 19a28bab 之后，Next 的 `actionLabel` 函数本身**不会返回字面英文 `other操作`**（`web/components/console/_ops/audit-labels.ts:217-222` 最终回退也只会拼中文或板块名；`BOARD_LABELS.other` 是 `'平台'`）。所以若用户看到纯英文 `other` 字样，来源只能是：下拉原始值/原生列直接渲染原始数据、或旧日志浏览器缓存，而不是 `actionLabel` 输出英文 `other操作`。
- **但是「其他」中文回退仍在真实数据中稳定出现，而且比字面 `other` 更难筛选**：
  - `showcase.*`、`task.*`、`skill.*`、`venue.*`、`submission.attachment.*` 这 5 个真实动作前缀没有进服务端 `AUDIT_BOARDS`（`server.js:1797-1819`），全部 `board='other'`；同时没进 `web/components/console/_ops/audit-labels.ts` 的 `PREFIX_LABELS`。
  - 在 Next `/console/audit` 中，由于 `web/components/console/_ops/audit-log.tsx:69-72` 先把 `'other'` 翻成 `'其他'`，再传给 `actionLabel`/`targetLabel`，最终展示**「其他」徽标 + 「其他操作」+ 「其他记录」**；而在总览时间线里传原始 `'other'`，同一动作却显示「平台操作 / 平台记录」。两处文案不一致。
  - 板块下拉的数据源 `AUDIT_BOARDS` 本身不含 `other`，因此这些「其他」行**连按板块筛出来都做不到**。
  - 若用户看的是**原生 `/console/audit`**（仓库出厂 nginx map 为空时默认就是原生！）或**管理员中心内嵌「操作记录」tab**，这两个视图根本没接 `web/components/console/_ops/audit-labels.ts`，显示的是**原始英文 `row.action` 代码**（`public/app/console/pages/audit.js:146` 与 `web/components/console/_ops/admin-settings.tsx:71`），例如 `workflow.final-hours.add-participant` 已配标签但在内嵌 tab 里仍显示机器码；未配 exact 的新动作也原样显示英文码。
  - 身份类动作还有反向问题：新发的动作码（如 `identity.password.change`）不在 `ACTION_LABELS` 的精确键里（表里写的是 `identity.change-password`），统一退成笼统的「账号操作」，而 `identity.logout` 配了标签但后端从不写这条日志。

#### 4）「测试邮件误发真实邮箱」核查结论

- **结论 1：模板设置里的所有预览、插入变量、恢复默认按钮，以及 `check-local-configuration`、`inspect-mail-state`、离线 `scripts/test-identity-flow.mjs`，都不会向真实邮箱发测试邮件。** 模板预览是 `public/app/console/pages/mail-settings.js:11-12,21` 的纯字符串替换，页面上也明确标注「示例预览（不会发送）」。后端也没有「发送测试邮件」接口或按钮，所以**不存在点「预览」误发真实邮箱的代码路径**。
- **结论 2：真实存在误发风险的渠道是「拿真实业务流程/联网冒烟脚本当 SMTP 测试」**：
  - 改密页的「发送修改密码验证码」会真发验证码邮件，但收件人被服务端强制限定为**当前登录账号自己的已验证校园邮箱**（`lib/identity/api.js:276-281,296`），不能填别人的邮箱（传 `email` 字段会被 `change_fields_forbidden` 拒绝）。改密成功后也会向同一邮箱发安全通知（`lib/identity/api.js:312-314`）。
  - 活动管理里的「再次通知报名结果」「发送报名结果通知」（`lib/events/management-api.js:126-129`）、「发送签到提醒」（`lib/events/management-api.js:53`）、停点通知（`lib/events/workflow-api.js:32-66`）、审核通过/退回触发的通知，以及明日提醒定时任务，收件人都是**真实报名者或负责人**——用它们测试 SMTP 会直接打扰真实用户。
  - **最危险的「测试脚本误发」是 `npm run smoke:identity`**：它向 `BASE_URL` 真实发 HTTP 注册请求，邮箱写死为 `SMOKE-...@smail.nju.edu.cn` 真实域名格式（`scripts/smoke-identity.mjs:14-16,94`）。如果运维在 `.env` 加载或 shell 环境里把 `BASE_URL` 指到已配置真实 SMTP 的环境（尤其误指生产域名），`sendMail` 走真实 `transport:'smtp'`（`lib/mailer.js:40-43,148-228`），`delivery.ok` 一旦为真就会真实向外部邮件服务器投递验证码邮件（收件地址虽大概率不存在而 bounce，但 SMTP 会话与真实域名 MX 外发确实发生），同时写入真实账号行；随后清理阶段因 `/api/rows` 保护表 403 而 100% 删不掉（BUG-20 / 第 2 节对应行），在生产留下真实垃圾账号与发件/审计记录。`scripts/smoke-auth.mjs --write` 同样会写真实投稿且清理必败。
- **结论 3：底层防误重发机制可靠，但要区分「防重发」与「漏发/停发」**：
  - `sendMail` 在 SMTP 传输前要求 `deliveryStore` 可用（`lib/mailer.js:149-151`），以 intent 哈希做幂等；SMTP 正文写出用 `onDataStart` 标记可能已送达边界（`lib/mailer.js:220-225`），结果不明时不盲目重发；`decisionMail` 崩溃恢复把 `sending` 置 `unknown`（`lib/events/decision-mail-store.js:69`）。
  - 修改模板**不会**重发给已 `sent` 的人；修改 `reminderTime` 也**不会**重发给已 `sent` 的人（队列 key 不含 time，BUG-30 已排除误重发）。真正的风险反向表现为漏发：仍在 `pending` 的任务可能推迟或转 `unknown` 停发。

#### 5）缓存、展示投影与真实权限边界（避免误判「已修好」或「没生效」）

- **写入权威与展示投影分离**：角色配置、默认审核人、模块权限在**服务端写请求**中都直读权威源（写请求带 `write-lock` + `withRequestReads` 或函数内直接查表），前端传的 `roles`/`isGlobal`/`name` 都不会被直接当作权限证据——工作区角色只按稳定 `accountId` 关联（`lib/events/workspace-role-policy.js:7`），姓名只是展示快照；审批人权限每次写操作重新校验。这是系统的强项。
- **容易误判的三层缓存**：
  1. 前端 `state.user.permissions`：登录或 `/api/auth/session` 时写入内存，外部改权限后**不会**因普通 API 403 自动刷新（除非收到 `csrf_failed` 触发 `refreshSession` 重试，或重新登录/全页刷新）。
  2. 服务端 `accountRefreshCache`：GET/HEAD 请求允许 15 秒内复用上次账号行（`server.js:828-850,5787`），影响 `getSession` 看到的角色/密码版本与部分 authority 账号快照；写请求 `allowCache:false` 立即绕过。
  3. 进程级 `displayRead`：display GET（如 `/workspace-drafts/role-settings`、活动目录）用 TTL + stale 窗口（默认最长约 30 秒），且 `?fresh=true` URL 参数不被服务端解析为刷新选项。跨进程脚本直接写 SeaTable 不会调用服务端 `invalidateDisplayReads` 主动清缓存，只能等自然过期（`lib/http/display-reads.js:74-85` 的表标签失效只覆盖服务端自身 HTTP 写路径触发的调用）。

### 5.3 面向维护者的安全操作与排障建议（只读核查结论，不改仓库）

1. **线上先确认哪一侧在提供 4 条页面**：在服务器读取 `/etc/nginx/njuredcross-migrated-paths.conf`（并核对 `systemctl status njuredcross njuredcross-web`），不要凭仓库默认空 map 假设；若切了任何 `/console/*` 到 Next，同步扩充 `scripts/receive-release.py` 的 `WEB_ENDPOINTS` 或明确把 `/console/admin` 留在原生，直到邮件模板、默认审核人、时长同步等工具入口补齐。
2. **需要立刻配置超管工具但页面显示「待迁移」时的临时路径**：
   - 工作区角色：用 Next `/console/events` 页头「权限配置」；遇 409 直接放弃草稿重开，不要反复点保存；遇到某成员缺 `events` 卡整批保存时，先明确是「移除该角色条目」还是「去身份表补 `events`」，不要找不存在的账号管理页。
   - 邮件模板、默认审核人、全局时长同步、长期登记启用、常态值班、重复人员核对：在 nginx map 中把对应页面临时切回原生（或在不切换的前提下用原生壳入口；注意 nginx map 按精确路径分流时，页面内链接要对应原生可达路径），不要在前端控制台手敲 API 改高风险配置。
3. **账号权限/角色变更的安全顺序**：先确认目标账号 `状态=启用`、校园邮箱已验证且密码哈希有效 → 先写清 `权限范围`（逗号分隔合法 scope；不需要任何模块写 `none` 而非留空白，避免受 `PLATFORM_LEGACY_EMPTY_ADMIN_PERMISSIONS` 开关影响）→ 再改 `角色` → 最后配工作区角色。反向操作（先给角色再补 scope）正是「保存被拒绝」的高发原因。
4. **跑迁移/清理脚本前预留维护窗口**：告知在线管理员接下来可能出现最长数十秒的登录/会话/写请求超时；确认 `PLATFORM_WRITE_STATE_DIR` 指向持久目录、所有 Base UUID 环境变量正确；`clean-test-rows` 由于缺 UUID 校验，执行前务必额外核对 token 对应的 Base；永远不要指望 `clean-test-rows` 或 `smoke-*` 清理身份表和受保护业务表。
5. **邮件验证只用受控小范围真实流程**：验证 SMTP 连通性优先用 `change-password/code` 发到**自己账号的已验证校园邮箱**（只影响本人，TTL 10 分钟，5 次错误锁码），然后用 `scripts/inspect-mail-state.mjs` 和 `邮件发件记录表`/日志核对投递结果；绝不用报名重发、签到提醒、停点或联网 `smoke:identity` 去试生产邮件链路。改邮件模板时保持 `security-code`/`security` 含 `{原正文}`，改提醒时间前注意仍在队列中的 pending 提醒会按新时间重新评估。
6. **审计排障别只信页面搜索框**：`/console/audit` 的操作人筛选只认存储的 `操作人` 原值，姓名/邮箱搜索基本无效，分页在空匹配页会卡死；遇到查不到记录时，先确认是「板块归类错（时长归 workflow）」「结果值是 `failure` 不是 `failed`」「审计 TTL 60 天已清理」还是「该业务根本没写 `recordAudit`（如报销和失败请求）」，必要时直接到 NJUTable `操作审计表` 用原生条件查 `动作` 前缀或 `审计ID`。
