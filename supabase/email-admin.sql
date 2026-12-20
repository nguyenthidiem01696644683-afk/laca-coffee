-- LaCa Coffee · Gửi email cho admin khi có việc cần xử lý (bước 19)
-- Chạy SAU giu-cho-va-email.sql và thong-bao-admin.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
--
-- Vấn đề: popup trên trang admin chỉ thấy khi admin đang mở trang. Admin không ngồi trực thì bỏ lỡ việc.
-- Cách làm: dùng lại bảng notifications (thông báo cho admin) và hàng đợi email_outbox (email cho khách) đã có.
--   1. Mỗi phút pg_cron chạy admin_email_digest().
--   2. Với từng admin: lấy các thông báo QUAN TRỌNG chưa đọc, đã nằm đó quá 2 phút (admin đang mở trang
--      thì đã bấm "Đã xem" → không bị làm phiền), chưa gửi email.
--   3. Gom tất cả vào MỘT email "Có N việc cần xử lý" → thêm vào email_outbox → send-order-email gửi đi
--      (Gmail / Brevo như email khách, lỗi thì tự thử lại).
-- Chống spam: mỗi admin tối đa 1 email / 10 phút (việc mới dồn vào email sau), cả quán tối đa 40 email admin / ngày
-- (Gmail qua Apps Script giới hạn khoảng 100 người nhận / ngày, chừa phần cho email khách).
--
-- Email gửi tới email ĐĂNG NHẬP của từng tài khoản admin (auth.users). Tắt: update app_config set value = 'false'
-- where key = 'admin_email_on';  Đổi loại việc / thời gian: sửa các dòng app_config bên dưới.

alter table public.notifications add column if not exists emailed_at timestamptz;
create index if not exists notifications_admin_mail_idx on public.notifications (user_id, id)
  where emailed_at is null and read_at is null;

insert into public.app_config (key, value) values
  ('admin_email_on', 'true'),
  ('admin_email_kinds', 'admin:new_order,admin:cancel,admin:return,admin:refund,ship:failed,ship:released'),
  ('admin_email_delay_min', '2'),    -- chưa đọc sau 2 phút mới gửi
  ('admin_email_gap_min', '10'),     -- mỗi admin tối đa 1 email / 10 phút
  ('admin_email_day_max', '40')      -- cả quán tối đa 40 email admin / ngày
on conflict (key) do nothing;

create or replace function public.admin_email_digest()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_config where key like 'admin_email_%');
  v_kinds text[] := string_to_array(replace(coalesce(cfg ->> 'admin_email_kinds', ''), ' ', ''), ',');
  v_delay int := greatest(0, coalesce((cfg ->> 'admin_email_delay_min')::int, 2));
  v_gap int := greatest(1, coalesce((cfg ->> 'admin_email_gap_min')::int, 10));
  v_max int := greatest(0, coalesce((cfg ->> 'admin_email_day_max')::int, 40));
  v_today int; v_sent int := 0; v_ids bigint[]; a record;
begin
  if coalesce(cfg ->> 'admin_email_on', 'true') <> 'true' then return 0; end if;
  select count(*) into v_today from public.email_outbox
   where kind = 'admin_digest' and created_at >= date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';

  for a in
    select p.id, lower(u.email) as email, coalesce(nullif(p.name, ''), 'Quản lý') as name
      from public.profiles p join auth.users u on u.id = p.id
     where p.role = 'admin' and u.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  loop
    exit when v_today + v_sent >= v_max;
    -- vừa gửi cho admin này chưa tới 10 phút → để dồn vào email sau
    continue when exists (select 1 from public.email_outbox
                           where kind = 'admin_digest' and to_email = a.email
                             and created_at > now() - make_interval(mins => v_gap));
    select array_agg(id order by id) into v_ids from (
      select n.id from public.notifications n
       where n.user_id = a.id and n.kind = any (v_kinds)
         and n.read_at is null and n.emailed_at is null
         and n.created_at <= now() - make_interval(mins => v_delay)
         and n.created_at > now() - interval '2 days'            -- việc quá cũ thì thôi
       order by n.id limit 30
       for update skip locked) s;                               -- 2 lần chạy cùng lúc không gửi trùng
    continue when v_ids is null;
    update public.notifications set emailed_at = now() where id = any (v_ids);
    insert into public.email_outbox (order_id, kind, to_email, to_name, note)
    values (null, 'admin_digest', a.email, a.name, array_to_string(v_ids, ','));
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
exception when others then
  raise warning 'admin_email_digest: %', sqlerrm;  -- email lỗi không ảnh hưởng việc khác
  return 0;
end $$;
revoke all on function public.admin_email_digest() from public, anon, authenticated;

-- mỗi phút kiểm một lần
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('laca-admin-email', '* * * * *', 'select public.admin_email_digest()');
  else
    raise notice 'Chưa bật pg_cron: bật ở Database → Extensions rồi chạy lại file này.';
  end if;
end $$;

-- Thử ngay (không cần đợi): select public.admin_email_digest();
-- Xem email admin đã gửi:   select id, to_email, status, last_error, created_at from public.email_outbox
--                           where kind = 'admin_digest' order by id desc limit 10;
