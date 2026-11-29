import { contactPhone } from '../lib/contactPhone';
import React, { useState, useMemo } from 'react';
import { EmptyState } from './EmptyState';
import { useAppStore } from '../store/AppContext';
import { RefreshCw, Search, HandCoins, AlertTriangle, ChevronDown, X, Mail, MessageSquare, Pencil, Check, User, Trash2, Plus } from 'lucide-react';
import { ChargeFailure, getHkStatus, sortHkList, countHkByStatus, openFailureFor, indexFailures, HK_STATUS_LABEL, HK_STATUS_COLOR, HkEntry, HkStatus } from '../lib/standingOrders';
import { parseDdMmYyyy } from '../lib/dateUtils';
import { ProfileModal } from './ProfileModal';
import { CancelHkDialog, ChangeHkAmountDialog, RenewHkDialog, EditHkDialog, CancelHkButton } from './CancelHkDialog';
import { AddHkDialog } from './AddHkDialog';
import { CampaignTag } from './CampaignTag';
import { FullScreenView } from './FullScreenView';
import { apiPost, explainApiError} from '../lib/api';
import { activeProjects } from '../lib/projects';
import { ThankYouLetterModal } from './ThankYouLetterModal';
import { PaymentLedgerView } from './PaymentLedgerView';
import { Donation } from '../types';
import { CASH_DESTINATION_OPTIONS, cashDestinationLabel, cleanPaymentMethod, isCashPaymentMethod } from '../lib/cashDonations';
import { compareListValues, ListSortControl, usePersistentListSort } from './ListSortControl';
import { OpenTargetProps } from '../lib/openTarget';
import { ExportButton } from './ExportButton';
import { DONATION_COLUMNS, STANDING_ORDER_COLUMNS } from '../lib/exportRows';
import { ManualFailureDialog } from './ManualFailureDialog';
import { HkWhatsAppModal } from './HkWhatsAppModal';
import { InstallmentsModal } from './InstallmentsModal';
import { buildRecipients, type BroadcastKind } from '../lib/hkBroadcast';
import { PendingDonationsCard } from './PendingDonationsCard';

type MainTab = 'donations' | 'hk' | 'errors' | 'payments';

const EDIT_METHODS = ['🔗 קישור ישיר', '💵 מזומן', '🏦 העברה בנקאית', '📱 ביט/פייבוקס', '🔄 הוראת קבע', '🌐 אתר תרומות'];
type DonationEditFields = Omit<Partial<Donation>, 'amount'> & { amount?: number | string };

export function DonationsTab({ onAddDonation, openTarget, onOpenTargetConsumed }: {
  onAddDonation: () => void;
} & OpenTargetProps) {
  const { donations, hk, failures, settings, refresh, crm, donors, projects } = useAppStore();
  const openProjects = activeProjects(projects);
  const [mainTab, setMainTab] = useState<MainTab>('donations');

  // הגעה מהחיפוש: לתרומה יש חוזה פתיחה קיים — חלון הפרטים — ולכן פותחים
  // אותו ישירות במקום להנחית את המשתמש על רשימה ולתת לו לחפש שוב.
  //
  // מחליפים גם ללשונית התרומות: מי שהיה קודם ב„בקרת תשלומים” היה מגיע
  // ללשונית הלא נכונה והחלון היה נפתח מאחורי מסך אחר.
  React.useEffect(() => {
    if (!openTarget?.id) return;
    const match = donations.find((d: Donation) => d.id === openTarget.id);
    if (!match) return;
    setMainTab('donations');
    setIsEditing(false);
    setSelectedDonation(match);
    onOpenTargetConsumed?.();   // פעם אחת בלבד — אחרת ייפתח שוב בכניסה הבאה
  }, [openTarget?.id, openTarget?.count, donations]);
  const [selectedDonor, setSelectedDonor] = useState<string | null>(null);
  const [waKind, setWaKind] = useState<BroadcastKind | null>(null);
  const [instOpen, setInstOpen] = useState(false);
  const [selectedDonation, setSelectedDonation] = useState<Donation | null>(null);
  const [showThankYou, setShowThankYou] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editFields, setEditFields] = useState<DonationEditFields>({});
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<HkEntry | null>(null);
  const [amountTarget, setAmountTarget] = useState<HkEntry | null>(null);
  const [renewTarget, setRenewTarget] = useState<HkEntry | null>(null);
  const [editTarget, setEditTarget] = useState<HkEntry | null>(null);
  const [failureTarget, setFailureTarget] = useState<HkEntry | null>(null);
  const [addHkOpen, setAddHkOpen] = useState(false);

  // ── תרומות ──────────────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState(settings.donationsSinceDate || '');
  const [dateTo, setDateTo] = useState('');
  // בחירה **מרובה** של אפיקי גבייה.
  //
  // היה כאן `<select>` יחיד, ולכן „מזומן וגם אתר חב״ד” — הבקשה המקורית של
  // אשר — לא הייתה אפשרית כלל. קבוצה ריקה פירושה „הכל”, כמו קודם.
  const [methods, setMethods] = useState<string[]>([]);
  const toggleMethod = (m: string) =>
    setMethods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  const [purpose, setPurpose] = useState('');
  const [donationSort, setDonationSort] = usePersistentListSort('kehila:list-sort:donations');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 30;

  const uniqueMethods = useMemo(() => Array.from(new Set(donations.map(d => d.method).filter(Boolean))), [donations]);
  const uniquePurposes = useMemo(() => Array.from(new Set(donations.map(d => d.purpose).filter(Boolean))), [donations]);

  const donationRecords = useMemo(() => donations.filter(d => (d.amount || 0) > 0), [donations]);

  const filteredDonations = useMemo(() => {
    let list = [...donationRecords];
    if (search) list = list.filter(d => (d.name || '').toLowerCase().includes(search.toLowerCase()));
    if (methods.length) list = list.filter(d => methods.includes(d.method || ''));
    if (purpose) list = list.filter(d => d.purpose === purpose);
    if (dateFrom) {
      const from = new Date(dateFrom); from.setHours(0, 0, 0, 0);
      list = list.filter(d => { const dt = parseDdMmYyyy(d.date); return !dt || dt.getTime() >= from.getTime(); });
    }
    if (dateTo) {
      const to = new Date(dateTo); to.setHours(23, 59, 59, 999);
      list = list.filter(d => { const dt = parseDdMmYyyy(d.date); return !dt || dt.getTime() <= to.getTime(); });
    }
    list.sort((a, b) => compareListValues(a, b, donationSort, parseDdMmYyyy));
    return list;
  }, [donationRecords, search, methods, purpose, dateFrom, dateTo, donationSort]);

  const pagedDonations = filteredDonations.slice(0, (page + 1) * PAGE_SIZE);
  const filteredTotal = filteredDonations.reduce((s, d) => s + (d.amount || 0), 0);

  const clearFilters = () => { setSearch(''); setDateFrom(''); setDateTo(''); setMethods([]); setPurpose(''); };
  const hasActiveFilters = !!(search || dateFrom || dateTo || methods.length || purpose);

  // תיאור קצר של הסינון, לשם הקובץ. שלושה קבצים בשם „תרומות” בתיקיית
  // ההורדות הם שלושה קבצים שאי אפשר להבדיל ביניהם.
  const donationFilterHint = [
    methods.length ? methods.join('+') : '',
    purpose,
    dateFrom || dateTo ? `${dateFrom || ''}-${dateTo || ''}` : '',
    search,
  ].filter(Boolean).join('_');

  // ── הוראות קבע ──────────────────────────────────────────────────────────
  const [hkFilter, setHkFilter] = useState<'all' | HkStatus | 'errors'>('active');
  const [hkSearch, setHkSearch] = useState('');
  const [hkDateFrom, setHkDateFrom] = useState('');
  const [hkDateTo, setHkDateTo] = useState('');
  const [hkSort, setHkSort] = usePersistentListSort('kehila:list-sort:standing-orders');
  const [errorDateFrom, setErrorDateFrom] = useState('');
  const [errorDateTo, setErrorDateTo] = useState('');
  const [errorSort, setErrorSort] = usePersistentListSort('kehila:list-sort:charge-failures');
  const threshold = settings.hkExpiringThreshold ?? 2;
  // ההיסטוריה נשמרת ברשימת הכשלים; רק פעולת שליחת ההודעה מוגבלת ל-14 ימים.
  const recentFailureRecipients = useMemo(
    () => buildRecipients('failure', hk, failures, crm, donors, threshold, donations),
    [hk, failures, crm, donors, threshold, donations],
  );
  const recentFailureContactCount = recentFailureRecipients.length;
  const recentFailureWithPhoneCount = recentFailureRecipients.filter(r => r.phone).length;
  const failIdx = useMemo(() => indexFailures(failures), [failures]);
  // רק כשלים שעדיין פתוחים — ראה openFailureFor. כשל שנפתר מזמן לא צריך
  // לצבוע את השורה באדום ולא להקפיץ אותה לראש הרשימה.
  const failNames = useMemo(
    () => new Set(hk.filter(h => openFailureFor(h, failIdx)).map(h => h.name)),
    [hk, failIdx]
  );
  const hkCounts = useMemo(() => countHkByStatus(hk, threshold), [hk, threshold]);
  let hkList = useMemo(() => sortHkList(hk, failNames, threshold), [hk, failNames, threshold]);
  if (hkFilter === 'errors') hkList = hkList.filter(h => failNames.has(h.name));
  else if (hkFilter !== 'all') hkList = hkList.filter(h => getHkStatus(h, threshold) === hkFilter);
  // חיפוש גם לפי מספר הוראה — לתורם עם כמה הוראות זהות זו הדרך היחידה
  if (hkSearch) {
    const q = hkSearch.toLowerCase();
    hkList = hkList.filter(h => h.name?.toLowerCase().includes(q) || String(h.id || '').includes(q));
  }
  const dateInside = (value: string | undefined, from: string, to: string) => {
    const time = parseDdMmYyyy(value)?.getTime();
    if (!time) return !from && !to;
    if (from && time < new Date(`${from}T00:00:00`).getTime()) return false;
    if (to && time > new Date(`${to}T23:59:59`).getTime()) return false;
    return true;
  };
  hkList = hkList
    .filter(h => dateInside(h.nextCharge || h.startDate || h.lastBilled, hkDateFrom, hkDateTo))
    .sort((a, b) => compareListValues(
      { ...a, date: a.nextCharge || a.startDate || a.lastBilled },
      { ...b, date: b.nextCharge || b.startDate || b.lastBilled },
      hkSort, parseDdMmYyyy,
    ));
  const errorList = [...failures]
    .filter(f => dateInside(f.date, errorDateFrom, errorDateTo))
    .sort((a, b) => compareListValues(a, b, errorSort, parseDdMmYyyy));

  const mainTabs: { id: MainTab; label: string; count?: number }[] = [
    { id: 'donations', label: 'תרומות', count: donationRecords.length },
    { id: 'hk', label: 'הוראות קבע', count: hk.length },
    { id: 'errors', label: 'שגיאות', count: failures.length },
    // בקרת התשלומים היא תת-לשונית ולא מסך, ולכן מנגנון הניווט אינו יכול
    // להסתיר אותה. היא לקריאה בלבד ואינה משנה סכומים — ולכן פשוט מוצגת.
    { id: 'payments' as MainTab, label: 'מצבי חיוב' },
  ];

  return (
    <div className="animate-in fade-in pb-24 md:pb-6">
      {/* Topbar */}
      <div className="bg-[#0D1B2A] px-4 md:px-6 py-3 flex items-center justify-between sticky top-0 z-50 shadow-md">
        <div className="w-9 h-9 bg-gradient-to-br from-[#C9A84C] to-[#9B7A2F] rounded-lg flex items-center justify-center shrink-0 md:hidden">
          <HandCoins size={18} className="text-white" />
        </div>
        <div className="flex-1 px-3 md:px-0">
          <div className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#C9A84C]">תרומות</div>
          <div className="text-[11px] text-white/45 mt-[1px]">כל התרומות, הוראות קבע ושגיאות במקום אחד</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={onAddDonation} aria-label="הוספת תרומה" title="הוספת תרומה" className="h-9 px-3 bg-[#C9A84C] text-[#0D1B2A] rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold">
            <Plus size={17} /> <span className="hidden sm:inline">תרומה</span>
          </button>
          <button onClick={refresh} aria-label="רענון נתונים" className="w-9 h-9 bg-white/10 rounded-full flex items-center justify-center text-white/80">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="p-4 md:p-6">
        {/* Main segmented tabs */}
        <div className="flex gap-1.5 mb-4 bg-white rounded-xl p-1 border border-[#EDE6D6] shadow-sm">
          {mainTabs.map(t => (
            <button
              key={t.id}
              onClick={() => setMainTab(t.id)}
              className={`flex-1 py-2 rounded-lg text-sm font-bold transition-colors ${
                mainTab === t.id ? 'bg-[#0D1B2A] text-[#C9A84C]' : 'text-gray-500 hover:bg-gray-50'
              }`}
            >
              {t.label}{t.count !== undefined ? ` (${t.count})` : ''}
            </button>
          ))}
        </div>

        {mainTab === 'donations' && (
          <>
            <div className="mb-4"><PendingDonationsCard /></div>
            {/* Search + filter toggle */}
            <div className="flex gap-2 mb-3">
              <div className="relative flex-1">
                <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="חיפוש לפי איש קשר..."
                  className="w-full bg-white border border-[#EDE6D6] rounded-xl py-2.5 pr-9 pl-3 text-sm outline-none focus:border-[#C9A84C]"
                />
              </div>
              <button
                onClick={() => setShowFilters(v => !v)}
                className={`shrink-0 flex items-center gap-1.5 px-3.5 rounded-xl text-sm font-bold border transition-colors ${
                  showFilters || hasActiveFilters ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-500 border-[#EDE6D6]'
                }`}
              >
                סינון <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {showFilters && (
              <div className="bg-white rounded-xl p-3.5 border border-[#EDE6D6] shadow-sm mb-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">מתאריך</label>
                    <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-full bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs outline-none focus:border-[#C9A84C]" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">עד תאריך</label>
                    <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-full bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs outline-none focus:border-[#C9A84C]" />
                  </div>
                </div>
                {uniqueMethods.length > 0 && (
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                      אפיק גבייה {methods.length > 0 && <span className="text-[#9B7A2F] normal-case">· {methods.length} נבחרו</span>}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setMethods([])}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${methods.length === 0 ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-500 border-[#EDE6D6]'}`}
                      >
                        הכל
                      </button>
                      {uniqueMethods.map(m => {
                        const on = methods.includes(m as string);
                        return (
                          <button
                            key={m as string}
                            onClick={() => toggleMethod(m as string)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${on ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-500 border-[#EDE6D6]'}`}
                          >
                            {on && '✓ '}{m as string}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {uniquePurposes.length > 0 && (
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">ייעוד</label>
                    <select value={purpose} onChange={e => setPurpose(e.target.value)} className="w-full bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs outline-none focus:border-[#C9A84C]">
                      <option value="">הכל</option>
                      {uniquePurposes.map(p => <option key={p as string} value={p as string}>{p as string}</option>)}
                    </select>
                  </div>
                )}
                <ListSortControl value={donationSort} onChange={setDonationSort} />
                {hasActiveFilters && (
                  <button onClick={clearFilters} className="w-full flex items-center justify-center gap-1.5 text-xs font-bold text-red-500 py-1.5">
                    <X size={12} /> נקה סינונים
                  </button>
                )}
              </div>
            )}

            {/* List */}
            <div className="bg-white rounded-xl border border-[#EDE6D6] shadow-sm overflow-hidden">
              <div className="hidden md:grid grid-cols-[1fr_6rem_6rem_9rem_1fr] gap-0 bg-gray-50 border-b border-[#EDE6D6] text-[11px] font-bold text-gray-500 uppercase tracking-wide px-4 py-2">
                <div>שם</div><div>תאריך</div><div className="text-left">סכום</div><div>אפיק</div><div>ייעוד</div>
              </div>
              <div className="divide-y divide-[#EDE6D6]">
                {pagedDonations.length === 0 ? (
                  <EmptyState icon="🔍" title="אין תרומות שתואמות לסינון" hint="נסה להרחיב את טווח התאריכים או לנקות את המסננים." />
                ) : pagedDonations.map((d: Donation, i: number) => (
                  <div key={i} onClick={() => { setSelectedDonation(d); setIsEditing(false); }} className="px-4 py-2.5 hover:bg-[#FAF6EE] transition-colors cursor-pointer md:grid md:grid-cols-[1fr_6rem_6rem_9rem_1fr] md:items-center">
                    <div className="flex justify-between items-center md:contents">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm">💰</span>
                        <span className="text-sm font-semibold text-[#0D1B2A]">{d.name || '—'}</span>
                      </div>
                      <div className="text-[11px] text-gray-400 md:hidden flex items-center gap-1.5 flex-wrap">
                        <span>{d.date}{d.method ? ` · ${d.method}` : ''}</span>
                        <CampaignTag value={d.purpose} size="xs" />
                      </div>
                      <div className="text-right md:text-left md:contents shrink-0">
                        <span className="hidden md:block text-[12px] text-gray-500">{d.date || '—'}</span>
                        <span className="font-['Frank_Ruhl_Libre'] font-bold text-[#9B7A2F] text-sm">₪{(d.amount || 0).toLocaleString()}</span>
                        <span className="hidden md:block text-[12px] text-gray-500">{d.method || '—'}</span>
                        <span className="hidden md:block truncate">
                          {d.purpose ? <CampaignTag value={d.purpose} size="xs" /> : <span className="text-[12px] text-gray-400">—</span>}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {pagedDonations.length < filteredDonations.length && (
                <button onClick={() => setPage(p => p + 1)} className="w-full py-3 text-sm font-bold text-[#9B7A2F] hover:bg-[#FAF6EE] transition-colors border-t border-[#EDE6D6]">
                  הצג עוד ({filteredDonations.length - pagedDonations.length} נותרו)
                </button>
              )}
              {/*
                ההורדה יושבת ליד המונה והסכום, וזה מכוון: שלושתם מתארים את
                **אותה** רשימה מסוננת. „24 רשומות · ₪12,000 · הורד 24” —
                המספר על הכפתור הוא ההבטחה שמה שירד הוא מה שנספר כאן.

                שים לב ל-`filteredDonations` ולא ל-`pagedDonations`: המסך
                מציג חמישים בכל פעם, אבל מי שסינן למזומן מצפה לקבל את **כל**
                תרומות המזומן, לא את החמישים הראשונות.
              */}
              <div className="px-4 py-2.5 bg-[#FAF6EE] border-t border-[#EDE6D6] flex justify-between items-center gap-2 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-gray-500 shrink-0">{filteredDonations.length} רשומות</span>
                  <ExportButton
                    rows={filteredDonations}
                    columns={DONATION_COLUMNS}
                    fileName="תרומות"
                    filterHint={donationFilterHint}
                  />
                </div>
                <span className="font-['Frank_Ruhl_Libre'] font-bold text-[#0D1B2A] shrink-0">סה"כ: ₪{filteredTotal.toLocaleString()}</span>
              </div>
            </div>
          </>
        )}

        {mainTab === 'hk' && (
          <>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="bg-white rounded-xl p-2.5 text-center border border-[#EDE6D6] shadow-sm">
                <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-emerald-600">{hkCounts.active}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">פעילות</div>
              </div>
              <div className="bg-white rounded-xl p-2.5 text-center border border-amber-200 shadow-sm">
                <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-amber-600">{hkCounts.expiring}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">מסתיימות בקרוב</div>
              </div>
              <div className="bg-white rounded-xl p-2.5 text-center border border-[#EDE6D6] shadow-sm">
                <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-gray-400">{hkCounts.expired}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">הסתיימו</div>
              </div>
            </div>
            <div className="flex gap-2 mb-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={hkSearch} onChange={e => setHkSearch(e.target.value)} placeholder="חיפוש לפי שם או מספר הוראה..." className="w-full bg-white border border-[#EDE6D6] rounded-xl py-2.5 pr-9 pl-3 text-sm outline-none focus:border-[#C9A84C]" />
              </div>
              {/* הוראה שלא הגיעה במייל — הסימן היחיד שלה הוא תרומה חוזרת */}
              <button onClick={() => setAddHkOpen(true)}
                className="shrink-0 px-3.5 rounded-xl text-sm font-bold bg-[#0D1B2A] text-[#C9A84C] whitespace-nowrap">
                + ידנית
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-3 no-scrollbar">
              {([
                { id: 'active', label: 'פעילות', count: hkCounts.active },
                { id: 'all', label: 'הכל', count: hk.length },
                { id: 'expiring', label: 'מסתיימות בקרוב', count: hkCounts.expiring },
                { id: 'expired', label: 'הסתיימו', count: hkCounts.expired },
                { id: 'cancelled', label: 'בוטלו', count: hkCounts.cancelled },
                { id: 'renewed', label: 'חודשו', count: hkCounts.renewed },
                { id: 'errors', label: 'כשלי חיוב', count: failures.length },
              ] as { id: 'all' | HkStatus | 'errors'; label: string; count: number }[]).map(t => (
                <button key={t.id} onClick={() => setHkFilter(t.id)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors whitespace-nowrap ${hkFilter === t.id ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-500 border-[#EDE6D6]'}`}>
                  {t.label} ({t.count})
                </button>
              ))}
            </div>
            <details className="bg-white border border-[#EDE6D6] rounded-xl mb-3">
              <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-gray-600">מיון וסינון לפי תאריך</summary>
              <div className="p-3 pt-1 space-y-2 border-t border-[#EDE6D6]">
                <div className="grid grid-cols-2 gap-2">
                  <input aria-label="הוראות קבע מתאריך" type="date" value={hkDateFrom} onChange={e => setHkDateFrom(e.target.value)} className="bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs" />
                  <input aria-label="הוראות קבע עד תאריך" type="date" value={hkDateTo} onChange={e => setHkDateTo(e.target.value)} className="bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs" />
                </div>
                <ListSortControl value={hkSort} onChange={setHkSort} />
              </div>
            </details>
            {/*
              הסטטוס („פעילה”, „מסתיימת”, „נכשלה”) מחושב ואינו שדה בנתונים,
              ולכן הוא מחושב כאן לפני הייצוא. בלעדיו הקובץ היה מכיל מספרים
              בלי המידע שבגללו מסתכלים על המסך הזה מלכתחילה.
            */}
            <div className="flex items-center gap-2 mb-2">
              {(hkFilter !== 'errors' || recentFailureContactCount > 0) && (
                <button
                  onClick={() => setWaKind(hkFilter === 'errors' ? 'failure' : 'thanks')}
                  className="h-9 px-3 rounded-xl bg-green-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95"
                >
                  <MessageSquare size={14} />
                  {hkFilter === 'errors'
                    ? `הודעות ל-${recentFailureContactCount} נמענים (14 ימים)`
                    : 'וואטסאפ לכולם'}
                </button>
              )}
              <button
                onClick={() => setInstOpen(true)}
                className="h-9 px-3 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold shadow-sm active:scale-95"
              >
                💳 תשלומי אשראי
              </button>
              <div className="flex-1" />
              <ExportButton
                rows={hkList.map(h => ({
                  ...h,
                  statusLabel: HK_STATUS_LABEL[getHkStatus(h, threshold)] || '',
                }))}
                columns={STANDING_ORDER_COLUMNS}
                fileName="הוראות-קבע"
                filterHint={[hkFilter !== 'all' ? hkFilter : '', hkSearch].filter(Boolean).join('_')}
              />
            </div>
            <div className="space-y-2">
              {hkList.length === 0 ? (
                <EmptyState icon="🔄" title="אין הוראות קבע להצגה" hint="הוראות נקלטות לבד ממיילי הספק. אפשר גם להוסיף אחת ידנית." />
              ) : hkList.map((h, i) => {
                const status = getHkStatus(h, threshold);
                const fail = openFailureFor(h, failIdx);
                return (
                  <div key={i} onClick={() => setSelectedDonor(h.name)} className={`bg-white rounded-xl p-3 border shadow-sm cursor-pointer hover:border-[#C9A84C] transition-colors ${fail ? 'border-red-200' : 'border-[#EDE6D6]'}`}>
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0D1B2A] truncate">{h.name}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5">חיוב אחרון: {h.lastBilled || '—'}
                          {h.nextCharge && <span className="text-[#9B7A2F] font-semibold"> · הבא: {h.nextCharge}</span>}</div>
                        {/* כמה כסף באמת נכנס — שאלה נפרדת מ"כמה חיובים עוד לפנינו" */}
                        {(!!h.payments || h.unlimited) && (
                          <div className="text-[11px] text-gray-500">שולמו {h.paid ?? 0}{h.unlimited ? ' חיובים · ללא הגבלת זמן' : ` מתוך ${h.payments}`}</div>
                        )}
                        {/* מספר ההוראה ותאריך הפתיחה — בלעדיהם אי אפשר להבחין
                            בין שתי הוראות של אותו תורם על אותו סכום */}
                        {h.id && (
                          <div className="text-[10px] text-gray-400 mt-0.5" dir="ltr">
                            #{h.id}{h.startDate ? ` · ${h.startDate}` : ''}
                          </div>
                        )}
                        {h.campaign && <div className="mt-1"><CampaignTag value={h.campaign} /></div>}
                        {(h.renewalOf || h.renewedBy) && (
                        <div className="text-[10px] text-indigo-600 mt-0.5" dir="rtl">
                        {h.renewalOf ? <span>חידוש של <span dir="ltr">#{h.renewalOf}</span></span> : null}
                        {h.renewalOf && h.renewedBy ? ' · ' : ''}
                        {h.renewedBy ? <span>חודשה בהוראה <span dir="ltr">#{h.renewedBy}</span></span> : null}
                        </div>
                        )}
                      </div>
                      <div className="text-left shrink-0">
                        <div className="font-['Frank_Ruhl_Libre'] text-base font-bold text-[#9B7A2F]">₪{(Number(h.amount) || 0).toLocaleString()}</div>
                        <div className="text-[10px] text-gray-400 mt-0.5">לחודש</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded-full border ${HK_STATUS_COLOR[status]}`}>
                        {HK_STATUS_LABEL[status]}
                        {status === 'cancelled' ? ` · ${h.cancelDate}` : ''}
                        {(status === 'active' || status === 'expiring') && !h.unlimited ? ` · נותרו ${h.remaining ?? '—'}` : ''}
                        {status === 'active' && h.unlimited ? ' · ללא הגבלת זמן' : ''}
                      </span>
                      {fail && (
                        <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-red-50 text-red-600 border border-red-200 flex items-center gap-1">
                          <AlertTriangle size={11} /> {fail.reason || 'כשל חיוב'}
                        </span>
                      )}
                    </div>
                    <CancelHkButton hk={h} onOpen={setCancelTarget} onChangeAmount={setAmountTarget} onRenew={setRenewTarget} onEdit={setEditTarget} onMarkFailure={setFailureTarget} />
                  </div>
                );
              })}
            </div>
          </>
        )}

        {mainTab === 'errors' && (
          <div className="space-y-2">
            <details className="bg-white border border-[#EDE6D6] rounded-xl">
              <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-gray-600">מיון וסינון לפי תאריך</summary>
              <div className="p-3 pt-1 space-y-2 border-t border-[#EDE6D6]">
                <div className="grid grid-cols-2 gap-2">
                  <input aria-label="שגיאות מתאריך" type="date" value={errorDateFrom} onChange={e => setErrorDateFrom(e.target.value)} className="bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs" />
                  <input aria-label="שגיאות עד תאריך" type="date" value={errorDateTo} onChange={e => setErrorDateTo(e.target.value)} className="bg-gray-50 border border-[#EDE6D6] rounded-lg px-2 py-2 text-xs" />
                </div>
                <ListSortControl value={errorSort} onChange={setErrorSort} />
              </div>
            </details>
            <div className="rounded-xl bg-white border border-[#EDE6D6] px-3 py-2 text-[11px] text-gray-600 leading-relaxed">
              <span className="font-bold text-[#0D1B2A]">{failures.length} רישומי כשל ברשימה</span>
              {' · '}
              <span className="font-bold text-[#9B7A2F]">{recentFailureContactCount} נמענים עם כשל פתוח מ-14 הימים האחרונים</span>
              <div className="mt-1">{recentFailureWithPhoneCount} עם מספר טלפון · {recentFailureContactCount - recentFailureWithPhoneCount} ללא מספר. רישומים ישנים נשארים במערכת לצורכי מעקב.</div>
            </div>
            {errorList.length > 0 && recentFailureContactCount > 0 && (
              <button
                onClick={() => setWaKind('failure')}
                className="w-full min-h-10 px-2 py-2 rounded-xl bg-green-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
              >
                <MessageSquare size={14} /> הכנת הודעות ל-{recentFailureContactCount} נמענים (14 ימים)
              </button>
            )}
            {errorList.length > 0 && recentFailureContactCount === 0 && (
              <p className="text-[11px] text-gray-500 leading-relaxed px-1">
                אין כרגע כשלי חיוב חדשים הזכאים להודעה. אפשרות הפנייה זמינה רק עד 14 ימים מיום הכשל. התיעוד ההיסטורי נשאר כאן.
              </p>
            )}
            {errorList.length === 0 ? (
              <EmptyState icon="✓" tone="good" title="אין שגיאות חיוב" hint="כל החיובים בחודש האחרון עברו בהצלחה." />
            ) : errorList.map((f: ChargeFailure, i: number) => (
              <div key={i} onClick={() => setSelectedDonor(f.name)} className="bg-red-50 rounded-xl p-3 shadow-sm border border-red-100 flex items-center justify-between cursor-pointer">
                <div>
                  <div className="font-bold text-red-900 text-sm">{f.name}</div>
                  <div className="text-xs text-red-600 mt-0.5">{f.date} · {f.reason}</div>
                </div>
                <div className="font-['Frank_Ruhl_Libre'] font-bold text-lg text-red-600 shrink-0 mr-3">₪{f.amount}</div>
              </div>
            ))}
          </div>
        )}

        {mainTab === 'payments' && <PaymentLedgerView />}
      </div>

      {selectedDonor && <ProfileModal name={selectedDonor} onClose={() => setSelectedDonor(null)} backLabel="תרומות" />}
      {instOpen && <InstallmentsModal onClose={() => setInstOpen(false)} />}
      {waKind && <HkWhatsAppModal initialKind={waKind} onClose={() => setWaKind(null)} />}

      {/* Donation Detail Modal */}
      {selectedDonation && !showThankYou && (
        <FullScreenView
          eyebrow={selectedDonation.name || 'תרומה'}
          title={`₪${(selectedDonation.amount || 0).toLocaleString()} · ${selectedDonation.date || ''}`}
          backLabel="תרומות"
          onClose={() => { setSelectedDonation(null); setIsEditing(false); setEditError(''); }}
          actions={!isEditing ? (
            <button
              onClick={() => { setIsEditing(true); setEditFields({ ...selectedDonation, method: cleanPaymentMethod(selectedDonation.method) }); }}
              className="flex items-center gap-1.5 h-9 px-3 rounded-full text-white/70 hover:bg-white/10 text-xs font-bold transition-colors"
            >
              <Pencil size={14} /> <span className="hidden md:inline">עריכה</span>
            </button>
          ) : undefined}
        >
          <>
            {!isEditing ? (
              <div className="space-y-3">
                {/* Donor name + profile link */}
                <div className="flex items-center justify-between bg-[#FAF6EE] rounded-xl p-3.5">
                  <div>
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-0.5">תורם</div>
                    <div className="text-lg font-['Frank_Ruhl_Libre'] font-bold text-[#0D1B2A]">{selectedDonation.name || '—'}</div>
                  </div>
                  <button
                    onClick={() => { setSelectedDonor(selectedDonation.name); setSelectedDonation(null); }}
                    className="flex items-center gap-1.5 text-xs text-[#9B7A2F] font-bold border border-[#C9A84C] rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <User size={12} /> פרופיל
                  </button>
                </div>

                {/* Amount + Date */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white border border-[#EDE6D6] rounded-xl p-3 shadow-sm">
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">סכום</div>
                    <div className="font-['Frank_Ruhl_Libre'] font-bold text-2xl text-[#9B7A2F]">
                      ₪{(selectedDonation.amount || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-white border border-[#EDE6D6] rounded-xl p-3 shadow-sm">
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">תאריך</div>
                    <div className="font-bold text-[#0D1B2A] text-sm">{selectedDonation.date || '—'}</div>
                  </div>
                </div>

                {selectedDonation.method && (
                  <div className="bg-white border border-[#EDE6D6] rounded-xl p-3 shadow-sm">
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">אפיק גבייה</div>
                    <div className="text-sm text-[#0D1B2A]">{selectedDonation.method}</div>
                  </div>
                )}

                {isCashPaymentMethod(selectedDonation.method) && (
                  <div className={`border rounded-xl p-3 shadow-sm ${selectedDonation.cashDestination ? 'bg-white border-[#EDE6D6]' : 'bg-amber-50 border-amber-200'}`}>
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">היכן המזומן נמצא</div>
                    <div className="text-sm font-bold text-[#0D1B2A]">{cashDestinationLabel(selectedDonation.cashDestination)}</div>
                    {!selectedDonation.cashDestination && <div className="text-[10px] text-amber-800 mt-1">זו תרומה ישנה שטרם סווגה. אפשר ללחוץ „עריכה” ולבחור את המיקום הנכון.</div>}
                  </div>
                )}

                {selectedDonation.purpose && (
                  <div className="bg-white border border-[#EDE6D6] rounded-xl p-3 shadow-sm">
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">ייעוד</div>
                    <CampaignTag value={selectedDonation.purpose} />
                  </div>
                )}

                {selectedDonation.notes && (
                  <div className="bg-white border border-[#EDE6D6] rounded-xl p-3 shadow-sm">
                    <div className="text-[10px] text-gray-400 uppercase font-bold mb-1">הערות</div>
                    <div className="text-sm text-[#0D1B2A] whitespace-pre-wrap">{selectedDonation.notes}</div>
                  </div>
                )}

                <button
                  onClick={() => setShowThankYou(true)}
                  className="w-full flex items-center justify-center gap-2 bg-[#0D1B2A] text-[#C9A84C] font-bold py-3 rounded-xl text-sm"
                >
                  <Mail size={16} /> מכתב תודה
                </button>
              </div>
            ) : (
              /* Edit mode */
              <div className="space-y-3">
                {/* השגיאה יושבת ליד השדות, לא כפס רוחב-מסך מעל הכול */}
                {editError && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 leading-relaxed">{editError}</div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1.5">סכום</label>
                    <input type="number" value={editFields.amount ?? ''}
                      onChange={e => setEditFields(f => ({ ...f, amount: e.target.value }))}
                      className="w-full bg-gray-50 border border-[#EDE6D6] rounded-xl p-3 text-sm outline-none focus:border-[#C9A84C]" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1.5">תאריך</label>
                    <input type="text" dir="ltr" placeholder="dd/mm/yyyy" value={editFields.date || ''}
                      onChange={e => setEditFields(f => ({ ...f, date: e.target.value }))}
                      className="w-full bg-gray-50 border border-[#EDE6D6] rounded-xl p-3 text-sm outline-none focus:border-[#C9A84C]" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1.5">אפיק גבייה</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {EDIT_METHODS.map(m => (
                      <button key={m} type="button"
                        onClick={() => setEditFields(f => ({ ...f, method: cleanPaymentMethod(m) }))}
                        className={`text-xs font-bold py-2 rounded-lg border transition-colors ${
                          cleanPaymentMethod(editFields.method) === cleanPaymentMethod(m) ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-600 border-[#EDE6D6]'
                        }`}>
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {isCashPaymentMethod(editFields.method) && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <label className="block text-[10px] text-amber-900 uppercase font-bold mb-2">היכן המזומן נמצא בפועל?</label>
                    <div className="space-y-1.5">
                      {CASH_DESTINATION_OPTIONS.map(option => (
                        <button key={option.value} type="button"
                          onClick={() => setEditFields(f => ({ ...f, cashDestination: option.value }))}
                          className={`w-full text-right rounded-lg border px-3 py-2 ${editFields.cashDestination === option.value ? 'bg-[#0D1B2A] text-[#C9A84C] border-[#0D1B2A]' : 'bg-white text-gray-700 border-amber-200'}`}>
                          <b className="block text-xs">{option.label}</b><span className="text-[10px] opacity-75">{option.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1.5">ייעוד</label>
                  {/* אותם כפתורי פרויקט כמו במסך ההוספה — כך תרומה שנשמרה בלי
                      שיוך נקשרת לפרויקט בדיעבד, בלי לחשוש לשגיאת כתיב בתגית */}
                  {openProjects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {openProjects.map(p => (
                        <button key={p.id} type="button"
                          onClick={() => setEditFields(f => ({ ...f, purpose: f.purpose === p.purposeTag ? '' : p.purposeTag }))}
                          className={`text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors ${
                            editFields.purpose === p.purposeTag ? 'bg-[#0D1B2A] text-[#C9A84C]' : 'bg-[#C9A84C]/10 text-[#9B7A2F]'
                          }`}>
                          🎯 {p.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <input type="text" value={editFields.purpose || ''}
                    onChange={e => setEditFields(f => ({ ...f, purpose: e.target.value }))}
                    className="w-full bg-gray-50 border border-[#EDE6D6] rounded-xl p-3 text-sm outline-none focus:border-[#C9A84C]" />
                </div>

                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1.5">הערות</label>
                  <textarea
                    value={editFields.notes || ''}
                    onChange={e => setEditFields(f => ({ ...f, notes: e.target.value }))}
                    rows={3}
                    className="w-full bg-gray-50 border border-[#EDE6D6] rounded-xl p-3 text-sm outline-none focus:border-[#C9A84C] resize-none"
                    placeholder="הוסף הערה..."
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    disabled={editBusy}
                    onClick={async () => {
                      setEditBusy(true); setEditError('');
                      const res = await apiPost('updateDonation', {
                        id: selectedDonation.id,
                        amount: editFields.amount,
                        date: editFields.date,
                        method: cleanPaymentMethod(editFields.method),
                        cashDestination: isCashPaymentMethod(editFields.method) ? editFields.cashDestination || 'unclassified' : '',
                        purpose: editFields.purpose,
                        notes: editFields.notes,
                      });
                      setEditBusy(false);
                      if (res?.error || res?.success === false) { setEditError(explainApiError(res.error) || 'העדכון נכשל'); return; }
                      setSelectedDonation((prev: any) => ({ ...prev, ...editFields, amount: Number(editFields.amount) || 0 }));
                      setIsEditing(false);
                      refresh();
                    }}
                    className="flex-1 flex items-center justify-center gap-2 bg-[#0D1B2A] text-[#C9A84C] font-bold py-3 rounded-xl text-sm disabled:opacity-50"
                  >
                    <Check size={16} /> {editBusy ? 'שומר...' : 'שמור'}
                  </button>
                  <button
                    disabled={editBusy}
                    onClick={async () => {
                      if (!window.confirm('למחוק את התרומה הזו מהיומן? הפעולה אינה הפיכה.')) return;
                      setEditBusy(true); setEditError('');
                      const res = await apiPost('deleteDonation', { id: selectedDonation.id });
                      setEditBusy(false);
                      if (res?.error || res?.success === false) { setEditError(explainApiError(res.error) || 'המחיקה נכשלה'); return; }
                      setIsEditing(false); setSelectedDonation(null);
                      refresh();
                    }}
                    className="flex items-center justify-center gap-2 bg-red-50 text-red-600 font-bold py-3 px-4 rounded-xl disabled:opacity-50"
                    title="מחיקה"
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    disabled={editBusy}
                    onClick={() => { setIsEditing(false); setEditError(''); }}
                    className="flex items-center justify-center gap-2 bg-gray-100 text-gray-600 font-bold py-3 px-4 rounded-xl disabled:opacity-50"
                  >
                    ביטול
                  </button>
                </div>
              </div>
            )}
          </>
        </FullScreenView>
      )}

      {/* Thank You Letter — shown on top of donation detail */}
      {showThankYou && selectedDonation && (
        <ThankYouLetterModal
          donorName={selectedDonation.name}
          amount={selectedDonation.amount}
          date={selectedDonation.date}
          phone={contactPhone(crm[selectedDonation.name], donors[selectedDonation.name])}
          email={crm[selectedDonation.name]?.email}
          onClose={() => setShowThankYou(false)}
        />
      )}

      {cancelTarget && <CancelHkDialog target={cancelTarget} onClose={() => setCancelTarget(null)} />}
      {amountTarget && <ChangeHkAmountDialog target={amountTarget} onClose={() => setAmountTarget(null)} />}
      {renewTarget && <RenewHkDialog target={renewTarget} onClose={() => setRenewTarget(null)} />}
      {editTarget && <EditHkDialog target={editTarget} onClose={() => setEditTarget(null)} />}
      {failureTarget && <ManualFailureDialog target={failureTarget} onClose={() => setFailureTarget(null)} />}
      {addHkOpen && <AddHkDialog onClose={() => setAddHkOpen(false)} />}
    </div>
  );
}
