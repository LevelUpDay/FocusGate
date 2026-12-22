# 🛡 FocusGate — kompyuter agenti (Windows, macOS va Linux)

Soat yonida (tray) ishlaydigan kichik dastur:

- **Kuzatish** — har soniyada faol oynani o'qiydi, dastur/saytda o'tgan vaqtni hisoblaydi (2 daqiqa harakatsiz bo'lsa hisoblanmaydi). Saytlar brauzer oynasi sarlavhasidan aniqlanadi (YouTube, Instagram, TikTok, ...).
- **Bloklash** — har 2 soniyada qoidalarni tekshiradi: kunlik limit, jadval, doimiy blok, seans limiti, fokus sessiyasi. Bloklangan dastur yopiladi, bloklangan sayt tabi (Ctrl+W) yopiladi. Tizim jarayonlari hech qachon yopilmaydi.
- **v0.6** — ochilishlar soni (`opens`), kunlar bo'yicha limit (`rule.perDay`), foizli ogohlantirish (`warnAt`), rejimlar (`modes`), fokusda oq ro'yxat (`allowOnly`/`allowApps` — ro'yxatda yo'q oyna yig'iladi), ongli ochish (`mindful` — oyna yig'iladi, N soniyadan keyin "rostdan kerakmi?").
- **Sinxronlash** — har 30 soniyada `supabase/functions/focusgate` bilan: foydalanish → `fg_usage`, sozlamalar ← `fg_config`.
- **Ulash** — birinchi ishga tushishda brauzerda `levelupday.github.io/FocusGate/#fgpair=XXXX-XXXX` ochiladi, foydalanuvchi "Ulash" ni bosadi.
- **Dasturlar ro'yxati** — Start menyusi va ish stoli yorliqlari (.lnk, Squirrel `Update.exe --processStart` ham), `Uninstall` yozuvlari va ishlab turgan jarayonlardan yig'iladi; 6 soatda bir `fg_devices.apps` ga yuboriladi.
- **Avtoyangilanish** — 6 soatda bir `downloads/version.json` ni tekshiradi, sha256 mos kelsa o'zini almashtiradi.
- **O'rnatish** — o'zini `%LOCALAPPDATA%\Programs\FocusGate\` ga ko'chiradi va Windows bilan birga ishga tushadi. Holat: `%APPDATA%\FocusGate\state.json`.

## Yig'ish (Linux/macOS/Windows)

```bash
cd agent
go test ./...                       # yadro testlari (platformaga bog'liq emas)
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 \
  go build -trimpath -ldflags "-H=windowsgui -s -w" -o dist/FocusGate.exe .
```

Ikonka/versiya resurslari (`rsrc_windows_*.syso`) `go-winres simply --icon assets/icon.png --manifest gui ...` bilan yaratilgan.

Chiqarish: `api.go` dagi `Version` ni oshiring, yig'ing, `dist/FocusGate.exe` ni `downloads/FocusGate.exe` ga ko'chiring va `downloads/version.json` dagi `version` + `sha256` ni yangilang — o'rnatilgan agentlar o'zi yangilanadi.

## Mahalliy aloqa (v0.6.2)
`127.0.0.1:47623–47627/focusgate/id` — brauzer kengaytmasi shu kompyuterdagi FocusGate'ning qurilma ID'sini oladi va
serverga `pc_id` sifatida yuboradi (saytda kengaytma shu kompyuter ichida ko'rinadi). Faqat hozir ekrandagi (faol sessiya)
Windows foydalanuvchisining FocusGate'i javob beradi; `Host` faqat `127.0.0.1` (DNS rebinding'dan himoya).
Saytda qurilma uzilsa (401) — agent qoidalarni tozalaydi va bloklashni to'xtatadi.

## 🐧 Linux (v0.6.3+)
Bir xil kod (`main_desktop.go`), tizimga xos qismlar: `plat_linux.go` (jarayonlar `/proc`, D-Bus bildirishnoma, zenity/kdialog,
`~/.config/autostart`, flock), `x11_linux.go` (faol oyna `_NET_ACTIVE_WINDOW`, bo'sh turish — XScreenSaver yoki GNOME Mutter,
Ctrl+W — XTEST, yig'ish — `WM_CHANGE_STATE`), `apps_linux.go` (`.desktop` fayllari: tizim, `~/.local`, Snap, Flatpak; ikonkalar 32×32),
`desktop_linux.go` (menyudagi "FocusGate", o'chirish). Dastur kalitlari Windows bilan bir xil (`firefox.exe`, `telegram.exe` —
`linuxAlias`), shuning uchun saytdagi qoidalar ikkala tizimda ishlaydi.

- O'rnatish: `curl -fsSL https://levelupday.github.io/FocusGate/downloads/install-linux.sh | sh` → `~/.local/share/focusgate/focusgate`.
- Vaqtni hisoblash uchun Xorg (X11) sessiyasi kerak; toza Wayland'da faqat bloklash (jarayonni yopish) ishlaydi.
- GNOME'da tray belgisi uchun AppIndicator kengaytmasi kerak (Ubuntu'da bor).

```bash
for a in amd64 arm64; do CGO_ENABLED=0 GOOS=linux GOARCH=$a go build -trimpath -ldflags="-s -w" -o ../downloads/focusgate-linux-$a .
  (cd ../downloads && sha256sum focusgate-linux-$a > focusgate-linux-$a.sha256); done
```
So'ng `downloads/version.json` → `linux.<arch>.version/sha256` ni yangilang.

## 🍎 macOS (11+)
Tizimga xos qismlar: `plat_darwin.go`, `desktop_darwin.go`, `mac_darwin.m` (Cocoa, Accessibility, UserNotifications).

- O'rnatish: `curl -fsSL https://levelupday.github.io/FocusGate/downloads/install-mac.sh | sh` → `~/Applications/FocusGate.app`, avtoishga tushish — LaunchAgent.
- Yig'ish faqat Mac'da: `bash agent/build-mac.sh`. GitHub Actions (`.github/workflows/mac.yml`) buni har o'zgarishda qiladi, o'rnatib sinaydi va `mac` artefaktini beradi. Yangi versiya o'tsa, zip va `version.json` → `mac` ni o'zi commit qiladi.
- Accessibility ruxsati sayt nomini o'qish va ⌘W uchun kerak; ilovalar ruxsatsiz ham hisoblanadi va bloklanadi.
- Imzo — ad-hoc (Apple Developer hisobi yo'q): brauzerdan yuklangan `.zip` ni macOS ochmaydi, har yangilanishda Accessibility qayta so'raladi.

## LevelUpDay agenti bilan birga
Bu alohida dastur: o'z o'rnatish papkasi, holati, qulfi va portlari bor. LevelUpDay agenti ham o'rnatilgan bo'lsa, ikkalasi mustaqil ishlaydi.
