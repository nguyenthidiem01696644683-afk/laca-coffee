/* Trang Menu */
'use strict';

/* ================= MENU PAGE ================= */
const M = { cat: 'all', q: '', sort: 'best', price: new Set(), flag: new Set(), view: S.menuView === 'board' ? 'board' : 'grid' };
const inPrice = { lt35: (p) => p < 35000, '35-50': (p) => p >= 35000 && p <= 50000, gt50: (p) => p > 50000 };
const matches = (p, skip) => (skip === 'cat' || M.cat === 'all' || p.cat === M.cat)
  && (!M.q || norm(p.name + ' ' + p.desc + ' ' + CAT_NAME[p.cat]).includes(norm(M.q)))
  && (skip === 'price' || !M.price.size || [...M.price].some((k) => inPrice[k](p.price)))
  && (skip === 'flag' || !M.flag.size || [...M.flag].every((f) => (p.flags || []).includes(f)));
$('#pills').innerHTML = CATS.map(([id, label, icon]) => `<button class="pill" type="button" data-cat="${id}" aria-pressed="${id === 'all'}">${ico(icon)}${label}<span class="pill__n" data-n="cat:${id}"></span></button>`).join('');
const SIGNATURE = { all: 'muoi', 'ca-phe': 'muoi', matcha: 'ube', tra: 'tralai', banh: 'mochi', combo: 'summer' }; // the product LaCa wants to push in each view
const spotHTML = (p) => `<article class="spot" data-phi="Ảnh : Thông tin = φ : 1">
  <a class="spot__photo" href="#${p.slug}" tabindex="-1" aria-hidden="true"><img src="${img(p.img)}" alt="" width="740" height="457"></a>
  <div class="spot__body">
    <span class="sticker tilt">Món chủ lực của LaCa</span>
    <h3 class="spot__name"><a href="#${p.slug}">${esc(p.name)}</a></h3>
    <div class="card__meta"><span class="rating">${ico('star')}${p.rating} (${p.reviews} đánh giá)</span><span class="card__sold">Đã bán ${p.sold.toLocaleString('vi-VN')}</span></div>
    <p class="spot__story">${esc(p.story || p.desc)}</p>
    <div class="spot__buy"><span class="price">${p.old ? `<s>${money(p.old)}</s>` : ''}${money(p.price)}</span>
      <div class="spot__cta"><button class="btn btn--go" type="button" data-spot-add="${p.id}"><span>Thêm vào giỏ</span>${ico('cart')}</button><button class="btn" type="button" data-add="${p.id}">Tuỳ chỉnh</button></div></div>
    ${p.drink ? '<span class="subtle">Mặc định: size Vừa · 50% đường · 50% đá</span>' : ''}
  </div>
</article>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-spot-add]'); if (b) addLine(b.dataset.spotAdd, BY[b.dataset.spotAdd].drink ? { size: 'M', sugar: '50% Đường', ice: '50% Đá', tops: [] } : {}, '', 1); });
const GROUP_DESC = { 'ca-phe': 'Robusta Đắk Lắk rang mộc, pha phin mỗi sáng.', matcha: 'Matcha Uji đánh tay, béo mà không gắt.', tra: 'Trà ủ lạnh 12 tiếng cùng trái cây tươi.', banh: 'Nướng mỗi ngày, hợp với ly nào cũng được.', combo: 'Ghép sẵn cho nhóm bạn, tiết kiệm hơn mua lẻ.' };
// Golden spiral: a 13 × 8 golden rectangle cut into squares 8 · 5 · 3 · 2 · 1 · 1; the last dish takes whatever golden rectangle is left.
// Odd groups run left → right, even groups are mirrored (right → left) so the page zig-zags.
const SPIRAL = [[1, 9, 1, 9], [9, 14, 1, 6], [11, 14, 6, 9], [9, 11, 7, 9], [9, 10, 6, 7], [10, 11, 6, 7]]; // [colStart, colEnd, rowStart, rowEnd]
const REST = [[1, 14, 1, 9], [9, 14, 1, 9], [9, 14, 6, 9], [9, 11, 6, 9], [9, 11, 6, 7], [10, 11, 6, 7]]; // rectangle left after k squares
const spTile = (p, k, area, flip) => { const [c0, c1, r0, r1] = area, big = k === 0, w = c1 - c0, h = r1 - r0;
  const size = big ? 'xl' : Math.min(w, h) >= 5 ? 'lg' : Math.min(w, h) >= 3 ? 'md' : 'sm';
  return `<article class="sp__t sp__t--${size}${w === 1 && h === 1 ? ' sp__t--one' : ''}${p.stock ? '' : ' is-out'}" style="grid-area:${r0} / ${flip ? 14 - c1 + 1 : c0} / ${r1} / ${flip ? 14 - c0 + 1 : c1}" data-cat="${p.cat}">
    <a class="sp__img" href="#${p.slug}" tabindex="-1" aria-hidden="true"><img src="${img(p.img)}" alt="" loading="lazy"></a>
    ${big ? '<span class="sticker tilt">Món chủ lực của LaCa</span>' : p.tag && size !== 'sm' ? `<span class="sticker tilt sticker--paper">${esc(p.tag)}</span>` : ''}
    ${size === 'sm' ? '' : `<button class="fav" type="button" data-fav="${p.id}" aria-pressed="${S.favs.includes(p.id)}" aria-label="Yêu thích ${esc(p.name)}">${ico('heart')}</button>`}
    <div class="sp__info">
      <h4 class="sp__name"><a href="#${p.slug}">${esc(p.name)}</a></h4>
      ${big || size === 'lg' ? `<div class="card__meta"><span class="rating">${ico('star')}${p.rating}${big ? ` (${p.reviews} đánh giá)` : ''}</span><span class="card__sold">Đã bán ${p.sold.toLocaleString('vi-VN')}</span></div>` : ''}
      ${big ? `<p class="sp__story">${esc(p.story || p.desc)}</p>` : ''}
      <div class="sp__buy"><span class="price">${p.old && size !== 'sm' ? `<s>${money(p.old)}</s>` : ''}${money(p.price)}</span>${!p.stock ? '<span class="sp__out">Tạm hết</span>'
        : big ? `<span class="sp__cta"><button class="btn btn--go" type="button" data-spot-add="${p.id}"><span>Thêm vào giỏ</span>${ico('cart')}</button><button class="btn" type="button" data-add="${p.id}">Tuỳ chỉnh</button></span>`
        : `<button class="btn btn--add" type="button" data-add="${p.id}" aria-label="Thêm ${esc(p.name)} vào giỏ">${size === 'sm' ? '+' : '+ Giỏ'}</button>`}</div>
    </div></article>`; };
const SPIRAL_SVG = (flip) => `<svg class="sp__spiral" viewBox="0 0 13 8" preserveAspectRatio="none" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M0 8 A8 8 0 0 1 8 0 A5 5 0 0 1 13 5 A3 3 0 0 1 10 8 A2 2 0 0 1 8 6 A1 1 0 0 1 9 5"/></svg>`;
const groupHTML = ({ id, name, items }, i) => {
  const sig = items.find((p) => p.id === SIGNATURE[id]) || items[0];
  const list = [sig, ...items.filter((p) => p !== sig).sort((a, b) => b.sold - a.sold)], n = Math.min(list.length, 6), flip = i % 2 === 1;
  const tiles = list.slice(0, n).map((p, k) => spTile(p, k, k === n - 1 ? REST[k] : SPIRAL[k], flip)).join('');
  return `<section class="mgroup" id="g-${id}" style="--cat:var(--c-${id})" aria-labelledby="gh-${id}">
    <header class="mgroup__head"><span class="mgroup__n">${String(i + 1).padStart(2, '0')}</span><div><h3 id="gh-${id}">${name}</h3><p>${GROUP_DESC[id] || ''}</p></div><span class="mgroup__count">${items.length} món</span></header>
    <div class="sp${flip ? ' sp--flip' : ''}" data-phi="Xoắn ốc vàng 13 × 8: ô 8 · 5 · 3 · 2 · 1">${tiles}${SPIRAL_SVG(flip)}</div>
    ${list.length > 6 ? `<div class="grid3">${list.slice(6).map(card).join('')}</div>` : ''}</section>`; };
const boardRow = (p) => `<li class="brow${p.stock ? '' : ' brow--out'}" style="--cat:var(--c-${p.cat})"><img src="${img(p.img)}" alt="" loading="lazy" width="44" height="44">
  <div class="brow__main"><a class="brow__name" href="#${p.slug}">${esc(p.name)}${p.id === SIGNATURE[p.cat] ? ' <span class="brow__star" title="Món chủ lực">★</span>' : ''}${isNew(p.id) ? ' <span class="brow__new">Mới</span>' : ''}</a><span class="brow__desc">${esc(p.desc)}</span></div>
  <span class="brow__dots" aria-hidden="true"></span><span class="brow__price">${p.old ? `<s>${money(p.old)}</s>` : ''}${money(p.price)}</span>
  ${p.stock ? `<button class="brow__add" type="button" data-add="${p.id}" aria-label="Thêm ${esc(p.name)} vào giỏ">+</button>` : '<span class="brow__soldout">Tạm hết</span>'}</li>`;
const boardGroup = ({ id, name, items }) => `<section class="board__group" id="b-${id}" style="--cat:var(--c-${id})"><h3 class="board__h"><i></i>${name}<span>${items.length} món</span></h3><ul class="board__list">${items.map(boardRow).join('')}</ul></section>`;
document.addEventListener('click', (e) => {
  const v = e.target.closest('.viewtoggle [data-view]'); if (v) { M.view = v.dataset.view; S.menuView = M.view; save(); renderMenu(); return; }
  const j = e.target.closest('[data-jump]'); if (j) { const t = $('#g-' + j.dataset.jump) || $('#b-' + j.dataset.jump); t?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
});
function renderMenu() {
  setTimeout(() => typeof autoCrumbs === 'function' && autoCrumbs(), 0);
  const list = P.filter((p) => matches(p)).sort((a, b) => M.sort === 'price-asc' ? a.price - b.price : M.sort === 'price-desc' ? b.price - a.price : M.sort === 'rating' ? b.rating - a.rating || b.sold - a.sold : b.sold - a.sold);
  // Signature spotlight: one core product per view, laid out φ : 1. Hidden while searching/filtering so results stay honest.
  const sp = !M.q && !M.price.size && !M.flag.size && list.length >= 3 ? list.find((p) => p.id === SIGNATURE[M.cat]) : null;
  // v15: unfiltered "Tất cả" reads like a café menu board — one chapter per category; filters/search fall back to a flat grid
  const grouped = M.cat === 'all' && !M.q && !M.price.size && !M.flag.size && M.sort === 'best', g = $('#grid');
  const groups = CATS.slice(1).map(([id, name]) => ({ id, name, items: list.filter((p) => p.cat === id) })).filter((x) => x.items.length);
  $('#spot').innerHTML = M.view === 'grid' && !grouped && sp ? spotHTML(sp) : '';
  if (M.view === 'board') { g.className = 'board' + (grouped ? ' board--groups' : ''); g.innerHTML = grouped ? groups.map(boardGroup).join('') : `<section class="board__group"><ul class="board__list">${list.map(boardRow).join('')}</ul></section>`; }
  else if (grouped) { g.className = 'mgroups'; g.innerHTML = groups.map(groupHTML).join(''); }
  else { g.className = 'grid3'; g.innerHTML = list.filter((p) => p !== sp).map(card).join(''); }
  sweepImgs();
  $$('.viewtoggle [data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === M.view));
  $('#empty').hidden = list.length > 0; $('#apply-n').textContent = list.length;
  const label = (name, v) => $(`input[name=${name}][value="${v}"]`).parentNode.firstChild.nextSibling.textContent.trim();
  const chips = [...(M.q ? [['q', '', `“${esc(M.q)}”`]] : []), ...[...M.price].map((v) => ['price', v, label('price', v)]), ...[...M.flag].map((v) => ['flag', v, label('flag', v)])];
  $('#results-bar').innerHTML = `<h2 class="results__count" id="results-h">${M.cat === 'all' ? 'Tất cả món' : CAT_NAME[M.cat]} <span>· ${list.length} món</span></h2>`
    + chips.map(([k, v, t]) => `<button class="chip" type="button" data-rm="${k}" data-v="${v}" aria-label="Bỏ lọc ${t}">${t}${ico('x')}</button>`).join('')
    + (chips.length > 1 ? '<button class="linkbtn" type="button" data-reset>Xoá tất cả</button>' : '');
  $$('[data-n]').forEach((el) => { const [k, v] = el.dataset.n.split(':'); el.textContent = P.filter((p) => matches(p, k) && (k === 'cat' ? v === 'all' || p.cat === v : k === 'price' ? inPrice[v](p.price) : (p.flags || []).includes(v))).length; });
  $$('#pills [data-cat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === M.cat));
  const n = M.price.size + M.flag.size; $('#filter-n').hidden = !n; $('#filter-n').textContent = n;
}
$('#pills').addEventListener('click', (e) => { const b = e.target.closest('.pill'); if (!b) return; M.cat = b.dataset.cat; renderMenu(); history.replaceState(null, '', M.cat === 'all' ? '#menu' : '#menu-' + M.cat); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); });
const setQ = (v) => { M.q = v.trim(); $('#q').value = v; $('#q-clear').hidden = !v; renderMenu(); };
$('#q').addEventListener('input', (e) => setQ(e.target.value));
$('#q-clear').addEventListener('click', () => { setQ(''); $('#q').focus(); });
$$('[data-q]').forEach((b) => b.addEventListener('click', () => { M.cat = 'all'; setQ(b.dataset.q); }));
const setSort = (v) => { M.sort = v; $('#sort').value = v; $('#sort-m').value = v; renderMenu(); };
$('#sort').addEventListener('change', (e) => setSort(e.target.value));
$('#sort-m').addEventListener('change', (e) => setSort(e.target.value));
$('#filters').addEventListener('change', (e) => { const i = e.target; if (i.type !== 'checkbox') return; M[i.name][i.checked ? 'add' : 'delete'](i.value); renderMenu(); });
function resetMenu() { M.cat = 'all'; M.price.clear(); M.flag.clear(); $$('#filters input[type=checkbox]').forEach((i) => { i.checked = false; }); setQ(''); }
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-reset]')) return resetMenu();
  const c = e.target.closest('[data-rm]'); if (!c) return;
  if (c.dataset.rm === 'q') return setQ('');
  M[c.dataset.rm].delete(c.dataset.v); $(`input[name=${c.dataset.rm}][value="${c.dataset.v}"]`).checked = false; renderMenu();
});
const sheetF = (on) => { $('#filters').classList.toggle('open', on); $('#filter-open').setAttribute('aria-expanded', on); document.body.style.overflow = on ? 'hidden' : ''; if (on) $('#filter-close').focus(); };
$('#filter-open').addEventListener('click', () => sheetF(true));
$('#filter-close').addEventListener('click', () => sheetF(false));
$('#filter-apply').addEventListener('click', () => { sheetF(false); $('#grid').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
// "Xem tất cả kết quả" from the header search on another page opens menu.html?q=…
const q0 = new URLSearchParams(location.search).get('q');
if (q0) setTimeout(() => { setQ(q0); $('#results-bar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);