/* Trang quản trị · tab "Hỗ trợ khách" (bước 21) + mục "Kiến thức AI".
   Nạp SAU js/admin.js và TRƯỚC js/router.js. Không sửa admin.js: file này bọc hàm renderAdmin để thêm tab "support".
   Dữ liệu: bảng conversations / messages (admin đọc theo RLS is_admin()), thao tác qua các hàm admin_chat_* trong supabase/chat-support.sql.
   Realtime: 1 kênh postgres_changes cho cả trang admin (badge số hội thoại cần xử lý + cập nhật khung chat), tự tải lại khi kết nối lại. */
'use strict';
(() => {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'css/admin-chat.css'; document.head.appendChild(css);

  // ---------- mục "Kiến thức AI": dùng lại bảng thêm / sửa / xoá có sẵn của admin.js ----------
  ADM.knowledge = {
    title: 'Kiến thức AI', one: 'mục kiến thức', table: 'chatbot_knowledge', sql: 'chat-support.sql', key: 'id', order: 'id',
    note: 'Thông tin trợ lý AI dùng để trả lời khách (chính sách, giờ mở cửa, cách đặt hàng…). Giá món KHÔNG ghi ở đây: AI tự đọc giá hiện tại trong mục Sản phẩm. Tắt "Đang dùng" thì AI không dùng mục đó.',
    cols: [['Mục', (r) => `<b>${esc(r.title)}</b><br><span class="subtle">${esc(KCAT[r.category] || r.category)}${r.source_id ? ' · mẫu có sẵn' : ''}</span>`],
      ['Nội dung', (r) => `<span class="akn-text">${esc(r.content)}</span>`],
      ['Trạng thái', (r) => `<span class="badge badge--${r.is_active ? 'done' : 'cancel'}">${r.is_active ? 'Đang dùng' : 'Tắt'}</span>`]],
    fields: [['title', 'Tiêu đề', 'text', { req: 1 }],
      ['category', 'Nhóm', 'select', { opts: () => Object.entries(KCAT) }],
      ['content', 'Nội dung (viết đúng sự thật, AI chỉ trả lời theo nội dung này)', 'textarea', { req: 1 }],
      ['is_active', 'Đang dùng', 'check', { def: 1 }]],
  };
  const KCAT = { store: 'Cửa hàng', menu: 'Tuỳ chọn món', policy: 'Chính sách', guide: 'Hướng dẫn', faq: 'Câu hỏi thường gặp' };

  // ---------- trạng thái ----------
  const ST = { ai_active: ['AI đang trả lời', 'ai'], waiting_admin: ['Chờ nhân viên', 'wait'], human_active: ['Nhân viên xử lý', 'human'], resolved: ['Đã hoàn thành', 'done'], closed: ['Đã đóng', 'closed'] };
  const FILTERS = [['all', 'Tất cả'], ['ai_active', 'AI'], ['waiting_admin', 'Chờ NV'], ['human_active', 'NV xử lý'], ['resolved', 'Hoàn thành'], ['closed', 'Đã đóng']];
  const C = { list: [], sel: null, msgs: [], filter: 'all', q: '', staff: [], cust: null, channel: null, mounted: false, mobileChat: false, loading: false };
  const sb = () => (typeof cloud !== 'undefined' ? cloud.sb : null);
  const isAdmin = () => !!(cloud?.uid && me()?.role === 'admin');
  const short = (id) => String(id).replace(/-/g, '').slice(0, 8);
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút';
    if (s < 86400) return Math.floor(s / 3600) + ' giờ';
    return new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  };
  const time = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const nameOf = (c) => c.customer_name || `Khách #${short(c.id)}`;
  const needsYou = (c) => c.status === 'waiting_admin' || (c.unread_admin > 0 && c.status !== 'ai_active' && c.status !== 'closed');

  // ---------- badge ở menu trái ----------
  function badge() {
    const n = C.list.filter(needsYou).length, el = document.getElementById('adm-chat-n');
    if (el) { el.textContent = n || ''; el.hidden = !n; }
  }

  // ---------- tải dữ liệu ----------
  async function loadList() {
    const { data, error } = await sb().from('conversations')
      .select('id, user_id, guest_session_id, customer_name, status, support_mode, ai_enabled, assigned_admin_id, priority, handoff_reason, last_message_at, last_message_preview, last_sender_type, unread_admin, created_at')
      .order('last_message_at', { ascending: false }).limit(300);
    if (error) throw error;
    C.list = data || []; badge();
  }
  async function loadMsgs(id) {
    const { data, error } = await sb().from('messages').select('id, sender_type, sender_label, source, message_content, message_type, created_at, read_at')
      .eq('conversation_id', id).order('created_at', { ascending: true }).limit(800);
    if (error) throw error;
    if (C.sel === id) C.msgs = data || [];
  }
  async function loadCustomer(id) {
    const { data } = await sb().rpc('admin_chat_customer', { p_conv: id });
    if (C.sel === id) { C.cust = data; paintInfo(); }
  }

  // ---------- realtime ----------
  function listen() {
    if (C.channel || !sb() || !isAdmin()) return;
    let wasDown = false;
    C.channel = sb().channel('adm-support')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, ({ eventType, new: n, old: o }) => {
        if (eventType === 'DELETE') C.list = C.list.filter((c) => c.id !== o.id);
        else {
          const i = C.list.findIndex((c) => c.id === n.id);
          const isNewWait = n.status === 'waiting_admin' && (i < 0 || C.list[i].status !== 'waiting_admin');
          if (i < 0) C.list.unshift(n); else C.list[i] = { ...C.list[i], ...n };
          C.list.sort((a, b) => (a.last_message_at < b.last_message_at ? 1 : -1));
          if (isNewWait) alertNew(n);
        }
        badge(); if (C.mounted) { paintList(); if (C.sel === (n?.id || o?.id)) paintHead(); }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => {
        if (!C.mounted || m.conversation_id !== C.sel || C.msgs.some((x) => x.id === m.id)) return;
        C.msgs.push(m); C.msgs.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
        paintMsgs(true);
        if (m.sender_type === 'customer' && !document.hidden) markRead(C.sel);
      })
      .subscribe((s) => {
        if (s === 'SUBSCRIBED' && wasDown) { wasDown = false; resync(); }
        if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') wasDown = true;
        const st = document.querySelector('.asup__live'); if (st) st.dataset.k = s === 'SUBSCRIBED' ? 'on' : 'off';
      });
  }
  async function resync() { // sau khi mất kết nối: tải lại danh sách + hội thoại đang mở để không sót tin
    try { await loadList(); if (C.sel) await loadMsgs(C.sel); if (C.mounted) { paintList(); paintHead(); paintMsgs(true); } } catch {}
  }
  window.addEventListener('online', resync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C.mounted) { resync(); if (C.sel) markRead(C.sel); } });

  function alertNew(c) {
    try { if (typeof toast === 'function') toast(`🙋 ${nameOf(c)} cần nhân viên hỗ trợ`, location.hash === '#admin-support' ? undefined : ['Mở', () => { location.hash = '#admin-support'; }]); } catch {}
  }
  async function markRead(id) {
    const c = C.list.find((x) => x.id === id);
    if (!c || !c.unread_admin) return;
    c.unread_admin = 0; badge(); paintList();
    await sb().rpc('admin_chat_mark_read', { p_conv: id });
  }

  // ---------- vẽ giao diện ----------
  const root = () => document.getElementById('admin-root');
  function mount() {
    C.mounted = true;
    root().innerHTML = `
      <div class="admin__head"><div><h1>Hỗ trợ khách hàng</h1><p class="muted">Chatbox trên web: trợ lý AI trả lời trước, chuyển cho nhân viên khi khách cần. Trả lời ở đây hoặc qua Telegram đều đồng bộ với khách.</p></div>
        <span class="asup__live" data-k="off"><i></i>Realtime</span></div>
      <div class="asup${C.mobileChat ? ' is-chat' : ''}">
        <aside class="asup__side panel">
          <input class="input" type="search" id="asup-q" placeholder="Tìm tên khách, mã, nội dung…" aria-label="Tìm hội thoại" value="${esc(C.q)}">
          <div class="asup__filters" role="tablist" aria-label="Lọc hội thoại"></div>
          <ul class="asup__list" aria-label="Danh sách hội thoại"></ul>
        </aside>
        <section class="asup__main panel" aria-live="polite"></section>
      </div>`;
    paintList(); paintMain();
  }
  function paintList() {
    if (!C.mounted) return;
    const f = document.querySelector('.asup__filters'), ul = document.querySelector('.asup__list');
    if (!f || !ul) return;
    const count = (k) => (k === 'all' ? C.list.length : C.list.filter((c) => c.status === k).length);
    f.innerHTML = FILTERS.map(([k, t]) => `<button type="button" role="tab" data-f="${k}" aria-selected="${C.filter === k}">${t}<b>${count(k)}</b></button>`).join('');
    const q = C.q.trim().toLowerCase();
    const rows = C.list.filter((c) => (C.filter === 'all' || c.status === C.filter)
      && (!q || [nameOf(c), short(c.id), c.last_message_preview || ''].join(' ').toLowerCase().includes(q)));
    ul.innerHTML = rows.length ? rows.map((c) => {
      const [stT, stK] = ST[c.status] || [c.status, ''];
      return `<li><button type="button" class="asup__item${c.id === C.sel ? ' is-sel' : ''}${needsYou(c) ? ' is-hot' : ''}" data-c="${c.id}">
        <span class="asup__ava" data-k="${c.user_id ? 'user' : 'guest'}">${esc(nameOf(c).trim()[0] || 'K').toUpperCase()}</span>
        <span class="asup__meta"><span class="asup__row"><b>${esc(nameOf(c))}</b><time>${ago(c.last_message_at)}</time></span>
          <span class="asup__prev">${c.last_sender_type === 'customer' ? '' : c.last_sender_type === 'ai' ? 'AI: ' : c.last_sender_type === 'admin' ? 'Bạn: ' : ''}${esc(c.last_message_preview || '(chưa có tin)')}</span>
          <span class="asup__tags"><span class="asup__st" data-k="${stK}">${stT}</span>${c.priority === 'high' ? '<span class="asup__pri">Ưu tiên</span>' : ''}<span class="asup__mode">${c.ai_enabled ? 'AI bật' : 'AI tắt'}</span>${c.unread_admin ? `<span class="asup__unread">${c.unread_admin}</span>` : ''}</span></span>
      </button></li>`;
    }).join('') : `<li class="asup__empty">${C.list.length ? 'Không có hội thoại khớp bộ lọc.' : 'Chưa có khách nào nhắn tin.'}</li>`;
  }
  function paintMain() {
    const m = document.querySelector('.asup__main'); if (!m) return;
    if (!C.sel) { m.innerHTML = `<div class="asup__none"><b>Chọn một hội thoại</b><span class="muted">Hội thoại "Chờ NV" được đánh dấu cam ở danh sách bên trái.</span></div>`; return; }
    m.innerHTML = `<header class="asup__head"></header><div class="asup__info"></div><div class="asup__msgs"></div>
      <form class="asup__form" novalidate><textarea class="input" rows="2" maxlength="2000" placeholder="Trả lời khách… (Enter để gửi)" aria-label="Nội dung trả lời"></textarea><button class="btn btn--dark" type="submit">Gửi</button></form>`;
    paintHead(); paintInfo(); paintMsgs(true);
  }
  function paintHead() {
    const h = document.querySelector('.asup__head'), c = C.list.find((x) => x.id === C.sel);
    if (!h || !c) return;
    const [stT, stK] = ST[c.status] || [c.status, ''], mine = c.assigned_admin_id === cloud.uid;
    const staff = C.staff.filter((s) => s.id !== cloud.uid);
    h.innerHTML = `<button class="iconbtn asup__back" type="button" aria-label="Quay lại danh sách">←</button>
      <div class="asup__who"><b>${esc(nameOf(c))}</b><span class="subtle">#${short(c.id)} · ${c.user_id ? 'Đã đăng nhập' : 'Khách vãng lai'}${c.handoff_reason ? ` · ${esc(c.handoff_reason)}` : ''}</span></div>
      <span class="asup__st" data-k="${stK}">${stT}</span>
      <div class="asup__acts">
        ${c.status !== 'closed' && !(c.status === 'human_active' && mine) ? '<button class="btn btn--sm btn--dark" type="button" data-a="claim">Tiếp nhận</button>' : ''}
        ${staff.length && c.status !== 'closed' ? `<select class="input asup__assign" aria-label="Chuyển cho nhân viên khác"><option value="">Chuyển cho…</option>${staff.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>` : ''}
        ${c.status !== 'closed' && !(c.status === 'ai_active') ? '<button class="btn btn--sm" type="button" data-a="ai">Bật lại AI</button>' : ''}
        ${c.status === 'human_active' || c.status === 'waiting_admin' ? '<button class="btn btn--sm" type="button" data-a="resolve">Hoàn tất</button>' : ''}
        ${c.status !== 'closed' ? '<button class="btn btn--sm adm-del" type="button" data-a="close">Đóng</button>' : ''}
      </div>`;
    const form = document.querySelector('.asup__form');
    if (form) { const closed = c.status === 'closed'; form.querySelector('textarea').disabled = closed; form.querySelector('button').disabled = closed; form.querySelector('textarea').placeholder = closed ? 'Hội thoại đã đóng. Khách nhắn tiếp sẽ mở hội thoại mới.' : 'Trả lời khách… (Enter để gửi)'; }
  }
  // thông tin khách gọn 1 dòng; bấm mới mở chi tiết (User ID, đơn gần đây) để khung tin nhắn luôn đủ chỗ
  let infoOpen = false;
  function paintInfo() {
    const box = document.querySelector('.asup__info'); if (!box) return;
    const u = C.cust;
    if (!u) { box.innerHTML = '<span class="subtle">Đang tải thông tin khách…</span>'; return; }
    if (u.kind === 'guest') { box.innerHTML = `<span class="asup__sum"><b>Khách vãng lai</b>${u.name ? ` · ${esc(u.name)}` : ''} · chưa đăng nhập, chỉ có thông tin khách tự nhập</span>`; return; }
    const os = u.orders || [];
    const orders = os.map((o) => `<a href="#admin-orders" class="asup__ord" title="${esc(time(o.created_at))}">${esc(o.id)} · ${esc((STATUS[o.status] || [o.status])[0])} · ${money(o.total)}</a>`).join('');
    box.innerHTML = `<details class="asup__det"${infoOpen ? ' open' : ''}><summary class="asup__sum"><b>${esc(u.name || 'Khách')}</b>${u.email ? ` · ${esc(u.email)}` : ''}${u.phone ? ` · ${esc(u.phone)}` : ''} · <span class="subtle">${os.length ? `${os.length} đơn gần đây` : 'chưa có đơn'}</span></summary>
      <div class="asup__detbody"><span class="subtle">User ID: <code>${esc(u.user_id)}</code></span>${orders ? `<div class="asup__ords">${orders}</div>` : ''}</div></details>`;
    box.querySelector('details').addEventListener('toggle', (e) => { infoOpen = e.target.open; });
  }
  function paintMsgs(scroll) {
    const box = document.querySelector('.asup__msgs'); if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = C.msgs.map((m) => m.sender_type === 'system'
      ? `<div class="asup__sys">${esc(m.message_content)}<time>${time(m.created_at)}</time></div>`
      : `<div class="asup__m asup__m--${m.sender_type}"><span class="asup__by">${m.sender_type === 'customer' ? 'Khách' : m.sender_type === 'ai' ? 'Trợ lý AI' : esc(m.sender_label || 'Nhân viên')}${m.source === 'telegram' ? ' · qua Telegram' : ''}</span>
          <div class="asup__b">${esc(m.message_content).replace(/\n/g, '<br>')}</div><time>${time(m.created_at)}${m.sender_type === 'customer' && m.read_at ? ' · đã đọc' : ''}</time></div>`).join('') || '<p class="subtle">Chưa có tin nhắn.</p>';
    if (scroll || near) box.scrollTop = box.scrollHeight;
  }

  async function select(id) {
    C.sel = id; C.msgs = []; C.cust = null; C.mobileChat = true;
    document.querySelector('.asup')?.classList.add('is-chat');
    paintList(); paintMain();
    try { await Promise.all([loadMsgs(id), loadCustomer(id)]); paintMsgs(true); markRead(id); } catch (e) { toastErr(e); }
    document.querySelector('.asup__form textarea')?.focus();
  }
  const toastErr = (e) => { try { toast('Lỗi: ' + (e?.message || e)); } catch { alert(e?.message || e); } };
  async function act(fn, args) {
    const { error } = await sb().rpc(fn, args);
    if (error) return toastErr(error);
    await resync();
  }

  // ---------- sự kiện (gắn một lần vào #admin-root, chỉ xử lý khi đang ở tab Hỗ trợ khách) ----------
  document.addEventListener('click', (e) => {
    if (!C.mounted) return;
    const f = e.target.closest('.asup__filters [data-f]'); if (f) { C.filter = f.dataset.f; paintList(); return; }
    const it = e.target.closest('.asup__item'); if (it) { select(it.dataset.c); return; }
    if (e.target.closest('.asup__back')) { C.mobileChat = false; document.querySelector('.asup')?.classList.remove('is-chat'); return; }
    const a = e.target.closest('.asup__acts [data-a]'); if (!a || !C.sel) return;
    const id = C.sel;
    if (a.dataset.a === 'claim') act('admin_chat_claim', { p_conv: id });
    if (a.dataset.a === 'ai') act('admin_chat_set_ai', { p_conv: id, p_on: true });
    if (a.dataset.a === 'resolve') act('admin_chat_close', { p_conv: id, p_status: 'resolved', p_enable_ai: true });
    if (a.dataset.a === 'close' && confirm('Đóng hội thoại này? Khách nhắn tiếp sẽ mở một hội thoại mới.')) act('admin_chat_close', { p_conv: id, p_status: 'closed', p_enable_ai: true });
  });
  document.addEventListener('change', (e) => {
    if (!C.mounted || !e.target.matches('.asup__assign') || !e.target.value) return;
    act('admin_chat_assign', { p_conv: C.sel, p_admin: e.target.value });
  });
  document.addEventListener('input', (e) => { if (C.mounted && e.target.id === 'asup-q') { C.q = e.target.value; paintList(); } });
  document.addEventListener('keydown', (e) => {
    if (C.mounted && e.target.matches('.asup__form textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  document.addEventListener('submit', async (e) => {
    if (!C.mounted || !e.target.matches('.asup__form')) return;
    e.preventDefault();
    const ta = e.target.querySelector('textarea'), btn = e.target.querySelector('button'), text = ta.value.trim();
    if (!text || !C.sel) return;
    btn.disabled = true;
    const { error } = await sb().rpc('admin_chat_send', { p_conv: C.sel, p_text: text });
    btn.disabled = false;
    if (error) return toastErr(error);
    ta.value = '';
    await loadMsgs(C.sel); paintMsgs(true);
  });

  // ---------- gắn vào router của trang admin ----------
  async function renderSupport() {
    $$('.anav [data-tab]').forEach((a) => a.toggleAttribute('aria-current', a.dataset.tab === 'support'));
    if (!sb() || !isAdmin()) {
      C.mounted = false;
      root().innerHTML = `<div class="admin__head"><div><h1>Hỗ trợ khách hàng</h1></div></div><section class="panel"><p>Đăng nhập bằng tài khoản quản lý trên Supabase để xem và trả lời tin nhắn của khách.</p></section>`;
      return;
    }
    if (C.mounted && document.querySelector('.asup')) return; // đang mở rồi: giữ nguyên (không mất chữ đang gõ)
    mount();
    listen();
    try {
      C.loading = true;
      const [, staff] = await Promise.all([loadList(), sb().rpc('admin_chat_staff')]);
      C.staff = staff?.data || [];
      paintList();
      if (C.sel) { await loadMsgs(C.sel); paintMain(); loadCustomer(C.sel); }
    } catch (e) {
      root().querySelector('.asup__main').innerHTML = `<p>Không tải được hội thoại: ${esc(e.message)}. Kiểm tra đã chạy file supabase/chat-support.sql trong SQL Editor chưa.</p>`;
    } finally { C.loading = false; }
  }
  const baseRender = renderAdmin;
  renderAdmin = function (tab = admTab) { // eslint-disable-line no-global-assign
    if (tab === 'support') { admTab = 'support'; return renderSupport(); }
    C.mounted = false;
    return baseRender(tab === 'support' ? '' : tab);
  };

  // badge + realtime ngay khi quản lý đăng nhập (kể cả khi đang ở tab khác)
  let tries = 0;
  const boot = setInterval(async () => {
    if (++tries > 60) return clearInterval(boot);
    if (!isAdmin() || !sb()) return;
    clearInterval(boot);
    try { await loadList(); listen(); } catch {}
  }, 1000);
})();
