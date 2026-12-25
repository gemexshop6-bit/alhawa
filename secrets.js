const acct = 'becfc0e7d649c082633f0a6796c54fb8';
const items = [
  ['LK_URL', 'wss://alhawa-0gvzcrpi.livekit.cloud'],
  ['LK_API_KEY', 'API9y238GL4hQcp'],
  ['LK_API_SECRET', '8oe5Ahu9URCxOv2ka6Xh355rUCrj5J1GW9SuRedN6FeB']
];
const out = [];
for (const it of items) {
  const r = await fetch('/api/v4/accounts/' + acct + '/workers/scripts/alhawa/secrets', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: it[0], text: it[1], type: 'secret_text' })
  });
  out.push(it[0] + ':' + r.status);
}
return out.join(' | ');
