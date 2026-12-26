// Timelatch — brauzer kengaytmasi (Chrome / Edge / Brave / Opera; Firefox uchun: build-firefox.py, Manifest V3).
//  • Faol tabdagi saytda o'tgan vaqtni hisoblaydi (bo'sh turilganda/oyna fokusda bo'lmaganda to'xtaydi)
//  • Bloklangan saytni (doimiy / jadval / kunlik limit / fokus) "bloklandi" sahifasiga yo'naltiradi
//  • Har daqiqada server bilan sinxronlanadi: foydalanish → server, sozlamalar ← server (Windows agenti bilan bir xil)
//  • Ulash: Timelatch saytida "Ulash" tasdiqlanadi (#fgpair=KOD)
import { siteOf, check, dayKey, catOf, isSection, mindfulSite, ruleMinutes, forMe, keywordHit, clock, now, pomoAt, inSchedule } from './rules.js';

import * as Ad from './adblock.js';

const FN = 'https://fhfffabubxoqfwerawom.supabase.co/functions/v1/focusgate';
const APP = 'https://levelupday.github.io/FocusGate/';
const VERSION = 'ext-' + chrome.runtime.getManifest().version;
const BLOCKED = chrome.runtime.getURL('blocked.html');

// ---------- Saqlash ----------
const S = {
  async get(k) { const o = await chrome.storage.local.get(k); return o[k]; },
  async set(o) { await chrome.storage.local.set(o); },
};
// 🐞 Kengaytmaning o'z xatosi: keyingi sinxronlashda serverga boradi (sahifa manzili yoki matni emas, faqat xato nomi va kod qatori)
function crash(m, st) { m = String(m || ''); if (!m || /unauthorized|expired|^http \d|fetch|network|No tab|No window|Extension context|cannot be (scripted|edited)|user gesture|Tabs cannot/i.test(m)) return; S.set({ crash: { msg: m.slice(0, 300), stack: String(st || '').slice(0, 2000) } }).catch(() => {}); }
self.addEventListener('error', (e) => crash(e.message, e.error && e.error.stack));
self.addEventListener('unhandledrejection', (e) => crash((e.reason && e.reason.message) || e.reason, e.reason && e.reason.stack));
async function cfgOf() { const c = (await S.get('cfg')) || {}; clock.off = +c._off || 0; return c; }

async function api(body) {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) throw Object.assign(new Error('unauthorized'), { code: 401 });
  if (r.status === 410) throw Object.assign(new Error('expired'), { code: 410 });
  if (!r.ok) throw new Error(data.error || ('http ' + r.status));
  return data;
}

// ---------- Ulash ----------
function browserName() {
  const ua = navigator.userAgent || '';
  const b = /Firefox\//.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /YaBrowser/.test(ua) ? 'Yandex' : 'Chrome';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return b + (os ? ' · ' + os : '');
}
async function startPair() {
  const p = await S.get('pair');
  if (p && Date.now() - p.at < 14 * 60 * 1000) { chrome.tabs.create({ url: APP + '#fgpair=' + p.code }); return p.code; }
  const nl = navigator.language || '', sfx = /^uz/.test(nl) ? 'kengaytma' : /^ru/.test(nl) ? 'расширение' : 'extension';
  const r = await api({ action: 'pair_start', name: browserName() + ' (' + sfx + ')' });
  await S.set({ pair: { code: r.code, at: Date.now() } });
  chrome.tabs.create({ url: APP + '#fgpair=' + r.code });
  pollPair();
  return r.code;
}
let polling = false;
async function pollPair() {
  if (polling) return; polling = true;
  try {
    for (let i = 0; i < 100; i++) {
      const p = await S.get('pair');
      if (!p || (await S.get('token'))) break;
      try {
        const r = await api({ action: 'pair_poll', code: p.code });
        if (r.token) {
          await S.set({ token: r.token, pair: null, resetSeen: now().getTime() });
          notifyPopup();
          sync();
          break;
        }
      } catch (e) { if (e.code === 410) { await S.set({ pair: null }); break; } }
      await new Promise((res) => setTimeout(res, 3000));
    }
  } finally { polling = false; }
}

// ---------- Vaqtni hisoblash ----------
// Joriy segment storage.session'da (service worker uxlab qolsa ham yo'qolmaydi)
// Har daqiqada alarm bor: oraliq bundan uzun bo'lsa, kompyuter uxlagan (qopqoq yopilgan) — uyqu vaqti hisoblanmaydi
const spent = (ms) => ms > 150000 ? 60 : Math.max(0, Math.round(ms / 1000));
// Kompyuter uyg'onganda bir necha hodisa birga keladi: navbatsiz har biri o'sha oraliqni alohida qo'shib yuborardi
let trackQ = Promise.resolve();
function inTurn(fn) { const p = trackQ.then(fn); trackQ = p.catch(() => {}); return p; }
const flushNow = () => inTurn(() => flush());
const refreshCurrent = () => inTurn(refreshNow);
// 0.10.0 gacha yozilgan buzuq soatlar (bir soatda 60 daqiqadan ko'p): ortiqcha 30 daqiqalik bo'laklar olib tashlanadi
async function repairUsage() {
  const usage = await S.get('usage'); if (!usage) return;
  for (const day of Object.values(usage)) for (const u of Object.values(day)) (u.h || []).forEach((h, i) => {
    if (h > 3600) { const ok = h > 3900 ? h % 1800 : 3600; u.h[i] = ok; u.s = Math.max(0, u.s - (h - ok)); }
  });
  await S.set({ usage });
}
async function flush(next) {
  await cfgOf(); // clock.off
  const { cur } = await chrome.storage.session.get('cur');
  const t = now().getTime();
  if (cur && cur.key) {
    const sec = spent(t - cur.since);
    if (sec > 0) await addUsage(cur.key, cur.label, sec, new Date(cur.since));
  }
  await chrome.storage.session.set({ cur: next === undefined ? (cur && cur.key ? { ...cur, since: t } : null) : next });
}
// Yozuvlar ketma-ket (navbat bilan) — bir vaqtda kelgan bo'lim xabarlari bir-birini o'chirib yubormasin
let usageQ = Promise.resolve();
function addUsage(key, label, sec, at, open) {
  usageQ = usageQ.then(() => addUsageNow(key, label, sec, at, open)).catch(() => {});
  return usageQ;
}
async function addUsageNow(key, label, sec, at, open) {
  const usage = (await S.get('usage')) || {};
  const d = dayKey(at);
  const day = usage[d] || (usage[d] = {});
  const u = day[key] || (day[key] = { label, s: 0, h: new Array(24).fill(0) });
  u.label = label || u.label; u.s += sec; u.h[at.getHours()] += sec;
  if (open) { u.o = (u.o || 0) + 1; (u.oh || (u.oh = new Array(24).fill(0)))[at.getHours()]++; }
  // 4 kundan eskilari o'chiriladi
  const keep = new Set([0, 1, 2, 3].map((i) => dayKey(new Date(now() - i * 86400000))));
  Object.keys(usage).forEach((k) => { if (!keep.has(k)) delete usage[k]; });
  await S.set({ usage });
}
async function refreshNow() {
  const cfg = await cfgOf();
  // Holat har safar brauzerdan so'raladi: xizmat uxlab qolsa, eslab qolingan qiymat yo'qoladi
  const idle = await chrome.idle.queryState(120).catch(() => 'active');
  if (cfg.track === false || idle === 'locked') { await flush(null); return; }
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) { await flush(null); return; }
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (idle === 'idle' && !(tab && tab.audible)) { await flush(null); return; } // ovozli video ko'rilyapti — hisoblanadi
  const site = tab && tab.url ? siteOf(tab.url, cfg.rules) : null;
  const { cur } = await chrome.storage.session.get('cur');
  if (site && cur && cur.key === site.key && cur.tabId === tab.id) { await flush(); return; }
  // Ochilishlar soni: boshqa saytdan o'tilganda (shu saytda oxirgi bo'lganiga 30 soniyadan ko'p bo'lsa)
  if (site && (!cur || cur.key !== site.key)) {
    const { seen } = await chrome.storage.session.get('seen');
    const m = seen || {};
    if (!m[site.key] || Date.now() - m[site.key] > 30000) await addUsage(site.key, site.label, 0, now(), true);
  }
  if (cur && cur.key) { const { seen } = await chrome.storage.session.get('seen'); const m = seen || {}; m[cur.key] = Date.now(); await chrome.storage.session.set({ seen: m }); }
  await flush(site ? { key: site.key, label: site.label, tabId: tab.id, since: now().getTime() } : null);
}

// ---------- Bloklash ----------
async function usedToday(key) {
  const usage = (await S.get('usage')) || {}, remote = (await S.get('remote')) || {};
  let local = ((usage[dayKey()] || {})[key] || {}).s || 0;
  // Kun boshlanishi (cfg.dayStart, masalan 4): yarim tundan keyin ham kechagi limit davom etadi
  const ds = +((await cfgOf()).dayStart) || 0;
  if (ds > 0 && now().getHours() < ds) { const y = new Date(now() - 864e5); local += ((usage[dayKey(y)] || {})[key] || {}).s || 0; }
  const { cur } = await chrome.storage.session.get('cur');
  const live = cur && cur.key === key ? spent(now() - cur.since) : 0;
  return Math.max(local + live, remote[key] || 0);
}
const ADULT = /(^|\.)(pornhub|xvideos|xnxx|xhamster|redtube|youporn|spankbang|onlyfans|chaturbate|brazzers|stripchat|bongacams|livejasmin|eporner|tnaflix|beeg|rule34|nhentai|hentaihaven)\./;
// ▶️ YouTube cheklangan rejimi (xavfsiz qidiruv bilan birga): har bir so'rovga "YouTube-Restrict: Moderate" sarlavhasi
async function syncSafe(cfg) {
  if (!chrome.declarativeNetRequest) return;
  const rules = cfg.safeSearch ? [{ id: 9001, priority: 3000000, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'YouTube-Restrict', operation: 'set', value: 'Moderate' }] },
    condition: { requestDomains: ['youtube.com', 'm.youtube.com', 'youtubei.googleapis.com', 'youtube.googleapis.com', 'www.youtube-nocookie.com'], resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest'] } }] : [];
  try { await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [9001], addRules: rules }); } catch (e) {}
}
async function enforce(tabId, url) {
  if (!url || url.startsWith(BLOCKED)) return;
  const cfg = await cfgOf();
  if (!(await S.get('token'))) return;
  // 🔍 Xavfsiz qidiruv: Google / Bing / DuckDuckGo natijalarida majburiy
  if (cfg.safeSearch && /^https?:/.test(url)) {
    try {
      const u = new URL(url), h = u.hostname.replace(/^www\./, '');
      const set = /^google\.[a-z.]+$/.test(h) && u.pathname === '/search' && u.searchParams.get('safe') !== 'active' ? ['safe', 'active']
        : h === 'bing.com' && u.pathname === '/search' && u.searchParams.get('adlt') !== 'strict' ? ['adlt', 'strict']
        : h === 'duckduckgo.com' && u.searchParams.get('q') && u.searchParams.get('kp') !== '1' ? ['kp', '1'] : null;
      if (set) { u.searchParams.set(set[0], set[1]); chrome.tabs.update(tabId, { url: u.toString() }).catch(() => {}); return; }
    } catch (e) {}
  }
  const paused = !cfg.strict && (cfg.pauseUntil || 0) > now();
  // 🔞 Kattalar kontenti va 🔤 kalit so'zlar (manzilda)
  if (!paused && /^https?:/.test(url)) {
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
    const kw = keywordHit(cfg, decodeURIComponent(url).replace(/[-_+/.]/g, ' ') + ' ' + host);
    const adult = cfg.adult && (ADULT.test(host) || /porn|xxx/.test(host));
    if (kw || adult) {
      const k = adult ? 'adult' : 'kw:' + kw, l = adult ? host : '«' + kw + '»';
      const q = new URLSearchParams({ k, l, r: adult ? 'adult' : 'keyword', u: url });
      chrome.tabs.update(tabId, { url: BLOCKED + '?' + q.toString() }).catch(() => {});
      event('site_block', k, l, adult ? 'adult' : 'keyword');
      return;
    }
  }
  const site = siteOf(url, cfg.rules);
  if (!site) return;
  // 🌬 Ongli ochish: avval "nafas oling" sahifasi; "Ha" desa — N daqiqa ruxsat
  if (mindfulSite(cfg, site.key) && !check(cfg, site.key, 0)) {
    const { grants } = await chrome.storage.session.get('grants');
    if (!grants || !(grants[site.key] > now())) {
      const q = new URLSearchParams({ mode: 'mindful', k: site.key, l: site.label, u: url, s: String(cfg.mindfulSec || 10), m: String(cfg.mindfulMin || 15) });
      chrome.tabs.update(tabId, { url: BLOCKED + '?' + q.toString() }).catch(() => {});
      return;
    }
  }
  // Kategoriya limiti uchun: shu kategoriyadagi barcha saytlar yig'indisi
  const usage = (await S.get('usage')) || {}, remote = (await S.get('remote')) || {};
  const keys = new Set(Object.keys(usage[dayKey()] || {}).concat(Object.keys(remote)).filter((k) => !isSection(k)));
  const cache = {};
  for (const k of keys) cache[k] = await usedToday(k);
  if (!(site.key in cache)) cache[site.key] = await usedToday(site.key);
  const used = (app) => app.startsWith('cat:') ? Object.keys(cache).filter((k) => catOf(cfg, k) === app.slice(4)).reduce((n, k) => n + cache[k], 0) : (cache[app] || 0);
  const v = check(cfg, site.key, used);
  if (!v) return;
  const q = new URLSearchParams({ k: site.key, l: site.label, r: v.reason, m: v.rule && v.rule.minutes ? String(v.rule.minutes) : '', n: v.rule && v.rule.label && v.reason === 'mode' ? v.rule.label : '', u: url });
  chrome.tabs.update(tabId, { url: BLOCKED + '?' + q.toString() }).catch(() => {});
  event('site_block', site.key, site.label, v.reason);
}
async function enforceAll() {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) if (t.url) await enforce(t.id, t.url);
}

// ⏳ Ogohlantirish (Telegram orqali): kunlik limitning cfg.warnAt foizlarida va 5 daqiqa qolganda — kuniga bir marta
async function warnCheck() {
  const cfg = await cfgOf();
  if (!(await S.get('token'))) return;
  const warned = (await S.get('warned')) || {}, d = dayKey();
  let changed = false;
  for (const r of cfg.rules || []) {
    const lim = r.kind === 'daily' && r.on && r.skip !== d && r.app && r.app.startsWith('site:') && forMe(cfg, r) ? ruleMinutes(r) : 0;
    if (!lim) continue;
    const used = await usedToday(r.app), left = lim * 60 - used;
    if (left <= 0) continue;
    let best = -1;
    for (const p of (r.warnAt && r.warnAt.length ? r.warnAt : cfg.warnAt) || []) { const k = d + '|' + r.app + '|p' + p; if (p > 0 && p < 100 && used * 100 >= lim * 60 * p && !warned[k]) { warned[k] = 1; changed = true; best = Math.max(best, p); } }
    const k5 = d + '|' + r.app;
    if (lim > 5 && left <= 300 && !warned[k5]) { warned[k5] = 1; changed = true; best = 0; }
    if (best >= 0 && !(await findAgent().catch(() => null))) note('warn:' + r.app, cfg, 'warn', T3(cfg, '⏳ {a}: {n} daqiqa qoldi', '⏳ {a}: {n} min left', '⏳ {a}: осталось {n} мин').replace('{a}', r.label || r.app.slice(5)).replace('{n}', Math.ceil(left / 60)), T3(cfg, 'Kunlik limit tez orada tugaydi.', 'Your daily limit is almost up.', 'Дневной лимит скоро закончится.'));
    if (best >= 0) event('warn', r.app, r.label || r.app, best ? 'p' + best : 'daily');
  }
  if (changed) { Object.keys(warned).forEach((k) => { if (!k.startsWith(d)) delete warned[k]; }); await S.set({ warned }); }
}

// ---------- 🔔 Brauzer bildirishnomalari ----------
function T3(cfg, uz, en, ru) { const l = cfg.lang || (navigator.language || '').slice(0, 2); return l === 'ru' ? ru : l === 'uz' ? uz : en; }
function quietNow(cfg) { const q = cfg.quiet; return !!(q && q.from !== q.to && inSchedule(q, now())); }
function note(id, cfg, kind, title, message) {
  if (!chrome.notifications || cfg.notif === false || quietNow(cfg) || (kind === 'warn' && cfg.notifWarn === false)) return;
  chrome.notifications.create('fg:' + id, { type: 'basic', iconUrl: 'icons/icon128.png', title, message }).catch(() => {});
}
async function friendNotes(list) {
  const seen = (await S.get('seenReqs')) || [], cfg = await cfgOf();
  for (const q of list) if (!seen.includes(q.id)) note('friend:' + q.id, cfg, 'friend', T3(cfg, "👥 {a} do'st bo'lmoqchi", '👥 {a} wants to be friends', '👥 {a} хочет добавить вас в друзья').replace('{a}', q.name), T3(cfg, "Javob berish: Timelatch → Akkaunt → Do'stlar.", 'Reply in Timelatch → Account → Friends.', 'Ответить: Timelatch → Аккаунт → Друзья.'));
  await S.set({ seenReqs: list.map((q) => q.id) });
}
// 🍅 Ish va tanaffus almashganda (kompyuter dasturi bo'lmasa)
async function pomoNote() {
  const cfg = await cfgOf(), p = pomoAt(cfg.pomo, now().getTime()), key = p ? cfg.pomo.start + ':' + (p.work ? 'w' : 'b') + p.round : '';
  const { pomoKey } = await chrome.storage.session.get('pomoKey');
  if (key === (pomoKey || '')) return;
  await chrome.storage.session.set({ pomoKey: key });
  if (p) chrome.alarms.create('fg-pomo', { when: p.end - clock.off + 500 }); // keyingi bosqich o'z vaqtida
  await enforceAll();
  if (await findAgent().catch(() => null)) return;
  const n = p ? Math.ceil((p.end - now()) / 60000) : 0;
  if (p) note('pomo', cfg, 'pomo', p.work ? T3(cfg, '🍅 Ish vaqti: {n} daqiqa', '🍅 Time to work: {n} min', '🍅 Время работать: {n} мин').replace('{n}', n) : T3(cfg, '☕ Tanaffus: {n} daqiqa', '☕ Break: {n} min', '☕ Перерыв: {n} мин').replace('{n}', n), p.work ? p.round + ' / ' + cfg.pomo.rounds : T3(cfg, "Turing, cho'ziling, uzoqqa qarang.", 'Stand up, stretch, look into the distance.', 'Встаньте, разомнитесь, посмотрите вдаль.'));
  else if (pomoKey && cfg.pomo && cfg.pomo.start) note('pomo', cfg, 'pomo', T3(cfg, '🍅 Pomodoro tugadi', '🍅 Pomodoro finished', '🍅 Помодоро завершён'), T3(cfg, 'Barcha raundlar bajarildi.', 'All rounds are done.', 'Все раунды выполнены.'));
}
if (chrome.notifications) chrome.notifications.onClicked.addListener((id) => { if (id.startsWith('fg:')) { chrome.notifications.clear(id); chrome.tabs.create({ url: APP }); } });

// ---------- Hodisalar → server → Telegram ----------
const lastEv = {};
let evTimer = 0;
async function event(kind, app, label, reason) {
  const k = kind + '|' + app;
  if (lastEv[k] && Date.now() - lastEv[k] < 60000) return;
  lastEv[k] = Date.now();
  const events = (await S.get('events')) || [];
  events.push({ kind, app, label, reason, at: now().getTime() });
  await S.set({ events: events.slice(-200) });
  clearTimeout(evTimer); evTimer = setTimeout(sync, 4000);
}

// ---------- 💻 Shu kompyuterdagi Timelatch (Windows agenti) ----------
// Agent 127.0.0.1 da o'z qurilma ID'sini aytadi (faqat hozir ekrandagi Windows foydalanuvchisiniki) —
// server kengaytmani shu kompyuterga bog'laydi (saytda "Kompyuter → Brauzer kengaytmasi: ulangan").
const LOCAL_PORTS = [47623, 47624, 47625, 47626, 47627]; // agent/local.go bilan bir xil
async function findAgent() {
  const { agent } = await chrome.storage.session.get('agent');
  if (agent && Date.now() - agent.at < (agent.id ? 5 : 2) * 60000) return agent.id || null;
  // 🔀 Portlarni ketma-ket emas, parallel so'raymiz — ketma-ket (5 × 700ms = 3.5s gacha) sekinlik
  // ba'zan shu sinxronlash siklida agentni "topolmay qoldi" deb, kengaytma vaqtincha
  // kompyuterdan uzilib-ulanib turganday ko'rinishiga olib kelardi.
  const probes = LOCAL_PORTS.map((port) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 700);
    return fetch('http://127.0.0.1:' + port + '/focusgate/id', { signal: ctl.signal, cache: 'no-store' })
      .then((r) => r.status === 200 ? r.json().catch(() => ({})) : null)
      .then((j) => (j && j.app === 'focusgate' && /^[0-9a-f-]{36}$/i.test(j.id || '')) ? j.id : null)
      .catch(() => null)
      .finally(() => clearTimeout(t));
  });
  const results = await Promise.all(probes);
  const id = results.find((x) => x) || null;
  await chrome.storage.session.set({ agent: { id, at: Date.now() } });
  return id;
}

// ---------- Sinxronlash ----------
let syncing = false;
let syncFailStreak = 0;
let syncRetryTimer = null;
async function sync() {
  if (syncing) return; syncing = true;
  try {
    await flushNow();
    const token = await S.get('token');
    if (!token) { if (await S.get('pair')) pollPair(); return; }
    const usage = (await S.get('usage')) || {};
    const rows = [];
    [dayKey(), dayKey(new Date(now() - 86400000))].forEach((d) => {
      const day = usage[d] || {};
      Object.keys(day).sort((a, b) => day[b].s - day[a].s).slice(0, 80).forEach((k) => {
        if (day[k].s >= 1 || day[k].o) rows.push({ day: d, app: k, label: day[k].label, seconds: day[k].s, hours: day[k].h, opens: day[k].o || 0, open_hours: day[k].oh || [] });
      });
    });
    const events = (await S.get('events')) || [];
    await S.set({ events: [] });
    let r;
    const resetSeen = (await S.get('resetSeen')) || 0;
    const pcId = await findAgent().catch(() => null);
    let incog = null; try { incog = await chrome.extension.isAllowedIncognitoAccess(); } catch (e) {}
    const t0 = Date.now(), cr = await S.get('crash');
    try { r = await api({ ads: await Ad.stat(), crash: cr || undefined, action: 'sync', token, version: VERSION, usage: rows, events, today: dayKey(), reset_seen: resetSeen, pc_id: pcId, incognito: incog }); }
    catch (e) {
      const back = (await S.get('events')) || []; await S.set({ events: events.concat(back).slice(-200) });
      // Saytda uzildi — eski qoidalar bilan bloklashda davom etmaymiz
      if (e.code === 401) { await S.set({ token: null, cfg: {}, device: null }); await enforceAll().catch(() => {}); notifyPopup(); }
      throw e;
    }
    if (cr) await S.set({ crash: null });
    // Saytda statistika tozalangan — bu brauzerdagi hisob ham noldan
    const ra = Number((r.config || {}).statsResetAt) || 0;
    if (ra > resetSeen) { usageQ = usageQ.then(() => S.set({ usage: {}, warned: {}, events: [], resetSeen: ra })); await usageQ; }
    // _me / _pc — qoidalar qaysi qurilmalarga tegishli ekanini tekshirish uchun (rules.js → forMe)
    const dv = r.device || {};
    // Kichik farq (tarmoq kechikishi) hisobga olinmaydi
    const diff = r.now ? Math.round(r.now - (t0 + Date.now()) / 2) : 0, off = Math.abs(diff) > 60000 ? diff : 0, jump = off - clock.off;
    if (jump) await flushNow(); // joriy bo'lak eski soat bilan yopiladi
    await S.set({ cfg: Object.assign({}, r.config || {}, { _me: dv.id || null, _pc: dv.parent || pcId || null, _off: off }), remote: r.site_usage || {}, device: r.device || null, syncedAt: Date.now() });
    clock.off = off;
    if (jump) { const { cur } = await chrome.storage.session.get('cur'); if (cur && cur.key) await chrome.storage.session.set({ cur: { ...cur, since: cur.since + jump } }); }
    if (!pcId) await friendNotes(r.friend_reqs || []); // kompyuter dasturi bo'lsa — xabarni u ko'rsatadi
    syncSafe(r.config || {}).catch(() => {});
    Ad.apply().catch(() => {});
    // 🔄 Saytdan masofaviy buyruq (Sozlamalar → Qurilmalar): kengaytmani qayta yuklash
    const cmd = (r.config || {}).cmd;
    if (cmd && cmd.id && now() - (+cmd.at || 0) < 3600e3 && cmd.id !== (await S.get('lastCmd'))) { await S.set({ lastCmd: cmd.id }); if (cmd.act === 'restart' || cmd.act === 'update') setTimeout(() => chrome.runtime.reload(), 500); }
    await enforceAll();
    await warnCheck().catch(() => {});
    await pomoNote().catch(() => {});
    notifyPopup();
    syncFailStreak = 0;
  } catch (e) {
    // 🔁 Oflayn yoki qisqa tarmoq uzilishi — keyingi daqiqalik alarmni kutib o'tirmasdan,
    // 8 soniyadan keyin bir necha marta tezroq qayta urinamiz (server haqiqatan uzoq vaqt
    // ishlamasa — cheksiz urinmasin deb ko'pi bilan 3 marta, keyin odatdagi alarm davom etadi).
    syncFailStreak++;
    if (syncFailStreak <= 3) { clearTimeout(syncRetryTimer); syncRetryTimer = setTimeout(sync, 8000); }
  }
  finally { syncing = false; }
}
function notifyPopup() { chrome.runtime.sendMessage({ type: 'fg:update' }).catch(() => {}); }
// 🌐 Tarmoq qaytganda keyingi daqiqalik alarmni kutmasdan darhol sinxronlashga urinamiz
if (typeof self !== 'undefined' && self.addEventListener) {
  self.addEventListener('online', () => { syncFailStreak = 0; sync(); });
}

// ---------- Hodisalar ----------
chrome.runtime.onInstalled.addListener(async (d) => {
  chrome.alarms.create('fg-tick', { periodInMinutes: 1 });
  chrome.idle.setDetectionInterval(120);
  Ad.apply(true).catch(() => {});
  if (d.reason === 'update') await inTurn(() => { usageQ = usageQ.then(repairUsage).catch(() => {}); return usageQ; });
  if (d.reason === 'install' && !(await S.get('token'))) startPair().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('fg-tick', { periodInMinutes: 1 }); chrome.idle.setDetectionInterval(120); Ad.apply(true).catch(() => {}); sync(); });
chrome.alarms.onAlarm.addListener(async (a) => { if (a.name === 'fg-pomo') { await pomoNote(); return; } if (a.name === 'fg-tick') { await Ad.tick().catch(() => {}); await refreshCurrent(); await sync(); } });
chrome.tabs.onActivated.addListener(() => refreshCurrent());
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === 'loading') enforce(tabId, info.url || tab.url);
  if (tab.active && (info.url || info.status === 'complete')) refreshCurrent();
});
chrome.windows.onFocusChanged.addListener(() => refreshCurrent());
chrome.idle.onStateChanged.addListener(() => refreshCurrent());
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && /^ad:/.test(msg.type)) return Ad.onMessage(msg, sender, reply);
  if (msg && msg.type === 'fg:pair') { startPair().then((c) => reply({ code: c }), (e) => reply({ error: String(e.message || e) })); return true; }
  if (msg && msg.type === 'fg:sync') { sync().then(() => reply({ ok: true })); return true; }
  if (msg && msg.type === 'fg:unpair') { S.set({ token: null, cfg: {}, remote: {} }).then(() => reply({ ok: true })); return true; }
  if (msg && msg.type === 'fg:closeTab' && sender.tab) { chrome.tabs.remove(sender.tab.id); }
  // Sayt ichidagi bo'lim vaqti (insite.js har 5 soniyada)
  if (msg && msg.type === 'fg:sec' && typeof msg.key === 'string' && /^site:[a-z0-9.]+#[a-z]+$/.test(msg.key)) {
    (async () => { const cfg = await cfgOf(); if (cfg.track !== false && (await S.get('token'))) await addUsage(msg.key, String(msg.label || '').slice(0, 60), Math.min(30, Math.max(0, +msg.s || 0)), now()); })().then(() => reply({ ok: true }));
    return true;
  }
  if (msg && msg.type === 'fg:secUsed' && Array.isArray(msg.keys)) {
    (async () => { const out = {}; for (const k of msg.keys.slice(0, 10)) out[k] = await usedToday(String(k)); return out; })().then(reply);
    return true;
  }
  // "Nafas oling" sahifasi: "Ha, kerak" — N daqiqa ruxsat; "Yo'q" — hodisa
  if (msg && msg.type === 'fg:grant' && typeof msg.key === 'string') {
    (async () => { const { grants } = await chrome.storage.session.get('grants'); const g = grants || {}; g[msg.key] = now().getTime() + Math.min(240, Math.max(1, +msg.min || 15)) * 60000; await chrome.storage.session.set({ grants: g }); })().then(() => reply({ ok: true }));
    return true;
  }
  if (msg && msg.type === 'fg:mindfulNo' && typeof msg.key === 'string') { event('site_block', msg.key, String(msg.label || msg.key), 'mindful'); if (sender.tab) chrome.tabs.remove(sender.tab.id); }
});
