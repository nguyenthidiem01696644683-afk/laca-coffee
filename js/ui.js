/* Giao diện dùng chung: thẻ món, drawer chọn nhanh, so sánh, đếm ngược */
'use strict';

/* ================= SHARED UI ================= */
// browser notification, only when the LaCa tab is in the background (on screen the toast is enough)
function notify(title, body) { try { if (document.hidden && Notification.permission === 'granted') new Notification(title, { body, tag: title }); } catch { /* no Notification API */ } }
const askNotify = () => { try { if (Notification.permission === 'default') Notification.requestPermission(); } catch { /* no Notification API */ } };
function toast(msg, action) {
  const t = $('#toast'); $('#toast-text').textContent = msg;
  $('#toast .toast__act')?.remove();
  if (action) { const b = document.createElement('button'); b.className = 'linkbtn toast__act'; b.type = 'button'; b.textContent = action[0]; b.onclick = () => { action[1](); t.hidden = true; }; t.append(b); }
  t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, action ? 5000 : 2600);
}
function syncCartBadge(bump) {
  const n = S.cart.reduce((a, l) => a + l.qty, 0), c = $('#cart');
  $('#cart-count').textContent = n; c.setAttribute('aria-label', `Giỏ hàng: ${n} món`);
  if (bump) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
}
const stars = (n) => Array.from({ length: 5 }, (_, i) => ico('star', 'ico' + (i < Math.round(n) ? ' on' : ''))).join('');
const card = (p) => `<article class="card${p.stock ? '' : ' card--out'}" data-id="${p.id}" data-cat="${p.cat}">
  <img class="card__img" src="${img(p.img)}" alt="${esc(p.name)}" loading="lazy" width="372" height="229">${p.stock ? '' : '<span class="card__out">Tạm hết hàng</span>'}
  ${p.tag ? `<span class="sticker tilt${p.tagc ? ' sticker--paper' : ''}">${esc(p.tag)}</span>` : ''}
  <button class="fav" type="button" data-fav="${p.id}" aria-pressed="${S.favs.includes(p.id)}" aria-label="Yêu thích ${esc(p.name)}">${ico('heart')}</button>
  <div class="card__body">
    <h3 class="card__name"><a href="#${p.slug}">${esc(p.name)}</a></h3>
    <div class="card__meta"><span class="rating">${ico('star')}${p.rating}</span><span class="card__sold">Đã bán ${p.sold.toLocaleString('vi-VN')}</span>${p.stock && p.stock <= 8 ? `<span class="stock-low">Còn ${p.stock}</span>` : ''}</div>
    <p class="card__desc">${esc(p.desc)}</p>
    <div class="card__foot"><span class="price">${p.old ? `<s>${money(p.old)}</s>` : ''}${money(p.price)}</span>${p.stock ? `<button class="btn btn--add" type="button" data-add="${p.id}" aria-label="Thêm ${esc(p.name)} vào giỏ">+ Giỏ</button>` : '<span class="subtle">Tạm hết</span>'}</div>
  </div></article>`;
const revealIO = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { const t = e.target; t.classList.add('in'); revealIO.unobserve(t); setTimeout(() => t.classList.remove('reveal', 'in'), 1000); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
function revealHome() { // home trial: blocks rise in, cards stagger
  if (!revealIO || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $$('[data-page="home"] :is(.sechead, .cats > .cat, .deal, .grid-phi > .card, .fibo__t, .new4u__intro, #new4u > .card, .vibes > .vibe)').forEach((el, i, all) => {
    if (el.classList.contains('in')) return;
    el.classList.add('reveal'); el.style.setProperty('--d', `${(Array.prototype.indexOf.call(el.parentNode.children, el) % 5) * 70}ms`); revealIO.observe(el);
  });
}
function renderNewForYou() {
  const box = $('#new4u'); if (!box) return;
  const u = me(), moods = (u?.prefs.taste || []).map((t) => TASTE_MOOD[t]).filter(Boolean), tasteName = PREF.taste.filter(([k]) => u?.prefs.taste.includes(k)).map(([, n]) => n.toLowerCase());
  const list = P.filter((p) => isNew(p.id) && p.stock).map((p) => ({ p, hit: (p.mood || []).some((m) => moods.includes(m)) })).sort((a, b) => b.hit - a.hit || b.p.sold - a.p.sold).slice(0, 2);
  $('#new4u-h').textContent = list[0]?.hit ? 'Món mới hợp gu bạn' : 'Món mới tuần này';
  $('#new4u-why').textContent = list[0]?.hit ? `Vì bạn thích vị ${tasteName.join(', ')}.` : 'Vừa lên kệ, đang được săn nhiều nhất.';
  box.innerHTML = list.map(({ p }) => card(p)).join('');
}
function renderProductGrids() {
  $$('[data-products]').forEach((g) => {
    const ids = g.dataset.products.split(',');
    if (!g.classList.contains('fibo')) { g.innerHTML = ids.map((id) => card(BY[id])).join(''); return; }
    // Fibonacci spiral: best seller in the 8-square (spiral's start), then 5, 3, 2, 1 — the last 1-square is the CTA the spiral ends on
    const SZ = [8, 5, 3, 2, 1];
    $('.fibo__tiles', g).innerHTML = ids.slice(0, 5).map((id, k) => SZ[k] >= 5
      ? card(BY[id]).replace('class="card', `class="fibo__t fibo__t--${SZ[k]} card`)
      : `<a class="fibo__t fibo__t--${SZ[k]} fmini" href="#${BY[id].slug}" aria-label="${esc(BY[id].name)}, ${money(BY[id].price)}" data-cat="${BY[id].cat}"><img src="${img(BY[id].img)}" alt="" loading="lazy"><span class="fmini__txt"><b>${esc(BY[id].name)}</b><i>${money(BY[id].price)}</i></span></a>`).join('')
      + '<a class="fibo__t fibo__t--cta" href="#menu" aria-label="Xem toàn bộ thực đơn"><svg class="ico"><use href="#i-arrow"/></svg><span>Tất cả</span></a>';
  });
}

// Customization options (used by the product page and the quick-add drawer)
function optsHTML(p, o = {}, pfx) {
  if (!p.drink) return '';
  const radio = (name, label, vals, cur) => `<fieldset class="ogroup"><legend>${label}</legend><div class="opts">${vals.map(([v, t]) => `<label class="opt"><input type="radio" name="${pfx}-${name}" value="${v}"${v === cur ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
  return radio('size', 'Kích thước', Object.keys(SIZE).map((s) => [s, `${SIZE_NAME[s]} (${s}) · ${ML[s]}ml${SIZE[s] ? ` <small>+${money(SIZE[s])}</small>` : ''}`]), o.size || 'M')
    + radio('sugar', 'Mức đường', [['0% Đường', '0%'], ['50% Đường', '50%'], ['100% Đường', '100%']], o.sugar || '50% Đường')
    + radio('ice', 'Mức đá', [['Không đá', 'Không đá'], ['50% Đá', '50%'], ['100% Đá', '100%']], o.ice || '50% Đá')
    + `<fieldset class="ogroup"><legend>Topping<small>chọn nhiều</small></legend><div class="opts">${TOPS.map(([id, n, pr]) => `<label class="opt opt--check"><input type="checkbox" name="${pfx}-top" value="${id}"${(o.tops || []).includes(id) ? ' checked' : ''}><span>${n}<small>+${money(pr)}</small></span></label>`).join('')}</div></fieldset>`;
}
const readOpts = (root, p, pfx) => p.drink ? { size: $(`[name=${pfx}-size]:checked`, root).value, sugar: $(`[name=${pfx}-sugar]:checked`, root).value, ice: $(`[name=${pfx}-ice]:checked`, root).value, tops: $$(`[name=${pfx}-top]:checked`, root).map((i) => i.value) } : {};

let lastXY = null; document.addEventListener('pointerdown', (e) => { lastXY = [e.clientX, e.clientY]; }, true);
function flyToCart(id) { // home trial: a tiny cup flies into the cart badge
  if (cur !== 'home' || !lastXY || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = $('#cart').getBoundingClientRect(), f = document.createElement('img');
  f.src = img(BY[id].img); f.className = 'flyer'; f.style.left = lastXY[0] - 22 + 'px'; f.style.top = lastXY[1] - 22 + 'px'; document.body.append(f);
  f.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${to.left + to.width / 2 - lastXY[0]}px, ${to.top + to.height / 2 - lastXY[1]}px) scale(.35)`, opacity: .6 }], { duration: 650, easing: 'cubic-bezier(.5,-0.3,.6,1)' }).onfinish = () => f.remove();
}
/* Tồn kho trong giỏ: cộng mọi dòng cùng món (size M + size L cùng một món là chung một kho).
   Đây chỉ là báo sớm cho khách; chốt chặn thật ở máy chủ (create-sepay-payment + trigger order_stock khoá dòng sản phẩm). */
const unitWord = (p) => (p.drink ? 'ly' : 'phần');
const inCart = (id, exceptKey) => S.cart.reduce((n, l) => n + (l.id === id && l.key !== exceptKey ? l.qty : 0), 0);
const stockLeft = (id, exceptKey) => Math.max(0, (Number(BY[id]?.stock) || 0) - inCart(id, exceptKey));
const maxQty = (id, exceptKey) => Math.min(99, stockLeft(id, exceptKey));
function addLine(id, o, note, qty) {
  const p = BY[id];
  if (!p.stock) return toast(`${p.name} tạm hết hàng hôm nay. Thử món khác nhé!`);
  const room = stockLeft(id);
  if (room <= 0) return toast(`Giỏ đã có đủ ${p.stock} ${unitWord(p)} ${p.name}, cũng là số LaCa còn lại hôm nay.`);
  const n = Math.min(qty, room);
  const key = lineKey(id, o, note), ex = S.cart.find((l) => l.key === key);
  ex ? (ex.qty = Math.min(99, ex.qty + n)) : S.cart.push({ key, id, o, note, qty: n });
  save(); flyToCart(id); syncCartBadge(true);
  toast(n < qty ? `${p.name} chỉ còn ${p.stock} ${unitWord(p)}, đã thêm ${n} vào giỏ.` : `Đã thêm vào giỏ hàng · ${n} × ${p.name}`, ['Xem giỏ', () => go('cart')]);
}
const DEF_OPTS = { size: 'M', sugar: '50% Đường', ice: '50% Đá', tops: [] };
const addDefault = (id, qty = 1) => addLine(id, BY[id].drink ? { ...DEF_OPTS } : {}, '', qty);

/* Image skeletons: shimmer until the photo arrives */
document.addEventListener('load', (e) => { if (e.target.classList?.contains('card__img')) e.target.classList.add('is-loaded'); }, true);
const sweepImgs = () => setTimeout(() => $$('.card__img:not(.is-loaded)').forEach((i) => { if (i.complete && i.naturalWidth) i.classList.add('is-loaded'); }), 0);
document.documentElement.style.setProperty('--c-mua-le', `var(--${(EV_LIVE[0] || EVENTS[0]).color})`);

/* Order summary panel (cart + checkout) */
function summaryHTML({ items = false, cta = '' } = {}) {
  const t = totals(), v = S.voucher;
  const need = 80000 - t.sub;
  return `<div class="panel">
    <h2 class="h-block">Tóm tắt đơn hàng</h2>
    ${items ? `<div class="sitems">${S.cart.filter((l) => BY[l.id]).map((l) => { const p = BY[l.id]; return `<div class="sitem"><img src="${img(p.img)}" alt=""><div><b>${esc(p.name)} × ${l.qty}</b><small>${esc(optText(p, l.o).join(' • '))}</small></div><span class="num">${money(unit(p, l.o) * l.qty)}</span></div>`; }).join('')}</div>` : ''}
    ${v ? `<div class="vapplied"><span>${ico('ticket')} ${v}${t.err ? '' : ' đã áp dụng'}</span><button class="linkbtn" type="button" data-unvoucher>Bỏ mã</button></div>${t.err ? `<p class="ferr">${t.err}</p>` : ''}`
      : `<form class="vform" data-vform><label class="sr" for="vcode">Mã giảm giá</label><input class="input" id="vcode" placeholder="Nhập mã: LACANEON" autocomplete="off" style="text-transform:uppercase"><button class="btn btn--sm btn--lime" type="submit">Áp dụng</button></form><p class="ferr" id="verr"></p>
        <div class="vsuggest"><span>${S.saved.length ? 'Mã của bạn:' : 'Mã đang có:'}</span>${(S.saved.length ? S.saved : ['LACA50K', 'FREESHIP']).map((c) => `<button type="button" data-usevoucher="${c}">${c}</button>`).join('')}</div>`}
    ${need > 0 && v !== 'FREESHIP' ? `<div class="stack" style="gap:6px"><div class="ship-note">${ico('truck')}Thêm ${money(need)} để dùng mã FREESHIP</div><div class="progress" aria-hidden="true"><i style="width:${Math.min(100, t.sub / 800)}%"></i></div></div>` : ''}
    <div class="stack" style="gap:10px">
      <div class="srow"><span>Tạm tính (${t.count} món)</span><span>${money(t.sub)}</span></div>
      <div class="srow"><span>${S.ship === 'table' ? `Phục vụ tại bàn ${esc(tableNow()?.no || '')}` : S.ship === 'pickup' ? 'Tự đến lấy' : 'Phí giao hàng · ' + (S.ship === 'fast' ? 'Hoả tốc' : 'Tiêu chuẩn')}</span><span>${t.fee ? money(t.fee) : 'Miễn phí'}</span></div>
      ${t.disc ? `<div class="srow srow--disc"><span>Khuyến mãi (${v})</span><span>−${money(t.disc)}</span></div>` : ''}
      ${t.trial ? `<div class="srow srow--disc"><span>Thử món mới −20%</span><span>−${money(t.trial)}</span></div>` : ''}
      ${S.gift?.on ? `<div class="srow"><span>Thiệp viết tay gửi ${esc(S.gift.to || 'người bạn thương')}</span><span>Miễn phí</span></div>` : ''}
      <div class="srow srow--total"><span>Tổng cộng</span><span class="price">${money(t.total)}</span></div>
    </div>
    ${cta}
    <div class="trust"><span>${ico('lock')}Thanh toán bảo mật</span><span>${ico('truck')}Giao 30 phút</span></div>
  </div>`;
}
function bindSummary(root, rerender) {
  root.addEventListener('submit', (e) => { if (!e.target.matches('[data-vform]')) return; e.preventDefault(); applyVoucher($('#vcode', root).value, rerender, root); });
  root.addEventListener('click', (e) => {
    const u = e.target.closest('[data-usevoucher]'); if (u) applyVoucher(u.dataset.usevoucher, rerender, root);
    if (e.target.closest('[data-unvoucher]')) { S.voucher = ''; save(); rerender(); }
  });
}
function applyVoucher(raw, rerender, root) {
  const code = raw.trim().toUpperCase();
  if (!VOUCHERS.some((v) => v.code === code)) { const el = $('#verr', root); if (el) el.textContent = code ? `Mã “${code}” không tồn tại hoặc đã hết hạn.` : 'Nhập mã trước khi áp dụng.'; $('#vcode', root)?.setAttribute('aria-invalid', 'true'); return; }
  S.voucher = code; save(); rerender();
  const t = totals(); toast(t.err ? `Đã lưu mã ${code}. ${t.err}` : `Đã áp dụng ${code}: −${money(t.disc)}`);
}

/* Quick-add / edit drawer */
const D = { el: $('#drawer'), p: null, qty: 1, edit: null };
function drawerUpdate() {
  const o = readOpts(D.el, D.p, 'd'), u = unit(D.p, o);
  $('#d-qty').textContent = D.qty;
  const max = Math.max(1, maxQty(D.p.id, D.edit?.key)); // sửa một dòng: không tính chính dòng đó
  $$('[data-qty]', D.el).forEach((b) => { b.disabled = b.dataset.qty < 0 ? D.qty <= 1 : D.qty >= max; });
  const lim = $('#d-limit') || $('#d-qty').closest('.qty').insertAdjacentElement('afterend', Object.assign(document.createElement('small'), { id: 'd-limit', className: 'qty-limit' }));
  const left = stockLeft(D.p.id, D.edit?.key);
  lim.textContent = left <= 5 ? (left ? `Chỉ còn ${left} ${unitWord(D.p)}${inCart(D.p.id, D.edit?.key) ? ' (đã trừ phần trong giỏ)' : ''}` : 'Giỏ đã có hết số còn lại') : '';
  $('#d-price').innerHTML = (D.p.old ? `<s>${money(oldUnit(D.p, o))}</s>` : '') + money(u);
  $('#d-total').textContent = money(u * D.qty);
}
function openDrawer(id, edit) {
  const p = D.p = BY[id]; setTimeout(() => { const r = $('#d-remember'); if (r) { r.checked = !!S.fav?.[id]; r.closest('label').hidden = !!edit || !p.drink; } }, 0); D.edit = edit || null; D.qty = edit ? edit.qty : 1;
  $('#d-img').src = img(p.img); $('#d-img').alt = p.name;
  $('#d-tag').hidden = !p.tag; $('#d-tag').textContent = p.tag || ''; $('#d-tag').className = 'sticker' + (p.tagc ? ' sticker--paper' : '');
  $('#d-name').textContent = p.name; $('#d-rating').textContent = `${p.rating} (${p.reviews})`; $('#d-sold').textContent = `Đã bán ${p.sold.toLocaleString('vi-VN')}`;
  $('#d-desc').textContent = p.desc; $('#d-more').href = `#${p.slug}`;
  $('#d-options').innerHTML = optsHTML(p, edit ? edit.o : {}, 'd') + `<fieldset class="ogroup"><legend>Ghi chú cho barista<small>không bắt buộc</small></legend><textarea class="note" id="d-note" maxlength="120" placeholder="VD: ít ngọt hơn chút, thêm ống hút giấy…">${esc(edit ? edit.note : '')}</textarea></fieldset>`;
  $('#d-add-label').textContent = edit ? 'Cập nhật giỏ' : 'Thêm vào giỏ';
  drawerUpdate(); D.el.showModal(); $('.drawer__scroll', D.el).scrollTop = 0;
}
D.el.addEventListener('change', drawerUpdate);
D.el.addEventListener('click', (e) => {
  if (e.target === D.el || e.target.closest('[data-close]')) return D.el.close();
  const q = e.target.closest('[data-qty]'); if (q) { D.qty = Math.min(Math.max(1, maxQty(D.p.id, D.edit?.key)), Math.max(1, D.qty + +q.dataset.qty)); drawerUpdate(); }
  if (e.target.closest('#d-add')) {
    const o = readOpts(D.el, D.p, 'd'), note = $('#d-note').value.trim();
    if (D.edit) {
      S.cart = S.cart.filter((l) => l.key !== D.edit.key);
      const key = lineKey(D.p.id, o, note), ex = S.cart.find((l) => l.key === key), n = Math.max(1, Math.min(D.qty, maxQty(D.p.id)));
      ex ? (ex.qty += n) : S.cart.splice(D.edit.index, 0, { key, id: D.p.id, o, note, qty: n });
      save(); syncCartBadge(); toast('Đã cập nhật món trong giỏ'); D.el.close(); route();
    } else { if ($('#d-remember')?.checked) { S.fav = S.fav || {}; S.fav[D.p.id] = o; } else if (S.fav) delete S.fav[D.p.id]; addLine(D.p.id, o, note, D.qty); D.el.close(); }
  }
});

/* Compare (up to 3) */
function syncCompare() {
  const tray = $('#compare-tray'); tray.hidden = !S.cmp.length;
  $('#compare-thumbs').innerHTML = S.cmp.map((id) => `<img src="${img(BY[id].img)}" alt="">`).join('');
  $('#compare-label').textContent = `${S.cmp.length}/3 món`;
  $('#compare-open').disabled = S.cmp.length < 2;
  $$('[data-cmp]').forEach((b) => { const on = S.cmp.includes(b.dataset.cmp); b.setAttribute('aria-pressed', on); b.lastChild.textContent = on ? ' Đang so sánh' : ' So sánh'; });
}
function toggleCompare(id) {
  if (S.cmp.includes(id)) S.cmp = S.cmp.filter((x) => x !== id);
  else { if (S.cmp.length >= 3) return toast('Chỉ so sánh tối đa 3 món. Bỏ bớt một món trước nhé.'); S.cmp.push(id); }
  save(); syncCompare();
}
function openCompare() {
  const ps = S.cmp.map((id) => BY[id]), best = (f, dir) => { const v = ps.map(f); return dir > 0 ? Math.max(...v) : Math.min(...v); };
  const meter = (n) => `<span class="meter" aria-label="${n}/3">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
  const row = (label, f, hi) => `<tr><th scope="row">${label}</th>${ps.map((p) => { const v = f(p); return `<td>${hi && hi(p) ? `<span class="best">${v}</span>` : v}</td>`; }).join('')}</tr>`;
  $('#compare-body').innerHTML = `<table class="cmp"><thead><tr><th></th>${ps.map((p) => `<th scope="col"><img src="${img(p.img)}" alt=""><b>${esc(p.name)}</b><span class="subtle">${CAT_NAME[p.cat]}</span></th>`).join('')}</tr></thead><tbody>
    ${row('Giá', (p) => money(p.price), (p) => p.price === best((x) => x.price, -1))}
    ${row('Đánh giá', (p) => `★ ${p.rating} <span class="subtle">(${p.reviews})</span>`, (p) => p.rating === best((x) => x.rating, 1))}
    ${row('Caffeine', (p) => p.caf ? meter(p.caf) : 'Không')}
    ${row('Độ ngọt', (p) => p.sweet ? meter(p.sweet) : 'Không ngọt')}
    ${row('Năng lượng', (p) => `${p.kcal} kcal`, (p) => p.kcal === best((x) => x.kcal, -1))}
    ${row('Tuỳ chỉnh', (p) => p.drink ? 'Size, đường, đá, topping' : '—')}
    ${row('Thành phần', (p) => esc(p.ing.join(', ')))}
    <tr><th scope="row"></th>${ps.map((p) => `<td><button class="btn btn--sm btn--lime" type="button" data-add="${p.id}">+ Giỏ</button></td>`).join('')}</tr>
  </tbody></table><p class="subtle" style="margin-top:12px">Ô nền lime là lựa chọn tốt nhất ở tiêu chí đó. Giá và năng lượng tính cho size S.</p>`;
  $('#compare').showModal();
}
$('#compare-open').addEventListener('click', openCompare);
$('#compare-clear').addEventListener('click', () => { S.cmp = []; save(); syncCompare(); });
$('#compare').addEventListener('click', (e) => { if (e.target.id === 'compare' || e.target.closest('[data-close]')) e.currentTarget.close(); });

// Global delegated actions: favourite, quick-add, compare
document.addEventListener('click', (e) => {
  const f = e.target.closest('[data-fav]');
  if (f) { e.preventDefault(); const id = f.dataset.fav, on = !S.favs.includes(id); S.favs = on ? [...S.favs, id] : S.favs.filter((x) => x !== id); save(); $$(`[data-fav="${id}"]`).forEach((b) => b.setAttribute('aria-pressed', on)); on && !me() ? toast(`Đã lưu tạm ${BY[id].name} trên máy này`, ['Đăng nhập để giữ', () => openAuth('wish', { pid: id })]) : toast(on ? `Đã lưu ${BY[id].name} vào Yêu thích` : 'Đã bỏ khỏi Yêu thích'); if (cur === 'account') route(); return; }
  const a = e.target.closest('[data-add]');
  if (a) { e.preventDefault(); if ($('#compare').open) $('#compare').close(); const p = BY[a.dataset.add]; if (p.drink && S.fav?.[p.id] && !e.shiftKey) { addLine(p.id, S.fav[p.id], '', 1); toast(`Đã thêm ${p.name} theo lựa chọn quen: ${optText(p, S.fav[p.id]).join(', ')}`, ['Đổi lựa chọn', () => openDrawer(p.id)]); return; } p.drink ? openDrawer(p.id) : addLine(p.id, {}, '', 1); return; }
  const c = e.target.closest('[data-cmp]'); if (c) { toggleCompare(c.dataset.cmp); }
});

/* ================= COUNTDOWN (Flash Sale hours from the FLASH19 voucher, Saigon time) ================= */
const pad = (n) => String(n).padStart(2, '0');
function tick() {
  const now = Date.now(), vn = new Date(now + 7 * 3600e3);
  const day = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3600e3;
  const fl = vByCode('FLASH19'), start = day + (fl.from ?? 14) * 3600e3, end = day + (fl.to ?? 16) * 3600e3, live = now >= start && now < end;
  const s = Math.max(0, Math.floor(((live ? end : now < start ? start : start + 864e5) - now) / 1000));
  $$('[data-cdlabel]').forEach((l) => { l.textContent = live ? 'Kết thúc sau' : 'Bắt đầu sau'; });
  $$('[data-cd]').forEach((c) => { c.textContent = pad(c.dataset.cd === 'h' ? Math.floor(s / 3600) : c.dataset.cd === 'm' ? Math.floor(s % 3600 / 60) : s % 60); });
  if (typeof cur !== 'undefined' && cur === 'deals') { const d = vnNow(); $('#vn-clock').textContent = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; const k = slotKey(); if (k !== tick.k) { tick.k = k; renderDeals(); } }
}
tick(); setInterval(tick, 1000);

/* ================= Golden-hour slots (deals page) + reminder nudge on any page ================= */
const SLOTS = [
  { id: 'sang', from: 7, to: 10, name: 'Sáng bừng', deal: 'Combo latte + croissant 69K', note: 'Tiết kiệm 11.000đ cho bữa sáng', icon: 'coffee', pid: 'sang' },
  { id: 'flash', get from() { return vByCode('FLASH19').from ?? 14; }, get to() { return vByCode('FLASH19').to ?? 16; }, name: 'Flash Sale', deal: 'Cà phê chỉ 19K', note: 'Mã FLASH19 · 1 ly cà phê mỗi đơn', icon: 'flame', code: 'FLASH19', pid: 'muoi' },
  { id: 'dem', get from() { return vByCode('DEMNEON').from ?? 20; }, get to() { return vByCode('DEMNEON').to ?? 22; }, name: 'Đêm Neon', deal: 'Ly thứ 2 giảm 50%', note: 'Mã DEMNEON · từ 2 ly nước', icon: 'star', code: 'DEMNEON' },
];
const slotState = (sl) => { const h = vnHour(); return h >= sl.to ? 'past' : h >= sl.from ? 'live' : 'next'; };
// A reminded slot that is live now gets a nudge the next time the site opens
// checked on open and every 30 s, so a page left open in another tab still reminds on time
const remindDue = () => { const due = SLOTS.find((sl) => S.remind.includes(sl.id) && slotState(sl) === 'live'); if (due) { S.remind = S.remind.filter((x) => x !== due.id); save(); toast(`${due.name} đang diễn ra: ${due.deal}`, ['Săn ngay', () => go('deals')]); notify(`LaCa · ${due.name} bắt đầu rồi`, due.deal); if (cur === 'deals') renderDeals(); } };
setTimeout(remindDue, 1500); setInterval(remindDue, 30000);
