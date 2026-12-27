/* Kết nối Supabase: đăng nhập, đơn hàng, menu, trang quản trị.
 * Nếu không tải được thư viện Supabase (mất mạng, mở file trực tiếp không có mạng…), mọi thứ chạy như cũ bằng dữ liệu trên trình duyệt. */
'use strict';

const SUPABASE_URL = 'https://olokivnwaldbubjzvzau.supabase.co';
// anon key được phép nằm trong code trình duyệt; quyền thật do Row Level Security trong supabase/schema.sql quyết định
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9sb2tpdm53YWxkYnVianp2emF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2OTM1NTMsImV4cCI6MjEwNzI2OTU1M30.ibs6LpiJnRldQYaBBQ0te8MO5DeJ7gJnzfz9571YEsU';

// PKCE: Google sends the user back with ?code=… (not #access_token=…, which the hash router would read as a page)
const OAUTH_BACK = new URLSearchParams(location.search).has('code');
const cloud = {
  sb: window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' } }) : null,
  uid: null, // Supabase user id of the signed-in account
  adminOrders: null, // filled for the admin page

  // local account record for a Supabase user (created on first sign-in on this device)
  // profile row; the data column only exists after supabase/customer-data.sql has been run
  // points/stamps columns only exist after supabase/olm-level2.sql (then the server owns them)
  async profile(id) {
    for (const cols of ['name, phone, role, data, points, stamps', 'name, phone, role, data', 'name, phone, role']) {
      const r = await this.sb.from('profiles').select(cols).eq('id', id).maybeSingle();
      if (!r.error) return r.data;
    }
    return null;
  },
  // điểm LACA và tem do máy chủ tính: đọc lại sau khi đặt / thanh toán / đơn đổi trạng thái
  serverLoyalty(u, p) {
    if (!u || typeof p?.points !== 'number') return false;
    const changed = u.points !== p.points || u.stamps !== p.stamps;
    u.serverLoyalty = true; u.points = p.points; u.stamps = p.stamps;
    return changed;
  },
  async refreshLoyalty() {
    const u = me(); if (!this.sb || !this.uid || u?.cloud !== this.uid) return;
    try {
      const { data, error } = await this.sb.from('profiles').select('points, stamps').eq('id', this.uid).maybeSingle();
      if (error) throw error;
      if (this.serverLoyalty(u, data)) { save(); if (['account', 'deals', 'checkout', 'order'].includes(cur)) route(); if (typeof syncAccountUI === 'function') syncAccountUI(); }
    } catch (err) { console.warn('[cloud] refreshLoyalty', err); }
  },

  // favourites, saved codes, addresses, taste, points and stamps follow the account to every device
  mergeData(u, d) {
    this.pulled = u.cloud; // pushes are allowed only after this device has seen the cloud copy
    const had = u.synced; u.synced = true;
    if (!d) return; // first device for this account: its local data gets uploaded
    this.mergeCart(d, !had);
    // a device that has synced before takes the cloud copy as is (so a removal made elsewhere sticks);
    // a device signing in for the first time keeps what it collected as a guest and adds the cloud items
    const first = !had, union = (a = [], b = []) => [...new Set([...(first ? a : []), ...b])];
    u.favs = union(u.favs, d.favs); u.saved = union(u.saved, d.saved);
    u.addrs = [...(first ? u.addrs || [] : []), ...(d.addrs || []).filter((a) => !first || !(u.addrs || []).some((b) => b[3] === a[3]))];
    if (d.prefs) u.prefs = d.prefs;
    if (!u.serverLoyalty) { // the server's columns win once they exist (see serverLoyalty)
      if (d.points != null) u.points = d.points;
      if (d.stamps != null) u.stamps = d.stamps;
    }
  },
  pushUser() {
    this.touchCart(); // ghi nhận giờ sửa giỏ kể cả khi chưa đăng nhập (để lúc đăng nhập biết bản nào mới hơn)
    const u = me(); if (!this.sb || !this.uid || u?.cloud !== this.uid || this.pulled !== this.uid) return;
    const row = { name: u.name, phone: u.phone || '', data: { favs: u.favs || [], saved: u.saved || [], addrs: u.addrs || [], prefs: u.prefs || null, cart: this.cartRows(S.cart), cartAt: S.cartAt || 0, ...(u.serverLoyalty ? {} : { points: u.points || 0, stamps: u.stamps ?? null }) } };
    const json = JSON.stringify(row); if (json === this.lastPush) return;
    clearTimeout(this.pushT);
    this.pushT = setTimeout(async () => {
      try { const { error } = await this.sb.from('profiles').update(row).eq('id', u.cloud); if (error) throw error; this.lastPush = json; } catch (err) { console.warn('[cloud] pushUser', err); }
    }, 800);
  },

  async localUser(user) {
    const p = await this.profile(user.id);
    let u = S.users.find((x) => x.cloud === user.id) || findUser(user.email);
    if (!u) { u = { id: 'u-' + user.id.slice(0, 8), name: p?.name || user.user_metadata?.name || user.email.split('@')[0], email: user.email, phone: p?.phone || '', salt: '', hash: '', favs: [], saved: [], prefs: { cats: [], taste: [], time: [] }, addrs: [], points: 0 }; S.users.push(u); }
    u.cloud = user.id; u.role = p?.role === 'admin' ? 'admin' : undefined; // the role comes from Supabase only
    if (p?.name) u.name = p.name;
    if (p?.phone) u.phone = p.phone;
    this.serverLoyalty(u, p);
    this.mergeData(u, p?.data);
    save(); return u;
  },

  // returns the local user on success, null when Supabase is off or the password is wrong
  async signIn(email, password) {
    if (!this.sb) return null;
    try {
      const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) return null;
      this.uid = data.user.id; const u = await this.localUser(data.user); this.syncOrders(u); this.listen(u); return u;
    } catch (err) { console.warn('[cloud] signIn', err); return null; }
  },

  // { uid, needsConfirm } on success, { error } when Supabase refuses, null when Supabase is off
  async signUp(email, password, name, phone) {
    if (!this.sb) return null;
    try {
      const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { name, phone } } });
      if (error) return { error: /registered|exists/i.test(error.message) ? 'Email này đã có tài khoản. Hãy đăng nhập nhé.' : error.message };
      if (data.session) this.uid = this.pulled = data.user.id; // a brand-new account has no cloud copy to wait for
      return { uid: data.user?.id || null, needsConfirm: !data.session };
    } catch (err) { console.warn('[cloud] signUp', err); return null; }
  },

  signOut() { const synced = !!this.uid && this.pulled === this.uid; if (this.ch) { this.sb.removeChannel(this.ch); this.ch = null; } if (this.nch) { this.sb.removeChannel(this.nch); this.nch = null; } this.notifs = null; bellRender(); clearTimeout(this.pushT); this.uid = null; this.pulled = null; this.lastPush = null; this.adminOrders = null; this.sb?.auth.signOut().catch(() => {});  if (synced) { S.cart = []; S.cartAt = 0; this.cartSig = '[]'; save(); if (typeof syncCartBadge === 'function') syncCartBadge(); } /* giỏ đã lưu trên tài khoản: máy dùng chung không để lộ giỏ */ },

  // order row ⇄ local order
  toRow(o) {
    const u = me();
    return { id: o.id, user_id: u?.cloud && u.cloud === this.uid ? this.uid : null, name: o.name, phone: o.phone, email: o.email || null, address: o.addr, ship: o.ship, pay: o.pay, voucher: o.voucher || null, sub: o.sub, fee: o.fee, disc: o.disc || 0, total: o.total, status: o.status, items: o.lines, ...(o.pay === 'momo_sandbox' ? { payment_status: 'NOT_APPLICABLE', payment_provider: 'momo_sandbox' } : {}), ...(o.table ? { table_no: o.table } : {}) }; // table_no only when set, so old databases without the column still accept orders
  },
  fromRow(r, userId) {
    const d = new Date(r.created_at);
    return { id: r.id, at: d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }), time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }), ts: d.getTime(), lines: r.items, sub: r.sub, fee: r.fee, disc: r.disc, total: r.total, voucher: r.voucher || '', pay: r.pay, ship: r.ship, name: r.name, phone: r.phone, email: r.email, addr: r.address, status: r.status, paymentStatus: r.payment_status, refund: r.refund, cancelReason: r.cancel_reason, table: r.table_no || undefined, deliveryNote: r.delivery_note || '', exchangeOf: r.exchange_of || '', user: userId, synced: true };
  },

  // resolves when the order is stored (or failed), so the page can move on without cutting the request
  async saveOrder(o) {
    if (!this.sb) return;
    try { const { error } = await this.sb.from('orders').insert(this.toRow(o)); if (error) throw error; o.synced = true; save(); this.refreshLoyalty(); } catch (err) { console.warn('[cloud] saveOrder', err); }
  },
  // a cancel inside the 5-minute window; true once Supabase has the order as cancelled
  async updateOrder(o) {
    if (!this.sb) return false;
    try {
      const { data, error } = await this.sb.rpc('cancel_order', { p_id: o.id, p_phone: o.phone || '', p_reason: o.cancelReason || '', p_note: o.cancelNote || '', p_refund: o.refund || null });
      if (!error) return data === true;
      if (!/cancel_order|PGRST202/.test(error.code + error.message)) throw error;
      // supabase/cancel-order.sql not run yet: old direct update, asking for the row back so a silent RLS skip shows up
      const r = await this.sb.from('orders').update({ status: o.status, refund: o.refund || null, cancel_reason: o.cancelReason || null, cancel_note: o.cancelNote || null }).eq('id', o.id).select('id');
      if (r.error) throw r.error; return r.data.length === 1;
    } catch (err) { console.warn('[cloud] updateOrder', err); return false; }
  },

  // orders placed from other devices appear in "Đơn hàng của tôi"
  async syncOrders(u) {
    if (!this.sb || !u?.cloud) return;
    try {
      const { data, error } = await this.sb.from('orders').select('*').eq('user_id', u.cloud).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      let moved = false; // status changed elsewhere (admin) while this device was away
      data.forEach((r) => { const o = S.orders.find((x) => x.id === r.id); if (o && this.ahead(r.status, o.status)) { o.status = r.status; o.refund = r.refund; o.deliveryNote = r.delivery_note || ''; moved = true; } if (o) { o.paymentStatus = r.payment_status || o.paymentStatus; o.synced = true; } });
      if (moved) { save(); this.refreshLoyalty(); if (['account', 'order'].includes(cur)) route(); }
      const have = new Set(S.orders.map((o) => o.id)), add = data.filter((r) => !have.has(r.id) && r.items?.every((l) => BY[l.id])).map((r) => this.fromRow(r, u.id));
      if (add.length) { S.orders.push(...add); S.orders.sort((a, b) => (b.ts || 0) - (a.ts || 0)); save(); if (cur === 'account') route(); }
    } catch (err) { console.warn('[cloud] syncOrders', err); }
  },

  // a status only moves forward (local orders turn "making" on their own after 5 minutes); a cancel always wins;
  // "giao không thành công" chen vào sau "đang giao", rồi giao lại (shipping) hoặc huỷ (supabase/olm-level3.sql)
  ahead: (to, from) => to !== from && (to === 'cancel' || (to === 'delivery_failed' && from !== 'cancel') || TRACK.indexOf(to) > TRACK.indexOf(from)),

  // live order updates (Supabase Realtime, needs supabase/qr-reviews-realtime.sql): a member hears about their own orders,
  // the admin hears every new order; RLS decides which rows each account receives
  listen(u = me()) {
    if (!this.sb || !this.uid || this.ch) return;
    const admin = u?.role === 'admin';
    this.ch = this.sb.channel('orders-live').on('postgres_changes', admin ? { event: '*', schema: 'public', table: 'orders' } : { event: 'UPDATE', schema: 'public', table: 'orders', filter: `user_id=eq.${this.uid}` }, (e) => this.onOrder(e)).subscribe();
    this.loadNotifs();
  },

  // ===== Giỏ hàng theo tài khoản: lưu trong profiles.data.cart, đồng bộ giữa các thiết bị =====
  // Bản nào sửa sau (cartAt) thì thắng; thiết bị đăng nhập lần đầu thì gộp giỏ khách lẻ với giỏ trên tài khoản.
  cartRows: (cart) => (cart || []).filter((l) => l && BY[l.id] && l.key).map((l) => ({ key: String(l.key), id: l.id, o: l.o || {}, note: l.note || '', qty: Math.max(1, Math.min(99, Math.floor(+l.qty) || 1)) })).slice(0, 50),
  cartSigOf(cart) { return JSON.stringify(this.cartRows(cart)); },
  touchCart() {
    const sig = this.cartSigOf(S.cart);
    if (this.cartSig === undefined) { this.cartSig = sig; return; } // lần đầu trên trang này: chỉ ghi nhớ, không coi là sửa
    if (sig !== this.cartSig) { this.cartSig = sig; S.cartAt = Date.now(); }
  },
  mergeCart(d, first) {
    const remote = this.cartRows(d.cart), at = +d.cartAt || 0;
    if (!Array.isArray(d.cart)) { this.cartSig = this.cartSigOf(S.cart); return; }
    if (first && S.cart.length) { // giỏ khách lẻ + giỏ trên tài khoản: cùng dòng thì lấy số lượng lớn hơn
      const merged = this.cartRows(S.cart);
      remote.forEach((r) => { const ex = merged.find((l) => l.key === r.key); ex ? (ex.qty = Math.max(ex.qty, r.qty)) : merged.push(r); });
      S.cart = merged; S.cartAt = Date.now(); this.cartSig = this.cartSigOf(S.cart);
    } else if (at > (S.cartAt || 0)) { // tài khoản có giỏ mới hơn (sửa ở thiết bị khác)
      S.cart = remote; S.cartAt = at; this.cartSig = this.cartSigOf(S.cart);
    } else this.cartSig = this.cartSigOf(S.cart);
    if (typeof syncCartBadge === 'function') syncCartBadge();
  },
  // quay lại tab: lấy giỏ mới nhất từ tài khoản (người dùng có thể vừa thêm món trên điện thoại)
  async refreshCart() {
    const u = me(); if (!this.sb || !this.uid || u?.cloud !== this.uid || this.pulled !== this.uid) return;
    const { data, error } = await this.sb.from('profiles').select('data').eq('id', this.uid).maybeSingle();
    const d = data?.data; if (error || !d || !Array.isArray(d.cart) || (+d.cartAt || 0) <= (S.cartAt || 0)) return;
    const before = this.cartSigOf(S.cart);
    S.cart = this.cartRows(d.cart); S.cartAt = +d.cartAt; this.cartSig = this.cartSigOf(S.cart);
    if (this.cartSig === before) return;
    this.lastPush = null; save(); syncCartBadge();
    if (['cart', 'checkout'].includes(cur)) route();
    toast('Giỏ hàng đã cập nhật theo thiết bị khác của bạn.');
  },

  // ===== Chuông thông báo của khách (bảng notifications, supabase/olm-level3.sql) =====
  notifs: null, // null = chưa có bảng / chưa đăng nhập: ẩn chuông
  async loadNotifs() {
    if (!this.sb || !this.uid) return;
    const { data, error } = await this.sb.from('notifications').select('*').eq('user_id', this.uid).order('created_at', { ascending: false }).limit(30);
    if (error) { console.warn('[cloud] notifications', error.message); return; } // chưa chạy olm-level3.sql
    this.notifs = data; bellRender();
    if (typeof admPopSync === 'function') admPopSync(); // trang admin: thông báo chưa xác nhận từ trước vẫn hiện lại
    if (this.nch) return;
    // kênh riêng: nếu bảng chưa bật Realtime thì không ảnh hưởng kênh đơn hàng
    this.nch = this.sb.channel('notifs-live').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${this.uid}` }, ({ new: n }) => {
      if (!n?.id || this.notifs?.some((x) => x.id === n.id)) return;
      this.notifs = [n, ...(this.notifs || [])].slice(0, 30); bellRender();
      if (typeof admPopOnNotif === 'function' && admPopOnNotif(n)) return; // trang admin: việc cần xử lý hiện ở popup (js/admin.js)
      toast(n.title, n.link ? ['Xem', () => go(n.link)] : null); notify('LaCa Coffee', n.title + (n.body ? ' · ' + n.body : ''));
      if (n.order_id) this.syncOrders(me());
    }).subscribe();
  },
  async readNotifs() {
    const unread = (this.notifs || []).filter((n) => !n.read_at); if (!unread.length) return;
    unread.forEach((n) => { n.read_at = new Date().toISOString(); }); bellRender();
    const { error } = await this.sb.rpc('mark_notifications_read', { p_ids: null }); if (error) console.warn('[cloud] mark read', error.message);
  },
  onOrder({ eventType, new: r }) {
    if (!r?.id) return;
    if (cur === 'admin') admRefresh();
    if (eventType === 'INSERT') {
      if (me()?.role !== 'admin' || r.user_id === this.uid) return;
      if (typeof admPopReady === 'function' && admPopReady()) return; // đã có popup đơn mới (supabase/thong-bao-admin.sql)
      const m = `Đơn mới #${r.id}${r.table_no ? ` · Bàn ${r.table_no}` : ''} · ${money(r.total)}`;
      toast(m, ['Xem đơn', () => go('admin-orders')]); notify('LaCa · Có đơn mới', m); return;
    }
    const o = S.orders.find((x) => x.id === r.id); if (!o || !this.ahead(r.status, o.status)) return;
    o.status = r.status; o.refund = r.refund; o.deliveryNote = r.delivery_note || ''; o.paymentStatus = r.payment_status || o.paymentStatus; save(); this.refreshLoyalty();
    const m = `Đơn #${o.id}: ${o.table && r.status === 'shipping' ? `đang mang ra bàn ${o.table}` : (STATUS[r.status] || [r.status])[0].toLowerCase()}`;
    if (!this.notifs) { toast(m, ['Xem đơn', () => go('track-' + o.id)]); notify('LaCa Coffee', m); } // có chuông thông báo thì chuông báo thay
    if (['account', 'order'].includes(cur)) route();
  },

  // a member reviews a dish from an order that has been delivered (RLS checks the order in supabase/qr-reviews-realtime.sql)
  // returns null on success, 'dup' when already reviewed, or a message to show
  async addReview(row) {
    if (!this.sb || !this.uid) return 'Bạn cần đăng nhập để gửi đánh giá.';
    try {
      const { error } = await this.sb.from('reviews').insert({ ...row, user_id: this.uid });
      if (error) return error.code === '23505' ? 'dup' : 'Chưa gửi được: chỉ đánh giá được món trong đơn đã giao của chính bạn.';
      if (this.reviews) (this.reviews[row.product_id] ||= []).unshift({ ...row, created_at: new Date().toISOString() });
      return null;
    } catch (err) { console.warn('[cloud] addReview', err); return 'Mất kết nối, thử lại sau nhé.'; }
  },

  // admin page: every order (RLS only returns them to an admin account)
  async loadAdmin() {
    if (!this.sb || !this.uid) return;
    try {
      const since = new Date(Date.now() - 7 * 864e5); since.setHours(0, 0, 0, 0);
      const { data, error } = await this.sb.from('orders').select('id, created_at, items, total, status, phone, payment_status, refunds(amount, status)').gte('created_at', since.toISOString()).order('created_at', { ascending: false });
      if (error) throw error;
      this.adminOrders = data; if (cur === 'admin' && !admTab) renderAdmin(); // only the overview uses these
    } catch (err) { console.warn('[cloud] loadAdmin', err); }
  },

  // menu: the products table decides what is sold (added, edited, hidden or deleted from the admin page)
  async loadProducts() {
    if (!this.sb) return;
    const sig = () => JSON.stringify(P.map((p) => [
  p.id, p.name, p.price, p.old, p.stock, p.img, p.tag, p.desc,
  p.drink, (p.flags || []).includes('new')
])), before = sig();
    let pruned = [];
    try {
      const { data, error } = await this.sb.from('products').select('*');
      if (error) throw error;
      if (!data.length) throw new Error('products table is empty'); // SQL not run yet: keep the built-in menu
      const txt = (s) => String(s ?? '').replace(/[<>"]/g, ''), ids = new Set(data.map((r) => r.id)), DRINK = ['ca-phe', 'matcha', 'tra'];
      for (const r of data) {
        let p = BY[r.id];
        if (!p) {
          if (EV_DISH.some((d) => d.id === r.id)) continue; // event dishes join the menu only while their event runs
          p = { id: r.id, mood: [], rating: 5, reviews: 0, sold: 0, ing: [], drink: r.is_drink ? 1 : 0, caf: 0, sweet: 2, kcal: 0, flags: [], pair: [] };
          P.push(p); BY[r.id] = p;
        }
        Object.assign(p, {
  name: txt(r.name),
  cat: r.cat,
  price: r.price,
  old: r.old || undefined,
  stock: r.active === false ? 0 : r.stock,
  img: txt(r.img) || p.img || 'paper',
  tag: txt(r.tag) || undefined,
  drink: r.is_drink ? 1 : 0
});

p.flags = (p.flags || []).filter(f => f !== 'new');

if (r.is_new) p.flags.push('new');
        if (r.description) p.desc = p.story = txt(r.description);
        p.slug = slugify(p.name); BY_SLUG[p.slug] = p;
        p.flags = [...(p.flags || []).filter((f) => f !== 'instock'), ...(p.stock > 0 ? ['instock'] : [])];
      }
      for (let k = P.length - 1; k >= 0; k--) if (!ids.has(P[k].id)) P.splice(k, 1); // deleted in admin; BY keeps it so old carts and orders still show the name
      // Món trong giỏ đã bị xoá ở trang admin (không còn trong BY): bỏ khỏi giỏ để trang giỏ hàng / thanh toán không bị lỗi
      pruned = S.cart.filter((l) => !BY[l.id]);
      if (pruned.length) { S.cart = S.cart.filter((l) => BY[l.id]); save(); if (typeof syncCartBadge === 'function') syncCartBadge(); }
    } catch (err) { console.warn('[cloud] loadProducts', err); }
    this.ready = true;
    if (!cur || (pruned.length && ['cart', 'checkout'].includes(cur)) || (sig() !== before && ['home', 'menu', 'product', 'cart', 'checkout', 'deals'].includes(cur))) route();
    if (pruned.length && typeof toast === 'function') toast(pruned.length > 1 ? `${pruned.length} món trong giỏ đã ngừng bán nên được bỏ ra khỏi giỏ.` : 'Một món trong giỏ đã ngừng bán nên được bỏ ra khỏi giỏ.');
  },

  // vouchers: the table replaces the public codes (hidden reward codes and event codes stay in js/data.js)
  async loadVouchers() {
    if (!this.sb) return;
    try {
      const { data, error } = await this.sb.from('vouchers').select('*');
      if (error) throw error;
      if (!data.length) return;
      const txt = (s) => String(s ?? '').replace(/[<>"]/g, ''), live = data.filter((r) => r.active);
      const def = Object.fromEntries(VOUCHERS.map((v) => [v.code, v])); // local hours stay until supabase/gio-vang-ton-kho.sql adds the columns
      for (let k = VOUCHERS.length - 1; k >= 0; k--) if (!VOUCHERS[k].hidden && !VOUCHERS[k].ev) VOUCHERS.splice(k, 1);
      VOUCHERS.unshift(...live.map((r) => ({ code: r.code, value: txt(r.value), cond: txt(r.cond), exp: txt(r.exp) || '—', c: r.color, kind: r.kind, amount: r.amount, max: r.max_disc, min: r.min_order, from: 'start_hour' in r ? r.start_hour : def[r.code]?.from, to: 'end_hour' in r ? r.end_hour : def[r.code]?.to })));
      if (['deals', 'cart', 'checkout', 'account'].includes(cur)) route();
    } catch (err) { console.warn('[cloud] loadVouchers', err); }
  },

  // events: the events table (supabase/su-kien.sql) replaces EVENTS in js/data.js; runs after products and vouchers so dish ids and codes can be checked
  async loadEvents() {
    if (!this.sb) return;
    try {
      const { data, error } = await this.sb.from('events').select('*').order('start_date');
      if (error) throw error;
      if (!data.length) return; // SQL not run yet (or every event deleted): keep the built-in events
      const t = (s) => esc(String(s ?? '').trim()), list = (s) => String(s || '').split(/[\s,]+/).filter(Boolean), old = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
      const evs = data.map((r) => {
        const e = old[r.id] || { id: r.id, icon: 'star4', acts: [], rules: [], tag: '', h1: '', lead: '', img: 'paper', cap: '', badge: '' };
        Object.assign(e, { name: t(r.name), title: t(r.title), color: r.color, tba: !r.active, start: new Date(r.start_date + 'T00:00:00'), end: new Date(r.end_date + 'T23:59:59'),
          dishes: list(r.dishes).filter((id) => BY[id] || EV_DISH.some((d) => d.id === id)), codes: list(r.codes).map((c) => c.toUpperCase()).filter((c) => VOUCHERS.some((v) => v.code === c)) });
        for (const k of ['tag', 'lead', 'img', 'cap']) if (r[k]) e[k] = t(r[k]); // empty = keep the built-in text
        if (r.h1) e.h1 = t(r.h1).replace(/\*(.+?)\*/g, '<em>$1</em>');
        if (r.badge) e.badge = t(r.badge).replace(/\|/g, '<br>');
        if (r.rules) e.rules = r.rules.split('\n').map((l) => [l, l.indexOf(':')]).filter(([l, i]) => i > 0 && l.slice(i + 1).trim()).map(([l, i]) => [t(l.slice(0, i)), [t(l.slice(i + 1))]]);
        e.alt ||= e.cap || e.name; e.tag ||= e.name; e.h1 ||= e.title;
        return e;
      });
      EVENTS.splice(0, EVENTS.length, ...evs);
      EV_LIVE.splice(0, EV_LIVE.length, ...EVENTS.filter((e) => evStatus(e) === 'live'));
      // codes: locked to their event's dates (pricing.js checks v.ev); a code whose event was deleted is hidden and refused
      for (const v of VOUCHERS) if (v.ev && !EVENTS.some((e) => e.id === v.ev)) v.hidden = true;
      for (const e of EVENTS) for (const c of e.codes) { const v = VOUCHERS.find((x) => x.code === c); v.ev = e.id; v.hidden = v.store || evStatus(e) !== 'live'; }
      // dishes: an event dish is on the menu only while an event that lists it runs
      const live = new Set(EV_LIVE.flatMap((e) => e.dishes));
      for (const d of EV_DISH) {
        const i = P.indexOf(BY[d.id]);
        if (live.has(d.id) && i < 0) { d.slug ||= slugify(d.name); d.flags ||= d.stock > 0 ? ['instock'] : []; P.push(d); BY[d.id] = d; BY_SLUG[d.slug] = d; }
        else if (!live.has(d.id) && i >= 0 && BY[d.id] === d) P.splice(i, 1); // BY keeps it so old carts and orders still show the name
      }
      const mi = CATS.findIndex((c) => c[0] === 'mua-le'), has = P.some((p) => p.cat === 'mua-le');
      if (has && mi < 0) CATS.splice(1, 0, ['mua-le', 'Mùa lễ', 'gift']); else if (!has && mi >= 0) CATS.splice(mi, 1);
      document.documentElement.style.setProperty('--c-mua-le', `var(--${(EV_LIVE[0] || EVENTS[0]).color || 'lime'})`);
      if (typeof evDot === 'function') evDot();
      if (typeof evCur !== 'undefined' && !EVENTS.some((e) => e.id === evCur && !e.tba)) evCur = (EV_LIVE[0] || EVENTS.find((e) => evStatus(e) === 'soon') || EVENTS.find((e) => !e.tba) || EVENTS[0]).id;
      if (['deals', 'menu', 'home', 'product', 'cart', 'checkout'].includes(cur)) route();
    } catch (err) { console.warn('[cloud] loadEvents', err); }
  },

  reviews: null, // { productId: [rows] } once loaded
  async loadReviews() {
    if (!this.sb) return;
    try {
      const { data, error } = await this.sb.from('reviews').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      this.reviews = {}; data.forEach((r) => (this.reviews[r.product_id] ||= []).push(r));
      if (cur === 'product') route();
    } catch (err) { console.warn('[cloud] loadReviews', err); }
  },

  async init() {
    if (!this.sb) return;
    Promise.all([this.loadProducts(), this.loadVouchers()]).then(() => this.loadEvents()); if ($('[data-page="product"]')) this.loadReviews();
    try {
      const { data } = await this.sb.auth.getSession();
      const user = data.session?.user; if (!user) return;
      this.uid = user.id;
      if (OAUTH_BACK && me()?.cloud !== user.id) { const g = await this.localUser(user); signIn(g, true); toast(`Đã đăng nhập bằng Google. Chào ${firstName(g.name)}!`); route(); }
      const u = me(); if (u && u.cloud === user.id) {
        this.syncOrders(u); this.listen(u); if (u.role === 'admin') this.loadAdmin();
        if (cur === 'order') route(); // review buttons need the signed-in account, known only now
        const p = await this.profile(user.id), before = JSON.stringify([u.favs, u.saved, u.addrs, u.prefs, u.points, u.stamps]);
        this.serverLoyalty(u, p); this.mergeData(u, p?.data); save();
        if (JSON.stringify([u.favs, u.saved, u.addrs, u.prefs, u.points, u.stamps]) !== before && ['account', 'deals', 'menu', 'home', 'product', 'checkout'].includes(cur)) route();
      }
    } catch (err) { console.warn('[cloud] init', err); }
  },
};
document.addEventListener('DOMContentLoaded', () => cloud.init());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cloud.refreshCart(); });

/* ===== Chuông thông báo trên header (nút #bell-btn trong js/header.js) ===== */
const bellAgo = (t) => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : new Date(t).toLocaleDateString('vi-VN'); };
function bellRender() {
  const b = document.getElementById('bell-btn'); if (!b) return;
  const list = cloud.notifs, n = (list || []).filter((x) => !x.read_at).length;
  b.hidden = !list; b.querySelector('.bell__n').textContent = n > 9 ? '9+' : n || '';
  b.setAttribute('aria-label', n ? `Thông báo, ${n} chưa đọc` : 'Thông báo');
  const d = document.getElementById('bell-dlg'); if (d?.open) bellList(d);
}
function bellList(d) {
  const list = cloud.notifs || [];
  d.querySelector('[data-bell-list]').innerHTML = list.length ? list.map((x) => `<li><button class="bell__item${x.read_at ? '' : ' bell__item--new'}" type="button"${x.link ? ` data-bell-go="${esc(x.link)}"` : ''}><b>${esc(x.title)}</b>${x.body ? `<span>${esc(x.body)}</span>` : ''}<small class="subtle">${bellAgo(x.created_at)}</small></button></li>`).join('')
    : '<li class="muted" style="padding:16px">Chưa có thông báo. Trạng thái đơn hàng, thanh toán và hoàn tiền sẽ hiện ở đây.</li>';
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#bell-btn')) {
    let d = document.getElementById('bell-dlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'bell-dlg'; d.className = 'drawer bell-dlg'; d.setAttribute('aria-labelledby', 'bell-h');
      d.innerHTML = `<button class="iconbtn drawer__close" type="button" data-bell-close aria-label="Đóng"><svg class="ico"><use href="#i-x"/></svg></button><div class="drawer__scroll"><h2 class="h-block" id="bell-h" style="margin-bottom:var(--space-3)">Thông báo</h2><ul class="bell__list" data-bell-list></ul></div>`;
      d.addEventListener('click', (ev) => {
        if (ev.target === d || ev.target.closest('[data-bell-close]')) return d.close();
        const g = ev.target.closest('[data-bell-go]'); if (g) { d.close(); go(g.dataset.bellGo); }
      });
      document.body.append(d);
    }
    bellList(d); d.showModal(); cloud.readNotifs();
  }
});
