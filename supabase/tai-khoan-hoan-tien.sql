-- LaCa Coffee · Nơi nhận tiền hoàn (khách khai khi yêu cầu hoàn tiền)
-- Chạy SAU hoan-ca-don.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- Vì sao cần: SePay chỉ báo "tài khoản quán nhận X đồng, nội dung DH…", KHÔNG có số tài khoản người chuyển,
-- nên giống quầy dịch vụ ngân hàng, cửa hàng phải hỏi khách "nhận lại tiền qua đâu?".
--   bank : ngân hàng (mã BIN Napas 6 số) + số tài khoản + tên chủ tài khoản (IN HOA, không dấu)
--   momo : số điện thoại ví MoMo
--   cash : nhận tiền mặt tại cửa hàng (chỉ đơn COD)
-- Khách khai ở form "Hoàn tiền cả đơn" (request_return). Khoản hoàn tự tạo khi đơn đã trả tiền bị huỷ
-- → khách bấm "Cung cấp tài khoản nhận hoàn tiền" ở trang theo dõi đơn (set_refund_dest).
-- Admin thấy đầy đủ + mã VietQR chuyển tiền; khách chỉ thấy số tài khoản đã che (••••2031).
-- Đây là thông tin khách TỰ KHAI: hệ thống không kiểm tra được tên chủ tài khoản với ngân hàng (cần API Napas),
-- admin đối chiếu tên hiện trong app ngân hàng lúc chuyển.

alter table public.return_requests add column if not exists refund_dest jsonb;
alter table public.refunds add column if not exists dest_type text check (dest_type in ('bank', 'momo', 'cash'));
alter table public.refunds add column if not exists dest_bank text;        -- mã BIN, vd 970432
alter table public.refunds add column if not exists dest_bank_name text;   -- tên ngắn, vd VPBank
alter table public.refunds add column if not exists dest_account text;     -- số tài khoản / SĐT MoMo
alter table public.refunds add column if not exists dest_name text;        -- tên chủ tài khoản
alter table public.refunds add column if not exists dest_updated_at timestamptz;

-- Chuẩn hoá + kiểm tra thông tin khách gửi. Sai → báo lỗi rõ ràng.
create or replace function public.refund_dest_clean(p jsonb, p_pay text) returns jsonb
language plpgsql immutable as $$
declare t text := lower(coalesce(p ->> 'type', '')); acc text; nm text; bin text; bname text;
begin
  if t = 'cash' then
    if p_pay <> 'cod' then raise exception 'Nhận tiền mặt chỉ áp dụng cho đơn trả tiền mặt (COD).' using errcode = 'P0001'; end if;
    return jsonb_build_object('type', 'cash');
  elsif t = 'momo' then
    acc := regexp_replace(coalesce(p ->> 'account', ''), '[\s.-]', '', 'g');
    if acc !~ '^(0|\+84)(3|5|7|8|9)[0-9]{8}$' then raise exception 'Số điện thoại MoMo không hợp lệ.' using errcode = 'P0001'; end if;
    nm := upper(btrim(coalesce(p ->> 'name', '')));
    return jsonb_build_object('type', 'momo', 'account', acc, 'name', nullif(left(nm, 50), ''));
  elsif t = 'bank' then
    bin := coalesce(p ->> 'bank', ''); bname := left(btrim(coalesce(p ->> 'bank_name', '')), 40);
    acc := regexp_replace(coalesce(p ->> 'account', ''), '\s', '', 'g');
    nm := upper(regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g'));
    if bin !~ '^[0-9]{6}$' or bname = '' then raise exception 'Chọn ngân hàng nhận tiền hoàn.' using errcode = 'P0001'; end if;
    if acc !~ '^[0-9]{6,19}$' then raise exception 'Số tài khoản chỉ gồm 6–19 chữ số.' using errcode = 'P0001'; end if;
    if nm !~ '^[A-Z ]{3,50}$' then raise exception 'Tên chủ tài khoản viết IN HOA, không dấu, giống trên app ngân hàng (vd NGUYEN VAN AN).' using errcode = 'P0001'; end if;
    return jsonb_build_object('type', 'bank', 'bank', bin, 'bank_name', bname, 'account', acc, 'name', nm);
  end if;
  raise exception 'Chọn nơi nhận tiền hoàn.' using errcode = 'P0001';
end $$;

-- che số khi trả về cho khách: 652262031 → ••••2031
create or replace function public.refund_dest_public(p_type text, p_bank_name text, p_account text, p_name text) returns jsonb
language sql immutable as $$
  select case when p_type is null then null else jsonb_build_object('type', p_type, 'bank_name', p_bank_name,
    'account', case when p_account is null then null else '••••' || right(p_account, 4) end, 'name', p_name) end;
$$;

-- ---------- 1. Khách gửi yêu cầu: thêm nơi nhận tiền hoàn (bắt buộc khi chọn hoàn tiền) ----------
drop function if exists public.request_return(text, text, text, text, text[], text);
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
    v_dest := public.refund_dest_clean(p_dest, o.pay);   -- bắt buộc, sai thì báo lỗi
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

-- ---------- 2. Admin duyệt: chép nơi nhận sang khoản hoàn ----------
create or replace function public.admin_decide_return(p_id bigint, p_approve boolean, p_amount integer, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v_amount integer; v_refund bigint; d jsonb;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt được yêu cầu.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  if r.status <> 'REQUESTED' then raise exception 'Yêu cầu này đã được xử lý (%).', r.status using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id for update;

  if not p_approve then
    if coalesce(btrim(p_note), '') = '' then raise exception 'Ghi lý do từ chối để khách biết.' using errcode = 'P0001'; end if;
    update public.return_requests set status = 'REJECTED', admin_note = left(p_note, 500),
           decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = r.id;
    return jsonb_build_object('status', 'REJECTED');
  end if;

  v_amount := public.order_refundable(o.id);
  if o.payment_status not in ('PAID', 'PARTIALLY_REFUNDED') or v_amount <= 0 then
    raise exception 'Đơn không còn tiền để hoàn.' using errcode = 'P0001';
  end if;
  d := r.refund_dest;
  update public.return_requests set status = 'APPROVED', approved_amount = v_amount, admin_note = left(coalesce(p_note, ''), 500),
         decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = r.id;
  insert into public.refunds (order_id, return_id, amount, method, note, created_by,
                              dest_type, dest_bank, dest_bank_name, dest_account, dest_name, dest_updated_at)
  values (o.id, r.id, v_amount, o.pay, 'Hoàn toàn bộ đơn cho yêu cầu #' || r.id, auth.uid(),
          d ->> 'type', d ->> 'bank', d ->> 'bank_name', d ->> 'account', d ->> 'name', case when d is not null then now() end)
  returning id into v_refund;
  return jsonb_build_object('status', 'APPROVED', 'refund_id', v_refund, 'amount', v_amount);
end $$;
revoke all on function public.admin_decide_return(bigint, boolean, integer, text) from public, anon;
grant execute on function public.admin_decide_return(bigint, boolean, integer, text) to authenticated;

-- ---------- 3. Khách khai / sửa nơi nhận cho khoản hoàn đang chờ (vd khoản tự tạo khi đơn đã trả tiền bị huỷ) ----------
create or replace function public.set_refund_dest(p_order_id text, p_phone text, p_refund_id bigint, p_dest jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; f public.refunds%rowtype; d jsonb;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.order_owner_ok(o, p_phone) then raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001'; end if;
  select * into f from public.refunds where id = p_refund_id and order_id = o.id for update;
  if not found then raise exception 'Không tìm thấy khoản hoàn tiền.' using errcode = 'P0001'; end if;
  if f.status <> 'PENDING' then raise exception 'Khoản hoàn đã xử lý xong, không đổi nơi nhận được.' using errcode = 'P0001'; end if;
  d := public.refund_dest_clean(p_dest, o.pay);
  update public.refunds set dest_type = d ->> 'type', dest_bank = d ->> 'bank', dest_bank_name = d ->> 'bank_name',
         dest_account = d ->> 'account', dest_name = d ->> 'name', dest_updated_at = now() where id = f.id;
  perform public.laca_notify_admins(o.id, 'admin:refund', format('Khách đã cung cấp nơi nhận hoàn %s cho đơn #%s', public.laca_vnd(f.amount), o.id),
    case d ->> 'type' when 'cash' then 'Nhận tiền mặt tại cửa hàng' when 'momo' then 'Ví MoMo ' || (d ->> 'account') else concat_ws(' · ', d ->> 'bank_name', d ->> 'account', d ->> 'name') end);
  return public.refund_dest_public(d ->> 'type', d ->> 'bank_name', d ->> 'account', d ->> 'name');
end $$;
revoke all on function public.set_refund_dest(text, text, bigint, jsonb) from public;
grant execute on function public.set_refund_dest(text, text, bigint, jsonb) to anon, authenticated;

-- ---------- 4. Khách xem: thêm nơi nhận (đã che số) ----------
create or replace function public.get_order_returns(p_order_id text, p_phone text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.order_owner_ok(o, p_phone) then return jsonb_build_object('returns', '[]'::jsonb, 'refunds', '[]'::jsonb); end if;
  return jsonb_build_object(
    'refundable', public.order_refundable(o.id),
    'returns', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'reason', r.reason, 'note', r.note, 'items', r.items, 'status', r.status, 'resolution', r.resolution,
               'photo_count', coalesce(array_length(r.photos, 1), 0),
               'refund_dest', public.refund_dest_public(r.refund_dest ->> 'type', r.refund_dest ->> 'bank_name', r.refund_dest ->> 'account', r.refund_dest ->> 'name'),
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
               'method', f.method, 'provider_ref', f.provider_ref, 'created_at', f.created_at, 'completed_at', f.completed_at,
               'dest', public.refund_dest_public(f.dest_type, f.dest_bank_name, f.dest_account, f.dest_name)) order by f.id)
        from public.refunds f where f.order_id = o.id), '[]'::jsonb));
end $$;
revoke all on function public.get_order_returns(text, text) from public;
grant execute on function public.get_order_returns(text, text) to anon, authenticated;
