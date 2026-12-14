// LaCa Coffee · Bộ chuyển tiếp MoMo Sandbox chạy trên máy (mạng Việt Nam).
//
// Vì sao cần: máy chủ test của MoMo (test-payment.momo.vn) trả 403 cho request đến từ máy chủ Supabase,
// nhưng nhận request từ mạng nhà ở Việt Nam. Chương trình này chỉ CHUYỂN NGUYÊN request tạo giao dịch
// mà Supabase đã KÝ (HMAC-SHA256) sang MoMo, rồi trả kết quả (payUrl) về cho trang web.
//   - Không chứa secret nào; không sửa được số tiền / mã đơn (sửa là sai chữ ký, MoMo từ chối).
//   - Chỉ gửi tới đúng một địa chỉ MoMo test cố định, chỉ nhận yêu cầu từ trang LaCa.
//   - Kết quả thanh toán (IPN) MoMo vẫn gửi thẳng về Supabase (function momo-ipn), không đi qua đây.
//
// Cách chạy (Node 18 trở lên), mở terminal ở thư mục dự án:
//   node tools/momo-relay.js
// Giữ cửa sổ terminal mở trong lúc thanh toán MoMo. Trình duyệt phải mở trên CHÍNH máy này.
// Chrome có thể hỏi "cho phép trang truy cập thiết bị trong mạng cục bộ": chọn Cho phép.

const http = require("http");

const PORT = Number(process.env.MOMO_RELAY_PORT || 8787);
const MOMO_CREATE_URL = "https://test-payment.momo.vn/v2/gateway/api/create";
const ALLOWED_ORIGINS = [
  "https://laca---coffee.web.app",
  "https://laca---coffee.firebaseapp.com",
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const MAX_BODY = 16 * 1024;
const REQUIRED = ["partnerCode", "accessKey", "requestId", "amount", "orderId", "orderInfo", "redirectUrl", "ipnUrl", "requestType", "signature"];

const originOk = (o) => !!o && ALLOWED_ORIGINS.some((a) => (a instanceof RegExp ? a.test(o) : a === o));
function cors(req, res) {
  const origin = req.headers.origin;
  if (originOk(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Private-Network", "true"); // Chrome: trang https gọi tới localhost
    res.setHeader("Access-Control-Max-Age", "600");
  }
}
function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
const time = () => new Date().toLocaleTimeString("vi-VN");

http.createServer((req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(originOk(req.headers.origin) ? 204 : 403); res.end(); return; }
  if (req.method === "GET" && req.url === "/health") { send(res, 200, { ok: true, service: "laca-momo-relay" }); return; }
  if (req.method !== "POST" || req.url !== "/momo/create") { send(res, 404, { message: "Not found" }); return; }
  if (!originOk(req.headers.origin)) { send(res, 403, { message: "Origin không được phép" }); return; }

  let size = 0, raw = "";
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) { send(res, 413, { message: "Payload quá lớn" }); req.destroy(); return; }
    raw += chunk;
  });
  req.on("end", async () => {
    if (res.writableEnded) return;
    let body;
    try { body = JSON.parse(raw); } catch { send(res, 400, { message: "JSON không hợp lệ" }); return; }
    const missing = REQUIRED.filter((k) => body?.[k] === undefined || body?.[k] === "");
    if (missing.length) { send(res, 400, { message: `Thiếu trường: ${missing.join(", ")}` }); return; }
    try {
      const r = await fetch(MOMO_CREATE_URL, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
      });
      const text = await r.text();
      let data; try { data = JSON.parse(text); } catch { data = { resultCode: -1, message: `MoMo trả HTTP ${r.status}: ${text.slice(0, 120)}` }; }
      console.log(`[${time()}] ${body.orderId} ${body.amount}đ -> MoMo HTTP ${r.status}, resultCode ${data.resultCode} ${data.message || ""}`);
      send(res, 200, data);
    } catch (e) {
      console.error(`[${time()}] ${body.orderId} -> không gọi được MoMo:`, e.cause?.code || e.message);
      send(res, 502, { resultCode: -1, message: `Không gọi được MoMo từ máy này (${e.cause?.code || e.message})` });
    }
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`LaCa MoMo relay đang chạy: http://localhost:${PORT}  (Ctrl+C để dừng)`);
  console.log("Giữ cửa sổ này mở khi thanh toán MoMo trên trình duyệt của máy này.");
});
