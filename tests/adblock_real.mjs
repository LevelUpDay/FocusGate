// CI: haqiqiy saytlarda kengaytmasiz va kengaytma bilan solishtiradi (reklama so'rovlari, sahifa butunligi, YouTube reklama ma'lumoti).
import { chromium } from 'playwright'; import fs from 'fs'; import os from 'os'; import path from 'path';
const EXT = path.resolve('extension'), AD = /doubleclick\.net|googlesyndication|adservice|an\.yandex\.ru|yandex\.ru\/ads|mgid\.com|adfox|criteo|taboola|outbrain|adnxs|amazon-adsystem|pubmatic|rubiconproject/;
const SITES = ['https://kun.uz/', 'https://daryo.uz/', 'https://www.gazeta.uz/uz/', 'https://lenta.ru/', 'https://www.speedtest.net/', 'https://www.w3schools.com/html/', 'https://www.theguardian.com/international', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'];
fs.mkdirSync('real', { recursive: true });
async function run(on) {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'r')), { channel: 'chromium', headless: true, viewport: { width: 1200, height: 1000 }, args: on ? ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] : [] });
  if (on) { ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'); await new Promise((r) => setTimeout(r, 6000)); }
  const out = await Promise.all(SITES.map(async (u, i) => {
    const p = await ctx.newPage(), er = []; let ads = 0;
    p.on('response', (r) => { if (AD.test(r.url()) && r.status() < 400 && !r.fromServiceWorker()) ads++; }); p.on('pageerror', (e) => er.push(e.message.slice(0, 90)));
    try { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) { return { u, err: e.message.slice(0, 80) }; }
    await p.waitForTimeout(9000);
    const d = await p.evaluate(() => { const r = window.ytInitialPlayerResponse, v = document.querySelector('video'); return { text: document.body.innerText.length, title: document.title.slice(0, 40), yt: r ? { ad: !!(r.adPlacements || r.adSlots || r.playerAds), st: r.playabilityStatus?.status, showing: !!document.querySelector('.ad-showing'), t: v?.currentTime } : undefined }; }).catch((e) => ({ err: e.message }));
    await p.screenshot({ path: `real/${i}_${on ? 'b' : 'a'}.png`, timeout: 10000 }).catch(() => {});
    return { u, ads, er: er.length, e0: er[0], ...d };
  }));
  await ctx.close(); return out;
}
const [a, b] = await Promise.all([run(false), run(true)]); let bad = 0;
a.forEach((x, i) => { const y = b[i]; console.log(`${x.u}\n   oldin  ${JSON.stringify(x)}\n   keyin  ${JSON.stringify(y)}`); if (x.err || y.err) return; if (y.ads > 0 || y.text < x.text * .4 || y.yt?.ad) { bad++; console.log('   DIQQAT'); } });
console.log('diqqat:', bad); // tashqi saytlar o'zgaruvchan: natija ko'rish uchun, ish yiqitilmaydi
