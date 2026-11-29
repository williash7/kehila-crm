// יומן קשר — מדבר עם ה-Worker (kehila-crm-api), לא עם סקריפט הגיליון.
// הטוקן נשמר רק בדפדפן הזה ואף פעם לא מוצג על המסך.
// כתובת הסקריפט של הגיליון וכל נתון כספי לעולם לא נשלחים לשרת.
import { contactPhone } from './contactPhone';

const URL_KEY = 'kehilaApi.url';
const TOKEN_KEY = 'kehilaApi.token';
const LAST_SYNC_KEY = 'kehilaApi.lastSync';

export const DEFAULT_KESHER_API_URL = 'https://kehila-crm-api.chabadbaaliya-afula.workers.dev';

export interface KesherEntry {
  id: string; contact_key: string; kind: 'message' | 'skip' | 'note';
  text: string; bot: string; created_at: string;
}

export interface ContactSyncRow {
  name: string;
  phone: string;
  lang: string;
}

export const kesherConfigured = () => !!(localStorage.getItem(URL_KEY) && localStorage.getItem(TOKEN_KEY));
export function saveKesherConfig(url: string, token: string) {
  localStorage.setItem(URL_KEY, url.trim().replace(/\/$/, ''));
  localStorage.setItem(TOKEN_KEY, token.trim());
}
export function clearKesherConfig() {
  localStorage.removeItem(URL_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LAST_SYNC_KEY);
}
export function savedKesherUrl(): string {
  return localStorage.getItem(URL_KEY) || DEFAULT_KESHER_API_URL;
}

export interface LastSync {
  at: number;
  count: number;
}
export function readLastSync(): LastSync | null {
  try {
    const s = JSON.parse(localStorage.getItem(LAST_SYNC_KEY) || '');
    if (s && typeof s.at === 'number' && typeof s.count === 'number') return s;
  } catch { /* אין עדיין */ }
  return null;
}
function writeLastSync(count: number) {
  localStorage.setItem(LAST_SYNC_KEY, JSON.stringify({ at: Date.now(), count }));
}

/**
 * בונה את רשימת האנשים לשרת: רק שם, טלפון ושפה.
 * שדות כספיים, כתובות, הערות וכתובת הגיליון נזרקים במפורש ולא נכנסים לתוצאה.
 */
export function collectContactsForSync(
  donors: Record<string, any> = {},
  crm: Record<string, any> = {},
  langs: Record<string, string> = {},
): ContactSyncRow[] {
  const names = new Set([...Object.keys(donors || {}), ...Object.keys(crm || {})]);
  const out: ContactSyncRow[] = [];
  for (const raw of names) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const personCrm = crm[raw] || crm[name] || {};
    const personDonor = donors[raw] || donors[name] || {};
    const lang = String(
      langs[name] || langs[raw] || personCrm.lang || personCrm.customFields?.['שפה'] || '',
    ).trim();
    out.push({
      name,
      phone: contactPhone(personCrm, personDonor) || '',
      lang,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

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

/** שולח לשרת רק שם, טלפון ושפה — שום נתון כספי ושום כתובת גיליון. */
export async function syncContactsToWorker(contacts: ContactSyncRow[]) {
  const safe = contacts.map(c => ({ name: c.name, phone: c.phone || '', lang: c.lang || '' }));
  const result = await call('/admin/contacts', { method: 'PUT', body: JSON.stringify({ contacts: safe }) });
  writeLastSync(safe.length);
  return result;
}
