/* BansChat - core.js
 * Shared state, small helpers, talking to the back office, moving between screens. */

var BC_VERSION = '2.4.1'; // (named differently from old config.js files on purpose)
const qs = new URLSearchParams(location.search);
if (qs.get('api')) localStorage.setItem('bc_api', qs.get('api'));
const API_URL = localStorage.getItem('bc_api') || API_URL_DEFAULT;

const S = {
  token: localStorage.getItem('bc_token') || '',
  me: JSON.parse(localStorage.getItem('bc_me') || 'null'),
  chats: [], ver: '', online: {}, filter: 'all',
  chat: null, msgs: [], lastId: 0, readBy: 0, pending: [],
  users: [], usersById: {}, groups: [], uver: '',
  timer: null, lastActive: Date.now(), screen: 'login', history: [], tickCount: 0
};
const COLORS = ['#2F3FBF', '#C2410C', '#0F766E', '#7C3AED', '#B45309', '#BE185D'];
const SOFT = [['#E3E7FF', '#1F2B8F'], ['#FFE8D6', '#9A3412'], ['#DCFCE7', '#166534'], ['#FEF3C7', '#92400E'], ['#FCE7F3', '#9D174D'], ['#E0F2FE', '#075985'], ['#EDE9FE', '#5B21B6'], ['#F1F5F9', '#334155']];

/* ---------- small helpers ---------- */
const $ = (id) => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : String(c)); });
  return el;
}
function svg(markup) { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstChild; }
function initials(name) { const p = String(name || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
function hashN(s) { let n = 0; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; }
function avatar(name, key, online, color) {
  const pair = SOFT[hashN(key || name) % SOFT.length];
  const style = color ? `background:${color};color:#fff` : `background:${pair[0]};color:${pair[1]}`;
  return h('div', { class: 'av', style }, initials(name), online ? h('span', { class: 'dot', 'aria-label': 'online' }) : null);
}
function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }
function fmtPhone(p) { p = String(p || ''); return p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : p; }
function fmtTime(ts) { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function dayLabel(ts) {
  const d = new Date(ts), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
function listTime(ts) {
  if (!ts) return '';
  const d = new Date(ts), t = new Date();
  if (d.toDateString() === t.toDateString()) return fmtTime(ts);
  return dayLabel(ts) === 'Yesterday' ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function senderColor(uid) { return ['#B45309', '#0F766E', '#7C3AED', '#BE185D', '#2F3FBF', '#9A3412'][hashN(uid) % 6]; }
/** Who someone is, for showing on screen: never their phone number unless the server allowed it. */
function person(uid) { return S.usersById[uid] || null; }
function personLine(u) {
  if (!u) return '';
  const bits = [];
  if (u.handle) bits.push('@' + u.handle);
  if (u.phone) bits.push(fmtPhone(u.phone));
  return bits.join(' · ');
}
const TICK = (color) => svg(`<span class="tick" style="color:${color}"><svg viewBox="0 0 18 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6.5l3.5 3.5L11 2"/><path d="M8.5 10L17 2"/></svg></span>`);
const CLOCK = () => svg(`<span class="tick" style="color:#8A8F9C"><svg viewBox="0 0 24 24" style="width:13px;height:13px" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-label="sending"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>`);
const ICON_BELL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/></svg>';
const ICON_BELL_OFF = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0110.3-4.2M18 11v5l2 2H4"/><path d="M10 21h4M3 3l18 18"/></svg>';
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function confirmAction(msg) { return window.__autoConfirm ? true : window.confirm(msg); }
function appLink() { return location.origin + location.pathname.replace(/index\.html$/, ''); }

/* ---------- talking to the back office ---------- */
async function api(action, data) {
  if (!API_URL || API_URL.indexOf('PASTE_') === 0) throw new Error('App not set up yet: add the Web app URL in js/config.js.');
  const body = JSON.stringify(Object.assign({ action, token: S.token }, data || {}));
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' });
  } catch (e) { setOffline(true); throw new Error('No connection'); }
  setOffline(false);
  const out = await res.json();
  if (!out.ok && out.error === 'SIGNED_OUT') { signOut(true); throw new Error('Please sign in again.'); }
  return out;
}
function setOffline(on) { $('offline1').classList.toggle('on', on); $('offline2').classList.toggle('on', on); }
function saveMe(me) { if (me) { S.me = me; localStorage.setItem('bc_me', JSON.stringify(me)); } }

/* ---------- phone-side cache: reuse what the phone already has ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('bc_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bc_' + k, JSON.stringify(v)); } catch (e) { /* storage full: skip */ } },
  clear() { Object.keys(localStorage).filter((k) => /^bc_(users|chats|m_)/.test(k)).forEach((k) => localStorage.removeItem(k)); }
};
function setUsers(list, groups, uver) {
  S.users = list; S.groups = groups || []; S.usersById = {};
  S.users.forEach((u) => { S.usersById[u.uid] = u; });
  if (uver !== undefined) S.uver = uver;
}
/** People list: fetched only when it changed on the server (the chat list tells us), otherwise reused. */
async function loadUsers(force) {
  if (!force && S.users.length && S.usersLoadedFor === S.uver) return;
  const out = await api('users');
  if (!out.ok) return;
  setUsers(out.users, out.groups, S.uver);
  S.usersLoadedFor = S.uver;
  store.set('users', { users: S.users, groups: S.groups, uver: S.uver });
}
(function restoreUsers() { const c = store.get('users'); if (c) { setUsers(c.users, c.groups, c.uver); S.usersLoadedFor = c.uver; } })();

/* ---------- private photos and files (fetched through the app, kept in a phone cache) ---------- */
const fileMem = {};
async function fileUrl(fileId, chatId) {
  if (fileMem[fileId]) return fileMem[fileId];
  const key = new Request(location.origin + '/__bc_file/' + encodeURIComponent(fileId));
  let blob = null;
  try { const c = await caches.open('bc-files'); const hit = await c.match(key); if (hit) blob = await hit.blob(); } catch (e) { /* no cache */ }
  if (!blob) {
    const out = await api('file', { fileId, chatId });
    if (!out.ok) throw new Error(out.error || 'File not found');
    const bin = atob(out.data); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    blob = new Blob([arr], { type: out.mime });
    try { const c = await caches.open('bc-files'); await c.put(key, new Response(blob)); } catch (e) { /* no cache */ }
  }
  fileMem[fileId] = URL.createObjectURL(blob);
  return fileMem[fileId];
}

/* ---------- moving between screens ---------- */
function show(name, push = true) {
  if (push && S.screen && S.screen !== name && !['login', 'profile'].includes(S.screen)) { S.history.push(S.screen); history.pushState({ s: name }, ''); }
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
  $('s-' + name).classList.add('on');
  S.screen = name;
  if (typeof bellListen === 'function') bellListen();
  schedule(0);
}
function back() {
  closeSheet();
  if (S.screen === 'chat' && typeof leaveThreadIfOpen === 'function' && leaveThreadIfOpen()) { S.history.pop(); return; }
  const prev = S.history.pop() || 'chats';
  if (S.screen === 'chat') S.chat = null;
  show(prev, false);
  if (prev === 'chats') loadChats().catch(() => {});
}
function goBack() { if (S.history.length) history.back(); else back(); }
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', goBack));
window.addEventListener('popstate', () => {
  if ($('sheetHost').firstChild) { closeSheet(); history.pushState({}, ''); return; }
  if (S.screen !== 'chats' && S.screen !== 'login') back();
});

/* ---------- bottom sheets ---------- */
function openSheet(title, ...content) {
  closeSheet();
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title }, h('span', { class: 'grab' }), h('h2', null, title), ...content);
  const bg = h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) closeSheet(); } }, sheet);
  $('sheetHost').append(bg);
  return sheet;
}
function closeSheet() { $('sheetHost').textContent = ''; }
function toggleBtn(on, label, onchange) {
  const b = h('button', { type: 'button', class: 'toggle', 'aria-pressed': on ? 'true' : 'false', 'aria-label': label });
  b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v ? 'true' : 'false'); onchange(v); });
  return b;
}

/** The box shown after inviting someone: their code, and buttons to send it. */
function codeShareBox(user, code, phone, groupName) {
  const first = (user.name || '').split(' ')[0];
  const msg = `Hi ${first}, join me on BansChat: ${appLink()}\nYour invite code: ${code}\nSign in with your phone number and this code, then pick a 4-digit PIN.`;
  const wa = phone ? `https://wa.me/1${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  const box = h('div', { style: 'background:#F0FDF4;border:1px solid #BBF7D0;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px' },
    h('div', { style: 'font-size:15px;font-weight:600;color:#166534', id: 'invDoneTitle' }, `${first} is invited` + (groupName ? ` to ${groupName}` : '')),
    h('div', { style: 'font-size:13px;color:#14532D' }, 'Their invite code (works for 14 days):'),
    h('div', { class: 'codebox', id: 'invCode' }, code),
    h('a', { class: 'btn', id: 'invWa', href: wa, target: '_blank', rel: 'noopener', style: 'background:#16A34A;display:flex;align-items:center;justify-content:center;text-decoration:none;height:48px' }, 'Send on WhatsApp'),
    phone ? h('a', { class: 'btn ghost', id: 'invSms', href: `sms:+1${phone}?body=${encodeURIComponent(msg)}`, style: 'display:flex;align-items:center;justify-content:center;text-decoration:none;height:48px' }, 'Send a text message') : null,
    navigator.share ? h('button', { class: 'btn ghost', type: 'button', style: 'height:44px', onclick: () => navigator.share({ text: msg }).catch(() => {}) }, 'Share another way') : null);
  return box;
}
