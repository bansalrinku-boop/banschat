/* BansChat - settings.js
 * Your profile (name, @tag, who sees your number), language, alert settings, sign out. */

$('settingsBtn').addEventListener('click', openSettings);
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

function openSettings() {
  const body = $('settingsBody'); body.textContent = '';
  const me = S.me, p = prefs();
  const card = (...rows) => h('div', { class: 'card' }, ...rows);
  const row = (title, sub, control) => h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', { class: 't' }, title), sub ? h('div', { class: 's' }, sub) : null), control);

  body.append(card(h('div', { class: 'line' }, avatar(me.name, me.uid),
    h('div', { class: 'grow' }, h('div', { class: 't', id: 'meName' }, me.name), h('div', { class: 's', id: 'mePhone' }, '@' + me.handle + ' · ' + fmtPhone(me.phone) + (me.role === 'admin' ? ' · Admin' : ''))),
    h('button', { class: 'small', id: 'editProfile', onclick: () => { S.history.push('settings'); openProfileSetup(); } }, 'Edit'))));

  body.append(h('div', { class: 'sect' }, 'PRIVACY'), card(
    row('Show my number to my groups', me.showNumber ? 'On: people in your groups see it' : 'Off: only admins can see it',
      toggleBtn(me.showNumber, 'Show my number to my groups', async (v) => { const o = await api('setProfile', { showNumber: v }); if (o.ok) { saveMe(o.me); toast('Saved'); openSettings(); } }))));

  body.append(h('div', { class: 'sect' }, 'ALERTS WHILE THE APP IS OPEN'), card(
    row('Sound', null, toggleBtn(p.sound, 'Sound', (v) => savePrefs({ sound: v }))),
    row('Vibrate', null, toggleBtn(p.vibrate, 'Vibrate', (v) => savePrefs({ vibrate: v }))),
    row('@mentions in muted chats', 'Still alert me when someone types my @tag', toggleBtn(p.mentions, '@mentions in muted chats', (v) => savePrefs({ mentions: v }))),
    row('Quiet hours', 'No sound or vibration at these times', toggleBtn(p.quiet.on, 'Quiet hours', (v) => savePrefs({ quiet: Object.assign({}, p.quiet, { on: v }) }).then(openSettings))),
    p.quiet.on ? h('div', { class: 'setrow' },
      h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:14px' }, 'From', h('input', { type: 'time', class: 'timein', id: 'qStart', value: p.quiet.start })),
      h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:14px' }, 'to', h('input', { type: 'time', class: 'timein', id: 'qEnd', value: p.quiet.end })),
      h('button', { class: 'small', onclick: async () => { const o = await savePrefs({ quiet: { on: true, start: $('qStart').value, end: $('qEnd').value } }); toast(o.ok ? 'Quiet hours saved' : o.error); } }, 'Save')) : null,
    h('div', { class: 'setrow s' }, 'Alerts when the app is closed are coming in a later update.')));

  body.append(h('div', { class: 'sect' }, 'READING LANGUAGE'));
  const seg = h('div', { class: 'seg', id: 'langSeg' });
  [['en', 'English'], ['hi', 'हिंदी'], ['pa', 'ਪੰਜਾਬੀ']].forEach(([l, label]) => seg.append(h('button', { 'data-l': l, class: (me.lang || 'en') === l ? 'on' : '', onclick: async () => {
    me.lang = l; saveMe(me); seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.l === l));
    try { await api('setLang', { lang: l }); toast('Saved'); } catch (e) { toast(e.message); }
  } }, label)));
  body.append(seg, h('div', { class: 'note' }, 'Auto-translate arrives in a later update. Your choice is saved now.'));

  if (installEvt) body.append(h('button', { class: 'btn ghost', onclick: async () => { installEvt.prompt(); installEvt = null; openSettings(); } }, 'Add BansChat to home screen'));
  body.append(h('button', { class: 'btn danger', id: 'logoutBtn', onclick: () => signOut(false) }, 'Sign out'),
    h('div', { style: 'text-align:center;font-size:12px;color:var(--muted)' }, 'BansChat ' + APP_VERSION));
  if (S.screen !== 'settings') show('settings');
}
