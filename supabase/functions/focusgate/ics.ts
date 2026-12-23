// 📅 ICS (Google / Outlook / iCloud kalendari) → yaqin tadbirlar [{s, e, t}] (ms). Tashqi kutubxonasiz; tests/ics.test.mjs da tekshiriladi.
type Ev = { s: number; e: number; t: string };

// Havola faqat ma'lum kalendar serverlariga bo'lishi mumkin (funksiya ichki tarmoqqa so'rov yubormasin)
export function calUrl(raw: string): string | null {
  try {
    const u = new URL(String(raw).trim().replace(/^webcal:/i, "https:"));
    if (u.protocol !== "https:" || u.port || u.username) return null;
    const h = u.hostname.toLowerCase();
    const ok = h === "calendar.google.com" || h === "outlook.live.com" || h === "outlook.office365.com" || h === "outlook.office.com" || /^p\d+-caldav\.icloud\.com$/.test(h);
    return ok && u.href.length <= 1000 ? u.href : null;
  } catch { return null; }
}

const WIN_TZ: Record<string, string> = { "West Asia Standard Time": "Asia/Tashkent", "Central Asia Standard Time": "Asia/Almaty", "Russian Standard Time": "Europe/Moscow", "Turkey Standard Time": "Europe/Istanbul", "GMT Standard Time": "Europe/London", "W. Europe Standard Time": "Europe/Berlin", "Eastern Standard Time": "America/New_York", "Pacific Standard Time": "America/Los_Angeles", "Korea Standard Time": "Asia/Seoul", "Arabian Standard Time": "Asia/Dubai" };
const fmts: Record<string, Intl.DateTimeFormat> = {};
function tzOffset(tz: string, ms: number): number {
  const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(ms)) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
function okTz(tz: string | undefined): string | null {
  const z = tz ? WIN_TZ[tz] || tz : "";
  if (!z) return null;
  try { tzOffset(z, 0); return z; } catch { return null; }
}
// Mahalliy vaqt ("devor soati", UTC ko'rinishida) → haqiqiy ms
function toUtc(wall: number, tz: string): number { const a = wall - tzOffset(tz, wall); return wall - tzOffset(tz, a); }

type Prop = { v: string; p: Record<string, string> };
type When = { wall: number; tz: string; day: boolean };
function when(x: Prop | undefined, def: string): When | null {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(x?.v.trim() || "");
  if (!m) return null;
  return { wall: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)), tz: m[7] ? "UTC" : okTz(x!.p.TZID) || def, day: !m[4] };
}
function durMs(s: string): number {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s.trim());
  return m ? ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 86400 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000 : 0;
}
const DAY = 864e5, WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// Takrorlanish: boshlanish kunidan [a, b] oralig'igacha bo'lgan "devor soati" vaqtlari
function repeat(start: number, rule: string, tz: string, a: number, b: number): number[] {
  const r: Record<string, string> = {};
  for (const kv of rule.split(";")) { const [k, v] = kv.split("="); if (v) r[k.toUpperCase()] = v.toUpperCase(); }
  const every = Math.max(1, +r.INTERVAL || 1), count = +r.COUNT || 0, d0 = new Date(start), out: number[] = [];
  const u = r.UNTIL ? when({ v: r.UNTIL, p: {} }, tz) : null;
  const until = u ? (u.day ? u.wall + DAY - 1 : u.tz === "UTC" ? u.wall + tzOffset(tz, u.wall) : u.wall) : Infinity;
  const by = (r.BYDAY || "").split(",").filter(Boolean).map((x) => ({ n: parseInt(x) || 0, d: WD.indexOf(x.slice(-2)) }));
  const md = (r.BYMONTHDAY || "").split(",").filter(Boolean).map(Number), mo = (r.BYMONTH || "").split(",").filter(Boolean).map(Number);
  const week0 = start - ((d0.getUTCDay() + 6) % 7) * DAY;
  let n = 0;
  // COUNT bo'lmasa — oraliqdan oldingi kunlarni tekshirish shart emas
  const from = count ? start : start + Math.max(0, Math.floor((a - start) / DAY) - 1) * DAY;
  for (let t = from, i = 0; t <= b && t <= until && i < 8000; t += DAY, i++) {
    const d = new Date(t), days = Math.round((t - start) / DAY), months = (d.getUTCFullYear() - d0.getUTCFullYear()) * 12 + d.getUTCMonth() - d0.getUTCMonth();
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), date = d.getUTCDate();
    if (mo.length && !mo.includes(d.getUTCMonth() + 1)) continue;
    const nth = () => by.some((x) => x.d === d.getUTCDay() && (!x.n || (x.n > 0 ? Math.ceil(date / 7) === x.n : Math.ceil((last - date + 1) / 7) === -x.n)));
    const inMonth = () => md.length ? md.some((x) => (x > 0 ? x : last + 1 + x) === date) : by.length ? nth() : date === d0.getUTCDate();
    let hit = false;
    if (r.FREQ === "DAILY") hit = days % every === 0 && (!by.length || by.some((x) => x.d === d.getUTCDay()));
    else if (r.FREQ === "WEEKLY") hit = Math.floor((t - week0) / (7 * DAY)) % every === 0 && (by.length ? by.some((x) => x.d === d.getUTCDay()) : d.getUTCDay() === d0.getUTCDay());
    else if (r.FREQ === "MONTHLY") hit = months % every === 0 && inMonth();
    else if (r.FREQ === "YEARLY") hit = (d.getUTCFullYear() - d0.getUTCFullYear()) % every === 0 && (mo.length > 0 || d.getUTCMonth() === d0.getUTCMonth()) && inMonth();
    if (!hit) continue;
    if (count && ++n > count) break;
    if (t >= a) out.push(t);
  }
  return out;
}

export function parseIcs(text: string, now: number, userTz = "UTC", days = 14): Ev[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  let def = okTz(userTz) || "UTC", cur: Record<string, Prop[]> | null = null, depth = 0;
  const evs: Record<string, Prop[]>[] = [];
  for (const ln of lines) {
    const m = /^([A-Za-z0-9-]+)((?:;[^=:;]+=(?:"[^"]*"|[^;:]*))*):([\s\S]*)$/.exec(ln);
    if (!m) continue;
    const k = m[1].toUpperCase(), v = m[3];
    if (k === "X-WR-TIMEZONE" && !cur) def = okTz(v.trim()) || def;
    if (k === "BEGIN") { if (v.trim() === "VEVENT") { cur = {}; depth = 0; } else if (cur) depth++; continue; }
    if (k === "END") { if (cur && v.trim() === "VEVENT") { evs.push(cur); cur = null; } else if (cur) depth--; continue; }
    if (!cur || depth) continue; // eslatmalar (VALARM) ichidagi DURATION aralashmasin
    const p: Record<string, string> = {};
    for (const x of m[2].match(/;[^=:;]+=(?:"[^"]*"|[^;:]*)/g) || []) { const i = x.indexOf("="); p[x.slice(1, i).toUpperCase()] = x.slice(i + 1).replace(/^"|"$/g, ""); }
    (cur[k] = cur[k] || []).push({ v, p });
  }
  const lo = now - DAY, hi = now + days * DAY, out: Ev[] = [], moved = new Set<string>();
  const one = (e: Record<string, Prop[]>, k: string) => e[k]?.[0];
  for (const e of evs) { const r = when(one(e, "RECURRENCE-ID"), def); if (r) moved.add((one(e, "UID")?.v || "") + "|" + toUtc(r.wall, r.tz)); }
  for (const e of evs) {
    if (one(e, "STATUS")?.v.trim() === "CANCELLED" || one(e, "TRANSP")?.v.trim() === "TRANSPARENT") continue;
    const s = when(one(e, "DTSTART"), def), x = when(one(e, "DTEND"), def);
    if (!s || s.day) continue; // kun bo'yi davom etadigan tadbirlar (tug'ilgan kun, bayram) fokus emas
    const len = x ? toUtc(x.wall, x.tz) - toUtc(s.wall, s.tz) : durMs(one(e, "DURATION")?.v || "");
    if (len <= 0 || len > 12 * 3600e3) continue;
    const ex = new Set((e.EXDATE || []).flatMap((p) => p.v.split(",").map((v) => when({ v, p: p.p }, s.tz)).filter(Boolean).map((w) => toUtc(w!.wall, w!.tz))));
    const uid = one(e, "UID")?.v || "", rule = one(e, "RECURRENCE-ID") ? "" : one(e, "RRULE")?.v || "";
    const t = (one(e, "SUMMARY")?.v || "").replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim().slice(0, 80);
    for (const w of rule ? repeat(s.wall, rule.trim(), s.tz, lo - DAY, hi + DAY) : [s.wall]) {
      const at = toUtc(w, s.tz);
      if (at + len <= lo || at >= hi || ex.has(at) || (rule && moved.has(uid + "|" + at))) continue;
      out.push({ s: at, e: at + len, t });
    }
  }
  return out.sort((a, b) => a.s - b.s).slice(0, 300);
}

// Kalit so'zlar (vergul bilan): bo'sh — hammasi
export function pickEvents(evs: Ev[], filter: string): Ev[] {
  const ks = String(filter || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return ks.length ? evs.filter((e) => ks.some((k) => e.t.toLowerCase().includes(k))) : evs;
}
