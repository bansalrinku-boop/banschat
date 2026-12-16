/* BansChat - main.js
 * Checking for new messages, and starting the app. */

// Checks every 2.5 s in an active chat, slower when idle, paused when the app is hidden.
function interval() {
  const idle = Date.now() - S.lastActive;
  // With the instant doorbell on, the bell does the work; a slow check stays as a safety net.
  if (typeof bell !== 'undefined' && bell.on) return S.screen === 'chat' ? (idle < 300000 ? 15000 : 30000) : 30000;
  if (S.screen === 'chat') return idle < 60000 ? 2500 : idle < 300000 ? 8000 : 20000;
  if (S.screen === 'chats') return idle < 300000 ? 4000 : 20000;
  return 10000;
}
function schedule(ms) {
  clearTimeout(S.timer);
  if (!S.token || document.hidden || ['login', 'profile'].includes(S.screen)) return;
  S.timer = setTimeout(tick, ms === undefined ? interval() : ms);
}
let busy = false;
async function tick() {
  if (busy) { schedule(); return; }
  busy = true;
  try {
    S.tickCount++;
    if (S.screen === 'chat') {
      await loadMessages();
      if (S.tickCount % 3 === 0) await loadChats(); // notice messages in OTHER chats (banner)
    } else {
      await loadChats();
    }
  } catch (e) { /* offline banner already shown */ }
  busy = false;
  schedule();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { S.lastActive = Date.now(); schedule(0); } else clearTimeout(S.timer); });
['touchstart', 'scroll', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
  const was = Date.now() - S.lastActive > 60000; S.lastActive = Date.now(); if (was) schedule(0);
}, { passive: true, capture: true }));

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (S.token && S.me && S.me.uid) enterApp();
else if (S.token) {
  // Signed in on an older version: fetch the new account details, no need to sign in again.
  api('me').then((o) => { if (o.ok) { saveMe(o.me); enterApp(); } else signOut(true); }).catch(() => show('login', false));
} else show('login', false);
