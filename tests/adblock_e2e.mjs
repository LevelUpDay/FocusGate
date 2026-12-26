// Reklama bloki haqiqiy Chromium'da: mahalliy soxta saytlar bilan. node tests/adblock_e2e.mjs [kengaytma papkasi]
import { createRequire } from 'module'; import http from 'http'; import os from 'os'; import fs from 'fs'; import path from 'path'; import https from 'https'; import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const EXT = path.resolve(process.argv[2] || 'extension'), hits = [];
let bad = 0; const check = (ok, t, x) => { console.log((ok ? 'OK   ' : 'XATO ') + t + (x === undefined ? '' : '  ' + x)); if (!ok) bad++; };
const PAGE = `<!doctype html><title>t</title><h1 id=main>Yangilik</h1><div class="ad-slot" id=g style="height:90px">AD</div>
<div id="yandex_rtb_1" style="height:90px">AD</div><p class="matn">matn</p><script src="http://an.yandex.ru/system/context.js"></script><script src="http://mgid.com/a.js"></script>
<script src="http://yangi-reklama.example/a.js"></script><script src="http://cdn.oddiy.example/lib.js"></script>
<script src="http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>
<script>setTimeout(()=>{const d=document.createElement('div');d.className='sponsored-ad';d.id='kech';d.textContent='AD';d.style.height='50px';document.body.append(d)},900)</script>`;
const YT = `<!doctype html><title>yt</title><script>var ytInitialPlayerResponse={adPlacements:[{a:1}],adSlots:[1],playerAds:[1],videoDetails:{title:'v'}};</script>
<script>fetch('/youtubei/v1/player?key=1').then(r=>r.json()).then(j=>{window.pl=j})</script><ytd-rich-item-renderer id=ad><div id=content><ytd-ad-slot-renderer>AD</ytd-ad-slot-renderer></div></ytd-rich-item-renderer><p id=v>video</p>`;
const onReq = (q, r) => {
  const h = q.headers.host.split(':')[0]; hits.push(h + q.url);
  const js = /\.js/.test(q.url), api = /youtubei/.test(q.url);
  r.writeHead(200, { 'content-type': js ? 'text/javascript' : api ? 'application/json' : 'text/html; charset=utf-8', 'access-control-allow-origin': '*' });
  r.end(api ? JSON.stringify({ adPlacements: [1], playerAds: [1], adSlots: [1], streamingData: { ok: 1 } }) : js ? `window['${h}']=1` : /youtube/.test(h) ? YT : PAGE);
};
const srv = http.createServer(onReq).listen(0);
// youtube.com faqat https bilan ochiladi: vaqtinchalik sertifikat
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tls')); execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=x', '-keyout', T + '/k', '-out', T + '/c'], { stdio: 'ignore' });
const tls = https.createServer({ key: fs.readFileSync(T + '/k'), cert: fs.readFileSync(T + '/c') }, onReq).listen(0);
await new Promise((r) => setTimeout(r, 200));
const port = srv.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'ad')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--ignore-certificate-errors', `--host-resolver-rules=MAP www.youtube.com 127.0.0.1:${tls.address().port}, MAP * 127.0.0.1:${port}`, '--no-proxy-server', '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable'] });
let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const errs = []; sw.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const until = async (f, s = 15) => { for (let i = 0; i < s * 4; i++) { if (await f().catch(() => 0)) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
check(await until(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length === 2)), 'sahifa skriptlari ro\'yxatda');
check((await sw.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).join() === 'net', 'asosiy filtr yoqilgan');
// Haftalik ro'yxat (haqiqiy sayt o'rniga — yangi domen)
await sw.evaluate(() => chrome.declarativeNetRequest.updateDynamicRules({ addRules: [{ id: 9003, priority: 1, action: { type: 'block' }, condition: { requestDomains: ['yangi-reklama.example'], excludedResourceTypes: ['main_frame'] } }], removeRuleIds: [9003] }));
const open = async (h) => { const p = await ctx.newPage(); hits.length = 0; await p.goto((/youtube/.test(h) ? 'https://' : 'http://') + h + '/', { waitUntil: 'load' }); await p.waitForTimeout(2200); return p; };
const vis = (p, s) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, s);
let p = await open('yangiliklar.example');
const hit = (h) => hits.some((x) => x.startsWith(h));
check(!hit('an.yandex.ru') && !hit('mgid.com'), 'reklama tarmoqlariga so\'rov ketmadi');
check(!hit('yangi-reklama.example'), 'haftalik ro\'yxatdagi domen to\'sildi');
check(!hit('pagead2.googlesyndication.com'), 'Google reklamasi to\'sildi');
check(hit('cdn.oddiy.example') && await p.evaluate(() => window['cdn.oddiy.example'] === 1), 'oddiy skript ishladi');
check(!await vis(p, '#g') && !await vis(p, '#yandex_rtb_1'), 'reklama joylari yashirildi');
check(!await vis(p, '#kech'), 'keyin qo\'shilgan reklama ham yashirildi');
check(await vis(p, '#main') && await vis(p, '.matn'), 'matn joyida');
await sw.evaluate(() => 1);
p = await open('www.youtube.com');
const y = await p.evaluate(() => ({ a: window.ytInitialPlayerResponse && ytInitialPlayerResponse.adPlacements, t: ytInitialPlayerResponse.videoDetails.title, pl: window.pl }));
check(y.a === undefined && y.t === 'v', 'YouTube: birinchi sahifada reklama ma\'lumoti yo\'q');
check(y.pl && !y.pl.adPlacements && !y.pl.playerAds && y.pl.streamingData.ok === 1, 'YouTube: keyingi videolarda ham', JSON.stringify(y.pl));
check(!await vis(p, '#ad') && await vis(p, '#v'), 'YouTube: lentadagi reklama yashirildi');
// Shu saytda o'chirish
const id = new URL(sw.url()).host, pop = await ctx.newPage(); await pop.setViewportSize({ width: 320, height: 420 }); await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.waitForTimeout(700); if (process.env.SHOT) await pop.screenshot({ path: process.env.SHOT });
const send = (m) => pop.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
check((await send({ type: 'ad:info', url: 'http://yangiliklar.example/' })).site === true, 'popup holatni ko\'rsatadi');
await send({ type: 'ad:set', host: 'yangiliklar.example', site: false });
p = await open('yangiliklar.example');
check(hit('mgid.com') && hit('an.yandex.ru') && await vis(p, '#g'), 'istisno saytda hech narsa to\'silmaydi');
p = await open('boshqa.example');
check(!hit('mgid.com') && !await vis(p, '#g'), 'boshqa saytda blok ishlayapti');
await send({ type: 'ad:set', off: true });
p = await open('boshqa.example');
check(hit('mgid.com') && await vis(p, '#g'), 'umuman o\'chirildi');
await send({ type: 'ad:set', off: false });
p = await open('boshqa.example'); check(!hit('mgid.com'), 'qayta yoqildi');
const st = await sw.evaluate(async () => { await chrome.storage.local.set({ cfg: { ads: { track: true, annoy: true } } }); return 1; });
await send({ type: 'ad:set' });
check((await sw.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).sort().join() === 'annoy,net,track', 'uchala filtr sig\'adi');
const cnt = await sw.evaluate(async () => (await chrome.declarativeNetRequest.getMatchedRules({})).rulesMatchedInfo.length); check(cnt > 5, 'hisob', cnt);
check(!errs.length, 'xatosiz', errs.join(' | ').slice(0, 400));
await ctx.close(); srv.close(); tls.close(); process.exit(bad ? 1 : 0);
