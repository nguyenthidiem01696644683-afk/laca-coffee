/**
 * LaCa Coffee · Gửi email đơn hàng bằng Gmail của chủ quán (Google Apps Script).
 *
 * Edge Function send-order-email gọi Web app này qua HTTPS (POST JSON) với một mã bí mật.
 * Script kiểm mã bí mật rồi gửi email bằng MailApp, người gửi là tài khoản Gmail đã triển khai script.
 * Giới hạn của Google: tài khoản Gmail thường gửi được khoảng 100 người nhận mỗi ngày.
 *
 * Cài đặt (làm một lần):
 *  1. Vào https://script.google.com → Dự án mới → dán toàn bộ file này vào Code.gs → Lưu.
 *  2. Cài đặt dự án (biểu tượng bánh răng) → Thuộc tính tập lệnh (Script Properties) → Thêm:
 *        RELAY_SECRET = một chuỗi bí mật dài (đặt giống secret GMAIL_RELAY_SECRET trên Supabase)
 *  3. Chọn hàm testSend → Chạy → cấp quyền gửi email → kiểm tra hộp thư của bạn.
 *  4. Triển khai → Tùy chọn triển khai mới → Loại: Ứng dụng web
 *        Thực thi dưới dạng: Tôi (Me) · Người có quyền truy cập: Bất kỳ ai (Anyone)
 *     → Triển khai → sao chép URL dạng https://script.google.com/macros/s/…/exec
 *  5. Trên máy: npx supabase secrets set GMAIL_RELAY_URL=<URL> GMAIL_RELAY_SECRET=<chuỗi bí mật> --project-ref olokivnwaldbubjzvzau
 *     rồi deploy lại: npx supabase functions deploy send-order-email --no-verify-jwt --project-ref olokivnwaldbubjzvzau
 * Sửa script sau này: Triển khai → Quản lý triển khai → sửa (bút chì) → Phiên bản: Phiên bản mới → Triển khai (URL giữ nguyên).
 */

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = PropertiesService.getScriptProperties().getProperty('RELAY_SECRET') || '';
    if (!secret || req.secret !== secret) return reply_({ ok: false, error: 'Unauthorized' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.to || '')) return reply_({ ok: false, error: 'Email người nhận không hợp lệ' });
    if (!req.subject || !(req.html || req.text)) return reply_({ ok: false, error: 'Thiếu tiêu đề hoặc nội dung' });
    if (MailApp.getRemainingDailyQuota() < 1) return reply_({ ok: false, error: 'Hết hạn mức gửi email trong ngày của Gmail' });

    MailApp.sendEmail({
      to: req.to,
      subject: String(req.subject).slice(0, 250),
      htmlBody: req.html || '',
      body: req.text || '',
      name: req.name || 'LaCa Coffee',
    });
    return reply_({ ok: true, id: 'gmail-' + new Date().getTime(), remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply_({ ok: false, error: String((err && err.message) || err).slice(0, 200) });
  }
}

// Mở URL Web app bằng trình duyệt để xem script còn chạy không (không gửi gì)
function doGet() {
  return reply_({ ok: true, service: 'LaCa Gmail relay', remaining: MailApp.getRemainingDailyQuota() });
}

// Chạy thử trong trình soạn thảo: gửi một email tới chính tài khoản đang dùng
function testSend() {
  var me = Session.getActiveUser().getEmail();
  MailApp.sendEmail({ to: me, subject: 'LaCa Coffee · thử gửi email', htmlBody: '<b>Gửi email bằng Apps Script đã chạy.</b>', name: 'LaCa Coffee' });
  Logger.log('Đã gửi tới ' + me + ' · còn ' + MailApp.getRemainingDailyQuota() + ' lượt hôm nay');
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
