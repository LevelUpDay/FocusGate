#!/bin/bash
# FocusGate.app (Intel + Apple Silicon) → downloads/FocusGate-mac.zip. Faqat macOS'da ishlaydi (CI: .github/workflows/mac.yml).
set -euo pipefail
cd "$(dirname "$0")"
V=$(sed -n 's/^const Version = "\([0-9.]*\)".*/\1/p' api.go)
OUT=$(mktemp -d); APP="$OUT/FocusGate.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$OUT/i.iconset"
export MACOSX_DEPLOYMENT_TARGET=11.0
for a in arm64 amd64; do CGO_ENABLED=1 GOOS=darwin GOARCH=$a go build -trimpath -ldflags="-s -w" -o "$OUT/$a" .; done
lipo -create -output "$APP/Contents/MacOS/FocusGate" "$OUT/arm64" "$OUT/amd64"
for s in 16 32 128 256; do
  sips -z $s $s assets/icon.png --out "$OUT/i.iconset/icon_${s}x$s.png" >/dev/null
  sips -z $((s*2)) $((s*2)) assets/icon.png --out "$OUT/i.iconset/icon_${s}x$s@2x.png" >/dev/null
done
iconutil -c icns -o "$APP/Contents/Resources/icon.icns" "$OUT/i.iconset"
cat > "$APP/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>io.github.levelupday.focusgate</string>
<key>CFBundleName</key><string>Timelatch</string>
<key>CFBundleDisplayName</key><string>Timelatch</string>
<key>CFBundleExecutable</key><string>FocusGate</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$V</string>
<key>CFBundleVersion</key><string>$V</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
P
codesign --force -s - "$APP"
codesign --verify --strict "$APP"
Z=../downloads/FocusGate-mac.zip; rm -f "$Z"
ditto -c -k --norsrc --keepParent "$APP" "$Z"
(cd ../downloads && shasum -a 256 FocusGate-mac.zip > FocusGate-mac.zip.sha256)
# DMG: ochiladi, belgini Applications papkasiga tortiladi
M="$OUT/dmg"; mkdir "$M"; ditto "$APP" "$M/Timelatch.app"; ln -s /Applications "$M/Applications"
for i in 1 2 3 4; do hdiutil create -volname Timelatch -srcfolder "$M" -format UDZO -ov ../downloads/FocusGate.dmg && break; sleep 5; done
ls ../downloads/FocusGate.dmg
echo "v$V"; ls -l "$Z"
