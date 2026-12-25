const r = await (await fetch('/api/rooms')).json();
const first = r.rooms[0];
let msgs = null;
if (first) {
  msgs = await (await fetch('/api/rooms/' + first.id + '/messages')).json();
}
return JSON.stringify({ rooms: r.rooms, msgs: msgs });
