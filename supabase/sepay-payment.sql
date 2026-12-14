-- LaCa Coffee · Supabase: thanh toán SePay Sandbox (cột thanh toán, giao dịch, IPN, hết hạn).
-- Cách chạy: SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU schema.sql và gio-vang-ton-kho.sql.
--
-- Khớp với:
--   supabase/functions/create-sepay-payment     (tạo đơn PENDING + 1 dòng payment_transactions)
--   supabase/functions/get-sepay-payment-status (đọc trạng thái, chuyển EXPIRED khi quá hạn)
--   supabase/functions/sepay-webhook            (nhận IPN, gọi public.sepay_apply_ipn)

-- ========== 1. Cột thanh toán trên bảng orders ==========
alter table public.orders add column if not exists payment_status text;
alter table public.orders add column if not exists payment_provider text;
alter table public.orders add column if not exists sepay_invoice_number text;
alter table public.orders add column if not exists payment_expires_at timestamptz;
alter table public.orders add column if not exists paid_at timestamptz;
alter table public.orders add column if not exists payment_ref text;   -- transaction_id SePay
alter table public.orders add column if not exists payment_note text;  -- ghi chú cho admin (thiếu tiền, trả sau khi huỷ...)

update public.orders set payment_status = 'NOT_APPLICABLE' where payment_status is null;
alter table public.orders alter column payment_status set default 'NOT_APPLICABLE';
alter table public.orders alter column payment_status set not null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_status_chk') then
    -- NOT VALID: chỉ kiểm tra dòng mới/được sửa, không làm hỏng dữ liệu cũ đã nhập tay
    alter table public.orders add constraint orders_payment_status_chk check (payment_status in
      ('NOT_APPLICABLE', 'UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'PARTIALLY_REFUNDED', 'REFUNDED')) not valid;
  end if;
end $$;

create unique index if not exists orders_sepay_invoice_uidx on public.orders (sepay_invoice_number) where sepay_invoice_number is not null;
create index if not exists orders_payment_pending_idx on public.orders (payment_expires_at) where payment_status = 'PENDING';

-- ========== 2. Bảng giao dịch thanh toán ==========
create table if not exists public.payment_transactions (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  provider text not null,
  invoice_number text not null,
  amount integer not null check (amount >= 0),
  status text not null default 'PENDING',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- nếu bảng đã được tạo tay trước đó thì bổ sung cột còn thiếu
alter table public.payment_transactions add column if not exists transaction_id text;    -- transaction.transaction_id của SePay
alter table public.payment_transactions add column if not exists gateway_order_id text;  -- order.order_id của SePay
alter table public.payment_transactions add column if not exists paid_amount integer;
alter table public.payment_transactions add column if not exists paid_at timestamptz;
alter table public.payment_transactions add column if not exists raw jsonb;              -- payload IPN gần nhất
alter table public.payment_transactions add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'payment_tx_status_chk') then
    alter table public.payment_transactions add constraint payment_tx_status_chk
      check (status in ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'VOIDED', 'REFUNDED')) not valid;
  end if;
end $$;

create unique index if not exists payment_tx_invoice_uidx on public.payment_transactions (invoice_number);
create unique index if not exists payment_tx_txid_uidx on public.payment_transactions (provider, transaction_id) where transaction_id is not null;
create index if not exists payment_tx_order_idx on public.payment_transactions (order_id);

-- ========== 3. Nhật ký IPN (idempotency + audit trail) ==========
-- Mỗi thông báo có một event_key duy nhất = notification_type:transaction_id.
-- SePay gửi lại cùng thông báo → insert bị bỏ qua → không xử lý lần hai.
create table if not exists public.payment_webhook_events (
  id bigint generated always as identity primary key,
  provider text not null default 'sepay_sandbox',
  event_key text not null unique,
  notification_type text,
  invoice_number text,
  transaction_id text,
  amount numeric,
  result text,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
create index if not exists payment_webhook_events_invoice_idx on public.payment_webhook_events (invoice_number);

-- ========== 4. Quyền: khách không được tự ghi trạng thái thanh toán ==========
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_transactions from anon, authenticated;
revoke all on public.payment_webhook_events from anon, authenticated;
grant select on public.payment_transactions to authenticated;
grant select on public.payment_webhook_events to authenticated;

drop policy if exists "payment_tx: admin xem" on public.payment_transactions;
create policy "payment_tx: admin xem" on public.payment_transactions for select to authenticated using (public.is_admin());
drop policy if exists "webhook_events: admin xem" on public.payment_webhook_events;
create policy "webhook_events: admin xem" on public.payment_webhook_events for select to authenticated using (public.is_admin());

-- Trình duyệt vẫn được tự đặt đơn COD, nhưng KHÔNG được tạo đơn SePay / MoMo
-- hay tự ghi payment_status (trước đây ai cũng insert được payment_status = 'PAID').
drop policy if exists "orders: đặt đơn" on public.orders;
create policy "orders: đặt đơn" on public.orders for insert to anon, authenticated
  with check (
    status = 'confirmed'
    and (user_id is null or user_id = auth.uid())
    and payment_status = 'NOT_APPLICABLE'
    and sepay_invoice_number is null and paid_at is null and payment_ref is null
    and (pay not in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr') or public.is_admin())  -- admin vẫn tạo được đơn tại quầy
  );

-- Đơn SePay / MoMo không được khách tự huỷ (giống chặn ở js/order.js), tránh trường hợp
-- huỷ đơn đang chờ rồi tiền vẫn về, hoặc huỷ đơn đã trả mà không có hoàn tiền.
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
     and pay not in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr')        -- đơn thanh toán online: liên hệ cửa hàng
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

-- ========== 5. Xử lý IPN trong MỘT transaction ==========
-- Gọi từ Edge Function sepay-webhook bằng service_role. Trả về jsonb { result, order_id? }.
-- result: paid | already_paid | paid_after_cancel | duplicate | voided | order_not_found
--         | amount_mismatch | not_approved | missing_fields | ignored_type
create or replace function public.sepay_apply_ipn(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_type    text := upper(coalesce(p_payload ->> 'notification_type', ''));
  v_inv     text := nullif(trim(p_payload -> 'order' ->> 'order_invoice_number'), '');
  v_txid    text := nullif(trim(p_payload -> 'transaction' ->> 'transaction_id'), '');
  v_gw_id   text := p_payload -> 'order' ->> 'order_id';
  v_tx_stat text := upper(coalesce(p_payload -> 'transaction' ->> 'transaction_status', ''));
  v_amount  numeric;
  v_key     text;
  v_event   bigint;
  v_order   public.orders%rowtype;
  v_result  text;
begin
  begin
    v_amount := coalesce(nullif(p_payload -> 'transaction' ->> 'transaction_amount', ''),
                         nullif(p_payload -> 'order' ->> 'order_amount', ''))::numeric;
  exception when others then v_amount := null;
  end;

  v_key := v_type || ':' || coalesce(v_txid, 'inv-' || coalesce(v_inv, '?'));
  insert into public.payment_webhook_events (event_key, notification_type, invoice_number, transaction_id, amount, payload)
  values (v_key, v_type, v_inv, v_txid, v_amount, p_payload)
  on conflict (event_key) do nothing
  returning id into v_event;
  if v_event is null then
    return jsonb_build_object('result', 'duplicate');
  end if;

  if v_inv is null or v_txid is null then
    v_result := 'missing_fields';
  else
    -- khoá dòng đơn: chặn tranh chấp với get-sepay-payment-status (chuyển EXPIRED) và IPN gửi song song
    select * into v_order from public.orders where sepay_invoice_number = v_inv for update;

    if not found then
      v_result := 'order_not_found';

    elsif v_type = 'ORDER_PAID' then
      if v_tx_stat <> '' and v_tx_stat <> 'APPROVED' then
        v_result := 'not_approved';
      elsif v_amount is null or v_amount <> v_order.total then
        v_result := 'amount_mismatch';
        update public.orders
           set payment_note = format('IPN số tiền %s khác tổng đơn %s (giao dịch %s). Kiểm tra thủ công.', v_amount, v_order.total, v_txid)
         where id = v_order.id;
      elsif v_order.payment_status = 'PAID' then
        v_result := 'already_paid';
      else
        update public.payment_transactions
           set status = 'PAID', transaction_id = v_txid, gateway_order_id = v_gw_id,
               paid_amount = v_amount::integer, paid_at = now(), raw = p_payload, updated_at = now()
         where invoice_number = v_inv;
        if not found then
          insert into public.payment_transactions (order_id, provider, invoice_number, amount, status, transaction_id,
                                                   gateway_order_id, paid_amount, paid_at, raw)
          values (v_order.id, 'sepay_sandbox', v_inv, v_order.total, 'PAID', v_txid, v_gw_id, v_amount::integer, now(), p_payload);
        end if;

        if v_order.status = 'cancel' then
          -- tiền về sau khi đơn đã hết hạn/huỷ (tồn kho đã được trả lại): ghi nhận tiền, admin hoàn tiền thủ công
          v_result := 'paid_after_cancel';
          update public.orders
             set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid,
                 payment_note = 'Tiền về sau khi đơn đã huỷ/hết hạn. Đã tạo khoản hoàn tiền chờ xử lý (mục Hoàn tiền).'
           where id = v_order.id;
        else
          v_result := 'paid';
          update public.orders
             set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid, payment_note = null
           where id = v_order.id;
        end if;
      end if;

    elsif v_type = 'TRANSACTION_VOID' then
      v_result := 'voided';
      update public.payment_transactions
         set status = 'VOIDED', raw = p_payload, updated_at = now()
       where invoice_number = v_inv;
      update public.orders
         set payment_status = 'FAILED',
             status = case when status = 'confirmed' then 'cancel' else status end,  -- chưa pha thì huỷ, trả kho
             payment_note = format('SePay huỷ giao dịch %s.', v_txid)
       where id = v_order.id;

    else
      v_result := 'ignored_type';
    end if;
  end if;

  update public.payment_webhook_events set result = v_result where id = v_event;
  return jsonb_build_object('result', v_result, 'order_id', v_order.id);
end $$;
revoke all on function public.sepay_apply_ipn(jsonb) from public, anon, authenticated;
grant execute on function public.sepay_apply_ipn(jsonb) to service_role;

-- ========== 6. Tự huỷ đơn PENDING quá hạn (không cần khách quay lại trang) ==========
create or replace function public.sepay_expire_pending()
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with expired as (
    update public.orders
       set payment_status = 'EXPIRED', status = 'cancel'   -- trigger orders_stock trả lại tồn kho
     where payment_status = 'PENDING' and payment_expires_at is not null and payment_expires_at <= now()
    returning id
  ), tx as (
    update public.payment_transactions t
       set status = 'EXPIRED', updated_at = now()
      from expired e
     where t.order_id = e.id and t.status = 'PENDING'
    returning t.id
  )
  select count(*) into n from expired;
  return n;
end $$;
revoke all on function public.sepay_expire_pending() from public, anon, authenticated;
grant execute on function public.sepay_expire_pending() to service_role;

-- Chạy mỗi phút nếu đã bật pg_cron (Dashboard → Database → Extensions → pg_cron).
-- Chưa bật thì bỏ qua; get-sepay-payment-status vẫn chuyển EXPIRED khi khách kiểm tra.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('laca-sepay-expire', '* * * * *', 'select public.sepay_expire_pending()');
  end if;
end $$;
