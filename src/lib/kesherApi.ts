// יומן קשר — מדבר עם ה-Worker (kehila-crm-api), לא עם סקריפט הגיליון.
// הטוקן נשמר רק בדפדפן הזה ואף פעם לא מוצג על המסך.
// כתובת הסקריפט של הגיליון לעולם לא נשלחת לשרת.
// עותק תרומות לקריאה בלבד מסונכרן במפורש (בלי כתובת גיליון).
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
  donations?: number;
}
export function readLastSync(): LastSync | null {
  try {
    const s = JSON.parse(localStorage.getItem(LAST_SYNC_KEY) || '');
    if (s && typeof s.at === 'number' && typeof s.count === 'number') return s as LastSync;
  } catch { /* אין עדיין */ }
  return null;
}
function writeLastSync(count: number, donations?: number) {
  const row: LastSync = { at: Date.now(), count };
  if (typeof donations === 'number') row.donations = donations;
  localStorage.setItem(LAST_SYNC_KEY, JSON.stringify(row));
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

/** שולח לשרת רק שם, טלפון ושפה — בלי כתובת גיליון. התרומות נשלחות ב-syncDonationsToWorker. */
export async function syncContactsToWorker(contacts: ContactSyncRow[]) {
  const safe = contacts.map(c => ({ name: c.name, phone: c.phone || '', lang: c.lang || '' }));
  const result = await call('/admin/contacts', { method: 'PUT', body: JSON.stringify({ contacts: safe }) });
  writeLastSync(safe.length);
  return result;
}

export type DonationMethod = 'cash' | 'bit' | 'paybox' | 'transfer' | 'other';

export interface PendingDonation {
  id: string;
  contact: string;
  amount: number;
  currency: string;
  method: DonationMethod;
  date: string;
  note: string;
  bot: string;
  status: 'pending' | 'approved' | 'rejected';
  proposed_at: string;
}

export const DONATION_METHOD_LABEL: Record<DonationMethod, string> = {
  cash: 'מזומן',
  bit: 'ביט',
  paybox: 'פייבוקס',
  transfer: 'העברה בנקאית',
  other: 'אחר',
};

/** תווית אפיק גבייה כמו בטופס התרומה בגיליון (בלי אימוג׳י). */
export function donationMethodForSheet(method: string): string {
  if (method === 'cash') return 'מזומן';
  if (method === 'bit' || method === 'paybox') return 'ביט/פייבוקס';
  if (method === 'transfer') return 'העברה בנקאית';
  return 'אחר';
}

/** תאריך לגיליון בפורמט שהטופס משתמש בו (DD/MM/YYYY). */
export function donationDateForSheet(date?: string): string {
  const raw = String(date || '').trim();
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  const dmy = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const y = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
    return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${y}`;
  }
  if (raw) return raw;
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/**
 * ממיר הצעת בוט לרשומת תרומה לגיליון — רק השדות שהטופס עצמו שולח.
 * כתובת הסקריפט לא נכללת כאן; השליחה לגיליון נעשית ב-addDonationQueued הקיים.
 */
export function pendingToSheetDonation(p: PendingDonation): {
  name: string; amount: number; date: string; method: string; notes: string; purpose: string; reqId: string;
} {
  const currency = (p.currency || 'ILS').toUpperCase();
  const currencyBit = currency && currency !== 'ILS' && currency !== 'NIS' && currency !== '₪'
    ? ` (${currency})` : '';
  const fromBot = p.bot ? `נרשם על ידי הבוט ${p.bot}.` : '';
  const notes = [fromBot, p.note || '', currencyBit.trim()].filter(Boolean).join(' ').trim();
  return {
    name: String(p.contact || '').trim(),
    amount: Number(p.amount),
    date: donationDateForSheet(p.date),
    method: donationMethodForSheet(p.method),
    notes,
    purpose: '',
    reqId: String(p.id || '').slice(0, 100),
  };
}


/** A supplier transaction number is distinct from a card approval number. */
export function donationTransactionId(value: unknown): string {
  const raw = String(value || '').trim();
  return raw.match(/^ned:tx:(\d+)$/)?.[1]
    || raw.match(/(?:עסקת נדרים|מספר עסקה|NEDARIM[- ]TX|transaction[_ ]id)\s*[:#]?\s*(\d{6,})/i)?.[1] || '';
}

export function matchPendingDonation(
  proposal: PendingDonation, rows: Array<Record<string, any>>, aliases: Record<string,string> = {},
): { exact?: Record<string, any>; possible: Array<Record<string, any>> } {
  const currency = String(proposal.currency || 'ILS').toUpperCase();
  if (!['ILS','NIS','₪'].includes(currency)) return { possible: [] };
  const date = proposal.date ? donationDateForSheet(proposal.date) : '';
  if (!date || !/^\d{2}\/\d{2}\/\d{4}$/.test(date)) return { possible: [] };
  const normalize = (s: unknown) => String(s || '').toLowerCase().replace(/['"׳״.,-]/g, ' ').trim().split(/\s+/).sort().join(' ');
  const aliasMap = new Map(Object.entries(aliases).map(([a,b]) => [normalize(a),normalize(b)]));
  const canonical = (s: unknown) => {
    let key = normalize(s); const seen = new Set<string>();
    while (aliasMap.has(key) && !seen.has(key)) { seen.add(key); key = aliasMap.get(key)!; }
    return key;
  };
  const tx = donationTransactionId(proposal.note) || donationTransactionId(proposal.id);
  const candidates = rows.filter(d => d && !['failed','future','cancelled','נכשל','עתידי','בוטל'].includes(String(d.status || ''))
    && d.date && donationDateForSheet(d.date) === date && Number(d.amount) === Number(proposal.amount));
  const exact = tx ? candidates.find(d => (donationTransactionId(d.id) || donationTransactionId(d.notes)) === tx) : undefined;
  const possible = candidates.filter(d => canonical(d.name || d.contact) === canonical(proposal.contact)
    && (!tx || !(donationTransactionId(d.id) || donationTransactionId(d.notes)) || (donationTransactionId(d.id) || donationTransactionId(d.notes)) === tx));
  return { exact, possible };
}

export async function fetchPendingDonations(): Promise<PendingDonation[]> {
  return (await call('/donations/pending')).donations || [];
}

export async function decidePendingDonation(id: string, decision: 'approve' | 'reject', sheetId?: string) {
  const body = sheetId ? { sheet_id: sheetId } : {};
  return call('/donations/pending/' + encodeURIComponent(id) + '/' + decision, {
    method: 'POST', body: JSON.stringify(body),
  });
}

export interface DonationSyncRow {
  id: string;
  contact: string;
  amount: number;
  date: string;
  method: string;
  purpose: string;
  status: string;
  notes: string;
}

/**
 * בונה עותק תרומות לשרת — רק שדות שמופיעים בדוח.
 * כתובת הסקריפט וכל שדה זר (למשל gsUrl) נזרקים במפורש.
 */
export function collectDonationsForSync(donations: Array<Record<string, any> | undefined> = []): DonationSyncRow[] {
  const out: DonationSyncRow[] = [];
  (donations || []).forEach((d, i) => {
    if (!d) return;
    const contact = String(d.name || d.contact || '').trim();
    const amount = Number(d.amount);
    if (!contact || !Number.isFinite(amount)) return;
    out.push({
      id: String(d.id || `${contact}|${d.date || ''}|${amount}|${i}`).slice(0, 200),
      contact,
      amount,
      date: String(d.date || ''),
      method: String(d.method || ''),
      purpose: String(d.purpose || ''),
      status: String(d.status || ''),
      notes: String(d.notes || ''),
    });
  });
  return out;
}

/** שולח לשרת עותק תרומות לקריאה בלבד — בלי כתובת גיליון. */
export async function syncDonationsToWorker(donations: DonationSyncRow[]) {
  const safe = donations.map(d => ({
    id: d.id, contact: d.contact, amount: d.amount, date: d.date || '',
    method: d.method || '', purpose: d.purpose || '', status: d.status || '', notes: d.notes || '',
  }));
  const result = await call('/admin/donations', { method: 'PUT', body: JSON.stringify({ donations: safe }) });
  const prev = readLastSync();
  writeLastSync(prev ? prev.count : 0, safe.length);
  return result;
}
