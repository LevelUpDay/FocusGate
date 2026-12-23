#!/bin/bash
# downloads/focusgate-linux-amd64 → downloads/FocusGate-linux.deb (ikki marta bosib o'rnatiladi).
# Paket faqat menyu yozuvi va dasturni qo'yadi; birinchi ochilganda dastur o'zini foydalanuvchi papkasiga ko'chiradi va o'zi yangilanib turadi.
set -euo pipefail
cd "$(dirname "$0")"
V=$(sed -n 's/^const Version = "\([0-9.]*\)".*/\1/p' api.go)
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
chmod 755 "$D"
install -Dm755 ../downloads/focusgate-linux-amd64 "$D/opt/focusgate/focusgate"
install -Dm644 assets/focusgate.png "$D/usr/share/icons/hicolor/256x256/apps/focusgate.png"
mkdir -p "$D/usr/share/applications" "$D/DEBIAN"
cat > "$D/usr/share/applications/focusgate.desktop" <<X
[Desktop Entry]
Type=Application
Name=Timelatch
Comment=App and site blocker
Exec=/opt/focusgate/focusgate --app
Icon=focusgate
Terminal=false
Categories=Utility;
StartupWMClass=focusgate
X
cat > "$D/DEBIAN/control" <<X
Package: focusgate
Version: $V
Architecture: amd64
Maintainer: Timelatch <noreply@levelupday.github.io>
Section: utils
Priority: optional
Homepage: https://levelupday.github.io/FocusGate/
Depends: libc6, libgtk-3-0t64 | libgtk-3-0, libwebkit2gtk-4.1-0 | libwebkit2gtk-4.0-37
Description: Blocks distracting apps and sites, tracks screen time
X
printf '#!/bin/sh\nset -e\ncommand -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q || true\n' > "$D/DEBIAN/postinst"
chmod 755 "$D/DEBIAN/postinst"
find "$D/opt" "$D/usr" -type d -exec chmod 755 {} +
dpkg-deb --root-owner-group -Zxz --build "$D" ../downloads/FocusGate-linux.deb
