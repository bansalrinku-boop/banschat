/* BansChat - alerts.js
 * Alerts while the app is open: sound, vibration, top banner for other chats,
 * unread count in the tab, mute per chat, @mentions and quiet hours.
 * (Alerts when the app is closed need Firebase - planned for later.) */

const AL = { seen: null, audio: null, bannerT: null };

function prefs() {
  const p = (S.me && S.me.prefs) || {};
  return {
    mutes: p.mutes || {},
    mentions: p.mentions !== false,
    sound: p.sound !== false,
    vibrate: p.vibrate !== false,
    quiet: Object.assign({ on: false, start: '22:00', end: '07:00' }, p.quiet || {})
  };
}
async function savePrefs(change) {
  const out = await api('setPrefs', { prefs: change });
  if (out.ok) saveMe(out.me);
  return out;
}
function muteUntil(chatId) { return prefs().mutes[chatId] || 0; }
function isMuted(chatId) { const m = muteUntil(chatId); return m === -1 || m > Date.now(); }
function isSmart(chatId) { return muteUntil(chatId) === -2; }
/** Should this new message make a sound? Smart mute: only @mentions, dates/times, polls, must-read. */
function shouldAlert(chatId, msg) {
  if (isSmart(chatId)) return smartMatters(msg);
  if (isMuted(chatId)) return mentionsMe(msg && msg.text) && prefs().mentions;
  return true;
}
function inQuietHours(now = new Date()) {
  const q = prefs().quiet;
  if (!q.on) return false;
  const mins = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  const n = now.getHours() * 60 + now.getMinutes(), s = mins(q.start), e = mins(q.end);
  return s <= e ? n >= s && n < e : n >= s || n < e;
}
function mentionsMe(text) {
  if (!S.me || !S.me.handle || !text) return false;
  return new RegExp('(^|[^a-z0-9_])@' + S.me.handle + '(?![a-z0-9_])', 'i').test(text);
}

/* ---------- sound and vibration ---------- */
document.addEventListener('pointerdown', () => {
  if (!AL.audio) { try { AL.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ } }
  else if (AL.audio.state === 'suspended') AL.audio.resume();
}, { capture: true });
function ding(soft) {
  const p = prefs();
  if (inQuietHours()) return;
  if (p.sound && AL.audio) {
    try {
      const t = AL.audio.currentTime;
      [[880, 0], [1320, 0.12]].slice(0, soft ? 1 : 2).forEach(([f, d]) => {
        const o = AL.audio.createOscillator(), g = AL.audio.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(soft ? 0.08 : 0.2, t + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.25);
        o.connect(g).connect(AL.audio.destination); o.start(t + d); o.stop(t + d + 0.3);
      });
    } catch (e) { /* ignore */ }
  }
  if (p.vibrate && !soft && navigator.vibrate) navigator.vibrate([120, 60, 120]);
  window.__lastDing = { soft: !!soft, at: Date.now() };
}

/* ---------- banner for messages in other chats ---------- */
function showBanner(chat, msg) {
  const b = $('banner');
  b.textContent = '';
  const who = chat.kind === 'direct' ? chat.name : `${msg.senderName} · ${chatTitle(chat)}`;
  const text = msg.type === 'image' ? 'Photo' : msg.type === 'file' ? 'File: ' + msg.fileName : msg.text;
  b.append(avatar(chat.kind === 'channel' ? chat.groupName : chat.name, chat.kind === 'channel' ? 'g_' + chat.groupId : chat.id, false, chat.kind !== 'direct' ? chat.color : null),
    h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'bt' }, who), h('div', { class: 'bx' }, text)),
    h('span', { style: 'font-size:12px;font-weight:600;color:#A5B4FC;flex-shrink:0' }, 'Open'));
  b.onclick = () => { b.classList.remove('on'); if (S.screen === 'chat') { S.history = ['chats']; } openChat(chat); };
  b.classList.add('on');
  clearTimeout(AL.bannerT);
  AL.bannerT = setTimeout(() => b.classList.remove('on'), 5000);
}

/** Called each time the chat list is refreshed. Alerts for new messages from other people. */
function checkNewMessages(chats) {
  const first = AL.seen === null;
  AL.seen = AL.seen || {};
  chats.forEach((c) => {
    const last = c.last;
    if (!last) return;
    const prev = AL.seen[c.id] || 0;
    AL.seen[c.id] = Math.max(prev, last.id);
    if (first || last.id <= prev || last.sender === S.me.uid) return;
    if (S.screen === 'chat' && S.chat && S.chat.id === c.id) return; // the open chat handles its own sound
    if (!shouldAlert(c.id, last)) return;
    ding(false);
    showBanner(c, last);
  });
  updateTitle();
}
function updateTitle() {
  const n = S.chats.filter((c) => !isMuted(c.id)).reduce((a, c) => a + (c.unread || 0), 0);
  document.title = n ? `(${n}) BansChat` : 'BansChat';
}

/* ---------- mute sheet for one chat ---------- */
function openMuteSheet(chat) {
  const now = muteUntil(chat.id);
  const choices = [['on', 'Sound and vibration on', 0], ['smart', 'Smart mute: only @you, dates, polls, must-read', -2], ['8h', 'Mute for 8 hours', 8 * 3600e3], ['1w', 'Mute for 1 week', 7 * 864e5], ['always', 'Mute always', -1]];
  const current = now === -2 ? 'smart' : now === -1 ? 'always' : now > Date.now() ? (now - Date.now() > 864e5 ? '1w' : '8h') : 'on';
  const p = prefs();
  const sheet = openSheet('Alerts for this chat');
  choices.forEach(([key, label, dur]) => {
    sheet.append(h('button', { class: 'opt', role: 'radio', 'aria-checked': key === current ? 'true' : 'false', 'data-mute': key, onclick: async () => {
      const value = dur < 0 ? dur : dur ? Date.now() + dur : 0;
      const out = await savePrefs({ mutes: { [chat.id]: value } });
      closeSheet();
      toast(out.ok ? (value === -2 ? 'Smart mute on' : value ? 'Chat muted' : 'Alerts on') : out.error);
      refreshBell(); renderChats(); updateTitle();
    } }, h('span', { class: 'radio' + (key === current ? ' on' : '') }), label));
  });
  sheet.append(
    h('div', { class: 'setrow', style: 'border-top:1px solid #ECEEF4;margin-top:6px;padding:12px 4px' },
      h('div', { class: 'grow' }, h('div', { class: 't' }, 'Still alert me for @mentions'), h('div', { class: 's' }, 'Even when a chat is muted')),
      toggleBtn(p.mentions, 'Still alert me for mentions', (v) => savePrefs({ mentions: v }))),
    h('button', { class: 'setrow', style: 'border:0;background:#fff;width:100%;text-align:left;padding:12px 4px', onclick: () => { closeSheet(); openSettings(); } },
      h('div', { class: 'grow' }, h('div', { class: 't' }, 'Quiet hours'), h('div', { class: 's' }, p.quiet.on ? `No sound ${p.quiet.start} to ${p.quiet.end}, every chat` : 'Off')),
      h('span', { style: 'font-size:14px;font-weight:600;color:var(--accent)' }, 'Change')));
}
function refreshBell() {
  if (!S.chat) return;
  const muted = isMuted(S.chat.id) || isSmart(S.chat.id);
  const b = $('bellBtn');
  b.innerHTML = muted ? ICON_BELL_OFF : ICON_BELL;
  b.setAttribute('aria-label', muted ? 'Chat is muted. Change alerts' : 'Alerts for this chat');
}
