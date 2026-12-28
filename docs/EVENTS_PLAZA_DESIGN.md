# 活动广场参考图实现

正式页面为 `/events`；独立效果案例为 `/design/events-plaza.html`。
案例使用内存中的六条演示活动，筛选和轮播均可交互，不访问业务 API，不提交报名。
两者共享轮播、类别入口、流程组件及活动卡片。

字体：大标题使用站点 serif 栈（`--font-serif`），正文与卡片使用
`--font-sans`。两者都由设备本地字体组成：macOS 使用 PingFang / Songti /
Kaiti，Windows 使用 Microsoft YaHei / SimSun / KaiTi，Linux 回退到 Noto。
应用不再加载中文字体 WebFont：此前按需分包仍会在首次进入时请求约 12 个、
合计约 2.54MB 的 WOFF2 文件，并显著拖慢活动广场和管理端的首次加载。
`public/assets/fonts/roles` 仅保留为可选离线资产，不进入页面启动链。

七类图标沿用 `activityEmblem()`，不另行生成。
轮播支持上一张、下一张、方向键和暂停，鼠标停留、键盘焦点期间停止自动切换；
系统减少动态效果偏好会停用自动播放。切换路由时清理定时器。
活动、宣传、内建、物资四个广场默认使用 `framed` 35% / 65% 分栏、照片标题底栏和页码；
活动为 `01 / 06`，其余广场按三张影像显示 `01 / 03`。主视觉与下方内容共用页面左右边界。
桌面照片轨高度使用 `clamp(360px, 34vw, 520px)`，避免宽屏 3:2 照片被压进过扁的窗口；手机照片轨使用 3:2，并以 `contain` 完整展示少量 4:3 素材。

活动轮播使用六张已授权公开活动照，照片 URL、替代文本与逐张焦点位于
`public/app/portal/plaza-slides.js` 的 `EVENTS_SLIDES`。原始活动照按仓库豁免入库，
优化变体仍放独立照片存储，不进入源码发布包。

本地验证：分别以端口 3137 启动 `scripts/preview-site.mjs`，以端口 3138 启动
`scripts/preview-workflow.mjs`；运行 `node scripts/verify-events-plaza.mjs`。
脚本通过本机 Edge 检查桌面、手机案例交互和正式活动页的合成数据展示，截图保存在 reports。
