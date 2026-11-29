import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/AppContext';
import { loadLangs } from '../lib/hkBroadcast';
import {
  kesherConfigured, collectContactsForSync, syncContactsToWorker,
  collectDonationsForSync, syncDonationsToWorker,
} from '../lib/kesherApi';

/** אם כבר יש חיבור — מעדכן בשרת את רשימת האנשים ועותק התרומות (לקריאה בלבד). בלי חיבור לא עושה כלום. */
export function KesherSyncAgent() {
  const { loading, donors, crm, donations } = useAppStore();
  const ran = useRef(false);

  useEffect(() => {
    if (loading || ran.current || !kesherConfigured()) return;
    if (!donors && !crm && !donations) return;
    ran.current = true;
    const people = collectContactsForSync(donors, crm, loadLangs());
    const gifts = collectDonationsForSync(donations || []);
    syncContactsToWorker(people)
      .then(() => syncDonationsToWorker(gifts))
      .catch(() => { /* הכשל יוצג בכרטיס ההגדרות אם ילחצו ידנית */ });
  }, [loading, donors, crm, donations]);

  return null;
}
