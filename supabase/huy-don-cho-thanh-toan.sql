-- =====================================================================================
-- LaCa Coffee · Khách huỷ thanh toán online → huỷ ngay đơn đang chờ (không đợi 10–15 phút hết hạn)
-- Chạy SAU supabase/hoan-tien-sandbox.sql.
--
-- Trước đây: khách bấm "Hủy giao dịch" ở trang SePay / MoMo hoặc MoMo báo lỗi → đơn vẫn PENDING tới khi hết hạn,
-- vẫn giữ hàng trong kho và chiếm 1 trong 2 suất "đơn đang chờ thanh toán" của số điện thoại đó.
-- Giờ: trình duyệt gọi customer_cancel_pending → đơn chuyển FAILED + Đã huỷ, kho được trả lại ngay
-- (trigger orders_stock), giao dịch chờ chuyển FAILED, lịch sử ghi "Khách huỷ thanh toán".
-- An toàn:
--   • Chỉ chủ đơn (đúng tài khoản, hoặc đúng số điện thoại với đơn khách vãng lai) và chỉ đơn đang PENDING.
--   • Đơn đã PAID thì không đụng tới, trả về trạng thái để trình duyệt ghi nhận đơn thành công.
--   • Nếu tiền vẫn về sau khi huỷ, webhook đã có sẵn nhánh "tiền về sau khi huỷ" → ghi PAID và tự tạo khoản hoàn.
--   • Admin không bị popup (đơn online chưa trả tiền không báo admin, xem thong-bao-admin.sql).
-- =====================================================================================

create or replace function public.customer_cancel_pending(p_order_id text, p_phone text, p_why text default 'cancel')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_note text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or not public.order_owner_ok(o, p_phone) then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001';
  end if;
  if o.payment_status is distinct from 'PENDING' or o.status <> 'confirmed' then
    -- đã trả tiền / đã hết hạn / đã huỷ: không làm gì, báo lại trạng thái hiện tại
    return jsonb_build_object('order_id', o.id, 'payment_status', o.payment_status, 'status', o.status, 'changed', false);
  end if;

  v_note := case p_why when 'error' then 'Cổng thanh toán báo lỗi, khách quay lại web'
                       when 'relay' then 'Không tạo được giao dịch MoMo'
                       else 'Khách huỷ thanh toán ở cổng thanh toán' end;
  perform set_config('laca.note', v_note, true);
  update public.orders
     set payment_status = 'FAILED', status = 'cancel', cancel_reason = 'pay', cancel_note = v_note
   where id = o.id;                                            -- trigger orders_stock trả hàng về kho
  perform set_config('laca.note', '', true);
  update public.payment_transactions set status = 'FAILED', updated_at = now()
   where order_id = o.id and status = 'PENDING';
  return jsonb_build_object('order_id', o.id, 'payment_status', 'FAILED', 'status', 'cancel', 'changed', true);
end $$;
revoke all on function public.customer_cancel_pending(text, text, text) from public;
grant execute on function public.customer_cancel_pending(text, text, text) to anon, authenticated;
