-- Sự kiện mùa lễ quản lý trên trang Admin (mục "Sự kiện")
-- Chạy 1 lần trong Supabase → SQL Editor. Chạy lại cũng không sao (không ghi đè sự kiện đã sửa).
-- Cần chạy admin-crud.sql trước (hàm public.is_admin()).

create table if not exists public.events (
  id text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  name text not null,                          -- tên ngắn trên tab: "Halloween"
  title text not null default '',              -- chủ đề: "Đêm hội bí ngô"
  start_date date not null,
  end_date date not null,                      -- món và mã bán tới 23:59 ngày này
  color text not null default 'pink' check (color in ('pink', 'orange', 'lime', 'blue')),
  tag text not null default '',                -- nhãn nhỏ trên ảnh bìa
  h1 text not null default '',                 -- tiêu đề lớn, *chữ* được tô màu
  lead text not null default '',
  img text not null default '',
  cap text not null default '',                -- chú thích dưới ảnh
  badge text not null default '',              -- huy hiệu tròn, | = xuống dòng
  dishes text not null default '',             -- mã món, cách nhau dấu phẩy
  codes text not null default '',              -- mã voucher, cách nhau dấu phẩy
  rules text not null default '',              -- mỗi dòng "Tiêu đề: nội dung"; trống = giữ thể lệ có sẵn trong js/data.js
  active boolean not null default true,        -- false = hiện "Sắp công bố"
  created_at timestamptz not null default now(),
  constraint "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu" check (end_date >= start_date)
);
alter table public.events enable row level security;
grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;
drop policy if exists "events: ai cũng xem" on public.events;
create policy "events: ai cũng xem" on public.events for select to anon, authenticated using (true);
drop policy if exists "events: admin quản lý" on public.events;
create policy "events: admin quản lý" on public.events for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.events (id, name, title, start_date, end_date, color, tag, h1, lead, img, cap, badge, dishes, codes, active) values
  ('2010', '20/10', 'Tri ân phái đẹp', '2026-10-01', '2026-10-20', 'pink', 'Phụ nữ Việt Nam 20/10', 'Tặng nàng *một ly hồng*',
   'Bốn món mới chỉ có trong mùa 20/10, kèm thiệp viết tay miễn phí. Hoá đơn tại quán từ 100.000đ còn được tự tay trang trí một chiếc ly thuỷ tinh mang về.',
   'tt-nganhoa', 'Ngàn hoa trao nàng', 'Thiệp|miễn phí', 'nganhoa, xoaicamsa, hongtra, hongngat, lemodau, tralai', 'NANG20, HOATANG', true),
  ('halloween', 'Halloween', 'Đêm hội bí ngô', '2026-10-25', '2026-10-31', 'orange', 'Halloween 25 – 31/10', 'Đêm hội *bí ngô*',
   'Socola bí ngô, trà sữa đầu lâu, soda phù thuỷ. Hoá trang tới quán là có topping miễn phí, đi nhóm 4 người còn được thêm 1 ly.',
   'hw-khoaimon', 'Cho kẹo hay bị ghẹo?', 'Hoá trang|free topping', 'socola, khoaimon, soda', 'BOO31, TRICK3, HOATRANG', true),
  ('noel', 'Giáng sinh', 'Sắp công bố', '2026-12-20', '2026-12-25', 'lime', '', '', '', '', '', '', '', '', false)
on conflict (id) do nothing;
