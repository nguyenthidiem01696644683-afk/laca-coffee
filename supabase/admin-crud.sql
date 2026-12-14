-- LaCa Coffee · Supabase, đợt 2: trang quản trị thêm / sửa / xoá
-- (sản phẩm, đơn hàng, voucher, khách hàng, đánh giá).
-- Cách chạy: chạy schema.sql trước (đã chạy rồi thì thôi), sau đó SQL Editor → New query → dán file này → Run.
-- Chạy lại nhiều lần vẫn an toàn.

-- ========== 1. Sản phẩm: admin thêm, sửa đủ thông tin, xoá ==========
alter table public.products add column if not exists description text;
grant insert, delete on public.products to authenticated;
grant update (name, cat, price, old, stock, img, tag, active, description) on public.products to authenticated;
-- is_drink / is_new (olm-level2.sql): cấp quyền nếu cột đã có
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'is_new') then
    grant update (is_drink, is_new) on public.products to authenticated;
  end if;
end $$;
drop policy if exists "products: admin thêm" on public.products;
create policy "products: admin thêm" on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists "products: admin xoá" on public.products;
create policy "products: admin xoá" on public.products for delete to authenticated using (public.is_admin());

-- ========== 2. Đơn hàng: admin tạo đơn tại quầy, sửa thông tin giao, xoá ==========
grant delete on public.orders to authenticated;
grant update (name, phone, address) on public.orders to authenticated;
drop policy if exists "orders: admin thêm" on public.orders;
create policy "orders: admin thêm" on public.orders for insert to authenticated with check (public.is_admin());
drop policy if exists "orders: admin xoá" on public.orders;
create policy "orders: admin xoá" on public.orders for delete to authenticated using (public.is_admin());

-- ========== 3. Khách hàng: admin xem email, sửa tên / SĐT / quyền, xoá tài khoản ==========
alter table public.profiles add column if not exists email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is distinct from u.email;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, phone, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), coalesce(new.raw_user_meta_data ->> 'phone', ''), new.email)
  on conflict (id) do nothing;
  return new;
end $$;

grant update (role) on public.profiles to authenticated;
-- quyền theo cột không phân biệt khách hay admin, nên chặn đổi role ở đây: chỉ admin đổi được, và không tự hạ quyền mình
-- (SQL Editor không có người đăng nhập, auth.uid() rỗng, nên admin.sql vẫn chạy được)
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and (not public.is_admin() or new.id = auth.uid()) then
    raise exception 'Không được đổi quyền tài khoản này';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role before update on public.profiles for each row execute function public.guard_role();
drop policy if exists "profiles: admin sửa" on public.profiles;
create policy "profiles: admin sửa" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- xoá tài khoản (cả đăng nhập lẫn hồ sơ); đơn cũ giữ lại, chỉ bỏ liên kết tài khoản
create or replace function public.admin_delete_user(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được xoá tài khoản'; end if;
  if uid = auth.uid() then raise exception 'Không thể tự xoá tài khoản đang đăng nhập'; end if;
  delete from auth.users where id = uid;
end $$;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ========== 4. Voucher ==========
create table if not exists public.vouchers (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  value text not null,                        -- chữ to trên phiếu: "Giảm 50K"
  cond text not null default '',              -- điều kiện hiển thị: "Đơn tối thiểu 150K"
  exp text not null default '',               -- hạn dùng hiển thị
  color text not null default '' check (color in ('', 'blue', 'pink', 'lime', 'orange')),
  kind text not null default 'amount' check (kind in ('amount', 'percent', 'ship', 'special')), -- special = cách tính viết sẵn trong js/pricing.js
  amount integer not null default 0 check (amount >= 0),  -- số tiền giảm, hoặc số % khi kind = percent
  max_disc integer check (max_disc is null or max_disc >= 0),
  min_order integer not null default 0 check (min_order >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.vouchers enable row level security;
grant select on public.vouchers to anon, authenticated;
grant insert, update, delete on public.vouchers to authenticated;
drop policy if exists "vouchers: ai cũng xem" on public.vouchers;
create policy "vouchers: ai cũng xem" on public.vouchers for select to anon, authenticated using (true);
drop policy if exists "vouchers: admin quản lý" on public.vouchers;
create policy "vouchers: admin quản lý" on public.vouchers for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.vouchers (code, value, cond, exp, color, kind, amount, max_disc, min_order) values
  ('LACA50K', 'Giảm 50K', 'Đơn tối thiểu 150K', '31/12/2026', '', 'amount', 50000, null, 150000),
  ('FREESHIP', 'Freeship', 'Đơn tối thiểu 80K', '31/12/2026', 'blue', 'ship', 0, null, 80000),
  ('LACANEON', 'Giảm 20%', 'Riêng Cà Phê Muối Neon', '25/12/2026', 'pink', 'special', 0, null, 0),
  ('HELLOGENZ', 'Mua 1 tặng 1', 'Tặng ly rẻ nhất, từ 2 ly', '30/12/2026', 'lime', 'special', 0, null, 0),
  ('FLASH19', 'Cà phê 19K', '1 ly cà phê · chỉ 14h–16h', 'Mỗi ngày', '', 'special', 0, null, 0),
  ('DEMNEON', 'Ly 2 −50%', 'Từ 2 ly nước · chỉ 20h–22h', 'Mỗi ngày', 'pink', 'special', 0, null, 0)
on conflict (code) do nothing;

-- ========== 5. Đánh giá ==========
create table if not exists public.reviews (
  id bigint generated by default as identity primary key,
  product_id text not null references public.products (id) on delete cascade,
  author text not null,
  stars integer not null check (stars between 1 and 5),
  body text not null,
  opt text not null default '',               -- món đã chọn: "Size M · 50% Đường"
  created_at timestamptz not null default now()
);
create index if not exists reviews_product_idx on public.reviews (product_id, created_at desc);
alter table public.reviews enable row level security;
grant select on public.reviews to anon, authenticated;
grant insert, update, delete on public.reviews to authenticated;
drop policy if exists "reviews: ai cũng xem" on public.reviews;
create policy "reviews: ai cũng xem" on public.reviews for select to anon, authenticated using (true);
drop policy if exists "reviews: admin quản lý" on public.reviews;
create policy "reviews: admin quản lý" on public.reviews for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.reviews (product_id, author, stars, body, opt)
select * from (values
  ('muoi', '@kha.vy', 5, 'Đúng vị như quảng cáo, giao nhanh, đá chưa tan luôn.', 'Size M · 50% Đường'),
  ('muoi', '@tuan.dev', 5, 'Uống một lần là ghiền, tuần nào cũng order.', 'Size L · 100% Đường'),
  ('muoi', '@ngoc.an', 4, 'Ngon, hơi ngọt với mình, lần sau chọn 50% đường.', 'Size M · 100% Đường')
) v where not exists (select 1 from public.reviews);
