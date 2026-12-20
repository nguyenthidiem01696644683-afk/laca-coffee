// LaCa Coffee · Edge Function: gửi email xác nhận và trạng thái đơn hàng.
// Hai cách gửi (chọn bằng secret): 1) Gmail qua Google Apps Script (tools/gmail-relay.gs) nếu có GMAIL_RELAY_URL;
// 2) Brevo (https://api.brevo.com/v3/smtp/email) nếu có BREVO_API_KEY. Edge Function không mở được cổng SMTP 25/587 nên đều gửi qua HTTPS.
// Không ai gọi trực tiếp: database (supabase/giu-cho-va-email.sql) thêm việc vào bảng email_outbox rồi gọi function này
// qua pg_net, kèm header x-hook-secret = app_config.email_hook_secret (mã bí mật chỉ nằm trong database, function đọc bằng service role).
// Mỗi lần chạy: nhận tối đa 20 email (email_claim, khoá SKIP LOCKED nên không gửi trùng), dựng nội dung từ đơn hàng, gửi,
// ghi SENT / FAILED. Email lỗi được pg_cron gọi lại mỗi 5 phút, tối đa 3 lần.
// Email cho ADMIN (kind = "admin_digest", supabase/email-admin.sql): note là danh sách id thông báo chưa đọc,
// function gom thành một email "Có N việc cần xử lý" gửi tới email đăng nhập của admin.
//
// Deploy:  npx supabase functions deploy send-order-email --no-verify-jwt --project-ref olokivnwaldbubjzvzau
// Secrets (cách 1 – Gmail):
//          GMAIL_RELAY_URL    = URL Web app của Apps Script (https://script.google.com/macros/s/…/exec)
//          GMAIL_RELAY_SECRET = chuỗi bí mật, trùng với RELAY_SECRET trong Script Properties của Apps Script
// Secrets (cách 2 – Brevo):
//          BREVO_API_KEY   = API key tạo ở Brevo → SMTP & API → API Keys
//          EMAIL_FROM      = email người gửi ĐÃ XÁC MINH trong Brevo (Senders) — VD gmail của bạn
//          EMAIL_FROM_NAME = (tuỳ chọn) tên hiển thị, mặc định "LaCa Coffee"
//          SITE_URL        = (tuỳ chọn) mặc định https://laca---coffee.web.app
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY") ?? "";
const GMAIL_RELAY_URL = Deno.env.get("GMAIL_RELAY_URL") ?? "";
const GMAIL_RELAY_SECRET = Deno.env.get("GMAIL_RELAY_SECRET") ?? "";
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "";
const EMAIL_FROM_NAME = Deno.env.get("EMAIL_FROM_NAME") || "LaCa Coffee";
const SITE_URL = (Deno.env.get("SITE_URL") || "https://laca---coffee.web.app").replace(/\/+$/, "");

const PAY: Record<string, string> = {
  sepay_qr: "Chuyển khoản VietQR qua SePay", sepay_sandbox: "Chuyển khoản qua cổng SePay", momo_sandbox: "Ví MoMo",
  momo_card: "Thẻ ATM nội địa (Napas) qua MoMo", cod: "Tiền mặt khi nhận hàng (COD)", exchange: "Làm lại món miễn phí",
  wallet: "Số dư LaCa",
};
const SHIP: Record<string, string> = {
  pickup: "Tự đến lấy tại cửa hàng", table: "Phục vụ tại bàn", fast: "LaCa Hoả Tốc (30 phút)", std: "Giao Nhanh Tiêu Chuẩn (1 giờ)",
};
const TOPS: Record<string, string> = { tranchau: "Trân châu đen", thach: "Thạch cà phê", kemmuoi: "Kem muối", shot: "Thêm shot espresso" };
const SIZE: Record<string, string> = { S: "Size Nhỏ", M: "Size Vừa", L: "Size Lớn" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length || !x.length) return false;
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const vnd = (n: unknown) => `${Math.round(Number(n) || 0).toLocaleString("de-DE")}đ`; // 39000 → 39.000đ

type Job = { id: number; order_id: string; kind: string; to_email: string; to_name: string | null; note: string | null };
// Khoản hoàn tiền kèm theo email "refund" (bảng refunds) + tổng đã hoàn của đơn, để dựng biên lai
export type Refund = { id: number; amount: number; method: string; provider_ref: string | null; completed_at: string | null; refunded: number;
  dest_type?: string | null; dest_bank_name?: string | null; dest_account?: string | null; dest_name?: string | null };
// nơi nhận tiền hoàn (supabase/tai-khoan-hoan-tien.sql), che số tài khoản: ••••2031
const destLine = (rf: Refund) => rf.dest_type === "wallet" ? "Số dư LaCa (đã cộng vào tài khoản, dùng cho đơn sau)" : /^SANDBOX-/i.test(rf.provider_ref ?? "") ? "Nguồn thanh toán gốc (mô phỏng – cổng thử nghiệm, không phát sinh tiền thật)" : !rf.dest_type ? "" : rf.dest_type === "cash" ? "Tiền mặt tại cửa hàng"
  : `${rf.dest_type === "momo" ? "Ví MoMo" : rf.dest_bank_name ?? ""} ••••${String(rf.dest_account ?? "").slice(-4)}${rf.dest_name ? ` · ${rf.dest_name}` : ""}`;

const RF_METHOD: Record<string, string> = {
  sepay_qr: "Chuyển khoản ngân hàng", sepay_sandbox: "Chuyển khoản ngân hàng", momo_sandbox: "Ví MoMo",
  momo_card: "Thẻ ATM nội địa qua MoMo", cod: "Tiền mặt tại cửa hàng", wallet: "Số dư LaCa",
};
export const receiptNo = (id: number) => `HT-${String(id).padStart(6, "0")}`;
const vnTime = (t: string | null) => t ? new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "";

// nội dung theo loại email: [tiêu đề, dòng chính, dòng phụ]
export function copy(job: Job, o: any, rf: Refund | null = null): [string, string, string] {
  const id = o.id, pk = o.ship === "pickup", tb = o.ship === "table", note = job.note ? esc(job.note) : "";
  switch (job.kind) {
    case "confirmed":
      if (o.exchange_of) return [`LaCa đang làm lại món cho bạn · đơn #${id}`, "Đơn làm lại món miễn phí đã được tạo", `Thay cho món bị lỗi trong đơn #${esc(o.exchange_of)}. LaCa xin lỗi vì sự bất tiện!`];
      return [`LaCa đã nhận đơn #${id}`, o.payment_status === "PAID" ? "Đã nhận thanh toán, đơn đang được chuẩn bị" : "Đơn của bạn đã được xác nhận",
        o.pay === "cod" ? `Bạn thanh toán ${vnd(o.total)} bằng tiền mặt khi nhận món.` : "Barista sẽ bắt đầu pha ngay."];
    case "shipping":
      return tb ? [`Đơn #${id} đang được mang ra bàn`, `Nhân viên đang mang món ra bàn ${esc(o.table_no || "")}`, ""]
        : pk ? [`Đơn #${id} đã sẵn sàng`, "Món đã sẵn sàng, mời bạn tới quầy lấy", "LaCa giữ món cho bạn trong 30 phút."]
        : [`Đơn #${id} đang được giao`, "Tài xế đang trên đường tới", o.pay === "cod" && o.payment_status === "UNPAID" ? `Chuẩn bị ${vnd(o.total)} tiền mặt giúp LaCa nhé.` : ""];
    case "delivery_failed":
      return [`Giao đơn #${id} chưa thành công`, "Tài xế chưa giao được món", `${note ? `Lý do: ${note}. ` : ""}LaCa sẽ gọi cho bạn để hẹn giao lại.`];
    case "done":
      return [`Đơn #${id} đã giao xong`, tb || pk ? "Chúc bạn ngon miệng!" : "Món đã tới tay bạn, chúc ngon miệng!",
        "Món có vấn đề? Trong 24 giờ, mở trang theo dõi đơn và bấm “Báo lỗi món” để được làm lại hoặc hoàn tiền."];
    case "cancel":
      return [`Đơn #${id} đã bị huỷ`, "Đơn hàng đã bị huỷ",
        `${note ? `Lý do: ${note}. ` : ""}${["PAID", "PARTIALLY_REFUNDED"].includes(o.payment_status) ? "Khoản hoàn tiền đã được tạo, LaCa sẽ báo khi hoàn xong." : ""}`];
    case "refund":
      if (rf) return [`Biên lai hoàn tiền ${receiptNo(rf.id)} · đơn #${id}`, `Hoàn tiền thành công ${vnd(rf.amount)}`,
        rf.method === "cod" ? "LaCa đã hoàn tiền mặt cho bạn tại cửa hàng. Biên lai bên dưới là xác nhận chính thức của LaCa."
          : "LaCa đã chuyển tiền hoàn cho bạn. Bạn có thể đối chiếu <b>mã giao dịch</b> bên dưới với lịch sử giao dịch trong app ngân hàng / MoMo."];
      return [`Đã hoàn ${vnd(job.note)} cho đơn #${id}`, `LaCa đã hoàn ${vnd(job.note)}`,
        o.pay === "cod" ? "Bạn nhận lại tại cửa hàng hoặc qua chuyển khoản như đã trao đổi." : "Tiền về theo phương thức bạn đã thanh toán, thường trong 1–3 ngày làm việc."];
    default:
      return [`Cập nhật đơn #${id}`, "Đơn hàng có cập nhật mới", ""];
  }
}

export function receiptHTML(rf: Refund, o: any): string {
  const r = (k: string, v: string, strong = false) => `<tr><td style="padding:6px 0;color:#6a625e;border-bottom:1px dashed #d8ccb4">${k}</td><td style="padding:6px 0;text-align:right;border-bottom:1px dashed #d8ccb4${strong ? ";font-size:18px;font-weight:800;color:#15803d" : ""}">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;border:2px solid #221a17;border-radius:12px;background:#fff">
<tr><td style="padding:12px 16px;background:#d7f75b;border-bottom:2px solid #221a17;border-radius:10px 10px 0 0"><b style="font-size:16px">BIÊN LAI HOÀN TIỀN</b><span style="float:right;font-weight:700">${receiptNo(rf.id)}</span></td></tr>
<tr><td style="padding:8px 16px 14px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">
${r("Đơn hàng", `#${esc(o.id)}`)}${r("Khách hàng", esc(o.name || ""))}${r("Số tiền hoàn", vnd(rf.amount), true)}
${r("Đã hoàn / đã thanh toán", `${vnd(rf.refunded)} / ${vnd(o.total)}`)}${r("Hoàn qua", esc(RF_METHOD[rf.method] || PAY[rf.method] || rf.method))}${destLine(rf) ? r("Hoàn về", esc(destLine(rf))) : ""}
${rf.provider_ref ? r("Mã giao dịch", `<b style="font-family:Consolas,monospace">${esc(rf.provider_ref)}</b>`) : ""}${r("Thời gian hoàn", vnTime(rf.completed_at))}
<tr><td style="padding:8px 0 0;color:#6a625e">Trạng thái</td><td style="padding:8px 0 0;text-align:right;font-weight:700;color:#15803d">✓ Hoàn tiền thành công</td></tr>
</table></td></tr></table>`;
}

export function buildEmail(job: Job, o: any, rf: Refund | null = null): { subject: string; html: string; text: string } {
  const [subject, head, sub] = copy(job, o, rf);
  const items: any[] = Array.isArray(o.items) ? o.items : [];
  const opt = (l: any) => [SIZE[l.o?.size] || "", l.o?.sugar || "", l.o?.ice || "", ...((l.o?.tops || []) as string[]).map((t) => TOPS[t] || t)].filter(Boolean).join(" · ");
  const rows = items.map((l) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eadfcb"><b>${esc(l.name || l.id)}</b> × ${Number(l.qty) || 1}${opt(l) ? `<br><span style="color:#6a625e;font-size:13px">${esc(opt(l))}</span>` : ""}</td><td style="padding:8px 0;border-bottom:1px solid #eadfcb;text-align:right;white-space:nowrap">${vnd((Number(l.price) || 0) * (Number(l.qty) || 1))}</td></tr>`).join("");
  const line = (k: string, v: string, strong = false) => `<tr><td style="padding:4px 0;color:#6a625e">${k}</td><td style="padding:4px 0;text-align:right${strong ? ";font-size:18px;font-weight:800;color:#c2410c" : ""}">${v}</td></tr>`;
  const where = o.ship === "table" ? `Bàn ${esc(o.table_no || "")}` : o.ship === "pickup" ? "Lấy tại cửa hàng" : esc(o.address || "");
  const link = `${SITE_URL}/order.html#track-${encodeURIComponent(o.id)}`;
  const html = `<!doctype html><html lang="vi"><body style="margin:0;background:#f4efe3;font-family:Arial,Helvetica,sans-serif;color:#221a17">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4efe3;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf7;border:2px solid #221a17;border-radius:16px;overflow:hidden">
<tr><td style="background:#221a17;color:#d7f75b;padding:16px 24px;font-size:20px;font-weight:800">LaCa Coffee</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 4px;color:#6a625e">Chào ${esc(job.to_name || "bạn")},</p>
<h1 style="margin:0 0 8px;font-size:22px">${esc(head)}</h1>
${sub ? `<p style="margin:0 0 16px">${sub}</p>` : ""}
${job.kind === "refund" && rf ? receiptHTML(rf, o) : ""}
<p style="margin:0 0 16px"><a href="${link}" style="display:inline-block;background:#d7f75b;color:#221a17;border:2px solid #221a17;border-radius:10px;padding:10px 18px;font-weight:700;text-decoration:none">Theo dõi đơn #${esc(o.id)}</a></p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">${rows}</table>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;margin-top:8px">
${line("Tạm tính", vnd(o.sub))}${Number(o.fee) ? line("Phí giao", vnd(o.fee)) : ""}${Number(o.disc) ? line("Giảm giá", "−" + vnd(o.disc)) : ""}${line("Tổng cộng", vnd(o.total), true)}
${line("Thanh toán", esc(PAY[o.pay] || o.pay))}${line("Nhận hàng", `${esc(SHIP[o.ship] || o.ship)}${where ? `<br><span style="color:#6a625e">${where}</span>` : ""}`)}
</table>
<p style="margin:20px 0 0;font-size:12px;color:#6a625e">Email tự động từ LaCa Coffee, vui lòng không trả lời. Cần hỗ trợ: hotline 1900 2232. Mở link theo dõi trên thiết bị bạn đã đặt hàng hoặc đăng nhập tài khoản.</p>
</td></tr></table></td></tr></table></body></html>`;
  const rtext = job.kind === "refund" && rf ? `BIÊN LAI HOÀN TIỀN ${receiptNo(rf.id)}\nĐơn hàng: #${o.id}\nSố tiền hoàn: ${vnd(rf.amount)}\nĐã hoàn / đã thanh toán: ${vnd(rf.refunded)} / ${vnd(o.total)}\nHoàn qua: ${RF_METHOD[rf.method] || rf.method}\n${destLine(rf) ? `Hoàn về: ${destLine(rf)}\n` : ""}${rf.provider_ref ? `Mã giao dịch: ${rf.provider_ref}\n` : ""}Thời gian hoàn: ${vnTime(rf.completed_at)}\nTrạng thái: Hoàn tiền thành công\n\n` : "";
  const text = `${head}\n${String(sub).replace(/<[^>]+>/g, "")}\n\n${rtext}${items.map((l) => `- ${l.name || l.id} x ${l.qty}: ${vnd((Number(l.price) || 0) * (Number(l.qty) || 1))}`).join("\n")}\nTổng cộng: ${vnd(o.total)}\nTheo dõi đơn: ${link}`;
  return { subject, html, text };
}

type Mail = { subject: string; html: string; text: string };

// ----- Email cho admin: gom các thông báo chưa đọc thành một email -----
type Notif = { id: number; order_id: string | null; kind: string; title: string; body: string | null; created_at: string };
const ADMIN_KIND: Record<string, [string, string, string]> = { // [biểu tượng, nhóm việc, tab trang admin]
  "admin:new_order": ["🧾", "Đơn mới", "orders"], "admin:cancel": ["❌", "Khách huỷ đơn", "orders"],
  "admin:return": ["⚠️", "Khách báo lỗi món", "returns"], "admin:refund": ["💸", "Hoàn tiền", "refunds"],
  "ship:failed": ["❗", "Giao không thành công", "orders"], "ship:released": ["↩️", "Tài xế trả đơn", "orders"],
};
export function buildAdminEmail(job: Job, list: Notif[]): Mail {
  const k = (n: Notif) => ADMIN_KIND[n.kind] ?? ["🔔", "Thông báo", "orders"];
  const url = (n: Notif) => `${SITE_URL}/admin.html#admin-${k(n)[2]}`;
  const count: Record<string, number> = {};
  list.forEach((n) => { count[k(n)[1]] = (count[k(n)[1]] || 0) + 1; });
  const sum = Object.entries(count).map(([g, c]) => `${c} ${g.toLowerCase()}`).join(", ");
  const subject = list.length === 1 ? `[LaCa] ${list[0].title}` : `[LaCa] ${list.length} việc cần xử lý: ${sum}`;
  const rows = list.map((n) => `<tr><td style="padding:10px 0;border-bottom:1px solid #eadfcb;width:30px;font-size:20px;vertical-align:top">${k(n)[0]}</td>
<td style="padding:10px 0;border-bottom:1px solid #eadfcb"><span style="font-size:12px;color:#6a625e">${esc(k(n)[1])} · ${esc(vnTime(n.created_at))}</span><br>
<a href="${url(n)}" style="color:#221a17;font-weight:700;text-decoration:none">${esc(n.title)}</a>${n.body ? `<br><span style="color:#6a625e;font-size:13px">${esc(n.body)}</span>` : ""}</td></tr>`).join("");
  const html = `<!doctype html><html lang="vi"><body style="margin:0;background:#f4efe3;font-family:Arial,Helvetica,sans-serif;color:#221a17">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4efe3;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf7;border:2px solid #221a17;border-radius:16px;overflow:hidden">
<tr><td style="background:#221a17;color:#d7f75b;padding:16px 24px;font-size:20px;font-weight:800">LaCa Coffee · Quản trị</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 4px;color:#6a625e">Chào ${esc(job.to_name || "bạn")},</p>
<h1 style="margin:0 0 8px;font-size:22px">Có ${list.length} việc đang chờ bạn xử lý</h1>
<p style="margin:0 0 12px">${esc(sum.charAt(0).toUpperCase() + sum.slice(1))}.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px">${rows}</table>
<p style="margin:18px 0 0"><a href="${SITE_URL}/admin.html#admin-orders" style="display:inline-block;background:#d7f75b;color:#221a17;border:2px solid #221a17;border-radius:10px;padding:10px 18px;font-weight:700;text-decoration:none">Mở trang quản trị</a></p>
<p style="margin:20px 0 0;font-size:12px;color:#6a625e">Email tự động gửi cho tài khoản quản trị khi có việc chưa xem trên trang admin quá 2 phút. Việc bạn đã bấm "Đã xem" sẽ không gửi email.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `Có ${list.length} việc đang chờ bạn xử lý (${sum}).\n\n${list.map((n) => `- [${k(n)[1]}] ${n.title}${n.body ? ` — ${n.body}` : ""} (${vnTime(n.created_at)})\n  ${url(n)}`).join("\n")}\n\nMở trang quản trị: ${SITE_URL}/admin.html#admin-orders`;
  return { subject, html, text };
}

// Gmail qua Apps Script: script chạy bằng tài khoản Gmail của chủ quán, gửi bằng MailApp (tài khoản thường ~100 người nhận / ngày)
async function sendGmail(job: Job, mail: Mail): Promise<string | null> {
  const r = await fetch(GMAIL_RELAY_URL, { // Apps Script trả 302 sang googleusercontent, fetch tự theo
    method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret: GMAIL_RELAY_SECRET, to: job.to_email, name: EMAIL_FROM_NAME, subject: mail.subject, html: mail.html, text: mail.text }),
  });
  const raw = await r.text();
  let body: any = {}; try { body = JSON.parse(raw); } catch { /* trang lỗi HTML của Google */ }
  if (!r.ok || !body?.ok) throw new Error(`Gmail relay ${r.status}: ${body?.error || raw.replace(/<[^>]+>/g, " ").trim().slice(0, 120) || "lỗi"}`);
  return body.id ?? null;
}
async function sendBrevo(job: Job, mail: Mail): Promise<string | null> {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO_API_KEY, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: EMAIL_FROM_NAME, email: EMAIL_FROM }, to: [{ email: job.to_email, name: job.to_name || undefined }],
      subject: mail.subject, htmlContent: mail.html, textContent: mail.text, tags: [job.kind === "admin_digest" ? "admin" : "order", job.kind] }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${body?.message || body?.code || "lỗi"}`);
  return body?.messageId ?? null;
}

// Email "refund" chỉ mang số tiền (job.note); tìm đúng khoản hoàn đã xong gần nhất có số tiền đó
async function refundFor(admin: any, job: Job): Promise<Refund | null> {
  const { data } = await admin.from("refunds").select("id, amount, method, provider_ref, completed_at, status, dest_type, dest_bank_name, dest_account, dest_name")
    .eq("order_id", job.order_id).eq("status", "COMPLETED").order("completed_at", { ascending: false });
  const list = (data ?? []) as any[];
  const f = list.find((x) => String(x.amount) === String(job.note ?? "")) ?? list[0];
  if (!f) return null;
  return { ...f, refunded: list.reduce((a, x) => a + (Number(x.amount) || 0), 0) };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE) return json({ error: "Thiếu cấu hình Supabase" }, 500);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  // chỉ database (pg_net) biết mã bí mật này
  const { data: cfg } = await admin.from("app_config").select("value").eq("key", "email_hook_secret").maybeSingle();
  if (!cfg?.value || !safeEqual(req.headers.get("x-hook-secret") ?? "", cfg.value)) return json({ error: "Unauthorized" }, 401);
  const useGmail = !!(GMAIL_RELAY_URL && GMAIL_RELAY_SECRET);
  if (!useGmail && (!BREVO_API_KEY || !EMAIL_FROM)) {
    console.error("send-order-email: chưa cấu hình GMAIL_RELAY_URL + GMAIL_RELAY_SECRET hoặc BREVO_API_KEY + EMAIL_FROM — email vẫn nằm trong hàng đợi");
    return json({ error: "Chưa cấu hình nơi gửi email" }, 500);
  }

  const { data: jobs, error } = await admin.rpc("email_claim", { p_limit: 20 });
  if (error) { console.error("send-order-email: email_claim", error.message); return json({ error: error.message }, 500); }
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const job of (jobs ?? []) as Job[]) {
    let mail: Mail | null = null;
    if (job.kind === "admin_digest") { // email cho admin: note = "12,13,15" (id thông báo)
      const ids = String(job.note ?? "").split(",").map(Number).filter((n) => n > 0);
      const { data: ns } = ids.length ? await admin.from("notifications").select("id, order_id, kind, title, body, created_at").in("id", ids).order("id") : { data: [] };
      if (ns?.length) mail = buildAdminEmail(job, ns as Notif[]);
    } else {
      const { data: o } = await admin.from("orders").select("*").eq("id", job.order_id).maybeSingle();
      if (o) mail = buildEmail(job, o, job.kind === "refund" ? await refundFor(admin, job) : null);
    }
    if (!mail) { await admin.from("email_outbox").update({ status: "SKIPPED", last_error: job.kind === "admin_digest" ? "Không còn thông báo" : "Không còn đơn" }).eq("id", job.id); out.skipped++; continue; }
    try {
      const providerId = useGmail ? await sendGmail(job, mail) : await sendBrevo(job, mail);
      await admin.from("email_outbox").update({ status: "SENT", sent_at: new Date().toISOString(), provider_id: providerId, last_error: null }).eq("id", job.id);
      out.sent++;
    } catch (err) {
      const msg = String((err as Error)?.message || err).slice(0, 300);
      console.error("send-order-email:", job.id, job.kind, msg);
      await admin.from("email_outbox").update({ status: "FAILED", last_error: msg }).eq("id", job.id);
      out.failed++;
    }
  }
  return json(out);
});
