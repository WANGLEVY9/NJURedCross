# 管理端迁移前清单（native 基线）与分批切换记录

> 目的：记录**迁移前**原生管理端提供的模块 / 子模块 / 服务，供迁移后逐条对照确认。
> 基线来源：`public/app/console/navigation.js`（CONSOLE_SECTIONS + consoleSection 别名归并）、
> `web/components/console/**` 与 `web/app/(console)/**` 的 API 调用静态清点、
> 生产匿名 gate 探针（89 条，全 401/403，零 404/405/200）。
> 日期：2026-12-13。

## 分批策略（Owner 指示）

- **本次切换（19 路由）**：工作台、内建管理、物资管理、运营支持（留言墙/工作助手/操作日志）、登录与根别名。
- **暂缓（10 路由，逐个人工 review 比对后再切）**：活动管理族（含活动日历）、宣传管理族（含宣传展示维护）、
  财务管理族；另含红会照片墙（媒体审核业务交互重，一并列入 review 候选）。

## 模块 / 子模块 / 服务清单

### A 工作台
| 子模块 | 路由 | 服务（后端接口） | 本次 |
|---|---|---|---|
| 总览 | `/console/overview`（`/console`、`/admin` 别名归并） | `/api/events/overview`、`/api/materials/overview`、`/api/outreach/overview`、`/api/community/overview`、`/api/notifications/overview`、`/api/console/feedback`、`/api/audit/recent`、`/api/health` | 切 |
| 问题反馈 | `/console/feedback` | `/api/console/feedback` GET、`/api/console/feedback/{id}` PATCH | 切 |
| 管理员中心 | `/console/admin`、`/console/settings`、`/console/data` | `/api/health`、`/api/rows` GET/POST、`/api/rows/{id}` PUT/DELETE、`/api/audit/logs`、`/api/volunteer/workflow/management-tools` | 切 |

### B 业务模块
| 子模块 | 路由 | 服务 | 本次 |
|---|---|---|---|
| 活动日历 | `/console/calendar` | `/api/events/overview`、`/api/volunteer/workflow/catalog` | **暂缓** |
| 活动管理 | `/console/events`、`/console/workflow`、`/console/volunteers` | `/api/events/overview`、`/api/volunteer/overview`、`/api/volunteer/workflow`、`/api/volunteer/workflow/catalog`、`/api/volunteer/workflow/overview-activity`、`/api/volunteer/workflow/management-tools`、`/api/volunteer/hours-preview`、`/api/rows*`、`/api/audit/logs` | **暂缓** |
| 宣传管理 | `/console/outreach`、`/console/showcase` | `/api/outreach/overview|checklist|public-submissions|schema-preview|assignees|members`、`/api/outreach/public-submissions/{id}/attachments`、`/api/outreach/reviews/{id}/chain|step|opinion|opinion/resend`、`/api/outreach/publications/{id}/result|schedule`、`/api/console/showcase/items|batch|manual|extract`、`/api/console/tasks`、`/api/console/tasks/claims(+/{id}/review)`、`/api/console/skills(+/{id}/review)`、`/api/console/media/picks|deletes|{id}/raw|thumb|link|delete-review|picks/confirm` | **暂缓** |
| 内建管理 | `/console/community`、`/console/community/birthday`、`/console/community/morning` | `/api/community/overview|blessing-library|consent(+/{id}/withdraw)|interests(+/{id}/kick|blacklist|{action})|matching-preview|messages|submissions(+/{id}/review)|warmth-blacklist(+/{id}/release)|warmth-members/{ref}|warmth-reports(+/{id}/{action})`、`/api/community/morning/cards(+/{id}|/{id}/review)|revisions(+/{id}|/{id}/review)|invitations|members|blacklist(+/{id}/release)`、`/api/public/warmth/capabilities|interest|interests/{id}/withdraw` | 切 |
| 物资管理 | `/console/materials`、`/console/materials/returns`、`/console/materials/rooms`、`/console/materials/intake`、`/console/materials/inbound` | `/api/materials`、`/api/materials/overview`、`/api/preview/materials`、`/api/rows*`（物资表） | 切 |
| 财务管理 | `/console/reimbursements`、`/console/reimbursements/ledger`、`/console/reimbursements/summary` | `/api/reimbursements`、`/api/volunteer/hours-preview`、`/api/rows*` | **暂缓** |

### C 运营支持
| 子模块 | 路由 | 服务 | 本次 |
|---|---|---|---|
| 红会留言墙 | `/console/messages` | `/api/community/messages` | 切 |
| 红会照片墙 | `/console/gallery` | `/api/console/media/picks|deletes|{id}/link|thumb|delete-review|raw` | **暂缓(review)** |
| 工作助手 | `/console/agent` | `/api/console/agent/status|history|tasks` | 切 |
| 操作日志 | `/console/audit` | `/api/audit/logs|recent` | 切 |

### D 会话与壳
| 子模块 | 路由 | 服务 | 本次 |
|---|---|---|---|
| 管理端登录 | `/console/login` | `/api/auth/login|session|logout`、CSRF | 切 |
| 命令面板（壳） | 全局 ⌘K | `/api/console/search` | 随壳切 |

## 迁移前验证基线（已完成）

- 生产匿名 gate 探针 89 条：全部 401/403（路由存在 + 鉴权/CSRF 设防），零 404/405/200；
  唯一初报 404 系对 POST-only `/api/public/warmth/interest` 误用 GET（POST=401）。
- 静态 cross-ref：65 个 console 调用路径+方法 ⊆ native 路由（26 直接命中，其余由生产探针证实）。
- 本地合成 super_admin 功能 sweep：27/29 页干净渲染；4 页 error 纯因本地 fixture 缺口
  （showcase / community-morning / materials-intake / materials-inbound），生产路由存在且设防。
- 处理逻辑：root `npm run verify` 3863 测试全绿。

## 迁移后对照 checklist（切换后逐条勾）

- [x] 19 条切换路由公网返回 Next console 壳（匿名→Next 登录/鉴权页，非原生）。2026-12-13 实测 19/19 NEXT。
- [x] 10 条暂缓路由公网仍原生（响应与切换前一致）。2026-12-13 实测 10/10 native。
- [ ] 登录态逐页打开 19 路由：渲染、数据、写操作门（CSRF）与迁移前一致。（待 Owner 生产管理员登录抽查；本地合成 super_admin 已验 27/29）
- [ ] 命令面板 ⌘K 搜索可用（/api/console/search）。（待登录态抽查）
- [x] 暂缓族（活动/宣传/财务/照片墙）功能不受影响（仍原生）。
- [x] 回滚演练：注释 map 行 + reload 秒级回原生。2026-12-13 以 /console/audit 演练 comment→reload→restore→reload，全程站点在线，恢复后 audit=Next、events=native。

## 切换执行记录

- 2026-12-13 14:48 云助手 invocation `t-sh075xt3q6d59fk`：备份 `map-console-*`（portal-only.conf）→ 追加 19 行 → `nginx -t` ok → reload（CONSOLE_MAP_RELOADED）。
- 用户端 32 路由不受影响（/、/events、/materials、/morning/plaza 仍 Next）。
- 回滚：恢复 `map-console-*/portal-only.conf` + reload 即整段管理端回原生；单路由注释对应行 + reload。