/* Giao diện sáng / tối */
'use strict';

/* ================= Light / dark (nâu đen) mode: user's choice, remembered on this device ================= */
function applyMode() {
  const dark = S.mode === 'dark'; document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  $$('[data-mode-toggle]').forEach((b) => { b.setAttribute('aria-pressed', dark); b.setAttribute('aria-label', dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'); if (b.matches('.sheet__mode')) b.textContent = dark ? 'Giao diện sáng' : 'Giao diện tối'; });
}
document.addEventListener('click', (e) => { if (!e.target.closest('[data-mode-toggle]')) return; S.mode = S.mode === 'dark' ? 'light' : 'dark'; save(); applyMode(); toast(S.mode === 'dark' ? 'Đã bật giao diện tối' : 'Đã bật giao diện sáng'); });
applyMode();
