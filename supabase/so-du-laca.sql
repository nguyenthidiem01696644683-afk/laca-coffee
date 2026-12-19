-- =====================================================================================
-- LaCa Coffee · SỐ DƯ LACA (store credit): hoàn tiền vào số dư ngay + dùng số dư để thanh toán
-- Chạy SAU supabase/duyet-hoan-tien.sql.
--
-- Đây KHÔNG phải ví điện tử (cần giấy phép Ngân hàng Nhà nước): số dư chỉ dùng mua hàng tại LaCa, không rút ra
-- tiền mặt, không chuyển cho người khác, giống thẻ quà tặng / tín dụng cửa hàng.
--   • wallet_ledger = SỔ CÁI: mỗi lần cộng / trừ là một dòng, KHÔNG sửa, KHÔNG xoá. wallets.balance = tổng sổ
--     (trigger cộng dồn), có ràng buộc balance >= 0 nên không bao giờ âm.
--   • Hoàn vào số dư: khách chọn "Số dư LaCa" làm nơi nhận tiền hoàn (cần đăng nhập). Khoản hoàn tự hoàn tất
--     ngay khi tạo (admin bấm "Duyệt hoàn tiền" là tiền vào số dư) → tiền về THẬT và tức thì, không cần chuyển khoản.
--   • Thanh toán bằng số dư: Edge Function create-sepay-payment gọi wallet_pay_order: khoá dòng ví (FOR UPDATE)
--     nên 2 đơn đặt cùng lúc không thể tiêu vượt số dư; đủ tiền → trừ sổ, đơn PAID ngay.
--   • Đơn trả bằng số dư bị huỷ / hoàn tiền → khoản hoàn tự về lại số dư (hoàn về nguồn).
--   • Chống ghi trùng: mỗi khoản hoàn chỉ cộng 1 lần, mỗi đơn chỉ trừ 1 lần (unique index).
-- =====================================================================================

-- ---------- 1. Bảng ----------
create table if not exists public.wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.wallet_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),              -- + cộng vào số dư, − trừ ra
  kind text not null check (kind in ('refund', 'pay', 'adjust')),
  order_id text references public.orders (id) on delete set null,
  refund_id bigint references public.refunds (id) on delete set null,
  note text,
  actor uuid,
  created_at timestamptz not null default now()
);
create index if not exists wallet_ledger_user_idx on public.wallet_ledger (user_id, created_at desc);
create unique index if not exists wallet_ledger_refund_uidx on public.wallet_ledger (refund_id) where kind = 'refund';
create unique index if not exists wallet_ledger_pay_uidx on public.wallet_ledger (order_id) where kind = 'pay';

alter table public.wallets enable row level security;
alter table public.wallet_ledger enable row level security;
drop policy if exists "wallets: chủ xem" on public.wallets;
create policy "wallets: chủ xem" on public.wallets for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "wallet_ledger: chủ xem" on public.wallet_ledger;
create policy "wallet_ledger: chủ xem" on public.wallet_ledger for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- không có policy insert / update / delete: chỉ các hàm security definer bên dưới mới ghi được

-- số dư = tổng sổ: mỗi dòng sổ mới cộng dồn vào wallets (balance < 0 → check constraint chặn, cả giao dịch bị huỷ)
create or replace function public.wallet_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- UPDATE trước (INSERT … ON CONFLICT sẽ kiểm check balance >= 0 trên dòng âm định chèn và báo lỗi sai)
  update public.wallets set balance = balance + new.amount, updated_at = now() where user_id = new.user_id;
  if not found then
    insert into public.wallets (user_id, balance, updated_at) values (new.user_id, new.amount, now());
  end if;
  return null;
exception when check_violation then
  raise exception 'Số dư LaCa không đủ.' using errcode = 'P0001';
end $$;
drop trigger if exists wallet_ledger_apply on public.wallet_ledger;
create trigger wallet_ledger_apply after insert on public.wallet_ledger for each row execute function public.wallet_apply();

-- sổ cái chỉ được thêm, không sửa / xoá (kể cả admin)
create or replace function public.wallet_ledger_immutable() returns trigger language plpgsql as $$
begin raise exception 'Sổ Số dư LaCa không được sửa hoặc xoá, chỉ ghi thêm dòng điều chỉnh.' using errcode = '42501'; end $$;
drop trigger if exists wallet_ledger_no_change on public.wallet_ledger;
create trigger wallet_ledger_no_change before update or delete on public.wallet_ledger for each row execute function public.wallet_ledger_immutable();

-- ---------- 2. Cho phép nơi nhận tiền hoàn "wallet" và cổng "laca_wallet" ----------
alter table public.refunds drop constraint if exists refunds_dest_type_check;
alter table public.refunds add constraint refunds_dest_type_check check (dest_type in ('bank', 'momo', 'cash', 'wallet'));
alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr', 'cod', 'laca_wallet')) not valid;
alter table public.payment_transactions drop constraint if exists payment_transactions_provider_check;
alter table public.payment_transactions add constraint payment_transactions_provider_check
  check (provider in ('sepay_sandbox', 'momo_sandbox', 'sepay_qr', 'cod', 'laca_wallet')) not valid;

-- refund_dest_clean (tai-khoan-hoan-tien.sql) + nhánh 'wallet'
create or replace function public.refund_dest_clean(p jsonb, p_pay text) returns jsonb
language plpgsql immutable as $$
declare t text := lower(coalesce(p ->> 'type', '')); acc text; nm text; bin text; bname text;
begin
  if t = 'wallet' then
    return jsonb_build_object('type', 'wallet');               -- chủ đơn phải có tài khoản: kiểm ở trigger return_wallet_guard / refund_wallet_guard
  elsif t = 'cash' then
    if p_pay <> 'cod' then raise exception 'Nhận tiền mặt chỉ áp dụng cho đơn trả tiền mặt (COD).' using errcode = 'P0001'; end if;
    return jsonb_build_object('type', 'cash');
  elsif t = 'momo' then
    acc := regexp_replace(coalesce(p ->> 'account', ''), '[\s.-]', '', 'g');
    if acc !~ '^(0|\+84)(3|5|7|8|9)[0-9]{8}$' then raise exception 'Số điện thoại MoMo không hợp lệ.' using errcode = 'P0001'; end if;
    nm := upper(btrim(coalesce(p ->> 'name', '')));
    return jsonb_build_object('type', 'momo', 'account', acc, 'name', nullif(left(nm, 50), ''));
  elsif t = 'bank' then
    bin := coalesce(p ->> 'bank', ''); bname := left(btrim(coalesce(p ->> 'bank_name', '')), 40);
    acc := regexp_replace(coalesce(p ->> 'account', ''), '\s', '', 'g');
    nm := upper(regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g'));
    if bin !~ '^[0-9]{6}$' or bname = '' then raise exception 'Chọn ngân hàng nhận tiền hoàn.' using errcode = 'P0001'; end if;
    if acc !~ '^[0-9]{6,19}$' then raise exception 'Số tài khoản chỉ gồm 6–19 chữ số.' using errcode = 'P0001'; end if;
    if nm !~ '^[A-Z ]{3,50}$' then raise exception 'Tên chủ tài khoản viết IN HOA, không dấu, giống trên app ngân hàng (vd NGUYEN VAN AN).' using errcode = 'P0001'; end if;
    return jsonb_build_object('type', 'bank', 'bank', bin, 'bank_name', bname, 'account', acc, 'name', nm);
  end if;
  raise exception 'Chọn nơi nhận tiền hoàn.' using errcode = 'P0001';
end $$;

-- hoàn vào số dư cần đơn gắn với tài khoản (khách vãng lai không có số dư)
create or replace function public.wallet_dest_ok(p_order text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select user_id from public.orders where id = p_order) is null then
    raise exception 'Hoàn vào Số dư LaCa cần đơn đặt bằng tài khoản. Bạn chọn ngân hàng hoặc ví MoMo nhé.' using errcode = 'P0001';
  end if;
end $$;
create or replace function public.return_wallet_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.refund_dest ->> 'type' = 'wallet' then perform public.wallet_dest_ok(new.order_id); end if;
  return new;
end $$;
create or replace function public.refund_wallet_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.dest_type = 'wallet' then perform public.wallet_dest_ok(new.order_id); end if;
  return new;
end $$;
drop trigger if exists return_requests_wallet_guard on public.return_requests;
create trigger return_requests_wallet_guard before insert or update of refund_dest on public.return_requests
  for each row execute function public.return_wallet_guard();

-- khoản hoàn của đơn trả bằng số dư: mặc định hoàn lại về số dư (hoàn về nguồn)
create or replace function public.refund_wallet_default() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.dest_type is null and exists (select 1 from public.orders where id = new.order_id and payment_provider = 'laca_wallet') then
    new.dest_type := 'wallet';
  end if;
  return new;
end $$;
drop trigger if exists refunds_wallet_default on public.refunds;
create trigger refunds_wallet_default before insert on public.refunds for each row execute function public.refund_wallet_default();
drop trigger if exists refunds_wallet_guard on public.refunds;
create trigger refunds_wallet_guard before insert or update of dest_type on public.refunds
  for each row execute function public.refund_wallet_guard();

-- ---------- 3. Hoàn vào số dư: tự hoàn tất + cộng sổ ----------
-- khoản hoàn có nơi nhận = số dư → hoàn tất ngay (khi tạo, hoặc khi khách đổi nơi nhận sang số dư)
create or replace function public.refund_wallet_auto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.dest_type = 'wallet' and exists (select 1 from public.refunds where id = new.id and status = 'PENDING') then
    perform public.refund_finish(new.id, 'SODU-' || new.id, 'Hoàn vào Số dư LaCa');
  end if;
  return null;
end $$;
drop trigger if exists refunds_wallet_auto on public.refunds;
create trigger refunds_wallet_auto after insert or update of dest_type on public.refunds
  for each row execute function public.refund_wallet_auto();

-- khoản hoàn về số dư chuyển "đã hoàn" → ghi +tiền vào sổ (unique refund_id: chỉ 1 lần) + báo khách
create or replace function public.refund_wallet_credit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' and new.dest_type = 'wallet' then
    select user_id into v_user from public.orders where id = new.order_id;
    insert into public.wallet_ledger (user_id, amount, kind, order_id, refund_id, note, actor)
    values (v_user, new.amount, 'refund', new.order_id, new.id, 'Hoàn tiền đơn #' || new.order_id, auth.uid())
    on conflict do nothing;
    perform public.laca_notify(v_user, new.order_id, 'wallet:credit',
      format('Đã hoàn %s vào Số dư LaCa', public.laca_vnd(new.amount)), 'Dùng số dư để thanh toán đơn sau, xác nhận ngay không cần chuyển khoản.');
  end if;
  return null;
end $$;
drop trigger if exists refunds_wallet_credit on public.refunds;
create trigger refunds_wallet_credit after update of status on public.refunds
  for each row execute function public.refund_wallet_credit();

-- admin không cần popup "Cần hoàn … chuyển tiền" cho khoản hoàn về số dư (đã tự hoàn) – kế thừa bản sandbox
create or replace function public.notify_admin_refund() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if new.status = 'PENDING' and not public.is_admin() and new.dest_type is distinct from 'wallet' then
    select * into o from public.orders where id = new.order_id;
    if found and (public.order_is_sandbox(o) or o.payment_provider = 'laca_wallet') then return new; end if;
    perform public.laca_notify_admins(new.order_id, 'admin:refund',
      format('Cần hoàn %s cho đơn #%s', public.laca_vnd(new.amount), new.order_id),
      'Chuyển tiền cho khách rồi bấm "Hoàn tiền" ở mục Hoàn tiền');
  end if;
  return new;
end $$;

-- "Duyệt hoàn tiền" (duyet-hoan-tien.sql): nơi nhận = số dư thì không cần mã giao dịch, giống tiền mặt
create or replace function public.admin_approve_refund(p_id bigint, p_ref text default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests%rowtype; o public.orders%rowtype; v jsonb; v_refund bigint;
        v_ref text := nullif(btrim(coalesce(p_ref, '')), ''); v_type text;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới duyệt hoàn tiền.' using errcode = '42501'; end if;
  select * into r from public.return_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy yêu cầu.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = r.order_id;
  v_type := coalesce(r.refund_dest ->> 'type', case when o.pay = 'cod' then 'cash' when o.payment_provider = 'laca_wallet' then 'wallet' end);

  if not public.order_is_sandbox(o) and v_type not in ('cash', 'wallet') then
    if v_ref ilike 'SANDBOX-%' or v_ref ilike 'SODU-%' then raise exception 'Mã này chỉ dành cho hoàn tiền tự động.' using errcode = 'P0001'; end if;
    if v_ref is null then
      raise exception 'Nhập mã giao dịch hoàn tiền (trên biên lai app ngân hàng / MoMo của quán) rồi mới duyệt.' using errcode = 'P0001';
    end if;
  end if;

  v := public.admin_decide_return(p_id, true, 0, p_note);          -- sandbox / số dư: trigger tự hoàn tất luôn
  v_refund := (v ->> 'refund_id')::bigint;
  if exists (select 1 from public.refunds where id = v_refund and status = 'PENDING') then
    perform public.refund_finish(v_refund, v_ref, 'Duyệt hoàn tiền một bước' || coalesce(' – ' || nullif(btrim(p_note), ''), ''));
  end if;
  return jsonb_build_object('status', 'REFUNDED', 'refund_id', v_refund, 'amount', v ->> 'amount',
                            'simulated', public.order_is_sandbox(o), 'wallet', v_type = 'wallet');
end $$;
revoke all on function public.admin_approve_refund(bigint, text, text) from public, anon;
grant execute on function public.admin_approve_refund(bigint, text, text) to authenticated;

-- ---------- 4. Thanh toán bằng số dư (chỉ Edge Function gọi, bằng service role) ----------
create or replace function public.wallet_pay_order(p_order_id text, p_user uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_bal integer; v_ledger bigint;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.user_id is distinct from p_user then raise exception 'Không tìm thấy đơn hàng.' using errcode = 'P0001'; end if;
  if o.payment_provider <> 'laca_wallet' or o.payment_status <> 'PENDING' then
    raise exception 'Đơn này không chờ thanh toán bằng Số dư LaCa.' using errcode = 'P0001';
  end if;
  -- khoá dòng ví: 2 đơn trả cùng lúc phải xếp hàng, đơn sau thấy số dư đã bị trừ
  select balance into v_bal from public.wallets where user_id = p_user for update;
  if coalesce(v_bal, 0) < o.total then
    raise exception 'Số dư LaCa không đủ: còn %, đơn cần %.', public.laca_vnd(coalesce(v_bal, 0)), public.laca_vnd(o.total) using errcode = 'P0001';
  end if;
  insert into public.wallet_ledger (user_id, amount, kind, order_id, note, actor)
  values (p_user, -o.total, 'pay', o.id, 'Thanh toán đơn #' || o.id, p_user) returning id into v_ledger;

  perform set_config('laca.note', format('Thanh toán bằng Số dư LaCa: -%s', public.laca_vnd(o.total)), true);
  update public.orders set payment_status = 'PAID', paid_at = now(), payment_ref = 'SODU-' || v_ledger, payment_expires_at = null where id = o.id;
  perform set_config('laca.note', '', true);
  update public.payment_transactions set status = 'PAID', paid_amount = o.total, transaction_id = 'SODU-' || v_ledger, paid_at = now(), updated_at = now()
   where order_id = o.id and status = 'PENDING';
  return jsonb_build_object('order_id', o.id, 'payment_status', 'PAID', 'balance', coalesce(v_bal, 0) - o.total);
end $$;
revoke all on function public.wallet_pay_order(text, uuid) from public, anon, authenticated;

-- ---------- 5. Khách xem số dư; admin xem / điều chỉnh ----------
create or replace function public.get_my_wallet() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from public.wallets where user_id = auth.uid()), 0),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'kind', kind, 'order_id', order_id, 'note', note, 'at', created_at) order by created_at desc)
                         from (select * from public.wallet_ledger where user_id = auth.uid() order by created_at desc limit 30) x), '[]'::jsonb));
$$;
revoke all on function public.get_my_wallet() from public, anon;
grant execute on function public.get_my_wallet() to authenticated;

create or replace function public.admin_wallet(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới xem được.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'balance', coalesce((select balance from public.wallets where user_id = p_user), 0),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'kind', kind, 'order_id', order_id, 'note', note, 'at', created_at) order by created_at desc)
                         from (select * from public.wallet_ledger where user_id = p_user order by created_at desc limit 50) x), '[]'::jsonb));
end $$;
revoke all on function public.admin_wallet(uuid) from public, anon;
grant execute on function public.admin_wallet(uuid) to authenticated;

-- điều chỉnh tay (đền bù, sửa sai): bắt buộc lý do, ghi thành một dòng sổ mới, không sửa dòng cũ
create or replace function public.admin_wallet_adjust(p_user uuid, p_amount integer, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới điều chỉnh số dư.' using errcode = '42501'; end if;
  if coalesce(p_amount, 0) = 0 or abs(p_amount) > 5000000 then raise exception 'Số tiền điều chỉnh không hợp lệ.' using errcode = 'P0001'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Ghi lý do điều chỉnh.' using errcode = 'P0001'; end if;
  insert into public.wallet_ledger (user_id, amount, kind, note, actor) values (p_user, p_amount, 'adjust', left(btrim(p_note), 200), auth.uid());
  perform public.laca_notify(p_user, null, 'wallet:adjust',
    format('Số dư LaCa %s %s', case when p_amount > 0 then 'được cộng' else 'bị trừ' end, public.laca_vnd(abs(p_amount))), left(btrim(p_note), 200));
  return jsonb_build_object('balance', (select balance from public.wallets where user_id = p_user));
end $$;
revoke all on function public.admin_wallet_adjust(uuid, integer, text) from public, anon;
grant execute on function public.admin_wallet_adjust(uuid, integer, text) to authenticated;
