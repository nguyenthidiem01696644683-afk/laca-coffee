/* Trang Tài khoản: tổng quan, đơn hàng, yêu thích, voucher, địa chỉ, gu, cài đặt */
'use strict';

/* ================= ACCOUNT PAGE ================= */
const orderCard = (o, live) => { const p = BY[o.lines[0].id], st = STATUS[o.status] || STATUS.new, n = o.lines.reduce((a, l) => a + l.qty, 0); return `<article class="ordercard${live ? ' ordercard--live' : ''}"><img src="${img(p.img)}" alt=""><div><div class="ordercard__id">#${o.id} · ${o.at}</div><b style="font-family:var(--font-display);font-weight:400;font-size:17px">${esc(p.name)}${o.lines.length > 1 ? ` + ${o.lines.length - 1} món khác` : ''}</b><div class="subtle" style="${live ? 'color:var(--ink)' : ''}">${n} món · ${money(o.total)}</div></div><div class="ordercard__right"><span class="badge badge--${st[1]}">${st[0]}${o.status === 'cancel' && o.refund ? ' · đang hoàn tiền' : ''}</span><div class="pdp__facts">${editLeft(promote(o)) ? `<button class="btn btn--sm btn--dark" type="button" data-edit-order="${o.id}">Sửa / huỷ</button>` : ''}<a class="btn btn--sm" href="#track-${o.id}">Theo dõi</a><button class="btn btn--sm btn--lime" type="button" data-reorder="${o.id}">Đặt lại đơn hàng</button></div></div></article>`; };
const GUEST_MSG = { orders: 'theo dõi và đặt lại đơn hàng', wishlist: 'xem lại món yêu thích', vouchers: 'lưu và dùng voucher', addresses: 'lưu địa chỉ giao hàng', taste: 'lưu gu uống của bạn', settings: 'quản lý tài khoản' };
let ACC_WALLET = null, accWalletBusy = false;
async function loadAccWallet() {
  if (accWalletBusy || !cloud?.sb) return; accWalletBusy = true;
  try { const { data, error } = await cloud.sb.rpc('get_my_wallet'); ACC_WALLET = error ? { balance: 0, history: [], error: true } : { balance: Number(data?.balance || 0), history: data?.history || [] }; }
  catch { ACC_WALLET = { balance: 0, history: [], error: true }; }
  accWalletBusy = false;
  if (cur === 'account') renderAccount(ACC_TAB);
}
let ACC_TAB = '';
function renderAccount(tab) {
  ACC_TAB = tab || '';
  if (me()?.cloud && ACC_WALLET === null) loadAccWallet();
  const u = me(), root = $('#account-root');
  if (!u) {
    const recent = S.orders.filter((o) => !o.user).slice(0, 3);
    const localFavs = S.guestFavs.length ? `<div class="section" style="padding-top:var(--space-6)"><div class="rowhead"><h2>Món bạn đã lưu tạm trên máy này</h2><span class="subtle">Đăng nhập để giữ trên mọi thiết bị</span></div><div class="grid3">${S.guestFavs.map((id) => card(BY[id])).join('')}</div></div>` : '';
    root.innerHTML = `<div class="guest-acc" data-phi="Lời mời : Quyền lợi = φ : 1">
      <div class="guest-acc__copy"><span class="hero__tag">Tài khoản LaCa</span><h1 class="h-page">${tab && GUEST_MSG[tab] ? `Đăng nhập để ${GUEST_MSG[tab]}` : 'Mua không cần tài khoản.<br>Có tài khoản thì tiện hơn.'}</h1>
        <p class="muted" style="font-size:17px">Bạn vẫn có thể xem menu, thêm vào giỏ và thanh toán như khách. Tạo tài khoản khi bạn muốn LaCa nhớ giúp những điều dưới đây.</p>
        <div class="auth__actions" style="justify-content:start"><button class="btn btn--go" type="button" data-open-auth="login"><span>Đăng nhập</span>${ico('arrow')}</button><button class="btn" type="button" data-open-auth="register">Tạo tài khoản</button><a class="btn btn--lime" href="#menu">Mua ngay không cần tài khoản</a></div></div>
      <div class="panel guest-acc__why"><h2 class="h-block">Quyền lợi thành viên</h2>${benefitList()}</div></div>
      ${localFavs}${recent.length ? `<div class="section" style="padding-top:var(--space-6)"><div class="rowhead"><h2>Đơn bạn vừa đặt trên máy này</h2></div><div class="stack">${recent.map((o) => orderCard(o)).join('')}</div></div>` : '<div style="height:var(--space-7)"></div>'}`;
    return;
  }
  const pts = u.points || 0, t = tab || '', orders = allOrders();
  const side = `<aside class="acc-side stack"><div class="panel profile"><div class="profile__who"><span class="avatar">${esc(initials(u.name))}</span><div><b>${esc(u.name)}</b><span class="subtle">${pts >= 450 ? 'Thành viên Vàng' : 'Thành viên mới'}</span></div></div><div class="points"><span class="muted">Điểm tích luỹ</span><b>${pts} LACA</b></div>${u.cloud ? `<a class="points points--wallet" href="#account-wallet"><span class="muted">Số dư LaCa</span><b data-wallet-bal>${ACC_WALLET ? money(ACC_WALLET.balance) : '…'}</b></a>` : ''}</div>
    <nav class="snav" aria-label="Tài khoản">${u.role === 'admin' ? `<a href="#admin" class="snav__admin">${ico('trend')}Trang quản trị</a>` : ''}${ACC_NAV.map(([h, i, n]) => `<a href="#${h}"${h === (t ? 'account-' + t : 'account') ? ' aria-current="page"' : ''}>${ico(i)}${n}${h === 'account-vouchers' ? `<span class="pill__n">${u.saved.length}</span>` : h === 'account-wishlist' ? `<span class="pill__n">${u.favs.length}</span>` : ''}</a>`).join('')}</nav></aside>`;
  const vcard = (v) => `<article class="voucher${v.c ? ' voucher--' + v.c : ''}"><div class="voucher__stub"><span class="voucher__value">${v.value}</span><span class="voucher__code">${v.code}</span></div><div class="voucher__body"><b>${v.cond}</b><span class="subtle">HSD: ${v.exp}</span><button class="btn" type="button" data-usecode="${v.code}">Dùng ngay</button></div></article>`;
  const empty = (i, h, p, a) => `<div class="empty-state"><span class="bigmark">${ico(i)}</span><h2>${h}</h2><p>${p}</p>${a}</div>`;
  let main = '';
  if (!t) {
    const live = orders.find((o) => o.status === 'making' || o.status === 'shipping');
    const last = orders.find((o) => o !== live), goal = pts >= 450 ? 500 : 450;
    main = `<div class="acc-main__head"><h1 class="h-page">Xin chào, ${esc(firstName(u.name))} 👋</h1>${pts >= 450 ? '<span class="sticker">Thành viên VIP</span>' : ''}</div>
      <div class="panel tier"><div class="rowhead" style="margin:0"><b style="font-family:var(--font-display);font-weight:400;font-size:var(--t-md)">${pts} LACA · ${pts >= 450 ? 'Hạng Vàng' : 'Thành viên mới'}</b><span class="subtle">Còn ${Math.max(0, goal - pts)} điểm lên ${pts >= 450 ? 'Kim Cương' : 'Vàng'}</span></div><div class="progress"><i style="width:${Math.min(100, (pts / goal) * 100)}%"></i></div></div>
      ${live ? `<div class="stack"><h2 class="h-block">Đơn đang xử lý</h2>${orderCard(live, true)}</div>` : ''}
      <div class="stack"><div class="rowhead" style="margin:0"><h2 class="h-block">Đặt lại món quen</h2><a class="linkbtn linkbtn--ink" href="#account-orders">Tất cả đơn</a></div>${last ? orderCard(last) : '<p class="muted">Chưa có đơn nào. <a href="#menu">Chọn món đầu tiên</a></p>'}</div>
      <div class="qtiles">
        <a class="qtile" href="#account-wishlist">${ico('heart')}<b>${u.favs.length}</b><span>Món yêu thích</span></a>
        <a class="qtile" href="#account-vouchers">${ico('ticket')}<b>${u.saved.length}</b><span>Voucher</span></a>
        ${u.cloud ? `<a class="qtile" href="#account-wallet">${ico('card')}<b data-wallet-bal>${ACC_WALLET ? money(ACC_WALLET.balance) : '…'}</b><span>Số dư LaCa</span></a>` : ''}
        <a class="qtile" href="#account-addresses">${ico('pin')}<b>${u.addrs.length}</b><span>Địa chỉ</span></a>
        <a class="qtile" href="#account-taste">${ico('coffee')}<b>${Object.values(u.prefs).flat().length || '–'}</b><span>Gu của tôi</span></a>
      </div>`;
  } else if (t === 'orders') {
    main = `<h1 class="h-page">Đơn hàng của tôi</h1>${orders.length ? `<div class="stack">${orders.map((o) => orderCard(o)).join('')}</div>` : empty('package', 'Chưa có đơn nào', 'Đơn bạn đặt khi đã đăng nhập sẽ hiện ở đây để theo dõi và đặt lại.', '<a class="btn btn--dark" href="#menu">Xem menu</a>')}`;
  } else if (t === 'wallet') {
    // Số dư LaCa (supabase/so-du-laca.sql): tiền hoàn chọn nhận vào tài khoản; dùng ở bước thanh toán, không rút ra tiền mặt
    const w = ACC_WALLET, KIND = { refund: 'Hoàn tiền', pay: 'Thanh toán', adjust: 'Điều chỉnh' };
    main = `<h1 class="h-page">Số dư LaCa</h1>
      <div class="panel wallet-hero"><span class="muted">Số dư hiện có</span><b class="wallet-hero__bal">${w ? money(w.balance) : '…'}</b>
        <p class="subtle" style="margin:0">Khi báo lỗi đơn, chọn <b>"Số dư LaCa · nhận ngay"</b>: LaCa duyệt là tiền vào đây ngay, không phải chờ chuyển khoản. Dùng số dư ở bước thanh toán, đơn xác nhận tức thì. Số dư chỉ dùng mua hàng tại LaCa, không rút ra tiền mặt.</p>
        ${w && w.balance > 0 ? '<div><a class="btn btn--go" href="#menu"><span>Dùng số dư đặt món</span></a></div>' : ''}</div>
      <div class="stack"><h2 class="h-block">Lịch sử</h2>${!w ? '<p class="muted">Đang tải…</p>' : w.error ? '<p class="muted">Chưa tải được số dư, thử tải lại trang.</p>' : w.history.length
        ? `<div class="panel wallet-list">${w.history.map((x) => `<div class="wallet-row"><div><span><b>${KIND[x.kind] || x.kind}</b>${x.order_id ? ` · <a href="#track-${esc(x.order_id)}">#${esc(x.order_id)}</a>` : ''}</span><span class="subtle">${new Date(x.at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}${x.kind === 'adjust' && x.note ? ` · ${esc(x.note)}` : ''}</span></div><b class="${x.amount > 0 ? 'wallet-plus' : 'wallet-minus'}">${x.amount > 0 ? '+' : '−'}${money(Math.abs(x.amount))}</b></div>`).join('')}</div>`
        : '<p class="muted">Chưa có giao dịch nào.</p>'}</div>`;
  } else if (t === 'wishlist') {
    main = `<h1 class="h-page">Món yêu thích</h1>${u.favs.length ? `<div class="grid3">${u.favs.map((id) => card(BY[id])).join('')}</div>` : empty('heart', 'Chưa thả tim món nào', 'Bấm vào trái tim trên mỗi món để lưu lại đây.', '<a class="btn btn--dark" href="#menu">Xem menu</a>')}`;
  } else if (t === 'vouchers') {
    main = `<div class="rowhead" style="margin:0"><h1 class="h-page">Kho voucher</h1><a class="btn btn--sm" href="#deals">Săn thêm mã</a></div>${u.saved.length ? `<div class="vgrid">${VOUCHERS.filter((v) => u.saved.includes(v.code)).map(vcard).join('')}</div>` : empty('ticket', 'Kho đang trống', 'Lưu mã ở trang Khuyến mãi để dùng khi thanh toán.', '<a class="btn btn--dark" href="#deals">Săn voucher</a>')}`;
  } else if (t === 'addresses') {
    main = `<h1 class="h-page">Địa chỉ nhận hàng</h1>${u.addrs.length ? `<div class="stack">${u.addrs.map(([id, n, who, a], k) => `<div class="addr" style="grid-template-columns:auto minmax(0,1fr) auto">${ico('pin')}<div><b>${esc(n)}</b>${k === 0 ? ' <span class="badge badge--done">Mặc định</span>' : ''}<div class="muted" style="font-size:14px">${esc(who)}</div><div style="font-size:14px">${esc(a)}</div></div><button class="linkbtn" type="button" data-deladdr="${k}" style="color:#C8106A">Xoá</button></div>`).join('')}</div>` : empty('pin', 'Chưa lưu địa chỉ', 'Địa chỉ bạn nhập khi thanh toán sẽ tự lưu ở đây.', '<a class="btn btn--dark" href="#menu">Đặt món</a>')}`;
  } else if (t === 'taste') {
    main = `<h1 class="h-page">Gu của tôi</h1><p class="muted">LaCa dùng gu này để chọn sẵn tâm trạng trong “Hôm nay uống gì?”.</p>
      ${Object.keys(PREF).map((k) => `<fieldset class="ogroup"><legend>${PREF_Q[k]} <small>chọn nhiều</small></legend><div class="opts">${PREF[k].map(([v, n]) => `<button class="pill" type="button" data-mypref="${k}:${v}" aria-pressed="${u.prefs[k].includes(v)}">${n}</button>`).join('')}</div></fieldset>`).join('')}
      <div><button class="btn btn--go" type="button" data-savepref><span>Lưu gu</span>${ico('check')}</button></div>`;
  } else if (t === 'settings') {
    main = `<h1 class="h-page">Cài đặt tài khoản</h1>
      <form class="panel stack" data-settings novalidate><h2 class="h-block">Thông tin cá nhân</h2>
        <div class="grid2"><div class="field"><label for="s-name">Họ tên</label><input class="input" id="s-name" value="${esc(u.name)}" autocomplete="name"><span class="ferr" data-serr="s-name"></span></div>
        <div class="field"><span class="label">Đăng nhập bằng</span><input class="input" value="${esc(u.email || u.phone)}" readonly aria-label="Email hoặc số điện thoại đăng nhập"></div></div>
        <div><button class="btn btn--go" type="submit"><span>Lưu thay đổi</span>${ico('check')}</button></div></form>
      <form class="panel stack" data-changepw novalidate><h2 class="h-block">Đổi mật khẩu</h2>
        <div class="grid2">${pwField('c-old', 'Mật khẩu hiện tại', 'current-password')}${pwField('c-new', 'Mật khẩu mới', 'new-password')}</div>
        <p class="ferr" role="alert" data-serr="pw"></p><div><button class="btn" type="submit">Đổi mật khẩu</button></div></form>
      <div class="panel stack"><h2 class="h-block">Phiên đăng nhập</h2><p class="muted">Đăng xuất không xoá giỏ hàng hiện tại.</p><div><button class="btn" type="button" data-signout-page>Đăng xuất</button></div></div>`;
  }
  root.innerHTML = `<div class="account" data-phi="Menu : Nội dung = 1 : φ³">${side}<div class="acc-main" id="acc-main">${main}</div></div>`;
}
$('#account-root').addEventListener('click', (e) => {
  const oa = e.target.closest('[data-open-auth]'); if (oa) return openAuth(oa.dataset.openAuth);
  const mp = e.target.closest('[data-mypref]'); if (mp) { mp.setAttribute('aria-pressed', mp.getAttribute('aria-pressed') !== 'true'); return; }
  if (e.target.closest('[data-savepref]')) { const u = me(); Object.keys(PREF).forEach((k) => { u.prefs[k] = $$(`[data-mypref^="${k}:"][aria-pressed="true"]`).map((b) => b.dataset.mypref.split(':')[1]); }); save(); toast('Đã lưu gu của bạn'); return; }
  const da = e.target.closest('[data-deladdr]'); if (da) { const u = me(), [a] = u.addrs.splice(+da.dataset.deladdr, 1); save(); route(); toast(`Đã xoá địa chỉ ${a[1]}`, ['Hoàn tác', () => { u.addrs.splice(+da.dataset.deladdr, 0, a); save(); route(); }]); return; }
  if (e.target.closest('[data-signout-page]')) signOut();
  const t = e.target.closest('[data-pw]'); if (t) { const i = $('#' + t.dataset.pw), show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Ẩn' : 'Hiện'; t.setAttribute('aria-pressed', show); }
});
$('#account-root').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, u = me();
  if (f.matches('[data-settings]')) { const n = $('#s-name').value.trim(); $('[data-serr="s-name"]').textContent = n.length < 2 ? 'Nhập họ tên của bạn.' : ''; if (n.length < 2) return; u.name = n; save(); syncAccountUI(); route(); toast('Đã lưu thông tin'); }
  if (f.matches('[data-changepw]')) {
    const o = $('#c-old').value, n = $('#c-new').value, err = $('[data-serr="pw"]');
    if ((await hashPw(o, u.salt)) !== u.hash) { err.textContent = 'Mật khẩu hiện tại chưa đúng.'; return; }
    if (n.length < 8 || !/[a-zA-Z]/.test(n) || !/\d/.test(n)) { err.textContent = 'Mật khẩu mới cần ít nhất 8 ký tự, có cả chữ và số.'; return; }
    u.salt = newSalt(); u.hash = await hashPw(n, u.salt); save(); err.textContent = ''; f.reset(); toast('Đã đổi mật khẩu');
  }
});
document.addEventListener('click', (e) => {
  const u = e.target.closest('#account-root [data-usecode]'); if (u) { S.voucher = u.dataset.usecode; save(); toast(`Mã ${S.voucher} sẽ được áp dụng ở giỏ hàng`, ['Tới giỏ', () => go('cart')]); }
});
