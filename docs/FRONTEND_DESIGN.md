# 前端设计系统与交互约定

实现参考。规范性的美术方向、样式归属与尺度见 [DESIGN.md](../DESIGN.md)；运行与模块组织见 [前端 README](../public/README.md)；扩展动效、断点和组件预览见 [.impeccable/design.json](../.impeccable/design.json)。

## 前端架构

两套运行时按 strangler 逐路由并存。Owner 于 2026-12-11 授权全站现代化：新页面在 `web/` 用 Next.js（App Router）+ React + TypeScript + Tailwind v4 + shadcn/Radix 原语 + Motion/GSAP 实现，构建为自托管 standalone 运行包；未迁移路由仍由原生 ES Module 壳服务，`public/` 无构建工具、无外部运行时依赖。生产由 nginx 按路径分流：`/api/*`、`/app/*`、`/styles/*`、`/assets/*` 永远交回原生，`/_next/*` 恒走 `web/`，页面路由按映射表逐条切换；映射表出厂为空，切换与回滚都是 Owner 手工动作（见 [接收器迁移](../scripts/receiver-migration.md)）。因此**指向未迁移路由的链接必须是整页 `<a>`**，不能用客户端路由，否则 nginx 交回原生时会 404；已迁移路由清单在 `web/lib/navigation.ts`。

CSP 仍禁内联脚本与外部 CDN。原生为 `script-src 'self'; style-src 'self'`，动态样式经 CSSOM（`style.setProperty`）或 SVG 表现属性写入；`web/` 由服务端为每请求签发 nonce（`script-src 'self' 'nonce-…' 'strict-dynamic'`），自托管 bundle 本身允许，markup 里的 `style="…"` 仍会被拦。业务语义单源仍在 `public/app/**`，纯逻辑经 `packages/shared` 按身份转发给两端（转发须覆盖原生导出全集，由 `packages/shared/test` 断言），`web/` 不重抄。

```text
public/
  index.html                应用外壳（环境层、overlay 根、toast 根）
  assets/                   品牌标记与噪点纹理
  styles/
    font-faces.css          可选中文字体分包声明（不进入应用启动链）
    tokens.css              共享设计令牌（双表面：portal / console）
    themes.css              十套调色板的语义覆盖
    base.css                Reset、字体层级原语、环境视觉层
    components.css          共享组件层
    portal.css              公众门户布局
    admin.css               控制台工作区布局
    cube.css                共享方块/卡片几何
    refinement.css          精修层：焦点环、排版与入口收敛
    mobile.css              移动端适配
    calendar.css            献血车日历
    atmosphere.css          共享品牌光场与减少动态效果适配
    discovery-art.css       首页、活动广场与共享页脚的通透表面覆盖
    portal-discovery.css    活动发现页专项
    hero-showcase.css       首页主视觉轮播
    booking.css             报名流程
    experience.css         体验层细节
    warmth.css              温暖连接
    morning.css             早安晚安
  app/
    main.js                 引导、路由表、会话守卫、渲染管线
    core/                   dom / router / api / store / motion / format / toast / keys
    ui/                     primitives · overlay · palette · chart · table
    portal/                 公众端外壳与页面
    console/                管理端外壳、共享区域工具与页面
```

```text
web/
  app/
    (portal)/               公众端路由与页面私有组件（_page/）
    (console)/ (console-auth)/  管理端路由与会话门控
    foundation/             内部页
    styles/                 按页面拆分的样式表，全部在 globals.css 入册
    globals.css layout.tsx  令牌、主题与外壳
  components/
    ui/                     冻结契约原语（Panel / Drawer / Sheet / Modal / Field / Notice…）
    shell/                  两端外壳、导航、⌘K、资料提醒
    portal/ console/ media/ auth/   页面区域组件
  lib/                      api · telemetry · navigation · csp-nonce · themes · hooks
  NOTES.md                  迁移期约定、验收配方与逐条判定记录
packages/shared/            原生纯逻辑的身份转发 + 类型声明 + 一致性测试
ops/nginx/ ops/systemd/     Owner 手工安装的路径分流与 SSR 兄弟服务单元
```

### 设计系统要点

- **令牌先行**：共享颜色、字体、间距（4px 基数）、圆角、层级与动效时长以 `tokens.css` 为基础，`themes.css` 提供主题覆盖；日历文字、班次基础色、阴影及局部排版位于 `calendar.css`，环境光位于 `atmosphere.css`，首页和活动广场局部文字、阴影及排版位于 `discovery-art.css`。公众端与管理端沿用各自主题偏好和同名语义变量。
- **克制的主色**：主色承担关键操作、Focus、Active、数据高亮及随主题变化的背景光场；页面结构主要依靠排版、留白、分隔线与表面层次建立。
- **状态三重表达**：所有状态同时使用颜色、文字与图标（必要时加脉冲动效），不依赖颜色单独传达信息。
- **Card 不是默认容器**：只有具备独立语义、状态与交互时才使用面板；其余用 `wsregion` / `section-head` / 分隔线 / 表面层建立结构。
- **完整状态覆盖**：每个数据区域都实现 default / loading（骨架屏）/ empty（含主操作）/ error（原因 + 重试 + 技术细节）。
- **`web/` 沿用同名语义令牌**：五套主题、间距基数、圆角与动效时长在 `web/app/globals.css` 与 `web/app/styles/tokens.css` 复刻同一语义，页面样式按路由拆分后统一在 `globals.css` 入册；未入册的样式表不会进入构建产物。
- **字体角色修正只落在 `web/`**：正文与数字栈退出 Times-first 改 sans-first 并启用 `tnum`，品牌／标题／寄语的 editorial 衬线与 annotation 楷体保留。原生不动，所以 strangler 期间已迁移与未迁移路由的字体会有差异，**属预期，不是回归**。
- **运营数字立刻正确**：统计与台账数字不做 count-up 入场，首帧即真实值；动效只作用于 `transform` / `opacity`，不延迟数据可读性。

### 交互与动效

- **命令面板**：`⌘K` / `Ctrl K`（`/` 亦可）打开，支持模糊搜索、分组、最近使用与键盘导航；命令源由当前外壳注册，因此始终与当前界面能力一致。
- **快捷键**：`⌘K` 搜索 · `⌘I` 通知中心 · `⌘B` 折叠导航 · `⌘⇧D` 切换信息密度 · `Esc` 关闭当前面板／Inspector · `↑↓` 列表导航 · `Enter` 确认。快捷键可枚举，并在 Tooltip 与系统设置中展示。
- **Inspector 优先**：在列表中选中对象时右侧滑出详情，而不是跳转页面；窄屏自动改为覆盖式面板。
- **Drawer / Sheet / Modal 分工**：上下文创建与编辑用抽屉（窄屏自动降级为底部 Sheet），仅不可逆确认使用模态（支持输入短语二次确认）。
- **上下文菜单**：列表行支持右键菜单，动作按对象状态启用或禁用。
- **Motion System**：`transform` / `opacity` 驱动，共享时长为 90–620ms；日历筛选重绘为 220ms，全局背景无运动；包含页面淡入位移、FLIP 布局过渡（筛选与排序）、共享元素扩展（活动卡片 → 详情）、Spring 抽屉与开关、磁吸主按钮、面板 Spotlight 跟随、Hero 视差与数字滚动计数。全部遵循 `prefers-reduced-motion`。
- **写入前预览**：入库/出库/归还/盘点先显示 `18 → 15` 形式的库存变化与阈值影响；报名先说明「直接确认」或「候补第 N 位」。
- **结果凭证**：写入成功后返回业务编号、时间、操作摘要与后续动作；报名与代报名额外返回可下载的签到二维码。

### 数据可视化

图表全部为自研 SVG，不使用图表库默认皮肤：坐标轴与网格刻意弱化，数据承担视觉重量，支持十字准线、交互 Tooltip、图例开关与入场动画。趋势曲线只使用真实事件（活动报名/签到/取消、物资出入库流水）按 Asia/Shanghai 逐日聚合；没有事件时显示空状态而不是伪造曲线。

## 页面约定

### 日历与班次

- 预约工作区最大宽度为 1480px；日历内部保留月份/周导航与筛选，页面几何由 `booking.css` 统一管理，`calendar.css` 仅管理周日历。
- 桌面保持七列周视图，700px 及以下仅展示选中日期的班次；摘要始终统计整周筛选结果。
- 桌面提供「舒展/紧凑」密度，班次最小高度分别为 164px / 125px，选择保存在传入的日历状态对象中；700px 及以下单日布局不受桌面密度影响。
- 日期左右方向键在当前周内移动，Home/End 选择周首/周末，到边界停止；选中状态与焦点同步。
- 选择班次后立即滚动并聚焦详情容器；「返回日历」恢复选中班次焦点，若该班次不存在或不可见则恢复选中日期焦点。
- 点位与「仅看有名额」可组合，无结果时区分无排班和已满，重置保留当前周。筛选自动选择有匹配班次的日期，保留日期焦点与传入状态。
- 班次按点位、时间、名额、状态呈现，满额为中性浅灰虚线，可报名为浅绿，个人待审核/确认分别为暖黄与浅蓝；今日下划线、选中日期灰蓝底、周末文字独立表达。

### 首页与活动发现

- 首页与活动广场内容最大宽度为 1480px。首页桌面双列主视觉、原创海报与真实统计；760px 及以下主视觉单列，五个服务入口按宽度收至两列、单列。
- 1181px 起共享门户页头高 76px，导航项高 44px，当前页保留主题浅底、文字和下划线；滚动 12px 后切换为实色表面和轻阴影，过渡 160ms。
- 全平台背景由 `atmosphere.css` 按当前页面根类分配：主页暖纸、活动低噪、日历/会员中性工作底色、宣传象牙、内建暖纸。首页深蓝主视觉、白色服务章节和砂色页脚归 `discovery-art.css`。
- 首页统计保留现有 API 口径：开放活动数与剩余名额加大，累计参与与物资品类作为次级指标，0 值照实显示；概览失败显示「暂未更新」，不伪装为零。
- 近期活动与活动广场复用活动行组件：最多六项，桌面双列、手机单列，单项横向展开；空态提供真实下一步。献血车聚合为一个入口，与普通活动统一日期块、日期／地点／安排三行及报名操作，日期、点位名称、班次数和名额来自真实记录。
- 活动广场展示搜索、状态、分类和校区的已选条件，支持单项清除与全部重置并同步 URL；清除状态或分类后聚焦对应分段，清除搜索、校区或重置全部后聚焦搜索框。结果通过 polite、atomic 状态区域宣告。键盘输入跳过列表 FLIP，指针输入恢复。
- 减少透明度偏好使服务面板、统计条和广场标题变为纯白。

### 报名与结果

- 报名资料采用参与者身份签：姓名与章节标题使用系统无衬线栈，账号信息采用系统衬线栈，注释使用系统楷体栈；英文优先 Times New Roman。应用不加载中文字体 WebFont，避免首次进入和页面切换被数 MB 的字体请求拖慢。标签和值统一行高并按基线对齐。勾选框对齐确认文字首行，状态反馈与提交门禁保留。
- 心愿清单沿用内建的信笺语言，以心形邮票、书签和信封空态区分关注内容；卡片展示班次日期与地点，查看入口按普通活动／献血车类型返回对应页面。
- 普通活动采用日期导航、场馆分组、两行班次选项；日期切换更新详情与 URL 并保留键盘焦点。已报名与当前选中独立表达，不推测报名资格。
- 确认区桌面左侧突出时间、地点和参与安排，右侧为只读身份与报名操作；1000px 以下按任务顺序堆叠。标题用系统无衬线栈，正文 16px，班次时间 20px，状态 13–14px；不新增运行时依赖。
- 须知未确认时按钮具有实色禁用外观。提交期间阻止刷新干扰，以服务器返回结果区分成功与待审核；结果不确定时保留提示并禁止本页重复提交，后续查询到记录后恢复真实状态。提交成功但后续刷新失败不宣称报名失败。
- 记录复用 `registrationPresentation()`，默认紧凑展示事实与进度，原生 Disclosure 按资格提供取消/请假和签到。刷新保留仍被允许的操作中的原因草稿、待上传文件、展开状态与焦点；操作成功后清除对应输入。上传完成不等于签到已核验。
- 心愿清单采用低强调度信笺；空态提供返回班次入口，始终说明提醒不预留名额。五个主题均使用现有语义色与主题令牌。

## 验证

浏览器回归见 `tests/browser/`（`discovery-art`、`discovery-density`、`calendar-design`、`booking-flow`、`navigation` 等），全部使用合成账号与合成数据。`web/` 另有自己的门 `scripts/check-web.mjs`（shared 一致性测试 → `npm ci` → tsc → eslint → `next build` → standalone 产物契约）：原生检查按 `.js/.mjs` 过滤会静默跳过 `.tsx`，只跑根门等于 false-green。本地验收生产运行包不要用 `npm run start`（`output: 'standalone'` 下它会 404 掉全部 `/_next/static`），配方见 `web/NOTES.md` §8b。发布完成须按 [部署与回滚](OPERATIONS.md) 核对 Actions、服务器发布清单和线上页面。
