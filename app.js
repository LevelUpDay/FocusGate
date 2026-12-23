// ============================================================
// FocusGate — qobiq: Supabase ulanishi, kirish/ro'yxatdan o'tish, til, mavzu, akkaunt menyusi, do'stlar, Telegram.
// Bo'limning o'zi — focusgate.js. U shu yerdagi global'lardan foydalanadi: S, save, toast, getLang, _cl, supabase, FGApp.
//
// Baza — FocusGate'ning o'z Supabase loyihasi (supabase/schema.sql). LevelUpDay bilan akkaunt ham, ma'lumot ham umumiy emas.
// ============================================================
var SB_URL = 'https://fhfffabubxoqfwerawom.supabase.co';
var SB_KEY = 'sb_publishable_Sr17nbfJeG2uhaKpT1AtOw_-w-3bnm6'; // ochiq (publishable) kalit — himoya RLS qoidalarida
// Serverda nimalar sozlangani: Google (Supabase → Auth) va Telegram boti (TELEGRAM_BOT_TOKEN). Sozlanmaganining tugmasi ko'rinmaydi
var HAS = { google: false, tg: null };

// ---------- Til ----------
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
var LANG = (function () {
  var ok = { uz: 1, en: 1, ru: 1 }, l = lsGet('fgLang');
  if (ok[l]) return l;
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
var sbCreate = window.supabase.createClient; // pastda window.supabase klientning o'zi bo'ladi
var supabase = sbCreate(SB_URL, SB_KEY, { global: { fetch: function (url, opts) {
  // FocusGate paroli: ishonchli qurilma tokeni (server triggerlari tekshiradi)
  if (S.cloudUserId && /\/rest\/v1\/(fg_|rpc\/fg_)/.test(String(url))) {
    var tok = lsGet('fgDev_' + S.cloudUserId);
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
    if (/banned/i.test(m)) return L('Bu akkaunt bloklangan', 'This account is blocked', 'Этот аккаунт заблокирован');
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
      f.querySelectorAll('input, textarea').forEach(function (i) { v[i.name] = i.type === 'password' ? i.value : i.value.trim(); });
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
      (HAS.google || HAS.tg ? '<div class="dlg-col">' + (HAS.google ? '<button type="button" class="btn" data-a="google">Google</button>' : '') + (HAS.tg ? '<button type="button" class="btn" data-a="tg">Telegram</button>' : '') + '</div>' +
      '<div class="dlg-or">' + E(L('yoki email bilan', 'or with email', 'или по email')) + '</div>' : '') + '<form novalidate>' +
      (reg ? field(L('Nik (3–16: harf, raqam, _)', 'Username (3–16: letters, digits, _)', 'Ник (3–16: латиница, цифры, _)'), 'name="name" autocomplete="username" maxlength="16"') : '') +
      field('Email', 'name="email" type="email" autocomplete="email" inputmode="email"') +
      field(L('Parol', 'Password', 'Пароль'), 'name="pass" type="password" autocomplete="' + (reg ? 'new-password' : 'current-password') + '"') +
      submit(reg ? L('Ro\'yxatdan o\'tish', 'Create account', 'Зарегистрироваться') : L('Kirish', 'Sign in', 'Войти')) + '</form>' +
      '<div class="dlg-links"><button type="button" class="link" data-a="swap">' + E(reg ? L('Akkauntim bor — kirish', 'I have an account — sign in', 'Уже есть аккаунт — войти') : L('Yangi akkaunt ochish', 'Create an account', 'Создать аккаунт')) + '</button>' +
      (reg ? '' : '<button type="button" class="link" data-a="forgot">' + E(L('Parolni unutdim', 'Forgot password', 'Забыли пароль?')) + '</button>') + '</div>');
    if (HAS.google) d.querySelector('[data-a=google]').onclick = async function () {
      if (window.FGDeskUI) { FGDeskUI.google(); return; }
      var b = this; b.disabled = true; keepPair();
      var r = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: HERE, queryParams: { prompt: 'select_account' } } });
      if (r.error) { b.disabled = false; toast(errText(r.error)); }
    };
    if (HAS.tg) d.querySelector('[data-a=tg]').onclick = tgLogin;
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
    if (!HAS.tg || _tg || (window.Telegram && window.Telegram.Login)) return;
    _tg = document.createElement('script'); _tg.src = 'https://telegram.org/js/telegram-widget.js?22'; _tg.async = true;
    _tg.onerror = function () { _tg = null; }; document.head.appendChild(_tg);
  }
  function tgLogin() {
    if (!(window.Telegram && window.Telegram.Login)) { tgPreload(); toast(L('Telegram yuklanmoqda — bir soniyadan keyin yana bosing', 'Telegram is loading — tap again in a second', 'Telegram загружается — нажмите ещё раз через секунду')); return; }
    window.Telegram.Login.auth({ bot_id: HAS.tg.id, request_access: 'write', lang: LANG }, async function (user) {
      if (!user) return;
      var r = await supabase.functions.invoke('telegram', { body: { action: 'login', user: user, lang: LANG } }), h = r.data && r.data.token_hash;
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
      (HAS.tg ? '<button type="button" data-m="tg"><span>✈️</span><span>Telegram<small data-tg>…</small></span></button>' : '') +
      '<button type="button" data-m="family"><span>👪</span><span>' + E(L('Ota-ona nazorati', 'Parental control', 'Родительский контроль')) + '</span></button>' +
      '<button type="button" data-m="feedback"><span>💬</span><span>' + E(L('Fikr yuborish', 'Send feedback', 'Отправить отзыв')) + '</span></button>' +
      '<button type="button" data-m="csv"><span>📄</span><span>' + E(L('Statistikani yuklab olish (CSV)', 'Download statistics (CSV)', 'Скачать статистику (CSV)')) + '</span></button>' +
      '<button type="button" data-m="reset"><span>🧹</span><span>' + E(L('Statistikani tozalash', 'Clear statistics', 'Очистить статистику')) + '</span></button>' +
      '<a href="admin.html" data-adm hidden><span>📊</span><span>' + E(L('Admin panel', 'Admin panel', 'Панель администратора')) + '</span></a>' +
      '<a href="privacy.html"><span>🔒</span><span>' + E(L('Maxfiylik siyosati', 'Privacy policy', 'Политика конфиденциальности')) + '</span></a>' +
      '<button type="button" class="danger" data-m="out"><span>⎋</span><span>' + E(L('Chiqish', 'Sign out', 'Выйти')) + '</span></button>' +
      '<button type="button" class="danger" data-m="del"><span>🗑</span><span>' + E(L('Akkauntni o\'chirish', 'Delete account', 'Удалить аккаунт')) + '</span></button></div>');
    supabase.rpc('fg_admin_me').then(function (r) { if (r.data === 'ok' || r.data === 'pending') d.querySelector('[data-adm]').hidden = false; });
    var tgs = d.querySelector('[data-tg]');
    if (HAS.tg) supabase.from('telegram_links').select('username').maybeSingle().then(function (r) {
      d._tg = r.data; tgs.textContent = r.data ? (r.data.username ? '@' + r.data.username : L('ulangan', 'connected', 'подключён')) : L('ulanmagan — ulash uchun bosing', 'not connected — tap to connect', 'не подключён — нажмите, чтобы подключить');
    });
    d.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () {
      var m = b.dataset.m;
      if (m === 'friends') openFriends();
      else if (m === 'family') { d.close(); FGPlus.family(); }
      else if (m === 'feedback') FGPlus.feedback();
      else if (m === 'tg') tgLink(d, tgs);
      else if (m === 'csv') { d.close(); window.LUFocusgate.exportCsv(); }
      else if (m === 'reset') askReset();
      else if (m === 'del') { d.close(); window.LUFocusgate.guard(askDelete); }
      else if (m === 'out') { d.close(); supabase.auth.signOut({ scope: 'local' }); }
    }; });
  }
  function famNo() { if (!FGPlus.parented()) return false; toast(L('Ota-ona nazorati yoqilgan paytda mumkin emas', 'Not available under parental control', 'Недоступно при родительском контроле')); return true; }
  function askReset() {
    if (famNo()) return;
    var d = dialog(L('Statistika tozalansinmi?', 'Clear statistics?', 'Очистить статистику?'), '<p>' + E(L('Ekran vaqti, bloklash tarixi va fokus sessiyalari o\'chadi. Limitlar va qurilmalar qoladi. Buni qaytarib bo\'lmaydi.', 'Screen time, block history and focus sessions will be deleted. Limits and devices stay. This can\'t be undone.', 'Экранное время, история блокировок и сессии фокуса удалятся. Лимиты и устройства останутся. Отменить нельзя.')) + '</p><form>' +
      '<div class="dlg-err" role="alert"></div><button class="btn danger" type="submit">' + E(L('Tozalash', 'Clear statistics', 'Очистить')) + '</button></form>');
    onSubmit(d, async function () { await window.LUFocusgate.resetStats(); d.close(); toast(L('Statistika tozalandi', 'Statistics cleared', 'Статистика очищена')); });
  }
  // Akkauntni o'chirish: so'z yozib tasdiqlanadi; server barcha ma'lumotni o'chiradi (delete_account)
  function askDelete() {
    if (famNo()) return;
    var word = L('ochirish', 'delete', 'удалить'), uid = S.cloudUserId;
    var d = dialog(L('Akkaunt o\'chirilsinmi?', 'Delete your account?', 'Удалить аккаунт?'), '<p>' + E(L('Limitlar, statistika, qurilmalar, do\'stlar va kalendar butunlay o\'chadi. Qurilmalardagi FocusGate bloklashni to\'xtatadi. Buni qaytarib bo\'lmaydi.', 'Your limits, statistics, devices, friends and calendar are deleted for good. FocusGate on your devices stops blocking. This can\'t be undone.', 'Лимиты, статистика, устройства, друзья и календарь удалятся навсегда. FocusGate на устройствах перестанет блокировать. Это нельзя отменить.')) + '</p><form novalidate>' +
      field(L('Tasdiqlash uchun «' + word + '» deb yozing', 'Type “' + word + '” to confirm', 'Для подтверждения введите «' + word + '»'), 'name="w" autocomplete="off" autocapitalize="off"') + '<div class="dlg-err" role="alert"></div><button class="btn danger" type="submit">' + E(L('Butunlay o\'chirish', 'Delete for good', 'Удалить навсегда')) + '</button></form>');
    onSubmit(d, async function (v) {
      if (v.w.toLowerCase().replace(/['’‘`]/g, '') !== word) return L('So\'z mos kelmadi', 'The word does not match', 'Слово не совпадает');
      var r = await supabase.functions.invoke('focusgate', { body: { action: 'delete_account', confirm: true } });
      if (r.error || !r.data || !r.data.ok) return L('O\'chirib bo\'lmadi. Qayta urinib ko\'ring.', 'Could not delete it. Try again.', 'Не удалось удалить. Попробуйте ещё раз.');
      ['fgState_', 'fgDev_'].forEach(function (k) { try { localStorage.removeItem(k + uid); } catch (e) {} });
      d.close(); await supabase.auth.signOut({ scope: 'local' }); toast(L('Akkaunt o\'chirildi', 'Account deleted', 'Аккаунт удалён'));
    });
  }
  var _tgPoll = 0;
  async function tgLink(d, label) {
    if (d._tg) { window.open('https://t.me/' + HAS.tg.username, '_blank'); return; }
    var w = window.open('', '_blank'); // popup bloklanmasligi uchun oyna darhol ochiladi
    var c = await supabase.rpc('tg_link_code');
    if (c.error || !c.data) { if (w) w.close(); toast(errText(c.error)); return; }
    var url = 'https://t.me/' + HAS.tg.username + '?start=' + encodeURIComponent(c.data);
    if (w) w.location.href = url; else location.href = url;
    label.textContent = L('Telegram\'da «Start» ni bosing', 'Press “Start” in Telegram', 'Нажмите «Start» в Telegram');
    clearInterval(_tgPoll); var n = 0;
    _tgPoll = setInterval(async function () {
      if (++n > 40) { clearInterval(_tgPoll); return; }
      var q = await supabase.from('telegram_links').select('username').maybeSingle();
      if (q.data) { clearInterval(_tgPoll); d._tg = q.data; label.textContent = L('ulangan', 'connected', 'подключён'); toast(L('Telegram ulandi', 'Telegram connected', 'Telegram подключён')); window.LUFocusgate.reloadTg(); }
    }, 3000);
  }

  // ---------- Do'stlar ----------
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
        (F.code ? '<p style="margin:10px 0 0">' + E(L('Sizning kodingiz: ', 'Your code: ', 'Ваш код: ')) + '<b style="user-select:all;color:var(--text)">' + E(F.code) + '</b></p>' : '') + '<button type="button" class="btn" data-inv style="margin-top:12px">' + E(L('Taklif havolasini yuborish', 'Send an invite link', 'Отправить ссылку-приглашение')) + '</button>';
    }
    onSubmit(d, async function (v) {
      if (v.q.length < 2) return L('Kamida 2 belgi yozing', 'Type at least 2 characters', 'Введите минимум 2 символа');
      var r = await supabase.rpc('search_users', { p_query: v.q });
      if (r.error) return errText(r.error);
      var F = S.friends || { list: [], outgoing: [] }, known = {}; F.list.forEach(function (p) { known[p.id] = 1; }); F.outgoing.forEach(function (p) { known[p.id] = 2; });
      var rows = (r.data || []).filter(function (p) { return p.id !== S.cloudUserId; }).slice(0, 8);
      if (!rows.length) { found.innerHTML = ''; return L('Hech kim topilmadi', 'No one found', 'Никого не найдено'); }
      found.innerHTML = '<div class="ppl" style="margin-top:10px">' + rows.map(function (p) { return person(p, known[p.id] === 1 ? '✓' : known[p.id] === 2 ? '⏳' : btn('add', p.id, L('Qo\'shish', 'Add', 'Добавить'), 1)); }).join('') + '</div>';
    });
    d.addEventListener('click', async function (e) {
      if (e.target.closest('[data-inv]')) { FGPlus.invite(); return; }
      var b = e.target.closest('[data-add],[data-yes],[data-no]'); if (!b) return;
      b.disabled = true;
      var r = b.dataset.add ? await supabase.rpc('send_friend_request', { target_id: b.dataset.add })
        : await supabase.rpc('friend_respond', { p_request_id: b.dataset.yes || b.dataset.no, p_accept: !!b.dataset.yes });
      if (r.error || (r.data && r.data.ok === false)) { b.disabled = false; toast(r.error ? errText(r.error) : L('Bajarib bo\'lmadi', 'That didn\'t work', 'Не получилось')); return; }
      if (b.dataset.add) { b.replaceWith('⏳'); toast(L('So\'rov yuborildi', 'Request sent', 'Заявка отправлена')); }
      await syncFriends(); draw();
    });
    await syncFriends(); draw();
  }

  // ---------- Bosh sahifa ↔ ilova ----------
  // Akkauntga kirgan odam ham logotip orqali bosh sahifani ko'ra oladi (#home)
  function home() { return location.hash === '#home' && !window.FGDeskUI; }
  function goHome() { if (window.FGDeskUI) { goApp('today'); return; } if (S.cloudUserId && !home()) location.hash = 'home'; window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  function goApp(tab) { if (home()) history.pushState(null, '', location.pathname); draw(); window.scrollTo(0, 0); if (tab) window.xOpenBlocker(tab); }

  // ---------- Chizish ----------
  function draw() {
    document.documentElement.lang = LANG; $('lang').value = LANG;
    document.title = 'FocusGate — ' + L('ilova va sayt blokeri', 'app and site blocker', 'блокировщик приложений и сайтов');
    var light = document.documentElement.dataset.theme === 'light', th = $('theme');
    th.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (light ? '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>') + '</svg>'; th.title = light ? L('Qorong\'i mavzu', 'Dark theme', 'Тёмная тема') : L('Yorug\' mavzu', 'Light theme', 'Светлая тема'); th.setAttribute('aria-label', th.title);
    document.body.classList.toggle('light', light); // focusgate.css shu klassga qaraydi
    document.querySelector('meta[name=theme-color]').content = light ? '#FFFFFF' : '#17110D';
    if (!ready) return;
    var a = $('account'), on = !!S.cloudUserId, ph = on && me && photo(me.photo);
    a.hidden = false; a.classList.toggle('primary', !on);
    a.innerHTML = on ? (ph ? '<img src="' + E(ph) + '" alt="">' : '👤') + '<span>' + E((me && me.name) || L('Akkaunt', 'Account', 'Аккаунт')) + '</span>' : '<span>' + E(L('Kirish', 'Sign in', 'Войти')) + '</span>';
    var land = !on || home();
    $('landing').hidden = !land; document.body.classList.toggle('guest', land); $('view-blocker').hidden = land;
    if (land && window.FGDeskUI) FGDeskUI.login($('landing')); else if (land) FGLand.draw(on ? { name: (me && me.name) || '' } : null); else FGLand.stop();
    FGPlus.drawNews();
  }

  // ---------- Sessiya ----------
  async function setUser(u) {
    var uid = u ? u.id : null;
    if (ready && uid === S.cloudUserId) return;
    ready = true;
    S.cloudUserId = uid; S.cloudLinked = !!uid; S.friends = null;
    me = u ? { name: (u.user_metadata && (u.user_metadata.name || u.user_metadata.full_name)) || (u.email || '').split('@')[0], photo: '', email: u.email || '' } : null;
    loadState(); draw();
    window.LUFocusgate.session(); FGPlus.session();
    if (!uid) return;
    if (window.FGDeskUI) FGDeskUI.check();
    syncFriends().catch(function () {});
    var p = await supabase.from('profiles').select('name,photo').eq('id', uid).maybeSingle();
    if (p.data && uid === S.cloudUserId) { me.name = p.data.name || me.name; me.photo = p.data.photo; draw(); }
  }
  // Serverda yoqilgan kirish usullari (javob kelguncha faqat email ko'rinadi)
  function loadHas() {
    fetch(SB_URL + '/auth/v1/settings', { headers: { apikey: SB_KEY } }).then(function (r) { return r.json(); }).then(function (j) { HAS.google = !!(j.external && j.external.google); if (window.FGDeskUI && ready && !S.cloudUserId) draw(); }).catch(function () {});
    supabase.functions.invoke('telegram', { body: { action: 'info' } }).then(function (r) { if (r.data && r.data.ok && !window.FGDeskUI) HAS.tg = r.data; }).catch(function () {});
  }
  function boot() {
    draw(); loadHas();
    $('lang').onchange = function () { LANG = this.value; lsSet('fgLang', LANG); draw(); window.LUFocusgate.setLang(LANG); };
    $('theme').onclick = function () { var t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; lsSet('fgTheme2', t); draw(); };
    document.querySelector('.top-brand').onclick = function (e) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); goHome(); };
    window.addEventListener('hashchange', draw);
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
  return { boot: boot, openAuth: openAuth, openFriends: openFriends, syncFriends: syncFriends, goApp: goApp, dialog: dialog, onSubmit: onSubmit, submit: submit };
})();
