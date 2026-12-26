# 公开页面的读取与验收

## 首页参与统计

新版首页使用 `GET /api/public/overview?view=stats`。不传参数时保留原接口，旧客户端仍可读取推荐活动、近期活动和原有统计。新页面遇到旧版接口会从活动目录补算开放项目数。

在[桌面版](assets/portal-impact-desktop.webp)和[手机版](assets/portal-impact-phone.webp)中，参与概览保留四个完整名称。四枚邮票为内嵌 SVG，无需额外请求。截图使用本地示例数据。验收时检查千位分隔、真实的零值、部分数据缺失和重试恢复，确保长数字与文字不会互相遮挡。

| 字段 | 口径 |
| --- | --- |
| `openPrograms` | 只计报名中项目。献血车的多个班次在首页合并成一个项目 |
| `openSeats` | 沿用原有剩余名额口径，排除暂停报名、长期服务、排班及献血车等 |
| `totalRegistrations` | 所有公开活动的已确认与候补人数之和，保留各来源原有状态口径 |
| `inventoryCategories` | 与原概览的物资行数一致，按物资表做一次 COUNT，不下发物资明细 |

只有一个来源可用时返回 `ok: true`、`partial: true`，缺少的字段在页面显示为“—”，可以重试。两个来源都失败时返回 503。用户取消、请求超时和上游错误不能当作有效零值。物资统计和活动数据分别失效。

## 首页查找活动与校园指南

- 搜索框提交到 `/events#activity-finder`。关键字用 `q` 传递，校区用 `campus` 传递，默认只显示报名中的项目。“查看全部活动”显式传 `status=all`。献血车排班沿用 `category=blood`，即使暂时没有开放的班次，活动广场仍保留一个专项入口。
- 打开校区菜单时才请求公开目录。只从报名中的活动提取不重复的校区名，连续展开时复用原有的 10 秒公开缓存。读取失败仍可以搜索全部校区，也可以点重试。旧版统计不含开放项目数时，前述兼容读取仍会发生。
- 首页与内建广场的红格格指南直接引用仓库中的透明 WebP。只请求当前姿势，图片加载失败仍显示指南文字和图标。使用 Tab 逐项切换，按 Esc 关闭并检查焦点返回入口。
- 后台样式由运营端路由加载，UNO 与博爱之城的专用样式随游戏加载。活动报名表和反馈组件的共用样式保留在两端。改动后需要分别复核门户、运营端、登录页和游戏页。

## 数据与缓存边界

- 工作流的公开浏览只查询已确认、已签到和待筛选三类报名。行号用于检查分页重叠，报名编号用于献血车底表去重。完成投影后，公开快照内部的报名项仅保留活动编号和状态。最终 HTTP 响应只含允许公开的活动和统计。
- 会员、报名、审批和权限检查继续使用原路径。展示查询失败时不会自动重试一次整表扫描。若目标 NJUTable 不支持列查询，可将 `PLATFORM_PUBLIC_REGISTRATION_READ=rows` 切回原有分页读取，并重启对应服务。没有 SQL 能力的适配器沿用分页读取。该开关不影响物资统计查询。
- 旧活动先按状态与公开范围筛选。没有可展示项目时，跳过场次表和旧报名表。有可展示项目时，两张关联表并行读取，在内存中按活动与场次建立索引。与原先三张表并发相比，后一种情况多一次顺序等待，需结合旧活动使用量监测冷读。
- `PLATFORM_ROWS_READ_MS` 控制通用行读取和物资统计，`PLATFORM_MANAGEMENT_READ_MS` 控制工作流展示读取。默认均为 30 秒。值为 0 时绕过对应的展示缓存。既有活动快照、后台刷新窗口与按表失效机制不变。
- Next 在标签页内只短暂复用三个完整公开响应。首页统计与活动目录为 10 秒，生日功能探测为 15 秒。带自定义请求头、进度回调或取消信号的请求单独执行。写入开始与结束、账号或令牌改变时清空。手动刷新跳过浏览器复用，服务端仍按自己的展示策略响应。
- Next 导航只预取公开数据。原生导航保留已登录会员的首屏预取，悬停或聚焦「会员中心」时读取 `/api/portal/workflow/me`。只共享进行中的请求，响应不进入公开缓存。切换账号会分离并拒绝旧请求，报名写入也会停止共享此前的读取。
- 导航不预取账号资料、信件或报名表单。省流或 2G 网络跳过预取。信件仅对已确认参加生日计划的当前账号读取，无需等待早安晚安名片响应。身份改变后抛弃原账号的私有区域。

## 合成数据回归

本地以 123 个活动、2,000 条物资记录为样本。首页参与概览的响应由 2 个请求共 38,025 字节变为 1 个请求 123 字节，四项数字与旧口径一致。仅统计 JSON 正文，不含 HTTP 头和其他首页内容。按应用服务器规则提供 Brotli 时，同一组响应从 1,953 字节变为 123 字节。精简响应小于应用的压缩阈值。

另用模拟表与真实的公开路由处理函数在本机连续测试 3 轮，每轮同时发起 24 个请求。每轮物资计数与工作流报名列查询各执行 1 次，物资明细读取 0 次。改变库存、旧项目报名和献血车报名之后，分别核对按表失效后的数字。此测试不经过生产代理或实际 NJUTable，无法推算生产环境的延迟。

可在仓库根目录单独复测统计、报名投影、缓存与限流。

```sh
node --test tests/portal-participation.test.mjs tests/portal-registration-read.test.mjs tests/portal-public-reads.test.mjs tests/public-read-cache-tags.test.mjs tests/rows-by-values-throttle.test.mjs
```

## 发布前复核

先用隔离环境核对新旧接口、同一献血车排班的剩余名额及库存行数。对照冷读、重复浏览与写后刷新，按接口观察 p50、p95、依赖调用次数、429、超时及部分成功率。不要记录报名内容、学号、令牌或邮件地址。若物资 COUNT 不兼容，回退相关版本或修复查询，不要把失败显示成零。

四款游戏沿用原路由，由原生壳加载。Next 与原生入口共享 `public/app/portal/plaza-games.js` 和 `public/styles/game-shelf.css`。封面改动后执行 `node scripts/build-plaza-thumbnails.mjs`，并把生成的九个 WebP 与样式一起发布。游戏本体不随广场页面加载。

可对照[桌面端桌游区](assets/portal-shelf-desktop.webp)和[手机端桌游区](assets/portal-shelf-phone.webp)。两张图截自本地合成数据页面的 `/community#games` 区域，视口宽分别为 1,440 和 390 像素。只展示游戏入口，无账号和业务记录。

在仓库根目录运行已有检查。涉及回环 HTTP 的测试必须使用本地测试环境。

```sh
npm run verify
npm --prefix packages/shared test
npm run check:web
npm run test:browser -- plaza-shelf plaza-game-cards plaza-loading uno-loading avalon-loading game-boai-practice game-uno-campus-practice home-loading-resilience
```

在本机启动 Next 生产构建后，从仓库根目录运行 `node tests/campus-guide-next-e2e.mjs`。默认使用本机端口 3100，可通过 `SAMPLE_PORT` 指定其他端口、`PORTAL_CHROME` 指定 Chromium 可执行文件。脚本拦截公共接口并提供合成活动，检查校区复用、关键词编码、筛选范围、错误恢复、原图字节和键盘焦点。

`tests/mahjong-next-e2e.mjs` 需把 Next、原生资源与临时房间服务放在同一个本机地址，并将 `MJ_NEXT_BASE` 指向该地址。按需用 `MJ_CHROME` 指定 Chromium 路径。禁止向生产业务表写入测试记录。
