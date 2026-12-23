// Agent matnlari 3 tilda: o'zbek, ingliz, rus. Til FocusGate'da tanlangan tildan (config.lang) olinadi,
// bo'lmasa — Windows tilidan.
package main

import (
	"strings"
	"sync"
)

var tr = map[string][3]string{
	"preparing":       {"tayyorlanmoqda…", "getting ready…", "подготовка…"},
	"off_title":       {"Internet yo'q", "No internet", "Нет интернета"},
	"off_body":        {"Bloklash va hisoblash ishlayapti. Oyna internet kelganda ochiladi.", "Blocking and tracking still work. This window opens once you are online.", "Блокировка и учёт работают. Окно откроется, когда появится интернет."},
	"off_retry":       {"Qayta urinish", "Try again", "Повторить"},
	"login_done":      {"Tayyor. FocusGate oynasiga qayting, bu sahifani yopsangiz bo'ladi.", "Done. Go back to the FocusGate window; you can close this page.", "Готово. Вернитесь в окно FocusGate, эту страницу можно закрыть."},
	"login_closed":    {"FocusGate oynasi yopilgan. Uni ochib, qaytadan kiring.", "The FocusGate window is closed. Open it and sign in again.", "Окно FocusGate закрыто. Откройте его и войдите снова."},
	"starting":        {"Ishga tushmoqda…", "Starting…", "Запуск…"},
	"today":           {"⏱ Bugun: ", "⏱ Today: ", "⏱ Сегодня: "},
	"today_tip":       {"FocusGate — bugun ", "FocusGate — today ", "FocusGate — сегодня "},
	"open":            {"📊 FocusGate'ni ochish", "📊 Open FocusGate", "📊 Открыть FocusGate"},
	"open_tip":        {"Statistika va limitlar", "Stats and limits", "Статистика и лимиты"},
	"pair":            {"🔗 Akkauntga ulash", "🔗 Connect account", "🔗 Подключить аккаунт"},
	"pair_confirm":    {"🔗 Brauzerda ulashni tasdiqlash (%s)", "🔗 Confirm in browser (%s)", "🔗 Подтвердить в браузере (%s)"},
	"repair":          {"🔗 Boshqa akkauntga qayta ulash", "🔗 Reconnect to another account", "🔗 Подключить другой аккаунт"},
	"autostart":       {"Windows bilan birga ishga tushish", "Start with Windows", "Запускать вместе с Windows"},
	"pause":           {"⏸ 15 daqiqa pauza", "⏸ Pause for 15 minutes", "⏸ Пауза 15 минут"},
	"pause_tip":       {"Limitlarni vaqtincha to'xtatish", "Pause limits for a while", "Временно отключить лимиты"},
	"quit":            {"Chiqish", "Quit", "Выход"},
	"focus_left":      {"🎯 Fokus: %s qoldi", "🎯 Focus: %s left", "🎯 Фокус: осталось %s"},
	"no_net_pair":     {"⚠️ Internet yo'q — ulash keyinroq", "⚠️ No internet — will connect later", "⚠️ Нет интернета — подключение позже"},
	"pair_code":       {"🔗 Ulash kodi: %s", "🔗 Pairing code: %s", "🔗 Код подключения: %s"},
	"paired_st":       {"✅ Ulandi: %s", "✅ Connected: %s", "✅ Подключено: %s"},
	"connected_st":    {"✅ Ulangan: %s", "✅ Connected: %s", "✅ Подключено: %s"},
	"pair_expired":    {"⏳ Ulash vaqti tugadi — qaytadan bosing", "⏳ Pairing expired — click again", "⏳ Время подключения истекло — нажмите снова"},
	"unpaired":        {"🔌 Akkauntdan uzildi — qayta ulang", "🔌 Disconnected — connect again", "🔌 Отключено — подключите снова"},
	"offline":         {"⚠️ Internet yo'q — oflayn ishlayapti", "⚠️ No internet — working offline", "⚠️ Нет интернета — работает офлайн"},
	"strict_pause":    {"Qat'iy rejim yoqilgan — pauza qilib bo'lmaydi.", "Strict mode is on — pausing is not allowed.", "Включён строгий режим — паузу поставить нельзя."},
	"strict_quit":     {"Qat'iy rejim: fokus sessiyasi tugamaguncha chiqib bo'lmaydi.", "Strict mode: you can't quit until the focus session ends.", "Строгий режим: нельзя выйти до конца сессии фокуса."},
	"inst_title":      {"FocusGate o'rnatildi ✅", "FocusGate installed ✅", "FocusGate установлен ✅"},
	"pair_title":      {"🔗 Ulash kodi: %s", "🔗 Pairing code: %s", "🔗 Код подключения: %s"},
	"pair_body":       {"Ochilgan sahifada «Ulash» ni bosing. Ochilmasa: FocusGate saytiga kirib, kod maydoniga shu kodni yozing.", "Press “Connect” on the page that opened. If it didn't open: go to the FocusGate website and type this code.", "Нажмите «Подключить» на открывшейся странице. Если она не открылась: зайдите на сайт FocusGate и введите этот код."},
	"inst_body":       {"Brauzerda \"Ulash\" tugmasini bosing.", "Press \"Connect\" in your browser.", "Нажмите «Подключить» в браузере."},
	"pause_title":     {"FocusGate pauzada", "FocusGate paused", "FocusGate на паузе"},
	"pause_body":      {"15 daqiqa davomida limitlar ishlamaydi.", "Limits are off for 15 minutes.", "Лимиты не работают 15 минут."},
	"paired_title":    {"FocusGate ulandi ✅", "FocusGate connected ✅", "FocusGate подключён ✅"},
	"paired_body":     {"Endi limitlarni FocusGate saytida boshqarasiz.", "Now manage limits on the FocusGate website.", "Теперь управляйте лимитами на сайте FocusGate."},
	"closed":          {"🛡 %s yopildi", "🛡 %s was closed", "🛡 %s закрыто"},
	"grace_title":     {"💾 %s %s soniyadan keyin yopiladi", "💾 %s closes in %s seconds", "💾 %s закроется через %s сек."},
	"grace_body":      {"Ishingizni saqlab oling. Sabab: %s.", "Save your work now. Reason: %s.", "Сохраните работу. Причина: %s."},
	"break_left":      {"☕ Tanaffus: %s", "☕ Break: %s", "☕ Перерыв: %s"},
	"pomo_work":       {"🍅 Ish vaqti: %s daqiqa", "🍅 Time to work: %s min", "🍅 Время работать: %s мин"},
	"pomo_round":      {"%s-raund (jami %s ta).", "Round %s of %s.", "Раунд %s из %s."},
	"pomo_break":      {"☕ Tanaffus: %s daqiqa", "☕ Break: %s min", "☕ Перерыв: %s мин"},
	"pomo_break_body": {"Turing, cho'ziling, uzoqqa qarang.", "Stand up, stretch, look into the distance.", "Встаньте, разомнитесь, посмотрите вдаль."},
	"pomo_end":        {"🍅 Pomodoro tugadi", "🍅 Pomodoro finished", "🍅 Помодоро завершён"},
	"pomo_end_body":   {"Barcha raundlar bajarildi.", "All rounds are done.", "Все раунды выполнены."},
	"friend_title":    {"👥 %s do'st bo'lmoqchi", "👥 %s wants to be friends", "👥 %s хочет добавить вас в друзья"},
	"friend_body":     {"Javob berish: FocusGate → Akkaunt → Do'stlar.", "Reply in FocusGate → Account → Friends.", "Ответить: FocusGate → Аккаунт → Друзья."},
	"warn_title":      {"⏳ %s: %s qoldi", "⏳ %s: %s left", "⏳ %s: осталось %s"},
	"warn_body":       {"Kunlik limit tez orada tugaydi.", "Your daily limit is almost up.", "Дневной лимит скоро закончится."},
	"r_focus":         {"fokus vaqtida bloklangan", "blocked during focus", "заблокировано во время фокуса"},
	"r_always":        {"doimiy bloklangan", "always blocked", "заблокировано всегда"},
	"r_schedule":      {"jadval bo'yicha bloklangan (%s)", "blocked by schedule (%s)", "заблокировано по расписанию (%s)"},
	"r_daily":         {"bugungi limit tugadi (%s)", "today's limit is used up (%s)", "дневной лимит исчерпан (%s)"},
	"r_session":       {"bir martalik seans vaqti tugadi", "session time is up", "время сессии вышло"},
	"r_mode":          {"«%s» rejimida bloklangan", "blocked by the “%s” mode", "заблокировано режимом «%s»"},
	"r_allow":         {"fokusda faqat ruxsat etilgan dasturlar ishlaydi", "only allowed apps work during focus", "во время фокуса работают только разрешённые приложения"},
	"minimized":       {"🛡 %s yig'ildi", "🛡 %s was minimized", "🛡 %s свёрнуто"},
	"warn_pct_title":  {"⏳ %s: limitning %s ishlatildi", "⏳ %s: %s of the limit used", "⏳ %s: использовано %s лимита"},
	"warn_pct_body":   {"Bugun yana %s qoldi.", "%s left for today.", "На сегодня осталось %s."},
	"mind_title":      {"🌬 Nafas oling…", "🌬 Take a breath…", "🌬 Сделайте вдох…"},
	"mind_wait":       {"%s soniyadan keyin so'raymiz: rostdan ham kerakmi?", "In %s seconds we'll ask: do you really need it?", "Через %s секунд спросим: это правда нужно?"},
	"mind_q":          {"%s ni ochishni rostdan xohlaysizmi?\n\nHa — %s ruxsat\nYo'q — yopiladi", "Do you really want to open %s?\n\nYes — allowed for %s\nNo — it will be closed", "Вы правда хотите открыть %s?\n\nДа — разрешено на %s\nНет — будет закрыто"},
	"r_blocked":       {"bloklangan", "blocked", "заблокировано"},
	"uninst_confirm":  {"FocusGate kompyuterdan o'chirilsinmi? Limitlar va kuzatuv to'xtaydi (akkauntingiz va ma'lumotlaringiz saqlanib qoladi).", "Remove FocusGate from this computer? Limits and tracking will stop (your account and data are kept).", "Удалить FocusGate с компьютера? Лимиты и отслеживание остановятся (аккаунт и данные сохранятся)."},
	"uninst_done":     {"FocusGate o'chirildi.", "FocusGate was removed.", "FocusGate удалён."},
	"strict_uninst":   {"Qat'iy rejim: fokus sessiyasi tugamaguncha o'chirib bo'lmaydi.", "Strict mode: you can't uninstall until the focus session ends.", "Строгий режим: нельзя удалить до конца сессии фокуса."},
	"yes":             {"Ha", "Yes", "Да"},
	"break_title":     {"☕ Tanaffus: %s", "☕ Break: %s", "☕ Перерыв: %s"},
	"break_body":      {"Uzoq ishlatdingiz — %s daqiqa dam oling.", "You've been on it a while — take a %s-minute break.", "Долго без перерыва — отдохните %s мин."},
	"eye_title":       {"👁 Ko'zlarga dam bering", "👁 Rest your eyes", "👁 Дайте глазам отдохнуть"},
	"eye_body":        {"20 soniya davomida 6 metr uzoqqa qarang (20-20-20).", "Look at something 20 feet away for 20 seconds (20-20-20).", "Посмотрите вдаль 20 секунд (правило 20-20-20)."},
	"r_break":         {"majburiy tanaffus", "mandatory break", "обязательный перерыв"},
	"r_weekly":        {"haftalik limit tugadi", "weekly limit reached", "недельный лимит исчерпан"},
	"r_opens":         {"bugungi ochilishlar soni tugadi", "today's opens are used up", "открытия на сегодня закончились"},
	"r_total":         {"umumiy ekran vaqti limiti", "total screen-time limit", "общий лимит экранного времени"},
	"r_keyword":       {"taqiqlangan so'z", "blocked keyword", "запрещённое слово"},
	"uninst_menu":     {"FocusGate'ni o'chirish", "Uninstall FocusGate", "Удалить FocusGate"},
	"no":              {"Yo'q", "No", "Нет"},
	"mac_ax":          {"Saytlarni ko'rish uchun ruxsat kerak: System Settings → Privacy & Security → Accessibility → FocusGate'ni yoqing.", "Permission needed to see sites: System Settings → Privacy & Security → Accessibility → turn on FocusGate.", "Нужно разрешение, чтобы видеть сайты: Системные настройки → Конфиденциальность и безопасность → Универсальный доступ → включите FocusGate."},
	"mac_ax_menu":     {"⚠️ Ruxsat berish (Accessibility)", "⚠️ Grant permission (Accessibility)", "⚠️ Дать разрешение (Универсальный доступ)"},
	"wayland":         {"Bu Wayland muhitida ilovalar vaqti hisoblanmaydi (bloklash ishlaydi). GNOME, KDE, Sway yoki Hyprland'da, yoki \"Xorg\" sessiyasida hisoblanadi.", "App time isn't tracked in this Wayland desktop (blocking works). It is tracked in GNOME, KDE, Sway and Hyprland, or in an \"Xorg\" session.", "В этой среде Wayland время приложений не считается (блокировка работает). Считается в GNOME, KDE, Sway и Hyprland или в сессии «Xorg»."},
	"gnome_ask":       {"GNOME'da qaysi oyna ochiqligini bilish uchun FocusGate kichik GNOME kengaytmasini o'rnatadi. Usiz ilovalar vaqti hisoblanmaydi. O'rnatilsinmi?", "To see which window is open in GNOME, FocusGate installs a small GNOME extension. Without it app time isn't tracked. Install it?", "Чтобы видеть, какое окно открыто в GNOME, FocusGate установит небольшое расширение GNOME. Без него время приложений не считается. Установить?"},
	"gnome_relogin":   {"GNOME kengaytmasi tayyor. Vaqt hisobi boshlanishi uchun tizimdan chiqib, qayta kiring.", "The GNOME extension is ready. Log out and back in to start counting time.", "Расширение GNOME готово. Выйдите из системы и войдите снова, чтобы начать учёт времени."},
	"u_h":             {"soat", "h", "ч"},
	"u_m":             {"daq", "min", "мин"},
	"u_s":             {"s", "s", "с"},
}

var (
	langMu   sync.Mutex
	curLang  = ""
	osLangFn func() string // Windows tili (win.go)
)

// Lang — joriy til: config.lang → Windows tili → ingliz.
func Lang() string {
	langMu.Lock()
	defer langMu.Unlock()
	if curLang != "" {
		return curLang
	}
	if osLangFn != nil {
		if l := osLangFn(); l != "" {
			return l
		}
	}
	return "en"
}

func SetLang(l string) bool {
	l = strings.ToLower(strings.TrimSpace(l))
	if l != "uz" && l != "en" && l != "ru" {
		return false
	}
	langMu.Lock()
	defer langMu.Unlock()
	changed := curLang != l
	curLang = l
	return changed
}

// Tr — tarjima; %s o'rinlariga args qo'yiladi.
func Tr(key string, args ...string) string {
	v, ok := tr[key]
	if !ok {
		return key
	}
	i := 1
	switch Lang() {
	case "uz":
		i = 0
	case "ru":
		i = 2
	}
	s := v[i]
	for _, a := range args {
		s = strings.Replace(s, "%s", a, 1)
	}
	return s
}

// FmtDur — "1 soat 5 daq" / "1 h 5 min" / "1 ч 5 мин".
func FmtDur(sec int) string {
	h, m := sec/3600, (sec%3600)/60
	if h > 0 {
		if m > 0 {
			return itoa(h) + " " + Tr("u_h") + " " + itoa(m) + " " + Tr("u_m")
		}
		return itoa(h) + " " + Tr("u_h")
	}
	if m > 0 {
		return itoa(m) + " " + Tr("u_m")
	}
	return itoa(sec) + " " + Tr("u_s")
}
