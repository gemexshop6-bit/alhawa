const acct = 'becfc0e7d649c082633f0a6796c54fb8';
const r = await fetch('/api/v4/accounts/' + acct + '/storage/kv/namespaces', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: 'alhawa-kv' })
});
const j = await r.json();
return JSON.stringify({ status: r.status, id: j.result && j.result.id });
