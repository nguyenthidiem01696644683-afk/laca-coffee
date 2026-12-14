// LaCa Coffee · Edge Function nhận webhook BIẾN ĐỘNG SỐ DƯ của SePay (luồng VietQR).
//
// Khách quét VietQR (số tiền + nội dung DHxxxxxxxx) bằng app ngân hàng bất kỳ → tiền vào tài khoản đã liên kết SePay
// → SePay POST JSON tới URL này. Function chỉ:
//   1. kiểm header "Authorization: Apikey <KEY>" (đúng kiểu xác thực API Key của SePay webhook),
//   2. kiểm sơ bộ payload,
//   3. giao cho hàm SQL public.sepay_bank_apply: lọc transferType = 'in', kiểm đúng TÀI KHOẢN NHẬN (SEPAY_QR_ACCOUNT),
//      tách mã DHxxxxxxxx bằng regex,
//      kiểm số tiền >= tổng đơn, chống xử lý trùng theo id giao dịch, đổi đơn sang PAID trong một transaction.
//
// Deploy: TẮT "Enforce JWT verification" (SePay không gửi JWT của Supabase)
//   CLI: supabase functions deploy sepay-bank-webhook --no-verify-jwt
// Secret: SEPAY_WEBHOOK_API_KEY = đúng API Key đã nhập khi tạo webhook trên SePay (Xác thực: API Key).
//         SEPAY_QR_ACCOUNT     = số tài khoản in trên mã VietQR (đã có từ bước VietQR); tiền vào tài khoản khác bị bỏ qua.
// URL webhook trên SePay: https://<project-ref>.supabase.co/functions/v1/sepay-bank-webhook

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SEPAY_WEBHOOK_API_KEY = Deno.env.get("SEPAY_WEBHOOK_API_KEY") ?? "";
const SEPAY_QR_ACCOUNT = (Deno.env.get("SEPAY_QR_ACCOUNT") ?? "").replace(/\s/g, "");
const MAX_BODY_BYTES = 64 * 1024;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Đã nhận xong → 200 {"success": true} để SePay không gửi lại. Lỗi DB → 500 để SePay gửi lại (SQL đã chống trùng).
const ACK_RESULTS = new Set(["paid", "paid_after_cancel", "already_paid", "duplicate", "ignored_out", "wrong_account", "no_code", "order_not_found", "underpaid"]);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ success: false, message: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !SEPAY_WEBHOOK_API_KEY) {
    console.error("sepay-bank-webhook: thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SEPAY_WEBHOOK_API_KEY");
    return json({ success: false, message: "Server chưa cấu hình webhook." }, 500);
  }

  // 1. Xác thực: Authorization: Apikey <KEY>
  const auth = req.headers.get("authorization") ?? "";
  const key = /^apikey\s+/i.test(auth) ? auth.replace(/^apikey\s+/i, "").trim() : "";
  if (!safeEqual(key, SEPAY_WEBHOOK_API_KEY)) {
    console.warn("sepay-bank-webhook: sai API Key");
    return json({ success: false, message: "Unauthorized" }, 401);
  }

  // 2. Kiểm tra dữ liệu gửi đến
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ success: false, message: "Payload too large" }, 413);
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return json({ success: false, message: "Invalid JSON" }, 400); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ success: false, message: "Invalid payload" }, 400);

  // 3. Đối soát + cập nhật trong một transaction ở Postgres
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("sepay_bank_apply", { p_payload: payload, p_account: SEPAY_QR_ACCOUNT || null });
  const log = { id: payload.id, type: payload.transferType, account: payload.accountNumber, amount: payload.transferAmount, content: String(payload.content ?? "").slice(0, 80), result: data?.result ?? null, order_id: data?.order_id ?? null };
  if (!SEPAY_QR_ACCOUNT) console.warn("sepay-bank-webhook: chưa có secret SEPAY_QR_ACCOUNT, bỏ qua bước kiểm tài khoản nhận");
  if (error) {
    console.error("sepay-bank-webhook: sepay_bank_apply lỗi", { ...log, error });
    return json({ success: false, message: "Không xử lý được, vui lòng gửi lại." }, 500);
  }
  if (["paid", "duplicate", "ignored_out", "no_code"].includes(log.result)) console.log("sepay-bank-webhook", log);
  else console.warn("sepay-bank-webhook: cần kiểm tra", log);

  if (!ACK_RESULTS.has(String(log.result))) return json({ success: false, result: log.result }, 500);
  return json({ success: true, result: log.result, order_id: log.order_id }, 200);
});
