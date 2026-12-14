// LaCa Coffee · Edge Function nhận IPN từ MoMo Sandbox (POST JSON tới ipnUrl đã gửi lúc tạo giao dịch).
// Chỉ làm 3 việc: kiểm chữ ký HMAC-SHA256, kiểm đúng partnerCode, rồi giao cho hàm SQL public.momo_apply_ipn
// (đối chiếu đơn, số tiền, chống xử lý trùng, cập nhật trong một transaction).
//
// Deploy: TẮT "Enforce JWT verification" (MoMo không gửi JWT của Supabase)
//   CLI: supabase functions deploy momo-ipn --no-verify-jwt
// Secrets dùng chung với create-sepay-payment: MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const MOMO_PARTNER_CODE = Deno.env.get("MOMO_PARTNER_CODE") ?? "";
const MOMO_ACCESS_KEY = Deno.env.get("MOMO_ACCESS_KEY") ?? "";
const MOMO_SECRET_KEY = Deno.env.get("MOMO_SECRET_KEY") ?? "";
const MAX_BODY_BYTES = 64 * 1024;

const MOMO_MODE = (Deno.env.get("MOMO_MODE") || "").toLowerCase() === "mock" ? "mock" : "live";
// CORS chỉ cần cho nhánh mô phỏng (trình duyệt gọi); MoMo thật gọi server-to-server
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function hmacHex(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// Chuỗi ký theo tài liệu MoMo (khoá sắp xếp a–z)
const IPN_FIELDS = ["amount", "extraData", "message", "orderId", "orderInfo", "orderType", "partnerCode", "payType", "requestId", "responseTime", "resultCode", "transId"];
const rawSignature = (p: Record<string, unknown>) =>
  `accessKey=${MOMO_ACCESS_KEY}&` + IPN_FIELDS.map((k) => `${k}=${p[k] ?? ""}`).join("&");

// Đã nhận xong → 204 (MoMo không gửi lại). Lỗi DB → 500 để MoMo gửi lại (hàm SQL chống trùng nên an toàn).
const ACK_RESULTS = new Set(["paid", "already_paid", "paid_after_cancel", "duplicate", "failed", "pending", "ignored", "order_not_found", "amount_mismatch", "missing_fields"]);

// Chế độ mô phỏng (Secret MOMO_MODE = mock): trang checkout bấm "thành công"/"huỷ" → tạo IPN giả với số tiền lấy từ DB
// rồi đi qua đúng hàm momo_apply_ipn như IPN thật. Tắt hẳn khi MOMO_MODE khác mock.
async function handleMock(payload: any): Promise<Response> {
  if (MOMO_MODE !== "mock") return json({ error: "Chế độ mô phỏng MoMo đang tắt." }, 403);
  const orderId = String(payload.order_id ?? "").trim();
  const phone = String(payload.phone ?? "").replace(/[\s.-]/g, "");
  if (!/^LACA-[A-Z0-9-]{12,60}$/.test(orderId) || !/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(phone)) return json({ error: "Thông tin đơn không hợp lệ." }, 400);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: order, error } = await admin.from("orders").select("id, phone, total, payment_provider").eq("id", orderId).eq("phone", phone).maybeSingle();
  if (error) return json({ error: "Không đọc được đơn." }, 500);
  if (!order || order.payment_provider !== "momo_sandbox") return json({ error: "Không tìm thấy đơn MoMo." }, 404);
  const ok = payload.result === "success";
  const ipn = {
    partnerCode: "MOMO_MOCK", orderId, requestId: orderId, amount: order.total, orderInfo: `Thanh toan don ${orderId}`, orderType: "momo_wallet",
    transId: ok ? `MOCK-${Date.now()}` : "", resultCode: ok ? 0 : 1006,
    message: ok ? "Thành công (mô phỏng)." : "Khách huỷ giao dịch (mô phỏng).", payType: "mock", responseTime: Date.now(), extraData: "", mock: true,
  };
  const { data, error: rpcError } = await admin.rpc("momo_apply_ipn", { p_payload: ipn });
  if (rpcError) { console.error("momo-ipn mock:", rpcError); return json({ error: "Không ghi nhận được kết quả." }, 500); }
  console.log("momo-ipn mock", { orderId, result: data?.result });
  return json({ result: data?.result ?? null });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: "Server chưa cấu hình Supabase." }, 500);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ error: "Invalid payload" }, 400);
  if (payload.mock === true) return handleMock(payload);

  if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY) {
    console.error("momo-ipn: thiếu cấu hình MOMO_* hoặc SUPABASE_*");
    return json({ error: "Server chưa cấu hình MoMo." }, 500);
  }

  // 1. Xác thực: đúng đối tác và đúng chữ ký
  const expected = await hmacHex(rawSignature(payload), MOMO_SECRET_KEY);
  if (payload.partnerCode !== MOMO_PARTNER_CODE || !safeEqual(String(payload.signature ?? ""), expected)) {
    console.warn("momo-ipn: sai chữ ký hoặc partnerCode", { orderId: payload.orderId });
    return json({ error: "Invalid signature" }, 401);
  }

  // 2. Đối chiếu + cập nhật trong một transaction ở Postgres
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("momo_apply_ipn", { p_payload: payload });
  const log = { orderId: payload.orderId, transId: payload.transId, resultCode: payload.resultCode, result: data?.result ?? null };
  if (error) {
    console.error("momo-ipn: momo_apply_ipn lỗi", { ...log, error });
    return json({ error: "Không xử lý được IPN, vui lòng gửi lại." }, 500);
  }
  if (["paid", "already_paid", "duplicate", "failed", "pending"].includes(log.result)) console.log("momo-ipn", log);
  else console.warn("momo-ipn: cần kiểm tra", log);

  if (!ACK_RESULTS.has(String(log.result))) return json({ result: log.result }, 500);
  return new Response(null, { status: 204, headers: corsHeaders });
});
