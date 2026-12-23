# 南小红 UNO 校园牌桌

打开时，红格格会在理牌画面迎接你。首手牌、头像和牌堆就绪后即可操作，无需等待音乐加载。如果图片加载失败，点「重新加载」即可重试。右上角音符可开启背景音乐，加载中再点可取消，播放时点跳动的音量条可暂停。

这是与平台现有牌桌并行的独立试玩版。人机局在浏览器内运行。好友房使用本机进程中的临时房间，访客可用昵称入座。现有 `/games/uno` 入口、登录、线上战绩与部署配置保持原样。

![四人体验局，三个虚拟对手和带原画的七张手牌](docs/desktop.png)

## 开始试玩

在仓库根目录按[运行指南](../../docs/GETTING_STARTED.md)安装项目已有依赖，然后运行下列命令。

```sh
npm run preview:uno-campus
```

打开 [http://127.0.0.1:17771/](http://127.0.0.1:17771/)。端口占用时可运行 `npm run preview:uno-campus -- --port=17801`。按 Ctrl+C 关闭临时服务并清空房间。初次进入保留一手可出反转、加二和加四的练习牌。

- **操作**　点亮起的牌，或拖到明牌堆松开。拖回和 Esc 取消，长按看大图，手牌多时左右滑动。键盘按 1 至 9 选择前九张牌，D 摸牌，P 过牌，U 喊 UNO。
- **开局**　左上角菜单里选「随机新局」，可选 2 至 4 人、难度、胜利条件和房规。选「掷骰定先手」后，最高点先出，同为最高者加掷。跳过动画保留已确定的点数。
- **练习**　「特效练习」可复现反转、加四与质疑、变色转罚、双人残局等。质疑依据是打出加四之前的颜色。两套房规的叠罚与质疑失败代价有差异，按桌面提示操作。
- **声音**　右上角「牌桌设置」可切换中文、English 和原版中文。新中文与英文各有 72 个预制片段。「关键时刻」保留数字牌的纸牌声，「每张牌」会报颜色和点数。角色报牌无需麦克风。音乐、拟音和报牌可分别调节。
- **画面**　蓝绿桌布、画质和动效可调。手牌使用透视倾斜，牌堆支持 WebGL 2，提供省电与减少动态效果选项。点菜单中的红格格可查看动作和更换头像。

<p>
  <img src="docs/mobile.png" width="310" alt="手机竖屏松石绿牌桌">
  <img src="docs/audio.png" width="310" alt="角色报牌语言、音乐与音量设置">
</p>

## 同桌和语音

在菜单中创建好友房，在独立的浏览器窗口加入同一房间。临时席位凭证保存在当前标签页，邀请链接只含访问地址和房间码。同机可以用回环地址测试语音，加入时需要用户授权。可选常开或按住说话，按住 V 或触屏发言，支持单独调低某位玩家的音量。

默认仅监听本机。需要手机同网体验时，在可信局域网内从仓库根目录运行 `node packages/uno-campus/tools/launch.mjs --lan`，确认使用的网卡并在好友房扫码加入。该模式会在所选网卡开放临时服务，默认端口 17772。请勿把它转发到公网。

普通局域网 HTTP 可体验打牌、聊天和表情。手机连麦需要浏览器认可的安全上下文和用户授权，详见 [MDN 的麦克风说明](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。本机服务不提供外部 STUN 或 TURN 配置。模拟媒体测试只验证本机信令和传输，不能代表真机跨网质量。

## 单文件离线版

在仓库根目录用 Python 3.10 或更高版本运行下列命令。构建只用标准库，读取本包的前端资源和主仓库的原始 WebP。

```sh
python packages/uno-campus/tools/build.py
```

打开生成的 `packages/uno-campus/南小红UNO-双击试玩.html` 即可离线进行人机对局。文件中已内嵌牌图、声音和校园素材。好友房需要前述本机服务。单文件、不同浏览器和不同来源的声音偏好分别保存。

## 验证

以下命令从仓库根目录执行。第一条验证校园牌桌，第二条一并复测平台已有的 UNO 用例。模拟脚本的参数是每组对局数。

```sh
npm run test:uno-campus
node --test --test-timeout=120000 tests/uno*.test.mjs packages/uno-campus/tests/*.test.mjs
node packages/uno-campus/tools/simulate.mjs 80
```

额外的浏览器回归需要 Python Playwright 和本机 Chrome，先生成离线页面再运行。测试使用独立浏览器环境、合成数据和模拟媒体，输出写入当前工作目录的 `output`。可将 `UNO_QA_BROWSER` 设为 `msedge` 复测 Edge。

```sh
cd packages/uno-campus
python -B qa/verify.py . startup portable speak stream music
python -B qa/verify.py . mobile hands drag hover
python -B qa/verify.py . voices multi rejoin rally polling
python -B qa/verify.py .
```

最后一条运行全部 22 组。`startup` 会延迟脚本、首手牌和音乐，检查图片重试以及刷新后的首次点击。`portable` 会检查单文件版首次显示的手牌。`stream` 会延迟首条语音，检查旧动作不在下一手之后补报。`multi` 与 `rejoin` 覆盖四席语音和断线恢复。手工验收还需测试不同手机的实际帧率、发热、触控边缘、收音及通话延迟。

## 源码与资源

- 入口为 [server.mjs](server.mjs) 和 [public/index.html](public/index.html)。本包在开发目录内提供独立运行环境，使用仓库现有的 `qrcode`、HTTP 响应和观测模块。访客服务不会加载 `.env`，也不写平台账号战绩。合入线上路由前需另行核对登录、统计、房间兼容性、语音权限和正式素材授权。
- 人机局、好友房和离线打包均通过 [共享入口](../shared/src/uno.js) 复用[平台 UNO 引擎](../../public/app/games/uno/engine.js)、电脑决策与排序。原有牌局维持质疑失败抽六张，选择叠罚房规才启用整叠再加两张。加四质疑检查出牌瞬间的手牌，避免忘喊 UNO 罚摸到的同色牌干扰结果。
- 联机版通过[平台请求模块](../../public/app/core/api.js)处理入座、动作与轮询，6.6 秒内未完成的请求会超时。诊断信息只发往同源的本机服务，沿用[平台采样和脱敏规则](../../docs/TELEMETRY.md)。需要在本机检查时，为预览进程设置环境变量 `PLATFORM_TELEMETRY=true`。离线包不载入该网络模块。
- [社团原始牌图](../../public/assets/uno/)按[逐文件摘要](docs/original-art.sha256)核对。54 张牌面、1 张牌背及 4 张原头像均由原目录提供。北大楼、红格格动作和头像使用社团工程导出的素材。名称、商标、徽标与插画的使用范围参见[仓库许可说明](../../docs/LICENSING.md)。
- [音乐与声音署名](public/assets/uno/audio-credits.txt)也可从游戏内「牌桌设置 → 美术与音乐」查看。新中英文报牌来自离线合成的预设音色，保留原版中文。包内无模型权重、真人麦克风录音或在线合成服务。
- [拟音来源](docs/foley.json)、[乐器采样](docs/instruments.json)和[第三方许可](docs/licenses/)对应拟音与伴奏。可选的声音制作脚本位于 `tools`，运行游戏不需要这些制作工具。
