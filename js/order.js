/* Kết quả đơn hàng, theo dõi đơn, sửa / huỷ đơn, đặt lại đơn (dùng ở trang Đơn hàng và Tài khoản) */
'use strict';

/* ================= ORDER RESULT ================= */
/* ---- Sửa / huỷ đơn: 5 minutes after ordering the customer can cancel and fix what went wrong ---- */
const EDIT_MS = 5 * 60 * 1000;
const processingLeft = (o) => o && o.status === 'confirmed' && o.ts ? Math.max(0, EDIT_MS - (Date.now() - o.ts)) : 0;
// Online orders (SePay / MoMo) must not be edited/cancelled through the legacy client-side flow.
const isOnlinePay = (o) => ['sepay_qr', 'sepay_sandbox', 'momo_sandbox', 'momo_card', 'wallet'].includes(o?.pay);
const editLeft = (o) => !o || isOnlinePay(o) || o.paymentStatus === 'PENDING' || o.paymentStatus === 'EXPIRED' ? 0 : (o.status === 'confirmed' && o.ts && o.snap ? processingLeft(o) : 0);
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function promote(o) {
  if (o && o.status === 'confirmed' && o.ts && processingLeft(o) === 0 && (!isOnlinePay(o) || o.paymentStatus === 'PAID')) { o.status = 'making'; save(); }
  return o;
}
// Refunds for legacy methods are only illustrative; sandbox methods never move real money.
const REFUND_TO = { qr: 'tài khoản ngân hàng đã chuyển', momo: 'ví MoMo', zalo: 'ví ZaloPay', card: 'thẻ Visa / Mastercard' };
const refundOf = (o) => (!o || ['cod', 'sepay_qr', 'sepay_sandbox', 'momo_sandbox', 'momo_card', 'wallet'].includes(o.pay) ? null : { amount: o.total, to: REFUND_TO[o.pay] || PAY[o.pay]?.[0] || 'phương thức thanh toán ban đầu', days: o.pay === 'card' ? '5–15 ngày làm việc' : '1–3 ngày làm việc' });
const PAY_STATE = { UNPAID: 'Thu tiền khi nhận hàng', PENDING: 'Chờ xác nhận', PAID: 'Đã thanh toán', EXPIRED: 'Hết hạn thanh toán', FAILED: 'Thanh toán không thành công', PARTIALLY_REFUNDED: 'Đã hoàn một phần', REFUNDED: 'Đã hoàn tiền' };
const refundText = (r) => `Hoàn ${money(r.amount)} về ${r.to} trong ${r.days}`;
const refundNote = (o) => (o.status !== 'cancel' ? '' : `<p class="refund-note">${o.refund ? `<b>Đang hoàn tiền:</b> ${refundText(o.refund)}.` : isOnlinePay(o) ? (o.paymentStatus === 'PAID' ? 'Đơn đã thanh toán online: cửa hàng đã tạo khoản hoàn tiền, bạn xem tiến độ ở mục Hoàn tiền bên dưới.' : 'Đơn chưa thanh toán nên không cần hoàn tiền.') : 'Đơn trả tiền khi nhận nên không cần hoàn tiền.'}</p>`);
const editBox = (o) => editLeft(o) ? `<div class="oedit" data-oedit="${o.id}"><span class="oedit__ring" style="--left:${editLeft(o) / EDIT_MS}"><b>${mmss(editLeft(o))}</b></span><div class="oedit__txt"><b>Đặt nhầm gì đó?</b><span>Bạn còn <b data-oedit-t>${mmss(editLeft(o))}</b> để sửa hoặc huỷ đơn, trước khi barista bắt đầu pha.</span></div><button class="btn btn--dark" type="button" data-edit-order="${o.id}">Sửa / huỷ đơn</button></div>` : '';
const EDIT_REASONS = [
  ['items', 'Chọn sai món, size, đường hoặc đá', 'Mở lại giỏ hàng với đúng các món bạn đã chọn'],
  ['info', 'Sai tên hoặc số điện thoại', 'Quay lại bước Thông tin người nhận'],
  ['addr', 'Sai địa chỉ hoặc muốn đổi cách nhận', 'Quay lại bước Giao hàng'],
  ['pay', 'Muốn đổi cách thanh toán hoặc mã giảm giá', 'Quay lại bước Thanh toán'],
  ['cancel', 'Không muốn mua nữa', 'Huỷ đơn, món vẫn được giữ trong giỏ'],
];
function openEditOrder(id) {
  const o = S.orders.find((x) => x.id === id); if (!o || isOnlinePay(o) || !promote(o) || !editLeft(o)) { toast(isOnlinePay(o) ? 'Đơn thanh toán online không thể sửa hoặc huỷ tại đây. Nếu cần hỗ trợ giao dịch, vui lòng liên hệ cửa hàng.' : 'Đơn đã được pha chế nên không sửa được nữa. Gọi 1900 2232 nếu cần hỗ trợ.'); route(); return; }
  let dlg = $('#oedit-dlg');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'oedit-dlg'; dlg.className = 'drawer oedit-dlg'; dlg.setAttribute('aria-labelledby', 'oe-h'); document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-oe-close]')) dlg.close(); const go2 = e.target.closest('[data-oe-go]'); if (go2) { const r = $('input[name=oe-r]:checked', dlg); if (!r) { $('.oedit-dlg__err', dlg).textContent = 'Chọn một lý do để LaCa đưa bạn tới đúng chỗ cần sửa.'; return; } dlg.close(); editOrder(go2.dataset.oeGo, r.value, $('#oe-note', dlg).value.trim()); } });
    dlg.addEventListener('change', (e) => { if (e.target.name === 'oe-r') { $('.oedit-dlg__err', dlg).textContent = ''; $('[data-oe-go] span', dlg).textContent = e.target.value === 'cancel' ? 'Huỷ đơn' : 'Huỷ đơn & sửa lại'; } }); }
  dlg.innerHTML = `<button class="iconbtn drawer__close" type="button" data-oe-close aria-label="Đóng">${ico('x')}</button>
    <div class="drawer__scroll oedit-dlg__body">
      <span class="sticker" style="justify-self:start">Đơn #${o.id}</span>
      <h2 id="oe-h" class="h-block">Bạn muốn sửa gì?</h2>
      <p class="muted" style="font-size:14px">Đơn hiện tại sẽ được huỷ. LaCa giữ lại mọi thứ bạn đã nhập và đưa bạn tới đúng chỗ cần sửa, sửa xong chỉ cần đặt lại.</p>
      <p class="refund-note">${refundOf(o) ? `<b>${refundText(refundOf(o))}.</b> Nếu đặt lại, đơn mới thanh toán riêng như bình thường, mã giảm giá vẫn dùng lại được.` : 'Bạn chọn trả tiền khi nhận nên chưa bị trừ tiền, không cần hoàn.'}</p>
      <fieldset class="oedit-dlg__opts"><legend class="sr">Lý do</legend>${EDIT_REASONS.map(([v, t, d]) => `<label class="oedit-dlg__opt"><input type="radio" name="oe-r" value="${v}"><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</fieldset>
      <label class="field"><span style="font-size:13px;font-weight:600">Ghi chú cho LaCa <small class="subtle">(không bắt buộc)</small></span><textarea id="oe-note" rows="2" placeholder="VD: mình muốn đổi sang ít đá"></textarea></label>
      <p class="ferr oedit-dlg__err" role="alert"></p>
    </div>
    <div class="drawer__foot oedit-dlg__foot"><button class="btn" type="button" data-oe-close>Giữ đơn</button><button class="btn btn--go" type="button" data-oe-go="${o.id}"><span>Huỷ đơn & sửa lại</span></button></div>`;
  dlg.showModal(); $('input[name=oe-r]', dlg).focus();
}
async function editOrder(id, reason, note) {
  const o = S.orders.find((x) => x.id === id); if (!o || isOnlinePay(o) || !editLeft(o)) { toast(isOnlinePay(o) ? 'Đơn thanh toán online không thể sửa hoặc huỷ bằng thao tác này.' : 'Đơn đã được pha chế nên không sửa được nữa.'); return route(); }
  o.status = 'cancel'; o.cancelReason = reason; o.cancelNote = note; o.refund = refundOf(o);
  // wait for Supabase before leaving the page, otherwise the browser drops the request and the shop never hears of the cancel
  const told = await cloud.updateOrder(o), warn = told || !cloud.sb ? '' : ` Chưa báo được cho cửa hàng, gọi 1900 2232 để LaCa dừng pha đơn #${o.id}.`;
  const u = me(); if (u && o.undoAcc && o.user === u.id) { u.points = o.undoAcc.points; u.stamps = o.undoAcc.stamps; }
  const s = o.snap; S.cart = s.cart.map((l) => ({ ...l })); Object.assign(S.info, s.info); S.ship = s.ship; S.pay = s.pay; S.addr = s.addr; S.branch = s.branch; S.voucher = s.voucher;
  save(); syncCartBadge(true);
  if (reason === 'cancel') { toast(`Đã huỷ đơn #${o.id}.${o.refund ? ` ${refundText(o.refund)}.` : ''}${warn || ' Các món vẫn nằm trong giỏ nếu bạn đổi ý.'}`, warn ? null : ['Xem giỏ', () => go('cart')]); return route(); }
  const where = { items: 'giỏ hàng', info: 'bước Thông tin', addr: 'bước Giao hàng', pay: 'bước Thanh toán' }[reason];
  S.flash = `Đã huỷ đơn #${o.id}. Sửa ở ${where} rồi đặt lại nhé.${o.refund ? ' Tiền đơn cũ đang được hoàn riêng.' : ''}${warn}`; // shown by router.js on the next page
  if (reason !== 'items') S.coStep = { info: 1, addr: 2, pay: 3 }[reason];
  save(); go(reason === 'items' ? 'cart' : 'checkout');
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-edit-order]'); if (b) openEditOrder(b.dataset.editOrder); });
document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-reorder]');
  if (r) { const o = [...S.orders, ...SAMPLE_ORDERS].find((x) => x.id === r.dataset.reorder); const cut = []; o.lines.forEach((l) => { if (!BY[l.id]) return; const n = Math.min(l.qty, stockLeft(l.id)); if (n < l.qty) cut.push(BY[l.id].name); if (n <= 0) return; const key = lineKey(l.id, l.o, ''), ex = S.cart.find((c) => c.key === key); ex ? (ex.qty += n) : S.cart.push({ key, id: l.id, o: l.o, note: '', qty: n }); }); save(); syncCartBadge(true); toast(cut.length ? `Đã thêm lại đơn #${o.id}; ${cut.join(', ')} không còn đủ số lượng như lần trước` : `Đã thêm lại đơn #${o.id} vào giỏ hàng`, ['Xem giỏ', () => go('cart')]); }
});
setInterval(() => { $$('[data-oedit]').forEach((box) => { const o = S.orders.find((x) => x.id === box.dataset.oedit), left = editLeft(o);
  if (!left) { promote(o); route(); return; } const t = mmss(left); $('.oedit__ring b', box).textContent = t; $('[data-oedit-t]', box).textContent = t; $('.oedit__ring', box).style.setProperty('--left', left / EDIT_MS); }); }, 1000);
function renderOrder(failed) {
  const o = promote(S.orders.find((x) => x.id === S.last?.id) || S.last), root = $('#order-root'); // S.last is a separate copy after a reload; edits land in S.orders
  if (!o) { root.innerHTML = `<div class="empty-state" style="padding-block:var(--space-7)"><span class="bigmark">${ico('package')}</span><h1>Chưa có đơn nào</h1><p>Đặt món đầu tiên để theo dõi đơn hàng tại đây.</p><a class="btn btn--dark" href="#menu">Xem thực đơn</a></div>`; return; }
  const invoice = `<div class="panel"><h2 class="h-block" style="margin-bottom:var(--space-4)">Chi tiết hoá đơn</h2>
    <dl class="kv"><div><dt>Mã đơn hàng</dt><dd>#${o.id}</dd></div>${o.gift ? `<div><dt>Thiệp viết tay</dt><dd>Gửi ${esc(o.gift.to || 'người bạn thương')}: “${esc(o.gift.msg)}”</dd></div>` : ''}<div><dt>Người nhận</dt><dd>${esc(o.name)} · ${esc(o.phone)}</dd></div><div><dt>${o.ship === 'pickup' ? 'Nhận tại' : 'Giao tới'}</dt><dd>${esc(o.addr)}</dd></div><div><dt>Thanh toán</dt><dd>${PAY[o.pay]?.[0] || esc(o.pay || 'Chưa rõ')}${isOnlinePay(o) ? ` · ${PAY_STATE[o.paymentStatus] || 'Chưa xác nhận'}` : o.pay === 'cod' && o.paymentStatus ? ` · ${o.paymentStatus === 'PAID' ? 'Đã thu tiền mặt' : PAY_STATE[o.paymentStatus] || o.paymentStatus}` : ''}</dd></div></dl>
    <hr class="lc-dash" style="border:0;border-top:2px dashed var(--ink);margin:var(--space-4) 0">

<div class="sitems" style="border:0;padding:0">${o.lines.map((l) => {
  const p = BY[l.id];

  if (!p) {
    return `<div class="sitem">
      <div>
        <b>${esc(l.name || l.id || 'Sản phẩm')} × ${l.qty}</b>
        <small>Không tìm thấy thông tin sản phẩm.</small>
      </div>
      <span class="num">—</span>
    </div>`;
  }

  return `<div class="sitem">
    <img src="${img(p.img)}" alt="">
    <div>
      <b>${esc(p.name)} × ${l.qty}</b>
      <small>${esc(optText(p, l.o).join(' • '))}</small>
    </div>
    <span class="num">${money(unit(p, l.o) * l.qty)}</span>
  </div>`;
}).join('')}</div>
    <div class="stack" style="gap:8px;margin-top:var(--space-4)"><div class="srow"><span>Tạm tính</span><span>${money(o.sub)}</span></div><div class="srow"><span>${o.ship === 'table' ? `Phục vụ tại bàn ${esc(o.table || '')}` : o.ship === 'pickup' ? 'Tự đến lấy' : 'Phí giao hàng'}</span><span>${o.fee ? money(o.fee) : 'Miễn phí'}</span></div>${o.disc ? `<div class="srow srow--disc"><span>Mã giảm giá (${o.voucher})</span><span>−${money(o.disc)}</span></div>` : ''}${o.trial ? `<div class="srow srow--disc"><span>Thử món mới −20%</span><span>−${money(o.trial)}</span></div>` : ''}<div class="srow srow--total"><span>${failed ? 'Cần thanh toán' : o.pay === 'exchange' ? 'Làm lại món, không thu tiền' : o.pay === 'cod' ? 'Thu khi giao' : o.pay === 'cod' && o.paymentStatus === 'UNPAID' ? 'Trả khi nhận hàng' : isOnlinePay(o) && !['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.paymentStatus) ? 'Chờ xác nhận thanh toán' : 'Đã thanh toán'}</span><span class="price">${money(o.total)}</span></div></div></div>`;
  if (failed) {
    root.innerHTML = `<div class="result"><h1 class="result__banner result__banner--fail">Thanh toán chưa thành công</h1><p>Ngân hàng đã từ chối thẻ •••• ${esc((S.info.card || '').slice(-4))}. Bạn chưa bị trừ tiền và giỏ hàng vẫn được giữ nguyên.</p></div>
      <div class="result__grid" data-phi="φ : 1"><div class="panel stack"><h2 class="h-block">Thử cách khác nhé</h2><p class="muted">Kiểm tra lại số thẻ và hạn thẻ, hoặc chọn MoMo, VietQR hay tiền mặt khi nhận hàng.</p><ul class="stack" style="margin:0;padding-left:18px;gap:6px"><li>Thẻ có thể chưa bật thanh toán trực tuyến</li><li>Số dư hoặc hạn mức không đủ</li><li>Sai mã OTP hoặc hết thời gian xác thực</li></ul></div>${invoice}</div>
      <div class="result__cta"><button class="btn btn--go" type="button" data-retry><span>Chọn phương thức khác</span>${ico('arrow')}</button><a class="btn" href="#cart">Về giỏ hàng</a></div>`;
    $('[data-retry]', root).onclick = () => { S.coStep = 3; S.pay = 'momo'; save(); go('checkout'); };
    return;
  }
  const sepayPending = isOnlinePay(o) && !['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.paymentStatus);
const sepayExpired = isOnlinePay(o) && ['EXPIRED', 'FAILED'].includes(o.paymentStatus);

const resultHeading = o.status === 'cancel'
  ? `<h1 class="result__banner result__banner--fail">Đơn #${o.id} đã được huỷ</h1>${refundNote(o)}`
  : sepayExpired
    ? `<h1 class="result__banner result__banner--fail">Phiên thanh toán đã hết hạn</h1><p>Đơn #${o.id} chưa được thanh toán. Vui lòng liên hệ cửa hàng nếu cần hỗ trợ.</p>`
    : sepayPending
      ? `<h1 class="result__banner">Đang xác nhận thanh toán</h1><p>LaCa đang kiểm tra giao dịch cho đơn <b>#${o.id}</b>. Vui lòng chờ xác nhận trước khi đặt lại.</p>`
      : `<h1 class="result__banner">🎉 Đơn hàng đã được xác nhận!</h1><p>Cảm ơn ${esc(o.name.split(' ').pop())} đã chọn nạp năng lượng Street-Pop cùng LaCa Coffee! Mã đơn <b>#${o.id}</b>.</p>${editBox(o)}`;

root.innerHTML = `<div class="result">${resultHeading}</div>
    <div class="result__grid" data-phi="φ : 1"><div class="panel"><h2 class="h-block" style="margin-bottom:var(--space-4)">Trạng thái đơn hàng</h2>${trackHTML(o)}</div>${invoice}</div>
    ${!o.user ? `<div class="panel guest-upsell"><div><h2 class="h-block">Muốn theo dõi đơn hàng và đặt lại món nhanh hơn?</h2><p class="muted">Tạo tài khoản bằng thông tin bạn vừa nhập, chỉ cần thêm mật khẩu. Đơn #${o.id} sẽ được lưu vào tài khoản.</p>${benefitList(true)}</div><button class="btn btn--go" type="button" data-claim><span>Tạo tài khoản</span>${ico('arrow')}</button></div>` : ''}
    <div class="result__cta"><a class="btn btn--dark" href="#track-${o.id}">Theo dõi đơn hàng${ico('arrow')}</a><a class="btn" href="#menu">Tiếp tục mua sắm</a></div>`;
  const cl = $('[data-claim]', root);
  if (cl) cl.onclick = () => openAuth('register', { name: o.name, id: o.email || o.phone.replace(/[\s.-]/g, ''), after: () => { const u = me(); S.orders.filter((x) => !x.user && x.phone === o.phone).forEach((x) => { x.user = u.id; }); o.user = u.id; if (!u.serverLoyalty) u.points = (u.points || 0) + Math.floor(o.total / 10000); if (!u.addrs.length) u.addrs.push(['a1', 'Nhà riêng', `${o.name} · ${o.phone}`, o.addr]); save(); } });
}

function trackHTML(o) {
  // "Giao không thành công" đứng ở bước giao hàng; bước "Hoàn tất" chỉ có với đơn lưu trên máy chủ (supabase/olm-level3.sql)
  const fail = o.status === 'delivery_failed', st = fail ? 'shipping' : o.status;
  const steps = o.synced || o.status === 'completed' ? TRACK : TRACK.filter((k) => k !== 'completed');
  const at = steps.indexOf(st === 'failed' ? 'new' : st), eta = o.ship === 'std' ? 60 : 30;
  const tb = o.ship === 'table', pk = o.ship === 'pickup' || tb, sub = ['Đơn đã vào hệ thống LaCa', pk ? 'Cửa hàng đã nhận đơn' : 'Chi nhánh Q1 đã nhận đơn', 'Barista đang pha, khoảng 5 phút', fail ? `${esc(o.deliveryNote || 'Tài xế chưa giao được')} · LaCa sẽ liên hệ để giao lại` : tb ? `Nhân viên đang mang món ra bàn ${esc(o.table || '')}` : pk ? 'Món đang chờ bạn ở quầy, giữ 30 phút' : `Tài xế đang tới, dự kiến ${eta} phút`, 'Chúc bạn ngon miệng!', o.status === 'completed' ? 'Cảm ơn bạn đã chọn LaCa!' : 'Bấm "Đã nhận món", hoặc đơn tự hoàn tất sau 24 giờ'];
  const title = (k) => (fail && k === 'shipping' ? 'Giao không thành công' : tb && k === 'shipping' ? 'Đang mang ra bàn' : tb && k === 'done' ? 'Đã phục vụ tại bàn' : pk && k === 'shipping' ? 'Sẵn sàng để lấy' : pk && k === 'done' ? 'Đã lấy món' : STATUS[k][0]);
  const done = (i) => i < at || (i === at && ['done', 'completed'].includes(steps[i]));
  return `<ol class="tl">${steps.map((k, i) => `<li class="${done(i) ? 'tl--done' : i === at ? 'tl--now' : 'tl--todo'}"${i === at ? ' aria-current="step"' : ''}><span class="tl__dot">${done(i) ? ico('check') : ''}</span><div><div class="tl__title">${title(k)}</div><div class="subtle">${i < 2 && i <= at ? o.time || '' : sub[TRACK.indexOf(k)]}</div></div></li>`).join('')}</ol>`;
}
// DELIVERED → COMPLETED: khách xác nhận đã nhận đủ món (RPC confirm_received)
const receiveBox = (o) => o.status === 'done' && o.synced && cloud.sb ? `<div class="oedit oedit--recv"><div class="oedit__txt"><b>Đã nhận đủ món?</b><span>Bấm xác nhận để hoàn tất đơn. Món có vấn đề thì báo lỗi ở mục bên dưới trước nhé, sau khi xác nhận sẽ không báo lỗi được nữa. LaCa tự hoàn tất đơn sau 24 giờ.</span></div><button class="btn btn--go" type="button" data-recv="${esc(o.id)}"><span>Đã nhận món</span></button></div>` : '';
const orderNotes = (o) => `${o.status === 'delivery_failed' ? `<p class="oedit-gone">Giao đơn chưa thành công${o.deliveryNote ? `: ${esc(o.deliveryNote)}` : ''}. LaCa sẽ gọi cho bạn để hẹn giao lại.</p>` : ''}${o.exchangeOf ? `<p class="refund-note">Đơn này là đơn <b>làm lại món miễn phí</b> cho đơn <a href="#track-${esc(o.exchangeOf)}">#${esc(o.exchangeOf)}</a>.</p>` : ''}`;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-recv]'); if (!b) return;
  const o = S.orders.find((x) => x.id === b.dataset.recv); if (!o) return;
  b.disabled = true;
  const { error } = await cloud.sb.rpc('confirm_received', { p_order_id: o.id, p_phone: o.phone || '' });
  if (error) { b.disabled = false; toast(error.message || 'Chưa xác nhận được, thử lại sau nhé.'); return; }
  o.status = 'completed'; save(); route(); toast('Cảm ơn bạn! Đơn đã hoàn tất. Đánh giá món để LaCa làm tốt hơn nhé.');
});
function renderTrack(id) {
  const o = promote([...S.orders, ...SAMPLE_ORDERS].find((x) => x.id === id)), root = $('#order-root');
  if (!o) { root.innerHTML = `<div class="empty-state" style="padding-block:var(--space-7)"><span class="bigmark">${ico('package')}</span><h1>Không tìm thấy đơn</h1><p>Mã đơn #${esc(id)} không có trong tài khoản này.</p><a class="btn btn--dark" href="#account-orders">Xem lịch sử đơn hàng</a></div>`; return; }
  document.title = `Theo dõi đơn #${o.id} · LaCa Coffee`;
  root.innerHTML = `<nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Trang chủ</a>${SEP}<a href="#account-orders">Đơn hàng</a>${SEP}<span aria-current="page">#${o.id}</span></nav>
    <div class="rowhead" style="padding-top:var(--space-4)"><h1 class="h-page">Theo dõi đơn hàng</h1><span class="badge badge--${STATUS[o.status][1]}">${STATUS[o.status][0]}</span></div>
    ${editBox(o)}${receiveBox(o)}${orderNotes(o)}${o.status === 'cancel' && o.cancelReason ? `<p class="oedit-gone">Đơn này đã được huỷ${o.cancelReason === 'cancel' ? '' : o.cancelReason === 'delivery_failed' ? ' vì không giao được' : o.cancelReason === 'store' ? ' bởi cửa hàng' : ' để sửa lại'}${o.cancelNote ? ` · Ghi chú: “${esc(o.cancelNote)}”` : ''}.</p>` : ''}${refundNote(o)}${dlvPanel(o)}<div class="result__grid" data-phi="φ : 1"><div class="panel"><h2 class="h-block" style="margin-bottom:var(--space-4)">#${o.id} · ${o.at}</h2>${trackHTML(o)}</div>
      <div class="panel stack"><h2 class="h-block">Món trong đơn</h2><div class="sitems" style="border:0;padding:0">${o.lines.map((l) => { const p = BY[l.id]; return `<div class="sitem"><img src="${img(p.img)}" alt=""><div><b>${esc(p.name)} × ${l.qty}</b><small>${esc(optText(p, l.o).join(' • '))}</small>${reviewBtn(o, l.id)}</div><span class="num">${money(unit(p, l.o) * l.qty)}</span></div>`; }).join('')}</div>
        <div class="srow srow--total"><span>Tổng cộng</span><span class="price">${money(o.total)}</span></div>
        <div class="pdp__buy"><button class="btn btn--go" type="button" data-reorder="${o.id}" style="flex:1;justify-content:space-between"><span>Đặt lại đơn hàng</span>${ico('arrow')}</button><a class="btn" href="#account-orders">Tất cả đơn</a></div></div></div>
    ${returnPanel(o)}
    <div style="height:var(--space-7)"></div>`;
  loadReturns(o); loadDelivery(o);
}

/* ================= Tài xế + bản đồ mô phỏng (supabase/shipper.sql, js/shipmap.js) ================= */
// Đơn giao tận nơi: hiện tài xế đã nhận đơn và bản đồ mô phỏng (không GPS). Khách lẻ đọc bằng SĐT như get_order_returns.
const dlvShown = (o) => ['fast', 'std'].includes(o.ship) && o.synced && cloud.sb && o.status !== 'cancel';
const dlvPanel = (o) => dlvShown(o) ? `<section class="panel dlv" id="dlv-box" data-dlv="${esc(o.id)}" aria-labelledby="dlv-h"><h2 class="h-block" id="dlv-h">Giao hàng</h2><div data-dlv-body><p class="muted">Đang tải…</p></div></section>` : '';
let dlvTimer;
async function loadDelivery(o) {
  clearTimeout(dlvTimer);
  const box = $(`#dlv-box[data-dlv="${CSS.escape(o.id)}"]`); if (!box) return;
  let d = null;
  try { const r = await cloud.sb.rpc('get_order_delivery', { p_order_id: o.id, p_phone: o.phone || '' }); if (r.error) throw r.error; d = r.data; }
  catch (err) { console.warn('[delivery]', err.message || err); box.remove(); return; } // chưa chạy supabase/shipper.sql
  if (!d) { box.remove(); return; }
  if (!document.body.contains(box)) return;
  // trạng thái đổi ở nơi khác (tài xế bấm "Đã giao"…): cập nhật đơn trên máy rồi vẽ lại cả trang
  if (d.status !== o.status && cloud.ahead(d.status, o.status)) { o.status = d.status; o.deliveryNote = d.delivery_note || ''; save(); route(); return; }
  const name = d.shipper_name || 'Tài xế LaCa';
  box.querySelector('[data-dlv-body]').innerHTML = `${d.accepted_at ? `<div class="dlv__drv"><span class="dlv__ava" aria-hidden="true">🛵</span><div><b>${esc(name)}</b><span class="muted">${d.picked_at ? `Đã lấy món lúc ${shipmapTime(d.picked_at)}` : `Nhận đơn lúc ${shipmapTime(d.accepted_at)} · đang tới cửa hàng`}</span></div>${d.shipper_phone && !['done', 'completed'].includes(d.status) ? `<a class="btn btn--sm" href="tel:${esc(d.shipper_phone)}">Gọi tài xế</a>` : ''}</div>` : ''}
    ${shipMap({ status: d.status, ship: d.ship, accepted_at: d.accepted_at, picked_at: d.picked_at, done_at: d.done_at, shipper_name: d.shipper_name })}`;
  shipMapTick();
  // đang giao: đọc lại mỗi 15 giây để thấy tài xế nhận đơn / lấy hàng / giao xong
  if (['confirmed', 'making', 'shipping', 'delivery_failed'].includes(d.status)) dlvTimer = setTimeout(() => { if (cur === 'order' && document.body.contains(box)) loadDelivery(o); }, 15000);
}

/* ================= Khách tự đánh giá món trong đơn đã giao ================= */
// only a member's own synced order counts; Supabase checks the same rule again (RLS in supabase/qr-reviews-realtime.sql)
const canReview = (o) => ['done', 'completed'].includes(o.status) && o.synced && !!cloud.uid && me()?.cloud === cloud.uid && o.user === me().id;
const reviewBtn = (o, pid) => !canReview(o) ? '' : (S.reviewed || []).includes(`${o.id}:${pid}`) ? '<small class="subtle">✓ Đã đánh giá</small>'
  : `<button class="linkbtn linkbtn--ink" type="button" data-review="${o.id}|${pid}">★ Đánh giá món này</button>`;
function openReview(oid, pid) {
  const o = S.orders.find((x) => x.id === oid), p = BY[pid], l = o?.lines.find((x) => x.id === pid); if (!l) return;
  let d = $('#rev-dlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'rev-dlg'; d.className = 'drawer oedit-dlg'; d.setAttribute('aria-labelledby', 'rv-h'); document.body.append(d); }
  d.innerHTML = `<button class="iconbtn drawer__close" type="button" data-rv-close aria-label="Đóng">${ico('x')}</button>
    <form class="drawer__scroll oedit-dlg__body" id="rv-form" novalidate>
      <span class="sticker" style="justify-self:start">Đơn #${o.id}</span>
      <h2 id="rv-h" class="h-block">Bạn thấy ${esc(p.name)} thế nào?</h2>
      <fieldset class="ogroup"><legend>Chấm điểm</legend><div class="opts">${[5, 4, 3, 2, 1].map((n) => `<label class="opt"><input type="radio" name="rv-stars" value="${n}"${n === 5 ? ' checked' : ''}><span aria-label="${n} sao">${'★'.repeat(n)}</span></label>`).join('')}</div></fieldset>
      <div class="field"><label for="rv-body">Nhận xét <small class="subtle">(10–300 ký tự)</small></label><textarea class="input" id="rv-body" rows="3" maxlength="300" placeholder="VD: Vị đậm, ít ngọt đúng như mình chọn, giao còn lạnh…"></textarea></div>
      <p class="ferr oedit-dlg__err" role="alert"></p>
    </form>
    <div class="drawer__foot oedit-dlg__foot"><button class="btn" type="button" data-rv-close>Để sau</button><button class="btn btn--go" type="submit" form="rv-form"><span>Gửi đánh giá</span></button></div>`;
  d.onclick = (e) => { if (e.target === d || e.target.closest('[data-rv-close]')) d.close(); };
  $('#rv-form', d).onsubmit = async (e) => {
    e.preventDefault(); const t = $('#rv-body', d), body = t.value.trim(), err = $('.oedit-dlg__err', d), btn = $('[form="rv-form"]', d);
    if (body.length < 10) { err.textContent = 'Viết ít nhất 10 ký tự để người sau hiểu món này hơn nhé.'; t.setAttribute('aria-invalid', 'true'); t.focus(); return; }
    btn.disabled = true; $('span', btn).textContent = 'Đang gửi…';
    const r = await cloud.addReview({ product_id: pid, order_id: oid, stars: +$('input[name=rv-stars]:checked', d).value, body, author: me().name, opt: optText(p, l.o).join(' · ') });
    if (r && r !== 'dup') { err.textContent = r; btn.disabled = false; $('span', btn).textContent = 'Gửi đánh giá'; return; }
    S.reviewed = [...(S.reviewed || []), `${oid}:${pid}`]; save(); d.close(); route();
    toast(r ? 'Bạn đã đánh giá món này trong đơn rồi.' : 'Cảm ơn bạn! Đánh giá đã hiện ở trang món.', r ? null : ['Xem', () => go(p.slug)]);
  };
  d.showModal(); $('#rv-body', d).focus();
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-review]'); if (b) openReview(...b.dataset.review.split('|')); });

/* ================= Trả hàng / hoàn tiền (supabase/olm-level2.sql) ================= */
// Đồ uống không cần gửi trả: khách báo món lỗi trong 24 giờ sau khi nhận, cửa hàng duyệt và hoàn tiền.
const RET_REASONS = [
  ['wrong_item', 'Giao sai món', 'Món nhận được khác món đã đặt'],
  ['missing', 'Thiếu món', 'Đơn thiếu ly hoặc thiếu topping'],
  ['quality', 'Món không đạt chất lượng', 'Vị lạ, nhạt, sai size, đá tan hết…'],
  ['spilled', 'Đổ / vỡ khi giao', 'Ly bị đổ, móp hoặc rò rỉ'],
  ['late', 'Giao quá trễ', 'Món tới muộn hơn nhiều so với dự kiến'],
  ['other', 'Lý do khác', 'Ghi rõ ở phần ghi chú'],
];
const RET_STATUS = { REQUESTED: ['Chờ cửa hàng xem xét', 'new'], APPROVED: ['Đã duyệt, đang hoàn tiền', 'making'], REJECTED: ['Không được duyệt', 'cancel'], REFUNDED: ['Đã hoàn tiền', 'done'], EXCHANGED: ['Đang làm lại món', 'done'] };
const RET_WANT = { refund: 'Hoàn tiền cả đơn', remake: 'Làm lại cả đơn' };
const RETDATA = {}; // dữ liệu hoàn tiền mới nhất của từng đơn (số tiền còn hoàn được)
const REFUND_STATUS = { PENDING: ['Đang xử lý', 'making'], COMPLETED: ['Đã hoàn', 'done'], FAILED: ['Hoàn tiền lỗi, cửa hàng sẽ liên hệ', 'cancel'] };
const retLabel = (k) => (RET_REASONS.find((r) => r[0] === k) || [, k])[1];
const canAskReturn = (o) => !!cloud.sb && o.synced && !String(o.id).startsWith('LACA-99') && ['done', 'completed', 'cancel'].includes(o.status);
const returnPanel = (o) => canAskReturn(o) ? `<section class="panel stack" id="ret-box" data-ret="${esc(o.id)}" aria-labelledby="ret-h" style="margin-top:var(--space-5)"><h2 class="h-block" id="ret-h">Báo lỗi đơn: hoàn tiền hoặc làm lại</h2><p class="muted" data-ret-body>Đang tải…</p></section>` : '';

// dòng "Hoàn về …" của một khoản hoàn; chưa có nơi nhận thì mời khách khai
// đơn trả bằng cổng thử nghiệm (SePay sandbox, MoMo test): hoàn tự động về nguồn, mô phỏng API hoàn tiền (supabase/hoan-tien-sandbox.sql)
const isSandboxPay = (o) => ['sepay_sandbox', 'momo_sandbox', 'momo_card'].includes(o?.pay);
const isSimRefund = (f) => /^SANDBOX-/i.test(f?.provider_ref || '');
const SIM_DEST = 'Nguồn thanh toán gốc (mô phỏng)';
const destRow = (o, f) => isSimRefund(f) || (isSandboxPay(o) && !f.dest) ? `<span>Hoàn về: <b>${SIM_DEST}</b> <span class="badge badge--new">Mô phỏng</span></span>`
  : f.dest ? `<span>Hoàn về: <b>${esc(destText(f.dest))}</b>${f.status === 'PENDING' ? ` <button class="btn btn--sm" type="button" data-dest-open="${esc(o.id)}" data-refund="${f.id}">Đổi</button>` : ''}</span>`
  : f.status === 'PENDING' ? `<span class="dest-need">LaCa cần biết nơi nhận tiền hoàn của bạn. <button class="btn btn--sm btn--dark" type="button" data-dest-open="${esc(o.id)}" data-refund="${f.id}">Cung cấp tài khoản nhận hoàn tiền</button></span>` : '';
async function loadReturns(o) {
  const box = $(`#ret-box[data-ret="${CSS.escape(o.id)}"]`); if (!box) return;
  const body = $('[data-ret-body]', box);
  let data = null;
  try { const r = await cloud.sb.rpc('get_order_returns', { p_order_id: o.id, p_phone: o.phone || '' }); if (r.error) throw r.error; data = r.data; }
  catch (err) { console.warn('[returns] load', err); body.textContent = 'Chưa tải được thông tin hoàn tiền (cửa hàng cần chạy supabase/olm-level2.sql).'; return; }
  RETDATA[o.id] = data;
  const returns = data?.returns || [], refunds = (data?.refunds || []).filter((f) => !f.return_id); // khoản hoàn do huỷ đơn
  // mỗi đơn chỉ được xử lý 1 lần: đang chờ / đã hoàn / đã làm lại thì không gửi nữa (bị từ chối thì gửi lại được) — supabase/hoan-ca-don.sql
  const open = returns.some((r) => ['REQUESTED', 'APPROVED', 'REFUNDED', 'EXCHANGED'].includes(r.status));
  const rows = [
    ...refunds.map((f) => `<div class="stack" style="gap:4px"><div class="srow"><span>Hoàn ${money(f.amount)} do đơn bị huỷ</span><span class="badge badge--${REFUND_STATUS[f.status][1]}">${REFUND_STATUS[f.status][0]}</span></div>${destRow(o, f)}</div>`),
    ...returns.map((r) => `<div class="stack" style="gap:4px;padding:10px 0;border-top:1px dashed rgba(34,26,23,.2)">
      <div class="srow"><b>Yêu cầu #${r.id} · ${esc(retLabel(r.reason))}${r.resolution ? ` · muốn ${RET_WANT[r.resolution].toLowerCase()}` : ''}</b><span class="badge badge--${RET_STATUS[r.status][1]}">${RET_STATUS[r.status][0]}</span></div>
      <span class="subtle">Cả đơn: ${(r.items || []).map((i) => `${esc(BY[i.id]?.name || i.name || i.id)} × ${i.qty}`).join(', ')}${r.photo_count ? ` · 📷 ${r.photo_count} ảnh` : ''} · gửi lúc ${new Date(r.created_at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
      ${r.note ? `<span>Ghi chú của bạn: “${esc(r.note)}”</span>` : ''}
      ${r.approved_amount ? `<span>Số tiền hoàn: <b>${money(r.approved_amount)}</b>${(r.refunds || []).map((f) => ` · ${REFUND_STATUS[f.status][0]}`).join('')}</span>` : ''}
      ${(data?.refunds || []).filter((f) => f.return_id === r.id).map((f) => destRow(o, f)).join('') || (r.refund_dest && r.status === 'REQUESTED' ? `<span>Nhận tiền hoàn qua: <b>${esc(destText(r.refund_dest))}</b></span>` : '')}
      ${r.replacement_order_id ? `<span>Đơn làm lại miễn phí: <a href="#track-${esc(r.replacement_order_id)}"><b>#${esc(r.replacement_order_id)}</b></a> · ${esc((STATUS[r.replacement_status] || ['đang xử lý'])[0])}</span>` : ''}
      ${r.admin_note ? `<span>Phản hồi của LaCa: “${esc(r.admin_note)}”</span>` : ''}</div>`),
  ];
  const canAsk = o.status === 'done' && !open;
  const done = (data?.refunds || []).filter((f) => f.status === 'COMPLETED');
  RCPT[o.id] = { o, done };
  const rcpts = done.length ? `<div class="rcpt-list"><b>Biên lai hoàn tiền</b>${done.map((f) => `<div class="srow"><span>${rcptNo(f.id)} · ${money(f.amount)}${f.completed_at ? ` · ${rcptTime(f.completed_at)}` : ''}</span><button class="btn btn--sm" type="button" data-rcpt="${esc(o.id)}" data-rcpt-id="${f.id}">Xem biên lai</button></div>`).join('')}</div>` : '';
  body.outerHTML = `<div data-ret-body class="stack" style="gap:6px">${rows.join('') || '<p class="muted" style="margin:0">Đơn này chưa có yêu cầu hoàn tiền nào.</p>'}${rcpts}
    ${canAsk ? `<p class="subtle" style="margin:0">Đơn có vấn đề? Báo LaCa trong 24 giờ sau khi nhận, kèm ảnh món lỗi, để được <b>hoàn tiền cả đơn</b> hoặc <b>làm lại cả đơn</b>.</p><button class="btn btn--dark" type="button" data-ret-open="${esc(o.id)}" style="justify-self:start">Báo lỗi đơn</button>` : ''}</div>`;
}

/* ---------- Biên lai hoàn tiền (supabase/bien-lai-hoan-tien.sql) ---------- */
// Khách xem lại / in / lưu PDF biên lai cho mỗi khoản hoàn đã xong. Mã giao dịch do admin nhập lúc xác nhận,
// trùng với mã trên biên lai ngân hàng / MoMo nên khách tự đối chiếu được.
const RCPT = {};
const RCPT_METHOD = { sepay_qr: 'Chuyển khoản ngân hàng', sepay_sandbox: 'Chuyển khoản ngân hàng', momo_sandbox: 'Ví MoMo', momo_card: 'Thẻ ATM nội địa qua MoMo', cod: 'Tiền mặt tại cửa hàng', wallet: 'Số dư LaCa' };
const rcptNo = (id) => `HT-${String(id).padStart(6, '0')}`;
const rcptTime = (t) => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
function rcptHTML(o, f, refunded) {
  const row = (k, v, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${k}</th><td>${v}</td></tr>`;
  return `<div class="rcpt"><div class="rcpt__top"><div><b class="rcpt__brand">LaCa Coffee</b><span>Biên lai hoàn tiền</span></div><b class="rcpt__no">${rcptNo(f.id)}</b></div>
    <table class="rcpt__tbl"><tbody>${row('Đơn hàng', `#${esc(o.id)}`)}${o.name ? row('Khách hàng', esc(o.name)) : ''}${row('Số tiền hoàn', money(f.amount), 'rcpt__amt')}
    ${row('Đã hoàn / đã thanh toán', `${money(refunded)} / ${money(o.total)}`)}${row('Hoàn qua', esc(RCPT_METHOD[f.method || o.pay] || PAY[f.method || o.pay]?.[0] || f.method || ''))}
    ${row('Lý do', f.return_id ? `Yêu cầu báo lỗi đơn #${esc(f.return_id)}` : 'Huỷ đơn đã thanh toán')}
    ${isSimRefund(f) ? row('Hoàn về', `${SIM_DEST}`) : f.dest ? row('Hoàn về', esc(destText(f.dest))) : ''}
    ${f.provider_ref ? row('Mã giao dịch', `<code>${esc(f.provider_ref)}</code>`) : ''}${f.completed_at ? row('Thời gian hoàn', rcptTime(f.completed_at)) : ''}
    ${row('Trạng thái', '✓ Hoàn tiền thành công', 'rcpt__ok')}</tbody></table>
    <p class="rcpt__foot">${isSimRefund(f) ? '<b>MÔ PHỎNG:</b> đơn trả bằng cổng thanh toán thử nghiệm (sandbox), khoản hoàn được ghi nhận tự động và không phát sinh tiền thật. ' : ''}Biên lai điện tử do LaCa Coffee phát hành.${f.provider_ref && !isSimRefund(f) ? ' Đối chiếu mã giao dịch với lịch sử giao dịch trong app ngân hàng / MoMo của bạn.' : ''} Hỗ trợ: 1900 2232.</p></div>`;
}
// CSS riêng cho bản in (iframe ẩn), không phụ thuộc giao diện sáng/tối của trang
const RCPT_PRINT_CSS = `body{margin:0;padding:24px;font:14px/1.5 'Be Vietnam Pro',Arial,sans-serif;color:#221a17}.rcpt{max-width:520px;margin:0 auto;border:2px solid #221a17;border-radius:12px;overflow:hidden}
.rcpt__top{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#d7f75b;border-bottom:2px solid #221a17;-webkit-print-color-adjust:exact;print-color-adjust:exact}.rcpt__top div{display:grid}
.rcpt__brand{font-size:18px}.rcpt__no{font-size:16px}.rcpt__tbl{width:calc(100% - 32px);margin:8px 16px;border-collapse:collapse}.rcpt__tbl th,.rcpt__tbl td{padding:7px 0;border-bottom:1px dashed #cbbd9f;text-align:left;font-weight:400}
.rcpt__tbl th{color:#6a625e}.rcpt__tbl td{text-align:right}.rcpt__amt td{font-size:18px;font-weight:800;color:#15803d}.rcpt__ok td{font-weight:700;color:#15803d}.rcpt__tbl tr:last-child>*{border:0}code{font:700 14px Consolas,monospace}.rcpt__foot{margin:0;padding:10px 16px 14px;font-size:12px;color:#6a625e}`;
function printReceipt(html, title) {
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  fr.srcdoc = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${RCPT_PRINT_CSS}</style></head><body>${html}</body></html>`;
  fr.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 1000); };
  document.body.append(fr);
}
function openReceipt(orderId, refundId) {
  const r = RCPT[orderId], f = r?.done.find((x) => String(x.id) === String(refundId)); if (!f) return;
  const refunded = r.done.filter((x) => x.id <= f.id).reduce((a, x) => a + x.amount, 0); // tổng đã hoàn tính tới khoản này
  const html = rcptHTML(r.o, f, refunded), title = `Bien lai hoan tien ${rcptNo(f.id)}`;
  const d = document.createElement('dialog'); d.className = 'modal rcpt-dlg'; d.setAttribute('aria-label', `Biên lai hoàn tiền ${rcptNo(f.id)}`);
  d.innerHTML = `<div class="modal__head"><h2 class="h-block">Biên lai hoàn tiền</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div>
    <div class="modal__body">${html}</div><div class="rcpt-dlg__foot"><button class="btn" type="button" data-x>Đóng</button><button class="btn btn--dark" type="button" data-print>In / Lưu PDF</button></div>`;
  document.body.append(d);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); if (e.target.closest('[data-print]')) printReceipt(html, title); });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-rcpt]'); if (b) openReceipt(b.dataset.rcpt, b.dataset.rcptId); });

/* ---------- Nơi nhận tiền hoàn (supabase/tai-khoan-hoan-tien.sql) ----------
 * SePay không cho biết số tài khoản người chuyển, nên khách tự khai nơi nhận khi yêu cầu hoàn tiền (giống quầy
 * dịch vụ ngân hàng). Ngân hàng dùng mã BIN Napas để admin tạo mã VietQR chuyển tiền đúng tài khoản. */
const BANKS = [['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970407', 'Techcombank'], ['970422', 'MB Bank'],
  ['970416', 'ACB'], ['970432', 'VPBank'], ['970403', 'Sacombank'], ['970423', 'TPBank'], ['970441', 'VIB'], ['970443', 'SHB'], ['970437', 'HDBank'],
  ['970448', 'OCB'], ['970426', 'MSB'], ['970440', 'SeABank'], ['970431', 'Eximbank'], ['970449', 'LPBank'], ['970428', 'Nam A Bank'], ['970454', 'BVBank'],
  ['970452', 'KienlongBank'], ['970412', 'PVcomBank'], ['970409', 'Bac A Bank'], ['970425', 'ABBANK'], ['546034', 'Cake by VPBank'], ['963388', 'Timo']];
// tên chủ tài khoản giống app ngân hàng: IN HOA, không dấu
const bankName = (v) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trimStart();
const destText = (d) => !d ? '' : d.type === 'wallet' ? 'Số dư LaCa' : d.type === 'cash' ? 'Nhận tiền mặt tại cửa hàng' : d.type === 'momo' ? `Ví MoMo ${d.account}` : `${d.bank_name} ${d.account}${d.name ? ` · ${d.name}` : ''}`;
function destForm(o) {
  // Số dư LaCa (supabase/so-du-laca.sql): chỉ đơn đặt bằng tài khoản; duyệt là tiền vào số dư ngay. Đơn trả bằng số dư thì hoàn về số dư.
  const canWallet = !!me()?.cloud;
  if (o.pay === 'wallet') return `<fieldset class="oedit-dlg__opts dest" data-dest><legend class="h-block" style="font-size:15px">Nhận tiền hoàn qua</legend>
    <label class="oedit-dlg__opt"><input type="radio" name="dest-t" value="wallet" checked><span><b>Số dư LaCa</b><small>Đơn trả bằng số dư nên tiền hoàn về lại số dư ngay khi LaCa duyệt</small></span></label></fieldset>`;
  const def = canWallet ? 'wallet' : o.pay === 'cod' ? 'cash' : String(o.pay).startsWith('momo') ? 'momo' : 'bank';
  const opt = (v, t, d) => `<label class="oedit-dlg__opt"><input type="radio" name="dest-t" value="${v}"${v === def ? ' checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
  return `<fieldset class="oedit-dlg__opts dest" data-dest><legend class="h-block" style="font-size:15px">Nhận tiền hoàn qua</legend>
    ${canWallet ? opt('wallet', 'Số dư LaCa · nhận ngay', 'Tiền vào tài khoản LaCa ngay khi duyệt, dùng trả đơn sau (không rút ra tiền mặt)') : ''}
    ${opt('bank', 'Tài khoản ngân hàng', 'LaCa chuyển khoản tới tài khoản bạn khai bên dưới')}
    ${opt('momo', 'Ví MoMo', 'LaCa chuyển tới số điện thoại MoMo của bạn')}
    ${o.pay === 'cod' ? opt('cash', 'Tiền mặt tại cửa hàng', 'Mang mã đơn tới quầy LaCa để nhận lại tiền') : ''}
    <div class="dest__f" data-dest-f="bank"${def === 'bank' ? '' : ' hidden'}>
      <label class="field"><span>Ngân hàng</span><select class="input" id="dest-bank"><option value="">Chọn ngân hàng…</option>${BANKS.map(([b, n]) => `<option value="${b}">${n}</option>`).join('')}</select></label>
      <label class="field"><span>Số tài khoản</span><input class="input" id="dest-acc" inputmode="numeric" autocomplete="off" maxlength="19" placeholder="VD: 652262031"></label>
      <label class="field"><span>Tên chủ tài khoản <small class="subtle">(IN HOA, không dấu)</small></span><input class="input" id="dest-name" autocomplete="off" maxlength="50" placeholder="VD: NGUYEN VAN AN"></label>
    </div>
    <div class="dest__f" data-dest-f="momo"${def === 'momo' ? '' : ' hidden'}>
      <label class="field"><span>Số điện thoại MoMo</span><input class="input" id="dest-momo" inputmode="tel" value="${esc(o.phone || '')}" maxlength="12"></label>
    </div>
    <p class="subtle" style="margin:0;font-size:13px">Thông tin chỉ dùng để hoàn tiền và chỉ cửa hàng xem được. Kiểm tra kỹ: chuyển nhầm tài khoản rất khó lấy lại.</p></fieldset>`;
}
function destWire(root) {
  root.addEventListener('change', (e) => {
    if (e.target.name === 'dest-t') $$('[data-dest-f]', root).forEach((f) => { f.hidden = f.dataset.destF !== e.target.value; });
  });
  root.addEventListener('input', (e) => {
    if (e.target.id === 'dest-name') { const c = e.target.selectionStart, v = bankName(e.target.value); if (v !== e.target.value) { e.target.value = v; e.target.setSelectionRange(c, c); } }
    if (e.target.id === 'dest-acc') e.target.value = e.target.value.replace(/\D/g, '');
  });
}
// đọc + kiểm tra phía khách (máy chủ kiểm lại ở refund_dest_clean); trả { dest } hoặc { err, el }
function destRead(root) {
  const t = $('input[name=dest-t]:checked', root)?.value;
  if (!t) return { err: 'Chọn nơi nhận tiền hoàn.' };
  if (t === 'cash') return { dest: { type: 'cash' } };
  if (t === 'wallet') return { dest: { type: 'wallet' } };
  if (t === 'momo') {
    const a = $('#dest-momo', root).value.replace(/[\s.-]/g, '');
    return /^(0|\+84)(3|5|7|8|9)\d{8}$/.test(a) ? { dest: { type: 'momo', account: a } } : { err: 'Số điện thoại MoMo chưa đúng.', el: $('#dest-momo', root) };
  }
  const sel = $('#dest-bank', root), acc = $('#dest-acc', root).value, name = bankName($('#dest-name', root).value).trim();
  if (!sel.value) return { err: 'Chọn ngân hàng nhận tiền hoàn.', el: sel };
  if (!/^\d{6,19}$/.test(acc)) return { err: 'Số tài khoản chỉ gồm 6–19 chữ số.', el: $('#dest-acc', root) };
  if (name.length < 3) return { err: 'Nhập tên chủ tài khoản giống trên app ngân hàng.', el: $('#dest-name', root) };
  return { dest: { type: 'bank', bank: sel.value, bank_name: sel.selectedOptions[0].textContent, account: acc, name } };
}
// khoản hoàn tự tạo khi đơn đã trả tiền bị huỷ: khách khai nơi nhận sau
function openDest(orderId, refundId) {
  const o = S.orders.find((x) => x.id === orderId); if (!o) return;
  const d = document.createElement('dialog'); d.className = 'drawer oedit-dlg'; d.setAttribute('aria-labelledby', 'dest-h');
  d.innerHTML = `<button class="iconbtn drawer__close" type="button" data-x aria-label="Đóng">${ico('x')}</button>
    <div class="drawer__scroll oedit-dlg__body"><span class="sticker" style="justify-self:start">Đơn #${esc(o.id)}</span><h2 id="dest-h" class="h-block">Bạn muốn nhận lại tiền ở đâu?</h2>
      ${destForm(o)}<p class="ferr oedit-dlg__err" role="alert"></p></div>
    <div class="drawer__foot oedit-dlg__foot"><button class="btn" type="button" data-x>Để sau</button><button class="btn btn--go" type="button" data-save><span>Lưu nơi nhận</span></button></div>`;
  document.body.append(d); destWire(d);
  d.addEventListener('click', async (e) => {
    if (e.target === d || e.target.closest('[data-x]')) return d.close();
    const b = e.target.closest('[data-save]'); if (!b) return;
    const r = destRead(d), err = $('.oedit-dlg__err', d);
    if (r.err) { err.textContent = r.err; r.el?.focus(); return; }
    b.disabled = true;
    const { error } = await cloud.sb.rpc('set_refund_dest', { p_order_id: o.id, p_phone: o.phone || '', p_refund_id: +refundId, p_dest: r.dest });
    b.disabled = false;
    if (error) { err.textContent = error.message; return; }
    d.close(); toast('Đã lưu nơi nhận tiền hoàn. LaCa sẽ chuyển sớm nhé!'); loadReturns(o);
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-dest-open]'); if (b) openDest(b.dataset.destOpen, b.dataset.refund); });

/* ---------- Báo lỗi đơn: xử lý CẢ ĐƠN + bắt buộc ảnh (supabase/hoan-ca-don.sql) ----------
 * Không cho chọn từng món: hoàn theo giá 1 món bỏ qua giảm giá của đơn và dễ bị hoàn trùng. Khách chọn hoàn tiền
 * CẢ ĐƠN (số tiền do máy chủ tính = số đã trả còn chưa hoàn) hoặc làm lại CẢ ĐƠN, kèm 1–3 ảnh món lỗi. */
const RET_MAX_PHOTOS = 3;
let retPhotos = []; // [{ file, url }]
// thu nhỏ ảnh trước khi tải lên (cạnh dài ≤ 1280px, JPEG) để nhanh và nhẹ kho lưu trữ
async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b), 'image/jpeg', 0.82));
  } catch { return ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 5242880 ? file : null; }
}
function retPhotoGrid(dlg) {
  $('[data-ret-photos]', dlg).innerHTML = retPhotos.map((p, i) => `<figure class="ret-ph"><img src="${p.url}" alt="Ảnh món lỗi ${i + 1}"><button class="iconbtn" type="button" data-ret-rm="${i}" aria-label="Bỏ ảnh ${i + 1}">${ico('x')}</button></figure>`).join('')
    + (retPhotos.length < RET_MAX_PHOTOS ? `<label class="ret-ph ret-ph--add"><input type="file" accept="image/*" multiple data-ret-file class="sr"><span aria-hidden="true">📷</span><b>Thêm ảnh</b><small>${retPhotos.length}/${RET_MAX_PHOTOS}</small></label>` : '');
}
function openReturn(id) {
  const o = S.orders.find((x) => x.id === id); if (!o) return;
  const refundable = RETDATA[o.id]?.refundable ?? o.total, paid = o.paymentStatus === 'PAID' || o.paymentStatus === 'PARTIALLY_REFUNDED' || o.pay === 'cod';
  let dlg = $('#ret-dlg');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'ret-dlg'; dlg.className = 'drawer oedit-dlg'; dlg.setAttribute('aria-labelledby', 'ret-dlg-h'); document.body.append(dlg);
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg || e.target.closest('[data-ret-close]')) dlg.close();
      if (e.target.closest('[data-ret-send]')) sendReturn(dlg);
      const rm = e.target.closest('[data-ret-rm]'); if (rm) { URL.revokeObjectURL(retPhotos[+rm.dataset.retRm].url); retPhotos.splice(+rm.dataset.retRm, 1); retPhotoGrid(dlg); }
    });
    dlg.addEventListener('change', (e) => {
      $('.oedit-dlg__err', dlg).textContent = '';
      if (e.target.matches('[data-ret-file]')) {
        const files = [...e.target.files].filter((f) => f.type.startsWith('image/'));
        const room = RET_MAX_PHOTOS - retPhotos.length;
        files.slice(0, room).forEach((file) => retPhotos.push({ file, url: URL.createObjectURL(file) }));
        if (files.length > room) toast(`Tối đa ${RET_MAX_PHOTOS} ảnh, LaCa giữ ${room} ảnh đầu`);
        retPhotoGrid(dlg);
      }
    });
    dlg.addEventListener('close', () => { retPhotos.forEach((p) => URL.revokeObjectURL(p.url)); retPhotos = []; });
  }
  retPhotos = [];
  dlg.dataset.order = o.id;
  dlg.innerHTML = `<button class="iconbtn drawer__close" type="button" data-ret-close aria-label="Đóng">${ico('x')}</button>
    <div class="drawer__scroll oedit-dlg__body">
      <span class="sticker" style="justify-self:start">Đơn #${esc(o.id)}</span>
      <h2 id="ret-dlg-h" class="h-block">Đơn hàng có vấn đề?</h2>
      <p class="muted" style="font-size:14px">LaCa xử lý <b>cả đơn</b>: hoàn lại toàn bộ số tiền bạn đã trả, hoặc pha và giao lại toàn bộ đơn miễn phí. Cần ít nhất 1 ảnh món bị lỗi để cửa hàng xác minh.</p>
      <div class="ret-sum"><b>Các món trong đơn</b>${o.lines.map((l) => `<span>${esc(BY[l.id]?.name || l.name || l.id)} × ${l.qty}${BY[l.id] ? ` · <small>${esc(optText(BY[l.id], l.o).join(' • '))}</small>` : ''}</span>`).join('')}</div>
      <fieldset class="oedit-dlg__opts"><legend class="h-block" style="font-size:15px">Lý do</legend>${RET_REASONS.map(([v, t, d]) => `<label class="oedit-dlg__opt"><input type="radio" name="ret-r" value="${v}"><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</fieldset>
      <fieldset class="oedit-dlg__opts"><legend class="h-block" style="font-size:15px">Bạn muốn LaCa xử lý thế nào?</legend>
        <label class="oedit-dlg__opt"><input type="radio" name="ret-want" value="remake" checked><span><b>Làm lại cả đơn</b><small>LaCa pha lại toàn bộ đơn và giao tới bạn, miễn phí</small></span></label>
        <label class="oedit-dlg__opt"><input type="radio" name="ret-want" value="refund"${paid && refundable > 0 ? '' : ' disabled'}><span><b>Hoàn tiền cả đơn · ${money(refundable)}</b><small>${paid && refundable > 0 ? 'Hoàn toàn bộ số tiền bạn đã trả (gồm phí giao hàng), về phương thức bạn đã thanh toán; đơn tiền mặt hoàn tại cửa hàng' : 'Đơn chưa thanh toán hoặc đã được hoàn đủ'}</small></span></label></fieldset>
      <div data-dest-wrap hidden>${isSandboxPay(o) ? '<p class="dest-sim">Đơn trả bằng cổng <b>thử nghiệm</b>: khi LaCa duyệt, tiền tự hoàn về <b>nguồn thanh toán gốc</b> (mô phỏng API hoàn tiền của cổng, không phát sinh tiền thật). Bạn không cần khai tài khoản.</p>' : destForm(o)}</div>
      <div class="field"><span style="font-size:13px;font-weight:600">Ảnh món bị lỗi <small class="subtle">(bắt buộc, 1–${RET_MAX_PHOTOS} ảnh)</small></span><div class="ret-phs" data-ret-photos></div></div>
      <label class="field"><span style="font-size:13px;font-weight:600">Mô tả thêm <small class="subtle">(giúp LaCa xử lý nhanh hơn)</small></span><textarea id="ret-note" rows="3" maxlength="500" placeholder="VD: ly Cà Phê Muối bị đổ gần nửa khi nhận"></textarea></label>
      <p class="ferr oedit-dlg__err" role="alert"></p>
    </div>
    <div class="drawer__foot oedit-dlg__foot"><button class="btn" type="button" data-ret-close>Để sau</button><button class="btn btn--go" type="button" data-ret-send><span>Gửi yêu cầu</span></button></div>`;
  retPhotoGrid(dlg);
  if (!dlg.dataset.wired) { destWire(dlg); dlg.addEventListener('change', (e) => { if (e.target.name === 'ret-want') $('[data-dest-wrap]', dlg).hidden = e.target.value !== 'refund'; }); dlg.dataset.wired = '1'; }
  dlg.showModal(); $('input[name=ret-r]', dlg).focus();
}

async function sendReturn(dlg) {
  const o = S.orders.find((x) => x.id === dlg.dataset.order), err = $('.oedit-dlg__err', dlg), btn = $('[data-ret-send]', dlg);
  const reason = $('input[name=ret-r]:checked', dlg)?.value, note = $('#ret-note', dlg).value.trim(), want = $('input[name=ret-want]:checked', dlg)?.value || 'remake';
  if (!reason) { err.textContent = 'Chọn lý do để LaCa xử lý đúng.'; return; }
  if (reason === 'other' && note.length < 5) { err.textContent = 'Ghi rõ vấn đề ở phần mô tả nhé.'; $('#ret-note', dlg).focus(); return; }
  let dest = null;
  if (want === 'refund' && !isSandboxPay(o)) { const r = destRead(dlg); if (r.err) { err.textContent = r.err; r.el?.focus(); return; } dest = r.dest; }
  if (!retPhotos.length) { err.textContent = 'Thêm ít nhất 1 ảnh món bị lỗi.'; $('[data-ret-file]', dlg)?.closest('label')?.focus(); return; }
  btn.disabled = true; $('span', btn).textContent = 'Đang tải ảnh…';
  const paths = [];
  try {
    for (const p of retPhotos) {
      const blob = await shrinkPhoto(p.file);
      if (!blob) throw new Error('Ảnh không đọc được, hãy chọn ảnh JPG / PNG dưới 5 MB.');
      const path = `returns/${o.id}/${crypto.randomUUID()}.${blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
      const { error } = await cloud.sb.storage.from('return-photos').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
      if (error) throw new Error(/bucket/i.test(error.message) ? 'Cửa hàng chưa bật kho ảnh (supabase/hoan-ca-don.sql).' : 'Chưa tải được ảnh: ' + error.message);
      paths.push(path);
    }
    $('span', btn).textContent = 'Đang gửi…';
    const { error } = await cloud.sb.rpc('request_return', { p_order_id: o.id, p_phone: o.phone || '', p_reason: reason, p_note: note, p_photos: paths, p_resolution: want, p_dest: dest });
    if (error) throw error;
  } catch (e) { err.textContent = e.message || 'Chưa gửi được, thử lại sau nhé.'; btn.disabled = false; $('span', btn).textContent = 'Gửi yêu cầu'; return; }
  dlg.close(); toast(`Đã gửi yêu cầu cho đơn #${o.id}. ${want === 'refund' && isSandboxPay(o) ? 'Khi LaCa duyệt, tiền tự hoàn về nguồn thanh toán (mô phỏng).' : 'LaCa sẽ phản hồi sớm.'}`); loadReturns(o);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ret-open]'); if (b) openReturn(b.dataset.retOpen); });
