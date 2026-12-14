-- LaCa Coffee · Supabase: giờ vàng sửa được ở trang admin + đặt hàng tự trừ tồn kho.
-- Cách chạy: SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn.

-- ========== 1. Giờ áp dụng của voucher (bỏ trống cả hai = dùng cả ngày) ==========
alter table public.vouchers add column if not exists start_hour smallint check (start_hour between 0 and 23);
alter table public.vouchers add column if not exists end_hour smallint check (end_hour between 1 and 24);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'vouchers_hours_ok') then
    alter table public.vouchers add constraint vouchers_hours_ok
      check ((start_hour is null and end_hour is null) or (start_hour is not null and end_hour is not null and start_hour < end_hour));
  end if;
end $$;
-- giờ đang dùng trên web từ trước tới nay; admin đổi lại được
update public.vouchers set start_hour = 14, end_hour = 16 where code = 'FLASH19' and start_hour is null;
update public.vouchers set start_hour = 20, end_hour = 22 where code = 'DEMNEON' and start_hour is null;

-- ========== 2. Đơn mới trừ tồn kho, đơn bị huỷ trả lại ==========
-- security definer: khách không có quyền sửa bảng products, máy chủ trừ giúp.
create or replace function public.order_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare sgn integer;
begin
  if tg_op = 'INSERT' and new.status <> 'cancel' then sgn := -1;
  elsif tg_op = 'UPDATE' and new.status = 'cancel' and old.status <> 'cancel' then sgn := 1;
  else return new;
  end if;
  update public.products p
     set stock = greatest(0, p.stock + sgn * x.qty), updated_at = now()
    from (select i ->> 'id' as id, sum(greatest(1, coalesce((i ->> 'qty')::int, 1))) as qty
            from jsonb_array_elements(new.items) i group by 1) x
   where p.id = x.id;
  return new;
end $$;
revoke all on function public.order_stock() from public;
drop trigger if exists orders_stock on public.orders;
create trigger orders_stock after insert or update of status on public.orders
  for each row execute function public.order_stock();
