# 脚本与外部写入边界

本目录只放本地检查、发布、数据预览和运维工具，文件命名与职责边界见 [文件与命名约定](../docs/NAMING.md)。新增 Node 工具统一用 `.mjs`；Python 运维工具用 kebab-case，已有 `main_sync.py` 等服务器安装路径保持稳定。发布包只包含运行源码，脚本工具默认不会部署。

只有 `check`、lint、`test:*` 和 UI `preview` 进入默认离线验证；其他工具各自需要配置。不要把 `scripts/*.mjs` 全部执行。

## 无业务数据访问

`check-project.mjs` 检查语法、导入、本地文档链接；`test-*.mjs` 使用合成夹具；`preview-site.mjs` 仅提供前端静态文件。基础设施测试位于 `tests/`。

`check-web.mjs`（`npm run check:web`）是 Next 兄弟应用 `web/` 的独立门禁：tsc --noEmit、web 自己的 eslint、next build 与 standalone 发布契约；原生 check/lint 显式排除 `web/`，由 CI `web` job 强制本门禁。`web/` 不存在时惰性放行。发布打包（`package-release.py`）在 `web/` 存在时构建 standalone 运行包；接收器/nginx/systemd 的 Owner 手工补丁见[发布接收器 strangler 迁移补丁](receiver-migration.md)。

`npm run preview:materials`（或 `preview:materials:api`）运行 `preview-materials-api.mjs`，只读加载物资 API 完整快照，再以隔离内存数据启动 `127.0.0.1:3122` 的本地可操作副本。远端适配器不传入业务服务，没有同步回远端的功能；读取失败不回退到合成数据。重启清空本地改动并重新读取。该模式使用模拟身份，不证明真实鉴权或生产业务验收完成。

`preview-materials.mjs` 可通过 `npm run preview:materials:synthetic` 显式启动离线合成预览，不加载环境配置，不连接数据 API 或 SMTP，重启恢复夹具。它供自动回归与故障恢复验证使用，不能冒充真实物资记录。

## 在线检查与冒烟

| 工具/命令 | 行为 |
| --- | --- |
| `smoke:public` | 公开页面与资源 GET、匿名权限边界；使用 `SMOKE_BASE_URL` |
| `node scripts/smoke-game-entry.mjs` | 用 Chromium 检查五款桌游的首屏插画和 UNO 主菜单。只放行同站 GET，不登录、不开局。默认访问 `http://127.0.0.1:3000`，可用 `SMOKE_BASE_URL` 指定站点，`PORTAL_CHROME` 指定浏览器程序。 |
| `smoke:auth` | 六个历史测试账号登录和边界；`--write` 额外写投稿，可能产生审计 |
| `smoke:data-boundary` | 鉴权和数据暴露检查；需要测试管理员 |
| `smoke:identity` / `smoke:events` | 会发码/创建测试记录，尝试结束时回收；需隔离环境 |
| `smoke:v3-tasks` / `smoke:v3-storage` / `smoke:v3-media` / `smoke:v3-s6` / `smoke:v3-s7` | v3 业务端到端（任务审核 / 三级存储 / 影像精选 / 中心联动 / 展示导入）；写测试 Base 与真实 NJU Box，用 `E2E_BASE` 指定服务，**服务需与测试同一命令内启动** |
| `audit:data` | 对照数据源和应用结果；输出可能含内部业务统计，不直接公开 |

其他 smoke 使用 `BASE_URL`，默认端口不统一，见 [测试指南](../docs/TESTING.md)。默认账号口令是历史夹具，不能用于生产。

`npm run inspect:production-performance` 调用 `scripts/inspect-production-performance.sh`，只在应用服务器上读取 `release.json`、systemd 状态、脱敏后的 `journalctl` 遥测和现有 Nginx timing 日志，不修改服务、业务表、配置或凭据。脚本把 `summarize-telemetry.mjs` 按 `service + operation` 聚合，可分别核对 `queue/wait`、`activity-read`、`activity-external-write`、`activity-mutation`、`background/run` 与 `background/skipped`。参数依次是 `--since` 字符串和最大日志行数，默认 `2 hours ago` 与 `30000`。这是有界样本，不代表完整请求率或 SLA。

恢复新生产服务器的直连后，也可直接从本机执行 `ssh njuredcross-diag` 取得相同的有界只读诊断输出；该密钥由 `authorized_keys` 强制绑定到服务器上的只读脚本，不能执行任意 shell。部署密钥别名 `njuredcross-prod` 只用于 `NJRC-MANIFEST-V1` 与发布接收器，不用于日常日志巡检。别名和密钥职责见 [部署、回滚与运行维护](../docs/OPERATIONS.md)。

`npm run correlate:telemetry-traces -- 1000 20` 进一步按 `traceId/spanId/parentSpanId` 还原最慢链路的区间、并发重叠、关键路径和独占耗时热点；参数依次为最小链路耗时（毫秒）和返回条数。配合 `scripts/inspect-telemetry-trace.mjs <UUID>` 可从聚合结果钻取单条链路。字段含义与排障顺序见 [链路观测与保留策略](../docs/TELEMETRY.md)。

该工具是本地运维工具，不在生产发布包内；输入必须是原始结构化遥测行（例如 `journalctl ... -o cat` 或有界日志导出）。`ssh njuredcross-diag` 输出的是发布记录、服务状态和聚合摘要，只用于核验与定位时间窗口，不直接作为关联工具输入。

## main 十分钟兜底同步

`main_sync.py` 由服务器的 `njuredcross-main-sync.timer` 每十分钟调用一次。
它只部署 `Quality gate` 已成功的最新 main，并把发布包交给现有
`njuredcross-ci-deploy.py`，不自行修改运行目录。安装、手动 dry-run、状态
文件和停用方式见 [main 分支十分钟同步](../docs/MAIN_SYNC_AUTOMATION.md)。

## 默认预览的 Schema/迁移工具

`preview-event-schema`、`preview-permission-schema`、`preview-profile-schema` 只检查现有结构。`apply-account-schema`、`apply-event-schema`、`apply-notice-schema`、`apply-state-schema`、`apply-submission-attachment-schema` 默认预览；写入需要 `--apply` 和脚本规定的确认短语。npm 里的 `*:apply` 只是入口名，是否写入取决于这两个参数。

`box:dirs` / `box:dirs:apply`（`bootstrap-box-dirs.mjs`）确保 NJU Box 主库根下五个部门目录 + `宣传展示` 存在，幂等（先列目录再决定建，避免 Seafile 的「名字 (1)」重名目录）；默认预览，写入需 `--confirm=BOOTSTRAP-BOX-DIRS`。

`check:links`（`check-esm-links.mjs`）静态比对全仓「ESM 具名导入 ↔ 目标模块导出」，专门拦截 v2.2 那类「非法具名导入 → 整模块链接期报错、页面白屏」的问题（`check` 不覆盖这一项）。

```bash
npm run events:dry-run
npm run state:dry-run
npm run accounts:dry-run
npm run notices:dry-run
npm run attachments:dry-run
npm run profile-mapping:preview
```

旧专项工具 `migrate-private-identity.mjs`、`retire-business-identity.mjs`、`extend-registration-profile-schema.mjs`、`extend-volunteer-profile-schema.mjs` 以 `--apply` 切换执行，**不都要求第二个确认短语**。迁移/资料工具检查目标 UUID、备份或结果的方式不同，执行前读源码与专项文档，不假设它们是空环境初始化器。身份迁移以已有合法行和哈希为源；不生成测试账号。

## 清理

`state:clean-preview` 预览标记行，`state:purge-preview` 预览状态表全部行。添加 `--apply` 与对应确认短语会真实删除。清理不属于安装流程；purge 仅用于明确授权的隔离演练。

新增外部写入工具应默认预览、明确目标 Base、备份、显式确认与后置验证。预览也可能输出内部 Schema/统计，上传日志前脱敏。

## 志愿流程工具

活动报销完整离线演示：`npm run preview:reimbursement-summary`（`preview-reimbursement-summary.mjs`）。仅监听本机 3135，使用明确标注的合成活动、申请与 PDF；不读取环境凭据、不连接数据库或邮件。用户端对接与普通开发入口见 [活动报销汇总说明](../docs/REIMBURSEMENT_SUMMARY_API.md)。

- `preview-workflow.mjs`：内存合成界面，3121端口，不读取`.env`，不是生产登录。
- `inspect-volunteer-workflow.mjs`：配置数据源只读检查；输出Schema和统计，分享前脱敏。
- `apply-workflow-schema.mjs`：指定测试UUID的六表/字段预览，`--apply`真实建表/加列，不都要求第二确认短语。
- `smoke-workflow-test-base.mjs`：直接向测试副本追加合成记录并保存本地证据；不自动回收，不进入verify。

运行身份旧smoke的日志码/真实行清理方式与当前生产不兼容；默认用合成test。源码发布排除截图、原始JSON证据和`._*`，仅哈希清单可以显式跟踪。

## 维护脚本的同机写入协调

### 开发者管理权限

线上和配置了私有身份 Base 的本地环境都从身份库读取角色；本地账号文件不会覆盖身份库。
先用以下命令预览指定账号，确认唯一身份、当前角色、启用及邮箱验证状态：

```bash
node --env-file=.env scripts/set-account-role.mjs --account=<账号ID或登录名> --expect-name=<真实姓名> --role=super_admin
node --env-file=.env scripts/run-coordinated-script.mjs set-account-role.mjs --account=<账号ID或登录名> --expect-name=<真实姓名> --role=super_admin --apply
```

`super_admin` 具有全部管理模块及跨活动管理权限，不需要按姓名添加源码白名单。
角色变更后需退出并重新登录；已是超级管理员却出现“当前账号不能管理此活动”时，
请核对访问网址、登录账号及创建时的活动类别，不能用重复授权替代故障定位。
献血车来源活动仍由专用流程生成。

仅使用本地文件账号的开发环境，可预览并提升文件中已启用、邮箱已验证的现有账号：

```bash
node scripts/grant-local-developer-access.mjs --accounts-file=.platform-accounts.json --account=<账号ID或登录名> --expect-name=<真实姓名>
node scripts/run-coordinated-script.mjs grant-local-developer-access.mjs --accounts-file=.platform-accounts.json --account=<账号ID或登录名> --expect-name=<真实姓名> --apply
```

本地脚本不连接外部服务，不创建账号或改动密码；写入前备份到忽略跟踪的
`.write-state/local-account-backups/`，回读确认后重启本地服务并重新登录。
生产环境拒绝执行本地脚本。账号文件、备份及凭据不得提交 Git。

### 协调入口

以下脚本执行写入时，必须通过 `run-coordinated-script.mjs`：

- apply-account-schema.mjs
- apply-event-schema.mjs
- apply-notice-schema.mjs
- apply-state-schema.mjs
- apply-workflow-schema.mjs
- clean-test-rows.mjs
- extend-registration-profile-schema.mjs
- extend-volunteer-profile-schema.mjs
- migrate-private-identity.mjs
- retire-business-identity.mjs
- set-account-role.mjs
- grant-local-developer-access.mjs
- smoke-workflow-test-base.mjs
- smoke-material-recovery-test-base.mjs

入口在加载目标脚本之前取得共享锁，覆盖脚本读取计划和执行写入的
整个过程，并保留原脚本参数。它不会自动添加 --apply，也不会替代
原脚本的目标 UUID 校验、确认短语、备份要求或写入授权。

npm 中涉及上述脚本的命令已经接入协调入口。例如以下命令仍然预览：

```powershell
npm.cmd run state:dry-run
直接运行支持预览的旧脚本仍可预览，但携带 --apply 的直接运行会被拒绝。
smoke-workflow-test-base.mjs 默认就会写入，因此始终要求协调入口。
没有 npm 命令的工具，也必须使用协调入口。调用格式为：
node --env-file=.env scripts/run-coordinated-script.mjs 脚本文件名 原脚本参数
脚本文件名只接受入口规定的名单；新增写入工具时，需要同时接入入口、
添加写入检查并补测试。不得因为直接运行被拒绝而移除检查。
与网站使用相同状态目录
维护脚本和网站必须在同一台服务器上使用同一个本地锁文件。
生产必须显式设置 PLATFORM_WRITE_STATE_DIR，并保持服务和脚本配置一致。
本地默认目录是当前仓库的 .write-state。若从另一份仓库副本运行脚本，
默认路径不同，不能协调；应显式配置相同目录。
运行账号需要具备该目录的访问权限，不要使用网络文件系统共享 SQLite 锁。
这只是协作程序之间的同机锁，不是跨服务器锁或 SeaTable 跨表事务。
其他仓库、第三方脚本以及直接编辑底表仍可能绕过协调。
脚本等待锁失败时不会开始执行；执行过程中失败仍可能已完成部分写入，
必须按原工具的恢复说明核对，不能假设加锁等于回滚。

## 物资恢复测试副本演练

preview-material-recovery.mjs 只读检查物资表结构。
inspect-material-recovery.mjs 只读比较指定演练的流水与本地凭证。

smoke-material-recovery-test-base.mjs 默认不写入。实际演练必须通过
run-coordinated-script.mjs，指定 --apply、--phase、--run-id，
以及 --confirm=RUN-MATERIAL-RECOVERY-TEST。

本地配置 MATERIAL_RECOVERY_TEST_BASE_UUID，必须与业务配置及认证返回
UUID 一致；production 模式拒绝演练。该校验不能替代对测试副本的人工确认。

fault 创建模拟记录并注入申请更新前故障；resume 在新进程中恢复，
验证重复执行并完成模拟归还；cleanup 只清理归属匹配的演练记录。
continue-fault 用于核对已有流水后继续故障阶段，不能用于重新创建数据。

失败时保留原标识和证据，先只读诊断，不盲目重复 fault。
本地证据保存在状态目录的 material-drills 下，不提交到 Git。

本次验收范围与限制见
[2026-10-07 演练报告](../reports/MATERIAL_RECOVERY_DRILL_2026-10-07.md)。
