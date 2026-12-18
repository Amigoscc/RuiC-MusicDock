#!/bin/bash
# 在目标 Mac 上打包当前架构的 DMG 和 ZIP。
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
out=../dist/rust
app="$out/MusicDock.app"
version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")
arch=$(lipo -archs "$app/Contents/MacOS/MusicDock")
base="MusicDock-$version-macOS-$arch"
stage=$(mktemp -d "$out/.release.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/image"
ditto --norsrc "$app" "$stage/image/MusicDock.app"
ln -s /Applications "$stage/image/Applications"
hdiutil create -fs HFS+ -volname "MusicDock $version" -srcfolder "$stage/image" -format UDZO "$stage/$base.dmg"
hdiutil verify "$stage/$base.dmg"
ditto -c -k --norsrc --keepParent "$app" "$stage/$base.zip"
unzip -tq "$stage/$base.zip"
(cd "$stage" && shasum -a 256 "$base.dmg" "$base.zip" > SHA256SUMS.txt)
mv "$stage/$base.dmg" "$stage/$base.zip" "$stage/SHA256SUMS.txt" "$out/"
cat "$out/SHA256SUMS.txt"
