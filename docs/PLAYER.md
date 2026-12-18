# 音乐坞 2.1 桌面版

Apple 芯片 Mac 可[直接下载安装包](https://github.com/HRuiCcc/RuiC-MusicDock/releases/tag/v2.1.0)，或按 [Rust 桌面版说明](../native/README.md) 构建。

## 使用

打开后会载入《潮汐来信》，这是一首附带同步短诗的原创器乐示例。点播放才会出声。搜索结果、歌单或曲库里点播放，就会换成选中的歌曲。底部封面可以回到播放页。

- 液态球里只显示专辑封面，边缘随球面流动。歌名、歌手和专辑显示在底部播放栏。播放时使用本地音频频谱驱动球体。播放页右侧自动滚动歌词。点击有时间标记的歌词可定位。没有时间标记的歌词可手动滚动。
- 「曲库 → 播放文件」支持多选，也可以直接拖入。可将音频和同名 LRC 一起选中。桌面版会尝试读取音频标签和内嵌歌词。临时打开的文件不会复制到曲库。
- 「搜索 → 音源」可以开关音源、查看返回情况。点击下载图标下载单首，勾选多首后可以批量下载。下载队列在右上角。原有数据库与设置继续使用，默认下载目录为 `~/Music/MusicDock`。
- 点击「扫码登录」选择网易云音乐、QQ 音乐、酷狗音乐或 5sing。平台窗口会尝试自动唤起官方扫码界面。酷我音乐需先自行阅读并确认平台协议，再选微信或 QQ。二维码过期可在平台界面刷新，或点工具栏「重新扫码」。官网改版时可在打开的官网内手动点登录。
- 各平台使用独立的本机浏览器会话。登录确认由平台在手机上完成。想移除本机会话，可在平台列表点「清除」。登录后可以在官网查看个人内容，在网易云、QQ 音乐、酷我公开歌单页点「导入当前歌单」，随后播放或下载所选歌曲。此操作只传递公开歌单编号。没有私有歌单、会员权限或收藏夹的自动同步。搜索、试听和下载仍使用原来的公开接口。音源不提供歌词或音频时会显示相应提示。
- 使用旧版启动脚本或 WebView2 入口时，可在系统浏览器打开平台官网、复制公开歌单链接。完整扫码窗口可在 Electron 桌面版和 [macOS Rust 桌面版](../native/README.md) 中使用。两版的登录状态互相独立。

## 从源码运行 Electron 版

需要 Python 3.11 以上、Node.js 22.12 以上和 npm。建议使用 Python 3.12 和 Node.js 24。先进入仓库根目录，创建并激活虚拟环境。

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]" "pyinstaller>=6.10,<7"
npm ci --prefix desktop
export MUSICDOCK_PYTHON="$PWD/.venv/bin/python"
npm start --prefix desktop
```

Windows PowerShell 中将创建环境的命令换成 `py -3.12 -m venv .venv`，用 `.venv\Scripts\Activate.ps1` 激活，设置 `$env:MUSICDOCK_PYTHON = (Resolve-Path .venv\Scripts\python.exe).Path`。使用相同的 pip 和 npm 命令。

## 测试和打包 Electron 版

```sh
python -m pytest -q
npm test --prefix desktop
npm run build --prefix desktop
```

构建脚本把本机的 Python 服务和 Web 资源随 Electron 一起打包，输出到 `dist/desktop/`。在目标系统上构建。macOS 使用本地临时签名，未做 Apple 公证。当前实测环境为 macOS Apple Silicon，Windows 和 Linux 发行包未验证。原来的打包脚本仍用于旧版入口。

桌面服务绑定本机回环地址，使用进程间随机凭据。平台网页运行在独立的沙箱视图里，无法调用播放器的本机接口。主窗口退出后，桌面服务随之关闭。
