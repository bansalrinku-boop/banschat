/* BansChat - people.js
 * New chat (people you know, or find anyone by @tag) and inviting someone with a code. */

$('newChatBtn').addEventListener('click', async () => {
  show('new'); $('userSearch').value = '';
  renderUsers();
  await loadUsers().catch(() => {}); // only asks the server if the people list changed
  renderUsers();
});
$('userSearch').addEventListener('input', renderUsers);

function startDirect(u) {
  const id = 'd_' + [S.me.uid, u.uid].sort().join('_');
  const existing = S.chats.find((c) => c.id === id);
  S.history = ['chats'];
  openChat(existing || { id, kind: 'direct', name: u.name, handle: u.handle, other: u.uid, members: [S.me.uid, u.uid], readBy: 0 });
}

function renderUsers() {
  const box = $('userList'); box.textContent = '';
  box.append(h('button', { class: 'row', id: 'inviteRow', onclick: openInvite },
    h('div', { class: 'av', style: 'background:var(--accent);color:#fff' }, svg('<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6 6.5-6 1.4 0 2.7.4 3.8 1M18 14v6M15 17h6"/></svg>')),
    h('div', { class: 'rbody' }, h('span', { class: 'rname' }, 'Invite someone'), h('span', { class: 'rlast' }, h('span', null, 'Add a new person to BansChat')))));
  const raw = $('userSearch').value.trim().toLowerCase();
  const q = raw.replace(/^@/, '');
  const list = S.users.filter((u) => u.active !== false && u.uid !== S.me.uid && u.hasPin !== false &&
    (!q || u.name.toLowerCase().includes(q) || (u.handle || '').includes(q)));
  list.forEach((u) => box.append(h('button', { class: 'row', 'data-user': u.uid, onclick: () => startDirect(u) },
    avatar(u.name, u.uid, S.online[u.uid]),
    h('div', { class: 'rbody' }, h('span', { class: 'rname' }, u.name), h('span', { class: 'rlast' }, h('span', null, personLine(u)))))));
  if (/^@?[a-z0-9_]{3,20}$/.test(raw) && !list.some((u) => u.handle === q)) {
    box.append(h('button', { class: 'row', id: 'findTag', onclick: async () => {
      const out = await api('findHandle', { handle: q });
      if (!out.ok) { toast(out.error); return; }
      S.usersById[out.user.uid] = out.user;
      startDirect(out.user);
    } }, h('div', { class: 'av', style: 'background:#F1F2F6;color:var(--ink2)' }, '@'),
      h('div', { class: 'rbody' }, h('span', { class: 'rname' }, `Find @${q}`), h('span', { class: 'rlast' }, h('span', null, 'Start a chat with someone by their name tag')))));
  }
  if (!list.length && !q) box.append(h('div', { class: 'empty' }, 'No one here yet. Tap Invite someone to add a person.'));
}

/* ---------- invite ---------- */
function openInvite() {
  $('inviteForm').hidden = false; $('invDone').hidden = true; $('invErr').textContent = '';
  $('invName').value = ''; $('invPhone').value = '';
  const sel = $('invGroup'); sel.textContent = '';
  sel.append(h('option', { value: '' }, 'No group'));
  S.chats.filter((c) => c.kind === 'group').forEach((c) => sel.append(h('option', { value: c.id }, c.name)));
  show('invite');
  setTimeout(() => $('invName').focus(), 50);
}
$('inviteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('invBtn'); btn.disabled = true; $('invErr').textContent = '';
  try {
    const phone = $('invPhone').value.replace(/\D/g, '').replace(/^1(\d{10})$/, '$1');
    const out = await api('invite', { name: $('invName').value, phone, groupId: $('invGroup').value });
    if (!out.ok) { $('invErr').textContent = out.error; return; }
    const grp = $('invGroup').value ? $('invGroup').selectedOptions[0].textContent : '';
    const done = $('invDone'); done.textContent = '';
    if (out.already) {
      done.append(h('div', { style: 'background:#F0FDF4;border:1px solid #BBF7D0;border-radius:14px;padding:14px;font-size:15px;font-weight:600;color:#166534', id: 'invDoneTitle' },
        `${out.user.name.split(' ')[0]} already uses BansChat` + (grp ? ` and is now in ${grp}` : '')));
    } else {
      done.append(codeShareBox(out.user, out.code, phone, grp));
    }
    done.append(h('button', { class: 'btn ghost', type: 'button', id: 'invAgain', style: 'height:44px;background:transparent;color:var(--accent);margin-top:8px', onclick: openInvite }, 'Invite another person'));
    $('inviteForm').hidden = true; done.hidden = false;
    S.ver = ''; loadUsers(true).catch(() => {});
  } catch (err) { $('invErr').textContent = err.message; }
  finally { btn.disabled = false; }
});
