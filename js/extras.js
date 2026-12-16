/* BansChat - extras.js  (Round 2, part 1)
 * Reactions, emoji picker, long-press menu, side-threads, polls/RSVP, must-read, group info,
 * Smart mute check, pick from contacts. Everything here reads data the chat check already
 * brought back (one reply per check), and each tap is one small request. */

const QUICK = ['🙏', '👍', '✅', '❤️', '😂'];
const EMOJIS = '😀 😂 🙂 😊 😍 🥰 😎 🤔 😮 😢 😭 😡 🙏 👍 👎 👏 🙌 💪 👌 ✌️ ✅ ❌ ❤️ 💯 🔥 🎉 🎂 🌸 🌺 🪔 🕉️ 📿 🍹 🥭 🍓 🍌 🥤 ☕ 🚗 📦 📅 ⏰ 📌 ⭐ ⚠️ 👋 🤝'.split(' ');
const X = { rx: {}, tc: {}, polls: {}, pins: [], cv: '' };

/* ---------- applying what the chat check returned ---------- */
function applyExtras(out) {
  if (out.rx) X.rx = out.rx;
  if (out.tc) X.tc = out.tc;
  if (out.polls) { X.polls = {}; out.polls.forEach((p) => { X.polls[p.id] = p; }); }
  if (out.pins) X.pins = out.pins;
  if (out.cv) X.cv = out.cv;
  if (out.parent !== undefined) X.parent = out.parent;
}
function resetExtras() { X.rx = {}; X.tc = {}; X.polls = {}; X.pins = []; X.cv = ''; X.parent = null; }

/** Reactions row, thread link and poll card under a message bubble. */
function messageExtras(m) {
  const wrap = h('div', { style: 'display:flex;flex-direction:column;gap:4px' });
  if (m.type === 'poll' && X.polls[m.id]) wrap.append(pollCard(X.polls[m.id]));
  const r = X.rx[m.id];
  if (r && Object.keys(r).length) {
    const row = h('div', { class: 'rxrow' });
    Object.keys(r).forEach((e) => {
      const mine = r[e].includes(S.me.uid);
      row.append(h('button', { class: 'rx' + (mine ? ' on' : ''), 'data-rx': e, 'aria-label': `${e} ${r[e].length}`, onclick: () => react(m.id, e) }, e, h('b', null, r[e].length)));
    });
    wrap.append(row);
  }
  const t = X.tc[m.id];
  if (t && S.chat.kind !== 'thread') {
    const seenKey = 'thr_' + S.chat.id + '_' + m.id;
    const fresh = Number(store.get(seenKey, 0)) < t.last;
    wrap.append(h('button', { class: 'thrlink' + (fresh ? ' new' : ''), 'data-thread': m.id, onclick: () => openThread(m) },
      `${t.n} ${t.n === 1 ? 'reply' : 'replies'} · last ${fmtTime(t.last)}`));
  }
  return wrap.children.length ? wrap : null;
}

async function react(msgId, emoji) {
  closeSheet();
  const out = await api('react', { chatId: S.chat.id, msgId, emoji });
  if (!out.ok) { toast(out.error); return; }
  X.rx[msgId] = out.reactions; renderMessages(false);
}

/* ---------- long-press menu ---------- */
function attachLongPress(el, m) {
  let t;
  const open = (e) => { e && e.preventDefault(); openMsgMenu(m); };
  el.addEventListener('contextmenu', open);
  el.addEventListener('touchstart', () => { t = setTimeout(() => open(), 500); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => el.addEventListener(ev, () => clearTimeout(t), { passive: true }));
}
function openMsgMenu(m) {
  if (m.pending) return;
  const quick = h('div', { class: 'quickrx' }, ...QUICK.map((e) => h('button', { 'aria-label': 'React ' + e, onclick: () => react(m.id, e) }, e)),
    h('button', { 'aria-label': 'More emoji', onclick: () => openEmojiPicker((e) => react(m.id, e)) }, '+'));
  if (m.type === 'deleted') return;
  const items = [quick];
  const mineMsg = m.sender === S.me.uid;
  const canPost = S.chat.canPost !== false;
  if (canPost) items.push(h('button', { class: 'opt', id: 'optReply', onclick: () => { closeSheet(); startReply(m); } }, '↩ Reply'));
  if (mineMsg && m.type === 'text' && Date.now() - m.ts < 15 * 60000) items.push(h('button', { class: 'opt', id: 'optEdit', onclick: () => { closeSheet(); startEdit(m); } }, '✏️ Edit'));
  items.push(h('button', { class: 'opt', id: 'optForward', onclick: () => openForward(m) }, '➡️ Forward'));
  items.push(h('button', { class: 'opt', id: 'optStar', onclick: () => toggleStar(m) }, isStarred(m) ? '☆ Unstar' : '⭐ Star'));
  if (S.chat.kind !== 'thread') items.push(h('button', { class: 'opt', onclick: () => { closeSheet(); openThread(m); } }, '↪ Reply in thread'));
  const pinned = X.pins.some((p) => p.id === m.id);
  if (S.chat.kind !== 'thread' && (canLead() || m.sender === S.me.uid)) {
    items.push(h('button', { class: 'opt', 'data-pin': m.id, onclick: async () => {
      closeSheet(); const out = await api('pin', { chatId: S.chat.id, msgId: m.id, on: !pinned });
      toast(out.ok ? (pinned ? 'No longer must-read' : 'Marked must-read') : out.error); S.forceFull = true; schedule(0);
    } }, pinned ? '📌 Remove must-read' : '📌 Make must-read'));
  }
  if (m.text) items.push(h('button', { class: 'opt', onclick: () => { closeSheet(); navigator.clipboard && navigator.clipboard.writeText(m.text); toast('Copied'); } }, '⧉ Copy text'));
  if ((mineMsg && Date.now() - m.ts < 48 * 3600e3) || S.me.role === 'admin' || (S.chat.myRole === 'admin'))
    items.push(h('button', { class: 'opt', id: 'optDelete', style: 'color:#B91C1C', onclick: () => deleteMsg(m) }, '🗑 Delete for everyone'));
  openSheet('Message', ...items);
}

/* ---------- emoji picker ---------- */
function openEmojiPicker(onPick) {
  const grid = h('div', { class: 'emojigrid' }, ...EMOJIS.map((e) => h('button', { 'aria-label': e, onclick: () => { closeSheet(); onPick(e); } }, e)));
  openSheet('Emoji', grid);
}
$('emojiBtn').addEventListener('click', () => openEmojiPicker((e) => {
  const i = input.selectionStart ?? input.value.length;
  input.value = input.value.slice(0, i) + e + input.value.slice(i); input.focus(); input.selectionStart = input.selectionEnd = i + e.length; toggleMic();
}));

/* ---------- attach menu (photo, camera, poll) ---------- */
$('attachBtn').addEventListener('click', () => {
  const items = [h('button', { class: 'opt', onclick: () => { closeSheet(); $('fileInput').click(); } }, '🖼️ Photo or file'),
    h('button', { class: 'opt', onclick: () => { closeSheet(); $('cameraInput').click(); } }, '📷 Take photo')];
  if (S.chat && (S.chat.kind === 'group' || (S.chat.kind === 'channel' && S.chat.canPost !== false))) items.push(h('button', { class: 'opt', id: 'newPollBtn', onclick: openPollCreator }, '📊 Poll or RSVP'));
  openSheet('Send', ...items);
});

/* ---------- side-threads ---------- */
function openThread(m) {
  const parent = S.chat;
  store.set('thr_' + parent.id + '_' + m.id, Date.now());
  S.threadParent = parent;
  S.history.push('chat'); history.pushState({}, '');
  resetExtras();
  S.chat = { id: parent.id + '>' + m.id, kind: 'thread', name: 'Thread', parentChat: parent.id, members: parent.members, color: parent.color, parentMsg: m, myRole: parent.myRole };
  applyComposer(S.chat);
  S.msgs = []; S.lastId = 0; S.pending = [];
  $('chatName').textContent = 'Thread';
  $('chatSub').textContent = 'in ' + chatTitle(parent);
  $('bellBtn').hidden = true;
  $('msgs').textContent = ''; $('msgs').append(h('div', { class: 'empty' }, 'Loading…'));
  schedule(0);
}
function threadHeader() {
  const p = S.chat.parentMsg;
  return h('div', { class: 'threadhead' }, h('div', { class: 'who', style: `color:${senderColor(p.sender)}` }, p.senderName + ' · ' + fmtTime(p.ts)),
    h('div', { class: 'txt' }, p.type === 'poll' ? '📊 ' + p.text : p.text || (p.type === 'image' ? 'Photo' : p.fileName)),
    h('div', { style: 'font-size:12px;color:var(--muted);margin-top:6px' }, 'Replies here stay in this thread. The main chat stays clean.'));
}
function leaveThreadIfOpen() {
  if (S.chat && S.chat.kind === 'thread' && S.threadParent) {
    const p = S.threadParent; S.threadParent = null; $('bellBtn').hidden = false; openChat(p); return true;
  }
  return false;
}

/* ---------- polls ---------- */
function pollCard(p) {
  const card = h('div', { class: 'poll', 'data-poll': p.id });
  card.append(h('div', { class: 'pq' }, p.question),
    h('div', { class: 'pmeta' }, `${p.voters} voted` + (p.closed ? ' · closed' : p.closes ? ' · closes ' + listTime(p.closes) : '') + (p.multi ? ' · pick any' : '')));
  const total = Math.max(1, p.voters);
  p.options.forEach((o, i) => {
    const mine = p.mine.includes(i);
    const pct = Math.round(o.votes / total * 100);
    card.append(h('button', { class: 'popt' + (mine ? ' on' : ''), 'data-opt': i, disabled: p.closed, onclick: () => votePoll(p, i) },
      h('span', { class: 'pbar', style: `width:${pct}%` }),
      h('span', { class: 'plabel' }, (mine ? '✓ ' : '') + o.label),
      h('span', { class: 'pcount' }, p.headcount && o.people !== o.votes ? `${o.votes} (${o.people} people)` : String(o.votes))));
  });
  card.append(h('button', { class: 'plink', onclick: () => openSheet('Who answered', ...p.options.map((o) =>
    h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, `${o.label} · ${o.votes}` + (p.headcount ? ` (${o.people} people)` : '')),
      h('div', { class: 's' }, o.names.join(', ') || 'No one yet'))))) }, 'See who answered'));
  return card;
}
async function votePoll(p, i) {
  let choices = p.multi ? (p.mine.includes(i) ? p.mine.filter((x) => x !== i) : p.mine.concat(i)) : (p.mine.includes(i) ? [] : [i]);
  let count = p.myCount || 1;
  if (p.headcount && choices.length && i === choices[choices.length - 1] && i === 0) {
    const n = window.__autoCount || Number(window.prompt('How many people are coming, including you?', String(count)));
    if (!n) return; count = n;
  }
  const out = await api('vote', { chatId: S.chat.id, msgId: p.id, choices, count });
  if (!out.ok) { toast(out.error); return; }
  X.polls[p.id] = out.poll; renderMessages(false);
}
function openPollCreator() {
  closeSheet();
  const q = h('input', { class: 'field', id: 'pollQ', placeholder: 'Coming to Sunday chowki?', maxlength: 200 });
  const opts = h('div', { style: 'display:flex;flex-direction:column;gap:8px' });
  const addOpt = (v) => { if (opts.children.length < 10) opts.append(h('input', { class: 'field pollOpt', value: v || '', placeholder: 'Answer ' + (opts.children.length + 1), maxlength: 80 })); };
  ['Yes, I will come', 'Maybe', 'No'].forEach(addOpt);
  let head = false, multi = false;
  const closes = h('input', { type: 'datetime-local', class: 'field', id: 'pollCloses' });
  openSheet('New poll',
    h('label', { class: 'lbl', for: 'pollQ' }, 'Question'), q,
    h('span', { class: 'lbl', style: 'margin-top:8px' }, 'Answers'), opts,
    h('button', { class: 'opt', style: 'color:var(--accent);font-weight:600;height:40px', onclick: () => addOpt('') }, '+ Add answer'),
    h('div', { class: 'setrow', style: 'padding:10px 0' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Ask for headcount'), h('div', { class: 's' }, '"How many people?" for RSVPs')), toggleBtn(false, 'Ask for headcount', (v) => { head = v; })),
    h('div', { class: 'setrow', style: 'padding:10px 0' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Allow more than one answer')), toggleBtn(false, 'Allow more than one answer', (v) => { multi = v; })),
    h('label', { class: 'lbl', for: 'pollCloses' }, 'Closes (optional)'), closes,
    h('button', { class: 'btn', id: 'postPoll', style: 'margin-top:12px;height:54px', onclick: async () => {
      const options = [...opts.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
      const out = await api('send', { chatId: S.chat.id, poll: { question: q.value, options, headcount: head, multi, closes: closes.value ? new Date(closes.value).getTime() : 0 } });
      if (!out.ok) { toast(out.error); return; }
      closeSheet(); S.forceFull = true; schedule(0);
    } }, 'Post poll'));
}

/* ---------- must-read ---------- */
function unreadPins(chat) { return (chat.pins || []).filter((p) => p.id > (chat.myRead || 0)); }
function mustReadStrip() {
  const host = $('pinStrip'); host.textContent = ''; host.hidden = true;
  if (!S.chat || S.chat.kind === 'thread' || !X.pins.length) return;
  const p = X.pins[X.pins.length - 1];
  host.hidden = false;
  host.append(h('span', { style: 'font-size:18px' }, '📌'),
    h('div', { style: 'flex:1;min-width:0' }, h('div', { style: 'font-size:12px;font-weight:700;color:#7C2D12' }, 'MUST READ'),
      h('div', { style: 'font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, p.text)),
    (canLead() || p.sender === S.me.uid) ? h('button', { class: 'small', id: 'pinStatus', onclick: () => openReaders(p) }, 'Who read?') : null);
  host.onclick = (e) => { if (e.target.id !== 'pinStatus') { const el = document.querySelector(`.b[data-id="${p.id}"]`); el && el.scrollIntoView({ block: 'center' }); } };
}
async function openReaders(p) {
  const out = await api('readers', { chatId: S.chat.id, msgId: p.id });
  if (!out.ok) { toast(out.error); return; }
  openSheet('Must-read status',
    h('div', { style: 'display:flex;gap:10px' },
      h('div', { class: 'card', style: 'flex:1;padding:12px' }, h('div', { style: 'font-size:24px;font-weight:700;color:#166534' }, out.read.length), h('div', { class: 's' }, 'have read it')),
      h('div', { class: 'card', style: 'flex:1;padding:12px' }, h('div', { style: 'font-size:24px;font-weight:700;color:#B91C1C', id: 'notReadCount' }, out.notRead.length), h('div', { class: 's' }, 'have not'))),
    h('div', { class: 'sect', style: 'margin:10px 0 4px' }, 'NOT READ YET'),
    ...(out.notRead.length ? out.notRead.map((u) => h('div', { class: 'setrow' }, avatar(u.name, u.uid), h('div', { class: 'grow' }, h('div', { class: 't' }, u.name), h('div', { class: 's' }, '@' + u.handle))))
      : [h('div', { class: 's', style: 'padding:8px 0' }, 'Everyone has read it.')]),
    canLead() && out.notRead.length ? h('button', { class: 'btn', id: 'remindBtn', style: 'margin-top:12px', onclick: async () => {
      const o = await api('remind', { chatId: S.chat.id, msgId: p.id }); closeSheet(); toast(o.ok ? `Reminder sent to ${out.notRead.length}` : o.error);
    } }, `Remind these ${out.notRead.length} people`) : null);
}

/* ---------- Smart mute: alert only for what matters ---------- */
const DATE_RX = /\b\d{1,2}(:\d{2})?\s?(am|pm)\b|\b(mon|tue|wed|thu|fri|sat|sun)(day|s)?\b|\b(today|tomorrow|tonight)\b|\b\d{1,2}\/\d{1,2}\b/i;
function smartMatters(msg) {
  if (!msg) return false;
  if (mentionsMe(msg.text)) return true;
  if (msg.type === 'poll') return true;
  if (msg.meta && msg.meta.mustRead) return true;
  return DATE_RX.test(msg.text || '');
}

/* group settings: see groups.js */
$('chatTitleBtn').addEventListener('click', () => openGroupInfo());

/* ---------- pick from contacts (Chrome on Android) ---------- */
(function contactsButton() {
  const supported = ('contacts' in navigator && 'ContactsManager' in window) || !!window.__fakeContacts;
  const btn = h('button', { type: 'button', class: 'btn ghost', id: 'pickContact', style: 'height:50px;border:1.5px dashed var(--accent);background:#F0F2FF;color:var(--accent)', onclick: async () => {
    if (!supported) {
      const android = /Android/i.test(navigator.userAgent);
      toast(android ? 'Contacts work in Google Chrome. Open BansChat in Chrome (not Samsung Internet or another app) and try again.'
        : 'Picking contacts works only on an Android phone in Chrome. On this device, type the name and number.');
      return;
    }
    try {
      const picks = window.__fakeContacts ? window.__fakeContacts : await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (!picks || !picks.length) return;
      const c = picks[0];
      if (c.name && c.name[0]) $('invName').value = c.name[0];
      const tel = (c.tel || []).map((t) => t.replace(/\D/g, '').replace(/^1(\d{10})$/, '$1')).find((t) => t.length === 10);
      if (tel) $('invPhone').value = tel; else toast('That contact has no 10-digit US number.');
    } catch (e) { toast('Could not open contacts.'); }
  } }, '📇 Pick from contacts');
  $('inviteForm').prepend(btn, h('div', { style: 'font-size:12px;color:var(--muted);text-align:center;margin-top:-6px' }, 'Only the one contact you pick is shared.'));
})();

/* ---------- admin: backup settings + activity log ---------- */
async function renderAdminExtras() {
  const box = $('adminExtras'); if (!box) return;
  const [b, lg] = await Promise.all([api('getBackup'), api('log')]);
  box.textContent = '';
  if (b.ok) {
    let keep = b.keep;
    const keepN = h('b', { id: 'keepN' }, keep);
    const chips = h('div', { style: 'display:flex;gap:6px' }, ...['daily', 'weekly', 'monthly'].map((e) => h('button', { class: 'chip' + (b.every === e ? ' on' : ''), 'data-every': e, onclick: async () => {
      const o = await api('setBackup', { on: b.on, every: e, keep }); if (o.ok) { toast('Saved'); renderAdminExtras(); }
    } }, e[0].toUpperCase() + e.slice(1))));
    box.append(h('div', { class: 'sect' }, 'BACKUP'), h('div', { class: 'card' },
      h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Automatic backup'), h('div', { class: 's', id: 'backupLast' }, b.last ? 'Last: ' + listTime(b.last) + ' · ' + b.keep + ' copies kept' : 'No backup yet')),
        toggleBtn(b.on, 'Automatic backup', async (v) => { await api('setBackup', { on: v, every: b.every, keep }); toast('Saved'); })),
      h('div', { class: 'setrow' }, h('div', { class: 'grow t' }, 'How often'), chips),
      h('div', { class: 'setrow' }, h('div', { class: 'grow t' }, 'Copies to keep'),
        h('button', { class: 'small', 'aria-label': 'Fewer', onclick: async () => { keep = Math.max(1, keep - 1); keepN.textContent = keep; await api('setBackup', { on: b.on, every: b.every, keep }); } }, '−'), keepN,
        h('button', { class: 'small', 'aria-label': 'More', onclick: async () => { keep = Math.min(60, keep + 1); keepN.textContent = keep; await api('setBackup', { on: b.on, every: b.every, keep }); } }, '+')),
      h('div', { class: 'setrow' }, h('button', { class: 'btn ghost', id: 'backupNowBtn', style: 'height:44px', onclick: async () => {
        toast('Backing up…'); const o = await api('backupNow'); toast(o.ok ? 'Backup saved in Drive' : o.error); renderAdminExtras();
      } }, 'Back up now'))));
  }
  if (b.ok) box.append(h('div', { class: 'sect' }, 'GROUPS'), h('div', { class: 'card' },
    h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Who can make groups'), h('div', { class: 's' }, 'People they add still must tap Join.')),
      h('div', { style: 'display:flex;gap:6px' }, ...[['everyone', 'Everyone'], ['admins', 'Only admins']].map(([v, label]) => h('button', { class: 'chip' + (b.groupsBy === v ? ' on' : ''), 'data-gby': v, onclick: async () => {
        const o = await api('setGroupsBy', { value: v }); toast(o.ok ? 'Saved' : o.error); renderAdminExtras();
      } }, label))))));
  if (b.ok && b.push) box.append(h('div', { class: 'sect' }, 'ALERTS WHEN THE APP IS CLOSED'), h('div', { class: 'card', id: 'pushAdmin' },
    h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, b.push.ready ? 'Firebase connected ✓' : 'Not set up yet'),
      h('div', { class: 's' }, b.push.ready ? `${b.push.devices} phones signed up` : 'Follow the Firebase steps in the update guide.'))),
    b.push.ready ? h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, `Sent today: ${b.push.today.toLocaleString()} of ${b.push.limit.toLocaleString()}`),
      h('div', { class: 's' }, 'Free daily limit. Open apps, muted chats and repeat alerts within a minute are skipped.')),
      h('div', { class: 'meter' }, h('span', { style: `width:${Math.min(100, b.push.today / b.push.limit * 100)}%` }))) : null,
    h('div', { class: 'setrow s' }, 'Messages older than 6 months move to a "BansChat Archive" Sheet once a month, so the app stays fast.')));
  if (lg.ok) box.append(h('div', { class: 'sect' }, 'ACTIVITY LOG'), h('div', { class: 'card', id: 'activityLog' },
    ...(lg.items.length ? lg.items.map((i) => h('div', { class: 'line', style: 'min-height:48px' }, h('div', { class: 'grow' }, h('div', { style: 'font-size:14px' }, `${i.who}: ${i.action}`), h('div', { class: 's' }, listTime(i.ts)))))
      : [h('div', { class: 'line s' }, 'Nothing yet.')])));
}
