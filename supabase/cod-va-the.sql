-- LaCa Coffee · Supabase: COD (tiền mặt khi nhận) đúng vòng đời OLM + lựa chọn "Thẻ qua MoMo" (momo_card).
-- COD: đơn do máy chủ tạo (tự tính giá) với payment_status = UNPAID → khi đơn chuyển "Đã giao" thì tự thành PAID
--      (đã thu tiền mặt), ghi lịch sử, rồi mới cộng điểm. Huỷ trước khi giao: vẫn UNPAID, không cần hoàn tiền.
--      Đây là ví dụ rõ nhất cho nguyên tắc OLM: trạng thái đơn và trạng thái thanh toán là hai vòng đời riêng.
-- Thẻ: orders.pay = 'momo_card', orders.payment_provider = 'momo_sandbox' (đi qua MoMo requestType payWithATM).
-- Cách chạy: SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU CÙNG: sepay-payment.sql → olm-level2.sql → sepay-vietqr.sql → cod-va-the.sql.

-- ========== 0. Dọn các ràng buộc CHECK tạo tay trên Dashboard ==========
-- Một số database có sẵn CHECK (VD orders_payment_status_check) không có giá trị mới như 'UNPAID', 'cod', 'momo_card', 'VOIDED'.
-- Bỏ các CHECK cũ thiếu giá trị đó; mục 1 bên dưới tạo lại bộ ràng buộc đầy đủ.
do $$
declare r record; d text;
begin
  for r in
    select c.oid, c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
     where c.contype = 'c'
       and c.conrelid in ('public.orders'::regclass, 'public.payment_transactions'::regclass)
  loop
    d := pg_get_constraintdef(r.oid);
    if (r.tbl::text like '%orders' and d ilike '%payment_status%' and d ilike '%PAID%' and d not ilike '%UNPAID%')
       or (d ilike '%sepay_sandbox%' and d not ilike '%cod%')                                   -- pay / provider thiếu 'cod'
       or (d ilike '%''momo_sandbox''%' and d ilike '%pay %' and d not ilike '%momo_card%')     -- orders.pay thiếu 'momo_card'
       or (r.tbl::text like '%payment_transactions' and d ilike '%status%' and d ilike '%PAID%' and d not ilike '%VOIDED%') then
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
      raise notice 'Đã bỏ ràng buộc cũ % trên %: %', r.conname, r.tbl, d;
    end if;
  end loop;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_status_chk') then
    alter table public.orders add constraint orders_payment_status_chk check (payment_status in
      ('NOT_APPLICABLE', 'UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'PARTIALLY_REFUNDED', 'REFUNDED')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payment_tx_status_chk') then
    alter table public.payment_transactions add constraint payment_tx_status_chk
      check (status in ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'VOIDED', 'REFUNDED')) not valid;
  end if;
end $$;

-- COD không có hạn thanh toán (thu tiền khi giao): cột hạn phải được để trống
alter table public.payment_transactions alter column expires_at drop not null;
alter table public.orders alter column payment_expires_at drop not null;

-- ========== 1. Cho phép provider 'cod' ==========
alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr', 'cod')) not valid;
alter table public.payment_transactions drop constraint if exists payment_transactions_provider_check;
alter table public.payment_transactions add constraint payment_transactions_provider_check
  check (provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr', 'cod')) not valid;

-- ========== 2. Quyền ==========
-- Đơn có thanh toán (online và COD) đều do máy chủ tạo để giá không bị sửa ở trình duyệt; admin vẫn tạo đơn tại quầy.
drop policy if exists "orders: đặt đơn" on public.orders;
create policy "orders: đặt đơn" on public.orders for insert to anon, authenticated
  with check (
    status = 'confirmed'
    and (user_id is null or user_id = auth.uid())
    and payment_status = 'NOT_APPLICABLE'
    and sepay_invoice_number is null and paid_at is null and payment_ref is null and payment_code is null
    and (pay not in ('sepay_sandbox', 'momo_sandbox', 'momo_card', 'sepay_qr', 'cod') or public.is_admin())
  );
-- Khách tự huỷ trong vài phút đầu: chỉ đơn COD / tại quầy (chưa thu tiền); đơn đã trả online thì liên hệ cửa hàng.
drop policy if exists "orders: khách tự huỷ" on public.orders;
create policy "orders: khách tự huỷ" on public.orders for update to authenticated
  using (user_id = auth.uid() and status = 'confirmed' and pay not in ('sepay_sandbox', 'momo_sandbox', 'momo_card', 'sepay_qr')) with check (status = 'cancel');

create or replace function public.cancel_order(p_id text, p_phone text, p_reason text, p_note text, p_refund jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.orders
     set status = 'cancel', cancel_reason = left(p_reason, 40), cancel_note = left(p_note, 300), refund = p_refund
   where id = p_id
     and status = 'confirmed'
     and pay not in ('sepay_sandbox', 'momo_sandbox', 'momo_card', 'sepay_qr')   -- đơn thanh toán online: liên hệ cửa hàng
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

-- ========== 3. Vòng đời thanh toán COD ==========
-- UNPAID --(đơn "Đã giao")--> PAID ; UNPAID --(huỷ)--> giữ UNPAID, giao dịch tiền mặt chuyển VOIDED.
create or replace function public.order_cod_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pay = 'cod' and new.payment_status = 'UNPAID' and new.status is distinct from old.status then
    if new.status = 'done' then
      new.payment_status := 'PAID';
      new.paid_at := now();
      new.payment_ref := coalesce(new.payment_ref, 'COD-' || new.id);
      update public.payment_transactions
         set status = 'PAID', paid_amount = new.total, paid_at = now(), transaction_id = coalesce(transaction_id, 'COD-' || new.id), updated_at = now()
       where order_id = new.id and provider = 'cod' and status = 'PENDING';
      perform set_config('laca.note', 'Đã giao và thu tiền mặt (COD)', true);   -- ghi chú cho order_status_history
    elsif new.status = 'cancel' then
      update public.payment_transactions set status = 'VOIDED', updated_at = now()
       where order_id = new.id and provider = 'cod' and status = 'PENDING';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.order_cod_payment() from public;
drop trigger if exists orders_cod_payment on public.orders;
-- tên bắt đầu "orders_cod" chạy trước "orders_guard_transition" (trigger BEFORE chạy theo thứ tự tên)
create trigger orders_cod_payment before update of status on public.orders
  for each row execute function public.order_cod_payment();

-- Đơn COD đang giao dở dang từ trước khi chạy file này (NOT_APPLICABLE) giữ nguyên; điểm vẫn cộng khi "Đã giao" như cũ.
