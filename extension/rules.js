// Timelatch kengaytmasi — qoidalar (Windows agentidagi core.go bilan bir xil mantiq).
// Kalitlar: mashhur saytlar "site:youtube", boshqalari "site:<domen>" (masalan "site:kun.uz").

export const KNOWN = [
  ['site:youtube', 'YouTube', ['youtube.com', 'youtu.be']],
  ['site:instagram', 'Instagram', ['instagram.com']],
  ['site:tiktok', 'TikTok', ['tiktok.com']],
  ['site:facebook', 'Facebook', ['facebook.com', 'fb.com']],
  ['site:x', 'X (Twitter)', ['x.com', 'twitter.com']],
  ['site:twitter', 'Twitter', []],
  ['site:reddit', 'Reddit', ['reddit.com']],
  ['site:twitch', 'Twitch', ['twitch.tv']],
  ['site:netflix', 'Netflix', ['netflix.com']],
  ['site:vk', 'VK', ['vk.com']],
  ['site:telegram', 'Telegram Web', ['web.telegram.org']],
  ['site:discord', 'Discord (web)', ['discord.com']],
  ['site:pinterest', 'Pinterest', ['pinterest.com']],
];

// 🕒 Ishonchli vaqt: kompyuter soati o'zgartirilsa ham server vaqti bo'yicha (farq har sinxronda yangilanadi)
export const clock = { off: 0 };
export function now() { return new Date(Date.now() + clock.off); }

// Tizim/ichki sahifalar hisoblanmaydi va bloklanmaydi
const SKIP = /^(newtab|extensions|settings|chrome|edge|about|devtools)$/;

function hostMatches(host, dom) { return host === dom || host.endsWith('.' + dom); }

export function cleanHost(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return '';
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch (e) { return ''; }
}

// Sayt kaliti va nomi (null — hisoblanmaydi)
export function siteOf(url, rules) {
  const host = cleanHost(url);
  if (!host || SKIP.test(host) || host === 'levelupday.github.io') return null;
  for (const r of rules || []) {
    if (!r.app || !r.app.startsWith('site:')) continue;
    if (KNOWN.some((k) => k[0] === r.app)) continue;
    const kw = r.app.slice(5);
    if (kw && (kw.includes('.') ? hostMatches(host, kw) : host.includes(kw))) return { key: r.app, label: r.label || kw };
  }
  for (const [key, label, doms] of KNOWN) if (doms.some((d) => hostMatches(host, d))) return { key, label };
  // Boshqa saytlar: oxirgi 2 qism (kun.uz, github.com); 3 qismli zonalar (co.uk, com.tr) uchun 3 qism
  const parts = host.split('.');
  const base = parts.length > 2 && /^(co|com|org|net|gov|edu|ac)$/.test(parts[parts.length - 2]) ? parts.slice(-3).join('.') : parts.slice(-2).join('.');
  return { key: 'site:' + base, label: base };
}

// Saytlar kategoriyalari (agentdagi cats.go va saytdagi blocker.js bilan bir xil)
export const SITE_CAT = {
  'site:instagram': 'social', 'site:tiktok': 'social', 'site:facebook': 'social', 'site:x': 'social', 'site:twitter': 'social', 'site:vk': 'social',
  'site:telegram': 'social', 'site:discord': 'social', 'site:reddit': 'social', 'site:pinterest': 'social',
  'site:youtube': 'fun', 'site:netflix': 'fun', 'site:twitch': 'fun', 'site:kinopoisk': 'fun', 'site:roblox': 'games',
  'site:coursera': 'study', 'site:udemy': 'study', 'site:khanacademy': 'study', 'site:duolingo': 'study',
};
export function catOf(cfg, key) { return (cfg && cfg.cats && cfg.cats[key]) || SITE_CAT[key] || 'web'; }
export function matches(cfg, ruleApp, key) { return ruleApp === key || (ruleApp.startsWith('cat:') && catOf(cfg, key) === ruleApp.slice(4)); }
// Sayt bo'limlari ("site:youtube#shorts") — statistika uchun; limit va kategoriya yig'indisiga qo'shilmaydi
export function isSection(key) { return key.indexOf('#') !== -1; }

function hm(s) { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : 0; }
function weekday(d) { const wd = d.getDay(); return wd === 0 ? 7 : wd; }
// Kunlik limit bugun necha daqiqa (r.perDay: "1".."7" → daqiqa)
export function ruleMinutes(r, d = now()) {
  const v = r.perDay && r.perDay[String(weekday(d))]; let m = v != null ? +v : (r.minutes || 0);
  if (m > 0 && r.extra && r.extra.day === dayKey(d)) m += +r.extra.min || 0; // tangaga sotib olingan qo'shimcha vaqt
  return m;
}
export function modeActive(m, d = now()) { return !!(m && (m.on || (m.sched && inSchedule(m, d)))); }
// Jadval: asosiy oraliq yoki qo'shimcha oraliqlardan biri (r.ranges)
export function inRule(r, d) { return inSchedule(r, d) || (r.ranges || []).some((w) => inSchedule({ days: r.days, from: w.from, to: w.to }, d)); }
// Fokus: qo'lda boshlangan yoki takrorlanadigan reja (cfg.focusPlans)
// 🍅 Pomodoro bosqichi (agent/guard.go → Pomo.At va focusgate.js → pomoAt bilan bir xil): {work, round, end} yoki null
export function pomoAt(p, ms) {
  if (!p || !(p.start > 0) || !(p.work > 0) || !(p.rounds > 0) || p.rounds > 24 || ms < p.start) return null;
  let t = p.start;
  for (let i = 1; i <= p.rounds; i++) {
    t += p.work * 60000;
    if (ms < t) return { work: true, round: i, end: t };
    if (i === p.rounds) break;
    t += (p.every > 0 && i % p.every === 0 && p.long > 0 ? p.long : p.brk || 0) * 60000;
    if (ms < t) return { work: false, round: i, end: t };
  }
  return null;
}
export function focusOn(cfg, d = now()) {
  const ms = d.getTime(), po = pomoAt(cfg.pomo, ms);
  if ((cfg.focusUntil || 0) > ms || (po && po.work)) return true;
  if ((cfg.calEvents || []).some((e) => ms >= e.s && ms < e.e)) return true; // 📅 kalendardagi dars / ish
  return (cfg.focusPlans || []).some((p) => { if (!p.on || !(p.min > 0)) return false; const s = hm(p.at), e = s + p.min; return inSchedule({ days: p.days, from: p.at, to: String(Math.floor(e / 60) % 24).padStart(2, '0') + ':' + String(e % 60).padStart(2, '0') }, d); });
}
// Kalit so'z: manzil yoki sarlavhada (kamida 3 harf)
export function keywordHit(cfg, text) { const t = String(text || '').toLowerCase(); return (cfg.keywords || []).map((k) => String(k).toLowerCase().trim()).find((k) => k.length >= 3 && t.includes(k)) || ''; }
const BROWSER_EXE = /^(chrome|msedge|firefox|brave|opera|opera_gx|vivaldi|browser|arc|yandex)\.exe$/;
// Fokusda "faqat ruxsat etilganlar": sayt ruxsat etilganmi
export function allowedSite(cfg, key) {
  const list = cfg.allowApps || [];
  if (list.some((f) => f.app && matches(cfg, f.app, key))) return true;
  // Ro'yxatda birorta ham sayt yo'q, lekin brauzer ruxsat etilgan — barcha saytlar ochiq
  return !list.some((f) => /^site:/.test(f.app || '')) && list.some((f) => BROWSER_EXE.test(f.app || ''));
}
export function mindfulSite(cfg, key) { return (cfg.mindful || []).some((f) => f.on && f.app && matches(cfg, f.app, key)); }
export function inSchedule(r, d) {
  const wd = weekday(d);
  if (r.days && r.days.length && r.days.indexOf(wd) === -1) return false;
  const from = hm(r.from), to = hm(r.to), now = d.getHours() * 60 + d.getMinutes();
  if (from === to) return true;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

// check — sayt hozir bloklanganmi? used(appYokiCat) — bugun sarflangan soniyalar (son ham berish mumkin)
// Qoida shu qurilmada ishlaydimi: r.devs (fg_devices.id) bo'sh — hammasida; aks holda shu kengaytma
// yoki u turgan kompyuter (cfg._me / cfg._pc — sinxronda qo'yiladi) ro'yxatda bo'lsa
export function forMe(cfg, r) {
  const d = r && r.devs;
  if (!Array.isArray(d) || !d.length || !cfg._me) return true;
  return d.includes(cfg._me) || (!!cfg._pc && d.includes(cfg._pc));
}
export function check(cfg, key, used, at = now()) {
  if (!cfg || !key) return null;
  const usedOf = typeof used === 'function' ? used : () => used || 0;
  const ms = at.getTime();
  if (!cfg.strict && (cfg.pauseUntil || 0) > ms) return null;
  const fo = focusOn(cfg, at);
  if (fo && (cfg.focusApps || []).some((f) => f.on && matches(cfg, f.app, key))) return { reason: 'focus' };
  if (fo && cfg.allowOnly && !allowedSite(cfg, key)) return { reason: 'allow' };
  for (const m of cfg.modes || []) {
    if (!modeActive(m, at)) continue;
    const inList = (m.apps || []).some((f) => f.app && matches(cfg, f.app, key));
    if (m.allow ? !inList : inList) return { reason: m.allow ? 'allow' : 'mode', rule: { label: m.name } };
  }
  for (const o of cfg.over || []) if (o.app && matches(cfg, o.app, key)) return { reason: o.reason, rule: { label: o.label } };
  const today = dayKey(at);
  for (const r of cfg.rules || []) {
    if (!r.on || !r.app || r.skip === today || !forMe(cfg, r) || !matches(cfg, r.app, key)) continue;
    if (r.kind === 'always') return { reason: 'always', rule: r };
    if (r.kind === 'schedule' && inRule(r, at)) return { reason: 'schedule', rule: r };
    const lim = r.kind === 'daily' ? ruleMinutes(r, at) : 0;
    if (lim > 0 && usedOf(r.app.startsWith('cat:') ? r.app : key) >= lim * 60) return { reason: 'daily', rule: Object.assign({}, r, { minutes: lim }) };
  }
  return null;
}

export function dayKey(d = now()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
