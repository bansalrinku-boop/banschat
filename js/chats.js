/* BansChat - chats.js
 * The list of chats on the main screen. */

document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => {
  document.querySelectorAll('.chip').forEach((x) => x.classList.remove('on'));
  c.classList.add('on'); S.filter = c.dataset.f; renderChats();
}));

/** Chat list: the server answers "nothing changed" in one tiny reply most of the time. */
async function loadChats() {
  const out = await api('chats', { since: S.ver });
  if (!out.ok) return;
  S.online = out.online || {};
  if (!out.same) { S.chats = out.chats; S.ver = out.ver; checkNewMessages(S.chats); store.set('chats', { chats: S.chats }); }
  if (out.uver && out.uver !== S.uver) { S.uver = out.uver; if (S.users.length) loadUsers().catch(() => {}); }
  if (S.screen === 'chats') renderChats();
}

function lastText(c) {
  const l = c.last;
  if (!l) return 'No messages yet';
  let t = l.type === 'image' ? 'Photo' : l.type === 'file' ? 'File: ' + l.fileName : l.text;
  if (c.kind === 'group' && l.sender !== S.me.uid) t = l.senderName.split(' ')[0] + ': ' + t;
  return t;
}

function renderChats() {
  const box = $('chatList'); box.textContent = '';
  let list = S.chats;
  if (S.filter === 'unread') list = list.filter((c) => c.unread);
  if (S.filter === 'group') list = list.filter((c) => c.kind === 'group');
  const unreadChats = S.chats.filter((c) => c.unread).length;
  document.querySelector('[data-f=unread]').textContent = unreadChats ? `Unread ${unreadChats}` : 'Unread';
  updateTitle();
  if (!list.length) {
    box.append(h('div', { class: 'empty' }, S.chats.length ? 'Nothing here.' :
      (S.me && S.me.role === 'admin' ? 'No chats yet. Tap the shield to create your first group, or + to invite someone.' : 'No chats yet. Tap + to message or invite someone.')));
    return;
  }
  list.forEach((c) => {
    const online = c.kind === 'direct' && S.online[c.other];
    const mine = c.last && c.last.sender === S.me.uid;
    const muted = isMuted(c.id);
    const tick = mine ? TICK(c.readBy >= c.last.id ? 'var(--blue)' : 'var(--grey)') : null;
    const mutedIcon = muted ? svg('<span class="mutedicon" aria-label="muted"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0110.3-4.2M18 11v5l2 2H4"/><path d="M3 3l18 18"/></svg></span>') : null;
    box.append(h('button', { class: 'row', 'data-chat': c.id, onclick: () => openChat(c) },
      avatar(c.name, c.id, online, c.kind === 'group' ? c.color : null),
      h('div', { class: 'rbody' },
        h('div', { class: 'rtop' }, h('span', { class: 'rname' }, c.name), h('span', { class: 'rtime' + (c.unread && !muted ? ' new' : '') }, listTime(c.last ? c.last.ts : 0))),
        h('div', { class: 'rbot' }, h('span', { class: 'rlast' }, tick, h('span', null, lastText(c))),
          h('span', { style: 'display:flex;align-items:center;gap:6px;flex-shrink:0' }, mutedIcon,
            c.unread ? h('span', { class: 'badge' + (muted ? ' muted' : '') }, c.unreadMore ? c.unread + '+' : c.unread) : null)))));
  });
}
