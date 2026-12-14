/* LaCa Coffee · Bản đồ tài xế MÔ PHỎNG (không dùng GPS) — dùng chung cho trang khách, admin và app shipper.
 * Vị trí xe được ƯỚC TÍNH theo thời gian từ các mốc thật trong database (supabase/shipper.sql):
 *   chưa có tài xế  → nhấp nháy ở cửa hàng ("Đang tìm tài xế")
 *   đã nhận đơn     → xe chạy tới cửa hàng (~4 phút)                từ shipper_accepted_at
 *   đã lấy hàng     → xe chạy từ cửa hàng tới nhà khách (Hoả tốc ~18 phút, Tiêu chuẩn ~30 phút) từ shipper_picked_at
 *   giao không được → xe dừng gần nhà khách · đã giao → xe ở nhà khách
 * Cách dùng: shipMap({ status, ship, accepted_at, picked_at, done_at, shipper_name, home }) trả về HTML (home: nhãn điểm giao);
 * chèn vào trang rồi gọi shipMapTick() (tự chạy lại mỗi 3 giây cho mọi bản đồ đang hiện).
 */
const SHIPMAP_ETA = { fast: 18, std: 30 }; // phút giao sau khi lấy hàng
const SHIPMAP_TO_SHOP = 4; // phút tài xế tới cửa hàng sau khi nhận đơn
const shipmapTime = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

function shipMap(d) {
  const data = esc(JSON.stringify({ status: d.status, ship: d.ship, accepted_at: d.accepted_at || null, picked_at: d.picked_at || null, done_at: d.done_at || null, shipper: !!(d.shipper_name || d.accepted_at) }));
  // khối nhà, công viên, sông: vẽ một lần, không mang ý nghĩa địa lý thật
  const blocks = [[20, 20, 100, 52], [140, 20, 70, 52], [230, 20, 170, 32], [420, 20, 120, 32], [560, 20, 60, 32], [20, 92, 100, 88], [260, 70, 140, 42], [440, 90, 100, 50], [560, 90, 60, 90], [20, 220, 200, 44], [260, 150, 140, 50], [260, 220, 140, 44], [440, 160, 100, 104], [560, 200, 60, 64]];
  return `<figure class="shipmap" data-shipmap="${data}">
    <svg viewBox="0 0 640 280" role="img" aria-label="Bản đồ mô phỏng đường giao hàng từ LaCa Coffee tới địa chỉ nhận">
      <rect width="640" height="280" fill="#EDE5D0"/>
      ${blocks.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#F8F3E6" stroke="#DCD2BA"/>`).join('')}
      <rect x="140" y="92" width="100" height="88" rx="10" fill="#CFE3B0" stroke="#B6CF91"/><text x="190" y="141" text-anchor="middle" font-size="11" fill="#5F7A3A">Công viên</text>
      <path d="M0 268 C120 250 200 282 330 262 S520 240 640 258" fill="none" stroke="#A9D3EC" stroke-width="14" opacity=".8"/>
      <path class="shipmap__route" d="M110 200 H250 V130 H420 V80 H545" fill="none" stroke="#221A17" stroke-opacity=".25" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 12"/>
      <path class="shipmap__done" d="M110 200 H250 V130 H420 V80 H545" fill="none" stroke="#C9DA2A" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="shipmap__to" d="M250 40 V60 H130 V200 H110" fill="none" stroke="none"/>
      <g transform="translate(110 200)"><circle class="shipmap__pulse" r="16" fill="#C9DA2A" opacity=".5"/><circle r="15" fill="#351E16"/><text y="5" text-anchor="middle" font-size="14">☕</text></g>
      <text x="110" y="234" text-anchor="middle" font-size="12" font-weight="700" fill="#221A17">LaCa Coffee</text>
      <g transform="translate(545 80)"><path d="M0 14 C-14 -2 -14 -20 0 -20 C14 -20 14 -2 0 14Z" transform="translate(0 -14)" fill="#F26321" stroke="#221A17" stroke-width="2"/><text y="-27" text-anchor="middle" font-size="12">🏠</text></g>
      <text x="545" y="102" text-anchor="middle" font-size="12" font-weight="700" fill="#221A17">${esc(d.home || 'Nhà bạn')}</text>
      <g class="shipmap__car" style="display:none"><circle r="17" fill="#fff" stroke="#221A17" stroke-width="2.5"/><text y="6" text-anchor="middle" font-size="18">🛵</text></g>
    </svg>
    <figcaption><b class="shipmap__cap">Đang tải…</b><span class="shipmap__sub"></span><small>Bản đồ mô phỏng: vị trí tài xế ước tính theo thời gian, không dùng GPS.</small></figcaption>
  </figure>`;
}

function shipMapTick() {
  const now = Date.now();
  document.querySelectorAll('.shipmap[data-shipmap]').forEach((fig) => {
    let d; try { d = JSON.parse(fig.dataset.shipmap); } catch { return; }
    const route = fig.querySelector('.shipmap__route'), done = fig.querySelector('.shipmap__done'), to = fig.querySelector('.shipmap__to'), car = fig.querySelector('.shipmap__car');
    const cap = fig.querySelector('.shipmap__cap'), sub = fig.querySelector('.shipmap__sub'), pulse = fig.querySelector('.shipmap__pulse');
    if (!route?.getTotalLength) return;
    const L = route.getTotalLength(), eta = (SHIPMAP_ETA[d.ship] || 25) * 60000;
    let path = null, p = 0, c = '', s = '', onRoute = 0;
    if (['done', 'completed'].includes(d.status)) { path = route; p = 1; onRoute = 1; c = 'Đã giao tới nơi'; s = d.done_at ? `Lúc ${shipmapTime(d.done_at)}` : ''; }
    else if (d.status === 'delivery_failed') { path = route; p = .96; onRoute = .96; c = 'Tài xế chưa giao được'; s = 'LaCa sẽ liên hệ để hẹn giao lại'; }
    else if (d.status === 'shipping' && d.picked_at) {
      const t = now - Date.parse(d.picked_at); path = route; p = Math.min(.95, Math.max(0, t / eta)); onRoute = p;
      const left = Math.max(1, Math.round((eta - t) / 60000)), at = new Date(Date.parse(d.picked_at) + eta);
      c = t < eta ? `Đang giao · còn khoảng ${left} phút` : 'Tài xế sắp tới nơi'; s = `Dự kiến tới lúc ${shipmapTime(at)}`;
    } else if (d.shipper && d.accepted_at && ['confirmed', 'making'].includes(d.status)) {
      const t = now - Date.parse(d.accepted_at); path = to; p = Math.min(1, Math.max(0, t / (SHIPMAP_TO_SHOP * 60000)));
      c = p < 1 ? 'Tài xế đang tới cửa hàng lấy món' : 'Tài xế đã tới cửa hàng, chờ lấy món'; s = d.status === 'making' ? 'Barista đang pha món' : '';
    } else if (['confirmed', 'making'].includes(d.status)) { c = 'Đang tìm tài xế gần bạn…'; s = 'Đơn sẽ được giao ngay khi có tài xế nhận'; }
    else if (d.status === 'shipping') { path = route; p = .5; onRoute = .5; c = 'Đơn đang được giao'; }
    done.style.strokeDasharray = `${L * onRoute} ${L}`;
    pulse?.classList.toggle('is-on', !d.shipper && ['confirmed', 'making'].includes(d.status));
    if (path) { const pt = path.getPointAtLength(path.getTotalLength() * p); car.style.display = ''; car.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`); }
    else car.style.display = 'none';
    cap.textContent = c; sub.textContent = s;
  });
}
setInterval(shipMapTick, 3000);
