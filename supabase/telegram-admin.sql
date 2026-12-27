-- LaCa Coffee · Báo admin qua bot Telegram (bước 20)
-- Chạy SAU giu-cho-va-email.sql, thong-bao-admin.sql và email-admin.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- Cần trước: Supabase → Edge Functions → Secrets có TELEGRAM_BOT_TOKEN và TELEGRAM_CHAT_ID
-- (nhiều người nhận: ghi các id cách nhau bằng dấu phẩy, hoặc dùng id của nhóm Telegram – số âm).
-- Sau khi chạy file này: npx supabase functions deploy notify-telegram --no-verify-jwt --project-ref olokivnwaldbubjzvzau
--
-- Cách chạy:
--   1. Database thêm thông báo cho admin (bảng notifications, đã có từ thong-bao-admin.sql / shipper.sql…).
--   2. Trigger telegram_from_notif: loại việc nằm trong telegram_kinds → thêm 1 dòng vào hàng đợi telegram_outbox.
--      Cùng một việc gửi cho nhiều admin (nhiều dòng notifications trong cùng giao dịch) chỉ thành 1 tin Telegram.
--   3. Trigger trên telegram_outbox gọi Edge Function notify-telegram qua pg_net (kèm mã bí mật x-hook-secret).
--   4. Function gửi tin tới các chat id bằng API sendMessage của Telegram; lỗi thì pg_cron gọi lại mỗi 5 phút, tối đa 3 lần.
-- Bot token chỉ nằm trong Supabase Secrets, không có trong database hay code trình duyệt.
-- Tắt: update app_config set value = 'false' where key = 'telegram_on';

insert into public.app_config (key, value) values
  ('telegram_on', 'true'),
  ('telegram_kinds', 'admin:new_order,admin:cancel,admin:return,admin:refund,ship:accepted,ship:picked,ship:done,ship:failed,ship:released'),
  ('telegram_function_url', 'https://olokivnwaldbubjzvzau.supabase.co/functions/v1/notify-telegram')
on conflict (key) do nothing;

create table if not exists public.telegram_outbox (
  id bigint generated always as identity primary key,
  dedup text not null unique,                    -- loại việc + mã đơn + nội dung + giao dịch → nhiều admin chỉ 1 tin
  kind text not null,
  order_id text,
  title text not null,
  body text,
  status text not null default 'PENDING' check (status in ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts integer not null default 0,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.telegram_outbox enable row level security;   -- không policy: chỉ máy chủ (service role) đọc / ghi
revoke all on public.telegram_outbox from anon, authenticated;
create index if not exists telegram_outbox_todo_idx on public.telegram_outbox (id) where status in ('PENDING', 'FAILED', 'SENDING');

-- 1 thông báo admin mới → 1 tin chờ gửi
create or replace function public.telegram_from_notif()
returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_config where key like 'telegram_%');
begin
  if coalesce(cfg ->> 'telegram_on', 'true') <> 'true'
     or not (new.kind = any (string_to_array(replace(coalesce(cfg ->> 'telegram_kinds', ''), ' ', ''), ','))) then
    return null;
  end if;
  if not exists (select 1 from public.profiles where id = new.user_id and role = 'admin') then return null; end if;
  insert into public.telegram_outbox (dedup, kind, order_id, title, body)
  values (new.kind || ':' || coalesce(new.order_id, '') || ':' || md5(new.title || coalesce(new.body, '')) || ':' || txid_current(),
          new.kind, new.order_id, new.title, new.body)
  on conflict (dedup) do nothing;
  return null;
exception when others then
  raise warning 'telegram_from_notif: %', sqlerrm;   -- Telegram lỗi không được làm hỏng việc chính
  return null;
end $$;
revoke all on function public.telegram_from_notif() from public, anon, authenticated;
drop trigger if exists telegram_from_notif on public.notifications;
create trigger telegram_from_notif after insert on public.notifications
  for each row execute function public.telegram_from_notif();

-- gọi Edge Function (dùng chung mã bí mật email_hook_secret với hàm gửi email)
create or replace function public.telegram_kick()
returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if to_regproc('net.http_post') is null then return; end if;
  if not exists (select 1 from public.telegram_outbox
                  where status = 'PENDING' or (status = 'FAILED' and attempts < 3)
                     or (status = 'SENDING' and claimed_at < now() - interval '10 minutes')) then return; end if;
  select value into v_url from public.app_config where key = 'telegram_function_url';
  select value into v_secret from public.app_config where key = 'email_hook_secret';
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', v_secret);
exception when others then
  raise warning 'telegram_kick: %', sqlerrm;
end $$;
revoke all on function public.telegram_kick() from public, anon, authenticated;

create or replace function public.telegram_outbox_kick() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.telegram_kick(); return null; end $$;
revoke all on function public.telegram_outbox_kick() from public;
drop trigger if exists telegram_outbox_kick on public.telegram_outbox;
create trigger telegram_outbox_kick after insert on public.telegram_outbox
  for each statement execute function public.telegram_outbox_kick();

-- gửi lại tin lỗi mỗi 5 phút
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('laca-telegram-retry', '*/5 * * * *', 'select public.telegram_kick()');
  end if;
end $$;

-- Thử ngay (gửi 1 tin thử vào Telegram):
--   insert into public.telegram_outbox (dedup, kind, title, body)
--   values ('test:' || now(), 'test', 'Tin thử từ LaCa Coffee', 'Bot Telegram đã kết nối thành công');
-- Xem kết quả: select id, title, status, attempts, last_error from public.telegram_outbox order by id desc limit 10;
