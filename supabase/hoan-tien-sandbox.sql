-- =====================================================================================
-- LaCa Coffee · Hoàn tiền tự động cho đơn thanh toán THỬ NGHIỆM (sandbox) – mô phỏng API hoàn tiền của cổng
-- Chạy SAU supabase/tai-khoan-hoan-tien.sql.
--
-- Web thật: admin duyệt → máy chủ gọi API hoàn tiền của cổng thanh toán → cổng trả tiền về đúng nguồn khách đã trả
-- và báo lại mã giao dịch hoàn. Cổng SePay / MoMo ở chế độ sandbox không có tiền thật để hoàn, nên file này MÔ PHỎNG
-- bước đó: khoản hoàn của đơn sandbox (SePay sandbox, MoMo test, thẻ ATM qua MoMo test) được hoàn tất ngay khi tạo,
-- mã giao dịch dạng SANDBOX-XXXXXXXXXX, biên lai ghi rõ "Mô phỏng".
--   • Khách báo lỗi đơn sandbox: không cần khai tài khoản nhận (tiền "về nguồn thanh toán gốc").
--   • Admin bấm Duyệt → khoản hoàn tạo ra → tự hoàn tất → khách nhận thông báo + email biên lai.
--   • Đơn sandbox đã trả tiền bị huỷ → khoản hoàn tự tạo → tự hoàn tất luôn.
-- Đơn VietQR (tiền thật) và COD giữ nguyên quy trình: admin chuyển tiền rồi nhập mã giao dịch.
-- =====================================================================================

-- đơn trả bằng cổng thử nghiệm? (momo_card cũng có payment_provider = momo_sandbox)
create or replace function public.order_is_sandbox(o public.orders) returns boolean
language sql immutable as $$ select coalesce(o.payment_provider, '') in ('sepay_sandbox', 'momo_sandbox') $$;

-- ---------- 1. Tách phần "ghi nhận đã hoàn" ra hàm nội bộ để admin và hệ thống dùng chung ----------
create or replace function public.refund_finish(p_refund_id bigint, p_ref text, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.refunds%rowtype; o public.orders%rowtype; v_done integer; e record;
begin
  select * into f from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'Không tìm thấy khoản hoàn tiền.' using errcode = 'P0001'; end if;
  if f.status = 'COMPLETED' then raise exception 'Khoản này đã hoàn xong.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = f.order_id for update;

  update public.refunds set status = 'COMPLETED', completed_at = now(), provider_ref = nullif(left(p_ref, 100), ''),
         note = coalesce(nullif(left(p_note, 300), ''), note) where id = f.id;
  if f.return_id is not null then
    update public.return_requests set status = 'REFUNDED', updated_at = now() where id = f.return_id;
  end if;

  select coalesce(sum(amount), 0) into v_done from public.refunds where order_id = o.id and status = 'COMPLETED';
  if o.payment_status in ('PAID', 'PARTIALLY_REFUNDED') then
    perform set_config('laca.note', format('Hoàn tiền %s đ (khoản #%s)%s', f.amount, f.id,
                       case when p_ref like 'SANDBOX-%' then ' – mô phỏng' else '' end), true);
    update public.orders set payment_status = case when v_done >= o.total then 'REFUNDED' else 'PARTIALLY_REFUNDED' end where id = o.id;
    perform set_config('laca.note', '', true);
  end if;

  -- trừ điểm tương ứng số tiền hoàn; hoàn đủ thì trừ luôn tem của đơn
  if o.user_id is not null and o.status <> 'cancel' then
    select coalesce(sum(stamps), 0) as stamps into e from public.loyalty_ledger where order_id = o.id and kind in ('earn', 'refund');
    perform public.loyalty_post(o.user_id, o.id, 'refund', f.id::text, -floor(f.amount / 10000.0)::int,
                                (case when v_done >= o.total then -e.stamps else 0 end)::int, 'Hoàn tiền đơn ' || o.id);
  end if;
  return jsonb_build_object('status', 'COMPLETED', 'order_refunded', v_done);
end $$;
revoke all on function public.refund_finish(bigint, text, text) from public, anon, authenticated;

-- admin xác nhận đã hoàn (giữ nguyên cách gọi cũ từ js/admin.js)
create or replace function public.admin_complete_refund(p_refund_id bigint, p_ok boolean, p_ref text, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.refunds%rowtype;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới xác nhận hoàn tiền.' using errcode = '42501'; end if;
  select * into f from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'Không tìm thấy khoản hoàn tiền.' using errcode = 'P0001'; end if;
  if f.status = 'COMPLETED' then raise exception 'Khoản này đã hoàn xong.' using errcode = 'P0001'; end if;
  if not p_ok then
    update public.refunds set status = 'FAILED', note = coalesce(nullif(left(p_note, 300), ''), note) where id = f.id;
    return jsonb_build_object('status', 'FAILED');
  end if;
  if coalesce(p_ref, '') ilike 'SANDBOX-%' then
    raise exception 'Mã SANDBOX- chỉ dành cho hoàn tiền mô phỏng tự động.' using errcode = 'P0001';
  end if;
  return public.refund_finish(f.id, p_ref, p_note);
end $$;
revoke all on function public.admin_complete_refund(bigint, boolean, text, text) from public, anon;
grant execute on function public.admin_complete_refund(bigint, boolean, text, text) to authenticated;

-- ---------- 2. Khoản hoàn của đơn sandbox: tự hoàn tất ngay khi tạo (mô phỏng cổng trả tiền về nguồn) ----------
create or replace function public.refund_sandbox_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if new.status = 'PENDING' then
    select * into o from public.orders where id = new.order_id;
    if found and public.order_is_sandbox(o) then
      perform public.refund_finish(new.id,
        'SANDBOX-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
        'Mô phỏng: tự hoàn về nguồn thanh toán (sandbox, không phát sinh tiền thật)');
    end if;
  end if;
  return null;
end $$;
revoke all on function public.refund_sandbox_auto() from public;
drop trigger if exists refunds_sandbox_auto on public.refunds;
create trigger refunds_sandbox_auto after insert on public.refunds
  for each row execute function public.refund_sandbox_auto();

-- admin không cần popup "Cần hoàn … chuyển tiền cho khách" với đơn sandbox (đã tự hoàn)
create or replace function public.notify_admin_refund() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if new.status = 'PENDING' and not public.is_admin() then
    select * into o from public.orders where id = new.order_id;
    if found and public.order_is_sandbox(o) then return new; end if;
    perform public.laca_notify_admins(new.order_id, 'admin:refund',
      format('Cần hoàn %s cho đơn #%s', public.laca_vnd(new.amount), new.order_id),
      'Chuyển tiền cho khách rồi bấm "Đã hoàn tiền" ở mục Hoàn tiền');
  end if;
  return new;
end $$;

-- ---------- 3. Khách báo lỗi đơn sandbox: không bắt khai nơi nhận tiền ----------
create or replace function public.request_return(p_order_id text, p_phone text, p_reason text, p_note text, p_photos text[], p_resolution text, p_dest jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_done timestamptz; v_n integer; v_id bigint; v_amount integer; v_dest jsonb;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or not public.order_owner_ok(o, p_phone) then raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001'; end if;
  if o.status <> 'done' then raise exception 'Chỉ báo lỗi được khi đơn đã giao / đã phục vụ và chưa bấm "Đã nhận món".' using errcode = 'P0001'; end if;
  if coalesce(p_resolution, '') not in ('refund', 'remake') then raise exception 'Chọn hoàn tiền cả đơn hoặc làm lại cả đơn.' using errcode = 'P0001'; end if;
  if p_reason not in ('wrong_item', 'missing', 'quality', 'spilled', 'late', 'other') then raise exception 'Lý do không hợp lệ.' using errcode = 'P0001'; end if;
  select max(created_at) into v_done from public.order_status_history where order_id = o.id and to_status = 'done';
  if coalesce(v_done, o.created_at) < now() - interval '24 hours' then
    raise exception 'Đã quá 24 giờ kể từ khi nhận món, vui lòng gọi 1900 2232 để được hỗ trợ.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.return_requests where order_id = o.id and status in ('REQUESTED', 'APPROVED', 'REFUNDED', 'EXCHANGED')) then
    raise exception 'Đơn này đã có yêu cầu đang xử lý hoặc đã được xử lý.' using errcode = 'P0001';
  end if;
  if p_resolution = 'refund' then
    if o.payment_status not in ('PAID', 'PARTIALLY_REFUNDED') then raise exception 'Đơn chưa thanh toán hoặc đã hoàn tiền, không hoàn được.' using errcode = 'P0001'; end if;
    v_amount := public.order_refundable(o.id);
    if v_amount <= 0 then raise exception 'Đơn này đã được hoàn đủ tiền.' using errcode = 'P0001'; end if;
    -- sandbox: tiền hoàn về nguồn thanh toán gốc (mô phỏng), không cần tài khoản nhận
    v_dest := case when public.order_is_sandbox(o) then null else public.refund_dest_clean(p_dest, o.pay) end;
  end if;
  v_n := coalesce(array_length(p_photos, 1), 0);
  if v_n < 1 then raise exception 'Chụp ít nhất 1 ảnh món bị lỗi để LaCa xác minh.' using errcode = 'P0001'; end if;
  if v_n > 3 then raise exception 'Tối đa 3 ảnh.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_photos) x where x not like 'returns/' || o.id || '/%')
     or (select count(*) from storage.objects s where s.bucket_id = 'return-photos' and s.name = any (p_photos)) <> v_n then
    raise exception 'Ảnh chưa tải lên được, vui lòng chọn lại ảnh.' using errcode = 'P0001';
  end if;

  insert into public.return_requests (order_id, user_id, phone, reason, note, items, requested_amount, resolution, photos, refund_dest)
  values (o.id, o.user_id, o.phone, p_reason, left(coalesce(p_note, ''), 500), o.items, v_amount, p_resolution, p_photos, v_dest)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'REQUESTED', 'amount', v_amount);
end $$;
revoke all on function public.request_return(text, text, text, text, text[], text, jsonb) from public;
grant execute on function public.request_return(text, text, text, text, text[], text, jsonb) to anon, authenticated;
