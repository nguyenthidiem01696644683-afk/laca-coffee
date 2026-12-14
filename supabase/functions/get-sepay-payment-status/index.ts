import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const normalizePhone = (v: unknown) => String(v ?? "").replace(/[\s.-]/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: "Server chưa cấu hình Supabase." }, 500);

  try {
    const body = await req.json();
    const orderId = String(body?.order_id ?? "").trim();
    const phone = normalizePhone(body?.phone);
    if (!/^LACA-[A-Z0-9-]{12,60}$/.test(orderId) || !/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(phone)) {
      return json({ error: "Thông tin tra cứu đơn hàng không hợp lệ." }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: order, error } = await admin.from("orders")
      .select("id,phone,payment_status,status,total,sub,fee,disc,voucher,pay,ship,items,address,table_no,created_at,payment_expires_at,payment_provider")
      .eq("id", orderId).eq("phone", phone).maybeSingle();
    if (error) throw error;
    if (!order || !["sepay_sandbox", "momo_sandbox", "sepay_qr"].includes(order.payment_provider)) return json({ error: "Không tìm thấy đơn thanh toán." }, 404);

    if (order.payment_status === "PENDING" && order.payment_expires_at && Date.now() >= new Date(order.payment_expires_at).getTime()) {
      const now = new Date().toISOString();
      await admin.from("payment_transactions").update({ status: "EXPIRED", updated_at: now })
        .eq("order_id", orderId).eq("status", "PENDING");
      await admin.from("orders").update({ payment_status: "EXPIRED", status: "cancel" })
        .eq("id", orderId).eq("payment_status", "PENDING");
      return json({ order_id: orderId, payment_status: "EXPIRED", status: "cancel" });
    }

    return json({
      order_id: order.id,
      payment_status: order.payment_status,
      status: order.status,
      total: order.total,
      sub: order.sub,
      fee: order.fee,
      disc: order.disc,
      voucher: order.voucher,
      pay: order.pay,
      ship: order.ship,
      items: order.items,
      address: order.address,
      table_no: order.table_no,
      created_at: order.created_at,
      payment_expires_at: order.payment_expires_at,
    });
  } catch (error) {
    console.error("get-sepay-payment-status:", error);
    return json({ error: error instanceof Error ? error.message : "Không thể kiểm tra trạng thái thanh toán." }, 500);
  }
});
