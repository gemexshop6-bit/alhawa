// على الهوا — Deno Deploy entry (same API as server.js)
import { AccessToken } from "npm:livekit-server-sdk@2";

const LK_URL = Deno.env.get("LK_URL") ?? "";
const LK_KEY = Deno.env.get("LK_API_KEY") ?? "";
const LK_SECRET = Deno.env.get("LK_API_SECRET") ?? "";

type User = { id: string; name: string; coins: number; banned: boolean };
type Room = { id: string; title: string; hostId: string; hostName: string; category: string; ended: boolean; viewers: Set<string>; sockets: Set<WebSocket> };

const users = new Map<string, User>();
const tokens = new Map<string, string>();
const rooms = new Map<string, Room>();

const uid = (n = 8) => crypto.randomUUID().replace(/-/g, "").slice(0, n);
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
const pub = (u: User) => ({ id: u.id, name: u.name, coins: u.coins, banned: u.banned });

function currentUser(req: Request): User | null {
  const t = (req.headers.get("authorization") || "").replace("Bearer ", "").trim();
  const id = tokens.get(t);
  if (!id) return null;
  const u = users.get(id);
  return u && !u.banned ? u : null;
}

function broadcast(room: Room) {
  const msg = JSON.stringify({ type: "viewers", roomId: room.id, count: room.viewers.size, ended: room.ended });
  for (const ws of room.sockets) { try { ws.send(msg); } catch { /* closed */ } }
}

async function handleApi(req: Request, url: URL): Promise<Response | null> {
  const p = url.pathname;

  if (p === "/api/login" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const name = String(body?.name || "").trim().slice(0, 24);
    if (name.length < 2) return json({ error: "name_required" }, 400);
    let user = [...users.values()].find(u => u.name === name);
    if (!user) { user = { id: uid(), name, coins: 100, banned: false }; users.set(user.id, user); }
    if (user.banned) return json({ error: "banned" }, 403);
    const t = crypto.randomUUID().replace(/-/g, "");
    tokens.set(t, user.id);
    return json({ token: t, user: pub(user) });
  }

  if (p === "/api/config") return json({ livekit: Boolean(LK_KEY && LK_SECRET && LK_URL) });

  if (p === "/api/rooms" && req.method === "GET") {
    const list = [...rooms.values()].filter(r => !r.ended).map(r => ({ id: r.id, title: r.title, hostName: r.hostName, viewers: r.viewers.size, category: r.category }));
    return json({ rooms: list });
  }

  if (p === "/api/rooms" && req.method === "POST") {
    const u = currentUser(req); if (!u) return json({ error: "unauthorized" }, 401);
    const body = await req.json().catch(() => ({}));
    const id = uid(6);
    const room: Room = { id, title: String(body?.title || "").trim().slice(0, 60) || ("بث " + u.name), hostId: u.id, hostName: u.name, category: "عام", ended: false, viewers: new Set(), sockets: new Set() };
    rooms.set(id, room);
    return json({ room: { id, title: room.title, hostName: room.hostName, viewers: 0, category: room.category } });
  }

  const m = p.match(/^\/api\/rooms\/([a-z0-9]+)(\/end)?$/);
  if (m) {
    const room = rooms.get(m[1]);
    if (!room) return json({ error: "not_found" }, 404);
    if (m[2] && req.method === "POST") {
      const u = currentUser(req); if (!u) return json({ error: "unauthorized" }, 401);
      if (room.hostId !== u.id) return json({ error: "not_host" }, 403);
      room.ended = true; broadcast(room);
      return json({ ok: true });
    }
    if (req.method === "GET") return json({ room: { id: room.id, title: room.title, hostName: room.hostName, viewers: room.viewers.size, ended: room.ended, category: room.category } });
  }

  if (p === "/api/token") {
    const u = currentUser(req); if (!u) return json({ error: "unauthorized" }, 401);
    const room = rooms.get(url.searchParams.get("room") || "");
    if (!room) return json({ error: "not_found" }, 404);
    if (room.ended) return json({ error: "ended" }, 410);
    if (!LK_KEY || !LK_SECRET || !LK_URL) return json({ error: "video_not_configured" }, 503);
    const isHost = room.hostId === u.id;
    const at = new AccessToken(LK_KEY, LK_SECRET, { identity: u.id, name: u.name, ttl: "2h" });
    at.addGrant({ roomJoin: true, room: room.id, canPublish: isHost, canSubscribe: true, canPublishData: true });
    return json({ token: await at.toJwt(), url: LK_URL, isHost });
  }

  if (p === "/ws") {
    const room = rooms.get(url.searchParams.get("room") || "");
    if (!room) return new Response("no room", { status: 404 });
    const viewerId = tokens.get(url.searchParams.get("token") || "");
    const { socket, response } = Deno.upgradeWebSocket(req);
    socket.onopen = () => {
      room.sockets.add(socket);
      if (viewerId) room.viewers.add(viewerId);
      broadcast(room);
    };
    socket.onclose = () => {
      room.sockets.delete(socket);
      if (viewerId) {
        const stillHere = [...room.sockets].some(() => false);
        if (!stillHere) room.viewers.delete(viewerId);
      }
      broadcast(room);
    };
    return response;
  }

  return null;
}

const types: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", woff2: "font/woff2", png: "image/png", svg: "image/svg+xml" };

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/") || url.pathname === "/ws") {
    const r = await handleApi(req, url);
    if (r) return r;
  }
  let file = url.pathname === "/" ? "/index.html" : url.pathname;
  try {
    const data = await Deno.readFile("./public" + file);
    const ext = file.split(".").pop() || "";
    return new Response(data, { headers: { "content-type": types[ext] || "application/octet-stream", "cache-control": "no-cache" } });
  } catch {
    try {
      const data = await Deno.readFile("./public/index.html");
      return new Response(data, { headers: { "content-type": types.html } });
    } catch { return new Response("not found", { status: 404 }); }
  }
});
