// יומן קשר — שלב 1. מדבר עם ה-Worker (kehila-crm-api), לא עם סקריפט הגיליון.
// הטוקן נשמר רק בדפדפן הזה ואף פעם לא מוצג על המסך.
const URL_KEY = 'kehilaApi.url';
const TOKEN_KEY = 'kehilaApi.token';

export interface KesherEntry {
  id: string; contact_key: string; kind: 'message' | 'skip' | 'note';
  text: string; bot: string; created_at: string;
}

export const kesherConfigured = () => !!(localStorage.getItem(URL_KEY) && localStorage.getItem(TOKEN_KEY));
export function saveKesherConfig(url: string, token: string) {
  localStorage.setItem(URL_KEY, url.trim().replace(/\/$/, ''));
  localStorage.setItem(TOKEN_KEY, token.trim());
}
export function clearKesherConfig() { localStorage.removeItem(URL_KEY); localStorage.removeItem(TOKEN_KEY); }

async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(localStorage.getItem(URL_KEY) + path, {
    ...init,
    headers: { ...(init.headers || {}), authorization: 'Bearer ' + localStorage.getItem(TOKEN_KEY), 'content-type': 'application/json' },
  });
  if (!r.ok) throw new Error('שגיאה ' + r.status);
  return r.json();
}

export async function fetchKesherLog(contact: string): Promise<KesherEntry[]> {
  return (await call('/kesher?contact=' + encodeURIComponent(contact))).log;
}

/** שולח לשרת רק שם, טלפון ושפה — שום נתון כספי. */
export async function syncContactsToWorker(contacts: { name: string; phone?: string; lang?: string }[]) {
  return call('/admin/contacts', { method: 'PUT', body: JSON.stringify({ contacts }) });
}
