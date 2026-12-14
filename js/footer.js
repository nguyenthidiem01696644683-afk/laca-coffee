/* Footer (thực đơn, hỗ trợ khách hàng, cửa hàng, thông tin doanh nghiệp): dùng chung cho mọi trang.
 * Thẻ <script src="js/footer.js"> đặt đúng chỗ phần này trong trang; nó chèn HTML vào ngay vị trí đó lúc trang đang tải
 * (trước khi các script khác chạy) rồi tự xoá thẻ script, nên trang giống hệt như khi viết HTML trực tiếp.
 * Sửa footer ở đây là đổi cho tất cả các trang. */
'use strict';
(() => {
  const me = document.currentScript;
  me.insertAdjacentHTML('beforebegin', `<footer class="footer">
  <div class="wrap">
    <div class="footer__grid">
      <div>
        <div class="footer__brand"><span>LaCa</span>Coffee</div>
        <p>Tái định nghĩa văn hóa cà phê đường phố Sài Gòn với phong cách Neon Street-Pop rực rỡ, đậm đà bản sắc Gen Z.</p>
        <div class="social">
          <a href="https://facebook.com" aria-label="Facebook"><svg class="ico"><use href="#i-fb"/></svg></a>
          <a href="https://instagram.com" aria-label="Instagram"><svg class="ico"><use href="#i-ig"/></svg></a>
          <a href="https://youtube.com" aria-label="YouTube"><svg class="ico"><use href="#i-yt"/></svg></a>
          <a href="https://tiktok.com" aria-label="TikTok"><svg class="ico"><use href="#i-music"/></svg></a>
        </div>
      </div>
      <div><h3>Thực đơn</h3><ul><li><a href="menu.html#menu-ca-phe">Cà phê</a></li><li><a href="menu.html#menu-matcha">Matcha</a></li><li><a href="menu.html#menu-tra">Trà trái cây</a></li><li><a href="menu.html#menu-banh">Bánh ngọt</a></li><li><a href="menu.html#menu-combo">Combo tiết kiệm</a></li></ul></div>
      <div><h3>Hỗ trợ khách hàng</h3><ul><li><a href="policy.html#chinh-sach-giao-nhan">Giao nhận &amp; kiểm hàng</a></li><li><a href="policy.html#chinh-sach-doi-tra">Đổi trả &amp; hoàn tiền</a></li><li><a href="policy.html#chinh-sach-thanh-toan">Thanh toán</a></li><li><a href="policy.html#chinh-sach-bao-mat">Bảo mật thông tin</a></li><li><a href="policy.html#chinh-sach-dieu-khoan">Điều khoản sử dụng</a></li></ul></div>
      <div><h3>Hệ thống cửa hàng</h3><ul><li><svg class="ico"><use href="#i-pin"/></svg><span>120/4 Trần Hưng Đạo, Quận 1 · 28 Quốc Hương, TP. Thủ Đức · 211 Phan Xích Long, Phú Nhuận</span></li><li><svg class="ico"><use href="#i-clock"/></svg><span>Mở cửa 7:00 – 22:00 (Phú Nhuận tới 1:00)</span></li><li><svg class="ico"><use href="#i-phone"/></svg><span>Hotline 1900 2232 · hotro@laca.vn</span></li></ul></div>
    </div>
    <div class="footer__legal">
      <p><b>Công ty TNHH LaCa Coffee Việt Nam</b> · Mã số doanh nghiệp: 0312 345 678, cấp ngày 12/03/2024 tại Sở Kế hoạch và Đầu tư TP. Hồ Chí Minh · Địa chỉ: 120/4 Trần Hưng Đạo, P. Phạm Ngũ Lão, Quận 1, TP. Hồ Chí Minh · Điện thoại: 1900 2232 · Email: hotro@laca.vn</p>
      <p class="footer__note"><b>Bản demo đồ án:</b> đơn hàng, mã giảm giá, mã giữ chỗ và tài khoản chỉ lưu trên trình duyệt của bạn; thanh toán QR là mô phỏng, không chuyển tiền thật. Đăng nhập Google chạy thật qua Supabase.</p>
      <p class="footer__note">Thông tin doanh nghiệp là dữ liệu mẫu cho đồ án. Khi vận hành thật, thay bằng thông tin trên giấy chứng nhận đăng ký doanh nghiệp và gắn logo “Đã thông báo Bộ Công Thương” sau khi được xác nhận trên online.gov.vn.</p>
      <a class="footer__more" href="policy.html#chinh-sach-thong-tin">Xem thông tin doanh nghiệp</a>
    </div>
    <div class="footer__base"><span>© 2026 LaCa Coffee. Tất cả quyền được bảo lưu.</span><span><a href="policy.html#chinh-sach-dieu-khoan">Điều khoản</a> • <a href="policy.html#chinh-sach-bao-mat">Bảo mật</a> • <button class="a11y-open" type="button" data-a11y>Hỗ trợ truy cập</button> • <button class="phi-toggle" type="button" id="phi-toggle" aria-pressed="false">Hiện lưới tỷ lệ vàng</button></span></div>
  </div>
</footer>`);
  me.remove();
})();
