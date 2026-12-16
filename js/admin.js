/* BansChat - admin.js
 * Admin screen: add people (with invite code), create groups, manage people. Admins see phone numbers. */

let pickColor = COLORS[0];
$('adminBtn').addEventListener('click', async () => { show('admin'); renderAdmin(); renderAdminExtras().catch(() => {}); await loadUsers(true); renderAdmin(); });

function showCodeSheet(user, code) {
  openSheet(`Invite code for ${user.name.split(' ')[0]}`, codeShareBox(user, code, user.phone, ''),
    h('button', { class: 'btn ghost', type: 'button', style: 'margin-top:8px', onclick: closeSheet }, 'Done'));
}

function renderAdmin() {
  const sel = $('auGroup'); const keepSel = sel.value; sel.textContent = '';
  sel.append(h('option', { value: '' }, 'No group'));
  S.groups.forEach((g) => sel.append(h('option', { value: g.id }, g.name)));
  sel.value = keepSel;

  const cbox = $('gColors'); cbox.textContent = '';
  COLORS.forEach((c) => cbox.append(h('button', { type: 'button', class: 'sw' + (c === pickColor ? ' on' : ''), style: `background:${c}`, 'aria-label': 'Color ' + c,
    onclick: () => { pickColor = c; renderAdmin(); } })));

  const mbox = $('gMembers'); const keep = new Set([...mbox.querySelectorAll('input:checked')].map((i) => i.value)); mbox.textContent = '';
  S.users.filter((u) => u.uid !== S.me.uid && u.active !== false).forEach((u) => mbox.append(h('label', { class: 'line', style: 'min-height:52px' },
    h('input', { type: 'checkbox', class: 'check', value: u.uid, checked: keep.has(u.uid) }),
    h('div', { class: 'grow' }, h('div', { class: 't' }, u.name), h('div', { class: 's' }, personLine(u))))));
  if (!mbox.children.length) mbox.append(h('div', { class: 'line s' }, 'Add people first.'));

  const gbox = $('groupsAdmin'); gbox.textContent = '';
  if (!S.groups.length) gbox.append(h('div', { class: 'line s' }, 'No groups yet.'));
  S.groups.forEach((g) => gbox.append(h('div', { class: 'line' }, avatar(g.name, g.id, false, g.color),
    h('div', { class: 'grow' }, h('div', { class: 't' }, g.name), h('div', { class: 's' }, g.members.length + ' members')))));

  const pbox = $('peopleAdmin'); pbox.textContent = '';
  S.users.forEach((u) => {
    const notes = [personLine(u)];
    if (!u.active) notes.push('turned off');
    else if (!u.hasPin) notes.push('not signed in yet');
    if (u.invitedBy && u.invitedBy !== S.me.uid && person(u.invitedBy)) notes.push('invited by ' + person(u.invitedBy).name.split(' ')[0]);
    const btns = h('div', { style: 'display:flex;flex-direction:column;gap:6px;align-items:flex-end' });
    if (u.uid !== S.me.uid && u.active && !u.hasPin) btns.append(h('button', { class: 'small', 'data-code': u.uid, onclick: async () => {
      const out = await api('newCode', { uid: u.uid }); if (!out.ok) { toast(out.error); return; } showCodeSheet(out.user, out.code);
    } }, 'Send code'));
    if (u.uid !== S.me.uid && u.active && u.hasPin) btns.append(h('button', { class: 'small', 'data-reset': u.uid, onclick: async () => {
      if (!confirmAction(`Reset PIN for ${u.name}? They get a new invite code and pick a new PIN.`)) return;
      const out = await api('resetPin', { uid: u.uid }); if (!out.ok) { toast(out.error); return; }
      showCodeSheet(out.user, out.code); await loadUsers(true); renderAdmin();
    } }, 'Reset PIN'));
    if (u.uid !== S.me.uid) btns.append(h('button', { class: 'small', style: u.active ? 'color:#991B1B' : 'color:#166534', 'data-toggle': u.uid, onclick: async () => {
      if (u.active && !confirmAction(`Turn off ${u.name}? They are signed out and cannot use BansChat until you turn them back on.`)) return;
      const out = await api('setActive', { uid: u.uid, active: !u.active }); toast(out.ok ? (u.active ? 'Turned off' : 'Turned on') : out.error);
      await loadUsers(true); renderAdmin();
    } }, u.active ? 'Turn off' : 'Turn on'));
    pbox.append(h('div', { class: 'line', 'data-person': u.uid, style: u.active ? '' : 'opacity:.6' }, avatar(u.name, u.uid, u.active && S.online[u.uid]),
      h('div', { class: 'grow' }, h('div', { class: 't' }, u.name + (u.role === 'admin' ? ' · Admin' : '')), h('div', { class: 's' }, notes.filter(Boolean).join(' · '))), btns));
  });
}

$('addUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = await api('addUser', { name: $('auName').value, phone: $('auPhone').value, role: $('auAdmin').checked ? 'admin' : 'member', groupId: $('auGroup').value });
  if (!out.ok) { toast(out.error); return; }
  $('auName').value = ''; $('auPhone').value = ''; $('auAdmin').checked = false;
  S.ver = ''; await loadUsers(true); renderAdmin();
  if (out.code) showCodeSheet(out.user, out.code); else toast(`${out.user.name} updated`);
});
$('groupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const uids = [...$('gMembers').querySelectorAll('input:checked')].map((i) => i.value);
  const out = await api('createGroup', { name: $('gName').value, color: pickColor, uids });
  if (!out.ok) { toast(out.error); return; }
  toast('Group created'); $('gName').value = ''; $('gMembers').querySelectorAll('input').forEach((i) => (i.checked = false));
  S.ver = ''; await loadUsers(true); renderAdmin();
});
