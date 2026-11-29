import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/AppContext';
import { loadLangs } from '../lib/hkBroadcast';
import { kesherConfigured, collectContactsForSync, syncContactsToWorker } from '../lib/kesherApi';

/** אם כבר יש חיבור — מעדכן את רשימת האנשים בשרת אחרי טעינת האפליקציה. בלי חיבור לא עושה כלום. */
export function KesherSyncAgent() {
  const { loading, donors, crm } = useAppStore();
  const ran = useRef(false);

  useEffect(() => {
    if (loading || ran.current || !kesherConfigured()) return;
    if (!donors && !crm) return;
    ran.current = true;
    const list = collectContactsForSync(donors, crm, loadLangs());
    syncContactsToWorker(list).catch(() => { /* הכשל יוצג בכרטיס ההגדרות אם ילחצו ידנית */ });
  }, [loading, donors, crm]);

  return null;
}
