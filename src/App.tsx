import React, { useState } from 'react';
import { AppProvider, useAppStore } from './store/AppContext';
import { BottomNav } from './components/BottomNav';
import { SideNav } from './components/SideNav';
import { LoadingScreen } from './components/LoadingScreen';
import { HomeTab } from './components/HomeTab';
import { DonorsTab } from './components/DonorsTab';
import { CalendarTab } from './components/CalendarTab';
import { EventsTab } from './components/EventsTab';
import { ReportsTab } from './components/ReportsTab';
import { PosterTab } from './components/PosterTab';
import { SettingsTab, type SettingsOpenTarget } from './components/SettingsTab';
import { ProjectsTab } from './components/ProjectsTab';
import { GuideTab } from './components/GuideTab';
import { TasksTab } from './components/TasksTab';
import { HomeVisitsTab } from './components/HomeVisitsTab';
import { ScoreTab } from './components/ScoreTab';
import { DonationsTab } from './components/DonationsTab';
import { HistoryTab } from './components/HistoryTab';
import { FinanceTab } from './components/FinanceTab';
import { DueFinanceCommitments } from './components/DueFinanceCommitments';
import { DonationModal } from './components/DonationModal';
import { AllDatesModal } from './components/AllDatesModal';
import { ScriptVersionBanner } from './components/ScriptVersionBanner';
import { PendingWritesBanner } from './components/PendingWritesBanner';
import { ProfileModal } from './components/ProfileModal';
import { SetupWizard } from './components/SetupWizard';
import { SignInScreen } from './components/SignInScreen';
import { isConfigured } from './lib/orgConfig';
import { DataOnboardingWizard } from './components/DataOnboardingWizard';
import { shouldShowDataOnboarding } from './lib/dataOnboarding';
import { GlobalSearchTab } from './components/GlobalSearchTab';
import { GlobalSearchResult } from './lib/globalSearch';
import { OpenTarget, onOpenItemRequest } from './lib/openTarget';
import { QuickInboxTab } from './components/QuickInboxTab';
import { DailyReminderAgent } from './components/DailyReminderAgent';
import { X } from 'lucide-react';
import { AccountSyncAgent } from './components/AccountSyncAgent';
import { KesherSyncAgent } from './components/KesherSyncAgent';

// תווית לכפתור "+" הגלובלי (FAB במובייל, "הוסף X" בסיידבר) לפי המסך הפעיל.
// מסכים שלא ברשימה (דוחות, פוסטר, הגדרות) — אין פעולת "הוספה" משמעותית, הכפתור מוסתר בהם.
const ADD_LABELS: Record<string, string> = {
  home: 'תרומה',
  donors: 'איש קשר',
  tasks: 'משימה',
  events: 'פעילות',
  projects: 'קמפיין',
  calendar: 'חג מותאם',
  homevisits: 'מערך ביקורים',
  donations: 'תרומה',
};

function AppContent() {
  const { loading, loadingText, apiError } = useAppStore();
  const [activeTab, setActiveTab] = useState('home');
  const [isDonationOpen, setIsDonationOpen] = useState(false);
  // מי פתח את כרטיס איש הקשר — כדי שכפתור החזרה יאמר את האמת.
  //
  // המצב הזה נוצר במקור עבור מסך הניקוד, והתווית הייתה מקובעת ל„ניקוד”.
  // כשהחיפוש התחיל להשתמש בו מחדש, מי שהגיע לכרטיס מהחיפוש קיבל הצעה
  // לחזור למסך שלא היה בו מעולם.
  const [openContact, setOpenContact] = useState<{ name: string; from: 'score' | 'search' } | null>(null);
  const [openTarget, setOpenTarget] = useState<OpenTarget | null>(null);
  const [settingsTarget, setSettingsTarget] = useState<SettingsOpenTarget | null>(null);
  const [dataOnboardingOpen, setDataOnboardingOpen] = useState(() => shouldShowDataOnboarding());
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isQuickInboxOpen, setIsQuickInboxOpen] = useState(false);
  // { tab, count } — לחיצה על "+" הגלובלי מעדכנת את זה, וכל מסך שמאזין (donors/tasks/events/calendar)
  // פותח את מודל ההוספה שלו כשה-tab תואם לו. count משתנה בכל לחיצה כדי שאפשר יהיה לפתוח שוב אחרי סגירה.
  const [addTrigger, setAddTrigger] = useState<{ tab: string; count: number }>({ tab: '', count: 0 });

  const requestAdd = () => {
    if (activeTab === 'home' || activeTab === 'donations') { setIsDonationOpen(true); return; }
    if (!(activeTab in ADD_LABELS)) return;
    setAddTrigger({ tab: activeTab, count: Date.now() });
  };

  // כמו requestAdd אבל לטאב נתון בלי קשר לטאב הפעיל כרגע — לשימוש בכפתורי
  // "פעולות מהירות" בדשבורד, שצריכים לנווט לטאב היעד ולפתוח את מודל ההוספה
  // שלו בפעולה אחת.
  const requestAddFor = (tab: string) => {
    if (tab === 'home') { setIsDonationOpen(true); return; }
    setActiveTab(tab);
    setAddTrigger({ tab, count: Date.now() });
  };

  // ── מתוצאת חיפוש אל הפריט עצמו ──
  //
  // הגרסה הראשונה החליפה לשונית וזרקה את `entityId`, כך שלחיצה על תרומה
  // הביאה את המשתמש לרשימת התרומות **בלי סינון ובלי סימון** — והוא היה
  // צריך לחפש אותה שוב. כאן המזהה עובר הלאה, ועם המשימה גם ה-`parentId`
  // כדי שההקשר (חג או פעילות) יישמר.
  const TARGET_TABS: Record<string, string> = {
    donations: 'donations', activities: 'events', campaigns: 'projects', tasks: 'tasks',
  };

  // היעד נצרך פעם אחת בלבד.
  //
  // בלי זה הוא היה נשאר ב-App לנצח: מעבר למסך אחר וחזרה מרכיב מחדש את
  // רכיב היעד, ה-effect רץ שוב — ופריט מלפני שעה נפתח לבד.
  const consumeOpenTarget = () => setOpenTarget(null);

  // ── בקשה לפתוח פריט, שמגיעה מתוך מסך אחר ──
  //
  // מי שלוחץ על תרומה בכרטיס איש הקשר מבקש להגיע **לתרומה**, לא לרשימה.
  // אותו מסלול בדיוק של תוצאת חיפוש, ולכן אותו מנגנון: מחליפים לשונית
  // ומעבירים את המזהה הלאה.
  React.useEffect(() => onOpenItemRequest(req => {
    const tabs: Record<string, string> = {
      donation: 'donations', activity: 'events', campaign: 'projects', task: 'tasks',
    };
    const tab = tabs[req.kind];
    if (!tab) return;
    // סוגרים את הכרטיס שממנו הגיעה הבקשה — אחרת הוא היה נשאר פתוח מעל
    // המסך החדש, והמשתמש היה חושב שכלום לא קרה.
    setOpenContact(null);
    setActiveTab(tab);
    setOpenTarget({ id: req.id, parentId: req.parentId, count: Date.now() });
  }), []);

  const openSearchResult = (result: GlobalSearchResult) => {
    setIsSearchOpen(false);
    if (result.kind === 'contact') {
      setOpenContact({ name: result.target.entityId, from: 'search' });
      return;
    }
    const tab = TARGET_TABS[result.target.tab];
    if (!tab) return;   // סוג לא מוכר — עדיף לא לזוז מאשר לזרוק את המשתמש לדשבורד
    setActiveTab(tab);
    setOpenTarget({ id: result.target.entityId, parentId: result.target.parentId, count: Date.now() });
  };

  const openFeatureSettings = (target: Omit<SettingsOpenTarget, 'count'>) => {
    setSettingsTarget({ ...target, count: Date.now() });
    setActiveTab('settings');
  };

  if (loading) {
    return <LoadingScreen text={loadingText} />;
  }

  return (
    <div className="min-h-screen font-sans bg-[#FAF6EE]" dir="rtl">
      {apiError && (
        <div className="bg-red-500 text-white p-3 text-sm font-bold text-center w-full z-50 shadow-md">
          ⚠️ שגיאת חיבור לסנכרון נתונים
          <div className="text-xs font-normal mt-1 bg-red-600 p-2 rounded-md opacity-90">{apiError}</div>
          <div className="text-xs font-normal mt-1 opacity-90">האפליקציה פועלת במצב מידע הדגמה חלקי מקומי.</div>
        </div>
      )}

      <PendingWritesBanner />

      <AccountSyncAgent />

      <DailyReminderAgent />

      <KesherSyncAgent />

      <ScriptVersionBanner />

      {/* md+: flex row — in RTL the sidebar (first child) appears on the RIGHT */}
      <div className="md:flex min-h-screen">
        <SideNav currentTab={activeTab} setTab={setActiveTab} onDonationClick={requestAdd} addLabel={ADD_LABELS[activeTab]} />

        <main className="flex-1 min-w-0 pb-20 md:pb-6">
          {activeTab === 'home' && <HomeTab setTab={setActiveTab} onDonationClick={() => setIsDonationOpen(true)} onQuickAdd={requestAddFor} onOpenSearch={() => setIsSearchOpen(true)} onOpenInbox={() => setIsQuickInboxOpen(true)} />}
          {activeTab === 'search' && <GlobalSearchTab onNavigate={openSearchResult} />}
          {activeTab === 'inbox' && <QuickInboxTab />}
          {activeTab === 'donors' && <DonorsTab addTrigger={addTrigger} />}
          {activeTab === 'homevisits' && <HomeVisitsTab addTrigger={addTrigger} />}
          {activeTab === 'donations' && <DonationsTab onAddDonation={() => setIsDonationOpen(true)} openTarget={openTarget} onOpenTargetConsumed={consumeOpenTarget} />}
          {activeTab === 'finance' && <><DueFinanceCommitments /><FinanceTab /></>}
          {activeTab === 'events' && <EventsTab addTrigger={addTrigger} openTarget={openTarget} onOpenTargetConsumed={consumeOpenTarget} />}
          {activeTab === 'calendar' && <CalendarTab addTrigger={addTrigger} />}
          {/* "תאריכים" הוא מסך מלא בפני עצמו — נפתח כטאב, ונסגר חזרה לדשבורד */}
          {activeTab === 'dates' && <AllDatesModal onClose={() => setActiveTab('home')} />}
          {activeTab === 'history' && <HistoryTab />}
          {activeTab === 'reports' && <ReportsTab />}
          {activeTab === 'poster' && <PosterTab onClose={() => setActiveTab('home')} />}
          {/*
            משימות מקבלות ניווט מדויק — אחרי שנוסף להן מזהה יציב.
            ─────────────────────────────────────────────────────────────────
            עד אז הזיהוי היה לפי המיקום ברשימה, והמיקום משתנה בכל סינון או
            מחיקה — כלומר הסימון היה נופל על משימה אחרת. זו הסיבה שהיחידה
            הזו חיכתה למזהה ולא נבנתה קודם.
          */}
          {activeTab === 'tasks' && <TasksTab setTab={setActiveTab} addTrigger={addTrigger} openTarget={openTarget} onOpenTargetConsumed={consumeOpenTarget} />}
          {activeTab === 'score' && <ScoreTab onContactClick={name => setOpenContact({ name, from: 'score' })} />}
          {activeTab === 'projects' && <ProjectsTab addTrigger={addTrigger} openTarget={openTarget} onOpenTargetConsumed={consumeOpenTarget} />}
          {activeTab === 'guide' && (
            <GuideTab onOpenTab={setActiveTab} onOpenSettings={openFeatureSettings} />
          )}
          {activeTab === 'settings' && (
            <SettingsTab
              openTarget={settingsTarget}
              onOpenTargetConsumed={() => setSettingsTarget(null)}
            />
          )}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <BottomNav currentTab={activeTab} setTab={setActiveTab} />

      {isSearchOpen && (
        <div className="fixed inset-0 z-[240] bg-black/50 flex items-end md:items-center justify-center p-0 md:p-5" onClick={event => event.target === event.currentTarget && setIsSearchOpen(false)}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#FAF6EE] rounded-t-3xl md:rounded-3xl p-4 md:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4" dir="rtl">
              <div><h2 className="font-['Frank_Ruhl_Libre'] text-2xl font-bold text-[#0D1B2A]">🔎 חיפוש בכל האפליקציה</h2><p className="text-xs text-gray-500">אנשים, תרומות, פעילויות, קמפיינים ומשימות</p></div>
              <button onClick={() => setIsSearchOpen(false)} className="p-2 bg-white rounded-full shadow-sm" aria-label="סגור חיפוש"><X size={17} /></button>
            </div>
            <GlobalSearchTab embedded onNavigate={openSearchResult} />
          </div>
        </div>
      )}

      {isQuickInboxOpen && (
        <div className="fixed inset-0 z-[240] bg-black/50 flex items-end md:items-center justify-center p-0 md:p-5" onClick={event => event.target === event.currentTarget && setIsQuickInboxOpen(false)}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#FAF6EE] rounded-t-3xl md:rounded-3xl p-4 md:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4" dir="rtl">
              <div><h2 className="font-['Frank_Ruhl_Libre'] text-2xl font-bold text-[#0D1B2A]">📥 קליטה מהירה</h2><p className="text-xs text-gray-500">רושמים טיוטה עכשיו ומחליטים אחר כך מה לעשות איתה</p></div>
              <button onClick={() => setIsQuickInboxOpen(false)} className="p-2 bg-white rounded-full shadow-sm" aria-label="סגור קליטה מהירה"><X size={17} /></button>
            </div>
            <QuickInboxTab embedded />
          </div>
        </div>
      )}

      {isDonationOpen && <DonationModal onClose={() => setIsDonationOpen(false)} />}
      {openContact && (
        <ProfileModal
          name={openContact.name}
          onClose={() => setOpenContact(null)}
          backLabel={openContact.from === 'search' ? 'חיפוש' : 'ניקוד'}
        />
      )}
      {dataOnboardingOpen && <DataOnboardingWizard onDone={() => setDataOnboardingOpen(false)} />}
    </div>
  );
}

export default function App() {
  // שלושה מצבים לפני שהאפליקציה נטענת:
  //   1. יש הגדרות תקינות → ישר לאפליקציה
  //   2. אין הגדרות ומחובר לגוגל → הן ייטענו מהחשבון, בלי אשף
  //   3. אין כלום → מסך כניסה, ואז האשף
  //
  // ה-AppProvider מתחיל לטעון נתונים רק כשיש הגדרות, כדי שלא ננסה לפנות
  // לגיליון שעדיין לא הוגדר.
  const [stage, setStage] = useState<'signin' | 'wizard' | 'ready'>(
    () => (isConfigured() ? 'ready' : 'signin')
  );

  if (stage === 'signin') {
    return (
      <SignInScreen
        onReady={() => window.location.reload()}
        onManual={() => setStage('wizard')}
      />
    );
  }

  if (stage === 'wizard') {
    return <SetupWizard onDone={() => window.location.reload()} />;
  }

  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
