/* Giỏ hàng */
'use strict';

/* ================= CART ================= */
function trialHTML(t) {
  if (t.trial) return `<p class="trial-ok">${ico('check')}Đã áp dụng ưu đãi thử món mới: −${money(t.trial)}. Không hợp gu? Đổi ly khác miễn phí.</p>`;
  if (S.cart.some((l) => isNew(l.id))) return '';
  const p = P.filter((q) => isNew(q.id) && q.stock && q.price < 60000).sort((a, b) => b.sold - a.sold)[0]; if (!p) return '';
  const u = unit(p, p.drink ? DEF_OPTS : {});
  return `<article class="trial" data-phi="Ảnh : Lời mời = 1 : φ"><img src="${img(p.img)}" alt="" loading="lazy">
    <div class="trial__body"><span class="sticker">Thử món mới −20%</span><b>${esc(p.name)}</b>
      <span class="trial__price"><span class="price">${money(u - Math.min(15000, Math.round(u * 0.2)))}</span><s>${money(u)}</s></span>
      <span class="subtle">Khi mua kèm đơn này · không hợp gu, đổi ly khác</span></div>
    <button class="btn btn--lime" type="button" data-trial="${p.id}">+ Thêm</button></article>`;
}
function renderCart() {
  const root = $('#cart-root');
  if (!S.cart.length) {
    root.innerHTML = `<div class="empty-state"><span class="bigmark">${ico('cart')}</span><h1>Giỏ đang trống trơn</h1><p>Chưa có ly nào trong giỏ. Ghé thực đơn chọn món, hoặc thử mấy món đang hot bên dưới.</p><a class="btn btn--dark" href="#menu">Khám phá menu${ico('arrow')}</a></div>
      <div class="section"><div class="rowhead"><h2>Đang hot tuần này</h2></div><div class="grid4">${['muoi', 'ube', 'tralai', 'bacxiu'].map((id) => card(BY[id])).join('')}</div></div>`;
    return bar('');
  }
  const t = totals(), over = cartOver();
  root.innerHTML = `${over.length ? `<div class="stock-warn" role="alert">${ico('alert')}<div><b>Có món vừa được khách khác đặt bớt.</b> ${over.map((x) => `${esc(x.p.name)}: ${x.p.stock ? `còn ${x.p.stock} ${unitWord(x.p)}` : 'đã hết'}, giỏ đang có ${x.have}`).join(' · ')}.</div><button class="btn btn--sm btn--dark" type="button" data-fit-stock>Giảm cho vừa</button></div>` : ''}<div class="cart-page__head"><h1 class="h-page">Giỏ hàng <span class="subtle" style="font-family:var(--font-body);font-size:16px;text-transform:none">· ${t.count} món</span></h1><a class="btn btn--sm" href="#menu">${ico('arrow-left')}Tiếp tục mua sắm</a></div><div class="cart-clear"><button class="linkbtn cart-clear__btn" type="button" data-clearcart>${ico('x')}Xoá tất cả món</button></div>
  <div class="cart-page" data-phi="Giỏ : Tóm tắt = φ : 1">
    <div class="citems">${S.cart.map((l, i) => { const p = BY[l.id], u = unit(p, l.o); return `<article class="citem" data-key="${esc(l.key)}">
      <a href="#${p.slug}" tabindex="-1"><img src="${img(p.img)}" alt="${esc(p.name)}" loading="lazy"></a>
      <div>
        <h2 class="citem__name"><a href="#${p.slug}">${esc(p.name)}</a></h2>
        ${p.drink ? `<div class="tags">${optText(p, l.o).map((x, j) => `<span class="tag${j === 0 ? ' tag--lime' : ''}">${esc(x)}</span>`).join('')}</div>` : `<div class="subtle" style="margin-top:4px">${CAT_NAME[p.cat]}</div>`}
        ${l.note ? `<p class="citem__note">“${esc(l.note)}”</p>` : ''}
        <div class="citem__actions">${p.drink ? `<button class="linkbtn linkbtn--ink" type="button" data-edit="${i}">Sửa tuỳ chọn</button>` : ''}<button class="linkbtn" type="button" data-remove="${i}" style="color:#C8106A">Xoá</button></div>
      </div>
      <div class="citem__right">
        <span class="price">${money(u * l.qty)}</span>
        ${l.qty > 1 ? `<span class="subtle">${money(u)} / món</span>` : ''}
        <div class="qty qty--sm"><button type="button" data-cq="${i}:-1" aria-label="Bớt 1 ${esc(p.name)}">−</button><output aria-live="polite">${l.qty}</output><button type="button" data-cq="${i}:1" aria-label="Thêm 1 ${esc(p.name)}"${l.qty >= 99 || stockLeft(l.id) <= 0 ? ' disabled' : ''}>+</button></div>
        ${stockNote(l, i)}
      </div></article>`; }).join('')}
      ${trialHTML(t)}
    </div>
    <aside class="summary" id="cart-summary">${summaryHTML({ cta: over.length ? `<button class="btn btn--go btn--block desk" type="button" data-fit-stock style="justify-content:space-between"><span>Giảm cho vừa tồn kho</span>${ico('arrow')}</button>` : `<a class="btn btn--go btn--block desk" href="#checkout" style="justify-content:space-between"><span>Tiến hành thanh toán</span>${ico('arrow')}</a>` })}</aside>
  </div>
  ${(() => { const up = ['flan', 'mochi', 'crois', 'pancake'].filter((id) => !S.cart.some((l) => l.id === id)).slice(0, 3); return up.length ? `<div class="section"><div class="rowhead"><h2>Thêm chút ngọt?</h2><span class="subtle">Hay được gọi kèm</span></div><div class="grid4">${up.map((id) => card(BY[id])).join('')}</div></div>` : ''; })()}`;
  bar(`<div class="mobile-bar__total">Tổng cộng<b>${money(t.total)}</b></div>${over.length ? `<button class="btn btn--go" type="button" data-fit-stock><span>Giảm cho vừa</span></button>` : `<a class="btn btn--go" href="#checkout"><span>Thanh toán</span>${ico('arrow')}</a>`}`);
}
// món trong giỏ nhiều hơn tồn kho hiện tại (khách khác vừa đặt, hoặc admin vừa sửa kho)
function cartOver() {
  const ids = [...new Set(S.cart.map((l) => l.id))];
  return ids.map((id) => ({ p: BY[id], have: inCart(id) })).filter((x) => x.p && x.have > (Number(x.p.stock) || 0));
}
// dòng nhắc dưới nút số lượng: chỉ hiện khi sắp hết hoặc đã chạm giới hạn
function stockNote(l, i) {
  const p = BY[l.id], stock = Number(p.stock) || 0, have = inCart(l.id);
  if (have > stock) return `<small class="qty-limit qty-limit--bad">${stock ? `Chỉ còn ${stock} ${unitWord(p)}` : 'Đã hết hàng'}</small>`;
  if (S.cart.findIndex((x) => x.id === l.id) !== i) return ''; // nhiều dòng cùng món: nhắc một lần
  if (have === stock) return `<small class="qty-limit">Đã lấy hết ${stock} ${unitWord(p)} còn lại</small>`;
  return stock - have <= 3 ? `<small class="qty-limit">Còn ${stock - have} ${unitWord(p)} nữa</small>` : '';
}
// giảm từ dòng thêm sau cùng cho tới khi vừa tồn kho; hết hẳn thì bỏ món
function fitStock() {
  const out = [];
  cartOver().forEach(({ p, have }) => {
    let extra = have - (Number(p.stock) || 0);
    for (let i = S.cart.length - 1; i >= 0 && extra > 0; i--) {
      const l = S.cart[i]; if (l.id !== p.id) continue;
      const cut = Math.min(l.qty, extra); l.qty -= cut; extra -= cut;
    }
    out.push(p.stock ? `${p.name} còn ${p.stock}` : `bỏ ${p.name}`);
  });
  S.cart = S.cart.filter((l) => l.qty > 0); save(); syncCartBadge(); renderCart();
  if (out.length) toast(`Đã chỉnh giỏ: ${out.join(', ')}.`);
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-fit-stock]')) fitStock(); });
$('#cart-root').addEventListener('click', (e) => {
  const tr = e.target.closest('[data-trial]'); if (tr) { addDefault(tr.dataset.trial); return renderCart(); }
  const q = e.target.closest('[data-cq]');
  if (q) { const [i, d] = q.dataset.cq.split(':').map(Number), l = S.cart[i]; if (l.qty + d < 1) return removeLine(i);
    if (d > 0 && stockLeft(l.id) <= 0) { const p = BY[l.id]; return toast(`${p.name} chỉ còn ${p.stock} ${unitWord(p)}, giỏ đã đủ rồi.`); }
    l.qty += d; save(); syncCartBadge(); return renderCart(); }
  const r = e.target.closest('[data-remove]'); if (r) return removeLine(+r.dataset.remove);
  const ed = e.target.closest('[data-edit]'); if (ed) { const i = +ed.dataset.edit; openDrawer(S.cart[i].id, { ...S.cart[i], index: i }); }
});
bindSummary($('#cart-root'), () => renderCart());
function removeLine(i) {
  const [l] = S.cart.splice(i, 1); save(); syncCartBadge(); renderCart();
  toast(`Đã xoá ${BY[l.id].name}`, ['Hoàn tác', () => { S.cart.splice(i, 0, l); save(); syncCartBadge(); renderCart(); }]);
}
