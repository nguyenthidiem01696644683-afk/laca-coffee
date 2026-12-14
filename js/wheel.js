/* Vòng quay best seller ở trang Menu */
'use strict';

/* ================= Menu · LaCa Golden Wheel ================= */
(() => {
  const root = $('#gw'); if (!root) return;
  // square crops with the cup centred, made just for the round wheel frames
  const WIMG = new Set(['ca-phe-muoi', 'matcha-ube', 'bac-xiu-dua', 'lemonade-viet-quat', 'xoai-kem', 'lemonade-dau']);
  const PHI = 1.6180339887, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // only the highlights spin here (top sellers + new arrivals); the full menu sits right below
  // the 6 cups are picked again whenever the menu changes (dishes added on the admin page arrive from Supabase after the page opens)
  let BEST, NEWS, L = [], N = 0, grp = {}, rankOf = {}, cups = [], ticks = [], sz = [], sig = '';
  const build = () => {
    BEST = P.filter((p) => p.stock).sort((a, b) => b.sold - a.sold).slice(0, 3);
    NEWS = P.filter((p) => p.tag === 'Mới' && p.stock && !BEST.includes(p)).sort((a, b) => a.reviews - b.reviews).slice(0, 3); // newest = fewest reviews; 6 cups total
    const next = [...BEST, ...NEWS], s = next.map((p) => [p.id, p.name, p.img, p.price, p.old, p.stock].join('~')).join('|');
    if (s === sig) return false; sig = s; L = next; N = L.length;
    grp = Object.fromEntries(L.map((p) => [p.id, BEST.includes(p) ? 'best' : 'new']));
    rankOf = Object.fromEntries([...P].sort((a, b) => b.sold - a.sold).map((p, i) => [p.id, i + 1]));
    $('#gw-cups').innerHTML = L.map((p, i) => `<button class="gw__cup${p.stock ? '' : ' is-out'}" type="button" data-i="${i}" aria-label="${esc(p.name)}, ${money(p.price)}" tabindex="-1"><img src="${WIMG.has(p.img) ? img('w-' + p.img) : img(p.img)}" alt="" draggable="false"><span class="gw__tag">${esc(p.tag || CAT_NAME[p.cat])}</span><span class="gw__sz"></span></button>`).join('');
    $('#gw-ruler').innerHTML = L.map((p, i) => `<button class="gw__tick" type="button" data-i="${i}" style="--dot:var(--c-${p.cat})" aria-label="${esc(p.name)}"><i></i></button>`).join('');
    cups = $$('.gw__cup', root); ticks = $$('.gw__tick', root); sz = $$('.gw__sz', root); active = -1; return true;
  };
  const GCATS = [['best', 'Bán chạy nhất', 'orange'], ['new', 'Món mới', 'pink']];
  const col = (c) => getComputedStyle(document.documentElement).getPropertyValue('--c-' + c).trim() || 'var(--lime)';
  $('#gw-tabs').innerHTML = GCATS.map(([c, n, k]) => `<button class="gw__tab" type="button" data-gwcat="${c}" style="--dot:var(--${k})" aria-pressed="false"><b></b>${n}</button>`).join('') + `<button class="gw__tab gw__tab--all" type="button" data-gwall>Cả menu ↓</button>`;
  const stage = $('#gw-stage');
  let W = 0, H = 0, B = 377, X = [0];
  const measure = () => { const r = stage.getBoundingClientRect(); W = r.width; H = r.height; if (!W) return;
    B = Math.round(Math.min(377, H * .618, W * (W > 1000 ? .3 : .52))); const gap = W < 500 ? 13 : 21; X = [0];
    for (let k = 1; k <= 8; k++) X[k] = X[k - 1] + (B * PHI ** -(k - 1) + B * PHI ** -k) / 2 + gap;
    $('#gw-sun').style.setProperty('--sun', Math.round(B * PHI) + 'px'); cups.forEach((el) => { el.style.width = B + 'px'; }); };  // one fixed width; size comes from transform scale, so scrolling never re-lays out the cups
  const xAt = (d) => { const a = Math.min(Math.abs(d), 8), k = Math.floor(a), f = a - k; return Math.sign(d) * (X[k] + (X[Math.min(k + 1, 8)] - X[k]) * f); };
  const wrapD = (i, p) => i - p;
  let pos = 0, target = 0, active = -1, last = 0, raf = 0, size = 'M', dragging = false;
  build();
  function render() {
    const cx = W / 2, cy = H / 2;
    cups.forEach((el, i) => { const d = wrapD(i, pos), a = Math.abs(d), s = B * PHI ** -a, x = xAt(d), y = (x * x) / (W * 2.6) + a * 8;
      el.style.transform = `translate(${cx + x - B / 2}px, ${cy + y - B / 2}px) rotate(${d * 7}deg) scale(${s / B})`;
      el.style.zIndex = 20 - Math.round(a * 2); const fade = W > 1000 ? 4.6 : 3.2; el.style.opacity = a > fade ? Math.max(0, 1 - (a - fade)) : 1; });
    sz.forEach((t, i) => { const v = Math.round(B * PHI ** -Math.abs(wrapD(i, pos))) + 'px'; if (t.textContent !== v) t.textContent = v; });
    const now = Math.max(0, Math.min(N - 1, Math.round(pos))); if (now !== active) setActive(now);
  }
  function tick(t) { const dt = Math.min(64, t - last); last = t;
    pos += (target - pos) * (reduce ? 1 : 1 - Math.pow(.78, dt / 16));
    if (Math.abs(target - pos) < .0005) pos = target;
    render(); raf = pos !== target ? requestAnimationFrame(tick) : 0; }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const hideHint = () => $('#gw-hint').classList.add('gone');
  let go, goTo;
  function setActive(i) {
    active = i; const p = L[i]; root.style.setProperty('--gwcat', col(p.cat));
    cups.forEach((c, k) => { c.classList.toggle('is-active', k === i); c.tabIndex = k === i ? 0 : -1; });
    ticks.forEach((t, k) => { t.setAttribute('aria-current', k === i); t.classList.toggle('near', Math.abs(wrapD(k, i)) === 1); });
    $$('.gw__tab', root).forEach((t) => t.setAttribute('aria-pressed', t.dataset.gwcat === grp[p.id]));
    const label = esc(p.name.toUpperCase()); $('#gw-big').innerHTML = `<div>${label} ✦ ${label} ✦</div><div>${label} ✦ ${label} ✦</div>`;
    $('#gw-cap').innerHTML = `<span class="gw__capn">${esc(p.name)}</span><span class="gw__capp">${money(p.price)}${p.old ? ` <s>${money(p.old)}</s>` : ''}</span>${p.stock ? `<button class="gw__capadd" type="button" data-gwadd aria-label="Thêm ${esc(p.name)} vào giỏ">+ Giỏ</button>` : '<span class="gw__capout">Tạm hết</span>'}<a class="gw__capmore" href="#${p.slug}">Chi tiết ›</a>`;
    size = 'M';
    $('#gw-info').innerHTML = `
      <div class="gw__eyebrow gw__swap"><span class="gw__chip">${CAT_NAME[p.cat]}</span><span class="gw__count"><b>${String(i + 1).padStart(2, '0')}</b> / ${N}</span></div>
      <h3 class="gw__name gw__swap">${esc(p.name)}</h3>
      <div class="gw__meta gw__swap"><span>★ ${p.rating}</span><span>Đã bán ${p.sold.toLocaleString('vi-VN')}</span><span>${grp[p.id] === 'best' ? 'Top ' + rankOf[p.id] + ' bán chạy' : 'Món mới tuần này'}</span></div>
      <p class="gw__desc gw__swap">${esc(p.desc)}</p>
      <div class="gw__price gw__swap"><span id="gw-price"></span>${p.old ? `<s>${money(p.old)}</s>` : ''}</div>
      <div class="gw__buy gw__swap">${p.drink ? `<div class="gw__sizes" role="group" aria-label="Chọn size">${Object.entries(SIZE).map(([k, v]) => `<button class="gw__size" type="button" data-gwsize="${k}" aria-pressed="${k === 'M'}">${k}<small>${v ? '+' + v / 1000 + 'K' : ''}</small></button>`).join('')}</div>` : ''}
        <div class="gw__cta"><button class="gw__add" type="button" id="gw-add" ${p.stock ? '' : 'disabled'}>${p.stock ? 'Thêm vào giỏ' : 'Tạm hết hàng'} <span aria-hidden="true">→</span></button><a class="gw__more" href="#${p.slug}">Xem chi tiết ›</a></div></div>`;
    price();
  }
  const price = () => { const p = L[active]; $('#gw-price').textContent = money(p.price + (p.drink ? SIZE[size] : 0)); };
  // scroll-driven: the section is N screens tall, its inner panel is sticky; scrolling down turns the counter one drink at a time
  const pin = $('#gw-pin'), STEP = () => innerHeight * .34;
  const hdr = () => ($('.header')?.getBoundingClientRect().height || 0);
  const layout = () => { const h = hdr(), vh = innerHeight - h; pin.style.top = h + 'px'; pin.style.height = vh + 'px'; root.style.height = (vh + (N - 1) * STEP()) + 'px'; };
  const range = () => root.offsetHeight - pin.offsetHeight;
  const startY = () => root.getBoundingClientRect().top + scrollY - hdr();
  const fromScroll = () => { if (cur !== 'menu') return; const r = range(); if (r <= 0) return; const prog = Math.max(0, Math.min(1, (scrollY - startY()) / r)); target = pos = prog * (N - 1); hideHint(); render(); };  // follow the scroll 1:1; a lerp lags behind the finger and reads as shaking on phones
  addEventListener('scroll', fromScroll, { passive: true });
  goTo = (i) => { scrollTo({ top: startY() + (i / (N - 1)) * range() + 1, behavior: reduce ? 'auto' : 'smooth' }); };
  go = (n) => goTo(Math.max(0, Math.min(N - 1, Math.round(n))));
  stage.addEventListener('click', (e) => { const c = e.target.closest('.gw__cup'); if (c) goTo(+c.dataset.i); });
  stage.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(active + 1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(active - 1); } });
  $('#gw-prev').addEventListener('click', () => go(active - 1)); $('#gw-next').addEventListener('click', () => go(active + 1));
  $('#gw-tabs').addEventListener('click', (e) => { if (e.target.closest('[data-gwall]')) return $('#results-bar')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); const t = e.target.closest('.gw__tab'); if (t) goTo(L.findIndex((p) => grp[p.id] === t.dataset.gwcat)); });
  $('#gw-ruler').addEventListener('click', (e) => { const t = e.target.closest('.gw__tick'); if (t) goTo(+t.dataset.i); });
  $('#gw-info').addEventListener('click', (e) => {
    const s = e.target.closest('[data-gwsize]'); if (s) { size = s.dataset.gwsize; $$('[data-gwsize]', root).forEach((b) => b.setAttribute('aria-pressed', b === s)); price(); return; }
    if (e.target.closest('#gw-add')) { const p = L[active]; addLine(p.id, p.drink ? { ...DEF_OPTS, size } : {}, '', 1); }
  });
  $('#gw-cap').addEventListener('click', (e) => { if (e.target.closest('[data-gwadd]')) { const p = L[active]; p.drink ? openDrawer(p.id) : addLine(p.id, {}, '', 1); } });
  stage.addEventListener('pointerdown', (e) => { if (e.target.closest('.gw__cap')) e.stopImmediatePropagation(); }, true);
  $('#gw-phi').addEventListener('click', (e) => { const on = root.classList.toggle('show-phi'); e.currentTarget.setAttribute('aria-pressed', on); });
  const boot = () => { layout(); measure(); if (!W) return; fromScroll(); render(); };
  // phones fire resize all the time while scrolling (the address bar slides in/out and changes innerHeight); re-laying out then
  // changed the section height mid-scroll and the page jumped, so only a real width change (rotate, window resize) re-lays out
  let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; boot(); });
  let started = false;
  const start = () => { if (cur !== 'menu') return; if (build()) pos = target = Math.min(pos, N - 1); layout(); measure(); if (!W) return; if (!started) { started = true; pos = target = 0; } fromScroll(); render(); kick(); };
  document.addEventListener('laca:route', () => requestAnimationFrame(start));
  requestAnimationFrame(start);
})();