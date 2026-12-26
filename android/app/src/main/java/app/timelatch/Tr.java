package app.timelatch;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Matnlar: o'zbek, ingliz, rus. Til saytda tanlanganidan (config.lang), bo'lmasa telefonnikidan olinadi. */
final class Tr {
    private Tr() {}
    static String lang = "";
    private static final Map<String, String[]> T = new HashMap<>();
    private static void t(String k, String uz, String en, String ru) { T.put(k, new String[]{uz, en, ru}); }
    static {
        t("ch_run", "Ishlab turibdi", "Running", "Работает");
        t("ch_alert", "Limit va eslatmalar", "Limits and reminders", "Лимиты и напоминания");
        t("run_t", "Bugun: %s", "Today: %s", "Сегодня: %s");
        t("run_b", "Limitlar ishlayapti", "Limits are on", "Лимиты работают");
        t("run_focus", "Fokus: %s qoldi", "Focus: %s left", "Фокус: осталось %s");
        t("run_perm", "Ruxsat yetishmayapti, bosing", "A permission is missing, tap here", "Не хватает разрешения, нажмите");
        t("run_pair", "Akkauntga kiring", "Sign in to your account", "Войдите в аккаунт");
        t("closed", "%s yopiq", "%s is closed", "%s закрыто");
        t("opens", "%s da ochiladi", "Opens at %s", "Откроется в %s");
        t("opens_tm", "Ertaga %s da ochiladi", "Opens tomorrow at %s", "Откроется завтра в %s");
        t("ok", "Tushunarli", "OK", "Понятно");
        t("open_app", "Limitni ko'rish", "See the limit", "Посмотреть лимит");
        t("mind_t", "%s ni ochasizmi?", "Open %s?", "Открыть %s?");
        t("mind_b", "Bir nafas oling. Rostdan ham kerakmi?", "Take a breath. Do you really need it?", "Сделайте вдох. Это правда нужно?");
        t("mind_y", "Ha, %s", "Yes, for %s", "Да, на %s");
        t("mind_n", "Yo'q, yopilsin", "No, close it", "Нет, закрыть");
        t("r_focus", "Fokus vaqti", "Focus time", "Время фокуса");
        t("r_always", "Doimiy blok", "Always blocked", "Всегда заблокировано");
        t("r_schedule", "Jadval: %s", "Schedule: %s", "Расписание: %s");
        t("r_daily", "Bugungi limit tugadi: %s", "Today's limit is used up: %s", "Лимит на сегодня исчерпан: %s");
        t("r_session", "Bir martalik vaqt tugadi", "Session time is up", "Время сессии вышло");
        t("r_mode", "Rejim: %s", "Mode: %s", "Режим: %s");
        t("r_allow", "Hozir faqat ruxsat etilgan ilovalar ochiladi", "Only allowed apps open right now", "Сейчас открываются только разрешённые приложения");
        t("r_break", "Majburiy tanaffus", "Mandatory break", "Обязательный перерыв");
        t("r_weekly", "Haftalik limit tugadi", "Weekly limit reached", "Недельный лимит исчерпан");
        t("r_opens", "Bugungi ochilishlar soni tugadi", "Today's opens are used up", "Открытия на сегодня закончились");
        t("r_total", "Umumiy ekran vaqti tugadi", "Total screen time is used up", "Общее экранное время исчерпано");
        t("r_keyword", "Taqiqlangan so'z", "Blocked keyword", "Запрещённое слово");
        t("r_adult", "Kattalar uchun sayt", "Adult site", "Сайт для взрослых");
        t("r_blocked", "Bloklangan", "Blocked", "Заблокировано");
        t("r_section", "Bu bo'lim yopilgan", "This section is blocked", "Этот раздел закрыт");
        t("warn_t", "%s: %s qoldi", "%s: %s left", "%s: осталось %s");
        t("warn_p", "%s: limitning %s ishlatildi", "%s: %s of the limit used", "%s: использовано %s лимита");
        t("warn_b", "Kunlik limit tez orada tugaydi.", "Your daily limit is almost up.", "Дневной лимит скоро закончится.");
        t("warn_l", "Bugun yana %s qoldi.", "%s left for today.", "На сегодня осталось %s.");
        t("break_t", "Tanaffus: %s", "Break: %s", "Перерыв: %s");
        t("break_b", "Uzoq ishlatdingiz. %s daqiqa dam oling.", "You've been on it a while. Take a %s-minute break.", "Долго без перерыва. Отдохните %s мин.");
        t("eye_t", "Ko'zlarga dam bering", "Rest your eyes", "Дайте глазам отдохнуть");
        t("eye_b", "20 soniya uzoqqa qarang.", "Look into the distance for 20 seconds.", "Посмотрите вдаль 20 секунд.");
        t("pomo_w", "Ish vaqti: %s daqiqa", "Time to work: %s min", "Время работать: %s мин");
        t("pomo_r", "%s-raund, jami %s ta", "Round %s of %s", "Раунд %s из %s");
        t("pomo_b", "Tanaffus: %s daqiqa", "Break: %s min", "Перерыв: %s мин");
        t("pomo_bb", "Turing, cho'ziling, uzoqqa qarang.", "Stand up, stretch, look into the distance.", "Встаньте, разомнитесь, посмотрите вдаль.");
        t("pomo_e", "Pomodoro tugadi", "Pomodoro finished", "Помодоро завершён");
        t("friend_t", "%s do'st bo'lmoqchi", "%s wants to be friends", "%s хочет добавить вас в друзья");
        t("friend_b", "Javob berish: Akkaunt → Do'stlar", "Reply in Account → Friends", "Ответить: Аккаунт → Друзья");
        t("agree", "Roziman, davom etish", "Agree and continue", "Согласен, продолжить");
        t("no", "Yo'q", "No", "Нет");
        t("d_usage_t", "Ilovalar vaqtini ko'rish", "See time spent in apps", "Видеть время в приложениях");
        t("d_usage_b", "Timelatch qaysi ilova qachon ochiq turganini o'qiydi. Bu vaqtni hisoblash va limit tugaganda ilovani yopish uchun kerak.\n\nIlova nomi va vaqti akkauntingizga yuboriladi, shunda telefon va kompyuter statistikasi bir joyda ko'rinadi. Ilova ichida nima qilganingiz o'qilmaydi. Ma'lumot sotilmaydi va reklamaga berilmaydi.\n\nKeyingi oynada Timelatch'ni topib yoqing.",
            "Timelatch reads which app is open and for how long. It needs this to count time and to close an app when its limit runs out.\n\nApp names and times are sent to your account so your phone and computer show up in one place. What you do inside apps is not read. Data is never sold or used for ads.\n\nOn the next screen, find Timelatch and turn it on.",
            "Timelatch видит, какое приложение открыто и как долго. Это нужно, чтобы считать время и закрывать приложение, когда лимит закончился.\n\nНазвания приложений и время отправляются в ваш аккаунт, чтобы телефон и компьютер были в одном месте. Что вы делаете внутри приложений, не читается. Данные не продаются и не идут в рекламу.\n\nНа следующем экране найдите Timelatch и включите.");
        t("d_site_t", "Brauzerdagi saytlarni ko'rish", "See websites in your browser", "Видеть сайты в браузере");
        t("d_site_b", "Timelatch maxsus imkoniyatlar (Accessibility) xizmatidan foydalanadi. U brauzerning manzil qatorini o'qiydi, shunda sayt vaqti hisoblanadi va bloklangan sayt yopiladi. YouTube va Instagram'da Shorts yoki Reels ochilganini ham shu orqali biladi.\n\nAkkauntingizga faqat sayt nomi va vaqti yuboriladi. To'liq manzil, sahifa matni, parol va yozishmalar yuborilmaydi va saqlanmaydi.\n\nBu ixtiyoriy: usiz ham ilovalar hisoblanadi va bloklanadi.",
            "Timelatch uses the Accessibility service. It reads the browser's address bar to count time on websites and close blocked ones. It also notices when Shorts or Reels are open in YouTube and Instagram.\n\nOnly the site name and time are sent to your account. Full addresses, page text, passwords and messages are never sent or stored.\n\nThis is optional: apps are tracked and blocked without it.",
            "Timelatch использует службу специальных возможностей (Accessibility). Она читает адресную строку браузера, чтобы считать время на сайтах и закрывать заблокированные. Также она замечает Shorts и Reels в YouTube и Instagram.\n\nВ аккаунт отправляются только название сайта и время. Полные адреса, текст страниц, пароли и переписка не отправляются и не хранятся.\n\nЭто необязательно: приложения учитываются и блокируются и без неё.");
        t("d_over_t", "Boshqa ilova ustidan ko'rinish", "Show over other apps", "Показывать поверх других приложений");
        t("d_over_b", "Limit tugaganda Timelatch o'sha ilova ustidan «yopiq» oynasini chiqaradi. Buning uchun shu ruxsat kerak.", "When a limit runs out, Timelatch shows a “closed” screen over that app. It needs this permission to do so.", "Когда лимит закончится, Timelatch покажет экран «закрыто» поверх приложения. Для этого нужно это разрешение.");
        t("d_ads_t", "Reklamani bloklash", "Block ads", "Блокировка рекламы");
        t("d_ads_b", "Telefon VPN ruxsatini so'raydi. Timelatch hech qanday serverga ulanmaydi: reklama manzillarini shu telefonning o'zida to'sadi, qolgan internet odatdagidek ishlaydi.\n\nBoshqa VPN yoqilgan bo'lsa, u o'chadi: telefonda bir vaqtda bitta VPN ishlaydi.",
            "Your phone will ask for VPN permission. Timelatch does not connect to any server: it stops ad addresses on this phone, and the rest of your internet works as usual.\n\nIf another VPN is on, it will turn off. A phone can run only one VPN at a time.",
            "Телефон запросит разрешение на VPN. Timelatch никуда не подключается: он останавливает рекламные адреса на самом телефоне, остальной интернет работает как обычно.\n\nЕсли включён другой VPN, он отключится: на телефоне работает только один VPN.");
        t("off_t", "Internet yo'q", "No internet", "Нет интернета");
        t("off_b", "Hisoblash va bloklash ishlayapti. Sahifa internet kelganda ochiladi.", "Tracking and blocking still work. This page opens once you are online.", "Учёт и блокировка работают. Страница откроется, когда появится интернет.");
        t("off_r", "Qayta urinish", "Try again", "Повторить");
        t("saved", "Yuklamalar papkasiga saqlandi: %s", "Saved to Downloads: %s", "Сохранено в Загрузки: %s");
        t("w_empty", "Hali vaqt yo'q", "No time yet", "Пока нет времени");
        t("h", "soat", "h", "ч"); t("m", "daq", "min", "мин"); t("s", "s", "s", "с");
    }

    static String cur() {
        if (!lang.isEmpty()) return lang;
        String l = Locale.getDefault().getLanguage();
        return l.equals("uz") || l.equals("ru") ? l : "en";
    }
    static String g(String k, String... a) {
        String[] v = T.get(k);
        if (v == null) return k;
        String s = v[cur().equals("uz") ? 0 : cur().equals("ru") ? 2 : 1];
        for (String x : a) { int i = s.indexOf("%s"); if (i >= 0) s = s.substring(0, i) + x + s.substring(i + 2); }
        return s;
    }
    static boolean has(String k) { return T.containsKey(k); }
    static String dur(int sec) {
        int h = sec / 3600, m = sec % 3600 / 60;
        if (h > 0) return h + " " + g("h") + (m > 0 ? " " + m + " " + g("m") : "");
        return m > 0 ? m + " " + g("m") : sec + " " + g("s");
    }
}
