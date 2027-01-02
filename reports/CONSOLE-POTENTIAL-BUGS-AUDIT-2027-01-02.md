# 管理端潜在缺陷与中断风险审计报告（2027-01-02）

> **历史审计快照。** 修复状态、重验结果和当前优先级请查[管理端回归复核](console-regression-review-2027-01-02.md)。本页保留原始发现与当时的证据。

> **审计基线**：`main` `345508ea`（2027-01-02 拉取同步的最新代码）。
> **配套契约手册**：[管理端功能 · 按钮 · 接口 · 底层逻辑契约手册](../docs/console-functions-contracts.md)（先读手册理解状态机与不变量，再看本报告定位问题）。
> **审计性质**：纯静态代码审计（11 个并行审计代理 + 主审对头条问题的逐行代码复核）。未直接操作生产数据库、未在线上提交业务表单。每条问题标注置信度：本报告「第 2 章」的 6 条**由主审逐行打开源码复核确认**；其余条目区分「代码逻辑已核实缺陷」与「需运行/时序验证的高风险疑点」，见各明细册原文标注。
> **阅读方式**：本文是**导读与决策层**（约 30KB）。全部逐条证据（file:line、触发条件、根因、用户影响、修复方向、防回归测试建议）完整保存在下面三册明细库中：

| 明细证据库 | 收录范围 | 链接 |
| --- | --- | --- |
| 模块缺陷明细库 A | 活动管理、时长排班日历、宣传与展示维护、内建留言照片（模块底稿 36+15+32+26 ≈ 109 条） | [CONSOLE-MODULE-BUGS-ACTIVITY](CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md) |
| 模块缺陷明细库 B | 物资出入库场地、财务、总览反馈助手 Chrome、管理员中心设置审计（约 17+29+28+37 ≈ 111 条） | [CONSOLE-MODULE-BUGS-OPS](CONSOLE-MODULE-BUGS-OPS-2027-01-02.md) |
| 跨域专项缺陷明细库 | 权限 Gate 与前端死路（20）、后端状态机与数据一致性（17）、Overlay 守卫竞态与下载（17）≈ 54 条 | [CONSOLE-CROSS-BUGS](CONSOLE-CROSS-BUGS-2027-01-02.md) |

- **条目总量口径**：底稿共约 **270–280 条记录**（含跨域专项与模块审计之间的交叉重复项，例如「批量初审子集 409」「声明式 Drawer 守卫脱钩」「财务 `financePermissions` 与 `consoleAccess` 分裂」在多处被独立发现——**被多条独立审计路径重复命中的问题，通常正是系统性根因**）。去重后独立问题约 **190–220 个**。
- **误报排除**：第 5 章列出各专项已核查但**确认没有缺陷 / 属于设计行为**的点，避免团队重复投入。

---

## 1. 执行摘要：当前系统的五大系统性病灶

透过 200+ 个具体问题，可以看到它们高度集中在 **5 个结构性根因** 上。优先治理这 5 个根因，比逐个打补丁收益更大，也能防止 AI 后续开发继续引入同类 bug：

| 病灶编号 | 系统性根因 | 典型表象（用户视角） | 波及范围 |
| --- | --- | --- | --- |
| **S1** | **Next 与原生双份实现漂移 + 生产 overview/投影字段口径不一**：迁移到 Next 或改生产投影时，只改了一侧或用了简化投影 | 「归还」按钮全消失、排班草稿无法编辑提交、部分时长/统计入口缺失或数据为 0 | 物资、活动时长、管理员中心工具、场地借用 |
| **S2** | **前后端权限/状态判定口径分裂**：前端按 `user.role/permissions` 或按钮状态猜权限，后端按原始 `session.role` / `describe` 名册判定；`consoleAccess` 与 `financePermissions` 组合未被一致处理 | 「页面提示我没有权限」、按钮出现却 403、财务页无限刷 session、非 global 管理员点待办 403 | 活动负责人、非 global 管理员、专职财务账号、日历 |
| **S3** | **状态机锁与异步中断恢复缺失**：把互斥锁（`processing`、`uncertain`、busy）写死持久化或只靠内存布尔值，`catch`/`finally` 不全或重试条件永远不满足 | 抽屉关不掉/返回按钮失效、核对记录永远卡在待核对且无法退回、9 种弹窗出现「0 人」死确认 | 物资核对、活动名单、草稿提交、初审/终审编辑 |
| **S4** | **声明式 Overlay 桥（`open` state ↔ 命令式 controller）在关闭守卫拒绝时状态脱钩**：父组件先 `setOpen(false)`，守卫拒绝后组件仍在 DOM，之后 `setOpen(false)` 不再触发 effect | 预览抽屉变纯空白且「返回」永久失效、确认按钮点了无反应、保存成功后抽屉关不掉 | **系统性跨模块**（活动、物资、时长编辑、终审）——见第 2.4 条 |
| **S5** | **乐观锁/缓存/竞态恢复缺位**：409 无重新拉取入口、列表 `data` 与表单内部 `version` 不同步、深链参数用一次性 `handled` 吞掉、`requestBlob` 无超时预算、大串行队列拖慢全模块 | 删除/恢复/复制草稿后下一次保存必 409、深链跳错活动、下载永远转圈、全财务被慢 OCR 拖死 | 草稿列表、名单通知、深链跳转、财务 OCR、大导出 |

---

## 2. 主审逐行复核确认的重点问题（6 条铁证）

以下 6 条由主审在本次会话中**逐行打开对应源码核实**，非推测；可直接据此安排修复与测试。

### 2.1【P0】物资管理：生产 overview 投影漏字段，导致「归还」按钮全模块消失（病灶 S1）

- **用户影响**：管理员在 `/console/materials` 与出入库「借用归还」中，对所有已借出单看不到可用的「登记归还」入口，归还候选恒为空。线下已归还的实物无法由管理员主动核销。
- **代码证据（已逐行核对）**：
  1. 前端 `canReturn` 判定要求 `Boolean(application.assetCode)` 且 `returnProgress(application).outstanding > 0`（`public/app/console/materials-model.js:43-52`，经 `packages/shared` 转发到 Next）。
  2. 生产 overview 数据源 `lib/materials/production-workflow.js:132-137` 调用 `readOverview` 后 `projectOverview`（`:119-131`）只改写 `inventory/lowStock/thresholdNotices/stats`，**不重投影 `applications`**。
  3. 该 `applications` 来自 `server.js:3947` 的 `applicationSummary`（`server.js:3130-3142`），它只返回 `requestedAssetCode`，**没有 `assetCode`、也没有 `returnProgress/outstandingQuantity`**。
  4. 结果：`application.assetCode` 恒为 `undefined` → `canReturn` **恒 `false`**。
- **为什么测试没抓住**：测试预览服务器（`scripts/preview-materials.mjs`）走 `service.overview()` 完整投影，单测又把 `readOverview` mock 成完整对象——测试数据源与生产数据源不是同一个函数。
- **修复方向**：生产管理端 overview 的 `applications` 统一使用与 `service.overview()` 一致的完整投影（脱敏后含 `assetCode`、`checkoutQuantity`、`returnProgress` 等），并加一条「用生产 `getMaterialsOverview` 真实输出跑 `applicationActions`」的契约测试。

### 2.2【P0/P1】物资核对：先持久化 `processing:true` 再入账，失败留僵尸锁且要求逐字重输意见（病灶 S3）

- **代码证据（已逐行核对，`lib/materials/production-workflow.js:88-113`）**：
  - `:95` 若 `record.processing` 为真且非「同 actor + `action==='approve'` + `reviewNote === record.reviewNote`」，直接 409「由原审核人按原意见重试，不能退回或更换内容」。
  - `:98-100` 先把 `processing:true, processingActor, reviewNote` 落库，`:103-108` 才调 `performApplication`/`transaction`；**中间无 `try/finally`**，抛错后 `processing:true` 永久留在记录上，状态仍 `pending`。
  - `publicRecord` 剥掉了 `processingActor` 而保留 `processing`；前端抽屉 `review-drawer.tsx:45` 的 `note` 初值恒为 `''`、不读 `record.reviewNote`，且 `:64` 在 `processing` 时禁用 reject。
- **用户影响**：一旦入账中途报错（如超数量 409、资产停用 409、SeaTable 抖动超时），该记录**任何人都无法退回**；原审核人重新打开抽屉因 `note` 为空且不知要求一字不差而持续 409；若该借用单还有剩余未还，还会阻塞用户再次提交归还登记。
- **修复方向**：①入账用固定业务幂等键 `material-review:${hash(id)}`（代码已有 key）先查流水是否已入账，入账成功才标 `approved`；②仅在内存/锁内持有 `processing`，或失败回滚 `processing:false`；③前端在 `processing` 时预填 `note = record.reviewNote` 并提供「核查后放弃未入账登记」路径。

### 2.3【P0】Next 排班专项草稿没有任何日期/时段/工作内容编辑器，新建后 100% 无法提交（病灶 S1）

- **代码证据（已逐行核对）**：
  - 新建排班草稿种子只给 `bookingMode:'grouped'` 与空 `special:{dates:[],places:[]}`（`web/components/console/_activity/workspace.tsx:374-375`），未给 `work/date/deadline`。
  - 表单 `web/components/console/_activity/draft-form.tsx:957-966` 对 `special` 只渲染只读 `SpecialSummary` 和提示「由登记总表切片提供」；`:968` 岗位面板要求 `!special`；因此日期、时段、名额、工作内容全部不可编辑。
  - 提示所述的「登记总表切片」在分支判定里只接 `province-service/component-donation`，排班草稿根本进不去（排班草稿提示指向了一个它进不去的页面）。
  - 后端 `workspaceDraftErrors` 校验缺日期/时段/`work` → preview `errors` 非空 → `confirmDisabled`（`draft-form.tsx:791`）永久禁用「提交审核」。
- **用户影响**：在 Next 管理端新建「排班专项」草稿后，表单无任何自救控件，永远卡在草稿。
- **修复方向**：把原生 `specialScheduleEditor` 等价受控组件接入 `draft-form` 的 `special` 分支（写 `date/endDate/special.dates/places/work/cutoffMinutes`），或在工作区提供直达对应草稿编辑的跳转。

### 2.4【P1 系统性】声明式 Drawer 关闭被守卫拒绝后父组件 `open` 脱钩：预览变空白、确认键失效、保存成功关不掉（病灶 S4）

- **代码证据（已逐行核对）**：
  - 声明式桥 `web/components/ui/overlay/declarative.tsx:67-69`：父组件传 `open=false` 时调用 `controller.close()`；若守卫拒绝（返回 `closed=false`），只不清 `controllerRef`，**不会把父 state 修回 `true`**。
  - 后果链：React 的 `open` prop 已是 `false`，之后父组件再调 `setOpen(false)` 是相同 state，`useEffect([props.open])` 不重跑 → **程序再也无法关闭这个已打开的覆盖层**；而 body effect 仍用最新 props 渲染，数据已被清成 `null` → 空白内容。
  - 实锤调用点：草稿预览抽屉 `draft-form.tsx:1084-1095`（`beforeClose={() => !submittingRef.current}`，而「返回」按钮未 `disabled`，提交审核进行中点「返回」即 `setPreview(null)` 但关窗被拒 → **抽屉里纯空白，只剩失效的返回按钮**）。同型还波及名单拒绝抽屉（变「将为 0 人写入」死确认）、请假抽屉、初审编辑抽屉、终审明细抽屉、物资抽屉等十余处。
- **修复方向（一次修根，全模块受益）**：在 `declarative.tsx` 中，当 `controller.close()` resolve 为 `false` 时，立即回调 `props.onOpenChange(true)`（或在桥内维护受控回滚状态）使父组件 `open` 与真实可见状态恢复一致；同时预览「返回」按钮补 `disabled={submitting}` 作为双保险。修复时同步核对 `store.ts` 的 `onOpenChange` 回调方向，避免递归调用。

### 2.5【P1】退回时长初审检查 `finalHours.status` 写成 `'reviewing'`，实际终审状态是 `'review'`（病灶 S3/状态字典）

- **代码证据（已逐行核对）**：`lib/events/running-review.js:355` 写 `['reviewing','exported'].includes(c.finalHours?.status)`；而终审写入的状态是 `'review'`（`lib/events/final-hours.js:381`、`:399`）与 `'exported'`。全仓无人写 `'reviewing'`。
- **用户影响**：终审已经开始后，负责人仍可点「退回初审」使初审退回 `draft`；之后终审提交用旧 `FINAL:` 明细覆盖新初审或相互 409 卡死。
- **修复方向**：把 `'reviewing'` 改为 `'review'`（并抽共享常量枚举，禁止散落字符串字面量）；补一条「终审 status=review 时退回初审必 409」测试。

### 2.6【P1】原生登记项目「导出当前项目」必失败：`downloadFile` 先发 `HEAD`，后端只实现 `GET`（病灶 S3）

- **代码证据（已逐行核对）**：原生通用 `downloadFile` 第一步 `await request(path, {{ method: 'HEAD' }})`（`public/app/core/api.js:303`），HEAD 失败即抛错不触发下载；登记导出路由 `lib/events/special-registry-api.js:53` 条件为 `req.method==='GET'`，其余方法返回 405。
- **用户影响**：原生控制台中「省血液献血车 / 成分献血」登记项目点「导出当前项目」100% 提示导出失败（Next 版用 `requestBlob` GET 不受影响）。
- **修复方向**：后端该路由接受 `['GET','HEAD']`（HEAD 只返回表头与长度，与时长导出 `workflow-api.js:750` 既有写法一致），或原生导出改用不预发 HEAD 的下载路径。

---

## 3. 按「用户症状」速查矩阵（排障先看这张表）

| 你遇到的现象 | 最可能的已知根因（证据位置与明细库定位） | 优先阅读 |
| --- | --- | --- |
| **按钮根本不显示 / 某个业务动作消失** | ① 物资 `canReturn` 恒 false（§2.1）；② Next 排班草稿无编辑器（§2.3）；③ 超管 legacy 已结束「活动信息修改」进全禁用抽屉（明细库 A `P1-15`）；④ 超管核对入账按钮因缺 prop 不渲染（明细库 A `P2-09`）；⑤ Next 管理员中心多项超管工具未接线（明细库 B 管理员中心 5.1） | 明细库 A/B |
| **页面/抽屉整块空白** | ① 声明式 Drawer 关闭被拒后 `open` 脱钩 + 数据置空（§2.4）；② 深链参数不识别静默打开别的对象（跨域库 A7）；③ Next 与原生路由回退壳错配（各模块分册「双壳服务面」小节） | §2.4 + 跨域库 |
| **抽屉关不掉 / 确认键点了没反应 / 按钮永远转圈** | ① 声明式 Drawer 脱钩（§2.4）；② 10 个抽屉 `isBusy` 守卫读旧闭包 state（跨域库 b3 第一节）；③ `requestBlob` 下载无超时预算（跨域库 b3 第四节、`web/lib/api.ts:421`）；④ 保存 5xx 被误判「确定未写入」解锁重试或 `uncertain` 双失败锁死（明细库 A `P1-09` / 跨域库 A13） | 跨域库 b1/b3 |
| **「我没有权限」/ 403 / 权限误报** | ① `member` 活动负责人被投影 `consoleAccess=true` 但后端按 `session.role` 403（跨域库 A1）；② 财务 `financePermissions` 与 `consoleAccess` 组合死循环/入口互斥（跨域库 A2/A3/A4、明细库 B 财务 B-07/B-24）；③ 非 global 管理员点「时长待核对」待办 403（跨域库 A5）；④ 日历 `sharedEntry` 与 `/calendar` 接口 `canEnter` 不一致（跨域库 A6） | 跨域库 b1 |
| **导出失败 / 下载文件打不开** | ① 原生登记导出 HEAD 405（§2.6）；② 权限口径不一致：能看到批次却下载 PDF 403（明细库 B 财务 B-08）；③ 二进制导出返回 JSON 错误时前端处理或限流 429（明细库 B 财务 B-11、跨域库 b2 第五节） | §2.6 + 明细库 B |
| **删除/恢复/复制草稿后必 409 或残留旧卡片** | ① 删除草稿 `select('')` 不重拉 drafts（明细库 A `P1-01`）；② 保存不回写外壳 drafts，版本号停在旧值（`P1-02`/`P1-05`）；③ 「打开对应活动」把业务 `活动ID` 当 `_id` 传 query（`P1-04`）；④ 409 无重载入口重试永远失败（跨域库 A12） | 明细库 A 5.2 |
| **审核链卡死 / 环节推进不了** | ① 退回初审 `'reviewing'` 拼写（§2.5）；② 物资核对僵尸 `processing`（§2.2）；③ 批量负责人初审误走整表预览提交，只传子集必 409（明细库 A `P1-13`）；④ 财务草稿 approve/return 双键死锁、非南大 `separate` 部分终审滞留（明细库 B 财务 B-05/B-06）；⑤ 祝福审核先改态后入库可永久卡死、早安遗留修订不可审（明细库 A 模块：内建社区） | 明细库 A/B |
| **数据串号 / 新输入被旧数据覆盖 / 泄漏** | ① workflow-events 登出后缓存仍泄露报名数据、通知缓存被换号旧响应污染（跨域库 b3 第三节）；② 自动回填/重拉覆盖正在输入的表单或表单校验字段 `reviewing` 快照（跨域库 b3 第二节、明细库 A `P1-19`）；③ 深链第二次通知被 `handled` 锁吞掉（跨域库 A9） | 跨域库 b3 |
| **慢 / 卡死 / 全模块一起超时** | ① 财务全局单串行队列包住 OCR/慢读写 → 全财务饥饿且未执行写入报「写入待核对」（明细库 B 财务 B-01）；② `/analyze` 30s HTTP 预算 vs 45s 子进程超时，结果丢弃（明细库 B 财务 B-02）；③ 上传 15s 外部超时/30s 请求预算中断留下锁资产凭证（明细库 B 物资 B5）；④ 宣传导入持全局写锁超时仍传孤儿封面（明细库 A 宣传 C 节） | 明细库 B |

---

## 4. 模块风险记分牌与独立审计发现补充

下表汇总各底稿报告自评的最高风险条目（括号内编号可在对应明细册中直接搜索定位；标 ★ 表示与第 2 章人工复核项重合或被多个专项独立交叉命中）：

| 模块 | 底稿条目数 | 代表性高危问题（明细库内检索编号/关键词） | 明细位置 |
| --- | --- | --- | --- |
| 活动管理 | P0×1、P1×20（19 确认+1 疑点）、P2×15 | ★P0-01 排班草稿无编辑器；★P1-10 声明式抽屉脱钩；P1-01/02/05 草稿删除保存恢复后列表与版本失同步；P1-08 请假通过漏改 `报名状态`；P1-12 签到照片 `FormData` 强设 `image/*` 必 400；P1-14 常态排班信息修改清空 `通知草稿`；P1-19 `refreshPeople` 删人窗口点保存 403 | [明细库 A](CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md)（模块：活动管理） |
| 时长排班日历 | 15 项（3 档） | 批量初审误走整表提交致子集 409（与 `P1-13` 交叉）；`hours-sync` 面板在 Next 无入口致修订阻塞；分类统计/回收站点击视图不更新；`volunteers` 非 global 403；批量邮件非 global 静默失败 | [明细库 A](CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md)（模块：时长、排班与活动日历） |
| 宣传与展示维护 | 32 项（A–E 五类） | 微信封面恒名 `0.jpg` 互覆；提取导入持全局写锁超时仍传孤儿封面阻塞审核；附件接口 20 次/时/IP 桶致直传确认 429；投稿列表截前 60 条且看板抽屉丢正文附件；上架列缺迁移与投影 | [明细库 A](CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md)（模块：宣传管理与展示维护） |
| 内建留言照片 | 26 项 | 祝福审核先改态后入库可永久卡死；早安遗留修订无法审核；举报截 60 条老件不可达；挚友祝福跨天不可补发；无登记黑名单 UI 不可解封；成员查询传脱敏名必 404；邮件失败误报已通知；照片墙纯静态仅需登录免 scope | [明细库 A](CONSOLE-MODULE-BUGS-ACTIVITY-2027-01-02.md)（模块：内建管理） |
| 物资出入库场地 | B1–B17 等 | ★B1 `assetCode` 缺失致归还未入口；B2 场地 Next 双端占位页（**条件性 P0**，取决于线上 nginx 是否切到 Next——需对照服务器 `/etc/nginx/njuredcross-migrated-paths.conf` 与 portal-paths.conf 现场确认）；★B3 全损归还 400；★B4 僵尸 `processing`；B5 上传 30s 预算中断锁资产；B6 `reconcile` 时间串比对失败换键重扣库存；B8 审批不走业务锁；B16 `data` 权限可绕写物资登记表 | [明细库 B](CONSOLE-MODULE-BUGS-OPS-2027-01-02.md)（模块：物资） |
| 财务管理 | B-01～B-29（29 项） | B-01 全局串行队列拖垮全财务+误报写入待核对；B-02 OCR 30s/45s 预算冲突丢结果；B-03 OCR 失败无重试；B-05 活动草稿双键死锁；B-06 `separate` 部分终审永卡 `final_pending`；★B-07 无 `financePermissions` 管理员 403；★B-08 `payment` 能看列表不能看 PDF；B-09 编辑字段不重置核对勾选 | [明细库 B](CONSOLE-MODULE-BUGS-OPS-2027-01-02.md)（模块：财务） |
| 总览反馈助手 Chrome | 28 项 | Agent 创建/确认后 `taskRef` 未同步致自动链断、带入活动参数被忽略；反馈抽屉取消卡死、同方案重发被邮件幂等吞却报已发送；深链丢参跳错；看板漏审批待办且缓存不失效；全局 100 任务上限可致全员无法新建 | [明细库 B](CONSOLE-MODULE-BUGS-OPS-2027-01-02.md)（模块：总览） |
| 管理员中心设置审计 | 37 项 | Next 超管工具禁用未接线；角色保存 409 必重复失败、缺 `events` 卡全批保存；脚本改角色漏写权限列致零模块权限；审计操作人筛选与分页失效；审计标签仍回退「其他操作」（注意：是「其他操作」中文回退，与早期英文 other 不同，见明细说明）；时长审计丢 reason；误发风险点在业务通知按钮与过时 smoke 脚本而非模板预览 | [明细库 B](CONSOLE-MODULE-BUGS-OPS-2027-01-02.md)（模块：管理员中心） |
| 跨域专项（权限/状态机/竞态） | 20 + 17 + 17 条 | 见第 3 章症状矩阵与 §2.4/§2.5/§2.6 | [跨域明细库](CONSOLE-CROSS-BUGS-2027-01-02.md) |

> **现场核验提示（两条依赖运行时的事实）**：①场地借用占位页（B2）与照片墙口径、双壳路由是否在**当前生产**生效，取决于服务器 `/etc/nginx/njuredcross-migrated-paths.conf` 与 `njuredcross-portal-paths.conf` 的实际 map（仓库 `migrated-paths.conf` 出厂为空，生产由 Owner 配置）。②财务/物资限流桶（20 次/时/IP、1 小时 120 次）在生产 nginx 限流之下是否放大，需结合现网日志判断。

---

## 5. 已排除误报与「确认无问题」复核（防止重复报假警）

审计代理在自查阶段专门核对了若干「看起来像 bug、实际为设计或已修」的点。以下内容节录自各专项底稿：

### 权限与异步区域专项：已核验排除的误报

#### 已修复项复核与误报排除说明

1. **预览页签/草稿分支高度塌陷（51f4d1e7 等）**：`console-activity.css` 嵌套伸缩已修，**不重复报告塌陷**。但 51f4d1e7 把徽章改为 `saved` 基线后，`dirty`/离开守卫仍读 `pristine`，**该残留基线分裂另列为 A16**。
2. **报名截止后导出被隐藏（eb77de2a）**：已核验 `public/app/shared/registration-capabilities.js:3` 的 `exportRegistration` 恒为 `true`（仅受管理权限控制），且 `running-detail.tsx:728-730` 在 `canManageRegistration` 下提供 `RegistrationDownloadButton`，`workflow-api.js:384-390` 导出端点按 `assertEvent` 授权而非按报名期截止。**无残留，不报。**
3. **删岗后名单/回退校验（7b9237ad）**：最新 main 已包含，**不报**。
4. **原生（`public/app`）同源的代码不等于无缺陷**：部分条目在原生层就已存在（条目内会注明），但因同一后端/路由契约与 React 入口共同触发，仍按当前代码逻辑造成的用户后果如实报告。
5. **明确核验过、未列为缺陷的点**（避免误报误导后续修复）：
   - `useAsyncRegion` 的 `load` 引用变化**不会**导致死循环刷新：`loadRef` 在 effect 中更新，`reload` 为 `useCallback(..., [])`（`web/components/ui/async-region.tsx:60-65,86,94-96`）。其另一面是 `load` 变化本身不会自动重取，但抽查的高风险调用点均有外部保障：`DataDetail` 以 `key={table.name}` 重挂（`_ops/data-view.tsx:216`）、详情以 `key={row.id}` 重挂（`_activity/workspace.tsx:629-630`）、审核人名单在 `resolvedCategory` 变化时显式 `reloadAssignees()`（`_outreach/pipeline/review-drawer.tsx:109-112`）。
   - 非 401/403 的刷新失败在已有数据时会保留数据并追加 `refreshError` + 重试（`async-region.tsx:82-84,115-119`；`OpsRegion` 同逻辑 `_ops/ops-bits.tsx:93-103`）。
   - `DataTable` 的 `buildRowAction` 单元格已阻断点击与 `keydown` 冒泡（`web/components/ui/data-table.tsx:441-448`）；物资「登记出库」列也自行包裹了 `onClick`/`onKeyDown` 的 `stopPropagation`（`_materials/applications/regions.tsx:286-292`）；`prune` 在选中集未变时返回原 `Set` 引用，不会触发选中死循环（`data-table.tsx:143-153`）。
   - 两步提交 `confirmPreview` → `submit` 使用同一 `expectedVersion` 合法：后端 `confirmPreview` 仅写 `preview` 字段，传入 `row.version` 做 CAS 且补丁不递增 `version`（`lib/events/workspace-drafts.js:91-95`）。

### 状态机与缓存专项：已重点核查、未发现缺陷的相邻点

#### 已重点核查、未发现对应缺陷的相邻点（避免后续重复误报）

1. **正常写后的服务端表级缓存失效（带表名的 `workflowRows`/`scopedRows`/`eventRows`）**：`trackClient`（`lib/cache/write-tracker.js:43-72`）在 `updateRow/appendRow/batchUpdateRows/batchAppendRows/deleteRow` 完成前序 `.then` 中同步调用 `invalidateWrittenSnapshots` → `invalidateDisplayReads([table])`，且 `displayRead` 在写请求中走请求级 `requestReads`（`display-reads.js:117-118`）按 `entry.tables` 清理；主流程写后鉴权与写内重读直读权威源，未发现主流名单/终审写入因服务端表标签写错而持续脏读（问题集中在第 13 条的 `tables=[]` 调用与第 10 条的浏览器缓存）。
2. **`requestBlob` 下载错误解析**：报名导出 `registration-export`、时长模板 `running-template`、最终表下载 `final-hours-download` 使用 `requestBlob`，在 `!response.ok` 时解析 JSON 错误并抛 `ApiError`，不会把 JSON 错误存成 Excel（第 16、17 条仅涉及仍使用 `downloadFile` 或裸 `<a>` 的路径）。
3. **并发重复入账与重复提交的后端防重**：时长入账幂等键 `SERVICE:`/`FINAL:`/`RUNNING:`、最终表导出 `finalHours.requestToken` 幂等分支（`final-hours.js:482`）、草稿提交 claim + 原子 CAS（`workspace-submissions.js:53-68`）、补录 `requestId` 指纹核对（`manual-hours.js:49-73` 与 `activity-lifecycle-store.js:70-73`）均能阻止重复建单/重复累加；相关缺陷主要在前端 409/409-uncertain 后的恢复体验（第 7、8、9、10、11 条）。
4. **CSRF 与 Origin 组合安全性**：workflow 所有 mutating 路由（含 `workspace-drafts`、`/portal/workflow` 学生端）在 `lib/events/workflow-api.js:175-176` 统一校验 `requireCsrf`（先于 `workspaceDraftRoutes` 分发），配合 `SameSite=Lax; HttpOnly` 会话 Cookie（`server.js:4215`）未发现 CSRF 绕过；Origin 校验问题仅为特定反代/端口形态下的误拦截（第 14 条）。
5. **`synchronizeHours` 不在 `serial` 内是刻意设计且受独立租约保护**：`hours-posting.js:132-164` 有 `active` 单飞、`store.acquire(owner)` 跨进程租约/心跳，且按人分组通过 `withGroup`（`writeHours`）进队列，不属于无保护并发写。

### 竞态与弹窗专项：已核查并排除的常见嫌疑

#### 已核查并排除的常见嫌疑（避免后续重复误报）

以下点已实际读代码核实，**不属于缺陷**，未计入上面 17 条：

1. **上传无超时导致永久 busy**：`web/lib/upload.ts:109,123` XHR 上传已设 `xhr.timeout = timeoutMs`（默认 `UPLOAD_TIMEOUT_MS`）并注册 `timeout`/`error`/`abort` reject（`:139-142`），`signal` 中止会调 `xhr.abort()`（`:185`），`location`/`submit` 等上传按钮 busy 由 `finally` 复位。无 fetch 上传裸奔问题。
2. **`useAsyncRegion` 乱序响应覆盖与骨架闪烁**：`web/components/ui/async-region.tsx:68,72,76` 有 `sequence` 序号守卫丢弃旧响应，且 `:112` 骨架只在 `loading && !loaded` 出现，已有数据刷新失败走 `refreshError` 保留旧数据，符合 NOTES §3 契约（本报告指出的问题是它**从不主动**在 `load`/`lazy=true` 变化时失效，而非乱序保护失效）。其 `useEffect` 加载若抛错均在内部 `try/catch` 捕获并转 `ErrorState`。
3. **活动工作区/工时班次详情切换复用旧组件**：`web/components/console/_activity/workspace.tsx:629-631` `<ActivityDetail key={row.id}>` 与 `workflow-events-view.tsx:660,668,693,698` `<ShiftDetail key={...id}>` 均已按对象 id 加 `key`；`_materials/subroutes/review-queue.tsx:95` `<ReviewDrawer key={selected.id}>` 与 `flows-region.tsx:380` `<FlowReviewDrawer key={review.id}>` 也都加了 key。因此详情区跨活动 `useAsyncRegion` 不会原地复用旧实例。
4. **防抖 timer 卸载未清**：AST 扫描所有 `useEffect` 内 `setTimeout`/`setInterval` 未发现缺少 `clearTimeout`/`clearInterval` cleanup 的实例；自研 ref debounce（`service-records.tsx:241-245`、`registry-detail.tsx:131-136`、`console-nav.tsx:81` `useEffect(() => stop, [stop])`、`community-birthday.tsx:103-106`）均有卸载清理。`workflow-events` 60s 轮询（`workflow-events-view.tsx:348-363`）检查 `document.hidden`、`submittingRef`、`mutationsRef`、全局 `getOverlaySnapshot().length` 与焦点在表单控件上，不会在抽屉草稿打开时刷新覆盖表单。
5. **`useUncertainAction` / `ActivityRemovalDialog` / `CreateActivityDialog` 在 `pending` 非空时禁止关闭**：这是 `removal-dialog.tsx:17` 明确声明的原生 parity 不变量（§5.3：不确定写入结果必须先用同一 `requestId` 核对，禁止未核对直接关窗丢失核对上下文），`run` 有 `finally { setBusy(false) }`（`uncertain-action.ts:83-85`），核对成功路径先清 ref 再关（`removal-dialog.tsx:146`）。不按“关不掉 bug”处理。
6. **物资三抽屉（transaction / availability / fulfilment）成功后留在打开态本身**：符合 NOTES §11.30 明示的设计（展示回执）；本报告 #4 指出的只是它们**随后关闭回执时**误弹脏确认，不是要求去掉回执页。
7. **Button 组件异步 onClick busy**：`web/components/ui/button.tsx:85-95` 内部用 `Promise.resolve(result).catch(...).finally(...)` 复位 `busyRef`/`busy`，调用方 `onClick` 返回 Promise 时按钮自身 busy 总能复位；会永久 busy 的都是像 #14 那样**Promise 本身因无超时永不 settle** 的上游问题，或组件自管 `loading`/`disabled`（如 #14 的 `pending` 状态）未复位。`Button` 对 `loading` 态键盘重复点击在 `handleClick:80-83` 用 `event.preventDefault()` 拦截，可阻断隐式 form submit。

---

## 6. 修复路线图与必补测试矩阵

### 6.1 建议修复顺序（按「止损 / 根因杠杆」而非按模块平推）

| 阶段 | 目标 | 包含条目 | 为什么先修 / 注意 |
| --- | --- | --- | --- |
| **Phase 0（立即止血，1–2 天）** | 恢复直接丢失的核心功能，改动小、可单测 | §2.1 物资 overview 投影对齐；§2.5 `'reviewing'→'review'`；§2.6 登记导出支持 `HEAD`；明细库 A 签到照片 Content-Type（`P1-12`）；明细库 A 批量初审子集语义（`P1-13`） | 每条都能配纯后端/纯函数测试，**不要夹带 UI 重构**；验收用「生产真实 overview 函数输出」跑测试 |
| **Phase 1（弹窗根因与死锁，1–2 天）** | 一次性修 Overlay 声明式桥与 busy 守卫，消除十余处空白/死确认 | §2.4 `declarative.tsx` 关闭被拒回调 `onOpenChange(true)`；跨域库 b3 的 10 处 `isBusy` 闭包守卫改 ref；`requestBlob` 增加可取消/超时选项 | 先跑既有 overlay 契约测试与 Storybook/浏览器 spec，补「守卫拒绝后父 state 仍 true」与「保存成功关窗」两条回归测试 |
| **Phase 2（数据一致性与乐观锁，3–5 天）** | 消除保存/删除/恢复后的 409 链与草稿丢字段 | 明细库 A `P1-01/02/05/06/07`（drafts 状态与 `version` 同步）；跨域库 A12（409 重载入口）；物资 B4 僵尸 `processing` 恢复与 B6 幂等 `reconcile` 比对 | 涉及真实业务表写语义，**先用合成预览/`workflow` 内存测试验证**，不在生产业务表试写（AGENTS.md 红线） |
| **Phase 3（权限模型统一，3–5 天）** | 收敛 `consoleAccess`/`role`/`financePermissions`/`describe` 口径 | 跨域库 A1–A6；明细库 B 财务 B-07/B-24；日历 `canEnter`；`sharedEntry` | 需要产品确认「谁能进哪个页面」后一次改全前后端 gate 与本手册 §3 表，补四种角色矩阵 spec |
| **Phase 4（字段与双壳迁移补齐，排期迭代）** | 排班专项编辑器、场地借用 Next 实现、财务包与超管工具接线 | §2.3 `P0-01`；B2 场地 Next 迁移；明细库 B 财务 B-10、管理员中心超管工具 | 属功能补齐而非纯 bug 修复，与 Owner 确认优先级（场地借用此前待定开放节奏）；上线前同步服务器 nginx map 与 `WEB_ENDPOINTS` |
| **Phase 5（队列与限流治理，迭代）** | 财务 OCR 与慢任务隔离队列、预算对齐 | 明细库 B 财务 B-01/B-02/B-11/B-12；物资 B5 上传超时恢复；宣传导入写锁 | 改动后台队列与限流需同步走 `observer.dependency` 观测与审计，验证超时/脱敏 |

### 6.2 修复任何条目时必须补齐的测试类型

1. **生产数据源契约测试**：凡「测试 mock 完整数据而生产传简化投影」类 bug（如 §2.1），测试必须直接调用生产的 `overview`/投影函数，再喂给共享 `canXxx` 判定断言布尔值。
2. **状态字典常量测试**：凡字符串状态比较（`review`/`reviewing` 等），抽 `as const` 常量集合并加「写入状态 ⊆ 允许集合」测试，禁止裸字符串字面量散落。
3. **「失败路径用户仍可操作」测试**：不只测成功路径——对每个抽屉/表单模拟接口 409、500、网络中断各一次，断言：`busy` 复位、抽屉能关（或按预期保留草稿）、错误 `Notice` 可见且有重试/返回按钮。
4. **双壳一致性测试**：业务语义改动必须同时跑原生壳与 Next 面的断言；浏览器 spec 默认只覆盖原生预览（`preview-workflow.mjs`），Next 专属组件需用 `check:web` + Next dev 实测或组件测试。
5. **缓存失效断言**：写后立刻 GET 断言返回新值（覆盖 `isDisplayRequest` 与表 tag 匹配，详见手册 §5.2）。

---

## 7. 如何配合契约手册使用本报告

- **开发者/AI 修某模块前**：先读契约手册总纲（[链接](../docs/console-functions-contracts.md)）与该模块契约分册（手册第 6 章有全部链接），确认目标按钮的真实 API 与后端 `assert*` 门槛，再在对应明细册搜索问题编号按「建议修复 + 防回归测试建议」动手，**修完后回写删除/标记该条目已解决并更新契约表对应行**。
- **台账状态维护**：建议每次修复一批，在本报告第 4 章表格中标注「已修 commit SHA」，避免多名协作者用 AI 重复修同一个问题产生冲突。
