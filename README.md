# LaCa Coffee — website đồ án Thiết kế Web TMĐT

Website bán cà phê viết bằng **HTML, CSS và JavaScript thuần** (không framework, không cần cài đặt hay build).

## Cách chạy

**Cách 1:** bấm đúp `index.html`, trang sẽ mở bằng trình duyệt.

**Cách 2 (nên dùng khi sửa code):**

1. Mở thư mục này bằng VS Code (*File → Open Folder…*).
2. Mở tab *Extensions* (Ctrl + Shift + X), tìm và cài **Live Server** (tác giả Ritwick Dey).
3. Bấm chuột phải vào `index.html` → **Open with Live Server**. Mỗi lần lưu file, trang tự tải lại.

`index.html` là trang chủ. Mỗi trang khác là một file `.html` riêng (xem bảng bên dưới). Trang sự kiện riêng nằm ở `mua-le-hoi.html`.

Code hiện đang viết gọn, nhiều lệnh trên một dòng. Muốn dễ đọc hơn thì mở file rồi bấm **Shift + Alt + F** (Format Document). Có thể cài thêm tiện ích **Prettier** để format đẹp hơn.

Font chữ tải từ Google Fonts nên máy cần có mạng. Không có mạng thì trang vẫn chạy, chữ đổi sang font mặc định.

## Cấu trúc thư mục

Mỗi trang là một file HTML riêng, đi kèm CSS và JS riêng của trang đó:

| Trang | HTML | CSS riêng | JS riêng |
|---|---|---|---|
| Trang chủ | `index.html` | `home.css` | `home.js` |
| Menu | `menu.html` | `menu.css` | `menu.js`, `wheel.js` |
| Chi tiết món | `product.html` | `product.css` | `product.js` |
| Sự kiện & Ưu đãi | `deals.html` | `deals.css` | `deals.js`, `events.js`, `deal-tabs.js` |
| Về chúng tôi | `about.html` | `about.css` | (không cần) |
| Giỏ hàng | `cart.html` | `cart.css` | `cart.js` |
| Thanh toán | `checkout.html` | `checkout.css` | `checkout.js`, `payment.js` |
| Đơn hàng | `order.html` | `order.css` | `order.js` |
| Tài khoản | `account.html` | `account.css` | `account.js` (+ `order.js`, `events.js`) |
| Quản trị / Khu vực nhân viên | `admin.html` | `admin.css` | `admin.js` |
| Chính sách | `policy.html` | `policy.css` | `policies.js` |
| Không tìm thấy | `404.html` | (không cần) | (không cần) |
| Mùa Lễ Hội (bản riêng) | `mua-le-hoi.html` | `mua-le-hoi.css` | `mua-le-hoi.js` |

```
css/
  base.css            Dùng chung cho mọi trang: màu, chữ, nút, thẻ món, drawer, hộp thoại, giấy xé
  layout.css          Header (thanh chữ chạy, logo, menu, giỏ, tài khoản, menu điện thoại, ô tìm kiếm) và footer
  dark.css            Giao diện tối (nâu đen), dùng chung, luôn nạp cuối
  <trang>.css         CSS riêng của từng trang (bảng trên)
js/                   Nạp theo đúng thứ tự trong từng file .html, dùng chung biến với nhau
  icons.js            Bộ icon SVG + bộ lọc chữ, nạp ngay sau <body>                        (mọi trang)
  header.js           HTML của header, đặt đúng chỗ header trong trang                      (mọi trang)
  footer.js           HTML của footer, đặt đúng chỗ footer trong trang                      (mọi trang)
  dialogs.js          HTML các hộp thoại: chọn món nhanh, đăng nhập, so sánh, thanh dưới, toast (mọi trang)
  core.js             Hàm tiện ích: $, $$, money(), esc()…                                  (mọi trang)
  data.js             Dữ liệu: món, danh mục, mã giảm giá, chi nhánh, sự kiện               (mọi trang)
  store.js            Trạng thái S + save(): nơi duy nhất đọc/ghi dữ liệu                    (mọi trang)
  pricing.js          Tính tiền, áp mã                                                       (mọi trang)
  ui.js               Thẻ món, drawer chọn nhanh, so sánh, đếm ngược, khung tóm tắt đơn     (mọi trang)
  auth.js             Đăng nhập, đăng ký, hộp thoại tài khoản                                (mọi trang)
  router.js           Vẽ trang đang mở, mở đúng file .html cho các liên kết #…, SEO         (mọi trang)
  ux.js               Tìm kiếm, nút quay lại, breadcrumb, tab bar, xử lý lỗi, phím tắt      (mọi trang)
  theme.js            Giao diện sáng/tối                                                     (mọi trang)
  <trang>.js          JS riêng của từng trang (bảng trên)
img/                  Ảnh món và hoạ tiết (.webp)
```

Các file JS là script thường, không phải module, nên dùng chung biến với nhau. **Thứ tự nạp trong từng file `.html` là quan trọng:** file dùng chung trước, JS riêng của trang ở giữa, rồi `router.js`, `ux.js`, `theme.js`. Khi thêm file mới, đặt sau những file nó cần dùng.

Header và footer chỉ viết một lần: HTML ở `js/header.js`, `js/footer.js`, CSS ở `css/layout.css`. Sửa ở đó là đổi cho mọi trang. Mỗi trang chỉ có `<script src="js/header.js"></script>` (và `footer.js`) đặt đúng chỗ. Script chèn HTML vào ngay vị trí đó lúc trang đang tải, nên các script khác vẫn thấy header/footer như bình thường. Lý do không dùng file `.html` riêng: khi mở web bằng cách bấm đúp (`file://`), trình duyệt chặn việc một trang nạp file HTML khác.

Các hộp thoại dùng chung cũng vậy: drawer chọn món nhanh, hộp đăng nhập, bảng so sánh, khay so sánh, thanh dưới trên điện thoại và thông báo nhỏ đều nằm trong `js/dialogs.js`. Thẻ `<script src="js/dialogs.js"></script>` đặt ngay sau `</main>`.

Như vậy mỗi file `.html` chỉ còn phần `<head>` và nội dung riêng của trang đó (bên trong `<main>`).

Icon thì chỉ cần sửa một chỗ: `js/icons.js`. Thêm một `<symbol id="i-ten" viewBox="0 0 24 24">…</symbol>` vào đó rồi dùng `<svg class="ico"><use href="#i-ten"/></svg>` trong HTML hoặc `ico('ten')` trong JS. Riêng `deals.html` có thêm 5 hình sự kiện (`ev-...`) nằm ngay trong trang, và `mua-le-hoi.html` có bộ icon riêng.

## Chuyển trang

Liên kết trong HTML trỏ thẳng tới file (`menu.html`, `product.html#ca-phe-muoi-neon`, `policy.html#chinh-sach-bao-mat`). Các liên kết do JS tạo vẫn dùng dạng `#địa-chỉ` (ví dụ `#cart`, `#tra-lai-dau`). `router.js` vẽ ngay tại chỗ nếu địa chỉ thuộc trang đang mở, còn nếu thuộc trang khác thì mở file `.html` tương ứng. Vì vậy địa chỉ cũ như `index.html#menu` vẫn dùng được (tự chuyển sang `menu.html`), và nút Back của trình duyệt vẫn hoạt động.

## Dữ liệu và phạm vi demo

- Giỏ hàng, đơn hàng, tài khoản, mã đã lưu và tích ly được lưu trong **localStorage** của trình duyệt. Mỗi máy và mỗi trình duyệt có dữ liệu riêng.
- Muốn bắt đầu lại từ đầu: mở DevTools (F12) → *Application* → *Local Storage* → xoá khoá `laca-site-v2`.
- Thanh toán QR và đăng nhập Google/Apple chỉ là **mô phỏng**, không chuyển tiền thật.

## Chuyển sang backend Supabase (sau này)

1. Thêm thư viện vào mọi file `.html`, trước `js/core.js`:
   ```html
   <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
   ```
2. Chỉ sửa `js/store.js`: phần đọc dữ liệu lúc mở trang và hàm `save()` chuyển sang gọi Supabase. Các file giao diện giữ nguyên.
3. **Bật Row Level Security (RLS)** cho mọi bảng. Khoá `anon key` nằm trong code trình duyệt là bình thường, nhưng thiếu RLS thì ai cũng đọc và sửa được dữ liệu của người khác.
4. Đăng nhập thật dùng Supabase Auth. Thanh toán thật cần cổng thanh toán riêng (VNPay, MoMo…), Supabase không xử lý tiền.

## Đưa website lên mạng bằng Firebase Hosting

Website (HTML/CSS/JS) chạy trên Firebase Hosting. Dữ liệu sau này dùng Supabase (mục trên). Hai file cấu hình đã có sẵn trong thư mục:

- `firebase.json`: lấy cả thư mục này làm website. Bỏ qua `README.md`, các file ẩn và thư mục ảnh gốc `img/ảnh nước uống` (ảnh gốc nặng, web chỉ dùng bản `.webp` đã nén). `404.html` tự được dùng khi gõ sai địa chỉ.
- `.firebaserc`: mã dự án Firebase, hiện ghi `laca---coffee`.

**Lần đầu (làm một lần):**

1. Vào https://console.firebase.google.com → **Create a project** → đặt tên `LaCa - Coffee`.
   - Ngay dưới ô tên, Firebase hiện **mã dự án** (Project ID), ví dụ `laca-coffee` hoặc `laca-coffee-1a2b3`.
   - Nếu mã khác `laca-coffee`, mở file `.firebaserc` và sửa cho đúng.
   - Google Analytics có thể tắt. Không cần nâng gói trả phí.
2. Cài **Node.js** bản LTS từ https://nodejs.org (bấm Next tới hết).
3. Trong VS Code mở **Terminal → New Terminal** rồi chạy lần lượt:
   ```
   npm install -g firebase-tools
   firebase login
   ```
   `firebase login` mở trình duyệt để bạn đăng nhập đúng tài khoản Google vừa tạo dự án.

**Mỗi lần muốn cập nhật website:**

```
firebase deploy --only hosting
```

Xong, terminal in ra link dạng `https://laca---coffee.web.app`. Mở link là thấy website.

Lỗi thường gặp:
- `firebase : ... running scripts is disabled` (PowerShell chặn lệnh): chạy một lần `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, chọn `Y`, rồi chạy lại.
- `Invalid project id` hoặc `Failed to get Firebase project`: mã trong `.firebaserc` chưa đúng với mã dự án trên Firebase.
- Dữ liệu (giỏ hàng, tài khoản…) vẫn lưu trên trình duyệt từng người cho tới khi nối Supabase. Mỗi máy mở link sẽ thấy dữ liệu riêng của máy đó.

## Dữ liệu trên Supabase (đợt 1: tài khoản, đơn hàng, menu)

`js/cloud.js` nối web với Supabase. Mọi trang nạp thư viện `supabase-js` từ CDN rồi tới `js/cloud.js`.
- **Có kết nối:** đăng nhập bằng email, đơn hàng, giá/tồn kho món, trang quản trị dùng dữ liệu thật.
- **Không có mạng hoặc Supabase lỗi:** web tự chạy như cũ bằng dữ liệu trên trình duyệt.

| Phần | Lưu ở đâu |
|---|---|
| Tài khoản đăng ký bằng **email** | Supabase Auth + bảng `profiles` (tên, SĐT, quyền) |
| Tài khoản đăng ký bằng **số điện thoại** | Vẫn trên trình duyệt (đăng nhập bằng SMS cần dịch vụ trả phí) |
| Đơn hàng | Bảng `orders`. Khách vãng lai cũng lưu được, nhưng chỉ chủ tài khoản và admin xem được |
| Giá, giá gốc, tồn kho, ẩn/hiện món | Bảng `products`. Tên, mô tả, ảnh vẫn ở `js/data.js` |
| Giỏ hàng, yêu thích, gu, điểm/tích ly, giao diện sáng/tối | Vẫn trên trình duyệt (đợt 2) |

**Cài đặt một lần:**

1. Supabase → **SQL Editor** → **New query** → dán toàn bộ `supabase/schema.sql` → **Run**.
   - Lệnh này tạo bảng, quy tắc bảo mật (RLS) và 36 món ban đầu.
   - Chạy lại nhiều lần vẫn an toàn, không mất dữ liệu.
2. **Authentication → Sign In / Providers → Email**: tắt **Confirm email** để đăng ký xong dùng được ngay khi demo. Nếu để bật, khách phải bấm link trong email trước khi đăng nhập.
3. Tạo tài khoản quản lý:
   - **Authentication → Users → Add user → Create new user**: email `admin@laca.vn`, mật khẩu `laca2026`, tick **Auto Confirm User**.
   - Sau đó vào SQL Editor chạy `supabase/admin.sql`. Kết quả phải ra 1 dòng `role = admin`.
4. `firebase deploy --only hosting` để đưa bản mới lên.

**Kiểm tra nhanh sau khi deploy:**
- Đăng ký một tài khoản bằng email, đặt một đơn → **Table Editor → orders** có dòng mới.
- Đăng nhập `admin@laca.vn` rồi mở `admin.html` → dòng chú thích bảng ghi "Đơn thật trên Supabase".
- **Table Editor → products** đổi giá một món → tải lại trang Menu thấy giá mới.
- Có lỗi thì mở F12 → Console, tìm dòng bắt đầu bằng `[cloud]` và gửi cho người hỗ trợ.

**Bảo mật đã có trong `schema.sql`:**
- Khách không tự đổi được quyền (`role`), tổng tiền hay chủ đơn hàng.
- Khách chỉ xem và chỉ huỷ được đơn của mình, khi đơn còn ở trạng thái "đã xác nhận".
- Chỉ admin xem được mọi đơn, sửa được giá/tồn kho và trạng thái đơn.
- Khoá `anon` trong `js/cloud.js` được phép công khai. **Không bao giờ** dán khoá `service_role` vào code.

**Giới hạn của đợt 1:**
- Tổng tiền do trình duyệt tính (đủ cho demo). Bán thật cần tính lại trên máy chủ.
- Khách vãng lai huỷ đơn thì chỉ đổi trên máy họ.
- Admin chưa có nút đổi trạng thái đơn trên web, đổi trong Table Editor.


## Thanh toán online và vòng đời đơn hàng (OLM)

### File SQL (SQL Editor → Run, theo thứ tự; chạy lại nhiều lần vẫn an toàn)
1. `supabase/sepay-payment.sql`: cột thanh toán, bảng `payment_transactions`, nhật ký IPN `payment_webhook_events`, hàm `sepay_apply_ipn`, tự huỷ đơn quá hạn (`pg_cron`).
2. `supabase/olm-level2.sql`: lịch sử trạng thái đơn + kiểm soát chuyển trạng thái, điểm LACA/tem tính ở máy chủ, trả hàng/hoàn tiền, hàm `momo_apply_ipn`.
3. `supabase/sepay-vietqr.sql`: mã thanh toán `DHxxxxxxxx`, hàm `sepay_bank_apply` cho webhook biến động số dư.
4. `supabase/cod-va-the.sql`: COD với thanh toán `UNPAID` → tự `PAID` khi đơn "Đã giao"; lựa chọn Thẻ qua MoMo (`momo_card`).
5. `supabase/olm-level3.sql`: kiểm tài khoản nhận VietQR, trạng thái "Hoàn tất" và "Giao không thành công", đổi món (làm lại món), thông báo cho khách, đối soát thanh toán.
6. `supabase/ton-kho-an-toan.sql`: chống bán quá tồn kho khi nhiều khách đặt cùng lúc. Trigger khoá dòng sản phẩm (`FOR UPDATE`, theo thứ tự mã món để tránh deadlock) rồi kiểm số tồn mới nhất; thiếu hàng thì cả đơn bị huỷ và khách nhận thông báo "Vừa có khách đặt trước bạn: … chỉ còn N ly".
7. `supabase/giu-cho-va-email.sql`: mỗi số điện thoại tối đa 2 đơn online chờ thanh toán (chống giam kho); hàng đợi email `email_outbox` + Edge Function `send-order-email` gửi email xác nhận / trạng thái đơn qua Brevo.
8. `supabase/khoa-tao-don.sql` (chạy sau cùng): bỏ quyền tự tạo đơn từ trình duyệt. Mọi đơn của khách đều do Edge Function `create-sepay-payment` tạo (tự tính giá), nên khách không thể tự INSERT đơn với tổng tiền tự đặt; admin vẫn tạo đơn tại quầy.
9. `supabase/bien-lai-hoan-tien.sql`: biên lai hoàn tiền. Admin xác nhận hoàn qua chuyển khoản / MoMo phải nhập mã giao dịch (database kiểm, đơn tiền mặt thì không cần); khách nhận email biên lai (mã HT-000123, số tiền, phương thức, mã giao dịch, thời gian) và xem / in / lưu PDF biên lai ở trang theo dõi đơn.
10. `supabase/shipper.sql`: **app tài xế LaCa Driver** (`shipper.html`, mô phỏng kiểu Be / ShopeeFood). Admin cấp quyền **Shipper** cho một tài khoản (Khách hàng → Sửa → Quyền). Shipper mở `shipper.html` trên điện thoại, đăng nhập, bật **Sẵn sàng**: đơn giao tận nơi mới tự hiện kèm chuông (Realtime), ai bấm **Nhận đơn** trước người đó giao → **Đã lấy hàng** (đơn sang Đang giao) → **Đã giao** (COD tự Đã thanh toán) hoặc **Giao không thành công**. Admin nhận thông báo ở chuông, cột **Giao hàng** hiện tài xế và bước hiện tại, nút **Theo dõi** mở bản đồ mô phỏng (`js/shipmap.js`, không dùng GPS); khách thấy tài xế và bản đồ ở trang theo dõi đơn. File này thay bản "Link shipper" cũ (tự gỡ nếu đã chạy).
11. `supabase/thong-bao-admin.sql`: **popup "Có thay đổi mới"** giữa màn hình trang admin cho việc cần xử lý: đơn mới (COD/tại quầy ngay khi đặt, đơn online khi đã nhận tiền), khách huỷ đơn, khách báo lỗi món, khoản cần hoàn tiền, shipper nhận / trả đơn / giao không thành công. Nhiều việc gom vào một danh sách, có chuông và tiêu đề tab nhấp nháy; popup chỉ tắt khi bấm **Đã xem** (lưu đã đọc trên máy chủ, tải lại trang vẫn còn việc chưa xem) và không cắt ngang khi admin đang mở hộp thoại khác.
12. `supabase/hoan-ca-don.sql`: **báo lỗi đơn xử lý cả đơn + bắt buộc ảnh**. Khách không chọn từng món nữa (hoàn theo giá 1 món bỏ qua giảm giá của đơn, dễ hoàn trùng): chọn **Hoàn tiền cả đơn** (số tiền = số đã trả còn chưa hoàn, máy chủ tự tính, admin không sửa) hoặc **Làm lại cả đơn**, kèm 1–3 ảnh món lỗi. Ảnh lưu ở bucket riêng tư `return-photos` (Supabase Storage), chỉ admin xem qua nút **Xem ảnh**. Mỗi đơn chỉ xử lý một lần (bị từ chối thì gửi lại được).
13. `supabase/tai-khoan-hoan-tien.sql` (chạy **sau** bước 12): **khách khai nơi nhận tiền hoàn**. SePay không cho biết tài khoản người chuyển, nên khi chọn "Hoàn tiền cả đơn" khách phải chọn nhận qua **tài khoản ngân hàng** (ngân hàng + số tài khoản + tên IN HOA không dấu), **ví MoMo** (số điện thoại) hoặc **tiền mặt tại cửa hàng** (chỉ đơn COD). Khoản hoàn tự tạo khi huỷ đơn đã trả tiền có nút **Cung cấp tài khoản nhận hoàn tiền** trên trang theo dõi đơn (đổi được khi khoản hoàn còn chờ). Tab **Hoàn tiền** của admin hiện cột **Hoàn về** và nút **Mã QR chuyển tiền** (VietQR điền sẵn số tiền, nội dung). Biên lai web và email có dòng **Hoàn về** (số tài khoản che còn 4 số cuối). Sau khi chạy SQL: `firebase deploy --only hosting` và `supabase functions deploy send-order-email`.
14. `supabase/hoan-tien-sandbox.sql` (chạy **sau** bước 13): **hoàn tiền tự động cho đơn thanh toán thử nghiệm** (SePay sandbox, MoMo test, thẻ ATM qua MoMo test), mô phỏng API hoàn tiền của cổng thanh toán. Khách báo lỗi đơn sandbox không cần khai tài khoản; admin bấm **Duyệt** là khoản hoàn tự hoàn tất với mã `SANDBOX-…`, khách nhận thông báo + biên lai ghi rõ **Mô phỏng**. Đơn sandbox đã trả tiền bị huỷ cũng tự hoàn. Đơn VietQR (tiền thật) và COD giữ quy trình cũ (admin chuyển tiền rồi nhập mã giao dịch; admin không được nhập mã `SANDBOX-`). Sau khi chạy SQL: `firebase deploy --only hosting` và deploy lại `send-order-email`.
15. `supabase/huy-don-cho-thanh-toan.sql` (chạy **sau** bước 14): khách bấm **Hủy giao dịch** ở trang SePay / MoMo, cổng báo lỗi, hoặc relay MoMo không tạo được giao dịch → web huỷ **ngay** đơn đang chờ (hàm `customer_cancel_pending`, chỉ chủ đơn, chỉ đơn PENDING): kho được trả lại, không còn chiếm suất "2 đơn chờ thanh toán", không phải chờ hộp "Đang xác nhận thanh toán" ~70 giây. Đơn đã PAID thì không bị đụng tới. Sau khi chạy SQL: `firebase deploy --only hosting`.
16. `supabase/chi-tai-xe-giao-hang.sql` (chạy **sau** bước 15): đơn **đã có tài xế nhận** thì **chỉ tài xế** cập nhật Đang giao / Đã giao / Giao không thành công trong app LaCa Driver; admin đổi thay → database từ chối. Tài xế có thêm nút **Giao lại** và **Trả đơn cho cửa hàng** khi giao không thành công; admin **Gỡ tài xế** được cả lúc giao không thành công, rồi tự giao lại hoặc huỷ. Đơn không có tài xế (quán tự giao, tự lấy, tại bàn) admin cập nhật như cũ.
17. `supabase/duyet-hoan-tien.sql` (chạy **sau** bước 16): nút **Duyệt hoàn tiền** ở tab Trả hàng làm trong **một bước**: duyệt yêu cầu + ghi nhận đã hoàn + gửi biên lai (hàm `admin_approve_refund`). Đơn cổng thử nghiệm: tự hoàn về nguồn (mô phỏng). Đơn tiền thật: hộp thoại hiện sẵn mã VietQR tới tài khoản khách khai, admin quét để chuyển rồi dán mã giao dịch (thiếu mã thì không duyệt gì). Đơn COD hoàn tiền mặt không cần mã. Tab Hoàn tiền gộp "Mã QR chuyển tiền" + "Đã hoàn tiền" thành một nút **Hoàn tiền**. Sau khi chạy 2 file SQL: `firebase deploy --only hosting`.
18. `supabase/so-du-laca.sql` (chạy **sau** bước 17): **Số dư LaCa** (tín dụng cửa hàng, không phải ví điện tử: chỉ dùng mua hàng tại LaCa, không rút tiền mặt). Bảng `wallets` + sổ cái `wallet_ledger` (chỉ thêm dòng, không sửa / xoá; số dư = tổng sổ, không bao giờ âm). Khách có tài khoản chọn nhận tiền hoàn vào **"Số dư LaCa · nhận ngay"** → admin bấm **Duyệt hoàn tiền** là tiền vào số dư ngay, có biên lai (mã `SODU-…`). Ở trang thanh toán có lựa chọn thứ 6 **Số dư LaCa**: máy chủ khoá dòng ví, đủ tiền mới trừ, đơn **PAID ngay**; đơn trả bằng số dư bị huỷ / hoàn thì tiền tự về lại số dư. Trang tài khoản có mục **Số dư LaCa** (số dư + lịch sử); admin xem / điều chỉnh tay ở tab **Khách hàng → Số dư** (bắt buộc lý do). Sau khi chạy SQL: `firebase deploy --only hosting`, `npx supabase functions deploy create-sepay-payment --project-ref <project>` (không thêm `--no-verify-jwt`, function này bật Verify JWT) và deploy lại `send-order-email --no-verify-jwt`.
19. `supabase/email-admin.sql` (chạy **sau** bước 18): **email cho admin** khi có việc cần xử lý mà admin không mở trang quản trị. Mỗi phút pg_cron gom các thông báo quan trọng **chưa đọc quá 2 phút** (đơn mới, khách huỷ, báo lỗi món, khoản hoàn tiền, giao không thành công, tài xế trả đơn) thành **một email "Có N việc cần xử lý"** gửi tới email đăng nhập của từng tài khoản admin, qua cùng hàng đợi `email_outbox` và Gmail / Brevo như email khách. Việc đã bấm "Đã xem" trên trang admin thì không gửi. Chống spam: mỗi admin tối đa 1 email / 10 phút, cả quán tối đa 40 email admin / ngày. Tắt / chỉnh trong bảng `app_config` (các khoá `admin_email_*`). Sau khi chạy SQL: deploy lại `npx supabase functions deploy send-order-email --no-verify-jwt --project-ref <project>`. Thử ngay: `select public.admin_email_digest();`.
20. `supabase/telegram-admin.sql` (chạy **sau** bước 19): **báo admin qua bot Telegram**, gần như tức thì, kể cả khi không mở trang admin. Trước khi chạy: tạo bot bằng @BotFather, lưu `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` (nhiều người: các id cách nhau bằng dấu phẩy, hoặc id nhóm Telegram) vào **Supabase Secrets** (không đưa token vào code / Git). Mỗi thông báo admin (đơn mới, khách huỷ, báo lỗi đơn, hoàn tiền, tài xế nhận / lấy hàng / đã giao / giao không thành công / trả đơn) được đưa vào hàng đợi `telegram_outbox` (nhiều admin cùng một việc chỉ 1 tin), database gọi Edge Function `notify-telegram` qua pg_net, function gửi tin kèm nút "Mở trang quản trị"; lỗi thì thử lại mỗi 5 phút, tối đa 3 lần. Deploy: `npx supabase functions deploy notify-telegram --no-verify-jwt --project-ref <project>`. Thử: chạy câu `insert into public.telegram_outbox …` ở cuối file SQL. Tắt / chọn loại việc: các khoá `telegram_*` trong `app_config`.
21. `supabase/chat-support.sql` (chạy **sau** bước 20): **chăm sóc khách hàng: AI chatbox + live chat + trả lời qua Telegram + tab "Hỗ trợ khách" trong admin**. Hướng dẫn đầy đủ ở mục [Chăm sóc khách hàng (bước 21)](#chăm-sóc-khách-hàng-bước-21) cuối file.

### 5 phương thức thanh toán (theo OLM)
| Phương thức | `orders.pay` | Cách xác nhận thanh toán |
| --- | --- | --- |
| Chuyển khoản ngân hàng (VietQR) | `sepay_qr` | Webhook biến động số dư SePay |
| Payment Gateway (SePay) | `sepay_sandbox` | IPN `ORDER_PAID` |
| Ví điện tử (MoMo) | `momo_sandbox` | IPN MoMo (`captureWallet`, quét bằng app MoMo Test) |
| Thẻ ATM nội địa (qua MoMo) | `momo_card` | IPN MoMo (`payWithATM`) |
| COD | `cod` | `UNPAID` khi đặt, tự `PAID` khi admin chuyển đơn sang "Đã giao" |

Secret tuỳ chọn: `MOMO_REQUEST_TYPE` (mặc định `captureWallet`), `MOMO_CARD_REQUEST_TYPE` (mặc định `payWithATM`).

### Edge Functions
| Function | Việc | Verify JWT |
| --- | --- | --- |
| `create-sepay-payment` | Tạo đơn PENDING cho SePay **hoặc MoMo** (theo `body.pay`), tự tính giá, lưu giá từng món | Bật |
| `get-sepay-payment-status` | Trang checkout hỏi trạng thái sau khi khách quay về (cả SePay và MoMo) | Bật |
| `sepay-webhook` | Nhận IPN SePay, kiểm `X-Secret-Key` | **Tắt** |
| `momo-ipn` | Nhận IPN MoMo, kiểm chữ ký HMAC-SHA256 (và kết quả mô phỏng khi `MOMO_MODE=mock`) | **Tắt** |
| `sepay-bank-webhook` | Nhận webhook biến động số dư SePay (VietQR), kiểm `Authorization: Apikey` và tài khoản nhận = `SEPAY_QR_ACCOUNT` | **Tắt** |

### Secrets
- `SITE_URL` = `https://laca---coffee.web.app/checkout.html`
- SePay: `SEPAY_MERCHANT_ID`, `SEPAY_SECRET_KEY`, `SEPAY_IPN_SECRET`
- VietQR: `SEPAY_QR_BANK` (mã ngân hàng theo VietQR, VD `MB`), `SEPAY_QR_ACCOUNT` (số tài khoản nhận), `SEPAY_QR_NAME` (tên chủ tài khoản), `SEPAY_WEBHOOK_API_KEY` (API Key đặt khi tạo webhook trên SePay)
- MoMo: `MOMO_MODE` = `relay` (khuyên dùng) hoặc `mock`, vì máy chủ test MoMo trả 403 cho IP Supabase:
  - `relay`: Supabase tạo đơn + ký request; web gửi request đã ký qua `tools/momo-relay.js` chạy trên máy (mạng VN) tới MoMo → trang MoMo thật, quét bằng app MoMo Test; IPN vẫn về `momo-ipn`. Chạy `node tools/momo-relay.js` và mở trình duyệt trên cùng máy.
  - `mock`: không gọi MoMo, kết quả mô phỏng qua `momo-ipn`.
- MoMo Sandbox: `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` (lấy ở tài khoản test của MoMo Business).
  Tuỳ chọn: `MOMO_REQUEST_TYPE` = `payWithMethod` (mặc định: QR app MoMo UAT + thẻ ATM test) hoặc `captureWallet` (chỉ QR ví).

Không đưa `SUPABASE_SERVICE_ROLE_KEY` hay bất kỳ secret nào ở trên vào frontend, Git hoặc file ZIP công khai.

### Luồng thanh toán
1. Checkout gọi `create-sepay-payment` với `pay = sepay_sandbox | momo_sandbox`.
2. Backend tính giá, voucher, phí giao; tạo đơn `PENDING` + `payment_transactions`; giữ tồn kho.
3. SePay: frontend POST form đã ký sang SePay. MoMo: frontend chuyển sang `payUrl` của MoMo.
4. Cổng thanh toán gọi IPN (`sepay-webhook` / `momo-ipn`) → hàm SQL đối chiếu số tiền, chống xử lý trùng, đổi đơn sang `PAID`.
5. Khách quay về `checkout.html`, frontend gọi `get-sepay-payment-status`; chỉ khi `PAID` mới xoá giỏ hàng.
6. Quá 10 phút chưa trả: đơn chuyển `EXPIRED`, huỷ, trả tồn kho. Tiền về sau khi huỷ: hệ thống tự tạo khoản hoàn tiền.

### Luồng VietQR + webhook biến động số dư
1. Checkout gọi `create-sepay-payment` với `pay = sepay_qr` → đơn `PENDING` (giữ 15 phút) với mã `DHxxxxxxxx`.
2. Trang hiện ảnh VietQR (img.vietqr.io) có sẵn số tiền + nội dung; khách quét bằng app ngân hàng bất kỳ.
3. Tiền vào tài khoản → SePay gửi webhook tới `sepay-bank-webhook` (header `Authorization: Apikey ...`).
4. `sepay_bank_apply`: chỉ nhận `transferType = in`, `accountNumber` (hoặc `subAccount`) phải đúng `SEPAY_QR_ACCOUNT` (sai thì ghi `wrong_account`, đơn không đổi), tách mã `DH\d{8}` bằng regex, kiểm `transferAmount >= total`, chống trùng theo `id` → `PAID`.
5. Trang QR hỏi trạng thái mỗi 2 giây; `PAID` thì tự chuyển sang hoá đơn.
6. Test không cần tiền thật: SePay Test mode → giả lập giao dịch tiền vào với đúng số tiền và nội dung mã đơn.

### Vòng đời đơn hàng (olm-level2.sql)
- **Chuyển trạng thái hợp lệ:** `confirmed → making | shipping | done | cancel`, `making → shipping | done | cancel`, `shipping → done | cancel`; `done`, `cancel` là trạng thái cuối. Đơn online chưa `PAID` không chuyển sang pha/giao được.
- **Lịch sử:** mọi thay đổi `status` / `payment_status` ghi vào `order_status_history` (ai làm: khách, khách lẻ, admin, hệ thống). Admin xem bằng nút "Lịch sử" ở mục Đơn hàng.
- **Điểm LACA và tem:** máy chủ cộng khi đơn online `PAID` hoặc đơn COD `done`; trừ lại khi huỷ hoặc hoàn tiền; mã LY10 kiểm đủ 9 tem. Sổ điểm ở `loyalty_ledger`; khách không sửa được `profiles.points/stamps`.
- **Trả hàng / hoàn tiền:** khách báo món lỗi trong 24 giờ sau khi nhận (trang Theo dõi đơn) → admin duyệt ở mục "Trả hàng" (nhập số tiền) → khoản hoàn ở mục "Hoàn tiền" → bấm "Đã hoàn tiền". Sandbox không chuyển tiền thật; admin xác nhận thủ công.

### Vòng đời đơn hàng mức 3 (olm-level3.sql)
- **Máy trạng thái đầy đủ:** `confirmed → making → shipping → done → completed`; `shipping → delivery_failed → shipping` (giao lại) hoặc `→ cancel`. `completed` và `cancel` là trạng thái cuối.
- **Đã giao ≠ Hoàn tất (DELIVERED ≠ COMPLETED):** đơn `done` chờ khách bấm **"Đã nhận món"** ở trang Theo dõi đơn (RPC `confirm_received`, khách lẻ xác minh bằng số điện thoại), hoặc tự `completed` sau 24 giờ (`auto_complete_orders`, `pg_cron` mỗi giờ, job `laca-auto-complete`). Đơn đang có yêu cầu báo lỗi chưa xử lý thì chưa hoàn tất được. Admin bấm "Hoàn tất" ở mục Đơn hàng.
- **Giao không thành công:** admin bấm "Giao thất bại" (bắt buộc ghi lý do) → khách thấy lý do; sau đó "Giao lại" hoặc "Huỷ đơn". Huỷ đơn COD: giao dịch tiền mặt `VOIDED`, trả tồn kho; đơn đã trả online thì tự tạo khoản hoàn tiền.
- **Đổi món (Exchange):** khi báo lỗi, khách chọn "Làm lại món" hoặc "Hoàn tiền". Admin bấm **"Làm lại món"** ở mục Trả hàng → tạo đơn mới `<mã đơn>-R<số yêu cầu>` giá 0đ (`pay = exchange`, `exchange_of` = đơn gốc) gồm đúng các món lỗi, giữ size/đường/đá/topping và địa chỉ, trừ tồn kho, không cộng điểm/tem; yêu cầu chuyển `EXCHANGED`, không có khoản hoàn tiền.
- **Thông báo cho khách:** bảng `notifications`, tự tạo khi đơn đổi trạng thái, thanh toán thành công/hết hạn, yêu cầu được duyệt/từ chối/làm lại, hoàn tiền xong (không báo những việc khách tự làm). Chuông trên header (tài khoản thành viên) cập nhật theo thời gian thực; bấm vào để mở đơn.
- **Đối soát (Automated reconciliation):** mục **Đối soát** trong trang admin gọi `admin_reconciliation(30)`: bảng tổng hợp theo cổng (tổng tiền đơn, tiền thực nhận, đã hoàn, thực thu) và danh sách chênh lệch: chuyển thiếu/dư, thanh toán 2 lần, tiền về sau khi huỷ, sai tài khoản nhận, không có mã đơn / không khớp đơn, đơn PAID thiếu giao dịch, kẹt PENDING quá hạn, hoàn tiền quá 24 giờ hoặc lỗi, COD đã giao chưa ghi thu tiền. Xử lý xong bấm "Đã xử lý" (lưu ở `reconciliation_resolved`).

### Trải nghiệm mua hàng (đối chiếu Baymard)
- **Giỏ hàng theo tài khoản:** giỏ lưu trong `profiles.data.cart` kèm thời điểm sửa `cartAt`; bản sửa sau cùng thắng. Đăng nhập lần đầu trên một máy thì gộp giỏ khách lẻ với giỏ tài khoản (cùng dòng lấy số lượng lớn hơn). Quay lại tab thì tự lấy giỏ mới nhất. Đăng xuất thì xoá giỏ khỏi máy (giỏ vẫn còn trên tài khoản).
- **Chống giam kho:** trigger `order_pending_limit` (khoá theo số điện thoại bằng `pg_advisory_xact_lock`) chặn đơn online thứ 3 đang chờ thanh toán của cùng một số; web báo rõ mã đơn và giờ hết hạn. COD không bị giới hạn.
- **Tạo niềm tin ở bước thanh toán:** khối `trustHTML()` trong `js/checkout.js`: các cổng thanh toán, cam kết không lưu thẻ, chính sách đổi trả 24 giờ (khớp với trang Chính sách đã sửa).
- **Email đơn hàng:** xác nhận đơn (COD ngay khi đặt, online khi có tiền), đang giao / sẵn sàng, giao không thành công, đã giao, bị huỷ, đã hoàn tiền. Cài đặt:
  1. Tạo tài khoản Brevo (miễn phí 300 email/ngày) → **Senders** → thêm và xác minh email người gửi → **SMTP & API → API Keys** → tạo key.
  2. Supabase → Edge Functions → Secrets: `BREVO_API_KEY`, `EMAIL_FROM` (email đã xác minh).
  3. `npx supabase functions deploy send-order-email --no-verify-jwt --project-ref olokivnwaldbubjzvzau`
  4. Chạy `supabase/giu-cho-va-email.sql` (tự bật `pg_net`, tạo mã bí mật trong bảng `app_config`). Nhật ký gửi xem ở bảng `email_outbox`.

## Chăm sóc khách hàng (bước 21)

Chatbox nổi góc dưới bên phải mọi trang khách. **Trợ lý AI (Google Gemini)** trả lời trước bằng dữ liệu thật của LaCa; khi cần, hội thoại **chuyển cho nhân viên**. Nhân viên trả lời ở tab **Hỗ trợ khách** trong trang admin hoặc **ngay trong Telegram**. Mọi tin nằm trên Supabase; Telegram chỉ là kênh nhận và trả lời.

### File của bước 21
| File | Vai trò |
|---|---|
| `supabase/chat-support.sql` | Bảng `conversations`, `messages`, `chatbot_knowledge` (kiến thức mẫu), `admin_assignments`, `telegram_processed_updates`, `telegram_message_map`; RLS; realtime; hàm `chat_*` (cho Edge Function) và `admin_chat_*` (cho admin) |
| `supabase/functions/chat/index.ts` | Edge Function: cửa duy nhất để khách đọc/gửi tin, gọi AI, chuyển nhân viên, báo Telegram, chống spam |
| `supabase/functions/telegram-webhook/index.ts` | Edge Function: nhận tin nhân viên gửi cho bot, ghi vào `messages` |
| `supabase/functions/_shared/ai.ts` | Module AI tách riêng (Gemini; đổi sang OpenAI bằng Secret `AI_PROVIDER=openai`) |
| `supabase/functions/_shared/telegram.ts` | Gửi tin Telegram + ghi nhớ tin nào thuộc hội thoại nào |
| `js/chat.js`, `css/chat.css` | Chatbox khách (gắn vào 11 trang khách bằng 1 dòng `<script src="js/chat.js">`) |
| `js/admin-chat.js`, `css/admin-chat.css` | Tab **Hỗ trợ khách** + mục **Kiến thức AI** trong `admin.html` (không sửa `admin.js`) |

### Luồng hoạt động
1. Khách mở chatbox (không cần đăng nhập). Tin đầu tiên tạo hội thoại; khách vãng lai nhận **mã bí mật** lưu ở trình duyệt (database chỉ lưu bản băm SHA-256), khách đăng nhập thì hội thoại gắn `user_id`. Tải lại trang hoặc quay lại sau vẫn thấy lịch sử; chat trước rồi đăng nhập thì hội thoại tự gắn vào tài khoản.
2. Mỗi tin khách: function `chat` lưu tin → kiểm tra câu cần nhân viên (gặp nhân viên, khiếu nại, món lỗi / đổ vỡ / giao sai, hoàn tiền, sự cố thanh toán) → nếu không thì gọi AI với **menu và giá đọc trực tiếp từ bảng `products`**, kiến thức trong `chatbot_knowledge`, và **đơn của chính khách** (chỉ khi đã đăng nhập).
3. AI tự thấy không đủ dữ liệu, AI lỗi, hoặc chưa có API key → **chuyển nhân viên**: hội thoại `waiting_admin`, tắt AI, báo khách, gửi tin Telegram, hiện cam ở tab Hỗ trợ khách.
4. Nhân viên trả lời (admin hoặc Telegram) → hội thoại `human_active`, **AI không trả lời xen vào**. Bấm "Hoàn tất" (hoặc `/xong` trong Telegram) để bật lại AI.
5. Realtime: trang admin nghe `postgres_changes` theo RLS; chatbox khách nghe kênh broadcast riêng của hội thoại (chỉ báo "có tin mới", không chứa nội dung) rồi gọi function lấy tin. Mất kết nối thì tự tải lại khi có mạng / quay lại tab; khung chat đang mở còn kiểm tra mỗi 15 giây.

**Chống trả lời trùng:** hàm `chat_post_ai` khoá dòng hội thoại, chỉ ghi câu trả lời AI khi hội thoại vẫn ở chế độ AI và khách chưa gửi tin mới hơn; `chat_handoff` chỉ báo Telegram một lần.
**Bảo mật:** khách không đọc/ghi thẳng bảng chat; function tự tìm hội thoại theo JWT hoặc mã bí mật (không tin `conversation_id` từ trình duyệt). Giới hạn 6 tin/phút, 60 tin/giờ mỗi hội thoại, 8 hội thoại khách vãng lai mới/giờ mỗi IP, tối đa 1000 ký tự/tin. Lỗi kỹ thuật không hiện cho khách.

### Biến môi trường (Supabase → Edge Functions → Secrets)
| Secret | Bắt buộc | Ghi chú |
|---|---|---|
| `GEMINI_API_KEY` | Có (để AI chạy) | Lấy ở aistudio.google.com → Get API key. Chưa có thì mọi câu hỏi chuyển nhân viên |
| `GEMINI_MODEL` | Không | Mặc định `gemini-3.8-flash`. Báo lỗi model thì đặt tên model đang có trong AI Studio |
| `AI_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_MODEL` | Không | Chỉ khi đổi sang OpenAI |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Đã có (bước 20) | Dùng chung bot thông báo đơn |
| `TELEGRAM_ADMIN_IDS` | Có | Telegram **user ID** được phép trả lời khách, nhiều người: `111,222` |
| `TELEGRAM_WEBHOOK_SECRET` | Có | Chuỗi ngẫu nhiên tự đặt (chữ, số, `_`, `-`), dùng lại khi gọi `setWebhook` |
| `SITE_URL` | Không | Mặc định `https://laca---coffee.web.app` (nút "Mở tab Hỗ trợ khách" trong Telegram) |

Không đưa các giá trị này vào code, Git, slide hay tin nhắn chat.

### Cài đặt
1. **SQL:** SQL Editor → dán `supabase/chat-support.sql` → Run.
2. **Gemini:** aistudio.google.com → đăng nhập Google → **Get API key** → **Create API key** → dán vào Secret `GEMINI_API_KEY`.
3. **Deploy 2 function** (thư mục `_shared` tự được đóng gói kèm):
   ```
   npx supabase functions deploy chat --no-verify-jwt --project-ref olokivnwaldbubjzvzau
   npx supabase functions deploy telegram-webhook --no-verify-jwt --project-ref olokivnwaldbubjzvzau
   ```
4. **Telegram user ID:** mở chat riêng với bot, gõ `/start` (sau bước 6 bot sẽ trả lời kèm user ID). Trước khi bật webhook có thể xem ID ở trường `"from":{"id": …}` trong `https://api.telegram.org/bot<TOKEN>/getUpdates` (mở trên trình duyệt của bạn, không gửi link này cho ai). Chat riêng thì chat id = user id. Lưu vào Secret `TELEGRAM_ADMIN_IDS`.
5. **Mã bí mật webhook:** tạo chuỗi ngẫu nhiên, ví dụ chạy `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`, lưu vào Secret `TELEGRAM_WEBHOOK_SECRET`.
6. **Bật webhook** (gõ trên máy của bạn, thay `<TOKEN>` và `<SECRET>`):
   ```
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d "url=https://olokivnwaldbubjzvzau.supabase.co/functions/v1/telegram-webhook" -d "secret_token=<SECRET>" -d "allowed_updates=[\"message\"]"
   ```
   Kiểm tra: `https://api.telegram.org/bot<TOKEN>/getWebhookInfo` phải có `url` đúng và không có `last_error_message`. Bật webhook rồi thì `getUpdates` không dùng được nữa (bình thường).
7. **Realtime cho khách:** chatbox dùng kênh broadcast công khai có tên ngẫu nhiên. Nếu dự án tắt truy cập công khai cho Realtime (Realtime → Settings), chat vẫn chạy nhưng tin mới chỉ cập nhật mỗi 15 giây.
8. `firebase deploy --only hosting` → mở web, Ctrl + F5.

### Nhân viên trả lời trong Telegram
- **Reply** vào tin bot báo (🙋 khách cần hỗ trợ / 💬 tin khách) rồi gõ nội dung → khách nhận ngay.
- `/tl <mã> nội dung` · `/xong <mã>` (hoàn tất, bật lại AI) · `/dong <mã>` (đóng hẳn) · `/ai <mã>` (trả cho AI). Mã là 8 ký tự sau `#` trong tin báo; khi Reply thì không cần mã.
- Người không có trong `TELEGRAM_ADMIN_IDS` bị từ chối; Telegram gửi lại cùng một update cũng không lưu trùng.

### Kiểm thử nhanh (đối chiếu tiêu chí nghiệm thu)
| # | Làm gì | Kết quả đúng |
|---|---|---|
| 1–2 | Tab ẩn danh, mở chatbox, hỏi "Cà phê muối giá bao nhiêu?" | Không cần đăng nhập; dòng mới trong bảng `messages` |
| 3–4 | Hỏi giá, hỏi món tạm hết, hỏi "đơn của tôi tới đâu rồi" khi chưa đăng nhập | Giá đúng bảng `products`; món hết báo tạm hết; không bịa trạng thái đơn |
| 5–6 | Gõ "cho mình gặp nhân viên" | Khách thấy thông báo chuyển; Telegram nhận 🙋 kèm mã; tab Hỗ trợ khách hiện "Chờ NV" |
| 7 | Reply tin 🙋 trong Telegram | Tin hiện ở chatbox khách và tab admin, ghi "qua Telegram" |
| 8–9 | Trả lời ở tab admin, khách nhắn tiếp | Khách nhận ngay; AI không chen vào |
| 10–11 | Tải lại trang; mở tab ẩn danh khác | Trang cũ còn lịch sử; tab khác không thấy hội thoại |
| 12 | Nhờ người khác Reply tin bot | Bot từ chối, không có tin nào tới khách |
| 13 | Xoá tạm `GEMINI_API_KEY` rồi nhắn | Tin vẫn lưu, hội thoại chuyển nhân viên |
| 14 | Đặt hàng, xem đơn, admin các tab cũ | Hoạt động như trước |

**Phần chạy ngay sau khi làm các bước trên:** chatbox, lưu tin, live chat với admin, chuyển nhân viên, phân quyền. **Phần cần bạn cấu hình:** `GEMINI_API_KEY` (AI), `TELEGRAM_ADMIN_IDS` + `TELEGRAM_WEBHOOK_SECRET` + `setWebhook` (trả lời qua Telegram).
