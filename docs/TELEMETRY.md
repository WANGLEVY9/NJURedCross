# 链路观测与保留策略

平台沿用浏览器上报、Nginx timing 日志和应用结构化日志。部署初期用这些现有组件排查，不另起采集服务。结构化记录描述操作类型、耗时、结果和关联号，禁止保存业务数据本身。

| 环节 | 可查证据 | 关联方式 |
| --- | --- | --- |
| 浏览器加载 | 会话等待、页面模块、渲染、挂载、导航、慢静态资源、图片预览解码 | 脱敏路由、阶段、时间窗口。`render` 计到页面返回结构，`paint` 计到视图挂载完成；导航结束表示页面结构已挂载，异步数据仍看对应 API |
| 浏览器请求 | JSON、二进制响应、XHR 上传、超时与中断 | 同源请求用 `clientTrace` 和返回的 `X-Request-ID`。直传云盘只上报固定类别和结果 |
| Nginx | 请求总耗时、上游耗时、连接耗时、状态、字节数 | 有上游响应时用 `requestId`，静态资源另按类别和时间排查 |
| 应用 | 每条 HTTP 请求、结果、用时、中断和依赖数量 | `requestId` 同时是服务端 Trace ID |
| 数据流转 | 已接入适配器的 NJUTable、邮件、云盘、存储和队列等待 | `traceId`、`spanId`、`parentSpanId`。并行依赖耗时可能重叠 |
| 后台任务 | 已包裹的同步、对账和投递任务及其依赖 | 无 HTTP 上下文时，顶层任务生成独立 Trace ID |

浏览器连续上报上限为每标签每分钟 20 条，低于 1 秒的成功记录抽样 5%，慢请求和失败优先进入发送条件。整个应用每分钟最多写 10,000 条结构化记录，runtime 记录包含丢弃数量。浏览器记录标记为不可信，仅用于诊断。禁止记录完整 URL、查询字符串、Cookie、凭据、正文、学号、姓名、文件名、SQL 和第三方错误原文。禁止用浏览器自报结果决定业务状态。

浏览器 Resource Timing 只能看到浏览器给出的已完成资源记录。目前按时间和类别诊断静态资源，不能精确拼成单条 API Trace。SPA 导航与其后发起的请求、历史裸调用、原生下载和未接入适配器的调用仍有覆盖缺口。排障时若没有关联号，可先用窄时间窗口比对路由类别，再为确认缺少的环节补固定阶段。

## 日志存储

应用的 `LogNamespace=njuredcross` 把后续应用日志写到独立 journal。配置为目标保留 7 天、总量上限 256 MiB、单文件上限 32 MiB、每天滚动。空间压力可能提前淘汰旧归档，当前写入文件的轮转会影响实际回收时点。生效后用 `journalctl --namespace=njuredcross` 读新日志。此前共享 journal 中的记录按主机原策略回收，Nginx timing 日志沿用每日轮转和 14 份保留。业务审计与持久化任务数据库不使用此清理策略。

首次安装将仓库的 `ops/systemd/journald@njuredcross.conf` 和 `ops/systemd/njuredcross.service.d/telemetry.conf` 分别放入 `/etc/systemd/` 和该服务的 drop-in 目录。执行 `systemctl daemon-reload` 后随下一次应用发布重启生效。通过 `systemctl show njuredcross -p LogNamespace`、`systemctl is-active systemd-journald@njuredcross` 和下列有界查询核验。回滚时移除该 drop-in、重新加载 systemd，并随发布重启；仍可按 namespace 查询已保留日志。

```sh
ssh njuredcross "timeout -k 2 10 journalctl --namespace=njuredcross -u njuredcross --since '15 minutes ago' -n 2000 -o cat --no-pager" | node scripts/summarize-telemetry.mjs
ssh njuredcross "timeout -k 2 10 journalctl --namespace=njuredcross -u njuredcross --since '15 minutes ago' -n 2000 -o cat --no-pager" | node scripts/inspect-telemetry-trace.mjs <UUID>
```

## 按 Trace ID 收敛长尾

`npm run correlate:telemetry-traces -- 1000 20` 从 stdin 读取同一批脱敏日志，输出最慢 trace、按路由聚合的瓶颈、按 `service/operation` 聚合的独占耗时热点。参数是最小链路耗时（毫秒）与返回条数；`scripts/inspect-production-performance.sh` 已自动追加这一段。拿到可疑 `traceId` 后，再用 `scripts/inspect-telemetry-trace.mjs <UUID>` 查看单条链路的时序记录。

发布包只包含 `server.js`、`lib/*.js`、`public/*`，诊断工具保留在仓库 `scripts/`，不会部署到生产运行树。`ssh njuredcross-diag` 用于核对发布记录、服务状态与脱敏后的聚合摘要；它不输出原始结构化遥测行，因此不能直接把该报告交给关联工具。按 `traceId` 收敛时，在已检出的仓库中对同一批原始日志运行 `journalctl ... -o cat | npm run correlate:telemetry-traces -- 1000 20`，或把有界原始日志拉回本机后从 stdin 交给该命令；分析器只解析白名单结构化记录，自动跳过非遥测文本。

分析器把 `time` 视为 span 结束时间，以 `time - durationMs` 还原区间，并用 `spanId/parentSpanId` 还原父子关系。`coveredMs` 是服务端依赖区间并集，`observedCoveredMs` 同时纳入浏览器记录，`uncoveredMs` 是两者都不覆盖的请求时间（业务计算、等待 I/O 或尚未观测的阶段）；`overlapMs` 是并发或父子依赖重复区间，`longestChainMs` 是最长父子关键路径。`exclusiveSpans` 用父 span 耗时减去子 span 区间并集，避免把嵌套 SeaTable 读取重复计入父阶段；`parallelMs` 只描述顶层串行窗口之外的子依赖重叠。浏览器记录标记为不可信，仅用于解释客户端等待，不参与服务端关键路径。

排障顺序：先看 `slowestTraces` 的 `route` 与 `http.durationMs`，再用 `uncoveredMs` 判断是否需要补观测阶段，用 `exclusiveSpans` 与 `criticalSpans` 判断优先优化的外部 I/O 或锁内读取，最后把 `traceId` 传给 `scripts/inspect-telemetry-trace.mjs`；该命令同时输出同一套 `analysis` 摘要与精简时序记录。不要把 `dependencyMs` 或所有 `durationMs` 直接相加：并发依赖会重叠，父子 span 会重复计数。输出只含 trace ID、脱敏路由、固定阶段名和数值，不回显原始日志行、URL、查询参数、正文或账号标识。

## 新增及改动的质量门禁

- 新增接口经统一 HTTP 入口。前端复用 `request`、`requestBlob` 或已观测的上传入口。外部 HTTP、数据库和后台任务使用已有依赖适配器或 `observer.dependency`，计时覆盖实际消费响应的阶段。
- 对会影响用户等待的新阶段使用固定名称。和接口行为一起验证成功、失败，适用时验证超时或取消。对外上报字段必须脱敏并可关联。重复刷新、页面切换和后台并发时核对记录量。
- CI 拦截已识别的新增裸传输调用，并运行真实 HTTP 上报边界、关联、限额和脱敏测试。这些检查进入发布质量门禁。现有历史例外有固定数量上限，新增覆盖由代码审查核对测试和阶段定义。自动检查不能判断业务语义是否完整，新增或改动的链路需在变更说明中列出对应验证。

## 报名页个人资料读取诊断

`GET /api/portal/workflow/me` 将非预期内部错误分为固定阶段：
`workflow_member_initialize_failed`（业务服务初始化）、
`workflow_member_account_failed`（账号及资料资格核验）、
`workflow_member_data_failed`（业务数据读取）、
`workflow_member_attendance_failed`（签到申请读取）、
`workflow_member_projection_failed`（个人报名与时长汇总）。
响应仍为失败，不以空资料或空报名记录冒充成功；已有权限拒绝、外部服务错误及取消语义保持不变。
可选会级时长失败仍仅设置 `hoursUnavailable`，观测操作为 `member-hours`。
各阶段使用统一依赖观测，操作名为 `member-<阶段>`，不记录账号、学号、原始异常或业务内容。
浏览器网络面板中的响应 `code` 与响应头 `X-Request-ID` 可用于定位阶段及关联服务端观测。

## 首页缩略图

`GET` 和 `HEAD /api/public/home-images/…` 按 `/api/public/home-images/:id` 聚合。仅接受已登记的尺寸和版本。
原图下载走 `external/request` 和 `external/headers`，读取本地授权原图走 `content/read`，缩放编码走 `content/generate`。
封面下载预算为 3 秒。同一封面的并发请求共享下载，不同尺寸分别编码并缓存。失败返回不可缓存的 503，
页面可回退原图，下一次读取可重试。观测不保存原图链接、文件名、请求参数、照片和上游错误正文。

## 影像库预览

`GET /api/public/media/:id/preview` 复用统一 HTTP、NJU Box 下载和 `content/generate` 图片处理观测。
浏览器通过 `requestBlob` 记录 `binary` 阶段（含 `clientTrace` 与 `X-Request-ID`），
另在固定 `/photos` 路由记录 `image` 阶段，覆盖预览传输和解码完成、失败、12 秒超时及关闭取消。
图片阶段不包含文件名、云盘路径、原图链接、照片 ID 或账号信息。
缩略图仅对真实 404 做负缓存，网络故障与超时保留失败语义并允许后续重试。
