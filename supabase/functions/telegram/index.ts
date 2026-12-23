// ✈️ telegram — Timelatch boti: kirish (Login Widget), akkauntni ulash (/start <kod>), /stop, /help.
// Sir: Edge Functions → Secrets → TELEGRAM_BOT_TOKEN. Qo'yilgach hammasi o'zi ishlaydi: sayt bot nomini {action:'info'} dan oladi,
// webhook ham shu paytda o'rnatiladi. Token bo'lmasa saytda Telegram tugmalari ko'rinmaydi.
// JWT tekshiruvi o'chirilgan: kirish — HMAC imzo, webhook — maxfiy sarlavha bilan himoyalangan.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const BOT = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const APP_URL = "https://levelupday.github.io/FocusGate/";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const enc = (s: string) => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc(s)));
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
async function tg(method: string, body: unknown = {}) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return r ? await r.json().catch(() => null) : null;
}
const T: Record<string, Record<string, string>> = {
  uz: { linked: "✅ Timelatch akkauntingiz ulandi. Bloklash va limit xabarlari shu yerga keladi.", expired: "Kod eskirgan. Timelatch saytida akkaunt menyusi → Telegram ni qayta bosing.", busy: "Bu Telegram boshqa Timelatch akkauntiga ulangan.", hello: "Bu Timelatch boti: bloklash, limit va haftalik hisobot xabarlarini yuboradi. Ulash uchun saytda akkaunt menyusi → Telegram ni bosing.", on: "🔔 Xabarlar yoqilgan. O'chirish: /stop", off: "🔕 Xabarlar o'chirildi. Qayta yoqish: /start", btn: "Timelatch'ni ochish" },
  en: { linked: "✅ Your Timelatch account is connected. Block and limit alerts will arrive here.", expired: "This code has expired. On the Timelatch site, open the account menu → Telegram again.", busy: "This Telegram is connected to another Timelatch account.", hello: "This is the Timelatch bot: it sends block, limit and weekly report messages. To connect, open the account menu → Telegram on the site.", on: "🔔 Messages are on. Turn off: /stop", off: "🔕 Messages are off. Turn on again: /start", btn: "Open Timelatch" },
  ru: { linked: "✅ Аккаунт Timelatch подключён. Сообщения о блокировках и лимитах будут приходить сюда.", expired: "Код устарел. На сайте Timelatch снова откройте меню аккаунта → Telegram.", busy: "Этот Telegram подключён к другому аккаунту Timelatch.", hello: "Это бот Timelatch: присылает сообщения о блокировках, лимитах и недельный отчёт. Чтобы подключить, откройте на сайте меню аккаунта → Telegram.", on: "🔔 Сообщения включены. Выключить: /stop", off: "🔕 Сообщения выключены. Включить снова: /start", btn: "Открыть Timelatch" },
};
const langOf = (c: unknown) => { const l = String(c || "").slice(0, 2); return T[l] ? l : "uz"; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body: Record<string, any>;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  if (!BOT) return json({ ok: false, error: "not_configured" });
  const sb = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { autoRefreshToken: false, persistSession: false } });
  const hookSecret = await sha("fg-hook:" + BOT);

  // ---------- Telegram'dan kelgan xabar ----------
  const got = req.headers.get("x-telegram-bot-api-secret-token");
  if (got) {
    if (!safeEq(got, hookSecret)) return json({ error: "forbidden" }, 403);
    const m = body.message;
    if (!m?.chat?.id || m.chat.type !== "private") return json({ ok: true });
    const chat = m.chat.id, lang = langOf(m.from?.language_code), t = T[lang], text = String(m.text || "").trim();
    const say = (s: string) => tg("sendMessage", { chat_id: chat, text: s, reply_markup: { inline_keyboard: [[{ text: t.btn, url: APP_URL }]] } });
    const code = /^\/start ([0-9a-f]{32})$/.exec(text)?.[1];
    if (code) {
      const { data: c } = await sb.from("telegram_link_codes").delete().eq("code", code).gte("created_at", new Date(Date.now() - 30 * 60000).toISOString()).select("user_id").maybeSingle();
      if (!c) { await say(t.expired); return json({ ok: true }); }
      const { data: old } = await sb.from("telegram_links").select("user_id").eq("chat_id", chat).maybeSingle();
      if (old && old.user_id !== c.user_id) { await say(t.busy); return json({ ok: true }); }
      await sb.from("telegram_links").upsert({ user_id: c.user_id, chat_id: chat, username: m.from?.username || null, enabled: true, lang, updated_at: new Date().toISOString() });
      await say(t.linked);
    } else if (/^\/(start|stop)\b/.test(text)) {
      const on = text.startsWith("/start");
      const { data: l } = await sb.from("telegram_links").update({ enabled: on, lang }).eq("chat_id", chat).select("user_id").maybeSingle();
      await say(!l ? t.hello : on ? t.on : t.off);
    } else await say(t.hello);
    return json({ ok: true });
  }

  // ---------- Bot haqida (sayt ochilganda) + webhook ----------
  if (body.action === "info") {
    const { data: s } = await sb.from("telegram_state").select("v").eq("k", "bot").maybeSingle();
    const c = s?.v ? JSON.parse(s.v) : null;
    if (c && c.h === hookSecret.slice(0, 16)) return json({ ok: true, id: c.id, username: c.username });
    const me = await tg("getMe");
    if (!me?.ok) return json({ ok: false, error: "bad_token" });
    const w = await tg("setWebhook", { url: SB_URL + "/functions/v1/telegram", secret_token: hookSecret, allowed_updates: ["message"] });
    if (w?.ok) await sb.from("telegram_state").upsert({ k: "bot", v: JSON.stringify({ h: hookSecret.slice(0, 16), id: String(me.result.id), username: me.result.username }), updated_at: new Date().toISOString() });
    return json({ ok: true, id: String(me.result.id), username: me.result.username });
  }

  // ---------- Telegram orqali kirish ----------
  if (body.action === "login") {
    const u = body.user || {}, keys = ["auth_date", "first_name", "id", "last_name", "photo_url", "username"];
    const id = Number(u.id), at = Number(u.auth_date);
    if (!Number.isSafeInteger(id) || id <= 0 || !at || !/^[0-9a-f]{64}$/.test(String(u.hash || ""))) return json({ error: "bad_data" }, 400);
    if (Math.abs(Date.now() / 1000 - at) > 3600) return json({ error: "expired" }, 401);
    const check = keys.filter((k) => u[k] !== undefined && u[k] !== null && u[k] !== "").map((k) => `${k}=${u[k]}`).join("\n");
    const key = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc(BOT)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    if (!safeEq(hex(await crypto.subtle.sign("HMAC", key, enc(check))), String(u.hash))) return json({ error: "bad_signature" }, 401);
    const { data: link } = await sb.from("telegram_links").select("user_id").eq("chat_id", id).maybeSingle();
    let email = link ? (await sb.auth.admin.getUserById(link.user_id)).data?.user?.email : null;
    if (!email) {
      // Manzil tasodifiy: begona odam uni oldindan band qilib qo'ya olmaydi. Akkaunt telegram_links orqali topiladi
      const name = String(u.username || [u.first_name, u.last_name].filter(Boolean).join(" ") || "tg" + id);
      const made = await sb.auth.admin.createUser({ email: `tg${id}.${crypto.randomUUID().slice(0, 13)}@telegram.invalid`, email_confirm: true, user_metadata: { name, avatar_url: u.photo_url || null } });
      if (made.error || !made.data.user) return json({ error: "create_failed" }, 500);
      email = made.data.user.email!;
      const ins = await sb.from("telegram_links").insert({ user_id: made.data.user.id, chat_id: id, username: u.username || null, lang: langOf(body.lang) });
      if (ins.error) { await sb.auth.admin.deleteUser(made.data.user.id); return json({ error: "link_failed" }, 500); }
    }
    const g = await sb.auth.admin.generateLink({ type: "magiclink", email });
    const h = g.data?.properties?.hashed_token;
    return h ? json({ token_hash: h }) : json({ error: "link_failed" }, 500);
  }
  return json({ error: "unknown_action" }, 400);
});
