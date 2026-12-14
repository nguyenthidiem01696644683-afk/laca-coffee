-- LaCa Coffee · Báo lỗi đơn: xử lý CẢ ĐƠN + bắt buộc ảnh món lỗi
-- Chạy SAU olm-level3.sql và bien-lai-hoan-tien.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- Vì sao bỏ "chọn từng món để hoàn":
--   - Hoàn theo giá niêm yết của 1 món bỏ qua mã giảm giá / combo của đơn → hoàn nhiều hơn số tiền khách thực trả cho món đó.
--   - Cùng một món có thể bị yêu cầu hoàn nhiều lần; 2 dòng cùng món khác size bị lấy nhầm giá.
-- Chính sách mới (theo góp ý của giảng viên):
--   1. Một yêu cầu = CẢ ĐƠN. Khách chọn "Hoàn tiền cả đơn" hoặc "Làm lại cả đơn".
--   2. Số tiền hoàn do hệ thống tính = số khách đã trả còn chưa hoàn (order_refundable), admin không sửa được.
--   3. Bắt buộc 1–3 ảnh món lỗi, lưu ở Supabase Storage (bucket riêng tư return-photos), chỉ admin xem được.
--   4. Mỗi đơn chỉ được xử lý một lần: đã hoàn tiền hoặc đã làm lại thì không gửi yêu cầu nữa (bị từ chối thì gửi lại được).

-- ---------- 1. Cột ảnh ----------
alter table public.return_requests add column if not exists photos text[] not null default '{}';

-- ---------- 2. Kho ảnh (Storage) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('return-photos', 'return-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- khách (kể cả khách lẻ) chỉ được TẢI LÊN vào thư mục returns/<mã đơn>/…; không xem, sửa, xoá được ảnh
drop policy if exists "return-photos: khách tải lên" on storage.objects;
create policy "return-photos: khách tải lên" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'return-photos' and (storage.foldername(name))[1] = 'returns');
-- chỉ admin xem ảnh (trang admin tạo link xem có hạn 10 phút)
drop policy if exists "return-photos: admin xem" on storage.objects;
create policy "return-photos: admin xem" on storage.objects for select to authenticated
  using (bucket_id = 'return-photos' and public.is_admin());

-- ---------- 3. Khách gửi yêu cầu: cả đơn + ảnh ----------
drop function if exists public.request_return(text, text, text, text, jsonb, text);
drop function if exists public.request_return(text, text, text, text, jsonb);
create or replace function public.request_return(p_order_id text, p_phone text, p_reason text, p_note text, p_photos text[], p_resolution text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_done timestamptz; v_n integer; v_id bigint; v_amount integer;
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
  -- mỗi đơn chỉ xử lý 1 lần (yêu cầu bị từ chối thì được gửi lại)
  if exists (select 1 from public.return_requests where order_id = o.id and status in ('REQUESTED', 'APPROVED', 'REFUNDED', 'EXCHANGED')) then
    raise exception 'Đơn này đã có yêu cầu đang xử lý hoặc đã được xử lý.' using errcode = 'P0001';
  end if;
  if p_resolution = 'refund' then
    if o.payment_status not in ('PAID', 'PARTIALLY_REFUNDED') then raise exception 'Đơn chưa thanh toán hoặc đã hoàn tiền, không hoàn được.' using errcode = 'P0001'; end if;
    v_amount := public.order_refundable(o.id);
    if v_amount <= 0 then raise exception 'Đơn này đã được hoàn đủ tiền.' using errcode = 'P0001'; end if;
  end if;
  -- ảnh: 1–3 ảnh, nằm trong thư mục của đúng đơn này và đã tải lên thật
  v_n := coalesce(array_length(p_photos, 1), 0);
  if v_n < 1 then raise exception 'Chụp ít nhất 1 ảnh món bị lỗi để LaCa xác minh.' using errcode = 'P0001'; end if;
  if v_n > 3 then raise exception 'Tối đa 3 ảnh.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(p_photos) x where x not like 'returns/' || o.id || '/%')
     or (select count(*) from storage.objects s where s.bucket_id = 'return-photos' and s.name = any (p_photos)) <> v_n then
    raise exception 'Ảnh chưa tải lên được, vui lòng chọn lại ảnh.' using errcode = 'P0001';
  end if;

  insert into public.return_requests (order_id, user_id, phone, reason, note, items, requested_amount, resolution, photos)
  values (o.id, o.user_id, o.phone, p_reason, left(coalesce(p_note, ''), 500), o.items, v_amount, p_resolution, p_photos)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'REQUESTED', 'amount', v_amount);
end $$;
revoke all on function public.request_return(text, text, text, text, text[], text) from public;
grant execute on function public.request_return(text, text, text, text, text[], text) to anon, authenticated;

-- ---------- 4. Admin duyệt hoàn tiền: luôn hoàn TOÀN BỘ phần còn lại ----------
-- Giữ nguyên tên và tham số để trang admin cũ vẫn gọi được; p_amount bị bỏ qua.
create or replace function public.admin_decide_return(p_id bigint, p_approve boolean, p_amount integer, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v_amount integer; v_refund bigint;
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

  v_amount := public.order_refundable(o.id);  -- = tổng đã trả − các khoản đã / đang hoàn
  if o.payment_status not in ('PAID', 'PARTIALLY_REFUNDED') or v_amount <= 0 then
    raise exception 'Đơn không còn tiền để hoàn.' using errcode = 'P0001';
  end if;
  update public.return_requests set status = 'APPROVED', approved_amount = v_amount, admin_note = left(coalesce(p_note, ''), 500),
         decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = r.id;
  insert into public.refunds (order_id, return_id, amount, method, note, created_by)
  values (o.id, r.id, v_amount, o.pay, 'Hoàn toàn bộ đơn cho yêu cầu #' || r.id, auth.uid())
  returning id into v_refund;
  return jsonb_build_object('status', 'APPROVED', 'refund_id', v_refund, 'amount', v_amount);
end $$;
revoke all on function public.admin_decide_return(bigint, boolean, integer, text) from public, anon;
grant execute on function public.admin_decide_return(bigint, boolean, integer, text) to authenticated;

-- ---------- 5. Admin "Làm lại cả đơn": đơn mới 0đ giống hệt đơn gốc (đúng size, đường, đá, topping từng dòng) ----------
create or replace function public.admin_exchange_return(p_id bigint, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v_new text;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt được yêu cầu.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  if r.status <> 'REQUESTED' then raise exception 'Yêu cầu này đã được xử lý (%).', r.status using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id for update;

  v_new := o.id || '-R' || r.id;
  perform set_config('laca.note', format('Đơn làm lại cả đơn cho yêu cầu #%s của đơn #%s', r.id, o.id), true);
  insert into public.orders (id, user_id, name, phone, email, address, ship, pay, voucher, sub, fee, disc, total,
                             status, items, table_no, payment_status, exchange_of)
  values (v_new, o.user_id, o.name, o.phone, o.email, o.address, o.ship, 'exchange', null, 0, 0, 0, 0,
          'confirmed', o.items, o.table_no, 'NOT_APPLICABLE', o.id);
  perform set_config('laca.note', '', true);
  update public.return_requests
     set status = 'EXCHANGED', replacement_order_id = v_new, admin_note = left(coalesce(p_note, ''), 500),
         decided_by = auth.uid(), decided_at = now(), updated_at = now()
   where id = r.id;
  return jsonb_build_object('status', 'EXCHANGED', 'order_id', v_new);
end $$;
revoke all on function public.admin_exchange_return(bigint, text) from public, anon;
grant execute on function public.admin_exchange_return(bigint, text) to authenticated;

-- ---------- 6. Khách xem yêu cầu: thêm số ảnh đã gửi (đường dẫn ảnh không trả về cho khách) ----------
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
