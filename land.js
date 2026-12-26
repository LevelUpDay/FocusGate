// ============================================================
// Timelatch — bosh sahifa: jonli darvoza (belgilar kirishga urinadi), yil hisobi, imkoniyatlar, o'rnatish.
// Mehmonga ham, akkauntga kirgan odamga ham (#home) ko'rinadi. app.js chaqiradi: FGLand.draw(user|null), FGLand.stop().
// ============================================================
var FGLand = (function () {
  'use strict';
  var L = _cl, $ = function (id) { return document.getElementById(id); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var CALM = matchMedia('(prefers-reduced-motion: reduce)'), USER = null, IO = null;

  // ---------- Darvoza ----------
  // 24 ta panjara = 24 soat. Yopiq soatda panjara to'liq tushadi. Bosib yoki sudrab o'zgartiriladi (namuna, saqlanmaydi).
  var GATE = { app: 0, sets: [[[9, 18]], [[8, 12], [13, 19]], [[0, 17], [21, 24]]], on: null, timer: 0 };
  function gateFill(i) { GATE.app = i; GATE.on = []; for (var h = 0; h < 24; h++) GATE.on[h] = GATE.sets[i].some(function (r) { return h >= r[0] && h < r[1]; }); }
  function gateApps() { return ['Instagram', 'YouTube', L('O\'yinlar', 'Games', 'Игры')]; }
  function hh(h) { return ('0' + (h % 24)).slice(-2) + ':00'; }
  function gateText() {
    var d = new Date(), h = d.getHours(), on = GATE.on, n = gateApps()[GATE.app], t = ('0' + h).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), k = 1;
    var total = on.filter(Boolean).length, pl = GATE.app === 2; // "O'yinlar" — ko'plik (ru/en)
    if (total === 24) return [t, L(n + ' kun bo\'yi yopiq.', n + (pl ? ' are' : ' is') + ' closed all day.', pl ? 'Игры закрыты весь день.' : n + ' закрыт весь день.')];
    if (!total) return [t, L(n + ' kun bo\'yi ochiq.', n + (pl ? ' are' : ' is') + ' open all day.', pl ? 'Игры открыты весь день.' : n + ' открыт весь день.')];
    while (on[(h + k) % 24] === on[h]) k++;
    var at = hh(h + k);
    return [t, on[h] ? L(n + ' yopiq. ' + at + ' da ochiladi.', n + (pl ? ' are' : ' is') + ' closed. ' + (pl ? 'Open' : 'Opens') + ' at ' + at + '.', (pl ? 'Игры закрыты. Откроются в ' : n + ' закрыт. Откроется в ') + at + '.')
      : L(n + ' ochiq. ' + at + ' da yopiladi.', n + (pl ? ' are' : ' is') + ' open. ' + (pl ? 'Close' : 'Closes') + ' at ' + at + '.', (pl ? 'Игры открыты. Закроются в ' : n + ' открыт. Закроется в ') + at + '.')];
  }
  function gateDraw() {
    var g = $('gate'); if (!g) return clearInterval(GATE.timer);
    var d = new Date(), h = d.getHours(), x = gateText();
    g.querySelectorAll('[data-h]').forEach(function (b, i) { b.setAttribute('aria-pressed', GATE.on[i]); b.classList.toggle('now', i === h); });
    g.querySelectorAll('[data-gapp]').forEach(function (b, i) { b.setAttribute('aria-pressed', i === GATE.app); });
    $('gate-now').textContent = x[0]; $('gate-st').textContent = x[1];
    g.style.setProperty('--now', (h + d.getMinutes() / 60) / 24);
  }
  function gateBind() {
    var g = $('gate'), bars = g.querySelector('.gate-bars'), paint = null;
    var at = function (e) { var r = bars.getBoundingClientRect(); return Math.max(0, Math.min(23, Math.floor((e.clientX - r.left) / r.width * 24))); };
    bars.addEventListener('pointerdown', function (e) { if (e.button) return; paint = !GATE.on[at(e)]; GATE.on[at(e)] = paint; bars.setPointerCapture(e.pointerId); gateDraw(); });
    bars.addEventListener('pointermove', function (e) { if (paint === null || GATE.on[at(e)] === paint) return; GATE.on[at(e)] = paint; gateDraw(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { bars.addEventListener(n, function () { paint = null; }); });
    // Klaviatura: ←/→ soatni tanlaydi, Enter yoki probel yopadi/ochadi
    bars.addEventListener('click', function (e) { if (e.detail === 0) { var b = e.target.closest('[data-h]'); if (b) { GATE.on[+b.dataset.h] = !GATE.on[+b.dataset.h]; gateDraw(); } } });
    bars.addEventListener('keydown', function (e) {
      var k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, b = e.target.closest('[data-h]'); if (!k || !b) return;
      e.preventDefault(); var n = bars.children[(+b.dataset.h + k + 24) % 24]; b.tabIndex = -1; n.tabIndex = 0; n.focus();
    });
    g.querySelectorAll('[data-gapp]').forEach(function (b) { b.onclick = function () { gateFill(+b.dataset.gapp); clearImps(); gateDraw(); if (CALM.matches) still(); }; });
    clearInterval(GATE.timer); GATE.timer = setInterval(gateDraw, 20000);
    gateDraw();
  }

  // ---------- Belgilar: tanlangan ilova darvozadan o'tishga urinadi ----------
  // Yopiq soat ustiga tushsa sakrab qaytadi, ochiq soatdan pastga tushib ketadi. Ushlab otsa ham bo'ladi.
  var KEYS = [['site:instagram'], ['site:youtube'], ['steam.exe', 'site:roblox', 'epicgameslauncher.exe', 'site:twitch']];
  var P = { on: false, raf: 0, t: 0, next: 0, n: 0, list: [], hit: 0, pass: 0, w: 0, rail: 0, h: 0, r: 20, max: 16, vis: true };
  function tile(k) { var b = (window.FG_ICONS || {})[k] || ['85552F', '']; return '<svg viewBox="0 0 24 24"><path fill="#fff" d="' + b[1] + '"/></svg>'; }
  function measure() {
    var a = $('gate-play'); if (!a) return;
    P.w = a.clientWidth; P.h = a.clientHeight; P.rail = a.querySelector('.gate-box').offsetTop; P.r = P.w < 560 ? 15 : 21; P.max = P.w < 560 ? 9 : 16;
  }
  function col(x) { return Math.max(0, Math.min(23, Math.floor(x / P.w * 24))); }
  // Ko'pi yopiq soatlar ustiga tushadi — darvoza ishlayotgani ko'rinsin
  function aim() { var s = []; GATE.on.forEach(function (v, h) { if (v) s.push(h); }); return s.length && Math.random() < .72 ? (s[Math.floor(Math.random() * s.length)] + .5) * P.w / 24 : P.r + Math.random() * (P.w - 2 * P.r); }
  function spawn(x, y) {
    var ks = KEYS[GATE.app], k = ks[P.n++ % ks.length], el = document.createElement('i');
    el.className = 'imp'; el.style.width = el.style.height = P.r * 2 + 'px'; el.style.background = '#' + ((window.FG_ICONS || {})[k] || ['85552F'])[0]; el.innerHTML = tile(k);
    $('gate-imps').appendChild(el);
    var o = { el: el, x: Math.max(P.r, Math.min(P.w - P.r, x == null ? aim() : x)), y: y == null ? P.r : y, vx: (Math.random() - .5) * 160, vy: 0, a: 0, va: (Math.random() - .5) * 3, age: 0, wait: .5 + Math.random(), hit: false, held: false, out: 0 };
    el.addEventListener('pointerdown', function (e) { grab(o, e); }); P.list.push(o); return o;
  }
  function grab(o, e) {
    if (o.out) return; e.preventDefault(); e.stopPropagation(); o.held = true; o.age = 0; o.el.setPointerCapture(e.pointerId); o.el.classList.add('held');
    var a = $('gate-play').getBoundingClientRect(), lx = e.clientX, ly = e.clientY, lt = e.timeStamp;
    var mv = function (m) { var dt = Math.max(8, m.timeStamp - lt) / 1000; o.vx = (m.clientX - lx) / dt * .5 + o.vx * .5; o.vy = (m.clientY - ly) / dt * .5 + o.vy * .5; lx = m.clientX; ly = m.clientY; lt = m.timeStamp; o.x = Math.max(P.r, Math.min(P.w - P.r, m.clientX - a.left)); o.y = Math.min(P.rail - P.r, m.clientY - a.top); };
    var up = function () { o.held = false; o.el.classList.remove('held'); o.vx = Math.max(-900, Math.min(900, o.vx)); o.vy = Math.max(-900, Math.min(900, o.vy)); o.el.removeEventListener('pointermove', mv); o.el.removeEventListener('pointerup', up); o.el.removeEventListener('pointercancel', up); };
    o.el.addEventListener('pointermove', mv); o.el.addEventListener('pointerup', up); o.el.addEventListener('pointercancel', up);
  }
  function score() { var b = $('gate-score'); if (b) b.innerHTML = '<b>' + P.hit + '</b> ' + E(L('marta to\'sildi', 'stopped', 'остановлено')) + '<b>' + P.pass + '</b> ' + E(L('marta kirdi', 'got in', 'прошло')); }
  function step(dt) {
    P.next -= dt;
    if (P.next <= 0 && P.list.length < P.max) { spawn(); P.next = P.list.length < P.max * .6 ? .18 + Math.random() * .3 : .6 + Math.random() * .8; }
    var i, j, o, q;
    for (i = 0; i < P.list.length; i++) {
      o = P.list[i];
      if (o.out) { o.out += dt; continue; }
      if (o.held) continue;
      o.age += dt; o.vy += 1500 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt;
      if (o.x < P.r) { o.x = P.r; o.vx = Math.abs(o.vx) * .7; } if (o.x > P.w - P.r) { o.x = P.w - P.r; o.vx = -Math.abs(o.vx) * .7; }
      var shut = GATE.on[col(o.x)], under = o.y > P.rail;
      if (under) {
        if (shut) { o.y = P.rail - P.r; o.vy = -620; o.vx = (Math.random() - .5) * 420; } // ustiga panjara tushdi — uchib chiqadi
        else { o.vx *= .9; if (o.y > P.h - P.r) { o.out = .001; P.pass++; score(); o.el.classList.add('in'); } }
      } else if (o.y + P.r > P.rail && shut && o.vy > 0) {
        o.y = P.rail - P.r; if (!o.hit) { o.hit = true; P.hit++; score(); knock(col(o.x)); }
        if (o.vy > 140) { o.vy *= -.38; o.vx *= .8; o.va = o.vx / P.r * .6; } else {
          o.vy = 0; o.vx *= .86; o.va = 0; o.a -= o.a * Math.min(1, dt * 9); o.wait -= dt;
          if (o.wait <= 0) { // yana urinadi: ko'pincha eng yaqin ochiq soat tomonga
            var c = col(o.x), d = 0; for (j = 1; j < 24 && !d; j++) d = c + j < 24 && !GATE.on[c + j] ? 1 : c - j >= 0 && !GATE.on[c - j] ? -1 : 0;
            o.vy = -(330 + Math.random() * 260); o.vx = (d && Math.random() < .55 ? d : Math.random() < .5 ? 1 : -1) * (70 + Math.random() * 130); o.va = o.vx / P.r * .5; o.wait = .5 + Math.random() * 1.6;
          }
        }
        if (o.age > 16) { o.out = .001; o.el.classList.add('gone'); }
      }
    }
    for (i = 0; i < P.list.length; i++) for (j = i + 1; j < P.list.length; j++) {
      o = P.list[i]; q = P.list[j]; if (o.out || q.out || o.y > P.rail || q.y > P.rail) continue;
      var dx = q.x - o.x, dy = q.y - o.y, m = Math.sqrt(dx * dx + dy * dy) || 1, k = P.r * 2 - m; if (k <= 0) continue;
      dx /= m; dy /= m; if (!o.held) { o.x -= dx * k / 2; o.y -= dy * k / 2; } if (!q.held) { q.x += dx * k / 2; q.y += dy * k / 2; }
      var rv = (q.vx - o.vx) * dx + (q.vy - o.vy) * dy; if (rv < 0) { if (!o.held) { o.vx += rv * dx * .7; o.vy += rv * dy * .7; } if (!q.held) { q.vx -= rv * dx * .7; q.vy -= rv * dy * .7; } }
    }
    P.list = P.list.filter(function (z) { if (z.out > .5) { z.el.remove(); return false; } z.el.style.transform = 'translate(' + (z.x - P.r).toFixed(1) + 'px,' + (z.y - P.r).toFixed(1) + 'px) rotate(' + z.a.toFixed(2) + 'rad)'; return true; });
  }
  function knock(c) { var b = document.querySelector('.gate-bars [data-h="' + c + '"]'); if (!b) return; b.classList.remove('knock'); void b.offsetWidth; b.classList.add('knock'); }
  function loop(t) { P.raf = 0; if (!P.on || !P.vis || document.hidden || !$('gate-play')) return; var dt = Math.min(.034, (t - P.t) / 1000 || .016); P.t = t; step(dt); P.raf = requestAnimationFrame(loop); }
  function run() { if (P.on && P.vis && !P.raf && !document.hidden) { P.t = performance.now(); P.raf = requestAnimationFrame(loop); } }
  function clearImps() { P.list.forEach(function (o) { o.el.remove(); }); P.list = []; P.hit = P.pass = 0; P.next = 0; score(); }
  document.addEventListener('visibilitychange', run);
  window.addEventListener('resize', measure);
  function still() { // harakat o'chirilgan qurilma: belgilar yopiq soatlar ustida tinch turadi
    var shut = []; GATE.on.forEach(function (v, h) { if (v) shut.push(h); });
    for (var i = 0; i < Math.min(5, shut.length); i++) { var o = spawn((shut[Math.floor((i + .5) * shut.length / 5)] || shut[i]) * P.w / 24 + P.w / 48, P.rail - P.r); o.el.style.transform = 'translate(' + (o.x - P.r) + 'px,' + (o.y - P.r) + 'px)'; }
  }

  // ---------- Yil hisobi: 365 katak ----------
  var Y = { now: 3, lim: 1, own: false };
  function hText(v) { var h = Math.floor(v), m = Math.round((v - h) * 60); return (h ? h + ' ' + L('soat', 'h', 'ч') : '') + (m ? (h ? ' ' : '') + m + ' ' + L('daq', 'min', 'мин') : '') || '0'; }
  function dn(n) { if (LANG !== 'ru') return n + ' ' + L('kun', n === 1 ? 'day' : 'days'); var a = n % 10, b = n % 100; return n + ' ' + (a === 1 && b !== 11 ? 'день' : a > 1 && a < 5 && (b < 12 || b > 14) ? 'дня' : 'дней'); }
  function yearDraw() {
    var b = $('year'); if (!b) return; if (Y.lim > Y.now) Y.lim = Y.now;
    var a = Math.round(Y.now * 365 / 24), l = Math.round(Y.lim * 365 / 24), back = a - l;
    b.querySelector('[data-yd]').textContent = dn(a);
    b.querySelector('[data-yh]').textContent = L('Kuniga ' + hText(Y.now) + ' telefon va kompyuterga ketsa, bir yilda shuncha to\'liq sutka.', hText(Y.now) + ' of screen a day adds up to this many full days a year.', hText(Y.now) + ' у экрана в день складываются в столько полных суток за год.');
    b.querySelector('[data-yb]').innerHTML = back ? L('Limit ' + hText(Y.lim) + ' bo\'lsa, <b>' + dn(back) + '</b> o\'zingizga qaytadi.', 'With a ' + hText(Y.lim) + ' limit you get <b>' + dn(back) + '</b> back.', 'С лимитом ' + hText(Y.lim) + ' вы вернёте себе <b>' + dn(back) + '</b>.') : L('Limitni kamaytirib ko\'ring.', 'Try a lower limit.', 'Попробуйте уменьшить лимит.');
    b.querySelector('[data-yv=now]').textContent = hText(Y.now); b.querySelector('[data-yv=lim]').textContent = hText(Y.lim);
    b.querySelectorAll('input').forEach(function (i) { i.value = Y[i.dataset.y]; });
    [].forEach.call(b.querySelector('.year-g').children, function (c, i) { c.className = i < l ? 'x' : i < a ? 'b' : ''; });
  }

  // ---------- Kirgan odam uchun: bugungi hisob ----------
  function today() {
    var b = $('land-me'), x = window.LUFocusgate && window.LUFocusgate._x; if (!b || !x) return;
    if (!x.FG.loaded) { b.innerHTML = '<span class="lm-w"></span>'; return; }
    if (!x.real()) { b.innerHTML = '<p>' + E(L('Qurilmangiz hali ulanmagan. O\'rnatib ulasangiz, bugungi vaqtingiz shu yerda chiqadi.', 'No device connected yet. Install and connect it to see today\'s time here.', 'Устройство ещё не подключено. Установите программу, и здесь появится время за сегодня.')) + '</p>'; return; }
    var tot = x.sumArr(x.dayModel(0, 'all').apps.map(function (a) { return a.m; })), d0 = x.dayStr(0);
    var bl = (x.FG.events || []).filter(function (e) { var d = new Date(e.at); return e.kind !== 'warn' && d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) === d0; }).length;
    var lim = (x.cfg().rules || []).filter(function (r) { return r.on; }).length, f = x.focusLeft();
    b.innerHTML = '<div><b>' + E(x.fmt(tot)) + '</b><span>' + E(L('bugun ekranda', 'on screen today', 'сегодня у экрана')) + '</span></div><div><b>' + bl + '</b><span>' + E(L('marta to\'sildi', 'times blocked', 'раз остановлено')) + '</span></div><div><b>' + (f > 0 ? E(x.mmss(f)) : lim) + '</b><span>' + E(f > 0 ? L('fokus qoldi', 'of focus left', 'фокуса осталось') : L('faol limit', 'active limits', 'активных лимитов')) + '</span></div>';
    if (!Y.own) { var w = 0; try { w = x.weeklyHtml().avg / 60; } catch (e) {} if (w >= .5) { Y.own = true; Y.now = Math.min(10, Math.round(w * 4) / 4); Y.lim = Math.max(.5, Math.round(Y.now * 2) / 4); yearDraw(); } }
  }

  // ---------- Jonli namunalar ----------
  var T = {};
  function limDemo(box) { // 30 daqiqa tugaydi → panjara tushadi → "ertasi kuni" qayta ochiladi
    var m = 0, el = box.querySelector('.d-lim'), v = el.querySelector('[data-m]'), u = el.querySelector('u'), st = el.querySelector('[data-s]');
    var set = function () { v.textContent = m; u.style.width = m / 30 * 100 + '%'; el.classList.toggle('shut', m >= 30); st.textContent = m >= 30 ? L('Ertagacha yopildi', 'Closed until tomorrow', 'Закрыто до завтра') : L((30 - m) + ' daqiqa qoldi', (30 - m) + ' min left', 'осталось ' + (30 - m) + ' мин'); };
    if (CALM.matches) { m = 22; set(); return; }
    set(); var hold = 0; clearInterval(T.lim);
    T.lim = setInterval(function () { if (!document.body.contains(el)) { clearInterval(T.lim); return; } if (!el._vis) return; if (m < 30) { m++; set(); } else if (++hold > 22) { hold = 0; m = 0; set(); } }, 170);
  }
  function adsSet(box, off) { var b = box.querySelector('[data-ads]'); box.classList.toggle('clean', off); b.classList.toggle('on', off); b.setAttribute('aria-checked', off); box.querySelector('[data-s]').textContent = off ? L('Faqat o\'qiydigan narsangiz qoldi.', 'Only what you came to read is left.', 'Осталось только то, что вы читаете.') : L('Sahifaning yarmi reklama.', 'Half of the page is ads.', 'Половина страницы занята рекламой.'); }
  function feedSet(box, off) { var f = box.querySelector('.d-feed'), b = box.querySelector('[data-feed]'); f.classList.toggle('shut', off); b.setAttribute('aria-checked', off); b.classList.toggle('on', off); f.querySelector('[data-s]').textContent = off ? L('Shorts yopiq', 'Shorts closed', 'Shorts закрыты') : ''; }

  // ---------- Sahifa ----------
  function draw(user) {
    USER = user;
    var fg = window.LUFocusgate || {}, v = fg.version || '', ua = navigator.userAgent || '';
    if (!GATE.on) gateFill(0);
    var bars = '', adw = '<b>' + E(L('Reklama', 'Ad', 'Реклама')) + '</b>';
    for (var h = 0; h < 24; h++) bars += '<button type="button" data-h="' + h + '" tabindex="' + (h ? -1 : 0) + '" aria-label="' + hh(h) + '–' + hh(h + 1) + '" style="--i:' + h + '"></button>';
    var row = function (t, d, demo) { return '<article><div><h3>' + E(t) + '</h3><p>' + E(d) + '</p></div><div class="demo">' + demo + '</div></article>'; };
    var hm = function (h, m) { return (h ? h + ' ' + L('soat', 'h', 'ч') + ' ' : '') + m + ' ' + L('daq', 'min', 'мин'); };
    var use = function (c, n, t, w) { return { bar: '<i class="' + c + '" style="--w:' + w + '"></i>', li: '<li><i class="' + c + '"></i><b>' + n + '</b><span>' + t + '</span></li>' }; };
    var us = [use('u1', 'VS Code', hm(2, 10), 130), use('u2', 'Chrome', hm(1, 5), 65), use('u3', 'YouTube', hm(0, 40), 40), use('u4', 'Telegram', hm(0, 25), 25)];
    var ins = E(L('O\'rnatish', 'Install', 'Установить'));
    var dl = [
      ['win', 'Windows', '10 / 11', '<a class="btn" href="downloads/FocusGate.exe?v=' + E(v) + '" download="Timelatch-Setup.exe">' + E(L('Yuklab olish', 'Download', 'Скачать')) + '</a>'],
      ['linux', 'Linux', L('Ubuntu, Debian, Mint. Boshqalar uchun buyruq bor', 'Ubuntu, Debian, Mint. A command for the rest', 'Ubuntu, Debian, Mint. Для остальных есть команда'), '<button type="button" class="btn" data-fg-linuxsheet>' + E(L('Yuklab olish', 'Download', 'Скачать')) + '</button>'],
      ['ext', L('Brauzer kengaytmasi (ixtiyoriy)', 'Browser extension (optional)', 'Расширение браузера (необязательно)'), L('Reklamani, Shorts va Reels\'ni yopadi', 'Closes ads, Shorts and Reels', 'Убирает рекламу, Shorts и Reels'), '<button type="button" class="btn" data-fg-extinstall>' + ins + '</button>']];
    if (fg.mac) dl.splice(1, 0, ['mac', 'Mac', 'macOS 11+, Intel, Apple Silicon', '<button type="button" class="btn" data-fg-macsheet>' + E(L('Yuklab olish', 'Download', 'Скачать')) + '</button>']);
    if (fg.apk) dl.push(['android', 'Android', L('Android 9 va yangiroq', 'Android 9 or newer', 'Android 9 и новее'), '<a class="btn" href="' + E(fg.apk) + '" download="Timelatch.apk">' + E(L('Yuklab olish', 'Download', 'Скачать')) + '</a>']);
    var mine = /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'win' : /Macintosh/.test(ua) ? 'mac' : /Linux/.test(ua) ? 'linux' : '';
    dl.sort(function (a, b) { return (b[0] === mine) - (a[0] === mine); });
    var mini = '<span class="mini" aria-hidden="true">' + Array(13).join('<i></i>') + '</span>', cells = Array(366).join('<i></i>');
    var feed = ['#6F4323', '#C99A6B', '#5B6D78', '#A9784C', '#8A5F00', '#2C1D12'].map(function (c, i) { return '<i style="--c:' + c + ';--p:' + (28 + i * 11) % 60 + '%"></i>'; }).join('');
    var sl = function (k, t) { return '<label><span>' + E(t) + '</span><output data-yv="' + k + '"></output><input type="range" class="fg-range" min="0.25" max="10" step="0.25" data-y="' + k + '"></label>'; };
    if (IO) IO.disconnect();
    $('landing').innerHTML = '<div class="land">' +
      '<div class="land-hero"><h1>' + E(L('Siz ishlayotganda chalg\'ituvchi narsa yopiq turadi', 'Distractions stay closed while you work', 'Пока вы работаете, отвлекающее закрыто')) + '</h1>' +
      '<div class="land-side">' + (user
        ? '<p class="lm-hi">' + E(L('Salom, ', 'Hi, ', 'Привет, ') + user.name) + '</p><div class="land-me" id="land-me"></div><div class="land-cta"><button type="button" class="btn primary" data-app="">' + E(L('Ilovani ochish', 'Open the app', 'Открыть приложение')) + '</button><button type="button" class="btn" data-app="block">' + E(L('Fokusni boshlash', 'Start focus', 'Начать фокус')) + '</button></div>'
        : '<div class="land-inv" id="land-inv" hidden></div><p>' + E(L('Timelatch ilova va saytlarni siz belgilagan soatda yopadi va o\'zi qayta ochadi. Har birida qancha vaqt o\'tganini ham ko\'rsatadi.', 'Timelatch closes apps and sites at the hours you set, then opens them again. It also shows how long you spent in each one.', 'Timelatch закрывает приложения и сайты в заданные вами часы и сам открывает их снова. И показывает, сколько времени ушло на каждое.')) + '</p><div class="land-cta"><button type="button" class="btn primary" data-go="register">' + E(L('Bepul boshlash', 'Start for free', 'Начать бесплатно')) + '</button><button type="button" class="btn" data-go="login">' + E(L('Kirish', 'Sign in', 'Войти')) + '</button></div>') + '</div></div>' +
      '<section class="gate intro" id="gate" aria-label="' + E(L('Bir kunlik jadval namunasi', 'Sample one-day schedule', 'Пример расписания на день')) + '">' +
      '<div class="gate-h"><p><time id="gate-now"></time><span id="gate-st" aria-live="polite"></span></p><div class="gate-apps">' + gateApps().map(function (n, i) { return '<button type="button" data-gapp="' + i + '">' + E(n) + '</button>'; }).join('') + '</div></div>' +
      '<div class="gate-play" id="gate-play"><div class="gate-yard"></div><div class="gate-box"><div class="gate-bars">' + bars + '</div><i class="gate-line"></i></div><div id="gate-imps" aria-hidden="true"></div></div>' +
      '<div class="gate-scale" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>' +
      '<div class="gate-f"><p class="gate-tip">' + E(L('Panjarani bosing yoki sudrang: soat yopiladi yoki ochiladi. Belgilarni ushlab otib ham ko\'ring.', 'Click or drag the bars to close or open an hour. You can also grab the icons and throw them.', 'Нажмите или проведите по прутьям, чтобы закрыть или открыть час. Значки можно хватать и бросать.')) + '</p><p class="gate-score" id="gate-score" aria-hidden="true"></p></div></section>' +
      '<section class="year" id="year"><div class="year-t"><h2><span data-yd></span></h2><p data-yh></p><div class="year-s">' + sl('now', L('Hozir kuniga', 'Now, per day', 'Сейчас в день')) + sl('lim', L('Limit bilan', 'With a limit', 'С лимитом')) + '</div><p class="year-b" data-yb aria-live="polite"></p></div>' +
      '<div><div class="year-g" aria-hidden="true">' + cells + '</div><p class="year-k" aria-hidden="true"><span><i class="x"></i>' + E(L('ekranda', 'on screen', 'у экрана')) + '</span><span><i class="b"></i>' + E(L('qaytgan kunlar', 'days you get back', 'возвращённые дни')) + '</span><span><i></i>' + E(L('yilning qolgani', 'rest of the year', 'остальной год')) + '</span></p></div></section>' +
      '<section class="land-feats">' +
      row(L('Kunlik limit', 'Daily limit', 'Дневной лимит'), L('YouTube\'ga kuniga 30 daqiqa bering. Vaqt tugasa, ertagacha yopiladi.', 'Give YouTube 30 minutes a day. When they run out, it closes until tomorrow.', 'Дайте YouTube 30 минут в день. Когда они закончатся, он закроется до завтра.'),
        '<div class="d-lim"><div class="d-win"><span class="d-ic">' + tile('site:youtube') + '</span>' + mini + '</div><div><b><span data-m>0</span><small> / 30 ' + E(L('daq', 'min', 'мин')) + '</small></b><i><u></u></i><span data-s></span></div></div>') +
      row(L('Shorts va Reels\'siz', 'No Shorts, no Reels', 'Без Shorts и Reels'), L('Saytning o\'zi ishlayveradi. Faqat cheksiz lenta yopiladi. Tugmani bosib ko\'ring.', 'The site itself keeps working. Only the endless feed is closed. Try the switch.', 'Сам сайт работает. Закрыта только бесконечная лента. Попробуйте переключатель.'),
        '<div class="d-shorts"><div class="d-feed"><div class="d-reel">' + feed + feed + '</div>' + mini + '<b data-s></b></div><div class="d-sw"><button type="button" role="switch" class="fg-sw" aria-checked="false" data-feed aria-label="' + E(L('Shorts\'ni yopish', 'Close Shorts', 'Закрыть Shorts')) + '"><i></i></button><span>' + E(L('Shorts\'ni yopish', 'Close Shorts', 'Закрыть Shorts')) + '</span><small>' + E(L('Videolar, qidiruv va obunalar ochiq qoladi', 'Videos, search and subscriptions stay open', 'Видео, поиск и подписки остаются открыты')) + '</small></div></div>') +
      row(L('Reklamasiz saytlar', 'Websites without ads', 'Сайты без рекламы'), L('Kengaytma saytlardagi va YouTube\'dagi reklamani to\'sadi. Tugmani bosib ko\'ring.', 'The extension blocks ads on websites and on YouTube. Try the switch.', 'Расширение убирает рекламу на сайтах и в YouTube. Попробуйте переключатель.'),
        '<div class="d-ads"><div class="d-page" aria-hidden="true"><em></em><u>' + adw + '</u><i></i><i></i><i></i><u class="b">' + adw + '</u><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="d-sw"><button type="button" role="switch" class="fg-sw" aria-checked="false" data-ads aria-label="' + E(L('Reklamani to\'sish', 'Block ads', 'Убрать рекламу')) + '"><i></i></button><span>' + E(L('Reklamani to\'sish', 'Block ads', 'Убрать рекламу')) + '</span><small data-s></small></div></div>') +
      row(L('Vaqt hisobi', 'Time record', 'Учёт времени'), L('Kun oxirida vaqt qayerga ketganini ko\'rasiz: kun, hafta va soat bo\'yicha.', 'At the end of the day you see where it went: by day, week and hour.', 'В конце дня видно, куда ушло время: по дням, неделям и часам.'),
        '<div class="d-use"><div>' + us.map(function (u) { return u.bar; }).join('') + '</div><ul>' + us.map(function (u) { return u.li; }).join('') + '</ul></div>') +
      '</section>' +
      '<section class="land-get"><h2>' + E(L('Qurilmaga o\'rnating', 'Install on your device', 'Установите на устройство')) + '</h2><div class="land-dl">' +
      dl.map(function (d) { return '<div' + (d[0] === mine ? ' class="mine"' : '') + '><b>' + E(d[1]) + '</b><small>' + E(d[2]) + '</small>' + d[3] + '</div>'; }).join('') + '</div></section><footer class="land-foot"><a href="privacy.html">' + E(L('Maxfiylik siyosati', 'Privacy policy', 'Политика конфиденциальности')) + '</a><a href="https://github.com/LevelUpDay/FocusGate">GitHub</a></footer></div>';
    var root = $('landing');
    root.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { FGApp.openAuth(b.dataset.go); }; });
    root.querySelectorAll('[data-app]').forEach(function (b) { b.onclick = function () { FGApp.goApp(b.dataset.app); }; });
    gateBind(); today(); FGPlus.invited(); yearDraw();
    $('year').addEventListener('input', function (e) { var k = e.target.dataset.y; if (!k) return; Y.own = true; Y[k] = +e.target.value; if (k === 'lim' && Y.lim > Y.now) Y.now = Y.lim; yearDraw(); });
    var fb = root.querySelector('.d-shorts'), touched = false;
    fb.querySelector('[data-feed]').onclick = function () { touched = true; feedSet(fb, !this.classList.contains('on')); };
    var ad = root.querySelector('.d-ads'), adOwn = false; adsSet(ad, false);
    ad.querySelector('[data-ads]').onclick = function () { adOwn = true; adsSet(ad, !this.classList.contains('on')); };
    P.list = []; P.hit = P.pass = 0; P.next = .9; measure(); score();
    var moving = !CALM.matches; P.on = moving; if (!moving) { $('gate-score').hidden = true; still(); }
    setTimeout(function () { var g = $('gate'); if (g) g.classList.remove('intro'); }, 1500);
    // Ko'rinmaydigan qism ishlamaydi (batareya)
    IO = new IntersectionObserver(function (l) { l.forEach(function (e) {
      var t = e.target; if (t.id === 'gate-play') { P.vis = e.isIntersecting; run(); return; }
      t._vis = e.isIntersecting; t.classList.toggle('vis', e.isIntersecting); if (e.isIntersecting) t.classList.add('seen');
      if (t === fb && e.isIntersecting && !touched) setTimeout(function () { if (!touched && fb._vis) feedSet(fb, true); }, 2600);
      if (t === ad && e.isIntersecting && !adOwn) setTimeout(function () { if (!adOwn && ad._vis) adsSet(ad, true); }, 1800);
    }); }, { threshold: .25 });
    [$('gate-play'), $('year'), fb, ad].concat([].slice.call(root.querySelectorAll('.d-lim, .d-use'))).forEach(function (n) { IO.observe(n); });
    limDemo(root); run();
  }
  function stop() { P.on = false; if (IO) IO.disconnect(); clearInterval(GATE.timer); clearInterval(T.lim); $('landing').innerHTML = ''; }
  return { draw: draw, stop: stop, mine: today };
})();
