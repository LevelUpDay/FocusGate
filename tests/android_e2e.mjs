// CI: haqiqiy Android'da (emulyator) kirish, ulanish, vaqt hisobi, ilova va sayt bloki. Soxta server: tests/desk_mock.py
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const PKG = 'app.timelatch.dev', SRV = 'http://127.0.0.1:8123';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const sh = (c) => adb('shell', c).trim();
const zz = (s) => new Promise((r) => setTimeout(r, s * 1000));
let bad = 0;
const check = (ok, t, more = '') => { console.log((ok ? 'OK   ' : 'XATO ') + t + (ok ? '' : '  ' + more)); if (!ok) bad++; };
const until = async (f, s) => { for (let i = 0; i < s * 2; i++) { try { const v = await f(); if (v) return v; } catch (e) {} await zz(.5); } return null; };
const shot = (n) => { try { writeFileSync(`and_${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 })); } catch (e) {} };
const log = async () => (await fetch(SRV + '/_log')).json();
const cfg = (c) => fetch(SRV + '/_cfg', { method: 'POST', body: JSON.stringify(c) });
const syncs = async () => (await log()).log.filter((x) => x[2] && x[2].action === 'sync').map((x) => x[2]);
const top = () => (/topResumedActivity=.*? (\S+)\/(\S+?)[ }]/.exec(sh('dumpsys activity activities')) || []).slice(1).join('/');
const has = (p) => sh('pm list packages').split('\n').map((x) => x.trim().slice(8)).find((x) => p.includes(x));
const open = (p) => sh(`monkey -p ${p} -c android.intent.category.LAUNCHER 1`);

// Ilova ichidagi sahifa bilan gaplashish (faqat debug yig'ma ruxsat beradi)
async function page(js) {
  const pid = sh('pidof ' + PKG); adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid);
  const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, e) => { ws.onopen = r; ws.onerror = e; });
  const p = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: js, awaitPromise: true, returnByValue: true } }));
  const m = await p; ws.close(); if (m.result.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m.result.result.value;
}
const syncNow = async () => { const n = (await syncs()).length; await page(`TLNative.post('{"t":"sync"}')`); return until(async () => (await syncs()).length > n, 15); };

adb('install', '-r', 'android/app/build/outputs/apk/site/debug/app-site-debug.apk');
sh('settings put global hidden_api_policy 1; input keyevent 82; svc power stayon true'); adb('logcat', '-c');
open(PKG); await zz(8); shot('1_kirish'); // emulyatorda internet kech ulansa, ilova o'zi qayta ochadi
check(await until(() => page('!!window.FGDeskUI && FGDeskUI.phone'), 90), 'sahifa ilova ichida ochildi');
await page(`FGApp.openAuth('login'); (async () => { await new Promise(r => setTimeout(r, 500)); const f = document.querySelector('[name=email]').form; f.email.value = 'a@b.uz'; f.pass.value = '123456'; f.requestSubmit(); })()`);
check(await until(async () => (await log()).dev.length, 25), "kirganda telefon o'zi ulandi");
const dev = (await log()).dev[0] || {}; check(dev.kind === 'phone' && /^Android · /.test(dev.name), 'qurilma nomi: ' + dev.name);
await zz(4); shot('2_ruxsatlar');
check(await until(async () => (await page('document.querySelectorAll("[data-desk-perm]").length')) >= 3, 15), 'ruxsatlar kartasi');
await page('document.querySelector("[data-skip]")?.click()'); await zz(1);

sh(`appops set ${PKG} GET_USAGE_STATS allow; appops set ${PKG} SYSTEM_ALERT_WINDOW allow; pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
sh(`settings put secure enabled_accessibility_services ${PKG}/app.timelatch.SiteService; settings put secure accessibility_enabled 1`);
sh('input keyevent 3'); await zz(1); open(PKG); await zz(4); shot('3_tayyor');
const svc = sh(`dumpsys activity services ${PKG}`); check(/\.Watch/.test(svc) && /isForeground=true/.test(svc), 'fon xizmati ishlayapti');
check(await syncNow(), 'sinxronlash');
const s1 = (await syncs()).at(-1) || {}; check((s1.apps || (await syncs()).flatMap((x) => x.apps || [])).length > 3, "ilovalar ro'yxati yuborildi"); check(/^android-/.test(s1.version), 'versiya ' + s1.version);

const clock = has(['com.google.android.deskclock', 'com.android.deskclock']), con = has(['com.google.android.contacts', 'com.android.contacts']);
const sec = async (app) => { const r = (await syncs()).flatMap((x) => x.usage || []).filter((x) => x.app === app); return r.length ? r.at(-1).seconds : 0; };
open(clock); await zz(15); sh('input keyevent 26'); await zz(20); sh('input keyevent 26'); await zz(1); sh('wm dismiss-keyguard; input keyevent 82'); await zz(1);
open(PKG); await zz(3); await syncNow(); let t1 = await sec(clock);
if (t1 < 8) { console.log('--   birinchi javob ' + t1 + ' s, qayta'); await zz(3); await syncNow(); t1 = await sec(clock); if (t1 < 8) console.log(sh(`dumpsys usagestats | grep -a '${clock}' | tail -15; true`)); }
check(t1 >= 8 && t1 <= 24, `vaqt hisobi: 15 s ochiq + 20 s ekran o'chiq = ${t1} s`, 'kutilgan 8–24');

await cfg({ rules: [{ id: 'r1', app: con, label: 'Contacts', kind: 'always', on: true }, { id: 'r2', app: 'site:example.com', label: 'example.com', kind: 'always', on: true }, { id: 'r3', app: clock, label: 'Clock', kind: 'daily', minutes: 1, on: true }] });
await syncNow(); open(con); check(await until(() => /BlockActivity/.test(top()), 10), 'bloklangan ilova yopildi', top()); await zz(1); shot('4_blok');
open(clock); await zz(3); check(!/BlockActivity/.test(top()), 'limiti tugamagan ilova ochiq', top());
check(await until(() => /BlockActivity/.test(top()), 75), 'kunlik limit tugaganda yopildi (1 daqiqa)', top()); await zz(1); shot('5_limit');
sh('input keyevent 3');

if (has(['com.android.chrome'])) {
  try { sh('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS'); } catch (e) {} // aks holda Chrome o'z oynasini chiqaradi
  sh(`echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome`);
  sh('am start -a android.intent.action.VIEW -d https://example.org com.android.chrome'); await zz(12); shot('6_chrome');
  sh('am start -a android.intent.action.VIEW -d https://example.com com.android.chrome');
  const ui = () => { sh('uiautomator dump /sdcard/u.xml'); return sh('cat /sdcard/u.xml'); };
  check(await until(() => /stop\.html|example\.com (yopiq|is closed)/.test(ui()), 25), 'Chrome: bloklangan sayt yopildi'); shot('7_sayt');
  open(PKG); await zz(3); await syncNow(); const b = await sec('site:example.org'); check(b >= 5, `Chrome: sayt vaqti hisoblandi (${b} s)`);
} else console.log("--   Chrome yo'q, sayt sinovi o'tkazib yuborildi");

// Reklama bloki: faqat reklama domeni to'siladi, qolgan internet ishlaydi
const ip = (h) => (/^PING \S+ \(([\d.]+)\)/m.exec(sh(`ping -c 1 -W 1 ${h} 2>&1; true`)) || [])[1] || '';
const shut = (h) => ['0.0.0.0', '127.0.0.1'].includes(ip(h)); // Android 0.0.0.0 ni 127.0.0.1 deb ko'rsatadi
const vpn = () => /10\.111\.222\.1/.test(sh('ip addr; true'));
sh(`appops set ${PKG} ACTIVATE_VPN allow`); const before = ip('an.yandex.ru');
await cfg({ ads: { phone: true, allow: ['mgid.com'] } }); open(PKG); await zz(2); await syncNow();
check(await until(() => vpn() && shut('unityads.unity3d.com'), 40), 'reklama bloki yoqildi', `vpn=${vpn()} ip=${ip('unityads.unity3d.com')}`);
check(shut('an.yandex.ru'), `an.yandex.ru: ${before || '-'} → ${ip('an.yandex.ru')}`);
const real = ip('example.org'), ok2 = ip('www.mgid.com'); check(real && !shut('example.org'), 'oddiy sayt ochiladi: ' + real); check(!shut('www.mgid.com'), 'istisnodagi sayt ochiq: ' + ok2);
if (has(['com.android.chrome'])) { sh('am start -a android.intent.action.VIEW -d https://example.org/?2 com.android.chrome'); await zz(5); shot('9_vpn'); }
open(PKG); await zz(7); await syncNow(); await zz(6); await syncNow(); const as = (await syncs()).at(-1).ads || {}; check(as.s === 'on' && as.n >= 2, 'hisob serverga ketdi: ' + JSON.stringify(as));
await cfg({ ads: { phone: false } }); await syncNow(); check(await until(() => !vpn() && !shut('an.yandex.ru'), 25), "o'chirilganda VPN ham o'chdi");

const ev = (await syncs()).flatMap((x) => x.events || []); check(ev.some((e) => e.app === con), 'bloklash tarixi serverga ketdi', JSON.stringify(ev).slice(0, 300));
sh('am force-stop ' + PKG); open(PKG); await zz(6); check(await until(() => page('!!document.querySelector(".fg-nav")'), 20), 'qayta ochilganda kirgan holda');
shot('8_bugun');
const fatal = adb('logcat', '-d').split('\n').filter((l, i, a) => /FATAL EXCEPTION/.test(l) && a.slice(i, i + 4).some((x) => x.includes(PKG))); check(!fatal.length, 'yiqilish yo\'q');
if (bad) console.log(adb('logcat', '-d').split('\n').filter((l) => /timelatch|AndroidRuntime/i.test(l)).slice(-60).join('\n'));
process.exit(bad ? 1 : 0);
