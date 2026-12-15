-- LaCa Coffee · Supabase: quản lý vòng đời đơn hàng mức 3 (theo tài liệu OLM).
--   1. Webhook VietQR kiểm tra đúng TÀI KHOẢN NHẬN tiền (mục 8 của tài liệu)
--   2. Tách "Đã giao" (done = DELIVERED) và "Hoàn tất" (completed = COMPLETED):
--      khách bấm "Đã nhận món" hoặc hệ thống tự hoàn tất sau 24 giờ (hết hạn báo lỗi món)
--   3. Đổi món (Exchange): yêu cầu trả hàng có thể được giải quyết bằng "làm lại món" thay vì hoàn tiền
--   4. Giao không thành công (delivery_failed): giao lại hoặc huỷ đơn (COD: giao dịch tiền mặt chuyển VOIDED)
--   5. Thông báo cho khách (bảng notifications) và đối soát thanh toán cho admin (admin_reconciliation)
-- Cách chạy: SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU CÙNG: sepay-payment.sql → olm-level2.sql → sepay-vietqr.sql → cod-va-the.sql → olm-level3.sql.

-- =====================================================================================
-- 0. Cột và trạng thái mới
-- =====================================================================================
-- [1] Thêm cột `completed_at` (kiểu `timestamptz`: ngày giờ kèm múi giờ) vào bảng `public.orders`
--     để lưu mốc thời gian đơn hàng chuyển sang trạng thái 'completed' (do trigger `order_guard_transition` tự gán `now()`).
--     Dùng `add column if not exists` để có thể chạy lại script nhiều lần (idempotent) mà không báo lỗi nếu cột đã tồn tại.
alter table public.orders add column if not exists completed_at timestamptz;
-- [2] Thêm cột `delivery_note` (kiểu `text`: chuỗi ký tự độ dài linh hoạt) vào bảng `public.orders`
--     để lưu lý do giao hàng thất bại khi admin cập nhật trạng thái 'delivery_failed' qua hàm `admin_set_status`,
--     đồng thời hiển thị trong nội dung thông báo gửi khách hàng (`notify_order_history` -> `public.notifications`).
alter table public.orders add column if not exists delivery_note text;            -- lý do giao không thành công
-- [3] Thêm cột `exchange_of` (kiểu `text`, khóa ngoại tự tham chiếu `public.orders(id)`) vào bảng `public.orders`
--     để liên kết đơn làm lại món (tạo bởi `admin_exchange_return`) với đơn hàng gốc (và bỏ qua tích điểm trong `order_loyalty`).
--     `on delete set null` giúp nếu đơn gốc bị xóa, giá trị `exchange_of` tự đặt về NULL thay vì lỗi ràng buộc khóa ngoại.
alter table public.orders add column if not exists exchange_of text references public.orders (id) on delete set null; -- đơn làm lại món cho đơn nào

-- orders.status: thêm 'completed' và 'delivery_failed'
do $$
declare r record;
begin
  for r in select c.conname from pg_constraint c
            where c.contype = 'c' and c.conrelid = 'public.orders'::regclass
              and pg_get_constraintdef(c.oid) ilike '%making%' and pg_get_constraintdef(c.oid) not ilike '%completed%'
  loop
    execute format('alter table public.orders drop constraint %I', r.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'orders_status_chk') then
    alter table public.orders add constraint orders_status_chk
      check (status in ('confirmed', 'making', 'shipping', 'delivery_failed', 'done', 'completed', 'cancel'));
  end if;
end $$;

-- return_requests: khách chọn cách xử lý (hoàn tiền / làm lại món) và trạng thái EXCHANGED
alter table public.return_requests add column if not exists resolution text not null default 'refund';
alter table public.return_requests add column if not exists replacement_order_id text references public.orders (id) on delete set null;
do $$
declare r record;
begin
  for r in select c.conname from pg_constraint c
            where c.contype = 'c' and c.conrelid = 'public.return_requests'::regclass
              and pg_get_constraintdef(c.oid) ilike '%REFUNDED%' and pg_get_constraintdef(c.oid) not ilike '%EXCHANGED%'
  loop
    execute format('alter table public.return_requests drop constraint %I', r.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'return_requests_status_chk') then
    alter table public.return_requests add constraint return_requests_status_chk
      check (status in ('REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED', 'EXCHANGED'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'return_requests_resolution_chk') then
    alter table public.return_requests add constraint return_requests_resolution_chk check (resolution in ('refund', 'remake'));
  end if;
end $$;

-- =====================================================================================
-- 1. Webhook VietQR: kiểm tra tài khoản nhận
-- =====================================================================================
-- Edge Function sepay-bank-webhook truyền p_account = secret SEPAY_QR_ACCOUNT (tài khoản in trên mã QR).
-- Giao dịch vào một tài khoản khác (VD một tài khoản khác cùng liên kết SePay) → result 'wrong_account', đơn không đổi.
-- result: paid | paid_after_cancel | already_paid | duplicate | ignored_out | wrong_account | no_code | order_not_found | underpaid
create or replace function public.sepay_bank_apply(p_payload jsonb, p_account text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sepay_id text := nullif(trim(p_payload ->> 'id'), '');
  v_type     text := lower(coalesce(p_payload ->> 'transferType', ''));
  v_ref      text := nullif(trim(p_payload ->> 'referenceCode'), '');
  v_want     text := nullif(regexp_replace(coalesce(p_account, ''), '\s', '', 'g'), '');
  v_acc      text := regexp_replace(coalesce(p_payload ->> 'accountNumber', ''), '\s', '', 'g');
  v_sub      text := regexp_replace(coalesce(p_payload ->> 'subAccount', ''), '\s', '', 'g');
  v_amount   numeric;
  v_text     text;
  v_code     text;
  v_key      text;
  v_event    bigint;
  v_order    public.orders%rowtype;
  v_result   text;
  v_txid     text;
begin
  begin v_amount := (p_payload ->> 'transferAmount')::numeric; exception when others then v_amount := null; end;
  v_txid := coalesce(v_sepay_id, v_ref, 'no-id');

  -- 1. chống trùng: mỗi giao dịch SePay (id) chỉ xử lý một lần
  v_key := 'BANK:' || coalesce(v_sepay_id, coalesce(v_ref, '?') || ':' || v_type || ':' || coalesce(v_amount::text, '?'));
  insert into public.payment_webhook_events (provider, event_key, notification_type, transaction_id, amount, payload)
  values ('sepay_qr', v_key, 'transfer_' || coalesce(nullif(v_type, ''), '?'), v_txid, v_amount, p_payload)
  on conflict (event_key) do nothing
  returning id into v_event;
  if v_event is null then return jsonb_build_object('result', 'duplicate'); end if;

  -- 2. chỉ nhận tiền vào
  if v_type <> 'in' then
    v_result := 'ignored_out';
  -- 3. đúng tài khoản nhận (số tài khoản chính hoặc tài khoản ảo VA)
  elsif v_want is not null and v_acc <> v_want and v_sub <> v_want then
    v_result := 'wrong_account';
  else
    -- 4. tách mã đơn dù nằm đầu, giữa hay cuối nội dung
    v_text := upper(concat_ws(' ', p_payload ->> 'code', p_payload ->> 'content', p_payload ->> 'description'));
    v_code := substring(v_text from 'DH[0-9]{8}');
    if v_code is null then
      v_result := 'no_code';
    else
      select * into v_order from public.orders where payment_code = v_code and payment_provider = 'sepay_qr' for update;
      if not found then
        v_result := 'order_not_found';

      -- 5. chống chuyển thiếu tiền
      elsif v_amount is null or v_amount < v_order.total then
        v_result := 'underpaid';
        update public.orders
           set payment_note = concat_ws(' | ', payment_note, format('Chuyển thiếu: nhận %s đ / cần %s đ (giao dịch SePay %s). Liên hệ khách để bổ sung hoặc hoàn tiền.', v_amount, v_order.total, v_txid))
         where id = v_order.id;

      elsif v_order.payment_status in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') then
        v_result := 'already_paid';
        update public.orders
           set payment_note = concat_ws(' | ', payment_note, format('Nhận thêm một lần chuyển %s đ (giao dịch SePay %s) sau khi đơn đã thanh toán. Cần hoàn tiền thủ công.', v_amount, v_txid))
         where id = v_order.id;

      -- 6. ghi nhận thanh toán
      else
        update public.payment_transactions
           set status = 'PAID', transaction_id = v_txid, gateway_order_id = v_ref,
               paid_amount = v_amount::integer, paid_at = now(), raw = p_payload, updated_at = now()
         where order_id = v_order.id and provider = 'sepay_qr';
        if not found then
          insert into public.payment_transactions (order_id, provider, invoice_number, amount, status, transaction_id, gateway_order_id, paid_amount, paid_at, raw)
          values (v_order.id, 'sepay_qr', v_order.id, v_order.total, 'PAID', v_txid, v_ref, v_amount::integer, now(), p_payload);
        end if;
        perform set_config('laca.note', format('Biến động số dư SePay: +%s đ (%s)', v_amount, coalesce(p_payload ->> 'gateway', 'ngân hàng')), true);
        if v_order.status = 'cancel' then
          v_result := 'paid_after_cancel';  -- trigger orders_auto_refund tạo khoản hoàn tiền
          update public.orders
             set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid,
                 payment_note = 'Tiền về sau khi đơn đã huỷ/hết hạn. Đã tạo khoản hoàn tiền chờ xử lý (mục Hoàn tiền).'
           where id = v_order.id;
        else
          v_result := 'paid';
          update public.orders
             set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid,
                 payment_note = nullif(concat_ws(' | ', payment_note, case when v_amount > v_order.total
                                     then format('Khách chuyển dư %s đ, cần hoàn phần dư.', v_amount - v_order.total) end), '')
           where id = v_order.id;
        end if;
        perform set_config('laca.note', '', true);
      end if;
    end if;
  end if;

  update public.payment_webhook_events set result = v_result, invoice_number = coalesce(v_order.id, v_code) where id = v_event;
  return jsonb_build_object('result', v_result, 'order_id', v_order.id, 'code', v_code);
end $$;
revoke all on function public.sepay_bank_apply(jsonb, text) from public, anon, authenticated;
grant execute on function public.sepay_bank_apply(jsonb, text) to service_role;

-- bản cũ một tham số (function chưa deploy lại vẫn chạy được, nhưng không kiểm tài khoản)
create or replace function public.sepay_bank_apply(p_payload jsonb)
returns jsonb language sql security definer set search_path = public as $$ select public.sepay_bank_apply(p_payload, null) $$;
revoke all on function public.sepay_bank_apply(jsonb) from public, anon, authenticated;
grant execute on function public.sepay_bank_apply(jsonb) to service_role;

-- =====================================================================================
-- 2 + 4. Máy trạng thái mới
-- =====================================================================================
--   confirmed       → making | shipping | done | cancel
--   making          → shipping | done | cancel
--   shipping        → done | delivery_failed | cancel
--   delivery_failed → shipping (giao lại) | cancel (huỷ, trả kho; COD không thu được tiền)
--   done            → completed (khách xác nhận đã nhận, hoặc tự động sau 24 giờ)
--   completed, cancel: trạng thái cuối
create or replace function public.order_guard_transition() returns trigger
language plpgsql set search_path = public as $$
declare ok text[];
begin
  if new.status is distinct from old.status then
    ok := case old.status
      when 'confirmed'       then array['making', 'shipping', 'done', 'cancel']
      when 'making'          then array['shipping', 'done', 'cancel']
      when 'shipping'        then array['done', 'delivery_failed', 'cancel']
      when 'delivery_failed' then array['shipping', 'cancel']
      when 'done'            then array['completed']
      else array[]::text[] end;
    if not (new.status = any (ok)) then
      raise exception 'Không thể chuyển đơn % từ "%" sang "%".', old.id, old.status, new.status using errcode = 'P0001';
    end if;
    -- đơn thanh toán online chưa có tiền thì không được pha / giao
    if new.status in ('making', 'shipping', 'done') and coalesce(new.payment_status, 'NOT_APPLICABLE') in ('PENDING', 'EXPIRED', 'FAILED') then
      raise exception 'Đơn % chưa thanh toán (%), chưa thể chuyển sang "%".', old.id, new.payment_status, new.status using errcode = 'P0001';
    end if;
    -- đang có yêu cầu báo lỗi món thì chưa được hoàn tất
    if new.status = 'completed' and exists (select 1 from public.return_requests where order_id = old.id and status in ('REQUESTED', 'APPROVED')) then
      raise exception 'Đơn % đang có yêu cầu báo lỗi món chưa xử lý xong.', old.id using errcode = 'P0001';
    end if;
    if new.status = 'completed' then new.completed_at := now(); end if;
  end if;
  return new;
end $$;

-- =====================================================================================
-- 2. Hoàn tất đơn (DELIVERED → COMPLETED)
-- =====================================================================================
-- Khách bấm "Đã nhận món": đóng đơn, không gửi yêu cầu báo lỗi món được nữa.
create or replace function public.confirm_received(p_order_id text, p_phone text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or not public.order_owner_ok(o, p_phone) then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001';
  end if;
  if o.status = 'completed' then return jsonb_build_object('status', 'completed'); end if;
  if o.status <> 'done' then
    raise exception 'Chỉ xác nhận được khi đơn đã giao / đã phục vụ.' using errcode = 'P0001';
  end if;
  perform set_config('laca.note', 'Khách xác nhận đã nhận món', true);
  update public.orders set status = 'completed' where id = o.id;
  perform set_config('laca.note', '', true);
  return jsonb_build_object('status', 'completed');
end $$;
revoke all on function public.confirm_received(text, text) from public;
grant execute on function public.confirm_received(text, text) to anon, authenticated;

-- Hết 24 giờ sau khi giao mà không có yêu cầu báo lỗi đang mở → tự hoàn tất (pg_cron mỗi giờ)
create or replace function public.auto_complete_orders()
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform set_config('laca.note', 'Tự động hoàn tất: đã qua 24 giờ kể từ khi giao', true);
  update public.orders o set status = 'completed'
   where o.status = 'done'
     and coalesce((select max(h.created_at) from public.order_status_history h where h.order_id = o.id and h.to_status = 'done'), o.created_at)
         < now() - interval '24 hours'
     and not exists (select 1 from public.return_requests r where r.order_id = o.id and r.status in ('REQUESTED', 'APPROVED'));
  get diagnostics n = row_count;
  perform set_config('laca.note', '', true);
  return n;
end $$;
revoke all on function public.auto_complete_orders() from public, anon, authenticated;
grant execute on function public.auto_complete_orders() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('laca-auto-complete', '7 * * * *', 'select public.auto_complete_orders()');
  end if;
end $$;

-- Đánh giá món: đơn đã giao hoặc đã hoàn tất
drop policy if exists "reviews: khách đánh giá đơn đã giao" on public.reviews;
create policy "reviews: khách đánh giá đơn đã giao" on public.reviews for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = auth.uid() and o.status in ('done', 'completed')
        and o.items @> jsonb_build_array(jsonb_build_object('id', product_id))
    )
  );

-- Điểm: như olm-level2.sql, thêm 2 điều chỉnh: đơn "Hoàn tất" vẫn tính là đã giao; đơn làm lại món không cộng điểm/tem
create or replace function public.order_loyalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if new.user_id is null then return new; end if;

  if tg_op = 'INSERT' and upper(coalesce(new.voucher, '')) = 'LY10' then
    perform public.loyalty_post(new.user_id, new.id, 'redeem', '', 0, -9, 'Đổi 1 ly miễn phí (LY10)');
  end if;

  if new.status <> 'cancel' and new.exchange_of is null
     and (new.payment_status = 'PAID' or (coalesce(new.payment_status, 'NOT_APPLICABLE') = 'NOT_APPLICABLE' and new.status in ('done', 'completed'))) then
    perform public.loyalty_post(new.user_id, new.id, 'earn', '', floor(new.total / 10000.0)::int,
                                public.order_stamp_count(new.items), 'Tích điểm đơn ' || new.id);
  end if;

  if new.status = 'cancel' and (tg_op = 'INSERT' or old.status <> 'cancel') then
    select coalesce(sum(points), 0) as points, coalesce(sum(stamps), 0) as stamps into e
      from public.loyalty_ledger where order_id = new.id and kind in ('earn', 'refund');
    perform public.loyalty_post(new.user_id, new.id, 'reverse', '', (-e.points)::int, (-e.stamps)::int, 'Huỷ đơn ' || new.id);
    if exists (select 1 from public.loyalty_ledger where order_id = new.id and kind = 'redeem') then
      perform public.loyalty_post(new.user_id, new.id, 'unredeem', '', 0, 9, 'Trả lại 9 tem do huỷ đơn ' || new.id);
    end if;
  end if;
  return new;
end $$;

-- =====================================================================================
-- 3. Đổi món (Exchange): Return → làm lại món, không có Refund
-- =====================================================================================
-- Khách chọn mong muốn khi gửi yêu cầu: 'refund' (hoàn tiền) hoặc 'remake' (làm lại món). Admin vẫn quyết định cuối cùng.
create or replace function public.request_return(p_order_id text, p_phone text, p_reason text, p_note text, p_items jsonb, p_resolution text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if coalesce(p_resolution, '') not in ('refund', 'remake') then
    raise exception 'Chọn hoàn tiền hoặc làm lại món.' using errcode = 'P0001';
  end if;
  r := public.request_return(p_order_id, p_phone, p_reason, p_note, p_items);
  update public.return_requests set resolution = p_resolution where id = (r ->> 'id')::bigint;
  return r || jsonb_build_object('resolution', p_resolution);
end $$;
revoke all on function public.request_return(text, text, text, text, jsonb, text) from public;
grant execute on function public.request_return(text, text, text, text, jsonb, text) to anon, authenticated;

-- Admin chọn "Làm lại món": tạo đơn mới 0đ với đúng các món bị lỗi (giữ size, đường, đá, topping của đơn gốc),
-- trừ tồn kho như đơn thường, gửi về cùng địa chỉ / bàn. Yêu cầu chuyển EXCHANGED, không tạo khoản hoàn tiền.
create or replace function public.admin_exchange_return(p_id bigint, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.return_requests%rowtype;
  o public.orders%rowtype;
  it jsonb;
  line jsonb;
  v_items jsonb := '[]'::jsonb;
  v_new text;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt được yêu cầu.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  if r.status <> 'REQUESTED' then raise exception 'Yêu cầu này đã được xử lý (%).', r.status using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id for update;

  for it in select * from jsonb_array_elements(r.items) loop
    line := null;
    select l into line from jsonb_array_elements(o.items) l where l ->> 'id' = it ->> 'id' limit 1;
    if line is null then raise exception 'Món % không có trong đơn gốc.', it ->> 'id' using errcode = 'P0001'; end if;
    v_items := v_items || jsonb_build_array(line || jsonb_build_object('qty', (it ->> 'qty')::int));
  end loop;

  v_new := o.id || '-R' || r.id;
  perform set_config('laca.note', format('Đơn làm lại món cho yêu cầu #%s của đơn #%s', r.id, o.id), true);
  insert into public.orders (id, user_id, name, phone, email, address, ship, pay, voucher, sub, fee, disc, total,
                             status, items, table_no, payment_status, exchange_of)
  values (v_new, o.user_id, o.name, o.phone, o.email, o.address, o.ship, 'exchange', null, 0, 0, 0, 0,
          'confirmed', v_items, o.table_no, 'NOT_APPLICABLE', o.id);
  perform set_config('laca.note', '', true);

  update public.return_requests
     set status = 'EXCHANGED', replacement_order_id = v_new, admin_note = left(coalesce(p_note, ''), 500),
         decided_by = auth.uid(), decided_at = now(), updated_at = now()
   where id = r.id;
  return jsonb_build_object('status', 'EXCHANGED', 'order_id', v_new);
end $$;
revoke all on function public.admin_exchange_return(bigint, text) from public, anon;
grant execute on function public.admin_exchange_return(bigint, text) to authenticated;

-- Khách xem yêu cầu: thêm resolution và mã đơn làm lại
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
               'refunds', coalesce((select jsonb_agg(jsonb_build_object('amount', f.amount, 'status', f.status, 'completed_at', f.completed_at) order by f.id)
                                      from public.refunds f where f.return_id = r.id), '[]'::jsonb))
             order by r.created_at desc)
        from public.return_requests r where r.order_id = o.id), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'return_id', f.return_id, 'amount', f.amount, 'status', f.status, 'completed_at', f.completed_at) order by f.id)
        from public.refunds f where f.order_id = o.id), '[]'::jsonb));
end $$;
revoke all on function public.get_order_returns(text, text) from public;
grant execute on function public.get_order_returns(text, text) to anon, authenticated;

-- =====================================================================================
-- 4. Admin đổi trạng thái kèm ghi chú (giao không thành công, giao lại, huỷ, hoàn tất)
-- =====================================================================================
create or replace function public.admin_set_status(p_id text, p_status text, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới đổi được trạng thái.' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Không tìm thấy đơn.' using errcode = 'P0001'; end if;
  if p_status = 'delivery_failed' and v_note is null then
    raise exception 'Ghi lý do giao không thành công để khách biết.' using errcode = 'P0001';
  end if;
  perform set_config('laca.note', coalesce(concat_ws(': ', case
      when p_status = 'delivery_failed' then 'Giao không thành công'
      when p_status = 'shipping' and o.status = 'delivery_failed' then 'Giao lại'
      when p_status = 'cancel' and o.status = 'delivery_failed' then 'Huỷ sau khi giao không thành công'
      when p_status = 'cancel' then 'Cửa hàng huỷ đơn'
      when p_status = 'completed' then 'Cửa hàng xác nhận hoàn tất' end, v_note), ''), true);
  update public.orders
     set status = p_status,
         delivery_note = case when p_status = 'delivery_failed' then v_note else delivery_note end,
         cancel_reason = case when p_status = 'cancel' then case when o.status = 'delivery_failed' then 'delivery_failed' else 'store' end else cancel_reason end,
         cancel_note = case when p_status = 'cancel' then v_note else cancel_note end
   where id = o.id;
  perform set_config('laca.note', '', true);
  return jsonb_build_object('status', p_status);
end $$;
revoke all on function public.admin_set_status(text, text, text) from public, anon;
grant execute on function public.admin_set_status(text, text, text) to authenticated;

-- =====================================================================================
-- 5a. Thông báo cho khách (tài khoản thành viên)
-- =====================================================================================
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id text references public.orders (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create or replace function public.laca_vnd(n numeric) returns text
language sql immutable as $$ select replace(to_char(coalesce(n, 0), 'FM999G999G999'), ',', '.') || 'đ' $$;

create or replace function public.laca_notify(p_user uuid, p_order text, p_kind text, p_title text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, order_id, kind, title, body, link)
  select p_user, p_order, p_kind, p_title, p_body, case when p_order is not null then 'track-' || p_order end
   where p_user is not null;
$$;
revoke all on function public.laca_notify(uuid, text, text, text, text) from public, anon, authenticated;

-- Mỗi dòng lịch sử trạng thái → một thông báo (bỏ qua việc do chính khách làm, như tự huỷ hay bấm "Đã nhận món")
create or replace function public.notify_order_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; t text; b text; k text;
begin
  select * into o from public.orders where id = new.order_id;
  if not found or o.user_id is null or new.from_status is null or new.actor is not distinct from o.user_id then return new; end if;
  if new.to_status is distinct from new.from_status then
    k := 'status:' || new.to_status;
    t := case new.to_status
      when 'making' then format('Barista đang pha đơn #%s', o.id)
      when 'shipping' then case when new.from_status = 'delivery_failed' then format('Đơn #%s đang được giao lại', o.id)
                                when o.ship = 'table' then format('Đơn #%s đang được mang ra bàn %s', o.id, coalesce(o.table_no, ''))
                                when o.ship = 'pickup' then format('Đơn #%s đã sẵn sàng, mời bạn tới lấy', o.id)
                                else format('Đơn #%s đang trên đường giao', o.id) end
      when 'delivery_failed' then format('Giao đơn #%s không thành công', o.id)
      when 'done' then format('Đơn #%s đã giao xong', o.id)
      when 'completed' then format('Đơn #%s đã hoàn tất', o.id)
      when 'cancel' then format('Đơn #%s đã bị huỷ', o.id)
      else format('Đơn #%s: %s', o.id, new.to_status) end;
    -- chỉ dùng nội dung dành cho khách (delivery_note, cancel_note); không dùng ghi chú nội bộ như payment_note
    b := case new.to_status
      when 'delivery_failed' then coalesce(nullif(o.delivery_note, ''), 'Tài xế chưa giao được món') || '. LaCa sẽ liên hệ để giao lại.'
      when 'done' then 'Món có vấn đề? Báo LaCa trong 24 giờ để được hoàn tiền hoặc làm lại món.'
      when 'completed' then 'Cảm ơn bạn đã chọn LaCa! Đánh giá món để người sau chọn dễ hơn nhé.'
      when 'cancel' then nullif(concat_ws(' ',
                           case when new.to_payment = 'EXPIRED' then 'Phiên thanh toán đã hết hạn.' end,
                           case when o.cancel_reason = 'delivery_failed' then 'Đơn không giao được.' end,
                           nullif(o.cancel_note, ''),
                           case when o.payment_status in ('PAID', 'PARTIALLY_REFUNDED') then 'Khoản hoàn tiền đã được tạo.' end), '')
      end;
  elsif new.to_payment is distinct from new.from_payment then
    k := 'payment:' || new.to_payment;
    t := case new.to_payment
      when 'PAID' then format('Đã nhận thanh toán đơn #%s', o.id)
      when 'EXPIRED' then format('Phiên thanh toán đơn #%s đã hết hạn', o.id)
      when 'FAILED' then format('Thanh toán đơn #%s không thành công', o.id) end;
    b := case new.to_payment when 'PAID' then public.laca_vnd(o.total) || ' · đơn sẽ được pha ngay.' end;
  end if;
  if t is not null then perform public.laca_notify(o.user_id, o.id, k, t, b); end if;
  return new;
end $$;
revoke all on function public.notify_order_history() from public;
drop trigger if exists order_history_notify on public.order_status_history;
create trigger order_history_notify after insert on public.order_status_history
  for each row execute function public.notify_order_history();

create or replace function public.notify_return() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.user_id is not null then
    if new.status = 'APPROVED' then
      perform public.laca_notify(new.user_id, new.order_id, 'return:APPROVED', format('Yêu cầu #%s đã được duyệt', new.id),
        format('LaCa sẽ hoàn %s cho đơn #%s.%s', public.laca_vnd(new.approved_amount), new.order_id, coalesce(' ' || nullif(new.admin_note, ''), '')));
    elsif new.status = 'REJECTED' then
      perform public.laca_notify(new.user_id, new.order_id, 'return:REJECTED', format('Yêu cầu #%s chưa được duyệt', new.id), nullif(new.admin_note, ''));
    elsif new.status = 'EXCHANGED' then
      perform public.laca_notify(new.user_id, new.replacement_order_id, 'return:EXCHANGED', format('LaCa đang làm lại món cho đơn #%s', new.order_id),
        format('Đơn làm lại #%s (miễn phí).%s', new.replacement_order_id, coalesce(' ' || nullif(new.admin_note, ''), '')));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.notify_return() from public;
drop trigger if exists return_requests_notify on public.return_requests;
create trigger return_requests_notify after update of status on public.return_requests
  for each row execute function public.notify_return();

create or replace function public.notify_refund() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' then
    select user_id into u from public.orders where id = new.order_id;
    perform public.laca_notify(u, new.order_id, 'refund:COMPLETED', format('Đã hoàn %s cho đơn #%s', public.laca_vnd(new.amount), new.order_id),
      'Tiền về theo phương thức bạn đã thanh toán (đơn tiền mặt nhận tại cửa hàng).');
  end if;
  return new;
end $$;
revoke all on function public.notify_refund() from public;
drop trigger if exists refunds_notify on public.refunds;
create trigger refunds_notify after update of status on public.refunds
  for each row execute function public.notify_refund();

-- khách đánh dấu đã đọc (p_ids null = tất cả)
create or replace function public.mark_notifications_read(p_ids bigint[])
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
drop policy if exists "notifications: của mình" on public.notifications;
create policy "notifications: của mình" on public.notifications for select to authenticated using (user_id = auth.uid());
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then null; end $$;

-- =====================================================================================
-- 5b. Đối soát thanh toán (Automated reconciliation) cho admin
-- =====================================================================================
-- So khớp 3 nguồn: đơn hàng (orders) ↔ giao dịch (payment_transactions) ↔ thông báo từ cổng (payment_webhook_events),
-- cộng thêm khoản hoàn (refunds). Mỗi chênh lệch là một "vấn đề" có khoá riêng; admin xử lý xong thì đánh dấu.
create table if not exists public.reconciliation_resolved (
  issue_key text primary key,
  note text,
  resolved_by uuid,
  resolved_at timestamptz not null default now()
);
alter table public.reconciliation_resolved enable row level security;
revoke all on public.reconciliation_resolved from anon, authenticated;

create or replace function public.admin_reconciliation(p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới xem được đối soát.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'since', v_since,
    -- tổng hợp theo cổng thanh toán
    'summary', coalesce((
      select jsonb_agg(s order by s.provider) from (
        select o.payment_provider as provider,
               count(*) as orders,
               count(*) filter (where o.payment_status in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')) as paid_orders,
               coalesce(sum(o.total) filter (where o.payment_status in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')), 0) as order_total,
               coalesce((select sum(t.paid_amount) from public.payment_transactions t join public.orders x on x.id = t.order_id
                          where t.status = 'PAID' and t.provider = o.payment_provider and x.created_at >= v_since), 0) as received,
               coalesce((select sum(f.amount) from public.refunds f join public.orders x on x.id = f.order_id
                          where f.status = 'COMPLETED' and x.payment_provider = o.payment_provider and x.created_at >= v_since), 0) as refunded,
               count(*) filter (where o.payment_status in ('PENDING', 'UNPAID')) as waiting,
               count(*) filter (where o.payment_status in ('EXPIRED', 'FAILED')) as unpaid_closed
          from public.orders o
         where o.created_at >= v_since and o.payment_provider is not null
         group by o.payment_provider) s), '[]'::jsonb),
    'resolved', (select count(*) from public.reconciliation_resolved),
    'issues', coalesce((
      select jsonb_agg(i order by i.at desc) from (
        -- a. thông báo từ cổng thanh toán không khớp đơn nào / sai tiền / sai tài khoản / tiền về sau khi huỷ
        select 'evt:' || e.id as key, e.result as kind, e.provider, e.invoice_number as order_id, e.amount,
               left(coalesce(e.payload ->> 'content', e.payload ->> 'description', e.payload ->> 'message', e.notification_type, ''), 120) as detail,
               e.received_at as at
          from public.payment_webhook_events e
         where e.received_at >= v_since
           and e.result in ('underpaid', 'order_not_found', 'no_code', 'wrong_account', 'already_paid', 'paid_after_cancel', 'amount_mismatch', 'missing_fields')
        union all
        -- b. đơn ghi "Đã thanh toán" nhưng không có giao dịch PAID tương ứng
        select 'nottx:' || o.id, 'missing_tx', o.payment_provider, o.id, o.total::numeric, 'Đơn đã thanh toán nhưng thiếu giao dịch', o.paid_at
          from public.orders o
         where o.created_at >= v_since and o.payment_provider is not null
           and o.payment_status in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
           and not exists (select 1 from public.payment_transactions t where t.order_id = o.id and t.status in ('PAID', 'REFUNDED'))
        union all
        -- c. tiền thực nhận khác tổng đơn (chuyển dư)
        select 'diff:' || t.id, case when t.paid_amount > o.total then 'overpaid' else 'amount_diff' end, t.provider, o.id,
               (t.paid_amount - o.total)::numeric, format('Nhận %s / đơn %s', public.laca_vnd(t.paid_amount), public.laca_vnd(o.total)), t.paid_at
          from public.payment_transactions t join public.orders o on o.id = t.order_id
         where o.created_at >= v_since and t.status = 'PAID' and t.paid_amount is not null and t.paid_amount <> o.total
        union all
        -- d. chờ thanh toán quá hạn mà chưa được đóng (pg_cron không chạy?)
        select 'stale:' || o.id, 'stale_pending', o.payment_provider, o.id, o.total::numeric, 'Quá hạn thanh toán nhưng vẫn PENDING', o.payment_expires_at
          from public.orders o
         where o.payment_status = 'PENDING' and o.payment_expires_at < now() - interval '5 minutes'
        union all
        -- e. khoản hoàn chờ quá 24 giờ hoặc bị lỗi
        select 'refund:' || f.id || ':' || f.status, case when f.status = 'FAILED' then 'refund_failed' else 'refund_overdue' end, f.method, f.order_id,
               f.amount::numeric, coalesce(f.note, ''), f.created_at
          from public.refunds f
         where (f.status = 'FAILED') or (f.status = 'PENDING' and f.created_at < now() - interval '24 hours')
        union all
        -- f. đơn COD đã giao mà chưa ghi nhận thu tiền
        select 'cod:' || o.id, 'cod_unpaid', 'cod', o.id, o.total::numeric, 'Đã giao nhưng chưa ghi nhận thu tiền mặt', o.created_at
          from public.orders o
         where o.created_at >= v_since and o.pay = 'cod' and o.payment_status = 'UNPAID' and o.status in ('done', 'completed')
      ) i
      where not exists (select 1 from public.reconciliation_resolved z where z.issue_key = i.key)), '[]'::jsonb));
end $$;
revoke all on function public.admin_reconciliation(integer) from public, anon;
grant execute on function public.admin_reconciliation(integer) to authenticated;

create or replace function public.admin_resolve_reconciliation(p_key text, p_note text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới xử lý được đối soát.' using errcode = '42501'; end if;
  insert into public.reconciliation_resolved (issue_key, note, resolved_by)
  values (left(p_key, 200), left(coalesce(p_note, ''), 300), auth.uid())
  on conflict (issue_key) do update set note = excluded.note, resolved_by = excluded.resolved_by, resolved_at = now();
  return true;
end $$;
revoke all on function public.admin_resolve_reconciliation(text, text) from public, anon;
grant execute on function public.admin_resolve_reconciliation(text, text) to authenticated;
