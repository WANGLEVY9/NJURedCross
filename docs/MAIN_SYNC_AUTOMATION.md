# main 分支十五分钟同步

`scripts/main_sync.py` 是 CI 暂停后（2026-12-29 起）的**主**部署通道：服务器每
15 分钟从 GitHub main 全量构建并经发布接收器上线。CI 活跃时它也可作为兜底，
此时默认等待 `Quality gate`。

## 工作方式

1. 用 `git ls-remote` 读取 `refs/heads/main` 的最新 SHA。
2. 与 `/var/lib/njuredcross-deploy/release.json` 的 `commit` 比较；相同则退出。
3. 质量门：默认读取 GitHub check runs，仅当 `Quality gate` `completed/success`
   才继续；未完成本轮跳过。CI 暂停后 timer 以 `--no-quality-gate` 运行，改以
   **服务器构建成功**作为质量门（构建失败即不部署）。
4. 下载该 SHA 的公开源码包并**全量解包**（含 `web/`、`ops/`、`scripts/`），
   拒绝链接与不安全路径。
5. 调用源码内 `ops/server/sync-build.py` 构建与 `scripts/package-release.py`
   等价的全量发布包：原生运行时白名单 + 发布期样式 bundle + 游戏挂载 +
   Next standalone blob（`web/release/web-runtime.tar.gz`），manifest 的
   `commit` 为 GitHub SHA。Next 构建受 `NODE_OPTIONS=--max-old-space-size=1280`
   约束以适配 2 GiB ECS。
6. 发布包交给现有 `/usr/local/sbin/njuredcross-ci-deploy.py`。接收器仍负责
   并发锁、备份、文件哈希校验、服务重启、健康检查和失败回滚。
7. 在 `/var/lib/njuredcross-deploy/sync-state.json` 记录最近检查、等待门禁、
   成功或失败原因；日志写入 journald。

## 前端版本核对

`web/native-inputs.json` 列出 Next.js 另外引用的目录和文件，包括完整的 `public/app`、原生样式和游戏封面。
`ops/server/sync-build.py` 与 `web/next.config.ts` 按仓库相对路径和文件内容计算 SHA-256。
缓存使用完整哈希，前端构建号取前 24 位。两边都跳过生成的 `public/styles/app*.css` 和 Next 构建目录。
新增跨目录资源时运行 `node --test tests/web-native-inputs.test.mjs`。仅改后端时允许沿用前端构建号。
核对后端仍要检查发布清单和实际接口。

## 安装

在项目根目录以 root 安装：

```sh
sudo install -m 0755 scripts/main_sync.py /usr/local/sbin/njuredcross-main-sync.py
sudo install -m 0644 ops/systemd/njuredcross-main-sync.service /etc/systemd/system/
sudo install -m 0644 ops/systemd/njuredcross-main-sync.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now njuredcross-main-sync.timer
```

`ops/server/sync-build.py` 无需单独安装：同步器从 GitHub 源码包内读取它。
CI 暂停后把 service 的 `ExecStart` 追加 `--no-quality-gate` 并 `daemon-reload`。

服务以 root 运行，因为现有发布接收器需要更新 `/opt/njuredcross` 并重启
`njuredcross.service`；脚本本身不读取或保存 GitHub Token、SSH 私钥或生产
`.env`。2 vCPU/2 GiB 资源约束由 service 的 `NODE_OPTIONS`、`Nice=10`、
`IOSchedulingClass=idle` 与 swap 保障。

## 手动检查

```sh
sudo systemctl start njuredcross-main-sync.service
sudo systemctl list-timers njuredcross-main-sync.timer
sudo journalctl -u njuredcross-main-sync.service -n 100 --no-pager
sudo cat /var/lib/njuredcross-deploy/sync-state.json
```

只检查、不部署：

```sh
sudo /usr/bin/python3 /usr/local/sbin/njuredcross-main-sync.py --dry-run
```

`--skip-ci-check` 仅用于明确的紧急人工操作；`--no-quality-gate` 用于 CI 暂停期。

## 边界

- 公开仓库无需额外凭据；GitHub API 或网络失败时失败闭合，不会猜测部署。
- 带质量门模式下 `Quality gate` 失败、被取消或尚未完成时不会部署。
- 现有接收器的 `deploy.lock` 仍会串行化并发发布。
- 前端文件可热更新；后端或依赖变化由接收器重启服务。数据库迁移不在本任务
  自动执行，仍按 `docs/OPERATIONS.md` 单独处理。
- 回滚：接收器每次部署备份于 `/opt/njuredcross-backups/main-*`；失败自动回滚，
  人工回滚按 `docs/OPERATIONS.md` 用上一备份/上一 commit 发布包重喂接收器。
- 停止或移除：`sudo systemctl disable --now njuredcross-main-sync.timer`。