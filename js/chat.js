/* LaCa Support · chatbox nổi góc dưới bên phải (bước 21: AI chatbox + live chat).
   Thành phần độc lập: js/chat.js + css/chat.css (tự nạp). Cần js/cloud.js (biến `cloud`, Supabase client) nạp trước.
   - Khách không cần đăng nhập: Edge Function `chat` cấp mã bí mật ở tin đầu, lưu localStorage để tải lại trang vẫn xem được lịch sử.
   - Khách đăng nhập: supabase-js tự gửi JWT, hội thoại gắn với tài khoản.
   - Realtime: nghe kênh broadcast riêng của hội thoại (chỉ báo "có thay đổi"), rồi gọi function lấy tin mới;
     mất kết nối → tải lại khi kết nối lại / quay lại tab; khung chat mở thì kiểm tra định kỳ 15 giây cho chắc. */
'use strict';
(() => {
  if (window.__lacaChat) return; window.__lacaChat = true;
  const TOKEN_KEY = 'laca-chat-token', HAS_KEY = 'laca-chat-has', MAX = 1000, POLL_MS = 15000;
  const sb = typeof cloud !== 'undefined' ? cloud.sb : null;
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'css/chat.css'; document.head.appendChild(css);

  const I = {
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.8A8 8 0 1 1 21 12Z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" stroke-width="2.6"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M12 5l7 7-7 7"/></svg>',
    cup: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h12v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5Z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5c-.6 1 .6 2-.2 3M12 2.5c-.6 1 .6 2-.2 3"/></svg>',
    person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  };
  const CHIPS = ['Gợi ý món cho mình', 'Phí giao hàng bao nhiêu?', 'Có những cách thanh toán nào?', 'Kiểm tra đơn hàng thế nào?'];
  const STATUS = {
    none: ['ai', 'Trợ lý AI · trả lời ngay'],
    ai_active: ['ai', 'Trợ lý AI · trả lời ngay'],
    waiting_admin: ['wait', 'Đang chờ nhân viên LaCa…'],
    human_active: ['human', 'Nhân viên đang hỗ trợ bạn'],
    resolved: ['ai', 'Đã hỗ trợ xong · nhắn tiếp nếu cần'],
  };

  // ---------- trạng thái ----------
  let conv = null, msgs = new Map(), lastAt = null, open = false, sending = false, unread = 0, channel = null, chTopic = null, pollTimer = null, started = false, signedIn = false, askedName = false;

  // ---------- giao diện ----------
  const root = document.createElement('div');
  root.className = 'lchat';
  root.innerHTML = `
    <button class="lchat__fab" type="button" aria-label="Mở LaCa Support" aria-expanded="false" aria-controls="lchat-panel">
      <span class="lchat__fab-ico">${I.chat}</span><span class="lchat__fab-close">${I.x}</span>
      <span class="lchat__badge" hidden>0</span><span class="lchat__hint">Hỏi LaCa nè!</span>
    </button>
    <section class="lchat__panel" id="lchat-panel" role="dialog" aria-label="LaCa Support" hidden>
      <header class="lchat__head">
        <span class="lchat__avatar">${I.cup}</span>
        <div class="lchat__title"><b>LaCa Support</b><span class="lchat__status" data-k="ai"><i></i><span>Trợ lý AI · trả lời ngay</span></span></div>
        <button class="lchat__human" type="button">${I.person}<span>Gặp nhân viên</span></button>
        <button class="lchat__x" type="button" aria-label="Đóng khung chat">${I.x}</button>
      </header>
      <div class="lchat__conn" hidden></div>
      <div class="lchat__body" aria-live="polite"></div>
      <div class="lchat__chips"></div>
      <form class="lchat__form" novalidate>
        <textarea class="lchat__input" rows="1" maxlength="${MAX}" placeholder="Nhắn cho LaCa…" aria-label="Nội dung tin nhắn"></textarea>
        <button class="lchat__send" type="submit" aria-label="Gửi">${I.send}</button>
      </form>
      <p class="lchat__note">Trợ lý AI có thể nhầm. Thanh toán, hoàn tiền và trạng thái đơn do nhân viên LaCa xác nhận.</p>
    </section>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const fab = $('.lchat__fab'), panel = $('.lchat__panel'), body = $('.lchat__body'), input = $('.lchat__input'), form = $('.lchat__form');
  const badge = $('.lchat__badge'), chips = $('.lchat__chips'), conn = $('.lchat__conn'), humanBtn = $('.lchat__human');

  // nâng nút chat khi trang có thanh tổng tiền cố định ở đáy (giỏ hàng / thanh toán trên điện thoại)
  const bar = document.getElementById('mobile-bar');
  const liftCheck = () => root.classList.toggle('lchat--lift', !!bar && !bar.hidden);
  if (bar) new MutationObserver(liftCheck).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
  liftCheck();

  const fmtTime = (iso) => {
    const d = new Date(iso), now = new Date();
    const t = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? t : `${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })} ${t}`;
  };
  const textHtml = (s) => esc(s).replace(/\n/g, '<br>');

  function bubble(m) {
    if (m.sender_type === 'system') return `<div class="lchat__sys" data-id="${esc(m.id)}"><span>${textHtml(m.message_content)}</span></div>`;
    const mine = m.sender_type === 'customer';
    const tag = m.sender_type === 'ai' ? '<span class="lchat__tag lchat__tag--ai">AI</span>Trợ lý LaCa'
      : m.sender_type === 'admin' ? `<span class="lchat__tag lchat__tag--staff">Nhân viên</span>${esc((m.sender_label || 'LaCa').replace(/\s*\(Telegram\)$/, ''))}` : '';
    return `<div class="lchat__msg lchat__msg--${m.sender_type}${m.pending ? ' is-pending' : ''}" data-id="${esc(m.id)}">
      ${mine ? '' : `<span class="lchat__who">${tag}</span>`}
      <div class="lchat__bubble">${textHtml(m.message_content)}</div>
      <time datetime="${esc(m.created_at)}">${m.pending ? 'Đang gửi…' : m.failed ? 'Chưa gửi được' : fmtTime(m.created_at)}</time>
    </div>`;
  }
  const sorted = () => [...msgs.values()].sort((a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : String(a.id).localeCompare(String(b.id)));

  function render({ typing = false } = {}) {
    const list = sorted();
    const greet = `<div class="lchat__msg lchat__msg--ai"><span class="lchat__who"><span class="lchat__tag lchat__tag--ai">AI</span>Trợ lý LaCa</span>
      <div class="lchat__bubble">Chào bạn 👋 Mình là trợ lý của <b>LaCa Coffee</b>. Mình giúp bạn chọn món, xem giá, phí giao hàng, cách thanh toán và theo dõi đơn. Cần gặp nhân viên thì bấm nút phía trên nhé!</div></div>`;
    let html = greet + list.map(bubble).join('');
    const status = conv?.status || 'none';
    if (!signedIn && conv && !conv.name && !askedName && (status === 'waiting_admin' || status === 'human_active')) {
      html += `<form class="lchat__name"><label>Cho LaCa xin tên để nhân viên tiện xưng hô (không bắt buộc)</label>
        <div><input maxlength="60" autocomplete="name" placeholder="Tên của bạn"><button type="submit">Gửi</button></div></form>`;
    }
    if (typing) html += `<div class="lchat__msg lchat__msg--ai lchat__typing" aria-label="Trợ lý đang trả lời"><div class="lchat__bubble"><i></i><i></i><i></i></div></div>`;
    body.innerHTML = html;
    chips.innerHTML = !list.some((m) => m.sender_type === 'customer') ? CHIPS.map((c) => `<button type="button">${esc(c)}</button>`).join('') : '';
    chips.hidden = !chips.innerHTML;
    const [k, label] = STATUS[status] || STATUS.none;
    const st = $('.lchat__status'); st.dataset.k = k; st.querySelector('span').textContent = label;
    humanBtn.hidden = status === 'waiting_admin' || status === 'human_active';
    body.scrollTop = body.scrollHeight;
  }

  function setUnread(n) {
    unread = n; badge.hidden = !n || open; badge.textContent = n > 9 ? '9+' : String(n);
  }
  function setConn(state) { // '' | 'offline'
    conn.hidden = !state;
    conn.textContent = 'Mất kết nối, LaCa đang thử kết nối lại…';
    conn.dataset.k = state;
  }

  // ---------- gọi Edge Function ----------
  async function api(action, extra = {}) {
    if (!sb) throw new Error('LaCa Support chưa sẵn sàng, bạn tải lại trang giúp mình nhé.');
    const token = ls.get(TOKEN_KEY);
    const { data, error } = await sb.functions.invoke('chat', { body: { action, since: lastAt, ...extra }, headers: token ? { 'x-chat-token': token } : {} });
    if (error) {
      let msg = 'LaCa Support đang bận, bạn thử lại sau ít phút nhé.';
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch {}
      if (!navigator.onLine) msg = 'Bạn đang mất mạng, kiểm tra kết nối rồi gửi lại nhé.';
      throw new Error(msg);
    }
    return data;
  }

  function merge(data) {
    if (!data) return 0;
    if (data.token) { ls.set(TOKEN_KEY, data.token); }
    if (typeof data.signedIn === 'boolean') signedIn = data.signedIn;
    if (data.conversation !== undefined) {
      conv = data.conversation;
      if (conv) { ls.set(HAS_KEY, '1'); subscribe(conv.topic); }
    }
    let fresh = 0;
    for (const m of data.messages || []) {
      if (!msgs.has(m.id)) { fresh += m.sender_type !== 'customer' ? 1 : 0; }
      msgs.set(m.id, m);
      if (!lastAt || m.created_at > lastAt) lastAt = m.created_at;
    }
    return fresh;
  }

  async function refresh() {
    if (!conv && !ls.get(TOKEN_KEY) && !ls.get(HAS_KEY)) return;
    try {
      const fresh = merge(await api(started ? 'history' : 'start'));
      started = true;
      if (!open && fresh) setUnread(unread + fresh);
      if (open) render();
    } catch (e) { if (open) setConn(navigator.onLine ? '' : 'offline'); }
  }

  // ---------- realtime: 1 kênh duy nhất cho hội thoại hiện tại ----------
  function subscribe(topic) {
    if (!sb || !topic || topic === chTopic) return;
    if (channel) sb.removeChannel(channel);
    chTopic = topic; let wasDown = false;
    channel = sb.channel(topic).on('broadcast', { event: 'changed' }, () => refresh()).subscribe((s) => {
      if (s === 'SUBSCRIBED') { setConn(''); if (wasDown) refresh(); wasDown = false; }
      if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') { wasDown = true; if (open && !navigator.onLine) setConn('offline'); }
    });
  }
  window.addEventListener('online', () => { setConn(''); refresh(); });
  window.addEventListener('offline', () => open && setConn('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  // ---------- mở / đóng ----------
  function toggle(v = !open) {
    open = v;
    panel.hidden = !open; root.classList.toggle('is-open', open);
    fab.setAttribute('aria-expanded', String(open)); fab.setAttribute('aria-label', open ? 'Đóng LaCa Support' : 'Mở LaCa Support');
    clearInterval(pollTimer);
    if (open) {
      setUnread(0); render(); refresh();
      pollTimer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
      setTimeout(() => input.focus(), 60);
    }
  }
  fab.addEventListener('click', () => toggle());
  $('.lchat__x').addEventListener('click', () => { toggle(false); fab.focus(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { toggle(false); fab.focus(); } });

  // ---------- gửi tin ----------
  async function send(text) {
    text = String(text || '').trim();
    if (!text || sending) return;
    if (text.length > MAX) return flash(`Tin nhắn tối đa ${MAX} ký tự.`);
    sending = true; form.classList.add('is-busy');
    const tmp = { id: 'tmp-' + Date.now(), sender_type: 'customer', message_content: text, created_at: new Date().toISOString(), pending: true };
    msgs.set(tmp.id, tmp);
    const aiMode = !conv || conv.status === 'ai_active' || conv.status === 'resolved';
    render({ typing: aiMode });
    try {
      const data = await api('send', { text });
      msgs.delete(tmp.id); merge(data); started = true;
      render();
    } catch (e) {
      msgs.delete(tmp.id); render(); // chữ trả lại ô nhập để gửi lại, không để bong bóng lỗi
      flash(e.message); input.value = input.value || text; autosize();
    } finally { sending = false; form.classList.remove('is-busy'); }
  }
  function flash(t) {
    const n = document.createElement('div'); n.className = 'lchat__err'; n.textContent = t; body.appendChild(n); body.scrollTop = body.scrollHeight;
    setTimeout(() => n.remove(), 5000);
  }
  const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 112) + 'px'; };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; autosize(); send(t); });
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); });
  humanBtn.addEventListener('click', async () => {
    if (sending) return; sending = true; humanBtn.disabled = true;
    try { merge(await api('request_human')); started = true; render(); } catch (e) { flash(e.message); }
    finally { sending = false; humanBtn.disabled = false; }
  });
  body.addEventListener('submit', async (e) => {
    const f = e.target.closest('.lchat__name'); if (!f) return; e.preventDefault();
    const name = f.querySelector('input').value.trim(); askedName = true;
    if (name) { try { await api('set_name', { name }); if (conv) conv.name = name; } catch {} }
    render();
  });

  // đăng nhập / đăng xuất: đổi danh tính → tải lại hội thoại đúng người
  let authUid;
  sb?.auth?.onAuthStateChange?.((ev, session) => {
    const uid = session?.user?.id || null;
    if (authUid === undefined || ev === 'INITIAL_SESSION') { authUid = uid; return; }
    if (uid === authUid) return; // làm mới token / quay lại tab: cùng người → giữ nguyên
    authUid = uid;
    if (!uid) { ls.set(TOKEN_KEY, null); ls.set(HAS_KEY, null); } // đăng xuất trên máy dùng chung: không để lộ hội thoại
    conv = null; msgs = new Map(); lastAt = null; started = false; chTopic = null;
    if (channel) { sb.removeChannel(channel); channel = null; }
    if (open) { render(); refresh(); }
  });

  // khách từng chat: lấy hội thoại ngay để báo tin mới (chấm đỏ) dù chưa mở khung chat
  if (ls.get(TOKEN_KEY) || ls.get(HAS_KEY)) setTimeout(refresh, 1200);
  setTimeout(() => root.classList.add('is-ready'), 300);
})();
