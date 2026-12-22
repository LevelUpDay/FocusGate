// ============================================================
// FocusGate — qobiq: Supabase ulanishi, kirish/ro'yxatdan o'tish, til, mavzu, akkaunt menyusi, do'stlar, Telegram.
// Bo'limning o'zi — focusgate.js. U shu yerdagi global'lardan foydalanadi: S, save, toast, getLang, _cl, supabase, FGApp.
//
// Akkaunt va baza LevelUpDay bilan umumiy: bir xil login, bir xil qurilma va limitlar. Ikkala sayt bitta manzilda
// (levelupday.github.io) turgani uchun brauzerdagi sessiya ham umumiy — LevelUpDay'ga kirgan odam bu yerda ham kirgan bo'ladi.
// LevelUpDay'ning mahalliy holatiga (todolist_app_state) bu yerdan hech qachon YOZILMAYDI.
// ============================================================
var SB_URL = 'https://zzcvpenkevxlurgpjltz.supabase.co';
var SB_KEY = 'sb_publishable_KbjJQoICYY8BoIqeBw_OKQ_xTTk_yu8'; // ochiq (publishable) kalit — himoya RLS qoidalarida
var TG_BOT = 'LevelUpDayLoginBot', TG_BOT_ID = '8996608491';

// ---------- Til ----------
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function ludState() { try { return JSON.parse(lsGet('todolist_app_state') || 'null') || {}; } catch (e) { return {}; } }
var LANG = (function () {
  var ok = { uz: 1, en: 1, ru: 1 }, l = lsGet('fgLang');
  if (ok[l]) return l;
  l = (ludState().profile || {}).language; if (ok[l]) return l;
  l = (navigator.language || '').slice(0, 2); return ok[l] ? l : 'uz';
})();
function getLang() { return LANG; }
function _cl(uz, en, ru) { return LANG === 'ru' ? ru : LANG === 'en' ? en : uz; }

// ---------- Holat (akkaunt bo'yicha alohida saqlanadi) ----------
var S = { cloudLinked: false, cloudUserId: null, focusgate: {}, friends: null };
function stateKey() { return 'fgState_' + (S.cloudUserId || 'guest'); }
function save() { lsSet(stateKey(), JSON.stringify(S.focusgate || {})); }
function loadState() {
  var v = null; try { v = JSON.parse(lsGet(stateKey()) || 'null'); } catch (e) {}
  if (!v && S.cloudUserId) {
    // Birinchi ochilish: shu akkauntning LevelUpDay'da yig'ilgan fokus tarixi (faqat o'qiladi)
    var old = ludState(), f = old.cloudUserId === S.cloudUserId && old.focusgate;
    if (f) { v = {}; ['goodDays', 'rewarded', 'focusMin', 'focusDone', 'fhist', 'fblocks', 'chw'].forEach(function (k) { if (f[k] !== undefined) v[k] = f[k]; }); }
  }
  S.focusgate = v || {};
}

// ---------- Xabar ----------
var _toastT = 0;
function toast(msg) {
  var el = document.getElementById('toast'), dlg = document.querySelector('dialog[open]');
  (dlg || document.body).appendChild(el); // ochiq <dialog> ustida ham ko'rinsin
  el.textContent = msg; void el.offsetWidth; el.classList.add('show');
  clearTimeout(_toastT); _toastT = setTimeout(function () { el.classList.remove('show'); }, 3200);
}

// ---------- Supabase ----------
var supabase = window.supabase.createClient(SB_URL, SB_KEY, { global: { fetch: function (url, opts) {
  // FocusGate paroli: ishonchli qurilma tokeni (server triggerlari tekshiradi)
  if (S.cloudUserId && /\/rest\/v1\/(fg_|rpc\/fg_)/.test(String(url))) {
    var tok = lsGet('ludFgDev_' + S.cloudUserId);
    if (tok) { var h = new Headers((opts && opts.headers) || {}); h.set('x-fg-dev', tok); opts = Object.assign({}, opts, { headers: h }); }
  }
  return fetch(url, opts);
} } });

var FGApp = (function () {
  'use strict';
  var L = _cl, $ = function (id) { return document.getElementById(id); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function photo(u) { return /^https:\/\//.test(u || '') || /^data:image\//.test(u || '') ? u : ''; }
  var me = null; // { name, photo, email }
  var ready = false, HERE = location.origin + location.pathname;

  // ---------- Oyna ----------
  function dialog(title, html) {
    var old = document.querySelector('dialog.dlg'); if (old) old.close();
    var d = document.createElement('dialog'); d.className = 'dlg'; d.setAttribute('aria-label', title);
    d.innerHTML = '<div class="dlg-h"><h2>' + E(title) + '</h2><button type="button" class="dlg-x" aria-label="' + E(L('Yopish', 'Close', 'Закрыть')) + '">✕</button></div>' + html;
    d.querySelector('.dlg-x').onclick = function () { d.close(); };
    d.addEventListener('mousedown', function (e) { if (e.target === d && (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > d.offsetWidth || e.offsetY > d.offsetHeight)) d.close(); });
    d.addEventListener('close', function () { if (d.contains($('toast'))) document.body.appendChild($('toast')); d.remove(); });
    document.body.appendChild(d); d.showModal();
    return d;
  }
  function errText(e) {
    var m = String((e && ((e.code || '') + ' ' + (e.message || ''))) || e || '');
    if (/invalid.?(login|credentials)/i.test(m)) return L('Email yoki parol noto\'g\'ri', 'Wrong email or password', 'Неверный email или пароль');
    if (/already|registered|exists/i.test(m)) return L('Bu email bilan akkaunt bor — «Kirish» orqali kiring', 'An account with this email exists — sign in instead', 'Аккаунт с этим email уже есть — войдите');
    if (/rate|too many|429/i.test(m)) return L('Juda ko\'p urinish. Birozdan keyin qayta urining', 'Too many attempts. Try again shortly', 'Слишком много попыток. Повторите чуть позже');
    if (/otp|token|expired/i.test(m)) return L('Kod noto\'g\'ri yoki eskirgan', 'The code is wrong or expired', 'Код неверный или устарел');
    if (/fetch|network/i.test(m)) return L('Internet bilan aloqa yo\'q', 'No internet connection', 'Нет подключения к интернету');
    return (e && e.message) || m || L('Xatolik', 'Error', 'Ошибка');
  }
  // Forma: yuborilayotganda tugma o'chadi, xato forma ichida ko'rinadi
  function onSubmit(d, fn) {
    var f = d.querySelector('form'), er = d.querySelector('.dlg-err');
    f.onsubmit = async function (ev) {
      ev.preventDefault(); er.textContent = '';
      var b = f.querySelector('[type=submit]'), v = {};
      f.querySelectorAll('input').forEach(function (i) { v[i.name] = i.type === 'password' ? i.value : i.value.trim(); });
      b.disabled = true;
      try { var m = await fn(v); if (m) er.textContent = m; } catch (e) { er.textContent = errText(e); }
      b.disabled = false;
    };
  }
  function field(label, attrs) { return '<label>' + E(label) + '<input ' + attrs + '></label>'; }
  function submit(label) { return '<div class="dlg-err" role="alert"></div><button class="btn primary" type="submit">' + E(label) + '</button>'; }

  // ---------- Kirish ----------
  function openAuth(mode) {
    var reg = mode === 'register';
    tgPreload();
    var d = dialog(reg ? L('Ro\'yxatdan o\'tish', 'Create account', 'Регистрация') : L('Kirish', 'Sign in', 'Вход'),
      '<p>' + E(L('LevelUpDay akkauntingiz bo\'lsa, o\'sha bilan kiring.', 'Have a LevelUpDay account? Use the same one.', 'Есть аккаунт LevelUpDay? Войдите с ним.')) + '</p>' +
      '<div class="dlg-col"><button type="button" class="btn" data-a="google">Google</button><button type="button" class="btn" data-a="tg">Telegram</button></div>' +
      '<div class="dlg-or">' + E(L('yoki email bilan', 'or with email', 'или по email')) + '</div><form novalidate>' +
      (reg ? field(L('Nik (3–16: harf, raqam, _)', 'Username (3–16: letters, digits, _)', 'Ник (3–16: латиница, цифры, _)'), 'name="name" autocomplete="username" maxlength="16"') : '') +
      field('Email', 'name="email" type="email" autocomplete="email" inputmode="email"') +
      field(L('Parol', 'Password', 'Пароль'), 'name="pass" type="password" autocomplete="' + (reg ? 'new-password' : 'current-password') + '"') +
      submit(reg ? L('Ro\'yxatdan o\'tish', 'Create account', 'Зарегистрироваться') : L('Kirish', 'Sign in', 'Войти')) + '</form>' +
      '<div class="dlg-links"><button type="button" class="link" data-a="swap">' + E(reg ? L('Akkauntim bor — kirish', 'I have an account — sign in', 'Уже есть аккаунт — войти') : L('Yangi akkaunt ochish', 'Create an account', 'Создать аккаунт')) + '</button>' +
      (reg ? '' : '<button type="button" class="link" data-a="forgot">' + E(L('Parolni unutdim', 'Forgot password', 'Забыли пароль?')) + '</button>') + '</div>');
    d.querySelector('[data-a=google]').onclick = async function () {
      var b = this; b.disabled = true; keepPair();
      var r = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: HERE, queryParams: { prompt: 'select_account' } } });
      if (r.error) { b.disabled = false; toast(errText(r.error)); }
    };
    d.querySelector('[data-a=tg]').onclick = tgLogin;
    d.querySelector('[data-a=swap]').onclick = function () { openAuth(reg ? 'login' : 'register'); };
    if (!reg) d.querySelector('[data-a=forgot]').onclick = function () { openForgot(d.querySelector('[name=email]').value.trim()); };
    onSubmit(d, async function (v) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return L('Emailni to\'g\'ri yozing', 'Enter a valid email', 'Введите корректный email');
      if (!reg) {
        if (!v.pass) return L('Parolni kiriting', 'Enter your password', 'Введите пароль');
        var r = await supabase.auth.signInWithPassword({ email: v.email, password: v.pass });
        if (r.error && /not.?confirmed/i.test((r.error.code || '') + ' ' + r.error.message)) { await supabase.auth.resend({ type: 'signup', email: v.email, options: { emailRedirectTo: HERE } }); openCode(v.email); return; }
        if (r.error) return errText(r.error);
        d.close(); return;
      }
      if (!/^[A-Za-z0-9_]{3,16}$/.test(v.name)) return L('Nik 3–16 belgi: lotin harflari, raqam va _', 'Username: 3–16 letters, digits or _', 'Ник: 3–16 латинских букв, цифр или _');
      if (v.pass.length < 6) return L('Parol kamida 6 belgi bo\'lsin', 'Password must be at least 6 characters', 'Пароль не короче 6 символов');
      var av = await supabase.rpc('is_username_available', { p_name: v.name });
      if (!av.error && av.data === false) return L('Bu nik band', 'This username is taken', 'Этот ник занят');
      var s = await supabase.auth.signUp({ email: v.email, password: v.pass, options: { data: { name: v.name }, emailRedirectTo: HERE } });
      if (s.error) return errText(s.error);
      // Email band bo'lsa Supabase xato o'rniga identities bo'sh foydalanuvchi qaytaradi
      if (s.data.user && Array.isArray(s.data.user.identities) && !s.data.user.identities.length) return errText('already registered');
      if (s.data.session) d.close(); else openCode(v.email);
    });
  }
  function openCode(email) {
    var d = dialog(L('Emailni tasdiqlang', 'Confirm your email', 'Подтвердите email'), '<p>' + E(L(email + ' ga kod yubordik.', 'We sent a code to ' + email + '.', 'Мы отправили код на ' + email + '.')) + '</p><form novalidate>' +
      field(L('Xatdagi kod', 'Code from the email', 'Код из письма'), 'name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"') + submit(L('Tasdiqlash', 'Confirm', 'Подтвердить')) + '</form>');
    onSubmit(d, async function (v) {
      var r = await supabase.auth.verifyOtp({ email: email, token: v.code, type: 'signup' });
      if (r.error) r = await supabase.auth.verifyOtp({ email: email, token: v.code, type: 'email' });
      if (r.error) return errText(r.error);
      d.close();
    });
  }
  function openForgot(email) {
    var d = dialog(L('Parolni tiklash', 'Reset password', 'Сброс пароля'), '<p>' + E(L('Emailingizga tiklash havolasini yuboramiz.', 'We\'ll email you a reset link.', 'Отправим ссылку для сброса на email.')) + '</p><form novalidate>' +
      field('Email', 'name="email" type="email" autocomplete="email" value="' + E(email) + '"') + submit(L('Havolani yuborish', 'Send link', 'Отправить ссылку')) + '</form>');
    onSubmit(d, async function (v) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return L('Emailni to\'g\'ri yozing', 'Enter a valid email', 'Введите корректный email');
      var r = await supabase.auth.resetPasswordForEmail(v.email, { redirectTo: HERE });
      if (r.error) return errText(r.error);
      d.close(); toast(L('Havola yuborildi — pochtangizni tekshiring', 'Link sent — check your inbox', 'Ссылка отправлена — проверьте почту'));
    });
  }
  function openNewPass() {
    var d = dialog(L('Yangi parol', 'New password', 'Новый пароль'), '<form novalidate>' + field(L('Yangi parol (kamida 6 belgi)', 'New password (6+ characters)', 'Новый пароль (от 6 символов)'), 'name="pass" type="password" autocomplete="new-password"') + submit(L('Saqlash', 'Save', 'Сохранить')) + '</form>');
    onSubmit(d, async function (v) {
      if (v.pass.length < 6) return L('Parol kamida 6 belgi bo\'lsin', 'Password must be at least 6 characters', 'Пароль не короче 6 символов');
      var r = await supabase.auth.updateUser({ password: v.pass });
      if (r.error) return errText(r.error);
      d.close(); toast(L('Parol yangilandi', 'Password updated', 'Пароль обновлён'));
    });
  }
  // Google'ga ketib qaytganda ulash kodi (#fgpair=…) yo'qolmasin
  function keepPair() {
    var m = /fgpair=([A-Za-z2-9]{4}-[A-Za-z2-9]{4})/.exec(location.hash || '');
    if (m) try { sessionStorage.setItem('fgPendingPair', JSON.stringify({ code: m[1].toUpperCase(), at: Date.now() })); } catch (e) {}
  }
  var _tg = null;
  function tgPreload() {
    if (_tg || (window.Telegram && window.Telegram.Login)) return;
    _tg = document.createElement('script'); _tg.src = 'https://telegram.org/js/telegram-widget.js?22'; _tg.async = true;
    _tg.onerror = function () { _tg = null; }; document.head.appendChild(_tg);
  }
  function tgLogin() {
    if (!(window.Telegram && window.Telegram.Login)) { tgPreload(); toast(L('Telegram yuklanmoqda — bir soniyadan keyin yana bosing', 'Telegram is loading — tap again in a second', 'Telegram загружается — нажмите ещё раз через секунду')); return; }
    window.Telegram.Login.auth({ bot_id: TG_BOT_ID, request_access: 'write', lang: LANG }, async function (user) {
      if (!user) return;
      var r = await supabase.functions.invoke('telegram-auth', { body: user }), h = r.data && r.data.token_hash;
      if (r.error || !h) { toast(L('Telegram orqali kirib bo\'lmadi', 'Could not sign in with Telegram', 'Не удалось войти через Telegram')); return; }
      var v = await supabase.auth.verifyOtp({ token_hash: h, type: 'email' });
      if (v.error) v = await supabase.auth.verifyOtp({ token_hash: h, type: 'magiclink' });
      if (v.error) { toast(errText(v.error)); return; }
      var d = document.querySelector('dialog.dlg'); if (d) d.close();
    });
  }

  // ---------- Akkaunt menyusi ----------
  function openMenu() {
    var d = dialog((me && me.name) || L('Akkaunt', 'Account', 'Аккаунт'), (me && me.email ? '<p>' + E(me.email) + '</p>' : '') + '<div class="menu">' +
      '<button type="button" data-m="friends"><span>👥</span><span>' + E(L('Do\'stlar', 'Friends', 'Друзья')) + '</span></button>' +
      '<button type="button" data-m="tg"><span>✈️</span><span>Telegram<small data-tg>…</small></span></button>' +
      '<button type="button" data-m="csv"><span>📄</span><span>' + E(L('Statistikani yuklab olish (CSV)', 'Download statistics (CSV)', 'Скачать статистику (CSV)')) + '</span></button>' +
      '<button type="button" data-m="reset"><span>🧹</span><span>' + E(L('Statistikani tozalash', 'Clear statistics', 'Очистить статистику')) + '</span></button>' +
      '<a href="https://levelupday.github.io/LevelUpDay/" target="_blank" rel="noopener"><span>↗</span><span>LevelUpDay<small>' + E(L('vazifalar, odatlar va Pomodoro', 'tasks, habits and Pomodoro', 'задачи, привычки и Pomodoro')) + '</small></span></a>' +
      '<button type="button" class="danger" data-m="out"><span>⎋</span><span>' + E(L('Chiqish', 'Sign out', 'Выйти')) + '<small>' + E(L('Shu brauzerda LevelUpDay\'dan ham chiqiladi', 'Also signs out of LevelUpDay in this browser', 'В этом браузере выйдет и из LevelUpDay')) + '</small></span></button></div>');
    var tgs = d.querySelector('[data-tg]');
    supabase.from('telegram_links').select('username').maybeSingle().then(function (r) {
      d._tg = r.data; tgs.textContent = r.data ? (r.data.username ? '@' + r.data.username : L('ulangan', 'connected', 'подключён')) : L('ulanmagan — ulash uchun bosing', 'not connected — tap to connect', 'не подключён — нажмите, чтобы подключить');
    });
    d.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () {
      var m = b.dataset.m;
      if (m === 'friends') openFriends();
      else if (m === 'tg') tgLink(d, tgs);
      else if (m === 'csv') { d.close(); window.LUFocusgate.exportCsv(); }
      else if (m === 'reset') askReset();
      else if (m === 'out') { d.close(); supabase.auth.signOut({ scope: 'local' }); }
    }; });
  }
  function askReset() {
    var d = dialog(L('Statistika tozalansinmi?', 'Clear statistics?', 'Очистить статистику?'), '<p>' + E(L('Ekran vaqti, bloklash tarixi va fokus sessiyalari o\'chadi. Limitlar va qurilmalar qoladi. Buni qaytarib bo\'lmaydi.', 'Screen time, block history and focus sessions will be deleted. Limits and devices stay. This can\'t be undone.', 'Экранное время, история блокировок и сессии фокуса удалятся. Лимиты и устройства останутся. Отменить нельзя.')) + '</p><form>' +
      '<div class="dlg-err" role="alert"></div><button class="btn danger" type="submit">' + E(L('Tozalash', 'Clear statistics', 'Очистить')) + '</button></form>');
    onSubmit(d, async function () { await window.LUFocusgate.resetStats(); d.close(); toast(L('Statistika tozalandi', 'Statistics cleared', 'Статистика очищена')); });
  }
  var _tgPoll = 0;
  async function tgLink(d, label) {
    if (d._tg) { window.open('https://t.me/' + TG_BOT, '_blank'); return; }
    var w = window.open('', '_blank'); // popup bloklanmasligi uchun oyna darhol ochiladi
    var c = await supabase.rpc('tg_link_code');
    if (c.error || !c.data) { if (w) w.close(); toast(errText(c.error)); return; }
    var url = 'https://t.me/' + TG_BOT + '?start=' + encodeURIComponent(c.data);
    if (w) w.location.href = url; else location.href = url;
    label.textContent = L('Telegram\'da «Start» ni bosing', 'Press “Start” in Telegram', 'Нажмите «Start» в Telegram');
    clearInterval(_tgPoll); var n = 0;
    _tgPoll = setInterval(async function () {
      if (++n > 40) { clearInterval(_tgPoll); return; }
      var q = await supabase.from('telegram_links').select('username').maybeSingle();
      if (q.data) { clearInterval(_tgPoll); d._tg = q.data; label.textContent = L('ulangan', 'connected', 'подключён'); toast(L('Telegram ulandi', 'Telegram connected', 'Telegram подключён')); window.LUFocusgate.reloadTg(); }
    }, 3000);
  }

  // ---------- Do'stlar (LevelUpDay bilan umumiy ro'yxat) ----------
  async function syncFriends() {
    if (!S.cloudUserId) return;
    var uid = S.cloudUserId, r = await supabase.rpc('get_my_friends_data');
    if (r.error || uid !== S.cloudUserId) return;
    var x = r.data || {};
    S.friends = { code: x.friend_code || '', list: x.friends || [], incoming: x.incoming || [], outgoing: x.outgoing || [] };
  }
  function person(p, btns) { var u = photo(p.photo); return '<div>' + (u ? '<img src="' + E(u) + '" alt="">' : '<i>' + E((p.name || '?').charAt(0).toUpperCase()) + '</i>') + '<b>' + E(p.name || '—') + '</b>' + (btns || '') + '</div>'; }
  async function openFriends() {
    if (!S.cloudUserId) { openAuth(); return; }
    var d = dialog(L('Do\'stlar', 'Friends', 'Друзья'), '<form novalidate>' + field(L('Nik yoki do\'st kodi bilan qidiring', 'Find by username or friend code', 'Поиск по нику или коду друга'), 'name="q" maxlength="40" autocomplete="off"') + submit(L('Qidirish', 'Search', 'Найти')) + '</form><div data-found></div><div data-list><p style="margin-top:14px">…</p></div>');
    var found = d.querySelector('[data-found]'), list = d.querySelector('[data-list]');
    function btn(a, id, t, primary) { return '<button type="button" class="btn' + (primary ? ' primary' : '') + '" data-' + a + '="' + E(id) + '">' + E(t) + '</button>'; }
    function draw() {
      var F = S.friends; if (!F) { list.innerHTML = '<p class="dlg-err" style="margin-top:14px">' + E(L('Ro\'yxatni yuklab bo\'lmadi', 'Could not load the list', 'Не удалось загрузить список')) + '</p>'; return; }
      list.innerHTML = (F.incoming.length ? '<div class="ppl-t">' + E(L('Kelgan so\'rovlar', 'Requests', 'Заявки')) + '</div><div class="ppl">' + F.incoming.map(function (p) { return person(p, btn('no', p.request_id, L('Rad etish', 'Decline', 'Отклонить')) + btn('yes', p.request_id, L('Qabul', 'Accept', 'Принять'), 1)); }).join('') + '</div>' : '') +
        '<div class="ppl-t">' + E(L('Do\'stlarim', 'My friends', 'Мои друзья')) + ' · ' + F.list.length + '</div>' +
        (F.list.length ? '<div class="ppl">' + F.list.map(function (p) { return person(p); }).join('') + '</div>' : '<p>' + E(L('Hali do\'st yo\'q. Yuqorida qidirib, so\'rov yuboring.', 'No friends yet. Search above and send a request.', 'Друзей пока нет. Найдите их выше и отправьте заявку.')) + '</p>') +
        (F.code ? '<p style="margin:10px 0 0">' + E(L('Sizning kodingiz: ', 'Your code: ', 'Ваш код: ')) + '<b style="user-select:all;color:var(--text)">' + E(F.code) + '</b></p>' : '');
    }
    onSubmit(d, async function (v) {
      if (v.q.length < 2) return L('Kamida 2 belgi yozing', 'Type at least 2 characters', 'Введите минимум 2 символа');
      var r = await supabase.rpc('search_users_v2', { p_query: v.q });
      if (r.error) return errText(r.error);
      var F = S.friends || { list: [], outgoing: [] }, known = {}; F.list.forEach(function (p) { known[p.id] = 1; }); F.outgoing.forEach(function (p) { known[p.id] = 2; });
      var rows = (r.data || []).filter(function (p) { return p.id !== S.cloudUserId; }).slice(0, 8);
      if (!rows.length) { found.innerHTML = ''; return L('Hech kim topilmadi', 'No one found', 'Никого не найдено'); }
      found.innerHTML = '<div class="ppl" style="margin-top:10px">' + rows.map(function (p) { return person(p, known[p.id] === 1 ? '✓' : known[p.id] === 2 ? '⏳' : btn('add', p.id, L('Qo\'shish', 'Add', 'Добавить'), 1)); }).join('') + '</div>';
    });
    d.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-add],[data-yes],[data-no]'); if (!b) return;
      b.disabled = true;
      var r = b.dataset.add ? await supabase.rpc('send_friend_request', { target_id: b.dataset.add, p_reason: '' })
        : await supabase.rpc('friend_respond', { p_request_id: b.dataset.yes || b.dataset.no, p_accept: !!b.dataset.yes });
      if (r.error || (r.data && r.data.ok === false)) { b.disabled = false; toast(r.error ? errText(r.error) : L('Bajarib bo\'lmadi', 'That didn\'t work', 'Не получилось')); return; }
      if (b.dataset.add) { b.replaceWith('⏳'); toast(L('So\'rov yuborildi', 'Request sent', 'Заявка отправлена')); }
      await syncFriends(); draw();
    });
    await syncFriends(); draw();
  }

  // ---------- Mehmon sahifasi ----------
  function landing() {
    var v = window.LUFocusgate ? window.LUFocusgate.version : '';
    var f = function (a, b) { return '<div><b>' + E(a) + '</b><span>' + E(b) + '</span></div>'; };
    $('landing').innerHTML = '<div class="land"><div class="land-hero"><h1>' + E(L('Chalg\'ituvchi ilova va saytlarni bloklang', 'Block the apps and sites that distract you', 'Блокируйте отвлекающие приложения и сайты')) + '</h1>' +
      '<p>' + E(L('Kunlik limit qo\'ying, fokus sessiyasini boshlang va vaqtingiz qayerga ketayotganini ko\'ring.', 'Set daily limits, start a focus session and see where your time goes.', 'Ставьте дневные лимиты, запускайте фокус и смотрите, куда уходит время.')) + '</p>' +
      '<div class="land-cta"><button type="button" class="btn primary" data-go="register">' + E(L('Bepul boshlash', 'Start for free', 'Начать бесплатно')) + '</button><button type="button" class="btn" data-go="login">' + E(L('Kirish', 'Sign in', 'Войти')) + '</button></div></div>' +
      '<div class="land-feats">' +
      f(L('Limit va jadval', 'Limits and schedules', 'Лимиты и расписание'), L('YouTube\'ga kuniga 30 daqiqa yoki o\'yinlar faqat 18:00 dan keyin.', '30 minutes of YouTube a day, or games only after 18:00.', 'YouTube — 30 минут в день, игры — только после 18:00.')) +
      f(L('Shorts va Reels\'siz', 'No Shorts or Reels', 'Без Shorts и Reels'), L('Saytning o\'zi ishlaydi, faqat chalg\'ituvchi bo\'limlar yopiladi.', 'The site keeps working; only the distracting parts are blocked.', 'Сайт работает, блокируются только отвлекающие разделы.')) +
      f(L('Aniq statistika', 'Real statistics', 'Точная статистика'), L('Har bir ilova va saytda o\'tgan vaqt — kun, hafta va soat bo\'yicha.', 'Time in every app and site, by day, week and hour.', 'Время в каждом приложении и на сайте: по дням, неделям и часам.')) + '</div>' +
      '<div><h2>' + E(L('Qurilmaga o\'rnating', 'Install on your device', 'Установите на устройство')) + '</h2><div class="land-dl">' +
      '<div><span><b>Windows 10/11</b><small>' + E(L('Ilovalarni kuzatadi va bloklaydi', 'Tracks and blocks apps', 'Отслеживает и блокирует приложения')) + '</small></span><a class="btn" href="downloads/FocusGate.exe?v=' + E(v) + '" download="FocusGate.exe">' + E(L('Yuklab olish', 'Download', 'Скачать')) + '</a></div>' +
      '<div><span><b>Linux</b><small>Ubuntu, Mint, Fedora, Debian, Arch</small></span><button type="button" class="btn" data-fg-linuxsheet>' + E(L('O\'rnatish', 'Install', 'Установить')) + '</button></div>' +
      '<div><span><b>' + E(L('Brauzer kengaytmasi', 'Browser extension', 'Расширение браузера')) + '</b><small>Chrome, Edge, Brave, Opera, Yandex, Firefox</small></span><button type="button" class="btn" data-fg-extinstall>' + E(L('O\'rnatish', 'Install', 'Установить')) + '</button></div></div>' +
      '<p class="land-note">' + E(L('LevelUpDay akkauntingiz bilan kiring: qurilmalar va limitlaringiz shu yerda ham bor.', 'Sign in with your LevelUpDay account: your devices and limits are already here.', 'Войдите с аккаунтом LevelUpDay: ваши устройства и лимиты уже здесь.')) + '</p></div></div>';
    $('landing').querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { openAuth(b.dataset.go); }; });
  }

  // ---------- Chizish ----------
  function draw() {
    document.documentElement.lang = LANG; $('lang').value = LANG;
    document.title = 'FocusGate — ' + L('ilova va sayt blokeri', 'app and site blocker', 'блокировщик приложений и сайтов');
    var light = document.documentElement.dataset.theme === 'light', th = $('theme');
    th.textContent = light ? '🌙' : '☀️'; th.title = light ? L('Qorong\'i mavzu', 'Dark theme', 'Тёмная тема') : L('Yorug\' mavzu', 'Light theme', 'Светлая тема'); th.setAttribute('aria-label', th.title);
    document.body.classList.toggle('light', light); // focusgate.css shu klassga qaraydi
    document.querySelector('meta[name=theme-color]').content = light ? '#F4F3FF' : '#0E0E12';
    if (!ready) return;
    var a = $('account'), on = !!S.cloudUserId, ph = on && me && photo(me.photo);
    a.hidden = false; a.classList.toggle('primary', !on);
    a.innerHTML = on ? (ph ? '<img src="' + E(ph) + '" alt="">' : '👤') + '<span>' + E((me && me.name) || L('Akkaunt', 'Account', 'Аккаунт')) + '</span>' : '<span>' + E(L('Kirish', 'Sign in', 'Войти')) + '</span>';
    $('landing').hidden = on; $('view-blocker').hidden = !on;
    if (!on) landing();
  }

  // ---------- Sessiya ----------
  async function setUser(u) {
    var uid = u ? u.id : null;
    if (ready && uid === S.cloudUserId) return;
    ready = true;
    S.cloudUserId = uid; S.cloudLinked = !!uid; S.friends = null;
    me = u ? { name: (u.user_metadata && (u.user_metadata.name || u.user_metadata.full_name)) || (u.email || '').split('@')[0], photo: '', email: u.email || '' } : null;
    loadState(); draw();
    window.LUFocusgate.session();
    if (!uid) return;
    syncFriends().catch(function () {});
    var p = await supabase.from('profiles').select('name,photo').eq('id', uid).maybeSingle();
    if (p.data && uid === S.cloudUserId) { me.name = p.data.name || me.name; me.photo = p.data.photo; draw(); }
  }
  function boot() {
    draw();
    $('lang').onchange = function () { LANG = this.value; lsSet('fgLang', LANG); draw(); window.LUFocusgate.setLang(LANG); };
    $('theme').onclick = function () { var t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; lsSet('fgTheme', t); draw(); };
    $('account').onclick = function () { if (S.cloudUserId) openMenu(); else openAuth(); };
    // Qayta yo'naltirishdagi xato (masalan, eskirgan havola) jim qolib ketmasin
    var he = /error_description=([^&]+)/.exec(location.hash + location.search);
    if (he) { toast(errText(decodeURIComponent(he[1].replace(/\+/g, ' ')))); history.replaceState(null, '', location.pathname); }
    supabase.auth.onAuthStateChange(function (ev, session) {
      // Callback ichida supabase so'rovi kutilmaydi (kutubxona qulfi) — keyingi navbatga o'tkazamiz
      setTimeout(function () {
        if (ev === 'PASSWORD_RECOVERY') openNewPass();
        setUser(session && session.user);
      }, 0);
    });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  return { boot: boot, openAuth: openAuth, openFriends: openFriends, syncFriends: syncFriends };
})();
