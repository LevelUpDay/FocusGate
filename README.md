# 🛡 Timelatch

Chalg'ituvchi ilova va saytlarni bloklaydi, kunlik limit qo'yadi va ekran vaqtini hisoblaydi.

**Sayt:** https://levelupday.github.io/FocusGate/

Mustaqil loyiha: o'z sayti, bazasi (Supabase), Windows/Mac/Linux dasturi, Android ilovasi va brauzer kengaytmasi bor. LevelUpDay bilan akkaunt ham, ma'lumot ham umumiy emas.

## Tuzilishi

| Fayl / papka | Vazifasi |
|---|---|
| `index.html`, `app.css`, `app.js` | Qobiq: kirish, til (uz/en/ru), mavzu, akkaunt menyusi, do'stlar, Telegram |
| `focusgate.js`, `focusgate.css` | Asosiy qism: statistika, limitlar, bloklash, fokus, reyting, sozlamalar |
| `land.js` | Bosh sahifa: jonli darvoza, yil hisobi, namunalar. Kirgan odamga logotip orqali (`#home`) ochiladi |
| `admin.html`, `admin.js`, `admin.css` | Admin panel. Ruxsat bazada tekshiriladi (`fg_admins`, `_fg_admin()`), emaillar repoda yo'q |
| `desk.js`, `desk.html` | Kompyuter dasturi oynasi ichida: kirish, o'zi ulanish, fayl saqlash, Google'dan qaytish |
| `more.js` | Pomodoro, fokus ovozi, vaqt ishlab olish, kalendar, maslahatlar, hisobotlar, bildirishnoma, tanishuv |
| `privacy.html` | Maxfiylik siyosati (uz/en/ru) |
| `store/` | Chrome Web Store, Firefox va Play Market (`PLAY.md`) uchun matn va rasmlar |
| `stop.html` | Telefonda bloklangan sayt o'rnida ochiladigan sahifa |
| `fg-icons.js`, `vendor/` | Ilova ikonkalari, Supabase va Sortable kutubxonalari |
| `sw.js`, `manifest.json` | Ilova sifatida o'rnatish va oflayn ochilish |
| `agent/` | Windows, macOS va Linux dasturi (Go) |
| `android/` | Android ilovasi (Java, kutubxonasiz): vaqt hisobi, ilova va sayt bloki, vidjet. Oynasida sayt ochiladi. Sinov: `tests/android_e2e.mjs` |
| `downloads/ads.txt` | Reklama domenlari (AdGuard, GPL-3.0). `ads.yml` har hafta yangilaydi |
| `extension/` | Brauzer kengaytmasi (Chrome, Edge, Brave, Opera, Yandex, Firefox) |
| `supabase/` | Baza sxemasi va server funksiyalari |
| `downloads/` | Tayyor fayllar va `version.json` (avtoyangilanish) |

Yig'ish bosqichi yo'q: fayllar GitHub Pages'da to'g'ridan-to'g'ri ishlaydi.

## Mahalliy ishga tushirish

```bash
python3 -m http.server 8000
```

## Baza (`supabase/`)

- `schema.sql` — to'liq sxema: jadvallar, RLS, RPC, cron. Yangi loyihada bir marta ishga tushiriladi.
- `functions/focusgate` — qurilmalarni ulash va sinxronlash. `functions/telegram` — bot, Telegram orqali kirish. Ikkalasida ham `verify_jwt = false` (o'z tekshiruvi bor).
- Joylangan funksiya shu repodagi faylning aniq commit'dagi nusxasini `import` qiladi. Kodni o'zgartirgach, yangi commit bilan qayta joylang.

Supabase boshqaruv panelida sozlanadi:

| Nima | Qayerda | Bo'lmasa |
|---|---|---|
| Site URL va Redirect URLs: `https://levelupday.github.io/FocusGate/` | Authentication → URL Configuration | Google va emaildagi havolalar saytga qaytmaydi |
| Confirm email | Authentication → Sign In / Providers → Email | Yoqiq tursa, o'z SMTP serveringiz kerak |
| Google | Authentication → Sign In / Providers → Google | Google tugmasi saytda ko'rinmaydi |
| `TELEGRAM_BOT_TOKEN` | Edge Functions → Secrets | Telegram qismlari saytda ko'rinmaydi |

## Yangi versiya chiqarish

- **Sayt:** `main` ga push qilish yetarli. Fayl ro'yxati o'zgarsa, `sw.js` dagi `SHELL` va `CACHE` ni yangilang.
- **Dastur:** [`agent/README.md`](agent/README.md)
- **Android:** [`store/PLAY.md`](store/PLAY.md). Imzo kaliti repoda emas.
- **Kengaytma:** [`extension/README.md`](extension/README.md)
