import React, { useEffect, useState } from 'react';
import { useAppStore } from '../store/AppContext';
import { loadLangs } from '../lib/hkBroadcast';
import {
  fetchKesherLog, kesherConfigured, saveKesherConfig, savedKesherUrl,
  collectContactsForSync, syncContactsToWorker, KesherEntry,
} from '../lib/kesherApi';

const KIND: Record<string, string> = { message: '✉️ הודעה', skip: '⏭️ דילוג', note: '📝 הערה' };

/** יומן קשר בכרטיס האדם. לא מוצג כלל עד שמחברים (כך שום דבר לא משתנה למי שלא חיבר). */
export function KesherLogCard({ name }: { name: string }) {
  const { donors, crm } = useAppStore();
  const [on, setOn] = useState(kesherConfigured());
  const [log, setLog] = useState<KesherEntry[] | null>(null);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState(savedKesherUrl());
  const [tok, setTok] = useState('');
  const [form, setForm] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');

  const syncPeople = () => {
    const list = collectContactsForSync(donors, crm, loadLangs());
    return syncContactsToWorker(list)
      .then(r => setSyncMsg('רשימת האנשים עודכנה בשרת (' + (r.count ?? list.length) + ')'))
      .catch(e => setSyncMsg('הסנכרון נכשל: ' + e.message));
  };

  useEffect(() => {
    if (!on) return;
    setErr('');
    fetchKesherLog(name).then(setLog).catch(e => setErr(e.message));
  }, [on, name]);

  if (!on) {
    return (
      <div className="mb-5 text-xs text-gray-500">
        {!form ? <button type="button" onClick={() => setForm(true)} className="underline">חיבור יומן קשר</button> : (
          <div className="bg-white rounded-2xl p-4 shadow-sm space-y-2">
            <div className="text-sm text-gray-600">הדביקו את כתובת השרת ואת טוקן המנהל. נשלחים לשרת רק שם, טלפון ושפה — בלי כסף.</div>
            <input className="border rounded p-2 w-full" placeholder="כתובת השרת" value={url} onChange={e => setUrl(e.target.value)} dir="ltr" />
            <input className="border rounded p-2 w-full" type="password" placeholder="טוקן" value={tok} onChange={e => setTok(e.target.value)} dir="ltr" autoComplete="off" />
            <button type="button" className="bg-[#0D1B2A] text-white rounded px-3 py-1" onClick={() => {
              saveKesherConfig(url, tok);
              setTok('');
              setOn(true);
              syncPeople();
            }}>חבר וסנכרן אנשים</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm mb-5">
      <h3 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] mb-3">יומן קשר</h3>
      {err && <div className="text-sm text-red-600">לא הצלחתי לטעון ({err})</div>}
      {log && log.length === 0 && <div className="text-sm text-gray-500">אין עדיין רישומים</div>}
      <div className="space-y-2">
        {(log || []).map(e => (
          <div key={e.id} className="bg-[#FAF6EE] rounded-xl p-3 border border-[#EDE6D6] text-sm">
            <div className="text-xs text-gray-500">{KIND[e.kind]} · {e.bot} · {new Date(e.created_at).toLocaleString('he-IL')}</div>
            {e.text && <div className="whitespace-pre-wrap mt-1">{e.text}</div>}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-gray-500">
        <button type="button" className="underline" onClick={() => { setSyncMsg('מסנכרן…'); syncPeople(); }}>סנכרן רשימת אנשים</button>
        {syncMsg && <span>{syncMsg}</span>}
      </div>
    </div>
  );
}
