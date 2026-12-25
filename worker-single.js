export const HTML = "<!doctype html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n<title>على الهوا</title>\n<link href=\"https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap\" rel=\"stylesheet\">\n<style>\n:root{\n  --bg:#0B0705; --bg2:#140C07; --card:#1D120B; --card2:#26170D;\n  --line:rgba(255,255,255,.08); --txt:#FFF6EF; --dim:#C4AC9C;\n  --orange:#FF5A00; --orange2:#FF7A18; --ember:#FF3D00; --amber:#FFB020;\n  --grad:linear-gradient(120deg,#FF3D00 0%,#FF6A00 55%,#FFA51F 100%);\n  --live:#FF2D55;\n}\n*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}\nbody{font-family:Cairo,system-ui,sans-serif;background:var(--bg);color:var(--txt);min-height:100vh;overflow-x:hidden}\nbody::before{content:'';position:fixed;inset:0;background:radial-gradient(900px 500px at 50% -10%,rgba(255,90,0,.22),transparent 70%);pointer-events:none;z-index:0}\n.app{position:relative;z-index:1;max-width:520px;margin:0 auto;min-height:100vh;display:flex;flex-direction:column}\nheader{display:flex;align-items:center;gap:10px;padding:16px 18px 10px}\n.logo{width:38px;height:38px;border-radius:12px;background:var(--grad);display:grid;place-items:center;box-shadow:0 8px 22px rgba(255,90,0,.4);font-size:20px}\n.bname{font-weight:900;font-size:22px;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent;letter-spacing:-.5px}\n.spacer{flex:1}\n.pill{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:999px;padding:7px 12px;font-size:13px;font-weight:700}\n.pill b{color:var(--amber)}\nmain{flex:1;padding:8px 18px 90px}\nh2{font-size:17px;font-weight:900;margin:14px 0 10px}\n.sub{color:var(--dim);font-size:13px;font-weight:700}\n.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:16px}\n.btn{width:100%;border:0;border-radius:16px;padding:15px;font-family:inherit;font-size:16px;font-weight:900;color:#fff;background:var(--grad);box-shadow:0 12px 28px -10px rgba(255,90,0,.8);cursor:pointer}\n.btn:active{transform:scale(.985)}\n.btn.ghost{background:rgba(255,255,255,.07);border:1px solid var(--line);box-shadow:none}\n.btn.danger{background:linear-gradient(120deg,#B4141E,#FF2D55)}\ninput{width:100%;background:#120B07;border:1px solid var(--line);border-radius:14px;padding:15px;color:var(--txt);font-family:inherit;font-size:16px;font-weight:700;outline:none}\ninput:focus{border-color:rgba(255,90,0,.6);box-shadow:0 0 0 3px rgba(255,90,0,.15)}\n.livecard{display:flex;gap:12px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:12px;margin-bottom:10px;cursor:pointer}\n.thumb{width:74px;height:74px;border-radius:14px;background:linear-gradient(135deg,#2A1408,#4A220A);display:grid;place-items:center;font-size:26px;flex:0 0 auto;position:relative;overflow:hidden}\n.badge{position:absolute;bottom:6px;left:6px;background:var(--live);color:#fff;font-size:10px;font-weight:900;padding:2px 6px;border-radius:6px;display:flex;align-items:center;gap:3px}\n.dot{width:5px;height:5px;border-radius:50%;background:#fff;animation:p 1.2s infinite}\n@keyframes p{50%{opacity:.25}}\n.rc{flex:1;min-width:0}\n.rc .t{font-weight:900;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.rc .m{color:var(--dim);font-size:12.5px;font-weight:700;margin-top:3px}\n.empty{color:var(--dim);text-align:center;padding:34px 10px;font-weight:700;font-size:14px}\n#room{display:none;position:fixed;inset:0;background:#000;z-index:50;flex-direction:column}\n#stage{flex:1;position:relative;background:#000;display:grid;place-items:center;overflow:hidden}\n#stage video{width:100%;height:100%;object-fit:cover}\n.top{position:absolute;top:0;left:0;right:0;display:flex;gap:8px;align-items:center;padding:14px;background:linear-gradient(180deg,rgba(0,0,0,.75),transparent);z-index:2}\n.tag{background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.15);border-radius:999px;padding:7px 12px;font-size:12.5px;font-weight:900;backdrop-filter:blur(8px);display:flex;align-items:center;gap:6px}\n.tag.live{background:var(--live);border-color:transparent}\n.bottom{position:absolute;bottom:0;left:0;right:0;padding:16px;display:flex;gap:10px;background:linear-gradient(0deg,rgba(0,0,0,.8),transparent);z-index:2}\n.hidden{display:none!important}\n#toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%) translateY(120%);background:#2A1408;border:1px solid rgba(255,90,0,.45);color:#FFF3E6;padding:11px 18px;border-radius:14px;font-weight:800;font-size:13.5px;transition:.25s;z-index:99}\n#toast.on{transform:translateX(-50%) translateY(0)}\n</style>\n</head>\n<body>\n<div class=\"app\">\n  <header>\n    <div class=\"logo\">🎙️</div>\n    <div class=\"bname\">على الهوا</div>\n    <div class=\"spacer\"></div>\n    <div class=\"pill\" id=\"mePill\" style=\"display:none\">🪙 <b id=\"coinCount\">0</b></div>\n  </header>\n  <main>\n    <div id=\"loginView\" class=\"card\" style=\"margin-top:24px\">\n      <h2 style=\"margin-top:4px\">ادخل باسمك</h2>\n      <div class=\"sub\" style=\"margin-bottom:14px\">مفيش إيميل ولا كلمة سر — اسمك بس</div>\n      <input id=\"nameInput\" placeholder=\"اسمك إيه؟\" maxlength=\"24\" autocomplete=\"off\">\n      <button class=\"btn\" id=\"loginBtn\" style=\"margin-top:12px\">دخول</button>\n    </div>\n\n    <div id=\"homeView\" class=\"hidden\">\n      <div class=\"card\" style=\"margin-top:6px\">\n        <h2 style=\"margin-top:0\">ابدأ بث</h2>\n        <div class=\"sub\" style=\"margin-bottom:12px\">افتح كاميرا والمايك وخلي الناس تدخل</div>\n        <input id=\"titleInput\" placeholder=\"عنوان البث (اختياري)\" maxlength=\"60\">\n        <button class=\"btn\" id=\"goLiveBtn\" style=\"margin-top:10px\">🔴 ابدأ بث</button>\n      </div>\n      <h2>بثوث شغالة دلوقتي</h2>\n      <div id=\"roomsList\"></div>\n    </div>\n  </main>\n</div>\n\n<div id=\"room\">\n  <div id=\"stage\">\n    <video id=\"remoteVideo\" autoplay playsinline></video>\n    <div class=\"top\">\n      <div class=\"tag live\"><span class=\"dot\"></span> مباشر</div>\n      <div class=\"tag\">👁️ <span id=\"viewerCount\">0</span></div>\n      <div class=\"spacer\"></div>\n      <div class=\"tag\" id=\"roomTitle\">بث</div>\n    </div>\n    <div class=\"bottom\">\n      <button class=\"btn ghost\" id=\"leaveBtn\" style=\"flex:1\">خروج</button>\n      <button class=\"btn danger hidden\" id=\"endBtn\" style=\"flex:1\">إنهاء البث</button>\n    </div>\n  </div>\n</div>\n<div id=\"toast\"></div>\n\n<script type=\"module\">\nconst $ = s => document.querySelector(s);\nconst toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(()=>t.classList.remove('on'), 2600); };\nlet session = JSON.parse(localStorage.getItem('alhawa') || 'null');\nlet roomId = null, ws = null, lk = null, isHost = false;\n\nasync function api(path, opts = {}) {\n  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session.token } : {}), ...(opts.headers || {}) } });\n  const data = await res.json().catch(()=>({}));\n  if (!res.ok) throw new Error(data.error || res.status);\n  return data;\n}\n\nfunction show(view) {\n  $('#loginView').classList.toggle('hidden', view !== 'login');\n  $('#homeView').classList.toggle('hidden', view !== 'home');\n  $('#mePill').style.display = session ? 'flex' : 'none';\n  if (session) $('#coinCount').textContent = session.user.coins ?? 0;\n}\n\nasync function login() {\n  const name = $('#nameInput').value.trim();\n  if (name.length < 2) return toast('اكتب اسمك الأول');\n  try {\n    const d = await api('/api/login', { method: 'POST', body: JSON.stringify({ name }) });\n    session = d; localStorage.setItem('alhawa', JSON.stringify(d));\n    show('home'); loadRooms();\n  } catch (e) { toast(e.message === 'banned' ? 'الحساب محظور' : 'حصل خطأ، جرب تاني'); }\n}\n\nasync function loadRooms() {\n  const { rooms } = await api('/api/rooms');\n  const el = $('#roomsList');\n  if (!rooms.length) { el.innerHTML = '<div class=\"empty\">مفيش بث شغال دلوقتي — ابدأ انت الأول 🔥</div>'; return; }\n  el.innerHTML = rooms.map(r => `\n    <div class=\"livecard\" data-id=\"${r.id}\">\n      <div class=\"thumb\">🎥<div class=\"badge\"><span class=\"dot\"></span>${r.viewers}</div></div>\n      <div class=\"rc\"><div class=\"t\">${esc(r.title)}</div><div class=\"m\">${esc(r.hostName)} · ${r.category}</div></div>\n    </div>`).join('');\n  el.querySelectorAll('.livecard').forEach(c => c.onclick = () => enterRoom(c.dataset.id, false));\n}\nconst esc = s => String(s).replace(/[<>&\"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','\"':'&quot;'}[c]));\n\nasync function goLive() {\n  const title = $('#titleInput').value.trim();\n  try {\n    const { room } = await api('/api/rooms', { method: 'POST', body: JSON.stringify({ title }) });\n    enterRoom(room.id, true);\n  } catch (e) { toast('مش قادر أفتح البث'); }\n}\n\nasync function enterRoom(id, host) {\n  roomId = id; isHost = host;\n  $('#room').style.display = 'flex';\n  $('#endBtn').classList.toggle('hidden', !host);\n  const info = await api('/api/rooms/' + id).catch(()=>null);\n  $('#roomTitle').textContent = info?.room?.title || 'بث';\n  $('#viewerCount').textContent = 1;\n\n\n  // real video via LiveKit\n  const cfg = await api('/api/config');\n  if (!cfg.livekit) { toast('الفيديو مش متظبط لسه'); return; }\n  const { token, url } = await api('/api/token?room=' + id);\n  try {\n    const LK = await import('https://cdn.jsdelivr.net/npm/livekit-client@2/dist/livekit-client.esm.mjs');\n    lk = new LK.Room({ adaptiveStream: true, dynacast: true });\n    lk.on(LK.RoomEvent.TrackSubscribed, (track) => {\n      if (track.kind === 'video') track.attach($('#remoteVideo'));\n      if (track.kind === 'audio') track.attach(document.body);\n    });\n    lk.on(LK.RoomEvent.LocalTrackPublished, (pub) => {\n      if (pub.track && pub.track.kind === 'video') pub.track.attach($('#remoteVideo'));\n    });\n    lk.on(LK.RoomEvent.Disconnected, () => { if (!isHost) { toast('انقطع الاتصال'); leave(); } });\n    const showCount = () => { $('#viewerCount').textContent = lk ? lk.numParticipants : 0; };\n    lk.on(LK.RoomEvent.ParticipantConnected, showCount);\n    lk.on(LK.RoomEvent.ParticipantDisconnected, showCount);\n    lk.on(LK.RoomEvent.TrackSubscribed, showCount);\n    setInterval(showCount, 2500);\n    window.__lk = lk;\n    await lk.connect(url, token);\n    $('#viewerCount').textContent = lk.numParticipants;\n    if (host) {\n      await lk.localParticipant.enableCameraAndMicrophone();\n      for (const pub of lk.localParticipant.videoTrackPublications.values()) {\n        if (pub.track) pub.track.attach($('#remoteVideo'));\n      }\n    }\n  } catch (err) {\n    console.error('livekit', err);\n    toast('الفيديو مش اشتغل: ' + (err?.message || err));\n  }\n}\n\nasync function leave() {\n  try { ws?.close(); } catch {}\n  try { await lk?.disconnect(); } catch {}\n  lk = null; ws = null; roomId = null;\n  $('#room').style.display = 'none';\n  $('#remoteVideo').srcObject = null;\n  if (session) loadRooms();\n}\n\nasync function endStream() {\n  try { await api(`/api/rooms/${roomId}/end`, { method: 'POST' }); toast('تم إنهاء البث'); } catch { toast('مش قادر'); }\n  leave();\n}\n\n$('#loginBtn').onclick = login;\n$('#nameInput').addEventListener('keydown', e => e.key === 'Enter' && login());\n$('#goLiveBtn').onclick = goLive;\n$('#leaveBtn').onclick = leave;\n$('#endBtn').onclick = endStream;\n\n(async () => {\n  if (session) { show('home'); loadRooms(); } else show('login');\n})();\n</script>\n</body>\n</html>\n";


const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

async function livekitToken(env, identity, name, room, isHost) {
  const now = Math.floor(Date.now()/1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: env.LK_API_KEY, sub: identity, name, nbf: now - 10, exp: now + 7200,
    video: { roomJoin: true, room, canPublish: isHost, canSubscribe: true, canPublishData: true }
  };
  const data = b64url(enc.encode(JSON.stringify(header))) + '.' + b64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', enc.encode(env.LK_API_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return data + '.' + b64url(sig);
}

const users = new Map(), tokens = new Map(), rooms = new Map();
const uid = (n=8) => crypto.randomUUID().replace(/-/g,'').slice(0,n);
const j = (d, s=200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
const pub = u => ({ id: u.id, name: u.name, coins: u.coins, banned: u.banned });

function me(req) {
  const t = (req.headers.get('authorization')||'').replace('Bearer ','').trim();
  const id = tokens.get(t); const u = id && users.get(id);
  return u && !u.banned ? u : null;
}
function push(room) {
  const msg = JSON.stringify({ type:'viewers', roomId: room.id, count: room.viewers.size, ended: room.ended });
  for (const ws of room.sockets) { try { ws.send(msg); } catch (e) {} }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === '/api/config') return j({ livekit: Boolean(env.LK_API_KEY && env.LK_API_SECRET && env.LK_URL) });

    if (p === '/api/login' && req.method === 'POST') {
      const b = await req.json().catch(()=>({}));
      const name = String(b.name||'').trim().slice(0,24);
      if (name.length < 2) return j({ error:'name_required' }, 400);
      let u = [...users.values()].find(x => x.name === name);
      if (!u) { u = { id: uid(), name, coins: 100, banned: false }; users.set(u.id, u); }
      if (u.banned) return j({ error:'banned' }, 403);
      const t = uid(20); tokens.set(t, u.id);
      return j({ token: t, user: pub(u) });
    }

    if (p === '/api/rooms' && req.method === 'GET')
      return j({ rooms: [...rooms.values()].filter(r=>!r.ended).map(r=>({ id:r.id, title:r.title, hostName:r.hostName, viewers:r.viewers.size, category:r.category })) });

    if (p === '/api/rooms' && req.method === 'POST') {
      const u = me(req); if (!u) return j({ error:'unauthorized' }, 401);
      const b = await req.json().catch(()=>({}));
      const id = uid(6);
      const room = { id, title: String(b.title||'').trim().slice(0,60) || ('بث ' + u.name), hostId: u.id, hostName: u.name, category:'عام', ended:false, viewers:new Set(), sockets:new Set() };
      rooms.set(id, room);
      return j({ room: { id, title: room.title, hostName: room.hostName, viewers: 0, category: room.category } });
    }

    const m = p.match(/^\/api\/rooms\/([a-z0-9]+)(\/end)?$/);
    if (m) {
      const room = rooms.get(m[1]);
      if (!room) return j({ error:'not_found' }, 404);
      if (m[2] && req.method === 'POST') {
        const u = me(req); if (!u) return j({ error:'unauthorized' }, 401);
        if (room.hostId !== u.id) return j({ error:'not_host' }, 403);
        room.ended = true; push(room); return j({ ok:true });
      }
      return j({ room: { id:room.id, title:room.title, hostName:room.hostName, viewers:room.viewers.size, ended:room.ended, category:room.category } });
    }

    if (p === '/api/token') {
      const u = me(req); if (!u) return j({ error:'unauthorized' }, 401);
      const room = rooms.get(url.searchParams.get('room') || '');
      if (!room) return j({ error:'not_found' }, 404);
      if (room.ended) return j({ error:'ended' }, 410);
      if (!env.LK_API_KEY) return j({ error:'video_not_configured' }, 503);
      const isHost = room.hostId === u.id;
      return j({ token: await livekitToken(env, u.id, u.name, room.id, isHost), url: env.LK_URL, isHost });
    }

    if (p === '/ws') {
      const room = rooms.get(url.searchParams.get('room') || '');
      if (!room) return new Response('no room', { status: 404 });
      const viewerId = tokens.get(url.searchParams.get('token') || '');
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      server.accept();
      room.sockets.add(server);
      if (viewerId) room.viewers.add(viewerId);
      push(room);
      server.addEventListener('close', () => {
        room.sockets.delete(server);
        if (viewerId) room.viewers.delete(viewerId);
        push(room);
      });
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
};
