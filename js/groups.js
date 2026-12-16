/* BansChat - groups.js  (Round 2, part 2)
 * Group settings (channels, roles, members), "asked to join" cards, channels where only leads post.
 * Group settings is one request when opened; each change is one small request. */

function canLead() { return S.me.role === 'admin' || ['admin', 'lead'].includes((S.chat && S.chat.myRole) || ''); }
function chatTitle(c) { return c.kind === 'channel' ? `${c.groupName} ${c.name}` : c.name; }
const ROLE_LABEL = { admin: 'Admin', lead: 'Lead', member: 'Member', asked: 'Asked' };

/* ---------- asked to join ---------- */
function askCards() {
  return (S.asks || []).map((a) => h('div', { class: 'askcard', 'data-ask': a.groupId },
    avatar(a.name, 'g_' + a.groupId, false, a.color),
    h('div', { style: 'flex:1;min-width:0' },
      h('div', { class: 't' }, a.name),
      h('div', { class: 's' }, `${a.by} wants to add you · ${plural(a.count, 'member')}` + (a.known ? ` · ${a.known} you know` : '')),
      h('div', { style: 'display:flex;gap:8px;margin-top:8px' },
        h('button', { class: 'small', 'data-no': a.groupId, onclick: () => answerAsk(a, false) }, 'No thanks'),
        h('button', { class: 'small primary', 'data-join': a.groupId, onclick: () => answerAsk(a, true) }, 'Join')))));
}
async function answerAsk(a, join) {
  const o = await api('answerAsk', { groupId: a.groupId, join });
  if (!o.ok) { toast(o.error); return; }
  S.asks = (S.asks || []).filter((x) => x.groupId !== a.groupId);
  toast(join ? `You joined ${a.name}` : 'Declined. The group isn\'t told.');
  S.ver = ''; await loadChats();
}

/* ---------- channel posting rule in the chat screen ---------- */
function applyComposer(c) {
  const ro = c && c.kind === 'channel' && c.canPost === false;
  document.querySelector('#s-chat .composer').hidden = ro;
  $('readOnly').hidden = !ro;
}

/* ---------- group settings ---------- */
async function openGroupInfo() {
  if (!S.chat || !['group', 'channel'].includes(S.chat.kind)) return;
  const out = await api('groupInfo', { chatId: S.chat.id });
  if (!out.ok) { toast(out.error); return; }
  const group = S.chats.find((x) => x.id === out.groupChat) || S.chat;
  const name = group.kind === 'channel' ? group.groupName : group.name;
  const reopen = () => { S.ver = ''; loadChats().catch(() => {}); openGroupInfo(); };

  const chans = out.channels.map((c) => h('div', { class: 'setrow', 'data-channel': c.chatId },
    h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => { closeSheet(); const cc = S.chats.find((x) => x.id === c.chatId); if (cc) { S.history = ['chats']; openChat(cc); } } },
      h('div', { class: 't' }, '# ' + c.name), h('div', { class: 's' }, c.postBy === 'leads' ? 'Admins and leads post' : 'Everyone posts')),
    out.canManage ? h('button', { class: 'small', 'aria-label': 'Edit ' + c.name, onclick: () => editChannel(c, reopen) }, 'Edit') : null));
  const addCh = out.canManage && out.channels.length < out.maxChannels ? h('button', { class: 'opt', id: 'addChannelBtn', style: 'color:var(--accent);font-weight:600', onclick: () => newChannel(out.groupChat, reopen) }, `+ Add channel (max ${out.maxChannels})`) : null;

  const rows = out.members.map((u) => h('div', { class: 'setrow', 'data-member': u.uid, style: out.canManage && u.uid !== S.me.uid && u.role !== 'asked' ? 'cursor:pointer' : '',
    onclick: () => { if (out.canManage && u.role !== 'asked') editMember(out.groupChat, u, reopen); } },
    avatar(u.name, u.uid, S.online[u.uid]),
    h('div', { class: 'grow' }, h('div', { class: 't' }, u.name + (u.uid === S.me.uid ? ' (you)' : '')),
      h('div', { class: 's' }, '@' + u.handle + (u.role === 'asked' ? ' · waiting to accept' : ''))),
    h('span', { class: 'role ' + u.role }, u.title || ROLE_LABEL[u.role] || 'Member')));

  const addBtn = out.canAdd ? h('button', { class: 'btn ghost', id: 'addToGroup', style: 'height:44px', onclick: async () => {
    await loadUsers(true);
    const inGroup = new Set(out.members.map((m) => m.uid));
    const pick = S.users.filter((u) => u.active !== false && !inGroup.has(u.uid));
    openSheet('Add people', h('div', { class: 's', style: 'margin-bottom:6px' }, 'They get asked first and must tap Join.'),
      ...(pick.length ? pick.map((u) => h('button', { class: 'opt', onclick: async () => {
        const o = await api('addMembers', { groupId: out.groupChat, uids: [u.uid] });
        toast(o.ok ? (o.asked ? `Asked ${u.name.split(' ')[0]} to join` : `${u.name} added`) : o.error); closeSheet(); reopen();
      } }, `${u.name}  @${u.handle}`)) : [h('div', { class: 's' }, 'Everyone you know is already here. Invite someone new from + on the main screen.')]));
  } }, '+ Add people') : null;

  openSheet(name,
    h('div', { class: 'sect' }, 'CHANNELS'),
    h('div', { class: 'setrow', 'data-channel': out.groupChat }, h('div', { class: 'grow', style: 'cursor:pointer', onclick: () => { closeSheet(); if (group.id !== S.chat.id) { S.history = ['chats']; openChat(group); } } },
      h('div', { class: 't' }, '# General'), h('div', { class: 's' }, 'The main group chat'))),
    ...chans, addCh,
    h('div', { class: 'sect' }, `MEMBERS · ${out.members.filter((m) => m.role !== 'asked').length}`), addBtn, ...rows,
    out.canManage ? h('div', { class: 's', style: 'padding:8px 2px' }, 'Tap a person to change their role or remove them. New people must tap Join before they\'re added.') : null,
    h('button', { class: 'btn danger', id: 'leaveGroup', style: 'margin-top:10px;height:48px', onclick: async () => {
      if (!confirmAction(`Leave ${name}? You won't see its messages anymore.`)) return;
      const o = await api('leaveGroup', { chatId: out.groupChat }); closeSheet();
      if (o.ok) { toast('You left the group'); S.ver = ''; S.history = []; S.chat = null; show('chats', false); loadChats().catch(() => {}); } else toast(o.error);
    } }, 'Leave group'));
}

function editMember(groupChat, u, done) {
  let role = u.role;
  const title = h('input', { class: 'field', id: 'roleTitle', value: u.title || '', placeholder: 'e.g. Sevadar, Shift lead', maxlength: 30 });
  const opts = ['admin', 'lead', 'member'].map((r) => h('button', { class: 'opt', role: 'radio', 'data-role': r, 'aria-checked': r === role ? 'true' : 'false', onclick: (e) => {
    role = r; e.currentTarget.parentNode.querySelectorAll('[data-role]').forEach((b) => { b.setAttribute('aria-checked', b.dataset.role === r ? 'true' : 'false'); b.firstChild.classList.toggle('on', b.dataset.role === r); });
  } }, h('span', { class: 'radio' + (r === role ? ' on' : '') }), { admin: 'Admin: runs the group, adds channels, changes roles', lead: 'Lead: posts in leads-only channels, adds people, sends reminders', member: 'Member' }[r]));
  openSheet(u.name, ...opts,
    h('label', { class: 'lbl', for: 'roleTitle', style: 'margin-top:8px' }, 'Title shown in the group (optional)'), title,
    h('button', { class: 'btn', id: 'saveRole', style: 'margin-top:12px', onclick: async () => {
      const o = await api('setRole', { chatId: groupChat, uid: u.uid, role, title: title.value }); closeSheet(); toast(o.ok ? 'Saved' : o.error); done();
    } }, 'Save'),
    u.uid !== S.me.uid ? h('button', { class: 'btn danger', id: 'removeMember', style: 'margin-top:8px', onclick: async () => {
      if (!confirmAction(`Remove ${u.name} from the group?`)) return;
      const o = await api('removeMember', { groupId: groupChat, uid: u.uid }); closeSheet(); toast(o.ok ? 'Removed' : o.error); done();
    } }, 'Remove from group') : null);
}

function newChannel(groupChat, done) {
  let leads = false;
  const nm = h('input', { class: 'field', id: 'chName', placeholder: 'Announcements', maxlength: 30 });
  openSheet('New channel', h('label', { class: 'lbl', for: 'chName' }, 'Channel name'), nm,
    h('div', { class: 'setrow', style: 'padding:10px 0' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Only admins and leads post'), h('div', { class: 's' }, 'Others can still react and reply in threads')),
      toggleBtn(false, 'Only admins and leads post', (v) => { leads = v; })),
    h('button', { class: 'btn', id: 'makeChannel', onclick: async () => {
      const o = await api('addChannel', { chatId: groupChat, name: nm.value, postBy: leads ? 'leads' : 'all' });
      if (!o.ok) { toast(o.error); return; } closeSheet(); toast('Channel added'); done();
    } }, 'Add channel'));
}
function editChannel(c, done) {
  openSheet('# ' + c.name,
    h('div', { class: 'setrow', style: 'padding:10px 0' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Only admins and leads post')),
      toggleBtn(c.postBy === 'leads', 'Only admins and leads post', async (v) => { const o = await api('editChannel', { chatId: c.chatId, postBy: v ? 'leads' : 'all' }); toast(o.ok ? 'Saved' : o.error); S.ver = ''; })),
    h('button', { class: 'btn danger', id: 'removeChannel', onclick: async () => {
      if (!confirmAction(`Remove # ${c.name}? Its messages stay in the Sheet but the channel disappears.`)) return;
      const o = await api('editChannel', { chatId: c.chatId, remove: true }); closeSheet(); toast(o.ok ? 'Channel removed' : o.error); done();
    } }, 'Remove channel'));
}
