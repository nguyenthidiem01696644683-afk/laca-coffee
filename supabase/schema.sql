-- LaCa Coffee · Supabase, đợt 1: tài khoản, đơn hàng, menu.
-- Cách chạy: Supabase → SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.

-- ========== 1. Bảng ==========
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  name text not null,
  cat text not null,
  price integer not null check (price >= 0),
  old integer check (old is null or old >= 0),
  stock integer not null default 0 check (stock >= 0),
  img text,
  tag text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key,                                   -- LACA-xxxxx, do web tạo
  user_id uuid references auth.users (id) on delete set null, -- null = khách không đăng nhập
  name text not null,
  phone text not null,
  email text,
  address text,
  ship text not null,
  pay text not null,
  voucher text,
  sub integer not null,
  fee integer not null default 0,
  disc integer not null default 0,
  total integer not null check (total >= 0),
  status text not null default 'confirmed' check (status in ('confirmed', 'making', 'shipping', 'done', 'cancel')),
  items jsonb not null,                                  -- [{ id, o: {size, sugar, ice, tops}, qty }]
  refund jsonb,
  cancel_reason text,
  cancel_note text,
  created_at timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_created_idx on public.orders (created_at desc);

-- ========== 2. Hồ sơ tự tạo khi có tài khoản mới ==========
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), coalesce(new.raw_user_meta_data ->> 'phone', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- tài khoản đã có trước khi chạy file này cũng có hồ sơ
insert into public.profiles (id, name, phone)
select id, coalesce(raw_user_meta_data ->> 'name', ''), coalesce(raw_user_meta_data ->> 'phone', '') from auth.users
on conflict (id) do nothing;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ========== 3. Row Level Security ==========
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;

-- quyền theo cột: khách không tự đổi được role, tổng tiền hay chủ đơn
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, phone) on public.profiles to authenticated;

revoke insert, update, delete on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;
grant update (price, old, stock, active, tag) on public.products to authenticated;

revoke update, delete on public.orders from anon, authenticated;
grant insert on public.orders to anon, authenticated;
grant select on public.orders to authenticated;
grant update (status, refund, cancel_reason, cancel_note) on public.orders to authenticated;

drop policy if exists "profiles: xem của mình hoặc admin" on public.profiles;
create policy "profiles: xem của mình hoặc admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles: sửa của mình" on public.profiles;
create policy "profiles: sửa của mình" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "products: ai cũng xem" on public.products;
create policy "products: ai cũng xem" on public.products for select to anon, authenticated using (true);
drop policy if exists "products: admin sửa" on public.products;
create policy "products: admin sửa" on public.products for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- đặt đơn: khách vãng lai hoặc chính chủ tài khoản, đơn mới luôn ở trạng thái 'confirmed'
drop policy if exists "orders: đặt đơn" on public.orders;
create policy "orders: đặt đơn" on public.orders for insert to anon, authenticated
  with check (status = 'confirmed' and (user_id is null or user_id = auth.uid()));
drop policy if exists "orders: xem của mình hoặc admin" on public.orders;
create policy "orders: xem của mình hoặc admin" on public.orders for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders: khách tự huỷ" on public.orders;
create policy "orders: khách tự huỷ" on public.orders for update to authenticated
  using (user_id = auth.uid() and status = 'confirmed') with check (status = 'cancel');
drop policy if exists "orders: admin cập nhật" on public.orders;
create policy "orders: admin cập nhật" on public.orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ========== 4. Menu ban đầu (lấy từ js/data.js) ==========
insert into public.products (id, name, cat, price, old, stock, img, tag) values
  ('muoi', 'Cà Phê Muối Neon', 'ca-phe', 39000, 45000, 40, 'ca-phe-muoi', 'Bán chạy'),
  ('bacxiu', 'Bạc Xỉu Sữa Dừa', 'ca-phe', 35000, null, 25, 'bac-xiu-dua', 'Giới hạn'),
  ('latte', 'Latte Hạt Dẻ Rang', 'ca-phe', 45000, null, 6, 'latte-muoi', null),
  ('ube', 'Matcha Ube Clouds', 'matcha', 49000, null, 30, 'matcha-ube', 'Được yêu thích'),
  ('mlatte', 'Matcha Latte Đá Mây', 'matcha', 42000, 49000, 18, 'matcha-latte', 'Phải thử'),
  ('doi', 'Matcha Đồi Mây', 'matcha', 52000, null, 8, 'hero-matcha', 'Mới'),
  ('tralai', 'Trà Lài Dâu Neon', 'tra', 45000, null, 22, 'tra-lai-dau', 'Mát lạnh'),
  ('xoai', 'Xoài Kem Mây', 'tra', 45000, null, 24, 'xoai-kem', 'Mới'),
  ('vietquat', 'Lemonade Việt Quất', 'tra', 42000, null, 20, 'lemonade-viet-quat', 'Mới'),
  ('lemodau', 'Lemonade Dâu Tây', 'tra', 39000, null, 20, 'lemonade-dau', 'Mới'),
  ('bacxiutt', 'Bạc Xỉu Đá Truyền Thống', 'ca-phe', 32000, null, 30, 'bac-xiu', null),
  ('camnd', 'Trà Cam Nhiệt Đới', 'tra', 45000, null, 24, 'cam-nhiet-doi', null),
  ('camdd', 'Mocktail Cam Đại Dương', 'tra', 49000, null, 18, 'cam-dai-duong', null),
  ('trachanh', 'Trà Chanh Mật Ong', 'tra', 32000, null, 40, 'tra-chanh', null),
  ('yakultcd', 'Yakult Chanh Dây', 'tra', 39000, null, 25, 'yakult-chanh-day', null),
  ('yakultdau', 'Yakult Dâu Tây', 'tra', 39000, null, 25, 'yakult-dau', null),
  ('sodadao', 'Soda Đào', 'tra', 39000, null, 20, 'soda-dao', null),
  ('duaxay', 'Dừa Đá Xay Hương Thảo', 'tra', 42000, null, 16, 'dua-xay', null),
  ('flan', 'Bánh Flan', 'banh', 35000, null, 12, 'banh-flan', null),
  ('crois', 'Croissant Trứng Chảy', 'banh', 35000, null, 5, 'croissant', null),
  ('mochi', 'Mochi Dâu Tây Neon', 'banh', 25000, null, 15, 'mochi-dau', 'Mới'),
  ('pancake', 'Bánh Trân Châu Sốt Kem', 'banh', 40000, null, 0, 'banh-tran-chau', null),
  ('cuondau', 'Bánh Cuộn Dâu Tây', 'banh', 39000, null, 12, 'cuon-dau', null),
  ('tarttrung', 'Bánh Tart Trứng', 'banh', 25000, null, 30, 'tart-trung', null),
  ('canele', 'Bánh Canelé', 'banh', 29000, null, 15, 'canele', null),
  ('tartkiwi', 'Tart Kiwi', 'banh', 35000, null, 14, 'tart-kiwi', null),
  ('macaron', 'Hộp Macaron Quái Vật (9 cái)', 'banh', 89000, null, 8, 'macaron', null),
  ('summer', 'Combo Summer Vibes', 'combo', 119000, 147000, 10, 'banner-art', '-20%'),
  ('sang', 'Combo Sáng Bừng', 'combo', 69000, 80000, 20, 'croissant', 'Kinh điển'),
  ('nganhoa', 'Ngàn Hoa Trao Nàng', 'mua-le', 45000, null, 30, 'tt-nganhoa', '20/10'),
  ('xoaicamsa', 'Trà Xoài Cam Sả', 'mua-le', 42000, null, 30, 'tt-xoaicamsa', '20/10'),
  ('hongtra', 'Hồng Trà Sen Nhài', 'mua-le', 42000, null, 30, 'tt-hongtra', '20/10'),
  ('hongngat', 'Hồng Ngát Hương', 'mua-le', 45000, null, 30, 'tt-hongngat', '20/10'),
  ('socola', 'Socola Bí Ngô', 'mua-le', 45000, null, 30, 'hw-socola', 'Halloween'),
  ('khoaimon', 'Trà Sữa Khoai Môn Đầu Lâu', 'mua-le', 49000, null, 30, 'hw-khoaimon', 'Halloween'),
  ('soda', 'Soda Phù Thuỷ', 'mua-le', 39000, null, 30, 'hw-soda', 'Halloween')
on conflict (id) do nothing;
