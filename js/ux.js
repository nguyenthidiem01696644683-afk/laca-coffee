/* Tìm kiếm, nút quay lại, breadcrumb, xử lý lỗi, phím tắt, truy cập */
'use strict';

/* ================= Header search: type right here, results drop down under the header ================= */
(() => {
  const box = $('#hsearch'), q = $('#hs-q'), list = $('#hs-list'), all = $('#hs-all'), hint = $('#hs-hint'); if (!box) return;
  const POP = ['Cà phê muối', 'Matcha', 'Sữa dừa', 'Bánh'];
  const hit = (p, t) => norm(p.name + ' ' + p.desc + ' ' + CAT_NAME[p.cat]).includes(t);
  const row = (p) => `<li role="option"><a class="hs__item" href="#${p.slug}" data-hs-go><img src="${img(p.img)}" alt="" loading="lazy"><span class="hs__txt"><b>${esc(p.name)}</b><small>${CAT_NAME[p.cat]}${p.stock ? '' : ' · Tạm hết'}</small></span><span class="hs__price">${money(p.price)}</span></a>${p.stock ? `<button class="hs__add" type="button" data-add="${p.id}" aria-label="Thêm ${esc(p.name)} vào giỏ">+</button>` : ''}</li>`;
  function render() {
    const v = q.value.trim(), t = norm(v);
    if (!t) {
      hint.innerHTML = `${POP.map((x) => `<button type="button" data-hs-q="${x}">${x}</button>`).join('')}`; hint.hidden = false;
      list.innerHTML = ''; all.hidden = true; return;
    }
    hint.hidden = true;
    const res = P.filter((p) => hit(p, t)).sort((a, b) => norm(b.name).startsWith(t) - norm(a.name).startsWith(t) || b.sold - a.sold);
    list.innerHTML = res.length ? res.slice(0, 5).map(row).join('') : `<li class="hs__empty">Không có món nào khớp “${esc(v)}”. Thử “cà phê”, “matcha” hoặc “bánh” nhé.</li>`;
    all.hidden = !res.length; all.textContent = `Xem tất cả ${res.length} kết quả ›`;
  }
  const open = () => { const ic = $('a[data-hsearch]').getBoundingClientRect(); box.style.top = (ic.bottom + 8) + 'px'; const W = Math.min(340, innerWidth - 20); box.style.left = Math.max(10, Math.min(ic.right - W, innerWidth - W - 10)) + 'px'; box.hidden = false; $$('[data-hsearch]').forEach((b) => b.setAttribute('aria-expanded', 'true')); render(); setTimeout(() => q.focus(), 30); };
  const close = () => { box.hidden = true; $$('[data-hsearch]').forEach((b) => b.setAttribute('aria-expanded', 'false')); };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('a[href="#search"]');
    if (t) { e.preventDefault(); if (!$('#sheet').hidden) openSheet(false); box.hidden ? open() : close(); return; }
    if (box.hidden) return;
    if (e.target.closest('[data-hs-close]') || e.target.closest('[data-hs-go]') || (!e.target.closest('.hsearch__box') && !e.target.closest('[data-hsearch]') && !e.target.closest('.drawer'))) { close(); return; }
    const s = e.target.closest('[data-hs-q]'); if (s) { q.value = s.dataset.hsQ; render(); q.focus(); }
  });
  all.addEventListener('click', (e) => { e.preventDefault(); const v = q.value; close();
    if (cur !== 'menu') { location.href = 'menu.html?q=' + encodeURIComponent(v); return; } // menu.js picks the query up
    go('menu'); setTimeout(() => { setQ(v); $('#results-bar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); });
  q.addEventListener('input', render);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); $('[data-hsearch]').focus(); }
    if (e.key === 'Enter') { e.preventDefault(); const first = $('.hs__item', list); if (q.value.trim() && !all.hidden) all.click(); else if (first) { first.click(); } }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('.hs__item', list)?.focus(); }
  });
  list.addEventListener('keydown', (e) => { const items = $$('.hs__item', list), i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i > -1) { e.preventDefault(); items[Math.min(i + 1, items.length - 1)].focus(); }
    if (e.key === 'ArrowUp' && i > -1) { e.preventDefault(); i ? items[i - 1].focus() : q.focus(); }
    if (e.key === 'Escape') close(); });
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !e.target.closest('input, textarea')) { e.preventDefault(); open(); } });
  document.addEventListener('laca:route', close);
})();
/* ================= Floating "Quay lại" on every page except home + menu: always one tap away while scrolling ================= */
(() => {
  let depth = 0; addEventListener('hashchange', () => { depth++; });
  const fromSite = () => { try { return !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { return false; } };
  const b = document.createElement('button'); b.type = 'button'; b.className = 'fback'; b.hidden = true;
  b.innerHTML = `${ico('arrow-left')}<span>Quay lại</span>`; b.setAttribute('aria-label', 'Quay lại trang trước');
  document.body.append(b);
  b.addEventListener('click', () => { depth > 0 || fromSite() ? history.back() : go(cur === 'checkout' ? 'cart' : 'home'); });
  const place = () => { const mh = Math.max(0, ...$$('.mobile-bar').map((m) => (getComputedStyle(m).display !== 'none' && !m.hidden ? m.getBoundingClientRect().height : 0))); b.style.bottom = (mh + 16) + 'px'; };
  const sync = () => { b.hidden = ['home', 'menu'].includes(cur); if (!b.hidden) place(); };
  addEventListener('scroll', () => { if (!b.hidden) place(); }, { passive: true });
  addEventListener('resize', () => { if (!b.hidden) place(); });
  document.addEventListener('laca:route', sync); sync();
})();
/* ================= Bài 6 · Hiển thị & định hướng: breadcrumbs everywhere, purchase progress, mobile tab bar ================= */
const CRUMB_TOP = { menu: 'Menu', deals: 'Sự kiện & Ưu đãi', about: 'Về chúng tôi', account: 'Tài khoản', order: 'Đơn hàng' };
function autoCrumbs() {
  const pg = $('.page:not([hidden])'); if (!pg) return;
  $$('.acrumbs-wrap').forEach((x) => { if (!pg.contains(x)) x.remove(); });
  const name = pg.dataset.page; if (!CRUMB_TOP[name] || $('.crumbs:not(.acrumbs)', pg)) { $('.acrumbs-wrap', pg)?.remove(); return; }
  const trail = [['#home', 'Trang chủ'], ['#' + name, CRUMB_TOP[name]]];
  if (name === 'menu') { if (M.q) trail.push([null, `Tìm “${esc(M.q)}”`]); else if (M.flag.has('new')) trail.push([null, 'Món mới']); else if (M.cat !== 'all') trail.push([null, CAT_NAME[M.cat]]); }
  if (name === 'account') { const t = location.hash.slice(1); const n = ACC_NAV.find(([h]) => h === t && h !== 'account'); if (n) trail.push([null, n[2]]); }
  const html = trail.map(([h, t], i) => i === trail.length - 1 ? `<span aria-current="page">${t}</span>` : `<a href="${h}">${i === 0 ? ico('home') : ''}${t}</a>`).join(SEP);
  let w = $('.acrumbs-wrap', pg);
  if (!w) { w = document.createElement('div'); w.className = 'wrap acrumbs-wrap'; pg.prepend(w); }
  w.innerHTML = `<nav class="crumbs acrumbs" aria-label="Bạn đang ở">${html}</nav>`;
}
// 3-stage purchase progress on cart → checkout → order
function journeyBar() {
  $$('.jbar').forEach((x) => x.remove());
  const stage = { cart: 0, checkout: 1, order: 2 }[cur]; if (stage === undefined || (cur === 'order' && !S.last)) return;
  if (cur === 'cart' && !S.cart.length) return;
  const pg = $('.page:not([hidden])'), steps = [['#cart', 'Giỏ hàng', 'cart'], ['#checkout', 'Thông tin & thanh toán', 'card'], [null, 'Hoàn tất', 'check']];
  const bar = document.createElement('div'); bar.className = 'wrap jbar';
  bar.innerHTML = `<ol class="jbar__list" aria-label="Các bước mua hàng">${steps.map(([h, t, ic], i) => { const st = i < stage ? 'done' : i === stage ? 'now' : 'todo';
    const inner = `<span class="jbar__dot">${i < stage ? ico('check') : i + 1}</span><span class="jbar__t">${t}</span>`;
    return `<li class="jbar__s jbar__s--${st}"${i === stage ? ' aria-current="step"' : ''}>${i < stage && h && stage < 2 ? `<a href="${h}">${inner}</a>` : inner}</li>`; }).join('<li class="jbar__line" aria-hidden="true"></li>')}</ol>`;
  const c = $('.crumbs', pg); c ? c.after(bar) : pg.prepend(bar);
}
// red dot on ☰ and on its "Sự kiện & Ưu đãi" link while an event is live (cloud.loadEvents calls it again)
const evDot = () => { const on = EV_LIVE.length > 0; $$('#menu-open, #sheet a[href="deals.html"]').forEach((a) => a.classList.toggle('has-dot', on)); $('#menu-open')?.setAttribute('aria-label', on ? 'Mở menu · đang có sự kiện' : 'Mở menu'); };
evDot();
const navSync = () => { autoCrumbs(); journeyBar(); };
document.addEventListener('laca:route', () => setTimeout(navSync, 0));
setTimeout(navSync, 0);
/* ================= Bài 7 · Dự phòng & xử lý lỗi ================= */
// one reusable confirm dialog for risky actions (Huỷ is the default focus)
function askConfirm({ title, body, ok = 'Đồng ý', cancel = 'Huỷ' }) {
  return new Promise((res) => {
    let d = $('#confirm-dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'confirm-dlg'; d.className = 'cdlg'; document.body.append(d); }
    d.innerHTML = `<div class="cdlg__ico">${ico('alert')}</div><h2 class="cdlg__t" id="cdlg-t">${title}</h2><p class="cdlg__b">${body}</p><div class="cdlg__acts"><button class="btn" type="button" data-c="0">${cancel}</button><button class="btn cdlg__danger" type="button" data-c="1">${ok}</button></div>`;
    d.setAttribute('aria-labelledby', 'cdlg-t');
    const done = (v) => { d.close(); res(v); };
    d.onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) done(b.dataset.c === '1'); else if (e.target === d) done(false); };
    d.oncancel = (e) => { e.preventDefault(); done(false); };
    d.showModal(); $('[data-c="0"]', d).focus();
  });
}
document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-clearcart]')) return;
  const n = S.cart.reduce((s, l) => s + l.qty, 0);
  if (!(await askConfirm({ title: `Xoá ${n} món khỏi giỏ?`, body: 'Toàn bộ món và tuỳ chọn size, đường, đá bạn đã chọn sẽ bị xoá. Bạn vẫn có thể hoàn tác ngay sau đó.', ok: 'Xoá tất cả' }))) return;
  const old = S.cart.slice(); S.cart = []; save(); syncCartBadge(); renderCart();
  toast(`Đã xoá ${n} món khỏi giỏ`, ['Hoàn tác', () => { S.cart = old; save(); syncCartBadge(); renderCart(); }]);
});
// logout asks first (cart stays, but saved info on this device is cleared)
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-signout]'); if (!b || b.dataset.ok) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (await askConfirm({ title: 'Đăng xuất khỏi LaCa?', body: 'Giỏ hàng vẫn được giữ trên máy này. Bạn cần đăng nhập lại để xem đơn và dùng voucher đã lưu.', ok: 'Đăng xuất' })) { b.dataset.ok = '1'; b.click(); delete b.dataset.ok; }
}, true);
// network: tell people what happened and that nothing is lost
const net = (on) => { let b = $('#netbar'); if (!b) { b = document.createElement('div'); b.id = 'netbar'; b.setAttribute('role', 'status'); document.body.append(b); }
  b.className = 'netbar' + (on ? ' netbar--on' : ''); b.innerHTML = on ? 'Đã kết nối lại. Bạn có thể tiếp tục đặt món.' : `Không thể kết nối Internet. Vui lòng kiểm tra Wi-Fi hoặc 4G rồi thử lại. Giỏ hàng của bạn vẫn được giữ nguyên. <button type="button" class="netbar__retry">Thử lại</button>`;
  b.hidden = false; clearTimeout(net.t); if (on) net.t = setTimeout(() => { b.hidden = true; }, 3000);
  const r = $('.netbar__retry', b); if (r) r.onclick = () => (navigator.onLine ? net(true) : toast('Vẫn chưa có mạng. Thử lại sau vài giây nhé.')); };
addEventListener('offline', () => net(false)); addEventListener('online', () => net(true));
// broken images fall back to a branded placeholder instead of a broken icon
document.addEventListener('error', (e) => { const im = e.target; if (im.tagName === 'IMG' && !im.dataset.fb) { im.dataset.fb = '1'; im.classList.add('img-fb'); im.alt = im.alt || 'Ảnh đang cập nhật'; im.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#EFE5D0"/><text x="80" y="66" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#8A7A6E">Ảnh đang cập nhật</text></svg>'); } }, true);
// last line of defence: a script error never leaves a blank, silent page
addEventListener('error', (e) => { if (e.target !== window) return; toast('Có trục trặc nhỏ khi hiển thị trang. Bấm "Tải lại" để thử lại, giỏ hàng vẫn được giữ.', ['Tải lại', () => location.reload()]); });
addEventListener('unhandledrejection', () => toast('Thao tác chưa hoàn tất. Vui lòng thử lại.'));
/* ================= Bài 8 · Hiệu quả: phím tắt, gợi ý, bớt bước, món quen ================= */
// 1-click sign-in with Google (Supabase Auth); the page leaves for Google and cloud.init() signs in on return
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sso]'); if (!b) return;
  if (!cloud.sb) return toast('Chưa kết nối được máy chủ. Kiểm tra mạng rồi thử lại nhé.');
  const label = b.innerHTML; b.disabled = true; b.textContent = 'Đang chuyển sang Google…';
  const { error } = await cloud.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href } });
  if (error) { b.disabled = false; b.innerHTML = label; toast('Chưa đăng nhập Google được. Thử lại sau ít phút nhé.'); }
});
// keyboard shortcuts (ignored while typing)
const SHORT = [['/', 'Tìm món'], ['H', 'Về trang chủ'], ['M', 'Mở Menu'], ['C', 'Mở giỏ hàng'], ['K', 'Đi tới thanh toán'], ['Ctrl + Z', 'Hoàn tác thao tác vừa xong'], ['Shift + “+ Giỏ”', 'Mở lại bảng chọn size dù đã nhớ lựa chọn'], ['A', 'Hỗ trợ truy cập (chữ lớn, giảm chuyển động)'], ['?', 'Xem bảng phím tắt']];
function showKeys() {
  let d = $('#keys-dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'keys-dlg'; d.className = 'cdlg keys'; document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-kclose]')) d.close(); }); }
  d.innerHTML = `<h2 class="cdlg__t">Phím tắt</h2><p class="cdlg__b">Dành cho khách quen muốn đặt món thật nhanh.</p><dl class="keys__list">${SHORT.map(([k, t]) => `<div><dt>${k.split(' + ').map((x) => `<kbd>${x}</kbd>`).join(' + ')}</dt><dd>${t}</dd></div>`).join('')}</dl><button class="btn btn--block" type="button" data-kclose>Đã hiểu</button>`;
  d.showModal();
}
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { const u = $('#toast .toast__act'); if (u && /Hoàn tác/.test(u.textContent) && !$('#toast').hidden) { e.preventDefault(); u.click(); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if (k === '?') { e.preventDefault(); showKeys(); }
  else if (k === 'a') openA11y(); else if (k === 'h') go('home'); else if (k === 'm') go('menu'); else if (k === 'c') go('cart'); else if (k === 'k' && S.cart.length) go('checkout');
});
// "Món quen": recently ordered / remembered drinks, one tap to order again with the same options
function usuals() {
  const seen = new Map(); S.orders.forEach((o) => o.status !== 'failed' && o.lines.forEach((l) => { if (!seen.has(l.id) && BY[l.id]?.stock) seen.set(l.id, l.o); }));
  Object.entries(S.fav || {}).forEach(([id, o]) => { if (!seen.has(id) && BY[id]?.stock) seen.set(id, o); });
  return [...seen].slice(0, 4);
}
function renderUsuals() {
  $$('.usuals').forEach((x) => x.remove());
  if (!['home', 'menu'].includes(cur)) return; const list = usuals(); if (!list.length) return;
  const el = document.createElement('section'); el.className = 'wrap usuals'; el.setAttribute('aria-label', 'Gọi lại món quen');
  el.innerHTML = `<span class="usuals__t">${ico('clock')}Gọi lại món quen</span><div class="usuals__list">${list.map(([id, o]) => { const p = BY[id]; return `<button class="usual" type="button" data-usual="${id}" aria-label="Thêm ${esc(p.name)} vào giỏ"><img src="${img(p.img)}" alt=""><span><b>${esc(p.name)}</b><small>${esc(p.drink ? optText(p, o).join(' · ') : CAT_NAME[p.cat])}</small></span><i>+ ${money(unit(p, o))}</i></button>`; }).join('')}</div>`;
  const pg = $('.page:not([hidden])'); const anchor = cur === 'home' ? ($('.hero', pg)?.nextElementSibling || pg.firstElementChild) : ($('#gw', pg) || pg.firstElementChild);
  anchor?.before(el);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-usual]'); if (!b) return; const id = b.dataset.usual, o = usuals().find(([x]) => x === id)?.[1] || {}; addLine(id, o, '', 1); });
// search: remember recent searches and show them first next time
document.addEventListener('click', (e) => { const a = e.target.closest('#hs-all, .hs__item'); if (!a) return; const v = $('#hs-q')?.value.trim(); if (!v) return; S.recentQ = [v, ...(S.recentQ || []).filter((x) => x !== v)].slice(0, 4); save(); }, true);
const _hint = $('#hs-hint'); if (_hint) new MutationObserver(() => { if (!_hint.hidden && S.recentQ?.length && !$('.hs__recent', _hint)) _hint.insertAdjacentHTML('afterbegin', `<span class="hs__recent">${ico('clock')}Gần đây:</span>${S.recentQ.map((x) => `<button type="button" data-hs-q="${esc(x)}" class="hs__rq">${esc(x)}</button>`).join('')}<span class="hs__br"></span>`); }).observe(_hint, { childList: true, attributes: true });
document.addEventListener('laca:route', () => setTimeout(renderUsuals, 0));
setTimeout(renderUsuals, 0);

/* ================= Bài 9 · Truy cập cho mọi người + Bài 10 · Đẹp mà không rối ================= */
document.documentElement.lang = 'vi';
const A11Y = [['big', 'Chữ lớn hơn', 'Phóng to chữ và nút khoảng 15%'], ['calm', 'Giảm chuyển động', 'Dừng chữ chạy, slide tự chuyển và hiệu ứng'], ['hc', 'Tương phản cao', 'Chữ phụ đậm hơn, đường viền rõ hơn']];
S.a11y = S.a11y || { calm: matchMedia('(prefers-reduced-motion: reduce)').matches };
function applyA11y() {
  A11Y.forEach(([k]) => document.documentElement.classList.toggle('a11y-' + k, !!S.a11y[k]));
  if (S.a11y.calm) $('.hero--carousel [aria-label="Tạm dừng trình chiếu"]')?.click();
}
function openA11y() {
  let d = $('#a11y-dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'a11y-dlg'; d.className = 'cdlg a11y'; d.setAttribute('aria-labelledby', 'a11y-h'); document.body.append(d);
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-kclose]')) d.close(); });
    d.addEventListener('change', (e) => { const k = e.target.dataset.a11yk; if (!k) return; S.a11y[k] = e.target.checked; save(); applyA11y(); }); }
  d.innerHTML = `<h2 class="cdlg__t" id="a11y-h">Hỗ trợ truy cập</h2><p class="cdlg__b">Tùy chỉnh để đọc và thao tác dễ hơn. LaCa nhớ lựa chọn trên máy này.</p>
    <div class="a11y__list">${A11Y.map(([k, t, s]) => `<label class="a11y__row"><span><b>${t}</b><small>${s}</small></span><input type="checkbox" role="switch" data-a11yk="${k}" ${S.a11y[k] ? 'checked' : ''}></label>`).join('')}</div>
    ${'speechSynthesis' in window ? `<button class="btn btn--block a11y__read" type="button" data-readpage aria-pressed="${speechSynthesis.speaking}">${speechSynthesis.speaking ? '⏹ Dừng đọc' : '🔊 Nghe nội dung trang'}</button>` : ''}
    <button class="btn btn--block" type="button" data-mode-toggle aria-pressed="${S.mode === 'dark'}">Giao diện tối</button>
    <p class="a11y__tip">Mẹo: dùng <kbd>Tab</kbd> để di chuyển, <kbd>Enter</kbd> hoặc <kbd>Space</kbd> để chọn, <kbd>Esc</kbd> để đóng hộp thoại. Toàn bộ quy trình đặt món làm được bằng bàn phím.</p>
    <button class="btn btn--block" type="button" data-kclose>Xong</button>`;
  d.showModal();
}
// "Nghe trang": the browser's own voice (Web Speech API) reads <main>; helps low-vision and older customers, not a replacement for NVDA/TalkBack
const readBtns = (on) => $$('[data-readpage]').forEach((b) => b.setAttribute('aria-pressed', on)); // header 🔊 looks pressed while reading
function stopReading() { speechSynthesis.cancel(); readBtns(false); }
function readPage() {
  if (speechSynthesis.speaking) return stopReading();
  const text = ($('#main') || document.body).innerText.replace(/\s+\n/g, '\n').trim();
  // Chrome stops long utterances after ~15 s, so speak sentence-sized chunks one after another
  const parts = (text.match(/[^.!?\n]{1,180}(?:[.!?]|(?=\s)|$)/g) || []).filter((t) => /[\p{L}\p{N}]/u.test(t)); // skip lone symbols like the breadcrumb ›
  const vi = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('vi'));
  parts.forEach((t, i) => {
    const u = new SpeechSynthesisUtterance(t.trim()); u.lang = 'vi-VN'; if (vi) u.voice = vi;
    if (i === parts.length - 1) u.onend = () => { readBtns(false); toast('Đã đọc hết trang.'); };
    speechSynthesis.speak(u);
  });
  readBtns(true); $('#a11y-dlg')?.close();
  toast(vi ? 'Đang đọc trang…' : 'Đang đọc trang (máy chưa có giọng tiếng Việt, có thể đọc chưa chuẩn)…', ['Dừng', stopReading]);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && window.speechSynthesis?.speaking) stopReading(); });
if (!('speechSynthesis' in window)) $$('[data-readpage]').forEach((b) => { b.hidden = true; }); // browser without a voice: no 🔊 button
else addEventListener('pagehide', () => speechSynthesis.cancel()); // Chrome would keep talking on the next page
document.addEventListener('click', (e) => { if (e.target.closest('[data-a11y]')) openA11y();
  if (e.target.closest('[data-readpage]')) { if (!$('#sheet').hidden) openSheet(false); readPage(); }
  if (e.target.closest('a.sr[href="#main"]')) { e.preventDefault(); $('#main').focus(); } }, true); // skip link must not change the hash route
// fields that only had a placeholder get a real name for screen readers
const nameFields = () => $$('[id=vcode]').forEach((v) => v.setAttribute('aria-label', 'Mã giảm giá'));
document.addEventListener('laca:route', () => setTimeout(nameFields, 0));
applyA11y(); nameFields();