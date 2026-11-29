import { contactPhone } from '../lib/contactPhone';
import React, { useState } from 'react';
import { useAppStore } from '../store/AppContext';
import { Plus, Users, Calendar, AlertTriangle, CheckCircle, ChevronLeft, ChevronDown, ChevronUp, Pencil, X, CalendarDays, MessageSquare, ClipboardList, Copy, Download, Search, Inbox } from 'lucide-react';
import { ProfileModal } from './ProfileModal';
import { HolidayModal } from './HolidayModal';
import { DateConverterModal } from './DateConverterModal';
import { ThankYouModal } from './ThankYouModal';
import { ThankYouLetterModal } from './ThankYouLetterModal';
import { StandingOrdersModal } from './StandingOrdersModal';
import { getCustomHols } from '../lib/api';
import { computePersonalDateEvents } from '../lib/personalDates';
import { buildHolidayList } from '../lib/holidayList';
import { buildTodayFocus, FocusTarget, FocusGroupKind } from '../lib/todayFocus';
import { computeOverdueContacts } from '../lib/contactFocus';
import { STANDALONE_TASKS_ID, PERSONAL_DATE_EXTRAS_ID, nextEventOccurrence } from '../lib/tasks';
import { parseDdMmYyyy } from '../lib/dateUtils';
import { CampaignTag } from './CampaignTag';
import { countHkByStatus, isMonthlyReminderReviewed, markMonthlyReminderReviewed } from '../lib/standingOrders';
import { HDate } from '@hebcal/core';
import { DASH_CARDS, DashCardId, resolveCards } from '../lib/dashboardCards';
import { toCanonicalHebrewString } from '../lib/hebrewDates';
import { ACTIVITY_KIND_LABEL, activityDonations, activityReadiness, upcomingActivities } from '../lib/activities';
import { projectProgress, projectPurposeTags } from '../lib/projects';
import { sumBudgetLines } from '../lib/holidayEvents';
import { dashboardDonationDateRange, DonationDashboardPeriod, filterDonationsForDashboard, recentDonationsFirst } from '../lib/donationFilter';
import { logAction } from '../lib/score';
import { emptyFinanceData, normalizeFinanceData, summarizeFinance } from '../lib/finance';
import { PendingDonationsCard } from './PendingDonationsCard';

const FAILURE_WINDOW_DAYS = 30;

export function HomeTab({ setTab, onDonationClick, onQuickAdd, onOpenSearch, onOpenInbox }: { setTab: (t: string) => void, onDonationClick: () => void, onQuickAdd: (tab: string) => void, onOpenSearch: () => void, onOpenInbox: () => void }) {
  const { summary, effectiveSummary, donations, failures, hk, rebbeDate, crm, visibleDonors, shabbat, holidays, hebrewDate, updateRebbeDate, holidayExtras, updateHolidayExtras, eventsData, updateEventsData, settings, projects, updateProjects, financeData, homeVisits, updateHomeVisitRoundMeta } = useAppStore();
  const [selectedDonor, setSelectedDonor] = useState<string | null>(null);
  const [selectedHoliday, setSelectedHoliday] = useState<any | null>(null);
  const [isRebbeEditOpen, setIsRebbeEditOpen] = useState(false);
  const [isDateConverterOpen, setIsDateConverterOpen] = useState(false);
  const [selectedMethodForDetails, setSelectedMethodForDetails] = useState<string | null>(null);
  const [thankYouInfo, setThankYouInfo] = useState<{name: string, amount: number, phone: string} | null>(null);
  const [letterInfo, setLetterInfo] = useState<{name: string, amount: number, date: string, phone: string} | null>(null);
  const [isHkOpen, setIsHkOpen] = useState(false);
  const [isTasksSummaryOpen, setIsTasksSummaryOpen] = useState(false);
  const [dashboardTaskSearch, setDashboardTaskSearch] = useState('');
  const [rebbeReportFrom, setRebbeReportFrom] = useState(() => rebbeDate
    ? rebbeDate.toISOString().slice(0, 10)
    : `${new Date().getFullYear()}-01-01`);
  const [rebbeReportTo, setRebbeReportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [rebbeReportText, setRebbeReportText] = useState('');
  const [rebbeReportCopied, setRebbeReportCopied] = useState(false);
  const [handledFocusIds, setHandledFocusIds] = useState<Record<string, number>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('dashboard_handled_focus') || '{}');
      if (Array.isArray(saved)) return Object.fromEntries(saved.map(id => [id, Date.now()]));
      return saved && typeof saved === 'object' ? saved : {};
    } catch { return {}; }
  });
  const [collapsedDashboardCards, setCollapsedDashboardCards] = useState<Set<DashCardId>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('dashboard_collapsed_cards') || '[]');
      return new Set(Array.isArray(saved) ? saved : []);
    } catch { return new Set(); }
  });

  const toggleDashboardCard = (id: DashCardId) => setCollapsedDashboardCards(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    localStorage.setItem('dashboard_collapsed_cards', JSON.stringify([...next]));
    return next;
  });
  const [hkReminderDismissed, setHkReminderDismissed] = useState(isMonthlyReminderReviewed());
  const [donationPeriod, setDonationPeriod] = useState<DonationDashboardPeriod>('month');
  const [donationRangeStart, setDonationRangeStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [donationRangeEnd, setDonationRangeEnd] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  const dashboardDonations = React.useMemo(() =>
    (filterDonationsForDashboard(donations, donationPeriod, donationRangeStart, new Date(), donationRangeEnd) as typeof donations)
      .filter(donation => Number(donation.amount) > 0),
  [donations, donationPeriod, donationRangeStart, donationRangeEnd]);

  const dashboardDonationSummary = React.useMemo(() => {
    const byMethod: Record<string, number> = {};
    const donorNames = new Set<string>();
    let total = 0;
    dashboardDonations.forEach(donation => {
      const amount = Number(donation.amount) || 0;
      total += amount;
      if (donation.name) donorNames.add(donation.name);
      const method = String(donation.method || 'לא צוין');
      byMethod[method] = (byMethod[method] || 0) + amount;
    });
    return { total, donorCount: donorNames.size, byMethod };
  }, [dashboardDonations]);

  const dashboardStandingOrders = React.useMemo(() => {
    const range = dashboardDonationDateRange(donationPeriod, donationRangeStart, new Date(), donationRangeEnd);
    if (!range) return [];
    return hk.filter(order => {
      const start = parseDdMmYyyy(order.startDate || order.lastBilled || order.nextCharge);
      const end = parseDdMmYyyy(order.cancelDate);
      return (!start || start <= range.to) && (!end || end >= range.from);
    });
  }, [hk, donationPeriod, donationRangeStart, donationRangeEnd]);

  const dashboardFailures = React.useMemo(() => {
    const range = dashboardDonationDateRange(donationPeriod, donationRangeStart, new Date(), donationRangeEnd);
    if (!range) return [];
    return failures.filter(failure => {
      const date = parseDdMmYyyy(failure.date);
      return date && date >= range.from && date <= range.to;
    });
  }, [failures, donationPeriod, donationRangeStart, donationRangeEnd]);

  const donationPeriodLabel: Record<DonationDashboardPeriod, string> = {
    today: 'היום',
    week: 'השבוע',
    month: 'החודש',
    year: 'השנה',
    date: 'בטווח שנבחר',
  };

  const handleRebbeSave = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const date = fd.get('date') as string;
    if (date) updateRebbeDate(new Date(date));
    setIsRebbeEditOpen(false);
  };

  const buildRebbeReport = () => {
    const from = new Date(`${rebbeReportFrom}T00:00:00`);
    const to = new Date(`${rebbeReportTo}T23:59:59`);
    const taskRows: { text: string; context: string; done: boolean; doneAt?: string }[] = [];
    const addTasks = (tasks: any[] = [], context: string) => tasks.forEach(task => taskRows.push({
      text: task.text || 'משימה ללא כותרת', context, done: Boolean(task.done), doneAt: task.doneAt,
    }));

    Object.entries(holidayExtras || {}).forEach(([id, extra]: [string, any]) => {
      if (id === PERSONAL_DATE_EXTRAS_ID) return;
      addTasks(extra?.tasks || [], id === STANDALONE_TASKS_ID ? 'כללי' : `חג: ${id}`);
    });
    eventsData.forEach((event: any) => addTasks(event.tasks || [], `פעילות: ${event.name || 'ללא שם'}`));
    projects.forEach(project => addTasks(project.tasks || [], `קמפיין: ${project.name || 'ללא שם'}`));
    (homeVisits?.rounds || []).forEach((round: any) => addTasks(round.prepTasks || [], `ביקורי בית: ${round.purpose || 'מערך ביקורים'}`));

    const completed = taskRows.filter(task => {
      if (!task.done) return false;
      if (!task.doneAt) return true;
      const date = new Date(task.doneAt);
      return date >= from && date <= to;
    });
    const open = taskRows.filter(task => !task.done);
    const donationDate = (value: string) => parseDdMmYyyy(value) || new Date(`${value}T12:00:00`);
    const periodDonations = donations.filter(donation => {
      const date = donationDate(donation.date);
      return !Number.isNaN(date.getTime()) && date >= from && date <= to;
    });
    const donationTotal = periodDonations.reduce((sum, donation) => sum + (Number(donation.amount) || 0), 0);
    const financial = summarizeFinance(normalizeFinanceData(financeData || emptyFinanceData()), donations, hk);
    const money = (amount: number) => `₪${Math.round(amount || 0).toLocaleString('he-IL')}`;
    const dateLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('he-IL');
    const lines = [
      'דו״ח פעילות לבית חב״ד',
      `לתקופה: ${dateLabel(rebbeReportFrom)}–${dateLabel(rebbeReportTo)}`,
      '',
      `מה בוצע (${completed.length})`,
      ...(completed.length ? completed.map(task => `• ${task.text} — ${task.context}${task.doneAt ? ` (${new Date(task.doneAt).toLocaleDateString('he-IL')})` : ''}`) : ['• לא תועדו משימות שהושלמו בתקופה']),
      '',
      `מה עדיין צריך לבצע (${open.length})`,
      ...(open.length ? open.map(task => `• ${task.text} — ${task.context}`) : ['• אין משימות פתוחות']),
      '',
      `תרומות שהתקבלו (${periodDonations.length}) — סה״כ ${money(donationTotal)}`,
      ...(periodDonations.length ? periodDonations.map(donation => `• ${donation.name || 'ללא שם'} — ${money(Number(donation.amount) || 0)} — ${donation.date}${donation.purpose ? ` — ${donation.purpose}` : ''}`) : ['• לא נמצאו תרומות בתקופה']),
      '',
      'מצב כספי נוכחי — לפי הנתונים שהוזנו באפליקציה',
      `• יתרה זמינה כרגע: ${money(financial.currentBalance)}`,
      `• הכנסות בפועל: ${money(financial.actualIncome)}`,
      `• הוצאות בפועל: ${money(financial.actualExpense)}`,
      `• התחייבויות שעדיין צריכות לצאת: ${money(financial.committedExpense)}`,
      financial.shortfall > 0 ? `• חסרים לכיסוי הסכום המוגן: ${money(financial.shortfall)}` : `• בטוח לשימוש: ${money(financial.safeToUse)}`,
      financial.personalBalance > 0 ? `• החזר שמגיע לי עבור הוצאות פרטיות: ${money(financial.personalBalance)}` : '• אין כרגע החזר פתוח עבור הוצאות פרטיות',
    ];
    setRebbeReportText(lines.join('\n'));
    setRebbeReportCopied(false);
  };

  const downloadRebbeReport = () => {
    const blob = new Blob([rebbeReportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `דוח-כתיבה-לרבי-${rebbeReportTo}.txt`; link.click();
    URL.revokeObjectURL(url);
  };

  // תקציר משימות לדשבורד: כמה משימות חג/אירוע פתוחות + כמה ימי הולדת/יארצייט
  // מגיעים השבוע — בלי לבנות מודל נתונים כפול, רק סופר את מה שכבר קיים
  // (holidayExtras.tasks, eventsData[].tasks, ותאריכים אישיים מחושבים).
  const tasksSummary = React.useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let openHolidayTasks = 0;
    type DashboardTaskItem = {
      key: string;
      text: string;
      group: string;
      context: string;
      dueDate?: string;
      source?: 'holiday' | 'event' | 'campaign' | 'standalone' | 'homeVisitPrep' | 'personalDate';
      sourceId?: string;
      taskId?: string;
      taskIndex?: number;
    };
    const items: DashboardTaskItem[] = [];
    const holidayIds = new Set<string>();
    holidays.forEach(h => holidayIds.add(h.hebrew || h.title));
    getCustomHols().forEach((c: any) => holidayIds.add(c.name));
    holidayIds.forEach(id => {
      const allTasks = holidayExtras[id]?.tasks || [];
      const open = allTasks.filter((t: any) => !t.done);
      openHolidayTasks += open.length;
      allTasks.forEach((task: any, index: number) => !task.done && items.push({
        key: `holiday-${id}-${task.id || index}`,
        text: task.text || 'משימה ללא כותרת',
        group: 'חג',
        context: id,
        dueDate: task.dueDate,
        source: 'holiday', sourceId: id, taskId: task.id, taskIndex: index,
      }));
    });
    let openEventTasks = 0;
    eventsData.forEach((event: any) => {
      const allTasks = event.tasks || [];
      const open = allTasks.filter((task: any) => !task.done);
      openEventTasks += open.length;
      allTasks.forEach((task: any, index: number) => !task.done && items.push({
        key: `event-${event.id}-${task.id || index}`,
        text: task.text || 'משימה ללא כותרת',
        group: 'פעילות',
        context: event.name || 'פעילות',
        dueDate: task.dueDate,
        source: 'event', sourceId: event.id, taskId: task.id, taskIndex: index,
      }));
    });
    let openCampaignTasks = 0;
    projects.forEach(project => {
      const allTasks = project.tasks || [];
      const open = allTasks.filter((task: any) => !task.done);
      openCampaignTasks += open.length;
      allTasks.forEach((task: any, index: number) => !task.done && items.push({
        key: `campaign-${project.id}-${task.id || index}`,
        text: task.text || 'משימה ללא כותרת',
        group: 'קמפיין',
        context: project.name || 'קמפיין',
        dueDate: task.dueDate,
        source: 'campaign', sourceId: project.id, taskId: task.id, taskIndex: index,
      }));
    });
    const allStandalone = holidayExtras[STANDALONE_TASKS_ID]?.tasks || [];
    const standalone = allStandalone.filter((task: any) => !task.done && task.kind !== 'homeVisit');
    const homeVisitTasks = allStandalone.filter((task: any) => !task.done && task.kind === 'homeVisit');
    allStandalone.forEach((task: any, index: number) => !task.done && items.push({
      key: `standalone-${task.id || index}`,
      text: task.text || 'משימה ללא כותרת',
      group: task.kind === 'homeVisit' ? 'ביקור בית' : 'כללי',
      context: task.kind === 'homeVisit' ? (task.personName || 'ביקור מתוכנן') : 'משימה כללית',
      dueDate: task.dueDate,
      source: 'standalone', sourceId: STANDALONE_TASKS_ID, taskId: task.id, taskIndex: index,
    }));
    let openHomeVisitPrepTasks = 0;
    (homeVisits?.rounds || []).filter((round: any) => round.status === 'active').forEach((round: any) => {
      (round.prepTasks || []).forEach((task: any, index: number) => {
        if (task.done) return;
        openHomeVisitPrepTasks++;
        items.push({
          key: `home-visit-prep-${round.id}-${index}`,
          text: task.text || 'משימת הכנה לביקורי בית',
          group: 'הכנת ביקורים',
          context: round.purpose || 'מערך ביקורי בית',
          dueDate: round.dateRangeStart,
          source: 'homeVisitPrep', sourceId: round.id, taskIndex: index,
        });
      });
    });
    const personalDateExtras: Record<string, any> = holidayExtras[PERSONAL_DATE_EXTRAS_ID] || {};
    const personalDates = computePersonalDateEvents(visibleDonors, crm, today).filter(e => e.dist <= 7);
    personalDates.forEach(event => {
      const occurrence = new Date(today.getTime() + event.dist * 86400000).toISOString().slice(0, 10);
      if (personalDateExtras[event.key]?.dismissedFor === occurrence) return;
      items.push({
      key: `personal-${event.key}`,
      text: `${event.name} — ${event.msg}`,
      group: 'תאריך אישי',
      context: event.dist === 0 ? 'היום' : `בעוד ${event.dist} ימים`,
      dueDate: occurrence,
      source: 'personalDate', sourceId: event.key,
    });
    });
    return { openHolidayTasks, openEventTasks, openCampaignTasks, openStandaloneTasks: standalone.length, openHomeVisitTasks: homeVisitTasks.length, openHomeVisitPrepTasks, personalDates, items };
  }, [holidays, holidayExtras, eventsData, projects, visibleDonors, crm, homeVisits]);

  const completeDashboardTask = (item: typeof tasksSummary.items[number]) => {
    if (!item.source) return;
    const markDone = (tasks: any[]) => tasks.map((task, index) => {
      const matches = item.taskId ? task.id === item.taskId : index === item.taskIndex;
      return matches ? { ...task, done: true, doneAt: new Date().toISOString() } : task;
    });

    if (item.source === 'holiday' || item.source === 'standalone') {
      const sourceId = item.sourceId!;
      updateHolidayExtras(sourceId, { tasks: markDone(holidayExtras[sourceId]?.tasks || []) });
    } else if (item.source === 'event') {
      updateEventsData(eventsData.map((event: any) => event.id === item.sourceId
        ? { ...event, tasks: markDone(event.tasks || []) }
        : event));
    } else if (item.source === 'campaign') {
      updateProjects(projects.map(project => project.id === item.sourceId
        ? { ...project, tasks: markDone(project.tasks || []) }
        : project));
    } else if (item.source === 'homeVisitPrep' && item.taskIndex !== undefined) {
      const round = homeVisits.rounds.find(round => round.id === item.sourceId);
      if (round) updateHomeVisitRoundMeta(round.id, { prepTasks: markDone(round.prepTasks || []) });
    } else if (item.source === 'personalDate' && item.sourceId && item.dueDate) {
      const existing = holidayExtras[PERSONAL_DATE_EXTRAS_ID]?.[item.sourceId] || {};
      updateHolidayExtras(PERSONAL_DATE_EXTRAS_ID, { [item.sourceId]: { ...existing, dismissedFor: item.dueDate } });
    }
    logAction('task_complete');
  };

  const filteredDashboardTasks = React.useMemo(() => {
    const query = dashboardTaskSearch.trim().toLocaleLowerCase('he');
    if (!query) return tasksSummary.items;
    return tasksSummary.items.filter(item => `${item.text} ${item.group} ${item.context} ${item.dueDate || ''}`.toLocaleLowerCase('he').includes(query));
  }, [tasksSummary.items, dashboardTaskSearch]);

  // ── מה דורש טיפול ──────────────────────────────────────────────────────
  //
  // כל החישוב יושב ב-todayFocus.ts ואינו כותב כלום. כאן רק אוספים את
  // הקלט מאותם מקורות שכבר מוצגים במסך — אין מודל נתונים חדש ואין
  // רשימת משימות מקבילה.
  const focus = React.useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);

    const buckets: any[] = [];

    // ── תאריך ההקשר ──────────────────────────────────────────────────────
    //
    // משימה בלי תאריך משלה יורשת את תאריך החג או האירוע שהיא שייכת אליו.
    // בלי זה, "לארגן כיבוד" לשבת הקרובה נראית בדיוק כמו משימה בלי מועד,
    // ולא מגיעה לריכוז כשהיא באמת דחופה.
    //
    // buildHolidayList כבר פותרת את הבעיה הקשה כאן: hebcal סורק שנתיים
    // קדימה, ולכן אותו שם חג מופיע פעמיים. היא בוחרת את המופע **הקרוב
    // ביותר להיום** — לא הראשון ברשימה, שזה מה שגרסה קודמת עשתה בטעות.
    const holidayDates = new Map<string, string>();
    buildHolidayList(holidays, getCustomHols(), today)
      .forEach(h => holidayDates.set(h.name, h.dateStr));

    // ── ומה שאסור לספור כחג ─────────────────────────────────────────────
    //
    // holidayExtras משמש גם כארון למשימות שאינן שייכות לחג: המשימות
    // העצמאיות והמשימות של תאריכים אישיים. מעבר על כל המפתחות היה מכניס
    // אותן כאן כ"חג", ואז שוב בדלי העצמאי שמתחת — **כל משימה עצמאית
    // הייתה מופיעה פעמיים בריכוז.**
    const NOT_A_HOLIDAY = new Set([STANDALONE_TASKS_ID, PERSONAL_DATE_EXTRAS_ID]);
    const holidayIds = new Set<string>(holidayDates.keys());
    Object.keys(holidayExtras || {}).forEach(k => {
      if (!NOT_A_HOLIDAY.has(k)) holidayIds.add(k);
    });

    holidayIds.forEach(id => {
      const tasks = holidayExtras[id]?.tasks || [];
      if (tasks.length) {
        buckets.push({ scope: 'holiday', contextId: id, contextDate: holidayDates.get(id) || null, tasks });
      }
    });

    (eventsData || []).forEach((e: any) => {
      if (!e?.tasks?.length) return;
      // **לא** e.date — זה תאריך המופע הראשון. באירוע שבועי הוא בעבר
      // הרחוק, ולכן כל משימה שלו הייתה נראית כאילו איחרה בחודשים.
      buckets.push({
        scope: 'campaign',
        contextId: e.id,
        contextDate: nextEventOccurrence(e, today),
        tasks: e.tasks,
      });
    });

    projects.forEach(project => {
      if (!(project.tasks || []).length) return;
      buckets.push({
        scope: 'event',
        contextId: project.id,
        contextDate: project.deadline ? new Date(`${project.deadline}T00:00`) : null,
        tasks: project.tasks,
      });
    });

    const standalone = holidayExtras[STANDALONE_TASKS_ID]?.tasks || [];
    if (standalone.length) buckets.push({ scope: 'standalone', contextId: STANDALONE_TASKS_ID, tasks: standalone });

    const result = buildTodayFocus({
      today,
      taskBuckets: buckets,
      failures,
      standingOrders: hk,
      hkExpiringThreshold: settings.hkExpiringThreshold ?? 2,
      personalDates: computePersonalDateEvents(visibleDonors, crm, today),
      overdueContacts: computeOverdueContacts(visibleDonors, crm, donations, today),
      limitPerGroup: 1000,
    });
    const groups = result.groups.map(group => {
      const remaining = group.items.filter(item => {
        const handledAt = Number(handledFocusIds[item.id] || 0);
        return !handledAt || Date.now() - handledAt > 30 * 86400000;
      });
      return { ...group, count: remaining.length, items: remaining.slice(0, 5) };
    }).filter(group => group.count > 0);
    return { groups, total: groups.reduce((sum, group) => sum + group.count, 0) };
  }, [holidays, holidayExtras, eventsData, projects, failures, hk, settings.hkExpiringThreshold,
      visibleDonors, crm, donations, handledFocusIds]);

  /** לחיצה על שורה מובילה למסך שמטפל בה. אין כאן שום פעולה שמשנה נתונים. */
  const openFocusTarget = (t: FocusTarget) => {
    if (t.kind === 'contact') setSelectedDonor(t.id);
    else if (t.kind === 'task') setTab?.('tasks');
    else if (t.kind === 'hk') setIsHkOpen?.(true);
    else if (t.kind === 'donation') setTab?.('donations');
  };

  const markFocusHandled = (item: { id: string; target: FocusTarget }) => {
    if (item.target.kind === 'task') {
      const parts = item.target.id.split(':');
      const scope = parts.shift();
      const index = Number(parts.pop());
      const contextId = parts.join(':');
      const done = (tasks: any[]) => tasks.map((task, taskIndex) => taskIndex === index
        ? { ...task, done: true, doneAt: new Date().toISOString() }
        : task);
      if ((scope === 'holiday' || scope === 'standalone') && contextId) {
        updateHolidayExtras(contextId, { tasks: done(holidayExtras[contextId]?.tasks || []) });
      } else if (scope === 'event') {
        updateEventsData(eventsData.map((event: any) => event.id === contextId ? { ...event, tasks: done(event.tasks || []) } : event));
      } else if (scope === 'campaign') {
        updateProjects(projects.map(project => project.id === contextId ? { ...project, tasks: done(project.tasks || []) } : project));
      }
      logAction('task_complete');
      return;
    }
    setHandledFocusIds(current => {
      const next = { ...current, [item.id]: Date.now() };
      localStorage.setItem('dashboard_handled_focus', JSON.stringify(next));
      return next;
    });
  };

  const FOCUS_ICON: Record<FocusGroupKind, string> = {
    failures: '⚠️', tasks: '📋', thanks: '💌', hk: '🔄', dates: '📅', contacts: '📞',
  };

  const renderFocus = () => (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6]">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A]">מה דורש טיפול</h3>
        {focus.total > 0 && (
          <span className="text-[11px] font-bold text-[#9B7A2F] bg-[#C9A84C]/15 px-2 py-0.5 rounded-full">
            {focus.total}
          </span>
        )}
      </div>

      {focus.total === 0 ? (
        <div className="text-center py-4">
          <div className="text-2xl mb-1">✓</div>
          <div className="text-sm font-bold text-emerald-700">הכול מטופל</div>
          <div className="text-[11px] text-gray-400 mt-0.5">אין כשלים, תודות פתוחות או משימות שהגיע מועדן.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {focus.groups.map(g => (
            <section key={g.kind}>
              <div className="text-[11px] font-bold text-gray-500 mb-1">
                {FOCUS_ICON[g.kind]} {g.label} ({g.count})
              </div>
              <div className="space-y-1">
                {g.items.map(it => (
                  <div key={it.id} className="flex items-center gap-1.5 bg-[#FAF6EE] rounded-lg p-1">
                    <button onClick={() => openFocusTarget(it.target)} className="flex-1 min-w-0 text-right hover:bg-[#C9A84C]/10 rounded-md px-2 py-1 transition-colors">
                      <div className="text-[12px] font-bold text-[#0D1B2A] truncate">{it.label}</div>
                      {it.sub && <div className="text-[10px] text-gray-500 truncate">{it.sub}</div>}
                    </button>
                    <button onClick={() => markFocusHandled(it)} className="shrink-0 flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md px-2 py-1.5" aria-label={`סמן את ${it.label} כטופל`}>
                      <CheckCircle size={12} /> טופל
                    </button>
                  </div>
                ))}
                {g.count > g.items.length && (
                  <div className="text-[10px] text-gray-400 px-2.5">ועוד {g.count - g.items.length}…</div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );

  // "תרומות אחרונות". המיון עבר ל-parseDdMmYyyy במקום פיצול ידני על '/':
  // תאריך עם נקודות (כך יוצא toLocaleDateString בעברית) או שדה ריק החזירו
  // Invalid Date, וההשוואה מול NaN היא תמיד false — כלומר המיון פשוט לא
  // קרה, והרשימה הציגה את מה שבמקרה היה ראשון בגיליון במקום את החדש.
  const recent = React.useMemo(() => recentDonationsFirst(donations, 5), [donations]);

  // ── Render helpers ──────────────────────────────────────────────────────────

  const renderTasksSummary = () => {
    const total = tasksSummary.items.length;
    return (
      <div
        onClick={() => setIsTasksSummaryOpen(true)}
        className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6] cursor-pointer active:scale-[0.98] transition-transform flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-2xl shrink-0">📋</span>
          <div className="min-w-0">
            <div className="font-['Frank_Ruhl_Libre'] text-base font-bold text-[#0D1B2A]">
              {total === 0 ? 'אין משימות פתוחות כרגע' : `${total} משימות פתוחות`}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5 truncate">
              {tasksSummary.openHolidayTasks} חגים · {tasksSummary.openEventTasks} פעילויות · {tasksSummary.openCampaignTasks} קמפיינים · {tasksSummary.openHomeVisitTasks + tasksSummary.openHomeVisitPrepTasks} ביקורי בית · {tasksSummary.openStandaloneTasks} כלליות · {tasksSummary.personalDates.length} תאריכים
            </div>
          </div>
        </div>
        <ChevronLeft size={16} className="text-gray-300 shrink-0" />
      </div>
    );
  };

  const renderShabbatCard = () => {
    if (!shabbat?.items) return null;
    const parasha = shabbat.items.find((i: any) => i.category === 'parashat');
    const candles = shabbat.items.find((i: any) => i.category === 'candles');
    const havdala = shabbat.items.find((i: any) => i.category === 'havdalah');
    const formatTime = (isoString?: string) => {
      if (!isoString) return '—';
      const d = new Date(isoString);
      return `${d.getHours()}:${d.getMinutes().toString().padStart(2, '0')}`;
    };
    return (
      <div className="bg-gradient-to-br from-[#1B0042] to-[#3B0082] rounded-2xl p-4 text-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="text-3xl">🕯️</span>
          <div className="flex-1">
            <div className="font-['Frank_Ruhl_Libre'] text-base font-bold">{parasha?.hebrew || parasha?.title || 'פרשת השבוע'}</div>
            <div className="flex gap-4 mt-1">
              <div className="text-center">
                <div className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#E8C97A]">{formatTime(candles?.date)}</div>
                <div className="text-[10px] text-white/50 mt-[1px]">הדלקת נרות</div>
              </div>
              <div className="text-center">
                <div className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#E8C97A]">{formatTime(havdala?.date)}</div>
                <div className="text-[10px] text-white/50 mt-[1px]">הבדלה</div>
              </div>
            </div>
          </div>
        </div>
        <button onClick={() => setTab('poster')} className="bg-[#C9A84C] text-white text-[10px] font-bold px-3 py-1.5 rounded-lg flex flex-col items-center shrink-0 active:scale-95 transition-transform">
          <span className="text-lg leading-none mb-1">📜</span>מודעה
        </button>
      </div>
    );
  };

  const renderHolidaysAndTasks = () => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const allHols: any[] = [];
    holidays.forEach(h => { const dateStr = h.date?.split('T')[0]; if (dateStr) allHols.push({ name: h.hebrew || h.title, dateStr, emoji: '✡️' }); });
    getCustomHols().forEach((c: any) => allHols.push({ name: c.name, dateStr: c.date, emoji: '📅' }));
    allHols.sort((a, b) => new Date(a.dateStr).getTime() - new Date(b.dateStr).getTime());
    const upcoming = allHols.filter(h => new Date(h.dateStr) >= today).slice(0, 3);
    if (upcoming.length === 0) return null;
    return (
      <div>
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] flex items-center gap-2">
            <span className="text-xl">📅</span> תכנון ומשימות חגים
          </h2>
          <button onClick={() => setTab('calendar')} className="text-xs font-semibold text-[#9B7A2F] flex items-center">ללוח השנה <ChevronLeft size={14} /></button>
        </div>
        <div className="space-y-3">
          {upcoming.map((h, i) => {
            const days = Math.ceil((new Date(h.dateStr).getTime() - today.getTime()) / 86400000);
            const extra = holidayExtras[h.name] || {};
            const tasks = extra.tasks || [];
            const openTasks = tasks.filter((t: any) => !t.done);
            return (
              <div key={i}
                className="bg-white rounded-xl p-3 border border-[#EDE6D6] shadow-sm cursor-pointer active:scale-[0.98] transition-transform hover:border-[#C9A84C]/40"
                onClick={() => setSelectedHoliday({ ...h, id: h.name })}
              >
                <div className="flex items-center justify-between mb-2 pb-2 border-b border-gray-50">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{h.emoji}</span>
                    <div>
                      <div className="text-sm font-bold text-[#0D1B2A]">{h.name}</div>
                      <div className="text-xs text-gray-500">{new Date(h.dateStr).toLocaleDateString('he-IL', { day: 'numeric', month: 'short' })} · בעוד {days} ימים</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {tasks.length > 0 && (
                      <div className={`text-[10px] font-bold px-2 py-1 rounded-md ${openTasks.length === 0 ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600'}`}>
                        {openTasks.length} משימות פתוחות
                      </div>
                    )}
                    <Pencil size={13} className="text-gray-300" />
                  </div>
                </div>
                {openTasks.length > 0 ? (
                  <div className="space-y-1.5 mt-2">
                    {openTasks.slice(0, 3).map((t: any, j: number) => (
                      <div key={j} className="flex items-center gap-2 text-xs text-gray-600">
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-400"></div>
                        <div className="truncate flex-1">{t.text}</div>
                      </div>
                    ))}
                    {openTasks.length > 3 && <div className="text-[10px] text-gray-400 mt-1">+{openTasks.length - 3} משימות נוספות...</div>}
                  </div>
                ) : tasks.length > 0 ? (
                  <div className="text-xs text-green-600 flex items-center gap-1 mt-1"><CheckCircle size={12} /> כל המשימות הושלמו!</div>
                ) : (
                  <div className="text-xs text-gray-400 mt-1 italic">לחץ להוספת משימות ותכנון</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderRebbeCard = () => {
    const now = new Date();
    const diff = rebbeDate ? Math.floor((now.getTime() - rebbeDate.getTime()) / 86400000) : null;
    const urgency = diff !== null && diff > 30 ? '⚠️ ' : diff !== null && diff > 14 ? '🔔 ' : '✅ ';
    const bg = diff === null ? 'bg-white/10 text-white/60 border-white/20' :
      diff > 30 ? 'bg-red-500/20 text-red-300 border-red-500/30' :
      diff > 14 ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' :
      'bg-green-500/20 text-green-300 border-green-500/30';
    return (
      <div className="bg-gradient-to-br from-[#1a0a00] to-[#3d1f00] rounded-2xl p-4 text-white relative overflow-hidden group">
        <div className="absolute -left-2 -bottom-2 text-7xl text-white/5 font-['Frank_Ruhl_Libre'] font-black leading-none pointer-events-none">770</div>
        <div className="flex justify-between items-start relative z-10">
          <div>
            <div className="text-[11px] text-white/45 uppercase tracking-wide mb-1.5">✉️ כתיבה לרבי</div>
            <div className="font-['Frank_Ruhl_Libre'] text-2xl font-bold text-[#E8C97A]">
              {rebbeDate ? rebbeDate.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }) : 'לא עודכן מעולם'}
            </div>
            {rebbeDate && (
              <div className="text-[11px] text-[#E8C97A]/70 mt-0.5">{toCanonicalHebrewString(new HDate(rebbeDate))}</div>
            )}
            <div className="text-xs text-white/45 mt-1">מייל אחרון ל-ohel@ohelchabad.org</div>
            {diff !== null && <div className={`inline-block rounded-lg px-2.5 py-1 text-xs mt-2 border ${bg}`}>{urgency}לפני {diff} ימים</div>}
            <div className="mt-4">
              <a href="mailto:ohel@ohelchabad.org?subject=כתיבה לרבי" className="inline-block bg-[#E8C97A] text-[#1a0a00] font-bold text-xs px-4 py-2 rounded-lg transition-transform hover:scale-105 active:scale-95 shadow-sm">שלח מייל עכשיו ✉️</a>
            </div>
          </div>
          <button onClick={() => setIsRebbeEditOpen(true)} className="p-2 bg-white/10 rounded-full text-white/70 hover:bg-white/20 transition-colors">
            <Pencil size={14} />
          </button>
        </div>
      </div>
    );
  };

  const renderHeroSummary = () => (
    <div className="bg-gradient-to-br from-[#0D1B2A] to-[#1A2E45] rounded-2xl p-5 relative overflow-hidden text-white shadow-lg">
      <div className="absolute -top-3 -left-2 text-[110px] text-[#C9A84C]/5 leading-none pointer-events-none">✡</div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-[11px] text-white/60 uppercase tracking-widest">
          תרומות {donationPeriodLabel[donationPeriod]}
        </div>
        <select
          aria-label="תקופת התרומות בדשבורד"
          value={donationPeriod}
          onChange={event => setDonationPeriod(event.target.value as DonationDashboardPeriod)}
          className="relative z-10 bg-white/10 border border-white/20 text-white text-xs rounded-lg px-2 py-1 outline-none"
        >
          <option className="text-gray-900" value="today">היום</option>
          <option className="text-gray-900" value="week">השבוע</option>
          <option className="text-gray-900" value="month">החודש</option>
          <option className="text-gray-900" value="year">השנה</option>
          <option className="text-gray-900" value="date">טווח תאריכים</option>
        </select>
      </div>
      {donationPeriod === 'date' && <div className="relative z-10 grid grid-cols-2 gap-2 mb-3">
        <label className="text-[10px] text-white/60">מתאריך
          <input aria-label="תאריך התחלה לתרומות" type="date" value={donationRangeStart} onChange={event => setDonationRangeStart(event.target.value)} className="mt-1 w-full bg-white/10 border border-white/20 text-white text-xs rounded-lg px-2 py-1.5 [color-scheme:dark]" />
        </label>
        <label className="text-[10px] text-white/60">עד תאריך
          <input aria-label="תאריך סיום לתרומות" type="date" value={donationRangeEnd} onChange={event => setDonationRangeEnd(event.target.value)} className="mt-1 w-full bg-white/10 border border-white/20 text-white text-xs rounded-lg px-2 py-1.5 [color-scheme:dark]" />
        </label>
      </div>}
      <div className="font-['Frank_Ruhl_Libre'] text-4xl font-black text-[#E8C97A] leading-none mb-1">
        <span className="text-xl font-normal ml-1">₪</span>{dashboardDonationSummary.total.toLocaleString()}
      </div>
      <div className="flex items-center justify-between text-xs text-white/45">
        <div>{dashboardDonationSummary.donorCount} אנשי קשר תרמו {donationPeriodLabel[donationPeriod]}</div>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {Object.entries(dashboardDonationSummary.byMethod).map(([method, amount], i) => (
          <div key={method} onClick={() => setSelectedMethodForDetails(method)}
            className="bg-white/5 border border-white/10 rounded-full px-3 py-1 text-[11px] text-white/65 flex items-center gap-1.5 cursor-pointer hover:bg-white/10 transition-colors">
            <div className={`w-1.5 h-1.5 rounded-full ${i === 0 ? 'bg-amber-500' : i === 1 ? 'bg-blue-500' : i === 2 ? 'bg-emerald-500' : 'bg-purple-500'}`} />
            <span className="opacity-80">{method}:</span>
            <span className="font-['Frank_Ruhl_Libre'] font-bold text-white tracking-wide">₪{(amount as number).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );

  const renderStatsRow = () => (
    <div className="grid grid-cols-3 gap-2.5">
      <div className="bg-white rounded-xl p-3 shadow-sm cursor-pointer active:scale-95 transition-transform hover:border hover:border-[#C9A84C]/30"
        onClick={() => setTab('reports')}
        title={`תרומות ${donationPeriodLabel[donationPeriod]}`}>
        <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1 truncate">תרומות {donationPeriodLabel[donationPeriod]}</div>
        <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A] leading-none mb-1">₪{dashboardDonationSummary.total.toLocaleString()}</div>
        <div className="text-[10px] text-[#9B7A2F] font-medium flex items-center gap-1">דוחות <ChevronLeft size={10} /></div>
      </div>
      <div className="bg-white rounded-xl p-3 shadow-sm cursor-pointer active:scale-95 transition-transform hover:border hover:border-[#C9A84C]/30"
        onClick={() => setTab('donors')}>
        <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1">תורמים {donationPeriodLabel[donationPeriod]}</div>
        <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A] leading-none mb-1">{dashboardDonationSummary.donorCount}</div>
        <div className="text-[10px] text-[#9B7A2F] font-medium flex items-center gap-1">שתרמו <ChevronLeft size={10} /></div>
      </div>
      <div className="bg-white rounded-xl p-3 shadow-sm cursor-pointer active:scale-95 transition-transform hover:border hover:border-[#C9A84C]/30"
        onClick={() => setTab('donors')}>
        <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1">הוראות קבע {donationPeriodLabel[donationPeriod]}</div>
        <div className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A] leading-none mb-1">{dashboardStandingOrders.length}</div>
        <div className="text-[10px] font-medium">
          {dashboardFailures.length > 0 ? (
            <span className="text-amber-500 flex items-center gap-1"><AlertTriangle size={10} /> {dashboardFailures.length}</span>
          ) : (
            <span className="text-green-500 flex items-center gap-1"><CheckCircle size={10} /> תקין</span>
          )}
        </div>
      </div>
    </div>
  );

  const renderQuickActions = () => (
    <div>
      <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] mb-3">פעולות מהירות</h2>
      <div className="grid grid-cols-4 md:grid-cols-2 gap-2">
        <button onClick={onDonationClick} className="bg-white rounded-xl p-3 flex flex-col items-center gap-1 shadow-sm active:scale-95 transition-transform">
          <span className="text-2xl">💰</span><span className="text-[10px] font-semibold text-[#0D1B2A]">הוספת תרומה</span>
        </button>
        <button onClick={() => onQuickAdd('donors')} className="bg-white rounded-xl p-3 flex flex-col items-center gap-1 shadow-sm active:scale-95 transition-transform">
          <Users size={24} className="text-[#0D1B2A]" /><span className="text-[10px] font-semibold text-[#0D1B2A]">הוספת איש קשר</span>
        </button>
        <button onClick={() => onQuickAdd('tasks')} className="bg-white rounded-xl p-3 flex flex-col items-center gap-1 shadow-sm active:scale-95 transition-transform">
          <ClipboardList size={24} className="text-[#0D1B2A]" /><span className="text-[10px] font-semibold text-[#0D1B2A]">הוספת משימה</span>
        </button>
        <button onClick={() => onQuickAdd('events')} className="bg-white rounded-xl p-3 flex flex-col items-center gap-1 shadow-sm active:scale-95 transition-transform">
          <Calendar size={24} className="text-[#0D1B2A]" /><span className="text-[10px] font-semibold text-[#0D1B2A]">יצירת פעילות</span>
        </button>
      </div>
    </div>
  );

  // ── שגיאות חיוב בדשבורד: רק מהחודש האחרון ────────────────────────────────
  //
  // לשונית כשלי החיוב היא יומן היסטורי מלא, וזה נכון — אבל הדשבורד הוא מסך
  // "מה דורש טיפול עכשיו". סירוב מלפני חצי שנה שכבר טופל אינו משימה פתוחה,
  // והצגתו כאן רק מלמדת להתעלם מהכותרת האדומה.
  const recentFailures = React.useMemo(() => {
    const cutoff = Date.now() - FAILURE_WINDOW_DAYS * 86400000;
    return failures.filter((f: any) => {
      const d = parseDdMmYyyy(String(f.date || '').split(' ')[0]);
      return !d || d.getTime() >= cutoff;   // בלי תאריך — לא מסתירים
    });
  }, [failures]);

  const renderFailures = () => {
    if (recentFailures.length === 0) return null;
    return (
      <div>
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-red-600 flex items-center gap-2">
            <AlertTriangle size={18} /> שגיאות חיוב
            <span className="text-[11px] font-normal text-gray-400">· {FAILURE_WINDOW_DAYS} הימים האחרונים</span>
          </h2>
          {recentFailures.length > 3 && (
            <button onClick={() => setSelectedMethodForDetails('failures_modal')} className="text-xs font-semibold text-red-600 flex items-center">
              הצג הכל ({recentFailures.length}) <ChevronLeft size={14} />
            </button>
          )}
        </div>
        <div className="space-y-2">
          {recentFailures.slice(0, 3).map((f, i) => (
            <div key={i} className="bg-red-50 rounded-xl p-3 pr-4 border-r-4 border-red-500 flex items-start gap-3 cursor-pointer" onClick={() => setSelectedDonor(f.name)}>
              <span className="text-xl shrink-0 mt-0.5">❌</span>
              <div>
                <div className="text-sm font-bold text-red-800">{f.name}</div>
                <div className="text-xs text-red-600 mt-0.5">{f.reason} · ₪{f.amount} · {f.date}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // תזכורת חודשית: מוודאת שעוברים על רשימת הוראות הקבע פעם בחודש — חשוב
  // במיוחד סביב קמפיין שבו נפתחות המון הוראות קבע חדשות, לצד ישנות שעומדות
  // להסתיים. מסונכרן עם שגיאות חיוב (getFailures) כדי להבליט מה דחוף עכשיו.
  const renderHkReminder = () => {
    if (hkReminderDismissed || hk.length === 0) return null;
    const threshold = settings.hkExpiringThreshold ?? 2;
    const counts = countHkByStatus(hk, threshold);
    const failCount = recentFailures.filter(f => hk.some(h => h.name === f.name)).length;
    if (counts.expiring === 0 && counts.expired === 0 && failCount === 0) return null;

    const dismiss = () => { markMonthlyReminderReviewed(); setHkReminderDismissed(true); };

    return (
      <div className="bg-[#0D1B2A] rounded-xl p-4 shadow-md">
        <div className="flex items-start gap-3">
          <span className="text-xl shrink-0">🔄</span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-[#C9A84C]">בדיקה חודשית של הוראות קבע</div>
            <div className="text-xs text-white/60 mt-1 leading-relaxed">
              {counts.expiring > 0 && <>· {counts.expiring} מסתיימות בקרוב<br /></>}
              {counts.expired > 0 && <>· {counts.expired} כבר הסתיימו<br /></>}
              {failCount > 0 && <>· {failCount} עם כשל חיוב פתוח<br /></>}
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={() => setIsHkOpen(true)} className="bg-[#C9A84C] text-[#0D1B2A] text-xs font-bold px-3 py-1.5 rounded-full">
                צפייה ברשימה
              </button>
              <button onClick={dismiss} className="text-white/40 text-xs font-semibold px-3 py-1.5">
                סמן כנבדק החודש
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderRecent = () => (
    <div>
      <div className="flex justify-between items-center mb-3">
        <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] flex items-center gap-2">
          <span className="text-xl">💰</span> תרומות אחרונות
        </h2>
        <button onClick={() => setTab('donors')} className="text-xs font-semibold text-[#9B7A2F] flex items-center">הכל <ChevronLeft size={14} /></button>
      </div>
      {recent.length === 0 ? (
        <div className="text-center py-6 text-gray-500 text-sm">אין תרומות עדיין</div>
      ) : (
        <div className="space-y-2">
          {recent.map((d, i) => (
            <div key={i}
              className="bg-white rounded-xl p-3 flex items-center gap-3 shadow-sm border border-[#EDE6D6] cursor-pointer active:scale-[0.98] transition-transform hover:border-[#C9A84C]/40"
              onClick={() => setSelectedDonor(d.name)}
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C9A84C] to-[#9B7A2F] flex items-center justify-center text-white font-bold text-lg shrink-0">
                {d.name?.charAt(0) || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-[#0D1B2A] truncate">{d.name}</div>
                <div className="text-[10px] text-gray-500 flex items-center gap-1.5 flex-wrap">
                  <span className="truncate">{d.date} · {d.method}</span>
                  <CampaignTag value={d.purpose} size="xs" />
                </div>
              </div>
              <div className="text-left shrink-0 flex flex-col items-end gap-1">
                <div className="font-['Frank_Ruhl_Libre'] text-base font-bold text-[#9B7A2F]">₪{(d.amount || 0).toLocaleString()}</div>
                <div className="flex gap-1">
                  <button onClick={(e) => { e.stopPropagation(); setThankYouInfo({ name: d.name, amount: d.amount || 0, phone: contactPhone(crm[d.name], visibleDonors[d.name]) }); }}
                    className="bg-green-50 text-green-600 p-1.5 rounded-lg hover:bg-green-100 transition-colors flex items-center gap-1 text-[10px] font-bold" title="שלח הודעת תודה">
                    <MessageSquare size={12} /> תודה
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); setLetterInfo({ name: d.name, amount: d.amount || 0, date: d.date || '', phone: contactPhone(crm[d.name], visibleDonors[d.name]) }); }}
                    className="bg-amber-50 text-amber-700 p-1.5 rounded-lg hover:bg-amber-100 transition-colors flex items-center gap-1 text-[10px] font-bold" title="מכתב תודה מעוצב">
                    📜 מכתב
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // ── Shared modal for method/failures details ────────────────────────────────
  const renderMethodModal = () => {
    if (!selectedMethodForDetails) return null;
    return (
      <div className="fixed inset-0 bg-black/50 z-[200] flex items-end md:items-center justify-center p-0 md:p-4" onClick={(e) => e.target === e.currentTarget && setSelectedMethodForDetails(null)}>
        <div className="bg-[#FAF6EE] rounded-t-3xl md:rounded-3xl p-5 pb-10 md:pb-5 w-full max-w-[430px] md:max-w-xl max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-300">
          <div className="flex justify-between items-center mb-5">
            <h2 className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A] flex items-center gap-2">
              {selectedMethodForDetails === 'failures_modal'
                ? <span className="text-red-600 flex items-center gap-2"><AlertTriangle size={20} /> שגיאות חיוב אחרונות</span>
                : `תרומות מ: ${selectedMethodForDetails}`}
            </h2>
            <button onClick={() => setSelectedMethodForDetails(null)} className="p-2 bg-white rounded-full shadow-sm"><X size={16} /></button>
          </div>
          <div className="space-y-3">
            {selectedMethodForDetails === 'failures_modal' ? (
              failures.map((f, i) => (
                <div key={i} className="bg-red-50 rounded-xl p-3 shadow-sm border border-red-100 flex items-center justify-between cursor-pointer" onClick={() => setSelectedDonor(f.name)}>
                  <div>
                    <div className="font-bold text-red-900 text-sm">{f.name}</div>
                    <div className="text-xs text-red-600 mt-0.5">{f.date} · {f.reason}</div>
                  </div>
                  <div className="font-['Frank_Ruhl_Libre'] font-bold text-lg text-red-600 shrink-0 mr-3">₪{f.amount}</div>
                </div>
              ))
            ) : (
              dashboardDonations.filter(d => String(d.method || 'לא צוין') === selectedMethodForDetails).slice().reverse().map((d, i) => (
                <div key={i} className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex items-center justify-between cursor-pointer" onClick={() => setSelectedDonor(d.name)}>
                  <div>
                    <div className="font-bold text-[#0D1B2A] text-sm">{d.name}</div>
                    <div className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{d.date}</span>
                      <CampaignTag value={d.purpose} size="xs" />
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 mr-3">
                    <div className="font-['Frank_Ruhl_Libre'] font-bold text-lg text-[#C9A84C]">₪{d.amount?.toLocaleString() || 0}</div>
                    <button onClick={(e) => { e.stopPropagation(); setThankYouInfo({ name: d.name, amount: d.amount || 0, phone: contactPhone(crm[d.name], visibleDonors[d.name]) }); }}
                      className="bg-green-50 text-green-600 p-1.5 rounded-lg mt-1 hover:bg-green-100 transition-colors" title="שלח הודעת תודה">
                      <MessageSquare size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
            {selectedMethodForDetails !== 'failures_modal' && dashboardDonations.filter(d => String(d.method || 'לא צוין') === selectedMethodForDetails).length === 0 && (
              <div className="text-center py-6 text-gray-500 text-sm">אין תרומות מאפיק זה</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderUpcomingActivities = () => {
    const rows = upcomingActivities(eventsData, new Date(), 30).slice(0, 5);
    return (
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A]">📅 פעילויות קרובות</h2>
          <button onClick={() => setTab('events')} className="text-xs font-bold text-[#9B7A2F]">לניהול</button>
        </div>
        {rows.length === 0 ? <div className="text-xs text-gray-400">אין פעילות ב־30 הימים הקרובים.</div> : (
          <div className="space-y-2">
            {rows.map(({ activity, date }) => (
              <button key={activity.id} onClick={() => setTab('events')} className="w-full flex items-center gap-3 text-right bg-[#FAF6EE] rounded-xl px-3 py-2.5">
                <span className="text-xl">{activity.activityKind === 'recurring' ? '🔁' : activity.activityKind === 'holiday' ? '🕯️' : '✨'}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-[#0D1B2A] truncate">{activity.name}</div>
                  <div className="text-[10px] text-gray-500">{ACTIVITY_KIND_LABEL[activity.activityKind]}{activity.location ? ` · ${activity.location}` : ''}</div>
                </div>
                <div className="text-xs font-bold text-[#9B7A2F] shrink-0">{date.toLocaleDateString('he-IL')}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderActivityReadiness = () => {
    const rows = upcomingActivities(eventsData, new Date(), 45)
      .map(x => ({ ...x, readiness: activityReadiness(x.activity) }))
      .filter(x => x.readiness.openTasks > 0)
      .sort((a, b) => a.readiness.percent - b.readiness.percent)
      .slice(0, 5);
    return (
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6]">
        <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] mb-3">✅ מוכנות לפעילויות</h2>
        {rows.length === 0 ? <div className="text-xs text-emerald-700 bg-emerald-50 rounded-xl p-3">אין כרגע משימות הכנה פתוחות לפעילות קרובה.</div> : rows.map(({ activity, readiness }) => (
          <button key={activity.id} onClick={() => setTab('events')} className="w-full text-right mb-2 last:mb-0">
            <div className="flex justify-between text-xs mb-1"><span className="font-bold text-[#0D1B2A]">{activity.name}</span><span className="text-gray-500">{readiness.openTasks} פתוחות · {readiness.percent}%</span></div>
            <div className="h-2 bg-[#EDE6D6] rounded-full overflow-hidden"><div className="h-full bg-purple-500" style={{ width: `${readiness.percent}%` }} /></div>
          </button>
        ))}
      </div>
    );
  };

  const renderActivityFunding = () => {
    const rows = upcomingActivities(eventsData, new Date(), 60).map(({ activity }) => {
      const linkedCampaigns = projects.filter(project => (project.activityIds || []).includes(activity.id));
      const linked = activityDonations(activity, donations, linkedCampaigns.flatMap(projectPurposeTags));
      const income = linked.reduce((sum, donation) => sum + (Number(donation.amount) || 0), 0);
      const planned = sumBudgetLines(activity.budget?.expenses || [], 'planned');
      return { activity, income, planned, gap: Math.max(0, planned - income), shared: linkedCampaigns.length > 0 };
    }).filter(row => row.planned > 0).slice(0, 5);
    return (
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6]">
        <h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A] mb-3">💵 מימון פעילויות</h2>
        {rows.length === 0 ? <div className="text-xs text-gray-400">כשתזין תקציב לפעילות, יופיע כאן כמה מכוסה.</div> : (
          <div className="space-y-2">
            {rows.map(row => (
              <button key={row.activity.id} onClick={() => setTab('events')} className="w-full flex items-center justify-between bg-[#FAF6EE] rounded-xl p-3 text-right">
                <div><div className="text-xs font-bold text-[#0D1B2A]">{row.activity.name}</div><div className="text-[10px] text-gray-500">תקציב ₪{row.planned.toLocaleString()} · מקושר ₪{row.income.toLocaleString()}{row.shared ? ' · כולל קמפיין משותף' : ''}</div></div>
                <span className={`text-xs font-bold ${row.gap > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{row.gap > 0 ? `חסר ₪${row.gap.toLocaleString()}` : 'מכוסה'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCampaigns = () => {
    const rows = projects.filter(project => project.status !== 'closed').map(project => ({ project, progress: projectProgress(project, donations, hk) })).slice(0, 5);
    return (
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-[#EDE6D6]">
        <div className="flex items-center justify-between mb-3"><h2 className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#0D1B2A]">🎯 מצב קמפיינים</h2><button onClick={() => setTab('projects')} className="text-xs font-bold text-[#9B7A2F]">לניהול</button></div>
        {rows.length === 0 ? <div className="text-xs text-gray-400">אין קמפיינים פעילים.</div> : rows.map(({ project, progress }) => (
          <button key={project.id} onClick={() => setTab('projects')} className="w-full text-right mb-2 last:mb-0 bg-[#FAF6EE] rounded-xl p-3">
            <div className="flex justify-between text-xs"><span className="font-bold text-[#0D1B2A]">{project.name}</span><span className="text-[#9B7A2F]">{progress.percent}%</span></div>
            <div className="text-[10px] text-gray-500 mt-1">נכנס ₪{progress.raised.toLocaleString()} · צפוי ₪{progress.pledged.toLocaleString()} · חסר ₪{progress.gap.toLocaleString()}</div>
          </button>
        ))}
      </div>
    );
  };

  // ── Main render ─────────────────────────────────────────────────────────────
  //
  // סדר הכרטיסים מגיע מההגדרות. מי שלא נגע מקבל את הסדר המקורי, ומי
  // שהסתיר כרטיס — הוא פשוט לא ברשימה, ולכן לא מוצג בשום פריסה.
  const cardOrder = resolveCards(settings.dashboardCards);
  const columnOf = (id: DashCardId) => DASH_CARDS.find(c => c.id === id)?.column || 'main';
  const mainColumn = cardOrder.filter(id => columnOf(id) === 'main');
  const sideColumn = cardOrder.filter(id => columnOf(id) === 'side');

  const renderCard = (id: DashCardId) => {
    switch (id) {
      case 'focus':      return renderFocus();
      case 'activities': return renderUpcomingActivities();
      case 'activityReadiness': return renderActivityReadiness();
      case 'activityFunding': return renderActivityFunding();
      case 'campaigns': return renderCampaigns();
      case 'shabbat':    return renderShabbatCard();
      case 'rebbe':      return renderRebbeCard();
      case 'tasks':      return renderTasksSummary();
      case 'hero':       return renderHeroSummary();
      case 'stats':      return renderStatsRow();
      case 'quick':      return renderQuickActions();
      case 'holidays':   return renderHolidaysAndTasks();
      case 'hkReminder': return renderHkReminder();
      case 'failures':   return renderFailures();
      case 'recent':     return renderRecent();
      default:           return null;
    }
  };

  const renderDashboardCard = (id: DashCardId) => {
    const meta = DASH_CARDS.find(card => card.id === id);
    const collapsed = collapsedDashboardCards.has(id);
    const content = renderCard(id);
    if (!content) return null;
    if (collapsed) return (
      <button onClick={() => toggleDashboardCard(id)} className="w-full bg-white rounded-xl border border-[#EDE6D6] shadow-sm px-3 py-2.5 flex items-center gap-2 text-right">
        <span className="text-lg">{meta?.icon || '▦'}</span>
        <span className="flex-1 text-sm font-bold text-[#0D1B2A]">{meta?.label || id}</span>
        <span className="text-[10px] text-gray-400">הרחב</span><ChevronDown size={15} className="text-gray-400" />
      </button>
    );
    return (
      <div className="relative group/dashboard-card">
        <button onClick={() => toggleDashboardCard(id)} className="absolute top-2 left-2 z-20 h-7 bg-white/90 border border-[#EDE6D6] rounded-lg px-2 flex items-center gap-1 text-[10px] font-bold text-gray-400 hover:text-[#9B7A2F] hover:border-[#C9A84C]/40 transition-all md:opacity-0 md:pointer-events-none md:group-hover/dashboard-card:opacity-100 md:group-hover/dashboard-card:pointer-events-auto focus:opacity-100 focus:pointer-events-auto" title={`כווץ ${meta?.label || ''}`} aria-label={`כווץ ${meta?.label || id}`}>
          <ChevronUp size={12} /> <span>כווץ</span>
        </button>
        {content}
      </div>
    );
  };

  return (
    <div className="animate-in fade-in pb-24 md:pb-0">
      {/* Topbar */}
      <div className="bg-[#0D1B2A] px-4 md:px-6 py-3 flex items-center justify-between sticky top-0 z-50 shadow-md">
        <div className="w-9 h-9 bg-gradient-to-br from-[#C9A84C] to-[#9B7A2F] rounded-lg flex items-center justify-center font-['Frank_Ruhl_Libre'] text-xl text-white font-black shrink-0 md:hidden">ח</div>
        <div className="flex-1 px-3 md:px-0">
          <div className="font-['Frank_Ruhl_Libre'] text-lg font-bold text-[#C9A84C]">דשבורד</div>
          <div className="text-[11px] text-white/45 mt-[1px]">{hebrewDate}</div>
        </div>
        <div className="flex gap-2">
          <button onClick={onOpenSearch} title="חיפוש בכל האפליקציה" aria-label="פתח חיפוש" className="w-9 h-9 bg-white/10 text-[#E8C97A] rounded-full flex items-center justify-center shrink-0">
            <Search size={18} />
          </button>
          <button onClick={onOpenInbox} title="קליטה מהירה" aria-label="פתח קליטה מהירה" className="w-9 h-9 bg-white/10 text-[#E8C97A] rounded-full flex items-center justify-center shrink-0">
            <Inbox size={18} />
          </button>
          <button onClick={() => setIsDateConverterOpen(true)} className="w-9 h-9 bg-white/10 text-[#E8C97A] rounded-full flex items-center justify-center shrink-0">
            <CalendarDays size={18} />
          </button>
          <button onClick={onDonationClick} className="w-9 h-9 bg-[#C9A84C]/20 text-[#E8C97A] rounded-full flex items-center justify-center shrink-0">
            <Plus size={20} />
          </button>
        </div>
      </div>

      {/* ── Mobile layout ──
          עמודה אחת, בדיוק בסדר שנקבע בהגדרות ← מראה ותצוגה ← דשבורד. */}
      <div className="p-4 space-y-4 md:hidden">
        <PendingDonationsCard />
        {cardOrder.map(id => <React.Fragment key={id}>{renderDashboardCard(id)}</React.Fragment>)}
      </div>

      {/* ── Desktop layout — two columns ──
          במסך רחב הכרטיסים מתחלקים לפי אופיים: מידע וכסף מימין, הקשר
          ופעולות בצד. הסדר שהמשתמש קבע נשמר **בתוך** כל עמודה. */}
      <div className="hidden md:grid md:grid-cols-[1fr_380px] md:gap-6 md:p-6 md:items-start">
        <div className="md:col-span-2"><PendingDonationsCard /></div>
        <div className="space-y-5">
          {mainColumn.map(id => <React.Fragment key={id}>{renderDashboardCard(id)}</React.Fragment>)}
        </div>
        <div className="space-y-5">
          {sideColumn.map(id => <React.Fragment key={id}>{renderDashboardCard(id)}</React.Fragment>)}
        </div>
      </div>

      {/* ── Modals ── */}
      {isTasksSummaryOpen && (
        <div className="fixed inset-0 bg-black/50 z-[200] flex items-end md:items-center justify-center p-0 md:p-4" onClick={event => event.target === event.currentTarget && setIsTasksSummaryOpen(false)}>
          <div className="bg-[#FAF6EE] rounded-t-3xl md:rounded-3xl p-5 pb-8 md:pb-5 w-full max-w-[520px] max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-300">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4 md:hidden" />
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A] flex items-center gap-2"><ClipboardList size={20} /> משימות פתוחות</h2>
                <p className="text-[11px] text-gray-500 mt-0.5">{tasksSummary.items.length} משימות מכל התחומים</p>
              </div>
              <button onClick={() => setIsTasksSummaryOpen(false)} className="p-2 bg-white rounded-full shadow-sm" aria-label="סגור רשימת משימות"><X size={16} /></button>
            </div>

            <label className="bg-white border border-[#EDE6D6] rounded-xl px-3 py-2.5 mb-3 flex items-center gap-2 focus-within:border-[#C9A84C]">
              <Search size={16} className="text-[#9B7A2F] shrink-0" />
              <input autoFocus value={dashboardTaskSearch} onChange={event => setDashboardTaskSearch(event.target.value)} placeholder="חיפוש משימה, חג, פעילות או אדם…" className="flex-1 min-w-0 bg-transparent outline-none text-sm" />
              {dashboardTaskSearch && <button onClick={() => setDashboardTaskSearch('')} className="text-[10px] text-gray-400">נקה</button>}
            </label>

            <div className="overflow-y-auto space-y-2 flex-1 min-h-0">
              {filteredDashboardTasks.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EDE6D6] p-8 text-center text-sm text-gray-400">{dashboardTaskSearch ? 'לא נמצאו משימות מתאימות לחיפוש' : 'אין משימות פתוחות כרגע'}</div>
              ) : filteredDashboardTasks.map(item => (
                <div key={item.key} className="bg-white rounded-xl border border-[#EDE6D6] shadow-sm p-3 flex items-start gap-3">
                  {item.source ? (
                    <button
                      onClick={() => completeDashboardTask(item)}
                      className="w-7 h-7 rounded-full border-2 border-[#C9A84C] shrink-0 mt-0.5 flex items-center justify-center text-transparent hover:text-[#9B7A2F] hover:bg-[#C9A84C]/10 transition-colors"
                      aria-label={`סמן את ${item.text} כבוצעה`}
                      title="סמן כבוצעה"
                    >
                      <CheckCircle size={18} />
                    </button>
                  ) : (
                    <span className="w-7 h-7 rounded-full border-2 border-[#C9A84C]/30 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[#0D1B2A] leading-snug">{item.text}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-gray-400">
                      <span className="bg-[#FAF6EE] rounded-md px-1.5 py-0.5 text-[#9B7A2F] font-bold">{item.group}</span>
                      <span>{item.context}</span>
                      {item.dueDate && <><span>·</span><span>{new Date(`${item.dueDate}T12:00:00`).toLocaleDateString('he-IL')}</span></>}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button onClick={() => { setIsTasksSummaryOpen(false); setTab('tasks'); }} className="mt-4 w-full bg-[#0D1B2A] text-white rounded-xl py-3 text-sm font-bold">
              פתח את מסך המשימות המלא
            </button>
          </div>
        </div>
      )}

      {isRebbeEditOpen && (
        <div className="fixed inset-0 bg-black/50 z-[200] flex items-end md:items-center justify-center p-0 md:p-4" onClick={(e) => e.target === e.currentTarget && setIsRebbeEditOpen(false)}>
          <div className="bg-[#FAF6EE] rounded-t-3xl md:rounded-3xl p-5 pb-10 md:pb-5 w-full max-w-[760px] max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom duration-300">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-5 md:hidden" />
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="font-['Frank_Ruhl_Libre'] text-xl font-bold text-[#0D1B2A]">✉️ כתיבה לרבי ודו״ח פעילות</h2>
              <button onClick={() => setIsRebbeEditOpen(false)} className="p-2 bg-white rounded-full shadow-sm" aria-label="סגור"><X size={16} /></button>
            </div>
            <form onSubmit={handleRebbeSave} className="bg-white rounded-2xl border border-[#EDE6D6] p-4 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">תאריך הוצאת מכתב או מייל</label>
                <input type="date" name="date" required defaultValue={rebbeDate?.toISOString().split('T')[0]}
                  className="w-full bg-white border-[1.5px] border-[#EDE6D6] rounded-xl px-3 py-2.5 text-sm text-[#0D1B2A] outline-none focus:border-[#C9A84C]" />
                </div>
                <button type="submit" className="bg-gradient-to-br from-[#C9A84C] to-[#9B7A2F] text-white rounded-xl px-5 py-2.5 font-bold shadow-md active:scale-95 transition-transform">
                  שמור כתאריך האחרון
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-[#EDE6D6] p-4">
              <h3 className="font-bold text-[#0D1B2A]">יצירת דו״ח לכתיבה</h3>
              <p className="text-[11px] text-gray-500 mt-1 mb-3">מרכז את המשימות שבוצעו, המשימות הפתוחות, התרומות ומצב החשבון. אפשר לערוך את המלל לפני ההורדה.</p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <label className="text-[11px] font-bold text-gray-500">מתאריך<input type="date" value={rebbeReportFrom} onChange={e => setRebbeReportFrom(e.target.value)} className="mt-1 w-full border border-[#EDE6D6] rounded-xl px-3 py-2 text-sm" /></label>
                <label className="text-[11px] font-bold text-gray-500">עד תאריך<input type="date" value={rebbeReportTo} onChange={e => setRebbeReportTo(e.target.value)} className="mt-1 w-full border border-[#EDE6D6] rounded-xl px-3 py-2 text-sm" /></label>
              </div>
              <button onClick={buildRebbeReport} className="w-full bg-[#0D1B2A] text-white rounded-xl py-3 text-sm font-bold">צור דו״ח מהנתונים</button>
              {rebbeReportText && <>
                <textarea value={rebbeReportText} onChange={e => setRebbeReportText(e.target.value)} rows={18} dir="rtl" className="mt-3 w-full bg-[#FAF6EE] border border-[#EDE6D6] rounded-xl p-3 text-sm leading-relaxed outline-none focus:border-[#C9A84C]" />
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button onClick={async () => { await navigator.clipboard.writeText(rebbeReportText); setRebbeReportCopied(true); }} className="flex items-center justify-center gap-2 border border-[#C9A84C] text-[#9B7A2F] rounded-xl py-2.5 text-sm font-bold"><Copy size={15} /> {rebbeReportCopied ? 'הועתק' : 'העתק'}</button>
                  <button onClick={downloadRebbeReport} className="flex items-center justify-center gap-2 bg-[#C9A84C] text-white rounded-xl py-2.5 text-sm font-bold"><Download size={15} /> הורד דו״ח</button>
                </div>
              </>}
            </div>
          </div>
        </div>
      )}

      {renderMethodModal()}

      {selectedDonor && <ProfileModal name={selectedDonor} onClose={() => setSelectedDonor(null)} backLabel="דף הבית" />}
      {selectedHoliday && <HolidayModal holiday={selectedHoliday} onClose={() => setSelectedHoliday(null)} backLabel="דף הבית" />}
      {isDateConverterOpen && <DateConverterModal onClose={() => setIsDateConverterOpen(false)} />}
      {thankYouInfo && <ThankYouModal donorName={thankYouInfo.name} amount={thankYouInfo.amount} phone={thankYouInfo.phone} onClose={() => setThankYouInfo(null)} />}
      {letterInfo && (
        <ThankYouLetterModal
          donorName={letterInfo.name}
          amount={letterInfo.amount}
          date={letterInfo.date}
          phone={letterInfo.phone}
          onClose={() => setLetterInfo(null)}
        />
      )}
      {isHkOpen && <StandingOrdersModal onClose={() => setIsHkOpen(false)} />}
    </div>
  );
}
