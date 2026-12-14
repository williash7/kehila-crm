import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/AppContext';
import { addDonationQueued } from '../lib/api';
import {
  kesherConfigured, fetchPendingDonations, decidePendingDonation,
  pendingToSheetDonation, DONATION_METHOD_LABEL, PendingDonation, matchPendingDonation, donationTransactionId,
} from '../lib/kesherApi';

/** תרומות שהבוטים הציעו — אשר מאשר או דוחה. הכתיבה לגיליון רק מכאן, אחרי אישור. */
export function PendingDonationsCard() {
  const { refresh, donations, nameMerges, tasksReady } = useAppStore();
  const [on] = useState(kesherConfigured());
  const [list, setList] = useState<PendingDonation[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string>('');
  const [msg, setMsg] = useState('');

  const load = () => {
    if (!kesherConfigured()) return;
    setErr('');
    fetchPendingDonations().then(setList).catch(e => setErr(e.message));
  };

  useEffect(() => { if (on) load(); }, [on]);

  // Close only proposals carrying an explicit, matching provider transaction.
  // A name/amount/date resemblance alone cannot identify two separate gifts.
  useEffect(() => {
    if (!tasksReady || !list || busy) return;
    const item = list.find(p => !!matchPendingDonation(p, donations, nameMerges).exact?.id);
    if (!item) return;
    const existing = matchPendingDonation(item, donations, nameMerges).exact!;
    let active = true;
    decidePendingDonation(item.id, 'approve', String(existing.id))
      .then(() => { if (active) setList(prev => (prev || []).filter(x => x.id !== item.id)); })
      .catch(e => { if (active) setErr('לא ניתן לשייך הצעה לרישום הקיים: ' + e.message); });
    return () => { active = false; };
  }, [list, tasksReady, donations, nameMerges, busy]);

  if (!on) return null;

  const approve = async (item: PendingDonation, forceSeparate = false) => {
    if (!tasksReady) return;
    const match = matchPendingDonation(item, donations, nameMerges);
    if (match.exact) { await linkExisting(item, String(match.exact.id)); return; }
    if (match.possible.length && !forceSeparate) return;
    if (!item.date || /אין תאריך מקור/i.test(item.note || '')) { setMsg('חסר תאריך עסקה מאומת. יש לברר לפני הוספה.'); return; }
    if (/לפי האתר|כרטיס אשראי\s*\/\s*קישור ישיר/i.test(item.note || '')) { setMsg('רישום מהאתר ללא אסמכתת עסקה אינו הוכחת תשלום; יש לברר מול המייל.'); return; }
    if (!['ILS','NIS','₪'].includes(String(item.currency || 'ILS').toUpperCase())) { setMsg('מטבע זר: יש לבדוק את הזיכוי בשקלים לפני רישום.'); return; }
    if (/הבטחה|התחייבות|לא שולם/i.test(item.note || '')) { setMsg('הבטחת תרומה אינה הכנסה.'); return; }
    if (item.method === 'bit' || item.method === 'paybox') { setMsg('יש להבדיל בין ביט אישי לבין תשלום באתר. ביט אישי יש להזין ידנית כמזומן שנלקח כמשכורת; עסקת אתר תיקלט מהמייל.'); return; }
    if (donationTransactionId(item.note) || donationTransactionId(item.id)) { setMsg('עסקת נדרים: יש לקלוט דרך המייל המאומת, לא ליצור רישום ידני כפול.'); return; }
    setBusy(item.id);
    setMsg('');
    try {
      const payload = pendingToSheetDonation(item);
      if (!payload.name || !payload.amount) throw new Error('חסרים שם או סכום');
      const outcome = await addDonationQueued(payload);
      if (outcome.status === 'failed') throw new Error(outcome.error || 'השמירה בגיליון נכשלה');
      const sheetId = outcome.status === 'saved' ? String(outcome.res?.id || '') : '';
      await decidePendingDonation(item.id, 'approve', sheetId || undefined);
      setMsg(outcome.status === 'queued'
        ? 'אושר. התרומה ממתינה לשליחה לגיליון (תראו זאת בראש המסך).'
        : 'אושר ונרשם בגיליון.');
      await refresh();
      load();
    } catch (e: any) {
      setMsg('האישור נכשל: ' + (e?.message || e) + ' — התרומה לא סומנה כמאושרת.');
    } finally {
      setBusy('');
    }
  };

  const linkExisting = async (item: PendingDonation, sheetId: string) => {
    if (!sheetId || !tasksReady) return;
    setBusy(item.id); setMsg('');
    try { await decidePendingDonation(item.id, 'approve', sheetId); setList(prev => (prev || []).filter(x => x.id !== item.id)); setMsg('ההצעה שויכה לרישום הקיים, ללא הוספת תרומה.'); }
    catch (e: any) { setMsg('השיוך נכשל: ' + e.message); }
    finally { setBusy(''); }
  };

  const reject = async (item: PendingDonation) => {
    setBusy(item.id);
    setMsg('');
    try {
      await decidePendingDonation(item.id, 'reject');
      setMsg('נדחה. לא נרשם בגיליון.');
      load();
    } catch (e: any) {
      setMsg('הדחייה נכשלה: ' + (e?.message || e));
    } finally {
      setBusy('');
    }
  };

  const items = list || [];
  if (list && items.length === 0 && !err && !msg) return null;

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6] space-y-3">
      <h3 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A]">תרומות ממתינות לאישור</h3>
      <p className="text-xs text-gray-500">הבוטים רק מציעים. שום תרומה לא נכנסת לדוחות עד שתלחצו «אשר».</p>
      {err && <div className="text-sm text-red-600">לא הצלחתי לטעון ({err})</div>}
      {msg && <div className="text-sm text-gray-700">{msg}</div>}
      <div className="space-y-2">
        {items.map(item => { const match = matchPendingDonation(item, donations, nameMerges); const candidate = match.exact || (match.possible.length === 1 ? match.possible[0] : undefined); return (
          <div key={item.id} className="bg-[#FAF6EE] rounded-xl p-3 border border-[#EDE6D6]">
            <div className="font-bold text-[#0D1B2A]">{item.contact}</div>
            <div className="text-sm text-gray-700 mt-0.5">
              {item.amount} {['ILS','NIS','₪',''].includes(String(item.currency || '').toUpperCase()) ? '₪' : item.currency}
              {' · '}{DONATION_METHOD_LABEL[item.method] || item.method}
              {item.date ? ` · ${item.date}` : ''}
            </div>
            {item.note && <div className="text-sm text-gray-600 whitespace-pre-wrap mt-1">{item.note}</div>}
            <div className="text-[11px] text-gray-400 mt-1">מ־{item.bot} · {new Date(item.proposed_at).toLocaleString('he-IL')}</div>
            {tasksReady && (match.exact || match.possible.length > 0) && <div className="text-xs text-amber-800 mt-2"> {match.exact ? 'מספר עסקה תואם לרישום קיים' : 'חשד לכפילות: שם, תאריך וסכום תואמים; ייתכן שזו עסקה נפרדת.'} {candidate && <div>{candidate.name} · {candidate.method} · {candidate.date}</div>}</div>}
            <div className="flex gap-2 mt-3 flex-wrap">
              {tasksReady && candidate?.id && <button type="button" disabled={!!busy} onClick={() => linkExisting(item, String(candidate.id))} className="border rounded-xl px-4 py-2 text-sm font-bold">כבר רשום — שייך לקיים</button>}
              <button type="button" disabled={!!busy || !tasksReady || !!match.exact} onClick={() => { if (match.possible.length && !window.confirm('לאשר כתרומה נפרדת למרות החשד לכפילות?')) return; void approve(item, !!match.possible.length); }}
                className="bg-[#0D1B2A] text-[#C9A84C] rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50">
                {busy === item.id ? 'עובד…' : match.possible.length ? 'אשר כתרומה נפרדת' : 'אשר'}
              </button>
              <button type="button" disabled={!!busy} onClick={() => reject(item)}
                className="border border-[#EDE6D6] rounded-xl px-4 py-2 text-sm text-gray-700 disabled:opacity-50">
                דחה
              </button>
            </div>
          </div>
        ); })}
      </div>
    </div>
  );
}
