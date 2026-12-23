// FocusGate — dastur oynasi ichida (Windows, Mac, Linux). Oynani agent/window_*.go ochadi va FGDesk ni qo'yadi.
// Bu yerda: kirish ekrani, Google orqali kirish (tizim brauzerida), kompyuterni o'zi ulash, fayl saqlash, tashqi havolalar.
var FGDeskUI = (function () {
  'use strict';
  var D = window.FGDesk, L = _cl;
  if (!D || typeof D.post !== 'function') return null;
  document.documentElement.classList.add('desk');
  var P = { paired: true, id: '', port: 0, got: false }, busy = false, failAt = 0, g = null;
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
    if (busy) t = L('Kompyuter ulanmoqda…', 'Connecting this computer…', 'Подключаем компьютер…');
    else if (!P.paired) { t = L('Bu kompyuter ulanmagan', 'This computer is not connected', 'Этот компьютер не подключён'); b = L('Ulash', 'Connect', 'Подключить'); }
    else if (foreign(devices)) { t = L('Bu kompyuter boshqa akkauntga ulangan', 'This computer is connected to another account', 'Этот компьютер подключён к другому аккаунту'); b = L('Shu akkauntga ulash', 'Connect to this account', 'Подключить к этому'); }
    else return '';
    return '<div class="fg-card desk-pair" role="status"><b>' + E(t) + '</b>' + (b ? '<button type="button" class="fg-btn" data-desk-pair>' + E(b) + '</button>' : '') + '</div>';
  }

  D.on = async function (m) {
    if (m.t === 'state') {
      if (P.got && P.paired && !m.paired && uid()) lsSet('fgDeskOff', uid()); // foydalanuvchi o'zi uzdi — qayta ulab qo'ymaymiz
      var fresh = !P.paired && m.paired;
      P = { paired: m.paired, id: m.id, port: m.port, auto: m.auto, ax: m.ax, got: true };
      if (m.paired && busy) { busy = false; toast(L('Kompyuter ulandi', 'Computer connected', 'Компьютер подключён')); fresh = true; }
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
    var back = new URL('desk.html', location.href); back.search = '?p=' + P.port;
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
    box.innerHTML = '<div class="desk-in"><img src="icons/logo.svg" alt="" width="72" height="72"><h1>FocusGate</h1>' +
      '<p>' + E(L('Kiring. Kompyuter o\'zi ulanadi.', 'Sign in. This computer connects by itself.', 'Войдите. Компьютер подключится сам.')) + '</p>' +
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
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (/^blob:/.test(a.href) && a.download) { e.preventDefault(); saveBlob(a.href, a.download); return; }
    if (a.target === '_blank' || a.hasAttribute('download') || (u.origin + u.pathname).indexOf(location.origin + location.pathname.replace(/[^/]*$/, '')) !== 0) { e.preventDefault(); D.post({ t: 'open', url: u.href }); }
  }, true);
  window.open = function (u) { if (u) D.post({ t: 'open', url: new URL(u, location.href).href }); return null; };

  D.post({ t: 'hello' });
  window.addEventListener('focus', function () { D.post({ t: 'hello' }); });
  return { login: login, google: google, check: check, card: card, state: function () { return P; } };
})();
