/* Đăng nhập, đăng ký, hộp thoại tài khoản (dùng ở mọi trang) */
'use strict';

/* ================= ACCOUNT (shared) ================= */
const allOrders = () => { const u = me(); return u ? [...S.orders.filter((o) => o.user === u.id), ...(u.demo ? SAMPLE_ORDERS : [])] : []; };
/* ================= ACCOUNTS — guest-first (demo: accounts live in this browser only) ================= */
const PREF = { cats: [['ca-phe', 'Cà phê'], ['tra', 'Trà'], ['matcha', 'Matcha'], ['trai-cay', 'Trái cây'], ['banh', 'Bánh']], taste: [['dam', 'Đậm'], ['canbang', 'Cân bằng'], ['thanh', 'Thanh'], ['ngot', 'Ngọt']], time: [['sang', 'Sáng'], ['trua', 'Trưa'], ['chieu', 'Chiều'], ['toi', 'Tối']] };
const PREF_Q = { cats: 'Bạn hay uống gì?', taste: 'Vị bạn thích?', time: 'Bạn hay ghé LaCa lúc nào?' };
const TASTE_MOOD = { dam: 'dam', thanh: 'nhe', ngot: 'ngot' };
const initials = (n) => n.trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
const firstName = (n) => n.trim().split(/\s+/).pop();
const normId = (s) => { s = s.trim().toLowerCase(); const ph = s.replace(/[\s.-]/g, '').replace(/^\+84/, '0'); return /^0\d{9}$/.test(ph) ? ph : s; };
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isPhone = (s) => /^0(3|5|7|8|9)\d{8}$/.test(s);
const findUser = (id) => S.users.find((u) => u.email === id || u.phone === id);
async function hashPw(pw, salt) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pw}`)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
const newSalt = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function ensureDemo() {
  if (!S.users.some((u) => u.id === 'u-staff')) { const st = newSalt(); S.users.push({ id: 'u-staff', role: 'admin', name: 'Quản lý LaCa', email: 'admin@laca.vn', phone: '', salt: st, hash: await hashPw('laca2026', st), favs: [], saved: [], prefs: { cats: [], taste: [], time: [] }, addrs: [], points: 0 }); save(); }
  if (S.users.some((u) => u.id === 'u-demo')) return;
  const salt = newSalt();
  S.users.push({ id: 'u-demo', demo: true, name: 'Minh Triết', email: 'minhtriet@laca.vn', phone: '0908123456', salt, hash: await hashPw('laca2026', salt), favs: ['ube'], saved: ['LACA50K', 'FREESHIP'], prefs: { cats: ['ca-phe', 'matcha'], taste: ['dam'], time: ['sang', 'chieu'] }, addrs: ADDRS.map((a) => [...a]), points: 450, stamps: 7 });
  save();
}
function signIn(u, remember) {
  if (S.guestFavs.length) { u.favs = [...new Set([...u.favs, ...S.guestFavs])]; S.guestFavs = []; } // keep what the guest hearted
  session = u.id; S.session = remember ? u.id : null;
  try { remember ? sessionStorage.removeItem('laca-session') : sessionStorage.setItem('laca-session', u.id); } catch { /* memory only */ }
  save(); syncAccountUI();
}
function signOut() {
  cloud.signOut(); session = null; S.session = null; try { sessionStorage.removeItem('laca-session'); } catch { /* ignore */ }
  save(); syncAccountUI(); toast('Đã đăng xuất. Giỏ hàng của bạn vẫn còn nguyên.'); if (['account', 'checkout', 'admin'].includes(cur)) route();
}
function syncAccountUI() {
  const u = me(), b = $('#acct-btn');
  b.innerHTML = u ? `<span class="acct-initials">${esc(initials(u.name))}</span>` : ico('user');
  b.setAttribute('aria-label', u ? `Tài khoản của ${u.name}` : 'Tài khoản');
  b.classList.toggle('is-in', !!u);
  $$('[data-fav]').forEach((x) => x.setAttribute('aria-pressed', S.favs.includes(x.dataset.fav)));
  renderNewForYou();
}

/* ---- The account panel (one dialog, several views) ---- */
const A = { el: $('#auth'), view: '', ctx: {}, fails: 0, lockUntil: 0, ob: { step: 0, prefs: { cats: [], taste: [], time: [] } } };
const benefits = [['heart', 'Lưu món yêu thích'], ['package', 'Theo dõi đơn hàng'], ['ticket', 'Lưu voucher'], ['shuffle', 'Đặt lại món nhanh'], ['coffee', 'Lưu gu uống']];
const benefitList = (compact) => `<ul class="benefits${compact ? ' benefits--compact' : ''}">${benefits.map(([i, t]) => `<li>${ico(i)}<span>${t}</span></li>`).join('')}</ul>`;
const pwField = (id, label, auto, extra = '') => `<div class="field"><label for="${id}">${label}</label><div class="pw"><input class="input" id="${id}" name="${id}" type="password" autocomplete="${auto}" ${extra}><button class="pw__toggle" type="button" data-pw="${id}" aria-pressed="false" aria-label="Hiện mật khẩu">Hiện</button></div><span class="ferr" data-aerr="${id}"></span></div>`;
const DEMO_NOTE = ''; // the account is real now (Supabase), so the old "demo only" note is gone
function openAuth(view, ctx = {}) { A.ctx = ctx; renderAuth(view); if (!A.el.open) A.el.showModal(); }
function closeAuth() { if (A.el.open) A.el.close(); }
function renderAuth(view) {
  A.view = view; const u = me(), c = A.ctx, body = $('#auth-body');
  const V = {
    welcome: () => `<h2 id="auth-h">Chào bạn 👋</h2><p class="muted">Đăng nhập để lưu món yêu thích, theo dõi đơn hàng và nhận ưu đãi riêng từ LaCa.</p>
      <div class="sso"><button class="sso__btn" type="button" data-sso="Google"><svg class="sso__logo" style="width:22px;height:22px;flex:none" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>Tiếp tục với Google</button></div><p class="sso__or"><span>hoặc</span></p>
      <div class="auth__actions"><button class="btn btn--go" type="button" data-av="login"><span>Đăng nhập</span>${ico('arrow')}</button><button class="btn" type="button" data-av="register">Tạo tài khoản</button></div>
      <button class="linkbtn linkbtn--ink auth__guest" type="button" data-close>Tiếp tục với tư cách khách</button>
      <div class="auth__why"><b>Có tài khoản, bạn được:</b>${benefitList()}<p class="subtle">Bạn không cần tài khoản để mua hàng.</p></div>`,
    wish: () => { const p = BY[c.pid]; return `<div class="auth__product"><img src="${img(p.img)}" alt=""><span>${esc(p.name)}</span></div><h2 id="auth-h">Lưu món yêu thích ❤️</h2><p class="muted">Đăng nhập để lưu món này và xem lại bất cứ lúc nào, trên mọi thiết bị. Món đang được giữ tạm trên máy này.</p>
      <div class="auth__actions"><button class="btn btn--go" type="button" data-av="login"><span>Đăng nhập</span>${ico('arrow')}</button><button class="btn" type="button" data-av="register">Đăng ký</button></div>
      <button class="linkbtn linkbtn--ink auth__guest" type="button" data-close>Tiếp tục khám phá</button>`; },
    voucher: () => `<div class="auth__product auth__product--code">${ico('ticket')}<span>${c.code}</span></div><h2 id="auth-h">Lưu voucher 🎟️</h2><p class="muted">Đăng nhập để lưu mã vào Kho voucher. Không muốn đăng nhập? Bạn vẫn dùng mã được cho giỏ hàng hiện tại.</p>
      <div class="auth__actions"><button class="btn btn--go" type="button" data-av="login"><span>Đăng nhập</span>${ico('arrow')}</button><button class="btn" type="button" data-av="register">Đăng ký</button></div>
      <button class="linkbtn linkbtn--ink auth__guest" type="button" data-usecode-now="${c.code}">Dùng mã ${c.code} cho đơn này</button>`,
    login: () => `<h2 id="auth-h">Đăng nhập</h2>${c.reason ? `<p class="muted">${c.reason}</p>` : ''}
      <div class="sso"><button class="sso__btn" type="button" data-sso="Google"><svg class="sso__logo" style="width:22px;height:22px;flex:none" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>Tiếp tục với Google</button></div><p class="sso__or"><span>hoặc dùng email / số điện thoại</span></p>
      <form class="auth__form" data-aform="login" novalidate>
        <div class="field"><label for="a-id">Email hoặc số điện thoại</label><input class="input" id="a-id" name="a-id" autocomplete="username" inputmode="email" value="${esc(c.id || '')}"><span class="ferr" data-aerr="a-id"></span></div>
        ${pwField('a-pw', 'Mật khẩu', 'current-password')}
        <div class="auth__row"><label class="consent"><input type="checkbox" id="a-remember" checked><span>Ghi nhớ đăng nhập</span></label><button class="linkbtn linkbtn--ink" type="button" data-av="forgot">Quên mật khẩu?</button></div>
        <p class="ferr" role="alert" data-aerr="form"></p>
        <button class="btn btn--go btn--block" type="submit"><span>Đăng nhập</span>${ico('arrow')}</button>
      </form>
      <p class="auth__switch">Chưa có tài khoản? <button class="linkbtn linkbtn--ink" type="button" data-av="register">Tạo tài khoản</button></p>
      <p class="auth__demo">Tài khoản demo: <b>${c.demo || 'minhtriet@laca.vn'}</b> · mật khẩu <b>laca2026</b> <button class="linkbtn" type="button" data-fill-demo>Điền sẵn</button></p>`,
    register: () => `<h2 id="auth-h">Tạo tài khoản</h2><p class="muted">Chỉ 4 thông tin, mất chưa tới 1 phút.</p>${benefitList(true)}
      <form class="auth__form" data-aform="register" novalidate>
        <div class="field"><label for="r-name">Họ tên</label><input class="input" id="r-name" name="r-name" autocomplete="name" value="${esc(c.name || '')}"><span class="ferr" data-aerr="r-name"></span></div>
        <div class="field"><label for="r-id">Email hoặc số điện thoại</label><input class="input" id="r-id" name="r-id" autocomplete="username" value="${esc(c.id || '')}"><span class="ferr" data-aerr="r-id"></span></div>
        ${pwField('r-pw', 'Mật khẩu', 'new-password', 'aria-describedby="r-pw-hint"')}<span class="hint" id="r-pw-hint">Ít nhất 8 ký tự, có cả chữ và số.</span>
        ${pwField('r-pw2', 'Nhập lại mật khẩu', 'new-password')}
        <p class="ferr" role="alert" data-aerr="form"></p>
        <button class="btn btn--go btn--block" type="submit"><span>Tạo tài khoản</span>${ico('arrow')}</button>
        <p class="subtle">Khi tạo tài khoản, bạn đồng ý với Điều khoản sử dụng và Chính sách bảo mật của LaCa.</p>
      </form>
      <p class="auth__switch">Đã có tài khoản? <button class="linkbtn linkbtn--ink" type="button" data-av="login">Đăng nhập</button></p>${DEMO_NOTE}`,
    forgot: () => c.sent ? `<h2 id="auth-h">Kiểm tra hộp thư nhé</h2><p class="muted">Nếu <b>${esc(c.sent)}</b> đã đăng ký, LaCa sẽ gửi hướng dẫn đặt lại mật khẩu trong vài phút.</p>${DEMO_NOTE}<button class="btn btn--block" type="button" data-av="login">Quay lại đăng nhập</button>`
      : `<h2 id="auth-h">Quên mật khẩu?</h2><p class="muted">Nhập email hoặc số điện thoại bạn đã dùng để đăng ký.</p>
      <form class="auth__form" data-aform="forgot" novalidate><div class="field"><label for="f-id">Email hoặc số điện thoại</label><input class="input" id="f-id" name="f-id" autocomplete="username"><span class="ferr" data-aerr="f-id"></span></div>
      <button class="btn btn--go btn--block" type="submit"><span>Gửi hướng dẫn</span>${ico('arrow')}</button></form>
      <button class="linkbtn linkbtn--ink auth__guest" type="button" data-av="login">← Quay lại đăng nhập</button>`,
    onboard: () => { const k = Object.keys(PREF)[A.ob.step]; return `<p class="subtle">Bước ${A.ob.step + 1}/3</p><div class="progress" aria-hidden="true"><i style="width:${(A.ob.step + 1) * 33.4}%"></i></div>
      ${A.ob.step === 0 ? `<h2 id="auth-h">Chào mừng đến với LaCa 👋</h2><p class="muted">Cho LaCa biết gu của bạn nhé.</p>` : `<h2 id="auth-h">${PREF_Q[k]}</h2>`}
      <fieldset class="ogroup"><legend>${PREF_Q[k]} <small>chọn nhiều</small></legend><div class="opts">${PREF[k].map(([v, t]) => `<button class="pill" type="button" data-pref="${k}:${v}" aria-pressed="${A.ob.prefs[k].includes(v)}">${t}</button>`).join('')}</div></fieldset>
      <div class="auth__actions"><button class="btn btn--go" type="button" data-ob-next><span>${A.ob.step < 2 ? 'Tiếp tục' : 'Xong'}</span>${ico('arrow')}</button><button class="btn" type="button" data-ob-skip>Bỏ qua</button></div>`; },
    me: () => `<div class="auth__who"><span class="avatar">${esc(initials(u.name))}</span><div><h2 id="auth-h">Xin chào, ${esc(firstName(u.name))} 👋</h2><span class="subtle">${esc(u.email || u.phone)} · ${u.points || 0} điểm LACA</span></div></div>
      <nav class="snav" aria-label="Tài khoản">${me()?.role === 'admin' ? `<a href="#admin" data-close class="snav__admin">${ico('trend')}Trang quản trị</a>` : ''}${ACC_NAV.map(([h, i, t]) => `<a href="#${h}" data-close>${ico(i)}${t}</a>`).join('')}</nav>
      <button class="btn btn--block" type="button" data-signout>Đăng xuất</button>`,
  };
  body.innerHTML = V[view]();
  A.el.setAttribute('aria-labelledby', 'auth-h');
  setTimeout(() => ($('input:not([type=checkbox])', body) || $('button, a', body))?.focus(), 30);
}
const setErr = (k, m) => { const e = $(`[data-aerr="${k}"]`, A.el); if (e) e.textContent = m; const i = $('#' + k, A.el); if (i) i.setAttribute('aria-invalid', m ? 'true' : 'false'); return !m; };
function afterAuth(fresh) {
  const fn = A.ctx.after; A.ctx.after = null;
  if (fresh) { A.ob = { step: 0, prefs: { cats: [], taste: [], time: [] } }; renderAuth('onboard'); } else closeAuth();
  if (fn) fn();
  if (['account', 'checkout', 'order', 'staff', 'admin'].includes(cur)) route();
}
A.el.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, kind = f.dataset.aform, v = (n) => (f.elements[n]?.value || '');
  if (kind === 'login') {
    if (Date.now() < A.lockUntil) return setErr('form', `Bạn thử sai quá nhiều lần. Đợi ${Math.ceil((A.lockUntil - Date.now()) / 1000)} giây rồi thử lại nhé.`);
    const id = normId(v('a-id')); let ok = setErr('a-id', !id ? 'Nhập email hoặc số điện thoại.' : !isEmail(id) && !isPhone(id) ? 'Email hoặc số điện thoại chưa đúng định dạng.' : '');
    ok = setErr('a-pw', v('a-pw') ? '' : 'Nhập mật khẩu.') && ok; setErr('form', '');
    if (!ok) return;
    const cu = isEmail(id) ? await cloud.signIn(id, v('a-pw')) : null; // Supabase account first, then accounts kept on this device
    const u = cu || findUser(id);
    if (!u || (!cu && (!u.hash || (await hashPw(v('a-pw'), u.salt)) !== u.hash))) {
      A.fails += 1; if (A.fails >= 5) { A.lockUntil = Date.now() + 30000; A.fails = 0; }
      return setErr('form', 'Email/số điện thoại hoặc mật khẩu chưa đúng. Kiểm tra lại, hoặc bấm “Quên mật khẩu?”.');
    }
    A.fails = 0; signIn(u, $('#a-remember').checked); toast(`Chào mừng trở lại, ${firstName(u.name)}!`); afterAuth(false);
  }
  if (kind === 'register') {
    const name = v('r-name').trim(), id = normId(v('r-id')), pw = v('r-pw');
    let ok = setErr('r-name', name.length < 2 ? 'Nhập họ tên của bạn.' : '');
    ok = setErr('r-id', !id ? 'Nhập email hoặc số điện thoại.' : !isEmail(id) && !isPhone(id) ? 'Email hoặc số điện thoại chưa đúng. Số điện thoại cần 10 số, bắt đầu bằng 03, 05, 07, 08, 09.' : findUser(id) ? 'Tài khoản này đã tồn tại. Hãy đăng nhập nhé.' : '') && ok;
    ok = setErr('r-pw', pw.length < 8 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw) ? 'Mật khẩu cần ít nhất 8 ký tự, có cả chữ và số.' : '') && ok;
    ok = setErr('r-pw2', v('r-pw2') !== pw || !pw ? 'Hai mật khẩu chưa khớp nhau.' : '') && ok;
    if (!ok) { $('[aria-invalid="true"]', f)?.focus(); return; }
    const cr = isEmail(id) ? await cloud.signUp(id, pw, name, '') : null;
    if (cr?.error) { setErr('r-id', cr.error); return; }
    const salt = newSalt(), u = { id: 'u-' + Date.now().toString(36), name, email: isEmail(id) ? id : '', phone: isPhone(id) ? id : '', salt, hash: await hashPw(pw, salt), favs: [], saved: [], prefs: { cats: [], taste: [], time: [] }, addrs: [], points: 0, cloud: cr?.uid || undefined };
    S.users.push(u); signIn(u, true); toast(cr?.needsConfirm ? `Tạo tài khoản thành công. Mở email ${id} để xác nhận, sau đó đăng nhập được trên mọi máy.` : `Tạo tài khoản thành công. Chào ${firstName(name)}!`); afterAuth(true);
  }
  if (kind === 'forgot') {
    const id = normId(v('f-id'));
    if (!setErr('f-id', !isEmail(id) && !isPhone(id) ? 'Email hoặc số điện thoại chưa đúng định dạng.' : '')) return;
    A.ctx.sent = id; renderAuth('forgot');
  }
});
A.el.addEventListener('click', (e) => {
  if (e.target === A.el || e.target.closest('[data-close]')) return closeAuth();
  const av = e.target.closest('[data-av]'); if (av) { if (av.dataset.av === 'login') A.ctx.sent = null; return renderAuth(av.dataset.av); }
  const t = e.target.closest('[data-pw]'); if (t) { const i = $('#' + t.dataset.pw), show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Ẩn' : 'Hiện'; t.setAttribute('aria-pressed', show); t.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'); return; }
  if (e.target.closest('[data-fill-demo]')) { $('#a-id').value = A.ctx.demo || 'minhtriet@laca.vn'; $('#a-pw').value = 'laca2026'; return; }
  const pf = e.target.closest('[data-pref]'); if (pf) { const [k, v] = pf.dataset.pref.split(':'), L = A.ob.prefs[k]; L.includes(v) ? L.splice(L.indexOf(v), 1) : L.push(v); pf.setAttribute('aria-pressed', L.includes(v)); return; }
  if (e.target.closest('[data-ob-next]')) { if (A.ob.step < 2) { A.ob.step += 1; return renderAuth('onboard'); } me().prefs = A.ob.prefs; save(); closeAuth(); toast('Đã lưu gu của bạn. LaCa sẽ gợi ý món hợp gu hơn!'); if (cur === 'account') route(); return; }
  if (e.target.closest('[data-ob-skip]')) { closeAuth(); toast('Bạn có thể chỉnh gu bất cứ lúc nào trong Tài khoản.'); return; }
  if (e.target.closest('[data-signout]')) { closeAuth(); return signOut(); }
  const un = e.target.closest('[data-usecode-now]'); if (un) { S.voucher = un.dataset.usecodeNow; save(); closeAuth(); toast(`Mã ${S.voucher} sẽ áp dụng cho giỏ hàng hiện tại`, ['Xem giỏ', () => go('cart')]); }
});
$('#acct-btn').addEventListener('click', () => openAuth(me() ? 'me' : 'welcome'));
const ACC_NAV = [['account', 'user', 'Tổng quan'], ['account-orders', 'package', 'Đơn hàng của tôi'], ['account-wallet', 'card', 'Số dư LaCa'], ['account-wishlist', 'heart', 'Món yêu thích'], ['account-vouchers', 'ticket', 'Voucher'], ['account-addresses', 'pin', 'Địa chỉ'], ['account-taste', 'coffee', 'Gu của tôi'], ['account-settings', 'sliders', 'Cài đặt tài khoản']];