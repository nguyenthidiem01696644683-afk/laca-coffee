// LaCa Coffee · Edge Function notify-telegram (bước 20, supabase/telegram-admin.sql)
// Database gọi function này qua pg_net mỗi khi hàng đợi telegram_outbox có tin mới, kèm header
// x-hook-secret = app_config.email_hook_secret (mã bí mật chỉ nằm trong database, function đọc bằng service role).
// Function lấy các tin chờ gửi, gửi tới từng chat id bằng API sendMessage của Telegram, rồi ghi SENT / FAILED.
// Tin lỗi được pg_cron gọi lại mỗi 5 phút, tối đa 3 lần.
//
// Secrets cần có (Supabase → Edge Functions → Secrets):
//   TELEGRAM_BOT_TOKEN  token BotFather cấp (khoá bí mật, không đưa vào code / Git / chat)
//   TELEGRAM_CHAT_ID    chat id nhận tin; nhiều người: "123,456"; nhóm Telegram: số âm "-100…"
// Deploy: npx supabase functions deploy notify-telegram --no-verify-jwt --project-ref olokivnwaldbubjzvzau
// (--no-verify-jwt vì database gọi vào không có JWT; function tự kiểm x-hook-secret)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const CHAT_IDS = (Deno.env.get("TELEGRAM_CHAT_ID") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const SITE_URL = (Deno.env.get("SITE_URL") || "https://laca---coffee.web.app").replace(/\/+$/, "");

type Job = { id: number; kind: string; order_id: string | null; title: string; body: string | null; attempts: number; created_at: string };

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function safeEqual(a: string, b: string) { // so sánh không lộ thời gian
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const vnTime = (d: string) => new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

// loại việc → [biểu tượng, nhóm việc, tab trang admin]
const KIND: Record<string, [string, string, string]> = {
  "admin:new_order": ["🧾", "Đơn mới", "orders"], "admin:cancel": ["❌", "Khách huỷ đơn", "orders"],
  "admin:return": ["⚠️", "Khách báo lỗi đơn", "returns"], "admin:refund": ["💸", "Hoàn tiền", "refunds"],
  "ship:accepted": ["🛵", "Tài xế nhận đơn", "orders"], "ship:picked": ["📦", "Đang giao", "orders"],
  "ship:done": ["✅", "Đã giao", "orders"], "ship:failed": ["❗", "Giao không thành công", "orders"],
  "ship:released": ["↩️", "Tài xế trả đơn", "orders"],
};

export function buildMessage(j: Job) {
  const [icon, group, tab] = KIND[j.kind] ?? ["🔔", "Thông báo", "orders"];
  const text = `${icon} <b>${esc(group)}</b> · ${esc(vnTime(j.created_at))}\n<b>${esc(j.title)}</b>${j.body ? `\n${esc(j.body)}` : ""}`;
  return { text, url: `${SITE_URL}/admin.html#admin-${tab}` };
}

async function send(chatId: string, j: Job) {
  const m = buildMessage(j);
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: m.text, parse_mode: "HTML", disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: "Mở trang quản trị", url: m.url }]] } }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !out.ok) throw new Error(`Telegram ${r.status}: ${out.description ?? "lỗi không rõ"}`);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  const { data: cfg } = await admin.from("app_config").select("value").eq("key", "email_hook_secret").maybeSingle();
  if (!cfg?.value || !safeEqual(req.headers.get("x-hook-secret") ?? "", cfg.value)) return json({ error: "Unauthorized" }, 401);
  if (!BOT_TOKEN || !CHAT_IDS.length) return json({ error: "Chưa có TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID trong Secrets" }, 500);

  const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: todo } = await admin.from("telegram_outbox").select("id, kind, order_id, title, body, attempts, created_at, status, claimed_at")
    .or(`status.eq.PENDING,and(status.eq.FAILED,attempts.lt.3),and(status.eq.SENDING,claimed_at.lt.${stale})`).order("id").limit(20);
  const out = { sent: 0, failed: 0 };
  for (const j of (todo ?? []) as (Job & { status: string })[]) {
    // nhận việc: chỉ 1 lần chạy được đổi dòng sang SENDING → 2 lần gọi cùng lúc không gửi trùng
    const { data: claimed } = await admin.from("telegram_outbox").update({ status: "SENDING", claimed_at: new Date().toISOString() })
      .eq("id", j.id).eq("status", j.status).select("id").maybeSingle();
    if (!claimed) continue;
    try {
      for (const chat of CHAT_IDS) await send(chat, j);
      await admin.from("telegram_outbox").update({ status: "SENT", sent_at: new Date().toISOString(), last_error: null }).eq("id", j.id);
      out.sent++;
    } catch (e) {
      await admin.from("telegram_outbox").update({ status: "FAILED", attempts: j.attempts + 1, last_error: String((e as Error).message).slice(0, 300) }).eq("id", j.id);
      out.failed++;
    }
  }
  return json(out);
});
