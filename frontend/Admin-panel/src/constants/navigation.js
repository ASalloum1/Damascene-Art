import {
  LayoutDashboard,
  Users,
  Store,
  Package,
  ShoppingCart,
  ClipboardList,
  ReceiptText,
  BarChart2,
  Sparkles,
  Star,
  TicketPercent,
  MessageSquare,
  WalletCards,
  PackagePlus,
} from 'lucide-react';

// Approved 12-item sidebar for Admin (Stores Manager) per #59 / #62 / #104,
// plus the standalone Treasury Management item approved in #99 (owner decision, 2026-12-06).
// Notifications (popover) and Profile / Sign out (account menu) live in the header.
export const NAV_ITEMS = [
  { id: 'dashboard', slug: '', label: 'الرئيسية', labelEn: 'Home', icon: LayoutDashboard },
  { id: 'users', slug: 'users', label: 'إدارة المستخدمين', labelEn: 'Users', icon: Users },
  { id: 'stores', slug: 'stores', label: 'إدارة المتاجر', labelEn: 'Stores', icon: Store },
  { id: 'products', slug: 'products', label: 'إدارة المنتجات', labelEn: 'Products', icon: Package },
  { id: 'orders', slug: 'orders', label: 'طلبات الزبائن', labelEn: 'Customer Orders', icon: ShoppingCart },
  { id: 'daily-log', slug: 'daily-log', label: 'السجل اليومي', labelEn: 'Daily Log', icon: ClipboardList },
  { id: 'expenses-vendors', slug: 'expenses-vendors', label: 'المصاريف والدفعات', labelEn: 'Expenses & Payments', icon: ReceiptText },
  { id: 'reports', slug: 'reports', label: 'التقارير والإحصائيات', labelEn: 'Reports & Statistics', icon: BarChart2 },
  { id: 'treasury-management', slug: 'treasury-management', label: 'إدارة الخزائن', labelEn: 'Treasury Management', icon: WalletCards },
  { id: 'marketing-scene', slug: 'marketing-scene', label: 'توليد المشهد التسويقي', labelEn: 'Marketing Scene', icon: Sparkles },
  { id: 'reviews', slug: 'reviews', label: 'التقييمات والمراجعات', labelEn: 'Reviews & Ratings', icon: Star },
  { id: 'coupons', slug: 'coupons', label: 'الكوبونات', labelEn: 'Coupons', icon: TicketPercent },
  { id: 'messages', slug: 'messages', label: 'الرسائل', labelEn: 'Messages', icon: MessageSquare, badge: 'messages' },
];

// PROTOTYPE ONLY (#244): the requests page's sidebar item (admin only). The Sidebar shows
// it, after «طلبات الزبائن», only while the prototype is open in this browser tab.
export const PROTOTYPE_REQUESTS_NAV_ITEM = {
  id: 'special-requests',
  slug: 'special-requests',
  label: 'الطلبات المخصصة والجملة',
  labelEn: 'Custom & Wholesale',
  icon: PackagePlus,
};

export const ADMIN_ROUTES = [
  { id: 'dashboard', slug: '', roles: ['admin'], labels: { ar: 'الرئيسية', en: 'Home' } },
  { id: 'users', slug: 'users', roles: ['admin'], labels: { ar: 'إدارة المستخدمين', en: 'Users' } },
  { id: 'stores', slug: 'stores', roles: ['admin'], labels: { ar: 'إدارة المتاجر', en: 'Stores' } },
  {
    id: 'products',
    slug: 'products',
    roles: ['admin'],
    labels: { ar: 'إدارة المنتجات', en: 'Products' },
    defaultTab: 'catalog',
    tabsByRole: { admin: ['catalog', 'warehouse', 'transfers', 'requests'] },
  },
  {
    id: 'orders',
    slug: 'orders',
    roles: ['admin'],
    labels: { ar: 'طلبات الزبائن', en: 'Customer Orders' },
    defaultTab: 'fulfillment',
    tabsByRole: { admin: ['fulfillment', 'all-orders'] },
  },
  { id: 'daily-log', slug: 'daily-log', roles: ['admin'], labels: { ar: 'السجل اليومي', en: 'Daily Log' } },
  { id: 'expenses-vendors', slug: 'expenses-vendors', roles: ['admin'], labels: { ar: 'المصاريف والدفعات', en: 'Expenses & Payments' } },
  {
    id: 'reports',
    slug: 'reports',
    roles: ['admin'],
    labels: { ar: 'التقارير والإحصائيات', en: 'Reports & Statistics' },
    defaultTab: 'sales',
    tabsByRole: { admin: ['sales', 'treasury', 'settlements'] },
  },
  { id: 'treasury-management', slug: 'treasury-management', roles: ['admin'], labels: { ar: 'إدارة الخزائن', en: 'Treasury Management' } },
  { id: 'marketing-scene', slug: 'marketing-scene', roles: ['admin'], labels: { ar: 'توليد المشهد التسويقي', en: 'Marketing Scene' } },
  { id: 'reviews', slug: 'reviews', roles: ['admin'], labels: { ar: 'التقييمات والمراجعات', en: 'Reviews & Ratings' } },
  { id: 'coupons', slug: 'coupons', roles: ['admin'], labels: { ar: 'الكوبونات', en: 'Coupons' } },
  {
    id: 'messages',
    slug: 'messages',
    roles: ['admin'],
    tabs: ['internal', 'support'],
    defaultTab: 'internal',
    labels: { ar: 'الرسائل', en: 'Messages' },
  },
  // PROTOTYPE ONLY (#244): the board (?variant=C) and the log (?variant=1|2|3), in dev
  // builds only; a production build does not know the path. `?.` keeps Node tests working.
  ...(import.meta.env?.DEV
    ? [{ id: 'special-requests', slug: 'special-requests', roles: ['admin'], labels: { ar: 'الطلبات المخصصة والجملة', en: 'Custom & Wholesale Requests' } }]
    : []),
  { id: 'profile', slug: 'profile', roles: ['admin'], labels: { ar: 'الملف الشخصي', en: 'Profile' } },
];

// Known branch-only routes — must resolve as 403 (not 404) for Admin.
export const ADMIN_FORBIDDEN_SLUGS = [
  'pos',
  'returns',
  'fulfillment-tasks',
  'order-fulfillment-tasks',
];

export const ADMIN_LEGACY_ALIASES = {
  'warehouse-stock': { routeId: 'products', tab: 'warehouse' },
  'stock-transfers': { routeId: 'products', tab: 'transfers' },
  'product-requests': { routeId: 'products', tab: 'requests' },
  'warehouse-fulfillment': { routeId: 'orders', tab: 'fulfillment' },
  'financial-reports': { routeId: 'reports', tab: 'sales' },
  'branch-settlements': { routeId: 'reports', tab: 'settlements' },
  finance: { routeId: 'reports', tab: 'treasury' },
  analytics: { routeId: 'reports', tab: 'sales' },
};
