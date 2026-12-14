-- LaCa Coffee · Biên lai hoàn tiền
-- Chạy SAU olm-level3.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- 1. Bắt buộc có mã giao dịch khi xác nhận hoàn tiền qua chuyển khoản / MoMo / thẻ.
--    Kiểm ở database (không chỉ ở trang admin) nên không ai bỏ qua được bằng cách gọi API trực tiếp.
--    Đơn tiền mặt (cod) hoàn tại quầy nên không cần mã.
-- 2. get_order_returns trả thêm mã biên lai, phương thức, mã giao dịch, thời gian
--    để khách xem và in biên lai hoàn tiền ở trang theo dõi đơn.
--    Khách chỉ xem được khoản hoàn của chính đơn mình (order_owner_ok: đúng tài khoản hoặc đúng số điện thoại).

create or replace function public.refund_require_ref() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED'
     and new.method <> 'cod' and coalesce(btrim(new.provider_ref), '') = '' then
    raise exception 'Cần nhập mã giao dịch hoàn tiền (in trên biên lai ngân hàng / MoMo) để khách đối chiếu.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.refund_require_ref() from public;
drop trigger if exists refunds_require_ref on public.refunds;
create trigger refunds_require_ref before update of status on public.refunds
  for each row execute function public.refund_require_ref();

-- Giữ nguyên các trường cũ của olm-level3.sql, thêm thông tin biên lai cho mỗi khoản hoàn
create or replace function public.get_order_returns(p_order_id text, p_phone text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.order_owner_ok(o, p_phone) then return jsonb_build_object('returns', '[]'::jsonb, 'refunds', '[]'::jsonb); end if;
  return jsonb_build_object(
    'returns', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'reason', r.reason, 'note', r.note, 'items', r.items, 'status', r.status, 'resolution', r.resolution,
               'replacement_order_id', r.replacement_order_id,
               'replacement_status', (select x.status from public.orders x where x.id = r.replacement_order_id),
               'requested_amount', r.requested_amount, 'approved_amount', r.approved_amount, 'admin_note', r.admin_note,
               'created_at', r.created_at, 'decided_at', r.decided_at,
               'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'amount', f.amount, 'status', f.status, 'completed_at', f.completed_at) order by f.id)
                                      from public.refunds f where f.return_id = r.id), '[]'::jsonb))
             order by r.created_at desc)
        from public.return_requests r where r.order_id = o.id), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'return_id', f.return_id, 'amount', f.amount, 'status', f.status,
               'method', f.method, 'provider_ref', f.provider_ref, 'created_at', f.created_at, 'completed_at', f.completed_at) order by f.id)
        from public.refunds f where f.order_id = o.id), '[]'::jsonb));
end $$;
revoke all on function public.get_order_returns(text, text) from public;
grant execute on function public.get_order_returns(text, text) to anon, authenticated;
