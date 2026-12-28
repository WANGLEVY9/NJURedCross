# 发布接收器 strangler 迁移补丁（Owner 手工安装）

日期 2026-12-11 · 适用分支 `feat/frontend-modernization` · 关联 ADR：全站 Next.js 现代化迁移

生产接收器由 Owner 安装在 `/usr/local/sbin/njuredcross-ci-deploy.py`，**不在发布包内，
CI 无法替它上线**。仓库内的 [receive-release.py](receive-release.py) 是参考副本；
本文件给出把它升级为支持 Next 兄弟服务所需的**精确改动**。安装前先把线上副本与
仓库参考副本 diff 一遍（线上可能有漂移），再按下列语义合并，不要盲目整文件覆盖。

发布打包侧（[package-release.py](package-release.py)）已经在本分支完成：

- `web/` 不存在时行为与原生打包完全一致（惰性）。
- `web/package.json` 存在时：`npm ci` + `npm run build`（Next standalone），把
  `web/.next/standalone/**` + `web/.next/static/**` + `web/public/**` 组装成**单个
  不透明、可哈希校验的成员** `web/release/web-runtime.tar.gz`（确定性 tar：排序、
  零 mtime/属主；gzip mtime=0）。构建失败或缺 standalone 输出会**硬失败**，绝不
  静默退化成原生包（anti-false-green）。
- 外层白名单只新增这一个路径；`web/` 源码、`node_modules`、`.next` 目录从不直接
  入包，隐藏路径部件在外层依旧被拒绝。blob 内部的 `.next` 布局由接收器/核验器按
  各自的规则校验。
- CI 的 `Release safety` 会解包 blob、`node --check` 其 `server.js`，并在隔离端口
  真正启动 standalone 服务，逐字节核验一个 `/_next/static/*` 资产（200 + immutable）。

## 0. web/ 应用侧契约（由 web/ 负责 Agent 保证，CI `web` job 强制）

1. `next.config` 设 `output: 'standalone'`；建议 `generateBuildId` 用 web/ 源码树
   哈希等稳定值，使「只改原生」的发布产生逐字节相同的 blob，避免无谓重启 Next。
2. `web/package.json` 提供 `lint`、`build` 脚本与 `typescript` devDependency，并提交
   `web/package-lock.json`（`scripts/check-web.mjs` 会强制检查）。
3. `web/proxy.ts`（Next 16 的 middleware 约定）为每个 SSR 页面发**每请求 nonce CSP**（`script-src 'nonce-…'`）
   与点击劫持保护（`X-Frame-Options: DENY` 或 `frame-ancestors 'none'`）；matcher 必须
   放行 `/_next/static`（静态资产不带业务 env 也要可服务）。
4. Next 的 SSR 数据读取走回环原生源（单元文件默认 `NATIVE_ORIGIN=http://127.0.0.1:3000`，
   变量名以 web/ 实现为准）。原生 `lib/http/response.js` 的 CSP **保持不动**。

## 1. 接收器常量与白名单

```python
from pathlib import Path, PurePosixPath   # 新增 PurePosixPath

ROOT = Path('/opt/njuredcross')
# ...既有常量不变...
WEB_RUNTIME_MEMBER = 'web/release/web-runtime.tar.gz'
WEB_ROOT = ROOT / 'web'
WEB_RELEASES = WEB_ROOT / 'releases'
WEB_CURRENT = WEB_ROOT / 'current'
WEB_SERVICE = 'njuredcross-web.service'
WEB_ORIGIN = 'http://127.0.0.1:3002'
# 已迁移路由的本地健康清单：与 nginx map / NEXT_MIGRATED_PATHS 同步维护。
# 本分支已按「用户端全量切换」填好 30 条静态 portal 路由（见 receive-release.py）；
# 两条动态 pattern（/events/:id、/morning/plaza/:id）由 nginx 路由但无稳定 id 不做健康检查。
# /materials/inbound SSR redirect 到 /materials/return，urlopen 跟随后得 200。
# 管理端 /console/*、/admin 保持原生，不在此清单。
WEB_ENDPOINTS = ( '/', '/workflow-events', '/events', ... '/me', '/change-password' )  # 30 条，全文见 receive-release.py
# 公网健康清单同样与 nginx map 同步；仅上报不阻塞（沿用 publicHealth 语义）。
WEB_PUBLIC_ENDPOINTS = WEB_ENDPOINTS
MAX_SIZE = 128 * 1024 * 1024   # 原 32 MiB；Next standalone blob 需要更大上限
```

`runtime_path` 的白名单元组加入 blob（其余不变）：

```python
    return name in ('server.js', 'package.json', 'package-lock.json', WEB_RUNTIME_MEMBER) or (name.startswith('lib/') and name.endswith('.js')) or (name.startswith('public/') and not name.endswith('README.md'))
```

说明：

- 外层成员数上限（1000）不变——blob 只是 1 个成员；`node --check` 只作用于 `.js`，
  blob 以 `.gz` 结尾自动跳过。
- `NJRC-MANIFEST-V1` 基线查询按 `runtime_path` 遍历旧清单，blob 自动纳入基线哈希，
  增量发布逻辑无需额外改动。
- blob 内部成员上限：≤20000 个文件、解压后 ≤512 MiB（standalone 含精简 node_modules）。

## 2. 新增函数（放在 health 系列函数附近）

```python
def web_service_installed():
    return subprocess.run(('systemctl', 'cat', WEB_SERVICE),
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def extract_web_runtime(blob, release_id):
    """把已哈希校验的 standalone blob 解到全新版本目录；任何不安全成员立即拒绝。"""
    target = WEB_RELEASES / release_id
    if target.exists():
        raise ValueError('Web release directory already exists: ' + release_id)
    target.mkdir(parents=True)
    try:
        with tarfile.open(blob, 'r:gz') as archive:
            members = archive.getmembers()
            if len(members) > 20000 or sum(m.size for m in members) > 512 * 1024 * 1024:
                raise ValueError('Web runtime content exceeds limit')
            names = [m.name for m in members]
            if len(set(names)) != len(names):
                raise ValueError('Duplicate web runtime entry')
            for member in members:
                path = PurePosixPath(member.name)
                if not member.isfile() or path.is_absolute() or '..' in path.parts:
                    raise ValueError('Unsafe web runtime entry')
            required = {'web/server.js', 'web/package.json', 'web/.next/required-server-files.json'}
            if not required.issubset(set(names)):
                raise ValueError('Web runtime missing standalone entry files')
            if not any(n.startswith('web/.next/static/') for n in names):
                raise ValueError('Web runtime missing client assets')
            for member in members:
                destination = target / member.name
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as source:
                    destination.write_bytes(source.read())
    except Exception:
        shutil.rmtree(target, ignore_errors=True)
        raise
    return target


def switch_web_release(target):
    pending = WEB_CURRENT.with_name('current.pending')
    pending.unlink(missing_ok=True)
    pending.symlink_to(target, target_is_directory=True)
    os.replace(pending, WEB_CURRENT)   # 原子切换


def web_health_once():
    run('systemctl', 'is-active', '--quiet', WEB_SERVICE)
    for endpoint in WEB_ENDPOINTS:
        with urlopen(WEB_ORIGIN + endpoint, timeout=5) as response:
            if response.status != 200:
                raise RuntimeError('Local Next page check failed: ' + endpoint)


def web_health(attempts=5, pause=2):
    for attempt in range(attempts):
        try:
            web_health_once()
            return
        except Exception:
            if attempt == attempts - 1:
                raise
            time.sleep(pause)
```

注意：blob 内部的 `.next`、`node_modules/.bin` 等隐藏部件是**构建产物的合法布局**，
只在「解到 `WEB_RELEASES` 子目录、拒绝绝对路径/`..`/非普通文件」的约束下放行；
外层发布包的隐藏路径禁令不变。web 的运行 env 由 systemd 提供（见 §4），blob 不含
`.env`，接收器也不得向 `WEB_ROOT` 写任何凭据。

## 3. deploy() 的改动点

按现有代码顺序，共 6 处（其余逻辑——持锁、哈希复核、备份、bridge pause/resume、
失败回滚、状态前移——全部保留）：

1. **重启判定区分两个服务**（blob 变化不再触发原生重启）：

   ```python
   restart = any(not p.startswith('public/') and not p.startswith('web/') for p in affected)
   web_changed = WEB_RUNTIME_MEMBER in changed
   ```

2. **原生重启块之后、`health()` 之前**插入 web 发布块：

   ```python
                web_previous = None
                web_target = None
                if web_changed:
                    if not web_service_installed():
                        raise RuntimeError('web runtime received but njuredcross-web.service is not installed')
                    release_id = manifest['commit'][:12] + '-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
                    web_previous = WEB_CURRENT.resolve() if WEB_CURRENT.is_symlink() else None
                    web_target = extract_web_runtime(ROOT / WEB_RUNTIME_MEMBER, release_id)
                    switch_web_release(web_target)
                    run('systemctl', 'restart', WEB_SERVICE)
                    web_health()
   ```

   `web_previous`/`web_target` 需在 try 之前初始化，供回滚路径使用。web 重启不经
   bridge（nginx 直连 3002）：已迁移路由会有秒级 502 窗口，原生路由不受影响；
   这是逐路由灰度的既定代价，回滚见 §6。

3. **回滚路径**（现有 `except` 内、原生文件恢复之后）追加：

   ```python
                    if web_changed:
                        if web_previous is not None:
                            switch_web_release(web_previous)
                            run('systemctl', 'restart', WEB_SERVICE)
                            web_health()
                        else:
                            # 首次 web 发布失败：nginx map 必为空，停服并摘除 current。
                            subprocess.run(('systemctl', 'stop', WEB_SERVICE), check=False, stdout=subprocess.DEVNULL)
                            WEB_CURRENT.unlink(missing_ok=True)
                        if web_target is not None:
                            shutil.rmtree(web_target, ignore_errors=True)
   ```

   仅当回滚到旧版本（`web_previous` 非空）时执行 `web_health()`——旧版本必须重新
   健康才算回滚成功；首次发布失败已停服摘除 current，不再健康检查。

4. **本地健康门槛**：`health()` 之后，仅当本次无 blob 且兄弟服务**已上线**
   （`web_service_installed()` 且 `WEB_CURRENT.is_symlink()`）才再跑 `web_health()`：

   ```python
                if not web_changed and web_service_installed() and WEB_CURRENT.is_symlink():
                    web_health()
   ```

   以 `current` 存在判定「已上线」，避免安装窗口（单元已装但首个 web 发布尚未
   拉起服务）里一次纯原生发布被未运行的兄弟服务拖垮。`web_changed` 时第 2 步已
   健康检查，不重复。

5. **回执**新增字段（`ci-quality-report.mjs` 的 receipt 渲染可后续跟进）：

   ```python
   'webRestarted': web_changed,
   'webHealth': True if web_changed else None,
   ```

   并在 `manifest.update({...})` 中记录 `'webRelease': str(web_target)`（仅 web_changed 时）。

6. **公网健康**：`public_health_once()` 在既有 `ENDPOINTS` 之后追加
   `WEB_PUBLIC_ENDPOINTS`（同样仅上报不阻塞）。原生 `ENDPOINTS` 九条**一条不改**；
   已迁移路由从原生清单移入 web 清单，与 nginx map 保持一致。

**blob 被移除（web 退役）时**：`removed` 逻辑只删 `ROOT/web/release/web-runtime.tar.gz`；
`current` 指向的已解压版本与服务不受影响。退役顺序由 Owner 手工执行：清空 nginx
map → reload → `systemctl disable --now njuredcross-web` → 清理 `web/releases`。

## 4. systemd 与 nginx 安装（Owner 手工，先于首个 web 发布）

```sh
# 1) 兄弟服务单元（仓库 ops/systemd/njuredcross-web.service）
scp ops/systemd/njuredcross-web.service root@<host>:/tmp/
ssh root@<host> 'install -m 0644 /tmp/njuredcross-web.service /etc/systemd/system/ && systemctl daemon-reload'
# 先不 enable/start：首个含 blob 的发布会创建 current 并拉起服务。
# 2) web 运行 env（如需密钥/变量）：/opt/njuredcross/web/.env，Owner 维护，永不入包。
# 3) nginx：备份现站点 → 安装新站点 + map 清单 + timing 更新 → nginx -t → reload
#    实测 live 路径（2026-12-12）：站点在 /etc/nginx/sites-available/njuredcross
#    （sites-enabled/njuredcross 为符号链接），timing 在 /etc/nginx/conf.d/njuredcross-timing.conf。
#    仓库 njuredcross-site.conf 已与线上合并版一致（保留 live 的 server_name/TLS/25M/180s/
#    proxy headers，仅新增 web upstream + map include + /_next/ location + location / 变量上游）。
#    若 live 站点与仓库骨架仍有差异，先 diff 并合并，不要整份覆盖丢 TLS/server_name。
scp ops/nginx/njuredcross-site.conf ops/nginx/njuredcross-migrated-paths.conf ops/nginx/njuredcross-timing.conf root@<host>:/tmp/
ssh root@<host> 'cp /etc/nginx/sites-available/njuredcross /opt/njuredcross-backups/nginx-site.before-web && \
  install -m 0644 /tmp/njuredcross-migrated-paths.conf /etc/nginx/njuredcross-migrated-paths.conf && \
  install -m 0644 /tmp/njuredcross-timing.conf /etc/nginx/conf.d/njuredcross-timing.conf && \
  install -m 0644 /tmp/njuredcross-site.conf /etc/nginx/sites-available/njuredcross && \
  nginx -t && systemctl reload nginx'
```

**传输通道注意**：生产 ECS 访问 `raw.githubusercontent.com` 会被 reset（curl 35），
不能靠服务器自取仓库文件。无 root SSH 时用**阿里云云助手**「发送文件 / 粘贴文档内容」
（单文件 ≤24KB；多文件可先 tar.gz 再 base64 粘贴，落地后 `base64 -d` + `tar -xzf`，
用 md5 校验完整性），「创建/执行命令」跑安装与验收脚本并读结构化输出。

骨架是惰性的：map 清单为空时全部流量仍走 `njuredcross_app`（3001 bridge→3000）；
`/_next/` location 只被 Next 页面引用，原生页面从不请求。HSTS、160M/1800s、
TLS、HTTP/2 与 timing 日志全部保留（timing 仅新增 `next-static` 路由类别）。
`proxy_pass http://$njuredcross_backend;` 不带 URI 部分，原始请求 URI 原样透传。

**逐路由切换**：编辑 `/etc/nginx/njuredcross-migrated-paths.conf`，一行一路由：

```nginx
~^/events(/|$) njuredcross_web;
```

`nginx -t && systemctl reload nginx` 即生效；回滚就是注释掉该行再 reload（秒级，
不需要应用发布）。随后同步三处清单：接收器 `WEB_ENDPOINTS`/`WEB_PUBLIC_ENDPOINTS`、
仓库 Actions variable `NEXT_MIGRATED_PATHS`（公网冒烟据此断言 Next 契约）。
**永远不迁移** `/api/*`、`/app/*`、`/styles/*`、`/assets/*`。

## 5. 上线顺序（生产切换前置，缺一不可）

1. 合入本分支（CI 全绿：原生门禁 + `web` job + Release safety 含 blob 核验）。
2. Owner 按 §1–§3 更新线上接收器；本地先跑
   `python3 -m unittest discover -s tests -p '*_test.py'` 验证参考副本。
3. Owner 按 §4 安装 systemd 单元与 nginx 骨架（map 为空，全站仍原生）。
4. 首个含 `web/` 的 main 发布：接收器解 blob、切 current、拉起 3002、本地健康。
   此时公网仍全原生（map 为空），`/_next/` 已可服务。
5. 试点路由写入 map → reload → 公网验收（页面、nonce CSP、`/_next/static` 资产、
   遥测链路）→ 设置 `NEXT_MIGRATED_PATHS` → 观察一个发布周期。
6. 逐路由扩大；每路由独立验收、独立回滚。全量切换后原生壳退役另行决策。

## 5.1 本次「用户端全量切换」（管理端保持原生）

Owner 已授权用户端 32 条 portal 路由一次全量切换；管理端 `/console/*`、`/admin`、
`/console/login` 不动。仓库已备齐：接收器参考副本 [receive-release.py](receive-release.py)
已实现 §1–§3 全部补丁并通过 `tests/release_test.py`（含 9 条 web 用例）；
[ops/nginx/njuredcross-portal-paths.conf](../ops/nginx/njuredcross-portal-paths.conf)
是填好的 32 行 portal 清单（30 exact + 2 regex，已机械校验不捕获任何 console/api 路由）。

**前置硬约束**：本机无服务器 root（部署密钥 forced-command 仅接收器，diag 只读，
admin 密钥仅旧服务器）。接收器补丁、systemd 单元、nginx 站点/map **只能 Owner 手工安装**。
线上接收器未补丁前对 web blob **fail-closed 拒收**，故**必须先装服务器侧，再合 main**，
否则首个含 blob 的 CI 发布会被拒、部署红。

顺序（缺一不可）：

1. 仓库侧门禁全绿（`check:web` + root `verify` + python 测试 + `test:release` blob 核验），
   推送 `feat/frontend-modernization`。
2. **Owner** 按 §1–§3 把线上接收器升级为补丁版（先 diff 线上副本与仓库参考副本）；
   本地 `python3 -m unittest discover -s tests -p '*_test.py'` 验证参考副本。
3. **Owner** 按 §4 安装 `njuredcross-web.service`（先不 enable/start）+ nginx 站点骨架
   + **空** `njuredcross-migrated-paths.conf`（全站仍原生）+ timing。`nginx -t && reload`。
4. 合并 `feat/frontend-modernization` → `main`（Owner 授权直推）。CI 全绿后 deploy 打包
   web blob → 补丁接收器解 blob、切 current、拉起 3002、`web_health()`（回环 30 条）。
   此时公网仍全原生（map 空），`/_next/` 已可服务。
5. **Owner** 把 `njuredcross-portal-paths.conf` 覆盖到 `/etc/nginx/njuredcross-migrated-paths.conf`
   → `nginx -t && systemctl reload nginx`。32 条 portal 一次切到 web；console 仍原生。
6. 公网验收（portal 页面 nonce CSP + `/_next/static` immutable + console 仍原生 + 遥测）后，
   设置仓库 Actions variable `NEXT_MIGRATED_PATHS`＝**29 条静态 portal**（30 静态减去
   `/materials/inbound`——它 SSR 307，`smoke-public.mjs` 用 `redirect:'manual'` 断言 200 会红；
   2 条动态无稳定 id 不入 smoke）。**必须在第 5 步公网已切之后才设**，否则 smoke 对仍原生
   的页面断言 Next 契约会红。观察一个发布周期。

回滚：整段 portal＝恢复空 map + reload（秒级回原生壳，3002 与 console 不受影响）；
单路由＝注释对应行 + reload；整个 web 版本＝§6 `switch_web_release(上一版本)`。

## 6. 回滚边界

- **单路由**：注释 map 行 + reload，秒级回原生壳；Next 服务与其余路由不受影响。
- **整个 web 版本**：`switch_web_release(上一版本目录)` + `systemctl restart njuredcross-web`；
  版本目录保留在 `/opt/njuredcross/web/releases/`，发布回执记录 `webRelease`。
- **原生**：既有回滚路径不变；web 与原生回滚互不牵连（bridge 只缓冲原生上游）。
- 数据/Schema 回滚仍按迁移备份处理；本补丁不涉及数据库。

## 7. 验证清单

- 本地：`python3 -m unittest discover -s tests -p '*_test.py'`（含新增 web blob 用例）、
  `npm run test:release -- /tmp/njuredcross-release.tar.gz`（web/ 存在时自动核验 blob）。
- CI：`web` job（tsc/lint/build/standalone 契约）被 Quality gate 强制；`Release safety`
  覆盖 blob 白名单、内部安全规则、资产逐字节一致。
- 生产：`ssh njuredcross-diag` 看 `release.json`（含 webRelease）与两个服务状态；
  `curl -sI http://127.0.0.1:3002/<已迁移路由>`；公网冒烟 `SMOKE_NEXT_PATHS` 断言
  nonce CSP 与 immutable 资产；nginx timing 日志出现 `next-static` 类别。

## 8. 全量切换清单（61 条，一条一路由，互不覆盖）

由 `public/app/main.js` 的 `defineRoutes([` 表逐条生成，**不是手写清单**。
`node /tmp/route-inventory.mjs` 口径下 61 条原生路由全部有 `page.tsx`；
两份注册表（`web/lib/navigation.ts`、`web/components/console/routes.ts`）现已覆盖
全部 61 条：`/workflow-events` 的样式表已落地并入册 `globals.css`，随之回加注册表。
已机械校验**任意一行都不会捕获另一条路由**（exact 行按字面比较，两条 regex 行按
`[^/]+$` 匹配全部 61 条具体路径），因此可以任意顺序、任意子集启用，
每行独立验收、独立注释回滚。

不要用 `~^/console(/|$)` 这类父级通配：它会一次性把尚未单独验收的兄弟路由全部
切走，违背逐路由灰度。两条 regex 只用于原生表里真实存在的动态段。

```nginx
/ njuredcross_web;
/workflow-events njuredcross_web;
/events njuredcross_web;
~^/events/[^/]+$ njuredcross_web;          # /events/:eventId
/materials njuredcross_web;
/materials/borrow njuredcross_web;
/materials/return njuredcross_web;
/materials/reimburse njuredcross_web;
/materials/rooms njuredcross_web;
/materials/inbound njuredcross_web;
/outreach njuredcross_web;
/morning njuredcross_web;
/morning/plaza njuredcross_web;
~^/morning/plaza/[^/]+$ njuredcross_web;   # /morning/plaza/:cardId
/morning/invite-feedback njuredcross_web;
/games/uno njuredcross_web;
/games/climate njuredcross_web;
/community njuredcross_web;
/reimbursements njuredcross_web;
/submit njuredcross_web;
/photos njuredcross_web;
/tasks njuredcross_web;
/showcase njuredcross_web;
/warmth njuredcross_web;
/status njuredcross_web;
/about njuredcross_web;
/login njuredcross_web;
/register njuredcross_web;
/verify-email njuredcross_web;
/reset-password njuredcross_web;
/me njuredcross_web;
/change-password njuredcross_web;
/console/login njuredcross_web;
/console njuredcross_web;
/admin njuredcross_web;
/console/admin njuredcross_web;
/console/feedback njuredcross_web;
/console/agent njuredcross_web;
/console/messages njuredcross_web;
/console/gallery njuredcross_web;
/console/overview njuredcross_web;
/console/materials njuredcross_web;
/console/materials/returns njuredcross_web;
/console/materials/rooms njuredcross_web;
/console/materials/intake njuredcross_web;
/console/materials/inbound njuredcross_web;
/console/reimbursements njuredcross_web;
/console/reimbursements/summary njuredcross_web;
/console/reimbursements/ledger njuredcross_web;
/console/workflow njuredcross_web;
/console/calendar njuredcross_web;
/console/events njuredcross_web;
/console/volunteers njuredcross_web;
/console/outreach njuredcross_web;
/console/showcase njuredcross_web;
/console/community njuredcross_web;
/console/community/morning njuredcross_web;
/console/community/birthday njuredcross_web;
/console/data njuredcross_web;
/console/audit njuredcross_web;
/console/settings njuredcross_web;
```

**纯转发路由**（`/admin`、`/console`、`/materials/inbound`、`/console/settings`）
是 `redirect()` 的服务端组件，自己不 paint、不读会话，目标页各自带门。
它们与目标页**没有切换顺序依赖**：任一侧先切，转发都落到当时 serving 的那一侧。

**`/console/login` 有前置冲突**：`tests/browser/admin-login.spec.mjs`、
`navigation.spec.mjs:6`、`route-styles.spec.mjs:57`、`scripts/smoke-public.mjs:24`
仍断言原生该路径的 DOM。切这一行之前必须先改写或排除这些原生断言，否则 CI 会红。

**建议的首批灰度**：`/about`、`/status`（只读、无写路径、无会话门），
观察一个发布周期后再扩到四个广场与会员中心，管理端最后。