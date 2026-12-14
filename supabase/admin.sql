-- Chạy SAU KHI đã tạo tài khoản admin@laca.vn trong Authentication → Users → Add user.
update public.profiles set role = 'admin', name = 'Quản lý LaCa'
where id = (select id from auth.users where email = 'admin@laca.vn');

-- kiểm tra: phải ra 1 dòng role = admin
select p.name, u.email, p.role from public.profiles p join auth.users u on u.id = p.id where p.role = 'admin';
