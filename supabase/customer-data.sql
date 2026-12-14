-- LaCa Coffee · Supabase, đợt 3: dữ liệu riêng của khách đi theo tài khoản
-- (món yêu thích, mã đã lưu, địa chỉ, gu đồ uống, điểm thưởng, dấu tích ly).
-- Cách chạy: SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn.

alter table public.profiles add column if not exists data jsonb;

-- khách tự sửa được hồ sơ của mình (policy "profiles: sửa của mình" đã có ở schema.sql)
grant update (data) on public.profiles to authenticated;

-- chặn dữ liệu rác quá lớn: một hồ sơ tối đa khoảng 20 KB
alter table public.profiles drop constraint if exists profiles_data_size;
alter table public.profiles add constraint profiles_data_size check (data is null or pg_column_size(data) < 20000);
