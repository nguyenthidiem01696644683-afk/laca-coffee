-- LaCa Coffee · Supabase: quản lý vòng đời đơn hàng mức 2 (theo tài liệu OLM).
--   1. Lịch sử trạng thái đơn (audit trail) + kiểm soát chuyển trạng thái (state transition)
--   2. Điểm LACA và tem tích ly tính ở máy chủ (khách không tự sửa được)
--   3. Trả hàng / hoàn tiền (return request → duyệt → refund)
--   4. MoMo Sandbox thật: xử lý IPN đã kiểm chữ ký
-- Cách chạy: SQL Editor → New query → dán toàn bộ file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU: schema.sql, admin-crud.sql, customer-data.sql, gio-vang-ton-kho.sql, cancel-order.sql, sepay-payment.sql.

-- =====================================================================================
-- 0. Cột hỗ trợ
-- =====================================================================================
-- products.is_drink / is_new đang được create-sepay-payment và trang admin dùng; tạo nếu DB chưa có
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'is_drink') then
    alter table public.products add column is_drink boolean not null default false;
    update public.products set is_drink = true where cat in ('ca-phe', 'matcha', 'tra');
  end if;
end $$;
alter table public.products add column if not exists is_new boolean not null default false;

-- Ghi chú cho bản ghi lịch sử: RPC gọi set_config('laca.note', '...', true) trước khi cập nhật đơn
create or replace function public.laca_actor_role() returns text
language plpgsql stable set search_path = public as $$
declare r text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
begin
  if r is null or r = 'service_role' then return 'system'; end if;  -- Edge Function, pg_cron, SQL Editor
  if r = 'anon' then return 'guest'; end if;
  if public.is_admin() then return 'admin'; end if;
  return 'customer';
end $$;

-- =====================================================================================
-- 1. Kiểm soát chuyển trạng thái + lịch sử trạng thái
-- =====================================================================================
create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  from_status text,
  to_status text,
  from_payment text,
  to_payment text,
  actor uuid,
  actor_role text not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- Bảng chuyển trạng thái hợp lệ (Finite State Machine):
--   confirmed → making | shipping | done | cancel
--   making    → shipping | done | cancel
--   shipping  → done | cancel
--   done, cancel: trạng thái cuối (trả hàng/hoàn tiền đi theo bảng return_requests / refunds)
create or replace function public.order_guard_transition() returns trigger
language plpgsql set search_path = public as $$
declare ok text[];
begin
  if new.status is distinct from old.status then
    ok := case old.status
      when 'confirmed' then array['making', 'shipping', 'done', 'cancel']
      when 'making'    then array['shipping', 'done', 'cancel']
      when 'shipping'  then array['done', 'cancel']
      else array[]::text[] end;
    if not (new.status = any (ok)) then
      raise exception 'Không thể chuyển đơn % từ "%" sang "%".', old.id, old.status, new.status using errcode = 'P0001';
    end if;
    -- đơn thanh toán online chưa có tiền thì không được pha / giao
    if new.status in ('making', 'shipping', 'done') and coalesce(new.payment_status, 'NOT_APPLICABLE') in ('PENDING', 'EXPIRED', 'FAILED') then
      raise exception 'Đơn % chưa thanh toán (%), chưa thể chuyển sang "%".', old.id, new.payment_status, new.status using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_guard_transition on public.orders;
create trigger orders_guard_transition before update of status on public.orders
  for each row execute function public.order_guard_transition();

create or replace function public.order_log_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.payment_status is distinct from old.payment_status then
    insert into public.order_status_history (order_id, from_status, to_status, from_payment, to_payment, actor, actor_role, note)
    values (new.id,
            case when tg_op = 'UPDATE' then old.status end, new.status,
            case when tg_op = 'UPDATE' then old.payment_status end, new.payment_status,
            auth.uid(), public.laca_actor_role(),
            coalesce(nullif(current_setting('laca.note', true), ''),
                     case when tg_op = 'INSERT' then 'Tạo đơn' end,
                     case when new.status = 'cancel' and old.status <> 'cancel' then nullif(new.cancel_reason, '') end,
                     nullif(new.payment_note, '')));
  end if;
  return new;
end $$;
revoke all on function public.order_log_history() from public;
drop trigger if exists orders_log_history on public.orders;
create trigger orders_log_history after insert or update of status, payment_status on public.orders
  for each row execute function public.order_log_history();

-- đơn có từ trước khi chạy file này: ghi một mốc "trạng thái lúc bắt đầu ghi lịch sử"
insert into public.order_status_history (order_id, to_status, to_payment, actor_role, note, created_at)
select o.id, o.status, o.payment_status, 'system', 'Trạng thái lúc bật lịch sử', o.created_at
  from public.orders o
 where not exists (select 1 from public.order_status_history h where h.order_id = o.id);

alter table public.order_status_history enable row level security;
revoke all on public.order_status_history from anon, authenticated;
grant select on public.order_status_history to authenticated;
drop policy if exists "history: chủ đơn hoặc admin xem" on public.order_status_history;
create policy "history: chủ đơn hoặc admin xem" on public.order_status_history for select to authenticated
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

-- =====================================================================================
-- 2. Điểm LACA và tem tích ly (loyalty) tính ở máy chủ
-- =====================================================================================
-- Quy tắc (giống js/checkout.js trước đây):
--   điểm = tổng tiền / 10.000 (làm tròn xuống); tem = số ly nước, món mới tính 2 tem.
-- Thời điểm cộng: đơn online khi payment_status = PAID; đơn COD/tại quầy khi đơn "done" (đã giao).
-- Đơn bị huỷ → trừ lại; mã LY10 trừ 9 tem ngay khi đặt, huỷ đơn thì trả lại.
alter table public.profiles add column if not exists points integer not null default 0;
alter table public.profiles add column if not exists stamps integer not null default 0;

create table if not exists public.loyalty_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id text references public.orders (id) on delete set null,
  kind text not null check (kind in ('earn', 'reverse', 'redeem', 'unredeem', 'refund', 'adjust', 'migrate')),
  ref text not null default '',
  points integer not null default 0,
  stamps integer not null default 0,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists loyalty_ledger_once_uidx on public.loyalty_ledger (order_id, kind, ref) where order_id is not null;
create index if not exists loyalty_ledger_user_idx on public.loyalty_ledger (user_id, created_at desc);

-- chuyển điểm cũ (do trình duyệt lưu trong profiles.data) sang cột mới, chỉ một lần cho mỗi tài khoản
insert into public.loyalty_ledger (user_id, kind, points, stamps, note)
select p.id, 'migrate',
       case when p.data ->> 'points' ~ '^\d{1,7}$' then (p.data ->> 'points')::int else 0 end,
       case when p.data ->> 'stamps' ~ '^\d{1,3}$' then (p.data ->> 'stamps')::int else 0 end,
       'Chuyển từ dữ liệu trình duyệt'
  from public.profiles p
 where p.data is not null and (p.data ? 'points' or p.data ? 'stamps')
   and not exists (select 1 from public.loyalty_ledger l where l.user_id = p.id and l.kind = 'migrate')
   and exists (select 1 from auth.users u where u.id = p.id);
update public.profiles p
   set points = s.points, stamps = s.stamps
  from (select user_id, greatest(0, sum(points))::int as points, greatest(0, sum(stamps))::int as stamps
          from public.loyalty_ledger group by user_id) s
 where s.user_id = p.id and p.points = 0 and p.stamps = 0;

-- ghi một dòng sổ điểm (bỏ qua nếu đã ghi) và cập nhật số dư trên profiles
create or replace function public.loyalty_post(p_user uuid, p_order text, p_kind text, p_ref text, p_points int, p_stamps int, p_note text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if p_user is null or (coalesce(p_points, 0) = 0 and coalesce(p_stamps, 0) = 0) then return false; end if;
  insert into public.loyalty_ledger (user_id, order_id, kind, ref, points, stamps, note)
  values (p_user, p_order, p_kind, coalesce(p_ref, ''), coalesce(p_points, 0), coalesce(p_stamps, 0), p_note)
  on conflict (order_id, kind, ref) where order_id is not null do nothing
  returning id into v_id;
  if v_id is null then return false; end if;
  update public.profiles
     set points = greatest(0, points + coalesce(p_points, 0)), stamps = greatest(0, stamps + coalesce(p_stamps, 0))
   where id = p_user;
  return true;
end $$;
revoke all on function public.loyalty_post(uuid, text, text, text, int, int, text) from public, anon, authenticated;

create or replace function public.order_stamp_count(p_items jsonb) returns integer
language sql stable set search_path = public as $$
  select coalesce(sum(greatest(1, coalesce((i ->> 'qty')::int, 1)) * case when p.is_new then 2 else 1 end), 0)::int
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
    join public.products p on p.id = i ->> 'id' and p.is_drink;
$$;

-- LY10: kiểm tra đủ 9 tem trước khi nhận đơn
create or replace function public.order_loyalty_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if upper(coalesce(new.voucher, '')) = 'LY10' then
    if new.user_id is null then
      raise exception 'Mã LY10 cần đăng nhập tài khoản thành viên.' using errcode = 'P0001';
    end if;
    if coalesce((select stamps from public.profiles where id = new.user_id), 0) < 9 then
      raise exception 'Cần đủ 9 tem trên thẻ tích ly để dùng LY10.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.order_loyalty_check() from public;
drop trigger if exists orders_loyalty_check on public.orders;
create trigger orders_loyalty_check before insert on public.orders
  for each row execute function public.order_loyalty_check();

create or replace function public.order_loyalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if new.user_id is null then return new; end if;

  -- dùng mã LY10: trừ 9 tem ngay khi tạo đơn
  if tg_op = 'INSERT' and upper(coalesce(new.voucher, '')) = 'LY10' then
    perform public.loyalty_post(new.user_id, new.id, 'redeem', '', 0, -9, 'Đổi 1 ly miễn phí (LY10)');
  end if;

  -- cộng điểm khi đơn đã có tiền
  if new.status <> 'cancel'
     and (new.payment_status = 'PAID' or (coalesce(new.payment_status, 'NOT_APPLICABLE') = 'NOT_APPLICABLE' and new.status = 'done')) then
    perform public.loyalty_post(new.user_id, new.id, 'earn', '', floor(new.total / 10000.0)::int,
                                public.order_stamp_count(new.items), 'Tích điểm đơn ' || new.id);
  end if;

  -- huỷ đơn: trả lại phần đã cộng / đã trừ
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
revoke all on function public.order_loyalty() from public;
drop trigger if exists orders_loyalty on public.orders;
create trigger orders_loyalty after insert or update of status, payment_status on public.orders
  for each row execute function public.order_loyalty();

-- khách đọc được số dư (cột points/stamps), nhưng không có quyền sửa: grant update chỉ gồm name, phone, data
alter table public.loyalty_ledger enable row level security;
revoke all on public.loyalty_ledger from anon, authenticated;
grant select on public.loyalty_ledger to authenticated;
drop policy if exists "ledger: của mình hoặc admin" on public.loyalty_ledger;
create policy "ledger: của mình hoặc admin" on public.loyalty_ledger for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- =====================================================================================
-- 3. Trả hàng / hoàn tiền
-- =====================================================================================
-- Với đồ uống không cần gửi trả hàng vật lý: khách báo lỗi món (kèm mô tả), cửa hàng kiểm tra rồi quyết định
-- hoàn bao nhiêu. Luồng: REQUESTED → APPROVED (tạo refund PENDING) → REFUNDED khi refund COMPLETED; hoặc REJECTED.
create table if not exists public.return_requests (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  phone text not null,
  reason text not null check (reason in ('wrong_item', 'missing', 'quality', 'spilled', 'late', 'other')),
  note text,
  items jsonb not null default '[]'::jsonb,      -- [{ id, qty }] các món bị lỗi
  requested_amount integer,                       -- ước tính theo giá lúc đặt (nếu đơn có lưu giá)
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED')),
  approved_amount integer,
  admin_note text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists return_requests_open_uidx on public.return_requests (order_id) where status in ('REQUESTED', 'APPROVED');
create index if not exists return_requests_status_idx on public.return_requests (status, created_at desc);

create table if not exists public.refunds (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  return_id bigint references public.return_requests (id) on delete set null,
  amount integer not null check (amount > 0),
  method text not null,                            -- phương thức thanh toán của đơn
  status text not null default 'PENDING' check (status in ('PENDING', 'COMPLETED', 'FAILED')),
  provider_ref text,                               -- mã giao dịch hoàn tiền (nếu có)
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists refunds_order_idx on public.refunds (order_id);
create index if not exists refunds_status_idx on public.refunds (status, created_at desc);

-- số tiền còn có thể hoàn của một đơn
create or replace function public.order_refundable(p_order text) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(0, o.total - coalesce((select sum(r.amount) from public.refunds r where r.order_id = o.id and r.status in ('PENDING', 'COMPLETED')), 0))::int
    from public.orders o where o.id = p_order;
$$;

-- kiểm tra người gọi là chủ đơn: tài khoản đang đăng nhập, hoặc khách lẻ nhập đúng số điện thoại
create or replace function public.order_owner_ok(o public.orders, p_phone text) returns boolean
language sql stable security definer set search_path = public as $$
  select (auth.uid() is not null and o.user_id = auth.uid())
      or (o.user_id is null and o.phone <> ''
          and regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'));
$$;

-- Khách gửi yêu cầu: chỉ đơn đã giao, trong 24 giờ sau khi giao, mỗi đơn một yêu cầu đang mở
create or replace function public.request_return(p_order_id text, p_phone text, p_reason text, p_note text, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_done timestamptz;
  v_items jsonb := '[]'::jsonb;
  v_est integer := 0;
  v_has_price boolean := true;
  it jsonb;
  line jsonb;
  v_id bigint;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.order_owner_ok(o, p_phone) then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001';
  end if;
  if o.status <> 'done' then
    raise exception 'Chỉ gửi yêu cầu cho đơn đã giao / đã phục vụ.' using errcode = 'P0001';
  end if;
  if o.payment_status not in ('PAID', 'PARTIALLY_REFUNDED', 'NOT_APPLICABLE') then
    raise exception 'Đơn này đã được hoàn tiền hoặc chưa thanh toán.' using errcode = 'P0001';
  end if;
  select max(created_at) into v_done from public.order_status_history where order_id = o.id and to_status = 'done';
  if coalesce(v_done, o.created_at) < now() - interval '24 hours' then
    raise exception 'Đã quá 24 giờ kể từ khi nhận món, vui lòng gọi 1900 2232 để được hỗ trợ.' using errcode = 'P0001';
  end if;
  if p_reason not in ('wrong_item', 'missing', 'quality', 'spilled', 'late', 'other') then
    raise exception 'Lý do không hợp lệ.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.return_requests where order_id = o.id and status in ('REQUESTED', 'APPROVED')) then
    raise exception 'Đơn này đang có một yêu cầu chờ xử lý.' using errcode = 'P0001';
  end if;
  if order_refundable(o.id) <= 0 then
    raise exception 'Đơn này đã được hoàn đủ tiền.' using errcode = 'P0001';
  end if;

  -- món phải có trong đơn và không vượt số lượng đã đặt
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    line := null;
    select l into line from jsonb_array_elements(o.items) l where l ->> 'id' = it ->> 'id' limit 1;
    if line is null or coalesce((it ->> 'qty')::int, 0) < 1
       or (it ->> 'qty')::int > (select sum(coalesce((l ->> 'qty')::int, 1)) from jsonb_array_elements(o.items) l where l ->> 'id' = it ->> 'id') then
      raise exception 'Món % không có trong đơn hoặc số lượng không hợp lệ.', it ->> 'id' using errcode = 'P0001';
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object('id', it ->> 'id', 'qty', (it ->> 'qty')::int));
    if line ? 'price' then v_est := v_est + (line ->> 'price')::int * (it ->> 'qty')::int; else v_has_price := false; end if;
  end loop;
  if jsonb_array_length(v_items) = 0 then
    raise exception 'Chọn ít nhất một món cần hoàn.' using errcode = 'P0001';
  end if;

  insert into public.return_requests (order_id, user_id, phone, reason, note, items, requested_amount)
  values (o.id, o.user_id, o.phone, p_reason, left(coalesce(p_note, ''), 500), v_items,
          case when v_has_price then least(v_est, order_refundable(o.id)) end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'REQUESTED');
end $$;
revoke all on function public.request_return(text, text, text, text, jsonb) from public;
grant execute on function public.request_return(text, text, text, text, jsonb) to anon, authenticated;

-- Khách (kể cả khách lẻ) xem các yêu cầu và khoản hoàn tiền của đơn mình
drop function if exists public.get_order_returns(text, text);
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
               'id', r.id, 'reason', r.reason, 'note', r.note, 'items', r.items, 'status', r.status,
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

-- Admin duyệt / từ chối
create or replace function public.admin_decide_return(p_id bigint, p_approve boolean, p_amount integer, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v_max integer; v_refund bigint;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt được yêu cầu.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  if r.status <> 'REQUESTED' then raise exception 'Yêu cầu này đã được xử lý (%).', r.status using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id for update;

  if not p_approve then
    update public.return_requests set status = 'REJECTED', admin_note = left(coalesce(p_note, ''), 500),
           decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = r.id;
    return jsonb_build_object('status', 'REJECTED');
  end if;

  v_max := public.order_refundable(o.id);
  if coalesce(p_amount, 0) <= 0 or p_amount > v_max then
    raise exception 'Số tiền hoàn phải từ 1đ đến %đ.', v_max using errcode = 'P0001';
  end if;
  update public.return_requests set status = 'APPROVED', approved_amount = p_amount, admin_note = left(coalesce(p_note, ''), 500),
         decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = r.id;
  insert into public.refunds (order_id, return_id, amount, method, note, created_by)
  values (o.id, r.id, p_amount, o.pay, 'Hoàn tiền cho yêu cầu #' || r.id, auth.uid())
  returning id into v_refund;
  return jsonb_build_object('status', 'APPROVED', 'refund_id', v_refund);
end $$;
revoke all on function public.admin_decide_return(bigint, boolean, integer, text) from public, anon;
grant execute on function public.admin_decide_return(bigint, boolean, integer, text) to authenticated;

-- Admin xác nhận đã hoàn tiền (Sandbox: không có tiền thật, admin xác nhận thủ công) hoặc báo lỗi
create or replace function public.admin_complete_refund(p_refund_id bigint, p_ok boolean, p_ref text, p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.refunds%rowtype; o public.orders%rowtype; v_done integer; e record;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới xác nhận hoàn tiền.' using errcode = '42501'; end if;
  select * into f from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'Không tìm thấy khoản hoàn tiền.' using errcode = 'P0001'; end if;
  if f.status = 'COMPLETED' then raise exception 'Khoản này đã hoàn xong.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = f.order_id for update;

  if not p_ok then
    update public.refunds set status = 'FAILED', note = coalesce(nullif(left(p_note, 300), ''), note) where id = f.id;
    return jsonb_build_object('status', 'FAILED');
  end if;

  update public.refunds set status = 'COMPLETED', completed_at = now(), provider_ref = nullif(left(p_ref, 100), ''),
         note = coalesce(nullif(left(p_note, 300), ''), note) where id = f.id;
  if f.return_id is not null then
    update public.return_requests set status = 'REFUNDED', updated_at = now() where id = f.return_id;
  end if;

  select coalesce(sum(amount), 0) into v_done from public.refunds where order_id = o.id and status = 'COMPLETED';
  if o.payment_status in ('PAID', 'PARTIALLY_REFUNDED') then
    perform set_config('laca.note', format('Hoàn tiền %s đ (khoản #%s)', f.amount, f.id), true);
    update public.orders set payment_status = case when v_done >= o.total then 'REFUNDED' else 'PARTIALLY_REFUNDED' end where id = o.id;
    perform set_config('laca.note', '', true);
  end if;

  -- trừ điểm tương ứng số tiền hoàn; hoàn đủ thì trừ luôn tem của đơn
  if o.user_id is not null and o.status <> 'cancel' then
    select coalesce(sum(stamps), 0) as stamps into e from public.loyalty_ledger where order_id = o.id and kind in ('earn', 'refund');
    perform public.loyalty_post(o.user_id, o.id, 'refund', f.id::text, -floor(f.amount / 10000.0)::int,
                                (case when v_done >= o.total then -e.stamps else 0 end)::int, 'Hoàn tiền đơn ' || o.id);
  end if;
  return jsonb_build_object('status', 'COMPLETED', 'order_refunded', v_done);
end $$;
revoke all on function public.admin_complete_refund(bigint, boolean, text, text) from public, anon;
grant execute on function public.admin_complete_refund(bigint, boolean, text, text) to authenticated;

-- Đơn online đã có tiền mà bị huỷ (admin huỷ, hoặc tiền về sau khi hết hạn) → tự tạo khoản hoàn tiền chờ xử lý
create or replace function public.order_auto_refund() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_left integer;
begin
  if new.status = 'cancel' and new.payment_status in ('PAID', 'PARTIALLY_REFUNDED')
     and (tg_op = 'INSERT' or old.status <> 'cancel' or old.payment_status is distinct from new.payment_status) then
    v_left := public.order_refundable(new.id);
    if v_left > 0 then
      insert into public.refunds (order_id, amount, method, note)
      values (new.id, v_left, new.pay, 'Tự tạo: đơn đã thanh toán nhưng bị huỷ');
    end if;
  end if;
  return new;
end $$;
revoke all on function public.order_auto_refund() from public;
drop trigger if exists orders_auto_refund on public.orders;
create trigger orders_auto_refund after update of status, payment_status on public.orders
  for each row execute function public.order_auto_refund();

alter table public.return_requests enable row level security;
alter table public.refunds enable row level security;
revoke all on public.return_requests from anon, authenticated;
revoke all on public.refunds from anon, authenticated;
grant select on public.return_requests to authenticated;
grant select on public.refunds to authenticated;
drop policy if exists "returns: của mình hoặc admin" on public.return_requests;
create policy "returns: của mình hoặc admin" on public.return_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "refunds: của mình hoặc admin" on public.refunds;
create policy "refunds: của mình hoặc admin" on public.refunds for select to authenticated
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

-- =====================================================================================
-- 4. MoMo Sandbox thật
-- =====================================================================================
-- Đơn MoMo giờ do Edge Function create-sepay-payment tạo (giống SePay), trình duyệt không tự tạo nữa.
drop policy if exists "orders: đặt đơn" on public.orders;
create policy "orders: đặt đơn" on public.orders for insert to anon, authenticated
  with check (
    status = 'confirmed'
    and (user_id is null or user_id = auth.uid())
    and payment_status = 'NOT_APPLICABLE'
    and sepay_invoice_number is null and paid_at is null and payment_ref is null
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

-- Xử lý IPN MoMo (chữ ký đã được Edge Function momo-ipn kiểm tra). Trả về jsonb { result, order_id }.
-- result: paid | already_paid | paid_after_cancel | duplicate | failed | pending | order_not_found | amount_mismatch | missing_fields
create or replace function public.momo_apply_ipn(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order_id text := nullif(trim(p_payload ->> 'orderId'), '');
  v_txid     text := nullif(trim(p_payload ->> 'transId'), '');
  v_code     integer;
  v_amount   numeric;
  v_key      text;
  v_event    bigint;
  v_order    public.orders%rowtype;
  v_result   text;
begin
  begin v_code := (p_payload ->> 'resultCode')::int; exception when others then v_code := null; end;
  begin v_amount := (p_payload ->> 'amount')::numeric; exception when others then v_amount := null; end;

  v_key := 'MOMO:' || coalesce(v_order_id, '?') || ':' || coalesce(v_code::text, '?') || ':' || coalesce(v_txid, '');
  insert into public.payment_webhook_events (provider, event_key, notification_type, invoice_number, transaction_id, amount, payload)
  values ('momo_sandbox', v_key, 'resultCode=' || coalesce(v_code::text, '?'), v_order_id, v_txid, v_amount, p_payload)
  on conflict (event_key) do nothing
  returning id into v_event;
  if v_event is null then return jsonb_build_object('result', 'duplicate'); end if;

  if v_order_id is null or v_code is null then
    v_result := 'missing_fields';
  else
    select * into v_order from public.orders where id = v_order_id and payment_provider = 'momo_sandbox' for update;
    if not found then
      v_result := 'order_not_found';

    elsif v_code = 0 then
      if v_txid is null then
        v_result := 'missing_fields';
      elsif v_amount is null or v_amount <> v_order.total then
        v_result := 'amount_mismatch';
        update public.orders set payment_note = format('IPN MoMo số tiền %s khác tổng đơn %s (giao dịch %s). Kiểm tra thủ công.', v_amount, v_order.total, v_txid)
         where id = v_order.id;
      elsif v_order.payment_status = 'PAID' then
        v_result := 'already_paid';
      else
        update public.payment_transactions
           set status = 'PAID', transaction_id = v_txid, gateway_order_id = p_payload ->> 'requestId',
               paid_amount = v_amount::integer, paid_at = now(), raw = p_payload, updated_at = now()
         where invoice_number = v_order.id;
        if not found then
          insert into public.payment_transactions (order_id, provider, invoice_number, amount, status, transaction_id, paid_amount, paid_at, raw)
          values (v_order.id, 'momo_sandbox', v_order.id, v_order.total, 'PAID', v_txid, v_amount::integer, now(), p_payload);
        end if;
        perform set_config('laca.note', 'MoMo IPN giao dịch ' || v_txid, true);
        if v_order.status = 'cancel' then
          v_result := 'paid_after_cancel';
          update public.orders set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid,
                 payment_note = 'Tiền về sau khi đơn đã huỷ/hết hạn. Đã tạo khoản hoàn tiền chờ xử lý.'
           where id = v_order.id;
        else
          v_result := 'paid';
          update public.orders set payment_status = 'PAID', paid_at = now(), payment_ref = v_txid, payment_note = null
           where id = v_order.id;
        end if;
        perform set_config('laca.note', '', true);
      end if;

    elsif v_code in (1000, 7000, 7002, 9000) then
      v_result := 'pending';   -- giao dịch đang xử lý, chờ IPN kết quả cuối

    elsif v_order.payment_status = 'PENDING' then
      v_result := 'failed';    -- 1006 khách huỷ, 1005 hết hạn, 1001 không đủ tiền, ...
      update public.payment_transactions set status = 'FAILED', raw = p_payload, updated_at = now()
       where invoice_number = v_order.id and status = 'PENDING';
      perform set_config('laca.note', format('MoMo báo thất bại (resultCode %s: %s)', v_code, left(p_payload ->> 'message', 120)), true);
      update public.orders
         set payment_status = 'FAILED',
             status = case when status = 'confirmed' then 'cancel' else status end,
             payment_note = format('MoMo resultCode %s: %s', v_code, left(p_payload ->> 'message', 200))
       where id = v_order.id;
      perform set_config('laca.note', '', true);
    else
      v_result := 'ignored';
    end if;
  end if;

  update public.payment_webhook_events set result = v_result where id = v_event;
  return jsonb_build_object('result', v_result, 'order_id', v_order.id);
end $$;
revoke all on function public.momo_apply_ipn(jsonb) from public, anon, authenticated;
grant execute on function public.momo_apply_ipn(jsonb) to service_role;
