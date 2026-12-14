/* Tab của trang "Sự kiện & Ưu đãi" (chạy cuối cùng) */
'use strict';

/* ================= Deals page tabs: one section at a time instead of a 14-screen scroll ================= */
const DTABS = ['su-kien', 'deal', 'ma', 'qua'];
S.dtab = DTABS.includes(S.dtab) ? S.dtab : (EV_LIVE.length ? 'su-kien' : 'deal');
function showDtab(t, focus) {
  S.dtab = t; save();
  $$('[data-dtab]').forEach((b) => { const on = b.dataset.dtab === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $$('[data-dpanel]').forEach((p) => { p.hidden = p.dataset.dpanel !== t; });
  if (focus) $(`[data-dtab="${t}"]`).focus();
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-dtab]'); if (b) { showDtab(b.dataset.dtab); $('.dtabs-head')?.scrollIntoView({ block: 'start' }); } });
document.addEventListener('keydown', (e) => {
  if (!e.target.closest?.('.dtabs') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault();
  const i = DTABS.indexOf(S.dtab); showDtab(DTABS[(i + (e.key === 'ArrowRight' ? 1 : -1) + 4) % 4], true);
});
document.addEventListener('laca:route', () => { if (cur === 'deals') showDtab(S.dtab); });
showDtab(S.dtab);
