/* Hàm tiện ích dùng chung ($, $$, định dạng tiền…) */
'use strict';

let cur = '';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// giá quy đổi tham khảo theo ngôn ngữ khách chọn (LANG ở header.js); đơn hàng và thanh toán vẫn tính bằng VND
const FX = { en: ['USD', 'en-US', 26300], ko: ['KRW', 'ko-KR', 18.9], ja: ['JPY', 'ja-JP', 175] }; // số VND cho 1 đơn vị ngoại tệ, dùng khi chưa lấy được tỉ giá mới
let fxLive = {}; try { fxLive = JSON.parse(localStorage.getItem('laca-fx')) || {}; } catch { /* no storage */ }
if (typeof LANG !== 'undefined' && FX[LANG] && !(Date.now() - (fxLive.t || 0) < 864e5)) // tỉ giá mới mỗi ngày một lần
  fetch('https://open.er-api.com/v6/latest/VND').then((r) => r.json()).then((d) => { if (d.result !== 'success') return; fxLive = { t: Date.now(), USD: 1 / d.rates.USD, KRW: 1 / d.rates.KRW, JPY: 1 / d.rates.JPY }; try { localStorage.setItem('laca-fx', JSON.stringify(fxLive)); } catch { /* no storage */ } }).catch(() => { /* offline: keep the built-in rate */ });
const fxText = (n) => { const c = typeof LANG !== 'undefined' && FX[LANG]; if (!c) return ''; return ' (≈ ' + new Intl.NumberFormat(c[1], { style: 'currency', currency: c[0], maximumFractionDigits: c[0] === 'USD' ? 2 : 0 }).format(n / (fxLive[c[0]] || c[2])) + ')'; };
const money = (n) => Math.round(n).toLocaleString('vi-VN') + 'đ' + fxText(n);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const ico = (n, cls = 'ico') => `<svg class="${cls}"><use href="#i-${n}"/></svg>`;
const SEP = '<span class="acrumbs__sep" aria-hidden="true">›</span>'; // breadcrumb separator, the same on every page
const img = (k) => (/[/:]/.test(k) ? k : `img/${k}.webp`); // a full link pasted in the admin page is used as is
