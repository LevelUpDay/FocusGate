#!/bin/bash
# CI: o'rnatuvchi bilan o'rnatadi, keyin TextEdit'ni "doimiy blok" qilib, haqiqatan yopilishini tekshiradi.
set -euxo pipefail
cd "$(dirname "$0")/.."
SUP="$HOME/Library/Application Support/FocusGate"
launchctl setenv FOCUSGATE_DEV 1
FOCUSGATE_BASE="file://$PWD/downloads" sh downloads/install-mac.sh
sleep 12
screencapture -x shot1.png || true
EXE="$HOME/Applications/FocusGate.app/Contents/MacOS/FocusGate"
pgrep -f "$EXE" | wc -l | grep -qw 1
# Dastur oynasi ochildimi va ichidagi sahifa dastur bilan gaplashdimi
cat "$SUP/desk.log"; grep -q hello "$SUP/desk.log"
osascript -e 'tell application "FocusGate" to reopen' || true
plutil -lint "$HOME/Library/LaunchAgents/io.github.levelupday.focusgate.plist"
# LaunchAgent orqali (login'dagidek), qoida bilan
pkill -f "$EXE"; sleep 2
mkdir -p "$SUP"
mkdir -p "$SUP"; cp downloads/ads.txt "$SUP/ads.txt"
printf '%s' '{"config":{"ads":{"pc":true},"rules":[{"id":"t","app":"textedit.exe","label":"TextEdit","kind":"always","on":true}]}}' > "$SUP/state.json"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/io.github.levelupday.focusgate.plist"
sleep 5
pgrep -f "$EXE"
open -a TextEdit; open -a Calculator
sleep 9
screencapture -x shot2.png || true
if pgrep -x TextEdit; then echo "TextEdit yopilmadi"; cat "$SUP/state.json"; exit 1; fi
pgrep -x Calculator # qoidasi yo'q ilovaga tegilmaydi
grep -q '"textedit' "$SUP/state.json" && cat "$SUP/state.json" | head -c 1500

# Reklama bloki: har tarmoqda avtomatik proksi (PAC), dastur to'xtaganda olib tashlanadi
for i in $(seq 25); do scutil --proxy | grep -q ads.pac && break; sleep 1; done
scutil --proxy
P=$(scutil --proxy | sed -n 's/.*ProxyAutoConfigURLString : //p'); echo "$P" | grep -q '/focusgate/ads.pac'
curl -fsS "$P" | tail -c 700
[ "$(curl -s -o /dev/null -w '%{http_code}' -x "$(echo "$P" | cut -d/ -f1-3)" http://an.yandex.ru/)" = 403 ]

# DMG dan ochish: o'zini ~/Applications ga ko'chiradi
pkill -f "$EXE" || true; launchctl bootout "gui/$(id -u)/io.github.levelupday.focusgate" || true; sleep 1
rm -rf "$HOME/Applications/FocusGate.app" "$SUP/desk.log"
hdiutil attach -nobrowse -mountpoint /tmp/fgdmg downloads/FocusGate.dmg
open /tmp/fgdmg/Timelatch.app; sleep 12
screencapture -x shot3.png || true
pgrep -f "$EXE"; grep -q hello "$SUP/desk.log"
hdiutil detach /tmp/fgdmg -force
