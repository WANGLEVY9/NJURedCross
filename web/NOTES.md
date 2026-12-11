# web/ 地基交接说明（公众端与管理端页面 Agent 必读）

Next.js 16 App Router + React 19 + TypeScript + Tailwind v4 + Radix + Motion + GSAP。
strangler 逐路由迁移：原生壳继续服务未迁移路由，`/api/*`、`/app/*`、`/styles/*`、
`/assets/*` 永不迁移。架构决策见 `docs/` 与迁移 ADR；本文件只讲**写页面时必须遵守的约束**。

## 1. 文件所有权

页面 Agent 只写自己的路由文件夹与页内组件，例如 `web/app/(portal)/events/**`、
`web/app/(console)/finance/**`。**不要改**下列共享地基（改动会让所有页面一起回归）：

- `web/proxy.ts`、`web/next.config.ts`、`web/app/layout.tsx`、`web/app/globals.css`、`web/app/styles/**`
- `web/components/ui/**`、`web/lib/**`
- `packages/shared/**`
- 仓库根的 `scripts/**`、`ops/**`、`.github/**`、`eslint.config.js`、`tests/**`、原生 `public/app/**`

需要地基变更时，把需求交回主代理串行处理，不要在自己的分支里顺手改。

## 2. CSP nonce：三条硬约束

`web/proxy.ts` 每请求铸 nonce，策略是 `script-src 'self' 'nonce-…' 'strict-dynamic'`、
`style-src 'self' 'nonce-…'`、`style-src-elem` 同上、`style-src-attr 'unsafe-inline'`。
生产**没有** `'unsafe-inline'` 脚本或 `<style>` 豁免。因此：

1. **页面必须动态渲染**。用 `await connection()`、`await headers()` 或
   `export const dynamic = 'force-dynamic'`。静态预渲染的页面拿不到每请求 nonce，
   PPR 与 nonce CSP 不兼容。
2. **可见样式不要写 `style={{ … }}` prop**。SSR 的 style *属性*无法带 nonce
   （`style-src-attr 'unsafe-inline'` 只是放行 React/Radix 的结构属性，不是给业务样式用的）。
   用 Tailwind class；需要动态值时用 `lib/use-css-vars.ts`（`useCssVars` / `setCssVars`，
   挂载后走 CSSOM）或 Motion/WAAPI。
3. **不要引入外部 CDN 脚本/样式/字体**，`default-src 'self'` 会拦掉。依赖一律自托管打包。

`<style>` 元素需要 nonce 时由 `lib/csp-nonce.tsx` 的 `NonceRegistrar` 处理；
`__NEXT_DATA__` 是 `application/json`，不执行，无需 nonce。

## 3. 冻结契约：复刻语义，不是只复刻外观

从 `@/components/ui/*` 导入，不要另造一套：

| 契约 | 入口 | 不可违反的语义 |
| --- | --- | --- |
| overlay 选型 | `overlay` 的 `openDrawer/openSheet/openModal/showMenu` | Drawer=创建/编辑，Sheet=窄屏同类流程，**Modal 只用于不可逆确认**，Menu=对象操作 |
| 关闭守卫 | `mountOverlay` 的 `beforeClose` / `controller.setCloseGuard` | 两者都必须 resolve **恰好 `true`** 才关闭；抛错也保持打开；关闭幂等且防重入 |
| 异步确认 | `confirmAction({...}) → Promise<boolean>` | 取消/关闭 resolve `false`，绝不 throw；`requirePhrase` 未满足时不 resolve `true` |
| 文本输入 | `requestText({...maxLength}) → Promise<string\|null>` | 取消 resolve `null`；空字符串是合法答案，与取消不同 |
| 草稿守卫 | `protectDrawerDraft(drawer,{readExtraState,readFields,isBusy})` | 提交中禁止关闭；放弃确认后**重新检查 busy**；写成功调 `markSaved()`，故意离开调 `release()` |
| 数据区域 | `AsyncRegion` / `useAsyncRegion` | 序列守卫丢弃乱序响应；骨架只在首次成功前出现；已有数据时刷新失败**保留数据并在下方追加带 retry 的错误态**；无数据或 401/403 必须清空 |
| 数据网格 | `DataTable` | 只浏览/筛选，**业务写操作离开网格进 drawer**；行 keyed 增量更新，轮询不得整表重建（焦点/选择/滚动必须存活）；zh-CN collation + 数值比较 |
| 原语 | `Button`（异步 onClick 自动 busy）、`Field`、`Segmented`、`Metric`、`ErrorState`、`Badge`、`StatusIndicator` | `ErrorState` 读 `isOffline/isAuth/isForbidden/isRateLimited/status`；`SummaryMetric` 不做 count-up（运营数字必须立刻正确） |

声明式 `<Drawer>/<Modal>/<Sheet>` 与命令式 API 共用同一守卫管线，二选一即可。

## 4. 语义单源

`@njuredcross/shared` 是纯 ESM + 手写 `.d.ts`，Next 与 `node --test` 都能直接 import，
无构建步骤。它**转发**原生 `public/app/**` 的纯逻辑，不是复制：

- `STAGE_META` 由原生纯函数派生：`draft/approval=warning`、`ready=accent`、
  `registering/running=success`、`hours=accent`、`ended/archived/deleted=neutral`。
  **不要复刻** `activity-workspace-redesign.css` 里 `data-stage` 的 divergence
  （报名中→info、ready 被并进 warning）。这张表对两端都是权威。
- 主题：`THEMES.portal` 与 `THEMES.console` 各 5 套，`resolveTheme`/`isThemeId` 校验；
  运行时用 `lib/themes.tsx` 的 `ThemeProvider surface="portal"|"console"` + `useTheme()`。
- 遥测 phase 是闭合白名单：`api navigation session module render paint resource binary upload image`。
  新增 phase 必须先登记，不能就地发明字符串。

## 5. 数据与遥测

- 一律走 `lib/api.ts` 的 `request<T>()`：它铸 `clientTrace`、带 `X-Client-Trace-ID`、
  处理 CSRF/401/403、抛 `ApiError`（`ErrorState` 直接可读）。**不要裸 `fetch`/XHR/WebSocket**。
- 会话：`getSessionState`/`setSession`/`onSessionChange`/`refreshSession`/`clearSession`。
  community 等需要会话门控的页面沿用原生 hydration 语义，不要在未登录时渲染业务数据。
- 浏览器阶段计时用 `lib/telemetry.ts` 的 `timeBrowserPhase(route, phase, task)`；
  资源慢加载用 `observePageResources()`。上报是 fire-and-forget，5% 采样亚秒成功、
  滚动窗口预算、闭合 body 白名单（不外泄 URL/错误文本/账号字段），且**绝不影响业务结果**。
- SSR 侧读数据走回环原生源（`NATIVE_ORIGIN`，默认 `http://127.0.0.1:3000`）。

## 6. 动效

`lib/motion.ts`：`DUR`/`EASE` 令牌、`prefersReducedMotion()`/`useReducedMotion()`、
`captureRects`/`playFlip`（keyed 行重排）、`shake`（校验失败）、`loadGsap()`（按需懒加载
GSAP/ScrollTrigger，不要在首屏同步引入）。尊重 `prefers-reduced-motion`，
`globals.css` 已把降级时长压到 1ms。入场用 stagger，退场用 `AnimatePresence`。

## 7. 本地验收

```bash
export PATH="$HOME/.nvm/versions/node/v22.23.3/bin:$PATH"
cd web && npm run dev            # http://127.0.0.1:3100
npm run check:web                # 仓库根：npm ci + tsc --noEmit + web eslint + next build + standalone 契约
```

`check:web` 是 CI `web` job 的必过门，**缺 standalone 输出即硬失败**（防 .tsx false-green）。
原生根检查显式排除 `web/`，所以只跑 `npm run check` 不会校验你的页面。

## 8. 发布布局（改管线前先读）

`outputFileTracingRoot` 是仓库根（`packages/shared` 在 `web/` 之外），所以 Next 的
standalone 镜像工作区布局：**入口是 `web/.next/standalone/web/server.js`**，
静态资产须落在 `standalone/web/.next/static/`。发布包 `web/release/web-runtime.tar.gz`
按此布局组装，systemd 以 `current/web/server.js` 启动。
`generateBuildId` 是 web/ + packages/shared 源码树的内容哈希，
保证「只改原生」的发布产出逐字节相同的 blob，不无谓重启 Next。