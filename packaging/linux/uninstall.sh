#!/usr/bin/env bash
set -euo pipefail

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
INSTALL_DIR="$DATA_HOME/musicdock"

rm -rf "$INSTALL_DIR"
rm -f "$DATA_HOME/applications/musicdock.desktop"
rm -f "$DATA_HOME/icons/hicolor/256x256/apps/musicdock.png"
update-desktop-database "$DATA_HOME/applications" >/dev/null 2>&1 || true
gtk-update-icon-cache "$DATA_HOME/icons/hicolor" >/dev/null 2>&1 || true

echo "已卸载 MusicDock。"
echo "曲库数据库（~/.musicdock）和下载的歌曲保持不变。"
