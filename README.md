# 🛡 FocusGate

Chalg'ituvchi ilova va saytlarni bloklaydi, kunlik limit qo'yadi va ekran vaqtini hisoblaydi.

**Sayt:** https://levelupday.github.io/FocusGate/

LevelUpDay ichidagi «Focusgate» bo'limidan ajratilgan alohida sayt. LevelUpDay'dagi bo'lim ham ishlayveradi.

## Tuzilishi

| Fayl / papka | Vazifasi |
|---|---|
| `index.html`, `app.css`, `app.js` | Qobiq: kirish, til (uz/en/ru), mavzu, akkaunt menyusi, do'stlar, Telegram |
| `focusgate.js`, `focusgate.css` | Asosiy qism: statistika, limitlar, bloklash, fokus, reyting, sozlamalar |
| `fg-icons.js`, `vendor/` | Ilova ikonkalari, Supabase va Sortable kutubxonalari |
| `sw.js`, `manifest.json` | Ilova sifatida o'rnatish va oflayn ochilish |
| `agent/` | Windows va Linux dasturi (Go) |
| `extension/` | Brauzer kengaytmasi (Chrome, Edge, Brave, Opera, Yandex, Firefox) |
| `downloads/` | Tayyor fayllar va `version.json` (avtoyangilanish) |

Yig'ish bosqichi yo'q: fayllar GitHub Pages'da to'g'ridan-to'g'ri ishlaydi.

## Mahalliy ishga tushirish

```bash
python3 -m http.server 8000
```

## LevelUpDay bilan umumiy qismi

- **Akkaunt va baza bitta** (Supabase). Bir xil login, qurilmalar, limitlar va statistika ikkala saytda ko'rinadi.
- Server kodi (`supabase/functions/focusgate`, `fg_*` jadvallari) [LevelUpDay repozitoriyida](https://github.com/LevelUpDay/LevelUpDay/tree/main/supabase) turadi va o'sha yerdan joylanadi.
- Ikkala sayt bitta manzilda (`levelupday.github.io`) bo'lgani uchun brauzer sessiyasi ham umumiy: biriga kirsangiz, ikkinchisiga ham kirasiz; chiqish ham shunday.
- Tanga, XP, mukofotlar va Pomodoro faqat LevelUpDay'da.

## Yangi versiya chiqarish

- **Sayt:** `main` ga push qilish yetarli. Fayl ro'yxati o'zgarsa, `sw.js` dagi `SHELL` va `CACHE` ni yangilang.
- **Dastur:** [`agent/README.md`](agent/README.md)
- **Kengaytma:** [`extension/README.md`](extension/README.md)
