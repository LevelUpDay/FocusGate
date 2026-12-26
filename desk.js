// Timelatch — dastur oynasi ichida (Windows, Mac, Linux) va telefon ilovasida (Android).
// Kompyuterda oynani agent/window_*.go ochadi va FGDesk ni qo'yadi; telefonda ko'prik — TLNative (android/…/MainActivity.java).
// Bu yerda: kirish ekrani, Google orqali kirish (tizim brauzerida), kompyuterni o'zi ulash, fayl saqlash, tashqi havolalar.
var FGDeskUI = (function () {
  'use strict';
  if (window.TLNative && !window.FGDesk) try {
    window.FGDesk = JSON.parse(TLNative.info());
    window.FGDesk.post = function (o) { TLNative.post(JSON.stringify(o)); };
  } catch (e) { return null; }
  var D = window.FGDesk, L = _cl;
  if (!D || typeof D.post !== 'function') return null;
  var PH = D.os === 'android';
  document.documentElement.classList.add('desk'); if (PH) document.documentElement.classList.add('phone');
  var P = { paired: true, id: '', port: 0, got: false, perm: null }, busy = false, failAt = 0, g = null;
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return S.cloudUserId; }
  function redraw() { try { window.LUFocusgate.render(); } catch (e) {} }

  // ---------- Kompyuterni ulash: kirilgan zahoti, savolsiz ----------
  function off() { return lsGet('fgDeskOff') === uid(); }
  function pair(force) {
    if (busy || !uid()) return;
    busy = true; lsSet('fgDeskOff', ''); redraw();
    D.post({ t: 'pair', force: !!force });
    setTimeout(function () { if (busy) { busy = false; failAt = Date.now(); redraw(); } }, 100000);
  }
  function check() {
    if (!P.got || !uid() || busy || P.paired) return;
    if (!off() && Date.now() - failAt > 30000) pair();
  }
  async function approve(code) {
    if (!uid()) { busy = false; return; }
    var r = await supabase.functions.invoke('focusgate', { body: { action: 'pair_approve', code: code } });
    if (r.error || (r.data && r.data.error)) { busy = false; failAt = Date.now(); redraw(); }
  }
  // Kompyuter boshqa akkauntga ulangan bo'lsa — o'zboshimchalik bilan ko'chirmaymiz, bitta tugma turadi
  function foreign(devices) { return P.got && P.paired && P.id && !busy && !devices.some(function (d) { return d.id === P.id; }); }
  function card(devices) {
    if (!uid() || !P.got) return '';
    var t, b = '';
    if (busy) t = PH ? L('Telefon ulanmoqda…', 'Connecting this phone…', 'Подключаем телефон…') : L('Kompyuter ulanmoqda…', 'Connecting this computer…', 'Подключаем компьютер…');
    else if (!P.paired) { t = PH ? L('Bu telefon ulanmagan', 'This phone is not connected', 'Этот телефон не подключён') : L('Bu kompyuter ulanmagan', 'This computer is not connected', 'Этот компьютер не подключён'); b = L('Ulash', 'Connect', 'Подключить'); }
    else if (foreign(devices)) { t = PH ? L('Bu telefon boshqa akkauntga ulangan', 'This phone is connected to another account', 'Этот телефон подключён к другому аккаунту') : L('Bu kompyuter boshqa akkauntga ulangan', 'This computer is connected to another account', 'Этот компьютер подключён к другому аккаунту'); b = L('Shu akkauntga ulash', 'Connect to this account', 'Подключить к этому'); }
    else return perms();
    return '<div class="fg-card desk-pair" role="status"><b>' + E(t) + '</b>' + (b ? '<button type="button" class="fg-btn" data-desk-pair>' + E(b) + '</button>' : '') + '</div>';
  }

  // ---------- 📱 Telefon ruxsatlari: nima uchun kerakligi yozilgan, tugma telefon sozlamasini ochadi ----------
  // [kalit, majburiymi, nomi, izohi]. Majburiylari berilmasa hisob yoki blok ishlamaydi.
  function permList() {
    return [['usage', 1, L('Ilovalar vaqtini ko\'rish', 'See time spent in apps', 'Видеть время в приложениях'), L('Vaqtni hisoblash uchun', 'To count your time', 'Чтобы считать время')],
      ['overlay', 1, L('Boshqa ilova ustidan ko\'rinish', 'Show over other apps', 'Показывать поверх приложений'), L('Limit tugaganda ilovani yopish uchun', 'To close an app when its limit runs out', 'Чтобы закрывать приложение по лимиту')],
      ['notif', 1, L('Bildirishnomalar', 'Notifications', 'Уведомления'), L('Limit tugashidan oldin aytish uchun', 'To warn you before a limit runs out', 'Чтобы предупредить заранее')],
      ['sites', 0, L('Brauzerdagi saytlar', 'Websites in the browser', 'Сайты в браузере'), L('Ixtiyoriy. Saytlar, Shorts va Reels uchun', 'Optional. For websites, Shorts and Reels', 'Необязательно. Для сайтов, Shorts и Reels')],
      ['battery', 0, L('Batareya cheklovisiz ishlash', 'No battery limits', 'Без ограничений батареи'), L('Ixtiyoriy. Ba\'zi telefonlar Timelatch\'ni o\'chirib qo\'yadi', 'Optional. Some phones shut Timelatch down', 'Необязательно. Некоторые телефоны закрывают Timelatch')]];
  }
  function permAll() { return permList().concat(P.perm && 'ads' in P.perm ? [['ads', 1, L('Reklamani bloklash', 'Block ads', 'Блокировка рекламы'), L('VPN ruxsati so\'raladi, lekin tashqi serverga ulanmaydi', 'Asks for VPN permission, but connects to no server', 'Запросит разрешение на VPN, но никуда не подключается')]] : []); }
  // all — Sozlamalar → Qurilmalar'da to'liq ro'yxat; aks holda faqat kerak bo'lganda chiqadi
  function perms(all) {
    if (!PH || !P.perm || !P.paired) return '';
    var l = permAll(), need = l.filter(function (x) { return x[1] && !P.perm[x[0]]; }), left = l.filter(function (x) { return !P.perm[x[0]]; });
    if (!all && (!left.length || (!need.length && lsGet('fgPermLater')))) return '';
    return '<section class="fg-card desk-perm"><b>' + E(need.length ? L('Ishlashi uchun ruxsat bering', 'Allow these to get started', 'Дайте разрешения для работы') : all ? L('Telefon ruxsatlari', 'Phone permissions', 'Разрешения телефона') : L('Yana ikki qadam qoldi', 'A couple more steps', 'Ещё пара шагов')) + '</b><ul>' +
      l.map(function (x) { var ok = P.perm[x[0]]; return '<li' + (ok ? ' class="ok"' : '') + '><span><b>' + E(x[2]) + '</b><small>' + E(x[3]) + '</small></span>' + (ok ? '<em>' + E(L('Yoqilgan', 'On', 'Включено')) + '</em>' : '<button type="button" class="fg-btn sm' + (x[1] ? '' : ' ghost') + '" data-desk-perm="' + x[0] + '">' + E(L('Yoqish', 'Turn on', 'Включить')) + '</button>') + '</li>'; }).join('') + '</ul>' +
      (!all && !need.length ? '<button type="button" class="link" data-desk-later>' + E(L('Keyinroq', 'Later', 'Позже')) + '</button>' : '') + '</section>';
  }

  D.on = async function (m) {
    if (m.t === 'state') {
      if (P.got && P.paired && !m.paired && uid()) lsSet('fgDeskOff', uid()); // foydalanuvchi o'zi uzdi — qayta ulab qo'ymaymiz
      var fresh = !P.paired && m.paired;
      P = { paired: m.paired, id: m.id, port: m.port, auto: m.auto, ax: m.ax, perm: m.perm || null, got: true };
      if (m.paired && busy) { busy = false; toast(PH ? L('Telefon ulandi', 'Phone connected', 'Телефон подключён') : L('Kompyuter ulandi', 'Computer connected', 'Компьютер подключён')); fresh = true; }
      if (fresh && uid()) { try { await window.LUFocusgate.reloadTg(); } catch (e) {} }
      redraw(); check();
    } else if (m.t === 'code') approve(m.code);
    else if (m.t === 'pairfail') { busy = false; failAt = Date.now(); redraw(); toast(L('Ulab bo\'lmadi. Internetni tekshiring.', 'Could not connect. Check your internet.', 'Не удалось подключить. Проверьте интернет.')); }
    else if (m.t === 'saved') toast(L('Yuklamalar papkasiga saqlandi: ', 'Saved to Downloads: ', 'Сохранено в Загрузки: ') + m.name);
    else if (m.t === 'savefail') toast(L('Faylni saqlab bo\'lmadi', 'Could not save the file', 'Не удалось сохранить файл'));
    else if (m.t === 'oauth') oauth(m.code);
  };

  // ---------- Google: sahifa tizim brauzerida ochiladi, bir martalik kod shu oynaga qaytadi (PKCE) ----------
  function client() {
    if (!g) g = sbCreate(SB_URL, SB_KEY, { auth: { flowType: 'pkce', storageKey: 'fgDeskAuth', detectSessionInUrl: false, autoRefreshToken: false } });
    return g;
  }
  async function google() {
    if (!P.port) { toast(L('Bir soniyadan keyin yana bosing', 'Try again in a second', 'Нажмите ещё раз через секунду')); D.post({ t: 'hello' }); return; }
    var back = new URL('desk.html', location.href); back.search = '?p=' + (PH ? 'android' : P.port);
    var r = await client().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back.href, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
    if (r.error || !r.data.url) { toast(L('Google ochilmadi', 'Could not open Google', 'Не удалось открыть Google')); return; }
    D.post({ t: 'open', url: r.data.url });
    toast(L('Brauzerda Google akkauntingizni tanlang', 'Choose your Google account in the browser', 'Выберите аккаунт Google в браузере'));
  }
  async function oauth(code) {
    var r = await client().auth.exchangeCodeForSession(code), s = r.data && r.data.session;
    if (r.error || !s) { toast(L('Kirib bo\'lmadi, qaytadan urinib ko\'ring', 'Sign-in failed, try again', 'Не удалось войти, попробуйте ещё раз')); return; }
    var x = await supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
    try { localStorage.removeItem('fgDeskAuth'); } catch (e) {}
    if (x.error) { toast(x.error.message); return; }
    var d = document.querySelector('dialog.dlg[open]'); if (d) d.close();
  }

  // ---------- Kirish ekrani (sayt bosh sahifasi o'rniga) ----------
  function login(box) {
    box.innerHTML = '<div class="desk-in"><img src="icons/logo.svg" alt="" width="72" height="72"><h1>Timelatch</h1>' +
      '<p>' + E(PH ? L('Kiring. Telefon va kompyuter bitta akkauntda ko\'rinadi.', 'Sign in. Your phone and computer show up in one account.', 'Войдите. Телефон и компьютер будут в одном аккаунте.') : L('Kiring. Kompyuter o\'zi ulanadi.', 'Sign in. This computer connects by itself.', 'Войдите. Компьютер подключится сам.')) + '</p>' +
      (HAS.google ? '<button type="button" class="btn primary" data-d="google">' + E(L('Google orqali kirish', 'Sign in with Google', 'Войти через Google')) + '</button>' : '') +
      '<button type="button" class="btn' + (HAS.google ? '' : ' primary') + '" data-d="login">' + E(L('Email va parol bilan', 'Email and password', 'Email и пароль')) + '</button>' +
      '<button type="button" class="link" data-d="register">' + E(L('Yangi akkaunt ochish', 'Create an account', 'Создать аккаунт')) + '</button></div>';
    box.onclick = function (e) {
      var b = e.target.closest('[data-d]'); if (!b) return;
      if (b.dataset.d === 'google') google(); else FGApp.openAuth(b.dataset.d);
    };
  }

  // ---------- Fayllar va tashqi havolalar ----------
  function saveBlob(url, name) {
    fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
      var f = new FileReader();
      f.onload = function () { D.post({ t: 'save', name: name, b64: String(f.result).split(',')[1] || '' }); };
      f.readAsDataURL(b);
    });
  }
  var click0 = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (/^blob:/.test(this.href) && this.download) saveBlob(this.href, this.download); else click0.call(this); };
  document.addEventListener('click', function (e) {
    var p = e.target.closest && e.target.closest('[data-desk-pair]');
    if (p) { pair(true); return; }
    if ((p = e.target.closest && e.target.closest('[data-desk-perm]'))) { D.post({ t: 'perm', k: p.dataset.deskPerm }); return; }
    if (e.target.closest && e.target.closest('[data-desk-later]')) { lsSet('fgPermLater', '1'); redraw(); return; }
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (/^blob:/.test(a.href) && a.download) { e.preventDefault(); saveBlob(a.href, a.download); return; }
    if (a.target === '_blank' || a.hasAttribute('download') || (u.origin + u.pathname).indexOf(location.origin + location.pathname.replace(/[^/]*$/, '')) !== 0) { e.preventDefault(); D.post({ t: 'open', url: u.href }); }
  }, true);
  window.open = function (u) { if (u) D.post({ t: 'open', url: new URL(u, location.href).href }); return null; };

  // ---------- Telefon: orqaga tugmasi, ulashish, mavzu ----------
  if (PH) {
    D.back = function () {
      var d = document.querySelector('dialog[open]'), s = document.querySelector('.fg-ov.on [data-fg-close], .fg-ov.on .fg-x');
      if (d) { d.close(); return true; }
      if (s) { s.click(); return true; }
      var t = document.querySelector('.fg-nav [data-fg-tab="today"]:not(.on)');
      if (t && uid()) { t.click(); window.scrollTo(0, 0); return true; }
      return false;
    };
    navigator.share = function (o) { D.post({ t: 'share', text: [o.text, o.url].filter(Boolean).join(' ') }); return Promise.resolve(); };
    navigator.canShare = function (o) { return !(o && o.files); };
    var theme = function () { D.post({ t: 'theme', dark: document.documentElement.dataset.theme === 'dark' }); };
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); theme();
  }
  D.post({ t: 'hello' });
  window.addEventListener('focus', function () { D.post({ t: 'hello' }); });
  return { phone: PH, perms: perms, sync: function () { if (PH) D.post({ t: 'sync' }); }, login: login, google: google, check: check, card: card, state: function () { return P; } };
})();
