/* على الهوا — app logic */
try {
} catch {}

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const fmtTime = t => {
  const d = new Date(t);
  if (!d || isNaN(d.getTime())) return '';
  const now = new Date();
  const o = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' };
  if (d.getFullYear() !== now.getFullYear()) o.year = 'numeric';
  try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', o).format(d); } catch { return ''; }
};
let session = JSON.parse(localStorage.getItem('alhawa') || 'null');
let roomId = null, lk = null, isHost = false, roomMeta = null, hbTimer = null;
let roundTimer = null, watchTimer = null, chatTimer = null, giftTimer = null, lastGiftId = null, giftCatalog = [], selectedGift = null;
let entryPrice = 0, selectedPkg = null, shotData = null, topupPaused = true, battleTarget = null, battleTimer = null, backTarget = 'home', curScreen = 'home';

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2800); }

let netFails = 0, netDown = false;
function netBar(mode, text) {
  const bar = $('#netbar');
  if (!bar) return;
  if (!mode) { bar.hidden = true; netDown = false; return; }
  bar.hidden = false;
  bar.classList.toggle('off', mode === 'off');
  $('#netText').textContent = text;
}
function noteOk() {
  netFails = 0;
  if (netDown) { netDown = false; netBar(null); resync(); }
}
function noteFail() {
  netFails++;
  if (netFails >= 2 && !netDown) {
    netDown = true;
    netBar('weak', roomId ? 'النت ضعيف — بنحاول نرجع للبث' : 'النت ضعيف — بنحاول نوصل');
  }
}
let expiredAt = 0;
function sessionExpired() {
  if (Date.now() - expiredAt < 6000) return;
  expiredAt = Date.now();
  try { localStorage.removeItem('alhawa'); } catch {}
  session = null;
  if (typeof leaveRoom === 'function' && curScreen === 'room') { try { leaveRoom(); } catch {} }
  show('login');
  toast('جلستك انتهت — ادخل باسمك تاني');
}
/* report a broken screen to the owner's log instead of leaving him blind: capped per page so it never floods */
let clientErrSent = 0;
function reportClientError(msg, where) {
  if (clientErrSent >= 3) return;
  clientErrSent++;
  try { api('/api/client-error', { method: 'POST', body: JSON.stringify({ msg: String(msg || '').slice(0, 180), where: String(where || '').slice(0, 100) }) }).catch(() => {}); } catch {}
}
window.addEventListener('error', e => reportClientError(e.message, location.pathname + ':' + (e.lineno || 0)));
window.addEventListener('unhandledrejection', e => reportClientError((e.reason && e.reason.message) || e.reason, location.pathname));
let busyToastAt = 0;
function storageBusy() {
  if (Date.now() - busyToastAt < 9000) return;
  busyToastAt = Date.now();
  toast('الخدمة مشغولة دلوقتي — جرّب كمان شوية');
}
async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, { cache: 'no-store', ...opts, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session.token } : {}), ...(opts.headers || {}) } });
  } catch (e) {
    noteFail();
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === 'storage_busy' || res.status === 503) storageBusy();
    if (res.status === 401 && session) sessionExpired();
    throw new Error(data.error || res.status);
  }
  noteOk();
  return data;
}

/* ---------- reconnect ---------- */
let rejoinTries = 0, rejoinTimer = null;
async function resync() {
  if (!roomId) {
    if (curScreen === 'home') loadRooms();
    else if (curScreen === 'explore') loadExplore();
    return;
  }
  loadChat(); pollRound(); pollGifts();
  if (!lk || lk.state === 'disconnected') reconnectRoom();
}
async function reconnectRoom() {
  if (!roomId || isHost) return;
  if (rejoinTimer) return;
  rejoinTries = 0;
  const attempt = async () => {
    if (!roomId) { rejoinTimer = null; return; }
    if (!navigator.onLine) { netBar('off', 'مفيش نت — بنحاول نرجع للبث'); rejoinTimer = setTimeout(attempt, 4000); return; }
    netBar('weak', 'بنحاول نرجع للبث… (' + (rejoinTries + 1) + '/5)');
    try {
      const chk = await api('/api/rooms/' + roomId);
      if (chk?.room?.ended) { netBar('off', 'البث ده خلص'); rejoinTimer = null; showStreamEnded(); return; }
    } catch {}
    const ok = await connectLive(roomId, false);
    rejoinTries++;
    if (ok) { rejoinTries = 0; rejoinTimer = null; netBar(null); toast('رجعنا للبث'); loadChat(); return; }
    if (rejoinTries >= 5) {
      rejoinTimer = null;
      netBar('off', 'مش قادرين نرجع للبث — اتأكد من النت');
      return;
    }
    rejoinTimer = setTimeout(attempt, Math.min(15000, 2000 * rejoinTries));
  };
  rejoinTimer = setTimeout(attempt, 1500);
}
window.addEventListener('online', () => { netBar(null); rejoinTries = 0; if (rejoinTimer) { clearTimeout(rejoinTimer); rejoinTimer = null; } resync(); });
window.addEventListener('offline', () => netBar('off', 'مفيش نت — بنحاول نرجع'));
if ($('#netRetry')) $('#netRetry').onclick = () => { if (rejoinTimer) { clearTimeout(rejoinTimer); rejoinTimer = null; } rejoinTries = 0; netBar('weak', 'بنحاول نرجع…'); resync(); if (roomId && !isHost) reconnectRoom(); };

/* ---------- icons ---------- */
function giftArt2(id, size) {
  if (id === 'pyramids') {
    return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none">
      <path d="M24 6 45 40H3z" fill="#F0B24A"/><path d="M24 6 33 40H15z" fill="#FFD47A"/>
      <path d="M24 6 45 40H24z" fill="#D9942F"/><path d="M3 40h42v3H3z" fill="#FFE0A3"/>
      <circle cx="35" cy="14" r="3" fill="#FFF3D0"/></svg>`;
  }
  return (typeof giftArt === 'function') ? giftArt(id, size) : '';
}
const avin = (name, size) => `<div class="avin" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc((name || '؟').trim().charAt(0))}</div>`;

/* ---------- navigation ---------- */

/* the stream keeps running while the host walks around the app: always one tap back to it */
function paintLiveBack() {
  const bar = $('#liveBackBar');
  if (!bar) return;
  const live = window.__liveRoomId;
  bar.style.display = live ? 'flex' : 'none';
  if (live) bar.onclick = () => enterRoom(live, true);
}

function show(name, opts = {}) {
  if (name !== 'room') { /* leaving room handled explicitly */ }
  if (opts.back) backTarget = curScreen;
  curScreen = name;
  $$('.scr').forEach(el => el.classList.toggle('on', el.id === 's-' + name));
  /* a stream in landscape uses the whole screen, not the 520px phone column */
  document.body.classList.toggle('room-on', name === 'room');
  if (name === 'home') { loadRooms(); refreshNotifDot(); paintLiveBack(); }
  if (name === 'explore') loadExplore();
  if (name === 'clips') loadClips();
  if (name === 'settings') loadPrefs();
  if (name === 'tournament') loadTournament();
  if (name === 'wallet') loadWallet();
  if (name === 'profile') loadProfile();
  if (name === 'golive') startPreview();
  if (name === 'notif') loadNotif();
  if (name === 'settings') { $('#setName').textContent = session?.user?.name || '—'; pushState(); }
  if (name === 'earnings') loadEarnings();
  if (name === 'top') loadTop();
  if (name === 'login') paintLoginCard();
  window.scrollTo(0, 0);
  const scr = $('#s-' + name); if (scr) scr.scrollTop = 0;
}
$$('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go, { back: true }));
$$('[data-back]').forEach(b => b.onclick = () => show(backTarget || 'home'));

/* a device opened through the camera link goes straight into camera mode */
const camParam = new URLSearchParams(location.search).get('cam');
if (camParam) { setTimeout(() => startCameraMode(camParam), 60); }

/* ---------- auth: email + password, with a one-time migration for accounts made before passwords ---------- */
let authMode = 'login';      // login | signup | migrate
function authClearFields() {
  ['#emailInput', '#pwInput', '#pinInput'].forEach(sel => { const el = $(sel); if (el) el.value = ''; });
  const m = $('#authMsg'); if (m) { m.textContent = ''; m.style.display = 'none'; }
}
function authPaint() {
  const login = authMode === 'login', signup = authMode === 'signup', mig = authMode === 'migrate';
  $('#tabLogin').classList.toggle('on', login);
  $('#tabSignup').classList.toggle('on', signup);
  $('#emailField').style.display = (signup || mig) ? '' : 'none';
  $('#pinField').style.display = mig ? '' : 'none';
  $('#authTitle').textContent = mig ? 'حوّل حسابك' : (signup ? 'اعمل حساب جديد' : 'ادخل على حسابك');
  $('#authSub').textContent = mig
    ? 'حسابك قديم ومحفوظ بكل حاجاته. دخّل الـPIN مرة أخيرة وحط إيميل وكلمة سر، وبياناتك وأرصدتك زي ما هي.'
    : (signup ? 'الاسم بيظهر للناس، والإيميل بيخصك إنت بس.' : 'اسمك أو إيميلك، وكلمة السر.');
  $('#loginBtn').firstChild.textContent = mig ? 'حوّل الحساب' : (signup ? 'اعمل الحساب' : 'دخول');
  const m = $('#authMsg'); if (m) m.style.display = 'none';
  if ($('#nameInput')) $('#nameInput').placeholder = authMode === 'login' ? 'اسمك أو إيميلك' : 'اسمك';
  if ($('#pwInput')) $('#pwInput').placeholder = authMode === 'signup' ? 'كلمة السر — ٨ حروف على الأقل' : 'كلمة السر';
}
function authSay(msg, bad) {
  const m = $('#authMsg'); if (!m) return;
  m.style.display = ''; m.textContent = msg; m.style.color = bad ? '#FF9AAE' : '#B9C9EA';
}
document.addEventListener('click', e => {
  const hit = e.target && e.target.closest ? e.target.closest('[data-go-top]') : null;
  if (!hit) return;
  const strip = $('#supStrip');
  if (strip) { strip.setAttribute('aria-expanded', 'false'); const b = $('#supList'); if (b) b.hidden = true; }
  show('top', { back: true });
});
$('#tabLogin').onclick = () => { authMode = 'login'; authClearFields(); authPaint(); };
$('#tabSignup').onclick = () => { authMode = 'signup'; authClearFields(); authPaint(); };

const AUTH_ERRORS = {
  name_required: 'اكتب اسم من حرفين على الأقل',
  name_taken: 'الاسم ده محجوز — جرّب اسم تاني',
  email_invalid: 'الإيميل مش مظبوط',
  email_taken: 'الإيميل ده عليه حساب بالفعل — سجّل دخول بيه',
  password_short: 'كلمة السر لازم ٨ حروف أو أكتر',
  bad_password: 'كلمة السر غلط',
  no_account: 'مفيش حساب بالاسم أو الإيميل ده',
  pin_required: 'اكتب الـPIN القديم ٤ أرقام',
  bad_pin: 'الـPIN مش مظبوط',
  banned: 'الحساب محظور',
  already_migrated: 'الحساب ده بقى بباسورد خلاص — سجّل دخول بيه'
};
async function login() {
  const name = $('#nameInput').value.trim();
  const email = (($('#emailInput') && $('#emailInput').value) || '').trim();
  const pw = (($('#pwInput') && $('#pwInput').value) || '');
  const pin = (($('#pinInput') && $('#pinInput').value) || '').replace(/\D/g, '');
  if (name.length < 2) return authSay('اكتب اسمك الأول', true);
  if (authMode !== 'login' && !email) return authSay('اكتب إيميلك', true);
  if (pw.length < 8) return authSay('كلمة السر لازم ٨ حروف أو أكتر', true);
  const btn = $('#loginBtn'); btn.style.pointerEvents = 'none';
  try {
    const path = authMode === 'signup' ? '/api/auth/signup' : (authMode === 'migrate' ? '/api/auth/migrate' : '/api/auth/login');
    const body = authMode === 'signup' ? { name, email, password: pw }
      : authMode === 'migrate' ? { name, pin, email, password: pw }
      : { login: name, password: pw };
    const d = await api(path, { method: 'POST', body: JSON.stringify(body) });
    session = { token: d.token, user: d.user };
    localStorage.setItem('alhawa', JSON.stringify(session));
    if ($('#pwInput')) $('#pwInput').value = '';
    if ($('#pinInput')) $('#pinInput').value = '';
    paintUser(); show('home');
    if (d.migrated) toast('حسابك اتحوّل — بياناتك كلها زي ما هي');
    else if (authMode === 'signup') toast('أهلاً بيك في على الهوا');
  } catch (e) {
    const m = e.message || '';
    if (m === 'legacy_account') { authMode = 'migrate'; authPaint(); return authSay('الحساب ده قديم — دخّل الـPIN بتاعك وحط إيميل وكلمة سر عشان تكمّل', false); }
    authSay(AUTH_ERRORS[m] || 'حصل خطأ، جرّب تاني', true);
  } finally { btn.style.pointerEvents = ''; }
}
authPaint();
$('#loginBtn').onclick = login;
/* the card at the bottom of the login screen follows the real live state, never a fake LIVE badge */
async function paintLoginCard() {
  const t = $('#loginCardTitle'); if (!t) return;
  let list = [];
  try { const d = await api('/api/rooms'); list = (d.rooms || []).filter(r => !r.endedAt); } catch { return; }
  if (!list.length) return;
  t.textContent = list.length === 1 ? 'فيه بث شغال دلوقتي — ادخل شوفه' : list.length + ' بثوث شغالة دلوقتي';
  if ($('#loginCardSub')) $('#loginCardSub').textContent = 'ادخل باسمك وهتلاقيهم في الرئيسية';
  if ($('#loginLive')) $('#loginLive').style.display = '';
  if ($('#loginAvs')) {
    $('#loginAvs').style.display = '';
    $('#loginAvs').innerHTML = list.slice(0, 3).map(r => avin(r.hostName || '؟', 26)).join('');
  }
}
paintLoginCard();
/* change the display name (name-only login, so the name is the identity) */
if ($('#nameRow')) $('#nameRow').onclick = () => {
  const box = $('#nameEdit');
  const open = box.style.display === 'none';
  box.style.display = open ? 'block' : 'none';
  if (open && $('#newName')) { $('#newName').value = session?.user?.name || ''; $('#newName').focus(); }
};
if ($('#saveName')) $('#saveName').onclick = async () => {
  const name = ($('#newName').value || '').trim();
  if (name.length < 2) return toast('اكتب اسم من حرفين على الأقل');
  if (name === (session?.user?.name || '')) return toast('ده اسمك الحالي');
  const btn = $('#saveName'), label = btn.textContent;
  btn.textContent = 'بيحفظ…'; btn.style.opacity = '.6';
  try {
    const d = await api('/api/name', { method: 'POST', body: JSON.stringify({ name }) });
    if (session) { session.user = { ...session.user, name: d.name }; try { localStorage.setItem('alhawa', JSON.stringify(session)); } catch {} }
    if ($('#setName')) $('#setName').textContent = d.name;
    $('#nameEdit').style.display = 'none';
    toast('الاسم اتغيّر');
  } catch (e) {
    toast(e.message === 'name_taken' ? 'الاسم ده مستخدم — جرّب غيره' : 'مش قادر أغيّر الاسم — جرّب تاني');
  } finally { btn.textContent = label; btn.style.opacity = ''; }
};

$('#nameInput').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
['#pwInput', '#emailInput', '#pinInput'].forEach(sel => { const el = $(sel); if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') login(); }); });

function paintUser() {
  const u = session?.user; if (!u) return;
  $('#coinCount').textContent = u.coins ?? 0;
  $('#wBal').textContent = u.coins ?? 0;
  $('#sheetCoins').textContent = u.coins ?? 0;
  $('#profCoins').textContent = (u.coins ?? 0) + ' كوين';
}
function setCoins(n) { if (session) { session.user.coins = n; localStorage.setItem('alhawa', JSON.stringify(session)); paintUser(); } }

function logout() {
  localStorage.removeItem('alhawa'); session = null;
  $('#nameInput').value = ''; authClearFields(); authPaint(); show('login');
}
$('#logoutBtn').onclick = logout; $('#logoutBtn2').onclick = logout;

/* ---------- home ---------- */
function bindGo(scope) { (scope || document).querySelectorAll('[data-go]').forEach(b => { if (!b._b) { b._b = 1; b.onclick = () => show(b.dataset.go, { back: true }); } }); }
/* every card gets a drawn poster: brand gradient, big host letter, faint category behind it */
function posterClass(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 5;
  return 'p' + (h + 1);
}
function posterArt(r, size, markSize) {
  return `<div class="catmark" style="font-size:${markSize || 44}px">${esc(r.category || 'بث')}</div>
    <div class="poster-av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc((r.hostName || '؟').trim().charAt(0))}</div>`;
}



/* ---------- bottom sheet: rises from the bottom, closes by dragging down or tapping outside ---------- */
function openSheet(title, html, bind) {
  const w = $('#shw'); if (!w) return;
  $('#sht').textContent = title || '';
  $('#shc').innerHTML = html || '';
  w.classList.add('on'); w.setAttribute('aria-hidden', 'false');
  document.documentElement.classList.add('sheetopen');
  if (bind) bind($('#shc'));
}
function closeSheet() {
  const w = $('#shw'); if (!w) return;
  w.classList.remove('on'); w.setAttribute('aria-hidden', 'true');
  document.documentElement.classList.remove('sheetopen');
  if (window.__sheetBack) { try { window.__sheetBack(); } catch {} window.__sheetBack = null; }
}
if ($('#shw')) {
  $('#shw').onclick = e => { if (e.target.id === 'shw') closeSheet(); };
  $('#shx').onclick = closeSheet;
  (function () {
    const g = $('#shg'), b = $('#shb');
    if (!g || !b) return;
    let y0 = 0, dy = 0, drag = false;
    const start = e => { drag = true; y0 = (e.touches ? e.touches[0].clientY : e.clientY); dy = 0; b.style.transition = 'none'; };
    const move = e => { if (!drag) return; const y = (e.touches ? e.touches[0].clientY : e.clientY); dy = Math.max(0, y - y0); b.style.transform = 'translateY(' + dy + 'px)'; };
    const end = () => { if (!drag) return; drag = false; b.style.transition = ''; b.style.transform = ''; if (dy > 90) closeSheet(); };
    g.addEventListener('touchstart', start, { passive: true });
    g.addEventListener('touchmove', move, { passive: true });
    g.addEventListener('touchend', end);
    g.addEventListener('mousedown', start);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
  })();
}

/* ---------- pull to refresh on the home feed ---------- */
(function () {
  const scr = $('#s-home'), ptr = $('#ptr');
  if (!scr || !ptr) return;
  let y0 = 0, pulling = false, dist = 0, busy = false;
  scr.addEventListener('touchstart', e => {
    if (busy || scr.scrollTop > 0) return;
    y0 = e.touches[0].clientY; pulling = true; dist = 0;
  }, { passive: true });
  scr.addEventListener('touchmove', e => {
    if (!pulling || busy) return;
    dist = e.touches[0].clientY - y0;
    if (dist > 8 && scr.scrollTop <= 0) { ptr.classList.add('on'); ptr.classList.toggle('ready', dist > 64); }
  }, { passive: true });
  scr.addEventListener('touchend', async () => {
    if (!pulling) return;
    pulling = false;
    const go = dist > 64 && !busy;
    ptr.classList.remove('ready');
    if (!go) { ptr.classList.remove('on'); return; }
    busy = true; ptr.classList.add('busy');
    try { await loadRooms(); } catch {}
    busy = false; ptr.classList.remove('busy', 'on');
  });
})();

/* ---------- home v2: real stream stills, big type, no boxes ---------- */
function thumbUrl(r) { return r && r.thumbAt ? ('/api/rooms/' + r.id + '/thumb?v=' + r.thumbAt) : ''; }
const CAT_ICON = { 'ألعاب': 'i-play', 'موسيقى': 'i-wave', 'دردشة': 'i-users', 'طبخ': 'i-fire', 'ترفيه': 'i-star', 'رياضة': 'i-trend' };
function catIcon(c) { return CAT_ICON[c] || 'i-users'; }
/* no still yet: the host's own initials on a soft accent tile — a person, never a bare letter or an empty block */
function phHTML(r) {
  const nm = ((r && (r.hostName || r.name)) || '').trim();
  const ini = /^[\u0600-\u06FF]/.test(nm) ? nm.slice(0, 2) : nm.charAt(0).toUpperCase();
  return `<div class="ph"><span class="phi">${esc(ini || '؟')}</span></div>`;
}
function shotHTML(r) {
  const t = thumbUrl(r);
  return `<div class="shot">`
    + (t ? `<img src="${t}" alt="" loading="lazy" decoding="async">` : '')
    + (t ? '' : phHTML(r))
    + `<span class="h2-live"><i></i>LIVE</span>`
    + `<span class="h2-eyes"><svg class="ic"><use href="#i-eye"/></svg>${r.viewers || 0}</span>`
    + `</div>`;
}
function heroCard2(r) {
  const t = thumbUrl(r);
  return `<button class="hero2" data-room="${r.id}">
    <div class="shot" style="aspect-ratio:16/10">
      ${t ? `<img src="${t}" alt="" loading="eager" decoding="async">` : ''}
      ${t ? '' : phHTML(r)}
      <div class="grad"></div>
      <span class="h2-live"><i></i>LIVE</span>
      <span class="h2-eyes"><svg class="ic"><use href="#i-eye"/></svg>${r.viewers || 0}</span>
      <div class="meta">
        <div class="eyebrow">${esc(r.category || 'دردشة')}</div>
        <div class="t">${esc(r.title)}</div>
        <div class="h">${esc(r.hostName)} · بث مباشر</div>
      </div>
    </div>
  </button>`;
}
function roomCard2(r) {
  return `<button class="h2-card" data-room="${r.id}">
    ${shotHTML(r)}
    <div class="t">${esc(r.title)}</div>
    <div class="h">${esc(r.hostName)} · ${esc(r.category || 'دردشة')}</div>
  </button>`;
}

function liveRow(r) {
  const t = thumbUrl(r);
  return `<button class="h2-recent" data-room="${r.id}">
    <div class="rshot">${t ? `<img src="${t}" alt="" loading="lazy">` : phHTML(r)}<span class="rlive"><i></i>LIVE</span></div>
    <div class="rtxt"><div class="t">${esc(r.title)}</div>
      <div class="h">${esc(r.hostName)} · ${r.viewers || 0} بيتفرج</div></div>
    <svg class="ic" style="width:16px;height:16px;stroke:#6B5D53;fill:none;stroke-width:2;transform:scaleX(-1)"><use href="#i-back"/></svg>
  </button>`;
}

function recentRow2(r) {
  const t = thumbUrl(r);
  return `<button class="h2-recent" data-recent="${r.id}">
    <div class="rshot">${t ? `<img src="${t}" alt="" loading="lazy">` : phHTML(r)}</div>
    <div class="rtxt"><div class="t">${esc(r.title)}</div><div class="h">${esc(r.hostName)} · بث خلص</div></div>
    <svg class="ic" style="width:16px;height:16px;stroke:#6B5D53;fill:none;stroke-width:2;transform:scaleX(-1)"><use href="#i-back"/></svg>
  </button>`;
}

function liveCard3(r) {
  const t = thumbUrl(r);
  return `<button class="live3" data-room="${r.id}">
    <div class="sh">${t ? `<img src="${t}" alt="" loading="lazy" decoding="async">` : phHTML(r)}
      <span class="lv"><i></i>LIVE</span>
      <span class="ey"><svg class="ic"><use href="#i-eye"/></svg>${r.viewers || 0}</span>
      <div class="gr"></div>
      <div class="c3tx"><div class="c3tt">${esc(r.title)}</div><div class="c3hh">${esc(r.hostName)}</div></div>
    </div>
  </button>`;
}

function goLiveTile() {
  return `<button class="live3 golive3" data-go="golive">
    <div class="sh"><div class="ic-w"><svg class="ic"><use href="#i-cam"/></svg></div>
      <div class="c3tx"><div class="c3tt">ابدأ بثك</div><div class="c3hh">دقيقة وتكون جاهز</div></div></div>
  </button>`;
}

function catCards2() {
  return CATS.map(([ic, n]) => `<button class="h2-cat" data-cat="${esc(n)}">
    <div class="ic-wrap"><svg class="ic"><use href="#${ic}"/></svg></div><span>${esc(n)}</span></button>`).join('');
}
function homeEmpty() {
  return `<div class="h2-empty">
    <div class="e1">مفيش بث شغال دلوقتي</div>
    <div class="e2">كن أول واحد يفتح بث — دوس الزرار وابدأ في ثانية</div>
    <button class="cta2" data-go="golive">ابدأ بثك</button></div>`;
}

function roomCard(r) {
  const promo = (r.promoUntil && r.promoUntil > Date.now()) ? `<span class="livebadge" style="position:relative;top:0;right:0;margin-right:6px;background:var(--acc3);color:#0A0705;font-size:8px;padding:2px 6px">مميز</span>` : '';
  const price = r.entryPrice ? `<span class="livebadge" style="position:relative;top:0;right:0;margin-right:6px;background:rgba(255,198,61,.9);color:#0A0705;font-size:8px;padding:2px 6px">${r.entryPrice} كوين</span>` : '';
  return `<div class="vcard" data-room="${r.id}">
    <div class="thumb ${posterClass(r.id)}">
      <div class="tagline"><div class="live"><i></i>LIVE</div>${promo}${price}
      <div class="viewers"><svg class="ic" style="width:13px;height:13px"><use href="#i-eye"/></svg>${r.viewers}</div></div>
      ${posterArt(r, 58, 40)}
    </div>
    <div class="meta"><div class="vt">${esc(r.title)}</div>
      <div class="vh">${avin(r.hostName, 22)}<span class="n">${esc(r.hostName)}</span></div></div>
  </div>`;
}
function heroCard(r) {
  return `<div class="hero" data-room="${r.id}">
    <div class="hero-bg ${posterClass(r.id)}"></div>
    <div class="catmark hero-mark">${esc(r.category || 'بث')}</div>
    <div class="scrim"></div>
    <div class="hero-av">${avin(r.hostName, 96)}</div>
    <div class="top"><div class="live"><i></i>LIVE</div>${(r.promoUntil && r.promoUntil > Date.now()) ? '<span class="livebadge" style="position:relative;top:0;right:0;margin-right:6px;background:var(--acc3);color:#0A0705;font-size:8px;padding:2px 6px">مميز</span>' : ''}${r.entryPrice ? `<span class="livebadge" style="position:relative;top:0;right:0;margin-right:6px;background:rgba(255,198,61,.9);color:#0A0705;font-size:8px;padding:2px 6px">${r.entryPrice} كوين</span>` : ''}
      <div class="viewers"><svg class="ic" style="width:13px;height:13px"><use href="#i-eye"/></svg>${r.viewers}</div></div>
    <div class="bot">
      <div class="hero-host"><div><div class="hn">${esc(r.hostName)}</div><div class="hc">${esc(r.category || 'دردشة')}</div></div></div>
      <div class="title">${esc(r.title)}</div></div>
  </div>`;
}
const emptyBox = (icon, t, s2, cta) => `<div class="empty"><div class="eic"><svg><use href="#${icon}"/></svg></div>
  <div class="et">${t}</div><div class="es">${s2}</div>${cta ? `<div class="cta" data-go="golive" style="margin-top:14px;height:44px;font-size:13px">${cta}</div>` : ''}</div>`;
const CATS = [['i-play','ألعاب'],['i-wave','موسيقى'],['i-users','دردشة'],['i-fire','طبخ'],['i-star','ترفيه'],['i-trend','رياضة']];
function catCards() {
  /* categories are circles over a label, not another row of rounded boxes */
  return CATS.map(([ic, n]) => `<div class="vcard vcat">
    <div class="cic"><svg class="ic"><use href="#${ic}"/></svg></div>
    <div class="clab">${n}</div></div>`).join('');
}

async function checkBattleInvite() {
  try {
    const { invite } = await api('/api/battle/invites');
    const box = $('#battleInviteBox');
    if (!box) return;
    if (!invite) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    box.innerHTML = `<div class="card" style="border-color:rgba(var(--acc-rgb),.5);background:rgba(var(--acc-rgb),.18),rgba(255,198,61,.08))">
      <div class="row between"><div style="font-size:12.5px;font-weight:900">${esc(invite.fromName)} عزمك على جولة</div>
      <div class="btn sm" id="joinBattleBtn" style="padding:0 14px">انضم</div></div>
      <div class="sub" style="margin-top:5px;font-size:11px">${esc(invite.roomTitle || 'بث')}</div></div>`;
    $('#joinBattleBtn').onclick = async () => {
      try { await api('/api/battle/join', { method: 'POST', body: JSON.stringify({ roomId: invite.roomId }) }); box.style.display = 'none'; enterRoom(invite.roomId, true); }
      catch (e) { toast(e.message === 'battle_full' ? 'الجولة كاملة (4 مذيعين)' : 'مش قادر أنضم'); }
    };
  } catch {}
}

/* ---------- network error states ---------- */
function netErrHtml(btnId, msg) {
  return `<div class="card" style="text-align:center">
    <div class="h3" style="margin-bottom:6px">النت ضعيف دلوقتي</div>
    <div class="sub" style="margin-bottom:12px">${msg || 'مش قادر أوصل للسيرفر. اتأكد من الاتصال وجرّب تاني.'}</div>
    <button class="btn grad" id="${btnId}" style="width:100%">جرّب تاني</button>
  </div>`;
}
function bindNetRetry(id, fn) { const b = document.getElementById(id); if (b) b.onclick = () => { b.textContent = 'بيحاول…'; b.disabled = true; fn(); }; }

/* what this person actually watched, so the home page can lean towards it */
function watchedList() {
  try { return JSON.parse(localStorage.getItem('alhawa_watched') || '[]') || []; } catch { return []; }
}
function recordWatch(room) {
  if (!room || !room.id) return;
  try {
    const list = watchedList().filter(x => x.id !== room.id);
    list.unshift({ id: room.id, cat: room.category || 'دردشة', at: Date.now() });
    localStorage.setItem('alhawa_watched', JSON.stringify(list.slice(0, 20)));
  } catch {}
}
function topCats() {
  const seen = {};
  watchedList().forEach(w => { if (w && w.cat) seen[w.cat] = (seen[w.cat] || 0) + 1; });
  return Object.keys(seen).sort((a, b) => seen[b] - seen[a]);
}
function suggestRooms(live) {
  const watched = new Set(watchedList().map(w => w.id));
  const cats = topCats();
  const pool = (live || []).filter(r => !watched.has(r.id));
  if (!pool.length) return [];
  if (!cats.length) return pool.slice(0, 4);
  const picked = pool.filter(r => cats.slice(0, 2).includes(r.category));
  return (picked.length ? picked : pool).slice(0, 4);
}
function agoShort(ts) {
  const m = Math.max(1, Math.round((Date.now() - (ts || Date.now())) / 60000));
  if (m < 60) return 'من ' + m + ' دقيقة';
  const h = Math.round(m / 60);
  if (h < 24) return 'من ' + h + ' ساعة';
  return 'من ' + Math.round(h / 24) + ' يوم';
}
function recentCard(r) {
  return `<div class="vcard rcard" data-recent="${r.id}">
    <div class="thumb ${posterClass(r.id)} muted">
      <div class="tagline"><div class="live" style="background:rgba(255,255,255,.14);color:#D8DEE9"><i style="background:#8C97A8"></i>خلص</div>
      <div class="viewers"><svg class="ic" style="width:13px;height:13px"><use href="#i-coin"/></svg>${r.coins || 0}</div></div>
      ${posterArt(r, 52, 36)}
    </div>
    <div class="meta"><div class="vt">${esc(r.title || 'بث')}</div>
      <div class="vh">${avin(r.hostName, 22)}<span class="n">${esc(r.hostName || '')} · ${esc(agoShort(r.endedAt))}</span></div></div>
  </div>`;
}
function paintSection(headSel, gridSel, items, htmlFn) {
  const head = $(headSel), grid = $(gridSel);
  if (!head || !grid) return;
  head.style.display = items.length ? 'flex' : 'none';
  grid.innerHTML = items.map(htmlFn).join('');
}

let homeLive = [], homeRecent = [], homeFeed = 'you';
function watchedHosts() { try { return JSON.parse(localStorage.getItem('alhawa_watched') || '[]') || []; } catch { return []; } }
let homeFollowing = null;
async function loadFollowing() {
  try { const d = await api('/api/following'); homeFollowing = (d.ids || []).map(String); } catch { homeFollowing = null; }
  return homeFollowing || [];
}
function feedRooms() {
  if (homeFeed !== 'following') return homeLive;
  if (Array.isArray(homeFollowing)) return homeLive.filter(r => homeFollowing.indexOf(String(r.hostId)) >= 0);
  const w = watchedHosts();
  return homeLive.filter(r => w.indexOf(r.id) >= 0 || w.indexOf(r.hostId) >= 0 || w.indexOf(r.hostName) >= 0);
}
function followEmpty() {
  return `<div class="h3-empty"><div class="e1">متابعش حد لسه</div>
    <div class="e2">افتح أي بث ودوس «متابعة» وهتلاقيه هنا أول ما يبدأ</div></div>`;
}
function bindHomeSeg() {
  const box = $('#homeSeg');
  if (!box || box._b) return;
  box._b = 1;
  box.querySelectorAll('button').forEach(b => b.onclick = () => {
    box.querySelectorAll('button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    homeFeed = b.dataset.feed || 'you';
    renderRooms(homeLive, homeRecent);
  });
}
function renderRooms(rooms, recent) {
  const hero = $('#heroWrap'), grid = $('#roomsGrid');
  if (!hero || !grid) return;
  if ($('#homeCats')) { $('#homeCats').innerHTML = catCards2(); $$('#homeCats .h2-cat').forEach(el => el.onclick = () => { const c = Array.from(document.querySelectorAll('#homeChips .h2-chip')).find(x => x.dataset.cat === el.dataset.cat); if (c) c.click(); else toast('القسم ده لسه فاضي'); }); }
  homeLive = rooms || []; homeRecent = recent || [];
  if ($('#mostWatchedHead')) $('#mostWatchedHead').style.display = 'none';
  paintSection('#suggestHead', '#suggestGrid', [], roomCard2);
  /* «مقترح لك» leads with what is live right now; ended streams come after it, capped */
  const head = $('#recentHead'), box = $('#recentGrid');
  if (head && box) {
    const liveList = (rooms || []).slice(0, 6);
    const ended = (homeRecent || []).slice(0, 3);
    if (!liveList.length && !ended.length) { head.style.display = 'none'; box.innerHTML = ''; }
    else {
      head.style.display = 'flex';
      box.innerHTML = liveList.map(liveRow).join('') + ended.map(recentRow2).join('');
      $$('#recentGrid [data-room]').forEach(el => el.onclick = () => enterRoom(el.dataset.room, false));
      $$('#recentGrid [data-recent]').forEach(el => el.onclick = () => toast('البث ده خلص — التسجيل لسه مش متاح'));
    }
  }
  const live = feedRooms();
  if (!live.length) {
    hero.innerHTML = homeFeed === 'following' ? followEmpty() : homeEmpty();
    grid.innerHTML = '';
    bindGo(hero);
    return;
  }
  hero.innerHTML = live.map(liveCard3).join('') + goLiveTile();
  grid.innerHTML = '';
  $$('#heroWrap [data-room]').forEach(el => el.onclick = () => enterRoom(el.dataset.room, false));
  $$('#heroWrap [data-go]').forEach(el => el.onclick = () => show(el.dataset.go, { back: true }));
  /* warm the player while the user is still browsing, so tapping a stream starts it at once */
  if (live.length) { const warm = () => prefetchLiveKit(); if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 2500 }); else setTimeout(warm, 1500); }
}

const HOME_SKELETON = '<div class="h2-sk" style="aspect-ratio:16/10;margin:0 20px"></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:14px 12px;padding:16px 20px 0"><div class="h2-sk" style="aspect-ratio:4/5"></div><div class="h2-sk" style="aspect-ratio:4/5"></div></div>';

async function loadRooms() {
  let rooms = [];
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem('alhawa_rooms') || 'null'); } catch { cached = null; }
  const fresh = cached && Array.isArray(cached.rooms) && cached.rooms.length && (Date.now() - (cached.at || 0) < 864e5);
  if (fresh) { cacheRooms(cached.rooms); renderRooms(cached.rooms, cached.recent || []); }
  else if ($('#heroWrap') && !$('#heroWrap').innerHTML.trim()) $('#heroWrap').innerHTML = HOME_SKELETON;
  let recent = [];
  try { const d = await api('/api/rooms'); rooms = d.rooms || []; recent = d.recent || []; }
  catch (e) {
    if (fresh) return; /* keep what we already showed */
    const hero = $('#heroWrap'), grid = $('#roomsGrid');
    if ($('#mostWatchedHead')) $('#mostWatchedHead').style.display = 'none';
    hero.innerHTML = netErrHtml('netRetryHome');
    grid.innerHTML = '';
    bindNetRetry('netRetryHome', loadRooms);
    return;
  }
  try { localStorage.setItem('alhawa_rooms', JSON.stringify({ at: Date.now(), rooms: rooms.slice(0, 30), recent: recent.slice(0, 12) })); } catch {}
  cacheRooms(rooms);
  loadFollowing().then(() => { if (homeFeed === 'following') renderRooms(homeLive, homeRecent); });
  renderRooms(rooms, recent);
}

let exploreCat = 'الكل';
let searchTimer = null;

function hostRow(h) {
  const live = !!h.live;
  return `<div class="row-item hrow" data-host="${h.id}" data-room="${esc(h.roomId || '')}" style="cursor:pointer">
    <div class="avwrap">${avin(h.name, 40)}</div>
    <div class="tt"><div class="t1">${esc(h.name)}${live ? ' <span class="livebadge" style="position:relative;top:0;right:0;margin-right:6px;font-size:8px;padding:2px 6px">LIVE</span>' : ''}</div>
    <div class="t2">${live ? 'بيبث دلوقتي — اضغط تشوفه' : 'مش بيبث دلوقتي'}</div></div>
    ${live
      ? `<div class="pill" style="height:30px;font-size:11px"><svg style="width:12px;height:12px;stroke:#FFDC85;fill:none;stroke-width:2"><use href="#i-eye"/></svg>شوف</div>`
      : `<button class="btn ghost hfol" data-fol="${h.id}" style="height:32px;padding:0 12px;font-size:11px;flex:0 0 auto">متابعة</button>`}
  </div>`;
}
function bindHostRows() {
  $$('#hostResults .hrow').forEach(el => {
    el.onclick = ev => {
      if (ev.target.closest('[data-fol]')) return;
      if (el.dataset.room) return enterRoom(el.dataset.room, false);
      toast((el.querySelector('.t1').textContent || '').trim() + ' مش بيبث دلوقتي');
    };
  });
  $$('#hostResults [data-fol]').forEach(b => {
    b.onclick = async ev => {
      ev.stopPropagation();
      if (b.disabled) return;
      b.disabled = true; const t0 = b.textContent; b.textContent = '...';
      try {
        await api('/api/follow', { method: 'POST', body: JSON.stringify({ userId: b.dataset.fol }) });
        b.textContent = 'متابع';
        toast('هتعرف أول ما يبدأ بث');
      } catch { b.disabled = false; b.textContent = t0; toast('مش قادر أتابع دلوقتي — جرّب تاني'); }
    };
  });
}

const roomCache = {};
function cacheRooms(list) { (list || []).forEach(r => { if (r && r.id) roomCache[r.id] = r; }); }

async function loadExplore() {
  $('#catGrid').innerHTML = catCards();
  if ($('#homeCats')) $('#homeCats').innerHTML = catCards2();
  $$('#catGrid .vcard').forEach((el, i) => {
    el.style.cursor = 'pointer';
    if (CATS[i][1] === exploreCat) el.style.outline = '1px solid var(--acc)';
    el.onclick = () => { exploreCat = (CATS[i][1] === exploreCat ? 'الكل' : CATS[i][1]); loadExplore(); };
  });
  const q = ($('#searchInput')?.value || '').trim();
  const gridEl = $('#exploreGrid');
  if (gridEl && gridEl.children.length) gridEl.style.opacity = '.5';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (exploreCat && exploreCat !== 'الكل') params.set('category', exploreCat);
  let rooms = [], hosts = [];
  let netFail = false;
  try { const d = await api('/api/rooms' + (params.toString() ? '?' + params : '')); rooms = d.rooms; hosts = d.hosts || []; cacheRooms(rooms); }
  catch (e) { netFail = true; }
  const hostBox = $('#hostResults');
  if (hostBox) {
    hostBox.style.display = hosts.length ? 'block' : 'none';
    hostBox.innerHTML = hosts.length ? `<div class="secthead" style="margin:0 0 8px"><div class="h3">حسابات</div></div>${hosts.map(hostRow).join('')}` : '';
    if (hosts.length) bindHostRows();
  }
  if ($('#exploreTitle')) $('#exploreTitle').textContent = q ? 'نتايج البحث' : (exploreCat && exploreCat !== 'الكل' ? 'بثوث ' + exploreCat : 'بثوث شغالة');
  if (gridEl) gridEl.style.opacity = '';
  if (netFail) {
    $('#exploreGrid').innerHTML = netErrHtml('netRetryExplore');
    bindNetRetry('netRetryExplore', loadExplore);
    return;
  }
  $('#exploreGrid').innerHTML = rooms.length ? rooms.map(liveCard3).join('')
    : emptyBox('i-compass', q ? 'مفيش نتايج لـ «' + esc(q) + '»' : 'مفيش بث في الأقسام دي', q ? 'جرب اسم تاني أو قسم مختلف' : 'لسه محدش بث هنا — تقدر تبدأ انت');
  $$('#exploreGrid [data-room]').forEach(el => el.onclick = () => enterRoom(el.dataset.room, false));
}

function bindSearch() {
  const inp = $('#searchInput');
  if (!inp) return;
  inp.oninput = () => {
    if ($('#searchClear')) $('#searchClear').style.display = inp.value ? 'block' : 'none';
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadExplore, 300);
  };
  if ($('#searchClear')) $('#searchClear').onclick = () => { inp.value = ''; $('#searchClear').style.display = 'none'; loadExplore(); };
  if ($('#exploreAll')) $('#exploreAll').onclick = () => { exploreCat = 'الكل'; inp.value = ''; if ($('#searchClear')) $('#searchClear').style.display = 'none'; loadExplore(); };
  if ($('#exploreSearch')) $('#exploreSearch').onclick = () => { show('explore'); loadExplore(); inp.focus(); };
  if ($('#searchBtn')) $('#searchBtn').onclick = () => { show('explore'); loadExplore(); inp.focus(); };
  $$('#homeChips .h2-chip').forEach(c => c.onclick = () => {
    $$('#homeChips .h2-chip').forEach(x => x.classList.remove('on')); c.classList.add('on');
    exploreCat = c.dataset.cat || 'الكل';
    show('explore'); loadExplore();
  });
}
bindSearch();

async function refreshNotifDot() {
  const el = $('#bellDot');
  if (!el || !session) return;
  try {
    const d = await api('/api/notifications');
    const n = Number(d.unread) || 0;
    if (n > 0) { el.textContent = n > 9 ? '٩+' : String(n); el.style.display = 'grid'; }
    else { el.style.display = 'none'; }
  } catch { /* keep the current state */ }
}

let notifAll = [], notifFilter = 'all';
function paintNotif() {
  const list = notifFilter === 'all' ? notifAll : notifAll.filter(n => (notifFilter === 'gift' ? n.type === 'freegift' : n.type !== 'freegift'));
  if (!list.length) {
    $('#notifList').innerHTML = emptyBox('i-bell', notifFilter === 'gift' ? 'مفيش إشعارات هدايا' : notifFilter === 'live' ? 'مفيش متابعات بدأت بث لسه' : 'مفيش إشعارات لسه', 'تابع مذيع وهتعرف أول ما يبدأ بث');
    return;
  }
  $('#notifList').innerHTML = list.map(n => `<div class="nitem" data-room="${n.roomId || ''}">
    <div class="avwrap">${avin(n.hostName || '؟', 40)}</div>
    <div class="body"><div class="l1">${n.type === 'freegift' ? esc(n.title || 'هديتك المجانية جاهزة') : `<b>${esc(n.hostName)}</b> بدأ بث${n.title ? ': ' + esc(n.title) : ''}`}</div>
    <div class="l2">${fmtTime(n.at)}</div></div>
    ${n.read ? '' : '<div class="unread" style="position:relative;top:0;left:0"></div>'}</div>`).join('');
  $$('#notifList [data-room]').forEach(el => el.onclick = () => { if (el.dataset.room) enterRoom(el.dataset.room, false); });
}
if ($('#notifTabs')) $$('#notifTabs .utab').forEach(t => t.onclick = () => {
  $$('#notifTabs .utab').forEach(x => x.classList.remove('on'));
  t.classList.add('on');
  notifFilter = t.dataset.nt || 'all';
  paintNotif();
});

async function loadNotif() {
  try {
    const d = await api('/api/notifications');
    notifAll = d.notifications || [];
    if (!d.notifications.length) {
      $('#notifList').innerHTML = emptyBox('i-bell', 'مفيش إشعارات لسه', 'تابع مذيع وهتعرف أول ما يبدأ بث');
      return;
    }
    paintNotif();
    api('/api/notifications', { method: 'POST', body: '{}' }).catch(() => {});
    if ($('#bellDot')) { const n = Number(d.unread) || 0; if (n > 0) { $('#bellDot').textContent = n > 9 ? '٩+' : String(n); $('#bellDot').style.display = 'grid'; } else $('#bellDot').style.display = 'none'; }
  } catch {
    $('#notifList').innerHTML = netErrHtml('netRetryNotif', 'مش قادر أجيب الإشعارات. اتأكد من النت وجرّب تاني.');
    bindNetRetry('netRetryNotif', loadNotif);
  }
}

if ($('#titleRow')) $('#titleRow').onclick = () => {
  const e = $('#titleEdit');
  e.style.display = e.style.display === 'none' ? 'block' : 'none';
  if (e.style.display === 'block' && $('#titleInputProfile')) $('#titleInputProfile').value = session?.user?.title || '';
};
if ($('#titleSave')) $('#titleSave').onclick = async () => {
  const v = ($('#titleInputProfile').value || '').trim();
  try {
    const r = await api('/api/title', { method: 'POST', body: JSON.stringify({ title: v }) });
    if (session?.user) { session.user.title = r.title; localStorage.setItem('alhawa', JSON.stringify(session)); }
    $('#titleVal').textContent = r.title || 'مفيش لقب — اكتب واحد';
    $('#titleEdit').style.display = 'none';
    toast(r.title ? 'اتحفظ لقبك' : 'اتشال اللقب');
  } catch (e) {
    toast(e.message === 'supporters_only' ? 'اللقب للداعمين — ابعت هدية الأول' : 'مش قادر أحفظ اللقب');
  }
};

let meGifts = 0, meFollowers = 0;
async function loadProfile() {
  let u = session?.user; if (!u) return;
  const earnP = api('/api/earnings').catch(() => null);   /* start it now: it is the slowest call on this screen */
  try {
    const fresh = await api('/api/me');
    if (fresh?.user) { session.user = { ...u, ...fresh.user }; localStorage.setItem('alhawa', JSON.stringify(session)); u = session.user; }
  } catch {}
  $('#profName').textContent = u.name;
  if ($('#profTag')) {
    $('#profTag').textContent = u.title || '';
    $('#profTag').style.display = u.title ? '' : 'none';
  }
  if ($('#titleVal')) $('#titleVal').textContent = u.title || 'لقب يظهر جنب اسمك — للداعمين';
  try {
    const d = await api('/api/me');
    if (typeof d.followers === 'number') meFollowers = d.followers;
    const given = Number(d.givenCoins) || 0;
    if ($('#badgeSupporter')) $('#badgeSupporter').classList.toggle('off', given <= 0);
    if ($('#badgeVerified')) $('#badgeVerified').classList.toggle('off', !u.verified);
    if ($('#badgeNew')) $('#badgeNew').classList.toggle('off', (Number(d.level && d.level.xp) || 0) >= 500);
    if ($('#statFollowers')) $('#statFollowers').textContent = meFollowers || 0;
    if (d.level && $('#levelCard')) {
      const l = d.level;
      const pct = l.nextXp ? Math.min(100, Math.round((l.levelXp / l.nextXp) * 100)) : 100;
      $('#levelCard').innerHTML = `<div class="row between" style="align-items:center">
        <div style="font-size:12.5px;font-weight:900">المستوى ${l.level}</div>
        <div class="sub" style="font-size:11px" dir="ltr">${l.nextXp ? (l.levelXp + ' / ' + l.nextXp + ' XP') : 'أعلى مستوى'}</div></div>
        <div style="height:6px;border-radius:99px;background:rgba(255,255,255,.1);margin-top:8px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:var(--acc)"></div></div>`;
    }
    if (d.monthlyRank) {
      const row = $('#profBadges');
      if (row) row.insertAdjacentHTML('afterbegin', `<div class="badge" style="background:rgba(255,198,61,.16);border-color:rgba(255,198,61,.45);color:#FFDC85"><svg><use href="#i-crown"/></svg>توب ${d.monthlyRank} الشهر</div>`);
    }
  } catch {}
  const nm = (u.name || '').trim();
  const initial = /^[\u0600-\u06FF]/.test(nm) ? nm.slice(0, 2) : nm.charAt(0).toUpperCase();
  if ($('#profAv')) { $('#profAv').textContent = initial || '؟'; $('#profAv').style.fontSize = initial.length > 1 ? '24px' : '30px'; }
  $('#statCoins').textContent = u.coins ?? 0;
  $('#statFollowers').textContent = (typeof meFollowers === 'number' ? meFollowers : 0);
  if ($('#statEarn')) $('#statEarn').textContent = '—';
  earnP.then(d => {
    if (!d) return;
    const bal = Number(d.balance) || 0;
    if ($('#statEarn')) { $('#statEarn').textContent = egp(bal); $('#statEarn').style.fontSize = bal >= 1000 ? '14px' : ''; }
  }).catch(() => {});
  loadTeam(); loadReferral();
  let rooms = [];
  try { rooms = (await api('/api/rooms?nc=' + Date.now())).rooms.filter(r => r.hostId === u.id || r.hostName === u.name); } catch {}
  $('#statStreams').textContent = rooms.length;
  const myLive = rooms.filter(r => !r.endedAt)[0];
  if ($('#profLiveBar')) {
    if (myLive) {
      $('#profLiveBar').style.display = 'flex';
      $('#profLiveTitle').textContent = myLive.title || 'إنت بتبث دلوقتي';
      $('#profLiveBar').onclick = () => enterRoom(myLive.id, true);
    } else $('#profLiveBar').style.display = 'none';
  }
  $('#profStreams').innerHTML = rooms.length ? `<div class="grid">${rooms.map(roomCard).join('')}</div>`
    : emptyBox('i-play', 'لسه مبدأتش حاجة', 'ابدأ بثك الأول وهتلاقيه هنا');
  $$('#profStreams [data-room]').forEach(el => el.onclick = () => enterRoom(el.dataset.room, false));
}

/* ---------- go live ---------- */
let previewStream = null;
let facing = 'user';
let micAnim = null, micCtx = null;

function startMicMeter() {
  stopMicMeter();
  if (!previewStream || !previewStream.getAudioTracks().length) return;
  try {
    micCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (micCtx.state === 'suspended') micCtx.resume().catch(() => {});
    if ($('#meterCtrl')) $('#meterCtrl').style.display = 'flex';
    setTimeout(() => { if (micCtx && micCtx.state !== 'running' && $('#meterCtrl')) $('#meterCtrl').style.display = 'none'; }, 1200);
    const src = micCtx.createMediaStreamSource(previewStream);
    const an = micCtx.createAnalyser(); an.fftSize = 256; src.connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const bars = document.querySelectorAll('#micMeter i');
    if (!bars.length) return;
    const tick = () => {
      an.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
      const lvl = Math.min(1, Math.sqrt(sum / data.length) * 4.5);
      bars.forEach((b, i) => { b.style.height = Math.round(5 + i * 1.4 + lvl * 15 * (i % 3 === 0 ? 1.25 : 1)) + 'px'; });
      micAnim = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) { /* no meter on this device */ }
}
function stopMicMeter() {
  if (micAnim) cancelAnimationFrame(micAnim);
  micAnim = null;
  if (micCtx) { try { micCtx.close(); } catch {} micCtx = null; }
}

async function startPreview(force) {
  if (previewStream && !force) return;
  if (previewStream && force) { previewStream.getTracks().forEach(t => t.stop()); previewStream = null; }
  stopMicMeter();
  try {
    previewStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: true });
    const v = $('#previewVideo');
    v.srcObject = previewStream;
    v.style.transform = facing === 'user' ? 'scaleX(-1)' : 'none';
    v.play().catch(() => {});
    if ($('#stageNoCam')) $('#stageNoCam').style.display = 'none';
    startMicMeter();
  } catch (e) {
    previewStream = null;
    if ($('#stageNoCam')) $('#stageNoCam').style.display = 'flex';
    toast('مفيش كاميرا متاحة');
  }
}
$('#titleInput').addEventListener('input', e => $('#titleCount').textContent = e.target.value.length);
$$('#catChips .chip').forEach(c => c.onclick = () => { $$('#catChips .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); });
$$('#priceChips .chip').forEach(c => c.onclick = () => { $$('#priceChips .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); entryPrice = Number(c.dataset.price) || 0; });
$('#camToggle').onclick = () => { if (!previewStream) return; const t = previewStream.getVideoTracks()[0]; if (t) { t.enabled = !t.enabled; $('#camToggle').classList.toggle('off', !t.enabled); } };
$('#micToggle').onclick = () => { if (!previewStream) return; const t = previewStream.getAudioTracks()[0]; if (t) { t.enabled = !t.enabled; $('#micToggle').classList.toggle('off', !t.enabled); toast(t.enabled ? 'المايك شغال' : 'المايك مقفول'); } };
if ($('#flipCam')) $('#flipCam').onclick = async () => {
  const prev = facing;
  facing = facing === 'user' ? 'environment' : 'user';
  await startPreview(true);
  if (!previewStream) { facing = prev; await startPreview(true); if (previewStream) toast('الكاميرا التانية مش متاحة على الجهاز ده'); }
};
if ($('#camRetry')) $('#camRetry').onclick = () => startPreview(true);

function cfgSummary() {
  const src = ($('#srcChips .chip.on') || {}).textContent || 'كاميرا';
  const cat = ($('#catChips .chip.on') || {}).textContent || 'دردشة';
  if ($('#cfgSum')) $('#cfgSum').textContent = src.trim() + ' · ' + cat.trim();
}
$$('#srcChips .chip').forEach(c => c.addEventListener('click', () => setTimeout(cfgSummary, 0)));
$$('#catChips .chip').forEach(c => c.addEventListener('click', () => setTimeout(cfgSummary, 0)));
cfgSummary();
if ($('#cfgBtn')) $('#cfgBtn').onclick = () => {
  openSheet('إعدادات البث', '<div id="cfgSlot"></div>');
  const slot = $('#cfgSlot');
  const labels = [];
  const mkLabel = t => { const d = document.createElement('div'); d.className = 'sub'; d.style.cssText = 'margin:12px 2px 7px;font-size:11.5px'; d.textContent = t; labels.push(d); return d; };
  if (slot) {
    if ($('#srcChips')) { slot.appendChild(mkLabel('مصدر البث')); slot.appendChild($('#srcChips')); }
    if ($('#catChips')) { slot.appendChild(mkLabel('نوع البث')); slot.appendChild($('#catChips')); }
  }
  window.__sheetBack = () => {
    const home = $('#cfgHome');
    labels.forEach(l => l.remove());
    if (!home) return;
    if ($('#srcChips')) home.appendChild($('#srcChips'));
    if ($('#catChips')) home.appendChild($('#catChips'));
    cfgSummary();
  };
};

$('#startBtn').onclick = async () => {
  if (window.__liveRoomId) { enterRoom(window.__liveRoomId, true); return; }
  const title = $('#titleInput').value.trim() || ('بث ' + (session?.user?.name || ''));
  const category = ($('#catChips .chip.on') || {}).dataset?.cat || 'دردشة';
  try {
    const { room } = await api('/api/rooms', { method: 'POST', body: JSON.stringify({ title, category, entryPrice }) });
    uploadShareCard(room.id, title, session?.user?.name || '');
    stopMicMeter();
    if (previewStream) { previewStream.getTracks().forEach(t => t.stop()); previewStream = null; }
    enterRoom(room.id, true);
  } catch (e) { toast('مش قادر أفتح البث'); }
};

/* ---------- room ---------- */
let videoAttached = false, vidFallbackOn = false;
/* keep the centre stage state (avatar + message + button) clear of the top bar, the chat and the viewer panel */
function elShown(el) { return !!(el && el.style.display !== 'none' && el.getClientRects().length); }
let panelRO = null;
function measurePanel() {
  const wp = $('#wpanel');
  if (!wp) return;
  const h = Math.round(wp.getBoundingClientRect().height || 0);
  if (h > 0) document.documentElement.style.setProperty('--panel-h', h + 'px');
  /* the picture gets everything the chat + panel do not use, so the stage is never half covered */
  const wb = $('#wbottom');
  if (wb && wb.getClientRects().length) {
    const hb = Math.round(wb.getBoundingClientRect().height || 0);
    if (hb > 0) document.documentElement.style.setProperty('--wb-h', hb + 'px');
  }
}
if (window.ResizeObserver && $('#wpanel')) { panelRO = new ResizeObserver(measurePanel); panelRO.observe($('#wpanel')); }
window.addEventListener('resize', measurePanel);
window.addEventListener('orientationchange', () => setTimeout(measurePanel, 250));

/* the host's side rail must stay inside the video area: anchor it just above the chat */
function fitRail() {
  const rail = document.querySelector('#s-room .rail');
  const chat = $('#roomChat');
  if (!rail || !chat) return;
  if (!elShown(rail)) return;
  const r = chat.getBoundingClientRect();
  const used = Math.max(0, Math.round(window.innerHeight - r.top));
  rail.style.bottom = (used + 12) + 'px';
}
window.addEventListener('resize', () => { if (curScreen === 'room') fitRail(); });
window.addEventListener('orientationchange', () => setTimeout(fitRail, 250));

function stageBandHeight() {
  const s = $('#s-room');
  if (!s || !s.classList.contains('on')) return 0;
  let top = null;
  const chat = $('#roomChat');
  if (elShown(chat)) top = chat.getBoundingClientRect().top;
  const wp = $('#wpanel');
  if (elShown(wp)) {
    const t = wp.getBoundingClientRect().top;
    top = top === null ? t : Math.min(top, t);
  }
  if (top === null) return 0;
  return Math.max(0, Math.round(window.innerHeight - top));
}
function fitStageOverlap() {
  const fb = $('#vidFallback');
  if (!fb) return;
  /* the viewer's picture area is already sized by the sheet below it, so the state just centres */
  if (document.querySelector('#s-room.viewer')) {
    const land = window.innerWidth > window.innerHeight;
    fb.style.paddingTop = (land ? 56 : 96) + 'px';
    fb.style.paddingBottom = '20px';
    ['#vfAv', '#vfName', '#vfMsg'].forEach(sel => { const el = $(sel); if (el) el.style.display = ''; });
    if ($('#vfMsg')) $('#vfMsg').style.fontSize = '';
    return;
  }
  const H = window.innerHeight || 700;
  const band = stageBandHeight();
  const topPad = 140;
  fb.style.paddingTop = topPad + 'px';
  fb.style.paddingBottom = (band ? band + 14 : 24) + 'px';
  const avail = H - band - topPad - 20;
  const tight = avail < 235;
  const av = $('#vfAv'), nm = $('#vfName'), msg = $('#vfMsg');
  if (av) av.style.display = tight ? 'none' : '';
  if (nm) nm.style.display = tight ? 'none' : '';
  if (msg) msg.style.fontSize = tight ? '11px' : '';
}
window.addEventListener('resize', () => { if (curScreen === 'room') fitStageOverlap(); });
window.addEventListener('orientationchange', () => setTimeout(fitStageOverlap, 250));

function showVidFallback(on, msg, retry) {
  const f = $('#vidFallback');
  if (!f) return;
  if (on) {
    if ($('#vfAv')) $('#vfAv').textContent = (roomMeta?.hostName || '؟').trim().charAt(0) || '؟';
    if ($('#vfName')) $('#vfName').textContent = roomMeta?.hostName || 'المذيع';
    if ($('#vfMsg') && msg) $('#vfMsg').textContent = msg;
    if ($('#vfRetry')) $('#vfRetry').style.display = retry ? 'inline-flex' : 'none';
    if ($('#noCamBanner')) $('#noCamBanner').style.display = 'none';
    vidFallbackOn = true;
    f.style.display = 'flex';
    fitStageOverlap();
  } else { vidFallbackOn = false; f.style.display = 'none'; }
}
if ($('#vfRetry')) $('#vfRetry').onclick = async () => {
  const b = $('#vfRetry');
  b.textContent = 'بيحاول…';
  if (!isHost) {
    const ok = await connectLive(roomId, false);
    if (ok) { showVidFallback(false); toast('اتوصلنا بالبث'); }
    else toast('لسه مش قادر أوصل — جرّب تاني بعد شوية');
    b.textContent = 'جرّب تاني';
    return;
  }
  try {
    if (lk && lk.localParticipant) await lk.localParticipant.enableCameraAndMicrophone();
    await new Promise(r => setTimeout(r, 2000));
    if (videoAttached) { showVidFallback(false); toast('الكاميرا شغالة'); }
    else toast('مش قادر أشغل الكاميرا — اتأكد من إذن الكاميرا في المتصفح');
  } catch (e) { toast('مش قادر أشغل الكاميرا — اتأكد من إذن الكاميرا في المتصفح'); }
  b.textContent = 'جرّب تشغيل الكاميرا';
};
/* video quality: automatic unless the viewer asks for less data or a sharper picture */
let remoteVideoTrack = null;
let qMode = (() => { try { return localStorage.getItem('alhawa_q') || 'auto'; } catch { return 'auto'; } })();
function applyQuality() {
  if (!remoteVideoTrack || typeof remoteVideoTrack.setVideoQuality !== 'function') return;
  /* "auto" is decided here, not by the player: a phone-sized stage gets the sharp layer, a small window the middle one */
  let want = 'high';
  if (qMode === 'low') want = 'low';
  else if (qMode !== 'high') {
    const w = ($('#stageVideo') && $('#stageVideo').getBoundingClientRect().width) || window.innerWidth || 360;
    want = w >= 340 ? 'high' : 'medium';
  }
  try { remoteVideoTrack.setVideoQuality(want); } catch {}
}
function paintQChip() {
  const el = $('#qChip'); if (!el) return;
  const show = !!remoteVideoTrack && !isHost && curScreen === 'room';
  el.style.display = show ? 'block' : 'none';
  el.textContent = qMode === 'high' ? 'جودة عالية' : qMode === 'low' ? 'توفير البيانات' : 'تلقائي';
}
/* ---- entry timing: every step of "tap the card" to "first frame" is measured, so a slow phone shows where it waits ---- */
const T = { t0: 0, marks: {} };
function mark(name) { if (!T.t0) T.t0 = Date.now(); T.marks[name] = Date.now() - T.t0; window.__timings = T.marks; }
function startEntryClock() { T.t0 = Date.now(); T.marks = {}; window.__timings = T.marks; }
let lkPrefetch = null;
/* the live config never changes between deploys: read it once and reuse it, so entry is one less round trip */
let cfgCache = null;
async function getConfig() {
  if (cfgCache) return cfgCache;
  try { const raw = localStorage.getItem('alhawa_cfg'); if (raw) { const o = JSON.parse(raw); if (o && o.at && Date.now() - o.at < 3600000) { cfgCache = o.v; return cfgCache; } } } catch {}
  cfgCache = await api('/api/config');
  try { localStorage.setItem('alhawa_cfg', JSON.stringify({ at: Date.now(), v: cfgCache })); } catch {}
  return cfgCache;
}
function prefetchLiveKit() {
  if (lkModule) return Promise.resolve(lkModule);
  if (!lkPrefetch) {
    lkPrefetch = import('/vendor/livekit-client.esm.min.mjs')
      .then(m => { lkModule = m; mark('module'); return m; })
      .catch(() => import('https://cdn.jsdelivr.net/npm/livekit-client@2/dist/livekit-client.esm.min.mjs').then(m => { lkModule = m; mark('module-cdn'); return m; }).catch(() => null));
  }
  return lkPrefetch;
}

/* iOS refuses to autoplay video in low-power mode even when muted: one tap on the picture starts it */
function showTapToPlay() {
  const room = $('#s-room');
  if (!room || document.getElementById('tapPlay')) return;
  const el = document.createElement('div');
  el.id = 'tapPlay';
  el.style.cssText = 'position:absolute;inset:0;z-index:14;display:grid;place-items:center;background:rgba(6,4,3,.62);cursor:pointer';
  el.innerHTML = '<div style="display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:0 30px">'
    + '<div style="width:66px;height:66px;border-radius:50%;background:var(--acc);display:grid;place-items:center;box-shadow:0 14px 34px -10px rgba(var(--acc-rgb),.9)">'
    + '<svg viewBox="0 0 24 24" style="width:26px;height:26px;fill:#fff"><path d="M8 5v14l11-7z"/></svg></div>'
    + '<div style="font-size:14px;font-weight:900;color:#FFF9F4">اضغط عشان البث يشتغل</div>'
    + '<div style="font-size:11.5px;font-weight:700;color:#C3CEE0">المتصفح منع التشغيل التلقائي — ضغطة واحدة وبيشتغل</div></div>';
  el.onclick = () => { const v = $('#stageVideo'); if (v) { v.muted = true; v.play().catch(() => {}); } el.remove(); };
  room.appendChild(el);
  mark('tap-to-play');
}

/* the host posts a still from its own picture every 20s, so the home page can show the real stream */
let thumbTimer = null, thumbBusy = false;
function startThumbLoop() {
  if (thumbTimer) clearInterval(thumbTimer);
  const shoot = async () => {
    if (!isHost || !roomId || thumbBusy) return;
    const v = $('#stageVideo');
    if (!v || !v.videoWidth) return;
    thumbBusy = true;
    try {
      const c = document.createElement('canvas');
      c.width = 320; c.height = Math.round(320 * (v.videoHeight / v.videoWidth)) || 180;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', 0.55);
      if (data.length < 130000) await api('/api/rooms/' + roomId + '/thumb', { method: 'POST', body: JSON.stringify({ data }) });
    } catch {}
    thumbBusy = false;
  };
  setTimeout(shoot, 2500);
  thumbTimer = setInterval(shoot, 20000);
}


/* ---------- cameras: any other device on the host's account can be a camera ---------- */
let camStream = null, camRoom = null, camFacing = 'environment', camDevFX = null;
function camLinkFor(id) { return location.origin + '/?cam=' + (id || roomId || ''); }
async function startCameraMode(id) {
  const state = $('#camState');
  $$('.scr').forEach(el => el.classList.toggle('on', el.id === 's-cam'));
  document.body.classList.remove('room-on');
  if ($('#camRoomTitle')) $('#camRoomTitle').textContent = 'كاميرا للبث';
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camFacing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    if (state) state.textContent = 'مفيش كاميرا متاحة على الجهاز ده — افتح اللينك على موبايل فيه كاميرا';
    return;
  }
  const v = $('#camVideo'); if (v) { v.srcObject = camStream; v.play().catch(() => {}); }
  if (state) state.textContent = 'بنوصّل الكاميرا بالبث…';
  try {
    const tok = await api('/api/token?room=' + id + '&cam=1');
    const LK = lkModule || (await prefetchLiveKit());
    if (!LK) throw new Error('no_player');
    try { await camRoom?.disconnect(); } catch {}
    camRoom = new LK.Room({ adaptiveStream: false, dynacast: false, videoCaptureDefaults: { resolution: LK.VideoPresets.h720.resolution }, publishDefaults: { simulcast: true, videoSimulcastLayers: [LK.VideoPresets.h180, LK.VideoPresets.h360] } });
    await camRoom.connect(tok.url, tok.token);
    camDevFX = camFXStart(camStream.getVideoTracks()[0], camFXState);
    camDevPaintPreview();
    await camRoom.localParticipant.publishTrack(camDevFX ? camDevFX.track : camStream.getVideoTracks()[0], { name: 'camera', source: 'camera' });
    if (state) state.textContent = 'الكاميرا شغالة — سيب الشاشة دي مفتوحة';
  } catch (e) {
    if (state) state.textContent = e && e.message === 'not_host' ? 'الحساب ده مش صاحب البث' : 'مش قادر أوصل الكاميرا بالبث — جرّب تاني';
  }
}
function camDevPaintPreview() {
  const v = $('#camVideo');
  if (!v) return;
  const st = camFXState;
  v.style.filter = camFXCss(st);
  v.style.transform = (st.mirror ? 'scaleX(-1) ' : '') + 'scale(' + Math.max(1, st.zoom || 1) + ')';
}
/* changing resolution or framerate needs a fresh track on the camera device too */
async function camDevRebuild() {
  if (!camRoom || !camStream) return false;
  const old = camDevFX;
  const fx = camFXStart(camStream.getVideoTracks()[0], camFXState);
  if (!fx) return false;
  try { await camRoom.localParticipant.publishTrack(fx.track, { name: 'camera', source: 'camera' }); }
  catch { fx.stop(); return false; }
  if (old) { old.on = false; if (old.raf) cancelAnimationFrame(old.raf); try { old.track.stop(); } catch {} }
  camDevFX = fx;
  camDevPaintPreview();
  return true;
}
if ($('#camFxBtn')) $('#camFxBtn').onclick = () => {
  const wasRes = camFXState.res + ':' + camFXState.fps;
  openCamFxSheet();
  const prevClose = window.__sheetBack;
  window.__sheetBack = () => {
    if (prevClose) { try { prevClose(); } catch {} }
    camDevPaintPreview();
    if (wasRes !== camFXState.res + ':' + camFXState.fps) camDevRebuild().catch(() => {});
  };
};
function stopCameraMode() {
  if (camDevFX) { camDevFX.stop(); camDevFX = null; }
  try { camStream && camStream.getTracks().forEach(t => t.stop()); } catch {}
  camStream = null;
  try { camRoom && camRoom.disconnect(); } catch {}
  camRoom = null;
  const v = $('#camVideo'); if (v) v.srcObject = null;
  location.href = '/';
}
if ($('#railCamFx')) $('#railCamFx').onclick = () => openCamFxSheet();
if ($('#camStop')) $('#camStop').onclick = stopCameraMode;
if ($('#camFlip')) $('#camFlip').onclick = async () => {
  camFacing = camFacing === 'user' ? 'environment' : 'user';
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: camFacing }, audio: false });
    const t = next.getVideoTracks()[0];
    if (camStream) camStream.getTracks().forEach(x => x.stop());
    camStream = next;
    if (camDevFX) { camDevFX.on = false; if (camDevFX.raf) cancelAnimationFrame(camDevFX.raf); try { camDevFX.track.stop(); } catch {} camDevFX = null; }
    camDevFX = camFXStart(t, camFXState);
    camDevPaintPreview();
    if (camRoom && camRoom.localParticipant) {
      const pubs = camRoom.localParticipant.videoTrackPublications;
      for (const p of pubs.values()) { try { await camRoom.localParticipant.unpublishTrack(p.track, true); } catch {} }
      await camRoom.localParticipant.publishTrack(camDevFX ? camDevFX.track : t, { name: 'camera', source: 'camera' });
    }
    const v = $('#camVideo'); if (v) { v.srcObject = next; v.play().catch(() => {}); }
  } catch { toast('الكاميرا التانية مش متاحة'); }
};
if ($('#camAdd')) $('#camAdd').onclick = () => {
  const inp = $('#camLink'); if (inp) inp.value = camLinkFor(roomId);
  $('#camSheet').classList.add('on');
};
if ($('#camClose')) $('#camClose').onclick = () => $('#camSheet').classList.remove('on');
if ($('#camCopy')) $('#camCopy').onclick = async () => {
  const v = ($('#camLink') || {}).value || '';
  try { await navigator.clipboard.writeText(v); toast('اللينك اتنسخ'); } catch { toast('انسخه من فوق'); }
};

/* ---------- camera picture: what leaves the phone is a canvas, so the look travels with the stream ---------- */
const CAM_FILTERS = {
  none: { label: 'بدون', css: '' },
  warm: { label: 'دافي', css: 'sepia(.28) saturate(1.18) contrast(1.05)' },
  cool: { label: 'بارد', css: 'hue-rotate(-14deg) saturate(1.08) brightness(1.03)' },
  mono: { label: 'أبيض وأسود', css: 'grayscale(1) contrast(1.12)' },
  cine: { label: 'سينمائي', css: 'contrast(1.18) saturate(.88) brightness(.94) sepia(.12)' },
  neon: { label: 'نيون', css: 'saturate(1.75) hue-rotate(10deg) contrast(1.12) brightness(1.04)' }
};
const CAM_FX_DEFAULT = { mirror: false, zoom: 1, filter: 'none', bright: 1, contrast: 1, sat: 1, smooth: 0, res: 720, fps: 30 };
let camFX = null;                       /* the running canvas pipeline for the host's own camera */
const camFXState = (() => {
  try { return Object.assign({}, CAM_FX_DEFAULT, JSON.parse(localStorage.getItem('alhawa_camfx') || '{}')); }
  catch { return Object.assign({}, CAM_FX_DEFAULT); }
})();
function camFXSave() { try { localStorage.setItem('alhawa_camfx', JSON.stringify(camFXState)); } catch {} }
function camFXCss(st) {
  const f = (CAM_FILTERS[st.filter] || CAM_FILTERS.none).css;
  return 'brightness(' + st.bright + ') contrast(' + st.contrast + ') saturate(' + st.sat + ')' +
    (st.smooth > 0 ? ' blur(' + st.smooth + 'px)' : '') + (f ? ' ' + f : '');
}
function camFXStart(videoTrack, st) {
  if (!videoTrack) return null;
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
  v.srcObject = new MediaStream([videoTrack]);
  v.play().catch(() => {});
  const h = st.res >= 1080 ? 1080 : 720;
  const cv = document.createElement('canvas');
  cv.width = Math.round(h * 16 / 9); cv.height = h;
  const ctx = cv.getContext('2d');
  const fx = { st, cv, ctx, v, on: true, src: videoTrack };
  const draw = () => {
    if (!fx.on) return;
    const w = cv.width, hh = cv.height;
    const z = Math.max(1, Math.min(3, st.zoom || 1));
    const sw = w / z, sh = hh / z;
    ctx.save();
    ctx.filter = camFXCss(st);
    if (st.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    try { ctx.drawImage(v, (w - sw) / 2, (hh - sh) / 2, sw, sh, 0, 0, w, hh); } catch {}
    ctx.restore();
    fx.raf = requestAnimationFrame(draw);
  };
  draw();
  fx.stream = cv.captureStream(Math.max(15, Math.min(60, st.fps || 30)));
  fx.track = fx.stream.getVideoTracks()[0];
  fx.stop = () => {
    fx.on = false;
    if (fx.raf) cancelAnimationFrame(fx.raf);
    try { fx.track.stop(); } catch {}
    try { fx.src.stop(); } catch {}
  };
  return fx;
}
/* the host's camera goes out as the canvas track instead of the raw camera track */
async function camFXAttachHost() {
  if (!lk || !isHost || camFX) return false;
  let pub = null;
  lk.localParticipant.videoTrackPublications.forEach(p => { if (!pub && p.track && p.track.mediaStreamTrack) pub = p; });
  if (!pub) return false;
  let clone;
  try { clone = pub.track.mediaStreamTrack.clone(); } catch { return false; }
  const fx = camFXStart(clone, camFXState);
  if (!fx) return false;
  try { await lk.localParticipant.unpublishTrack(pub.track, true); } catch {}
  try { await lk.localParticipant.publishTrack(fx.track, { name: 'camera', source: 'camera' }); }
  catch { fx.stop(); return false; }
  camFX = fx;
  const sv = $('#stageVideo');
  if (sv) { sv.srcObject = new MediaStream([fx.track]); sv.play().catch(() => {}); }
  camFXSave();
  return true;
}
/* resolution and framerate cannot change inside a running track: rebuild it and swap the publication */
async function camFXRebuild() {
  if (!camFX || !lk) return false;
  const old = camFX;
  const fx = camFXStart(old.src, camFXState);
  if (!fx) return false;
  try { await lk.localParticipant.unpublishTrack(old.track, false); } catch {}
  try { await lk.localParticipant.publishTrack(fx.track, { name: 'camera', source: 'camera' }); }
  catch { fx.stop(); return false; }
  old.on = false;
  if (old.raf) cancelAnimationFrame(old.raf);
  try { old.track.stop(); } catch {}
  camFX = fx;
  const sv = $('#stageVideo');
  if (sv) { sv.srcObject = new MediaStream([fx.track]); sv.play().catch(() => {}); }
  return true;
}
function camFXDetach() { if (camFX) { camFX.stop(); camFX = null; } }

function openCamFxSheet() {
  const st = camFXState;
  const row = (label, inner) => '<div class="fxrow"><div class="fxlbl">' + label + '</div>' + inner + '</div>';
  const chips = Object.keys(CAM_FILTERS).map(k =>
    '<button class="fxchip' + (st.filter === k ? ' on' : '') + '" data-f="' + k + '">' + CAM_FILTERS[k].label + '</button>').join('');
  const sl = (id, val, min, max, step) =>
    '<input class="fxrange" id="' + id + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '">';
  openSheet('إعدادات الكاميرا', `
    <div class="fxwrap">
      <div class="fxsec">الشكل</div>
      <div class="fxchips">${chips}</div>
      ${row('مرايا', '<button class="fxtog' + (st.mirror ? ' on' : '') + '" id="fxMirror">' + (st.mirror ? 'مقفول' : 'مفتوح') + '</button>')}
      ${row('زووم', sl('fxZoom', st.zoom, 1, 3, 0.1) + '<span class="fxval" id="fxZoomV">' + Number(st.zoom).toFixed(1) + '×</span>')}
      <div class="fxsec">الضوء واللون</div>
      ${row('سطوع', sl('fxBright', st.bright, 0.6, 1.6, 0.02) + '<span class="fxval" id="fxBrightV">' + Math.round(st.bright * 100) + '%</span>')}
      ${row('تباين', sl('fxContrast', st.contrast, 0.6, 1.8, 0.02) + '<span class="fxval" id="fxContrastV">' + Math.round(st.contrast * 100) + '%</span>')}
      ${row('تشبع', sl('fxSat', st.sat, 0, 2, 0.02) + '<span class="fxval" id="fxSatV">' + Math.round(st.sat * 100) + '%</span>')}
      ${row('تنعيم', sl('fxSmooth', st.smooth, 0, 6, 0.5) + '<span class="fxval" id="fxSmoothV">' + (st.smooth ? st.smooth + 'px' : 'مقفول') + '</span>')}
      <div class="fxsec">الجودة</div>
      <div class="fxchips" id="fxRes">${[720, 1080].map(r => '<button class="fxchip' + (st.res === r ? ' on' : '') + '" data-r="' + r + '">' + (r === 720 ? '٧٢٠p' : '١٠٨٠p') + '</button>').join('')}</div>
      <div class="fxchips" id="fxFps" style="margin-top:8px">${[24, 30].map(f => '<button class="fxchip' + (st.fps === f ? ' on' : '') + '" data-p="' + f + '">' + f + ' فريم</button>').join('')}</div>
      <button class="btn ghost fxreset" id="fxReset">رجّع الافتراضي</button>
      <div class="fxnote">${camFX ? 'التغيير بيظهر في البث على طول' : 'الشكل بيتحفظ ويتطبق أول ما الكاميرا تشتغل'}</div>
    </div>`, slot => {
      slot.querySelectorAll('.fxchip[data-f]').forEach(b => b.onclick = () => {
        camFXState.filter = b.dataset.f;
        slot.querySelectorAll('.fxchip[data-f]').forEach(x => x.classList.toggle('on', x === b));
        camFXSave();
      });
      const mir = slot.querySelector('#fxMirror');
      if (mir) mir.onclick = () => {
        camFXState.mirror = !camFXState.mirror;
        mir.classList.toggle('on', camFXState.mirror);
        mir.textContent = camFXState.mirror ? 'مقفول' : 'مفتوح';
        camFXSave();
      };
      const bind = (id, key, fmt, toVal) => {
        const el = slot.querySelector('#' + id);
        if (!el) return;
        el.oninput = () => {
          const v = toVal ? toVal(Number(el.value)) : Number(el.value);
          camFXState[key] = v;
          const lab = slot.querySelector('#' + id + 'V');
          if (lab) lab.textContent = fmt(v);
        };
        el.onchange = () => camFXSave();
      };
      bind('fxZoom', 'zoom', v => v.toFixed(1) + '×');
      bind('fxBright', 'bright', v => Math.round(v * 100) + '%');
      bind('fxContrast', 'contrast', v => Math.round(v * 100) + '%');
      bind('fxSat', 'sat', v => Math.round(v * 100) + '%');
      bind('fxSmooth', 'smooth', v => (v ? v + 'px' : 'مقفول'));
      slot.querySelectorAll('#fxRes .fxchip').forEach(b => b.onclick = async () => {
        if (camFXState.res === Number(b.dataset.r)) return;
        camFXState.res = Number(b.dataset.r);
        slot.querySelectorAll('#fxRes .fxchip').forEach(x => x.classList.toggle('on', x === b));
        camFXSave();
        toast('بغيّر الدقة…');
        const ok = await camFXRebuild();
        toast(ok ? 'الدقة بقت ' + (camFXState.res === 1080 ? '١٠٨٠p' : '٧٢٠p') : 'مش قادر أغيّر الدقة دلوقتي');
      });
      slot.querySelectorAll('#fxFps .fxchip').forEach(b => b.onclick = async () => {
        if (camFXState.fps === Number(b.dataset.p)) return;
        camFXState.fps = Number(b.dataset.p);
        slot.querySelectorAll('#fxFps .fxchip').forEach(x => x.classList.toggle('on', x === b));
        camFXSave();
        const ok = await camFXRebuild();
        toast(ok ? 'الفريمات بقت ' + camFXState.fps : 'مش قادر أغيّر الفريمات دلوقتي');
      });
      const rst = slot.querySelector('#fxReset');
      if (rst) rst.onclick = async () => {
        Object.assign(camFXState, CAM_FX_DEFAULT);
        camFXSave();
        openCamFxSheet();
        await camFXRebuild();
        toast('رجّعت الإعدادات الافتراضية');
      };
    });
}

/* the host's stage: every other camera becomes a tile, and the host picks which one is the scene */
const camFeeds = new Map();
function camTileRender() {
  const rail = $('#camRail');
  if (!rail) return;
  const list = Array.from(camFeeds.entries());
  if (!isHost || !list.length) { rail.style.display = 'none'; rail.innerHTML = ''; return; }
  rail.style.display = 'flex';
  rail.innerHTML = list.map(([id, f]) => `<div data-cam="${esc(id)}" style="position:relative;width:56px;height:76px;border-radius:10px;overflow:hidden;flex:0 0 auto;border:2px solid ${f.main ? 'var(--acc)' : 'rgba(255,255,255,.22)'};background:#000">
      <video autoplay playsinline muted data-camvid="${esc(id)}" style="width:100%;height:100%;object-fit:cover"></video>
      <div style="position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,.62);font-size:8.5px;font-weight:900;text-align:center;padding:2px 0">${f.main ? 'في المشهد' : 'كاميرا'}</div>
    </div>`).join('');
  list.forEach(([id, f]) => {
    const v = rail.querySelector('[data-camvid="' + id + '"]');
    if (v && f.track) { try { f.track.attach(v); } catch {} }
  });
}
function camMakeMain(id) {
  camFeeds.forEach((f, k) => { f.main = (k === id); });
  const f = camFeeds.get(id);
  if (f && f.track) {
    const v = $('#stageVideo');
    try { f.track.detach(v); } catch {}
    try { f.track.attach(v); } catch {}
    v.muted = true; v.play().catch(() => {});
    showVidFallback(false);
    toast('الكاميرا بقت في المشهد');
  }
  camTileRender();
}
if ($('#camRail')) $('#camRail').onclick = e => {
  const box = e.target.closest('[data-cam]');
  if (!box) return;
  camMakeMain(box.getAttribute('data-cam'));
};

function attachTrack(track) {
  try {
    const mt = track.mediaStreamTrack; if (!mt) return;
    /* echo: the host's own mic and system audio are local tracks. Playing them back is the
       feedback loop the broadcaster hears — only other people's audio ever reaches a speaker. */
    if (track.kind === 'audio' && track.participant && track.participant.isLocal) return;
    if (track.kind === 'video') {
      /* a camera the host picked for the scene keeps the stage: his own preview never steals it back */
      if (isHost && camFeeds.size && Array.from(camFeeds.values()).some(f => f.main)) return;
      videoAttached = true; showVidFallback(false);
      const v = $('#stageVideo'); v.muted = true;
      v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.autoplay = true;
      const st = v.srcObject instanceof MediaStream ? v.srcObject : new MediaStream();
      st.getVideoTracks().forEach(t => st.removeTrack(t));
      st.addTrack(mt); v.srcObject = st;
      mark('frame');
      const p = v.play();
      if (p && p.catch) p.catch(() => { showTapToPlay(); });
    } else if (track.kind === 'audio') {
      const a = $('#remoteAudio'); a.srcObject = new MediaStream([mt]);
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    }
  } catch (e) { console.error('attach', e); }
}
/* coming back to the tab must re-announce the stream immediately, not wait for the next tick */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && roomId) { try { api('/api/rooms/' + roomId + '/heartbeat', { method: 'POST', body: JSON.stringify({ viewers: lk ? lk.numParticipants : 1 }) }).catch(() => {}); } catch {} }
});
function startHeartbeat() {
  if (hbTimer) clearInterval(hbTimer);
  const ping = async () => { if (!roomId) return; try { await api('/api/rooms/' + roomId + '/heartbeat', { method: 'POST', body: JSON.stringify({ viewers: lk ? lk.numParticipants : 1 }) }); } catch (e) { if (e instanceof TypeError) noteFail(); } };
  ping(); hbTimer = setInterval(ping, 20000);
}
function elapsed(from) {
  const m = Math.max(0, Math.floor((Date.now() - from) / 60000));
  return m < 1 ? 'بث من ثواني' : 'بث من ' + m + ' دقيقة';
}


async function pollRound() {
  if (!roomId) return;
  try {
    const r = await api('/api/rooms/' + roomId + '/round');
    const b = $('#roundBanner');
    if (r.active) {
      b.classList.remove('hidden');
      const top = r.scores[0];
      $('#roundTitle').textContent = 'جولة شغالة — اللي بيبعت أكتر بيكسب';
      $('#roundSub').textContent = top ? ('المتصدر: ' + top.name + ' · ' + top.coins + ' كوين') : 'مفيش هدايا في الجولة لسه';
      const left = Math.max(0, Math.floor((r.endsAt - Date.now()) / 1000));
      $('#roundTime').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    } else if (r.winner) {
      b.classList.remove('hidden');
      $('#roundTitle').textContent = 'خلصت الجولة';
      $('#roundSub').textContent = 'كسب ' + r.winner.name + ' بـ ' + r.winner.coins + ' كوين';
      $('#roundTime').textContent = 'تم';
    } else {
      b.classList.add('hidden');
    }
  } catch {}
}
async function pollBattle() {
  if (!roomId) return;
  try {
    const { battle } = await api('/api/rooms/' + roomId + '/battle');
    const strip = $('#battleStrip');
    if (!battle || !battle.hosts || battle.hosts.length < 2) { if (strip) { strip.hidden = true; strip.innerHTML = ''; } battleTarget = null; return; }
    const active = battle.endsAt && battle.endsAt > Date.now();
    const left = active ? Math.max(0, Math.floor((battle.endsAt - Date.now()) / 1000)) : 0;
    if (!battleTarget || !battle.hosts.some(h => h.id === battleTarget)) battleTarget = null;
    strip.hidden = false;
    strip.innerHTML = battle.hosts.map(h => {
      const coins = (battle.scores && battle.scores[h.id]) || 0;
      return `<div class="bhost${battleTarget === h.id ? ' on' : ''}" data-bh="${h.id}">
        <span>${esc(h.name)}</span><span class="bc">${coins}</span></div>`;
    }).join('') + (active ? `<div class="bhost" style="border-color:rgba(255,198,61,.5);color:#FFDC85">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</div>` : '');
    $$('#battleStrip [data-bh]').forEach(el => el.onclick = () => {
      battleTarget = battleTarget === el.dataset.bh ? null : el.dataset.bh;
      pollBattle();
    });
    if (!active && battle.winner && !battle._shown) {
      toast('كسب الجولة: ' + battle.winner.name + ' بـ ' + battle.winner.coins + ' كوين');
      battle._shown = true;
    }
  } catch {}
}

async function openBattleSheet() {
  if (!roomId) return;
  const sheet = $('#battleSheet');
  sheet.classList.add('on');
  let rooms = [], roomsFailed = false;
  try { rooms = (await api('/api/rooms')).rooms; } catch { roomsFailed = true; }
  if (roomsFailed && $('#battleHosts')) $('#battleHosts').innerHTML = '<div class="row-item"><div class="tt"><div class="t2">مش قادر أجيب المذيعين المتاحين — اتأكد من النت وافتح الشيت تاني</div></div></div>';
  const mine = rooms.find(r => r.id === roomId);
  const { battle } = await api('/api/rooms/' + roomId + '/battle').catch(() => ({ battle: null }));
  const inBattle = battle ? battle.hosts.map(h => h.id) : [mine?.hostId || ''];
  const others = rooms.filter(r => r.id !== roomId && !inBattle.includes(r.hostId));
  if ($('#battleSlots')) $('#battleSlots').textContent = inBattle.length + '/4';
  if ($('#battleHosts')) $('#battleHosts').innerHTML = others.length ? others.map(r => `<div class="row-item" data-inv="${r.hostId}">
    <div class="avwrap">${avin(r.hostName, 38)}</div>
    <div class="tt"><div class="t1">${esc(r.hostName)}</div><div class="t2">${esc(r.title)} · ${r.viewers} مشاهد</div></div>
    <div class="btn sm" style="padding:0 14px">اعزم</div></div>`).join('')
    : '<div class="row-item"><div class="tt"><div class="t2">مفيش مذيعين تانيين بيبثوا دلوقتي — لازم يبقى فيه مذيع شغال عشان تعزمه</div></div></div>';
  $$('#battleHosts [data-inv]').forEach(el => el.onclick = async () => {
    try { const r = await api('/api/rooms/' + roomId + '/battle/invite', { method: 'POST', body: JSON.stringify({ hostId: el.dataset.inv }) }); toast('العزومة راحت لـ ' + r.invited); el.style.opacity = '.45'; el.style.pointerEvents = 'none'; }
    catch (e) { toast(e.message === 'host_not_live' ? 'المذيع مش بيبث دلوقتي' : e.message === 'battle_full' ? 'الجولة كاملة (4 مذيعين)' : 'مش قادر أبعت العزومة'); }
  });
}
if ($('#battleSheet')) $('#battleSheet').onclick = e => { if (e.target.id === 'battleSheet') e.currentTarget.classList.remove('on'); };
if ($('#battleStartBtn')) $('#battleStartBtn').onclick = async () => {
  try { await api('/api/rooms/' + roomId + '/battle/start', { method: 'POST' }); toast('بدأت الجولة — 4 دقايق'); $('#battleSheet').classList.remove('on'); pollBattle(); }
  catch (e) { toast(e.message === 'not_in_battle' ? 'انت مش في الجولة دي' : 'مش قادر أبدأ الجولة'); }
};

$('#railRound').onclick = async () => {
  if (isHost) return openBattleSheet();
  try { await api('/api/rooms/' + roomId + '/round', { method: 'POST', body: JSON.stringify({ action: 'start' }) }); toast('بدأت جولة 3 دقايق'); pollRound(); }
  catch { toast('مش قادر أبدأ الجولة'); }
};


let followingHost = false;
async function renderFollowButton() {
  const btn = $('#followBtn');
  if (!btn) return;
  if (isHost || !roomMeta) { btn.style.display = 'none'; return; }
  btn.style.display = 'flex';
  btn.textContent = followingHost ? 'متابع' : 'متابعة';
  btn.classList.toggle('ok', followingHost);
}
async function toggleFollow() {
  if (!roomMeta) return;
  try {
    const d = await api('/api/follow', { method: 'POST', body: JSON.stringify({ userId: roomMeta.hostId, follow: !followingHost }) });
    followingHost = d.following;
    renderFollowButton();
    toast(followingHost ? 'بقيت متابع ' + roomMeta.hostName : 'شيلت المتابعة');
  } catch { toast('مش قادر أعمل ده'); }
}

async function loadTeam() {
  try {
    const d = await api('/api/teams/mine');
    const t = d.team;
    if ($('#teamSub')) $('#teamSub').textContent = t ? (t.name + ' · ' + t.members.length + ' عضو') : 'اعمل فريق أو انضم بكود';
    if (!$('#teamBody')) return;
    if (!t) {
      if ($('#teamRank')) $('#teamRank').textContent = '';
      $('#teamBody').innerHTML = `<div class="field"><svg class="ic" style="width:18px;height:18px;stroke:#A89689"><use href="#i-users"/></svg>
        <input id="teamName" placeholder="اسم الفريق" maxlength="24"></div>
        <div class="cta" id="teamCreate" style="margin-top:10px;height:46px">أنشئ فريق</div>
        <div style="height:1px;background:var(--line);margin:16px 0"></div>
        <div class="sub" style="font-size:11.5px;margin-bottom:6px">عندك كود فريق؟</div>
        <div class="field"><svg class="ic" style="width:18px;height:18px;stroke:#A89689"><use href="#i-spark"/></svg>
          <input id="teamCode" placeholder="كود الفريق (6 حروف)" maxlength="6" style="text-transform:uppercase"></div>
        <div class="cta" id="teamJoin" style="margin-top:10px;height:46px">انضم للفريق</div>`;
      $('#teamCreate').onclick = async () => {
        const name = ($('#teamName').value || '').trim();
        if (name.length < 2) return toast('اكتب اسم فريق');
        try { await api('/api/teams', { method: 'POST', body: JSON.stringify({ name }) }); toast('الفريق اتعمل'); loadTeam(); }
        catch (e) { toast(e.message === 'already_in_team' ? 'انت في فريق بالفعل' : 'مش قادر أعمل فريق'); }
      };
      $('#teamJoin').onclick = async () => {
        const code = ($('#teamCode').value || '').trim().toUpperCase();
        if (code.length < 4) return toast('اكتب كود الفريق');
        try { await api('/api/teams/join', { method: 'POST', body: JSON.stringify({ code }) }); toast('انضميت للفريق'); loadTeam(); }
        catch (e) { toast(e.message === 'bad_code' ? 'الكود غلط' : e.message === 'already_in_team' ? 'انت في فريق بالفعل' : 'مش قادر أنضم'); }
      };
      return;
    }
    if ($('#teamRank')) $('#teamRank').textContent = d.rank ? ('المركز ' + d.rank + ' من ' + d.count) : '';
    $('#teamBody').innerHTML = `<div class="card" style="text-align:center;padding:14px">
      <div style="font-size:16px;font-weight:900">${esc(t.name)}</div>
      <div class="sub" style="margin-top:4px;font-size:11.5px">${t.coins || 0} كوين من هدايا الأعضاء</div>
      <div class="row" style="justify-content:center;gap:8px;margin-top:10px">
        <div class="pill" style="height:32px;border-radius:11px;gap:6px">كود: <b dir="ltr">${esc(t.code)}</b></div>
      </div></div>
      <div class="secthead" style="margin-top:12px"><div class="h3">الأعضاء (${t.members.length})</div></div>
      <div class="rows">${t.members.map(m => `<div class="row-item"><div class="avwrap">${avin(m.name, 34)}</div>
        <div class="tt"><div class="t1">${esc(m.name)}${m.id === t.ownerId ? ' <span class="utitle">قائد</span>' : ''}</div></div>
        <div class="val" style="font-size:11px">مستوى ${levelFromXp(m.xp)}</div></div>`).join('')}</div>
      <div class="cta" id="teamLeave" style="margin-top:12px;height:44px;background:rgba(255,255,255,.08);color:#FFB3B3">اسيب الفريق</div>`;
    $('#teamLeave').onclick = async () => {
      try { await api('/api/teams/leave', { method: 'POST', body: '{}' }); toast('سيبت الفريق'); loadTeam(); } catch { toast('مش قادر أسيب الفريق'); }
    };
  } catch {
    if ($('#teamBody')) { $('#teamBody').innerHTML = netErrHtml('net_loadTeam', 'مش قادر أجيب الفريق. اتأكد من النت وجرّب تاني.'); bindNetRetry('net_loadTeam', loadTeam); }
  }
}
function levelFromXp(xp) {
  const steps = [0, 50, 150, 350, 700, 1200, 2000, 3200, 5000, 7500, 11000, 16000, 23000, 32000, 45000];
  let lv = 1;
  for (let i = 0; i < steps.length; i++) if ((xp || 0) >= steps[i]) lv = i + 1;
  return lv;
}
async function loadPrefs() {
  try {
    const d = await api('/api/me');
    const tg = $('.toggle[data-toggle="notif"]');
    if (tg && d.prefs && typeof d.prefs.notif === 'boolean') tg.classList.toggle('on', d.prefs.notif);
  } catch { toast('مش قادر أجيب إعداداتك — جرّب تاني'); }
}
const INFO = {
  privacy: { t: 'الخصوصية والأمان', b: 'بنحفظ اسمك وكوينزك وسجل هداياك وأرباحك عشان التطبيق يشتغل. مش بنطلب رقم موبايل ولا إيميل، والدخول بالاسم بس. أي حد يعرف اسمك يقدر يدخل بيه، فمتبلّغش حد اسمك لو مش عايزه يدخل حسابك. كل عملية إدارية على حسابك (حظر، تعديل كوينز، إنهاء بث) بتتسجل في سجل مراجعة.' },
  help: { t: 'المساعدة', b: 'لو البث مش راضي يفتح: اتأكد من النت وجرب تقفل وتفتح. لو الهدية مش راضية تتبعت: بص على رصيد الكوينز. الشحن متوقف مؤقتًا لحد ما رقم التحويل يتظبط. لو حسابات: اضغط مطوّل على أي رسالة في الشات عشان تبلّغ أو تحظر صاحبها.' },
  about: { t: 'عن على الهوا', b: 'على الهوا — بث مباشر عربي: بث بالكاميرا أو بمشاركة الشاشة، هدايا، جولات، سوبر شات، كليبس، ومسابقة أسبوعية. النسخة 1.0.' }
};
$$('[data-info]').forEach(el => el.onclick = () => {
  const info = INFO[el.dataset.info];
  if (!info) return;
  $('#infoTitle').textContent = info.t;
  $('#infoBody').textContent = info.b;
  $('#infoSheet').classList.add('on');
});
if ($('#infoSheet')) $('#infoSheet').onclick = e => { if (e.target.id === 'infoSheet') e.currentTarget.classList.remove('on'); };
if ($('#infoClose')) $('#infoClose').onclick = () => $('#infoSheet').classList.remove('on');

if ($('.toggle[data-toggle="notif"]')) {
  const tg = $('.toggle[data-toggle="notif"]');
  tg.onclick = async () => {
    const on = !tg.classList.contains('on');
    tg.classList.toggle('on', on);
    try { await api('/api/prefs', { method: 'POST', body: JSON.stringify({ notif: on }) }); toast(on ? 'إشعارات البث اتفعّلت' : 'إشعارات البث اتقفلت'); }
    catch { tg.classList.toggle('on', !on); toast('مش قادر أحفظ الإعداد'); }
  };
}

if ($('#teamSheet')) $('#teamSheet').onclick = e => { if (e.target.id === 'teamSheet') e.currentTarget.classList.remove('on'); };
if ($('#teamRow')) $('#teamRow').onclick = () => { $('#teamSheet').classList.add('on'); loadTeam(); };

/* ---------- referral coupons ---------- */
async function loadReferral() {
  try {
    const d = await api('/api/referral');
    if ($('#refCode')) $('#refCode').textContent = d.code;
    if ($('#refReward')) $('#refReward').textContent = 'الدعوة بتتحسب في سجلك — الكوينز بتتجاب بالشحن بس';
    if ($('#refInvited')) $('#refInvited').textContent = d.invited ? ('عزمت ' + d.invited + ' صاحب') : 'لسه معزمتش حد';
    if ($('#refSub')) $('#refSub').textContent = d.redeemed ? 'انت استخدمت كود بالفعل' : 'اعزم أصحابك على على الهوا';
    if ($('#refNote')) $('#refNote').textContent = d.redeemed ? 'انت استخدمت كود ' + d.redeemed.code + ' قبل كده' : 'الكود بيتستخدم مرة واحدة لكل حساب';
  } catch {
    if ($('#refCode')) $('#refCode').textContent = '—';
    if ($('#refSub')) $('#refSub').textContent = 'مش قادر أجيب كود الإحالة — جرّب تاني';
  }
}
if ($('#refSheet')) $('#refSheet').onclick = e => { if (e.target.id === 'refSheet') e.currentTarget.classList.remove('on'); };
if ($('#refRow')) $('#refRow').onclick = () => { $('#refSheet').classList.add('on'); loadReferral(); };
if ($('#refCopy')) $('#refCopy').onclick = async () => {
  const code = $('#refCode').textContent.trim();
  try { await navigator.clipboard.writeText(code); toast('اتنسخ الكود'); }
  catch { toast('الكود: ' + code); }
};
if ($('#refRedeem')) $('#refRedeem').onclick = async () => {
  const code = ($('#refInput').value || '').trim().toUpperCase();
  if (code.length < 4) return toast('اكتب الكود');
  try {
    const r = await api('/api/referral/redeem', { method: 'POST', body: JSON.stringify({ code }) });
    setCoins(r.coins);
    toast('اتسجلت دعوة ' + r.inviter + ' — أهلًا بيك');
    loadReferral();
  } catch (e) {
    const m = { already_redeemed: 'انت استخدمت كود قبل كده', own_code: 'ده كودك انت', bad_code: 'الكود غلط' };
    toast(m[e.message] || 'مش قادر أستخدم الكود');
  }
};

/* ---------- weekly tournament ---------- */
async function loadTournament() {
  try {
    const d = await api('/api/tournament');
    const leftMs = Math.max(0, d.end - Date.now());
    const days = Math.floor(leftMs / 86400000), hrs = Math.floor((leftMs % 86400000) / 3600000);
    if ($('#tournLeft')) $('#tournLeft').textContent = leftMs > 0 ? (days > 0 ? ('باقي ' + days + ' يوم') : ('باقي ' + hrs + ' ساعة')) : 'خلصت';
    if ($('#tournPrizes')) $('#tournPrizes').textContent = (d.prizes || []).map((p, i) => (i + 1) + ') ' + p).join(' · ') + ' كوين';
    const lw = d.lastWeek && d.lastWeek.winners && d.lastWeek.winners.length ? d.lastWeek.winners : null;
    if ($('#tournLast') ) $('#tournLast').innerHTML = lw ? ('<div class="secthead" style="margin-top:0"><div class="h3">فايزين الأسبوع اللي فات</div></div>' + lw.map(w => `<div class="row-item"><div class="ti" style="font-weight:900;color:#FFC63D">${w.rank}</div><div class="tt"><div class="t1">${esc(w.name)}</div><div class="t2">+${w.prize} كوين</div></div><div class="val" style="color:#FFDC85">${w.coins}</div></div>`).join('')) : '';
    const rows = (d.rows || []).map((r, i) => `<div class="row-item">
      <div class="ti" style="font-weight:900;color:${i === 0 ? '#FFC63D' : (i === 1 ? '#D7DCE6' : (i === 2 ? '#E0A46A' : 'var(--dim)'))}">${i + 1}</div>
      <div class="tt"><div class="t1">${esc(r.name)}</div>${r.prize ? `<div class="t2">+${r.prize} كوين جائزة</div>` : ''}</div>
      <div class="val" style="color:#FFDC85">${r.coins}</div></div>`).join('');
    if ($('#tournRows')) $('#tournRows').innerHTML = rows || '<div class="row-item"><div class="tt"><div class="t2">مفيش مذيعين مشاركين الأسبوع ده لسه — كن أول واحد</div></div></div>';
    if ($('#tournEnter')) {
      const live = (window.__liveRoomId || null);
      $('#tournEnter').textContent = live ? 'شارك ببثك الحالي' : 'ابدأ بث عشان تشارك';
    }
  } catch {
    if ($('#tournRows')) { $('#tournRows').innerHTML = netErrHtml('net_loadTournament', 'مش قادر أجيب المسابقة. اتأكد من النت وجرّب تاني.'); bindNetRetry('net_loadTournament', loadTournament); }
  }
}
if ($('#tournEnter')) $('#tournEnter').onclick = async () => {
  if (!window.__liveRoomId) return toast('ابدأ بث الأول وبعدين شارك');
  try { await api('/api/tournament/enter', { method: 'POST', body: JSON.stringify({ roomId: window.__liveRoomId }) }); toast('انت مشارك في مسابقة الأسبوع'); loadTournament(); }
  catch (e) { toast(e.message === 'tournament_off' ? 'المسابقة متوقفة دلوقتي' : 'مش قادر أشارك'); }
};

/* ---------- web push ---------- */
function urlB64ToUint8(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function pushState() {
  const btn = $('#pushBtn'), note = $('#pushState');
  if (!btn) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    btn.textContent = 'مش مدعوم'; note.textContent = 'المتصفح ده مش بيدعم إشعارات الموبايل';
    return;
  }
  if (Notification.permission === 'denied') { btn.textContent = 'مقفول'; note.textContent = 'الإشعارات مقفولة من إعدادات المتصفح'; return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { btn.textContent = 'مفعّل'; note.textContent = 'هيوصلك إشعار لما مذيع بتتابعه يبدأ بث'; }
    else { btn.textContent = 'فعّل'; note.textContent = 'اعرف أول ما مذيع بتتابعه يبدأ بث'; }
  } catch { btn.textContent = 'فعّل'; }
}
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return toast('المتصفح ده مش بيدعم إشعارات الموبايل');
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('من غير موافقة الإشعارات مش هتوصلك');
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('/api/push/key');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(key) });
    await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub }) });
    toast('الإشعارات اتفعلت');
    pushState();
  } catch (e) {
    toast('مش قادر أفعل الإشعارات — جرّب تاني');
  }
}
if ($('#pushRow')) $('#pushRow').onclick = enablePush;

/* PWA: installable, and the shell opens even with no connection */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

/* ---------- host tools: pinned comment, chat lock, banned words ---------- */
function paintPinned() {
  const p = roomMeta?.pinned;
  const bar = $('#pinnedBar');
  if (!bar) return;
  if (!p) { bar.style.display = 'none'; return; }
  bar.style.display = 'block';
  if ($('#pinnedTxt')) $('#pinnedTxt').textContent = p.name + ': ' + p.text;
  if ($('#pinnedClear')) $('#pinnedClear').style.display = isHost ? 'block' : 'none';
}
function paintHostStrip() {
  const strip = $('#hostStrip');
  if (!strip) return;
  if ($('#roomChat')) $('#roomChat').style.bottom = isHost ? '128px' : '';
  if (!isHost) { strip.style.display = 'none'; return; }
  strip.style.display = 'block';
  const v = $('#roomViewers')?.textContent || '0';
  const coins = roomMeta?.coins || 0;
  if ($('#hostStats')) $('#hostStats').innerHTML = '<span dir="ltr">' + v + '</span> مشاهد · <span dir="ltr">' + coins + '</span> كوين';
  /* the button is an icon: the state lives in its tooltip and its colour, never in text that would eat the icon */
  if ($('#hostLockChat')) {
    const locked = !!roomMeta?.chatLocked;
    $('#hostLockChat').setAttribute('title', locked ? 'فتح الشات' : 'قفل الشات');
    $('#hostLockChat').setAttribute('aria-label', locked ? 'فتح الشات' : 'قفل الشات');
    $('#hostLockChat').style.background = locked ? 'rgba(var(--acc-rgb),.22)' : 'rgba(255,255,255,.07)';
    $('#hostLockChat').style.borderColor = locked ? 'rgba(var(--acc-rgb),.55)' : 'rgba(255,255,255,.16)';
  }
}

/* host tools in one place: one sheet instead of hunting across the rail */
async function openHostTools() {
  let usageRow = '';
  try {
    const us = await api('/api/usage');
    const left = Math.round(us.left).toLocaleString('en-US');
    const warn = us.left <= 60;
    usageRow = `<div class="sheetrow" style="border-color:${warn ? 'rgba(255,45,85,.5)' : 'rgba(var(--acc3-rgb),.35)'}">
      <span>دقايق المشاهدة<span style="display:block;font-size:10.5px;font-weight:700;color:${warn ? '#FF9AAE' : '#8C93A3'};margin-top:2px">فاضل ${left} دقيقة الشهر ده${warn ? ' — قربت تخلص' : ''}</span></span></div>`;
  } catch {}
  const chatOn = !!roomMeta?.chatLocked;
  const giftsOff = !!roomMeta?.giftsDisabled;
  const row = (id, label, sub, on) => `<button class="sheetrow" id="${id}" style="${on ? 'border-color:rgba(var(--acc3-rgb),.5);background:rgba(var(--acc-rgb),.10)' : ''}">
      <span>${label}<span style="display:block;font-size:10.5px;font-weight:700;color:#8C93A3;margin-top:2px">${sub}</span></span>
      ${on ? '<svg class="tick"><use href="#i-check"/></svg>' : ''}</button>`;
  openSheet('أدوات البث',
    usageRow +
    row('htChat', chatOn ? 'الشات مقفول' : 'الشات مفتوح', chatOn ? 'دوس عشان تفتح الشات تاني' : 'اقفله لو فيه كلام مش مناسب', chatOn) +
    row('htGifts', giftsOff ? 'الهدايا مقفولة' : 'الهدايا مفتوحة', giftsOff ? 'دوس عشان تفتح الهدايا تاني' : 'اقفلها لو مش عايز هدايا دلوقتي', giftsOff) +
    row('htWords', 'كلمات محظورة', 'أي كلمة تضيفها بتتشال من الشات لوحدها', false) +
    row('htShare', 'مشاركة البث', 'ابعت اللينك لأصحابك', false) +
    row('htEnd', 'إنهاء البث', 'هيقفل البث على كل المشاهدين', false),
    box => {
      box.querySelector('#htChat').onclick = async () => { closeSheet(); await hostMod('lockChat', { value: !roomMeta?.chatLocked }); };
      box.querySelector('#htGifts').onclick = async () => { closeSheet(); const r = await hostMod('lockGifts', { value: !roomMeta?.giftsDisabled }); if (r) { roomMeta.giftsDisabled = !!r.giftsDisabled; toast(roomMeta.giftsDisabled ? 'الهدايا اتقفلت' : 'الهدايا اتفتحت'); } };
      box.querySelector('#htWords').onclick = () => { closeSheet(); if ($('#hostWords')) $('#hostWords').click(); };
      box.querySelector('#htShare').onclick = () => { closeSheet(); if ($('#railShare')) $('#railShare').click(); };
      box.querySelector('#htEnd').onclick = () => { closeSheet(); if ($('#roomEnd')) $('#roomEnd').click(); };
    });
}
if ($('#roomTools')) $('#roomTools').onclick = openHostTools;

async function hostMod(action, payload) {
  try {
    const r = await api('/api/rooms/' + roomId + '/moderate', { method: 'POST', body: JSON.stringify({ action, ...(payload || {}) }) });
    if (action === 'pin' || action === 'unpin') { roomMeta.pinned = r.pinned || null; paintPinned(); toast(r.pinned ? 'التعليق اتثبت' : 'التثبيت اتشال'); }
    if (action === 'lockChat') { roomMeta.chatLocked = !!r.chatLocked; paintHostStrip(); toast(r.chatLocked ? 'الشات اتقفل' : 'الشات اتفتح'); }
    if (action === 'banword') { roomMeta.bannedWords = r.bannedWords || []; paintWords(); }
    return r;
  } catch (e) { toast('مش قادر أنفذ — جرّب تاني'); return null; }
}
if ($('#pinnedClear')) $('#pinnedClear').onclick = () => hostMod('unpin');
if ($('#hostLockChat')) $('#hostLockChat').onclick = () => hostMod('lockChat', { value: !roomMeta?.chatLocked });
function paintWords() {
  const list = roomMeta?.bannedWords || [];
  if (!$('#wordList')) return;
  $('#wordList').innerHTML = list.length
    ? list.map(w => `<span class="chip on" data-word="${esc(w)}" style="cursor:pointer">${esc(w)} ✕</span>`).join('')
    : '<div class="sub" style="font-size:11px">مفيش كلمات محظورة</div>';
  $$('#wordList [data-word]').forEach(el => el.onclick = async () => { await hostMod('banword', { word: el.dataset.word, remove: true }); });
}
if ($('#hostWords')) $('#hostWords').onclick = () => { paintWords(); $('#wordsSheet').classList.add('on'); };
if ($('#wordsSheet')) $('#wordsSheet').onclick = e => { if (e.target.id === 'wordsSheet') e.currentTarget.classList.remove('on'); };
if ($('#wordAdd')) $('#wordAdd').onclick = async () => {
  const w = ($('#wordInput')?.value || '').trim();
  if (!w) return toast('اكتب الكلمة الأول');
  const r = await hostMod('banword', { word: w });
  if (r) { $('#wordInput').value = ''; toast('الكلمة اتحظرت'); }
};

/* ---------- record your own stream (nothing is uploaded) ---------- */
let srRecorder = null, srChunks = [], srTimer = null, srStartedAt = 0, srBlob = null, srExt = 'webm';

function srTick() {
  if (!srStartedAt) return;
  const s = Math.floor((Date.now() - srStartedAt) / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  if ($('#recLbl')) $('#recLbl').textContent = 'إيقاف ' + mm + ':' + ss;
}
function srReset() {
  if (srTimer) { clearInterval(srTimer); srTimer = null; }
  srStartedAt = 0;
  if ($('#recDot')) $('#recDot').style.background = '#FF2D55';
  if ($('#recLbl')) $('#recLbl').textContent = 'سجّل بثك';
}
async function srStart() {
  if (!isHost) return;
  const stream = previewStream || hostScreenStream;
  if (!stream) return toast('شغّل الكاميرا أو الشاشة الأول');
  if (srRecorder && srRecorder.state === 'recording') return;
  let mime = '';
  const tries = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const t of tries) { try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) { mime = t; break; } } catch {} }
  try {
    srRecorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 1200000 } : undefined);
  } catch { return toast('المتصفح ده مش بيسجل فيديو'); }
  srExt = mime.indexOf('mp4') === 0 ? 'mp4' : 'webm';
  srChunks = [];
  srRecorder.ondataavailable = e => { if (e.data && e.data.size) srChunks.push(e.data); };
  srRecorder.onstop = () => {
    srReset();
    if (!srChunks.length) return toast('التسجيل طلع فاضي');
    srBlob = new Blob(srChunks, { type: mime || 'video/webm' });
    const mb = srBlob.size / (1024 * 1024);
    const sizeTxt = mb >= 1 ? mb.toFixed(1) + ' ميجا' : Math.max(1, Math.round(srBlob.size / 1024)) + ' كيلو';
    if ($('#recInfo')) $('#recInfo').textContent = 'التسجيل جاهز — ' + sizeTxt + ' (' + srExt + ')';
    $('#recSheet').classList.add('on');
  };
  try { srRecorder.start(2000); } catch { return toast('مش قادر أبدأ التسجيل'); }
  srStartedAt = Date.now();
  if ($('#recDot')) $('#recDot').style.background = '#FF2D55';
  srTimer = setInterval(srTick, 1000);
  srTick();
  toast('بدأ التسجيل على جهازك');
}
function srStop() {
  try { if (srRecorder && srRecorder.state === 'recording') srRecorder.stop(); } catch {}
}
if ($('#recBtn')) $('#recBtn').onclick = () => {
  if (srRecorder && srRecorder.state === 'recording') srStop();
  else srStart();
};
if ($('#recSheet')) $('#recSheet').onclick = e => { if (e.target.id === 'recSheet') e.currentTarget.classList.remove('on'); };
function srFileName() {
  const n = (session?.user?.name || 'بث').replace(/[^\w\u0600-\u06FF]+/g, '-');
  return 'alhawa-' + n + '-' + new Date().toISOString().slice(0, 10) + '.' + srExt;
}
if ($('#recShare')) $('#recShare').onclick = async () => {
  if (!srBlob) return;
  const file = new File([srBlob], srFileName(), { type: srBlob.type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'بثي على على الهوا', text: 'بثي على على الهوا' });
      $('#recSheet').classList.remove('on');
      return;
    }
    toast('المتصفح ده مش بيدعم مشاركة الفيديو — نزّله وارفعه بنفسك');
  } catch (e) { /* the user closed the share sheet */ }
};
if ($('#recDownload')) $('#recDownload').onclick = () => {
  if (!srBlob) return;
  const url = URL.createObjectURL(srBlob);
  const a = document.createElement('a');
  a.href = url; a.download = srFileName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  $('#recSheet').classList.remove('on');
  toast('الفيديو اتحفظ على جهازك — ارفعه من هناك');
};

/* ---------- share ---------- */
function shareLink(id) { return location.origin + '/r/' + (id || roomId); }

function openShare() {
  if (!roomId) return toast('افتح بث الأول');
  const name = roomMeta?.hostName || 'مذيع';
  if ($('#shareWho')) $('#shareWho').textContent = name + ' بيبث دلوقتي — ابعت اللينك لحد يتفرج';
  $('#shareSheet').classList.add('on');
}
if ($('#wshare')) $('#wshare').onclick = openShare;
if ($('#shareSheet')) $('#shareSheet').onclick = e => { if (e.target.id === 'shareSheet') e.currentTarget.classList.remove('on'); };
if ($('#shareWa')) $('#shareWa').onclick = () => {
  const text = 'تعالى شوف بث ' + (roomMeta?.hostName || '') + ' على على الهوا: ' + shareLink();
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  $('#shareSheet').classList.remove('on');
};
if ($('#shareFb')) $('#shareFb').onclick = () => {
  window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(shareLink()), '_blank');
  $('#shareSheet').classList.remove('on');
};
if ($('#shareCopy')) $('#shareCopy').onclick = async () => {
  const link = shareLink();
  try { await navigator.clipboard.writeText(link); toast('اللينك اتنسخ'); }
  catch { toast('اللينك: ' + link); }
  $('#shareSheet').classList.remove('on');
};

/* the card WhatsApp and Facebook show: drawn in the browser, where Arabic shapes correctly */
async function buildShareCard(title, host) {
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch {}
  const W = 1200, H = 630;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#120A04'); bg.addColorStop(.55, '#2B1306'); bg.addColorStop(1, 'var(--acc)');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(950, 90, 10, 950, 90, 700);
  rg.addColorStop(0, 'rgba(255,170,70,.5)'); rg.addColorStop(1, 'rgba(var(--acc-rgb),0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  /* LIVE pill */
  g.fillStyle = '#FF2D55'; g.beginPath(); g.roundRect ? g.roundRect(72, 64, 132, 52, 26) : g.rect(72, 64, 132, 52); g.fill();
  g.fillStyle = '#fff'; g.font = '900 26px Cairo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('LIVE', 138, 91);
  /* wordmark */
  g.textAlign = 'right'; g.fillStyle = '#FFC63D'; g.font = '900 40px Cairo, sans-serif';
  g.fillText('على الهوا', W - 72, 92);
  /* title wrapped */
  const words = String(title || 'بث مباشر').split(' ');
  const lines = []; let cur = '';
  g.font = '900 74px Cairo, sans-serif'; g.textAlign = 'right'; g.direction = 'rtl';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > W - 180 && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, 3);
  g.fillStyle = '#FFFFFF';
  shown.forEach((ln, i) => g.fillText(ln, W - 90, 300 + i * 92 - (shown.length - 1) * 30));
  /* host */
  g.font = '800 40px Cairo, sans-serif'; g.fillStyle = '#FFDC85';
  g.fillText(host || '', W - 90, 470);
  g.font = '700 30px Cairo, sans-serif'; g.fillStyle = 'rgba(255,255,255,.72)';
  g.fillText('على الهوا · بث مباشر', W - 90, 545);
  return c.toDataURL('image/jpeg', 0.9);
}

async function uploadShareCard(id, title, host) {
  try {
    const data = await buildShareCard(title, host);
    await api('/api/rooms/' + id + '/share-image', { method: 'POST', body: JSON.stringify({ data }) });
    return true;
  } catch { return false; }
}

/* ---------- deep link: /?room=<id> ---------- */
async function openLinkedRoom() {
  try {
    const pm = location.pathname.match(/^\/r\/([a-z0-9]+)\/?$/);
    const rid = pm ? pm[1] : new URLSearchParams(location.search).get('room');
    if (!rid || !session) return;
    const d = await api('/api/rooms/' + encodeURIComponent(rid)).catch(() => null);
    if (!d || !d.room) return;
    if (!pm) history.replaceState({}, '', location.pathname);
    await enterRoom(rid, d.room.hostId === (session.user && session.user.id));
  } catch {}
}

/* ---------- screen broadcast ---------- */
let hostScreenStream = null, goLiveSource = 'camera';

async function publishHostScreen() {
  if (!lk || !isHost) return false;
  try {
    hostScreenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    const track = hostScreenStream.getVideoTracks()[0];
    if (!track) return false;
    // stop camera video, keep mic
    lk.localParticipant.videoTrackPublications.forEach(pub => { try { lk.localParticipant.unpublishTrack(pub.track, true); } catch {} });
    await lk.localParticipant.publishTrack(track);
    const v = $('#stageVideo');
    v.srcObject = new MediaStream([track]);
    v.play().catch(() => {});
    track.onended = () => { switchToCamera(); };
    await api('/api/rooms/' + roomId + '/mode', { method: 'POST', body: JSON.stringify({ mode: 'screen' }) }).catch(() => {});
    if ($('#screenTag')) { $('#screenTag').style.display = 'flex'; }
    if ($('#railScreenLbl')) $('#railScreenLbl').textContent = 'كاميرا';
    toast('بتشارك شاشتك');
    return true;
  } catch (e) {
    toast('مش قادر أشارك الشاشة');
    return false;
  }
}

async function switchToCamera() {
  if (!lk || !isHost) return;
  try {
    if (hostScreenStream) { hostScreenStream.getTracks().forEach(t => t.stop()); hostScreenStream = null; }
    const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    const track = cam.getVideoTracks()[0];
    await lk.localParticipant.publishTrack(track);
    const v = $('#stageVideo');
    v.srcObject = new MediaStream([track]);
    v.play().catch(() => {});
    await api('/api/rooms/' + roomId + '/mode', { method: 'POST', body: JSON.stringify({ mode: 'camera' }) }).catch(() => {});
    if ($('#screenTag')) $('#screenTag').style.display = 'none';
    if ($('#railScreenLbl')) $('#railScreenLbl').textContent = 'شاشة';
    toast('رجعت للكاميرا');
  } catch (e) { toast('مش قادر أشغّل الكاميرا'); }
}

if ($('#noCamShare')) $('#noCamShare').onclick = async () => {
  const ok = await publishHostScreen();
  if (ok && $('#noCamBanner')) $('#noCamBanner').style.display = 'none';
};
if ($('#railScreen')) $('#railScreen').onclick = () => {
  if (hostScreenStream) switchToCamera(); else publishHostScreen();
};
if ($('#srcChips')) $$('#srcChips .chip').forEach(c => c.onclick = () => {
  $$('#srcChips .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); goLiveSource = c.dataset.src || 'camera';
});

/* ---------- clips ---------- */
let recStream = null, recorder = null, recChunks = [], recTimer = null, recSeconds = 0, recDur = 15, recBlob = null;

function currentRoomStream() {
  try {
    const v = document.querySelector('#s-room.viewer') ? $('#watchVideo') || $('#stageVideo') : $('#stageVideo');
    const el = v && (v.srcObject ? v : null);
    if (el && el.srcObject) return el.srcObject;
    // fall back to any video element with a live stream
    const any = $$('video').find(x => x.srcObject && x.srcObject.getVideoTracks && x.srcObject.getVideoTracks().length);
    return any ? any.srcObject : null;
  } catch { return null; }
}

function openClipSheet() {
  if (!roomId) return toast('افتح بث الأول');
  toast('تسجيل الكليبس اتوقف — استخدم «سجّل بثك» من شاشة البث');
  return;
  const stream = currentRoomStream();
  if (!stream) return toast('مفيش فيديو متاح للتسجيل دلوقتي');
  recStream = stream;
  recBlob = null;
  $('#clipPreview').srcObject = stream;
  $('#clipSheet').classList.add('on');
  $('#clipRecBtn').style.display = 'block';
  $('#clipUploadBtn').style.display = 'none';
  $('#clipHint').textContent = 'الكليب بياخد من 15 لـ 30 ثانية وأقصى حجم 20 ميجا';
  $('#clipTimer').textContent = '00:00';
}

function stopRecording() {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
}

async function startRecording() {
  try {
    const mimes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = mimes.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    recorder = new MediaRecorder(recStream, mime ? { mimeType: mime, videoBitsPerSecond: 900000 } : undefined);
    recChunks = [];
    recorder.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
    recorder.onstop = () => {
      recBlob = new Blob(recChunks, { type: 'video/webm' });
      $('#clipUploadBtn').style.display = 'block';
      $('#clipRecBtn').textContent = 'سجّل تاني';
      $('#clipHint').textContent = 'حجم الكليب: ' + (recBlob.size / 1048576).toFixed(1) + ' ميجا';
      const url = URL.createObjectURL(recBlob);
      $('#clipPreview').srcObject = null;
      $('#clipPreview').src = url;
      $('#clipPreview').play().catch(() => {});
    };
    recorder.start();
    recSeconds = 0;
    $('#clipRecBtn').textContent = 'وقّف التسجيل';
    $('#clipUploadBtn').style.display = 'none';
    if (recTimer) clearInterval(recTimer);
    recTimer = setInterval(() => {
      recSeconds++;
      $('#clipTimer').textContent = '00:' + String(recSeconds).padStart(2, '0');
      if (recSeconds >= recDur) stopRecording();
    }, 1000);
  } catch (e) { toast('مش قادر أبدأ التسجيل'); }
}

async function uploadClip() {
  if (!recBlob) return toast('سجّل كليب الأول');
  if (recBlob.size > 20 * 1048576) { $('#clipHint').textContent = 'الكليب أكبر من 20 ميجا — جرّب مدة أقصر'; return; }
  const btn = $('#clipUploadBtn');
  btn.style.pointerEvents = 'none';
  btn.textContent = 'بيرفع…';
  try {
    const title = ($('#roomTitle')?.textContent || 'كليب').slice(0, 60);
    const res = await fetch('/api/clips?title=' + encodeURIComponent(title) + '&roomId=' + encodeURIComponent(roomId || ''), {
      method: 'POST', headers: { 'content-type': 'video/webm', ...(session ? { authorization: 'Bearer ' + session.token } : {}) }, body: recBlob
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.error === 'clip_too_large') { $('#clipHint').textContent = 'الكليب أكبر من 20 ميجا — جرّب مدة أقصر'; return; }
      if (data.error === 'clip_daily_limit') { $('#clipHint').textContent = 'رفع الكليبس النهاردة وصل حده، جرّب بكرة'; return; }
      throw new Error(data.error || res.status);
    }
    $('#clipSheet').classList.remove('on');
    toast('الكليب اترفع');
    loadClips();
  } catch (e) {
    $('#clipHint').textContent = 'الرفع فشل — جرّب تاني';
  } finally {
    btn.style.pointerEvents = '';
    btn.textContent = 'ارفع الكليب';
  }
}

async function loadClips() {
  try {
    const d = await api('/api/clips');
    if ($('#clipsCount')) $('#clipsCount').textContent = d.clips.length ? d.clips.length + ' كليب' : '';
    if (!$('#clipsGrid')) return;
    $('#clipsGrid').innerHTML = d.clips.length ? d.clips.map(c => `<div class="vcard" data-clip="${c.id}">
      <div class="thumb" style="background:#000">
        <video src="/clip/${c.id}" preload="none" muted playsinline style="width:100%;height:100%;object-fit:cover" data-clipvid="${c.id}"></video>
        <div class="tagline"><div class="live" style="background:rgba(8,11,17,.7)"><svg class="ic" style="width:11px;height:11px"><use href="#i-play"/></svg></div></div>
      </div>
      <div class="meta"><div class="vt">${esc(c.title)}</div>
        <div class="vh"><span class="n">${esc(c.userName)}</span></div></div></div>`).join('')
      : emptyBox('i-play', 'مفيش كليبس لسه', 'سجّل كليب من أي بث وهو هيظهر هنا');
    $$('#clipsGrid [data-clip]').forEach(el => el.onclick = () => openClip(el.dataset.clip));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        entries.forEach(en => {
          if (en.isIntersecting) { const v = en.target; v.preload = 'metadata'; try { v.load(); } catch {} io.unobserve(v); }
        });
      }, { rootMargin: '120px' });
      $$('#clipsGrid video[data-clipvid]').forEach(v => io.observe(v));
    }
  } catch {
    if ($('#clipsGrid')) { $('#clipsGrid').innerHTML = netErrHtml('netRetryClips', 'مش قادر أجيب الكليبس. اتأكد من النت وجرّب تاني.'); bindNetRetry('netRetryClips', loadClips); }
  }
}

async function openClip(id) {
  try {
    const d = await api('/api/clips/' + id);
    const c = d.clip;
    $('#cpTitle').textContent = c.title;
    $('#cpMeta').textContent = c.userName + ' · ' + (c.size / 1048576).toFixed(1) + ' ميجا';
    $('#cpVideo').src = '/clip/' + c.id;
    $('#clipPlayer').classList.add('on');
    $('#cpVideo').play().catch(() => {});
  } catch { toast('مش قادر أفتح الكليب'); }
}

if ($('#clipSheet')) $('#clipSheet').onclick = e => { if (e.target.id === 'clipSheet') { stopRecording(); e.currentTarget.classList.remove('on'); } };
if ($('#clipPlayer')) $('#clipPlayer').onclick = e => { if (e.target.id === 'clipPlayer') { $('#cpVideo').pause(); e.currentTarget.classList.remove('on'); } };
if ($('#cpClose')) $('#cpClose').onclick = () => { $('#cpVideo').pause(); $('#clipPlayer').classList.remove('on'); };
if ($('#clipDur')) $$('#clipDur .chip').forEach(c => c.onclick = () => { $$('#clipDur .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); recDur = Number(c.dataset.dur) || 15; });
if ($('#clipRecBtn')) $('#clipRecBtn').onclick = () => { if (recorder && recorder.state === 'recording') stopRecording(); else startRecording(); };
if ($('#clipUploadBtn')) $('#clipUploadBtn').onclick = uploadClip;

let promoConfig = { price: 100, minutes: 30 };
let scAmount = 10;
async function loadPromoConfig() {
  try { promoConfig = await api('/api/promo'); } catch {}
}
function openPromoSheet() {
  loadPromoConfig().then(() => {
    $('#promoInfo').textContent = 'البث هيظهر أول حاجة في الرئيسية لمدة ' + promoConfig.minutes + ' دقيقة';
    $('#promoPay').textContent = 'روّج البث بـ ' + promoConfig.price + ' كوين';
    $('#promoNote').textContent = 'رصيدك ' + (session?.user?.coins ?? 0) + ' كوين';
    $('#promoSheet').classList.add('on');
  });
}
if ($('#promoSheet')) $('#promoSheet').onclick = e => { if (e.target.id === 'promoSheet') e.currentTarget.classList.remove('on'); };
if ($('#promoteBtn')) $('#promoteBtn').onclick = openPromoSheet;
if ($('#clipBtn')) $('#clipBtn').onclick = openClipSheet;
if ($('#promoPay')) $('#promoPay').onclick = async () => {
  if (!roomId) return;
  const btn = $('#promoPay');
  btn.style.pointerEvents = 'none';
  try {
    const r = await api('/api/rooms/' + roomId + '/promote', { method: 'POST', body: '{}' });
    setCoins(r.coins);
    $('#promoSheet').classList.remove('on');
    toast('البث بقى مميز لمدة ' + promoConfig.minutes + ' دقيقة');
    if (roomMeta) roomMeta.promoUntil = r.promoUntil;
  } catch (e) {
    if (e.message === 'not_enough_coins') { toast('رصيدك مش كفاية للترويج'); show('wallet'); $('#promoSheet').classList.remove('on'); }
    else if (e.message === 'already_promoted') { toast('البث مميز بالفعل'); $('#promoSheet').classList.remove('on'); }
    else toast('مش قادر أروّج البث');
  } finally { btn.style.pointerEvents = ''; }
};

if ($('#scOpen')) $('#scOpen').onclick = () => {
  if (!roomId) return;
  if ($('#scCoins')) $('#scCoins').textContent = session?.user?.coins ?? 0;
  scPaint();
  $('#scSheet').classList.add('on');
  setTimeout(() => $('#scInput') && $('#scInput').focus(), 250);
};
if ($('#scSheet')) $('#scSheet').onclick = e => { if (e.target.id === 'scSheet') e.currentTarget.classList.remove('on'); };
function scPaint() {
  const b = $('#scSend');
  if (!b) return;
  const coins = session?.user?.coins ?? 0;
  const short = scAmount - coins;
  b.classList.toggle('dim', short > 0);
  b.textContent = short > 0 ? `ناقصك ${short} كوين — اشحن الأول` : `ابعت السوبر شات · ${scAmount} كوين`;
}
if ($('#scAmounts')) $$('#scAmounts .chip').forEach(c => c.onclick = () => {
  $$('#scAmounts .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); scAmount = Number(c.dataset.sc) || 10;
  scPaint();
});
let scSending = false;
if ($('#scSend')) $('#scSend').onclick = async () => {
  const text = ($('#scInput').value || '').trim();
  if (!text) { toast('اكتب رسالة الأول'); $('#scInput').focus(); return; }
  if (!roomId) return;
  const coins = session?.user?.coins ?? 0;
  if (scAmount > coins) {
    $('#scSheet').classList.remove('on');
    toast(`ناقصك ${scAmount - coins} كوين — اشحن الأول`);
    show('wallet');
    return;
  }
  if (scSending) return;
  scSending = true;
  const sbtn = $('#scSend'); const slabel = sbtn.textContent;
  if (sbtn) { sbtn.textContent = 'بيبعت…'; sbtn.classList.add('off'); }
  try {
    const r = await api('/api/rooms/' + roomId + '/superchat', { method: 'POST', body: JSON.stringify({ coins: scAmount, text }) });
    setCoins(r.coins);
    $('#scInput').value = '';
    $('#scSheet').classList.remove('on');
    toast('السوبر شات اتبعت');
    loadChat();
  } catch (e) {
    if (e.message === 'not_enough_coins') toast('رصيدك مش كفاية');
    else if (e.message === 'entry_required') toast('لازم تدخل البث الأول');
    else toast('مش قادر أبعت السوبر شات');
  } finally {
    scSending = false;
    if (sbtn) { sbtn.textContent = slabel; scPaint(); }
  }
};

let paywallRoom = null;
let paywallShort = false;
function openPaywall(room) {
  paywallRoom = room;
  const el = $('#paywall');
  if (!el) return;
  $('#pwAv').textContent = (room.hostName || '؟').trim().charAt(0);
  $('#pwTitle').textContent = room.title || 'بث مدفوع';
  $('#pwHost').textContent = room.hostName + ' · دخول مدفوع';
  $('#pwPrice').textContent = room.entryPrice;
  $('#pwPay').textContent = 'ادخل البث بـ ' + room.entryPrice + ' كوين';
  const short = (session?.user?.coins ?? 0) < room.entryPrice;
  paywallShort = short;
  $('#pwNote').textContent = short
    ? 'رصيدك ' + (session?.user?.coins ?? 0) + ' كوين — ناقصك ' + (room.entryPrice - (session?.user?.coins ?? 0)) + ' كوين'
    : 'الكوينز بتتخصم مرة واحدة وتفضل معاك للبث ده';
  $('#pwPay').textContent = short ? 'مش كفاية — اشحن كوينز' : 'ادخل البث بـ ' + room.entryPrice + ' كوين';
  el.classList.add('on');
}
if ($('#paywall')) $('#paywall').onclick = e => { if (e.target.id === 'paywall') e.currentTarget.classList.remove('on'); };
if ($('#pwPay')) $('#pwPay').onclick = async () => {
  if (!paywallRoom) return;
  if (paywallShort) {
    $('#paywall').classList.remove('on');
    toast('رصيدك مش كفاية — اشحن كوينز الأول');
    show('wallet', { back: true });
    return;
  }
  const btn = $('#pwPay');
  btn.style.pointerEvents = 'none';
  try {
    const r = await api('/api/rooms/' + paywallRoom.id + '/ticket', { method: 'POST', body: '{}' });
    setCoins(r.coins);
    $('#paywall').classList.remove('on');
    const rid = paywallRoom.id; paywallRoom = null;
    await enterRoom(rid, false);
  } catch (e) {
    btn.style.pointerEvents = '';
    if (e.message === 'not_enough_coins') { toast('رصيدك مش كفاية — اشحن كوينز'); show('wallet'); $('#paywall').classList.remove('on'); }
    else toast('مش قادر أدخل البث');
  }
};

async function enterRoom(id, host) {
  startEntryClock();
  prefetchLiveKit();          /* the player starts downloading before the room details arrive */
  const tokenP = api('/api/token?room=' + id).catch(() => null);   /* and the stream ticket is fetched alongside the room */
  roomId = id; isHost = host;
  window.__liveRoomId = host ? id : null;
  /* the stream belongs to the app, not to the screen: a reload must find it again */
  try {
    if (host) localStorage.setItem('alhawa_live', JSON.stringify({ id, at: Date.now() }));
    else localStorage.removeItem('alhawa_live');
  } catch {}
  paintLiveBack();
  streamEndedShown = false;
  if (roomEndPoll) { clearInterval(roomEndPoll); roomEndPoll = null; }
  if (!host) {
    /* a viewer should never sit on a dead stage: check now and then whether the host closed the stream */
    roomEndPoll = setInterval(async () => {
      if (curScreen !== 'room' || !roomId || isHost) return;
      try { const d = await api('/api/rooms/' + roomId); if (d && d.room && d.room.ended) { clearInterval(roomEndPoll); roomEndPoll = null; showStreamEnded(); } } catch {}
    }, 15000);
  }
  const s = $('#s-room');
  s.classList.toggle('viewer', !host);
  const wb = $('#wbottom');
  if (wb) wb.style.display = host ? 'none' : 'flex';
  if ($('#wpanel')) $('#wpanel').style.display = 'flex';
  $$('#s-room > .rail, #s-room > .chat, #s-room > .inputbar').forEach(el => el.style.display = host ? '' : 'none');
  $('#roomEnd').style.display = host ? '' : 'none';
  if ($('#roomTools')) $('#roomTools').style.display = host ? '' : 'none';
  if ($('#railCamFx')) $('#railCamFx').style.display = host ? '' : 'none';
  if ($('#railCamFxLbl')) $('#railCamFxLbl').style.display = host ? '' : 'none';
  if ($('#promoteBtn')) $('#promoteBtn').style.display = host ? 'flex' : 'none';
  if ($('#recBtn')) $('#recBtn').style.display = host ? 'inline-flex' : 'none';
  $('#roomBack').style.display = host ? '' : 'none';
  $('#watchGift').style.display = 'none';
  $('#watchClose').style.display = host ? 'none' : '';
  if ($('#roomRotate')) $('#roomRotate').style.display = host ? 'none' : '';
  show('room');
  /* paint the header from the card the user just tapped, before the network answers */
  const seed = roomCache[id];
  if (seed) {
    $('#roomHostName').textContent = seed.hostName || 'بث';
    $('#roomHostAv').textContent = (seed.hostName || '؟').trim().charAt(0);
    $('#roomTitle').textContent = seed.title || 'بث';
  }
  let info = null;
  try { info = await api('/api/rooms/' + id); }
  catch (e) {
    roomId = null; roomMeta = null;
    show('home');
    if (e.message === 'not_found') toast('البث ده خلص أو مش موجود');
    else if (e.message === 'ended') toast('البث ده خلص');
    else if (e.message === 'quota') {
      openSheet('البث مش متاح دلوقتي',
        `<div style="font-size:12.5px;line-height:1.9;color:#C9D3E2">الخدمة وصلت حدها الشهري للمشاهدة، فمش قادرين نوصّلك بالبث ده دلوقتي.<br>البثوث بترجع تشتغل أول الشهر الجاي — أو جرّب بث تاني.</div>`,
        () => {});
      return;
    }
    else toast('مش قادر أفتح البث — اتأكد من النت وجرّب تاني');
    return;
  }
  roomMeta = info?.room || null;
  if (roomMeta) recordWatch(roomMeta);
  paintPinned();
  paintHostStrip();
  if (!host && roomMeta && roomMeta.entryPrice > 0 && !roomMeta.paid) {
    openPaywall(roomMeta);
    return;
  }
  followingHost = false;
  renderFollowButton();
  if (!host && roomMeta && roomMeta.hostId) api('/api/follow?userId=' + roomMeta.hostId).then(d => { followingHost = !!d.following; renderFollowButton(); }).catch(() => {});
  if (!host) {
    api('/api/me').then(d => {
      const u = d.user || {};
      if (d.monthlyRank && d.monthlyRank > 0) u.monthRank = d.monthlyRank;
      const isSupporter = !!(d.badge && d.badge.tier >= 1) || (d.monthlyRank > 0);
      if (isSupporter) showEntry(u, d);
      const fg = d.freeGift;
      if (fg && fg.roomId === id && !fg.used && $('#freeGiftBtn')) {
        $('#freeGiftBtn').style.display = 'flex';
        $('#freeGiftBtn').dataset.gift = fg.giftId || 'rose';
      } else if ($('#freeGiftBtn')) $('#freeGiftBtn').style.display = 'none';
    }).catch(() => {});
  } else if ($('#freeGiftBtn')) $('#freeGiftBtn').style.display = 'none';
  videoAttached = false;
  showVidFallback(false);
  setTimeout(() => {
    if (videoAttached || curScreen !== 'room') return;
    if (host) showVidFallback(true, 'كاميرتك مش ظاهرة — الشات والهدايا شغالين. جرّب تشغيل الكاميرا تاني.', true);
    else showVidFallback(true, 'مستني الفيديو يوصل… لو فضل كده يبقى المذيع مش شغّل الكاميرا لسه');
  }, host ? 5000 : 3500);
  const hostName = roomMeta?.hostName || 'بث';
  $('#roomHostName').textContent = hostName;
  $('#roomHostAv').textContent = hostName.trim().charAt(0);
  $('#roomTitle').textContent = roomMeta?.title || 'بث';
  $('#roomElapsed').textContent = host ? 'انت بتبث دلوقتي' : 'بتتفرج دلوقتي';
  $('#roomViewers').textContent = '1';
  fitStageOverlap();
  if ($('#screenTag')) $('#screenTag').style.display = (!host && roomMeta && roomMeta.mode === 'screen') ? 'flex' : 'none';
  if ($('#railLikes')) $('#railLikes').textContent = (roomMeta && roomMeta.likes) || 0;
  renderFollowButton();
  loadChat();
  if (chatTimer) clearInterval(chatTimer);
  chatTimer = setInterval(() => { if (!document.hidden && navigator.onLine) loadChat(); }, 3500);
  renderSupporters([]);
  if (host) { $('#railRound').style.display = 'grid'; $('#railRoundLbl').style.display = 'block'; }
  if ($('#railScreen')) { $('#railScreen').style.display = host ? 'grid' : 'none'; $('#railScreenLbl').style.display = host ? 'block' : 'none'; }
  else { $('#railRound').style.display = 'none'; $('#railRoundLbl').style.display = 'none'; }
  pollRound();
  if (roundTimer) clearInterval(roundTimer);
  roundTimer = setInterval(() => { pollRound(); pollBattle(); }, 4000);
  pollBattle();
  if (battleTimer) clearInterval(battleTimer);
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = setInterval(() => { if (roomId) api('/api/missions', { method: 'POST', body: JSON.stringify({ watchSeconds: 60 }) }).catch(() => {}); }, 60000);
  loadGiftCatalog(); giftTimer = setInterval(pollGifts, 2500);

  const liveOk = await connectLive(id, host, tokenP);
  if (liveOk) startHeartbeat();
  if (host && liveOk) startThumbLoop();
  if (host) {
    if (hostStatsTimer) clearInterval(hostStatsTimer);
    hostStatsTimer = setInterval(async () => {
      if (!roomId || !isHost || document.hidden) return;
      try { const d = await api('/api/rooms/' + roomId); if (d && d.room) { roomMeta = d.room; paintHostStrip(); } } catch {}
    }, 6000);
  }
  if (!liveOk && host && $('#noCamBanner') && !vidFallbackOn) $('#noCamBanner').style.display = 'flex';
  if (!host) {
    setTimeout(() => {
      if (!roomId || isHost) return;
      const hasVideo = lk && lk.remoteParticipants && [...lk.remoteParticipants.values()].some(p => p.videoTrackPublications && [...p.videoTrackPublications.values()].some(pub => pub.isSubscribed && pub.track));
      if (!hasVideo && $('#noCamBanner') && !vidFallbackOn) {
        const b = $('#noCamBanner');
        b.querySelector('div[style*="flex:1"]').innerHTML = '<div style="font-size:11.5px;font-weight:900">المذيع مش بيبث فيديو دلوقتي</div><div class="sub" style="font-size:10.5px">الشات والهدايا شغالين</div>';
        const btn = b.querySelector('#noCamShare'); if (btn) btn.style.display = 'none';
        b.style.display = 'flex';
      }
    }, 6000);
  }
  if (!liveOk && !host && $('#noCamBanner') && !vidFallbackOn) {
    const b = $('#noCamBanner');
    b.querySelector('div[style*="flex:1"]').innerHTML = '<div style="font-size:11.5px;font-weight:900">الفيديو مش واصل</div><div class="sub" style="font-size:10.5px">الشات والهدايا شغالين — جرّب تقفل وتفتح</div>';
    const btn = b.querySelector('#noCamShare'); if (btn) btn.style.display = 'none';
    b.style.display = 'flex';
  }
  if (liveOk && $('#noCamBanner')) $('#noCamBanner').style.display = 'none';
}

let lkModule = null, lkWatch = null, lkWasConnected = false, hostStatsTimer = null;
async function connectLive(id, host, tokenP) {
  try {
    /* one wait instead of four: the player module, the config and the token all load at the same time */
    const modP = prefetchLiveKit();
    const [cfg, tok] = await Promise.all([getConfig(), tokenP || api('/api/token?room=' + id)]);
    mark('token');
    if (!cfg.livekit) { toast('الفيديو مش متظبط لسه'); return false; }
    if (!tok || !tok.token) { toast('مش قادر أفتح البث — جرّب تاني'); return false; }
    const { token, url } = tok;
    const LK = lkModule || (await prefetchLiveKit());
    if (!LK) { toast('مش قادر أحمّل المشغل — جرّب تاني'); return false; }
    try { await lk?.disconnect(); } catch {}
    /* adaptiveStream + dynacast: each viewer gets the layer their connection can carry, and unused layers stop */
    lk = new LK.Room({
      /* the picture layer is chosen by our own quality chip, not by the player's size guess:
         with adaptiveStream on, a phone was landing on the 180p layer and the stream looked broken */
      adaptiveStream: false,
      dynacast: true,
      videoCaptureDefaults: { resolution: LK.VideoPresets.h720.resolution },
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      publishDefaults: { simulcast: true, videoSimulcastLayers: [LK.VideoPresets.h180, LK.VideoPresets.h360], dtx: true, red: true }
    });
    const myRoom = lk;
    lk.on(LK.RoomEvent.TrackSubscribed, (t, pub, participant) => {
      if (lk !== myRoom) return;
      if (t.kind === 'video' && host && participant && !participant.isLocal) {
        /* another device's camera: it becomes a tile the host controls, never the stage behind his back */
        camFeeds.set(participant.identity, { track: t, name: participant.name || 'كاميرا', main: false });
        camTileRender();
        if (camFeeds.size === 1) camMakeMain(participant.identity);
        return;
      }
      if (t.kind === 'video') { remoteVideoTrack = t; applyQuality(); }
      attachTrack(t); paintQChip();
    });
    lk.on(LK.RoomEvent.TrackUnsubscribed, (t, pub, participant) => {
      if (lk !== myRoom || t.kind !== 'video' || !participant) return;
      const id = participant.identity;
      if (camFeeds.has(id)) { camFeeds.delete(id); camTileRender(); }
    });
    lk.on(LK.RoomEvent.LocalTrackPublished, pub => { if (lk === myRoom && pub.track && pub.track.kind === 'video') attachTrack(pub.track); });
    lk.on(LK.RoomEvent.Reconnecting, () => { if (lk === myRoom && !netDown) netBar('weak', 'الاتصال اتقطع — بنحاول نرجع'); });
    lk.on(LK.RoomEvent.Reconnected, () => { if (lk === myRoom) { netBar(null); noteOk(); } });
    lk.on(LK.RoomEvent.Disconnected, () => {
      if (lk !== myRoom) return;
      if (!lkWasConnected) return; // initial connect never succeeded: no "reconnecting" theatre
      if (host) { toast('الاتصال بالبث اتقطع'); netBar('weak', 'الاتصال اتقطع — بنحاول نرجع'); reconnectHost(); }
      else reconnectRoom();
    });
    const count = () => { if (lk === myRoom) $('#roomViewers').textContent = lk.numParticipants; };
    lk.on(LK.RoomEvent.ParticipantConnected, count);
    lk.on(LK.RoomEvent.ParticipantDisconnected, count);
    if (!lkWatch) lkWatch = setInterval(() => { if (lk) $('#roomViewers').textContent = lk.numParticipants; }, 2500);
    await lk.connect(url, token);
    if (lk !== myRoom) return false;
    mark('connected');
    count();
    if (host) {
      if (goLiveSource === 'screen' || hostScreenStream) {
        const ok = await publishHostScreen();
        if (!ok) { try { await lk.localParticipant.enableCameraAndMicrophone(); } catch { showVidFallback(true, 'مفيش كاميرا على الجهاز ده — ضيف كاميرا من موبايل تاني'); } }
      } else {
        try { await lk.localParticipant.enableCameraAndMicrophone(); }
        catch { showVidFallback(true, 'مفيش كاميرا على الجهاز ده — ضيف كاميرا من موبايل تاني واختارها من الشريط'); }
      }
      lk.localParticipant.videoTrackPublications.forEach(pub => { if (pub.track) attachTrack(pub.track); });
      camFXAttachHost().catch(() => {});
    }
    lkWasConnected = true;
    netBar(null);
    return true;
  } catch (err) {
    console.error('livekit', err);
    if (lkWasConnected) noteFail();
    /* a failed first connect must say so and offer a way back, never a blank stage */
    if (curScreen === 'room') {
      showVidFallback(true, host
        ? 'مش قادر أوصل بالبث — اتأكد من النت وجرّب تاني'
        : 'مش قادر أوصل بالفيديو — يمكن النت ضعيف. جرّب تاني', true);
      if ($('#vfRetry')) $('#vfRetry').textContent = 'جرّب تاني';
    }
    return false;
  }
}

async function reconnectHost() {
  if (!roomId || !isHost) return;
  for (let i = 0; i < 5 && roomId; i++) {
    await new Promise(r => setTimeout(r, Math.min(15000, 2000 * (i + 1))));
    if (!roomId) return;
    netBar('weak', 'بنحاول نرجع نبث… (' + (i + 1) + '/5)');
    if (await connectLive(roomId, true)) { netBar(null); toast('رجعنا نبث'); startHeartbeat(); return; }
  }
  if (roomId) netBar('off', 'الاتصال ضاع — اقفل وابدأ بث تاني');
}

async function leaveRoom() {
  const wasHost = isHost, rid = roomId;
  if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
  try { if (wasHost && rid && !endedAlready) await api('/api/rooms/' + rid + '/end', { method: 'POST' }); } catch {}
  endedAlready = false;
  try { await lk?.disconnect(); } catch {}
  if (hostScreenStream) { hostScreenStream.getTracks().forEach(t => t.stop()); hostScreenStream = null; }
  lk = null; roomId = null; lkWasConnected = false; window.__liveRoomId = null;
  camFXDetach();
  try { localStorage.removeItem('alhawa_live'); } catch {}
  videoAttached = false; showVidFallback(false);
  if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
  if (giftTimer) { clearInterval(giftTimer); giftTimer = null; }
  if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
  if (roundTimer) { clearInterval(roundTimer); roundTimer = null; }
  const rb = $('#roundBanner'); if (rb) rb.classList.add('hidden');
  lastGiftId = null;
  if (rejoinTimer) { clearTimeout(rejoinTimer); rejoinTimer = null; }
  rejoinTries = 0; netBar(null);
  const v = $('#stageVideo'); if (v) v.srcObject = null;
  $('#roomChat').innerHTML = ''; $('#watchChat').innerHTML = '';
  $('#giftSheet').classList.remove('on');
  show('home');
}
function askConfirm(title, body, okText) {
  return new Promise(res => {
    const sh = $('#confirmSheet');
    if (!sh) return res(false);
    $('#cfTitle').textContent = title;
    $('#cfBody').textContent = body;
    $('#cfOk').textContent = okText || 'تأكيد';
    sh.style.display = 'grid';
    const done = v => { sh.style.display = 'none'; $('#cfOk').onclick = null; $('#cfCancel').onclick = null; res(v); };
    $('#cfOk').onclick = () => done(true);
    $('#cfCancel').onclick = () => done(false);
  });
}

/* the host closed the stream: give the viewer somewhere to go instead of a dead stage */
let streamEndedShown = false;
async function showStreamEnded() {
  if (isHost || streamEndedShown) return;
  streamEndedShown = true;
  let list = [];
  try { const d = await api('/api/rooms'); list = (d.rooms || []).filter(r => r.id !== roomId).slice(0, 3); } catch {}
  const rows = list.map(r => `<button class="sheetrow" data-go-room="${r.id}">
      <span>${esc(r.title)}<span style="display:block;font-size:10.5px;font-weight:700;color:#8C93A3;margin-top:2px">${esc(r.hostName)} · ${r.viewers || 0} بيتفرج</span></span>
      <span style="color:#FF2D55;font-size:9.5px;font-weight:900;letter-spacing:.4px">LIVE</span></button>`).join('');
  openSheet('البث خلص',
    (rows || '<div class="sub" style="padding:6px 2px 4px;font-size:12px">مفيش بث شغال دلوقتي — تقدر تبدأ انت وتكون أول واحد.</div>')
    + `<button class="sheet-cta" id="seLive">ابدأ بثك</button>`,
    box => {
      box.querySelectorAll('[data-go-room]').forEach(b => b.onclick = () => { closeSheet(); leaveRoom(); enterRoom(b.dataset.goRoom, false); });
      const g = box.querySelector('#seLive');
      if (g) g.onclick = () => { closeSheet(); if (window.__liveRoomId) { enterRoom(window.__liveRoomId, true); return; } show('golive', { back: true }); };
    });
}

function fmtDur(sec) {
  const m = Math.floor(sec / 60), s2 = sec % 60;
  if (m >= 60) return Math.floor(m / 60) + ' س ' + (m % 60) + ' د';
  return m > 0 ? (m + ' د ' + s2 + ' ث') : (s2 + ' ث');
}
function showEndSummary(sum) {
  const el = $('#endSummary');
  if (!el || !sum) return;
  const cell = (n, l, c) => `<div style="background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:15px;padding:11px 8px">
    <div style="font-size:16px;font-weight:900;color:${c || '#FFDC85'}">${n}</div>
    <div class="sub" style="font-size:10px;margin-top:3px">${l}</div></div>`;
  $('#esGrid').innerHTML =
    cell(fmtDur(sum.durationSec || 0), 'مدة البث') +
    cell(sum.peakViewers || 0, 'أعلى مشاهدين', '#fff') +
    cell(sum.giftCount || 0, 'هدايا اتستلمت', '#fff') +
    cell((sum.giftCoins || 0) + ' كوين', 'قيمة الهدايا') +
    cell((sum.hostEgp || 0) + ' ج.م', 'نصيبك (بيتاح بعد المراجعة)', '#FFDC85') +
    cell(sum.likes || 0, 'لايكات', '#fff');
  $('#esSub').textContent = (session?.user?.name ? session.user.name + ' · ' : '') + 'ملخص بثك';
  el.style.display = 'grid';
}
if ($('#esOk')) $('#esOk').onclick = () => { $('#endSummary').style.display = 'none'; show('home'); };
let endedAlready = false;
let roomEndPoll = null;
$('#roomEnd').onclick = async () => {
  const ok = await askConfirm('إنهاء البث؟', 'البث هيقفل على كل المشاهدين ومش هتقدر ترجع لنفس البث تاني.', 'إنهاء البث');
  if (!ok) return;
  try { if (srRecorder && srRecorder.state === 'recording') srStop(); } catch {}
  let sum = null;
  try { const r = await api('/api/rooms/' + roomId + '/end', { method: 'POST', body: '{}' }); sum = r.summary || null; }
  catch (e) { toast('مش قادر أنهي البث — اتأكد من النت وجرّب تاني'); return; }
  endedAlready = true;
  toast('تم إنهاء البث');
  await leaveRoom();
  showEndSummary(sum);
};
$('#roomBack').onclick = leaveRoom;
$('#watchClose').onclick = leaveRoom;
/* full-screen landscape: the comments move into the side box the moment the phone turns */
if ($('#roomRotate')) $('#roomRotate').onclick = async () => {
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    if (screen.orientation && screen.orientation.lock) { await screen.orientation.lock('landscape'); toast('البث بقى بالعرض'); return; }
  } catch (e) {}
  toast('لف الموبايل بالعرض وشوف التعليقات على الجنب');
};
$('#followBtn').onclick = toggleFollow;

/* ---------- chat ---------- */
const BADGE_ICON = { supporter: 'i-heart', gold: 'i-crown', star: 'i-star' };
function msgHTML(m, small) {
  if (m.gift) {
    return `<div class="msg giftmsg" data-msg="${m.id}" data-user="${m.userId || ''}" data-name="${esc(m.name)}">
      <svg style="width:13px;height:13px;stroke:#FFC63D;fill:none;stroke-width:2;flex:0 0 auto"><use href="#i-gift"/></svg>
      <span class="un">${esc(m.name)}</span><span class="tx">بعت ${esc(m.text)}</span>${m.coins ? `<span class="scpill">${m.coins} كوين</span>` : ''}</div>`;
  }
  const badge = m.badge && BADGE_ICON[m.badge]
    ? `<svg style="width:11px;height:11px;stroke:var(--acc3);fill:none;stroke-width:2;vertical-align:-1px;margin-left:3px"><use href="#${BADGE_ICON[m.badge]}"/></svg>` : '';
  const ttl = m.title ? `<span class="utitle">${esc(m.title)}</span>` : '';
  const scPill = m.super ? `<span class="scpill">${m.coins} كوين</span>` : '';
  const lvPill = m.level ? `<span class="lvpill">مستوى ${m.level}</span>` : '';
  const vf = m.verified ? `<svg style="width:12px;height:12px;vertical-align:-2px;margin-left:3px;flex:0 0 auto" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="var(--acc)"/><path d="M7 12.4l3.3 3.3L17 9.2" fill="none" stroke="#1A0D03" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>` : '';
  const u = `<span class="u"><span class="un">${esc(m.name)}</span>${vf}${badge}</span>${ttl}`;
  return `<div class="msg${m.super ? ' super' : ''}" data-msg="${m.id}" data-user="${m.userId || ''}" data-name="${esc(m.name)}"${small ? ' style="font-size:12px"' : ''}>${u}${lvPill}${scPill}<span class="tx"${small ? ' style="background:rgba(255,255,255,.055);padding:5px 10px"' : ''}>${esc(m.text)}</span></div>`;
}
function openMsgMenu(el) {
  const id = el.dataset.msg, userId = el.dataset.user, name = el.dataset.name;
  $('#msgWho').textContent = 'رسالة من ' + name;
  const acts = [];
  acts.push({ label: 'بلّغ عن الرسالة', run: () => reportMsg(userId, name) });
  acts.push({ label: 'احظر المستخدم', run: () => blockUser(userId, name) });
  if (isHost || session?.user?.role === 'moderator' || session?.user?.role === 'admin') {
    acts.push({ label: 'امسح الرسالة', run: () => modAction('deleteMsg', { msgId: id }) });
    acts.push({ label: 'ثبّت الرسالة فوق', run: () => hostMod('pin', { msgId: id }) });
    acts.push({ label: 'كتم 10 دقايق', run: () => modAction('mute', { userId, minutes: 10 }) });
    acts.push({ label: 'اطرده من البث', run: () => modAction('kick', { userId }) });
    acts.push({ label: 'احجب من البث ده', run: () => hostMod('block', { userId }) });
  }
  $('#msgActions').innerHTML = acts.map((a, i) => `<button class="btn ghost" data-act="${i}" style="width:100%;height:44px;justify-content:flex-start;padding:0 14px;font-size:13px">${a.label}</button>`).join('');
  $$('#msgActions [data-act]').forEach((b, i) => b.onclick = () => { acts[i].run(); closeMsgMenu(); });
  $('#msgMenu').classList.remove('hidden');
}
function closeMsgMenu() { $('#msgMenu').classList.add('hidden'); }
if ($('#qChip')) $('#qChip').onclick = () => {
  qMode = qMode === 'auto' ? 'high' : qMode === 'high' ? 'low' : 'auto';
  try { localStorage.setItem('alhawa_q', qMode); } catch {}
  applyQuality(); paintQChip();
  toast(qMode === 'high' ? 'جودة عالية' : qMode === 'low' ? 'توفير البيانات — الجودة أقل والنت أخف' : 'تلقائي — بنظبط الجودة على حسب النت');
};
$('#msgCancel').onclick = closeMsgMenu;
$('#msgMenu').onclick = e => { if (e.target.id === 'msgMenu') closeMsgMenu(); };
async function reportMsg(userId, name) {
  try { await api('/api/report', { method: 'POST', body: JSON.stringify({ targetId: userId, target: name, roomId, reason: 'بلاغ من البث' }) }); toast('تم إرسال البلاغ — هيتراجع'); }
  catch { toast('مش قادر أبعت البلاغ'); }
}
async function blockUser(userId, name) {
  if (!userId) return toast('مش قادر أحظر');
  try { await api('/api/block', { method: 'POST', body: JSON.stringify({ userId }) }); toast('اتحظر ' + name); loadChat(); }
  catch { toast('مش قادر أحظر'); }
}
async function modAction(action, payload) {
  try { await api('/api/rooms/' + roomId + '/moderate', { method: 'POST', body: JSON.stringify({ action, ...payload }) }); toast('تم'); loadChat(); }
  catch (e) { toast(e.message === 'forbidden' ? 'مش من حقك ده' : 'مش قادر أنفذ'); }
}
function renderSupporters(list) {
  const box = $('#supporters');
  if (!box) return;
  const cnt = $('#supCount');
  const listBox = $('#supList');
  const all = (list || []).filter(Boolean);
  if (cnt) cnt.textContent = String(all.length);
  if (!all.length) {
    box.innerHTML = '';
    if (listBox) listBox.innerHTML = `<div style="font-size:11px;font-weight:800;color:#8E7F74;padding:8px 6px;text-align:center">لسه محدش بعت هدية — كن أول داعم</div>`
      + `<div class="srow" data-go-top="1" style="justify-content:center;cursor:pointer;border-top:1px solid rgba(255,255,255,.08);padding-top:8px"><div class="sn" style="flex:0 0 auto;color:var(--acc3)">شوف الترتيب الكامل</div></div>`;
    return;
  }
  box.innerHTML = all.slice(0, 4).map(s2 => avin(s2.name, 22)).join('');
  if (listBox) {
    listBox.innerHTML = all.slice(0, 12).map((s2, i) => `<div class="srow">
      <div class="sr">${i + 1}</div>${avin(s2.name, 26)}
      <div class="sn">${esc(s2.name)}</div>
      <div class="sc">${s2.coins} كوين</div></div>`).join('')
      + `<div class="srow" data-go-top="1" style="justify-content:center;cursor:pointer;border-top:1px solid rgba(255,255,255,.08);margin-top:4px;padding-top:8px">
        <div class="sn" style="flex:0 0 auto;color:var(--acc3)">شوف الترتيب الكامل</div></div>`;
  }
}
if ($('#supStrip')) {
  const toggle = () => {
    const strip = $('#supStrip'), box = $('#supList');
    if (!strip || !box) return;
    const open = strip.getAttribute('aria-expanded') === 'true';
    strip.setAttribute('aria-expanded', open ? 'false' : 'true');
    box.hidden = open;
    measurePanel();
  };
  $('#supStrip').addEventListener('click', toggle);
  $('#supStrip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
}

let chatFailed = false, chatSending = false;
function chatEmptyHTML() {
  return `<div class="chempty"><svg style="width:14px;height:14px;stroke:#A6B2C6;fill:none;stroke-width:2;flex:0 0 auto"><use href="#i-send"/></svg>
    <div>لسه مفيش تعليقات — ابدأ الكلام</div></div>`;
}
function chatFailHTML() {
  return `<div class="chfail"><div class="m">الشات مش واصل دلوقتي</div>
    <button class="r" data-chatretry="1">جرّب تاني</button></div>`;
}
function chatAtBottom() {
  const b = $('#roomChat');
  if (!b) return true;
  return b.scrollHeight - b.scrollTop - b.clientHeight < 28;
}
async function loadChat() {
  if (!roomId) return;
  try {
    const { messages } = await api('/api/rooms/' + roomId + '/messages');
    if (chatFailed) { chatFailed = false; $('#roomChat').innerHTML = ''; }
    const last = messages.slice(-8);
    const box = $('#roomChat');
    const wasBottom = chatAtBottom();
    const prevTop = box.scrollTop;
    box.innerHTML = last.length ? last.map(m => msgHTML(m, false)).join('') : chatEmptyHTML();
    if (wasBottom) box.scrollTop = box.scrollHeight; else box.scrollTop = prevTop;
    fitStageOverlap();
    $('#watchChat').innerHTML = last.length
      ? last.slice(-8).map(m => msgHTML(m, false)).join('')
      : `<div style="font-size:11px;font-weight:800;color:#8E7F74;padding:2px 0">لسه مفيش تعليقات</div>`;
    const wcBox = $('#watchChat');
    if (wcBox) wcBox.scrollTop = wcBox.scrollHeight;
    measurePanel();
    fitRail();
  } catch {
    if (!chatFailed) {
      chatFailed = true;
      $('#roomChat').innerHTML = chatFailHTML();
    }
  }
}
['#roomChat', '#watchChat'].forEach(sel => {
  document.addEventListener('click', e => {
    const msg = e.target.closest && e.target.closest(sel + ' .msg');
    if (msg) openMsgMenu(msg);
  }, true);
});
async function sendChat() {
  const el = isHost ? $('#roomInput') : $('#watchInput');
  const btn = isHost ? $('#roomSend') : $('#watchSend');
  const text = (el.value || '').trim();
  if (!roomId) return;
  if (!text) { toast('اكتب رسالة الأول'); el.focus(); return; }
  if (chatSending) return;
  chatSending = true;
  if (btn) btn.classList.add('busy');
  /* weak network: show the comment the moment it is sent, then let the server list replace it */
  const tmpId = 'tmp' + Date.now();
  const clearEmpty = b => { if (b && b.innerText.includes('لسه مفيش تعليقات')) b.innerHTML = ''; };
  try {
    const su = (typeof session !== 'undefined' && session && session.user) || {};
    const tmp = { id: tmpId, name: su.name || '', text, at: Date.now(), level: su.level || 0 };
    const rc = $('#roomChat'), wc = $('#watchChat');
    clearEmpty(rc); clearEmpty(wc);
    if (rc) { rc.insertAdjacentHTML('beforeend', msgHTML(tmp, false)); rc.scrollTop = rc.scrollHeight; }
    if (wc) wc.insertAdjacentHTML('beforeend', msgHTML(tmp, true));
    el.value = '';
    await api('/api/rooms/' + roomId + '/messages', { method: 'POST', body: JSON.stringify({ text }) });
    await loadChat();
    const box = $('#roomChat'); if (box) box.scrollTop = box.scrollHeight;
  } catch (e) {
    el.value = text;
    document.querySelectorAll('[data-msg="' + tmpId + '"]').forEach(n => n.remove());
    toast(e.message === 'chat_locked' ? 'الشات مقفول في البث ده'
      : e.message === 'banned_word' ? 'الرسالة فيها كلمة ممنوعة في البث ده'
      : e.message === 'muted' ? 'انت مكتوم مؤقتًا في البث ده'
      : e.message === 'slow_down' ? 'استنى شوية بين الرسايل'
      : e.message === 'offline' || !navigator.onLine ? 'مفيش نت — الرسالة لسه مش مبعوتة'
      : 'مش قادر أبعت الرسالة — جرّب تاني');
  } finally { chatSending = false; if (btn) btn.classList.remove('busy'); }
}
$('#roomSend').onclick = sendChat;
$('#watchSend').onclick = sendChat;
/* one tap says it: no typing needed while watching */
$$('#quickWords button').forEach(b => b.onclick = async () => {
  const el = isHost ? $('#roomInput') : $('#watchInput');
  if (!el) return;
  el.value = b.dataset.w || b.textContent;
  await sendChat();
});
document.addEventListener('click', e => {
  const r = e.target.closest && e.target.closest('[data-chatretry]');
  if (r) { chatFailed = false; $('#roomChat').innerHTML = ''; loadChat(); }
}, true);
$('#watchInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
$('#roomInput').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
// keyboard: keep the chat box and the newest message visible when the field is focused
['#roomInput', '#watchInput'].forEach(sel => {
  const el = $(sel); if (!el) return;
  el.addEventListener('focus', () => setTimeout(() => {
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const log = $('#chatLog') || $('#watchChat');
    if (log) log.scrollTop = log.scrollHeight;
  }, 320));
});

/* ---------- gifts ---------- */
async function loadGiftCatalog() {
  try {
    const d = await api('/api/gifts'); giftCatalog = d.gifts;
    $('#giftGrid').innerHTML = giftCatalog.map(g => `<div class="gitem" data-gift="${g.id}">
      <div>${giftArt2(g.id, 34)}</div><div class="gn">${esc(g.name)}</div>
      <div class="gp"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#FFDC85" stroke-width="2"/></svg>${g.price}</div></div>`).join('');
    $$('#giftGrid .gitem').forEach(el => el.onclick = () => selectGift(el.dataset.gift));
    const quick = giftCatalog.slice(0, 3);
    $('#quickGifts').innerHTML = quick.map(g => `<div class="qgift" data-gift="${g.id}">
      <div>${giftArt2(g.id, 26)}</div><div style="font-size:11px;font-weight:900">${esc(g.name)}</div>
      <div class="p"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#FFDC85" stroke-width="2"/></svg>${g.price}</div></div>`).join('');
    $$('#quickGifts .qgift').forEach(el => el.onclick = () => { selectGift(el.dataset.gift); sendSelectedGift(); });
  } catch {
    if ($('#giftGrid')) { $('#giftGrid').innerHTML = netErrHtml('net_loadGiftCatalog', 'مش قادر أجيب الهدايا. اتأكد من النت وجرّب تاني.'); bindNetRetry('net_loadGiftCatalog', loadGiftCatalog); }
  }
}
function giftBalance() { return Number(session?.user?.coins ?? 0); }
function selectGift(id) {
  selectedGift = id;
  $$('#giftGrid .gitem').forEach(el => el.classList.toggle('on', el.dataset.gift === id));
  const g = giftCatalog.find(x => x.id === id);
  const b = $('#sendGiftBtn');
  if (!g || !b) return;
  const short = g.price - giftBalance();
  b.classList.remove('off');
  b.textContent = short > 0 ? `ناقصك ${short} كوين — اشحن الأول` : `ابعت ${g.name} · ${g.price} كوين`;
}
function giftSheetTo() {
  const n = roomMeta?.hostName;
  if ($('#sheetTo')) $('#sheetTo').textContent = n ? 'هدية لـ ' + n : 'ابعت هدية';
}
function giftBtnIdle() {
  const b = $('#sendGiftBtn');
  if (!b) return;
  if (!selectedGift) { b.textContent = 'اختار هدية من فوق'; b.classList.add('off'); }
  else { b.classList.remove('off'); selectGift(selectedGift); }
}
$('#railGift').onclick = () => {
  const open = !$('#giftSheet').classList.contains('on');
  $('#giftSheet').classList.toggle('on', open);
  if (open) { giftSheetTo(); giftBtnIdle(); if (!$('#giftGrid').children.length) loadGiftCatalog(); }
};
if ($('#watchGift')) $('#watchGift').onclick = () => {
  const open = !$('#giftSheet').classList.contains('on');
  $('#giftSheet').classList.toggle('on', open);
  if (open) { giftSheetTo(); giftBtnIdle(); if (!$('#giftGrid').children.length) loadGiftCatalog(); }
};
if ($('#coinPill')) $('#coinPill').onclick = () => show('wallet');
if ($('#bellBtn')) $('#bellBtn').onclick = () => show('notif');
if ($('#seeAll')) $('#seeAll').onclick = () => show('explore');
if ($('#seeAllRecent')) $('#seeAllRecent').onclick = () => show('explore');
if ($('#seeAllCats')) $('#seeAllCats').onclick = () => {
  const cats = ['الكل', 'ألعاب', 'موسيقى', 'دردشة', 'طبخ', 'رياضة', 'ترفيه'];
  const cur = (document.querySelector('#homeChips .h2-chip.on') || {}).dataset?.cat || 'الكل';
  openSheet('اختار القسم', cats.map(c => `<button class="sheetrow ${c === cur ? 'on' : ''}" data-cat="${c}">${c}${c === cur ? '<svg class="tick"><use href="#i-check"/></svg>' : ''}</button>`).join(''), box => {
    box.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
      const chip = Array.from(document.querySelectorAll('#homeChips .h2-chip')).find(x => x.dataset.cat === b.dataset.cat);
      closeSheet();
      if (chip) chip.click();
    });
  });
};
bindHomeSeg();
if ($('#fabGo')) $('#fabGo').onclick = () => {
  /* a stream already running is resumed, never replaced by a new one */
  if (window.__liveRoomId) return enterRoom(window.__liveRoomId, true);
  show('golive');
};

if ($('#railLike')) $('#railLike').onclick = async () => {
  if (!roomId) return;
  try {
    const r = await api('/api/rooms/' + roomId + '/like', { method: 'POST', body: '{}' });
    if ($('#railLikes')) $('#railLikes').textContent = r.likes;
    if ($('#railLike')) $('#railLike').style.color = 'var(--acc)';
    toast(r.already ? 'انت عملت لايك للبث ده' : 'عملت لايك');
  } catch { toast('مش قادر أعمل لايك'); }
};
function shareRoom() {
  const url = location.origin + '/?room=' + encodeURIComponent(roomId || '');
  const title = ($('#roomTitle')?.textContent || 'على الهوا').trim();
  const text = 'تعالى شوف «' + title + '» على على الهوا';
  openSheet('شارك البث',
    `<div class="sheet-kv" style="border:0;padding:4px 2px"><span>اللينك</span><b style="font-size:11px;direction:ltr;max-width:60%;overflow:hidden;text-overflow:ellipsis">${esc(url)}</b></div>
     <button class="sheet-cta" id="shCopy">انسخ اللينك</button>
     <a class="sheetrow" id="shWa" href="https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}" target="_blank" rel="noopener"
        style="margin-top:10px;text-decoration:none;justify-content:center;gap:8px">
       <svg class="ic" style="width:17px;height:17px;stroke:var(--acc3);fill:none;stroke-width:1.9"><use href="#i-send"/></svg> ابعت على واتساب</a>`,
    box => {
      box.querySelector('#shCopy').onclick = async () => {
        try { await navigator.clipboard.writeText(url); toast('اتنسخ لينك البث'); closeSheet(); }
        catch { toast('اللينك: ' + url); }
      };
    });
}
if ($('#railShare')) $('#railShare').onclick = async () => {
  if (navigator.share) {
    try { await navigator.share({ title: 'على الهوا', text: 'تعالى شوف البث ده على على الهوا', url: location.origin + '/?room=' + encodeURIComponent(roomId || '') }); return; } catch {}
  }
  shareRoom();
};
/* double tap the video to like it, the way people already expect */
(function () {
  const wrap = document.querySelector('#s-room .vidwrap');
  if (!wrap) return;
  let lastTap = 0;
  wrap.addEventListener('click', async e => {
    if (isHost || curScreen !== 'room' || !roomId) return;
    const now = Date.now();
    if (now - lastTap > 320) { lastTap = now; return; }
    lastTap = 0;
    const heart = document.createElement('div');
    heart.className = 'tapheart';
    heart.style.left = (e.clientX - 22) + 'px';
    heart.style.top = (e.clientY - 22) + 'px';
    heart.innerHTML = '<svg viewBox="0 0 24 24"><use href="#i-heartfill"/></svg>';
    document.body.appendChild(heart);
    setTimeout(() => heart.remove(), 900);
    if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
    try {
      const r = await api('/api/rooms/' + roomId + '/like', { method: 'POST', body: '{}' });
      if ($('#railLikes')) $('#railLikes').textContent = r.likes;
      if ($('#railLike')) $('#railLike').style.color = 'var(--acc)';
    } catch {}
  });
})();
$('#sendGiftBtn').onclick = () => sendSelectedGift();

let giftSending = false;
async function sendSelectedGift() {
  if (!selectedGift || !roomId) return toast('اختار هدية الأول');
  const g = giftCatalog.find(x => x.id === selectedGift);
  if (g && g.price > giftBalance()) {
    $('#giftSheet').classList.remove('on');
    toast('رصيدك مش كفاية — اشحن كوينز الأول');
    show('wallet');
    return;
  }
  if (giftSending) return;
  giftSending = true;
  const btn = $('#sendGiftBtn');
  const label = btn ? btn.textContent : '';
  if (btn) { btn.textContent = 'بيبعت…'; btn.classList.add('off'); }
  try {
    const d = await api('/api/rooms/' + roomId + '/gift', { method: 'POST', body: JSON.stringify({ giftId: selectedGift }) });
    setCoins(d.coins); $('#giftSheet').classList.remove('on');
    playGift(d.event);
  } catch (e) {
    if (e.message === 'not_enough_coins') toast('رصيدك مش كفاية — اشحن كوينز من المحفظة');
    else if (e.message === 'gifts_disabled') toast('الهدايا مقفولة في البث ده');
    else if (e.message === 'slow_down') toast('استنى شوية — بتبعت بسرعة');
    else toast('مش قادر أبعت الهدية');
  } finally {
    giftSending = false;
    if (btn) { btn.textContent = label; btn.style.opacity = ''; }
    if (selectedGift) selectGift(selectedGift);
  }
}
async function pollGifts() {
  if (!roomId) return;
  try {
    const { gifts } = await api('/api/rooms/' + roomId + '/gifts');
    const totals = {};
    gifts.forEach(g => { totals[g.from] = (totals[g.from] || 0) + (g.price || 0); });
    renderSupporters(Object.entries(totals).map(([name, coins]) => ({ name, coins })).sort((a, b) => b.coins - a.coins));
    if (!gifts.length) return;
    const newest = gifts[gifts.length - 1];
    if (newest.id !== lastGiftId) { const first = !lastGiftId; lastGiftId = newest.id; if (!first) playGift(newest); }
  } catch {}
}
function showEntry(u, me) {
  const fx = $('#fx');
  const rank = me?.monthlyRank || 0;
  const badgeName = rank === 1 ? 'أكبر داعم الشهر ده' : rank === 2 ? 'تاني أكبر داعم الشهر ده' : rank === 3 ? 'تالت أكبر داعم الشهر ده' : (me?.badge?.name || 'داعم');
  fx.classList.add('entry');
  fx.style.setProperty('--dur', '3s');
  fx.dataset.tier = rank ? 3 : 2;
  fx.dataset.kind = 'entry';
  $('#fxArt').innerHTML = '';
  $('#fxParticles').innerHTML = '';
  const who = document.createElement('div');
  who.className = 'entrycard';
  who.innerHTML = `<div class="entryav">${esc((u.name || '؟').trim().charAt(0))}</div>
    <div class="entryname">${esc(u.name || '')}${u.title ? ` <span class="entrytitle">${esc(u.title)}</span>` : ''}</div>
    <div class="entrysub">${esc(badgeName)} دخل البث</div>`;
  fx.querySelector('.fxin').prepend(who);
  $('#fxWho').textContent = '';
  $('#fxName').textContent = '';
  $('#fxPrice').textContent = '';
  fx.classList.add('on');
  clearTimeout(fx._t);
  fx._t = setTimeout(() => { fx.classList.remove('on', 'entry'); who.remove(); }, 3000);
}
if ($('#freeGiftBtn')) $('#freeGiftBtn').onclick = async () => {
  const giftId = $('#freeGiftBtn').dataset.gift || 'rose';
  try {
    const r = await api('/api/rooms/' + roomId + '/gift', { method: 'POST', body: JSON.stringify({ giftId, free: true }) });
    $('#freeGiftBtn').style.display = 'none';
    toast('اتبعتت هديتك المجانية');
    if (r.event) playGift(r.event);
    loadChat();
  } catch (e) {
    toast(e.message === 'no_free_gift' ? 'الهدية المجانية دي مش متاحة دلوقتي' : 'مش قادر أبعت الهدية');
  }
};

const FX_TIER = { rose: 1, heart: 1, teddy: 2, crown: 2, lion: 3, rocket: 3, pyramids: 4 };
function playGift(ev) {
  if (!ev) return;
  const id = ev.giftId || ev.id;
  const tier = FX_TIER[id] || 1;
  const fx = $('#fx');
  fx.classList.remove('on'); void fx.offsetWidth;
  fx.style.setProperty('--dur', Math.max(2.2, ev.dur || 3) + 's');
  fx.dataset.tier = tier;
  fx.dataset.kind = id;
  $('#fxArt').innerHTML = giftArt2(id, tier >= 3 ? 190 : 160);
  $('#fxWho').textContent = (ev.from || '') + ' أرسل';
  $('#fxName').textContent = ev.name || '';
  $('#fxPrice').textContent = ev.price ? (ev.price + ' كوين') : '';
  const n = tier >= 3 ? 18 : (tier === 2 ? 12 : 8);
  const p = $('#fxParticles');
  p.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.style.left = (6 + Math.random() * 88) + '%';
    el.style.animationDelay = (Math.random() * 0.9) + 's';
    el.style.animationDuration = (1.4 + Math.random() * 1.6) + 's';
    el.style.width = el.style.height = (4 + Math.random() * (tier >= 3 ? 9 : 5)) + 'px';
    p.appendChild(el);
  }
  fx.classList.add('on');
  clearTimeout(fx._t); fx._t = setTimeout(() => fx.classList.remove('on'), Math.max(2.4, ev.dur || 3) * 1000);
}

/* ---------- wallet ---------- */

async function loadMissions() {
  try {
    const d = await api('/api/missions');
    const doneCount = d.missions.filter(m => m.done).length;
    if ($('#missionCount')) $('#missionCount').textContent = doneCount + '/' + d.missions.length;
    $('#missions').innerHTML = d.missions.map(m => {
      const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
      const progLabel = m.unit === 'sec' ? (Math.floor(m.progress) + ' من 300 ثانية') : (m.progress + ' من ' + m.target);
      const label = m.claimed ? 'تم' : (m.done ? 'استلم' : progLabel);
      return `<div class="row-item" data-claim="${m.id}" data-done="${m.done ? 1 : 0}" data-claimed="${m.claimed ? 1 : 0}">
        <div class="ti"><svg class="ic"><use href="#i-star"/></svg></div>
        <div class="tt"><div class="t1">${esc(m.name)}</div>
          <div class="t2"><div style="height:4px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden;margin-top:5px"><div style="width:${pct}%;height:100%;background:var(--grad)"></div></div></div></div>
        <div class="val" style="color:${m.claimed ? 'var(--acc3)' : m.done ? '#FFDC85' : 'var(--dim2)'}">${label}</div>
      </div>`;
    }).join('');
    $$('#missions [data-claim]').forEach(el => el.onclick = async () => {
      if (el.dataset.done !== '1' || el.dataset.claimed === '1') return;
      try { const r = await api('/api/missions/claim', { method: 'POST', body: JSON.stringify({ id: el.dataset.claim }) }); setCoins(r.coins); toast('+' + (r.xp || 0) + ' نقطة خبرة'); loadMissions(); }
      catch { toast('مش قادر أستلم المكافأة'); }
    });
  } catch {
    if ($('#missions')) { $('#missions').innerHTML = netErrHtml('net_loadMissions', 'مش قادر أجيب المهام. اتأكد من النت وجرّب تاني.'); bindNetRetry('net_loadMissions', loadMissions); }
  }
}
let lbRange = 'day';
const LB_LABEL = { day: 'آخر 24 ساعة', week: 'آخر 7 أيام', month: 'آخر 30 يوم' };
async function loadLeaders() {
  try {
    const d = await api('/api/leaderboard?range=' + lbRange);
    const rows = list => list.length ? list.map((x, i) => `<div class="row-item">
      <div class="ti" style="font-weight:900;color:${i === 0 ? '#FFC63D' : (i === 1 ? '#D7DCE6' : (i === 2 ? '#E0A46A' : 'var(--dim)'))}">${i + 1}</div>
      <div class="tt"><div class="t1">${esc(x.name)}</div></div>
      <div class="val" style="color:#FFDC85">${x.coins}</div></div>`).join('') : '<div class="row-item"><div class="tt"><div class="t2">لسه مفيش هدايا في الفترة دي</div></div></div>';
    if ($('#leaders')) $('#leaders').innerHTML = rows(d.givers);
    if ($('#leadersHosts')) $('#leadersHosts').innerHTML = rows(d.hosts);
    if ($('#lbRangeLbl')) $('#lbRangeLbl').textContent = LB_LABEL[lbRange] || '';
    if ($('#lbRangeLbl2')) $('#lbRangeLbl2').textContent = LB_LABEL[lbRange] || '';
    $$('#lbTabs .utab').forEach(t => t.classList.toggle('on', t.dataset.range === lbRange));
  } catch {
    const html = netErrHtml('net_leaders', 'مش قادر أجيب الترتيب. اتأكد من النت وجرّب تاني.');
    if ($('#leaders')) $('#leaders').innerHTML = html;
    if ($('#leadersHosts')) $('#leadersHosts').innerHTML = '';
    bindNetRetry('net_leaders', loadLeaders);
  }
}
if ($('#lbTabs')) $$('#lbTabs .utab').forEach(t => t.onclick = () => { lbRange = t.dataset.range; loadLeaders(); });
if ($('#boxBtn')) $('#boxBtn').onclick = async () => {
  try {
    const r = await api('/api/luckybox', { method: 'POST', body: '{}' });
    setCoins(r.coins);
    $('#boxResult').textContent = r.prize ? ('كسبت ' + r.prize + ' كوين') : 'مفيش حظ المرة دي — جرّب تاني بعد شوية';
    toast(r.prize ? ('صندوق الحظ: +' + r.prize + ' كوين') : 'صندوق الحظ: مفيش مكسب');
    loadMissions();
  } catch (e) {
    if (e.message === 'wait') toast('استنى شوية قبل ما تفتح تاني');
    else if (e.message === 'not_enough_coins') toast('رصيدك مش كفاية');
    else toast('مش قادر أفتح الصندوق');
  }
};



/* ---------- supporters leaderboard: who gave the most, across every stream ---------- */
async function loadTop() {
  const pod = $('#topPodium'), list = $('#topList');
  if (pod) pod.innerHTML = '';
  if (list) list.innerHTML = '<div class="sub" style="padding:14px 4px;text-align:center">بنجيب الترتيب…</div>';
  let rows = [];
  try { const d = await api('/api/top?host=' + (session?.user?.id || '')); rows = d.rows || []; } catch {}
  if (!rows.length) {
    if (pod) pod.innerHTML = '';
    if (list) list.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 18px;border:1px solid rgba(255,255,255,.08);border-radius:20px;background:#111">
      <div style="width:76px;height:76px;border-radius:50%;background:rgba(var(--acc-rgb),.12);border:1px solid rgba(var(--acc-rgb),.34);display:grid;place-items:center">
        <svg class="ic" style="width:32px;height:32px;stroke:var(--acc3);fill:none;stroke-width:1.8"><use href="#i-crown"/></svg>
      </div>
      <div style="font-size:16px;font-weight:900;margin-top:15px">مفيش داعمين لسه</div>
      <div class="sub" style="margin-top:7px;font-size:11.5px;line-height:1.9;max-width:252px">أول هدية تتبعت في أي بث بتظهر هنا على طول، والأسماء بتترتب بالأكثر دعماً.</div>
      <div class="chip" style="margin-top:17px;height:40px;padding:0 18px;font-size:12px" data-go-top="1">شوف البثوث الشغالة</div>
    </div>`;
    return;
  }
  const money = n => Number(n || 0).toLocaleString('en-US');
  const top3 = rows.slice(0, 3);
  if (pod) pod.innerHTML = `<div style="display:grid;grid-template-columns:repeat(${top3.length},1fr);gap:8px;align-items:end">` + top3.map((r, i) => {
    const h = i === 0 ? 96 : (i === 1 ? 78 : 66);
    return `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;background:${i === 0 ? 'rgba(var(--acc-rgb),.14)' : '#141414'};border:1px solid ${i === 0 ? 'rgba(var(--acc-rgb),.45)' : 'rgba(255,255,255,.08)'};border-radius:16px;padding:10px 6px;min-height:${h}px;justify-content:flex-end">
      <div style="font-size:10px;font-weight:900;color:${i === 0 ? 'var(--acc3)' : '#8C93A3'}">${i + 1}</div>
      ${avin(r.name, i === 0 ? 44 : 36)}
      <div style="font-size:11.5px;font-weight:900;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</div>
      <div style="font-size:10.5px;font-weight:900;color:var(--acc3)">${money(r.coins)} كوين</div>
    </div>`;
  }).join('') + '</div>';
  const rest = rows.slice(3);
  if (list) list.innerHTML = rest.length ? rest.map((r, i) => `<div style="display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid rgba(255,255,255,.06)">
      <div style="width:20px;text-align:center;font-size:11px;font-weight:900;color:#8C93A3">${i + 4}</div>
      ${avin(r.name, 30)}
      <div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</div>
      <div style="font-size:10.5px;font-weight:800;color:#8C93A3">${money(r.gifts)} هدية</div></div>
      <div style="font-size:12px;font-weight:900;color:var(--acc3)">${money(r.coins)}</div>
    </div>`).join('') : '<div class="sub" style="padding:12px 4px;text-align:center">التلاتة اللي فوق هما كل الداعمين لحد دلوقتي</div>';
}

function egp(n) { return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
let erMin = 100, erAvail = 0;
async function loadEarnings() {
  try {
    const d = await api('/api/earnings');
    erMin = Number(d.minWithdraw) || 100;
    erAvail = Number(d.balance) || 0;
    $('#erAvail').textContent = egp(d.balance);
    $('#erTotal').textContent = egp(d.total) + ' ج.م';
    $('#erPaid').textContent = egp(d.paidOut) + ' ج.م';
    $('#erPending').textContent = egp(d.pendingOut) + ' ج.م';
    $('#erMin').textContent = 'الحد الأدنى ' + d.minWithdraw + ' ج.م';
    const stLabel = { pending: 'قيد المراجعة', approved: 'اتوافق عليه', rejected: 'مرفوض', paid: 'اتحوّل' };
    $('#wdList').innerHTML = d.withdrawals.length ? d.withdrawals.map(w => `<div class="row-item">
      <div class="ti"><svg class="ic"><use href="#i-wallet"/></svg></div>
      <div class="tt"><div class="t1">${egp(w.amount)} ج.م</div><div class="t2">${fmtTime(w.at)} · ${esc(w.vodafone)}</div></div>
      <div class="val" style="color:${w.status === 'paid' ? 'var(--acc3)' : w.status === 'rejected' ? '#FF9DB0' : '#FFDC85'}">${stLabel[w.status] || w.status}</div></div>`).join('')
      : '<div class="row-item"><div class="tt"><div class="t2">مفيش طلبات سحب</div></div></div>';
    $('#erTx').innerHTML = d.tx.length ? d.tx.map(t => `<div class="row-item">
      <div class="ti"><svg class="ic"><use href="#i-gift"/></svg></div>
      <div class="tt"><div class="t1">${esc(t.giftName)} من ${esc(t.from)}</div>
        <div class="t2">${esc(t.roomTitle || '')} · ${fmtTime(t.at)} · ${t.sharePct}%</div></div>
      <div class="val" style="color:${t.mature ? 'var(--acc3)' : 'var(--dim2)'}">${egp(t.hostEgp)} ج.م${t.mature ? '' : ' · مستني'}</div></div>`).join('')
      : '<div class="row-item"><div class="tt"><div class="t2">لسه مفيش أرباح — ابدأ بث واستقبل هدايا</div></div></div>';
  } catch {
    toast('مش قادر أفتح الأرباح');
    if ($('#wdList')) { $('#wdList').innerHTML = netErrHtml('netRetryEarn', 'مش قادر أجيب الأرباح. اتأكد من النت وجرّب تاني.'); bindNetRetry('netRetryEarn', loadEarnings); }
  }
}
let wdSending = false;
$('#wdBtn').onclick = async () => {
  if (wdSending) return;
  const amount = Number($('#wdAmount').value);
  const vodafone = $('#wdNumber').value.trim();
  if (!(amount > 0)) return toast('اكتب مبلغ صحيح');
  if (amount < erMin) return toast('الحد الأدنى للسحب ' + erMin + ' ج.م');
  if (amount > erAvail) return toast('المتاح للسحب ' + egp(erAvail) + ' ج.م بس');
  if (!/^01\d{9}$/.test(vodafone)) return toast('رقم فودافون كاش لازم 11 رقم ويبدأ بـ 01');
  openSheet('تأكيد طلب السحب',
    `<div class="sheet-kv"><span>المبلغ</span><b>${egp(amount)} ج.م</b></div>
     <div class="sheet-kv"><span>رقم فودافون كاش</span><b dir="ltr">${esc(vodafone)}</b></div>
     <div class="sheet-kv"><span>هيوصلك</span><b>بعد موافقة الإدارة</b></div>
     <div class="sub" style="margin-top:10px;font-size:11.5px;line-height:1.7">التحويل بيتم باليد على الرقم ده. لو الرقم غلط، اطلب من الإدارة تلغي الطلب.</div>
     <button class="sheet-cta" id="wdConfirm">أكيد، ابعت الطلب</button>`,
    box => {
      box.querySelector('#wdConfirm').onclick = async () => {
        if (wdSending) return;
        wdSending = true;
        const b = box.querySelector('#wdConfirm');
        b.textContent = 'بيبعت…'; b.style.opacity = '.7';
        try {
          await api('/api/withdraw', { method: 'POST', body: JSON.stringify({ amount, vodafone }) });
          closeSheet();
          toast('تم إرسال طلب السحب');
          $('#wdAmount').value = '';
          loadEarnings();
        } catch (e) {
          closeSheet();
          toast(e.message === 'below_min' ? 'المبلغ أقل من الحد الأدنى' : e.message === 'insufficient' ? 'الرصيد المتاح مش كفاية' : 'مش قادر أبعت الطلب');
        } finally { wdSending = false; }
      };
    });
};

if ($('#vfCopy')) $('#vfCopy').onclick = async () => {
  const num = ($('#vfNumber')?.textContent || '').trim();
  if (!num) return;
  try { await navigator.clipboard.writeText(num); toast('الرقم اتنسخ'); }
  catch { toast('الرقم: ' + num); }
};

async function loadWallet() {
  try {
    const [w, pk] = await Promise.all([api('/api/wallet'), api('/api/packages')]);
    $('#wBal').textContent = w.coins; setCoins(w.coins);
    topupPaused = !!pk.topupPaused || !pk.vodafone;
    if (topupPaused) {
      $('#vfLabel').textContent = 'الشحن متوقف مؤقتًا';
      if ($('#pkgMethod')) $('#pkgMethod').style.display = 'none';
      $('#vfNumber').textContent = '—';
      $('#vfNumber').style.color = 'var(--dim)';
      $('#vfHint').textContent = 'الشحن هيرجع أول ما رقم التحويل يتظبط';
      if ($('#topupBtn')) { $('#topupBtn').classList.add('off'); $('#topupBtn').style.opacity = '.45'; $('#topupBtn').style.pointerEvents = 'none'; $('#topupBtn').textContent = 'الشحن متوقف مؤقتًا'; }
      if ($('#senderInput')) { $('#senderInput').disabled = true; $('#senderInput').placeholder = 'الشحن متوقف مؤقتًا'; }
      if ($('#uploadBox')) { $('#uploadBox').style.opacity = '.45'; $('#uploadBox').style.pointerEvents = 'none'; }
    } else {
      $('#vfLabel').textContent = 'حوّل على رقم فودافون كاش';
      if ($('#pkgMethod')) $('#pkgMethod').style.display = '';
      $('#vfNumber').textContent = pk.vodafone;
      $('#vfNumber').style.color = '';
      $('#vfHint').textContent = 'وبعدها ارفع صورة التحويل واكتب رقمك';
      if ($('#topupBtn')) { $('#topupBtn').classList.remove('off'); $('#topupBtn').style.opacity = ''; $('#topupBtn').style.pointerEvents = ''; $('#topupBtn').textContent = 'أرسلت التحويل'; }
      if ($('#senderInput')) { $('#senderInput').disabled = false; $('#senderInput').placeholder = 'الرقم اللي حوّلت منه'; }
      if ($('#uploadBox')) { $('#uploadBox').style.opacity = ''; $('#uploadBox').style.pointerEvents = ''; }
    }
    if (typeof pk.coinEgp === 'number') coinEgp = pk.coinEgp;
    selectedPkg = pk.packages[1] ? pk.packages[1].id : pk.packages[0].id;
    $('#pkgGrid').innerHTML = pk.packages.map(p => `<div class="pkg" data-pkg="${p.id}">
      <div class="pc"><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><use href="#i-coin"/></svg>${p.coins}</div>
      <div class="pp">${p.egp} جنيه</div></div>`).join('');
    if ($('#topupPausedBar')) $('#topupPausedBar').style.display = topupPaused ? 'block' : 'none';
    $$('#pkgGrid .pkg').forEach(el => el.onclick = () => {
      if (topupPaused) return toast('الشحن متوقف مؤقتًا — هيرجع أول ما رقم التحويل يتظبط');
      selectedPkg = el.dataset.pkg;
      $$('#pkgGrid .pkg').forEach(x => x.classList.toggle('on', x.dataset.pkg === selectedPkg));
    });
    $$('#pkgGrid .pkg').forEach(x => x.classList.toggle('on', !topupPaused && x.dataset.pkg === selectedPkg));
    loadMissions(); loadLeaders();
    $('#orders').innerHTML = w.orders.length ? w.orders.map(o => `<div class="rows" style="margin-bottom:8px"><div class="row-item" style="border:none">
      <div class="ti"><svg class="ic"><use href="#i-wallet"/></svg></div>
      <div class="tt"><div class="t1">${o.coins} كوين · ${o.egp} ج.م</div><div class="t2">${fmtTime(o.at)}</div></div>
      <div class="val" style="color:${o.status === 'approved' ? 'var(--acc3)' : o.status === 'rejected' ? '#FF9DB0' : '#FFDC85'}">${o.status === 'approved' ? 'مقبول' : o.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}</div>
    </div></div>`).join('') : emptyBox('i-wallet', 'مفيش طلبات شحن لسه', 'اختار حزمة وارفع صورة التحويل');
  } catch {
    toast('مش قادر أفتح المحفظة');
    if ($('#pkgGrid')) { $('#pkgGrid').innerHTML = netErrHtml('netRetryWallet', 'مش قادر أجيب بيانات المحفظة. اتأكد من النت وجرّب تاني.'); bindNetRetry('netRetryWallet', loadWallet); }
    if ($('#orders')) $('#orders').innerHTML = '';
  }
}
$('#uploadBox').onclick = () => $('#shotInput').click();
$('#shotInput').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 900, sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      shotData = c.toDataURL('image/jpeg', 0.7);
      const p = $('#shotPreview'); p.src = shotData; p.style.display = 'block';
      $('#uploadTitle').textContent = 'تم اختيار الصورة';
      $('#uploadSub').textContent = 'اضغط لتغييرها';
    };
    img.src = rd.result;
  };
  rd.readAsDataURL(f);
};
let coinEgp = 0.5;
$('#customCoins').addEventListener('input', e => {
  const n = Math.floor(Number(e.target.value.replace(/[^0-9]/g, '')));
  if (!n) { $('#customPrice').textContent = ''; return; }
  if (n < 10) { $('#customPrice').textContent = 'الحد الأدنى 10 كوين'; return; }
  if (n > 3000000) { $('#customPrice').textContent = 'الحد الأقصى 3,000,000 كوين'; return; }
  $('#customPrice').textContent = Math.round(n * coinEgp) + ' جنيه';
});
$('#topupBtn').onclick = async () => {
  if (topupPaused) return toast('الشحن متوقف مؤقتًا لحد ما رقم التحويل يتظبط');
  const sender = $('#senderInput').value.trim();
  if (sender.length < 6) return toast('اكتب الرقم اللي حوّلت منه');
  if (!shotData) return toast('ارفع صورة التحويل');
  const custom = Math.floor(Number(($('#customCoins').value || '').replace(/[^0-9]/g, '')));
  if ($('#customCoins').value.trim() !== '') {
    if (!(custom >= 10)) return toast('الحد الأدنى 10 كوين');
    if (custom > 3000000) return toast('الحد الأقصى 3,000,000 كوين');
  }
  try {
    const body = { sender, shot: shotData };
    if (custom) body.customCoins = custom; else body.packageId = selectedPkg;
    await api('/api/topup', { method: 'POST', body: JSON.stringify(body) });
    toast('تم إرسال الطلب — هيتراجع ويتضاف الرصيد');
    $('#senderInput').value = ''; shotData = null;
    $('#shotPreview').style.display = 'none'; $('#shotPreview').src = '';
    $('#uploadTitle').textContent = 'ارفع صورة التحويل'; $('#uploadSub').textContent = 'من معرض الصور · صورة واحدة';
    $('#customCoins').value = ''; $('#customPrice').textContent = '';
    loadWallet();
  } catch { toast('مش قادر أبعت الطلب'); }
};

/* ---------- boot ---------- */
$$('[data-go]').forEach(b => b._b = 1);
if (session) {
  paintUser();
  let resume = null;
  try { const r = JSON.parse(localStorage.getItem('alhawa_live') || 'null'); if (r && r.id && Date.now() - (r.at || 0) < 6 * 3600 * 1000) resume = r.id; } catch {}
  if (resume) { window.__liveRoomId = resume; enterRoom(resume, true); }
  else { show('home'); openLinkedRoom(); }
} else { show('login'); }
/* a reload or a switch to another app is not the end of the stream: the room keeps its last heartbeat,
   the host comes back into it, and only an explicit end (or four silent minutes) closes it */
window.addEventListener('pagehide', () => { if (isHost && roomId) { try { navigator.sendBeacon('/api/rooms/' + roomId + '/heartbeat', '{}'); } catch {} } });
