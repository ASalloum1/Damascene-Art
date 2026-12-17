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
  FolderTree,
} from 'lucide-react';

// Approved 12-item sidebar for Admin (Stores Manager) per #59 / #62 / #104,
// plus the standalone Treasury Management item approved in #99 (owner decision, 2026-12-06),
// the custom and wholesale requests board after «طلبات الزبائن» (#244, spec #245),
// and the standalone «التصنيفات» item under «إدارة المنتجات» (#278, owner decision 2026-12-15).
// The bell opens Notifications. Profile and Sign out live in the account menu.
export const NAV_ITEMS = [
  { id: 'dashboard', slug: '', label: 'الرئيسية', labelEn: 'Home', icon: LayoutDashboard },
  { id: 'users', slug: 'users', label: 'إدارة المستخدمين', labelEn: 'Users', icon: Users },
  { id: 'stores', slug: 'stores', label: 'إدارة المتاجر', labelEn: 'Stores', icon: Store },
  { id: 'products', slug: 'products', label: 'إدارة المنتجات', labelEn: 'Products', icon: Package },
  { id: 'categories', slug: 'categories', label: 'التصنيفات', labelEn: 'Categories', icon: FolderTree },
  { id: 'orders', slug: 'orders', label: 'طلبات الزبائن', labelEn: 'Customer Orders', icon: ShoppingCart },
  { id: 'special-requests', slug: 'special-requests', label: 'الطلبات المخصصة والجملة', labelEn: 'Custom & Wholesale Requests', icon: PackagePlus, badge: 'specialRequests', badgeHint: 'جديدة أو غير مقروءة', badgeHintEn: 'New or unread' },
  { id: 'daily-log', slug: 'daily-log', label: 'السجل اليومي', labelEn: 'Daily Log', icon: ClipboardList },
  { id: 'expenses-vendors', slug: 'expenses-vendors', label: 'المصاريف والدفعات', labelEn: 'Expenses & Payments', icon: ReceiptText },
  { id: 'reports', slug: 'reports', label: 'التقارير والإحصائيات', labelEn: 'Reports & Statistics', icon: BarChart2 },
  { id: 'treasury-management', slug: 'treasury-management', label: 'إدارة الخزائن', labelEn: 'Treasury Management', icon: WalletCards },
  { id: 'marketing-scene', slug: 'marketing-scene', label: 'توليد المشهد التسويقي', labelEn: 'Marketing Scene', icon: Sparkles },
  { id: 'reviews', slug: 'reviews', label: 'التقييمات والمراجعات', labelEn: 'Reviews & Ratings', icon: Star },
  { id: 'coupons', slug: 'coupons', label: 'الكوبونات', labelEn: 'Coupons', icon: TicketPercent },
  { id: 'messages', slug: 'messages', label: 'الرسائل', labelEn: 'Messages', icon: MessageSquare, badge: 'messages' },
];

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
  { id: 'categories', slug: 'categories', roles: ['admin'], labels: { ar: 'إدارة التصنيفات', en: 'Categories' } },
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
  { id: 'special-requests', slug: 'special-requests', roles: ['admin'], labels: { ar: 'الطلبات المخصصة والجملة', en: 'Custom & Wholesale Requests' } },
  { id: 'profile', slug: 'profile', roles: ['admin'], labels: { ar: 'الملف الشخصي', en: 'Profile' } },
  { id: 'notifications', slug: 'notifications', roles: ['admin'], labels: { ar: 'الإشعارات', en: 'Notifications' } },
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
