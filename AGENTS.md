# 仓库工作约定

- Owner 为 WANGLEVY9。Owner 已授权的维护工作，完成相关检查后直接提交并推送 main，不为每次修改建立新的 PR。自 2026-12-29 起 Owner 授权全体协作者直接开发并推送/合并 main（ruleset `main-contributor-reviews` 已禁用）；主题分支与 PR 仍可选用。
- 部署改为服务器每 15 分钟同步：`njuredcross-main-sync.timer` 跑 `scripts/main_sync.py`，从 GitHub main 全量构建（含 Next standalone、样式 bundle、游戏挂载）并经发布接收器上线；CI 流水线（ci.yml / deploy.yml）已暂停，不再自动部署。任务结束前检查同步状态 `sync-state.json`、服务器发布清单 `release.json` 与线上实际页面；如未同步成功，明确报告并处理，不以推送替代部署。
- 不强推、不删除 main。先检查最新 main，保留已有改动；工作区有不属于当前任务的修改时使用干净的独立检出，不能一并提交。
- 生产 .env、API Token、数据库、照片、账号和部署私钥不得提交源码。自动发布与数据库迁移独立；合成测试不得写入真实业务表。
  - 豁免：`public/assets/events-carousel/activity-01..06.webp` 是已获授权的公开活动照，Owner 于 2026-12-05 确认可入库；它们同时是 `activity-*` 优化变体的构建输入，移除后无法重建线上正在服务的变体。此豁免只覆盖这六个文件，新增照片仍须先取得 Owner 授权。
- 部署流程及回滚见 docs/OPERATIONS.md。
- UI 架构：Owner 于 2026-12-11 授权全站前端现代化，栈为 Next.js（App Router）+ React + TypeScript + Tailwind v4 + shadcn/Radix + Motion/GSAP，按 strangler 逐路由迁移，新实现落在 `web/`，约定见 [前端设计系统](docs/FRONTEND_DESIGN.md) 与 `web/NOTES.md`。`public/app/**` 仍是业务语义单源，纯逻辑经 `packages/shared` 按身份转发给两端，不得在 `web/` 重抄；未迁移路由继续由原生壳服务。生产切换（nginx 路径映射、systemd 兄弟服务、服务器侧 receiver）须 Owner 手工执行，仓库内映射表出厂为空。

- 管理端功能、按钮、后端接口与状态机契约见 [管理端契约手册](docs/console-functions-contracts.md)（含 8 册模块分册）与潜在缺陷审计 [审计报告](reports/CONSOLE-POTENTIAL-BUGS-AUDIT-2027-01-02.md)；修改管理端按钮、接口路径、状态门槛或权限判断前先读对应契约并同步更新文档，防止跨壳/权限/守卫回归。
- 新增或修改接口、外部依赖、后台任务与页面加载时，使用统一观测入口，验证成功、失败、超时及脱敏。要求见 [链路观测与保留策略](docs/TELEMETRY.md)。
