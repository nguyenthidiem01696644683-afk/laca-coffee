// Tạo đơn thanh toán online cho LaCa: SePay Sandbox (body.pay = "sepay_sandbox", mặc định) hoặc MoMo Sandbox (body.pay = "momo_sandbox").
// Giữ tên function cũ để không phải đổi cấu hình; cả hai cổng dùng chung phần tính giá, voucher, tồn kho.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SEPAY_MERCHANT_ID = Deno.env.get("SEPAY_MERCHANT_ID") ?? "";
const SEPAY_SECRET_KEY = Deno.env.get("SEPAY_SECRET_KEY") ?? "";
// Dấu nối khi ký form: "," theo SDK chính thức. Nếu SePay vẫn báo "Yêu cầu không hợp lệ", đặt Secret SEPAY_SIGN_SEPARATOR = & (không cần deploy lại).
const SEPAY_SIGN_SEPARATOR = Deno.env.get("SEPAY_SIGN_SEPARATOR") === "&" ? "&" : ",";
const MOMO_PARTNER_CODE = Deno.env.get("MOMO_PARTNER_CODE") ?? "";
const MOMO_ACCESS_KEY = Deno.env.get("MOMO_ACCESS_KEY") ?? "";
const MOMO_SECRET_KEY = Deno.env.get("MOMO_SECRET_KEY") ?? "";
const MOMO_CREATE_URL = Deno.env.get("MOMO_CREATE_URL") || "https://test-payment.momo.vn/v2/gateway/api/create";
// MOMO_MODE (máy chủ test của MoMo trả 403 cho IP Supabase):
//   live  (mặc định): function tự gọi MoMo.
//   relay: function tạo đơn + KÝ request MoMo, web gửi request đã ký qua tools/momo-relay.js chạy trên máy (mạng VN) tới MoMo.
//          Secret không rời máy chủ; request đã ký nên relay không sửa được số tiền / đơn. IPN MoMo vẫn về momo-ipn như thật.
//   mock : không gọi MoMo; kết quả do momo-ipn mô phỏng.
const MOMO_MODE = (() => { const m = (Deno.env.get("MOMO_MODE") || "").toLowerCase(); return m === "mock" || m === "relay" ? m : "live"; })();
// Ví MoMo: captureWallet (QR quét bằng app MoMo Test, như mã mẫu nodejs/MoMo.js của MoMo)
const MOMO_REQUEST_TYPE = Deno.env.get("MOMO_REQUEST_TYPE") || "captureWallet";
// Thẻ qua MoMo: payWithATM (thẻ ATM nội địa/Napas, như mã mẫu php/atm/atm_momo.php); có thể đặt payWithMethod để chọn cả thẻ quốc tế
const MOMO_CARD_REQUEST_TYPE = Deno.env.get("MOMO_CARD_REQUEST_TYPE") || "payWithATM";
const SEPAY_CHECKOUT_URL = "https://pay-sandbox.sepay.vn/v1/checkout/init";
// VietQR (luồng webhook biến động số dư): tài khoản ngân hàng đã liên kết SePay; mã ngân hàng theo img.vietqr.io (VD: MB, VCB, TCB, 970422)
const SEPAY_QR_BANK = Deno.env.get("SEPAY_QR_BANK") ?? "";
const SEPAY_QR_ACCOUNT = Deno.env.get("SEPAY_QR_ACCOUNT") ?? "";
const SEPAY_QR_NAME = Deno.env.get("SEPAY_QR_NAME") ?? "";
const QR_MINUTES = 15;
const SITE_URL = (Deno.env.get("SITE_URL") || "https://laca---coffee.web.app/checkout.html").replace(/\/+$/, "");

// ===== Mã giảm giá: cùng quy tắc với js/pricing.js (máy chủ tính lại, không tin số tiền trình duyệt gửi) =====
// Mã do admin tạo (bảng vouchers, kind amount/percent/ship) tính theo cột; mã "special" và mã viết sẵn tính theo code bên dưới.
const BUILTIN_CODES = ["LACA50K", "FREESHIP", "LACANEON", "HELLOGENZ", "FLASH19", "DEMNEON", "LY10", "LUCKY5K", "LUCKY10", "NANG20", "HOATANG", "BOO31", "TRICK3", "HOATRANG"];
const DEFAULT_HOURS: Record<string, [number, number]> = { FLASH19: [14, 16], DEMNEON: [20, 22] };
// sự kiện mặc định (giống js/data.js) khi bảng events chưa có mã đó
const BUILTIN_EVENT: Record<string, { name: string; start_date: string; end_date: string; active: boolean }> = {
  NANG20: { name: "20/10", start_date: "2026-10-01", end_date: "2026-10-20", active: true },
  HOATANG: { name: "20/10", start_date: "2026-10-01", end_date: "2026-10-20", active: true },
  BOO31: { name: "Halloween", start_date: "2026-10-25", end_date: "2026-10-31", active: true },
  TRICK3: { name: "Halloween", start_date: "2026-10-25", end_date: "2026-10-31", active: true },
  HOATRANG: { name: "Halloween", start_date: "2026-10-25", end_date: "2026-10-31", active: true },
};
const vnToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const fmtVnd = (n: number) => `${Math.max(0, Math.round(n)).toLocaleString("vi-VN")}đ`;
const SIZE_PRICE: Record<string, number> = { S: 0, M: 6000, L: 10000 };
const TOPPING_PRICE: Record<string, number> = { tranchau: 8000, thach: 6000, kemmuoi: 10000, shot: 12000 };
const SHIP_FEE: Record<string, number> = { pickup: 0, table: 0, fast: 25000, std: 15000 };
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function cleanText(value: unknown, max = 250): string { return String(value ?? "").trim().slice(0, max); }
function vnHour(): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === "hour")?.value || 0) + Number(parts.find((p) => p.type === "minute")?.value || 0) / 60;
}
// Ký form theo đúng cách của SDK chính thức SePay (sepay-pg-node / sepay-pg-php):
// lấy các trường được ký theo ĐÚNG thứ tự trong form, nối "key=value" bằng dấu phẩy, HMAC-SHA256, base64.
const SEPAY_SIGNED_FIELDS = ["merchant", "env", "operation", "payment_method", "order_amount", "currency", "order_invoice_number", "order_description",
  "customer_id", "agreement_id", "agreement_name", "agreement_type", "agreement_payment_frequency", "agreement_amount_per_payment", "success_url", "error_url", "cancel_url", "order_id"];
async function signFields(fields: Record<string, string>, secret: string): Promise<string> {
  const signedString = Object.keys(fields)
    .filter((key) => SEPAY_SIGNED_FIELDS.includes(key) && fields[key] !== undefined)
    .map((key) => `${key}=${fields[key] ?? ""}`)
    .join(SEPAY_SIGN_SEPARATOR);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signedString));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}
async function hmacHex(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// đọc phần payload của JWT (chưa xác minh chữ ký; chỉ để biết là token anon hay token người dùng)
function jwtClaims(token: string): Record<string, any> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch {
    return null;
  }
}
function makeId(): string {
  return `LACA-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: "Máy chủ chưa cấu hình đủ thông tin thanh toán." }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const body = await req.json();
    // payMethod = lựa chọn của khách (orders.pay); provider = bên xử lý thanh toán (orders.payment_provider)
    // wallet = Số dư LaCa (supabase/so-du-laca.sql): trừ số dư tài khoản, đơn PAID ngay, không qua cổng thanh toán
    const PAY_METHODS = ["sepay_sandbox", "sepay_qr", "momo_sandbox", "momo_card", "cod", "wallet"];
    const payMethod = PAY_METHODS.includes(body?.pay) ? body.pay : "sepay_sandbox";
    const provider = payMethod === "momo_card" ? "momo_sandbox" : payMethod === "wallet" ? "laca_wallet" : payMethod;
    const isWallet = provider === "laca_wallet";
    const isCod = provider === "cod";
    if (provider === "sepay_qr" && (!SEPAY_QR_BANK || !SEPAY_QR_ACCOUNT)) return json({ error: "Máy chủ chưa cấu hình tài khoản nhận VietQR." }, 500);
    if (provider === "sepay_sandbox" && (!SEPAY_MERCHANT_ID || !SEPAY_SECRET_KEY)) return json({ error: "Máy chủ chưa cấu hình SePay." }, 500);
    if (provider === "momo_sandbox" && MOMO_MODE !== "mock" && (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY)) return json({ error: "Máy chủ chưa cấu hình MoMo Sandbox." }, 500);
    const customer = body?.customer ?? {};
    const rawItems = body?.items;
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 30) return json({ error: "Giỏ hàng không hợp lệ." }, 400);

    const name = cleanText(customer.name, 120);
    const phone = cleanText(customer.phone, 30).replace(/[\s.-]/g, "");
    const email = cleanText(customer.email, 160);
    const address = cleanText(customer.address, 500);
    const ship = cleanText(body.ship, 20);
    const tableNo = cleanText(body.table_no, 30) || null;
    const voucherCode = cleanText(body.voucher, 30).toUpperCase();
    if (name.length < 2) return json({ error: "Vui lòng nhập họ tên người nhận." }, 400);
    if (!/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(phone)) return json({ error: "Số điện thoại không hợp lệ." }, 400);
    if (!(ship in SHIP_FEE)) return json({ error: "Phương thức nhận hàng không hợp lệ." }, 400);
    if (ship !== "table" && ship !== "pickup" && address.length < 5) return json({ error: "Vui lòng cung cấp địa chỉ nhận hàng." }, 400);

    // Người gọi: khách lẻ (token anon) hoặc thành viên (token đăng nhập Supabase).
    // Chỉ token có role "authenticated" + sub mới cần xác minh; token anon (dù là khoá cũ hay khoá mới) = khách lẻ.
    let userId: string | null = null;
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const claims = jwtClaims(jwt);
    if (claims?.role === "authenticated" && claims.sub) {
      const { data, error } = await admin.auth.getUser(jwt);
      if (error || !data.user) {
        console.warn("create-sepay-payment: token đăng nhập không hợp lệ", error?.message);
        return json({ error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", code: "SESSION_EXPIRED" }, 401);
      }
      userId = data.user.id;
    }
    if (isWallet && !userId) return json({ error: "Đăng nhập tài khoản để thanh toán bằng Số dư LaCa." }, 401);

    const items = rawItems.map((item: any) => {
      const id = cleanText(item?.id, 80);
      const qty = Number(item?.qty);
      const options = item?.options ?? item?.o ?? {};
      const size = cleanText(options.size || "S", 2).toUpperCase();
      const tops = Array.isArray(options.tops) ? [...new Set(options.tops.map((x: unknown) => cleanText(x, 30)))] : [];
      if (!id || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new Error("Số lượng sản phẩm không hợp lệ.");
      if (!(size in SIZE_PRICE) || tops.some((top: string) => !(top in TOPPING_PRICE))) throw new Error("Size hoặc topping không hợp lệ.");
      return { id, qty, o: { size, sugar: cleanText(options.sugar, 30), ice: cleanText(options.ice, 30), tops } };
    });

    const productIds = [...new Set(items.map((item: any) => item.id))];
    const { data: products, error: productError } = await admin.from("products").select("id,name,cat,price,stock,active,is_drink,is_new").in("id", productIds);
    if (productError) throw productError;
    const productMap = new Map((products || []).map((p: any) => [p.id, p]));
    for (const item of items) {
      const p: any = productMap.get(item.id);
      if (!p || p.active !== true) return json({ error: `Sản phẩm ${item.id} hiện không khả dụng.` }, 409);
      if (!Number.isSafeInteger(Number(p.price)) || Number(p.price) < 0) return json({ error: "Giá sản phẩm trong hệ thống chưa hợp lệ." }, 500);
    }
    // Kiểm tồn kho sớm để báo khách rõ ràng. Chốt chặn thật nằm ở trigger order_stock (ton-kho-an-toan.sql):
    // trigger khoá dòng sản phẩm nên 2 khách đặt món cuối cùng lúc chỉ 1 người thành công.
    const wantQty = new Map<string, number>();
    for (const item of items) wantQty.set(item.id, (wantQty.get(item.id) || 0) + item.qty);
    const short = [...wantQty].filter(([id, q]) => Number(productMap.get(id).stock ?? 0) < q)
      .map(([id]) => { const p: any = productMap.get(id), left = Math.max(0, Number(p.stock) || 0); return left ? `${p.name} chỉ còn ${left} ${p.is_drink ? "ly" : "phần"}` : `${p.name} vừa hết hàng`; });
    if (short.length) return json({ error: `${short.join(", ")}. Bạn giảm số lượng hoặc chọn món khác nhé.`, code: "OUT_OF_STOCK" }, 409);
    const unitPrice = (item: any): number => {
      const p: any = productMap.get(item.id);
      return Number(p.price) + (p.is_drink ? SIZE_PRICE[item.o.size] + item.o.tops.reduce((sum: number, top: string) => sum + TOPPING_PRICE[top], 0) : 0);
    };
    const sub = items.reduce((sum: number, item: any) => sum + unitPrice(item) * item.qty, 0);
    const fee = items.length ? SHIP_FEE[ship] : 0;
    let disc = 0;

    if (voucherCode) {
      const code = voucherCode;
      const fail = (msg: string) => json({ error: msg }, 400);
      const { data: v, error: vErr } = await admin.from("vouchers").select("*").eq("code", code).maybeSingle();
      if (vErr) throw vErr;
      if (v && v.active === false) return fail(`Mã ${code} đã tạm khoá hoặc không còn hiệu lực.`);
      if (!v && !BUILTIN_CODES.includes(code)) return fail(`Mã “${code}” không tồn tại hoặc đã hết hạn.`);

      // giờ vàng: khung giờ đặt trên trang admin, hoặc mặc định của FLASH19 / DEMNEON
      const from = v?.start_hour ?? DEFAULT_HOURS[code]?.[0], to = v?.end_hour ?? DEFAULT_HOURS[code]?.[1];
      if (from != null && to != null) { const h = vnHour(); if (h < from || h >= to) return fail(`${code} chỉ dùng trong khung ${from}h–${to}h.`); }

      // mã gắn với sự kiện: chỉ dùng trong thời gian sự kiện đang diễn ra
      const { data: evs } = await admin.from("events").select("name,start_date,end_date,active,codes");
      const ev = (evs || []).find((e: any) => String(e.codes || "").split(",").map((c) => c.trim().toUpperCase()).includes(code)) || BUILTIN_EVENT[code];
      if (ev) {
        const today = vnToday();
        if (ev.active === false || today < String(ev.start_date) || today > String(ev.end_date)) return fail(`Mã ${code} chỉ dùng trong thời gian sự kiện ${ev.name}.`);
      }
      if (code === "HOATRANG") return fail("Mã này dùng tại quán: đọc mã ở quầy.");

      const cups = items.filter((item: any) => (productMap.get(item.id) as any).is_drink === true)
        .flatMap((item: any) => Array(item.qty).fill(unitPrice(item))).sort((a: number, b: number) => a - b);

      if (v && v.kind && v.kind !== "special") {
        // mã admin tạo: giảm tiền / giảm % / miễn phí giao
        const min = Number(v.min_order || 0);
        if (sub < min) return fail(`Cần thêm ${fmtVnd(min - sub)} để dùng ${code}.`);
        if (v.kind === "ship") {
          if (!fee) return fail(ship === "table" ? "Đơn tại bàn không mất phí giao hàng." : "Đơn tự đến lấy đã được miễn phí giao hàng.");
          disc = fee;
        } else {
          const raw = v.kind === "percent" ? Math.round((sub * Number(v.amount)) / 100) : Number(v.amount);
          disc = Math.min(raw, v.max_disc ?? Infinity, sub);
        }
      } else if (code === "LACA50K") {
        if (sub < 150000) return fail(`Cần thêm ${fmtVnd(150000 - sub)} để dùng LACA50K.`);
        disc = 50000;
      } else if (code === "FREESHIP") {
        if (!fee) return fail(ship === "table" ? "Đơn tại bàn không mất phí giao hàng." : "Đơn tự đến lấy đã được miễn phí giao hàng.");
        if (sub < 80000) return fail(`Cần thêm ${fmtVnd(80000 - sub)} để được free ship.`);
        disc = fee;
      } else if (code === "LACANEON") {
        const neon = items.filter((item: any) => item.id === "muoi");
        if (!neon.length) return fail("LACANEON chỉ áp dụng cho Cà Phê Muối Neon.");
        disc = Math.round(neon.reduce((sum: number, item: any) => sum + unitPrice(item) * item.qty, 0) * 0.2);
      } else if (code === "HELLOGENZ") {
        if (cups.length < 2) return fail("Cần ít nhất 2 ly nước để mua 1 tặng 1.");
        disc = cups[0];
      } else if (code === "DEMNEON") {
        if (cups.length < 2) return fail("Cần ít nhất 2 ly nước.");
        disc = Math.round(cups[0] / 2);
      } else if (code === "FLASH19") {
        const coffee = items.filter((item: any) => (productMap.get(item.id) as any).cat === "ca-phe").map((item: any) => unitPrice(item));
        if (!coffee.length) return fail("FLASH19 cần ít nhất một ly cà phê.");
        disc = Math.max(0, Math.max(...coffee) - 19000);
      } else if (code === "LY10") {
        // đổi 9 tem lấy 1 ly: cần tài khoản thành viên đủ 9 tem (trigger orders_loyalty trừ 9 tem khi tạo đơn)
        if (!userId) return fail("Mã LY10 cần đăng nhập tài khoản thành viên.");
        const { data: prof } = await admin.from("profiles").select("stamps").eq("id", userId).maybeSingle();
        if (Number(prof?.stamps || 0) < 9) return fail("Cần đủ 9 dấu trên thẻ tích ly để dùng LY10.");
        if (!cups.length) return fail("Cần 1 ly nước trong giỏ.");
        disc = cups[0];
      } else if (code === "LUCKY5K" || code === "LUCKY10") {
        // mã "Lắc ly may mắn": mỗi số điện thoại dùng 1 lần mỗi ngày
        const since = new Date(`${vnToday()}T00:00:00+07:00`).toISOString();
        const { count } = await admin.from("orders").select("id", { count: "exact", head: true })
          .eq("phone", phone).eq("voucher", code).neq("status", "cancel").gte("created_at", since);
        if ((count || 0) > 0) return fail(`Mã ${code} đã được dùng hôm nay cho số điện thoại này.`);
        if (code === "LUCKY5K") {
          if (sub < 30000) return fail(`Cần thêm ${fmtVnd(30000 - sub)} để dùng LUCKY5K.`);
          disc = 5000;
        } else {
          if (sub < 50000) return fail(`Cần thêm ${fmtVnd(50000 - sub)} để dùng LUCKY10.`);
          disc = Math.min(15000, Math.round(sub * 0.1));
        }
      } else if (code === "NANG20") {
        if (sub < 99000) return fail(`Cần thêm ${fmtVnd(99000 - sub)} để dùng NANG20.`);
        disc = Math.min(40000, Math.round(sub * 0.2));
      } else if (code === "HOATANG") {
        if (cups.length < 2) return fail("Cần ít nhất 2 ly nước.");
        disc = 25000;
      } else if (code === "BOO31") {
        if (sub < 131000) return fail(`Cần thêm ${fmtVnd(131000 - sub)} để dùng BOO31.`);
        disc = 31000;
      } else if (code === "TRICK3") {
        if (cups.length < 3) return fail("Cần ít nhất 3 ly nước.");
        disc = cups.slice(0, Math.floor(cups.length / 3)).reduce((a: number, b: number) => a + b, 0);
      } else {
        return fail(`Mã ${code} chưa được hỗ trợ khi đặt online.`);
      }
    }

    const newDrinkItems = items.filter((item: any) => (productMap.get(item.id) as any).is_new === true && (productMap.get(item.id) as any).is_drink === true);
    const hasRegular = items.some((item: any) => (productMap.get(item.id) as any).is_new !== true);
    const trial = newDrinkItems.length && hasRegular ? Math.min(15000, Math.round(Math.min(...newDrinkItems.map((item: any) => unitPrice(item))) * 0.2)) : 0;
    const total = Math.max(0, sub + fee - disc - trial);
    if (!Number.isSafeInteger(total) || total < 0) return json({ error: "Tổng thanh toán không hợp lệ." }, 400);
    // đơn 0đ (VD đổi LY10 lấy 1 ly, tự đến lấy): cổng thanh toán không nhận 0đ, nên chỉ đặt bằng COD
    if (total === 0 && payMethod !== "cod") return json({ error: "Đơn này 0đ sau ưu đãi, vui lòng chọn Tiền mặt khi nhận hàng (COD) để đặt." }, 400);

    if (provider === "momo_sandbox" && (total < 1000 || total > 50000000)) return json({ error: "MoMo chỉ nhận đơn từ 1.000đ đến 50.000.000đ." }, 400);

    // lưu giá từng món tại thời điểm đặt (price snapshot) để hoàn tiền / đối soát sau này
    const snapItems = items.map((item: any) => ({ ...item, price: unitPrice(item), name: (productMap.get(item.id) as any).name }));
    const orderId = makeId();
    const invoiceNumber = orderId.replace(/[^A-Z0-9_-]/g, "");
    // COD không có hạn thanh toán: thu tiền khi giao, đơn chuyển "Đã giao" thì thanh toán tự thành PAID (supabase/cod-va-the.sql)
    const expiresAt = isCod || isWallet ? null : new Date(Date.now() + (provider === "sepay_qr" ? QR_MINUTES : 10) * 60 * 1000).toISOString();
    // VietQR: mã thanh toán "DH" + 8 chữ số, khách chuyển khoản với đúng nội dung này; webhook tách mã bằng regex
    const paymentCode = provider === "sepay_qr" ? `DH${String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, "0")}` : null;
    const orderRow = {
      id: orderId, user_id: userId, name, phone, email: email || null, address, ship,
      pay: payMethod, voucher: voucherCode || null, sub, fee, disc: disc + trial, total,
      status: "confirmed", items: snapItems, table_no: tableNo, payment_status: isCod ? "UNPAID" : "PENDING",
      payment_provider: provider, sepay_invoice_number: provider === "sepay_sandbox" ? invoiceNumber : null, payment_expires_at: expiresAt,
      ...(paymentCode ? { payment_code: paymentCode } : {}),
    };
    const { error: orderError } = await admin.from("orders").insert(orderRow);
    if (orderError) {
      // khách khác vừa đặt mất phần hàng cuối (trigger order_stock báo "Không đủ hàng: ...")
      const stockMsg = /Không đủ hàng:\s*(.+)/.exec(orderError.message || "");
      if (stockMsg) return json({ error: `Vừa có khách đặt trước bạn: ${stockMsg[1]}. Bạn giảm số lượng hoặc chọn món khác nhé.`, code: "OUT_OF_STOCK" }, 409);
      // mỗi số điện thoại tối đa 2 đơn online đang chờ thanh toán (trigger order_pending_limit, giu-cho-va-email.sql)
      const pendMsg = /Đang chờ thanh toán:\s*(.+)/.exec(orderError.message || "");
      if (pendMsg) return json({ error: `Số điện thoại này đang có 2 đơn chờ thanh toán: ${pendMsg[1]}. Bạn thanh toán một đơn đó, chọn tiền mặt khi nhận hàng (COD), hoặc đợi đơn hết hạn rồi đặt lại nhé.`, code: "PENDING_LIMIT" }, 429);
      if (/stock|insufficient|duplicate|unique/i.test(orderError.message)) return json({ error: "Sản phẩm vừa hết hàng hoặc đơn hàng bị trùng. Vui lòng tải lại giỏ hàng." }, 409);
      throw orderError;
    }
    const { error: txError } = await admin.from("payment_transactions").insert({ order_id: orderId, provider, invoice_number: invoiceNumber, amount: total, status: "PENDING", expires_at: expiresAt });
    if (txError) {
      const { error: rollbackError } = await admin.from("orders").update({ status: "cancel", payment_status: "FAILED" }).eq("id", orderId).in("payment_status", ["PENDING", "UNPAID"]); // COD cũng huỷ, trả tồn kho
      if (rollbackError) console.error("Payment rollback failed:", rollbackError);
      throw txError;
    }

    if (isWallet) {
      // trừ số dư (khoá dòng ví, đủ tiền mới trừ) → đơn PAID ngay; không đủ → huỷ đơn để trả hàng về kho
      const { error: payError } = await admin.rpc("wallet_pay_order", { p_order_id: orderId, p_user: userId });
      if (payError) {
        await admin.from("orders").update({ status: "cancel", payment_status: "FAILED" }).eq("id", orderId).eq("payment_status", "PENDING");
        await admin.from("payment_transactions").update({ status: "FAILED", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "PENDING");
        return json({ error: payError.message || "Không trừ được Số dư LaCa.", code: "WALLET" }, 402);
      }
      return json({ success: true, provider, pay: payMethod, order_id: orderId, amount: total, status: "confirmed", payment_status: "PAID",
        total, sub, fee, disc: disc + trial, voucher: voucherCode || null, ship, items: snapItems, address, table_no: tableNo, created_at: new Date().toISOString() });
    }
    if (isCod) {
      // trả đủ thông tin đơn để trang web hiện hoá đơn ngay (giống get-sepay-payment-status)
      return json({ success: true, provider, pay: payMethod, order_id: orderId, amount: total, status: "confirmed", payment_status: "UNPAID",
        total, sub, fee, disc: disc + trial, voucher: voucherCode || null, ship, items: snapItems, address, table_no: tableNo, created_at: new Date().toISOString() });
    }
    if (provider === "sepay_qr") {
      // ảnh VietQR theo chuẩn EMVCo/Napas: số tiền và nội dung điền sẵn, app ngân hàng nào cũng quét được
      const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(SEPAY_QR_BANK)}-${encodeURIComponent(SEPAY_QR_ACCOUNT)}-compact2.png`
        + `?amount=${total}&addInfo=${encodeURIComponent(paymentCode!)}&accountName=${encodeURIComponent(SEPAY_QR_NAME)}`;
      return json({ success: true, provider, pay: payMethod, order_id: orderId, amount: total, expires_at: expiresAt, payment_code: paymentCode,
        qr_url: qrUrl, bank: { code: SEPAY_QR_BANK, account: SEPAY_QR_ACCOUNT, name: SEPAY_QR_NAME } });
    }
    if (provider === "momo_sandbox" && MOMO_MODE === "mock") {
      return json({ success: true, provider, pay: payMethod, mock: true, order_id: orderId, amount: total, expires_at: expiresAt,
        pay_url: `${SITE_URL}?payment=momo&order_id=${encodeURIComponent(orderId)}` });
    }
    if (provider === "momo_sandbox") {
      const momo = {
        partnerCode: MOMO_PARTNER_CODE, requestId: orderId, amount: String(total), orderId,
        orderInfo: `Thanh toan don ${orderId}`,
        redirectUrl: `${SITE_URL}?payment=momo&order_id=${encodeURIComponent(orderId)}`,
        ipnUrl: `${SUPABASE_URL}/functions/v1/momo-ipn`,
        requestType: payMethod === "momo_card" ? MOMO_CARD_REQUEST_TYPE : MOMO_REQUEST_TYPE, extraData: "",
      };
      const raw = `accessKey=${MOMO_ACCESS_KEY}&amount=${momo.amount}&extraData=${momo.extraData}&ipnUrl=${momo.ipnUrl}&orderId=${momo.orderId}&orderInfo=${momo.orderInfo}&partnerCode=${momo.partnerCode}&redirectUrl=${momo.redirectUrl}&requestId=${momo.requestId}&requestType=${momo.requestType}`;
      // body gửi MoMo, giống mã mẫu chính thức momo-wallet/payment (nodejs/MoMo.js): có kèm accessKey
      const momoBody = { ...momo, accessKey: MOMO_ACCESS_KEY, amount: total, lang: "vi", autoCapture: true, signature: await hmacHex(raw, MOMO_SECRET_KEY) };
      if (MOMO_MODE === "relay") {
        return json({ success: true, provider, pay: payMethod, relay: true, order_id: orderId, amount: total, expires_at: expiresAt,
          momo_request: momoBody, pay_url_return: momo.redirectUrl });
      }
      let res: any = null, why = "";
      try {
        const r = await fetch(MOMO_CREATE_URL, {
          // User-Agent: ghi rõ tên ứng dụng thay cho "Deno/x.y" mặc định (nginx của MoMo test từng trả 403 với request từ Supabase)
          method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "LaCaCoffee-Server/1.0 (+https://laca---coffee.web.app)" }, signal: AbortSignal.timeout(30000),
          body: JSON.stringify(momoBody),
        });
        const text = await r.text();
        try { res = JSON.parse(text); } catch { why = `HTTP ${r.status}: ${text.replace(/\s+/g, " ").slice(0, 120)}`; }
        if (res && Number(res.resultCode) !== 0) why = `mã ${res.resultCode}${res.message ? ` – ${res.message}` : ""}`;
        else if (res && !res.payUrl) why = `HTTP ${r.status}, không có payUrl`;
        console.log("MoMo create:", r.status, text.slice(0, 500));
      } catch (e) {
        why = `không kết nối được MoMo (${e instanceof Error ? e.message : String(e)})`.slice(0, 160);
        console.error("MoMo create:", e);
      }
      if (!res || Number(res.resultCode) !== 0 || !res.payUrl) {
        await admin.from("payment_transactions").update({ status: "FAILED", updated_at: new Date().toISOString() }).eq("order_id", orderId);
        await admin.from("orders").update({ status: "cancel", payment_status: "FAILED", payment_note: `MoMo create: ${why}`.slice(0, 250) }).eq("id", orderId).eq("payment_status", "PENDING");
        return json({ error: `MoMo chưa tạo được giao dịch (${why || "không rõ lý do"}). Vui lòng thử lại.` }, 502);
      }
      return json({ success: true, provider, pay: payMethod, order_id: orderId, amount: total, expires_at: expiresAt, pay_url: res.payUrl });
    }

    const fields: Record<string, string> = {
      order_amount: String(total), merchant: SEPAY_MERCHANT_ID, currency: "VND", operation: "PURCHASE",
      order_description: `Thanh toan don ${orderId}`, order_invoice_number: invoiceNumber,
      // mã khách theo số điện thoại (dạng đã được SePay Sandbox chấp nhận); thành viên vẫn được gắn qua orders.user_id
      customer_id: `guest-${phone.replace(/^\+84/, "0")}`, payment_method: "BANK_TRANSFER",
      success_url: `${SITE_URL}?payment=success&order_id=${encodeURIComponent(orderId)}`,
      error_url: `${SITE_URL}?payment=error&order_id=${encodeURIComponent(orderId)}`,
      cancel_url: `${SITE_URL}?payment=cancel&order_id=${encodeURIComponent(orderId)}`,
    };
    const signature = await signFields(fields, SEPAY_SECRET_KEY);
    console.log("create-sepay-payment: form SePay", { ...fields, sign_separator: SEPAY_SIGN_SEPARATOR }); // không chứa secret
    return json({ success: true, provider, pay: payMethod, order_id: orderId, invoice_number: invoiceNumber, amount: total, expires_at: expiresAt, checkout_url: SEPAY_CHECKOUT_URL, checkout_fields: { ...fields, signature } });
  } catch (error) {
    console.error("create-sepay-payment:", error);
    // lỗi từ Supabase/Postgres là object thường (không phải Error): vẫn lấy message để biết lý do
    const msg = (error as any)?.message || "Không thể tạo thanh toán.";
    const hint = /payment_code|column .* does not exist|Could not find the .* column/i.test(msg) ? " (chưa chạy supabase/sepay-vietqr.sql?)" : "";
    return json({ error: `Không thể tạo thanh toán: ${msg}${hint}` }, 500);
  }
});
