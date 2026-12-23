// FocusGate — admin panel. Himoya shu faylda emas, bazada: har bir so'rov _fg_admin() bilan tekshiriladi (supabase/schema.sql).
(function () {
  'use strict';
  var L = _cl, $ = function (id) { return document.getElementById(id); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var A = { tab: /^#(home|users|feedback|errors|news|admins)$/.test(location.hash) ? location.hash.slice(1) : 'home', desk: null, all: false, st: 'load', days: 30, m: 0, d: null, u: null, acc: null, q: '', sort: 'new', off: 0, uid: null, at: 0, latest: {}, err: '' };
  function num(n) { return Math.round(+n || 0).toString().replace(/\B(?=(\d{3})+$)/g, ' '); }
  function dur(m) { m = Math.round(+m || 0); if (m < 60) return m + ' ' + L('daq', 'min', 'мин'); var h = Math.floor(m / 60), r = m % 60; return num(h) + ' ' + L('soat', 'h', 'ч') + (h < 100 && r ? ' ' + r + ' ' + L('daq', 'min', 'мин') : ''); }
  var MON = { uz: 'yan fev mar apr may iyn iyl avg sen okt noy dek', en: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec', ru: 'янв фев мар апр мая июн июл авг сен окт ноя дек' };
  function day(s) { var p = String(s).slice(0, 10).split('-'), m = MON[LANG].split(' ')[+p[1] - 1]; return LANG === 'en' ? m + ' ' + +p[2] : +p[2] + ' ' + m; }
  function local(ts) { var d = new Date(ts); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function ago(ts) {
    if (!ts) return '—'; var s = (Date.now() - new Date(ts)) / 1000;
    if (s < 180) return L('hozir', 'now', 'сейчас'); if (s < 3600) return Math.round(s / 60) + ' ' + L('daq oldin', 'min ago', 'мин назад'); if (s < 86400) return Math.round(s / 3600) + ' ' + L('soat oldin', 'h ago', 'ч назад');
    return s < 30 * 86400 ? Math.round(s / 86400) + ' ' + L('kun oldin', 'd ago', 'дн назад') : day(local(ts));
  }
  // [nom, izoh, ko'rinish, joriy, oldingi]
  function metrics() {
    var d = A.d, s = d.series, sum = function (i) { return s.reduce(function (a, x) { return a + +x[i]; }, 0); }, p = d.prev || [];
    return [
      [L('Faol foydalanuvchilar', 'Active users', 'Активные пользователи'), num, d.active.cur, d.active.prev],
      [L('Yangi akkauntlar', 'New accounts', 'Новые аккаунты'), num, sum(2), +p[0]],
      [L('Ekran vaqti', 'Screen time', 'Экранное время'), dur, sum(3), +p[1]],
      [L('Fokus vaqti', 'Focus time', 'Время фокуса'), dur, sum(4), +p[2]],
      [L('Bloklashlar', 'Blocks', 'Блокировки'), num, sum(5), +p[3]]];
  }
  function delta(c, p) { if (!p) return '<small>' + E(L('oldingi davrda yo\'q', 'none in the period before', 'раньше не было')) + '</small>'; var x = Math.round((c - p) / p * 100); return '<small class="' + (x > 0 ? 'up' : x < 0 ? 'down' : '') + '">' + (x > 0 ? '↑ ' : x < 0 ? '↓ ' : '') + Math.abs(x) + '% ' + E(L('oldingi davrga', 'vs period before', 'к прошлому периоду')) + '</small>'; }
  // Ustunli grafik (bitta qator): [yorliq, qiymat]; ustun — sichqoncha va klaviatura uchun nishon
  function cols(list, f, name, every) {
    var raw = Math.max.apply(null, list.map(function (x) { return x[1]; }).concat([1])), u = f === dur && raw >= 60 ? 60 : 1, v = raw / u, st = Math.pow(10, Math.floor(Math.log10(v))), k = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].filter(function (n) { return n * st >= v; })[0], top = (f === num ? Math.max(2, 2 * Math.ceil(k * st / 2)) : Math.max(1, k * st)) * u;
    return '<div class="ch"><div class="ch-y" aria-hidden="true"><span>' + E(f(top)) + '</span><span>' + E(f(top / 2)) + '</span><span>0</span></div><div class="ch-b" role="group" aria-label="' + E(name) + '">' + list.map(function (x, i) {
      return '<button type="button" tabindex="' + (i === list.length - 1 ? 0 : -1) + '" data-tip="' + E(x[0]) + '" data-val="' + E(f(x[1])) + '" aria-label="' + E(x[0] + ': ' + f(x[1])) + '"><i style="height:' + (x[1] ? Math.max(1.5, x[1] / top * 100).toFixed(2) : 0) + '%"></i>' + ((x[2] ? i : list.length - 1 - i) % every === 0 ? '<span>' + E(x[2] || x[0]) + '</span>' : '') + '</button>';
    }).join('') + '</div></div>';
  }
  function bars(rows) { var mx = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1])); return '<ul class="hb">' + rows.map(function (r) { return '<li><span class="hb-n">' + (r.ic || '') + '<b>' + E(r.n) + '</b></span><span class="hb-t">' + E(r.t) + (r.s ? ' <small>' + E(r.s) + '</small>' : '') + '</span><i><u style="width:' + (r.v / mx * 100).toFixed(1) + '%"></u></i></li>'; }).join('') + '</ul>'; }
  function card(t, body, cls) { return '<section class="ad-c ' + (cls || '') + '"><h2>' + E(t) + '</h2>' + body + '</section>'; }
  function icon(id) { var b = (window.FG_ICONS || {})[id]; return b && b[1] ? '<i class="ad-ic" style="background:#' + E(b[0]) + '"><svg viewBox="0 0 24 24"><path fill="#fff" d="' + E(b[1]) + '"/></svg></i>' : '<i class="ad-ic no"></i>'; }
  function people(n) { return n + ' ' + L('kishi', n === 1 ? 'user' : 'users', 'чел.'); }

  function statsHtml() {
    var d = A.d, M = metrics(), m = M[A.m], ev = A.days > 60 ? 15 : A.days > 10 ? 5 : 1;
    var list = d.series.map(function (x) { return [day(x[0]), +x[A.m + 1]]; });
    var DV = { win: 'Windows', mac: 'Mac', linux: 'Linux', ext: L('Kengaytma', 'Extension', 'Расширение'), phone: L('Telefon', 'Phone', 'Телефон'), pc: L('Kompyuter', 'Computer', 'Компьютер') };
    var old = function (r) { var l = r[0] === 'ext' ? A.latest.ext : r[0] === 'mac' ? A.latest.mac && A.latest.mac.version : r[0] === 'phone' ? '' : A.latest.version; return l && l !== r[1]; };
    var F = d.funnel, FN = [L('Ro\'yxatdan o\'tdi', 'Signed up', 'Зарегистрировались'), L('Qurilma uladi', 'Connected a device', 'Подключили устройство'), L('Limit qo\'ydi', 'Set a limit', 'Поставили лимит'), L('Oxirgi 7 kunda faol', 'Active in the last 7 days', 'Активны за 7 дней')];
    var ft = d.features, FT = [['focus', L('Fokus sessiyasi', 'Focus session', 'Сессия фокуса')], ['pomo', L('Pomodoro', 'Pomodoro', 'Помодоро')], ['earn', L('Vaqt ishlab olish', 'Earn time', 'Заработать время')], ['calendar', L('Kalendar', 'Calendar', 'Календарь')], ['strict', L('Qat\'iy rejim', 'Strict mode', 'Строгий режим')], ['friends', L('Do\'stlar', 'Friends', 'Друзья')], ['telegram', 'Telegram'], ['invited', L('Taklif bilan kelgan', 'Joined by invite', 'Пришли по приглашению')], ['family', L('Ota-ona nazorati', 'Parental control', 'Родительский контроль')], ['rooms', L('Fokus xonasi (2 kun)', 'Focus rooms (2 days)', 'Комнаты фокуса (2 дня)')]];
    return '<div class="ad-band"><div class="ad-m" role="tablist">' + M.map(function (x, i) { return '<button type="button" role="tab" aria-selected="' + (i === A.m) + '" data-m="' + i + '"><span>' + E(x[0]) + '</span><b>' + E(x[1](x[2])) + '</b>' + delta(x[2], x[3]) + '</button>'; }).join('') + '</div>' +
      '<div class="ad-main"><h2>' + E(m[0]) + ' <small>' + E(L('kunlar bo\'yicha', 'by day', 'по дням')) + '</small></h2>' + cols(list, m[1], m[0], ev) +
      '<details><summary>' + E(L('Jadval ko\'rinishi', 'Show as table', 'Показать таблицей')) + '</summary><div class="ad-tw"><table><thead><tr><th>' + E(L('Kun', 'Day', 'День')) + '</th>' + M.map(function (x) { return '<th>' + E(x[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' + d.series.slice().reverse().map(function (x) { return '<tr><td>' + E(day(x[0])) + '</td>' + M.map(function (y, i) { return '<td>' + E(y[1](x[i + 1])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></details></div></div>' +
      '<div class="ad-g">' +
      card(L('Eng ko\'p ishlatilgan ilova va saytlar', 'Most used apps and sites', 'Самые используемые приложения и сайты'), d.apps.length ? bars(d.apps.map(function (x) { return { n: x[1] || x[0].replace(/^site:|\.exe$/g, ''), v: +x[3], t: dur(x[3]), s: people(x[2]), ic: icon(x[0]) }; })) : none(), 'tall') +
      card(L('Soatlar bo\'yicha', 'By hour', 'По часам'), cols((d.hours.length ? d.hours : Array(24).fill(0)).map(function (v, h) { return [('0' + h).slice(-2) + ':00–' + ('0' + (h + 1)).slice(-2) + ':00', +v, String(h)]; }), dur, L('Soatlar bo\'yicha', 'By hour', 'По часам'), 4)) +
      card(L('Foydalanuvchi yo\'li', 'User path', 'Путь пользователя'), bars(F.map(function (v, i) { return { n: FN[i], v: v, t: num(v), s: F[0] ? Math.round(v / F[0] * 100) + '%' : '' }; }))) +
      card(L('Qurilmalar va versiyalar', 'Devices and versions', 'Устройства и версии'), d.devices.length ? '<div class="ad-tw"><table><thead><tr><th>' + E(L('Turi', 'Type', 'Тип')) + '</th><th>' + E(L('Versiya', 'Version', 'Версия')) + '</th><th>' + E(L('Soni', 'Count', 'Кол-во')) + '</th><th>' + E(L('Onlayn', 'Online', 'Онлайн')) + '</th></tr></thead><tbody>' + d.devices.map(function (r) { return '<tr><td>' + E(DV[r[0]] || r[0]) + '</td><td>' + E(r[1]) + (old(r) ? ' <em>' + E(L('eski', 'old', 'старая')) + '</em>' : '') + '</td><td>' + num(r[2]) + '</td><td>' + num(r[3]) + '</td></tr>'; }).join('') + '</tbody></table></div>' : none()) +
      card(L('Imkoniyatlardan foydalanish', 'Feature use', 'Использование функций'), bars(FT.map(function (x) { return { n: x[1], v: +ft[x[0]] || 0, t: people(+ft[x[0]] || 0) }; }))) + '</div>';
  }
  function none() { return '<p class="ad-no">' + E(L('Hali ma\'lumot yo\'q', 'No data yet', 'Данных пока нет')) + '</p>'; }
  function usersHtml() {
    var u = A.u; if (!u) return none();
    var th = function (k, t) { return '<th' + (k ? ' aria-sort="' + (A.sort === k ? 'descending' : 'none') + '"' : '') + '>' + (k ? '<button type="button" data-sort="' + k + '">' + E(t) + (A.sort === k ? ' ↓' : '') + '</button>' : E(t)) + '</th>'; };
    return (u.rows.length ? '<div class="ad-tw"><table class="ad-u"><thead><tr>' + th('', L('Foydalanuvchi', 'User', 'Пользователь')) + th('new', L('Ro\'yxatdan o\'tgan', 'Joined', 'Регистрация')) + th('seen', L('Oxirgi faollik', 'Last seen', 'Активность')) + th('', L('Qurilma', 'Devices', 'Устройства')) + th('', L('Limit', 'Limits', 'Лимиты')) + th('time', L('7 kunlik vaqt', 'Time, 7 days', 'Время, 7 дней')) + '</tr></thead><tbody>' +
      u.rows.map(function (r) { var on = r.seen && Date.now() - new Date(r.seen) < 180000; return '<tr><td><b>' + E(r.name || '—') + '</b><small>' + E(r.email || '') + '</small></td><td>' + E(day(local(r.created))) + '</td><td>' + (on ? '<i class="ad-dot"></i>' : '') + E(ago(r.seen)) + '</td><td>' + r.dev + '</td><td>' + r.lim + '</td><td>' + E(dur(r.min)) + '</td></tr>'; }).join('') + '</tbody></table></div>' : none()) +
      (u.total > 25 ? '<div class="ad-pg"><button type="button" class="btn" data-off="-25"' + (A.off ? '' : ' disabled') + '>' + E(L('Oldingi', 'Previous', 'Назад')) + '</button><span>' + (A.off + 1) + '–' + Math.min(u.total, A.off + 25) + ' / ' + num(u.total) + '</span><button type="button" class="btn" data-off="25"' + (A.off + 25 < u.total ? '' : ' disabled') + '>' + E(L('Keyingi', 'Next', 'Дальше')) + '</button></div>' : '');
  }
  function accHtml() {
    return '<p class="ad-p">' + E(L('Ro\'yxatdagi odam avval saytda shu email bilan akkaunt ochadi, keyin siz tasdiqlaysiz. Emailni begona odam ham yozishi mumkin, shuning uchun tasdiqlashdan oldin o\'zidan so\'rang.', 'A person on the list first creates an account with this email, then you confirm it. Anyone can type an email, so ask the person before you confirm.', 'Человек из списка сначала создаёт аккаунт с этим email, потом вы подтверждаете. Email может ввести и посторонний, поэтому сначала спросите самого человека.')) + '</p><ul class="ad-a">' +
      (A.acc || []).map(function (a) { return '<li><span><b>' + E(a.email) + '</b><small>' + E(a.st === 'ok' ? (a.me ? L('Siz', 'You', 'Вы') : a.name || '') : a.st === 'wait' ? L('Akkaunt ochgan: ', 'Account created: ', 'Аккаунт создан: ') + day(local(a.created)) + ', ' + new Date(a.created).toTimeString().slice(0, 5) + ' · ' + (a.name || '') + (a.g ? ' · ' + L('Google tasdiqlagan', 'verified by Google', 'подтверждён Google') : '') : L('Hali akkaunt ochmagan', 'No account yet', 'Аккаунта пока нет')) + '</small></span>' +
        (a.st === 'ok' ? '<em class="ok">' + E(L('Ruxsat bor', 'Has access', 'Есть доступ')) + '</em>' : a.st === 'wait' ? '<button type="button" class="btn primary" data-ok="' + E(a.email) + '">' + E(L('Tasdiqlash', 'Confirm', 'Подтвердить')) + '</button>' : '') + '</li>'; }).join('') + '</ul>';
  }
  function whenTxt(t) { return day(local(t)) + ', ' + new Date(t).toTimeString().slice(0, 5); }
  function feedHtml() {
    var K = { bug: L('Xato', 'Problem', 'Ошибка'), idea: L('Taklif', 'Idea', 'Идея'), other: L('Boshqa', 'Other', 'Другое') }, l = A.desk.feedback;
    return l.length ? '<ul class="ad-l">' + l.map(function (f) { var c = f.ctx || {}; return '<li' + (f.done ? ' class="done"' : '') + '><div class="ad-lh"><b>' + E(K[f.kind]) + '</b><span>' + E((f.name || '—') + ' · ' + f.email + ' · ' + whenTxt(f.at)) + '</span></div><p>' + E(f.body) + '</p><small>' + E([c.v && 'v' + c.v, c.b, c.dev].filter(Boolean).join(' · ')) + '</small>' +
      (f.reply ? '<p class="ad-re"><b>' + E(L('Javobingiz', 'Your reply', 'Ваш ответ')) + (f.seen ? ' · ' + E(L('o\'qildi', 'read', 'прочитано')) : '') + '</b>' + E(f.reply) + '</p>' : '') +
      '<div class="ad-la"><button type="button" class="btn" data-re="' + f.id + '">' + E(f.reply ? L('Boshqa javob', 'Reply again', 'Ответить ещё') : L('Javob yozish', 'Reply', 'Ответить')) + '</button><button type="button" class="btn" data-act="feedback_done" data-id="' + f.id + '" data-on="' + (f.done ? '' : '1') + '">' + E(f.done ? L('Qayta ochish', 'Reopen', 'Открыть снова') : L('Ko\'rib chiqildi', 'Mark as done', 'Готово')) + '</button></div></li>'; }).join('') + '</ul>' : '<p class="ad-no">' + E(L('Hali fikr yo\'q. Foydalanuvchilar akkaunt menyusidan yuboradi.', 'No feedback yet. People send it from the account menu.', 'Отзывов пока нет. Их отправляют из меню аккаунта.')) + '</p>';
  }
  function errHtml() {
    var SR = { site: L('Sayt', 'Site', 'Сайт'), pc: L('Dastur', 'App', 'Программа'), ext: L('Kengaytma', 'Extension', 'Расширение') }, l = A.desk.errors;
    return l.length ? '<ul class="ad-l">' + l.map(function (e) { return '<li' + (e.done ? ' class="done"' : '') + '><div class="ad-lh"><b>' + E(SR[e.src] + ' ' + e.ver) + '</b><span>' + E(num(e.n) + ' ' + L('marta', e.n === 1 ? 'time' : 'times', 'раз') + ' · ' + people(e.users) + ' · ' + L('oxirgisi ', 'last ', 'последний раз ') + whenTxt(e.last) + (e.os ? ' · ' + e.os : '')) + '</span></div><p class="ad-er">' + E(e.msg) + '</p>' + (e.stack ? '<details><summary>' + E(L('Kod qatorlari', 'Stack trace', 'Стек')) + '</summary><pre>' + E(e.stack) + '</pre></details>' : '') +
      '<div class="ad-la"><button type="button" class="btn" data-act="error_done" data-id="' + e.id + '" data-on="' + (e.done ? '' : '1') + '">' + E(e.done ? L('Qayta ochish', 'Reopen', 'Открыть снова') : L('Tuzatildi', 'Mark as fixed', 'Исправлено')) + '</button></div></li>'; }).join('') + '</ul>' : '<p class="ad-no">' + E(L('Xato yo\'q. Sayt, dastur yoki kengaytma buzilsa, shu yerda o\'zi chiqadi.', 'No errors. If the site, app or extension breaks, it shows up here by itself.', 'Ошибок нет. Если сайт, программа или расширение сломается, это появится здесь само.')) + '</p>';
  }
  function newsHtml() {
    return '<form class="ad-n" id="nf" novalidate>' + [['uz', 'O\'zbekcha'], ['en', 'English'], ['ru', 'Русский']].map(function (x) { return '<label>' + x[1] + (x[0] === 'uz' ? '' : ' <small>' + E(L('ixtiyoriy', 'optional', 'необязательно')) + '</small>') + '<textarea name="' + x[0] + '" maxlength="400" rows="3"></textarea></label>'; }).join('') +
      '<label>' + E(L('Havola', 'Link', 'Ссылка')) + ' <small>' + E(L('ixtiyoriy', 'optional', 'необязательно')) + '</small><input name="link" type="url" placeholder="https://"></label><label>' + E(L('Necha kun ko\'rinsin', 'Show for', 'Показывать')) + '<select name="days">' + [1, 3, 7, 14, 30].map(function (n) { return '<option' + (n === 7 ? ' selected' : '') + ' value="' + n + '">' + n + ' ' + E(L('kun', n === 1 ? 'day' : 'days', 'дн.')) + '</option>'; }).join('') + '</select></label><button class="btn primary" type="submit">' + E(L('Hammaga yuborish', 'Send to everyone', 'Отправить всем')) + '</button></form>' +
      (A.desk.news.length ? '<ul class="ad-l">' + A.desk.news.map(function (n) { return '<li' + (n.live ? '' : ' class="done"') + '><div class="ad-lh"><b>' + E(n.live ? L('Ko\'rinib turibdi', 'Showing', 'Показывается') : L('Tugagan', 'Ended', 'Завершено')) + '</b><span>' + E(whenTxt(n.at) + ' → ' + whenTxt(n.until)) + '</span></div><p>' + E(n.uz) + '</p>' + (n.link ? '<small>' + E(n.link) + '</small>' : '') + (n.live ? '<div class="ad-la"><button type="button" class="btn" data-act="news_stop" data-id="' + n.id + '">' + E(L('To\'xtatish', 'Stop', 'Остановить')) + '</button></div>' : '') + '</li>'; }).join('') + '</ul>' : '');
  }
  function gateMsg(t, p, btn) { return '<div class="ad-msg"><h1>' + E(t) + '</h1><p>' + E(p) + '</p>' + (btn || '<a class="btn primary" href="./">' + E(L('Saytga qaytish', 'Back to the site', 'Вернуться на сайт')) + '</a>') + '</div>'; }
  function draw(quietDraw) {
    document.documentElement.lang = LANG; $('lang').value = LANG; $('back').textContent = L('Ilovaga', 'Open app', 'В приложение');
    var lt = document.documentElement.dataset.theme === 'light'; $('theme').innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' + (lt ? '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>') + '</svg>'; $('theme').setAttribute('aria-label', L('Mavzu', 'Theme', 'Тема'));
    var m = $('adm');
    if (A.st === 'load') { m.innerHTML = '<div class="ad-msg"><p>' + E(L('Yuklanmoqda…', 'Loading…', 'Загрузка…')) + '</p></div>'; return; }
    if (A.st === 'guest') { m.innerHTML = gateMsg('Admin', L('Davom etish uchun akkauntingizga kiring.', 'Sign in to continue.', 'Войдите в аккаунт, чтобы продолжить.'), '<button type="button" class="btn primary" data-login>' + E(L('Kirish', 'Sign in', 'Войти')) + '</button>'); return; }
    if (A.st === 'none') { m.innerHTML = gateMsg(L('Ruxsat yo\'q', 'No access', 'Нет доступа'), L('Bu sahifa faqat adminlar uchun.', 'This page is for admins only.', 'Эта страница только для администраторов.')); return; }
    if (A.st === 'pending') { m.innerHTML = gateMsg(L('Tasdiqlash kutilmoqda', 'Waiting for approval', 'Ожидает подтверждения'), L('Emailingiz ro\'yxatda bor. Boshqa admin shu sahifaning pastidagi «Adminlar» bo\'limida sizni tasdiqlashi kerak.', 'Your email is on the list. Another admin has to confirm you in “Admins” at the bottom of this page.', 'Ваш email есть в списке. Другой администратор должен подтвердить вас в разделе «Администраторы» внизу этой страницы.'), '<button type="button" class="btn primary" data-again>' + E(L('Qayta tekshirish', 'Check again', 'Проверить снова')) + '</button>'); return; }
    if (A.st === 'err' || !A.d) { m.innerHTML = gateMsg(L('Yuklab bo\'lmadi', 'Could not load', 'Не удалось загрузить'), A.err || '', '<button type="button" class="btn primary" data-again>' + E(L('Qayta urinish', 'Try again', 'Повторить')) + '</button>'); return; }
    if (quietDraw && A.tab === 'news') return; // yozilayotgan e'lon o'chib ketmasin
    var q = document.activeElement && document.activeElement.id === 'uq' ? document.activeElement.selectionStart : -1, op = m.querySelector('details[open]');
    m.innerHTML = '<div class="ad-h"><div><h1>' + num(A.d.users) + ' <span>' + E(L('foydalanuvchi', A.d.users === 1 ? 'user' : 'users', 'польз.')) + '</span></h1><p><i class="ad-dot' + (A.d.online ? '' : ' off') + '"></i>' + E(L('Hozir onlayn: ' + people(A.d.online_users) + ', ' + A.d.online + ' qurilma', 'Online now: ' + people(A.d.online_users) + ', ' + A.d.online + ' devices', 'Сейчас онлайн: ' + people(A.d.online_users) + ', устройств: ' + A.d.online)) + '</p></div>' +
      (A.tab !== 'home' ? '' : '<div class="ad-f"><div class="ad-seg">' + [7, 30, 90].map(function (n) { return '<button type="button" aria-pressed="' + (n === A.days) + '" data-days="' + n + '">' + n + ' ' + E(L('kun', 'days', 'дн.')) + '</button>'; }).join('') + '</div><small>' + E(L('Har 30 soniyada yangilanadi', 'Updates every 30 seconds', 'Обновляется каждые 30 секунд')) + '</small></div>') + '</div>' +
      '<nav class="ad-t">' + [['home', L('Umumiy', 'Overview', 'Обзор')], ['users', L('Foydalanuvchilar', 'Users', 'Пользователи')], ['feedback', L('Fikrlar', 'Feedback', 'Отзывы'), A.desk.open.feedback], ['errors', L('Xatolar', 'Errors', 'Ошибки'), A.desk.open.errors], ['news', L('E\'lonlar', 'Announcements', 'Объявления')], ['admins', L('Adminlar', 'Admins', 'Администраторы'), (A.acc || []).filter(function (a) { return a.st === 'wait'; }).length]].map(function (t) { return '<button type="button" data-tab="' + t[0] + '"' + (t[0] === A.tab ? ' aria-current="page"' : '') + '>' + E(t[1]) + (t[2] ? ' <em>' + num(t[2]) + '</em>' : '') + '</button>'; }).join('') + '</nav>' +
      (A.tab === 'home' ? statsHtml() : A.tab === 'feedback' ? card(L('Fikrlar', 'Feedback', 'Отзывы'), feedHtml()) : A.tab === 'errors' ? card(L('Xatolar', 'Errors', 'Ошибки'), errHtml()) : A.tab === 'news' ? card(L('E\'lon yuborish', 'Send an announcement', 'Отправить объявление'), newsHtml()) : A.tab === 'users' ?
      '<section class="ad-c"><div class="ad-uh"><h2>' + E(L('Foydalanuvchilar', 'Users', 'Пользователи')) + '</h2><input id="uq" type="search" value="' + E(A.q) + '" placeholder="' + E(L('Ism yoki email', 'Name or email', 'Имя или email')) + '" aria-label="' + E(L('Qidirish', 'Search', 'Поиск')) + '"></div><div id="users">' + usersHtml() + '</div></section>' :
      card(L('Adminlar', 'Admins', 'Администраторы'), accHtml()));
    if (op) m.querySelector('details').open = true;
    if (q >= 0) { $('uq').focus(); $('uq').setSelectionRange(q, q); }
  }

  async function users() { var k = [A.q, A.sort, A.off].join('|'), r = await supabase.rpc('fg_admin_users', { p_q: A.q, p_sort: A.sort, p_off: A.off }); if (!r.error && k === [A.q, A.sort, A.off].join('|')) { A.u = r.data; if ($('users')) $('users').innerHTML = usersHtml(); } }
  async function load(quiet) {
    var uid = A.uid, days = A.days; if (!uid) { A.st = 'guest'; draw(); return; }
    if (A.st !== 'ok') { var me = await supabase.rpc('fg_admin_me'); if (uid !== A.uid) return; if (me.error) { A.st = 'err'; A.err = me.error.message; draw(); return; } if (me.data !== 'ok') { A.st = me.data; draw(); return; } }
    if (!quiet) $('adm').classList.add('busy');
    var r = await Promise.all([supabase.rpc('fg_admin_stats', { p_days: days }), supabase.rpc('fg_admin_users', { p_q: A.q, p_sort: A.sort, p_off: A.off }), supabase.rpc('fg_admin_access'), supabase.rpc('fg_admin_desk'), fetch('downloads/version.json', { cache: 'no-cache' }).then(function (x) { return x.json(); }).catch(function () { return {}; })]);
    if (uid !== A.uid || days !== A.days) return;
    $('adm').classList.remove('busy');
    var bad = r[0].error || r[1].error || r[2].error || r[3].error;
    if (bad) { if (A.d && quiet) return; if (bad.code === '42501') { A.st = 'none'; A.d = null; } else { A.st = 'err'; A.err = bad.message; } draw(); return; }
    A.st = 'ok'; A.d = r[0].data; A.u = r[1].data; A.acc = r[2].data; A.desk = r[3].data; A.latest = r[4]; A.at = Date.now(); hideTip(); if (quiet && document.querySelector('dialog[open], details[open] pre')) return; draw(quiet);
  }
  function hideTip() { $('tip').hidden = true; }
  function tip(b) { var t = $('tip'), r = b.getBoundingClientRect(); t.textContent = ''; var v = document.createElement('b'), n = document.createElement('span'); v.textContent = b.dataset.val; n.textContent = b.dataset.tip; t.append(v, n); t.hidden = false; var h = b.querySelector('i').getBoundingClientRect(); t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px'; t.style.top = Math.max(8, h.top - t.offsetHeight - 8) + 'px'; }
  document.addEventListener('pointerover', function (e) { var b = e.target.closest && e.target.closest('[data-tip]'); if (b) tip(b); else hideTip(); });
  document.addEventListener('focusin', function (e) { if (e.target.dataset && e.target.dataset.tip) tip(e.target); }); document.addEventListener('focusout', hideTip); window.addEventListener('scroll', hideTip, true);
  document.addEventListener('keydown', function (e) { var b = e.target; if (!b.dataset || !b.dataset.tip) return; var n = e.key === 'ArrowRight' ? b.nextElementSibling : e.key === 'ArrowLeft' ? b.previousElementSibling : null; if (n) { e.preventDefault(); b.tabIndex = -1; n.tabIndex = 0; n.focus(); } });
  var qt = 0;
  document.addEventListener('input', function (e) { if (e.target.id !== 'uq') return; A.q = e.target.value; A.off = 0; clearTimeout(qt); qt = setTimeout(users, 250); });
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) return; var d = b.dataset;
    if (d.days) { A.days = +d.days; document.querySelectorAll('[data-days]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); load(); }
    else if (d.m && b.getAttribute('role') === 'tab') { A.m = +d.m; draw(); document.querySelector('[role=tab][data-m="' + A.m + '"]').focus({ preventScroll: true }); }
    else if (d.tab) { A.tab = d.tab; history.replaceState(null, '', '#' + d.tab); draw(); }
    else if (d.act) { b.disabled = true; var ar = await supabase.rpc('fg_admin_act', { p_act: d.act, p_id: +d.id, p: { on: !!d.on } }); if (ar.error) toast(ar.error.message); await deskLoad(); }
    else if (d.re) reply(+d.re);
    else if (d.sort) { A.sort = d.sort; A.off = 0; users(); } else if (d.off) { A.off = Math.max(0, A.off + +d.off); users(); }
    else if ('login' in d) FGApp.openAuth('login'); else if ('again' in d) { A.st = 'load'; draw(); load(); }
    else if (d.ok) { if (!confirm(L(d.ok + ' adminlikka tasdiqlansinmi? U barcha foydalanuvchilar ro\'yxatini ko\'radi.', 'Give ' + d.ok + ' admin access? They will see the list of all users.', 'Дать ' + d.ok + ' доступ администратора? Он увидит список всех пользователей.'))) return; b.disabled = true; var r = await supabase.rpc('fg_admin_approve', { p_email: d.ok }); toast(r.data ? L('Tasdiqlandi', 'Confirmed', 'Подтверждено') : L('Bajarib bo\'lmadi', 'That didn\'t work', 'Не получилось')); load(true); }
  });
  async function deskLoad() { var r = await supabase.rpc('fg_admin_desk'); if (!r.error) { A.desk = r.data; draw(); } }
  function reply(id) {
    var f = A.desk.feedback.filter(function (x) { return x.id === id; })[0], dl = FGApp.dialog(L('Javob', 'Reply', 'Ответ'), '<p>' + E(f.body.slice(0, 300)) + '</p><form novalidate><label>' + E(L('Foydalanuvchi buni saytda ko\'radi', 'The user sees this on the site', 'Пользователь увидит это на сайте')) + '<textarea name="t" rows="4" maxlength="1000"></textarea></label>' + FGApp.submit(L('Yuborish', 'Send', 'Отправить')) + '</form>');
    dl.querySelector('textarea').focus();
    FGApp.onSubmit(dl, async function (v) { if (!v.t) return L('Javob yozing', 'Write a reply', 'Напишите ответ'); var r = await supabase.rpc('fg_admin_act', { p_act: 'reply', p_id: id, p: { text: v.t } }); if (r.error) return r.error.message; dl.close(); toast(L('Yuborildi', 'Sent', 'Отправлено')); deskLoad(); });
  }
  document.addEventListener('submit', async function (e) {
    if (e.target.id !== 'nf') return; e.preventDefault(); var v = {}; ['uz', 'en', 'ru', 'link', 'days'].forEach(function (k) { v[k] = e.target.elements[k].value.trim(); });
    if (v.uz.length < 3) { toast(L('O\'zbekcha matnni yozing', 'Write the Uzbek text', 'Напишите текст на узбекском')); return; }
    if (v.link && !/^https:\/\/[^\s"<>]+$/.test(v.link)) { toast(L('Havola https:// bilan boshlansin', 'The link must start with https://', 'Ссылка должна начинаться с https://')); return; }
    if (!confirm(L('E\'lon hamma foydalanuvchiga ko\'rinadi. Yuborilsinmi?', 'Everyone will see this announcement. Send it?', 'Объявление увидят все пользователи. Отправить?'))) return;
    var b = e.target.querySelector('[type=submit]'); b.disabled = true; var r = await supabase.rpc('fg_admin_act', { p_act: 'news_add', p: v }); if (r.error) { b.disabled = false; toast(r.error.message); return; } toast(L('E\'lon yuborildi', 'Announcement sent', 'Объявление отправлено')); deskLoad();
  });
  $('lang').onchange = function () { LANG = this.value; lsSet('fgLang', LANG); draw(); };
  $('theme').onclick = function () { var t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; lsSet('fgTheme2', t); draw(); };
  draw();
  supabase.auth.onAuthStateChange(function (ev, s) { setTimeout(function () { var id = (s && s.user && s.user.id) || null; if (id === A.uid && A.st !== 'load') return; A.uid = id; S.cloudUserId = id; A.st = 'load'; A.d = A.u = A.acc = null; load(); }, 0); });
  setInterval(function () { if (A.st === 'ok' && !document.hidden) load(true); }, 30000);
})();
