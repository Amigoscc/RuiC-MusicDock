#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
INSTALL_DIR="$DATA_HOME/musicdock"
DESKTOP_DIR="$DATA_HOME/applications"
ICON_DIR="$DATA_HOME/icons/hicolor/256x256/apps"

if [ ! -d "$HERE/MusicDock" ]; then
  echo "未找到 MusicDock 目录，请在解压后的安装包目录中运行本脚本。" >&2
  exit 1
fi
if [ ! -f "$HERE/musicdock.desktop" ] || [ ! -f "$HERE/musicdock.png" ]; then
  echo "安装包缺少 musicdock.desktop 或 musicdock.png。" >&2
  exit 1
fi

echo "安装 MusicDock 到 $INSTALL_DIR"
rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR" "$DESKTOP_DIR" "$ICON_DIR"
cp -R "$HERE/MusicDock/." "$INSTALL_DIR/"
chmod +x "$INSTALL_DIR/MusicDock" 2>/dev/null || true

install -m 644 "$HERE/musicdock.png" "$ICON_DIR/musicdock.png"
sed -e "s|@APP_DIR@|$INSTALL_DIR|g" -e "s|@ICON_PATH@|$ICON_DIR/musicdock.png|g" \
  "$HERE/musicdock.desktop" > "$DESKTOP_DIR/musicdock.desktop"
chmod 644 "$DESKTOP_DIR/musicdock.desktop"

update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
gtk-update-icon-cache "$DATA_HOME/icons/hicolor" >/dev/null 2>&1 || true

echo
echo "安装完成。"
echo "  应用菜单：音乐坞 MusicDock"
echo "  命令行启动：$INSTALL_DIR/MusicDock"
echo "  卸载：$HERE/uninstall.sh"
