-- LaCa Coffee · Supabase: khách huỷ / sửa đơn trong 5 phút đầu, cửa hàng thấy ngay.
-- Cách chạy: SQL Editor → New query → dán file này → Run. Chạy lại nhiều lần vẫn an toàn.
--
-- Vì sao cần hàm này: trước đây web cập nhật thẳng bảng orders. Nếu đơn không gắn tài khoản (khách đặt lúc chưa
-- đăng nhập, đăng nhập sau) thì Row Level Security lọc mất dòng đó mà không báo lỗi, nên admin vẫn thấy "Đã xác nhận".
-- Hàm dưới đây tự kiểm tra quyền và trả về true/false để web biết đã huỷ được hay chưa.

create or replace function public.cancel_order(p_id text, p_phone text, p_reason text, p_note text, p_refund jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.orders
     set status = 'cancel', cancel_reason = left(p_reason, 40), cancel_note = left(p_note, 300), refund = p_refund
   where id = p_id
     and status = 'confirmed'                                  -- barista chưa bắt đầu pha
     and created_at > now() - interval '7 minutes'             -- web cho sửa 5 phút, dư 2 phút cho mạng chậm
     and (
       (auth.uid() is not null and user_id = auth.uid())       -- đơn của tài khoản đang đăng nhập
       or (user_id is null and phone <> ''                     -- đơn khách lẻ: phải đúng số điện thoại đã đặt
           and regexp_replace(phone, '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'))
     );
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.cancel_order(text, text, text, text, jsonb) from public;
grant execute on function public.cancel_order(text, text, text, text, jsonb) to anon, authenticated;
