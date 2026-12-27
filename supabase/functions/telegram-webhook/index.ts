// LaCa Coffee · Edge Function telegram-webhook (bước 21, supabase/chat-support.sql)
// Telegram gọi function này mỗi khi có tin nhắn gửi tới bot. Nhân viên trả lời khách bằng cách:
//   • Bấm Reply vào tin bot báo (🙋 / 💬 #mã) rồi gõ nội dung, hoặc
//   • Gõ lệnh:  /tl <mã> nội dung   ·   /xong <mã> (hoàn tất, bật lại AI)   ·   /dong <mã> (đóng hẳn)   ·   /ai <mã> (trả cho AI)
// Tin được lưu vào bảng messages (sender_type = admin, source = telegram) → Realtime đẩy về chatbox khách và trang admin.
//
// Bảo mật:
//   • Header X-Telegram-Bot-Api-Secret-Token phải đúng TELEGRAM_WEBHOOK_SECRET (đặt khi gọi setWebhook) → người ngoài không gọi giả được.
//   • Chỉ Telegram user ID trong TELEGRAM_ADMIN_IDS mới được trả lời / điều khiển hội thoại.
//   • update_id đã xử lý được ghi vào telegram_processed_updates → Telegram gửi lại cũng không lưu trùng.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_ADMIN_IDS ("123456789" hoặc "111,222")
// Deploy: npx supabase functions deploy telegram-webhook --no-verify-jwt --project-ref olokivnwaldbubjzvzau
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { esc, shortId, tgCall } from "../_shared/telegram.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const ADMIN_IDS = (Deno.env.get("TELEGRAM_ADMIN_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const ok = (b: Record<string, unknown> = {}) => new Response(JSON.stringify({ ok: true, ...b }), { headers: { "Content-Type": "application/json" } });
function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const HELP = "🤖 <b>LaCa Support bot</b>\n" +
  "• Bấm <b>Reply</b> vào tin báo khách (🙋 / 💬) rồi gõ nội dung để trả lời.\n" +
  "• <code>/tl mã nội dung</code> – trả lời theo mã hội thoại\n" +
  "• <code>/xong mã</code> – hoàn tất hỗ trợ, bật lại AI\n" +
  "• <code>/dong mã</code> – đóng hẳn hội thoại\n" +
  "• <code>/ai mã</code> – trả hội thoại cho trợ lý AI\n" +
  "Mã là 8 ký tự sau dấu # trong tin báo. Khi Reply, có thể gõ /xong, /dong, /ai mà không cần mã.";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!SECRET || !safeEqual(req.headers.get("x-telegram-bot-api-secret-token") ?? "", SECRET)) return new Response("Unauthorized", { status: 401 });
  let upd: any;
  try { upd = await req.json(); } catch { return ok(); }
  if (!Number.isSafeInteger(upd?.update_id)) return ok();
  const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  // chống xử lý trùng: Telegram gửi lại update khi không nhận được 200
  const { error: dup } = await db.from("telegram_processed_updates").insert({ update_id: upd.update_id });
  if (dup) {
    if (dup.code === "23505") return ok({ duplicate: true });
    console.error("[tg] ghi update_id lỗi", dup.message);
    return new Response("Retry", { status: 500 }); // để Telegram gửi lại
  }

  const msg = upd.message;
  const text: string = typeof msg?.text === "string" ? msg.text.trim() : "";
  if (!msg || !text) return ok();
  const chatId = msg.chat?.id, fromId = String(msg.from?.id ?? "");
  const say = (t: string) => tgCall("sendMessage", { chat_id: chatId, text: t, parse_mode: "HTML", reply_to_message_id: msg.message_id, allow_sending_without_reply: true })
    .catch((e) => console.error("[tg] trả lời lỗi", (e as Error).message));

  // /start, /help: ai cũng xem được Telegram user ID của chính mình (để quản lý thêm vào TELEGRAM_ADMIN_IDS)
  if (/^\/(start|help)(@\w+)?$/i.test(text)) {
    await say((ADMIN_IDS.includes(fromId) ? HELP : "LaCa Support bot.") + `\n\nTelegram user ID của bạn: <code>${esc(fromId)}</code>`);
    return ok();
  }
  if (!ADMIN_IDS.includes(fromId)) {
    if (msg.chat?.type === "private") await say("Xin lỗi, tài khoản Telegram này chưa được cấp quyền hỗ trợ khách LaCa.");
    console.warn("[tg] từ chối user", fromId);
    return ok({ denied: true });
  }
  const label = `${(msg.from?.first_name || msg.from?.username || "Nhân viên").slice(0, 40)} (Telegram)`;

  // xác định hội thoại: Reply vào tin bot → tra bảng map; hoặc mã trong lệnh
  const m = text.match(/^\/(tl|xong|dong|ai|start|help)(?:@\w+)?(?:\s+([0-9a-fA-F]{8}))?(?:\s+([\s\S]+))?$/i);
  const cmd = m?.[1]?.toLowerCase();

  let convId: string | null = null;
  if (m?.[2]) {
    const { data } = await db.rpc("chat_find_by_code", { p_code: m[2] });
    convId = data ?? null;
    if (!convId) { await say(`❌ Không tìm thấy hội thoại <code>#${esc(m[2])}</code> (hoặc mã bị trùng). Hãy bấm Reply vào tin báo của khách.`); return ok(); }
  } else if (msg.reply_to_message?.message_id) {
    const { data } = await db.from("telegram_message_map").select("conversation_id")
      .eq("chat_id", chatId).eq("message_id", msg.reply_to_message.message_id).maybeSingle();
    convId = data?.conversation_id ?? null;
  }
  if (!convId) { await say("Mình chưa biết bạn muốn trả lời khách nào.\n\n" + HELP); return ok(); }
  const code = shortId(convId);

  try {
    if (cmd === "xong" || cmd === "dong" || cmd === "ai") {
      await db.rpc("chat_close_external", { p_conv: convId, p_status: cmd === "ai" ? "ai" : cmd === "dong" ? "closed" : "resolved", p_enable_ai: cmd !== "dong", p_label: label })
        .then(({ error }) => { if (error) throw error; });
      await say(cmd === "ai" ? `🤖 Đã trả hội thoại <code>#${code}</code> cho trợ lý AI.` : `✅ Đã ${cmd === "dong" ? "đóng" : "hoàn tất"} hội thoại <code>#${code}</code>.`);
      return ok();
    }
    const body = (cmd === "tl" ? (m?.[3] ?? "") : text).trim();
    if (!body) { await say("Nội dung trả lời đang trống."); return ok(); }
    if (body.length > 2000) { await say("Tin quá dài (tối đa 2000 ký tự)."); return ok(); }
    const { error } = await db.rpc("chat_admin_external", { p_conv: convId, p_text: body, p_label: label, p_update: upd.update_id });
    if (error) throw error;
    const sent = await tgCall("sendMessage", { chat_id: chatId, text: `✅ Đã gửi cho khách <code>#${code}</code>`, parse_mode: "HTML", reply_to_message_id: msg.message_id, allow_sending_without_reply: true })
      .catch(() => null);
    // Reply tiếp vào tin xác nhận cũng trả lời đúng khách này
    if (sent) await db.from("telegram_message_map").insert({ chat_id: sent.chat.id, message_id: sent.message_id, conversation_id: convId });
    await db.from("telegram_message_map").insert({ chat_id: chatId, message_id: msg.message_id, conversation_id: convId });
  } catch (e) {
    const err = String((e as any)?.message ?? e);
    console.error("[tg]", err);
    await say(`❌ Chưa gửi được: ${esc(err.includes("đã đóng") ? "hội thoại đã đóng, khách sẽ mở hội thoại mới" : "lỗi máy chủ, thử lại sau")}`);
  }
  return ok();
});
