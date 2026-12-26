# Play Market'ga chiqarish

Tayyor: ilova fayli (`Timelatch-1.1.0-play.aab`), imzo kaliti, matnlar va rasmlar (`store/play/`). Akkaunt ochish va yuklashni faqat akkaunt egasi qila oladi.

## 1. Akkaunt

1. https://play.google.com/console/signup ga kiring, **Yourself** (shaxsiy) ni tanlang.
2. Bir martalik to'lovni to'lang (taxminan 25 dollar) va shaxsingizni tasdiqlang: pasport yoki ID karta so'raladi.

Yangi shaxsiy akkauntda qoida bor: ilova hammaga ochilishidan oldin **kamida 12 kishi 14 kun uzluksiz** yopiq sinovda turishi kerak. [Google sahifasi](https://support.google.com/googleplay/android-developer/answer/14151465). Shuning uchun 15–20 kishining Gmail manzilini oldindan yig'ing.

## 2. Ilovani yaratish

1. **Create app** → nomi `Timelatch: App & Site Limits`, tili English, turi **App**, narxi **Free**.
2. **Testing → Closed testing** → **Create new release** → `Timelatch-1.1.0-play.aab` ni yuklang.
3. App signing so'ralsa: **Use a different key → Upload a key from Java KeyStore** ni tanlab, `timelatch.jks` ni bering. Shunda saytdan o'rnatgan odamning ilovasi Play'dan ham yangilanadi. Google kalitini tanlasangiz ham bo'ladi, faqat saytdan o'rnatganlar bir marta qayta o'rnatadi.
4. **Testers** ga Gmail manzillarini qo'shing, havolani ularga yuboring. 14 kundan keyin **Apply for production**.

Kalitni (`timelatch.jks` va `parol.txt`) ikki joyda saqlang. Hech kimga bermang, GitHub'ga qo'ymang.

## 3. Matnlar

**App name:** Timelatch: App & Site Limits
**Category:** Productivity
**Privacy policy:** https://levelupday.github.io/FocusGate/privacy.html?l=en
**Akkauntni o'chirish manzili:** https://levelupday.github.io/FocusGate/privacy.html?l=en#delete-en

### Short description

EN (80 belgigacha): `Daily limits for apps and sites, shared between your phone and computer.`
RU: `Дневные лимиты на приложения и сайты, общие для телефона и компьютера.`

### Full description (English)

```
Timelatch counts the time you spend in apps and closes them when your limit runs out.

One limit for all your devices
Give YouTube 30 minutes a day. Time on your phone and on your computer counts towards the same 30 minutes. Free apps for Windows, Mac and Linux are on our website.

What you can do
• Set a daily limit for an app, a website or a whole group, such as games
• Close apps by schedule: for example, no games before 18:00
• Start a focus session or a Pomodoro. Distracting apps stay closed until it ends
• Pause before opening: answer "Do I really need it?" first
• Block Shorts and Reels and keep the rest of the app
• See your time by day, week, month and hour
• Focus together with friends

Permissions
• Usage access: to count time in apps
• Display over other apps: to show the closing screen when a limit runs out
• Accessibility (optional): Timelatch uses the AccessibilityService API to read the browser's address bar, close a site you blocked, and notice when Shorts or Reels is open. Only the site name and the time are sent to your account. Page text, passwords and messages are never read. App limits work without it.

You need a free account so your phone and computer can share limits. There are no ads. We do not sell your data, and you can delete your account and all data at any time.
```

### Full description (Russian)

```
Timelatch считает время в приложениях и закрывает их, когда лимит закончился.

Один лимит на все устройства
Дайте YouTube 30 минут в день. Время на телефоне и на компьютере идёт в одни и те же 30 минут. Бесплатные программы для Windows, Mac и Linux есть на нашем сайте.

Что можно делать
• Поставить дневной лимит на приложение, сайт или целую группу, например игры
• Закрывать приложения по расписанию: например, никаких игр до 18:00
• Запустить фокус или помодоро. Отвлекающие приложения закрыты до конца
• Сделать паузу перед открытием и ответить на вопрос «Мне это правда нужно?»
• Закрыть Shorts и Reels, а остальное оставить
• Смотреть своё время по дням, неделям, месяцам и часам
• Фокусироваться вместе с друзьями

Разрешения
• Доступ к истории использования: чтобы считать время в приложениях
• Показ поверх других приложений: чтобы показать экран закрытия, когда лимит закончился
• Специальные возможности (необязательно): Timelatch использует AccessibilityService API, чтобы читать адресную строку браузера, закрывать заблокированный вами сайт и замечать, что открыты Shorts или Reels. В аккаунт отправляются только название сайта и время. Текст страниц, пароли и переписка не читаются. Лимиты на приложения работают и без этого.

Нужен бесплатный аккаунт, чтобы телефон и компьютер делили лимиты. Рекламы нет. Мы не продаём данные, а аккаунт и все данные можно удалить в любой момент.
```

### Rasmlar (`store/play/`)

`icon-512.png` (belgi), `feature-1024x500.png` (Feature graphic), telefon rasmlari `en-1…4` va `ru-1…4`. `uz-1…4` ham bor.

## 4. App content (so'rovlar)

| Savol | Javob |
|---|---|
| Ads | No |
| App access | All or some functionality is restricted → sinov uchun email va parol bering (alohida yangi akkaunt oching) |
| Target audience | 13–15, 16–17, 18+ |
| Content rating | Utility, hamma savolga No. «Users can interact» → Yes (do'stlar) |
| Government / Financial / Health | No |

### Data safety

Data encrypted in transit: **Yes**. Users can request deletion: **Yes**. Hech qaysisi uchun **Shared** belgilanmaydi.

| Data type | Collected | Purpose |
|---|---|---|
| Email address, Name, User IDs | Yes, required | Account management, App functionality |
| Photos (faqat o'zi rasm qo'ysa) | Yes, optional | Account management |
| Web browsing history (sayt nomi va vaqti) | Yes, optional | App functionality |
| App interactions, Installed apps | Yes, required | App functionality |
| Calendar events (faqat o'zi ulasa) | Yes, optional | App functionality |
| Crash logs, Diagnostics | Yes, required | App functionality |

### Foreground service (specialUse)

```
Timelatch measures how long each app is on screen and closes an app when the daily limit chosen by the user runs out. This must run continuously while the screen is on: if it stops, limits set by the user are not applied. The user sees a permanent notification and starts the service by connecting the phone to their account. No other foreground service type covers this use.
```

### AccessibilityService

Tanlang: **App functionality**, IsAccessibilityTool — **No**.

```
Optional feature. Timelatch reads the address bar of supported browsers to count time on websites and to close websites the user has blocked. In YouTube and Instagram it checks whether the Shorts or Reels screen is open. It never reads page text, passwords or messages. Only the site or section name and the time are stored in the user's account. A disclosure is shown in the app before the user is taken to system settings, and the feature stays off until the user agrees.
```

Google qisqa video so'raydi: telefonda ekranni yozib oling. Ilovada **Brauzerdagi saytlar → Yoqish** ni bosing, tushuntirish oynasini ko'rsating, ruxsatni yoqing, keyin Chrome'da bloklangan saytni oching va u yopilganini ko'rsating. YouTube'ga **Unlisted** qilib yuklab, havolasini bering.

## 5. Yangi versiya

1. `android/app/build.gradle`: `versionCode` ni bittaga oshiring, `versionName` ni yangilang.
2. `cd android && gradle bundlePlayRelease assembleSiteRelease`
3. Imzolash: `jarsigner -keystore timelatch.jks app-play-release.aab timelatch`, APK uchun `apksigner sign --ks timelatch.jks app-site-release-unsigned.apk`.
