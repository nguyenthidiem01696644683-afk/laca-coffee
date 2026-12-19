/* Thanh toán LaCa: SePay Sandbox và MoMo Sandbox, cả hai qua Edge Function (máy chủ tính giá, ký, nhận IPN) */
'use strict';

let paymentBusy = false;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// các phương thức đặt qua máy chủ (create-sepay-payment tự tính giá); COD cũng vậy, chỉ là thu tiền sau
const ONLINE_PAY = ['sepay_qr', 'sepay_sandbox', 'momo_sandbox', 'momo_card', 'cod', 'wallet'];
const PAY_NAME = { sepay_qr: 'Ngân hàng', sepay_sandbox: 'SePay', momo_sandbox: 'MoMo', momo_card: 'MoMo', cod: 'COD', wallet: 'Số dư LaCa' };

function paymentErrorMessage(error, data) {
  return data?.error || error?.message || 'Không thể khởi tạo thanh toán. Vui lòng thử lại.';
}

// đơn đang chờ cổng thanh toán trả kết quả (S.pendingSePay: tên cũ, vẫn đọc để không mất đơn của bản trước)
const pendingPay = () => S.pendingPay || S.pendingSePay || null;
function setPendingPay(v) { S.pendingPay = v; S.pendingSePay = null; save(); }

// Gọi function tạo thanh toán (giữ tên cũ create-sepay-payment, nhận cả SePay lẫn MoMo theo body.pay).
// Phiên đăng nhập Supabase cũ / đã bị thu hồi (đăng xuất ở tab hay máy khác) làm function trả SESSION_EXPIRED:
// thử làm mới phiên một lần; vẫn hỏng thì tài khoản chỉ có trên máy đặt tiếp như khách, tài khoản Supabase được mời đăng nhập lại.
async function invokeCreatePayment(body) {
  const call = async () => {
    const { data, error } = await cloud.sb.functions.invoke('create-sepay-payment', { body });
    let detail = data;
    try { if (!detail && error?.context?.json) detail = await error.context.clone().json(); } catch { /* ignore */ }
    return { data, error, detail };
  };
  try { await cloud.sb.auth.getSession(); } catch { /* làm mới token nếu sắp hết hạn */ }
  let r = await call();
  if (r.detail?.code === 'SESSION_EXPIRED') {
    const { error: refreshErr } = await cloud.sb.auth.refreshSession().catch((e) => ({ error: e }));
    if (!refreshErr) r = await call();
    if (r.detail?.code === 'SESSION_EXPIRED') {
      await cloud.sb.auth.signOut({ scope: 'local' }).catch(() => {}); // bỏ phiên hỏng trên trình duyệt này
      const u = me();
      if (u?.cloud) { // tài khoản Supabase: cần đăng nhập lại để đơn và điểm được ghi đúng tài khoản
        cloud.uid = null; cloud.pulled = null;
        openAuth('login', { reason: 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục thanh toán, giỏ hàng vẫn được giữ.', id: u.email });
        throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi bấm Đặt hàng.');
      }
      r = await call(); // tài khoản chỉ có trên máy này: đặt như khách
    }
  }
  const { data, error, detail } = r;
  const ok = data?.success && (data.provider === 'cod' || data.provider === 'laca_wallet' ? data.order_id : data.provider === 'sepay_qr' ? data.qr_url && data.payment_code : data.provider === 'momo_sandbox' ? (data.relay ? data.momo_request : data.pay_url) : data.checkout_url && data.checkout_fields);
  if (error || !ok) throw new Error(paymentErrorMessage(error, detail));
  return data;
}

async function beginCheckoutPayment() {
  if (paymentBusy) return;
  if (!ONLINE_PAY.includes(S.pay)) throw new Error('Phương thức thanh toán không được hỗ trợ.');
  if (!cloud?.sb) throw new Error('Chưa kết nối được Supabase. Vui lòng tải lại trang.');
  const phone = String(S.info.phone || '').replace(/[\s.-]/g, '');
  const customer = {
    name: S.info.name,
    phone,
    email: S.info.email || '',
    address: addrText(),
  };
  const body = {
    customer,
    items: S.cart.map((line) => ({
      id: line.id,
      qty: line.qty,
      o: {
        size: line.o?.size || 'S',
        sugar: line.o?.sugar || '',
        ice: line.o?.ice || '',
        tops: Array.isArray(line.o?.tops) ? line.o.tops : [],
      },
    })),
    ship: S.ship,
    pay: S.pay,
    voucher: S.voucher || '',
    ...(S.ship === 'table' && tableNow() ? { table_no: tableNow().no } : {}),
  };

  paymentBusy = true;
  try {
    const data = await invokeCreatePayment(body);
    setPendingPay({
      order_id: data.order_id,
      provider: data.provider || S.pay,
      phone,
      customer,
      cart: S.cart.map((line) => ({ ...line, o: { ...line.o, tops: [...(line.o?.tops || [])] } })),
      info: { ...S.info, card: '', exp: '', cvc: '' },
      ship: S.ship,
      pay: S.pay,
      addr: S.addr,
      branch: S.branch,
      voucher: S.voucher,
      table_no: body.table_no || null,
      created_at: new Date().toISOString(),
      expires_at: data.expires_at,
      ...(data.provider === 'sepay_qr' ? { qr: { url: data.qr_url, code: data.payment_code, amount: data.amount, bank: data.bank } } : {}),
    });

    if (data.provider === 'laca_wallet') { WALLET = null; recordPaidOrder(data, pendingPay(), 'PAID'); return; } // Số dư LaCa: máy chủ đã trừ số dư, đơn PAID ngay
    if (data.provider === 'cod') { recordPaidOrder(data, pendingPay(), 'UNPAID'); return; } // COD: không qua cổng thanh toán, thu tiền khi giao
    if (data.provider === 'sepay_qr') { openVietQR(pendingPay()); return; } // hiện mã QR ngay trên trang, chờ webhook biến động số dư
    if (data.provider === 'momo_sandbox' && data.mock) { openMomoMock(data, phone); return; } // MOMO_MODE = mock trên máy chủ
    if (data.provider === 'momo_sandbox' && data.relay) { location.href = await relayMomo(data); return; } // MOMO_MODE = relay
    if (data.provider === 'momo_sandbox') { location.href = data.pay_url; return; } // trang MoMo: QR cho app MoMo UAT hoặc thẻ ATM test

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = data.checkout_url;
    form.acceptCharset = 'UTF-8';
    form.style.display = 'none';
    Object.entries(data.checkout_fields).forEach(([name, value]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = String(value);
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  } finally {
    paymentBusy = false;
  }
}

// MoMo mô phỏng: máy chủ test của MoMo chặn IP Supabase (403), nên máy chủ LaCa giả lập phần MoMo.
// Đơn, IPN, đối soát số tiền, trạng thái PAID vẫn đi qua đúng các bước ở backend; chỉ không có tiền / giao dịch MoMo thật.
function openMomoMock(data, phone) {
  let d = $('#momo-mock');
  if (!d) { d = document.createElement('dialog'); d.id = 'momo-mock'; d.className = 'cdlg'; document.body.append(d); }
  d.innerHTML = `<div class="payqr__head"><span class="paylogo paylogo--momo">MoMo</span><div><h2 class="cdlg__t">Thanh toán MoMo (mô phỏng)</h2><p class="cdlg__b">Đơn #${esc(data.order_id)} · ${money(data.amount)}</p></div></div>
    <p>Máy chủ thử nghiệm của MoMo đang từ chối kết nối từ máy chủ LaCa, nên bước MoMo được mô phỏng. Đơn hàng, IPN và đối soát vẫn chạy thật ở máy chủ; không có tiền được chuyển.</p>
    <p class="ferr" data-momo-err role="alert"></p>
    <div class="cdlg__acts"><button class="btn" type="button" data-momo-result="cancel">Huỷ giao dịch</button><button class="btn btn--go" type="button" data-momo-result="success"><span>Thanh toán thành công</span></button></div>`;
  d.onclick = async (e) => {
    const b = e.target.closest('[data-momo-result]'); if (!b) return;
    $$('[data-momo-result]', d).forEach((x) => { x.disabled = true; });
    const { error } = await cloud.sb.functions.invoke('momo-ipn', { body: { mock: true, order_id: data.order_id, phone, result: b.dataset.momoResult } });
    if (error) { $('[data-momo-err]', d).textContent = 'Chưa ghi nhận được kết quả, thử lại nhé.'; $$('[data-momo-result]', d).forEach((x) => { x.disabled = false; }); return; }
    d.close(); location.href = data.pay_url; // về checkout.html?payment=momo&order_id=… → kiểm tra trạng thái như MoMo thật
  };
  d.oncancel = (e) => e.preventDefault(); // chọn một trong hai nút để đơn không treo
  d.showModal();
}

/* ================= VietQR + webhook biến động số dư (SePay) =================
 * Mã QR chuẩn VietQR (EMVCo/Napas) có sẵn số tiền và nội dung DHxxxxxxxx, quét bằng app ngân hàng nào cũng được.
 * Tiền vào tài khoản → SePay gửi webhook → máy chủ đổi đơn sang PAID; trang này hỏi trạng thái mỗi 2 giây (short polling). */
let qrPoll = 0, qrTick = 0;
function stopVietQR() { clearTimeout(qrPoll); clearInterval(qrTick); qrPoll = qrTick = 0; }
function openVietQR(pending) {
  const q = pending.qr; stopVietQR();
  let d = $('#vietqr-dlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'vietqr-dlg'; d.className = 'cdlg payqr'; d.setAttribute('aria-labelledby', 'vqr-h'); document.body.append(d); }
  const end = new Date(pending.expires_at).getTime();
  d.innerHTML = `<div class="payqr__head"><span class="paylogo paylogo--qr">VietQR</span><div><h2 class="cdlg__t" id="vqr-h">Quét mã để thanh toán</h2><p class="cdlg__b">Đơn #${esc(pending.order_id)}</p></div></div>
    <div class="payqr__code" data-vqr-code><img src="${esc(q.url)}" alt="Mã VietQR thanh toán ${money(q.amount)}, nội dung ${esc(q.code)}" width="220" height="220" style="display:block;width:100%;height:auto"></div>
    <p class="payqr__timer" data-vqr-timer role="status">Mã còn hiệu lực <b>--:--</b></p>
    <dl class="payqr__info">
      <div><dt>Số tiền</dt><dd class="payqr__amt">${money(q.amount)}</dd></div>
      <div><dt>Nội dung chuyển khoản</dt><dd><b>${esc(q.code)}</b> <button class="btn btn--sm" type="button" data-vqr-copy="${esc(q.code)}">Sao chép</button></dd></div>
      <div><dt>Ngân hàng</dt><dd>${esc(q.bank?.code || '')}</dd></div>
      <div><dt>Số tài khoản</dt><dd>${esc(q.bank?.account || '')} <button class="btn btn--sm" type="button" data-vqr-copy="${esc(q.bank?.account || '')}">Sao chép</button></dd></div>
      ${q.bank?.name ? `<div><dt>Chủ tài khoản</dt><dd>${esc(q.bank.name)}</dd></div>` : ''}
    </dl>
    <ol class="payqr__steps"><li>Mở app ngân hàng bất kỳ, chọn <b>Quét mã QR</b>.</li><li>Kiểm tra số tiền và nội dung <b>${esc(q.code)}</b> rồi xác nhận chuyển.</li><li>Giữ trang này mở, đơn tự xác nhận khi tiền vào.</li></ol>
    <div class="payqr__cta"><button class="btn" type="button" data-vqr-close>Để sau</button></div>`;
  const timer = $('[data-vqr-timer]', d);
  const tick = () => {
    const left = Math.max(0, end - Date.now()), s = Math.ceil(left / 1000);
    $('b', timer).textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (!left) { stopVietQR(); $('[data-vqr-code]', d).classList.add('is-expired'); timer.textContent = 'Mã đã hết hạn. Giỏ hàng của bạn vẫn được giữ, hãy đặt lại đơn.'; setPendingPay(null); }
  };
  tick(); qrTick = setInterval(tick, 1000);
  const poll = async () => {
    try {
      const st = await queryPaymentStatus(pending);
      if (st.payment_status === 'PAID') { stopVietQR(); d.close(); recordPaidOrder(st, pending); return; }
      if (['FAILED', 'EXPIRED'].includes(st.payment_status)) { stopVietQR(); $('[data-vqr-code]', d).classList.add('is-expired'); timer.textContent = 'Đơn đã hết hạn thanh toán. Giỏ hàng vẫn được giữ.'; setPendingPay(null); return; }
    } catch (err) { console.warn('[VietQR] status', err); }
    if (qrTick) qrPoll = setTimeout(poll, 2000);
  };
  qrPoll = setTimeout(poll, 2000);
  d.onclick = (e) => {
    const c = e.target.closest('[data-vqr-copy]');
    if (c) { navigator.clipboard?.writeText(c.dataset.vqrCopy).then(() => toast(`Đã sao chép ${c.dataset.vqrCopy}`)).catch(() => {}); return; }
    if (e.target.closest('[data-vqr-close]')) {
      const live = !!qrTick; stopVietQR(); d.close();
      if (cur === 'checkout' && typeof renderCheckout === 'function') renderCheckout(); // bật lại nút Đặt hàng
      if (live) toast(`Đơn #${pending.order_id} được giữ tới ${new Date(end).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}. Đã chuyển khoản thì hệ thống vẫn tự xác nhận; tải lại trang để xem lại mã.`);
    }
  };
  d.oncancel = (e) => { e.preventDefault(); $('[data-vqr-close]', d).click(); };
  d.showModal();
}

// MoMo qua bộ chuyển tiếp trên máy (tools/momo-relay.js): máy chủ test của MoMo chặn IP Supabase (403) nhưng nhận mạng VN.
// Supabase đã tạo đơn và KÝ request; trình duyệt chỉ chuyển request đó qua relay ở localhost rồi nhận payUrl của MoMo.
const MOMO_RELAY_URL = 'http://localhost:8787/momo/create';
async function relayMomo(data) {
  let res;
  try {
    res = await fetch(MOMO_RELAY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data.momo_request) });
  } catch {
    cancelPendingOnServer(pendingPay(), 'relay');
    setPendingPay(null);
    throw new Error('Chưa kết nối được bộ chuyển tiếp MoMo trên máy này. Mở terminal ở thư mục dự án, chạy "node tools/momo-relay.js" (nếu Chrome hỏi quyền truy cập mạng cục bộ thì chọn Cho phép), rồi bấm Đặt hàng lại.');
  }
  const momo = await res.json().catch(() => null);
  if (!momo || Number(momo.resultCode) !== 0 || !momo.payUrl) {
    cancelPendingOnServer(pendingPay(), 'relay'); // đơn đã tạo ở máy chủ: huỷ ngay để trả hàng, không chiếm suất "2 đơn chờ"
    setPendingPay(null);
    throw new Error(`MoMo chưa tạo được giao dịch${momo?.message ? `: ${momo.message}` : ''}. Vui lòng thử lại.`);
  }
  return momo.payUrl; // trang thanh toán MoMo test: quét QR bằng app MoMo Test
}

// Khách huỷ / cổng báo lỗi: huỷ ngay đơn đang chờ ở máy chủ (supabase/huy-don-cho-thanh-toan.sql).
// Trả về trạng thái máy chủ; đơn đã PAID thì máy chủ không đổi gì và báo PAID.
async function cancelPendingOnServer(pending, why) {
  if (!pending?.order_id || !cloud?.sb) return null;
  try {
    const { data, error } = await cloud.sb.rpc('customer_cancel_pending', { p_order_id: pending.order_id, p_phone: pending.phone || '', p_why: why });
    if (error) throw error;
    return data;
  } catch (e) { console.warn('[payment] cancel pending', e); return null; }
}

async function queryPaymentStatus(pending) {
  if (!cloud?.sb) throw new Error('Chưa kết nối Supabase.');
  const { data, error } = await cloud.sb.functions.invoke('get-sepay-payment-status', {
    body: { order_id: pending.order_id, phone: pending.phone },
  });
  if (error || !data) throw new Error(paymentErrorMessage(error, data));
  return data;
}

// Điểm LACA và tem: tài khoản Supabase được máy chủ cộng (supabase/olm-level2.sql), trình duyệt chỉ đọc lại.
// Tài khoản chỉ có trên máy (chưa đăng ký Supabase) vẫn cộng tại chỗ như trước.
function addLocalLoyalty(u, order, lines) {
  if (!u) return;
  if (u.serverLoyalty) { cloud.refreshLoyalty(); return; }
  order.undoAcc = { points: u.points || 0, stamps: u.stamps };
  u.points = (u.points || 0) + Math.floor(order.total / 10000);
  u.stamps = (u.stamps ?? (u.demo ? 7 : 0)) + lines.reduce((sum, line) => sum + (BY[line.id]?.drink ? line.qty * (isNew(line.id) ? 2 : 1) : 0), 0);
}

function recordPaidOrder(data, pending, paymentStatus = 'PAID') {
  const pay = pending.pay || pending.provider || 'sepay_sandbox';
  const existingOrder = S.orders.find((o) => o.id === data.order_id);
  if (existingOrder) {
    existingOrder.paymentStatus = 'PAID';
    existingOrder.status = data.status || existingOrder.status || 'confirmed';
    S.last = existingOrder;
    S.cart = [];
    S.voucher = '';
    setPendingPay(null);
    syncCartBadge();
    go('order');
    return;
  }
  const created = data.created_at ? new Date(data.created_at) : new Date();
  const lines = Array.isArray(data.items) ? data.items : pending.cart;
  const order = {
    id: data.order_id,
    at: created.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
    time: created.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    ts: created.getTime(),
    lines,
    sub: Number(data.sub || 0),
    fee: Number(data.fee || 0),
    disc: Number(data.disc || 0),
    total: Number(data.total || 0),
    voucher: data.voucher || '',
    pay,
    ship: data.ship || pending.ship,
    table: data.table_no || undefined,
    name: pending.customer.name,
    phone: pending.phone,
    email: pending.customer.email || '',
    addr: data.address || pending.customer.address,
    status: data.status || 'confirmed',
    paymentStatus,
    tsCreated: created.getTime(),
    user: me()?.id || null,
    synced: true,
    snap: {
      cart: pending.cart,
      info: pending.info,
      ship: pending.ship,
      pay,
      addr: pending.addr,
      branch: pending.branch,
      voucher: pending.voucher,
    },
  };
  const u = me();
  if (u) {
    addLocalLoyalty(u, order, lines);
    if (pending.addr === 'new' && pending.info.address && !u.addrs.some((a) => a[3] === pending.info.address)) {
      const aid = 'a' + Date.now().toString(36);
      u.addrs.push([aid, u.addrs.length ? 'Địa chỉ ' + (u.addrs.length + 1) : 'Nhà riêng', `${pending.customer.name} · ${pending.phone}`, pending.info.address]);
    }
  }
  S.last = order;
  S.orders.unshift(order);
  S.cart = [];
  S.voucher = '';
  setPendingPay(null);
  syncCartBadge();
  if (u) cloud.pushUser();
  toast(paymentStatus === 'UNPAID' ? `Đặt hàng thành công! Bạn trả ${money(order.total)} tiền mặt khi nhận nước.` : `${PAY_NAME[pay] || 'Cổng thanh toán'} xác nhận thanh toán ${money(order.total)} thành công.`);
  go('order');
}

async function handlePaymentReturn() {
  const params = new URLSearchParams(location.search);
  const payment = params.get('payment');
  const orderId = params.get('order_id');
  if (!payment || !orderId) return;
  // SePay: cancel_url / error_url; MoMo: redirectUrl kèm resultCode (0 = thành công, khác 0 = huỷ / lỗi)
  const momoCode = params.get('resultCode');
  const gaveUp = payment === 'cancel' || payment === 'error' || (payment === 'momo' && momoCode !== null && momoCode !== '0');
  const pending = pendingPay();
  history.replaceState(null, '', location.pathname + location.hash); // bỏ ?payment=…&orderId=…&signature=… khỏi thanh địa chỉ
  if (!pending || pending.order_id !== orderId) {
    toast('Không tìm thấy thông tin đơn thanh toán trên thiết bị này. Vui lòng kiểm tra đơn với cửa hàng.');
    return;
  }

  const statusBox = document.createElement('dialog');
  statusBox.className = 'cdlg';
  statusBox.innerHTML = gaveUp ? `<div class="payqr__ok"><h2 class="cdlg__t">Đang huỷ đơn chờ thanh toán</h2><p class="cdlg__b">Giao dịch chưa hoàn tất, LaCa đang huỷ đơn và trả lại hàng vào kho.</p></div>`
    : `<div class="payqr__ok"><h2 class="cdlg__t">Đang xác nhận thanh toán</h2><p class="cdlg__b">LaCa đang kiểm tra trạng thái giao dịch từ máy chủ. Vui lòng không tải lại trang.</p></div>`;
  document.body.append(statusBox);
  statusBox.showModal();
  const closeBox = () => { statusBox.close(); statusBox.remove(); };

  try {
    if (gaveUp) {
      // không chờ 70 giây: huỷ đơn chờ ngay; nếu thật ra đã trả tiền thì máy chủ báo PAID → ghi nhận như bình thường
      const r = await cancelPendingOnServer(pending, payment === 'error' ? 'error' : 'cancel');
      if (r?.payment_status === 'PAID') { const data = await queryPaymentStatus(pending); closeBox(); recordPaidOrder(data, pending); return; }
      setPendingPay(null);
      closeBox();
      toast(payment === 'cancel' || momoCode === '1006' ? 'Bạn đã huỷ thanh toán. Đơn chưa trả tiền đã được huỷ, giỏ hàng vẫn được giữ.'
        : 'Cổng thanh toán báo giao dịch không thành công. Đơn đã được huỷ, giỏ hàng vẫn được giữ, bạn có thể đặt lại.');
      return;
    }
    for (let attempt = 0; attempt < 35; attempt++) {
      const data = await queryPaymentStatus(pending);
      if (data.payment_status === 'PAID') {
        closeBox();
        recordPaidOrder(data, pending);
        return;
      }
      if (['FAILED', 'EXPIRED'].includes(data.payment_status)) {
        setPendingPay(null);
        closeBox();
        toast(data.payment_status === 'FAILED' ? 'Giao dịch đã bị huỷ hoặc không thành công. Giỏ hàng của bạn vẫn được giữ.' : 'Đơn thanh toán đã hết hạn. Giỏ hàng của bạn vẫn được giữ.');
        return;
      }
      await wait(2000);
    }
    closeBox();
    toast('Giao dịch vẫn đang chờ xác nhận. Giỏ hàng chưa bị xóa; bạn có thể kiểm tra lại sau.');
  } catch (error) {
    closeBox();
    console.error('[payment] status check', error);
    toast(error.message || 'Chưa kiểm tra được trạng thái thanh toán. Giỏ hàng vẫn được giữ.');
  }
}
function runPaymentReturn() {
  if (new URLSearchParams(location.search).has('payment')) { handlePaymentReturn(); return; }
  // tải lại trang khi đang chờ chuyển khoản VietQR: mở lại mã QR nếu còn hạn
  const p = pendingPay();
  if (p?.provider === 'sepay_qr' && p.qr && new Date(p.expires_at).getTime() > Date.now() && document.querySelector('[data-page="checkout"]')) openVietQR(p);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runPaymentReturn, { once: true });
} else {
  runPaymentReturn();
}

/* ================= Leaving checkout: remind the best voucher once, then let the user go ================= */
let stayOffered = false;
document.addEventListener('click', (e) => {
  if (cur !== 'checkout' || stayOffered || !S.cart.length) return;
  const back = e.target.closest('.fback, [data-back]'); if (!back) return;
  if (back.matches('[data-back]') && step > 1) return; // moving between checkout steps is fine
  const cands = VOUCHERS.filter((v) => !v.hidden && v.code !== S.voucher).map((v) => ({ v, t: totals(S.cart, v.code) })).filter((r) => !r.t.err && r.t.disc > 0);
  const cur0 = S.voucher ? totals(S.cart, S.voucher).disc || 0 : 0;
  const best = cands.sort((a, b) => b.t.disc - a.t.disc)[0];
  if (!best || best.t.disc <= cur0) return; // nothing better to offer → just go back
  e.preventDefault(); e.stopImmediatePropagation(); stayOffered = true; // ask once per visit, never trap the user
  let d = $('#stay-dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'stay-dlg'; d.className = 'cdlg stay'; d.setAttribute('aria-labelledby', 'stay-h'); document.body.append(d); }
  d.innerHTML = `<div class="cdlg__ico stay__ico">${ico('gift')}</div><h2 class="cdlg__t" id="stay-h">Đừng bỏ lỡ mã ưu đãi!</h2>
    <p class="cdlg__b">Giỏ của bạn đang dùng được mã <b>${best.v.code}</b>, giảm ngay <b>${money(best.t.disc)}</b>. Áp dụng luôn để đặt món với giá tốt hơn.</p>
    <div class="stay__ticket"><span class="stay__code">${best.v.code}</span><span><b>−${money(best.t.disc)}</b><small>${esc(best.v.cond || '')}</small></span><span class="stay__total"><s>${money(totals(S.cart, S.voucher).total)}</s>${money(best.t.total)}</span></div>
    <div class="cdlg__acts"><button class="btn" type="button" data-stay="0">Vẫn quay lại</button><button class="btn btn--go" type="button" data-stay="1"><span>Dùng mã ngay</span></button></div>`;
  d.onclick = (ev) => { const b = ev.target.closest('[data-stay]'); if (!b && ev.target !== d) return; d.close();
    if (b?.dataset.stay === '1') { S.voucher = best.v.code; save(); renderCheckout(); toast(`Đã áp dụng ${best.v.code}: −${money(best.t.disc)}`); }
    else back.click(); };
  d.oncancel = (ev) => { ev.preventDefault(); d.close(); };
  d.showModal(); $('[data-stay="1"]', d).focus();
}, true);
document.addEventListener('laca:route', () => { if (cur !== 'checkout') stayOffered = false; });
