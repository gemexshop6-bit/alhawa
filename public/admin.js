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
let key = localStorage.getItem('alhawa_admin') || '';
let data = null;

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', 'x-admin-key': key, ...(opts.headers || {}) } });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || res.status);
  return d;
}

let toastTimer = null;
function toast(m) {
  const t = $('#admToast');
  if (!t) return;
  t.textContent = m;
  t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = 'none'; }, 2600);
}
/* the panel is read by the owner, not by a developer: every message he can see is Arabic */
const ERRS = {
  unauthorized: 'كلمة السر غلط أو الجلسة انتهت', '401': 'كلمة السر غلط أو الجلسة انتهت',
  not_enough: 'العملية مش مسموحة', insufficient: 'العملية مش مسموحة',
  not_found: 'مش لاقي الحاجة المطلوبة — حدّث الصفحة', bad_status: 'حالة غير معروفة',
  server_error: 'في مشكلة في السيرفر — جرّب تاني', storage_busy: 'الخدمة مشغولة دلوقتي — جرّب كمان شوية',
  unknown_admin_route: 'العملية دي مش متاحة', empty: 'مفيش بيانات', name_required: 'اكتب الاسم الأول',
  rate_limited: 'كترت المحاولات — استنى شوية'
};
function errText(e) {
  const m = e && e.message ? e.message : '';
  return ERRS[m] || 'حصل خطأ — جرّب تاني';
}
async function run(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); }
  catch (e) { toast(errText(e)); }
}

function showPanel(on) {
  $('#panel').classList.toggle('hidden', !on);
  $('#loginBox').classList.toggle('hidden', on);
}

async function load() {
  try {
    data = await api('/api/admin/overview');
  } catch (e) {
    showPanel(false);
    const msg = $('#loginMsg');
    if (key && e.message !== 'unauthorized' && e.message !== '401') {
      if (msg) { msg.textContent = 'مش قادر أوصل للسيرفر — اتأكد من النت واضغط «تحديث»'; msg.style.display = 'block'; }
      return;
    }
    if (key) { $('#pass').value = ''; }
    if (msg && key) { msg.textContent = 'كلمة السر غلط'; msg.style.display = 'block'; }
    return;
  }
  showPanel(true);
  if ($('#loginMsg')) $('#loginMsg').style.display = 'none';
  try { render(); } catch (err) { /* a rendering slip must never bounce the owner back to the password box */ }
}

let lastPendingCount = null;
function render() {
  const { users, rooms, orders, settings, gifts, packages } = data;
  $('#kUsers').textContent = users.length;
  $('#kRooms').textContent = rooms.length;
  $('#kOrders').textContent = orders.filter(o => o.status === 'pending').length;
  $('#kCoins').textContent = users.reduce((a, u) => a + (u.coins || 0), 0);

  const pendingOrders = orders.filter(o => o.status === 'pending');
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('alhawa_seen_orders') || '[]'); } catch {}
  const freshIds = pendingOrders.filter(o => seen.indexOf(o.id) < 0).map(o => o.id);
  if ($('#ordersBadge')) {
    $('#ordersBadge').textContent = pendingOrders.length;
    $('#ordersBadge').hidden = pendingOrders.length === 0;
  }
  if ($('#ordersNote')) $('#ordersNote').hidden = freshIds.length === 0;
  if (lastPendingCount !== null && pendingOrders.length > lastPendingCount) toast('في ' + pendingOrders.length + ' طلب شحن مستني المراجعة');
  lastPendingCount = pendingOrders.length;
  document.title = (pendingOrders.length ? '(' + pendingOrders.length + ') ' : '') + 'لوحة الإدارة · على الهوا';

  $('#orders').innerHTML = orders.length ? orders.map(o => `<div class="li${freshIds.indexOf(o.id) > -1 ? ' neword' : ''}" data-ordrow="${o.id}">
    ${freshIds.indexOf(o.id) > -1 ? '<span class="tag2 newtag">جديد</span>' : ''}
    ${o.shot ? `<div class="shotwrap"><img class="shot" src="${o.shot}" data-big="${o.id}" alt="إيصال الدفع"><b>إيصال</b></div>` : `<div class="shotwrap"><div class="shot empty">مفيش صورة</div></div>`}
    <div class="grow"><div class="t1">${esc(o.userName || '')} · ${o.coins} كوين · ${o.egp} ج.م</div>
      <div class="t2">من ${esc(o.sender || '')} · ${fmtTime(o.at)}</div></div>
    <div class="tag2 ${o.status === 'approved' ? 'app' : o.status === 'rejected' ? 'rej' : ''}">${o.status === 'approved' ? 'مقبول' : o.status === 'rejected' ? 'مرفوض' : 'مستني'}</div>
    ${o.status === 'pending' ? `<button class="b ok" data-approve="${o.id}" data-user="${o.userId}">قبول</button>
    <button class="b no" data-reject="${o.id}" data-user="${o.userId}">رفض</button>` : ''}
  </div>`).join('') : '<div class="t2">مفيش طلبات</div>';

  $('#users').innerHTML = users.map(u => `<div class="li">
    <div class="grow"><div class="t1">${esc(u.name)} ${u.banned ? '<span class="tag2 rej">محظور</span>' : ''} ${u.warns ? `<span class="tag2">إنذار ${u.warns}</span>` : ''}</div>
      <div class="t2">${esc(u.id)}</div></div>
    <input class="num" type="number" value="${u.coins}" data-coins="${u.id}" title="زيادة الكوينز من هنا بتطلع فلوس من غير شحن مقبول">
    <button class="b" data-savecoins="${u.id}" title="تحذير: ده بيغيّر رصيد حقيقي">حفظ</button>
    <button class="b warn" data-warn="${u.id}">إنذار</button>
    <button class="b ${u.verified ? 'ok' : ''}" data-verify="${u.id}" data-val="${u.verified ? '0' : '1'}">${u.verified ? 'موثّق' : 'توثيق'}</button>
    <select class="num" data-role="${u.id}" style="width:104px"><option value="viewer"${(!u.role || u.role === 'viewer') ? ' selected' : ''}>مشاهد</option><option value="moderator"${u.role === 'moderator' ? ' selected' : ''}>مشرف</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>إدارة</option></select>
    <button class="b ${u.banned ? 'ok' : 'no'}" data-ban="${u.id}" data-val="${u.banned ? '0' : '1'}">${u.banned ? 'فك الحظر' : 'حظر'}</button>
    <button class="b no" data-del="${u.id}" data-name="${esc(u.name)}">مسح</button>
  </div>`).join('');

  $('#tGifts').classList.toggle('on', !!settings.giftsDisabled);
  $('#tChat').classList.toggle('on', !!settings.chatLocked);
  $('#testViewers').value = (typeof settings.testViewers === 'number') ? settings.testViewers : '';
  $('#splitPct').value = settings.earningsSplit;
  $('#coinEgp').value = settings.coinEgp;
  $('#minWithdraw').value = settings.minWithdraw;
  if ($('#promoPrice')) $('#promoPrice').value = settings.promoPrice ?? 100;
  if ($('#promoMinutes')) $('#promoMinutes').value = settings.promoMinutes ?? 30;
  if ($('#superChatMin')) $('#superChatMin').value = settings.superChatMin ?? 10;
  if ($('#clipDailyLimit')) $('#clipDailyLimit').value = settings.clipDailyLimit ?? 1000;
  if ($('#clipMaxMb')) $('#clipMaxMb').value = settings.clipMaxMb ?? 20;
  if ($('#referralReward')) $('#referralReward').value = settings.referralReward ?? 50;
  if ($('#prize1')) {
    const pr = Array.isArray(settings.tournamentPrizes) ? settings.tournamentPrizes : [500, 300, 200];
    $('#prize1').value = pr[0] ?? 500; $('#prize2').value = pr[1] ?? 300; $('#prize3').value = pr[2] ?? 200;
  }
  if ($('#tTournament')) $('#tTournament').classList.toggle('on', settings.tournamentOn !== false);
  loadAdminClips();
  const dblLeft = settings.doubleUntil && settings.doubleUntil > Date.now() ? Math.ceil((settings.doubleUntil - Date.now()) / 60000) : 0;
  $('#doubleState').textContent = dblLeft ? ('شغالة دلوقتي · باقي ' + dblLeft + ' دقيقة') : 'مقفولة';

  $('#rooms').innerHTML = rooms.length ? rooms.map(r => `<div class="li">
    <div class="grow"><div class="t1">${esc(r.title)}</div><div class="t2">${esc(r.hostName)} · ${r.viewers} مشاهد ${r.chatLocked ? '· الشات مقفول' : ''} ${r.giftsDisabled ? '· الهدايا مقفولة' : ''}</div></div>
    <button class="b ${r.chatLocked ? 'ok' : ''}" data-lockchat="${r.id}" data-val="${r.chatLocked ? '0' : '1'}">${r.chatLocked ? 'فتح الشات' : 'قفل الشات'}</button>
    <button class="b ${r.giftsDisabled ? 'ok' : ''}" data-lockgifts="${r.id}" data-val="${r.giftsDisabled ? '0' : '1'}">${r.giftsDisabled ? 'فتح الهدايا' : 'قفل الهدايا'}</button>
    <button class="b no" data-end="${r.id}">إنهاء البث</button>
  </div>`).join('') : '<div class="t2">مفيش بث شغال</div>';

  $('#giftPrices').innerHTML = gifts.map(g => `<div class="li"><div class="grow"><div class="t1">${esc(g.name)}</div><div class="t2">${esc(g.id)}</div></div>
    <input class="num" type="number" value="${g.price}" data-gprice="${g.id}"><span class="t2">كوين</span></div>`).join('');

  $('#pkgPrices').innerHTML = packages.map(p => `<div class="li"><div class="grow"><div class="t1">${p.coins} كوين</div><div class="t2">${esc(p.id)}</div></div>
    <input class="num" type="number" value="${p.coins}" data-pcoins="${p.id}">
    <input class="num" type="number" value="${p.egp}" data-pegp="${p.id}"><span class="t2">جنيه</span></div>`).join('');

  const markSeen = (ids) => {
    try {
      const cur = JSON.parse(localStorage.getItem('alhawa_seen_orders') || '[]');
      const next = cur.concat(ids).filter((v, i, a) => a.indexOf(v) === i).slice(-200);
      localStorage.setItem('alhawa_seen_orders', JSON.stringify(next));
    } catch {}
  };
  if (freshIds.length) $$('[data-ordrow]').forEach(el => el.addEventListener('click', () => markSeen([el.dataset.ordrow]), { once: true }));
  $$('[data-approve]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/order', { method: 'POST', body: JSON.stringify({ orderId: b.dataset.approve, userId: b.dataset.user, action: 'approve' }) }); await load(); }, 'اتقبل الطلب'));
  $$('[data-reject]').forEach(b => b.onclick = () => { if (!confirm('رفض طلب الشحن؟')) return; run(async () => { await api('/api/admin/order', { method: 'POST', body: JSON.stringify({ orderId: b.dataset.reject, userId: b.dataset.user, action: 'reject' }) }); await load(); }, 'اترفض الطلب'); });
  $$('[data-savecoins]').forEach(b => b.onclick = () => {
    const v = Number(document.querySelector(`[data-coins="${b.dataset.savecoins}"]`).value);
    if (!confirm('تغيير رصيد الكوينز يدويًا معناه فلوس بتتخلق من غير شحن مقبول. متأكد؟')) return;
    if (!confirm('تغيير رصيد المستخدم لـ ' + v + ' كوين؟ (بيستبدل الرصيد الحالي)')) return;
    run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: b.dataset.savecoins, coins: v }) }); await load(); }, 'اتحفظ الرصيد');
  });
  $$('[data-role]').forEach(sel => sel.onchange = () => run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: sel.dataset.role, role: sel.value }) }); }, 'اتغير الدور'));
  $$('[data-verify]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: b.dataset.verify, verified: b.dataset.val === '1' }) }); await load(); }, b.dataset.val === '1' ? 'اتوثّق الحساب' : 'اتشال التوثيق'));
  $$('[data-warn]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: b.dataset.warn, warn: true }) }); await load(); }, 'اتسجل إنذار'));
  $$('[data-del]').forEach(b => b.onclick = () => { if (!confirm('مسح الحساب «' + b.dataset.name + '» نهائي؟')) return; run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: b.dataset.del, action: 'delete' }) }); await load(); }, 'اتمسح الحساب'); });
  $$('[data-ban]').forEach(b => b.onclick = () => { if (!confirm(b.dataset.val === '1' ? 'حظر المستخدم؟' : 'فك الحظر؟')) return; run(async () => { await api('/api/admin/user', { method: 'POST', body: JSON.stringify({ id: b.dataset.ban, banned: b.dataset.val === '1' }) }); await load(); }, b.dataset.val === '1' ? 'اتحظر' : 'اتفك الحظر'); });
  $$('[data-end]').forEach(b => b.onclick = () => { if (!confirm('إنهاء البث؟ هيقفل على المشاهدين.')) return; run(async () => { await api('/api/admin/room', { method: 'POST', body: JSON.stringify({ id: b.dataset.end, action: 'end' }) }); await load(); }, 'اتنهى البث'); });
  $$('[data-lockchat]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/room', { method: 'POST', body: JSON.stringify({ id: b.dataset.lockchat, action: 'lockChat', value: b.dataset.val === '1' }) }); await load(); }, b.dataset.val === '1' ? 'اتقفل الشات' : 'اتفتح الشات'));
  $$('[data-lockgifts]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/room', { method: 'POST', body: JSON.stringify({ id: b.dataset.lockgifts, action: 'lockGifts', value: b.dataset.val === '1' }) }); await load(); }, b.dataset.val === '1' ? 'اتقفلت الهدايا' : 'اتفتحت الهدايا'));
  function loadMoney() {
    api('/api/admin/money').then(d => {
      const egp = n => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if ($('#moneyBox')) $('#moneyBox').innerHTML = `
        <div class="li"><div class="grow"><div class="t1">المتاح للمنصة</div><div class="t2">دخل − حصة المذيعين − المسحوب</div></div><div class="tag2 app">${egp(d.available)} ج.م</div></div>
        <div class="li"><div class="grow"><div class="t1">إجمالي الدخل</div><div class="t2">هدايا + سوبر شات + دخول مدفوع + ترويج</div></div><div class="tag2">${egp(d.gross)} ج.م</div></div>
        <div class="li"><div class="grow"><div class="t1">حصة المذيعين</div><div class="t2">اللي اتقفل عليهم من كل حركة</div></div><div class="tag2">${egp(d.hostShare)} ج.م</div></div>
        <div class="li"><div class="grow"><div class="t1">حصة المنصة</div><div class="t2">قبل أي سحب</div></div><div class="tag2">${egp(d.platformShare)} ج.م</div></div>
        <div class="li"><div class="grow"><div class="t1">اتسحب فعلاً</div><div class="t2">طلبات اتعلّمت «اتحوّل»</div></div><div class="tag2 rej">${egp(d.paidOut)} ج.م</div></div>
        <div class="li"><div class="grow"><div class="t1">مستني تحويل</div><div class="t2">${d.waitingCount || 0} طلب قيد المراجعة/الموافقة</div></div><div class="tag2">${egp(d.waitingOut)} ج.م</div></div>`;
      if ($('#moneyLedger')) {
        const kind = { gift: 'هدية', superchat: 'سوبر شات', entry: 'دخول مدفوع', promo: 'ترويج', payout: 'تحويل لمذيع',
          gift_p: 'هدية', superchat_p: 'سوبر شات', entry_p: 'دخول مدفوع', referral: 'إحالة', demo: 'حركة' };
        const rows = d.ledger || [];
        $('#moneyLedger').innerHTML = rows.length ? rows.map(x => `<div class="li">
          <div class="grow"><div class="t1">${kind[x.kind] || 'حركة'}${x.giftName && x.giftName !== (kind[x.kind] || '') ? ' · ' + esc(x.giftName) : ''}${x.userName ? ' · ' + esc(x.userName) : ''}</div>
          <div class="t2">${fmtTime(x.at)}${x.roomTitle ? ' · ' + esc(x.roomTitle) : ''}${x.vodafone ? ' · ' + esc(x.vodafone) : ''}</div></div>
          <div class="tag2 ${x.kind === 'payout' ? 'rej' : ''}">${x.kind === 'payout' ? '−' : '+'}${egp(x.kind === 'payout' ? x.amount : x.platformEgp)} ج.م</div>
        </div>`).join('') : '<div class="t2">مفيش حركات لسه</div>';
      }
    }).catch(() => { if ($('#moneyBox')) $('#moneyBox').innerHTML = '<div class="t2">مش قادر أجيب أرقام المنصة</div>'; });
  }
  loadMoney();

  api('/api/admin/overview').then(d => {
    const box = $('#demoTargets');
    if (!box) return;
    const users = d.users || [];
    const pick = users.find(u => u.name === 'احمد') || users[0];
    box.innerHTML = `<select id="demoUser" style="width:100%;height:38px;background:#151A23;color:#EAF0F8;border:1px solid #263040;border-radius:10px;padding:0 10px;font-family:inherit">` +
      users.map(u => `<option value="${u.id}" ${pick && u.id === pick.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('') + `</select>`;
  }).catch(() => {});

  if ($('#demoSeed')) $('#demoSeed').onclick = () => {
    const sel = $('#demoUser');
    if (!sel) return;
    if (!confirm('تشغيل بيانات تجريبية على حساب «' + sel.options[sel.selectedIndex].text + '»؟')) return;
    run(async () => {
      const r = await api('/api/admin/demo', { method: 'POST', body: JSON.stringify({ action: 'seed', userId: sel.value }) });
      if ($('#demoState')) $('#demoState').textContent = 'اتشغلت — أرباح المذيع ' + r.hostTotal.toFixed(2) + ' ج.م';
      loadMoney();
    }, 'اتشغلت البيانات التجريبية');
  };
  if ($('#demoClear')) $('#demoClear').onclick = () => {
    const sel = $('#demoUser');
    if (!sel) return;
    if (!confirm('مسح كل البيانات التجريبية من الحساب ده؟')) return;
    run(async () => {
      const r = await api('/api/admin/demo', { method: 'POST', body: JSON.stringify({ action: 'clear', userId: sel.value }) });
      if ($('#demoState')) $('#demoState').textContent = 'اتمسح ' + (r.removed || 0) + ' سطر';
      loadMoney();
    }, 'اتمسحت البيانات التجريبية');
  };

  api('/api/admin/withdrawals').then(d => {
    const st = { pending: 'قيد المراجعة', approved: 'اتوافق', rejected: 'مرفوض', paid: 'اتحوّل' };
    $('#withdrawals').innerHTML = d.withdrawals.length ? d.withdrawals.map(w => `<div class="li">
      <div class="grow"><div class="t1">${esc(w.userName)} · ${w.amount.toFixed(2)} ج.م</div>
        <div class="t2">${esc(w.vodafone)} · ${fmtTime(w.at)}</div></div>
      <div class="tag2 ${w.status === 'paid' ? 'app' : w.status === 'rejected' ? 'rej' : ''}">${st[w.status] || w.status}</div>
      ${w.status === 'pending' ? `<button class="b ok" data-wd="${w.id}" data-st="approved">موافقة</button><button class="b no" data-wd="${w.id}" data-st="rejected">رفض</button>` : ''}
      ${w.status === 'approved' ? `<button class="b ok" data-wd="${w.id}" data-st="paid">تم التحويل</button>` : ''}
      <button class="b no" data-rm="${w.id}">مسح الطلب</button>
    </div>`).join('') : '<div class="t2">مفيش طلبات سحب</div>';
    $$('[data-rm]').forEach(b => b.onclick = () => {
      if (!confirm('مسح طلب السحب ده نهائي من السجل؟')) return;
      run(async () => { await api('/api/admin/withdrawals', { method: 'POST', body: JSON.stringify({ id: b.dataset.rm, remove: true }) }); await load(); }, 'اتمسح الطلب');
    });
    $$('[data-wd]').forEach(b => b.onclick = () => {
      const label = b.dataset.st === 'paid' ? 'تأكيد إن التحويل اتعمل؟' : b.dataset.st === 'approved' ? 'موافقة على طلب السحب؟' : 'رفض طلب السحب؟';
      if (!confirm(label)) return;
      run(async () => { await api('/api/admin/withdrawals', { method: 'POST', body: JSON.stringify({ id: b.dataset.wd, status: b.dataset.st }) }); await load(); }, 'اتحدّث الطلب');
    });
  }).catch(() => {});
  api('/api/admin/errors').then(d => {
    if ($('#healthLine')) $('#healthLine').textContent = 'الموقع شغال — ' + (d.last24 || 0) + ' خطأ في آخر 24 ساعة';
    if ($('#healthSub')) $('#healthSub').textContent = 'آخر فحص: ' + fmtTime(Date.now());
    if ($('#errors')) {
      const list = d.errors || [];
      $('#errors').innerHTML = list.length ? list.slice(0, 12).map(e => `<div class="li"><div class="grow"><div class="t1">${esc(e.msg)}</div><div class="t2">${esc(e.kind)}${e.extra && e.extra.path ? ' · ' + esc(e.extra.path) : ''} · ${fmtTime(e.at)}</div></div></div>`).join('') : '<div class="t2">مفيش أخطاء مسجلة</div>';
    }
    if ($('#errClear')) $('#errClear').onclick = () => { if (!confirm('مسح كل الأخطاء المسجلة؟')) return; run(async () => { await api('/api/admin/errors', { method: 'POST', body: JSON.stringify({ clear: true }) }); await load(); }, 'اتمسحت الأخطاء'); };
  }).catch(() => {});
  if ($('#healthBtn')) $('#healthBtn').onclick = () => run(async () => { const h = await api('/api/health'); if ($('#healthLine')) $('#healthLine').textContent = h.ok ? ('الموقع شغال — الرد في ' + h.ms + ' مللي') : 'في مشكلة في الاتصال بقاعدة البيانات'; }, '');
  if ($('#backupBtn')) $('#backupBtn').onclick = () => run(async () => {
    const b = await api('/api/admin/backup');
    const blob = new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d2 = new Date();
    a.download = 'alhawa-backup-' + d2.getFullYear() + '-' + String(d2.getMonth() + 1).padStart(2, '0') + '-' + String(d2.getDate()).padStart(2, '0') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'نزلت النسخة');
  api('/api/admin/reports').then(d => {
    $('#reports').innerHTML = d.reports.length ? d.reports.map(r => `<div class="li">
      <div class="grow"><div class="t1">${esc(r.target || '')} · ${esc(r.reason || '')}</div>
      <div class="t2">من ${esc(r.by)} · ${fmtTime(r.at)}</div></div>
      <div class="tag2 ${r.status === 'open' ? '' : 'app'}">${r.status === 'open' ? 'مفتوح' : 'اتعالج'}</div>
      ${r.status === 'open' ? `<button class="b ok" data-rep="${r.id}">تم</button>` : ''}
      <button class="b no" data-reprm="${r.id}">مسح البلاغ</button>
    </div>`).join('') : '<div class="t2">مفيش بلاغات</div>';
    $$('[data-reprm]').forEach(b => b.onclick = () => { if (!confirm('مسح البلاغ نهائي من السجل؟')) return; run(async () => { await api('/api/admin/reports', { method: 'POST', body: JSON.stringify({ id: b.dataset.reprm, remove: true }) }); await load(); }, 'اتمسح البلاغ'); });
    $$('[data-rep]').forEach(b => b.onclick = () => run(async () => { await api('/api/admin/reports', { method: 'POST', body: JSON.stringify({ id: b.dataset.rep, status: 'resolved' }) }); await load(); }, 'اتقفل البلاغ'));
  }).catch(() => {});
  api('/api/admin/audit').then(d => {
    const map = {
      referral_redeem: 'استخدام كود إحالة', delete_message: 'مسح رسالة', mute: 'كتم مشاهد', unmute: 'فك الكتم',
      kick: 'طرد من البث', room_block: 'حجب مشاهد من روم', room_unblock: 'فك حجب مشاهد من روم',
      pin_message: 'تثبيت تعليق', unpin_message: 'فك تثبيت تعليق', lock_chat: 'قفل الشات', unlock_chat: 'فتح الشات',
      promote: 'ترويج بث', withdraw_remove: 'مسح طلب سحب', withdraw_approved: 'موافقة على طلب سحب',
      withdraw_rejected: 'رفض طلب سحب', withdraw_paid: 'تم تحويل طلب سحب', errors_clear: 'مسح سجل الأخطاء',
      backup_download: 'تنزيل نسخة احتياطية', report_remove: 'مسح بلاغ', report_resolved: 'معالجة بلاغ',
      report_open: 'فتح بلاغ', user_delete: 'مسح حساب', verify_user: 'توثيق حساب', unverify_user: 'فك توثيق حساب',
      ban: 'حظر حساب', unban: 'فك حظر حساب', warn: 'إنذار حساب', coins: 'تعديل رصيد حساب',
      topup_approve: 'قبول طلب شحن', topup_reject: 'رفض طلب شحن', clip_delete: 'مسح كليب',
      end_stream: 'إنهاء بث', room_delete: 'مسح بث', role: 'تغيير صلاحية', admin_login: 'دخول الإدارة'
    };
    const metaAr = { id: 'الحساب', roomId: 'الروم', coins: 'الكوينز', egp: 'بالجنيه', amount: 'المبلغ', minutes: 'الدقايق',
      sender: 'اللي حوّل', title: 'عنوان البث', orderId: 'الطلب', keys: 'عدد المفاتيح', code: 'الكود',
      reward: 'المكافأة', status: 'الحالة', banned: 'محظور', verified: 'موثّق', role: 'الصلاحية', value: 'القيمة' };
    const cleanVal = (k, v) => {
      if (v === true) return 'أيوه';
      if (v === false) return 'لأ';
      if (v === null || v === undefined || v === '') return '—';
      if (typeof v === 'number' && k === 'amount') return v + ' ج.م';
      return String(v);
    };
    const niceTarget = t => {
      if (!t) return '';
      return /^[0-9a-f]{6,}$/i.test(String(t)) ? 'حساب ' + String(t).slice(0, 6) : String(t);
    };
    $('#audit').innerHTML = d.audit.length ? d.audit.slice(0, 30).map(a => {
      const meta = a.meta ? Object.entries(a.meta).map(([k, v]) => (metaAr[k] || 'تفصيل') + ': ' + cleanVal(k, v)).join(' · ') : '';
      return `<div class="li">
      <div class="grow"><div class="t1">${map[a.action] || 'عملية إدارية'}${a.target ? ' · ' + esc(niceTarget(a.target)) : ''}</div>
      <div class="t2">${fmtTime(a.at)}${meta ? ' · ' + esc(meta) : ''}</div></div>
    </div>`;
    }).join('') : '<div class="t2">مفيش عمليات لسه</div>';
  }).catch(() => {});
  $$('[data-big]').forEach(img => img.onclick = () => { $('#bigShot').querySelector('img').src = img.src; $('#bigShot').style.display = 'grid'; });
}

$('#bigShot').onclick = () => $('#bigShot').style.display = 'none';
$('#tGifts').onclick = () => $('#tGifts').classList.toggle('on');
$('#tChat').onclick = () => $('#tChat').classList.toggle('on');
$('#saveSite').onclick = async () => {
  const tv = $('#testViewers').value.trim();
  const split = Number($('#splitPct').value), cegp = Number($('#coinEgp').value), minw = Number($('#minWithdraw').value);
  const dbl = $('#doubleMin').value.trim();
  const body = {
    giftsDisabled: $('#tGifts').classList.contains('on'),
    chatLocked: $('#tChat').classList.contains('on'),
    testViewers: tv === '' ? null : Math.max(0, Number(tv) || 0)
  };
  if (dbl !== '') body.doubleMinutes = Math.max(1, Number(dbl) || 1);
  if (!isNaN(split)) body.earningsSplit = split;
  if (!isNaN(cegp)) body.coinEgp = cegp;
  if (!isNaN(minw)) body.minWithdraw = minw;
  run(async () => { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) }); await load(); }, 'اتحفظت الإعدادات');
};
if ($('#saveFeatures')) $('#saveFeatures').onclick = async () => {
  const num = id => { const v = ($(id).value || '').trim(); return v === '' ? undefined : Number(v); };
  const body = {};
  const pp = num('#promoPrice'); if (!isNaN(pp) && pp !== undefined) body.promoPrice = pp;
  const pm = num('#promoMinutes'); if (!isNaN(pm) && pm !== undefined) body.promoMinutes = pm;
  const sc = num('#superChatMin'); if (!isNaN(sc) && sc !== undefined) body.superChatMin = sc;
  const cd = num('#clipDailyLimit'); if (!isNaN(cd) && cd !== undefined) body.clipDailyLimit = cd;
  const cm = num('#clipMaxMb'); if (!isNaN(cm) && cm !== undefined) body.clipMaxMb = cm;
  const rr = num('#referralReward'); if (!isNaN(rr) && rr !== undefined) body.referralReward = rr;
  const p1 = num('#prize1'), p2 = num('#prize2'), p3 = num('#prize3');
  if ([p1, p2, p3].every(x => !isNaN(x) && x !== undefined)) body.tournamentPrizes = [p1, p2, p3];
  if ($('#tTournament')) body.tournamentOn = $('#tTournament').classList.contains('on');
  run(async () => { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify(body) }); await load(); }, 'اتحفظت مميزات جديدة');
};
if ($('#tTournament')) $('#tTournament').onclick = () => $('#tTournament').classList.toggle('on');
async function loadAdminClips() {
  if (!$('#adminClips')) return;
  try {
    const { clips } = await api('/api/admin/clips');
    $('#adminClips').innerHTML = clips.length ? clips.map(c => `<div class="li">
      <div class="grow"><div class="t1">${esc(c.title)}</div><div class="t2">${esc(c.userName)} · ${(c.size / 1048576).toFixed(1)} ميجا · ${fmtTime(c.at)}</div></div>
      <a class="b" href="/clip/${c.id}" target="_blank" rel="noopener">فتح</a>
      <button class="b no" data-delclip="${c.id}">مسح</button></div>`).join('') : '<div class="t2">مفيش كليبس</div>';
    $$('[data-delclip]').forEach(b => b.onclick = () => {
      if (!confirm('مسح الكليب؟')) return;
      run(async () => { await api('/api/admin/clips', { method: 'POST', body: JSON.stringify({ id: b.dataset.delclip }) }); await loadAdminClips(); }, 'اتمسح الكليب');
    });
  } catch { $('#adminClips').innerHTML = '<div class="t2">مش قادر أجيب الكليبس</div>'; }
}

$('#stopDouble').onclick = () => run(async () => { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ doubleMinutes: null }) }); await load(); }, 'اتوقفت المضاعفة');
$('#saveGifts').onclick = async () => {
  const giftPrices = {};
  $$('[data-gprice]').forEach(i => giftPrices[i.dataset.gprice] = Math.max(1, Number(i.value) || 1));
  run(async () => { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ giftPrices }) }); await load(); }, 'اتحفظت أسعار الهدايا');
};
$('#savePkgs').onclick = async () => {
  const packages = {};
  $$('[data-pcoins]').forEach(i => { packages[i.dataset.pcoins] = { ...(packages[i.dataset.pcoins] || {}), coins: Math.max(1, Number(i.value) || 1) }; });
  $$('[data-pegp]').forEach(i => { packages[i.dataset.pegp] = { ...(packages[i.dataset.pegp] || {}), egp: Math.max(1, Number(i.value) || 1) }; });
  run(async () => { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ packages }) }); await load(); }, 'اتحفظت الباقات');
};
$('#enter').onclick = async () => {
  key = $('#pass').value.trim();
  localStorage.setItem('alhawa_admin', key);
  await load();
  if ($('#panel').classList.contains('hidden')) {
    $('#pass').value = ''; localStorage.removeItem('alhawa_admin');
    const msg = $('#loginMsg');
    if (msg) { msg.textContent = 'كلمة السر غلط'; msg.style.display = 'block'; }
  }
};
if ($('#setKey')) $('#setKey').onclick = () => {
  const nk = ($('#newKey').value || '').trim();
  if (nk.length < 12) return toast('كلمة السر لازم ١٢ حرف على الأقل');
  run(async () => {
    await api('/api/admin/setkey', { method: 'POST', body: JSON.stringify({ key: nk }) });
    key = nk;
    localStorage.setItem('alhawa_admin', key);
    $('#newKey').value = '';
  }, 'اتغيرت كلمة السر — القديمة بقت لاغية');
};
$('#refresh').onclick = load;
$('#pass').addEventListener('keydown', e => { if (e.key === 'Enter') $('#enter').click(); });
if (key) {
  load().then(() => { if ($('#panel').classList.contains('hidden')) setTimeout(() => load(), 700); });
} else showPanel(false);

/* keep the panel honest while the owner leaves it open: refresh quietly, never while typing */
setInterval(() => {
  if (document.hidden || !key) return;
  const a = document.activeElement;
  if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
  if (document.querySelector('.b.busy')) return;
  load().catch(() => {});
}, 45000);
