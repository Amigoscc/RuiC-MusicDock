#!/usr/bin/env bash
set -euo pipefail

# Build the MusicDock 2.1 native desktop app for Linux (Rust + system WebKitGTK).
# Run on the target Linux machine. No Node.js or Python needed.
#
# Outputs:
#   dist/native/MusicDock/MusicDock
#   dist/MusicDock-<version>-Linux-<arch>.tar.gz
#   dist/MusicDock-<version>-Linux-<arch>.deb (when dpkg-deb is available)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v cargo >/dev/null 2>&1; then
  echo "需要 Rust 工具链（cargo），请先安装：https://rustup.rs" >&2
  exit 1
fi
if ! command -v cc >/dev/null 2>&1 || ! command -v pkg-config >/dev/null 2>&1 \
   || ! pkg-config --exists libcurl || ! pkg-config --exists gtk+-3.0 \
   || { ! pkg-config --exists webkit2gtk-4.1 && ! pkg-config --exists webkit2gtk-4.0; }; then
  echo "缺少 C 编译器 / libcurl / GTK3 / WebKitGTK 开发包。Debian/Ubuntu 请先运行：" >&2
  echo "  sudo apt-get install -y build-essential pkg-config libcurl4-openssl-dev libgtk-3-dev libwebkit2gtk-4.1-dev" >&2
  exit 1
fi

VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' "$ROOT/native/Cargo.toml" | head -n 1)"
case "$(uname -m)" in
  x86_64|amd64) ARCH="x64" ;;
  aarch64|arm64) ARCH="arm64" ;;
  *) ARCH="$(uname -m)" ;;
esac

echo "==> 编译 Rust 原生应用"
cargo build --manifest-path native/Cargo.toml --release --locked

echo "==> 整理应用目录"
DIST="$ROOT/dist/native/MusicDock"
rm -rf "$DIST"
mkdir -p "$DIST"
cp "$ROOT/native/target/release/musicdock" "$DIST/MusicDock"
chmod +x "$DIST/MusicDock"
cp -R "$ROOT/web" "$DIST/web"
cp "$ROOT/LICENSE" "$DIST/LICENSE"
cp "$ROOT/packaging/musicdock.png" "$DIST/musicdock.png"
cp "$ROOT/packaging/musicdock.ico" "$DIST/musicdock.ico"
du -sh "$DIST"

echo "==> 创建 Linux 压缩包"
STAGE_ROOT="$ROOT/build/linux-package"
FOLDER="MusicDock-${VERSION}-Linux-${ARCH}"
STAGE="$STAGE_ROOT/$FOLDER"
rm -rf "$STAGE_ROOT"
mkdir -p "$STAGE"
cp -R "$DIST" "$STAGE/MusicDock"
cp "$ROOT/packaging/linux/install.sh" "$ROOT/packaging/linux/uninstall.sh" "$ROOT/packaging/linux/musicdock.desktop" "$STAGE/"
cp "$ROOT/packaging/musicdock.png" "$STAGE/musicdock.png"
chmod 755 "$STAGE/install.sh" "$STAGE/uninstall.sh"
TARBALL="$ROOT/dist/MusicDock-${VERSION}-Linux-${ARCH}.tar.gz"
rm -f "$TARBALL"
tar -czf "$TARBALL" -C "$STAGE_ROOT" "$FOLDER"

if command -v dpkg-deb >/dev/null 2>&1; then
  echo "==> 生成 .deb 安装包"
  case "$ARCH" in
    x64) DEB_ARCH="amd64" ;;
    arm64) DEB_ARCH="arm64" ;;
    arm) DEB_ARCH="armhf" ;;
    *) DEB_ARCH="$ARCH" ;;
  esac
  DEB_ROOT="$ROOT/build/deb/musicdock_${VERSION}_${DEB_ARCH}"
  rm -rf "$ROOT/build/deb"
  mkdir -p "$DEB_ROOT/DEBIAN" \
    "$DEB_ROOT/usr/lib/musicdock" \
    "$DEB_ROOT/usr/share/applications" \
    "$DEB_ROOT/usr/share/icons/hicolor/256x256/apps"
  cp -R "$DIST/." "$DEB_ROOT/usr/lib/musicdock/"
  chmod +x "$DEB_ROOT/usr/lib/musicdock/MusicDock"
  cp "$ROOT/packaging/musicdock.png" "$DEB_ROOT/usr/share/icons/hicolor/256x256/apps/musicdock.png"
  sed -e "s|@APP_DIR@|/usr/lib/musicdock|g" \
    -e "s|@ICON_PATH@|/usr/share/icons/hicolor/256x256/apps/musicdock.png|g" \
    "$ROOT/packaging/linux/musicdock.desktop" > "$DEB_ROOT/usr/share/applications/musicdock.desktop"
  cat > "$DEB_ROOT/DEBIAN/control" <<EOF
Package: musicdock
Version: $VERSION
Section: sound
Priority: optional
Architecture: $DEB_ARCH
Maintainer: HRuiCcc <HRuiCcc@users.noreply.github.com>
Depends: libgtk-3-0 | libgtk-3-0t64, libwebkit2gtk-4.1-0, libcurl4 | libcurl4t64, xdg-utils
Recommends: libnotify4
Description: MusicDock - local-first multi-source music player
 音乐坞 2.1 桌面版（Rust + 系统 WebKitGTK）：多音源聚合搜索、无损优先下载、本地曲库与播放器。
EOF
  dpkg-deb --build --root-owner-group "$DEB_ROOT" "$ROOT/dist/MusicDock-${VERSION}-Linux-${ARCH}.deb"
fi

echo
echo "构建完成："
ls -lh "$ROOT/dist" | grep -E "MusicDock-.*-(Windows|Linux|macOS)" || true
