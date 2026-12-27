/* ===== LaCa Coffee – Loading "Chào buổi sáng" (css/loader.css) =====
   Lời chào đổi theo buổi (giờ Việt Nam): sáng 5–11h · trưa 11–14h · chiều 14–18h · tối 18–22h · khuya 22–5h.
   Một biến `progress` (0 → 100) điều khiển: thanh nạp năng lượng, mặt trời mọc dần, và tâm trạng ly cà phê:
     0–29%  ngủ gật (zzz)   ·   30–69% tỉnh dậy, nhún nhảy   ·   70–99% hăng hái, nhảy nhanh   ·   100% mắt sao, bật nhảy.
   - Chạy đều trong DURATION (5 giây). Trang (khung + ảnh hero) chưa tải xong thì dừng ở 90% chờ.
   - 100%: giữ HOLD (0,6 giây) cho thấy ly "full năng lượng", rồi màn hình thu tròn lại, lộ trang chủ.
   - Mạng chậm: tối đa MAX_WAIT (9 giây) thì vẫn vào trang. Mỗi phiên (tab) chỉ hiện 1 lần (sessionStorage). */
(() => {
  const el = document.getElementById('loader');
  if (!el || document.documentElement.classList.contains('no-loader')) return;

  const DURATION = 5000, MAX_WAIT = 9000, HOLD = 600, EXIT = 750;
  const BAR_W = 456;                  // bề rộng lòng thanh (trùng với SVG)
  const SUN_DROP = 80;                // mặt trời bắt đầu thấp hơn 80 đơn vị rồi mọc lên
  // Lời chào theo buổi (giờ Việt Nam, không phụ thuộc múi giờ máy khách):
  // [từ giờ, class, tiêu đề, nhãn dán, [lời nhắn 0–29%, 30–69%, 70–99%], lời chúc khi xong]
  const PERIODS = [
    [5, 'morning', 'CHÀO BUỔI SÁNG!', 'LY CÀ PHÊ ĐẦU NGÀY ĐANG TỚI', ['Còn buồn ngủ quá…', 'Đang pha phin cho bạn…', 'Năng lượng đang dâng trào!'], 'Chúc bạn một ngày rực rỡ!'],
    [11, 'noon', 'CHÀO BUỔI TRƯA!', 'NẠP CAFFEINE GIỮA NGÀY', ['Trưa nay hơi đuối nè…', 'Đang lắc ly mát lạnh…', 'Tỉnh táo trở lại rồi!'], 'Chúc bạn buổi trưa thật tươi!'],
    [14, 'afternoon', 'CHÀO BUỔI CHIỀU!', 'XẾ CHIỀU THÊM LY TỈNH TÁO', ['Cơn buồn ngủ chiều ập tới…', 'Đang pha ly xế cho bạn…', 'Sẵn sàng chiến tiếp!'], 'Chúc buổi chiều thật năng suất!'],
    [18, 'evening', 'CHÀO BUỔI TỐI!', 'TỐI NAY UỐNG GÌ CHO CHILL?', ['Tan làm mệt quá trời…', 'Đang pha ly thư giãn…', 'Tối nay quẩy nhẹ thôi!'], 'Chúc bạn buổi tối thật chill!'],
    [22, 'night', 'KHUYA RỒI NÈ!', 'CÚ ĐÊM CŨNG CẦN NĂNG LƯỢNG', ['Mắt díp lại rồi…', 'Đang pha ly cho cú đêm…', 'Tỉnh như sáo luôn!'], 'Thức khuya nhớ giữ sức nha!'],
  ];
  const vnH = new Date(Date.now() + 7 * 3600e3).getUTCHours();
  const P = [...PERIODS].reverse().find(([h]) => vnH >= h) || PERIODS[PERIODS.length - 1]; // 0–4h vẫn là "khuya"
  const STAGES = [                    // [từ %, class, lời nhắn]
    [0, 'ld-s1', P[4][0]],
    [30, 'ld-s2', P[4][1]],
    [70, 'ld-s3', P[4][2]],
  ];
  el.classList.add('ld-t-' + P[1]);
  // tiêu đề dài hơn khung thì co lại cho vừa (không tràn khỏi màn hình điện thoại)
  const fit = (node, max) => { try { node.removeAttribute('textLength'); if (node.getComputedTextLength() > max) { node.setAttribute('textLength', max); node.setAttribute('lengthAdjust', 'spacingAndGlyphs'); } } catch (e) {} };
  el.querySelectorAll('.ld-head').forEach((n) => { n.textContent = P[2]; fit(n, 700); });
  const sticker = el.querySelector('.ld-sticker__t'); if (sticker) { sticker.textContent = P[3]; fit(sticker, 312); }
  const $ = (id) => document.getElementById(id);
  const fill = $('ld-fill'), sun = $('ld-sun'), pct = $('ld-pct'), msg = $('ld-msg');
  const label = el.querySelector('.ld-label');

  let progress = 0, stage = -1, loaded = false, done = false;
  const start = Date.now();

  function setProgress(v) {
    progress = Math.max(0, Math.min(100, v));
    const k = progress / 100;
    fill.setAttribute('width', (BAR_W * k).toFixed(1));
    sun.setAttribute('transform', `translate(0 ${(SUN_DROP * (1 - k)).toFixed(1)})`);
    pct.textContent = Math.round(progress) + '%';
    let s = 0; STAGES.forEach(([from], i) => { if (progress >= from) s = i; });
    if (s !== stage) {
      stage = s;
      STAGES.forEach(([, cls]) => el.classList.remove(cls));
      el.classList.add(STAGES[s][1]);
      msg.textContent = STAGES[s][2];
    }
  }

  function finish() {
    if (done) return; done = true;
    clearInterval(timer);
    setProgress(100);
    el.classList.add('is-ready');
    label.textContent = 'FULL NĂNG LƯỢNG!';
    msg.textContent = P[5];
    setTimeout(() => {
      el.classList.add('is-done');
      document.documentElement.classList.remove('is-loading');
      try { sessionStorage.setItem('laca-loaded', '1'); } catch (e) {}
      setTimeout(() => el.remove(), EXIT + 100);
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
