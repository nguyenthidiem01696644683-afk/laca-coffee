/* Hộp thoại và lớp nổi dùng chung cho mọi trang: drawer chọn nhanh (size, đường, đá), hộp đăng nhập,
 * bảng so sánh món, khay so sánh, thanh dưới trên điện thoại, thông báo nhỏ (toast).
 * Thẻ <script src="js/dialogs.js"> đặt ngay sau </main>; nó chèn HTML vào đúng chỗ đó lúc trang đang tải
 * (trước khi ui.js, auth.js… chạy) rồi tự xoá thẻ script. Sửa ở đây là đổi cho tất cả các trang. */
'use strict';
(() => {
  const me = document.currentScript;
  me.insertAdjacentHTML('beforebegin', `<dialog class="drawer" id="drawer" aria-labelledby="d-name">
  <button class="iconbtn drawer__close" type="button" data-close aria-label="Đóng"><svg class="ico"><use href="#i-x"/></svg></button>
  <div class="drawer__scroll">
    <div class="drawer__photo"><img id="d-img" src="img/latte-muoi.webp" alt=""><span class="sticker" id="d-tag"></span></div>
    <div class="drawer__head">
      <h2 id="d-name"></h2>
      <div class="card__meta"><span class="rating"><svg class="ico"><use href="#i-star"/></svg><span id="d-rating"></span></span><span class="card__sold" id="d-sold"></span></div>
      <p class="drawer__desc" id="d-desc"></p>
      <span class="price" id="d-price"></span>
      <a class="linkbtn linkbtn--ink" id="d-more" href="menu.html" style="justify-self:start">Xem chi tiết món →</a>
    </div>
    <div class="d-options" id="d-options"></div>
  </div>
  <label class="d-remember"><input type="checkbox" id="d-remember"><span>Nhớ lựa chọn này. Lần sau bấm “+ Giỏ” là thêm luôn</span></label>
  <div class="drawer__foot">
    <div class="qty"><button type="button" data-qty="-1" aria-label="Bớt 1">−</button><output id="d-qty" aria-live="polite">1</output><button type="button" data-qty="1" aria-label="Thêm 1">+</button></div>
    <button class="btn drawer__add" id="d-add" type="button"><span id="d-add-label">Thêm vào giỏ</span><span id="d-total"></span></button>
  </div>
</dialog>

<dialog class="drawer auth" id="auth" aria-labelledby="auth-h">
  <button class="iconbtn drawer__close" type="button" data-close aria-label="Đóng"><svg class="ico"><use href="#i-x"/></svg></button>
  <div class="drawer__scroll" id="auth-body"></div>
</dialog>

<dialog class="modal" id="compare" aria-labelledby="cmp-h">
  <div class="modal__head"><h2 class="h-block" id="cmp-h">So sánh món</h2><button class="iconbtn" type="button" data-close aria-label="Đóng"><svg class="ico"><use href="#i-x"/></svg></button></div>
  <div class="modal__body" id="compare-body"></div>
</dialog>

<div class="compare-tray" id="compare-tray" hidden>
  <div class="compare-tray__thumbs" id="compare-thumbs"></div>
  <b id="compare-label"></b>
  <button class="btn btn--sm btn--dark" type="button" id="compare-open">So sánh</button>
  <button class="iconbtn" type="button" id="compare-clear" aria-label="Bỏ so sánh" style="width:34px;height:34px"><svg class="ico"><use href="#i-x"/></svg></button>
</div>

<div class="mobile-bar" id="mobile-bar" hidden></div>
<div class="toast" id="toast" role="status" aria-live="polite" hidden><svg class="ico"><use href="#i-check"/></svg><span id="toast-text"></span></div>`);
  me.remove();
})();
