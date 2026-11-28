/**
 * Throwaway prototype data & bilingual dictionary for Issue #87
 * (Approved Design B — Split Workbench for Manager Home Page:
 *  Branch Manager, Online Manager, Stores Manager/Admin).
 *
 * Rules honored (Owner Reviews #11, #17, #19):
 * - Approved Design B (Split Workbench) locked as the single layout (Variants A & C removed).
 * - Online Store 3-section treasury model locked as approved (#17/#19).
 * - Branch 3-section treasury model (zero repeated numbers):
 *   (1) Branch daily accounts: Opening + POS Sales - In-Store Returns - Expenses = Subtotal before Online
 *   (2) Online movements with branch today: Received from Online - Online Returns Paid by Branch = Net Online Impact
 *   (3) Final Calculated Branch Treasury = Sec 1 + Sec 2 (also showing Total Inflows / Total Outflows)
 * - Sales/Treasury sites strictly list the 4 selling locations (Online + 3 Branches); Central Warehouse excluded.
 * - Issue #59 sidebars (9/10/12), Issue #57 AR/EN + Light/Dark + Western 0-9 numerals only.
 */

export const BUSINESS_DATE_ISO = '2026-11-26';
export const BUSINESS_DATE_DISPLAY = '26/11/2026';

export const ROLES = ['branch', 'online', 'admin'];

export const ROLE_META = {
  branch: {
    id: 'branch',
    siteId: 'midan',
    ar: {
      label: 'مدير الفرع',
      panelSub: 'لوحة مدير الفرع',
      userName: 'كريم الحلبي',
      siteName: 'فرع الميدان',
      scopeNote: 'مهام فرع الميدان ومؤشراته اليومية',
      tasksTitle: 'بانتظارك',
      tasksHint: 'اضغط على أي مهمة لتوسيع تفاصيلها وتنفيذ الإجراء مباشرة داخل القائمة.',
      summaryTitle: 'ملخّص الفرع اليوم',
    },
    en: {
      label: 'Branch Manager',
      panelSub: 'Branch Manager Panel',
      userName: 'Kareem Al-Halabi',
      siteName: 'Al-Midan Branch',
      scopeNote: 'Al-Midan Branch tasks and daily indicators',
      tasksTitle: 'Waiting for You',
      tasksHint: 'Select any task to expand its details and act inline without leaving the queue.',
      summaryTitle: 'Branch Summary Today',
    },
  },
  online: {
    id: 'online',
    siteId: 'online',
    ar: {
      label: 'مدير الأونلاين',
      panelSub: 'لوحة المتجر الإلكتروني',
      userName: 'رنا الشامي',
      siteName: 'المتجر الإلكتروني',
      scopeNote: 'مهام المتجر الإلكتروني وحساباته اليومية ومستحقات الفروع',
      tasksTitle: 'بانتظارك',
      tasksHint: 'اضغط على أي مهمة لتوسيع تفاصيلها وتنفيذ الإجراء مباشرة داخل القائمة.',
      summaryTitle: 'ملخّص وحسابات الأونلاين اليوم',
    },
    en: {
      label: 'Online Manager',
      panelSub: 'Online Store Panel',
      userName: 'Rana Al-Shami',
      siteName: 'Online Store',
      scopeNote: 'Online store tasks, daily accounts, and branch receivables',
      tasksTitle: 'Waiting for You',
      tasksHint: 'Select any task to expand its details and act inline without leaving the queue.',
      summaryTitle: 'Online Daily Accounts & Summary',
    },
  },
  admin: {
    id: 'admin',
    siteId: 'all',
    ar: {
      label: 'مدير المتاجر',
      panelSub: 'لوحة مدير المتاجر',
      userName: 'أحمد سلّوم',
      siteName: 'جميع المتاجر (4)',
      scopeNote: 'حالات التدخل المفتوحة ومؤشرات القنوات وتدقيق كل متجر',
      tasksTitle: 'بحاجة لمتابعتك',
      tasksHint: 'الفروقات وحالات التدخل المفتوحة أولاً، تليها مهام الإدارة الجارية.',
      summaryTitle: 'ملخّص اليوم حسب القناة والمتاجر',
    },
    en: {
      label: 'Stores Manager',
      panelSub: 'Stores Manager Panel',
      userName: 'Ahmed Salloum',
      siteName: 'All Stores (4)',
      scopeNote: 'Open interventions, channel KPIs, and individual store auditing',
      tasksTitle: 'Needs Your Attention',
      tasksHint: 'Open discrepancies and interventions first, followed by active admin tasks.',
      summaryTitle: 'Today by Channel & Stores',
    },
  },
};

export const SIDEBAR_MENUS = {
  branch: [
    { id: 'home', icon: 'dashboard', ar: 'الرئيسية', en: 'Home' },
    { id: 'products', icon: 'products', ar: 'إدارة المنتجات', en: 'Products Management' },
    { id: 'fulfillment', icon: 'truck', ar: 'طلبات التجهيز', en: 'Fulfillment Tasks' },
    { id: 'pos', icon: 'orders', ar: 'بيع حضوري', en: 'In-Store POS' },
    { id: 'daily-log', icon: 'fileText', ar: 'السجل اليومي', en: 'Daily Log' },
    { id: 'expenses', icon: 'receipt', ar: 'المصاريف والدفعات', en: 'Expenses & Payments' },
    { id: 'reports', icon: 'dollar', ar: 'إدارة الخزائن', en: 'Treasury Management' },
    { id: 'marketing-scene', icon: 'sparkles', ar: 'توليد المشهد التسويقي', en: 'Marketing Scene' },
    { id: 'messages', icon: 'messages', ar: 'الرسائل', en: 'Messages' },
  ],
  online: [
    { id: 'home', icon: 'dashboard', ar: 'الرئيسية', en: 'Home' },
    { id: 'products', icon: 'products', ar: 'إدارة المنتجات', en: 'Products Management' },
    { id: 'customer-orders', icon: 'orders', ar: 'طلبات الزبائن', en: 'Customer Orders' },
    { id: 'daily-log', icon: 'fileText', ar: 'السجل اليومي', en: 'Daily Log' },
    { id: 'expenses', icon: 'receipt', ar: 'المصاريف والدفعات', en: 'Expenses & Payments' },
    { id: 'reports', icon: 'dollar', ar: 'إدارة الخزائن', en: 'Treasury Management' },
    { id: 'marketing-scene', icon: 'sparkles', ar: 'توليد المشهد التسويقي', en: 'Marketing Scene' },
    { id: 'reviews', icon: 'reviews', ar: 'التقييمات والمراجعات', en: 'Reviews & Ratings' },
    { id: 'coupons', icon: 'dollar', ar: 'الكوبونات', en: 'Coupons' },
    { id: 'messages', icon: 'messages', ar: 'الرسائل', en: 'Messages' },
  ],
  admin: [
    { id: 'home', icon: 'dashboard', ar: 'الرئيسية', en: 'Home' },
    { id: 'users', icon: 'users', ar: 'إدارة المستخدمين', en: 'User Management' },
    { id: 'stores', icon: 'store', ar: 'إدارة المتاجر', en: 'Stores Management' },
    { id: 'products', icon: 'products', ar: 'إدارة المنتجات', en: 'Products Management' },
    { id: 'customer-orders', icon: 'orders', ar: 'طلبات الزبائن', en: 'Customer Orders' },
    { id: 'daily-log', icon: 'fileText', ar: 'السجل اليومي', en: 'Daily Log' },
    { id: 'expenses', icon: 'receipt', ar: 'المصاريف والدفعات', en: 'Expenses & Payments' },
    { id: 'reports', icon: 'dollar', ar: 'إدارة الخزائن', en: 'Treasury Management' },
    { id: 'marketing-scene', icon: 'sparkles', ar: 'توليد المشهد التسويقي', en: 'Marketing Scene' },
    { id: 'reviews', icon: 'reviews', ar: 'التقييمات والمراجعات', en: 'Reviews & Ratings' },
    { id: 'coupons', icon: 'dollar', ar: 'الكوبونات', en: 'Coupons' },
    { id: 'messages', icon: 'messages', ar: 'الرسائل', en: 'Messages' },
  ],
};

/**
 * Management Treasury (5th treasury, exclusive to Stores Manager) disbursement categories (#95).
 * Note field is always available; mandatory when category === 'other'.
 */
export const MANAGEMENT_DISBURSEMENT_CATEGORIES = [
  {
    id: 'salaries',
    ar: 'رواتب ومستحقات الموظفين',
    en: 'Staff Salaries & Dues',
    noteRequired: false,
  },
  {
    id: 'owner_draw',
    ar: 'مسحوبات شخصية / للمالك',
    en: 'Owner / Personal Drawings',
    noteRequired: false,
  },
  {
    id: 'general_admin',
    ar: 'مصاريف إدارة عامة',
    en: 'General Admin Expenses',
    noteRequired: false,
  },
  {
    id: 'other',
    ar: 'أخرى',
    en: 'Other',
    noteRequired: true,
  },
];

export const ADMIN_MOVEMENT_META = {
  treasury_withdrawal: {
    ar: 'سحب إلى خزينة الإدارة',
    en: 'Withdrawal to Management Treasury',
    tone: 'gold',
  },
  site_cash_funding: {
    ar: 'تحويل عهدة من خزينة الإدارة',
    en: 'Float Transfer from Management Treasury',
    tone: 'info',
  },
  treasury_variance_adjustment: {
    ar: 'تسوية فرق جرد',
    en: 'Treasury Variance Adjustment',
    tone: 'warning',
  },
  movement_reversal: {
    ar: 'عكس حركة',
    en: 'Movement Reversal',
    tone: 'danger',
  },
  disbursement: {
    ar: 'صرف من خزينة الإدارة',
    en: 'Management Disbursement',
    tone: 'warning',
  },
  direct_deposit: {
    ar: 'إيداع نقدي مباشر',
    en: 'Direct Cash Deposit',
    tone: 'success',
  },
};

export function createInitialManagementTreasury() {
  return {
    openingBalance: 1850,
    movements: [
      {
        id: 'MT-0001',
        ref: 'MT-0001',
        time: '10:20',
        seq: 1,
        type: 'disbursement',
        category: 'salaries',
        kind: 'out',
        amount: 450,
        signedAmount: -450,
        siteId: null,
        siteAr: null,
        siteEn: null,
        actorAr: 'أحمد سلّوم',
        actorEn: 'Ahmed Salloum',
        noteAr: 'دفعة رواتب ومستحقات فريق المبيعات',
        noteEn: 'Sales team salaries and dues disbursement',
        reversedByRef: null,
        reversesRef: null,
      },
      {
        id: 'MT-0002',
        ref: 'MT-0002',
        time: '11:40',
        seq: 2,
        type: 'disbursement',
        category: 'general_admin',
        kind: 'out',
        amount: 120,
        signedAmount: -120,
        siteId: null,
        siteAr: null,
        siteEn: null,
        actorAr: 'أحمد سلّوم',
        actorEn: 'Ahmed Salloum',
        noteAr: 'مستلزمات مكتبية واشتراك إنترنت الإدارة',
        noteEn: 'Office supplies and management internet subscription',
        reversedByRef: null,
        reversesRef: null,
      },
    ],
  };
}

/**
 * Only the 4 selling / treasury locations: Online Store + 3 Physical Branches.
 * Central Warehouse is stock-only and excluded from sales/treasury tables and financial audits (#19).
 */
export function createInitialSites() {
  return [
    {
      id: 'online',
      kind: 'online',
      arName: 'المتجر الإلكتروني',
      enName: 'Online Store',
      grossSales: 2450,
      ordersCount: 14,
      directShippingRefunds: 90,
      operatingExpenses: 200,
      branchOnlineRefundsToday: 180,
      settlementsReceivedToday: 0,
      posRefundsPaidAtSite: 0,
      onlineRefundsPaidAtSite: 90,
      refundsPaidAtSite: 90,
      channelRefunds: 90,
      settlementPaymentsToday: [
        {
          id: 'SP-0041',
          ref: 'ST-0041',
          branchId: 'midan',
          branchAr: 'فرع الميدان',
          branchEn: 'Al-Midan Branch',
          time: '12:45',
          amount: 200,
        },
      ],
      treasuryOpening: 3100,
      lastCashCount: {
        amount: 5060,
        calculatedAtCount: 5060,
        time: '13:10',
        byAr: 'رنا الشامي',
        byEn: 'Rana Al-Shami',
      },
      receivableAvailable: 0,
      receivableInTransit: 0,
      receivableVerifying: 0,
      adminMovements: [],
      movements: [
        { id: 'MV-904', time: '10:30', kind: 'out', category: 'expense', amount: 200, ref: 'EXP-118', ar: 'مصاريف الأونلاين اليوم (شركة الشحن والتغليف)', en: 'Online daily expenses (courier and packaging)' },
        { id: 'MV-903', time: '11:15', kind: 'in', category: 'sales', amount: 2110, ref: 'ORD-2026-399..411', ar: 'تحصيل 13 طلب أونلاين (بعد الكوبونات)', en: '13 confirmed online orders (after coupons)' },
        { id: 'MV-902', time: '12:45', kind: 'out', category: 'settlement', amount: 200, ref: 'ST-0041', ar: 'تسديد لفرع الميدان (ST-0041 · بالطريق)', en: 'Settlement paid to Al-Midan Branch (ST-0041 · in transit)' },
        { id: 'MV-905', time: '13:00', kind: 'out', category: 'shipping_refund', amount: 90, ref: 'RET-312', ar: 'إرجاع طلب أونلاين مباشر عبر الشحن', en: 'Direct shipping return refund' },
        { id: 'MV-901', time: '14:20', kind: 'in', category: 'sales', amount: 340, ref: 'ORD-2026-412', ar: 'تحصيل طلب أونلاين مؤكد (3 أصناف)', en: 'Confirmed online order payment (3 items)' },
      ],
    },
    {
      id: 'midan',
      kind: 'branch',
      arName: 'فرع الميدان',
      enName: 'Al-Midan Branch',
      grossSales: 1180,
      ordersCount: 9,
      // Sec 1: Opening 520 + POS 1,180 - Branch Returns 45 - Expenses 215 = 1,440 (Net POS Sales: 1,135)
      // Sec 2: Received from Online +100 - Online Returns Paid -120 = -20
      // Sec 3: 1,440 + (-20) = 1,420 (Inflows +1,280 / Outflows -380)
      settlementsReceivedToday: 100,
      posRefundsPaidAtSite: 45,
      onlineRefundsPaidAtSite: 120,
      operatingExpenses: 215,
      directShippingRefunds: 0,
      branchOnlineRefundsToday: 0,
      channelRefunds: 45,
      refundsPaidAtSite: 165,
      treasuryOpening: 520,
      settlementPaymentsToday: [],
      lastCashCount: {
        amount: 1410,
        calculatedAtCount: 1420,
        time: '13:45',
        byAr: 'كريم الحلبي',
        byEn: 'Kareem Al-Halabi',
      },
      receivableAvailable: 120,
      receivableInTransit: 200,
      receivableVerifying: 0,
      adminMovements: [],
      movements: [
        { id: 'MV-505', time: '10:15', kind: 'in', category: 'sales', amount: 920, ref: 'POS-876..883', ar: '8 فواتير بيع حضوري صباحية', en: '8 morning in-store POS invoices' },
        { id: 'MV-506', time: '10:40', kind: 'in', category: 'settlement', amount: 100, ref: 'ST-0038', ar: 'استلام دفعة تسديد من المتجر الإلكتروني (تُضاف لداخل الخزينة)', en: 'Settlement payment received from Online Store (added to inflows)' },
        { id: 'MV-504', time: '11:30', kind: 'out', category: 'expense', amount: 215, ref: 'VND-044', ar: 'دفعة فاتورة مورّد نحاسيات ومصاريف تشغيل', en: 'Vendor invoice payment and store expenses' },
        { id: 'MV-503', time: '12:05', kind: 'out', category: 'pos_return', amount: 45, ref: 'RET-308', ar: 'مرتجع بيع حضوري للفرع', en: 'In-store branch sale return refund' },
        { id: 'MV-502', time: '13:20', kind: 'out', category: 'online_return', amount: 120, ref: 'RET-310', ar: 'مرتجع طلب أونلاين مدفوع من خزينة الفرع (يثبت مستحقاً على الأونلاين)', en: 'Online return refunded from branch cash (accrues receivable on Online)' },
        { id: 'MV-501', time: '14:10', kind: 'in', category: 'sales', amount: 260, ref: 'POS-884', ar: 'فاتورة بيع حضوري (بعد المفاصلة)', en: 'In-store POS invoice (after bargaining)' },
      ],
    },
    {
      id: 'babtouma',
      kind: 'branch',
      arName: 'فرع باب توما',
      enName: 'Bab Touma Branch',
      grossSales: 890,
      ordersCount: 7,
      // Sec 1: Opening 480 + POS 890 - 0 - 90 = 1,280; Sec 2: +180 - 60 = +120; Sec 3: 1,400
      settlementsReceivedToday: 180,
      posRefundsPaidAtSite: 0,
      onlineRefundsPaidAtSite: 60,
      operatingExpenses: 90,
      directShippingRefunds: 0,
      branchOnlineRefundsToday: 0,
      channelRefunds: 0,
      refundsPaidAtSite: 60,
      treasuryOpening: 480,
      settlementPaymentsToday: [],
      lastCashCount: {
        amount: 1400,
        calculatedAtCount: 1400,
        time: '13:30',
        byAr: 'سامر الحمصي',
        byEn: 'Samer Al-Homsi',
      },
      receivableAvailable: 240,
      receivableInTransit: 0,
      receivableVerifying: 20,
      adminMovements: [],
      movements: [
        { id: 'MV-604', time: '09:50', kind: 'out', category: 'expense', amount: 90, ref: 'EXP-091', ar: 'مصاريف تغليف ومستلزمات عرض', en: 'Packaging and display supplies' },
        { id: 'MV-603', time: '11:00', kind: 'in', category: 'sales', amount: 890, ref: 'POS-511..517', ar: '7 فواتير بيع حضوري (بعد المفاصلة)', en: '7 in-store POS invoices (after bargaining)' },
        { id: 'MV-602', time: '12:20', kind: 'out', category: 'online_return', amount: 60, ref: 'RET-309', ar: 'مرتجع طلب أونلاين مدفوع من الفرع (مستحق على الأونلاين)', en: 'Online return refunded by branch (accrues receivable)' },
        { id: 'MV-601', time: '13:05', kind: 'in', category: 'settlement', amount: 180, ref: 'ST-0039', ar: 'استلام جزئي لدفعة تسديد من المتجر الإلكتروني (180 $ من 200 $ · فرق 20 $ قيد التحقق)', en: 'Partial settlement received from Online Store ($180 of $200 · $20 verifying)' },
      ],
    },
    {
      id: 'hamra',
      kind: 'branch',
      arName: 'فرع الحمراء',
      enName: 'Al-Hamra Branch',
      grossSales: 640,
      ordersCount: 5,
      // Sec 1: Opening 350 + POS 640 - 0 - 80 = 910; Sec 2: 0; Sec 3: 910
      settlementsReceivedToday: 0,
      posRefundsPaidAtSite: 0,
      onlineRefundsPaidAtSite: 0,
      operatingExpenses: 80,
      directShippingRefunds: 0,
      branchOnlineRefundsToday: 0,
      channelRefunds: 0,
      refundsPaidAtSite: 0,
      treasuryOpening: 350,
      settlementPaymentsToday: [],
      lastCashCount: {
        amount: 910,
        calculatedAtCount: 910,
        time: '13:00',
        byAr: 'ليلى الدمشقي',
        byEn: 'Layla Al-Dimashqi',
      },
      receivableAvailable: 60,
      receivableInTransit: 0,
      receivableVerifying: 0,
      adminMovements: [],
      movements: [
        { id: 'MV-702', time: '10:10', kind: 'out', category: 'expense', amount: 80, ref: 'EXP-077', ar: 'صيانة إضاءة واجهة الفرع', en: 'Storefront lighting maintenance' },
        { id: 'MV-701', time: '12:40', kind: 'in', category: 'sales', amount: 640, ref: 'POS-204..208', ar: '5 فواتير بيع حضوري', en: '5 in-store POS invoices' },
      ],
    },
  ];
}

export function createInitialTasks() {
  return [
    // ── BRANCH MANAGER TASKS (Al-Midan) ────────────────────────────────
    {
      id: 'br-st-0041',
      role: 'branch',
      siteId: 'midan',
      category: 'settlement',
      priority: 'high',
      status: 'open',
      ref: 'ST-0041',
      time: '12:45',
      amount: 200,
      sentAmount: 200,
      ar: {
        typeLabel: 'دفعة بانتظار الاستلام',
        title: 'عدّ واستلام دفعة تسديد من الأونلاين',
        subtitle: 'مرسلة بقيمة 200 $ من رنا الشامي لتسديد جزء من مستحق فرع الميدان (320 $)',
        counterparty: 'المتجر الإلكتروني',
        cta: 'عدّ وتأكيد الاستلام',
        destination: 'التقارير والإحصائيات · مستحقات الأونلاين',
      },
      en: {
        typeLabel: 'Settlement Awaiting Receipt',
        title: 'Count & confirm settlement from Online',
        subtitle: '$200 dispatched by Rana Al-Shami toward Al-Midan receivable ($320)',
        counterparty: 'Online Store',
        cta: 'Count & Confirm',
        destination: 'Reports & Analytics · Online Receivables',
      },
    },
    {
      id: 'br-tr-0208',
      role: 'branch',
      siteId: 'midan',
      category: 'transfer',
      priority: 'normal',
      status: 'open',
      ref: 'TR-0208',
      time: '13:15',
      qty: 2,
      ar: {
        typeLabel: 'تحويل بانتظار الإرسال',
        title: 'صندوق موزاييك يدوي (DA-518)',
        subtitle: 'الكمية: 2 قطعة · الوجهة: فرع باب توما · بانتظار تأكيد الإرسال',
        counterparty: 'إلى فرع باب توما',
        cta: 'تأكيد الإرسال',
        destination: 'إدارة المنتجات · التحويلات',
      },
      en: {
        typeLabel: 'Transfer Awaiting Dispatch',
        title: 'Handmade Mosaic Box (DA-518)',
        subtitle: 'Qty: 2 units · Destination: Bab Touma Branch · Awaiting sender confirmation',
        counterparty: 'To Bab Touma Branch',
        cta: 'Confirm Dispatch',
        destination: 'Products Management · Transfers',
      },
    },
    {
      id: 'br-ord-419',
      role: 'branch',
      siteId: 'midan',
      category: 'fulfillment',
      priority: 'high',
      status: 'open',
      ref: 'ORD-2026-419',
      time: '13:50',
      qty: 1,
      ar: {
        typeLabel: 'تجهيز للأونلاين',
        title: 'مزهرية زجاج منفوخ (DA-412)',
        subtitle: 'الكمية: 1 قطعة محجوزة من مخزون الفرع · بانتظار التسليم للأونلاين',
        counterparty: 'طلب زبون أونلاين',
        cta: 'تأكيد التسليم',
        destination: 'طلبات التجهيز',
      },
      en: {
        typeLabel: 'Online Allocation Handoff',
        title: 'Blown Glass Vase (DA-412)',
        subtitle: 'Qty: 1 unit reserved from branch stock · Awaiting handoff to Online',
        counterparty: 'Online Customer Order',
        cta: 'Confirm Handoff',
        destination: 'Fulfillment Tasks',
      },
    },
    {
      id: 'br-tr-0205',
      role: 'branch',
      siteId: 'midan',
      category: 'transfer',
      priority: 'normal',
      status: 'open',
      ref: 'TR-0205',
      time: '11:45',
      qty: 4,
      sentQty: 4,
      ar: {
        typeLabel: 'تحويل وارد للعدّ',
        title: 'إبريق نحاس منقوش (DA-318)',
        subtitle: 'الكمية المرسلة: 4 قطع من المستودع المركزي · بانتظار العدّ وتأكيد الاستلام',
        counterparty: 'من المستودع المركزي',
        cta: 'عدّ واستلام',
        destination: 'إدارة المنتجات · التحويلات',
      },
      en: {
        typeLabel: 'Incoming Transfer to Count',
        title: 'Engraved Brass Pitcher (DA-318)',
        subtitle: 'Sent: 4 units from Central Warehouse · Awaiting count & receipt confirmation',
        counterparty: 'From Central Warehouse',
        cta: 'Count & Receive',
        destination: 'Products Management · Transfers',
      },
    },

    // ── ONLINE MANAGER TASKS ───────────────────────────────────────────
    {
      id: 'on-inc-417',
      role: 'online',
      siteId: 'online',
      category: 'incoming',
      priority: 'high',
      status: 'open',
      ref: 'ORD-2026-417',
      time: '13:40',
      qty: 2,
      sentQty: 2,
      ar: {
        typeLabel: 'قطع واردة للعدّ',
        title: 'صينية نحاس دمشقي (DA-211)',
        subtitle: 'الكمية: 2 قطعة مرسلة من فرع الميدان · بانتظار العدّ وتأكيد الاستلام',
        counterparty: 'من فرع الميدان',
        cta: 'عدّ وتأكيد الاستلام',
        destination: 'طلبات الزبائن · الطلبات',
      },
      en: {
        typeLabel: 'Incoming Items to Count',
        title: 'Damascene Brass Tray (DA-211)',
        subtitle: 'Qty: 2 units sent from Al-Midan Branch · Awaiting count & receipt',
        counterparty: 'From Al-Midan Branch',
        cta: 'Count & Confirm',
        destination: 'Customer Orders · Orders',
      },
    },
    {
      id: 'on-ship-412',
      role: 'online',
      siteId: 'online',
      category: 'shipping',
      priority: 'high',
      status: 'open',
      ref: 'ORD-2026-412',
      time: '14:05',
      amount: 340,
      qty: 3,
      ar: {
        typeLabel: 'جاهز للشحن',
        title: 'طلب زبون مكتمل التجميع · دمشق (المالكي)',
        subtitle: '3 أصناف مستلمة بالكامل · قيمة الطلب 340 $ · جاهز لتأكيد الشحن',
        counterparty: 'سارة العظم',
        cta: 'تأكيد الشحن',
        destination: 'طلبات الزبائن · الطلبات',
      },
      en: {
        typeLabel: 'Ready to Ship',
        title: 'Assembled Customer Order · Damascus (Al-Malki)',
        subtitle: '3 items fully received · Order total $340 · Ready to dispatch',
        counterparty: 'Sara Al-Azm',
        cta: 'Confirm Shipment',
        destination: 'Customer Orders · Orders',
      },
    },
    {
      id: 'on-ship-415',
      role: 'online',
      siteId: 'online',
      category: 'shipping',
      priority: 'normal',
      status: 'open',
      ref: 'ORD-2026-415',
      time: '12:55',
      amount: 125,
      qty: 1,
      ar: {
        typeLabel: 'جاهز للشحن',
        title: 'طلب زبون مكتمل التجميع · حلب',
        subtitle: '1 صنف من مخزون الأونلاين · قيمة الطلب 125 $ · جاهز لتأكيد الشحن',
        counterparty: 'مازن نجار',
        cta: 'تأكيد الشحن',
        destination: 'طلبات الزبائن · الطلبات',
      },
      en: {
        typeLabel: 'Ready to Ship',
        title: 'Assembled Customer Order · Aleppo',
        subtitle: '1 item from Online stock · Order total $125 · Ready to dispatch',
        counterparty: 'Mazen Najjar',
        cta: 'Confirm Shipment',
        destination: 'Customer Orders · Orders',
      },
    },
    {
      id: 'on-req-1042',
      role: 'online',
      siteId: 'online',
      category: 'review',
      priority: 'normal',
      status: 'open',
      ref: 'REQ-1042',
      time: '11:20',
      ar: {
        typeLabel: 'مراجعة طلب منتج',
        title: 'طلب تعديل بطاقة منتج · صندوق موزاييك يدوي',
        subtitle: 'مقترح تحديث السعر والوصف من فرع باب توما (إضافة/تعديل فقط ضمن صلاحية الأونلاين)',
        counterparty: 'فرع باب توما',
        cta: 'مراجعة الطلب',
        destination: 'إدارة المنتجات · مراجعة الطلبات',
      },
      en: {
        typeLabel: 'Product Request Review',
        title: 'Product Edit Request · Handmade Mosaic Box',
        subtitle: 'Proposed price & description update from Bab Touma (Add/Edit within Online scope)',
        counterparty: 'Bab Touma Branch',
        cta: 'Review Request',
        destination: 'Products Management · Review Requests',
      },
    },
    {
      id: 'on-set-bab',
      role: 'online',
      siteId: 'babtouma',
      category: 'settlement',
      priority: 'normal',
      status: 'open',
      ref: 'SET-BAB',
      time: '10:40',
      amount: 240,
      targetSiteId: 'babtouma',
      ar: {
        typeLabel: 'تسديد مستحق فرع',
        title: 'مستحق متاح للتسديد لفرع باب توما',
        subtitle: 'المتاح للتسديد 240 $ (يُستثنى 20 $ قيد التحقق على الدفعة ST-0039) · يُخصم من الخزينة عند الدفع فقط',
        counterparty: 'فرع باب توما',
        cta: 'إرسال دفعة تسديد',
        destination: 'التقارير والإحصائيات · مستحقات الفروع',
      },
      en: {
        typeLabel: 'Branch Settlement Due',
        title: 'Available receivable for Bab Touma Branch',
        subtitle: '$240 available to settle (excludes $20 under verification on ST-0039) · Deducts on payment only',
        counterparty: 'Bab Touma Branch',
        cta: 'Send Settlement',
        destination: 'Reports & Analytics · Branch Receivables',
      },
    },

    // ── STORES MANAGER / ADMIN TASKS (Interventions first!) ────────────
    {
      id: 'ad-tr-0198',
      role: 'admin',
      siteId: 'babtouma',
      category: 'intervention',
      subType: 'transfer_shortage',
      priority: 'urgent',
      status: 'open',
      ref: 'TR-0198',
      time: '13:55',
      qty: 1,
      ar: {
        typeLabel: 'فرق تحويل مفتوح',
        title: 'نقص قطعة في تحويل صينية نحاس دمشقي (DA-211)',
        subtitle: 'الميدان ← باب توما · المرسل 4 قطع والمستلم 3 قطع · قطعة واحدة محجوزة قيد التحقق',
        counterparty: 'الميدان · باب توما',
        cta: 'مراجعة الفرق',
        destination: 'إدارة المنتجات · التحويلات',
      },
      en: {
        typeLabel: 'Open Transfer Shortage',
        title: '1-unit shortage on Damascene Brass Tray (DA-211)',
        subtitle: 'Al-Midan → Bab Touma · Sent 4, received 3 · 1 unit held under verification',
        counterparty: 'Al-Midan · Bab Touma',
        cta: 'Review Shortage',
        destination: 'Products Management · Transfers',
      },
    },
    {
      id: 'ad-st-0039',
      role: 'admin',
      siteId: 'babtouma',
      category: 'intervention',
      subType: 'settlement_shortfall',
      priority: 'urgent',
      status: 'open',
      ref: 'ST-0039',
      time: '13:05',
      amount: 20,
      targetSiteId: 'babtouma',
      ar: {
        typeLabel: 'نقص دفعة تسديد',
        title: 'فرق 20 $ قيد التحقق في دفعة فرع باب توما',
        subtitle: 'أرسل الأونلاين 200 $ وعدّ سامر الحمصي 180 $ · لا يمكن إعادة إرسال الـ 20 $ قبل قرار التحقق',
        counterparty: 'الأونلاين · باب توما',
        cta: 'تثبيت نتيجة التحقق',
        destination: 'التقارير والإحصائيات · مستحقات الفروع',
      },
      en: {
        typeLabel: 'Settlement Shortfall',
        title: '$20 under verification on Bab Touma settlement',
        subtitle: 'Online sent $200, Samer Al-Homsi counted $180 · $20 locked until verification result',
        counterparty: 'Online · Bab Touma',
        cta: 'Record Verification',
        destination: 'Reports & Analytics · Branch Receivables',
      },
    },
    {
      id: 'ad-cc-0114',
      role: 'admin',
      siteId: 'midan',
      category: 'intervention',
      subType: 'cash_count',
      priority: 'urgent',
      status: 'open',
      ref: 'CC-0114',
      time: '13:45',
      amount: -10,
      targetSiteId: 'midan',
      ar: {
        typeLabel: 'فرق عدّ خزينة',
        title: 'نقص 10 $ في العدّ الفعلي لخزينة فرع الميدان',
        subtitle: 'الرصيد المحسوب 1,420 $ · المعدود فعلياً 1,410 $ · سجّله كريم الحلبي الساعة 13:45',
        counterparty: 'فرع الميدان',
        cta: 'تدقيق كشف الخزينة',
        destination: 'إدارة الخزائن · الخزينة',
      },
      en: {
        typeLabel: 'Cash Count Discrepancy',
        title: '$10 shortage in Al-Midan physical cash count',
        subtitle: 'Calculated $1,420 · Counted $1,410 · Recorded by Kareem Al-Halabi at 13:45',
        counterparty: 'Al-Midan Branch',
        cta: 'Audit Treasury Ledger',
        destination: 'Treasury Management · Treasury',
      },
    },
    {
      id: 'ad-rst-0088',
      role: 'admin',
      siteId: 'hamra',
      category: 'operations',
      subType: 'restock_request',
      priority: 'normal',
      status: 'open',
      ref: 'RST-0088',
      time: '12:10',
      qty: 3,
      ar: {
        typeLabel: 'طلب تعبئة مخزون',
        title: 'طلب تعبئة 3 أصناف لفرع الحمراء',
        subtitle: 'يتضمن صنفاً نافداً (مصباح نحاسي مفرّغ) وصنفين بمخزون منخفض',
        counterparty: 'فرع الحمراء',
        cta: 'مراجعة ومقارنة الفروع',
        destination: 'إدارة المنتجات · مراجعة الطلبات',
      },
      en: {
        typeLabel: 'Restock Request',
        title: '3-item restock request from Al-Hamra Branch',
        subtitle: 'Includes 1 out-of-stock item (Pierced Brass Lamp) and 2 low-stock items',
        counterparty: 'Al-Hamra Branch',
        cta: 'Review & Compare',
        destination: 'Products Management · Review Requests',
      },
    },
    {
      id: 'ad-wh-0052',
      role: 'admin',
      siteId: 'online',
      category: 'operations',
      subType: 'warehouse_handoff',
      priority: 'normal',
      status: 'open',
      ref: 'WH-0052',
      time: '11:30',
      qty: 2,
      ar: {
        typeLabel: 'حصة مستودع للتجهيز',
        title: 'تجهيز حصة المستودع لطلب أونلاين ORD-2026-421',
        subtitle: '2 قطعة من حصة المستودع المعتمدة · بانتظار التسليم للأونلاين',
        counterparty: 'حصة المستودع للأونلاين',
        cta: 'تأكيد التسليم',
        destination: 'طلبات الزبائن · تجهيز المستودع',
      },
      en: {
        typeLabel: 'Warehouse Fulfillment',
        title: 'Prepare warehouse share for online order ORD-2026-421',
        subtitle: '2 units from approved warehouse allowance · Awaiting handoff to Online',
        counterparty: 'Warehouse Share for Online',
        cta: 'Confirm Handoff',
        destination: 'Customer Orders · Warehouse Fulfillment',
      },
    },
  ];
}

export const ROLE_NOTIFICATIONS = {
  branch: [
    {
      id: 'n-b-1',
      time: '12:45',
      unread: true,
      tone: 'warning',
      taskId: 'br-st-0041',
      ar: 'أرسل المتجر الإلكتروني دفعة تسديد ST-0041 بقيمة 200 $ إلى فرع الميدان وبانتظار عدّك وتأكيد الاستلام.',
      en: 'Online Store dispatched settlement ST-0041 ($200) to Al-Midan Branch awaiting your count and receipt.',
    },
    {
      id: 'n-b-2',
      time: '13:50',
      unread: true,
      tone: 'info',
      taskId: 'br-ord-419',
      ar: 'حُجزت قطعة واحدة من «مزهرية زجاج منفوخ» للطلب ORD-2026-419 وبانتظار التسليم للأونلاين.',
      en: '1 unit of Blown Glass Vase reserved for order ORD-2026-419 awaiting handoff to Online.',
    },
    {
      id: 'n-b-3',
      time: '11:45',
      unread: false,
      tone: 'neutral',
      taskId: 'br-tr-0205',
      ar: 'أكّد المستودع المركزي إرسال التحويل TR-0205 (4 قطع إبريق نحاس منقوش).',
      en: 'Central Warehouse confirmed dispatch of transfer TR-0205 (4 engraved brass pitchers).',
    },
  ],
  online: [
    {
      id: 'n-o-1',
      time: '13:05',
      unread: true,
      tone: 'warning',
      taskId: 'on-set-bab',
      ar: 'أكّد سامر الحمصي (فرع باب توما) استلام 180 $ من أصل 200 $ على الدفعة ST-0039 (فرق 20 $ قيد التحقق).',
      en: 'Samer Al-Homsi (Bab Touma) confirmed receiving $180 of $200 on ST-0039 ($20 under verification).',
    },
    {
      id: 'n-o-2',
      time: '13:40',
      unread: true,
      tone: 'info',
      taskId: 'on-inc-417',
      ar: 'أرسل فرع الميدان قطعتين للطلب ORD-2026-417 بانتظار العدّ وتأكيد الاستلام.',
      en: 'Al-Midan Branch sent 2 items for order ORD-2026-417 awaiting count and receipt.',
    },
    {
      id: 'n-o-3',
      time: '14:05',
      unread: false,
      tone: 'success',
      taskId: 'on-ship-412',
      ar: 'اكتمل تجميع الطلب ORD-2026-412 (3 أصناف) وأصبح جاهزاً للشحن.',
      en: 'Order ORD-2026-412 (3 items) is fully assembled and ready to ship.',
    },
  ],
  admin: [
    {
      id: 'n-a-1',
      time: '13:55',
      unread: true,
      tone: 'danger',
      taskId: 'ad-tr-0198',
      ar: 'فرق تحويل مفتوح TR-0198: أرسل فرع الميدان 4 قطع واستلم فرع باب توما 3 قطع (فرق قطعة واحدة).',
      en: 'Open transfer shortage TR-0198: Al-Midan sent 4 units, Bab Touma received 3 (1 unit short).',
    },
    {
      id: 'n-a-2',
      time: '13:45',
      unread: true,
      tone: 'danger',
      taskId: 'ad-cc-0114',
      ar: 'فرق عدّ خزينة في فرع الميدان: المحسوب 1,420 $ والمعدود 1,410 $ (نقص 10 $ · سجّله كريم الحلبي).',
      en: 'Cash count discrepancy at Al-Midan: calculated $1,420 vs counted $1,410 ($10 short · Kareem Al-Halabi).',
    },
    {
      id: 'n-a-3',
      time: '13:05',
      unread: true,
      tone: 'warning',
      taskId: 'ad-st-0039',
      ar: 'اختلاف في دفعة تسديد ST-0039 لفرع باب توما: المرسل 200 $ والمستلم 180 $ (20 $ قيد التحقق).',
      en: 'Settlement mismatch on ST-0039 for Bab Touma: $200 sent vs $180 received ($20 under verification).',
    },
  ],
};

export function createInitialNotifications() {
  return {
    branch: ROLE_NOTIFICATIONS.branch.map((n) => ({ ...n })),
    online: ROLE_NOTIFICATIONS.online.map((n) => ({ ...n })),
    admin: ROLE_NOTIFICATIONS.admin.map((n) => ({ ...n })),
  };
}

/**
 * Format currency using unified Western numerals 0-9 only (Issue #57 #7189786741).
 */
export function fmtMoney(value, lang = 'ar') {
  const num = Number(value) || 0;
  const sign = num < 0 ? '-' : '';
  const absFormatted = Math.abs(num).toLocaleString('en-US');
  return lang === 'en' ? `${sign}$${absFormatted}` : `${sign}${absFormatted} $`;
}

export function fmtSignedMoney(value, lang = 'ar') {
  const num = Number(value) || 0;
  if (num > 0) return `+${fmtMoney(num, lang)}`;
  return fmtMoney(num, lang);
}

export function fmtNum(value) {
  return (Number(value) || 0).toLocaleString('en-US');
}

/**
 * Compute Management Treasury (5th treasury, exclusive to Stores Manager) totals and category summary.
 */
export function calcManagementTreasury(mgmt) {
  const opening = mgmt?.openingBalance || 0;
  const movements = mgmt?.movements || [];
  const orderedMovements = [...movements].sort(
    (a, b) => String(a.time || '').localeCompare(String(b.time || '')) || ((a.seq || 0) - (b.seq || 0)),
  );

  const byCategory = Object.fromEntries(
    MANAGEMENT_DISBURSEMENT_CATEGORIES.map((c) => [c.id, 0]),
  );

  let totalIn = 0;
  let totalOut = 0;
  let withdrawalsIn = 0;
  let directDepositsIn = 0;
  let fundingsOut = 0;
  let disbursementsOut = 0;

  for (const mv of movements) {
    const signed = Number(mv.signedAmount) || 0;
    if (signed >= 0) totalIn += signed;
    else totalOut += Math.abs(signed);

    if (mv.type === 'treasury_withdrawal') {
      withdrawalsIn += mv.amount || 0;
    } else if (mv.type === 'direct_deposit') {
      directDepositsIn += mv.amount || 0;
    } else if (mv.type === 'site_cash_funding') {
      fundingsOut += mv.amount || 0;
    } else if (mv.type === 'disbursement') {
      disbursementsOut += mv.amount || 0;
      if (mv.category && Object.prototype.hasOwnProperty.call(byCategory, mv.category)) {
        byCategory[mv.category] += mv.amount || 0;
      }
    } else if (mv.type === 'movement_reversal') {
      if (mv.targetType === 'treasury_withdrawal') {
        withdrawalsIn += signed;
      } else if (mv.targetType === 'direct_deposit') {
        directDepositsIn += signed;
      } else if (mv.targetType === 'site_cash_funding') {
        fundingsOut -= signed;
      } else if (mv.targetType === 'disbursement') {
        disbursementsOut -= signed;
        if (mv.category && Object.prototype.hasOwnProperty.call(byCategory, mv.category)) {
          byCategory[mv.category] -= signed;
        }
      }
    }
  }

  const balance = opening + movements.reduce((sum, mv) => sum + (Number(mv.signedAmount) || 0), 0);

  return {
    opening,
    balance,
    totalIn,
    totalOut,
    withdrawalsIn,
    directDepositsIn,
    fundingsOut,
    disbursementsOut,
    byCategory,
    orderedMovements,
  };
}

/**
 * Clean 3-section Branch accounting model (Owner Review #19 — zero repeated numbers)
 * plus conditional Management Treasury movements section (#95):
 * - Section 1: Branch daily accounts = Opening + POS Sales - In-Store Returns - Expenses = branchSubtotalBeforeOnline
 * - Section 2: Online movements with branch today = Received from Online - Online Returns Paid by Branch = netOnlineImpact
 * - Conditional Section (only when adminMovements.length > 0): Management Treasury movements today = netAdminImpact
 * - Section 3: Final Calculated Branch Treasury = branchSubtotalBeforeOnline + netOnlineImpact + netAdminImpact
 */
export function calcBranchAccounting(site) {
  const opening = site.treasuryOpening || 0;
  const posSales = site.grossSales || 0;
  const posReturns = site.posRefundsPaidAtSite || 0;
  const expenses = site.operatingExpenses || 0;
  const netPosSales = posSales - posReturns;
  const branchSubtotalBeforeOnline = opening + posSales - posReturns - expenses;

  const onlineSettlementsReceived = site.settlementsReceivedToday || 0;
  const onlineReturnsPaid = site.onlineRefundsPaidAtSite || 0;
  const netOnlineImpact = onlineSettlementsReceived - onlineReturnsPaid;

  const adminMovements = site.adminMovements || [];
  const hasAdminMovements = adminMovements.length > 0;
  const netAdminImpact = adminMovements.reduce((sum, mv) => sum + (Number(mv.signedAmount) || 0), 0);
  const adminInflows = adminMovements.reduce(
    (sum, mv) => sum + ((Number(mv.signedAmount) || 0) > 0 ? Number(mv.signedAmount) : 0),
    0,
  );
  const adminOutflows = adminMovements.reduce(
    (sum, mv) => sum + ((Number(mv.signedAmount) || 0) < 0 ? Math.abs(Number(mv.signedAmount)) : 0),
    0,
  );

  const totalInflows = posSales + onlineSettlementsReceived + adminInflows;
  const totalOutflows = posReturns + onlineReturnsPaid + expenses + adminOutflows;
  const calculatedTreasury = branchSubtotalBeforeOnline + netOnlineImpact + netAdminImpact;

  return {
    opening,
    posSales,
    posReturns,
    expenses,
    netPosSales,
    branchSubtotalBeforeOnline,
    onlineSettlementsReceived,
    onlineReturnsPaid,
    netOnlineImpact,
    adminMovements,
    hasAdminMovements,
    netAdminImpact,
    adminInflows,
    adminOutflows,
    totalInflows,
    totalOutflows,
    calculatedTreasury,
  };
}

/**
 * Locked Online Store 3-section accounting model (Approved in Owner Review #17/#19)
 * plus conditional Management Treasury movements section (#95).
 */
export function calcOnlineAccounting(onlineSite, physicalBranches = []) {
  const opening = onlineSite.treasuryOpening || 0;
  const grossSales = onlineSite.grossSales || 0;
  const directShippingRefunds = onlineSite.directShippingRefunds || 0;
  const expenses = onlineSite.operatingExpenses || 0;
  const directDailyNetSales = grossSales - directShippingRefunds;
  const dailySubtotalBeforeBranches = opening + grossSales - directShippingRefunds - expenses;

  const settlementPaymentsToday = onlineSite.settlementPaymentsToday || [];
  const paidToBranchesToday = settlementPaymentsToday.reduce((sum, p) => sum + (p.amount || 0), 0);

  const adminMovements = onlineSite.adminMovements || [];
  const hasAdminMovements = adminMovements.length > 0;
  const netAdminImpact = adminMovements.reduce((sum, mv) => sum + (Number(mv.signedAmount) || 0), 0);

  const branchRefundsToday = onlineSite.branchOnlineRefundsToday || 0;
  const recAvailable = physicalBranches.reduce((sum, b) => sum + (b.receivableAvailable || 0), 0);
  const recInTransit = physicalBranches.reduce((sum, b) => sum + (b.receivableInTransit || 0), 0);
  const recVerifying = physicalBranches.reduce((sum, b) => sum + (b.receivableVerifying || 0), 0);
  const recTotal = recAvailable + recInTransit + recVerifying;

  const finalCalculatedTreasury = dailySubtotalBeforeBranches - paidToBranchesToday + netAdminImpact;

  return {
    opening,
    grossSales,
    directShippingRefunds,
    expenses,
    directDailyNetSales,
    dailySubtotalBeforeBranches,
    settlementPaymentsToday,
    paidToBranchesToday,
    adminMovements,
    hasAdminMovements,
    netAdminImpact,
    branchRefundsToday,
    recAvailable,
    recInTransit,
    recVerifying,
    recTotal,
    finalCalculatedTreasury,
  };
}

export function calcTreasury(site) {
  if (site.kind === 'online') {
    const paid = (site.settlementPaymentsToday || []).reduce((sum, p) => sum + (p.amount || 0), 0);
    const adminNet = (site.adminMovements || []).reduce((sum, mv) => sum + (Number(mv.signedAmount) || 0), 0);
    return (site.treasuryOpening || 0)
      + (site.grossSales || 0)
      - (site.directShippingRefunds || 0)
      - (site.operatingExpenses || 0)
      - paid
      + adminNet;
  }
  if (site.kind === 'branch') {
    return calcBranchAccounting(site).calculatedTreasury;
  }
  return 0;
}

export function calcReceivableTotal(site) {
  return (site.receivableAvailable || 0) + (site.receivableInTransit || 0) + (site.receivableVerifying || 0);
}

/**
 * Dynamically compares latest physical cash count against the CURRENT calculated treasury balance.
 */
export function getCashCountStatus(site, lang = 'ar') {
  if (!site.lastCashCount) {
    return {
      state: 'none',
      tone: 'neutral',
      pill: lang === 'en' ? 'No count' : 'بلا عدّ',
      detail: lang === 'en' ? 'No physical cash count recorded.' : 'لا يوجد عدّ فعلي مسجّل.',
      currentDiff: 0,
      hasAlert: false,
    };
  }
  const currentCalculated = calcTreasury(site);
  const counted = site.lastCashCount.amount;
  const calculatedAtCount = site.lastCashCount.calculatedAtCount;
  const currentDiff = counted - currentCalculated;
  const balanceChangedSinceCount = currentCalculated !== calculatedAtCount;

  if (balanceChangedSinceCount) {
    return {
      state: 'stale',
      tone: 'warning',
      currentDiff,
      hasAlert: true,
      pill: lang === 'en'
        ? `Changed (${fmtSignedMoney(currentDiff, 'en')})`
        : `تغيّر الرصيد (${fmtSignedMoney(currentDiff, 'ar')})`,
      detail: lang === 'en'
        ? `Counted ${fmtMoney(counted, 'en')} at ${site.lastCashCount.time} · Balance later changed to ${fmtMoney(currentCalculated, 'en')} (current diff ${fmtSignedMoney(currentDiff, 'en')})`
        : `عُدّ ${fmtMoney(counted, 'ar')} الساعة ${site.lastCashCount.time} · تغيّر الرصيد بعد العدّ إلى ${fmtMoney(currentCalculated, 'ar')} (فرق حالي ${fmtSignedMoney(currentDiff, 'ar')})`,
    };
  }

  if (currentDiff === 0) {
    return {
      state: 'matched',
      tone: 'success',
      currentDiff: 0,
      hasAlert: false,
      pill: lang === 'en' ? 'Matched' : 'مطابق',
      detail: lang === 'en'
        ? `${fmtMoney(counted, 'en')} (Matched at ${site.lastCashCount.time})`
        : `${fmtMoney(counted, 'ar')} (مطابق · ${site.lastCashCount.time})`,
    };
  }

  return {
    state: 'mismatch',
    tone: 'danger',
    currentDiff,
    hasAlert: true,
    pill: lang === 'en'
      ? `Diff ${fmtSignedMoney(currentDiff, 'en')}`
      : `فرق ${fmtSignedMoney(currentDiff, 'ar')}`,
    detail: lang === 'en'
      ? `${fmtMoney(counted, 'en')} (${fmtSignedMoney(currentDiff, 'en')} vs calculated ${fmtMoney(currentCalculated, 'en')})`
      : `${fmtMoney(counted, 'ar')} (فرق ${fmtSignedMoney(currentDiff, 'ar')} عن المحسوب ${fmtMoney(currentCalculated, 'ar')})`,
  };
}
