-- =====================================================================================
-- LaCa Coffee · "Duyệt hoàn tiền": duyệt yêu cầu báo lỗi và ghi nhận hoàn tiền trong MỘT bước
-- Chạy SAU supabase/chi-tai-xe-giao-hang.sql.
--
-- Trước đây: tab Trả hàng bấm Duyệt (tạo khoản hoàn) → sang tab Hoàn tiền bấm "Mã QR chuyển tiền" → bấm "Đã hoàn tiền"
-- nhập mã giao dịch. Giờ admin_approve_refund làm hết trong một giao dịch database:
--   • Đơn trả bằng cổng thử nghiệm (SePay sandbox, MoMo test): duyệt là tự hoàn về nguồn (mô phỏng API hoàn tiền,
--     mã SANDBOX-…, xem hoan-tien-sandbox.sql), admin không nhập gì.
--   • Đơn tiền thật (VietQR / MoMo thật): hộp thoại hiện sẵn mã VietQR tới tài khoản khách khai; admin quét, chuyển,
--     dán mã giao dịch rồi bấm "Duyệt hoàn tiền" → duyệt + ghi đã hoàn + gửi biên lai cùng lúc.
--     Thiếu mã giao dịch thì KHÔNG duyệt gì cả (cả giao dịch database bị huỷ) → không có trạng thái nửa vời.
--   • Hoàn tiền mặt tại quầy (đơn COD): không cần mã giao dịch.
-- Web không tự chuyển tiền thật được (cần API chi hộ của ngân hàng), nên với tiền thật "tự hoàn" nghĩa là admin chuyển
-- bằng mã QR điền sẵn và hệ thống tự làm mọi bước còn lại.
-- =====================================================================================

create or replace function public.admin_approve_refund(p_id bigint, p_ref text default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v jsonb; v_refund bigint;
        v_ref text := nullif(btrim(coalesce(p_ref, '')), ''); v_cash boolean;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt hoàn tiền.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id;

  if not public.order_is_sandbox(o) then
    v_cash := coalesce(r.refund_dest ->> 'type', case when o.pay = 'cod' then 'cash' end) = 'cash';
    if v_ref ilike 'SANDBOX-%' then raise exception 'Mã SANDBOX- chỉ dành cho hoàn tiền mô phỏng tự động.' using errcode = 'P0001'; end if;
    if not v_cash and v_ref is null then
      raise exception 'Nhập mã giao dịch hoàn tiền (trên biên lai app ngân hàng / MoMo của quán) rồi mới duyệt.' using errcode = 'P0001';
    end if;
  end if;

  v := public.admin_decide_return(p_id, true, 0, p_note);          -- duyệt + tạo khoản hoàn (sandbox: trigger tự hoàn luôn)
  v_refund := (v ->> 'refund_id')::bigint;
  if exists (select 1 from public.refunds where id = v_refund and status = 'PENDING') then
    perform public.refund_finish(v_refund, v_ref, 'Duyệt hoàn tiền một bước' || coalesce(' – ' || nullif(btrim(p_note), ''), ''));
  end if;
  return jsonb_build_object('status', 'REFUNDED', 'refund_id', v_refund, 'amount', v ->> 'amount',
                            'simulated', public.order_is_sandbox(o));
end $$;
revoke all on function public.admin_approve_refund(bigint, text, text) from public, anon;
grant execute on function public.admin_approve_refund(bigint, text, text) to authenticated;
