/* Mỗi trang là một file .html riêng. Router đọc phần sau dấu # (#menu-ca-phe, #ca-phe-muoi-neon…):
 * địa chỉ thuộc trang đang mở thì vẽ ngay tại chỗ, thuộc trang khác thì mở file .html của trang đó. */
'use strict';

/* ================= SEO helpers ================= */
function setDesc(t) { $('meta[name="description"]').setAttribute('content', t); }
function setLD(obj) { let el = $('#ld'); if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'ld'; document.head.append(el); } el.textContent = obj ? JSON.stringify(obj) : ''; }
const DESC = {
  home: 'LaCa Coffee — cà phê đường phố Sài Gòn phong cách Neon Street-Pop. Cà phê muối, matcha, trà trái cây giao 30 phút tại TP.HCM.',
  menu: 'Menu LaCa Coffee: cà phê, matcha, trà trái cây, bánh ngọt và combo. Tìm món, lọc theo giá, chọn size, đường, đá theo gu.',
  deals: 'Sự kiện & Ưu đãi LaCa: mùa lễ 20/10 và Halloween, Flash Sale 14h–16h, mã giảm 50K, freeship từ 80K, giảm 20% cà phê muối.',
  about: 'Câu chuyện LaCa Coffee: hạt Robusta Đắk Lắk rang mộc, văn hoá cà phê vỉa hè Sài Gòn và 3 cửa hàng tại TP.HCM.',
  cart: 'Giỏ hàng LaCa Coffee.', checkout: 'Thanh toán đơn hàng LaCa Coffee.', order: 'Đơn hàng LaCa Coffee.', account: 'Tài khoản thành viên LaCa Coffee.', admin: 'Quản trị LaCa Coffee.', 404: 'Không tìm thấy trang.',
};
const ORG_LD = { '@context': 'https://schema.org', '@type': 'CafeOrCoffeeShop', name: 'LaCa Coffee', servesCuisine: 'Cà phê Việt Nam', priceRange: '25.000đ – 119.000đ', telephone: '1900 2232', address: { '@type': 'PostalAddress', streetAddress: '120/4 Trần Hưng Đạo', addressLocality: 'Quận 1', addressRegion: 'TP. Hồ Chí Minh', addressCountry: 'VN' } };

/* ================= ROUTER ================= */
const TITLES = { home: 'LaCa Coffee', menu: 'Menu', deals: 'Sự kiện & Ưu đãi', about: 'Về chúng tôi', cart: 'Giỏ hàng', checkout: 'Thanh toán', order: 'Đơn hàng', account: 'Tài khoản', admin: 'Quản trị', policy: 'Chính sách', staff: 'Khu vực nhân viên', 404: 'Không tìm thấy' };
const NAV = { home: 'home', menu: 'menu', product: 'menu', deals: 'deals', about: 'about' };
const FILE = { home: 'index.html', menu: 'menu.html', product: 'product.html', deals: 'deals.html', about: 'about.html', cart: 'cart.html', checkout: 'checkout.html', order: 'order.html', account: 'account.html', admin: 'admin.html', staff: 'admin.html', policy: 'policy.html', 404: '404.html' };
// "#ca-phe-muoi-neon" → ['product', 'muoi'], "#menu-matcha" → ['menu', 'matcha'], "#cart" → ['cart', '']
function parse(h) {
  if (BY_SLUG[h]) return ['product', BY_SLUG[h].id];
  if (h.startsWith('p-')) return ['product', h.slice(2)];
  if (h.startsWith('track-')) return ['order', 'track:' + h.slice(6)];
  if (h === 'hom-nay-uong-gi') return ['menu', 'picker'];
  if (h.startsWith('menu-')) return ['menu', h.slice(5)];
  if (h.startsWith('account-')) return ['account', h.slice(8)];
  if (h.startsWith('admin-')) return ['admin', h.slice(6)];
  if (h === 'order-failed') return ['order', 'failed'];
  if (h === 'search') return ['menu', 'search'];
  if (h === 'chinh-sach' || h.startsWith('chinh-sach-')) return ['policy', h.slice(11)];
  return [h, ''];
}
const urlFor = (h) => { const [page] = parse(h); return FILE[page] ? FILE[page] + (h === page ? '' : '#' + h) : FILE[404]; };
const onThisPage = (page) => !!$(`[data-page="${page}"]`);
function bar(html) { const b = $('#mobile-bar'); b.innerHTML = html; b.hidden = !html; document.body.classList.toggle('has-mobile-bar', !!html); if (!html) b.onclick = null; }
function go(h) {
  if (!onThisPage(parse(h)[0])) { location.href = urlFor(h); return; }
  if (location.hash.slice(1) === h) route(); else location.hash = h;
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || $('.page').dataset.page;
  let [page, arg] = parse(h);
  // a link to another page (e.g. "#cart" clicked on the menu page): open that file instead of the old hash entry
  if (!onThisPage(page)) {
    if (!FILE[page] && cloud.sb && !cloud.ready) return; // maybe a dish added on the admin page: route again once the menu arrives from Supabase
    if (FILE[page] && page !== '404') return location.replace(urlFor(h));
    if (!onThisPage('404')) return location.replace(FILE[404]);
    page = '404';
  }
  if (h.startsWith('p-') && BY[arg]) history.replaceState(null, '', '#' + BY[arg].slug);
  if (page === 'admin' && me()?.role !== 'admin') page = 'staff'; // staff-only area
  if (D.el.open) D.el.close();
  if (typeof sheetF === 'function') sheetF(false);
  $('#sheet').hidden = true; document.body.style.overflow = '';
  bar('');
  $$('.page').forEach((s) => { s.hidden = s.dataset.page !== page; });
  document.body.classList.toggle('is-admin', page === 'admin');
  $$('.nav a, .sheet nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === FILE[NAV[page]]));
  $('#cart').toggleAttribute('aria-current', page === 'cart' || page === 'checkout');
  $('#acct-btn')?.toggleAttribute('aria-current', page === 'account');
  document.title = (page === 'home' ? '' : TITLES[page] + ' · ') + 'LaCa Coffee';
  setDesc(DESC[page] || DESC.home); setLD(page === 'home' || page === 'about' ? ORG_LD : null);
  if (page !== cur || page === 'product') window.scrollTo(0, 0);
  cur = page;
  if (page === 'menu') {

    M.cat = CATS.some((c) => c[0] === arg) ? arg : 'all';
    if (arg === 'moi') { M.flag.add('new'); $('input[name=flag][value=new]').checked = true; }
    renderMenu();
    if (arg === 'search') setTimeout(() => $('a[data-hsearch]')?.click(), 50);
    if (arg === 'moi' || (arg && arg !== 'all' && CATS.some((c) => c[0] === arg))) setTimeout(() => $('#results-bar')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 80); // category links land on the filtered list, past the wheel
    if (arg === 'picker') setTimeout(() => $('#gw')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }
  if (page === 'product') renderProduct(arg);
  if (page === 'cart') renderCart();
  if (page === 'checkout') renderCheckout();
  if (page === 'order') arg.startsWith('track:') ? renderTrack(arg.slice(6)) : renderOrder(arg === 'failed');
  if (page === 'account') renderAccount(arg);
  if (page === 'deals') renderDeals();
  if (page === 'admin') renderAdmin(arg);
  if (page === 'policy') renderPolicy(arg);
  if (page === 'home') { renderProductGrids(); renderNewForYou(); revealHome(); }
  sweepImgs(); syncCompare(); $('#compare-tray').hidden = !S.cmp.length || !['home', 'menu', 'product'].includes(page);
  // first load: leave focus at the top so Tab reaches the skip link; later: only when the user navigated or focus was lost in the re-render
  const lost = document.activeElement === document.body || !document.activeElement;
  if (route.ran && (lost || location.hash !== route.hash)) $('#main').focus({ preventScroll: true });
  route.ran = true; route.hash = location.hash;
  if (S.flash) { toast(S.flash); S.flash = ''; save(); } // message left by the previous page
  document.dispatchEvent(new Event('laca:route'));
}
window.addEventListener('hashchange', route);

/* Header mobile sheet */
const openSheet = (on) => { $('#sheet').hidden = !on; $('#menu-open').setAttribute('aria-expanded', on); document.body.style.overflow = on ? 'hidden' : ''; (on ? $('#menu-close') : $('#menu-open')).focus(); };
$('#menu-open').addEventListener('click', () => openSheet(true));
$('#menu-close').addEventListener('click', () => openSheet(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#sheet').hidden) openSheet(false); if ($('#filters')?.classList.contains('open')) sheetF(false); } });

$('#phi-toggle').addEventListener('click', (e) => { const on = document.body.classList.toggle('show-phi'); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? 'Ẩn lưới tỷ lệ vàng' : 'Hiện lưới tỷ lệ vàng'; if (on) window.scrollTo({ top: 0, behavior: 'smooth' }); });
syncCartBadge(); renderProductGrids(); route();
ensureDemo().then(syncAccountUI); syncAccountUI();
