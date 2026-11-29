// kehila-crm-api — שלב 1. אין כאן שום גישה לכסף ולא לכתובת סקריפט הגיליון.
const ALLOWED_ORIGIN = 'https://williash7.github.io';
const MAX_TEXT = 4000;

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

    if (url.pathname === '/health') return reply({ ok: true, stage: 1 });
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
      return reply({ error: 'not found' }, 404);
    } catch (e) {
      return reply({ error: 'bad request' }, 400);
    }
  },
};
