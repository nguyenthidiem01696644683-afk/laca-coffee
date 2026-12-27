/* ===== LaCa Coffee – Loading screen: bé gấu trúc LaCa hút cà phê (css/loader.css) =====
   Một biến duy nhất `progress` (0 → 100) điều khiển cả thanh loading lẫn mực cà phê trong ly gấu trúc đang hút
   (hút càng lâu ly càng vơi: 0% ly đầy, 100% gần hết).
   - Chạy đều trong DURATION (5 giây). Trang (khung + ảnh hero) chưa tải xong thì dừng ở 90% chờ.
   - 100%: hiện "YOUR COFFEE IS READY!", gấu trúc nhún một cái, giữ 500ms rồi mờ dần vào trang chủ.
   - Mạng chậm: tối đa MAX_WAIT (9 giây) thì vẫn vào trang. Mỗi phiên (tab) chỉ hiện 1 lần (sessionStorage). */
(() => {
  const el = document.getElementById('loader');
  if (!el || document.documentElement.classList.contains('no-loader')) return;

  const DURATION = 5000, MAX_WAIT = 9000, HOLD = 500, FADE = 600;
  const BAR = { w: 756 };                    // bề rộng lòng thanh loading (trùng với SVG)
  const CUP = { drunk: 180 };                // phần ly đã uống: cao 0 lúc 0% → 180 lúc 100% (còn lại đáy ly)
  const $ = (id) => document.getElementById(id);
  const fill = $('ld-fill'), drunk = $('ld-drunk'), pct = $('ld-pct'), label = $('ld-label');

  let progress = 0, loaded = false, done = false;
  const start = Date.now();

  function setProgress(v) {
    progress = Math.max(0, Math.min(100, v));
    const k = progress / 100;
    fill.setAttribute('width', (BAR.w * k).toFixed(1));                         // thanh chạy trái → phải
    drunk.setAttribute('height', (CUP.drunk * k).toFixed(1));                    // ly vơi dần từ trên xuống theo từng ngụm
    pct.textContent = Math.round(progress) + '%';
  }

  function finish() {
    if (done) return; done = true;
    clearInterval(timer);
    setProgress(100);
    el.classList.add('is-ready');
    label.textContent = 'YOUR COFFEE IS READY!';
    setTimeout(() => {
      el.classList.add('is-done');
      document.documentElement.classList.remove('is-loading');
      try { sessionStorage.setItem('laca-loaded', '1'); } catch (e) {}
      setTimeout(() => el.remove(), FADE + 100);
    }, HOLD);
  }

  const timer = setInterval(() => {
    const t = Date.now() - start;
    setProgress(Math.min(t / DURATION * 100, loaded ? 100 : 90));
    if (loaded && t >= DURATION) finish();
  }, 30);

  // Trang sẵn sàng = khung trang đã dựng + ảnh hero đầu tiên đã tải (không chờ hết mọi ảnh bên dưới).
  const domReady = new Promise((ok) => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ok) : ok());
  const hero = new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = 'img/hero-matcha.webp'; });
  Promise.all([domReady, hero]).then(() => { loaded = true; });
  setTimeout(finish, MAX_WAIT);
  setProgress(0);
})();
