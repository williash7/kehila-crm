// kehila-crm-api — אין כאן כתובת סקריפט הגיליון. עותק תרומות לקריאה בלבד מסונכרן מהאפליקציה.
const ALLOWED_ORIGIN = 'https://williash7.github.io';
const MAX_TEXT = 4000;
const METHODS = ['cash', 'bit', 'paybox', 'transfer', 'other'];

// Explicit provider transaction IDs only. Identical names/amounts are not proof.
function providerTransaction(value) {
  const s = String(value || '');
  return s.match(/^ned:tx:(\d+)$/)?.[1] || s.match(/(?:עסקת נדרים|מספר עסקה|NEDARIM[- ]TX|transaction[_ ]id)\s*[:#]?\s*(\d{6,})/i)?.[1] || '';
}
const dateKey = (v) => {
  const s = String(v || '').trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/) || s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (!m) return '';
  return m[1].length === 4 ? m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0') : m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
};

const json = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), {
  status: s, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function auth(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '');
  if (!m) return null;
  const h = await sha256(m[1]);
  if (env.ADMIN_TOKEN_HASH && h === env.ADMIN_TOKEN_HASH) return { admin: true, bot: 'admin', scopes: ['*'] };
  const r = await env.DB.prepare('SELECT bot, scopes FROM bot_tokens WHERE token_hash=? AND active=1').bind(h).first();
  return r ? { admin: false, bot: r.bot, scopes: r.scopes.split(',') } : null;
}
const can = (a, s) => a.scopes.includes('*') || a.scopes.includes(s);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('origin');
    const cors = origin === ALLOWED_ORIGIN ? {
      'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', vary: 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (o, s) => json(o, s, cors);

    if (url.pathname === '/health') return reply({ ok: true, stage: 2 });
    const a = await auth(req, env);
    if (!a) return reply({ error: 'unauthorized' }, 401);
    const p = url.pathname;

    try {
      // ── בוטים: קריאת אנשי קשר (שם, טלפון, שפה בלבד — בלי כסף)
      if (p === '/contacts' && req.method === 'GET') {
        if (!can(a, 'contacts:read')) return reply({ error: 'forbidden' }, 403);
        const q = (url.searchParams.get('q') || '').trim();
        const lim = Math.min(Number(url.searchParams.get('limit')) || 200, 1000);
        const off = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
        const st = q
          ? env.DB.prepare('SELECT key,name,phone,lang FROM contacts WHERE name LIKE ? OR phone LIKE ? ORDER BY name LIMIT ? OFFSET ?').bind('%' + q + '%', '%' + q + '%', lim, off)
          : env.DB.prepare('SELECT key,name,phone,lang FROM contacts ORDER BY name LIMIT ? OFFSET ?').bind(lim, off);
        return reply({ contacts: (await st.all()).results });
      }
      // ── בוטים: כתיבה ליומן קשר
      if (p === '/kesher' && req.method === 'POST') {
        if (!can(a, 'kesher:write')) return reply({ error: 'forbidden' }, 403);
        const b = await req.json();
        const kind = String(b.kind || '');
        if (!['message', 'skip', 'note'].includes(kind)) return reply({ error: 'kind must be message|skip|note' }, 400);
        const key = String(b.contact || '').trim();
        if (!key) return reply({ error: 'contact required' }, 400);
        const c = await env.DB.prepare('SELECT 1 FROM contacts WHERE key=?').bind(key).first();
        if (!c) return reply({ error: 'unknown contact' }, 404);
        const text = String(b.text || '').slice(0, MAX_TEXT);
        const id = String(b.id || crypto.randomUUID()).slice(0, 100);
        const r = await env.DB.prepare('INSERT OR IGNORE INTO kesher_log(id,contact_key,kind,text,bot,created_at) VALUES(?,?,?,?,?,?)')
          .bind(id, key, kind, text, a.bot, new Date().toISOString()).run();
        return reply({ ok: true, id, duplicate: r.meta.changes === 0 });
      }
      // ── מנהל (האפליקציה/אשר): קריאת יומן לכרטיס האדם
      if (p === '/kesher' && req.method === 'GET') {
        if (!can(a, 'kesher:read')) return reply({ error: 'forbidden' }, 403);
        const key = url.searchParams.get('contact');
        const st = key
          ? env.DB.prepare('SELECT id,contact_key,kind,text,bot,created_at FROM kesher_log WHERE contact_key=? ORDER BY created_at DESC LIMIT 200').bind(key)
          : env.DB.prepare('SELECT id,contact_key,kind,text,bot,created_at FROM kesher_log ORDER BY created_at DESC LIMIT 500');
        return reply({ log: (await st.all()).results });
      }
      // ── מנהל: סנכרון אנשי קשר מהאפליקציה (שם/טלפון/שפה בלבד)
      if (p === '/admin/contacts' && req.method === 'PUT') {
        if (!can(a, 'contacts:sync')) return reply({ error: 'forbidden' }, 403);
        const b = await req.json();
        const list = Array.isArray(b.contacts) ? b.contacts : [];
        const now = new Date().toISOString();
        const stmts = list.filter(c => c && c.name).map(c => env.DB.prepare(
          'INSERT INTO contacts(key,name,phone,lang,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name,phone=excluded.phone,lang=excluded.lang,updated_at=excluded.updated_at')
          .bind(String(c.name), String(c.name), String(c.phone || ''), String(c.lang || ''), now));
        for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
        return reply({ ok: true, count: stmts.length });
      }

      // ── בוטים: הצעת תרומה ממתינה. אין אישור כאן, ואין כתיבה לגיליון.
      if (p === '/donations/pending' && req.method === 'POST') {
        if (!can(a, 'donations:propose')) return reply({ error: 'forbidden' }, 403);
        const b = await req.json();
        const contact = String(b.contact || '').trim();
        const amount = Number(b.amount);
        const method = String(b.method || '').trim();
        if (!contact) return reply({ error: 'contact required' }, 400);
        if (!Number.isFinite(amount) || amount <= 0) return reply({ error: 'amount must be a positive number' }, 400);
        if (amount > 1e7) return reply({ error: 'amount too large' }, 400);
        if (!METHODS.includes(method)) return reply({ error: 'method must be cash|bit|paybox|transfer|other' }, 400);
        const currency = String(b.currency || 'ILS').trim().slice(0, 8) || 'ILS';
        const date = String(b.date || '').trim().slice(0, 40);
        const note = String(b.note || '').slice(0, MAX_TEXT);
        let id = String(b.id || crypto.randomUUID()).slice(0, 100);
        const tx = providerTransaction(note) || providerTransaction(id);
        if (tx) id = 'ned:tx:' + tx;
        if (tx && ['ILS','NIS','₪'].includes(currency.toUpperCase()) && dateKey(date)) {
          const candidates = (await env.DB.prepare("SELECT id,amount,date,status,notes FROM donations WHERE amount=? AND (id=? OR notes LIKE ?)").bind(amount,'ned:tx:'+tx,'%'+tx+'%').all()).results || [];
          const existing = candidates.find(d => (providerTransaction(d.id) || providerTransaction(d.notes)) === tx && dateKey(d.date) === dateKey(date)
            && !['failed','future','cancelled','נכשל','עתידי','בוטל'].includes(d.status));
          if (existing) return reply({ ok:true, id, duplicate:true, existing:existing.id });
          const proposals = (await env.DB.prepare("SELECT id,date,note FROM donation_proposals WHERE amount=? AND (id=? OR note LIKE ?)").bind(amount,'ned:tx:'+tx,'%'+tx+'%').all()).results || [];
          const previous = proposals.find(d => (providerTransaction(d.id) || providerTransaction(d.note)) === tx && dateKey(d.date) === dateKey(date));
          if (previous) return reply({ ok:true, id:previous.id, duplicate:true });
        }
        const now = new Date().toISOString();
        const r = await env.DB.prepare(
          'INSERT OR IGNORE INTO donation_proposals(id,contact_key,amount,currency,method,date,note,bot,status,proposed_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .bind(id, contact, amount, currency, method, date, note, a.bot, 'pending', now).run();
        return reply({ ok: true, id, duplicate: r.meta.changes === 0 });
      }
      // ── מנהל: רשימת הצעות ממתינות (לאחר אישור/דחייה הן יורדות מהרשימה)
      if (p === '/donations/pending' && req.method === 'GET') {
        if (!a.admin) return reply({ error: 'forbidden' }, 403);
        const st = env.DB.prepare(
          "SELECT id,contact_key AS contact,amount,currency,method,date,note,bot,status,proposed_at FROM donation_proposals WHERE status='pending' ORDER BY proposed_at DESC LIMIT 200");
        return reply({ donations: (await st.all()).results });
      }
      // ── מנהל בלבד: אשר / דחה. בוט לעולם לא יכול לשנות סטטוס.
      const dec = p.match(/^\/donations\/pending\/([^/]+)\/(approve|reject)$/);
      if (dec && req.method === 'POST') {
        if (!a.admin) return reply({ error: 'forbidden' }, 403);
        const id = decodeURIComponent(dec[1]);
        const status = dec[2] === 'approve' ? 'approved' : 'rejected';
        let sheetId = '';
        try { const b = await req.json(); sheetId = String(b.sheet_id || b.sheetId || '').slice(0, 120); } catch { /* גוף ריק תקין */ }
        const row = await env.DB.prepare('SELECT status FROM donation_proposals WHERE id=?').bind(id).first();
        if (!row) return reply({ error: 'not found' }, 404);
        if (row.status !== 'pending') return reply({ error: 'already decided', status: row.status }, 409);
        const now = new Date().toISOString();
        await env.DB.prepare('UPDATE donation_proposals SET status=?, decided_at=?, sheet_id=? WHERE id=? AND status=?')
          .bind(status, now, sheetId, id, 'pending').run();
        return reply({ ok: true, id, status });
      }


      // ── מנהל: סנכרון תרומות מהאפליקציה (עותק לקריאה בלבד; בלי כתובת גיליון)
      if (p === '/admin/donations' && req.method === 'PUT') {
        if (!a.admin) return reply({ error: 'forbidden' }, 403);
        const b = await req.json();
        const list = Array.isArray(b.donations) ? b.donations : [];
        if (list.length > 8000) return reply({ error: 'too many donations' }, 400);
        const now = new Date().toISOString();
        const rows = [];
        const seen = new Set();
        for (let i = 0; i < list.length; i++) {
          const d = list[i] || {};
          const contact = String(d.contact || d.name || '').trim();
          const amount = Number(d.amount);
          if (!contact || !Number.isFinite(amount)) continue;
          let id = String(d.id || (contact + '|' + String(d.date || '') + '|' + amount + '|' + i)).slice(0, 200);
          if (seen.has(id)) id = id + '#' + i;
          seen.add(id);
          rows.push({
            id,
            contact,
            amount,
            date: String(d.date || '').slice(0, 40),
            method: String(d.method || '').slice(0, 80),
            purpose: String(d.purpose || '').slice(0, 200),
            status: String(d.status || '').slice(0, 80),
            notes: String(d.notes || '').slice(0, MAX_TEXT),
          });
        }
        await env.DB.prepare('DELETE FROM donations').run();
        const stmts = rows.map(d => env.DB.prepare(
          'INSERT INTO donations(id,contact_key,amount,date,method,purpose,status,notes,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
          .bind(d.id, d.contact, d.amount, d.date, d.method, d.purpose, d.status, d.notes, now));
        for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40));
        return reply({ ok: true, count: rows.length });
      }

      // ── בוטים: קריאת תרומות (לקריאה בלבד). אין כתיבה ואין אישור מכאן.
      if (p === '/donations' && req.method === 'GET') {
        if (!can(a, 'donations:read')) return reply({ error: 'forbidden' }, 403);
        const contact = (url.searchParams.get('contact') || '').trim();
        if (contact) {
          const st = env.DB.prepare(
            'SELECT id,contact_key AS contact,amount,date,method,purpose,status,notes FROM donations WHERE contact_key=? ORDER BY date DESC, id DESC LIMIT 500')
            .bind(contact);
          const donations = (await st.all()).results || [];
          const tot = await env.DB.prepare(
            'SELECT COALESCE(SUM(amount),0) AS total, COUNT(*) AS count, MAX(date) AS last_date FROM donations WHERE contact_key=?')
            .bind(contact).first();
          return reply({
            contact,
            total: Number(tot && tot.total) || 0,
            count: Number(tot && tot.count) || 0,
            last_date: (tot && tot.last_date) || '',
            donations,
          });
        }
        const totals = (await env.DB.prepare(
          'SELECT contact_key AS contact, COALESCE(SUM(amount),0) AS total, COUNT(*) AS count, MAX(date) AS last_date FROM donations GROUP BY contact_key ORDER BY contact_key LIMIT 2000'
        ).all()).results || [];
        return reply({ totals });
      }

      return reply({ error: 'not found' }, 404);
    } catch (e) {
      return reply({ error: 'bad request' }, 400);
    }
  },
};
