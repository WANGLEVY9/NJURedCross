# Task Plan: 第四轮设计反馈（反馈抽屉 / 备案 / 内建卡片封面 / 参与说明）

## Goal
按 Owner 第四轮 4 截图反馈，在 `feat/frontend-modernization`（worktree NJURedCross-modernization）完成四项设计升级，门禁+浏览器实证后提交推送，刷新 3100 本地体验入口。生产切换仍 Owner gated，不动 nginx 映射表。

## Owner 原话（四项）
1. 问题反馈抽屉：移除解释性/防御性内容（蓝色 info notice「活动类反馈会直接发送给所选活动的负责人；管理员完成后…」），整体升级侧边抽屉组件。
2. footer 备案「粤ICP备2026182932号」：左贴边丑 → 居中 + 配备案图标 + 优化展示字体。
3. 内建广场：生日祝福/早安晚安「很漂亮有书面质感的卡片封面」被替换掉 → 重新设计打磨；南小红UNO/气候哨兵两游戏卡同样打磨。
4. 「怎样开始参与」：表述+字号优化，准确说明内建广场作用与各模块参加方式。

## 取证结论（已确认）
- 预览 `/community` 走 **legacy 分支**（`/api/public/warmth/capabilities` 404 → 静默回退，已知环境项）。legacy 生日/早安 = `.program` 纯白瓷砖（community.css:301），**无封面**；纸质 art 卡（ProgramArtCard + community-art）只在 birthday 分支。UNO/气候 art 在 ≥1200 缩到 100×82@0.3、≥1500 78×64 → 宽屏几乎不可见。这就是「封面被删」的感知来源。
- 反馈抽屉防御 notice = feedback-drawer.tsx:254-258 `<Notice tone="info">`；description 亦偏解释；email hint 偏解释。
- footer bar = portal-footer.tsx:37-44，`org · icp [spacer] values` 左贴。
- 怎样开始参与 = legacy-view.tsx LegacySections（LEGACY_GUIDE_* + LEGACY_STEPS + LEGACY_WARNING），字号 t-caption 偏小，末黄框防御。
- house style：纯 CSS+WAAPI，CSP style-src 'self' 禁内联 style；editorial 衬线标题/楷体 annotation；framed 纸感；red accent。

## Phases
- [x] P1 取证 + 读 Drawer/Segmented/feedback CSS/pfoot CSS/plaza tokens
- [x] P2 反馈抽屉：去防御 notice + 组件升级（暖纸 header+accent 下划线、segmented、counter pill、textarea 176px）
- [x] P3 footer 备案居中 + ShieldCheck 图标 + pill + 字体（grid 1fr auto 1fr）
- [x] P4 内建四卡纸质封面：legacy 瓷砖 + 两游戏卡统一 `.program__cover` 纸带 + 居中纯 CSS 插画
- [x] P5 怎样开始参与：lead+三步重写+字号放大+去防御黄框改支持行
- [x] P6 门禁 check:web 全绿 + root verify 3863 pass/0 fail（node22）
- [x] P7 探针 PROBE CLEAN：1512/1280/768/375 封面 contained 且无标题重叠、无 h-overflow/CSP/意外404/console；feedback 0 notice；icp centerX≈vw/2 带图标
- [x] P8 重组 standalone + 重启 3105 + 3100/community 200
- [x] P9 逐文件 commit + push 迁移分支（07b40086）；更新 task_plan/记忆/spec（spec 已记刻意分歧）

## Decisions
- 不伪造 capabilities happy path；legacy 视觉必须自身好看（Owner 本地看到的就是 legacy）。
- 封面用纯 CSS 纸感插画（信封/火漆/邮戳/纸纹；日出/信笺；UNO 牌扇；气候徽章），不新增照片资产（避免授权门）。
- 去防御：删 feedback info notice、删 guide 黄框 warning（改为安静一行支持提示，非警告横幅）。
- 备案图标用通用 shield/badge 图标，不伪造官方备案徽标。
- 封面插画必须是 `.program__cover` 的**居中子元素**，不能把 art class 放在 cover 自身（否则整带被 rotate 压到标题）。

## Errors
- 首版把 `community-art--birthday` 直接放在 `.program__cover` 上 → 整个 450×150 带变成旋转信封，−7° 使角部摆进标题行（1280 截图标题被压）。修复：cover 改中性纸带 + 居中子插画（legacy-view/game-cards），并给 cover 子插画设 220×118 / ≥1200 190×104 / ≥1500 170×94 以容纳旋转包围盒。
- 游戏卡原 `__copy` margin-top 62px 是为浮动角饰预留；插画入带后回收为 18px（仅 uno/climate）。

## Status
P1-P9 完成。提交 `07b40086` 已推 `feat/frontend-modernization`（fast-forward，无强推）。该分支不触发 CI/部署（CI 只在 main/PR），生产切换仍 Owner gated、nginx 映射表保持空。本地 3100 已刷新（BUILD_ID 1de1ef55…，/community 200 且含 program__cover）。志愿者照/千纸鹤建表仍 Owner gated。