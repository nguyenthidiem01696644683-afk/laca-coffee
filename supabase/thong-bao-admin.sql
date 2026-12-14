-- LaCa Coffee · Thông báo cho admin (popup giữa màn hình trang quản trị)
-- Chạy SAU olm-level3.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn. Không bắt buộc chạy shipper.sql trước.
--
-- Ghi một dòng vào bảng notifications cho MỖI tài khoản admin khi:
--   admin:new_order  có đơn mới cần làm (COD / tại quầy ngay khi đặt; đơn online khi đã nhận tiền)
--   admin:return     khách gửi yêu cầu báo lỗi món (hoàn tiền / làm lại)
--   admin:refund     có khoản hoàn tiền mới chờ chuyển (vd: khách huỷ đơn đã thanh toán)
--   admin:cancel     khách huỷ đơn (đơn đã có tài xế nhận thì báo cả tài xế)
-- Cùng với ship:accepted / ship:failed / ship:released của supabase/shipper.sql, trang admin gom các thông báo
-- chưa đọc vào một popup; admin bấm "Đã xem" thì mark_notifications_read đánh dấu đã đọc và popup tắt.
-- Việc do chính admin làm (tạo đơn tại quầy, tự duyệt hoàn tiền) không tạo thông báo.

create or replace function public.laca_notify_admins(p_order text, p_kind text, p_title text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, order_id, kind, title, body, link)
  select p.id, p_order, p_kind, p_title, p_body, 'admin-orders' from public.profiles p where p.role = 'admin';
$$;
revoke all on function public.laca_notify_admins(text, text, text, text) from public, anon, authenticated;

-- 1. Đơn mới
create or replace function public.notify_admin_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare ready boolean; was boolean := false;
begin
  if public.is_admin() then return new; end if; -- đơn admin tự tạo tại quầy
  ready := new.status not in ('cancel') and coalesce(new.payment_status, 'NOT_APPLICABLE') not in ('PENDING', 'EXPIRED', 'FAILED');
  if tg_op = 'UPDATE' then
    was := old.status not in ('cancel') and coalesce(old.payment_status, 'NOT_APPLICABLE') not in ('PENDING', 'EXPIRED', 'FAILED');
  end if;
  if ready and not was then
    perform public.laca_notify_admins(new.id, 'admin:new_order',
      format('Đơn mới #%s · %s', new.id, public.laca_vnd(new.total)),
      concat_ws(' · ', nullif(new.name, ''),
                case new.ship when 'table' then 'Bàn ' || coalesce(new.table_no, '') when 'pickup' then 'Khách tự lấy' else 'Giao tận nơi' end,
                case when new.pay = 'cod' then 'COD' when new.payment_status = 'PAID' then 'Đã thanh toán' end));
  end if;
  return new;
end $$;
revoke all on function public.notify_admin_new_order() from public;
drop trigger if exists orders_notify_admin on public.orders;
create trigger orders_notify_admin after insert or update of payment_status on public.orders
  for each row execute function public.notify_admin_new_order();

-- 2. Khách báo lỗi món
create or replace function public.notify_admin_return() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.laca_notify_admins(new.order_id, 'admin:return',
    format('Khách báo lỗi đơn #%s', new.order_id),
    concat_ws(' · ',
      case new.reason when 'wrong_item' then 'Giao sai món' when 'missing' then 'Thiếu món' when 'quality' then 'Món không đạt'
                      when 'spilled' then 'Đổ / vỡ khi giao' when 'late' then 'Giao quá trễ' else 'Lý do khác' end,
      case when new.requested_amount > 0 then 'yêu cầu ' || public.laca_vnd(new.requested_amount) end,
      nullif(left(new.note, 80), '')));
  return new;
end $$;
revoke all on function public.notify_admin_return() from public;
drop trigger if exists return_requests_notify_admin on public.return_requests;
create trigger return_requests_notify_admin after insert on public.return_requests
  for each row execute function public.notify_admin_return();

-- 3. Khoản hoàn tiền mới (không tính khoản admin vừa tự duyệt)
create or replace function public.notify_admin_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'PENDING' and not public.is_admin() then
    perform public.laca_notify_admins(new.order_id, 'admin:refund',
      format('Cần hoàn %s cho đơn #%s', public.laca_vnd(new.amount), new.order_id),
      'Chuyển tiền cho khách rồi bấm "Đã hoàn tiền" ở mục Hoàn tiền');
  end if;
  return new;
end $$;
revoke all on function public.notify_admin_refund() from public;
drop trigger if exists refunds_notify_admin on public.refunds;
create trigger refunds_notify_admin after insert on public.refunds
  for each row execute function public.notify_admin_refund();

-- 4. Khách huỷ đơn (đơn đã vào bếp / đã có tiền; đơn online chưa trả tiền rồi hết hạn thì không báo)
--    Đơn đã có tài xế nhận (supabase/shipper.sql) thì báo luôn cho tài xế đó.
create or replace function public.notify_admin_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_shipper uuid := nullif(to_jsonb(new) ->> 'shipper_id', '')::uuid; v_why text;
begin
  if new.status = 'cancel' and old.status <> 'cancel' and not public.is_admin()
     and coalesce(old.payment_status, 'NOT_APPLICABLE') not in ('PENDING', 'EXPIRED', 'FAILED') then
    v_why := case new.cancel_reason when 'cancel' then 'Khách không muốn mua nữa' when 'items' then 'Huỷ để sửa món'
               when 'info' then 'Huỷ để sửa tên / SĐT' when 'addr' then 'Huỷ để đổi địa chỉ' when 'pay' then 'Huỷ để đổi cách thanh toán'
               else nullif(new.cancel_reason, '') end;
    perform public.laca_notify_admins(new.id, 'admin:cancel', format('Khách huỷ đơn #%s · %s', new.id, public.laca_vnd(new.total)),
      concat_ws(' · ', nullif(new.name, ''), v_why, nullif(left(new.cancel_note, 80), ''),
                case when old.payment_status = 'PAID' then 'Đã thanh toán, cần hoàn tiền' end));
    if v_shipper is not null then
      insert into public.notifications (user_id, order_id, kind, title, body)
      values (v_shipper, new.id, 'ship:cancelled', format('Khách đã huỷ đơn #%s', new.id), 'Không cần lấy hàng / giao đơn này nữa.');
    end if;
  end if;
  return new;
end $$;
revoke all on function public.notify_admin_cancel() from public;
drop trigger if exists orders_notify_admin_cancel on public.orders;
create trigger orders_notify_admin_cancel after update of status on public.orders
  for each row execute function public.notify_admin_cancel();
