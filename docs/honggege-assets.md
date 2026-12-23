# 红格格片头与三维模型

[下载片头与模型（publish.zip，772.3 MiB）](https://github.com/mazhiyuan386-ai/NJURedCross/releases/download/honggege-20261221/publish.zip) · [查看发布页](https://github.com/mazhiyuan386-ai/NJURedCross/releases/tag/honggege-20261221)

解压后进入 `publish/` 目录，打开 `njurc-intro.mp4` 即可播放南京大学红十字会片头光影精修版。成片长 18 秒，1920 × 1080，30 帧/秒，含配乐和音效。

![片头画面中，红格格在北大楼前眯眼微笑，手持工作手册和爱心棒](assets/honggege-intro.webp)

## 选择 Blender 工程

三份工程都已嵌入贴图，可以独立打开。用 Blender 4.5 LTS 打开所需文件，按小键盘 0 切换相机视角，按 F12 渲染当前帧。

| 文件 | 解压后大小 | 用途 |
| --- | --- | --- |
| `honggege-poses.blend` | 291.5 MiB | 微绒羽版，适合制作静态插图。第 1 至 14 帧分别切换姿势和道具，第 2 帧可查看空手站姿。 |
| `honggege-motion.blend` | 166.1 MiB | 独立角色，适合合成到其他背景。第 0 至 369 帧为连续动作，已设置透明背景。 |
| `honggege-campus.blend` | 263.0 MiB | 北大楼场景，适合调整灯光、角色表演和运镜。三维镜头覆盖第 0 至 403 帧，爱心轨迹、片尾会徽和会名在后期合成。 |

两个动画工程均为 30 帧/秒。跳到第 94 帧查看入场，第 194 帧查看笑眼，第 251 帧和第 294 帧查看两次挥棒。

![微绒羽版的前六个姿势依次为持手册和爱心棒、空手站立、挥翼举旗、举对勾牌、抱爱心、端杯碟](assets/honggege-poses.webp)

如需快速查看侧面和尾羽，可播放 `honggege-turn.mp4`。这段 4 秒的无声演示展示了角色从正面转到背面的过程。

## 文件校验与资源说明

素材包由贡献者的 Fork 托管，网站不会自动加载。`publish.zip` 的 SHA-256 为 `293534b27eb709f90eb25dcf9c09e15ab12ee7c744d85f828f2ed02b082acb72`。解压后可用 `SHA256SUMS.txt` 或[仓库内的校验清单](assets/honggege-sha256.txt)核对两个视频和三份模型。

配乐使用 [VSCO 2 Community Edition 音色](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e)（CC0 1.0）。音色来自 Versilian Studios、Sam Gossner 和 Simon Dalzell，采样剪辑由 Elan Hickler / Soundemote 完成。

学校与红十字会名称、会徽等标识的使用遵循[许可与资源说明](LICENSING.md)。对外使用前请核实相应授权。
