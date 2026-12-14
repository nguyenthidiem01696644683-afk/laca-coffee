/* Trang chính sách */
'use strict';

/* ================= POLICIES (template content for the coursework; legal review needed before going live) ================= */
const POLICY = [
  ['thong-tin', 'Thông tin doanh nghiệp', `<p>Website LaCa Coffee do <b>Công ty TNHH LaCa Coffee Việt Nam</b> sở hữu và vận hành. Thông tin dưới đây là dữ liệu mẫu cho đồ án.</p>
    <table class="policy__table"><tbody>
      <tr><th>Tên doanh nghiệp</th><td>Công ty TNHH LaCa Coffee Việt Nam</td></tr>
      <tr><th>Mã số doanh nghiệp</th><td>0312 345 678, cấp ngày 12/03/2024 tại Sở Kế hoạch và Đầu tư TP. Hồ Chí Minh</td></tr>
      <tr><th>Trụ sở</th><td>120/4 Trần Hưng Đạo, P. Phạm Ngũ Lão, Quận 1, TP. Hồ Chí Minh</td></tr>
      <tr><th>Điện thoại · Email</th><td>1900 2232 · hotro@laca.vn</td></tr>
      <tr><th>Người đại diện</th><td>Nguyễn Minh Triết — Giám đốc</td></tr>
      <tr><th>Thông báo website TMĐT</th><td>Cần thực hiện trên online.gov.vn theo Nghị định 52/2013/NĐ-CP (sửa đổi bởi Nghị định 85/2021/NĐ-CP) trước khi bán hàng. Sau khi được xác nhận, gắn logo “Đã thông báo Bộ Công Thương” ở chân trang.</td></tr>
    </tbody></table>`],
  ['giao-nhan', 'Giao nhận & kiểm hàng', `<h2>Hình thức nhận hàng</h2><ul><li><b>Giao tận nơi:</b> Hoả tốc 30 phút (25.000đ) hoặc Tiêu chuẩn 60 phút (15.000đ) trong bán kính 5 km quanh chi nhánh.</li><li><b>Tự đến lấy:</b> miễn phí, chọn chi nhánh và giờ lấy khi thanh toán. Đồ uống được giữ tối đa 30 phút sau giờ hẹn.</li></ul>
    <h2>Kiểm tra khi nhận</h2><p>Bạn được kiểm tra đúng món, đúng số lượng, niêm phong ly trước khi nhận. Nếu sai hoặc đổ vỡ, từ chối nhận hoặc chụp ảnh gửi hotline trong 30 phút để được pha lại miễn phí.</p>
    <h2>Giờ phục vụ</h2><p>7:00 – 22:00 mỗi ngày (chi nhánh Phú Nhuận tới 1:00). Đơn đặt ngoài giờ sẽ được hẹn giao/lấy vào khung giờ mở cửa gần nhất.</p>`],
  ['doi-tra', 'Đổi trả & hoàn tiền', `<h2>Khi nào được đổi món</h2><ul><li>Pha sai công thức, sai size, sai mức đường/đá so với đơn.</li><li>Đồ uống bị đổ, vỡ niêm phong hoặc có dị vật khi nhận.</li><li>Giao trễ quá 30 phút so với thời gian dự kiến.</li><li><b>Món mới:</b> không hợp gu, đổi sang ly khác cùng giá hoặc thấp hơn (báo trong 30 phút, mỗi đơn 1 ly).</li></ul>
    <h2>Cách yêu cầu</h2><ol><li>Trong vòng <b>24 giờ</b> sau khi nhận, mở trang Theo dõi đơn và bấm <b>Báo lỗi món</b> (hoặc gọi hotline 1900 2232).</li><li>Chọn món bị lỗi, lý do và cách xử lý bạn muốn: <b>làm lại món</b> (pha và giao lại miễn phí) hoặc <b>hoàn tiền</b>.</li><li>LaCa xem xét và phản hồi trong giờ làm việc; kết quả hiện ngay trong đơn hàng và qua email.</li><li>Sau khi bạn bấm <b>Đã nhận món</b>, hoặc quá 24 giờ, đơn được hoàn tất và không gửi yêu cầu được nữa.</li></ol>
    <h2>Hoàn tiền</h2><p>Ví MoMo, chuyển khoản VietQR và cổng SePay: hoàn trong 1–3 ngày làm việc. Thẻ ATM nội địa: 3–7 ngày làm việc tuỳ ngân hàng. Đơn tiền mặt (COD): hoàn tại cửa hàng hoặc qua chuyển khoản. Đơn đã thanh toán mà bị huỷ (hết hàng, giao không thành công) được hoàn đủ tự động.</p>
    <p class="policy__updated">Đồ uống pha chế là thực phẩm dùng ngay nên không áp dụng đổi trả vì lý do đổi ý.</p>`],
  ['thanh-toan', 'Thanh toán', `<p>LaCa chấp nhận: chuyển khoản VietQR (qua SePay), cổng thanh toán SePay, ví MoMo, thẻ ATM nội địa (Napas, qua MoMo) và tiền mặt khi nhận hàng (COD).</p>
    <ul><li>Thông tin thẻ được nhập trực tiếp trên trang của cổng thanh toán; LaCa không nhận và không lưu số thẻ.</li><li>Đơn thanh toán online được giữ món trong 10–15 phút; quá hạn chưa thanh toán thì đơn tự huỷ. Mỗi số điện thoại có tối đa 2 đơn đang chờ thanh toán cùng lúc.</li><li>Giá hiển thị đã gồm VAT. Email xác nhận và cập nhật trạng thái đơn được gửi tới email bạn nhập khi đặt hàng.</li><li>Đơn thanh toán không thành công sẽ không bị trừ tiền; giỏ hàng được giữ nguyên để bạn thử lại.</li></ul>`],
  ['bao-mat', 'Bảo mật thông tin', `<p>LaCa xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.</p>
    <h2>Dữ liệu thu thập</h2><ul><li>Họ tên, số điện thoại, email, địa chỉ giao hàng — để giao đơn và chăm sóc khách hàng.</li><li>Lịch sử đơn, món yêu thích, gu uống — chỉ khi bạn có tài khoản, để gợi ý món.</li></ul>
    <h2>Cam kết</h2><ul><li>Không bán hoặc chia sẻ dữ liệu cho bên thứ ba ngoài đối tác giao hàng và thanh toán cần cho đơn của bạn.</li><li>Bạn có quyền xem, sửa, xoá dữ liệu hoặc rút lại đồng ý bất kỳ lúc nào qua hotro@laca.vn.</li><li>Mật khẩu được mã hoá một chiều; nhân viên LaCa không xem được.</li></ul>`],
  ['dieu-khoan', 'Điều khoản sử dụng', `<p>Khi sử dụng website LaCa Coffee, bạn đồng ý với các điều khoản sau.</p>
    <ol><li><b>Đặt hàng:</b> đơn được xác nhận khi bạn nhận thông báo “Đơn hàng đã được xác nhận”. LaCa có thể huỷ đơn nếu món hết hàng và sẽ hoàn tiền đầy đủ.</li><li><b>Giá và khuyến mãi:</b> áp dụng theo thời điểm đặt hàng; mỗi đơn dùng một mã giảm giá.</li><li><b>Tài khoản:</b> bạn chịu trách nhiệm giữ bí mật mật khẩu. Không bắt buộc có tài khoản để mua hàng.</li><li><b>Nội dung:</b> hình ảnh, logo, nội dung thuộc quyền sở hữu của LaCa.</li><li><b>Giải quyết tranh chấp:</b> ưu tiên thương lượng qua hotline; áp dụng pháp luật Việt Nam, bao gồm Luật Bảo vệ quyền lợi người tiêu dùng 2023.</li></ol>`],
];
function renderPolicy(tab) {
  const cur = POLICY.find((x) => x[0] === tab) || POLICY[0];
  document.title = `${cur[1]} · LaCa Coffee`;
  $('#policy-root').innerHTML = `<nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Trang chủ</a>${SEP}<span>Chính sách</span>${SEP}<span aria-current="page">${cur[1]}</span></nav>
    <div class="policy" data-phi="Mục lục : Nội dung = 1 : φ³"><nav class="snav" aria-label="Chính sách">${POLICY.map(([k, t]) => `<a href="#chinh-sach-${k}"${k === cur[0] ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
      <article class="policy__body"><h1 class="h-page">${cur[1]}</h1>${cur[2]}<p class="policy__updated">Cập nhật: 30/09/2026 · Nội dung mẫu cho đồ án, cần rà soát pháp lý trước khi áp dụng.</p></article></div>`;
}
