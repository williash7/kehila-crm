import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/AppContext';
import { addDonationQueued } from '../lib/api';
import {
  kesherConfigured, fetchPendingDonations, decidePendingDonation,
  pendingToSheetDonation, DONATION_METHOD_LABEL, PendingDonation,
} from '../lib/kesherApi';

/** תרומות שהבוטים הציעו — אשר מאשר או דוחה. הכתיבה לגיליון רק מכאן, אחרי אישור. */
export function PendingDonationsCard() {
  const { refresh } = useAppStore();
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

  if (!on) return null;

  const approve = async (item: PendingDonation) => {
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
        {items.map(item => (
          <div key={item.id} className="bg-[#FAF6EE] rounded-xl p-3 border border-[#EDE6D6]">
            <div className="font-bold text-[#0D1B2A]">{item.contact}</div>
            <div className="text-sm text-gray-700 mt-0.5">
              ₪{item.amount}{item.currency && item.currency !== 'ILS' && item.currency !== 'NIS' ? ` (${item.currency})` : ''}
              {' · '}{DONATION_METHOD_LABEL[item.method] || item.method}
              {item.date ? ` · ${item.date}` : ''}
            </div>
            {item.note && <div className="text-sm text-gray-600 whitespace-pre-wrap mt-1">{item.note}</div>}
            <div className="text-[11px] text-gray-400 mt-1">מ־{item.bot} · {new Date(item.proposed_at).toLocaleString('he-IL')}</div>
            <div className="flex gap-2 mt-3">
              <button type="button" disabled={!!busy} onClick={() => approve(item)}
                className="bg-[#0D1B2A] text-[#C9A84C] rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50">
                {busy === item.id ? 'עובד…' : 'אשר'}
              </button>
              <button type="button" disabled={!!busy} onClick={() => reject(item)}
                className="border border-[#EDE6D6] rounded-xl px-4 py-2 text-sm text-gray-700 disabled:opacity-50">
                דחה
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
