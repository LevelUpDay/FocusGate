#!/bin/bash
# CI: o'rnatuvchi bilan o'rnatadi, keyin TextEdit'ni "doimiy blok" qilib, haqiqatan yopilishini tekshiradi.
set -euxo pipefail
cd "$(dirname "$0")/.."
SUP="$HOME/Library/Application Support/FocusGate"
(cd downloads && python3 -m http.server 8099 >/dev/null 2>&1 &)
sleep 2
FOCUSGATE_BASE=http://127.0.0.1:8099 sh downloads/install-mac.sh
sleep 12
screencapture -x shot1.png || true
EXE="$HOME/Applications/FocusGate.app/Contents/MacOS/FocusGate"
pgrep -f "$EXE" | wc -l | grep -qw 1
plutil -lint "$HOME/Library/LaunchAgents/io.github.levelupday.focusgate.plist"
# LaunchAgent orqali (login'dagidek), qoida bilan
pkill -f "$EXE"; sleep 2
mkdir -p "$SUP"
printf '%s' '{"config":{"rules":[{"id":"t","app":"textedit.exe","label":"TextEdit","kind":"always","on":true}]}}' > "$SUP/state.json"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/io.github.levelupday.focusgate.plist"
sleep 5
pgrep -f "$EXE"
open -a TextEdit; open -a Calculator
sleep 9
screencapture -x shot2.png || true
if pgrep -x TextEdit; then echo "TextEdit yopilmadi"; cat "$SUP/state.json"; exit 1; fi
pgrep -x Calculator # qoidasi yo'q ilovaga tegilmaydi
grep -q '"textedit' "$SUP/state.json" && cat "$SUP/state.json" | head -c 1500
