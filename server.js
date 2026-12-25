// على الهوا — live streaming MVP
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { AccessToken } = require('livekit-server-sdk');

const PORT = process.env.PORT || 3000;
const LK_URL = process.env.LK_URL || '';
const LK_KEY = process.env.LK_API_KEY || '';
const LK_SECRET = process.env.LK_API_SECRET || '';

const app = express();
app.use(express.json({ limit: '2mb' }));

// ---------- in-memory store (moves to Postgres in the next update) ----------
const users = new Map();   // id -> {id,name,createdAt,banned,coins}
const tokens = new Map();  // token -> userId
const rooms = new Map();   // id -> {id,title,hostId,hostName,createdAt,ended,viewers:Set,category}

function newId(n = 10) { return crypto.randomBytes(n).toString('hex').slice(0, n * 2); }

function auth(req, res, next) {
  const t = (req.headers.authorization || '').replace('Bearer ', '').trim();
  const uid = tokens.get(t);
  if (!uid || !users.has(uid)) return res.status(401).json({ error: 'unauthorized' });
  const u = users.get(uid);
  if (u.banned) return res.status(403).json({ error: 'banned' });
  req.user = u; req.userToken = t; next();
}

// ---------- auth ----------
app.post('/api/login', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 24);
  if (name.length < 2) return res.status(400).json({ error: 'name_required' });
  let user = [...users.values()].find(u => u.name === name);
  if (!user) {
    user = { id: newId(8), name, createdAt: Date.now(), banned: false, coins: 100 };
    users.set(user.id, user);
  }
  if (user.banned) return res.status(403).json({ error: 'banned' });
  const t = newId(16);
  tokens.set(t, user.id);
  res.json({ token: t, user: publicUser(user) });
});

app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

function publicUser(u) { return { id: u.id, name: u.name, coins: u.coins, banned: u.banned }; }

// ---------- rooms ----------
app.get('/api/rooms', (req, res) => {
  const list = [...rooms.values()]
    .filter(r => !r.ended)
    .map(r => ({ id: r.id, title: r.title, hostName: r.hostName, viewers: r.viewers.size, createdAt: r.createdAt, category: r.category }));
  res.json({ rooms: list });
});

app.post('/api/rooms', auth, (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 60) || ('بث ' + req.user.name);
  const category = String(req.body?.category || 'عام').slice(0, 20);
  const id = newId(6);
  const room = { id, title, hostId: req.user.id, hostName: req.user.name, createdAt: Date.now(), ended: false, viewers: new Set(), category };
  rooms.set(id, room);
  res.json({ room: { id, title, hostName: room.hostName, viewers: 0, category } });
});

app.post('/api/rooms/:id/end', auth, (req, res) => {
  const room = rooms.get(req.params.id);
  if (!room) return res.status(404).json({ error: 'not_found' });
  if (room.hostId !== req.user.id) return res.status(403).json({ error: 'not_host' });
  room.ended = true;
  res.json({ ok: true });
});

app.get('/api/rooms/:id', (req, res) => {
  const room = rooms.get(req.params.id);
  if (!room) return res.status(404).json({ error: 'not_found' });
  res.json({ room: { id: room.id, title: room.title, hostName: room.hostName, viewers: room.viewers.size, ended: room.ended, category: room.category } });
});

// ---------- livekit token ----------
app.get('/api/token', auth, async (req, res) => {
  const roomId = String(req.query.room || '');
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({ error: 'not_found' });
  if (room.ended) return res.status(410).json({ error: 'ended' });
  if (!LK_KEY || !LK_SECRET || !LK_URL) return res.status(503).json({ error: 'video_not_configured' });
  const isHost = room.hostId === req.user.id;
  const at = new AccessToken(LK_KEY, LK_SECRET, { identity: req.user.id, name: req.user.name, ttl: '2h' });
  at.addGrant({ roomJoin: true, room: roomId, canPublish: isHost, canSubscribe: true, canPublishData: true });
  const token = await at.toJwt();
  res.json({ token, url: LK_URL, isHost });
});

app.get('/api/config', (req, res) => res.json({ livekit: Boolean(LK_KEY && LK_SECRET && LK_URL) }));

// ---------- static ----------
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---------- viewer presence over ws ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const roomSockets = new Map(); // roomId -> Set<ws>

function broadcast(roomId) {
  const set = roomSockets.get(roomId);
  if (!set) return;
  const room = rooms.get(roomId);
  const payload = JSON.stringify({ type: 'viewers', roomId, count: room ? room.viewers.size : 0, ended: room ? room.ended : true });
  for (const ws of set) { try { ws.send(payload); } catch {} }
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://x');
  const roomId = url.searchParams.get('room');
  const token = url.searchParams.get('token');
  const uid = tokens.get(token);
  if (!roomId || !rooms.has(roomId)) { ws.close(); return; }
  const room = rooms.get(roomId);
  if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Set());
  roomSockets.get(roomId).add(ws);
  if (uid) room.viewers.add(uid);
  broadcast(roomId);
  ws.on('close', () => {
    roomSockets.get(roomId)?.delete(ws);
    if (uid) {
      // only drop the viewer if no other socket for the same user remains
      const stillHere = [...(roomSockets.get(roomId) || [])].some(s => s._uid === uid);
      if (!stillHere) room.viewers.delete(uid);
    }
    broadcast(roomId);
  });
  ws._uid = uid;
});

server.listen(PORT, () => console.log('alhawa on ' + PORT + ' livekit=' + Boolean(LK_KEY)));
