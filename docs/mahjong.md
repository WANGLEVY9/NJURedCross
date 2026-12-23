# 南小红麻将

从内建广场进入，或直接访问 `/games/mahjong`。开桌时选择推倒胡或血战到底。单机练习由电脑补齐三席，联机时房主选定玩法，另外三名玩家凭四位房间码入座。

## 交互与画面

点击或轻触手牌即可打出。使用键盘时，进入手牌区后用方向键选牌，按 Enter 或空格确认。单机查看出牌记录期间电脑暂停，联机牌局继续。

吃牌按顺序落下，碰牌从两侧收拢，杠牌四张同步轻落。飞牌和印字都不接收指针事件。开启系统的“减少动态效果”可直接显示结果。音效可以在大厅或牌局中关闭。

以下截图来自本机的合成牌局。

| 桌面碰牌 | 手机对局 |
| --- | --- |
| ![碰牌后，三张牌在玩家座位旁合拢](assets/mahjong-peng.webp) | ![竖屏牌桌和底部手牌](assets/mahjong-mobile.webp) |

## 本地复现

在仓库根目录安装项目已有的开发依赖，使用 Node.js 24 和本机 Chrome。第一个终端执行以下命令。

```sh
node scripts/preview-site.mjs
```

默认地址为 <http://127.0.0.1:3000/games/mahjong>。在另一个终端运行测试。以下命令适用于 PowerShell。

```powershell
node --test "tests/mahjong*.test.mjs"
$env:MJ_BASE = 'http://127.0.0.1:3000'
node tests/mahjong-e2e.mjs
```

如已设置 `PORT`，请把 `MJ_BASE` 的端口改为预览服务实际端口。可通过 `MJ_CHROME` 指定 Chromium 可执行文件。浏览器测试仅在独立页面内固定发牌顺序，检查吃碰杠、减少动态效果、两种玩法与四席离桌回桌。测试截图默认写入 `test-results/mahjong/`。

## 房间与数据

- 联机服务在 `lib/games/mahjong-room.js`。服务端校验座位凭证、行动顺序和版本，按座位投影手牌。客户端使用同源事件流同步状态，断线时通过轮询补齐。
- 房间只保存在单个服务进程的内存中。重启会清空房间，多实例之间不共享牌局。同标签页使用会话存储恢复座位，关闭标签页前请留意这一限制。
- 房间读写和声音资源复用网站的请求模块。事件流记录首次连接结果。统一观测入口会对路径脱敏，不上报房间码、查询参数、昵称和消息正文。
- 演示数据、牌局和积分不写入学校业务库。素材随游戏本地加载。字体许可见[书法字](../public/assets/mahjong/brush-OFL.txt)和[标题字](../public/assets/mahjong/display-OFL.txt)，声音来源见[音效说明](../public/assets/mahjong/sound-credits.txt)。
