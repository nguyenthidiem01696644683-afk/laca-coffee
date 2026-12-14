/* Tính tiền: tạm tính, phí giao, mã giảm giá */
'use strict';

/* ================= PRICING ================= */
const unit = (p, o = {}) => p.price + (p.drink ? (SIZE[o.size] || 0) + (o.tops || []).reduce((a, t) => a + TOP[t].p, 0) : 0);
const lineKey = (id, o, note) => [id, o.size || '', o.sugar || '', o.ice || '', (o.tops || []).slice().sort().join('+'), note || ''].join('|');
const oldUnit = (p, o = {}) => p.old ? p.old + unit(p, o) - p.price : 0;
const optText = (p, o) => p.drink ? [`Size ${SIZE_NAME[o.size] || o.size}`, o.sugar, o.ice, ...(o.tops || []).map((t) => '+ ' + TOP[t].n)] : [];
const vnNow = () => new Date(Date.now() + 7 * 3600e3); // Saigon clock, independent of the device time zone
const vnHour = () => { const d = vnNow(); return d.getUTCHours() + d.getUTCMinutes() / 60; };
const inWindow = (a, b) => { const h = vnHour(); return h >= a && h < b; };
const vByCode = (code) => VOUCHERS.find((v) => v.code === code) || {}; // from/to = golden-hour window set on the admin page
const MIN_ORDER = { NANG20: 99000, BOO31: 131000, LACA50K: 150000, FREESHIP: 80000, LUCKY5K: 30000, LUCKY10: 50000 };
const isNew = (id) => (BY[id]?.flags || []).includes('new');
function totals(lines = S.cart, code = S.voucher, ship = S.ship) {
  const sub = lines.reduce((a, l) => a + (BY[l.id] ? unit(BY[l.id], l.o) * l.qty : 0), 0); // món đã bị xoá (chưa kịp bỏ khỏi giỏ) không làm lỗi trang
  let fee = lines.length ? SHIP[ship].fee : 0, disc = 0, err = '';
  const V = code && VOUCHERS.find((v) => v.code === code);
  if (code && !V) err = `Mã “${code}” không tồn tại hoặc đã hết hạn`;
  else if (V?.from != null && !inWindow(V.from, V.to)) err = `${code} chỉ dùng trong khung ${V.from}h–${V.to}h`;
  else if (V?.ev && evStatus(EVENTS.find((e) => e.id === V.ev) || { tba: 1 }) !== 'live') err = `Mã ${code} chỉ dùng trong thời gian sự kiện ${EVENTS.find((e) => e.id === V.ev)?.name || ''}`.trim(); // event codes, also those made on the admin page
  else if (V && V.kind && V.kind !== 'special') { // codes made on the admin page (vouchers table)
    if (sub < V.min) err = `Cần thêm ${money(V.min - sub)} để dùng ${code}`;
    else if (V.kind === 'ship') !SHIP[ship].fee ? (err = ship === 'table' ? 'Đơn tại bàn không mất phí giao hàng' : 'Đơn tự đến lấy đã được miễn phí giao hàng') : (disc = fee);
    else disc = Math.min(V.kind === 'percent' ? Math.round((sub * V.amount) / 100) : V.amount, V.max || Infinity, sub);
  }
  else if (code) {
    if (code === 'LACA50K') sub >= 150000 ? (disc = 50000) : (err = `Cần thêm ${money(150000 - sub)} để dùng LACA50K`);
    else if (code === 'FREESHIP') !SHIP[ship].fee ? (err = ship === 'table' ? 'Đơn tại bàn không mất phí giao hàng' : 'Đơn tự đến lấy đã được miễn phí giao hàng') : sub >= 80000 ? (disc = fee) : (err = `Cần thêm ${money(80000 - sub)} để được free ship`);
    else if (code === 'LACANEON') { const m = lines.filter((l) => l.id === 'muoi'); m.length ? (disc = Math.round(m.reduce((a, l) => a + unit(BY[l.id], l.o) * l.qty, 0) * 0.2)) : (err = 'Mã chỉ áp dụng cho Cà Phê Muối Neon'); }
    else if (code === 'FLASH19') { const c = lines.filter((l) => BY[l.id].cat === 'ca-phe').map((l) => unit(BY[l.id], l.o)); !c.length ? (err = 'Cần 1 ly cà phê trong giỏ') : (disc = Math.max(0, Math.max(...c) - 19000)); }
    else if (code === 'DEMNEON') { const u = lines.filter((l) => BY[l.id].drink).flatMap((l) => Array(l.qty).fill(unit(BY[l.id], l.o))); u.length < 2 ? (err = 'Cần ít nhất 2 ly nước') : (disc = Math.round(Math.min(...u) / 2)); }
    else if (code === 'LY10') { const u = lines.filter((l) => BY[l.id].drink).map((l) => unit(BY[l.id], l.o)); (me()?.stamps || 0) < 9 ? (err = 'Cần đủ 9 dấu trên thẻ tích ly') : !u.length ? (err = 'Cần 1 ly nước trong giỏ') : (disc = Math.min(...u)); }
    else if (code === 'LUCKY5K') sub >= 30000 ? (disc = 5000) : (err = `Cần thêm ${money(30000 - sub)} để dùng LUCKY5K`);
    else if (code === 'LUCKY10') sub >= 50000 ? (disc = Math.min(15000, Math.round(sub * 0.1))) : (err = `Cần thêm ${money(50000 - sub)} để dùng LUCKY10`);
    else if (EV_CODES.some((v) => v.code === code)) {
      const v = EV_CODES.find((x) => x.code === code), e = EVENTS.find((x) => x.id === v.ev), cups = lines.filter((l) => BY[l.id].drink).flatMap((l) => Array(l.qty).fill(unit(BY[l.id], l.o))).sort((a, b) => a - b);
      if (evStatus(e) !== 'live') err = `Mã ${code} chỉ dùng trong sự kiện ${e.name}`;
      else if (v.store) err = 'Mã này dùng tại quán: đọc mã ở quầy';
      else if (code === 'NANG20') sub >= 99000 ? (disc = Math.min(40000, Math.round(sub * 0.2))) : (err = `Cần thêm ${money(99000 - sub)} để dùng NANG20`);
      else if (code === 'HOATANG') cups.length >= 2 ? (disc = 25000) : (err = 'Cần ít nhất 2 ly nước');
      else if (code === 'BOO31') sub >= 131000 ? (disc = 31000) : (err = `Cần thêm ${money(131000 - sub)} để dùng BOO31`);
      else if (code === 'TRICK3') cups.length >= 3 ? (disc = cups.slice(0, Math.floor(cups.length / 3)).reduce((a, b) => a + b, 0)) : (err = 'Cần ít nhất 3 ly nước');
    }
    else if (code === 'HELLOGENZ') { const u = lines.filter((l) => BY[l.id].drink).flatMap((l) => Array(l.qty).fill(unit(BY[l.id], l.o))); u.length >= 2 ? (disc = Math.min(...u)) : (err = 'Cần ít nhất 2 ly nước để mua 1 tặng 1'); }
  }
  // "Thử món mới −20%": one new item, bought alongside something the guest already knows (max 15K)
  const nw = lines.filter((l) => isNew(l.id)), trial = nw.length && lines.some((l) => !isNew(l.id)) ? Math.min(15000, Math.round(Math.min(...nw.map((l) => unit(BY[l.id], l.o))) * 0.2)) : 0;
  return { sub, fee, disc, trial, total: Math.max(0, sub + fee - disc - trial), err, count: lines.reduce((a, l) => a + l.qty, 0) };
}
// Self-check of the money path (runs once, logs only on failure).
(() => {
  const L = (id, size, qty, tops = []) => ({ id, o: { size, sugar: '100% Đường', ice: '100% Đá', tops }, qty });
  const t1 = totals([L('muoi', 'M', 2), L('tralai', 'L', 1)], 'LACA50K', 'fast'); // 2*45000 + 55000 = 145000 < 150000
  const t2 = totals([L('muoi', 'M', 2), L('tralai', 'L', 1)], 'HELLOGENZ', 'std'); // free cheapest = 45000
  const t3 = totals([L('muoi', 'S', 1, ['kemmuoi'])], 'LACANEON', 'fast'); // 49000*0.2 = 9800
  const ok = t1.sub === 145000 && t1.disc === 0 && t1.err && t2.disc === 45000 && t2.total === 145000 + 15000 - 45000 && t3.disc === 9800;
  if (!ok) console.error('LaCa pricing self-check failed', { t1, t2, t3 });
})();

SAMPLE_ORDERS.forEach((o) => Object.assign(o, totals(o.lines, '', 'fast'), { pay: 'momo', ship: 'fast', name: 'Minh Triết', phone: '0908 123 456', addr: ADDRS[0][3] }));
