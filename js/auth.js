/* BansChat - auth.js
 * Sign in (phone + PIN, plus the invite code the first time), name tag screen, sign out. */

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('loginBtn'); btn.disabled = true; $('loginErr').textContent = '';
  try {
    const out = await api('login', { phone: $('phone').value, pin: $('pin').value, code: $('code').value });
    if (!out.ok) {
      $('loginErr').textContent = out.error;
      if (out.needCode) showCodeField();
      return;
    }
    S.token = out.token; localStorage.setItem('bc_token', S.token); saveMe(out.me);
    $('pin').value = ''; $('code').value = '';
    if (out.firstTime) { openProfileSetup(); return; }
    enterApp();
  } catch (err) { $('loginErr').textContent = err.message; }
  finally { btn.disabled = false; }
});
function showCodeField() {
  $('codeWrap').hidden = false;
  $('pinLabel').textContent = 'Pick a 4-digit PIN';
  $('pin').setAttribute('autocomplete', 'new-password');
  $('loginBtn').textContent = 'Continue';
  $('loginNote').hidden = true;
  if (!$('code').value) $('code').focus();
}

/* ---------- first-time name tag ---------- */
let handleTimer;
function openProfileSetup() {
  $('pfName').value = S.me.name || '';
  $('pfHandle').value = S.me.handle || '';
  $('pfShow').setAttribute('aria-pressed', S.me.showNumber ? 'true' : 'false');
  $('pfErr').textContent = '';
  show('profile', false);
  checkHandleSoon();
}
$('pfShow').addEventListener('click', () => {
  const b = $('pfShow'); b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
});
$('pfHandle').addEventListener('input', () => {
  const v = $('pfHandle').value.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (v !== $('pfHandle').value) $('pfHandle').value = v;
  checkHandleSoon();
});
function checkHandleSoon() {
  clearTimeout(handleTimer);
  $('pfHandleState').textContent = '';
  handleTimer = setTimeout(async () => {
    const out = await api('checkHandle', { handle: $('pfHandle').value }).catch(() => null);
    if (!out) return;
    const el = $('pfHandleState');
    el.className = out.available ? 'handle-ok' : 'handle-bad';
    el.textContent = out.available ? '✓ Available' : 'Taken';
    if (!out.available) $('pfErr').textContent = out.reason; else $('pfErr').textContent = '';
  }, 400);
}
$('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = await api('setProfile', { name: $('pfName').value, handle: $('pfHandle').value, showNumber: $('pfShow').getAttribute('aria-pressed') === 'true' });
  if (!out.ok) { $('pfErr').textContent = out.error; return; }
  saveMe(out.me);
  toast('Welcome to BansChat! Remember your PIN.');
  enterApp();
});

function signOut(silent) {
  if (!silent && S.token) api('logout').catch(() => {});
  S.token = ''; S.me = null; S.chats = []; S.ver = ''; S.history = []; AL.seen = null; S.users = []; S.usersById = {};
  localStorage.removeItem('bc_token'); localStorage.removeItem('bc_me'); store.clear();
  $('codeWrap').hidden = true; $('pinLabel').textContent = '4-digit PIN'; $('loginBtn').textContent = 'Sign in'; $('loginNote').hidden = false;
  document.title = 'BansChat';
  show('login', false);
}

async function enterApp() {
  $('adminBtn').hidden = S.me.role !== 'admin';
  S.history = [];
  const cached = store.get('chats');
  if (cached && !S.chats.length) S.chats = cached.chats; // show the last list instantly, then refresh
  show('chats', false);
  renderChats();
  api('me').then((o) => { if (o.ok) { saveMe(o.me); S.canMakeGroups = o.canMakeGroups; if (S.screen === 'new') renderUsers(); $('adminBtn').hidden = S.me.role !== 'admin'; } }).catch(() => {});
  loadUsers().catch(() => {});
  // Alerts when closed: one small check per app start; Firebase code loads only if alerts are on.
  pushConfig().then(() => { if (S.screen === 'chats') renderChats(); refreshPush(); bellStart().then((ok) => { if (ok) bellListen(); }); }).catch(() => {});
  const tz = new Date().getTimezoneOffset();
  if (prefs().tz !== tz) savePrefs({ tz }).catch(() => {}); // so quiet hours work on alerts too
}
