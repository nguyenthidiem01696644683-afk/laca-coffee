-- =====================================================================================
-- LaCa Coffee · Đơn đã có tài xế nhận: CHỈ TÀI XẾ cập nhật trạng thái giao hàng
-- Chạy SAU supabase/huy-don-cho-thanh-toan.sql.
--
-- Trước đây admin bấm được "Giao thất bại" / "Giao lại" thay tài xế. Giờ:
--   • Đơn có tài xế (orders.shipper_id): chỉ tài xế đổi sang Đang giao / Đã giao / Giao không thành công
--     (qua app LaCa Driver: shipper_pickup, shipper_deliver, shipper_fail). Admin cố đổi → database từ chối.
--   • Admin vẫn được: huỷ đơn, gỡ tài xế (giờ gỡ được cả khi giao không thành công), hoàn tất đơn đã giao.
--   • Giao không thành công: tài xế bấm "Giao lại" trong app, hoặc "Trả đơn"; admin gỡ tài xế rồi tự giao / huỷ.
--   • Đơn KHÔNG có tài xế (quán tự giao, tự lấy, tại bàn): admin cập nhật như cũ.
-- Kiểm tra đặt ở trigger nên mọi đường đều bị chặn: nút trên trang admin, form sửa đơn, gọi API trực tiếp.
-- =====================================================================================

create or replace function public.orders_guard_driver_only() returns trigger
language plpgsql set search_path = public as $$
declare v_role text := public.laca_actor_role();
begin
  if old.shipper_id is not null and new.status is distinct from old.status
     and new.status in ('shipping', 'done', 'delivery_failed')
     and v_role not in ('shipper', 'system') then
    raise exception 'Đơn #% đang do tài xế % giao: chỉ tài xế cập nhật trạng thái giao hàng trong app LaCa Driver. Muốn đổi, bấm "Gỡ tài xế".',
      old.id, coalesce(nullif(old.shipper_name, ''), '') using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists orders_guard_driver_only on public.orders;
create trigger orders_guard_driver_only before update of status on public.orders
  for each row execute function public.orders_guard_driver_only();

-- tài xế "Giao lại" sau khi giao không thành công (trước đây chỉ lấy hàng từ Đã xác nhận / Đang pha)
create or replace function public.shipper_pickup(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need();
        o public.orders%rowtype := public.shipper_lock(p_id, array['confirmed', 'making', 'delivery_failed']);
        v_again boolean := o.status = 'delivery_failed';
begin
  perform set_config('laca.ship', '1', true);
  perform set_config('laca.actor', 'shipper', true);
  perform set_config('laca.note', format(case when v_again then 'Tài xế %s giao lại' else 'Tài xế %s đã lấy hàng' end, coalesce(nullif(me.name, ''), 'shipper')), true);
  update public.orders set status = 'shipping', shipper_picked_at = coalesce(case when v_again then shipper_picked_at end, now()) where id = o.id;
  perform set_config('laca.note', '', true); perform set_config('laca.actor', '', true); perform set_config('laca.ship', '', true);
  perform public.laca_notify_admins(o.id, 'ship:picked',
    format(case when v_again then 'Shipper %s giao lại đơn #%s' else 'Shipper %s đã lấy hàng đơn #%s' end, coalesce(nullif(me.name, ''), ''), o.id), 'Đơn chuyển sang Đang giao');
  return jsonb_build_object('status', 'shipping');
end $$;
revoke all on function public.shipper_pickup(text) from public, anon;
grant execute on function public.shipper_pickup(text) to authenticated;

-- gỡ / trả đơn: thêm trường hợp giao không thành công (đơn ở lại trạng thái đó, admin quyết định giao lại hoặc huỷ)
create or replace function public.shipper_release(p_id text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_admin boolean := public.is_admin(); v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  select * into o from public.orders where id = p_id for update;
  if not found or o.shipper_id is null then raise exception 'Đơn #% chưa có tài xế.', p_id using errcode = 'P0001'; end if;
  if not v_admin and (o.shipper_id <> auth.uid() or not public.is_shipper()) then raise exception 'Đơn #% không phải đơn bạn đang nhận.', p_id using errcode = '42501'; end if;
  if o.status not in ('confirmed', 'making', 'delivery_failed') then
    raise exception 'Tài xế đang giao, không gỡ được. Chờ tài xế báo đã giao hoặc giao không thành công.' using errcode = 'P0001';
  end if;
  perform set_config('laca.ship', '1', true);
  update public.orders set shipper_id = null, shipper_name = null, shipper_phone = null, shipper_accepted_at = null where id = o.id;
  perform set_config('laca.ship', '', true);
  insert into public.order_status_history (order_id, from_status, to_status, from_payment, to_payment, actor, actor_role, note)
  values (o.id, o.status, o.status, o.payment_status, o.payment_status, auth.uid(), case when v_admin then 'admin' else 'shipper' end,
          concat_ws(': ', format(case when v_admin then 'Quản lý gỡ tài xế %s' else 'Tài xế %s trả đơn' end, coalesce(o.shipper_name, '')), v_note));
  perform public.laca_notify(o.user_id, o.id, 'ship:released',
    case when o.status = 'delivery_failed' then format('LaCa đang sắp xếp giao lại đơn #%s', o.id) else format('LaCa đang tìm tài xế khác cho đơn #%s', o.id) end, null);
  if not v_admin then
    perform public.laca_notify_admins(o.id, 'ship:released', format('Shipper %s trả đơn #%s', coalesce(o.shipper_name, ''), o.id), v_note);
  end if;
  return jsonb_build_object('id', o.id);
end $$;
revoke all on function public.shipper_release(text, text) from public, anon;
grant execute on function public.shipper_release(text, text) to authenticated;
