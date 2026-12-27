// LaCa Coffee · gửi tin Telegram cho bộ phận hỗ trợ (dùng chung bởi function chat và telegram-webhook).
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (đã có từ bước 20). Lỗi Telegram không làm hỏng việc lưu tin của khách.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const CHAT_IDS = (Deno.env.get("TELEGRAM_CHAT_ID") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const SITE_URL = (Deno.env.get("SITE_URL") || "https://laca---coffee.web.app").replace(/\/+$/, "");

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const shortId = (id: string) => id.replace(/-/g, "").slice(0, 8);
export const vnTime = (d: string | Date = new Date()) =>
  new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
export const telegramReady = () => !!BOT_TOKEN && CHAT_IDS.length > 0;

export async function tgCall(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !(out as any).ok) throw new Error(`Telegram ${r.status}: ${(out as any).description ?? "lỗi không rõ"}`);
  return (out as any).result;
}

/** Gửi tin về hội thoại tới mọi chat hỗ trợ và ghi lại message_id để nhân viên bấm Reply là trả lời đúng khách. */
export async function notifySupport(db: SupabaseClient, conversationId: string, html: string) {
  if (!telegramReady()) return { sent: 0, error: "Chưa cấu hình TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID" };
  let sent = 0, error = "";
  for (const chat of CHAT_IDS) {
    try {
      const m = await tgCall("sendMessage", {
        chat_id: chat, text: html.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[{ text: "Mở tab Hỗ trợ khách", url: `${SITE_URL}/admin.html#admin-support` }]] },
      });
      await db.from("telegram_message_map").insert({ chat_id: m.chat.id, message_id: m.message_id, conversation_id: conversationId });
      sent++;
    } catch (e) {
      error = String((e as Error).message).slice(0, 200);
      console.error("[telegram]", error);
    }
  }
  return { sent, error };
}
