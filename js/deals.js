/* Trang Ưu đãi: deal, mã giảm giá, quà */
'use strict';

/* ================= DEALS ================= */
/* ================= DEALS: "Chợ đêm Neon" ================= */
const slotKey = () => SLOTS.map(slotState).join();
const FLASH = { pid: 'muoi', quota: 100, price: 19000 };
const vDay = () => vnNow().toISOString().slice(0, 10);
const useCode = (code, note) => { S.voucher = code; save(); const t = totals(); toast(note || (t.err ? `Đã chọn mã ${code}. ${t.err}` : `Đã áp dụng ${code}: −${money(t.disc)}`), ['Xem giỏ', () => go('cart')]); };

function renderDeals() {
  const flash = SLOTS[1], live = slotState(flash) === 'live', p = BY[FLASH.pid], sold = Math.max(0, Math.min(FLASH.quota, FLASH.quota - p.stock)), full = unit(p, DEF_OPTS);
  $('#dh-status').innerHTML = live ? '<span class="live-dot"></span>Flash Sale đang diễn ra' : `Flash Sale mỗi ngày ${flash.from}h – ${flash.to}h`;
  $('#flash-deal').innerHTML = `<div class="dhero__photo"><img src="${img(p.img)}" alt="${esc(p.name)}" width="600" height="371"><span class="sticker tilt">${live ? 'Đang cháy 🔥' : 'Sắp mở bán'}</span></div>
    <div class="dhero__info"><h2 class="dhero__name"><a href="#${p.slug}">${esc(p.name)}</a></h2>
      <div class="dhero__price"><span class="price">${money(FLASH.price)}</span><s>${money(full)}</s><span class="badge badge--making">−${Math.round((1 - FLASH.price / full) * 100)}%</span></div>
      <div class="sold" aria-label="Đã bán ${sold} trên ${FLASH.quota} ly"><div class="sold__bar"><i style="width:${sold}%"></i></div><span>Đã bán <b>${sold}/${FLASH.quota}</b> ly</span></div>
      ${live ? `<button class="btn btn--go btn--block" type="button" data-flash><span>Mua ngay ${money(FLASH.price)}</span>${ico('cart')}</button>`
        : `<button class="btn btn--block" type="button" data-remind="flash" aria-pressed="${S.remind.includes('flash')}">${S.remind.includes('flash') ? `✓ Sẽ nhắc khi bạn mở LaCa lúc ${flash.from}h` : `Nhắc tôi lúc ${pad(flash.from)}:00`}</button>`}
      <span class="subtle">Size Vừa · 50% đường · 50% đá · mã FLASH19 tự áp dụng</span></div>`;
  $('#slots').innerHTML = SLOTS.map((sl) => { const st = slotState(sl), on = S.remind.includes(sl.id);
    return `<li class="slot slot--${st}"${st === 'live' ? ' aria-current="true"' : ''}>
      <div class="slot__time">${ico(sl.icon)}<b>${sl.from}h – ${sl.to}h</b><span class="slot__badge">${st === 'live' ? 'Đang diễn ra' : st === 'past' ? 'Đã kết thúc' : 'Sắp tới'}</span></div>
      <h3>${sl.name}</h3><p class="slot__deal">${sl.deal}</p><p class="slot__note">${sl.note}</p>
      ${st === 'live' ? `<button class="btn btn--lime" type="button" data-slot="${sl.id}">Săn ngay</button>` : st === 'next' ? `<button class="btn btn--ghost" type="button" data-remind="${sl.id}" aria-pressed="${on}">${on ? '✓ Đã hẹn' : 'Nhắc tôi'}</button>` : '<span class="slot__again">Quay lại ngày mai</span>'}
    </li>`; }).join('');
  // Smart vouchers: rank by what they save on the current cart
  const t0 = totals(S.cart, ''), rows = VOUCHERS.filter((v) => !v.hidden).map((v) => ({ v, t: totals(S.cart, v.code) })).map((r) => ({ ...r, ok: S.cart.length && !r.t.err && r.t.disc > 0 }));
  rows.sort((a, b) => (b.ok - a.ok) || (b.t.disc - a.t.disc));
  const best = rows.find((r) => r.ok);
  $('#vsum').textContent = !S.cart.length ? 'Giỏ đang trống · thêm món để LaCa tính mã hời nhất' : best ? `Mã hời nhất cho giỏ ${money(t0.sub)}: ${best.v.code} (−${money(best.t.disc)})` : 'Chưa có mã nào dùng được cho giỏ hiện tại';
  $('#deal-vouchers').innerHTML = rows.map(({ v, t, ok }) => {
    const saved = S.saved.includes(v.code), inUse = S.voucher === v.code, min = v.min ?? MIN_ORDER[v.code], gap = min ? min - t0.sub : 0;
    const fill = S.cart.length && gap > 0 ? P.filter((p) => p.stock && unit(p, p.drink ? DEF_OPTS : {}) >= gap).sort((a, b) => a.price - b.price)[0] : null;
    const status = !S.cart.length ? `<span class="subtle">HSD: ${v.exp}</span>`
      : ok ? `<span class="vsave">Tiết kiệm −${money(t.disc)} cho giỏ này</span>`
      : gap > 0 ? `<div class="sold sold--sm"><div class="sold__bar"><i style="width:${Math.round((t0.sub / min) * 100)}%"></i></div><span>Thêm <b>${money(gap)}</b> nữa để dùng</span></div>${fill ? `<button class="linkbtn linkbtn--ink" type="button" data-fillgap="${fill.id}">+ Thêm ${esc(fill.name)} (${money(unit(fill, fill.drink ? DEF_OPTS : {}))})</button>` : ''}`
      : `<span class="subtle">${t.err}</span>`;
    return `<article class="voucher ticket${v.c ? ' voucher--' + v.c : ''}${ok && v === best.v ? ' ticket--best' : ''}">${ok && v === best.v ? '<span class="ticket__flag">Hời nhất</span>' : ''}
      <div class="voucher__stub"><span class="voucher__value">${v.value}</span><span class="voucher__code">${v.code}</span></div>
      <div class="voucher__body"><b>${v.cond}</b>${status}
        <div class="ticket__cta">${ok ? `<button class="btn btn--go" type="button" data-usev="${v.code}"${inUse ? ' disabled' : ''}>${inUse ? '✓ Đang dùng' : 'Dùng mã'}</button>` : ''}<button class="btn" type="button" data-save="${v.code}"${saved ? ' data-saved aria-pressed="true"' : ' aria-pressed="false"'}>${saved ? '✓ Đã lưu' : 'Lưu mã'}</button></div></div></article>`;
  }).join('');
  renderStamp(); renderLucky(); setTimeout(() => { if (typeof renderEvx === 'function') renderEvx(); }, 0); // keep the event codes' buttons in sync
}
function renderStamp() {
  const u = me(), n = u ? Math.min(9, u.stamps ?? (u.demo ? 7 : 0)) : 0;
  $('#stamp').innerHTML = `<div class="rowhead" style="margin:0"><h2 class="h-block">Thẻ tích ly · uống 9 tặng 1</h2>${u ? `<b class="stamp__count">${n}/9</b>` : ''}</div>
    <ol class="stamps${u ? '' : ' stamps--locked'}" aria-label="${u ? `Đã có ${n} trên 9 dấu` : 'Thẻ tích ly'}">${Array.from({ length: 10 }, (_, k) => `<li class="${k === 9 ? 'stamp--gift' : k < n ? 'stamp--on' : ''}">${k === 9 ? ico('gift') : k < n ? ico('coffee') : k + 1}</li>`).join('')}</ol>
    ${!u ? `<p class="muted">Mỗi ly nước trong đơn = 1 dấu, <b>món mới x2 dấu</b>. Đủ 9 dấu, ly tiếp theo miễn phí.</p><div><button class="btn btn--go" type="button" data-open-login><span>Đăng nhập để bắt đầu tích ly</span>${ico('arrow')}</button></div>`
      : n >= 9 ? `<p><b>Đủ 9 dấu rồi! 🎉</b> Ly nước tiếp theo của bạn miễn phí.</p><div><button class="btn btn--go" type="button" data-usev="LY10"><span>Dùng quà cho đơn này</span>${ico('gift')}</button></div>`
      : `<p class="muted">Còn <b>${9 - n} ly</b> nữa là có ly miễn phí. Mỗi ly = 1 dấu, <b>món mới x2 dấu</b>, tự cộng khi đặt hàng.</p>`}`;
}
function renderLucky() {
  const L = S.lucky && S.lucky.day === vDay() ? S.lucky : null, v = L && VOUCHERS.find((x) => x.code === L.code);
  $('#lucky').innerHTML = `<h2 class="h-block">Lắc ly may mắn</h2>
    <div class="lucky__stage"><img class="lucky__cup" src="img/latte-muoi.webp" alt="" width="200" height="200">${v ? `<div class="lucky__prize" role="status"><span class="voucher__value">${v.value}</span><b>${v.code}</b><span>${v.cond}</span></div>` : ''}</div>
    ${v ? `<div class="ticket__cta"><button class="btn btn--go" type="button" data-usev="${v.code}">Dùng ngay</button></div><p class="subtle">Lượt tiếp theo mở lại vào ngày mai.${me() ? ' Mã đã vào Kho voucher.' : ''}</p>`
      : `<button class="btn btn--go btn--block" type="button" data-shake><span>Lắc ly</span>${ico('shuffle')}</button><p class="subtle">Lượt nào cũng trúng mã giảm giá · 1 lượt mỗi ngày.</p>`}`;
}
$('[data-page="deals"]').addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('[data-flash]')) { addDefault(FLASH.pid); useCode('FLASH19', `Đã thêm ${BY[FLASH.pid].name} giá ${money(FLASH.price)} (mã FLASH19)`); return renderDeals(); }
  const sl = t.closest('[data-slot]'); if (sl) { const x = SLOTS.find((s) => s.id === sl.dataset.slot); if (x.pid) addDefault(x.pid); if (x.code) useCode(x.code); else toast(`Đã thêm ${BY[x.pid].name}`, ['Xem giỏ', () => go('cart')]); return renderDeals(); }
  const rm = t.closest('[data-remind]'); if (rm) { const id = rm.dataset.remind; S.remind = S.remind.includes(id) ? S.remind.filter((x) => x !== id) : [...S.remind, id]; save(); renderDeals(); if (S.remind.includes(id)) { askNotify(); toast(`Đã hẹn. Tới giờ ${SLOTS.find((s) => s.id === id).name}, LaCa báo ngay nếu web đang mở, hoặc khi bạn mở web lần tới.`); } return; }
  const uv = t.closest('[data-usev]'); if (uv) { useCode(uv.dataset.usev); return renderDeals(); }
  const fg = t.closest('[data-fillgap]'); if (fg) { addDefault(fg.dataset.fillgap); return renderDeals(); }
  if (t.closest('[data-open-login]')) return openAuth('login', { reason: 'Đăng nhập để tích dấu cho mỗi ly bạn mua.', after: () => renderDeals() });
  const sv = t.closest('[data-save]'); if (sv) { const c = sv.dataset.save; if (!me()) return openAuth('voucher', { code: c, after: () => { if (!S.saved.includes(c)) S.saved = [...S.saved, c]; save(); renderDeals(); toast(`Đã lưu mã ${c} vào Kho voucher`); } }); S.saved = S.saved.includes(c) ? S.saved.filter((x) => x !== c) : [...S.saved, c]; save(); renderDeals(); toast(S.saved.includes(c) ? `Đã lưu mã ${c} vào Kho voucher` : `Đã bỏ lưu ${c}`); return; }
  const sh = t.closest('[data-shake]'); if (sh) {
    sh.disabled = true; $('.lucky__cup').classList.add('is-shaking'); sh.querySelector('span').textContent = 'Đang lắc…';
    setTimeout(() => { const pool = ['LUCKY5K', 'LUCKY10', 'FREESHIP'], code = pool[Math.floor(Math.random() * pool.length)]; S.lucky = { day: vDay(), code }; if (me() && !S.saved.includes(code)) S.saved = [...S.saved, code]; save(); renderLucky(); toast(`Bạn trúng mã ${code}!`); }, 1200);
  }
});
$$('[data-stars]').forEach((s) => { s.innerHTML = stars(+s.dataset.stars); });
