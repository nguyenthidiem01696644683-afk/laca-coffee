/* Trang "LaCa Mùa Lễ Hội" */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = (n) => n.toLocaleString('vi-VN') + 'đ';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const SHIP = 15000;

  // ---- events: same shape, different content ----
  const EVENTS = [
    { id: '2010', name: '20/10', title: 'Tri ân phái đẹp', icon: 'flower', start: new Date(2026, 9, 1), end: new Date(2026, 9, 20, 23, 59, 59),
      tag: 'Phụ nữ Việt Nam 20/10', h1: 'Tặng nàng <em>một ly hồng</em>', lead: 'Ba món mới chỉ có trong mùa 20/10, kèm thiệp viết tay miễn phí. Hoá đơn tại quán từ 100.000đ còn được tự tay trang trí một chiếc ly thuỷ tinh mang về.',
      img: 'img/tt-nganhoa.webp', alt: 'Ly Ngàn Hoa Trao Nàng với hoa hồng, thạch hoa hồng và kem cheese', cap: 'Ngàn hoa trao nàng', badge: 'Thiệp<br>miễn phí',
      offers: [
        { code: 'NANG20', stub: '−20%', title: 'Giảm 20% cả đơn', cond: 'Đơn từ 99.000đ, giảm tối đa 40.000đ', k: 'pct', v: 20, max: 40000, min: 99000 },
        { code: 'HOATANG', stub: '−25K', title: 'Giảm 25.000đ khi có 2 ly', cond: 'Đơn có từ 2 ly nước trở lên', k: 'cups', v: 25000, cups: 2 },
        { code: 'SHIPNANG', stub: 'Free ship', title: 'Miễn phí giao hàng', cond: 'Đơn từ 80.000đ, giao trong 3km', k: 'ship', min: 80000 } ],
      dishes: [
        { id: 'nganhoa', name: 'Ngàn Hoa Trao Nàng', price: 45000, img: 'img/tt-nganhoa.webp', tag: 'Món mới', desc: 'Trà lài, kem cheese, thạch hoa hồng, thạch lá dứa và dâu tây tươi.', cup: 1 },
        { id: 'xoaicamsa', name: 'Trà Xoài Cam Sả', price: 42000, img: 'img/tt-xoaicamsa.webp', tag: 'Món mới', desc: 'Trà ô long, xoài tươi, cam, sả thơm và thạch trái cây giòn.', cup: 1 },
        { id: 'hongtra', name: 'Hồng Trà Sen Nhài', price: 42000, img: 'img/tt-hongtra.webp', tag: 'Món mới', desc: 'Hồng trà, hoa sen, nhài, hạt sen, thạch sen và trân châu trắng.', cup: 1 },
        { id: 'lemodau', name: 'Lemonade Dâu Tây', price: 39000, old: 45000, img: 'img/w-lemonade-dau.webp', tag: 'Hồng rực', desc: 'Dâu tây Đà Lạt, chanh vàng và soda sủi tăm.', cup: 1 },
        { id: 'tralai', name: 'Trà Lài Dâu Neon', price: 45000, img: 'img/tra-lai-dau.webp', tag: 'Dịu dàng', desc: 'Trà lài ủ lạnh, dâu tây và sữa hạnh nhân.', cup: 1 },
        { id: 'mochi', name: 'Mochi Dâu Tây', price: 25000, img: 'img/mochi-dau.webp', tag: 'Ăn kèm', desc: 'Vỏ nếp dẻo, nhân kem sữa và nguyên trái dâu.', cup: 0 } ],
      acts: ['glass', 'card'],
      rules: [ ['Thời gian', ['01/10 – 20/10/2026, áp dụng cả giao hàng và mua tại quán.']], ['Mã ưu đãi', ['Mỗi đơn dùng 1 mã.', 'Mã NANG20 giảm tối đa 40.000đ.', 'Không áp dụng cùng thẻ tích ly.']], ['Trang trí ly thuỷ tinh', ['Áp dụng cho hoá đơn dùng tại quán từ 100.000đ (tính sau khi trừ mã giảm giá), từ 01/10 đến 20/10/2026.', 'Mỗi hoá đơn nhận 1 ly thuỷ tinh 350ml và 1 bộ trang trí: sticker hoa, bút vẽ kính, ruy băng.', 'Giữ bộ trước để chắc chắn còn ly. Mã giữ chỗ có hiệu lực trong khung giờ đã chọn.', 'Bút vẽ kính an toàn thực phẩm. Rửa tay nhẹ nhàng, không dùng máy rửa chén.']], ['Thiệp viết tay', ['Mỗi đơn kèm 1 thiệp, tối đa 120 ký tự.', 'Nhân viên viết tay và gói cùng ly nước.']] ] },
    { id: 'halloween', name: 'Halloween', title: 'Đêm hội bí ngô', icon: 'pumpkin', start: new Date(2026, 9, 25), end: new Date(2026, 9, 31, 23, 59, 59),
      tag: 'Halloween 25 – 31/10', h1: 'Đêm hội <em>bí ngô</em>', lead: 'Socola bí ngô, trà sữa đầu lâu, soda phù thuỷ. Hoá trang tới quán là có topping miễn phí, đi nhóm 4 người còn được thêm 1 ly.',
      img: 'img/hw-khoaimon.webp', alt: 'Ly trà sữa khoai môn tím với kem, kẹo bắp và đầu lâu bí ngô', cap: 'Trick or treat?', badge: 'Hoá trang<br>free topping',
      offers: [
        { code: 'BOO31', stub: '−31K', title: 'Giảm 31.000đ', cond: 'Đơn từ 131.000đ', k: 'fixed', v: 31000, min: 131000 },
        { code: 'TRICK3', stub: '3 tặng 1', title: 'Mua 3 ly tặng ly rẻ nhất', cond: 'Áp dụng món nước trong menu sự kiện', k: 'b3g1' },
        { code: 'HOATRANG', stub: 'Topping', title: 'Free topping khi hoá trang', cond: 'Dùng tại quán, xuất trình mã ở quầy', k: 'store' } ],
      dishes: [
        { id: 'socola', name: 'Socola Bí Ngô', price: 45000, img: 'img/hw-socola.webp', tag: 'Ấm áp', desc: 'Socola nóng, marshmallow nướng, bánh quy bí ngô và bóng ma kẹo dẻo.', cup: 1 },
        { id: 'khoaimon', name: 'Trà Sữa Khoai Môn Đầu Lâu', price: 49000, img: 'img/hw-khoaimon.webp', tag: 'Tím ma quái', desc: 'Khoai môn tím, trân châu đen, kem tươi rắc kẹo bắp và đầu lâu bí ngô.', cup: 1 },
        { id: 'soda', name: 'Soda Phù Thuỷ', price: 39000, img: 'img/hw-soda.webp', tag: 'Xanh độc dược', desc: 'Soda táo xanh sủi tăm, viền siro dâu "nhỏ giọt" và nhãn con mắt.', cup: 1 } ],
      acts: ['costume'],
      rules: [ ['Thời gian', ['25/10 – 31/10/2026. Mở bán và mở mã lúc 00:00 ngày 25/10.']], ['Hoá trang nhận topping', ['Hoá trang bất kỳ (mũ, mặt nạ, trang điểm) khi tới quán.', 'Mỗi người 1 topping/ngày.']], ['Mã ưu đãi', ['Mỗi đơn dùng 1 mã.', 'TRICK3 tặng ly có giá thấp nhất trong 3 ly.']] ] },
    { id: 'noel', name: 'Giáng sinh', title: 'Sắp công bố', icon: 'star4', start: new Date(2026, 11, 20), end: new Date(2026, 11, 25, 23, 59, 59), tba: true }
  ];
  const ALL_DISHES = Object.fromEntries(EVENTS.flatMap((e) => (e.dishes || []).map((d) => [d.id, { ...d, ev: e.id }])));

  // ---- per-viewer memory (best effort) ----
  const store = { get(k, d) { try { const v = localStorage.getItem('laca-ev:' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('laca-ev:' + k, JSON.stringify(v)); } catch {} } };
  const S = { cart: store.get('cart', []), saved: store.get('saved', []), remind: store.get('remind', []), code: store.get('code', ''), card: store.get('card', { to: '', msg: '', from: '', on: false }), costume: store.get('costume', false), glass: store.get('glass', { pat: 'hoa', rib: 'pink', name: '', branch: '', slot: '', code: '' }) };
  const persist = () => ['cart', 'saved', 'remind', 'code', 'card', 'costume', 'glass'].forEach((k) => store.set(k, S[k]));

  const status = (e, now = new Date()) => e.tba ? 'tba' : now < e.start ? 'soon' : now > e.end ? 'ended' : 'live';
  const dm = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const daysLeft = (to) => Math.max(0, Math.ceil((to - new Date()) / 864e5));
  const pillHTML = (e) => { const s = status(e); return s === 'live' ? `<span class="pill pill--live">Đang diễn ra · còn ${daysLeft(e.end)} ngày</span>` : s === 'soon' ? `<span class="pill pill--soon">Sắp diễn ra · ${dm(e.start)}</span>` : s === 'ended' ? '<span class="pill pill--ended">Đã kết thúc</span>' : '<span class="pill pill--tba">Sắp công bố</span>'; };

  let ev = EVENTS.find((e) => location.hash.slice(1) === e.id && !e.tba) || EVENTS.find((e) => status(e) === 'live') || EVENTS.find((e) => status(e) === 'soon') || EVENTS[0];

  // ---- toast ----
  let tt;
  function toast(msg, act) {
    const t = $('#toast'), a = $('#toast-a'); $('#toast-t').textContent = msg; t.hidden = false;
    a.hidden = !act; if (act) { a.textContent = act[0]; a.onclick = () => { act[1](); t.hidden = true; }; }
    clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 4200);
  }

  // ---- tabs ----
  function renderTabs() {
    $('#tabs').innerHTML = EVENTS.map((e) => `<button class="tab" type="button" role="tab" id="tab-${e.id}" aria-controls="hero" aria-selected="${e === ev}" tabindex="${e === ev ? 0 : -1}" data-ev="${e.id}"${e.tba ? ' disabled' : ''}>
      <span class="tab__ico" aria-hidden="true"><svg style="color:${e.id === '2010' ? 'var(--pink)' : e.id === 'halloween' ? 'var(--orange)' : 'var(--lime)'}"><use href="#${e.icon}"/></svg></span>
      <span class="tab__name">${e.name} · ${e.title}</span>${pillHTML(e)}</button>`).join('');
    $('#hero').setAttribute('aria-labelledby', 'tab-' + ev.id);
  }
  $('#tabs').addEventListener('click', (e) => { const t = e.target.closest('[role=tab]:not([disabled])'); if (t) select(t.dataset.ev, true); });
  $('#tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault();
    const tabs = $$('[role=tab]:not([disabled])'), i = tabs.indexOf(document.activeElement), d = /Right|Down/.test(e.key) ? 1 : -1;
    const n = tabs[(i + d + tabs.length) % tabs.length]; select(n.dataset.ev); $('#tab-' + n.dataset.ev).focus();
  });
  function select(id, scroll) {
    const e = EVENTS.find((x) => x.id === id); if (!e || e.tba) return; ev = e;
    try { history.replaceState(null, '', '#' + id); } catch {}
    render(); if (scroll) $('#hero').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  // ---- hero ----
  function renderHero() {
    const s = status(ev); document.body.dataset.ev = ev.id;
    $('#h-tag').textContent = ev.tag; $('#h-title').innerHTML = ev.h1; $('#h-lead').textContent = ev.lead;
    $('#h-img').src = ev.img; $('#h-img').alt = ev.alt; $('#h-cap').textContent = ev.cap; $('#h-badge').innerHTML = ev.badge;
    const reminded = S.remind.includes(ev.id);
    $('#h-cta').innerHTML = s === 'live'
      ? `<a class="btn btn--main" href="#menu">${icon('i-cart')}Đặt món sự kiện</a><a class="btn" href="#uu-dai">${icon('i-gift')}Lấy mã ưu đãi</a>`
      : s === 'soon'
        ? `<button class="btn btn--main" type="button" data-remind aria-pressed="${reminded}">${icon(reminded ? 'i-check' : 'i-bell')}${reminded ? 'Đã hẹn nhắc' : 'Nhắc tôi khi mở'}</button><a class="btn" href="#menu">Xem trước menu</a>`
        : `<span class="pill pill--ended">Sự kiện đã kết thúc</span>`;
    tick();
  }
  function tick() {
    const s = status(ev), to = s === 'live' ? ev.end : ev.start, box = $('#h-count');
    if (s !== 'live' && s !== 'soon') { box.innerHTML = ''; return; }
    let ms = Math.max(0, to - new Date()); const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4); const sec = Math.floor((ms - m * 6e4) / 1000);
    const cell = (v, l) => `<span class="count__box"><b>${String(v).padStart(2, '0')}</b><small>${l}</small></span>`;
    box.innerHTML = `<span class="count__label">${s === 'live' ? `Kết thúc lúc 23:59 ngày ${dm(ev.end)}, còn` : `Mở lúc 00:00 ngày ${dm(ev.start)}, còn`}</span>${cell(d, 'ngày')}${cell(h, 'giờ')}${cell(m, 'phút')}${cell(sec, 'giây')}`;
    if (!ms && !d && !h && !m) render(); // status flipped
  }
  setInterval(tick, 1000);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-remind]')) return;
    const on = !S.remind.includes(ev.id); S.remind = on ? [...S.remind, ev.id] : S.remind.filter((x) => x !== ev.id); persist(); renderHero(); renderDishes();
    toast(on ? `LaCa sẽ nhắc bạn lúc 00:00 ngày ${dm(ev.start)}` : 'Đã huỷ nhắc', on ? ['Huỷ', () => { S.remind = S.remind.filter((x) => x !== ev.id); persist(); renderHero(); renderDishes(); }] : null);
  });

  // ---- offers ----
  function renderOffers() {
    const s = status(ev);
    $('#offers-eb').textContent = s === 'live' ? 'Dùng được ngay' : `Mở lúc 00:00 ngày ${dm(ev.start)}`;
    $('#offers-note').textContent = s === 'live' ? 'Lưu mã vào giỏ, LaCa tự chọn mã có lợi nhất khi bạn đặt món.' : 'Mã đang khoá. Bấm "Nhắc tôi" để không bỏ lỡ lúc mở.';
    $('#offers').innerHTML = ev.offers.map((o) => {
      const saved = S.saved.includes(o.code), store = o.k === 'store';
      return `<article class="ticket${s === 'live' ? '' : ' is-locked'}"><div class="ticket__stub"><b>${o.stub}</b><small>${o.code}</small></div>
        <div class="ticket__body"><h3>${o.title}</h3><p>${o.cond}</p><div class="ticket__acts">${s !== 'live'
          ? `<span class="lockline">${icon('i-lock')}Mở ${dm(ev.start)}</span>`
          : store ? `<button class="btn btn--sm" type="button" data-copy="${o.code}">Sao chép mã</button>`
          : `<button class="btn btn--sm" type="button" data-save="${o.code}" aria-pressed="${saved}">${saved ? icon('i-check') + 'Đã lưu' : 'Lưu mã'}</button>`}</div></div></article>`;
    }).join('');
  }
  document.addEventListener('click', async (e) => {
    const sv = e.target.closest('[data-save]');
    if (sv) { const c = sv.dataset.save, on = !S.saved.includes(c); S.saved = on ? [...S.saved, c] : S.saved.filter((x) => x !== c); if (!on && S.code === c) S.code = ''; persist(); renderOffers(); renderCart();
      $(`[data-save="${c}"]`)?.focus(); toast(on ? `Đã lưu ${c}. Mã sẽ tự áp khi bạn đặt món.` : `Đã bỏ lưu ${c}`, on && S.cart.length ? ['Xem giỏ', openCart] : null); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast(`Đã sao chép ${cp.dataset.copy}. Đọc mã này ở quầy nhé.`); } catch { toast(`Mã của bạn: ${cp.dataset.copy}`); } }
  });

  // ---- menu ----
  function renderDishes() {
    const s = status(ev), reminded = S.remind.includes(ev.id);
    $('#menu-note').textContent = s === 'live' ? `Bán tới hết ngày ${dm(ev.end)}.` : `Mở bán lúc 00:00 ngày ${dm(ev.start)}.`;
    $('#dishes').innerHTML = ev.dishes.map((d) => `<article class="dish"><img src="${d.img}" alt="${esc(d.name)}" loading="lazy" width="400" height="300"><span class="sticker">${d.tag}</span>
      <div class="dish__body"><h3>${esc(d.name)}</h3><p>${d.desc}</p><div class="dish__foot"><span class="price">${d.old ? `<s>${money(d.old)}</s>` : ''}${money(d.price)}</span>${s === 'live'
        ? `<button class="btn btn--main btn--sm" type="button" data-add="${d.id}" aria-label="Thêm ${esc(d.name)} vào giỏ">${icon('i-cart')}Thêm</button>`
        : `<button class="btn btn--sm" type="button" data-remind aria-pressed="${reminded}">${reminded ? icon('i-check') + 'Đã hẹn' : icon('i-bell') + 'Nhắc tôi'}</button>`}</div></div></article>`).join('');
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'); if (!a) return;
    const id = a.dataset.add, l = S.cart.find((x) => x.id === id); l ? l.qty++ : S.cart.push({ id, qty: 1 }); persist(); renderCart();
    toast(`Đã thêm ${ALL_DISHES[id].name}`, ['Hoàn tác', () => { const x = S.cart.find((y) => y.id === id); if (x && --x.qty <= 0) S.cart = S.cart.filter((y) => y !== x); persist(); renderCart(); }]);
  });

  // ---- activity (same slot, event-specific content) ----
  function actCard(s) {
      const c = S.card;
      return `<div><h3 class="act__t">Thiệp viết tay tặng kèm</h3><p>Viết vài dòng cho người nhận. Nhân viên LaCa chép tay lên thiệp và gói cùng ly nước.</p>
        <form class="act__form" id="card-form" novalidate>
          <div class="field"><label for="c-to">Gửi tới</label><input id="c-to" maxlength="30" placeholder="Ví dụ: Mẹ yêu" value="${esc(c.to)}" autocomplete="off"></div>
          <div class="field"><label for="c-msg">Lời chúc</label><textarea id="c-msg" rows="3" maxlength="120" placeholder="Ví dụ: Chúc mẹ 20/10 thật vui, uống ly hồng cho ngọt ngào nha!">${esc(c.msg)}</textarea><small id="c-count" aria-live="polite">${c.msg.length}/120</small></div>
          <div class="field"><label for="c-from">Từ</label><input id="c-from" maxlength="30" placeholder="Tên của bạn" value="${esc(c.from)}" autocomplete="name"></div>
          <div class="cta">${s === 'live' ? `<button class="btn btn--main" type="submit" aria-pressed="${c.on}">${c.on ? icon('i-check') + 'Đã gắn vào đơn' : 'Gắn thiệp vào đơn'}</button>` : '<span class="lockline">Đã hết thời gian tặng thiệp</span>'}</div>
          <p class="act__status" id="c-status" ${c.on ? '' : 'hidden'}>${icon('i-check')}Thiệp sẽ đi cùng đơn kế tiếp của bạn</p>
        </form></div>
        <div class="card-prev" aria-label="Xem trước thiệp">
          <svg class="petal" style="top:-10px;right:-8px" aria-hidden="true"><use href="#flower"/></svg><svg class="petal" style="bottom:-12px;left:-10px;width:26px;height:26px" aria-hidden="true"><use href="#flower"/></svg>
          <span class="card-prev__to" id="p-to">Gửi ${esc(c.to || 'người bạn thương')},</span>
          <p class="card-prev__msg" id="p-msg">${esc(c.msg || 'Lời chúc của bạn sẽ hiện ở đây.')}</p>
          <span class="card-prev__from" id="p-from">${c.from ? '— ' + esc(c.from) : '— Từ bạn'}</span>
        </div>`;
  }
  function actCostume(s) {
      const on = S.costume;
      return `<div><h3 class="act__t">Hoá trang nhận topping</h3><p>Tới quán trong tuần Halloween với một món đồ hoá trang bất kỳ. Đi nhóm 4 người hoá trang, cả nhóm được tặng thêm 1 ly.</p>
        <ol class="steps"><li><div><b>Giữ chỗ trước</b><span>Bấm giữ chỗ để LaCa chuẩn bị đủ topping cho bạn.</span></div></li>
        <li><div><b>Hoá trang tới quán</b><span>Mũ phù thuỷ, mặt nạ, vẽ mặt đều được tính.</span></div></li>
        <li><div><b>Đọc mã HOATRANG ở quầy</b><span>Chọn 1 topping miễn phí cho ly của bạn.</span></div></li></ol></div>
        <div class="card-prev" style="transform:rotate(1.5deg)"><svg class="petal" style="top:6px;right:8px;width:56px;height:28px;color:var(--plum)" aria-hidden="true"><use href="#bat"/></svg>
          <span class="card-prev__to">Vé hoá trang</span><p class="card-prev__msg">25 – 31/10 · Mọi chi nhánh LaCa<br>1 topping miễn phí mỗi ngày</p>
          <div class="cta" style="margin-top:6px">${s === 'ended' ? '' : `<button class="btn btn--main" type="button" data-costume aria-pressed="${on}">${on ? icon('i-check') + 'Đã giữ chỗ' : 'Giữ chỗ tham gia'}</button>`}</div></div>`;
  }

  // ---- 20/10: decorate a glass with a bill from 100K at the store ----
  const PATS = [['hoa', 'Hoa nhí'], ['tim', 'Trái tim'], ['chu', 'Chữ 20/10'], ['tron', 'Để trơn']];
  const RIBS = [['pink', '#DB1773', 'Hồng'], ['lime', '#C9DA2A', 'Xanh chanh'], ['cream', '#F2E2C4', 'Kem'], ['ink', '#221A17', 'Đen']];
  const BRANCHES = [['q1', 'Trần Hưng Đạo, Quận 1'], ['td', 'Quốc Hương, TP. Thủ Đức'], ['pn', 'Phan Xích Long, Phú Nhuận']];
  const SLOTS = [['sang', 'Sáng 9:00 – 11:00'], ['chieu', 'Chiều 14:00 – 17:00'], ['toi', 'Tối 19:00 – 21:00']];
  const KITS = { q1: [6, 2, 0], td: [9, 5, 3], pn: [4, 0, 7] }; // demo stock per slot
  const kitsLeft = (b, sl) => KITS[b][SLOTS.findIndex((x) => x[0] === sl)];
  function glassSVG(g) {
    const rib = RIBS.find((r) => r[0] === g.rib)[1], name = (g.name || '').trim();
    const deco = g.pat === 'hoa' ? [[70, 92, 16], [112, 118, 12], [84, 150, 14], [124, 170, 10], [66, 190, 11], [108, 76, 9]].map(([x, y, r]) => `<use href="#flower" x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}"/>`).join('')
      : g.pat === 'tim' ? [[74, 96], [114, 124], [82, 160], [120, 186], [100, 84]].map(([x, y], i) => `<path d="M${x} ${y + 6} l-8 -8 a5 5 0 0 1 8 -6 a5 5 0 0 1 8 6 z" fill="#DB1773" stroke="#221A17" stroke-width="1.2" transform="rotate(${i % 2 ? 12 : -10} ${x} ${y})"/>`).join('')
      : g.pat === 'chu' ? '<text x="96" y="150" text-anchor="middle" font-family="Paytone One, sans-serif" font-size="34" fill="#DB1773" stroke="#221A17" stroke-width="1.2" transform="rotate(-6 96 140)">20/10</text>' : '';
    return `<svg viewBox="0 0 192 260" class="glass__svg" role="img" aria-label="Xem trước ly: ${PATS.find((p) => p[0] === g.pat)[1]}, ruy băng ${RIBS.find((r) => r[0] === g.rib)[2]}${name ? ', tên ' + esc(name) : ''}">
      <defs><clipPath id="gclip"><path d="M40 30 L152 30 L140 236 Q139 246 128 246 L64 246 Q53 246 52 236 Z"/></clipPath></defs>
      <ellipse cx="96" cy="250" rx="62" ry="6" fill="#221A17" opacity=".12"/>
      <path d="M40 30 L152 30 L140 236 Q139 246 128 246 L64 246 Q53 246 52 236 Z" fill="#EAF4F6" fill-opacity=".7" stroke="#221A17" stroke-width="2.5"/>
      <g clip-path="url(#gclip)"><rect x="40" y="128" width="112" height="120" fill="#F7B6CF" opacity=".55"/><path d="M62 40 L56 230" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".8"/>${deco}</g>
      <ellipse cx="96" cy="30" rx="56" ry="7" fill="#F4FAFB" stroke="#221A17" stroke-width="2.5"/>
      <path d="M42 58 L150 58 L149 72 L43 72 Z" fill="${rib}" stroke="#221A17" stroke-width="1.6"/>
      <path d="M150 64 q22 -14 24 4 q-14 6 -24 -4 z M150 66 q20 16 6 22 q-8 -10 -6 -22 z" fill="${rib}" stroke="#221A17" stroke-width="1.6"/>
      ${name ? `<text x="96" y="226" text-anchor="middle" font-family="Patrick Hand, cursive" font-size="22" fill="#221A17">${esc(name)}</text>` : ''}
    </svg>`;
  }
  function actGlass(s) {
    const g = S.glass, live = s === 'live', held = !!g.code;
    const opt = (name, list, cur, lab) => `<fieldset class="chips"><legend>${lab}</legend>${list.map(([v, t]) => `<label class="chip"><input type="radio" name="${name}" value="${v}"${v === cur ? ' checked' : ''}${held ? ' disabled' : ''}><span>${name === 'g-rib' ? `<i style="background:${RIBS.find((r) => r[0] === v)[1]}"></i>` : ''}${t}</span></label>`).join('')}</fieldset>`;
    return `<div><h3 class="act__t">Tự tay trang trí ly thuỷ tinh</h3>
      <p>Hoá đơn dùng tại quán <b>từ 100.000đ</b> được tặng 1 ly thuỷ tinh 350ml kèm bộ trang trí. Bạn ngồi tại bàn vẽ khoảng 15 phút, rồi mang ly về làm quà.</p>
      <div class="gcheck" role="group" aria-label="Kiểm tra điều kiện"><label for="g-bill">Hoá đơn dự kiến</label><div class="gcheck__in"><input id="g-bill" inputmode="numeric" placeholder="Ví dụ: 120000" value="${g.bill || ''}" autocomplete="off"><span>đ</span></div><p class="gcheck__msg" id="g-billmsg" aria-live="polite">${billMsg(g.bill)}</p></div>
      <form class="act__form" id="glass-form" novalidate>
        ${opt('g-pat', PATS, g.pat, '1. Chọn hoạ tiết')}
        ${opt('g-rib', RIBS.map(([v, , t]) => [v, t]), g.rib, '2. Chọn ruy băng')}
        <div class="field"><label for="g-name">3. Tên vẽ lên ly (không bắt buộc)</label><input id="g-name" maxlength="12" placeholder="Ví dụ: Mẹ Hiền" value="${esc(g.name)}"${held ? ' disabled' : ''} autocomplete="off"><small id="g-count">${(g.name || '').length}/12</small></div>
        ${live ? (held ? `<div class="gticket"><span class="gticket__code">${g.code}</span><div><b>Đã giữ bộ trang trí</b><span>${BRANCHES.find((b) => b[0] === g.branch)[1]} · ${SLOTS.find((x) => x[0] === g.slot)[1]}</span><span>Đưa mã này và hoá đơn từ 100.000đ cho nhân viên ở quầy.</span></div></div>
          <div class="cta"><button class="btn" type="button" data-gcopy>Sao chép mã</button><button class="btn" type="button" data-gcancel>Huỷ giữ chỗ</button></div>`
        : `<fieldset class="chips"><legend>4. Chọn chi nhánh</legend>${BRANCHES.map(([v, t]) => `<label class="chip"><input type="radio" name="g-branch" value="${v}"${v === g.branch ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
          <fieldset class="chips"${g.branch ? '' : ' disabled'}><legend>5. Chọn khung giờ${g.branch ? '' : ' <small>(chọn chi nhánh trước)</small>'}</legend>${SLOTS.map(([v, t]) => { const n = g.branch ? kitsLeft(g.branch, v) : null; return `<label class="chip${n === 0 ? ' is-full' : ''}"><input type="radio" name="g-slot" value="${v}"${v === g.slot && n ? ' checked' : ''}${n === 0 ? ' disabled' : ''}><span>${t}${n === null ? '' : n ? ` <small>còn ${n} bộ</small>` : ' <small>hết bộ</small>'}</span></label>`; }).join('')}</fieldset>
          <div class="cta"><button class="btn btn--main" type="submit">Giữ bộ trang trí</button></div>`)
        : '<span class="lockline">Chương trình đã kết thúc</span>'}
      </form></div>
      <figure class="glass"><div class="glass__stage">${glassSVG(g)}</div><figcaption>Ly của bạn sẽ trông như thế này</figcaption></figure>`;
  }
  const billMsg = (v) => { const n = +String(v || '').replace(/\D/g, ''); return !n ? 'Nhập số tiền để xem đã đủ điều kiện chưa.' : n >= 100000 ? '✓ Đủ điều kiện nhận ly thuỷ tinh.' : `Gọi thêm ${money(100000 - n)} để nhận ly.`; };
  document.addEventListener('input', (e) => {
    if (e.target.id === 'g-bill') { S.glass.bill = e.target.value.replace(/\D/g, ''); persist(); const m = $('#g-billmsg'); m.textContent = billMsg(S.glass.bill); m.classList.toggle('is-ok', +S.glass.bill >= 100000); return; }
    if (e.target.id === 'g-name') { S.glass.name = e.target.value; persist(); $('#g-count').textContent = `${S.glass.name.length}/12`; $('.glass__stage').innerHTML = glassSVG(S.glass); }
  });
  document.addEventListener('change', (e) => {
    const n = e.target.name; if (!['g-pat', 'g-rib', 'g-branch', 'g-slot'].includes(n)) return;
    S.glass[n.slice(2) === 'pat' ? 'pat' : n.slice(2) === 'rib' ? 'rib' : n.slice(2)] = e.target.value;
    if (n === 'g-branch') S.glass.slot = '';
    persist();
    if (n === 'g-pat' || n === 'g-rib') { $('.glass__stage').innerHTML = glassSVG(S.glass); return; }
    renderAct(); $(`[name="${n}"][value="${e.target.value}"]`)?.focus();
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'glass-form') return; e.preventDefault();
    if (!S.glass.branch) { $('[name=g-branch]').focus(); toast('Chọn chi nhánh bạn sẽ ghé nhé'); return; }
    if (!S.glass.slot) { $('[name=g-slot]:not([disabled])')?.focus(); toast('Chọn khung giờ còn bộ trang trí nhé'); return; }
    S.glass.code = 'LY-' + (1000 + Math.floor(Math.random() * 8999)); persist(); renderAct();
    toast(`Đã giữ bộ trang trí. Mã ${S.glass.code}`);
    $('.gticket')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-gcancel]')) { const old = S.glass.code; S.glass.code = ''; persist(); renderAct(); toast(`Đã huỷ giữ chỗ ${old}`, ['Hoàn tác', () => { S.glass.code = old; persist(); renderAct(); }]); return; }
    if (e.target.closest('[data-gcopy]')) { try { await navigator.clipboard.writeText(S.glass.code); toast(`Đã sao chép ${S.glass.code}`); } catch { toast(`Mã của bạn: ${S.glass.code}`); } }
  });
  function renderAct() {
    const s = status(ev), fn = { glass: actGlass, card: actCard, costume: actCostume };
    $('#act-note').textContent = ev.id === '2010' ? 'Hai hoạt động, tham gia một hoặc cả hai đều được.' : 'Mỗi người 1 topping miễn phí mỗi ngày.';
    $('#act').innerHTML = ev.acts.map((a) => `<article class="act" id="act-${a}">${fn[a](s)}</article>`).join('');
  }
  document.addEventListener('input', (e) => {
    if (!e.target.closest('#card-form')) return;
    S.card.to = $('#c-to').value; S.card.msg = $('#c-msg').value; S.card.from = $('#c-from').value; persist();
    $('#p-to').textContent = `Gửi ${S.card.to.trim() || 'người bạn thương'},`; $('#p-msg').textContent = S.card.msg.trim() || 'Lời chúc của bạn sẽ hiện ở đây.';
    $('#p-from').textContent = S.card.from.trim() ? '— ' + S.card.from.trim() : '— Từ bạn'; $('#c-count').textContent = `${S.card.msg.length}/120`;
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'card-form') return; e.preventDefault();
    if (S.card.on) { S.card.on = false; persist(); renderAct(); toast('Đã bỏ thiệp khỏi đơn'); return; }
    if (!S.card.msg.trim()) { $('#c-msg').focus(); toast('Viết vài dòng lời chúc trước khi gắn thiệp nhé'); return; }
    S.card.on = true; persist(); renderAct(); renderCart(); toast('Đã gắn thiệp vào đơn', S.cart.length ? ['Xem giỏ', openCart] : ['Chọn món', () => $('#menu').scrollIntoView()]);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-costume]')) return; S.costume = !S.costume; persist(); renderAct();
    toast(S.costume ? 'Đã giữ chỗ. Hẹn bạn ở quán từ 25/10!' : 'Đã huỷ giữ chỗ');
  });

  function renderRules() { $('#rules').innerHTML = ev.rules.map(([t, items], i) => `<details${i === 0 ? ' open' : ''}><summary>${t}</summary><div><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div></details>`).join(''); }

  function renderCal() {
    $('#cal').innerHTML = EVENTS.map((e) => {
      const s = status(e), span = e.end - e.start, pct = s === 'live' ? Math.round(((new Date() - e.start) / span) * 100) : s === 'ended' ? 100 : 0;
      const inner = `<span class="cal__date">${dm(e.start)} – ${dm(e.end)}</span><span class="cal__name">${e.name}</span>${pillHTML(e)}<span class="cal__bar" role="img" aria-label="Đã qua ${pct}% thời gian sự kiện"><i style="width:${pct}%"></i></span>`;
      return e.tba ? `<div class="cal__item">${inner}</div>` : `<button class="cal__item" type="button" data-cal="${e.id}" data-current="${e === ev}">${inner}</button>`;
    }).join('');
  }
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-cal]'); if (c) select(c.dataset.cal, true); });

  // ---- cart ----
  const cupsIn = (lines) => lines.reduce((a, l) => a + (ALL_DISHES[l.id].cup ? l.qty : 0), 0);
  function priceWith(code, lines) {
    const sub = lines.reduce((a, l) => a + ALL_DISHES[l.id].price * l.qty, 0), o = EVENTS.flatMap((e) => e.offers || []).find((x) => x.code === code);
    let disc = 0, ship = lines.length ? SHIP : 0, why = '';
    if (o) {
      if (o.k === 'pct') sub >= o.min ? disc = Math.min(o.max, Math.round(sub * o.v / 100)) : why = `Cần thêm ${money(o.min - sub)}`;
      if (o.k === 'fixed') sub >= o.min ? disc = o.v : why = `Cần thêm ${money(o.min - sub)}`;
      if (o.k === 'cups') cupsIn(lines) >= o.cups ? disc = o.v : why = `Cần thêm ${o.cups - cupsIn(lines)} ly`;
      if (o.k === 'ship') sub >= o.min ? ship = 0 : why = `Cần thêm ${money(o.min - sub)}`;
      if (o.k === 'b3g1') { const ps = lines.flatMap((l) => ALL_DISHES[l.id].cup ? Array(l.qty).fill(ALL_DISHES[l.id].price) : []).sort((a, b) => a - b); ps.length >= 3 ? disc = ps.slice(0, Math.floor(ps.length / 3)).reduce((a, b) => a + b, 0) : why = `Cần thêm ${3 - ps.length} ly`; }
    }
    return { sub, disc, ship, total: Math.max(0, sub - disc + ship), why, save: disc + (lines.length ? SHIP - ship : 0) };
  }
  const usable = () => S.saved.filter((c) => EVENTS.some((e) => status(e) === 'live' && (e.offers || []).some((o) => o.code === c && o.k !== 'store')));
  function bestCode() { const lines = S.cart; return usable().map((c) => ({ c, p: priceWith(c, lines) })).filter((x) => !x.p.why && x.p.save > 0).sort((a, b) => b.p.save - a.p.save)[0]?.c || ''; }

  function renderCart() {
    const n = S.cart.reduce((a, l) => a + l.qty, 0);
    if (!S.pick || !usable().includes(S.code) || priceWith(S.code, S.cart).why) { S.pick = false; S.code = bestCode(); } // auto-apply the best code unless the user picked one that still works
    const p = priceWith(S.code, S.cart);
    $('#cart-n').textContent = n; $('#open-cart').setAttribute('aria-label', `Giỏ hàng, ${n} món`);
    document.body.classList.toggle('has-cart', n > 0); $('#cartbar-l').textContent = `${n} món · ${money(p.total)}`;
    if (!$('#sheet').open || $('#sheet').dataset.done) return;
    $('#sheet-list').innerHTML = n ? S.cart.map((l) => { const d = ALL_DISHES[l.id]; return `<div class="line"><img src="${d.img}" alt=""><div><b>${esc(d.name)}</b><small>${money(d.price)}</small></div>
      <div class="qty" role="group" aria-label="Số lượng ${esc(d.name)}"><button type="button" data-q="-1" data-id="${l.id}" aria-label="Bớt 1">−</button><output>${l.qty}</output><button type="button" data-q="1" data-id="${l.id}" aria-label="Thêm 1">+</button></div></div>`; }).join('')
      + (S.card.on ? `<div class="line"><span class="tab__ico" style="width:56px;height:56px;border-radius:10px;color:var(--pink)"><svg><use href="#flower"/></svg></span><div><b>Thiệp viết tay</b><small>Gửi ${esc(S.card.to || 'người bạn thương')} · miễn phí</small></div><span></span></div>` : '')
      : `<div class="empty">${icon('i-cart')}<p>Giỏ đang trống.</p><button class="btn btn--main" type="button" data-close data-go="menu">Chọn món sự kiện</button></div>`;
    const codes = usable();
    $('#sheet-foot').innerHTML = n ? `${codes.length ? `<div class="codepick" role="group" aria-label="Mã đã lưu">${codes.map((c) => { const w = priceWith(c, S.cart); return `<button type="button" data-use="${c}" aria-pressed="${c === S.code}" title="${w.why || ''}">${c}${w.why ? ' · ' + w.why : ''}</button>`; }).join('')}</div>` : '<p class="row" style="color:var(--subtle)">Chưa lưu mã nào. <button class="linkish" type="button" data-close data-go="uu-dai" style="border:0;background:none;font-weight:700;text-decoration:underline">Lấy mã ưu đãi</button></p>'}
      <div class="row"><span>Tạm tính</span><span>${money(p.sub)}</span></div>
      <div class="row"><span>Phí giao hàng</span><span>${p.ship ? money(p.ship) : 'Miễn phí'}</span></div>
      ${p.disc ? `<div class="row row--disc"><span>Mã ${S.code}</span><span>−${money(p.disc)}</span></div>` : ''}
      <div class="row row--total"><span>Tổng</span><span>${money(p.total)}</span></div>
      <button class="btn btn--main" type="button" data-order>Đặt hàng · ${money(p.total)}</button>` : '';
  }
  function openCart() { const d = $('#sheet'); delete d.dataset.done; if (!d.open) d.showModal(); renderCart(); }
  $('#open-cart').addEventListener('click', openCart); $('#cartbar-btn').addEventListener('click', openCart);
  $('#sheet').addEventListener('click', (e) => {
    const d = $('#sheet');
    if (e.target === d || e.target.closest('[data-close]')) { const g = e.target.closest('[data-go]')?.dataset.go; d.close(); if (g) $('#' + g).scrollIntoView(); return; }
    const q = e.target.closest('[data-q]'); if (q) { const l = S.cart.find((x) => x.id === q.dataset.id); l.qty += +q.dataset.q; if (l.qty <= 0) S.cart = S.cart.filter((x) => x !== l); persist(); renderCart(); return; }
    const u = e.target.closest('[data-use]'); if (u) { const w = priceWith(u.dataset.use, S.cart); if (w.why) { toast(`${u.dataset.use}: ${w.why}`); return; } S.code = u.dataset.use; S.pick = true; persist(); renderCart(); return; }
    if (e.target.closest('[data-order]')) {
      const p = priceWith(S.code, S.cart), id = 'LACA-' + (10000 + Math.floor(Math.random() * 89999)), withCard = S.card.on;
      S.cart = []; S.code = ''; S.pick = false; if (withCard) S.card = { to: '', msg: '', from: '', on: false }; persist(); d.dataset.done = '1';
      $('#sheet-list').innerHTML = `<div class="done"><span class="done__ico">${icon('i-check')}</span><h2 style="font-size:24px">Đã nhận đơn ${id}</h2><p>Tổng ${money(p.total)}${p.save ? `, bạn tiết kiệm ${money(p.save)}` : ''}.${withCard ? ' Thiệp viết tay sẽ đi cùng ly.' : ''}</p><p style="color:var(--subtle);font-size:13px">Bản demo đồ án: đơn không được gửi đi thật.</p><button class="btn" type="button" data-close>Đóng</button></div>`;
      $('#sheet-foot').innerHTML = ''; renderCart(); renderAct();
    }
  });

  function render() { renderTabs(); renderHero(); renderOffers(); renderDishes(); renderAct(); renderRules(); renderCal(); renderCart(); }
  render();
})();
