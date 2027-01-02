# 部署、回滚与运行维护

## 发布单位

以明确 Git 提交和文件清单为发布单位，记录配置版本、Node/npm 版本、lockfile、表结构版本与静态资源哈希。源码、环境配置和数据迁移独立管理。

## 运行拓扑

| 项目 | 值 |
| --- | --- |
| 运行目录 | `/opt/njuredcross` |
| 服务 | `njuredcross.service`（systemd） |
| 反向代理 | Nginx，终止 HTTPS |
| 发布记录 | `/var/lib/njuredcross-deploy/release.json` |
| 照片目录 | `/var/lib/njuredcross-evidence` |
| 运行状态目录 | `.write-state`（邮件、物资、写锁、`jobs.sqlite` 队列） |

当前典型环境为单个 Node.js 服务、systemd 和 HTTPS 反向代理。完整 Node 服务默认监听所有网卡，部署时通过防火墙/代理限制直接访问；仅界面 preview 绑定回环。身份使用私有 Base，生产设置 `NODE_ENV=production`，启用 HTTPS/Secure Cookie。

判断运行版本以 `release.json` 为准，它记录提交号、变更文件与全部运行文件哈希。服务器上的 Git HEAD 单独不足以证明运行代码版本：运行目录由发布树复制加增量更新而来，HEAD 只反映历史部署动作。核对时把 `release.json` 与运行文件哈希一起看。

### 发布期间的请求缓冲（2026-10-28）

生产 Nginx 的 `njuredcross_app` 上游现为 `127.0.0.1:3001`，由独立的
`njuredcross-deploy-bridge.service` 透传到原单实例 Node 的 `127.0.0.1:3000`。
桥接进程只转发 HTTP，不加载业务模块、不运行后台任务、不重试业务请求。
Cookie、CSRF、原请求体和 Nginx 提供的客户端头保持传递。

发布接收器若检测到已安装的
`/usr/local/lib/njuredcross/deploy-bridge-control.mjs`，后端重启前先等待在途请求
完成，再暂停转发；新请求在桥接层等待，已断开的请求不再提交给后端。新进程
连续两次返回有效页面后才释放等待请求，然后执行原有公开页面和文件哈希核验。
失败回滚同样经过暂停、恢复旧代码、重启和恢复转发。忙碌时最多等待 60 秒以
取得空闲时刻，未取得则停止发布并保留运行进程，不强行截断进行中的请求。

**就绪窗口与「必须放行」（2026-11-14 事故后定稿）**：`resume` 等待后端就绪的
上限是 180 秒（`NJRC_BRIDGE_READY_TIMEOUT_MS` 可覆盖），而不是最初的 10 秒；
等不到也**一定**发送 `/resume`，让请求打到真实后端（502 或正常响应），并在
stdout 回执里给 `"ready": false` 与原因。此前 10 秒窗口超时后故意保持 paused，
结果 1 GiB 实例冷启动稍慢就变成全站 503 `Deployment wait exceeded`，回滚调的是
同一个 `resume`，连自动恢复都没有。`resume` 只在控制套接字本身打不通时才失败。

发布接收器同时保证：任何退出路径（成功、失败、回滚失败）都不会把队列留在暂停
状态；失败路径若再次 `resume` 仍失败，只告警不掩盖原始错误。

缓冲最多 256 个请求，每个最多等待 12 秒；持续故障或超出容量仍会明确失败，
不能把此机制解释为任意故障下都不会报错。发布验收同时记录连续探测的状态、
最大等待时间、回滚结果与运行版本，不能只看推送成功。

### 两类健康检查各管什么

发布回执把「文件已就位」和「健康检查未过」分开记账，避免拿出口抖动当代码故障：

| 检查 | 目标 | 失败后果 |
|---|---|---|
| `localHealth` | `systemctl is-active` + `http://127.0.0.1:3000` 的 9 个路由，5 次重试 | 硬失败，回滚到上一版 |
| `publicHealth` | `https://njuredcross.cn` 的同 9 个路由，2 次重试 | 仅告警，保留已通过哈希与本地核验的版本 |

回执字段为 `deployedCommit / changedFiles / removedFiles / verifiedFiles /
restarted / bridgeReady / localHealth / publicHealth / backup`。`bridgeReady:false`
表示后端启动慢但队列已放行；`publicHealth:false` 表示版本本身没问题、公网链路
（DNS/TLS/nginx/桥接）待查——回滚代码修不好这些，所以不再因此回滚。

外部安装文件独立于运行源码包，须备份后由维护者安装：

- `scripts/deploy-bridge.mjs`、`scripts/deploy-bridge-control.mjs` →
  `/usr/local/lib/njuredcross/`。
- `ops/systemd/njuredcross-deploy-bridge.service` → `/etc/systemd/system/`。
- 同步安装本仓库 `scripts/receive-release.py` 为现有发布接收器。

**这三个文件不在发布包里，改完仓库代码不会自动上线**，必须由 Owner 在服务器上
手工覆盖。改 `deploy-bridge-control.mjs` 或 `receive-release.py` 后执行（两者都是
每次调用时重新读取，不需要重启任何服务）：

Next.js 兄弟服务（strangler 迁移）的接收器白名单、重启逻辑、健康清单与
nginx/systemd 安装补丁见 [发布接收器 strangler 迁移补丁](../scripts/receiver-migration.md)；
同样只能由 Owner 手工安装，CI 不会替它上线。

```sh
scp scripts/receive-release.py scripts/deploy-bridge-control.mjs root@47.82.5.176:/tmp/
ssh root@47.82.5.176 'install -m 0755 /tmp/receive-release.py /usr/local/sbin/njuredcross-ci-deploy.py && \
  install -m 0644 /tmp/deploy-bridge-control.mjs /usr/local/lib/njuredcross/deploy-bridge-control.mjs && \
  node /usr/local/lib/njuredcross/deploy-bridge-control.mjs status'
```

两个文件的安装顺序不影响安全：新控制脚本配旧接收器时，`resume` 同样强制放行；
新接收器配旧控制脚本时，回执里只是没有 `ready` 字段（记为 `null`）。
改动 `deploy-bridge.mjs` 才需要 `systemctl restart njuredcross-deploy-bridge`，
那会让 Nginx 上游短暂 502，须安排窗口。

先启动桥接服务并验证 3001 转发正常，再 `nginx -t` 和平滑 reload 切换上游。
控制通道是私有目录下的 `bridge.sock`（0600），不通过公网 HTTP 暴露；可用
`node /usr/local/lib/njuredcross/deploy-bridge-control.mjs status` 查看状态。
不要在暂停状态或 Nginx 仍指向 3001 时停止桥接服务。需要撤回桥接配置时先确认
原后端健康、恢复转发，将 Nginx 上游恢复 3000 并平滑 reload，等待旧连接结束后
才停桥接服务；恢复旧接收器会失去发布缓冲能力。

隔离验收覆盖首次上游切换和 10 次后端重启：720 次 HTTP 请求无错误，360 次模拟
写入无重复，最长等待约 1 秒；另有单元测试覆盖原始鉴权头、断开取消、忙碌拒绝
切换以及失败不重放。合成数据只写隔离临时文件，不进入真实业务表。

`/api/health` 受保护：匿名访问返回 401 是接口边界，判断服务是否可用请连同 `systemctl status` 与页面实际响应一起看。

## 发布流程

1. 选定提交，记录服务器当前文件和差异，备份配置、待替换文件及必要数据。
2. 使用匹配的 Node 版本和 `npm ci --ignore-scripts`，完成 `verify` 和依赖审计。
3. 在隔离环境核验 SMTP、SeaTable、NJUBox 与业务流程；依赖重大升级尤其需要集成验证。
4. 如需迁移，先预览、验证 UUID 和列类型、备份，再按工具执行并检查结果。
5. 替换审核后的文件；后端和依赖变化需重启进程，静态文件按请求读取。
6. 检查服务状态、实际版本、HTTPS、公开接口、会话与权限；核对资源哈希。
7. 记录结果与可恢复的前一版本。业务验收失败时执行对应回滚，不把推送当上线。

## main 同步部署（2026-12-29 起）

自 2026-12-29 起 CI 流水线（`ci.yml` Project verification 与 `deploy.yml`）暂停，不再自动部署；全体协作者可直接推送/合并 main（ruleset `main-contributor-reviews` 禁用；`main-protection` 仍禁止删除与强推，适用于所有人）。部署改由服务器每 15 分钟同步承担：`njuredcross-main-sync.timer`（`OnCalendar=*:0/15`）触发 `njuredcross-main-sync.service` 跑 `/usr/local/sbin/njuredcross-main-sync.py`（源码 `scripts/main_sync.py`）。

同步器轮询 GitHub main：若与 `release.json` 已部署 commit 相同则跳过；否则下载源码 tarball、全量解包、调用源码内 `ops/server/sync-build.py` 构建与 `scripts/package-release.py` 等价的全量发布包（原生运行时 + 发布期样式 bundle + 游戏挂载 + Next standalone blob），再喂给同一个发布接收器（锁、备份、健康检查、失败回滚不变）。CI 暂停后 timer 以 `--no-quality-gate` 运行（无 Quality gate 可等）；构建成功本身即质量门。2 vCPU/2 GiB 资源约束由 service 的 `NODE_OPTIONS=--max-old-space-size=1280`、`Nice=10`、`IOSchedulingClass=idle` 与 swap 保障。状态见 `/var/lib/njuredcross-deploy/sync-state.json`；安装与回滚边界见 [MAIN_SYNC_AUTOMATION.md](MAIN_SYNC_AUTOMATION.md)。

2026-11-18 起，Actions 先通过受限部署密钥读取服务器当前运行文件的实际 SHA-256，再打包差异文件及完整清单；接收器在持锁后重新核对所有未传输文件的哈希，缺失或不一致则拒绝发布，不会把不完整版本记为成功。服务器接收器需先更新为支持 `NJRC-MANIFEST-V1` 的版本，否则新工作流会停止；原完整包仍受支持。独立托管的 `public/assets/plaza` 与 `public/assets/volunteers` 不在 Git 和发布包内，迁移或恢复服务器时必须另行备份、复制并逐项核对媒体清单，不能只验证源码发布记录。

`scripts/package-release.py` 只打包已跟踪的运行源码（server.js、package/lockfile、lib JavaScript、public 资源），排除隐藏文件、.env、数据库和生产日志。服务器通过独立且限于部署命令的 SSH 密钥接收；主机公钥固定校验，不关闭 SSH 主机验证。密钥保存在 GitHub Actions 加密 Secrets 中，生产 NJUTable Token 不上传到 GitHub。

接收器 `scripts/receive-release.py` 安装在 `/usr/local/sbin/njuredcross-ci-deploy.py`，校验路径、压缩包、文件哈希与 JS 语法，仅替换发生变化的文件。每次备份在 `/opt/njuredcross-backups/main-*`；部署状态与完整运行文件哈希记录在 `/var/lib/njuredcross-deploy/release.json`。只删除上一次部署明确管理、而新提交已移除的运行文件。前端变更无需重启：交付层会按 `index.html` 与 `public/styles/**/*.css` 的文件指纹刷新 HTML shell 和样式 bundle；后端变更重启服务；依赖变化执行 `npm ci --ignore-scripts --omit=dev`。

部署后检查 systemd、HTTPS 页面、运行文件哈希和 .env 未变化。失败恢复已替换文件、依赖和服务，部署状态不前移。此代码回滚不涉及数据库，也不撤销外部业务操作。照片、私有 Base 和环境配置始终独立保留。修改服务器接收器或轮换部署密钥时，需要由 Owner 显式维护外部安装文件和 Secrets。

### 首页图片验收

活动和广场静态图仍按托管媒体备份。首页三张文章封面和既有的 `volunteer-03.jpg` 使用同源的
`/api/public/home-images/`。服务按 `lib/http/home-image-catalog.js` 的四个固定图源和十个尺寸生成 WebP。
封面只读取首页已登记的公开文章图，校验原图 SHA-256。志愿者图使用仓库作者此前已授权入库的文件。
更换授权素材时，在核对来源、校验值与裁切后运行 `node scripts/build-public-media.mjs --home-only` 更新共享清单。
该命令不下载照片，不清理托管目录。

上线后执行 `SMOKE_BASE_URL=https://www.njuredcross.cn node scripts/smoke-home-images.mjs`。
这项只读检查验证 10 个版本的 GET、尺寸、WebP 内容和缓存命中。合成预览的替代图片不能作为上线凭据。

### 2026-11-22 生产连接恢复

新生产服务器为 `47.116.184.159`，实例 `i-uf6356uwag85yyjpejk0`。本机保留旧
`njuredcross` 别名指向旧 IP；新主机配置两个独立别名，均严格校验 `known_hosts`：

| 本机别名 | 私钥 | 用途 |
| --- | --- | --- |
| `njuredcross-prod` / `njuredcross-new` | `~/.ssh/njuredcross_deploy_diag_ed25519` | GitHub Actions 使用的受限部署密钥；服务器仅允许执行 `/usr/local/sbin/njuredcross-ci-deploy.py` |
| `njuredcross-diag` | `~/.ssh/njuredcross_readonly_diag_ed25519` | 受限只读诊断密钥；服务器仅允许执行 `/usr/local/sbin/njuredcross-readonly-diagnostics.sh` |

部署密钥通过 `printf 'NJRC-MANIFEST-V1\n' | ssh njuredcross-prod` 返回全部运行文件哈希；CI 部署回执中的 `verifiedFiles` 与该清单一致。诊断密钥直接执行 `ssh njuredcross-diag`，输出 `release.json` 关键字段、systemd 状态、脱敏遥测聚合和 Nginx timing 尾部；不提供 shell、端口转发或文件传输，也不读取账号、Cookie、请求正文或业务表。两把密钥的 `authorized_keys` 行都必须使用带引号的 `command="..."`，否则选项中的空格会被解析成额外 token。

私钥只保存在本机与 GitHub Actions 加密 Secrets，公钥指纹不视为机密；不要输出私钥正文。需要重新配置服务器入口时，使用已登录的阿里云 ECS 云助手对实例执行一次性只读安装脚本，不新增开放端口或安全组规则。

本地验证接收器：`python3 -m unittest discover -s tests -p '*_test.py'`。查看发布状态：GitHub Actions 的部署任务，以及服务器上的 `release.json`。

## 连接重置与加载超时

不要把浏览器 `ERR_CONNECTION_RESET` 直接等同于 Node 崩溃或 NJUTable 故障。先对齐客户端故障时间，再核对 systemd 重启、内核 OOM、Nginx 上游错误、TLS 连接和 API 耗时。
2026-10-13 晚间排查时，2 核主机负载约 0.02，可用内存约 294MiB，Swap 未使用，根分区使用 22%；未发现该窗口内的崩溃或 OOM。本机应用约 2ms、本机 HTTPS 约 68ms，公网采样约 1.1–3.6s。这是单点样本，不是 SLA，不能证明所有客户端链路正常。

原 Nginx 仅启用 HTTP/1.1。`ops/nginx/njuredcross-site.conf` 与 `ops/nginx/njuredcross-timing.conf` 提供 nginx 1.24 的 HTTP/2 和分段耗时配置，独立于应用自动部署，不能未经审阅覆盖其他站点配置。
操作前备份站点配置；先安装 `conf.d` 下的日志格式，再安装站点，运行 `nginx -t` 后平滑 reload；测试失败恢复备份。不要关闭 TLS 校验。
本次原配置保存在服务器 `/opt/njuredcross-backups/nginx-20261013-connection/site.before`。回滚需恢复站点文件、移走本次新增的 timing 配置，再检验、reload。

新日志 `/var/log/nginx/njuredcross-timing.log` 记录路由类别、状态、协议、字节数、总耗时及上游耗时，不记录账号、IP、Cookie、查询参数、正文或业务行 ID；沿用 Nginx 每日轮转、14 份保留策略。

- 总耗时高但上游低：检查客户端接收、公网出口和链路。
- 上游耗时高：结合 API 排查身份源、业务 Base 和应用读取链。
- 499：客户端中止，不能单独判定服务端崩溃。
- 浏览器失败且日志无对应完成请求：检查 DNS、TLS、代理和网络路径；尚未完成的请求也可能未写日志。
- CPU/内存长期饱和才优先升级计算规格；公网带宽、突发型 CPU 积分和依赖服务瓶颈需分别核实，升级 CPU 不等于升级公网带宽。

前端只读 GET 在连接中断、响应不完整和 502/504 时最多重试一次，两个尝试共享 12 秒上限。401/403、业务冲突及业务写入不通过此机制重试。持续故障仍显示可重新加载的错误，不将其伪装成空表。

## 全链路耗时诊断

生产环境默认启用 `PLATFORM_TELEMETRY`（显式 `false` 关闭）；非生产需显式 `true`。JSON 日志写标准输出，由 `njuredcross.service` 的 journald 接收，不新增第三方上报服务，不写 NJUTable。应用使用独立 journal，目标保留 7 天并限制为 256 MiB。安装、查询和质量门禁见 [链路观测与保留策略](TELEMETRY.md)。Nginx timing 日志另按既有 14 份日轮转。

应用提供三个脱敏运维端点：`/healthz` 只报告进程存活；`/readyz` 报告配置、私有状态目录、任务队列和监听状态；`/metrics` 输出固定的 Prometheus 文本指标，仅响应本机回环地址。探针与指标不调用业务数据源，不返回账号、Token、Cookie、查询参数或业务行内容。`PLATFORM_HTTP_CONCURRENCY` 与 `PLATFORM_HTTP_QUEUE_LIMIT` 控制普通 HTTP 请求的并发与等待队列，默认 32 / 64；队列满时返回明确的 503，UNO SSE 长连接不占该闸门。

- `http`：所有入口的脱敏路由、方法、状态、总耗时、断开标志、活动请求数、依赖次数/累计耗时。返回 `X-Request-ID`，Nginx 配置同步更新后亦记录该 ID。
- `dependency`：SeaTable SDK 请求（包括认证）、SMTP、NJUBox、OSS、外部内容、队列等待、密码计算及后台任务分类。默认最多 10000 条诊断记录/分钟/进程，丢弃数量进入下一条 runtime；并行调用的累计耗时可能大于请求墙钟耗时，不要相减计算网络时间。
- `browser`：共享 JSON API 边界的完成耗时、失败类型、服务端请求 ID 与每次尝试独立的 clientTrace。超过 1 秒及错误尝试优先上报，快速成功抽样 5%，每标签最多 20 条/分钟；写入仍只执行一次，日志不会自动重发业务操作。文件下载、原生导航、渲染耗时不在该浏览器指标内，服务端仍覆盖所有入口。
- `runtime`：每 30 秒输出 RSS/堆内存、进程 CPU、事件循环 p95/max、活动请求数与日志丢弃量。CPU 百分比按单核计，可能超过 100%。

Fetch-only 适配器标为 `headers`，只计响应头到达时间，读取正文仍包含在外层 HTTP 耗时中；SeaTable/有界外部请求计至正文消费完成。共享请求、缓存和后台任务可能没有一一对应的 HTTP 父请求；不能把重复利用的依赖计成每位用户一次调用。HTTP finish 代表应用已交给传输层，不证明浏览器已完整收到。

浏览器上报端点 `/api/telemetry/client` 仅 POST、同源、2KB、3 秒读取预算、按 IP 每小时 12000 次限制，并受全局日志限额控制。客户端数据标为不可信，严格白名单取字段；不得据此更改业务状态。跨站、超限和非法格式被拒绝；日志写入失败不得使报名、审批或读取失败。新日志不含 Token、Cookie、邮件正文、学号、邮箱、原始查询参数、文件名或 SDK 异常正文。旧业务审计记录保持独立。

在本地仓库目录排查最近半小时（时间按服务器本地时区确认；汇总脚本不包含在生产运行包内）：

```bash
ssh -S /private/tmp/njuredcross-config.sock root@47.82.5.176 "journalctl --namespace=njuredcross -u njuredcross --since '30 minutes ago' -o cat --no-pager" | node scripts/summarize-telemetry.mjs
```

汇总脚本只接受已知诊断结构，最多统计 100000 条，不回显其他应用日志；输出各路由/服务 p50、p95、max 和失败数。浏览器抽样/限流统计不能直接作为全站错误率，压测报告应使用请求发生端的完整计数。

关联顺序：浏览器 clientTrace → HTTP clientTrace/requestId → dependency requestId → Nginx requestId。未收到响应头时浏览器没有 requestId，仍可按 clientTrace 查应用入口；连应用入口日志都没有时检查 DNS/TLS/代理/传输路径。新增 nginx requestId 格式需单独备份配置、`nginx -t`、reload，应用发布不会替换 `/etc/nginx`。

会议缺陷分类与后续验收见 [活动反馈待办](ACTIVITY_FEEDBACK_BACKLOG_2026-10-13.md)。

### 上传类接口的耗时口径

服务器在新加坡、云盘（NJU Box）在南京、用户在校园网，一次上传要过两段跨境链路。请求预算是**按方法加路径**给的，不是全局一个值：

| 方法 + 路径 | 预算 | 原因 |
| --- | --- | --- |
| `POST /api/public/media`、`POST /api/public/attachments/<id>` | 30 分钟 | 中转兜底；字节由请求体传入，入口请求限额按上传接口放行，nginx `client_max_body_size 160M` 与 `proxy_read_timeout 1800s` 需同步 |
| `POST /api/console/showcase/batch`、`POST /api/portal/workflow/registrations/<id>/attendance`（及后台补签）、附件直传票据/复核 | 180 秒 | 请求体较小或只需云端元数据操作；真正的字节走浏览器直传 |
| 其余 `/api/*` | 30 秒 | 常规读写，超时即视为依赖异常 |

判定线上「上传很久然后失败」时的顺序：

1. 看返回码。`500` 且文案含「元数据写入失败（照片已存盘，可重试）」＝云盘已收下文件、写相册表超时或报错，**不要重传照片**。
2. 查审计 `media.photo.upload` 是否有对应记录。没有记录说明失败在写表之前或写表本身，照片可能只存在于云盘。
3. 用 `via-repo-token` 列该活动目录，确认文件确实落盘、大小与前端一致；文件在而表里没有＝补录，不是重新上传。
4. 只有返回 `external_request_timeout` 且**目录里没有文件**时，才是真的没传上去，可以重试。

预算放宽只是止血。字节走服务器中转，快慢取决于苏州→新加坡这一段（实测 281–329 ms、单流约 2.3 Mbps），所以影像上传改成**浏览器直传**：

- 前端先领票据（`POST /api/public/media/upload-ticket`，校验登录、中心、活动状态、摄影师、格式与大小，并预建目录），拿到 Box 直链后由浏览器直接 `POST` 到 `box.nju.edu.cn/seafhttp/upload-api/...`，字节不再经过新加坡。
- 传完再回调 `POST /api/public/media/confirm`，服务端列目录核对文件名与大小，通过后才写相册表。
- 因此 `Content-Security-Policy` 的 `connect-src` 必须包含 Box 源（取 `NJUBOX_SERVER_URL` 的 origin）。漏配的表现是控制台 CSP 报错、页面只显示「上传失败」，容易被误判成云盘故障。
- 票据 30 分钟内有效、绑定上传人，只能本人确认；过期需重新领票，不要复用旧链接。
- 直传不可用时（老版本服务端返回 404/501/503）前端自动回落到原中转路径，不需要改配置或回滚。

投稿附件从 2026-11-26 起同样支持大文件直传：图片 ≤100MB、PDF/Word/表格 ≤200MB、视频/压缩包/设计源文件 ≤500MB，可执行内容与 HTML/SVG 仍拒绝。入口限额与中转体量的唯一口径在 `public/app/shared/upload-limits.js`；`POST /api/public/attachments/<id>/upload-ticket` 只签发直链并预建目录，`confirm` 在 `listDir` 核对文件大小与名称后写表，不把字节拉回服务器。nginx 站点配置的 160M/1800s 必须随发布单独安装，`ops/nginx/njuredcross-site.conf` 不在自动发布包内。

## 回滚和故障

代码回滚恢复上一版本文件与 lockfile，再重启验证。数据/Schema 回滚必须按迁移备份处理；代码回滚不会自动撤销表结构或写入。备份含凭据/个人信息时限制访问、加密保存并验证恢复过程，不进入源码仓库。

认证失败先区分平台会话、权限/CSRF 和 SeaTable 短期访问 Token；连接工厂会在有效期前刷新。资料源故障应检查私有保存与待同步状态，禁止通过更换资料行绑定来绕过冲突。

## 持续运营


上线前明确服务负责人、故障响应、数据访问审批、日志保留与清理、
备份恢复演练、凭据轮换和业务高峰容量。

审计写入仍可能失败，受保护的状态接口提供进程内统计。
可选持久化核对默认关闭；启用后保留加密凭据，
通过远端证据确认结果，不自动重复写入不确定的记录。

邮件使用本地持久化发送状态与安全通知重试队列。
可重试类型：`security`、`community-notification`、
`morning-comment` / `morning-invitation`（早安晚安的两封人际通知，2026-11-15 补入：
评论通知与好友邀约都是用户点一下才发出、收件人在平台外的一次性邮件，没有补偿路径），
以及宣传审核的
`outreach.review.opinion.*`（退回意见直投作者）与 `outreach.digest.*`（08:00 / 20:00 待办汇总，
含 `activity` / `both` 两种活动类型码）。
`outreach.review.notice.*` 仅保留给升级前已入队的历史任务，新流程不再产生。
历史记录读取失败或不完整时停止相关发送判断；
SMTP 结果不确定的任务需人工核对，不能保证恰好投递一次。

宣传审核通知为**汇总制**（`lib/attachment/digest.js`）：后台每 60 秒探测一次北京时间，
进入 08:00 或 20:00 时段就按审核链当前环节归集待办，每人一封；时段内重复运行由
`digestSlot().key` 的进程内标记与「时段 + 邮箱」幂等键双重去重。
服务器时区不参与计算（固定按 UTC+8 换算）。
每个时段有 **4 小时宽限**（`DIGEST_GRACE_HOURS`，2026-11-15 起）：08 点段跑到 12:00、
20 点段跑到次日 00:00。原来只认整点那一小时，部署重启或 SMTP 抖动错过整点，
当天这封汇总就彻底没了；宽限期内时段键仍是 08/20，补发不会重复投递，也不会与下一时段叠加。
**全员发送失败不记为「本时段已发」**：按 5→60 分钟退避重试、换时段重新计数，
免得一次 SMTP 故障把当天这封汇总作废而收件人毫不知情。
生产环境未配置 SMTP 时启动会打一条 warn，不再让所有邮件静默走「未配置」分支。

同一封汇总还包含**活动侧待办**（2026-11-14 起，`lib/events/activity-digest.js`）：
待确认报名（`报名状态=待筛选`）、待审批请假（`请假状态=待审批`）、
**签到待核验**与**时长表待提交**（后两类 2026-11-15 接入），
收件人为活动负责人（`负责人账号ID` + 报名页配置里的 `coOwners`，账号须启用且邮箱已验证）。
**没有可用负责人的活动转交平台超管**（2026-11-15 起）：负责人未配置、账号停用、
邮箱未验证或地址非法时，待办改投给 `角色=super_admin` 且邮箱可用的账号，正文标出
「该活动未配置可用负责人，本提醒由平台超管代处理」；连超管都取不到可用邮箱才记为
「本次未提醒」并在服务端告警。超管自己负责的活动与代处理的活动合并进同一封。
报名/请假/签到只统计状态为 `报名中` / `进行中` 的活动；同一条报名若请假待审批则只算请假一件事。
一人负责多个活动时按活动各出一条，正文只列前 4 个姓名。
**签到待核验**＝有 `签到照片ID` 但没有 `签到行ID`（已核验的只是没录时长，不算待核验；
请假已批准的不必核验）。**时长表待提交**是项目级状态：`hoursSubmission.phase` 仍是
`draft`/`returned`、项目内已无班次在报名中、且 `hoursReadiness` 的待处理人数为 0——
即「只差一下提交」；已提交、最终表已导出、献血周已归档、已提交主席团终审、空名单都不提醒。
**两边按邮箱合并**：同一个人只收一封，主题在混装时显示「红会待办」。
主题在 2026-12-02 起统一为「红会待办中心 · …」，正文给出精确控制台入口；
宣传待办直达「公众投稿」，方便负责人按当前审核环节处理。收信邮箱只用于投递，对接人表原邮箱仍是身份锚点，匹配不到唯一账号时不猜测收件人。
活动侧数据读失败只告警，宣传侧照常发送（反之亦然）；活动待办不带附件。

汇总邮件**随附该收件人待办稿件的投稿附件**（2026-11-13 定案）。体积上限见
`lib/attachment/digest.js` 的 `DIGEST_ATTACHMENT_LIMITS`：单封 20MB、最多 30 个；
**文档（PDF / DOCX / XLSX / PPTX 这类稿件本体）单个可到 20MB，图片与视频仍是 8MB**，
且同一条待办内先装文档、再装配图——投稿页允许 20MB 的 PDF，邮件若只收 8MB 会把
最该看的那份挡在门外。超限的附件不下载也不附，只在正文列出文件名与大小并指向控制台。
附件本体在 NJU Box，按「投稿附件表」的「投稿ID」索引取回，只认「已上传 + 有对象键 + njubox」
的行。补发时从加密信封里的引用重新取一次——信封只存引用与内容摘要，不存附件本体；
取不回来就发无附件版并在正文点名，提醒本身不能因为附件而丢失。
附件索引必须完整读取「投稿附件表」；2026-12-06 修复前该读取沿用默认 5000 行上限，
越过上限后被静默降级为空索引，邮件没有文件也没有提示。现在该表按 20,000 行读取，
读取失败会进入脱敏依赖遥测并在正文提示登录控制台查看，不写错误码、路径或账号信息。
活动通知表、活动附件表按 20,000 行读取，活动项目表按 100,000 行读取；
到达上限仍视为读不全并拒绝相关写操作，不能通过抬高默认上限掩盖上游异常。

同机共享写入协调已经覆盖参与的服务任务和维护脚本，
但不保证跨服务器协调。多实例部署前仍须核验会话撤销、
限流、后台任务唯一执行、外部写入者及跨表一致性。

报名通知额外使用持久化任务，发送结果不确定时停止自动重试，详见 [报名名额与通知](REGISTRATION_OPERATIONS.md)。

后台副作用（报名确认、请假结果、审批提醒对账）进入 `.write-state/jobs.sqlite`，
由进程内 worker 按租约执行，失败退避重试，重启后继续。检查方式：

```bash
ssh -S /private/tmp/njuredcross-config.sock root@47.82.5.176 \
  "sqlite3 /opt/njuredcross/.write-state/jobs.sqlite \
   'SELECT status, COUNT(*) FROM jobs GROUP BY status;'"
```

`failed` 表示已用尽重试次数，需要人工核对业务结果后再决定是否重新入队；
不要直接改 `queued` 绕过业务校验。队列并发由 `PLATFORM_QUEUE_CONCURRENCY`
（1–4，默认 2）控制；停机时在途任务会被立即放回队列，重启后重新执行。
状态接口 `GET /api/health`（需要 `settings` 权限）返回 `runtime.queue` 与
`runtime.cache` 计数。设计边界见 [读缓存与后台队列](CACHE_AND_QUEUE.md)。

### 新版活动工作区

管理端活动入口统一使用新工作区，不再由 `PLATFORM_ACTIVITY_WORKSPACE_V2` 控制或回退旧版页面。历史活动会在新工作区内按原有业务规则加载；私有地区名单或持久化提交服务未就绪时，只关闭负责人指派、提交和地区审批等对应动作，创建人仍可保存未指派负责人的私有草稿，现有活动仍可管理。地区名单默认读取
`PLATFORM_WRITE_STATE_DIR/activity-workspace-roster.json`，也可由
`PLATFORM_ACTIVITY_WORKSPACE_ROSTER_FILE` 指向同一私有目录内的其他文件。
名单仅保存 `accountId / region / role / categories / name`，账号状态、邮箱验证与邮件地址每次从当前身份库读取。

名单缺失、格式错误或账号无法验证时停止地区审批，不得用姓名、校区或组织名称推断地区。名单文件属于内部权限资料，备份、恢复与发布回滚须与 `activity-workspace-*.sqlite` 一并保留，不能提交源码或放入静态资源目录。

## 管理端响应优化（2026-10-17）

管理端切换页面此前要 1.6–3.8 秒，原因是热路径绕过展示缓存。改动集中在四处，
都不改变业务语义：

1. `lib/events/organization-authority.js`：权限证据接入带表标签的展示缓存，
   写请求仍在展示缓存之外直读权威源。
2. `server.js`：会话账号行（仅展示读）与组织目录加短期快照；新增后台任务让路。
3. `lib/events/workflow-api.js`：新增 `GET /api/volunteer/workflow/workspace`，
   一次返回目录与选中活动详情。
4. `public/app/console/shell.js`：导航悬停或键盘聚焦时预取活动目录与概览数据。
   控制台 overview 曾加过不带刷新旁路的前端共享缓存，因为命中缓存时刷新不再
   回源而移除；本轮的 30 秒缓存只覆盖通知总览，并明确支持 `fresh:true` 回源。

### 逐个关闭（不需要回滚代码）

在 `.env` 里把对应窗口设为 `0` 即回到逐请求直读，可逐个验证是哪项在起作用：

| 变量 | 默认 | 关闭后 |
| --- | --- | --- |
| `PLATFORM_AUTHORITY_CACHE_MS` | `15000` | 每个请求整表读活动表 |
| `PLATFORM_ACCOUNT_REFRESH_MS` | `5000` | 每个请求重读会话账号行 |
| `PLATFORM_DIRECTORY_CACHE_MS` | `60000` | 每次目录请求重读账号与组织档案 |

前端聚合端点失败会退回 `/catalog`，因此后端可以先于前端单独发布。

### 核对效果

对比同一操作在改动前后的 SeaTable 依赖次数与耗时（同一条 `requestId` 下的
`dependency` 记录）：

```bash
ssh -S /private/tmp/njuredcross-config.sock root@47.82.5.176 \
  "journalctl --namespace=njuredcross -u njuredcross --since '30 minutes ago' -o cat --no-pager" \
  | node scripts/summarize-telemetry.mjs
```

关注 `dependency seatable /api/volunteer/workflow/catalog`（现为 `workspace`）的
次数与 p95：命中缓存时该路由不应产生新的整表读取记录。

## 当前试点与照片

当前运行状态见 [线上部署现状](PRODUCTION_BASELINE.md)。试点开启不等于正式历史迁移，写入始终受指定测试 UUID 门禁约束。照片目录须单独受保护备份并验证恢复；发布、回滚和 `npm ci` 都不覆盖它。


制作源码包排除`._*`、`.env`、node_modules、私有备份、照片与原始QA数据。只有源码包清单与运行文件哈希一致时才能报告代码一致，不以Git HEAD或服务active代替。

## 后端可靠性优化交接

本地验证范围、新增私有状态、配置要求和回滚限制见
[后端交接清单](BACKEND_RELIABILITY_HANDOFF.md)。
发布前按实际服务器环境逐项确认，未勾选项不代表已验收。

## 合成备份恢复验证

临时数据库、会话撤销文件及照片的恢复测试范围见
[合成备份恢复演练](BACKUP_RESTORE_SYNTHETIC.md)。
这些测试不替代生产备份恢复和远端状态核对。

制作源码包排除 `._*`、`.env`、node_modules、私有备份、照片与原始 QA 数据。代码一致的判据是发布包清单与 `release.json` 中的运行文件哈希逐一对上。

## CI/CD 检查与协作者通知

自 2026-12-29 起，主仓库暂停了 `ci.yml` 和 `deploy.yml`。服务器每 15 分钟检查 `main`。要确认是否上线，请按[同步部署说明](MAIN_SYNC_AUTOMATION.md)查看 `sync-state.json` 的 `status`，并将 `latestCommit` 与 `release.json` 的 `commit` 对照。服务器同步不触发 GitHub 的部署回执，议题 #7 没有新消息时也可能已经上线。

### 工作流启用时的检查

`Project verification` 配置了 `main` 推送、PR、手动触发和北京时间每日 05:17 四种入口。

- Node 22/24/26 × Linux/Windows：模块与文档链接、具名 ESM 导入、ESLint、权限/账号/业务回归及依赖审计。Node 26 已纳入正式门禁。
- `Release safety`：发布/回滚测试，以及实际包的隔离依赖安装、图片/二维码/XLSX 编码、启动资源、CSP、缓存、路径和哈希验证。
- Chromium 桌面与手机全量回归，以及 Firefox/WebKit 的关键路径测试，均使用内存合成服务器。
- 三个时区运行完整业务回归；HTTP 基础层按行 90%、分支 80%、函数 90% 阈值把关并上传报告。
- 六类全部成功才通过 `Quality gate`。main push 随后部署，每日与 PR 不部署。
- 发布接收器核对服务及所有文件哈希后，CI 再运行只读公网冒烟（页面、资源、公开 API、匿名权限边界），单请求限 30 秒。
- 2026-10-30 起：发布成功即记成功并保留回执，公网冒烟拆为独立的非阻塞 job。冒烟依赖真实链路，网络抖动不再把已经上线的发布标成失败；冒烟失败仍需排查或按前文回滚，不自动撤销数据库操作。
- 浏览器失败截图、trace、JUnit 和 HTML 报告保留 7 天；覆盖率报告保留 14 天；部署回执保留 30 天。
- 服务重启后允许短暂启动等待，接收器检查持续失败仍触发文件回滚，不覆盖生产 `.env`。

### 工作流启用时的回执

`deploy.yml` 启用后，推送到 `main` 时，`Distribute deploy receipt` 会将部署结果、提交编号和运行链接发到[CI/CD 状态议题](https://github.com/WANGLEVY9/NJURedCross/issues/7)。手动发布、定时验证和 PR 检查不向协作者广播。即使贡献者的来源分支也叫 `main`，PR 的结果仍在 Checks 中查看。分支失败提醒由 GitHub 按个人通知设置发送。

`CI_STATUS_ISSUE` 指定状态议题编号，`CI_COLLABORATORS` 填写用逗号分隔的 GitHub 登录名。协作者变更时请同步更新名单。回执任务只在状态议题中提及去重后的名单，不读取 PR 产物或生产凭据。

排查回执缺失时，先确认 `deploy.yml` 在推送时是否启用，再核对部署运行、回执任务、仓库变量和议题写权限。相同运行编号、相同尝试次数的机器人回执只发一次。重新运行会增加尝试次数，可能再次通知接收人。

`main` 仍禁止强推和删除。当前合入规则见[仓库工作约定](../AGENTS.md)。


## 活动变更申请状态

## 邮件模板、参与说明与明日活动提醒

超级管理员进入「管理员中心 → 明日活动提醒」，可直接打开「活动参与提醒」邮件类型和前一天自动提醒时间；「邮件模板与参与说明」仍维护其他邮件正文和献血车参与说明。普通管理员无权读写模板配置；公开接口只返回参与说明。配置保存在 `PLATFORM_WRITE_STATE_DIR` 下的 `mail-settings.json`，采用版本校验和原子替换；上线及回滚须保留并备份这个私有文件。验证码和账号安全模板必须保留 `{原正文}`。

生产环境需配置 `PLATFORM_WORKFLOW_MODE=production` 与完整 SMTP。后台每 60 秒使用统一观测入口检查一次，默认在班次开始日期前一天北京时间 18:00 生成提醒，不依赖机器本地时区；班次开始后不补发。18:00 后才确认成功的报名，在班次开始前仍可收到一封提醒。待筛选、请假待审批、已请假、归档、删除、名单发布中及已结束归档不发送；**截止报名、暂停报名或停点后的班次仍向已确认参与者发送**。收件人优先使用账号最新「收信邮箱」，身份核验仍要求业务行中的校园邮箱与学号匹配。

提醒复用 `activity-decision-mail.sqlite` 加密任务库与现有 SMTP 幂等留痕；按报名行、活动、班次实际起始时刻及提醒时间去重，重启不重复发送。读取、入队、SMTP 失败、超时及取消均记为脱敏 `dependency background/deliver` 记录；模板在首次实际发送准备时冻结，发送结果不明确时停止自动重发并转人工核对。合成测试只使用内存数据和邮件 stub，不发送真实邮件，也不写生产业务表。

报名中活动的信息修改回执、配置完整性校验及损坏配置的恢复边界，见
[活动信息修改的配置完整性与恢复](ACTIVITY_EDIT_RECOVERY.md)。

报名中活动的变更申请保存在既有私有写入目录内的 SQLite 文件中。发布和回滚不能清空此目录；结果待核实时停止自动重写。部署、备份和核对步骤见 [报名中活动变更审核](ACTIVITY_CHANGE_REVIEW.md)。

整合三步向导与整表审核后，同目录还保存 `activity-hours-review.json`（整表版本、提交/退回及缺席记录）及 `activity-hours-review.json.initialized`（仅含固定版本文本的持久化初始化标记）。停写后应将 JSON 与标记一起备份、恢复，并与活动变更 SQLite、签到和时长明细按对应时间点核对；发布和回滚须保留二者。标记存在但 JSON 丢失时，即使重启也会拒绝读取和修改，须核对并恢复对应备份；不得删除标记或任一私有存储来解锁，也不得将这些文件加入源码发布包。
