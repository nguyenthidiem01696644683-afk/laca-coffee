-- LaCa Coffee · Supabase Storage: kho ảnh sản phẩm, admin tải ảnh ngay trên trang Quản trị (không cần deploy).
-- Cách chạy: SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn.
-- Cần chạy schema.sql trước (dùng hàm public.is_admin()).

-- 1. Kho "product-images": công khai để ai cũng xem được ảnh; tối đa 2 MB mỗi ảnh; chỉ nhận JPG, PNG, WebP, GIF
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 2. Quyền: ai cũng xem; chỉ tài khoản admin được tải lên, sửa, xoá ảnh trong kho này
drop policy if exists "product-images: ai cũng xem" on storage.objects;
create policy "product-images: ai cũng xem" on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');
drop policy if exists "product-images: admin tải lên" on storage.objects;
create policy "product-images: admin tải lên" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product-images: admin sửa" on storage.objects;
create policy "product-images: admin sửa" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin()) with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product-images: admin xoá" on storage.objects;
create policy "product-images: admin xoá" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
