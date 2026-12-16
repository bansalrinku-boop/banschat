/* BansChat - chat.js
 * One open chat: messages, sending, private photos and files, @mentions, typing. */

/** Messages already on the phone show instantly; only newer ones are asked for. */
function cacheMsgs() { if (S.chat) store.set('m_' + S.chat.id, S.msgs.slice(-60)); }
function openChat(c) {
  S.chat = c; S.msgs = store.get('m_' + c.id, []); S.lastId = S.msgs.length ? S.msgs[S.msgs.length - 1].id : 0;
  S.readBy = c.readBy || 0; S.pending = [];
  resetExtras(); X.pins = c.pins || []; S.forceFull = false;
  S.replyTo = null; S.editing = null; drawReplyBar(); toggleMic();
  mustReadStrip();
  $('chatName').textContent = chatTitle(c);
  applyComposer(c);
  const av = avatar(c.kind === 'channel' ? c.groupName : c.name, c.kind === 'channel' ? 'g_' + c.groupId : c.id, false, c.kind !== 'direct' ? c.color : null); av.id = 'chatAv';
  $('chatAv').replaceWith(av);
  updateSub([]);
  refreshBell();
  if (S.msgs.length) renderMessages(true);
  else { $('msgs').textContent = ''; $('msgs').append(h('div', { class: 'empty' }, 'Loading…')); }
  $('suggest').hidden = true;
  show('chat');
  S.lastActive = Date.now();
}
$('backBtn').addEventListener('click', goBack);
$('bellBtn').addEventListener('click', () => S.chat && openMuteSheet(S.chat));

function nameOf(uid) {
  const u = person(uid); if (u) return u.name;
  const m = S.msgs.find((x) => x.sender === uid); return m ? m.senderName : 'Someone';
}
function updateSub(typing) {
  const c = S.chat; if (!c) return;
  let sub;
  if (c.kind === 'thread') sub = typing && typing.length ? nameOf(typing[0]).split(' ')[0] + ' is typing…' : 'in ' + (S.threadParent ? S.threadParent.name : 'chat');
  else if (typing && typing.length) sub = c.kind === 'group' ? nameOf(typing[0]).split(' ')[0] + ' is typing…' : 'typing…';
  else if (c.kind === 'channel') sub = plural((c.members || []).length, 'member') + (c.canPost === false ? ' · admins and leads post' : '');
  else if (c.kind === 'direct') sub = S.online[c.other] ? 'online' : (c.handle ? '@' + c.handle : personLine(person(c.other)));
  else {
    const on = (c.members || []).filter((u) => u !== S.me.uid && S.online[u]).length;
    sub = plural((c.members || []).length, 'member') + (on ? ` · ${on} online` : '');
  }
  $('chatSub').textContent = sub;
}

async function loadMessages() {
  const c = S.chat; if (!c) return;
  const full = S.forceFull; S.forceFull = false;
  const out = await api('messages', { chatId: c.id, after: full ? 0 : S.lastId, cv: full ? '' : X.cv });
  if (!out.ok || S.chat !== c) return;
  S.online = out.online || S.online;
  const changedRead = out.readBy !== S.readBy; S.readBy = out.readBy;
  if (out.same) { if (changedRead) renderMessages(false); updateSub(out.typing); return; }
  applyExtras(out);
  applyChanged(out.changed); // edited / deleted messages
  mustReadStrip();
  if (full) { S.msgs = out.messages.slice(); S.lastId = S.msgs.length ? S.msgs[S.msgs.length - 1].id : 0; renderMessages(false); cacheMsgs(); }
  else if (out.messages.length) {
    const ids = new Set(S.msgs.map((m) => m.id));
    const fresh = out.messages.filter((m) => !ids.has(m.id));
    const hadAny = S.msgs.length > 0;
    fresh.forEach((m) => S.msgs.push(m));
    S.msgs.sort((a, b) => a.id - b.id);
    S.lastId = S.msgs[S.msgs.length - 1].id;
    const fromOthers = fresh.filter((m) => m.sender !== S.me.uid);
    if (fromOthers.length) {
      S.lastActive = Date.now();
      if (hadAny && !document.hidden && fromOthers.some((m) => shouldAlert(c.kind === 'thread' ? c.parentChat : c.id, m))) ding(true);
    }
    renderMessages(true);
    cacheMsgs();
    if (fromOthers.length) api('read', { chatId: c.id, upTo: S.lastId }).catch(() => {});
    const cc = S.chats.find((x) => x.id === c.id); if (cc) { cc.unread = 0; if (AL.seen) AL.seen[c.id] = Math.max(AL.seen[c.id] || 0, S.lastId); }
    updateTitle();
  } else {
    renderMessages(false); // reactions, votes, replies or read ticks changed
  }
  updateSub(out.typing);
}

/** Text with @mentions highlighted (yours in yellow). Built safely, never as raw HTML. */
function richText(text) {
  const el = h('div', { class: 'txt' });
  String(text).split(/(@[a-z0-9_]{3,20})/i).forEach((part) => {
    if (/^@[a-z0-9_]{3,20}$/i.test(part)) {
      const mine = S.me.handle && part.slice(1).toLowerCase() === S.me.handle.toLowerCase();
      el.append(h('span', { class: 'mention' + (mine ? ' me' : '') }, part));
    } else if (part) el.append(part);
  });
  return el;
}

function renderMessages(scroll) {
  const box = $('msgs');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  box.textContent = '';
  const all = S.msgs.concat(S.pending);
  if (S.chat.kind === 'thread') box.append(threadHeader());
  else if (!all.length) box.append(h('div', { class: 'empty' }, 'Say hello! Messages here go only to people in this chat.'));
  let lastDay = '';
  all.forEach((m) => {
    const day = dayLabel(m.ts);
    if (day !== lastDay) { box.append(h('div', { class: 'day' }, day)); lastDay = day; }
    const me = m.sender === S.me.uid;
    const meta = h('div', { class: 'meta' }, fmtTime(m.ts));
    if (me) meta.append(m.pending ? CLOCK() : TICK(S.readBy >= m.id ? 'var(--blue)' : 'var(--grey)'));
    const b = h('div', { class: 'b' + (me ? ' me' : ''), 'data-id': m.id });
    if (!me && S.chat.kind !== 'direct') b.append(h('div', { class: 'who', style: `color:${senderColor(m.sender)}` }, m.senderName));
    if (m.type === 'deleted') {
      b.append(h('div', { class: 'deleted' }, '🚫 This message was deleted')); b.append(meta); box.append(b); return;
    }
    if (m.meta && m.meta.fwd) b.append(h('div', { class: 'fwd' }, '↪ Forwarded'));
    if (m.meta && m.meta.reply) b.append(quoteBox(m.meta.reply));
    if (m.meta && m.meta.edited) meta.prepend(h('i', null, 'edited · '));
    if (!m.pending && isStarred(m)) meta.prepend('⭐ ');
    if (m.type === 'audio') {
      b.append(voiceBubble(m));
    } else if (m.type === 'image') {
      const img = h('img', { class: 'ph', alt: 'Photo' });
      if (m.localUrl) img.src = m.localUrl;
      else if (m.fileId) fileUrl(m.fileId, S.chat.id).then((u) => { img.src = u; }).catch(() => { img.alt = 'Photo could not load'; });
      img.addEventListener('click', () => img.src && openViewer(img.src));
      b.append(img);
    } else if (m.type === 'file') {
      const ext = (m.fileName.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
      b.append(h('button', { class: 'filebox', type: 'button', style: 'border:0;width:100%;text-align:left;cursor:pointer', onclick: () => m.fileId && downloadFile(m.fileId, m.fileName, S.chat.id) },
        h('span', { class: 'fileicon' }, ext), h('span', { style: 'min-width:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, m.fileName)));
    }
    if (m.text && !(m.type === 'poll' && X.polls[m.id])) b.append(richText(m.text));
    if (!m.pending) { const ex = messageExtras(m); if (ex) b.append(ex); attachLongPress(b, m); attachSwipe(b, m); }
    b.append(meta);
    box.append(b);
  });
  if (scroll || nearBottom) box.scrollTop = box.scrollHeight;
  doJump();
}

function openViewer(src) {
  const v = h('div', { class: 'viewer', onclick: (e) => { if (e.target === v) v.remove(); } },
    h('img', { src, alt: 'Photo' }),
    h('button', { class: 'ibtn close', 'aria-label': 'Close', onclick: () => v.remove() }, '✕'));
  $('app').append(v);
}
async function downloadFile(fileId, name, chatId) {
  try {
    toast('Opening…');
    const url = await fileUrl(fileId, chatId);
    const a = h('a', { href: url, download: name || 'file' }); document.body.append(a); a.click(); a.remove();
  } catch (e) { toast('Could not open the file.'); }
}

/* ---------- typing, @mention suggestions, sending ---------- */
const input = $('msgInput');
input.addEventListener('input', () => {
  input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  S.lastActive = Date.now();
  if (S.chat && (!S.typingSent || Date.now() - S.typingSent > 4000)) { S.typingSent = Date.now(); api('typing', { chatId: S.chat.id }).catch(() => {}); }
  suggestMentions();
});
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); sendText(); } });
$('sendBtn').addEventListener('click', sendText);

function suggestMentions() {
  const bar = $('suggest');
  const m = input.value.slice(0, input.selectionStart).match(/(^|\s)@([a-z0-9_]*)$/i);
  if (!m || !S.chat || S.chat.kind !== 'group') { bar.hidden = true; return; }
  const q = m[2].toLowerCase();
  const people = (S.chat.members || []).filter((u) => u !== S.me.uid).map(person).filter(Boolean)
    .filter((u) => u.handle && (u.handle.startsWith(q) || u.name.toLowerCase().includes(q))).slice(0, 6);
  if (!people.length) { bar.hidden = true; return; }
  bar.textContent = '';
  people.forEach((u) => bar.append(h('button', { type: 'button', onclick: () => {
    const pos = input.selectionStart;
    const before = input.value.slice(0, pos).replace(/@([a-z0-9_]*)$/i, '@' + u.handle + ' ');
    input.value = before + input.value.slice(pos); toggleMic();
    input.focus(); input.selectionStart = input.selectionEnd = before.length;
    bar.hidden = true;
  } }, `${u.name.split(' ')[0]} @${u.handle}`)));
  bar.hidden = false;
}

async function sendText() {
  const text = input.value.trim(); if (!text || !S.chat) return;
  input.value = ''; input.style.height = 'auto'; input.focus(); $('suggest').hidden = true;
  if (S.editing) {
    const m = S.editing; S.editing = null; drawReplyBar(); toggleMic();
    if (text === m.text) return;
    const out = await api('edit', { chatId: S.chat.id, msgId: m.id, text });
    if (!out.ok) { toast(out.error); return; }
    applyChanged([out.message]); renderMessages(false); ringBell(S.chat); return;
  }
  const reply = S.replyTo; S.replyTo = null; drawReplyBar(); toggleMic();
  const clientId = 'c' + Date.now() + Math.random();
  const temp = { id: Infinity, clientId, sender: S.me.uid, senderName: S.me.name, type: 'text', text, ts: Date.now(), pending: true, meta: reply ? { reply } : null };
  S.pending.push(temp); renderMessages(true); S.lastActive = Date.now();
  await deliver(temp, () => api('send', { chatId: S.chat.id, text, clientId, replyTo: reply ? reply.id : 0 }));
}
async function deliver(temp, call, tries = 0) {
  const chat = S.chat;
  try {
    const out = await call();
    if (!out.ok) throw new Error(out.error);
    S.pending = S.pending.filter((p) => p !== temp);
    if (S.chat === chat && !S.msgs.some((m) => m.id === out.message.id)) {
      // Any messages from others saved in between are fetched by the next check.
      S.msgs.push(out.message); S.msgs.sort((a, b) => a.id - b.id);
      cacheMsgs();
    }
    renderMessages(true);
    ringBell(chat); // tell the other phones right away
    schedule(300);
  } catch (err) {
    if (tries < 4 && /connection|Busy/i.test(err.message)) { setTimeout(() => deliver(temp, call, tries + 1), 2000 * (tries + 1)); return; }
    S.pending = S.pending.filter((p) => p !== temp); renderMessages(false);
    toast('Not sent: ' + err.message);
  }
}

/* ---------- photos and files ---------- */
$('cameraBtn').addEventListener('click', () => $('cameraInput').click());
$('fileInput').addEventListener('change', (e) => { if (e.target.files[0]) sendFile(e.target.files[0]); e.target.value = ''; });
$('cameraInput').addEventListener('change', (e) => { if (e.target.files[0]) sendFile(e.target.files[0]); e.target.value = ''; });
async function sendFile(file) {
  if (!S.chat) return;
  const isImg = /^image\/(jpeg|png|webp|gif|heic|heif)/.test(file.type);
  let data, mime = file.type || 'application/octet-stream', name = file.name || 'file';
  try {
    if (isImg && file.type !== 'image/gif') {
      data = await shrinkImage(file); mime = 'image/jpeg'; name = name.replace(/\.\w+$/, '') + '.jpg';
    } else {
      if (file.size > 8 * 1024 * 1024) { toast('File is too big (max 8 MB).'); return; }
      data = await toBase64(file);
    }
  } catch (e) { toast('Could not read that file.'); return; }
  const temp = { id: Infinity, sender: S.me.uid, senderName: S.me.name, type: isImg ? 'image' : 'file', text: '', fileName: name, ts: Date.now(), pending: true, localUrl: isImg ? `data:${mime};base64,${data}` : null };
  S.pending.push(temp); renderMessages(true);
  await deliver(temp, () => api('upload', { chatId: S.chat.id, data, mime, name }));
}
function toBase64(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
}
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const max = 1280; let w = img.naturalWidth, hh = img.naturalHeight;
      if (Math.max(w, hh) > max) { const s = max / Math.max(w, hh); w = Math.round(w * s); hh = Math.round(hh * s); }
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      c.getContext('2d').drawImage(img, 0, 0, w, hh); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.75).split(',')[1]);
    };
    img.onerror = rej; img.src = url;
  });
}
