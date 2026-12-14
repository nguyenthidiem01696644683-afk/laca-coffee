/* Sự kiện 20/10, Halloween trong trang "Sự kiện & Ưu đãi" */
'use strict';

/* ================= "Sự kiện & Ưu đãi": the season's events sit on top of the deals page ================= */
S.evRemind = S.evRemind || []; S.gift = S.gift || { to: '', msg: '', from: '', on: false }; S.costume = S.costume || false;
S.glassRes = S.glassRes || { pat: 'hoa', rib: 'pink', name: '', bill: '', branch: '', slot: '', code: '' };
let evCur = (EV_LIVE[0] || EVENTS.find((e) => evStatus(e) === 'soon') || EVENTS[0]).id;
const EV = () => EVENTS.find((e) => e.id === evCur);
const evDm = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
const evPill = (e) => { const st = evStatus(e); return st === 'live' ? `<span class="evpill evpill--live">Đang diễn ra · còn ${Math.max(0, Math.ceil((e.end - new Date()) / 864e5))} ngày</span>` : st === 'soon' ? `<span class="evpill">Sắp diễn ra · ${evDm(e.start)}</span>` : st === 'ended' ? '<span class="evpill evpill--off">Đã kết thúc</span>' : '<span class="evpill evpill--off">Sắp công bố</span>'; };
const evDish = (id) => BY[id] || EV_DISH.find((d) => d.id === id);
const evUse = (id) => `<svg aria-hidden="true"><use href="#ev-${id}"/></svg>`;

// glass decorating (20/10)
const G_PATS = [['hoa', 'Hoa nhí'], ['tim', 'Trái tim'], ['chu', 'Chữ 20/10'], ['tron', 'Để trơn']];
const G_RIBS = [['pink', '#DB1773', 'Hồng'], ['lime', '#C9DA2A', 'Xanh chanh'], ['cream', '#F2E2C4', 'Kem'], ['ink', '#221A17', 'Đen']];
const G_SLOTS = [['sang', 'Sáng 9:00 – 11:00'], ['chieu', 'Chiều 14:00 – 17:00'], ['toi', 'Tối 19:00 – 21:00']];
const G_KITS = { thd: [6, 2, 0], td: [9, 5, 3], pn: [4, 0, 7] }; // demo stock per slot
const gKits = (b, sl) => G_KITS[b][G_SLOTS.findIndex((x) => x[0] === sl)];
const gBill = (v) => { const n = +String(v || '').replace(/\D/g, ''); return !n ? 'Nhập số tiền để xem đã đủ điều kiện chưa.' : n >= 100000 ? '✓ Đủ điều kiện nhận ly thuỷ tinh.' : `Gọi thêm ${money(100000 - n)} để nhận ly.`; };
function glassSVG(g) {
  const rib = G_RIBS.find((r) => r[0] === g.rib)[1], name = (g.name || '').trim();
  const deco = g.pat === 'hoa' ? [[70, 92, 16], [112, 118, 12], [84, 150, 14], [124, 170, 10], [66, 190, 11], [108, 76, 9]].map(([x, y, r]) => `<use href="#ev-flower" x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" style="color:#DB1773"/>`).join('')
    : g.pat === 'tim' ? [[74, 96], [114, 124], [82, 160], [120, 186], [100, 84]].map(([x, y], i) => `<path d="M${x} ${y + 6} l-8 -8 a5 5 0 0 1 8 -6 a5 5 0 0 1 8 6 z" fill="#DB1773" stroke="#221A17" stroke-width="1.2" transform="rotate(${i % 2 ? 12 : -10} ${x} ${y})"/>`).join('')
    : g.pat === 'chu' ? '<text x="96" y="150" text-anchor="middle" font-family="Paytone One, sans-serif" font-size="34" fill="#DB1773" stroke="#221A17" stroke-width="1.2" transform="rotate(-6 96 140)">20/10</text>' : '';
  return `<svg viewBox="0 0 192 260" class="glass__svg" role="img" aria-label="Xem trước ly: ${G_PATS.find((x) => x[0] === g.pat)[1]}, ruy băng ${G_RIBS.find((r) => r[0] === g.rib)[2]}${name ? ', tên ' + esc(name) : ''}">
    <defs><clipPath id="gclip"><path d="M40 30 L152 30 L140 236 Q139 246 128 246 L64 246 Q53 246 52 236 Z"/></clipPath></defs>
    <ellipse cx="96" cy="250" rx="62" ry="6" fill="#221A17" opacity=".12"/>
    <path d="M40 30 L152 30 L140 236 Q139 246 128 246 L64 246 Q53 246 52 236 Z" fill="#EAF4F6" fill-opacity=".7" stroke="#221A17" stroke-width="2.5"/>
    <g clip-path="url(#gclip)"><rect x="40" y="128" width="112" height="120" fill="#F7B6CF" opacity=".55"/><path d="M62 40 L56 230" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".8"/>${deco}</g>
    <ellipse cx="96" cy="30" rx="56" ry="7" fill="#F4FAFB" stroke="#221A17" stroke-width="2.5"/>
    <path d="M42 58 L150 58 L149 72 L43 72 Z" fill="${rib}" stroke="#221A17" stroke-width="1.6"/>
    <path d="M150 64 q22 -14 24 4 q-14 6 -24 -4 z M150 66 q20 16 6 22 q-8 -10 -6 -22 z" fill="${rib}" stroke="#221A17" stroke-width="1.6"/>
    ${name ? `<text x="96" y="226" text-anchor="middle" font-family="Patrick Hand, cursive" font-size="22" fill="#221A17">${esc(name)}</text>` : ''}</svg>`;
}
function actGlass(st) {
  const g = S.glassRes, held = !!g.code;
  const opt = (name, list, curv, lab) => `<fieldset class="chips"><legend>${lab}</legend>${list.map(([v, t]) => `<label class="chip"><input type="radio" name="${name}" value="${v}"${v === curv ? ' checked' : ''}${held ? ' disabled' : ''}><span>${name === 'g-rib' ? `<i style="background:${G_RIBS.find((r) => r[0] === v)[1]}"></i>` : ''}${t}</span></label>`).join('')}</fieldset>`;
  return `<div><h3 class="act__t">Tự tay trang trí ly thuỷ tinh</h3>
    <p>Hoá đơn dùng tại quán <b>từ 100.000đ</b> được tặng 1 ly thuỷ tinh 350ml kèm bộ trang trí. Bạn ngồi tại bàn vẽ khoảng 15 phút, rồi mang ly về làm quà.</p>
    <div class="gcheck"><label for="g-bill">Hoá đơn dự kiến</label><div class="gcheck__in"><input id="g-bill" inputmode="numeric" placeholder="Ví dụ: 120000" value="${g.bill || ''}" autocomplete="off"><span>đ</span></div><p class="gcheck__msg${+g.bill >= 100000 ? ' is-ok' : ''}" id="g-billmsg" aria-live="polite">${gBill(g.bill)}</p></div>
    <form class="act__form" id="glass-form" novalidate>
      ${opt('g-pat', G_PATS, g.pat, '1. Chọn hoạ tiết')}
      ${opt('g-rib', G_RIBS.map(([v, , t]) => [v, t]), g.rib, '2. Chọn ruy băng')}
      <div class="field"><label class="label" for="g-name">3. Tên vẽ lên ly (không bắt buộc)</label><input class="input" id="g-name" maxlength="12" placeholder="Ví dụ: Mẹ Hiền" value="${esc(g.name)}"${held ? ' disabled' : ''} autocomplete="off"><small id="g-count">${(g.name || '').length}/12</small></div>
      ${st === 'live' ? (held ? `<div class="gticket"><span class="gticket__code">${g.code}</span><div><b>Đã giữ bộ trang trí</b><span>${BRANCHES.find((b) => b[0] === g.branch)[1]} · ${G_SLOTS.find((x) => x[0] === g.slot)[1]}</span><span>Đưa mã này và hoá đơn từ 100.000đ cho nhân viên ở quầy.</span></div></div>
        <div class="evcta"><button class="btn btn--sm" type="button" data-gcopy>Sao chép mã</button><button class="btn btn--sm" type="button" data-gcancel>Huỷ giữ chỗ</button></div>`
      : `<fieldset class="chips"><legend>4. Chọn chi nhánh</legend>${BRANCHES.map(([v, t]) => `<label class="chip"><input type="radio" name="g-branch" value="${v}"${v === g.branch ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
        <fieldset class="chips"${g.branch ? '' : ' disabled'}><legend>5. Chọn khung giờ${g.branch ? '' : ' <small>(chọn chi nhánh trước)</small>'}</legend>${G_SLOTS.map(([v, t]) => { const n = g.branch ? gKits(g.branch, v) : null; return `<label class="chip${n === 0 ? ' is-full' : ''}"><input type="radio" name="g-slot" value="${v}"${v === g.slot && n ? ' checked' : ''}${n === 0 ? ' disabled' : ''}><span>${t}${n === null ? '' : n ? ` <small>còn ${n} bộ</small>` : ' <small>hết bộ</small>'}</span></label>`; }).join('')}</fieldset>
        <div class="evcta"><button class="btn btn--go" type="submit"><span>Giữ bộ trang trí</span></button></div>`)
      : '<span class="evlock">Chương trình đã kết thúc</span>'}
    </form></div>
    <figure class="glass"><div class="glass__stage">${glassSVG(g)}</div><figcaption>Ly của bạn sẽ trông như thế này</figcaption></figure>`;
}
function actCard(st) {
  const c = S.gift;
  return `<div><h3 class="act__t">Thiệp viết tay tặng kèm</h3><p>Viết vài dòng cho người nhận. Nhân viên LaCa chép tay lên thiệp và gói cùng đơn kế tiếp của bạn.</p>
    <form class="act__form" id="card-form" novalidate>
      <div class="field"><label class="label" for="c-to">Gửi tới</label><input class="input" id="c-to" maxlength="30" placeholder="Ví dụ: Mẹ yêu" value="${esc(c.to)}" autocomplete="off"></div>
      <div class="field"><label class="label" for="c-msg">Lời chúc</label><textarea class="input" id="c-msg" rows="3" maxlength="120" placeholder="Ví dụ: Chúc mẹ 20/10 thật vui!">${esc(c.msg)}</textarea><small id="c-count" aria-live="polite">${c.msg.length}/120</small></div>
      <div class="field"><label class="label" for="c-from">Từ</label><input class="input" id="c-from" maxlength="30" placeholder="Tên của bạn" value="${esc(c.from)}" autocomplete="name"></div>
      ${st === 'live' ? `<div class="evcta"><button class="btn ${c.on ? '' : 'btn--go'}" type="submit" aria-pressed="${c.on}"><span>${c.on ? '✓ Đã gắn vào đơn · Bỏ thiệp' : 'Gắn thiệp vào đơn'}</span></button></div>` : '<span class="evlock">Đã hết thời gian tặng thiệp</span>'}
    </form></div>
    <div class="card-prev" aria-label="Xem trước thiệp">${evUse('flower').replace('<svg', '<svg class="petal" style="top:-10px;right:-8px;color:var(--pink)"')}
      <span class="card-prev__to" id="p-to">Gửi ${esc(c.to || 'người bạn thương')},</span><p class="card-prev__msg" id="p-msg">${esc(c.msg || 'Lời chúc của bạn sẽ hiện ở đây.')}</p><span class="card-prev__from" id="p-from">${c.from ? '— ' + esc(c.from) : '— Từ bạn'}</span></div>`;
}
function actCostume(st) {
  return `<div><h3 class="act__t">Hoá trang nhận topping</h3><p>Tới quán trong tuần Halloween với một món đồ hoá trang bất kỳ. Đi nhóm 4 người hoá trang, cả nhóm được tặng thêm 1 ly.</p>
    <ol class="evsteps"><li><b>Giữ chỗ trước</b><span>Để LaCa chuẩn bị đủ topping cho bạn.</span></li><li><b>Hoá trang tới quán</b><span>Mũ phù thuỷ, mặt nạ, vẽ mặt đều được tính.</span></li><li><b>Đọc mã HOATRANG ở quầy</b><span>Chọn 1 topping miễn phí cho ly của bạn.</span></li></ol></div>
    <div class="card-prev" style="transform:rotate(1.5deg)">${evUse('bat').replace('<svg', '<svg class="petal" style="top:8px;right:10px;width:56px;height:28px;color:#4B2470"')}<span class="card-prev__to">Vé hoá trang</span><p class="card-prev__msg">25 – 31/10 · Mọi chi nhánh LaCa<br>1 topping miễn phí mỗi ngày</p>
      ${st === 'ended' ? '' : `<div class="evcta"><button class="btn ${S.costume ? '' : 'btn--go'}" type="button" data-costume aria-pressed="${S.costume}"><span>${S.costume ? '✓ Đã giữ chỗ' : 'Giữ chỗ tham gia'}</span></button></div>`}</div>`;
}
function renderEvx() {
  const box = $('#evx'); if (!box) return;
  const e = EV(), st = evStatus(e), reminded = S.evRemind.includes(e.id);
  box.dataset.ev = e.id;
  const deco = e.id === '2010'
    ? `<i class="evdeco" style="left:2%;top:3%;width:34px;height:34px;color:var(--pink)">${evUse('flower')}</i><i class="evdeco" style="left:44%;top:7%;width:22px;height:22px;color:var(--pink)">${evUse('flower')}</i><i class="evdeco" style="left:40%;bottom:8%;width:30px;height:30px">${evUse('leaf')}</i><i class="evdeco" style="right:3%;bottom:10%;width:26px;height:26px;color:var(--pink)">${evUse('flower')}</i>`
    : e.id === 'halloween' ? `<i class="evdeco" style="left:2%;top:5%;width:62px;height:31px;color:#E9DCF5">${evUse('bat')}</i><i class="evdeco" style="left:46%;top:8%;width:40px;height:20px;color:#E9DCF5">${evUse('bat')}</i><i class="evdeco" style="left:41%;bottom:8%;width:38px;height:38px">${evUse('pumpkin')}</i><i class="evdeco" style="right:4%;bottom:12%;width:20px;height:20px;color:var(--lime)">${evUse('star4')}</i>` : ''; // events added on the admin page get no decoration
  const cta = st === 'live' ? `<a class="btn btn--go" href="#ev-menu" data-evscroll="ev-menu"><span>Đặt món sự kiện</span>${ico('arrow')}</a><a class="btn" href="#ev-codes" data-evscroll="ev-codes">Lấy mã ưu đãi</a>`
    : st === 'soon' ? `<button class="btn btn--go" type="button" data-evremind aria-pressed="${reminded}"><span>${reminded ? '✓ Đã hẹn nhắc' : 'Nhắc tôi khi mở'}</span></button><a class="btn" href="#ev-menu" data-evscroll="ev-menu">Xem trước menu</a>` : '';
  const dish = (id) => { const p = evDish(id); return st === 'live' && BY[id] ? card(p) : `<article class="card card--preview" data-cat="mua-le"><img class="card__img" src="${img(p.img)}" alt="${esc(p.name)}" loading="lazy" width="372" height="229"><span class="sticker tilt">${e.name}</span>
    <div class="card__body"><h3 class="card__name">${esc(p.name)}</h3><p class="card__desc">${esc(p.desc)}</p><div class="card__foot"><span class="price">${money(p.price)}</span><button class="btn btn--sm" type="button" data-evremind aria-pressed="${reminded}">${reminded ? '✓ Đã hẹn' : 'Nhắc tôi'}</button></div></div></article>`; };
  const code = (c) => { const v = VOUCHERS.find((x) => x.code === c), saved = S.saved.includes(c);
    return `<article class="voucher ticket${v.c ? ' voucher--' + v.c : ''}${st === 'live' ? '' : ' is-locked'}"><div class="voucher__stub"><span class="voucher__value">${v.value}</span><span class="voucher__code">${v.code}</span></div><div class="voucher__body"><b>${v.cond}</b>
      <div class="ticket__cta">${st !== 'live' ? `<span class="evlock">Mở ${evDm(e.start)}</span>` : v.store ? `<button class="btn" type="button" data-evcopy="${c}">Sao chép mã</button>` : `<button class="btn btn--go" type="button" data-usev="${c}"${S.voucher === c ? ' disabled' : ''}>${S.voucher === c ? '✓ Đang dùng' : 'Dùng mã'}</button><button class="btn" type="button" data-save="${c}" aria-pressed="${saved}">${saved ? '✓ Đã lưu' : 'Lưu mã'}</button>`}</div></div></article>`; };
  const fn = { glass: actGlass, card: actCard, costume: actCostume };
  box.innerHTML = `
    <div class="wrap evx__switch">
      <div class="evtabs" role="tablist" aria-label="Chọn sự kiện">${EVENTS.map((x) => `<button class="evtab" type="button" role="tab" id="evtab-${x.id}" aria-selected="${x.id === evCur}" tabindex="${x.id === evCur ? 0 : -1}" data-evtab="${x.id}"${x.tba ? ' disabled' : ''}><span class="evtab__ico" style="color:var(--${x.color || 'lime'})">${evUse(x.icon)}</span><span class="evtab__name">${x.name} · ${x.title}</span>${evPill(x)}</button>`).join('')}</div></div>
    <section class="evhero" role="tabpanel" aria-labelledby="evtab-${e.id}">${deco}
      <div class="wrap evhero__in"><div class="evhero__copy"><span class="sticker tilt">${e.tag}</span><h2 class="evhero__h">${e.h1}</h2><p class="evhero__lead">${e.lead}</p><div class="evcount" id="ev-count"></div><div class="evcta">${cta}</div></div>
        <div class="evhero__art"><figure class="evpolaroid"><span class="evtape" aria-hidden="true"></span><img src="${img(e.img)}" alt="${esc(e.alt)}" width="400" height="400"><figcaption>${e.cap}</figcaption></figure><span class="evbadge" aria-hidden="true">${e.badge}</span></div></div>
    </section>
    <div class="wrap">
      ${e.dishes.length ? `<div class="section" id="ev-menu"><div class="rowhead"><h2>Menu ${e.name}</h2><span class="subtle">${st === 'live' ? `Bán tới hết ngày ${evDm(e.end)} · cũng có trong mục "Mùa lễ" ở Menu` : `Mở bán lúc 00:00 ngày ${evDm(e.start)}`}</span></div><div class="grid3">${e.dishes.map(dish).join('')}</div></div>` : ''}
      ${e.codes.length ? `<div class="section" id="ev-codes"><div class="rowhead"><h2>Mã ưu đãi ${e.name}</h2><span class="subtle">${st === 'live' ? 'Mã được tự áp nếu có lợi nhất cho giỏ của bạn' : 'Mã đang khoá, mở cùng lúc với sự kiện'}</span></div><div class="vgrid">${e.codes.map(code).join('')}</div></div>` : ''}
      ${e.acts.length ? `<div class="section"><div class="rowhead"><h2>Hoạt động</h2></div><div class="evacts">${e.acts.map((a) => `<article class="evact" id="act-${a}">${fn[a](st)}</article>`).join('')}</div></div>` : ''}
      <div class="section evx__foot"><div><h2 class="evx__h3">Thể lệ ${e.name}</h2><div class="evrules">${e.rules.map(([t, items], i) => `<details${i ? '' : ' open'}><summary>${t}</summary><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></details>`).join('')}</div></div>
        <div><h2 class="evx__h3">Lịch sự kiện 2026</h2><div class="evcal">${EVENTS.map((x) => { const s2 = evStatus(x), pct = s2 === 'live' ? Math.round(((new Date() - x.start) / (x.end - x.start)) * 100) : s2 === 'ended' ? 100 : 0; const inner = `<span class="evcal__d">${evDm(x.start)} – ${evDm(x.end)}</span><b>${x.name}</b>${evPill(x)}<span class="evcal__bar" role="img" aria-label="Đã qua ${pct}% thời gian"><i style="width:${pct}%"></i></span>`; return x.tba ? `<div class="evcal__i">${inner}</div>` : `<button class="evcal__i" type="button" data-evtab="${x.id}" aria-current="${x.id === evCur}">${inner}</button>`; }).join('')}</div></div></div>
    </div>`;
  evTick();
}
function evTick() {
  const box = $('#ev-count'); if (!box) return;
  const e = EV(), st = evStatus(e); if (st !== 'live' && st !== 'soon') { box.innerHTML = ''; return; }
  let ms = Math.max(0, (st === 'live' ? e.end : e.start) - new Date()); const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4), sec = Math.floor((ms - m * 6e4) / 1000);
  const cell = (v, l) => `<span class="evcount__b"><b>${String(v).padStart(2, '0')}</b><small>${l}</small></span>`;
  box.innerHTML = `<span class="evcount__l">${st === 'live' ? `Kết thúc 23:59 ngày ${evDm(e.end)}, còn` : `Mở 00:00 ngày ${evDm(e.start)}, còn`}</span>${cell(d, 'ngày')}${cell(h, 'giờ')}${cell(m, 'phút')}${cell(sec, 'giây')}`;
}
setInterval(() => { if (cur === 'deals') evTick(); }, 1000);
document.addEventListener('laca:route', () => { if (cur === 'deals') renderEvx(); });
if (cur === 'deals') renderEvx(); // the page may already be open on #deals when this file loads
document.addEventListener('click', async (ev) => {
  const t = ev.target;
  const tab = t.closest('[data-evtab]'); if (tab && !tab.disabled) { evCur = tab.dataset.evtab; renderEvx(); $('#evtab-' + evCur)?.focus(); if (tab.matches('.evcal__i')) $('#evx').scrollIntoView({ behavior: 'smooth' }); return; }
  const sc = t.closest('[data-evscroll]'); if (sc) { ev.preventDefault(); $('#' + sc.dataset.evscroll)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
  if (t.closest('[data-evremind]')) { const e = EV(), on = !S.evRemind.includes(e.id); S.evRemind = on ? [...S.evRemind, e.id] : S.evRemind.filter((x) => x !== e.id); save(); renderEvx(); toast(on ? `LaCa sẽ nhắc bạn lúc 00:00 ngày ${evDm(e.start)}` : 'Đã huỷ nhắc'); return; }
  const cp = t.closest('[data-evcopy]'); if (cp) { try { await navigator.clipboard.writeText(cp.dataset.evcopy); toast(`Đã sao chép ${cp.dataset.evcopy}. Đọc mã này ở quầy nhé.`); } catch { toast(`Mã của bạn: ${cp.dataset.evcopy}`); } return; }
  if (t.closest('[data-costume]')) { S.costume = !S.costume; save(); renderEvx(); toast(S.costume ? 'Đã giữ chỗ. Hẹn bạn ở quán từ 25/10!' : 'Đã huỷ giữ chỗ'); return; }
  if (t.closest('[data-gcancel]')) { const old = S.glassRes.code; S.glassRes.code = ''; save(); renderEvx(); toast(`Đã huỷ giữ chỗ ${old}`, ['Hoàn tác', () => { S.glassRes.code = old; save(); if (cur === 'deals') renderEvx(); }]); return; }
  if (t.closest('[data-gcopy]')) { try { await navigator.clipboard.writeText(S.glassRes.code); toast(`Đã sao chép ${S.glassRes.code}`); } catch { toast(`Mã của bạn: ${S.glassRes.code}`); } }
});
document.addEventListener('keydown', (ev) => {
  if (!ev.target.closest?.('.evtabs') || !['ArrowLeft', 'ArrowRight'].includes(ev.key)) return; ev.preventDefault();
  const tabs = EVENTS.filter((x) => !x.tba), i = tabs.findIndex((x) => x.id === evCur); evCur = tabs[(i + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length].id; renderEvx(); $('#evtab-' + evCur)?.focus();
});
document.addEventListener('input', (ev) => {
  const id = ev.target.id;
  if (id === 'g-bill') { S.glassRes.bill = ev.target.value.replace(/\D/g, ''); save(); const m = $('#g-billmsg'); m.textContent = gBill(S.glassRes.bill); m.classList.toggle('is-ok', +S.glassRes.bill >= 100000); }
  else if (id === 'g-name') { S.glassRes.name = ev.target.value; save(); $('#g-count').textContent = `${S.glassRes.name.length}/12`; $('.glass__stage').innerHTML = glassSVG(S.glassRes); }
  else if (['c-to', 'c-msg', 'c-from'].includes(id)) { S.gift[id.slice(2) === 'to' ? 'to' : id.slice(2)] = ev.target.value; save();
    $('#p-to').textContent = `Gửi ${S.gift.to.trim() || 'người bạn thương'},`; $('#p-msg').textContent = S.gift.msg.trim() || 'Lời chúc của bạn sẽ hiện ở đây.'; $('#p-from').textContent = S.gift.from.trim() ? '— ' + S.gift.from.trim() : '— Từ bạn'; $('#c-count').textContent = `${S.gift.msg.length}/120`; }
});
document.addEventListener('change', (ev) => {
  const n = ev.target.name; if (!['g-pat', 'g-rib', 'g-branch', 'g-slot'].includes(n)) return;
  S.glassRes[n.slice(2)] = ev.target.value; if (n === 'g-branch') S.glassRes.slot = ''; save();
  if (n === 'g-pat' || n === 'g-rib') { $('.glass__stage').innerHTML = glassSVG(S.glassRes); return; }
  renderEvx(); $(`[name="${n}"][value="${ev.target.value}"]`)?.focus();
});
document.addEventListener('submit', (ev) => {
  if (ev.target.id === 'glass-form') { ev.preventDefault();
    if (!S.glassRes.branch) { $('[name=g-branch]').focus(); toast('Chọn chi nhánh bạn sẽ ghé nhé'); return; }
    if (!S.glassRes.slot) { $('[name=g-slot]:not([disabled])')?.focus(); toast('Chọn khung giờ còn bộ trang trí nhé'); return; }
    S.glassRes.code = 'LY-' + (1000 + Math.floor(Math.random() * 8999)); save(); renderEvx(); toast(`Đã giữ bộ trang trí. Mã ${S.glassRes.code} cũng có trong Tài khoản`);
    $('.gticket')?.scrollIntoView({ block: 'center' }); }
  if (ev.target.id === 'card-form') { ev.preventDefault();
    if (S.gift.on) { S.gift.on = false; save(); renderEvx(); toast('Đã bỏ thiệp khỏi đơn'); return; }
    if (!S.gift.msg.trim()) { $('#c-msg').focus(); toast('Viết vài dòng lời chúc trước khi gắn thiệp nhé'); return; }
    S.gift.on = true; save(); renderEvx(); toast('Thiệp sẽ đi cùng đơn kế tiếp của bạn', S.cart.length ? ['Xem giỏ', () => go('cart')] : ['Chọn món', () => $('#ev-menu')?.scrollIntoView()]); }
});
// the glass-decorating ticket also shows on the account page (events.js is loaded there too)
const accGlass = () => { if (cur !== 'account') return; setTimeout(() => {
  const g = S.glassRes, root = $('#account-root'); if (!root || !g?.code || $('.acc-glass', root)) return;
  root.insertAdjacentHTML('afterbegin', `<div class="acc-glass gticket" style="margin-bottom:var(--space-4)"><span class="gticket__code">${g.code}</span><div><b>Giữ bộ trang trí ly 20/10</b><span>${BRANCHES.find((b) => b[0] === g.branch)?.[1] || ''} · ${G_SLOTS.find((x) => x[0] === g.slot)?.[1] || ''}</span><span>Đưa mã này và hoá đơn từ 100.000đ cho nhân viên ở quầy. <a href="deals.html">Xem chi tiết</a></span></div></div>`);
}, 0); };
document.addEventListener('laca:route', accGlass); accGlass();
