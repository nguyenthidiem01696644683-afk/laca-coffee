-- LaCa Coffee · App tài xế (shipper) mô phỏng kiểu Be / ShopeeFood
-- Chạy SAU olm-level3.sql, cod-va-the.sql, giu-cho-va-email.sql (SQL Editor → Run). Chạy lại nhiều lần vẫn an toàn.
-- File này thay hẳn bản "Link shipper" trước đó (tự xoá bảng ship_links và các hàm cũ nếu đã chạy).
--
-- Luồng:
--   1. Admin cấp quyền "Shipper" cho một tài khoản (mục Khách hàng → Sửa → Quyền).
--   2. Shipper mở shipper.html, đăng nhập, bật "Sẵn sàng nhận đơn".
--   3. Đơn giao tận nơi (ship = fast / std) đã xác nhận, đã có tiền (hoặc COD) và chưa có tài xế
--      → vào "đơn mới"; mọi shipper đang bật nhận đơn được báo ngay (bảng notifications + Realtime).
--   4. shipper_accept: ai bấm trước người đó nhận (khoá dòng FOR UPDATE), admin và khách được báo.
--   5. shipper_pickup: lấy hàng → đơn "Đang giao" · shipper_deliver: "Đã giao" (COD tự "Đã thanh toán")
--      · shipper_fail: "Giao không thành công" kèm lý do · shipper_release: trả đơn khi chưa lấy hàng.
--   Mọi bước đi qua máy trạng thái cũ (order_guard_transition), lịch sử ghi người làm là "shipper",
--   khách nhận thông báo + email như khi admin đổi trạng thái.
--
-- Bảo mật:
--   - Shipper không đọc thẳng bảng orders. Mọi dữ liệu đi qua các hàm bên dưới:
--     đơn chưa nhận chỉ lộ địa chỉ, số món, số tiền; tên và SĐT khách chỉ hiện sau khi nhận đơn.
--   - Cột shipper_* chỉ đổi được qua các hàm này hoặc bởi admin (trigger orders_guard_shipper).

-- ---------- 0. Gỡ bản "Link shipper" cũ ----------
drop function if exists public.admin_ship_link(text, boolean);
drop function if exists public.shipper_get_order(text);
drop function if exists public.shipper_update(text, text, text);
drop table if exists public.ship_links;

-- ---------- 1. Vai trò shipper ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('customer', 'admin', 'shipper'));

create or replace function public.is_shipper() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'shipper');
$$;
grant execute on function public.is_shipper() to authenticated;

-- trạng thái "Sẵn sàng nhận đơn" của từng shipper
create table if not exists public.shippers (
  id uuid primary key references auth.users (id) on delete cascade,
  online boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.shippers enable row level security;
revoke all on public.shippers from anon, authenticated;

-- ---------- 2. Cột tài xế trên đơn ----------
alter table public.orders add column if not exists shipper_id uuid references auth.users (id) on delete set null;
alter table public.orders add column if not exists shipper_name text;
alter table public.orders add column if not exists shipper_phone text;
alter table public.orders add column if not exists shipper_accepted_at timestamptz;
alter table public.orders add column if not exists shipper_picked_at timestamptz;
alter table public.orders add column if not exists shipper_done_at timestamptz;
create index if not exists orders_shipper_idx on public.orders (shipper_id, created_at desc);

create or replace function public.order_guard_shipper() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.shipper_id, new.shipper_name, new.shipper_phone, new.shipper_accepted_at, new.shipper_picked_at, new.shipper_done_at)
     is distinct from (old.shipper_id, old.shipper_name, old.shipper_phone, old.shipper_accepted_at, old.shipper_picked_at, old.shipper_done_at)
     and coalesce(current_setting('laca.ship', true), '') <> '1' and auth.uid() is not null and not public.is_admin() then
    raise exception 'Không được tự đổi thông tin tài xế của đơn.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists orders_guard_shipper on public.orders;
create trigger orders_guard_shipper before update on public.orders for each row execute function public.order_guard_shipper();

-- lịch sử đơn: cột "Ai" ghi "shipper" cho thao tác của tài xế
create or replace function public.laca_actor_role() returns text
language plpgsql stable set search_path = public as $$
declare r text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
begin
  if current_setting('laca.actor', true) = 'shipper' then return 'shipper'; end if;
  if r is null or r = 'service_role' then return 'system'; end if;  -- Edge Function, pg_cron, SQL Editor
  if r = 'anon' then return 'guest'; end if;
  if public.is_admin() then return 'admin'; end if;
  if public.is_shipper() then return 'shipper'; end if;
  return 'customer';
end $$;

-- ---------- 3. Đơn "chờ tài xế" và thông báo ----------
create or replace function public.ship_available(o public.orders) returns boolean
language sql immutable as $$
  select o.ship in ('fast', 'std') and o.status in ('confirmed', 'making') and o.shipper_id is null
     and coalesce(o.payment_status, 'NOT_APPLICABLE') not in ('PENDING', 'EXPIRED', 'FAILED');
$$;

create or replace function public.laca_notify_admins(p_order text, p_kind text, p_title text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, order_id, kind, title, body, link)
  select p.id, p_order, p_kind, p_title, p_body, 'admin-orders' from public.profiles p where p.role = 'admin';
$$;
revoke all on function public.laca_notify_admins(text, text, text, text) from public, anon, authenticated;

-- đơn vừa vào hàng chờ (đơn mới, vừa thanh toán xong, hoặc tài xế trả đơn) → báo mọi shipper đang bật nhận đơn
create or replace function public.notify_ship_pool() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.ship_available(new) and (tg_op = 'INSERT' or not public.ship_available(old)) then
    insert into public.notifications (user_id, order_id, kind, title, body)
    select s.id, new.id, 'ship:new', format('Có đơn mới #%s · %s', new.id, case when new.pay = 'cod' then 'thu hộ ' || public.laca_vnd(new.total) else 'đã thanh toán' end),
           coalesce(nullif(new.address, ''), 'Giao tận nơi')
      from public.shippers s join public.profiles p on p.id = s.id and p.role = 'shipper'
     where s.online;
  end if;
  return new;
end $$;
revoke all on function public.notify_ship_pool() from public;
drop trigger if exists orders_notify_ship_pool on public.orders;
create trigger orders_notify_ship_pool after insert or update of status, payment_status, shipper_id on public.orders
  for each row execute function public.notify_ship_pool();

-- ---------- 4. Hàm cho trang shipper ----------
create or replace function public.ship_items(o public.orders) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(p.name, i ->> 'id'), 'qty', coalesce((i ->> 'qty')::int, 1),
                                               'o', coalesce(i -> 'o', '{}'::jsonb), 'note', i ->> 'note')), '[]'::jsonb)
    from jsonb_array_elements(o.items) i left join public.products p on p.id = i ->> 'id';
$$;
revoke all on function public.ship_items(public.orders) from public, anon, authenticated;

create or replace function public.shipper_need() returns public.profiles
language plpgsql stable security definer set search_path = public as $$
declare me public.profiles%rowtype;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.role <> 'shipper' then
    raise exception 'Tài khoản này chưa được cấp quyền Shipper. Nhờ quản lý cấp quyền ở mục Khách hàng.' using errcode = '42501';
  end if;
  return me;
end $$;
revoke all on function public.shipper_need() from public, anon;

create or replace function public.shipper_set_online(p_online boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.shipper_need();
  insert into public.shippers (id, online, updated_at) values (auth.uid(), p_online, now())
  on conflict (id) do update set online = excluded.online, updated_at = now();
  return p_online;
end $$;
revoke all on function public.shipper_set_online(boolean) from public, anon;
grant execute on function public.shipper_set_online(boolean) to authenticated;

-- toàn bộ dữ liệu trang shipper cần: hồ sơ, đơn chờ, đơn đang giao, đơn đã giao hôm nay
create or replace function public.shipper_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need(); v_online boolean;
        v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  select online into v_online from public.shippers where id = me.id;
  return jsonb_build_object(
    'me', jsonb_build_object('name', me.name, 'phone', me.phone, 'online', coalesce(v_online, false)),
    'pool', case when coalesce(v_online, false) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'created_at', o.created_at, 'status', o.status, 'ship', o.ship, 'address', o.address,
               'count', (select coalesce(sum(coalesce((i ->> 'qty')::int, 1)), 0) from jsonb_array_elements(o.items) i),
               'total', o.total, 'fee', o.fee, 'cod', o.pay = 'cod') order by o.created_at)
        from public.orders o where public.ship_available(o) and o.created_at > now() - interval '1 day'), '[]'::jsonb) else '[]'::jsonb end,
    'active', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'created_at', o.created_at, 'status', o.status, 'ship', o.ship, 'name', o.name, 'phone', o.phone,
               'address', o.address, 'items', public.ship_items(o), 'total', o.total, 'fee', o.fee, 'pay', o.pay, 'payment_status', o.payment_status,
               'delivery_note', o.delivery_note, 'accepted_at', o.shipper_accepted_at, 'picked_at', o.shipper_picked_at) order by o.shipper_accepted_at)
        from public.orders o where o.shipper_id = me.id and o.status in ('confirmed', 'making', 'shipping', 'delivery_failed')), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status, 'address', o.address, 'total', o.total, 'fee', o.fee,
               'cod', o.pay = 'cod', 'done_at', o.shipper_done_at) order by o.shipper_done_at desc)
        from public.orders o where o.shipper_id = me.id and o.shipper_done_at is not null
         and (o.shipper_done_at at time zone 'Asia/Ho_Chi_Minh')::date = v_today), '[]'::jsonb));
end $$;
revoke all on function public.shipper_feed() from public, anon;
grant execute on function public.shipper_feed() to authenticated;

-- khoá đơn của chính shipper này để thao tác
create or replace function public.shipper_lock(p_id text, p_status text[]) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_id for update;
  if not found or o.shipper_id is distinct from auth.uid() then raise exception 'Đơn #% không phải đơn bạn đang nhận.', p_id using errcode = 'P0001'; end if;
  if not (o.status = any (p_status)) then raise exception 'Đơn #% đang ở trạng thái "%", không làm được bước này.', o.id, o.status using errcode = 'P0001'; end if;
  return o;
end $$;
revoke all on function public.shipper_lock(text, text[]) from public, anon, authenticated;

create or replace function public.shipper_accept(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need(); o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Không tìm thấy đơn.' using errcode = 'P0001'; end if;
  if o.shipper_id is not null then raise exception 'Đơn #% đã có tài xế khác nhận.', o.id using errcode = 'P0001'; end if;
  if not public.ship_available(o) then raise exception 'Đơn #% không còn chờ tài xế.', o.id using errcode = 'P0001'; end if;
  perform set_config('laca.ship', '1', true);
  update public.orders set shipper_id = me.id, shipper_name = nullif(me.name, ''), shipper_phone = nullif(me.phone, ''),
         shipper_accepted_at = now(), shipper_picked_at = null, shipper_done_at = null where id = o.id;
  perform set_config('laca.ship', '', true);
  insert into public.order_status_history (order_id, from_status, to_status, from_payment, to_payment, actor, actor_role, note)
  values (o.id, o.status, o.status, o.payment_status, o.payment_status, me.id, 'shipper', format('Tài xế %s nhận đơn', coalesce(nullif(me.name, ''), 'shipper')));
  perform public.laca_notify(o.user_id, o.id, 'ship:accepted', format('Tài xế %s đã nhận đơn #%s', coalesce(nullif(me.name, ''), 'LaCa'), o.id),
          concat_ws(' · ', 'Tài xế đang tới cửa hàng lấy món', case when me.phone <> '' then 'SĐT tài xế ' || me.phone end));
  perform public.laca_notify_admins(o.id, 'ship:accepted', format('Shipper %s đã nhận đơn #%s', coalesce(nullif(me.name, ''), '(chưa đặt tên)'), o.id),
          concat_ws(' · ', nullif(me.phone, ''), o.address));
  return jsonb_build_object('id', o.id);
end $$;
revoke all on function public.shipper_accept(text) from public, anon;
grant execute on function public.shipper_accept(text) to authenticated;

-- đã lấy hàng ở cửa hàng → "Đang giao"
create or replace function public.shipper_pickup(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need(); o public.orders%rowtype := public.shipper_lock(p_id, array['confirmed', 'making']);
begin
  perform set_config('laca.ship', '1', true);
  perform set_config('laca.actor', 'shipper', true);
  perform set_config('laca.note', format('Tài xế %s đã lấy hàng', coalesce(nullif(me.name, ''), 'shipper')), true);
  update public.orders set status = 'shipping', shipper_picked_at = now() where id = o.id;
  perform set_config('laca.note', '', true); perform set_config('laca.actor', '', true); perform set_config('laca.ship', '', true);
  perform public.laca_notify_admins(o.id, 'ship:picked', format('Shipper %s đã lấy hàng đơn #%s', coalesce(nullif(me.name, ''), ''), o.id), 'Đơn chuyển sang Đang giao');
  return jsonb_build_object('status', 'shipping');
end $$;
revoke all on function public.shipper_pickup(text) from public, anon;
grant execute on function public.shipper_pickup(text) to authenticated;

create or replace function public.shipper_deliver(p_id text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need(); o public.orders%rowtype := public.shipper_lock(p_id, array['shipping']);
        v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  perform set_config('laca.ship', '1', true);
  perform set_config('laca.actor', 'shipper', true);
  perform set_config('laca.note', concat_ws(': ', format('Tài xế %s đã giao', coalesce(nullif(me.name, ''), 'shipper')), v_note), true);
  update public.orders set status = 'done', shipper_done_at = now() where id = o.id;  -- COD: trigger order_cod_payment chuyển "Đã thanh toán"
  perform set_config('laca.note', '', true); perform set_config('laca.actor', '', true); perform set_config('laca.ship', '', true);
  select * into o from public.orders where id = o.id;
  perform public.laca_notify_admins(o.id, 'ship:done', format('Shipper %s đã giao đơn #%s', coalesce(nullif(me.name, ''), ''), o.id),
          case when o.pay = 'cod' then 'Đã thu tiền mặt ' || public.laca_vnd(o.total) else 'Đơn đã thanh toán online' end);
  return jsonb_build_object('status', o.status, 'payment_status', o.payment_status);
end $$;
revoke all on function public.shipper_deliver(text, text) from public, anon;
grant execute on function public.shipper_deliver(text, text) to authenticated;

create or replace function public.shipper_fail(p_id text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles%rowtype := public.shipper_need(); o public.orders%rowtype := public.shipper_lock(p_id, array['shipping']);
        v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if v_note is null then raise exception 'Ghi lý do giao không thành công để khách và cửa hàng biết.' using errcode = 'P0001'; end if;
  perform set_config('laca.ship', '1', true);
  perform set_config('laca.actor', 'shipper', true);
  perform set_config('laca.note', 'Tài xế báo giao không thành công: ' || v_note, true);
  update public.orders set status = 'delivery_failed', delivery_note = v_note where id = o.id;
  perform set_config('laca.note', '', true); perform set_config('laca.actor', '', true); perform set_config('laca.ship', '', true);
  perform public.laca_notify_admins(o.id, 'ship:failed', format('Đơn #%s giao không thành công', o.id), format('Shipper %s: %s', coalesce(nullif(me.name, ''), ''), v_note));
  return jsonb_build_object('status', 'delivery_failed');
end $$;
revoke all on function public.shipper_fail(text, text) from public, anon;
grant execute on function public.shipper_fail(text, text) to authenticated;

-- trả đơn về hàng chờ (chỉ khi chưa lấy hàng): tài xế tự trả, hoặc admin gỡ tài xế
create or replace function public.shipper_release(p_id text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_admin boolean := public.is_admin(); v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  select * into o from public.orders where id = p_id for update;
  if not found or o.shipper_id is null then raise exception 'Đơn #% chưa có tài xế.', p_id using errcode = 'P0001'; end if;
  if not v_admin and (o.shipper_id <> auth.uid() or not public.is_shipper()) then raise exception 'Đơn #% không phải đơn bạn đang nhận.', p_id using errcode = '42501'; end if;
  if o.status not in ('confirmed', 'making') then raise exception 'Tài xế đã lấy hàng, không trả đơn được nữa.' using errcode = 'P0001'; end if;
  perform set_config('laca.ship', '1', true);
  update public.orders set shipper_id = null, shipper_name = null, shipper_phone = null, shipper_accepted_at = null where id = o.id;
  perform set_config('laca.ship', '', true);
  insert into public.order_status_history (order_id, from_status, to_status, from_payment, to_payment, actor, actor_role, note)
  values (o.id, o.status, o.status, o.payment_status, o.payment_status, auth.uid(), case when v_admin then 'admin' else 'shipper' end,
          concat_ws(': ', format(case when v_admin then 'Quản lý gỡ tài xế %s' else 'Tài xế %s trả đơn' end, coalesce(o.shipper_name, '')), v_note));
  perform public.laca_notify(o.user_id, o.id, 'ship:released', format('LaCa đang tìm tài xế khác cho đơn #%s', o.id), null);
  if not v_admin then
    perform public.laca_notify_admins(o.id, 'ship:released', format('Shipper %s trả đơn #%s', coalesce(o.shipper_name, ''), o.id), v_note);
  end if;
  return jsonb_build_object('id', o.id);
end $$;
revoke all on function public.shipper_release(text, text) from public, anon;
grant execute on function public.shipper_release(text, text) to authenticated;

-- ---------- 5. Trang theo dõi đơn của khách: tài xế + mốc giờ (khách lẻ dùng SĐT, giống get_order_returns) ----------
create or replace function public.get_order_delivery(p_order_id text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.order_owner_ok(o, p_phone) then return null; end if;
  return jsonb_build_object('status', o.status, 'ship', o.ship, 'address', o.address, 'created_at', o.created_at,
    'shipper_name', o.shipper_name, 'shipper_phone', o.shipper_phone, 'accepted_at', o.shipper_accepted_at,
    'picked_at', o.shipper_picked_at, 'done_at', o.shipper_done_at, 'delivery_note', o.delivery_note);
end $$;
revoke all on function public.get_order_delivery(text, text) from public;
grant execute on function public.get_order_delivery(text, text) to anon, authenticated;
