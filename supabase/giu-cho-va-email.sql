-- LaCa Coffee · Supabase: chống giam kho bằng đơn chờ thanh toán + email xác nhận / trạng thái đơn.
--   A. Mỗi số điện thoại tối đa 2 đơn online đang chờ thanh toán (PENDING, chưa hết hạn). Đơn thứ 3 bị từ chối, nên một người
--      không thể tạo hàng loạt đơn VietQR / MoMo rồi bỏ đó để "giam" hết món trong kho.
--   B. Hàng đợi email (email_outbox): đơn được xác nhận, đang giao, giao không thành công, đã giao, bị huỷ, đã hoàn tiền →
--      thêm một dòng vào hàng đợi; Edge Function send-order-email gửi qua Brevo. Gửi lỗi thì thử lại tối đa 3 lần.
--      Việc gửi email không bao giờ làm hỏng việc cập nhật đơn (lỗi chỉ được ghi lại).
-- Cách chạy: SQL Editor → New query → dán toàn bộ file → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy sau olm-level3.sql (dùng bảng order_status_history, refunds).

-- =====================================================================================
-- A. Giới hạn đơn chờ thanh toán theo số điện thoại
-- =====================================================================================
create index if not exists orders_pending_idx on public.orders (payment_expires_at) where payment_status = 'PENDING';

create or replace function public.order_pending_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_max   constant integer := 2;
  v_phone text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9); -- 0912… và +84912… là một số
  v_n     integer;
  v_list  text;
begin
  if coalesce(new.payment_status, '') <> 'PENDING' or length(v_phone) < 9 then return new; end if;
  -- 2 yêu cầu cùng số điện thoại tới cùng lúc: cái sau đợi cái trước xong rồi mới đếm
  perform pg_advisory_xact_lock(hashtext('laca-pending:' || v_phone));
  select count(*), string_agg(format('#%s (hết hạn %s)', id, to_char(payment_expires_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')), ', ' order by created_at)
    into v_n, v_list
    from public.orders
   where payment_status = 'PENDING' and status <> 'cancel' and payment_expires_at > now()
     and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) = v_phone;
  if v_n >= v_max then
    raise exception 'Đang chờ thanh toán: %', v_list using errcode = 'P0001', hint = 'pending_limit';
  end if;
  return new;
end $$;
revoke all on function public.order_pending_limit() from public;
drop trigger if exists orders_pending_limit on public.orders;
create trigger orders_pending_limit before insert on public.orders
  for each row execute function public.order_pending_limit();

-- =====================================================================================
-- B. Email xác nhận và trạng thái đơn
-- =====================================================================================
-- Cấu hình riêng tư (chỉ máy chủ đọc được): địa chỉ Edge Function và mã bí mật dùng khi database gọi function.
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config (key, value)
values ('email_function_url', 'https://olokivnwaldbubjzvzau.supabase.co/functions/v1/send-order-email'),
       ('email_hook_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  order_id text references public.orders (id) on delete cascade,
  kind text not null,                 -- confirmed | shipping | delivery_failed | done | cancel | refund
  to_email text not null,
  to_name text,
  note text,
  status text not null default 'PENDING' check (status in ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED')),
  attempts integer not null default 0,
  last_error text,
  provider_id text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index if not exists email_outbox_todo_idx on public.email_outbox (id) where status in ('PENDING', 'FAILED', 'SENDING');
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
-- admin xem được nhật ký email (chỉ đọc)
grant select on public.email_outbox to authenticated;
drop policy if exists "email_outbox: admin xem" on public.email_outbox;
create policy "email_outbox: admin xem" on public.email_outbox for select to authenticated using (public.is_admin());

-- thêm 1 email vào hàng đợi; không có email (khách lẻ không nhập, tài khoản không có email) thì bỏ qua
create or replace function public.laca_email(p_order text, p_kind text, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_to text;
begin
  select * into o from public.orders where id = p_order;
  if not found then return; end if;
  v_to := nullif(trim(o.email), '');
  if v_to is null and o.user_id is not null then select email into v_to from auth.users where id = o.user_id; end if;
  if v_to is null or v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
  insert into public.email_outbox (order_id, kind, to_email, to_name, note) values (o.id, p_kind, lower(v_to), o.name, nullif(p_note, ''));
exception when others then
  raise warning 'laca_email(%): %', p_order, sqlerrm; -- email lỗi không được làm hỏng việc cập nhật đơn
end $$;
revoke all on function public.laca_email(text, text, text) from public, anon, authenticated;

-- đơn đổi trạng thái → chọn loại email
create or replace function public.email_order_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; k text;
begin
  select * into o from public.orders where id = new.order_id;
  if not found then return new; end if;
  if new.from_status is null then
    -- đơn mới: COD / tại quầy / làm lại món được xác nhận ngay; đơn online đợi tới khi có tiền
    if coalesce(new.to_payment, 'NOT_APPLICABLE') in ('NOT_APPLICABLE', 'UNPAID') then k := 'confirmed'; end if;
  elsif new.to_status is distinct from new.from_status then
    k := case new.to_status when 'shipping' then 'shipping' when 'delivery_failed' then 'delivery_failed'
                            when 'done' then 'done' when 'cancel' then 'cancel' end;
    -- đơn online chưa từng thanh toán rồi hết hạn: khách chưa nhận email xác nhận nào, không gửi email huỷ
    if k = 'cancel' and new.from_payment = 'PENDING' then k := null; end if;
  elsif new.to_payment = 'PAID' and new.from_payment is distinct from 'PAID' and o.status <> 'cancel' then
    k := 'confirmed';
  end if;
  if k is not null then
    perform public.laca_email(o.id, k, case k when 'delivery_failed' then o.delivery_note when 'cancel' then o.cancel_note end);
  end if;
  return new;
end $$;
revoke all on function public.email_order_history() from public;
drop trigger if exists order_history_email on public.order_status_history;
create trigger order_history_email after insert on public.order_status_history
  for each row execute function public.email_order_history();

create or replace function public.email_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' then
    perform public.laca_email(new.order_id, 'refund', new.amount::text);
  end if;
  return new;
end $$;
revoke all on function public.email_refund() from public;
drop trigger if exists refunds_email on public.refunds;
create trigger refunds_email after update of status on public.refunds
  for each row execute function public.email_refund();

-- gọi Edge Function send-order-email (qua pg_net, chạy sau khi giao dịch lưu xong). Chưa bật pg_net thì bỏ qua.
create or replace function public.email_kick()
returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if to_regproc('net.http_post') is null then return; end if;
  if not exists (select 1 from public.email_outbox
                  where status = 'PENDING' or (status = 'FAILED' and attempts < 3)
                     or (status = 'SENDING' and claimed_at < now() - interval '10 minutes')) then return; end if;
  select value into v_url from public.app_config where key = 'email_function_url';
  select value into v_secret from public.app_config where key = 'email_hook_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', v_secret);
exception when others then
  raise warning 'email_kick: %', sqlerrm;
end $$;
revoke all on function public.email_kick() from public, anon, authenticated;

create or replace function public.email_outbox_kick() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.email_kick(); return null; end $$;
revoke all on function public.email_outbox_kick() from public;
drop trigger if exists email_outbox_kick on public.email_outbox;
create trigger email_outbox_kick after insert on public.email_outbox
  for each statement execute function public.email_outbox_kick();

-- Edge Function nhận việc: khoá tối đa p_limit email (SKIP LOCKED: 2 lần gọi cùng lúc không gửi trùng)
create or replace function public.email_claim(p_limit integer default 20)
returns setof public.email_outbox
language sql security definer set search_path = public as $$
  update public.email_outbox e set status = 'SENDING', attempts = e.attempts + 1, claimed_at = now()
   where e.id in (select id from public.email_outbox
                   where status = 'PENDING' or (status = 'FAILED' and attempts < 3)
                      or (status = 'SENDING' and claimed_at < now() - interval '10 minutes')
                   order by id limit greatest(1, least(coalesce(p_limit, 20), 50))
                   for update skip locked)
  returning e.*;
$$;
revoke all on function public.email_claim(integer) from public, anon, authenticated;
grant execute on function public.email_claim(integer) to service_role;

-- bật pg_net và lịch thử lại mỗi 5 phút (email lỗi do mạng / Brevo tạm thời)
do $$ begin
  create extension if not exists pg_net;
exception when others then raise notice 'Chưa bật được pg_net (%): bật ở Database → Extensions rồi chạy lại file này.', sqlerrm;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('laca-email-retry', '*/5 * * * *', 'select public.email_kick()');
  end if;
end $$;
