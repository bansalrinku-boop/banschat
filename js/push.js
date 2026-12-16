/* BansChat - push.js  (Round 2, part 2)
 * Alerts when the app is closed (Firebase Cloud Messaging).
 * The Firebase code (about 100 KB) is only downloaded when someone turns alerts on,
 * and the phone's alert address is re-checked at most once a day. */

const FB_VER = '10.14.1';
function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s);
  });
}
function pushSupported() { return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window && location.protocol === 'https:' || window.__fakePush; }
async function pushConfig() {
  if (S.pushCfg) return S.pushCfg;
  const o = await api('pushConfig');
  if (o.ok) S.pushCfg = o;
  return o;
}
async function fcmToken(cfg) {
  if (window.__fakePush) return window.__fakePush.token;
  await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app-compat.js`);
  await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-messaging-compat.js`);
  if (!firebase.apps.length) firebase.initializeApp(cfg.web);
  const reg = await navigator.serviceWorker.ready;
  return firebase.messaging().getToken({ vapidKey: cfg.vapid, serviceWorkerRegistration: reg });
}
function permission() { return window.__fakePush ? window.__fakePush.permission : Notification.permission; }

/** 'unsupported' | 'blocked' | 'on' | 'off' */
function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (permission() === 'denied') return 'blocked';
  return store.get('push') && permission() === 'granted' ? 'on' : 'off';
}

async function enablePush() {
  if (!pushSupported()) { toast('This phone/browser can\'t get alerts. On Android use Chrome; on iPhone add BansChat to the home screen first.'); return false; }
  const cfg = await pushConfig();
  if (!cfg.ready) { toast('Alerts are not set up yet. Ask the admin.'); return false; }
  const perm = window.__fakePush ? window.__fakePush.permission : await Notification.requestPermission();
  if (perm !== 'granted') { toast('Alerts are blocked. Allow notifications for this site in Chrome settings.'); return false; }
  try {
    const token = await fcmToken(cfg);
    const o = await api('registerPush', { device: token, ua: navigator.userAgent.includes('Android') ? 'Android' : navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Computer' });
    if (!o.ok) throw new Error(o.error);
    store.set('push', { token, day: new Date().toDateString() });
    toast('Alerts on. You\'ll get them even when BansChat is closed.');
    return true;
  } catch (e) { toast('Could not turn on alerts: ' + e.message); return false; }
}
async function disablePush() {
  const p = store.get('push');
  if (p) api('unregisterPush', { device: p.token }).catch(() => {});
  store.set('push', null);
  toast('Alerts when closed: off');
}
/** Once a day: make sure the phone's alert address is still the same (Firebase changes it now and then). */
async function refreshPush() {
  if (pushState() !== 'on') return;
  const p = store.get('push'), day = new Date().toDateString();
  if (p.day === day) return;
  try {
    const cfg = await pushConfig(); if (!cfg.ready) return;
    const token = await fcmToken(cfg);
    if (token !== p.token) await api('registerPush', { device: token });
    store.set('push', { token, day });
  } catch (e) { /* try again tomorrow */ }
}

/** A one-time card at the top of the chat list inviting people to turn alerts on. */
function pushCard() {
  if (pushState() !== 'off' || store.get('pushAsked') || !S.pushCfg || !S.pushCfg.ready) return null;
  const card = h('div', { class: 'askcard', id: 'pushCard' },
    h('div', { style: 'font-size:22px' }, '🔔'),
    h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 't' }, 'Get alerts when BansChat is closed'), h('div', { class: 's' }, 'So you never miss a message.')),
    h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
      h('button', { class: 'small primary', id: 'pushOn', onclick: async () => { store.set('pushAsked', 1); await enablePush(); renderChats(); } }, 'Turn on'),
      h('button', { class: 'small', onclick: () => { store.set('pushAsked', 1); renderChats(); } }, 'Not now')));
  return card;
}

/* ---------- opening a chat from an alert ---------- */
function openChatById(id) {
  if (!id) return false;
  const base = id.split('>')[0];
  const c = S.chats.find((x) => x.id === base);
  if (!c) return false;
  if (S.screen === 'chat') { S.history = ['chats']; }
  openChat(c);
  return true;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.open !== undefined) { if (!openChatById(e.data.open)) S.openAfterLoad = e.data.open; } });
if (qs.get('chat')) S.openAfterLoad = qs.get('chat');
