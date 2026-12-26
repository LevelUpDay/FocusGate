// 🚫 Reklama bloki.
//  • So'rovlar: ads/net.json (+ track, annoy) — brauzerning o'zi to'sadi (declarativeNetRequest), sahifa kutib qolmaydi
//  • Bo'sh joylar: ads/css.json — shu sahifaga tegishlisi uslub qilib qo'yiladi (adhide.js so'raydi)
//  • Sahifa ichidagi reklama kodi (YouTube va b.): ads/yt.js va ads/scriptlets.js
//  • Yangi reklama domenlari haftada bir marta saytdan olinadi (faqat ro'yxat, kod emas)
// Sozlama: cfg.ads = { off, track, annoy, allow: [domen] } (sayt) + adLocal = { off, allow } (shu brauzer, popup)
import { FN } from './ads/scriptlets.js';
import { FREE } from './ads/meta.js';
import { dayKey } from './rules.js';

const LIST = 'https://levelupday.github.io/FocusGate/downloads/ads.txt';
const DNR = chrome.declarativeNetRequest, SETS = ['net', 'track', 'annoy'];
const OWN = ['levelupday.github.io'];
const get = (k) => chrome.storage.local.get(k);
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const hostOf = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, '') : ''; } catch (e) { return ''; } };

export async function state() {
  const { cfg, adLocal } = await get(['cfg', 'adLocal']);
  const a = (cfg && cfg.ads) || {}, l = adLocal || {};
  return { on: !a.off && !l.off, track: !!a.track, annoy: !!a.annoy, allow: [...new Set([...(a.allow || []), ...(l.allow || [])].filter((h) => HOST.test(h)))].sort() };
}
const under = (host, list) => list.some((d) => host === d || host.endsWith('.' + d));

// ---------- Yoqish va o'chirish ----------
let queue = Promise.resolve();
export function apply(force) { const p = queue.then(() => applyNow(force)); queue = p.catch(() => {}); return p; }
async function applyNow(force) {
  if (!DNR) return;
  const s = await state(), sig = JSON.stringify(s);
  const { adSig } = await chrome.storage.session.get('adSig');
  if (!force && adSig === sig) return;
  const want = SETS.filter((k) => s.on && (k === 'net' || s[k]));
  const set = (on) => DNR.updateEnabledRulesets({ enableRulesetIds: on, disableRulesetIds: SETS.filter((k) => !on.includes(k)) });
  // Brauzerda boshqa blokerlar ham bo'lsa, qoidalar uchun joy yetmasligi mumkin — asosiysi baribir yoqiladi
  try { await set(want); } catch (e) { await set(want.slice(0, 2)).catch(() => set(want.slice(0, 1))); }
  const free = OWN.concat(s.allow);
  await DNR.updateDynamicRules({ removeRuleIds: [9002], addRules: s.on ? [{ id: 9002, priority: 2000000, action: { type: 'allowAllRequests' }, condition: { requestDomains: free, resourceTypes: ['main_frame', 'sub_frame'] } }] : [] });
  if (!s.on) await DNR.updateDynamicRules({ removeRuleIds: [9003] });
  else await fresh(true).catch(() => {});
  const skip = free.flatMap((h) => ['*://' + h + '/*', '*://*.' + h + '/*']);
  await chrome.scripting.unregisterContentScripts({ ids: ['ad-hide', 'ad-yt'] }).catch(() => chrome.scripting.unregisterContentScripts({ ids: ['ad-hide'] }).catch(() => {}));
  if (s.on) {
    const list = [{ id: 'ad-hide', matches: ['http://*/*', 'https://*/*'], excludeMatches: skip, js: ['adhide.js'], runAt: 'document_start', allFrames: true }];
    if (!under('youtube.com', s.allow)) list.push({ id: 'ad-yt', matches: ['*://*.youtube.com/*'], js: ['ads/yt.js'], runAt: 'document_start', allFrames: true, world: 'MAIN' });
    await chrome.scripting.registerContentScripts(list);
  }
  if (DNR.setExtensionActionOptions) await DNR.setExtensionActionOptions({ displayActionCountAsBadgeText: s.on }).catch(() => {});
  if (chrome.action.setBadgeBackgroundColor) chrome.action.setBadgeBackgroundColor({ color: '#85552F' });
  await chrome.storage.session.set({ adSig: sig });
}

// ---------- Haftalik yangi domenlar ----------
async function fresh(force) {
  const { adList } = await get('adList');
  const at = (adList && adList.at) || 0, has = (await DNR.getDynamicRules()).some((r) => r.id === 9003);
  if (Date.now() - at < 7 * 864e5 && (has || !force)) return;
  const res = await fetch(LIST, { cache: 'no-cache' });
  if (!res.ok) return;
  const d = (await res.text()).split('\n').filter((x) => HOST.test(x));
  if (d.length < 1000) return;
  await DNR.updateDynamicRules({ removeRuleIds: [9003], addRules: [{ id: 9003, priority: 1, action: { type: 'block' }, condition: { requestDomains: d, excludedResourceTypes: ['main_frame'] } }] });
  await chrome.storage.local.set({ adList: { at: Date.now(), n: d.length } });
}

// ---------- Hisob: bugun va jami ----------
export async function tick() {
  const s = await state();
  if (!s.on) return;
  await fresh().catch(() => {});
  if (!DNR || !DNR.getMatchedRules) return;
  const { adAt } = await chrome.storage.session.get('adAt'), to = Date.now();
  await chrome.storage.session.set({ adAt: to });
  const r = await DNR.getMatchedRules({ minTimeStamp: adAt || to - 60000 });
  const n = r.rulesMatchedInfo.filter((x) => x.timeStamp < to && (x.rule.ruleId === 9003 || (x.rule.rulesetId in FREE && x.rule.ruleId > FREE[x.rule.rulesetId]))).length;
  if (n) await add(n);
}
async function add(n) {
  const { adStat } = await get('adStat'), d = dayKey(), o = adStat || { d, n: 0, t: 0 };
  await chrome.storage.local.set({ adStat: { d, n: (o.d === d ? o.n : 0) + n, t: o.t + n } });
}
export async function stat() { const { adStat } = await get('adStat'); return adStat || undefined; }

// ---------- Sahifa so'raydi: nimani yashirish ----------
const json = (f) => fetch(chrome.runtime.getURL('ads/' + f)).then((r) => r.json());
let cssP = null, jsP = null;
const cssData = () => cssP || (cssP = json('css.json').then((c) => {
  c.set = { a: new Set(c.gen.a.split(' ')), n: new Set(c.gen.n.split(' ')) };
  c.nogen = new Set(c.nogen); c.nohide = new Set(c.nohide);
  return c;
}));
const jsData = () => jsP || (jsP = json('js.json'));
const HIDE = '{display:none!important}';
// a.b.google.co.uk → o'zi, yuqori domenlari va google.* ko'rinishi
export function names(host) {
  const p = host.split('.'), out = [];
  for (let i = 0; i < p.length - 1; i++) out.push(p.slice(i).join('.'));
  const cut = p.length > 2 && p[p.length - 1].length === 2 && /^(co|com|net|org|gov|edu|ac)$/.test(p[p.length - 2]) ? 2 : 1;
  for (let i = 0; i < p.length - cut; i++) out.push(p.slice(i, p.length - cut).join('.') + '.*');
  return out;
}
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
const groups = (s) => ['a'].concat(s.track ? 't' : [], s.annoy ? 'n' : []);
const excOf = (c, nm) => new Set(nm.flatMap((h) => own(c.exc, h) || []));

export function pageRules(c, s, host) {
  const nm = names(host), css = [], ext = [];
  if (nm.some((h) => c.nohide.has(h))) return { css: '', ext, gen: false };
  const ex = excOf(c, nm), gr = groups(s), seen = new Set();
  for (const h of nm) {
    const r = own(c.site, h); if (!r) continue;
    for (const g of gr) for (const k of 'scx') for (const i of r[g + k] || []) {
      const b = c.s[i]; if (seen.has(b) || ex.has(b)) continue;
      seen.add(b);
      if (k === 's') css.push(b + HIDE); else if (k === 'c') css.push(b); else ext.push(/\}\s*$/.test(b) ? b : b + ' { display: none !important; }');
    }
  }
  const gen = !nm.some((h) => c.nogen.has(h));
  if (gen) for (const g of ['a', 'n']) if (gr.includes(g)) for (const b of c.wide[g]) if (!ex.has(b)) css.push(b + HIDE);
  return { css: css.join('\n'), ext, gen };
}
export function tokenRules(c, s, host, tokens) {
  const ex = excOf(c, names(host)), gr = groups(s), css = [];
  for (const t of tokens) {
    if (typeof t !== 'string') continue;
    if ((c.set.a.has(t) || (s.annoy && c.set.n.has(t))) && !ex.has(t)) css.push(t + HIDE);
    for (const [g, b] of own(c.gx, t) || []) if (gr.includes(g) && !ex.has(b)) css.push(b + HIDE);
  }
  return css.join('\n');
}
export function pageCalls(j, s, host) {
  const nm = names(host), ex = new Set(nm.flatMap((h) => own(j.exc, h) || [])), gr = groups(s), out = new Set();
  for (const h of nm) for (const [g, k] of own(j.site, h) || []) if (gr.includes(g) && !ex.has(k)) out.add(k);
  return [...out].map((k) => j.calls[k]);
}

export function onMessage(msg, sender, reply) {
  if (msg.type === 'ad:page' || msg.type === 'ad:tok') { page(msg, sender).then(reply, () => reply(null)); return true; }
  if (sender.tab && !String(sender.url || '').startsWith(chrome.runtime.getURL(''))) return false; // qolgani — faqat popup
  if (msg.type === 'ad:info') { info(msg.tab, msg.url).then(reply, () => reply(null)); return true; }
  if (msg.type === 'ad:set') { change(msg).then(() => reply({ ok: true }), () => reply(null)); return true; }
  return false;
}
async function page(msg, sender) {
  const tab = sender.tab; if (!tab) return null;
  const host = hostOf(sender.url) || hostOf(sender.origin), top = hostOf(tab.url) || host, s = await state();
  if (!host || !s.on || under(top, OWN.concat(s.allow))) return null;
  const target = sender.documentId ? { tabId: tab.id, documentIds: [sender.documentId] } : { tabId: tab.id, frameIds: [sender.frameId || 0] };
  const put = (css) => (css ? chrome.scripting.insertCSS({ target, css, origin: 'USER' }).catch(() => {}) : null);
  if (msg.type === 'ad:tok') { await put(tokenRules(await cssData(), s, host, (msg.t || []).slice(0, 5000))); return { ok: true }; }
  // Skriptlar birinchi: sahifa kodi ishga tushib ulgurmasin
  const calls = pageCalls(await jsData(), s, host);
  calls.forEach((c, i) => { chrome.scripting.executeScript({ target, world: 'MAIN', injectImmediately: true, func: FN[c[0]], args: [{ name: c[0], args: c.slice(1), engine: 'extension', version: '1', verbose: false, uniqueId: 'tl' + i }, c.slice(1)] }).catch(() => {}); });
  const r = pageRules(await cssData(), s, host);
  put(r.css);
  if (r.ext.length) await chrome.scripting.executeScript({ target, files: ['ads/extcss.js'], injectImmediately: true }).catch(() => {});
  return { g: r.gen, x: r.ext };
}

// ---------- Popup ----------
async function info(tabId, url) {
  const s = await state(), host = hostOf(url || '');
  let n = 0;
  try { n = parseInt(await chrome.action.getBadgeText({ tabId }), 10) || 0; } catch (e) {}
  const { adStat, cfg, adLocal } = await get(['adStat', 'cfg', 'adLocal']);
  return { on: s.on, host, site: !under(host, s.allow), n, own: under(host, OWN), far: !!(cfg && cfg.ads && (cfg.ads.off || under(host, cfg.ads.allow || []))), off: !!(adLocal && adLocal.off), day: adStat && adStat.d === dayKey() ? adStat.n : 0, total: adStat ? adStat.t : 0 };
}
async function change(m) {
  const { adLocal } = await get('adLocal'), l = Object.assign({ off: false, allow: [] }, adLocal);
  if (typeof m.off === 'boolean') l.off = m.off;
  if (HOST.test(m.host || '')) { l.allow = l.allow.filter((h) => !(m.host === h || m.host.endsWith('.' + h))); if (m.site === false) l.allow.push(m.host); }
  await chrome.storage.local.set({ adLocal: l });
  await apply();
}
