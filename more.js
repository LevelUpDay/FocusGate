// ============================================================
// FocusGate — qo'shimcha bo'limlar: Pomodoro, fokus ovozi, vaqt ishlab olish, kalendar, maslahatlar, hisobotlar,
// brauzer bildirishnomalari va yangi foydalanuvchi uchun tanishuv. focusgate.js chaqiradi (FGMore), ichki funksiyalari — LUFocusgate._x.
// ============================================================
var FGMore = (function () {
  'use strict';
  var L = _cl, X = function () { return window.LUFocusgate._x; };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function min(n) { return n + ' ' + L('daq', 'min', 'мин'); }
  function clamp(v, a, b, d) { v = Math.round(+v); return isFinite(v) && v ? Math.max(a, Math.min(b, v)) : d; }
  function strictNo() { if (!X().cfg().strict) return false; toast('🔐 ' + L('Qat\'iy rejimda mumkin emas', 'Not available in strict mode', 'Недоступно в строгом режиме')); return true; }

  // ---------- 🍅 Pomodoro ----------
  var PRE = [[25, 5, 15, 4], [50, 10, 20, 3], [15, 3, 10, 4]];
  function pomoCfg() { var p = X().cfg().pomo || {}; return { work: p.work || 25, brk: p.brk || 5, long: p.long || 15, every: 4, rounds: p.rounds || 4 }; }
  function focusTabs() {
    var on = X().UI.pomo;
    return '<div class="fg-seg fgm-tabs"><button type="button" class="' + (on ? '' : 'on') + '" data-fgm="mode" data-v="0">' + E(L('Fokus', 'Focus', 'Фокус')) + '</button><button type="button" class="' + (on ? 'on' : '') + '" data-fgm="mode" data-v="1">' + E(L('Pomodoro', 'Pomodoro', 'Помодоро')) + '</button></div>';
  }
  function pomoTotal(p) { return p.work * p.rounds + p.brk * (p.rounds - 1 - Math.floor((p.rounds - 1) / p.every)) + p.long * Math.floor((p.rounds - 1) / p.every); }
  function pomoCard() {
    var p = pomoCfg(), num = function (k, l, a, b) { return '<label><span>' + E(l) + '</span><input class="fg-in" type="number" inputmode="numeric" min="' + a + '" max="' + b + '" value="' + p[k] + '" data-fgm-pomo="' + k + '"></label>'; };
    return '<div class="fg-card fg-focus"><div class="fg-focus-l">' + focusTabs() + '<b class="fg-timer">' + String(p.work).padStart(2, '0') + ':00</b>' +
      '<div class="fg-chips">' + PRE.map(function (x, i) { return '<button type="button" class="' + (x[0] === p.work && x[1] === p.brk && x[3] === p.rounds ? 'on' : '') + '" data-fgm="pre" data-v="' + i + '">' + x[0] + ' / ' + x[1] + ' × ' + x[3] + '</button>'; }).join('') + '</div>' +
      '<div class="fgm-nums">' + num('work', L('Ish, daq', 'Work, min', 'Работа, мин'), 5, 120) + num('brk', L('Tanaffus', 'Break', 'Перерыв'), 1, 30) + num('long', L('Uzun tanaffus', 'Long break', 'Длинный перерыв'), 1, 60) + num('rounds', L('Raundlar', 'Rounds', 'Раунды'), 1, 12) + '</div>' +
      '<small class="fg-focus-n">' + E(L('Jami ', 'Total ', 'Всего ') + X().fmt(pomoTotal(p)) + '. ' + L('Ish vaqtida bloklar yoqiladi, tanaffusda ochiladi.', 'Blocks turn on during work and off during breaks.', 'Во время работы блокировка включена, в перерыв выключена.')) + '</small></div>' +
      '<div class="fg-focus-r"><button type="button" class="fg-btn big" data-fgm="pomo">▶ ' + E(L('Boshlash', 'Start', 'Начать')) + '</button></div></div>';
  }
  function hasTargets() {
    var c = X().cfg();
    if (c.allowOnly || (c.focusApps || []).some(function (f) { return f.on; })) return true;
    toast('➕ ' + L('Avval fokusda bloklanadigan dastur qo\'shing', 'Add an app to block during focus first', 'Сначала добавьте приложение для блокировки')); return false;
  }

  // ---------- 🎧 Fokus ovozi (WebAudio: fayl yuklanmaydi, internetsiz ham ishlaydi) ----------
  var SND = [['rain', ['Yomg\'ir', 'Rain', 'Дождь']], ['cafe', ['Kafe', 'Café', 'Кафе']], ['sea', ['Dengiz', 'Sea', 'Море']], ['fire', ['Gulxan', 'Fireplace', 'Камин']], ['noise', ['Yumshoq shovqin', 'Soft noise', 'Мягкий шум']]];
  var AU = { ctx: null, src: null, gain: null, kind: '', bufs: {} };
  function sndPref() { var st = X().fgS(); return st.sound || (st.sound = { k: '', vol: 50 }); }
  function makeBuf(ctx, kind) {
    var sr = ctx.sampleRate, n = sr * 16, fade = sr, buf = ctx.createBuffer(2, n, sr);
    for (var ch = 0; ch < 2; ch++) {
      var d = new Float32Array(n + fade), b = 0, p0 = 0, p1 = 0, p2 = 0, i, w, t;
      if (kind === 'cafe') {
        // G'o'ng'ir-g'ung'ur: nutq chastotalaridagi shovqin, har "ovoz" o'z ritmida kuchayib-pasayadi
        for (var v = 0; v < 9; v++) {
          var f = 180 + Math.random() * 900, q = 0.985 + Math.random() * 0.01, y1 = 0, y2 = 0, cw = 2 * q * Math.cos(2 * Math.PI * f / sr), am = 0, tg = 0, left = 0;
          for (i = 0; i < d.length; i++) { if (left-- <= 0) { tg = Math.random() < 0.4 ? 0 : Math.random(); left = sr * (0.08 + Math.random() * 0.25); } am += (tg - am) * 0.0004; w = (Math.random() * 2 - 1) * (1 - q) * 5; t = w + cw * y1 - q * q * y2; y2 = y1; y1 = t; d[i] += t * am * 0.35; }
        }
        for (var c = 0; c < 7; c++) { var at = Math.floor(Math.random() * (n - sr)) + fade, cf = 2400 + Math.random() * 2600, ga = 0.02 + Math.random() * 0.05; for (i = 0; i < sr * 0.35; i++) d[at + i] += Math.sin(2 * Math.PI * cf * i / sr) * Math.exp(-i / (sr * 0.05)) * ga; } // piyola jarangi
      } else for (i = 0; i < d.length; i++) {
        w = Math.random() * 2 - 1;
        if (kind === 'rain') { p0 = 0.99765 * p0 + w * 0.099; p1 = 0.963 * p1 + w * 0.2965; p2 = 0.57 * p2 + w * 1.0527; t = (p0 + p1 + p2 + w * 0.1848) * 0.12; b += (t - b) * 0.04; d[i] = (t - b) * 0.9; if (Math.random() < 0.0006) d[i] += (Math.random() - 0.5) * 0.7; }
        else { b = (b + 0.02 * w) / 1.02; if (kind === 'sea') { t = i / sr; d[i] = b * 3.4 * (0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * t / 8 + ch * 0.5), 2)) + w * 0.02 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * t / 8 + ch * 0.5), 4); } else d[i] = b * (kind === 'fire' ? 1.6 : 3); }
      }
      if (kind === 'fire') for (var k = 0; k < 90; k++) { var s0 = Math.floor(Math.random() * (d.length - 3000)), g = Math.pow(Math.random(), 3) * 0.8 + 0.05, ln = 60 + Math.random() * 500; for (i = 0; i < ln * 4; i++) d[s0 + i] += (Math.random() * 2 - 1) * Math.exp(-i / ln) * g; }
      var out = buf.getChannelData(ch);
      for (i = 0; i < n; i++) out[i] = i < fade ? d[i] * (i / fade) + d[n + i] * (1 - i / fade) : d[i]; // ulangan joyi eshitilmasin
    }
    return buf;
  }
  function vol(v) { return Math.pow(v / 100, 2) * 1.4; }
  function sndStop() {
    if (!AU.src) return;
    var s = AU.src, g = AU.gain; AU.src = null; AU.kind = '';
    try { g.gain.setTargetAtTime(0, AU.ctx.currentTime, 0.25); setTimeout(function () { try { s.stop(); } catch (e) {} g.disconnect(); if (!AU.src) AU.ctx.suspend(); }, 1200); } catch (e) {}
  }
  function sndPlay(k) {
    sndStop();
    try {
      AU.ctx = AU.ctx || new (window.AudioContext || window.webkitAudioContext)(); AU.ctx.resume();
      var s = AU.ctx.createBufferSource(), g = AU.ctx.createGain();
      s.buffer = AU.bufs[k] || (AU.bufs[k] = makeBuf(AU.ctx, k)); s.loop = true;
      g.gain.value = 0; g.gain.setTargetAtTime(vol(sndPref().vol), AU.ctx.currentTime, 0.5);
      s.connect(g); g.connect(AU.ctx.destination); s.start(); AU.src = s; AU.gain = g; AU.kind = k;
    } catch (e) { toast('⚠️ ' + L('Brauzer ovozni qo\'llamadi', 'The browser could not play sound', 'Браузер не смог воспроизвести звук')); }
  }
  function soundHtml() {
    var p = sndPref();
    return '<div class="fgm-snd"><b>' + E(L('Fokus ovozi', 'Focus sound', 'Звук фокуса')) + '</b><div class="fg-chips">' + SND.map(function (x) { return '<button type="button" aria-pressed="' + (AU.kind === x[0]) + '" class="' + (AU.kind === x[0] ? 'on' : '') + '" data-fgm="snd" data-v="' + x[0] + '">' + E(X().T(x[1])) + '</button>'; }).join('') + '</div>' +
      '<label><span>' + E(L('Ovoz balandligi', 'Volume', 'Громкость')) + '</span><input type="range" class="fg-range" min="5" max="100" value="' + p.vol + '" data-fgm-vol></label>' +
      '<label class="fgm-auto"><input type="checkbox" data-fgm-auto' + (p.auto ? ' checked' : '') + '><span>' + E(L('Fokus bilan birga yoqilsin', 'Play with focus', 'Включать вместе с фокусом')) + '</span></label></div>';
  }

  // ---------- 🎁 Vaqt ishlab olish: fokus → tanlangan limitga qo'shimcha daqiqa (rule.extra) ----------
  function dailyRules() { return (X().cfg().rules || []).filter(function (r) { return r.on && r.kind === 'daily'; }); }
  function earnRule(e) { return dailyRules().filter(function (r) { return r.id === e.rule; })[0]; }
  function earn(m) {
    var e = X().cfg().earn; if (!e || !e.on || !(m > 0)) return;
    e.acc = (e.acc || 0) + m; var n = Math.floor(e.acc / e.focus);
    if (n) { e.acc -= n * e.focus; e.bal = Math.min(600, (e.bal || 0) + n * e.give); toast('🎁 ' + L('+' + n * e.give + ' daqiqa ishlab oldingiz', 'You earned +' + n * e.give + ' min', 'Вы заработали +' + n * e.give + ' мин')); }
    X().saveCfg();
  }
  function usedToday(e) { return e.day === X().dayStr(0) ? e.used || 0 : 0; }
  function earnHtml() {
    if (!X().real()) return '';
    var e = X().cfg().earn, r = e && e.on && earnRule(e), T0 = L('Vaqt ishlab olish', 'Earn time', 'Заработать время');
    if (!e || !e.on) return X().pn(T0, null, '', null, '<p class="fg-pn-p">' + E(L('Fokus qiling va buning evaziga yoqtirgan ilovangizga qo\'shimcha daqiqa oling. Masalan: 1 soat fokus = 15 daqiqa YouTube.', 'Focus and get extra minutes for an app you like. Example: 1 hour of focus = 15 minutes of YouTube.', 'Фокусируйтесь и получайте дополнительные минуты для любимого приложения. Например: 1 час фокуса = 15 минут YouTube.')) + '</p><button type="button" class="fg-btn sm fgm-in" data-fgm="earnset">' + E(L('Yoqish', 'Turn on', 'Включить')) + '</button>');
    var left = e.focus - (e.acc || 0), can = Math.min(e.bal || 0, Math.max(0, e.max - usedToday(e)));
    return X().pn(T0, null, '', null, '<div class="fgm-earn"><div class="fgm-bal"><b>' + (e.bal || 0) + '</b><span>' + E(L('daqiqa to\'plangan', 'minutes saved up', 'минут накоплено')) + '</span></div>' +
      '<span class="fg-prog"><i style="width:' + Math.min(100, (e.acc || 0) / e.focus * 100).toFixed(0) + '%"></i></span><small>' + E(L('Yana ' + min(left) + ' fokus = +' + min(e.give), min(left) + ' more focus = +' + min(e.give), 'Ещё ' + min(left) + ' фокуса = +' + min(e.give))) + '</small>' +
      '<div class="fg-acts"><button type="button" class="fg-btn ghost" data-fgm="earnset">' + E(L('Sozlash', 'Set up', 'Настроить')) + '</button><button type="button" class="fg-btn" data-fgm="earnuse"' + (r && can ? '' : ' disabled') + '>' + E(!r ? L('Limit topilmadi', 'Limit not found', 'Лимит не найден') : can ? L('+' + min(can) + ' olish: ', 'Use +' + min(can) + ': ', 'Взять +' + min(can) + ': ') + (r.label || X().labelOf(r.app)) : e.bal ? L('Bugungi chegara tugadi', 'Daily maximum reached', 'Дневной максимум достигнут') : L('Hali daqiqa yo\'q', 'No minutes yet', 'Минут пока нет')) + '</button></div></div>');
  }
  function earnSheet() {
    if (!X().real()) { X().needConnect(); return; }
    var c = X().cfg(), e = c.earn || {}, rs = dailyRules();
    if (!rs.length) { toast('⏳ ' + L('Avval «Limitlar» bo\'limida kunlik limit qo\'shing', 'Add a daily limit in Limits first', 'Сначала добавьте дневной лимит в «Лимитах»')); return; }
    var sel = function (k, v, o, u) { return '<select class="fg-sel" data-e="' + k + '">' + o.map(function (x) { return '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + (u || min)(x) + '</option>'; }).join('') + '</select>'; };
    var o = X().openSheet('<h3>' + E(L('Vaqt ishlab olish', 'Earn time', 'Заработать время')) + '</h3><div class="fg-lbl">' + E(L('Qaysi limitga qo\'shilsin', 'Add it to which limit', 'К какому лимиту добавлять')) + '</div>' +
      '<select class="fg-sel fgm-wide" data-e="rule">' + rs.map(function (r) { return '<option value="' + E(r.id) + '"' + (r.id === e.rule ? ' selected' : '') + '>' + E((r.label || X().labelOf(r.app)) + ' · ' + X().fmt(r.minutes || 0)) + '</option>'; }).join('') + '</select>' +
      '<div class="fgm-rate"><span>' + E(L('Shuncha fokus uchun', 'For this much focus', 'За столько фокуса')) + sel('focus', e.focus || 60, [25, 30, 45, 60, 90, 120]) + '</span><span>' + E(L('shuncha vaqt beriladi', 'you get', 'вы получаете')) + sel('give', e.give || 15, [5, 10, 15, 20, 30]) + '</span><span>' + E(L('Bir kunda ko\'pi bilan', 'At most per day', 'Максимум в день')) + sel('max', e.max || 60, [15, 30, 60, 90, 120]) + '</span></div>' +
      '<p class="fg-p">' + E(L('Faqat oxirigacha yetgan fokus sessiyalari hisoblanadi.', 'Only focus sessions you finish are counted.', 'Считаются только завершённые сессии фокуса.')) + '</p>' +
      '<div class="fg-acts">' + (e.on ? '<button type="button" class="fg-btn ghost" data-off>' + E(L('O\'chirish', 'Turn off', 'Выключить')) + '</button>' : '') + '<button type="button" class="fg-btn" data-ok>' + E(L('Saqlash', 'Save', 'Сохранить')) + '</button></div>');
    o.querySelector('[data-ok]').onclick = function () {
      if (strictNo()) return; // qat'iy rejimda limitga vaqt qo'shish yo'li ochilmasin
      var v = {}; o.querySelectorAll('[data-e]').forEach(function (x) { v[x.dataset.e] = x.dataset.e === 'rule' ? x.value : +x.value; });
      X().guard(function () { X().cfg().earn = Object.assign({ acc: 0, bal: 0 }, X().cfg().earn, v, { on: true }); X().saveCfg(); X().closeSheet(); X().rerender(); });
    };
    var off = o.querySelector('[data-off]'); if (off) off.onclick = function () { X().cfg().earn.on = false; X().saveCfg(); X().closeSheet(); X().rerender(); };
  }
  function earnUse() {
    var e = X().cfg().earn, r = e && earnRule(e), d = X().dayStr(0); if (!r) return;
    var n = Math.min(e.bal || 0, Math.max(0, e.max - usedToday(e))); if (!n) return;
    e.used = usedToday(e) + n; e.day = d; e.bal -= n;
    r.extra = { day: d, min: (r.extra && r.extra.day === d ? +r.extra.min || 0 : 0) + n };
    X().saveCfg(); X().rerender(); toast('🎁 ' + (r.label || X().labelOf(r.app)) + ': +' + min(n) + ' ' + L('(bugun)', '(today)', '(сегодня)'));
  }

  // ---------- 📅 Kalendar ----------
  var CAL = { at: 0, row: null };
  async function calLoad(force) {
    if (!X().sbOk() || (!force && Date.now() - CAL.at < 300000)) return;
    CAL.at = Date.now(); var uid = S.cloudUserId;
    var r = await supabase.from('fg_calendar').select('user_id,enabled,filter,events,err,fetched_at').maybeSingle();
    if (r.error || uid !== S.cloudUserId) return;
    var was = JSON.stringify(CAL.row); CAL.row = r.data || null; if (JSON.stringify(CAL.row) !== was) X().rerender();
  }
  function calEvents() {
    var c = CAL.row; if (!c || !c.enabled) return [];
    var ks = String(c.filter || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean), n = X().nowMs();
    return (c.events || []).filter(function (e) { return e.e > n && (!ks.length || ks.some(function (k) { return e.t.toLowerCase().indexOf(k) !== -1; })); });
  }
  function hm(ms) { var d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function calHtml() {
    if (!X().real()) return '';
    var c = CAL.row, T0 = L('Kalendar bo\'yicha fokus', 'Focus from your calendar', 'Фокус по календарю');
    if (!c) return X().pn(T0, null, '', null, '<p class="fg-pn-p">' + E(L('Google, Outlook yoki iCloud kalendaringizni ulang: dars yoki ish vaqti kelganda fokus o\'zi yoqiladi.', 'Connect your Google, Outlook or iCloud calendar and focus turns on by itself during lessons or work.', 'Подключите календарь Google, Outlook или iCloud, и фокус сам включится во время уроков или работы.')) + '</p><button type="button" class="fg-btn sm fgm-in" data-fgm="cal">' + E(L('Ulash', 'Connect', 'Подключить')) + '</button>');
    var ev = calEvents().slice(0, 4), n = X().nowMs();
    return X().pn(T0, null, '', null, '<div class="fg-list">' + (ev.map(function (e) { var on = e.s <= n, d = new Date(e.s); return '<div class="fg-row"><span class="fg-row-m"><b>' + E(e.t || L('Nomsiz', 'Untitled', 'Без названия')) + '</b><small>' + E(X().DAYS()[(d.getDay() + 6) % 7] + ' ' + d.getDate() + '.' + String(d.getMonth() + 1).padStart(2, '0') + ' · ' + hm(e.s) + '–' + hm(e.e)) + '</small></span>' + (on ? '<span class="fg-bdg">' + E(L('hozir', 'now', 'сейчас')) + '</span>' : '') + '</div>'; }).join('') ||
      '<div class="fg-empty sm">' + E(!c.enabled ? L('O\'chirilgan', 'Turned off', 'Выключено') : c.err ? L('Kalendarni o\'qib bo\'lmadi. Havolani yangilang.', 'Could not read the calendar. Update the link.', 'Не удалось прочитать календарь. Обновите ссылку.') : L('Yaqin 2 haftada mos tadbir yo\'q', 'No matching events in the next 2 weeks', 'Подходящих событий в ближайшие 2 недели нет')) + '</div>') + '</div><button type="button" class="fg-btn sm ghost fgm-in" data-fgm="cal">' + E(L('Sozlash', 'Set up', 'Настроить')) + '</button>');
  }
  var CAL_ERR = { bad_url: ['Bu kalendar havolasi emas. Google, Outlook yoki iCloud havolasini qo\'ying.', 'That is not a calendar link. Paste a Google, Outlook or iCloud one.', 'Это не ссылка календаря. Вставьте ссылку Google, Outlook или iCloud.'], http_404: ['Kalendar topilmadi. Havolani to\'liq nusxalang.', 'Calendar not found. Copy the whole link.', 'Календарь не найден. Скопируйте ссылку целиком.'] };
  function calSheet() {
    if (!X().real()) { X().needConnect(); return; }
    var c = CAL.row, step = function (x) { return '<li>' + E(x) + '</li>'; };
    var o = X().openSheet('<h3>' + E(L('Kalendar bo\'yicha fokus', 'Focus from your calendar', 'Фокус по календарю')) + '</h3>' +
      (c ? '<div class="fg-opt"><span class="fg-set-t"><b>' + E(L('Tadbir vaqtida fokus yoqilsin', 'Turn on focus during events', 'Включать фокус во время событий')) + '</b></span>' + X().sw(c.enabled, 'data-con') + '</div>' +
        '<label class="fgm-f">' + E(L('Faqat shu so\'zlar bor tadbirlar (vergul bilan, bo\'sh bo\'lsa hammasi)', 'Only events with these words (comma separated, empty for all)', 'Только события с этими словами (через запятую, пусто = все)')) + '<input class="fg-in" maxlength="200" data-cf value="' + E(c.filter) + '" placeholder="' + E(L('dars, ish, imtihon', 'class, work, exam', 'урок, работа, экзамен')) + '"></label>' : '') +
      '<details class="fgm-how"' + (c ? '' : ' open') + '><summary>' + E(c ? L('Havolani almashtirish', 'Change the link', 'Сменить ссылку') : L('Google Kalendar havolasini qayerdan olaman?', 'Where do I find the Google Calendar link?', 'Где взять ссылку Google Календаря?')) + '</summary><ol>' +
      step(L('Kompyuterda calendar.google.com ni oching.', 'Open calendar.google.com on a computer.', 'Откройте calendar.google.com на компьютере.')) + step(L('Chapda kalendaringiz nomi yonidagi uch nuqta → «Settings and sharing».', 'On the left, click the three dots next to your calendar → “Settings and sharing”.', 'Слева нажмите три точки у своего календаря → «Настройки и общий доступ».')) + step(L('Pastda «Secret address in iCal format» ni nusxalang.', 'Near the bottom, copy “Secret address in iCal format”.', 'Внизу скопируйте «Закрытый адрес в формате iCal».')) + '</ol></details>' +
      '<label class="fgm-f">' + E(L('Kalendar havolasi', 'Calendar link', 'Ссылка календаря')) + '<input class="fg-in" type="url" autocomplete="off" data-cu placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"></label>' +
      '<p class="fg-p">' + E(L('Havola faqat serverda saqlanadi va hech kimga ko\'rsatilmaydi. Istalgan payt uzishingiz mumkin.', 'The link is stored only on the server and never shown to anyone. You can disconnect any time.', 'Ссылка хранится только на сервере и никому не показывается. Отключить можно в любой момент.')) + '</p><div class="dlg-err" role="alert" data-ce></div>' +
      '<div class="fg-acts">' + (c ? '<button type="button" class="fg-btn ghost danger" data-cx>' + E(L('Uzish', 'Disconnect', 'Отключить')) + '</button>' : '') + '<button type="button" class="fg-btn" data-ck>' + E(c ? L('Saqlash', 'Save', 'Сохранить') : L('Ulash', 'Connect', 'Подключить')) + '</button></div>');
    var er = o.querySelector('[data-ce]'), sw = o.querySelector('[data-con]');
    if (sw) sw.onclick = function () { var on = !sw.classList.contains('on'); if (!on && strictNo()) return; sw.classList.toggle('on', on); sw.setAttribute('aria-checked', on); };
    async function put(url) { var r = await supabase.functions.invoke('focusgate', { body: { action: 'calendar_set', url: url, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } }); if (r.error || !r.data) return L('Server javob bermadi. Qayta urinib ko\'ring.', 'The server did not answer. Try again.', 'Сервер не ответил. Попробуйте ещё раз.'); return r.data.ok ? '' : X().T(CAL_ERR[r.data.reason] || ['Kalendarni o\'qib bo\'lmadi (' + r.data.reason + ').', 'Could not read the calendar (' + r.data.reason + ').', 'Не удалось прочитать календарь (' + r.data.reason + ').']); }
    o.querySelector('[data-ck]').onclick = async function () {
      var b = this, url = o.querySelector('[data-cu]').value.trim(), bad = '';
      if (!c && !url) { er.textContent = L('Havolani qo\'ying', 'Paste the link', 'Вставьте ссылку'); return; }
      var f = c ? o.querySelector('[data-cf]').value.trim() : '';
      if (c && f !== c.filter && strictNo()) return;
      b.disabled = true; er.textContent = '';
      if (url) bad = await put(url);
      if (!bad && c) { var r = await supabase.from('fg_calendar').update({ enabled: sw.classList.contains('on'), filter: f }).eq('user_id', S.cloudUserId); if (r.error) bad = r.error.message; }
      b.disabled = false;
      if (bad) { er.textContent = bad; return; }
      X().closeSheet(); await calLoad(true); toast('📅 ' + L('Kalendar saqlandi', 'Calendar saved', 'Календарь сохранён'));
    };
    var x = o.querySelector('[data-cx]'); if (x) x.onclick = function () { if (strictNo()) return; X().guard(async function () { await put(''); CAL.row = null; X().closeSheet(); X().rerender(); }); };
  }

  // ---------- 💡 Maslahatlar (oxirgi 14 kun) ----------
  var TIPC = { key: '', list: [] };
  function buildTips() {
    var x = X(), c = x.cfg(), rules = (c.rules || []).filter(function (r) { return r.on; }), by = {}, out = [], days = 0, i;
    for (i = -1; i >= -14; i--) {
      var ap = x.dayModel(i, 'all', true).apps; if (ap.length) days++;
      ap.forEach(function (a) { var b = by[a.id] || (by[a.id] = { n: a.n, m: 0, w1: 0, w2: 0, eve: 0, all: 0 }); b.m += a.m; if (i >= -7) b.w1 += a.m; else b.w2 += a.m; });
    }
    if (days < 3) return [];
    x.FG.rows.forEach(function (r) { var b = by[r.app]; if (!b || !Array.isArray(r.hours) || r.day < x.dayStr(-14)) return; r.hours.forEach(function (v, h) { b.all += v || 0; if (h >= 21 || h < 2) b.eve += v || 0; }); });
    var has = function (id) { return rules.some(function (r) { return r.app === id || r.app === 'cat:' + x.catOf(id); }); }, r5 = function (v) { return Math.max(15, Math.round(v / 5) * 5); };
    Object.keys(by).filter(function (id) { return /^(social|fun|games)$/.test(x.catOf(id)); }).sort(function (a, b) { return by[b].m - by[a].m; }).slice(0, 8).forEach(function (id) {
      var b = by[id], avg = b.m / days, eve = b.all ? b.eve / b.all : 0;
      if (has(id)) return;
      if (eve >= 0.5 && avg >= 20) out.push({ id: 'eve:' + id, app: id, t: L(b.n + 'ni ko\'proq kech soat 21 dan keyin ochasiz (' + Math.round(eve * 100) + '%).', 'You mostly use ' + b.n + ' after 9 pm (' + Math.round(eve * 100) + '%).', b.n + ' вы чаще открываете после 21:00 (' + Math.round(eve * 100) + '%).'), b: L('22:00–07:00 yopilsin', 'Close it 22:00–07:00', 'Закрывать 22:00–07:00'), rule: { app: id, label: b.n, kind: 'schedule', days: [], from: '22:00', to: '07:00' } });
      else if (avg >= 45) out.push({ id: 'lim:' + id, app: id, t: L(b.n + 'ga kuniga o\'rtacha ' + x.fmt(avg) + ' ketyapti.', b.n + ' takes ' + x.fmt(avg) + ' a day on average.', 'На ' + b.n + ' уходит в среднем ' + x.fmt(avg) + ' в день.'), b: L('Kuniga ' + x.fmt(r5(avg * 0.7)) + ' limit', 'Limit to ' + x.fmt(r5(avg * 0.7)), 'Лимит ' + x.fmt(r5(avg * 0.7))), rule: { app: id, label: b.n, kind: 'daily', minutes: r5(avg * 0.7) } });
      else if (b.w2 >= 60 && b.w1 > b.w2 * 1.4) out.push({ id: 'up:' + id, app: id, t: L(b.n + ' bu hafta ' + Math.round((b.w1 / b.w2 - 1) * 100) + '% ko\'paydi.', b.n + ' is up ' + Math.round((b.w1 / b.w2 - 1) * 100) + '% this week.', b.n + ': на этой неделе на ' + Math.round((b.w1 / b.w2 - 1) * 100) + '% больше.'), b: L('Kuniga ' + x.fmt(r5(b.w2 / 7)) + ' limit', 'Limit to ' + x.fmt(r5(b.w2 / 7)), 'Лимит ' + x.fmt(r5(b.w2 / 7))), rule: { app: id, label: b.n, kind: 'daily', minutes: r5(b.w2 / 7) } });
    });
    rules.forEach(function (r) {
      if (r.kind !== 'daily') return; var over = 0; for (var j = -1; j >= -7; j--) if (x.ruleMin(r, j) > 0 && x.usedMin(r.app, j) >= x.ruleMin(r, j) * 0.98) over++;
      if (over >= 5) out.push({ id: 'hit:' + r.id, app: r.app, t: L((r.label || x.labelOf(r.app)) + ' limiti 7 kundan ' + over + ' tasida tugadi. Ochishdan oldin savol berilsa, kamroq kirasiz.', 'The ' + (r.label || x.labelOf(r.app)) + ' limit ran out on ' + over + ' of 7 days. A question before opening helps you open it less.', 'Лимит ' + (r.label || x.labelOf(r.app)) + ' закончился в ' + over + ' из 7 дней. Вопрос перед открытием поможет заходить реже.'), b: L('Ongli ochishni yoqish', 'Turn on mindful opening', 'Включить осознанное открытие'), mind: (c.mindful || []).some(function (f) { return f.app === r.app; }) || /^cat:/.test(r.app) ? 0 : 1 });
    });
    if (!((x.fgS().fhist || []).some(function (f) { return Date.now() - f.t < 7 * 864e5; }))) out.push({ id: 'pomo', t: L('Bu hafta hali fokus qilmadingiz. 25 daqiqadan boshlab ko\'ring.', 'No focus sessions this week yet. Try starting with 25 minutes.', 'На этой неделе ещё не было фокуса. Начните с 25 минут.'), b: L('Pomodoro ochish', 'Open Pomodoro', 'Открыть Помодоро'), go: 1 });
    return out.filter(function (t) { return t.rule || t.mind || t.go; });
  }
  function tips() {
    var x = X(), k = [x.FG.at, x.FG.dirtyAt, LANG, S.cloudUserId].join();
    if (TIPC.key !== k) { TIPC.key = k; try { TIPC.list = buildTips(); } catch (e) { TIPC.list = []; } }
    var off = x.fgS().tipsOff || {};
    return TIPC.list.filter(function (t) { return !(Date.now() - (off[t.id] || 0) < 14 * 864e5); });
  }
  function tipsHtml() {
    if (!X().real() || X().UI.day !== 0) return '';
    var l = tips().slice(0, 2); if (!l.length) return '';
    return X().pn(L('Maslahatlar', 'Suggestions', 'Советы'), null, '', null, '<div class="fgm-tips">' + l.map(function (t) {
      return '<div class="fgm-tip">' + (t.app ? X().tileFor(t.app, 'sm') : '') + '<p>' + E(t.t) + '</p><div><button type="button" class="fg-btn sm" data-fgm="tip" data-v="' + E(t.id) + '">' + E(t.b) + '</button><button type="button" class="fg-btn sm ghost" data-fgm="tipno" data-v="' + E(t.id) + '">' + E(L('Kerak emas', 'Dismiss', 'Не нужно')) + '</button></div></div>';
    }).join('') + '</div>');
  }
  function tipOff(id) { var st = X().fgS(); (st.tipsOff = st.tipsOff || {})[id] = Date.now(); X().save(); }
  function tipDo(id) {
    var t = tips().filter(function (y) { return y.id === id; })[0], c = X().cfg(); if (!t) return;
    if (t.go) { X().UI.pomo = true; window.xOpenBlocker('block'); return; }
    if (t.rule) (c.rules = c.rules || []).push(Object.assign({ id: 'r' + Date.now().toString(36), on: true }, t.rule));
    if (t.mind) (c.mindful = c.mindful || []).push({ app: t.app, label: X().labelOf(t.app), on: true });
    tipOff(id); X().saveCfg(); X().rerender(); toast('✅ ' + t.b);
  }

  // ---------- 📊 Hisobotlar: hafta / oy / yil ----------
  var REP = null, MON = { uz: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'] };
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function range(kind, off) { // off: 0 — joriy, -1 — oldingi
    var n = new Date(X().nowMs()), y = n.getFullYear(), m = n.getMonth();
    return kind === 'year' ? { a: new Date(y + off, 0, 1), b: new Date(y + off, 11, 31), t: String(y + off) } : (function (d) { return { a: d, b: new Date(d.getFullYear(), d.getMonth() + 1, 0), t: MON[LANG][d.getMonth()] + ' ' + d.getFullYear() }; })(new Date(y, m + off, 1));
  }
  async function rpcRep(r) { var q = await supabase.rpc('fg_report', { p_from: ymd(r.a), p_to: ymd(r.b) }); if (q.error) throw q.error; return q.data || {}; }
  function sum2(l) { return (l || []).reduce(function (s, x) { return s + x[1]; }, 0); }
  async function repData(kind, off) {
    if (kind === 'week') { var w = X().weeklyHtml(); return Object.assign(w, { title: L('Mening haftam', 'My week', 'Моя неделя') }); }
    var r = range(kind, off), pr = range(kind, off - 1), z = await Promise.all([rpcRep(r), rpcRep(pr)]), d = z[0], bars = [], lab = [], i, today = X().dayStr(0);
    var tot = sum2(d.days) / 60, prev = sum2(z[1].days) / 60, n = (d.days || []).length, focus = sum2(d.focus);
    if (kind === 'year') { for (i = 0; i < 12; i++) { bars.push(0); lab.push(MON[LANG][i].slice(0, 3)); } (d.days || []).forEach(function (x) { bars[+x[0].slice(5, 7) - 1] += x[1] / 60; }); }
    else { for (i = 1; i <= r.b.getDate(); i++) { bars.push(0); lab.push(i === 1 || i % 5 === 0 ? String(i) : ''); } (d.days || []).forEach(function (x) { bars[+x[0].slice(8) - 1] += x[1] / 60; }); }
    // Joriy davr hali tugamagan: solishtirish kunlik o'rtacha bo'yicha
    var avg = n ? tot / n : 0, pavg = (z[1].days || []).length ? prev / z[1].days.length : 0, pct = pavg ? Math.round((avg - pavg) / pavg * 100) : null;
    var best = (d.days || []).filter(function (x) { return x[0] !== today && x[1] > 300; }).sort(function (a, b) { return a[1] - b[1]; })[0], mx = Math.max.apply(null, bars.concat([0.001]));
    var h = '<div class="fg-kpis in"><div><b>' + E(X().fmt(tot)) + '</b><span>' + E(L('Jami ekran vaqti', 'Total screen time', 'Всего у экрана')) + '</span></div><div class="' + (!pct ? '' : pct > 0 ? 'warn' : 'ok') + '"><b>' + (pct == null ? '—' : (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '') + Math.abs(pct) + '%') + '</b><span>' + E(kind === 'year' ? L('O\'tgan yilga', 'vs last year', 'к прошлому году') : L('O\'tgan oyga', 'vs last month', 'к прошлому месяцу')) + '</span></div><div><b>' + E(X().fmt(avg)) + '</b><span>' + E(L('Kuniga o\'rtacha', 'Daily average', 'В среднем за день')) + '</span></div></div>' +
      '<div class="fgm-bars ' + kind + '">' + bars.map(function (v, k) { return '<div title="' + E((lab[k] || k + 1) + ' — ' + X().fmt(v)) + '"><i style="height:' + Math.max(v ? 3 : 0, v / mx * 100).toFixed(1) + '%"></i><span>' + E(lab[k]) + '</span></div>'; }).join('') + '</div>' +
      '<div class="fg-note">🎯 ' + E(L('Fokus: ', 'Focus: ', 'Фокус: ') + X().fmt(focus)) + (best ? ' · 🌿 ' + E(L('Eng yengil kun: ', 'Lightest day: ', 'Самый лёгкий день: ') + (+best[0].slice(8)) + ' ' + MON[LANG][+best[0].slice(5, 7) - 1] + ' (' + X().fmt(best[1] / 60) + ')') : '') + '</div>';
    var top = (d.apps || []).slice(0, 5);
    h += !n ? '<div class="fg-empty">' + E(L('Bu davr uchun ma\'lumot yo\'q', 'No data for this period', 'Нет данных за этот период')) + '</div>' : '<div class="fg-lbl">🏆 ' + E(L('Eng ko\'p vaqt olganlar', 'Top time sinks', 'Больше всего времени')) + '</div><div class="fg-card fg-pkl">' + top.map(function (x) { return '<div class="fg-all-r">' + X().tileFor(x[0], 'sm') + '<span class="fg-all-n"><b>' + E(x[1] || X().labelOf(x[0])) + '</b></span><span class="fg-all-t">' + E(X().fmt(x[2] / 60)) + '</span></div>'; }).join('') + '</div>';
    return { html: h, title: r.t, total: tot, avg: avg, bars: bars, focus: focus, empty: !n, top: top.map(function (x) { return [x[1] || X().labelOf(x[0]), x[2] / 60]; }), more: !d.first || ymd(r.a) > d.first };
  }
  async function report(kind, off) {
    off = off || 0; FGPlus.link().catch(function () {});
    var K = [['week', L('Hafta', 'Week', 'Неделя')], ['month', L('Oy', 'Month', 'Месяц')], ['year', L('Yil', 'Year', 'Год')]], pre = document.querySelector('.fg-ov .fgm-rep'), o;
    var head = '<h3>' + E(L('Hisobot', 'Report', 'Отчёт')) + '</h3><div class="fg-seg wide">' + K.map(function (k) { return '<button type="button" class="' + (k[0] === kind ? 'on' : '') + '" data-rk="' + k[0] + '">' + E(k[1]) + '</button>'; }).join('') + '</div>' + (kind === 'week' ? '' : '<div class="fg-day fgm-per"><button type="button" data-ro="-1" aria-label="‹">‹</button><b>' + E(range(kind, off).t) + '</b><button type="button" data-ro="1" aria-label="›"' + (off >= 0 ? ' disabled' : '') + '>›</button></div>');
    var wrap = function (b) { return '<div class="fgm-rep">' + head + b + '<div class="fg-acts"><button type="button" class="fg-btn ghost" data-fg-close>' + E(L('Yopish', 'Close', 'Закрыть')) + '</button><button type="button" class="fg-btn" data-rs disabled>' + E(L('Rasm qilib ulashish', 'Share as image', 'Поделиться картинкой')) + '</button></div></div>'; };
    if (pre) { o = pre.closest('.fg-ov'); pre.outerHTML = wrap('<div class="fg-empty">' + E(L('Yuklanmoqda…', 'Loading…', 'Загрузка…')) + '</div>'); } else o = X().openSheet(wrap('<div class="fg-empty">' + E(L('Yuklanmoqda…', 'Loading…', 'Загрузка…')) + '</div>'));
    var me = REP = {}, d = null, bind = function () {
      o.querySelectorAll('[data-rk]').forEach(function (b) { b.onclick = function () { report(b.dataset.rk, 0); }; });
      o.querySelectorAll('[data-ro]').forEach(function (b) { b.onclick = function () { report(kind, off + +b.dataset.ro); }; });
      var s = o.querySelector('[data-rs]'); s.disabled = !d || d.empty || !(d.total > 0); s.onclick = function () { shareImg(d); };
      var p = o.querySelector('[data-ro="-1"]'); if (p && d && !d.more) p.disabled = true;
    };
    bind();
    try { d = await repData(kind, off); } catch (e) { d = { html: '<div class="fg-empty">⚠️ ' + E(L('Yuklab bo\'lmadi. Internetni tekshiring.', 'Could not load. Check your connection.', 'Не удалось загрузить. Проверьте интернет.')) + '</div>', empty: 1 }; }
    if (me !== REP || !document.body.contains(o)) return; // boshqa davr tanlandi yoki yopildi
    o.querySelector('.fgm-rep').outerHTML = wrap(d.html); bind();
  }
  // Ulashiladigan rasm (1080×1350)
  function drawCard(d) {
    var W = 1080, H = 1350, cv = document.createElement('canvas'), x = cv.getContext('2d'), F = function (s, w) { return (w || 500) + ' ' + s + 'px "FG Text", system-ui, sans-serif'; }, D = function (s) { return '800 ' + s + 'px "FG Display", "Arial Narrow", sans-serif'; };
    cv.width = W; cv.height = H;
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H); x.fillStyle = '#DDC3A5'; x.fillRect(0, 0, W, 760);
    var fit = function (t, w) { t = String(t); if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
    x.fillStyle = '#59402C'; x.font = F(38); x.fillText('FocusGate', 80, 112); x.textAlign = 'right'; x.fillText(d.title, W - 80, 112); x.textAlign = 'left';
    x.fillStyle = '#2C1D12'; x.font = D(190); x.fillText(X().fmt(d.total >= 6000 ? Math.round(d.total / 60) * 60 : d.total), 74, 330);
    x.fillStyle = '#59402C'; x.font = F(36); x.fillText(L('ekran vaqti', 'screen time', 'у экрана') + ' · ' + L('kuniga ', '', 'в день ') + X().fmt(d.avg) + L('', ' a day', ''), 80, 396);
    var n = d.bars.length, bw = (W - 160) / n, mx = Math.max.apply(null, d.bars.concat([0.001]));
    d.bars.forEach(function (v, i) { var h = Math.max(v ? 5 : 2, v / mx * 260), gap = n > 12 ? 5 : 14; x.fillStyle = v ? '#6F4323' : 'rgba(44,29,18,.18)'; x.fillRect(80 + i * bw, 720 - h, bw - gap, h); });
    x.fillStyle = '#2C1D12'; x.font = F(34, 700); x.fillText(L('Eng ko\'p vaqt', 'Most time', 'Больше всего времени'), 80, 846);
    d.top.slice(0, 4).forEach(function (t, i) { var y = 914 + i * 66; x.font = F(38); x.fillStyle = '#2C1D12'; x.fillText(fit(t[0], 600), 80, y); x.textAlign = 'right'; x.fillStyle = '#6B5647'; x.fillText(X().fmt(t[1]), W - 80, y); x.textAlign = 'left'; });
    x.fillStyle = '#EADDCE'; x.fillRect(80, 1190, W - 160, 2);
    x.fillStyle = '#85552F'; x.font = F(38, 700); x.fillText(L('Fokus: ', 'Focus: ', 'Фокус: ') + X().fmt(d.focus || 0), 80, 1266);
    x.textAlign = 'right'; x.fillStyle = '#6B5647'; x.font = F(30); x.fillText('levelupday.github.io/FocusGate', W - 80, 1266);
    return cv;
  }
  async function shareImg(d) {
    try { await Promise.all(['800 60px "FG Display"', '500 30px "FG Text"', '700 30px "FG Text"'].map(function (f) { return document.fonts.load(f); })); } catch (e) {}
    drawCard(d).toBlob(function (bl) {
      var f = new File([bl], 'focusgate.png', { type: 'image/png' });
      if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], text: 'FocusGate ' + FGPlus.linkNow() }).catch(function () {}); return; }
      var a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'focusgate-' + d.title.replace(/\s+/g, '-') + '.png'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
      toast('🖼 ' + L('Rasm yuklandi', 'Image downloaded', 'Картинка скачана'));
    }, 'image/png');
  }

  // ---------- 🔔 Brauzer bildirishnomalari (shu brauzerda; sayt ochiq turganda) ----------
  var NT = { pomo: null, warned: {}, reqs: null, at: 0 };
  function ntOn() { return lsGet('fgNotify') === '1' && 'Notification' in window && Notification.permission === 'granted'; }
  function notifRow() {
    if (!X().real() || !('Notification' in window)) return '';
    var no = Notification.permission === 'denied';
    return '<div class="fg-opt" data-name="brauzer bildirishnoma browser notifications уведомления браузера"><span class="fg-set-ic">🔔</span><span class="fg-set-t"><b>' + E(L('Brauzer bildirishnomalari', 'Browser notifications', 'Уведомления браузера')) + '</b><small>' + E(no ? L('Brauzerda taqiqlangan: manzil qatoridagi qulfcha → Notifications → Allow', 'Blocked in the browser: padlock in the address bar → Notifications → Allow', 'Запрещено в браузере: замок в адресной строке → Уведомления → Разрешить') : L('Sayt ochiq turganda: limit tugashi, do\'stlik so\'rovi, fokus va tanaffus', 'While the site is open: limits, friend requests, focus and breaks', 'Пока сайт открыт: лимиты, заявки в друзья, фокус и перерывы')) + '</small></span>' + X().sw(ntOn(), 'data-fgm="notify"', no) + '</div>';
  }
  async function notifyToggle() {
    if (ntOn()) { lsSet('fgNotify', '0'); X().rerender(); return; }
    var p = await Notification.requestPermission(); lsSet('fgNotify', p === 'granted' ? '1' : '0'); X().rerender();
    if (p === 'granted') push('ok', L('Bildirishnomalar yoqildi', 'Notifications are on', 'Уведомления включены'), 'FocusGate');
  }
  async function push(tag, title, body) {
    if (!ntOn()) return;
    var o = { tag: 'fg-' + tag, body: body, icon: 'icons/icon-192.png' };
    try { var r = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(); if (r && r.active) { await r.showNotification(title, o); return; } } catch (e) {}
    try { var n = new Notification(title, o); n.onclick = function () { window.focus(); n.close(); }; } catch (e) {}
  }
  // Kompyuter dasturi yoki kengaytma ishlayotgan bo'lsa, shu xabarlarni o'zi ko'rsatadi — takrorlamaymiz
  function other() { return X().FG.devices.some(function (d) { return X().devKind(d) !== 'phone' && X().devOn(d) && !X().verLt(d.agent_version, '0.9.0'); }); }
  function oldDev() { return X().FG.devices.some(function (d) { return X().devKind(d) !== 'phone' && X().verLt(d.agent_version, '0.9.0'); }); }
  function tick() {
    var x = X(); if (!x.real()) return;
    var p = x.pomoNow(), key = p ? (p.work ? 'w' : 'b') + p.round : '';
    if (NT.pomo !== null && key !== NT.pomo && p) {
      var n = Math.ceil((p.end - x.nowMs()) / 60000), t = p.work ? L('Ish vaqti: ', 'Time to work: ', 'Время работать: ') + min(n) : L('Tanaffus: ', 'Break: ', 'Перерыв: ') + min(n);
      if (NT.pomo) { beep(); toast((p.work ? '🍅 ' : '☕ ') + t); }
      if (NT.pomo && !other()) push('pomo', t, L(p.round + '-raund', 'Round ' + p.round, 'Раунд ' + p.round));
    }
    if (p && p.work && NT.pomo && key !== NT.pomo && oldDev()) { x.cfg().focusUntil = p.end; x.saveCfg(); }
    NT.pomo = key;
    if (Date.now() - NT.at < 20000) return; NT.at = Date.now();
    if (!ntOn() || other()) return;
    var d = x.dayStr(0);
    dailyRules().forEach(function (r) { var lm = x.ruleMin(r, 0), u = x.usedMin(r.app, 0), left = lm - u, k = d + r.id + (left <= 0 ? 'x' : 'w'); if (!(lm > 0) || r.skip === d || left > 5 || (left > 0 && lm <= 5) || NT.warned[k]) return; NT.warned[k] = 1; var nm = r.label || x.labelOf(r.app); push('lim' + r.id, left > 0 ? L(nm + ': ' + min(Math.ceil(left)) + ' qoldi', nm + ': ' + min(Math.ceil(left)) + ' left', nm + ': осталось ' + min(Math.ceil(left))) : L(nm + ': bugungi limit tugadi', nm + ': today\'s limit is used up', nm + ': лимит на сегодня исчерпан'), 'FocusGate'); });
  }
  function beep() { // raund almashganda qisqa ohang (faqat ovoz yoqilgan bo'lsa)
    if (!AU.src || !AU.ctx) return;
    [660, 880].forEach(function (f, i) { var o = AU.ctx.createOscillator(), g = AU.ctx.createGain(), t = AU.ctx.currentTime + i * 0.22; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g); g.connect(AU.ctx.destination); o.start(t); o.stop(t + 0.55); });
  }
  async function checkReqs() {
    try { await window.FGApp.syncFriends(); } catch (e) { return; }
    var l = (S.friends && S.friends.incoming) || [], seen = NT.reqs; NT.reqs = l.map(function (q) { return q.request_id; });
    if (seen && !other()) l.forEach(function (q) { if (seen.indexOf(q.request_id) === -1) push('fr' + q.request_id, L(q.name + ' do\'st bo\'lmoqchi', q.name + ' wants to be friends', q.name + ' хочет добавить вас в друзья'), L('Akkaunt → Do\'stlar', 'Account → Friends', 'Аккаунт → Друзья')); });
  }

  // ---------- 👋 Tanishuv (yangi foydalanuvchi: qurilma ham, limit ham yo'q) ----------
  var OB = [['site:youtube', 'YouTube'], ['site:instagram', 'Instagram'], ['site:tiktok', 'TikTok'], ['site:facebook', 'Facebook'], ['telegram.exe', 'Telegram'], ['cat:games', ''], ['site:netflix', 'Netflix'], ['site:x', 'X (Twitter)']];
  function onboard() {
    var x = X(), c = x.FG.cfg;
    if (!x.sbOk() || !c || c.onb || x.FG.err || (c.rules || []).length || x.FG.devices.length || document.body.classList.contains('guest') || document.querySelector('.fg-ov, dialog[open]') || sessionStorage.getItem('fgPendingPair')) return;
    var step = 0, pick = {}, mins = 30, o = x.openSheet('<div data-ob></div>'), box = o.querySelector('[data-ob]');
    o.querySelector('.fg-x').hidden = true;
    var done = function () { c.onb = 1; x.saveCfg(true); };
    var name = function (a) { return a[1] || L('O\'yinlar', 'Games', 'Игры'); };
    var ua = navigator.userAgent, os = /Windows/.test(ua) ? 'Windows' : /Android|iPhone|iPad/.test(ua) ? '' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    function draw() {
      var h = '<div class="fgm-dots" aria-hidden="true">' + [0, 1, 2].map(function (i) { return '<i class="' + (i <= step ? 'on' : '') + '"></i>'; }).join('') + '</div>', n = Object.keys(pick).length;
      if (step === 0) h += '<h3>' + E(L('Sizni nima ko\'proq chalg\'itadi?', 'What distracts you most?', 'Что вас больше всего отвлекает?')) + '</h3><p class="fg-p">' + E(L('Bir nechtasini tanlang. Keyin istalgan payt o\'zgartirasiz.', 'Pick a few. You can change this any time.', 'Выберите несколько. Потом можно изменить.')) + '</p><div class="fgm-pick">' + OB.map(function (a) { return '<button type="button" aria-pressed="' + !!pick[a[0]] + '" data-p="' + a[0] + '">' + x.tileFor(a[0], 'sm') + '<b>' + E(name(a)) + '</b></button>'; }).join('') + '</div>';
      if (step === 1) h += '<h3>' + E(L('Har biriga kuniga qancha vaqt?', 'How much time a day for each?', 'Сколько времени в день на каждое?')) + '</h3><p class="fg-p">' + E(L('Vaqt tugasa, FocusGate uni ertagacha yopadi. Yopishdan oldin ogohlantiradi.', 'When it runs out, FocusGate closes it until tomorrow. It warns you first.', 'Когда время закончится, FocusGate закроет его до завтра. Сначала предупредит.')) + '</p><div class="fg-chips fgm-big">' + [15, 30, 45, 60, 90].map(function (m) { return '<button type="button" class="' + (m === mins ? 'on' : '') + '" data-m="' + m + '">' + min(m) + '</button>'; }).join('') + '</div>';
      if (step === 2) h += '<h3>' + E(L('Endi kompyuterga o\'rnating', 'Now install it on your computer', 'Теперь установите на компьютер')) + '</h3><ol class="fgm-ol"><li><b>' + E(L('Dastur' + (os ? ' (' + os + ')' : ''), 'The app' + (os ? ' (' + os + ')' : ''), 'Программа' + (os ? ' (' + os + ')' : ''))) + '</b><span>' + E(L('Ilovalarni kuzatadi va yopadi.', 'Tracks and closes apps.', 'Следит за приложениями и закрывает их.')) + '</span></li><li><b>' + E(L('Brauzer kengaytmasi', 'The browser extension', 'Расширение браузера')) + '</b><span>' + E(L('Saytlarni, Shorts va Reels\'ni yopadi.', 'Closes sites, Shorts and Reels.', 'Закрывает сайты, Shorts и Reels.')) + '</span></li><li><b>' + E(L('Tasdiqlash', 'Confirm', 'Подтверждение')) + '</b><span>' + E(L('Ochilgan sahifada «Ulash» ni bosasiz. Tamom.', 'Press “Connect” on the page that opens. Done.', 'На открывшейся странице нажмите «Подключить». Готово.')) + '</span></li></ol>';
      h += '<div class="fg-acts"><button type="button" class="fg-btn ghost" data-skip>' + E(step === 2 ? L('Keyinroq', 'Later', 'Позже') : L('O\'tkazib yuborish', 'Skip', 'Пропустить')) + '</button><button type="button" class="fg-btn" data-next' + (step === 0 && !n ? ' disabled' : '') + '>' + E(step === 2 ? L('O\'rnatishga o\'tish', 'Go to install', 'К установке') : L('Davom etish', 'Continue', 'Продолжить')) + '</button></div>';
      box.innerHTML = h;
      box.querySelectorAll('[data-p]').forEach(function (b) { b.onclick = function () { if (pick[b.dataset.p]) delete pick[b.dataset.p]; else pick[b.dataset.p] = 1; draw(); }; });
      box.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { mins = +b.dataset.m; draw(); }; });
      box.querySelector('[data-skip]').onclick = function () { if (step < 2) { step = 2; draw(); return; } done(); x.closeSheet(); };
      box.querySelector('[data-next]').onclick = function () {
        if (step === 1) { c.rules = OB.filter(function (a) { return pick[a[0]]; }).map(function (a, i) { return { id: 'r' + Date.now().toString(36) + i, app: a[0], label: name(a), kind: 'daily', minutes: mins, on: true }; }); if (!(c.focusApps || []).length) c.focusApps = c.rules.map(function (r) { return { app: r.app, label: r.label, on: true }; }); done(); }
        if (step === 2) { done(); x.closeSheet(); x.today(); window.scrollTo(0, 0); return; }
        step++; draw();
      };
    }
    draw();
  }

  // ---------- 💾 Yopishdan oldingi muhlat ----------
  function graceRow(sel) {
    var g = X().cfg().grace; g = g == null ? 30 : g;
    var s = function (n) { return n + ' ' + L('soniya', 'seconds', 'секунд'); };
    return '<div class="fg-opt" data-name="saqlash save сохранить"><span class="fg-set-ic">💾</span><span class="fg-set-t"><b>' + E(L('Yopishdan oldin ogohlantirish', 'Warning before closing', 'Предупреждение перед закрытием')) + '</b><small>' + E(L('Dastur yopilishidan oldin ishingizni saqlab olishga vaqt beradi', 'Gives you time to save your work before an app closes', 'Даёт время сохранить работу перед закрытием')) + '</small></span>' + sel('data-fg-grace', g, [[0, L('Darhol', 'At once', 'Сразу')], [30, s(30)], [60, s(60)], [120, s(120)]]) + '</div>';
  }

  // ---------- Hodisalar ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fgm]'); if (!b) return;
    var k = b.dataset.fgm, v = b.dataset.v, x = X(), c = x.cfg();
    if (k === 'mode') { x.UI.pomo = v === '1'; x.rerender(); }
    else if (k === 'pre') { if (!x.real()) return x.needConnect(); var p = PRE[+v]; c.pomo = { start: 0, work: p[0], brk: p[1], long: p[2], every: 4, rounds: p[3] }; x.saveCfg(); x.rerender(); }
    else if (k === 'pomo') { if (!x.real()) return x.needConnect(); if (hasTargets()) x.startFocus(0, null, pomoCfg()); }
    else if (k === 'snd') { var pr = sndPref(); if (AU.kind === v) { sndStop(); } else { sndPlay(v); pr.k = v; } x.save(); x.rerender(); }
    else if (k === 'earnset') earnSheet();
    else if (k === 'earnuse') earnUse();
    else if (k === 'cal') calSheet();
    else if (k === 'tip') tipDo(v);
    else if (k === 'tipno') { tipOff(v); x.rerender(); }
    else if (k === 'notify') notifyToggle();
  });
  document.addEventListener('change', function (e) {
    var t = e.target, x = X(); if (!t.dataset) return;
    if (t.dataset.fgmPomo) {
      if (!x.real()) return x.needConnect();
      var p = pomoCfg(), k = t.dataset.fgmPomo, B = { work: [5, 120], brk: [1, 30], long: [1, 60], rounds: [1, 12] }[k];
      p[k] = clamp(t.value, B[0], B[1], p[k]); x.cfg().pomo = Object.assign({ start: 0 }, p); x.saveCfg(); setTimeout(x.rerender, 0);
    } else if ('fgmAuto' in t.dataset) { sndPref().auto = t.checked; x.save(); }
    else if ('fgmVol' in t.dataset) x.save();
  });
  document.addEventListener('input', function (e) { var t = e.target; if (t.dataset && 'fgmVol' in t.dataset) { sndPref().vol = +t.value; if (AU.gain && AU.src) AU.gain.gain.setTargetAtTime(vol(+t.value), AU.ctx.currentTime, 0.05); } });

  return {
    oldDev: oldDev, focusTabs: focusTabs, pomoCard: pomoCard, soundHtml: soundHtml, earnHtml: earnHtml, calHtml: calHtml, tipsHtml: tipsHtml, notifRow: notifRow, graceRow: graceRow, report: report, earn: earn, tick: tick, drawCard: drawCard,
    focusStart: function () { var p = sndPref(); if (p.auto && p.k && !AU.src) { sndPlay(p.k); X().rerender(); } },
    push: function (a, b, c) { if (ntOn()) push(a, b, c); },
    focusEnd: function (s) { if (!s) FGPlus.roomEnd(); if (AU.src) sndStop(); if (s) push('done', L('Fokus yakunlandi', 'Focus complete', 'Фокус завершён'), min(s.min)); },
    loaded: function () { FGLand.mine(); calLoad(); checkReqs(); setTimeout(onboard, 400); },
    reset: function () { CAL = { at: 0, row: null }; NT = { pomo: null, warned: {}, reqs: null, at: 0 }; TIPC.key = ''; sndStop(); }
  };
})();
