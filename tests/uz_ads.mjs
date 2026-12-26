// CI: o'zbek saytlarida filtrlardan keyin qolgan bannerlarni topadi (extension/ads-uz.txt uchun). Natija jurnalda: UZ {...}
import { chromium } from 'playwright'; import fs from 'fs'; import os from 'os'; import path from 'path';
const EXT = path.resolve('extension'), SITES = (process.env.SITES || 'kun.uz daryo.uz www.gazeta.uz/uz/ qalampir.uz uznews.uz sports.uz championat.asia zamon.uz podrobno.uz nuz.uz bugun.uz aniq.uz uzreport.news repost.uz www.spot.uz upl.uz asilmedia.org uzmovi.tv darakchi.uz anhor.uz stadion.uz uza.uz/uz avtoelon.uz hh.uz goldenpages.uz').split(' ');
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'r')), { channel: 'chromium', headless: true, viewport: { width: 1280, height: 1000 }, args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT] });
ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'); await new Promise((r) => setTimeout(r, 6000)); fs.mkdirSync('uz', { recursive: true });
const q = [...SITES];
await Promise.all(Array.from({ length: 6 }, async () => { for (let u; (u = q.shift());) {
  const p = await ctx.newPage(), n = u.replace(/^www\./, '').split('/')[0];
  try {
    await p.goto('https://' + u, { waitUntil: 'domcontentloaded', timeout: 20000 }); await p.waitForTimeout(3500);
    for (let y = 0; y < 5; y++) { await p.mouse.wheel(0, 1000); await p.waitForTimeout(350); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const me = location.hostname.replace(/^www\./, ''), base = me.split('.').slice(-2).join('.'), out = [];
      const d = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 5).map((c) => '.' + c).join('');
      const chain = (e) => { const a = []; for (let i = 0; e && e !== document.body && i < 7; i++, e = e.parentElement) a.push(d(e)); return a.join(' < '); };
      for (const e of document.querySelectorAll('img,iframe,video,[style*="background-image"],[class*=banner i],[class*=reklam i],[id*=banner i],[class*=advert i]')) {
        const b = e.getBoundingClientRect(); if (b.width < 150 || b.height < 45 || getComputedStyle(e).visibility === 'hidden') continue;
        const a = e.closest('a[href]'), h = a && a.href, src = e.currentSrc || e.src || ''; let ext = false; try { ext = !!h && /^http/.test(h) && !new URL(h).hostname.endsWith(base); } catch (x) {}
        const hint = /banner|reklam|adfox|\bads?\b|advert|promo|sponsor|partner|click|redirect|bnr/i.test((h || '') + ' ' + src + ' ' + chain(e));
        if (ext || hint || e.tagName === 'IFRAME') out.push([Math.round(b.width) + 'x' + Math.round(b.height) + '@' + Math.round(b.top), (h || '').slice(0, 90), src.slice(0, 110), chain(e).slice(0, 330)]);
      }
      // Bannerdan qolgan bo'sh joy
      for (const e of document.querySelectorAll('div,section,aside')) { const b = e.getBoundingClientRect(); if (b.width < 250 || b.height < 60 || b.height > 700 || b.top > 2500 || e.innerText.trim() || e.querySelector('img,video,canvas,svg,input,iframe') || getComputedStyle(e).backgroundImage !== 'none' || [...e.children].some((c) => c.getBoundingClientRect().height > b.height * .8)) continue; out.unshift(["BO'SH " + Math.round(b.width) + 'x' + Math.round(b.height) + '@' + Math.round(b.top), chain(e).slice(0, 330)]); }
      return out.slice(0, 14);
    });
    console.log('UZ ' + n + ' ' + r.length + '\n' + r.map((x) => '  ' + x.join(' | ')).join('\n')); await p.screenshot({ path: `uz/${n}.png`, timeout: 8000 });
  } catch (e) { console.log('UZ ' + n + ' ochilmadi ' + e.message.slice(0, 70).replace(/\n/g, ' ')); }
  await p.close().catch(() => {});
} }));
await ctx.close();
