-- LaCa Coffee · Supabase: chống bán quá tồn kho khi nhiều khách đặt cùng lúc (Inventory Reservation).
-- Thay hàm order_stock() của gio-vang-ton-kho.sql. Bản cũ trừ bằng greatest(0, stock - qty): không đủ hàng thì ép về 0
-- và đơn vẫn được tạo → 2 khách cùng đặt 2 ly cuối thì cả 2 đều thành công (bán ra 4 ly).
--
-- Bản này:
--   1. Khoá các dòng sản phẩm của đơn theo thứ tự mã món (SELECT ... FOR UPDATE ORDER BY id): đơn tới sau phải đợi
--      đơn tới trước xong; khoá theo cùng một thứ tự nên 2 đơn [a, b] và [b, a] không bị deadlock.
--   2. Kiểm tra trên số tồn MỚI NHẤT (sau khi có khoá) rồi mới trừ. Thiếu món nào → báo lỗi "Không đủ hàng: ...",
--      toàn bộ đơn bị huỷ theo (không có đơn, không có giao dịch, không trừ tiền khách).
--   3. Huỷ đơn thì cộng trả lại như cũ.
-- Cách chạy: SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn. Chạy sau gio-vang-ton-kho.sql.

create or replace function public.order_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_short text;
begin
  -- đơn bị huỷ: trả lại tồn kho
  if tg_op = 'UPDATE' then
    if new.status = 'cancel' and old.status <> 'cancel' then
      update public.products p set stock = p.stock + x.qty, updated_at = now()
        from (select i ->> 'id' as id, sum(greatest(1, coalesce((i ->> 'qty')::int, 1))) as qty
                from jsonb_array_elements(new.items) i group by 1) x
       where p.id = x.id;
    end if;
    return new;
  end if;
  if new.status = 'cancel' then return new; end if;

  -- 1. khoá dòng sản phẩm theo thứ tự cố định
  perform 1 from public.products
   where id in (select distinct i ->> 'id' from jsonb_array_elements(new.items) i)
   order by id for update;

  -- 2. sau khi có khoá, câu lệnh mới đọc số tồn mới nhất (đã trừ phần của đơn tới trước)
  select string_agg(case when coalesce(p.stock, 0) <= 0 then format('%s đã hết', coalesce(p.name, n.id))
                         else format('%s chỉ còn %s %s', p.name, p.stock, case when p.is_drink then 'ly' else 'phần' end) end,
                    ', ' order by n.id)
    into v_short
    from (select i ->> 'id' as id, sum(greatest(1, coalesce((i ->> 'qty')::int, 1)))::int as qty
            from jsonb_array_elements(new.items) i group by 1) n
    left join public.products p on p.id = n.id
   where coalesce(p.stock, 0) < n.qty;
  if v_short is not null then
    raise exception 'Không đủ hàng: %', v_short using errcode = 'P0001', hint = 'out_of_stock';
  end if;

  -- 3. đủ hàng: trừ
  update public.products p set stock = p.stock - x.qty, updated_at = now()
    from (select i ->> 'id' as id, sum(greatest(1, coalesce((i ->> 'qty')::int, 1)))::int as qty
            from jsonb_array_elements(new.items) i group by 1) x
   where p.id = x.id;
  return new;
end $$;
revoke all on function public.order_stock() from public;
drop trigger if exists orders_stock on public.orders;
create trigger orders_stock after insert or update of status on public.orders
  for each row execute function public.order_stock();

-- Trang admin (Sản phẩm → Sửa) gửi kèm 2 ô "Là đồ uống" và "Là sản phẩm mới". Hai cột này thêm sau (olm-level2.sql)
-- nên chưa được cấp quyền sửa → cả lần lưu bị từ chối ("permission denied for table products"), kể cả tồn kho.
-- Quyền vẫn do policy chỉ cho admin sửa sản phẩm quyết định.
grant update (is_drink, is_new) on public.products to authenticated;
