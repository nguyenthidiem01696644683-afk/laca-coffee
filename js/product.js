/* Trang chi tiết món */
'use strict';

/* ================= PRODUCT DETAIL ================= */
// The drink this guest already knows: their most-ordered non-new item, else the best seller of the same kind
function familiarFor(p) {
  const n = {}; allOrders().forEach((o) => o.lines.forEach((l) => { if (!isNew(l.id) && !!BY[l.id].drink === !!p.drink) n[l.id] = (n[l.id] || 0) + l.qty; }));
  const mine = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  return mine ? [BY[mine], true] : [P.filter((q) => !isNew(q.id) && q.cat === p.cat && q.id !== p.id).sort((a, b) => b.sold - a.sold)[0] || BY.muoi, false];
}
function newBoxHTML(p) {
  const [f, mine] = familiarFor(p), lvl = ['Không', 'Nhẹ', 'Vừa', 'Mạnh'];
  const cmp = (a, b, more, less) => (a > b ? more : a < b ? less : 'tương đương');
  const row = (label, a, b) => `<div class="nb__row"><span>${label}</span><div class="nb__bars"><i class="nb__new" style="width:${(a / 3) * 100}%"></i><i class="nb__old" style="width:${(b / 3) * 100}%"></i></div></div>`;
  return `<section class="newbox" aria-label="Món mới">
    <div class="newbox__head"><span class="sticker">Món mới</span><span class="newbox__perk">${ico('check')}Không hợp gu? Đổi ly khác miễn phí</span><span class="newbox__perk">${ico('star')}x2 dấu thẻ tích ly</span></div>
    <div class="newbox__cmp" data-phi="Nhãn : Thanh = 1 : φ">
      <p class="newbox__lead">So với <b>${esc(f.name)}</b>${mine ? ' (món bạn hay gọi)' : ''}: ${p.sweet === f.sweet ? 'độ ngọt tương đương' : p.sweet > f.sweet ? 'ngọt hơn' : 'ít ngọt hơn'}, ${p.drink ? `caffeine ${cmp(p.caf, f.caf, 'mạnh hơn', 'nhẹ hơn')}` : `${p.kcal > f.kcal ? 'đậm vị hơn' : 'nhẹ bụng hơn'}`}.</p>
      ${row('Độ ngọt', p.sweet, f.sweet)}${p.drink ? row('Caffeine', p.caf, f.caf) : ''}
      <div class="nb__legend"><span><i class="nb__new"></i>${esc(p.name)}</span><span><i class="nb__old"></i>${esc(f.name)}</span></div>
    </div>
  </section>`;
}
function renderProduct(id) {
  const p = BY[id]; if (!p) return go('404');
  document.title = `${p.name} · LaCa Coffee`;
  $('#pdp-crumbs').innerHTML = `<a href="#home">Trang chủ</a>${SEP}<a href="#menu">Menu</a>${SEP}<a href="#menu-${p.cat}">${CAT_NAME[p.cat]}</a>${SEP}<span aria-current="page">${esc(p.name)}</span>`;
  const gal = [p.img, ...(p.gal || [])];
  $('#pdp').innerHTML = `
    <div class="pdp__media">
      <div class="pdp__photo"><img id="pdp-img" src="${img(p.img)}" alt="${esc(p.name)}" width="600" height="480">${p.tag ? `<span class="sticker tilt${p.tagc ? ' sticker--paper' : ''}">${esc(p.tag)}</span>` : ''}<button class="fav" type="button" data-fav="${p.id}" aria-pressed="${S.favs.includes(p.id)}" aria-label="Yêu thích">${ico('heart')}</button></div>
      ${gal.length > 1 ? `<div class="thumbs" role="group" aria-label="Ảnh món">${gal.map((g, i) => `<button type="button" data-thumb="${g}" aria-pressed="${!i}" aria-label="Ảnh ${i + 1}"><img src="${img(g)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <form class="pdp__info" id="pdp-form" onsubmit="return false">
      <div class="stack" style="gap:var(--space-3)">
        <span class="sticker" style="justify-self:start">${CAT_NAME[p.cat]}</span>
        <h1 class="pdp__title">${esc(p.name)}</h1>
        <div class="pdp__meta"><span class="stars" aria-label="${p.rating} trên 5 sao">${stars(p.rating)}</span><a class="linkbtn linkbtn--ink" href="#reviews" data-tabjump="rev">${p.rating} · ${p.reviews} đánh giá</a><span class="subtle">Đã bán ${p.sold.toLocaleString('vi-VN')}</span></div>
        <div class="pdp__price"><span class="price" id="pdp-price"></span>${p.old ? '<s id="pdp-old"></s><span class="sticker sticker--orange" id="pdp-pct"></span>' : ''}</div>
        <p class="muted" style="font-size:16px">${esc(p.desc)}</p>
        <div class="pdp__facts"><span class="fact">${ico('coffee')}Caffeine: ${['Không', 'Nhẹ', 'Vừa', 'Mạnh'][p.caf]}</span><span class="fact">${ico('flame')}${p.kcal} kcal${p.drink ? ' (size S)' : ''}</span>${p.drink ? `<span class="fact">${ico('clock')}Pha trong 5 phút</span>` : ''}<span class="fact fact--stock${p.stock ? (p.stock <= 8 ? ' is-low' : '') : ' is-out'}">${ico(p.stock ? 'package' : 'alert')}${p.stock ? (p.stock <= 8 ? `Sắp hết · còn ${p.stock}` : 'Còn hàng') : 'Tạm hết hàng'}</span></div>
      </div>
      ${isNew(p.id) ? newBoxHTML(p) : ''}
      <hr class="pdp__rule">
      ${p.drink ? `<div class="d-options">${optsHTML(p, {}, 'pd')}</div>` : ''}
      <fieldset class="ogroup"><legend>Ghi chú cho barista<small>không bắt buộc</small></legend><textarea class="note" id="pd-note" maxlength="120" placeholder="VD: ít ngọt hơn chút, thêm ống hút giấy…"></textarea></fieldset>
      <hr class="pdp__rule">
      ${p.stock ? '' : `<div class="ship-note" role="status">${ico('alert')}Món này tạm hết hôm nay. LaCa sẽ pha lại vào sáng mai — xem các món cùng loại bên dưới nhé.</div>`}
      <div class="pdp__buy"${p.stock ? '' : ' hidden'}>
        <div class="qty"><button type="button" data-pq="-1" aria-label="Bớt 1">−</button><output id="pd-qty" aria-live="polite">1</output><button type="button" data-pq="1" aria-label="Thêm 1">+</button></div><small class="qty-limit" id="pd-limit" aria-live="polite"></small>
        <button class="btn" type="button" id="pd-add">Thêm vào giỏ</button>
        <button class="btn btn--go desk" type="button" data-buynow><span>Mua ngay</span><span data-pd-total></span></button>
      </div>
      <div class="trust"><span>${ico('truck')}Giao 30 phút nội thành</span><span>${ico('check')}Đổi món nếu pha sai</span><button class="linkbtn" type="button" data-cmp="${p.id}" aria-pressed="false">${ico('scale')} So sánh</button></div>
      <div>
        <div class="tabs" role="tablist" aria-label="Thông tin món">
          <button class="tab" role="tab" id="t-story" aria-controls="tp-story" aria-selected="true" type="button">Câu chuyện</button>
          <button class="tab" role="tab" id="t-ing" aria-controls="tp-ing" aria-selected="false" tabindex="-1" type="button">Thành phần</button>
          <button class="tab" role="tab" id="t-rev" aria-controls="tp-rev" aria-selected="false" tabindex="-1" type="button">Đánh giá (${p.reviews})</button>
        </div>
        <div class="tabpanel" role="tabpanel" id="tp-story" aria-labelledby="t-story"><p class="muted" style="font-size:15px;line-height:1.75">${esc(p.story)}</p></div>
        <div class="tabpanel" role="tabpanel" id="tp-ing" aria-labelledby="t-ing" hidden><ol class="ingredients">${p.ing.map((x, i) => `<li><b>${i + 1}</b><span style="padding-top:6px">${esc(x)}</span></li>`).join('')}</ol><p class="subtle" style="margin-top:12px">Có thể chứa sữa, đậu nành, gluten. Báo barista nếu bạn dị ứng.</p></div>
        <div class="tabpanel" role="tabpanel" id="tp-rev" aria-labelledby="t-rev" hidden>
          ${(cloud.reviews ? (cloud.reviews[p.id] || []).map((r) => [esc(r.author), r.stars, esc(r.body), esc(r.opt)]) : [['@kha.vy', 5, 'Đúng vị như quảng cáo, giao nhanh, đá chưa tan luôn.', 'Size M · 50% Đường'], ['@tuan.dev', 5, 'Uống một lần là ghiền, tuần nào cũng order.', 'Size L · 100% Đường'], ['@ngoc.an', 4, 'Ngon, hơi ngọt với mình, lần sau chọn 50% đường.', 'Size M · 100% Đường']]).map(([u, s, t, o]) => `<article class="review"><header><b>${u}</b><span class="verified">${ico('check')}Đã mua</span><span class="stars" aria-label="${s} sao">${stars(s)}</span></header><p>${t}</p>${o && (p.drink || cloud.reviews) ? `<span class="subtle">${o}</span>` : ''}</article>`).join('') || '<p class="muted">Món này chưa có đánh giá.</p>'}
        </div>
      </div>
    </form>`;
  $('#pdp-related').innerHTML = p.pair.map((x) => card(BY[x])).join('');
  const f = $('#pdp-form'); let qty = 1;
  const upd = () => { const o = readOpts(f, p, 'pd'), u = unit(p, o); $('#pdp-price').textContent = money(u); if (p.old) { const ou = oldUnit(p, o); $('#pdp-old').textContent = money(ou); $('#pdp-pct').textContent = `-${Math.round((1 - u / ou) * 100)}%`; } $('#pd-qty').textContent = qty; { const left = stockLeft(p.id), max = Math.max(1, Math.min(99, left)); $$('[data-pq="1"], [data-mq="1"]').forEach((b) => { b.disabled = qty >= max; }); const lim = $('#pd-limit'); if (lim) lim.textContent = p.stock && left <= 5 ? (left ? `Chỉ còn ${left} ${unitWord(p)}${inCart(p.id) ? ' (đã trừ phần trong giỏ)' : ''}` : 'Giỏ đã có hết số còn lại hôm nay') : ''; } $$('[data-pd-total]').forEach((x) => { x.textContent = money(u * qty); }); $$('[data-pq="-1"], [data-mq="-1"]').forEach((b) => { b.disabled = qty <= 1; }); };
  f.addEventListener('change', upd);
  f.addEventListener('click', (e) => { const b = e.target.closest('[data-pq]'); if (b) { qty = Math.min(Math.max(1, maxQty(p.id)), Math.max(1, qty + +b.dataset.pq)); upd(); } });
  const add = () => addLine(p.id, readOpts(f, p, 'pd'), $('#pd-note').value.trim(), qty);
  $('#pd-add').addEventListener('click', add);
  bar(p.stock ? `<div class="qty qty--sm"><button type="button" data-mq="-1" aria-label="Bớt 1">−</button><output aria-live="polite" data-mqv>1</output><button type="button" data-mq="1" aria-label="Thêm 1">+</button></div><button class="btn btn--go" type="button" data-buynow><span>Mua ngay</span><span data-pd-total></span></button>` : `<a class="btn btn--go" href="#menu-${p.cat}"><span>Tạm hết · Xem món cùng loại</span>${ico('arrow')}</a>`);
  $('#mobile-bar').onclick = (e) => { const b = e.target.closest('[data-mq]'); if (b) { qty = Math.min(Math.max(1, maxQty(p.id)), Math.max(1, qty + +b.dataset.mq)); $('[data-mqv]').textContent = qty; upd(); } };
  $$('[data-buynow]').forEach((b) => b.addEventListener('click', () => { if (!p.stock) return; add(); go('checkout'); }));
  setLD({ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.desc, image: new URL(img(p.img), location.href).href, category: CAT_NAME[p.cat], brand: { '@type': 'Brand', name: 'LaCa Coffee' }, aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviews }, offers: { '@type': 'Offer', priceCurrency: 'VND', price: p.price, availability: p.stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } });
  setDesc(`${p.name} — ${p.desc} Giá từ ${money(p.price)}, giao 30 phút tại TP.HCM.`);
  // tabs (arrow keys move between tabs)
  const tabs = $$('.tab', f), show = (t) => { tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; }); };
  tabs.forEach((t, i) => { t.addEventListener('click', () => show(t)); t.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; show(n); n.focus(); } }); });
  $('[data-tabjump]', f).addEventListener('click', (e) => { e.preventDefault(); show($('#t-rev')); $('#t-rev').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  $$('[data-thumb]').forEach((b) => b.addEventListener('click', () => { $('#pdp-img').src = img(b.dataset.thumb); $$('[data-thumb]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  upd(); syncCompare();
}
