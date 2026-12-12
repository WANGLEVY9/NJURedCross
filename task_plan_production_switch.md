# Task Plan: 用户端全量生产切换（管理端保持原生）

## Goal
Owner 本地体验满意后授权：把**用户端（portal）32 条路由**全量切到 Next standalone 并部署上线；**管理端（/console/*、/admin、/console/login）保持原生不动**。重点核验后端接口↔前端映射，确保全部功能正常。

## 生产架构事实（已实读 docs/OPERATIONS.md + scripts/receiver-migration.md + diag）
- 新生产服务器 `47.116.184.159`（实例 i-uf6356uwag85yyjpejk0），运行目录 `/opt/njuredcross`。
- 原生 `njuredcross.service` 监听 3000；`njuredcross-deploy-bridge` 3001 缓冲；nginx `njuredcross_app`→3001。
- Next 兄弟服务 `njuredcross-web.service` 监听 3002（nginx `njuredcross_web` 直连，不经 bridge）。
- 接收器 `/usr/local/sbin/njuredcross-ci-deploy.py`（=scripts/receive-release.py 参考副本），**不在发布包**。
- nginx 站点/map/timing **不在自动发布包**，Owner 手工安装。
- `package-release.py` 已支持 web blob（web/release/web-runtime.tar.gz，确定性 tar）。
- CI 已备：`web` job（tsc/lint/build/standalone 契约）+ Release safety blob 核验 + deploy 打包 + SMOKE_NEXT_PATHS=vars.NEXT_MIGRATED_PATHS。
- **diag 实测**：生产当前 commit cab8c5c4（2026-12-09），3 服务 active，**无 njuredcross-web**；nginx 骨架/接收器补丁未安装。

## 访问边界（关键约束）
- `njuredcross-prod`/`njuredcross-new`：部署密钥，forced-command 仅接收器。
- `njuredcross-diag`：只读诊断 forced-command。
- `njuredcross-admin`：仅旧服务器 47.82.5.176，新服务器 Permission denied。
- 无 aliyun CLI。**无法从本机安装服务器侧 receiver/nginx/systemd**——须 Owner root（云助手/手工）。
- 可经部署密钥 pipe 发布包给接收器（CI 同路径），但接收器未补丁前拒收 web blob（fail-closed）。

## 路由划分（§8 清单逐条）
- Portal 32（30 exact + 2 regex）：/ /workflow-events /events ~^/events/[^/]+$ /materials /materials/{borrow,return,reimburse,rooms,inbound} /outreach /morning /morning/plaza ~^/morning/plaza/[^/]+$ /morning/invite-feedback /games/{uno,climate} /community /reimbursements /submit /photos /tasks /showcase /warmth /status /about /login /register /verify-email /reset-password /me /change-password
- Console（不动）：/console/login /console /admin /console/admin 及其余全部 /console/*
- 永不迁移：/api/* /app/* /styles/* /assets/*

## Phases
- [x] P1 读 receive-release.py / package-release.py / nginx site conf / web proxy.ts，确认契约
- [x] P2 实现 receive-release.py §1–§3 补丁（常量/白名单/web 函数/deploy 6 处/回执/公网健康）+ Python 测试（26 receiver OK / 49 全套 OK）
- [x] P3 核验 nginx site conf 骨架（map include、/_next location、两 upstream、HSTS/160M/1800s/timing 保留）
- [x] P4 nginx portal-paths.conf 填 portal 32 行（console 不写）；机械核验 MAP CLEAN（61 路由：portal 32→web，console 29+api/assets→app，无越界）；同步 receiver WEB_ENDPOINTS/WEB_PUBLIC_ENDPOINTS
- [x] P5 **接口映射全量核验**（Owner 重点）：portal 每页 API 调用→原生端点全部命中；生产只读 GET 9 公共端点 200；standalone SSR portal 200 / inbound 307；nginx /api→native 确认
- [x] P6 本地门禁全绿：python receiver 测试 49 OK；check:web PASS；root verify PASS（3863）；package PASS（1028 文件含 blob）；test:release PASS（webRuntime 2128 entries / 108 static assets / 服务 immutable chunk）
- [x] P7 合并 migration→main（Owner 授权直推，clean FF cab8c5c4→de674e15）；CI #1103 运行中
- [x] P8 服务器侧安装（**经 Owner 授权用 CUA 驱动阿里云云助手完成**）：receiver 补丁（py_compile OK）+ njuredcross-web.service（install 未 start）+ nginx 空 map + timing（加 next-static）+ **合并版 site conf**；nginx -t OK + reload；3 服务 active；公网 home/api 200、home 0 个 _next 标记（仍全原生）。备份 /opt/njuredcross-backups/preweb-20261212T144713Z
  - **实测 live 路径与 runbook 假设不同**：site conf 在 `/etc/nginx/sites-available/njuredcross`（sites-enabled/njuredcross 符号链接），**不是** sites-enabled/njuredcross-site.conf；timing 在 `/etc/nginx/conf.d/njuredcross-timing.conf`；另有 conf.d/njuredcross-migration-realip.conf（trust 旧 IP，未动）。live site 为单 upstream njuredcross_app、25M/180s、无 HSTS、server_name 含新 IP——**合并**而非覆盖（保留 TLS/server_name/25M/180s/proxy headers），新增 web upstream + map include + /_next/ location + location / 改 $njuredcross_backend。
  - live receiver 比 repo 基线旧两行（commit-baseline 演进），diff 7 删/138 增纯增量，覆盖安全。
  - 传输：服务器**无法访问 raw.githubusercontent.com**（curl 35 reset）→ 改用云助手「发送文件/粘贴文档内容」传 base64 bundle（md5 653bd7e0… 校验）+ 合并 site conf。
- [ ] P9 部署验收：release.json webRelease、两服务 active、3002 本地健康、公网 portal 页面 nonce CSP + /_next/static immutable、console 仍原生、遥测链路；随后装 portal-paths.conf+reload；公网切换后再设 NEXT_MIGRATED_PATHS=29 静态
- [ ] P10 更新 docs/plan/记忆；向 Owner 报告（含服务器侧待办与回滚）

## Decisions
- 管理端全保持原生：map 不含任何 /console/* 与 /admin、/console/login。
- 全量 portal 一次切换（Owner 要全量）；回滚＝注释 map 行 + reload（秒级）。
- 不伪造部署：服务器侧未安装前生产保持原生（fail-closed），如实报告。

## Status
**等待 8459f510 部署** — P8 服务器侧已装（receiver 补丁/web unit/空 map/timing/合并 site conf），并把线上提升到 nginx 契约值（HSTS+160M+1800s，实测 header 已生效）。首次合 main 暴露两个 CI 真缺陷并已修：①check-web.mjs parity 先于 npm ci 致 fresh checkout ERR_MODULE_NOT_FOUND（beedbc88 修，web job 转绿）；②我把 repo site conf 对齐线上旧值误降级破坏 nginx 契约测试（8459f510 修，本地 2/2）。线上安装经云助手；**发送文件「是否覆盖」默认关**致一次拷到旧 conf，已换新文件名重装。公网仍全原生（map 空、home 0 个 _next）。待 8459f510 CI 绿→deploy 解 blob 拉起 3002→装 portal map+reload→公网验收→设 NEXT_MIGRATED_PATHS=29。不伪造部署。