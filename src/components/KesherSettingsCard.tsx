import React, { useState } from 'react';
import { useAppStore } from '../store/AppContext';
import { loadLangs } from '../lib/hkBroadcast';
import {
  kesherConfigured, saveKesherConfig, clearKesherConfig, savedKesherUrl,
  collectContactsForSync, syncContactsToWorker,
  collectDonationsForSync, syncDonationsToWorker,
  readLastSync, DEFAULT_KESHER_API_URL,
} from '../lib/kesherApi';

/** חיבור חד-פעמי לשרת יומן הקשר, וסנכרון אנשים ותרומות (לקריאה בלבד לבוטים). */
export function KesherSettingsCard() {
  const { donors, crm, donations } = useAppStore();
  const [on, setOn] = useState(kesherConfigured());
  const [url, setUrl] = useState(savedKesherUrl() || DEFAULT_KESHER_API_URL);
  const [tok, setTok] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const last = readLastSync();

  const syncNow = async () => {
    setBusy(true);
    setMsg('');
    try {
      const people = collectContactsForSync(donors, crm, loadLangs());
      const gifts = collectDonationsForSync(donations || []);
      const r = await syncContactsToWorker(people);
      const d = await syncDonationsToWorker(gifts);
      setMsg(
        'הרשימה עודכנה בשרת (' +
        (r.count ?? people.length) + ' אנשים, ' +
        (d.count ?? gifts.length) + ' תרומות). כתובת הגיליון לא נשלחה.',
      );
    } catch (e: any) {
      setMsg('הסנכרון נכשל: ' + (e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    if (!url.trim() || !tok.trim()) { setMsg('חסרים כתובת או טוקן'); return; }
    saveKesherConfig(url, tok);
    setTok('');
    setOn(true);
    await syncNow();
  };

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6] space-y-3">
      <h3 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A]">יומן קשר</h3>
      <p className="text-sm text-gray-600 leading-relaxed">
        כאן מחברים פעם אחת את האפליקציה לשרת, ומעדכנים בו את רשימת האנשים ועותק התרומות לקריאה.
        הבוטים יכולים לקרוא, לא לאשר ולא לשנות. כתובת הגיליון לא יוצאת מכאן.
      </p>
      {!on ? (
        <div className="space-y-2">
          <input className="border rounded-xl p-2 w-full text-sm" placeholder="כתובת השרת" value={url} onChange={e => setUrl(e.target.value)} dir="ltr" />
          <input className="border rounded-xl p-2 w-full text-sm" type="password" placeholder="טוקן מנהל" value={tok} onChange={e => setTok(e.target.value)} dir="ltr" autoComplete="off" />
          <button type="button" className="bg-[#0D1B2A] text-white rounded-xl px-4 py-2 text-sm" onClick={connect} disabled={busy}>
            {busy ? 'מחבר…' : 'חבר וסנכרן'}
          </button>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="text-gray-600">✓ מחובר לשרת</div>
          {last && <div className="text-xs text-gray-400">סנכרון אחרון: {new Date(last.at).toLocaleString('he-IL')} · {last.count} אנשים{typeof last.donations === 'number' ? ` · ${last.donations} תרומות` : ''}</div>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="bg-[#0D1B2A] text-white rounded-xl px-4 py-2" onClick={syncNow} disabled={busy}>
              {busy ? 'מסנכרן…' : 'סנכרן עכשיו'}
            </button>
            <button type="button" className="border rounded-xl px-4 py-2 text-gray-600" onClick={() => { clearKesherConfig(); setOn(false); setMsg('החיבור נותק במכשיר הזה'); }}>
              ניתוק
            </button>
          </div>
        </div>
      )}
      {msg && <div className="text-sm text-gray-700">{msg}</div>}
    </div>
  );
}
