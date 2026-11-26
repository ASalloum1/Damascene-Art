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
  calcBranchAccounting,
  calcOnlineAccounting,
  calcReceivableTotal,
  calcTreasury,
  createInitialSites,
  createInitialTasks,
  fmtMoney,
  fmtNum,
  fmtSignedMoney,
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
  const [lang, setLang] = useState(() => readParam('lang', ['ar', 'en'], 'ar'));
  const [theme, setTheme] = useState(readInitialTheme);
  const [simulateEmpty, setSimulateEmpty] = useState(() => (
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('empty') === '1'
  ));

  const [sites, setSites] = useState(createInitialSites);
  const [tasks, setTasks] = useState(createInitialTasks);
  const [taskFilter, setTaskFilter] = useState('all');
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [modal, setModal] = useState(null); // { type: 'task' | 'site' | 'cashCount' | 'receivables', ... }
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

  useEffect(() => {
    document.documentElement.dir = isEn ? 'ltr' : 'rtl';
    document.documentElement.lang = lang;
    document.title = isEn
      ? `Damascene Art: Home (${ROLE_META[role].en.label})`
      : `الفن الدمشقي: الرئيسية (${ROLE_META[role].ar.label})`;
  }, [isEn, lang, role]);

  useEffect(() => {
    document.body.dataset.theme = theme;
    return () => { delete document.body.dataset.theme; };
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.set('prototype', 'manager-home');
    params.delete('variant');
    params.set('role', role);
    params.set('lang', lang);
    params.set('theme', theme);
    if (simulateEmpty) params.set('empty', '1');
    else params.delete('empty');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, [role, lang, theme, simulateEmpty]);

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

  const roleNotifications = ROLE_NOTIFICATIONS[role];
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
    setTasks(createInitialTasks());
    settlementSeqRef.current = 41;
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
                        ? `«${label}» is outside this Home prototype scope.`
                        : `صفحة «${label}» خارج نطاق نموذج الرئيسية الحالي.`,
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

        {/* Active Home Content — Approved Design B (Split Workbench) */}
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
                <LayoutDashboard size={26} strokeWidth={2} />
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
            onAuditSite={(siteId, focus = 'treasury') => setModal({ type: 'site', siteId, focus })}
            onOpenReceivables={(focusSiteId) => setModal({ type: 'receivables', focusSiteId })}
            onCompleteSimpleTask={completeTask}
            onBranchConfirmSettlement={handleBranchConfirmSettlement}
            onOnlineSendSettlement={handleOnlineSendSettlement}
            onAdminResolveShortfall={handleAdminResolveShortfall}
            onSaveCashCount={handleSaveCashCount}
          />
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

      {/* Compact DEV Preview Utility Pill (Empty & Reset only — A/B/C switcher removed) */}
      {import.meta.env.DEV ? (
        <div className={styles.previewToolsBar} role="region" aria-label={isEn ? 'Prototype preview tools' : 'أدوات معاينة النموذج'}>
          <button
            type="button"
            className={`${styles.floatToolBtn} ${simulateEmpty ? styles.floatToolActive : ''}`}
            onClick={() => setSimulateEmpty((e) => !e)}
            title={isEn ? 'Toggle zero-tasks state preview' : 'معاينة حالة عدم وجود مهام مفتوحة'}
          >
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>{isEn ? (simulateEmpty ? 'Empty: On' : 'Empty State') : (simulateEmpty ? 'حالة فراغ: مفعّلة' : 'حالة فراغ')}</span>
          </button>

          {mutated ? (
            <button
              type="button"
              className={styles.floatToolBtn}
              onClick={resetDemo}
              title={isEn ? 'Reset prototype demo actions' : 'إعادة ضبط بيانات النموذج'}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>{isEn ? 'Reset Demo' : 'إعادة ضبط'}</span>
            </button>
          ) : null}
        </div>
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
  onAuditSite,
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
                  ? (isEn ? 'Combined Treasuries (4)' : 'مجموع أرصدة الخزائن (4)')
                  : role === 'online'
                    ? (isEn ? '3. Final Online Treasury' : '3. الناتج النهائي للخزينة')
                    : (isEn ? '3. Calculated Branch Treasury' : '3. الناتج النهائي للخزينة')}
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
      </aside>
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

      {/* Section 3: Final Calculated Branch Treasury + Live Cash Count Status */}
      <div className={styles.acctFinalCard}>
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Branch Treasury Now' : '3. الناتج النهائي لخزينة الفرع (الرصيد المحسوب الآن)'}
          </span>
          <span className={styles.acctFinalValue}>{fmtMoney(acct.calculatedTreasury, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {isEn
            ? `Section 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + Net Online (${fmtSignedMoney(acct.netOnlineImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)} · (Inflows +${fmtMoney(acct.totalInflows, lang)} / Outflows -${fmtMoney(acct.totalOutflows, lang)})`
            : `مجموع القسم 1 (${fmtMoney(acct.branchSubtotalBeforeOnline, lang)}) + صافي حركات الأونلاين (${fmtSignedMoney(acct.netOnlineImpact, lang)}) = ${fmtMoney(acct.calculatedTreasury, lang)} · (الداخل +${fmtMoney(acct.totalInflows, lang)} / الخارج -${fmtMoney(acct.totalOutflows, lang)})`}
        </div>
        <div className={styles.railRow} style={{ paddingBlockStart: 6, borderBlockStart: '1px solid var(--home-gold-border)' }}>
          <span style={{ fontSize: 12, color: 'var(--home-ink)' }}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{cashStatus.detail}</span>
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
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{cashStatus.detail}</span>
        </div>
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * COLLAPSIBLE CASH TREASURY MOVEMENTS & TABLES
 * ═══════════════════════════════════════════════════════════════════════════ */
function CashMovementsAccordion({ site, lang, isEn }) {
  const [open, setOpen] = useState(false);
  const orderedMovements = useMemo(
    () => [...(site.movements || [])].sort((a, b) => String(a.time || '').localeCompare(String(b.time || ''))),
    [site.movements],
  );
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
          {orderedMovements.map((mv) => (
            <div key={mv.id} className={styles.movementItem} data-testid="cash-movement-item">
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
  );
}

function SitesAuditTable({ sites, lang, isEn, onAuditSite }) {
  return (
    <section className={styles.panel} aria-labelledby="admin-sites-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="admin-sites-heading" className={styles.panelTitle}>
            {isEn ? 'Sales Locations Comparison & Audit (4)' : 'مقارنة مواقع البيع وتدقيق حركة كل موقع (4)'}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Online Store sales are reported separately from physical branch POS sales. Select any location or figure to open its treasury audit popup.'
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
          ? (isEn ? 'All transfers, branch settlements, and physical cash counts are currently reconciled.' : 'جميع التحويلات ودفعات الفروع وعدّ الخزائن مطابقة حالياً، ويمكنك تدقيق أي موقع من الجدول أدناه.')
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
          <div className={styles.kvRow}><span>{isEn ? 'Sec 1: Branch Before Online' : 'القسم 1: خزينة الفرع قبل الأونلاين'}</span><strong>{fmtMoney(acct.branchSubtotalBeforeOnline, lang)}</strong></div>
          <div className={styles.kvRow}><span>{isEn ? 'Sec 2: Net Online Movements' : 'القسم 2: صافي حركات الأونلاين اليوم'}</span><strong className={acct.netOnlineImpact < 0 ? styles.amountOut : styles.amountIn}>{fmtSignedMoney(acct.netOnlineImpact, lang)}</strong></div>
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
  } else {
    // Site Audit & Daily Treasury Popup (strictly the 4 sales locations!)
    const site = siteMap[modal.siteId || 'midan'] || sites[0];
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
        ) : (
          <BranchAccountingBreakdown site={site} lang={lang} isEn={isEn} />
        )}

        {role !== 'admin' ? (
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
