
const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

async function livekitToken(env, identity, name, room, canPublish) {
  const now = Math.floor(Date.now()/1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: env.LK_API_KEY, sub: identity, name, nbf: now - 10, exp: now + 7200,
    video: { roomJoin: true, room, canPublish: !!canPublish, canSubscribe: true, canPublishData: true }
  };
  const data = b64url(enc.encode(JSON.stringify(header))) + '.' + b64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', enc.encode(env.LK_API_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return data + '.' + b64url(sig);
}


const GIFTS = [
  { id: 'rose',     name: 'وردة',     price: 1,    dur: 3, emoji: '🌹' },
  { id: 'heart',    name: 'قلب',      price: 5,    dur: 3, emoji: '❤️' },
  { id: 'teddy',    name: 'دبدوب',    price: 10,   dur: 4, emoji: '🧸' },
  { id: 'crown',    name: 'تاج',      price: 50,   dur: 4, emoji: '👑' },
  { id: 'lion',     name: 'أسد',      price: 100,  dur: 5, emoji: '🦁' },
  { id: 'rocket',   name: 'صاروخ',    price: 200,  dur: 5, emoji: '🚀' },
  { id: 'pyramids', name: 'الأهرامات', price: 1000, dur: 6, emoji: '🔺' }
];


function dayKey(ts) { const d = new Date(ts + 3 * 3600 * 1000); return d.toISOString().slice(0, 10); }
async function getDaily(env, userId) {
  const k = 'd:' + userId + ':' + dayKey(Date.now());
  return (await getJson(env, k)) || { gift: 0, box: 0, watch: 0, stream: 0, claimed: {} };
}
async function saveDaily(env, userId, d) {
  const k = 'd:' + userId + ':' + dayKey(Date.now());
  await putJson(env, k, d, 60 * 60 * 30);
}
async function bumpDaily(env, userId, patch) {
  const d = await getDaily(env, userId);
  if (patch.gift) d.gift = (d.gift || 0) + patch.gift;
  if (patch.box) d.box = (d.box || 0) + patch.box;
  if (patch.watch) d.watch = (d.watch || 0) + patch.watch;
  if (patch.stream) d.stream = 1;
  await saveDaily(env, userId, d);
  return d;
}
const XP_STEPS = [0, 50, 150, 350, 700, 1200, 2000, 3200, 5000, 7500, 11000, 16000, 23000, 32000, 45000];
function levelFor(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 0; i < XP_STEPS.length; i++) if (total >= XP_STEPS[i]) level = i + 1;
  const cur = XP_STEPS[level - 1] || 0;
  const next = XP_STEPS[level] != null ? XP_STEPS[level] : null;
  return { level, xp: total, levelXp: total - cur, nextXp: next != null ? next - cur : null, nextAt: next };
}
async function addXp(env, userId, amount) {
  if (!userId || !amount) return null;
  const u = await getJson(env, 'u:' + userId);
  if (!u) return null;
  const before = levelFor(u.xp || 0).level;
  u.xp = Math.max(0, (u.xp || 0) + Math.floor(amount));
  await putJson(env, 'u:' + userId, u);
  const after = levelFor(u.xp).level;
  return { xp: u.xp, level: after, levelUp: after > before };
}

const MISSIONS = [
  { id: 'watch', name: 'اتفرج 5 دقايق على بث', target: 300, unit: 'sec', reward: 0, xp: 30 },
  { id: 'gift', name: 'ابعت هدية في أي بث', target: 1, unit: 'coin', reward: 0, xp: 40 },
  { id: 'stream', name: 'ابدأ بث بنفسك', target: 1, unit: 'stream', reward: 0, xp: 60 }
];
function missionProgress(d) {
  return {
    watch: Math.min(d.watch || 0, 300),
    gift: Math.min(d.gift || 0, 1),
    box: Math.min(d.box || 0, 1),
    stream: Math.min(d.stream || 0, 1)
  };
}




async function roomMature(env, roomId) {
  const marker = await env.KV.get('ended:' + roomId);
  if (marker) return true;
  const r = await getJson(env, 'r:' + roomId);
  /* a host tab that is backgrounded is throttled to about one heartbeat a minute, so the window must outlast that */
  return !r || (r.lastSeen && Date.now() - r.lastSeen > 240000) || !!r.ended;
}
async function earningsFor(env, userId) {
  const st = await getSettings(env);
  const entries = (await getJson(env, 'led:' + userId)) || [];
  const withdrawals = (await getJson(env, 'wd:' + userId)) || [];
  /* one round of lookups for every distinct room, in parallel: the serial version made the earnings screen crawl */
  const roomIds = [];
  for (const e of entries) if (e.roomId && roomIds.indexOf(e.roomId) < 0) roomIds.push(e.roomId);
  const matureFlags = await Promise.all(roomIds.map(id => roomMature(env, id).catch(() => false)));
  const matureCache = {};
  for (let i = 0; i < roomIds.length; i++) matureCache[roomIds[i]] = matureFlags[i];
  let total = 0, available = 0;
  const tx = [];
  for (const e of entries) {
    total += e.hostEgp;
    const mature = !!matureCache[e.roomId];
    if (mature) available += e.hostEgp;
    tx.push({ ...e, mature });
  }
  const paidOut = withdrawals.filter(w => w.status === 'paid').reduce((a, w) => a + w.amount, 0);
  const pendingOut = withdrawals.filter(w => w.status === 'pending' || w.status === 'approved').reduce((a, w) => a + w.amount, 0);
  const balance = Math.max(0, Math.round((available - paidOut - pendingOut) * 100) / 100);
  return {
    total: Math.round(total * 100) / 100,
    available: Math.round(available * 100) / 100,
    paidOut: Math.round(paidOut * 100) / 100,
    pendingOut: Math.round(pendingOut * 100) / 100,
    balance,
    minWithdraw: st.minWithdraw,
    split: st.earningsSplit,
    coinEgp: st.coinEgp,
    tx: tx.slice(-50).reverse(),
    withdrawals: withdrawals.slice(-20).reverse()
  };
}


function badgeFor(total) {
  if (total >= 1000) return { id: 'star', name: 'نجم', tier: 3 };
  if (total >= 300) return { id: 'gold', name: 'داعم ذهبي', tier: 2 };
  if (total >= 50) return { id: 'supporter', name: 'داعم', tier: 1 };
  return null;
}
async function giftHistory(env, userId) { return (await getJson(env, 'gh:' + userId)) || []; }
async function userBadge(env, userId) {
  const h = await giftHistory(env, userId);
  const total = h.reduce((a, x) => a + (x.coins || 0), 0);
  return { total, badge: badgeFor(total) };
}

function monthKey(d) {
  const t = new Date((d || Date.now()) + 2 * 3600 * 1000); // Cairo approx (UTC+2)
  return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0');
}

function weekWindow(nowMs) {
  const now = nowMs || Date.now();
  const cairo = new Date(now + 2 * 3600 * 1000);
  const dow = cairo.getUTCDay(); // 0=Sun
  const back = (dow + 6) % 7; // days since Monday
  const startUtc = Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate() - back) - 2 * 3600 * 1000;
  const end = startUtc + 7 * 24 * 3600 * 1000;
  const d = new Date(startUtc + 2 * 3600 * 1000);
  const key = d.getUTCFullYear() + 'W' + String(Math.ceil((((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1) / 7)).padStart(2, '0');
  return { key, start: startUtc, end };
}

async function allUsers(env) {
  const idx = await env.KV.list({ prefix: 'u:', limit: 500 });
  const out = [];
  for (const k of idx.keys) {
    const u = await getJson(env, k.name);
    if (u && !u.banned) out.push(u);
  }
  return out;
}

async function monthlyBoard(env) {
  const mk = monthKey();
  const users = await allUsers(env);
  const rows = users.map(u => ({
    id: u.id, name: u.name,
    coins: (u.mStat && u.mStat.m === mk) ? (u.mStat.coins || 0) : 0
  })).filter(r => r.coins > 0).sort((a, b) => b.coins - a.coins);
  return { month: mk, rows };
}

async function monthlyRank(env, userId) {
  const b = await monthlyBoard(env);
  const i = b.rows.findIndex(r => r.id === userId);
  return i >= 0 && i < 3 ? i + 1 : 0;
}


/* one small board per host, kept up to date on every gift: reading the ranking must never walk every user */
async function bumpHostBoard(env, hostId, supporterId, coins) {
  try {
    if (!hostId || !supporterId || hostId === supporterId) return;
    const k = 'hb:' + hostId;
    const b = (await getJson(env, k)) || {};
    const cur = b[supporterId] || { c: 0, g: 0, t: 0 };
    b[supporterId] = { c: cur.c + (coins || 0), g: cur.g + 1, t: Date.now() };
    await putJson(env, k, b);
  } catch {}
}

async function topSupporterOf(env, hostId, withinMs) {
  const since = Date.now() - (withinMs || 30 * 24 * 3600 * 1000);
  const users = await allUsers(env);
  let best = null, bestCoins = 0;
  for (const u of users) {
    if (u.id === hostId) continue;
    const h = (await getJson(env, 'gh:' + u.id)) || [];
    const total = h.reduce((a, x) => a + ((x.hostId === hostId && x.at >= since) ? (x.coins || 0) : 0), 0);
    if (total > bestCoins) { bestCoins = total; best = u; }
  }
  return best ? { user: best, coins: bestCoins } : null;
}

async function audit(env, actor, action, target, meta) {
  const list = (await getJson(env, 'audit')) || [];
  list.push({ id: uid(6), at: Date.now(), actor, action, target, meta: meta || null });
  await putJson(env, 'audit', list.slice(-500));
}
async function rateLimit(env, key, limit, windowSec) {
  try {
    const k = 'rl:' + key;
    const cur = (await getJson(env, k)) || { n: 0, reset: Date.now() + windowSec * 1000 };
    if (Date.now() > cur.reset) { cur.n = 0; cur.reset = Date.now() + windowSec * 1000; }
    cur.n += 1;
    if (cur.n <= limit + 3) await putJson(env, k, cur, windowSec + 5);
    return cur.n <= limit;
  } catch (e) {
    return true; // never break the flow because the counter failed
  }
}
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

let _stCache = { at: 0, v: null };
async function getSettings(env) {
  const now = Date.now();
  if (_stCache.v && now - _stCache.at < 5000) return _stCache.v;
  const st = (await getJson(env, 'settings')) || {};
  const v = { giftsDisabled: false, chatLocked: false, testViewers: null, earningsSplit: 50, coinEgp: BASE_COIN_EGP, minWithdraw: 100, promoPrice: 100, promoMinutes: 30, superChatMin: 10, clipDailyLimit: 1000, clipMaxMb: 20, tournamentPrizes: [500, 300, 200], tournamentOn: true, referralReward: 50, ...st };
  _stCache = { at: now, v };
  return v;
}
async function giftsList(env) {
  const st = await getSettings(env);
  const op = st.giftPrices || {};
  return GIFTS.map(g => ({ ...g, price: typeof op[g.id] === 'number' ? op[g.id] : g.price }));
}
async function packagesList(env) {
  const st = await getSettings(env);
  const op = st.packages || {};
  return PACKAGES.map(p => op[p.id] ? { ...p, ...op[p.id] } : { ...p });
}
async function sha256hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function isAdmin(env, req) {
  const k = req.headers.get('x-admin-key') || '';
  if (!k) return false;
  /* a rotated key in KV always wins: once the owner changes the password, the old one stops working */
  const stored = await env.KV.get('adminKey');
  if (stored) return (await sha256hex(k)) === stored;
  if (env.ADMIN_PASS && k === env.ADMIN_PASS) return true;
  return false;
}

const PACKAGES = [
  { id: 'p100',   coins: 100,   egp: 50 },
  { id: 'p550',   coins: 550,   egp: 250 },
  { id: 'p1200',  coins: 1200,  egp: 500 },
  { id: 'p3000',  coins: 3000,  egp: 1200 },
  { id: 'p7000',  coins: 7000,  egp: 2500 },
  { id: 'p15000', coins: 15000, egp: 5000 }
];
// Base EGP value of one coin, from the entry package (100 coins = 10 EGP).
const BASE_COIN_EGP = 0.5; // default only; the live value is settings.coinEgp
const CUSTOM_MIN_COINS = 10;
const CUSTOM_MAX_COINS = 3000000;
const VODAFONE_NUMBER = '01272150709'; // the site's transfer number, given by the owner. Top-ups are on.

const uid = (n=8) => crypto.randomUUID().replace(/-/g,'').slice(0,n);
const j = (d, s=200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
const pub = u => ({ id: u.id, name: u.name, coins: u.coins, banned: u.banned, verified: !!u.verified, email: u.email || null, emailVerified: !!u.emailVerified });


/* ---------- real accounts: email + password ----------
   Cloudflare Workers has no native scrypt or bcrypt, and a pure-JS one blows the CPU budget of a request.
   PBKDF2-HMAC-SHA256 is the platform-native KDF, with a 16-byte random salt per account and 100,000 rounds
   (Workers refuses more). Nothing is ever stored in clear. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
/* Workers' WebCrypto refuses PBKDF2 above 100,000 iterations, so 100k is the ceiling on this platform. */
const PBKDF2_ROUNDS = 100000;

/* ---- transactional email ---- */
function mailerKind(env) {
  if (env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET) return 'gmail';
  if (env.MAILJET_KEY && env.MAILJET_SECRET) return 'mailjet';
  if (env.BREVO_KEY) return 'brevo';
  if (env.RESEND_KEY) return 'resend';
  return null;
}
async function sendMail(env, m) {
  const kind = mailerKind(env);
  const fromEmail = env.MAIL_FROM_EMAIL || 'no-reply@alhawa.app';
  const fromName = env.MAIL_FROM_NAME || 'على الهوا';
  if (!kind) return { ok: false, error: 'no_mailer' };
  try {
    if (kind === 'mailjet') {
      const r = await fetch('https://api.mailjet.com/v3.1/send', {
        method: 'POST',
        headers: { 'Authorization': 'Basic ' + btoa(env.MAILJET_KEY + ':' + env.MAILJET_SECRET), 'Content-Type': 'application/json' },
        body: JSON.stringify({ Messages: [{ From: { Email: fromEmail, Name: fromName }, To: [{ Email: m.to, Name: m.toName || m.to }], Subject: m.subject, TextPart: m.text, HTMLPart: m.html }] })
      });
      if (!r.ok) return { ok: false, error: 'mailjet_' + r.status, detail: (await r.text()).slice(0, 200) };
      return { ok: true };
    }
    if (kind === 'brevo') {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': env.BREVO_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: { email: fromEmail, name: fromName }, to: [{ email: m.to, name: m.toName || m.to }], subject: m.subject, textContent: m.text, htmlContent: m.html })
      });
      if (!r.ok) return { ok: false, error: 'brevo_' + r.status, detail: (await r.text()).slice(0, 200) };
      return { ok: true };
    }
    if (kind === 'gmail') {
      const rt = env.GMAIL_REFRESH_TOKEN || await env.KV.get('mail:gtoken');
      if (!rt) return { ok: false, error: 'gmail_no_token' };
      const tok = await gmailAccessToken(env, rt);
      if (!tok.ok) return { ok: false, error: tok.error };
      const raw = buildMime({ from: fromEmail, fromName, to: m.to, toName: m.toName, subject: m.subject, text: m.text, html: m.html });
      const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok.access, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw })
      });
      if (!r.ok) return { ok: false, error: 'gmail_' + r.status, detail: (await r.text()).slice(0, 200) };
      return { ok: true };
    }
    if (kind === 'resend') {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + env.RESEND_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromName + ' <' + fromEmail + '>', to: [m.to], subject: m.subject, text: m.text, html: m.html })
      });
      if (!r.ok) return { ok: false, error: 'resend_' + r.status, detail: (await r.text()).slice(0, 200) };
      return { ok: true };
    }
  } catch (e) {
    return { ok: false, error: 'mail_threw', detail: String(e && e.message || e).slice(0, 160) };
  }
  return { ok: false, error: 'no_mailer' };
}

/* ---- Gmail as the mailer: the project's own mailbox, authorised once by its owner ---- */
function b64urlBytes(bytes) {
  let bin = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlText(str) { return b64urlBytes(new TextEncoder().encode(str)); }
function buildMime(m) {
  const boundary = 'alhawa-' + Math.random().toString(36).slice(2);
  const encName = m.fromName ? '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(m.fromName))) + '?=' : '';
  const subj = '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(m.subject))) + '?=';
  const lines = [
    'From: ' + (encName ? encName + ' ' : '') + '<' + m.from + '>',
    'To: <' + m.to + '>',
    'Subject: ' + subj,
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    '',
    '--' + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(unescape(encodeURIComponent(m.text || ''))),
    '--' + boundary,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(unescape(encodeURIComponent(m.html || ''))),
    '--' + boundary + '--',
    ''
  ];
  return b64urlText(lines.join('\r\n'));
}
async function gmailAccessToken(env, refresh) {
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, refresh_token: refresh, grant_type: 'refresh_token' })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) return { ok: false, error: 'gmail_refresh_' + r.status };
    return { ok: true, access: d.access_token };
  } catch (e) { return { ok: false, error: 'gmail_refresh_threw' }; }
}
function codeEmail(kind, code, name) {
  const what = kind === 'reset' ? 'استرجاع كلمة السر' : 'تأكيد إيميلك';
  const text = 'أهلاً ' + (name || '') + '،\n\nكود ' + what + ' على «على الهوا» هو: ' + code + '\n\nالكود صالح ١٥ دقيقة. لو مش انت اللي طلبته، تجاهل الرسالة.\n\nعلى الهوا — Alhawa, Alexandria, Egypt';
  const html = '<div style="font-family:system-ui,Segoe UI,Arial;direction:rtl;text-align:right;color:#111">'
    + '<p style="font-size:15px">أهلاً ' + escapeHtml(name || '') + '،</p>'
    + '<p style="font-size:14px">كود ' + what + ' على «على الهوا»:</p>'
    + '<div style="font-size:34px;font-weight:900;letter-spacing:10px;color:#2563EB;padding:14px 0">' + code + '</div>'
    + '<p style="font-size:12px;color:#666">الكود صالح ١٥ دقيقة. لو مش انت اللي طلبته، تجاهل الرسالة.</p>'
    + '<p style="font-size:11px;color:#999;margin-top:18px">على الهوا — Alhawa, Alexandria, Egypt</p></div>';
  return { subject: 'كود ' + what + ' — على الهوا', text, html };
}
function escapeHtml(v) { return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
async function sendCode(env, user, kind) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const m = codeEmail(kind, code, user.name);
  const r = await sendMail(env, { to: user.email, toName: user.name, subject: m.subject, text: m.text, html: m.html });
  if (!r.ok) return { sent: false, error: r.error };
  await putJson(env, (kind === 'reset' ? 'rc:' : 'vc:') + user.id, { c: code, e: Date.now() + 15 * 60 * 1000, tries: 0 });
  return { sent: true };
}
async function checkCode(env, userId, kind, code) {
  const key = (kind === 'reset' ? 'rc:' : 'vc:') + userId;
  const rec = await getJson(env, key);
  if (!rec) return 'code_missing';
  if (Date.now() > rec.e) { try { await env.KV.delete(key); } catch {} return 'code_expired'; }
  if ((rec.tries || 0) >= 6) return 'code_locked';
  if (rec.c !== code) {
    rec.tries = (rec.tries || 0) + 1;
    await putJson(env, key, rec);
    return 'code_wrong';
  }
  try { await env.KV.delete(key); } catch {}
  return null;
}

function pwOk(pw) { return typeof pw === 'string' && pw.length >= 8 && pw.length <= 200; }
function unb64url(s) { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0)); }
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ROUNDS, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2$' + PBKDF2_ROUNDS + '$' + b64url(salt) + '$' + b64url(bits);
}
async function checkPassword(pw, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64url(parts[2]), iterations: Number(parts[1]) || PBKDF2_ROUNDS, hash: 'SHA-256' }, key, 256);
    const a = b64url(bits), b = parts[3];
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  } catch { return false; }
}
async function newSession(env, u) {
  const t = uid(24);
  await env.KV.put('t:' + t, u.id, { expirationTtl: 180 * 24 * 3600 });
  return t;
}
function cleanName(v) { return clean(v, 24).replace(/[<>\/]/g, '').trim(); }

/* LiveKit's free tier meters viewer-minutes. We cannot read their dashboard, so we count what the rooms actually
   served and keep a monthly total — enough to warn the host and to stop new viewers politely before it runs dry. */
const LK_FREE_MINUTES = 5000;
async function usageGet(env) {
  const key = 'use:' + monthKey();
  const used = Number(await env.KV.get(key)) || 0;
  const left = Math.max(0, LK_FREE_MINUTES - used);
  return { limit: LK_FREE_MINUTES, used: Math.round(used * 10) / 10, left: Math.round(left * 10) / 10 };
}

async function getJson(env, key) { return await env.KV.get(key, 'json'); }
/* keep a small, cheap ring of failures so the owner can see what broke without paying for a logging service */
async function logError(env, kind, msg, extra) {
  try {
    const list = (await getJson(env, 'errs')) || [];
    const hourAgo = Date.now() - 3600000;
    if (list.filter(e => e.at > hourAgo).length >= 60) return;
    list.push({ id: uid(6), at: Date.now(), kind: String(kind || 'app').slice(0, 20), msg: String(msg || '').slice(0, 300), extra: extra || null });
    await putJson(env, 'errs', list.slice(-200));
  } catch {}
}
/* one D1 round trip for a whole set of keys instead of one per key */
async function getJsonMany(env, keys) {
  const out = new Array(keys.length).fill(null);
  if (!keys.length) return out;
  await ensureDb(env);
  const now = Date.now();
  for (let i = 0; i < keys.length; i += 90) {
    const chunk = keys.slice(i, i + 90);
    const ph = chunk.map((_, n) => '?' + (n + 2)).join(',');
    let rows = [];
    try {
      const res = await env.DB.prepare('SELECT k, v, exp FROM kv WHERE k IN (' + ph + ')').bind(now, ...chunk).all();
      rows = res.results || [];
    } catch { continue; }
    const byKey = {};
    rows.forEach(r => { if (!(r.exp && r.exp < now)) byKey[r.k] = r.v; });
    chunk.forEach((k, n) => {
      const v = byKey[k];
      if (typeof v !== 'string') return;
      try { out[i + n] = JSON.parse(v); } catch { out[i + n] = null; }
    });
  }
  return out;
}
async function putJson(env, key, val, ttl) {
  const opts = ttl ? { expirationTtl: ttl } : undefined;
  await env.KV.put(key, JSON.stringify(val), opts);
}

async function currentUser(env, req) {
  const t = (req.headers.get('authorization')||'').replace('Bearer ','').trim();
  if (!t) return null;
  /* token and user in one query: every authenticated call used to pay two round trips */
  try {
    await ensureDb(env);
    const row = await env.DB.prepare("SELECT u.v AS v FROM kv t JOIN kv u ON u.k = 'u:' || t.v WHERE t.k = ?1 AND (t.exp IS NULL OR t.exp > ?2) AND (u.exp IS NULL OR u.exp > ?2)").bind('t:' + t, Date.now()).first();
    if (!row || typeof row.v !== 'string') return null;
    const u = JSON.parse(row.v);
    return u && !u.banned ? u : null;
  } catch {
    const userId = await env.KV.get('t:' + t);
    if (!userId) return null;
    const u = await getJson(env, 'u:' + userId);
    return u && !u.banned ? u : null;
  }
}

const RECENT_MS = 24 * 3600 * 1000;
async function roomList(env) {
  /* every storage read is a D1 round trip, so read the settings and the index together and
     then all rooms at once - a loop here cost one round trip per room on every home load */
  const [ids0] = await getJsonMany(env, ['rooms']);
  const st = await getSettings(env);
  const testV = (typeof st.testViewers === 'number') ? st.testViewers : null;
  const ids = Array.isArray(ids0) ? ids0.slice(-60) : [];
  const rows = await getJsonMany(env, ids.map(id => 'r:' + id));
  const now = Date.now();
  const live = [];
  const recent = [];
  const keep = [];
  rows.forEach((r, i) => {
    if (!r) return;
    const fresh = r.lastSeen && (now - r.lastSeen < 240000);
    const endedAt = r.endedAt || (r.ended ? r.lastSeen : 0) || 0;
    if (!r.ended && fresh) {
      keep.push(ids[i]);
      live.push({ id: r.id, title: r.title, hostId: r.hostId, hostName: r.hostName, viewers: testV !== null ? testV : (r.viewers || 0), category: r.category, mode: r.mode || 'camera', likes: r.likes || 0, entryPrice: r.entryPrice || 0, coins: r.coins || 0, thumbAt: r.thumbAt || 0, promoUntil: (r.promoUntil && r.promoUntil > now) ? r.promoUntil : 0 });
      return;
    }
    /* a stream that ended (or went quiet) in the last day stays on the home page as a recent one */
    const when = endedAt || r.lastSeen || r.createdAt || 0;
    if (now - when < RECENT_MS) {
      keep.push(ids[i]);
      recent.push({ id: r.id, title: r.title, hostName: r.hostName, hostId: r.hostId, category: r.category, viewers: r.peakViewers || r.viewers || 0, coins: r.coins || 0, thumbAt: r.thumbAt || 0, endedAt: when });
    }
  });
  /* prune the index so rooms that are older than a day stop costing a read on every home load */
  if (keep.length !== ids.length) {
    try {
      const nowIds = (await getJson(env, 'rooms')) || [];
      const drop = new Set(ids.filter(id => !keep.includes(id)));
      const merged = nowIds.filter(id => !drop.has(id));
      if (merged.length !== nowIds.length) await putJson(env, 'rooms', merged);
    } catch { /* a failed prune is not worth failing the home list for */ }
  }
  live.sort((a, b) => (b.viewers || 0) - (a.viewers || 0) || (b.promoUntil || 0) - (a.promoUntil || 0));
  recent.sort((a, b) => (b.coins || 0) - (a.coins || 0) || (b.endedAt || 0) - (a.endedAt || 0));
  return { live, recent: recent.slice(0, 12) };
}

const CAT_LIST = ['ألعاب', 'موسيقى', 'دردشة', 'طبخ', 'ترفيه', 'رياضة'];

function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u065F\u0670]/g, '').trim();
}

async function searchAll(env, q, category) {
  const nq = norm(q);
  let rooms = (await roomList(env)).live;
  if (category && category !== 'الكل') rooms = rooms.filter(r => r.category === category);
  if (nq) rooms = rooms.filter(r => norm(r.title).includes(nq) || norm(r.hostName).includes(nq) || norm(r.category).includes(nq));
  rooms.sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
  let hosts = [];
  if (nq) {
    const idx = await env.KV.list({ prefix: 'u:', limit: 500 });
    const keys = idx.keys.slice(0, 500).map(k => k.name);
    const users = await Promise.all(keys.map(k => getJson(env, k).catch(() => null)));
    for (const u of users) {
      if (hosts.length >= 8) break;
      if (!u || u.banned) continue;
      if (!norm(u.name).includes(nq)) continue;
      const liveRoom = rooms.find(r => r.hostId === u.id);
      hosts.push({ id: u.id, name: u.name, coins: u.coins || 0, live: !!liveRoom, roomId: liveRoom ? liveRoom.id : null });
    }
  }
  return { rooms, hosts };
}

/* ---------- Web Push (VAPID, no libraries) ---------- */
function b64u(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uDec(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function vapidKeys(env) {
  const saved = await getJson(env, 'vapid');
  if (saved && saved.priv && saved.pub) return saved;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  const out = { priv, pub: b64u(raw), at: Date.now() };
  await putJson(env, 'vapid', out);
  return out;
}
async function vapidHeader(env, endpoint) {
  const k = await vapidKeys(env);
  const aud = new URL(endpoint).origin;
  const enc = new TextEncoder();
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:push@alhawa.app' })));
  const signing = header + '.' + payload;
  const key = await crypto.subtle.importKey('jwk', k.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signing));
  return 'vapid t=' + signing + '.' + b64u(sig) + ', k=' + k.pub;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8);
  return new Uint8Array(bits);
}
/* RFC 8291 payload encryption for a push subscription */
async function encryptPush(sub, text) {
  const uaPub = b64uDec(sub.keys.p256dh);
  const auth = b64uDec(sub.keys.auth);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const info = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...uaPub, ...asPub]);
  const ikm = await hkdf(auth, shared, info, 32);
  const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);
  const plain = new TextEncoder().encode(text);
  const padded = new Uint8Array(plain.length + 1);
  padded.set(plain); padded[plain.length] = 2;
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, padded));
  const head = new Uint8Array(16 + 4 + 1 + asPub.length);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096, false);
  head[20] = asPub.length;
  head.set(asPub, 21);
  const body = new Uint8Array(head.length + ct.length);
  body.set(head, 0); body.set(ct, head.length);
  return body;
}
async function sendPush(env, sub, text) {
  try {
    const auth = await vapidHeader(env, sub.endpoint);
    let body = null;
    try { body = await encryptPush(sub, text); } catch { body = null; }
    const headers = { Authorization: auth, TTL: '120' };
    if (body) headers['Content-Encoding'] = 'aes128gcm';
    const res = await fetch(sub.endpoint, { method: 'POST', headers, body: body || undefined });
    return res.status;
  } catch { return 0; }
}
async function notifyFollowers(env, host, room) {
  const fol = (await getJson(env, 'fol:' + host.id)) || [];
  const ids = Array.isArray(fol) ? fol.slice(-500) : [];
  if (!ids.length) return;
  const subs = await getJsonMany(env, ids.map(id => 'ps:' + id));
  const text = JSON.stringify({ title: host.name + ' بدأ بث دلوقتي', body: room.title || 'ادخل اتفرج', url: '/r/' + room.id, tag: 'live-' + room.id });
  let sent = 0;
  await Promise.all(subs.map(async (sub, i) => {
    if (!sub || !sub.endpoint || !sub.keys) return;
    const st = await sendPush(env, sub, text);
    if (st >= 200 && st < 300) sent++;
    else if (st === 404 || st === 410) { try { await env.KV.delete('ps:' + ids[i]); } catch {} }
  }));
  return sent;
}

/* ---- storage: KV-compatible layer on D1 ------------------------------------
   The free KV plan allows 1,000 writes/day, which a live app burns in hours.
   D1's free plan allows 100,000 writes/day, so every key/value goes there.
   The interface below matches the parts of the KV API this worker uses. */
let dbReady = false;
async function ensureDb(env) {
  if (dbReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, b BLOB, exp INTEGER)').run();
  dbReady = true;
}
function dbKv(env) {
  return {
    async get(key, type) {
      await ensureDb(env);
      const row = await env.DB.prepare('SELECT v, b, exp FROM kv WHERE k = ?1').bind(key).first();
      if (!row) return null;
      if (row.exp && row.exp < Date.now()) {
        try { await env.DB.prepare('DELETE FROM kv WHERE k = ?1').bind(key).run(); } catch {}
        return null;
      }
      if (row.b != null) return row.b;
      if (type === 'json') { try { return JSON.parse(row.v); } catch { return null; } }
      return row.v;
    },
    async put(key, value, opts) {
      await ensureDb(env);
      const exp = opts && opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : null;
      let v = null, b = null;
      if (value instanceof ArrayBuffer) b = new Uint8Array(value);
      else if (ArrayBuffer.isView(value)) b = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      else v = String(value);
      await env.DB.prepare('INSERT INTO kv (k, v, b, exp) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(k) DO UPDATE SET v = excluded.v, b = excluded.b, exp = excluded.exp')
        .bind(key, v, b, exp).run();
    },
    async delete(key) {
      await ensureDb(env);
      await env.DB.prepare('DELETE FROM kv WHERE k = ?1').bind(key).run();
    },
    async list(opts) {
      await ensureDb(env);
      const prefix = (opts && opts.prefix) || '';
      const limit = Math.min(1000, (opts && opts.limit) || 1000);
      const res = await env.DB.prepare('SELECT k FROM kv WHERE k >= ?1 AND k < ?2 ORDER BY k LIMIT ?3')
        .bind(prefix, prefix + '\uffff', limit).all();
      return { keys: (res.results || []).map(r => ({ name: r.k })) };
    }
  };
}

async function migrateOldKv(env, raw) {
  let cursor = null, scanned = 0, copied = 0;
  do {
    const page = await raw.list(cursor ? { cursor, limit: 1000 } : { limit: 1000 });
    for (const k of page.keys) {
      scanned++;
      const bin = k.name.startsWith('clipb:');
      const val = bin ? await raw.get(k.name, { type: 'arrayBuffer' }) : await raw.get(k.name);
      if (val == null) continue;
      await env.KV.put(k.name, bin ? val : String(val));
      copied++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return { scanned, copied };
}

async function handleRequest(req, env, ctx) {
  if (env.DB) { const rawKv = env.KV; env = { ...env, KV: dbKv(env), __RAW_KV: rawKv }; }
    const url = new URL(req.url);
    const p = url.pathname;

    const clipFile = p.match(/^\/clip\/([A-Za-z0-9]+)$/);
    if (clipFile) {
      const rec = await getJson(env, 'clip:' + clipFile[1]);
      if (!rec) return new Response('not found', { status: 404 });
      const blob = await env.KV.get('clipb:' + clipFile[1], { type: 'arrayBuffer' });
      if (!blob) return new Response('not found', { status: 404 });
      return new Response(blob, {
        headers: {
          'content-type': rec.mime || 'video/webm',
          'content-length': String(blob.byteLength || rec.size || 0),
          'cache-control': 'public, max-age=604800, immutable',
          'accept-ranges': 'none'
        }
      });
    }

    /* who supported this host the most — read from the host's own board, never by walking every user */
    if (p === '/api/top' && req.method === 'GET') {
      const hostId = clean(url.searchParams.get('host'), 24) || null;
      let board = hostId ? ((await getJson(env, 'hb:' + hostId)) || null) : null;
      if (hostId && !board) {
        /* first read after this feature shipped: build the board once from the ledgers, then keep it current */
        board = {};
        const users = await allUsers(env);
        for (const u of users) {
          if (u.id === hostId) continue;
          const h = (await getJson(env, 'gh:' + u.id)) || [];
          let c = 0, g = 0, t = 0;
          for (const x of h) {
            if (x.hostId !== hostId) continue;
            c += x.coins || 0; g += 1;
            if ((x.at || 0) > t) t = x.at || 0;
          }
          if (c > 0) board[u.id] = { c, g, t };
        }
        try { await putJson(env, 'hb:' + hostId, board); } catch {}
      }
      const ids = Object.keys(board || {});
      const rows = [];
      for (const id of ids.slice(0, 200)) {
        const u = await getJson(env, 'u:' + id);
        const e = board[id];
        if (u && e && e.c > 0) rows.push({ id, name: u.name, coins: e.c, gifts: e.g, last: e.t });
      }
      rows.sort((a, b) => b.coins - a.coins || b.last - a.last);
      return j({ host: hostId, rows: rows.slice(0, 50), total: rows.reduce((a, r) => a + r.coins, 0) });
    }

    if (p === '/api/gifts') { const gl = await giftsList(env); return j({ gifts: gl.map(g => ({ id: g.id, name: g.name, price: g.price, dur: g.dur, videoUrl: g.videoUrl || null, stillUrl: g.stillUrl || null })) }); }

    if (p === '/api/packages') { const stp = await getSettings(env); return j({ packages: await packagesList(env), vodafone: VODAFONE_NUMBER || null, topupPaused: !VODAFONE_NUMBER, coinEgp: stp.coinEgp, customMin: CUSTOM_MIN_COINS, customMax: CUSTOM_MAX_COINS }); }

    if (p === '/api/wallet') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const orders = (await getJson(env, 'o:' + u.id)) || [];
      return j({ coins: u.coins || 0, orders: orders.slice(-20).reverse() });
    }

    if (p === '/api/topup' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      let pkg = (await packagesList(env)).find(x => x.id === b.packageId);
      if (b.customCoins !== undefined && b.customCoins !== null) {
        const n = Math.floor(Number(b.customCoins));
        if (!Number.isFinite(n) || n < CUSTOM_MIN_COINS || n > CUSTOM_MAX_COINS) return j({ error: 'bad_amount', min: CUSTOM_MIN_COINS, max: CUSTOM_MAX_COINS }, 400);
        const stc = await getSettings(env);
        pkg = { id: 'custom', coins: n, egp: Math.round(n * stc.coinEgp), custom: true };
      }
      if (!pkg) return j({ error: 'unknown_package' }, 400);
      const sender = String(b.sender || '').trim().slice(0, 20);
      if (sender.length < 6) return j({ error: 'sender_required' }, 400);
      const orders = (await getJson(env, 'o:' + u.id)) || [];
      const shot = typeof b.shot === 'string' && b.shot.startsWith('data:image/') && b.shot.length < 1200000 ? b.shot : null;
      const order = { id: uid(8), userId: u.id, userName: u.name, packageId: pkg.id, coins: pkg.coins, egp: pkg.egp, sender, shot, status: 'pending', at: Date.now() };
      orders.push(order);
      await putJson(env, 'o:' + u.id, orders.slice(-40));
      const all = (await getJson(env, 'orders')) || [];
      all.push(order.id);
      await putJson(env, 'orders', all.slice(-500));
      return j({ ok: true, order });
    }


    /* the box used to pay out more than it cost, which minted coins out of nothing */
    if (p === '/api/luckybox' && req.method === 'POST') {
      return j({ error: 'box_off' }, 410);
    }

    if (p === '/api/missions') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (b.watchSeconds) { await bumpDaily(env, u.id, { watch: Math.min(60, Math.max(0, Math.floor(b.watchSeconds))) }); }
      }
      const d = await getDaily(env, u.id);
      const prog = missionProgress(d);
      return j({ missions: MISSIONS.map(m => ({ ...m, progress: prog[m.id], done: prog[m.id] >= m.target, claimed: !!(d.claimed || {})[m.id] })), coins: u.coins || 0 });
    }

    if (p === '/api/missions/claim' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const m = MISSIONS.find(x => x.id === b.id);
      if (!m) return j({ error: 'unknown' }, 400);
      const d = await getDaily(env, u.id);
      const prog = missionProgress(d);
      if (prog[m.id] < m.target) return j({ error: 'not_done' }, 409);
      d.claimed = d.claimed || {};
      if (d.claimed[m.id]) return j({ error: 'already_claimed' }, 409);
      d.claimed[m.id] = true;
      await saveDaily(env, u.id, d);
      /* missions give experience, never coins: coins only ever come from a paid top-up */
      if (m.xp) await addXp(env, u.id, m.xp);
      return j({ ok: true, reward: 0, xp: m.xp || 0, coins: u.coins || 0 });
    }

    /* clips are video files: nothing of the sort is stored on our side for now */
    if (p === '/api/clips' && req.method === 'POST') {
      return j({ error: 'clips_off' }, 410);
    }
    if (p === '/api/clips-off-unused' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const st = await getSettings(env);
      const maxMb = Math.max(1, Number(st.clipMaxMb) || 20);
      const maxBytes = maxMb * 1024 * 1024;
      const dailyLimit = Math.max(1, Number(st.clipDailyLimit) || 1000);
      const day = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
      const used = (await getJson(env, 'clipcount:' + day)) || 0;
      if (used >= dailyLimit) return j({ error: 'clip_daily_limit', limit: dailyLimit, resetAt: day }, 429);
      const mime = (req.headers.get('content-type') || '').split(';')[0].trim();
      if (!/^video\//.test(mime)) return j({ error: 'bad_type' }, 415);
      const buf = await req.arrayBuffer();
      if (!buf || !buf.byteLength) return j({ error: 'empty' }, 400);
      if (buf.byteLength > maxBytes) return j({ error: 'clip_too_large', maxMb, sizeMb: Math.round(buf.byteLength / 1048576) }, 413);
      const title = clean(url.searchParams.get('title'), 60) || 'كليب';
      const roomId = clean(url.searchParams.get('roomId'), 12);
      const room = roomId ? await getJson(env, 'r:' + roomId) : null;
      const id = uid(8);
      await env.KV.put('clipb:' + id, buf, { metadata: { mime } });
      const rec = { id, title, userId: u.id, userName: u.name, roomId: roomId || null, roomTitle: room ? room.title : null, mime, size: buf.byteLength, at: Date.now(), views: 0 };
      await putJson(env, 'clip:' + id, rec);
      const list = (await getJson(env, 'clips')) || [];
      list.unshift(id);
      await putJson(env, 'clips', list.slice(0, 2000));
      await putJson(env, 'clipcount:' + day, used + 1, 172800);
      await addXp(env, u.id, 3);
      return j({ ok: true, clip: rec, usedToday: used + 1, dailyLimit });
    }

    const clipOne = p.match(/^\/api\/clips\/([A-Za-z0-9]+)$/);
    if (clipOne) {
      const rec = await getJson(env, 'clip:' + clipOne[1]);
      if (!rec) return j({ error: 'not_found' }, 404);
      if (req.method === 'DELETE') {
        const u = await currentUser(env, req);
        if (!u) return j({ error: 'unauthorized' }, 401);
        if (u.id !== rec.userId && u.role !== 'admin') return j({ error: 'forbidden' }, 403);
        await env.KV.delete('clipb:' + rec.id);
        await env.KV.delete('clip:' + rec.id);
        const list = (await getJson(env, 'clips')) || [];
        await putJson(env, 'clips', list.filter(x => x !== rec.id));
        return j({ ok: true });
      }
      return j({ clip: rec });
    }

    if (p === '/api/clips') {
      const list = (await getJson(env, 'clips')) || [];
      const out = [];
      for (const id of list.slice(0, 40)) {
        const c = await getJson(env, 'clip:' + id);
        if (c) out.push(c);
      }
      return j({ clips: out });
    }

    if (p === '/api/prefs' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      u.prefs = { ...(u.prefs || {}) };
      if (typeof b.notif === 'boolean') u.prefs.notif = b.notif;
      await putJson(env, 'u:' + u.id, u);
      return j({ ok: true, prefs: u.prefs });
    }

    if (p === '/api/referral' && req.method === 'GET') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const st = await getSettings(env);
      if (!u.ref) {
        u.ref = 'AH' + u.id.slice(0, 4).toUpperCase();
        await putJson(env, 'u:' + u.id, u);
        await putJson(env, 'ref:' + u.ref, u.id);
      }
      const invited = (await getJson(env, 'refinv:' + u.id)) || [];
      return j({ code: u.ref, reward: Number(st.referralReward) || 50, invited: invited.length, redeemed: u.refRedeemed || null });
    }

    if (p === '/api/referral/redeem' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (u.refRedeemed) return j({ error: 'already_redeemed' }, 409);
      const b = await req.json().catch(() => ({}));
      const code = String(b.code || '').trim().toUpperCase().slice(0, 12);
      if (!code) return j({ error: 'bad_code' }, 400);
      if (u.ref && code === u.ref) return j({ error: 'own_code' }, 400);
      const ownerId = await getJson(env, 'ref:' + code);
      if (!ownerId) return j({ error: 'bad_code' }, 404);
      const owner = await getJson(env, 'u:' + ownerId);
      if (!owner) return j({ error: 'bad_code' }, 404);
      /* invitations are tracked for the inviter's record, but they pay no coins */
      const reward = 0;
      u.refRedeemed = { code, at: Date.now(), ownerId };
      await putJson(env, 'u:' + u.id, u);
      const inv = (await getJson(env, 'refinv:' + owner.id)) || [];
      inv.push({ userId: u.id, name: u.name, at: Date.now(), reward: 0 });
      await putJson(env, 'refinv:' + owner.id, inv.slice(-500));
      await audit(env, u.name, 'referral_redeem', owner.name, { code, reward: 0 });
      return j({ ok: true, coins: u.coins, reward: 0, inviter: owner.name });
    }

    if (p === '/api/tournament' && req.method === 'GET') {
      const st = await getSettings(env);
      const week = weekWindow();
      const prizes = Array.isArray(st.tournamentPrizes) ? st.tournamentPrizes.map(() => 0) : [0, 0, 0];
      const standings = async w => {
        const entries = (await getJson(env, 'tourn:' + w.key)) || [];
        const rows = [];
        for (const e of entries) {
          const led = (await getJson(env, 'led:' + e.hostId)) || [];
          const coins = led.reduce((a, x) => a + ((x.at >= w.start && x.at < w.end && ['gift', 'superchat', 'entry'].includes(x.kind)) ? (x.coins || 0) : 0), 0);
          rows.push({ hostId: e.hostId, name: e.name, roomId: e.roomId, coins });
        }
        rows.sort((a, b) => b.coins - a.coins);
        return rows;
      };

      // settle last week's tournament (idempotent, runs once)
      const prev = weekWindow(Date.now() - 7 * 24 * 3600 * 1000);
      let prevSettled = await getJson(env, 'tournsettled:' + prev.key);
      if (!prevSettled) {
        const prevRows = await standings(prev);
        const winners = [];
        for (let i = 0; i < Math.min(3, prevRows.length); i++) {
          /* the weekly leaderboard is a ranking now: no coins are minted for prizes */
          const prize = 0;
          winners.push({ name: prevRows[i].name, coins: prevRows[i].coins, prize, rank: i + 1 });
        }
        prevSettled = { at: Date.now(), week: prev.key, winners };
        await putJson(env, 'tournsettled:' + prev.key, prevSettled);
      }

      const rows = await standings(week);
      return j({
        week: week.key, start: week.start, end: week.end, on: !!st.tournamentOn,
        prizes, rows: rows.slice(0, 20),
        lastWeek: { week: prevSettled.week, winners: prevSettled.winners || [] }
      });
    }

    if (p === '/api/tournament/enter' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const st = await getSettings(env);
      if (!st.tournamentOn) return j({ error: 'tournament_off' }, 423);
      const b = await req.json().catch(() => ({}));
      const room = await getJson(env, 'r:' + String(b.roomId || ''));
      if (!room || room.ended) return j({ error: 'not_found' }, 404);
      if (room.hostId !== u.id) return j({ error: 'not_your_stream' }, 403);
      const week = weekWindow();
      const entries = (await getJson(env, 'tourn:' + week.key)) || [];
      if (entries.some(e => e.hostId === u.id)) return j({ ok: true, already: true });
      entries.push({ hostId: u.id, name: u.name, roomId: room.id, at: Date.now() });
      await putJson(env, 'tourn:' + week.key, entries);
      return j({ ok: true, week: week.key, entries: entries.length });
    }

    if (p === '/api/teams/mine') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (!u.teamId) return j({ team: null });
      const t = await getJson(env, 'tm:' + u.teamId);
      if (!t) return j({ team: null });
      const users = await allUsers(env);
      const members = users.filter(x => x.teamId === t.id).map(x => ({ id: x.id, name: x.name, xp: x.xp || 0 }));
      const all = (await getJson(env, 'teams')) || [];
      const board = [];
      for (const id of all) { const tt = await getJson(env, 'tm:' + id); if (tt) board.push(tt); }
      board.sort((a, b) => (b.coins || 0) - (a.coins || 0));
      const rank = board.findIndex(x => x.id === t.id) + 1;
      return j({ team: { ...t, members }, rank, count: board.length });
    }

    if (p === '/api/teams/leaderboard') {
      const all = (await getJson(env, 'teams')) || [];
      const board = [];
      for (const id of all) { const tt = await getJson(env, 'tm:' + id); if (tt) board.push({ id: tt.id, name: tt.name, coins: tt.coins || 0, owner: tt.ownerName }); }
      board.sort((a, b) => b.coins - a.coins);
      return j({ teams: board.slice(0, 10) });
    }

    if (p === '/api/teams' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (u.teamId) return j({ error: 'already_in_team' }, 409);
      const b = await req.json().catch(() => ({}));
      const name = clean(b.name, 24);
      if (!name || name.length < 2) return j({ error: 'bad_name' }, 400);
      if (!(await rateLimit(env, 'team:' + u.id, 5, 600))) return j({ error: 'slow_down' }, 429);
      const code = uid(6).toUpperCase().slice(0, 6);
      const t = { id: uid(6), name, code, ownerId: u.id, ownerName: u.name, coins: 0, createdAt: Date.now() };
      await putJson(env, 'tm:' + t.id, t);
      const all = (await getJson(env, 'teams')) || [];
      all.push(t.id);
      await putJson(env, 'teams', all.slice(-500));
      await putJson(env, 'tcode:' + code, t.id);
      u.teamId = t.id;
      await putJson(env, 'u:' + u.id, u);
      return j({ team: { ...t, members: [{ id: u.id, name: u.name, xp: u.xp || 0 }] } });
    }

    if (p === '/api/teams/join' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (u.teamId) return j({ error: 'already_in_team' }, 409);
      const b = await req.json().catch(() => ({}));
      const code = String(b.code || '').trim().toUpperCase().slice(0, 6);
      const tid = await getJson(env, 'tcode:' + code);
      if (!tid) return j({ error: 'bad_code' }, 404);
      const t = await getJson(env, 'tm:' + tid);
      if (!t) return j({ error: 'bad_code' }, 404);
      u.teamId = t.id;
      await putJson(env, 'u:' + u.id, u);
      return j({ ok: true, team: t });
    }

    if (p === '/api/teams/leave' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      u.teamId = null;
      await putJson(env, 'u:' + u.id, u);
      return j({ ok: true });
    }

    if (p === '/api/levels') {
      const users = await allUsers(env);
      const rows = users.map(u => { const l = levelFor(u.xp || 0); return { name: u.name, level: l.level, xp: l.xp }; })
        .sort((a, b) => b.xp - a.xp).slice(0, 10);
      return j({ levels: rows, steps: XP_STEPS });
    }

    if (p === '/api/leaderboard/monthly') {
      const b = await monthlyBoard(env);
      return j({ month: b.month, top: b.rows.slice(0, 10) });
    }

    if (p === '/api/leaderboard') {
      const ids = (await getJson(env, 'rooms')) || [];
      const range = url.searchParams.get('range') || 'day';
      const span = range === 'month' ? 30 * 24 * 3600 * 1000 : (range === 'week' ? 7 * 24 * 3600 * 1000 : 24 * 3600 * 1000);
      const since = Date.now() - span;
      const givers = {}, hosts = {};
      for (const rid of ids) {
        const evs = (await getJson(env, 'g:' + rid)) || [];
        for (const e of evs) {
          if (!e.at || e.at < since) continue;
          if (!e.price) continue;
          const amt = (e.price || 0) * (e.double ? 2 : 1);
          if (e.from) givers[e.from] = (givers[e.from] || 0) + amt;
          if (e.hostName) hosts[e.hostName] = (hosts[e.hostName] || 0) + amt;
        }
      }
      const top = obj => Object.entries(obj).map(([name, coins]) => ({ name, coins })).sort((a, b) => b.coins - a.coins).slice(0, 10);
      return j({ range, since, givers: top(givers), hosts: top(hosts) });
    }


    const roundM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/round$/);
    if (roundM) {
      const room = await getJson(env, 'r:' + roundM[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      const live = room.round && room.round.endsAt > Date.now();
      if (req.method === 'GET') {
        const scores = live ? Object.entries(room.round.scores || {}).map(([name, coins]) => ({ name, coins })).sort((a, b) => b.coins - a.coins) : [];
        return j({ active: !!live, endsAt: live ? room.round.endsAt : null, scores, winner: room.round && room.round.winner ? room.round.winner : null });
      }
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      if (room.hostId !== u.id) return j({ error: 'not_host' }, 403);
      const b = await req.json().catch(() => ({}));
      if (b.action === 'start') {
        room.round = { startedAt: Date.now(), endsAt: Date.now() + 180000, scores: {} };
      } else if (b.action === 'stop') {
        const top = Object.entries((room.round && room.round.scores) || {}).map(([name, coins]) => ({ name, coins })).sort((a, b) => b.coins - a.coins)[0] || null;
        room.round = { startedAt: 0, endsAt: 0, scores: {}, winner: top };
      }
      await putJson(env, 'r:' + room.id, room);
      return j({ ok: true, round: room.round });
    }


    const modM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/moderate$/);
    if (modM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + modM[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      const allowed = room.hostId === u.id || u.role === 'moderator' || u.role === 'admin';
      if (!allowed) return j({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({}));
      if (b.action === 'deleteMsg') {
        const msgs = (await getJson(env, 'm:' + room.id)) || [];
        const m = msgs.find(x => x.id === b.msgId);
        if (m) { m.deleted = true; await putJson(env, 'm:' + room.id, msgs, 86400); }
        await audit(env, u.name, 'delete_message', m ? m.name : b.msgId, { roomId: room.id });
        return j({ ok: true });
      }
      if (b.action === 'mute' || b.action === 'unmute') {
        room.muted = room.muted || {};
        if (b.action === 'mute') room.muted[b.userId] = Date.now() + Math.max(1, Math.min(1440, Number(b.minutes) || 10)) * 60000;
        else delete room.muted[b.userId];
        await putJson(env, 'r:' + room.id, room);
        await audit(env, u.name, b.action === 'mute' ? 'mute' : 'unmute', b.userId, { roomId: room.id, minutes: b.minutes || null });
        return j({ ok: true });
      }
      if (b.action === 'kick') {
        room.kicked = room.kicked || {};
        room.kicked[b.userId] = Date.now() + 30 * 60000;
        await putJson(env, 'r:' + room.id, room);
        await audit(env, u.name, 'kick', b.userId, { roomId: room.id });
        return j({ ok: true });
      }
      if (b.action === 'block' || b.action === 'unblock') {
        room.blocked = room.blocked || {};
        if (b.action === 'block') room.blocked[b.userId] = Date.now();
        else delete room.blocked[b.userId];
        await putJson(env, 'r:' + room.id, room);
        await audit(env, u.name, b.action === 'block' ? 'room_block' : 'room_unblock', b.userId, { roomId: room.id });
        return j({ ok: true, blocked: Object.keys(room.blocked) });
      }
      if (b.action === 'pin' || b.action === 'unpin') {
        if (b.action === 'unpin') room.pinned = null;
        else {
          const msgs = (await getJson(env, 'm:' + room.id)) || [];
          const m = msgs.find(x => x.id === b.msgId);
          if (!m) return j({ error: 'not_found' }, 404);
          room.pinned = { id: m.id, name: m.name, text: m.text, at: Date.now() };
        }
        await putJson(env, 'r:' + room.id, room);
        await audit(env, u.name, b.action === 'pin' ? 'pin_message' : 'unpin_message', room.id, { roomId: room.id });
        return j({ ok: true, pinned: room.pinned || null });
      }
      if (b.action === 'lockChat') {
        room.chatLocked = !!b.value;
        await putJson(env, 'r:' + room.id, room);
        await audit(env, u.name, b.value ? 'lock_chat' : 'unlock_chat', room.id, { roomId: room.id });
        return j({ ok: true, chatLocked: room.chatLocked });
      }
      if (b.action === 'banword') {
        const word = clean(b.word, 24).trim();
        const list = Array.isArray(room.bannedWords) ? room.bannedWords : [];
        if (!word) return j({ error: 'empty' }, 400);
        room.bannedWords = b.remove ? list.filter(w => w !== word) : Array.from(new Set(list.concat([word]))).slice(-50);
        await putJson(env, 'r:' + room.id, room);
        return j({ ok: true, bannedWords: room.bannedWords });
      }
      return j({ error: 'bad_action' }, 400);
    }

    if (p === '/api/health') {
      const t0 = Date.now();
      let db = false;
      try { await env.KV.get('rooms'); db = true; } catch {}
      return j({ ok: db, db, ms: Date.now() - t0, at: Date.now() });
    }
    if (p === '/api/client-error' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const ip = req.headers.get('cf-connecting-ip') || 'x';
      if (await rateLimit(env, 'ce:' + ip, 8, 300)) await logError(env, 'client', clean(b.msg, 200) || 'unknown', { where: clean(b.where, 120) });
      return j({ ok: true });
    }
    if (p === '/api/report' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const reports = (await getJson(env, 'reports')) || [];
      reports.push({ id: uid(6), at: Date.now(), byId: u.id, by: u.name, targetId: clean(b.targetId, 24), target: clean(b.target, 40), roomId: clean(b.roomId, 24), reason: clean(b.reason, 160), status: 'open' });
      await putJson(env, 'reports', reports.slice(-300));
      return j({ ok: true });
    }

    if (p === '/api/block' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const list = (await getJson(env, 'blk:' + u.id)) || [];
      const target = clean(b.userId, 24);
      const next = b.block === false ? list.filter(x => x !== target) : Array.from(new Set(list.concat([target])));
      await putJson(env, 'blk:' + u.id, next);
      return j({ ok: true, blocked: next });
    }


    if (p === '/api/earnings') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      return j(await earningsFor(env, u.id));
    }

    if (p === '/api/withdraw' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const st = await getSettings(env);
      const b = await req.json().catch(() => ({}));
      const amount = Math.round(Number(b.amount) * 100) / 100;
      const vf = clean(b.vodafone, 20).replace(/\D/g, '');
      if (!vf || vf.length < 10) return j({ error: 'bad_number' }, 400);
      if (!(amount > 0)) return j({ error: 'bad_amount' }, 400);
      if (amount < (st.minWithdraw || 100)) return j({ error: 'below_min', min: st.minWithdraw }, 400);
      const e = await earningsFor(env, u.id);
      if (amount > e.balance) return j({ error: 'insufficient', balance: e.balance }, 400);
      const reqList = (await getJson(env, 'wd:' + u.id)) || [];
      const w = { id: uid(8), at: Date.now(), amount, vodafone: vf, status: 'pending', userId: u.id, userName: u.name };
      reqList.push(w);
      await putJson(env, 'wd:' + u.id, reqList.slice(-100));
      const all = (await getJson(env, 'withdrawals')) || [];
      all.push({ id: w.id, userId: u.id, userName: u.name, amount, vodafone: vf, status: 'pending', at: w.at });
      await putJson(env, 'withdrawals', all.slice(-500));
      return j({ ok: true, request: w });
    }


    if (p === '/api/title' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const bd = await userBadge(env, u.id);
      if (!bd.badge) return j({ error: 'supporters_only' }, 403);
      const title = String(b.title == null ? '' : b.title).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 20);
      u.title = title;
      await env.KV.put('u:' + u.id, JSON.stringify(u));
      return j({ title });
    }

    if (p === '/api/push/key') {
      const k = await vapidKeys(env);
      return j({ key: k.pub });
    }
    if (p === '/api/push/subscribe' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const sub = b.subscription || {};
      if (!sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return j({ error: 'bad_subscription' }, 400);
      if (String(sub.endpoint).length > 800) return j({ error: 'bad_subscription' }, 400);
      await putJson(env, 'ps:' + u.id, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, at: Date.now() });
      return j({ ok: true });
    }
    if (p === '/api/push/unsubscribe' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      try { await env.KV.delete('ps:' + u.id); } catch {}
      return j({ ok: true });
    }

    if (p === '/api/follow' && req.method === 'GET') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const target = clean(url.searchParams.get('userId'), 24);
      const list = (await getJson(env, 'fol:' + target)) || [];
      return j({ following: list.includes(u.id), followers: list.length });
    }

    if (p === '/api/following' && req.method === 'GET') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const ids = (await getJson(env, 'foi:' + u.id)) || [];
      return j({ ids: Array.isArray(ids) ? ids : [] });
    }

    if (p === '/api/follow' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const target = clean(b.userId, 24);
      if (!target || target === u.id) return j({ error: 'bad_target' }, 400);
      try {
        const raw = await getJson(env, 'fol:' + target);
        const list = Array.isArray(raw) ? raw : [];
        const next = b.follow === false ? list.filter(x => x !== u.id) : Array.from(new Set(list.concat([u.id])));
        await putJson(env, 'fol:' + target, next.slice(-500));
        /* the same relation, written from my side, so "متابَعين" is one read */
        try {
          const mineRaw = await getJson(env, 'foi:' + u.id);
          const mine = Array.isArray(mineRaw) ? mineRaw : [];
          const mineNext = b.follow === false ? mine.filter(x => x !== target) : Array.from(new Set(mine.concat([target])));
          await putJson(env, 'foi:' + u.id, mineNext.slice(-500));
        } catch {}
        return j({ ok: true, following: next.includes(u.id), followers: next.length });
      } catch (e) {
        const msg = String((e && e.message) || e);
        if (/limit exceeded/i.test(msg)) return j({ error: 'storage_busy' }, 503);
        return j({ error: 'server_error' }, 500);
      }
    }

    if (p === '/api/notifications') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const list = (await getJson(env, 'ntf:' + u.id)) || [];
      if (req.method === 'POST') {
        list.forEach(n => n.read = true);
        await putJson(env, 'ntf:' + u.id, list);
        return j({ ok: true });
      }
      return j({ notifications: list.slice(-50).reverse(), unread: list.filter(n => !n.read).length });
    }

    if (p === '/api/name' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const name = clean(b.name, 24).replace(/[<>\/]/g, '');
      if (name.length < 2) return j({ error: 'name_required' }, 400);
      if (name === u.name) return j({ ok: true, name, user: pub(u) });
      const nameKey = 'n:' + name.toLowerCase();
      const taken = (await env.KV.get(nameKey)) || (await env.KV.get('n:' + name));
      if (taken && taken !== u.id) return j({ error: 'name_taken' }, 409);
      const old = u.name;
      u.name = name;
      u.nameChangedAt = Date.now();
      await putJson(env, 'u:' + u.id, u);
      await env.KV.put(nameKey, u.id);
      if (old && old !== name) { try { await env.KV.delete('n:' + old); await env.KV.delete('n:' + old.toLowerCase()); } catch {} }
      try {
        const ids = (await getJson(env, 'rooms')) || [];
        const rs = await getJsonMany(env, ids.map(id => 'r:' + id));
        for (let i = 0; i < ids.length; i++) {
          const r = rs[i];
          if (r && r.hostId === u.id && r.hostName !== name) { r.hostName = name; await putJson(env, 'r:' + ids[i], r); }
        }
      } catch {}
      return j({ ok: true, name, user: pub(u) });
    }

    if (p === '/api/me') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await userBadge(env, u.id);
      const followers = ((await getJson(env, 'fol:' + u.id)) || []).length;
      const following = ((await getJson(env, 'fol:following:' + u.id)) || []);
      let mRank = 0;
      try { mRank = await monthlyRank(env, u.id); } catch {}
      const lv = levelFor(u.xp || 0);
      let giftsSent = 0;
      try { giftsSent = ((await getJson(env, 'gh:' + u.id)) || []).length; } catch {}
      return j({ user: { id: u.id, name: u.name, coins: u.coins || 0, role: u.role || 'viewer', title: u.title || '' }, giftsSent, prefs: u.prefs || {}, level: lv, monthlyRank: mRank, freeGift: u.freeGift || null, badge: b.badge, givenCoins: b.total, followers });
    }

    if (p === '/api/usage') return j(await usageGet(env));

    if (p === '/api/config') return j({ livekit: Boolean(env.LK_API_KEY && env.LK_API_SECRET && env.LK_URL) });

    /* ---- accounts: signup / login / migrate ---- */
    if (p === '/api/auth/signup' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const name = cleanName(b.name);
      const email = String(b.email || '').trim().toLowerCase();
      const pw = String(b.password || '');
      if (name.length < 2) return j({ error: 'name_required' }, 400);
      if (!EMAIL_RE.test(email)) return j({ error: 'email_invalid' }, 400);
      if (!pwOk(pw)) return j({ error: 'password_short' }, 400);
      if (await env.KV.get('n:' + name.toLowerCase())) return j({ error: 'name_taken' }, 409);
      if (await env.KV.get('em:' + email)) return j({ error: 'email_taken' }, 409);
      const nu = { id: uid(), name, email, pw: await hashPassword(pw), emailVerified: false, coins: 0, banned: false, createdAt: Date.now() };
      await putJson(env, 'u:' + nu.id, nu);
      await env.KV.put('n:' + name.toLowerCase(), nu.id);
      await env.KV.put('em:' + email, nu.id);
      const t = await newSession(env, nu);
      try { await addXp(env, nu.id, 1); } catch {}
      let mailed = false;
      if (mailerKind(env)) { try { mailed = (await sendCode(env, nu, 'verify')).sent; } catch {} }
      return j({ token: t, user: pub(nu), needsEmailVerify: !mailed, mailer: Boolean(mailerKind(env)) });
    }

    /* ---- email: one door, whichever provider key the deployment has ---- */
    /* the mailbox owner approves sending once; the refresh token is kept in KV, never in the page */
    if (p === '/oauth/gmail/start') {
      if (!env.GMAIL_CLIENT_ID) return j({ error: 'no_client' }, 503);
      const state = uid() + uid();
      await env.KV.put('ost:' + state, '1', { expirationTtl: 900 });
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.searchParams.set('client_id', env.GMAIL_CLIENT_ID);
      u.searchParams.set('redirect_uri', new URL(req.url).origin + '/oauth/gmail');
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'https://www.googleapis.com/auth/gmail.send');
      u.searchParams.set('access_type', 'offline');
      u.searchParams.set('prompt', 'consent');
      u.searchParams.set('state', state);
      return Response.redirect(u.toString(), 302);
    }
    if (p === '/oauth/gmail') {
      const url = new URL(req.url);
      const code = url.searchParams.get('code') || '';
      const state = url.searchParams.get('state') || '';
      const okState = state ? await env.KV.get('ost:' + state) : null;
      if (!okState) return new Response('state', { status: 400 });
      try { await env.KV.delete('ost:' + state); } catch {}
      if (!code) return new Response('no code', { status: 400 });
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, redirect_uri: new URL(req.url).origin + '/oauth/gmail', grant_type: 'authorization_code' })
      });
      const d = await r.json().catch(() => ({}));
      if (!d.refresh_token) return new Response('no refresh token: ' + JSON.stringify(d).slice(0, 200), { status: 400 });
      await env.KV.put('mail:gtoken', d.refresh_token);
      return new Response('تم — الإيميل جاهز للبعت', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    if (p === '/api/auth/verify/send' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const email = String(b.email || '').trim().toLowerCase();
      const uid2 = await env.KV.get('em:' + email);
      const u = uid2 ? await getJson(env, 'u:' + uid2) : null;
      if (!u) return j({ error: 'no_account' }, 404);
      if (u.emailVerified) return j({ ok: true, already: true });
      const r = await sendCode(env, u, 'verify');
      if (!r.sent) return j({ error: 'mail_unavailable' }, 503);
      return j({ ok: true, sent: true });
    }
    if (p === '/api/auth/verify' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const email = String(b.email || '').trim().toLowerCase();
      const code = String(b.code || '').replace(/\D/g, '');
      const uid2 = await env.KV.get('em:' + email);
      const u = uid2 ? await getJson(env, 'u:' + uid2) : null;
      if (!u) return j({ error: 'no_account' }, 404);
      const bad = await checkCode(env, u.id, 'verify', code);
      if (bad) return j({ error: bad }, 400);
      u.emailVerified = true;
      await putJson(env, 'u:' + u.id, u);
      return j({ ok: true, user: pub(u) });
    }
    if (p === '/api/auth/forgot' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const email = String(b.email || '').trim().toLowerCase();
      const uid2 = await env.KV.get('em:' + email);
      const u = uid2 ? await getJson(env, 'u:' + uid2) : null;
      /* the answer is the same whether or not the address is known: no account discovery from here */
      if (!u) return j({ ok: true });
      const r = await sendCode(env, u, 'reset');
      if (!r.sent) return j({ error: 'mail_unavailable' }, 503);
      return j({ ok: true });
    }
    if (p === '/api/auth/reset' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const email = String(b.email || '').trim().toLowerCase();
      const code = String(b.code || '').replace(/\D/g, '');
      const pw = String(b.password || '');
      if (!pwOk(pw)) return j({ error: 'password_short' }, 400);
      const uid2 = await env.KV.get('em:' + email);
      const u = uid2 ? await getJson(env, 'u:' + uid2) : null;
      if (!u) return j({ error: 'no_account' }, 404);
      const bad = await checkCode(env, u.id, 'reset', code);
      if (bad) return j({ error: bad }, 400);
      u.pw = await hashPassword(pw);
      u.emailVerified = true;
      await putJson(env, 'u:' + u.id, u);
      return j({ ok: true });
    }

    if (p === '/api/auth/login' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const who = String(b.login || '').trim();
      const pw = String(b.password || '');
      let userId = null;
      if (who.indexOf('@') > -1) userId = await env.KV.get('em:' + who.toLowerCase());
      if (!userId) userId = await env.KV.get('n:' + who.toLowerCase());
      if (!userId) userId = await env.KV.get('n:' + who);
      const u = userId ? await getJson(env, 'u:' + userId) : null;
      if (!u) return j({ error: 'no_account' }, 401);
      if (u.banned) return j({ error: 'banned' }, 403);
      if (!u.pw) return j({ error: 'legacy_account', name: u.name }, 409);
      if (!(await checkPassword(pw, u.pw))) return j({ error: 'bad_password' }, 401);
      const t = await newSession(env, u);
      return j({ token: t, user: pub(u) });
    }

    /* an account made before passwords: prove the old PIN once, then attach email + password and keep everything */
    if (p === '/api/auth/migrate' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const name = cleanName(b.name);
      const pin = String(b.pin == null ? '' : b.pin).replace(/\D/g, '');
      const email = String(b.email || '').trim().toLowerCase();
      const pw = String(b.password || '');
      let userId = await env.KV.get('n:' + name.toLowerCase());
      if (!userId) userId = await env.KV.get('n:' + name);
      const u = userId ? await getJson(env, 'u:' + userId) : null;
      if (!u) return j({ error: 'no_account' }, 401);
      if (u.pw) return j({ error: 'already_migrated' }, 409);
      if (pin.length !== 4) return j({ error: 'pin_required' }, 401);
      if (u.pin && (await sha256hex(pin + ':' + u.id)) !== u.pin) return j({ error: 'bad_pin' }, 401);
      if (!EMAIL_RE.test(email)) return j({ error: 'email_invalid' }, 400);
      if (!pwOk(pw)) return j({ error: 'password_short' }, 400);
      const other = await env.KV.get('em:' + email);
      if (other && other !== u.id) return j({ error: 'email_taken' }, 409);
      u.email = email;
      u.pw = await hashPassword(pw);
      u.emailVerified = false;
      delete u.pin;
      await putJson(env, 'u:' + u.id, u);
      await env.KV.put('em:' + email, u.id);
      const t = await newSession(env, u);
      return j({ token: t, user: pub(u), migrated: true });
    }

    if (p === '/api/login' && req.method === 'POST') {
      const b = await req.json().catch(()=>({}));
      const name = clean(b.name, 24).replace(/[<>\/]/g, '').trim();
      if (name.length < 2) return j({ error:'name_required' }, 400);
      const pin = String(b.pin == null ? '' : b.pin).replace(/\D/g, '');
      const nameKey = 'n:' + name.toLowerCase();
      let userId = await env.KV.get(nameKey);
      if (!userId) userId = await env.KV.get('n:' + name);
      let u = userId ? await getJson(env, 'u:' + userId) : null;
      if (u && u.banned) return j({ error:'banned' }, 403);
      /* an account with a password signs in with the password only: a PIN must never open it again */
      if (u && u.pw) return j({ error: 'use_password' }, 409);
      if (!u) {
        if (pin.length !== 4) return j({ error:'pin_required', isNew:true }, 400);
        const nu = { id: uid(), name, coins: 0, banned: false };
        nu.pin = await sha256hex(pin + ':' + nu.id);
        await putJson(env, 'u:' + nu.id, nu);
        await env.KV.put(nameKey, nu.id);
        u = nu;
      } else if (!u.pin) {
        /* accounts made before the PIN existed: the first login sets it */
        if (pin.length !== 4) return j({ error:'pin_required', isNew:false }, 400);
        u.pin = await sha256hex(pin + ':' + u.id);
        await putJson(env, 'u:' + u.id, u);
        await env.KV.put(nameKey, u.id);
      } else {
        if (pin.length !== 4) return j({ error:'pin_required' }, 401);
        if ((await sha256hex(pin + ':' + u.id)) !== u.pin) return j({ error:'bad_pin' }, 401);
      }
      const t = uid(20);
      await env.KV.put('t:' + t, u.id, { expirationTtl: 15552000 });
      return j({ token: t, user: pub(u) });
    }

    if (p === '/api/rooms' && req.method === 'GET') {
      const q = clean(url.searchParams.get('q'), 40);
      const cat = clean(url.searchParams.get('category'), 20);
      if (q || (cat && cat !== 'الكل')) {
        const res = await searchAll(env, q, cat);
        return j({ rooms: res.rooms, hosts: res.hosts, categories: CAT_LIST });
      }
      // edge cache: the home list changes slowly, and a warm edge copy makes the first paint instant on weak networks
      if (url.searchParams.has('nc')) {
        const fresh = await roomList(env);
        return j({ rooms: fresh.live, recent: fresh.recent, categories: CAT_LIST });
      }
      const cache = caches.default;
      const ckey = new Request(new URL('/api/rooms', url.origin).toString(), { method: 'GET' });
      const hit = await cache.match(ckey);
      if (hit) return hit;
      const list = await roomList(env);
      const body = j({ rooms: list.live, recent: list.recent, categories: CAT_LIST });
      const out = new Response(body.body, body);
      out.headers.set('Cache-Control', 'public, max-age=20, stale-while-revalidate=120');
      try { await cache.put(ckey, out.clone()); } catch {}
      return out;
    }

    const hbm = p.match(/^\/api\/rooms\/([a-z0-9]+)\/heartbeat$/);
    if (hbm && req.method === 'POST') {
      const r = await getJson(env, 'r:' + hbm[1]);
      if (!r || r.ended) return j({ error: 'ended' }, 404);
      const b = await req.json().catch(() => ({}));
      r.lastSeen = Date.now();
      let changed = false;
      if (typeof b.viewers === 'number') {
        const v = Math.max(0, Math.min(999999, b.viewers));
        if (v !== r.viewers) { r.viewers = v; changed = true; }
        r.peakViewers = Math.max(r.peakViewers || 1, r.viewers);
      }
      /* KV has a small daily write quota, so only persist when something moved or every ~2 minutes */
      const nowMs = Date.now();
      const stale = nowMs - (r.savedAt || 0) > 120000;
      if (changed || stale) {
        const accFrom = r.accAt || r.createdAt || nowMs;
        const dtSec = Math.min(180, Math.max(0, (nowMs - accFrom) / 1000));
        const addMin = (dtSec * (r.viewers || 0)) / 60;
        r.accAt = nowMs;
        r.savedAt = nowMs;
        try { await putJson(env, 'r:' + r.id, r); } catch { /* keep the stream alive even when storage is full */ }
        if (addMin > 0.01) {
          try {
            const uk = 'use:' + monthKey();
            const cur = Number(await env.KV.get(uk)) || 0;
            await env.KV.put(uk, String(Math.round((cur + addMin) * 100) / 100));
          } catch {}
        }
      }
      return j({ ok: true, viewers: r.viewers, usage: await usageGet(env) });
    }

    /* the host sends a still from its own camera every few seconds: the home page shows the real stream, not a coloured block */
    const thm = p.match(/^\/api\/rooms\/([a-z0-9]+)\/thumb$/);
    if (thm) {
      const room = await getJson(env, 'r:' + thm[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      if (req.method === 'GET') {
        const raw = await env.KV.get('th:' + thm[1]);
        if (!raw) return new Response('', { status: 404 });
        const bin = Uint8Array.from(atob(raw), c => c.charCodeAt(0));
        return new Response(bin, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=20' } });
      }
      const u = await currentUser(env, req);
      if (!u || u.id !== room.hostId) return j({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({}));
      const data = String(b.data || '');
      if (!data.startsWith('data:image/jpeg;base64,') || data.length > 140000) return j({ error: 'bad_image' }, 400);
      await env.KV.put('th:' + room.id, data.slice(23));
      room.thumbAt = Date.now();
      await putJson(env, 'r:' + room.id, room);
      return j({ ok: true });
    }

    if (p === '/api/rooms' && req.method === 'POST') {
      const u = await currentUser(env, req); if (!u) return j({ error:'unauthorized' }, 401);
      const b = await req.json().catch(()=>({}));
      const id = uid(6);
      const entryPrice = Math.max(0, Math.min(1000, Math.floor(Number(b.entryPrice) || 0)));
      const room = { id, title: clean(b.title, 60) || ('بث ' + u.name), hostId: u.id, hostName: u.name, category: String(b.category||'دردشة').slice(0,12), entryPrice, tickets: {}, ended:false, viewers: 1, lastSeen: Date.now(), createdAt: Date.now() };
      try {
        /* no platform-funded gift: a rose given for free still costs the platform half its value */
        const top = await topSupporterOf(env, u.id, 30 * 24 * 3600 * 1000);
        if (top && top.user && top.user.id !== u.id) {
          const su = top.user;
          const nl = (await getJson(env, 'ntf:' + su.id)) || [];
          nl.unshift({ id: uid(6), at: Date.now(), type: 'live', hostId: u.id, hostName: u.name, roomId: id, title: u.name + ' بدأ بث دلوقتي', read: false });
          await putJson(env, 'ntf:' + su.id, nl.slice(-100));
        }
      } catch {}
      await putJson(env, 'r:' + id, room);
      try { const t = notifyFollowers(env, u, room).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(t); } catch {}
      const ids = (await getJson(env, 'rooms')) || [];
      ids.push(id);
      await putJson(env, 'rooms', ids.slice(-50));
      await bumpDaily(env, u.id, { stream: 1 });
      await addXp(env, u.id, 5);
      {
        const followers = (await getJson(env, 'fol:' + u.id)) || [];
        for (const fid of followers.slice(0, 200)) {
          const fu = await getJson(env, 'u:' + fid);
          if (fu && fu.prefs && fu.prefs.notif === false) continue;
          const list = (await getJson(env, 'ntf:' + fid)) || [];
          list.push({ id: uid(6), at: Date.now(), type: 'live', hostId: u.id, hostName: u.name, roomId: id, title: room.title, read: false });
          await putJson(env, 'ntf:' + fid, list.slice(-100));
        }
      }
      return j({ room: { id, title: room.title, hostName: room.hostName, viewers: 1, category: room.category } });
    }

    const m = p.match(/^\/api\/rooms\/([a-z0-9]+)(\/end)?$/);
    if (m) {
      const room = await getJson(env, 'r:' + m[1]);
      if (!room) return j({ error:'not_found' }, 404);
      if (m[2] && req.method === 'POST') {
        const u = await currentUser(env, req); if (!u) return j({ error:'unauthorized' }, 401);
        if (room.hostId !== u.id) return j({ error:'not_host' }, 403);
        room.ended = true; room.endedAt = Date.now(); room.lastSeen = Date.now();
        room.lastSeen = Date.now();
        await putJson(env, 'r:' + room.id, room);
        await env.KV.put('ended:' + room.id, String(Date.now()), { expirationTtl: 60 * 60 * 24 * 30 });
        const evs = (await getJson(env, 'g:' + room.id)) || [];
        const st = await getSettings(env);
        const giftCoins = evs.reduce((a, e) => a + ((Number(e && e.price) || 0) * (e && e.double ? 2 : 1) * (e && e.count ? e.count : 1)), 0);
        const split = typeof st.earningsSplit === 'number' ? st.earningsSplit : 50;
        const cegp = typeof st.coinEgp === 'number' ? st.coinEgp : 0.5;
        const summary = {
          durationSec: Math.max(0, Math.round((Date.now() - (room.createdAt || Date.now())) / 1000)),
          peakViewers: room.peakViewers || room.viewers || 1,
          likes: room.likes || 0,
          giftCount: evs.length,
          giftCoins,
          hostEgp: Math.round(giftCoins * cegp * (split / 100) * 100) / 100
        };
        return j({ ok:true, summary });
      }
      const uu = await currentUser(env, req).catch(() => null);
      const watchingAsHost = !!(uu && uu.id === room.hostId);
      if (!watchingAsHost) {
        const us = await usageGet(env);
        if (us.left <= 0) return j({ error: 'quota', usage: us }, 503);
      }
      const paid = !room.entryPrice || (uu && (uu.id === room.hostId || (room.tickets && room.tickets[uu.id])));
      return j({ room: { id: room.id, title: room.title, hostId: room.hostId, hostName: room.hostName, viewers: room.viewers || 1, ended: room.ended, category: room.category, entryPrice: room.entryPrice || 0, mode: room.mode || 'camera', likes: room.likes || 0, paid: !!paid, pinned: room.pinned || null, chatLocked: !!room.chatLocked, bannedWords: room.bannedWords || [], coins: room.coins || 0 } });
    }

    const chat = p.match(/^\/api\/rooms\/([a-z0-9]+)\/messages$/);
    if (chat) {
      const roomId = chat[1];
      const room = await getJson(env, 'r:' + roomId);
      if (!room) return j({ error: 'not_found' }, 404);
      if (req.method === 'GET') {
        const u0 = await currentUser(env, req);
        if (room.entryPrice && (!u0 || (u0.id !== room.hostId && !(room.tickets && room.tickets[u0.id])))) return j({ messages: [], entry_required: true, price: room.entryPrice }, 402);
        const msgs = (await getJson(env, 'm:' + roomId)) || [];
        const blocked = u0 ? ((await getJson(env, 'blk:' + u0.id)) || []) : [];
        return j({ messages: msgs.slice(-60).filter(m => !m.deleted && !blocked.includes(m.userId)) });
      }
      if (req.method === 'POST') {
        const u = await currentUser(env, req);
        if (!u) return j({ error: 'unauthorized' }, 401);
        const st = await getSettings(env);
        if (st.chatLocked || room.chatLocked) return j({ error: 'chat_locked' }, 423);
        if (u.banned) return j({ error: 'banned' }, 403);
        if (room.muted && room.muted[u.id] && room.muted[u.id] > Date.now()) return j({ error: 'muted', until: room.muted[u.id] }, 423);
        /* a host can keep someone out of this stream for good, not just for 30 minutes */
        if (room.blocked && room.blocked[u.id]) return j({ error: 'blocked_here' }, 403);
        if (room.entryPrice && u.id !== room.hostId && !(room.tickets && room.tickets[u.id])) return j({ error: 'entry_required', price: room.entryPrice }, 402);
        const b = await req.json().catch(() => ({}));
        const text = clean(b.text, 200);
        if (!text) return j({ error: 'empty' }, 400);
        /* the host can block words; a blocked word refuses the message instead of silently editing it */
        const words = Array.isArray(room.bannedWords) ? room.bannedWords : [];
        if (words.length && u.id !== room.hostId) {
          const nt = norm(text);
          if (words.some(w => nt.includes(norm(w)))) return j({ error: 'banned_word' }, 422);
        }
        if (!(await rateLimit(env, 'chat:' + u.id, 15, 60))) return j({ error: 'slow_down' }, 429);
        const msgs = (await getJson(env, 'm:' + roomId)) || [];
        const bdg = await userBadge(env, u.id);
        const lv = levelFor(u.xp || 0);
        const msg = { id: uid(6), userId: u.id, name: u.name, text, at: Date.now(), badge: bdg.badge ? bdg.badge.id : null, title: u.title || '', level: lv.level, verified: !!u.verified };
        msgs.push(msg);
        await putJson(env, 'm:' + roomId, msgs.slice(-60), 86400);
        await addXp(env, u.id, 1);
        return j({ message: msg });
      }
    }

    if (p === '/api/promo') {
      const stp = await getSettings(env);
      return j({ price: stp.promoPrice, minutes: stp.promoMinutes });
    }

    const promoM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/promote$/);
    if (promoM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + promoM[1]);
      if (!room || room.ended) return j({ error: 'not_found' }, 404);
      const stp = await getSettings(env);
      const price = Math.max(1, Number(stp.promoPrice) || 100);
      const minutes = Math.max(5, Number(stp.promoMinutes) || 30);
      if ((u.coins || 0) < price) return j({ error: 'not_enough_coins', need: price, coins: u.coins || 0 }, 402);
      if (room.promoUntil && room.promoUntil > Date.now()) return j({ error: 'already_promoted', until: room.promoUntil }, 409);
      u.coins = (u.coins || 0) - price;
      await putJson(env, 'u:' + u.id, u);
      room.promoUntil = Date.now() + minutes * 60000;
      room.promotedBy = u.name;
      await putJson(env, 'r:' + room.id, room);
      try {
        const stl = await getSettings(env);
        const gross = Math.round(price * stl.coinEgp * 100) / 100;
        const led = (await getJson(env, 'led:platform')) || [];
        led.push({ id: uid(6), at: Date.now(), kind: 'promo', roomId: room.id, roomTitle: room.title, fromId: u.id, from: u.name, coins: price, grossEgp: gross, hostEgp: 0, platformEgp: gross, minutes });
        await putJson(env, 'led:platform', led.slice(-2000));
        await audit(env, u.name, 'promote', room.title, { coins: price, minutes });
      } catch {}
      return j({ ok: true, coins: u.coins, promoUntil: room.promoUntil });
    }

    const scM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/superchat$/);
    if (scM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + scM[1]);
      if (!room || room.ended) return j({ error: 'not_found' }, 404);
      const st = await getSettings(env);
      if (st.chatLocked || room.chatLocked) return j({ error: 'chat_locked' }, 423);
      if (room.entryPrice && u.id !== room.hostId && !(room.tickets && room.tickets[u.id])) return j({ error: 'entry_required', price: room.entryPrice }, 402);
      const b = await req.json().catch(() => ({}));
      const coins = Math.floor(Number(b.coins) || 0);
      const min = Math.max(1, Number(st.superChatMin) || 10);
      if (!(coins >= min && coins <= 100000)) return j({ error: 'bad_amount', min }, 400);
      const text = clean(b.text, 140);
      if (!text) return j({ error: 'empty' }, 400);
      if (!(await rateLimit(env, 'gift:' + u.id, 30, 60))) return j({ error: 'slow_down' }, 429);
      if ((u.coins || 0) < coins) return j({ error: 'not_enough_coins', coins: u.coins || 0 }, 402);
      u.coins = (u.coins || 0) - coins;
      await putJson(env, 'u:' + u.id, u);
      const mins = coins >= 200 ? 10 : coins >= 100 ? 6 : coins >= 50 ? 4 : 2;
      const bdg = await userBadge(env, u.id);
      const msg = { id: uid(6), userId: u.id, name: u.name, text, at: Date.now(), badge: bdg.badge ? bdg.badge.id : null, title: u.title || '', super: true, coins, expiresAt: Date.now() + mins * 60000 };
      try { room.coins = (room.coins || 0) + coins; await putJson(env, 'r:' + room.id, room); } catch {}
      const msgs = (await getJson(env, 'm:' + room.id)) || [];
      msgs.push(msg);
      await putJson(env, 'm:' + room.id, msgs.slice(-60), 86400);
      try {
        const stl = await getSettings(env);
        const gross = Math.round(coins * stl.coinEgp * 100) / 100;
        const sharePct = Number(stl.earningsSplit) || 0;
        const hostEgp = Math.round(gross * sharePct) / 100;
        const led = (await getJson(env, 'led:' + room.hostId)) || [];
        led.push({ id: uid(6), at: Date.now(), kind: 'superchat', roomId: room.id, roomTitle: room.title, giftName: 'سوبر شات', fromId: u.id, from: u.name, coins, grossEgp: gross, sharePct, hostEgp, platformEgp: Math.round((gross - hostEgp) * 100) / 100 });
        await putJson(env, 'led:' + room.hostId, led.slice(-2000));
        try { const pl = (await getJson(env, 'led:platform')) || []; pl.push({ ...led[led.length-1], kind: led[led.length-1].kind + '_p' }); await putJson(env, 'led:platform', pl.slice(-3000)); } catch {}
        const gh = (await getJson(env, 'gh:' + u.id)) || [];
        gh.push({ at: Date.now(), coins, giftId: 'superchat', roomId: room.id, hostId: room.hostId });
        await putJson(env, 'gh:' + u.id, gh.slice(-1000));
        await bumpHostBoard(env, room.hostId, u.id, coins);
      } catch {}
      return j({ ok: true, coins: u.coins, message: msg });
    }

    const ticketM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/ticket$/);
    if (ticketM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + ticketM[1]);
      if (!room || room.ended) return j({ error: 'not_found' }, 404);
      const price = room.entryPrice || 0;
      if (!price || u.id === room.hostId) return j({ ok: true, coins: u.coins || 0, free: true });
      room.tickets = room.tickets || {};
      if (room.tickets[u.id]) return j({ ok: true, coins: u.coins || 0, already: true });
      if ((u.coins || 0) < price) return j({ error: 'not_enough_coins', need: price, coins: u.coins || 0 }, 402);
      u.coins = (u.coins || 0) - price;
      await putJson(env, 'u:' + u.id, u);
      room.tickets[u.id] = Date.now();
      await putJson(env, 'r:' + room.id, room);
      try {
        const stl = await getSettings(env);
        const gross = Math.round(price * stl.coinEgp * 100) / 100;
        const sharePct = Number(stl.earningsSplit) || 0;
        const hostEgp = Math.round(gross * sharePct) / 100;
        const led = (await getJson(env, 'led:' + room.hostId)) || [];
        led.push({ id: uid(6), at: Date.now(), kind: 'entry', roomId: room.id, roomTitle: room.title, giftName: 'دخول البث', fromId: u.id, from: u.name, coins: price, grossEgp: gross, sharePct, hostEgp, platformEgp: Math.round((gross - hostEgp) * 100) / 100 });
        await putJson(env, 'led:' + room.hostId, led.slice(-2000));
        try { const pl = (await getJson(env, 'led:platform')) || []; pl.push({ ...led[led.length-1], kind: led[led.length-1].kind + '_p' }); await putJson(env, 'led:platform', pl.slice(-3000)); } catch {}
      } catch {}
      return j({ ok: true, coins: u.coins });
    }

    // ---- multi-host battle (جولة) ----
    const bInvite = p.match(/^\/api\/rooms\/([a-z0-9]+)\/battle\/invite$/);
    if (bInvite && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + bInvite[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      const bt = room.battle || { hosts: [{ id: room.hostId, name: room.hostName }], scores: {} };
      if (!bt.hosts.some(h => h.id === u.id)) return j({ error: 'not_in_battle' }, 403);
      const b = await req.json().catch(() => ({}));
      const target = await getJson(env, 'u:' + String(b.hostId || ''));
      if (!target) return j({ error: 'no_such_host' }, 404);
      if (bt.hosts.some(h => h.id === target.id)) return j({ error: 'already_in' }, 409);
      if (bt.hosts.length >= 4) return j({ error: 'battle_full' }, 409);
      const rooms = await roomList(env);
      if (!rooms.some(r => r.hostId === target.id)) return j({ error: 'host_not_live' }, 409);
      await putJson(env, 'bi:' + target.id, { roomId: room.id, fromId: u.id, fromName: u.name, roomTitle: room.title, at: Date.now() });
      const nl = (await getJson(env, 'ntf:' + target.id)) || [];
      nl.push({ id: uid(6), at: Date.now(), type: 'battle', hostId: u.id, hostName: u.name, roomId: room.id, title: u.name + ' عزمك على جولة: ' + room.title, read: false });
      await putJson(env, 'ntf:' + target.id, nl.slice(-100));
      return j({ ok: true, invited: target.name });
    }

    if (p === '/api/battle/invites' && req.method === 'GET') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const inv = await getJson(env, 'bi:' + u.id);
      return j({ invite: inv && (Date.now() - inv.at < 15 * 60000) ? inv : null });
    }

    if (p === '/api/battle/join' && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const b = await req.json().catch(() => ({}));
      const room = await getJson(env, 'r:' + String(b.roomId || ''));
      if (!room) return j({ error: 'not_found' }, 404);
      const bt = room.battle || { hosts: [{ id: room.hostId, name: room.hostName }], scores: {} };
      if (bt.hosts.length >= 4 && !bt.hosts.some(h => h.id === u.id)) return j({ error: 'battle_full' }, 409);
      if (!bt.hosts.some(h => h.id === u.id)) bt.hosts.push({ id: u.id, name: u.name });
      bt.scores = bt.scores || {};
      room.battle = bt;
      await putJson(env, 'r:' + room.id, room);
      await env.KV.delete('bi:' + u.id);
      return j({ ok: true, battle: bt });
    }

    const bStart = p.match(/^\/api\/rooms\/([a-z0-9]+)\/battle\/start$/);
    if (bStart && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + bStart[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      const bt = room.battle;
      if (!bt || !bt.hosts.some(h => h.id === u.id)) return j({ error: 'not_in_battle' }, 403);
      bt.scores = {};
      bt.startedAt = Date.now();
      bt.endsAt = Date.now() + 4 * 60000;
      bt.winner = null;
      room.battle = bt;
      await putJson(env, 'r:' + room.id, room);
      return j({ ok: true, battle: bt });
    }

    const bGet = p.match(/^\/api\/rooms\/([a-z0-9]+)\/battle$/);
    if (bGet && req.method === 'GET') {
      const room = await getJson(env, 'r:' + bGet[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      let bt = room.battle || null;
      if (bt && bt.endsAt && !bt.winner && Date.now() > bt.endsAt) {
        const entries = Object.entries(bt.scores || {}).sort((a, b) => b[1] - a[1]);
        const winHost = entries.length ? bt.hosts.find(h => h.id === entries[0][0]) : null;
        bt.winner = winHost ? { id: winHost.id, name: winHost.name, coins: entries[0][1] } : null;
        bt.active = false;
        room.battle = bt;
        await putJson(env, 'r:' + room.id, room);
      }
      return j({ battle: bt });
    }

    const modeM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/mode$/);
    if (modeM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + modeM[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      if (room.hostId !== u.id) return j({ error: 'not_your_stream' }, 403);
      const b = await req.json().catch(() => ({}));
      const mode = b.mode === 'screen' ? 'screen' : 'camera';
      room.mode = mode;
      await putJson(env, 'r:' + room.id, room);
      return j({ ok: true, mode });
    }

    const likeM = p.match(/^\/api\/rooms\/([a-z0-9]+)\/like$/);
    if (likeM && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + likeM[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      room.likedBy = room.likedBy || [];
      const already = room.likedBy.includes(u.id);
      if (!already) { room.likedBy.push(u.id); room.likes = (room.likes || 0) + 1; await putJson(env, 'r:' + room.id, room); }
      return j({ ok: true, likes: room.likes || 0, already });
    }

    const giftSend = p.match(/^\/api\/rooms\/([a-z0-9]+)\/gift$/);
    if (giftSend && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + giftSend[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      const st2 = await getSettings(env);
      if (st2.giftsDisabled || room.giftsDisabled) return j({ error: 'gifts_disabled' }, 423);
      const b = await req.json().catch(() => ({}));
      const gift = (await giftsList(env)).find(g => g.id === b.giftId);
      if (!gift) return j({ error: 'unknown_gift' }, 400);
      if (!(await rateLimit(env, 'gift:' + u.id, 30, 60))) return j({ error: 'slow_down' }, 429);
      if (u.id === room.hostId) return j({ error: 'self_gift' }, 400);
      const wantsFree = false;
      let battleHost = null;
      if (room.battle && room.battle.endsAt && room.battle.endsAt > Date.now() && Array.isArray(room.battle.hosts)) {
        const pick = b.toHostId ? room.battle.hosts.find(h => h.id === String(b.toHostId)) : null;
        battleHost = pick || null;
      }
      const freeOk = false;
      if (!freeOk && (u.coins || 0) < gift.price) return j({ error: 'not_enough_coins', coins: u.coins || 0 }, 402);
      if (!freeOk) {
        u.coins = (u.coins || 0) - gift.price;
      } else {
        u.freeGift = { ...u.freeGift, used: true, usedAt: Date.now() };
      }
      await putJson(env, 'u:' + u.id, u);
      const events = (await getJson(env, 'g:' + room.id)) || [];
      const dbl = st2.doubleUntil && st2.doubleUntil > Date.now();
      const paidPrice = freeOk ? 0 : gift.price;
      const ev = { id: uid(6), giftId: gift.id, name: gift.name, dur: gift.dur, price: paidPrice, from: u.name, fromId: u.id, hostId: (battleHost ? battleHost.id : room.hostId), toName: (battleHost ? battleHost.name : room.hostName), hostName: room.hostName, double: !!dbl && !freeOk, free: !!freeOk, at: Date.now() };
      if (!freeOk) {
        await bumpDaily(env, u.id, { gift: gift.price });
        await addXp(env, u.id, Math.max(1, Math.floor(gift.price / 10)));
        if (u.teamId) {
          try {
            const tm = await getJson(env, 'tm:' + u.teamId);
            if (tm) { tm.coins = (tm.coins || 0) + gift.price; await putJson(env, 'tm:' + u.teamId, tm); }
          } catch {}
        }
        const mk = monthKey();
        const mCoins = (u.mStat && u.mStat.m === mk) ? (u.mStat.coins || 0) : 0;
        u.mStat = { m: mk, coins: mCoins + gift.price };
        await putJson(env, 'u:' + u.id, u);
        const gh = (await getJson(env, 'gh:' + u.id)) || [];
        gh.push({ at: Date.now(), coins: gift.price, giftId: gift.id, roomId: room.id, hostId: room.hostId });
        await putJson(env, 'gh:' + u.id, gh.slice(-1000));
        await bumpHostBoard(env, room.hostId, u.id, gift.price);
      }
      {
        const stl = await getSettings(env);
        const gross = freeOk ? 0 : Math.round(gift.price * stl.coinEgp * 100) / 100;
        const sharePct = Number(stl.earningsSplit) || 0;
        const hostEgp = Math.round(gross * sharePct) / 100;
        const led = (await getJson(env, 'led:' + room.hostId)) || [];
        led.push({ id: uid(6), at: Date.now(), kind: 'gift', roomId: room.id, roomTitle: room.title, giftId: gift.id, giftName: gift.name, fromId: u.id, from: u.name, coins: freeOk ? 0 : gift.price, free: !!freeOk, grossEgp: gross, sharePct, hostEgp, platformEgp: Math.round((gross - hostEgp) * 100) / 100 });
        await putJson(env, 'led:' + room.hostId, led.slice(-2000));
        try { const pl = (await getJson(env, 'led:platform')) || []; pl.push({ ...led[led.length-1], kind: led[led.length-1].kind + '_p' }); await putJson(env, 'led:platform', pl.slice(-3000)); } catch {}
      }
      events.push(ev);
      if (battleHost) {
        const bt = room.battle;
        bt.scores = bt.scores || {};
        bt.scores[battleHost.id] = (bt.scores[battleHost.id] || 0) + (freeOk ? 0 : gift.price * (dbl ? 2 : 1));
        room.battle = bt;
        await putJson(env, 'r:' + room.id, room);
      }
      if (room.round && room.round.endsAt > Date.now()) {
        room.round.scores = room.round.scores || {};
        room.round.scores[u.name] = (room.round.scores[u.name] || 0) + (freeOk ? 0 : gift.price * (dbl ? 2 : 1));
        await putJson(env, 'r:' + room.id, room);
      }
      await putJson(env, 'g:' + room.id, events.slice(-40), 86400);
      try { room.coins = (room.coins || 0) + paidPrice; room.lastSeen = room.lastSeen || Date.now(); await putJson(env, 'r:' + room.id, room); } catch {}
      /* leave a line in the chat so a gift is not only a flash on screen */
      try {
        const gm = (await getJson(env, 'm:' + room.id)) || [];
        gm.push({ id: uid(6), userId: u.id, name: u.name, text: gift.name, at: Date.now(), gift: true, giftId: gift.id, coins: paidPrice });
        await putJson(env, 'm:' + room.id, gm.slice(-60), 86400);
      } catch {}
      return j({ ok: true, coins: u.coins, free: freeOk, event: ev });
    }

    const shareUp = p.match(/^\/api\/rooms\/([a-z0-9]+)\/share-image$/);
    if (shareUp && req.method === 'POST') {
      const u = await currentUser(env, req);
      if (!u) return j({ error: 'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + shareUp[1]);
      if (!room) return j({ error: 'not_found' }, 404);
      if (room.hostId !== u.id) return j({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({}));
      const raw = String(b.data || '');
      const b64 = raw.replace(/^data:image\/[a-z]+;base64,/, '');
      if (!b64 || b64.length > 1400000) return j({ error: 'bad_image' }, 400);
      try { atob(b64.slice(0, 16)); } catch { return j({ error: 'bad_image' }, 400); }
      await env.KV.put('sh:' + room.id, b64);
      return j({ ok: true, url: '/share/' + room.id + '.jpg' });
    }

    const giftList = p.match(/^\/api\/rooms\/([a-z0-9]+)\/gifts$/);
    if (giftList && req.method === 'GET') {
      const events = (await getJson(env, 'g:' + giftList[1])) || [];
      return j({ gifts: events.slice(-20) });
    }

    if (p === '/api/token') {
      const u = await currentUser(env, req); if (!u) return j({ error:'unauthorized' }, 401);
      const room = await getJson(env, 'r:' + (url.searchParams.get('room') || ''));
      if (!room) return j({ error:'not_found' }, 404);
      if (room.ended) return j({ error:'ended' }, 410);
      if (room.kicked && room.kicked[u.id] && room.kicked[u.id] > Date.now()) return j({ error: 'kicked' }, 403);
      if (room.entryPrice && u.id !== room.hostId && !(room.tickets && room.tickets[u.id])) return j({ error: 'entry_required', price: room.entryPrice }, 402);
      if (!env.LK_API_KEY) return j({ error:'video_not_configured' }, 503);
      const isHost = room.hostId === u.id;
      /* a second device on the host's own account can join as a camera: it publishes picture and never takes over */
      const camId = clean(url.searchParams.get('cam'), 8);
      if (camId) {
        if (!isHost) return j({ error: 'not_host' }, 403);
        const ident = u.id + ':cam:' + camId;
        return j({ token: await livekitToken(env, ident, (u.name || '') + ' — كاميرا', room.id, true), url: env.LK_URL, isHost: false, camera: true, camId });
      }
      return j({ token: await livekitToken(env, u.id, u.name, room.id, isHost), url: env.LK_URL, isHost });
    }


    if (p === '/api/_migrate' && req.method === 'POST') {
      if (!env.__RAW_KV) return j({ error: 'no_kv_binding' }, 400);
      const done = await env.KV.get('migrated:v1');
      if (done) return j({ error: 'already_done' }, 409);
      const res = await migrateOldKv(env, env.__RAW_KV);
      await env.KV.put('migrated:v1', String(Date.now()));
      return j({ ok: true, ...res });
    }

    if (p === '/api/admin/bootstrap' && req.method === 'POST') {
      const existing = await env.KV.get('adminKey');
      if (existing || env.ADMIN_PASS) return j({ error: 'already_set' }, 409);
      const b = await req.json().catch(() => ({}));
      const k = String(b.key || '');
      if (k.length < 16) return j({ error: 'too_short' }, 400);
      await env.KV.put('adminKey', await sha256hex(k));
      return j({ ok: true });
    }

    /* ---------- admin ---------- */
    if (p === '/api/admin/push-selftest' && req.method === 'POST') {
      if (!(await isAdmin(env, req))) return j({ error: 'forbidden' }, 403);
      /* encrypt a payload for a throwaway subscription, then decrypt it back: proves the crypto without a phone */
      const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
      const auth = crypto.getRandomValues(new Uint8Array(16));
      const sub = { endpoint: 'https://example.com/push', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } };
      const text = 'فحص التشفير ' + Date.now();
      let body = null, err = null;
      try { body = await encryptPush(sub, text); } catch (e) { err = String((e && e.message) || e); }
      if (!body) return j({ ok: false, stage: 'encrypt', err });
      try {
        const salt = body.slice(0, 16);
        const idlen = body[20];
        const asPub = body.slice(21, 21 + idlen);
        const ct = body.slice(21 + idlen);
        const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
        const info = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...uaPub, ...asPub]);
        const ikm = await hkdf(auth, shared, info, 32);
        const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
        const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);
        const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
        const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, ct));
        const cut = plain[plain.length - 1] === 2 ? plain.slice(0, -1) : plain;
        const got = new TextDecoder().decode(cut);
        const jwt = await vapidHeader(env, 'https://example.com/push');
        return j({ ok: got === text, bytes: body.length, jwtOk: /^vapid t=.+, k=.+$/.test(jwt), same: got === text });
      } catch (e) { return j({ ok: false, stage: 'decrypt', err: String((e && e.message) || e) }); }
    }

    if (p.startsWith('/api/admin/')) {
      if (!(await isAdmin(env, req))) return j({ error: 'forbidden' }, 403);
      const st = await getSettings(env);
      const usersIdx = await env.KV.list({ prefix: 'u:', limit: 500 });
      const loadUsers = async () => {
        const out = [];
        for (const k of usersIdx.keys) { const u = await getJson(env, k.name); if (u) out.push({ id: u.id, name: u.name, coins: u.coins || 0, banned: !!u.banned, warns: u.warns || 0, createdAt: u.createdAt || null }); }
        return out;
      };
      if (p === '/api/admin/withdrawals') {
        const all = (await getJson(env, 'withdrawals')) || [];
        if (req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          const w = all.find(x => x.id === b.id);
          if (!w) return j({ error: 'not_found' }, 404);
          if (b.remove === true) {
            const left = all.filter(x => x.id !== w.id);
            await putJson(env, 'withdrawals', left);
            const wl = (await getJson(env, 'wd:' + w.userId)) || [];
            await putJson(env, 'wd:' + w.userId, wl.filter(x => x.id !== w.id));
            await audit(env, 'admin', 'withdraw_remove', w.userName, { id: w.id, amount: w.amount });
            return j({ ok: true });
          }
          if (!['approved', 'rejected', 'paid'].includes(b.status)) return j({ error: 'bad_status' }, 400);
          w.status = b.status; w.decidedAt = Date.now();
          if (b.status === 'paid') {
            try {
              const pl = (await getJson(env, 'led:platform')) || [];
              pl.push({ id: uid(6), at: Date.now(), kind: 'payout', amount: Number(w.amount) || 0, userName: w.userName || '', vodafone: w.vodafone || '', withdrawalId: w.id, demo: !!w.demo });
              await putJson(env, 'led:platform', pl.slice(-3000));
            } catch {}
          }
          await putJson(env, 'withdrawals', all);
          const list = (await getJson(env, 'wd:' + w.userId)) || [];
          const mine = list.find(x => x.id === w.id);
          if (mine) { mine.status = b.status; mine.decidedAt = w.decidedAt; await putJson(env, 'wd:' + w.userId, list); }
          await audit(env, 'admin', 'withdraw_' + b.status, w.userName, { id: w.id, amount: w.amount });
          return j({ ok: true });
        }
        return j({ withdrawals: all.slice(-200).reverse() });
      }
      if (p === '/api/admin/money') {
        const led = (await getJson(env, 'led:platform')) || [];
        const payouts = led.filter(x => x.kind === 'payout');
        const rows = led.filter(x => x.kind !== 'payout');
        const r2 = n => Math.round(n * 100) / 100;
        const gross = r2(rows.reduce((a, x) => a + (Number(x.grossEgp) || 0), 0));
        const hostShare = r2(rows.reduce((a, x) => a + (Number(x.hostEgp) || 0), 0));
        const platformShare = r2(rows.reduce((a, x) => a + (Number(x.platformEgp) || 0), 0));
        const paidOut = r2(payouts.reduce((a, x) => a + (Number(x.amount) || 0), 0));
        const all = (await getJson(env, 'withdrawals')) || [];
        const waiting = all.filter(w => w.status === 'pending' || w.status === 'approved');
        return j({
          gross, hostShare, platformShare, paidOut,
          waitingOut: r2(waiting.reduce((a, w) => a + (Number(w.amount) || 0), 0)),
          available: r2(platformShare - paidOut),
          waitingCount: waiting.length,
          ledger: led.slice(-200).reverse()
        });
      }
      if (p === '/api/admin/usage') {
        if (!(await isAdmin(env, req))) return j({ error: 'forbidden' }, 403);
        const k = 'use:' + monthKey();
        const before = Number(await env.KV.get(k)) || 0;
        if (req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          const to = typeof b.to === 'number' ? Math.max(0, b.to) : 0;
          await env.KV.put(k, String(Math.round(to * 100) / 100));
          await audit(env, 'admin', 'usage_set', '', { before, to });
          return j({ ok: true, before, now: to, month: monthKey() });
        }
        return j({ month: monthKey(), used: before, limit: LK_FREE_MINUTES });
      }
      if (p === '/api/admin/demo') {
        const b = await req.json().catch(() => ({}));
        const uidTarget = String(b.userId || '');
        const target = uidTarget ? await getJson(env, 'u:' + uidTarget) : null;
        if (!target) return j({ error: 'no_user' }, 400);
        const DAY = 86400000;
        const now = Date.now();
        if (b.action === 'clear') {
          const strip = async (key) => { const arr = (await getJson(env, key)) || []; const left = arr.filter(x => !x.demo); await putJson(env, key, left); return arr.length - left.length; };
          const n1 = await strip('led:' + target.id);
          const plat = (await getJson(env, 'led:platform')) || [];
          const platLeft = plat.filter(x => !x.demo && !(x.kind === 'payout' && String(x.withdrawalId || '').indexOf('demo') === 0));
          await putJson(env, 'led:platform', platLeft);
          const n2 = plat.length - platLeft.length;
          const n3 = await strip('wd:' + target.id);
          const all = (await getJson(env, 'withdrawals')) || [];
          const left = all.filter(x => !(x.demo && x.userId === target.id));
          await putJson(env, 'withdrawals', left);
          await audit(env, 'admin', 'demo_clear', target.name, { n1, n2, n3 });
          return j({ ok: true, removed: n1 + n2 + n3 + (all.length - left.length) });
        }
        const rows = [
          { gift: 'وردة', from: 'سارة', gross: 25, days: 2, mins: 41, title: 'بث أحمد' },
          { gift: 'تاج', from: 'محمد', gross: 50, days: 4, mins: 137, title: 'ليلة طرب' },
          { gift: 'سوبر شات', from: 'نور', gross: 100, days: 5, mins: 263, title: 'شطرنج مباشر', kind: 'superchat' },
          { gift: 'صاروخ', from: 'كريم', gross: 200, days: 7, mins: 419, title: 'بث أحمد' },
          { gift: 'قلعة', from: 'مي', gross: 400, days: 8, mins: 507, title: 'قهوة وكلام' },
          { gift: 'إكليل', from: 'يوسف', gross: 500, days: 9, mins: 611, title: 'ليلة طرب' }
        ];
        const st2 = await getSettings(env);
        const split = typeof st2.earningsSplit === 'number' ? st2.earningsSplit : 50;
        const hostLed = ((await getJson(env, 'led:' + target.id)) || []).filter(x => !x.demo);
        const platLed = ((await getJson(env, 'led:platform')) || []).filter(x => !x.demo);
        let hostTotal = 0, platTotal = 0, grossTotal = 0;
        rows.forEach((r, i) => {
          const gross = Math.round(r.gross * 100) / 100;
          const hostEgp = Math.round(gross * split) / 100;
          const platformEgp = Math.round((gross - hostEgp) * 100) / 100;
          hostTotal += hostEgp; platTotal += platformEgp; grossTotal += gross;
          const at = now - r.days * DAY - (r.mins || (i * 97 + 53)) * 60000;
          const base = { id: uid(6), at, kind: r.kind || 'gift', roomId: 'demo' + i, roomTitle: r.title || 'بث أحمد', giftName: r.gift, fromId: 'demo', from: r.from, coins: Math.round(gross / 0.5), grossEgp: gross, sharePct: split, hostEgp, platformEgp, demo: true };
          hostLed.push(base);
          platLed.push({ ...base, kind: (r.kind || 'gift') + '_p' });
        });
        const promoGross = 50;
        platLed.push({ id: uid(6), at: now - 3 * DAY - 227 * 60000, kind: 'promo', roomId: 'demop', roomTitle: 'بث أحمد', fromId: 'demo', from: 'أحمد', coins: 100, grossEgp: promoGross, hostEgp: 0, platformEgp: promoGross, minutes: 30, demo: true });
        platLed.push({ id: uid(6), at: now - 6 * DAY - 349 * 60000, kind: 'payout', amount: 200, userName: target.name, vodafone: VODAFONE_NUMBER, withdrawalId: 'demowd2', demo: true });
        await putJson(env, 'led:' + target.id, hostLed.slice(-2000));
        await putJson(env, 'led:platform', platLed.slice(-3000));
        const wd = [
          { id: 'demowd1', userId: target.id, userName: target.name, amount: 300, vodafone: VODAFONE_NUMBER, status: 'pending', at: now - 1 * DAY - 193 * 60000, demo: true },
          { id: 'demowd2', userId: target.id, userName: target.name, amount: 200, vodafone: VODAFONE_NUMBER, status: 'paid', at: now - 6 * DAY - 71 * 60000, decidedAt: now - 5 * DAY - 388 * 60000, demo: true }
        ];
        const allWd = ((await getJson(env, 'withdrawals')) || []).filter(x => !(x.demo && x.userId === target.id));
        await putJson(env, 'withdrawals', allWd.concat(wd).slice(-500));
        const mine = ((await getJson(env, 'wd:' + target.id)) || []).filter(x => !x.demo);
        await putJson(env, 'wd:' + target.id, mine.concat(wd));
        await audit(env, 'admin', 'demo_seed', target.name, { hostTotal, platTotal });
        return j({ ok: true, hostTotal, platformTotal: Math.round((platTotal + promoGross) * 100) / 100, gross: Math.round((grossTotal + promoGross) * 100) / 100 });
      }
      if (p === '/api/admin/errors') {
        const list = (await getJson(env, 'errs')) || [];
        if (req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          if (b.clear) { await putJson(env, 'errs', []); await audit(env, 'admin', 'errors_clear', '', {}); return j({ ok: true }); }
          return j({ ok: false }, 400);
        }
        const dayAgo = Date.now() - 86400000;
        return j({ errors: list.slice(-100).reverse(), last24: list.filter(e => e.at > dayAgo).length, total: list.length, now: Date.now() });
      }
      if (p === '/api/admin/backup') {
        /* the owner's own copy: one JSON file with everything the site keeps, downloaded to his device */
        const rows = await env.DB.prepare('SELECT k, v FROM kv WHERE v IS NOT NULL LIMIT 5000').all();
        const data = {};
        let skipped = 0;
        for (const r of (rows.results || [])) {
          try { data[r.k] = JSON.parse(r.v); } catch { data[r.k] = r.v; }
        }
        const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM kv').first().catch(() => ({ n: null }));
        if (all && all.n && all.n > Object.keys(data).length) skipped = all.n - Object.keys(data).length;
        await audit(env, 'admin', 'backup_download', '', { keys: Object.keys(data).length });
        return j({ at: Date.now(), keys: Object.keys(data).length, skipped, data });
      }
      if (p === '/api/admin/reports') {
        const reports = (await getJson(env, 'reports')) || [];
        if (req.method === 'POST') {
          const b = await req.json().catch(() => ({}));
          const r = reports.find(x => x.id === b.id);
          if (!r) return j({ error: 'not_found' }, 404);
          if (b.remove === true) {
            await putJson(env, 'reports', reports.filter(x => x.id !== r.id));
            await audit(env, 'admin', 'report_remove', r.target, { id: r.id });
            return j({ ok: true });
          }
          r.status = b.status || 'resolved'; r.resolvedAt = Date.now(); await putJson(env, 'reports', reports); await audit(env, 'admin', 'report_' + r.status, r.target, { id: r.id });
          return j({ ok: true });
        }
        return j({ reports: reports.slice(-100).reverse() });
      }
      if (p === '/api/admin/audit') {
        return j({ audit: ((await getJson(env, 'audit')) || []).slice(-200).reverse() });
      }
      if (p === '/api/admin/overview') {
        const rooms = await roomList(env);
        const users = await loadUsers();
        const orderIds = (await getJson(env, 'orders')) || [];
        const orders = [];
        for (const oid of orderIds) {
          for (const k of usersIdx.keys) {
            const list = (await getJson(env, 'o:' + k.name.slice(2))) || [];
            const found = list.find(o => o.id === oid); if (found) { orders.push(found); break; }
          }
        }
        return j({ users, rooms, orders: orders.slice(-100).reverse(), settings: st, gifts: await giftsList(env), packages: await packagesList(env) });
      }
      if (p === '/api/admin/setkey' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const nk = String(b.key || '');
      if (nk.length < 12) return j({ error: 'too_short' }, 400);
      await env.KV.put('adminKey', await sha256hex(nk));
      await audit(env, 'admin', 'admin_key_change', 'لوحة الإدارة', {});
      return j({ ok: true });
    }
    if (p === '/api/admin/user' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (b.action === 'delete') {
          const du = await getJson(env, 'u:' + b.id); if (!du) return j({ error: 'not_found' }, 404);
          await env.KV.delete('u:' + du.id);
          const idx = await env.KV.get('n:' + du.name);
          if (idx === du.id) await env.KV.delete('n:' + du.name);
          await env.KV.delete('o:' + du.id);
          /* the account's streams go with it, otherwise their cards linger on the home page */
          try {
            const ids = (await getJson(env, 'rooms')) || [];
            const rows = await getJsonMany(env, ids.map(id => 'r:' + id));
            const drop = [];
            for (let i = 0; i < ids.length; i++) if (rows[i] && rows[i].hostId === du.id) drop.push(ids[i]);
            if (drop.length) {
              for (const rid of drop) { try { await env.KV.delete('r:' + rid); await env.KV.delete('g:' + rid); await env.KV.delete('m:' + rid); } catch {} }
              await putJson(env, 'rooms', ids.filter(id => !drop.includes(id)));
            }
          } catch {}
          await audit(env, 'admin', 'user_delete', du.name, { id: du.id, coins: du.coins || 0 });
          return j({ ok: true, deleted: du.id });
        }
        const u = await getJson(env, 'u:' + b.id); if (!u) return j({ error: 'not_found' }, 404);
        if (typeof b.coins === 'number') u.coins = Math.max(0, Math.floor(b.coins));
        if (typeof b.banned === 'boolean') u.banned = b.banned;
        if (typeof b.role === 'string' && ['viewer', 'moderator', 'admin'].includes(b.role)) u.role = b.role;
        if (typeof b.verified === 'boolean') { u.verified = b.verified; await audit(env, 'admin', b.verified ? 'verify_user' : 'unverify_user', u.name, { id: u.id }); }
        if (b.warn) { u.warns = (u.warns || 0) + 1; u.lastWarn = Date.now(); }
        await putJson(env, 'u:' + u.id, u);
        await audit(env, 'admin', b.banned !== undefined ? (b.banned ? 'ban' : 'unban') : b.warn ? 'warn' : 'coins', u.name, { coins: u.coins, banned: !!u.banned });
        return j({ ok: true, user: { id: u.id, name: u.name, coins: u.coins, banned: !!u.banned, warns: u.warns || 0 } });
      }
      if (p === '/api/admin/order' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const u = await getJson(env, 'u:' + b.userId); if (!u) return j({ error: 'not_found' }, 404);
        const list = (await getJson(env, 'o:' + u.id)) || [];
        const o = list.find(x => x.id === b.orderId); if (!o) return j({ error: 'not_found' }, 404);
        if (o.status !== 'pending') return j({ error: 'already' }, 409);
        if (b.action === 'approve') { o.status = 'approved'; u.coins = (u.coins || 0) + o.coins; await putJson(env, 'u:' + u.id, u); }
        else if (b.action === 'reject') { o.status = 'rejected'; }
        else return j({ error: 'bad_action' }, 400);
        o.decidedAt = Date.now();
        await audit(env, 'admin', b.action === 'approve' ? 'topup_approve' : 'topup_reject', u.name, { orderId: o.id, coins: o.coins, egp: o.egp, sender: o.sender });
        await putJson(env, 'o:' + u.id, list);
        return j({ ok: true, order: o, coins: u.coins });
      }
      if (p === '/api/admin/settings' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const next = { ...st };
        if (typeof b.giftsDisabled === 'boolean') next.giftsDisabled = b.giftsDisabled;
        if (typeof b.chatLocked === 'boolean') next.chatLocked = b.chatLocked;
        if (b.testViewers === null || typeof b.testViewers === 'number') next.testViewers = b.testViewers;
        if (typeof b.earningsSplit === 'number') next.earningsSplit = Math.max(0, Math.min(100, Math.round(b.earningsSplit)));
        if (typeof b.coinEgp === 'number') next.coinEgp = Math.max(0.001, Math.min(10, b.coinEgp));
        if (typeof b.minWithdraw === 'number') next.minWithdraw = Math.max(1, Math.round(b.minWithdraw));
        if (b.doubleMinutes === null) next.doubleUntil = null;
        else if (typeof b.doubleMinutes === 'number') next.doubleUntil = Date.now() + b.doubleMinutes * 60000;
        if (b.giftPrices && typeof b.giftPrices === 'object') next.giftPrices = { ...(st.giftPrices || {}), ...b.giftPrices };
        if (b.packages && typeof b.packages === 'object') next.packages = { ...(st.packages || {}), ...b.packages };
        if (typeof b.promoPrice === 'number') next.promoPrice = Math.max(1, Math.round(b.promoPrice));
        if (typeof b.promoMinutes === 'number') next.promoMinutes = Math.max(5, Math.min(1440, Math.round(b.promoMinutes)));
        if (typeof b.superChatMin === 'number') next.superChatMin = Math.max(1, Math.round(b.superChatMin));
        if (typeof b.clipDailyLimit === 'number') next.clipDailyLimit = Math.max(1, Math.round(b.clipDailyLimit));
        if (typeof b.clipMaxMb === 'number') next.clipMaxMb = Math.max(1, Math.min(24, Math.round(b.clipMaxMb)));
        if (typeof b.referralReward === 'number') next.referralReward = Math.max(0, Math.round(b.referralReward));
        if (Array.isArray(b.tournamentPrizes)) next.tournamentPrizes = b.tournamentPrizes.slice(0, 3).map(x => Math.max(0, Math.round(Number(x) || 0)));
        if (typeof b.tournamentOn === 'boolean') next.tournamentOn = b.tournamentOn;
        await putJson(env, 'settings', next);
        return j({ ok: true, settings: next });
      }
      if (p === '/api/admin/clips' && req.method === 'GET') {
        const list = (await getJson(env, 'clips')) || [];
        const out = [];
        for (const id of list.slice(0, 60)) { const c = await getJson(env, 'clip:' + id); if (c) out.push(c); }
        return j({ clips: out });
      }
      if (p === '/api/admin/clips' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (!b.id) return j({ error: 'bad_id' }, 400);
        await env.KV.delete('clipb:' + b.id);
        await env.KV.delete('clip:' + b.id);
        const list = (await getJson(env, 'clips')) || [];
        await putJson(env, 'clips', list.filter(x => x !== b.id));
        await audit(env, 'admin', 'clip_delete', b.id, {});
        return j({ ok: true });
      }

      if (p === '/api/admin/room' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const r = await getJson(env, 'r:' + b.id); if (!r) return j({ error: 'not_found' }, 404);
        if (b.action === 'end') { r.ended = true; r.endedAt = Date.now(); await audit(env, 'admin', 'end_stream', r.hostName, { roomId: r.id, title: r.title }); }
        if (b.action === 'delete') {
          try { await env.KV.delete('r:' + r.id); await env.KV.delete('g:' + r.id); await env.KV.delete('m:' + r.id); } catch {}
          try { const ids = (await getJson(env, 'rooms')) || []; await putJson(env, 'rooms', ids.filter(x => x !== r.id)); } catch {}
          await audit(env, 'admin', 'room_delete', r.hostName, { roomId: r.id, title: r.title });
          return j({ ok: true, deleted: r.id });
        }
        if (b.action === 'lockChat') r.chatLocked = !!b.value;
        if (b.action === 'lockGifts') r.giftsDisabled = !!b.value;
        await putJson(env, 'r:' + r.id, r);
        return j({ ok: true });
      }
      return j({ error: 'unknown_admin_route' }, 404);
    }

    /* share card image: uploaded by the host's browser when the stream starts */
    const shareImg = p.match(/^\/share\/([a-z0-9]+)\.(?:png|jpg)$/);
    if (shareImg && req.method === 'GET') {
      try {
        /* stored as base64 text: the storage layer is text-first, so binary goes in encoded */
        const b64 = await env.KV.get('sh:' + shareImg[1]);
        if (typeof b64 === 'string' && b64.length > 100) {
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return new Response(out, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
        }
      } catch {}
      return Response.redirect(new URL('/assets/share-default.png', url.origin).toString(), 302);
    }

    if (env.ASSETS) {
      /* a shared link must carry its card in the HTML itself: WhatsApp and Facebook never run our JS */
      const shareMatch = url.pathname.match(/^\/r\/([a-z0-9]+)\/?$/);
      const shareId = shareMatch ? shareMatch[1] : (url.pathname === '/' ? clean(url.searchParams.get('room'), 12) : null);
      if (shareId && req.method === 'GET') {
        let room = null;
        try { room = await getJson(env, 'r:' + shareId); } catch {}
        let html = '';
        try {
          const page = await env.ASSETS.fetch(new Request(new URL('/', url.origin).toString(), { headers: req.headers }));
          html = await page.text();
        } catch {}
        if (html) {
          const title = room ? (room.title || ('بث ' + room.hostName)) : 'على الهوا — بث مباشر';
          const desc = room
            ? (room.hostName + ' بيبث دلوقتي على «على الهوا» — ادخل اتفرج وابعت هدايا')
            : 'منصة البث المباشر المصرية — بثوث، هدايا، ودعم للمذيعين';
          const img = url.origin + '/share/' + shareId + '.jpg';
          const canon = url.origin + '/r/' + shareId;
          const esc2 = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
          const meta = [
            '<meta property="og:type" content="video.other">',
            '<meta property="og:site_name" content="على الهوا">',
            '<meta property="og:title" content="' + esc2(title) + '">',
            '<meta property="og:description" content="' + esc2(desc) + '">',
            '<meta property="og:image" content="' + img + '">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:url" content="' + canon + '">',
            '<meta name="twitter:card" content="summary_large_image">',
            '<meta name="twitter:title" content="' + esc2(title) + '">',
            '<meta name="twitter:description" content="' + esc2(desc) + '">',
            '<meta name="twitter:image" content="' + img + '">',
            '<meta name="theme-color" content="#0A0705">'
          ].join('\n    ');
          html = html.replace(/<title>[^<]*<\/title>/, '<title>' + esc2(title + ' · على الهوا') + '</title>');
          html = html.replace('</head>', '    ' + meta + '\n  </head>');
          return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
        }
      }
      const res = await env.ASSETS.fetch(req);
      const ct = res.headers.get('content-type') || '';
      if (/text\/html|javascript|text\/css/.test(ct)) {
        // always revalidate: a cached page must never keep an old build alive after a deploy
        const out = new Response(res.body, res);
        out.headers.set('cache-control', 'no-cache');
        return out;
      }
      return res;
    }
    return new Response('not found', { status: 404 });
}

export default {
  async fetch(req, env, ctx) {
    try {
      return await handleRequest(req, env, ctx);
    } catch (e) {
      const msg = String((e && e.message) || e);
      const quota = /KV put\(\) limit exceeded|limit exceeded for the day|daily limit/i.test(msg);
      if (!quota) { try { await logError(env, 'server', msg, { path: new URL(req.url).pathname }); } catch {} }
      return new Response(JSON.stringify({ error: quota ? 'storage_busy' : 'server_error' }), {
        status: quota ? 503 : 500,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      });
    }
  }
};
