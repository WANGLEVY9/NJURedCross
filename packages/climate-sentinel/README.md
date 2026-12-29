# 气候哨兵

5 至 13 名玩家和一名协调员可以围桌使用同一台设备发牌、主持和投屏，也可以在网站上各自加入好友房。同屏模式可离线使用。离开页面会暂停雨声和动画，返回时保留原来的静音选择。生成的 HTML 包含天文台雨景、原版卡图、字体和三维模型，能在断网环境中单独打开。

![雨景大厅，开始游戏与 3D 牌桌并列](docs/lobby.jpg)

## 制作离线试玩文件

使用 Node.js 22.13 或更高版本。在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts --include=optional
npm ci --ignore-scripts --include=optional --prefix packages/climate-sentinel
npm run build --prefix packages/climate-sentinel
```

双击 `test-results/climate/气候哨兵-双击试玩.html`。这一个文件就能带去现场。首次使用时先检查投影范围，发牌前停止共享。

- **开始游戏** 可以选人数、剧本和发牌种子。发牌后，桌面端同时显示协调员私桌与主持流程，小屏幕点“3D 私桌”进入，点“返回流程”继续。点座位可以查看角色，也能切到卡牌列表。选目标或提名时，点选只填写草稿，确认操作由协调员完成。
- **3D 牌桌** 可在开局前查看七幕公开示例。点“3D 看桌”拖动旋转，用滚轮、双指或加减键缩放。返回大厅会保留已填的开局设置。点“私桌试玩”需要先收回设备，可以按示例人数新开“断电之夜”，也可带着该人数自选剧本和种子。示例本身不发牌。

如要跳过大厅直接打开公开示例，可另运行 `npm run build:example --prefix packages/climate-sentinel`。生成的 `test-results/climate/气候哨兵-牌桌审核.html` 与常规版共用同一套对局和牌桌代码。

![八人公开示例，天文台观测桌和雷电黄色预警](docs/table.jpg)

## 网页好友房

1. 在同一网站打开 `/games/climate` 并选择“好友联机”。协调员不占玩家席位，选择人数与剧本后创建房间。玩家通过邀请链接或六位房间码加入。全员在线时由协调员发牌。
2. 玩家在自己的页面领取身份牌，实习生只看到假面。失焦会收起身份与口令。房间讨论公开，夜间能力目标和查验结果请用“私密口令”在本人与协调员之间沟通。协调员核对座号后在主持页执行，记录留在私屏。
3. 玩家可以自行提名，协调员也可以代为登记。协调员开启表决后，在场玩家用自己的设备封票一次。结算前只显示封票人数。缺票结算需确认，若确认期间又有人交票，需要重新核对。
4. 掉线恢复后会自动重连。刷新后在原标签页选择“重连房间”，完成确认后再查看身份或收回主持页。网页只保存临时座位凭证，关闭标签页可能失去座位。大厅离线玩家的座位保留 45 秒。对局中保留座位，协调员的权限不会转交给玩家。
5. 终局后协调员可在全员在线时重新发牌。房间保存在服务进程内，主动结束、重启或全员离开两小时后清空。同一房间的请求需送到同一个进程。

![合成牌局中玩家看到的封票页面](docs/online.png)

本机可在仓库根目录运行 `node scripts/preview-game-rooms.mjs`，打开 `http://127.0.0.1:3000/games/climate`。预览仅监听回环地址，不需要业务配置。异地玩家要进入同一台已部署游戏服务的网站。单文件试玩保留原有同屏主持和三维牌桌。

## 传递设备和投屏

1. 每位玩家只在自己的座号下翻牌。盖牌后再传给下一位。切出或失焦后，当前身份会收起。全部看完后交还协调员。
2. 展示对局时先点“遮屏”，再接通投影并点“确认公开展示”。公开桌显示座号、阶段、天气、社区韧性和已公开的结果。私人目标、身份、夜间行动与日志留在主持端。
3. 结束展示时再次遮屏，断开系统共享，再确认返回主持页。两种桌面在同一设备上交替显示。浏览器不能替用户关闭系统投影。终局揭晓身份需要另行确认，遮屏后授权失效。
4. 默认不保存进度。仅在可信设备上开启本标签页恢复。保存内容含有身份和日志，刷新后须手动恢复。交还设备前关闭恢复并清除记录。

## 源码与验证

规则和主持流程位于 `public/app/games/climate`，网页端和离线版共用原生规则。离线入口 `preview/main.js` 将公开数据、私桌和示例接入主持流程。构建器 `scripts/build-climate.mjs` 会嵌入 `public/assets/climate/preview/observatory.glb`，无需安装 Blender。网站部署和登录配置保持原样，三维入口用于本地试玩。

使用 Three.js 0.180.0 和 esbuild 0.25.12，构建依赖及锁文件仅供本目录使用。HTML 内含 Three.js 许可，标题字体随附 [SIL 开放字体许可证](../../public/assets/climate/title-OFL.txt)。有意重新建模时才运行以下命令，它会覆盖 GLB 并在 `test-results/climate/model` 生成 Blender 工程与渲染图。

```sh
blender -b --factory-startup -noaudio --python-exit-code 1 --python scripts/climate-table-model.py
```

从仓库根目录运行 `npm test --prefix packages/climate-sentinel` 检查规则、隐私边界和模型。以下浏览器检查在构建常规版之后运行，均使用合成局。默认使用本机 Edge，可设置 `CLIMATE_CHANNEL` 指定已安装的 Playwright Chromium 通道。真实标签切换脚本另读 `CLIMATE_BROWSER` 指定的浏览器可执行文件。

| 命令 | 检查内容 |
| --- | --- |
| `npm run test:table --prefix packages/climate-sentinel` | 大厅、示例、实际对局、慢加载取消、正反切幕 |
| `node --test tests/climate-room.test.mjs` | 远程角色分发、口令隔离、并发表决、重连、过期和日志脱敏 |
| `node tests/climate-online.mjs 5`、`node tests/climate-online.mjs 13 touch` | 独立浏览器会话从建房到重开。人数参数支持 5 至 13，`touch` 启用协调员触屏模拟 |
| `node tests/climate-lifecycle.mjs` | 大厅环境音、切后台、开关弹窗、牌桌连续性与遮屏 |
| `node tests/climate-offline.mjs` | 逐人看牌、假面、盖牌、保存和清除 |
| `node tests/climate-offline-replay.mjs` | 5 人与 13 人局连续推进、刷新恢复与胜负对照 |
| `node tests/climate-frames.mjs`、`node tests/climate-tabs.mjs` | 遮屏逐帧对照、切出与切回 |
| `node tests/climate-table-ui.mjs`、`node tests/climate-seats.mjs` | 三种机位下的座号、目标选择、触屏和横竖屏布局 |

测试截图、会话和大体积构建结果只用于本机验收。手机视口和手势模拟不能代替真实手机、投影、读屏器和独立协调员的现场复核。
