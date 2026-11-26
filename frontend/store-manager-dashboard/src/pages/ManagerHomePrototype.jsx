/**
 * Throwaway UI Prototype for Issue #87 (Wayfinder Map #57):
 * Three structurally different variants (A, B, C) of the Manager Home Page,
 * switchable via `?variant=A|B|C` and the floating bottom switcher bar.
 *
 * Revisions applied per Owner Reviews #11 & #17:
 * 1. Centered Popup Windows (focus-trapped Modal) replacing all Side Drawers.
 * 2. Branch accounting splits returns into 2 lines (in-store branch returns vs online returns paid by branch)
 *    AND adds explicit "Online settlements received today" inside Branch Cash Inflows.
 * 3. Online Treasury Section 2 shows clean line-by-line actual settlement payments dispatched today
 *    to each branch (subtracted from Section 1 subtotal) without mixing unpaid receivables.
 * 4. Removed duplicated full treasury cards from Online & Branch Variant A Home pages (full breakdown lives in Popup).
 * 5. Renamed cash movements to "حركات الخزينة النقدية اليوم" in a clean collapsible accordion, clearly distinguished from inventory Daily Log.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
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
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  Send,
  Store,
  Sun,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { Icon } from '../components/SvgIcons.jsx';
import {
  BUSINESS_DATE_DISPLAY,
  ROLE_META,
  ROLE_NOTIFICATIONS,
  ROLES,
  SIDEBAR_MENUS,
  VARIANT_META,
  VARIANTS,
  calcBranchAccounting,
  calcOnlineAccounting,
  calcReceivableTotal,
  calcTreasury,
  createInitialSites,
  createInitialTasks,
  fmtMoney,
  fmtNum,
  getCashCountStatus,
} from './ManagerHomePrototypeData.js';
import styles from './ManagerHomePrototype.module.css';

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
  const [role, setRole] = useState(() => readParam('role', ROLES, 'branch'));
  const [variant, setVariant] = useState(() => readParam('variant', VARIANTS, 'A'));
  const [lang, setLang] = useState(() => readParam('lang', ['ar', 'en'], 'ar'));
  const [theme, setTheme] = useState(readInitialTheme);
  const [simulateEmpty, setSimulateEmpty] = useState(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('empty') === '1'
  ));

  const [sites, setSites] = useState(createInitialSites);
  const [tasks, setTasks] = useState(createInitialTasks);
  const [taskFilter, setTaskFilter] = useState('all');
  const [adminSiteScope, setAdminSiteScope] = useState('all'); // Used in Variant C
  const [cLedgerTab, setCLedgerTab] = useState('sales'); // 'sales' | 'treasury' | 'receivables'
  const [expandedTaskId, setExpandedTaskId] = useState(null); // Used in Variant B inline expansion
  const [modal, setModal] = useState(null); // Centered Popup Window: { type: 'task' | 'site' | 'cashCount' | 'receivables', ... }
  const [toast, setToast] = useState('');
  const [mutated, setMutated] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [readNotifs, setReadNotifs] = useState({});

  const settlementSeqRef = useRef(41);
  const popoverRef = useRef(null);
  const isEn = lang === 'en';

  // Sync document dir, lang, title, theme, and URL search params
  useEffect(() => {
    document.documentElement.dir = isEn ? 'ltr' : 'rtl';
    document.documentElement.lang = lang;
    document.title = isEn
      ? `Damascene Art: Home (${ROLE_META[role].en.label}) · Variant ${variant}`
      : `الفن الدمشقي: الرئيسية (${ROLE_META[role].ar.label}) · البديل ${variant}`;
  }, [isEn, lang, role, variant]);

  useEffect(() => {
    document.body.dataset.theme = theme;
    return () => { delete document.body.dataset.theme; };
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('prototype', 'manager-home');
    params.set('variant', variant);
    params.set('role', role);
    params.set('lang', lang);
    params.set('theme', theme);
    if (simulateEmpty) params.set('empty', '1');
    else params.delete('empty');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [variant, role, lang, theme, simulateEmpty]);

  // Keyboard shortcuts: Left/Right arrows cycle variants (disabled while popup modal is open)
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setModal(null);
        setNotifOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
        return;
      }
      if (modal) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
        return;
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const delta = event.key === 'ArrowRight' ? (isEn ? 1 : -1) : (isEn ? -1 : 1);
        setVariant((cur) => {
          const idx = VARIANTS.indexOf(cur);
          return VARIANTS[(idx + delta + VARIANTS.length) % VARIANTS.length];
        });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEn, modal]);

  // Close popovers on outside click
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

  // Derived operational state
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
      totalDirectAndBranchRefunds: onlineAcct.directShippingRefunds + onlineAcct.branchRefundsToday + branchPosRefunds,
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
    let list = roleTasks;
    if (role === 'admin' && variant === 'C' && adminSiteScope !== 'all') {
      list = list.filter((t) => t.siteId === adminSiteScope);
    }
    if (taskFilter !== 'all') {
      list = list.filter((t) => t.category === taskFilter);
    }
    return list;
  }, [roleTasks, role, variant, adminSiteScope, taskFilter]);

  const roleNotifications = ROLE_NOTIFICATIONS[role];
  const unreadNotifCount = roleNotifications.filter((n) => n.unread && !readNotifs[n.id]).length;

  function switchRole(nextRole) {
    setRole(nextRole);
    setTaskFilter('all');
    setAdminSiteScope('all');
    setExpandedTaskId(null);
    setModal(null);
    setNotifOpen(false);
    setAccountOpen(false);
  }

  function cycleVariant(step) {
    setVariant((cur) => {
      const idx = VARIANTS.indexOf(cur);
      return VARIANTS[(idx + step + VARIANTS.length) % VARIANTS.length];
    });
  }

  function resetDemo() {
    setSites(createInitialSites());
    setTasks(createInitialTasks());
    settlementSeqRef.current = 41;
    setSimulateEmpty(false);
    setTaskFilter('all');
    setAdminSiteScope('all');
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

  // Interactive Action: Branch counts and confirms settlement receipt (adds to settlementsReceivedToday -> Branch Inflows!)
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
          {
            id: `MV-LIVE-${Date.now()}`,
            time: '14:35',
            kind: 'in',
            category: 'settlement',
            amount: received,
            ref: task.ref,
            ar: shortfall > 0
              ? `استلام جزئي للدفعة ${task.ref} من المتجر الإلكتروني (${fmtMoney(received, 'ar')} من ${fmtMoney(sent, 'ar')}، فرق ${fmtMoney(shortfall, 'ar')} قيد التحقق)`
              : `استلام كامل للدفعة ${task.ref} من المتجر الإلكتروني وإضافتها لداخل الخزينة`,
            en: shortfall > 0
              ? `Partial receipt on ${task.ref} from Online Store (${fmtMoney(received, 'en')} of ${fmtMoney(sent, 'en')}, ${fmtMoney(shortfall, 'en')} verifying)`
              : `Full settlement receipt ${task.ref} from Online Store added to inflows`,
          },
          ...site.movements,
        ],
      };
    }));
    completeTask(
      task.id,
      shortfall > 0
        ? `تم تسجيل استلام ${fmtMoney(received, 'ar')} ضمن داخل خزينة فرع الميدان وبقي ${fmtMoney(shortfall, 'ar')} قيد التحقق مع إشعار مدير المتاجر.`
        : `تم تأكيد استلام ${fmtMoney(received, 'ar')} من الأونلاين وإضافتها لداخل خزينة فرع الميدان وتخفيض المستحق.`,
      shortfall > 0
        ? `Recorded ${fmtMoney(received, 'en')} into Al-Midan inflows; ${fmtMoney(shortfall, 'en')} moved to verification and Admin notified.`
        : `Confirmed ${fmtMoney(received, 'en')} received from Online into Al-Midan inflows and reduced receivable.`,
    );
  }

  // Interactive Action: Online pays & dispatches settlement to a branch (adds line item directly to Section 2!)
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
            ...site.movements,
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

  // Interactive Action: Admin resolves ST-0039 shortfall per #50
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
            ...site.movements,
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

  // Interactive Action: Optional Physical Cash Count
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

  // Category filter definitions per role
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

  // Role-specific KPI descriptors
  const kpiCards = useMemo(() => {
    if (role === 'branch') {
      const recTotal = calcReceivableTotal(branchSite);
      const cashStatus = getCashCountStatus(branchSite, lang);
      return [
        {
          id: 'sales',
          title: isEn ? "Today's In-Store Sales" : 'مبيعات اليوم الحضورية',
          value: fmtMoney(branchAcct.posSales, lang),
          formula: isEn
            ? `${fmtNum(branchSite.ordersCount)} POS invoices · Branch returns -${fmtMoney(branchAcct.posReturns, lang)} · Net ${fmtMoney(branchAcct.netPosSales, lang)}`
            : `${fmtNum(branchSite.ordersCount)} فواتير · مرتجعات الفرع -${fmtMoney(branchAcct.posReturns, lang)} · الصافي ${fmtMoney(branchAcct.netPosSales, lang)}`,
          cta: isEn ? 'Open branch statement' : 'فتح كشف وحسابات الفرع',
          onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'sales' }),
        },
        {
          id: 'refunds',
          title: isEn ? 'Refunds Paid Today (Split)' : 'المرتجعات المدفوعة اليوم',
          value: fmtMoney(branchAcct.posReturns + branchAcct.onlineReturnsPaid, lang),
          formula: isEn
            ? `Branch returns ${fmtMoney(branchAcct.posReturns, lang)} · Online returns ${fmtMoney(branchAcct.onlineReturnsPaid, lang)} (receivable)`
            : `مرتجعات الفرع ${fmtMoney(branchAcct.posReturns, lang)} · مرتجعات الأونلاين ${fmtMoney(branchAcct.onlineReturnsPaid, lang)} (مستحق)`,
          cta: isEn ? 'View split returns' : 'عرض تفصيل المرتجعات',
          onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'refunds' }),
        },
        {
          id: 'treasury',
          title: isEn ? 'Calculated Treasury' : 'رصيد الخزينة المحسوب',
          value: fmtMoney(branchAcct.calculatedTreasury, lang),
          formula: isEn
            ? `Open ${fmtMoney(branchAcct.opening, lang)} + In ${fmtMoney(branchAcct.totalInflows, lang)} (incl. ${fmtMoney(branchAcct.onlineSettlementsReceived, lang)} from Online) - Out ${fmtMoney(branchAcct.totalOutflows, lang)}`
            : `افتتاحي ${fmtMoney(branchAcct.opening, lang)} + داخل ${fmtMoney(branchAcct.totalInflows, lang)} (منها ${fmtMoney(branchAcct.onlineSettlementsReceived, lang)} من الأونلاين) - خارج ${fmtMoney(branchAcct.totalOutflows, lang)}`,
          cta: isEn ? 'Open treasury & cash count' : 'فتح كشف الخزينة والعدّ الفعلي',
          badge: { tone: cashStatus.tone, text: cashStatus.pill },
          onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'treasury' }),
        },
        {
          id: 'receivable',
          title: isEn ? 'Receivable on Online' : 'مستحق الفرع على الأونلاين',
          value: fmtMoney(recTotal, lang),
          formula: isEn
            ? `${fmtMoney(branchSite.receivableInTransit, lang)} in transit · ${fmtMoney(branchSite.receivableAvailable, lang)} available${branchSite.receivableVerifying > 0 ? ` · ${fmtMoney(branchSite.receivableVerifying, lang)} verifying` : ''}`
            : `${fmtMoney(branchSite.receivableInTransit, lang)} بالطريق · ${fmtMoney(branchSite.receivableAvailable, lang)} متاح${branchSite.receivableVerifying > 0 ? ` · ${fmtMoney(branchSite.receivableVerifying, lang)} قيد التحقق` : ''}`,
          cta: isEn ? 'Inspect settlement status' : 'تفاصيل المستحق والدفعات',
          onClick: () => setModal({ type: 'receivables', focusSiteId: 'midan' }),
        },
      ];
    }

    if (role === 'online') {
      const onlineCashStatus = getCashCountStatus(onlineSite, lang);
      return [
        {
          id: 'online-daily',
          title: isEn ? 'Online Direct Daily Sales' : 'صافي يوم الأونلاين المباشر',
          value: fmtMoney(onlineAcct.directDailyNetSales, lang),
          formula: isEn
            ? `Sales ${fmtMoney(onlineAcct.grossSales, lang)} - direct shipping refunds ${fmtMoney(onlineAcct.directShippingRefunds, lang)}`
            : `مبيعات ${fmtMoney(onlineAcct.grossSales, lang)} - مرتجعات شحن مباشرة ${fmtMoney(onlineAcct.directShippingRefunds, lang)}`,
          cta: isEn ? 'Open treasury statement' : 'فتح كشف خزينة الأونلاين',
          onClick: () => setModal({ type: 'site', siteId: 'online', focus: 'treasury' }),
        },
        {
          id: 'paid-to-branches',
          title: isEn ? 'Paid to Branches Today' : 'المدفوع للفروع اليوم',
          value: fmtMoney(onlineAcct.paidToBranchesToday, lang),
          formula: isEn
            ? `${fmtNum(onlineAcct.settlementPaymentsToday.length)} payment(s) deducted from Online treasury today`
            : `${fmtNum(onlineAcct.settlementPaymentsToday.length)} حركة دفع فعلية مخصومة من خزينة الأونلاين اليوم`,
          cta: isEn ? 'View payment lines' : 'عرض حركات الدفع للفروع',
          onClick: () => setModal({ type: 'site', siteId: 'online', focus: 'treasury' }),
        },
        {
          id: 'branch-receivables',
          title: isEn ? 'Remaining Owed to Branches' : 'المتبقي المستحق للفروع',
          value: fmtMoney(onlineAcct.recTotal, lang),
          formula: isEn
            ? `${fmtMoney(onlineAcct.recAvailable, lang)} payable · ${fmtMoney(onlineAcct.recInTransit, lang)} transit · ${fmtMoney(onlineAcct.recVerifying, lang)} verifying`
            : `${fmtMoney(onlineAcct.recAvailable, lang)} متاح للدفع · ${fmtMoney(onlineAcct.recInTransit, lang)} بالطريق · ${fmtMoney(onlineAcct.recVerifying, lang)} تحقق`,
          cta: isEn ? 'Send branch settlement' : 'إرسال دفعة تسديد لفرع',
          onClick: () => setModal({ type: 'receivables' }),
        },
        {
          id: 'online-treasury',
          title: isEn ? 'Final Online Treasury' : 'الناتج النهائي لخزينة الأونلاين',
          value: fmtMoney(onlineAcct.finalCalculatedTreasury, lang),
          formula: isEn
            ? `Sec 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - Paid to branches (${fmtMoney(onlineAcct.paidToBranchesToday, lang)})`
            : `مجموع القسم 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - المدفوع للفروع (${fmtMoney(onlineAcct.paidToBranchesToday, lang)})`,
          badge: { tone: onlineCashStatus.tone, text: onlineCashStatus.pill },
          cta: isEn ? 'Open full treasury & cash count' : 'فتح كشف الخزينة والعدّ الفعلي',
          onClick: () => setModal({ type: 'site', siteId: 'online', focus: 'treasury' }),
        },
      ];
    }

    // Admin (Stores Manager)
    return [
      {
        id: 'online-channel',
        title: isEn ? 'Online Direct Net Sales' : 'صافي الأونلاين المباشر',
        value: fmtMoney(adminTotals.onlineDirectNet, lang),
        formula: isEn
          ? `Sales ${fmtMoney(adminTotals.onlineGross, lang)} - shipping refunds ${fmtMoney(adminTotals.onlineDirectRefunds, lang)}`
          : `مبيعات ${fmtMoney(adminTotals.onlineGross, lang)} - مرتجعات شحن ${fmtMoney(adminTotals.onlineDirectRefunds, lang)}`,
        cta: isEn ? 'Audit Online Store' : 'تدقيق المتجر الإلكتروني',
        onClick: () => setModal({ type: 'site', siteId: 'online', focus: 'treasury' }),
      },
      {
        id: 'branches-channel',
        title: isEn ? 'Branches POS Sales' : 'مبيعات الفروع الحضورية',
        value: fmtMoney(adminTotals.branchPosSales, lang),
        formula: isEn
          ? '3 physical branches · separate from online handoffs'
          : '3 فروع حضورية · مستقلة عن تجهيز طلبات الأونلاين',
        cta: isEn ? 'Audit Al-Midan Branch' : 'تدقيق الفروع',
        onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'treasury' }),
      },
      {
        id: 'all-refunds',
        title: isEn ? 'Refunds Today (All Channels)' : 'إجمالي الإرجاعات اليوم',
        value: fmtMoney(adminTotals.totalDirectAndBranchRefunds, lang),
        formula: isEn
          ? `Shipping ${fmtMoney(adminTotals.onlineDirectRefunds, lang)} · Via branches ${fmtMoney(adminTotals.onlineBranchRefundsToday, lang)} · POS ${fmtMoney(adminTotals.branchPosRefunds, lang)}`
          : `شحن ${fmtMoney(adminTotals.onlineDirectRefunds, lang)} · عبر الفروع ${fmtMoney(adminTotals.onlineBranchRefundsToday, lang)} · حضوري ${fmtMoney(adminTotals.branchPosRefunds, lang)}`,
        cta: isEn ? 'Inspect refunds' : 'تفاصيل الإرجاعات',
        onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'treasury' }),
      },
      {
        id: 'all-treasuries',
        title: isEn ? 'All Treasuries Total' : 'مجموع أرصدة الخزائن',
        value: fmtMoney(adminTotals.totalTreasury, lang),
        formula: isEn
          ? `Online + 3 branches · ${fmtNum(adminTotals.cashAlertCount)} cash count alert(s)`
          : `الأونلاين + 3 فروع · ${fmtNum(adminTotals.cashAlertCount)} تنبيه عدّ فعلي`,
        badge: adminTotals.cashAlertCount > 0
          ? { tone: 'danger', text: isEn ? `${fmtNum(adminTotals.cashAlertCount)} alert(s)` : `${fmtNum(adminTotals.cashAlertCount)} تنبيه عدّ` }
          : { tone: 'success', text: isEn ? 'All matched' : 'الكل مطابق' },
        cta: isEn ? 'Audit treasuries' : 'تدقيق الخزائن',
        onClick: () => setModal({ type: 'site', siteId: 'midan', focus: 'treasury' }),
      },
      {
        id: 'all-receivables',
        title: isEn ? 'Branch Receivables' : 'مستحقات الفروع القائمة',
        value: fmtMoney(adminTotals.totalReceivables, lang),
        formula: isEn
          ? `${fmtMoney(adminTotals.totalRecAvail, lang)} payable · ${fmtMoney(adminTotals.totalRecTransit, lang)} transit · ${fmtMoney(adminTotals.totalRecVerify, lang)} verifying`
          : `${fmtMoney(adminTotals.totalRecAvail, lang)} متاح · ${fmtMoney(adminTotals.totalRecTransit, lang)} بالطريق · ${fmtMoney(adminTotals.totalRecVerify, lang)} تحقق`,
        cta: isEn ? 'Inspect receivables' : 'كشف المستحقات',
        onClick: () => setModal({ type: 'receivables' }),
      },
    ];
  }, [role, branchSite, branchAcct, onlineSite, onlineAcct, adminTotals, isEn, lang]);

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
            const label = isEn ? item.en : item.ar;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isHome ? styles.navItemActive : ''}`}
                aria-current={isHome ? 'page' : undefined}
                title={sidebarCollapsed && !mobileMenuOpen ? label : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (!isHome) {
                    setToast(
                      isEn
                        ? `«${label}» is outside this Home prototype. Stay on Home to review layouts A, B, and C.`
                        : `صفحة «${label}» خارج نطاق نموذج الرئيسية الحالي، ويمكن معاينة تدفّقها من الروابط داخل الصفحة.`,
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
              <span className={styles.topbarTitle}>{isEn ? 'Home' : 'الرئيسية'}</span>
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
                              : styles.dotNeutral;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          className={styles.notifItem}
                          onClick={() => {
                            setReadNotifs((prev) => ({ ...prev, [n.id]: true }));
                            setNotifOpen(false);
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

        {/* Active Home Content */}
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
                <LayoutDashboard size={22} />
              </div>
              <div>
                <h1 className={styles.pageTitle}>
                  {isEn ? `${roleCopy.siteName}: Home` : `الرئيسية · ${roleCopy.siteName}`}
                </h1>
                <p className={styles.pageSubtitle}>{roleCopy.scopeNote}</p>
              </div>
            </div>

            <div className={styles.headerActions}>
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
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setModal({ type: 'site', siteId: 'online', focus: 'treasury' })}
                >
                  <Eye size={16} aria-hidden="true" />
                  <span>{isEn ? 'Audit a Location' : 'تدقيق حركة موقع'}</span>
                </button>
              ) : null}
            </div>
          </header>

          {/* ── VARIANT A: Priority Command (Clean, zero duplicated treasury card!) ── */}
          {variant === 'A' ? (
            <VariantA
              role={role}
              roleCopy={roleCopy}
              lang={lang}
              isEn={isEn}
              filterCategories={filterCategories}
              taskFilter={taskFilter}
              setTaskFilter={setTaskFilter}
              scopedTasks={scopedTasks}
              kpiCards={kpiCards}
              sites={sites}
              physicalBranches={physicalBranches}
              onOpenTask={(task) => setModal({ type: 'task', taskId: task.id })}
              onAuditSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
              onOpenReceivables={(focusSiteId) => setModal({ type: 'receivables', focusSiteId })}
            />
          ) : null}

          {/* ── VARIANT B: Split Workbench ── */}
          {variant === 'B' ? (
            <VariantB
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
              onAuditSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
              onCompleteSimpleTask={completeTask}
              onBranchConfirmSettlement={handleBranchConfirmSettlement}
              onOnlineSendSettlement={handleOnlineSendSettlement}
              onAdminResolveShortfall={handleAdminResolveShortfall}
              onSaveCashCount={handleSaveCashCount}
            />
          ) : null}

          {/* ── VARIANT C: Focused Daily Brief ── */}
          {variant === 'C' ? (
            <VariantC
              role={role}
              roleCopy={roleCopy}
              lang={lang}
              isEn={isEn}
              filterCategories={filterCategories}
              taskFilter={taskFilter}
              setTaskFilter={setTaskFilter}
              scopedTasks={scopedTasks}
              sites={sites}
              siteMap={siteMap}
              branchSite={branchSite}
              branchAcct={branchAcct}
              onlineSite={onlineSite}
              onlineAcct={onlineAcct}
              physicalBranches={physicalBranches}
              adminTotals={adminTotals}
              adminSiteScope={adminSiteScope}
              setAdminSiteScope={setAdminSiteScope}
              cLedgerTab={cLedgerTab}
              setCLedgerTab={setCLedgerTab}
              onOpenTask={(task) => setModal({ type: 'task', taskId: task.id })}
              onSaveCashCount={handleSaveCashCount}
              onOnlineSendSettlement={handleOnlineSendSettlement}
            />
          ) : null}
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
          onSwitchSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
          onCompleteSimpleTask={completeTask}
          onBranchConfirmSettlement={handleBranchConfirmSettlement}
          onOnlineSendSettlement={handleOnlineSendSettlement}
          onAdminResolveShortfall={handleAdminResolveShortfall}
          onSaveCashCount={handleSaveCashCount}
        />
      ) : null}

      {/* Floating Prototype Variant Switcher Bar (DEV-only) */}
      {import.meta.env.DEV ? (
        <div className={styles.floatingBar} role="region" aria-label={isEn ? 'Prototype variant switcher' : 'مبدّل بدائل النموذج'}>
          <button
            type="button"
            className={styles.floatArrow}
            onClick={() => cycleVariant(-1)}
            aria-label={isEn ? 'Previous layout variant' : 'البديل السابق'}
          >
            {isEn ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>

          <span className={styles.floatLabel} data-testid="prototype-variant-label">
            {VARIANT_META[variant][lang].short}
          </span>

          <button
            type="button"
            className={styles.floatArrow}
            onClick={() => cycleVariant(1)}
            aria-label={isEn ? 'Next layout variant' : 'البديل التالي'}
          >
            {isEn ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          <span className={styles.floatDivider} aria-hidden="true" />

          <button
            type="button"
            className={`${styles.floatToolBtn} ${simulateEmpty ? styles.floatToolActive : ''}`}
            onClick={() => setSimulateEmpty((e) => !e)}
            title={isEn ? 'Toggle zero-tasks state preview' : 'معاينة حالة عدم وجود مهام مفتوحة'}
          >
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>{isEn ? (simulateEmpty ? 'Empty: On' : 'Empty') : (simulateEmpty ? 'فراغ: مفعّل' : 'حالة فراغ')}</span>
          </button>

          {mutated ? (
            <button
              type="button"
              className={styles.floatToolBtn}
              onClick={resetDemo}
              title={isEn ? 'Reset prototype demo actions' : 'إعادة ضبط بيانات النموذج'}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>{isEn ? 'Reset' : 'إعادة'}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * VARIANT A — Operational Command (Clean: no duplicated treasury card on Home)
 * ═══════════════════════════════════════════════════════════════════════════ */
function VariantA({
  role,
  roleCopy,
  lang,
  isEn,
  filterCategories,
  taskFilter,
  setTaskFilter,
  scopedTasks,
  kpiCards,
  sites,
  physicalBranches,
  onOpenTask,
  onAuditSite,
  onOpenReceivables,
}) {
  const urgentTasks = role === 'admin' ? scopedTasks.filter((t) => t.category === 'intervention') : [];
  const otherTasks = role === 'admin' ? scopedTasks.filter((t) => t.category !== 'intervention') : scopedTasks;

  return (
    <>
      {/* Band 1: Priority Action Queue */}
      <section className={styles.panel} aria-labelledby="va-tasks-heading">
        <div className={styles.panelHead}>
          <div>
            <div className={styles.panelTitleRow}>
              <h2 id="va-tasks-heading" className={styles.panelTitle}>{roleCopy.tasksTitle}</h2>
              <span className={`${styles.pill} ${scopedTasks.length > 0 ? (role === 'admin' && urgentTasks.length > 0 ? styles.pillDanger : styles.pillGold) : styles.pillSuccess} ${styles.num}`}>
                {fmtNum(scopedTasks.length)} {isEn ? 'open' : 'مفتوحة'}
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
          <>
            {urgentTasks.length > 0 ? (
              <>
                <div className={styles.taskSectionLabel}>
                  <span>{isEn ? 'Open Discrepancies & Escalations' : 'فروقات وحالات تدخل مفتوحة'}</span>
                  <span className={`${styles.pill} ${styles.pillDanger} ${styles.num}`}>{fmtNum(urgentTasks.length)}</span>
                </div>
                <div className={styles.taskList}>
                  {urgentTasks.map((task) => (
                    <TaskRow key={task.id} task={task} lang={lang} isEn={isEn} onOpen={() => onOpenTask(task)} />
                  ))}
                </div>
              </>
            ) : null}
            {otherTasks.length > 0 ? (
              <>
                <div className={styles.taskSectionLabel}>
                  <span>{isEn ? 'Active Admin Operations' : 'مهام تشغيلية بانتظار إجراء الإدارة'}</span>
                  <span className={`${styles.pill} ${styles.pillNeutral} ${styles.num}`}>{fmtNum(otherTasks.length)}</span>
                </div>
                <div className={styles.taskList}>
                  {otherTasks.map((task) => (
                    <TaskRow key={task.id} task={task} lang={lang} isEn={isEn} onOpen={() => onOpenTask(task)} />
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : (
          <div className={styles.taskList}>
            {scopedTasks.map((task) => (
              <TaskRow key={task.id} task={task} lang={lang} isEn={isEn} onOpen={() => onOpenTask(task)} />
            ))}
          </div>
        )}
      </section>

      {/* Band 2: Concise Financial & Operations KPI Strip (each opens Centered Popup) */}
      <section aria-labelledby="va-summary-heading">
        <div style={{ marginBlockEnd: 10 }}>
          <h2 id="va-summary-heading" className={styles.panelTitle}>{roleCopy.summaryTitle}</h2>
          <p className={styles.panelHint}>{roleCopy.summaryHint}</p>
        </div>
        <div className={`${styles.ledgerStrip} ${kpiCards.length === 5 ? styles.ledgerStripFive : ''}`}>
          {kpiCards.map((kpi) => (
            <button key={kpi.id} type="button" className={styles.ledgerCell} onClick={kpi.onClick}>
              <div className={styles.ledgerCellHead}>
                <span>{kpi.title}</span>
                {kpi.badge ? <span className={`${styles.pill} ${pillClass(kpi.badge.tone)}`}>{kpi.badge.text}</span> : null}
              </div>
              <div className={styles.ledgerValue}>{kpi.value}</div>
              <div className={styles.ledgerFormula}>{kpi.formula}</div>
              <span className={styles.ledgerActionHint}>
                <span>{kpi.cta}</span>
                <DirectionalArrow isEn={isEn} size={14} />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Band 3: Role-specific Table (Online: Branch Receivables; Admin: Sites Comparison; Branch: none so no duplication!) */}
      {role === 'online' ? (
        <section className={styles.panel} aria-labelledby="va-rec-heading">
          <div className={styles.panelHead}>
            <div>
              <h2 id="va-rec-heading" className={styles.panelTitle}>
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
                    <td className={styles.num}><strong>{fmtMoney(calcReceivableTotal(b), lang)}</strong></td>
                    <td className={styles.num}>{fmtMoney(b.receivableAvailable, lang)}</td>
                    <td className={styles.num}>
                      {b.receivableInTransit > 0
                        ? <span className={`${styles.pill} ${styles.pillInfo}`}>{fmtMoney(b.receivableInTransit, lang)}</span>
                        : fmtMoney(0, lang)}
                    </td>
                    <td className={styles.num}>
                      {b.receivableVerifying > 0
                        ? <span className={`${styles.pill} ${styles.pillWarning}`}>{fmtMoney(b.receivableVerifying, lang)}</span>
                        : fmtMoney(0, lang)}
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
      ) : null}

      {role === 'admin' ? (
        <SitesAuditTable sites={sites} lang={lang} isEn={isEn} onAuditSite={onAuditSite} />
      ) : null}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * VARIANT B — Split Workbench (Inline Expandable Queue + Sticky Pulse Rail)
 * ═══════════════════════════════════════════════════════════════════════════ */
function VariantB({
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
  onAuditSite,
  onCompleteSimpleTask,
  onBranchConfirmSettlement,
  onOnlineSendSettlement,
  onAdminResolveShortfall,
  onSaveCashCount,
}) {
  const [inlineCashOpen, setInlineCashOpen] = useState(false);
  const branchCashStatus = getCashCountStatus(branchSite, lang);
  const onlineCashStatus = getCashCountStatus(onlineSite, lang);

  return (
    <div className={styles.splitGrid}>
      <div className={styles.splitMain}>
        <section className={styles.panel} aria-labelledby="vb-tasks-heading">
          <div className={styles.panelHead}>
            <div>
              <div className={styles.panelTitleRow}>
                <h2 id="vb-tasks-heading" className={styles.panelTitle}>{roleCopy.tasksTitle}</h2>
                <span className={`${styles.pill} ${styles.pillGold} ${styles.num}`}>{fmtNum(scopedTasks.length)}</span>
              </div>
              <p className={styles.panelHint}>
                {isEn
                  ? 'Select any task to expand its action panel inline without leaving the queue.'
                  : 'اضغط على أي مهمة لتوسيع تفاصيلها وتنفيذ الإجراء مباشرة داخل القائمة.'}
              </p>
            </div>
            <div className={styles.filterChips}>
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
          ) : (
            <div>
              {scopedTasks.map((task) => {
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
              })}
            </div>
          )}
        </section>

        {role === 'admin' ? (
          <SitesAuditTable sites={sites} lang={lang} isEn={isEn} onAuditSite={onAuditSite} />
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
                  <span>{isEn ? 'Received from Online today' : 'مستلم من الأونلاين اليوم'}</span>
                  <strong className={styles.amountIn}>+{fmtMoney(branchAcct.onlineSettlementsReceived, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Branch in-store returns' : 'مرتجعات الفرع الحضورية'}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(branchAcct.posReturns, lang)}</strong>
                </div>
                <div className={styles.railRow}>
                  <span>{isEn ? 'Online returns paid by branch' : 'مرتجعات الأونلاين المدفوعة'}</span>
                  <strong className={styles.amountOut}>-{fmtMoney(branchAcct.onlineReturnsPaid, lang)}</strong>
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
                  ? (isEn ? 'Combined Treasuries' : 'مجموع أرصدة الخزائن')
                  : role === 'online'
                    ? (isEn ? '3. Final Online Treasury' : '3. الناتج النهائي للخزينة')
                    : (isEn ? 'Calculated Treasury' : 'رصيد الخزينة المحسوب')}
              </span>
              <strong style={{ fontSize: 18 }}>
                {role === 'branch'
                  ? fmtMoney(branchAcct.calculatedTreasury, lang)
                  : role === 'online'
                    ? fmtMoney(onlineAcct.finalCalculatedTreasury, lang)
                    : fmtMoney(adminTotals.totalTreasury, lang)}
              </strong>
            </div>

            {role === 'branch' ? (
              <>
                <div className={styles.railRow}>
                  <span style={{ color: 'var(--home-ink-muted)' }}>{isEn ? 'Open / In / Out' : 'افتتاحي / داخل / خارج'}</span>
                  <span className={styles.num} style={{ fontSize: 12 }}>
                    {fmtMoney(branchAcct.opening, lang)} · +{fmtMoney(branchAcct.totalInflows, lang)} · -{fmtMoney(branchAcct.totalOutflows, lang)}
                  </span>
                </div>
                <div className={styles.railRow}>
                  <span style={{ color: 'var(--home-ink-muted)' }}>{isEn ? 'Last Cash Count' : 'آخر عدّ فعلي'}</span>
                  <span className={`${styles.pill} ${pillClass(branchCashStatus.tone)} ${styles.num}`}>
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
                    <span className={`${styles.pill} ${pillClass(onlineCashStatus.tone)} ${styles.num}`}>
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
                      <span className={`${styles.pill} ${styles.pillWarning} ${styles.num}`}>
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
      </aside>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * VARIANT C — Focused Daily Brief (Scope Switcher + Action Table + Tabbed Ledger)
 * ═══════════════════════════════════════════════════════════════════════════ */
function VariantC({
  role,
  roleCopy,
  lang,
  isEn,
  filterCategories,
  taskFilter,
  setTaskFilter,
  scopedTasks,
  sites,
  siteMap,
  branchSite,
  branchAcct,
  onlineSite,
  onlineAcct,
  physicalBranches,
  adminTotals,
  adminSiteScope,
  setAdminSiteScope,
  cLedgerTab,
  setCLedgerTab,
  onOpenTask,
  onSaveCashCount,
  onOnlineSendSettlement,
}) {
  const activeAuditSite = role === 'branch'
    ? branchSite
    : role === 'online'
      ? onlineSite
      : (adminSiteScope === 'all' ? siteMap.online : siteMap[adminSiteScope]);

  const activeLedgerTitle = role === 'admin' && adminSiteScope !== 'all'
    ? (isEn ? `Scoped to: ${activeAuditSite.enName}` : `معروض لموقع: ${activeAuditSite.arName}`)
    : roleCopy.summaryTitle;

  return (
    <>
      <section className={styles.briefBar} aria-label={isEn ? 'Daily brief summary' : 'موجز اليوم'}>
        <div className={styles.briefSummaryStats}>
          <div className={styles.briefStat}>
            <span>{isEn ? 'Open Actions' : 'مهام بانتظارك'}</span>
            <strong>{fmtNum(scopedTasks.length)}</strong>
          </div>
          <div className={styles.briefStat}>
            <span>
              {role === 'branch'
                ? (isEn ? 'POS Sales' : 'مبيعات الحضوري')
                : role === 'online'
                  ? (isEn ? 'Online Direct Net' : 'صافي الأونلاين المباشر')
                  : adminSiteScope === 'all'
                    ? (isEn ? 'Online + Branches' : 'أونلاين + فروع')
                    : (isEn ? 'Site Sales' : 'مبيعات الموقع')}
            </span>
            <strong>
              {role === 'branch'
                ? fmtMoney(branchAcct.posSales, lang)
                : role === 'online'
                  ? fmtMoney(onlineAcct.directDailyNetSales, lang)
                  : adminSiteScope === 'all'
                    ? `${fmtMoney(adminTotals.onlineDirectNet, lang)} + ${fmtMoney(adminTotals.branchPosSales, lang)}`
                    : fmtMoney(activeAuditSite.grossSales - activeAuditSite.channelRefunds, lang)}
            </strong>
          </div>
          <div className={styles.briefStat}>
            <span>{isEn ? 'Treasury' : 'الخزينة النهائية'}</span>
            <strong>
              {role === 'branch'
                ? fmtMoney(branchAcct.calculatedTreasury, lang)
                : role === 'online'
                  ? fmtMoney(onlineAcct.finalCalculatedTreasury, lang)
                  : adminSiteScope === 'all'
                    ? fmtMoney(adminTotals.totalTreasury, lang)
                    : fmtMoney(calcTreasury(activeAuditSite), lang)}
            </strong>
          </div>
          <div className={styles.briefStat}>
            <span>{isEn ? 'Receivables' : 'المستحقات'}</span>
            <strong>
              {role === 'branch'
                ? fmtMoney(calcReceivableTotal(branchSite), lang)
                : role === 'online'
                  ? fmtMoney(onlineAcct.recTotal, lang)
                  : adminSiteScope === 'all'
                    ? fmtMoney(adminTotals.totalReceivables, lang)
                    : fmtMoney(calcReceivableTotal(activeAuditSite), lang)}
            </strong>
          </div>
        </div>

        {role === 'admin' ? (
          <div className={styles.siteScopeBar} role="group" aria-label={isEn ? 'Audit site scope' : 'نطاق تدقيق الموقع'}>
            <button
              type="button"
              className={`${styles.chip} ${adminSiteScope === 'all' ? styles.chipActive : ''}`}
              onClick={() => setAdminSiteScope('all')}
            >
              {isEn ? 'All Sites (5)' : 'كل المواقع (5)'}
            </button>
            {sites.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`${styles.chip} ${adminSiteScope === s.id ? styles.chipActive : ''}`}
                onClick={() => setAdminSiteScope(s.id)}
              >
                {isEn ? s.enName : s.arName}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <section className={styles.panel} aria-labelledby="vc-table-heading">
        <div className={styles.panelHead}>
          <div className={styles.panelTitleRow}>
            <h2 id="vc-table-heading" className={styles.panelTitle}>{roleCopy.tasksTitle}</h2>
            <span className={`${styles.pill} ${styles.pillGold} ${styles.num}`}>{fmtNum(scopedTasks.length)}</span>
          </div>
          <div className={styles.filterChips}>
            {filterCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`${styles.chip} ${taskFilter === cat.id ? styles.chipActive : ''}`}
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
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{isEn ? 'Ref' : 'المرجع'}</th>
                  <th>{isEn ? 'Type' : 'النوع'}</th>
                  <th>{isEn ? 'Summary' : 'الوصف'}</th>
                  <th>{isEn ? 'Location / Party' : 'الموقع / الطرف'}</th>
                  <th>{isEn ? 'Value / Qty' : 'القيمة / الكمية'}</th>
                  <th>{isEn ? 'Action' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody>
                {scopedTasks.map((task) => {
                  const tone = taskToneFor(task);
                  const tCopy = task[lang];
                  return (
                    <tr key={task.id}>
                      <td><strong className={styles.num}>{task.ref}</strong><div className={styles.taskTime}>{task.time}</div></td>
                      <td><span className={`${styles.pill} ${pillClass(tone)}`}>{tCopy.typeLabel}</span></td>
                      <td>
                        <strong style={{ color: 'var(--home-ink)' }}>{tCopy.title}</strong>
                        <div className={styles.taskSub}>{tCopy.subtitle}</div>
                      </td>
                      <td>{tCopy.counterparty}</td>
                      <td>
                        {task.amount !== undefined
                          ? <strong className={styles.num}>{fmtMoney(task.amount, lang)}</strong>
                          : task.qty !== undefined
                            ? <strong>{fmtNum(task.qty)} {isEn ? 'pcs' : 'قطعة'}</strong>
                            : '·'}
                      </td>
                      <td>
                        <button type="button" className={`${styles.primaryBtn} ${styles.smallBtn}`} onClick={() => onOpenTask(task)}>
                          {tCopy.cta}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="vc-ledger-heading">
        <div className={styles.panelHead}>
          <div>
            <h2 id="vc-ledger-heading" className={styles.panelTitle}>{activeLedgerTitle}</h2>
            <p className={styles.panelHint}>{roleCopy.summaryHint}</p>
          </div>
        </div>

        <div className={styles.tabBar} role="tablist" aria-label={isEn ? 'Financial ledger tabs' : 'تبويبات الملخص المالي'}>
          <button
            type="button"
            role="tab"
            aria-selected={cLedgerTab === 'sales'}
            className={`${styles.tabBtn} ${cLedgerTab === 'sales' ? styles.tabBtnActive : ''}`}
            onClick={() => setCLedgerTab('sales')}
          >
            {isEn ? 'Sales & Returns Split' : 'المبيعات وتقسيم المرتجعات'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cLedgerTab === 'treasury'}
            className={`${styles.tabBtn} ${cLedgerTab === 'treasury' ? styles.tabBtnActive : ''}`}
            onClick={() => setCLedgerTab('treasury')}
          >
            {isEn ? 'Treasury & Cash Count' : 'كشف الخزينة والعدّ الفعلي'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cLedgerTab === 'receivables'}
            className={`${styles.tabBtn} ${cLedgerTab === 'receivables' ? styles.tabBtnActive : ''}`}
            onClick={() => setCLedgerTab('receivables')}
          >
            {isEn ? 'Branch Receivables' : 'مستحقات الفروع'}
          </button>
        </div>

        {cLedgerTab === 'sales' ? (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{isEn ? 'Site / Channel' : 'الموقع / القناة'}</th>
                  <th>{isEn ? 'Gross Sales' : 'إجمالي المبيعات'}</th>
                  <th>{isEn ? 'Own Channel Returns' : 'مرتجعات الموقع نفسه'}</th>
                  <th>{isEn ? 'Online Returns at Branch' : 'مرتجعات الأونلاين بالفرع'}</th>
                  <th>{isEn ? 'Net Channel Sales' : 'صافي المبيعات'}</th>
                </tr>
              </thead>
              <tbody>
                {(role === 'branch' ? [branchSite] : role === 'online' ? [onlineSite] : adminSiteScope === 'all' ? sites : [activeAuditSite]).map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className={styles.siteNameInner}>
                        <span>{isEn ? s.enName : s.arName}</span>
                      </div>
                    </td>
                    <td className={styles.num}>{fmtMoney(s.grossSales, lang)}</td>
                    <td className={`${styles.num} ${s.channelRefunds > 0 ? styles.amountOut : ''}`}>
                      {s.channelRefunds > 0 ? `-${fmtMoney(s.channelRefunds, lang)}` : fmtMoney(0, lang)}
                    </td>
                    <td className={styles.num}>
                      {s.kind === 'branch' ? fmtMoney(s.onlineRefundsPaidAtSite, lang) : '·'}
                    </td>
                    <td className={styles.num}><strong>{fmtMoney(s.grossSales - s.channelRefunds, lang)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {cLedgerTab === 'treasury' ? (
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {activeAuditSite.kind === 'online' ? (
              <OnlineAccountingBreakdown onlineSite={activeAuditSite} onlineAcct={onlineAcct} lang={lang} isEn={isEn} />
            ) : activeAuditSite.kind === 'branch' ? (
              <BranchAccountingBreakdown site={activeAuditSite} lang={lang} isEn={isEn} />
            ) : (
              <p style={{ fontSize: 13, color: 'var(--home-ink-muted)' }}>
                {isEn ? 'Central Warehouse holds stock only (no cash treasury).' : 'المستودع المركزي لإدارة المخزون فقط ولا يحتوي خزينة نقدية.'}
              </p>
            )}

            {activeAuditSite.kind !== 'warehouse' && role !== 'admin' ? (
              <CashCountForm site={activeAuditSite} lang={lang} isEn={isEn} onSave={(val) => onSaveCashCount(activeAuditSite.id, val)} />
            ) : null}

            <CashMovementsAccordion site={activeAuditSite} lang={lang} isEn={isEn} />
          </div>
        ) : null}

        {cLedgerTab === 'receivables' ? (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{isEn ? 'Branch' : 'الفرع'}</th>
                  <th>{isEn ? 'Total Receivable' : 'إجمالي المستحق'}</th>
                  <th>{isEn ? 'Available' : 'متاح للتسديد'}</th>
                  <th>{isEn ? 'In Transit' : 'بالطريق'}</th>
                  <th>{isEn ? 'Under Verification' : 'قيد التحقق'}</th>
                  {role === 'online' ? <th>{isEn ? 'Quick Action' : 'إجراء سريع'}</th> : null}
                </tr>
              </thead>
              <tbody>
                {(role === 'branch' ? [branchSite] : physicalBranches).map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className={styles.siteNameInner}>
                        <span>{isEn ? b.enName : b.arName}</span>
                      </div>
                    </td>
                    <td className={styles.num}><strong>{fmtMoney(calcReceivableTotal(b), lang)}</strong></td>
                    <td className={styles.num}>{fmtMoney(b.receivableAvailable, lang)}</td>
                    <td className={styles.num}>{fmtMoney(b.receivableInTransit, lang)}</td>
                    <td className={styles.num}>
                      {b.receivableVerifying > 0
                        ? <span className={`${styles.pill} ${styles.pillWarning}`}>{fmtMoney(b.receivableVerifying, lang)}</span>
                        : fmtMoney(0, lang)}
                    </td>
                    {role === 'online' ? (
                      <td>
                        <button
                          type="button"
                          className={`${styles.primaryBtn} ${styles.smallBtn}`}
                          disabled={b.receivableAvailable <= 0}
                          onClick={() => onOnlineSendSettlement(b.id, b.receivableAvailable)}
                        >
                          {isEn ? `Settle ${fmtMoney(b.receivableAvailable, lang)}` : `تسديد ${fmtMoney(b.receivableAvailable, lang)}`}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * BRANCH 3-SECTION ACCOUNTING BREAKDOWN (Owner Review #17: split returns + Online inflows)
 * ═══════════════════════════════════════════════════════════════════════════ */
function BranchAccountingBreakdown({ site, lang, isEn }) {
  const acct = calcBranchAccounting(site);
  const cashStatus = getCashCountStatus(site, lang);

  return (
    <>
      {/* Section 1: Branch Sales & Split Returns (2 explicit lines!) */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '1. Today Sales & Split Returns' : '1. مبيعات الفرع وتقسيم المرتجعات اليوم'}</h3>
          <span className={`${styles.pill} ${styles.pillInfo}`}>
            {isEn ? 'Branch vs Online returns separated' : 'فصل مرتجعات الفرع عن الأونلاين'}
          </span>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          <div className={styles.kvRow}>
            <span>{isEn ? `In-Store POS Sales Today (${fmtNum(site.ordersCount)} invoices)` : `مبيعات الفرع الحضورية اليوم (${fmtNum(site.ordersCount)} فواتير)`}</span>
            <strong>{fmtMoney(acct.posSales, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Branch In-Store Returns Today (deducts from branch POS net)' : 'مرتجعات الفرع الحضورية اليوم (تؤثر في صافي مبيعات الفرع)'}</span>
            <strong className={acct.posReturns > 0 ? styles.amountOut : ''}>
              {acct.posReturns > 0 ? `-${fmtMoney(acct.posReturns, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Net In-Store POS Sales' : 'صافي مبيعات الفرع الحضورية'}</span>
            <strong>{fmtMoney(acct.netPosSales, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Online Order Returns Paid by Branch Today (accrues receivable on Online)' : 'مرتجعات طلبات الأونلاين المدفوعة من الفرع اليوم (مستحق على الأونلاين)'}</span>
            <strong className={acct.onlineReturnsPaid > 0 ? styles.amountOut : ''}>
              {acct.onlineReturnsPaid > 0 ? `-${fmtMoney(acct.onlineReturnsPaid, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
        </div>
      </div>

      {/* Section 2: Daily Treasury Inflows (incl. Received from Online!) & Outflows */}
      <div className={styles.acctSection}>
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '2. Branch Treasury Equation (Inflows & Outflows)' : '2. معادلة خزينة الفرع اليوم (الداخل والخارج)'}</h3>
        </div>
        <div className={styles.kvList} style={{ border: 'none', borderRadius: 0 }}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Opening Treasury Balance' : 'رصيد أول اليوم في الخزينة'}</span>
            <strong>{fmtMoney(acct.opening, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Inflow: In-Store POS Sales Today' : 'داخل: مبيعات الفرع الحضورية اليوم'}</span>
            <strong className={styles.amountIn}>+{fmtMoney(acct.posSales, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Inflow: Received from Online Store Today (Return Settlements)' : 'داخل: مبالغ مستلمة من المتجر الإلكتروني اليوم (تسديدات مرتجعات)'}</span>
            <strong className={acct.onlineSettlementsReceived > 0 ? styles.amountIn : ''}>
              +{fmtMoney(acct.onlineSettlementsReceived, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Total Cash Inflows Today' : 'إجمالي المبالغ الداخلة اليوم'}</span>
            <strong className={styles.amountIn}>+{fmtMoney(acct.totalInflows, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Outflow: Branch In-Store Returns Today' : 'خارج: مرتجعات الفرع الحضورية اليوم'}</span>
            <strong className={acct.posReturns > 0 ? styles.amountOut : ''}>
              {acct.posReturns > 0 ? `-${fmtMoney(acct.posReturns, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Outflow: Online Order Returns Paid by Branch Today' : 'خارج: مرتجعات الأونلاين المدفوعة من الفرع اليوم'}</span>
            <strong className={acct.onlineReturnsPaid > 0 ? styles.amountOut : ''}>
              {acct.onlineReturnsPaid > 0 ? `-${fmtMoney(acct.onlineReturnsPaid, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Outflow: Branch Expenses & Vendor Payments Today' : 'خارج: مصاريف ودفعات الفرع اليوم'}</span>
            <strong className={acct.expenses > 0 ? styles.amountOut : ''}>
              {acct.expenses > 0 ? `-${fmtMoney(acct.expenses, lang)}` : fmtMoney(0, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Total Cash Outflows Today' : 'إجمالي المبالغ الخارجة اليوم'}</span>
            <strong className={styles.amountOut}>-{fmtMoney(acct.totalOutflows, lang)}</strong>
          </div>
        </div>
      </div>

      {/* Section 3: Final Calculated Branch Treasury + Live Cash Count Status */}
      <div className={styles.acctFinalCard}>
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Calculated Branch Treasury Now' : '3. الناتج النهائي لخزينة الفرع (الرصيد المحسوب الآن)'}
          </span>
          <span className={styles.acctFinalValue}>{fmtMoney(acct.calculatedTreasury, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {isEn
            ? `Opening ${fmtMoney(acct.opening, lang)} + Inflows ${fmtMoney(acct.totalInflows, lang)} - Outflows ${fmtMoney(acct.totalOutflows, lang)} = ${fmtMoney(acct.calculatedTreasury, lang)}`
            : `الافتتاحي ${fmtMoney(acct.opening, lang)} + الداخل ${fmtMoney(acct.totalInflows, lang)} - الخارج ${fmtMoney(acct.totalOutflows, lang)} = ${fmtMoney(acct.calculatedTreasury, lang)}`}
        </div>
        <div className={styles.railRow} style={{ paddingBlockStart: 6, borderBlockStart: '1px solid var(--home-gold-border)' }}>
          <span style={{ fontSize: 12, color: 'var(--home-ink)' }}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)} ${styles.num}`}>{cashStatus.detail}</span>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * ONLINE 3-SECTION ACCOUNTING BREAKDOWN (Owner Review #17: line-by-line branch payments)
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

      {/* Section 3: Final Calculated Online Treasury Balance */}
      <div className={styles.acctFinalCard}>
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Online Treasury Balance' : '3. الناتج النهائي لخزينة الأونلاين (الرصيد المحسوب النهائي)'}
          </span>
          <span className={styles.acctFinalValue}>{fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {isEn
            ? `Section 1 Subtotal (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - Total Paid to Branches Today (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`
            : `مجموع القسم 1 (${fmtMoney(onlineAcct.dailySubtotalBeforeBranches, lang)}) - إجمالي المدفوع للفروع اليوم (${fmtMoney(onlineAcct.paidToBranchesToday, lang)}) = ${fmtMoney(onlineAcct.finalCalculatedTreasury, lang)}`}
        </div>
        <div className={styles.railRow} style={{ paddingBlockStart: 6, borderBlockStart: '1px solid var(--home-gold-border)' }}>
          <span style={{ fontSize: 12, color: 'var(--home-ink)' }}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)} ${styles.num}`}>{cashStatus.detail}</span>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * COLLAPSIBLE CASH TREASURY MOVEMENTS (Distinguished from Inventory Daily Log)
 * ═══════════════════════════════════════════════════════════════════════════ */
function CashMovementsAccordion({ site, lang, isEn }) {
  const [open, setOpen] = useState(false);
  const count = site.movements?.length || 0;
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
              ? 'Cash inflows and outflows behind treasury balance (separate from the inventory Daily Log)'
              : 'حركة النقد الداخلة والخارجة لتفسير رصيد الخزينة وفروقات العدّ (مستقلة عن «السجل اليومي» للمخزون)'}
          </div>
        </div>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>

      {open ? (
        <div className={styles.cashLogBody}>
          {site.movements.map((mv) => (
            <div key={mv.id} className={styles.movementItem}>
              <div>
                <div className={styles.movementDesc}>{isEn ? mv.en : mv.ar}</div>
                <div className={styles.movementMeta}>{mv.ref} · {mv.time}</div>
              </div>
              <span className={`${styles.movementAmount} ${mv.kind === 'in' ? styles.amountIn : mv.kind === 'out' ? styles.amountOut : ''}`}>
                {mv.kind === 'in' ? '+' : mv.kind === 'out' ? '-' : ''}{fmtMoney(mv.amount, lang)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * SHARED SUBCOMPONENTS (TaskRow, SitesAuditTable, CashCountForm, Centered Modal)
 * ═══════════════════════════════════════════════════════════════════════════ */
function TaskRow({ task, lang, isEn, onOpen }) {
  const tone = taskToneFor(task);
  const tCopy = task[lang];
  return (
    <div className={styles.taskRow}>
      <div className={styles.taskRowMain}>
        <span className={`${styles.taskIconBox} ${tone === 'danger' ? styles.taskIconUrgent : tone === 'warning' ? styles.taskIconHigh : ''}`}>
          <TaskGlyph category={task.category} size={18} />
        </span>
        <div className={styles.taskCopy}>
          <div className={styles.taskTopLine}>
            <span className={styles.taskRef}>{task.ref}</span>
            <span className={`${styles.pill} ${pillClass(tone)}`}>{tCopy.typeLabel}</span>
            <span className={`${styles.pill} ${styles.pillNeutral}`}>{tCopy.counterparty}</span>
          </div>
          <div className={styles.taskTitle}>{tCopy.title}</div>
          <div className={styles.taskSub}>{tCopy.subtitle}</div>
        </div>
      </div>

      <div className={styles.taskRowEnd}>
        <div className={styles.taskMetaCol}>
          {task.amount !== undefined ? <span className={`${styles.taskValue} ${styles.num}`}>{fmtMoney(task.amount, lang)}</span> : null}
          {task.amount === undefined && task.qty !== undefined ? (
            <span className={styles.taskValue}>{fmtNum(task.qty)} {isEn ? 'pcs' : 'قطعة'}</span>
          ) : null}
          <span className={styles.taskTime}>{task.time}</span>
        </div>
        <button type="button" className={`${styles.primaryBtn} ${styles.smallBtn}`} onClick={onOpen}>
          <span>{tCopy.cta}</span>
          <DirectionalArrow isEn={isEn} size={14} />
        </button>
      </div>
    </div>
  );
}

function SitesAuditTable({ sites, lang, isEn, onAuditSite }) {
  return (
    <section className={styles.panel} aria-labelledby="admin-sites-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="admin-sites-heading" className={styles.panelTitle}>
            {isEn ? 'Sites Comparison & Single-Site Audit' : 'مقارنة المواقع وتدقيق حركة كل موقع'}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Online Store sales are reported separately from physical branch POS sales. Select any site or figure to audit movements.'
              : 'مبيعات الأونلاين منفصلة عن مبيعات الفروع الحضورية. اضغط على أي رقم أو زر «تدقيق» لعرض كشف الموقع.'}
          </p>
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>{isEn ? 'Location' : 'الموقع'}</th>
              <th>{isEn ? 'Today Sales' : 'مبيعات اليوم'}</th>
              <th>{isEn ? 'Direct Refunds' : 'الإرجاعات المباشرة'}</th>
              <th>{isEn ? 'Treasury' : 'الخزينة المحسوبة'}</th>
              <th>{isEn ? 'Cash Count' : 'العدّ الفعلي'}</th>
              <th>{isEn ? 'Receivable' : 'المستحق'}</th>
              <th>{isEn ? 'Audit' : 'التدقيق'}</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((site) => {
              const bal = calcTreasury(site);
              const rec = calcReceivableTotal(site);
              const cashStatus = getCashCountStatus(site, lang);
              return (
                <tr key={site.id}>
                  <td>
                    <div className={styles.siteNameInner}>
                      <Store size={15} aria-hidden="true" />
                      <span>{isEn ? site.enName : site.arName}</span>
                      {site.kind === 'online' ? <span className={`${styles.pill} ${styles.pillInfo}`}>{isEn ? 'Online' : 'أونلاين'}</span> : null}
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
                    <span className={`${styles.pill} ${pillClass(cashStatus.tone)} ${styles.num}`}>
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
                    <button type="button" className={`${styles.secondaryBtn} ${styles.smallBtn}`} onClick={() => onAuditSite(site.id, 'treasury')}>
                      <Eye size={14} aria-hidden="true" />
                      <span>{isEn ? 'Audit' : 'تدقيق'}</span>
                    </button>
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
          ? (isEn ? 'All transfers, branch settlements, and physical cash counts are currently reconciled.' : 'جميع التحويلات ودفعات الفروع وعدّ الخزائن مطابقة حالياً، ويمكنك تدقيق أي موقع من الملخص أدناه.')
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
  onSwitchSite,
  onCompleteSimpleTask,
  onBranchConfirmSettlement,
  onOnlineSendSettlement,
  onAdminResolveShortfall,
  onSaveCashCount,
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
  }, [modal.type, modal.siteId, modal.taskId]);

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
            <span>{isEn ? 'Counterparty / Site' : 'الطرف / الموقع'}</span>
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
          <div className={styles.kvRow}><span>{isEn ? 'Opening Balance' : 'رصيد أول اليوم'}</span><strong>{fmtMoney(acct.opening, lang)}</strong></div>
          <div className={styles.kvRow}><span>{isEn ? 'Cash Inflows (POS + Online Settlements)' : 'الداخل اليوم (مبيعات + مستلم من الأونلاين)'}</span><strong className={styles.amountIn}>+{fmtMoney(acct.totalInflows, lang)}</strong></div>
          <div className={styles.kvRow}><span>{isEn ? 'Cash Outflows (Returns + Expenses)' : 'الخارج اليوم (مرتجعات + مصاريف)'}</span><strong className={styles.amountOut}>-{fmtMoney(acct.totalOutflows, lang)}</strong></div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}><span>{isEn ? 'Calculated Balance Now' : 'الرصيد المحسوب حتى اللحظة'}</span><strong>{fmtMoney(acct.calculatedTreasury, lang)}</strong></div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Latest Count Status' : 'حالة آخر عدّ فعلي'}</span>
            <span className={`${styles.pill} ${pillClass(cashStatus.tone)} ${styles.num}`}>{cashStatus.pill}</span>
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
              <select
                id="settle-branch-select"
                className={styles.input}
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
  } else {
    // Site Audit & Daily Treasury Popup
    const site = siteMap[modal.siteId || 'midan'];
    if (!site) return null;
    title = isEn ? `Treasury & Audit: ${site.enName}` : `تدقيق وكشف خزينة: ${site.arName}`;
    subtitle = isEn ? `Business day ${BUSINESS_DATE_DISPLAY}` : `الحسابات اليومية ليوم ${BUSINESS_DATE_DISPLAY}`;
    body = (
      <>
        {role === 'admin' ? (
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
        ) : null}

        {site.kind === 'online' ? (
          <OnlineAccountingBreakdown onlineSite={site} onlineAcct={onlineAcct} lang={lang} isEn={isEn} />
        ) : site.kind === 'branch' ? (
          <BranchAccountingBreakdown site={site} lang={lang} isEn={isEn} />
        ) : (
          <div className={styles.kvList}>
            <div className={styles.kvRow}>
              <span>{isEn ? 'Location Type' : 'نوع الموقع'}</span>
              <strong>{isEn ? 'Central Warehouse (Stock only)' : 'مستودع مركزي (مخزون فقط)'}</strong>
            </div>
          </div>
        )}

        {site.kind !== 'warehouse' && role !== 'admin' ? (
          <CashCountForm site={site} lang={lang} isEn={isEn} onSave={(val) => onSaveCashCount(site.id, val)} />
        ) : null}

        <CashMovementsAccordion key={site.id} site={site} lang={lang} isEn={isEn} />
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
