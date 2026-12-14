/* Trạng thái và lưu trữ.
 * Mọi dữ liệu của người dùng (giỏ hàng, đơn hàng, tài khoản, mã đã lưu, tích ly…) nằm trong object S.
 * Sau mỗi thay đổi, code gọi save() để ghi S vào localStorage của trình duyệt.
 * Khi chuyển sang Supabase: giữ nguyên S và save(); đổi phần đọc lúc mở trang (stored) và phần ghi trong save()
 * sang gọi Supabase (bảng orders, profiles…). Các file giao diện khác không cần sửa. */
'use strict';

/* ================= STATE (per-browser convenience; safe if storage is blocked) ================= */
const KEY = 'laca-site-v2';
let stored = null;
try { stored = JSON.parse(localStorage.getItem(KEY)); } catch { /* blocked or empty */ }
const S = Object.assign({ cart: [], cmp: [], users: [], session: null, guestFavs: [], voucher: '', ship: 'fast', pay: 'momo', addr: 'new', branch: 'thd', lucky: null, remind: [], info: { name: '', phone: '', email: '', address: '', note: '', when: 'now', slot: '' }, orders: [], last: null }, stored || {});
// khách mới: giỏ trống (S.cart mặc định là [] ở dòng trên)
let session = S.session; try { session = session || sessionStorage.getItem('laca-session'); } catch { /* no session storage */ }
const me = () => S.users.find((u) => u.id === session) || null;
// favourites & saved vouchers belong to the signed-in account; a guest's hearts are kept on this device and merged on sign-in
Object.defineProperty(S, 'favs', { get: () => (me() ? me().favs : S.guestFavs), set: (v) => { if (me()) me().favs = v; else S.guestFavs = v; } });
Object.defineProperty(S, 'saved', { get: () => me()?.saved || [], set: (v) => { if (me()) me().saved = v; } });

// gọi món tại bàn: mã QR trên bàn mở web dạng menu.html?ban=5&cn=thd; nhớ bàn trong 3 giờ
const tableNow = () => (S.table && Date.now() - S.table.at < 3 * 3600e3 ? S.table : null);
try {
  const q = new URLSearchParams(location.search), ban = q.get('ban');
  if (/^\d{1,3}$/.test(ban || '')) {
    const br = BRANCHES.find((b) => b[0] === q.get('cn')) || BRANCHES[0];
    S.table = { no: ban, branch: br[0], at: Date.now() }; S.branch = br[0];
    S.flash = `Chào bạn ở bàn ${ban} · ${br[1]}! Chọn món rồi đặt, LaCa mang ra tận bàn.`;
    history.replaceState(null, '', location.pathname + location.hash); // bỏ ?ban khỏi link để chia sẻ link không kéo theo số bàn
  }
} catch { /* old browser: table ordering just stays off */ }
if (tableNow()) S.ship = 'table'; else if (S.ship === 'table') { S.ship = 'fast'; S.table = null; }
const myAddrs = () => me()?.addrs || [];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, info: { ...S.info, card: '', exp: '', cvc: '' } })); } catch { /* storage unavailable: state stays in memory */ } if (typeof cloud === 'object') cloud.pushUser(); };
