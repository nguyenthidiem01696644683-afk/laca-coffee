/* Trang quản trị: tổng quan + thêm / sửa / xoá sản phẩm, đơn hàng, voucher, khách hàng, đánh giá (lưu trên Supabase) */
'use strict';

/* ================= ADMIN ================= */
const itemsText = (lines) => (BY[lines[0]?.id]?.name || lines[0]?.id || '') + ' × ' + (lines[0]?.qty || 1) + (lines.length > 1 ? ` +${lines.length - 1}` : '');
// real numbers from Supabase (cloud.adminOrders: the last 7 days) when an admin is signed in there, sample numbers otherwise
function adminData() {
  const A = cloud.adminOrders;
  if (!A) {
    const live = S.orders.length;
    return { real: false, live, rev: [9.8, 12.4, 11.1, 13.6, 10.9, 16.2, 14.85 + S.orders.reduce((a, o) => a + o.total, 0) / 1e6], days: ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Hôm nay'], ordersToday: 324 + live, customers: '+182',
      rows: [...S.orders.map((o) => [o.id, o.time, itemsText(o.lines), o.total, 'new']), ['LACA-99281', '14:24', 'Cà Phê Muối Neon × 2', 78000, 'shipping'], ['LACA-99280', '14:15', 'Trà Lài Dâu Neon × 1', 45000, 'done'], ['LACA-99279', '13:50', 'Matcha Ube Clouds × 1', 49000, 'cancel'], ['LACA-99278', '13:42', 'Bạc Xỉu Sữa Dừa × 3', 105000, 'done']].slice(0, 6) };
  }
  const dayKey = (d) => new Date(d).toDateString(), keys = Array.from({ length: 7 }, (_, k) => new Date(Date.now() - (6 - k) * 864e5)), sold = A.filter((o) => o.status !== 'cancel');
  const rev = keys.map((d) => sold.filter((o) => dayKey(o.created_at) === d.toDateString()).reduce((a, o) => a + o.total, 0) / 1e6), today = A.filter((o) => dayKey(o.created_at) === new Date().toDateString());
  return { real: true, live: today.length, rev, days: keys.map((d, k) => (k === 6 ? 'Hôm nay' : d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' }))), ordersToday: today.length, customers: new Set(today.map((o) => o.phone)).size,
    rows: A.slice(0, 8).map((o) => [o.id, new Date(o.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }), itemsText(o.items || []), o.total, STATUS[o.status] ? o.status : 'new']) };
}
let admTab = ''; // '' = tổng quan, hoặc một khoá của ADM
function renderAdmin(tab = admTab) {
  admTab = ADM[tab] ? tab : '';
  $$('.anav [data-tab]').forEach((a) => a.toggleAttribute('aria-current', a.dataset.tab === admTab));
  if (admTab) return renderAdmTable();
  if (cloud.uid && !cloud.adminOrders) cloud.loadAdmin(); // re-renders when the orders arrive
  const D = adminData(), live = D.live, rev = D.rev, days = D.days, rows = D.rows, max = Math.max(20, Math.ceil(Math.max(...rev) / 5) * 5);
  $('#adm-new').textContent = live || ''; $('#adm-new').hidden = !live;
  $('#admin-root').innerHTML = `
    <div class="admin__head"><div><h1>Quản trị tổng quan</h1><p class="muted">Chào mừng trở lại, chủ cửa hàng LaCa Coffee.</p></div><span class="fact">${ico('clock')}Hôm nay: ${new Date().toLocaleDateString('vi-VN')}</span></div>
    <div class="kpis">
      <div class="kpi"><span class="kpi__label">Doanh thu hôm nay</span><span class="kpi__value">${money(rev[6] * 1e6)}</span><span class="kpi__delta">${D.real ? `${ico('trend')}Từ đơn thật trên Supabase` : `${ico('trend')}+12,5% so với tuần trước`}</span></div>
      <div class="kpi"><span class="kpi__label">${D.real ? 'Đơn hôm nay' : 'Đơn hàng mới'}</span><span class="kpi__value">${D.ordersToday} đơn</span><span class="kpi__delta">${D.real ? 'Kể cả đơn đã huỷ' : `${ico('trend')}+8,3%`}</span></div>
      <div class="kpi"><span class="kpi__label">Tồn kho nguyên liệu</span><span class="kpi__value">Cảnh báo thấp</span><span class="kpi__delta kpi__delta--warn">${ico('alert')}2 mục cần nhập</span></div>
      <div class="kpi"><span class="kpi__label">${D.real ? 'Khách đặt hôm nay' : 'Khách hàng mới'}</span><span class="kpi__value">${D.customers}</span><span class="kpi__delta">${D.real ? 'Tính theo số điện thoại' : `${ico('trend')}+15%`}</span></div>
    </div>
    <div class="admin__row">
      <section class="panel" aria-labelledby="rev-h"><div class="rowhead" style="margin-bottom:var(--space-3)"><h2 class="h-block" id="rev-h">Doanh thu 7 ngày</h2><span class="subtle">Triệu đồng · ${D.real ? 'đơn thật, không tính đơn huỷ' : 'số liệu mẫu'}</span></div>
        <div class="chart" role="img" aria-label="Doanh thu 7 ngày, cao nhất ${Math.max(...rev).toFixed(1)} triệu">${rev.map((v, k) => `<div class="bar${k === 6 ? ' bar--today' : ''}" tabindex="0" style="--h:${(v / max) * 100}%" aria-label="${days[k]}: ${v.toFixed(1)} triệu"><span class="bar__v">${v.toFixed(1).replace('.', ',')}tr</span><i style="height:${(v / max) * 100}%"></i></div>`).join('')}</div>
        <div class="chart__x">${days.map((d) => `<span>${d}</span>`).join('')}</div>
        <details style="margin-top:var(--space-3)"><summary class="subtle" style="cursor:pointer">Xem dạng bảng</summary><table class="table" style="min-width:0;margin-top:8px"><tbody>${rev.map((v, k) => `<tr><td>${days[k]}</td><td class="r">${v.toFixed(2).replace('.', ',')} triệu</td></tr>`).join('')}</tbody></table></details>
      </section>
      <section class="panel stack" aria-labelledby="al-h"><h2 class="h-block" id="al-h">Cảnh báo nguyên liệu</h2>
        <div class="alerts"><div class="alert alert--crit"><div><b>Hạt Robusta Đắk Lắk</b>Còn 5kg · dùng ~3kg/ngày</div><span class="badge badge--new">Nhập gấp</span></div><div class="alert alert--warn"><div><b>Kem muối tươi</b>Còn 2 lít</div><span class="badge badge--new">Pha thêm</span></div></div>
        <p class="subtle">Tự động cảnh báo khi dưới 2 ngày sử dụng.</p>
      </section>
    </div>
    <section class="panel" aria-labelledby="ord-h"><div class="rowhead" style="margin-bottom:var(--space-3)"><h2 class="h-block" id="ord-h">Đơn hàng vừa phát sinh</h2><span class="subtle">${D.real ? 'Đơn thật trên Supabase · 8 đơn gần nhất' : live ? `${live} đơn mới từ cửa hàng online` : 'Số liệu mẫu (chưa đăng nhập tài khoản quản lý trên Supabase)'}</span></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Mã đơn</th><th>Giờ</th><th>Món</th><th class="r">Tổng</th><th>Trạng thái</th></tr></thead><tbody>${rows.map(([id, t, it, tot, st]) => `<tr><td><b>#${id}</b></td><td class="subtle">${t}</td><td>${esc(it)}</td><td class="r"><b>${money(tot)}</b></td><td><span class="badge badge--${STATUS[st][1]}">${STATUS[st][0]}</span></td></tr>`).join('')}</tbody></table></div>
    </section>`;
}

/* ================= THÊM / SỬA / XOÁ ================= */
// field: [cột, nhãn, kiểu, tuỳ chọn]; kiểu: text | number | select | textarea | check | password | items
const ADM_CATS = CATS.filter(([id]) => id !== 'all').map(([id, n]) => [id, n]);
const ADM_STATUS = ['confirmed', 'making', 'shipping', 'delivery_failed', 'done', 'completed', 'cancel'].map((k) => [k, STATUS[k][0]]);
// Đơn có báo lỗi / hoàn tiền: cột Trạng thái hiện theo tiền hoàn ("Đã hoàn tiền"…) thay cho "Đã giao" / "Đã huỷ"
const admRefundState = (r) => {
  const rf = r.refunds || [], rr = r.return_requests || [];
  if (r.payment_status === 'REFUNDED') return ['Đã hoàn tiền', 'done'];
  if (rf.some((x) => x.status === 'PENDING') || rr.some((x) => x.status === 'APPROVED')) return ['Chờ hoàn tiền', 'making'];
  if (rr.some((x) => x.status === 'REQUESTED')) return ['Khách báo lỗi · chờ duyệt', 'new'];
  if (r.payment_status === 'PARTIALLY_REFUNDED') return ['Đã hoàn một phần', 'making'];
  return null;
};
const admBadge = (on, yes, no) => `<span class="badge badge--${on ? 'done' : 'cancel'}">${on ? yes : no}</span>`;
const admDay = (d) => String(d).split('-').reverse().join('/'); // 2026-10-25 → 25/10/2026
const admDate = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const ADM = {
  products: { title: 'Sản phẩm', one: 'món', table: 'products', key: 'id', order: 'cat', note: 'Món trên menu của khách. Tắt "Đang bán" thì món hiện "Hết hàng"; xoá thì món biến mất khỏi menu.',
    cols: [['Món', (r) => `<div class="adm-item"><img src="${esc(img(r.img || 'paper'))}" alt="" loading="lazy"><div><b>${esc(r.name)}</b><span class="subtle">${esc(r.id)}</span></div></div>`], ['Danh mục', (r) => CAT_NAME[r.cat] || esc(r.cat)], ['Giá', (r) => `<b>${money(r.price)}</b>${r.old ? `<br><s class="subtle">${money(r.old)}</s>` : ''}`, 'r'], ['Tồn kho', (r) => r.stock, 'r'], ['Trạng thái', (r) => admBadge(r.active, 'Đang bán', 'Đã ẩn')]],
    fields: [['id', 'Mã món (chữ thường không dấu, ví dụ: tra-dao)', 'text', { req: 1, pattern: '[a-z0-9\\-]{2,30}', newOnly: 1, hint: 'Mã món chỉ gồm chữ thường không dấu, số và dấu gạch ngang, dài 2–30 ký tự (ví dụ: tra-dao).' }], ['name', 'Tên món', 'text', { req: 1 }], ['cat', 'Danh mục', 'select', { opts: ADM_CATS }], ['price', 'Giá bán (đ)', 'number', { req: 1 }], ['old', 'Giá gốc trước giảm (đ), bỏ trống nếu không giảm', 'number'], ['stock', 'Tồn kho', 'number', { req: 1 }], ['img', 'Ảnh: bấm "Chọn ảnh từ máy" để tải ảnh lên, hoặc gõ tên ảnh trong thư mục img / dán link', 'text', { list: 'adm-imgs', pick: 1 }], ['tag', 'Nhãn trên thẻ món (Mới, Bán chạy…)', 'text'],
['is_drink', 'Là đồ uống (có size và topping)', 'check'],
['is_new', 'Là sản phẩm mới (được xét khuyến mãi món mới)', 'check'],
['description', 'Mô tả', 'textarea'],
['active', 'Đang bán', 'check', { def: true }]],
    after: () => cloud.loadProducts() },
  orders: { title: 'Đơn hàng', one: 'đơn', table: 'orders', key: 'id', order: 'created_at', select: '*, refunds(status), return_requests!return_requests_order_id_fkey(status)', note: 'Đơn khách đặt trên web và đơn tạo tại quầy. Đổi trạng thái ở đây thì khách thấy ngay trong "Đơn hàng của tôi".',
    cols: [['Mã đơn', (r) => `<b>#${esc(r.id)}</b><br><span class="subtle">${admDate(r.created_at)}</span>${r.exchange_of ? `<br><span class="badge badge--making">Làm lại cho #${esc(r.exchange_of)}</span>` : ''}`], ['Khách', (r) => `${esc(r.name)}<br><span class="subtle">${esc(r.phone)}</span>${r.table_no ? ` <span class="badge badge--new">Bàn ${esc(r.table_no)}</span>` : ''}`], ['Món', (r) => esc(itemsText(r.items || []))], ['Tổng', (r) => `<b>${money(r.total)}</b>`, 'r'], ['Trạng thái', (r) => { const rs = admRefundState(r); return `${rs ? `<span class="badge badge--${rs[1]}">${rs[0]}</span>${r.status === 'cancel' ? '<br><span class="subtle">Đơn đã huỷ</span>' : ''}` : `<span class="badge badge--${STATUS[r.status][1]}">${STATUS[r.status][0]}</span>`}${r.status === 'delivery_failed' && r.delivery_note ? `<br><span class="subtle">${esc(r.delivery_note)}</span>` : ''}${!rs && r.payment_status && r.payment_status !== 'NOT_APPLICABLE' ? `<br><span class="subtle">${ADM_PAY[r.payment_status] || r.payment_status}</span>` : ''}${r.payment_note ? `<br><span class="subtle" title="${esc(r.payment_note)}">⚠ ${esc(r.payment_note.slice(0, 40))}…</span>` : ''}`; }], ['Giao hàng', admShipCell]],
    fields: [['items', 'Món', 'items', { newOnly: 1 }], ['name', 'Tên khách', 'text', { req: 1 }], ['phone', 'Số điện thoại', 'text', { req: 1 }], ['address', 'Địa chỉ giao', 'text'], ['table_no', 'Số bàn (khách ngồi tại quán, để trống nếu giao)', 'text', { newOnly: 1, pattern: '[0-9]{1,3}', hint: 'Số bàn chỉ gồm 1–3 chữ số, ví dụ: 5.' }], ['ship', 'Hình thức nhận', 'select', { newOnly: 1, opts: Object.entries(SHIP).map(([k, v]) => [k, v.name]) }], ['pay', 'Thanh toán', 'select', { newOnly: 1, opts: Object.entries(PAY).filter(([k]) => k !== 'exchange').map(([k, v]) => [k, v[0]]) }], ['status', 'Trạng thái', 'select', { opts: ADM_STATUS }]],
    // đơn tại quầy: tính tiền bằng đúng hàm của trang khách, không tự áp ưu đãi
    prep: (row) => { const t = totals(row.items, '', row.ship); if (!row.items.length) throw new Error('Chọn ít nhất 1 món'); return { ...row, table_no: row.table_no || null, ship: row.table_no ? 'table' : row.ship, id: 'LACA-' + String(Math.floor(10000 + Math.random() * 89999)), sub: t.sub, fee: t.fee, disc: 0, total: t.sub + t.fee }; }, // shortcut: món nước luôn tính size M, chưa chọn size/topping; cần thì thêm ô chọn vào admLine
    after: () => { cloud.adminOrders = null; },
    // nút theo máy trạng thái (supabase/olm-level3.sql): giao không thành công → giao lại / huỷ; đã giao → hoàn tất
    actions: (r) => `${admIsDelivery(r) && (r.shipper_id || ['shipping', 'delivery_failed', 'done'].includes(r.status)) ? `<button class="btn btn--sm btn--lime" type="button" data-adm-act="track" data-id="${esc(r.id)}">Theo dõi</button>` : ''}${r.shipper_id && ['confirmed', 'making', 'delivery_failed'].includes(r.status) ? `<button class="btn btn--sm" type="button" data-adm-act="unship" data-id="${esc(r.id)}">Gỡ tài xế</button>` : ''}${r.shipper_id && r.status === 'shipping' ? '<span class="subtle adm-drv-only">Tài xế đang cập nhật</span>' : ''}${(r.shipper_id ? { delivery_failed: [['drop', 'Huỷ đơn']], done: admRefundState(r) ? [] : [['complete', 'Hoàn tất']] } : { shipping: [['failed', 'Giao thất bại']], delivery_failed: [['reship', 'Giao lại'], ['drop', 'Huỷ đơn']], done: admRefundState(r) ? [] : [['complete', 'Hoàn tất']] })[r.status]?.map(([a, t]) => `<button class="btn btn--sm${a === 'drop' ? '' : ' btn--dark'}" type="button" data-adm-act="${a}" data-id="${esc(r.id)}">${t}</button>`).join('') || ''}<button class="btn btn--sm" type="button" data-adm-act="history" data-id="${esc(r.id)}">Lịch sử</button>`,
    onAct: async (act, r) => {
      if (act === 'history') return admHistory(r);
      if (act === 'track') return admTrack(r);
      if (act === 'unship') {
        const v = await admAsk({ title: `Gỡ tài xế ${r.shipper_name || ''} khỏi đơn #${r.id}?`, body: r.status === 'delivery_failed' ? 'Đơn giao không thành công. Gỡ tài xế xong, cửa hàng tự quyết định "Giao lại" (quán tự giao) hoặc "Huỷ đơn".' : 'Đơn quay lại danh sách chờ để tài xế khác nhận. Chỉ gỡ được khi tài xế chưa lấy hàng.', ok: 'Gỡ tài xế', fields: [['note', 'Lý do (không bắt buộc)', 'text', '']] });
        if (v) return admRpc('shipper_release', { p_id: r.id, p_note: v.note }, r.status === 'delivery_failed' ? 'Đã gỡ tài xế, cửa hàng tự sắp xếp giao lại hoặc huỷ' : 'Đã gỡ tài xế, đơn quay lại danh sách chờ');
        return;
      }
      const cod = r.pay === 'cod' && r.payment_status === 'UNPAID';
      if (act === 'failed') {
        const v = await admAsk({ title: `Giao đơn #${r.id} không thành công`, body: 'Khách sẽ nhận thông báo kèm lý do. Sau đó bạn chọn "Giao lại" hoặc "Huỷ đơn".', ok: 'Ghi nhận', fields: [['note', 'Lý do (VD: khách không nghe máy, sai địa chỉ)', 'text', '', 1]] });
        if (v) return admRpc('admin_set_status', { p_id: r.id, p_status: 'delivery_failed', p_note: v.note }, 'Đã ghi nhận giao không thành công');
      }
      if (act === 'reship') return admRpc('admin_set_status', { p_id: r.id, p_status: 'shipping', p_note: '' }, 'Đơn đang được giao lại');
      if (act === 'drop') {
        const v = await admAsk({ title: `Huỷ đơn #${r.id}`, body: cod ? 'Đơn COD chưa thu tiền: giao dịch tiền mặt chuyển "Đã huỷ", món trả lại tồn kho.' : r.payment_status === 'PAID' ? 'Đơn đã thanh toán online: hệ thống tự tạo khoản hoàn tiền ở mục Hoàn tiền.' : 'Món được trả lại tồn kho.', ok: 'Huỷ đơn', fields: [['note', 'Ghi chú gửi khách (không bắt buộc)', 'text', '']] });
        if (v) return admRpc('admin_set_status', { p_id: r.id, p_status: 'cancel', p_note: v.note }, 'Đã huỷ đơn');
      }
      if (act === 'complete') return admRpc('admin_set_status', { p_id: r.id, p_status: 'completed', p_note: '' }, 'Đơn đã hoàn tất');
    } },
  vouchers: { title: 'Voucher & Promo', one: 'voucher', table: 'vouchers', key: 'code', order: 'created_at', note: 'Mã hiện ở trang Sự kiện & Ưu đãi và dùng được khi thanh toán. Tắt "Đang chạy" thì khách không thấy và không dùng được mã.',
    cols: [['Mã', (r) => `<b>${esc(r.code)}</b><br><span class="subtle">${esc(r.value)}</span>`], ['Điều kiện', (r) => `${esc(r.cond)}<br><span class="subtle">HSD: ${esc(r.exp || '—')}${r.start_hour != null ? ` · ${r.start_hour}h–${r.end_hour}h` : ''}</span>`], ['Cách tính', (r) => ({ amount: `Giảm ${money(r.amount)}`, percent: `Giảm ${r.amount}%${r.max_disc ? `, tối đa ${money(r.max_disc)}` : ''}`, ship: 'Miễn phí giao', special: 'Cách tính có sẵn' }[r.kind]) + (r.min_order ? `<br><span class="subtle">Đơn từ ${money(r.min_order)}</span>` : '')], ['Trạng thái', (r) => admBadge(r.active, 'Đang chạy', 'Đã tắt')]],
    fields: [['code', 'Mã (chữ IN HOA và số, 3–20 ký tự)', 'text', { req: 1, pattern: '[A-Za-z0-9]{3,20}', newOnly: 1, upper: 1, hint: 'Mã voucher chỉ gồm chữ không dấu và số, dài 3–20 ký tự (ví dụ: GIAM30K).' }], ['value', 'Chữ lớn trên phiếu (ví dụ: Giảm 30K)', 'text', { req: 1 }], ['cond', 'Điều kiện hiển thị (ví dụ: Đơn tối thiểu 100K)', 'text'], ['exp', 'Hạn dùng (ví dụ: 31/12/2026)', 'text'], ['color', 'Màu phiếu', 'select', { opts: [['', 'Trắng'], ['blue', 'Xanh dương'], ['pink', 'Hồng'], ['lime', 'Xanh neon'], ['orange', 'Cam']] }],
      ['kind', 'Cách tính', 'select', { opts: [['amount', 'Giảm số tiền'], ['percent', 'Giảm theo %'], ['ship', 'Miễn phí giao hàng'], ['special', 'Cách tính có sẵn (mã mẫu)']] }], ['amount', 'Số tiền giảm (đ) hoặc số %', 'number', { def: 0 }], ['max_disc', 'Giảm tối đa (đ), bỏ trống nếu không giới hạn', 'number'], ['min_order', 'Đơn tối thiểu (đ)', 'number', { def: 0 }], ['start_hour', 'Giờ bắt đầu (0–23), bỏ trống = cả ngày', 'number'], ['end_hour', 'Giờ kết thúc (1–24)', 'number'], ['active', 'Đang chạy', 'check', { def: true }]] },
  events: { title: 'Sự kiện', one: 'sự kiện', table: 'events', sql: 'su-kien.sql', key: 'id', order: 'start_date', note: 'Sự kiện mùa lễ ở đầu trang Sự kiện & Ưu đãi. Món và mã của sự kiện chỉ bán và dùng được từ 00:00 ngày bắt đầu tới 23:59 ngày kết thúc.',
    cols: [['Sự kiện', (r) => `<div class="adm-item"><img src="${esc(img(r.img || 'paper'))}" alt="" loading="lazy"><div><b>${esc(r.name)} · ${esc(r.title)}</b><span class="subtle">${esc(r.id)}</span></div></div>`], ['Thời gian', (r) => `${admDay(r.start_date)} – ${admDay(r.end_date)}`], ['Món · Mã', (r) => `${esc(r.dishes || '—')}<br><span class="subtle">${esc(r.codes || '—')}</span>`], ['Trạng thái', (r) => { const st = evStatus({ tba: !r.active, start: new Date(r.start_date + 'T00:00:00'), end: new Date(r.end_date + 'T23:59:59') }); return `<span class="badge badge--${{ live: 'done', soon: 'new', ended: 'cancel', tba: 'making' }[st]}">${{ live: 'Đang diễn ra', soon: 'Sắp diễn ra', ended: 'Đã kết thúc', tba: 'Sắp công bố' }[st]}</span>`; }]],
    fields: [['id', 'Mã sự kiện (chữ thường không dấu, ví dụ: trung-thu)', 'text', { req: 1, pattern: '[a-z0-9\\-]{2,30}', newOnly: 1, hint: 'Mã sự kiện chỉ gồm chữ thường không dấu, số và dấu gạch ngang, dài 2–30 ký tự (ví dụ: trung-thu).' }], ['name', 'Tên ngắn trên tab (ví dụ: Trung thu)', 'text', { req: 1 }], ['title', 'Chủ đề (ví dụ: Đêm hội trăng rằm)', 'text', { req: 1 }],
      ['start_date', 'Ngày bắt đầu', 'text', { req: 1, type: 'date' }], ['end_date', 'Ngày kết thúc', 'text', { req: 1, type: 'date' }], ['color', 'Màu sự kiện', 'select', { opts: [['pink', 'Hồng'], ['orange', 'Cam'], ['lime', 'Xanh neon'], ['blue', 'Xanh dương']] }],
      ['tag', 'Nhãn nhỏ trên ảnh bìa (ví dụ: Trung thu 15/8)', 'text'], ['h1', 'Tiêu đề lớn, bọc *chữ* để tô màu (ví dụ: Rước *đèn ông sao*)', 'text'], ['lead', 'Đoạn giới thiệu', 'textarea'], ['img', 'Ảnh bìa: bấm "Chọn ảnh từ máy" để tải ảnh lên, hoặc gõ tên ảnh trong thư mục img / dán link', 'text', { list: 'adm-imgs', pick: 1 }], ['cap', 'Chú thích dưới ảnh', 'text'], ['badge', 'Chữ trên huy hiệu tròn, dấu | để xuống dòng (ví dụ: Quà|miễn phí)', 'text'],
      ['dishes', 'Món của sự kiện: mã món, cách nhau dấu phẩy (xem mã ở mục Sản phẩm)', 'text'], ['codes', 'Mã ưu đãi của sự kiện, cách nhau dấu phẩy (tạo mã ở mục Voucher & Promo)', 'text', { upper: 1 }], ['rules', 'Thể lệ: mỗi dòng một mục, dạng "Tiêu đề: nội dung". Để trống thì giữ thể lệ có sẵn', 'textarea'], ['active', 'Đã công bố (tắt thì khách thấy "Sắp công bố")', 'check', { def: true }]],
    after: () => cloud.loadEvents() },
  customers: { title: 'Khách hàng', one: 'tài khoản', table: 'profiles', key: 'id', order: 'created_at', note: 'Tài khoản đăng ký trên web. Xoá tài khoản thì khách không đăng nhập được nữa; đơn cũ vẫn giữ trong mục Đơn hàng.',
    cols: [['Khách', (r) => `<b>${esc(r.name || '(chưa đặt tên)')}</b><br><span class="subtle">${esc(r.email || '')}</span>`], ['Số điện thoại', (r) => esc(r.phone || '—')], ['Quyền', (r) => `<span class="badge badge--${r.role === 'admin' ? 'making' : r.role === 'shipper' ? 'shipping' : 'new'}">${r.role === 'admin' ? 'Quản lý' : r.role === 'shipper' ? 'Shipper' : 'Khách hàng'}</span>`], ['Điểm · Tem', (r) => r.points == null ? '—' : `<b>${r.points}</b> LACA · ${r.stamps} tem`, 'r'], ['Ngày tạo', (r) => admDate(r.created_at)]],
    fields: [['email', 'Email đăng nhập', 'text', { req: 1, newOnly: 1, type: 'email' }], ['password', 'Mật khẩu (ít nhất 6 ký tự)', 'password', { req: 1, newOnly: 1 }], ['name', 'Họ tên', 'text', { req: 1 }], ['phone', 'Số điện thoại', 'text'], ['role', 'Quyền', 'select', { opts: [['customer', 'Khách hàng'], ['shipper', 'Shipper (app tài xế shipper.html)'], ['admin', 'Quản lý']] }]],
    // tạo tài khoản bằng một client riêng, để phiên đăng nhập của quản lý không bị thay
    insert: async (row) => {
      const tmp = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'laca-admin-tmp' } });
      const { data, error } = await tmp.auth.signUp({ email: row.email, password: row.password, options: { data: { name: row.name, phone: row.phone } } });
      if (error) throw error;
      if (!data.user?.identities?.length) throw new Error('Email này đã có tài khoản');
      if (row.role && row.role !== 'customer') { const r = await cloud.sb.from('profiles').update({ role: row.role }).eq('id', data.user.id); if (r.error) throw r.error; }
    },
    // Số dư LaCa của khách (supabase/so-du-laca.sql): xem lịch sử + điều chỉnh tay có ghi lý do
    actions: (r) => r.role === 'customer' || !r.role ? `<button class="btn btn--sm" type="button" data-adm-act="wallet" data-id="${esc(r.id)}">Số dư</button>` : '',
    onAct: async (act, r) => { if (act === 'wallet') return admWallet(r); },
    remove: (id) => cloud.sb.rpc('admin_delete_user', { uid: id }) },
  returns: { title: 'Trả hàng', one: 'yêu cầu', table: 'return_requests', sql: 'olm-level2.sql', key: 'id', order: 'created_at', readOnly: 1,
    // return_requests có 2 khoá ngoại tới orders (order_id và replacement_order_id của olm-level3.sql) → phải chỉ rõ đi theo order_id
    select: '*, orders!return_requests_order_id_fkey(name, phone, total, pay, payment_status)',
    note: 'Khách báo lỗi trong 24 giờ sau khi nhận, kèm ảnh món lỗi. Mỗi yêu cầu áp dụng cho CẢ ĐƠN (supabase/hoan-ca-don.sql): "Duyệt hoàn tiền" duyệt và hoàn toàn bộ số khách đã trả còn chưa hoàn trong một bước (hệ thống tự tính, không sửa được; đơn cổng thử nghiệm tự hoàn về nguồn, đơn tiền thật quét mã VietQR điền sẵn rồi dán mã giao dịch); "Làm lại" tạo đơn mới 0đ giống hệt đơn gốc; từ chối thì ghi lý do để khách thấy. Mỗi đơn chỉ xử lý một lần.',
    cols: [['Yêu cầu', (r) => `<b>#${r.id}</b><br><span class="subtle">${admDate(r.created_at)}</span>`],
      ['Đơn', (r) => `<b>#${esc(r.order_id)}</b><br><span class="subtle">${esc(r.orders?.name || '')} · ${esc(r.phone)}</span>`],
      ['Nội dung', (r) => `<b>${esc(admRetLabel(r.reason))}</b> · <span class="badge badge--${r.resolution === 'remake' ? 'making' : 'new'}">Muốn ${r.resolution === 'remake' ? 'làm lại cả đơn' : 'hoàn tiền cả đơn'}</span><br>Cả đơn: ${(r.items || []).map((i) => `${esc(BY[i.id]?.name || i.name || i.id)} × ${i.qty}`).join(', ')}${r.refund_dest ? `<br><span class="subtle">Nhận hoàn qua: ${esc(admDestText({ dest_type: r.refund_dest.type, dest_bank_name: r.refund_dest.bank_name, dest_account: r.refund_dest.account, dest_name: r.refund_dest.name }))}</span>` : ''}${r.photos?.length ? `<br><button class="btn btn--sm" type="button" data-adm-act="photos" data-id="${r.id}">📷 Xem ${r.photos.length} ảnh</button>` : ''}${r.note ? `<br><span class="subtle">“${esc(r.note)}”</span>` : ''}${r.admin_note ? `<br><span class="subtle">Phản hồi: ${esc(r.admin_note)}</span>` : ''}`],
      ['Số tiền', (r) => r.replacement_order_id ? `Đơn làm lại<br><b>#${esc(r.replacement_order_id)}</b>` : r.approved_amount ? `<b>${money(r.approved_amount)}</b>` : r.requested_amount ? `Toàn bộ<br>${money(r.requested_amount)}` : '—', 'r'],
      ['Trạng thái', (r) => `<span class="badge badge--${ADM_RET[r.status][1]}">${ADM_RET[r.status][0]}</span>`]],
    actions: (r) => r.status === 'REQUESTED' ? `<button class="btn btn--sm btn--dark" type="button" data-adm-act="remake" data-id="${r.id}">Làm lại cả đơn</button><button class="btn btn--sm btn--dark" type="button" data-adm-act="approve" data-id="${r.id}">Duyệt hoàn tiền</button><button class="btn btn--sm" type="button" data-adm-act="reject" data-id="${r.id}">Từ chối</button>` : '',
    onAct: async (act, r) => {
      if (act === 'photos') return admRetPhotos(r);
      if (act === 'remake') {
        const v = await admAsk({ title: `Làm lại cả đơn cho yêu cầu #${r.id}`, body: `Tạo đơn mới 0đ giống hệt đơn #${esc(r.order_id)}: ${(r.items || []).map((i) => `${esc(BY[i.id]?.name || i.name || i.id)} × ${i.qty}`).join(', ')}. Giữ nguyên size, đường, đá, topping từng ly và địa chỉ. Không tạo khoản hoàn tiền.`, ok: 'Tạo đơn làm lại',
          fields: [['note', 'Lời nhắn gửi khách (không bắt buộc)', 'text', 'LaCa xin lỗi, món mới đang được pha!']] });
        if (v) return admRpc('admin_exchange_return', { p_id: r.id, p_note: v.note }, 'Đã tạo đơn làm lại món, xem ở mục Đơn hàng');
      }
      if (act === 'approve') {
        // MỘT bước (supabase/duyet-hoan-tien.sql): duyệt + ghi nhận đã hoàn + gửi biên lai. Số tiền do database tự tính.
        const sandbox = ADM_SANDBOX.includes(r.orders?.pay), d = r.refund_dest || null;
        const toWallet = d?.type === 'wallet' || r.orders?.pay === 'wallet';
        const v = toWallet
          ? await admAsk({ title: `Duyệt hoàn tiền cả đơn #${r.order_id}`, body: `Khách chọn nhận vào <b>Số dư LaCa</b>: duyệt xong <b>${money(r.requested_amount || 0)}</b> vào số dư tài khoản của khách <b>ngay lập tức</b> (tiền thật, dùng trả đơn sau), khách nhận biên lai. Không cần chuyển khoản. Nhớ xem ảnh khách gửi trước khi duyệt.`, ok: 'Duyệt hoàn tiền',
              fields: [['note', 'Ghi chú gửi khách (không bắt buộc)', 'text', '']] })
          : sandbox
          ? await admAsk({ title: `Duyệt hoàn tiền cả đơn #${r.order_id}`, body: `Đơn trả bằng <b>cổng thử nghiệm</b> (${esc(PAY[r.orders?.pay]?.[0] || r.orders?.pay || '')}): duyệt xong tiền <b>tự hoàn về nguồn thanh toán</b> (mô phỏng API hoàn tiền), khách nhận ngay biên lai "Mô phỏng". Số tiền: <b>${money(r.requested_amount || 0)}</b>. Nhớ xem ảnh khách gửi trước khi duyệt.`, ok: 'Duyệt hoàn tiền',
              fields: [['note', 'Ghi chú gửi khách (không bắt buộc)', 'text', '']] })
          : await admPayRefund({ title: `Duyệt hoàn tiền cả đơn #${r.order_id}`, orderId: r.order_id, amount: r.requested_amount || 0, ok: 'Duyệt hoàn tiền',
              dest: d ? { dest_type: d.type, dest_bank: d.bank, dest_bank_name: d.bank_name, dest_account: d.account, dest_name: d.name } : { dest_type: r.orders?.pay === 'cod' ? 'cash' : null },
              lead: 'Nhớ xem ảnh khách gửi trước khi duyệt. Bấm duyệt là hệ thống duyệt yêu cầu, ghi nhận đã hoàn và gửi biên lai cho khách cùng lúc.' });
        if (v) return admRpc('admin_approve_refund', { p_id: r.id, p_ref: v.ref || null, p_note: v.note }, toWallet
          ? 'Đã duyệt · Tiền đã vào Số dư LaCa của khách. Khách đã nhận biên lai.'
          : sandbox
          ? 'Đã duyệt · Hoàn tiền thành công (mô phỏng). Khách đã nhận biên lai.'
          : 'Đã duyệt và hoàn tiền thành công. Khách đã nhận biên lai.');
        return;
      }
      if (act === 'reject') {
        const v = await admAsk({ title: `Từ chối yêu cầu #${r.id}`, ok: 'Từ chối', fields: [['note', 'Lý do từ chối (khách sẽ thấy)', 'text', '', 1]] });
        if (v) return admRpc('admin_decide_return', { p_id: r.id, p_approve: false, p_amount: 0, p_note: v.note }, 'Đã từ chối yêu cầu');
      }
    } },
  refunds: { title: 'Hoàn tiền', one: 'khoản hoàn', table: 'refunds', sql: 'olm-level2.sql', key: 'id', order: 'created_at', readOnly: 1,
    select: '*, orders(name, phone, total, pay)',
    note: 'Khoản hoàn từ yêu cầu trả hàng đã duyệt, hoặc tự tạo khi đơn đã thanh toán online bị huỷ. Đơn trả bằng cổng thử nghiệm (SePay sandbox, MoMo test) được hoàn tự động về nguồn thanh toán (mô phỏng, mã SANDBOX-…). Khoản hoàn về Số dư LaCa tự hoàn tất ngay (mã SODU-…). Đơn VietQR / COD: bấm "Hoàn tiền", quét mã VietQR điền sẵn bằng app ngân hàng của quán (hoặc trả tiền mặt), dán mã giao dịch và xác nhận. Khách nhận biên lai hoàn tiền qua email và ở trang theo dõi đơn.',
    cols: [['Khoản', (r) => `<b>#${r.id}</b><br><span class="subtle">${admDate(r.created_at)}</span>`],
      ['Đơn', (r) => `<b>#${esc(r.order_id)}</b><br><span class="subtle">${esc(r.orders?.name || '')} · ${esc(r.orders?.phone || '')}</span>`],
      ['Hoàn qua', (r) => `${esc(PAY[r.method]?.[1] || r.method)}${r.return_id ? `<br><span class="subtle">Yêu cầu #${r.return_id}</span>` : '<br><span class="subtle">Huỷ đơn đã thanh toán</span>'}`],
      ['Hoàn về', (r) => admDestCell(r)],
      ['Số tiền', (r) => `<b>${money(r.amount)}</b>`, 'r'],
      ['Trạng thái', (r) => `<span class="badge badge--${ADM_REFUND[r.status][1]}">${r.status === 'FAILED' ? 'Lỗi' : ADM_REFUND[r.status][0]}</span>${r.provider_ref ? `<br><span class="subtle">Mã: ${esc(r.provider_ref)}</span>` : ''}${r.note ? `<br><span class="subtle">${esc(r.note)}</span>` : ''}`]],
    actions: (r) => r.status === 'COMPLETED' ? '' : `<button class="btn btn--sm btn--dark" type="button" data-adm-act="done" data-id="${r.id}">Hoàn tiền</button>${r.status === 'PENDING' ? `<button class="btn btn--sm" type="button" data-adm-act="fail" data-id="${r.id}">Báo lỗi</button>` : ''}`,
    onAct: async (act, r) => {
      if (act === 'done') {
        if (!r.dest_type && r.method !== 'cod' && !confirm(`Khách chưa cung cấp nơi nhận tiền hoàn cho đơn #${r.order_id}. Bạn đã liên hệ và hoàn tiền cho khách rồi?`)) return;
        // một hộp thoại: mã VietQR chuyển tiền + ô mã giao dịch (database bắt buộc mã, trừ tiền mặt: bien-lai-hoan-tien.sql)
        const v = await admPayRefund({ title: `Hoàn ${money(r.amount)} cho đơn #${r.order_id}`, orderId: r.order_id, amount: r.amount, ok: 'Xác nhận đã hoàn',
          dest: r.dest_type ? r : { dest_type: r.method === 'cod' ? 'cash' : null } });
        if (v) return admRpc('admin_complete_refund', { p_refund_id: r.id, p_ok: true, p_ref: v.ref, p_note: v.note }, 'Đã ghi nhận hoàn tiền, khách đã nhận biên lai');
        return;
      }
      if (act === 'fail') {
        const v = await admAsk({ title: `Hoàn tiền #${r.id} bị lỗi`, ok: 'Ghi nhận lỗi', fields: [['note', 'Lỗi gì?', 'text', '', 1]] });
        if (v) return admRpc('admin_complete_refund', { p_refund_id: r.id, p_ok: false, p_ref: '', p_note: v.note }, 'Đã ghi nhận lỗi hoàn tiền');
      }
    } },
  recon: { title: 'Đối soát', one: 'vấn đề', table: 'reconciliation_resolved', sql: 'olm-level3.sql', key: 'key', order: 'at', readOnly: 1,
    note: 'Tự động so khớp đơn hàng ↔ giao dịch ↔ thông báo từ SePay/MoMo trong 30 ngày, cộng các khoản hoàn tiền. Mỗi dòng là một chênh lệch cần xem; xử lý xong (gọi khách, hoàn tiền, bổ sung…) thì bấm "Đã xử lý".',
    load: async () => { const { data, error } = await cloud.sb.rpc('admin_reconciliation', { p_days: 30 }); AD.recon = data; return { data: data?.issues || [], error }; },
    top: () => { const sm = AD.recon?.summary || []; return `<section class="panel" style="margin-bottom:var(--space-4)"><h2 class="h-block" style="margin-bottom:var(--space-3)">Tổng hợp 30 ngày theo cổng thanh toán</h2><div class="table-wrap"><table class="table adm-table"><thead><tr><th>Cổng</th><th class="r">Đơn</th><th class="r">Đã thanh toán</th><th class="r">Tổng tiền đơn</th><th class="r">Tiền thực nhận</th><th class="r">Đã hoàn</th><th class="r">Thực thu</th><th class="r">Đang chờ</th><th class="r">Hết hạn / lỗi</th></tr></thead><tbody>${sm.map((x) => `<tr><td><b>${esc(ADM_GATE[x.provider] || x.provider)}</b></td><td class="r">${x.orders}</td><td class="r">${x.paid_orders}</td><td class="r">${money(x.order_total)}</td><td class="r"${x.provider !== 'cod' && x.received !== x.order_total ? ' style="color:#C8106A;font-weight:700"' : ''}>${money(x.received)}</td><td class="r">${money(x.refunded)}</td><td class="r"><b>${money(x.received - x.refunded)}</b></td><td class="r">${x.waiting}</td><td class="r">${x.unpaid_closed}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Chưa có đơn thanh toán nào trong 30 ngày.</td></tr>'}</tbody></table></div><p class="subtle" style="margin:8px 0 0">Đã xử lý trước đó: ${AD.recon?.resolved || 0} vấn đề. Tiền thực nhận tô đỏ khi khác tổng tiền đơn (chuyển dư hoặc thiếu giao dịch).</p></section>`; },
    cols: [['Lúc', (r) => `<span class="subtle">${r.at ? admDate(r.at) : '—'}</span>`],
      ['Vấn đề', (r) => `<span class="badge badge--${ADM_ISSUE[r.kind]?.[1] || 'making'}">${ADM_ISSUE[r.kind]?.[0] || esc(r.kind)}</span><br><span class="subtle">${ADM_ISSUE[r.kind]?.[2] || ''}</span>`],
      ['Đơn / cổng', (r) => `${r.order_id ? `<b>#${esc(r.order_id)}</b>` : '<span class="subtle">không rõ đơn</span>'}<br><span class="subtle">${esc(ADM_GATE[r.provider] || r.provider || '')}</span>`],
      ['Số tiền', (r) => r.amount == null ? '—' : `<b>${money(+r.amount)}</b>`, 'r'],
      ['Chi tiết', (r) => `<span class="subtle">${esc(r.detail || '')}</span>`]],
    actions: (r) => `${r.order_id && /^LACA-/.test(r.order_id) ? `<button class="btn btn--sm" type="button" data-adm-act="history" data-id="${esc(r.key)}">Lịch sử đơn</button>` : ''}<button class="btn btn--sm btn--dark" type="button" data-adm-act="resolve" data-id="${esc(r.key)}">Đã xử lý</button>`,
    onAct: async (act, r) => {
      if (act === 'history') return admHistory({ id: r.order_id });
      if (act === 'resolve') {
        const v = await admAsk({ title: 'Đánh dấu đã xử lý', body: `${ADM_ISSUE[r.kind]?.[0] || r.kind}${r.order_id ? ` · đơn #${esc(r.order_id)}` : ''}`, ok: 'Đã xử lý', fields: [['note', 'Đã làm gì? (VD: đã hoàn 2.000đ chuyển dư)', 'text', '', 1]] });
        if (v) return admRpc('admin_resolve_reconciliation', { p_key: r.key, p_note: v.note }, 'Đã đánh dấu xử lý');
      }
    } },
  reviews: { title: 'Đánh giá', one: 'đánh giá', table: 'reviews', key: 'id', order: 'created_at', note: 'Đánh giá hiện ở tab "Đánh giá" trong trang chi tiết món.',
    cols: [['Món', (r) => `<b>${esc(BY[r.product_id]?.name || r.product_id)}</b>`], ['Khách', (r) => `${esc(r.author)}<br><span class="stars" aria-label="${r.stars} sao">${stars(r.stars)}</span>`], ['Nội dung', (r) => `${esc(r.body)}${r.opt ? `<br><span class="subtle">${esc(r.opt)}</span>` : ''}`], ['Ngày', (r) => admDate(r.created_at)]],
    fields: [['product_id', 'Món', 'select', { opts: () => P.map((p) => [p.id, p.name]).sort((a, b) => a[1].localeCompare(b[1], 'vi')) }], ['author', 'Tên người đánh giá', 'text', { req: 1 }], ['stars', 'Số sao', 'select', { opts: [5, 4, 3, 2, 1].map((n) => [n, '★'.repeat(n)]), num: 1 }], ['body', 'Nội dung', 'textarea', { req: 1 }], ['opt', 'Món đã chọn (ví dụ: Size M · 50% Đường)', 'text']] },
};
const AD = { rows: [], edit: null, q: '' };

async function renderAdmTable(reload = true) {
  const T = ADM[admTab], root = $('#admin-root');
  const head = `<div class="admin__head"><div><h1>${T.title}</h1><p class="muted">${T.note}</p></div>${cloud.uid && !T.readOnly ? `<button class="btn btn--dark" type="button" data-adm-add><span>+ Thêm ${T.one}</span></button>` : ''}</div>`;
  if (!cloud.sb || !cloud.uid) { root.innerHTML = head + `<section class="panel"><p>Phần này lưu dữ liệu trên Supabase. Hãy đăng xuất rồi đăng nhập lại bằng tài khoản quản lý đã đăng ký trên web (admin@laca.vn) để thêm, sửa, xoá.</p></section>`; return; }
  if (reload) {
    await flushAdmDelete();
    root.innerHTML = head + '<section class="panel"><p class="muted">Đang tải…</p></section>';
    const { data, error } = T.load ? await T.load() : await cloud.sb.from(T.table).select(T.select || '*').order(T.order, { ascending: T.order === 'cat' }).limit(500);
    if (admTab !== Object.keys(ADM).find((k) => ADM[k] === T)) return; // đã chuyển sang mục khác trong lúc chờ
    if (error) { root.innerHTML = head + `<section class="panel"><p>Không tải được dữ liệu: ${esc(error.message)}. Kiểm tra đã chạy file supabase/${T.sql || 'admin-crud.sql'} trong SQL Editor chưa.</p></section>`; return; }
    AD.rows = data; AD.q = '';
  }
  const q = AD.q.trim().toLowerCase(), rows = q ? AD.rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : AD.rows;
  root.innerHTML = head + (T.top ? T.top() : '') + `<section class="panel"><div class="adm-tools"><input class="input" type="search" id="adm-q" placeholder="Tìm trong ${T.title.toLowerCase()}…" aria-label="Tìm" value="${esc(AD.q)}"><span class="subtle">${rows.length} / ${AD.rows.length} dòng</span></div>
    <div class="table-wrap"><table class="table adm-table"><thead><tr>${T.cols.map(([h, , c]) => `<th${c ? ` class="${c}"` : ''}>${h}</th>`).join('')}<th class="r">Thao tác</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>${T.cols.map(([, f, c]) => `<td${c ? ` class="${c}"` : ''}>${f(r)}</td>`).join('')}<td class="r adm-act">${T.actions ? T.actions(r) : ''}${T.readOnly ? '' : `<button class="btn btn--sm" type="button" data-adm-edit="${esc(String(r[T.key]))}">Sửa</button><button class="btn btn--sm adm-del" type="button" data-adm-del="${esc(String(r[T.key]))}">Xoá</button>`}</td></tr>`).join('') || `<tr><td colspan="${T.cols.length + 1}" class="muted">Chưa có dữ liệu.</td></tr>`}</tbody></table></div></section>`;
}

function admField([k, label, type, o = {}], v) {
  const id = 'af-' + k, req = o.req ? ' required' : '';
  if (type === 'check') return `<label class="adm-check"><input type="checkbox" name="${k}"${v ?? o.def ? ' checked' : ''}> ${label}</label>`;
  if (type === 'select') { const opts = typeof o.opts === 'function' ? o.opts() : o.opts; return `<div class="field"><label for="${id}">${label}</label><select class="input" id="${id}" name="${k}">${opts.map(([val, t]) => `<option value="${esc(String(val))}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`; }
  if (type === 'textarea') return `<div class="field"><label for="${id}">${label}</label><textarea class="input" id="${id}" name="${k}"${req}>${esc(v ?? '')}</textarea></div>`;
  if (type === 'items') return `<fieldset class="adm-items"><legend>${label}</legend><div id="adm-lines"></div><button class="btn btn--sm" type="button" data-adm-line>+ Thêm món</button></fieldset>`;
  return `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" name="${k}" type="${o.type || (type === 'number' ? 'number' : type)}"${type === 'number' ? ' min="0" step="1"' : ''}${o.pattern ? ` pattern="${o.pattern}"` : ''}${o.list ? ` list="${o.list}"` : ''}${type === 'password' ? ' minlength="6" autocomplete="new-password"' : ''} value="${esc(v ?? o.def ?? '')}"${req}>${o.pick ? `<div class="adm-pick"><label class="btn btn--sm">📁 Chọn ảnh từ máy<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-imgpick hidden></label><img class="adm-pick__img" alt="Ảnh xem trước" hidden><span class="adm-pick__msg" role="status"></span></div>` : ''}</div>`;
}
const admLine = () => `<div class="adm-line"><select class="input" name="li-id" aria-label="Món">${P.filter((p) => p.stock > 0).map((p) => `<option value="${p.id}">${esc(p.name)} · ${money(p.price)}</option>`).join('')}</select><input class="input" name="li-qty" type="number" min="1" value="1" aria-label="Số lượng"><button class="iconbtn" type="button" data-adm-unline aria-label="Bỏ món">${ico('x')}</button></div>`;

function openAdmForm(key) {
  const T = ADM[admTab], r = key == null ? null : AD.rows.find((x) => String(x[T.key]) === key);
  AD.edit = r;
  $('#adm-dlg-h').textContent = (r ? 'Sửa ' : 'Thêm ') + T.one + (r ? ` · ${r.name || r.code || r.author || r.id}` : '');
  $('#adm-fields').innerHTML = T.fields.filter((f) => !(r && f[3]?.newOnly)).map((f) => admField(f, r?.[f[0]])).join('')
    + (['products', 'events'].includes(admTab) ? `<datalist id="adm-imgs">${[...new Set(P.map((p) => p.img))].map((i) => `<option value="${esc(i)}">`).join('')}</datalist>` : '');
  if ($('#adm-lines')) $('#adm-lines').innerHTML = admLine();
  if ($('#af-img')) admPreview();
  $('#adm-err').textContent = ''; $('#adm-save').disabled = false;
  $('#adm-dlg').showModal();
  $('#adm-fields .input, #adm-fields input')?.focus();
}

// browser messages can come out in English ("Please match the requested format"), so every field gets its own Vietnamese one
function admMsg(el, f) {
  const [, label, , o = {}] = f || [, 'Món'], name = label.split(/[(:,]/)[0].trim(), v = el.validity;
  if (v.valueMissing) return `Chưa nhập ${name.toLowerCase()}.`;
  if (v.patternMismatch) return o.hint || `${name} chưa đúng định dạng.`;
  if (v.typeMismatch) return 'Email chưa đúng định dạng, ví dụ: ten@domain.com.';
  if (v.tooShort) return `${name} cần ít nhất ${el.minLength} ký tự.`;
  if (v.rangeUnderflow) return `${name} không được nhỏ hơn ${el.min}.`;
  if (v.badInput || v.stepMismatch) return `${name} phải là số nguyên.`;
  return `${name} chưa hợp lệ.`;
}

async function saveAdmForm() {
  const T = ADM[admTab], f = $('#adm-form'), row = {};
  const bad = [...f.querySelectorAll('#adm-fields .input')].find((el) => !el.checkValidity());
  $$('#adm-fields .input').forEach((el) => el.toggleAttribute('aria-invalid', !el.checkValidity()));
  if (bad) { $('#adm-err').textContent = admMsg(bad, T.fields.find((x) => x[0] === bad.name)); bad.focus(); return; }
  for (const [k, , type, o = {}] of T.fields) {
    if (AD.edit && o.newOnly) continue;
    if (type === 'items') { row.items = $$('.adm-line', f).map((l) => { const id = l.querySelector('[name=li-id]').value; return { id, o: BY[id].drink ? { ...DEF_OPTS } : {}, qty: Math.max(1, +l.querySelector('[name=li-qty]').value || 1) }; }); continue; }
    const el = f.elements[k], v = el.value.trim();
    row[k] = type === 'check' ? el.checked : type === 'number' || o.num ? (v === '' ? (o.def ?? null) : Math.round(+v)) : o.upper ? v.toUpperCase() : v;
  }
  $('#adm-save').disabled = true;
  try {
    let res;
    if (AD.edit) res = await cloud.sb.from(T.table).update(row).eq(T.key, AD.edit[T.key]);
    else if (T.insert) await T.insert(row);
    else res = await cloud.sb.from(T.table).insert(T.prep ? T.prep(row) : row);
    if (res?.error) throw res.error;
    $('#adm-dlg').close(); toast(AD.edit ? 'Đã lưu thay đổi' : `Đã thêm ${T.one}`); T.after?.(); renderAdmTable();
  } catch (err) {
    const m = err.message || String(err);
    $('#adm-err').textContent = /duplicate key|already/i.test(m) ? 'Mã này đã tồn tại, hãy chọn mã khác.' : /row-level security|permission/i.test(m) ? 'Tài khoản chưa có quyền quản lý trên Supabase (chạy supabase/admin.sql).' : m;
    $('#adm-save').disabled = false;
  }
}

async function deleteAdm(key) {
  const T = ADM[admTab], r = AD.rows.find((x) => String(x[T.key]) === key);
  if (!r) return;
  const label = `${T.one} “${r.name || r.email || r.code || r.author || r.id}”`, undoable = !T.remove;
  if (!(await askConfirm({ title: `Xoá ${label}?`, body: undoable ? 'Bạn có 5 giây để bấm “Hoàn tác” nếu xoá nhầm.' : 'Tài khoản và thông tin đăng nhập sẽ bị xoá vĩnh viễn, không hoàn tác được. Đơn hàng cũ vẫn được giữ.', ok: 'Xoá' }))) return;
  const run = async () => { const res = T.remove ? await T.remove(r[T.key]) : await cloud.sb.from(T.table).delete().eq(T.key, r[T.key]); if (res.error) { toast('Không xoá được: ' + res.error.message); renderAdmTable(); } else T.after?.(); };
  if (!undoable) { await run(); toast(`Đã xoá ${T.one}`); return renderAdmTable(); }
  await flushAdmDelete(); // one pending delete at a time
  const i = AD.rows.indexOf(r); AD.rows.splice(i, 1); renderAdmTable(false);
  AD.pending = { run, t: setTimeout(flushAdmDelete, 5200) };
  toast(`Đã xoá ${label}`, ['Hoàn tác', () => { clearTimeout(AD.pending?.t); AD.pending = null; AD.rows.splice(i, 0, r); renderAdmTable(false); }]);
}
// the row is only removed from Supabase once the undo window has passed
async function flushAdmDelete() { const p = AD.pending; if (!p) return; AD.pending = null; clearTimeout(p.t); await p.run(); }
addEventListener('pagehide', flushAdmDelete); // shortcut: a request started while the tab closes may be cut off; then the row simply stays

document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('[data-adm-add]')) openAdmForm(null);
  else if (t.closest('[data-adm-edit]')) openAdmForm(t.closest('[data-adm-edit]').dataset.admEdit);
  else if (t.closest('[data-adm-del]')) deleteAdm(t.closest('[data-adm-del]').dataset.admDel);
  else if (t.closest('[data-adm-act]')) { const b = t.closest('[data-adm-act]'), T = ADM[admTab], r = AD.rows.find((x) => String(x[T.key]) === b.dataset.id); if (r && T.onAct) T.onAct(b.dataset.admAct, r); }
  else if (t.closest('[data-adm-line]')) $('#adm-lines').insertAdjacentHTML('beforeend', admLine());
  else if (t.closest('[data-adm-unline]')) { if ($$('.adm-line').length > 1) t.closest('.adm-line').remove(); }
  else if (t.closest('#adm-dlg [data-close]') || t === $('#adm-dlg')) $('#adm-dlg').close();
});
$('#adm-form').addEventListener('submit', (e) => { e.preventDefault(); saveAdmForm(); });
// product photo: pick a file that sits in the img folder → the field gets "img/<file name>" and a preview shows whether the site can load it
// shortcut: the browser only gives the file name, not its folder, so the file must already be copied into img/; real uploads need Supabase Storage
function admPreview() {
  const v = $('#af-img').value.trim(), pic = $('.adm-pick__img'), msg = $('.adm-pick__msg');
  if (!v) { pic.hidden = true; msg.textContent = ''; return; }
  if (/^[a-z]:\\|\\/i.test(v)) { pic.hidden = true; msg.textContent = 'Không dùng đường dẫn ổ đĩa (D:\\…). Bấm "Chọn ảnh" hoặc gõ dạng img/ten-anh.jpg.'; return; }
  pic.onload = () => { pic.hidden = false; msg.textContent = ''; };
  pic.onerror = () => { pic.hidden = true; msg.textContent = `Web chưa thấy ảnh "${v}". Kiểm tra file đã nằm trong thư mục img chưa (và đã deploy nếu xem trên mạng).`; };
  pic.dataset.fb = '1'; pic.src = img(v); // fb: skip the site-wide "Ảnh đang cập nhật" fallback (ux.js 136) so a wrong name shows here as an error
}
// pick a photo from anywhere on the computer → upload to Supabase Storage (bucket product-images, see supabase/anh-san-pham.sql)
// → the field gets its public link, so a new photo shows on the live site without a deploy
const IMG_BUCKET = 'product-images', IMG_MAX = 2 * 1024 * 1024;
async function admUpload(f) {
  const field = $('#af-img'), msg = $('.adm-pick__msg'), saveBtn = $('#adm-save');
  if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { msg.textContent = 'Chỉ nhận ảnh JPG, PNG, WebP hoặc GIF.'; return; }
  if (f.size > IMG_MAX) { msg.textContent = `Ảnh nặng ${(f.size / 1048576).toFixed(1)} MB, tối đa 2 MB. Giảm dung lượng (ví dụ ở squoosh.app) rồi chọn lại.`; return; }
  const ext = f.name.split('.').pop().toLowerCase(), base = norm(f.name.replace(/\.[^.]+$/, '')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'anh';
  const path = `${Date.now()}-${base}.${ext}`; // timestamp: two photos with the same name never overwrite each other
  msg.textContent = 'Đang tải ảnh lên…'; saveBtn.disabled = true;
  try {
    const { error } = await cloud.sb.storage.from(IMG_BUCKET).upload(path, f, { contentType: f.type, cacheControl: '604800' });
    if (error) throw error;
    field.value = cloud.sb.storage.from(IMG_BUCKET).getPublicUrl(path).data.publicUrl; admPreview();
  } catch (err) {
    console.warn('[admin] upload', err); field.value = 'img/' + f.name; $('.adm-pick__img').hidden = true; // fallback: the old way, file copied into img/
    msg.textContent = `Chưa tải ảnh lên máy chủ được (${err.message || err}). Đã điền tạm img/${f.name}: cần chép ảnh vào thư mục img và deploy, hoặc chạy supabase/anh-san-pham.sql rồi chọn lại.`;
  } finally { saveBtn.disabled = false; clearPick(); }
}
const clearPick = () => { const i = $('[data-imgpick]'); if (i) i.value = ''; }; // choosing the same file again still fires change
document.addEventListener('change', (e) => { const f = e.target.closest('[data-imgpick]')?.files?.[0]; if (f) admUpload(f); });
document.addEventListener('input', (e) => { if (e.target.id === 'af-img') admPreview(); });
document.addEventListener('input', (e) => { if (e.target.id === 'adm-q') { AD.q = e.target.value; renderAdmTable(false); const q = $('#adm-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });
$('#staff-login').addEventListener('click', () => openAuth('login', { reason: 'Đăng nhập bằng tài khoản có quyền quản lý.', id: 'admin@laca.vn', demo: 'admin@laca.vn' }));
// keep orders fresh without a reload: called by Realtime (cloud.onOrder), when the tab comes back, and every 10 s as a
// fallback when Realtime is off; re-draws only when something changed, and never while the admin is typing or in a dialog
async function admRefresh() {
  if (document.hidden || cur !== 'admin' || !cloud.uid || $('dialog[open]') || AD.pending) return;
  if (!admTab) return cloud.loadAdmin();
  if (admTab !== 'orders' || document.activeElement?.id === 'adm-q') return;
  const T = ADM.orders, { data, error } = await cloud.sb.from(T.table).select(T.select || '*').order(T.order, { ascending: false }).limit(500);
  if (error || admTab !== 'orders' || JSON.stringify(data) === JSON.stringify(AD.rows)) return;
  AD.rows = data; renderAdmTable(false);
}
document.addEventListener('visibilitychange', admRefresh);
setInterval(admRefresh, 10000);


/* ================= Trả hàng, hoàn tiền, lịch sử đơn (supabase/olm-level2.sql) ================= */
const ADM_PAY = { PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán', EXPIRED: 'Hết hạn thanh toán', FAILED: 'Thanh toán lỗi', PARTIALLY_REFUNDED: 'Đã hoàn một phần', REFUNDED: 'Đã hoàn tiền', UNPAID: 'Chưa thanh toán' };
const ADM_ROLE = { admin: 'Quản lý', customer: 'Khách hàng', guest: 'Khách lẻ', system: 'Hệ thống', shipper: 'Shipper' };
const admRetLabel = (k) => ({ wrong_item: 'Giao sai món', missing: 'Thiếu món', quality: 'Món không đạt chất lượng', spilled: 'Đổ / vỡ khi giao', late: 'Giao quá trễ', other: 'Lý do khác' }[k] || k);
const ADM_RET = { REQUESTED: ['Chờ xem xét', 'new'], APPROVED: ['Đã duyệt, chờ hoàn', 'making'], REJECTED: ['Đã từ chối', 'cancel'], REFUNDED: ['Đã hoàn tiền', 'done'], EXCHANGED: ['Đã làm lại món', 'done'] };
const ADM_REFUND = { PENDING: ['Chờ hoàn', 'making'], COMPLETED: ['Đã hoàn', 'done'], FAILED: ['Lỗi', 'cancel'] };
const ADM_GATE = { sepay_qr: 'VietQR (SePay)', sepay_sandbox: 'SePay Gateway', momo_sandbox: 'MoMo (ví / thẻ)', cod: 'Tiền mặt (COD)' };
// loại chênh lệch trong admin_reconciliation: [tên, màu, nên làm gì]
const ADM_ISSUE = {
  underpaid: ['Chuyển thiếu tiền', 'cancel', 'Liên hệ khách chuyển bổ sung hoặc hoàn lại số đã chuyển'],
  overpaid: ['Chuyển dư tiền', 'making', 'Hoàn lại phần dư cho khách'],
  amount_diff: ['Lệch số tiền', 'cancel', 'Kiểm tra giao dịch trên cổng thanh toán'],
  amount_mismatch: ['Cổng báo sai số tiền', 'cancel', 'IPN có số tiền khác đơn, đơn không được đổi trạng thái'],
  already_paid: ['Thanh toán 2 lần', 'making', 'Hoàn lần chuyển thứ hai cho khách'],
  paid_after_cancel: ['Tiền về sau khi huỷ', 'making', 'Khoản hoàn đã tự tạo, xử lý ở mục Hoàn tiền'],
  order_not_found: ['Không có đơn khớp mã', 'cancel', 'Tra nội dung chuyển khoản, liên hệ người chuyển'],
  no_code: ['Không có mã đơn', 'new', 'Tiền vào không ghi mã DH…, tra theo số tiền / người chuyển'],
  wrong_account: ['Sai tài khoản nhận', 'cancel', 'Tiền vào tài khoản khác tài khoản in trên mã QR'],
  missing_fields: ['Thông báo thiếu dữ liệu', 'cancel', 'Xem payload trong nhật ký webhook'],
  missing_tx: ['Thiếu giao dịch', 'cancel', 'Đơn ghi đã thanh toán nhưng không có giao dịch tương ứng'],
  stale_pending: ['Kẹt chờ thanh toán', 'making', 'Quá hạn mà chưa tự huỷ: kiểm tra pg_cron'],
  refund_overdue: ['Hoàn tiền quá 24 giờ', 'making', 'Xử lý ở mục Hoàn tiền'],
  refund_failed: ['Hoàn tiền lỗi', 'cancel', 'Thử hoàn lại hoặc liên hệ khách'],
  cod_unpaid: ['COD chưa ghi nhận thu tiền', 'making', 'Đơn đã giao nhưng tiền mặt chưa ghi nhận'],
};

// hộp thoại nhỏ hỏi vài ô nhập; trả về { name: value } hoặc null khi huỷ
function admAsk({ title, body = '', fields = [], ok = 'Xác nhận' }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'modal adm-dlg'; d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog" novalidate><div class="modal__head"><h2 class="h-block">${esc(title)}</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div>
      <div class="modal__body adm-fields">${body ? `<p class="muted" style="margin-top:0">${body}</p>` : ''}${fields.map(([k, label, type, v, req]) => `<div class="field"><label for="aa-${k}">${esc(label)}</label><input class="input" id="aa-${k}" name="${k}" type="${type}"${type === 'number' ? ' min="1" step="1"' : ''} value="${esc(String(v ?? ''))}"${req ? ' required' : ''}></div>`).join('')}</div>
      <div class="adm-dlg__foot"><span class="ferr" role="alert"></span><button class="btn" type="button" data-x>Huỷ</button><button class="btn btn--dark" type="submit">${esc(ok)}</button></div></form>`;
    document.body.append(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) done(null); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    d.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = [...d.querySelectorAll('.input')].find((el) => !el.checkValidity() || (el.required && !el.value.trim()));
      if (bad) { d.querySelector('.ferr').textContent = `Chưa nhập đúng: ${bad.previousElementSibling.textContent.toLowerCase()}.`; bad.focus(); return; }
      done(Object.fromEntries([...d.querySelectorAll('.input')].map((el) => [el.name, el.value.trim()])));
    });
    d.showModal(); d.querySelector('.input')?.focus();
  });
}
async function admRpc(fn, args, okMsg) {
  const { error } = await cloud.sb.rpc(fn, args);
  if (error) { toast(error.message || 'Không thực hiện được'); return; }
  toast(okMsg); cloud.adminOrders = null; renderAdmTable();
}
/* ---------- Tài xế (supabase/shipper.sql · app shipper.html) ----------
 * Shipper tự nhận đơn trên app tài xế; admin chỉ theo dõi: cột "Giao hàng", nút "Theo dõi" (bản đồ mô phỏng + mốc giờ),
 * "Gỡ tài xế" khi tài xế chưa lấy hàng. Thông báo "Shipper … đã nhận đơn" tới qua chuông (bảng notifications). */
const admIsDelivery = (r) => ['fast', 'std'].includes(r.ship);
const admHm = (t) => t ? new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
function admShipCell(r) {
  if (!admIsDelivery(r)) return `<span class="subtle">${r.ship === 'table' ? 'Tại bàn' : r.ship === 'pickup' ? 'Khách tự lấy' : '—'}</span>`;
  if (!r.shipper_id) {
    if (['confirmed', 'making'].includes(r.status)) return ['PENDING', 'EXPIRED', 'FAILED'].includes(r.payment_status) ? '<span class="subtle">Chờ thanh toán</span>' : '<span class="adm-ship-find">Đang tìm tài xế…</span>';
    return `<span class="subtle">${r.shipper_name ? esc(r.shipper_name) : 'Cửa hàng tự giao'}</span>`;
  }
  const step = r.shipper_done_at ? `Đã giao ${admHm(r.shipper_done_at)}` : r.status === 'delivery_failed' ? 'Giao không thành công' : r.shipper_picked_at ? `Đã lấy hàng ${admHm(r.shipper_picked_at)}` : `Đã nhận ${admHm(r.shipper_accepted_at)}`;
  return `<b>🛵 ${esc(r.shipper_name || 'Tài xế')}</b><br><span class="subtle">${esc(r.shipper_phone || '')}</span><br><span class="adm-ship-step">${step}</span>`;
}
function admTrackBody(r) {
  const tl = [['Đặt đơn', r.created_at], ['Tài xế nhận đơn', r.shipper_accepted_at], ['Đã lấy hàng, bắt đầu giao', r.shipper_picked_at], [r.status === 'delivery_failed' ? `Giao không thành công${r.delivery_note ? `: ${r.delivery_note}` : ''}` : 'Đã giao', r.shipper_done_at || (r.status === 'delivery_failed' ? 'x' : null)]];
  return `${shipMap({ status: r.status, ship: r.ship, accepted_at: r.shipper_accepted_at, picked_at: r.shipper_picked_at, done_at: r.shipper_done_at, shipper_name: r.shipper_name, home: 'Nhà khách' })}
    <div class="adm-track"><div><span class="subtle">Tài xế</span><b>${r.shipper_name ? `🛵 ${esc(r.shipper_name)}` : 'Chưa có tài xế'}</b>${r.shipper_phone ? `<a href="tel:${esc(r.shipper_phone)}">${esc(r.shipper_phone)}</a>` : ''}</div>
      <div><span class="subtle">Giao tới</span><b>${esc(r.name)}</b><span>${esc(r.address || '—')}</span></div></div>
    <ol class="adm-tl">${tl.map(([t, at]) => `<li class="${at ? 'is-done' : ''}"><b>${esc(t)}</b><span class="subtle">${at && at !== 'x' ? admHm(at) : at ? '' : 'chưa tới'}</span></li>`).join('')}</ol>`;
}
async function admTrack(o) {
  document.querySelector('dialog.adm-trk')?.remove();
  const d = document.createElement('dialog'); d.className = 'modal adm-dlg adm-trk'; d.setAttribute('aria-label', `Theo dõi giao đơn #${o.id}`);
  d.innerHTML = `<div class="modal__head"><h2 class="h-block">Theo dõi giao hàng · #${esc(o.id)}</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div><div class="modal__body" data-trk>${admTrackBody(o)}</div>`;
  document.body.append(d);
  // tự cập nhật trong lúc mở: đọc lại đơn mỗi 8 giây (bảng đơn hàng không vẽ lại khi đang mở hộp thoại)
  let last = JSON.stringify(o);
  const t = setInterval(async () => {
    const { data } = await cloud.sb.from('orders').select('*').eq('id', o.id).maybeSingle();
    if (data && JSON.stringify(data) !== last) { last = JSON.stringify(data); d.querySelector('[data-trk]').innerHTML = admTrackBody(data); shipMapTick(); }
  }, 8000);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
  d.addEventListener('close', () => { clearInterval(t); d.remove(); admRefresh(); });
  d.showModal(); shipMapTick();
}
/* ---------- Nơi nhận tiền hoàn (supabase/tai-khoan-hoan-tien.sql) ----------
 * Khách tự khai (SePay không cho biết tài khoản người chuyển). Admin quét mã VietQR bằng app ngân hàng của quán để
 * chuyển đúng tài khoản, đúng số tiền; tên chủ tài khoản do khách khai nên đối chiếu với tên app ngân hàng hiện ra. */
const admDestText = (r) => r.dest_type === 'wallet' ? 'Số dư LaCa' : r.dest_type === 'cash' ? 'Tiền mặt tại cửa hàng' : r.dest_type === 'momo' ? `Ví MoMo ${r.dest_account}` : r.dest_type === 'bank' ? `${r.dest_bank_name} · ${r.dest_account} · ${r.dest_name}` : '';
// đơn trả bằng cổng thử nghiệm: hoàn tự động về nguồn (supabase/hoan-tien-sandbox.sql)
const ADM_SANDBOX = ['sepay_sandbox', 'momo_sandbox', 'momo_card'];
const admDestCell = (r) => r.dest_type === 'wallet' ? '<b>Số dư LaCa</b><br><span class="subtle">tự hoàn, vào tài khoản ngay</span>' : /^SANDBOX-/i.test(r.provider_ref || '') || (!r.dest_type && ADM_SANDBOX.includes(r.orders?.pay)) ? '<b>Nguồn thanh toán gốc</b><br><span class="badge badge--new">Mô phỏng</span>'
  : r.dest_type ? `<b>${esc(r.dest_type === 'bank' ? r.dest_bank_name : r.dest_type === 'momo' ? 'Ví MoMo' : 'Tiền mặt')}</b>${r.dest_account ? `<br><span style="font-family:Consolas,monospace">${esc(r.dest_account)}</span>` : ''}${r.dest_name ? `<br><span class="subtle">${esc(r.dest_name)}</span>` : ''}`
  : r.status === 'PENDING' && r.method !== 'cod' ? '<span class="adm-ship-find">Chờ khách cung cấp</span>' : '<span class="subtle">—</span>';
// Số dư LaCa của một khách: số dư + 50 dòng sổ gần nhất, điều chỉnh tay (đền bù / sửa sai) bắt buộc lý do
async function admWallet(r) {
  const { data, error } = await cloud.sb.rpc('admin_wallet', { p_user: r.id });
  if (error) { toast(error.message || 'Chưa tải được số dư (đã chạy supabase/so-du-laca.sql chưa?)'); return; }
  const KIND = { refund: 'Hoàn tiền', pay: 'Thanh toán', adjust: 'Điều chỉnh' }, hist = data?.history || [];
  const v = await admAsk({ title: `Số dư LaCa · ${r.name || r.email || ''}`, ok: 'Điều chỉnh số dư',
    body: `Số dư hiện có: <b>${money(data?.balance || 0)}</b>.<br>${hist.length ? hist.slice(0, 12).map((x) => `${new Date(x.at).toLocaleDateString('vi-VN')} · ${KIND[x.kind] || x.kind}${x.order_id ? ` #${esc(x.order_id)}` : ''}: <b>${x.amount > 0 ? '+' : '−'}${money(Math.abs(x.amount))}</b>${x.note && x.kind === 'adjust' ? ` (${esc(x.note)})` : ''}`).join('<br>') : 'Chưa có giao dịch.'}<br><br>Muốn cộng / trừ tay thì nhập số tiền (âm để trừ) và lý do. Mỗi lần điều chỉnh là một dòng sổ mới, không sửa dòng cũ.`,
    fields: [['amount', 'Số tiền (VD 20000 hoặc -20000)', 'text', ''], ['note', 'Lý do (khách sẽ thấy)', 'text', '']] });
  if (!v || !v.amount) return;
  const amt = Math.round(Number(String(v.amount).replace(/[.\s,đ]/g, '')));
  if (!Number.isInteger(amt) || !amt) { toast('Số tiền chưa đúng.'); return; }
  const res = await cloud.sb.rpc('admin_wallet_adjust', { p_user: r.id, p_amount: amt, p_note: v.note });
  if (res.error) { toast(res.error.message); return; }
  toast(`Đã điều chỉnh. Số dư mới: ${money(res.data?.balance || 0)}`);
}
// Hộp thoại hoàn tiền dùng chung (tab Trả hàng "Duyệt hoàn tiền" và tab Hoàn tiền): hiện sẵn mã VietQR tới tài khoản khách khai,
// admin quét bằng app ngân hàng của quán, chuyển xong dán mã giao dịch. Trả về { ref, note } hoặc null khi huỷ.
function admPayRefund({ title, orderId, amount, dest, ok, lead = '' }) {
  const t = dest?.dest_type, cash = t === 'cash' || t === 'wallet', bank = t === 'bank' && dest.dest_bank && dest.dest_account;
  const info = `LACA HOAN TIEN ${orderId}`.slice(0, 50);
  const qr = bank ? `https://img.vietqr.io/image/${encodeURIComponent(dest.dest_bank)}-${encodeURIComponent(dest.dest_account)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(info)}&accountName=${encodeURIComponent(dest.dest_name || '')}` : '';
  const how = bank ? `<div class="adm-qr__wrap"><img src="${esc(qr)}" alt="Mã VietQR chuyển ${money(amount)} tới ${esc(dest.dest_bank_name)} ${esc(dest.dest_account)}" width="300" height="300">
      <dl class="adm-qr__info"><dt>Ngân hàng</dt><dd>${esc(dest.dest_bank_name)}</dd><dt>Số tài khoản</dt><dd>${esc(dest.dest_account)}</dd><dt>Chủ tài khoản</dt><dd>${esc(dest.dest_name)}</dd><dt>Số tiền</dt><dd><b>${money(amount)}</b></dd><dt>Nội dung</dt><dd>${esc(info)}</dd></dl></div>
      <ol class="adm-qr__steps"><li>Mở app ngân hàng của quán, <b>Quét QR</b> (số tiền, nội dung đã điền sẵn).</li><li>App hiện tên người nhận: <b>đối chiếu với "${esc(dest.dest_name)}"</b>, khác tên thì dừng lại, liên hệ khách.</li><li>Chuyển xong, dán <b>mã giao dịch</b> trên biên lai vào ô dưới.</li></ol>`
    : t === 'momo' ? `<p>Chuyển <b>${money(amount)}</b> tới <b>ví MoMo ${esc(dest.dest_account)}</b>, nội dung <b>${esc(info)}</b>, rồi dán mã giao dịch MoMo vào ô dưới.</p>`
    : t === 'wallet' ? `<p>Cộng <b>${money(amount)}</b> vào <b>Số dư LaCa</b> của khách. Không cần mã giao dịch.</p>`
    : cash ? `<p>Hoàn <b>${money(amount)}</b> <b>tiền mặt tại quầy</b> khi khách mang mã đơn #${esc(orderId)} tới. Không cần mã giao dịch.</p>`
    : `<p class="adm-ship-find">Khách chưa khai nơi nhận tiền. Liên hệ khách (số điện thoại ở cột Đơn), chuyển ${money(amount)} rồi dán mã giao dịch.</p>`;
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'modal adm-dlg adm-qr'; d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog" novalidate><div class="modal__head"><h2 class="h-block">${esc(title)}</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div>
      <div class="modal__body adm-fields">${lead ? `<p class="muted" style="margin-top:0">${lead}</p>` : ''}${how}
        <div class="field"><label for="pr-ref">${cash ? 'Số phiếu chi (không bắt buộc)' : 'Mã giao dịch hoàn tiền (bắt buộc)'}</label><input class="input" id="pr-ref" name="ref" autocomplete="off" ${cash ? '' : 'required'} placeholder="${cash ? '' : 'VD: FT26352123456'}"></div>
        <div class="field"><label for="pr-note">Ghi chú gửi khách (không bắt buộc)</label><input class="input" id="pr-note" name="note"></div>
        <p class="subtle" style="margin:0">Khách nhận <b>biên lai hoàn tiền</b> qua email và ở trang theo dõi đơn; điểm LACA tương ứng được trừ.</p></div>
      <div class="adm-dlg__foot"><span class="ferr" role="alert"></span><button class="btn" type="button" data-x>Huỷ</button><button class="btn btn--dark" type="submit">${esc(ok)}</button></div></form>`;
    document.body.append(d);
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) done(null); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    d.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const ref = d.querySelector('#pr-ref').value.trim();
      if (!cash && !ref) { d.querySelector('.ferr').textContent = 'Chuyển tiền xong, dán mã giao dịch trên biên lai rồi mới xác nhận.'; d.querySelector('#pr-ref').focus(); return; }
      if (/^SANDBOX-/i.test(ref)) { d.querySelector('.ferr').textContent = 'Mã SANDBOX- chỉ dành cho hoàn tiền mô phỏng tự động.'; return; }
      done({ ref, note: d.querySelector('#pr-note').value.trim() });
    });
    d.showModal(); d.querySelector('#pr-ref').focus();
  });
}
// Ảnh món lỗi khách gửi: bucket riêng tư return-photos, chỉ admin đọc được; tạo link xem có hạn 10 phút
async function admRetPhotos(r) {
  const { data, error } = await cloud.sb.storage.from('return-photos').createSignedUrls(r.photos || [], 600);
  if (error) { toast('Chưa xem được ảnh: ' + error.message); return; }
  document.querySelector('dialog.adm-ph')?.remove();
  const d = document.createElement('dialog'); d.className = 'modal adm-dlg adm-ph'; d.setAttribute('aria-label', `Ảnh món lỗi yêu cầu #${r.id}`);
  d.innerHTML = `<div class="modal__head"><h2 class="h-block">Ảnh món lỗi · yêu cầu #${r.id}</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div>
    <div class="modal__body"><p class="subtle">Đơn #${esc(r.order_id)} · ${esc(admRetLabel(r.reason))}${r.note ? ` · “${esc(r.note)}”` : ''}</p>
      <div class="adm-ph__grid">${(data || []).map((x, i) => x.signedUrl ? `<a href="${esc(x.signedUrl)}" target="_blank" rel="noopener"><img src="${esc(x.signedUrl)}" alt="Ảnh ${i + 1} khách gửi cho đơn #${esc(r.order_id)}"></a>` : `<p class="subtle">Ảnh ${i + 1} không còn</p>`).join('')}</div></div>`;
  document.body.append(d);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
async function admHistory(o) {
  const { data, error } = await cloud.sb.from('order_status_history').select('*').eq('order_id', o.id).order('created_at');
  const d = document.createElement('dialog'); d.className = 'modal adm-dlg'; d.setAttribute('aria-label', 'Lịch sử đơn');
  const st = (k) => (k ? STATUS[k]?.[0] || k : '—'), pay = (k) => (k && k !== 'NOT_APPLICABLE' ? ADM_PAY[k] || k : '');
  d.innerHTML = `<div class="modal__head"><h2 class="h-block">Lịch sử đơn #${esc(o.id)}</h2><button class="iconbtn" type="button" data-x aria-label="Đóng">${ico('x')}</button></div>
    <div class="modal__body">${error ? `<p>Chưa đọc được lịch sử: ${esc(error.message)}. Kiểm tra đã chạy supabase/olm-level2.sql chưa.</p>` : !data.length ? '<p class="muted">Chưa có bản ghi.</p>'
      : `<div class="table-wrap"><table class="table" style="min-width:0"><thead><tr><th>Lúc</th><th>Trạng thái</th><th>Thanh toán</th><th>Ai</th><th>Ghi chú</th></tr></thead><tbody>${data.map((h) => `<tr><td class="subtle">${admDate(h.created_at)}</td><td>${h.from_status && h.from_status !== h.to_status ? `${st(h.from_status)} → ` : ''}<b>${st(h.to_status)}</b></td><td>${h.from_payment !== h.to_payment && pay(h.to_payment) ? `${pay(h.from_payment) ? `${pay(h.from_payment)} → ` : ''}<b>${pay(h.to_payment)}</b>` : `<span class="subtle">${pay(h.to_payment)}</span>`}</td><td>${ADM_ROLE[h.actor_role] || esc(h.actor_role)}</td><td class="subtle">${esc(h.note || '')}</td></tr>`).join('')}</tbody></table></div>`}</div>`;
  document.body.append(d);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) { d.close(); d.remove(); } });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

/* ================= Popup "Có thay đổi mới" (supabase/thong-bao-admin.sql + supabase/shipper.sql) =================
 * Việc admin cần xử lý (đơn mới, khách huỷ đơn, khách báo lỗi món, khoản cần hoàn, shipper nhận / trả đơn / giao không được) hiện
 * trong MỘT popup giữa màn hình, gom thành danh sách. Popup chỉ tắt khi admin bấm "Đã xem"; trạng thái đã xem lưu
 * trên máy chủ (mark_notifications_read) nên tải lại trang hay mở máy khác vẫn còn việc chưa xem.
 * Đang mở hộp thoại khác (sửa đơn, xác nhận hoàn tiền…) thì popup đợi, không cắt ngang lúc đang gõ. */
const ADMPOP = {
  'admin:new_order': ['🧾', 'orders'], 'admin:cancel': ['❌', 'orders'], 'admin:return': ['⚠️', 'returns'], 'admin:refund': ['💸', 'refunds'],
  'ship:accepted': ['🛵', 'orders'], 'ship:failed': ['❗', 'orders'], 'ship:released': ['↩️', 'orders'],
};
const admPopItems = () => (cloud.notifs || []).filter((n) => !n.read_at && ADMPOP[n.kind]);
const admPopReady = () => cur === 'admin' && (cloud.notifs || []).some((n) => String(n.kind).startsWith('admin:'));
let admPopSeen = new Set(), admPopTitle = null;
function admPopChime() {
  try {
    const c = (admPopChime.c ||= new (window.AudioContext || window.webkitAudioContext)());
    [0, .16].forEach((d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = d ? 1175 : 880; o.connect(g); g.connect(c.destination);
      const t = c.currentTime + d; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.3, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .15); o.start(t); o.stop(t + .16); });
  } catch {} // trình duyệt chặn âm thanh khi admin chưa bấm gì trên trang: bỏ qua
}
// gọi từ cloud.js khi có thông báo mới; trả true = popup lo, không hiện toast nhỏ
function admPopOnNotif(n) {
  if (cur !== 'admin' || !ADMPOP[n.kind]) return false;
  admPopSync(); notify('LaCa · Có thay đổi mới', n.title + (n.body ? ' · ' + n.body : ''));
  return true;
}
function admPopSync() {
  if (cur !== 'admin' || me()?.role !== 'admin') return;
  const items = admPopItems(), d = $('#adm-pop');
  // tiêu đề tab nhấp nháy khi còn việc chưa xem
  if (items.length && !admPopTitle) { const base = document.title; let on = false; admPopTitle = { base, t: setInterval(() => { on = !on; document.title = on ? `(${admPopItems().length}) Có thay đổi mới · LaCa` : base; }, 1200) }; }
  if (!items.length && admPopTitle) { clearInterval(admPopTitle.t); document.title = admPopTitle.base; admPopTitle = null; }
  if (!items.length) { if (d?.open) d.close(); return; }
  const fresh = items.some((n) => !admPopSeen.has(n.id)); items.forEach((n) => admPopSeen.add(n.id));
  if (!d?.open && $('dialog[open]')) return; // đợi admin đóng hộp thoại đang dùng (admPopSync chạy lại mỗi 3 giây)
  let p = d;
  if (!p) {
    p = document.createElement('dialog'); p.id = 'adm-pop'; p.className = 'modal adm-pop'; p.setAttribute('aria-labelledby', 'adm-pop-h');
    p.addEventListener('cancel', (e) => e.preventDefault()); // phải bấm "Đã xem", Esc không tắt
    p.addEventListener('click', admPopClick);
    document.body.append(p);
  }
  const sig = items.map((n) => n.id).join(','); if (p.open && p.dataset.sig === sig) return; p.dataset.sig = sig; // không vẽ lại khi không có gì mới
  p.innerHTML = `<div class="adm-pop__head"><span class="adm-pop__bell" aria-hidden="true">🔔</span><div><h2 id="adm-pop-h" class="h-block">Có ${items.length} thay đổi mới</h2><p class="subtle">Xem từng việc hoặc bấm "Đã xem tất cả" để tắt thông báo.</p></div></div>
    <ul class="adm-pop__list">${items.map((n) => `<li class="adm-pop__item"><span class="adm-pop__ico" aria-hidden="true">${ADMPOP[n.kind][0]}</span><div><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ''}<small class="subtle">${bellAgo(n.created_at)}</small></div><button class="btn btn--sm" type="button" data-pop-go="${n.id}">Xem</button></li>`).join('')}</ul>
    <div class="adm-pop__foot"><button class="btn btn--dark" type="button" data-pop-ok>Đã xem tất cả</button></div>`;
  if (!p.open) p.showModal();
  if (fresh) admPopChime();
}
async function admPopRead(ids) {
  (cloud.notifs || []).forEach((n) => { if (ids.includes(n.id)) n.read_at = new Date().toISOString(); });
  bellRender(); admPopSync();
  const { error } = await cloud.sb.rpc('mark_notifications_read', { p_ids: ids }); if (error) console.warn('[admin] mark read', error.message);
}
function admPopClick(e) {
  const g = e.target.closest('[data-pop-go]');
  if (g) { const n = (cloud.notifs || []).find((x) => String(x.id) === g.dataset.popGo); if (!n) return; admPopRead([n.id]); go('admin-' + ADMPOP[n.kind][1]); return; }
  if (e.target.closest('[data-pop-ok]')) admPopRead(admPopItems().map((n) => n.id));
}
setInterval(admPopSync, 3000);
