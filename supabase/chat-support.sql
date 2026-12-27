-- LaCa Coffee · Bước 21: Chăm sóc khách hàng (AI chatbox + live chat + Telegram + tab Hỗ trợ khách trong admin)
-- Chạy SAU các file trước (cần public.profiles, public.is_admin(), public.products, public.orders).
-- Cách chạy: Supabase → SQL Editor → New query → dán toàn bộ file → Run. Chạy lại nhiều lần vẫn an toàn, không xoá dữ liệu cũ.
--
-- Nguyên tắc bảo mật:
--   • Khách (đăng nhập hay khách vãng lai) KHÔNG đọc/ghi thẳng các bảng chat. Mọi thao tác của khách đi qua
--     Edge Function `chat` (dùng service role), function tự kiểm tra hội thoại có đúng của khách không.
--   • Khách vãng lai giữ một mã bí mật trong trình duyệt; database chỉ lưu bản băm SHA-256 (guest_token_hash).
--   • Admin đọc bằng RLS (is_admin()) và thao tác qua các hàm admin_chat_* (security definer, tự kiểm is_admin()).
--   • AI và Telegram chỉ ghi qua các hàm chat_* mà chỉ service role (Edge Function) gọi được.
--   • Realtime cho khách: database phát tín hiệu "có thay đổi" (không kèm nội dung) lên kênh broadcast có tên ngẫu nhiên
--     rt_topic của từng hội thoại; trình duyệt nhận tín hiệu rồi gọi Edge Function lấy tin mới.

create extension if not exists pgcrypto;

-- ========== 1. Bảng ==========
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,      -- khách đã đăng nhập
  guest_session_id uuid,                                            -- khách vãng lai (UUID do máy chủ tạo)
  guest_token_hash text,                                            -- SHA-256 của mã bí mật trong trình duyệt khách
  customer_name text,
  status text not null default 'ai_active' check (status in ('ai_active', 'waiting_admin', 'human_active', 'resolved', 'closed')),
  support_mode text not null default 'ai' check (support_mode in ('ai', 'waiting_admin', 'human')),
  ai_enabled boolean not null default true,
  assigned_admin_id uuid references auth.users (id) on delete set null,
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  handoff_reason text,
  rt_topic text not null unique default ('chat-' || encode(gen_random_bytes(16), 'hex')),
  created_ip_hash text,                                             -- băm IP, chỉ để chống tạo hội thoại hàng loạt
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  last_sender_type text,
  unread_admin integer not null default 0,
  unread_customer integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversations_user_idx on public.conversations (user_id, last_message_at desc);
create index if not exists conversations_guest_idx on public.conversations (guest_session_id);
create index if not exists conversations_status_idx on public.conversations (status, last_message_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid,                                                   -- auth.users.id của khách / admin (nếu có)
  sender_type text not null check (sender_type in ('customer', 'ai', 'admin', 'system')),
  sender_label text,                                                -- tên hiển thị: "Minh (Telegram)", "Quản lý LaCa"…
  source text not null default 'website' check (source in ('website', 'telegram', 'ai', 'system')),
  message_content text not null check (char_length(message_content) between 1 and 4000),
  message_type text not null default 'text' check (message_type in ('text', 'image', 'file', 'system')),
  telegram_update_id bigint unique,
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at);

create table if not exists public.chatbot_knowledge (
  id bigserial primary key,
  title text not null,
  content text not null,
  category text not null default 'faq',
  source_type text not null default 'manual',                      -- manual / policy / store …
  source_id text unique,                                            -- khoá để file này cập nhật lại nội dung mẫu
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_assignments (
  id bigserial primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  admin_label text,
  assigned_at timestamptz not null default now(),
  released_at timestamptz,
  status text not null default 'active' check (status in ('active', 'released', 'transferred'))
);
create index if not exists admin_assignments_conv_idx on public.admin_assignments (conversation_id, assigned_at desc);

create table if not exists public.telegram_processed_updates (
  update_id bigint primary key,
  processed_at timestamptz not null default now()
);

-- tin Telegram bot đã gửi ↔ hội thoại: nhân viên bấm Reply vào tin nào thì biết trả lời hội thoại nào
create table if not exists public.telegram_message_map (
  chat_id bigint not null,
  message_id bigint not null,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (chat_id, message_id)
);

-- ========== 2. Quyền: khách không chạm trực tiếp, admin đọc theo RLS ==========
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.chatbot_knowledge enable row level security;
alter table public.admin_assignments enable row level security;
alter table public.telegram_processed_updates enable row level security;
alter table public.telegram_message_map enable row level security;

revoke all on public.conversations, public.messages, public.chatbot_knowledge, public.admin_assignments,
  public.telegram_processed_updates, public.telegram_message_map from anon, authenticated;
grant select on public.conversations, public.messages, public.admin_assignments to authenticated;
grant select, insert, update, delete on public.chatbot_knowledge to authenticated;
grant usage, select on sequence public.chatbot_knowledge_id_seq to authenticated;

drop policy if exists "conversations: admin xem" on public.conversations;
create policy "conversations: admin xem" on public.conversations for select to authenticated using (public.is_admin());
drop policy if exists "messages: admin xem" on public.messages;
create policy "messages: admin xem" on public.messages for select to authenticated using (public.is_admin());
drop policy if exists "assignments: admin xem" on public.admin_assignments;
create policy "assignments: admin xem" on public.admin_assignments for select to authenticated using (public.is_admin());
drop policy if exists "knowledge: admin quản lý" on public.chatbot_knowledge;
create policy "knowledge: admin quản lý" on public.chatbot_knowledge for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- telegram_processed_updates, telegram_message_map: không có policy → chỉ service role (Edge Function) dùng được

-- ========== 3. Khi có tin mới: cập nhật hội thoại + báo realtime cho khách ==========
create or replace function public.chat_ping(p_topic text, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- realtime.send có sẵn trên Supabase; tín hiệu không kèm nội dung tin nhắn
  perform realtime.send(jsonb_build_object('kind', p_kind, 'at', now()), 'changed', p_topic, false);
exception when others then
  null; -- realtime lỗi không được làm hỏng việc lưu tin; trình duyệt khách còn tự tải lại định kỳ
end $$;
revoke all on function public.chat_ping(text, text) from public, anon, authenticated;

create or replace function public.chat_after_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_topic text;
begin
  update public.conversations set
    last_message_at = new.created_at,
    last_message_preview = left(regexp_replace(new.message_content, '\s+', ' ', 'g'), 140),
    last_sender_type = new.sender_type,
    unread_admin = unread_admin + case when new.sender_type = 'customer' then 1 else 0 end,
    unread_customer = unread_customer + case when new.sender_type in ('ai', 'admin') then 1 else 0 end,
    updated_at = now()
  where id = new.conversation_id
  returning rt_topic into v_topic;
  perform public.chat_ping(v_topic, 'message');
  return new;
end $$;
drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages for each row execute function public.chat_after_message();

create or replace function public.chat_after_conv_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status or new.support_mode is distinct from old.support_mode then
    perform public.chat_ping(new.rt_topic, 'status');
  end if;
  return new;
end $$;
drop trigger if exists conversations_after_update on public.conversations;
create trigger conversations_after_update after update on public.conversations for each row execute function public.chat_after_conv_update();

-- ========== 4. Hàm cho Edge Function (chỉ service role gọi được) ==========
-- AI gửi câu trả lời: chỉ ghi khi hội thoại vẫn đang do AI phụ trách và khách chưa nhắn tin mới hơn
-- (tin mới hơn sẽ được AI trả lời gộp) → không bao giờ có AI chen vào khi nhân viên đã tiếp nhận.
create or replace function public.chat_post_ai(p_conv uuid, p_reply text, p_after uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.conversations; v_at timestamptz;
begin
  select * into c from public.conversations where id = p_conv for update;
  if not found or c.support_mode <> 'ai' or not c.ai_enabled or c.status in ('waiting_admin', 'human_active', 'closed') then return false; end if;
  select created_at into v_at from public.messages where id = p_after and conversation_id = p_conv;
  if v_at is not null and exists (select 1 from public.messages where conversation_id = p_conv and sender_type = 'customer' and created_at > v_at) then return false; end if;
  if exists (select 1 from public.messages where conversation_id = p_conv and sender_type in ('ai', 'admin') and created_at > coalesce(v_at, '-infinity')) then return false; end if;
  insert into public.messages (conversation_id, sender_type, sender_label, source, message_content)
  values (p_conv, 'ai', 'Trợ lý LaCa', 'ai', left(p_reply, 4000));
  update public.conversations set status = 'ai_active' where id = p_conv and status = 'resolved';
  return true;
end $$;

-- Chuyển cho nhân viên: tắt AI, chờ admin, báo khách. Trả về true nếu lần này mới chuyển (để chỉ báo Telegram 1 lần).
create or replace function public.chat_handoff(p_conv uuid, p_reason text, p_priority text default 'normal') returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conv for update;
  if not found then return false; end if;
  if c.support_mode = 'human' and c.status = 'human_active' then return false; end if; -- nhân viên đang xử lý rồi
  if c.support_mode = 'waiting_admin' and c.status = 'waiting_admin' then return false; end if;
  update public.conversations set status = 'waiting_admin', support_mode = 'waiting_admin', ai_enabled = false,
    handoff_reason = left(coalesce(p_reason, ''), 200),
    priority = case when p_priority = 'high' then 'high' else priority end, updated_at = now()
  where id = p_conv;
  insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
  values (p_conv, 'system', 'LaCa Support', 'system',
    'Yêu cầu của bạn đã được chuyển đến đội ngũ LaCa Support. Nhân viên sẽ hỗ trợ bạn sớm nhất có thể nhé!', 'system');
  return true;
end $$;

-- Nhân viên trả lời từ Telegram (Edge Function telegram-webhook đã kiểm tra Telegram user ID)
create or replace function public.chat_admin_external(p_conv uuid, p_text text, p_label text, p_update bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.conversations; v_id uuid;
begin
  select * into c from public.conversations where id = p_conv for update;
  if not found then raise exception 'Không tìm thấy hội thoại'; end if;
  if c.status = 'closed' then raise exception 'Hội thoại đã đóng'; end if;
  if c.support_mode <> 'human' or c.status <> 'human_active' then
    update public.conversations set status = 'human_active', support_mode = 'human', ai_enabled = false, updated_at = now() where id = p_conv;
    update public.admin_assignments set status = 'released', released_at = now() where conversation_id = p_conv and status = 'active';
    insert into public.admin_assignments (conversation_id, admin_id, admin_label) values (p_conv, null, p_label);
    insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
    values (p_conv, 'system', 'LaCa Support', 'system', 'Nhân viên LaCa đã tham gia cuộc trò chuyện.', 'system');
  end if;
  insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, telegram_update_id)
  values (p_conv, 'admin', p_label, 'telegram', left(p_text, 4000), p_update)
  returning id into v_id;
  return v_id;
end $$;

-- Mở lại hội thoại đã xử lý xong khi khách nhắn tiếp: AI còn bật → AI trả lời; AI tắt → chờ nhân viên
create or replace function public.chat_reopen(p_conv uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = p_conv for update;
  if not found then return null; end if;
  if c.status = 'resolved' then
    if c.ai_enabled then update public.conversations set status = 'ai_active', support_mode = 'ai' where id = p_conv;
    else update public.conversations set status = 'waiting_admin', support_mode = 'waiting_admin' where id = p_conv; end if;
  end if;
  select status into c.status from public.conversations where id = p_conv;
  return c.status;
end $$;

-- Telegram: tìm hội thoại theo mã ngắn 8 ký tự (#ab12cd34) mà bot hiện trong tin báo
create or replace function public.chat_find_by_code(p_code text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_ids uuid[];
begin
  if p_code !~ '^[0-9a-fA-F]{8}$' then return null; end if;
  select array_agg(id) into v_ids from (select id from public.conversations
    where replace(id::text, '-', '') like lower(p_code) || '%' order by last_message_at desc limit 2) x;
  if coalesce(array_length(v_ids, 1), 0) <> 1 then return null; end if; -- không có hoặc trùng mã → bắt dùng Reply
  return v_ids[1];
end $$;

-- Telegram: kết thúc hỗ trợ (/xong) hoặc trả hội thoại cho AI (/ai)
create or replace function public.chat_close_external(p_conv uuid, p_status text, p_enable_ai boolean, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status = 'ai' then
    update public.conversations set ai_enabled = true, support_mode = 'ai', status = 'ai_active', assigned_admin_id = null, updated_at = now() where id = p_conv;
    if not found then raise exception 'Không tìm thấy hội thoại'; end if;
    insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
    values (p_conv, 'system', 'LaCa Support', 'system', 'Trợ lý AI LaCa đã quay lại hỗ trợ bạn.', 'system');
  else
    if p_status not in ('resolved', 'closed') then raise exception 'Trạng thái không hợp lệ'; end if;
    update public.conversations set status = p_status, support_mode = case when p_enable_ai then 'ai' else 'waiting_admin' end,
      ai_enabled = p_enable_ai, assigned_admin_id = null, unread_admin = 0, updated_at = now() where id = p_conv;
    if not found then raise exception 'Không tìm thấy hội thoại'; end if;
    insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
    values (p_conv, 'system', 'LaCa Support', 'system',
      case when p_status = 'closed' then 'Cuộc trò chuyện đã kết thúc. Cảm ơn bạn đã liên hệ LaCa!'
           else 'Nhân viên đã hoàn tất hỗ trợ. Bạn cần gì thêm cứ nhắn nhé!' end, 'system');
  end if;
  update public.admin_assignments set status = 'released', released_at = now() where conversation_id = p_conv and status = 'active';
end $$;

revoke all on function public.chat_post_ai(uuid, text, uuid), public.chat_handoff(uuid, text, text),
  public.chat_admin_external(uuid, text, text, bigint), public.chat_reopen(uuid),
  public.chat_find_by_code(text), public.chat_close_external(uuid, text, boolean, text) from public, anon, authenticated;
do $$ begin
  grant execute on function public.chat_post_ai(uuid, text, uuid), public.chat_handoff(uuid, text, text),
    public.chat_admin_external(uuid, text, text, bigint), public.chat_reopen(uuid),
    public.chat_find_by_code(text), public.chat_close_external(uuid, text, boolean, text) to service_role;
exception when undefined_object then null; end $$;

-- ========== 5. Hàm cho trang admin (tự kiểm is_admin()) ==========
create or replace function public.admin_chat_label() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(name, ''), 'Nhân viên LaCa') from public.profiles where id = auth.uid();
$$;

create or replace function public.admin_chat_claim(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.conversations; v_label text := public.admin_chat_label();
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  select * into c from public.conversations where id = p_conv for update;
  if not found then raise exception 'Không tìm thấy hội thoại'; end if;
  if c.assigned_admin_id = auth.uid() and c.status = 'human_active' then return; end if;
  update public.conversations set status = 'human_active', support_mode = 'human', ai_enabled = false,
    assigned_admin_id = auth.uid(), updated_at = now() where id = p_conv;
  update public.admin_assignments set status = 'released', released_at = now() where conversation_id = p_conv and status = 'active';
  insert into public.admin_assignments (conversation_id, admin_id, admin_label) values (p_conv, auth.uid(), v_label);
  if c.status <> 'human_active' then
    insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
    values (p_conv, 'system', 'LaCa Support', 'system', v_label || ' đã tham gia cuộc trò chuyện.', 'system');
  end if;
end $$;

create or replace function public.admin_chat_send(p_conv uuid, p_text text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.conversations; v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  if char_length(v_text) = 0 or char_length(v_text) > 2000 then raise exception 'Tin nhắn trống hoặc quá dài (tối đa 2000 ký tự)'; end if;
  select * into c from public.conversations where id = p_conv;
  if not found then raise exception 'Không tìm thấy hội thoại'; end if;
  if c.status = 'closed' then raise exception 'Hội thoại đã đóng, khách sẽ mở hội thoại mới nếu cần'; end if;
  if c.status <> 'human_active' or c.assigned_admin_id is distinct from auth.uid() then perform public.admin_chat_claim(p_conv); end if;
  insert into public.messages (conversation_id, sender_id, sender_type, sender_label, source, message_content)
  values (p_conv, auth.uid(), 'admin', public.admin_chat_label(), 'website', v_text)
  returning id into v_id;
  -- admin đã trả lời thì coi như đã đọc hết tin khách
  update public.messages set read_at = now() where conversation_id = p_conv and sender_type = 'customer' and read_at is null;
  update public.conversations set unread_admin = 0 where id = p_conv;
  return v_id;
end $$;

create or replace function public.admin_chat_mark_read(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  update public.messages set read_at = now() where conversation_id = p_conv and sender_type = 'customer' and read_at is null;
  update public.conversations set unread_admin = 0 where id = p_conv and unread_admin <> 0;
end $$;

-- Kết thúc hỗ trợ: 'resolved' (khách nhắn tiếp thì mở lại) hoặc 'closed' (khách nhắn tiếp sẽ sang hội thoại mới).
-- p_enable_ai: bật lại AI cho lần khách nhắn sau.
create or replace function public.admin_chat_close(p_conv uuid, p_status text default 'resolved', p_enable_ai boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  if p_status not in ('resolved', 'closed') then raise exception 'Trạng thái không hợp lệ'; end if;
  update public.conversations set status = p_status, support_mode = case when p_enable_ai then 'ai' else 'waiting_admin' end,
    ai_enabled = p_enable_ai, assigned_admin_id = null, unread_admin = 0, updated_at = now() where id = p_conv;
  if not found then raise exception 'Không tìm thấy hội thoại'; end if;
  update public.admin_assignments set status = 'released', released_at = now() where conversation_id = p_conv and status = 'active';
  insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
  values (p_conv, 'system', 'LaCa Support', 'system',
    case when p_status = 'closed' then 'Cuộc trò chuyện đã kết thúc. Cảm ơn bạn đã liên hệ LaCa!'
         else 'Nhân viên đã hoàn tất hỗ trợ. Bạn cần gì thêm cứ nhắn nhé!' end, 'system');
end $$;

-- Bật lại AI ngay (nhân viên rời hội thoại) hoặc tắt AI (chờ nhân viên)
create or replace function public.admin_chat_set_ai(p_conv uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  if p_on then
    update public.conversations set ai_enabled = true, support_mode = 'ai', status = 'ai_active', assigned_admin_id = null, updated_at = now() where id = p_conv;
    update public.admin_assignments set status = 'released', released_at = now() where conversation_id = p_conv and status = 'active';
    insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
    values (p_conv, 'system', 'LaCa Support', 'system', 'Trợ lý AI LaCa đã quay lại hỗ trợ bạn.', 'system');
  else
    update public.conversations set ai_enabled = false,
      support_mode = case when support_mode = 'human' then 'human' else 'waiting_admin' end,
      status = case when status = 'human_active' then 'human_active' else 'waiting_admin' end, updated_at = now() where id = p_conv;
  end if;
end $$;

-- Chuyển hội thoại cho nhân viên khác (tài khoản có role = 'admin')
create or replace function public.admin_chat_assign(p_conv uuid, p_admin uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_label text;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  select coalesce(nullif(name, ''), 'Nhân viên LaCa') into v_label from public.profiles where id = p_admin and role = 'admin';
  if v_label is null then raise exception 'Người nhận không phải tài khoản quản lý'; end if;
  update public.conversations set assigned_admin_id = p_admin, status = 'human_active', support_mode = 'human', ai_enabled = false, updated_at = now() where id = p_conv;
  if not found then raise exception 'Không tìm thấy hội thoại'; end if;
  update public.admin_assignments set status = 'transferred', released_at = now() where conversation_id = p_conv and status = 'active';
  insert into public.admin_assignments (conversation_id, admin_id, admin_label) values (p_conv, p_admin, v_label);
  insert into public.messages (conversation_id, sender_type, sender_label, source, message_content, message_type)
  values (p_conv, 'system', 'LaCa Support', 'system', 'Cuộc trò chuyện được chuyển cho ' || v_label || '.', 'system');
end $$;

-- Danh sách nhân viên để chuyển hội thoại
create or replace function public.admin_chat_staff() returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.name, ''), 'Nhân viên LaCa') from public.profiles p where p.role = 'admin' and public.is_admin() order by 2;
$$;

-- Thông tin khách của hội thoại: chỉ phần cần để hỗ trợ (không có địa chỉ, không có thông tin hoàn tiền)
create or replace function public.admin_chat_customer(p_conv uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.conversations; v jsonb;
begin
  if not public.is_admin() then raise exception 'Chỉ quản lý mới được thao tác'; end if;
  select * into c from public.conversations where id = p_conv;
  if not found then return null; end if;
  if c.user_id is null then
    return jsonb_build_object('kind', 'guest', 'name', c.customer_name, 'guest_session_id', c.guest_session_id, 'created_at', c.created_at);
  end if;
  select jsonb_build_object('kind', 'user', 'user_id', c.user_id, 'name', coalesce(nullif(p.name, ''), c.customer_name),
           'phone', nullif(p.phone, ''), 'email', u.email,
           'orders', coalesce((select jsonb_agg(o order by o.created_at desc) from (
              select id, status, total, created_at from public.orders where user_id = c.user_id order by created_at desc limit 5) o), '[]'::jsonb))
    into v
  from auth.users u left join public.profiles p on p.id = u.id where u.id = c.user_id;
  return coalesce(v, jsonb_build_object('kind', 'user', 'user_id', c.user_id, 'name', c.customer_name));
end $$;

revoke all on function public.admin_chat_claim(uuid), public.admin_chat_send(uuid, text), public.admin_chat_mark_read(uuid),
  public.admin_chat_close(uuid, text, boolean), public.admin_chat_set_ai(uuid, boolean), public.admin_chat_assign(uuid, uuid),
  public.admin_chat_staff(), public.admin_chat_customer(uuid), public.admin_chat_label() from public, anon;
grant execute on function public.admin_chat_claim(uuid), public.admin_chat_send(uuid, text), public.admin_chat_mark_read(uuid),
  public.admin_chat_close(uuid, text, boolean), public.admin_chat_set_ai(uuid, boolean), public.admin_chat_assign(uuid, uuid),
  public.admin_chat_staff(), public.admin_chat_customer(uuid), public.admin_chat_label() to authenticated;

-- ========== 6. Realtime cho trang admin (theo RLS: chỉ admin nhận) ==========
do $$ begin
  begin alter publication supabase_realtime add table public.conversations; exception when duplicate_object then null; when undefined_object then null; end;
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; when undefined_object then null; end;
end $$;

-- kiến thức: ghi lại thời điểm sửa
create or replace function public.chat_knowledge_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists chatbot_knowledge_touch on public.chatbot_knowledge;
create trigger chatbot_knowledge_touch before update on public.chatbot_knowledge for each row execute function public.chat_knowledge_touch();

-- ========== 7. Kiến thức cho AI (admin sửa được; giá món KHÔNG ghi ở đây, AI đọc giá trực tiếp từ bảng products) ==========
insert into public.chatbot_knowledge (source_id, title, category, source_type, content) values
('store-info', 'Thông tin cửa hàng', 'store', 'store',
 'LaCa Coffee: cà phê Việt phong cách trẻ trung. 3 chi nhánh tại TP. Hồ Chí Minh: 120/4 Trần Hưng Đạo, Quận 1 · 28 Quốc Hương, TP. Thủ Đức · 211 Phan Xích Long, Phú Nhuận. Giờ mở cửa 7:00 – 22:00 mỗi ngày (chi nhánh Phú Nhuận tới 1:00). Hotline 1900 2232, email hotro@laca.vn.'),
('options', 'Size, đường, đá, topping', 'menu', 'store',
 'Đồ uống có 3 size: S (Nhỏ, 350ml, giá gốc), M (Vừa, 500ml, +6.000đ), L (Lớn, 700ml, +10.000đ). Chọn mức đường và mức đá khi thêm món vào giỏ. Topping: Trân châu đen +8.000đ, Thạch cà phê +6.000đ, Kem muối +10.000đ, Thêm shot espresso +12.000đ. Bánh và combo không có tuỳ chọn size/topping.'),
('ship', 'Giao hàng và nhận món', 'policy', 'policy',
 'Giao tận nơi: Hoả tốc khoảng 30 phút (phí 25.000đ) hoặc Tiêu chuẩn khoảng 60 phút (phí 15.000đ), cho địa chỉ gần chi nhánh (khoảng 5 km). Địa chỉ xa: LaCa gọi báo thời gian trước khi pha, khách có thể huỷ và được hoàn đủ nếu đã trả. Tự đến lấy: miễn phí, chọn chi nhánh và giờ lấy; món giữ tối đa 30 phút sau giờ hẹn. Website nhận đơn cả ngoài giờ, có thể chọn "Giao / lấy sau" và khung giờ.'),
('payment', 'Cách thanh toán', 'policy', 'policy',
 'LaCa nhận: chuyển khoản VietQR (qua SePay), cổng SePay, ví MoMo, thẻ ATM nội địa (Napas, qua MoMo), tiền mặt khi nhận hàng (COD) và Số dư LaCa. Đơn online được giữ món 10–15 phút, quá hạn chưa trả thì tự huỷ. Thanh toán không thành công thì không bị trừ tiền. VietQR: quét mã QR trên trang thanh toán bằng app ngân hàng, giữ nguyên nội dung chuyển khoản; trang tự cập nhật khi nhận được tiền. LaCa không lưu số thẻ.'),
('order-flow', 'Cách đặt hàng', 'guide', 'store',
 'Đặt hàng: vào Menu, chọn món và tuỳ chọn (size, đường, đá, topping), bấm thêm vào giỏ → mở Giỏ hàng → Thanh toán: nhập tên, số điện thoại, chọn giao tận nơi hoặc tự đến lấy, chọn cách thanh toán, có thể nhập mã giảm giá (mỗi đơn 1 mã) → Đặt hàng. Không cần tài khoản vẫn đặt được.'),
('order-track', 'Theo dõi đơn hàng', 'guide', 'store',
 'Xem trạng thái đơn ở trang Theo dõi đơn (order.html) bằng mã đơn (dạng LACA-…) nhận được sau khi đặt; khách có tài khoản xem trong trang Tài khoản → Lịch sử đơn. Trạng thái: Đã xác nhận → Đang pha → Đang giao → Đã giao. Email cập nhật trạng thái gửi tới email nhập khi đặt hàng.'),
('refund', 'Báo lỗi đơn và hoàn tiền', 'policy', 'policy',
 'Được hoàn tiền cả đơn (gồm phí giao) khi: giao sai/thiếu món hoặc topping; pha sai công thức, sai size, sai mức đường/đá; đồ uống bị đổ, vỡ niêm phong, có dị vật; giao trễ hơn 30 phút so với dự kiến. Cách yêu cầu: trong 24 giờ sau khi nhận, mở trang Theo dõi đơn, bấm "Báo lỗi đơn", chọn lý do, gửi 1–3 ảnh và chọn nơi nhận tiền (Số dư LaCa – vào ngay khi duyệt; ngân hàng/MoMo – 1–3 ngày làm việc; tiền mặt tại quán cho đơn COD). LaCa duyệt trong giờ làm việc. LaCa không pha lại món thay cho hoàn tiền; không đổi trả vì đổi ý.'),
('cancel', 'Huỷ đơn', 'policy', 'policy',
 'Đơn COD: tự huỷ hoặc sửa trong 5 phút đầu khi quán chưa pha (nút "Sửa / huỷ đơn" ở trang Theo dõi đơn). Đơn chưa thanh toán online: bấm Huỷ trên trang SePay/MoMo hoặc để quá hạn thì tự huỷ. Đơn đã thanh toán online: không tự huỷ trên web, gọi hotline 1900 2232; đơn bị huỷ sau khi đã trả được hoàn đủ.'),
('wallet', 'Số dư LaCa', 'policy', 'policy',
 'Số dư LaCa là tiền hoàn giữ trong tài khoản (không phải ví điện tử): không nạp, không chuyển cho người khác, không hết hạn, chỉ dùng thanh toán đơn tại LaCa. Xem số dư và lịch sử ở trang Tài khoản → Số dư LaCa. Muốn chuyển số dư về ngân hàng: gọi 1900 2232 hoặc email hotro@laca.vn, xử lý 1–3 ngày làm việc.'),
('voucher', 'Mã giảm giá', 'faq', 'store',
 'Mỗi đơn dùng 1 mã giảm giá, nhập ở bước Thanh toán. Mã đang có và điều kiện xem ở trang Ưu đãi (deals.html). Một số mã chỉ dùng trong khung giờ hoặc sự kiện nhất định.')
on conflict (source_id) do update set title = excluded.title, content = excluded.content, category = excluded.category,
  source_type = excluded.source_type, updated_at = now();

-- ========== 8. Kiểm tra nhanh ==========
-- select status, support_mode, ai_enabled, last_message_preview from public.conversations order by last_message_at desc limit 10;
-- select sender_type, source, message_content, created_at from public.messages order by created_at desc limit 20;
