# Do'konga chiqarish (Chrome Web Store va Firefox)

Kengaytma tayyor, lekin do'konga faqat akkaunt egasi yuklay oladi.

## Chrome Web Store

1. https://chrome.google.com/webstore/devconsole ga Google akkaunt bilan kiring va bir martalik ro'yxatdan o'tish to'lovini to'lang.
2. **New item** → `downloads/focusgate-extension.zip` ni yuklang.
3. Quyidagi matnlarni ko'chiring. Rasmlar shu papkada: `1-blocked.png` … `5-report.png` (1280×800), `promo-440x280.png`.
4. Privacy bo'limida: Privacy policy URL — `https://levelupday.github.io/FocusGate/privacy.html?l=en`.
5. **Submit for review.** Barcha saytlarga ruxsat so'ralgani uchun tekshiruv odatdagidan uzoqroq bo'lishi mumkin.

Edge, Brave, Opera va Yandex foydalanuvchilari ham Chrome Web Store'dan o'rnata oladi.

## Firefox

1. https://addons.mozilla.org/developers/ — bepul akkaunt.
2. **Submit a New Add-on** → On this site → `downloads/focusgate-firefox.zip`.
3. Matnlar xuddi shu. Kod siqilmagan, alohida manba so'ralmaydi.

## Matnlar

**Category:** Productivity → Workflow & Planning
**Language:** English (Russian — qo'shimcha til)

### Description (English)

```
Timelatch closes distracting sites on time, so you don't have to rely on willpower.

• Daily limits: for example, 45 minutes of YouTube a day. When time is up, the site closes until tomorrow.
• Block sites always, on a schedule, or only while you focus.
• Turn off Shorts, Reels, Stories, recommendations and comments without blocking the whole site.
• Block ads on websites and on YouTube. Trackers and cookie pop-ups are optional. You can allow ads on any site.
• Mindful opening: wait a few seconds and answer "Do I really need it?" before a site opens.
• Pomodoro and focus sessions. Sites close during work and open during breaks.
• See how much time each site takes, by day, week, month and year.
• Add the free Windows, Mac or Linux app to limit programs and games too.

Ad blocking works without an account. Limits need a free Timelatch account: limits and statistics are shared between your browsers and computers.

Privacy: Timelatch sends the site name (for example, "youtube") and the time spent on it. It never sends full page addresses, page content or anything you type. Data is not sold and is not used for ads. You can delete your account and all data at any time.

Ad filters: AdGuard (GPL-3.0). Timelatch is not affiliated with AdGuard or YouTube.
```

### Description (Russian)

```
Timelatch вовремя закрывает отвлекающие сайты, чтобы не полагаться на силу воли.

• Дневные лимиты: например, 45 минут YouTube в день. Когда время закончится, сайт закроется до завтра.
• Блокировка навсегда, по расписанию или только во время фокуса.
• Отключение Shorts, Reels, Stories, рекомендаций и комментариев без блокировки всего сайта.
• Блокировка рекламы на сайтах и в YouTube. Трекеры и окна о cookie по желанию. На любом сайте рекламу можно разрешить.
• Осознанное открытие: несколько секунд паузы и вопрос «Мне это правда нужно?».
• Помодоро и сессии фокуса. Во время работы сайты закрыты, в перерыв открыты.
• Сколько времени уходит на каждый сайт: за день, неделю, месяц и год.
• Бесплатная программа для Windows, Mac и Linux ограничит и приложения с играми.

Блокировка рекламы работает без аккаунта. Для лимитов нужен бесплатный аккаунт Timelatch: лимиты и статистика общие для ваших браузеров и компьютеров.

Конфиденциальность: Timelatch передаёт название сайта (например, «youtube») и время на нём. Полные адреса страниц, их содержимое и набранный текст не передаются. Данные не продаются и не используются для рекламы. Аккаунт и все данные можно удалить в любой момент.

Фильтры рекламы: AdGuard (GPL-3.0). Timelatch не связан с AdGuard и YouTube.
```

### Single purpose

```
Remove distractions from web browsing: the extension limits time on websites and blocks the sites, site sections and ads that distract the user, according to the user's own settings.
```

### Permission justifications

| Permission | Text |
|---|---|
| Host permission `<all_urls>` | The user can set a limit for any website. The extension must know which site is in the active tab to count time and must redirect a blocked site to its own "blocked" page. Ads can appear on any website, so hiding them also needs access to all sites. |
| `tabs` | To read the active tab's address, match it to the user's rules and close or redirect a blocked tab. |
| `storage` | To keep the user's rules and today's usage on the device. |
| `alarms` | To count time and sync rules once a minute. |
| `idle` | To stop counting time when the user is away from the computer. |
| `notifications` | To warn before a limit runs out and when a focus phase changes. |
| `declarativeNetRequest` | To block sites on the user's list and ad requests before they load. |
| `declarativeNetRequestFeedback` | To count how many ads were blocked and show that number to the user. Only the number is sent, never the addresses. |
| `scripting` | To hide empty ad spaces and stop ad scripts on the page. All code is included in the package. |
| Remote code | No, I am not using remote code. |

Reklama domenlari ro'yxati (`ads.txt`) haftada bir saytdan olinadi. U kod emas, faqat ma'lumot.

### Data usage

Belgilang: **Personally identifiable information** (akkaunt), **Web history** (sayt nomi va vaqti). Uchala tasdiqni ham belgilang: ma'lumot sotilmaydi, boshqa maqsadda ishlatilmaydi, kredit baholash uchun ishlatilmaydi.
