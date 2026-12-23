#!/bin/sh
# FocusGate — macOS o'rnatuvchisi / installer (Intel + Apple Silicon, macOS 11+)
#   curl -fsSL https://levelupday.github.io/FocusGate/downloads/install-mac.sh | sh
# Faylni yuklab oladi, sha256 ni tekshiradi va ~/Applications ga o'rnatadi (parol kerak emas).
set -eu
BASE="${FOCUSGATE_BASE:-https://levelupday.github.io/FocusGate/downloads}"
[ "$(uname -s)" = "Darwin" ] || { echo "FocusGate: bu buyruq faqat Mac uchun / this command is for Mac only" >&2; exit 1; }
[ "$(id -u)" != "0" ] || { echo "FocusGate: sudo'siz ishga tushiring / run it without sudo" >&2; exit 1; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "⬇  FocusGate yuklanmoqda / downloading…"
curl -fsSL "$BASE/FocusGate-mac.zip?t=$(date +%s)" -o "$TMP/f.zip"
WANT="$(curl -fsSL "$BASE/FocusGate-mac.zip.sha256?t=$(date +%s)" | cut -d' ' -f1)"
[ "$WANT" = "$(shasum -a 256 "$TMP/f.zip" | cut -d' ' -f1)" ] || { echo "FocusGate: fayl buzilgan / checksum mismatch" >&2; exit 1; }
ditto -x -k "$TMP/f.zip" "$TMP"
"$TMP/FocusGate.app/Contents/MacOS/FocusGate"
[ -d "$HOME/Applications/FocusGate.app" ] || { echo "FocusGate: o'rnatib bo'lmadi / install failed" >&2; exit 1; }
echo "✅ FocusGate o'rnatildi / installed."
echo "   1) Ochilgan oynada akkauntga kiring / sign in in the window that opens."
echo "   2) System Settings → Privacy & Security → Accessibility → FocusGate ✓"
