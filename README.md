# 动物光标 · Animal Cursor

**1.9.4**　左键点击菜单栏或托盘的猫脸，打开实时预览面板。右键仍可打开菜单。

![设置面板](docs/panel.png)

### 更换鼠标样式

在「鼠标样式」里直接选激光红点、猫爪、毛线球或逗猫羽毛，也可以进入「更多样式」按页挑选 24 个新图案。点选后先看面板上的效果，关闭面板即可在桌面使用。选「系统默认」、暂停或正常退出都能恢复原箭头。打开 [CursorGallery.html](CursorGallery.html) 可以离线试用。

![24 款新增光标](docs/themes.png)

选「自定义」可导入单帧 PNG。文件最大 8 MiB，宽高均不超过 4096 像素，建议用透明背景。将大小调至 16 至 64，点击或拖动定位圆点来设置点击位置。点击「使用」后，图片和点击位置仅保存在本机，游乐场不会复制个人图片。可再次编辑、更换图片或切回系统指针。

![编辑图片与点击位置](docs/custom.png)

桌面程序只替换普通箭头，保留文本、链接、缩放和应用自己绘制的光标。Windows 使用 SetSystemCursor，Mac 通过系统窗口服务的非公开接口注册临时图案，受系统版本影响，接口不可用时保留原箭头。Mac 的辅助进程在主程序结束或设置暂停后恢复本次替换前的图案。打开设置期间暂时显示系统指针。

本版已包含适配的第三方光标图案和各自的版权信息。详见[素材来源和许可](cursors/THIRD-PARTY-NOTICES.txt)，也可以在「更多样式」中点「来源」。

会追光标的桌面小狗和小猫。冲刺时突然停下，前爪撑地，屁股顺着惯性甩向一侧。高速拐弯时，后脚会滑出弯外，再蹬地追上来。

[下载 Windows x64](https://github.com/0xmatrix-io/animal-cursor/releases/latest/download/AnimalCursor-Windows-x64.exe) · [下载 macOS 14+ Apple 芯片版](https://github.com/0xmatrix-io/animal-cursor/releases/latest/download/AnimalCursor-macOS-arm64.dmg) · [所有版本](https://github.com/0xmatrix-io/animal-cursor/releases)

![两只黑猫碰鼻、击掌、追逐换位、翻滚和对话](docs/two-cats.gif)

**双猫同行**　选择「圆润幼猫」或「轻巧小猫」，在「双猫同行」中选第二只猫的毛色。想养两只黑猫，就把毛色和双猫同行都设成「黑猫」。也可以一黑一橘，或者两只橘猫。

两只猫会错开脚步追光标。停下鼠标约 2 秒，它们会凑近碰鼻。接下来会随机击掌、追逐换位、轮流翻滚，或一唱一和地打招呼。清醒时，两次互动之间会歇上约 4 到 7 秒。移动鼠标就会继续追，点击时由第一只猫去拍。选「关闭」可恢复单猫。切换到狗狗时，第二只猫会暂时离开。

![金毛叼球和甩水](docs/golden.gif)

**金毛**　在菜单中选择「伙伴 → 金毛」，可选蜜金和浅金。跑起来长尾巴会跟着摆，停下来偶尔能看到它叼网球。

![垂耳小狗的黑棕和奶油两种毛色](docs/puppies.gif)

**垂耳小狗**　在菜单中选择「伙伴 → 垂耳小狗」，然后选择「黑棕」或「奶油」。小狗会摇尾巴，跑起来耳朵会弹，点「汪一声」可以试听。升级会保留原来的伙伴和其他偏好。

## 开始使用

- **Windows**　把单文件 EXE 保存到可写的本地文件夹后运行。右键点击通知区域的猫咪图标可调整设置或退出。
- **macOS**　打开 DMG，把动物光标拖入“应用程序”，从那里启动。点击菜单栏的猫脸即可设置。请勿直接从磁盘映像运行。
- **网页**　下载项目后打开 Playground.html，可离线试用和逐帧查看动作。试试拖动毛线球、双击示例文件，或用加减键调整音量。

桌面版默认使用系统指针，桌面伙伴不会挡住点击。选择「圆润幼猫」或「轻巧小猫」可以切回黑猫和橘猫。显示大小和停下距离也能调整。静音时不播放。偏好设置保存在本机。

## 自动更新

1.7.0 是首个内置自动更新的版本。旧版需要手动更换一次。桌面版默认在启动约 8 秒后检查更新，此后每 6 小时检查一次。检测到新版本后自动下载、校验、替换并重启动物光标。可在菜单中关闭自动更新或手动检查。

更新从本仓库的 GitHub Releases 下载。客户端使用内置公钥验证更新清单的 Ed25519 签名，仅安装更高版本，并校验包大小和 SHA-256。请在可写位置运行，若自动安装失败，可从上方链接下载新版。Windows EXE 未做 Authenticode 签名，Mac 使用本地临时签名，未经 Apple 公证。系统可能提示无法确认开发者身份。

## 试试这些动作

![轻巧黑猫和圆润橘猫正面竖尾、摆尾和抬爪](docs/front-sweep.gif)

让小猫从上方朝光标走来。正面站立或走路时，小猫会把尾巴竖到额头附近，尾尖微微回弯。换边时，尾巴从脑后扫过，跑起来会稍微收低。左右摆动一轮约 2.6 秒，脚步快慢不会改变摆尾速度。

![追逐与急刹甩尾](docs/stop.gif)

- 慢慢移动鼠标，小狗或小猫会走过来。快速划一个 L，看它甩尾过弯。滑行时再次移动鼠标，它会继续追。
- 鼠标静止 3 秒后，小伙伴会坐下。约第 5 秒开始，狗狗会随机甩水、挠耳朵、玩网球、挖土或打哈欠。小猫会舔爪、挠耳朵、追蝴蝶、踩奶或打哈欠。每次随机玩 1 至 5 个动作，期间不会重复，动作之间会歇一会儿。玩累了，它会趴下睡 12 至 20 秒，醒来再玩。移动鼠标、点击或滚动都能打断待机，下次接着从还没做过的动作里选。
- 快速左右或上下来回晃两下，小伙伴会坐下来，眼睛变成旋涡，头顶冒出星星。轻轻晃动时，狗狗会追尾巴，小猫会撒娇。
- 按左键、右键或中键，近处会直接扑，远处会先跑近再扑。小伙伴用相应的爪子拍向点击位置，落在点击点附近。上滚时狗狗坐立，下滚时低头嗅地。按住鼠标拖动时，狗狗会趴低前腿、抬高屁股邀玩。

![高速过弯](docs/turn.gif)

## 重新构建

网页和桌面版共用 web/cat.js 圆润幼猫和 web/slim.js 轻巧小猫。猫咪的正面姿势、五官和摆尾在 web/front.js 中定义。桌面版用 12 张附加图集分别记录正面步帧和摆尾位置。猫咪的奔跑、急刹、侧滑及尾巴轨迹在 web/gallop.js 中定义，待机动作和猫爪在 web/idle.js 中定义。金毛和垂耳小狗使用 web/puppy-motion.js 中的犬类骨架、步态和互动动作，由 web/puppy.js 绘制。四个伙伴共用帧时长、朝向和光标点击坐标。使用 Node.js 22 和本机 Chrome。只编译网页运行 node build.cjs 即可。源码包不包含生成的 PNG 图集，构建桌面程序前先执行以下命令。

```sh
npm ci
node build.cjs
node cursors/build.cjs
node build.cjs
node qa.cjs
node companioncheck.cjs
node idlecheck.cjs
node pawcheck.cjs
node front-tail-check.cjs
node puppy-check.cjs
node chasecheck.cjs
node shakecheck.cjs
node tapcheck.cjs
node export.cjs
```

在 Mac 上运行 mac/build.sh --check 输出 mac/build/动物光标.app。需 Xcode、Swift 6 和 macOS 14 或更高版本。使用 swift test --package-path mac 验证动作逻辑。应用图标已随附，如需更新，先在 Mac 上运行 node icon.cjs。

安装 Go 1.23 或更高版本后，运行 windows/build.sh 交叉编译 Windows x64 单文件版本到 windows/build/动物光标.exe。脚本同时执行测试、Windows 静态检查和资源校验。

维护者可参阅[自动更新发布流程](docs/updates.md)。

## 参考与音效

[原始交互视频](https://x.com/bitan_builds/status/2136065279038029899/video/1) 提供玩法参考。[AnimalCursor](https://github.com/Lergo55/meow-cursor) 提供距离步态与双向滚动的交互思路。伙伴角色和动画独立制作，未打包原帖视频或 meow-cursor 的素材。

两声猫叫取自 Luke100000 的 [Kitten meows](https://freesound.org/people/Luke100000/sounds/476918/)，按 CC0 1.0 公开。小狗短吠由 Sound 生成。音效来源和处理方法详见 [sound/SOURCE.md](sound/SOURCE.md)。
