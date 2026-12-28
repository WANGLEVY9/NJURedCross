# Notes: 用户端全量生产切换 — 接口映射核验（P5，Owner 重点）

## 架构结论（实读源码）
- `web/next.config.ts:63-69` rewrites 仅 `NODE_ENV==='development'`；生产 `devOrigins=null`，**Next 不代理 /api**。
- `web/lib/api.ts` 浏览器侧 same-origin `/api/*`（credentials same-origin + CSRF + 401 清 session + GET 12s 预算/一次重试 + telemetry）。
- 生产 nginx `map $uri $njuredcross_backend` default `njuredcross_app`(3001 bridge→3000)；`/api/*` 永不入迁移表 → 恒走原生。
- portal page.tsx 多为 `dynamic='force-dynamic'` 薄壳渲染 client view（PortalGate 等），**SSR 不 fetch 业务数据**；`NATIVE_ORIGIN` 在 web/ 仅 next.config dev 用，生产 inert。
- 故映射正确性 = ①nginx /api→native ②web 每个 /api 调用在原生存在。原生 server.js 未改。

## 静态交叉核验（web portal 调用 ↔ 原生路由，全部 MATCH）
原生端点清单：`/tmp/native-api-paths.txt`（server.js+lib 字面量 185 条）；动态子路径用 regex。
- auth（web/lib/auth.ts）：login logout registration-config register email-codes verify-email reset-password change-password/code change-password avatar account session → 原生全有 ✓
- portal：me pen-name skills skills/ workflow/me workflow/wishlist workflow/hours workflow/events/ workflow/registrations/ → server.js:5798 startsWith `/api/portal/workflow` + 字面量 ✓
- morning：card card/withdraw cards cards/ favorites favorites/ tags invitations/mine invitations/feedback/{token} → lib/morning/{api,shared,plaza,tags,invitations}.js；feedback regex invitations.js:448 ✓
- games/uno/ ✓；reimbursements ✓
- public：overview events events/ cranes participation-guide writing-types registrations/lookup submissions/{article,design} workflow/events ✓
  - warmth：capabilities interest blessings blessings/mine blessings/delivered blessings/ reports/{id}/acknowledge(server.js:5013 regex) interests/{id}/update(5204) interests/{id}/withdraw(5233) ✓
  - materials：catalog borrow-eligibility requests loans returns（publicMaterialRoutes startsWith）✓
  - attachments{,/mine,/}（api.js:219 mine）media{,/activities,/upload-ticket,/confirm,/batch-rename,/picks,/download-zip}（lib/attachment/media.js）tasks{,/mine,/}（tasks.js:390）showcase{,/covers/} feedback{,/activities,/mine,/mine/}（lib/feedback/index.js:383 regex）✓
- volunteer/workflow/events/（position-roster）→ server.js:5798 startsWith ✓
- community/overview（portal morning-api 共享读）✓
- `/api/public/media/direct-upload`＝**telemetry traceRoute 标签**，真实上传到 Box（sameOrigin:false），票据由 upload-ticket 发；非原生端点，无需映射 ✓
- `/api/console/showcase/batch`＝console-only（requireConsoleAccess），portal 页面不引用（grep 无 portal importer）✓

## 生产只读 GET 实证（https://njuredcross.cn，全部 200）
overview / events / warmth/capabilities / showcase / cranes / participation-guide / writing-types / materials/catalog / feedback/activities
- 注意：capabilities 生产 200 → community 生产走 birthday 分支（本地 preview 404 走 legacy 是合成 fixture 环境项，非生产）。

## standalone SSR 实证（127.0.0.1:3105，无 nginx，验证 WEB_ENDPOINTS 安全）
/ /about /status /events /materials /me /login /morning/invite-feedback /verify-email /community /games/uno → 200
/materials/inbound → 307（redirect('/materials/return')，urlopen 跟随到 200）
- 全 portal 仅 inbound 一处 SSR redirect（grep redirect/notFound 全 (portal) 树证实）。

## 切换清单口径
- nginx map：portal 32 行（30 static + 2 regex），含 /materials/inbound。
- 接收器 WEB_ENDPOINTS / WEB_PUBLIC_ENDPOINTS：30 static（urlopen 跟随 inbound→return）；2 dynamic 无稳定 id 不做健康检查，仅 map 路由。
- CI `NEXT_MIGRATED_PATHS`（smoke-public.mjs checkNextPage 用 redirect:'manual' 断言 200）：29 static＝30 减去 /materials/inbound（307 会断言失败）；2 dynamic 无 id 不入 smoke。