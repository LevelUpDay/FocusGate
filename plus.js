// ============================================================
// FocusGate — e'lonlar, fikr yuborish, xato hisoboti, taklif havolasi, fokus xonasi, ota-ona nazorati, bir bosishda rejim.
// app.js, more.js va focusgate.js chaqiradi: FGPlus.*
// ============================================================
var FGPlus = (function () {
  'use strict';
  var L = _cl, X = function () { return window.LUFocusgate._x; }, BASE = location.origin + location.pathname.replace(/[^/]*$/, '');
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function min(n) { return n + ' ' + L('daq', 'min', 'мин'); }
  function fail(e) { toast('⚠️ ' + (/Failed to fetch|NetworkError|Load failed/i.test((e && e.message) || '') ? L('Internet bilan muammo. Qayta urinib ko\'ring.', 'Connection problem. Try again.', 'Проблема со связью. Попробуйте ещё раз.') : L('Bajarib bo\'lmadi. Qayta urinib ko\'ring.', 'That didn\'t work. Try again.', 'Не получилось. Попробуйте ещё раз.'))); }
  async function rpc(n, a) { var r = await supabase.rpc(n, a || {}); if (r.error) throw r.error; return r.data; }
  function face(p) { return /^https:\/\//.test(p.photo || '') ? '<img class="fgp-f" src="' + E(p.photo) + '" alt="" referrerpolicy="no-referrer">' : '<i class="fgp-f">' + E((p.name || '?').charAt(0).toUpperCase()) + '</i>'; }
  async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
  async function share(text, url) {
    if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.share) { try { await navigator.share({ text: text, url: url }); } catch (e) {} return; }
    if (await copy(url)) toast(L('Havola nusxalandi', 'Link copied', 'Ссылка скопирована')); else prompt(L('Havolani nusxalang', 'Copy the link', 'Скопируйте ссылку'), url);
  }

  // ---------- Xato hisoboti: faqat o'z kodimizdagi xatolar, bir xili bir marta ----------
  var ERR = { seen: {}, n: 0 };
  function report(msg, stack) {
    msg = String(msg || ''); stack = String(stack || '').replace(/[?#][^\s:)]*/g, '');
    if (!S.cloudUserId || !msg || ERR.n >= 5 || ERR.seen[msg] || /Script error|ResizeObserver|Failed to fetch|NetworkError|Load failed|Abort|fetch|timeout/i.test(msg)) return;
    if (stack && stack.indexOf(BASE) === -1) return; // brauzer kengaytmalarining xatosi
    ERR.seen[msg] = 1; ERR.n++;
    supabase.rpc('fg_error_log', { p_ver: window.LUFocusgate ? window.LUFocusgate.version : '', p_msg: msg.slice(0, 300), p_stack: stack.slice(0, 2500), p_os: agent() }).then(function () {}, function () {});
  }
  window.addEventListener('error', function (e) { if (e.message && (e.filename || '').indexOf(BASE) === 0) report(e.message, (e.error && e.error.stack) || e.filename.split(/[?#]/)[0] + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; if (r && r.stack) report(r.message || r, r.stack); });
  function agent() { var u = navigator.userAgent, b = /Firefox\/(\d+)/.exec(u) || /(Edg|OPR|YaBrowser|Chrome)\/(\d+)/.exec(u) || /(Safari)\//.exec(u) || ['']; return (b[0] + ' ' + (/Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '')).trim(); }

  // ---------- Fikr yuborish ----------
  function feedback() {
    var kind = 'idea', d = FGApp.dialog(L('Fikr yuborish', 'Send feedback', 'Отправить отзыв'), '<form novalidate><div class="fgp-seg" role="group">' + [['idea', L('Taklif', 'Idea', 'Идея')], ['bug', L('Xato', 'Problem', 'Ошибка')], ['other', L('Boshqa', 'Other', 'Другое')]].map(function (k) { return '<button type="button" aria-pressed="' + (k[0] === kind) + '" data-k="' + k[0] + '">' + E(k[1]) + '</button>'; }).join('') + '</div>' +
      '<label>' + E(L('Nima bo\'ldi yoki nima qo\'shaylik?', 'What happened, or what should we add?', 'Что случилось или что добавить?')) + '<textarea name="t" maxlength="2000" rows="5"></textarea></label><p>' + E(L('Javob shu saytda chiqadi. Xabarga FocusGate versiyasi va brauzer nomi qo\'shiladi.', 'The reply appears on this site. Your FocusGate version and browser name are attached.', 'Ответ появится на этом сайте. К сообщению добавятся версия FocusGate и название браузера.')) + '</p>' + FGApp.submit(L('Yuborish', 'Send', 'Отправить')) + '</form>');
    d.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { kind = b.dataset.k; d.querySelectorAll('[data-k]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }; });
    d.querySelector('textarea').focus();
    FGApp.onSubmit(d, async function (v) {
      if ((v.t || '').trim().length < 3) return L('Bir-ikki so\'z yozing', 'Write a few words', 'Напишите пару слов');
      var x = X(), r = await supabase.rpc('fg_feedback_send', { p_kind: kind, p_body: v.t.trim(), p_ctx: { v: window.LUFocusgate.version, b: agent(), tab: x.UI.tab || 'today', dev: x.FG.devices.map(function (q) { return x.devKind(q) + ' ' + String(q.agent_version || '').replace(/^\w+-/, ''); }).join(', ').slice(0, 300) } });
      if (r.error) return L('Yuborib bo\'lmadi. Qayta urinib ko\'ring.', 'Could not send it. Try again.', 'Не удалось отправить. Попробуйте ещё раз.');
      if (!r.data.ok) return L('Bugun juda ko\'p xabar yubordingiz. Ertaga davom eting.', 'That\'s a lot for one day. Please continue tomorrow.', 'На сегодня достаточно. Продолжите завтра.');
      d.close(); toast(L('Yuborildi. Rahmat!', 'Sent. Thank you!', 'Отправлено. Спасибо!'));
    });
  }

  // ---------- E'lonlar va fikrga javob ----------
  var NW = { list: [], replies: [], at: 0 };
  function hid() { try { return JSON.parse(lsGet('fgNewsHid') || '[]'); } catch (e) { return []; } }
  async function news() {
    if (!S.cloudUserId || Date.now() - NW.at < 300000) return; var first = !NW.at, uid = S.cloudUserId; NW.at = Date.now();
    var r = await supabase.rpc('fg_notices'); if (r.error || uid !== S.cloudUserId) return;
    var h = hid(), old = NW.list.concat(NW.replies).length; NW.list = r.data.news.filter(function (n) { return h.indexOf(n.id) === -1; }); NW.replies = r.data.replies; drawNews();
    if (!first && NW.list.concat(NW.replies).length > old) FGMore.push('news', 'FocusGate', NW.replies.length ? NW.replies[0].reply : txt(NW.list[0]));
  }
  function txt(n) { return n[LANG] || n.uz; }
  function drawNews() {
    var b = document.getElementById('notices'); if (!b) return; b.hidden = !S.cloudUserId || document.body.classList.contains('guest') || !(NW.list.length + NW.replies.length);
    b.innerHTML = NW.replies.map(function (n) { return '<div><p><small>' + E(L('Fikringizga javob', 'Reply to your feedback', 'Ответ на ваш отзыв')) + ' · ' + E(n.body.length > 60 ? n.body.slice(0, 60) + '…' : n.body) + '</small>' + E(n.reply) + '</p><button type="button" data-fgp="rok" data-v="' + n.id + '" aria-label="' + E(L('Yopish', 'Close', 'Закрыть')) + '">✕</button></div>'; }).join('') +
      NW.list.map(function (n) { return '<div><p>' + (n.me ? '<small>' + E(L('Sizga FocusGate\'dan xabar', 'Message for you from FocusGate', 'Сообщение для вас от FocusGate')) + '</small>' : '') + E(txt(n)) + (/^https:\/\//.test(n.link) ? ' <a href="' + E(n.link) + '" target="_blank" rel="noopener">' + E(L('Batafsil', 'Details', 'Подробнее')) + '</a>' : '') + '</p><button type="button" data-fgp="nok" data-v="' + n.id + '" aria-label="' + E(L('Yopish', 'Close', 'Закрыть')) + '">✕</button></div>'; }).join('');
  }

  // ---------- Taklif havolasi ----------
  var INV = { link: '', info: null };
  async function link(fresh) { if (!INV.link || fresh) INV.link = BASE + '?i=' + await rpc('fg_invite_link', { p_new: !!fresh }); return INV.link; }
  function linkNow() { return INV.link || BASE; }
  async function invite() { try { share(L('FocusGate\'da birga fokus qilamiz. Shu havola orqali kir:', 'Let\'s focus together on FocusGate:', 'Давай фокусироваться вместе в FocusGate:'), await link()); } catch (e) { fail(e); } }
  (function () { // ?i=… va #room=… — kirishgacha saqlanadi, manzildan olib tashlanadi
    var m = /[?&]i=([0-9a-f]{18})\b/.exec(location.search), r = /^#room=([A-Za-z0-9]{7})$/.exec(location.hash);
    if (m) lsSet('fgInvite', m[1] + '|' + Date.now()); if (r) lsSet('fgRoomGo', r[1].toUpperCase() + '|' + Date.now());
    if (m || r) history.replaceState(null, '', location.pathname + location.search.replace(/[?&]i=[^&]*/, '').replace(/^&/, '?') + (r ? '' : location.hash));
  })();
  function kept(k, ttl) { var p = String(lsGet(k) || '').split('|'); return p[0] && Date.now() - p[1] < ttl ? p[0] : ''; }
  function drop(k) { try { localStorage.removeItem(k); } catch (e) {} }
  // Bosh sahifada: kim taklif qilgani
  async function invited() {
    var t = kept('fgInvite', 7 * 86400000), b = document.getElementById('land-inv'); if (!t || !b || S.cloudUserId) return;
    try { INV.info = INV.info || await rpc('fg_invite_info', { p_token: t }); } catch (e) { return; }
    b = document.getElementById('land-inv'); if (b && INV.info) { b.innerHTML = face(INV.info) + '<span>' + E(L(INV.info.name + ' sizni taklif qildi. Akkaunt ochsangiz, darrov do\'st bo\'lasiz.', INV.info.name + ' invited you. Create an account and you\'ll be friends right away.', INV.info.name + ' приглашает вас. Создайте аккаунт, и вы сразу станете друзьями.')) + '</span>'; b.hidden = false; }
  }
  async function afterLogin() {
    var t = kept('fgInvite', 7 * 86400000), r = kept('fgRoomGo', 3 * 3600000), uid = S.cloudUserId;
    if (t) try {
      var i = await rpc('fg_invite_info', { p_token: t }); if (uid !== S.cloudUserId) return;
      if (!i || i.me || i.friends) drop('fgInvite');
      else {
        var d = FGApp.dialog(L('Do\'st bo\'lasizmi?', 'Become friends?', 'Стать друзьями?'), '<div class="fgp-who">' + face(i) + '<b>' + E(i.name) + '</b></div><p>' + E(L('Do\'stlar bir-birining fokus va ekran vaqtini reytingda ko\'radi. Buni Sozlamalarda o\'chirsa bo\'ladi.', 'Friends see each other\'s focus and screen time in the ranking. You can turn this off in Settings.', 'Друзья видят время фокуса и экрана друг друга в рейтинге. Это можно выключить в настройках.')) + '</p><div class="fgp-two"><button type="button" class="btn" data-n>' + E(L('Yo\'q', 'No', 'Нет')) + '</button><button type="button" class="btn primary" data-y>' + E(L('Do\'st bo\'lish', 'Become friends', 'Стать друзьями')) + '</button></div>');
        d.querySelector('[data-n]').onclick = function () { drop('fgInvite'); d.close(); };
        d.querySelector('[data-y]').onclick = async function () { this.disabled = true; try { await rpc('fg_invite_accept', { p_token: t }); drop('fgInvite'); d.close(); toast(L('Endi do\'stsiz: ', 'You are now friends: ', 'Теперь вы друзья: ') + i.name); FGApp.syncFriends(); } catch (e) { this.disabled = false; fail(e); } };
        await new Promise(function (ok) { d.addEventListener('close', ok); });
      }
    } catch (e) {}
    if (r) { drop('fgRoomGo'); X().UI.tab = 'block'; X().rerender(); roomJoin(r); } else roomSync(true);
  }

  // ---------- Fokus xonasi ----------
  var RM = { r: null, at: 0, end: 0, min: 25, busy: false };
  function setRoom(r) { RM.r = r; RM.at = Date.now(); RM.end = r && r.left != null ? Date.now() + r.left * 1000 : 0; roomFocus(); paintRoom(); }
  async function roomSync(force) {
    if (!S.cloudUserId || RM.busy || (!force && (!RM.r || document.hidden || Date.now() - RM.at < 5000))) return; RM.busy = true; var uid = S.cloudUserId;
    try { var r = await rpc('fg_room_state'); if (uid === S.cloudUserId) setRoom(r); } catch (e) { RM.at = Date.now(); } RM.busy = false;
  }
  // Xona boshlandi: shu akkauntning fokusi ham qolgan vaqtga yoqiladi (bir xonada bir marta)
  function roomFocus() {
    var x = X(), r = RM.r, left = RM.end - Date.now(); if (!r || !x.real() || left < 45000 || x.fgS().room === r.id || r.members.some(function (m) { return m.me && m.out; })) return;
    x.fgS().room = r.id; x.save(); if (x.focusLeft() <= 0) x.startFocus(Math.max(1, Math.round(left / 60000)), null);
  }
  async function roomDo(fn, a) { if (RM.busy) return; RM.busy = true; try { var r = await rpc(fn, a); if (r && r.error) toast(r.error === 'full' ? L('Xona to\'lgan (12 kishi)', 'The room is full (12 people)', 'Комната заполнена (12 человек)') : L('Bu xona yopilgan yoki kod noto\'g\'ri', 'This room is closed or the code is wrong', 'Комната закрыта или код неверный')); else setRoom(r || null); } catch (e) { fail(e); } RM.busy = false; }
  function roomJoin(c) { return roomDo('fg_room_join', { p_code: c }); }
  function roomEnd() { if (RM.r && RM.end - Date.now() > 45000 && X().fgS().room === RM.r.id) { RM.r = null; supabase.rpc('fg_room_leave').then(function () { roomSync(true); }, function () {}); } }
  function clock(ms) { return X().mmss(Math.max(0, ms)); }
  function roomInner() {
    var r = RM.r, x = X(), h = '<div class="fg-pn-h"><h2>' + E(L('Birga fokus', 'Focus together', 'Фокус вместе')) + '</h2></div>';
    if (!r) return h + '<p class="fg-pn-p">' + E(L('Xona oching va havolasini do\'stlaringizga yuboring. Hammada fokus bir vaqtda boshlanadi, kim chiqib ketgani ko\'rinadi.', 'Open a room and send the link to friends. Focus starts for everyone at once, and you see who leaves.', 'Откройте комнату и отправьте ссылку друзьям. Фокус начнётся у всех сразу, и видно, кто вышел.')) + '</p>' +
      '<div class="fgp-new"><div class="fg-chips">' + [25, 45, 60, 90].map(function (m) { return '<button type="button" class="' + (RM.min === m ? 'on' : '') + '" data-fgp="rmin" data-v="' + m + '">' + min(m) + '</button>'; }).join('') + '</div><button type="button" class="fg-btn" data-fgp="rnew">' + E(L('Xona ochish', 'Open a room', 'Открыть комнату')) + '</button></div>' +
      '<form class="fgp-code" data-fgp-room><input class="fg-in" maxlength="7" autocomplete="off" autocapitalize="characters" placeholder="' + E(L('Xona kodi', 'Room code', 'Код комнаты')) + '" aria-label="' + E(L('Xona kodi', 'Room code', 'Код комнаты')) + '"><button class="fg-btn ghost" type="submit">' + E(L('Kirish', 'Join', 'Войти')) + '</button></form>';
    var run = RM.end > 0, over = run && RM.end <= Date.now(), inn = r.members.filter(function (m) { return !m.out; }).length;
    h += '<div class="fgp-rm"><b class="fg-timer" data-fgp-clock>' + (run ? clock(RM.end - Date.now()) : r.min + ':00') + '</b><span>' + E(over ? L('Tugadi. Oxirigacha qolganlar: ' + inn, 'Done. Stayed to the end: ' + inn, 'Готово. Остались до конца: ' + inn) : run ? L('Fokusda: ' + inn + ' kishi', inn + ' focusing', 'В фокусе: ' + inn) : L('Kod: ', 'Code: ', 'Код: ') + r.code) + '</span></div>' +
      '<ul class="fgp-mem">' + r.members.map(function (m) { return '<li' + (m.out ? ' class="out"' : '') + '>' + face(m) + '<b>' + E(m.me ? L('Siz', 'You', 'Вы') : m.name) + '</b><small>' + E(m.out ? L('chiqib ketdi', 'left', 'вышел(а)') : over ? L('oxirigacha qoldi', 'stayed to the end', 'до конца') : run ? L('fokusda', 'focusing', 'в фокусе') : m.host ? L('xona egasi', 'host', 'ведущий') : L('tayyor', 'ready', 'готов')) + '</small></li>'; }).join('') + '</ul><div class="fgp-two">' +
      '<button type="button" class="fg-btn ghost" data-fgp="rout">' + E(over ? L('Yopish', 'Close', 'Закрыть') : L('Chiqish', 'Leave', 'Выйти')) + '</button>' + (over ? '<button type="button" class="fg-btn" data-fgp="rnew">' + E(L('Yana bitta', 'One more', 'Ещё раз')) + '</button>' : '<button type="button" class="fg-btn' + (run || !r.host ? '' : ' ghost') + '" data-fgp="rlink">' + E(L('Havolani yuborish', 'Send link', 'Отправить ссылку')) + '</button>') + (!run && r.host ? '<button type="button" class="fg-btn" data-fgp="rgo">' + E(L('Boshlash', 'Start', 'Начать')) + '</button>' : '') + '</div>' +
      (!run && !r.host ? '<p class="fg-pn-p">' + E(L('Xona egasi boshlashini kuting. Shu sahifa ochiq tursin.', 'Wait for the host to start. Keep this page open.', 'Ждите, пока ведущий начнёт. Не закрывайте страницу.')) + '</p>' : '') + (x.real() ? '' : '<p class="fg-pn-p">' + E(L('Kompyuter ulanmagan: sizda hech narsa yopilmaydi.', 'No computer connected: nothing will be closed for you.', 'Компьютер не подключён: у вас ничего не закроется.')) + '</p>');
    return h;
  }
  function roomHtml() { return S.cloudUserId ? '<section class="fg-pn" data-fgp-rm>' + roomInner() + '</section>' : ''; }
  function paintRoom() { var b = document.querySelector('[data-fgp-rm]'); if (b && !(b.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) b.innerHTML = roomInner(); }

  // ---------- Ota-ona nazorati ----------
  var FM = { d: null, at: 0, tab: 0 };
  async function famLoad(force) {
    if (!S.cloudUserId || (!force && Date.now() - FM.at < 60000)) return; FM.at = Date.now(); var uid = S.cloudUserId, was = JSON.stringify((FM.d || {}).parents || []);
    var r = await supabase.rpc('fg_family_state', { p_day: X().dayStr(0) }); if (r.error || uid !== S.cloudUserId) return; FM.d = r.data;
    if (was !== JSON.stringify(r.data.parents) && X().UI.tab === 'limits') X().rerender();
  }
  function parented() { return !!(FM.d && FM.d.parents.length); }
  function famRules() { return FM.d ? FM.d.parents.reduce(function (a, p) { return a.concat(p.rules.map(function (r) { return Object.assign({ by: p.name }, r); })); }, []) : []; }
  function ruleTxt(r) { var dn = X().DAYS(); return r.kind === 'always' ? L('Doim yopiq', 'Always closed', 'Всегда закрыто') : r.kind === 'daily' ? L('Kuniga ' + X().fmt(r.minutes), X().fmt(r.minutes) + ' a day', X().fmt(r.minutes) + ' в день') : r.from + '–' + r.to + ' ' + L('yopiq', 'closed', 'закрыто') + (r.days.length && r.days.length < 7 ? ' · ' + r.days.map(function (d) { return dn[d - 1]; }).join(', ') : ''); }
  function plain(t) { return String(t).replace(/^[^A-Za-z0-9\u0400-\u04FF]+\s*/, ''); }
  function rname(r) { return r.app.indexOf('cat:') === 0 ? plain(X().labelOf(r.app)) : r.label || X().labelOf(r.app); }
  // Farzandning Limitlar sahifasida: ota-ona qo'yganlari (o'zgartirib bo'lmaydi)
  function famLimits() {
    var l = famRules(); if (!l.length) return '';
    return X().pn(L('Ota-onangiz qo\'ygan', 'Set by your parent', 'Установил родитель'), l.length, '', null, '<div class="fg-list">' + l.map(function (r) { var u = r.kind === 'daily' ? X().usedMin(r.app, 0) : null; return '<div class="fg-row">' + X().tileFor(r.app) + '<span class="fg-row-m"><span class="fg-row-n"><b>' + E(rname(r)) + '</b><small>' + E(ruleTxt(r) + (u == null ? '' : ' · ' + L('ishlatildi: ', 'used: ', 'использовано: ') + X().fmt(u))) + '</small></span></span>🔒</div>'; }).join('') + '</div>');
  }
  var SITES = ['site:youtube', 'site:tiktok', 'site:instagram', 'site:telegram', 'site:facebook', 'site:roblox', 'site:discord', 'site:twitch', 'telegram.exe', 'discord.exe', 'steam.exe'];
  async function family(view) {
    var x = X(), o = x.openSheet('<div data-fam class="fgp-fam"><p class="fg-p">…</p></div>'), box = o.querySelector('[data-fam]');
    try { await famLoad(true); } catch (e) {} if (!FM.d) { box.innerHTML = '<p class="fg-p">' + E(L('Yuklab bo\'lmadi. Internetni tekshiring.', 'Could not load. Check your connection.', 'Не удалось загрузить. Проверьте интернет.')) + '</p>'; return; }
    function again(v) { view = v; draw(); }
    async function act(fn, a, ok) { try { var r = await rpc(fn, a); await famLoad(true); if (ok) toast(ok); again(null); return r; } catch (e) { fail(e); } }
    function kid(c) {
      var tot = c.days[6] || 0, mx = Math.max.apply(null, c.days.concat([60])), on = c.devs.some(function (d) { return d.seen && Date.now() - new Date(d.seen) < 180000; }), now = new Date();
      var have = c.rules.map(function (r) { return r.app; });
      return '<section class="fgp-kid" data-kid="' + E(c.id) + '"><div class="fgp-kh">' + face(c) + '<div><b>' + E(c.name) + '</b><small>' + E(!c.devs.length ? L('Kompyuteri hali ulanmagan', 'No computer connected yet', 'Компьютер ещё не подключён') : on ? L('Hozir onlayn', 'Online now', 'Сейчас онлайн') : L('Oxirgi aloqa: ', 'Last seen: ', 'Был(а) в сети: ') + (c.devs[0].seen ? new Date(c.devs[0].seen).toLocaleString(LANG === 'uz' ? 'ru' : LANG, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')) + '</small></div><span><b>' + E(x.fmt(tot)) + '</b><small>' + E(L('bugun', 'today', 'сегодня')) + '</small></span></div>' +
        (c.leave_at ? '<p class="fgp-warn">' + E(L('Farzandingiz uzishni so\'radi. ' + when(c.leave_at) + ' da limitlaringiz bekor bo\'ladi.', 'Your child asked to disconnect. Your limits end at ' + when(c.leave_at) + '.', 'Ребёнок попросил отключиться. Ваши лимиты перестанут действовать ' + when(c.leave_at) + '.')) + '</p>' : '') +
        '<div class="fgp-wk" role="img" aria-label="' + E(L('Oxirgi 7 kun', 'Last 7 days', 'Последние 7 дней')) + '">' + c.days.map(function (m, i) { var d = new Date(now); d.setDate(d.getDate() - 6 + i); return '<span title="' + E(x.fmt(m)) + '"><i style="height:' + (m ? Math.max(4, m / mx * 100) : 0).toFixed(0) + '%"></i><small>' + E(x.DAYS()[(d.getDay() + 6) % 7]) + '</small></span>'; }).join('') + '</div>' +
        (c.apps.length ? '<ul class="fgp-apps">' + c.apps.filter(function (a) { return a[2] > 0; }).slice(0, 6).map(function (a) { return '<li>' + x.tileFor(a[0], 'sm') + '<b>' + E(a[1] || x.labelOf(a[0])) + '</b><span>' + E(x.fmt(a[2])) + '</span>' + (have.indexOf(a[0]) === -1 ? '<button type="button" class="fg-btn sm ghost" data-lim="' + E(a[0]) + '" data-l="' + E(a[1] || '') + '">' + E(L('Limit', 'Limit', 'Лимит')) + '</button>' : '🔒') + '</li>'; }).join('') + '</ul>' : '') +
        '<h4>' + E(L('Siz qo\'ygan limitlar', 'Limits you set', 'Ваши лимиты')) + '</h4>' + (c.rules.length ? '<ul class="fgp-apps">' + c.rules.map(function (r, i) { return '<li>' + x.tileFor(r.app, 'sm') + '<b>' + E(rname(r)) + '<small>' + E(ruleTxt(r)) + '</small></b><button type="button" class="fg-del" data-rm="' + i + '" aria-label="' + E(L('O\'chirish', 'Delete', 'Удалить')) + '">✕</button></li>'; }).join('') + '</ul>' : '<p class="fg-p">' + E(L('Hali yo\'q.', 'None yet.', 'Пока нет.')) + '</p>') +
        '<div class="fgp-two"><button type="button" class="fg-btn ghost danger" data-off>' + E(L('Uzish', 'Disconnect', 'Отключить')) + '</button><button type="button" class="fg-btn" data-lim="">' + E(L('Limit qo\'shish', 'Add a limit', 'Добавить лимит')) + '</button></div></section>';
    }
    function when(t) { return new Date(t).toLocaleString(LANG === 'uz' ? 'ru' : LANG, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    function saveRules(c, rules, ok) { return act('fg_family_rules', { p_child: c.id, p_rules: rules }, ok); }
    function addForm(c, app, label) {
      var kind = 'daily', m = 60, days = [], T = {}; ['cat:games', 'cat:social', 'cat:fun'].concat(SITES).forEach(function (a) { T[a] = plain(x.labelOf(a)); }); c.apps.forEach(function (a) { T[a[0]] = a[1] || x.labelOf(a[0]); }); if (app) T[app] = label || T[app] || app;
      var opt = Object.keys(T).sort(function (a, b) { return (b.indexOf('cat:') === 0) - (a.indexOf('cat:') === 0); });
      box.innerHTML = '<h3>' + E(c.name + ': ' + L('yangi limit', 'new limit', 'новый лимит')) + '</h3><div class="fg-lbl">' + E(L('Nimaga', 'For', 'Для чего')) + '</div><select class="fg-in" data-app>' + opt.map(function (a) { return '<option value="' + E(a) + '"' + (a === app ? ' selected' : '') + '>' + E(T[a] + (a.indexOf('cat:') === 0 ? ' (' + L('hammasi', 'all', 'все') + ')' : a.indexOf('site:') === 0 ? ' (' + L('sayt', 'site', 'сайт') + ')' : '')) + '</option>'; }).join('') + '<option value="">' + E(L('Boshqa sayt…', 'Another site…', 'Другой сайт…')) + '</option></select><input class="fg-in" data-site hidden placeholder="example.com" autocapitalize="off">' +
        '<div class="fg-lbl">' + E(L('Qanday', 'How', 'Как')) + '</div><div class="fg-seg wide">' + [['daily', L('Kunlik vaqt', 'Daily time', 'Время в день')], ['schedule', L('Soatlarda yopiq', 'Closed hours', 'Закрыто по часам')], ['always', L('Butunlay', 'Always closed', 'Полностью')]].map(function (k) { return '<button type="button" data-k="' + k[0] + '" class="' + (k[0] === kind ? 'on' : '') + '">' + E(k[1]) + '</button>'; }).join('') + '</div>' +
        '<div data-b="daily" class="fg-chips">' + [15, 30, 60, 90, 120, 180].map(function (n) { return '<button type="button" data-n="' + n + '" class="' + (n === m ? 'on' : '') + '">' + E(x.fmt(n)) + '</button>'; }).join('') + '</div><div data-b="schedule" hidden><div class="fg-days">' + x.DAYS().map(function (n, i) { return '<button type="button" class="on" data-d="' + (i + 1) + '">' + E(n) + '</button>'; }).join('') + '</div><div class="fg-times"><label>' + E(L('Dan', 'From', 'С')) + '<input type="time" class="fg-in" data-from value="22:00"></label><label>' + E(L('Gacha', 'To', 'До')) + '<input type="time" class="fg-in" data-to value="07:00"></label></div></div>' +
        '<div class="fg-acts"><button type="button" class="fg-btn ghost" data-back>' + E(L('Orqaga', 'Back', 'Назад')) + '</button><button type="button" class="fg-btn" data-save>' + E(L('Saqlash', 'Save', 'Сохранить')) + '</button></div>';
      var q = function (s) { return box.querySelector(s); }, all = function (s, f) { box.querySelectorAll(s).forEach(f); };
      q('[data-app]').onchange = function () { q('[data-site]').hidden = !!this.value; if (!this.value) q('[data-site]').focus(); };
      all('[data-k]', function (b) { b.onclick = function () { kind = b.dataset.k; all('[data-k]', function (z) { z.classList.toggle('on', z === b); }); all('[data-b]', function (z) { z.hidden = z.dataset.b !== kind; }); }; });
      all('[data-n]', function (b) { b.onclick = function () { m = +b.dataset.n; all('[data-n]', function (z) { z.classList.toggle('on', z === b); }); }; });
      all('[data-d]', function (b) { b.onclick = function () { b.classList.toggle('on'); }; });
      q('[data-back]').onclick = function () { again(null); };
      q('[data-save]').onclick = async function () {
        var a = q('[data-app]').value, lb = T[a]; if (!a) { a = x.siteFrom(q('[data-site]').value); if (!a) { toast(L('Sayt manzilini yozing, masalan example.com', 'Type a site address, like example.com', 'Введите адрес сайта, например example.com')); return; } a = a.app || a; lb = x.labelOf(a); }
        all('[data-d].on', function (b) { days.push(+b.dataset.d); }); if (kind === 'schedule' && !days.length) { toast(L('Kamida bitta kun tanlang', 'Pick at least one day', 'Выберите хотя бы один день')); return; }
        var fr = q('[data-from]').value, to = q('[data-to]').value; if (kind === 'schedule' && (!fr || !to || fr === to)) { days = []; toast(L('Boshlanish va tugash vaqtini tanlang', 'Pick a start and an end time', 'Выберите время начала и конца')); return; }
        this.disabled = true; var ok = await saveRules(c, c.rules.filter(function (r) { return !(r.app === a && r.kind === kind); }).concat([{ id: Date.now().toString(36), app: a, label: a.indexOf('cat:') === 0 ? '' : lb, kind: kind, minutes: m, days: days.length === 7 ? [] : days, from: fr, to: to }]), L('Saqlandi. Bir daqiqada ishlay boshlaydi.', 'Saved. It takes effect within a minute.', 'Сохранено. Заработает в течение минуты.')); if (!ok && this.isConnected) { this.disabled = false; days = []; }
      };
    }
    async function codeView() {
      box.innerHTML = '<h3>' + E(L('Farzandni ulash', 'Connect your child', 'Подключить ребёнка')) + '</h3><div class="fg-code" data-c>…</div><ol class="fgm-ol"><li><b>' + E(L('Farzandingiz o\'z akkauntini ochadi', 'Your child creates their own account', 'Ребёнок создаёт свой аккаунт')) + '</b><span>' + E(L('Shu saytda, o\'z kompyuterida.', 'On this site, on their computer.', 'На этом сайте, на своём компьютере.')) + '</span></li><li><b>' + E(L('Kompyuterni ulaydi', 'They connect the computer', 'Подключает компьютер')) + '</b><span>' + E(L('Dastur va brauzer kengaytmasini o\'rnatadi.', 'They install the app and the browser extension.', 'Устанавливает программу и расширение браузера.')) + '</span></li><li><b>' + E(L('Kodni kiritadi', 'They enter the code', 'Вводит код')) + '</b><span>' + E(L('Akkaunt menyusi → Ota-ona nazorati → Menda kod bor. Kod 30 daqiqa ishlaydi.', 'Account menu → Parental control → I have a code. The code works for 30 minutes.', 'Меню аккаунта → Родительский контроль → У меня есть код. Код действует 30 минут.')) + '</span></li></ol><div class="fg-acts"><button type="button" class="fg-btn ghost" data-back>' + E(L('Orqaga', 'Back', 'Назад')) + '</button><button type="button" class="fg-btn" data-ref>' + E(L('Ulandi, tekshirish', 'Done, check', 'Готово, проверить')) + '</button></div>';
      box.querySelector('[data-back]').onclick = function () { again(null); };
      box.querySelector('[data-ref]').onclick = async function () { var n = FM.d.children.length; await famLoad(true); if (FM.d.children.length > n) again(null); else toast(L('Hali kod kiritilmagan', 'The code hasn\'t been entered yet', 'Код ещё не введён')); };
      try { var c = await rpc('fg_family_code'); if (box.querySelector('[data-c]')) box.querySelector('[data-c]').textContent = c.slice(0, 4) + ' ' + c.slice(4); } catch (e) { fail(e); again(null); }
    }
    function joinView() {
      box.innerHTML = '<h3>' + E(L('Kodni kiriting', 'Enter the code', 'Введите код')) + '</h3><p class="fg-p">' + E(L('Kodni ota-onangiz o\'z akkauntidan beradi.', 'Your parent gives you the code from their account.', 'Код даёт родитель из своего аккаунта.')) + '</p><form><input class="fg-in" maxlength="9" autocomplete="off" autocapitalize="characters" aria-label="' + E(L('Kod', 'Code', 'Код')) + '"><div class="fg-acts"><button type="button" class="fg-btn ghost" data-back>' + E(L('Orqaga', 'Back', 'Назад')) + '</button><button type="submit" class="fg-btn">' + E(L('Davom etish', 'Continue', 'Продолжить')) + '</button></div></form>';
      box.querySelector('[data-back]').onclick = function () { again(null); }; box.querySelector('input').focus();
      box.querySelector('form').onsubmit = async function (e) {
        e.preventDefault(); var c = box.querySelector('input').value.replace(/\s/g, ''), p; try { p = await rpc('fg_family_info', { p_code: c }); } catch (er) { fail(er); return; }
        if (!p) { toast(L('Kod noto\'g\'ri yoki eskirgan', 'The code is wrong or has expired', 'Код неверный или устарел')); return; }
        box.innerHTML = '<div class="fgp-who">' + face(p) + '<b>' + E(p.name) + '</b></div><h3>' + E(L('Bu odam ota-onangizmi?', 'Is this your parent?', 'Это ваш родитель?')) + '</h3><ul class="fgp-li"><li>' + E(L('Qaysi ilova va saytda qancha vaqt o\'tkazganingizni ko\'radi.', 'They see how long you spend in each app and site.', 'Видит, сколько времени вы проводите в приложениях и на сайтах.')) + '</li><li>' + E(L('Siz o\'zgartira olmaydigan limit qo\'yadi.', 'They set limits you can\'t change.', 'Ставит лимиты, которые вы не сможете изменить.')) + '</li><li>' + E(L('Yozganlaringizni, xabarlaringizni va sahifa manzillarini ko\'rmaydi.', 'They can\'t see what you type, your messages or page addresses.', 'Не видит, что вы пишете, ваши сообщения и адреса страниц.')) + '</li><li>' + E(L('Istalgan payt uzishni so\'raysiz: 24 soatdan keyin uziladi.', 'You can ask to disconnect any time: it takes 24 hours.', 'Отключиться можно в любой момент: это займёт 24 часа.')) + '</li></ul><div class="fg-acts"><button type="button" class="fg-btn ghost" data-back>' + E(L('Yo\'q', 'No', 'Нет')) + '</button><button type="button" class="fg-btn" data-y>' + E(L('Ha, ulash', 'Yes, connect', 'Да, подключить')) + '</button></div>';
        box.querySelector('[data-back]').onclick = function () { again(null); };
        box.querySelector('[data-y]').onclick = async function () { this.disabled = true; try { var r = await rpc('fg_family_join', { p_code: c }); if (!r.ok) { toast(r.error === 'is_parent' ? L('Siz o\'zingiz ota-ona sifatida ulangansiz', 'You are connected as a parent yourself', 'Вы сами подключены как родитель') : r.error === 'max' ? L('Ko\'pi bilan 2 ta ota-ona ulanadi', 'Two parents at most', 'Не больше двух родителей') : L('Kod eskirgan', 'The code has expired', 'Код устарел')); again('join'); return; } await famLoad(true); again(null); } catch (er) { this.disabled = false; fail(er); } };
      };
    }
    function draw() {
      if (!document.body.contains(box)) return; var d = FM.d;
      if (view === 'code') return codeView(); if (view === 'join') return joinView();
      var h = '<h3>' + E(L('Ota-ona nazorati', 'Parental control', 'Родительский контроль')) + '</h3>';
      if (d.parents.length) h += d.parents.map(function (p) { return '<section class="fgp-kid" data-par="' + E(p.id) + '"><div class="fgp-kh">' + face(p) + '<div><b>' + E(p.name) + '</b><small>' + E(L('Limitlaringizni boshqaradi', 'Manages your limits', 'Управляет вашими лимитами')) + '</small></div></div>' + (p.rules.length ? '<ul class="fgp-apps">' + p.rules.map(function (r) { return '<li>' + x.tileFor(r.app, 'sm') + '<b>' + E(rname(r)) + '<small>' + E(ruleTxt(r)) + '</small></b></li>'; }).join('') + '</ul>' : '') +
        '<p class="fg-p">' + E(p.leave_at ? L('Uzish so\'raldi. ' + when(p.leave_at) + ' da uziladi.', 'Disconnect requested. It ends at ' + when(p.leave_at) + '.', 'Отключение запрошено. Завершится ' + when(p.leave_at) + '.') : L('Ilova va saytlardagi vaqtingizni ko\'radi. Yozganlaringizni ko\'rmaydi.', 'They see your time in apps and sites, not what you type.', 'Видит время в приложениях и на сайтах, но не то, что вы пишете.')) + '</p><button type="button" class="fg-btn ghost" data-lv="' + (p.leave_at ? '' : '1') + '">' + E(p.leave_at ? L('So\'rovni bekor qilish', 'Cancel the request', 'Отменить запрос') : L('Uzishni so\'rash (24 soat)', 'Ask to disconnect (24 h)', 'Запросить отключение (24 ч)')) + '</button></section>'; }).join('');
      else if (d.children.length) h += d.children.map(kid).join('') + '<button type="button" class="fg-add" data-go="code">＋ ' + E(L('Yana farzand qo\'shish', 'Add another child', 'Добавить ещё ребёнка')) + '</button>';
      else h += '<p class="fg-p">' + E(L('Farzandingiz kompyuteriga o\'z akkauntingizdan limit qo\'yasiz va vaqtini ko\'rasiz. Farzandingiz limitni o\'zgartira olmaydi.', 'Set limits on your child\'s computer from your own account and see their time. They can\'t change the limits.', 'Ставьте лимиты на компьютер ребёнка из своего аккаунта и смотрите его время. Ребёнок не сможет их изменить.')) + '</p><div class="fgp-pick"><button type="button" data-go="code"><b>' + E(L('Men ota-onaman', 'I\'m a parent', 'Я родитель')) + '</b><small>' + E(L('Kod olaman', 'Get a code', 'Получить код')) + '</small></button><button type="button" data-go="join"><b>' + E(L('Menda kod bor', 'I have a code', 'У меня есть код')) + '</b><small>' + E(L('Ota-onam berdi', 'From my parent', 'От родителя')) + '</small></button></div>';
      box.innerHTML = h;
      box.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { again(b.dataset.go); }; });
      box.querySelectorAll('[data-kid]').forEach(function (k) {
        var c = d.children.filter(function (z) { return z.id === k.dataset.kid; })[0];
        k.querySelectorAll('[data-lim]').forEach(function (b) { b.onclick = function () { addForm(c, b.dataset.lim, b.dataset.l); }; });
        k.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { b.disabled = true; saveRules(c, c.rules.filter(function (r, i) { return i !== +b.dataset.rm; }), L('Limit olib tashlandi', 'Limit removed', 'Лимит удалён')); }; });
        k.querySelector('[data-off]').onclick = function () { if (confirm(L(c.name + ' uzilsinmi? Siz qo\'ygan limitlar o\'chadi.', 'Disconnect ' + c.name + '? The limits you set will be removed.', 'Отключить ' + c.name + '? Ваши лимиты будут удалены.'))) act('fg_family_remove', { p_child: c.id }); };
      });
      box.querySelectorAll('[data-par]').forEach(function (k) { k.querySelector('[data-lv]').onclick = function () { act('fg_family_leave', { p_parent: k.dataset.par, p_on: this.dataset.lv === '1' }); }; });
    }
    draw();
  }

  // ---------- Bir bosishda: rejimlar va ongli ochish ----------
  var MD = [['💼', ['Ish kuni', 'Work day', 'Рабочий день'], ['cat:social', 'cat:games', 'cat:fun'], [1, 2, 3, 4, 5], '09:00', '18:00'], ['📚', ['Imtihon', 'Exam', 'Экзамен'], ['cat:social', 'cat:games', 'cat:fun'], [], '08:00', '20:00'], ['😴', ['Uyqu', 'Sleep', 'Сон'], ['cat:social', 'cat:games', 'cat:fun'], [], '23:00', '07:00']], MF = ['site:instagram', 'site:youtube', 'site:tiktok', 'telegram.exe'];
  function quickModes() { return '<div class="fgp-q">' + MD.map(function (m, i) { return '<button type="button" data-fgp="qm" data-v="' + i + '"><b>' + E(X().T(m[1])) + '</b><small>' + E((i === 1 ? L('darhol, o\'chirmaguningizcha', 'now, until you turn it off', 'сразу, пока не выключите') : (m[3].length ? L('Du–Ju ', 'Mon–Fri ', 'Пн–Пт ') : L('har kuni ', 'every day ', 'каждый день ')) + m[4] + '–' + m[5])) + '</small></button>'; }).join('') + '</div>'; }
  function quickMindful() { return '<div class="fg-chips">' + MF.map(function (a) { return '<button type="button" data-fgp="qf" data-v="' + a + '">' + E(X().labelOf(a)) + '</button>'; }).join('') + '</div>'; }

  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-fgp]'); if (!b) return; var k = b.dataset.fgp, v = b.dataset.v, x = X(), c = x.cfg();
    if (k === 'rok') { NW.replies = NW.replies.filter(function (n) { return n.id !== +v; }); drawNews(); supabase.rpc('fg_reply_seen', { p_id: +v }).then(function () {}, function () {}); }
    else if (k === 'nok') { NW.list = NW.list.filter(function (n) { return n.id !== +v; }); lsSet('fgNewsHid', JSON.stringify(hid().concat([+v]).slice(-50))); drawNews(); }
    else if (k === 'rmin') { RM.min = +v; paintRoom(); } else if (k === 'rnew') roomDo('fg_room_create', { p_min: RM.r ? RM.r.min : RM.min });
    else if (k === 'rgo') roomDo('fg_room_start');
    else if (k === 'rout') { var run = RM.end > Date.now(); if (run && c.strict && x.focusLeft() > 0) { toast('🔐 ' + L('Qat\'iy rejim: fokus tugaguncha chiqib bo\'lmaydi', 'Strict mode: you can\'t leave until focus ends', 'Строгий режим: нельзя выйти до конца фокуса')); return; } if (run && x.focusLeft() > 0 && x.fgS().room === RM.r.id) { x.stopFocus(); return; } await roomDo('fg_room_leave'); }
    else if (k === 'rlink') share(L('FocusGate xonasi, birga fokus qilamiz: ' + RM.r.code, 'FocusGate room, let\'s focus together: ' + RM.r.code, 'Комната FocusGate, фокусируемся вместе: ' + RM.r.code), BASE + '#room=' + RM.r.code);
    else if (k === 'family') family(); else if (k === 'invite') invite();
    else if (k === 'qm' || k === 'qf') {
      if (!x.real()) { x.needConnect(); return; }
      if (k === 'qf') { c.mindful = (c.mindful || []).concat([{ app: v, label: x.labelOf(v), on: true }]); }
      else { var m = MD[+v]; c.modes = (c.modes || []).concat([{ id: 'm' + Date.now().toString(36), name: x.T(m[1]), icon: m[0], apps: m[2].map(function (a) { return { app: a, label: x.labelOf(a) }; }), on: +v === 1, sched: +v !== 1, days: m[3], from: m[4], to: m[5] }]); }
      x.saveCfg(); x.rerender(); toast(L('Yoqildi', 'Turned on', 'Включено'));
    }
  });
  document.addEventListener('submit', function (e) { if (!e.target.matches('[data-fgp-room]')) return; e.preventDefault(); var i = e.target.querySelector('input'), c = i.value.trim(); i.blur(); if (c) roomJoin(c); });
  setInterval(function () {
    if (!S.cloudUserId || !window.LUFocusgate) return; var t = document.querySelector('[data-fgp-clock]');
    if (t && RM.end) { var l = RM.end - Date.now(); t.textContent = clock(l); if (l <= 0 && !RM.over) { RM.over = true; paintRoom(); } if (l > 0) RM.over = false; }
    roomSync(); if (!document.hidden) { news(); famLoad(); }
  }, 1000);

  return { feedback: feedback, invite: invite, link: link, linkNow: linkNow, invited: invited, family: family, parented: parented, famLimits: famLimits, roomHtml: roomHtml, roomEnd: roomEnd, quickModes: quickModes, quickMindful: quickMindful, drawNews: drawNews, _rm: RM,
    session: function () { NW = { list: [], replies: [], at: 0 }; FM = { d: null, at: 0 }; RM.r = null; RM.end = 0; INV.link = ''; ERR = { seen: {}, n: 0 }; drawNews(); if (S.cloudUserId) afterLogin(); } };
})();
