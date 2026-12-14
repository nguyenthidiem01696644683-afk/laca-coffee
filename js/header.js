/* Thanh chữ chạy khuyến mãi, header (logo, menu, tìm kiếm, giỏ, tài khoản), menu điện thoại và ô tìm kiếm: dùng chung cho mọi trang.
 * Thẻ <script src="js/header.js"> đặt đúng chỗ phần này trong trang; nó chèn HTML vào ngay vị trí đó lúc trang đang tải
 * (trước khi các script khác chạy) rồi tự xoá thẻ script, nên trang giống hệt như khi viết HTML trực tiếp.
 * Sửa header ở đây là đổi cho tất cả các trang. */
'use strict';
(() => {
  const me = document.currentScript;
  me.insertAdjacentHTML('beforebegin', `<div class="ticker" role="region" aria-label="Khuyến mãi hôm nay">
  <div class="ticker__viewport"><div class="ticker__track"><div class="ticker__run"><span class="ticker__item">Giảm 20% cà phê muối · mã LACANEON</span><span class="ticker__item">Combo cà phê + bánh từ 69.000đ</span><span class="ticker__item">Freeship đơn từ 80.000đ · mã FREESHIP</span><span class="ticker__item">Flash Sale 14h–16h: cà phê chỉ 19K</span><span class="ticker__item">Giảm 50K đơn từ 150K · mã LACA50K</span></div><div class="ticker__run" aria-hidden="true"><span class="ticker__item">Giảm 20% cà phê muối · mã LACANEON</span><span class="ticker__item">Combo cà phê + bánh từ 69.000đ</span><span class="ticker__item">Freeship đơn từ 80.000đ · mã FREESHIP</span><span class="ticker__item">Flash Sale 14h–16h: cà phê chỉ 19K</span><span class="ticker__item">Giảm 50K đơn từ 150K · mã LACA50K</span></div></div></div>
  <a class="ticker__cta" href="deals.html">Xem ưu đãi</a>
</div>

<header class="header">
  <div class="wrap">
    <a class="logo notranslate" translate="no" href="index.html" aria-label="LaCa Coffee — Trang chủ"><span class="logo__mark"><svg class="ico"><use href="#i-mark"/></svg></span>LaCa<span class="logo__sub">Coffee</span></a>
    <nav class="nav" aria-label="Chính">
      <a href="index.html">Trang chủ</a>
      <a href="menu.html">Menu</a>
      <a href="deals.html">Sự kiện &amp; Ưu đãi</a>
      <a href="about.html">Về chúng tôi</a>
    </nav>
    <div class="actions">
      <select class="lang hide-sm notranslate" translate="no" data-lang aria-label="Ngôn ngữ · Language"></select>
      <a class="iconbtn" href="#search" aria-label="Tìm món" aria-haspopup="dialog" aria-expanded="false" data-hsearch><svg class="ico"><use href="#i-search"/></svg></a>
      <button class="iconbtn hide-sm" type="button" data-a11y aria-label="Hỗ trợ truy cập" title="Hỗ trợ truy cập"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4.5" r="2"/><path d="M4 8.5h16M12 8.5v5M9 21l3-7.5 3 7.5"/></svg></button>
      <a class="iconbtn hide-sm" href="account.html#account-wishlist" aria-label="Món yêu thích"><svg class="ico"><use href="#i-heart"/></svg></a>
      <button class="iconbtn bell" id="bell-btn" type="button" aria-haspopup="dialog" aria-label="Thông báo" hidden><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="bell__n" aria-hidden="true"></span></button>
      <a class="cart" id="cart" href="cart.html" aria-label="Giỏ hàng"><svg class="ico"><use href="#i-cart"/></svg><span id="cart-count">0</span></a>
      <button class="iconbtn" id="acct-btn" type="button" aria-haspopup="dialog" aria-label="Tài khoản"><svg class="ico"><use href="#i-user"/></svg></button>
      <button class="iconbtn menu-btn" id="menu-open" type="button" aria-label="Mở menu" aria-expanded="false" aria-controls="sheet"><svg class="ico"><use href="#i-menu"/></svg></button>
    </div>
  </div>
</header>

<div class="sheet" id="sheet" hidden>
  <div class="sheet__top"><span class="logo" style="color:var(--on-dark)"><span class="logo__mark" style="color:var(--ink)"><svg class="ico"><use href="#i-mark"/></svg></span>LaCa Coffee</span><button class="iconbtn" id="menu-close" type="button" aria-label="Đóng menu"><svg class="ico"><use href="#i-x"/></svg></button></div>
  <nav aria-label="Menu di động"><a href="index.html">Trang chủ</a><a href="menu.html">Menu</a><a href="deals.html">Sự kiện &amp; Ưu đãi</a><a href="about.html">Về chúng tôi</a><a href="account.html">Tài khoản</a><a href="account.html#account-wishlist">Món yêu thích</a><button class="sheet__mode" type="button" data-a11y>Hỗ trợ truy cập</button><button class="sheet__mode" type="button" data-readpage aria-pressed="false">🔊 Nghe nội dung trang</button><button class="sheet__mode" type="button" data-mode-toggle aria-pressed="false">Giao diện tối</button><select class="lang lang--sheet notranslate" translate="no" data-lang aria-label="Ngôn ngữ · Language"></select></nav>
</div>
<div class="hsearch" id="hsearch" role="dialog" aria-label="Tìm món" hidden>
  <div class="hsearch__box">
    <label class="hsearch__field"><svg class="ico"><use href="#i-search"/></svg><span class="sr">Tìm món</span><input id="hs-q" type="search" placeholder="Gõ tên món: bạc xỉu, matcha, flan…" autocomplete="off" enterkeyhint="search"><button class="hsearch__x" type="button" data-hs-close aria-label="Đóng tìm kiếm"><svg class="ico"><use href="#i-x"/></svg></button></label>
    <div class="hsearch__hint" id="hs-hint"></div>
    <ul class="hsearch__list" id="hs-list" role="listbox" aria-label="Kết quả"></ul>
    <a class="hsearch__all" id="hs-all" href="menu.html" hidden></a>
  </div>
</div>`);
  me.remove();
})();

/* ================= Đa ngôn ngữ: Google Translate dịch cả trang ================= */
// lựa chọn nằm trong cookie googtrans (Google tự đọc cookie này); tiếng Việt = không có cookie, không tải Google
const LANGS = [['vi', 'Tiếng Việt'], ['en', 'English'], ['ko', '한국어'], ['ja', '日本語']];
const LANG = (document.cookie.match(/googtrans=\/vi\/(en|ko|ja)\b/) || [])[1] || 'vi';
function setLang(l) {
  const host = location.hostname, gone = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  [gone, `${gone}; domain=${host}`, `${gone}; domain=.${host}`].forEach((c) => { document.cookie = c; }); // Google may have set it per domain too
  if (l !== 'vi') document.cookie = `googtrans=/vi/${l}; path=/; max-age=31536000`;
  location.reload();
}
document.querySelectorAll('[data-lang]').forEach((s) => {
  s.innerHTML = LANGS.map(([k, t]) => `<option value="${k}"${k === LANG ? ' selected' : ''}>${t}</option>`).join('');
  s.addEventListener('change', () => setLang(s.value));
});
if (LANG !== 'vi') {
  window.gtInit = () => new google.translate.TranslateElement({ pageLanguage: 'vi', includedLanguages: 'en,ko,ja', autoDisplay: false }, 'gt');
  document.body.insertAdjacentHTML('beforeend', '<div id="gt" hidden></div>');
  const sc = document.createElement('script'); sc.src = 'https://translate.google.com/translate_a/element.js?cb=gtInit'; document.head.append(sc);
}