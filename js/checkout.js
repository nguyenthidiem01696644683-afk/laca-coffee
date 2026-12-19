/* Trang thanh toán */
'use strict';

/* ================= CHECKOUT ================= */
/* Số dư LaCa (supabase/so-du-laca.sql): tiền hoàn khách chọn nhận vào tài khoản, dùng để trả đơn sau.
 * Trình duyệt chỉ hiện số dư để khách chọn; trừ tiền và kiểm tra đủ / không đủ là việc của máy chủ. */
let WALLET = null, walletLoading = false;
async function loadWallet() {
  if (walletLoading) return; walletLoading = true;
  try {
    const { data, error } = await cloud.sb.rpc('get_my_wallet');
    WALLET = error ? { balance: 0, error: true } : { balance: Number(data?.balance || 0), history: data?.history || [] };
  } catch { WALLET = { balance: 0, error: true }; }
  walletLoading = false;
  if (cur === 'checkout') renderCheckout();
}
const walletUsable = (total) => !!me()?.cloud && WALLET && !WALLET.error && WALLET.balance >= total && total > 0;
function walletCard(total) {
  const [n, logo, c] = PAY.wallet, u = me()?.cloud, ok = walletUsable(total);
  const d = !u ? 'Đăng nhập tài khoản để dùng số dư từ các lần hoàn tiền' : !WALLET ? 'Đang tải số dư…'
    : `Số dư hiện có <b>${money(WALLET.balance)}</b>${ok ? ' · trừ ngay, đơn xác nhận tức thì' : ' · chưa đủ cho đơn này'}`;
  return `<label class="rcard${ok ? '' : ' rcard--off'}"><input type="radio" name="pay" value="wallet"${S.pay === 'wallet' && ok ? ' checked' : ''}${ok ? '' : ' disabled'}><span class="rcard__dot"></span><span class="paylogo paylogo--${c}">${logo}</span><span class="rcard__main"><span class="rcard__title">${n}</span><span class="rcard__desc">${d}</span></span></label>`;
}
const STEPS = ['Thông tin giao hàng', 'Giao hàng', 'Thanh toán', 'Xác nhận'];
let step = S.coStep || 1; // order.js sends people back to a given step ("Sửa đơn", "Chọn phương thức khác")
if (S.coStep) { delete S.coStep; save(); }
function renderCheckout() {
  if (!['sepay_qr', 'sepay_sandbox', 'momo_sandbox', 'momo_card', 'cod', 'wallet'].includes(S.pay)) S.pay = 'sepay_qr';
  if (me()?.cloud && cloud?.sb && WALLET === null) loadWallet();
  if (!S.cart.length) return go('cart');
  if (S.ship === 'table' && !tableNow()) S.ship = 'fast';
  const tb = S.ship === 'table' && tableNow(); if (tb) S.info.when = 'now';
  const i = S.info, t = totals(), u = me(), pk = S.ship === 'pickup' || !!tb, br = BRANCHES.find((b) => b[0] === S.branch) || BRANCHES[0], one = ONE.matches;
  if (!myAddrs().some((a) => a[0] === S.addr)) S.addr = 'new';
  const who = u ? `<div class="co-acct"><span class="avatar">${esc(initials(u.name))}</span><span>Đang thanh toán với tài khoản <b>${esc(u.name)}</b></span><button class="linkbtn linkbtn--ink" type="button" data-co-switch>Đổi tài khoản</button></div>`
    : `<fieldset class="ogroup co-acct-choice"><legend>Bạn muốn thanh toán thế nào?</legend><div class="rcards rcards--2">
        <label class="rcard"><input type="radio" name="coacct" value="guest" checked><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">Thanh toán nhanh không cần tài khoản</span><span class="rcard__desc">Chỉ cần tên, số điện thoại và địa chỉ.</span></span></label>
        <label class="rcard"><input type="radio" name="coacct" value="login" data-co-login><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">Tiếp tục với tài khoản</span><span class="rcard__desc">Điền sẵn thông tin, tích điểm, lưu đơn để đặt lại.</span></span></label></div></fieldset>`;
  $('#checkout-root').classList.toggle('co-one', one);
  $('#checkout-root').innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#home">Trang chủ</a>${SEP}<a href="#cart">Giỏ hàng</a>${SEP}<span aria-current="page">Thanh toán</span></nav>
    <ol class="steps" aria-label="Các bước thanh toán">${STEPS.map((s, k) => `${k ? '<li class="steps__sep" aria-hidden="true"></li>' : ''}<li class="step${k + 1 < step ? ' step--done' : k + 1 === step ? ' step--current' : ''}"><button type="button" data-step="${k + 1}"${k + 1 < step ? '' : ' disabled'}${k + 1 === step ? ' aria-current="step"' : ''}><span class="step__dot">${k + 1 < step ? ico('check') : k + 1}</span>${s}</button></li>`).join('')}</ol>
    <div class="steps__mobile"><span class="subtle">Bước ${step}/4</span><b>${STEPS[step - 1]}</b><div class="progress" aria-hidden="true"><i style="width:${step * 25}%"></i></div></div>
    <div class="checkout" data-phi="Biểu mẫu : Tóm tắt = φ : 1">
      <form id="co-form" novalidate>
        <section class="cstep" data-cstep="1"${one || step === 1 ? '' : ' hidden'}>
          <span class="sticker sticker--blue" style="justify-self:start">Thông tin giao hàng</span>${who}
          <div class="grid2">
            <div class="field"><label for="f-name">Họ và tên <span class="req">*</span></label><input class="input" id="f-name" name="name" autocomplete="name" value="${esc(i.name)}"><span class="ferr" data-err="name"></span></div>
            <div class="field"><label for="f-phone">Số điện thoại ${tb ? '<span class="subtle">(không bắt buộc)</span>' : '<span class="req">*</span>'}</label><input class="input" id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(i.phone)}" placeholder="0908 123 456"><span class="ferr" data-err="phone"></span></div>
            <div class="field span2"><label for="f-email">Email <span class="subtle">(nhận hoá đơn, không bắt buộc)</span></label><input class="input" id="f-email" name="email" type="email" autocomplete="email" value="${esc(i.email)}" placeholder="ban@email.com"><span class="ferr" data-err="email"></span></div>
          </div>
          ${tb ? `<div class="ship-note">${ico('pin')}<span>Phục vụ tại <b>bàn ${esc(tb.no)}</b> · ${esc(br[1])}. Nhân viên mang món ra bàn, không tốn phí giao. <button class="linkbtn linkbtn--ink" type="button" data-notable>Mình không ngồi tại quán</button></span></div>` : `<fieldset class="ogroup"><legend>Cách nhận hàng</legend><div class="rcards rcards--2">
            <label class="rcard"><input type="radio" name="recv" value="ship"${pk ? '' : ' checked'}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">Giao tận nơi</span><span class="rcard__desc">30–60 phút, phí từ 15.000đ</span></span></label>
            <label class="rcard"><input type="radio" name="recv" value="pickup"${pk ? ' checked' : ''}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">Tự đến lấy</span><span class="rcard__desc">Miễn phí · chọn chi nhánh gần bạn</span></span></label>
          </div></fieldset>
          ${pk ? `<fieldset class="ogroup"><legend>Chọn chi nhánh</legend><div class="rcards">${BRANCHES.map((b) => `<label class="rcard"><input type="radio" name="branch" value="${b[0]}"${S.branch === b[0] ? ' checked' : ''}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">${b[1]}</span><span class="rcard__desc">${b[2]} · ${hoursText(b)}</span></span><span class="rcard__end"><span class="badge badge--${isOpen(b) ? 'done' : 'cancel'}">${isOpen(b) ? 'Đang mở' : 'Đã đóng'}</span></span></label>`).join('')}</div></fieldset>`
          : `<fieldset class="ogroup"><legend>Địa chỉ nhận hàng</legend>
            <div class="rcards">${myAddrs().map(([id, n, who, a]) => `<label class="rcard"><input type="radio" name="addr" value="${id}"${S.addr === id ? ' checked' : ''}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">${n}</span><span class="rcard__desc">${a}</span></span></label>`).join('')}
              <label class="rcard"><input type="radio" name="addr" value="new"${S.addr === 'new' ? ' checked' : ''}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">Giao tới địa chỉ mới</span><span class="rcard__desc">Nhập số nhà, đường, phường, quận</span></span></label>
            </div>
          </fieldset>
          <div class="field" id="new-addr"${S.addr === 'new' ? '' : ' hidden'}><label for="f-address">Địa chỉ mới <span class="req">*</span></label><textarea class="input" id="f-address" name="address" autocomplete="street-address" placeholder="VD: 12 Nguyễn Huệ, P. Bến Nghé, Quận 1">${esc(i.address)}</textarea><span class="ferr" data-err="address"></span></div>`}`}
          <div class="cstep__nav"><a class="btn" href="#cart">${ico('arrow-left')}Về giỏ hàng</a><button class="btn btn--go desk" type="button" data-next>Tiếp tục: Giao hàng${ico('arrow')}</button></div>
        </section>
        <section class="cstep" data-cstep="2"${one || step === 2 ? '' : ' hidden'}>
          <span class="sticker sticker--orange" style="justify-self:start">${tb ? 'Ghi chú cho barista' : pk ? 'Thời gian lấy món' : 'Phương thức giao hàng'}</span>
          ${pk ? '' : `<div class="rcards">${Object.entries(SHIP).filter(([k]) => k !== 'pickup').map(([k, s]) => `<label class="rcard"><input type="radio" name="ship" value="${k}"${S.ship === k ? ' checked' : ''}><span class="rcard__dot"></span><span class="rcard__main"><span class="rcard__title">${s.name}</span><span class="rcard__desc">${s.desc}</span></span><span class="rcard__end">${money(s.fee)}</span></label>`).join('')}</div>`}
          ${pk && !tb && !isOpen(br) ? `<div class="ship-note">${ico('clock')}${br[1]} đang đóng cửa. Hãy hẹn giờ lấy từ ${br[3]}:00.</div>` : ''}
          ${tb ? '' : `<fieldset class="ogroup"><legend>${pk ? 'Khi nào bạn tới lấy?' : 'Thời gian giao'}</legend><div class="opts">
            <label class="opt"><input type="radio" name="when" value="now"${i.when !== 'later' ? ' checked' : ''}><span>${pk ? 'Sớm nhất (khoảng 15 phút)' : 'Giao ngay bây giờ'}</span></label>
            <label class="opt"><input type="radio" name="when" value="later"${i.when === 'later' ? ' checked' : ''}><span>${pk ? 'Hẹn giờ lấy' : 'Hẹn giờ giao'}</span></label>
          </div></fieldset>
          <div class="field" id="slot-field"${i.when === 'later' ? '' : ' hidden'}><label for="f-slot">Chọn khung giờ</label><select class="input" id="f-slot" name="slot">${['15:00 – 15:30', '15:30 – 16:00', '16:00 – 16:30', '17:00 – 17:30', '18:00 – 18:30'].map((s) => `<option${i.slot === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>`}
          <div class="field"><label for="f-note">${pk ? 'Ghi chú cho barista' : 'Ghi chú cho tài xế'}</label><textarea class="input" id="f-note" name="note" maxlength="160" placeholder="${pk ? 'VD: Cho thêm ống hút, để riêng đá…' : 'VD: Gọi điện trước khi giao, bấm chuông cổng phụ…'}">${esc(i.note)}</textarea></div>
          <div class="cstep__nav"><button class="btn" type="button" data-back>${ico('arrow-left')}Quay lại</button><button class="btn btn--go desk" type="button" data-next>Tiếp tục: Thanh toán${ico('arrow')}</button></div>
        </section>
        <section class="cstep" data-cstep="3"${one || step === 3 ? '' : ' hidden'}>
          <span class="sticker sticker--pink" style="justify-self:start">Phương thức thanh toán</span>
          <div class="rcards">${[['sepay_qr', PAY.sepay_qr], ['sepay_sandbox', PAY.sepay_sandbox], ['momo_sandbox', PAY.momo_sandbox], ['momo_card', PAY.momo_card], ['cod', PAY.cod]].map(([k, [n, logo, c, d]]) => `<label class="rcard"><input type="radio" name="pay" value="${k}"${S.pay === k ? ' checked' : ''}><span class="rcard__dot"></span><span class="paylogo paylogo--${c}">${logo}</span><span class="rcard__main"><span class="rcard__title">${n}</span><span class="rcard__desc">${d}</span></span></label>`).join('')}${walletCard(t.total)}</div>

          ${trustHTML()}
          <div class="cstep__nav"><button class="btn" type="button" data-back>${ico('arrow-left')}Quay lại</button><button class="btn btn--go desk" type="button" data-next>Tiếp tục: Xác nhận${ico('arrow')}</button></div>
        </section>
        <section class="cstep" data-cstep="4"${one || step === 4 ? '' : ' hidden'}>
          <span class="sticker" style="justify-self:start">Xác nhận đơn hàng</span>
          <div class="review-block"><header><b>Người nhận</b><button class="linkbtn linkbtn--ink" type="button" data-step="1">Thay đổi</button></header><span>${esc(i.name)}${i.phone ? ' · ' + esc(i.phone) : ''}</span><span class="muted">${esc(addrText())}</span></div>
          <div class="review-block"><header><b>${pk ? 'Nhận hàng' : 'Giao hàng'}</b><button class="linkbtn linkbtn--ink" type="button" data-step="2">Thay đổi</button></header><span>${SHIP[S.ship].name} · ${tb ? 'Bàn ' + esc(tb.no) : i.when === 'later' ? 'Hẹn ' + esc(i.slot) : pk ? 'Lấy sớm nhất' : 'Giao ngay'}</span>${i.note ? `<span class="muted">Ghi chú: ${esc(i.note)}</span>` : ''}</div>
          <div class="review-block"><header><b>Thanh toán</b><button class="linkbtn linkbtn--ink" type="button" data-step="3">Thay đổi</button></header><span>${PAY[S.pay][0]}${S.pay === 'card' && i.card ? ` · •••• ${esc(i.card.slice(-4))}` : ''}</span></div>${S.gift?.on ? `<div class="review-block"><header><b>Thiệp viết tay 20/10</b><a class="linkbtn linkbtn--ink" href="#deals">Sửa</a></header><span>Gửi ${esc(S.gift.to || 'người bạn thương')}: “${esc(S.gift.msg)}”</span></div>` : ''}
          <p class="paytrust__mini">${ico('check')}Món pha sai hoặc có vấn đề? Báo trong 24 giờ để được <b>làm lại</b> hoặc <b>hoàn tiền</b> · <a href="#chinh-sach-doi-tra">Chính sách đổi trả</a></p>
          <label class="consent"><input type="checkbox" id="f-consent" name="consent"><span>Tôi đồng ý với <a href="#chinh-sach-dieu-khoan">Điều khoản sử dụng</a> và <a href="#chinh-sach-giao-nhan">Chính sách giao nhận</a> của LaCa Coffee.</span></label>
          <span class="ferr" data-err="consent"></span>
          <div class="cstep__nav"><button class="btn" type="button" data-back>${ico('arrow-left')}Quay lại</button><button class="btn btn--go desk" type="button" data-place><span>Đặt hàng · ${money(t.total)}</span></button></div>
        </section>
      </form>
      <aside class="summary" id="co-summary">${summaryHTML({ items: true })}</aside>
    </div>`;
  const label = step < 4 && !one ? 'Tiếp tục' : 'Đặt hàng';
  bar(`<div class="mobile-bar__total">Tổng cộng<b>${money(t.total)}</b></div><button class="btn btn--go" type="button" ${step < 4 && !one ? 'data-next' : 'data-place'}><span>${label}</span>${ico('arrow')}</button>`);
}
// Khối tạo niềm tin ở bước thanh toán: các cổng LaCa dùng, cam kết không lưu thẻ, chính sách đổi trả (Baymard: 19% bỏ giỏ vì không tin trang với thông tin thẻ, 13% vì chính sách đổi trả)
function trustHTML() {
  const gates = [['VietQR', 'qr'], ['SePay', 'sepay'], ['MoMo', 'momo'], ['NAPAS', 'card'], ['COD', 'cod']];
  return `<div class="paytrust" role="group" aria-label="Thanh toán an toàn">
    <div class="paytrust__gates"><span class="paytrust__label">Thanh toán qua</span>${gates.map(([n, c]) => `<span class="paylogo paylogo--${c} paylogo--wide">${n}</span>`).join('')}</div>
    <p>${ico('lock')}<span>Thông tin thẻ và ví được nhập trên trang của SePay / MoMo. LaCa không nhận và không lưu số thẻ; tiền chỉ được ghi nhận khi cổng thanh toán xác nhận có chữ ký.</span></p>
    <p>${ico('check')}<span><b>Đổi trả:</b> món pha sai hoặc có vấn đề, báo trong 24 giờ để được làm lại miễn phí hoặc hoàn tiền. <a href="#chinh-sach-doi-tra">Xem chính sách</a></span></p>
  </div>`;
}
const ONE = matchMedia('(min-width: 1024px)'); // desktop: whole checkout on one page; phones keep 4 short steps
ONE.addEventListener('change', () => { if (cur === 'checkout') { collect(); renderCheckout(); } });
const addrText = () => { const tb = S.ship === 'table' && tableNow(); if (tb) return `Tại bàn ${tb.no} · ${(BRANCHES.find((x) => x[0] === tb.branch) || BRANCHES[0])[1]}`; if (S.ship === 'pickup') { const b = BRANCHES.find((x) => x[0] === S.branch) || BRANCHES[0]; return `Tự đến lấy tại ${b[1]} — ${b[2]}`; } const a = myAddrs().find((x) => x[0] === S.addr); return a ? a[3] : S.info.address; };
function collect() {
  const f = $('#co-form'); if (!f) return;
  const v = (n) => f.elements[n]?.value ?? '';
  Object.assign(S.info, { name: v('name').trim() || S.info.name, phone: v('phone').trim() || S.info.phone, email: v('email').trim(), address: v('address').trim(), note: v('note').trim(), when: v('when') || S.info.when, slot: v('slot') || S.info.slot });
  if (f.elements.card) Object.assign(S.info, { card: v('card').replace(/\s/g, ''), exp: v('exp'), cvc: v('cvc') });
  const recv = v('recv');
  S.ship = recv === 'pickup' ? 'pickup' : v('ship') || (S.ship === 'pickup' ? 'fast' : S.ship);
  S.addr = v('addr') || S.addr; S.branch = v('branch') || S.branch; S.pay = v('pay') || S.pay; save();
}
function validate(n) {
  const f = $('#co-form'), errs = {};
  const val = (k) => (f.elements[k]?.value || '').trim();
  if (n === 1) {
    if (val('name').length < 2) errs.name = 'Nhập họ tên người nhận (ít nhất 2 ký tự) để tài xế gọi đúng người.';
    if (!/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(val('phone').replace(/[\s.-]/g, ''))) errs.phone = 'Số điện thoại cần 10 số để xác nhận thanh toán.';
    if (val('email') && !/^\S+@\S+\.\S+$/.test(val('email'))) errs.email = 'Email chưa đúng định dạng. Kiểm tra lại, định dạng hợp lệ là ten@domain.com.';
    if (f.elements.addr && f.elements.addr.value === 'new' && val('address').length < 8) errs.address = 'Nhập địa chỉ đầy đủ: số nhà, đường, phường, quận.';
  }

  if (n === 4 && !$('#f-consent').checked) errs.consent = 'Tick đồng ý điều khoản để đặt hàng.';
  if ((n === 3 || n === 4) && (f.elements.pay?.value || S.pay) === 'wallet' && !walletUsable(totals().total)) { toast(me()?.cloud ? 'Số dư LaCa chưa đủ cho đơn này, bạn chọn cách thanh toán khác nhé.' : 'Đăng nhập để thanh toán bằng Số dư LaCa.'); return false; }
  $$('[data-err]', f).forEach((el) => { const k = el.dataset.err, m = errs[k] || ''; if ($(`[data-cstep="${n}"]`, f).contains(el)) { el.textContent = m; const inp = f.elements[k]; if (inp && inp.setAttribute) inp.setAttribute('aria-invalid', m ? 'true' : 'false'); } });
  const first = Object.keys(errs)[0]; if (first) (f.elements[first] || $('#f-consent')).focus();
  return !first;
}
function gotoStep(n) { collect(); step = n; renderCheckout(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function placeOrder() {
  if ((ONE.matches ? [4, 3, 1] : [4]).map(validate).includes(false)) return;
  collect();
  $$('[data-place]').forEach((b) => { b.disabled = true; b.innerHTML = '<span>Đang xử lý thanh toán…</span>'; });
  Promise.resolve(beginCheckoutPayment()).catch((err) => {
    console.error('[checkout] payment', err);
    toast(err?.message || 'Chưa thể khởi tạo thanh toán. Vui lòng thử lại.');
    $$('[data-place]').forEach((b) => { b.disabled = false; b.innerHTML = `<span>Đặt hàng · ${money(totals().total)}</span>`; });
  });
}
function finishOrder(id) {
  {
    const t = totals();
    const failed = S.pay === 'card' && /0002$/.test(S.info.card || '');
    const order = { id, at: new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }), time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }), lines: S.cart.map((l) => ({ id: l.id, o: l.o, qty: l.qty })), ...t, voucher: t.disc ? S.voucher : '', pay: S.pay, ship: S.ship, table: S.ship === 'table' ? tableNow()?.no : undefined, name: S.info.name, phone: S.info.phone, addr: addrText(), status: failed ? 'failed' : 'confirmed', ts: Date.now(), snap: { cart: S.cart.map((l) => ({ ...l })), info: { ...S.info, card: '', exp: '', cvc: '' }, ship: S.ship, pay: S.pay, addr: S.addr, branch: S.branch, voucher: S.voucher } };
    const u = me(); order.user = u?.id || null; order.email = S.info.email; if (S.gift?.on && !failed) { order.gift = { ...S.gift }; S.gift = { to: '', msg: '', from: '', on: false }; }
    if (!failed && u) {
      order.undoAcc = { points: u.points || 0, stamps: u.stamps };
      u.points = (u.points || 0) + Math.floor(t.total / 10000);
      u.stamps = (u.stamps ?? (u.demo ? 7 : 0)) - (order.voucher === 'LY10' ? 9 : 0) + order.lines.reduce((a, l) => a + (BY[l.id].drink ? l.qty * (isNew(l.id) ? 2 : 1) : 0), 0);
      if (S.addr === 'new' && !u.addrs.some((a) => a[3] === S.info.address)) { const aid = 'a' + Date.now().toString(36); u.addrs.push([aid, u.addrs.length ? 'Địa chỉ ' + (u.addrs.length + 1) : 'Nhà riêng', `${S.info.name} · ${S.info.phone}`, S.info.address]); S.addr = aid; }
    }
    S.last = order;
    if (!failed) { S.orders.unshift(order); S.cart = []; S.voucher = ''; step = 1; }
    save(); syncCartBadge();
    Promise.resolve(failed ? null : cloud.saveOrder(order)).finally(() => go(failed ? 'order-failed' : 'order')); // wait for Supabase so leaving the page doesn't cut the request
  }
}
document.addEventListener('click', (e) => {
  if (cur !== 'checkout') return;
  if (e.target.closest('[data-next]')) { if (validate(step)) gotoStep(step + 1); return; }
  if (e.target.closest('[data-back]')) return gotoStep(step - 1);
  const s = e.target.closest('[data-step]'); if (s && !s.disabled) return gotoStep(+s.dataset.step);
  if (e.target.closest('[data-place]')) { if (me()?.cloud) askNotify(); placeOrder(); } // members get order-status notifications
  if (e.target.closest('[data-notable]')) { collect(); S.table = null; S.ship = 'fast'; save(); return renderCheckout(); }
  if (e.target.closest('[data-co-login], [data-co-switch]')) {
    collect(); const sw = e.target.closest('[data-co-switch]');
    if (sw) { session = null; S.session = null; try { sessionStorage.removeItem('laca-session'); } catch { /* ignore */ } syncAccountUI(); }
    openAuth('login', { reason: 'Đăng nhập để điền sẵn thông tin giao hàng. Giỏ hàng của bạn vẫn giữ nguyên.', after: () => { const u = me(); Object.assign(S.info, { name: u.name, phone: u.phone || S.info.phone, email: u.email || S.info.email }); if (u.addrs[0]) S.addr = u.addrs[0][0]; save(); } });
    A.el.addEventListener('close', () => { if (cur === 'checkout') renderCheckout(); }, { once: true });
  }
});
$('#checkout-root').addEventListener('change', (e) => {
  const n = e.target.name;
  if (n === 'recv' || n === 'branch') { collect(); return renderCheckout(); }
  if (n === 'addr') $('#new-addr').hidden = e.target.value !== 'new';
  if (n === 'when') $('#slot-field').hidden = e.target.value !== 'later';
  if (n === 'ship' || n === 'addr' || n === 'pay') { collect(); $('#co-summary').innerHTML = summaryHTML({ items: true }); const t = totals(); $$('.mobile-bar__total b').forEach((b) => { b.textContent = money(t.total); }); }
});
$('#checkout-root').addEventListener('input', (e) => {
  if (e.target.getAttribute('aria-invalid') === 'true') { e.target.setAttribute('aria-invalid', 'false'); const er = $(`[data-err="${e.target.name}"]`); if (er) er.textContent = ''; }
});
bindSummary($('#checkout-root'), () => { collect(); $('#co-summary').innerHTML = summaryHTML({ items: true }); const t = totals(); $$('.mobile-bar__total b').forEach((b) => { b.textContent = money(t.total); }); });
addEventListener('pagehide', () => { if (cur === 'checkout') collect(); }); // leaving for another page keeps what was typed

// real-time validation on leaving a field, phone accepts digits only, valid fields get a ✓
const FIELD_RULES = {
  name: (v) => v.length < 2 ? 'Nhập họ tên người nhận (ít nhất 2 ký tự) để tài xế gọi đúng người.' : '',
  phone: (v) => !/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(v.replace(/[\s.-]/g, '')) ? 'Số điện thoại cần 10 số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.' : '',
  email: (v) => v && !/^\S+@\S+\.\S+$/.test(v) ? 'Email chưa đúng định dạng. Kiểm tra lại, định dạng hợp lệ là ten@domain.com.' : '',
  address: (v) => v.length < 8 ? 'Nhập địa chỉ đầy đủ: số nhà, đường, phường, quận.' : '',
};
const checkField = (el) => { const r = FIELD_RULES[el.name]; if (!r) return; const v = el.value.trim(), m = v || el.name !== 'email' ? r(v) : '', er = $(`[data-err="${el.name}"]`);
  if (er) er.textContent = m; el.setAttribute('aria-invalid', m ? 'true' : 'false'); el.classList.toggle('is-ok', !m && !!v); };
$('#checkout-root').addEventListener('focusout', (e) => { if (e.target.matches?.('input, textarea') && e.target.value.trim()) checkField(e.target); });
// auto-save the draft as the customer types, so a reload or going back loses nothing
let draftT = 0;
$('#checkout-root').addEventListener('input', (e) => {
  if (e.target.name === 'phone') { const c = e.target.value.replace(/[^\d+\s.]/g, ''); if (c !== e.target.value) { e.target.value = c; const er = $('[data-err="phone"]'); if (er) er.textContent = 'Số điện thoại chỉ gồm chữ số.'; } }
  if (e.target.classList.contains('is-ok')) checkField(e.target);
  clearTimeout(draftT); draftT = setTimeout(() => { try { collect(); save(); const s = $('#draft-note'); if (s) { s.textContent = 'Đã lưu nháp thông tin của bạn'; s.classList.add('on'); } } catch { /* form not ready */ } }, 600);
});
const draftUI = () => {
  if (cur !== 'checkout') return;
  setTimeout(() => { const f = $('#co-form'); if (!f || $('#draft-note')) return;
    const has = S.info.name || S.info.phone || S.info.address;
    f.insertAdjacentHTML('afterbegin', `<p class="draft-note${has ? ' on' : ''}" id="draft-note" role="status">${has ? 'Đã khôi phục thông tin bạn nhập lần trước. Kiểm tra lại trước khi đặt nhé.' : ''}</p>`);
    $$('#co-form input, #co-form textarea').forEach((el) => { if (el.value.trim() && FIELD_RULES[el.name]) checkField(el); }); }, 30);
};
document.addEventListener('laca:route', draftUI); draftUI();
// mark the payment + delivery used last time
document.addEventListener('laca:route', () => { if (cur !== 'checkout' || !S.orders.length) return;
  setTimeout(() => { const last = S.orders[0]; $$(`#co-form input[name=pay][value="${last.pay}"], #co-form input[name=ship][value="${last.ship}"]`).forEach((r) => { const t = r.closest('label')?.querySelector('.rcard__title'); if (t && !$('.lasttime', t)) t.insertAdjacentHTML('beforeend', ' <span class="lasttime">Lần trước</span>'); }); }, 40); });
