/* Trang chủ: số món mỗi danh mục, banner */
'use strict';

/* ================= Home: real category counts ================= */
$$('[data-page="home"] .cat').forEach((a) => { const c = a.getAttribute('href').replace(/^.*#menu-/, ''), n = P.filter((p) => p.cat === c).length; const el = $('.cat__count', a); if (el) el.textContent = `${n} món`; });

/* ================= Home: hero carousel ================= */
(() => {
  const root = $('.hero--carousel'); if (!root) return;
  const slides = $$('.slide', root), dots = $$('.hero__dot', root), DUR = 6500;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = 0, timer = null, paused = reduce, hover = false;
  const show = (n, user) => {
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => { const on = k === i; s.classList.toggle('is-active', on); s.setAttribute('aria-hidden', !on); s.inert = !on; });
    dots.forEach((d, k) => { d.setAttribute('aria-current', k === i); d.classList.remove('is-run'); });
    const c = $('.hero__count b', root); if (c) c.textContent = String(i + 1).padStart(2, '0');
    if (user) restart(); else arm();
  };
  const arm = () => { clearTimeout(timer); if (paused || hover || cur !== 'home') return; void dots[i].offsetWidth; dots[i].classList.add('is-run'); timer = setTimeout(() => show(i + 1), DUR); };
  const restart = () => { dots.forEach((d) => d.classList.remove('is-run')); arm(); };
  $('[data-hero="prev"]', root).addEventListener('click', () => show(i - 1, true));
  $('[data-hero="next"]', root).addEventListener('click', () => show(i + 1, true));
  dots.forEach((d, k) => d.addEventListener('click', () => show(k, true)));
  const pb = $('[data-hero="pause"]', root);
  const setPaused = (v) => { paused = v; pb.setAttribute('aria-pressed', v); pb.setAttribute('aria-label', v ? 'Tiếp tục trình chiếu' : 'Tạm dừng trình chiếu'); $('use', pb).setAttribute('href', v ? '#i-play' : '#i-pause'); root.classList.toggle('is-paused', v); v ? (clearTimeout(timer), dots.forEach((d) => d.classList.remove('is-run'))) : arm(); };
  pb.addEventListener('click', () => setPaused(!paused));
  root.addEventListener('mouseenter', () => { hover = true; clearTimeout(timer); root.classList.add('is-hover'); });
  root.addEventListener('mouseleave', () => { hover = false; root.classList.remove('is-hover'); restart(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(i - 1, true); if (e.key === 'ArrowRight') show(i + 1, true); });
  let x0 = null; root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  root.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) show(i + (e.clientX < x0 ? 1 : -1), true); x0 = null; });
  document.addEventListener('laca:route', () => (cur === 'home' ? restart() : clearTimeout(timer)));
  setPaused(paused); show(3); // open on "Món mới" like the paper mockup
  // thumbnails + entry paths carry live data
  $$('[data-price-of]', root).forEach((e) => { e.textContent = money(BY[e.dataset.priceOf].price); });
  const news = P.filter((p) => isNew(p.id));
  $$('[data-hp="pool"]').forEach((e) => { e.textContent = P.filter((p) => p.drink && p.stock > 0).length; });
  $$('[data-hp="new"]').forEach((e) => { e.textContent = news.length; });
  $$('[data-hp="faces"]').forEach((e) => { e.innerHTML = news.slice(0, 4).map((p) => `<img src="${img(p.img)}" alt="" width="26" height="26">`).join('') + `<span>${esc(news[0]?.name || '')}…</span>`; });
})();
