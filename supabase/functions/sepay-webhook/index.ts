// LaCa Coffee · Edge Function nhận IPN từ Cổng thanh toán SePay (Sandbox).
//
// SePay POST JSON tới URL này khi đơn được thanh toán (ORDER_PAID) hoặc giao dịch bị huỷ (TRANSACTION_VOID).
// Function chỉ làm 3 việc: xác thực X-Secret-Key, kiểm tra sơ bộ payload, rồi giao cho hàm SQL
// public.sepay_apply_ipn xử lý trong một transaction (đối chiếu đơn, số tiền, chống xử lý trùng).
//
// Deploy: TẮT "Enforce JWT verification" cho function này (SePay không gửi JWT của Supabase)
//   CLI: supabase functions deploy sepay-webhook --no-verify-jwt
// Secret: SEPAY_IPN_SECRET = đúng chuỗi đã nhập ở SePay → Cổng thanh toán → Cấu hình → IPN (auth type SECRET_KEY).
// IPN URL trên SePay: https://<project-ref>.supabase.co/functions/v1/sepay-webhook

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SEPAY_IPN_SECRET = Deno.env.get("SEPAY_IPN_SECRET") ?? "";
const MAX_BODY_BYTES = 64 * 1024;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// So sánh chuỗi không lộ thời gian (tránh dò secret từng ký tự)
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Kết quả coi là "đã nhận xong" → trả 200 để SePay không gửi lại.
// Lỗi máy chủ/DB → trả 500 để SePay gửi lại sau (hàm SQL đã chống trùng nên gửi lại vẫn an toàn).
const ACK_RESULTS = new Set([
  "paid", "already_paid", "paid_after_cancel", "duplicate", "voided",
  "order_not_found", "amount_mismatch", "not_approved", "missing_fields", "ignored_type",
]);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !SEPAY_IPN_SECRET) {
    console.error("sepay-webhook: thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SEPAY_IPN_SECRET");
    return json({ error: "Server chưa cấu hình IPN." }, 500);
  }

  // 1. Xác thực nguồn gửi
  const secret = req.headers.get("x-secret-key") ?? "";
  if (!safeEqual(secret, SEPAY_IPN_SECRET)) {
    console.warn("sepay-webhook: sai X-Secret-Key");
    return json({ error: "Unauthorized" }, 401);
  }

  // 2. Đọc payload
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "Invalid payload" }, 400);
  }

  const type = String(payload.notification_type ?? "");
  const invoice = String(payload.order?.order_invoice_number ?? "");
  const txId = String(payload.transaction?.transaction_id ?? "");

  // 3. Đối chiếu + cập nhật trong một transaction ở Postgres
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("sepay_apply_ipn", { p_payload: payload });
  if (error) {
    console.error("sepay-webhook: sepay_apply_ipn lỗi", { type, invoice, txId, error });
    return json({ success: false, error: "Không xử lý được IPN, vui lòng gửi lại." }, 500);
  }

  const result = String(data?.result ?? "");
  const log = { type, invoice, txId, result, order_id: data?.order_id ?? null };
  if (["paid", "already_paid", "duplicate", "voided"].includes(result)) console.log("sepay-webhook", log);
  else console.warn("sepay-webhook: cần kiểm tra", log);

  if (!ACK_RESULTS.has(result)) return json({ success: false, result }, 500);
  return json({ success: true, result }, 200);
});
