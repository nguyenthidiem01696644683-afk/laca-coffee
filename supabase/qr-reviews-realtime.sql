-- LaCa Coffee · Supabase, đợt 4: gọi món tại bàn, khách tự đánh giá, thông báo đơn hàng theo thời gian thực.
-- Cách chạy: chạy sau admin-crud.sql. SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn.

-- ========== 1. Gọi món tại bàn (mã QR trên bàn: menu.html?ban=5&cn=thd) ==========
alter table public.orders add column if not exists table_no text;
do $$ begin
  alter table public.orders add constraint orders_table_no_chk check (table_no is null or table_no ~ '^[0-9]{1,3}$');
exception when duplicate_object then null; end $$;

-- ========== 2. Khách tự đánh giá món trong đơn đã giao ==========
alter table public.reviews add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.reviews add column if not exists order_id text references public.orders (id) on delete set null;
-- mỗi đơn chỉ đánh giá mỗi món một lần (đánh giá mẫu không có order_id nên không bị ảnh hưởng)
create unique index if not exists reviews_order_product_uq on public.reviews (order_id, product_id);
do $$ begin
  alter table public.reviews add constraint reviews_body_len check (char_length(body) between 1 and 500);
exception when duplicate_object then null; end $$;

-- khách chỉ được viết khi: đúng tài khoản của mình, đơn của chính mình, đơn đã giao, và đơn có món đó
drop policy if exists "reviews: khách đánh giá đơn đã giao" on public.reviews;
create policy "reviews: khách đánh giá đơn đã giao" on public.reviews for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = auth.uid() and o.status = 'done'
        and o.items @> jsonb_build_array(jsonb_build_object('id', product_id))
    )
  );

-- ========== 3. Thông báo đơn hàng theo thời gian thực ==========
-- Supabase Realtime chỉ gửi thay đổi của bảng có trong publication này; quyền xem vẫn theo Row Level Security
-- (khách chỉ nhận đơn của mình, admin nhận tất cả).
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; end $$;
