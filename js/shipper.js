/* LaCa Coffee · LaCa Driver — app tài xế mô phỏng kiểu Be / ShopeeFood (supabase/shipper.sql)
 * - Đăng nhập bằng tài khoản được admin cấp quyền "Shipper" (phiên đăng nhập riêng, không đụng phiên admin/khách).
 * - Bật "Sẵn sàng nhận đơn": đơn mới tới qua Realtime (bảng notifications) → chuông + rung + thông báo trình duyệt.
 * - Nhận đơn → Đã lấy hàng → Đã giao / Giao không thành công; mỗi bước gọi một hàm trong database,
 *   database kiểm quyền + máy trạng thái rồi báo cho admin và khách.
 */
const SUPABASE_URL = 'https://olokivnwaldbubjzvzau.supabase.co';
// anon key công khai (giống js/cloud.js); quyền thật nằm ở các hàm trong supabase/shipper.sql
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9sb2tpdm53YWxkYnVianp2emF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE2OTM1NTMsImV4cCI6MjEwNzI2OTU1M30.ibs6LpiJnRldQYaBBQ0te8MO5DeJ7gJnzfz9571YEsU';
const sb = window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storageKey: 'laca-driver-auth', persistSession: true } }) : null;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (Number(n) || 0).toLocaleString('vi-VN').replace(/,/g, '.') + 'đ';
const hhmm = (t) => t ? new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000)); return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : `${Math.floor(m / 60)} giờ trước`; };
const SHIP = { fast: 'Hoả tốc 30 phút', std: 'Tiêu chuẩn 1 giờ' };
const SIZE = { S: 'Nhỏ', M: 'Vừa', L: 'Lớn' };
const TOP = { tranchau: 'Trân châu đen', thach: 'Thạch cà phê', kemmuoi: 'Kem muối', shot: 'Thêm shot espresso' };
const REASONS = ['Khách không nghe máy', 'Sai địa chỉ', 'Khách hẹn giao lại', 'Khách từ chối nhận'];
let F = null, tab = 'pool', uid = null, ch = null, seen = new Set(), busy = false, mute = true; // mute: lần tải đầu / vừa bật nhận đơn thì không đổ chuông cho đơn đang có sẵn

/* ---------- tiện ích giao diện ---------- */
function toast(m) { const t = $('#drv-toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500); }
let actx;
function chime() { // chuông "ting ting" tạo bằng Web Audio, không cần file âm thanh
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, .18, .36].forEach((d, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i === 2 ? 1320 : 988; o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime + d; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .16); o.start(t); o.stop(t + .17); });
  } catch {}
  navigator.vibrate?.([200, 100, 200]);
}
function sysNotify(title, body) { try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, tag: 'laca-driver' }); } catch {} }
const opts = (o = {}) => [o.size && `Size ${SIZE[o.size] || o.size}`, o.sugar, o.ice, ...(o.tops || []).map((t) => TOP[t] || t)].filter(Boolean).join(' · ');
const payBox = (o) => o.cod !== undefined ? (o.cod ? `<span class="drv-cod">Thu hộ ${money(o.total)}</span>` : '<span class="drv-paid">Đã thanh toán</span>')
  : o.pay === 'cod' && o.payment_status !== 'PAID' ? `<div class="drv-money drv-money--cod"><span>Thu tiền mặt của khách</span><b>${money(o.total)}</b></div>`
  : o.pay === 'cod' ? `<div class="drv-money"><span>Đã thu tiền mặt</span><b>${money(o.total)}</b></div>` : '<div class="drv-money"><span>Khách đã thanh toán online</span><b>Không thu tiền</b></div>';

/* ---------- đăng nhập ---------- */
function renderLogin(msg = '') {
  $('#drv-tabs').hidden = true; $('#drv-top-r').innerHTML = ''; $('#drv-me').textContent = '';
  $('#drv').innerHTML = `<section class="drv-card drv-login"><h1>Đăng nhập tài xế</h1><p class="drv-muted">Dùng tài khoản LaCa đã được quản lý cấp quyền <b>Shipper</b>.</p>
    <form id="drv-login" novalidate><label for="dl-e">Email</label><input id="dl-e" class="input" type="email" autocomplete="username" required>
    <label for="dl-p">Mật khẩu</label><input id="dl-p" class="input" type="password" autocomplete="current-password" required>
    <p class="drv-err" role="alert">${esc(msg)}</p><button class="btn btn--go btn--block drv-big" type="submit">Đăng nhập</button></form></section>`;
}
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'drv-login') return; e.preventDefault();
  const email = $('#dl-e').value.trim(), password = $('#dl-p').value, err = e.target.querySelector('.drv-err'), b = e.target.querySelector('button');
  if (!email || !password) { err.textContent = 'Nhập email và mật khẩu.'; return; }
  b.disabled = true; err.textContent = '';
  const { error } = await sb.auth.signInWithPassword({ email, password });
  b.disabled = false;
  if (error) { err.textContent = /invalid/i.test(error.message) ? 'Sai email hoặc mật khẩu.' : error.message; return; }
  start();
});

/* ---------- dữ liệu ---------- */
async function load(quiet = true) {
  const { data, error } = await sb.rpc('shipper_feed');
  if (error) {
    if (/Shipper/.test(error.message)) { await sb.auth.signOut(); stop(); renderLogin(error.message); return; }
    if (!quiet) toast(error.message); return;
  }
  const fresh = (data.pool || []).filter((o) => !seen.has(o.id));
  if (!mute && fresh.length && data.me.online) { chime(); popup(fresh[0]); sysNotify('LaCa Driver · Có đơn mới', `#${fresh[0].id} · ${fresh[0].address || ''}`); }
  (data.pool || []).forEach((o) => seen.add(o.id)); mute = false;
  if (!F && (data.active || []).length) tab = 'active';
  F = data; render();
}
async function act(fn, args, okMsg) {
  if (busy) return false; busy = true;
  const { error } = await sb.rpc(fn, args); busy = false;
  if (error) { toast(error.message); await load(); return false; }
  if (okMsg) toast(okMsg); await load(); return true;
}

/* ---------- giao diện chính ---------- */
function render() {
  if (!F) return;
  const me = F.me;
  $('#drv-me').textContent = me.name || 'Tài xế';
  $('#drv-top-r').innerHTML = `<label class="drv-switch"><input type="checkbox" id="drv-online"${me.online ? ' checked' : ''}><span class="drv-switch__ui" aria-hidden="true"></span><span>${me.online ? 'Sẵn sàng' : 'Đang nghỉ'}</span></label><button class="drv-out" type="button" id="drv-out" aria-label="Đăng xuất">Thoát</button>`;
  $('#drv-tabs').hidden = false;
  document.querySelectorAll('[data-tab]').forEach((b) => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.querySelector('[data-count=pool]').textContent = F.pool.length ? F.pool.length : '';
  document.querySelector('[data-count=active]').textContent = F.active.length ? F.active.length : '';
  $('#drv').innerHTML = tab === 'pool' ? poolHTML() : tab === 'active' ? activeHTML() : todayHTML();
  if (typeof shipMapTick === 'function') shipMapTick();
}
function poolHTML() {
  if (!F.me.online) return `<section class="drv-empty"><div class="drv-empty__ico">😴</div><h2>Bạn đang nghỉ</h2><p>Bật <b>Sẵn sàng</b> ở góc trên để bắt đầu nhận đơn. Có đơn mới, máy sẽ đổ chuông.</p><button class="btn btn--go drv-big" type="button" data-online="1">Bắt đầu nhận đơn</button></section>`;
  if (!F.pool.length) return `<section class="drv-empty"><div class="drv-radar" aria-hidden="true"><i></i><i></i><span>🛵</span></div><h2>Đang tìm đơn quanh bạn…</h2><p>Giữ trang này mở, máy sẽ đổ chuông khi có đơn mới.</p></section>`;
  return F.pool.map((o) => `<article class="drv-card drv-job">
      <div class="drv-job__top"><b>#${esc(o.id)}</b><span class="drv-muted">${ago(o.created_at)}</span></div>
      <p class="drv-addr">📍 ${esc(o.address || 'Giao tận nơi')}</p>
      <div class="drv-tags"><span>${o.count} món</span><span>${SHIP[o.ship] || ''}</span>${payBox(o)}</div>
      <div class="drv-job__foot"><div><span class="drv-muted">Thu nhập</span><b class="drv-fee">${money(o.fee)}</b></div><button class="btn btn--go drv-big" type="button" data-accept="${esc(o.id)}">Nhận đơn</button></div>
    </article>`).join('');
}
const STEPS = [['accepted', 'Đã nhận'], ['picked', 'Đã lấy hàng'], ['done', 'Đã giao']];
function activeHTML() {
  if (!F.active.length) return `<section class="drv-empty"><div class="drv-empty__ico">📦</div><h2>Chưa có đơn đang giao</h2><p>Nhận đơn ở mục <b>Đơn mới</b>.</p></section>`;
  return F.active.map((o) => {
    const at = o.status === 'shipping' || o.status === 'delivery_failed' ? 1 : 0;
    return `<article class="drv-card drv-run">
      <div class="drv-job__top"><b>#${esc(o.id)}</b><span class="drv-muted">Nhận lúc ${hhmm(o.accepted_at)}</span></div>
      <ol class="drv-steps">${STEPS.map(([, t], i) => `<li class="${i <= at ? 'is-done' : i === at + 1 ? 'is-now' : ''}">${t}</li>`).join('')}</ol>
      ${shipMap({ status: o.status, ship: o.ship, accepted_at: o.accepted_at, picked_at: o.picked_at, shipper_name: F.me.name, home: 'Khách' })}
      ${payBox(o)}
      <dl class="drv-info"><dt>Khách</dt><dd>${esc(o.name)}</dd><dt>Điện thoại</dt><dd><a href="tel:${esc(o.phone)}">${esc(o.phone)} · Gọi</a></dd>
        <dt>Giao tới</dt><dd>${esc(o.address || '—')}${o.address ? ` · <a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}">Chỉ đường</a>` : ''}</dd></dl>
      <details class="drv-items"><summary>Món (${o.items.reduce((a, i) => a + i.qty, 0)}) · lấy tại LaCa Coffee</summary><ul>${o.items.map((i) => `<li><b>${esc(i.name)} × ${i.qty}</b>${opts(i.o) ? `<span>${esc(opts(i.o))}</span>` : ''}${i.note ? `<span>Ghi chú: ${esc(i.note)}</span>` : ''}</li>`).join('')}</ul></details>
      ${o.status === 'delivery_failed' ? `<p class="drv-note">Đã báo giao không thành công${o.delivery_note ? `: ${esc(o.delivery_note)}` : ''}. Liên hệ được khách thì bấm <b>Giao lại</b>; không giao được nữa thì <b>Trả đơn</b> để cửa hàng xử lý.</p>
          <div class="drv-acts"><button class="btn btn--go btn--block drv-big" type="button" data-pick="${esc(o.id)}">Giao lại</button><button class="btn btn--block" type="button" data-release="${esc(o.id)}">Trả đơn cho cửa hàng</button></div>`
        : o.status === 'shipping' ? `<div class="drv-acts"><button class="btn btn--go btn--block drv-big" type="button" data-done="${esc(o.id)}">${o.pay === 'cod' && o.payment_status !== 'PAID' ? `Đã giao & thu ${money(o.total)}` : 'Đã giao cho khách'}</button><button class="btn btn--block" type="button" data-fail="${esc(o.id)}">Giao không thành công</button></div>`
        : `<div class="drv-acts"><button class="btn btn--go btn--block drv-big" type="button" data-pick="${esc(o.id)}">Đã lấy hàng, bắt đầu giao</button><button class="btn btn--block" type="button" data-release="${esc(o.id)}">Trả đơn</button></div>`}
    </article>`;
  }).join('');
}
function todayHTML() {
  const h = F.history || [], done = h.filter((o) => ['done', 'completed'].includes(o.status));
  const cod = done.filter((o) => o.cod).reduce((a, o) => a + o.total, 0), fee = done.reduce((a, o) => a + (o.fee || 0), 0);
  return `<section class="drv-stats"><div><b>${done.length}</b><span>đơn đã giao</span></div><div><b>${money(fee)}</b><span>thu nhập</span></div><div><b>${money(cod)}</b><span>tiền COD cần nộp</span></div></section>
    ${h.length ? `<section class="drv-card"><h2>Đơn hôm nay</h2><ul class="drv-hist">${h.map((o) => `<li><div><b>#${esc(o.id)}</b><span class="drv-muted">${hhmm(o.done_at)} · ${esc(o.address || '')}</span></div><span>${o.cod ? `COD ${money(o.total)}` : 'Online'}</span></li>`).join('')}</ul></section>` : '<p class="drv-muted" style="text-align:center">Chưa giao đơn nào hôm nay.</p>'}`;
}

/* ---------- popup đơn mới (giống app tài xế) ---------- */
function popup(o) {
  const p = $('#drv-pop');
  p.innerHTML = `<div class="drv-pop__card"><span class="drv-pop__tag">🔔 Đơn mới</span><h2 id="drv-pop-h">#${esc(o.id)}</h2><p class="drv-addr">📍 ${esc(o.address || 'Giao tận nơi')}</p>
    <div class="drv-tags"><span>${o.count} món</span>${payBox(o)}<span>Thu nhập ${money(o.fee)}</span></div>
    <div class="drv-pop__row"><button class="btn" type="button" data-pop-x>Bỏ qua</button><button class="btn btn--go drv-big" type="button" data-accept="${esc(o.id)}">Nhận đơn</button></div></div>`;
  p.hidden = false; clearTimeout(popup.t); popup.t = setTimeout(() => { p.hidden = true; }, 30000);
}

/* ---------- hộp xác nhận ---------- */
function ask(kind, id) {
  const o = F.active.find((x) => x.id === id); if (!o) return;
  const d = $('#drv-dlg'), cod = o.pay === 'cod' && o.payment_status !== 'PAID';
  const T = {
    done: ['Xác nhận đã giao?', `Đơn <b>#${esc(o.id)}</b> chuyển sang <b>Đã giao</b>${cod ? ` và ghi nhận <b>đã thu ${money(o.total)}</b> tiền mặt` : ''}.`, 'Ghi chú (không bắt buộc)', 'Xác nhận đã giao'],
    fail: ['Giao không thành công', 'Chọn hoặc ghi lý do. Khách và cửa hàng sẽ thấy lý do này.', 'Lý do (bắt buộc)', 'Gửi báo cáo'],
    release: ['Trả đơn?', 'Chưa lấy hàng: đơn quay lại danh sách chờ để tài xế khác nhận. Đã giao không thành công: đơn chuyển về cửa hàng xử lý.', 'Lý do (không bắt buộc)', 'Trả đơn'],
  }[kind];
  d.innerHTML = `<form method="dialog" novalidate><h2 id="drv-dlg-h">${T[0]}</h2><p>${T[1]}</p>
    ${kind === 'fail' ? `<div class="drv-chips">${REASONS.map((r) => `<button class="drv-chip" type="button" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}
    <label class="drv-lbl" for="dd-n">${T[2]}</label><input id="dd-n" class="input" maxlength="300">
    <p class="drv-err" role="alert"></p><div class="drv-row"><button class="btn" value="cancel">Huỷ</button><button class="btn btn--dark" value="ok">${T[3]}</button></div></form>`;
  const f = d.querySelector('form'), n = d.querySelector('#dd-n'), err = d.querySelector('.drv-err');
  d.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { n.value = b.dataset.r; err.textContent = ''; n.focus(); }));
  f.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'ok') return; e.preventDefault();
    const note = n.value.trim();
    if (kind === 'fail' && !note) { err.textContent = 'Ghi lý do giao không thành công.'; n.focus(); return; }
    e.submitter.disabled = true;
    const ok = kind === 'done' ? await act('shipper_deliver', { p_id: id, p_note: note }, cod ? `Đã giao, nhớ nộp ${money(o.total)} cho cửa hàng` : 'Đã giao xong. Cảm ơn bạn!')
      : kind === 'fail' ? await act('shipper_fail', { p_id: id, p_note: note }, 'Đã báo cửa hàng')
      : await act('shipper_release', { p_id: id, p_note: note }, 'Đã trả đơn');
    if (ok && kind === 'release') { tab = 'pool'; render(); }
    if (e.submitter) e.submitter.disabled = false;
    if (ok) d.close();
  });
  d.showModal();
}

/* ---------- sự kiện ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target;
  const tb = t.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const ac = t.closest('[data-accept]');
  if (ac) { $('#drv-pop').hidden = true; ac.disabled = true; if (await act('shipper_accept', { p_id: ac.dataset.accept }, 'Đã nhận đơn! Tới LaCa Coffee lấy món nhé.')) { tab = 'active'; render(); } else ac.disabled = false; return; }
  if (t.closest('[data-pop-x]')) { $('#drv-pop').hidden = true; return; }
  const pk = t.closest('[data-pick]'); if (pk) { pk.disabled = true; await act('shipper_pickup', { p_id: pk.dataset.pick }, F.active.find((x) => x.id === pk.dataset.pick)?.status === 'delivery_failed' ? 'Đang giao lại. Khách đã được báo.' : 'Bắt đầu giao. Khách đã được báo.'); return; }
  for (const k of ['done', 'fail', 'release']) { const b = t.closest(`[data-${k}]`); if (b) return ask(k, b.dataset[k]); }
  if (t.closest('[data-online]')) return setOnline(true);
  if (t.closest('#drv-out')) { await setOnline(false, true); await sb.auth.signOut(); stop(); renderLogin(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'drv-online') setOnline(e.target.checked); });
async function setOnline(on, quiet) {
  if (on) { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); } catch {} chime(); } // không chờ người dùng trả lời hộp xin quyền // bấm nút = cho phép phát âm thanh
  const { error } = await sb.rpc('shipper_set_online', { p_online: on });
  if (error) { if (!quiet) toast(error.message); return; }
  if (!quiet) { toast(on ? 'Bạn đang sẵn sàng nhận đơn' : 'Đã tạm nghỉ, sẽ không nhận đơn mới'); if (on) tab = 'pool'; }
  mute = true; await load();
}

/* ---------- Realtime + dự phòng ---------- */
function listen() {
  if (ch || !uid) return;
  ch = sb.channel('driver-' + uid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, ({ new: n }) => { if (n?.kind === 'ship:cancelled') { toast(n.title + '. ' + (n.body || '')); chime(); } load(); }).subscribe();
}
function stop() { if (ch) { sb.removeChannel(ch); ch = null; } F = null; uid = null; seen = new Set(); mute = true; }
async function start() {
  const { data } = await sb.auth.getSession(); uid = data.session?.user?.id || null;
  if (!uid) return renderLogin();
  await load(false); listen();
}
// đơn bị tài xế khác nhận / cửa hàng đổi trạng thái: tải lại khi quay lại trang và mỗi 10 giây
document.addEventListener('visibilitychange', () => { if (!document.hidden && F) load(); });
setInterval(() => { if (F && !$('#drv-dlg').open) load(); }, 10000);
if (!sb) $('#drv').innerHTML = '<p class="drv-err">Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.</p>'; else start();
