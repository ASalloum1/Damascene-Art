/**
 * Throwaway UI Prototype for Issue #87 (Wayfinder Map #57):
 * Approved Design B (Split Workbench) for Manager Home Page
 * (Branch Manager, Online Manager, Stores Manager/Admin).
 *
 * Revisions applied per Owner Reviews #11, #17, #19:
 * 1. Design B locked as the single layout (Variants A & C and A/B/C switcher removed).
 * 2. Online Manager 3-section Treasury Popup preserved verbatim (approved & locked).
 * 3. Branch 3-section Treasury Popup refactored to match Online's clarity with zero repeated numbers:
 *    - Section 1: Branch daily accounts (Opening + POS - Branch Returns - Expenses = Subtotal before Online)
 *    - Section 2: Online movements with branch today (Received from Online - Online Returns Paid = Net Online Impact)
 *    - Section 3: Final Calculated Branch Treasury = Sec 1 + Sec 2 (plus Inflows/Outflows & live Cash Count status)
 * 4. Central Warehouse removed from Sales/Treasury Sites Comparison table and Financial Audit site tabs (4 sales sites only).
 * 5. Fixed #settle-branch-select and all <select> controls with custom centered chevron and uniform 40px height.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  Banknote,
  BarChart2,
  Bell,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Eye,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  PlusCircle,
  ReceiptText,
  RotateCcw,
  Send,
  Store,
  Sun,
  Truck,
  Undo2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { Icon } from '../components/SvgIcons.jsx';
import {
  ADMIN_MOVEMENT_META,
  BUSINESS_DATE_DISPLAY,
  MANAGEMENT_DISBURSEMENT_CATEGORIES,
  ROLE_META,
  ROLES,
  SIDEBAR_MENUS,
  calcBranchAccounting,
  calcManagementTreasury,
  calcOnlineAccounting,
  calcReceivableTotal,
  calcTreasury,
  createInitialManagementTreasury,
  createInitialNotifications,
  createInitialSites,
  createInitialTasks,
  fmtMoney,
  fmtNum,
  fmtSignedMoney,
  getCashCountStatus,
} from './ManagerHomePrototypeData.js';
import styles from './ManagerHomePrototype.module.css';

function detectPrototypeKey() {
  if (typeof window === 'undefined') return 'manager-home';
  const param = new URLSearchParams(window.location.search).get('prototype');
  if (param === 'treasury-withdrawal') return 'treasury-withdrawal';
  if (window.location.pathname.endsWith('/prototype/treasury-withdrawal')) return 'treasury-withdrawal';
  return 'manager-home';
}

function readParam(name, allowed, fallback) {
  if (typeof window === 'undefined') return fallback;
  const val = new URLSearchParams(window.location.search).get(name);
  return allowed.includes(val) ? val : fallback;
}

function readInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  const param = new URLSearchParams(window.location.search).get('theme');
  if (param === 'light' || param === 'dark') return param;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function TaskGlyph({ category, size = 18 }) {
  if (category === 'intervention') return <AlertTriangle size={size} aria-hidden="true" />;
  if (category === 'settlement') return <ReceiptText size={size} aria-hidden="true" />;
  if (category === 'transfer') return <Truck size={size} aria-hidden="true" />;
  if (category === 'shipping' || category === 'fulfillment' || category === 'incoming') {
    return <PackageCheck size={size} aria-hidden="true" />;
  }
  return <ClipboardCheck size={size} aria-hidden="true" />;
}

function DirectionalArrow({ isEn, size = 14 }) {
  return isEn ? <ArrowRight size={size} aria-hidden="true" /> : <ArrowLeft size={size} aria-hidden="true" />;
}

function taskToneFor(task) {
  if (task.priority === 'urgent') return 'danger';
  if (task.priority === 'high') return 'warning';
  return 'info';
}

function pillClass(tone) {
  if (tone === 'danger') return styles.pillDanger;
  if (tone === 'warning') return styles.pillWarning;
  if (tone === 'success') return styles.pillSuccess;
  if (tone === 'info') return styles.pillInfo;
  if (tone === 'gold') return styles.pillGold;
  return styles.pillNeutral;
}

export default function ManagerHomePrototype() {
  const [protoKey] = useState(detectPrototypeKey);
  const defaultRole = protoKey === 'treasury-withdrawal' ? 'admin' : 'branch';
  const [role, setRole] = useState(() => readParam('role', ROLES, defaultRole));
  const [activePage, setActivePage] = useState(() => readParam('page', ['home', 'reports'], 'home'));
  const [lang, setLang] = useState(() => readParam('lang', ['ar', 'en'], 'ar'));
  const [theme, setTheme] = useState(readInitialTheme);
  const [simulateEmpty, setSimulateEmpty] = useState(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('empty') === '1'
  ));

  const [sites, setSites] = useState(createInitialSites);
  const [mgmtTreasury, setMgmtTreasury] = useState(createInitialManagementTreasury);
  const [tasks, setTasks] = useState(createInitialTasks);
  const [notificationsByRole, setNotificationsByRole] = useState(createInitialNotifications);
  const [taskFilter, setTaskFilter] = useState('all');
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [mutated, setMutated] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [readNotifs, setReadNotifs] = useState({});

  const settlementSeqRef = useRef(41);
  const adminSeqRef = useRef(2);
  const popoverRef = useRef(null);
  const isEn = lang === 'en';

  useEffect(() => {
    document.documentElement.dir = isEn ? 'ltr' : 'rtl';
    document.documentElement.lang = lang;
    const pageTitleAr = activePage === 'reports' ? 'إدارة الخزائن' : 'الرئيسية';
    const pageTitleEn = activePage === 'reports' ? 'Treasury Management' : 'Home';
    document.title = isEn
      ? `Damascene Art: ${pageTitleEn} (${ROLE_META[role].en.label})`
      : `الفن الدمشقي: ${pageTitleAr} (${ROLE_META[role].ar.label})`;
  }, [isEn, lang, role, activePage]);

  useEffect(() => {
    document.body.dataset.theme = theme;
    return () => { delete document.body.dataset.theme; };
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('prototype', protoKey);
    params.delete('variant');
    params.set('role', role);
    params.set('lang', lang);
    params.set('theme', theme);
    if (activePage !== 'home') params.set('page', activePage);
    else params.delete('page');
    if (simulateEmpty) params.set('empty', '1');
    else params.delete('empty');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [protoKey, role, lang, theme, activePage, simulateEmpty]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setModal(null);
        setNotifOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!notifOpen && !accountOpen) return undefined;
    function onPointerDown(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setNotifOpen(false);
        setAccountOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [notifOpen, accountOpen]);

  const roleCopy = ROLE_META[role][lang];
  const siteMap = useMemo(() => Object.fromEntries(sites.map((s) => [s.id, s])), [sites]);
  const branchSite = siteMap.midan;
  const onlineSite = siteMap.online;
  const physicalBranches = useMemo(() => sites.filter((s) => s.kind === 'branch'), [sites]);

  const branchAcct = useMemo(() => calcBranchAccounting(branchSite), [branchSite]);
  const onlineAcct = useMemo(
    () => calcOnlineAccounting(onlineSite, physicalBranches),
    [onlineSite, physicalBranches],
  );
  const mgmtAcct = useMemo(() => calcManagementTreasury(mgmtTreasury), [mgmtTreasury]);

  const adminTotals = useMemo(() => {
    const branchPosSales = physicalBranches.reduce((sum, s) => sum + s.grossSales, 0);
    const branchPosRefunds = physicalBranches.reduce((sum, s) => sum + (s.posRefundsPaidAtSite || 0), 0);
    const totalTreasury = sites.reduce((sum, s) => sum + calcTreasury(s), 0);
    const cashAlertCount = sites.filter((s) => getCashCountStatus(s, lang).hasAlert).length;
    return {
      onlineGross: onlineAcct.grossSales,
      onlineDirectNet: onlineAcct.directDailyNetSales,
      onlineDirectRefunds: onlineAcct.directShippingRefunds,
      onlineBranchRefundsToday: onlineAcct.branchRefundsToday,
      onlinePaidToBranchesToday: onlineAcct.paidToBranchesToday,
      branchPosSales,
      branchPosRefunds,
      totalTreasury,
      cashAlertCount,
      totalRecAvail: onlineAcct.recAvailable,
      totalRecTransit: onlineAcct.recInTransit,
      totalRecVerify: onlineAcct.recVerifying,
      totalReceivables: onlineAcct.recTotal,
    };
  }, [onlineAcct, physicalBranches, sites, lang]);

  const roleTasks = useMemo(() => {
    if (simulateEmpty) return [];
    return tasks.filter((t) => t.role === role && t.status === 'open');
  }, [role, simulateEmpty, tasks]);

  const scopedTasks = useMemo(() => {
    if (taskFilter === 'all') return roleTasks;
    return roleTasks.filter((t) => t.category === taskFilter);
  }, [roleTasks, taskFilter]);

  const roleNotifications = notificationsByRole[role] || [];
  const unreadNotifCount = roleNotifications.filter((n) => n.unread && !readNotifs[n.id]).length;

  function switchRole(nextRole) {
    setRole(nextRole);
    setTaskFilter('all');
    setExpandedTaskId(null);
    setModal(null);
    setNotifOpen(false);
    setAccountOpen(false);
  }

  function resetDemo() {
    setSites(createInitialSites());
    setMgmtTreasury(createInitialManagementTreasury());
    setTasks(createInitialTasks());
    setNotificationsByRole(createInitialNotifications());
    setReadNotifs({});
    settlementSeqRef.current = 41;
    adminSeqRef.current = 2;
    setSimulateEmpty(false);
    setTaskFilter('all');
    setExpandedTaskId(null);
    setModal(null);
    setMutated(false);
    setToast(isEn ? 'Demo state reset to initial operational snapshot.' : 'تمت إعادة ضبط بيانات النموذج إلى حالتها الأولية.');
  }

  function completeTask(taskId, messageAr, messageEn) {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: 'done' } : t)));
    setMutated(true);
    setExpandedTaskId(null);
    setModal(null);
    setToast(isEn ? messageEn : messageAr);
  }

  function handleBranchConfirmSettlement(task, receivedAmount) {
    const sent = task.sentAmount || 200;
    const received = Math.max(0, Math.min(sent, Number(receivedAmount) || 0));
    const shortfall = sent - received;
    setSites((prev) => prev.map((site) => {
      if (site.id !== 'midan') return site;
      return {
        ...site,
        settlementsReceivedToday: (site.settlementsReceivedToday || 0) + received,
        receivableInTransit: Math.max(0, site.receivableInTransit - sent),
        receivableVerifying: site.receivableVerifying + shortfall,
        movements: [
          ...site.movements,
          {
            id: `MV-LIVE-${Date.now()}`,
            time: '14:35',
            kind: 'in',
            category: 'settlement',
            amount: received,
            ref: task.ref,
            ar: shortfall > 0
              ? `استلام جزئي للدفعة ${task.ref} من المتجر الإلكتروني (${fmtMoney(received, 'ar')} من ${fmtMoney(sent, 'ar')}، فرق ${fmtMoney(shortfall, 'ar')} قيد التحقق)`
              : `استلام كامل للدفعة ${task.ref} من المتجر الإلكتروني وإضافتها لحركات الأونلاين والداخل`,
            en: shortfall > 0
              ? `Partial receipt on ${task.ref} from Online Store (${fmtMoney(received, 'en')} of ${fmtMoney(sent, 'en')}, ${fmtMoney(shortfall, 'en')} verifying)`
              : `Full settlement receipt ${task.ref} from Online Store added to inflows`,
          },
        ],
      };
    }));
    completeTask(
      task.id,
      shortfall > 0
        ? `تم تسجيل استلام ${fmtMoney(received, 'ar')} ضمن حركات الأونلاين وداخل خزينة فرع الميدان وبقي ${fmtMoney(shortfall, 'ar')} قيد التحقق مع إشعار مدير المتاجر.`
        : `تم تأكيد استلام ${fmtMoney(received, 'ar')} من الأونلاين وتحديث خزينة فرع الميدان وتخفيض المستحق.`,
      shortfall > 0
        ? `Recorded ${fmtMoney(received, 'en')} into Al-Midan inflows; ${fmtMoney(shortfall, 'en')} moved to verification and Admin notified.`
        : `Confirmed ${fmtMoney(received, 'en')} received from Online into Al-Midan treasury and reduced receivable.`,
    );
  }

  function handleOnlineSendSettlement(targetSiteId, amountInput, taskId = null) {
    const target = siteMap[targetSiteId];
    if (!target) return;
    const amount = Math.max(1, Math.min(target.receivableAvailable, Number(amountInput) || 0));
    if (amount <= 0) return;

    settlementSeqRef.current += 1;
    const refCode = `ST-${String(settlementSeqRef.current).padStart(4, '0')}`;
    const timeStr = `14:${String(35 + (settlementSeqRef.current % 20)).padStart(2, '0')}`;

    setSites((prev) => prev.map((site) => {
      if (site.id === targetSiteId) {
        return {
          ...site,
          receivableAvailable: site.receivableAvailable - amount,
          receivableInTransit: site.receivableInTransit + amount,
        };
      }
      if (site.id === 'online') {
        return {
          ...site,
          settlementPaymentsToday: [
            ...(site.settlementPaymentsToday || []),
            {
              id: `SP-${settlementSeqRef.current}-${Date.now()}`,
              ref: refCode,
              branchId: target.id,
              branchAr: target.arName,
              branchEn: target.enName,
              time: timeStr,
              amount,
            },
          ],
          movements: [
            ...site.movements,
            {
              id: `MV-SEND-${Date.now()}-${settlementSeqRef.current}`,
              time: timeStr,
              kind: 'out',
              category: 'settlement',
              amount,
              ref: refCode,
              ar: `تسديد لـ${target.arName} (${refCode} · بالطريق)`,
              en: `Settlement paid to ${target.enName} (${refCode} · in transit)`,
            },
          ],
        };
      }
      return site;
    }));
    setMutated(true);
    if (taskId) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: 'done' } : t)));
    }
    setExpandedTaskId(null);
    setModal(null);
    setToast(
      isEn
        ? `Paid ${fmtMoney(amount, 'en')} (${refCode}) to ${target.enName}. Added to today's branch settlements and deducted from Online treasury.`
        : `تم دفع وإرسال ${fmtMoney(amount, 'ar')} (${refCode}) إلى ${target.arName} وأُضيفت لحركات الدفع اليوم في كشف خزينة الأونلاين.`,
    );
  }

  function handleAdminResolveShortfall(task, outcome) {
    setSites((prev) => prev.map((site) => {
      if (site.id !== 'babtouma') return site;
      const verifying = site.receivableVerifying;
      if (outcome === 'received_later') {
        return {
          ...site,
          settlementsReceivedToday: (site.settlementsReceivedToday || 0) + verifying,
          receivableVerifying: 0,
          movements: [
            ...site.movements,
            {
              id: `MV-RES-${Date.now()}`,
              time: '14:40',
              kind: 'in',
              category: 'settlement',
              amount: verifying,
              ref: task.ref,
              ar: `استلام لاحق للفرق ${fmtMoney(verifying, 'ar')} على الدفعة ${task.ref} وإغلاق التحقق`,
              en: `Late receipt of ${fmtMoney(verifying, 'en')} on ${task.ref}; verification closed`,
            },
          ],
        };
      }
      return {
        ...site,
        receivableVerifying: 0,
        receivableAvailable: site.receivableAvailable + verifying,
      };
    }));
    completeTask(
      task.id,
      outcome === 'received_later'
        ? 'تم تثبيت استلام الـ 20 $ لاحقاً وإضافتها لداخل خزينة باب توما وإغلاق التحقق.'
        : 'تم تثبيت نتيجة التحقق: الـ 20 $ لن تصل وأصبحت متاحة الآن للتسديد بدفعة جديدة.',
      outcome === 'received_later'
        ? 'Recorded late receipt of $20 into Bab Touma inflows and closed verification.'
        : 'Verification recorded: $20 will not arrive and is now available for a new settlement.',
    );
  }

  function handleSaveCashCount(siteId, countedValue) {
    const site = siteMap[siteId];
    if (!site) return;
    const calculated = calcTreasury(site);
    const counted = Number(countedValue);
    if (Number.isNaN(counted) || counted < 0) return;
    const diff = counted - calculated;
    setSites((prev) => prev.map((s) => (
      s.id === siteId
        ? {
            ...s,
            lastCashCount: {
              amount: counted,
              calculatedAtCount: calculated,
              time: '14:42',
              byAr: roleCopy.userName,
              byEn: ROLE_META[role].en.userName,
            },
          }
        : s
    )));
    setMutated(true);
    setModal(null);
    if (diff === 0) {
      setToast(
        isEn
          ? `Cash count saved (${fmtMoney(counted, 'en')} matched calculated balance). Logged without admin alert.`
          : `تم حفظ العدّ الفعلي (${fmtMoney(counted, 'ar')} مطابق للرصيد المحسوب) في السجل دون إرسال إشعار فرق.`,
      );
    } else {
      const diffLabelAr = diff < 0 ? `نقص ${fmtMoney(Math.abs(diff), 'ar')}` : `زيادة ${fmtMoney(diff, 'ar')}`;
      const diffLabelEn = diff < 0 ? `${fmtMoney(Math.abs(diff), 'en')} shortage` : `${fmtMoney(diff, 'en')} surplus`;
      setToast(
        isEn
          ? `Cash count saved with ${diffLabelEn}. Stores Manager has been notified to inspect movements.`
          : `تم حفظ العدّ الفعلي مع ${diffLabelAr} وإرسال إشعار لمدير المتاجر لفتح التفاصيل.`,
      );
    }
  }

  function nextAdminMeta(prefix) {
    adminSeqRef.current += 1;
    const seq = adminSeqRef.current;
    const totalMinutes = 14 * 60 + 42 + seq;
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    const time = `${hh}:${mm}`;
    const ref = `${prefix}-${String(seq).padStart(4, '0')}`;
    return { seq, ref, time };
  }

  function notifySiteManager(site, tone, ar, en, time) {
    const targetRole = site.id === 'online' ? 'online' : site.id === 'midan' ? 'branch' : null;
    if (!targetRole) return;
    setNotificationsByRole((prev) => ({
      ...prev,
      [targetRole]: [
        {
          id: `n-live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          time,
          unread: true,
          tone,
          openSiteId: site.id,
          ar,
          en,
        },
        ...(prev[targetRole] || []),
      ],
    }));
  }

  function handleWithdrawSite({ siteId, withdrawAmount, countedCash, closeVariance, varianceReason, note }) {
    if (role !== 'admin') return;
    const site = siteMap[siteId];
    if (!site) return;

    const calculated = calcTreasury(site);
    const amount = Number(withdrawAmount);
    const hasCount = countedCash !== null && countedCash !== undefined && countedCash !== '' && !Number.isNaN(Number(countedCash));
    const counted = hasCount ? Number(countedCash) : null;
    const diff = hasCount ? counted - calculated : 0;
    const applyVariance = hasCount && diff !== 0 && Boolean(closeVariance);

    const maxAllowed = !hasCount
      ? Math.max(0, calculated)
      : applyVariance
        ? Math.max(0, counted)
        : Math.max(0, Math.min(counted, calculated));

    if (Number.isNaN(amount) || amount <= 0 || amount > maxAllowed) return;
    if (applyVariance && !varianceReason?.trim()) return;

    const vaMeta = applyVariance ? nextAdminMeta('VA') : null;
    const wdMeta = nextAdminMeta('WD');
    const actorAr = ROLE_META.admin.ar.userName;
    const actorEn = ROLE_META.admin.en.userName;
    const remainingBook = (applyVariance ? counted : calculated) - amount;
    const cleanNote = note?.trim() || '';
    const cleanReason = varianceReason?.trim() || '';

    const siteNewMovements = [];
    if (applyVariance && vaMeta) {
      siteNewMovements.push({
        id: vaMeta.ref,
        ref: vaMeta.ref,
        time: vaMeta.time,
        seq: vaMeta.seq,
        type: 'treasury_variance_adjustment',
        kind: diff >= 0 ? 'in' : 'out',
        amount: Math.abs(diff),
        signedAmount: diff,
        siteId: site.id,
        siteAr: site.arName,
        siteEn: site.enName,
        actorAr,
        actorEn,
        noteAr: cleanReason,
        noteEn: cleanReason,
        auditAr: `عدّ فعلي ${fmtMoney(counted, 'ar')} مقابل الرصيد المحسوب ${fmtMoney(calculated, 'ar')}`,
        auditEn: `Counted ${fmtMoney(counted, 'en')} vs calculated ${fmtMoney(calculated, 'en')}`,
        reversedByRef: null,
        reversesRef: null,
      });
    }

    siteNewMovements.push({
      id: wdMeta.ref,
      ref: wdMeta.ref,
      time: wdMeta.time,
      seq: wdMeta.seq,
      type: 'treasury_withdrawal',
      kind: 'out',
      amount,
      signedAmount: -amount,
      siteId: site.id,
      siteAr: site.arName,
      siteEn: site.enName,
      actorAr,
      actorEn,
      noteAr: cleanNote || 'سحب نقدي إلى خزينة الإدارة',
      noteEn: cleanNote || 'Cash withdrawal to Management Treasury',
      reversedByRef: null,
      reversesRef: null,
    });

    setSites((prev) => prev.map((s) => {
      if (s.id !== site.id) return s;
      let nextCashCount = s.lastCashCount;
      if (hasCount) {
        nextCashCount = {
          amount: counted - amount,
          calculatedAtCount: remainingBook,
          time: wdMeta.time,
          byAr: actorAr,
          byEn: actorEn,
        };
      }
      return {
        ...s,
        adminMovements: [...(s.adminMovements || []), ...siteNewMovements],
        lastCashCount: nextCashCount,
      };
    }));

    setMgmtTreasury((prev) => ({
      ...prev,
      movements: [
        ...prev.movements,
        {
          id: wdMeta.ref,
          ref: wdMeta.ref,
          time: wdMeta.time,
          seq: wdMeta.seq,
          type: 'treasury_withdrawal',
          category: null,
          kind: 'in',
          amount,
          signedAmount: amount,
          siteId: site.id,
          siteAr: site.arName,
          siteEn: site.enName,
          actorAr,
          actorEn,
          noteAr: cleanNote || `سحب نقدي من ${site.arName}`,
          noteEn: cleanNote || `Cash withdrawal from ${site.enName}`,
          reversedByRef: null,
          reversesRef: null,
        },
      ],
    }));

    notifySiteManager(
      site,
      'gold',
      `سحب ${actorAr} مبلغ ${fmtMoney(amount, 'ar')} (${wdMeta.ref}) من خزينة ${site.arName}. الرصيد المتبقي الآن ${fmtMoney(remainingBook, 'ar')}.`,
      `${actorEn} withdrew ${fmtMoney(amount, 'en')} (${wdMeta.ref}) from ${site.enName}. Remaining balance: ${fmtMoney(remainingBook, 'en')}.`,
      wdMeta.time,
    );

    setMutated(true);
    setModal(null);
    setToast(
      isEn
        ? `Withdrew ${fmtMoney(amount, 'en')} (${wdMeta.ref}) from ${site.enName} into Management Treasury. Remaining balance: ${fmtMoney(remainingBook, 'en')}.${applyVariance ? ` Variance adjustment ${fmtSignedMoney(diff, 'en')} (${vaMeta.ref}) applied to store.` : ''}`
        : `تم سحب ${fmtMoney(amount, 'ar')} (${wdMeta.ref}) من ${site.arName} إلى خزينة الإدارة. الرصيد المتبقي في المتجر ${fmtMoney(remainingBook, 'ar')}.${applyVariance ? ` (مع تسوية فرق جرد ${fmtSignedMoney(diff, 'ar')} برقم ${vaMeta.ref}).` : ''}`,
    );
  }

  function handleMgmtDisburse({ categoryId, amountInput, note }) {
    if (role !== 'admin') return;
    const cat = MANAGEMENT_DISBURSEMENT_CATEGORIES.find((c) => c.id === categoryId);
    const amount = Number(amountInput);
    const cleanNote = note?.trim() || '';
    if (!cat || Number.isNaN(amount) || amount <= 0 || amount > mgmtAcct.balance) return;
    if (cat.noteRequired && !cleanNote) return;

    const meta = nextAdminMeta('MT');
    const actorAr = ROLE_META.admin.ar.userName;
    const actorEn = ROLE_META.admin.en.userName;

    setMgmtTreasury((prev) => ({
      ...prev,
      movements: [
        ...prev.movements,
        {
          id: meta.ref,
          ref: meta.ref,
          time: meta.time,
          seq: meta.seq,
          type: 'disbursement',
          category: cat.id,
          kind: 'out',
          amount,
          signedAmount: -amount,
          siteId: null,
          siteAr: null,
          siteEn: null,
          actorAr,
          actorEn,
          noteAr: cleanNote || cat.ar,
          noteEn: cleanNote || cat.en,
          reversedByRef: null,
          reversesRef: null,
        },
      ],
    }));

    setMutated(true);
    setModal(null);
    setToast(
      isEn
        ? `Disbursed ${fmtMoney(amount, 'en')} (${meta.ref}) from Management Treasury under "${cat.en}".`
        : `تم صرف ${fmtMoney(amount, 'ar')} (${meta.ref}) من خزينة الإدارة ضمن فئة «${cat.ar}».`,
    );
  }

  function handleMgmtFundSite({ targetSiteId, amountInput, note }) {
    if (role !== 'admin') return;
    const site = siteMap[targetSiteId];
    const amount = Number(amountInput);
    const cleanNote = note?.trim() || '';
    if (!site || Number.isNaN(amount) || amount <= 0 || amount > mgmtAcct.balance) return;

    const meta = nextAdminMeta('FD');
    const actorAr = ROLE_META.admin.ar.userName;
    const actorEn = ROLE_META.admin.en.userName;
    const newSiteBalance = calcTreasury(site) + amount;

    setMgmtTreasury((prev) => ({
      ...prev,
      movements: [
        ...prev.movements,
        {
          id: meta.ref,
          ref: meta.ref,
          time: meta.time,
          seq: meta.seq,
          type: 'site_cash_funding',
          category: null,
          kind: 'out',
          amount,
          signedAmount: -amount,
          siteId: site.id,
          siteAr: site.arName,
          siteEn: site.enName,
          actorAr,
          actorEn,
          noteAr: cleanNote || `تحويل عهدة نقدية إلى ${site.arName}`,
          noteEn: cleanNote || `Cash float transfer to ${site.enName}`,
          reversedByRef: null,
          reversesRef: null,
        },
      ],
    }));

    setSites((prev) => prev.map((s) => (
      s.id === site.id
        ? {
            ...s,
            adminMovements: [
              ...(s.adminMovements || []),
              {
                id: meta.ref,
                ref: meta.ref,
                time: meta.time,
                seq: meta.seq,
                type: 'site_cash_funding',
                kind: 'in',
                amount,
                signedAmount: amount,
                siteId: site.id,
                siteAr: site.arName,
                siteEn: site.enName,
                actorAr,
                actorEn,
                noteAr: cleanNote || 'استلام عهدة نقدية من خزينة الإدارة',
                noteEn: cleanNote || 'Cash float received from Management Treasury',
                reversedByRef: null,
                reversesRef: null,
              },
            ],
          }
        : s
    )));

    notifySiteManager(
      site,
      'info',
      `حوّل ${actorAr} عهدة إلى خزينة ${site.arName} بمبلغ ${fmtMoney(amount, 'ar')} (${meta.ref}). الرصيد المحسوب الآن ${fmtMoney(newSiteBalance, 'ar')}.`,
      `${actorEn} transferred ${fmtMoney(amount, 'en')} float to ${site.enName} treasury (${meta.ref}). New balance: ${fmtMoney(newSiteBalance, 'en')}.`,
      meta.time,
    );

    setMutated(true);
    setModal(null);
    setToast(
      isEn
        ? `Transferred ${fmtMoney(amount, 'en')} float (${meta.ref}) to ${site.enName} from Management Treasury.`
        : `تم تحويل عهدة إلى ${site.arName} بمبلغ ${fmtMoney(amount, 'ar')} (${meta.ref}) من خزينة الإدارة وإشعار مدير المتجر.`,
    );
  }

  function handleMgmtDirectDeposit({ amountInput, note }) {
    if (role !== 'admin') return;
    const amount = Number(amountInput);
    const cleanNote = note?.trim() || '';
    if (Number.isNaN(amount) || amount <= 0 || !cleanNote) return;

    const meta = nextAdminMeta('DP');
    const actorAr = ROLE_META.admin.ar.userName;
    const actorEn = ROLE_META.admin.en.userName;

    setMgmtTreasury((prev) => ({
      ...prev,
      movements: [
        ...prev.movements,
        {
          id: meta.ref,
          ref: meta.ref,
          time: meta.time,
          seq: meta.seq,
          type: 'direct_deposit',
          category: null,
          kind: 'in',
          amount,
          signedAmount: amount,
          siteId: null,
          siteAr: null,
          siteEn: null,
          actorAr,
          actorEn,
          noteAr: cleanNote,
          noteEn: cleanNote,
          reversedByRef: null,
          reversesRef: null,
        },
      ],
    }));

    setMutated(true);
    setModal(null);
    setToast(
      isEn
        ? `Recorded direct deposit of ${fmtMoney(amount, 'en')} (${meta.ref}) into Management Treasury.`
        : `تم تسجيل إيداع مباشر بقيمة ${fmtMoney(amount, 'ar')} (${meta.ref}) في خزينة الإدارة.`,
    );
  }

  function handleReverseMovement({ movementRef, reason }) {
    if (role !== 'admin') return;
    const cleanReason = reason?.trim() || '';
    if (!cleanReason) return;

    const mgmtMatch = mgmtTreasury.movements.find((m) => m.ref === movementRef && !m.reversedByRef && m.type !== 'movement_reversal');
    let siteMatch = null;
    for (const s of sites) {
      const mv = (s.adminMovements || []).find((m) => m.ref === movementRef && !m.reversedByRef && m.type !== 'movement_reversal');
      if (mv) {
        siteMatch = { site: s, movement: mv };
        break;
      }
    }

    if (!mgmtMatch && !siteMatch) return;

    const mgmtDelta = mgmtMatch ? -mgmtMatch.signedAmount : 0;
    const siteDelta = siteMatch ? -siteMatch.movement.signedAmount : 0;

    if (mgmtMatch && mgmtAcct.balance + mgmtDelta < 0) return;
    if (siteMatch && calcTreasury(siteMatch.site) + siteDelta < 0) return;

    const revMeta = nextAdminMeta('REV');
    const actorAr = ROLE_META.admin.ar.userName;
    const actorEn = ROLE_META.admin.en.userName;

    if (mgmtMatch) {
      setMgmtTreasury((prev) => ({
        ...prev,
        movements: [
          ...prev.movements.map((m) => (m.ref === movementRef ? { ...m, reversedByRef: revMeta.ref } : m)),
          {
            id: revMeta.ref,
            ref: revMeta.ref,
            time: revMeta.time,
            seq: revMeta.seq,
            type: 'movement_reversal',
            targetType: mgmtMatch.type,
            category: mgmtMatch.category || null,
            kind: mgmtDelta >= 0 ? 'in' : 'out',
            amount: Math.abs(mgmtDelta),
            signedAmount: mgmtDelta,
            siteId: mgmtMatch.siteId || null,
            siteAr: mgmtMatch.siteAr || null,
            siteEn: mgmtMatch.siteEn || null,
            actorAr,
            actorEn,
            noteAr: `عكس ${movementRef}: ${cleanReason}`,
            noteEn: `Reversal of ${movementRef}: ${cleanReason}`,
            reversedByRef: null,
            reversesRef: movementRef,
          },
        ],
      }));
    }

    if (siteMatch) {
      const targetSite = siteMatch.site;
      const newSiteBalance = calcTreasury(targetSite) + siteDelta;
      setSites((prev) => prev.map((s) => {
        if (s.id !== targetSite.id) return s;
        return {
          ...s,
          adminMovements: [
            ...(s.adminMovements || []).map((m) => (m.ref === movementRef ? { ...m, reversedByRef: revMeta.ref } : m)),
            {
              id: revMeta.ref,
              ref: revMeta.ref,
              time: revMeta.time,
              seq: revMeta.seq,
              type: 'movement_reversal',
              targetType: siteMatch.movement.type,
              kind: siteDelta >= 0 ? 'in' : 'out',
              amount: Math.abs(siteDelta),
              signedAmount: siteDelta,
              siteId: targetSite.id,
              siteAr: targetSite.arName,
              siteEn: targetSite.enName,
              actorAr,
              actorEn,
              noteAr: `عكس ${movementRef}: ${cleanReason}`,
              noteEn: `Reversal of ${movementRef}: ${cleanReason}`,
              reversedByRef: null,
              reversesRef: movementRef,
            },
          ],
        };
      }));

      notifySiteManager(
        targetSite,
        'warning',
        `عكس ${actorAr} الحركة ${movementRef} بقيد ${revMeta.ref} (${fmtSignedMoney(siteDelta, 'ar')}) بسبب: ${cleanReason}. الرصيد الآن ${fmtMoney(newSiteBalance, 'ar')}.`,
        `${actorEn} reversed ${movementRef} via ${revMeta.ref} (${fmtSignedMoney(siteDelta, 'en')}). Reason: ${cleanReason}. Balance now ${fmtMoney(newSiteBalance, 'en')}.`,
        revMeta.time,
      );
    }

    setMutated(true);
    setModal(null);
    setToast(
      isEn
        ? `Posted append-only reversal ${revMeta.ref} for ${movementRef}.`
        : `تم تسجيل القيد العكسي ${revMeta.ref} للحركة ${movementRef} مع حفظ الحركة الأصلية في السجل.`,
    );
  }

  const filterCategories = useMemo(() => {
    const counts = roleTasks.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    }, {});
    if (role === 'branch') {
      return [
        { id: 'all', ar: 'الكل', en: 'All', count: roleTasks.length },
        { id: 'settlement', ar: 'دفعات', en: 'Settlements', count: counts.settlement || 0 },
        { id: 'transfer', ar: 'تحويلات', en: 'Transfers', count: counts.transfer || 0 },
        { id: 'fulfillment', ar: 'تجهيز أونلاين', en: 'Online Handoff', count: counts.fulfillment || 0 },
      ];
    }
    if (role === 'online') {
      return [
        { id: 'all', ar: 'الكل', en: 'All', count: roleTasks.length },
        { id: 'incoming', ar: 'قطع واردة', en: 'Incoming', count: counts.incoming || 0 },
        { id: 'shipping', ar: 'جاهز للشحن', en: 'Ready to Ship', count: counts.shipping || 0 },
        { id: 'review', ar: 'مراجعة منتجات', en: 'Product Reviews', count: counts.review || 0 },
        { id: 'settlement', ar: 'تسديد فروع', en: 'Settlements', count: counts.settlement || 0 },
      ];
    }
    return [
      { id: 'all', ar: 'الكل', en: 'All', count: roleTasks.length },
      { id: 'intervention', ar: 'فروقات وتدخل', en: 'Discrepancies', count: counts.intervention || 0 },
      { id: 'operations', ar: 'مهام تشغيلية', en: 'Operations', count: counts.operations || 0 },
    ];
  }, [role, roleTasks]);

  const sidebarItems = SIDEBAR_MENUS[role];
  const openTasksCount = roleTasks.length;

  return (
    <div className={styles.root} data-theme={theme} dir={isEn ? 'ltr' : 'rtl'}>
      {mobileMenuOpen ? (
        <div className={styles.sidebarBackdrop} onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      ) : null}

      {/* Approved Role Sidebar per Issue #59 */}
      <aside
        className={`${styles.sidebar} ${sidebarCollapsed ? styles.sidebarCollapsed : ''} ${mobileMenuOpen ? styles.sidebarMobileOpen : ''}`}
        aria-label={isEn ? 'Sidebar navigation' : 'القائمة الجانبية'}
      >
        <div className={styles.sidebarLogo}>
          <div className={styles.logoMark} aria-hidden="true">
            <Icon name="box" size={20} />
          </div>
          {!sidebarCollapsed || mobileMenuOpen ? (
            <div className={styles.logoText}>
              <span className={styles.logoName}>{isEn ? 'Damascene Art' : 'الفن الدمشقي'}</span>
              <span className={styles.logoSub}>{roleCopy.panelSub}</span>
            </div>
          ) : null}
          <button
            type="button"
            className={styles.mobileCloseBtn}
            onClick={() => setMobileMenuOpen(false)}
            aria-label={isEn ? 'Close navigation menu' : 'إغلاق القائمة الجانبية'}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className={styles.sidebarNav} aria-label={isEn ? 'Main menu' : 'القائمة الرئيسية'}>
          {sidebarItems.map((item) => {
            const isHome = item.id === 'home';
            const isReports = item.id === 'reports';
            const isActive = (activePage === 'home' && isHome) || (activePage === 'reports' && isReports);
            const label = isEn ? item.en : item.ar;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                aria-current={isActive ? 'page' : undefined}
                title={sidebarCollapsed && !mobileMenuOpen ? label : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (isHome) {
                    setActivePage('home');
                  } else if (isReports) {
                    setActivePage('reports');
                  } else {
                    setToast(
                      isEn
                        ? `«${label}» is outside this prototype scope.`
                        : `صفحة «${label}» خارج نطاق هذا النموذج التفاعلي.`,
                    );
                  }
                }}
              >
                <Icon name={item.icon} size={19} />
                {!sidebarCollapsed || mobileMenuOpen ? (
                  <>
                    <span className={styles.navLabel}>{label}</span>
                    {isHome && openTasksCount > 0 ? (
                      <span className={styles.navBadge}>{fmtNum(openTasksCount)}</span>
                    ) : null}
                  </>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <button
            type="button"
            className={styles.collapseBtn}
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? (isEn ? 'Expand sidebar' : 'توسيع القائمة') : (isEn ? 'Collapse sidebar' : 'طي القائمة')}
          >
            {isEn
              ? (sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />)
              : (sidebarCollapsed ? <ChevronLeft size={16} /> : <ChevronRight size={16} />)}
            {!sidebarCollapsed ? <span>{isEn ? 'Collapse' : 'طي القائمة'}</span> : null}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={styles.mainWrap}>
        <header className={styles.topbar}>
          <div className={styles.topbarStart}>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              onClick={() => setMobileMenuOpen(true)}
              aria-label={isEn ? 'Open navigation menu' : 'فتح القائمة الجانبية'}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <div className={styles.topbarBrand}>
              <span className={styles.topbarTitle}>
                {activePage === 'reports'
                  ? (isEn ? 'Treasury Management' : 'إدارة الخزائن')
                  : (isEn ? 'Home' : 'الرئيسية')}
              </span>
              <span className={styles.topbarDate}>
                {isEn ? `Business day ${BUSINESS_DATE_DISPLAY}` : `يوم العمل ${BUSINESS_DATE_DISPLAY}`}
              </span>
            </div>
          </div>

          <div className={styles.topbarControls} ref={popoverRef}>
            <div className={styles.roleSelectWrap}>
              <select
                className={styles.roleSelect}
                aria-label={isEn ? 'Switch manager role' : 'تبديل دور المدير'}
                value={role}
                onChange={(e) => switchRole(e.target.value)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_META[r][lang].label} ({fmtNum(SIDEBAR_MENUS[r].length)})
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className={styles.roleChevron} aria-hidden="true" />
            </div>

            <button
              type="button"
              className={styles.controlBtn}
              onClick={() => setLang((cur) => (cur === 'ar' ? 'en' : 'ar'))}
              aria-label={isEn ? 'Switch to Arabic' : 'التبديل إلى الإنكليزية'}
            >
              <Globe size={15} aria-hidden="true" />
              <span className={styles.controlBtnText}>{isEn ? 'العربية' : 'English'}</span>
            </button>

            <button
              type="button"
              className={styles.controlBtn}
              onClick={() => setTheme((cur) => (cur === 'light' ? 'dark' : 'light'))}
              aria-label={isEn ? 'Switch light or dark theme' : 'تبديل المظهر الفاتح والداكن'}
            >
              {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
              <span className={styles.controlBtnText}>
                {theme === 'dark' ? (isEn ? 'Light' : 'فاتح') : (isEn ? 'Dark' : 'داكن')}
              </span>
            </button>

            <div className={styles.iconPopoverWrap}>
              <button
                type="button"
                className={styles.bellBtn}
                aria-expanded={notifOpen}
                aria-label={isEn ? `Notifications (${unreadNotifCount} unread)` : `الإشعارات (${unreadNotifCount} غير مقروءة)`}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setAccountOpen(false);
                }}
              >
                <Bell size={16} aria-hidden="true" />
                {unreadNotifCount > 0 ? <span className={styles.bellCount}>{fmtNum(unreadNotifCount)}</span> : null}
              </button>

              {notifOpen ? (
                <div className={styles.popover} role="region" aria-label={isEn ? 'Notifications' : 'الإشعارات'}>
                  <div className={styles.popoverHead}>
                    <strong>{isEn ? 'Notifications' : 'الإشعارات'}</strong>
                    <span>
                      {role === 'admin'
                        ? (isEn ? 'Discrepancies only (#50)' : 'إشعارات الفروقات فقط')
                        : (isEn ? `${fmtNum(unreadNotifCount)} unread` : `${fmtNum(unreadNotifCount)} جديدة`)}
                    </span>
                  </div>
                  <div className={styles.notifList}>
                    {roleNotifications.map((n) => {
                      const dotClass = n.tone === 'danger'
                        ? styles.dotDanger
                        : n.tone === 'warning'
                          ? styles.dotWarning
                          : n.tone === 'success'
                            ? styles.dotSuccess
                            : n.tone === 'info'
                              ? styles.dotInfo
                              : n.tone === 'gold'
                                ? styles.dotWarning
                                : styles.dotNeutral;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          className={styles.notifItem}
                          onClick={() => {
                            setReadNotifs((prev) => ({ ...prev, [n.id]: true }));
                            setNotifOpen(false);
                            if (n.openSiteId) {
                              setModal({ type: 'site', siteId: n.openSiteId, focus: 'treasury' });
                              return;
                            }
                            const linked = tasks.find((t) => t.id === n.taskId && t.status === 'open');
                            if (linked) setModal({ type: 'task', taskId: linked.id });
                          }}
                        >
                          <span className={`${styles.notifDot} ${dotClass}`} aria-hidden="true" />
                          <span className={styles.notifText}>
                            {isEn ? n.en : n.ar}
                            <span className={styles.notifTime}>{n.time}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div className={styles.iconPopoverWrap}>
              <button
                type="button"
                className={styles.accountBtn}
                aria-expanded={accountOpen}
                aria-label={isEn ? 'Account menu' : 'قائمة الحساب'}
                onClick={() => {
                  setAccountOpen((o) => !o);
                  setNotifOpen(false);
                }}
              >
                <span className={styles.avatarDot} aria-hidden="true">{roleCopy.userName.slice(0, 1)}</span>
                <span className={styles.accountNameText}>{roleCopy.userName}</span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>

              {accountOpen ? (
                <div className={`${styles.popover} ${styles.accountPopover}`} role="menu">
                  <div className={styles.popoverHead}>
                    <div>
                      <strong>{roleCopy.userName}</strong>
                      <div style={{ fontSize: 11, color: 'var(--home-ink-muted)' }}>{roleCopy.siteName}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.accountMenuBtn}
                    onClick={() => {
                      setAccountOpen(false);
                      setToast(isEn ? 'Profile settings open from the header menu (#59).' : 'تُفتح صفحة «الملف الشخصي» من قائمة الحساب في رأس الشاشة.');
                    }}
                  >
                    <User size={15} aria-hidden="true" />
                    <span>{isEn ? 'Profile' : 'الملف الشخصي'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.accountMenuBtn} ${styles.accountMenuDanger}`}
                    onClick={() => {
                      setAccountOpen(false);
                      setToast(isEn ? 'Sign out ends the session and returns to the shared Managers Login (#59).' : 'ينهي «تسجيل الخروج» الجلسة ويعيد المدير إلى مدخل المدراء الموحّد.');
                    }}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>{isEn ? 'Sign Out' : 'تسجيل الخروج'}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Active Page Content */}
        <main className={styles.content}>
          {toast ? (
            <div className={styles.toastBanner} role="status" aria-live="polite">
              <span>{toast}</span>
              <button type="button" className={styles.toastDismiss} onClick={() => setToast('')}>
                {isEn ? 'Dismiss' : 'إغلاق'}
              </button>
            </div>
          ) : null}

          <header className={styles.pageHeader}>
            <div className={styles.pageHeadingGroup}>
              <div className={styles.headerGlyph} aria-hidden="true">
                {activePage === 'reports' ? <BarChart2 size={26} strokeWidth={2} /> : <LayoutDashboard size={26} strokeWidth={2} />}
              </div>
              <div>
                <h1 className={styles.pageTitle}>
                  {activePage === 'reports'
                    ? (isEn ? `Treasury Management (${roleCopy.siteName})` : `إدارة الخزائن (${roleCopy.siteName})`)
                    : (isEn ? `${roleCopy.siteName}: Home` : `الرئيسية · ${roleCopy.siteName}`)}
                </h1>
                <p className={styles.pageSubtitle}>
                  {activePage === 'reports'
                    ? (role === 'admin'
                        ? (isEn
                            ? 'Management Treasury (5th treasury), category disbursements, append-only reversals, and the 4 store cash treasuries.'
                            : 'خزينة الإدارة (الخزينة الخامسة)، ملخص الصرف حسب الفئة، القيود العكسية، وخزائن المتاجر الأربعة.')
                        : (isEn
                            ? 'Your store daily treasury statement and chronological cash movements.'
                            : 'كشف خزينة متجرك اليومي وسجل الحركات النقدية التصاعدي.'))
                    : roleCopy.scopeNote}
                </p>
              </div>
            </div>

            <div className={styles.headerActions}>
              {activePage === 'reports' ? (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setActivePage('home')}
                >
                  <LayoutDashboard size={16} aria-hidden="true" />
                  <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
                </button>
              ) : (
                <>
                  {role === 'branch' ? (
                    <>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setModal({ type: 'site', siteId: 'midan', focus: 'treasury' })}
                      >
                        <Wallet size={16} aria-hidden="true" />
                        <span>{isEn ? 'Branch Treasury Statement' : 'كشف خزينة الفرع'}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => setModal({ type: 'cashCount', siteId: 'midan' })}
                      >
                        <Calculator size={16} aria-hidden="true" />
                        <span>{isEn ? 'Record Cash Count' : 'تسجيل العدّ الفعلي'}</span>
                      </button>
                    </>
                  ) : null}
                  {role === 'online' ? (
                    <>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setModal({ type: 'site', siteId: 'online', focus: 'treasury' })}
                      >
                        <Wallet size={16} aria-hidden="true" />
                        <span>{isEn ? 'Treasury & Cash Count' : 'فتح كشف الخزينة والعدّ الفعلي'}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => setModal({ type: 'receivables' })}
                      >
                        <Send size={16} aria-hidden="true" />
                        <span>{isEn ? 'Settle Branch Receivables' : 'تسديد مستحقات الفروع'}</span>
                      </button>
                    </>
                  ) : null}
                  {role === 'admin' ? (
                    <>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setModal({ type: 'site', siteId: 'online', focus: 'treasury' })}
                      >
                        <Eye size={16} aria-hidden="true" />
                        <span>{isEn ? 'Audit a Store' : 'تدقيق حركة متجر'}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => setModal({ type: 'withdrawSite', siteId: 'midan' })}
                      >
                        <ArrowDownToLine size={16} aria-hidden="true" />
                        <span>{isEn ? 'Withdraw Cash from Store' : 'سحب نقد من متجر'}</span>
                      </button>
                    </>
                  ) : null}
                </>
              )}
            </div>
          </header>

          {activePage === 'reports' ? (
            <TreasuryReportsView
              role={role}
              lang={lang}
              isEn={isEn}
              sites={sites}
              branchSite={branchSite}
              onlineSite={onlineSite}
              onlineAcct={onlineAcct}
              mgmtAcct={mgmtAcct}
              onAuditSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
              onWithdrawSite={(siteId) => setModal({ type: 'withdrawSite', siteId })}
              onOpenMgmtModal={(type) => setModal({ type })}
              onReverseMovement={(source, movementRef, siteId = null) => setModal({ type: 'reverseMovement', source, movementRef, siteId })}
            />
          ) : (
            <SplitWorkbenchHome
              role={role}
              roleCopy={roleCopy}
              lang={lang}
              isEn={isEn}
              filterCategories={filterCategories}
              taskFilter={taskFilter}
              setTaskFilter={setTaskFilter}
              scopedTasks={scopedTasks}
              expandedTaskId={expandedTaskId}
              setExpandedTaskId={setExpandedTaskId}
              sites={sites}
              branchSite={branchSite}
              branchAcct={branchAcct}
              onlineSite={onlineSite}
              onlineAcct={onlineAcct}
              physicalBranches={physicalBranches}
              adminTotals={adminTotals}
              mgmtAcct={mgmtAcct}
              onAuditSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
              onWithdrawSite={(siteId) => setModal({ type: 'withdrawSite', siteId })}
              onOpenMgmtModal={(type) => setModal({ type })}
              onOpenReports={() => setActivePage('reports')}
              onOpenReceivables={(focusSiteId) => setModal({ type: 'receivables', focusSiteId })}
              onCompleteSimpleTask={completeTask}
              onBranchConfirmSettlement={handleBranchConfirmSettlement}
              onOnlineSendSettlement={handleOnlineSendSettlement}
              onAdminResolveShortfall={handleAdminResolveShortfall}
              onSaveCashCount={handleSaveCashCount}
            />
          )}
        </main>
      </div>

      {/* Centered Popup Window */}
      {modal ? (
        <CenteredPopupModal
          modal={modal}
          onClose={() => setModal(null)}
          role={role}
          lang={lang}
          isEn={isEn}
          tasks={tasks}
          sites={sites}
          siteMap={siteMap}
          physicalBranches={physicalBranches}
          onlineAcct={onlineAcct}
          mgmtTreasury={mgmtTreasury}
          mgmtAcct={mgmtAcct}
          onSwitchSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
          onOpenWithdraw={(siteId) => setModal({ type: 'withdrawSite', siteId })}
          onOpenReverse={(source, movementRef, siteId = null) => setModal({ type: 'reverseMovement', source, movementRef, siteId })}
          onCompleteSimpleTask={completeTask}
          onBranchConfirmSettlement={handleBranchConfirmSettlement}
          onOnlineSendSettlement={handleOnlineSendSettlement}
          onAdminResolveShortfall={handleAdminResolveShortfall}
          onSaveCashCount={handleSaveCashCount}
          onWithdrawSite={handleWithdrawSite}
          onMgmtDisburse={handleMgmtDisburse}
          onMgmtFundSite={handleMgmtFundSite}
          onMgmtDirectDeposit={handleMgmtDirectDeposit}
          onReverseMovement={handleReverseMovement}
        />
      ) : null}

      {/* Floating prototype tools bar (DEV only) */}
      {import.meta.env.DEV ? (
        <PrototypeSwitcher
          activePage={activePage}
          simulateEmpty={simulateEmpty}
          onToggleEmpty={() => setSimulateEmpty((e) => !e)}
          mutated={mutated}
          onReset={resetDemo}
          isEn={isEn}
        />
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * APPROVED DESIGN B — Split Workbench (Inline Expandable Queue + Sticky Rail)
 * ═══════════════════════════════════════════════════════════════════════════ */
function SplitWorkbenchHome({
  role,
  roleCopy,
  lang,
  isEn,
  filterCategories,
  taskFilter,
  setTaskFilter,
  scopedTasks,
  expandedTaskId,
  setExpandedTaskId,
  sites,
  branchSite,
  branchAcct,
  onlineSite,
  onlineAcct,
  physicalBranches,
  adminTotals,
  mgmtAcct,
  onAuditSite,
  onWithdrawSite,
  onOpenMgmtModal,
  onOpenReports,
  onOpenReceivables,
  onCompleteSimpleTask,
  onBranchConfirmSettlement,
  onOnlineSendSettlement,
  onAdminResolveShortfall,
  onSaveCashCount,
}) {
  const [inlineCashOpen, setInlineCashOpen] = useState(false);
  const branchCashStatus = getCashCountStatus(branchSite, lang);
  const onlineCashStatus = getCashCountStatus(onlineSite, lang);

  const urgentTasks = role === 'admin' ? scopedTasks.filter((t) => t.category === 'intervention') : [];
  const otherTasks = role === 'admin' ? scopedTasks.filter((t) => t.category !== 'intervention') : scopedTasks;

  function renderExpandableTask(task) {
    const isOpen = expandedTaskId === task.id;
    const tone = taskToneFor(task);
    const tCopy = task[lang];
    return (
      <div key={task.id} className={styles.expandableItem}>
        <button
          type="button"
          className={`${styles.expandTrigger} ${isOpen ? styles.expandTriggerOpen : ''}`}
          aria-expanded={isOpen}
          onClick={() => setExpandedTaskId(isOpen ? null : task.id)}
        >
          <div className={styles.taskRowMain}>
            <span className={`${styles.taskIconBox} ${tone === 'danger' ? styles.taskIconUrgent : tone === 'warning' ? styles.taskIconHigh : ''}`}>
              <TaskGlyph category={task.category} size={17} />
            </span>
            <div className={styles.taskCopy}>
              <div className={styles.taskTopLine}>
                <span className={styles.taskRef}>{task.ref}</span>
                <span className={`${styles.pill} ${pillClass(tone)}`}>{tCopy.typeLabel}</span>
                <span className={styles.taskTime}>{task.time}</span>
              </div>
              <div className={styles.taskTitle}>{tCopy.title}</div>
              <div className={styles.taskSub}>{tCopy.subtitle}</div>
            </div>
          </div>
          {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>

        {isOpen ? (
          <div className={styles.inlineActionPane}>
            <TaskExecutionControls
              task={task}
              lang={lang}
              isEn={isEn}
              onCompleteSimpleTask={onCompleteSimpleTask}
              onBranchConfirmSettlement={onBranchConfirmSettlement}
              onOnlineSendSettlement={onOnlineSendSettlement}
              onAdminResolveShortfall={onAdminResolveShortfall}
              onAuditSite={onAuditSite}
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.splitGrid}>
      {/* Start Column: Inline Expandable Task Workspace + Role Table */}
      <div className={styles.splitMain}>
        <section className={styles.panel} aria-labelledby="home-tasks-heading">
          <div className={styles.panelHead}>
            <div>
              <div className={styles.panelTitleRow}>
                <h2 id="home-tasks-heading" className={styles.panelTitle}>{roleCopy.tasksTitle}</h2>
                <span className={`${styles.pill} ${scopedTasks.length > 0 ? (role === 'admin' && urgentTasks.length > 0 ? styles.pillDanger : styles.pillGold) : styles.pillSuccess} ${styles.num}`}>
                  {fmtNum(scopedTasks.length)}
                </span>
              </div>
              <p className={styles.panelHint}>{roleCopy.tasksHint}</p>
            </div>
            <div className={styles.filterChips} role="group" aria-label={isEn ? 'Filter tasks' : 'تصفية المهام'}>
              {filterCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`${styles.chip} ${taskFilter === cat.id ? styles.chipActive : ''}`}
                  aria-pressed={taskFilter === cat.id}
                  onClick={() => setTaskFilter(cat.id)}
                >
                  <span>{isEn ? cat.en : cat.ar}</span>
                  <span className={styles.chipCount}>{fmtNum(cat.count)}</span>
                </button>
              ))}
            </div>
          </div>

          {scopedTasks.length === 0 ? (
            <EmptyQueueState role={role} isEn={isEn} />
          ) : role === 'admin' ? (
            <div>
              {urgentTasks.length > 0 ? (
                <>
                  <div className={styles.taskSectionLabel}>
                    <span>{isEn ? 'Open Discrepancies & Escalations' : 'فروقات وحالات تدخل مفتوحة'}</span>
                    <span className={`${styles.pill} ${styles.pillDanger} ${styles.num}`}>{fmtNum(urgentTasks.length)}</span>
                  </div>
                  {urgentTasks.map(renderExpandableTask)}
                </>
              ) : null}
              {otherTasks.length > 0 ? (
                <>
                  <div className={styles.taskSectionLabel}>
                    <span>{isEn ? 'Active Admin Operations' : 'مهام تشغيلية بانتظار إجراء الإدارة'}</span>
                    <span className={`${styles.pill} ${styles.pillNeutral} ${styles.num}`}>{fmtNum(otherTasks.length)}</span>
                  </div>
                  {otherTasks.map(renderExpandableTask)}
                </>
              ) : null}
            </div>
          ) : (
            <div>{scopedTasks.map(renderExpandableTask)}</div>
          )}
        </section>

        {role === 'online' ? (
          <BranchReceivablesTable
            physicalBranches={physicalBranches}
            lang={lang}
            isEn={isEn}
            onOpenReceivables={onOpenReceivables}
          />
        ) : null}

        {role === 'admin' ? (
          <SitesAuditTable
            sites={sites}
            lang={lang}
            isEn={isEn}
            onAuditSite={onAuditSite}
            onWithdrawSite={onWithdrawSite}
          />
        ) : null}
      </div>

      {/* End Column: Sticky Daily Pulse & Live Treasury Rail */}
      <aside className={styles.splitRail} aria-label={isEn ? 'Daily financial pulse' : 'الملخص المالي والخزينة'}>
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>{roleCopy.summaryTitle}</h2>
            <Wallet size={17} style={{ color: 'var(--home-gold-text)' }} aria-hidden="true" />
          </div>

          <div className={styles.railSection}>
            <div className={styles.railRow}>
              <span style={{ color: 'var(--home-ink-muted)', fontWeight: 700 }}>
                {role === 'branch'
                  ? (isEn ? "Today's In-Store POS Sales" : 'مبيعات اليوم الحضورية')
                  : role === 'online'
                    ? (isEn ? 'Online Direct Daily Sales (Net)' : 'صافي مبيعات الأونلاين المباشر')
                    : (isEn ? 'Channels Today (Online + Branches)' : 'مبيعات اليوم (أونلاين + فروع)')}
              </span>
            </div>
            <div className={styles.railBigNum}>
              {role === 'branch'
                ? fmtMoney(branchAcct.posSales, lang)
                : role === 'online'
                  ? fmtMoney(onlineAcct.directDailyNetSales, lang)
                  : fmtMoney(adminTotals.onlineDirectNet + adminTotals.branchPosSales, lang)}
            </div>

            {role === 'online' ? (
              <>
                <div className={styles.proportionBar} aria-hidden="true">
                  <div className={styles.barSegmentNet} style={{ width: `${Math.round((onlineAcct.directDailyNetSales / onlineAcct.grossSales) * 100)}%` }} />
                  <div className={styles.barSegmentRefund} style={{ width: `${Math.round((onlineAcct.directShippingRefunds / onlineAcct.grossSales) * 100)}%` }} />
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Gross Online Sales' : 'مبيعات الأونلاين اليوم'}</span>
                  <strong>{fmtMoney(onlineAcct.grossSales, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Direct Shipping Refunds' : 'مرتجعات الشحن المباشرة'}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.directShippingRefunds, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Online Daily Expenses' : 'مصاريف الأونلاين اليوم'}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.expenses, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Sec 1: Before Branch Settlements' : 'مجموع القسم 1 (قبل الفروع)'}</span>
                  <strong>{fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}</strong>
                </div>
              </>
            ) : null}

            {role === 'branch' ? (
              <>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Branch in-store returns' : 'مرتجعات الفرع الحضورية'}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(branchAcct.posReturns, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Net branch POS sales' : 'صافي مبيعات الفرع الحضورية'}</span>
                  <strong>{fmtMoney(branchAcct.netPosSales, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Sec 1: Before Online Movements' : 'مجموع القسم 1 (قبل الأونلاين)'}</span>
                  <strong>{fmtMoney(branchAcct.branchSubtotalBeforeOnline, lang)}</strong>
                </div>
              </>
            ) : null}

            {role === 'admin' ? (
              <>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Online Store (Direct Net)' : 'الأونلاين (الصافي المباشر)'}</span>
                  <strong>{fmtMoney(adminTotals.onlineDirectNet, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Physical Branches (3)' : 'الفروع الحضورية (3)'}</span>
                  <strong>{fmtMoney(adminTotals.branchPosSales, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Paid by Online to Branches Today' : 'تسديدات الأونلاين للفروع اليوم'}</span>
                  <strong>{fmtMoney(adminTotals.onlinePaidToBranchesToday, lang)}</strong>
                </div>
              </>
            ) : null}
          </div>

          {role === 'branch' ? (
            <div className={styles.railSection}>
              <div className={styles.railRow}>
                <span style={{ fontWeight: 700, color: 'var(--home-ink)' }}>
                  {isEn ? '2. Online Movements Today' : '2. حركات الأونلاين مع الفرع اليوم'}
                </span>
              </div>
              <div className={styles.railRow}>
                <span>{isEn ? 'Received from Online today' : 'مستلم من الأونلاين اليوم'}</span>
                <strong className={styles.amountIn}>+{fmtMoney(branchAcct.onlineSettlementsReceived, lang)}</strong>
              </div>
              <div className={styles.railRow}>
                <span>{isEn ? 'Online returns paid by branch' : 'مرتجعات الأونلاين المدفوعة'}</span>
                <strong className={styles.amountOut}>-{fmtMoney(branchAcct.onlineReturnsPaid, lang)}</strong>
              </div>
              <div className={styles.railRow}>
                <span style={{ fontWeight: 700 }}>{isEn ? 'Net Online Impact' : 'صافي أثر حركات الأونلاين'}</span>
                <strong className={branchAcct.netOnlineImpact < 0 ? styles.amountOut : styles.amountIn}>
                  {fmtSignedMoney(branchAcct.netOnlineImpact, lang)}
                </strong>
              </div>
            </div>
          ) : null}

          {role === 'online' ? (
            <div className={styles.railSection}>
              <div className={styles.railRow}>
                <span style={{ fontWeight: 700, color: 'var(--home-ink)' }}>
                  {isEn ? '2. Paid to Branches Today' : '2. تسديدات الأونلاين للفروع اليوم'}
                </span>
              </div>
              {onlineAcct.settlementPaymentsToday.map((p) => (
                <div key={p.id} className={styles.railRow}>
                  <span>{isEn ? p.branchEn : p.branchAr} · {p.ref}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(p.amount, lang)}</strong>
                </div>
              ))}
              <div className={styles.railRow}>
                <span style={{ fontWeight: 700 }}>{isEn ? 'Total Paid Today' : 'إجمالي المدفوع للفروع اليوم'}</span>
                <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.paidToBranchesToday, lang)}</strong>
              </div>
            </div>
          ) : null}

          <div className={styles.railSection}>
            <div className={styles.railRow}>
              <span style={{ fontWeight: 700, color: 'var(--home-ink)' }}>
                {role === 'admin'
                  ? (isEn ? 'Stores Cash (Withdrawable)' : 'نقد المتاجر (المتاح للسحب)')
                  : role === 'online'
                    ? (isEn ? '3. Final Online Treasury' : '3. الناتج النهائي للخزينة')
                    : (isEn ? '3. Calculated Branch Treasury' : '3. الناتج النهائي للخزينة')}
              </span>
              <strong style={{ fontSize: 18 }} data-testid="rail-sites-cash-total">
                {role === 'branch'
                  ? fmtMoney(branchAcct.calculatedTreasury, lang)
                  : role === 'online'
                    ? fmtMoney(onlineAcct.finalCalculatedTreasury, lang)
                    : fmtMoney(adminTotals.totalTreasury, lang)}
              </strong>
            </div>

            {role === 'admin' ? (
              <p className={styles.railSubNote}>
                {isEn
                  ? 'Sum of the 4 cash stores only (Online COD + 3 branches). Excludes e-wallets and Management Treasury.'
                  : 'مجموع نقد المتاجر الأربعة فقط (خزينة الأونلاين COD + 3 فروع)، منفصل عن المحافظ الإلكترونية وخزينة الإدارة.'}
              </p>
            ) : null}

            {role === 'branch' ? (
              <>
                <div className={styles.railRow}>
                  <span style={{ color: 'var(--home-ink-muted)' }}>{isEn ? 'Inflows / Outflows' : 'الداخل / الخارج اليوم'}</span>
                  <span className={styles.num} style={{ fontSize: 12 }}>
                    +{fmtMoney(branchAcct.totalInflows, lang)} / -{fmtMoney(branchAcct.totalOutflows, lang)}
                  </span>
                </div>
                <div className={styles.railRow}>
                  <span style={{ color: 'var(--home-ink-muted)' }}>{isEn ? 'Last Cash Count' : 'آخر عدّ فعلي'}</span>
                  <span className={`${styles.pill} ${pillClass(branchCashStatus.tone)}`}>
                    {branchCashStatus.pill}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginBlockStart: 4 }}>
                  <button
                    type="button"
                    className={`${styles.primaryBtn} ${styles.smallBtn}`}
                    style={{ flex: 1 }}
                    onClick={() => setInlineCashOpen((o) => !o)}
                  >
                    <Calculator size={14} aria-hidden="true" />
                    <span>{inlineCashOpen ? (isEn ? 'Hide Cash Count' : 'إخفاء العدّ') : (isEn ? 'Quick Cash Count' : 'عدّ فعلي سريع')}</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                    onClick={() => onAuditSite('midan', 'treasury')}
                  >
                    <span>{isEn ? 'Statement' : 'الكشف'}</span>
                    <DirectionalArrow isEn={isEn} size={13} />
                  </button>
                </div>
                {inlineCashOpen ? (
                  <div style={{ paddingBlockStart: 8, borderBlockStart: '1px solid var(--home-border)' }}>
                    <CashCountForm
                      site={branchSite}
                      lang={lang}
                      isEn={isEn}
                      onSave={(val) => {
                        onSaveCashCount('midan', val);
                        setInlineCashOpen(false);
                      }}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                {role === 'online' ? (
                  <div className={styles.railRow}>
                    <span style={{ color: 'var(--home-ink-muted)' }}>{isEn ? 'Last Cash Count' : 'آخر عدّ فعلي'}</span>
                    <span className={`${styles.pill} ${pillClass(onlineCashStatus.tone)}`}>
                      {onlineCashStatus.pill}
                    </span>
                  </div>
                ) : null}
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  onClick={() => onAuditSite(role === 'online' ? 'online' : 'midan', 'treasury')}
                >
                  <span>{isEn ? 'Open Treasury Popup' : 'فتح كشف الخزينة الكامل'}</span>
                  <DirectionalArrow isEn={isEn} size={14} />
                </button>
              </>
            )}
          </div>

          <div className={styles.railSection}>
            <div className={styles.railRow}>
              <span style={{ fontWeight: 700, color: 'var(--home-ink)' }}>
                {role === 'branch'
                  ? (isEn ? 'Receivable on Online' : 'مستحق الفرع على الأونلاين')
                  : (isEn ? 'Branch Receivables Total' : 'إجمالي مستحقات الفروع')}
              </span>
              <strong style={{ fontSize: 17 }}>
                {role === 'branch'
                  ? fmtMoney(calcReceivableTotal(branchSite), lang)
                  : fmtMoney(adminTotals.totalReceivables, lang)}
              </strong>
            </div>
            {role === 'branch' ? (
              <>
                <div className={styles.railRow}>
                  <span>{isEn ? 'In Transit' : 'بالطريق'}</span>
                  <span className={`${styles.pill} ${styles.pillInfo} ${styles.num}`}>{fmtMoney(branchSite.receivableInTransit, lang)}</span>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Available to Settle' : 'متاح للتسديد'}</span>
                  <strong>{fmtMoney(branchSite.receivableAvailable, lang)}</strong>
                </div>
                {branchSite.receivableVerifying > 0 ? (
                  <div className={styles.railRow}>
                    <span>{isEn ? 'Under Verification' : 'قيد التحقق'}</span>
                    <span className={`${styles.pill} ${styles.pillWarning} ${styles.num}`}>{fmtMoney(branchSite.receivableVerifying, lang)}</span>
                  </div>
                ) : null}
              </>
            ) : (
              physicalBranches.map((b) => (
                <div key={b.id} className={styles.railRow}>
                  <span>{isEn ? b.enName : b.arName}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {b.receivableVerifying > 0 ? (
                      <span className={`${styles.pill} ${styles.pillWarning}`}>
                        {isEn ? `Verify ${fmtMoney(b.receivableVerifying, lang)}` : `تحقق ${fmtMoney(b.receivableVerifying, lang)}`}
                      </span>
                    ) : null}
                    <strong>{fmtMoney(calcReceivableTotal(b), lang)}</strong>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Exclusive 5th Treasury Card for Stores Manager ONLY */}
        {role === 'admin' ? (
          <section
            className={`${styles.panel} ${styles.mgmtRailCard}`}
            aria-labelledby="mgmt-treasury-rail-heading"
            data-testid="management-treasury-rail-card"
          >
            <div className={`${styles.panelHead} ${styles.mgmtRailHead}`}>
              <div className={styles.panelTitleRow}>
                <Landmark size={17} style={{ color: 'var(--home-gold-text)' }} aria-hidden="true" />
                <h2 id="mgmt-treasury-rail-heading" className={styles.panelTitle}>
                  {isEn ? 'Management Treasury' : 'خزينة الإدارة'}
                </h2>
              </div>
              <span className={`${styles.pill} ${styles.pillGold}`}>
                {isEn ? 'Admin Only' : 'للمدير حصراً'}
              </span>
            </div>

            <div className={styles.railSection}>
              <div className={styles.railRow}>
                <span style={{ color: 'var(--home-ink-muted)', fontWeight: 700 }}>
                  {isEn ? 'Available Central Cash' : 'الرصيد النقدي المتاح'}
                </span>
              </div>
              <div className={styles.railBigNum} data-testid="mgmt-treasury-balance">
                {fmtMoney(mgmtAcct.balance, lang)}
              </div>
              <p className={styles.railSubNote}>
                {isEn
                  ? '5th treasury isolated from sales stores (prevents double counting). Hidden from Branch & Online managers.'
                  : 'الخزينة الخامسة المستقلة عن المتاجر منعاً للعدّ المزدوج، ومخفية عن مدراء الفروع والأونلاين.'}
              </p>

              <div className={styles.railRow}>
                <span>{isEn ? 'Opening + Inflows Today' : 'الافتتاحي + الوارد اليوم'}</span>
                <strong className={styles.amountIn}>{fmtMoney(mgmtAcct.opening + mgmtAcct.totalIn, lang)}</strong>
              </div>
              <div className={styles.railRow}>
                <span>{isEn ? 'Disbursed & Store Transfers' : 'الصرف وتحويلات المتاجر'}</span>
                <strong className={styles.amountOut}>-{fmtMoney(mgmtAcct.totalOut, lang)}</strong>
              </div>

              <div className={styles.mgmtQuickGrid} style={{ marginBlockStart: 4 }}>
                <button
                  type="button"
                  className={`${styles.primaryBtn} ${styles.smallBtn}`}
                  onClick={() => onOpenMgmtModal('mgmtDisburse')}
                >
                  <ArrowUpFromLine size={13} aria-hidden="true" />
                  <span>{isEn ? 'Disburse' : 'صرف'}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  onClick={() => onOpenMgmtModal('mgmtFundSite')}
                >
                  <Send size={13} aria-hidden="true" />
                  <span>{isEn ? 'Transfer to Store' : 'تحويل لمتجر'}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  onClick={() => onOpenMgmtModal('mgmtDeposit')}
                >
                  <PlusCircle size={13} aria-hidden="true" />
                  <span>{isEn ? 'Direct Deposit' : 'إيداع مباشر'}</span>
                </button>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  onClick={onOpenReports}
                >
                  <BarChart2 size={13} aria-hidden="true" />
                  <span>{isEn ? 'Full Ledger' : 'فتح السجل'}</span>
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * CONDITIONAL MANAGEMENT MOVEMENTS SECTION (Shown only on days with admin movements)
 * ═══════════════════════════════════════════════════════════════════════════ */
function AdminMovementsStatementSection({ acct, lang, isEn }) {
  if (!acct.hasAdminMovements) return null;

  return (
    <div className={`${styles.acctSection} ${styles.acctSectionAdmin}`} data-testid="conditional-admin-section">
      <div className={`${styles.acctSectionHead} ${styles.acctSectionHeadAdmin}`}>
        <h3>{isEn ? 'Management Treasury Movements Today' : 'حركات الإدارة على الخزينة اليوم'}</h3>
        <span className={`${styles.pill} ${styles.pillGold}`}>
          {isEn ? 'Applied before final balance' : 'تُضاف وتُطرح قبل الناتج النهائي'}
        </span>
      </div>
      <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
        {acct.adminMovements.map((mv) => {
          const meta = ADMIN_MOVEMENT_META[mv.type] || { ar: mv.type, en: mv.type, tone: 'neutral' };
          return (
            <div key={mv.id} className={styles.kvRow}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`${styles.pill} ${pillClass(meta.tone)}`}>{isEn ? meta.en : meta.ar}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--home-ink)' }}>
                    {mv.ref} · {mv.time}
                  </span>
                  {mv.reversedByRef ? (
                    <span className={`${styles.pill} ${styles.pillNeutral}`}>
                      {isEn ? `Reversed (${mv.reversedByRef})` : `معكوسة (${mv.reversedByRef})`}
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 11, color: 'var(--home-ink-muted)', marginBlockStart: 2 }}>
                  {isEn ? mv.noteEn : mv.noteAr} · {isEn ? mv.actorEn : mv.actorAr}
                </div>
              </div>
              <strong className={mv.signedAmount >= 0 ? styles.amountIn : styles.amountOut}>
                {fmtSignedMoney(mv.signedAmount, lang)}
              </strong>
            </div>
          );
        })}
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? 'Net Management Movements Today' : 'صافي حركات الإدارة اليوم'}</span>
          <strong className={acct.netAdminImpact < 0 ? styles.amountOut : acct.netAdminImpact > 0 ? styles.amountIn : ''}>
            {fmtSignedMoney(acct.netAdminImpact, lang)}
          </strong>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * BRANCH 3-SECTION ACCOUNTING BREAKDOWN (Owner Review #19 — Zero Duplication)
 * ═══════════════════════════════════════════════════════════════════════════ */
function BranchAccountingBreakdown({ site, lang, isEn }) {
  const acct = calcBranchAccounting(site);
  const cashStatus = getCashCountStatus(site, lang);

  return (
    <>
      {/* Section 1: Branch Daily Accounts (with subtle Net Branch Sales pill in header) */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '1. Branch Own Daily Accounts' : '1. الحسابات اليومية للفرع نفسه'}</h3>
          <span className={`${styles.pill} ${styles.pillInfo}`}>
            {isEn
              ? `Net Branch Sales: ${fmtMoney(acct.netPosSales, lang)}`
              : `صافي مبيعات الفرع: ${fmtMoney(acct.netPosSales, lang)}`}
          </span>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Opening Branch Treasury Balance' : 'رصيد أول اليوم في خزينة الفرع'}</span>
            <strong>{fmtMoney(acct.opening, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? `Today's In-Store POS Sales (${fmtNum(site.ordersCount)} invoices)` : `مبيعات الفرع الحضورية اليوم (${fmtNum(site.ordersCount)} فواتير)`}</span>
            <strong className={styles.amountIn}>+{fmtMoney(acct.posSales, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Branch In-Store Returns Today' : 'مرتجعات الفرع الحضورية اليوم'}</span>
            <strong className={acct.posReturns > 0 ? styles.amountOut : ''}>
              {acct.posReturns > 0 ? `-${fmtMoney(acct.posReturns, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Branch Expenses & Vendor Payments Today' : 'مصاريف ودفعات الفرع اليوم'}</span>
            <strong className={acct.expenses > 0 ? styles.amountOut : ''}>
              {acct.expenses > 0 ? `-${fmtMoney(acct.expenses, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Branch Treasury Subtotal (Before Online Movements)' : 'مجموع خزينة الفرع قبل حركات الأونلاين'}</span>
            <strong>{fmtMoney(acct.branchSubtotalBeforeOnline, lang)}</strong>
          </div>
        </div>
      </div>

      {/* Section 2: Online Movements with Branch Today */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '2. Online Movements with Branch Today' : '2. حركات الأونلاين مع الفرع اليوم'}</h3>
          <span className={`${styles.pill} ${styles.pillWarning}`}>
            {isEn ? 'Added & subtracted from Section 1' : 'تُضاف وتُطرح من القسم 1'}
          </span>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Received from Online Store Today (Return Settlements)' : 'مبالغ مستلمة من المتجر الإلكتروني اليوم (تسديدات مرتجعات)'}</span>
            <strong className={acct.onlineSettlementsReceived > 0 ? styles.amountIn : ''}>
              +{fmtMoney(acct.onlineSettlementsReceived, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Online Order Returns Paid from Branch Cash (Receivable on Online)' : 'مرتجعات طلبات الأونلاين المدفوعة من خزينة الفرع اليوم (مستحق على الأونلاين)'}</span>
            <strong className={acct.onlineReturnsPaid > 0 ? styles.amountOut : ''}>
              {acct.onlineReturnsPaid > 0 ? `-${fmtMoney(acct.onlineReturnsPaid, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Net Impact of Online Movements Today' : 'صافي أثر حركات الأونلاين على خزينة الفرع اليوم'}</span>
            <strong className={acct.netOnlineImpact < 0 ? styles.amountOut : acct.netOnlineImpact > 0 ? styles.amountIn : ''}>
              {fmtSignedMoney(acct.netOnlineImpact, lang)}
            </strong>
          </div>
        </div>
      </div>

      {/* Conditional Management Movements Section (only when admin movements exist today) */}
      <AdminMovementsStatementSection acct={acct} lang={lang} isEn={isEn} />

      {/* Section 3: Final Calculated Branch Treasury + Live Cash Count Status */}
      <div className={styles.acctFinalCard}>
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Branch Treasury Now' : '3. الناتج النهائي لخزينة الفرع (الرصيد المحسوب الآن)'}
          </span>
          <span className={styles.acctFinalValue} data-testid="statement-final-balance">{fmtMoney(acct.calculatedTreasury, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {acct.hasAdminMovements
            ? (isEn
                ? `Section 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + Net Online (${fmtSignedMoney(acct.netOnlineImpact, lang)}) + Net Management (${fmtSignedMoney(acct.netAdminImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)}`
                : `مجموع القسم 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + صافي الأونلاين (${fmtSignedMoney(acct.netOnlineImpact, lang)}) + صافي حركات الإدارة (${fmtSignedMoney(acct.netAdminImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)}`)
            : (isEn
                ? `Section 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + Net Online (${fmtSignedMoney(acct.netOnlineImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)} · (Inflows +${fmtMoney(acct.totalInflows, lang)} / Outflows -${fmtMoney(acct.totalOutflows, lang)})`
                : `مجموع القسم 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + صافي حركات الأونلاين (${fmtSignedMoney(acct.netOnlineImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)} · (الداخل +${fmtMoney(acct.totalInflows, lang)} / الخارج -${fmtMoney(acct.totalOutflows, lang)})`)}
        </div>
        <div className={styles.railRow} style={{ paddingBlockStart: 6, borderBlockStart: '1px solid var(--home-gold-border)' }}>
          <span style={{ fontSize: 12, color: 'var(--home-ink)' }}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`} data-testid="statement-cash-count-status">{cashStatus.detail}</span>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * ONLINE 3-SECTION ACCOUNTING BREAKDOWN (LOCKED AS APPROVED IN #17/#19)
 * ═══════════════════════════════════════════════════════════════════════════ */
function OnlineAccountingBreakdown({ onlineSite, onlineAcct, lang, isEn }) {
  const cashStatus = getCashCountStatus(onlineSite, lang);
  return (
    <>
      {/* Section 1: Online Own Daily Accounts */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '1. Online Daily Accounts (Before Branch Settlements)' : '1. الحسابات اليومية الخاصة بمدير الأونلاين'}</h3>
          <span className={`${styles.pill} ${styles.pillInfo}`}>
            {isEn ? 'Direct shipping refunds only' : 'مرتجعات الشحن المباشرة فقط'}
          </span>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Opening Online Treasury Balance' : 'رصيد أول اليوم في خزينة الأونلاين'}</span>
            <strong>{fmtMoney(onlineAcct.opening, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? `Today's Online Sales (${fmtNum(onlineSite.ordersCount)} orders)` : `مبيعات الأونلاين اليوم (${fmtNum(onlineSite.ordersCount)} طلباً)`}</span>
            <strong className={styles.amountIn}>+{fmtMoney(onlineAcct.grossSales, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Direct Shipping Return Refunds (deducted from daily total)' : 'مرتجعات الأونلاين المباشرة عن طريق الشحن (تُخصم من اليومي)'}</span>
            <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.directShippingRefunds, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Online Daily Operating Expenses' : 'مصاريف الأونلاين اليوم'}</span>
            <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.expenses, lang)}</strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Online Daily Subtotal (Before Branch Settlements)' : 'مجموع خزينة الأونلاين قبل تسديدات الفروع'}</span>
            <strong>{fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}</strong>
          </div>
        </div>
      </div>

      {/* Section 2: Line-by-Line Actual Settlement Payments Dispatched Today to Each Branch */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '2. Online Settlements Paid to Branches Today' : '2. تسديدات الأونلاين المدفوعة للفروع اليوم'}</h3>
          <span className={`${styles.pill} ${styles.pillWarning}`}>
            {isEn ? 'Subtracted from Section 1' : 'تُطرح من مجموع القسم 1'}
          </span>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          {onlineAcct.settlementPaymentsToday.length > 0 ? (
            onlineAcct.settlementPaymentsToday.map((payment) => (
              <div key={payment.id} className={styles.kvRow}>
                <span>
                  {isEn
                    ? `${payment.branchEn} · ${payment.ref} (${payment.time})`
                    : `${payment.branchAr} · دفعة ${payment.ref} (${payment.time})`}
                </span>
                <strong className={styles.amountOut}>-{fmtMoney(payment.amount, lang)}</strong>
              </div>
            ))
          ) : (
            <div className={styles.kvRow}>
              <span>{isEn ? 'No settlement payments dispatched to branches today.' : 'لم تُدفع أي تسديدات للفروع اليوم بعد.'}</span>
              <strong>{fmtMoney(0, lang)}</strong>
            </div>
          )}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Total Paid to Branches Today' : 'إجمالي المدفوع للفروع اليوم'}</span>
            <strong className={styles.amountOut}>-{fmtMoney(onlineAcct.paidToBranchesToday, lang)}</strong>
          </div>
        </div>
      </div>

      {/* Conditional Management Movements Section (only when admin movements exist today) */}
      <AdminMovementsStatementSection acct={onlineAcct} lang={lang} isEn={isEn} />

      {/* Section 3: Final Calculated Online Treasury Balance */}
      <div className={styles.acctFinalCard}>
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Online Treasury Balance' : '3. الناتج النهائي لخزينة الأونلاين (الرصيد المحسوب النهائي)'}
          </span>
          <span className={styles.acctFinalValue} data-testid="statement-final-balance">{fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {onlineAcct.hasAdminMovements
            ? (isEn
                ? `Section 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - Paid to Branches (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) + Net Management (${fmtSignedMoney(onlineAcct.netAdminImpact, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`
                : `مجموع القسم 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - المدفوع للفروع (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) + صافي حركات الإدارة (${fmtSignedMoney(onlineAcct.netAdminImpact, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`)
            : (isEn
                ? `Section 1 Subtotal (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - Total Paid to Branches Today (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`
                : `مجموع القسم 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - إجمالي المدفوع للفروع اليوم (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`)}
        </div>
        <div className={styles.railRow} style={{ paddingBlockStart: 6, borderBlockStart: '1px solid var(--home-gold-border)' }}>
          <span style={{ fontSize: 12, color: 'var(--home-ink)' }}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`} data-testid="statement-cash-count-status">{cashStatus.detail}</span>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * COLLAPSIBLE CASH TREASURY MOVEMENTS & TABLES
 * ═══════════════════════════════════════════════════════════════════════════ */
function CashMovementsAccordion({ site, role = 'branch', lang, isEn, onOpenReverse }) {
  const [open, setOpen] = useState(false);
  const orderedMovements = useMemo(() => {
    const combined = [
      ...(site.movements || []).map((mv, idx) => ({ ...mv, isAdminMovement: false, sortOrder: idx })),
      ...(site.adminMovements || []).map((mv, idx) => ({ ...mv, isAdminMovement: true, sortOrder: 1000 + (mv.seq || idx) })),
    ];
    return combined.sort(
      (a, b) => String(a.time || '').localeCompare(String(b.time || '')) || (a.sortOrder - b.sortOrder),
    );
  }, [site.movements, site.adminMovements]);

  const count = orderedMovements.length;
  return (
    <div className={styles.movementsSection}>
      <button
        type="button"
        className={`${styles.cashLogToggle} ${open ? styles.cashLogToggleOpen : ''}`}
        aria-expanded={open}
        data-testid="cash-movements-toggle"
        onClick={() => setOpen((o) => !o)}
      >
        <div>
          <div className={styles.cashLogTitleRow}>
            <span className={styles.cashLogTitle}>
              {isEn ? "Today's Cash Treasury Movements" : 'حركات الخزينة النقدية اليوم'}
            </span>
            <span className={`${styles.pill} ${styles.pillNeutral} ${styles.num}`}>{fmtNum(count)}</span>
          </div>
          <div className={styles.cashLogSub}>
            {isEn
              ? 'Chronological oldest-to-newest cash inflows and outflows behind treasury balance (separate from the inventory Daily Log)'
              : 'حركة النقد الداخلة والخارجة من الأقدم إلى الأحدث لتفسير رصيد الخزينة وفروقات العدّ (مستقلة عن «السجل اليومي» للمخزون)'}
          </div>
        </div>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>

      {open ? (
        <div className={styles.cashLogBody} data-testid="cash-movements-list">
          {orderedMovements.map((mv) => {
            const adminMeta = mv.isAdminMovement ? ADMIN_MOVEMENT_META[mv.type] : null;
            const signedVal = mv.isAdminMovement
              ? mv.signedAmount
              : mv.kind === 'in'
                ? mv.amount
                : mv.kind === 'out'
                  ? -mv.amount
                  : 0;
            const canReverse = role === 'admin'
              && mv.isAdminMovement
              && !mv.reversedByRef
              && mv.type !== 'movement_reversal'
              && typeof onOpenReverse === 'function';

            return (
              <div key={mv.id} className={styles.movementItem} data-testid="cash-movement-item">
                <div style={{ minWidth: 0 }}>
                  {adminMeta ? (
                    <div className={styles.movementTitleRow}>
                      <span className={`${styles.pill} ${pillClass(adminMeta.tone)}`}>
                        {isEn ? adminMeta.en : adminMeta.ar}
                      </span>
                      {mv.reversedByRef ? (
                        <span className={`${styles.pill} ${styles.pillNeutral}`}>
                          {isEn ? `Reversed · ${mv.reversedByRef}` : `معكوسة · ${mv.reversedByRef}`}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  <div className={styles.movementDesc}>
                    {mv.isAdminMovement ? (isEn ? mv.noteEn : mv.noteAr) : (isEn ? mv.en : mv.ar)}
                  </div>
                  <div className={styles.movementMeta}>
                    {mv.ref} · {mv.time}
                    {mv.isAdminMovement ? ` · ${isEn ? mv.actorEn : mv.actorAr}` : ''}
                    {mv.isAdminMovement && (mv.auditAr || mv.auditEn)
                      ? ` · ${isEn ? mv.auditEn : mv.auditAr}`
                      : ''}
                  </div>
                </div>
                <div className={styles.movementSide}>
                  <span className={`${styles.movementAmount} ${signedVal > 0 ? styles.amountIn : signedVal < 0 ? styles.amountOut : ''}`}>
                    {mv.isAdminMovement ? fmtSignedMoney(signedVal, lang) : `${mv.kind === 'in' ? '+' : mv.kind === 'out' ? '-' : ''}${fmtMoney(mv.amount, lang)}`}
                  </span>
                  {canReverse ? (
                    <button
                      type="button"
                      className={styles.reverseBtn}
                      onClick={() => onOpenReverse('site', mv.ref, site.id)}
                    >
                      <Undo2 size={12} aria-hidden="true" />
                      <span>{isEn ? 'Reverse' : 'عكس حركة'}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function BranchReceivablesTable({ physicalBranches, lang, isEn, onOpenReceivables }) {
  return (
    <section className={styles.panel} aria-labelledby="online-rec-table-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="online-rec-table-heading" className={styles.panelTitle}>
            {isEn ? 'Branch Receivables Breakdown' : 'تفصيل مستحقات الفروع على الأونلاين'}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Remaining receivables owed to each branch (kept separate from the Online treasury popup). Amounts under verification cannot be re-dispatched.'
              : 'المستحقات المتبقية لكل فرع على الأونلاين (منفصلة عن معادلة خزينة اليوم). المبالغ الظاهرة «قيد التحقق» لا يمكن إعادة إرسالها حتى قرار مدير المتاجر.'}
          </p>
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>{isEn ? 'Branch' : 'الفرع'}</th>
              <th>{isEn ? 'Total Receivable' : 'إجمالي المستحق'}</th>
              <th>{isEn ? 'Available to Settle' : 'متاح للتسديد'}</th>
              <th>{isEn ? 'In Transit' : 'بالطريق'}</th>
              <th>{isEn ? 'Under Verification' : 'قيد التحقق'}</th>
              <th>{isEn ? 'Action' : 'إجراء'}</th>
            </tr>
          </thead>
          <tbody>
            {physicalBranches.map((b) => (
              <tr key={b.id}>
                <td>
                  <div className={styles.siteNameInner}>
                    <Store size={15} aria-hidden="true" />
                    <span>{isEn ? b.enName : b.arName}</span>
                  </div>
                </td>
                <td><strong className={styles.num}>{fmtMoney(calcReceivableTotal(b), lang)}</strong></td>
                <td><span className={styles.num}>{fmtMoney(b.receivableAvailable, lang)}</span></td>
                <td>
                  {b.receivableInTransit > 0
                    ? <span className={`${styles.pill} ${styles.pillInfo} ${styles.num}`}>{fmtMoney(b.receivableInTransit, lang)}</span>
                    : <span className={styles.num}>{fmtMoney(0, lang)}</span>}
                </td>
                <td>
                  {b.receivableVerifying > 0
                    ? <span className={`${styles.pill} ${styles.pillWarning} ${styles.num}`}>{fmtMoney(b.receivableVerifying, lang)}</span>
                    : <span className={styles.num}>{fmtMoney(0, lang)}</span>}
                </td>
                <td>
                  <button
                    type="button"
                    className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                    disabled={b.receivableAvailable <= 0}
                    onClick={() => onOpenReceivables(b.id)}
                  >
                    {isEn ? 'Send Payment' : 'إرسال دفعة'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SitesAuditTable({ sites, lang, isEn, onAuditSite, onWithdrawSite }) {
  return (
    <section className={styles.panel} aria-labelledby="admin-sites-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="admin-sites-heading" className={styles.panelTitle}>
            {isEn ? 'Stores Comparison & Audit (4)' : 'مقارنة المتاجر والأفرع وتدقيق حركتها (4)'}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Online Store COD cash and the 3 branches only (Management Treasury is kept separate). Click any figure to audit or withdraw cash.'
              : 'المتاجر والأفرع الأربعة فقط (خزينة الأونلاين النقدية COD والفروع الثلاثة، دون إضافة خزينة الإدارة كمتجر بيع).'}
          </p>
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>{isEn ? 'Store / Branch' : 'المتجر / الفرع'}</th>
              <th>{isEn ? 'Today Sales' : 'مبيعات اليوم'}</th>
              <th>{isEn ? 'Direct Refunds' : 'الإرجاعات المباشرة'}</th>
              <th>{isEn ? 'Treasury' : 'الخزينة المحسوبة'}</th>
              <th>{isEn ? 'Cash Count' : 'العدّ الفعلي'}</th>
              <th>{isEn ? 'Receivable' : 'المستحق'}</th>
              <th>{isEn ? 'Actions' : 'الإجراءات'}</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((site) => {
              const bal = calcTreasury(site);
              const rec = calcReceivableTotal(site);
              const cashStatus = getCashCountStatus(site, lang);
              return (
                <tr key={site.id} data-testid={`site-row-${site.id}`}>
                  <td>
                    <div className={styles.siteNameInner}>
                      <Store size={15} aria-hidden="true" />
                      <span>{isEn ? site.enName : site.arName}</span>
                      {site.kind === 'online' ? <span className={`${styles.pill} ${styles.pillInfo}`}>{isEn ? 'COD Cash' : 'أونلاين COD'}</span> : null}
                    </div>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.id, 'sales')}>
                      {fmtMoney(site.grossSales, lang)}
                    </button>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.id, 'refunds')}>
                      {fmtMoney(site.refundsPaidAtSite, lang)}
                    </button>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.id, 'treasury')}>
                      {fmtMoney(bal, lang)}
                    </button>
                  </td>
                  <td>
                    <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>
                      {cashStatus.pill}
                    </span>
                  </td>
                  <td>
                    {rec > 0 ? (
                      <div className={styles.cellInlineWrap}>
                        <strong className={styles.num}>{fmtMoney(rec, lang)}</strong>
                        {site.receivableVerifying > 0 ? (
                          <span className={`${styles.pill} ${styles.pillWarning}`}>
                            {isEn ? `Verify ${fmtMoney(site.receivableVerifying, lang)}` : `تحقق ${fmtMoney(site.receivableVerifying, lang)}`}
                          </span>
                        ) : null}
                      </div>
                    ) : <span className={styles.num}>{fmtMoney(0, lang)}</span>}
                  </td>
                  <td>
                    <div className={styles.tableActionsRow}>
                      <button
                        type="button"
                        className={`${styles.primaryBtn} ${styles.smallBtn}`}
                        disabled={bal <= 0}
                        onClick={() => onWithdrawSite(site.id)}
                      >
                        <ArrowDownToLine size={13} aria-hidden="true" />
                        <span>{isEn ? 'Withdraw' : 'سحب نقد'}</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                        onClick={() => onAuditSite(site.id, 'treasury')}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>{isEn ? 'Audit' : 'تدقيق'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * REPORTS -> TREASURY TAB (Calm Tabs layout for Admin)
 * ═══════════════════════════════════════════════════════════════════════════ */
function TreasuryReportsView({
  role,
  lang,
  isEn,
  sites,
  branchSite,
  onlineSite,
  onlineAcct,
  mgmtAcct,
  onAuditSite,
  onWithdrawSite,
  onOpenMgmtModal,
  onReverseMovement,
}) {
  const [innerTab, setInnerTab] = useState('locations'); // 'locations' | 'ledger' | 'summary'

  if (role !== 'admin') {
    const activeSite = role === 'online' ? onlineSite : branchSite;
    return (
      <div className={styles.reportsStack} data-testid="role-treasury-report">
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>
                {isEn ? `Treasury Report: ${activeSite.enName}` : `تبويب الخزينة · ${activeSite.arName}`}
              </h2>
              <p className={styles.panelHint}>
                {isEn
                  ? 'Scoped strictly to your store treasury statement and chronological movements.'
                  : 'يعرض كشف خزينة متجرك وحركاتها النقدية فقط وفق صلاحية دورك.'}
              </p>
            </div>
          </div>
          <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {activeSite.kind === 'online' ? (
              <OnlineAccountingBreakdown onlineSite={activeSite} onlineAcct={onlineAcct} lang={lang} isEn={isEn} />
            ) : (
              <BranchAccountingBreakdown site={activeSite} lang={lang} isEn={isEn} />
            )}
            <CashMovementsAccordion key={activeSite.id} site={activeSite} role={role} lang={lang} isEn={isEn} />
          </div>
        </section>
      </div>
    );
  }

  const sitesCashTotal = sites.reduce((sum, s) => sum + calcTreasury(s), 0);
  const maxCategoryAmount = Math.max(
    1,
    ...MANAGEMENT_DISBURSEMENT_CATEGORIES.map((c) => mgmtAcct.byCategory[c.id] || 0),
  );

  function renderLedgerRows(movements, compactTable = false) {
    if (compactTable) {
      return (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable} data-testid="mgmt-ledger-list">
            <thead>
              <tr>
                <th>{isEn ? 'Ref & Time' : 'المرجع والوقت'}</th>
                <th>{isEn ? 'Movement' : 'الحركة'}</th>
                <th>{isEn ? 'Amount' : 'المبلغ'}</th>
                <th>{isEn ? 'Action' : 'إجراء'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span className={styles.num}>{BUSINESS_DATE_DISPLAY}</span></td>
                <td>{isEn ? 'Opening Management Balance' : 'الرصيد الافتتاحي لخزينة الإدارة'}</td>
                <td><strong className={styles.num}>{fmtMoney(mgmtAcct.opening, lang)}</strong></td>
                <td><span style={{ fontSize: 11, color: 'var(--home-ink-muted)' }}>{isEn ? 'Opening' : 'افتتاحي'}</span></td>
              </tr>
              {movements.map((mv) => {
                const meta = ADMIN_MOVEMENT_META[mv.type] || { ar: mv.type, en: mv.type, tone: 'neutral' };
                const cat = mv.category ? MANAGEMENT_DISBURSEMENT_CATEGORIES.find((c) => c.id === mv.category) : null;
                const canReverse = !mv.reversedByRef && mv.type !== 'movement_reversal';
                return (
                  <tr key={mv.id} data-testid={`mgmt-ledger-item-${mv.ref}`}>
                    <td>
                      <strong className={styles.num}>{mv.ref}</strong>
                      <div style={{ fontSize: 11, color: 'var(--home-ink-muted)' }}><span className={styles.num}>{mv.time}</span></div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--home-ink)' }}>
                        {isEn ? mv.noteEn : mv.noteAr}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--home-ink-muted)', marginBlockStart: 2 }}>
                        {isEn ? meta.en : meta.ar}
                        {cat ? ` · ${isEn ? cat.en : cat.ar}` : ''}
                        {mv.siteId ? ` · ${isEn ? mv.siteEn : mv.siteAr}` : ''}
                        {mv.reversedByRef ? ` · ${isEn ? `Reversed (${mv.reversedByRef})` : `معكوسة (${mv.reversedByRef})`}` : ''}
                      </div>
                    </td>
                    <td>
                      <strong className={`${mv.signedAmount >= 0 ? styles.amountIn : styles.amountOut} ${styles.num}`}>
                        {fmtSignedMoney(mv.signedAmount, lang)}
                      </strong>
                    </td>
                    <td>
                      {canReverse ? (
                        <button
                          type="button"
                          className={styles.reverseBtn}
                          onClick={() => onReverseMovement('mgmt', mv.ref, mv.siteId)}
                        >
                          <Undo2 size={12} aria-hidden="true" />
                          <span>{isEn ? 'Reverse' : 'عكس حركة'}</span>
                        </button>
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--home-ink-muted)' }}>
                          {mv.reversedByRef ? (isEn ? 'Reversed' : 'معكوسة') : (isEn ? 'Reversal' : 'قيد عكسي')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className={styles.cashLogBody} data-testid="mgmt-ledger-list">
        <div className={styles.movementItem}>
          <div>
            <div className={styles.movementDesc}>{isEn ? 'Opening Management Balance' : 'الرصيد الافتتاحي لخزينة الإدارة'}</div>
            <div className={styles.movementMeta}>{BUSINESS_DATE_DISPLAY}</div>
          </div>
          <span className={styles.movementAmount}>{fmtMoney(mgmtAcct.opening, lang)}</span>
        </div>

        {movements.map((mv) => {
          const meta = ADMIN_MOVEMENT_META[mv.type] || { ar: mv.type, en: mv.type, tone: 'neutral' };
          const cat = mv.category ? MANAGEMENT_DISBURSEMENT_CATEGORIES.find((c) => c.id === mv.category) : null;
          const canReverse = !mv.reversedByRef && mv.type !== 'movement_reversal';
          return (
            <div key={mv.id} className={styles.movementItem} data-testid={`mgmt-ledger-item-${mv.ref}`}>
              <div style={{ minWidth: 0 }}>
                <div className={styles.movementTitleRow}>
                  <span className={`${styles.pill} ${pillClass(meta.tone)}`}>{isEn ? meta.en : meta.ar}</span>
                  {mv.reversedByRef ? (
                    <span className={`${styles.pill} ${styles.pillNeutral}`}>
                      {isEn ? `Reversed · ${mv.reversedByRef}` : `معكوسة · ${mv.reversedByRef}`}
                    </span>
                  ) : null}
                </div>
                <div className={styles.movementDesc}>{isEn ? mv.noteEn : mv.noteAr}</div>
                <div className={styles.movementMeta}>
                  {mv.ref} · {mv.time}
                  {cat ? ` · ${isEn ? cat.en : cat.ar}` : ''}
                  {mv.siteId ? ` · ${isEn ? mv.siteEn : mv.siteAr}` : ''}
                  {` · ${isEn ? mv.actorEn : mv.actorAr}`}
                </div>
              </div>
              <div className={styles.movementSide}>
                <span className={`${styles.movementAmount} ${mv.signedAmount >= 0 ? styles.amountIn : styles.amountOut}`}>
                  {fmtSignedMoney(mv.signedAmount, lang)}
                </span>
                {canReverse ? (
                  <button
                    type="button"
                    className={styles.reverseBtn}
                    onClick={() => onReverseMovement('mgmt', mv.ref, mv.siteId)}
                  >
                    <Undo2 size={12} aria-hidden="true" />
                    <span>{isEn ? 'Reverse' : 'عكس حركة'}</span>
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  /* ── Calm tabs layout (chosen design, formerly variant A) ─────────────── */
  return (
    <div className={styles.reportsStack} data-testid="admin-treasury-report">
      <section className={styles.calmHeroCard} aria-labelledby="calm-hero-heading">
        <div className={styles.calmHeroPair}>
          <div className={styles.calmHeroMetric}>
            <div className={styles.calmMetricHeader}>
              <Landmark size={17} style={{ color: 'var(--home-gold-text)' }} aria-hidden="true" />
              <span id="calm-hero-heading" className={styles.calmMetricLabel}>
                {isEn ? 'Management Treasury' : 'خزينة الإدارة'}
              </span>
              <span className={`${styles.pill} ${styles.pillGold}`}>
                {isEn ? 'Admin Only' : 'للمدير حصراً'}
              </span>
            </div>
            <strong className={styles.calmMetricValue} data-testid="reports-mgmt-balance">
              {fmtMoney(mgmtAcct.balance, lang)}
            </strong>
            <span className={styles.calmMetricHint}>
              {isEn
                ? 'Separate from store cash and electronic wallets.'
                : 'منفصلة عن نقد المتاجر والمحافظ الإلكترونية.'}
            </span>
          </div>

          <div className={styles.calmHeroMetric}>
            <div className={styles.calmMetricHeader}>
              <Wallet size={17} style={{ color: 'var(--home-info)' }} aria-hidden="true" />
              <span className={styles.calmMetricLabel}>
                {isEn ? 'Stores Cash (4)' : 'نقد المتاجر (4)'}
              </span>
            </div>
            <strong className={styles.calmMetricValue} data-testid="reports-sites-cash-total">
              {fmtMoney(sitesCashTotal, lang)}
            </strong>
            <span className={styles.calmMetricHint}>
              {isEn
                ? 'Available cash across Online COD and the 3 physical branches.'
                : 'إجمالي النقد المتاح للسحب في الأونلاين COD والفروع الثلاثة.'}
            </span>
          </div>
        </div>

        <div className={styles.calmActionBar}>
          <button
            type="button"
            className={`${styles.primaryBtn} ${styles.smallBtn}`}
            onClick={() => onWithdrawSite('midan')}
          >
            <ArrowDownToLine size={14} aria-hidden="true" />
            <span>{isEn ? 'Withdraw from Store' : 'سحب من متجر'}</span>
          </button>
          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
            onClick={() => onOpenMgmtModal('mgmtDisburse')}
          >
            <ArrowUpFromLine size={14} aria-hidden="true" />
            <span>{isEn ? 'Disburse' : 'صرف'}</span>
          </button>
          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
            onClick={() => onOpenMgmtModal('mgmtFundSite')}
          >
            <Send size={14} aria-hidden="true" />
            <span>{isEn ? 'Transfer to Store' : 'تحويل لمتجر'}</span>
          </button>
          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
            onClick={() => onOpenMgmtModal('mgmtDeposit')}
          >
            <PlusCircle size={14} aria-hidden="true" />
            <span>{isEn ? 'Direct Deposit' : 'إيداع مباشر'}</span>
          </button>
        </div>
      </section>

      <div className={styles.segmentedTabs} role="tablist" data-testid="reports-inner-tabs" aria-label={isEn ? 'Treasury sections' : 'أقسام الخزينة'}>
        {[
          { id: 'locations', ar: 'خزائن المتاجر (4)', en: 'Stores (4)' },
          { id: 'ledger', ar: `سجل خزينة الإدارة (${fmtNum(mgmtAcct.orderedMovements.length)})`, en: `Management Ledger (${fmtNum(mgmtAcct.orderedMovements.length)})` },
          { id: 'summary', ar: 'ملخص الصرف', en: 'Disbursement Summary' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={innerTab === tab.id}
            className={`${styles.segmentedTab} ${innerTab === tab.id ? styles.segmentedTabActive : ''}`}
            onClick={() => setInnerTab(tab.id)}
          >
            {isEn ? tab.en : tab.ar}
          </button>
        ))}
      </div>

      {innerTab === 'locations' ? (
        <section className={styles.panel}>
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{isEn ? 'Store / Branch' : 'المتجر / الفرع'}</th>
                  <th>{isEn ? 'Calculated Cash' : 'الرصيد المحسوب'}</th>
                  <th>{isEn ? 'Cash Count' : 'العدّ الفعلي'}</th>
                  <th>{isEn ? 'Actions' : 'الإجراءات'}</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((site) => {
                  const bal = calcTreasury(site);
                  const cashStatus = getCashCountStatus(site, lang);
                  return (
                    <tr key={site.id} data-testid={`site-row-${site.id}`}>
                      <td>
                        <div className={styles.siteNameInner}>
                          <Store size={15} aria-hidden="true" />
                          <span>{isEn ? site.enName : site.arName}</span>
                          {site.kind === 'online' ? <span className={`${styles.pill} ${styles.pillInfo}`}>{isEn ? 'COD' : 'أونلاين COD'}</span> : null}
                        </div>
                      </td>
                      <td><strong className={styles.num}>{fmtMoney(bal, lang)}</strong></td>
                      <td><span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{cashStatus.pill}</span></td>
                      <td>
                        <div className={styles.tableActionsRow}>
                          <button
                            type="button"
                            className={`${styles.primaryBtn} ${styles.smallBtn}`}
                            disabled={bal <= 0}
                            onClick={() => onWithdrawSite(site.id)}
                          >
                            <ArrowDownToLine size={13} aria-hidden="true" />
                            <span>{isEn ? 'Withdraw' : 'سحب نقد'}</span>
                          </button>
                          <button
                            type="button"
                            className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                            onClick={() => onAuditSite(site.id, 'treasury')}
                          >
                            <Eye size={13} aria-hidden="true" />
                            <span>{isEn ? 'Statement' : 'كشف'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {innerTab === 'ledger' ? (
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>{isEn ? 'Management Treasury Movements' : 'سجل حركات خزينة الإدارة'}</h2>
            <span className={styles.railSubNote}>
              {isEn ? 'Chronological oldest-to-newest · Reversals create linked entries' : 'مرتب زمنياً من الأقدم للأحدث'}
            </span>
          </div>
          {renderLedgerRows(mgmtAcct.orderedMovements, false)}
        </section>
      ) : null}

      {innerTab === 'summary' ? (
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>{isEn ? 'Disbursements by Category' : 'توزيع الصرف حسب الفئة'}</h2>
            <strong className={styles.amountOut}>-{fmtMoney(mgmtAcct.disbursementsOut, lang)}</strong>
          </div>
          <div className={styles.categoryProgressList}>
            {MANAGEMENT_DISBURSEMENT_CATEGORIES.map((cat) => {
              const amount = mgmtAcct.byCategory[cat.id] || 0;
              const pct = Math.round((amount / maxCategoryAmount) * 100);
              return (
                <div key={cat.id} className={styles.categoryProgressRow}>
                  <div className={styles.categoryProgressTop}>
                    <span>{isEn ? cat.en : cat.ar}</span>
                    <strong className={styles.num}>{fmtMoney(amount, lang)}</strong>
                  </div>
                  <div className={styles.categoryProgressTrack}>
                    <div className={styles.categoryProgressFill} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className={styles.scopeFootnote}>
            {isEn
              ? `Inflows from stores & deposits: +${fmtMoney(mgmtAcct.withdrawalsIn + mgmtAcct.directDepositsIn, lang)} · Store cash transfers: ${fmtMoney(mgmtAcct.fundingsOut, lang)}. Withdrawals and transfers stay separate from sales and profit reports.`
              : `وارد السحب والإيداع: +${fmtMoney(mgmtAcct.withdrawalsIn + mgmtAcct.directDepositsIn, lang)} · تحويلات المتاجر: ${fmtMoney(mgmtAcct.fundingsOut, lang)}. تبقى هذه الحركات منفصلة تماماً عن تقارير المبيعات والأرباح.`}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * FLOATING PROTOTYPE TOOLS BAR (DEV only: empty-state preview and reset)
 * ═══════════════════════════════════════════════════════════════════════════ */
function PrototypeSwitcher({
  activePage,
  simulateEmpty,
  onToggleEmpty,
  mutated,
  onReset,
  isEn,
}) {
  if (activePage !== 'home' && !mutated) return null;

  return (
    <div className={styles.previewToolsBar} role="region" aria-label={isEn ? 'Prototype tools' : 'أدوات النموذج'}>
      {activePage === 'home' ? (
        <>
          <button
            type="button"
            className={`${styles.floatToolBtn} ${simulateEmpty ? styles.floatToolActive : ''}`}
            onClick={onToggleEmpty}
            title={isEn ? 'Toggle zero-tasks state preview' : 'معاينة حالة عدم وجود مهام مفتوحة'}
          >
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>{isEn ? (simulateEmpty ? 'Empty: On' : 'Empty') : (simulateEmpty ? 'فراغ: مفعّل' : 'حالة فراغ')}</span>
          </button>
        </>
      ) : null}

      {mutated ? (
        <>
          {activePage === 'home' ? <span className={styles.switcherDivider} aria-hidden="true" /> : null}
          <button
            type="button"
            className={styles.floatToolBtn}
            onClick={onReset}
            title={isEn ? 'Reset prototype demo actions' : 'إعادة ضبط بيانات النموذج'}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>{isEn ? 'Reset' : 'إعادة ضبط'}</span>
          </button>
        </>
      ) : null}
    </div>
  );
}

function EmptyQueueState({ role, isEn }) {
  return (
    <div className={styles.emptyQueue}>
      <div className={styles.emptyGlyph} aria-hidden="true">
        <CheckCircle2 size={24} />
      </div>
      <h3>
        {role === 'admin'
          ? (isEn ? 'No open discrepancies or escalations' : 'لا توجد فروقات أو حالات تدخل مفتوحة الآن')
          : (isEn ? 'All caught up for now' : 'لا توجد مهام مفتوحة بانتظارك الآن')}
      </h3>
      <p>
        {role === 'admin'
          ? (isEn ? 'All transfers, branch settlements, and physical cash counts are currently reconciled.' : 'جميع التحويلات ودفعات الفروع وعدّ الخزائن مطابقة حالياً، ويمكنك تدقيق أي متجر أو فرع من الجدول أدناه.')
          : (isEn ? 'New transfers, settlement payments, or order tasks assigned to your scope will appear here automatically.' : 'أي تحويل جديد أو دفعة تسديد أو مهمة تجهيز ضمن نطاقك ستظهر هنا فور صدورها.')}
      </p>
    </div>
  );
}

function CashCountForm({ site, lang, isEn, onSave }) {
  const calculated = calcTreasury(site);
  const [inputVal, setInputVal] = useState(String(calculated));
  const parsed = inputVal.trim() === '' ? null : Number(inputVal);
  const diff = parsed !== null && !Number.isNaN(parsed) ? parsed - calculated : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label htmlFor={`cash-count-${site.id}`}>
            {isEn ? `Physical Cash Counted (${site.enName})` : `المبلغ المعدود فعلياً (${site.arName})`}
          </label>
          <input
            id={`cash-count-${site.id}`}
            type="number"
            min="0"
            step="1"
            className={styles.input}
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={parsed === null || Number.isNaN(parsed) || parsed < 0}
          onClick={() => onSave(parsed)}
        >
          {isEn ? 'Save Count' : 'حفظ العدّ الفعلي'}
        </button>
      </div>

      {diff !== null ? (
        <div className={`${styles.varianceNotice} ${diff === 0 ? styles.varianceMatch : styles.varianceDiff}`} role="status">
          {diff === 0 ? (
            isEn
              ? `Matches calculated balance (${fmtMoney(calculated, lang)}). Saving records this count silently without alerting Admin.`
              : `مطابق تماماً للرصيد المحسوب (${fmtMoney(calculated, lang)}). يُحفظ في السجل دون إرسال إشعار لمدير المتاجر.`
          ) : (
            isEn
              ? `Variance detected before saving: ${diff < 0 ? `${fmtMoney(Math.abs(diff), lang)} shortage` : `${fmtMoney(diff, lang)} surplus`} vs calculated ${fmtMoney(calculated, lang)}. You may recount, or save to notify the Stores Manager.`
              : `فرق قبل الحفظ: ${diff < 0 ? `نقص ${fmtMoney(Math.abs(diff), lang)}` : `زيادة ${fmtMoney(diff, lang)}`} عن المحسوب (${fmtMoney(calculated, lang)}). يمكنك إعادة العدّ أو الحفظ مع إشعار مدير المتاجر.`
          )}
        </div>
      ) : null}
    </div>
  );
}

function TaskExecutionControls({
  task,
  lang,
  isEn,
  onCompleteSimpleTask,
  onBranchConfirmSettlement,
  onOnlineSendSettlement,
  onAdminResolveShortfall,
  onAuditSite,
}) {
  const [countedCash, setCountedCash] = useState(String(task.sentAmount || task.amount || 0));
  const [countedQty, setCountedQty] = useState(String(task.sentQty || task.qty || 1));

  if (task.id === 'br-st-0041') {
    const val = Number(countedCash) || 0;
    const shortfall = Math.max(0, (task.sentAmount || 200) - val);
    return (
      <>
        <div className={styles.formRow}>
          <div className={styles.field}>
            <label htmlFor={`recv-${task.id}`}>
              {isEn ? `Actual Amount Counted (Sent: ${fmtMoney(task.sentAmount, lang)})` : `المبلغ المعدود فعلياً (المرسل: ${fmtMoney(task.sentAmount, lang)})`}
            </label>
            <input
              id={`recv-${task.id}`}
              type="number"
              min="0"
              max={task.sentAmount}
              className={styles.input}
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
            />
          </div>
          <button type="button" className={styles.primaryBtn} onClick={() => onBranchConfirmSettlement(task, val)}>
            {isEn ? 'Confirm Receipt' : 'تأكيد الاستلام'}
          </button>
        </div>
        {shortfall > 0 ? (
          <div className={`${styles.varianceNotice} ${styles.varianceDiff}`}>
            {isEn
              ? `Shortfall of ${fmtMoney(shortfall, lang)} will remain in Receivable as "Under Verification" and notify Stores Manager (#50).`
              : `سيُضاف ${fmtMoney(val, lang)} لداخل الخزينة ويبقى فرق ${fmtMoney(shortfall, lang)} «قيد التحقق» مع إشعار مدير المتاجر.`}
          </div>
        ) : (
          <div className={`${styles.varianceNotice} ${styles.varianceMatch}`}>
            {isEn
              ? `Full match: ${fmtMoney(val, lang)} will be added to Al-Midan inflows and reduce receivable.`
              : `مطابق للمبلغ المرسل: سيُضاف ${fmtMoney(val, lang)} إلى داخل خزينة الفرع وينخفض المستحق بالقيمة نفسها.`}
          </div>
        )}
      </>
    );
  }

  if (task.id === 'on-set-bab') {
    return (
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label htmlFor={`send-${task.id}`}>
            {isEn ? `Payment Amount (Available: ${fmtMoney(task.amount, lang)})` : `قيمة الدفعة المدفوعة للفرع (المتاح: ${fmtMoney(task.amount, lang)})`}
          </label>
          <input
            id={`send-${task.id}`}
            type="number"
            min="1"
            max={task.amount}
            className={styles.input}
            value={countedCash}
            onChange={(e) => setCountedCash(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => onOnlineSendSettlement(task.targetSiteId, countedCash, task.id)}
        >
          <Send size={15} aria-hidden="true" />
          <span>{isEn ? 'Confirm Dispatch' : 'تأكيد دفع وإرسال الدفعة'}</span>
        </button>
      </div>
    );
  }

  if (task.id === 'ad-st-0039') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ fontSize: 12, color: 'var(--home-ink-muted)', lineHeight: 1.55 }}>
          {isEn
            ? 'Per #50: if the missing $20 arrives later, confirm late receipt into Bab Touma inflows; if confirmed lost/not arriving, record verification so Online can settle it in a new payment.'
            : 'وفق قرار #50: إذا وصلت الـ 20 $ لاحقاً يُؤكّد استلامها على الدفعة نفسها، وإذا ثبت أنها لن تصل يثبّت مدير المتاجر نتيجة التحقق لتصبح متاحة للتسديد بدفعة جديدة.'}
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className={styles.primaryBtn} onClick={() => onAdminResolveShortfall(task, 'not_arriving')}>
            {isEn ? 'Will Not Arrive (Re-open $20 to Settle)' : 'ثبت أنها لن تصل (إتاحتها للتسديد)'}
          </button>
          <button type="button" className={styles.secondaryBtn} onClick={() => onAdminResolveShortfall(task, 'received_later')}>
            {isEn ? 'Confirm Late Receipt ($20)' : 'تأكيد وصولها لاحقاً (20 $)'}
          </button>
        </div>
      </div>
    );
  }

  if (task.id === 'ad-cc-0114') {
    return (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={styles.primaryBtn} onClick={() => onAuditSite('midan', 'treasury')}>
          <Eye size={15} aria-hidden="true" />
          <span>{isEn ? 'Inspect Al-Midan Treasury Statement' : 'فتح كشف خزينة فرع الميدان'}</span>
        </button>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={() => onCompleteSimpleTask(
            task.id,
            'تم توثيق مراجعة فرق العدّ الفعلي (نقص 10 $) لفرع الميدان.',
            'Documented review of Al-Midan cash count shortage ($10).',
          )}
        >
          {isEn ? 'Mark Reviewed' : 'تمت المراجعة والتوثيق'}
        </button>
      </div>
    );
  }

  if (task.sentQty) {
    return (
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label htmlFor={`qty-${task.id}`}>
            {isEn ? `Counted Units (Sent: ${fmtNum(task.sentQty)})` : `الكمية المعدودة فعلياً (المرسل: ${fmtNum(task.sentQty)})`}
          </label>
          <input
            id={`qty-${task.id}`}
            type="number"
            min="0"
            max={task.sentQty}
            className={styles.input}
            value={countedQty}
            onChange={(e) => setCountedQty(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={styles.primaryBtn}
          onClick={() => {
            const received = Number(countedQty) || 0;
            const short = Math.max(0, task.sentQty - received);
            onCompleteSimpleTask(
              task.id,
              short > 0
                ? `تم تسجيل استلام ${fmtNum(received)} من ${fmtNum(task.sentQty)} على ${task.ref} وفتح فرق ${fmtNum(short)} لمدير المتاجر.`
                : `تم تأكيد عدّ واستلام ${fmtNum(received)} قطعة بالكامل على ${task.ref}.`,
              short > 0
                ? `Recorded ${fmtNum(received)} of ${fmtNum(task.sentQty)} on ${task.ref}; shortage of ${fmtNum(short)} escalated to Admin.`
                : `Confirmed full receipt of ${fmtNum(received)} units on ${task.ref}.`,
            );
          }}
        >
          {isEn ? 'Confirm Counted Receipt' : 'تأكيد العدّ والاستلام'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, color: 'var(--home-ink-muted)' }}>
        {isEn ? `Target screen: ${task.en.destination}` : `السجل المرتبط: ${task.ar.destination}`}
      </span>
      <button
        type="button"
        className={styles.primaryBtn}
        onClick={() => onCompleteSimpleTask(
          task.id,
          `تم تنفيذ الإجراء على ${task.ref} بنجاح.`,
          `Completed action on ${task.ref}.`,
        )}
      >
        {task[lang].cta}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * CENTERED POPUP WINDOW (Focus-trapped Modal)
 * ═══════════════════════════════════════════════════════════════════════════ */
function WithdrawSiteForm({
  initialSiteId,
  sites,
  siteMap,
  mgmtAcct,
  lang,
  isEn,
  onSubmit,
}) {
  const [siteId, setSiteId] = useState(initialSiteId || 'midan');
  const [countedInput, setCountedInput] = useState('');
  const [closeVariance, setCloseVariance] = useState(false);
  const [varianceReason, setVarianceReason] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [showCountSection, setShowCountSection] = useState(false); // Optional count disclosure
  const [presetC, setPresetC] = useState('full'); // 'full' | 'partial'

  const site = siteMap[siteId] || sites[0];
  const calculated = calcTreasury(site);
  const cashStatus = getCashCountStatus(site, lang);

  const countActive = showCountSection;
  const hasCount = countActive && countedInput.trim() !== '';
  const countedVal = hasCount ? Number(countedInput) : null;
  const isCountValid = !hasCount || (!Number.isNaN(countedVal) && countedVal >= 0);
  const diff = hasCount && isCountValid ? countedVal - calculated : 0;
  const hasVariance = hasCount && isCountValid && diff !== 0;
  const applyVariance = hasVariance && closeVariance;

  const maxWithdrawable = !hasCount || !isCountValid
    ? Math.max(0, calculated)
    : applyVariance
      ? Math.max(0, countedVal)
      : Math.max(0, Math.min(countedVal, calculated));

  const parsedAmount = presetC === 'full'
    ? (maxWithdrawable > 0 ? maxWithdrawable : null)
    : (amountInput.trim() === '' ? null : Number(amountInput));
  const isAmountValid = parsedAmount !== null && !Number.isNaN(parsedAmount) && parsedAmount > 0 && parsedAmount <= maxWithdrawable;

  const siteAfterBook = (applyVariance ? countedVal : calculated) - (isAmountValid ? parsedAmount : 0);
  const remainingFloat = hasCount && isCountValid
    ? Math.max(0, countedVal - (isAmountValid ? parsedAmount : 0))
    : Math.max(0, siteAfterBook);

  const needsVarianceReason = applyVariance && varianceReason.trim() === '';
  const canSubmit = maxWithdrawable > 0 && isCountValid && isAmountValid && !needsVarianceReason;

  function handleSiteChange(nextSiteId) {
    setSiteId(nextSiteId);
    setCountedInput('');
    setCloseVariance(false);
    setVarianceReason('');
    setAmountInput('');
    setNote('');
  }

  function renderSiteSelector() {
    return (
      <div className={styles.field}>
        <label htmlFor="withdraw-site-select">{isEn ? 'Store / Branch' : 'المتجر / الفرع'}</label>
        <div className={styles.selectWrap}>
          <select
            id="withdraw-site-select"
            className={styles.selectInput}
            value={site.id}
            onChange={(e) => handleSiteChange(e.target.value)}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {isEn ? s.enName : s.arName} ({fmtMoney(calcTreasury(s), lang)})
              </option>
            ))}
          </select>
          <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
        </div>
      </div>
    );
  }

  function renderCountAndVarianceFields() {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className={styles.field}>
          <label htmlFor="withdraw-counted-input">
            {isEn ? 'Actual Cash Counted in Drawer' : 'المبلغ المعدود فعلياً في الصندوق'}
          </label>
          <input
            id="withdraw-counted-input"
            type="number"
            min="0"
            step="1"
            className={styles.input}
            placeholder={isEn ? `Expected: ${fmtMoney(calculated, lang)}` : `المتوقع في الدفتر: ${fmtMoney(calculated, lang)}`}
            value={countedInput}
            onChange={(e) => setCountedInput(e.target.value)}
          />
        </div>

        {hasCount && !isCountValid ? (
          <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
            {isEn ? 'Enter a valid non-negative cash count.' : 'أدخل مبلغاً صحيحاً (0 أو أكبر).'}
          </div>
        ) : hasCount && diff === 0 ? (
          <div className={`${styles.varianceNotice} ${styles.varianceMatch}`} role="status">
            {isEn ? 'Count matches calculated balance cleanly.' : 'مطابق تماماً للرصيد المحسوب.'}
          </div>
        ) : hasVariance ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="status">
              {diff < 0
                ? (isEn
                    ? `Shortage of ${fmtMoney(Math.abs(diff), lang)} vs calculated (${fmtMoney(calculated, lang)}). Only the cash actually received enters Management Treasury.`
                    : `فرق نقص ${fmtMoney(Math.abs(diff), lang)} عن المحسوب (${fmtMoney(calculated, lang)}). يدخل خزينة الإدارة المبلغ المستلم فعلياً فقط.`)
                : (isEn
                    ? `Surplus of ${fmtMoney(diff, lang)} vs calculated (${fmtMoney(calculated, lang)}).`
                    : `فرق زيادة ${fmtMoney(diff, lang)} عن المحسوب (${fmtMoney(calculated, lang)}).`)}
            </div>

            <label className={styles.checkboxRow}>
              <input
                id="withdraw-close-variance"
                type="checkbox"
                className={styles.checkboxInput}
                checked={closeVariance}
                onChange={(e) => setCloseVariance(e.target.checked)}
              />
              <span className={styles.checkboxCopy}>
                <span className={styles.checkboxTitle}>
                  {isEn
                    ? `Close difference on site (${fmtSignedMoney(diff, lang)})`
                    : `إغلاق الفرق بتسوية رصيد المتجر (${fmtSignedMoney(diff, lang)})`}
                </span>
                <span className={styles.checkboxHint}>
                  {isEn
                    ? 'Matches the site book balance to the actual cash, or leave unchecked to review later.'
                    : 'يطابق رصيد المتجر مع النقد الفعلي، أو اتركه غير مفعّل لمراجعته لاحقاً.'}
                </span>
              </span>
            </label>

            {closeVariance ? (
              <div className={styles.field}>
                <label htmlFor="withdraw-variance-reason">
                  {isEn ? 'Reason for difference (Required)' : 'سبب الفرق (إلزامي)'}
                </label>
                <input
                  id="withdraw-variance-reason"
                  type="text"
                  className={styles.input}
                  placeholder={isEn ? 'Brief explanation...' : 'سبب مختصر لتوثيق التسوية...'}
                  value={varianceReason}
                  onChange={(e) => setVarianceReason(e.target.value)}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  function renderValidationAlert() {
    if (maxWithdrawable <= 0) {
      return (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {isEn ? 'Available cash is $0; nothing to withdraw.' : 'الرصيد المتاح 0 $ ولا يوجد مبلغ للسحب.'}
        </div>
      );
    }
    if (parsedAmount !== null && !isAmountValid && presetC !== 'full') {
      return (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {isEn
            ? `Enter an amount between $1 and ${fmtMoney(maxWithdrawable, lang)}.`
            : `أدخل مبلغاً بين 1 $ و ${fmtMoney(maxWithdrawable, lang)}.`}
        </div>
      );
    }
    return null;
  }

  function submitPayload() {
    onSubmit({
      siteId: site.id,
      withdrawAmount: parsedAmount,
      countedCash: hasCount ? countedVal : null,
      closeVariance: applyVariance,
      varianceReason,
      note,
    });
  }

  /* ── Preset Action Cards (Zero-Typing Full Reset) ─────────────────────────── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {renderSiteSelector()}

      <div className={styles.balanceStrip}>
        <div>
          <div style={{ fontSize: 12, color: 'var(--home-ink-muted)', fontWeight: 700 }}>
            {isEn ? 'Cash Available in Store' : 'النقد المتاح في المتجر'}
          </div>
          <strong className={styles.balanceStripNum} data-testid="withdraw-site-calculated">
            {fmtMoney(calculated, lang)}
          </strong>
        </div>
        <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{cashStatus.pill}</span>
      </div>

      <div className={styles.presetModeGrid} data-testid="withdraw-preset-cards">
        <button
          type="button"
          className={`${styles.presetModeCard} ${presetC === 'full' ? styles.presetModeCardActive : ''}`}
          data-testid="full-reset-btn"
          disabled={maxWithdrawable <= 0}
          onClick={() => {
            setPresetC('full');
            setAmountInput(String(maxWithdrawable));
          }}
        >
          <span className={styles.presetModeTitle}>{isEn ? 'Full Reset' : 'تصفير كامل'}</span>
          <span className={styles.presetModeSub}>
            {isEn ? `Withdraw all (${fmtMoney(maxWithdrawable, lang)})` : `سحب الكامل (${fmtMoney(maxWithdrawable, lang)})`}
          </span>
        </button>

        <button
          type="button"
          className={`${styles.presetModeCard} ${presetC === 'partial' ? styles.presetModeCardActive : ''}`}
          disabled={maxWithdrawable <= 0}
          onClick={() => {
            setPresetC('partial');
            if (amountInput === String(maxWithdrawable)) setAmountInput('');
          }}
        >
          <span className={styles.presetModeTitle}>{isEn ? 'Partial (Keep Float)' : 'سحب جزئي (مع عهدة)'}</span>
          <span className={styles.presetModeSub}>
            {isEn ? 'Enter amount to withdraw' : 'إبقاء فكة في الصندوق'}
          </span>
        </button>
      </div>

      {presetC === 'partial' ? (
        <div className={styles.field}>
          <label htmlFor="withdraw-amount-input">
            {isEn ? `Amount to Withdraw (Max ${fmtMoney(maxWithdrawable, lang)})` : `المبلغ المسحوب (الحد الأقصى ${fmtMoney(maxWithdrawable, lang)})`}
          </label>
          <input
            id="withdraw-amount-input"
            type="number"
            min="1"
            max={maxWithdrawable}
            step="1"
            className={styles.input}
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
          />
        </div>
      ) : null}

      {renderValidationAlert()}

      <div className={styles.field}>
        <label htmlFor="withdraw-note-input">{isEn ? 'Note (Optional)' : 'ملاحظة (اختياري)'}</label>
        <input
          id="withdraw-note-input"
          type="text"
          className={styles.input}
          placeholder={isEn ? 'Optional note' : 'ملاحظة اختيارية'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <button
        type="button"
        className={styles.disclosureLink}
        data-testid="toggle-count-disclosure"
        aria-expanded={showCountSection}
        onClick={() => setShowCountSection((s) => !s)}
      >
        {showCountSection ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        <span>
          {isEn ? '+ Record cash count or variance' : '+ تسجيل عدّ فعلي أو فرق جرد'}
        </span>
      </button>

      {showCountSection ? (
        <div className={styles.disclosureBox}>{renderCountAndVarianceFields()}</div>
      ) : null}

      <button
        type="button"
        className={styles.primaryBtn}
        data-testid="confirm-withdraw-btn"
        disabled={!canSubmit}
        onClick={submitPayload}
      >
        <ArrowDownToLine size={16} aria-hidden="true" />
        <span>
          {isAmountValid
            ? (isEn ? `Withdraw ${fmtMoney(parsedAmount, lang)}` : `تأكيد سحب ${fmtMoney(parsedAmount, lang)}`)
            : (isEn ? 'Confirm Withdrawal' : 'تأكيد السحب')}
        </span>
      </button>

      <div className={styles.oneLineSummary}>
        <span>
          {isEn ? 'Remaining in store:' : 'المتبقي بالمتجر:'}{' '}
          <strong data-testid="withdraw-preview-site">{fmtMoney(remainingFloat, lang)}</strong>
        </span>
        <span>
          {isEn ? 'Management Treasury:' : 'خزينة الإدارة:'}{' '}
          <strong className={styles.amountIn} data-testid="withdraw-preview-mgmt">
            {fmtMoney(mgmtAcct.balance + (isAmountValid ? parsedAmount : 0), lang)}
          </strong>
        </span>
      </div>
    </div>
  );
}

function MgmtDisburseForm({ mgmtAcct, lang, isEn, onSubmit }) {
  const [categoryId, setCategoryId] = useState(MANAGEMENT_DISBURSEMENT_CATEGORIES[0].id);
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');

  const selectedCat = MANAGEMENT_DISBURSEMENT_CATEGORIES.find((c) => c.id === categoryId) || MANAGEMENT_DISBURSEMENT_CATEGORIES[0];
  const parsedAmount = amountInput.trim() === '' ? null : Number(amountInput);
  const isAmountValid = parsedAmount !== null && !Number.isNaN(parsedAmount) && parsedAmount > 0 && parsedAmount <= mgmtAcct.balance;
  const noteMissing = selectedCat.noteRequired && note.trim() === '';
  const canSubmit = mgmtAcct.balance > 0 && isAmountValid && !noteMissing;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.kvList}>
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? 'Available in Management Treasury' : 'الرصيد المتاح في خزينة الإدارة'}</span>
          <strong>{fmtMoney(mgmtAcct.balance, lang)}</strong>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-disburse-category">{isEn ? 'Disbursement Category' : 'فئة الصرف'}</label>
        <div className={styles.selectWrap}>
          <select
            id="mgmt-disburse-category"
            className={styles.selectInput}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {MANAGEMENT_DISBURSEMENT_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {isEn ? cat.en : cat.ar}
              </option>
            ))}
          </select>
          <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-disburse-amount">{isEn ? 'Amount' : 'مبلغ الصرف'}</label>
        <input
          id="mgmt-disburse-amount"
          type="number"
          min="1"
          max={mgmtAcct.balance}
          step="1"
          className={styles.input}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
        />
      </div>

      {parsedAmount !== null && !isAmountValid ? (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {isEn
            ? `Amount must be greater than $0 and cannot exceed ${fmtMoney(mgmtAcct.balance, lang)} (cannot push Management Treasury negative).`
            : `يجب أن يكون المبلغ أكبر من 0 $ وألا يتجاوز ${fmtMoney(mgmtAcct.balance, lang)} منعاً لانخفاض خزينة الإدارة عن الصفر.`}
        </div>
      ) : null}

      <div className={styles.field}>
        <label htmlFor="mgmt-disburse-note">
          {selectedCat.noteRequired
            ? (isEn ? 'Disbursement Note (Required for "Other")' : 'ملاحظة الصرف (إلزامية عند اختيار «أخرى»)')
            : (isEn ? 'Disbursement Note (Optional)' : 'ملاحظة الصرف (اختيارية)')}
        </label>
        <textarea
          id="mgmt-disburse-note"
          className={styles.textareaInput}
          placeholder={selectedCat.noteRequired
            ? (isEn ? 'Specify the reason for this disbursement...' : 'وضّح سبب الصرف لهذه الفئة...')
            : (isEn ? 'Optional details (recipient, invoice ref, etc.)' : 'تفاصيل اختيارية (المستلم أو رقم الإيصال...)')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      {noteMissing && amountInput.trim() !== '' ? (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {isEn
            ? 'A note is mandatory when the "Other" category is selected.'
            : 'حقل الملاحظة إلزامي عند اختيار فئة «أخرى».'}
        </div>
      ) : null}

      <button
        type="button"
        className={styles.primaryBtn}
        data-testid="confirm-disburse-btn"
        disabled={!canSubmit}
        onClick={() => onSubmit({ categoryId, amountInput: parsedAmount, note })}
      >
        <ArrowUpFromLine size={16} aria-hidden="true" />
        <span>{isEn ? 'Confirm Disbursement' : 'تأكيد الصرف من خزينة الإدارة'}</span>
      </button>
    </div>
  );
}

function MgmtFundSiteForm({ sites, siteMap, mgmtAcct, lang, isEn, onSubmit }) {
  const [targetSiteId, setTargetSiteId] = useState(sites[0]?.id || 'midan');
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');

  const targetSite = siteMap[targetSiteId] || sites[0];
  const parsedAmount = amountInput.trim() === '' ? null : Number(amountInput);
  const isAmountValid = parsedAmount !== null && !Number.isNaN(parsedAmount) && parsedAmount > 0 && parsedAmount <= mgmtAcct.balance;
  const canSubmit = mgmtAcct.balance > 0 && isAmountValid;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.kvList}>
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? 'Management Treasury Available' : 'رصيد خزينة الإدارة المتاح'}</span>
          <strong>{fmtMoney(mgmtAcct.balance, lang)}</strong>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-fund-site-select">{isEn ? 'Recipient Store / Branch (4)' : 'المتجر المستلم للعهدة'}</label>
        <div className={styles.selectWrap}>
          <select
            id="mgmt-fund-site-select"
            className={styles.selectInput}
            value={targetSite.id}
            onChange={(e) => setTargetSiteId(e.target.value)}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {isEn ? s.enName : s.arName} ({isEn ? 'Current' : 'الحالي'}: {fmtMoney(calcTreasury(s), lang)})
              </option>
            ))}
          </select>
          <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-fund-amount">{isEn ? 'Transfer Amount (Float / Change)' : 'مبلغ تحويل العهدة (فكة / صندوق)'}</label>
        <input
          id="mgmt-fund-amount"
          type="number"
          min="1"
          max={mgmtAcct.balance}
          step="1"
          className={styles.input}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
        />
      </div>

      {parsedAmount !== null && !isAmountValid ? (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {isEn
            ? `Amount must be greater than $0 and cannot exceed ${fmtMoney(mgmtAcct.balance, lang)}.`
            : `يجب أن يكون المبلغ أكبر من 0 $ وألا يتجاوز ${fmtMoney(mgmtAcct.balance, lang)}.`}
        </div>
      ) : null}

      <div className={styles.field}>
        <label htmlFor="mgmt-fund-note">{isEn ? 'Note (Optional)' : 'ملاحظة التحويل (اختيارية)'}</label>
        <input
          id="mgmt-fund-note"
          type="text"
          className={styles.input}
          placeholder={isEn ? 'e.g. Morning float replenishment' : 'مثال: إيداع عهدة وفكة للفرع'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className={styles.kvList}>
        <div className={styles.kvRow}>
          <span>{isEn ? 'Management Treasury (Before → After)' : 'خزينة الإدارة (قبل ← بعد)'}</span>
          <strong>
            {fmtMoney(mgmtAcct.balance, lang)} → {fmtMoney(mgmtAcct.balance - (isAmountValid ? parsedAmount : 0), lang)}
          </strong>
        </div>
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? `${targetSite.enName} (Before → After)` : `${targetSite.arName} (قبل ← بعد)`}</span>
          <strong className={styles.amountIn}>
            {fmtMoney(calcTreasury(targetSite), lang)} → {fmtMoney(calcTreasury(targetSite) + (isAmountValid ? parsedAmount : 0), lang)}
          </strong>
        </div>
      </div>

      <button
        type="button"
        className={styles.primaryBtn}
        data-testid="confirm-fund-btn"
        disabled={!canSubmit}
        onClick={() => onSubmit({ targetSiteId: targetSite.id, amountInput: parsedAmount, note })}
      >
        <Send size={15} aria-hidden="true" />
        <span>{isEn ? 'Confirm Store Transfer' : 'تأكيد تحويل العهدة للمتجر'}</span>
      </button>
    </div>
  );
}

function MgmtDepositForm({ mgmtAcct, lang, isEn, onSubmit }) {
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');

  const parsedAmount = amountInput.trim() === '' ? null : Number(amountInput);
  const isAmountValid = parsedAmount !== null && !Number.isNaN(parsedAmount) && parsedAmount > 0;
  const canSubmit = isAmountValid && note.trim().length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.kvList}>
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? 'Current Management Treasury' : 'رصيد خزينة الإدارة الحالي'}</span>
          <strong>{fmtMoney(mgmtAcct.balance, lang)}</strong>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-deposit-amount">{isEn ? 'Direct Cash Deposit Amount' : 'مبلغ الإيداع النقدي المباشر'}</label>
        <input
          id="mgmt-deposit-amount"
          type="number"
          min="1"
          step="1"
          className={styles.input}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="mgmt-deposit-note">{isEn ? 'Deposit Note (Required)' : 'ملاحظة الإيداع (إلزامية)'}</label>
        <textarea
          id="mgmt-deposit-note"
          className={styles.textareaInput}
          placeholder={isEn ? 'e.g. Opening capital injection or cash return' : 'مثال: إيداع رصيد إضافي أو إعادة مبلغ لخزينة الإدارة'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <button
        type="button"
        className={styles.primaryBtn}
        data-testid="confirm-deposit-btn"
        disabled={!canSubmit}
        onClick={() => onSubmit({ amountInput: parsedAmount, note })}
      >
        <PlusCircle size={16} aria-hidden="true" />
        <span>{isEn ? 'Confirm Direct Deposit' : 'تأكيد الإيداع في خزينة الإدارة'}</span>
      </button>
    </div>
  );
}

function ReverseMovementForm({
  movementRef,
  mgmtTreasury,
  mgmtAcct,
  sites,
  lang,
  isEn,
  onSubmit,
}) {
  const [reason, setReason] = useState('');

  const mgmtMatch = mgmtTreasury.movements.find((m) => m.ref === movementRef);
  let siteMatch = null;
  for (const s of sites) {
    const mv = (s.adminMovements || []).find((m) => m.ref === movementRef);
    if (mv) {
      siteMatch = { site: s, movement: mv };
      break;
    }
  }

  const primary = mgmtMatch || siteMatch?.movement;
  if (!primary) return null;

  const meta = ADMIN_MOVEMENT_META[primary.type] || { ar: primary.type, en: primary.type, tone: 'neutral' };
  const mgmtDelta = mgmtMatch ? -mgmtMatch.signedAmount : 0;
  const siteDelta = siteMatch ? -siteMatch.movement.signedAmount : 0;

  const mgmtInsufficient = Boolean(mgmtMatch) && mgmtAcct.balance + mgmtDelta < 0;
  const siteInsufficient = Boolean(siteMatch) && calcTreasury(siteMatch.site) + siteDelta < 0;
  const blocked = mgmtInsufficient || siteInsufficient;
  const canSubmit = !blocked && reason.trim().length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className={styles.warnNotice}>
        {isEn
          ? 'The original movement stays in history and a new reversal entry offsets the balance.'
          : 'تبقى الحركة الأصلية محفوظة في السجل وتُضاف حركة عكسية جديدة تعدّل الرصيد.'}
      </div>

      <div className={styles.kvList}>
        <div className={styles.kvRow}>
          <span>{isEn ? 'Original Reference' : 'المرجع الأصلي'}</span>
          <strong>{primary.ref} · {primary.time}</strong>
        </div>
        <div className={styles.kvRow}>
          <span>{isEn ? 'Movement Type' : 'نوع الحركة'}</span>
          <span className={`${styles.pill} ${pillClass(meta.tone)}`}>{isEn ? meta.en : meta.ar}</span>
        </div>
        {siteMatch ? (
          <div className={styles.kvRow}>
            <span>{isEn ? 'Affected Store' : 'المتجر المرتبط'}</span>
            <strong>{isEn ? siteMatch.site.enName : siteMatch.site.arName}</strong>
          </div>
        ) : null}
        <div className={styles.kvRow}>
          <span>{isEn ? 'Original Note' : 'الملاحظة الأصلية'}</span>
          <span>{isEn ? primary.noteEn : primary.noteAr}</span>
        </div>
        {mgmtMatch ? (
          <div className={styles.kvRow}>
            <span>{isEn ? 'Management Treasury Effect' : 'الأثر على خزينة الإدارة'}</span>
            <strong className={mgmtDelta >= 0 ? styles.amountIn : styles.amountOut}>
              {fmtSignedMoney(mgmtDelta, lang)} ({fmtMoney(mgmtAcct.balance, lang)} → {fmtMoney(mgmtAcct.balance + mgmtDelta, lang)})
            </strong>
          </div>
        ) : null}
        {siteMatch ? (
          <div className={styles.kvRow}>
            <span>{isEn ? `${siteMatch.site.enName} Effect` : `الأثر على ${siteMatch.site.arName}`}</span>
            <strong className={siteDelta >= 0 ? styles.amountIn : styles.amountOut}>
              {fmtSignedMoney(siteDelta, lang)} ({fmtMoney(calcTreasury(siteMatch.site), lang)} → {fmtMoney(calcTreasury(siteMatch.site) + siteDelta, lang)})
            </strong>
          </div>
        ) : null}
      </div>

      {blocked ? (
        <div className={`${styles.varianceNotice} ${styles.varianceDiff}`} role="alert">
          {mgmtInsufficient
            ? (isEn
                ? `Cannot reverse: Management Treasury balance (${fmtMoney(mgmtAcct.balance, lang)}) is insufficient to deduct ${fmtMoney(Math.abs(mgmtDelta), lang)}.`
                : `تعذّر العكس: رصيد خزينة الإدارة (${fmtMoney(mgmtAcct.balance, lang)}) غير كافٍ لخصم ${fmtMoney(Math.abs(mgmtDelta), lang)} دون دفعها للسالب.`)
            : (isEn
                ? `Cannot reverse: ${siteMatch.site.enName} balance (${fmtMoney(calcTreasury(siteMatch.site), lang)}) is insufficient to deduct ${fmtMoney(Math.abs(siteDelta), lang)}.`
                : `تعذّر العكس: رصيد ${siteMatch.site.arName} (${fmtMoney(calcTreasury(siteMatch.site), lang)}) غير كافٍ لخصم ${fmtMoney(Math.abs(siteDelta), lang)} دون دفعه للسالب.`)}
        </div>
      ) : null}

      <div className={styles.field}>
        <label htmlFor="reverse-reason-input">{isEn ? 'Reversal Reason (Required)' : 'سبب القيد العكسي (إلزامي)'}</label>
        <textarea
          id="reverse-reason-input"
          className={styles.textareaInput}
          placeholder={isEn ? 'Explain why this movement is being reversed...' : 'اكتب سبب عكس الحركة لتوثيقه في السجل...'}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      <button
        type="button"
        className={styles.primaryBtn}
        data-testid="confirm-reverse-btn"
        disabled={!canSubmit}
        onClick={() => onSubmit({ movementRef, reason })}
      >
        <Undo2 size={15} aria-hidden="true" />
        <span>{isEn ? `Post Reversal for ${movementRef}` : `تثبيت القيد العكسي لـ ${movementRef}`}</span>
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * CENTERED POPUP WINDOW (Focus-trapped Modal)
 * ═══════════════════════════════════════════════════════════════════════════ */
function CenteredPopupModal({
  modal,
  onClose,
  role,
  lang,
  isEn,
  tasks,
  sites,
  siteMap,
  physicalBranches,
  onlineAcct,
  mgmtTreasury,
  mgmtAcct,
  onSwitchSite,
  onOpenWithdraw,
  onOpenReverse,
  onCompleteSimpleTask,
  onBranchConfirmSettlement,
  onOnlineSendSettlement,
  onAdminResolveShortfall,
  onSaveCashCount,
  onWithdrawSite,
  onMgmtDisburse,
  onMgmtFundSite,
  onMgmtDirectDeposit,
  onReverseMovement,
}) {
  const dialogRef = useRef(null);
  const [settleSiteId, setSettleSiteId] = useState(modal.focusSiteId || 'babtouma');
  const [settleAmount, setSettleAmount] = useState(() => String(siteMap[modal.focusSiteId || 'babtouma']?.receivableAvailable || 0));

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const dialogEl = dialogRef.current;
    if (dialogEl) {
      const focusables = dialogEl.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (focusables.length > 0) focusables[0].focus();
    }
    function onKeyDown(e) {
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [modal.type, modal.siteId, modal.taskId, modal.movementRef]);

  let title = '';
  let subtitle = '';
  let compact = false;
  let body = null;

  if (modal.type === 'task') {
    const task = tasks.find((t) => t.id === modal.taskId);
    if (!task) return null;
    const tCopy = task[lang];
    title = `${task.ref} · ${tCopy.typeLabel}`;
    subtitle = tCopy.destination;
    compact = true;
    body = (
      <>
        <div className={styles.kvList}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Task' : 'المهمة'}</span>
            <strong>{tCopy.title}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Counterparty / Store' : 'الطرف / المتجر'}</span>
            <strong>{tCopy.counterparty}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Recorded Time' : 'وقت التسجيل'}</span>
            <strong>{BUSINESS_DATE_DISPLAY} · {task.time}</strong>
          </div>
        </div>
        <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--home-ink-body)' }}>{tCopy.subtitle}</p>
        <TaskExecutionControls
          task={task}
          lang={lang}
          isEn={isEn}
          onCompleteSimpleTask={onCompleteSimpleTask}
          onBranchConfirmSettlement={onBranchConfirmSettlement}
          onOnlineSendSettlement={onOnlineSendSettlement}
          onAdminResolveShortfall={onAdminResolveShortfall}
          onAuditSite={(siteId, focus) => onSwitchSite(siteId, focus)}
        />
      </>
    );
  } else if (modal.type === 'cashCount') {
    const site = siteMap[modal.siteId || 'midan'];
    if (!site) return null;
    const acct = calcBranchAccounting(site);
    const cashStatus = getCashCountStatus(site, lang);
    title = isEn ? 'Record Physical Cash Count' : 'تسجيل العدّ الفعلي للخزينة';
    subtitle = `${isEn ? site.enName : site.arName} · ${BUSINESS_DATE_DISPLAY}`;
    compact = true;
    body = (
      <>
        <div className={styles.kvList}>
          <div className={styles.kvRow}><span>{isEn ? 'Sec 1: Branch Before Online' : 'القسم 1: خزينة الفرع قبل الأونلاين'}</span><strong>{fmtMoney(acct.branchSubtotalBeforeOnline, lang)}</strong></div>
          <div className={styles.kvRow}><span>{isEn ? 'Sec 2: Net Online Movements' : 'القسم 2: صافي حركات الأونلاين اليوم'}</span><strong className={acct.netOnlineImpact < 0 ? styles.amountOut : styles.amountIn}>{fmtSignedMoney(acct.netOnlineImpact, lang)}</strong></div>
          {acct.hasAdminMovements ? (
            <div className={styles.kvRow}><span>{isEn ? 'Management Movements Today' : 'صافي حركات الإدارة اليوم'}</span><strong className={acct.netAdminImpact < 0 ? styles.amountOut : styles.amountIn}>{fmtSignedMoney(acct.netAdminImpact, lang)}</strong></div>
          ) : null}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}><span>{isEn ? 'Calculated Balance Now' : 'الرصيد المحسوب حتى اللحظة'}</span><strong>{fmtMoney(acct.calculatedTreasury, lang)}</strong></div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Latest Count Status' : 'حالة آخر عدّ فعلي'}</span>
            <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{cashStatus.pill}</span>
          </div>
        </div>
        <CashCountForm site={site} lang={lang} isEn={isEn} onSave={(val) => onSaveCashCount(site.id, val)} />
      </>
    );
  } else if (modal.type === 'receivables') {
    const selectedBranch = siteMap[settleSiteId] || physicalBranches[0];
    title = isEn ? 'Branch Receivables & Settlements' : 'مستحقات الفروع ودفعات التسديد';
    subtitle = isEn
      ? 'Payments deduct from Online treasury only when actually dispatched to the branch.'
      : 'دفعات التسديد تُخصم من خزينة الأونلاين عند الدفع الفعلي للفرع فقط وتظهر ضمن حركات الدفع اليوم.';
    compact = true;
    body = (
      <>
        <div className={styles.kvList}>
          {(role === 'branch' ? [siteMap.midan] : physicalBranches).map((b) => (
            <div key={b.id} className={styles.kvRow}>
              <div>
                <strong style={{ display: 'block', direction: isEn ? 'ltr' : 'rtl' }}>{isEn ? b.enName : b.arName}</strong>
                <span style={{ fontSize: 11 }}>
                  {isEn
                    ? `Available ${fmtMoney(b.receivableAvailable, lang)} · Transit ${fmtMoney(b.receivableInTransit, lang)} · Verify ${fmtMoney(b.receivableVerifying, lang)}`
                    : `متاح ${fmtMoney(b.receivableAvailable, lang)} · بالطريق ${fmtMoney(b.receivableInTransit, lang)} · تحقق ${fmtMoney(b.receivableVerifying, lang)}`}
                </span>
              </div>
              <strong>{fmtMoney(calcReceivableTotal(b), lang)}</strong>
            </div>
          ))}
        </div>

        {role === 'online' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBlockStart: 8, borderBlockStart: '1px solid var(--home-border)' }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, color: 'var(--home-ink)' }}>
              {isEn ? 'Pay & Dispatch New Settlement' : 'دفع وإرسال دفعة تسديد جديدة'}
            </h3>
            <div className={styles.field}>
              <label htmlFor="settle-branch-select">{isEn ? 'Target Branch' : 'الفرع المستلم'}</label>
              <div className={styles.selectWrap}>
                <select
                  id="settle-branch-select"
                  className={styles.selectInput}
                  value={settleSiteId}
                  onChange={(e) => {
                    setSettleSiteId(e.target.value);
                    setSettleAmount(String(siteMap[e.target.value]?.receivableAvailable || 0));
                  }}
                >
                  {physicalBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {isEn ? b.enName : b.arName} ({isEn ? 'Available' : 'متاح'}: {fmtMoney(b.receivableAvailable, lang)})
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="settle-amount-input">{isEn ? 'Amount to Pay' : 'قيمة الدفعة المدفوعة'}</label>
                <input
                  id="settle-amount-input"
                  type="number"
                  min="1"
                  max={selectedBranch.receivableAvailable}
                  className={styles.input}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                />
              </div>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={selectedBranch.receivableAvailable <= 0}
                onClick={() => onOnlineSendSettlement(selectedBranch.id, settleAmount)}
              >
                <Send size={15} aria-hidden="true" />
                <span>{isEn ? 'Confirm Payment' : 'تأكيد الدفع والإرسال'}</span>
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  } else if (modal.type === 'withdrawSite') {
    if (role !== 'admin') return null;
    title = isEn ? 'Withdraw Cash from Store' : 'سحب نقد من متجر';
    subtitle = isEn
      ? 'Instant transfer to Management Treasury.'
      : 'تحويل فوري إلى خزينة الإدارة.';
    compact = true;
    body = (
      <WithdrawSiteForm
        initialSiteId={modal.siteId || 'midan'}
        sites={sites}
        siteMap={siteMap}
        mgmtAcct={mgmtAcct}
        lang={lang}
        isEn={isEn}
        onSubmit={onWithdrawSite}
      />
    );
  } else if (modal.type === 'mgmtDisburse') {
    if (role !== 'admin') return null;
    title = isEn ? 'Management Treasury Disbursement' : 'صرف من خزينة الإدارة';
    subtitle = isEn
      ? '4 approved categories; note optional on standard categories and mandatory for Other.'
      : 'اختر فئة الصرف. حقل الملاحظة متاح لجميع الفئات وإلزامي عند اختيار «أخرى».';
    compact = true;
    body = <MgmtDisburseForm mgmtAcct={mgmtAcct} lang={lang} isEn={isEn} onSubmit={onMgmtDisburse} />;
  } else if (modal.type === 'mgmtFundSite') {
    if (role !== 'admin') return null;
    title = isEn ? 'Transfer Float to Store (Change / Cash)' : 'تحويل عهدة لمتجر (فكة / صندوق)';
    subtitle = isEn
      ? 'Atomic cash transfer from Management Treasury to a store or branch with instant manager notification.'
      : 'تحويل نقدي ذري من خزينة الإدارة إلى خزينة أحد المتاجر أو الأفرع مع إشعار فوري لمدير المتجر.';
    compact = true;
    body = <MgmtFundSiteForm sites={sites} siteMap={siteMap} mgmtAcct={mgmtAcct} lang={lang} isEn={isEn} onSubmit={onMgmtFundSite} />;
  } else if (modal.type === 'mgmtDeposit') {
    if (role !== 'admin') return null;
    title = isEn ? 'Direct Cash Deposit to Management Treasury' : 'إيداع نقدي مباشر في خزينة الإدارة';
    subtitle = isEn
      ? 'Opening balance injection or cash return with mandatory note.'
      : 'تسجيل إيداع مباشر في خزينة الإدارة مع ملاحظة إلزامية للتوثيق.';
    compact = true;
    body = <MgmtDepositForm mgmtAcct={mgmtAcct} lang={lang} isEn={isEn} onSubmit={onMgmtDirectDeposit} />;
  } else if (modal.type === 'reverseMovement') {
    if (role !== 'admin') return null;
    title = isEn ? `Reverse Movement (${modal.movementRef})` : `عكس حركة (${modal.movementRef})`;
    subtitle = isEn
      ? 'Posts an append-only reversal entry with mandatory reason.'
      : 'إنشاء قيد عكسي مرتبط بالحركة الأصلية بسبب إلزامي دون حذف الحركة المثبتة.';
    compact = true;
    body = (
      <ReverseMovementForm
        movementRef={modal.movementRef}
        mgmtTreasury={mgmtTreasury}
        mgmtAcct={mgmtAcct}
        sites={sites}
        lang={lang}
        isEn={isEn}
        onSubmit={onReverseMovement}
      />
    );
  } else {
    // Site Audit & Daily Treasury Popup (strictly the 4 sales locations!)
    const site = siteMap[modal.siteId || 'midan'] || sites[0];
    if (!site) return null;
    const siteBalance = calcTreasury(site);
    title = isEn ? `Treasury & Audit: ${site.enName}` : `تدقيق وكشف خزينة: ${site.arName}`;
    subtitle = isEn ? `Business day ${BUSINESS_DATE_DISPLAY}` : `الحسابات اليومية ليوم ${BUSINESS_DATE_DISPLAY}`;
    body = (
      <>
        {role === 'admin' ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className={styles.filterChips}>
              {sites.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`${styles.chip} ${s.id === site.id ? styles.chipActive : ''}`}
                  onClick={() => onSwitchSite(s.id)}
                >
                  {isEn ? s.enName : s.arName}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`${styles.primaryBtn} ${styles.smallBtn}`}
              disabled={siteBalance <= 0}
              data-testid="audit-modal-withdraw-btn"
              onClick={() => onOpenWithdraw(site.id)}
            >
              <ArrowDownToLine size={14} aria-hidden="true" />
              <span>{isEn ? 'Withdraw Cash from Store' : 'سحب نقد من متجر'}</span>
            </button>
          </div>
        ) : null}

        {site.kind === 'online' ? (
          <OnlineAccountingBreakdown onlineSite={site} onlineAcct={onlineAcct} lang={lang} isEn={isEn} />
        ) : (
          <BranchAccountingBreakdown site={site} lang={lang} isEn={isEn} />
        )}

        {role !== 'admin' ? (
          <CashCountForm site={site} lang={lang} isEn={isEn} onSave={(val) => onSaveCashCount(site.id, val)} />
        ) : null}

        <CashMovementsAccordion
          key={site.id}
          site={site}
          role={role}
          lang={lang}
          isEn={isEn}
          onOpenReverse={onOpenReverse}
        />
      </>
    );
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div
        ref={dialogRef}
        className={`${styles.modal} ${compact ? styles.modalCompact : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="popup-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <div>
            <h2 id="popup-modal-title" className={styles.modalTitle}>{title}</h2>
            {subtitle ? <p className={styles.modalSub}>{subtitle}</p> : null}
          </div>
          <button
            type="button"
            className={styles.modalClose}
            onClick={onClose}
            aria-label={isEn ? 'Close popup window' : 'إغلاق النافذة المنبثقة'}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.modalBody} data-testid="popup-modal-body">
          {body}
        </div>
      </div>
    </div>
  );
}
