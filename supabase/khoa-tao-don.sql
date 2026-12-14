-- LaCa Coffee · Khoá đường tạo đơn trực tiếp từ trình duyệt
-- Chạy SAU tất cả các file SQL khác (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- Vấn đề: policy "orders: đặt đơn" (từ cod-va-the.sql) chỉ chặn các phương thức đang dùng
-- (sepay_qr, sepay_sandbox, momo_sandbox, momo_card, cod). Một người dùng ẩn danh vẫn có thể
-- tự INSERT đơn với phương thức cũ (zalo, card, qr…) và TỔNG TIỀN TỰ ĐẶT, ví dụ 5 ly giá 1.000đ.
--
-- Hiện nay mọi đơn của khách đều do Edge Function create-sepay-payment tạo (dùng service role,
-- tự tính giá từ bảng products), nên trình duyệt không cần quyền INSERT vào bảng orders nữa.
-- Admin vẫn tạo đơn tại quầy qua policy "orders: admin thêm" (admin-crud.sql); đơn "làm lại món"
-- do hàm security definer admin_exchange_return tạo, không bị ảnh hưởng.

drop policy if exists "orders: đặt đơn" on public.orders;

-- Chỉ admin được INSERT trực tiếp vào orders (giữ lại dù admin-crud.sql chưa chạy)
drop policy if exists "orders: admin thêm" on public.orders;
create policy "orders: admin thêm" on public.orders for insert to authenticated
  with check (public.is_admin());

-- Khách ẩn danh không cần quyền ghi bảng orders
revoke insert on public.orders from anon;
