/* BansChat - tools.js  (2.4)
 * Reply, edit, delete for everyone, forward, star, search, voice notes, and instant delivery (doorbell).
 * Speed: stars stay on the phone (no server); search looks on the phone first (instant), then asks
 * the server once; voice notes are recorded small (~12 KB per 10 s); the doorbell replaces most checks. */

const BACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const MIC_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>';

/* ---------- reply / edit mode ---------- */
S.replyTo = null; S.editing = null;
function msgLabel(m) {
  return m.type === 'image' ? '📷 Photo' : m.type === 'audio' ? '🎤 Voice note' : m.type === 'file' ? '📎 ' + m.fileName : m.type === 'poll' ? '📊 ' + m.text : m.text;
}
function startReply(m) {
  S.editing = null; S.replyTo = { id: m.id, name: m.senderName, sender: m.sender, text: msgLabel(m) };
  drawReplyBar(); input.focus();
}
function startEdit(m) {
  S.replyTo = null; S.editing = m; input.value = m.text; drawReplyBar(); input.focus(); toggleMic();
}
function clearReply() { S.replyTo = null; if (S.editing) { S.editing = null; input.value = ''; } drawReplyBar(); toggleMic(); }
function drawReplyBar() {
  const bar = $('replyBar'); bar.textContent = '';
  const r = S.replyTo, e = S.editing;
  bar.hidden = !r && !e;
  if (bar.hidden) return;
  bar.append(h('div', { style: `flex:1;min-width:0;border-left:4px solid ${e ? '#B45309' : senderColor(r.sender)};padding-left:8px` },
    h('div', { style: `font-size:12px;font-weight:700;color:${e ? '#B45309' : senderColor(r.sender)}` }, e ? 'Editing' : 'Replying to ' + (r.sender === S.me.uid ? 'yourself' : r.name)),
    h('div', { style: 'font-size:13px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, e ? e.text : r.text)),
    h('button', { class: 'ibtn', 'aria-label': 'Cancel', id: 'cancelReply', onclick: clearReply }, '✕'));
}
/** Small quote box inside a bubble; tap to jump to the original. */
function quoteBox(q) {
  return h('div', { class: 'quote', style: `border-left-color:${senderColor(q.sender)}`, onclick: () => {
    const el = document.querySelector(`.b[data-id="${q.id}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }
  } }, h('div', { style: `font-size:12px;font-weight:700;color:${senderColor(q.sender)}` }, q.sender === S.me.uid ? 'You' : q.name),
    h('div', { style: 'font-size:13px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, q.text));
}
/** Swipe a bubble right to reply. */
function attachSwipe(el, m) {
  let x0 = null, dx = 0;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; dx = 0; }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (x0 === null) return; dx = Math.max(0, Math.min(80, e.touches[0].clientX - x0)); el.style.transform = `translateX(${dx}px)`; }, { passive: true });
  el.addEventListener('touchend', () => { el.style.transform = ''; if (dx > 60) startReply(m); x0 = null; });
}
/** Apply edits/deletes the server reported for messages the phone already shows. */
function applyChanged(list) {
  if (!list || !list.length) return false;
  let hit = false;
  list.forEach((c) => { const i = S.msgs.findIndex((m) => m.id === c.id); if (i >= 0 && JSON.stringify(S.msgs[i]) !== JSON.stringify(c)) { S.msgs[i] = c; hit = true; } });
  if (hit) cacheMsgs();
  return hit;
}

async function deleteMsg(m) {
  closeSheet();
  if (!confirmAction('Delete this message for everyone?')) return;
  const out = await api('del', { chatId: S.chat.id, msgId: m.id });
  if (!out.ok) { toast(out.error); return; }
  applyChanged([out.message]); renderMessages(false); ringBell(S.chat);
}

/* ---------- forward ---------- */
function openForward(m) {
  closeSheet();
  const picked = new Set();
  const list = S.chats.filter((c) => c.canPost !== false).slice(0, 40);
  openSheet('Forward to…', h('div', { class: 's', style: 'margin-bottom:6px' }, 'Pick up to 5 chats.'),
    ...list.map((c) => h('label', { class: 'setrow', style: 'cursor:pointer', 'data-fwd': c.id },
      h('input', { type: 'checkbox', style: 'width:22px;height:22px', onchange: (e) => {
        if (e.target.checked) { if (picked.size >= 5) { e.target.checked = false; toast('Up to 5 chats'); return; } picked.add(c.id); } else picked.delete(c.id);
      } }),
      avatar(c.kind === 'channel' ? c.groupName : c.name, c.kind === 'channel' ? 'g_' + c.groupId : c.id, false, c.kind !== 'direct' ? c.color : null),
      h('div', { class: 'grow t' }, chatTitle(c)))),
    h('button', { class: 'btn', id: 'sendForward', style: 'margin-top:10px', onclick: async () => {
      if (!picked.size) { toast('Pick a chat'); return; }
      const out = await api('forward', { fromChat: S.chat.id, msgId: m.id, to: [...picked] });
      closeSheet(); toast(out.ok ? `Forwarded to ${plural(out.sent.length, 'chat')}` : out.error);
      if (out.ok) out.sent.forEach((id) => ringBell(S.chats.find((c) => c.id === id)));
    } }, 'Forward'));
}

/* ---------- star: saved on this phone only ---------- */
function stars() { return store.get('stars', []); }
function isStarred(m) { return stars().some((s) => s.id === m.id); }
function toggleStar(m) {
  closeSheet();
  let list = stars();
  if (list.some((s) => s.id === m.id)) { list = list.filter((s) => s.id !== m.id); toast('Removed from starred'); }
  else { list.unshift({ id: m.id, chatId: S.chat.id, chatName: chatTitle(S.chat), senderName: m.senderName, text: msgLabel(m), ts: m.ts, type: m.type }); toast('Starred ⭐'); }
  store.set('stars', list.slice(0, 300)); renderMessages(false);
}

/* ---------- search ---------- */
let searchKind = 'all', searchTimer = null;
function openSearch() {
  show('search'); $('searchInput').value = ''; searchKind = 'all'; drawSearchChips(); drawResults([], ''); $('searchInput').focus();
}
function drawSearchChips() {
  const box = $('searchChips'); box.textContent = '';
  [['all', 'All chats'], ['photos', 'Photos'], ['files', 'Files'], ['starred', '⭐ Starred']].forEach(([k, label]) =>
    box.append(h('button', { class: 'chip' + (searchKind === k ? ' on' : ''), 'data-kind': k, onclick: () => { searchKind = k; drawSearchChips(); runSearch(); } }, label)));
}
function localSearch(q) {
  const out = [];
  S.chats.forEach((c) => (store.get('m_' + c.id, []) || []).forEach((m) => {
    if (m.type === 'deleted') return;
    if (searchKind === 'photos' && m.type !== 'image') return;
    if (searchKind === 'files' && m.type !== 'file') return;
    if (q && !((m.text || '') + ' ' + (m.fileName || '')).toLowerCase().includes(q)) return;
    out.push(Object.assign({}, m, { chatId: c.id, chatName: chatTitle(c) }));
  }));
  return out.sort((a, b) => b.ts - a.ts).slice(0, 40);
}
function runSearch() {
  const q = $('searchInput').value.trim().toLowerCase();
  if (searchKind === 'starred') { drawResults(stars().filter((s) => !q || (s.text || '').toLowerCase().includes(q)), q); return; }
  if (q.length < 2 && searchKind === 'all') { drawResults([], q); return; }
  drawResults(localSearch(q), q, true); // instant, from the phone
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => { // then one server request for older messages
    const out = await api('search', { q, kind: searchKind });
    if (out.ok && $('searchInput').value.trim().toLowerCase() === q) {
      const seen = new Set(); const all = localSearch(q).concat(out.results).filter((m) => !seen.has(m.id) && seen.add(m.id));
      drawResults(all.sort((a, b) => b.ts - a.ts), q);
    }
  }, 400);
}
function hl(text, q) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q);
  return i < 0 ? text : h('span', null, text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length));
}
function drawResults(list, q, loading) {
  const box = $('searchResults'); box.textContent = '';
  list.forEach((m) => box.append(h('button', { class: 'row', 'data-result': m.id, onclick: () => jumpTo(m) },
    h('div', { class: 'rbody' }, h('span', { class: 'rtop' }, h('span', { class: 'rname' }, m.chatName), h('span', { class: 'rtime' }, listTime(m.ts))),
      h('span', { class: 'rlast', style: 'white-space:normal' }, h('span', null, h('b', { style: 'font-weight:500;color:var(--muted)' }, (m.sender === S.me.uid ? 'You' : m.senderName) + ': '), hl(msgLabel(m) || '', q)))))));
  if (!list.length) box.append(h('div', { class: 'empty' }, loading ? 'Searching…' : q || searchKind !== 'all' ? 'Nothing found.' : 'Type at least 2 letters.'));
}
function jumpTo(m) {
  const base = String(m.chatId).split('>')[0];
  const c = S.chats.find((x) => x.id === base);
  if (!c) { toast('That chat is no longer available.'); return; }
  S.history = ['chats']; S.jumpTo = m.id; openChat(c);
}
function doJump() {
  if (!S.jumpTo) return;
  const el = document.querySelector(`.b[data-id="${S.jumpTo}"]`);
  if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1500); S.jumpTo = null; }
}
$('searchBtn').addEventListener('click', openSearch);
$('searchInput').addEventListener('input', runSearch);

/* ---------- voice notes ---------- */
const rec = { mr: null, chunks: [], start: 0, timer: null, cancel: false, locked: false };
function toggleMic() {
  const empty = !input.value.trim() && !S.editing;
  $('micBtn').hidden = !empty || !window.MediaRecorder; $('sendBtn').hidden = empty && !!window.MediaRecorder;
}
input.addEventListener('input', toggleMic);
async function startRec() {
  if (rec.mr || !S.chat) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true } }); }
  catch (e) { toast('Allow the microphone for this site to send voice notes.'); return; }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  rec.mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 }); // small files, still clear
  rec.chunks = []; rec.cancel = false; rec.locked = false; rec.start = Date.now();
  rec.mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); finishRec(); };
  rec.mr.start();
  document.querySelector('#s-chat .composer').classList.add('recording');
  $('recTime').textContent = '0:00';
  rec.timer = setInterval(() => {
    const s = Math.floor((Date.now() - rec.start) / 1000);
    $('recTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 300) stopRec(false); // 5 minute limit
  }, 250);
}
function stopRec(cancel) {
  if (!rec.mr) return;
  rec.cancel = cancel; clearInterval(rec.timer);
  document.querySelector('#s-chat .composer').classList.remove('recording', 'locked');
  if (rec.mr.state !== 'inactive') rec.mr.stop();
}
async function finishRec() {
  const mr = rec.mr; rec.mr = null;
  const dur = (Date.now() - rec.start) / 1000;
  if (rec.cancel || dur < 0.8) { if (!rec.cancel) toast('Hold the mic to record'); return; }
  const blob = new Blob(rec.chunks, { type: mr.mimeType || 'audio/webm' });
  const data = await toBase64(blob);
  const mime = (mr.mimeType || 'audio/webm').split(';')[0];
  const name = 'voice-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '') + (mime.includes('mp4') ? '.m4a' : mime.includes('ogg') ? '.ogg' : '.webm');
  const temp = { id: Infinity, sender: S.me.uid, senderName: S.me.name, type: 'audio', text: '', fileName: name, ts: Date.now(), pending: true, meta: { dur: Math.round(dur) }, localUrl: URL.createObjectURL(blob) };
  S.pending.push(temp); renderMessages(true);
  await deliver(temp, () => api('upload', { chatId: S.chat.id, data, mime, name, dur: Math.round(dur) }));
}
(function micGestures() {
  const b = $('micBtn'); let y0 = 0, x0 = 0;
  const down = (x, y) => { x0 = x; y0 = y; startRec(); };
  const move = (x, y) => {
    if (!rec.mr || rec.locked) return;
    if (x0 - x > 90) stopRec(true); // slide left: cancel
    else if (y0 - y > 70) { rec.locked = true; document.querySelector('#s-chat .composer').classList.add('locked'); } // slide up: lock
  };
  const up = () => { if (rec.mr && !rec.locked) stopRec(false); };
  b.addEventListener('touchstart', (e) => { e.preventDefault(); down(e.touches[0].clientX, e.touches[0].clientY); });
  b.addEventListener('touchmove', (e) => move(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  b.addEventListener('touchend', up);
  b.addEventListener('mousedown', (e) => down(e.clientX, e.clientY));
  window.addEventListener('mouseup', up);
  $('recSend').addEventListener('click', () => stopRec(false));
  $('recCancel').addEventListener('click', () => stopRec(true));
})();

/** Voice note bubble: play/pause, waveform, speed, plays the next voice note by itself. */
const player = { audio: null, id: null, rate: Number(store.get('vrate', 1)) };
function waveBars(id) {
  let seed = Number(String(id).replace(/\D/g, '').slice(-6)) || 7;
  return Array.from({ length: 26 }, () => { seed = (seed * 9301 + 49297) % 233280; return 6 + Math.round(seed / 233280 * 20); });
}
function voiceBubble(m) {
  const playing = player.id === m.id && player.audio && !player.audio.paused;
  const heard = store.get('heard', {})[m.id] || m.sender === S.me.uid;
  const dur = (m.meta && m.meta.dur) || 0;
  const bars = h('div', { class: 'wave' }, ...waveBars(m.id).map((v) => h('span', { style: `height:${v}px` })));
  const el = h('div', { class: 'voice', 'data-voice': m.id },
    h('button', { class: 'vplay', 'aria-label': playing ? 'Pause' : 'Play voice note', onclick: () => playVoice(m) }, playing ? '❚❚' : '▶'),
    bars,
    h('button', { class: 'vrate', 'aria-label': 'Speed', onclick: () => { player.rate = player.rate === 1 ? 1.5 : player.rate === 1.5 ? 2 : 1; store.set('vrate', player.rate); if (player.audio) player.audio.playbackRate = player.rate; renderMessages(false); } }, player.rate + '×'));
  const info = h('div', { class: 'vinfo' }, heard ? null : h('span', { class: 'vdot' }), `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`);
  return h('div', null, el, info);
}
async function playVoice(m) {
  if (player.id === m.id && player.audio) { if (player.audio.paused) player.audio.play(); else player.audio.pause(); renderMessages(false); return; }
  if (player.audio) player.audio.pause();
  try {
    const url = m.localUrl || await fileUrl(m.fileId, S.chat.id); // cached on the phone after the first play
    player.audio = new Audio(url); player.id = m.id; player.audio.playbackRate = player.rate;
    player.audio.onended = () => {
      player.id = null; renderMessages(false);
      const all = S.msgs; const i = all.findIndex((x) => x.id === m.id); const next = all[i + 1];
      if (next && next.type === 'audio') playVoice(next); // next voice note plays by itself
    };
    player.audio.onpause = () => renderMessages(false);
    await player.audio.play();
    const heard = store.get('heard', {}); heard[m.id] = 1; store.set('heard', heard);
    renderMessages(false);
  } catch (e) { toast('Could not play this voice note.'); }
}

/* ---------- instant delivery: Firebase doorbell ---------- */
const bell = { on: false, db: null, subs: {}, ready: null };
async function bellStart() {
  if (bell.ready) return bell.ready;
  bell.ready = (async () => {
    const cfg = await pushConfig();
    if (!cfg.ready) return false;
    const FB = 'https://www.gstatic.com/firebasejs/' + FB_VER;
    await loadScript(FB + '/firebase-app-compat.js');
    await loadScript(FB + '/firebase-auth-compat.js');
    await loadScript(FB + '/firebase-firestore-compat.js');
    if (!firebase.apps.length) firebase.initializeApp(cfg.web);
    const auth = firebase.auth();
    await new Promise((res) => { const off = auth.onAuthStateChanged(() => { off(); res(); }); });
    if (!auth.currentUser || auth.currentUser.uid !== S.me.uid) {
      const p = await api('bellPass');
      if (!p.ok || !p.ready) return false;
      await auth.signInWithCustomToken(p.pass);
    }
    bell.db = firebase.firestore();
    bell.on = true;
    return true;
  })().catch(() => { bell.ready = null; return false; });
  return bell.ready;
}
/** Listen to the bells of the chats this screen needs (one chat when it's open, else all chats). */
function bellListen() {
  if (!bell.on) return;
  const want = {};
  if (S.screen === 'chat' && S.chat) { const base = S.chat.kind === 'thread' ? S.chats.find((c) => c.id === S.chat.parentChat) : S.chat; if (base && base.bell) want[base.bell] = 1; }
  else if (S.screen === 'chats') S.chats.forEach((c) => { if (c.bell) want[c.bell] = 1; });
  Object.keys(bell.subs).forEach((k) => { if (!want[k]) { bell.subs[k](); delete bell.subs[k]; } });
  Object.keys(want).forEach((k) => {
    if (bell.subs[k]) return;
    let first = true;
    bell.subs[k] = bell.db.collection('bells').doc(k).onSnapshot(() => {
      if (first) { first = false; return; }
      schedule(0); // something changed in this chat: fetch it now
    }, () => { delete bell.subs[k]; });
  });
}
function ringBell(chat) {
  if (!bell.on || !chat) return;
  const base = chat.kind === 'thread' ? S.chats.find((c) => c.id === chat.parentChat) : S.chats.find((c) => c.id === chat.id) || chat;
  if (!base || !base.bell) return;
  bell.db.collection('bells').doc(base.bell).set({ v: String(Date.now()), t: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
}
