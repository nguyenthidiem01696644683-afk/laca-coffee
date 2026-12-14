-- LaCa Coffee · Supabase: thanh toán VietQR + webhook biến động số dư SePay (đúng mô hình trong tài liệu hướng dẫn).
-- Luồng: web hiện mã VietQR (số tiền + nội dung DHxxxxxxxx) → khách quét bằng app ngân hàng bất kỳ → tiền vào tài khoản
--        → SePay gửi webhook biến động số dư → function sepay-bank-webhook → hàm public.sepay_bank_apply bên dưới.
-- Cách chạy: SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU sepay-payment.sql và olm-level2.sql.

-- ========== 1. Mã thanh toán ghi trong nội dung chuyển khoản ==========
alter table public.orders add column if not exists payment_code text;
create unique index if not exists orders_payment_code_uidx on public.orders (payment_code) where payment_code is not null;

-- ========== 1b. Cho phép giá trị 'sepay_qr' ==========
-- Một số database có sẵn ràng buộc CHECK (tạo tay trên Dashboard) chỉ cho phép 'sepay_sandbox' / 'momo_sandbox'
-- ở orders.payment_provider, orders.pay hoặc payment_transactions.provider. Tìm và tạo lại có thêm 'sepay_qr'.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
     where c.contype = 'c'
       and c.conrelid in ('public.orders'::regclass, 'public.payment_transactions'::regclass)
       and pg_get_constraintdef(c.oid) ilike '%sepay_sandbox%'
       and pg_get_constraintdef(c.oid) not ilike '%sepay_qr%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    raise notice 'Đã bỏ ràng buộc cũ % trên %', r.conname, r.tbl;
  end loop;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_provider_check') then
    alter table public.orders add constraint orders_payment_provider_check
      check (payment_provider is null or payment_provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payment_transactions_provider_check') then
    alter table public.payment_transactions add constraint payment_transactions_provider_check
      check (provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr')) not valid;
  end if;
end $$;

-- ========== 2. Quyền: đơn VietQR cũng chỉ do máy chủ tạo, khách không tự huỷ ==========
drop policy if exists "orders: đặt đơn" on public.orders;
create policy "orders: đặt đơn" on public.orders for insert to anon, authenticated
  with check (
    status = 'confirmed'
    and (user_id is null or user_id = auth.uid())
    and payment_status = 'NOT_APPLICABLE'
    and sepay_invoice_number is null and paid_at is null and payment_ref is null and payment_code is null
    and (pay not in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr') or public.is_admin())  -- admin vẫn tạo được đơn tại quầy
  );
drop policy if exists "orders: khách tự huỷ" on public.orders;
create policy "orders: khách tự huỷ" on public.orders for update to authenticated
  using (user_id = auth.uid() and status = 'confirmed' and pay not in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr')) with check (status = 'cancel');

create or replace function public.cancel_order(p_id text, p_phone text, p_reason text, p_note text, p_refund jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.orders
     set status = 'cancel', cancel_reason = left(p_reason, 40), cancel_note = left(p_note, 300), refund = p_refund
   where id = p_id
     and status = 'confirmed'
     and pay not in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr')   -- đơn thanh toán online: liên hệ cửa hàng
     and created_at > now() - interval '7 minutes'
     and (
       (auth.uid() is not null and user_id = auth.uid())
       or (user_id is null and phone <> ''
           and regexp_replace(phone, '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'))
     );
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.cancel_order(text, text, text, text, jsonb) from public;
grant execute on function public.cancel_order(text, text, text, text, jsonb) to anon, authenticated;

-- ========== 3. Xử lý webhook biến động số dư ==========
-- Gọi từ Edge Function sepay-bank-webhook (đã kiểm header Authorization: Apikey ...) bằng service_role.
-- Theo tài liệu: chỉ nhận transferType = 'in'; tách mã đơn DHxxxxxxxx bằng regex từ code / content / description;
-- số tiền chuyển phải >= tổng đơn; chống xử lý trùng theo id giao dịch SePay.
-- result: paid | paid_after_cancel | already_paid | duplicate | ignored_out | no_code | order_not_found | underpaid
create or replace function public.sepay_bank_apply(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sepay_id text := nullif(trim(p_payload ->> 'id'), '');
  v_type     text := lower(coalesce(p_payload ->> 'transferType', ''));
  v_ref      text := nullif(trim(p_payload ->> 'referenceCode'), '');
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

  -- 1. chống trùng: mỗi giao dịch SePay (id) chỉ xử lý một lần, SePay gửi lại cũng bỏ qua
  v_key := 'BANK:' || coalesce(v_sepay_id, coalesce(v_ref, '?') || ':' || v_type || ':' || coalesce(v_amount::text, '?'));
  insert into public.payment_webhook_events (provider, event_key, notification_type, transaction_id, amount, payload)
  values ('sepay_qr', v_key, 'transfer_' || coalesce(nullif(v_type, ''), '?'), v_txid, v_amount, p_payload)
  on conflict (event_key) do nothing
  returning id into v_event;
  if v_event is null then return jsonb_build_object('result', 'duplicate'); end if;

  -- 2. chỉ nhận tiền vào (bỏ qua phí ngân hàng, tiền chuyển đi)
  if v_type <> 'in' then
    v_result := 'ignored_out';
  else
    -- 3. tách mã đơn dù nằm đầu, giữa hay cuối nội dung: "MBVCB.123 DH12345678 NGUYEN VAN A"
    v_text := upper(concat_ws(' ', p_payload ->> 'code', p_payload ->> 'content', p_payload ->> 'description'));
    v_code := substring(v_text from 'DH[0-9]{8}');
    if v_code is null then
      v_result := 'no_code';
    else
      select * into v_order from public.orders where payment_code = v_code and payment_provider = 'sepay_qr' for update;
      if not found then
        v_result := 'order_not_found';

      -- 4. chống chuyển thiếu tiền
      elsif v_amount is null or v_amount < v_order.total then
        v_result := 'underpaid';
        update public.orders
           set payment_note = concat_ws(' | ', payment_note, format('Chuyển thiếu: nhận %s đ / cần %s đ (giao dịch SePay %s). Liên hệ khách để bổ sung hoặc hoàn tiền.', v_amount, v_order.total, v_txid))
         where id = v_order.id;

      elsif v_order.payment_status in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') then
        v_result := 'already_paid';   -- khách chuyển 2 lần: ghi chú để cửa hàng hoàn lại lần sau
        update public.orders
           set payment_note = concat_ws(' | ', payment_note, format('Nhận thêm một lần chuyển %s đ (giao dịch SePay %s) sau khi đơn đã thanh toán. Cần hoàn tiền thủ công.', v_amount, v_txid))
         where id = v_order.id;

      -- 5. ghi nhận thanh toán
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
revoke all on function public.sepay_bank_apply(jsonb) from public, anon, authenticated;
grant execute on function public.sepay_bank_apply(jsonb) to service_role;
